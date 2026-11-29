import type { Civ, GameState, VictoryType } from './types';
import { gameSpeedCostMultiplier } from './speed';
import { DISTRICT_BY_ID } from './data/districts';
import { gameHasExpansion } from './ruleset';

export function scoreCiv(state: GameState, civ: Civ): number {
  // In Civ VI an eliminated civilization contributes zero to score rankings,
  // regardless of the yields and accomplishments it had before elimination.
  if (!civ.alive) return 0;
  const cities = state.cities.filter((city) => city.owner === civ.id);
  if (!gameHasExpansion(state, 'riseAndFall')) {
    // Standard Rules uses the original score table: buildings do not score,
    // ordinary districts are worth 3, and Great People/Wonders are worth 3/5.
    let baseScore = cities.length * 5 + cities.reduce((sum, city) => sum + city.pop, 0);
    for (const tile of state.tiles) {
      if (tile.cityId === undefined || !cities.some((city) => city.id === tile.cityId)) continue;
      if (tile.district?.complete) baseScore += 3;
      if (tile.wonder) baseScore += 5;
    }
    baseScore += (civ.techs.length + Math.max(0, civ.futureTechCompletions - 1)) * 2;
    baseScore += (civ.civics.length + Math.max(0, civ.futureCivicCompletions - 1)) * 2;
    baseScore += civ.greatPeopleRecruited.length * 3;
    const foundedReligion = state.religions.find((religion) => religion.founder === civ.id);
    if (foundedReligion) {
      baseScore += foundedReligion.beliefs.length * 2;
      baseScore += state.cities.filter((city) => city.owner !== civ.id && city.religion === foundedReligion.id).length * 2;
    }
    return baseScore;
  }
  // GS score: 5 per city (3 city + 2 City Center), 1/population,
  // 2/ordinary district (4/unique district), and 1/building.
  let score = cities.length * 5 + cities.reduce((sum, city) => sum + city.pop + city.buildings.length, 0);
  for (const tile of state.tiles) {
    if (tile.cityId === undefined || !cities.some((city) => city.id === tile.cityId)) continue;
    if (tile.district?.complete) {
      const districtDef = DISTRICT_BY_ID[tile.district.type];
      score += districtDef?.uniqueTo ? 4 : 2;
      score += tile.district.buildings.length;
    }
    if (tile.wonder) score += 15;
  }
  // Each repeatable Future Era completion scores like its corresponding node.
  score += (civ.techs.length + Math.max(0, civ.futureTechCompletions - 1)) * 2;
  score += (civ.civics.length + Math.max(0, civ.futureCivicCompletions - 1)) * 3;
  score += civ.greatPeopleRecruited.length * 5;
  if (gameHasExpansion(state, 'riseAndFall')) score += civ.eraScore;

  const foundedReligion = state.religions.find((religion) => religion.founder === civ.id);
  if (foundedReligion) {
    score += 10 + foundedReligion.beliefs.length * 2;
    score += state.cities.filter((city) => city.owner !== civ.id && city.religion === foundedReligion.id).length * 2;
  }
  // The game's military-accomplishment score category is not represented by
  // project state yet; do not substitute yields, treasury or other unrelated values.
  return score;
}

function scoreTieBreak(state: GameState, civ: Civ): number[] {
  const cities = state.cities.filter((city) => city.owner === civ.id);
  const cityIds = new Set(cities.map((city) => city.id));
  const districts = state.tiles.filter((tile) => tile.cityId !== undefined && cityIds.has(tile.cityId) && tile.district?.complete);
  const wonders = state.tiles.filter((tile) => tile.cityId !== undefined && cityIds.has(tile.cityId) && tile.wonder);
  const foundedReligion = state.religions.find((religion) => religion.founder === civ.id);
  const religionProgress = foundedReligion
    ? foundedReligion.beliefs.length + state.cities.filter((city) => city.owner !== civ.id && city.religion === foundedReligion.id).length
    : 0;
  // GS score-ranking tie order: Civics, Cities, Districts, Population,
  // Great People, Religion, Technologies, Wonders.
  return [
    civ.civics.length + Math.max(0, civ.futureCivicCompletions - 1),
    cities.length,
    districts.length,
    cities.reduce((sum, city) => sum + city.pop, 0),
    civ.greatPeopleRecruited.length,
    religionProgress,
    civ.techs.length + Math.max(0, civ.futureTechCompletions - 1),
    wonders.length,
  ];
}

function outranksByScore(state: GameState, candidate: Civ, incumbent: Civ): boolean {
  const candidateScore = scoreCiv(state, candidate);
  const incumbentScore = scoreCiv(state, incumbent);
  if (candidateScore !== incumbentScore) return candidateScore > incumbentScore;
  const a = scoreTieBreak(state, candidate);
  const b = scoreTieBreak(state, incumbent);
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return candidate.id < incumbent.id;
}

export function majorCivs(state: GameState): Civ[] {
  return state.civs.filter((c) => !c.isCityState);
}

export function livingMajors(state: GameState): Civ[] {
  return state.civs.filter((c) => !c.isCityState && c.alive);
}

export function dominationVictory(state: GameState, civ: Civ): boolean {
  // Own every original capital of the major civilizations.
  for (const other of state.civs) {
    if (other.isCityState) continue;
    const capital = state.cities.find((c) => c.originalOwner === other.id && c.originalCapital);
    if (!capital) continue;
    if (capital.owner !== civ.id) return false;
  }
  return true;
}

export function scienceVictory(state: GameState, civ: Civ): boolean {
  if (!gameHasExpansion(state, 'gatheringStorm')) return civ.spaceship.mars;
  return civ.spaceship.exoplanetLaunched && civ.spaceship.lightYears >= 50 * gameSpeedCostMultiplier(state.gameSpeed);
}

export function domesticTourists(civ: Civ): number {
  return Math.floor((civ.civicCultureAppliedLifetime + civ.civicBoostCultureLifetime) / 100);
}

export function visitingTouristsFrom(state: GameState, civ: Civ, target: Civ): number {
  const civilizationCount = Math.max(1, state.civs.filter((other) => !other.isCityState).length);
  // Rise & Fall increased the foreign-tourist threshold from 150 to 200
  // Tourism per major civilization; Gathering Storm keeps the expansion rule.
  const tourismPerVisitor = gameHasExpansion(state, 'riseAndFall') ? 200 : 150;
  return Math.floor((civ.tourismPressure[target.id] ?? 0) / (civilizationCount * tourismPerVisitor));
}

export function visitingTourists(state: GameState, civ: Civ): number {
  return livingMajors(state)
    .filter((other) => other.id !== civ.id && civ.diplomacy[other.id]?.met)
    .reduce((total, other) => total + visitingTouristsFrom(state, civ, other), 0);
}

export function cultureVictory(state: GameState, civ: Civ): boolean {
  const others = livingMajors(state).filter((c) => c.id !== civ.id);
  if (others.length === 0) return false;
  const visiting = visitingTourists(state, civ);
  return others.every((other) => visiting > domesticTourists(other));
}

export function religionVictory(state: GameState, civ: Civ): boolean {
  if (civ.religion === null) return false;
  const rivals = livingMajors(state).filter((other) => other.id !== civ.id);
  if (rivals.length === 0) return false;
  return rivals.every((other) => {
    const cities = state.cities.filter((city) => city.owner === other.id);
    if (cities.length === 0) return false;
    const followers = cities.filter((city) => city.religion === civ.religion).length;
    return followers * 2 > cities.length;
  });
}

const DIPLOMATIC_VICTORY_POINTS_REQUIRED = 20;

export function diplomaticVictory(civ: Civ): boolean {
  return civ.diplomaticVictoryPoints >= DIPLOMATIC_VICTORY_POINTS_REQUIRED;
}

export interface VictoryProgress {
  domination: number;
  science: number;
  culture: number;
  religion: number;
  diplomatic: number;
  score: number;
}

export function victoryProgress(state: GameState, civ: Civ): VictoryProgress {
  const majors = livingMajors(state).filter((c) => c.id !== civ.id);
  let capitalsOwned = 0;
  let capitalsTotal = 0;
  for (const other of state.civs) {
    if (other.isCityState) continue;
    const capital = state.cities.find((c) => c.originalOwner === other.id && c.originalCapital);
    if (!capital) continue;
    capitalsTotal++;
    if (capital.owner === civ.id) capitalsOwned++;
  }
  const domination = capitalsTotal === 0 ? 0 : (capitalsOwned / capitalsTotal) * 100;
  const scienceTarget = 50 * gameSpeedCostMultiplier(state.gameSpeed);
  const scienceMilestones = (civ.spaceship.satellite ? 1 : 0) + (civ.spaceship.moon ? 1 : 0) + (civ.spaceship.mars ? 1 : 0);
  const science = gameHasExpansion(state, 'gatheringStorm')
    ? civ.spaceship.exoplanetLaunched
      ? Math.min(100, civ.spaceship.lightYears / scienceTarget * 100)
      : scienceMilestones / 4 * 100
    : scienceMilestones / 3 * 100;
  let culture = 0;
  if (majors.length > 0) {
    const need = Math.max(...majors.map(domesticTourists), 1) + 1;
    culture = Math.min(100, visitingTourists(state, civ) / need * 100);
  }
  let religion = 0;
  if (civ.religion !== null) {
    const rivals = livingMajors(state).filter((other) => other.id !== civ.id);
    const converted = rivals.filter((other) => {
      const cities = state.cities.filter((city) => city.owner === other.id);
      return cities.length > 0 && cities.filter((city) => city.religion === civ.religion).length * 2 > cities.length;
    }).length;
    religion = rivals.length === 0 ? 0 : (converted / rivals.length) * 100;
  }
  return {
    domination: Math.round(domination),
    science: Math.round(science),
    culture: Math.round(culture),
    religion: Math.round(religion),
    diplomatic: Math.min(100, Math.round(civ.diplomaticVictoryPoints / DIPLOMATIC_VICTORY_POINTS_REQUIRED * 100)),
    score: scoreCiv(state, civ),
  };
}

function awardVictory(state: GameState, civ: Civ, type: VictoryType): void {
  if (state.winner) return;
  state.winner = { civ: civ.id, type };
  for (const c of state.civs) {
    if (!c.isHuman) continue;
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: c.id,
      text: c.id === civ.id
        ? `Victory! ${civ.leader} of ${civ.civ} wins a ${type} victory.`
        : `${civ.leader} of ${civ.civ} has won a ${type} victory.`,
      type: 'victory',
    });
  }
}

export function checkVictory(state: GameState): void {
  if (state.winner) return;
  const majors = livingMajors(state);
  for (const civ of majors) {
    if (state.victoryTypes.includes('domination') && dominationVictory(state, civ)) {
      awardVictory(state, civ, 'domination');
      return;
    }
    if (state.victoryTypes.includes('science') && scienceVictory(state, civ)) {
      awardVictory(state, civ, 'science');
      return;
    }
    if (state.victoryTypes.includes('culture') && cultureVictory(state, civ)) {
      awardVictory(state, civ, 'culture');
      return;
    }
    if (state.victoryTypes.includes('religion') && religionVictory(state, civ)) {
      awardVictory(state, civ, 'religion');
      return;
    }
    if (state.victoryTypes.includes('diplomatic') && diplomaticVictory(civ)) {
      awardVictory(state, civ, 'diplomatic');
      return;
    }
  }
  // With Conquest/ Domination disabled, the ruleset still awards the default
  // victory to the last surviving major civilization.
  if (!state.victoryTypes.includes('domination') && majors.length === 1) {
    awardVictory(state, majors[0], 'default');
    return;
  }
  if (state.turn >= state.turnLimit) {
    if (state.victoryTypes.includes('score') && majors.length > 0) {
      let best = majors[0];
      for (const civ of majors) if (outranksByScore(state, civ, best)) best = civ;
      awardVictory(state, best, 'score');
    } else {
      // Civ VI ends in a Time Defeat for all players when the turn limit is
      // reached with Score Victory disabled.
      state.defeated = true;
      state.defeatReason = 'time';
    }
  }
}

export function victoryName(type: VictoryType): string {
  const names: Record<VictoryType, string> = {
    default: 'Default',
    domination: 'Domination',
    science: 'Science',
    culture: 'Culture',
    religion: 'Religion',
    diplomatic: 'Diplomatic',
    score: 'Score',
  };
  return names[type];
}
