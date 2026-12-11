import type { Civ, GameState } from './types';
import { RESOURCE_BY_ID } from './data/terrain';
import { gameHasExpansion, resourceRevealTech } from './ruleset';
import { createLuxuryResourceDeal, luxuryTradeOptions } from './luxuryDeals';
import { addStrategicResource, strategicResourceAccessCount, strategicResourceStockpileCap } from './resources';
import { getCiv } from './map';
import { gameSpeedCostMultiplier } from './speed';

export interface TradeableResourceOption {
  resourceId: string;
  name: string;
  kind: 'luxury' | 'strategic';
  available: number;
  /** Gathering Storm exchanges strategic stockpile in a one-time lump sum. */
  lumpSum: boolean;
}

/** Bonus resources such as Cattle are deliberately excluded: Civ VI does not permit trading them. */
export function tradeableResourceOptions(state: GameState, civId: number): TradeableResourceOption[] {
  const civ = getCiv(state, civId);
  if (!civ) return [];
  const options: TradeableResourceOption[] = luxuryTradeOptions(state, civId).map((entry) => ({
    resourceId: entry.resourceId, name: entry.name, kind: 'luxury', available: entry.availableCopies, lumpSum: false,
  }));
  const gatheringStorm = gameHasExpansion(state, 'gatheringStorm');
  for (const resource of Object.values(RESOURCE_BY_ID)) {
    const revealTech = resourceRevealTech(state, resource);
    if (resource.kind !== 'strategic' || revealTech && !civ.techs.includes(revealTech)) continue;
    const available = gatheringStorm
      ? Math.max(0, Math.floor(civ.strategicStockpile[resource.id] ?? 0))
      : strategicResourceAccessCount(state, civ, resource.id);
    if (available > 0) options.push({ resourceId: resource.id, name: resource.name, kind: 'strategic', available, lumpSum: gatheringStorm });
  }
  return options.sort((a, b) => a.name.localeCompare(b.name));
}

export function tradeResourceAvailable(state: GameState, civId: number, resourceId: string, amount: number): boolean {
  if (!Number.isInteger(amount) || amount <= 0) return false;
  return tradeableResourceOptions(state, civId).some((entry) => entry.resourceId === resourceId && entry.available >= amount);
}

/** Apply a resource item after both parties have agreed to the trade table. */
export function transferTradeResource(
  state: GameState, seller: Civ, buyer: Civ, resourceId: string, amount: number, goldPerTurn = 0,
): { ok: boolean; reason?: string } {
  if (!tradeResourceAvailable(state, seller.id, resourceId, amount)) return { ok: false, reason: 'The seller no longer has enough of that resource.' };
  const resource = RESOURCE_BY_ID[resourceId];
  if (resource?.kind === 'luxury') {
    for (let copy = 0; copy < amount; copy++) {
      const result = createLuxuryResourceDeal(state, seller.id, buyer.id, resourceId, goldPerTurn);
      if (!result.ok) return { ok: false, reason: result.reason };
    }
    return { ok: true };
  }
  if (resource?.kind !== 'strategic') return { ok: false, reason: 'Bonus resources cannot be traded.' };
  if (gameHasExpansion(state, 'gatheringStorm')) {
    const room = strategicResourceStockpileCap(state, buyer) - (buyer.strategicStockpile[resourceId] ?? 0);
    if (room < amount) return { ok: false, reason: 'The buyer does not have enough stockpile capacity.' };
    seller.strategicStockpile[resourceId] = (seller.strategicStockpile[resourceId] ?? 0) - amount;
    const added = addStrategicResource(state, buyer, resourceId, amount);
    return added === amount ? { ok: true } : { ok: false, reason: 'The resource stockpile could not accept the full amount.' };
  }
  const deals = state.strategicResourceAccessDeals ??= [];
  deals.push({ id: deals.reduce((max, deal) => Math.max(max, deal.id), 0) + 1,
    sellerId: seller.id, buyerId: buyer.id, resourceId, amount,
    turnsRemaining: Math.max(1, Math.round(30 * gameSpeedCostMultiplier(state.gameSpeed))) });
  return { ok: true };
}
