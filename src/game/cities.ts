import { hasActiveGovernment, hasActivePolicy } from './government';
import type {
  BuildingDef, City, Civ, DistrictType, GameState, ProductionItem, Tile, Unit, UnitDef, WonderDef, Yields,
} from './types';
import { emptyYields, eraIndex, tileKey, updateRoadTerritoryTier } from './types';
import { HEX_DIRS, hexDistance, hexSpiral } from './hex';
import { claimNextBorderTile } from './borders';
import { gameSpeedCostMultiplier } from './speed';
import { progressCityStateQuests } from './cityStateQuests';
import { outerDefenseHp, outerDefenseMaxHp } from './cityDefense';
import { canAffordUnitResource, hasUnitUpgradeResourceAccess, spendUnitResource, strategicResourceAccessCount,
  strategicResourceTargetForUnit, unitStrategicResourceCost } from './resources';
import { CIV_BY_ID } from './data/civs';
import { cityCoastalLowlandCount, floodBarrierProductionCost, recordFeatureRemovalForClimate, recaptureCarbon, restoreFloodedCityTiles } from './climate';
import { UNIT_BY_ID, unitReplacementForRuleset, unitUpgradeTargetId, UNITS } from './data/units';
import { BUILDING_BY_ID, BUILDINGS } from './data/buildings';
import { DISTRICT_BY_ID, DISTRICT_BUILD_ORDER, DISTRICTS, SPECIALTY_DISTRICT_TYPES } from './data/districts';
import { WONDER_BY_ID, WONDERS } from './data/wonders';
import { PROJECT_BY_ID, PROJECTS } from './data/projects';
import { TECH_BY_ID } from './data/techs';
import { CIVIC_BY_ID } from './data/civics';
import { BELIEF_BY_ID } from './data/religions';
import { formationProductionBlocker } from './formations';
import { IMPROVEMENT_BY_ID, RESOURCE_BY_ID } from './data/terrain';
import { DIFFICULTY_BY_ID } from './data/cityStates';
import { GOVERNMENT_BY_ID } from './data/governments';
import { contentPackIncludes, gameHasExpansion, resourceRevealTech, rulesetIncludes, rulesetLabel, unitRequiredCivic, unitRequiredTech } from './ruleset';
import { createSpy, spyCapacity } from './espionage';
import { civMods, cityStateProductionBonus, hasSuzerainBonus } from './mods';
import { netLuxuryCopies } from './luxuryDeals';
import { cityBuildingIsPillaged, cityBuildings, cityStats, districtAdjacencyYields, tileYields, tileYieldScore } from './yields';
import type { CityStats } from './yields';
import { spreadReligion } from './religion';
import { addEraScore, combinedTreeProgress, completeTech, processResearch, techTreeProgress } from './research';
import { checkFullyDevelopedEncampmentMoment, checkLargestCivilizationMoment } from './moments';
import { allianceAgreement, clearAllianceAgreements } from './alliances';
import { adjustGrievances, ensureDiplomacy, restoreLiberatedCityState, syncSuzerainWars } from './diplomacy';
import { hasGovernorPromotion } from './governors';
import { tileAppeal } from './appeal';
import { grantChinaWonderBoosts, grantEraCivicBoost, grantEraTechBoosts, grantRandomFreeCivics, grantRandomFreeTechs, grantVillageBoost, scanBoosts, triggerBoost, triggerForeignContinentAerodromeBoost } from './boosts';
import {
  cityAt, getCiv, getCity, getTile, hasCivic, hasTech, isImpassable, isTileInEnemyZoneOfControl, isWater,
  isAtWar, nearestCityRefuge, riverBetween, damRiverId, tileDistance, tileNeighbors, tileNeighborsIncludingUndefined,
} from './map';
import { findUnitSpawnTile, grantFreeUnitOrQueue, spawnUnit } from './spawn';
import { addPopulationReligiousPressure, cityFollowerBeliefReligions, religionCapacity, synchronizeCityReligion, transferStoredRelicOwnership } from './religion';
import { addGreatPersonPoints } from './greatPersonPoints';
import { currentGreatPersonOffer } from './greatPersonOffers';
import { grantArabiaLastProphetIfEligible } from './greatPeople';
import { grantSwedenGreatPersonFavor } from './diplomaticFavor';
import { founderBeliefReligions } from './beliefAccess';
import { connectRomanCityToCapital, tradeRouteCapacity } from './trade';
import { archaeologicalMuseumCapacity, refreshGreatWorkCounts } from './greatWorks';
import { updateWarWearinessAmenities } from './warWeariness';
import { goldenAgeDedicationApplies, normalAgeDedicationApplies } from './dedications';
import { RNG } from './rng';
import { availableAircraftBase } from './aircraft';

export function canFoundCity(state: GameState, ownerId: number, q: number, r: number): { ok: boolean; reason?: string } {
  const owner = getCiv(state, ownerId);
  if (hasActivePolicy(owner, 'isolationism')) return { ok: false, reason: 'Isolationism prevents founding new cities.' };
  const tile = getTile(state, q, r);
  if (!tile) return { ok: false, reason: 'Invalid tile.' };
  if (tile.terrain === 'mountain') return { ok: false, reason: 'Cannot found a city on a mountain.' };
  if (isWater(tile)) return { ok: false, reason: 'Cannot found a city on water.' };
  if (tile.feature === 'oasis') return { ok: false, reason: 'Cannot found a city on an Oasis.' };
  if (tile.naturalWonder) return { ok: false, reason: 'Cannot found a city on a Natural Wonder.' };
  if (tile.district || tile.wonder || tile.nationalParkId !== undefined) return { ok: false, reason: 'Cannot found a city on a district, Wonder, or National Park.' };
  if (cityAt(state, q, r)) return { ok: false, reason: 'There is already a city here.' };
  if (tile.owner !== undefined && tile.owner !== ownerId) {
    return { ok: false, reason: 'Cannot found a city in another civilization’s territory.' };
  }
  if (tileNeighbors(state, tile).some((neighbor) => neighbor.owner !== undefined && neighbor.owner !== ownerId)) {
    return { ok: false, reason: 'Cannot found a city adjacent to another civilization’s territory.' };
  }
  for (const c of state.cities) {
    const t = getTile(state, c.q, c.r);
    if (!t) continue;
    const distance = tileDistance(tile, t);
    // City-spacing rules can only reject a city less than four hexes away.
    // Avoid building/checking landmass connectivity for distant cities.
    if (distance >= 4) continue;
    const minimumDistance = sameLandmass(state, tile, t) ? 4 : 3;
    if (distance < minimumDistance) {
      return { ok: false, reason: `Cities must be at least ${minimumDistance} tiles apart.` };
    }
  }
  return { ok: true };
}

/** Civ VI relaxes city spacing only when the two centers are on separate landmasses. */
const landmassCache = new WeakMap<GameState, { turn: number; tiles: Tile[]; components: Map<string, number> }>();

function sameLandmass(state: GameState, start: Tile, target: Tile): boolean {
  if (isWater(start) || isWater(target)) return false;
  let cached = landmassCache.get(state);
  if (!cached || cached.turn !== state.turn || cached.tiles !== state.tiles) {
    const components = new Map<string, number>();
    let component = 0;
    for (const tile of state.tiles) {
      const tileId = tileKey(tile.q, tile.r);
      if (isWater(tile) || components.has(tileId)) continue;
      component += 1;
      components.set(tileId, component);
      const queue = [tile];
      for (let index = 0; index < queue.length; index++) {
        for (const neighbor of tileNeighbors(state, queue[index])) {
          const neighborId = tileKey(neighbor.q, neighbor.r);
          if (isWater(neighbor) || components.has(neighborId)) continue;
          components.set(neighborId, component);
          queue.push(neighbor);
        }
      }
    }
    cached = { turn: state.turn, tiles: state.tiles, components };
    landmassCache.set(state, cached);
  }
  return cached.components.get(tileKey(start.q, start.r)) !== undefined &&
    cached.components.get(tileKey(start.q, start.r)) === cached.components.get(tileKey(target.q, target.r));
}

export function claimInitialCityTiles(state: GameState, city: City): void {
  const center = getTile(state, city.q, city.r);
  if (!center) return;
  center.owner = city.owner;
  updateRoadTerritoryTier(center, getCiv(state, city.owner)?.civ === 'persia');
  center.cityId = city.id;
  const alreadyClaimed = state.tiles.filter((tile) =>
    tile.cityId === city.id && (tile.q !== city.q || tile.r !== city.r) &&
    tileDistance(tile, center) <= 3,
  ).length;
  let claimed = alreadyClaimed;
  const isRussia = getCiv(state, city.owner)?.civ === 'russia';
  const targetClaims = 6 + (isRussia ? 5 : 0);
  for (const pos of hexSpiral(city.q, city.r, 3).slice(1)) {
    if (claimed >= targetClaims) break;
    const tile = getTile(state, pos.q, pos.r);
    if (!tile || tile.owner !== undefined || tile.cityId !== undefined || cityAt(state, tile.q, tile.r)) continue;
    // In the base game a new city starts by claiming the six adjacent plots.
    // The old radius-three loop spilled into distant land whenever an adjacent
    // plot was already owned, making a fresh settlement look much larger than
    // it should. Russia's five Mother Russia bonus plots may extend beyond
    // that first ring.
    if (!isRussia && tileDistance(tile, center) !== 1) continue;
    tile.owner = city.owner;
    updateRoadTerritoryTier(tile, getCiv(state, city.owner)?.civ === 'persia');
    tile.cityId = city.id;
    claimed++;
  }
}

export function foundCity(state: GameState, unit: Unit): City | null {
  const civ = getCiv(state, unit.owner);
  if (!civ) return null;
  const check = canFoundCity(state, unit.owner, unit.q, unit.r);
  if (!check.ok) return null;
  const tile = getTile(state, unit.q, unit.r);
  if (!tile) return null;
  const centerBonusResource = tile.resource ? RESOURCE_BY_ID[tile.resource] : undefined;
  const centerBonusResourceYields = centerBonusResource?.kind === 'bonus'
    ? { ...centerBonusResource.yields }
    : undefined;
  // The bonus resource is removed from the City Center tile below, so carry
  // Ptolemaic Cleopatra's Floodplain-resource yield with the retained resource
  // yield just as tileYields would while the resource remains on the map.
  if (centerBonusResourceYields && tile.feature === 'floodplains' &&
      civ.civ === 'egypt' && civ.leaderVariantId === 'cleopatraPtolemaic') {
    centerBonusResourceYields.food = (centerBonusResourceYields.food ?? 0) + 1;
    centerBonusResourceYields.culture = (centerBonusResourceYields.culture ?? 0) + 1;
  }
  // Settling removes removable features and improvements without Builder
  // harvest yields. Floodplains and Gathering Storm Geothermal Fissures remain
  // beneath the City Center and keep their tile yields and adjacency effects.
  const featurePersistsUnderCity = tile.feature === 'floodplains' ||
    (gameHasExpansion(state, 'gatheringStorm') && tile.feature === 'geothermalFissure');
  if (!featurePersistsUnderCity) {
    recordFeatureRemovalForClimate(state, tile.feature);
    tile.feature = undefined;
  }
  tile.woodsOldGrowth = false;
  if (centerBonusResource?.kind === 'bonus') tile.resource = undefined;
  tile.improvement = undefined;
  tile.improvementPillaged = false;
  const def = CIV_BY_ID[civ.civ];
  const existing = state.cities.filter((c) => c.owner === civ.id);
  const usedNames = new Set(state.cities.map((c) => c.name));
  let name = def?.cityNames.find((n) => !usedNames.has(n));
  if (!name) name = `${def?.adjective ?? 'New'} City ${existing.length + 1}`;
  const isCapital = !state.cities.some((c) => c.owner === civ.id && c.isCapital);
  const currentCapital = existing.find((ownedCity) => ownedCity.isCapital);
  const currentCapitalTile = currentCapital ? getTile(state, currentCapital.q, currentCapital.r) : undefined;
  const settledOnOtherContinent = !!currentCapitalTile && currentCapitalTile.continent !== tile.continent;
  const originalSpanishCapital = civ.civ === 'spain'
    ? state.cities.find((ownedCity) => ownedCity.originalOwner === civ.id && ownedCity.originalCapital)
    : undefined;
  const spanishForeignContinent = !!originalSpanishCapital &&
    getTile(state, originalSpanishCapital.q, originalSpanishCapital.r)?.continent !== tile.continent;
  const city: City = {
    id: state.nextCityId++,
    name,
    owner: civ.id,
    q: tile.q,
    r: tile.r,
    pop: 1 + (settledOnOtherContinent && goldenAgeDedicationApplies(civ, 'hicSuntDracones') ? 3 : 0),
    ...(centerBonusResourceYields ? { centerBonusResourceYields } : {}),
    food: 0,
    production: [],
    buildings: [],
    hp: 200,
    wallHp: 0,
    walls: 0,
    urbanDefenseHp: hasTech(civ, 'steel') ? 400 : undefined,
    cityAttackUsed: false,
    isCapital,
    originalOwner: civ.id,
    originalCapital: isCapital,
    foundedTurn: state.turn,
    focus: 'balanced',
    cultureStored: 0,
    cultureThreshold: 10 * gameSpeedCostMultiplier(state.gameSpeed),
    culturePlotsAcquired: 0,
    religion: null,
    pressure: { atheism: 50 },
    ...(spanishForeignContinent ? { spainForeignContinent: true } : {}),
    lastYields: emptyYields(),
    foodSurplus: 0,
    turnsToGrow: 0,
    tradingPostOwners: civ.civ === 'rome' ? [civ.id] : [],
  };
  const colonizationReligion = founderBeliefReligions(state, civ)
    .find((religion) => religion.beliefs.includes('religiousColonization'));
  const civReligionCityCount = state.cities.filter((ownedCity) => ownedCity.owner === civ.id).length;
  const civReligionCityCountFollowing = colonizationReligion
    ? state.cities.filter((ownedCity) => ownedCity.owner === civ.id && ownedCity.religion === colonizationReligion.id).length : 0;
  if (colonizationReligion && civReligionCityCountFollowing > civReligionCityCount / 2) {
    city.religion = colonizationReligion.id;
    city.pressure = { atheism: 0, [String(colonizationReligion.id)]: 200 };
  }
  if (civ.civ === 'rome' && civ.leader === 'Trajan') city.buildings.push('monument');
  if (civ.civ === 'maori' && existing.length === 0) city.pop += 1;
  if (isCapital) {
    city.buildings.push('palace');
    tile.owner = civ.id;
    updateRoadTerritoryTier(tile, civ.civ === 'persia');
    tile.cityId = city.id;
  }
  const nearbyRivalCities = state.cities.filter((other) => {
    const rival = getCiv(state, other.owner);
    return rival?.alive && !rival.isCityState && rival.id !== civ.id &&
      hexDistance(other.q, other.r, city.q, city.r) <= 5;
  });
  state.cities.push(city);
  // A nearby settlement causes the rival leader to object. This project does
  // not yet model the native promise/accept/refuse dialogue, so record the
  // diplomatic disapproval and surface the warning directly.
  const warnedRivals = new Set<number>();
  for (const nearbyCity of nearbyRivalCities) {
    const rival = getCiv(state, nearbyCity.owner);
    if (!rival?.alive || warnedRivals.has(rival.id)) continue;
    const relation = ensureDiplomacy(rival, civ.id);
    if (!relation.met || relation.war) continue;
    warnedRivals.add(rival.id);
    relation.attitude -= 12;
    if (rival.isHuman) {
      state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: rival.id,
        text: `${civ.leader} has settled ${name} too close to your borders.`,
        type: 'diplo', q: city.q, r: city.r,
      });
    } else if (civ.isHuman) {
      state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `${rival.leader} warns that ${name} is too close to their borders.`,
        type: 'diplo', q: city.q, r: city.r,
      });
    }
  }
  if (civ.isHuman) city.production = [];
  claimInitialCityTiles(state, city);
  if (civ.civ === 'maya' && !isCapital && currentCapitalTile &&
      tileDistance(tile, currentCapitalTile) <= 6) {
    grantFreeUnitOrQueue(state, civ.id, 'builder', tile.q, tile.r);
  }
  if (civ.civ === 'maori' && existing.length === 0) grantFreeUnitOrQueue(state, civ.id, 'builder', tile.q, tile.r);
  connectRomanCityToCapital(state, civ, city);
  if (civ.civ === 'england' && !civ.leaderVariantId) {
    // Pax Britannica compares colonies with England's home continent, which
    // remains the original Capital's continent if the Capital later moves.
    const homeCapital = state.cities.find((owned) => owned.originalOwner === civ.id && owned.originalCapital);
    const homeCapitalTile = homeCapital ? getTile(state, homeCapital.q, homeCapital.r) : undefined;
    const continentKey = `england:colonizedContinent:${tile.continent}`;
    if (homeCapitalTile && tile.continent !== homeCapitalTile.continent && !civ.flags[continentKey]) {
      civ.flags[continentKey] = 1;
      civ.bonusMods.tradeRoutes = (civ.bonusMods.tradeRoutes ?? 0) + 1;
      const melee = availableUnitsForCiv(state, civ)
        .filter((unit) => unit.class === 'melee' && unit.domain === 'land')
        .sort((a, b) => (b.strength ?? 0) - (a.strength ?? 0))[0];
      if (melee) grantFreeUnitOrQueue(state, civ.id, melee.id, city.q, city.r);
    }
  }
  state.units = state.units.filter((u) => u.id !== unit.id);
  if (city.spainForeignContinent) grantFreeUnitOrQueue(state, civ.id, 'builder', city.q, city.r);
  if (state.cities.some((owned) => owned.owner === civ.id && cityBuildings(state, owned).includes('ancestralHall'))) {
    grantFreeUnitOrQueue(state, civ.id, 'builder', city.q, city.r);
  }
  civ.flags['citiesFounded'] = (civ.flags['citiesFounded'] ?? 0) + 1;
  if (!civ.isHuman && !civ.isCityState) {
    const difficulty = DIFFICULTY_BY_ID[state.difficulty];
    const totalBonusSettlers = Math.max(0, (difficulty?.aiStartingSettlers ?? 1) - 1);
    let granted = civ.flags['difficultySettlersGranted'] ?? 0;
    // GS grants the extra AI Settlers as it founds its first cities: one on
    // the first settlement for Emperor and Immortal, and one each on the
    // first two settlements for Deity.
    if (granted < totalBonusSettlers && spawnUnit(state, civ.id, 'settler', city.q, city.r)) {
      civ.flags['difficultySettlersGranted'] = ++granted;
    }
    const bonusBuilders = difficulty?.aiBuildersOnCityFound ?? 0;
    let cityBuildersGranted = civ.flags['difficultyCityBuildersGranted'] ?? 0;
    if (cityBuildersGranted < bonusBuilders && spawnUnit(state, civ.id, 'builder', city.q, city.r)) {
      cityBuildersGranted += 1;
      civ.flags['difficultyCityBuildersGranted'] = cityBuildersGranted;
    }
  }
  state.stats.citiesFounded++;
  const priorCities = state.cities.filter((other) => other.id !== city.id);
  // The moment tracks continents this civilization has settled historically,
  // not continents occupied by rivals or cities it merely captured.
  const settledOnNewContinent = !priorCities.some((other) => other.originalOwner === civ.id &&
    getTile(state, other.q, other.r)?.continent === tile.continent);
  if (settledOnNewContinent) addEraScore(state, civ, 2, 'Founded the first city on a continent');
  if (!civ.isCityState && state.tiles.some((wonderTile) => wonderTile.naturalWonder &&
    hexDistance(wonderTile.q, wonderTile.r, tile.q, tile.r) <= 2)) {
    addEraScore(state, civ, 3, 'Founded a city within 2 tiles of a Natural Wonder');
  }
  if (!civ.isCityState && state.tiles.some((riverTile) => riverTile.feature === 'floodplains' &&
    hexDistance(riverTile.q, riverTile.r, tile.q, tile.r) <= 2)) {
    addEraScore(state, civ, 1, 'Founded a city within 2 tiles of a floodable river');
  }
  checkLargestCivilizationMoment(state, civ);
  if (!civ.isCityState && priorCities.some((other) => {
    const rival = getCiv(state, other.owner);
    return rival?.alive && !rival.isCityState && other.owner !== civ.id &&
      hexDistance(other.q, other.r, tile.q, tile.r) <= 5;
  })) {
    addEraScore(state, civ, 1, 'Settled near another civilization');
  }
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `${name} founded${isCapital ? ' — your capital' : ''}.`, type: 'city', q: tile.q, r: tile.r,
    });
  }
  scanBoosts(state, civ.id);
  triggerBoost(state, civ.id, 'cities:2');
  if (tileNeighbors(state, tile).some((neighbor) => neighbor.terrain === 'coast' || neighbor.terrain === 'ocean')) {
    triggerBoost(state, civ.id, 'coastalCity');
  }
  return city;
}

export function tileOwnedByCity(state: GameState, city: City, tile: Tile): boolean {
  return tile.cityId === city.id && tile.owner === city.owner;
}

/** Civ VI city-management tile transfer rules, shared by UI and game actions. */
export function cityTileSwapBlocker(state: GameState, receivingCity: City, tile: Tile): string | undefined {
  const sourceCity = tile.cityId === undefined ? undefined : getCity(state, tile.cityId);
  if (!sourceCity || sourceCity.id === receivingCity.id || sourceCity.owner !== receivingCity.owner || tile.owner !== receivingCity.owner) {
    return 'Only a tile owned by another city in the same civilization can be swapped.';
  }
  if (hexDistance(receivingCity.q, receivingCity.r, tile.q, tile.r) > 3) {
    return 'The tile must be within three hexes of the receiving City Center.';
  }
  if (state.cities.some((city) => city.q === tile.q && city.r === tile.r)) {
    return 'City Center tiles cannot be swapped.';
  }
  if (state.cities.some((city) => hexDistance(city.q, city.r, tile.q, tile.r) === 1)) {
    return 'Tiles adjacent to a City Center cannot be swapped.';
  }
  if (tile.district || tile.wonder || ['iceHockeyRink', 'openAirMuseum', 'golfCourse'].includes(tile.improvement ?? '')) {
    return 'Tiles with Districts, Wonders, Ice Hockey Rinks, Open-Air Museums, or Golf Courses cannot be swapped.';
  }
  return undefined;
}

export function swapCityTileOwnership(state: GameState, receivingCity: City, tile: Tile): { ok: boolean; reason?: string } {
  const blocker = cityTileSwapBlocker(state, receivingCity, tile);
  if (blocker) return { ok: false, reason: blocker };
  const sourceCity = getCity(state, tile.cityId!);
  const key = tileKey(tile.q, tile.r);
  sourceCity!.workedTileLocks = (sourceCity!.workedTileLocks ?? []).filter((entry) => entry !== key);
  receivingCity.workedTileLocks = (receivingCity.workedTileLocks ?? []).filter((entry) => entry !== key);
  tile.cityId = receivingCity.id;
  return { ok: true };
}

export function cityTilePurchaseCost(state: GameState, city: City, tile: Tile): number {
  const civ = getCiv(state, city.owner);
  const center = getTile(state, city.q, city.r);
  if (!civ || !center) return 0;
  const gameProgressPct = Math.floor(100 * combinedTreeProgress(state, civ));
  const standardBase = Math.max(5, tileDistance(center, tile) * 25);
  const progressed = standardBase * (1 + 4 * gameProgressPct / 100);
  const discount = (civMods(state, civ).tilePurchaseDiscount ?? 0) +
    (civ.civ === 'canada' && ['tundra', 'snow'].includes(tile.terrain) ? 50 : 0);
  return Math.max(5, Math.floor(progressed * gameSpeedCostMultiplier(state.gameSpeed) * (1 - discount / 100) / 5) * 5);
}

export function cityTilePurchaseBlocker(state: GameState, city: City, tile: Tile): string | undefined {
  const center = getTile(state, city.q, city.r);
  if (!center) return 'City Center is missing.';
  if (tile.owner !== undefined) return 'This tile is already owned.';
  if (tile.cityId !== undefined || cityAt(state, tile.q, tile.r)) return 'This tile is already assigned to a city.';
  if (tileDistance(center, tile) < 1 || tileDistance(center, tile) > 3) return 'Tiles can only be purchased within three hexes of the City Center.';
  if (!tileNeighbors(state, tile).some((neighbor) => neighbor.cityId === city.id && neighbor.owner === city.owner)) {
    return 'The tile must border this city’s current territory.';
  }
  return undefined;
}

export function purchaseCityTile(state: GameState, city: City, tile: Tile): { ok: boolean; reason?: string } {
  const blocker = cityTilePurchaseBlocker(state, city, tile);
  if (blocker) return { ok: false, reason: blocker };
  const civ = getCiv(state, city.owner);
  if (!civ) return { ok: false, reason: 'No civilization owns this city.' };
  const cost = cityTilePurchaseCost(state, city, tile);
  if (civ.gold < cost) return { ok: false, reason: `Need ${cost} Gold to purchase this tile.` };
  civ.gold -= cost;
  claimTile(state, city, tile);
  // A bought plot advances the same next-plot culture cost as a natural
  // border expansion, while retaining all culture already stored.
  city.culturePlotsAcquired = (city.culturePlotsAcquired ?? 0) + 1;
  city.cultureThreshold = nextCultureBorderCost(state, city);
  return { ok: true };
}

function claimTile(state: GameState, city: City, tile: Tile): void {
  tile.owner = city.owner;
  updateRoadTerritoryTier(tile, getCiv(state, city.owner)?.civ === 'persia');
  tile.cityId = city.id;
}

function removeForeignUniqueImprovement(tile: Tile, newOwner: Civ): void {
  // Qhapaq Ñan survives a territory transfer; the new territory owner
  // controls it, while neutral portals retain their builder as controller.
  if (tile.improvement === 'qhapaqNan') return;
  const improvement = tile.improvement ? IMPROVEMENT_BY_ID[tile.improvement] : undefined;
  if (!improvement?.uniqueTo || improvement.uniqueTo === newOwner.civ) return;
  tile.improvement = undefined;
  tile.improvementOwner = undefined;
  tile.improvementPillaged = undefined;
}

export function removeFeitoria(tile: Tile): void {
  if (tile.improvement !== 'feitoria') return;
  tile.improvement = undefined;
  tile.improvementOwner = undefined;
  tile.improvementPillaged = undefined;
}

export function cultureBombAroundDistrict(state: GameState, city: City, districtTile: Tile): number {
  return cultureBombAroundTile(state, city.owner, districtTile);
}

export function cultureBombAroundTile(state: GameState, ownerId: number, sourceTile: Tile, unownedOnly = false): number {
  const sourceCity = sourceTile.cityId === undefined ? undefined : getCity(state, sourceTile.cityId);
  if (!sourceCity || sourceCity.owner !== ownerId) return 0;
  const owner = getCiv(state, ownerId);
  if (!owner) return 0;
  const candidates = tileNeighbors(state, sourceTile).filter((tile) =>
    tile.owner !== ownerId &&
    (!unownedOnly || tile.owner === undefined) &&
    tile.nationalParkId === undefined &&
    hexDistance(sourceCity.q, sourceCity.r, tile.q, tile.r) <= 3 &&
    (!tile.district || !tile.district.complete) && !tile.wonder &&
    !state.cities.some((candidate) => candidate.q === tile.q && candidate.r === tile.r));
  const affectedCityIds = new Set<number>();
  for (const tile of candidates) {
    const previousCity = state.cities.find((candidate) => candidate.id === tile.cityId);
    if (previousCity && previousCity.owner !== ownerId) affectedCityIds.add(previousCity.id);
    if (previousCity && previousCity.id !== sourceTile.cityId) {
      previousCity.workedTileLocks = (previousCity.workedTileLocks ?? []).filter((key) => key !== `${tile.q},${tile.r}`);
    }
    if (tile.district && !tile.district.complete) {
      // An unfinished district can be flipped by a Culture Bomb; its invested
      // Production is lost along with the construction site.
      tile.district = undefined;
    }
    cancelPlacedConstructionAtTile(state, tile);
    if (tile.owner !== ownerId) removeForeignUniqueImprovement(tile, owner);
    tile.owner = ownerId;
    updateRoadTerritoryTier(tile, owner.civ === 'persia');
    tile.cityId = sourceTile.cityId;
  }
  // The April 2021 balance update changed Jadwiga's Culture Bomb conversion
  // from Poland's founded Religion to the Religion followed by a majority of
  // Polish cities. The older Civilopedia text still describes the old rule.
  const polishCities = owner?.civ === 'poland' ? state.cities.filter((city) => city.owner === ownerId) : [];
  const polishReligionCounts = new Map<number, number>();
  for (const city of polishCities) {
    if (city.religion !== null) polishReligionCounts.set(city.religion, (polishReligionCounts.get(city.religion) ?? 0) + 1);
  }
  const majorityReligionId = [...polishReligionCounts].find(([, count]) => count > polishCities.length / 2)?.[0];
  if (majorityReligionId !== undefined) for (const cityId of affectedCityIds) {
    const city = state.cities.find((candidate) => candidate.id === cityId);
    if (!city) continue;
    const totalPressure = Object.values(city.pressure).reduce((sum, pressure) => sum + pressure, 0);
    // Jadwiga's Culture Bomb is a direct city-conversion ability, separate
    // from religious pressure spread. Treat it as overriding Citadel of God;
    // the native interaction remains unverified in a reference executable.
    spreadReligion(state, majorityReligionId, city, totalPressure + 1, true);
  }
  return candidates.length;
}

function cancelPlacedConstructionAtTile(state: GameState, tile: Tile): void {
  for (const city of state.cities) {
    const atTile = (item: ProductionItem) =>
      (item.kind === 'district' || item.kind === 'wonder') && item.q === tile.q && item.r === tile.r;
    city.production = city.production.filter((item) => !atTile(item));
    if (city.productionBank) {
      city.productionBank = city.productionBank.filter((item) => !atTile(item));
      if (!city.productionBank.length) city.productionBank = undefined;
    }
  }
}


function nextCultureBorderCost(state: GameState, city: City): number {
  const acquired = Math.max(0, city.culturePlotsAcquired ?? 0);
  const standardCost = acquired === 0 ? 10 : 10 + Math.pow(6 * acquired, 1.3);
  return Math.max(1, standardCost * gameSpeedCostMultiplier(state.gameSpeed));
}

export function expandBorders(state: GameState, city: City): boolean {
  const civ = getCiv(state, city.owner);
  if (!civ) return false;
  const mods = civMods(state, civ);
  let guard = 0;
  let expanded = false;
  city.cultureThreshold = nextCultureBorderCost(state, city);
  while (city.cultureStored >= city.cultureThreshold && guard++ < 20) {
    const chosen = claimNextBorderTile(state, city);
    if (!chosen) break;
    expanded = true;
    city.cultureStored -= city.cultureThreshold;
    city.culturePlotsAcquired = (city.culturePlotsAcquired ?? 0) + 1;
    city.cultureThreshold = nextCultureBorderCost(state, city);
    if (civ.isHuman) {
      state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `${city.name}'s borders expand.`, type: 'city', q: chosen.q, r: chosen.r,
      });
    }
  }
  // culture growth modifier is applied when adding culture in processCity.
  void mods;
  return expanded;
}

function districtTreeProgress(state: GameState, civ: Civ): number {
  const progress = combinedTreeProgress(state, civ);
  return Math.floor(progress * 100) / 100;
}

function districtCostScale(state: GameState, city: City, item: ProductionItem, def: NonNullable<typeof DISTRICT_BY_ID[DistrictType]>): number {
  const civ = getCiv(state, city.owner);
  if (!civ || def.costProgression === 'none' || !def.costProgression) return 1;
  const progress = districtTreeProgress(state, civ);
  if (def.costProgression === 'game') {
    return 1 + ((def.costProgressionParam ?? 1000) / 100 - 1) * progress;
  }

  // Specialty-district costs scale with the farther-progressed tree. The
  // under-average discount is available only after completing at least as many
  // specialty districts as unlocked types; compare this type's current placed
  // count (not the count after placing the candidate) with the completed average.
  const unlockedTypes = DISTRICTS.filter((district) => district.costProgression === 'tree'
    && rulesetIncludes(state, district.requiresRuleset) && contentPackIncludes(state, district.requiresContentPack)
    && (!district.uniqueTo || district.uniqueTo === civ.civ)
    && !DISTRICTS.some((replacement) => replacement.uniqueTo === civ.civ && replacement.replaces === district.id)
    && (!district.tech || hasTech(civ, district.tech))
    && (!district.civic || hasCivic(civ, district.civic))).length;
  const completed = state.tiles.filter((tile) => {
    if (!tile.district?.complete || tile.owner !== civ.id) return false;
    const district = DISTRICT_BY_ID[tile.district.type];
    return district?.costProgression === 'tree'
      && rulesetIncludes(state, district.requiresRuleset) && contentPackIncludes(state, district.requiresContentPack)
      && (!district.tech || hasTech(civ, district.tech))
      && (!district.civic || hasCivic(civ, district.civic));
  });
  const averageCompletedPerUnlockedType = unlockedTypes ? completed.length / unlockedTypes : 0;
  const districtClass = (id: string): string => DISTRICT_BY_ID[id as DistrictType]?.replaces ?? id;
  const targetDistrictClass = districtClass(item.id);
  let existingTypeCount = completed.filter((tile) => tile.district &&
    districtClass(tile.district.type) === targetDistrictClass).length;
  for (const ownedCity of state.cities) {
    if (ownedCity.owner !== civ.id) continue;
    existingTypeCount += ownedCity.production.filter((order) => order.kind === 'district' &&
      districtClass(order.id) === targetDistrictClass).length;
  }
  const underAverage = unlockedTypes > 0 && completed.length >= unlockedTypes &&
    existingTypeCount < averageCompletedPerUnlockedType;
  const discount = underAverage ? (def.costProgressionParam ?? 40) / 100 : 0;
  return (1 + 9 * progress) * (1 - discount);
}

export function productionCost(state: GameState, city: City, item: ProductionItem): number {
  if (item.kind === 'district' && item.lockedCost !== undefined) return item.lockedCost;
  const civ = getCiv(state, city.owner);
  let base = 0;
  if (item.kind === 'unit') {
    const def = UNIT_BY_ID[item.id];
    if (!def) return 0;
    base = def.costByRuleset?.[state.ruleset ?? 'gatheringStorm'] ?? def.cost;
    if (item.id === 'settler') {
      const built = civ?.flags['settlersBuilt'] ?? 0;
      base += built * 30;
    } else if (def.class === 'spy') {
      // Spy has COST_PROGRESSION_PREVIOUS_COPIES with a 75 Production step.
      base += (civ?.flags.spiesBuilt ?? civ?.spies?.length ?? 0) * 75;
    } else if (def.class === 'builder') {
      base += (civ?.flags['buildersBuilt'] ?? 0) * 4;
    } else if (item.id === 'trader' && civ) {
      // UNIT_TRADER uses COST_PROGRESSION_GAME_PROGRESS with Param1=400:
      // base cost + up to 300% as the more advanced of the Tech/Civic trees fills.
      const treeProgress = combinedTreeProgress(state, civ);
      const wholePercent = Math.floor(treeProgress * 100) / 100;
      base *= 1 + 3 * wholePercent;
    }
    if (hasActivePolicy(civ, 'flowerPower') && def.domain === 'land' && item.id !== 'rockBand') base *= 2;
    if (civ) base *= 1 + (civMods(state, civ).unitCostPct ?? 0) / 100;
    if (item.formationSize === 2 || item.formationSize === 3) {
      const trainingBuilding = def.domain === 'sea' ? 'seaport' : 'militaryAcademy';
      const activeBuildings = cityBuildings(state, city);
      const trainingDiscount = activeBuildings.some((id) =>
        id === trainingBuilding || BUILDING_BY_ID[id]?.replaces === trainingBuilding) ? 0.75 : 1;
      base *= (item.formationSize === 2 ? 1.5 : 2.25) * trainingDiscount;
    }
  } else if (item.kind === 'building') {
    const building = BUILDING_BY_ID[item.id];
    base = item.id === 'floodBarrier' ? floodBarrierProductionCost(state, city.id)
      : building?.costByRuleset?.[state.ruleset ?? 'gatheringStorm'] ?? building?.cost ?? 0;
  } else if (item.kind === 'district') {
    const def = DISTRICT_BY_ID[item.id as DistrictType];
    base = def?.cost ?? 0;
    if (def) base *= districtCostScale(state, city, item, def);
  } else if (item.kind === 'wonder') {
    base = WONDER_BY_ID[item.id]?.cost ?? 0;
  } else if (item.kind === 'project') {
    if (item.id === 'repairOuterDefenses') {
      const missingCityHp = outerDefenseMaxHp(city) - outerDefenseHp(city);
      const missingDistrictHp = cityDefensiveDistrictTiles(state, city).reduce((max, tile) =>
        Math.max(max, outerDefenseMaxHp(city) - (tile.district!.outerDefenseHp ?? outerDefenseMaxHp(city))), 0);
      base = Math.max(1, missingCityHp, missingDistrictHp);
    }
    else if (item.id.startsWith('repairDistrict:')) {
      const [q, r] = item.id.slice('repairDistrict:'.length).split(',').map(Number);
      const tile = Number.isFinite(q) && Number.isFinite(r) ? getTile(state, q, r) : undefined;
      const district = tile?.district;
      const districtDef = district ? DISTRICT_BY_ID[district.type] : undefined;
      const originalBaseCost = district?.baseProductionCost ?? (district && districtDef
        ? districtDef.cost * districtCostScale(state, city, { kind: 'district', id: district.type, q, r, progress: 0 }, districtDef)
        : 0);
      base = originalBaseCost * 0.25;
    }
    else if (item.id.startsWith('repairBuilding:')) {
      const building = BUILDING_BY_ID[item.id.slice('repairBuilding:'.length)];
      base = building ? building.cost * 0.25 : 0;
    } else {
      const project = PROJECT_BY_ID[item.id];
      base = project?.cost ?? 0;
      if (project?.costProgression === 'game' && civ) {
        base *= 1 + ((project.costProgressionParam ?? 1000) / 100 - 1) * districtTreeProgress(state, civ);
      }
    }
  }
  const cost = Math.max(1, Math.round(base * gameSpeedCostMultiplier(state.gameSpeed)));
  // Lazily give pre-migration district orders a locked cost the first time
  // their price is read from the production queue.
  if (item.kind === 'district' && city.production.includes(item)) item.lockedCost = cost;
  return cost;
}

/** Hungary's bonus applies to a district site directly across a river edge from the City Center. */
function isHungaryRiverSite(state: GameState, city: City, site: Tile): boolean {
  if (getCiv(state, city.owner)?.civ !== 'hungary') return false;
  const center = getTile(state, city.q, city.r);
  return !!center && tileDistance(center, site) === 1 && riverBetween(center, site);
}

function hungaryRiverProductionBonus(state: GameState, city: City, item: ProductionItem): number {
  if (getCiv(state, city.owner)?.civ !== 'hungary') return 0;
  if (item.kind === 'district') {
    const site = item.q === undefined || item.r === undefined
      ? findDistrictTile(state, city, item.id as DistrictType)
      : getTile(state, item.q, item.r);
    return site && isHungaryRiverSite(state, city, site) ? 50 : 0;
  }
  if (item.kind !== 'building') return 0;
  const building = BUILDING_BY_ID[item.id];
  if (!building?.district) return 0;
  const hostDistrict = state.tiles.find((tile) => tile.cityId === city.id && tile.district?.complete &&
    (tile.district.type === building.district || DISTRICT_BY_ID[tile.district.type]?.replaces === building.district));
  return hostDistrict && isHungaryRiverSite(state, city, hostDistrict) ? 50 : 0;
}

function isEncampmentOrHarborDistrict(type: string | undefined): boolean {
  if (!type) return false;
  const districtType = DISTRICT_BY_ID[type as DistrictType]?.replaces ?? type;
  return districtType === 'encampment' || districtType === 'harbor';
}

export function productionPerTurn(state: GameState, city: City, item: ProductionItem, baseProduction?: number): number {
  const civ = getCiv(state, city.owner);
  // Harvest-order multiplier calculation already has this value. Reuse it so
  // a single production update does not recalculate every city yield twice.
  let p = baseProduction ?? cityStats(state, city).yields.production;
  if (!civ) return p;
  const mods = civMods(state, civ);
  const hungaryRiverBonus = hungaryRiverProductionBonus(state, city, item);
  if (item.kind === 'unit') {
    const def = UNIT_BY_ID[item.id];
    const maliUnitPenalty = civ.civ === 'mali' ? -30 : 0;
    const hasCothon = state.tiles.some((tile) => tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged &&
      tile.district.type === 'cothon');
    const ancientClassical = def && (def.era === 'ancient' || def.era === 'classical');
    const pantheonUnitBonus = civ.pantheon === 'godOfTheForge'
      && (def?.strength ?? 0) > 0 && ['ancient', 'classical'].includes(def?.era ?? '') ? 25 : 0;
    if (def?.class === 'settler') {
      const localSettlerBonus = cityBuildings(state, city).reduce((sum, id) => sum + (BUILDING_BY_ID[id]?.settlerProductionPct ?? 0), 0);
      p *= 1 + (maliUnitPenalty + (mods.settlerProductionPct ?? 0) + localSettlerBonus + (hasCothon ? 50 : 0)) / 100;
    }
    else if (def?.class === 'builder') p *= 1 + (maliUnitPenalty + (mods.builderProductionPct ?? 0)) / 100;
    else {
      const agoge = def && ancientClassical && ['melee', 'ranged', 'antiCavalry'].includes(def.class) && hasActivePolicy(civ, 'agoge') ? 50 : 0;
      const feudalContract = def && ['melee', 'ranged', 'antiCavalry'].includes(def.class) &&
        eraIndex(def.era) <= eraIndex('renaissance') && hasActivePolicy(civ, 'feudalContract') ? 50 : 0;
      const grandeArmee = def && ['melee', 'ranged', 'antiCavalry'].includes(def.class) &&
        eraIndex(def.era) <= eraIndex('industrial') && hasActivePolicy(civ, 'grandeArmee') ? 50 : 0;
      const militaryFirst = def && ['melee', 'ranged', 'antiCavalry'].includes(def.class) && hasActivePolicy(civ, 'militaryFirst') ? 50 : 0;
      const maneuver = def && ancientClassical && ['light', 'heavy'].includes(def.cavalryRole ?? '') && hasActivePolicy(civ, 'maneuver') ? 50 : 0;
      const chivalry = def && eraIndex(def.era) <= eraIndex('industrial') && ['light', 'heavy'].includes(def.cavalryRole ?? '') && hasActivePolicy(civ, 'chivalry') ? 50 : 0;
      const lightningWarfare = def && ['light', 'heavy'].includes(def.cavalryRole ?? '') && hasActivePolicy(civ, 'lightningWarfare') ? 50 : 0;
      const maritimeIndustries = def && ancientClassical && def.domain === 'sea' && hasActivePolicy(civ, 'maritimeIndustries') ? 100 : 0;
      const lettersOfMarque = def?.class === 'navalRaider' && hasActivePolicy(civ, 'lettersOfMarque') ? 100 : 0;
      const pressGangs = def?.domain === 'sea' && hasActivePolicy(civ, 'pressGangs') &&
        ['ancient', 'classical', 'medieval', 'renaissance', 'industrial'].includes(def.era) ? 100 : 0;
      const internationalWaters = def?.domain === 'sea' && (def.class as string) !== 'carrier' && hasActivePolicy(civ, 'internationalWaters') ? 100 : 0;
      const militaryAllianceBonus = def && ((def.strength ?? 0) > 0 || (def.rangedStrength ?? 0) > 0 || (def.bombardStrength ?? 0) > 0) && Object.entries(civ.diplomacy).some(([allyId, relation]) => {
        const ally = getCiv(state, Number(allyId));
        const agreement = allianceAgreement(relation, 'military');
        return ally?.alive && agreement && agreement.turns > 0 && agreement.level >= 2 &&
          (Object.values(civ.diplomacy).some((entry) => entry.war) || Object.values(ally.diplomacy).some((entry) => entry.war));
      }) ? 15 : 0;
      const militaryEngineerBonus = item.id === 'militaryEngineer' ? (mods.militaryEngineerProductionPct ?? 0) : 0;
      const rangedUnitBonus = def?.class === 'ranged' ? (mods.rangedUnitProductionPct ?? 0) : 0;
      const navalRangedBonus = def?.class === 'navalRanged' ? (mods.navalRangedProductionPct ?? 0) : 0;
      const navalRaiderBonus = def?.class === 'navalRaider' ? (mods.navalRaiderProductionPct ?? 0) : 0;
      const navalMeleeBonus = civ.civ === 'norway' && civ.leader === 'Harald Hardrada' && !civ.leaderVariantId &&
        def?.class === 'navalMelee' ? 50 : 0;
      const navigationSchoolBonus = def?.domain === 'sea'
        ? cityBuildings(state, city).reduce((sum, id) => sum + (BUILDING_BY_ID[id]?.navalUnitProductionPct ?? 0), 0)
        : 0;
      const antiCavalryBonus = def?.class === 'antiCavalry' ? (mods.antiCavalryProductionPct ?? 0) : 0;
      const supportUnitBonus = def?.class === 'support' && ['modern', 'atomic', 'information'].includes(def.era)
        ? (mods.supportUnitProductionPct ?? 0) : 0;
      const toArmsBonus = goldenAgeDedicationApplies(civ, 'toArms') && def &&
        ['melee', 'ranged', 'antiCavalry', 'cavalry', 'siege', 'scout', 'support', 'navalMelee', 'navalRanged', 'navalRaider', 'carrier', 'airFighter', 'airBomber'].includes(def.class) ? 15 : 0;
      const militaryUnitBonus = def && ['melee', 'ranged', 'antiCavalry', 'cavalry', 'siege', 'scout', 'support', 'militaryEngineer', 'navalMelee', 'navalRanged', 'navalRaider', 'carrier', 'airFighter', 'airBomber'].includes(def.class)
        ? (mods.militaryUnitProductionPct ?? 0) : 0;
      const ibrahimPashaBonus = def && ['melee', 'ranged', 'antiCavalry', 'cavalry', 'siege', 'scout', 'support', 'militaryEngineer', 'navalMelee', 'navalRanged', 'navalRaider', 'carrier', 'airFighter', 'airBomber'].includes(def.class) &&
        hasGovernorPromotion(state, city.id, 'ibrahim', 'pasha') ? 20 : 0;
      const siegeUnitBonus = def?.class === 'siege' ? (mods.siegeUnitProductionPct ?? 0) : 0;
      const ikandaFormationBonus = item.formationSize && civ.civ === 'zulu' && civ.leader === 'Shaka' && def?.domain === 'land' &&
        state.tiles.some((tile) => tile.cityId === city.id && tile.district?.type === 'ikanda' && tile.district.complete && !tile.district.pillaged)
        ? 25 : 0;
      const cothonNavalBonus = hasCothon && def?.domain === 'sea' ? 50 : 0;
      p *= 1 + (maliUnitPenalty + (mods.unitProductionPct ?? 0) + militaryUnitBonus + siegeUnitBonus + ibrahimPashaBonus + rangedUnitBonus + navalRangedBonus + navalRaiderBonus + navalMeleeBonus + navigationSchoolBonus + antiCavalryBonus + supportUnitBonus + militaryEngineerBonus + pantheonUnitBonus + agoge + feudalContract + grandeArmee + militaryFirst + maneuver + chivalry + lightningWarfare + maritimeIndustries + lettersOfMarque + pressGangs + internationalWaters + militaryAllianceBonus + toArmsBonus + ikandaFormationBonus + cothonNavalBonus) / 100;
    }
  } else if (item.kind === 'building') {
    const building = BUILDING_BY_ID[item.id];
    const englandIndustrialBonus = civ.civ === 'england' && gameHasExpansion(state, 'gatheringStorm') && building?.district === 'industrialZone' ? 20 : 0;
    const magnusProvisionBonus = building?.district === 'industrialZone' && hasGovernorPromotion(state, city.id, 'magnus', 'provision') ? 20 : 0;
    const monarchyDefenseBonus = hasActiveGovernment(civ, 'monarchy') && (building?.walls ?? 0) > 0 ? 50 : 0;
    const limesDefenseBonus = hasActivePolicy(civ, 'limes') && (building?.walls ?? 0) > 0 ? 100 : 0;
    const georgiaDefenseBonus = civ.civ === 'georgia' && (building?.walls ?? 0) > 0 ? 50 : 0;
    const veterancyBonus = hasActivePolicy(civ, 'veterancy') && isEncampmentOrHarborDistrict(building?.district) ? 30 : 0;
    const maliBuildingPenalty = civ.civ === 'mali' ? -30 : 0;
    const dutchFloodBarrierBonus = civ.civ === 'netherlands' && item.id === 'floodBarrier' ? 50 : 0;
    p *= 1 + (maliBuildingPenalty + (mods.buildingProductionPct ?? 0) + englandIndustrialBonus + magnusProvisionBonus + monarchyDefenseBonus + limesDefenseBonus + georgiaDefenseBonus + veterancyBonus + hungaryRiverBonus + dutchFloodBarrierBonus) / 100;
  } else if (item.kind === 'district') {
    const pantheonDistrictBonus = civ.pantheon === 'cityPatronGoddess' && districtCountForCity(state, city) === 0 ? 25 : 0;
    const target = item.q === undefined || item.r === undefined
      ? findDistrictTile(state, city, item.id as DistrictType)
      : getTile(state, item.q, item.r);
    const egyptRiverBonus = civ.civ === 'egypt' && target && (target.river || target.riverEdges)
      || civ.civ === 'egypt' && target && tileNeighbors(state, target).some((neighbor) => riverBetween(target, neighbor)) ? 15 : 0;
    const hojoDistrictBonus = civ.civ === 'japan' && !civ.leaderVariantId &&
      ['encampment', 'holySite', 'theaterSquare'].includes(item.id) ? 100 : 0;
    const liangZoningBonus = hasGovernorPromotion(state, city.id, 'liang', 'zoningCommissioner') ? 20 : 0;
    const veterancyBonus = hasActivePolicy(civ, 'veterancy') && isEncampmentOrHarborDistrict(item.id) ? 30 : 0;
    const spanishColonyBonus = civ.civ === 'spain' && city.spainForeignContinent ? 25 : 0;
    const center = getTile(state, city.q, city.r);
    const nubianPyramidDistrictBonus = civ.civ === 'nubia' && center && tileNeighbors(state, center).some((tile) =>
      tile.owner === civ.id && tile.improvement === 'nubianPyramid' && !tile.improvementPillaged,
    ) ? 20 : 0;
    const didoGovernmentPlazaBonus = civ.civ === 'phoenicia' && civ.leader === 'Dido' &&
      state.tiles.some((tile) => tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged && tile.district.type === 'governmentPlaza') ? 50 : 0;
    const dutchDamBonus = civ.civ === 'netherlands' && item.id === 'dam' ? 50 : 0;
    p *= 1 + ((mods.districtProductionPct ?? 0) + pantheonDistrictBonus + egyptRiverBonus + hojoDistrictBonus + hungaryRiverBonus + liangZoningBonus + veterancyBonus + spanishColonyBonus + nubianPyramidDistrictBonus + didoGovernmentPlazaBonus + dutchDamBonus) / 100;
  } else if (item.kind === 'wonder') {
    const wonderEra = WONDER_BY_ID[item.id]?.era ?? 'ancient';
    const pantheonWonderBonus = civ.pantheon === 'monumentToTheGods'
      && ['ancient', 'classical'].includes(wonderEra) ? 15 : 0;
    const frenchWonderBonus = civ.civ === 'france' && ['medieval', 'renaissance', 'industrial'].includes(WONDER_BY_ID[item.id]?.era ?? '') ? 20 : 0;
    const heartbeatSteamBonus = goldenAgeDedicationApplies(civ, 'heartbeatSteam') &&
      eraIndex(wonderEra) >= eraIndex('industrial') ? 10 : 0;
    const corveeBonus = hasActivePolicy(civ, 'corvee') && ['ancient', 'classical'].includes(wonderEra) ? 15 : 0;
    const gothicArchitectureBonus = hasActivePolicy(civ, 'gothicArchitecture') &&
      ['ancient', 'classical', 'medieval', 'renaissance'].includes(wonderEra) ? 15 : 0;
    const skyscrapersBonus = hasActivePolicy(civ, 'skyscrapers') ? 15 : 0;
    const wonder = WONDER_BY_ID[item.id];
    const target = item.q === undefined || item.r === undefined
      ? wonder ? findWonderTile(state, city, wonder) : undefined
      : getTile(state, item.q, item.r);
    const egyptRiverBonus = civ.civ === 'egypt' && target && (target.river || target.riverEdges)
      || civ.civ === 'egypt' && target && tileNeighbors(state, target).some((neighbor) => riverBetween(target, neighbor)) ? 15 : 0;
    p *= 1 + ((mods.wonderProductionPct ?? 0) + pantheonWonderBonus + egyptRiverBonus + frenchWonderBonus + heartbeatSteamBonus + corveeBonus + gothicArchitectureBonus + skyscrapersBonus) / 100;
  } else if (item.kind === 'project' && item.id !== 'repairOuterDefenses' &&
      !item.id.startsWith('repairBuilding:') && !item.id.startsWith('repairDistrict:')) {
    const pingalaSpaceBonus = PROJECT_BY_ID[item.id]?.space && hasGovernorPromotion(state, city.id, 'pingala', 'spaceInitiative') ? 30 : 0;
    const internationalSpaceStationBonus = PROJECT_BY_ID[item.id]?.space
      ? (civ.flags.internationalSpaceStationProductionPct ?? 0) : 0;
    const integratedSpaceCell = hasActivePolicy(civ, 'integratedSpaceCell') && PROJECT_BY_ID[item.id]?.district === 'spaceport' &&
      cityBuildings(state, city).some((buildingId) => buildingId === 'militaryAcademy' || buildingId === 'seaport') ? 15 : 0;
    const futureTechProjectBonus = gameHasExpansion(state, 'gatheringStorm') ? civ.futureTechCompletions * 5 : 0;
    p *= 1 + ((mods.projectProductionPct ?? 0) + futureTechProjectBonus + integratedSpaceCell + pingalaSpaceBonus + internationalSpaceStationBonus) / 100;
  }
  p += cityStateProductionBonus(state, civ, city, item.kind);
  return Math.max(0, p);
}

/**
 * Production harvests receive the active order's percentage modifiers, while
 * flat Production from City-State envoy bonuses is not a harvest modifier.
 */
function productionOrderMultiplier(state: GameState, city: City, item: ProductionItem): number {
  const civ = getCiv(state, city.owner);
  const baseProduction = cityStats(state, city).yields.production;
  if (!civ || baseProduction <= 0) return 1;
  const flatCityStateBonus = cityStateProductionBonus(state, civ, city, item.kind);
  const modifiedProduction = productionPerTurn(state, city, item, baseProduction) - flatCityStateBonus;
  return Math.max(0, modifiedProduction / baseProduction);
}

export function harvestProductionOrderMultiplier(state: GameState, city: City): number {
  const item = gameHasExpansion(state, 'gatheringStorm')
    ? undefined
    : city.production[0];
  if (gameHasExpansion(state, 'gatheringStorm')) return city.harvestProductionOrderMultiplier ?? 1;
  if (!item) return 1;
  return productionOrderMultiplier(state, city, item);
}

export function harvestProductionMultiplier(state: GameState, city: City, groundbreaker: boolean): number {
  const orderMultiplier = harvestProductionOrderMultiplier(state, city);
  const governorMultiplier = groundbreaker
    ? gameHasExpansion(state, 'gatheringStorm') ? 1.5 : gameHasExpansion(state, 'riseAndFall') ? 2 : 1
    : 1;
  return orderMultiplier * governorMultiplier;
}

/** Apply immediate Builder-harvest Production and resolve completed queue items. */
export function applyHarvestProduction(state: GameState, city: City, amount: number): void {
  if (amount <= 0) return;
  if (!gameHasExpansion(state, 'gatheringStorm')) {
    if (city.production.length > 0) city.production[0].progress += amount;
    else city.productionOverflow = (city.productionOverflow ?? 0) + amount;
    return;
  }
  let overflowModifier = city.harvestProductionOrderMultiplier ?? 1;
  let available = amount;
  let guard = 0;
  while (city.production.length > 0 && guard++ < 10) {
    const item = city.production[0];
    if (productionBlockerReason(state, city, item) || !startProductionResource(state, city, item)) {
      city.productionOverflow = (city.productionOverflow ?? 0) + available;
      return;
    }
    item.progress += available;
    const cost = productionCost(state, city, item);
    if (item.progress < cost) return;
    available = item.progress - cost;
    city.production.shift();
    completeProductionItem(state, city, item);
    if (available <= 0) return;
    // Gathering Storm backs out the old order's modifier from overflow; the
    // modifier does not carry into later queued items.
    available /= overflowModifier || 1;
    overflowModifier = 1;
  }
  if (available > 0) city.productionOverflow = (city.productionOverflow ?? 0) + available;
}

export function itemName(item: ProductionItem): string {
  if (item.kind === 'unit') {
    const name = UNIT_BY_ID[item.id]?.name ?? item.id;
    const size = item.formationSize;
    if (size === 2) return `${name} ${UNIT_BY_ID[item.id]?.domain === 'sea' ? 'Fleet' : 'Corps'}`;
    if (size === 3) return `${name} ${UNIT_BY_ID[item.id]?.domain === 'sea' ? 'Armada' : 'Army'}`;
    return name;
  }
  if (item.kind === 'building') return BUILDING_BY_ID[item.id]?.name ?? item.id;
  if (item.kind === 'district') return DISTRICT_BY_ID[item.id as DistrictType]?.name ?? item.id;
  if (item.kind === 'wonder') return WONDER_BY_ID[item.id]?.name ?? item.id;
  if (item.kind === 'project') {
    if (item.id.startsWith('repairBuilding:')) return `Repair ${BUILDING_BY_ID[item.id.slice('repairBuilding:'.length)]?.name ?? item.id.slice('repairBuilding:'.length)}`;
    if (item.id.startsWith('repairDistrict:')) return 'Repair District';
    return PROJECT_BY_ID[item.id]?.name ?? item.id;
  }
  return item.id;
}

export function queueItem(state: GameState, city: City, item: ProductionItem): boolean {
  const newOrder: ProductionItem = { ...item, resourcePaid: undefined };
  const bankIndex = city.productionBank?.findIndex((saved) => sameProductionOrder(saved, newOrder)) ?? -1;
  const savedOrder = bankIndex >= 0 ? city.productionBank?.[bankIndex] : undefined;
  if (savedOrder) {
    newOrder.progress = savedOrder.progress;
    newOrder.resourcePaid = savedOrder.resourcePaid;
    newOrder.q ??= savedOrder.q;
    newOrder.r ??= savedOrder.r;
    newOrder.lockedBaseCost ??= savedOrder.lockedBaseCost;
    newOrder.lockedCost ??= savedOrder.lockedCost;
  }
  if (productionQueueBlockerReason(state, city, newOrder)) return false;
  const queuedItem = { ...newOrder, progress: savedOrder?.progress ?? 0 };
  if (city.production.length === 0 && !startProductionResource(state, city, queuedItem)) return false;
  if (queuedItem.kind === 'district') {
    const def = DISTRICT_BY_ID[queuedItem.id as DistrictType];
    if (def) queuedItem.lockedBaseCost = def.cost * districtCostScale(state, city, queuedItem, def);
    queuedItem.lockedCost = productionCost(state, city, queuedItem);
  }
  city.production.push(queuedItem);
  if (savedOrder && city.productionBank) {
    city.productionBank.splice(bankIndex, 1);
    if (!city.productionBank.length) city.productionBank = undefined;
  }
  return true;
}

function sameProductionOrder(a: ProductionItem, b: ProductionItem): boolean {
  if (a.kind !== b.kind || a.id !== b.id || (a.formationSize ?? 1) !== (b.formationSize ?? 1)) return false;
  // Districts and Wonders are placed orders: their invested Production belongs
  // to that specific tile. This matters for repeatable Neighborhoods/Canals.
  if (a.kind === 'district' || a.kind === 'wonder') return a.q === b.q && a.r === b.r;
  return true;
}

function startProductionResource(state: GameState, city: City, item: ProductionItem): boolean {
  if (item.resourcePaid) return true;
  const unit = item.kind === 'unit' ? UNIT_BY_ID[item.id] : undefined;
  const project = item.kind === 'project' ? PROJECT_BY_ID[item.id] : undefined;
  const resource = unit?.resource ?? project?.resource;
  const baseCost = unit?.resourceCost ?? project?.resourceCost ?? 0;
  if (!resource) return true;
  const civ = getCiv(state, city.owner);
  if (unit) {
    if (!civ || !canAffordUnitResource(state, civ, unit, city.id, item.formationSize ?? 1)) return false;
    if (gameHasExpansion(state, 'gatheringStorm')) {
      spendUnitResource(state, civ, unit, city.id, item.formationSize ?? 1);
      item.resourcePaid = true;
    }
    return true;
  }
  if (!gameHasExpansion(state, 'gatheringStorm')) return false;
  const cost = unit ? unitStrategicResourceCost(state, unit, city.id, item.formationSize ?? 1) : Math.round(baseCost * gameSpeedCostMultiplier(state.gameSpeed));
  if (!civ || (civ.strategicStockpile[resource] ?? 0) < cost) return false;
  civ.strategicStockpile[resource] -= cost;
  item.resourcePaid = true;
  return true;
}

export const MAX_PRODUCTION_QUEUE_ITEMS = 8;

const APOSTLE_PROMOTIONS = ['chaplain', 'debater', 'heathenConversion', 'indulgenceVendor', 'martyr', 'orator', 'pilgrim', 'proselytizer', 'translator'];

function drawApostlePromotionOptions(state: GameState, civId: number, excluded: string[] = []): { options: string[]; nextRngState: number; yerevanChoice: boolean } {
  const wonderGrantedPromotions = state.tiles
    .filter((tile) => tile.owner === civId && tile.wonder)
    .map((tile) => WONDER_BY_ID[tile.wonder!]?.apostlePromotion)
    .filter((promotion): promotion is string => !!promotion);
  const yerevan = state.civs.find((cityState) => cityState.isCityState && cityState.civ === 'yerevan');
  if (yerevan && hasSuzerainBonus(state, civId, yerevan.id)) {
    return { options: APOSTLE_PROMOTIONS.filter((promotion) => !excluded.includes(promotion) && !wonderGrantedPromotions.includes(promotion)), nextRngState: state.rngState, yerevanChoice: true };
  }
  const civ = getCiv(state, civId);
  const taken = new Set(civ?.apostlePromotionsChosen ?? state.units
    .filter((unit) => unit.owner === civId && unit.type === 'apostle')
    .flatMap((unit) => unit.promotions.filter((promotion) => APOSTLE_PROMOTIONS.includes(promotion))));
  for (const promotion of excluded) taken.add(promotion);
  for (const promotion of wonderGrantedPromotions) taken.add(promotion);
  // The selected promotion leaves the pool until every promotion has been
  // chosen once. The pool then cycles; merely being offered a choice does not
  // remove it.
  const available = APOSTLE_PROMOTIONS.filter((promotion) => !taken.has(promotion));
  const rng = new RNG(state.rngState);
  const cyclePool = available.length ? available : APOSTLE_PROMOTIONS.filter((promotion) => !excluded.includes(promotion));
  const options = rng.shuffle(cyclePool).slice(0, 3);
  return { options, nextRngState: rng.state, yerevanChoice: false };
}

/** Three random promotions are offered from the unchosen pool unless the owner is Yerevan's Suzerain. */
export function apostlePromotionOptions(state: GameState, civId: number, excluded: string[] = []): string[] {
  const first = drawApostlePromotionOptions(state, civId);
  const optionState = excluded.length ? { ...state, rngState: first.nextRngState } : state;
  return drawApostlePromotionOptions(optionState, civId, excluded).options;
}

function mutuallyExclusiveBuildings(building: BuildingDef): string[] {
  const value = building.mutuallyExclusiveWith;
  return value ? Array.isArray(value) ? value : [value] : [];
}

function queuedTraderCount(state: GameState, civId: number): number {
  return state.cities.filter((city) => city.owner === civId)
    .flatMap((city) => city.production)
    .filter((order) => order.kind === 'unit' && order.id === 'trader').length;
}

/** Shared queue validation so the UI and the action enforce the same rules. */
export function productionQueueBlockerReason(state: GameState, city: City, item: ProductionItem, allowPlacementSelection = false): string | null {
  const blocker = productionBlockerReason(state, city, item);
  if (blocker && !(allowPlacementSelection && blocker === 'Choose a tile for this district.' || allowPlacementSelection && blocker === 'Choose a tile for this wonder.')) return blocker;
  if (item.kind === 'building') {
    const building = BUILDING_BY_ID[item.id];
    const queuedExclusive = building && mutuallyExclusiveBuildings(building).find((id) => city.production.some((queued) => queued.kind === 'building' && queued.id === id));
    if (queuedExclusive) {
      return `${BUILDING_BY_ID[queuedExclusive]?.name ?? queuedExclusive} and ${building!.name} cannot share this district.`;
    }
  }
  if (item.kind === 'unit' && item.id === 'archaeologist') {
    const civ = getCiv(state, city.owner);
    if (civ) {
      const maximum = civ.civ === 'england' && !gameHasExpansion(state, 'gatheringStorm') ? 2 : 1;
      const active = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'archaeologist' &&
        unit.archaeologistMuseumCityId === city.id).length;
      // Count other queued orders too, but exclude the active item being
      // revalidated during production so it cannot block its own completion.
      const queued = city.production.filter((order) => order !== item && order.kind === 'unit' && order.id === 'archaeologist').length;
      if (active + queued >= maximum) {
        return `This Museum already supports its maximum of ${maximum} Archaeologist${maximum === 1 ? '' : 's'}.`;
      }
    }
  }
  if (item.kind === 'unit' && item.id === 'trader') {
    const civ = getCiv(state, city.owner);
    if (civ) {
      const active = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'trader').length;
      const queued = queuedTraderCount(state, civ.id) - Number(city.production.includes(item));
      if (active + queued >= tradeRouteCapacity(state, civ)) {
        return `Trader capacity reached (${active + queued}/${tradeRouteCapacity(state, civ)}). Increase your Trade Route capacity before producing another Trader.`;
      }
    }
  }
  if (item.kind === 'district' && item.q !== undefined && item.r !== undefined &&
      city.production.some((queued) => queued !== item && queued.kind === 'district' &&
        queued.q === item.q && queued.r === item.r)) {
    return 'Another district in this production queue already reserves that tile.';
  }
  // Civ VI's queue supports at most eight build orders, including the active order.
  if (city.production.length >= MAX_PRODUCTION_QUEUE_ITEMS) return 'Production queue is full (maximum 8 items).';
  // Units and projects are repeatable queue items. Neighborhoods are the
  // repeatable district exception; other districts and Wonders are unique.
  if ((item.kind === 'building' || item.kind === 'wonder' ||
      item.kind === 'district' && item.id !== 'neighborhood' && item.id !== 'canal') &&
      city.production.some((p) => p.kind === item.kind && p.id === item.id)) {
    return `Already in this city's production queue.`;
  }
  if (item.kind === 'project' && !PROJECT_BY_ID[item.id]?.repeatable &&
      city.production.some((p) => p.kind === item.kind && p.id === item.id)) {
    return `Already in this city's production queue.`;
  }
  if (item.kind === 'district' && item.id !== 'canal' && isSpecialDistrict(item.id as DistrictType)) {
    const queued = city.production.filter((p) => p.kind === 'district' && p.id !== 'canal' && isSpecialDistrict(p.id as DistrictType)).length;
    if (districtCountForCity(state, city) + queued >= maxDistricts(state, city)) return 'District limit reached — grow the city.';
  }
  return null;
}

function isSpecialDistrict(type: DistrictType): boolean {
  return SPECIALTY_DISTRICT_TYPES.has(type);
}

/** Why this item cannot be produced right now (tech, civic, prereq, tile, limit…). */
export function productionBlockerReason(state: GameState, city: City, item: ProductionItem): string | null {
  const civ = getCiv(state, city.owner);
  if (!civ) return 'No civilization.';

  if (item.kind === 'unit') {
    const def = UNIT_BY_ID[item.id];
    if (!def) return 'Unknown unit.';
    if (!rulesetIncludes(state, def.requiresRuleset)) return `Requires the ${rulesetLabel(def.requiresRuleset!)} ruleset.`;
    if (def.faithCost) return `${def.name}s can only be purchased with Faith.`;
    if (def.uniqueTo && def.uniqueTo !== civ.civ) return 'Unique to another civilization.';
    if (uniqueReplacements(civ, 'unit', state.ruleset).has(def.id)) return 'This unit is replaced by your civilization’s unique unit.';
    const formationSize = item.formationSize ?? 1;
    if (formationSize !== 1 && formationSize !== 2 && formationSize !== 3) return 'Invalid formation size.';
    if (formationSize > 1) {
      const formationBlocker = formationProductionBlocker(state, city, def, formationSize as 2 | 3);
      if (formationBlocker) return formationBlocker;
    }
    return unitBuildBlocker(state, civ, def, city, item.resourcePaid === true, formationSize);
  }

  if (item.kind === 'building') {
    const b = BUILDING_BY_ID[item.id];
    if (!b) return 'Unknown building.';
    if (!rulesetIncludes(state, b.requiresRuleset)) return `Requires the ${rulesetLabel(b.requiresRuleset!)} ruleset.`;
    if (!contentPackIncludes(state, b.requiresContentPack)) return 'Requires the selected DLC pack.';
    if (b.uniqueTo && b.uniqueTo !== civ.civ) return 'Unique to another civilization.';
    if (b.walls && city.urbanDefenseHp !== undefined) return 'Urban Defenses replace buildable Walls.';
    if (b.river && !getTile(state, city.q, city.r)?.river) return `${b.name} requires a City Center on a River.`;
    if (uniqueReplacements(civ, 'building').has(b.id)) return 'This building is replaced by your civilization’s unique building.';
    const districtTile = state.tiles.find((tile) => tile.cityId === city.id && tile.district?.buildings.includes(b.id));
    const recorded = city.buildings.includes(b.id) || !!districtTile;
    const pillaged = cityBuildingIsPillaged(city, b.id) || !!districtTile?.district?.pillagedBuildings?.includes(b.id);
    if (recorded && pillaged) return 'This building is pillaged; repair it instead of building another copy.';
    if (recorded || cityBuildings(state, city).includes(b.id)) return 'This building has already been built in this city.';
    if (b.district === 'cityCenter' && getTile(state, city.q, city.r)?.coastalFlooded) return 'The flooded City Center cannot construct buildings until its flooding is reversed.';
    if (b.id === 'floodBarrier' && cityCoastalLowlandCount(state, city.id) === 0) return 'Requires at least one Coastal Lowland tile in this city.';
    const exclusiveBuilt = mutuallyExclusiveBuildings(b).find((id) => cityBuildings(state, city).includes(id));
    if (exclusiveBuilt) {
      return `Cannot build ${b.name} in a city with ${BUILDING_BY_ID[exclusiveBuilt]?.name ?? exclusiveBuilt}.`;
    }
    if (b.tech && !hasTech(civ, b.tech)) return `Requires ${TECH_BY_ID[b.tech]?.name ?? b.tech}.`;
    if (b.civic && !hasCivic(civ, b.civic)) return `Requires ${CIVIC_BY_ID[b.civic]?.name ?? b.civic}.`;
    if (b.district && b.district !== 'cityCenter' && !hasDistrict(state, city, b.district)) {
      const districtName = DISTRICT_BY_ID[b.district]?.name ?? b.district;
      return pillagedDistrictMatches(state, city, b.district)
        ? `Repair the pillaged ${districtName} before building here.`
        : `Requires a ${districtName}.`;
    }
    if (b.requiresBuilding && !cityHasBuildingOrReplacement(state, city, b.requiresBuilding)) {
      return `Requires ${BUILDING_BY_ID[b.requiresBuilding]?.name ?? b.requiresBuilding}.`;
    }
    if (b.requiresAnyBuilding?.length && !b.requiresAnyBuilding.some((id) => cityHasBuildingOrReplacement(state, city, id))) {
      return `Requires one of: ${b.requiresAnyBuilding.map((id) => BUILDING_BY_ID[id]?.name ?? id).join(', ')}.`;
    }
    if (b.requiredGovernmentTier && governmentTier(civ.government) < b.requiredGovernmentTier) {
      return `Requires a Tier ${b.requiredGovernmentTier} Government.`;
    }
    if (b.requiresGovernmentBuildingTier && !hasGovernmentBuildingTier(state, city.owner, b.requiresGovernmentBuildingTier, item)) {
      return `Requires a Tier ${b.requiresGovernmentBuildingTier} Government Plaza building.`;
    }
    if (b.governmentBuildingTier && hasGovernmentBuildingTier(state, city.owner, b.governmentBuildingTier, item)) {
      return `A Tier ${b.governmentBuildingTier} Government Plaza building is already built or queued.`;
    }
    if (b.walls && city.walls > 0 && city.wallHp < outerDefenseMaxHp(city)) {
      return 'Repair the current outer defenses before upgrading the walls.';
    }
    return null;
  }

  if (item.kind === 'district') {
    const d = DISTRICT_BY_ID[item.id as DistrictType];
    if (!d) return 'Unknown district.';
    if (!rulesetIncludes(state, d.requiresRuleset)) return `Requires the ${rulesetLabel(d.requiresRuleset!)} ruleset.`;
    if (!contentPackIncludes(state, d.requiresContentPack)) return 'Requires the selected DLC pack.';
    if (civ.civ === 'kongo' && civ.leader === 'Mvemba a Nzinga' && item.id === 'holySite') return 'Mvemba a Nzinga cannot construct Holy Sites.';
    if (d.uniqueTo && d.uniqueTo !== civ.civ) return 'This district is unique to another civilization.';
    if (DISTRICTS.some((candidate) => candidate.uniqueTo === civ.civ && candidate.replaces === d.id)) return 'This district is replaced by your civilization’s unique district.';
    if (item.id !== 'neighborhood' && item.id !== 'mbanza' && item.id !== 'canal' && districtExistsIncludingPillaged(state, city, item.id as DistrictType)) {
      return pillagedDistrictMatches(state, city, item.id as DistrictType)
        ? 'Repair the pillaged district before building another one of this type.'
        : 'This district has already been built in this city.';
    }
    if (item.id === 'governmentPlaza' && (state.tiles.some((tile) => tile.owner === city.owner && tile.district?.type === item.id) || state.cities.some((other) => other.owner === city.owner && other.production.some((order) => order.kind === 'district' && order.id === item.id)))) return 'Only one Government Plaza can be built in your civilization.';
    if (districtTypesAreMutuallyExclusive(state, city, item.id as DistrictType)) return 'A city cannot have both an Entertainment Complex and a Water Park.';
    if (item.id === 'diplomaticQuarter' && state.cities.some((other) => other.owner === city.owner && other.id !== city.id &&
      (districtExistsIncludingPillaged(state, other, 'diplomaticQuarter') || other.production.some((order) => order.kind === 'district' && order.id === item.id)))) {
      return 'Only one Diplomatic Quarter can be built in your civilization.';
    }
    if (d.tech && !hasTech(civ, d.tech)) return `Requires ${TECH_BY_ID[d.tech]?.name ?? d.tech}.`;
    if (d.civic && !hasCivic(civ, d.civic)) return `Requires ${CIVIC_BY_ID[d.civic]?.name ?? d.civic}.`;
    const siteCommitted = city.production.includes(item);
    if (!siteCommitted && item.id !== 'canal' && isSpecialDistrict(item.id as DistrictType) && districtCountForCity(state, city) >= maxDistricts(state, city)) return 'District limit reached — grow the city.';
    if (item.q === undefined || item.r === undefined) return 'Choose a tile for this district.';
    const tile = getTile(state, item.q, item.r);
    if (!tile) return 'That tile does not exist.';
    // Site legality is locked when the district is selected. Later population
    // changes or newly revealed strategic resources do not unplace the project.
    if (siteCommitted) return tile.cityId === city.id && tile.owner === city.owner && !tile.district && !tile.wonder &&
      (item.id !== 'dam' || !state.tiles.some((candidate) => candidate !== tile && candidate.district?.type === 'dam' &&
        (candidate.district.riverId ?? damRiverId(candidate)) === damRiverId(tile)))
      ? null
      : 'The selected district site is no longer available.';
    if (!districtPlacementValid(state, city, tile, item.id as DistrictType)) return 'Cannot place this district on that tile.';
    return null;
  }

  if (item.kind === 'wonder') {
    const w = WONDER_BY_ID[item.id];
    if (!w) return 'Unknown wonder.';
    if (!rulesetIncludes(state, w.requiresRuleset)) return `Requires the ${rulesetLabel(w.requiresRuleset!)} ruleset.`;
    if (w.tech && !hasTech(civ, w.tech)) return `Requires ${TECH_BY_ID[w.tech]?.name ?? w.tech}.`;
    if (w.civic && !hasCivic(civ, w.civic)) return `Requires ${CIVIC_BY_ID[w.civic]?.name ?? w.civic}.`;
    if (w.requiresReligion && (civ.religion === null || civ.religion === undefined)) return 'Requires a founded Religion.';
    if (state.tiles.some((t) => t.wonder === w.id)) return 'Already built.';
    if (item.q === undefined || item.r === undefined) return 'Choose a tile for this wonder.';
    const tile = getTile(state, item.q, item.r);
    if (!tile) return 'Cannot place this wonder on that tile.';
    if (city.production.includes(item)) return tile.cityId === city.id && tile.owner === city.owner && !tile.district && !tile.wonder
      ? null
      : 'The selected Wonder site is no longer available.';
    if (!wonderPlacementValid(state, city, tile, w)) return 'Cannot place this wonder on that tile.';
    return null;
  }

  if (item.kind === 'project') {
    if (item.id.startsWith('repairDistrict:')) {
      const [q, r] = item.id.slice('repairDistrict:'.length).split(',').map(Number);
      const tile = Number.isFinite(q) && Number.isFinite(r) ? getTile(state, q, r) : undefined;
      if (!tile?.district?.complete || tile.cityId !== city.id || tile.owner !== city.owner || !tile.district.pillaged) {
        return 'That district is not pillaged or does not belong to this city.';
      }
      const districtDef = DISTRICT_BY_ID[tile.district.type];
      if (!districtDef || !rulesetIncludes(state, districtDef.requiresRuleset)) {
        return `The ${districtDef?.name ?? 'district'} cannot be repaired in this ruleset.`;
      }
      if (districtDef.tech && !hasTech(civ, districtDef.tech)) {
        return `Requires ${TECH_BY_ID[districtDef.tech]?.name ?? districtDef.tech} to repair this district.`;
      }
      if (districtDef.civic && !hasCivic(civ, districtDef.civic)) {
        return `Requires ${CIVIC_BY_ID[districtDef.civic]?.name ?? districtDef.civic} to repair this district.`;
      }
      if (tile.coastalFlooded) return 'Build the city’s Flood Barrier before repairing this flooded district.';
      if (state.units.some((unit) => unit.q === q && unit.r === r && unit.owner !== city.owner && isAtWar(state, city.owner, unit.owner))) {
        return 'Move the enemy unit off the district before repairing it.';
      }
      return null;
    }
    if (item.id.startsWith('repairBuilding:')) {
      const buildingId = item.id.slice('repairBuilding:'.length);
      const tile = state.tiles.find((t) => t.cityId === city.id && t.district?.buildings.includes(buildingId));
      const centerPillaged = city.buildings.includes(buildingId) && cityBuildingIsPillaged(city, buildingId);
      if (!BUILDING_BY_ID[buildingId] || (!centerPillaged && !tile?.district?.pillagedBuildings?.includes(buildingId))) return 'That building is not pillaged.';
      const repairTile = tile ?? (centerPillaged ? getTile(state, city.q, city.r) : undefined);
      if (repairTile?.coastalFlooded) {
        return 'Build the city’s Flood Barrier before repairing this flooded building.';
      }
      if (tile?.district?.pillaged) return 'Repair the district before repairing its buildings.';
      if (repairTile && state.units.some((unit) => unit.q === repairTile.q && unit.r === repairTile.r &&
          unit.owner !== city.owner && isAtWar(state, city.owner, unit.owner))) {
        return 'Move the enemy unit off the building’s district before repairing it.';
      }
      return null;
    }
    const p = PROJECT_BY_ID[item.id];
    if (!p) return 'Unknown project.';
    if (!rulesetIncludes(state, p.requiresRuleset)) return `Requires the ${rulesetLabel(p.requiresRuleset!)} ruleset.`;
    if (p.uniqueTo && p.uniqueTo !== civ.civ) return 'This project is unique to another civilization.';
    if (p.uniqueToLeaderVariantId && p.uniqueToLeaderVariantId !== civ.leaderVariantId) return 'This project requires its unique leader profile.';
    if (p.effect === 'worldGamesTraining' && (state.activeNobelCompetition?.type !== 'worldGames' ||
        state.activeNobelCompetition.participants && !state.activeNobelCompetition.participants.includes(civ.id))) {
      return 'Train Athletes is available only to participants in an active World Games competition.';
    }
    if (p.effect === 'internationalSpaceStationTraining' && (state.activeNobelCompetition?.type !== 'internationalSpaceStation' ||
        state.activeNobelCompetition.participants && !state.activeNobelCompetition.participants.includes(civ.id))) {
      return 'Train Astronauts is available only to participants in an active International Space Station competition.';
    }
    if (p.effect === 'climateAccordsDecommission' && (state.activeNobelCompetition?.type !== 'climateAccords' ||
        state.activeNobelCompetition.participants && !state.activeNobelCompetition.participants.includes(civ.id))) {
      return 'Power Plant decommission projects are available only to participants in active Climate Accords.';
    }
    if (p.requiredBuilding && !city.buildings.includes(p.requiredBuilding) &&
        !state.tiles.some((tile) => tile.cityId === city.id && tile.district?.complete && tile.district.buildings.includes(p.requiredBuilding!))) {
      return `Requires the ${BUILDING_BY_ID[p.requiredBuilding]?.name ?? p.requiredBuilding}.`;
    }
    if (p.id === 'breadAndCircuses') {
      if (!hasDistrict(state, city, 'entertainmentComplex') && !hasDistrict(state, city, 'waterPark')) {
        return 'Requires an Entertainment Complex or Water Park.';
      }
    } else if (p.district && !hasDistrict(state, city, p.district)) {
      return `Requires a ${DISTRICT_BY_ID[p.district]?.name ?? p.district}.`;
    }
    if (p.effect === 'moveCapital' && (civ.leader !== 'Dido' || city.originalOwner !== civ.id || city.isCapital ||
      !state.tiles.some((tile) => tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged && tile.district.type === 'cothon'))) {
      return 'Requires a Dido-founded Phoenician city with a completed Cothon that is not already the Capital.';
    }
    if (p.id === 'carnival' && !hasDistrict(state, city, 'streetCarnival') && !hasDistrict(state, city, 'copacabana')) return 'Requires a Street Carnival or Copacabana.';
    if (item.id === 'repairOuterDefenses') {
      if (outerDefenseMaxHp(city) <= 0) return 'This city has no outer defenses to repair.';
      if (!cityHasDamagedOuterDefenses(state, city)) return 'The outer defenses are already at full health.';
      if (outerDefenseRepairBlocked(state, city)) {
        return 'The walls must go 3 turns without damage before repairs can begin.';
      }
      return null;
    }
    if (p.resource && !item.resourcePaid) {
      const resourceCost = Math.round((p.resourceCost ?? 0) * gameSpeedCostMultiplier(state.gameSpeed));
      if ((civ.strategicStockpile[p.resource] ?? 0) < resourceCost) {
        return `Requires ${resourceCost} ${RESOURCE_BY_ID[p.resource]?.name ?? p.resource} in the strategic stockpile.`;
      }
    }
    if (p.space) {
      const completed = p.effect === 'spaceSatellite' ? civ.spaceship.satellite
        : p.effect === 'spaceMoon' ? civ.spaceship.moon
          : p.effect === 'spaceMars' ? civ.spaceship.mars
            : p.effect === 'spaceExoplanet' ? civ.spaceship.exoplanetLaunched
              : false;
      if (completed) return `${p.name} has already been completed.`;
      if (p.effect === 'spaceMoon' && !civ.spaceship.satellite) return 'Launch the Earth Satellite first.';
      if (p.effect === 'spaceMars' && !civ.spaceship.moon) return 'Complete the Moon Landing first.';
      if (p.effect === 'spaceExoplanet' && !civ.spaceship.mars) return 'Complete the Mars Colony project first.';
      if (['spaceLagrange', 'spaceTerrestrial'].includes(p.effect) && !civ.spaceship.exoplanetLaunched) return 'Launch the Exoplanet Expedition first.';
    }
    if (p.tech && !hasTech(civ, p.tech)) return `Requires ${TECH_BY_ID[p.tech]?.name ?? p.tech}.`;
    if (p.civic && !hasCivic(civ, p.civic)) return `Requires ${CIVIC_BY_ID[p.civic]?.name ?? p.civic}.`;
    return null;
  }

  return null;
}

export function cancelQueueItem(state: GameState, city: City, index: number): void {
  if (index < 0 || index >= city.production.length) return;
  const [removed] = city.production.splice(index, 1);
  city.productionBank ??= [];
  city.productionBank.push(removed);
  if (index === 0 && city.production[0]) startProductionResource(state, city, city.production[0]);
}

export function moveQueueItem(state: GameState, city: City, index: number, delta: number): void {
  const j = index + delta;
  if (index < 0 || index >= city.production.length || j < 0 || j >= city.production.length) return;
  const [it] = city.production.splice(index, 1);
  city.production.splice(j, 0, it);
  if (index === 0 || j === 0) startProductionResource(state, city, city.production[0]);
}

export function hasDistrict(state: GameState, city: City, type: DistrictType): boolean {
  if (type === 'cityCenter') return true;
  return state.tiles.some((t) => t.cityId === city.id && t.district?.complete && !t.district.pillaged &&
    (t.district.type === type || DISTRICT_BY_ID[t.district.type]?.replaces === type));
}

function pillagedDistrictMatches(state: GameState, city: City, type: DistrictType): boolean {
  const targetType = DISTRICT_BY_ID[type]?.replaces ?? type;
  return state.tiles.some((tile) => tile.cityId === city.id && tile.district?.complete && tile.district.pillaged &&
    (tile.district.type === type || (DISTRICT_BY_ID[tile.district.type]?.replaces ?? tile.district.type) === targetType));
}

function districtExistsIncludingPillaged(state: GameState, city: City, type: DistrictType): boolean {
  return hasDistrict(state, city, type) || pillagedDistrictMatches(state, city, type);
}

function baseDistrictType(type: DistrictType): DistrictType {
  return (DISTRICT_BY_ID[type]?.replaces as DistrictType | undefined) ?? type;
}

function cityHasQueuedDistrictBase(city: City, type: DistrictType): boolean {
  return city.production.some((order) => order.kind === 'district' && baseDistrictType(order.id as DistrictType) === type);
}

function districtTypesAreMutuallyExclusive(state: GameState, city: City, type: DistrictType): boolean {
  const baseType = baseDistrictType(type);
  if (baseType === 'entertainmentComplex') {
    return districtExistsIncludingPillaged(state, city, 'waterPark') || cityHasQueuedDistrictBase(city, 'waterPark');
  }
  if (baseType === 'waterPark') {
    return districtExistsIncludingPillaged(state, city, 'entertainmentComplex') || cityHasQueuedDistrictBase(city, 'entertainmentComplex');
  }
  return false;
}

export function districtCountForCity(state: GameState, city: City): number {
  return state.tiles.filter((t) => t.cityId === city.id && t.district?.complete &&
    isSpecialDistrict(t.district.type)).length;
}

export function maxDistricts(state: GameState, city: City): number {
  const populationLimit = Math.max(1, 1 + Math.floor((city.pop - 1) / 3));
  const germanExtraDistrict = getCiv(state, city.owner)?.civ === 'germany' ? 1 : 0;
  return populationLimit + germanExtraDistrict + (city.districtCapacityBonus ?? 0);
}

/** Civ VI siege: every hex around the city center must be blocked by enemies or impassable terrain. */
export function cityIsBesieged(state: GameState, city: City): boolean {
  if (hasGovernorPromotion(state, city.id, 'victor', 'defenseLogistics')) return false;
  return defensibleTileIsBesieged(state, city.owner, city.q, city.r);
}

/** City Centers, Encampments and Oppidums use the same supply-ring rule for siege and healing. */
export function defensibleTileIsBesieged(state: GameState, ownerId: number, q: number, r: number): boolean {
  const center = getTile(state, q, r);
  if (!center) return false;
  const owner = getCiv(state, ownerId);
  const ring = tileNeighborsIncludingUndefined(state, center);
  // Only existing, passable neighboring hexes need to be controlled. A map
  // edge removes a hex from the siege perimeter just like an impassable tile.
  return ring.every((tile) => {
    if (!tile || isImpassable(tile)) return true;
    const enemyUnits = state.units.filter((unit) => {
      if (unit.q !== tile.q || unit.r !== tile.r || unit.owner === ownerId) return false;
      return unit.owner < 0 || !!owner?.diplomacy[unit.owner]?.war;
    });
    if (enemyUnits.length > 0) return true;

    return isTileInEnemyZoneOfControl(state, ownerId, tile, isWater(tile) ? 'sea' : 'land');
  });
}

function cityDefensiveDistrictTiles(state: GameState, city: City): Tile[] {
  return state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === city.owner && tile.district?.complete &&
    (tile.district.type === 'oppidum' || tile.district.type === 'encampment' ||
      DISTRICT_BY_ID[tile.district.type]?.replaces === 'encampment'));
}

function cityHasDamagedOuterDefenses(state: GameState, city: City): boolean {
  const cityDamaged = outerDefenseMaxHp(city) > 0 && outerDefenseHp(city) < outerDefenseMaxHp(city);
  const districtDamaged = cityDefensiveDistrictTiles(state, city).some((tile) => outerDefenseMaxHp(city) > 0 &&
    (tile.district!.outerDefenseHp ?? outerDefenseMaxHp(city)) < outerDefenseMaxHp(city));
  return cityDamaged || districtDamaged;
}

function outerDefenseRepairBlocked(state: GameState, city: City): boolean {
  if (city.wallLastDamagedTurn !== undefined && state.turn - city.wallLastDamagedTurn < 3) return true;
  return cityDefensiveDistrictTiles(state, city).some((tile) => tile.district?.wallLastDamagedTurn !== undefined &&
    state.turn - tile.district.wallLastDamagedTurn < 3);
}

export function hasResource(state: GameState, civ: Civ, resource: string): boolean {
  const def = RESOURCE_BY_ID[resource];
  if (!def) return false;
  if (def.revealTech && !hasTech(civ, def.revealTech)) return false;
  return (civ.strategicStockpile[resource] ?? 0) > 0;
}

export function uniqueReplacements(civ: Civ, kind: 'unit' | 'building', ruleset: GameState['ruleset'] = 'gatheringStorm'): Set<string> {
  const set = new Set<string>();
  if (kind === 'unit') {
    for (const u of UNITS) {
      const replacement = unitReplacementForRuleset(u, ruleset ?? 'gatheringStorm');
      if (u.uniqueTo === civ.civ && replacement && !u.unavailableToLeaderVariants?.includes(civ.leaderVariantId ?? '')) set.add(replacement);
    }
  } else {
    for (const b of BUILDINGS) if (b.uniqueTo === civ.civ && b.replaces) set.add(b.replaces);
  }
  return set;
}

function unitRequirementsMet(state: GameState, civ: Civ, def: UnitDef, allowExplicitForeignUnique = false): boolean {
  if (!rulesetIncludes(state, def.requiresRuleset)) return false;
  if (def.uniqueTo && def.uniqueTo !== civ.civ && !allowExplicitForeignUnique) return false;
  if (def.unavailableToLeaderVariants?.includes(civ.leaderVariantId ?? '')) return false;
  if (def.id === 'nihang' && !hasCityStateSuzerain(state, civ.id, 'lahore')) return false;
  const requiredTech = unitRequiredTech(state, def);
  const requiredCivic = unitRequiredCivic(state, def);
  if (requiredTech && !hasTech(civ, requiredTech)) return false;
  if (requiredCivic && !hasCivic(civ, requiredCivic)) return false;
  return true;
}

function directUnitUpgrade(state: GameState, civ: Civ, def: UnitDef): UnitDef | undefined {
  const baseId = unitReplacementForRuleset(def, state.ruleset ?? 'gatheringStorm') ?? def.id;
  const baseTargetId = def.upgradesTo ?? unitUpgradeTargetId(def.id, state.ruleset ?? 'gatheringStorm') ??
    unitUpgradeTargetId(baseId, state.ruleset ?? 'gatheringStorm');
  if (!baseTargetId) return undefined;
  return UNITS.find((candidate) => candidate.uniqueTo === civ.civ &&
    unitReplacementForRuleset(candidate, state.ruleset ?? 'gatheringStorm') === baseTargetId &&
    rulesetIncludes(state, candidate.requiresRuleset) &&
    !candidate.unavailableToLeaderVariants?.includes(civ.leaderVariantId ?? '')) ?? UNIT_BY_ID[baseTargetId];
}

function unitIsObsolete(state: GameState, civ: Civ, def: UnitDef): boolean {
  const explicitObsolete = !!(def.obsoleteTech && hasTech(civ, def.obsoleteTech) ||
    def.obsoleteCivic && hasCivic(civ, def.obsoleteCivic));
  const replacement = directUnitUpgrade(state, civ, def);
  const replacementRequirementsMet = !!replacement && unitRequirementsMet(state, civ, replacement);
  const replacementResourceBlocked = !!replacement?.resource && replacementRequirementsMet &&
    !hasUnitUpgradeResourceAccess(state, civ, replacement);
  const replacementUnlocked = replacementRequirementsMet && !replacementResourceBlocked;
  return replacementUnlocked || explicitObsolete && !replacementResourceBlocked;
}

export function unitUnlocked(state: GameState, civ: Civ, def: UnitDef, allowExplicitForeignUnique = false): boolean {
  return unitRequirementsMet(state, civ, def, allowExplicitForeignUnique) && !unitIsObsolete(state, civ, def);
}

export function unitBuildBlocker(
  state: GameState, civ: Civ, def: UnitDef, city: City, resourcePaid = false, formationSize = 1,
): string | null {
  if (!rulesetIncludes(state, def.requiresRuleset)) return `Requires the ${rulesetLabel(def.requiresRuleset!)} ruleset.`;
  if (def.class === 'greatPerson') return 'Great People are earned or purchased through the Great People system.';
  if (unitIsObsolete(state, civ, def)) {
    const replacement = directUnitUpgrade(state, civ, def);
    if (def.obsoleteTech && hasTech(civ, def.obsoleteTech)) {
      return `${def.name} is obsolete after researching ${TECH_BY_ID[def.obsoleteTech]?.name ?? def.obsoleteTech}.`;
    }
    if (def.obsoleteCivic && hasCivic(civ, def.obsoleteCivic)) {
      return `${def.name} is obsolete after adopting ${CIVIC_BY_ID[def.obsoleteCivic]?.name ?? def.obsoleteCivic}.`;
    }
    return `${def.name} is obsolete; ${replacement?.name ?? 'its upgraded replacement'} is available.`;
  }
  if (!unitUnlocked(state, civ, def)) return 'Not yet unlocked.';
  if (def.id === 'trader') {
    const active = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'trader').length;
    const capacity = tradeRouteCapacity(state, civ);
    if (active >= capacity) return `Trader capacity reached (${active}/${capacity}). Increase your Trade Route capacity before producing another Trader.`;
  }
  if (def.domain === 'air' && !availableAircraftBase(state, city)) {
    return 'Requires an Aerodrome with an available aircraft slot.';
  }
  if (def.class === 'spy' && (civ.spies?.length ?? 0) >= spyCapacity(civ)) {
    return `Spy capacity reached (${spyCapacity(civ)}).`;
  }
  if (def.id === 'archaeologist') {
    const capacity = archaeologicalMuseumCapacity(state, city);
    if (!capacity) return 'Requires an Archaeological Museum in this city.';
    const active = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'archaeologist' &&
      unit.archaeologistMuseumCityId === city.id).length;
    const maximum = civ.civ === 'england' && !gameHasExpansion(state, 'gatheringStorm') ? 2 : 1;
    if (active >= maximum) return `This Museum already supports its maximum of ${maximum} Archaeologist${maximum === 1 ? '' : 's'}.`;
    if ((state.greatWorks ?? []).filter((work) => work.ownerId === civ.id && work.cityId === city.id && work.type === 'artifact').length >= capacity) {
      return 'This Archaeological Museum has no empty Artifact slots.';
    }
  }
  if (def.prereqPopulation !== undefined && city.pop < def.prereqPopulation) {
    return `Requires at least ${def.prereqPopulation} population.`;
  }
  if (def.class === 'settler' && hasActivePolicy(civ, 'isolationism')) return 'Isolationism prevents training or purchasing Settlers.';
  if (!resourcePaid && def.resource && !canAffordUnitResource(state, civ, def, city.id, formationSize)) {
    if (!gameHasExpansion(state, 'gatheringStorm')) {
      const requiredDistrict = def.domain === 'sea' ? 'Harbor'
        : def.district ? DISTRICT_BY_ID[def.district]?.name ?? 'required District' : 'Encampment';
      return `Requires 2 improved ${RESOURCE_BY_ID[def.resource]?.name ?? def.resource} copies, or 1 copy and a completed ${requiredDistrict} in this city.`;
    }
    const cost = unitStrategicResourceCost(state, def, city.id, formationSize);
    return `Requires ${cost} ${RESOURCE_BY_ID[def.resource]?.name ?? def.resource} in the strategic stockpile.`;
  }
  if (def.district && !hasDistrict(state, city, def.district)) {
    return pillagedDistrictMatches(state, city, def.district)
      ? `Repair the pillaged ${DISTRICT_BY_ID[def.district].name} first.`
      : `Requires a ${DISTRICT_BY_ID[def.district].name}.`;
  }
  if (def.id === 'missionary' && !cityHasBuildingOrReplacement(state, city, 'shrine')) return 'Requires a Shrine.';
  if (def.class === 'missionary' && city.religion === null) return 'This city has no majority Religion.';
  if (def.id === 'militaryEngineer' && !cityHasBuildingOrReplacement(state, city, 'armory')) return 'Requires an Armory in this city’s Encampment.';
  if (def.id === 'nihang' && !hasCityStateSuzerain(state, civ.id, 'lahore')) return 'Requires Suzerain status with Lahore.';
  if (def.id === 'warriorMonk') {
    const religion = state.religions.find((entry) => entry.id === city.religion);
    if (!religion?.beliefs.includes('warriorMonks')) return 'Requires this city to follow a Religion with the Warrior Monks belief.';
    if (!cityHasBuildingOrReplacement(state, city, 'temple')) return 'Requires a Temple.';
  }
  if (def.id === 'inquisitor') {
    const religion = state.religions.find((entry) => entry.id === city.religion);
    if (!religion?.inquisitionLaunched) return 'Requires an Apostle to launch this Religion’s Inquisition.';
    if (!cityHasBuildingOrReplacement(state, city, 'temple')) return 'Requires a Temple.';
  }
  if ((def.id === 'guru' || def.id === 'apostle') && !cityHasBuildingOrReplacement(state, city, 'temple')) return 'Requires a Temple.';
  if (def.domain === 'sea') {
    const t = getTile(state, city.q, city.r);
    const coastal = !!t && tileNeighbors(state, t).some((n) => isWater(n));
    if (!coastal && !hasDistrict(state, city, 'harbor')) return 'City is not coastal.';
  }
  return null;
}

/** Civ VI automatically converts a unit currently being produced when its direct upgrade is unlocked. */
export function upgradeObsoleteUnitProduction(state: GameState, civ: Civ): void {
  for (const city of state.cities) {
    if (city.owner !== civ.id) continue;
    const order = city.production[0];
    if (order?.kind !== 'unit') continue;
    const current = UNIT_BY_ID[order.id];
    if (!current) continue;
    let target = directUnitUpgrade(state, civ, current);
    if (!target) continue;
    // A unit can sit behind another queue item until several upgrades are
    // available. Follow unlocked links so it cannot become a permanently
    // blocked obsolete order in that case.
    while (target && unitRequirementsMet(state, civ, target)) {
      const samePaidResource = gameHasExpansion(state, 'gatheringStorm') && order.resourcePaid &&
        current.resource && current.resource === target.resource;
      const hasUpgradeResource = canAffordUnitResource(state, civ, target, city.id);
      if (target.resource && !samePaidResource && !hasUpgradeResource) break;
      if (!unitIsObsolete(state, civ, target)) break;
      target = directUnitUpgrade(state, civ, target);
    }
    if (!target || !unitRequirementsMet(state, civ, target) || unitBuildBlocker(state, civ, target, city, true)) continue;

    // GS must not let the automatic replacement create a strategic-resource deficit.
    // A resource already paid for the old unit also covers the replacement when it
    // uses the same resource; otherwise charge the replacement's requirement now.
    const alreadyPaidSameResource = gameHasExpansion(state, 'gatheringStorm') && order.resourcePaid &&
      current.resource && current.resource === target.resource;
    const hasUpgradeResource = canAffordUnitResource(state, civ, target, city.id);
    if (target.resource && !alreadyPaidSameResource && !hasUpgradeResource) continue;
    if (target.resource && !alreadyPaidSameResource) spendUnitResource(state, civ, target, city.id);
    order.id = target.id;
    order.resourcePaid = !!target.resource;
  }
}

function cityHasBuildingOrReplacement(state: GameState, city: City, buildingId: string): boolean {
  return cityBuildings(state, city).some((id) => id === buildingId || BUILDING_BY_ID[id]?.replaces === buildingId ||
    (buildingId === 'barracks' && ['stable', 'ordu'].includes(id)));
}

export interface ProductionOption {
  kind: ProductionItem['kind'];
  id: string;
  name: string;
  cost: number;
  turns: number;
  desc: string;
  disabled?: boolean;
  reason?: string;
  q?: number;
  r?: number;
}

function option(state: GameState, city: City, kind: ProductionItem['kind'], id: string, name: string, desc: string, disabled?: boolean, reason?: string, q?: number, r?: number): ProductionOption {
  const item: ProductionItem = { kind, id, progress: 0, q, r };
  const cost = productionCost(state, city, item);
  const perTurn = productionPerTurn(state, city, item);
  return {
    kind, id, name, cost, turns: perTurn > 0 ? Math.ceil((cost) / perTurn) : 999,
    desc, disabled, reason, q, r,
  };
}

export function availableUnitsForCiv(state: GameState, civ: Civ): UnitDef[] {
  const replaced = uniqueReplacements(civ, 'unit', state.ruleset);
  return UNITS.filter((u) => {
    if (u.uniqueTo && u.uniqueTo !== civ.civ) return false;
    if (replaced.has(u.id)) return false;
    return unitUnlocked(state, civ, u);
  });
}

export function availableBuildingsForCity(state: GameState, city: City): BuildingDef[] {
  return BUILDINGS.filter((b) => {
    // Keep the Babylon free-building pool identical to what this city can
    // actually start, including active rulesets, DLC packs, and replacements.
    if (b.id === 'palace') return false;
    if (b.faithOnlyPurchase) return false;
    if (b.worshipBelief && !state.religions.find((entry) => entry.id === city.religion)?.beliefs.includes(b.worshipBelief)) return false;
    return productionBlockerReason(state, city, { kind: 'building', id: b.id, progress: 0 }) === null;
  });
}

function governmentTier(governmentId: string | null): number {
  const government = governmentId ? GOVERNMENT_BY_ID[governmentId] : undefined;
  if (!government) return 0;
  if (['chiefdom', 'autocracy', 'oligarchy', 'classicalRepublic'].includes(government.id)) return 1;
  if (['merchantRepublic', 'monarchy', 'theocracy'].includes(government.id)) return 2;
  if (['democracy', 'communism', 'fascism'].includes(government.id)) return 3;
  return 4;
}

function hasGovernmentBuildingTier(state: GameState, ownerId: number, tier: number, currentItem?: ProductionItem): boolean {
  return state.cities.some((candidate) => candidate.owner === ownerId && (
    candidate.buildings.some((id) => BUILDING_BY_ID[id]?.governmentBuildingTier === tier) ||
    state.tiles.some((tile) => tile.cityId === candidate.id &&
      tile.district?.buildings.some((id) => BUILDING_BY_ID[id]?.governmentBuildingTier === tier)) ||
    candidate.production.some((item) => item !== currentItem && item.kind === 'building' && BUILDING_BY_ID[item.id]?.governmentBuildingTier === tier)
  ));
}

export function availableDistrictsForCity(state: GameState, city: City): DistrictType[] {
  const civ = getCiv(state, city.owner);
  if (!civ) return [];
  return DISTRICT_BUILD_ORDER.filter((type) => {
    const d = DISTRICT_BY_ID[type];
    if (!d) return false;
    if (!rulesetIncludes(state, d.requiresRuleset) || !contentPackIncludes(state, d.requiresContentPack)) return false;
    if (civ.civ === 'kongo' && civ.leader === 'Mvemba a Nzinga' && type === 'holySite') return false;
    if (d.uniqueTo && d.uniqueTo !== civ.civ) return false;
    if (DISTRICTS.some((candidate) => candidate.uniqueTo === civ.civ && candidate.replaces === type)) return false;
    if (type !== 'neighborhood' && type !== 'mbanza' && type !== 'canal' && districtExistsIncludingPillaged(state, city, type)) return false;
    if (type === 'governmentPlaza' && (state.tiles.some((tile) => tile.owner === city.owner && tile.district?.type === type) || state.cities.some((other) => other.owner === city.owner && other.production.some((order) => order.kind === 'district' && order.id === type)))) return false;
    if (districtTypesAreMutuallyExclusive(state, city, type)) return false;
    if (type === 'diplomaticQuarter' && state.cities.some((other) => other.owner === city.owner &&
      (districtExistsIncludingPillaged(state, other, type) || other.production.some((item) => item.kind === 'district' && item.id === type)))) return false;
    if (d.tech && !hasTech(civ, d.tech)) return false;
    if (d.civic && !hasCivic(civ, d.civic)) return false;
    return true;
  });
}

export function availableProjectsForCity(state: GameState, city: City): string[] {
  const civ = getCiv(state, city.owner);
  if (!civ) return [];
  return PROJECTS.filter((p) => {
    if (p.id === 'repairOuterDefenses') {
      return !productionBlockerReason(state, city, { kind: 'project', id: p.id, progress: 0 });
    }
    if (p.tech && !hasTech(civ, p.tech)) return false;
    if (p.civic && !hasCivic(civ, p.civic)) return false;
    if (p.uniqueTo && p.uniqueTo !== civ.civ) return false;
    if (p.uniqueToLeaderVariantId && p.uniqueToLeaderVariantId !== civ.leaderVariantId) return false;
    if (p.id === 'breadAndCircuses') {
      if (!hasDistrict(state, city, 'entertainmentComplex') && !hasDistrict(state, city, 'waterPark')) return false;
    } else if (p.district && !hasDistrict(state, city, p.district)) return false;
    if (p.effect === 'worldGamesTraining' && (state.activeNobelCompetition?.type !== 'worldGames' ||
        state.activeNobelCompetition.participants && !state.activeNobelCompetition.participants.includes(civ.id))) return false;
    if (p.effect === 'internationalSpaceStationTraining' && (state.activeNobelCompetition?.type !== 'internationalSpaceStation' ||
        state.activeNobelCompetition.participants && !state.activeNobelCompetition.participants.includes(civ.id))) return false;
    if (p.effect === 'climateAccordsDecommission' && (state.activeNobelCompetition?.type !== 'climateAccords' ||
        state.activeNobelCompetition.participants && !state.activeNobelCompetition.participants.includes(civ.id))) return false;
    if (p.requiredBuilding && !city.buildings.includes(p.requiredBuilding) &&
        !state.tiles.some((tile) => tile.cityId === city.id && tile.district?.complete && tile.district.buildings.includes(p.requiredBuilding!))) return false;
    if (p.effect === 'moveCapital' && (civ.leader !== 'Dido' || city.originalOwner !== civ.id || city.isCapital ||
      !state.tiles.some((tile) => tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged && tile.district.type === 'cothon'))) return false;
    if (p.id === 'carnival' && !hasDistrict(state, city, 'streetCarnival') && !hasDistrict(state, city, 'copacabana')) return false;
    if (p.space && !!productionBlockerReason(state, city, { kind: 'project', id: p.id, progress: 0 })) return false;
    return true;
  }).map((p) => p.id);
}

export function districtPlacementValid(state: GameState, city: City, tile: Tile, type: DistrictType): boolean {
  if (tile.cityId !== city.id || tile.owner !== city.owner) return false;
  if (tile.q === city.q && tile.r === city.r) return false;
  if (tile.district || tile.wonder || tile.nationalParkId !== undefined) return false;
  if (tile.naturalWonder) return false;
  const center = getTile(state, city.q, city.r);
  if (!center || tileDistance(center, tile) > 3) return false;
  const def = DISTRICT_BY_ID[type];
  if (!def || !rulesetIncludes(state, def.requiresRuleset) || !contentPackIncludes(state, def.requiresContentPack)) return false;
  if (def.hillsOnly && !tile.hills) return false;
  const owner = getCiv(state, city.owner);
  if (!owner) return false;
  if (owner.civ === 'gaul' && isSpecialDistrict(type) && tileNeighbors(state, tile).some((neighbor) =>
    state.cities.some((candidate) => candidate.q === neighbor.q && candidate.r === neighbor.r))) return false;
  if (!districtOrWonderResourceAllowed(state, owner, tile)) return false;
  if (owner.civ !== 'vietnam') {
    const featureRemovalTech = tile.feature === 'forest' ? 'mining'
      : tile.feature === 'rainforest' ? 'bronzeWorking'
        : tile.feature === 'marsh' ? 'irrigation' : undefined;
    if (featureRemovalTech && !hasTech(owner, featureRemovalTech)) return false;
  }
  if (districtTypesAreMutuallyExclusive(state, city, type)) return false;
  if (def.uniqueTo && def.uniqueTo !== owner?.civ) return false;
  if (DISTRICTS.some((candidate) => candidate.uniqueTo === owner?.civ && candidate.replaces === type)) return false;
  if (owner.civ === 'vietnam' && isSpecialDistrict(type) && !['harbor', 'royalDockyard', 'waterPark', 'copacabana'].includes(type) &&
    !['forest', 'rainforest', 'marsh'].includes(tile.feature ?? '')) return false;
  if (type === 'mbanza' && !['forest', 'rainforest'].includes(tile.feature ?? '')) return false;
  if (type === 'harbor' || type === 'royalDockyard') {
    if ((tile.terrain !== 'coast' && tile.terrain !== 'lake') || tile.feature === 'reef') return false;
    if (!tileNeighbors(state, tile).some((n) => !isWater(n))) return false;
    return true;
  }
  if (type === 'canal') return !!canalConnectionDirs(state, tile, city);
  if (type === 'waterPark' || type === 'copacabana') {
    if (tile.terrain !== 'coast' || tile.feature === 'reef') return false;
    return tileNeighbors(state, tile).some((n) => !isWater(n));
  }
  const floodplainDistrictAllowed = gameHasExpansion(state, 'gatheringStorm') || owner.civ === 'egypt';
  if (isWater(tile) || tile.terrain === 'mountain' ||
      tile.feature === 'floodplains' && type !== 'dam' && !floodplainDistrictAllowed) return false;
  if (type === 'dam') {
    const riverId = damRiverId(tile);
    if (tile.feature !== 'floodplains' || riverId === undefined) return false;
    return !state.tiles.some((candidate) => candidate.district?.type === 'dam' &&
      (candidate.district.riverId ?? damRiverId(candidate)) === riverId);
  }
  if (type === 'acropolis' && !tileNeighbors(state, tile).some((neighbor) =>
    neighbor.q === city.q && neighbor.r === city.r)) return false;
  if ((type === 'encampment' || type === 'ikanda' || type === 'thanh' || type === 'preserve') && tileNeighbors(state, tile).some((n) => n.q === city.q && n.r === city.r)) return false;
  if (type === 'diplomaticQuarter') return tileDistance(center, tile) === 1;
  if (type === 'aqueduct' || type === 'bath') {
    if (tileDistance(center, tile) !== 1) return false;
    // The source must enter the Aqueduct tile from an edge other than the
    // edge connecting it to the City Center; otherwise it cannot carry water
    // from that source into the city. `riverBetween` retains the legacy-save
    // paired-tile-flag fallback when explicit river edges are unavailable.
    const riverSource = tileNeighbors(state, tile).some((neighbor) =>
      (neighbor.q !== center.q || neighbor.r !== center.r) && riverBetween(tile, neighbor));
    const otherWaterSource = tile.feature === 'oasis' ||
      tileNeighbors(state, tile).some((neighbor) =>
        neighbor.terrain === 'mountain' || neighbor.terrain === 'lake' || neighbor.feature === 'oasis');
    return riverSource || otherWaterSource;
  }
  if (def.coast && tile.terrain !== 'coast') return false;
  if (def.coastal && !tileNeighbors(state, center).some((n) => n.terrain === 'coast')) return false;
  if (type === 'entertainmentComplex' || type === 'streetCarnival' || type === 'neighborhood' || type === 'spaceport' || type === 'aerodrome') {
    if (tile.hills) return false;
  }
  return true;
}

function canalConnectionDirs(state: GameState, tile: Tile, city: City, extraEndpoint?: Tile): [number, number] | null {
  if (isWater(tile) || tile.terrain === 'mountain' || tile.hills || tile.feature === 'floodplains') return null;
  for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) {
    const turn = Math.min((b - a + 6) % 6, (a - b + 6) % 6);
    if (turn !== 2 && turn !== 3) continue;
    const first = getTile(state, tile.q + HEX_DIRS[a].q, tile.r + HEX_DIRS[a].r);
    const second = getTile(state, tile.q + HEX_DIRS[b].q, tile.r + HEX_DIRS[b].r);
    if (!first || !second) continue;
    const endpoint = (candidate: Tile) => isWater(candidate) ||
      candidate.q === city.q && candidate.r === city.r ||
      candidate.q === extraEndpoint?.q && candidate.r === extraEndpoint?.r;
    if (endpoint(first) && endpoint(second) && (isWater(first) || isWater(second) || extraEndpoint !== undefined)) return [a, b];
  }
  return null;
}

export function findDistrictTile(state: GameState, city: City, type: DistrictType): Tile | null {
  let best: Tile | null = null;
  let bestScore = -Infinity;
  const center = getTile(state, city.q, city.r);
  for (const t of state.tiles) {
    if (city.production.some((order) => order.kind === 'district' && order.q === t.q && order.r === t.r)) continue;
    if (!districtPlacementValid(state, city, t, type)) continue;
    const previousDistrict = t.district;
    t.district = { type, complete: true, buildings: [] };
    const adjacencyYields = districtAdjacencyYields(state, city, t);
    t.district = previousDistrict;
    let score = tileYieldScore(adjacencyYields);
    if (type === 'aqueduct' || type === 'bath') score += 4;
    if (center) score -= tileDistance(center, t) * 0.2;
    const y = tileYields(state, t, getCiv(state, city.owner));
    score += y.food * 0.2 + y.production * 0.2;
    const civ = getCiv(state, city.owner);
    if (civ?.civ === 'america' && civ.leaderVariantId === 'teddyBullMoose') {
      score += Math.max(0, tileAppeal(state, t)) * 0.5;
    }
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

function goldenGateBridgeLandEnds(state: GameState, tile: Tile): [Tile, Tile] | null {
  for (let direction = 0; direction < 3; direction++) {
    const firstDirection = HEX_DIRS[direction];
    const secondDirection = HEX_DIRS[direction + 3];
    const first = getTile(state, tile.q + firstDirection.q, tile.r + firstDirection.r);
    const second = getTile(state, tile.q + secondDirection.q, tile.r + secondDirection.r);
    if (!first || !second || isWater(first) || isWater(second) || first.terrain === 'mountain' || second.terrain === 'mountain' ||
        first.naturalWonder || second.naturalWonder) continue;
    const leftDirs = [HEX_DIRS[(direction + 1) % 6], HEX_DIRS[(direction + 2) % 6]];
    const rightDirs = [HEX_DIRS[(direction + 4) % 6], HEX_DIRS[(direction + 5) % 6]];
    const leftHasWater = leftDirs.some((side) => {
      const neighbor = getTile(state, tile.q + side.q, tile.r + side.r);
      return !!neighbor && isWater(neighbor);
    });
    const rightHasWater = rightDirs.some((side) => {
      const neighbor = getTile(state, tile.q + side.q, tile.r + side.r);
      return !!neighbor && isWater(neighbor);
    });
    if (leftHasWater && rightHasWater) return [first, second];
  }
  return null;
}

export function wonderPlacementValid(state: GameState, city: City, tile: Tile, wonder: WonderDef): boolean {
  if (tile.cityId !== city.id || tile.owner !== city.owner) return false;
  if (tile.q === city.q && tile.r === city.r) return false;
  if (tile.district || tile.wonder || tile.nationalParkId !== undefined) return false;
  if (tile.naturalWonder) return false;
  const center = getTile(state, city.q, city.r);
  if (!center || tileDistance(center, tile) > 3) return false;
  const owner = getCiv(state, city.owner);
  if (!owner || !districtOrWonderResourceAllowed(state, owner, tile)) return false;
  const egyptianFloodplain = owner.civ === 'egypt' && tile.feature === 'floodplains';
  const gatheringStormFloodplain = gameHasExpansion(state, 'gatheringStorm') && tile.feature === 'floodplains';
  const desertFloodplainWonder = tile.terrain === 'desert' && tile.feature === 'floodplains' &&
    (wonder.id === 'pyramids' || wonder.id === 'etemenanki');
  if (tile.feature === 'floodplains' && !egyptianFloodplain && !gatheringStormFloodplain && wonder.id !== 'greatBath' &&
      !wonder.features?.includes('floodplains') && !desertFloodplainWonder) return false;
  if (wonder.feature !== tile.feature) {
    const featureRemovalTech = tile.feature === 'forest' ? 'mining'
      : tile.feature === 'rainforest' ? 'bronzeWorking'
        : tile.feature === 'marsh' ? 'irrigation' : undefined;
    if (featureRemovalTech && (!owner || !hasTech(owner, featureRemovalTech))) return false;
  }
  if (wonder.mountain) {
    if (tile.terrain !== 'mountain') return false;
  } else if (wonder.coast) {
    if (tile.terrain !== 'coast' || !tileNeighbors(state, tile).some((neighbor) => !isWater(neighbor))) return false;
  } else if (wonder.lake) {
    if (tile.terrain !== 'lake' || !tileNeighbors(state, tile).some((neighbor) => !isWater(neighbor))) return false;
  } else {
    if (isWater(tile) || tile.terrain === 'mountain') return false;
    if (wonder.terrain && !wonder.terrain.includes(tile.terrain)) return false;
    if (wonder.feature && tile.feature !== wonder.feature) return false;
    if (wonder.features && (!tile.feature || !wonder.features.includes(tile.feature))) return false;
    if (wonder.hills && !tile.hills) return false;
    if (wonder.flat && tile.hills) return false;
  }
  if (wonder.river) {
    if (!tile.river && !tileNeighbors(state, tile).some((neighbor) => riverBetween(tile, neighbor))) return false;
  }
  if (wonder.district) {
    const adjacentDistricts = tileNeighbors(state, tile).filter((neighbor) => neighbor.district?.complete &&
      (neighbor.district.type === wonder.district || DISTRICT_BY_ID[neighbor.district.type]?.replaces === wonder.district));
    if (!adjacentDistricts.length) return false;
    if (wonder.districtBuilding && !adjacentDistricts.some((neighbor) =>
      !neighbor.district!.pillaged && neighbor.district!.buildings.includes(wonder.districtBuilding!) &&
      !neighbor.district!.pillagedBuildings?.includes(wonder.districtBuilding!))) return false;
  }
  if (wonder.id === 'goldenGateBridge' && !goldenGateBridgeLandEnds(state, tile)) return false;
  if (wonder.panamaCanal) {
    let valid = false;
    for (let direction = 0; direction < 3 && !valid; direction++) {
      const first = getTile(state, tile.q + HEX_DIRS[direction].q, tile.r + HEX_DIRS[direction].r);
      const secondDirection = direction + 3;
      const second = getTile(state, tile.q + HEX_DIRS[secondDirection].q, tile.r + HEX_DIRS[secondDirection].r);
      if (!first || !second) continue;
      const canBuildConnectingCanal = (site: Tile) => site.cityId === city.id && site.owner === city.owner &&
        !site.district && !site.wonder && !site.naturalWonder && site.nationalParkId === undefined &&
        districtOrWonderResourceAllowed(state, owner, site) && !!canalConnectionDirs(state, site, city, tile);
      const secondEndpoint = isWater(second) || second.q === city.q && second.r === city.r || canBuildConnectingCanal(second);
      valid = canBuildConnectingCanal(first) && secondEndpoint || canBuildConnectingCanal(second) &&
        (isWater(first) || first.q === city.q && first.r === city.r || canBuildConnectingCanal(first));
    }
    if (!valid) return false;
  }
  if (wonder.cityCenterAdjacent && !tileNeighbors(state, tile).some((neighbor) =>
    neighbor.q === city.q && neighbor.r === city.r)) return false;
  if (wonder.capitalAdjacent) {
    const capital = state.cities.find((candidate) => candidate.owner === city.owner && candidate.isCapital);
    if (!capital || hexDistance(capital.q, capital.r, tile.q, tile.r) !== 1) return false;
  }
  if (wonder.requiresReligion && (owner.religion === null || owner.religion === undefined)) return false;
  if (wonder.id === 'eiffelTower' && !tileNeighbors(state, tile).some((neighbor) =>
    neighbor.q === city.q && neighbor.r === city.r)) return false;
  if (wonder.id === 'templeOfArtemis' && !tileNeighbors(state, tile).some((neighbor) =>
    neighbor.improvement === 'camp' && !neighbor.improvementPillaged)) return false;
  if (wonder.id === 'mahabodhiTemple') {
    const adjacentHolySiteTemple = tileNeighbors(state, tile).some((neighbor) => {
      const district = neighbor.district;
      const districtType = district ? DISTRICT_BY_ID[district.type]?.replaces ?? district.type : undefined;
      return district?.complete && !district.pillaged && districtType === 'holySite' &&
        district.buildings.includes('temple') && !district.pillagedBuildings?.includes('temple');
    });
    if (!adjacentHolySiteTemple) return false;
  }
  if (wonder.id === 'greatZimbabwe') {
    const adjacentCattle = tileNeighbors(state, tile).some((neighbor) => neighbor.resource === 'cattle');
    const adjacentHubWithMarket = tileNeighbors(state, tile).some((neighbor) => {
      const district = neighbor.district;
      const districtType = district ? DISTRICT_BY_ID[district.type]?.replaces ?? district.type : undefined;
      return district?.complete && !district.pillaged && districtType === 'commercialHub' &&
        district.buildings.includes('market') && !district.pillagedBuildings?.includes('market');
    });
    if (!adjacentCattle || !adjacentHubWithMarket) return false;
  }
  if (wonder.id === 'stonehenge' && !tileNeighbors(state, tile).some((neighbor) => neighbor.resource === 'stone')) {
    return false;
  }
  if (wonder.id === 'terracottaArmy') {
    const validEncampment = tileNeighbors(state, tile).some((neighbor) => {
      const district = neighbor.district;
      const type = district ? DISTRICT_BY_ID[district.type]?.replaces ?? district.type : undefined;
      return district?.complete && !district.pillaged && type === 'encampment' &&
        district.buildings.some((building) => ['barracks', 'stable'].includes(building) &&
          !district.pillagedBuildings?.includes(building));
    });
    if (!validEncampment) return false;
  }
  if (wonder.id === 'greatLibrary') {
    const adjacentCampusLibrary = tileNeighbors(state, tile).some((neighbor) => {
      const district = neighbor.district;
      const districtType = district ? DISTRICT_BY_ID[district.type]?.replaces ?? district.type : undefined;
      return district?.complete && districtType === 'campus' && district.buildings.includes('library') &&
        !district.pillagedBuildings?.includes('library');
    });
    if (!adjacentCampusLibrary) return false;
  }
  if (wonder.id === 'colosseum') {
    const adjacentEntertainmentArena = tileNeighbors(state, tile).some((neighbor) => {
      const district = neighbor.district;
      const districtType = district ? DISTRICT_BY_ID[district.type]?.replaces ?? district.type : undefined;
      return district?.complete && districtType === 'entertainmentComplex' && district.buildings.includes('arena') &&
        !district.pillagedBuildings?.includes('arena');
    });
    if (!adjacentEntertainmentArena) return false;
  }
  if (wonder.id === 'ruhrValley') {
    const adjacentIndustrialFactory = tileNeighbors(state, tile).some((neighbor) => {
      const district = neighbor.district;
      const districtType = district ? DISTRICT_BY_ID[district.type]?.replaces ?? district.type : undefined;
      return district?.complete && districtType === 'industrialZone' && district.buildings.includes('factory') &&
        !district.pillagedBuildings?.includes('factory');
    });
    if (!adjacentIndustrialFactory) return false;
  }
  if (wonder.id === 'bigBen') {
    const adjacentCommercialBank = tileNeighbors(state, tile).some((neighbor) => {
      const district = neighbor.district;
      const districtType = district ? DISTRICT_BY_ID[district.type]?.replaces ?? district.type : undefined;
      return district?.complete && districtType === 'commercialHub' && district.buildings.includes('bank') &&
        !district.pillagedBuildings?.includes('bank');
    });
    if (!adjacentCommercialBank) return false;
  }
  if (wonder.id === 'broadway') {
    const adjacentTheater = tileNeighbors(state, tile).some((neighbor) => {
      const district = neighbor.district;
      const districtType = district ? DISTRICT_BY_ID[district.type]?.replaces ?? district.type : undefined;
      return district?.complete && districtType === 'theaterSquare';
    });
    if (!adjacentTheater) return false;
  }
  if (wonder.id === 'maracana') {
    const adjacentEntertainmentStadium = tileNeighbors(state, tile).some((neighbor) => {
      const district = neighbor.district;
      const districtType = district ? DISTRICT_BY_ID[district.type]?.replaces ?? district.type : undefined;
      return district?.complete && districtType === 'entertainmentComplex' && district.buildings.includes('stadium') &&
        !district.pillagedBuildings?.includes('stadium');
    });
    if (!adjacentEntertainmentStadium) return false;
  }
  if (wonder.id === 'oxfordUniversity') {
    const adjacentCampusUniversity = tileNeighbors(state, tile).some((neighbor) => {
      const district = neighbor.district;
      const districtType = district ? DISTRICT_BY_ID[district.type]?.replaces ?? district.type : undefined;
      return district?.complete && districtType === 'campus' && district.buildings.includes('university') &&
        !district.pillagedBuildings?.includes('university');
    });
    if (!adjacentCampusUniversity) return false;
  }
  if (wonder.id === 'greatLighthouse') {
    const neighbors = tileNeighbors(state, tile);
    const adjacentLand = neighbors.some((neighbor) => !isWater(neighbor));
    const harborWithLighthouse = neighbors.some((neighbor) => {
      const district = neighbor.district;
      const districtType = district ? DISTRICT_BY_ID[district.type]?.replaces ?? district.type : undefined;
      return district?.complete && districtType === 'harbor' && district.buildings.includes('lighthouse') &&
        !district.pillagedBuildings?.includes('lighthouse');
    });
    if (!adjacentLand || !harborWithLighthouse) return false;
  }
  if (wonder.id === 'sydneyOperaHouse') {
    const neighbors = tileNeighbors(state, tile);
    const adjacentLand = neighbors.some((neighbor) => !isWater(neighbor));
    const adjacentHarbor = neighbors.some((neighbor) => {
      const district = neighbor.district;
      const districtType = district ? DISTRICT_BY_ID[district.type]?.replaces ?? district.type : undefined;
      return district?.complete && districtType === 'harbor';
    });
    if (!adjacentLand || !adjacentHarbor) return false;
  }
  if (wonder.id === 'statueOfLiberty') {
    const neighbors = tileNeighbors(state, tile);
    const adjacentLand = neighbors.some((neighbor) => !isWater(neighbor));
    const adjacentHarbor = neighbors.some((neighbor) => {
      const district = neighbor.district;
      const districtType = district ? DISTRICT_BY_ID[district.type]?.replaces ?? district.type : undefined;
      return district?.complete && districtType === 'harbor';
    });
    if (!adjacentLand || !adjacentHarbor) return false;
  }
  if (wonder.id === 'colossus') {
    const neighbors = tileNeighbors(state, tile);
    const adjacentLand = neighbors.some((neighbor) => !isWater(neighbor));
    const adjacentHarbor = neighbors.some((neighbor) => {
      const district = neighbor.district;
      const districtType = district ? DISTRICT_BY_ID[district.type]?.replaces ?? district.type : undefined;
      return district?.complete && districtType === 'harbor';
    });
    if (!adjacentLand || !adjacentHarbor) return false;
  }
  if (wonder.id === 'forbiddenCity') {
    const adjacentCityCenter = tileNeighbors(state, tile).some((neighbor) =>
      state.cities.some((adjacentCity) => adjacentCity.q === neighbor.q && adjacentCity.r === neighbor.r));
    if (!adjacentCityCenter) return false;
  }
  if (wonder.id === 'potalaPalace' && !tileNeighbors(state, tile).some((neighbor) => neighbor.terrain === 'mountain')) return false;
  return true;
}

/** Districts and Wonders cannot erase Luxuries or revealed Strategics.
 * Bonus resources can be removed only after their harvest technology; hidden
 * Strategic resources remain placeable and become accessible when revealed.
 */
function districtOrWonderResourceAllowed(state: GameState, owner: Civ, tile: Tile): boolean {
  if (!tile.resource) return true;
  const resource = RESOURCE_BY_ID[tile.resource];
  if (!resource) return true;
  if (resource.kind === 'luxury') return false;
  if (resource.kind === 'strategic') {
    const revealTech = resourceRevealTech(state, resource);
    return !revealTech || !hasTech(owner, revealTech);
  }
  return !resource.harvestTech || hasTech(owner, resource.harvestTech);
}

export function findWonderTile(state: GameState, city: City, wonder: WonderDef): Tile | null {
  let best: Tile | null = null;
  let bestScore = -Infinity;
  const civ = getCiv(state, city.owner);
  for (const t of state.tiles) {
    if (!wonderPlacementValid(state, city, t, wonder)) continue;
    const y = tileYields(state, t, getCiv(state, city.owner));
    const appealPreference = civ?.civ === 'america' && civ.leaderVariantId === 'teddyBullMoose'
      ? Math.max(0, tileAppeal(state, t)) * 0.5 : 0;
    const score = y.food + y.production + y.gold * 0.5 + y.science + y.culture + y.faith + appealPreference;
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

export function wonderAvailable(state: GameState, civ: Civ, wonder: WonderDef): boolean {
  if (wonder.tech && !hasTech(civ, wonder.tech)) return false;
  if (wonder.civic && !hasCivic(civ, wonder.civic)) return false;
  if (wonder.requiresReligion && (civ.religion === null || civ.religion === undefined)) return false;
  return !state.tiles.some((t) => t.wonder === wonder.id);
}

export function productionOptions(state: GameState, city: City): ProductionOption[] {
  const civ = getCiv(state, city.owner);
  if (!civ) return [];
  const out: ProductionOption[] = [];
  const addQueueOption = (
    kind: ProductionItem['kind'], id: string, name: string, desc: string,
    q?: number, r?: number, forcedReason?: string,
  ): void => {
    const item: ProductionItem = { kind, id, progress: 0, q, r };
    const reason = forcedReason ?? productionQueueBlockerReason(state, city, item, true);
    out.push(option(state, city, kind, id, name, desc, !!reason, reason ?? undefined, q, r));
  };
  for (const u of availableUnitsForCiv(state, civ)) {
    addQueueOption('unit', u.id, u.name, u.desc ?? '');
  }
  for (const b of availableBuildingsForCity(state, city)) {
    addQueueOption('building', b.id, b.name, b.desc ?? '');
  }
  for (const type of availableDistrictsForCity(state, city)) {
    const d = DISTRICT_BY_ID[type];
    const tile = findDistrictTile(state, city, type);
    addQueueOption('district', type, d.name, d.desc ?? '', tile?.q, tile?.r,
      tile ? undefined : 'No valid tile to place this district.');
  }
  for (const w of WONDERS) {
    if (!wonderAvailable(state, civ, w)) continue;
    const tile = findWonderTile(state, city, w);
    addQueueOption('wonder', w.id, w.name, w.desc, tile?.q, tile?.r,
      tile ? undefined : 'No valid tile to build this Wonder.');
  }
  for (const pid of availableProjectsForCity(state, city)) {
    const p = PROJECT_BY_ID[pid];
    addQueueOption('project', pid, p.name, p.desc);
  }
  for (const tile of state.tiles) {
    if (tile.cityId !== city.id || !tile.district) continue;
    if (tile.district.pillaged) {
      addQueueOption('project', `repairDistrict:${tile.q},${tile.r}`, `Repair ${DISTRICT_BY_ID[tile.district.type]?.name ?? 'District'}`,
        `Restore this district for 25% of its original Production cost.`, tile.q, tile.r);
    }
    for (const buildingId of tile.district.pillagedBuildings ?? []) {
      if (tile.district.pillaged) continue;
      const building = BUILDING_BY_ID[buildingId];
      if (building) addQueueOption('project', `repairBuilding:${buildingId}`, `Repair ${building.name}`, `Restore this pillaged building for 25% of its original Production cost.`);
    }
  }
  for (const buildingId of city.pillagedBuildings ?? []) {
    const building = BUILDING_BY_ID[buildingId];
    if (building) addQueueOption('project', `repairBuilding:${buildingId}`, `Repair ${building.name}`, `Restore this pillaged building for 25% of its original Production cost.`);
  }
  return out;
}

function frenchExcessLuxuryCopies(state: GameState, civ: Civ): number {
  return [...netLuxuryCopies(state, civ).values()].reduce((sum, count) => sum + Math.max(0, count - 1), 0);
}

function applyProject(state: GameState, civ: Civ, city: City, projectId: string, productionInvested = 0): void {
  if (projectId.startsWith('repairDistrict:')) {
    const [q, r] = projectId.slice('repairDistrict:'.length).split(',').map(Number);
    const tile = Number.isFinite(q) && Number.isFinite(r) ? getTile(state, q, r) : undefined;
    if (!tile?.district?.pillaged || tile.cityId !== city.id) return;
    tile.district.pillaged = false;
    if (tile.district.type === 'oppidum' || tile.district.type === 'encampment' ||
        DISTRICT_BY_ID[tile.district.type]?.replaces === 'encampment') {
      tile.district.hp = 100;
      tile.district.bombardUsed = false;
      tile.district.bombardCount = 0;
    }
    if (civ.isHuman) state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `${DISTRICT_BY_ID[tile.district.type]?.name ?? 'District'} repaired in ${city.name}.`,
      type: 'city', q: tile.q, r: tile.r,
    });
    return;
  }
  if (projectId.startsWith('repairBuilding:')) {
    const buildingId = projectId.slice('repairBuilding:'.length);
    if (city.buildings.includes(buildingId) && cityBuildingIsPillaged(city, buildingId)) {
      city.pillagedBuildings = (city.pillagedBuildings ?? []).filter((id) => id !== buildingId);
      if (city.pillagedBuildings.length === 0) delete city.pillagedBuildings;
      city.buildingBuiltEra ??= {};
      city.buildingBuiltEra[buildingId] = state.worldEra;
      if (civ.isHuman) state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: civ.id, text: `${BUILDING_BY_ID[buildingId]?.name ?? buildingId} repaired in ${city.name}.`, type: 'city', q: city.q, r: city.r });
      return;
    }
    const tile = state.tiles.find((t) => t.cityId === city.id && t.district?.buildings.includes(buildingId));
    if (tile?.district) {
      tile.district.pillagedBuildings = (tile.district.pillagedBuildings ?? []).filter((id) => id !== buildingId);
      if (tile.district.pillagedBuildings.length === 0) delete tile.district.pillagedBuildings;
      city.buildingBuiltEra ??= {};
      city.buildingBuiltEra[buildingId] = state.worldEra;
      if (civ.isHuman) state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: civ.id, text: `${BUILDING_BY_ID[buildingId]?.name ?? buildingId} repaired in ${city.name}.`, type: 'city', q: tile.q, r: tile.r });
    }
    return;
  }
  const p = PROJECT_BY_ID[projectId];
  if (!p) return;
  if (p.effect === 'productionConversion') return;
  if (p.effect === 'worldGamesTraining') {
    const competition = state.activeNobelCompetition;
    if (competition?.type === 'worldGames' &&
        (!competition.participants || competition.participants.includes(civ.id))) {
      competition.scores[civ.id] = (competition.scores[civ.id] ?? 0) + 50;
    }
    return;
  }
  if (p.effect === 'internationalSpaceStationTraining') {
    const competition = state.activeNobelCompetition;
    if (competition?.type === 'internationalSpaceStation' &&
        (!competition.participants || competition.participants.includes(civ.id))) {
      competition.scores[civ.id] = (competition.scores[civ.id] ?? 0) + 30;
    }
    return;
  }
  if (p.effect === 'climateAccordsDecommission') {
    const competition = state.activeNobelCompetition;
    const buildingId = p.requiredBuilding;
    if (competition?.type !== 'climateAccords' || !buildingId ||
        competition.participants && !competition.participants.includes(civ.id)) return;
    city.buildings = city.buildings.filter((id) => id !== buildingId);
    city.pillagedBuildings = city.pillagedBuildings?.filter((id) => id !== buildingId);
    for (const tile of state.tiles) {
      if (tile.cityId !== city.id || !tile.district) continue;
      tile.district.buildings = tile.district.buildings.filter((id) => id !== buildingId);
      tile.district.pillagedBuildings = tile.district.pillagedBuildings?.filter((id) => id !== buildingId);
    }
    competition.scores[civ.id] = (competition.scores[civ.id] ?? 0) + 100;
    if (civ.isHuman) state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `${p.name} completed in ${city.name}: Power Plant removed and +100 Climate Accords points.`,
      type: 'science', q: city.q, r: city.r,
    });
    return;
  }
  if (p.effect === 'moveCapital') {
    if (civ.civ !== 'phoenicia' || civ.leader !== 'Dido' || city.originalOwner !== civ.id || city.isCapital) return;
    for (const oldCapital of state.cities.filter((candidate) => candidate.owner === civ.id && candidate.isCapital)) {
      oldCapital.isCapital = false;
      oldCapital.buildings = oldCapital.buildings.filter((id) => id !== 'palace');
    }
    city.isCapital = true;
    if (!city.buildings.includes('palace')) city.buildings.push('palace');
    if (civ.isHuman) state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `Phoenicia moved its Capital to ${city.name}.`, type: 'city', q: city.q, r: city.r,
    });
    return;
  }
  if (p.effect === 'carbonRecapture') {
    recaptureCarbon(state, civ);
    if (civ.isHuman) state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `Carbon Recapture completed in ${city.name}: −50,000 lifetime CO₂ and +30 Diplomatic Favor.`,
      type: 'diplo', q: city.q, r: city.r,
    });
    return;
  }
  if (p.effect === 'repairOuterDefenses') {
    if (city.urbanDefenseHp !== undefined) city.urbanDefenseHp = outerDefenseMaxHp(city);
    else city.wallHp = outerDefenseMaxHp(city);
    city.wallLastDamagedTurn = undefined;
    for (const tile of cityDefensiveDistrictTiles(state, city)) {
      tile.district!.outerDefenseHp = outerDefenseMaxHp(city);
      tile.district!.wallLastDamagedTurn = undefined;
    }
    if (civ.isHuman) state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: civ.id, text: `${city.name}'s outer defenses are repaired.`, type: 'city', q: city.q, r: city.r });
    return;
  }
  if (p.effect === 'breadAndCircuses') {
    city.loyalty = Math.min(100, (city.loyalty ?? 100) + 20);
    if (civ.isHuman) state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `Bread and Circuses completed in ${city.name}: +20 Loyalty.`, type: 'city', q: city.q, r: city.r,
    });
    return;
  }
  if (p.effect === 'courtFestival') {
    if (civ.civ !== 'france' || civ.leaderVariantId !== 'catherineMagnificence') return;
    const excessCopies = frenchExcessLuxuryCopies(state, civ);
    const award = Math.round(50 * gameSpeedCostMultiplier(state.gameSpeed) * excessCopies);
    civ.cultureOverflow += award;
    for (const rival of state.civs) {
      if (rival.alive && !rival.isCityState && rival.id !== civ.id) {
        civ.tourismPressure[rival.id] = (civ.tourismPressure[rival.id] ?? 0) + award;
      }
    }
    if (civ.isHuman) state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `Court Festival completed in ${city.name}: +${award} Culture and Tourism from ${excessCopies} excess Luxury ${excessCopies === 1 ? 'copy' : 'copies'}.`,
      type: 'culture', q: city.q, r: city.r,
    });
    return;
  }
  if (['scienceProject', 'faithProject', 'cultureProject', 'goldProject'].includes(p.effect)) {
    const points = Math.floor(productionInvested * (p.greatPersonPointRate ?? 0.22) / gameSpeedCostMultiplier(state.gameSpeed));
    const classes = p.completionGreatPersonClasses ?? (p.completionGreatPersonClass ? [p.completionGreatPersonClass] : []);
    for (const cls of classes) addGreatPersonPoints(state, civ, cls, points);
    const yieldType = p.effect === 'scienceProject' ? 'science' : p.effect === 'faithProject' ? 'faith' :
      p.effect === 'cultureProject' ? 'culture' : 'gold';
    if (civ.isHuman) state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `${p.name} completed in ${city.name}: +${points} Great Person points${classes.length ? ` for ${classes.join(', ')}` : ''}.`,
      type: yieldType, q: city.q, r: city.r,
    });
    return;
  }
  const amount = Math.round((p.amount ?? 0) * (1 + (civ.era ? ['ancient', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'atomic', 'information', 'future'].indexOf(civ.era) * 0.25 : 0)));
  if (p.effect === 'science') {
    civ.scienceOverflow += amount;
    if (civ.isHuman) state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: civ.id, text: `${p.name} completed: +${amount} Science.`, type: 'science', q: city.q, r: city.r });
  } else if (p.effect === 'culture') {
    civ.cultureOverflow += amount;
    if (civ.isHuman) state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: civ.id, text: `${p.name} completed: +${amount} Culture.`, type: 'culture', q: city.q, r: city.r });
  } else if (p.effect === 'gold') {
    civ.gold += amount;
    if (civ.isHuman) state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: civ.id, text: `${p.name} completed: +${amount} Gold.`, type: 'gold', q: city.q, r: city.r });
  } else if (p.effect === 'faith') {
    civ.faith += amount;
    if (civ.isHuman) state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: civ.id, text: `${p.name} completed: +${amount} Faith.`, type: 'faith', q: city.q, r: city.r });
  } else if (p.effect === 'spaceSatellite') {
    civ.spaceship.satellite = true;
    for (const tile of state.tiles) civ.explored[tileKey(tile.q, tile.r)] = 1;
    triggerBoost(state, civ.id, 'spaceship:satellite');
    if (civ.isHuman) state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: civ.id, text: 'Earth Satellite launched! The Space Race has begun.', type: 'science', q: city.q, r: city.r });
  } else if (p.effect === 'spaceMoon') {
    civ.spaceship.moon = true;
    triggerBoost(state, civ.id, 'spaceship:moon');
    if (civ.isHuman) state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: civ.id, text: 'Moon Landing achieved!', type: 'science', q: city.q, r: city.r });
  } else if (p.effect === 'spaceMars') {
    civ.spaceship.mars = true;
    triggerBoost(state, civ.id, 'spaceship:mars');
    if (civ.isHuman) state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: civ.id, text: 'Mars Colony established!', type: 'science', q: city.q, r: city.r });
  } else if (p.effect === 'spaceExoplanet') {
    civ.spaceship.exoplanetLaunched = true;
    civ.spaceship.lightYears = 0;
    if (civ.isHuman) state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: civ.id, text: 'Exoplanet Expedition launched. The ship is traveling toward its destination.', type: 'science', q: city.q, r: city.r });
  } else if (p.effect === 'spaceLagrange') {
    civ.spaceship.lagrangeStations += 1;
    const poweredTerrestrialStations = state.cities
      .filter((ownedCity) => ownedCity.owner === civ.id && ownedCity.powered)
      .reduce((sum, ownedCity) => sum + (ownedCity.terrestrialStations ?? 0), 0);
    if (civ.isHuman) state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: civ.id, text: `Lagrange Laser Station completed. Expedition speed is now ${1 + civ.spaceship.lagrangeStations + poweredTerrestrialStations} light-years per turn.`, type: 'science', q: city.q, r: city.r });
  } else if (p.effect === 'spaceTerrestrial') {
    civ.spaceship.terrestrialStations += 1;
    city.terrestrialStations = (city.terrestrialStations ?? 0) + 1;
    if (civ.isHuman) state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: civ.id, text: 'Terrestrial Laser Station completed. It adds 5 Power demand to this city and accelerates the Expedition by 1 light-year per turn while powered.', type: 'science', q: city.q, r: city.r });
  } else if (p.effect === 'carnival') {
    const speed = gameSpeedCostMultiplier(state.gameSpeed);
    const industrialPoints = Math.floor(productionInvested * 0.11 / speed);
    const culturePoints = Math.floor(productionInvested * 0.22 / speed);
    addGreatPersonPoints(state, civ, 'engineer', industrialPoints);
    addGreatPersonPoints(state, civ, 'merchant', industrialPoints);
    for (const cls of ['writer', 'artist', 'musician'] as const) addGreatPersonPoints(state, civ, cls, culturePoints);
    if (civ.isHuman) state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `Carnival completed in ${city.name}: +${industrialPoints} Great Engineer and Merchant points; +${culturePoints} Great Writer, Artist and Musician points.`,
      type: 'good', q: city.q, r: city.r,
    });
  }
}

function refundLostWonderOrders(state: GameState, wonderId: string, winnerCityId: number): void {
  const winnerCity = state.cities.find((city) => city.id === winnerCityId);
  const winner = winnerCity ? getCiv(state, winnerCity.owner) : undefined;
  for (const rivalCity of state.cities) {
    if (rivalCity.id === winnerCityId) continue;
    const activeOrders = rivalCity.production.filter((order) => order.kind === 'wonder' && order.id === wonderId);
    const bankedOrders = rivalCity.productionBank?.filter((order) => order.kind === 'wonder' && order.id === wonderId) ?? [];
    if (!activeOrders.length && !bankedOrders.length) continue;
    rivalCity.production = rivalCity.production.filter((order) => !(order.kind === 'wonder' && order.id === wonderId));
    if (bankedOrders.length && rivalCity.productionBank) {
      rivalCity.productionBank = rivalCity.productionBank.filter((order) => !(order.kind === 'wonder' && order.id === wonderId));
      if (!rivalCity.productionBank.length) rivalCity.productionBank = undefined;
    }
    const refund = Math.floor([...activeOrders, ...bankedOrders].reduce((sum, order) => sum + order.progress, 0) / 2);
    rivalCity.productionOverflow = (rivalCity.productionOverflow ?? 0) + refund;
    const rival = getCiv(state, rivalCity.owner);
    if (rival?.civ === 'china' && winner && winner.id !== rival.id) {
      rival.flags[`qinWonderLostTo:${winner.id}`] = 1;
    }
    if (rival?.isHuman) {
      const wonderName = WONDER_BY_ID[wonderId]?.name ?? wonderId;
      state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: rival.id,
        text: `${wonderName} was completed elsewhere. ${refund} Production returned to ${rivalCity.name}.`,
        type: 'city', q: rivalCity.q, r: rivalCity.r,
      });
    }
  }
}

function grantHippodromeCavalry(state: GameState, civ: Civ, city: City, q = city.q, r = city.r): void {
  if (civ.civ !== 'byzantium') return;
  const unit = availableUnitsForCiv(state, civ)
    .filter((candidate) => candidate.class === 'cavalry' && candidate.cavalryRole === 'heavy')
    .sort((a, b) => (b.strength ?? 0) - (a.strength ?? 0) || eraIndex(b.era) - eraIndex(a.era))[0];
  if (!unit) return;
  const spawned = spawnUnit(state, civ.id, unit.id, q, r, { trainedInCity: true, noResourceMaintenance: true });
  if (!spawned) civ.flags['pendingHippodromeCavalry'] = (civ.flags['pendingHippodromeCavalry'] ?? 0) + 1;
}

/** Preserve each Byzantine Hippodrome free-unit reward until a city can deploy it. */
export function processPendingHippodromeCavalry(state: GameState): void {
  for (const civ of state.civs) {
    if (!civ.alive || civ.civ !== 'byzantium') continue;
    while ((civ.flags['pendingHippodromeCavalry'] ?? 0) > 0) {
      const unit = availableUnitsForCiv(state, civ)
        .filter((candidate) => candidate.class === 'cavalry' && candidate.cavalryRole === 'heavy')
        .sort((a, b) => (b.strength ?? 0) - (a.strength ?? 0) || eraIndex(b.era) - eraIndex(a.era))[0];
      if (!unit) break;
      const cities = state.cities.filter((city) => city.owner === civ.id)
        .sort((a, b) => Number(b.isCapital) - Number(a.isCapital) || a.id - b.id);
      let spawned = false;
      for (const city of cities) {
        if (!spawnUnit(state, civ.id, unit.id, city.q, city.r,
          { trainedInCity: true, noResourceMaintenance: true })) continue;
        spawned = true;
        break;
      }
      if (!spawned) break;
      civ.flags['pendingHippodromeCavalry'] -= 1;
    }
    if (!(civ.flags['pendingHippodromeCavalry'] ?? 0)) delete civ.flags['pendingHippodromeCavalry'];
  }
}

function pendingMvembaApostleKey(cityId: number, religionId: number): string {
  return `pendingMvembaApostle:${cityId}:${religionId}`;
}

/** Retry Mvemba's city-completion Apostle grant without losing its source Religion. */
export function processPendingMvembaApostles(state: GameState): void {
  for (const civ of state.civs) {
    if (!civ.alive || civ.civ !== 'kongo' || civ.leader !== 'Mvemba a Nzinga') continue;
    for (const key of Object.keys(civ.flags).filter((flag) => flag.startsWith('pendingMvembaApostle:'))) {
      const [, cityIdValue, religionIdValue] = key.split(':');
      const sourceCityId = Number(cityIdValue);
      const religionId = Number(religionIdValue);
      if (!Number.isFinite(sourceCityId) || !Number.isFinite(religionId)) {
        delete civ.flags[key];
        continue;
      }
      const sourceCity = state.cities.find((city) => city.id === sourceCityId && city.owner === civ.id);
      const cities = [
        ...(sourceCity ? [sourceCity] : []),
        ...state.cities.filter((city) => city.owner === civ.id && city.id !== sourceCity?.id),
      ];
      while ((civ.flags[key] ?? 0) > 0) {
        let spawned = false;
        for (const city of cities) {
          if (!spawnUnit(state, civ.id, 'apostle', city.q, city.r, { religion: religionId })) continue;
          spawned = true;
          civ.flags[key] -= 1;
          break;
        }
        if (!spawned) break;
      }
      if (!(civ.flags[key] ?? 0)) delete civ.flags[key];
    }
  }
}

function grantLincolnMelee(state: GameState, civ: Civ, q: number, r: number): void {
  if (civ.civ !== 'america' || civ.leaderVariantId !== 'abrahamLincoln') return;
  const sourceTile = getTile(state, q, r);
  const sourceCity = state.cities.find((city) => city.owner === civ.id && city.q === q && city.r === r) ??
    (sourceTile?.cityId === undefined ? undefined : state.cities.find((city) => city.id === sourceTile.cityId && city.owner === civ.id));
  const industrialZone = sourceCity && state.tiles.find((tile) => tile.cityId === sourceCity.id && tile.owner === civ.id &&
    tile.district?.complete && !tile.district.pillaged &&
    (tile.district.type === 'industrialZone' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'industrialZone'));
  if (industrialZone) ({ q, r } = industrialZone);
  const unitDef = availableUnitsForCiv(state, civ)
    .filter((unit) => unit.class === 'melee' && unit.domain === 'land')
    .sort((a, b) => (b.strength ?? 0) - (a.strength ?? 0))[0];
  if (!unitDef) return;
  grantFreeUnitOrQueue(state, civ.id, unitDef.id, q, r,
    { trainedInCity: true, noResourceMaintenance: true, combatStrengthBonus: 5, preferSourceTile: true });
}

export function completeProductionItem(state: GameState, city: City, item: ProductionItem, grantTrainingBonuses = true): void {
  const civ = getCiv(state, city.owner);
  if (!civ) return;
  if (item.kind === 'unit') {
    const def = UNIT_BY_ID[item.id];
    if (!def) return;
    if (def.prereqPopulation !== undefined && city.pop < def.prereqPopulation) return;
    if (def.class === 'spy') {
      civ.spies ??= [];
      if (civ.spies.length >= spyCapacity(civ)) return;
      const spyId = civ.spies.reduce((max, spy) => Math.max(max, spy.id), 0) + 1;
      civ.spies.push(createSpy(state, civ, spyId, city.id));
      progressCityStateQuests(state, civ.id, 'trainUnit', item.id);
      civ.flags[`builtUnit:${item.id}`] = (civ.flags[`builtUnit:${item.id}`] ?? 0) + 1;
      civ.flags.unitsBuilt = (civ.flags.unitsBuilt ?? 0) + 1;
      civ.flags.spiesBuilt = (civ.flags.spiesBuilt ?? 0) + 1;
      state.stats.unitsBuilt++;
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `Spy recruited and established in ${city.name}. (${civ.spies.length}/${spyCapacity(civ)} capacity)`,
        type: 'diplo', q: city.q, r: city.r,
      });
      return;
    }
    const unit = spawnUnit(state, city.owner, item.id, city.q, city.r, {
      trainedInCity: true,
      ...(item.formationSize ? { formationSize: item.formationSize } : {}),
      ...((def.class === 'missionary' || def.id === 'warriorMonk') && city.religion !== null
        ? { religion: city.religion } : {}),
    });
    if (unit) {
      if (item.id === 'archaeologist') unit.archaeologistMuseumCityId = city.id;
      const civilianClasses = new Set(['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'spy', 'rockBand', 'greatPerson']);
      if (grantTrainingBonuses && civ.civ === 'gaul' && !civilianClasses.has(def.class)) {
        civ.cultureOverflow += Math.round(productionCost(state, city, item) * 0.2);
      }
      progressCityStateQuests(state, civ.id, 'trainUnit', item.id);
      const hasBasilikoiPaides = cityBuildings(state, city).includes('basilikoiPaides');
      if (grantTrainingBonuses && hasBasilikoiPaides && !civilianClasses.has(def.class)) {
        const science = productionCost(state, city, item) * 0.25;
        if (science > 0) processResearch(state, civ, science, 0);
      }
      const freeUnitSources: string[] = [];
      if (!item.resourcePaid) spendUnitResource(state, civ, def, city.id, item.formationSize ?? 1);
      const janissaryPopulationCost = def.id === 'janissary' && civ.civ === 'ottomans' && city.originalOwner === city.owner ? 1 : 0;
      const populationCost = (def.populationCost ?? 0) + janissaryPopulationCost;
      if (populationCost) {
        if (def.id !== 'settler' || !hasGovernorPromotion(state, city.id, 'magnus', 'provision')) {
          city.pop = Math.max(1, city.pop - populationCost);
          synchronizeCityReligion(state, city);
        }
      }
      civ.flags[`builtUnit:${item.id}`] = (civ.flags[`builtUnit:${item.id}`] ?? 0) + 1;
      civ.flags['unitsBuilt'] = (civ.flags['unitsBuilt'] ?? 0) + 1;
      let scythianCopyPending = false;
      if (grantTrainingBonuses && civ.civ === 'scythia' && (def.cavalryRole === 'light' || item.id === 'sakaHorseArcher')) {
        const freeCopy = spawnUnit(state, city.owner, item.id, city.q, city.r, {
          trainedInCity: true,
          ...(item.formationSize ? { formationSize: item.formationSize } : {}),
          ...((def.class === 'missionary' || def.id === 'warriorMonk') && city.religion !== null
            ? { religion: city.religion } : {}),
        });
        if (freeCopy) {
          freeUnitSources.push('Scythia');
          civ.flags[`builtUnit:${item.id}`] = (civ.flags[`builtUnit:${item.id}`] ?? 0) + 1;
          civ.flags['unitsBuilt'] = (civ.flags['unitsBuilt'] ?? 0) + 1;
        } else {
          const formationSize = item.formationSize ?? 1;
          const pendingKey = `pendingScythiaCopy:${item.id}:${formationSize}`;
          civ.flags[pendingKey] = (civ.flags[pendingKey] ?? 0) + 1;
          scythianCopyPending = true;
        }
      }
      const ownsVenetianArsenal = def.domain === 'sea' && state.tiles.some((wonderTile) =>
        wonderTile.owner === civ.id && wonderTile.wonder === 'venetianArsenal');
      if (ownsVenetianArsenal) {
        const freeCopy = spawnUnit(state, city.owner, item.id, city.q, city.r, {
          trainedInCity: true,
          ...(item.formationSize ? { formationSize: item.formationSize } : {}),
        });
        if (freeCopy) {
          freeUnitSources.push('the Venetian Arsenal');
          civ.flags[`builtUnit:${item.id}`] = (civ.flags[`builtUnit:${item.id}`] ?? 0) + 1;
          civ.flags['unitsBuilt'] = (civ.flags['unitsBuilt'] ?? 0) + 1;
        }
      }
      if (civ.isHuman) {
        state.notifications.push({
          id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
          text: `${def.name} trained in ${city.name}.${freeUnitSources.length ? ` ${freeUnitSources.join(' and ')} provided extra units.` : ''}${scythianCopyPending ? ' Scythia will deploy its second copy when a tile is available.' : ''}`, type: 'info', q: city.q, r: city.r,
        });
      }
    }
  } else if (item.kind === 'building') {
    const b = BUILDING_BY_ID[item.id];
    if (!b) return;
    if (state.civs.some((cityState) => cityState.isCityState && cityState.civ === 'ayutthaya'
      && hasSuzerainBonus(state, civ.id, cityState.id))) {
      processResearch(state, civ, 0, Math.floor(productionCost(state, city, item) * 0.1));
    }
    addBuilding(state, city, item.id);
    if (civ.civ === 'egypt' && civ.leaderVariantId === 'ramsesII') {
      const culture = productionCost(state, city, item) * 0.15;
      civ.cultureOverflow += culture;
      civ.cultureLifetime += culture;
    }
    if (b.district === 'entertainmentComplex' && state.tiles.some((tile) => tile.cityId === city.id &&
      tile.district?.type === 'hippodrome' && tile.district.complete && !tile.district.pillaged)) {
      grantHippodromeCavalry(state, civ, city);
    }
    if (b.district && (b.district === 'industrialZone' || DISTRICT_BY_ID[b.district]?.replaces === 'industrialZone')) {
      grantLincolnMelee(state, civ, city.q, city.r);
    }
    if (b.governmentBuildingTier) {
      // Completing a Government Plaza building opens a free government/policy
      // configuration change in Rise & Fall / Gathering Storm.
      civ.freePolicyChangeAvailable = true;
      civ.governmentHistory ??= civ.government ? [civ.government] : [];
      const legacyGovernment = [...civ.governmentHistory].reverse().find((id) => governmentTier(id) === b.governmentBuildingTier);
      if (legacyGovernment && legacyGovernment !== 'chiefdom') {
        civ.flags[`governmentLegacy:${legacyGovernment}`] = 1;
        if (civ.isHuman) state.notifications.push({
          id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
          text: `${BUILDING_BY_ID[item.id]?.name ?? item.id} unlocks the ${GOVERNMENT_BY_ID[legacyGovernment]?.name ?? legacyGovernment} Legacy policy.`,
          type: 'culture', q: city.q, r: city.r,
        });
      }
    }
    if (normalAgeDedicationApplies(civ, 'penBrushVoice') &&
        ['amphitheater', 'artMuseum', 'broadcastCenter', 'cathedral', 'filmStudio'].includes(item.id)) {
      addEraScore(state, civ, 1, `Completed a Great Work-slot building for Pen, Brush, and Voice (${b.name})`);
    }
    if (normalAgeDedicationApplies(civ, 'freeInquiry') && (b.yields?.science ?? 0) > 0) {
      addEraScore(state, civ, 1, `Completed a Science-yielding building for Free Inquiry (${b.name})`);
    }
    if (normalAgeDedicationApplies(civ, 'heartbeatSteam') &&
        eraIndex((b.tech && TECH_BY_ID[b.tech]?.era) || (b.civic && CIVIC_BY_ID[b.civic]?.era) || 'ancient') >= eraIndex('industrial')) {
      addEraScore(state, civ, 2, `Completed an Industrial Era or later building for Heartbeat of Steam (${b.name})`);
    }
    if (hasGovernorPromotion(state, city.id, 'moksha', 'citadelOfGod')) {
      const faith = Math.floor(productionCost(state, city, item) * 0.25);
      if (faith > 0) {
        civ.faith += faith;
        if (civ.isHuman) state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
          text: `Citadel of God in ${city.name} grants ${faith} Faith for completing ${b.name}.`, type: 'faith', q: city.q, r: city.r });
      }
    }
    if (item.id === 'barracks' || item.id === 'stable' || item.id === 'ordu' || item.id === 'armory' || item.id === 'militaryAcademy') {
      checkFullyDevelopedEncampmentMoment(state, civ, city);
    }
    if (civ.isHuman) {
      state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `${b.name} completed in ${city.name}.`, type: 'city', q: city.q, r: city.r,
      });
    }
    civ.flags[`builtBuilding:${item.id}`] = (civ.flags[`builtBuilding:${item.id}`] ?? 0) + 1;
    civ.governorTitles += b.governorTitles ?? 0;
    const builtCount = civ.flags[`builtBuilding:${item.id}`] ?? 0;
    triggerBoost(state, civ.id, `building:${item.id}`);
    triggerBoost(state, civ.id, `building:${item.id}:${builtCount}`);
  } else if (item.kind === 'district') {
    const type = item.id as DistrictType;
    const tile = item.q !== undefined && item.r !== undefined ? getTile(state, item.q, item.r) : findDistrictTile(state, city, type);
    if (!tile) return;
    const specialty = isSpecialDistrict(type);
    if (type === 'aerodrome' && normalAgeDedicationApplies(civ, 'skyStars')) {
      addEraScore(state, civ, 1, 'Constructed an Aerodrome for Sky and Stars');
    }
    const isNeighborhoodReplacement = type === 'neighborhood' || DISTRICT_BY_ID[type]?.replaces === 'neighborhood';
    const firstNeighborhoodForCiv = isNeighborhoodReplacement && !civ.flags.firstNeighborhoodMoment &&
      !state.tiles.some((existing) => existing.owner === civ.id && existing.district?.complete &&
        (existing.district.type === 'neighborhood' || DISTRICT_BY_ID[existing.district.type]?.replaces === 'neighborhood'));
    const firstNeighborhoodInWorld = firstNeighborhoodForCiv &&
      !state.civs.some((other) => other.flags.worldFirstNeighborhoodMoment) &&
      !state.tiles.some((existing) => existing.district?.complete &&
        (existing.district.type === 'neighborhood' || DISTRICT_BY_ID[existing.district.type]?.replaces === 'neighborhood'));
    const normalizedDistrictType = DISTRICT_BY_ID[type]?.replaces ?? type;
    const firstDistrictFlag = `babylon:firstDistrict:${normalizedDistrictType}`;
    const firstOfType = !civ.flags[firstDistrictFlag] && !state.tiles.some((owned) =>
      owned.owner === civ.id && owned.district?.complete &&
      (owned.district.constructedByCivId === civ.id || owned.district.constructedByCivId === undefined) &&
      (DISTRICT_BY_ID[owned.district.type]?.replaces ?? owned.district.type) === normalizedDistrictType,
    );
    const adjacentToCityCenter = type === 'diplomaticQuarter' && !!getTile(state, city.q, city.r)
      && tileDistance(tile, getTile(state, city.q, city.r)!) === 1;
    const canalDirs = type === 'canal' ? canalConnectionDirs(state, tile, city) : null;
    tile.district = {
      type, complete: true, constructedByCivId: civ.id, buildings: [],
      ...(type === 'encampment' || DISTRICT_BY_ID[type]?.replaces === 'encampment' || type === 'oppidum'
        ? { hp: 100, outerDefenseHp: city.urbanDefenseHp ?? (city.walls > 0 ? outerDefenseMaxHp(city) : 0), bombardUsed: false } : {}),
      ...(type === 'dam' ? { riverId: damRiverId(tile) } : {}),
      ...(canalDirs ? { canalAxis: canalDirs[0], canalExitDir: canalDirs[1] } : {}),
      baseProductionCost: item.lockedBaseCost ?? (item.lockedCost !== undefined
        ? item.lockedCost / gameSpeedCostMultiplier(state.gameSpeed)
        : DISTRICT_BY_ID[type].cost * districtCostScale(state, city, item, DISTRICT_BY_ID[type])),
    };
    if (type === 'industrialZone' || DISTRICT_BY_ID[type]?.replaces === 'industrialZone') {
      grantLincolnMelee(state, civ, tile.q, tile.r);
    }
    if (civ.civ === 'gaul' && type === 'oppidum' && !hasTech(civ, 'apprenticeship')) {
      if (civ.researching === 'apprenticeship') {
        civ.researching = null;
        civ.researchProgress = 0;
        civ.techProgress.apprenticeship = 0;
        if (civ.researchGoal === 'apprenticeship') civ.researchGoal = null;
      }
      completeTech(state, civ, 'apprenticeship', 0);
    }
    if (type === 'hippodrome') grantHippodromeCavalry(state, civ, city, tile.q, tile.r);
    if (specialty && normalAgeDedicationApplies(civ, 'monumentality')) {
      addEraScore(state, civ, 1, 'Completed a Specialty District for Monumentality');
    }
    if (type === 'aerodrome') triggerForeignContinentAerodromeBoost(state, civ.id, tile);
    if (gameHasExpansion(state, 'gatheringStorm') &&
        (type === 'holySite' || DISTRICT_BY_ID[type]?.replaces === 'holySite') &&
        cityFollowerBeliefReligions(state, city).some((religion) => religion.beliefs.includes('warriorMonks'))) {
      cultureBombAroundDistrict(state, city, tile);
    }
    if (civ.civ === 'poland' && (type === 'encampment' || DISTRICT_BY_ID[type]?.replaces === 'encampment') && tile.owner === civ.id) {
      cultureBombAroundDistrict(state, city, tile);
    }
    if (civ.civ === 'khmer' && (type === 'holySite' || DISTRICT_BY_ID[type]?.replaces === 'holySite')) {
      cultureBombAroundDistrict(state, city, tile);
    }
    if (civ.civ === 'netherlands' && (type === 'harbor' || DISTRICT_BY_ID[type]?.replaces === 'harbor')) {
      cultureBombAroundDistrict(state, city, tile);
    }
    if (type === 'preserve') {
      for (const adjacent of tileNeighbors(state, tile)) {
        if (adjacent.owner !== undefined || adjacent.district || adjacent.wonder ||
            state.cities.some((candidate) => candidate.q === adjacent.q && candidate.r === adjacent.r)) continue;
        claimTile(state, city, adjacent);
      }
    }
    if (civ.civ === 'kongo' && civ.leader === 'Mvemba a Nzinga' && city.religion !== null && city.religion !== undefined &&
        (type === 'mbanza' || type === 'theaterSquare')) {
      if (!spawnUnit(state, civ.id, 'apostle', tile.q, tile.r, { religion: city.religion })) {
        const pendingKey = pendingMvembaApostleKey(city.id, city.religion);
        civ.flags[pendingKey] = (civ.flags[pendingKey] ?? 0) + 1;
      }
    }
    progressCityStateQuests(state, civ.id, 'constructDistrict', DISTRICT_BY_ID[type].replaces ?? type);
    // District placement clears buildable features and tile improvements. It
    // does not award the Builder's harvest yield for the removed feature.
    if ((civ.civ !== 'vietnam' && !(civ.civ === 'kongo' && type === 'mbanza') &&
        ['forest', 'rainforest', 'marsh'].includes(tile.feature ?? '')) ||
      civ.civ === 'egypt' && tile.terrain === 'desert' && tile.feature === 'floodplains') {
      recordFeatureRemovalForClimate(state, tile.feature);
      if (tile.feature === 'forest') tile.woodsOldGrowth = false;
      tile.feature = undefined;
    }
    tile.improvement = undefined;
    tile.improvementPillaged = false;
    if (RESOURCE_BY_ID[tile.resource ?? '']?.kind === 'bonus') tile.resource = undefined;
    if (firstNeighborhoodForCiv) {
      civ.flags.firstNeighborhoodMoment = 1;
      if (firstNeighborhoodInWorld) civ.flags.worldFirstNeighborhoodMoment = 1;
      addEraScore(state, civ, firstNeighborhoodInWorld ? 3 : 2,
        firstNeighborhoodInWorld ? 'Completed the world’s first Neighborhood' : 'Completed your first Neighborhood');
    }
    if (type === 'governmentPlaza') civ.governorTitles += 1;
    if (type === 'royalDockyard' && civ.civ === 'england' && !civ.leaderVariantId) {
      const navalUnit = availableUnitsForCiv(state, civ)
        // Pax Britannica grants the strongest Naval unit England can build,
        // so technology alone is not enough: honor the ordinary city's
        // strategic-resource, district, population and ruleset requirements.
        .filter((unit) => unit.domain === 'sea' && unitBuildBlocker(state, civ, unit, city) === null)
        .sort((a, b) => Math.max(b.strength ?? 0, b.rangedStrength ?? 0) - Math.max(a.strength ?? 0, a.rangedStrength ?? 0))[0];
      if (navalUnit) grantFreeUnitOrQueue(state, civ.id, navalUnit.id, tile.q, tile.r, { trainedInCity: true });
    }
    if (civ.civ === 'babylon') {
      const expansionRules = gameHasExpansion(state, 'riseAndFall');
      // Base Game grants a building for every Specialty District constructed.
      // Rise & Fall/Gathering Storm changed this to the first district of each
      // Specialty type empire-wide. The type flag also survives loss/capture.
      if (specialty && type !== 'governmentPlaza') {
        if (!expansionRules || firstOfType) {
          const freeBuilding = availableBuildingsForCity(state, city)
            .filter((building) => building.district === type)
            .sort((a, b) => a.cost - b.cost)[0];
          if (freeBuilding) addBuilding(state, city, freeBuilding.id);
        }
      } else if (firstOfType) {
        // Ninu Ilu Sirum grants Envoys for the first construction of each
        // non-Specialty district type (including Government Plaza).
        civ.envoys += 1;
      }
      civ.flags[firstDistrictFlag] = 1;
    }
    if ((type === 'holySite' || DISTRICT_BY_ID[type]?.replaces === 'holySite') && civ.religion !== null) {
      const religionKey = String(civ.religion);
      const otherPressure = Object.entries(city.pressure)
        .filter(([id]) => id !== religionKey)
        .reduce((sum, [, pressure]) => sum + Math.max(0, pressure), 0);
      city.pressure[religionKey] = Math.max(city.pressure[religionKey] ?? 0, otherPressure + city.pop * 200);
      city.religion = civ.religion;
    }
    const gainsDistrictEnvoy = type === 'acropolis' || adjacentToCityCenter;
    if (gainsDistrictEnvoy) civ.envoys += 1;
    if (civ.civ !== 'vietnam' || !['forest', 'rainforest', 'marsh'].includes(tile.feature ?? '')) {
      recordFeatureRemovalForClimate(state, tile.feature);
      if (tile.feature === 'forest') tile.woodsOldGrowth = false;
      tile.feature = undefined;
    }
    tile.improvement = undefined;
    civ.flags['districtsAny'] = (civ.flags['districtsAny'] ?? 0) + 1;
    if (!civ.isHuman) {
      const bonusBuilders = DIFFICULTY_BY_ID[state.difficulty]?.aiBuildersAfterFirstDistrict ?? 0;
      let granted = civ.flags['difficultyBuildersGranted'] ?? 0;
      while (granted < bonusBuilders) {
        if (!spawnUnit(state, civ.id, 'builder', city.q, city.r)) break;
        granted++;
      }
      civ.flags['difficultyBuildersGranted'] = granted;
    }
    // Unique replacements satisfy the base district's rules and inspirations.
    const ruleType = DISTRICT_BY_ID[type].replaces ?? type;
    civ.flags[`district:${ruleType}`] = (civ.flags[`district:${ruleType}`] ?? 0) + 1;
    triggerBoost(state, civ.id, `district:${ruleType}`);
    const cnt = civ.flags[`district:${ruleType}`] ?? 0;
    triggerBoost(state, civ.id, `district:${ruleType}:${cnt}`);
    const districtDef = DISTRICT_BY_ID[type];
    if (districtDef.uniqueTo && districtDef.uniqueTo === civ.civ) {
      const momentKey = `historicMomentUniqueDistrict:${type}`;
      if (!civ.flags[momentKey]) {
        civ.flags[momentKey] = 1;
        addEraScore(state, civ, 4, `Completed the unique ${districtDef.name}`);
      }
    }
    if (civ.isHuman) {
      state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `${DISTRICT_BY_ID[type].name} completed in ${city.name}.${gainsDistrictEnvoy ? ' Gained 1 Envoy.' : ''}`, type: 'city', q: tile.q, r: tile.r,
      });
    }
  } else if (item.kind === 'wonder') {
    const w = WONDER_BY_ID[item.id];
    const tile = item.q !== undefined && item.r !== undefined ? getTile(state, item.q, item.r) : findWonderTile(state, city, w!);
    if (!w || !tile) return;
    if ((w.mods?.extraMilitary ?? 0) > 0 || (w.mods?.extraEconomic ?? 0) > 0 ||
        (w.mods?.extraDiplomatic ?? 0) > 0 || (w.mods?.extraWildcard ?? 0) > 0) {
      // Gaining a Government policy slot opens a free configuration change.
      civ.freePolicyChangeAvailable = true;
    }
    tile.wonder = w.id;
    if (civ.civ === 'egypt' && civ.leaderVariantId === 'ramsesII') {
      const culture = productionCost(state, city, item) * 0.30;
      civ.cultureOverflow += culture;
      civ.cultureLifetime += culture;
    }
    if (w.panamaCanal) {
      const builtCanals: { tile: Tile; dirs: [number, number]; directionFromWonder: number }[] = [];
      for (let direction = 0; direction < 6 && builtCanals.length < 2; direction++) {
        const site = getTile(state, tile.q + HEX_DIRS[direction].q, tile.r + HEX_DIRS[direction].r);
        if (!site || site.cityId !== city.id || site.owner !== city.owner || site.district || site.wonder || site.naturalWonder ||
            !districtOrWonderResourceAllowed(state, civ, site)) continue;
        const dirs = canalConnectionDirs(state, site, city, tile);
        if (!dirs) continue;
        const other = dirs.find((dir) => {
          const neighbor = getTile(state, site.q + HEX_DIRS[dir].q, site.r + HEX_DIRS[dir].r);
          return !!neighbor && (isWater(neighbor) || neighbor.q === city.q && neighbor.r === city.r ||
            neighbor.q === tile.q && neighbor.r === tile.r);
        });
        if (other === undefined) continue;
        site.district = {
          type: 'canal', complete: true, buildings: [], canalAxis: dirs[0], canalExitDir: dirs[1],
          baseProductionCost: 81,
        };
        if (civ.civ !== 'vietnam' && ['forest', 'rainforest', 'marsh'].includes(site.feature ?? '')) {
          recordFeatureRemovalForClimate(state, site.feature);
          if (site.feature === 'forest') site.woodsOldGrowth = false;
          site.feature = undefined;
        }
        site.improvement = undefined;
        site.improvementPillaged = false;
        if (RESOURCE_BY_ID[site.resource ?? '']?.kind === 'bonus') site.resource = undefined;
        builtCanals.push({ tile: site, dirs, directionFromWonder: (direction + 3) % 6 });
      }
      if (builtCanals.length) {
        tile.canalAxis = builtCanals[0].directionFromWonder;
        const second = builtCanals.find((canal) => canal.directionFromWonder !== tile.canalAxis);
        tile.canalExitDir = second?.directionFromWonder ?? ((tile.canalAxis + 3) % 6);
      }
    }
    if (w.populationAllCurrentCities) {
      for (const ownedCity of state.cities) {
        if (ownedCity.owner === civ.id) ownedCity.pop += w.populationAllCurrentCities;
      }
    }
    if (w.id === 'goldenGateBridge') {
      for (const endpoint of goldenGateBridgeLandEnds(state, tile) ?? []) {
        if (!endpoint.road) {
          endpoint.road = true;
          endpoint.roadTier = 'modern';
          endpoint.roadOwner = civ.id;
          endpoint.roadPillaged = false;
        }
      }
    }
    if (w.feature !== tile.feature && (!tile.feature || !w.features?.includes(tile.feature)) && ['forest', 'rainforest', 'marsh'].includes(tile.feature ?? '') ||
      civ.civ === 'egypt' && tile.terrain === 'desert' && tile.feature === 'floodplains') {
      recordFeatureRemovalForClimate(state, tile.feature);
      if (tile.feature === 'forest') tile.woodsOldGrowth = false;
      tile.feature = undefined;
    }
    tile.improvement = undefined;
    tile.improvementPillaged = false;
    if (RESOURCE_BY_ID[tile.resource ?? '']?.kind === 'bonus') tile.resource = undefined;
    // Wonder completion immediately claims two additional frontier tiles.
    for (let i = 0; i < 2; i++) {
      const claimed = claimNextBorderTile(state, city);
      if (!claimed) break;
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `${city.name}'s borders expand after completing ${w.name}.`, type: 'city', q: claimed.q, r: claimed.r,
      });
    }
    if (w.treasuryPct) civ.gold += Math.floor(civ.gold * w.treasuryPct / 100);
    if (w.religiousSpreadCharges) {
      for (const unit of state.units) {
        if (unit.owner === civ.id && (unit.type === 'missionary' || unit.type === 'apostle')) {
          unit.charges = (unit.charges ?? 0) + w.religiousSpreadCharges;
        }
      }
    }
    if (w.diplomaticVictoryPoints) {
      civ.diplomaticVictoryPoints = (civ.diplomaticVictoryPoints ?? 0) + w.diplomaticVictoryPoints;
    }
    if (w.governorTitles) civ.governorTitles += w.governorTitles;
    if (w.freeCheapestCityCenterBuildingOffOriginalCapitalContinent) {
      const originalCapital = state.cities.find((candidate) => candidate.originalCapital && candidate.originalOwner === civ.id)
        ?? state.cities.find((candidate) => candidate.owner === civ.id && candidate.isCapital);
      const homeContinent = originalCapital ? getTile(state, originalCapital.q, originalCapital.r)?.continent : undefined;
      if (homeContinent !== undefined) {
        for (const otherCity of state.cities.filter((candidate) => candidate.owner === civ.id)) {
          const center = getTile(state, otherCity.q, otherCity.r);
          if (!center || center.continent === homeContinent) continue;
          const building = availableBuildingsForCity(state, otherCity)
            .filter((candidate) => candidate.district === 'cityCenter')
            .sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id))[0];
          if (building) addBuilding(state, otherCity, building.id);
        }
      }
    }
    const wonderEnvoys = state.tiles
      .filter((ownedTile) => ownedTile.cityId === city.id && ownedTile.owner === civ.id && ownedTile.wonder)
      .reduce((sum, ownedTile) => sum + (WONDER_BY_ID[ownedTile.wonder!]?.envoysPerWonderBuiltInCity ?? 0), 0);
    if (wonderEnvoys > 0) civ.envoys += wonderEnvoys;
    if (w.id === 'kilwaKisiwani') civ.envoys += 3;
    if (w.id === 'terracottaArmy') {
      for (const unit of state.units) {
        const unitDef = UNIT_BY_ID[unit.type];
        if (unit.owner === civ.id && unitDef?.domain === 'land' &&
          ['melee', 'ranged', 'antiCavalry', 'cavalry', 'siege', 'scout'].includes(unitDef.class)) {
          unit.freePromotions = (unit.freePromotions ?? 0) + 1;
        }
      }
    }
    if (w.civicBoostEra) grantEraCivicBoost(state, civ, w.civicBoostEra, w.name);
    if (w.freeTechCount) grantRandomFreeTechs(state, civ, w.freeTechCount, w.name);
    if (w.freeCivicCount) grantRandomFreeCivics(state, civ, w.freeCivicCount, w.name);
    if (w.id === 'greatLibrary') grantEraTechBoosts(state, civ, ['ancient', 'classical']);
    // The Pyramids' charge applies to Builders already in the field as well
    // as future Builders (whose spawn uses the Wonder modifier).
    if (w.id === 'pyramids') {
      for (const unit of state.units) {
        if (unit.owner === civ.id && UNIT_BY_ID[unit.type]?.class === 'builder') {
          unit.charges = (unit.charges ?? 0) + 1;
        }
      }
    }
    triggerBoost(state, civ.id, 'wonderCompleted');
    grantChinaWonderBoosts(state, civ, w.era);
    const eraOrder = ['ancient', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'atomic', 'information', 'future'];
    if (eraOrder.indexOf(w.era) >= eraOrder.indexOf('classical')) triggerBoost(state, civ.id, 'wonderEra:classical');
    if (eraOrder.indexOf(w.era) >= eraOrder.indexOf('industrial')) triggerBoost(state, civ.id, 'wonderEra:industrial');
    refundLostWonderOrders(state, w.id, city.id);
    recordFeatureRemovalForClimate(state, tile.feature);
    if (tile.feature === 'forest') tile.woodsOldGrowth = false;
    tile.feature = undefined;
    tile.improvement = undefined;
    if (w.freeBuilding) addBuilding(state, city, w.freeBuilding);
    if (w.freeUnits) {
      for (const fu of w.freeUnits) for (let i = 0; i < fu.count; i++) spawnUnit(state, civ.id, fu.unit, city.q, city.r);
    }
    const recruitedProphets = state.civs.reduce((sum, owner) =>
      sum + owner.greatPeopleRecruited.filter((entry) => entry.startsWith('prophet:')).length, 0);
    if (w.id === 'stonehenge' && !(civ.civ === 'kongo' && civ.leader === 'Mvemba a Nzinga') && !civ.religion && !civ.greatPeopleRecruited.some((entry) => entry.startsWith('prophet:')) && state.religions.length < religionCapacity(state) &&
        recruitedProphets < religionCapacity(state)) {
      const prophet = currentGreatPersonOffer(state, 'prophet');
      if (prophet) {
        // Reserve the Prophet even when all legal unit tiles are occupied;
        // endTurn retries placement after units move or cities are liberated.
        civ.greatPeopleRecruited.push(`prophet:${prophet.id}`);
        grantSwedenGreatPersonFavor(state, civ);
        grantArabiaLastProphetIfEligible(state);
        addEraScore(state, civ, 1, `${prophet.name} joins your civilization`);
        if (normalAgeDedicationApplies(civ, 'skyStars')) {
          addEraScore(state, civ, 1, `Earned a Great Person for Sky and Stars (${prophet.name})`);
        }
        const spawn = findUnitSpawnTile(state, civ.id, 'greatProphet', city.q, city.r);
        const unit = spawn ? spawnUnit(state, civ.id, 'greatProphet', spawn.q, spawn.r, { greatPersonId: prophet.id }) : null;
        if (unit) {
          if (civ.isHuman) state.notifications.push({
            id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
            text: `Stonehenge grants you ${prophet.name}, a Great Prophet. Activate it on a Holy Site or Stonehenge to found a Religion.`,
            type: 'faith', q: spawn!.q, r: spawn!.r,
          });
        } else {
          civ.flags['stonehengeProphetPending'] = 1;
        }
      }
    }
    state.stats.wondersBuilt++;
    const wonderMomentScore = eraIndex(w.era) >= eraIndex(state.worldEra) ? 4 : 3;
    addEraScore(state, civ, wonderMomentScore,
      wonderMomentScore === 4 ? `Built the current-era ${w.name}` : `Built an old-era Wonder: ${w.name}`);
    if (civ.isHuman) {
      state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `Wonder completed: ${w.name} in ${city.name}!`, type: 'wonder', q: tile.q, r: tile.r,
      });
    }
  } else if (item.kind === 'project') {
    applyProject(state, civ, city, item.id, Math.min(item.progress, productionCost(state, city, item)));
  }
  scanBoosts(state, city.owner);
}

function addBuilding(state: GameState, city: City, buildingId: string): void {
  const b = BUILDING_BY_ID[buildingId];
  if (!b) return;
  if (['barracks', 'armory', 'militaryAcademy'].includes(buildingId)) {
    const owner = getCiv(state, city.owner);
    if (owner) owner.flags[`nihangBuilding:${buildingId}`] = 1;
  }
  city.buildingBuiltEra ??= {};
  city.buildingBuiltEra[buildingId] = state.worldEra;
  if (b.district && b.district !== 'cityCenter') {
    const tile = state.tiles.find((t) => t.cityId === city.id && t.district?.complete &&
      (t.district.type === b.district || DISTRICT_BY_ID[t.district.type]?.replaces === b.district));
    if (tile?.district) {
      if (!tile.district.buildings.includes(buildingId)) tile.district.buildings.push(buildingId);
      return;
    }
  }
  if (city.buildings.includes(buildingId)) return;
  city.buildings.push(buildingId);
  if (buildingId === 'floodBarrier') restoreFloodedCityTiles(state, city.id);
  if (b.walls) {
    city.walls += 1;
    city.wallMaxHp = (city.wallMaxHp ?? (city.walls - 1) * 100) + b.walls;
    city.wallHp += b.walls;
    for (const tile of cityDefensiveDistrictTiles(state, city)) {
      tile.district!.outerDefenseHp = outerDefenseMaxHp(city);
      tile.district!.wallLastDamagedTurn = undefined;
    }
  }
}

/** Retry Scythia's production-granted duplicate when a later turn frees space. */
export function processPendingScythianUnitCopies(state: GameState): void {
  for (const civ of state.civs) {
    if (!civ.alive || civ.civ !== 'scythia') continue;
    for (const [key, amount] of Object.entries(civ.flags)) {
      const match = /^pendingScythiaCopy:([^:]+):(1|2|3)$/.exec(key);
      if (!match || !Number.isFinite(amount) || amount < 1) continue;
      const [, unitId, formationSizeText] = match;
      const unitDef = UNIT_BY_ID[unitId];
      if (!unitDef) {
        delete civ.flags[key];
        continue;
      }
      const formationSize = Number(formationSizeText) as 1 | 2 | 3;
      let remaining = Math.floor(amount);
      while (remaining > 0) {
        let delivered = false;
        for (const city of state.cities.filter((entry) => entry.owner === civ.id)) {
          const unit = spawnUnit(state, civ.id, unitDef.id, city.q, city.r, {
            trainedInCity: true,
            ...(formationSize > 1 ? { formationSize: formationSize as 2 | 3 } : {}),
          });
          if (!unit) continue;
          civ.flags[`builtUnit:${unitDef.id}`] = (civ.flags[`builtUnit:${unitDef.id}`] ?? 0) + 1;
          civ.flags.unitsBuilt = (civ.flags.unitsBuilt ?? 0) + 1;
          if (civ.isHuman) state.notifications.push({
            id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
            text: `Scythia's delayed ${unitDef.name} copy has been deployed from ${city.name}.`,
            type: 'info', q: unit.q, r: unit.r,
          });
          remaining--;
          delivered = true;
          break;
        }
        if (!delivered) break;
      }
      if (remaining > 0) civ.flags[key] = remaining;
      else delete civ.flags[key];
    }
  }
}

export function processCityProduction(state: GameState, city: City): CityStats | undefined {
  const stats = cityStats(state, city);
  // These values stay valid until growth, border expansion, or completed
  // construction changes the city's worked tiles or yield sources. The turn
  // processor can reuse them for Great Person points when nothing changed.
  let statsReusable = true;
  city.lastYields = stats.yields;
  city.foodSurplus = stats.foodSurplus;
  city.turnsToGrow = stats.turnsToGrow;

  // Civ VI cities continue to process Food while producing a Settler. Its
  // population cost is paid when the Settler completes; it does not suppress
  // ordinary growth or waive starvation during production.
  city.food += stats.foodSurplus;
  if (city.food >= stats.growthNeeded) {
    // The Civ VI growth bucket is emptied when the city gains a Citizen.
    city.food = 0;
    city.pop += 1;
    statsReusable = false;
    addPopulationReligiousPressure(city);
    const owner = getCiv(state, city.owner);
    if (owner?.isHuman) {
      state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: owner.id,
        text: `${city.name} grows to ${city.pop} population.`, type: 'city', q: city.q, r: city.r,
      });
    }
    if (city.pop >= 6) triggerBoost(state, city.owner, 'cityPop:6');
  } else if (city.food < 0) {
    city.food = 0;
    if (city.pop > 1) {
      city.pop -= 1;
      statsReusable = false;
      synchronizeCityReligion(state, city);
      const owner = getCiv(state, city.owner);
      if (owner?.isHuman) {
        state.notifications.push({
          id: state.nextNotificationId++, turn: state.turn, civ: owner.id,
          text: `${city.name} is starving! Population falls to ${city.pop}.`, type: 'bad', q: city.q, r: city.r,
        });
      }
    }
  }

  // Culture and border growth.
  const civ = getCiv(state, city.owner);
  if (civ && !civ.isCityState) {
    const mods = civMods(state, civ);
    const reynaBorderGrowth = hasGovernorPromotion(state, city.id, 'reyna', 'landAcquisition') ? 20 : 0;
    city.cultureStored += stats.yields.culture * (1 + ((mods.borderGrowthPct ?? 0) + reynaBorderGrowth) / 100);
    if (expandBorders(state, city)) statsReusable = false;
  }

  // Production.
  if (city.production.length > 0) {
    // A queued old unit may only become the active order after its replacement
    // was unlocked, so repeat the transition when city production is processed.
    if (civ) upgradeObsoleteUnitProduction(state, civ);
    let guard = 0;
    const carriedOverflow = city.productionOverflow ?? 0;
    let completedOrderThisTurn = false;
    let availableProduction = productionPerTurn(state, city, city.production[0],
      statsReusable ? stats.yields.production : undefined) + carriedOverflow;
    city.productionOverflow = 0;
    while (city.production.length > 0 && guard++ < 10) {
      const item = city.production[0];
      // A blocked first order does not bank this turn's Production. If a
      // prior order completed this turn, its remaining overflow is legitimate.
      if (productionBlockerReason(state, city, item)) {
        city.productionOverflow = completedOrderThisTurn ? availableProduction : carriedOverflow;
        availableProduction = 0;
        break;
      }
      // Gathering Storm charges a strategic resource when unit production
      // starts, not when the unit finishes. A queued order pays on the turn it
      // becomes active, including a same-turn overflow transition.
      if (!startProductionResource(state, city, item)) {
        city.productionOverflow = completedOrderThisTurn ? availableProduction : carriedOverflow;
        availableProduction = 0;
        break;
      }
      const cost = productionCost(state, city, item);
      const unitDef = item.kind === 'unit' ? UNIT_BY_ID[item.id] : undefined;
      const needsMapSpawn = item.kind === 'unit' && unitDef?.class !== 'spy';
      // Hold a completed unit in the queue until it has a legal deployment
      // tile. Do not keep adding Production while it is waiting for space.
      if (needsMapSpawn && item.progress >= cost &&
          !findUnitSpawnTile(state, city.owner, item.id, city.q, city.r)) {
        item.progress = cost;
        city.productionOverflow = carriedOverflow;
        availableProduction = 0;
        break;
      }
      item.progress += availableProduction;
      if (item.progress < cost) {
        availableProduction = 0;
        break;
      }
      if (needsMapSpawn && !findUnitSpawnTile(state, city.owner, item.id, city.q, city.r)) {
        const blockedOverflow = Math.max(0, item.progress - cost);
        item.progress = cost;
        city.productionOverflow = blockedOverflow;
        availableProduction = 0;
        break;
      }
      availableProduction = item.progress - cost;
      city.production.shift();
      completeProductionItem(state, city, item);
      statsReusable = false;
      completedOrderThisTurn = true;
      if (availableProduction <= 0) break;
    }
    // Keep a chop's remainder when it finishes the last queued order.
    if (city.production.length === 0 && availableProduction > 0) city.productionOverflow = availableProduction;
  }

  if (gameHasExpansion(state, 'gatheringStorm')) {
    const activeOrder = city.production[0];
    city.harvestProductionOrderMultiplier = activeOrder && !productionBlockerReason(state, city, activeOrder)
      ? productionOrderMultiplier(state, city, activeOrder)
      : 1;
  }

  // City HP regeneration.
  if (city.hp < 200 && !cityIsBesieged(state, city)) city.hp = Math.min(200, city.hp + 20);
  for (const tile of state.tiles) {
    const district = tile.district;
    if (tile.cityId !== city.id || !district?.complete || district.pillaged ||
        !(district.type === 'encampment' || DISTRICT_BY_ID[district.type]?.replaces === 'encampment' || district.type === 'oppidum')) continue;
    district.hp ??= 100;
    if (district.hp < 100 && !defensibleTileIsBesieged(state, city.owner, tile.q, tile.r)) {
      district.hp = Math.min(100, district.hp + 20);
    }
  }
  return statsReusable ? stats : undefined;
}

export function processCityYieldExtras(state: GameState, city: City, reusableStats?: CityStats): void {
  const civ = getCiv(state, city.owner);
  if (!civ) return;
  const stats = reusableStats ?? cityStats(state, city);
  for (const cls of Object.keys(stats.greatPeople) as (keyof typeof stats.greatPeople)[]) {
    addGreatPersonPoints(state, civ, cls, stats.greatPeople[cls], true);
  }
  if (city.isCapital && goldenAgeDedicationApplies(civ, 'exodusEvangelists')) {
    addGreatPersonPoints(state, civ, 'prophet', 4);
  }
}

const PURCHASE_COST_DIVISOR = 5;

/** Civ VI floors city purchase prices to the global purchase divisor. */
function roundPurchaseCost(cost: number): number {
  return Math.max(1, Math.floor(cost / PURCHASE_COST_DIVISOR) * PURCHASE_COST_DIVISOR);
}

export function purchaseCostGold(state: GameState, city: City, item: ProductionItem): number {
  const civ = getCiv(state, city.owner);
  const mods = civ ? civMods(state, civ) : {};
  let discount = mods.goldPurchaseDiscount ?? 0;
  if (civ?.civ === 'mali' && state.tiles.some((tile) => tile.cityId === city.id &&
      tile.district?.type === 'suguba' && tile.district.complete && !tile.district.pillaged)) discount += 20;
  if (item.kind === 'unit') {
    const def = UNIT_BY_ID[item.id];
    if (civ && goldenAgeDedicationApplies(civ, 'monumentality') &&
        (def?.class === 'settler' || def?.class === 'builder')) discount += 30;
    const combatOrSupport = def && (def.class === 'support' || (
      def.domain === 'land' && ['melee', 'ranged', 'antiCavalry', 'cavalry', 'siege', 'scout'].includes(def.class)
    ));
    if (combatOrSupport && hasCityStateSuzerain(state, city.owner, 'ngazargamu')) {
      const encampmentBuildings = state.tiles
        .filter((tile) => tile.cityId === city.id && tile.district?.complete &&
          (tile.district.type === 'encampment' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'encampment'))
        .flatMap((tile) => (tile.district?.buildings ?? []).filter((buildingId) =>
          !tile.district?.pillagedBuildings?.includes(buildingId)));
      discount += encampmentBuildings.length * 20;
    }
  }
  return roundPurchaseCost(productionCost(state, city, item) * 4 * (1 - Math.min(100, discount) / 100));
}

export function purchaseCostFaith(state: GameState, city: City, item: ProductionItem): number {
  const ownerCiv = getCiv(state, city.owner);
  const localPurchaseDiscount = ownerCiv?.civ === 'mali' && state.tiles.some((tile) => tile.cityId === city.id &&
    tile.district?.type === 'suguba' && tile.district.complete && !tile.district.pillaged) ? 20 : 0;
  if (item.kind === 'unit') {
    const unit = UNIT_BY_ID[item.id];
    const owner = getCiv(state, city.owner);
    if (unit?.domain === 'sea' && owner?.civ === 'indonesia') {
      const mods = civMods(state, owner);
      return roundPurchaseCost(productionCost(state, city, item) * 2 *
        (1 - Math.min(100, mods.faithPurchaseDiscount ?? 0) / 100));
    }
    if (unit?.id === 'archaeologist' && owner?.civ === 'ethiopia') {
      const mods = owner ? civMods(state, owner) : {};
      return roundPurchaseCost(2 * productionCost(state, city, item) *
        (1 - Math.min(100, (mods.faithPurchaseDiscount ?? 0) + localPurchaseDiscount) / 100));
    }
    if (unit?.class === 'spy' && owner?.civ === 'china' && owner.leaderVariantId === 'wuZetian') {
      const mods = civMods(state, owner);
      return roundPurchaseCost(2 * productionCost(state, city, item) *
        (1 - Math.min(100, (mods.faithPurchaseDiscount ?? 0) + localPurchaseDiscount) / 100));
    }
    if (unit?.faithCost) {
      const civ = getCiv(state, city.owner);
      const mods = civ ? civMods(state, civ) : {};
      const purchasedCount = civ?.flags[`faithPurchases:${unit.id}`] ?? 0;
      const progression = unit.faithCostProgressionPct && civ
        ? Math.floor(Math.min(1, techTreeProgress(state, civ)) * 100) / 100
        : 0;
      const baseAndEscalation = unit.faithCostProgressionPct
        ? unit.faithCost * (1 + (unit.faithCostProgressionPct / 100 - 1) * progression)
        : unit.faithCost + purchasedCount * (unit.faithPurchaseIncrement ?? 5);
      const flowerPowerMultiplier = hasActivePolicy(civ, 'flowerPower') && unit.domain === 'land' && unit.id !== 'rockBand' ? 2 : 1;
      const holyOrderDiscount = civ && city.religion !== null && city.religion !== undefined &&
        founderBeliefReligions(state, civ).some((religion) => religion.id === city.religion && religion.beliefs.includes('holyOrder')) &&
        ['missionary', 'apostle'].includes(unit.id) ? 30 : 0;
      const guruWonderDiscount = unit.id === 'guru' ? state.tiles
        .filter((tile) => tile.owner === city.owner && tile.wonder)
        .reduce((sum, tile) => sum + (WONDER_BY_ID[tile.wonder!]?.guruFaithPurchaseDiscountPct ?? 0), 0) : 0;
      // Faith-purchase discounts combine additively in Gathering Storm. For
      // example, Holy Order (-30%) and Theocracy (-15%) give -45%, not -40.5%.
      const totalDiscount = Math.min(100, holyOrderDiscount + guruWonderDiscount + (mods.faithPurchaseDiscount ?? 0) + localPurchaseDiscount);
      const nobelRockBandDiscount = unit.id === 'rockBand' ? Math.min(100, civ?.flags.nobelLiteratureRockBandDiscountPct ?? 0) : 0;
      return roundPurchaseCost(baseAndEscalation * flowerPowerMultiplier * gameSpeedCostMultiplier(state.gameSpeed) *
        (1 - totalDiscount / 100) * (1 - nobelRockBandDiscount / 100));
    }
    if (unit && landMilitaryFaithPurchaseAvailable(state, city, unit)) {
      const civ = getCiv(state, city.owner);
      const mods = civ ? civMods(state, civ) : {};
      return roundPurchaseCost(2 * productionCost(state, city, item) * (1 - Math.min(100, (mods.faithPurchaseDiscount ?? 0) + localPurchaseDiscount) / 100));
    }
    if (unit && civCanUseMonumentality(state, city.owner) && isMonumentalityFaithCivilian(unit)) {
      const civ = getCiv(state, city.owner);
      const mods = civ ? civMods(state, civ) : {};
      const monumentalityDiscount = unit.class === 'settler' || unit.class === 'builder' ? 30 : 0;
      const discount = Math.min(100, monumentalityDiscount + (mods.faithPurchaseDiscount ?? 0) + localPurchaseDiscount);
      return roundPurchaseCost(2 * productionCost(state, city, item) * (1 - discount / 100));
    }
  }
  if (item.kind === 'building' && ownerCiv?.civ === 'mali' && BUILDING_BY_ID[item.id]?.district === 'commercialHub') {
    const mods = civMods(state, ownerCiv);
    const totalDiscount = Math.min(100, (mods.faithPurchaseDiscount ?? 0) + localPurchaseDiscount);
    return roundPurchaseCost(productionCost(state, city, item) * 4 * (1 - totalDiscount / 100));
  }
  if (item.kind === 'building') {
    const building = BUILDING_BY_ID[item.id];
    const vallettaSuzerain = hasCityStateSuzerain(state, city.owner, 'valletta');
    const wallPurchase = ['walls', 'medievalWalls', 'renaissanceWalls', 'tsikhe'].includes(item.id);
    if (vallettaSuzerain && building && (building.district === 'cityCenter' || building.district === 'encampment')) {
      const civ = getCiv(state, city.owner);
      const mods = civ ? civMods(state, civ) : {};
      // Faith normally costs 2× Production; Valletta makes these wall tiers 50% cheaper.
      const faithMultiplier = wallPurchase ? 1 : 2;
      return roundPurchaseCost(productionCost(state, city, item) * faithMultiplier *
        (1 - Math.min(100, (mods.faithPurchaseDiscount ?? 0) + localPurchaseDiscount) / 100));
    }
    const belief = building?.worshipBelief ? BELIEF_BY_ID[building.worshipBelief] : undefined;
    if (building?.faithOnlyPurchase && belief?.faithCost) {
      const civ = getCiv(state, city.owner);
      const mods = civ ? civMods(state, civ) : {};
      const religion = city.religion === null ? undefined : state.religions.find((entry) => entry.id === city.religion);
      const religionFounder = religion ? state.civs.find((entry) => entry.id === religion.founder) : undefined;
      const arabiaWorshipDiscount = religionFounder?.civ === 'arabia' && religionFounder.leaderVariantId !== 'saladinSultan' ? 90 : 0;
      return roundPurchaseCost(belief.faithCost * gameSpeedCostMultiplier(state.gameSpeed) *
        (1 - Math.min(100, (mods.faithPurchaseDiscount ?? 0) + arabiaWorshipDiscount + localPurchaseDiscount) / 100));
    }
    if (building && faithBuildingPurchaseAvailable(state, city, building.id)) {
      const civ = getCiv(state, city.owner);
      const mods = civ ? civMods(state, civ) : {};
      return roundPurchaseCost(2 * productionCost(state, city, item) *
        (1 - Math.min(100, (mods.faithPurchaseDiscount ?? 0) + localPurchaseDiscount) / 100));
    }
  }
  if (item.kind === 'district') {
    const civ = getCiv(state, city.owner);
    const mods = civ ? civMods(state, civ) : {};
    return roundPurchaseCost(2 * productionCost(state, city, item) * (1 - Math.min(100, (mods.faithPurchaseDiscount ?? 0) + localPurchaseDiscount) / 100));
  }
  const civ = getCiv(state, city.owner);
  const mods = civ ? civMods(state, civ) : {};
  return roundPurchaseCost(productionCost(state, city, item) * (1 - Math.min(100, (mods.faithPurchaseDiscount ?? 0) + localPurchaseDiscount) / 100));
}

export function faithDistrictPurchaseAvailable(state: GameState, city: City): boolean {
  return hasGovernorPromotion(state, city.id, 'moksha', 'divineArchitect');
}

export function goldDistrictPurchaseAvailable(state: GameState, city: City): boolean {
  return hasGovernorPromotion(state, city.id, 'reyna', 'contractor');
}

export function buyDistrictWithGold(state: GameState, city: City, type: DistrictType, q?: number, r?: number): { ok: boolean; reason?: string } {
  const civ = getCiv(state, city.owner);
  if (!civ) return { ok: false, reason: 'No owner.' };
  if (!goldDistrictPurchaseAvailable(state, city)) return { ok: false, reason: 'Requires an established Reyna with Contractor in this city.' };
  const queued = city.production.find((order) => order.kind === 'district' && order.id === type);
  const item: ProductionItem = queued ?? { kind: 'district', id: type, progress: 0, q, r };
  if (!queued && (q === undefined || r === undefined)) return { ok: false, reason: 'Choose a legal tile for this District.' };
  const blocker = productionBlockerReason(state, city, item);
  if (blocker) return { ok: false, reason: blocker };
  const cost = purchaseCostGold(state, city, item);
  if (civ.gold < cost) return { ok: false, reason: 'Not enough Gold.' };
  completeProductionItem(state, city, item);
  if (queued) city.production.splice(city.production.indexOf(queued), 1);
  civ.gold -= cost;
  return { ok: true };
}

export function buyDistrictWithFaith(state: GameState, city: City, type: DistrictType, q?: number, r?: number): { ok: boolean; reason?: string } {
  const civ = getCiv(state, city.owner);
  if (!civ) return { ok: false, reason: 'No owner.' };
  if (!faithDistrictPurchaseAvailable(state, city)) return { ok: false, reason: 'Requires an established Moksha with Divine Architect in this city.' };
  const queued = city.production.find((order) => order.kind === 'district' && order.id === type);
  const item: ProductionItem = queued ?? { kind: 'district', id: type, progress: 0, q, r };
  if (!queued && (q === undefined || r === undefined)) return { ok: false, reason: 'Choose a legal tile for this District.' };
  const blocker = productionBlockerReason(state, city, item);
  if (blocker) return { ok: false, reason: blocker };
  const cost = purchaseCostFaith(state, city, item);
  if (civ.faith < cost) return { ok: false, reason: 'Not enough Faith.' };
  completeProductionItem(state, city, item);
  if (queued) city.production.splice(city.production.indexOf(queued), 1);
  civ.faith -= cost;
  return { ok: true };
}

export function faithBuildingPurchaseAvailable(state: GameState, city: City, buildingId: string): boolean {
  const building = BUILDING_BY_ID[buildingId];
  if (!building || !availableBuildingsForCity(state, city).some((entry) => entry.id === buildingId)) return false;
  if (building.faithOnlyPurchase) return true;
  if (getCiv(state, city.owner)?.civ === 'ethiopia' && buildingId === 'archaeologicalMuseum') return true;
  if (getCiv(state, city.owner)?.civ === 'mali' && building.district === 'commercialHub') return true;
  if (hasCityStateSuzerain(state, city.owner, 'valletta') &&
    (building.district === 'cityCenter' || building.district === 'encampment')) return true;
  return cityFollowerBeliefReligions(state, city).some((religion) => religion.beliefs.includes('jesuitEducation'))
    && (building.district === 'campus' || building.district === 'theaterSquare');
}

function landMilitaryFaithPurchaseAvailable(state: GameState, city: City, unit: UnitDef): boolean {
  const landMilitaryClasses = ['melee', 'ranged', 'antiCavalry', 'cavalry', 'siege', 'scout', 'support'];
  if (unit.domain !== 'land' || !landMilitaryClasses.includes(unit.class) || unit.faithCost) return false;
  const civ = getCiv(state, city.owner);
  const cityHasHolySite = state.tiles.some((tile) => tile.cityId === city.id && tile.owner === city.owner &&
    tile.district?.complete &&
    (tile.district.type === 'holySite' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'holySite'));
  // Standard Rules Theocracy permits Faith purchases only from cities with a
  // Holy Site. Rise & Fall moved that permission to the empire-wide Grand
  // Master's Chapel building.
  if (!gameHasExpansion(state, 'riseAndFall')) {
    return hasActiveGovernment(civ, 'theocracy') && cityHasHolySite;
  }
  return state.cities.some((candidate) => candidate.owner === city.owner &&
    cityBuildings(state, candidate).some((buildingId) =>
      BUILDING_BY_ID[buildingId]?.faithPurchaseLandMilitary && !cityBuildingIsPillaged(candidate, buildingId)));
}

/** Whether this unit may be bought with Faith in this city, including shared validation. */
export function faithUnitPurchaseAvailable(state: GameState, city: City, unitId: string): boolean {
  const unit = UNIT_BY_ID[unitId];
  const civ = getCiv(state, city.owner);
  if (!civ || !unit || !rulesetIncludes(state, unit.requiresRuleset)) return false;
  // This answers whether Faith is a purchase currency for the row. Legality
  // (technology, civic and resource requirements) is reported separately so
  // the UI keeps the Faith control visible but disabled when blocked.
  return !!unit.faithCost || civ.civ === 'china' && civ.leaderVariantId === 'wuZetian' && unit.class === 'spy' ||
    civ.civ === 'ethiopia' && unitId === 'archaeologist' ||
    civ.civ === 'indonesia' && unit.domain === 'sea' && unit.class !== 'greatPerson' || landMilitaryFaithPurchaseAvailable(state, city, unit) ||
    goldenAgeDedicationApplies(civ, 'monumentality') && isMonumentalityFaithCivilian(unit);
}

function civCanUseMonumentality(state: GameState, civId: number): boolean {
  const civ = getCiv(state, civId);
  return !!civ && goldenAgeDedicationApplies(civ, 'monumentality');
}

function isMonumentalityFaithCivilian(unit: UnitDef): boolean {
  // Monumentality applies to civilian unit classes. Military Engineers are
  // support units, so they do not qualify for this dedication.
  return ['settler', 'builder', 'trader'].includes(unit.class);
}

function hasCityStateSuzerain(state: GameState, civId: number, cityStateName: string): boolean {
  return state.civs.some((cityState) => cityState.isCityState && cityState.civ === cityStateName &&
    hasSuzerainBonus(state, civId, cityState.id));
}

export function buyWithGold(state: GameState, city: City, kind: 'unit' | 'building', id: string, formationSize?: 2 | 3): { ok: boolean; reason?: string } {
  const civ = getCiv(state, city.owner);
  if (!civ) return { ok: false, reason: 'No owner.' };
  const item: ProductionItem = { kind, id, progress: 0, ...(formationSize ? { formationSize } : {}) };
  if (kind === 'unit') {
    const def = UNIT_BY_ID[id];
    if (!def) return { ok: false, reason: 'Unknown unit.' };
    if (def.class === 'spy') return { ok: false, reason: 'Spies can only be trained with Production.' };
    if (def.faithCost) return { ok: false, reason: 'This unit can only be purchased with Faith.' };
    if (formationSize) {
      const formationBlocker = formationProductionBlocker(state, city, def, formationSize);
      if (formationBlocker) return { ok: false, reason: formationBlocker };
    }
    const blocker = unitBuildBlocker(state, civ, def, city, false, formationSize ?? 1);
    if (blocker) return { ok: false, reason: blocker };
    if (id === 'trader') {
      const committed = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'trader').length + queuedTraderCount(state, civ.id);
      if (committed >= tradeRouteCapacity(state, civ)) return { ok: false, reason: `Trader capacity reached (${committed}/${tradeRouteCapacity(state, civ)}).` };
    }
  } else {
    const building = BUILDING_BY_ID[id];
    if (id === 'floodBarrier') return { ok: false, reason: 'Flood Barriers cannot be purchased with Gold.' };
    if (['walls', 'medievalWalls', 'renaissanceWalls', 'tsikhe'].includes(id) && hasCityStateSuzerain(state, city.owner, 'valletta')) {
      return { ok: false, reason: 'Valletta’s Suzerain bonus requires these Walls to be purchased with Faith.' };
    }
    if (building?.faithOnlyPurchase) return { ok: false, reason: 'This Worship building must be purchased with Faith.' };
    if (!availableBuildingsForCity(state, city).some((b) => b.id === id)) return { ok: false, reason: 'Building unavailable.' };
  }
  const cost = purchaseCostGold(state, city, item);
  if (civ.gold < cost) return { ok: false, reason: 'Not enough Gold.' };
  if (kind === 'unit') {
    const unitCountBefore = state.units.length;
    completeProductionItem(state, city, item, false);
    if (state.units.length === unitCountBefore) return { ok: false, reason: 'No legal tile is available to place this unit.' };
  } else {
    completeProductionItem(state, city, item, false);
  }
  civ.gold -= cost;
  return { ok: true };
}

export function buyWithFaith(state: GameState, city: City, id: string, apostlePromotion?: string, bonusApostlePromotion?: string): { ok: boolean; reason?: string } {
  const civ = getCiv(state, city.owner);
  if (!civ) return { ok: false, reason: 'No owner.' };
  const building = BUILDING_BY_ID[id];
  if (building?.faithOnlyPurchase) {
    if (!availableBuildingsForCity(state, city).some((entry) => entry.id === id)) {
      return { ok: false, reason: 'This city must follow the Religion that unlocks this Worship building and have a Holy Site.' };
    }
    const item: ProductionItem = { kind: 'building', id, progress: 0 };
    const cost = purchaseCostFaith(state, city, item);
    if (civ.faith < cost) return { ok: false, reason: 'Not enough Faith.' };
    completeProductionItem(state, city, item, false);
    civ.faith -= cost;
    return { ok: true };
  }
  if (building && faithBuildingPurchaseAvailable(state, city, id)) {
    const item: ProductionItem = { kind: 'building', id, progress: 0 };
    const cost = purchaseCostFaith(state, city, item);
    if (civ.faith < cost) return { ok: false, reason: 'Not enough Faith.' };
    completeProductionItem(state, city, item, false);
    civ.faith -= cost;
    return { ok: true };
  }
  const def = UNIT_BY_ID[id];
  if (!def || !faithUnitPurchaseAvailable(state, city, id)) {
    return { ok: false, reason: 'This unit cannot be purchased with Faith.' };
  }
  const patronSaint = id === 'apostle' && hasGovernorPromotion(state, city.id, 'moksha', 'patronSaint');
  const apostleChoices = id === 'apostle' ? drawApostlePromotionOptions(state, city.owner) : undefined;
  if (id === 'apostle' && (!apostlePromotion || !apostleChoices?.options.includes(apostlePromotion))) {
    return { ok: false, reason: 'Choose one of the available Apostle promotions before purchasing.' };
  }
  const secondChoicesState = apostleChoices ? { ...state, rngState: apostleChoices.nextRngState } : undefined;
  const bonusChoices = patronSaint && secondChoicesState
    ? drawApostlePromotionOptions(secondChoicesState, city.owner, apostlePromotion ? [apostlePromotion] : []) : undefined;
  if (patronSaint && (!bonusApostlePromotion || !bonusChoices?.options.includes(bonusApostlePromotion))) {
    return { ok: false, reason: 'Patron Saint requires a second distinct Apostle promotion choice.' };
  }
  if (!patronSaint && bonusApostlePromotion) return { ok: false, reason: 'This city has no established Patron Saint Governor.' };
  if (id !== 'apostle' && apostlePromotion) return { ok: false, reason: 'This unit cannot take an Apostle promotion.' };
  const blocker = unitBuildBlocker(state, civ, def, city);
  if (blocker) return { ok: false, reason: blocker };
  if (id === 'trader') {
    const committed = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'trader').length + queuedTraderCount(state, civ.id);
    if (committed >= tradeRouteCapacity(state, civ)) return { ok: false, reason: `Trader capacity reached (${committed}/${tradeRouteCapacity(state, civ)}).` };
  }
  const item: ProductionItem = { kind: 'unit', id, progress: 0 };
  const cost = purchaseCostFaith(state, city, item);
  if (civ.faith < cost) return { ok: false, reason: 'Not enough Faith.' };
  // Resolve Faith purchases through the same completion path as Production/Gold so
  // Settler population, unit resources, quests, counters, civilization bonuses,
  // and completion notifications cannot diverge by currency.
  const unitIdsBefore = new Set(state.units.map((unit) => unit.id));
  completeProductionItem(state, city, item, false);
  const unit = state.units.find((owned) =>
    !unitIdsBefore.has(owned.id) && owned.owner === civ.id && owned.type === id);
  if (!unit) return { ok: false, reason: 'No legal tile is available to place this unit.' };
  if (id === 'apostle' && apostlePromotion) {
    unit.promotions.push(apostlePromotion);
    if (apostlePromotion === 'orator') unit.charges = (unit.charges ?? 0) + 2;
    if (bonusApostlePromotion) {
      unit.promotions.push(bonusApostlePromotion);
      if (bonusApostlePromotion === 'orator') unit.charges = (unit.charges ?? 0) + 2;
    }
    if (apostleChoices && !apostleChoices.yerevanChoice) {
      const chosen = new Set(civ.apostlePromotionsChosen ?? state.units
        .filter((owned) => owned.owner === civ.id && owned.type === 'apostle')
        .flatMap((owned) => owned.promotions.filter((promotion) => APOSTLE_PROMOTIONS.includes(promotion))));
      chosen.add(apostlePromotion);
      if (bonusApostlePromotion) chosen.add(bonusApostlePromotion);
      civ.apostlePromotionsChosen = [...chosen];
    }
    state.rngState = bonusChoices?.nextRngState ?? apostleChoices?.nextRngState ?? state.rngState;
  }
  civ.faith -= cost;
  if (def.faithCost) civ.flags[`faithPurchases:${id}`] = (civ.flags[`faithPurchases:${id}`] ?? 0) + 1;
  return { ok: true };
}

export function captureCity(state: GameState, city: City, newOwner: number, transfer: 'military' | 'loyalty' | 'liberation' | 'peaceDeal' = 'military'): void {
  const oldOwner = city.owner;
  const capturedCapital = city.isCapital;
  const capturedWonderCity = transfer === 'military' && state.tiles.some((tile) => !!tile.wonder &&
    (tile.cityId === city.id || tile.q === city.q && tile.r === city.r));
  const oldCiv = getCiv(state, oldOwner);
  const newCiv = getCiv(state, newOwner);
  if (!newCiv) return;
  let juliusCaptureGold = 0;
  if (transfer === 'military' && oldOwner !== newOwner && newCiv.leaderVariantId === 'juliusCaesar' &&
      !newCiv.flags[`juliusConqueredCity:${city.id}`]) {
    newCiv.flags[`juliusConqueredCity:${city.id}`] = 1;
    const standardSpeedGold = hasTech(newCiv, 'steel') ? 500 : 200;
    juliusCaptureGold = Math.round(standardSpeedGold * gameSpeedCostMultiplier(state.gameSpeed));
    newCiv.gold += juliusCaptureGold;
  }
  if (transfer === 'military' && city.originalCapital && city.originalOwner !== newOwner) {
    newCiv.flags['conqueredOriginalCapital'] = (newCiv.flags['conqueredOriginalCapital'] ?? 0) + 1;
  }
  if (transfer !== 'liberation') city.lastCapturedFromOwner = oldOwner;
  if (transfer === 'military' && state.cities.some((candidate) => candidate.owner === newOwner &&
      cityBuildings(state, candidate).includes('warlordsThrone'))) {
    newCiv.flags['warlordsThroneProductionUntilTurn'] = state.turn + Math.max(1, Math.round(5 * gameSpeedCostMultiplier(state.gameSpeed)));
  }
  const finalMajorCity = transfer === 'military' && !!oldCiv && !oldCiv.isCityState &&
    !state.cities.some((candidate) => candidate.id !== city.id && candidate.owner === oldOwner);
  if (transfer === 'military' && oldCiv?.isCityState) {
    // Conquering a City-State creates 50 grievances with civilizations that have met it.
    for (const observer of state.civs) {
      if (observer.id === newOwner || observer.isCityState || !observer.alive || !observer.diplomacy[oldOwner]?.met) continue;
      adjustGrievances(state, observer.id, newOwner, 50);
    }
  } else if (finalMajorCity && oldCiv) {
    // Taking the final city is a world-wide transgression against civilizations that know the victim.
    for (const observer of state.civs) {
      if (observer.id === newOwner || observer.id === oldOwner || observer.isCityState || !observer.alive || !observer.diplomacy[oldOwner]?.met) continue;
      adjustGrievances(state, observer.id, newOwner, 150);
    }
  }
  if (oldOwner === -2) {
    state.units = state.units.filter((unit) => unit.freeCityHomeCityId !== city.id);
    delete city.freeCityDefenderId;
  }
  // Military units at the City Center or an Encampment are destroyed on
  // capture. Settlers/Builders change hands; other civilians retreat if able.
  const capturedUnitTiles = new Set(state.tiles
    .filter((tile) => tile.q === city.q && tile.r === city.r || tile.cityId === city.id && tile.district &&
      (tile.district.type === 'encampment' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'encampment'))
    .map((tile) => `${tile.q},${tile.r}`));
  if (transfer === 'military') state.units = state.units.filter((unit) => {
    if (unit.owner !== oldOwner || !capturedUnitTiles.has(`${unit.q},${unit.r}`)) return true;
    const def = UNIT_BY_ID[unit.type];
    if (def?.class === 'settler' || def?.class === 'builder') {
      unit.owner = newOwner;
      unit.moves = 0;
      unit.movedThisTurn = true;
      unit.fortified = 0;
      unit.fortifyTurns = 0;
      unit.automation = 'none';
      delete unit.destination;
      return true;
    }
    if (def && ['trader', 'missionary', 'naturalist', 'archaeologist', 'rockBand', 'greatPerson'].includes(def.class)) {
      const refuge = nearestCityRefuge(state, unit, city.id);
      if (refuge) {
        unit.q = refuge.q;
        unit.r = refuge.r;
        unit.moves = 0;
        unit.movedThisTurn = true;
        return true;
      }
    }
    return false;
  });
  city.owner = newOwner;
  if (transfer === 'military' && oldOwner !== newOwner && newCiv.civ === 'macedon') {
    // Hellenistic Fusion counts districts present in the captured city; an
    // already-placed district still exists while its buildings finish.
    const capturedDistricts = state.tiles.filter((tile) => tile.cityId === city.id && tile.district)
      .map((tile) => DISTRICT_BY_ID[tile.district!.type]?.replaces ?? tile.district!.type);
    const eurekaCount = capturedDistricts.filter((type) => type === 'campus' || type === 'encampment').length;
    const inspirationCount = capturedDistricts.filter((type) => type === 'holySite' || type === 'theaterSquare').length;
    if (eurekaCount) grantVillageBoost(state, newCiv, 'tech', eurekaCount);
    if (inspirationCount) grantVillageBoost(state, newCiv, 'civic', inspirationCount);
  }
  if (capturedWonderCity && newCiv.civ === 'macedon') {
    const civilianClasses = new Set(['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'spy', 'rockBand', 'greatPerson']);
    for (const unit of state.units) {
      const def = UNIT_BY_ID[unit.type];
      if (unit.owner === newOwner && def && !civilianClasses.has(def.class)) unit.hp = 100;
    }
  }
  city.isFreeCity = false;
  delete city.freeCityIdentity;
  if (!gameHasExpansion(state, 'riseAndFall') || transfer !== 'military' || oldOwner === -2) {
    city.loyalty = 100;
    city.loyaltyPerTurn = 0;
    delete city.occupiedBy;
  } else {
    city.loyalty = 50;
    city.loyaltyPerTurn = 0;
    city.occupiedBy = oldOwner;
  }
  city.tradingPostOwners = city.tradingPostOwners ?? [];
  if (newCiv.civ === 'rome' && !city.tradingPostOwners.includes(newOwner)) city.tradingPostOwners.push(newOwner);
  if (transfer === 'military' && newCiv.civ !== 'ottomans') city.pop = Math.max(1, Math.floor(city.pop * 0.75));
  if (transfer === 'military' && newCiv.civ === 'spain' && newCiv.religion !== null &&
      state.units.some((unit) => unit.owner === newOwner && unit.type === 'conquistador' &&
        hexDistance(unit.q, unit.r, city.q, city.r) <= 1)) {
    const religionKey = String(newCiv.religion);
    const competingPressure = Object.entries(city.pressure)
      .filter(([id]) => id !== religionKey)
      .reduce((sum, [, pressure]) => sum + Math.max(0, pressure), 0);
    // The Conquistador forces the Spanish Religion to become dominant now;
    // leave competing pressure in place so it can matter again over time.
    city.pressure[religionKey] = Math.max(city.pressure[religionKey] ?? 0, competingPressure + 1);
  }
  connectRomanCityToCapital(state, newCiv, city);
  synchronizeCityReligion(state, city);
  // Gathering Storm applies 50% damage only to a militarily captured city.
  if (transfer === 'military') city.hp = 100;
  if (transfer === 'military') city.wallHp = 0;
  if (transfer === 'military') city.walls = 0;
  if (transfer === 'military') city.wallMaxHp = 0;
  if (transfer === 'military' && hasTech(newCiv, 'steel')) {
    // Captured cities lose their defenses. The only retained defense in GS is
    // the 100/400 HP exception when the captor has Steel and the former owner
    // did not; a former owner's remaining Urban Defense HP never transfers.
    city.urbanDefenseHp = oldCiv && !hasTech(oldCiv, 'steel') ? 100 : 0;
  } else if (transfer === 'military') {
    city.urbanDefenseHp = undefined;
  }
  if (transfer === 'military') {
    city.wallLastDamagedTurn = undefined;
    city.production = [];
    city.productionOverflow = 0;
  }
  const convertBuildingForOwner = (buildingId: string): string => {
    const def = BUILDING_BY_ID[buildingId];
    if (!def) return buildingId;
    if (def.uniqueTo && def.uniqueTo !== newCiv.civ && def.replaces) return def.replaces;
    if (!def.uniqueTo) {
      return BUILDINGS.find((candidate) => candidate.uniqueTo === newCiv.civ && candidate.replaces === buildingId)?.id ?? buildingId;
    }
    return buildingId;
  };
  // Palace relocates with the former capital; other City Center buildings stay
  // in place but are pillaged until the new owner spends Production to repair.
  const removedCenterBuildings = ['palace', 'walls', 'medievalWalls', 'renaissanceWalls', 'tsikhe'];
  const retainedCenterBuildings = city.buildings.filter((b) => !removedCenterBuildings.includes(b)).map(convertBuildingForOwner);
  if (transfer === 'military') {
    city.pillagedBuildings = [...new Set([...(city.pillagedBuildings ?? []).map(convertBuildingForOwner), ...retainedCenterBuildings])]
      .filter((buildingId) => buildingId !== 'floodBarrier');
    city.buildings = city.buildings.filter((b) => !removedCenterBuildings.includes(b)).map(convertBuildingForOwner);
  } else {
    city.buildings = city.buildings.map(convertBuildingForOwner);
    city.pillagedBuildings = city.pillagedBuildings?.map(convertBuildingForOwner);
  }
  for (const t of state.tiles) {
    if (t.cityId !== city.id) continue;
    t.owner = newOwner;
    updateRoadTerritoryTier(t, newCiv.civ === 'persia');
    // In Civ VI, a civilization's unique tile improvements are generally
    // destroyed when their territory changes hands. Feitorias are a special
    // case on city capture: third-party captures retain them, but Portugal
    // capturing the host city removes them.
    if (oldOwner !== newOwner && t.improvement === 'feitoria') {
      if (newCiv.civ === 'portugal') removeFeitoria(t);
    } else if (oldOwner !== newOwner) {
      // Compare civilization identity so alternate leaders of the same
      // civilization retain their improvements.
      removeForeignUniqueImprovement(t, newCiv);
    }
    if (t.district) {
      // Older saves lack construction provenance. Record the current owner as
      // the best available proxy before transferring the district; new saves
      // preserve the exact civilization that completed it.
      t.district.constructedByCivId ??= oldOwner;
      t.district.buildings = t.district.buildings.map(convertBuildingForOwner);
      if (t.district.pillagedBuildings) {
        t.district.pillagedBuildings = [...new Set(t.district.pillagedBuildings.map(convertBuildingForOwner))];
      }
    }
    if (t.district) {
      const district = DISTRICT_BY_ID[t.district.type];
      if (district?.uniqueTo && district.uniqueTo !== newCiv.civ && district.replaces) {
        t.district.type = district.replaces;
      } else if (!district?.uniqueTo) {
        const replacement = DISTRICTS.find((candidate) => candidate.uniqueTo === newCiv.civ && candidate.replaces === t.district?.type);
        if (replacement) t.district.type = replacement.id;
      }
    }
    if (transfer === 'military' && t.district &&
        (t.district.type === 'encampment' || DISTRICT_BY_ID[t.district.type]?.replaces === 'encampment' || t.district.type === 'oppidum')) {
      t.district.outerDefenseHp = outerDefenseHp(city);
      t.district.wallLastDamagedTurn = undefined;
      t.district.bombardUsed = false;
    }
  }
  // If this was the old owner's capital, promote another city.
  if (city.isCapital && oldCiv) {
    city.isCapital = false;
    const next = state.cities.find((c) => c.owner === oldOwner && c.id !== city.id);
    if (next) {
      next.isCapital = true;
      if (!next.buildings.includes('palace')) next.buildings.push('palace');
    }
  }
  transferStoredRelicOwnership(state, city, newOwner, oldOwner, capturedCapital);
  // Historic Moments for conquest are conditional: an ordinary captured city
  // awards no Era Score. Eliminating a major civilization takes precedence
  // over the original-capital moment for that same capture.
  if (transfer === 'military') {
    const oldCivHasCities = state.cities.some((candidate) => candidate.owner === oldOwner);
    if (oldCiv && !oldCiv.isCityState && !oldCivHasCities) {
      addEraScore(state, newCiv, 5, 'Took the last city of a civilization');
    } else if (oldCiv && !oldCiv.isCityState && city.originalCapital && city.originalOwner !== newOwner &&
      !newCiv.flags[`historicMomentForeignCapital:${city.id}`]) {
      newCiv.flags[`historicMomentForeignCapital:${city.id}`] = 1;
      addEraScore(state, newCiv, 4, 'Captured a foreign original capital');
    }
  }
  if (newCiv.isHuman && transfer === 'military') {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: newOwner,
      text: `${city.name} captured!${juliusCaptureGold ? ` Veni, Vidi, Vici: +${juliusCaptureGold} Gold.` : ''}`, type: 'war', q: city.q, r: city.r,
    });
  }
  if (oldCiv?.isHuman && transfer === 'military') {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: oldOwner,
      text: `${city.name} has fallen to ${newCiv.leader}.`, type: 'bad', q: city.q, r: city.r,
    });
  }
  // City-state conquest.
  if (oldCiv?.isCityState) {
    if (transfer === 'military') {
      newCiv.flags['cityStatesConquered'] = (newCiv.flags['cityStatesConquered'] ?? 0) + 1;
    }
    oldCiv.alive = false;
    for (const c of state.civs) {
      delete c.envoysSent[oldCiv.id];
      if (c.diplomacy[oldCiv.id]) delete c.diplomacy[oldCiv.id].cityStateQuest;
    }
  }
  // Eliminate a civilization with no cities.
  if (oldCiv && !oldCiv.isCityState) {
    const remaining = state.cities.some((c) => c.owner === oldOwner);
    if (!remaining) {
      oldCiv.alive = false;
      // Bilateral diplomatic state must end on both sides when a civilization
      // is eliminated. Otherwise war/Alliance/trade timers keep affecting AI,
      // yields and unique bonuses after their other party no longer exists.
      for (const otherCiv of state.civs) {
        if (otherCiv.id === oldCiv.id) continue;
        const otherView = otherCiv.diplomacy[oldCiv.id];
        const eliminatedView = oldCiv.diplomacy[otherCiv.id];
        for (const relation of [otherView, eliminatedView]) {
          if (!relation) continue;
          relation.war = false;
          relation.warTurns = 0;
          delete relation.warDeclaredBy;
          delete relation.warBySuzerainty;
          delete relation.warStartedWithAlliance;
          relation.friendship = false;
          delete relation.friendshipTurns;
          relation.peaceTurns = 0;
          relation.openBorders = false;
          delete relation.openBordersTurns;
          relation.tradeAgreement = false;
          relation.tradeTurns = 0;
          relation.denounced = false;
          delete relation.denouncedTurns;
          relation.denouncedBy = false;
          delete relation.denouncedByTurns;
          relation.spyVisibilityLevel = 0;
          relation.spyVisibilityTurns = 0;
          clearAllianceAgreements(relation);
        }
        if (otherCiv.alive) updateWarWearinessAmenities(state, otherCiv);
      }
      state.units = state.units.filter((u) => u.owner !== oldOwner);
      const livingHumanCivs = (state.humanCivOrder ?? [oldOwner]).filter((id) => state.civs[id]?.alive);
      if (oldCiv.isHuman && livingHumanCivs.length === 0) {
        state.defeated = true;
        state.defeatReason = 'elimination';
      }
      if (oldCiv.isHuman) {
        state.notifications.push({
          id: state.nextNotificationId++, turn: state.turn, civ: oldOwner,
          text: 'Your civilization has been eliminated.', type: 'bad',
        });
      }
    }
  }
  checkLargestCivilizationMoment(state, newCiv);
  syncSuzerainWars(state);
  if (oldCiv) updateWarWearinessAmenities(state, oldCiv);
  updateWarWearinessAmenities(state, newCiv);
  // Ownership-based Eurekas/Inspirations should resolve as soon as a captured
  // city and its districts/buildings transfer, rather than waiting for turn end.
  scanBoosts(state, newCiv.id);
}

export function canLiberateCity(state: GameState, city: City, liberatorId: number): { ok: boolean; reason?: string } {
  const liberator = getCiv(state, liberatorId);
  const originalOwner = getCiv(state, city.originalOwner);
  if (!liberator || liberator.isCityState || city.owner !== liberatorId) return { ok: false, reason: 'You do not own this city.' };
  if (city.originalOwner === liberatorId || !originalOwner || (!originalOwner.alive && !originalOwner.isCityState)) {
    return { ok: false, reason: 'This city has no eligible original owner to liberate it to.' };
  }
  const capturedFrom = city.lastCapturedFromOwner ?? city.occupiedBy;
  if (capturedFrom === undefined || capturedFrom === city.originalOwner) {
    return { ok: false, reason: 'This city was not captured from a third party.' };
  }
  if (city.isFreeCity) return { ok: false, reason: 'A Free City cannot be liberated through this action.' };
  if (state.cities.filter((candidate) => candidate.owner === liberatorId).length <= 1) {
    return { ok: false, reason: 'You cannot liberate your last city.' };
  }
  return { ok: true };
}

export function canRazeCity(state: GameState, city: City, razerId: number): { ok: boolean; reason?: string } {
  if (city.owner !== razerId || getCiv(state, razerId)?.isCityState) return { ok: false, reason: 'You do not own this city.' };
  if (city.isCapital || city.originalCapital) return { ok: false, reason: 'A capital city cannot be razed.' };
  const capturedFrom = city.lastCapturedFromOwner ?? city.occupiedBy;
  if (capturedFrom !== undefined && getCiv(state, razerId)?.diplomacy[capturedFrom]?.warStartedWithAlliance) {
    return { ok: false, reason: 'You cannot raze a city captured from a civilization that was your ally when the war began.' };
  }
  if (city.originalOwner === razerId) return { ok: false, reason: 'You cannot raze a city founded by your civilization.' };
  if (state.cities.filter((candidate) => candidate.owner === razerId).length <= 1) {
    return { ok: false, reason: 'You cannot raze your last city.' };
  }
  return { ok: true };
}

/** Destroy a newly conquered non-capital city and its district/wonder network. */
export function razeCity(state: GameState, city: City, razerId: number): { ok: boolean; reason?: string } {
  const eligibility = canRazeCity(state, city, razerId);
  if (!eligibility.ok) return eligibility;
  const razer = getCiv(state, razerId)!;
  const razedCityState = city.owner >= 0 && getCiv(state, city.owner)?.isCityState === true;
  // Gathering Storm treats razing a City-State as a global transgression.
  // Razing a Free City is explicitly exempt from grievances.
  if (gameHasExpansion(state, 'gatheringStorm') && razedCityState) {
    for (const observer of state.civs) {
      if (observer.id === razerId || observer.isCityState || !observer.alive ||
          !observer.diplomacy[city.owner]?.met) continue;
      adjustGrievances(state, observer.id, razerId, 100);
    }
  }
  razer.relics = Math.max(0, razer.relics - (city.relicsStored ?? 0));
  const destroyedWorks = (state.greatWorks ?? []).filter((work) => work.cityId === city.id);
  state.greatWorks = (state.greatWorks ?? []).filter((work) => work.cityId !== city.id);
  for (const ownerId of new Set(destroyedWorks.map((work) => work.ownerId))) {
    const owner = getCiv(state, ownerId);
    if (owner) refreshGreatWorkCounts(state, owner);
  }
  for (const civ of state.civs) {
    const canceled = civ.tradeRoutes.filter((route) => route.fromCity === city.id || route.toCity === city.id);
    civ.tradeRoutes = civ.tradeRoutes.filter((route) => route.fromCity !== city.id && route.toCity !== city.id);
    for (const route of canceled) {
      const trader = route.traderUnitId === undefined ? undefined : state.units.find((unit) => unit.id === route.traderUnitId);
      if (trader?.tradeRouteId === route.id) {
        trader.tradeRouteId = undefined;
        trader.destination = undefined;
        trader.moves = 0;
      }
    }
  }
  for (const tile of state.tiles) {
    if (tile.cityId !== city.id) continue;
    tile.owner = undefined;
    updateRoadTerritoryTier(tile, false);
    tile.cityId = undefined;
    tile.district = undefined;
    tile.wonder = undefined;
  }
  state.cities = state.cities.filter((candidate) => candidate.id !== city.id);
  if (razer.isHuman) state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: razer.id,
    text: `${city.name} was razed.`, type: 'bad', q: city.q, r: city.r,
  });
  updateWarWearinessAmenities(state, razer);
  checkLargestCivilizationMoment(state, razer);
  scanBoosts(state, razer.id);
  return { ok: true };
}

/** Return a captured city to its living original major-civilization owner. */
export function liberateCity(state: GameState, city: City, liberatorId: number): { ok: boolean; reason?: string } {
  const eligibility = canLiberateCity(state, city, liberatorId);
  if (!eligibility.ok) return eligibility;
  const liberator = getCiv(state, liberatorId)!;
  const originalOwner = getCiv(state, city.originalOwner)!;
  liberator.flags['citiesLiberatedCount'] = (liberator.flags['citiesLiberatedCount'] ?? 0) + 1;
  city.production = [];
  city.productionOverflow = 0;
  captureCity(state, city, originalOwner.id, 'liberation');
  if (originalOwner.isCityState) restoreLiberatedCityState(state, originalOwner.id, liberator.id);
  if (liberator.civ === 'australia' && liberator.leader === 'John Curtin') {
    liberator.flags['australiaProductionBoostTurnsRemaining'] = gameHasExpansion(state, 'gatheringStorm') ? 10 : 20;
  }
  if (liberator.isHuman) state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: liberator.id,
    text: `${city.name} liberated to ${originalOwner.leader} of ${originalOwner.civ}.`,
    type: 'good', q: city.q, r: city.r,
  });
  return { ok: true };
}

export function bestSettleSpot(
  state: GameState,
  civ: Civ,
  fromQ: number,
  fromR: number,
  radius = 12,
  reachable?: (tile: Tile) => boolean,
): Tile | null {
  const from = getTile(state, fromQ, fromR);
  if (!from) return null;
  const civDef = CIV_BY_ID[civ.civ];
  const uniqueUnitIds = [civDef?.uniqueUnit, civDef?.leaderUniqueUnit, ...(civDef?.additionalUniqueUnits ?? [])]
    .filter((id): id is string => !!id);
  const uniqueResourceTargets = new Set(uniqueUnitIds.map((id) => UNIT_BY_ID[id]).filter((unit) => {
    if (!unit?.resource || unit.uniqueTo !== civ.civ ||
        unit.unavailableToLeaderVariants?.includes(civ.leaderVariantId ?? '') ||
        eraIndex(unit.era) > eraIndex(civ.era) + 1 ||
        state.units.some((ownedUnit) => ownedUnit.owner === civ.id && ownedUnit.type === unit.id)) return false;
    const resource = RESOURCE_BY_ID[unit.resource];
    const revealTech = resource && resourceRevealTech(state, resource);
    if (revealTech && !civ.techs.includes(revealTech)) return false;
    return gameHasExpansion(state, 'gatheringStorm')
      ? (civ.strategicStockpile[unit.resource] ?? 0) < strategicResourceTargetForUnit(state, civ, unit)
      : strategicResourceAccessCount(state, civ, unit.resource) < strategicResourceTargetForUnit(state, civ, unit);
  }).map((unit) => unit!.resource!));
  let best: Tile | null = null;
  let bestScore = -Infinity;
  const reachableCandidates: { tile: Tile; score: number }[] = [];
  for (const t of state.tiles) {
    if (tileDistance(from, t) > radius) continue;
    const check = canFoundCity(state, civ.id, t.q, t.r);
    if (!check.ok) continue;
    let score = 0;
    const y = tileYields(state, t, civ);
    score += y.food * 3 + y.production * 2 + y.gold + y.science * 1.5 + y.culture * 1.2 + y.faith;
    if (t.river) score += 8;
    if (t.freshWater) score += 6;
    if (t.hills) score += 3;
    // Settlement can secure a missing resource for the civilization's own
    // near-era unique unit. This is derived from unit metadata and applies to
    // every UU resource, instead of naming civilizations in the city scorer.
    if (t.resource && uniqueResourceTargets.has(t.resource)) score += 14;
    // Menelik's Council of Ministers scales Science and Culture from the
    // Faith output of cities founded on Hills. Prefer those sites, while also
    // valuing nearby Hills for the Rock-Hewn Church and the Ethiopian agenda.
    if (civ.civ === 'ethiopia') {
      if (t.hills) score += 10;
      score += tileNeighbors(state, t).filter((neighbor) => neighbor.hills).length * 2;
    }
    // Dido's Sicilian Wars agenda directs Phoenician settlement toward the
    // coast; use a first-pass preference when the AI ranks legal city sites.
    if (civ.civ === 'phoenicia' && tileNeighbors(state, t).some((neighbor) =>
      neighbor.terrain === 'coast' || neighbor.terrain === 'lake')) score += 8;
    for (const n of tileNeighbors(state, t)) {
      if (n.resource) {
        const r = RESOURCE_BY_ID[n.resource];
        if (r?.kind === 'luxury') score += 5;
        else if (r?.kind === 'strategic') score += 4 + (uniqueResourceTargets.has(n.resource) ? 10 : 0);
        else score += 2;
      }
      if (n.terrain === 'coast' || n.terrain === 'ocean') score += 1;
      if (n.naturalWonder) score += 6;
    }
    // Prefer spots closer to the settler but not too close to other cities.
    score -= tileDistance(from, t) * 1.5;
    if (civ.civ === 'america' && civ.leaderVariantId === 'teddyBullMoose') {
      const localAppeal = state.tiles.filter((neighbor) => tileDistance(t, neighbor) <= 2)
        .reduce((sum, neighbor) => sum + Math.max(0, tileAppeal(state, neighbor)), 0);
      score += localAppeal * 0.35;
    }
    const nearestCity = Math.min(...state.cities.filter((c) => c.owner === civ.id).map((c) => {
      const ct = getTile(state, c.q, c.r);
      return ct ? tileDistance(ct, t) : 99;
    }), 99);
    score += Math.min(nearestCity, 8) * 1.5;
    if (reachable) reachableCandidates.push({ tile: t, score });
    else if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  if (reachable) {
    reachableCandidates.sort((a, b) => b.score - a.score);
    // Check additional candidates when the top-ranked sites are inaccessible.
    // A fixed top-64 cutoff stranded Settlers for the rest of the game when
    // nearby high-scoring land was behind closed borders or impassable terrain.
    // The incremental batches keep the common case cheap while allowing the
    // search to reach lower-ranked but genuinely reachable settlement sites.
    // The AI stores the chosen destination on the Settler; bound fallback
    // path searches so a heavily blocked Settler cannot dominate turn time.
    const searchLimit = Math.min(256, reachableCandidates.length);
    for (let offset = 0; offset < searchLimit; offset += 64) {
      for (const candidate of reachableCandidates.slice(offset, offset + 64)) {
        if (reachable(candidate.tile)) return candidate.tile;
      }
    }
  }
  return best;
}

export function cityScore(state: GameState, city: City): number {
  const st = cityStats(state, city);
  let score = city.pop * 4 + st.yields.production * 2 + st.yields.science * 3 + st.yields.culture * 3 + st.yields.faith * 2;
  score += cityDistrictsCount(state, city) * 4;
  score += city.buildings.length * 2;
  return score;
}

function cityDistrictsCount(state: GameState, city: City): number {
  return state.tiles.filter((t) => t.cityId === city.id && t.district?.complete).length;
}

export function addBuildingToCity(state: GameState, city: City, id: string): void {
  addBuilding(state, city, id);
}

export function cityYieldsSummary(state: GameState, city: City): Yields {
  return cityStats(state, city).yields;
}

export function tileKeyOf(tile: Tile): string {
  return tileKey(tile.q, tile.r);
}

export function productionQueueName(item: ProductionItem): string {
  return itemName(item);
}

export { getCity, getCiv };
