import type { Civ, GameState, LuxuryResourceDeal } from './types';
import { RESOURCE_BY_ID, resourceImprovementForTile } from './data/terrain';
import { getSuzerain } from './mods';
import { gameSpeedCostMultiplier } from './speed';

export interface LuxuryDealOption {
  resourceId: string;
  name: string;
  availableCopies: number;
}

/** Permanent Luxury copies created by Great Person retirement, keyed by resource ID. */
export function freeLuxuryResourceCopies(civ: Civ, resourceId?: string): Map<string, number> {
  const prefix = 'greatPersonLuxuryCopy:';
  return new Map(Object.entries(civ.flags)
    .filter(([key, amount]) => key.startsWith(prefix) && Number.isFinite(amount) && amount > 0 &&
      (!resourceId || key.slice(prefix.length) === resourceId))
    .map(([key, amount]) => [key.slice(prefix.length), Math.floor(amount)]));
}

/** Count usable copies in owned territory; suzerain territory is access, not tradable inventory. */
export function ownedLuxuryCopies(state: GameState, civId: number, resourceId?: string): Map<string, number> {
  const copies = new Map<string, number>();
  for (const tile of state.tiles) {
    if (tile.owner !== civId || !tile.resource || resourceId && tile.resource !== resourceId) continue;
    const resource = RESOURCE_BY_ID[tile.resource];
    if (resource?.kind !== 'luxury') continue;
    const cityCenter = state.cities.some((city) => city.owner === civId && city.q === tile.q && city.r === tile.r);
    const improvement = resourceImprovementForTile(resource, tile);
    const improved = !!improvement && tile.improvement === improvement && !tile.improvementPillaged;
    if (!cityCenter && !improved) continue;
    copies.set(resource.id, (copies.get(resource.id) ?? 0) + 1);
  }
  const civ = state.civs.find((entry) => entry.id === civId);
  if (civ) for (const [id, count] of freeLuxuryResourceCopies(civ, resourceId)) {
    if (RESOURCE_BY_ID[id]?.kind === 'luxury') copies.set(id, (copies.get(id) ?? 0) + count);
  }
  return copies;
}

export function luxuryTradeOptions(state: GameState, sellerId: number): LuxuryDealOption[] {
  const rawCopies = ownedLuxuryCopies(state, sellerId);
  const exported = new Map<string, number>();
  for (const deal of state.luxuryResourceDeals ?? []) {
    if (deal.sellerId === sellerId && deal.turnsRemaining > 0) exported.set(deal.resourceId, (exported.get(deal.resourceId) ?? 0) + 1);
  }
  return [...rawCopies].flatMap(([resourceId, count]) => {
    const availableCopies = count - (exported.get(resourceId) ?? 0);
    const resource = RESOURCE_BY_ID[resourceId];
    return availableCopies > 1 && resource ? [{ resourceId, name: resource.name, availableCopies: availableCopies - 1 }] : [];
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export function createLuxuryResourceDeal(
  state: GameState, sellerId: number, buyerId: number, resourceId: string, goldPerTurn = 2,
): { ok: boolean; reason?: string; deal?: LuxuryResourceDeal } {
  const seller = state.civs.find((civ) => civ.id === sellerId);
  const buyer = state.civs.find((civ) => civ.id === buyerId);
  if (!seller?.alive || !buyer?.alive || seller.isCityState || buyer.isCityState || seller.id === buyer.id) {
    return { ok: false, reason: 'Luxury transfers require two living major civilizations.' };
  }
  if (RESOURCE_BY_ID[resourceId]?.kind !== 'luxury') return { ok: false, reason: 'Choose a Luxury resource.' };
  if (!Number.isInteger(goldPerTurn) || goldPerTurn < 0) return { ok: false, reason: 'Gold per turn must be a non-negative whole number.' };
  const sellerRelation = seller.diplomacy[buyer.id];
  const buyerRelation = buyer.diplomacy[seller.id];
  if (!sellerRelation?.met || !buyerRelation?.met) return { ok: false, reason: 'You have not met this civilization.' };
  if (sellerRelation.war || buyerRelation.war) return { ok: false, reason: 'Luxury deals cannot be made during war.' };
  const aiParty = seller.isHuman ? buyer : buyer.isHuman ? seller : undefined;
  const humanParty = seller.isHuman ? seller : buyer.isHuman ? buyer : undefined;
  if (aiParty && humanParty && (aiParty.diplomacy[humanParty.id]?.attitude ?? 0) < -10) {
    return { ok: false, reason: 'They refuse this Luxury deal while relations are poor.' };
  }
  const available = luxuryTradeOptions(state, seller.id).find((entry) => entry.resourceId === resourceId);
  if (!available) return { ok: false, reason: 'You need at least one uncommitted surplus copy of this Luxury.' };
  const duration = Math.max(1, Math.round(30 * gameSpeedCostMultiplier(state.gameSpeed)));
  const deals = state.luxuryResourceDeals ??= [];
  const deal: LuxuryResourceDeal = {
    id: deals.reduce((max, entry) => Math.max(max, entry.id), 0) + 1,
    resourceId, sellerId, buyerId, goldPerTurn, turnsRemaining: duration,
  };
  deals.push(deal);
  sellerRelation.attitude += 2;
  buyerRelation.attitude += 2;
  for (const civ of [seller, buyer]) {
    if (!civ.isHuman) continue;
    const other = civ.id === seller.id ? buyer : seller;
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `${RESOURCE_BY_ID[resourceId]?.name ?? resourceId} Luxury deal with ${other.leader}: ${civ.id === seller.id ? `+${goldPerTurn}` : `−${goldPerTurn}`} Gold per turn for ${duration} turns.`,
      type: 'diplo',
    });
  }
  return { ok: true, deal };
}

/** Shared Luxury access makes a traded type available for Amenities and leader effects. */
export function incomingLuxuryResourceIds(state: GameState, civId: number): string[] {
  return [...new Set((state.luxuryResourceDeals ?? []).filter((deal) =>
    deal.buyerId === civId && deal.turnsRemaining > 0 &&
      state.civs.some((civ) => civ.id === deal.sellerId && civ.alive) &&
      !state.civs.find((civ) => civ.id === civId)?.diplomacy[deal.sellerId]?.war,
  ).map((deal) => deal.resourceId))];
}

export function netLuxuryCopies(state: GameState, civ: Civ): Map<string, number> {
  const copies = ownedLuxuryCopies(state, civ.id);
  // Suzerain access contributes Luxury types but cannot be sold as the player's copies.
  for (const tile of state.tiles) {
    const owner = state.civs.find((entry) => entry.id === tile.owner);
    if (!owner?.isCityState || getSuzerain(state, owner.id) !== civ.id || !tile.resource) continue;
    const resource = RESOURCE_BY_ID[tile.resource];
    if (resource?.kind !== 'luxury') continue;
    const cityCenter = state.cities.some((city) => city.owner === owner.id && city.q === tile.q && city.r === tile.r);
    const improvement = resourceImprovementForTile(resource, tile);
    const improved = !!improvement && tile.improvement === improvement && !tile.improvementPillaged;
    if (cityCenter || improved) copies.set(resource.id, (copies.get(resource.id) ?? 0) + 1);
  }
  for (const deal of state.luxuryResourceDeals ?? []) {
    const seller = state.civs.find((entry) => entry.id === deal.sellerId);
    const buyer = state.civs.find((entry) => entry.id === deal.buyerId);
    if (deal.turnsRemaining <= 0 || !seller?.alive || !buyer?.alive || seller.diplomacy[buyer.id]?.war) continue;
    if (deal.sellerId === civ.id) copies.set(deal.resourceId, (copies.get(deal.resourceId) ?? 0) - 1);
    if (deal.buyerId === civ.id) copies.set(deal.resourceId, (copies.get(deal.resourceId) ?? 0) + 1);
  }
  return copies;
}

/** Age active deals once per world turn; war, elimination or lost stock cancels a transfer. */
export function processLuxuryResourceDeals(state: GameState): void {
  const deals = state.luxuryResourceDeals ?? [];
  const outgoingUsed = new Map<string, number>();
  const valid: LuxuryResourceDeal[] = [];
  const notifyParties = (deal: LuxuryResourceDeal, message: string) => {
    for (const civ of state.civs) {
      if (!civ.isHuman || civ.id !== deal.sellerId && civ.id !== deal.buyerId) continue;
      state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: civ.id, text: message, type: 'diplo' });
    }
  };
  for (const deal of deals.sort((a, b) => a.id - b.id)) {
    const seller = state.civs.find((civ) => civ.id === deal.sellerId);
    const buyer = state.civs.find((civ) => civ.id === deal.buyerId);
    const key = `${deal.sellerId}:${deal.resourceId}`;
    const raw = ownedLuxuryCopies(state, deal.sellerId, deal.resourceId).get(deal.resourceId) ?? 0;
    const already = outgoingUsed.get(key) ?? 0;
    const atWar = !!seller?.diplomacy[deal.buyerId]?.war || !!buyer?.diplomacy[deal.sellerId]?.war;
    if (!seller?.alive || !buyer?.alive || atWar || raw - already <= 1) {
      notifyParties(deal, `${RESOURCE_BY_ID[deal.resourceId]?.name ?? deal.resourceId} Luxury deal ended because its resource was no longer available or the civilizations entered a war.`);
      continue;
    }
    outgoingUsed.set(key, already + 1);
    const left = deal.turnsRemaining - 1;
    if (left <= 0) {
      notifyParties(deal, `${RESOURCE_BY_ID[deal.resourceId]?.name ?? deal.resourceId} Luxury deal has expired.`);
      continue;
    }
    deal.turnsRemaining = left;
    valid.push(deal);
  }
  state.luxuryResourceDeals = valid;
}
