import { hasActivePolicy } from './government';
import type { Civ, GameState, GreatPersonClass } from './types';
import { religionCapacity } from './religion';
import { gameHasExpansion } from './ruleset';
import { recordNobelGreatPersonPoints } from './swedenCompetitions';

/** Adds Great Person points; only Gathering Storm converts unusable points to Faith. */
export function addGreatPersonPoints(state: GameState, civ: Civ, cls: GreatPersonClass, amount: number, cityYieldAlreadyModified = false): void {
  // Mvemba cannot gain Great Prophets from any source, including global
  // policy/dedication awards that do not pass through cityStats.
  if (cls === 'prophet' && civ.civ === 'kongo' && civ.leader === 'Mvemba a Nzinga') return;
  if (!cityYieldAlreadyModified && hasActivePolicy(civ, 'collectivism')) amount *= 0.5;
  if (amount <= 0) return;
  if (civ.civ === 'maori' && cls === 'writer') {
    civ.faith += amount;
    return;
  }
  const claimed = (personClass: GreatPersonClass) => state.civs.reduce((count, player) =>
    count + player.greatPeopleRecruited.filter((entry) => entry.startsWith(`${personClass}:`)).length, 0);
  const prophetUnavailable = cls === 'prophet' && (
    civ.greatPeopleRecruited.some((entry) => entry.startsWith('prophet:')) || claimed('prophet') >= religionCapacity(state)
  );
  if (prophetUnavailable) {
    if (gameHasExpansion(state, 'gatheringStorm')) civ.faith += amount;
    return;
  }
  civ.greatPeoplePoints[cls] += amount;
  recordNobelGreatPersonPoints(state, civ, cls, amount);
}
