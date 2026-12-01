import type { GameState, Unit } from './types';
import { getCiv, getCity, getTile } from './map';
import { gameHasExpansion } from './ruleset';

/** Apply Swift Hawk Loyalty loss to the city that actually owns the affected plot. */
export function applySwiftHawkLoyaltyLoss(
  state: GameState,
  unit: Unit,
  q: number,
  r: number,
  amount: 20,
): boolean {
  const civ = getCiv(state, unit.owner);
  if (civ?.civ !== 'mapuche' || !gameHasExpansion(state, 'riseAndFall')) return false;
  const tile = getTile(state, q, r);
  if (!tile || tile.owner === undefined || tile.owner === unit.owner || tile.cityId === undefined) return false;
  const rival = getCiv(state, tile.owner);
  const city = getCity(state, tile.cityId);
  // Swift Hawk affects the city whose borders contain the plot. A nearby city
  // is not a substitute when the plot has no owning city attribution.
  if (!rival || rival.isCityState || !city || city.owner !== rival.id) return false;
  const loss = rival.age === 'golden' || rival.age === 'heroic' ? 40 : amount;
  city.loyalty = Math.max(0, (city.loyalty ?? 100) - loss);
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `Swift Hawk: ${city.name} loses ${loss} Loyalty after a unit is defeated within its borders.`,
      type: 'good', q, r,
    });
  }
  return true;
}
