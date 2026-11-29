import type { Civ, GameState } from './types';
import { goldenAgeDedicationApplies } from './dedications';
import { spawnUnit } from './spawn';

/** One-time rewards granted when a Golden/Heroic Dedication is selected. */
export function applyDedicationSelectionRewards(state: GameState, civ: Civ): void {
  if (!goldenAgeDedicationApplies(civ, 'automatonWarfare')) return;
  const capital = state.cities.find((city) => city.owner === civ.id && city.isCapital);
  if (capital) spawnUnit(state, civ.id, 'giantDeathRobot', capital.q, capital.r);
}
