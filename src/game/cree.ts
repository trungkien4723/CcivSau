import type { Civ, GameState } from './types';
import { spawnUnit } from './spawn';

/** Nîhithaw grants one Trader the first time a Cree civilization researches Pottery. */
export function grantCreePotteryTrader(state: GameState, civ: Civ): boolean {
  if (civ.civ !== 'cree' || !civ.techs.includes('pottery') || civ.flags.creePotteryTraderGranted) return false;
  const cities = state.cities.filter((city) => city.owner === civ.id)
    .sort((a, b) => Number(b.isCapital) - Number(a.isCapital) || a.id - b.id);
  for (const city of cities) {
    const trader = spawnUnit(state, civ.id, 'trader', city.q, city.r);
    if (!trader) continue;
    civ.flags.creePotteryTraderGranted = 1;
    if (civ.isHuman) state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: 'Nîhithaw grants a free Trader for researching Pottery.', type: 'good', q: trader.q, r: trader.r,
    });
    return true;
  }
  return false;
}

/** Retry blocked free-Trader spawns and migrate eligible saves once a tile opens. */
export function processPendingCreePotteryTraders(state: GameState): void {
  for (const civ of state.civs) {
    if (civ.alive && civ.techs.includes('pottery')) grantCreePotteryTrader(state, civ);
  }
}
