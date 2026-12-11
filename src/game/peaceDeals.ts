import type { GameState, PeaceDealTerms } from './types';
import { captureCity } from './cities';
import { canMakePeace, ensureDiplomacy, makePeace } from './diplomacy';
import { hexDistance } from './hex';
import { getCiv } from './map';
import { gameSpeedCostMultiplier } from './speed';
import { civFieldStrengthEstimate } from './combat';

export type AIPeaceOfferResolution = 'accepted' | 'rejected' | 'invalid';
export type AIPeaceOfferBlocker = 'invalid-parties' | 'cannot-make-peace' | 'offer-pending' |
  'declined-cooldown' | 'domination-goal' | 'invalid-terms';

function cityValue(state: GameState, cityId: number | undefined, ownerId: number): number {
  const city = cityId === undefined ? undefined : state.cities.find((candidate) =>
    candidate.id === cityId && candidate.owner === ownerId);
  if (!city) return 0;
  const districts = state.tiles.filter((tile) => tile.cityId === city.id && tile.district).length;
  return Math.round(city.pop * 90 + districts * 70 + (city.originalCapital ? 500 : 0));
}

function fieldStrength(state: GameState, ownerId: number, opponentId: number): number {
  return civFieldStrengthEstimate(state, ownerId, opponentId);
}

function majorCapitalsStillNeeded(state: GameState, civId: number) {
  return state.cities.filter((city) => city.originalCapital && city.owner !== civId &&
    !getCiv(state, city.originalOwner)?.isCityState);
}

function hasActiveSiegePressure(state: GameState, attackerId: number, defenderId: number): boolean {
  return state.cities.some((city) => {
    if (city.owner !== defenderId) return false;
    const attackers = state.units.filter((unit) => unit.owner === attackerId && unit.hp > 0 &&
      !['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'rockBand', 'spy'].includes(unit.type) &&
      hexDistance(unit.q, unit.r, city.q, city.r) <= (city.originalCapital ? 4 : 3)).length;
    // A city can still be under an active offensive before its HP drops:
    // attackers may be staging, moving through a congested siege ring, or
    // recovering between attacks. Do not classify that front as stale solely
    // because city healing has erased the previous turn's damage.
    return attackers >= (city.originalCapital ? 1 : 2);
  });
}

export function shouldContinueDominationWar(
  state: GameState,
  civId: number,
  opponentId: number,
  losing: boolean,
  cityFromOffererId: number | undefined,
  goldFromRecipient: number,
): boolean {
  const civ = getCiv(state, civId);
  if (civ?.aiVictoryGoal !== 'domination') return false;
  const offeredCity = cityFromOffererId === undefined ? undefined
    : state.cities.find((city) => city.id === cityFromOffererId && city.owner === civId);
  if (offeredCity?.originalCapital && offeredCity.originalOwner !== civId &&
      !getCiv(state, offeredCity.originalOwner)?.isCityState) return true;
  // Do not let a Domination AI pay its opponent to end a war and hand back a
  // city it just conquered. A weak field-strength estimate can mark the AI as
  // "losing" immediately after a costly capture, but the territory itself is
  // lasting campaign progress and is worth more than a small peace payment.
  if (offeredCity?.originalOwner === opponentId && goldFromRecipient < cityValue(state, offeredCity.id, civId)) {
    return true;
  }
  const war = civ?.diplomacy[opponentId];
  // A Domination goal cannot keep blocking peace forever: after 30 war turns,
  // let either side reset a stale front when there is no active city siege.
  // Holding the opponent's original Capital is already lasting progress; it
  // must not force the AI to fight over every secondary city before moving on.
  if (war?.war && war.warTurns >= 30 && !hasActiveSiegePressure(state, civId, opponentId)) {
    return false;
  }
  const capitalsStillNeeded = majorCapitalsStillNeeded(state, civId).length > 0;
  return capitalsStillNeeded && !losing && goldFromRecipient < 150;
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

export function createAIPeaceOffer(state: GameState, fromId: number, toId: number, losing: boolean,
  onBlocked?: (reason: AIPeaceOfferBlocker) => void): boolean {
  const from = getCiv(state, fromId);
  const to = getCiv(state, toId);
  if (!from || !to || from.isHuman || to.isHuman || from.isCityState || to.isCityState ||
      !canMakePeace(state, fromId, toId)) {
    onBlocked?.('invalid-parties');
    return false;
  }
  const relation = ensureDiplomacy(from, toId);
  const recipientRelation = ensureDiplomacy(to, fromId);
  if (relation.peaceOfferPending) {
    onBlocked?.('offer-pending');
    return false;
  }
  if ((relation.peaceOfferDeclinedUntilTurn ?? 0) > state.turn) {
    onBlocked?.('declined-cooldown');
    return false;
  }

  const returnCity = losing && state.cities.filter((city) => city.owner === fromId).length > 1
    ? state.cities.filter((city) => city.owner === fromId && city.originalOwner === toId && !city.isCapital &&
      !(from.aiVictoryGoal === 'domination' && city.originalCapital))
      .sort((a, b) => a.pop - b.pop || a.id - b.id)[0]
    : undefined;
  const amount = Math.min(Math.max(0, Math.floor(relation.warTurns * 10)),
    Math.max(0, Math.floor(losing ? from.gold : to.gold)));
  if (shouldContinueDominationWar(state, fromId, toId, losing, returnCity?.id, losing ? 0 : amount)) {
    onBlocked?.('domination-goal');
    return false;
  }
  const terms: PeaceDealTerms = {
    fromCivId: fromId,
    toCivId: toId,
    goldFromOfferer: losing ? amount : 0,
    goldFromRecipient: losing ? 0 : amount,
    cityFromOffererId: returnCity?.id,
  };
  if (peaceDealBlocker(state, terms)) {
    onBlocked?.('invalid-terms');
    return false;
  }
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
  const warDuration = view.warTurns;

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
  // A single attacker can be decisive against a damaged original capital;
  // require a larger force before treating pressure on an ordinary city as
  // an imminent siege. This protects a live assault from a small peace offer.
  const activeSiegePressure = hasActiveSiegePressure(state, offererId, recipientId);
  const recipientOffensivePressure = hasActiveSiegePressure(state, recipientId, offererId);
  const requiredCapital = majorCapitalsStillNeeded(state, recipientId)
    .filter((city) => city.owner === offererId && city.originalCapital)
    .sort((a, b) => a.id - b.id)[0];
  // Peace is strategic relief only if it does not abandon a Capital this
  // Domination AI still needs. Even without units adjacent to the Capital, tie
  // the compensation floor to that city's value; otherwise a modest Gold
  // offer can erase the final victory objective as soon as the front goes stale.
  const dominationSiegeCompensation = requiredCapital
    ? Math.max(150, Math.ceil(cityValue(state, requiredCapital.id, offererId) * 0.5))
    : 150;
  const rejectsSmallOfferDuringSiege = activeSiegePressure && terms.cityFromOffererId === undefined &&
    terms.cityFromRecipientId === undefined && (terms.goldFromOfferer ?? 0) < 150;
  const recipientIsPursuingDomination = recipient.aiVictoryGoal === 'domination';
  const staleDominationWar = recipientIsPursuingDomination && warDuration >= 30 &&
    !recipientOffensivePressure && !requiredCapital;
  const givesAwayCapturedCapital = shouldContinueDominationWar(state, offererId, recipientId, true, terms.cityFromOffererId, 0) &&
    !!state.cities.find((city) => city.id === terms.cityFromOffererId)?.originalCapital;
  const capitalsStillNeeded = majorCapitalsStillNeeded(state, recipientId);
  const resolvesDominationVictory = capitalsStillNeeded.length > 0 && capitalsStillNeeded.every((city) =>
    city.id === terms.cityFromOffererId);
  const isClearlyLosing = fieldStrength(state, recipientId, offererId) <
    fieldStrength(state, offererId, recipientId) * 0.65;
  // Keep a Domination AI from abandoning a viable conquest for a token payment.
  // Compensation scales with an original Capital under active pressure, while
  // a badly outmatched force can still take a no-cost exit.
  const rejectsUncompensatedPeaceDuringDomination = recipientIsPursuingDomination &&
    capitalsStillNeeded.length > 0 && !resolvesDominationVictory && !isClearlyLosing && !staleDominationWar &&
    recipientCost > -dominationSiegeCompensation;
  const accepted = !blocker && !givesAwayCapturedCapital && !rejectsSmallOfferDuringSiege &&
    !rejectsUncompensatedPeaceDuringDomination && recipientCost <= 150 + desperation;
  if (accepted) {
    const from = getCiv(state, terms.fromCivId)!;
    const to = getCiv(state, terms.toCivId)!;
    if (!makePeace(state, from.id, to.id)) return 'invalid';
    if (warDuration >= 12 && terms.cityFromOffererId === undefined && terms.cityFromRecipientId === undefined) {
      // A no-concession peace after a long stalemate needs breathing room
      // beyond the standard treaty; otherwise the same fronts can reopen as
      // soon as the ten-turn treaty expires, with no change in the situation.
      const cooldownUntil = state.turn + 20;
      view.aiWarCooldownUntilTurn = Math.max(view.aiWarCooldownUntilTurn ?? 0, cooldownUntil);
      offererView.aiWarCooldownUntilTurn = Math.max(offererView.aiWarCooldownUntilTurn ?? 0, cooldownUntil);
    }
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
