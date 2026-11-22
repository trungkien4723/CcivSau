import type { City, Civ, GameState, ProductionItem, Unit } from './types';
import { getCiv, getCity, getTile } from './map';
import {
  buyWithFaith, buyWithGold, canFoundCity, cancelQueueItem, moveQueueItem, productionBlockerReason,
  productionOptions, queueItem,
} from './cities';
import {
  attackTargets, canAttackCity, canAttackUnit, combatPrediction, resolveCityCombat, resolveUnitCombat,
} from './combat';
import {
  buildImprovement, disbandUnit, establishRouteWithUnit, fortifyUnit, foundCityWithUnit,
  moveUnit, promoteUnit, spreadReligionWithUnit, validImprovementsForTile,
} from './units';
import {
  availableCivics, availableTechs, civicPercent, researchPercent, startCivic, startResearch,
} from './research';
import {
  availablePantheons, availableReligionNames, availableBeliefs, canFoundPantheon, canFoundReligion,
  foundPantheon, foundReligion,
} from './religion';
import { canRecruit, recruitGreatPerson, availableGreatPeople } from './greatPeople';
import {
  canDeclareWar, canMakePeace, declareFriendship, declareWar, denounce, giftGold, greetCiv, makePeace,
  sendEnvoy, toggleOpenBorders, toggleTradeAgreement,
} from './diplomacy';
import { adoptGovernment, availableGovernments, policySlots, setPolicies, togglePolicy } from './politics';
import { tradeRouteCapacity, tradeRouteTargets } from './trade';
import { endTurn } from './turn';
import { autosave } from './save';

export interface ActionResult {
  ok: boolean;
  reason?: string;
}

function humanCiv(state: GameState): Civ | undefined {
  return getCiv(state, state.humanCiv);
}

function ownUnit(state: GameState, unitId: number): Unit | undefined {
  const unit = state.units.find((u) => u.id === unitId);
  if (!unit || unit.owner !== state.humanCiv) return undefined;
  return unit;
}

function ownCity(state: GameState, cityId: number): City | undefined {
  const city = getCity(state, cityId);
  if (!city || city.owner !== state.humanCiv) return undefined;
  return city;
}

export function foundCityAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return foundCityWithUnit(state, unit);
}

export function moveUnitAction(state: GameState, unitId: number, q: number, r: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  const moved = moveUnit(state, unit, q, r);
  return moved ? { ok: true } : { ok: false, reason: 'Cannot reach that tile.' };
}

export function attackUnitAction(state: GameState, attackerId: number, defenderId: number): ActionResult {
  const attacker = ownUnit(state, attackerId);
  const defender = state.units.find((u) => u.id === defenderId);
  if (!attacker || !defender) return { ok: false, reason: 'No such unit.' };
  if (!canAttackUnit(state, attacker, defender)) return { ok: false, reason: 'Cannot attack that unit.' };
  const result = resolveUnitCombat(state, attacker, defender);
  return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}

export function attackCityAction(state: GameState, attackerId: number, cityId: number): ActionResult {
  const attacker = ownUnit(state, attackerId);
  const city = getCity(state, cityId);
  if (!attacker || !city) return { ok: false, reason: 'No such target.' };
  if (!canAttackCity(state, attacker, city)) return { ok: false, reason: 'Cannot attack that city.' };
  const result = resolveCityCombat(state, attacker, city);
  return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}

export function fortifyAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  fortifyUnit(unit);
  return { ok: true };
}

export function disbandAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  disbandUnit(state, unit);
  return { ok: true };
}

export function buildImprovementAction(state: GameState, unitId: number, improvementId: string): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return buildImprovement(state, unit, improvementId);
}

export function promoteAction(state: GameState, unitId: number, promotionId: string): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return promoteUnit(state, unit, promotionId) ? { ok: true } : { ok: false, reason: 'Promotion unavailable.' };
}

export function spreadReligionAction(state: GameState, unitId: number, cityId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return spreadReligionWithUnit(state, unit, cityId);
}

export function establishTradeRouteAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return establishRouteWithUnit(state, unit);
}

export function endTurnAction(state: GameState): ActionResult {
  endTurn(state);
  autosave(state);
  return { ok: true };
}

export function setResearchAction(state: GameState, techId: string): ActionResult {
  const civ = humanCiv(state);
  if (!civ) return { ok: false, reason: 'No civilization.' };
  return startResearch(state, civ, techId) ? { ok: true } : { ok: false, reason: 'Technology unavailable.' };
}

export function setCivicAction(state: GameState, civicId: string): ActionResult {
  const civ = humanCiv(state);
  if (!civ) return { ok: false, reason: 'No civilization.' };
  return startCivic(state, civ, civicId) ? { ok: true } : { ok: false, reason: 'Civic unavailable.' };
}

export function setCityProductionAction(state: GameState, cityId: number, item: ProductionItem): ActionResult {
  const city = ownCity(state, cityId);
  if (!city) return { ok: false, reason: 'No such city.' };
  const reason = productionBlockerReason(state, city, item);
  if (reason) return { ok: false, reason };
  const queued = queueItem(state, city, item);
  return queued ? { ok: true } : { ok: false, reason: 'Already in the production queue.' };
}

export function cancelProductionAction(state: GameState, cityId: number, index: number): ActionResult {
  const city = ownCity(state, cityId);
  if (!city) return { ok: false, reason: 'No such city.' };
  cancelQueueItem(city, index);
  return { ok: true };
}

export function moveProductionAction(state: GameState, cityId: number, index: number, delta: number): ActionResult {
  const city = ownCity(state, cityId);
  if (!city) return { ok: false, reason: 'No such city.' };
  moveQueueItem(city, index, delta);
  return { ok: true };
}

export function setCityFocusAction(state: GameState, cityId: number, focus: City['focus']): ActionResult {
  const city = ownCity(state, cityId);
  if (!city) return { ok: false, reason: 'No such city.' };
  city.focus = focus;
  return { ok: true };
}

export function buyGoldAction(state: GameState, cityId: number, kind: 'unit' | 'building', id: string): ActionResult {
  const city = ownCity(state, cityId);
  if (!city) return { ok: false, reason: 'No such city.' };
  return buyWithGold(state, city, kind, id);
}

export function buyFaithAction(state: GameState, cityId: number, unitId: string): ActionResult {
  const city = ownCity(state, cityId);
  if (!city) return { ok: false, reason: 'No such city.' };
  return buyWithFaith(state, city, unitId);
}

export function adoptGovernmentAction(state: GameState, governmentId: string): ActionResult {
  const civ = humanCiv(state);
  if (!civ) return { ok: false, reason: 'No civilization.' };
  return adoptGovernment(state, civ, governmentId);
}

export function setPoliciesAction(state: GameState, policyIds: string[]): ActionResult {
  const civ = humanCiv(state);
  if (!civ) return { ok: false, reason: 'No civilization.' };
  return setPolicies(state, civ, policyIds);
}

export function togglePolicyAction(state: GameState, policyId: string): ActionResult {
  const civ = humanCiv(state);
  if (!civ) return { ok: false, reason: 'No civilization.' };
  return togglePolicy(state, civ, policyId);
}

export function foundPantheonAction(state: GameState, beliefId: string): ActionResult {
  const civ = humanCiv(state);
  if (!civ) return { ok: false, reason: 'No civilization.' };
  return foundPantheon(state, civ, beliefId);
}

export function foundReligionAction(state: GameState, name: string, beliefs: string[]): ActionResult {
  const civ = humanCiv(state);
  if (!civ) return { ok: false, reason: 'No civilization.' };
  const result = foundReligion(state, civ, { name, beliefs });
  return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}

export function recruitGreatPersonAction(state: GameState, personId: string): ActionResult {
  const civ = humanCiv(state);
  if (!civ) return { ok: false, reason: 'No civilization.' };
  return recruitGreatPerson(state, civ, personId);
}

export function sendEnvoyAction(state: GameState, cityStateId: number): ActionResult {
  const result = sendEnvoy(state, state.humanCiv, cityStateId);
  return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}

export function declareWarAction(state: GameState, targetId: number): ActionResult {
  const check = canDeclareWar(state, state.humanCiv, targetId);
  if (!check.ok) return { ok: false, reason: check.reason };
  return declareWar(state, state.humanCiv, targetId) ? { ok: true } : { ok: false, reason: 'Could not declare war.' };
}

export function makePeaceAction(state: GameState, targetId: number): ActionResult {
  if (!canMakePeace(state, state.humanCiv, targetId)) return { ok: false, reason: 'You are not at war.' };
  return makePeace(state, state.humanCiv, targetId) ? { ok: true } : { ok: false, reason: 'Could not make peace.' };
}

export function declareFriendshipAction(state: GameState, targetId: number): ActionResult {
  return declareFriendship(state, state.humanCiv, targetId) ? { ok: true } : { ok: false, reason: 'Cannot declare friendship.' };
}

export function denounceAction(state: GameState, targetId: number): ActionResult {
  return denounce(state, state.humanCiv, targetId) ? { ok: true } : { ok: false, reason: 'Cannot denounce this civilization.' };
}

export function greetAction(state: GameState, targetId: number): ActionResult {
  return greetCiv(state, state.humanCiv, targetId)
    ? { ok: true }
    : { ok: false, reason: 'You have already greeted them.' };
}

export function openBordersAction(state: GameState, targetId: number): ActionResult {
  const r = toggleOpenBorders(state, state.humanCiv, targetId);
  return { ok: r.ok, reason: r.reason };
}

export function tradeAgreementAction(state: GameState, targetId: number): ActionResult {
  const r = toggleTradeAgreement(state, state.humanCiv, targetId);
  return { ok: r.ok, reason: r.reason };
}

export function giftGoldAction(state: GameState, targetId: number, amount: number): ActionResult {
  return giftGold(state, state.humanCiv, targetId, amount) ? { ok: true } : { ok: false, reason: 'Gift failed.' };
}

export interface ActionView {
  canFoundCity: boolean;
  cityReason?: string;
  improvements: string[];
  attackTargets: number[];
  attackCities: number[];
  promotions: string[];
  canSpreadReligion: boolean;
  canEstablishRoute: boolean;
}

export function unitActionView(state: GameState, unitId: number): ActionView {
  const unit = ownUnit(state, unitId);
  if (!unit) {
    return { canFoundCity: false, improvements: [], attackTargets: [], attackCities: [], promotions: [], canSpreadReligion: false, canEstablishRoute: false };
  }
  const tile = getTile(state, unit.q, unit.r);
  const check = canFoundCity(state, unit.q, unit.r);
  const targets = attackTargets(state, unit);
  return {
    canFoundCity: unit.type === 'settler' && check.ok,
    cityReason: check.reason,
    improvements: tile ? validImprovementsForTile(state, unit, tile).map((i) => i.id) : [],
    attackTargets: targets.units.map((u) => u.id),
    attackCities: targets.cities.map((c) => c.id),
    promotions: unit.promotions,
    canSpreadReligion: unit.type === 'missionary' && !!unit.religion && (unit.charges ?? 0) > 0,
    canEstablishRoute: unit.type === 'trader' && !!state.cities.find((c) => c.q === unit.q && c.r === unit.r && c.owner === unit.owner),
  };
}

export function combatPreview(state: GameState, attackerId: number, defenderId: number, cityId?: number) {
  const attacker = state.units.find((u) => u.id === attackerId);
  if (!attacker) return null;
  if (cityId !== undefined) {
    const city = getCity(state, cityId);
    if (!city) return null;
    return combatPrediction(state, attacker, city);
  }
  const defender = state.units.find((u) => u.id === defenderId);
  if (!defender) return null;
  return combatPrediction(state, attacker, defender);
}

export {
  availableCivics, availableTechs, researchPercent, civicPercent,
  availablePantheons, availableReligionNames, availableBeliefs, canFoundPantheon, canFoundReligion,
  availableGreatPeople, canRecruit, availableGovernments, policySlots,
  tradeRouteCapacity, tradeRouteTargets, productionOptions,
  humanCiv,
};
