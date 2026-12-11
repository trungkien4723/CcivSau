import type { AllianceType, City, Civ, DistrictType, GameState, PeaceDealTerms, ProductionItem, Tile, TradeResourceOffer, TradeTableOffer, Unit } from './types';
import { tileKey } from './types';
import { UNIT_BY_ID } from './data/units';
import { GREAT_PERSON_BY_ID } from './data/greatPeople';
import { computeVisibility, getCiv, getCity, getTile, tileDistance } from './map';
import {
  buyWithFaith, buyDistrictWithFaith, buyDistrictWithGold, buyWithGold, canFoundCity, cancelQueueItem, moveQueueItem, productionQueueBlockerReason, captureCity,
  productionOptions, queueItem, purchaseCityTile, swapCityTileOwnership, canLiberateCity, liberateCity, canRazeCity, razeCity,
} from './cities';
import {
  attackTargets, canAttackCity, canAttackDefensibleDistrict, canAttackUnit, canTheologicalCombat, combatPrediction, encampmentBombardTargets, oppidumBombardTargets, resolveAirPillage, resolveCityBombard, resolveCityCombat, resolveDefensibleDistrictCombat, resolveEncampmentBombard, resolveOppidumBombard, resolveTheologicalCombat, resolveUnitCombat, type CombatResult, type UnitAttackMode,
} from './combat';
import {
  buildImprovement, canConvertAdjacentBarbarians, canHarvestFeature, canHarvestResource, canHealReligiousUnits, canRushDistrictWithBuilder, canRushEngineeringDistrict, canRushWonderWithBuilder, canUseRoyalSociety, useRoyalSociety, convertAdjacentBarbarians, canManuallyDisbandUnit, disbandUnit, establishRouteWithUnit, canFortifyUnit, fortifyUnit, alertUnit, sleepUnit, wakeUnit, foundCityWithUnit, healReligiousUnits,
  harvestFeature, harvestResource, moveUnit, plantWoods, canPlantWoods, promoteUnit, repairPillagedImprovement, spreadReligionWithUnit, unitUpgradeInfos, upgradeUnit, validImprovementsForTile,
  buildMilitaryRoute, canBuildMilitaryRoad, canBuildRailroad, canCondemnHeretic, canPillage, canRepairPillagedTile, condemnHeretic, pillageImprovement, rushDistrictWithBuilder, rushEngineeringDistrict, rushWonderWithBuilder, paradropUnit, canParadropTo, formMovementEscort, releaseMovementEscort, setExploreAutomation,
  canExcavateAntiquitySite, excavateAntiquitySite, rebaseAircraftUnit, patrolAircraftUnit,
} from './units';
import { activateGreatWorkUnit, canActivateGreatWorkUnit } from './greatWorks';
import { canPerformRockBandConcert, performRockBandConcert } from './rockBands';
import {
  availableCivics, availableTechs, civicPercent, researchPercent, startCivic, startResearch,
} from './research';
import {
  availablePantheons, availableReligionNames, availableBeliefs, canFoundPantheon, canFoundReligion,
  canLaunchInquisition, canRemoveHeresy, canFoundReligionWithProphet, evangelizeBelief, evangelizeBeliefOptions,
  foundPantheon, foundReligionWithProphet, launchInquisition, removeHeresy,
} from './religion';
import { activateGreatPersonUnit, canRecruit, recruitGreatPerson, availableGreatPeople, passGreatPerson, retireGreatGeneralForPromotion, retireGreatGeneralForCombatStrength, retireGreatAdmiralForPromotion, retireGreatAdmiralToCityState } from './greatPeople';
import {
  canDeclareFormalWar, canDeclareGoldenAgeWar, canDeclareHolyWar, canDeclareLiberationWar, canDeclareProtectorateWar, canDeclareTerritorialExpansionWar, canDeclareWar, canMakePeace, declareFriendship, declareWar, denounce, formAlliance, giftGold, greetCiv, makePeace, rejectPeaceOffer, syncSuzerainWars,
  levyCityState, previewEnvoyAssignment, sendEnvoy, toggleOpenBorders, toggleTradeAgreement,
} from './diplomacy';
import { adoptGovernment, availableGovernments, policySlots, policySlotsBlocker, setPolicies, togglePolicy, unlockPolicyReconfiguration } from './politics';
import { tradeRouteCapacity, tradeRouteTargets } from './trade';
import { endTurn } from './turn';
import { autosave } from './save';
import { RESOURCE_BY_ID } from './data/terrain';
import { designateNationalPark as designatePark } from './nationalParks';
import { citySpecialistSlots, civYields, tileCanBeWorkedByCiv } from './yields';
import { assignGovernor, promoteGovernor, recruitGovernor } from './governors';
import type { GovernorId } from './types';
import { dedicationsAvailableInEra, goldenAgeDedicationApplies, requiredDedicationCount, skyAndStarsEurekas } from './dedications';
import { grantTechBoost } from './boosts';
import { formMilitaryFormation, retireGreatGeneralToFormation, retireGreatAdmiralToFleet } from './formations';
import { applyDedicationSelectionRewards } from './dedicationRewards';
import { gameHasExpansion } from './ruleset';
import { createLuxuryResourceDeal } from './luxuryDeals';
import { tradeResourceAvailable } from './tradeTable';
import { transferTradeResource } from './tradeTable';
import { strategicResourceStockpileCap } from './resources';
import { gameSpeedCostMultiplier } from './speed';
import { hasActiveAlliance } from './alliances';
import { castNobelCompetitionVote } from './swedenCompetitions';

export interface ActionResult {
  ok: boolean;
  reason?: string;
  nextHumanPlayer?: boolean;
  turnAdvanced?: boolean;
  pendingTradeOffer?: boolean;
  combat?: CombatResult;
}

function humanCiv(state: GameState): Civ | undefined {
  return getCiv(state, state.humanCiv);
}

export function selectDedicationsAction(state: GameState, dedicationIds: string[]): ActionResult {
  if (!gameHasExpansion(state, 'riseAndFall')) return { ok: false, reason: 'Age Dedications are not enabled in this ruleset.' };
  const civ = humanCiv(state);
  if (!civ?.dedicationPending) return { ok: false, reason: 'No Dedication choice is pending.' };
  const available = new Set(dedicationsAvailableInEra(state.worldEra).map((entry) => entry.id));
  const needed = requiredDedicationCount(civ.age);
  if (dedicationIds.length !== needed || new Set(dedicationIds).size !== needed ||
      dedicationIds.some((id) => !available.has(id))) {
    return { ok: false, reason: `Choose ${needed} different Dedications available in this World Era.` };
  }
  civ.ageDedications = [...dedicationIds];
  civ.dedicationPending = false;
  applyDedicationSelectionRewards(state, civ);
  if (goldenAgeDedicationApplies(civ, 'skyStars')) {
    for (const techId of skyAndStarsEurekas(state.worldEra)) {
      grantTechBoost(state, civ, techId, `Sky and Stars grants the Eureka for ${techId}.`);
    }
  }
  return { ok: true };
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

export function formMilitaryFormationAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  const result = formMilitaryFormation(state, unit);
  return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}

export function formMovementEscortAction(state: GameState, escortId: number, passengerId: number): ActionResult {
  const escort = ownUnit(state, escortId);
  const passenger = ownUnit(state, passengerId);
  if (!escort || !passenger) return { ok: false, reason: 'No such owned escort or passenger unit.' };
  const result = formMovementEscort(state, escort, passenger);
  return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}

export function releaseMovementEscortAction(state: GameState, passengerId: number): ActionResult {
  const passenger = ownUnit(state, passengerId);
  if (!passenger) return { ok: false, reason: 'No such owned passenger unit.' };
  const result = releaseMovementEscort(state, passenger);
  return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}

export function retireGreatGeneralAction(state: GameState, generalId: number, targetId: number): ActionResult {
  const general = ownUnit(state, generalId);
  if (!general) return { ok: false, reason: 'No such Great General.' };
  const result = retireGreatGeneralToFormation(state, general, targetId);
  return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}

export function retireGreatAdmiralAction(state: GameState, admiralId: number, targetId: number): ActionResult {
  const admiral = ownUnit(state, admiralId);
  if (!admiral) return { ok: false, reason: 'No such Great Admiral.' };
  const result = retireGreatAdmiralToFleet(state, admiral, targetId);
  return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}

export function retireGreatAdmiralForPromotionAction(state: GameState, admiralId: number, targetId: number, promotionId: string): ActionResult {
  const admiral = ownUnit(state, admiralId);
  const target = ownUnit(state, targetId);
  if (!admiral || !target) return { ok: false, reason: 'No such Great Admiral or target unit.' };
  return retireGreatAdmiralForPromotion(state, admiral, target.id, promotionId);
}

export function retireGreatAdmiralToCityStateAction(state: GameState, admiralId: number, cityStateId: number): ActionResult {
  const admiral = ownUnit(state, admiralId);
  if (!admiral) return { ok: false, reason: 'No such Great Admiral.' };
  return retireGreatAdmiralToCityState(state, admiral, cityStateId);
}

export function retireGreatGeneralForPromotionAction(state: GameState, generalId: number, targetId: number, promotionId: string): ActionResult {
  const general = ownUnit(state, generalId);
  const target = ownUnit(state, targetId);
  if (!general || !target) return { ok: false, reason: 'No such Great General or target unit.' };
  return retireGreatGeneralForPromotion(state, general, target.id, promotionId);
}

export function retireGreatGeneralForCombatStrengthAction(state: GameState, generalId: number, targetId: number): ActionResult {
  const general = ownUnit(state, generalId);
  const target = ownUnit(state, targetId);
  if (!general || !target) return { ok: false, reason: 'No such Great General or target unit.' };
  return retireGreatGeneralForCombatStrength(state, general, target.id);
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

export function paradropUnitAction(state: GameState, unitId: number, q: number, r: number): ActionResult {
  const unit = ownUnit(state, unitId);
  const target = getTile(state, q, r);
  if (!unit || !target) return { ok: false, reason: 'No such unit or destination.' };
  if (!canParadropTo(state, unit, target) || !paradropUnit(state, unit, target)) {
    return { ok: false, reason: 'That tile is not a valid paradrop destination.' };
  }
  return { ok: true };
}

export function rebaseAircraftAction(state: GameState, unitId: number, q: number, r: number): ActionResult {
  const unit = ownUnit(state, unitId);
  const target = getTile(state, q, r);
  if (!unit || !target) return { ok: false, reason: 'No such aircraft or destination.' };
  if (!rebaseAircraftUnit(state, unit, target)) return { ok: false, reason: 'That airbase is not a valid Rebase destination.' };
  return { ok: true };
}

export function patrolAircraftAction(state: GameState, unitId: number, q: number, r: number): ActionResult {
  const unit = ownUnit(state, unitId);
  const target = getTile(state, q, r);
  if (!unit || !target) return { ok: false, reason: 'No such fighter or patrol location.' };
  if (!patrolAircraftUnit(state, unit, target)) return { ok: false, reason: 'That is not a valid Patrol location.' };
  return { ok: true };
}

export function attackUnitAction(state: GameState, attackerId: number, defenderId: number, mode?: UnitAttackMode): ActionResult {
  const attacker = ownUnit(state, attackerId);
  const defender = state.units.find((u) => u.id === defenderId);
  if (!attacker || !defender) return { ok: false, reason: 'No such unit.' };
  if (!canAttackUnit(state, attacker, defender, false, mode)) return { ok: false, reason: 'Cannot attack that unit.' };
  const result = resolveUnitCombat(state, attacker, defender, mode);
  return result.ok ? { ok: true, combat: result } : { ok: false, reason: result.reason };
}

export function theologicalCombatAction(state: GameState, attackerId: number, defenderId: number): ActionResult {
  const attacker = ownUnit(state, attackerId);
  const defender = state.units.find((unit) => unit.id === defenderId);
  if (!attacker || !defender) return { ok: false, reason: 'No such unit.' };
  const result = resolveTheologicalCombat(state, attacker, defender);
  return result.ok ? { ok: true, combat: result } : { ok: false, reason: result.reason };
}

export function attackCityAction(state: GameState, attackerId: number, cityId: number, mode?: UnitAttackMode): ActionResult {
  const attacker = ownUnit(state, attackerId);
  const city = getCity(state, cityId);
  if (!attacker || !city) return { ok: false, reason: 'No such target.' };
  if (!canAttackCity(state, attacker, city, false, mode)) return { ok: false, reason: 'Cannot attack that city.' };
  const result = resolveCityCombat(state, attacker, city, mode);
  return result.ok ? { ok: true, combat: result } : { ok: false, reason: result.reason };
}

export function attackDefensibleDistrictAction(state: GameState, attackerId: number, q: number, r: number, mode?: UnitAttackMode): ActionResult {
  const attacker = ownUnit(state, attackerId);
  const tile = getTile(state, q, r) as Tile | undefined;
  if (!attacker || !tile) return { ok: false, reason: 'No such unit or district.' };
  if (!canAttackDefensibleDistrict(state, attacker, tile, false, mode)) {
    return { ok: false, reason: 'Cannot attack that defensible district.' };
  }
  const result = resolveDefensibleDistrictCombat(state, attacker, tile, mode);
  return result.ok ? { ok: true, combat: result } : { ok: false, reason: result.reason };
}

export function airPillageAction(state: GameState, unitId: number, q: number, r: number): ActionResult {
  const unit = ownUnit(state, unitId);
  const target = getTile(state, q, r);
  if (!unit || !target) return { ok: false, reason: 'No such aircraft or target tile.' };
  const result = resolveAirPillage(state, unit, target);
  return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}

export function cityBombardAction(state: GameState, cityId: number, targetId: number): ActionResult {
  const city = ownCity(state, cityId);
  const target = state.units.find((u) => u.id === targetId);
  if (!city || !target) return { ok: false, reason: 'No such city or target.' };
  const result = resolveCityBombard(state, city, target);
  return result.ok ? { ok: true, combat: result } : { ok: false, reason: result.reason };
}

export function encampmentBombardAction(state: GameState, cityId: number, targetId: number): ActionResult {
  const city = ownCity(state, cityId);
  const target = state.units.find((unit) => unit.id === targetId);
  if (!city || !target) return { ok: false, reason: 'No such city or target.' };
  if (!encampmentBombardTargets(state, city).some((unit) => unit.id === target.id)) {
    return { ok: false, reason: 'This Encampment cannot bombard that unit.' };
  }
  const result = resolveEncampmentBombard(state, city, target);
  return result.ok ? { ok: true, combat: result } : { ok: false, reason: result.reason };
}

export function oppidumBombardAction(state: GameState, cityId: number, targetId: number): ActionResult {
  const city = ownCity(state, cityId);
  const target = state.units.find((unit) => unit.id === targetId);
  if (!city || !target) return { ok: false, reason: 'No such city or target.' };
  if (!oppidumBombardTargets(state, city).some((unit) => unit.id === target.id)) {
    return { ok: false, reason: 'This Oppidum cannot bombard that unit.' };
  }
  const result = resolveOppidumBombard(state, city, target);
  return result.ok ? { ok: true, combat: result } : { ok: false, reason: result.reason };
}

export function fortifyAction(state: GameState, unitId: number, untilHealed = false): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  if (!canFortifyUnit(state, unit)) return { ok: false, reason: 'This unit cannot fortify here.' };
  if (untilHealed && unit.hp >= 100) return { ok: false, reason: 'This unit is already at full health.' };
  fortifyUnit(unit, untilHealed);
  return { ok: true };
}

export function alertAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  if (!alertUnit(state, unit)) return { ok: false, reason: 'This unit cannot go on Alert now.' };
  return { ok: true };
}

export function sleepAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  if (unit.moves <= 0 || unit.hp <= 0) return { ok: false, reason: 'This unit cannot sleep now.' };
  sleepUnit(unit);
  return { ok: true };
}

export function wakeAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit || !unit.sleeping && !unit.alerting) return { ok: false, reason: 'This unit is not sleeping or on Alert.' };
  wakeUnit(unit);
  return { ok: true };
}

export function automateExploreAction(state: GameState, unitId: number, enabled: boolean): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return setExploreAutomation(state, unit, enabled);
}

export function disbandAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  if (!canManuallyDisbandUnit(unit)) return { ok: false, reason: 'Damaged units cannot be disbanded.' };
  disbandUnit(state, unit);
  return { ok: true };
}

export function upgradeUnitAction(state: GameState, unitId: number, targetId?: string): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return upgradeUnit(state, unit, targetId);
}

export function repairImprovementAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return repairPillagedImprovement(state, unit);
}

export function pillageImprovementAction(state: GameState, unitId: number, targetQ?: number, targetR?: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return pillageImprovement(state, unit, targetQ ?? unit.q, targetR ?? unit.r);
}

export function condemnHereticAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return condemnHeretic(state, unit);
}

export function harvestFeatureAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return harvestFeature(state, unit);
}

export function harvestResourceAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return harvestResource(state, unit);
}

export function plantWoodsAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return plantWoods(state, unit);
}

export function rushDistrictAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return rushDistrictWithBuilder(state, unit);
}

export function rushWonderAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return rushWonderWithBuilder(state, unit);
}

export function rushEngineeringDistrictAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return rushEngineeringDistrict(state, unit);
}

export function royalSocietyAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return useRoyalSociety(state, unit);
}

export function activateGreatWorkAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return activateGreatWorkUnit(state, unit);
}

export function rockBandConcertAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return performRockBandConcert(state, unit);
}

export function buildImprovementAction(state: GameState, unitId: number, improvementId: string, target?: { q: number; r: number }): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return buildImprovement(state, unit, improvementId, target);
}

export function excavateAntiquitySiteAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  if (!canExcavateAntiquitySite(state, unit)) return { ok: false, reason: 'This Archaeologist cannot excavate here.' };
  return excavateAntiquitySite(state, unit);
}

export function buildMilitaryRoadAction(state: GameState, unitId: number, railroad = false): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return buildMilitaryRoute(state, unit, railroad);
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

export function convertAdjacentBarbariansAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  const result = convertAdjacentBarbarians(state, unit);
  return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}

export function evangelizeBeliefAction(state: GameState, unitId: number, beliefId: string): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return evangelizeBelief(state, unit, beliefId);
}

export function launchInquisitionAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return launchInquisition(state, unit);
}

export function removeHeresyAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return removeHeresy(state, unit);
}

export function healReligiousUnitsAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return healReligiousUnits(state, unit);
}

export function designateNationalParkAction(state: GameState, unitId: number, footprintIndex = 0): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such Naturalist.' };
  return designatePark(state, unit, footprintIndex);
}

export function establishTradeRouteAction(state: GameState, unitId: number, destinationCityId?: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return establishRouteWithUnit(state, unit, destinationCityId);
}

export function endTurnAction(state: GameState): ActionResult {
  if (state.winner || state.defeated) return { ok: false, reason: 'The game is over.' };
  const civ = humanCiv(state);
  if (state.worldCongressNobelProposal && civ?.alive && !state.worldCongressNobelProposal.votes[civ.id]) {
    return { ok: false, reason: 'Cast your World Congress vote before ending the turn.' };
  }
  if (gameHasExpansion(state, 'riseAndFall') && civ?.alive && civ.dedicationPending) return { ok: false, reason: 'Choose an Age Dedication before ending the turn.' };
  if (civ?.alive) {
    const policyBlocker = policySlotsBlocker(state, civ);
    if (policyBlocker) return { ok: false, reason: policyBlocker };
  }
  const humanOrder = (state.humanCivOrder?.length ? state.humanCivOrder : [state.humanCiv])
    .filter((id) => state.civs[id]?.alive);
  const currentIndex = humanOrder.indexOf(state.humanCiv);
  const nextHuman = currentIndex >= 0 ? humanOrder[currentIndex + 1] : humanOrder[0];
  if (nextHuman !== undefined) {
    state.humanCiv = nextHuman;
    autosave(state);
    return { ok: true, nextHumanPlayer: true };
  }
  endTurn(state);
  const nextRoundOrder = (state.humanCivOrder?.length ? state.humanCivOrder : [state.humanCiv])
    .filter((id) => state.civs[id]?.alive);
  if (nextRoundOrder.length) state.humanCiv = nextRoundOrder[0];
  autosave(state);
  return {
    ok: true,
    turnAdvanced: true,
    nextHumanPlayer: !state.winner && !state.defeated && nextRoundOrder.length > 1 && nextRoundOrder[0] !== humanOrder[currentIndex],
  };
}

export function castNobelCompetitionVoteAction(state: GameState, approve: boolean, favor: number): ActionResult {
  const civ = humanCiv(state);
  if (!civ) return { ok: false, reason: 'No civilization.' };
  return castNobelCompetitionVote(state, civ, approve, favor)
    ? { ok: true }
    : { ok: false, reason: 'Invalid vote or Diplomatic Favor amount.' };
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
  const reason = productionQueueBlockerReason(state, city, item);
  if (reason) return { ok: false, reason };
  const queued = queueItem(state, city, item);
  return queued ? { ok: true } : { ok: false, reason: 'Could not add this item to the queue.' };
}

export function cancelProductionAction(state: GameState, cityId: number, index: number): ActionResult {
  const city = ownCity(state, cityId);
  if (!city) return { ok: false, reason: 'No such city.' };
  cancelQueueItem(state, city, index);
  return { ok: true };
}

export function moveProductionAction(state: GameState, cityId: number, index: number, delta: number): ActionResult {
  const city = ownCity(state, cityId);
  if (!city) return { ok: false, reason: 'No such city.' };
  moveQueueItem(state, city, index, delta);
  return { ok: true };
}

export function setCityFocusAction(state: GameState, cityId: number, focus: City['focus']): ActionResult {
  const city = ownCity(state, cityId);
  if (!city) return { ok: false, reason: 'No such city.' };
  city.focus = focus;
  return { ok: true };
}

export function setCityTileLockAction(state: GameState, cityId: number, q: number, r: number, locked: boolean): ActionResult {
  const city = ownCity(state, cityId);
  const tile = getTile(state, q, r);
  if (!city || !tile) return { ok: false, reason: 'No such city or tile.' };
  const key = `${q},${r}`;
  city.workedTileLocks ??= [];
  if (!locked) {
    city.workedTileLocks = city.workedTileLocks.filter((entry) => entry !== key);
    return { ok: true };
  }
  const center = getTile(state, city.q, city.r);
  if (!center || tile.owner !== city.owner || tileDistance(tile, center) > 3 ||
      (tile.q === city.q && tile.r === city.r) || !tileCanBeWorkedByCiv(tile, getCiv(state, city.owner))) {
    return { ok: false, reason: 'Citizens can only be locked to an eligible owned tile within three hexes.' };
  }
  if (city.workedTileLocks.includes(key)) return { ok: true };
  if (state.cities.some((other) => other.id !== city.id && other.owner === city.owner && other.workedTileLocks?.includes(key))) {
    return { ok: false, reason: 'That tile is locked by another city.' };
  }
  const existingLocks = city.workedTileLocks.filter((entry) => {
    const [lockedQ, lockedR] = entry.split(',').map(Number);
    const lockedTile = getTile(state, lockedQ, lockedR);
    return !!lockedTile && lockedTile.owner === city.owner && tileDistance(lockedTile, center) <= 3 &&
      !(lockedTile.q === city.q && lockedTile.r === city.r) && tileCanBeWorkedByCiv(lockedTile, getCiv(state, city.owner));
  }).length;
  const specialists = Object.values(city.workedSpecialists ?? {}).reduce((sum, count) => sum + Math.max(0, Math.floor(count ?? 0)), 0);
  if (existingLocks + specialists >= city.pop) {
    return { ok: false, reason: 'Every Citizen is already assigned to a locked tile or specialist.' };
  }
  if (!city.workedTileLocks.includes(key)) city.workedTileLocks.push(key);
  return { ok: true };
}

export function swapCityTileAction(state: GameState, cityId: number, q: number, r: number): ActionResult {
  const city = ownCity(state, cityId);
  const tile = getTile(state, q, r);
  if (!city || !tile) return { ok: false, reason: 'No such city or tile.' };
  return swapCityTileOwnership(state, city, tile);
}

export function setCitySpecialistsAction(state: GameState, cityId: number, type: DistrictType, count: number): ActionResult {
  const city = ownCity(state, cityId);
  if (!city || !Number.isInteger(count) || count < 0) return { ok: false, reason: 'Invalid specialist assignment.' };
  const slots = citySpecialistSlots(state, city);
  const capacity = slots[type] ?? 0;
  if (count > capacity) return { ok: false, reason: 'The completed district buildings do not provide that many specialist slots.' };
  const center = getTile(state, city.q, city.r);
  const lockedTiles = (city.workedTileLocks ?? []).filter((key) => {
    const [q, r] = key.split(',').map(Number);
    const tile = getTile(state, q, r);
    return !!tile && !!center && tile.owner === city.owner && tileDistance(tile, center) <= 3 &&
      !(tile.q === city.q && tile.r === city.r) && tileCanBeWorkedByCiv(tile, getCiv(state, city.owner));
  }).length;
  const otherSpecialists = Object.entries(city.workedSpecialists ?? {}).reduce((sum, [district, assigned]) =>
    sum + (district === type ? 0 : Math.max(0, Math.floor(assigned ?? 0))), 0);
  if (lockedTiles + otherSpecialists + count > city.pop) {
    return { ok: false, reason: 'A Citizen can work only one tile or specialist slot.' };
  }
  city.workedSpecialists ??= {};
  if (count === 0) delete city.workedSpecialists[type];
  else city.workedSpecialists[type] = count;
  return { ok: true };
}

export function purchaseCityTileAction(state: GameState, cityId: number, q: number, r: number): ActionResult {
  const city = ownCity(state, cityId);
  const tile = getTile(state, q, r);
  if (!city || !tile) return { ok: false, reason: 'No such city or tile.' };
  return purchaseCityTile(state, city, tile);
}

export function liberateCityAction(state: GameState, cityId: number): ActionResult {
  const city = ownCity(state, cityId);
  if (!city) return { ok: false, reason: 'No such city.' };
  return liberateCity(state, city, state.humanCiv);
}

export function canLiberateCityAction(state: GameState, cityId: number): ActionResult {
  const city = ownCity(state, cityId);
  if (!city) return { ok: false, reason: 'No such city.' };
  return canLiberateCity(state, city, state.humanCiv);
}

export function razeCityAction(state: GameState, cityId: number): ActionResult {
  const city = ownCity(state, cityId);
  if (!city) return { ok: false, reason: 'No such city.' };
  return razeCity(state, city, state.humanCiv);
}

export function canRazeCityAction(state: GameState, cityId: number): ActionResult {
  const city = ownCity(state, cityId);
  if (!city) return { ok: false, reason: 'No such city.' };
  return canRazeCity(state, city, state.humanCiv);
}

export function buyGoldAction(state: GameState, cityId: number, kind: 'unit' | 'building', id: string, formationSize?: 2 | 3): ActionResult {
  const city = ownCity(state, cityId);
  if (!city) return { ok: false, reason: 'No such city.' };
  return buyWithGold(state, city, kind, id, formationSize);
}

export function buyFaithAction(state: GameState, cityId: number, unitId: string, apostlePromotion?: string, bonusApostlePromotion?: string): ActionResult {
  const city = ownCity(state, cityId);
  if (!city) return { ok: false, reason: 'No such city.' };
  return buyWithFaith(state, city, unitId, apostlePromotion, bonusApostlePromotion);
}

export function buyFaithDistrictAction(state: GameState, cityId: number, districtId: DistrictType, q?: number, r?: number): ActionResult {
  const city = ownCity(state, cityId);
  if (!city) return { ok: false, reason: 'No such city.' };
  return buyDistrictWithFaith(state, city, districtId, q, r);
}

export function buyGoldDistrictAction(state: GameState, cityId: number, districtId: DistrictType, q?: number, r?: number): ActionResult {
  const city = ownCity(state, cityId);
  if (!city) return { ok: false, reason: 'No such city.' };
  return buyDistrictWithGold(state, city, districtId, q, r);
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

export function unlockPolicyReconfigurationAction(state: GameState): ActionResult {
  const civ = humanCiv(state);
  if (!civ) return { ok: false, reason: 'No civilization.' };
  return unlockPolicyReconfiguration(state, civ);
}

export function foundPantheonAction(state: GameState, beliefId: string): ActionResult {
  const civ = humanCiv(state);
  if (!civ) return { ok: false, reason: 'No civilization.' };
  return foundPantheon(state, civ, beliefId);
}

export function foundReligionAction(state: GameState, name: string, beliefs: string[]): ActionResult {
  void state; void name; void beliefs;
  return { ok: false, reason: 'A Great Prophet must activate on a Holy Site or Stonehenge to found a Religion.' };
}

export function foundReligionWithProphetAction(state: GameState, unitId: number, name: string, beliefs: string[]): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  const check = canFoundReligionWithProphet(state, unit);
  if (!check.ok) return { ok: false, reason: check.reason };
  return foundReligionWithProphet(state, unit, name, beliefs);
}

export function recruitGreatPersonAction(
  state: GameState,
  personId: string,
  activationCityId?: number,
  patronage?: 'gold' | 'faith',
): ActionResult {
  const civ = humanCiv(state);
  if (!civ) return { ok: false, reason: 'No civilization.' };
  return recruitGreatPerson(state, civ, personId, activationCityId, patronage);
}

export function activateGreatPersonAction(state: GameState, unitId: number): ActionResult {
  const unit = ownUnit(state, unitId);
  if (!unit) return { ok: false, reason: 'No such unit.' };
  return activateGreatPersonUnit(state, unit);
}

export function passGreatPersonAction(state: GameState, personId: string): ActionResult {
  const civ = humanCiv(state);
  if (!civ) return { ok: false, reason: 'No civilization.' };
  return passGreatPerson(state, civ, personId);
}

export function sendEnvoyAction(state: GameState, cityStateId: number): ActionResult {
  const result = sendEnvoy(state, state.humanCiv, cityStateId);
  return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}

export function confirmEnvoyAssignmentsAction(state: GameState, assignments: ReadonlyMap<number, number>): ActionResult {
  const civ = humanCiv(state);
  if (!civ || !assignments.size) return { ok: false, reason: 'Select at least one Envoy to send.' };
  let total = 0;
  for (const [cityStateId, count] of assignments) {
    const preview = previewEnvoyAssignment(state, civ.id, cityStateId, count);
    if (!preview.ok) return { ok: false, reason: preview.reason };
    total += count;
  }
  if (total > civ.envoys) return { ok: false, reason: 'Not enough Envoys.' };
  for (const [cityStateId, count] of assignments) sendEnvoy(state, civ.id, cityStateId, count);
  return { ok: true };
}

export function levyCityStateAction(state: GameState, cityStateId: number): ActionResult {
  const result = levyCityState(state, state.humanCiv, cityStateId);
  return result.ok ? { ok: true } : { ok: false, reason: result.reason ?? 'Cannot levy this City-State army.' };
}

export function declareWarAction(state: GameState, targetId: number, type: 'surprise' | 'formal' | 'holy' | 'protectorate' | 'goldenAge' | 'liberation' | 'territorialExpansion' = 'surprise'): ActionResult {
  const check = type === 'formal' ? canDeclareFormalWar(state, state.humanCiv, targetId)
    : type === 'holy' ? canDeclareHolyWar(state, state.humanCiv, targetId)
    : type === 'goldenAge' ? canDeclareGoldenAgeWar(state, state.humanCiv, targetId)
      : type === 'liberation' ? canDeclareLiberationWar(state, state.humanCiv, targetId)
        : type === 'territorialExpansion' ? canDeclareTerritorialExpansionWar(state, state.humanCiv, targetId)
      : type === 'protectorate' ? canDeclareProtectorateWar(state, state.humanCiv, targetId)
        : canDeclareWar(state, state.humanCiv, targetId);
  if (!check.ok) return { ok: false, reason: check.reason };
  return declareWar(state, state.humanCiv, targetId, type) ? { ok: true } : { ok: false, reason: 'Could not declare war.' };
}

export function makePeaceAction(state: GameState, targetId: number): ActionResult {
  if (!canMakePeace(state, state.humanCiv, targetId)) return { ok: false, reason: 'You are not at war.' };
  if (getCiv(state, targetId)?.isCityState) {
    return makePeace(state, state.humanCiv, targetId, state.humanCiv) ? { ok: true } : { ok: false, reason: 'Could not make peace.' };
  }
  const relation = humanCiv(state)?.diplomacy[targetId];
  if (!relation?.peaceOfferPending) return { ok: false, reason: 'Peace requires an accepted deal. Propose terms or wait for a peace offer.' };
  return executePeaceDeal(state, targetId, relation.peaceOfferTerms, state.humanCiv);
}

function peaceDealCityBlocker(state: GameState, cityId: number | undefined, ownerId: number): string | null {
  if (cityId === undefined) return null;
  const city = state.cities.find((candidate) => candidate.id === cityId);
  if (!city || city.owner !== ownerId) return 'A city in the proposed deal is no longer owned by that civilization.';
  if (city.isCapital || state.cities.filter((candidate) => candidate.owner === ownerId).length <= 1) {
    return 'A capital or a civilization’s last city cannot be traded in this peace deal.';
  }
  return null;
}

function validatePeaceDeal(state: GameState, terms: PeaceDealTerms): string | null {
  const from = getCiv(state, terms.fromCivId);
  const to = getCiv(state, terms.toCivId);
  if (!from || !to || from.id === to.id || from.isCityState || to.isCityState) return 'Peace deals require two major civilizations.';
  if (!canMakePeace(state, from.id, to.id)) return 'These civilizations cannot currently make peace.';
  for (const amount of [terms.goldFromOfferer ?? 0, terms.goldFromRecipient ?? 0]) {
    if (!Number.isFinite(amount) || amount < 0 || !Number.isInteger(amount)) return 'Gold terms must be a non-negative whole number.';
  }
  if (from.gold < (terms.goldFromOfferer ?? 0) || to.gold < (terms.goldFromRecipient ?? 0)) return 'A civilization cannot afford the Gold in this deal.';
  return peaceDealCityBlocker(state, terms.cityFromOffererId, from.id) ??
    peaceDealCityBlocker(state, terms.cityFromRecipientId, to.id);
}

function executePeaceDeal(state: GameState, otherId: number, terms: PeaceDealTerms | undefined, acceptedByHumanId: number): ActionResult {
  const humanId = state.humanCiv;
  const effectiveTerms = terms ?? { fromCivId: otherId, toCivId: humanId };
  const blocker = validatePeaceDeal(state, effectiveTerms);
  if (blocker) return { ok: false, reason: blocker };
  const from = getCiv(state, effectiveTerms.fromCivId)!;
  const to = getCiv(state, effectiveTerms.toCivId)!;
  from.gold -= effectiveTerms.goldFromOfferer ?? 0;
  to.gold += effectiveTerms.goldFromOfferer ?? 0;
  to.gold -= effectiveTerms.goldFromRecipient ?? 0;
  from.gold += effectiveTerms.goldFromRecipient ?? 0;
  const offeredCity = state.cities.find((city) => city.id === effectiveTerms.cityFromOffererId);
  const recipientCity = state.cities.find((city) => city.id === effectiveTerms.cityFromRecipientId);
  // Peace transfers use a dedicated non-military path: no capture damage,
  // conquest rewards, occupation, Era Score or capture grievances are awarded.
  if (offeredCity) captureCity(state, offeredCity, to.id, 'peaceDeal');
  if (recipientCity) captureCity(state, recipientCity, from.id, 'peaceDeal');
  return makePeace(state, from.id, to.id, acceptedByHumanId)
    ? { ok: true }
    : { ok: false, reason: 'The deal terms were applied, but peace could not be concluded.' };
}

/** Submit a human-authored peace deal. AI acceptance is intentionally an estimate, not claimed as Civ VI's hidden valuation formula. */
export function proposePeaceDealAction(state: GameState, targetId: number, terms: PeaceDealTerms): ActionResult {
  if (terms.fromCivId !== state.humanCiv || terms.toCivId !== targetId) return { ok: false, reason: 'Invalid peace deal parties.' };
  const blocker = validatePeaceDeal(state, terms);
  if (blocker) return { ok: false, reason: blocker };
  const human = getCiv(state, state.humanCiv)!;
  const ai = getCiv(state, targetId)!;
  const relation = ai.diplomacy[human.id];
  const cityValue = (cityId: number | undefined, ownerId: number): number => {
    const city = cityId === undefined ? undefined : state.cities.find((city) => city.id === cityId && city.owner === ownerId);
    if (!city) return 0;
    const districts = state.tiles.filter((tile) => tile.cityId === city.id && tile.district).length;
    return Math.round(city.pop * 90 + districts * 70 + (city.originalCapital ? 500 : 0));
  };
  const aiNetCost = (terms.goldFromRecipient ?? 0) + cityValue(terms.cityFromRecipientId, ai.id) -
    (terms.goldFromOfferer ?? 0) - cityValue(terms.cityFromOffererId, human.id);
  const militaryCount = (ownerId: number) => state.units.filter((unit) => unit.owner === ownerId && unit.hp > 0 &&
    !['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'rockBand', 'spy'].includes(unit.type)).length;
  const desperation = Math.max(0, relation.warTurns * 35 + (militaryCount(ai.id) - militaryCount(human.id)) * 18);
  if (aiNetCost > 150 + desperation) return { ok: false, reason: `${ai.leader} rejects these peace terms. Adjust the Gold or city exchange and propose again.` };
  return executePeaceDeal(state, targetId, terms, state.humanCiv);
}

export function rejectPeaceOfferAction(state: GameState, targetId: number): ActionResult {
  return rejectPeaceOffer(state, state.humanCiv, targetId)
    ? { ok: true }
    : { ok: false, reason: 'There is no pending peace offer from this civilization.' };
}

export function declareFriendshipAction(state: GameState, targetId: number): ActionResult {
  return declareFriendship(state, state.humanCiv, targetId) ? { ok: true } : { ok: false, reason: 'Cannot declare friendship.' };
}

export function formAllianceAction(state: GameState, targetId: number, type: AllianceType): ActionResult {
  return formAlliance(state, state.humanCiv, targetId, type);
}

export function denounceAction(state: GameState, targetId: number): ActionResult {
  return denounce(state, state.humanCiv, targetId) ? { ok: true } : { ok: false, reason: 'Cannot denounce this civilization.' };
}

export function recruitGovernorAction(state: GameState, governorId: GovernorId): ActionResult {
  if (!gameHasExpansion(state, 'riseAndFall')) return { ok: false, reason: 'Governors are not enabled in this ruleset.' };
  if (governorId === 'ibrahim' && !gameHasExpansion(state, 'gatheringStorm')) return { ok: false, reason: 'Ibrahim is available only in Gathering Storm.' };
  const civ = getCiv(state, state.humanCiv);
  if (!civ) return { ok: false, reason: 'No civilization.' };
  return recruitGovernor(civ, governorId);
}

export function promoteGovernorAction(state: GameState, governorId: GovernorId, promotionId: string): ActionResult {
  if (!gameHasExpansion(state, 'riseAndFall')) return { ok: false, reason: 'Governors are not enabled in this ruleset.' };
  if (governorId === 'ibrahim' && !gameHasExpansion(state, 'gatheringStorm')) return { ok: false, reason: 'Ibrahim is available only in Gathering Storm.' };
  const civ = getCiv(state, state.humanCiv);
  if (!civ) return { ok: false, reason: 'No civilization.' };
  return promoteGovernor(civ, governorId, promotionId);
}

export function assignGovernorAction(state: GameState, governorId: GovernorId, cityId: number): ActionResult {
  if (!gameHasExpansion(state, 'riseAndFall')) return { ok: false, reason: 'Governors are not enabled in this ruleset.' };
  const result = assignGovernor(state, state.humanCiv, governorId, cityId);
  if (result.ok) {
    syncSuzerainWars(state);
    for (const civ of state.civs) if (civ.alive) computeVisibility(state, civ.id);
  }
  return result;
}

export function greetAction(state: GameState, targetId: number): ActionResult {
  return greetCiv(state, state.humanCiv, targetId)
    ? { ok: true }
    : { ok: false, reason: 'You have already greeted them.' };
}

export function openBordersAction(state: GameState, targetId: number, targetMayEnter = false): ActionResult {
  const r = toggleOpenBorders(state, state.humanCiv, targetId, targetMayEnter);
  return { ok: r.ok, reason: r.reason };
}

export function tradeAgreementAction(state: GameState, targetId: number): ActionResult {
  const r = toggleTradeAgreement(state, state.humanCiv, targetId);
  return { ok: r.ok, reason: r.reason };
}

export function luxuryResourceDealAction(
  state: GameState, targetId: number, resourceId: string, direction: 'sell' | 'buy', goldPerTurn = 2,
): ActionResult {
  const sellerId = direction === 'sell' ? state.humanCiv : targetId;
  const buyerId = direction === 'sell' ? targetId : state.humanCiv;
  const result = createLuxuryResourceDeal(state, sellerId, buyerId, resourceId, goldPerTurn);
  return { ok: result.ok, reason: result.reason };
}

/** Resolve a two-sided table proposal with immediate Gold, GPT, Luxury copies and Open Borders. */
export function signTradeTableAction(state: GameState, targetId: number, offer: TradeTableOffer, acceptAiOffer = false): ActionResult {
  const human = getCiv(state, state.humanCiv);
  const ai = getCiv(state, targetId);
  if (!human || !ai || !ai.alive || ai.isCityState || ai.id === human.id) return { ok: false, reason: 'Choose a living major civilization.' };
  const humanCounterparty = ai.isHuman;
  const relation = human.diplomacy[ai.id];
  const humanResources = offer.resourcesFromHuman ?? (offer.resourceFromHuman ? [offer.resourceFromHuman] : []);
  const aiResources = offer.resourcesFromAI ?? (offer.resourceFromAI ? [offer.resourceFromAI] : []);
  const humanResourceCopies = humanResources.reduce((sum, item) => sum + item.amount, 0);
  const aiResourceCopies = aiResources.reduce((sum, item) => sum + item.amount, 0);
  if (!relation?.met || !relation.greeted || !ai.diplomacy[human.id]?.greeted) return { ok: false, reason: 'Exchange greetings before negotiating a trade deal.' };
  if (relation.war || ai.diplomacy[human.id]?.war) return { ok: false, reason: 'During war, negotiate a Peace Deal instead.' };
  if (acceptAiOffer && (!relation.tradeOfferPending || JSON.stringify(relation.tradeOfferPending) !== JSON.stringify(offer))) {
    return { ok: false, reason: 'This trade offer is no longer pending.' };
  }
  const values = [offer.goldFromHuman ?? 0, offer.goldFromAI ?? 0, offer.goldPerTurnFromHuman ?? 0,
    offer.goldPerTurnFromAI ?? 0, offer.resourcePriceFromHuman ?? 0, offer.resourcePriceFromAI ?? 0];
  if (values.some((value) => !Number.isInteger(value) || value < 0)) return { ok: false, reason: 'Trade amounts must be non-negative whole numbers.' };
  const humanRecurringCost = (offer.goldPerTurnFromHuman ?? 0) +
    (offer.resourcePriceFromAI ?? 0) * aiResourceCopies;
  const aiRecurringCost = (offer.goldPerTurnFromAI ?? 0) +
    (offer.resourcePriceFromHuman ?? 0) * humanResourceCopies;
  const canPayRecurring = (civ: Civ, amount: number) => amount <= Math.max(0,
    civYields(state, civ).goldIncome + civ.gold / Math.max(1, Math.round(30 * gameSpeedCostMultiplier(state.gameSpeed))));
  if (!canPayRecurring(human, humanRecurringCost) || !canPayRecurring(ai, aiRecurringCost)) {
    return { ok: false, reason: 'A civilization cannot sustain that Gold-per-turn payment.' };
  }
  if (!values.some((value) => value > 0) && !humanResources.length && !aiResources.length &&
      !offer.humanGrantsOpenBorders && !offer.aiGrantsOpenBorders) return { ok: false, reason: 'Add at least one item to the trade table.' };
  if (human.gold < (offer.goldFromHuman ?? 0) || ai.gold < (offer.goldFromAI ?? 0)) return { ok: false, reason: 'A civilization cannot afford the offered Gold.' };
  const validResourceBundle = (seller: Civ, items: TradeResourceOffer[]) => {
    const totals = new Map<string, number>();
    for (const item of items) {
      if (!Number.isInteger(item.amount) || item.amount <= 0) return false;
      totals.set(item.resourceId, (totals.get(item.resourceId) ?? 0) + item.amount);
    }
    return [...totals].every(([resourceId, amount]) => tradeResourceAvailable(state, seller.id, resourceId, amount));
  };
  if (!validResourceBundle(human, humanResources)) return { ok: false, reason: 'You do not have enough available copies of every offered resource.' };
  if (!validResourceBundle(ai, aiResources)) return { ok: false, reason: `${ai.leader} does not have enough available copies of every offered resource.` };
  for (const [item, price, seller] of [
    ...humanResources.map((item) => [item, offer.resourcePriceFromHuman ?? 0, human] as const),
    ...aiResources.map((item) => [item, offer.resourcePriceFromAI ?? 0, ai] as const),
  ] as const) {
    if (!price) continue;
    const kind = item && RESOURCE_BY_ID[item.resourceId]?.kind;
    const isStockpileTrade = kind === 'strategic' && gameHasExpansion(state, 'gatheringStorm');
    if (!item || kind !== 'luxury' && kind !== 'strategic' || isStockpileTrade) {
      return { ok: false, reason: 'Recurring resource payments require a traded Luxury or a Base Game/Rise & Fall Strategic resource-access deal.' };
    }
    if (seller.id === human.id && !canPayRecurring(ai, price * item.amount) ||
        seller.id === ai.id && !canPayRecurring(human, price * item.amount)) {
      return { ok: false, reason: 'A civilization cannot sustain the resource payment.' };
    }
  }
  for (const [items, buyer] of [[humanResources, ai], [aiResources, human]] as const) {
    const totals = new Map<string, number>();
    for (const item of items) totals.set(item.resourceId, (totals.get(item.resourceId) ?? 0) + item.amount);
    for (const [resourceId, amount] of totals) {
      if (RESOURCE_BY_ID[resourceId]?.kind === 'strategic' && gameHasExpansion(state, 'gatheringStorm') &&
          strategicResourceStockpileCap(state, buyer) - (buyer.strategicStockpile[resourceId] ?? 0) < amount) {
        return { ok: false, reason: `${buyer.leader} does not have enough strategic-resource stockpile capacity.` };
      }
    }
  }
  if (!humanCounterparty && (humanResources.length || aiResources.length) && (ai.diplomacy[human.id]?.attitude ?? 0) < -10) {
    return { ok: false, reason: `${ai.leader} refuses resource deals while relations are poor.` };
  }
  const canUseOpenBorders = human.civics.includes('earlyEmpire') && ai.civics.includes('earlyEmpire');
  if ((offer.humanGrantsOpenBorders || offer.aiGrantsOpenBorders) && !canUseOpenBorders) {
    return { ok: false, reason: 'Open Borders require Early Empire for both civilizations.' };
  }
  if (offer.humanGrantsOpenBorders && relation.openBorders || offer.aiGrantsOpenBorders && ai.diplomacy[human.id]?.openBorders) {
    return { ok: false, reason: 'That Open Borders direction is already active.' };
  }
  if (offer.humanGrantsOpenBorders && hasActiveAlliance(relation) || offer.aiGrantsOpenBorders && hasActiveAlliance(ai.diplomacy[human.id])) {
    return { ok: false, reason: 'Alliance Open Borders are already active.' };
  }
  if (!humanCounterparty && offer.aiGrantsOpenBorders && (human.diplomacy[ai.id]?.attitude ?? 0) < 0) return { ok: false, reason: `${ai.leader} refuses to grant access while relations are poor.` };
  const duration = Math.max(1, Math.round(30 * gameSpeedCostMultiplier(state.gameSpeed)));
  const resourceValue = (resourceId: string, amount: number): number =>
    amount * (RESOURCE_BY_ID[resourceId]?.kind === 'luxury' ? 90 : RESOURCE_BY_ID[resourceId]?.kind === 'strategic' ? 45 : 0);
  const aiReceives = (offer.goldFromHuman ?? 0) + ((offer.goldPerTurnFromHuman ?? 0) + (offer.resourcePriceFromAI ?? 0) * aiResourceCopies) * duration +
    humanResources.reduce((sum, item) => sum + resourceValue(item.resourceId, item.amount), 0) + (offer.humanGrantsOpenBorders ? 45 : 0);
  const aiPays = (offer.goldFromAI ?? 0) + ((offer.goldPerTurnFromAI ?? 0) + (offer.resourcePriceFromHuman ?? 0) * humanResourceCopies) * duration +
    aiResources.reduce((sum, item) => sum + resourceValue(item.resourceId, item.amount), 0) + (offer.aiGrantsOpenBorders ? 45 : 0);
  const attitudeAllowance = Math.max(-250, Math.min(250, (ai.diplomacy[human.id]?.attitude ?? 0) * 8));
  if (humanCounterparty && !acceptAiOffer) {
    const reverseOffer: TradeTableOffer = {
      goldFromHuman: offer.goldFromAI ?? 0, goldFromAI: offer.goldFromHuman ?? 0,
      goldPerTurnFromHuman: offer.goldPerTurnFromAI ?? 0, goldPerTurnFromAI: offer.goldPerTurnFromHuman ?? 0,
      resourcesFromHuman: aiResources.map((item) => ({ ...item })), resourcesFromAI: humanResources.map((item) => ({ ...item })),
      resourcePriceFromHuman: offer.resourcePriceFromAI ?? 0, resourcePriceFromAI: offer.resourcePriceFromHuman ?? 0,
      humanGrantsOpenBorders: !!offer.aiGrantsOpenBorders, aiGrantsOpenBorders: !!offer.humanGrantsOpenBorders,
    };
    ai.diplomacy[human.id]!.tradeOfferPending = reverseOffer;
    state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: ai.id,
      text: `${human.leader} proposed a trade deal. Review it in the Diplomacy panel.`, type: 'diplo' });
    return { ok: true, pendingTradeOffer: true };
  }
  if (!humanCounterparty && !acceptAiOffer && aiReceives - aiPays + attitudeAllowance < 0) return { ok: false, reason: `${ai.leader} rejects the trade. Add value to your side of the table and try again.` };
  human.gold -= offer.goldFromHuman ?? 0;
  ai.gold += offer.goldFromHuman ?? 0;
  ai.gold -= offer.goldFromAI ?? 0;
  human.gold += offer.goldFromAI ?? 0;
  const addGpt = (sellerId: number, buyerId: number, amount: number) => {
    if (amount <= 0) return;
    const deals = state.goldPerTurnDeals ??= [];
    deals.push({ id: deals.reduce((max, entry) => Math.max(max, entry.id), 0) + 1, sellerId, buyerId, amount, turnsRemaining: duration });
  };
  addGpt(ai.id, human.id, offer.goldPerTurnFromHuman ?? 0);
  addGpt(human.id, ai.id, offer.goldPerTurnFromAI ?? 0);
  const transferResource = (seller: Civ, buyer: Civ, item: NonNullable<TradeTableOffer['resourceFromHuman']>, price: number): ActionResult => {
    const result = transferTradeResource(state, seller, buyer, item.resourceId, item.amount, price);
    if (!result.ok) return { ok: false, reason: result.reason };
    if (RESOURCE_BY_ID[item.resourceId]?.kind === 'strategic') addGpt(seller.id, buyer.id, price * item.amount);
    return { ok: true };
  };
  for (const item of humanResources) {
    const result = transferResource(human, ai, item, offer.resourcePriceFromHuman ?? 0);
    if (!result.ok) return result;
  }
  for (const item of aiResources) {
    const result = transferResource(ai, human, item, offer.resourcePriceFromAI ?? 0);
    if (!result.ok) return result;
  }
  if (offer.humanGrantsOpenBorders) {
    const result = toggleOpenBorders(state, human.id, ai.id, true);
    if (!result.ok) return { ok: false, reason: result.reason };
  }
  if (offer.aiGrantsOpenBorders) {
    const result = toggleOpenBorders(state, human.id, ai.id);
    if (!result.ok) return { ok: false, reason: result.reason };
  }
  relation.attitude += 3;
  ai.diplomacy[human.id]!.attitude += 3;
  delete relation.tradeOfferPending;
  delete ai.diplomacy[human.id]!.tradeOfferPending;
  delete relation.tradeOfferDeclinedUntilTurn;
  return { ok: true };
}

export function acceptTradeOfferAction(state: GameState, targetId: number): ActionResult {
  const offer = humanCiv(state)?.diplomacy[targetId]?.tradeOfferPending;
  if (!offer) return { ok: false, reason: 'There is no pending trade offer from this civilization.' };
  return signTradeTableAction(state, targetId, offer, true);
}

export function rejectTradeOfferAction(state: GameState, targetId: number): ActionResult {
  const human = humanCiv(state);
  const other = getCiv(state, targetId);
  const relation = human?.diplomacy[targetId];
  if (!human || !other || !relation?.tradeOfferPending) return { ok: false, reason: 'There is no pending trade offer from this civilization.' };
  delete relation.tradeOfferPending;
  delete other.diplomacy[human.id]?.tradeOfferPending;
  other.diplomacy[human.id]!.tradeOfferDeclinedUntilTurn = state.turn + Math.max(5, Math.round(10 * gameSpeedCostMultiplier(state.gameSpeed)));
  return { ok: true };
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
  attackDistricts: string[];
  promotions: string[];
  canRepairImprovement: boolean;
  canHarvestFeature: boolean;
  canPlantWoods: boolean;
  canHarvestResource: boolean;
  canSpreadReligion: boolean;
  canConvertBarbarians: boolean;
  canEvangelizeBelief: boolean;
  canLaunchInquisition: boolean;
  canRemoveHeresy: boolean;
  canHealReligiousUnits: boolean;
  canFoundReligion: boolean;
  theologicalTargets: number[];
  canEstablishRoute: boolean;
  canPillage: boolean;
  canCondemnHeretic: boolean;
  canRushDistrict: boolean;
  canRushWonder: boolean;
  canRushEngineeringDistrict: boolean;
  canUseRoyalSociety: boolean;
  canActivateGreatWork: boolean;
  canPerformRockBandConcert: boolean;
  canBuildRoad: boolean;
  canBuildRailroad: boolean;
  upgrades?: Array<{ targetId: string; targetName: string; goldCost: number; resourceCost: number; resourceName?: string; reason?: string }>;
}

export function unitActionView(state: GameState, unitId: number): ActionView {
  const unit = ownUnit(state, unitId);
  if (!unit) {
    return { canFoundCity: false, improvements: [], attackTargets: [], attackCities: [], attackDistricts: [], promotions: [], canRepairImprovement: false, canHarvestFeature: false, canPlantWoods: false, canHarvestResource: false, canSpreadReligion: false, canConvertBarbarians: false, canEvangelizeBelief: false, canLaunchInquisition: false, canRemoveHeresy: false, canHealReligiousUnits: false, canFoundReligion: false, theologicalTargets: [], canEstablishRoute: false, canPillage: false, canCondemnHeretic: false, canRushDistrict: false, canRushWonder: false, canRushEngineeringDistrict: false, canUseRoyalSociety: false, canActivateGreatWork: false, canPerformRockBandConcert: false, canBuildRoad: false, canBuildRailroad: false };
  }
  const tile = getTile(state, unit.q, unit.r);
  const check = canFoundCity(state, unit.owner, unit.q, unit.r);
  const targets = attackTargets(state, unit);
  // The panel is an action picker, so expose only upgrades the player can
  // actually perform now. Ineligible targets (locked tech/civic, movement,
  // territory, Gold or resource requirements) stay out of the UI entirely.
  const upgrades = unitUpgradeInfos(state, unit).filter((upgrade) => !upgrade.reason);
  return {
    canFoundCity: unit.type === 'settler' && check.ok,
    cityReason: check.reason,
    improvements: tile ? validImprovementsForTile(state, unit, tile).map((i) => i.id) : [],
    attackTargets: targets.units.map((u) => u.id),
    attackCities: targets.cities.map((c) => c.id),
    attackDistricts: targets.districts.map((district) => tileKey(district.q, district.r)),
    promotions: unit.promotions,
    canRepairImprovement: canRepairPillagedTile(state, unit),
    canHarvestFeature: canHarvestFeature(state, unit),
    canPlantWoods: canPlantWoods(state, unit),
    canHarvestResource: canHarvestResource(state, unit),
    canSpreadReligion: (unit.type === 'missionary' || unit.type === 'apostle') && !!unit.religion && (unit.charges ?? 0) > 0 && unit.moves > 0,
    canConvertBarbarians: canConvertAdjacentBarbarians(state, unit),
    canEvangelizeBelief: evangelizeBeliefOptions(state, unit).length > 0,
    canLaunchInquisition: canLaunchInquisition(state, unit),
    canRemoveHeresy: canRemoveHeresy(state, unit),
    canHealReligiousUnits: canHealReligiousUnits(state, unit),
    canFoundReligion: canFoundReligionWithProphet(state, unit).ok,
    theologicalTargets: state.units.filter((target) => canTheologicalCombat(state, unit, target)).map((target) => target.id),
    canEstablishRoute: unit.type === 'trader' && unit.tradeRouteId === undefined && !unit.tradeRouteLockedUntilNextTurn && !!state.cities.find((c) => c.q === unit.q && c.r === unit.r && c.owner === unit.owner),
    canPillage: canPillage(state, unit),
    canCondemnHeretic: canCondemnHeretic(state, unit),
    canRushDistrict: canRushDistrictWithBuilder(state, unit),
    canRushWonder: canRushWonderWithBuilder(state, unit),
    canRushEngineeringDistrict: canRushEngineeringDistrict(state, unit),
    canUseRoyalSociety: canUseRoyalSociety(state, unit),
    canActivateGreatWork: canActivateGreatWorkUnit(state, unit),
    canPerformRockBandConcert: canPerformRockBandConcert(state, unit),
    canBuildRoad: canBuildMilitaryRoad(state, unit),
    canBuildRailroad: canBuildRailroad(state, unit),
    upgrades: upgrades.length ? upgrades.map((upgrade) => ({
      targetId: upgrade.target.id,
      targetName: upgrade.target.name,
      goldCost: upgrade.goldCost,
      resourceCost: upgrade.resourceCost,
      resourceName: upgrade.target.resource ? RESOURCE_BY_ID[upgrade.target.resource]?.name ?? upgrade.target.resource : undefined,
      reason: upgrade.reason,
    })) : undefined,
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
