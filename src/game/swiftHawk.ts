import type { GameState, Unit } from './types';
import { getCiv, getCity, getTile } from './map';
import { gameHasExpansion } from './ruleset';

/** Apply Swift Hawk Loyalty loss when the defeated enemy occupied a rival city tile. */
export function applySwiftHawkLoyaltyLoss(
  state: GameState,
  unit: Unit,
  defeated: Unit,
  amount = 20,
): boolean {
  const civ = getCiv(state, unit.owner);
  if (civ?.civ !== 'mapuche' || !gameHasExpansion(state, 'riseAndFall')) return false;
  const defeatedTile = getTile(state, defeated.q, defeated.r);
  if (!defeatedTile || defeatedTile.owner === undefined || defeatedTile.owner === unit.owner ||
      defeatedTile.cityId === undefined) return false;
  const rival = getCiv(state, defeatedTile.owner);
  const city = getCity(state, defeatedTile.cityId);
  // Check the defeated unit's plot: ranged attackers stay outside the city,
  // while melee attackers usually move onto that plot after winning.
  if (!rival || !city || city.owner !== rival.id) return false;
  const loss = rival.age === 'golden' || rival.age === 'heroic' ? 40 : amount;
  city.loyalty = Math.max(0, (city.loyalty ?? 100) - loss);
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `Swift Hawk: ${city.name} loses ${loss} Loyalty after your unit defeats an enemy within its borders.`,
      type: 'good', q: unit.q, r: unit.r,
    });
  }
  return true;
}
