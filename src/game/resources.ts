import { hasActiveGovernment, hasActivePolicy } from './government';
import type { Civ, GameState, UnitDef } from './types';
import { RESOURCE_BY_ID, resourceImprovementForTile } from './data/terrain';
import { UNIT_BY_ID } from './data/units';
import { gameSpeedCostMultiplier } from './speed';
import { cityBuildingIsPillaged, cityBuildings } from './yields';
import { getSuzerain, hasSuzerainBonus } from './mods';
import { hasAmaniCityStatePromotion, hasGovernorPromotion } from './governors';
import { WONDER_BY_ID } from './data/wonders';
import { goldenAgeDedicationApplies } from './dedications';
import { recordUnitFuelCO2 } from './climate';
import { gameHasExpansion, resourceRevealTech, rulesetIncludes } from './ruleset';
import { DISTRICT_BY_ID } from './data/districts';
import { BUILDING_BY_ID } from './data/buildings';

// Ordu replaces the Stable and contributes the same stockpile capacity.
const STOCKPILE_BUILDINGS = new Set(['barracks', 'basilikoiPaides', 'stable', 'armory', 'militaryAcademy', 'ordu']);

export function strategicResourceStockpileCap(state: GameState, civ: Civ): number {
  const buildings = new Set<string>();
  for (const city of state.cities) {
    if (city.owner !== civ.id) continue;
    for (const id of city.buildings) if (STOCKPILE_BUILDINGS.has(id) && !cityBuildingIsPillaged(city, id)) buildings.add(`${city.id}:${id}`);
  }
  for (const tile of state.tiles) {
    if (tile.owner !== civ.id || !tile.district?.complete) continue;
    for (const id of tile.district.buildings) {
      if (STOCKPILE_BUILDINGS.has(id) && !tile.district.pillagedBuildings?.includes(id)) {
        buildings.add(`${tile.cityId ?? `${tile.q},${tile.r}`}:${id}`);
      }
    }
  }
  // Gathering Storm England's Workshop of the World adds +10 stockpile
  // capacity for each Harbor building (scaled with game speed).
  if (civ.civ === 'england' && gameHasExpansion(state, 'gatheringStorm')) {
    const harborBuildings = new Set<string>();
    for (const city of state.cities) {
      if (city.owner !== civ.id) continue;
      for (const id of city.buildings) {
        if (BUILDING_BY_ID[id]?.district === 'harbor' && !cityBuildingIsPillaged(city, id)) harborBuildings.add(`${city.id}:${id}`);
      }
    }
    for (const tile of state.tiles) {
      if (tile.owner !== civ.id || !tile.district?.complete || tile.district.pillaged) continue;
      for (const id of tile.district.buildings) {
        if (BUILDING_BY_ID[id]?.district === 'harbor' && !tile.district.pillagedBuildings?.includes(id)) harborBuildings.add(`${tile.cityId ?? `${tile.q},${tile.r}`}:${id}`);
      }
    }
    return 50 + buildings.size * 10 + harborBuildings.size * 10 * gameSpeedCostMultiplier(state.gameSpeed);
  }
  return 50 + buildings.size * 10;
}

export function addStrategicResource(state: GameState, civ: Civ, resourceId: string, amount: number): number {
  const resource = RESOURCE_BY_ID[resourceId];
  if (resource?.kind !== 'strategic' || amount <= 0) return 0;
  const cap = strategicResourceStockpileCap(state, civ);
  const current = civ.strategicStockpile[resourceId] ?? 0;
  const added = Math.min(amount, Math.max(0, cap - current));
  civ.strategicStockpile[resourceId] = current + added;
  return added;
}

export function unitStrategicResourceCost(state: GameState, unit: UnitDef, cityId?: number, formationSize = 1): number {
  if (unit.resourceRequiredRuleset && !rulesetIncludes(state, unit.resourceRequiredRuleset)) return 0;
  // Vanilla and Rise & Fall do not consume strategic resources to train or
  // upgrade units; those profiles use improved-copy access instead.
  if (!gameHasExpansion(state, 'gatheringStorm')) return 0;
  if (!unit.resource) return 0;
  const cost = (unit.resourceCost ?? 0) * formationSize * gameSpeedCostMultiplier(state.gameSpeed);
  const discount = cityId !== undefined && hasGovernorPromotion(state, cityId, 'magnus', 'blackMarketeer') ? 80 : 0;
  return Math.round(cost * (1 - discount / 100));
}

export function canAffordUnitResource(state: GameState, civ: Civ, unit: UnitDef, cityId?: number, formationSize = 1): boolean {
  if (unit.resourceRequiredRuleset && !rulesetIncludes(state, unit.resourceRequiredRuleset)) return true;
  if (!unit.resource) return true;
  if (!gameHasExpansion(state, 'gatheringStorm')) {
    const copies = strategicResourceAccessCount(state, civ, unit.resource);
    if (copies >= 2) return true;
    if (copies < 1 || cityId === undefined) return false;
    const requiredDistrict = unit.domain === 'sea' ? 'harbor'
      : unit.district === 'aerodrome' ? 'aerodrome' : 'encampment';
    const city = state.cities.find((candidate) => candidate.id === cityId && candidate.owner === civ.id);
    if (!city) return false;
    return state.tiles.some((tile) => tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged &&
      (tile.district.type === requiredDistrict || DISTRICT_BY_ID[tile.district.type]?.replaces === requiredDistrict));
  }
  return (civ.strategicStockpile[unit.resource] ?? 0) >= unitStrategicResourceCost(state, unit, cityId, formationSize);
}

/** Strategic resource target for planning, trade reserves, and settlement site scoring. */
export function strategicResourceTargetForUnit(state: GameState, civ: Civ, unit: UnitDef): number {
  if (!unit.resource || unit.resourceRequiredRuleset && !rulesetIncludes(state, unit.resourceRequiredRuleset)) return 0;
  if (gameHasExpansion(state, 'gatheringStorm')) return Math.max(10, (unit.resourceCost ?? 1) * 2);
  const requiredDistrict = unit.domain === 'sea' ? 'harbor'
    : unit.district === 'aerodrome' ? 'aerodrome' : 'encampment';
  const hasTrainingDistrict = state.tiles.some((tile) => tile.owner === civ.id && tile.district?.complete && !tile.district.pillaged &&
    (tile.district.type === requiredDistrict || DISTRICT_BY_ID[tile.district.type]?.replaces === requiredDistrict));
  return hasTrainingDistrict ? 1 : 2;
}

/** Unit upgrades need resource access, but the Base/R&F district production gate does not apply. */
export function hasUnitUpgradeResourceAccess(state: GameState, civ: Civ, unit: UnitDef): boolean {
  if (unit.resourceRequiredRuleset && !rulesetIncludes(state, unit.resourceRequiredRuleset)) return true;
  if (!unit.resource) return true;
  return gameHasExpansion(state, 'gatheringStorm')
    ? (civ.strategicStockpile[unit.resource] ?? 0) >= unitStrategicResourceCost(state, unit)
    : strategicResourceAccessCount(state, civ, unit.resource) > 0;
}

export function spendUnitResource(
  state: GameState,
  civ: Civ,
  unit: UnitDef,
  cityId?: number,
  formationSize = 1,
  costOverride?: number,
): void {
  if (unit.resourceRequiredRuleset && !rulesetIncludes(state, unit.resourceRequiredRuleset)) return;
  if (!unit.resource) return;
  const cost = costOverride ?? unitStrategicResourceCost(state, unit, cityId, formationSize);
  civ.strategicStockpile[unit.resource] = (civ.strategicStockpile[unit.resource] ?? 0) - cost;
}

export function resourceShortagePenalty(civ: Civ, unit: UnitDef): number {
  if (!unit.resourceMaintenance) return 0;
  // Gathering Storm applies a shared -1 per unit that could not pay upkeep,
  // capped at -20; it is not the absolute size of the resource deficit.
  return Math.min(20, Math.max(0, civ.flags.strategicResourceShortagePenalty ?? 0));
}

/** GS resource nodes yield 2 units per turn while their required improvement works. */
export function strategicResourceIncome(state: GameState, civ: Civ): Map<string, number> {
  const income = new Map<string, number>();
  for (const tile of state.tiles) {
    const tileOwner = tile.owner === undefined ? undefined : state.civs.find((candidate) => candidate.id === tile.owner);
    const suzerainTile = !!tileOwner?.isCityState && getSuzerain(state, tileOwner.id) === civ.id;
    const foreignInvestorTile = !!tileOwner?.isCityState && hasAmaniCityStatePromotion(state, civ.id, tileOwner.id, 'foreignInvestor');
    if ((tile.owner !== civ.id && !suzerainTile && !foreignInvestorTile) || !tile.resource || tile.improvementPillaged) continue;
    const resource = RESOURCE_BY_ID[tile.resource];
    const revealTech = resource && resourceRevealTech(state, resource);
    if (resource?.kind !== 'strategic' || !revealTech || !civ.techs.includes(revealTech)) continue;
    const isCityCenter = state.cities.some((city) => city.q === tile.q && city.r === tile.r);
    const automaticallyExtracted = isCityCenter || !!tile.wonder || !!tile.district?.complete;
    if (resource.improvement && tile.improvement !== resourceImprovementForTile(resource, tile) && !automaticallyExtracted) continue;
    const englandMineBonus = tile.owner === civ.id && civ.civ === 'england' && tile.improvement === 'mine' &&
      (resource.id === 'iron' || resource.id === 'coal') ? 2 : 0;
    const canadaColdResourceBonus = tile.owner === civ.id && civ.civ === 'canada' &&
      ['tundra', 'snow'].includes(tile.terrain) ? (resource.extractionRate ?? 2) : 0;
    const resourceManagementBonus = tile.owner === civ.id && hasActivePolicy(civ, 'resourceManagement') &&
      (resource.id === 'aluminum' || resource.id === 'oil') &&
      tile.improvement === resourceImprovementForTile(resource, tile) ? 1 : 0;
    const equestrianOrdersBonus = tile.owner === civ.id && hasActivePolicy(civ, 'equestrianOrders') &&
      (resource.id === 'horses' || resource.id === 'iron') &&
      tile.improvement === resourceImprovementForTile(resource, tile) ? 1 : 0;
    const drillManualsBonus = tile.owner === civ.id && hasActivePolicy(civ, 'drillManuals') &&
      (resource.id === 'niter' || resource.id === 'coal') &&
      tile.improvement === resourceImprovementForTile(resource, tile) ? 1 : 0;
    const corporateLibertarianismBonus = tile.owner === civ.id && hasActiveGovernment(civ, 'corporateLibertarianism') &&
      !!resource.improvement && tile.improvement === resourceImprovementForTile(resource, tile) ? 1 : 0;
    const victorBonus = tile.cityId !== undefined && hasGovernorPromotion(state, tile.cityId, 'victor', 'defenseLogistics') ? 1 : 0;
    const baseIncome = (resource.extractionRate ?? 2) + canadaColdResourceBonus + englandMineBonus + resourceManagementBonus + equestrianOrdersBonus + drillManualsBonus + corporateLibertarianismBonus + victorBonus;
    income.set(resource.id, (income.get(resource.id) ?? 0) + baseIncome * (foreignInvestorTile && suzerainTile ? 2 : 1));
  }
  // The Grand Bazaar adds one copy of each improved Strategic Resource type
  // represented in its city, rather than multiplying duplicate copies.
  if (civ.civ === 'ottomans') for (const city of state.cities) {
    if (city.owner !== civ.id || !city.buildings.includes('grandBazaar') || cityBuildingIsPillaged(city, 'grandBazaar')) continue;
    const types = new Set(state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === civ.id && tile.resource &&
      tile.improvement && !tile.improvementPillaged && RESOURCE_BY_ID[tile.resource]?.kind === 'strategic' &&
      (!resourceRevealTech(state, RESOURCE_BY_ID[tile.resource]!) || civ.techs.includes(resourceRevealTech(state, RESOURCE_BY_ID[tile.resource]!)!)) &&
      tile.improvement === resourceImprovementForTile(RESOURCE_BY_ID[tile.resource]!, tile)).map((tile) => tile.resource!));
    for (const resourceId of types) income.set(resourceId, (income.get(resourceId) ?? 0) + 1);
  }
  if (goldenAgeDedicationApplies(civ, 'automatonWarfare')) {
    let uraniumBonus = 3;
    uraniumBonus += state.tiles.filter((tile) => tile.owner === civ.id && tile.resource === 'uranium' &&
      tile.improvement === 'mine' && !tile.improvementPillaged).length;
    income.set('uranium', (income.get('uranium') ?? 0) + uraniumBonus);
  }
  for (const tile of state.tiles) {
    if (tile.owner !== civ.id || !tile.wonder) continue;
    for (const [resourceId, amount] of Object.entries(WONDER_BY_ID[tile.wonder]?.strategicResourcePerTurn ?? {})) {
      if (amount > 0) income.set(resourceId, (income.get(resourceId) ?? 0) + amount);
    }
  }
  const hattusa = state.civs.find((cityState) => cityState.isCityState && cityState.civ === 'hattusa');
  if (hattusa && hasSuzerainBonus(state, civ.id, hattusa.id)) {
    for (const resource of Object.values(RESOURCE_BY_ID)) {
      const revealTech = resourceRevealTech(state, resource);
      if (resource.kind !== 'strategic' || !revealTech || !civ.techs.includes(revealTech)) continue;
      if (!income.has(resource.id)) income.set(resource.id, 2);
    }
  }
  // Nobel Physics prizes add permanent civilization bonuses whose eligibility
  // is checked against each current city, including cities built later.
  for (const city of state.cities) {
    if (city.owner !== civ.id) continue;
    const buildings = cityBuildings(state, city);
    const hasUniversity = buildings.some((id) => id === 'university' || BUILDING_BY_ID[id]?.replaces === 'university');
    const hasResearchLab = buildings.some((id) => id === 'researchLab' || BUILDING_BY_ID[id]?.replaces === 'researchLab');
    const bonus = (hasUniversity ? civ.flags.nobelUniversityResourceAccumulation ?? 0 : 0) +
      (hasResearchLab ? civ.flags.nobelResearchLabResourceAccumulation ?? 0 : 0);
    if (bonus <= 0) continue;
    for (const resource of Object.values(RESOURCE_BY_ID)) {
      const revealTech = resourceRevealTech(state, resource);
      if (resource.kind !== 'strategic' || !revealTech || !civ.techs.includes(revealTech)) continue;
      income.set(resource.id, (income.get(resource.id) ?? 0) + bonus);
    }
  }
  return income;
}

export function processStrategicResourceIncome(state: GameState, civ: Civ): void {
  if (!gameHasExpansion(state, 'gatheringStorm')) return;
  for (const [resourceId, amount] of strategicResourceIncome(state, civ)) addStrategicResource(state, civ, resourceId, amount);
}

/** Base/R&F strategic access is the number of improved, revealed copies. */
export function strategicResourceAccessCount(state: GameState, civ: Civ, resourceId: string): number {
  const resource = RESOURCE_BY_ID[resourceId];
  const revealTech = resource && resourceRevealTech(state, resource);
  if (resource?.kind !== 'strategic' || revealTech && !civ.techs.includes(revealTech)) return 0;
  const ownedCopies = state.tiles.filter((tile) => {
    const owner = tile.owner === undefined ? undefined : state.civs.find((candidate) => candidate.id === tile.owner);
    const cityStateAccess = !!owner?.isCityState && getSuzerain(state, owner.id) === civ.id;
    if ((tile.owner !== civ.id && !cityStateAccess) || tile.resource !== resourceId || tile.improvementPillaged) return false;
    const automatic = !!tile.wonder || !!tile.district?.complete || state.cities.some((city) => city.q === tile.q && city.r === tile.r);
    return automatic || !resource.improvement || tile.improvement === resourceImprovementForTile(resource, tile);
  }).length;
  let tradedCopies = 0;
  for (const deal of state.strategicResourceAccessDeals ?? []) {
    if (deal.resourceId !== resourceId || deal.turnsRemaining <= 0) continue;
    const partnerId = deal.sellerId === civ.id ? deal.buyerId : deal.buyerId === civ.id ? deal.sellerId : undefined;
    if (partnerId === undefined || civ.diplomacy[partnerId]?.war) continue;
    if (deal.buyerId === civ.id) tradedCopies += deal.amount;
    if (deal.sellerId === civ.id) tradedCopies -= deal.amount;
  }
  return Math.max(0, ownedCopies + tradedCopies);
}

export function processStrategicResourceMaintenance(state: GameState, civ: Civ): void {
  if (!gameHasExpansion(state, 'gatheringStorm')) {
    delete civ.flags.strategicResourceShortagePenalty;
    return;
  }
  const upkeep = new Map<string, number>();
  const available = new Map(Object.entries(civ.strategicStockpile));
  let unpaidUnits = 0;
  for (const unit of state.units) {
    if (unit.owner !== civ.id || unit.greatPersonNoResourceMaintenance || unit.noResourceMaintenance) continue;
    const requirement = UNIT_BY_ID[unit.type]?.resourceMaintenance;
    if (!requirement || requirement.amount <= 0) continue;
    const remaining = available.get(requirement.resource) ?? 0;
    if (remaining < requirement.amount) unpaidUnits++;
    available.set(requirement.resource, remaining - requirement.amount);
    upkeep.set(requirement.resource, (upkeep.get(requirement.resource) ?? 0) + requirement.amount);
  }
  for (const [resourceId, amount] of upkeep) {
    civ.strategicStockpile[resourceId] = (civ.strategicStockpile[resourceId] ?? 0) - amount;
    recordUnitFuelCO2(civ, resourceId, amount);
  }
  civ.flags.strategicResourceShortagePenalty = Math.min(20, unpaidUnits);
}
