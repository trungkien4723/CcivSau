import type { Civ, GameState, GreatPersonClass, NobelCompetitionType, ScoredCompetitionType } from './types';
import { eraIndex } from './types';
import { gameSpeedCostMultiplier } from './speed';
import { gameHasExpansion } from './ruleset';
import { RNG } from './rng';
import { grantRandomTechBoost, grantRandomCivicBoost } from './boosts';
import { nextGreatPerson } from './greatPeople';
import { gainDiplomaticFavor } from './diplomaticFavor';
export { gainDiplomaticFavor } from './diplomaticFavor';
import { DISTRICT_BY_ID } from './data/districts';
import { GREAT_PERSON_CLASSES } from './types';
import { addGreatPersonPoints } from './greatPersonPoints';

const PHYSICS_CLASSES = new Set<GreatPersonClass>(['scientist', 'engineer', 'merchant']);
const LITERATURE_CLASSES = new Set<GreatPersonClass>(['writer', 'artist', 'musician']);

function isCompetitionParticipant(state: GameState, civId: number): boolean {
  const participants = state.activeNobelCompetition?.participants;
  // Saves made before participant tracking remain playable and retain their
  // old behavior until the in-progress competition settles.
  return !participants || participants.includes(civId);
}

function addCompetitionScore(state: GameState, civ: Civ, amount: number, type: ScoredCompetitionType): void {
  const active = state.activeNobelCompetition;
  if (!active || active.type !== type || !isCompetitionParticipant(state, civ.id) || !Number.isFinite(amount) || amount <= 0 || !civ.alive || civ.isCityState) return;
  active.scores[civ.id] = (active.scores[civ.id] ?? 0) + amount;
}

/** Record earned Great Person points for the active Nobel discipline. */
export function recordNobelGreatPersonPoints(state: GameState, civ: Civ, cls: GreatPersonClass, amount: number): void {
  const active = state.activeNobelCompetition;
  if (!active) return;
  if (active.type === 'worldsFair') {
    addCompetitionScore(state, civ, amount, 'worldsFair');
  } else if (active.type === 'nobelPrizeInPhysics' && PHYSICS_CLASSES.has(cls) ||
      active.type === 'nobelPrizeInLiterature' && LITERATURE_CLASSES.has(cls)) {
    addCompetitionScore(state, civ, amount, active.type);
  }
}

/** Start a Nobel competition after its proposal is approved by the Congress. */
export function startNobelCompetition(state: GameState, type: NobelCompetitionType): boolean {
  return startScoredCompetition(state, type);
}

function startScoredCompetition(state: GameState, type: ScoredCompetitionType, participants?: number[]): boolean {
  const eligible = type === 'worldGames'
    ? eraIndex(state.worldEra) >= eraIndex('atomic')
    : type === 'climateAccords'
      ? eraIndex(state.worldEra) >= eraIndex('atomic')
    : type === 'internationalSpaceStation'
      ? eraIndex(state.worldEra) >= eraIndex('information')
      : type === 'worldsFair'
        ? eraIndex(state.worldEra) >= eraIndex('modern')
        : !!state.civs.some((civ) => civ.alive && civ.civ === 'sweden') && eraIndex(state.worldEra) >= eraIndex('industrial');
  if (!gameHasExpansion(state, 'gatheringStorm') || state.activeNobelCompetition || !eligible ||
      participants && participants.length === 0) return false;
  const duration = Math.max(1, Math.round(30 * gameSpeedCostMultiplier(state.gameSpeed)));
  state.activeNobelCompetition = {
    type,
    startedTurn: state.turn,
    endsTurn: state.turn + duration,
    scores: Object.fromEntries(state.civs.filter((civ) => civ.alive && !civ.isCityState).map((civ) => [civ.id, 0])),
    ...(participants ? { participants } : {}),
  };
  return true;
}

export function nobelCompetitionName(type: ScoredCompetitionType): string {
  if (type === 'worldGames') return 'World Games';
  if (type === 'climateAccords') return 'Climate Accords';
  if (type === 'internationalSpaceStation') return 'International Space Station';
  if (type === 'worldsFair') return "World's Fair";
  return type === 'nobelPeacePrize' ? 'Nobel Peace Prize'
    : type === 'nobelPrizeInPhysics' ? 'Nobel Prize in Physics' : 'Nobel Prize in Literature';
}

function awardNobelGreatPeople(state: GameState, civ: Civ, classes: GreatPersonClass[]): void {
  civ.pendingNobelGreatPeople ??= [];
  for (const cls of classes) {
    if (!nextGreatPerson(state, civ, cls)) continue;
    const entry = civ.pendingNobelGreatPeople.find((reward) => reward.class === cls);
    if (entry) entry.count++;
    else civ.pendingNobelGreatPeople.push({ class: cls, count: 1 });
  }
}

function awardNobelTier(state: GameState, civ: Civ, type: NobelCompetitionType, tier: 1 | 2 | 3): void {
  if (type === 'nobelPeacePrize') {
    if (tier === 1) {
      civ.diplomaticVictoryPoints++;
      awardNobelGreatPeople(state, civ, ['musician', 'scientist']);
    } else if (tier === 2) awardNobelGreatPeople(state, civ, ['engineer', 'artist']);
    else awardNobelGreatPeople(state, civ, ['artist']);
    return;
  }
  if (type === 'nobelPrizeInPhysics') {
    grantRandomTechBoost(state, civ, 'Nobel Prize in Physics');
    if (tier <= 2) {
      const key = tier === 1 ? 'nobelUniversityResourceAccumulation' : 'nobelResearchLabResourceAccumulation';
      civ.flags[key] = (civ.flags[key] ?? 0) + 1;
    }
    return;
  }
  if (tier === 1) {
    civ.flags.nobelLiteratureRockBandDiscountPct = Math.max(20, civ.flags.nobelLiteratureRockBandDiscountPct ?? 0);
  }
  const albumSales = tier === 1 ? 50 : tier === 2 ? 75 : 25;
  for (const band of state.units.filter((unit) => unit.owner === civ.id && unit.type === 'rockBand')) {
    band.rockBandAlbumSales = (band.rockBandAlbumSales ?? 0) + albumSales;
  }
}

function hasConstructedBuilding(state: GameState, civId: number, buildingId: string): boolean {
  return state.cities.some((city) => city.owner === civId && city.buildings.includes(buildingId)) ||
    state.tiles.some((tile) => {
      if (!tile.district?.complete || !tile.district.buildings.includes(buildingId)) return false;
      const city = state.cities.find((entry) => entry.id === tile.cityId);
      return city?.owner === civId;
    });
}

function awardCompetitionFavor(state: GameState, civ: Civ, baseAmount: number): void {
  const amount = baseAmount * (civ.civ === 'canada' ? 2 : 1);
  gainDiplomaticFavor(state, civ, amount);
}

function awardWorldGamesTier(state: GameState, civ: Civ, tier: 1 | 2 | 3): void {
  if (tier === 1) {
    civ.diplomaticVictoryPoints += 1;
    civ.flags.worldGamesGoldTourism = 1;
  } else if (tier === 2) {
    awardCompetitionFavor(state, civ, 50);
    civ.flags.worldGamesSilverTourism = 1;
  } else {
    civ.flags.worldGamesBronzeTourism = 1;
  }
}

function awardInternationalSpaceStationTier(state: GameState, civ: Civ, tier: 1 | 2 | 3): void {
  if (tier === 1) {
    // Gold also receives the Silver reward.
    civ.flags.internationalSpaceStationLightYearsPerTurn = (civ.flags.internationalSpaceStationLightYearsPerTurn ?? 0) + 3;
    civ.flags.internationalSpaceStationProductionPct = Math.max(civ.flags.internationalSpaceStationProductionPct ?? 0, 40);
    awardCompetitionFavor(state, civ, 50);
  } else if (tier === 2) {
    civ.flags.internationalSpaceStationProductionPct = Math.max(civ.flags.internationalSpaceStationProductionPct ?? 0, 40);
    awardCompetitionFavor(state, civ, 50);
  } else {
    civ.flags.internationalSpaceStationProductionPct = Math.max(civ.flags.internationalSpaceStationProductionPct ?? 0, 20);
  }
}

function awardWorldsFairTier(state: GameState, civ: Civ, tier: 1 | 2 | 3): void {
  if (tier === 1) {
    civ.diplomaticVictoryPoints += 1;
    for (const cls of GREAT_PERSON_CLASSES) addGreatPersonPoints(state, civ, cls, 100);
  } else if (tier === 2) {
    awardCompetitionFavor(state, civ, 50);
  } else {
    grantRandomCivicBoost(state, civ, "World's Fair Bronze reward");
  }
}

function awardClimateAccordsTier(state: GameState, civ: Civ, tier: 1 | 2 | 3): void {
  if (tier === 1) civ.diplomaticVictoryPoints += 2;
  else awardCompetitionFavor(state, civ, tier === 2 ? 100 : 50);
}

function scoreWorldGamesInfrastructure(state: GameState): void {
  const contest = state.activeNobelCompetition;
  if (!contest || contest.type !== 'worldGames') return;
  for (const civ of state.civs) {
    if (!civ.alive || civ.isCityState || !isCompetitionParticipant(state, civ.id)) continue;
    const facilities = Number(hasConstructedBuilding(state, civ.id, 'stadium')) +
      Number(hasConstructedBuilding(state, civ.id, 'aquaticsCenter'));
    addCompetitionScore(state, civ, facilities, 'worldGames');
  }
}

function scoreInternationalSpaceStationInfrastructure(state: GameState): void {
  const contest = state.activeNobelCompetition;
  if (!contest || contest.type !== 'internationalSpaceStation') return;
  for (const civ of state.civs) {
    if (!civ.alive || civ.isCityState || !isCompetitionParticipant(state, civ.id)) continue;
    const points = state.tiles.reduce((sum, tile) => {
      if (tile.owner !== civ.id || !tile.district?.complete) return sum;
      const type = DISTRICT_BY_ID[tile.district.type]?.replaces ?? tile.district.type;
      return sum + (type === 'spaceport' ? 5 : type === 'campus' ? 1 : 0);
    }, 0);
    addCompetitionScore(state, civ, points, 'internationalSpaceStation');
  }
}

function scoreClimateAccordsEmissions(state: GameState): void {
  const contest = state.activeNobelCompetition;
  if (!contest || contest.type !== 'climateAccords') return;
  const polluters = state.civs.filter((civ) => civ.alive && !civ.isCityState);
  const highestEmissions = Math.max(0, ...polluters.map((civ) => civ.flags.climateCO2 ?? 0));
  for (const civ of polluters) {
    if (!isCompetitionParticipant(state, civ.id)) continue;
    const emissions = civ.flags.climateCO2 ?? 0;
    addCompetitionScore(state, civ, Math.max(0, highestEmissions - emissions), 'climateAccords');
  }
}

function settleNobelCompetition(state: GameState): void {
  const contest = state.activeNobelCompetition;
  if (!contest || state.turn < contest.endsTurn) return;
  state.activeNobelCompetition = undefined;
  // Only civilizations that earned competition points participated. Keeping
  // the zero-score entries here incorrectly changes the Silver/Bronze cutoffs
  // when many civilizations never contributed to the competition.
  const ranked = state.civs.filter((civ) => !civ.isCityState && (contest.scores[civ.id] ?? 0) > 0)
    .sort((a, b) => (contest.scores[b.id] ?? 0) - (contest.scores[a.id] ?? 0));
  const silverCutoff = ranked.length === 2 ? 0 : Math.ceil(ranked.length * 0.25) - 1;
  const bronzeCutoff = ranked.length === 2 ? 1 : Math.ceil(ranked.length * 0.5) - 1;
  for (let index = 0; index < ranked.length;) {
    const score = contest.scores[ranked[index].id] ?? 0;
    let tiedEnd = index;
    while (tiedEnd + 1 < ranked.length && (contest.scores[ranked[tiedEnd + 1].id] ?? 0) === score) tiedEnd++;
    for (const civ of ranked.slice(index, tiedEnd + 1)) {
      if (!civ.alive || score <= 0) continue;
      const tier: 1 | 2 | 3 | undefined = index === 0 ? 1
        : index <= silverCutoff ? 2
          : index <= bronzeCutoff ? 3 : undefined;
      if (!tier) continue;
      if (contest.type === 'worldGames') {
        awardWorldGamesTier(state, civ, tier);
        if (tier === 1) awardWorldGamesTier(state, civ, 2);
      }
      else if (contest.type === 'internationalSpaceStation') awardInternationalSpaceStationTier(state, civ, tier);
      else if (contest.type === 'worldsFair') {
        awardWorldsFairTier(state, civ, tier);
        if (tier === 1) awardWorldsFairTier(state, civ, 2);
      }
      else if (contest.type === 'climateAccords') {
        awardClimateAccordsTier(state, civ, tier);
        if (tier === 1) awardClimateAccordsTier(state, civ, 2);
      }
      else {
        awardNobelTier(state, civ, contest.type, tier);
        // The Gold winner also receives Silver. Two-civ contests have the
        // documented special split: first place Gold+Silver, second Bronze.
        if (tier === 1) awardNobelTier(state, civ, contest.type, 2);
      }
      state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `${nobelCompetitionName(contest.type)}: ${tier === 1 ? 'Gold' : tier === 2 ? 'Silver' : 'Bronze'} tier (${score} points).`,
        type: tier === 1 ? 'good' : 'info',
      });
    }
    index = tiedEnd + 1;
  }
}

function resolveNobelProposal(state: GameState): void {
  const proposal = state.worldCongressNobelProposal;
  if (!proposal) return;
  const participants = state.civs.filter((civ) => civ.alive && !civ.isCityState);
  if (participants.some((civ) => !proposal.votes[civ.id])) return;
  const approval = participants.reduce((sum, civ) => sum + (proposal.votes[civ.id].approve ? proposal.votes[civ.id].favor + 1 : 0), 0);
  const rejection = participants.reduce((sum, civ) => sum + (proposal.votes[civ.id].approve ? 0 : proposal.votes[civ.id].favor + 1), 0);
  state.worldCongressNobelProposal = undefined;
  const passed = approval > rejection;
  if (passed) {
    const participants = Object.entries(proposal.votes).filter(([, vote]) => vote.approve).map(([id]) => Number(id));
    startScoredCompetition(state, proposal.type, participants);
  }
  for (const civ of participants) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: passed
        ? `The World Congress approved the ${nobelCompetitionName(proposal.type)}. The 30-turn competition has begun.`
        : `The World Congress rejected the ${nobelCompetitionName(proposal.type)} proposal.`,
      type: passed ? 'good' : 'info',
    });
  }
}

/** The human and AI vote with one base vote plus each spent Favor point. */
export function castNobelCompetitionVote(state: GameState, civ: Civ, approve: boolean, favor: number): boolean {
  const proposal = state.worldCongressNobelProposal;
  if (!proposal || !civ.alive || civ.isCityState || proposal.votes[civ.id] ||
      !Number.isInteger(favor) || favor < 0 || favor > civ.diplomaticFavor) return false;
  civ.diplomaticFavor -= favor;
  proposal.votes[civ.id] = { approve, favor };
  resolveNobelProposal(state);
  return true;
}

function openNobelProposal(state: GameState, type: ScoredCompetitionType): void {
  if (!startableNobelCompetition(state, type)) return;
  const votes: Record<number, { approve: boolean; favor: number }> = {};
  state.worldCongressNobelProposal = { type, votes };
  const rng = new RNG(state.rngState);
  for (const civ of state.civs) {
    if (!civ.alive || civ.isCityState || civ.isHuman) continue;
    const sweden = state.civs.find((entry) => entry.alive && entry.civ === 'sweden');
    const approve = civ.id === sweden?.id || rng.chance(0.5);
    const favor = Math.min(civ.diplomaticFavor, approve ? Math.floor(civ.diplomaticFavor * 0.1) : 0);
    civ.diplomaticFavor -= favor;
    votes[civ.id] = { approve, favor };
  }
  state.rngState = rng.state;
  const human = state.civs.find((civ) => civ.isHuman && civ.alive && !civ.isCityState);
  if (human) state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: human.id,
    text: `World Congress proposal: ${nobelCompetitionName(type)}. Vote in Diplomacy before ending your turn.`,
    type: 'info',
  });
}

function startableNobelCompetition(state: GameState, type: ScoredCompetitionType): boolean {
  return gameHasExpansion(state, 'gatheringStorm') && !state.activeNobelCompetition &&
    !state.worldCongressNobelProposal && (type === 'worldGames'
      ? eraIndex(state.worldEra) >= eraIndex('atomic')
      : type === 'climateAccords'
        ? eraIndex(state.worldEra) >= eraIndex('atomic')
      : type === 'internationalSpaceStation'
        ? eraIndex(state.worldEra) >= eraIndex('information')
        : type === 'worldsFair'
          ? eraIndex(state.worldEra) >= eraIndex('modern')
          : state.civs.some((civ) => civ.alive && civ.civ === 'sweden') && eraIndex(state.worldEra) >= eraIndex('industrial'));
}

/** Schedule modeled Scored Competition proposals at regular Congress sessions. */
export function processNobelCongressSchedule(state: GameState): void {
  if (!gameHasExpansion(state, 'gatheringStorm')) {
    delete state.worldCongressNextSessionTurn;
    delete state.worldCongressNobelProposal;
    delete state.activeNobelCompetition;
    return;
  }
  const hasSweden = state.civs.some((civ) => civ.alive && civ.civ === 'sweden');
  if (!hasSweden && state.activeNobelCompetition && !['worldGames', 'climateAccords', 'internationalSpaceStation', 'worldsFair'].includes(state.activeNobelCompetition.type)) delete state.activeNobelCompetition;
  if (!hasSweden && state.worldCongressNobelProposal && !['worldGames', 'climateAccords', 'internationalSpaceStation', 'worldsFair'].includes(state.worldCongressNobelProposal.type)) delete state.worldCongressNobelProposal;
  scoreWorldGamesInfrastructure(state);
  scoreInternationalSpaceStationInfrastructure(state);
  scoreClimateAccordsEmissions(state);
  settleNobelCompetition(state);
  if (eraIndex(state.worldEra) < eraIndex('medieval')) return;
  if (state.worldCongressNextSessionTurn === undefined) state.worldCongressNextSessionTurn = state.turn;
  if (state.turn < state.worldCongressNextSessionTurn) return;
  const interval = Math.max(1, Math.round(30 * gameSpeedCostMultiplier(state.gameSpeed)));
  state.worldCongressNextSessionTurn = state.turn + interval;
  if (state.worldCongressNobelProposal || state.activeNobelCompetition) return;
  const candidates: ScoredCompetitionType[] = [];
  if (hasSweden && eraIndex(state.worldEra) >= eraIndex('industrial')) {
    candidates.push('nobelPeacePrize', 'nobelPrizeInPhysics', 'nobelPrizeInLiterature');
  }
  if (eraIndex(state.worldEra) >= eraIndex('atomic')) candidates.push('worldGames');
  if (eraIndex(state.worldEra) >= eraIndex('atomic')) candidates.push('climateAccords');
  if (eraIndex(state.worldEra) >= eraIndex('information')) candidates.push('internationalSpaceStation');
  if (eraIndex(state.worldEra) >= eraIndex('modern')) candidates.push('worldsFair');
  if (!candidates.length) return;
  const rng = new RNG(state.rngState);
  const type = rng.pick(candidates);
  state.rngState = rng.state;
  openNobelProposal(state, type);
}

