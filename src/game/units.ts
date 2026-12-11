import { hasActivePolicy } from './government';
import type { Civ, City, GameState, ImprovementDef, RoadTier, Tile, Unit, UnitDef } from './types';
import { advanceRoadTier, emptyYields, eraIndex, roadTierForEra, roadTierIndex, setRoadBaseTier, tileKey } from './types';
import { hexDistance, hexSpiral } from './hex';
import { UNIT_BY_ID, unitReplacementForRuleset, unitUpgradeTargetId, UNITS, PROMOTIONS, PROMOTION_BY_ID } from './data/units';
import { TECH_BY_ID } from './data/techs';
import { CIVIC_BY_ID } from './data/civics';
import { BUILDING_BY_ID } from './data/buildings';
import { WONDER_BY_ID } from './data/wonders';
import { DISTRICT_BY_ID } from './data/districts';
import { PROJECT_BY_ID } from './data/projects';
import { DIFFICULTY_BY_ID } from './data/cityStates';
import { IMPROVEMENTS, IMPROVEMENT_BY_ID, RESOURCE_BY_ID, resourceImprovementForTile } from './data/terrain';
import { aztecLuxuryAttackBonus, civMods, getSuzerain, hasSuzerainBonus, governmentUnitCombatBonus, governmentUnitDefenseBonus } from './mods';
import { cityBuildings, cityStats, districtAdjacencyYields, tileYields } from './yields';
import { triggerBoost, scanBoosts, grantVillageBoost, triggerForeignContinentAerodromeBoost } from './boosts';
import {
  canEnterTile, canShareMilitaryReligiousTile, cityAt, computeVisibility, embarkedDefenseStrength, findPath, getCiv, getCity, getTile, hasCivic, hasTech, isAtWar, isWater, nearestFreeTile, riverBetween, unitOccupiesTile, unitVisibleToCiv,
  isInEnemyZoneOfControl, isImpassable, embarkConsumesAllMovement, invalidateMountainPortalCache, maoriToaAdjacencyPenalty, movementCostForTurnStep, reachableTiles, tileDistance, tileMovementCost, tileNeighbors, unitsAt, usesMountainPortal,
} from './map';
import { foundCity, canFoundCity, applyHarvestProduction, completeProductionItem, cultureBombAroundTile, harvestProductionOrderMultiplier, hasDistrict, hasResource, productionBlockerReason, productionCost, unitUnlocked } from './cities';
import { removeUnit, spawnUnit } from './spawn';
import { recordFeatureRemovalForClimate } from './climate';
import { addPopulationReligiousPressure, addRelic, applyCondemnHereticPressureLoss, spreadReligionByUnit } from './religion';
import { establishTradeRoute } from './trade';
import { addEraScore, combinedTreeProgress, grantVillageFreeTech } from './research';
import { addStrategicResource, canAffordUnitResource, resourceShortagePenalty, spendUnitResource, strategicResourceAccessCount, unitStrategicResourceCost } from './resources';
import { RNG } from './rng';
import { progressBarbarianCampQuests } from './cityStateQuests';
import { gameSpeedCostMultiplier } from './speed';
import { tileAppeal } from './appeal';
import { addUnitExperience, promotionXpThreshold } from './experience';
import { hasGovernorPromotion } from './governors';
import { hasActiveAlliance } from './alliances';
import { goldenAgeDedicationApplies } from './dedications';
import { gainDiplomaticFavor } from './swedenCompetitions';
import { formationMaintenanceMultiplier } from './formations';
import { receivesFounderBelief } from './beliefAccess';
import { greatPersonAuraMovement } from './greatGeneral';
import { gameHasExpansion, improvementRequiredCivic, improvementRequiredTech, resourceRevealTech, rulesetIncludes } from './ruleset';
import { recordRailroadCO2 } from './climate';
import { claimCreeTraderTile } from './cree';
import { archaeologicalMuseumCapacity, refreshGreatWorkCounts } from './greatWorks';
import { aircraftBaseCapacity, aircraftRebaseTargets, rebaseAircraft, aircraftPatrolTargets, patrolAircraft } from './aircraft';

const DROUGHT_BLOCKED_IMPROVEMENTS = new Set([
  'farm', 'pasture', 'plantation', 'camp', 'outbackStation', 'mekewap', 'terraceFarm',
  'cahokiaMound', 'hacienda', 'stepwell',
]);

export function hasActiveDefensiveImprovement(tile: Tile | undefined): boolean {
  return !!tile && !tile.improvementPillaged &&
    (tile.improvement === 'fort' || tile.improvement === 'greatWall' ||
      tile.improvement === 'alcazar' || tile.improvement === 'pa');
}

/** Territory that grants the Civ VI friendly-territory rules (healing/upgrades). */
function isFriendlyTerritory(state: GameState, owner: number | undefined, civId: number): boolean {
  if (owner === undefined) return false;
  if (owner === civId) return true;
  const ownerCiv = getCiv(state, owner);
  if (ownerCiv?.isCityState) return getSuzerain(state, owner) === civId;
  const civ = getCiv(state, civId);
  return !!civ && hasActiveAlliance(civ.diplomacy?.[owner]);
}

export function unitStrength(state: GameState, unit: Unit, attacking = false, defending = false): number {
  const def = UNIT_BY_ID[unit.type];
  if (!def) return 0;
  const civ = getCiv(state, unit.owner);
  const mods = civ ? civMods(state, civ) : {};
  let strength = def.strength ?? 0;
  if (attacking) strength += def.strengthWhenAttacking ?? 0;
  if (attacking && hasActivePolicy(civ, 'twilightValor') &&
      ['melee', 'antiCavalry', 'cavalry', 'navalMelee', 'scout'].includes(def.class) &&
      !['warCart', 'warriorMonk', 'giantDeathRobot'].includes(unit.type)) strength += 5;
  const tile = getTile(state, unit.q, unit.r);
  if (tile) {
    if (tile.hills) strength += 3;
    if (tile.feature === 'forest' || tile.feature === 'rainforest') strength += 3;
    if (tile.feature === 'marsh') strength -= 2;
    if (def.domain === 'land' && isWater(tile)) strength = embarkedDefenseStrength(state, unit);
  }
  strength -= maoriToaAdjacencyPenalty(state, unit);
  if (defending && unit.fortified > 0) strength += Math.min(6, unit.fortifyTurns * 3);
  const defensiveImprovement = hasActiveDefensiveImprovement(tile);
  if (defending && defensiveImprovement) strength += 4;
  const cityCenter = !!tile && state.cities.some((city) => city.q === tile.q && city.r === tile.r);
  for (const p of unit.promotions) {
    const promo = PROMOTION_BY_ID[p];
    if (!promo) continue;
    if (attacking && promo.strength) strength += promo.strength;
    if (promo.strengthInDefensivePosition && (cityCenter || tile?.district || defensiveImprovement)) {
      strength += promo.strengthInDefensivePosition;
    }
    if (defending && promo.defense) strength += promo.defense;
    if (defending && promo.strength) strength += promo.strength;
  }
  strength += (mods.combat ?? 0) + governmentUnitCombatBonus(state, civ, def.class);
  if (defending) strength += governmentUnitDefenseBonus(state, civ, def.domain);
  if (attacking && civ) strength += aztecLuxuryAttackBonus(state, civ);
  if (civ?.civ === 'byzantium' && civ.religion !== null) {
    const convertedHolyCities = state.religions.filter((religion) =>
      state.cities.find((city) => city.id === religion.holyCity)?.religion === civ.religion).length;
    strength += convertedHolyCities * 3;
  }
  if (tile && def.strength && def.domain === 'land' && def.class !== 'support' && state.units.some((other) => {
    if (other.id === unit.id || other.owner !== unit.owner || other.type !== 'tagma' || other.hp <= 0) return false;
    const otherTile = getTile(state, other.q, other.r);
    return !!otherTile && tileDistance(tile, otherTile) <= 1;
  })) strength += 4;
  if (civ && !civ.isCityState) {
    const difficulty = DIFFICULTY_BY_ID[state.difficulty];
    strength += civ.isHuman ? difficulty?.playerCombat ?? 0 : difficulty?.aiCombat ?? 0;
  }
  if (unit.hp < 100 && def.id !== 'samurai' && !(unit.type === 'nihang' && unit.promotions.includes('sanjo'))) {
    const woundedPenalty = Math.round((100 - unit.hp) / 10);
    strength -= hasActivePolicy(civ, 'nationalIdentity') ? woundedPenalty * 0.5 : woundedPenalty;
  }
  return Math.max(1, strength);
}

export function unitRangedStrength(state: GameState, unit: Unit): number {
  const def = UNIT_BY_ID[unit.type];
  if (!def) return 0;
  const civ = getCiv(state, unit.owner);
  const mods = civ ? civMods(state, civ) : {};
  let s = def.rangedStrength ?? 0;
  for (const p of unit.promotions) {
    const promo = PROMOTION_BY_ID[p];
    if (promo?.rangedStrength) s += promo.rangedStrength;
  }
  s += mods.rangedCombat ?? 0;
  if (unit.hp < 100) {
    const woundedPenalty = Math.round((100 - unit.hp) / 10);
    s -= hasActivePolicy(civ, 'nationalIdentity') ? woundedPenalty * 0.5 : woundedPenalty;
  }
  return Math.max(1, s);
}

export function unitIsRanged(unit: Unit): boolean {
  const def = UNIT_BY_ID[unit.type];
  return !!(def?.rangedStrength || def?.bombardStrength);
}

export function unitIsCivilian(unit: Unit): boolean {
  const def = UNIT_BY_ID[unit.type];
  return !!def && (unit.type === 'militaryEngineer' || ['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'greatPerson'].includes(def.class));
}

export function canExcavateAntiquitySite(state: GameState, unit: Unit): boolean {
  const civ = getCiv(state, unit.owner);
  const tile = getTile(state, unit.q, unit.r);
  const city = unit.archaeologistMuseumCityId === undefined ? undefined : getCity(state, unit.archaeologistMuseumCityId);
  const siteUnlocked = tile?.antiquitySite?.kind === 'shipwreck'
    ? !!civ && gameHasExpansion(state, 'riseAndFall') && hasCivic(civ, 'culturalHeritage')
    : !!civ && hasCivic(civ, 'naturalHistory');
  if (unit.type !== 'archaeologist' || !civ || !siteUnlocked || unit.moves <= 0 ||
      (unit.charges ?? 0) <= 0 || !tile?.antiquitySite || !city || city.owner !== civ.id) return false;
  const capacity = archaeologicalMuseumCapacity(state, city);
  const housedArtifacts = (state.greatWorks ?? []).filter((work) => work.ownerId === civ.id && work.cityId === city.id &&
    work.type === 'artifact');
  return capacity > housedArtifacts.length;
}

export function excavateAntiquitySite(state: GameState, unit: Unit): { ok: boolean; reason?: string } {
  if (!canExcavateAntiquitySite(state, unit)) {
    return { ok: false, reason: 'Requires the site’s revealing Civic, an Artifact site under this unit, movement and an empty Artifact slot in its home Museum.' };
  }
  const civ = getCiv(state, unit.owner)!;
  const city = getCity(state, unit.archaeologistMuseumCityId!)!;
  const tile = getTile(state, unit.q, unit.r)!;
  const site = tile.antiquitySite!;
  const museumCapacity = archaeologicalMuseumCapacity(state, city);
  const works = state.greatWorks ?? (state.greatWorks = []);
  const occupiedSources = new Set(works.filter((work) => work.ownerId === civ.id && work.cityId === city.id &&
    work.type === 'artifact').map((work) => work.slotSource));
  const slot = Array.from({ length: museumCapacity }, (_, index) => index)
    .find((index) => !occupiedSources.has(`building:archaeologicalMuseum:${index}`));
  if (slot === undefined) return { ok: false, reason: 'The home Archaeological Museum has no free Artifact slot.' };
  const workId = works.reduce((max, work) => Math.max(max, work.id), 0) + 1;
  const origin = state.civs.find((candidate) => candidate.id === site.originCivId && !candidate.isCityState);
  works.push({
    id: workId, type: 'artifact', title: `${site.era[0].toUpperCase()}${site.era.slice(1)}${site.kind === 'shipwreck' ? ' shipwreck' : ''} artifact`,
    creatorId: `${site.kind === 'shipwreck' ? 'shipwreck' : 'artifact'}:${tile.q}:${tile.r}`, creatorCivId: origin?.id ?? civ.id, ownerId: civ.id,
    createdTurn: state.turn, creatorEra: site.era, cityId: city.id, slotType: 'artifact',
    slotSource: `building:archaeologicalMuseum:${slot}`,
  });
  delete tile.antiquitySite;
  refreshGreatWorkCounts(state, civ);
  unit.charges = Math.max(0, (unit.charges ?? 1) - 1);
  unit.moves = 0;
  unit.movedThisTurn = true;
  unit.hasMovedThisTurn = true;
  if (unit.charges === 0 || works.filter((work) => work.ownerId === civ.id && work.cityId === city.id && work.type === 'artifact').length >= museumCapacity) {
    removeUnit(state, unit);
  }
  if (civ.isHuman) state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
    text: `${civ.civ} excavated an Artifact at ${tile.q}, ${tile.r}; it was sent to ${city.name}'s Archaeological Museum.`,
    type: 'culture', q: tile.q, r: tile.r,
  });
  triggerBoost(state, civ.id, 'artifactExcavated');
  return { ok: true };
}

export function unitCanAttack(state: GameState, unit: Unit): boolean {
  const def = UNIT_BY_ID[unit.type];
  if (!def || unitIsCivilian(unit)) return false;
  if (unit.hp <= 0 || !((def.strength ?? 0) > 0 || (def.rangedStrength ?? 0) > 0 || (def.bombardStrength ?? 0) > 0)) return false;
  const tile = getTile(state, unit.q, unit.r);
  if (def.domain === 'land' && tile && isWater(tile)) return false;
  if (!unit.hasAttacked && unit.moves > 0) return true;
  const attacksThisTurn = unit.attacksThisTurn ?? 0;
  if (UNIT_BY_ID[unit.type]?.extraAttackIfMovementAllows && attacksThisTurn === 1 && unit.moves > 0) return true;
  return unit.promotions.some((id) => {
    const promotion = PROMOTION_BY_ID[id];
    return !!promotion?.extraAttack && !unit.hasMovedThisTurn && attacksThisTurn === 1 ||
      !!promotion?.extraAttackIfMovementAllows && attacksThisTurn === 1 && unit.moves > 0;
  });
}

function adjacentMedicalSupport(state: GameState, unit: Unit): boolean {
  const tile = getTile(state, unit.q, unit.r);
  if (!tile) return false;
  return state.units.some((other) => {
    if (other.id === unit.id || other.owner !== unit.owner || tileDistance(tile, getTile(state, other.q, other.r) ?? tile) > 1) return false;
    return other.type === 'medic' || other.type === 'supplyConvoy' ||
      other.type === 'apostle' && other.promotions.includes('chaplain');
  });
}

function grantSupplyConvoyMovement(state: GameState, unit: Unit): void {
  if (unit.supplyConvoyMovementBonusGranted || unit.movedThisTurn || unit.hasMovedThisTurn) return;
  const tile = getTile(state, unit.q, unit.r);
  if (!tile || !state.units.some((other) => other.id !== unit.id && other.owner === unit.owner && other.type === 'supplyConvoy' &&
      tileDistance(tile, getTile(state, other.q, other.r) ?? tile) <= 1)) return;
  unit.moves += 1;
  unit.maxMoves += 1;
  unit.supplyConvoyMovementBonusGranted = true;
}

export function resetUnitTurn(state: GameState, unit: Unit): void {
  delete unit.tradeRouteLockedUntilNextTurn;
  unit.supplyConvoyMovementBonusGranted = false;
  const def = UNIT_BY_ID[unit.type];
  if (!def) return;
  const civ = getCiv(state, unit.owner);
  const mods = civ ? civMods(state, civ) : {};
  const startTile = getTile(state, unit.q, unit.r);
  let maxMoves = def.movement + (mods.movement ?? 0) + (def.domain === 'sea' ? (mods.navalMovement ?? 0) : 0);
  // This bonus is attached when the unit is trained; it follows the unit after it leaves the Ordu city.
  maxMoves += unit.orduMovementBonus ?? 0;
  // Royal Navy Dockyard Movement is retained when its trained unit is upgraded.
  maxMoves += unit.royalDockyardMovementBonus ?? 0;
  if (def.coastalMovementBonus && startTile?.terrain === 'coast') maxMoves += def.coastalMovementBonus;
  // Mana grants +2 Movement to embarked land units, not to naval units that
  // happen to begin their turn on a water tile.
  if (civ?.civ === 'maori' && def.domain === 'land' && startTile && isWater(startTile)) maxMoves += 2;
  if (civ?.civ === 'phoenicia' && def.class === 'settler' && startTile && isWater(startTile)) maxMoves += 2;
  if (def.enemyTerritoryMovementBonus && civ && startTile?.owner !== undefined && startTile.owner !== civ.id &&
      isAtWar(state, civ.id, startTile.owner)) maxMoves += def.enemyTerritoryMovementBonus;
  if (def.openTerrainMovementBonus && startTile && !startTile.hills &&
      !['forest', 'rainforest', 'marsh'].includes(startTile.feature ?? '')) maxMoves += def.openTerrainMovementBonus;
  maxMoves += unit.greatPersonMovementBonus ?? 0;
  maxMoves += greatPersonAuraMovement(state, unit);
  if (civ && goldenAgeDedicationApplies(civ, 'hicSuntDracones') && (def.domain === 'sea' || !!startTile && isWater(startTile))) maxMoves += 2;
  if (unit.type === 'builder' && civ && goldenAgeDedicationApplies(civ, 'monumentality')) maxMoves += 2;
  if (civ && goldenAgeDedicationApplies(civ, 'exodusEvangelists') &&
      ['missionary', 'apostle', 'inquisitor', 'guru'].includes(unit.type)) maxMoves += 2;
  if (civ?.civ === 'hungary' && unit.leviedFrom !== undefined) maxMoves += 2;
  if (civ && hasActivePolicy(civ, 'logistics') && startTile?.owner === civ.id) maxMoves += 1;
  if (hasActivePolicy(civ, 'lettersOfMarque') && def.class === 'navalRaider') maxMoves += 2;
  if (civ?.civ === 'vietnam' && startTile && ['forest', 'rainforest', 'marsh'].includes(startTile.feature ?? '')) {
    maxMoves += startTile.owner === civ.id ? 2 : 1;
  }
  if (civ && ['missionary', 'apostle', 'inquisitor', 'guru'].includes(unit.type)) {
    const hasMeenakshi = state.tiles.some((tile) => tile.owner === civ.id && tile.wonder &&
      WONDER_BY_ID[tile.wonder]?.guruReligiousUnitAura);
    const unitTile = startTile ?? getTile(state, unit.q, unit.r);
    const adjacentFriendlyGuru = !!unitTile && state.units.some((other) => other.id !== unit.id && other.owner === unit.owner && other.type === 'guru' &&
      tileDistance(unitTile, getTile(state, other.q, other.r) ?? unitTile) <= 1);
    if (hasMeenakshi && adjacentFriendlyGuru) maxMoves += 1;
  }
  for (const p of unit.promotions) {
    const promo = PROMOTION_BY_ID[p];
    if (promo?.movement) maxMoves += promo.movement;
  }
  const remainedInactive = !unit.movedThisTurn && !unit.hasAttacked;
  const airCombatThisTurn = unit.airCombatThisTurn === true;
  const airAttackedThisTurn = unit.airAttackedThisTurn === true;
  unit.maxMoves = Math.max(1, maxMoves);
  unit.moves = unit.maxMoves;
  // Traders on an active route move automatically during route processing.
  // They should not return to the player's unit-order queue each turn.
  if (unit.tradeRouteId !== undefined) unit.moves = 0;
  unit.hasAttacked = false;
  unit.attacksThisTurn = 0;
  delete unit.airCombatThisTurn;
  delete unit.airAttackedThisTurn;
  delete unit.airInterceptedThisTurn;
  unit.hasMovedThisTurn = false;
  grantSupplyConvoyMovement(state, unit);
  if (unit.fortified > 0) unit.fortifyTurns += 1;

  // A unit must remain inactive for the turn to heal.
  const tile = getTile(state, unit.q, unit.r);
  // Mamluks heal on every turn boundary, even if they moved or attacked;
  // the ordinary terrain/territory healing rate still determines the amount.
  const airUnit = def.domain === 'air';
  const airbase = !!tile && aircraftBaseCapacity(state, tile, unit.owner) > 0;
  const groundCrewsPatrol = airUnit && unit.airPatrolling === true && unit.promotions.includes('groundCrews');
  const tacticalMaintenanceAttack = airUnit && unit.promotions.includes('tacticalMaintenance') && airAttackedThisTurn;
  const healsOnPa = civ?.civ === 'maori' && tile?.improvement === 'pa' && !tile.improvementPillaged;
  const carrierDeckCrews = def.class === 'carrier' && unit.promotions.includes('deckCrews');
  const canHeal = airUnit
    ? (unit.airPatrolling ? groundCrewsPatrol && !airCombatThisTurn
      : airbase && (!airCombatThisTurn || tacticalMaintenanceAttack))
    : remainedInactive || unit.type === 'mamluk' || healsOnPa || carrierDeckCrews;
  if (tile && unit.hp < 100 && canHeal) {
    // Twilight Valor suppresses healing unless the damaged unit is on a tile
    // owned by its civilization.
    if (hasActivePolicy(civ, 'twilightValor') && tile.owner !== unit.owner) {
      unit.movedThisTurn = false;
      return;
    }
    const def = UNIT_BY_ID[unit.type];
    const healingGovernorCity = tile.cityId === undefined ? undefined : getCity(state, tile.cityId);
    if (healingGovernorCity?.owner === unit.owner &&
        hasGovernorPromotion(state, healingGovernorCity.id, 'moksha', 'layingOnOfHands')) {
      unit.hp = 100;
      if (unit.fortifyOrder === 'heal') unit.fortifyOrder = undefined;
      unit.movedThisTurn = false;
      return;
    }
    if (!unit.greatPersonNoResourceMaintenance && !unit.noResourceMaintenance && def?.resource && civ && gameHasExpansion(state, 'gatheringStorm') &&
        ((civ.strategicStockpile[def.resource] ?? 0) <= 0 ||
        def.resourceMaintenance && resourceShortagePenalty(civ, def) > 0)) {
      unit.movedThisTurn = false;
      return;
    }
    if (['missionary', 'apostle', 'inquisitor', 'guru'].includes(unit.type)) {
      const holySite = state.tiles.find((site) => {
        if (tileDistance(tile, site) > 1 || site.owner !== unit.owner || !site.district?.complete || site.district.pillaged ||
            (site.district.type !== 'holySite' && DISTRICT_BY_ID[site.district.type]?.replaces !== 'holySite')) return false;
        return site.cityId !== undefined && !!getCity(state, site.cityId);
      });
      if (holySite) {
        const city = holySite.cityId === undefined ? undefined : getCity(state, holySite.cityId);
        if (city) {
          const district = holySite.district;
          if (district) {
            const faithOutput = 1 + districtAdjacencyYields(state, city, holySite).faith +
              district.buildings.reduce((sum, buildingId) => district.pillagedBuildings?.includes(buildingId)
                ? sum : sum + (BUILDING_BY_ID[buildingId]?.yields?.faith ?? 0), 0);
            unit.hp = Math.min(100, unit.hp + 3 * faithOutput);
          }
        }
      }
      const unitReligion = unit.religion === undefined ? undefined : state.religions.find((religion) => religion.id === unit.religion);
      const owner = getCiv(state, unit.owner);
      if (unitReligion && owner && receivesFounderBelief(state, owner, 'holyWaters', unitReligion.id) && state.tiles.some((site) => {
        if (tileDistance(tile, site) > 1 || !site.district?.complete || site.district.pillaged ||
            (site.district.type !== 'holySite' && DISTRICT_BY_ID[site.district.type]?.replaces !== 'holySite')) return false;
        const city = site.cityId === undefined ? undefined : getCity(state, site.cityId);
        return city?.religion === unitReligion.id;
      })) unit.hp = Math.min(100, unit.hp + 10);
      if (civ?.pantheon === 'godOfHealing' && state.tiles.some((site) => {
        if (tileDistance(tile, site) > 1 || site.owner !== civ.id || !site.district?.complete || site.district.pillaged ||
            (site.district.type !== 'holySite' && DISTRICT_BY_ID[site.district.type]?.replaces !== 'holySite')) return false;
        return true;
      })) unit.hp = Math.min(100, unit.hp + 30);
      if (isFriendlyTerritory(state, tile.owner, unit.owner) && tile.improvement === 'monastery' && !tile.improvementPillaged) {
        unit.hp = Math.min(100, unit.hp + 15);
      }
      if (tileNeighbors(state, tile).some((neighbor) => neighbor.naturalWonder === 'deadSea')) unit.hp = 100;
      if (adjacentMedicalSupport(state, unit)) unit.hp = Math.min(100, unit.hp + 20);
      unit.movedThisTurn = false;
      return;
    }
    const friendlyTerritory = isFriendlyTerritory(state, tile.owner, unit.owner);
    if (def?.domain === 'sea') {
      const healsOutsideFriendly = unit.promotions.includes('auxiliaryShips') || unit.promotions.includes('supplyFleet') ||
        unit.promotions.includes('supercarrier');
      const neutralNorwegianMelee = civ?.civ === 'norway' && def.class === 'navalMelee' && tile.owner === undefined;
      const insideCothonBorders = civ?.civ === 'phoenicia' && tile.owner === unit.owner && tile.cityId !== undefined &&
        state.tiles.some((ownedTile) => ownedTile.cityId === tile.cityId && ownedTile.owner === unit.owner &&
          ownedTile.district?.type === 'cothon' && ownedTile.district.complete && !ownedTile.district.pillaged);
      const heal = friendlyTerritory ? 20
        : tile.owner === undefined ? (neutralNorwegianMelee ? 10 : 0) + (healsOutsideFriendly ? 10 : 0)
          : healsOutsideFriendly ? 5 : 0;
      unit.hp = insideCothonBorders ? 100 : Math.min(100, unit.hp + heal);
    } else if (isWater(tile)) {
      // Embarked units heal in owned or Suzerain city-state waters.
      if (friendlyTerritory) unit.hp = Math.min(100, unit.hp + 15);
    } else {
      // Pā makes Māori units eligible to heal after acting; the amount still
      // follows the normal land healing rate for friendly, neutral or enemy territory.
      let heal = tile.owner === undefined ? 10 : friendlyTerritory ? 15 : 5;
      const city = tile.cityId !== undefined ? getCity(state, tile.cityId) : undefined;
      const inFriendlyCityCenter = !!city && city.q === tile.q && city.r === tile.r &&
        isFriendlyTerritory(state, city.owner, unit.owner);
      if (inFriendlyCityCenter ||
          (tile.district?.complete && ['encampment', 'thanh'].includes(tile.district.type) && friendlyTerritory)) heal = 20;
      unit.hp = Math.min(100, unit.hp + heal);
    }
    const canReceiveChaplainHealing = def && !['builder', 'settler', 'trader', 'missionary', 'greatPerson', 'naturalist', 'archaeologist'].includes(def.class);
    if (canReceiveChaplainHealing && adjacentMedicalSupport(state, unit)) unit.hp = Math.min(100, unit.hp + 20);
    if (civ?.pantheon === 'godOfHealing' && state.tiles.some((site) =>
      site.owner === civ.id && tileDistance(tile, site) <= 1 && site.district?.complete && !site.district.pillaged &&
      (site.district.type === 'holySite' || DISTRICT_BY_ID[site.district.type]?.replaces === 'holySite'))) {
      unit.hp = Math.min(100, unit.hp + 30);
    }
    if (tileNeighbors(state, tile).some((neighbor) => neighbor.naturalWonder === 'deadSea')) unit.hp = 100;
  }
  if (unit.fortifyOrder === 'heal' && unit.hp >= 100) unit.fortifyOrder = undefined;
  unit.movedThisTurn = false;
}

function movementEscortCategories(unit: Unit): Array<'civilian' | 'support' | 'landMilitary'> {
  const def = UNIT_BY_ID[unit.type];
  if (!def) return [];
  if (def.movementEscortCategories) return def.movementEscortCategories;
  // All ordinary military units can escort civilians and Support units. Unit
  // metadata only describes exceptions or additional unique capabilities.
  return def.domain !== 'air' && !!(def.strength || def.rangedStrength || def.bombardStrength)
    ? ['civilian', 'support'] : [];
}

function isMovementEscort(_state: GameState, unit: Unit): boolean {
  return movementEscortCategories(unit).length > 0;
}

function movementEscortPassengerCategory(passenger: Unit): 'civilian' | 'support' | 'landMilitary' | undefined {
  const def = UNIT_BY_ID[passenger.type];
  if (!def) return undefined;
  if (unitIsCivilian(passenger)) return 'civilian';
  if (def.class === 'support') return 'support';
  if (def.domain === 'land' && (def.strength || def.rangedStrength || def.bombardStrength)) return 'landMilitary';
  return undefined;
}

/** Copy an escort's position and remaining movement to its linked units. */
function syncMovementEscort(state: GameState, escort: Unit): void {
  if (!isMovementEscort(state, escort)) return;
  for (const passenger of state.units.filter((candidate) => candidate.escortedBy === escort.id)) {
    passenger.q = escort.q;
    passenger.r = escort.r;
    passenger.moves = escort.moves;
    passenger.maxMoves = escort.maxMoves;
    passenger.movedThisTurn = escort.movedThisTurn;
    passenger.hasMovedThisTurn = escort.hasMovedThisTurn;
    passenger.destination = escort.destination ? { ...escort.destination } : undefined;
    clearUnitFortification(passenger);
  }
}

function clampMovementEscortMovement(state: GameState, escort: Unit): void {
  if (!isMovementEscort(state, escort)) return;
  const passengers = state.units.filter((candidate) => candidate.escortedBy === escort.id);
  if (!passengers.length) return;
  // A passenger action may spend its movement independently. Never let the
  // escort's larger remaining pool restore movement that was already spent.
  escort.moves = Math.min(escort.moves, ...passengers.map((passenger) => passenger.moves));
  for (const passenger of passengers) {
    passenger.moves = Math.min(passenger.moves, escort.moves);
    passenger.movedThisTurn ||= escort.movedThisTurn;
    passenger.hasMovedThisTurn ||= escort.hasMovedThisTurn;
  }
}

/** Refresh escort movement after every unit has received its normal turn reset. */
export function syncMovementEscortMovement(state: GameState): void {
  for (const passenger of state.units.filter((unit) => unit.escortedBy !== undefined)) {
    const escort = state.units.find((unit) => unit.id === passenger.escortedBy);
    if (!escort || !isMovementEscort(state, escort) || escort.owner !== passenger.owner || escort.q !== passenger.q || escort.r !== passenger.r) {
      delete passenger.escortedBy;
      continue;
    }
    syncMovementEscort(state, escort);
  }
}

export function movementEscortBlocker(state: GameState, escort: Unit, passenger: Unit): string | undefined {
  const escortDef = UNIT_BY_ID[escort.type];
  const passengerDef = UNIT_BY_ID[passenger.type];
  if (!isMovementEscort(state, escort)) return 'Choose a military unit to lead the escort formation.';
  if (passenger.id === escort.id || passenger.owner !== escort.owner || passenger.q !== escort.q || passenger.r !== escort.r) {
    return 'The unit to escort must be a friendly unit on the escort’s tile.';
  }
  const category = movementEscortPassengerCategory(passenger);
  const categories = movementEscortCategories(escort);
  if (!passengerDef || !category || !categories.includes(category)) {
    return 'This escort cannot link to that unit category.';
  }
  if (passenger.escortedBy !== undefined) return 'This unit is already in an escort formation.';
  const currentPassengers = state.units.filter((unit) => unit.id !== passenger.id && unit.escortedBy === escort.id);
  const capacity = Math.max(1, escortDef?.movementEscortCapacity ?? 1);
  if (currentPassengers.length >= capacity) return 'This escort formation has reached its passenger capacity.';
  const maxPerCategory = Math.max(1, escortDef?.movementEscortMaxPerCategory ?? capacity);
  if (currentPassengers.filter((unit) => movementEscortPassengerCategory(unit) === category).length >= maxPerCategory) {
    return `This escort formation already has the maximum number of ${category} units.`;
  }
  if (escort.escortedBy !== undefined) return 'This escort is itself being escorted.';
  return undefined;
}

export function formMovementEscort(state: GameState, escort: Unit, passenger: Unit): { ok: boolean; reason?: string } {
  const blocker = movementEscortBlocker(state, escort, passenger);
  if (blocker) return { ok: false, reason: blocker };
  passenger.escortedBy = escort.id;
  // The escort lends its remaining movement immediately to every linked unit,
  // including when another passenger joins after movement has begun.
  syncMovementEscort(state, escort);
  return { ok: true };
}

export function releaseMovementEscort(state: GameState, passenger: Unit): { ok: boolean; reason?: string } {
  if (passenger.escortedBy === undefined) return { ok: false, reason: 'This unit is not in a unique escort formation.' };
  const escort = state.units.find((unit) => unit.id === passenger.escortedBy);
  if (escort) escort.destination = undefined;
  delete passenger.escortedBy;
  return { ok: true };
}

export function collectGoodyHut(state: GameState, unit: Unit, tile: Tile): void {
  if (!tile.goodyHut) return;
  tile.goodyHut = false;
  const civ = getCiv(state, unit.owner);
  if (!civ) return;
  const rng = new RNG(state.rngState);
  // Faith enters the village pool at turn 20. Diplomacy is not a Base Game
  // reward category: Rise & Fall adds Governor Titles from turn 30, while
  // Gathering Storm also adds Envoys and Diplomatic Favor.
  const villageTypes = state.turn >= 20 ? [0, 1, 2, 3, 5, 6] : [0, 1, 3, 5, 6];
  if (gameHasExpansion(state, 'gatheringStorm') ||
      gameHasExpansion(state, 'riseAndFall') && state.turn >= 30) villageTypes.push(4);
  const villageType = villageTypes[rng.int(0, villageTypes.length - 1)];
  let text = '';
  const pickWeighted = (entries: Array<[number, () => string]>): string => {
    const total = entries.reduce((sum, [weight]) => sum + weight, 0);
    let draw = rng.int(1, total);
    for (const [weight, reward] of entries) {
      draw -= weight;
      if (draw <= 0) return reward();
    }
    return entries[entries.length - 1][1]();
  };
  const grantGold = (amount: number) => { civ.gold += amount; return `+${amount} Gold`; };
  const grantFaith = (amount: number) => { civ.faith += amount; return `+${amount} Faith`; };
  if (villageType === 0) {
    const tier = state.turn >= 40 ? rng.int(1, 100) : state.turn >= 20 ? rng.int(1, 85) : 1;
    const amount = tier <= 55 ? 40 : tier <= 85 ? 75 : 120;
    text = `A tribal village gifts ${grantGold(amount)}.`;
  } else if (villageType === 1) {
    const civicReward = (count: number) => {
      const granted = grantVillageBoost(state, civ, 'civic', count, rng);
      return granted ? `A tribal village grants ${granted} civic Inspiration${granted === 1 ? '' : 's'}.` : `A tribal village gifts ${grantGold(40)}.`;
    };
    text = pickWeighted(state.turn >= 30
      ? [[55, () => civicReward(1)], [30, () => civicReward(2)], [15, () => addRelic(state, civ, false) ? 'A tribal village gives you a Relic.' : '']]
      : [[55, () => civicReward(1)], [15, () => addRelic(state, civ, false) ? 'A tribal village gives you a Relic.' : '']]);
  } else if (villageType === 2) {
    const tier = state.turn >= 60 ? rng.int(1, 100) : state.turn >= 40 ? rng.int(1, 85) : state.turn >= 20 ? rng.int(1, 55) : 1;
    const amount = tier <= 55 ? 20 : tier <= 85 ? 60 : 100;
    text = `A tribal village shares ancient rites: ${grantFaith(amount)}.`;
  } else if (villageType === 3) {
    const techReward = (count: number) => {
      const granted = grantVillageBoost(state, civ, 'tech', count, rng);
      return granted ? `A tribal village grants ${granted} Eureka${granted === 1 ? '' : 's'}.` : `A tribal village gifts ${grantGold(40)}.`;
    };
    text = pickWeighted(state.turn >= 50
      ? [[55, () => techReward(1)], [30, () => techReward(2)], [15, () => {
        const tech = grantVillageFreeTech(state, civ, rng);
        return tech ? `A tribal village shares advanced knowledge: free Technology — ${tech}.` : techReward(1);
      }]]
      : state.turn >= 30
        ? [[55, () => techReward(1)], [30, () => techReward(2)]]
        : [[55, () => techReward(1)]]);
  } else if (villageType === 4) {
    const envoy = () => { civ.envoys += 1; return 'A tribal village introduces you to a nearby city-state: +1 Envoy.'; };
    if (!gameHasExpansion(state, 'gatheringStorm')) {
      civ.governorTitles += 1;
      text = 'A tribal village shares government secrets: +1 Governor Title.';
    } else if (state.turn < 30) {
      text = envoy();
    } else {
      text = pickWeighted([
        [40, envoy],
        [45, () => { gainDiplomaticFavor(state, civ, 20); return 'A tribal village spreads your civilization’s fame: +20 Diplomatic Favor.'; }],
        [15, () => { civ.governorTitles += 1; return 'A tribal village shares government secrets: +1 Governor Title.'; }],
      ]);
    }
  } else if (villageType === 5) {
    text = pickWeighted([
      [35, () => {
        const spawned = spawnUnit(state, civ.id, 'scout', tile.q, tile.r);
        return spawned ? 'A tribal village joins your cause: a Scout.' : grantGold(40);
      }],
      [25, () => { unit.hp = 100; return 'A tribal village heals your unit.'; }],
      [20, () => {
        const order = ['uranium', 'aluminum', 'oil', 'coal', 'niter', 'iron', 'horses'];
        const resource = order.find((id) => {
          const definition = RESOURCE_BY_ID[id];
          const revealTech = definition && resourceRevealTech(state, definition);
          return !!revealTech && hasTech(civ, revealTech);
        });
        if (!resource) return grantGold(40);
        const supplied = addStrategicResource(state, civ, resource, 20);
        return `A tribal village supplies ${supplied} ${RESOURCE_BY_ID[resource].name}.`;
      }],
      [20, () => {
        const xp = UNIT_BY_ID[unit.type]?.class === 'scout' && hasActivePolicy(civ, 'survey') ? 40 : 20;
        const awarded = addUnitExperience(unit, xp, state.gameSpeed);
        return `A tribal village trains your unit: +${awarded} XP.`;
      }],
    ]);
  } else {
    const cities = state.cities.filter((city) => city.owner === civ.id).sort((a, b) =>
      tileDistance(tile, getTile(state, a.q, a.r)!) - tileDistance(tile, getTile(state, b.q, b.r)!));
    const canGainPopulation = cities.length > 0;
    const canGetTrader = state.turn >= 15;
    const options: Array<[number, () => string]> = [];
    if (canGainPopulation) options.push([40, () => {
      const city = cities[0];
      city.pop += 1;
      addPopulationReligiousPressure(city);
      return `A tribal village joins ${city.name}: +1 Population.`;
    }]);
    options.push([35, () => spawnUnit(state, civ.id, 'builder', tile.q, tile.r)
      ? 'A tribal village sends you a Builder.' : grantGold(40)]);
    if (canGetTrader) options.push([25, () => spawnUnit(state, civ.id, 'trader', tile.q, tile.r)
      ? 'A tribal village sends you a Trader.' : grantGold(40)]);
    text = pickWeighted(options);
  }
  state.rngState = rng.state;
  if (UNIT_BY_ID[unit.type]?.class === 'scout') {
    addUnitExperience(unit, hasActivePolicy(civ, 'survey') ? 10 : 5, state.gameSpeed);
  }
  if (civ.isHuman && text) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id, text, type: 'good', q: tile.q, r: tile.r,
    });
  }
}

export function clearBarbarianCamp(state: GameState, unit: Unit, tile: Tile): void {
  if (!tile.barbCamp) return;
  tile.barbCamp = false;
  progressBarbarianCampQuests(state, unit.owner, tile.q, tile.r);
  const civ = getCiv(state, unit.owner);
  if (!civ) return;
  const campGold = civ.isCityState ? 50 : (DIFFICULTY_BY_ID[state.difficulty]?.barbarianCampGold ?? 50);
  const juliusCampGold = civ.leaderVariantId === 'juliusCaesar'
    ? Math.round((hasTech(civ, 'steel') ? 500 : 100) * gameSpeedCostMultiplier(state.gameSpeed))
    : 0;
  civ.gold += campGold + juliusCampGold;
  let initiationFaith = 0;
  if (civ.pantheon === 'initiationRites') {
    initiationFaith = Math.round(50 * gameSpeedCostMultiplier(state.gameSpeed));
    civ.faith += initiationFaith;
    unit.hp = Math.min(100, unit.hp + 100);
  }
  civ.flags['clearedBarbCamp'] = (civ.flags['clearedBarbCamp'] ?? 0) + 1;
  if (civ.civ === 'sumeria') {
    // Epic Quest grants a separate goody-hut reward in addition to the camp reward.
    tile.goodyHut = true;
    collectGoodyHut(state, unit, tile);
  }
  if (state.cities.some((city) => city.owner === civ.id && hexDistance(city.q, city.r, tile.q, tile.r) <= 6)) {
    addEraScore(state, civ, 3, 'Destroyed a threatening barbarian camp');
  }
  triggerBoost(state, civ.id, 'barbCamp');
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `Barbarian camp cleared: +${campGold} Gold${juliusCampGold ? `, +${juliusCampGold} Gold from Veni, Vidi, Vici` : ''}${initiationFaith ? `, +${initiationFaith} Faith, and healed to full` : ''}.`, type: 'good', q: tile.q, r: tile.r,
    });
  }
}

function grantNaturalWonderMovementAbilities(state: GameState, unit: Unit, tile: Tile): void {
  if (UNIT_BY_ID[unit.type]?.class === 'missionary' && tileNeighbors(state, tile).some((neighbor) => neighbor.naturalWonder === 'everest')) {
    unit.altitudeTraining = true;
  }
  const unitDef = UNIT_BY_ID[unit.type];
  if (unitDef?.domain === 'land' && !['support', 'settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'greatPerson'].includes(unitDef.class) && unit.type !== 'warriorMonk' &&
      tileNeighbors(state, tile).some((neighbor) => neighbor.naturalWonder === 'matterhorn')) {
    unit.matterhornTraining = true;
  }
  if (unit.type === 'apostle' && unit.promotions.includes('pilgrim') && !unit.pilgrimSpreadAwarded &&
      tileNeighbors(state, tile).some((neighbor) => !!neighbor.naturalWonder)) {
    unit.charges = (unit.charges ?? 0) + 3;
    unit.pilgrimSpreadAwarded = true;
  }
}

export function moveUnit(state: GameState, unit: Unit, tq: number, tr: number): boolean {
  // Traders are controlled only by choosing a route in a City Center. Once a
  // route is active their path is advanced by processTradeRoutes; an idle
  // Trader must not become a freely movable civilian unit between routes.
  if (unit.type === 'trader' || unit.tradeRouteId !== undefined) return false;
  if (unit.escortedBy !== undefined) {
    const escort = state.units.find((candidate) => candidate.id === unit.escortedBy);
    if (escort && isMovementEscort(state, escort) && escort.owner === unit.owner) return moveUnit(state, escort, tq, tr);
    delete unit.escortedBy;
  }
  clampMovementEscortMovement(state, unit);
  const start = getTile(state, unit.q, unit.r);
  const goal = getTile(state, tq, tr);
  if (!start || !goal) return false;
  if (start.q === tq && start.r === tr) return false;
  const myDef = UNIT_BY_ID[unit.type];
  if (!myDef) return false;
  if (myDef.domain === 'air') return false;
  grantSupplyConvoyMovement(state, unit);
  const dist = tileDistance(start, goal);
  // Out of movement: still allow queueing (or changing) the destination for next turn.
  if (unit.moves <= 0) {
    const queued = findPath(state, unit, tq, tr, {});
    if (!queued || queued.tiles.length === 0) return false;
    unit.destination = { q: tq, r: tr };
    return true;
  }
  const canStack = !unitOccupiesTile(state, unit, goal);
  // Single-step move (possibly stacking with a friendly unit). Costs the real terrain price.
  const stepCost = movementCostForTurnStep(unit, tileMovementCost(state, unit, start, goal));
  if (dist === 1 && canStack && stepCost <= unit.moves + 1e-6 && canEnterTile(state, unit, goal, false)) {
    unit.q = tq;
    unit.r = tr;
    unit.sleeping = false;
    delete unit.alerting;
    claimCreeTraderTile(state, getCiv(state, unit.owner), unit.type, tq, tr);
    grantNaturalWonderMovementAbilities(state, unit, goal);
    unit.hasMovedThisTurn = true;
    unit.moves = embarkConsumesAllMovement(state, unit, start, goal) ? 0 : Math.max(0, unit.moves - stepCost);
    if (isInEnemyZoneOfControl(state, unit, goal)) unit.moves = 0;
    clearUnitFortification(unit);
    if (!unitIsCivilian(unit) && hasActiveDefensiveImprovement(goal)) {
      unit.fortified = 1;
      unit.fortifyTurns = 2;
    }
    unit.movedThisTurn = true;
    if (goal.goodyHut) collectGoodyHut(state, unit, goal);
    if (goal.barbCamp && !unitIsCivilian(unit)) clearBarbarianCamp(state, unit, goal);
    syncMovementEscort(state, unit);
    return true;
  }
  const full = findPath(state, unit, tq, tr, {});
  if (!full || full.tiles.length === 0) {
    unit.destination = undefined;
    return false;
  }
  const moved = moveAlongPath(state, unit, full.tiles);
  if (!moved) {
    unit.destination = undefined;
    return false;
  }
  if (unit.q === tq && unit.r === tr) unit.destination = undefined;
  else unit.destination = { q: tq, r: tr };
  return true;
}

/** Continues a unit's multi-turn journey at the start of a new turn. */
export function advanceUnitDestination(state: GameState, unit: Unit): void {
  if (unit.automation === 'explore') {
    advanceAutomatedExplore(state, unit);
    return;
  }
  const dest = unit.destination;
  if (!dest) return;
  if (unit.q === dest.q && unit.r === dest.r) {
    unit.destination = undefined;
    return;
  }
  if (unit.moves <= 0) return;
  const path = findPath(state, unit, dest.q, dest.r, {});
  if (!path || path.tiles.length === 0) {
    unit.destination = undefined;
    return;
  }
  const before = `${unit.q},${unit.r}`;
  moveAlongPath(state, unit, path.tiles);
  if (`${unit.q},${unit.r}` === before) {
    unit.destination = undefined;
    return;
  }
  if (unit.q === dest.q && unit.r === dest.r) unit.destination = undefined;
}

export function canAutomateExplore(unit: Unit): boolean {
  return UNIT_BY_ID[unit.type]?.class === 'scout' && unit.hp > 0;
}

/** Starts or cancels the persistent Scout exploration order. */
export function setExploreAutomation(state: GameState, unit: Unit, enabled: boolean): { ok: boolean; reason?: string } {
  if (!canAutomateExplore(unit)) return { ok: false, reason: 'Only a living Recon unit can automate exploration.' };
  if (enabled) {
    unit.automation = 'explore';
    unit.sleeping = false;
    delete unit.alerting;
    delete unit.destination;
    clearUnitFortification(unit);
    advanceAutomatedExplore(state, unit);
  } else {
    delete unit.automation;
  }
  return { ok: true };
}

function advanceAutomatedExplore(state: GameState, unit: Unit): void {
  if (unit.automation !== 'explore' || unit.moves <= 0) return;
  const civ = getCiv(state, unit.owner);
  const origin = getTile(state, unit.q, unit.r);
  if (!civ || !origin || !canAutomateExplore(unit)) {
    delete unit.automation;
    return;
  }
  const sight = UNIT_BY_ID[unit.type]?.sight ?? 2;
  const candidates = state.tiles.filter((tile) => !civ.explored[tileKey(tile.q, tile.r)] &&
    tile.terrain !== 'ocean' && tile.terrain !== 'mountain' && tileDistance(origin, tile) <= 20)
    .map((tile) => ({
      tile,
      value: hexSpiral(tile.q, tile.r, sight).reduce((count, nearby) =>
        count + (!!getTile(state, nearby.q, nearby.r) && !civ.explored[tileKey(nearby.q, nearby.r)] ? 1 : 0), 0),
      distance: tileDistance(origin, tile),
    }))
    .sort((a, b) => (b.value - a.distance * 0.35) - (a.value - b.distance * 0.35) ||
      a.distance - b.distance || a.tile.q - b.tile.q || a.tile.r - b.tile.r);
  for (const candidate of candidates.slice(0, 32)) {
    const path = findPath(state, unit, candidate.tile.q, candidate.tile.r);
    if (path?.tiles.length && moveAlongPath(state, unit, path.tiles)) return;
  }
  delete unit.automation;
  unit.destination = undefined;
}

export function moveAlongPath(state: GameState, unit: Unit, path: Tile[]): boolean {
  if (unit.escortedBy !== undefined) {
    const escort = state.units.find((candidate) => candidate.id === unit.escortedBy);
    if (escort && isMovementEscort(state, escort) && escort.owner === unit.owner) return moveAlongPath(state, escort, path);
    delete unit.escortedBy;
  }
  clampMovementEscortMovement(state, unit);
  if (path.length > 0) grantSupplyConvoyMovement(state, unit);
  let moved = false;
  let foundGoodyHut = false;
  for (const next of path) {
    if (unit.moves <= 0) break;
    if (next.q === unit.q && next.r === unit.r) continue;
    const cur = getTile(state, unit.q, unit.r);
    if (!cur) break;
    const occupants = unitsAt(state, next.q, next.r).filter((u) => u.id !== unit.id);
    const hostile = occupants.some((other) => !canShareMilitaryReligiousTile(unit, other) &&
      other.owner !== unit.owner && isAtWar(state, unit.owner, other.owner));
    if (hostile || unitOccupiesTile(state, unit, next)) break;
    // Revalidate the edge at execution time. Paths may have been created
    // before borders, occupants, or portal access changed, and must never
    // turn into a free jump over the intervening tile.
    if (hexDistance(cur.q, cur.r, next.q, next.r) !== 1 && !usesMountainPortal(state, cur, next)) break;
    const myDef = UNIT_BY_ID[unit.type];
    if (!myDef || !canEnterTile(state, unit, next, true)) break;
    const step = movementCostForTurnStep(unit, tileMovementCost(state, unit, cur, next));
    if (step >= 999 || step > unit.moves + 1e-6) break;
    unit.q = next.q;
    unit.r = next.r;
    unit.sleeping = false;
    delete unit.alerting;
    claimCreeTraderTile(state, getCiv(state, unit.owner), unit.type, next.q, next.r);
    grantNaturalWonderMovementAbilities(state, unit, next);
    unit.hasMovedThisTurn = true;
    unit.moves = embarkConsumesAllMovement(state, unit, cur, next) ? 0 : Math.max(0, unit.moves - step);
    if (isInEnemyZoneOfControl(state, unit, next)) unit.moves = 0;
    clearUnitFortification(unit);
    if (!unitIsCivilian(unit) && hasActiveDefensiveImprovement(next)) {
      unit.fortified = 1;
      unit.fortifyTurns = 2;
    }
    unit.movedThisTurn = true;
    moved = true;
    if (next.goodyHut) {
      foundGoodyHut = foundGoodyHut || unit.automation === 'explore';
      collectGoodyHut(state, unit, next);
    }
    if (unit.automation === 'explore') {
      computeVisibility(state, unit.owner);
      const civ = getCiv(state, unit.owner);
      const sight = UNIT_BY_ID[unit.type]?.sight ?? 2;
      const spottedEnemy = !!civ && state.units.some((other) => other.owner !== unit.owner &&
        (other.owner < 0 || !!civ.diplomacy[other.owner]?.war) &&
        hexDistance(unit.q, unit.r, other.q, other.r) <= sight && civ.visible[tileKey(other.q, other.r)]);
      if (foundGoodyHut || spottedEnemy) {
        delete unit.automation;
        delete unit.destination;
        unit.moves = 0;
        break;
      }
    }
    if (next.barbCamp && !unitIsCivilian(unit)) clearBarbarianCamp(state, unit, next);
    syncMovementEscort(state, unit);
    if (unit.moves <= 0) break;
  }
  // AI turn processing performs one complete state-based boost scan after
  // all of that civilization's units have acted. Scanning every civilization
  // after each AI unit's movement made late-game turns quadratic in units.
  // Keep immediate feedback for human-controlled movement.
  if (moved && getCiv(state, unit.owner)?.isHuman) scanBoosts(state, unit.owner);
  return moved;
}

export function movementTiles(state: GameState, unit: Unit): Set<string> {
  return new Set(reachableTiles(state, unit).keys());
}

function paradropOriginIsFriendly(state: GameState, unit: Unit, tile: Tile): boolean {
  return isFriendlyTerritory(state, tile.owner, unit.owner);
}

export function canParadropTo(state: GameState, unit: Unit, target: Tile): boolean {
  const def = UNIT_BY_ID[unit.type];
  if (!def?.paradropRange || unit.moves <= 0 || unit.hasMovedThisTurn || unit.movedThisTurn || unit.hasAttacked) return false;
  const origin = getTile(state, unit.q, unit.r);
  const civ = getCiv(state, unit.owner);
  if (!origin || !civ || !paradropOriginIsFriendly(state, unit, origin) || isWater(target) || isImpassable(target)) return false;
  if (!civ.explored[`${target.q},${target.r}`] || (target.q === origin.q && target.r === origin.r)) return false;
  const extendedOrigin = origin.improvement === 'airstrip' || origin.district?.type === 'aerodrome';
  const range = extendedOrigin ? (def.paradropExtendedRange ?? def.paradropRange) : def.paradropRange;
  if (tileDistance(origin, target) > range) return false;
  return canEnterTile(state, unit, target);
}

export function paradropTargets(state: GameState, unit: Unit): Tile[] {
  if (unit.type !== 'specOps') return [];
  const ordinaryMovement = movementTiles(state, unit);
  return state.tiles.filter((tile) => !ordinaryMovement.has(`${tile.q},${tile.r}`) && canParadropTo(state, unit, tile));
}

export function paradropUnit(state: GameState, unit: Unit, target: Tile): boolean {
  if (!canParadropTo(state, unit, target)) return false;
  unit.q = target.q;
  unit.r = target.r;
  unit.moves = 0;
  unit.hasMovedThisTurn = true;
  unit.movedThisTurn = true;
  clearUnitFortification(unit);
  delete unit.destination;
  delete unit.automation;
  scanBoosts(state, unit.owner);
  return true;
}

export function rebaseAircraftUnit(state: GameState, unit: Unit, target: Tile): boolean {
  return rebaseAircraft(state, unit, target);
}

export function aircraftRebaseTiles(state: GameState, unit: Unit): Tile[] {
  return aircraftRebaseTargets(state, unit);
}

export function patrolAircraftUnit(state: GameState, unit: Unit, target: Tile): boolean {
  return patrolAircraft(state, unit, target);
}

export function aircraftPatrolTiles(state: GameState, unit: Unit): Tile[] {
  return aircraftPatrolTargets(state, unit);
}

// The game-data improvement table has no feature allowance for most unique
// improvements. List those explicitly so uniqueTo cannot accidentally bypass
// the shared feature/resource restrictions in improvementValidForTile.
const IMPROVEMENT_VALID_FEATURES: Record<string, string[]> = {
  alcazar: [],
  batey: [],
  cahokiaMound: ['floodplains'],
  chemamull: ['volcanicSoil'],
  chateau: ['floodplains'],
  colossalHead: ['volcanicSoil'],
  feitoria: [],
  golfCourse: [],
  greatWall: ['volcanicSoil'],
  hacienda: [],
  iceHockeyRink: [],
  kampung: [],
  kurgan: [],
  mahavihara: [],
  mekewap: [],
  mission: [],
  moai: ['volcanicSoil'],
  monastery: [],
  nubianPyramid: ['floodplains'],
  openAirMuseum: [],
  outbackStation: [],
  pa: [],
  pairidaeza: [],
  polder: [],
  qhapaqNan: [], mountainTunnel: [],
  rockHewnChurch: ['volcanicSoil'],
  sphinx: ['floodplains'],
  stepwell: [],
  terraceFarm: ['volcanicSoil'],
  tradingDome: [],
  ziggurat: ['floodplains'],
};

export function improvementValidForTile(state: GameState, civ: Civ, tile: Tile, imp: ImprovementDef, opts: { ignoreTech?: boolean } = {}): boolean {
  if (!rulesetIncludes(state, imp.requiresRuleset)) return false;
  if (tile.coastalFlooded) return false;
  if ((tile.droughtTurns ?? 0) > 0 && DROUGHT_BLOCKED_IMPROVEMENTS.has(imp.id)) return false;
  const feitoriaTerritoryOwner = imp.id === 'feitoria' && tile.owner !== undefined ? getCiv(state, tile.owner) : undefined;
  const hasFeitoriaOpenBorders = !!feitoriaTerritoryOwner && feitoriaTerritoryOwner.id !== civ.id &&
    !isAtWar(state, civ.id, feitoriaTerritoryOwner.id) &&
    (feitoriaTerritoryOwner.isCityState || !!civ.diplomacy[feitoriaTerritoryOwner.id]?.openBorders);
  const neutralPaTile = imp.id === 'pa' && tile.owner === undefined;
  const neutralIncanPortal = imp.id === 'qhapaqNan' && civ.civ === 'inca' && tile.owner === undefined;
  const neutralMountainTunnel = imp.id === 'mountainTunnel' && tile.owner === undefined;
  if (tile.owner !== civ.id && !neutralPaTile && !neutralIncanPortal && !neutralMountainTunnel &&
      !(['fort', 'airstrip'].includes(imp.id) && tile.owner === undefined) && !hasFeitoriaOpenBorders) return false;
  if (tile.district || tile.wonder || tile.naturalWonder || tile.nationalParkId !== undefined) return false;
  if ((tile.terrain === 'mountain' && !['skiResort', 'qhapaqNan', 'mountainTunnel'].includes(imp.id)) ||
      (tile.terrain === 'ocean' && imp.id !== 'seastead')) return false;
  if (tile.improvement === imp.id) return false;
  if (tile.improvement && IMPROVEMENT_BY_ID[tile.improvement]?.removable === false) return false;
  if (imp.id === 'fort' && (isWater(tile) || tile.terrain === 'mountain')) return false;
  if (imp.id === 'airstrip' && (isWater(tile) || tile.terrain === 'mountain' || tile.hills)) return false;
  if (imp.id === 'fishery') {
    const city = tile.cityId === undefined ? undefined : getCity(state, tile.cityId);
    if (!city || city.owner !== civ.id || !hasGovernorPromotion(state, city.id, 'liang', 'aquaculture') ||
        !['coast', 'lake'].includes(tile.terrain) || tile.resource || state.cities.some((entry) => entry.q === tile.q && entry.r === tile.r)) return false;
  }
  if (imp.id === 'cityPark') {
    const city = tile.cityId === undefined ? undefined : getCity(state, tile.cityId);
    if (!city || city.owner !== civ.id || !hasGovernorPromotion(state, city.id, 'liang', 'parksAndRecreation') ||
        tile.resource || tile.feature || state.cities.some((entry) => entry.q === tile.q && entry.r === tile.r) ||
        tileNeighbors(state, tile).some((neighbor) => neighbor.improvement === 'cityPark')) return false;
  }
  if (imp.id === 'iceHockeyRink') {
    const city = tile.cityId === undefined ? undefined : getCity(state, tile.cityId);
    if (!city || city.owner !== civ.id || state.tiles.some((ownedTile) =>
      ownedTile.cityId === city.id && ownedTile.owner === civ.id && ownedTile.improvement === 'iceHockeyRink')) return false;
  }
  if (imp.id === 'outbackStation' && tile.hills && tile.terrain !== 'desert') return false;
  if (imp.id === 'mekewap' && (isWater(tile) || !!tile.feature ||
      !tileNeighbors(state, tile).some((neighbor) => ['bonus', 'luxury'].includes(RESOURCE_BY_ID[neighbor.resource ?? '']?.kind ?? '')) ||
      tileNeighbors(state, tile).some((neighbor) => neighbor.improvement === 'mekewap'))) return false;
  if (imp.id === 'kampung' && (!['coast', 'lake'].includes(tile.terrain) ||
      !tileNeighbors(state, tile).some((neighbor) => {
        if (!neighbor.resource || !isWater(neighbor)) return false;
        const resource = RESOURCE_BY_ID[neighbor.resource];
        const revealTech = resource && resourceRevealTech(state, resource);
        return !!resource && (!revealTech || hasTech(civ, revealTech));
      }))) return false;
  if (imp.id === 'polder' && (!['coast', 'lake'].includes(tile.terrain) ||
      tileNeighbors(state, tile).filter((neighbor) => !isWater(neighbor) && !isImpassable(neighbor)).length < 3)) return false;
  if (imp.id === 'golfCourse' && (tile.terrain === 'desert' || state.tiles.some((owned) => owned.cityId === tile.cityId && owned.improvement === 'golfCourse'))) return false;
  if (imp.id === 'openAirMuseum' && state.tiles.some((owned) => owned.cityId === tile.cityId && owned.improvement === 'openAirMuseum')) return false;
  if (imp.id === 'chemamull' && tileAppeal(state, tile) < 4) return false;
  if (imp.id === 'rockHewnChurch' && ((!tile.hills && tile.feature !== 'volcanicSoil') ||
      tileNeighbors(state, tile).some((neighbor) => neighbor.improvement === 'rockHewnChurch'))) return false;
  if (imp.id === 'pa' && (!tile.hills || !!tile.feature)) return false;
  const hasEligibleFeitoriaResource = imp.id === 'feitoria' && tileNeighbors(state, tile).some((neighbor) => {
    if (!neighbor.resource || !['bonus', 'luxury'].includes(RESOURCE_BY_ID[neighbor.resource]?.kind ?? '') ||
        neighbor.owner === undefined || neighbor.owner === civ.id || isAtWar(state, civ.id, neighbor.owner)) return false;
    const resourceOwner = getCiv(state, neighbor.owner);
    return !!resourceOwner && (resourceOwner.isCityState || !!civ.diplomacy[resourceOwner.id]?.openBorders);
  });
  if (imp.id === 'feitoria' && (tile.owner === civ.id || !hasFeitoriaOpenBorders || !['coast', 'lake'].includes(tile.terrain) ||
      !tileNeighbors(state, tile).some((neighbor) => !isWater(neighbor)) ||
      tileNeighbors(state, tile).some((neighbor) => neighbor.improvement === 'feitoria') ||
      !hasEligibleFeitoriaResource)) return false;
  if (imp.id === 'nubianPyramid' && (tile.terrain !== 'desert' ||
      (tile.feature !== undefined && tile.feature !== 'floodplains') || tile.resource !== undefined)) return false;
  // Golf Courses can use Woods or Rainforest only after Mercantilism; no
  // other feature (including Marsh) is a valid Golf Course location.
  if (imp.id === 'golfCourse' && tile.feature !== undefined &&
      (!['forest', 'rainforest'].includes(tile.feature) || !hasCivic(civ, 'mercantilism'))) return false;
  // Feature allowlists apply to all unique improvements, including an empty
  // list when the Civ VI data does not permit any feature on that improvement.
  const validFeatures = IMPROVEMENT_VALID_FEATURES[imp.id];
  if (validFeatures && tile.feature !== undefined && !validFeatures.includes(tile.feature) &&
      !(imp.id === 'golfCourse' && ['forest', 'rainforest'].includes(tile.feature) && hasCivic(civ, 'mercantilism'))) return false;
  // Unique improvements have no valid resource entries in the game's
  // improvement data; do not let their uniqueTo flag bypass resource rules.
  if (imp.uniqueTo && tile.resource) {
    const resource = RESOURCE_BY_ID[tile.resource];
    if (!resource || resourceImprovementForTile(resource, tile) !== imp.id) return false;
  }
  if (tile.improvement === 'skiResort') return false;
  if (imp.uniqueTo && imp.uniqueTo !== civ.civ) return false;
  if (imp.id === 'batey' && (!state.civs.some((cityState) => cityState.isCityState && cityState.civ === 'caguana' && hasSuzerainBonus(state, civ.id, cityState.id))
    || tile.hills || tile.feature || tileNeighbors(state, tile).some((neighbor) => neighbor.improvement === 'batey'))) return false;
  if (imp.id === 'sphinx' && gameHasExpansion(state, 'gatheringStorm') &&
      ['snow', 'tundra'].includes(tile.terrain)) return false;
  if (imp.id === 'sphinx' && tileNeighbors(state, tile).some((neighbor) => neighbor.improvement === 'sphinx')) return false;
  if (imp.id === 'chateau' && (!tileNeighbors(state, tile).some((neighbor) => !!neighbor.resource &&
    ['bonus', 'luxury'].includes(RESOURCE_BY_ID[neighbor.resource]?.kind ?? '')) ||
    tileNeighbors(state, tile).some((neighbor) => neighbor.improvement === 'chateau'))) return false;
  if (imp.id === 'stepwell' && (tile.hills || tileNeighbors(state, tile).some((neighbor) => neighbor.improvement === 'stepwell'))) return false;
  if (imp.id === 'kurgan' && (tile.hills || tileNeighbors(state, tile).some((neighbor) => neighbor.improvement === 'kurgan'))) return false;
  if (imp.id === 'pairidaeza' && (tile.terrain === 'tundra' || tile.terrain === 'snow' ||
    tileNeighbors(state, tile).some((neighbor) => neighbor.improvement === 'pairidaeza'))) return false;
  if (imp.id === 'greatWall' && !tileNeighbors(state, tile).some((neighbor) =>
    neighbor.owner !== civ.id || neighbor.improvement === 'greatWall')) return false;
  if (imp.id === 'cahokiaMound' && (!state.civs.some((cityState) => cityState.isCityState && cityState.civ === 'cahokia' && hasSuzerainBonus(state, civ.id, cityState.id))
    || tile.hills || (tile.feature && tile.feature !== 'floodplains')
    || tileNeighbors(state, tile).some((neighbor) => neighbor.improvement === 'cahokiaMound'))) return false;
  if (imp.id === 'monastery' && (!state.civs.some((cityState) => cityState.isCityState && cityState.civ === 'armagh' && hasSuzerainBonus(state, civ.id, cityState.id))
    || tileNeighbors(state, tile).some((neighbor) => neighbor.improvement === 'monastery'))) return false;
  if (imp.id === 'colossalHead' && !state.civs.some((cityState) => cityState.isCityState && cityState.civ === 'laVenta' && hasSuzerainBonus(state, civ.id, cityState.id))) return false;
  if (imp.id === 'nazcaLine' && (!state.civs.some((cityState) => cityState.isCityState && cityState.civ === 'nazca' && hasSuzerainBonus(state, civ.id, cityState.id))
    || tile.terrain !== 'desert' || tile.hills)) return false;
  if (imp.id === 'tradingDome' && (!state.civs.some((cityState) => cityState.isCityState && cityState.civ === 'samarkand' && hasSuzerainBonus(state, civ.id, cityState.id))
    || tileNeighbors(state, tile).some((neighbor) => neighbor.improvement === 'tradingDome'))) return false;
  if (imp.id === 'seastead' && (tile.feature === 'reef' || tileNeighbors(state, tile).some((neighbor) => neighbor.improvement === 'seastead'))) return false;
  if (imp.id === 'skiResort' && tileNeighbors(state, tile).some((neighbor) => neighbor.improvement === 'skiResort')) return false;
  if (imp.id === 'alcazar' && (!state.civs.some((cityState) => cityState.isCityState && cityState.civ === 'granada' && hasSuzerainBonus(state, civ.id, cityState.id))
    || tileNeighbors(state, tile).some((neighbor) => neighbor.improvement === 'alcazar'))) return false;
  if (imp.id === 'mahavihara' && (!state.civs.some((cityState) => cityState.isCityState && cityState.civ === 'nalanda' && hasSuzerainBonus(state, civ.id, cityState.id))
    || tile.hills || tileNeighbors(state, tile).some((neighbor) => neighbor.improvement === 'mahavihara'))) return false;
  if (imp.id === 'moai' && (!state.civs.some((cityState) => cityState.isCityState && cityState.civ === 'rapaNui' && hasSuzerainBonus(state, civ.id, cityState.id))
    || (!['grassland', 'plains'].includes(tile.terrain) &&
      !(gameHasExpansion(state, 'gatheringStorm') && tile.feature === 'volcanicSoil'))
    || tileNeighbors(state, tile).some((neighbor) => neighbor.feature === 'forest' || neighbor.feature === 'rainforest'))) return false;
  const gsVolcanicSoil = gameHasExpansion(state, 'gatheringStorm') && tile.feature === 'volcanicSoil';
  if (imp.id === 'seasideResort' && ((tile.hills && !gsVolcanicSoil) || (tile.feature && !gsVolcanicSoil) || tile.resource ||
    !tileNeighbors(state, tile).some((neighbor) => neighbor.terrain === 'coast') || tileAppeal(state, tile) < 4)) return false;
  if (imp.id === 'farm') {
    const resourceAllowsFarm = !!tile.resource && resourceImprovementForTile(RESOURCE_BY_ID[tile.resource]!, tile) === 'farm';
    const canadaTundraFarm = civ.civ === 'canada' && tile.terrain === 'tundra' &&
      (!tile.hills || hasCivic(civ, 'civilEngineering'));
    const flatEligible = !tile.hills && (tile.terrain === 'grassland' || tile.terrain === 'plains' || tile.feature === 'floodplains' ||
      civ.civ === 'canada' && tile.terrain === 'tundra');
    const hillEligible = tile.hills && ['grassland', 'plains'].includes(tile.terrain) && hasCivic(civ, 'civilEngineering');
    if (!resourceAllowsFarm && !flatEligible && !hillEligible && !canadaTundraFarm) return false;
  }
  if (!opts.ignoreTech) {
    const requiredTech = improvementRequiredTech(state, imp);
    const requiredCivic = improvementRequiredCivic(state, imp);
    if (requiredTech && !hasTech(civ, requiredTech)) return false;
    if (requiredCivic && !civ.civics.includes(requiredCivic)) return false;
  }
  if (imp.terrain && !imp.terrain.includes(tile.terrain) &&
      !(imp.id === 'farm' && civ.civ === 'canada' && tile.terrain === 'tundra') &&
      !(imp.id === 'seasideResort' && gsVolcanicSoil) && !(imp.id === 'terraceFarm' && gsVolcanicSoil) &&
      !(imp.id === 'moai' && gsVolcanicSoil)) return false;
  // Outback Stations may use Hills only in Desert; the terrain list alone
  // would also incorrectly admit Grassland and Plains Hills.
  if (imp.id === 'outbackStation' && tile.hills && tile.terrain !== 'desert') return false;
  if (imp.feature && tile.feature !== imp.feature) return false;
  if (imp.flat && tile.hills) return false;
  if (imp.resource && tile.resource !== imp.resource) return false;
  if (['pasture', 'camp', 'plantation', 'fishingBoats'].includes(imp.id) && !tile.resource) return false;
  if (tile.resource && !imp.resource && !imp.uniqueTo && imp.id !== 'mahavihara') {
    const res = RESOURCE_BY_ID[tile.resource];
    if (!res || resourceImprovementForTile(res, tile) !== imp.id) return false;
  }
  const resourceAllowsImprovement = !!tile.resource && !!RESOURCE_BY_ID[tile.resource] &&
    resourceImprovementForTile(RESOURCE_BY_ID[tile.resource]!, tile) === imp.id;
  if (tile.feature === 'forest' && !['mine', 'lumberMill', 'camp', 'plantation'].includes(imp.id) &&
      !resourceAllowsImprovement && !imp.uniqueTo && imp.id !== 'mahavihara') return false;
  const mercantilistLumberMill = imp.id === 'lumberMill' && gameHasExpansion(state, 'gatheringStorm');
  if (tile.feature === 'rainforest' && !['mine', 'plantation'].includes(imp.id) && !mercantilistLumberMill &&
      !resourceAllowsImprovement && !imp.uniqueTo && imp.id !== 'mahavihara') return false;
  if (tile.feature === 'marsh' && !resourceAllowsImprovement && !imp.uniqueTo && imp.id !== 'mahavihara') return false;
  const volcanicSoilHillException = gsVolcanicSoil &&
    (imp.id === 'terraceFarm' || imp.id === 'rockHewnChurch');
  // Mines may replace a mineral resource on flat land; that exception must
  // not let every Hills-only improvement use an unrelated resource tile.
  if (imp.hills && !tile.hills && !volcanicSoilHillException && !(imp.id === 'mine' && tile.resource)) return false;
  if (imp.id === 'mine' && !tile.hills && !tile.resource) return false;
  if (imp.id === 'quarry' && (!tile.resource || resourceImprovementForTile(RESOURCE_BY_ID[tile.resource]!, tile) !== 'quarry')) return false;
  if (imp.id === 'fishingBoats' && (!isWater(tile) || !tile.resource || resourceImprovementForTile(RESOURCE_BY_ID[tile.resource]!, tile) !== imp.id)) return false;
  if (imp.id === 'oilWell' && (!tile.resource || resourceImprovementForTile(RESOURCE_BY_ID[tile.resource]!, tile) !== 'oilWell')) return false;
  if (imp.id === 'offshorePlatform' && (!tile.resource || resourceImprovementForTile(RESOURCE_BY_ID[tile.resource]!, tile) !== 'offshorePlatform')) return false;
  if (imp.id === 'lumberMill' && tile.feature !== 'forest' && !(mercantilistLumberMill && tile.feature === 'rainforest')) return false;
  return true;
}

export function validImprovementsForTile(state: GameState, unit: Unit, tile: Tile, opts: { ignoreTech?: boolean } = {}): ImprovementDef[] {
  const civ = getCiv(state, unit.owner);
  if (!civ) return [];
  const legionFort = unit.type === 'legion' && civ.civ === 'rome';
  const specialBuilderImprovement = unit.type === 'toa' && civ.civ === 'maori' ? 'pa'
    : unit.type === 'nau' && civ.civ === 'portugal' ? 'feitoria' : undefined;
  if (unit.type !== 'builder' && unit.type !== 'militaryEngineer' && !legionFort && !specialBuilderImprovement) return [];
  if (unit.moves <= 0 || (unit.charges ?? 0) <= 0) return [];
  const onTile = tile.q === unit.q && tile.r === unit.r;
  const builderTile = getTile(state, unit.q, unit.r);
  const canBuildFromAdjacent = tile.terrain === 'mountain' && !!builderTile && tileDistance(tile, builderTile) === 1;
  if (!onTile && !canBuildFromAdjacent) return [];
  const engineerImprovements = ['fort', 'airstrip', 'mountainTunnel'];
  return IMPROVEMENTS.filter((imp) => (onTile || (unit.type === 'builder' && ['skiResort', 'qhapaqNan'].includes(imp.id)) ||
      (unit.type === 'militaryEngineer' && imp.id === 'mountainTunnel' && canBuildFromAdjacent)) &&
    (legionFort ? imp.id === 'fort' : specialBuilderImprovement ? imp.id === specialBuilderImprovement :
      unit.type === 'builder' ? !engineerImprovements.includes(imp.id) : engineerImprovements.includes(imp.id)) &&
    improvementValidForTile(state, civ, tile, imp, { ...opts, ignoreTech: opts.ignoreTech || legionFort }));
}

export function canRepairPillagedTile(state: GameState, unit: Unit): boolean {
  const canRepair = UNIT_BY_ID[unit.type]?.class === 'builder' ||
    ['legion', 'militaryEngineer', 'nau', 'toa'].includes(unit.type);
  if (!canRepair || unit.moves <= 0) return false;
  const tile = getTile(state, unit.q, unit.r);
  if (!tile || tile.coastalFlooded || ((tile.droughtTurns ?? 0) > 0 && !tile.roadPillaged &&
      !!tile.improvement && tile.improvementPillaged) ||
      !(tile.improvement && tile.improvementPillaged) && !tile.roadPillaged) return false;
  const tileOwner = tile.owner === undefined ? undefined : getCiv(state, tile.owner);
  return tile.owner === unit.owner || (!!tileOwner?.isCityState && getSuzerain(state, tileOwner.id) === unit.owner);
}

export function repairPillagedImprovement(state: GameState, unit: Unit): { ok: boolean; reason?: string } {
  const canRepair = UNIT_BY_ID[unit.type]?.class === 'builder' ||
    ['legion', 'militaryEngineer', 'nau', 'toa'].includes(unit.type);
  if (!canRepair) return { ok: false, reason: 'This unit cannot repair tile improvements.' };
  if (unit.moves <= 0) return { ok: false, reason: 'This unit has no movement remaining.' };
  const tile = getTile(state, unit.q, unit.r);
  if (!tile || !(tile.improvement && tile.improvementPillaged) && !tile.roadPillaged) {
    return { ok: false, reason: 'There is no pillaged improvement or road here.' };
  }
  if (tile.coastalFlooded) return { ok: false, reason: 'This tile is still flooded; build its city’s Flood Barrier first.' };
  if ((tile.droughtTurns ?? 0) > 0 && !tile.roadPillaged && tile.improvement && tile.improvementPillaged) {
    return { ok: false, reason: 'This tile is still affected by drought.' };
  }
  if (!canRepairPillagedTile(state, unit)) return { ok: false, reason: 'You can only repair an improvement in your territory or a Suzerain City-State.' };
  const repairedRoad = !!tile.roadPillaged;
  if (repairedRoad) tile.roadPillaged = false;
  else tile.improvementPillaged = false;
  unit.moves = 0;
  const civ = getCiv(state, unit.owner);
  if (civ?.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: repairedRoad ? 'Road repaired.' : `${IMPROVEMENT_BY_ID[tile.improvement!]?.name ?? tile.improvement} repaired.`,
      type: 'good', q: tile.q, r: tile.r,
    });
  }
  return { ok: true };
}

/** Returns allied civilizations sharing Gilgamesh's pillage reward with this nearby raiding unit. */
function enkiduPillageRecipients(state: GameState, source: Unit, enemyOwner: number): Civ[] {
  const owner = getCiv(state, source.owner);
  const enemy = getCiv(state, enemyOwner);
  if (!owner || owner.isCityState || !enemy || enemy.isCityState || !owner.diplomacy[enemyOwner]?.war) return [];
  return state.civs.flatMap((ally) => {
    if (ally.id === owner.id || !ally.alive || ally.isCityState || ally.civ !== 'sumeria' && owner.civ !== 'sumeria') return [];
    const partnered = gameHasExpansion(state, 'riseAndFall')
      ? hasActiveAlliance(owner.diplomacy[ally.id])
      : !!owner.diplomacy[ally.id]?.friendship;
    if (!partnered || !ally.diplomacy[enemyOwner]?.war) return [];
    const nearestDistance = state.units.reduce((nearest, unit) => {
      // Pillage rewards go to the closest allied unit, regardless of whether
      // it is a combat, civilian, or support unit. Combat XP has its own
      // combat-unit eligibility filter in shareEnkiduCombatExperience.
      if (unit.owner !== ally.id || unit.hp <= 0) return nearest;
      const distance = hexDistance(source.q, source.r, unit.q, unit.r);
      return distance <= 5 ? Math.min(nearest, distance) : nearest;
    }, Infinity);
    return Number.isFinite(nearestDistance) ? [{ ally, nearestDistance }] : [];
  }).sort((a, b) => a.nearestDistance - b.nearestDistance || a.ally.id - b.ally.id)
    .slice(0, 1)
    .map(({ ally }) => ally);
}

function shareEnkiduPillageYields(state: GameState, source: Unit, enemyOwner: number, yields: Partial<Record<'gold' | 'science' | 'culture' | 'faith', number>>): void {
  for (const ally of enkiduPillageRecipients(state, source, enemyOwner)) {
    if (yields.gold) ally.gold += yields.gold;
    if (yields.faith) ally.faith += yields.faith;
    if (yields.science) ally.scienceOverflow += yields.science;
    if (yields.culture) ally.cultureOverflow += yields.culture;
  }
}

function militaryEngineerRouteBlocker(state: GameState, unit: Unit, railroad: boolean): string | null {
  if (unit.type !== 'militaryEngineer') return 'Only Military Engineers can build routes.';
  if (unit.moves <= 0) return 'This unit has no movement remaining.';
  const tile = getTile(state, unit.q, unit.r);
  if (!tile || isWater(tile) || tile.terrain === 'mountain' || tile.feature === 'ice' || tile.naturalWonder) {
    return 'Routes can only be built on passable land tiles outside Natural Wonders.';
  }
  if (tile.roadPillaged) return 'Repair the pillaged route before upgrading it.';
  const civ = getCiv(state, unit.owner);
  if (!civ) return 'No civilization.';
  if (railroad) {
    if (!hasTech(civ, 'steamPower')) return 'Requires Steam Power.';
    if (tile.roadTier === 'railroad') return 'This tile already has a Railroad.';
    const hasRailResources = gameHasExpansion(state, 'gatheringStorm')
      ? (civ.strategicStockpile.iron ?? 0) >= 1 && (civ.strategicStockpile.coal ?? 0) >= 1
      : strategicResourceAccessCount(state, civ, 'iron') >= 1 && strategicResourceAccessCount(state, civ, 'coal') >= 1;
    if (!hasRailResources) return 'Requires access to Iron and Coal.';
    return null;
  }
  if (!hasTech(civ, 'militaryEngineering')) return 'Requires Military Engineering.';
  if ((unit.charges ?? 0) <= 0) return 'No build charges left.';
  let tier: RoadTier = roadTierForEra(civ.era);
  const territoryCiv = tile.owner === undefined ? undefined : getCiv(state, tile.owner);
  if (territoryCiv?.civ === 'persia') tier = advanceRoadTier(tier);
  if (tile.road && tile.roadTier && roadTierIndex(tile.roadTier) >= roadTierIndex(tier)) return 'This tile already has an equal or better road.';
  return null;
}

export function canBuildMilitaryRoad(state: GameState, unit: Unit): boolean {
  return militaryEngineerRouteBlocker(state, unit, false) === null;
}

export function canBuildRailroad(state: GameState, unit: Unit): boolean {
  return militaryEngineerRouteBlocker(state, unit, true) === null;
}

export function buildMilitaryRoute(state: GameState, unit: Unit, railroad: boolean): { ok: boolean; reason?: string } {
  const reason = militaryEngineerRouteBlocker(state, unit, railroad);
  if (reason) return { ok: false, reason };
  const tile = getTile(state, unit.q, unit.r)!;
  const civ = getCiv(state, unit.owner)!;
  if (railroad) {
    if (gameHasExpansion(state, 'gatheringStorm')) {
      civ.strategicStockpile.iron = (civ.strategicStockpile.iron ?? 0) - 1;
      civ.strategicStockpile.coal = (civ.strategicStockpile.coal ?? 0) - 1;
      recordRailroadCO2(civ);
    }
    tile.roadTier = 'railroad';
    delete tile.roadTierBase;
  } else {
    const tier = roadTierForEra(civ.era);
    const territoryCiv = tile.owner === undefined ? undefined : getCiv(state, tile.owner);
    setRoadBaseTier(tile, tier, territoryCiv?.civ === 'persia');
    unit.charges = Math.max(0, (unit.charges ?? 0) - 1);
  }
  tile.road = true;
  tile.roadOwner = civ.id;
  unit.moves = 0;
  unit.movedThisTurn = true;
  unit.hasMovedThisTurn = true;
  clearUnitFortification(unit);
  return { ok: true };
}

function canCoastalRaidFrom(state: GameState, unit: Unit, target: Tile): boolean {
  const def = UNIT_BY_ID[unit.type];
  const civ = getCiv(state, unit.owner);
  const unitTile = getTile(state, unit.q, unit.r);
  if (!def || !civ || !unitTile || !isWater(unitTile) || isWater(target) || tileDistance(unitTile, target) !== 1) return false;
  return def.class === 'navalRaider' || civ.civ === 'norway' && civ.leader === 'Harald Hardrada' &&
    !civ.leaderVariantId && def.class === 'navalMelee';
}

export function canPillageImprovement(state: GameState, unit: Unit, target = getTile(state, unit.q, unit.r)): boolean {
  const def = UNIT_BY_ID[unit.type];
  const tile = target;
  if (!def || unit.moves <= 0 || !tile || !tile.improvement || tile.improvementPillaged || def.strength === undefined && def.rangedStrength === undefined && def.bombardStrength === undefined) return false;
  if ((tile.q !== unit.q || tile.r !== unit.r) && !canCoastalRaidFrom(state, unit, tile)) return false;
  if (tile.owner === undefined || tile.owner === unit.owner || !isAtWar(state, unit.owner, tile.owner)) return false;
  if (tile.q !== unit.q || tile.r !== unit.r) {
    const defended = state.units.some((other) => other.owner === tile.owner && other.q === tile.q && other.r === tile.r &&
      !['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'greatPerson', 'support'].includes(UNIT_BY_ID[other.type]?.class ?? ''));
    if (defended) return false;
  }
  const improvement = IMPROVEMENT_BY_ID[tile.improvement];
  // Pillaging and its plunder reward are separate: Pā can be pillaged for no
  // reward, while Feitoria/Ski Resort/Qhapaq Ñan explicitly cannot be pillaged.
  return !!improvement && improvement.pillageable !== false && improvement.pillageableByUnits !== false;
}

export function canPillageDistrictBuilding(state: GameState, unit: Unit, target = getTile(state, unit.q, unit.r)): boolean {
  const def = UNIT_BY_ID[unit.type];
  const tile = target;
  if (!def || unit.moves <= 0 || !tile?.district?.complete || tile.district.pillaged || def.strength === undefined && def.rangedStrength === undefined && def.bombardStrength === undefined) return false;
  if ((tile.q !== unit.q || tile.r !== unit.r) && !canCoastalRaidFrom(state, unit, tile)) return false;
  if (tile.owner === undefined || tile.owner === unit.owner || !isAtWar(state, unit.owner, tile.owner)) return false;
  // A district containing one of its owner's military units is garrisoned and
  // cannot be pillaged. Civilian units do not count as district garrisons.
  const garrisoned = state.units.some((other) => {
    if (other.id === unit.id || other.owner !== tile.owner || other.q !== tile.q || other.r !== tile.r) return false;
    const otherDef = UNIT_BY_ID[other.type];
    return !!otherDef && !(['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'greatPerson'] as string[]).includes(otherDef.class);
  });
  if (garrisoned) return false;
  return tile.district.buildings.some((id) => !(tile.district?.pillagedBuildings ?? []).includes(id)) || !tile.district.pillaged;
}

function pillageMovementCost(unit: Unit, coastalRaid = false): number {
  if (coastalRaid && UNIT_BY_ID[unit.type]?.coastalRaidsCostNoMovement) return 0;
  return unit.promotions.includes('depredation') || UNIT_BY_ID[unit.type]?.canPillageWithOneMovement ? 1 : 3;
}

export function canPillage(state: GameState, unit: Unit): boolean {
  return canPillageCurrent(state, unit) || coastalRaidTargets(state, unit).length > 0;
}

export function canPillageCurrent(state: GameState, unit: Unit): boolean {
  return canPillageImprovement(state, unit) || canPillageDistrictBuilding(state, unit) || canPillageRoad(state, unit);
}

/** Adjacent hostile coastal plots a Naval Raider (or Harald's Naval Melee unit) can raid. */
export function coastalRaidTargets(state: GameState, unit: Unit): Tile[] {
  const unitTile = getTile(state, unit.q, unit.r);
  if (!unitTile || !isWater(unitTile) || unit.moves <= 0) return [];
  return tileNeighbors(state, unitTile).filter((tile) =>
    (tile.improvement && canPillageImprovement(state, unit, tile)) || canPillageDistrictBuilding(state, unit, tile) ||
    coastalRaidCivilianTarget(state, unit, tile) ||
    (canCoastalRaidFrom(state, unit, tile) && (tile.goodyHut || tile.barbCamp) &&
      !state.units.some((other) => other.owner !== unit.owner && other.q === tile.q && other.r === tile.r && !unitIsCivilian(other))));
}

function coastalRaidCivilianTarget(state: GameState, unit: Unit, tile: Tile): Unit | undefined {
  const raiderDef = UNIT_BY_ID[unit.type];
  const raiderCiv = getCiv(state, unit.owner);
  // Capturing a civilian by Coastal Raid is Harald Hardrada's Norwegian
  // ability. Traders, religious units, Naturalists and Great People are not
  // capturable even though they otherwise occupy a civilian layer. Military
  // Engineers are Support units, not civilians, so they are not captured.
  if (raiderCiv?.civ !== 'norway' || raiderCiv.leader !== 'Harald Hardrada' || raiderDef?.class !== 'navalMelee') return undefined;
  if (!canCoastalRaidFrom(state, unit, tile) || cityAt(state, tile.q, tile.r)) return undefined;
  const civilian = state.units.find((target) => target.owner !== unit.owner && target.q === tile.q && target.r === tile.r &&
    ['settler', 'builder'].includes(UNIT_BY_ID[target.type]?.class ?? '') &&
    isAtWar(state, unit.owner, target.owner));
  if (!civilian) return undefined;
  const defended = state.units.some((target) => target.owner === civilian.owner && target.q === tile.q && target.r === tile.r &&
    !unitIsCivilian(target));
  return defended ? undefined : civilian;
}

export function canCondemnHeretic(state: GameState, unit: Unit): boolean {
  const def = UNIT_BY_ID[unit.type];
  if (!def || ['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'greatPerson'].includes(def.class) || unit.moves <= 0 ||
      !((def.strength ?? 0) > 0 || (def.rangedStrength ?? 0) > 0 || (def.bombardStrength ?? 0) > 0)) return false;
  return state.units.some((target) => target.id !== unit.id && target.q === unit.q && target.r === unit.r &&
    target.owner !== unit.owner && UNIT_BY_ID[target.type]?.class === 'missionary' &&
    target.religion !== undefined && isAtWar(state, unit.owner, target.owner));
}

/** Condemn an enemy religious unit on the same tile, as in the GS military action. */
export function condemnHeretic(state: GameState, unit: Unit): { ok: boolean; reason?: string } {
  if (!canCondemnHeretic(state, unit)) return { ok: false, reason: 'No enemy religious unit can be condemned here.' };
  const target = state.units.find((candidate) => candidate.id !== unit.id && candidate.q === unit.q && candidate.r === unit.r &&
    candidate.owner !== unit.owner && UNIT_BY_ID[candidate.type]?.class === 'missionary' &&
    candidate.religion !== undefined && isAtWar(state, unit.owner, candidate.owner));
  if (!target) return { ok: false, reason: 'No enemy religious unit can be condemned here.' };
  const religionId = target.religion!;
  removeUnit(state, target);
  applyCondemnHereticPressureLoss(state, religionId, target.q, target.r);
  unit.moves = Math.max(0, unit.moves - pillageMovementCost(unit));
  unit.movedThisTurn = true;
  unit.hasMovedThisTurn = true;
  clearUnitFortification(unit);
  return { ok: true };
}

function canPillageRoad(state: GameState, unit: Unit): boolean {
  const def = UNIT_BY_ID[unit.type];
  const tile = getTile(state, unit.q, unit.r);
  if (!def || unit.moves <= 0 || !tile?.road || tile.roadPillaged ||
      def.strength === undefined && def.rangedStrength === undefined && def.bombardStrength === undefined) return false;
  return tile.owner === undefined || tile.owner === unit.owner || isAtWar(state, unit.owner, tile.owner);
}

function pillageDistrictBuilding(state: GameState, unit: Unit, tile = getTile(state, unit.q, unit.r)!): { ok: boolean; reason?: string } {
  if (!canPillageDistrictBuilding(state, unit, tile)) return { ok: false, reason: 'No pillageable enemy district building here.' };
  const district = tile.district!;
  const target = district.buildings
    .filter((id) => !(district.pillagedBuildings ?? []).includes(id))
    .sort((a, b) => (BUILDING_BY_ID[b]?.cost ?? 0) - (BUILDING_BY_ID[a]?.cost ?? 0))[0];
  if (target) district.pillagedBuildings = [...(district.pillagedBuildings ?? []), target];
  else district.pillaged = true;
  const coastalRaid = tile.q !== unit.q || tile.r !== unit.r;
  unit.moves = Math.max(0, unit.moves - pillageMovementCost(unit, coastalRaid));
  clearUnitFortification(unit);
  unit.movedThisTurn = true;
  const civ = getCiv(state, unit.owner);
  const districtPlunder: Record<string, { yield: 'science' | 'faith' | 'gold' | 'culture' | 'heal'; amount: number }> = {
    campus: { yield: 'science', amount: 25 },
    holySite: { yield: 'faith', amount: 25 },
    commercialHub: { yield: 'gold', amount: 50 },
    harbor: { yield: 'gold', amount: 50 },
    theaterSquare: { yield: 'culture', amount: 25 },
    industrialZone: { yield: 'science', amount: 25 },
    entertainmentComplex: { yield: 'heal', amount: 50 },
    waterPark: { yield: 'heal', amount: 50 },
    aerodrome: { yield: 'gold', amount: 50 },
    neighborhood: { yield: 'gold', amount: 50 },
    aqueduct: { yield: 'gold', amount: 50 },
    canal: { yield: 'gold', amount: 50 },
    governmentPlaza: { yield: 'culture', amount: 25 },
    dam: { yield: 'heal', amount: 50 },
    diplomaticQuarter: { yield: 'culture', amount: 25 },
    preserve: { yield: 'gold', amount: 50 },
    spaceport: { yield: 'science', amount: 25 },
    lavra: { yield: 'faith', amount: 25 },
  };
  const plunder = districtPlunder[DISTRICT_BY_ID[district.type]?.replaces ?? district.type];
  const loot = plunder?.yield;
  const pillageBonus = civ ? (civMods(state, civ).pillageYieldPct ?? 0) : 0;
  const amount = !plunder || loot === 'heal' ? 0
    : Math.round(plunder.amount * gameSpeedCostMultiplier(state.gameSpeed) * (1 + pillageBonus / 100));
  if (civ && loot === 'gold') civ.gold += amount;
  else if (civ && loot === 'faith') civ.faith += amount;
  else if (civ && loot === 'science') civ.scienceOverflow += amount;
  else if (civ && loot === 'culture') civ.cultureOverflow += amount;
  const sharedRewards: Partial<Record<'gold' | 'science' | 'culture' | 'faith', number>> = {};
  if (loot && loot !== 'heal' && amount) sharedRewards[loot] = amount;
  const healed = loot === 'heal' ? Math.min(50, 100 - unit.hp) : 0;
  unit.hp += healed;
  if (coastalRaid && unit.promotions.includes('loot') && civ) {
    const lootGold = Math.round(50 * gameSpeedCostMultiplier(state.gameSpeed) * (1 + pillageBonus / 100));
    civ.gold += lootGold;
    sharedRewards.gold = (sharedRewards.gold ?? 0) + lootGold;
  }
  shareEnkiduPillageYields(state, unit, tile.owner ?? -1, sharedRewards);
  if (civ?.isHuman) state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
    text: `${target ? BUILDING_BY_ID[target]?.name ?? target : `${DISTRICT_BY_ID[district.type]?.name ?? 'District'} district`} ${coastalRaid ? 'coastal raided' : 'pillaged'}.${amount ? ` Loot: +${amount} ${loot}.` : ''}${coastalRaid && unit.promotions.includes('loot') ? ` +${Math.round(50 * gameSpeedCostMultiplier(state.gameSpeed) * (1 + pillageBonus / 100))} Gold from Loot.` : ''}${healed ? ` Healed ${healed} HP.` : ''}`,
    type: 'good', q: tile.q, r: tile.r,
  });
  return { ok: true };
}

/** Pillage an eligible hostile tile improvement and apply its defined reward. */
export function pillageImprovement(state: GameState, unit: Unit, targetQ = unit.q, targetR = unit.r): { ok: boolean; reason?: string } {
  const targetTile = getTile(state, targetQ, targetR);
  const coastalRaid = targetQ !== unit.q || targetR !== unit.r;
  if (!targetTile) return { ok: false, reason: 'Invalid Coastal Raid target.' };
  if (coastalRaid && !canCoastalRaidFrom(state, unit, targetTile)) return { ok: false, reason: 'Coastal Raid requires an adjacent land tile and a Naval Raider.' };
  if (coastalRaid) {
    if (targetTile.goodyHut && canCoastalRaidFrom(state, unit, targetTile)) {
      collectGoodyHut(state, unit, targetTile);
      finishCoastalRaid(state, unit, targetTile, 'Tribal Village');
      return { ok: true };
    }
    if (targetTile.barbCamp && canCoastalRaidFrom(state, unit, targetTile) &&
        !state.units.some((other) => other.owner !== unit.owner && other.q === targetTile.q && other.r === targetTile.r && !unitIsCivilian(other))) {
      clearBarbarianCamp(state, unit, targetTile);
      finishCoastalRaid(state, unit, targetTile, 'Barbarian Outpost');
      return { ok: true };
    }
    const civilian = coastalRaidCivilianTarget(state, unit, targetTile);
    if (civilian) {
      const enemyOwner = civilian.owner;
      civilian.owner = unit.owner;
      civilian.moves = 0;
      civilian.fortified = 0;
      civilian.fortifyTurns = 0;
      const raidingCiv = getCiv(state, unit.owner);
      const pillageBonus = raidingCiv ? (civMods(state, raidingCiv).pillageYieldPct ?? 0) : 0;
      const lootGold = unit.promotions.includes('loot')
        ? Math.round(50 * gameSpeedCostMultiplier(state.gameSpeed) * (1 + pillageBonus / 100))
        : 0;
      if (raidingCiv && lootGold) raidingCiv.gold += lootGold;
      if (lootGold) shareEnkiduPillageYields(state, unit, enemyOwner, { gold: lootGold });
      if (raidingCiv?.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: unit.owner,
        text: `Captured enemy ${UNIT_BY_ID[civilian.type]?.name ?? 'civilian'} by Coastal Raid.${lootGold ? ` +${lootGold} Gold from Loot.` : ''}`, type: 'good', q: targetTile.q, r: targetTile.r,
      });
      finishCoastalRaid(state, unit, targetTile, UNIT_BY_ID[civilian.type]?.name ?? 'civilian', lootGold);
      return { ok: true };
    }
  }
  if (!canPillageImprovement(state, unit, targetTile)) {
    if (canPillageDistrictBuilding(state, unit, targetTile)) return pillageDistrictBuilding(state, unit, targetTile);
    if (!coastalRaid && canPillageRoad(state, unit)) {
      const tile = getTile(state, unit.q, unit.r)!;
      tile.roadPillaged = true;
      unit.moves = Math.max(0, unit.moves - pillageMovementCost(unit));
      clearUnitFortification(unit);
      unit.movedThisTurn = true;
      return { ok: true };
    }
    return { ok: false, reason: coastalRaid ? 'No raidable improvement or district building on this tile.' : 'No pillageable improvement, road, or district building here.' };
  }
  const tile = targetTile;
  const improvement = IMPROVEMENT_BY_ID[tile.improvement!]!;
  const civ = getCiv(state, unit.owner);
  if (!civ) return { ok: false, reason: 'No civilization.' };
  tile.improvementPillaged = true;
  unit.moves = Math.max(0, unit.moves - pillageMovementCost(unit, coastalRaid));
  clearUnitFortification(unit);
  unit.movedThisTurn = true;
  const speed = gameSpeedCostMultiplier(state.gameSpeed);
  const rewards = { ...(improvement.pillageYield ?? {}) };
  if (civ.civ === 'norway' && civ.leader === 'Harald Hardrada' && !civ.leaderVariantId &&
      gameHasExpansion(state, 'gatheringStorm')) {
    // Gathering Storm: Science is 30% of Mine pillage Gold; Culture is 60%
    // of the normal Faith reward from the eligible improvements.
    if (tile.improvement === 'mine') rewards.science = (rewards.science ?? 0) + Math.round((rewards.gold ?? 0) * 0.3);
    if (['quarry', 'pasture', 'plantation', 'camp'].includes(tile.improvement ?? '')) {
      rewards.culture = (rewards.culture ?? 0) + Math.round((rewards.faith ?? 0) * 0.6);
    }
  }
  const pillageMultiplier = 1 + (civMods(state, civ).pillageYieldPct ?? 0) / 100;
  const sharedRewards: Partial<Record<'gold' | 'science' | 'culture' | 'faith', number>> = {};
  for (const key of ['gold', 'science', 'culture', 'faith'] as const) {
    const amount = rewards[key] ?? 0;
    if (!amount) continue;
    const scaled = Math.round(amount * speed * pillageMultiplier);
    sharedRewards[key] = scaled;
    if (key === 'gold' || key === 'faith') civ[key] += scaled;
    else if (key === 'science') civ.scienceOverflow += scaled;
    else civ.cultureOverflow += scaled;
  }
  if (coastalRaid && unit.promotions.includes('loot')) {
    const lootGold = Math.round(50 * speed * pillageMultiplier);
    civ.gold += lootGold;
    sharedRewards.gold = (sharedRewards.gold ?? 0) + lootGold;
  }
  shareEnkiduPillageYields(state, unit, tile.owner ?? -1, sharedRewards);
  const healed = Math.min(improvement.pillageHeal ?? 0, 100 - unit.hp);
  unit.hp += healed;
  if (civ.isHuman) {
    const loot = Object.entries(rewards).filter(([, amount]) => !!amount)
      .map(([yieldId, amount]) => `+${Math.round((amount ?? 0) * speed * pillageMultiplier)} ${yieldId}`).join(', ');
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `${improvement.name} ${coastalRaid ? 'coastal raided' : 'pillaged'}.${loot ? ` Loot: ${loot}.` : ''}${coastalRaid && unit.promotions.includes('loot') ? ` +${Math.round(50 * speed * pillageMultiplier)} Gold from Loot.` : ''}${healed ? ` Healed ${healed} HP.` : ''}`,
      type: 'good', q: tile.q, r: tile.r,
    });
  }
  return { ok: true };
}

function finishCoastalRaid(state: GameState, unit: Unit, tile: Tile, targetName: string, bonusGold = 0): void {
  const civ = getCiv(state, unit.owner);
  const lootGold = bonusGold || (unit.promotions.includes('loot')
    ? Math.round(50 * gameSpeedCostMultiplier(state.gameSpeed) * (1 + (civ ? (civMods(state, civ).pillageYieldPct ?? 0) : 0) / 100))
    : 0);
  if (civ && lootGold && !bonusGold) civ.gold += lootGold;
  unit.moves = Math.max(0, unit.moves - pillageMovementCost(unit, true));
  clearUnitFortification(unit);
  unit.movedThisTurn = true;
  if (civ?.isHuman) state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
    text: `${targetName} coastal raid complete.${lootGold ? ` +${lootGold} Gold from Loot.` : ''}`,
    type: 'good', q: tile.q, r: tile.r,
  });
}

export function buildImprovement(state: GameState, unit: Unit, impId: string, target?: { q: number; r: number }): { ok: boolean; reason?: string } {
  const civ = getCiv(state, unit.owner);
  const tile = getTile(state, target?.q ?? unit.q, target?.r ?? unit.r);
  if (!civ || !tile) return { ok: false, reason: 'Invalid builder.' };
  const legionFort = unit.type === 'legion' && civ.civ === 'rome' && impId === 'fort';
  if (unit.type !== 'builder' && !(unit.type === 'militaryEngineer' && ['fort', 'airstrip', 'mountainTunnel'].includes(impId)) && !legionFort &&
      !(unit.type === 'toa' && impId === 'pa') && !(unit.type === 'nau' && impId === 'feitoria')) return { ok: false, reason: 'This unit cannot build that improvement.' };
  if (unit.moves <= 0) return { ok: false, reason: 'This unit has no movement remaining.' };
  if (!unit.charges || unit.charges <= 0) return { ok: false, reason: 'No charges left.' };
  const imp = IMPROVEMENT_BY_ID[impId];
  if (!imp) return { ok: false, reason: 'Unknown improvement.' };
  if (!rulesetIncludes(state, imp.requiresRuleset)) return { ok: false, reason: 'This improvement is not included in the selected ruleset.' };
  const onUnitTile = tile.q === unit.q && tile.r === unit.r;
  const adjacentMountainImprovement = (unit.type === 'builder' && ['skiResort', 'qhapaqNan'].includes(imp.id) ||
      unit.type === 'militaryEngineer' && imp.id === 'mountainTunnel') &&
    tile.terrain === 'mountain' && tileDistance(tile, getTile(state, unit.q, unit.r) ?? tile) === 1;
  if (!onUnitTile && !adjacentMountainImprovement) return { ok: false, reason: 'Move this unit to the target tile first.' };
  if (!improvementValidForTile(state, civ, tile, imp, { ignoreTech: legionFort })) return { ok: false, reason: 'Cannot build here.' };
  const requiredTech = improvementRequiredTech(state, imp);
  if (unit.type === 'militaryEngineer' && requiredTech && !hasTech(civ, requiredTech)) {
    return { ok: false, reason: `Requires ${TECH_BY_ID[requiredTech]?.name ?? requiredTech}.` };
  }
  const firstMahavihara = imp.id === 'mahavihara' && !civ.flags['mahaviharaTechGranted'] &&
    (civ.flags['improvement:mahavihara'] ?? 0) === 0 &&
    !state.tiles.some((ownedTile) => ownedTile.owner === civ.id && ownedTile.improvement === 'mahavihara');
  const previousImprovement = tile.improvement;
  tile.improvement = imp.id;
  if (previousImprovement === 'qhapaqNan' || previousImprovement === 'mountainTunnel' ||
      imp.id === 'qhapaqNan' || imp.id === 'mountainTunnel') invalidateMountainPortalCache(state);
  tile.improvementPillaged = false;
  if (imp.id === 'airstrip' || imp.id === 'qhapaqNan' || imp.id === 'mountainTunnel') tile.improvementOwner = civ.id;
  else delete tile.improvementOwner;
  if (imp.id === 'pa') {
    unit.fortified = 1;
    unit.fortifyTurns = 2;
  }
  if (imp.id === 'airstrip') triggerForeignContinentAerodromeBoost(state, civ.id, tile);
  if (imp.id === 'mine' && civ.civ === 'gaul') cultureBombAroundTile(state, civ.id, tile, true);
  if (imp.id === 'pasture' && civ.civ === 'australia') cultureBombAroundTile(state, civ.id, tile);
  if (imp.id === 'fort' && civ.civ === 'poland' && tile.owner === civ.id) cultureBombAroundTile(state, civ.id, tile);
  if (imp.id === 'fishingBoats' && civ.civ === 'maori') cultureBombAroundTile(state, civ.id, tile);
  unit.charges -= 1;
  unit.moves = 0;
  unit.movedThisTurn = true;
  unit.hasMovedThisTurn = true;
  if (imp.id === 'fort' && (unit.type === 'militaryEngineer' || legionFort)) {
    unit.fortified = 1;
    unit.fortifyTurns = 2;
    for (const occupant of state.units) {
      if (occupant.id !== unit.id && occupant.owner === unit.owner && occupant.q === tile.q && occupant.r === tile.r && !unitIsCivilian(occupant)) {
        occupant.fortified = 1;
        occupant.fortifyTurns = 2;
      }
    }
  }
  civ.flags['improvementsAny'] = (civ.flags['improvementsAny'] ?? 0) + 1;
  civ.flags[`improvement:${imp.id}`] = (civ.flags[`improvement:${imp.id}`] ?? 0) + 1;
  triggerBoost(state, civ.id, `improvement:${imp.id}`);
  if (firstMahavihara) {
    // The free technology is once per player, even if every Mahavihara is
    // later pillaged, removed, captured, or its City-State suzerainty changes.
    civ.flags['mahaviharaTechGranted'] = 1;
    grantVillageFreeTech(state, civ);
  }
  if (imp.id === 'farm' && tile.resource) triggerBoost(state, civ.id, 'farmResource');
  if (imp.id === 'pasture' && tile.resource) triggerBoost(state, civ.id, 'pastureResource');
  if (imp.id === 'mine' && tile.resource) triggerBoost(state, civ.id, 'mineResource');
  if (imp.id === 'quarry' && tile.resource) triggerBoost(state, civ.id, 'quarryResource');
  if (imp.id === 'oilWell' && tile.resource === 'oil') triggerBoost(state, civ.id, 'oilWellOnOil');
  if (imp.id === 'mine' && tile.resource === 'iron') triggerBoost(state, civ.id, 'mineIron');
  if (imp.id === 'mine' && tile.resource === 'niter') triggerBoost(state, civ.id, 'mineNiter');
  if (imp.id === 'mine' && tile.resource === 'aluminum') triggerBoost(state, civ.id, 'mineAluminum');
  if (imp.id === 'mine' && tile.resource === 'uranium') triggerBoost(state, civ.id, 'mineUranium');
  if (tile.resource) triggerBoost(state, civ.id, `improve:${tile.resource}`);
  const cnt = civ.flags[`improvement:${imp.id}`] ?? 0;
  triggerBoost(state, civ.id, `improvement:${imp.id}:${cnt}`);
  if (tile.resource) {
    const resCnt = state.tiles.filter((t) => t.owner === civ.id && t.resource === tile.resource && t.improvement).length;
    triggerBoost(state, civ.id, `improve:${tile.resource}:${resCnt}`);
  }
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `${imp.name} built${tile.resource ? ` on ${RESOURCE_BY_ID[tile.resource]?.name ?? tile.resource}` : ''}.`,
      type: 'good', q: tile.q, r: tile.r,
    });
  }
  if (unit.charges <= 0) removeUnit(state, unit);
  scanBoosts(state, unit.owner);
  return { ok: true };
}

function builderHarvestCity(state: GameState, unit: Unit): { civ: Civ; tile: Tile; city: City } | null {
  if (unit.type !== 'builder' || (unit.charges ?? 0) <= 0 || unit.moves <= 0) return null;
  const civ = getCiv(state, unit.owner);
  const tile = getTile(state, unit.q, unit.r);
  if (!civ || !tile || tile.owner !== civ.id || !tile.cityId) return null;
  const city = state.cities.find((candidate) => candidate.id === tile.cityId && candidate.owner === civ.id);
  return city ? { civ, tile, city } : null;
}

/** Toa have one Builder-like charge for clearing terrain features, but Māori
 * Builders still cannot harvest and Toa cannot harvest Bonus resources. */
function featureHarvestCity(state: GameState, unit: Unit): { civ: Civ; tile: Tile; city: City } | null {
  if (unit.type === 'builder') return builderHarvestCity(state, unit);
  if (unit.type !== 'toa' || (unit.charges ?? 0) <= 0 || unit.moves <= 0) return null;
  const civ = getCiv(state, unit.owner);
  const tile = getTile(state, unit.q, unit.r);
  if (civ?.civ !== 'maori' || !tile || tile.owner !== civ.id || !tile.cityId) return null;
  const city = state.cities.find((candidate) => candidate.id === tile.cityId && candidate.owner === civ.id);
  return city ? { civ, tile, city } : null;
}

function harvestScale(state: GameState, civ: Civ): number {
  const progress = combinedTreeProgress(state, civ);
  return (1 + 9 * Math.floor(progress * 100) / 100) * gameSpeedCostMultiplier(state.gameSpeed);
}

function groundbreakerHarvestMultiplier(state: GameState, active: boolean): number {
  if (!active || !gameHasExpansion(state, 'riseAndFall')) return 1;
  return gameHasExpansion(state, 'gatheringStorm') ? 1.5 : 2;
}

function harvestReward(state: GameState, civ: Civ, city: City, base: number, groundbreaker: boolean, production = false): number {
  let amount = Math.floor(base * harvestScale(state, civ));
  amount = Math.floor(amount * groundbreakerHarvestMultiplier(state, groundbreaker));
  if (production) amount = Math.floor(amount * harvestProductionOrderMultiplier(state, city));
  return amount;
}

export function canHarvestResource(state: GameState, unit: Unit): boolean {
  const context = builderHarvestCity(state, unit);
  if (context?.civ.civ === 'maori') return false;
  if (!context || context.tile.naturalWonder || !context.tile.resource) return false;
  const resource = RESOURCE_BY_ID[context.tile.resource];
  return !!resource && resource.kind === 'bonus' && !!resource.harvestTech && hasTech(context.civ, resource.harvestTech);
}

export function harvestResource(state: GameState, unit: Unit): { ok: boolean; reason?: string } {
  if (!canHarvestResource(state, unit)) {
    if (unit.type !== 'builder') return { ok: false, reason: 'Only Builders can harvest resources.' };
    if ((unit.charges ?? 0) <= 0) return { ok: false, reason: 'No charges left.' };
    if (unit.moves <= 0) return { ok: false, reason: 'This Builder has no movement remaining.' };
    const tile = getTile(state, unit.q, unit.r);
    const resource = tile?.resource ? RESOURCE_BY_ID[tile.resource] : undefined;
    const civ = getCiv(state, unit.owner);
    if (resource?.harvestTech && civ && !hasTech(civ, resource.harvestTech)) {
      return { ok: false, reason: `Requires ${TECH_BY_ID[resource.harvestTech]?.name ?? resource.harvestTech}.` };
    }
    return { ok: false, reason: 'No harvestable Bonus resource in a city’s territory.' };
  }
  const { civ, tile, city } = builderHarvestCity(state, unit)!;
  const resource = RESOURCE_BY_ID[tile.resource!]!;
  const groundbreaker = hasGovernorPromotion(state, city.id, 'magnus', 'groundbreaker');
  const food = resource.harvestYields?.food ? harvestReward(state, civ, city, resource.harvestYields.food, groundbreaker) : 0;
  const production = resource.harvestYields?.production ? harvestReward(state, civ, city, resource.harvestYields.production, groundbreaker, true) : 0;
  const gold = resource.harvestYields?.gold ? harvestReward(state, civ, city, resource.harvestYields.gold, groundbreaker) : 0;
  city.food += food;
  applyHarvestProduction(state, city, production);
  civ.gold += gold;
  tile.resource = undefined;
  unit.charges = (unit.charges ?? 0) - 1;
  unit.moves = 0;
  if (civ.isHuman) {
    const reward = [food ? `+${food} Food` : '', production ? `+${production} Production` : '', gold ? `+${gold} Gold` : ''].filter(Boolean).join(', ');
    state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: civ.id, text: `${resource.name} harvested for ${reward}.`, type: 'good', q: tile.q, r: tile.r });
  }
  if (unit.charges <= 0) removeUnit(state, unit);
  return { ok: true };
}

export function canHarvestFeature(state: GameState, unit: Unit): boolean {
  const context = featureHarvestCity(state, unit);
  if (!context) return false;
  const { civ, tile } = context;
  if (civ.civ === 'maori' && unit.type !== 'toa') return false;
  if (tile.naturalWonder) return false;
  if (tile.feature === 'forest') return hasTech(civ, 'mining');
  if (tile.feature === 'rainforest') return hasTech(civ, 'bronzeWorking');
  if (tile.feature === 'marsh') return hasTech(civ, 'irrigation');
  return false;
}

export function harvestFeature(state: GameState, unit: Unit): { ok: boolean; reason?: string } {
  if (!canHarvestFeature(state, unit)) {
    if (unit.type !== 'builder' && unit.type !== 'toa') return { ok: false, reason: 'Only Builders and Māori Toa can remove features.' };
    if ((unit.charges ?? 0) <= 0) return { ok: false, reason: 'No charges left.' };
    if (unit.moves <= 0) return { ok: false, reason: 'This unit has no movement remaining.' };
    const tile = getTile(state, unit.q, unit.r);
    if (tile?.feature === 'forest') return { ok: false, reason: 'Requires Mining.' };
    if (tile?.feature === 'rainforest') return { ok: false, reason: 'Requires Bronze Working.' };
    if (tile?.feature === 'marsh') return { ok: false, reason: 'Requires Irrigation.' };
    return { ok: false, reason: 'No removable feature in a city’s territory.' };
  }
  const { civ, tile, city } = featureHarvestCity(state, unit)!;
  const feature = tile.feature!;
  // Gathering Storm scales feature harvests from 20/50 base yields by the
  // greater of technology-tree or civic-tree completion, then by game speed.
  const groundbreaker = hasGovernorPromotion(state, city.id, 'magnus', 'groundbreaker');
  const foodBase = feature === 'rainforest' ? 25 : feature === 'marsh' ? 20 : 0;
  const productionBase = feature === 'forest' ? 20 : feature === 'rainforest' ? 25 : 0;
  const food = harvestReward(state, civ, city, foodBase, groundbreaker);
  const production = harvestReward(state, civ, city, productionBase, groundbreaker, true);
  const featureName = feature === 'forest' ? 'Woods' : feature === 'rainforest' ? 'Rainforest' : 'Marsh';
  recordFeatureRemovalForClimate(state, feature);
  city.food += food;
  applyHarvestProduction(state, city, production);
  tile.feature = undefined;
  if (feature === 'forest') tile.woodsOldGrowth = false;
  // Lumber Mills are attached to Woods and cannot survive removing the feature.
  if (tile.improvement === 'lumberMill') {
    tile.improvement = undefined;
    tile.improvementPillaged = undefined;
  }
  unit.charges = (unit.charges ?? 0) - 1;
  unit.moves = 0;
  if (civ.isHuman) {
    const reward = [food ? `+${food} Food` : '', production ? `+${production} Production` : ''].filter(Boolean).join(', ');
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `${featureName} removed from ${city.name}: ${reward}.`, type: 'good', q: tile.q, r: tile.r,
    });
  }
  if (unit.charges <= 0) removeUnit(state, unit);
  return { ok: true };
}

export function canPlantWoods(state: GameState, unit: Unit): boolean {
  const context = builderHarvestCity(state, unit);
  if (!context || !(context.civ.civ === 'vietnam'
    ? hasCivic(context.civ, 'medievalFaires')
    : hasCivic(context.civ, 'conservation'))) return false;
  const { tile } = context;
  return !tile.feature && !tile.resource && !tile.improvement && !tile.district && !tile.wonder && !tile.naturalWonder &&
    tile.nationalParkId === undefined && ['grassland', 'plains', 'tundra'].includes(tile.terrain);
}

export function plantWoods(state: GameState, unit: Unit): { ok: boolean; reason?: string } {
  if (!canPlantWoods(state, unit)) {
    if (unit.type !== 'builder') return { ok: false, reason: 'Only Builders can plant Woods.' };
    if ((unit.charges ?? 0) <= 0) return { ok: false, reason: 'No charges left.' };
    if (unit.moves <= 0) return { ok: false, reason: 'This Builder has no movement remaining.' };
    const civ = getCiv(state, unit.owner);
    if (civ && !(civ.civ === 'vietnam'
      ? hasCivic(civ, 'medievalFaires')
      : hasCivic(civ, 'conservation'))) {
      return { ok: false, reason: civ.civ === 'vietnam' ? 'Requires Medieval Faires.' : 'Requires Conservation.' };
    }
    return { ok: false, reason: 'Woods can only be planted on a featureless, resource-free Grassland, Plains or Tundra tile in your territory.' };
  }
  const { civ, tile } = builderHarvestCity(state, unit)!;
  tile.feature = 'forest';
  tile.woodsOldGrowth = false;
  unit.charges = (unit.charges ?? 0) - 1;
  unit.moves = 0;
  if (civ.isHuman) state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
    text: `Woods planted on ${tile.terrain}.`, type: 'good', q: tile.q, r: tile.r,
  });
  if (unit.charges <= 0) removeUnit(state, unit);
  return { ok: true };
}

export function canRushDistrictWithBuilder(state: GameState, unit: Unit): boolean {
  if (unit.type !== 'builder' || (unit.charges ?? 0) <= 0 || unit.moves <= 0) return false;
  const civ = getCiv(state, unit.owner);
  const tile = getTile(state, unit.q, unit.r);
  if (civ?.civ !== 'aztec' || !tile?.cityId) return false;
  const city = state.cities.find((entry) => entry.id === tile.cityId && entry.owner === unit.owner);
  const order = city?.production[0];
  if (!city || order?.kind !== 'district' || order.q !== unit.q || order.r !== unit.r) return false;
  return !productionBlockerReason(state, city, order);
}

export function canRushWonderWithBuilder(state: GameState, unit: Unit): boolean {
  if (unit.type !== 'builder' || (unit.charges ?? 0) <= 0 || unit.moves <= 0) return false;
  const civ = getCiv(state, unit.owner);
  const tile = getTile(state, unit.q, unit.r);
  if (civ?.civ !== 'china' || civ.leader !== 'Qin Shi Huang' || civ.leaderVariantId === 'qinUnifier' || !tile?.cityId) return false;
  const city = state.cities.find((entry) => entry.id === tile.cityId && entry.owner === unit.owner);
  const order = city?.production[0];
  const wonder = order?.kind === 'wonder' ? WONDER_BY_ID[order.id] : undefined;
  if (!wonder || eraIndex(wonder.era) > eraIndex('classical')) return false;
  return !!city && order?.kind === 'wonder' && order.q === unit.q && order.r === unit.r &&
    !productionBlockerReason(state, city, order);
}

export function rushWonderWithBuilder(state: GameState, unit: Unit): { ok: boolean; reason?: string } {
  if (!canRushWonderWithBuilder(state, unit)) {
    return { ok: false, reason: 'A charged Qin Shi Huang Builder must stand on the active Wonder construction site.' };
  }
  const tile = getTile(state, unit.q, unit.r)!;
  const city = state.cities.find((entry) => entry.id === tile.cityId && entry.owner === unit.owner)!;
  const order = city.production[0];
  const cost = productionCost(state, city, order);
  const contribution = Math.floor(cost * 0.15);
  order.progress += contribution;
  unit.charges = (unit.charges ?? 0) - 1;
  unit.moves = 0;
  unit.movedThisTurn = true;
  unit.hasMovedThisTurn = true;
  clearUnitFortification(unit);
  if (order.progress >= cost) {
    const overflow = order.progress - cost;
    city.production.shift();
    completeProductionItem(state, city, order);
    city.productionOverflow = (city.productionOverflow ?? 0) + overflow;
  }
  const civ = getCiv(state, unit.owner);
  if (civ?.isHuman) state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
    text: `Builder charge added ${contribution} Production to the ${WONDER_BY_ID[order.id]?.name ?? order.id} in ${city.name}.`,
    type: 'wonder', q: unit.q, r: unit.r,
  });
  if (unit.charges <= 0) removeUnit(state, unit);
  return { ok: true };
}

export function rushDistrictWithBuilder(state: GameState, unit: Unit): { ok: boolean; reason?: string } {
  if (!canRushDistrictWithBuilder(state, unit)) {
    return { ok: false, reason: 'An Aztec Builder with a charge must stand on the active district construction site.' };
  }
  const tile = getTile(state, unit.q, unit.r)!;
  const city = state.cities.find((entry) => entry.id === tile.cityId && entry.owner === unit.owner)!;
  const order = city.production[0];
  const cost = productionCost(state, city, order);
  const civ = getCiv(state, unit.owner)!;
  const contribution = Math.floor(cost * 0.2);
  order.progress += contribution;
  unit.charges = (unit.charges ?? 0) - 1;
  unit.moves = 0;
  if (order.progress >= cost) {
    const overflow = order.progress - cost;
    city.production.shift();
    completeProductionItem(state, city, order);
    city.productionOverflow = (city.productionOverflow ?? 0) + overflow;
  }
  if (unit.charges <= 0) removeUnit(state, unit);
  if (civ.isHuman) state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
    text: `Builder charge added ${contribution} Production to the ${order.id} district in ${city.name}.`,
    type: 'city', q: unit.q, r: unit.r,
  });
  return { ok: true };
}

const MILITARY_ENGINEER_DISTRICTS = new Set(['aqueduct', 'bath', 'canal', 'dam']);

export function canRushEngineeringDistrict(state: GameState, unit: Unit): boolean {
  if (unit.type !== 'militaryEngineer' || (unit.charges ?? 0) <= 0 || unit.moves <= 0) return false;
  const tile = getTile(state, unit.q, unit.r);
  const city = tile?.cityId === undefined ? undefined : state.cities.find((entry) => entry.id === tile.cityId && entry.owner === unit.owner);
  const order = city?.production[0];
  if (!city || !order) return false;
  const districtOrder = order?.kind === 'district' && order.q === unit.q && order.r === unit.r &&
    MILITARY_ENGINEER_DISTRICTS.has(order.id);
  const floodBarrierOrder = order?.kind === 'building' && order.id === 'floodBarrier' &&
    city.q === unit.q && city.r === unit.r;
  if (!districtOrder && !floodBarrierOrder) return false;
  return !productionBlockerReason(state, city, order);
}

export function rushEngineeringDistrict(state: GameState, unit: Unit): { ok: boolean; reason?: string } {
  if (!canRushEngineeringDistrict(state, unit)) {
    return { ok: false, reason: 'A Military Engineer with a charge must stand on the active Aqueduct, Bath, Canal, or Dam construction site, or the City Center while its Flood Barrier is under construction.' };
  }
  const tile = getTile(state, unit.q, unit.r)!;
  const city = state.cities.find((entry) => entry.id === tile.cityId && entry.owner === unit.owner)!;
  const order = city.production[0];
  const contribution = Math.floor(productionCost(state, city, order) * 0.2);
  order.progress += contribution;
  unit.charges = (unit.charges ?? 0) - 1;
  unit.moves = 0;
  unit.movedThisTurn = true;
  unit.hasMovedThisTurn = true;
  clearUnitFortification(unit);
  if (order.progress >= productionCost(state, city, order)) {
    const overflow = order.progress - productionCost(state, city, order);
    city.production.shift();
    completeProductionItem(state, city, order);
    city.productionOverflow = (city.productionOverflow ?? 0) + overflow;
  }
  const civ = getCiv(state, unit.owner);
  if (civ?.isHuman) state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
    text: `Military Engineer charge added ${contribution} Production to ${order.id === 'floodBarrier' ? 'the Flood Barrier' : `the ${order.id} district`} in ${city.name}.`,
    type: 'city', q: unit.q, r: unit.r,
  });
  if (unit.charges <= 0) removeUnit(state, unit);
  return { ok: true };
}

function royalSocietyContext(state: GameState, unit: Unit): { civ: Civ; city: City; tile: Tile; order: NonNullable<City['production'][number]> } | null {
  if (unit.type !== 'builder' || (unit.charges ?? 0) <= 0 || unit.moves <= 0) return null;
  const tile = getTile(state, unit.q, unit.r);
  const city = tile?.cityId === undefined ? undefined : state.cities.find((entry) => entry.id === tile.cityId && entry.owner === unit.owner);
  const civ = getCiv(state, unit.owner);
  const order = city?.production[0];
  if (!tile || !city || !civ || !order || order.kind !== 'project' || city.royalSocietyUsedTurn === state.turn) return null;
  if (!cityBuildings(state, city).includes('royalSociety')) return null;
  const project = PROJECT_BY_ID[order.id];
  const district = tile.district;
  if (!project?.district || !district?.complete || district.pillaged ||
      !(district.type === project.district || DISTRICT_BY_ID[district.type]?.replaces === project.district)) return null;
  if (productionBlockerReason(state, city, order)) return null;
  return { civ, city, tile, order };
}

export function canUseRoyalSociety(state: GameState, unit: Unit): boolean {
  return royalSocietyContext(state, unit) !== null;
}

/** Royal Society converts every remaining Builder charge into 2% of project cost. */
export function useRoyalSociety(state: GameState, unit: Unit): { ok: boolean; reason?: string } {
  const context = royalSocietyContext(state, unit);
  if (!context) return { ok: false, reason: 'Requires the Royal Society, an unused city project this turn, and a charged Builder on that project’s completed district.' };
  const { civ, city, tile, order } = context;
  const cost = productionCost(state, city, order);
  const chargesUsed = unit.charges ?? 0;
  const contribution = Math.floor(cost * chargesUsed * 0.02);
  const oldProgress = order.progress;
  order.progress += contribution;
  city.royalSocietyUsedTurn = state.turn;
  unit.charges = 0;
  unit.moves = 0;
  unit.movedThisTurn = true;
  unit.hasMovedThisTurn = true;
  clearUnitFortification(unit);
  if (order.progress >= cost) {
    const overflow = order.progress - cost;
    city.production.shift();
    completeProductionItem(state, city, order);
    city.productionOverflow = (city.productionOverflow ?? 0) + overflow;
  }
  removeUnit(state, unit);
  if (civ.isHuman) state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
    text: `Royal Society Builders added ${contribution} Production to ${order.id} in ${city.name}.`,
    type: 'city', q: tile.q, r: tile.r,
  });
  if (order.progress !== oldProgress) scanBoosts(state, civ.id);
  return { ok: true };
}

export function foundCityWithUnit(state: GameState, unit: Unit): { ok: boolean; reason?: string } {
  if (unit.type !== 'settler') return { ok: false, reason: 'Only a Settler can found a city.' };
  const check = canFoundCity(state, unit.owner, unit.q, unit.r);
  if (!check.ok) return { ok: false, reason: check.reason };
  const city = foundCity(state, unit);
  return city ? { ok: true } : { ok: false, reason: 'Could not found the city.' };
}

export function spreadReligionWithUnit(state: GameState, unit: Unit, cityId: number): { ok: boolean; reason?: string } {
  if (unit.type !== 'missionary' && unit.type !== 'apostle') return { ok: false, reason: 'Only Missionaries and Apostles can spread religion.' };
  if (unit.moves <= 0) return { ok: false, reason: 'This unit has no movement remaining.' };
  const city = getCity(state, cityId);
  if (!city) return { ok: false, reason: 'No city.' };
  if (!unit.religion) return { ok: false, reason: 'This religious unit has no religion.' };
  if (tileDistance(getTile(state, unit.q, unit.r)!, getTile(state, city.q, city.r)!) > 1) {
    return { ok: false, reason: 'Move next to the city.' };
  }
  if (!unit.charges || unit.charges <= 0) return { ok: false, reason: 'No charges left.' };
  const priorMajority = city.religion;
  const civ = getCiv(state, unit.owner);
  const spreadStrength = UNIT_BY_ID[unit.type]?.religiousStrength ?? 0;
  const proselytizer = unit.type === 'apostle' && unit.promotions.includes('proselytizer');
  const translator = unit.type === 'apostle' && unit.promotions.includes('translator') && city.owner !== unit.owner;
  const rivalPressureReduction = proselytizer ? 75 : unit.type === 'apostle' ? 25 : 10;
  const translatorMultiplier = translator ? 3 : 1;
  spreadReligionByUnit(state, unit.religion, city,
    translatorMultiplier * 2 * spreadStrength * unit.hp / 100, rivalPressureReduction);
  if (unit.promotions.includes('indulgenceVendor') && city.religion === unit.religion && priorMajority !== unit.religion &&
      !unit.promotionRewards?.includes('indulgenceVendor')) {
    unit.promotionRewards ??= [];
    unit.promotionRewards.push('indulgenceVendor');
    const owner = getCiv(state, unit.owner);
    if (owner) owner.gold += 100;
  }
  const fezState = state.civs.find((cityState) => cityState.isCityState && cityState.civ === 'fez');
  const fezRewardKey = `fezConvertedCity:${city.id}`;
  if (civ && priorMajority !== unit.religion && city.religion === unit.religion &&
    fezState && hasSuzerainBonus(state, civ.id, fezState.id) && !civ.flags[fezRewardKey]) {
    civ.flags[fezRewardKey] = 1;
    civ.scienceOverflow += Math.round(20 * city.pop * gameSpeedCostMultiplier(state.gameSpeed));
  }
  unit.charges -= 1;
  unit.moves = 0;
  if (unit.charges <= 0) removeUnit(state, unit);
  return { ok: true };
}

function adjacentBarbarianUnits(state: GameState, unit: Unit): Unit[] {
  const tile = getTile(state, unit.q, unit.r);
  if (!tile) return [];
  return state.units.filter((other) => {
    if (other.owner !== -1) return false;
    if (!unitVisibleToCiv(state, other, unit.owner)) return false;
    const otherTile = getTile(state, other.q, other.r);
    return !!otherTile && tileDistance(tile, otherTile) === 1;
  });
}

export function canConvertAdjacentBarbarians(state: GameState, unit: Unit): boolean {
  const civ = getCiv(state, unit.owner);
  const qinUnifier = civ?.civ === 'china' && civ.leaderVariantId === 'qinUnifier' &&
    UNIT_BY_ID[unit.type]?.class === 'melee' && UNIT_BY_ID[unit.type]?.domain === 'land';
  const heathenConversion = unit.type === 'apostle' && unit.promotions.includes('heathenConversion') &&
    (unit.charges ?? 0) > 0;
  return (qinUnifier || heathenConversion) && unit.moves > 0 && adjacentBarbarianUnits(state, unit).length > 0;
}

export function convertAdjacentBarbarians(state: GameState, unit: Unit): { ok: boolean; reason?: string; converted?: number } {
  const civ = getCiv(state, unit.owner);
  const qinUnifier = civ?.civ === 'china' && civ.leaderVariantId === 'qinUnifier' &&
    UNIT_BY_ID[unit.type]?.class === 'melee' && UNIT_BY_ID[unit.type]?.domain === 'land';
  const heathenConversion = unit.type === 'apostle' && unit.promotions.includes('heathenConversion');
  if (!qinUnifier && !heathenConversion) return { ok: false, reason: 'This unit cannot convert Barbarians.' };
  if (unit.moves <= 0 || heathenConversion && (unit.charges ?? 0) <= 0) {
    return { ok: false, reason: qinUnifier ? 'Requires remaining Movement.' : 'Requires movement and a Spread charge.' };
  }
  const converted = adjacentBarbarianUnits(state, unit);
  if (!converted.length) return { ok: false, reason: 'There are no adjacent Barbarian units to convert.' };
  if (!civ) return { ok: false, reason: 'No civilization owns this Apostle.' };
  for (const barbarian of converted) {
    barbarian.owner = civ.id;
    delete barbarian.barbarianHomeCamp;
    delete barbarian.barbarianScoutTargetCityId;
    delete barbarian.barbarianReturningToCamp;
    delete barbarian.barbarianRaidTargetCityId;
    delete barbarian.barbarianRebel;
    barbarian.moves = 0;
    barbarian.hasMovedThisTurn = true;
  }
  if (qinUnifier) {
    removeUnit(state, unit);
  } else {
    unit.charges = (unit.charges ?? 0) - 1;
    unit.moves = 0;
    unit.movedThisTurn = true;
    if (unit.charges <= 0) removeUnit(state, unit);
  }
  return { ok: true, converted: converted.length };
}

const RELIGIOUS_UNIT_TYPES = new Set(['missionary', 'apostle', 'inquisitor', 'guru']);

export function canHealReligiousUnits(state: GameState, unit: Unit): boolean {
  if (unit.type !== 'guru' || unit.moves <= 0 || (unit.charges ?? 0) <= 0) return false;
  return state.units.some((target) => target.owner === unit.owner && RELIGIOUS_UNIT_TYPES.has(target.type) &&
    target.hp < 100 && hexDistance(unit.q, unit.r, target.q, target.r) <= 1);
}

export function healReligiousUnits(state: GameState, unit: Unit): { ok: boolean; reason?: string; healedUnits?: number } {
  if (!canHealReligiousUnits(state, unit)) return { ok: false, reason: 'A Guru needs a charge and a damaged friendly religious unit nearby.' };
  let healedUnits = 0;
  for (const target of state.units) {
    if (target.owner !== unit.owner || !RELIGIOUS_UNIT_TYPES.has(target.type) || target.hp >= 100 || hexDistance(unit.q, unit.r, target.q, target.r) > 1) continue;
    target.hp = Math.min(100, target.hp + 40);
    healedUnits++;
  }
  unit.charges = (unit.charges ?? 0) - 1;
  unit.moves = 0;
  unit.movedThisTurn = true;
  unit.hasMovedThisTurn = true;
  if (unit.charges <= 0) removeUnit(state, unit);
  return { ok: true, healedUnits };
}

export function establishRouteWithUnit(state: GameState, unit: Unit, destinationCityId?: number): { ok: boolean; reason?: string } {
  if (unit.type !== 'trader') return { ok: false, reason: 'Only a Trader can establish a trade route.' };
  if (unit.tradeRouteLockedUntilNextTurn) return { ok: false, reason: 'This Trader can be reassigned next turn.' };
  if (unit.tradeRouteId !== undefined) return { ok: false, reason: 'This Trader is already working a Trade Route.' };
  const city = cityAt(state, unit.q, unit.r);
  if (!city || city.owner !== unit.owner) return { ok: false, reason: 'Move the Trader into one of your cities.' };
  const result = establishTradeRoute(state, unit.owner, city.id, destinationCityId, unit.id);
  if (result.ok && result.route) {
    unit.tradeRouteId = result.route.id;
    unit.moves = 0;
    unit.destination = undefined;
  }
  return result;
}

export function canFortifyUnit(state: GameState, unit: Unit): boolean {
  const def = UNIT_BY_ID[unit.type];
  const tile = getTile(state, unit.q, unit.r);
  return !!def && !!tile && unit.moves > 0 && unit.hp > 0 && !unitIsCivilian(unit) &&
    !isWater(tile) && def.domain === 'land' && def.class !== 'cavalry' && def.class !== 'support' &&
    !!(def.strength || def.rangedStrength || def.bombardStrength);
}

export function unitAwaitsOrders(unit: Unit): boolean {
  return unit.hp > 0 && unit.moves > 0 && unit.tradeRouteId === undefined && !unit.airPatrolling &&
    unit.automation !== 'explore' && !unit.sleeping && !unit.movedThisTurn &&
    unit.fortifyOrder !== 'hold' && (unit.fortifyOrder !== 'heal' || unit.hp >= 100);
}

export function sleepUnit(unit: Unit): void {
  delete unit.alerting;
  unit.sleeping = true;
  unit.moves = 0;
  unit.destination = undefined;
  clearUnitFortification(unit);
}

export function wakeUnit(unit: Unit): void {
  unit.sleeping = false;
  delete unit.alerting;
  // Keep the fortification bonus, but remove the order that suppresses actions.
  if (unit.fortifyOrder === 'hold') unit.fortifyOrder = undefined;
}

export function clearUnitFortification(unit: Unit): void {
  delete unit.alerting;
  unit.fortified = 0;
  unit.fortifyTurns = 0;
  unit.fortifyOrder = undefined;
}

export function fortifyUnit(unit: Unit, untilHealed = false): void {
  delete unit.alerting;
  if (!unit.fortified) unit.fortifyTurns = 0;
  unit.fortified = 1;
  unit.fortifyOrder = untilHealed ? 'heal' : 'hold';
  unit.moves = 0;
  unit.destination = undefined;
}

export function alertUnit(state: GameState, unit: Unit): boolean {
  if (!canFortifyUnit(state, unit)) return false;
  fortifyUnit(unit);
  unit.alerting = true;
  return true;
}

/** Wake alerting units after the new turn's vision has been recalculated. */
export function wakeAlertedUnits(state: GameState): void {
  for (const unit of state.units) {
    if (!unit.alerting || unit.hp <= 0) continue;
    const civ = getCiv(state, unit.owner);
    const def = UNIT_BY_ID[unit.type];
    if (!civ || !def) continue;
    const visibleHostile = state.units.some((other) => other.owner !== unit.owner && other.hp > 0 &&
      (other.owner === -1 || isAtWar(state, unit.owner, other.owner)) &&
      hexDistance(unit.q, unit.r, other.q, other.r) <= (def?.sight ?? 1) && unitVisibleToCiv(state, other, unit.owner));
    if (!visibleHostile) continue;
    wakeUnit(unit);
    if (civ.isHuman) state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `${UNIT_BY_ID[unit.type]?.name ?? unit.type} detected a hostile unit and needs orders.`,
      type: 'war', q: unit.q, r: unit.r,
    });
  }
}

export function disbandUnit(state: GameState, unit: Unit): void {
  removeUnit(state, unit);
}

export function canManuallyDisbandUnit(unit: Unit): boolean {
  // The Fall 2016 update disallowed deleting damaged units. This applies to
  // the player's Delete command; bankruptcy disbanding is handled separately.
  return unit.hp >= 100;
}

export function xpThreshold(level: number, gameSpeed: GameState['gameSpeed'] = 'standard'): number {
  // Gathering Storm charges 15 XP per current unit level at Standard speed.
  // Non-standard speeds scale this requirement and discard fractional XP.
  return promotionXpThreshold(level, gameSpeed);
}

function promotionAllowedForUnit(unit: Unit, promotionId: string): boolean {
  const def = UNIT_BY_ID[unit.type];
  const promotion = PROMOTION_BY_ID[promotionId];
  if (!def || !promotion) return false;
  // Apostles select one religious promotion when purchased; they do not use
  // the military XP promotion ladder.
  if (unit.type === 'apostle') return false;
  if (def.promotionClass
    ? promotion.promotionClass !== def.promotionClass
    : promotion.promotionClass !== undefined || !promotion.class.includes(def.class)) return false;
  if (promotion.cavalryRole && promotion.cavalryRole !== def.cavalryRole) return false;
  if (promotion.requiresAnyPromotion && !promotion.requiresAnyPromotion.some((id) => unit.promotions.includes(id))) return false;
  if (promotionId === 'expertCrew' && unit.level < 3) return false;
  if (promotionId === 'amphibious' && unit.level < 2) return false;
  return !unit.promotions.includes(promotionId);
}

export function availablePromotions(state: GameState, unit: Unit): string[] {
  const def = UNIT_BY_ID[unit.type];
  if (!def) return [];
  if ((unit.moves <= 0 || unit.xp < xpThreshold(unit.level, state.gameSpeed)) && (unit.freePromotions ?? 0) <= 0) return [];
  const civ = getCiv(state, unit.owner);
  const hallyu = unit.type === 'rockBand' && !!civ && hasActivePolicy(civ, 'hallyu');
  return PROMOTIONS.filter((promotion) => promotionAllowedForUnit(unit, promotion.id) &&
    (unit.type !== 'rockBand' || hallyu || !unit.rockBandPromotionOffers || unit.rockBandPromotionOffers.includes(promotion.id)))
    .map((promotion) => promotion.id);
}

/** Promotions a unit could take if it receives a free promotion level. */
export function promotionsForFreeLevel(unit: Unit): string[] {
  if (!UNIT_BY_ID[unit.type]) return [];
  return PROMOTIONS.filter((promotion) => promotionAllowedForUnit(unit, promotion.id)).map((promotion) => promotion.id);
}

export function promoteUnit(state: GameState, unit: Unit, promotionId: string): boolean {
  const def = UNIT_BY_ID[unit.type];
  const civ = getCiv(state, unit.owner);
  const promo = PROMOTION_BY_ID[promotionId];
  if (!def || !promo || !promotionAllowedForUnit(unit, promotionId)) return false;
  const freePromotion = (unit.freePromotions ?? 0) > 0;
  if (unit.type === 'rockBand' && freePromotion && !hasActivePolicy(civ, 'hallyu') &&
      unit.rockBandPromotionOffers && !unit.rockBandPromotionOffers.includes(promotionId)) return false;
  if (!freePromotion && unit.moves <= 0) return false;
  if (!freePromotion && unit.xp < xpThreshold(unit.level, state.gameSpeed)) return false;
  if (freePromotion) unit.freePromotions = (unit.freePromotions ?? 0) - 1;
  else unit.xp -= xpThreshold(unit.level, state.gameSpeed);
  unit.level += 1;
  unit.promotions.push(promotionId);
  if (unit.type === 'rockBand') unit.rockBandPromotionOffers = [];
  if (unit.type === 'warriorMonk' && unit.patronSaintPromotionPending) {
    unit.freePromotions = (unit.freePromotions ?? 0) + 1;
    unit.patronSaintPromotionPending = false;
  }
  unit.hp = Math.min(100, unit.hp + 50);
  if (civ?.civ !== 'granColombia') unit.moves = 0;
  if (civ?.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `${def.name} promoted: ${promo.name}.`, type: 'good', q: unit.q, r: unit.r,
    });
  }
  return true;
}

export function unitMaintenanceCost(state: GameState, unit: Unit): number {
  const def = UNIT_BY_ID[unit.type];
  if (!def) return 0;
  const civ = getCiv(state, unit.owner);
  const mods = civ ? civMods(state, civ) : {};
  const baseMaintenance = def.maintenanceByRuleset?.[state.ruleset ?? 'gatheringStorm'] ?? def.maintenance;
  return Math.max(0, Math.ceil(baseMaintenance * formationMaintenanceMultiplier(unit)) + (mods.maintenance ?? 0));
}

export function unitSight(state: GameState, unit: Unit): number {
  const def = UNIT_BY_ID[unit.type];
  if (!def) return 2;
  const civ = getCiv(state, unit.owner);
  const mods = civ ? civMods(state, civ) : {};
  let sight = (def.sight ?? 2) + (mods.sight ?? 0);
  if (civ?.civ === 'portugal') sight += 1;
  const tile = getTile(state, unit.q, unit.r);
  if (civ?.civ === 'phoenicia' && def.class === 'settler' && tile && isWater(tile)) sight += 2;
  if (tile?.hills) sight += 1;
  for (const p of unit.promotions) {
    const promo = PROMOTION_BY_ID[p];
    if (promo?.id === 'spyglass') sight += 1;
  }
  return sight;
}

export function nearestOwnCity(state: GameState, unit: Unit): number | null {
  const from = getTile(state, unit.q, unit.r);
  if (!from) return null;
  let best: number | null = null;
  let bestDist = Infinity;
  for (const c of state.cities) {
    if (c.owner !== unit.owner) continue;
    const t = getTile(state, c.q, c.r);
    if (!t) continue;
    const d = tileDistance(from, t);
    if (d < bestDist) {
      bestDist = d;
      best = c.id;
    }
  }
  return best;
}

export function unitSummary(unit: Unit): string {
  const def = UNIT_BY_ID[unit.type];
  if (!def) return unit.type;
  return `${def.name} (${unit.hp} HP, ${Math.ceil(unit.moves)}/${unit.maxMoves} MP)`;
}

export function tileHasImprovement(state: GameState, tile: Tile): boolean {
  return !!tile.improvement;
}

export function improvementName(id: string): string {
  return IMPROVEMENT_BY_ID[id]?.name ?? id;
}

export function emptyUnitYields() {
  return emptyYields();
}

export interface UnitUpgradeInfo {
  target: UnitDef;
  goldCost: number;
  resourceCost: number;
  reason?: string;
}

function unitUpgradeTargets(state: GameState, unit: Unit, current: UnitDef): UnitDef[] {
  const baseId = unitReplacementForRuleset(current, state.ruleset ?? 'gatheringStorm') ?? current.id;
  const targetId = current.upgradesTo ?? unitUpgradeTargetId(current.id, state.ruleset ?? 'gatheringStorm') ??
    unitUpgradeTargetId(baseId, state.ruleset ?? 'gatheringStorm');
  const baseTarget = targetId ? UNIT_BY_ID[targetId] : undefined;
  if (!baseTarget) return [];
  const civ = getCiv(state, unit.owner);
  const civReplacement = UNITS.find((candidate) => candidate.uniqueTo === civ?.civ &&
    unitReplacementForRuleset(candidate, state.ruleset ?? 'gatheringStorm') === baseTarget.id &&
    rulesetIncludes(state, candidate.requiresRuleset) &&
    !candidate.unavailableToLeaderVariants?.includes(civ?.leaderVariantId ?? ''));
  // Civilopedia's “Upgrades To” links enumerate the global unit graph, including
  // other civilizations' replacements. The game database has one direct
  // UnitUpgrades target; only this player's replacement can substitute for it.
  return [civReplacement ?? baseTarget];
}

function unitBaseProductionCost(state: GameState, unit: UnitDef): number {
  return unit.costByRuleset?.[state.ruleset ?? 'gatheringStorm'] ?? unit.cost;
}

export function unitUpgradeInfo(state: GameState, unit: Unit, targetId?: string): UnitUpgradeInfo | null {
  const current = UNIT_BY_ID[unit.type];
  const civ = getCiv(state, unit.owner);
  if (!current || !civ) return null;
  const targets = unitUpgradeTargets(state, unit, current);
  const target = targetId ? targets.find((candidate) => candidate.id === targetId) : targets[0];
  if (!target) return null;
  const mods = civMods(state, civ);
  const hungaryLevyUpgradeDiscount = civ.civ === 'hungary' && unit.leviedFrom !== undefined ? 75 : 0;
  // Hungary's Raven King discount stacks multiplicatively with upgrade policy cards.
  const resourceCostMultiplier = (1 - (mods.unitUpgradeResourceDiscount ?? 0) / 100) *
    (1 - hungaryLevyUpgradeDiscount / 100);
  const goldCostMultiplier = (1 - (mods.unitUpgradeDiscount ?? 0) / 100) *
    (1 - hungaryLevyUpgradeDiscount / 100);
  const formationSize = unit.formationSize ?? 1;
  const tile = getTile(state, unit.q, unit.r);
  const resourceCost = Math.round(unitStrategicResourceCost(state, target, tile?.cityId, formationSize) *
    resourceCostMultiplier);
  const goldCost = Math.max(1, Math.round(
    (10 + 3 * (unitBaseProductionCost(state, target) - unitBaseProductionCost(state, current))) *
    formationSize * gameSpeedCostMultiplier(state.gameSpeed) *
    goldCostMultiplier,
  ));
  let reason: string | undefined;
  if (!unitUnlocked(state, civ, target, !!target.uniqueTo && target.uniqueTo !== civ.civ)) {
    reason = `Requires ${target.tech ? TECH_BY_ID[target.tech]?.name ?? target.tech : CIVIC_BY_ID[target.civic ?? '']?.name ?? target.civic}.`;
  }
  else if (unit.moves <= 0) reason = 'This unit has no movement remaining.';
  else if (!tile || !isFriendlyTerritory(state, tile.owner, unit.owner)) {
    reason = 'Unit must be in friendly territory to upgrade.';
  }
  else if (civ.gold < goldCost) reason = `Requires ${goldCost} Gold.`;
  else if (target.resource && (!target.resourceRequiredRuleset || rulesetIncludes(state, target.resourceRequiredRuleset)) && (gameHasExpansion(state, 'gatheringStorm')
    ? (civ.strategicStockpile[target.resource] ?? 0) < resourceCost
    : strategicResourceAccessCount(state, civ, target.resource) < 1)) {
    reason = gameHasExpansion(state, 'gatheringStorm')
      ? `Requires ${resourceCost} ${RESOURCE_BY_ID[target.resource]?.name ?? target.resource} in your strategic stockpile.`
      : `Requires access to ${RESOURCE_BY_ID[target.resource]?.name ?? target.resource}.`;
  }
  return { target, goldCost, resourceCost, reason };
}

export function unitUpgradeInfos(state: GameState, unit: Unit): UnitUpgradeInfo[] {
  const current = UNIT_BY_ID[unit.type];
  if (!current) return [];
  return unitUpgradeTargets(state, unit, current)
    .map((target) => unitUpgradeInfo(state, unit, target.id))
    .filter((info): info is UnitUpgradeInfo => info !== null);
}

export function canUpgrade(state: GameState, unit: Unit): boolean {
  return unitUpgradeInfos(state, unit).some((info) => !info.reason);
}

export function upgradeUnit(state: GameState, unit: Unit, targetId?: string): { ok: boolean; reason?: string } {
  const info = unitUpgradeInfo(state, unit, targetId);
  if (!info) return { ok: false, reason: 'This unit has no represented upgrade path.' };
  if (info.reason) return { ok: false, reason: info.reason };
  const civ = getCiv(state, unit.owner);
  if (!civ) return { ok: false, reason: 'No civilization.' };
  civ.gold -= info.goldCost;
  if (info.target.resource) {
    spendUnitResource(state, civ, info.target, getTile(state, unit.q, unit.r)?.cityId,
      unit.formationSize ?? 1, info.resourceCost);
  }
  // Type-bound unique-unit effects stop applying when the unit changes type.
  // XP bonuses are copied onto the unit at training time, so remove the source
  // type's intrinsic bonus while preserving any independent training bonuses.
  const sourceTypeXpBonus = UNIT_BY_ID[unit.type]?.combatXpBonusPct ?? 0;
  if (sourceTypeXpBonus > 0 && unit.combatXpBonusPct !== undefined) {
    const remainingXpBonus = unit.combatXpBonusPct - sourceTypeXpBonus;
    if (remainingXpBonus > 0) unit.combatXpBonusPct = remainingXpBonus;
    else delete unit.combatXpBonusPct;
  }
  unit.type = info.target.id;
  unit.moves = 0;
  clearUnitFortification(unit);
  unit.movedThisTurn = true;
  delete unit.destination;
  delete unit.automation;
  const formationBonus = unit.formationSize === 3 ? 17 : unit.formationSize === 2 ? 10 : 0;
  if ((info.target.strength ?? 0) > 0) {
    civ.flags['strongestUnitStrengthBuilt'] = Math.max(civ.flags['strongestUnitStrengthBuilt'] ?? 0, (info.target.strength ?? 0) + formationBonus);
  }
  if ((info.target.rangedStrength ?? 0) > 0) {
    civ.flags['strongestRangedStrengthBuilt'] = Math.max(civ.flags['strongestRangedStrengthBuilt'] ?? 0, (info.target.rangedStrength ?? 0) + formationBonus);
  }
  if (civ.isHuman) state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
    text: `${info.target.name} upgrade complete.`, type: 'good', q: unit.q, r: unit.r,
  });
  return { ok: true };
}

export function unitTile(state: GameState, unit: Unit): Tile | undefined {
  return getTile(state, unit.q, unit.r);
}

export function adjacentEnemy(state: GameState, unit: Unit): Unit[] {
  const tile = getTile(state, unit.q, unit.r);
  if (!tile) return [];
  const out: Unit[] = [];
  for (const n of tileNeighbors(state, tile)) {
    for (const u of unitsAt(state, n.q, n.r)) {
      if (u.owner !== unit.owner) out.push(u);
    }
  }
  return out;
}

export function moveTowards(state: GameState, unit: Unit, tq: number, tr: number): boolean {
  const path = findPath(state, unit, tq, tr, { maxCost: unit.moves });
  if (!path || path.tiles.length === 0) return false;
  return moveAlongPath(state, unit, path.tiles.slice(0, 1));
}

export function fortifyBonus(unit: Unit): number {
  return unit.fortified > 0 ? 6 : 0;
}

export function unitAtTile(state: GameState, q: number, r: number, owner?: number): Unit | undefined {
  return state.units.find((u) => u.q === q && u.r === r && (owner === undefined || u.owner === owner));
}

export function spawnNearCity(state: GameState, civ: Civ, type: string, cityId: number): Unit | null {
  const city = getCity(state, cityId);
  if (!city) return null;
  const unit = spawnUnit(state, civ.id, type, city.q, city.r);
  return unit;
}

export { UNIT_BY_ID, hasDistrict, hasResource, nearestFreeTile };
