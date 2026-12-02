import type { Civ, GameState } from './types';
import { gameSpeedCostMultiplier } from './speed';
import { gameHasExpansion } from './ruleset';

/** Add Favor and credit qualifying positive gains to an active Nobel Peace competition. */
export function gainDiplomaticFavor(state: GameState, civ: Civ, amount: number): void {
  if (!Number.isFinite(amount) || amount === 0) return;
  civ.diplomaticFavor += amount;
  const competition = state.activeNobelCompetition;
  if (amount > 0 && competition?.type === 'nobelPeacePrize' && civ.alive && !civ.isCityState &&
      (!competition.participants || competition.participants.includes(civ.id))) {
    competition.scores[civ.id] = (competition.scores[civ.id] ?? 0) + amount;
  }
}

/** Sweden earns 50 Standard-Speed Favor whenever it earns a Great Person. */
export function grantSwedenGreatPersonFavor(state: GameState, civ: Civ): void {
  if (civ.civ !== 'sweden' || !gameHasExpansion(state, 'gatheringStorm')) return;
  gainDiplomaticFavor(state, civ, Math.round(50 * gameSpeedCostMultiplier(state.gameSpeed)));
}
