import type { Civ, GameState, GreatPersonClass, NobelCompetitionType } from './types';
import { eraIndex } from './types';
import { gameSpeedCostMultiplier } from './speed';
import { gameHasExpansion } from './ruleset';
import { RNG } from './rng';
import { grantRandomTechBoost } from './boosts';
import { nextGreatPerson } from './greatPeople';

const PHYSICS_CLASSES = new Set<GreatPersonClass>(['scientist', 'engineer', 'merchant']);
const LITERATURE_CLASSES = new Set<GreatPersonClass>(['writer', 'artist', 'musician']);

function addCompetitionScore(state: GameState, civ: Civ, amount: number, competition?: NobelCompetitionType): void {
  const active = state.activeNobelCompetition;
  if (!active || competition && active.type !== competition || amount <= 0 || !civ.alive || civ.isCityState) return;
  active.scores[civ.id] = (active.scores[civ.id] ?? 0) + amount;
}

/** Record positive Diplomatic Favor gains for the active Nobel Peace Prize. */
export function gainDiplomaticFavor(state: GameState, civ: Civ, amount: number): void {
  if (!Number.isFinite(amount) || amount === 0) return;
  civ.diplomaticFavor += amount;
  if (amount > 0) addCompetitionScore(state, civ, amount, 'nobelPeacePrize');
}

/** Record earned Great Person points for the active Nobel discipline. */
export function recordNobelGreatPersonPoints(state: GameState, civ: Civ, cls: GreatPersonClass, amount: number): void {
  const active = state.activeNobelCompetition;
  if (!active) return;
  if (active.type === 'nobelPrizeInPhysics' && PHYSICS_CLASSES.has(cls) ||
      active.type === 'nobelPrizeInLiterature' && LITERATURE_CLASSES.has(cls)) {
    addCompetitionScore(state, civ, amount, active.type);
  }
}

/** Start a Nobel competition after its proposal is approved by the Congress. */
export function startNobelCompetition(state: GameState, type: NobelCompetitionType): boolean {
  if (!gameHasExpansion(state, 'gatheringStorm') || state.activeNobelCompetition ||
      !state.civs.some((civ) => civ.alive && civ.civ === 'sweden') || eraIndex(state.worldEra) < eraIndex('industrial')) return false;
  const duration = Math.max(1, Math.round(30 * gameSpeedCostMultiplier(state.gameSpeed)));
  state.activeNobelCompetition = {
    type,
    startedTurn: state.turn,
    endsTurn: state.turn + duration,
    scores: Object.fromEntries(state.civs.filter((civ) => civ.alive && !civ.isCityState).map((civ) => [civ.id, 0])),
  };
  return true;
}

export function nobelCompetitionName(type: NobelCompetitionType): string {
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

function settleNobelCompetition(state: GameState): void {
  const contest = state.activeNobelCompetition;
  if (!contest || state.turn < contest.endsTurn) return;
  state.activeNobelCompetition = undefined;
  const ranked = state.civs.filter((civ) => !civ.isCityState && contest.scores[civ.id] !== undefined)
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
      awardNobelTier(state, civ, contest.type, tier);
      // The Gold winner also receives Silver. Two-civ contests have the
      // documented special split: first place Gold+Silver, second Bronze.
      if (tier === 1) awardNobelTier(state, civ, contest.type, 2);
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
  if (passed) startNobelCompetition(state, proposal.type);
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

function openNobelProposal(state: GameState, type: NobelCompetitionType): void {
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

function startableNobelCompetition(state: GameState, type: NobelCompetitionType): boolean {
  return gameHasExpansion(state, 'gatheringStorm') && !state.activeNobelCompetition &&
    !state.worldCongressNobelProposal && state.civs.some((civ) => civ.alive && civ.civ === 'sweden') &&
    eraIndex(state.worldEra) >= eraIndex('industrial') &&
    ['nobelPeacePrize', 'nobelPrizeInPhysics', 'nobelPrizeInLiterature'].includes(type);
}

/** Schedule Nobel proposals at regular World Congress sessions after the Medieval Era. */
export function processNobelCongressSchedule(state: GameState): void {
  if (!gameHasExpansion(state, 'gatheringStorm')) {
    delete state.worldCongressNextSessionTurn;
    delete state.worldCongressNobelProposal;
    delete state.activeNobelCompetition;
    return;
  }
  if (!state.civs.some((civ) => civ.alive && civ.civ === 'sweden')) {
    delete state.worldCongressNobelProposal;
    delete state.activeNobelCompetition;
    delete state.worldCongressNextSessionTurn;
    return;
  }
  settleNobelCompetition(state);
  if (eraIndex(state.worldEra) < eraIndex('medieval')) return;
  if (state.worldCongressNextSessionTurn === undefined) state.worldCongressNextSessionTurn = state.turn;
  if (state.turn < state.worldCongressNextSessionTurn) return;
  const interval = Math.max(1, Math.round(30 * gameSpeedCostMultiplier(state.gameSpeed)));
  state.worldCongressNextSessionTurn = state.turn + interval;
  if (state.worldCongressNobelProposal || state.activeNobelCompetition || eraIndex(state.worldEra) < eraIndex('industrial')) return;
  const rng = new RNG(state.rngState);
  const type = rng.pick(['nobelPeacePrize', 'nobelPrizeInPhysics', 'nobelPrizeInLiterature'] as NobelCompetitionType[]);
  state.rngState = rng.state;
  openNobelProposal(state, type);
}

