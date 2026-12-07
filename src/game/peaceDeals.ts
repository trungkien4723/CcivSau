import type { GameState, PeaceDealTerms } from './types';
import { captureCity } from './cities';
import { canMakePeace, ensureDiplomacy, makePeace } from './diplomacy';
import { hexDistance } from './hex';
import { getCiv } from './map';
import { gameSpeedCostMultiplier } from './speed';

export type AIPeaceOfferResolution = 'accepted' | 'rejected' | 'invalid';

function cityValue(state: GameState, cityId: number | undefined, ownerId: number): number {
  const city = cityId === undefined ? undefined : state.cities.find((candidate) =>
    candidate.id === cityId && candidate.owner === ownerId);
  if (!city) return 0;
  const districts = state.tiles.filter((tile) => tile.cityId === city.id && tile.district).length;
  return Math.round(city.pop * 90 + districts * 70 + (city.originalCapital ? 500 : 0));
}

function peaceDealBlocker(state: GameState, terms: PeaceDealTerms): string | null {
  const from = getCiv(state, terms.fromCivId);
  const to = getCiv(state, terms.toCivId);
  if (!from || !to || from.id === to.id || from.isCityState || to.isCityState || from.isHuman || to.isHuman) return 'Peace deal parties are invalid.';
  if (!canMakePeace(state, from.id, to.id)) return 'These civilizations cannot currently make peace.';
  for (const amount of [terms.goldFromOfferer ?? 0, terms.goldFromRecipient ?? 0]) {
    if (!Number.isFinite(amount) || amount < 0 || !Number.isInteger(amount)) return 'Peace deal gold must be a non-negative whole number.';
  }
  if (from.gold < (terms.goldFromOfferer ?? 0) || to.gold < (terms.goldFromRecipient ?? 0)) return 'A civilization cannot afford this peace deal.';
  for (const [cityId, ownerId] of [[terms.cityFromOffererId, from.id], [terms.cityFromRecipientId, to.id]] as const) {
    if (cityId === undefined) continue;
    const city = state.cities.find((candidate) => candidate.id === cityId);
    if (!city || city.owner !== ownerId || city.isCapital || state.cities.filter((owned) => owned.owner === ownerId).length <= 1) {
      return 'A city in this peace deal is no longer transferable.';
    }
  }
  return null;
}

export function createAIPeaceOffer(state: GameState, fromId: number, toId: number, losing: boolean): boolean {
  const from = getCiv(state, fromId);
  const to = getCiv(state, toId);
  if (!from || !to || from.isHuman || to.isHuman || from.isCityState || to.isCityState ||
      !canMakePeace(state, fromId, toId)) return false;
  const relation = ensureDiplomacy(from, toId);
  const recipientRelation = ensureDiplomacy(to, fromId);
  if (relation.peaceOfferPending || (relation.peaceOfferDeclinedUntilTurn ?? 0) > state.turn) return false;

  const returnCity = losing && state.cities.filter((city) => city.owner === fromId).length > 1
    ? state.cities.filter((city) => city.owner === fromId && city.originalOwner === toId && !city.isCapital)
      .sort((a, b) => a.pop - b.pop || a.id - b.id)[0]
    : undefined;
  const amount = Math.min(Math.max(0, Math.floor(relation.warTurns * 10)), losing ? from.gold : to.gold);
  const terms: PeaceDealTerms = {
    fromCivId: fromId,
    toCivId: toId,
    goldFromOfferer: losing ? amount : 0,
    goldFromRecipient: losing ? 0 : amount,
    cityFromOffererId: returnCity?.id,
  };
  if (peaceDealBlocker(state, terms)) return false;
  relation.peaceOfferPending = recipientRelation.peaceOfferPending = true;
  relation.peaceOfferTerms = recipientRelation.peaceOfferTerms = terms;
  return true;
}

export function resolveAIPeaceOffer(state: GameState, recipientId: number, offererId: number): AIPeaceOfferResolution {
  const recipient = getCiv(state, recipientId);
  const offerer = getCiv(state, offererId);
  if (!recipient || !offerer || recipient.isHuman || offerer.isHuman) return 'invalid';
  const view = ensureDiplomacy(recipient, offererId);
  const offererView = ensureDiplomacy(offerer, recipientId);
  const terms = view.peaceOfferTerms;
  if (!view.war || !view.peaceOfferPending || !terms || terms.toCivId !== recipientId || terms.fromCivId !== offererId) return 'invalid';

  const blocker = peaceDealBlocker(state, terms);
  const militaryCount = (ownerId: number) => state.units.filter((unit) => unit.owner === ownerId && unit.hp > 0 &&
    !['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'rockBand', 'spy'].includes(unit.type)).length;
  const recipientCost = (terms.goldFromRecipient ?? 0) + cityValue(state, terms.cityFromRecipientId, recipientId) -
    (terms.goldFromOfferer ?? 0) - cityValue(state, terms.cityFromOffererId, offererId);
  const desperation = Math.max(0, view.warTurns * 35 +
    (militaryCount(recipientId) - militaryCount(offererId)) * 18);
  // Do not let a small Gold payment interrupt a productive siege. A damaged
  // enemy city with multiple friendly units in striking distance is a concrete
  // sign that peace would throw away imminent military progress. A meaningful
  // city concession from the offerer can still make the deal acceptable.
  const activeSiegePressure = state.cities.some((city) => city.owner === offererId && city.hp <= 160 &&
    state.units.filter((unit) => unit.owner === recipientId && unit.hp > 0 &&
      !['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'rockBand', 'spy'].includes(unit.type) &&
      hexDistance(unit.q, unit.r, city.q, city.r) <= 3).length >= 2);
  const rejectsSmallOfferDuringSiege = activeSiegePressure && terms.cityFromOffererId === undefined &&
    terms.cityFromRecipientId === undefined && (terms.goldFromOfferer ?? 0) < 150;
  const accepted = !blocker && !rejectsSmallOfferDuringSiege && recipientCost <= 150 + desperation;
  if (accepted) {
    const from = getCiv(state, terms.fromCivId)!;
    const to = getCiv(state, terms.toCivId)!;
    if (!makePeace(state, from.id, to.id)) return 'invalid';
    from.gold -= terms.goldFromOfferer ?? 0;
    to.gold += terms.goldFromOfferer ?? 0;
    to.gold -= terms.goldFromRecipient ?? 0;
    from.gold += terms.goldFromRecipient ?? 0;
    const offeredCity = terms.cityFromOffererId === undefined ? undefined
      : state.cities.find((city) => city.id === terms.cityFromOffererId);
    const recipientCity = terms.cityFromRecipientId === undefined ? undefined
      : state.cities.find((city) => city.id === terms.cityFromRecipientId);
    if (offeredCity) captureCity(state, offeredCity, to.id, 'peaceDeal');
    if (recipientCity) captureCity(state, recipientCity, from.id, 'peaceDeal');
    return 'accepted';
  }
  delete view.peaceOfferPending;
  delete view.peaceOfferTerms;
  delete offererView.peaceOfferPending;
  delete offererView.peaceOfferTerms;
  offererView.peaceOfferDeclinedUntilTurn = state.turn + Math.max(5, Math.round(10 * gameSpeedCostMultiplier(state.gameSpeed)));
  return blocker ? 'invalid' : 'rejected';
}
