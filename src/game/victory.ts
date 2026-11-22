import type { Civ, GameState, VictoryType } from './types';
import { cityStats } from './yields';

export function scoreCiv(state: GameState, civ: Civ): number {
  let score = 0;
  for (const city of state.cities) {
    if (city.owner !== civ.id) continue;
    const st = cityStats(state, city);
    score += city.pop * 4;
    score += st.yields.science * 2 + st.yields.culture * 2 + st.yields.faith;
    score += st.districtCount * 3;
    score += city.buildings.length * 2;
  }
  score += civ.techs.length * 6;
  score += civ.civics.length * 5;
  score += civ.greatWorks * 8;
  score += civ.greatPeopleRecruited.length * 6;
  score += state.tiles.filter((t) => t.owner === civ.id && t.wonder).length * 12;
  score += Math.floor(civ.gold / 20);
  score += Math.floor(civ.faith / 20);
  score += civ.eraScore * 2;
  score += ['ancient', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'atomic', 'information', 'future'].indexOf(civ.era) * 10;
  return Math.round(score);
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
  void state;
  return civ.spaceship.satellite && civ.spaceship.moon && civ.spaceship.mars;
}

export function cultureVictory(state: GameState, civ: Civ): boolean {
  if (civ.greatWorks < 3) return false;
  if (civ.cultureLifetime < 250) return false;
  const others = livingMajors(state).filter((c) => c.id !== civ.id);
  if (others.length === 0) return true;
  for (const other of others) {
    const pressure = civ.tourismPressure[other.id] ?? 0;
    const needed = 120 + other.cultureLifetime * 0.15;
    if (pressure < needed) return false;
  }
  return true;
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

export interface VictoryProgress {
  domination: number;
  science: number;
  culture: number;
  religion: number;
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
  const science = ((civ.spaceship.satellite ? 1 : 0) + (civ.spaceship.moon ? 1 : 0) + (civ.spaceship.mars ? 1 : 0)) / 3 * 100;
  let culture = 0;
  if (majors.length > 0) {
    let sum = 0;
    for (const other of majors) {
      const pressure = civ.tourismPressure[other.id] ?? 0;
      const needed = 120 + other.cultureLifetime * 0.15;
      sum += Math.min(1, pressure / Math.max(1, needed));
    }
    culture = (sum / majors.length) * 100;
    if (civ.greatWorks < 3) culture = Math.min(culture, 50);
  } else culture = 100;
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
    if (dominationVictory(state, civ)) {
      awardVictory(state, civ, 'domination');
      return;
    }
    if (scienceVictory(state, civ)) {
      awardVictory(state, civ, 'science');
      return;
    }
    if (cultureVictory(state, civ)) {
      awardVictory(state, civ, 'culture');
      return;
    }
    if (religionVictory(state, civ)) {
      awardVictory(state, civ, 'religion');
      return;
    }
  }
  if (state.turn >= state.turnLimit) {
    let best = majors[0];
    for (const civ of majors) if (scoreCiv(state, civ) > scoreCiv(state, best)) best = civ;
    awardVictory(state, best, 'score');
  }
}

export function victoryName(type: VictoryType): string {
  const names: Record<VictoryType, string> = {
    domination: 'Domination',
    science: 'Science',
    culture: 'Culture',
    religion: 'Religion',
    score: 'Score',
  };
  return names[type];
}
