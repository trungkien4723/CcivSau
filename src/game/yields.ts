import { hasActiveGovernment, hasGovernmentEffect, hasActivePolicy } from './government';
import type { BuildingDef, City, Civ, DistrictType, GameState, GreatPersonClass, Terrain, Tile, Yields } from './types';
import { addYields, emptyYields, GREAT_PERSON_CLASSES } from './types';
import { TERRAINS, FEATURES, RESOURCE_BY_ID, IMPROVEMENT_BY_ID, NATURAL_WONDER_BY_ID, resourceImprovementForTile } from './data/terrain';
import { DISTRICT_BY_ID } from './data/districts';
import { BUILDING_BY_ID } from './data/buildings';
import { GREAT_PERSON_BY_ID } from './data/greatPeople';
import { WONDER_BY_ID } from './data/wonders';
import { UNIT_BY_ID } from './data/units';
import { PROJECT_BY_ID } from './data/projects';
import { civMods, cityStateYieldBonus, getSuzerain, hasSuzerainBonus } from './mods';
import { effectiveEnvoyCount, hasAmaniCityStatePromotion } from './governors';
import { getCiv, getCity, getTile, hasCivic, hasTech, isWater, riverBetween, tileDistance, tileNeighbors } from './map';
import { hexDistance, hexSpiral } from './hex';
import { gameSpeedCostMultiplier } from './speed';
import { routeYields } from './trade';
import { cityFollowerBeliefReligions, cityFollowers, housedRelicCount, religiousTourism, swedishThemedRelicCount } from './religion';
import { founderBeliefReligions as religionsWithFounderBeliefs, receivesFounderBelief } from './beliefAccess';
import { appealLevel, neighborhoodHousing, tileAppeal } from './appeal';
import { nationalParkAmenities, nationalParkTourism } from './nationalParks';
import { governorForCity, hasEstablishedGovernor, hasGovernorPromotion } from './governors';
import { allianceAgreement, hasActiveAlliance, highestAllianceLevel } from './alliances';
import { goldenAgeDedicationApplies } from './dedications';
import { formationCombatBonus, formationMaintenanceMultiplier } from './formations';
import { cityHasGarrisonedMilitaryUnit } from './cityRules';
import { gameHasExpansion } from './ruleset';
import { freeLuxuryResourceCopies, incomingLuxuryResourceIds } from './luxuryDeals';

const ERA_ORDER = ['ancient', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'atomic', 'information', 'future'] as const;
const SPECIALTY_DISTRICTS = new Set([
  'campus', 'holySite', 'lavra', 'encampment', 'harbor', 'royalDockyard',
  'commercialHub', 'theaterSquare', 'industrialZone', 'hansa',
  'entertainmentComplex', 'streetCarnival', 'waterPark', 'copacabana',
  'governmentPlaza', 'diplomaticQuarter', 'aerodrome',
  'preserve', 'seowon',
]);

export function isSpecialtyDistrict(type: DistrictType): boolean {
  // Thành replaces Encampment for shared combat/building behavior, but Civ VI
  // explicitly excludes it from Specialty District counts.
  if (type === 'thanh') return false;
  return SPECIALTY_DISTRICTS.has(type) || SPECIALTY_DISTRICTS.has(DISTRICT_BY_ID[type]?.replaces ?? '');
}

const SWEDISH_OPEN_AIR_TERRAIN_TYPES = new Set(['snow', 'tundra', 'desert', 'plains', 'grassland']);

/** The reference game also counts captured cities; use current Swedish city ownership. */
function swedishCityCenterTerrainTypeCount(state: GameState, civ: Civ): number {
  return new Set(state.cities
    .filter((city) => city.owner === civ.id)
    .map((city) => getTile(state, city.q, city.r)?.terrain)
    .filter((terrain): terrain is Terrain => !!terrain && SWEDISH_OPEN_AIR_TERRAIN_TYPES.has(terrain))).size;
}

function buildingTourism(city: City, buildingId: string): number {
  if (buildingId === 'stadium') return city.pop >= 20 ? 5 : city.pop >= 10 ? 2 : 0;
  return BUILDING_BY_ID[buildingId]?.tourism ?? 0;
}

function poweredBuildingYields(state: GameState, civ: Civ | undefined, building: BuildingDef, powered: boolean): Partial<Yields> {
  // Electricity and its powered-building bonuses exist only in Gathering Storm.
  if (!gameHasExpansion(state, 'gatheringStorm')) return {};
  const bonus = { ...(building.poweredYields ?? {}) };
  if (powered && civ?.civ === 'england' && gameHasExpansion(state, 'gatheringStorm')) {
    for (const key of Object.keys(bonus) as (keyof Yields)[]) bonus[key] = (bonus[key] ?? 0) + 4;
  }
  if (!powered) {
    for (const key of Object.keys(bonus) as (keyof Yields)[]) bonus[key] = Math.floor((bonus[key] ?? 0) / 3);
  }
  return bonus;
}

export function buildingBaseYields(state: GameState, building: BuildingDef): Partial<Yields> {
  return { ...(building.yields ?? {}), ...(building.yieldsByRuleset?.[state.ruleset ?? 'gatheringStorm'] ?? {}) };
}

function poweredRegionalYields(state: GameState, civ: Civ | undefined, building: BuildingDef, powered: boolean): Partial<Yields> {
  if (!gameHasExpansion(state, 'gatheringStorm')) return {};
  const bonus = { ...(building.poweredRegionalYields ?? {}) };
  if (powered && civ?.civ === 'england' && gameHasExpansion(state, 'gatheringStorm')) {
    for (const key of Object.keys(bonus) as (keyof Yields)[]) bonus[key] = (bonus[key] ?? 0) + 4;
  }
  if (!powered) {
    for (const key of Object.keys(bonus) as (keyof Yields)[]) bonus[key] = Math.floor((bonus[key] ?? 0) / 3);
  }
  return bonus;
}

function buildingMaintenance(state: GameState, building: BuildingDef): number {
  return building.maintenanceByRuleset?.[state.ruleset ?? 'gatheringStorm'] ?? building.maintenance;
}

function poweredAmenityBonus(state: GameState, building: BuildingDef, powered: boolean): number {
  if (!gameHasExpansion(state, 'gatheringStorm')) return 0;
  const bonus = building.poweredAmenities ?? 0;
  return powered ? bonus : Math.floor(bonus / 3);
}

function conservationWallTourism(civ: Civ | undefined, buildingId: string): number {
  if (!civ || !hasCivic(civ, 'conservation')) return 0;
  if (buildingId === 'tsikhe') return civ.age === 'golden' ? 6 : 3;
  return buildingId === 'walls' ? 1 : buildingId === 'medievalWalls' ? 2 : buildingId === 'renaissanceWalls' ? 3 : 0;
}

function buildingEraFaithBonus(state: GameState, city: City, buildingId: string): number {
  if (buildingId !== 'darEMehr') return 0;
  const builtEra = city.buildingBuiltEra?.[buildingId] ?? state.worldEra;
  return Math.max(0, ERA_ORDER.indexOf(state.worldEra) - ERA_ORDER.indexOf(builtEra));
}

export function tileYields(state: GameState, tile: Tile, civ?: Civ): Yields {
  const y = emptyYields();
  const terrain = TERRAINS[tile.terrain];
  if (terrain) addYields(y, terrain.yields);
  if (civ?.civ === 'egypt' && civ.leaderVariantId === 'cleopatraPtolemaic' &&
      tile.feature === 'floodplains' && tile.resource) {
    y.food += 1;
    y.culture += 1;
  }
  if (civ?.civ === 'america' && civ.leaderVariantId === 'teddyBullMoose' && tile.owner === civ.id &&
      tileAppeal(state, tile) >= 4) {
    const adjacent = tileNeighbors(state, tile);
    if (adjacent.some((neighbor) => !!neighbor.naturalWonder || neighbor.terrain === 'mountain')) y.science += 2;
    if (adjacent.some((neighbor) => !!neighbor.wonder || neighbor.feature === 'forest')) y.culture += 2;
  }
  const luxuryResource = tile.resource ? RESOURCE_BY_ID[tile.resource] : undefined;
  if (civ?.civ === 'france' && civ.leaderVariantId === 'catherineMagnificence' && tile.owner === civ.id &&
      luxuryResource?.kind === 'luxury' && tile.improvement &&
      tile.improvement === resourceImprovementForTile(luxuryResource, tile) && !tile.improvementPillaged &&
      tileNeighbors(state, tile).some((neighbor) =>
        (neighbor.improvement === 'chateau' && !neighbor.improvementPillaged || neighbor.district?.complete && !neighbor.district.pillaged &&
          (neighbor.district.type === 'theaterSquare' || DISTRICT_BY_ID[neighbor.district.type]?.replaces === 'theaterSquare')))) {
    y.culture += 2;
  }
  const city = tile.cityId === undefined ? undefined : state.cities.find((entry) => entry.id === tile.cityId);
  if (civ?.civ === 'babylon' && city?.owner === civ.id && city.buildings.includes('palgum') &&
      !cityBuildingIsPillaged(city, 'palgum') && tile.freshWater) y.food += 1;
  const staveChurchResource = tile.resource ? RESOURCE_BY_ID[tile.resource] : undefined;
  const visibleCoastalResource = !!civ && tile.terrain === 'coast' && staveChurchResource &&
    (!staveChurchResource.revealTech || hasTech(civ, staveChurchResource.revealTech));
  const visibleShipwreck = !!civ && gameHasExpansion(state, 'riseAndFall') &&
    hasCivic(civ, 'culturalHeritage') && tile.antiquitySite?.kind === 'shipwreck';
  if (civ?.civ === 'norway' && city?.owner === civ.id &&
      (visibleCoastalResource || visibleShipwreck) && cityBuildings(state, city).includes('staveChurch')) y.production += 1;
  if (tile.disasterYields) addYields(y, tile.disasterYields);
  if (civ?.civ === 'russia' && tile.terrain === 'tundra') {
    y.faith += 1;
    y.production += 1;
  }
  if (civ?.civ === 'canada' && tile.owner === civ.id && !tile.improvementPillaged &&
      ['tundra', 'snow'].includes(tile.terrain)) {
    if (tile.improvement === 'mine' || tile.improvement === 'lumberMill') y.production += 2;
    if (tile.improvement === 'camp' || tile.improvement === 'farm') y.food += 2;
  }
  if (civ?.civ === 'maori' && (tile.feature === 'forest' || tile.feature === 'rainforest') &&
      !tile.improvement && !tile.district && !tile.wonder) {
    y.production += 1 + (hasCivic(civ, 'mercantilism') ? 1 : 0) + (hasCivic(civ, 'conservation') ? 2 : 0);
  }
  if (civ?.civ === 'indonesia' && state.cities.some((city) => city.owner === civ.id && city.q === tile.q && city.r === tile.r) &&
      tileNeighbors(state, tile).some((neighbor) => neighbor.terrain === 'coast' || neighbor.terrain === 'lake')) y.faith += 2;
  if (civ && tile.owner === civ.id && (tile.terrain === 'coast' || tile.terrain === 'lake') && state.civs.some((cityState) =>
    cityState.isCityState && cityState.civ === 'auckland' && hasSuzerainBonus(state, civ.id, cityState.id))) {
    y.production += ERA_ORDER.indexOf(state.worldEra) >= ERA_ORDER.indexOf('industrial') ? 2 : 1;
  }
  if (tile.hills) y.production += 1;
  if (civ?.civ === 'korea' && tile.owner === civ.id && !tile.improvementPillaged &&
      (tile.improvement === 'mine' || tile.improvement === 'farm')) {
    const adjacentSeowons = tileNeighbors(state, tile).filter((neighbor) => {
      if (neighbor.district) return neighbor.district.type === 'seowon' && !neighbor.district.pillaged;
      return state.cities.some((city) => city.production.some((order) =>
        order.kind === 'district' && order.id === 'seowon' && order.q === neighbor.q && order.r === neighbor.r));
    }).length;
    if (tile.improvement === 'mine') y.science += adjacentSeowons;
    else y.food += adjacentSeowons;
  }
  if (civ?.civ === 'inca' && tile.owner === civ.id && tile.terrain === 'mountain') {
    y.production += 2;
    if (ERA_ORDER.indexOf(state.worldEra) >= ERA_ORDER.indexOf('industrial')) y.production += 1;
    y.food += tileNeighbors(state, tile).filter((neighbor) => neighbor.improvement === 'terraceFarm' && !neighbor.improvementPillaged).length;
  }
  if (civ?.civ === 'khmer' && tile.owner === civ.id && tile.improvement === 'farm' && !tile.improvementPillaged) {
    const adjacentDistrict = (districtTile: Tile, type: string) => {
      const district = districtTile.district;
      if (district && !district.pillaged && (district.type === type || DISTRICT_BY_ID[district.type]?.replaces === type)) return true;
      // The adjacency is tied to the selected district tile; it takes effect
      // once construction is placed, not only after the district completes.
      return state.cities.some((city) => city.production.some((order) => order.kind === 'district' &&
        order.q === districtTile.q && order.r === districtTile.r &&
        (order.id === type || DISTRICT_BY_ID[order.id as DistrictType]?.replaces === type)));
    };
    const adjacent = tileNeighbors(state, tile);
    if (adjacent.some((neighbor) => adjacentDistrict(neighbor, 'aqueduct'))) y.food += 2;
    if (adjacent.some((neighbor) => adjacentDistrict(neighbor, 'holySite'))) y.faith += 1;
  }
  if (civ?.civ === 'maya' && tile.owner === civ.id && tile.improvement === 'farm' && !tile.improvementPillaged) {
    y.gold += 1;
    y.production += tileNeighbors(state, tile).filter((neighbor) => {
      if (neighbor.district) return !neighbor.district.pillaged && neighbor.district.type === 'observatory';
      // District placement starts when the city begins its production order;
      // tile yields should see that Observatory before construction completes.
      return state.cities.some((districtCity) => districtCity.owner === civ.id && districtCity.production.some((order) =>
        order.kind === 'district' && order.id === 'observatory' && order.q === neighbor.q && order.r === neighbor.r));
    }).length;
  }
  if (civ?.civ === 'mali' && civ.id === tile.owner) {
    if (tile.improvement === 'mine' && !tile.improvementPillaged) {
      y.production -= 1;
      y.gold += 4;
    }
    if (state.cities.some((city) => city.owner === civ.id && city.q === tile.q && city.r === tile.r)) {
      const adjacentDesert = tileNeighbors(state, tile).filter((neighbor) => neighbor.terrain === 'desert').length;
      y.food += adjacentDesert;
      y.faith += adjacentDesert;
    }
  }
  if (civ?.civ === 'gaul' && tile.owner === civ.id && tile.improvement === 'mine' && !tile.improvementPillaged) y.culture += 1;
  if (civ && tile.owner === civ.id) {
    const nazcaLines = tileNeighbors(state, tile).filter((neighbor) =>
      neighbor.owner === civ.id && neighbor.improvement === 'nazcaLine' && !neighbor.improvementPillaged,
    );
    y.faith += nazcaLines.length;
    if (tile.resource) y.faith += nazcaLines.length;
    if (civ.civics.includes('civilService') && tile.terrain === 'desert') y.food += nazcaLines.length;
    if (hasTech(civ, 'massProduction') && !tile.hills && tile.terrain !== 'ocean' && tile.terrain !== 'coast' && tile.terrain !== 'lake') {
      y.production += nazcaLines.length;
    }
  }
  const wonderReplacesFeature = tile.naturalWonder && NATURAL_WONDER_BY_ID[tile.naturalWonder]?.feature === tile.feature;
  const gatheringStormFeature = tile.feature === 'geothermalFissure' || tile.feature === 'volcanicSoil';
  if (tile.feature && !wonderReplacesFeature &&
      (!gatheringStormFeature || gameHasExpansion(state, 'gatheringStorm'))) {
    addYields(y, FEATURES[tile.feature]?.yields);
  }
  // Gathering Storm Desert Floodplains retain +2 Food; Grassland and Plains
  // Floodplains use only their underlying terrain yields until fertilized.
  if (tile.feature === 'floodplains' && tile.terrain === 'desert') y.food += 2;
  if (tile.cityId !== undefined && tile.terrain && state.tiles.some((wonderTile) =>
    wonderTile.owner === tile.owner && wonderTile.cityId === tile.cityId && wonderTile.wonder &&
    WONDER_BY_ID[wonderTile.wonder]?.cityTerrain === tile.terrain)) {
    const wonder = state.tiles.find((wonderTile) => wonderTile.owner === tile.owner && wonderTile.cityId === tile.cityId &&
      wonderTile.wonder && WONDER_BY_ID[wonderTile.wonder]?.cityTerrain === tile.terrain);
    if (wonder?.wonder) addYields(y, WONDER_BY_ID[wonder.wonder]?.cityTerrainYields);
  }
  if (civ && tile.owner === civ.id && tile.terrain === 'lake' && state.tiles.some((wonderTile) =>
    wonderTile.owner === civ.id && wonderTile.wonder === 'hueyTeocalli')) {
    y.food += 1;
    y.production += 1;
  }
  if (civ && hasActivePolicy(civ, 'collectivism') && tile.owner === civ.id && tile.improvement === 'farm' && !tile.improvementPillaged) {
    y.food += 1;
  }
  if (civ && tile.owner === civ.id) {
    const etemenanki = state.tiles.find((wonderTile) => wonderTile.owner === civ.id && wonderTile.wonder === 'etemenanki');
    if (etemenanki && tile.feature === 'marsh') {
      y.science += 2;
      y.production += 1;
    }
    if (etemenanki && tile.cityId === etemenanki.cityId && tile.feature === 'floodplains') {
      y.science += 1;
      y.production += 1;
    }
  }
  if (tile.resource) {
    const res = RESOURCE_BY_ID[tile.resource];
    if (res) {
      const visible = !res.revealTech || !civ || hasTech(civ, res.revealTech);
      if (visible) {
        addYields(y, res.yields);
      }
      // Age of Steam applies to every Strategic Resource tile in England's
      // territory, including a still-hidden deposit and a resource under a
      // City Center/district. Resource visibility gates ordinary resource
      // yields and stockpile knowledge, not Victoria's tile-yield modifier.
      if (civ?.civ === 'england' && civ.leaderVariantId === 'victoriaAgeOfSteam' &&
          tile.owner === civ.id && res.kind === 'strategic') y.production += 2;
    }
  }
  if (tile.improvement && !tile.improvementPillaged) {
    const imp = IMPROVEMENT_BY_ID[tile.improvement];
    if (imp) addYields(y, imp.yields);
    // Gathering Storm added +2 Gold to each Great Wall segment itself.
    // Standard Rules and Rise & Fall only grant yields from adjacent segments.
    if (tile.improvement === 'greatWall' && gameHasExpansion(state, 'gatheringStorm')) y.gold += 2;
    const adjacent = tileNeighbors(state, tile);
      if (tile.improvement === 'polder') {
        const adjacentPolders = adjacent.filter((neighbor) => neighbor.improvement === 'polder' && !neighbor.improvementPillaged).length;
        const replaceableParts = !!civ && hasTech(civ, 'replaceableParts');
        y.food += adjacentPolders * (replaceableParts ? 2 : 1);
        if (replaceableParts) y.production += adjacentPolders;
        if (civ?.civics.includes('civilEngineering')) y.gold += 4;
      }
      if (tile.improvement === 'golfCourse') {
        y.culture += adjacent.filter((neighbor) => state.cities.some((city) => city.q === neighbor.q && city.r === neighbor.r)).length;
        y.culture += adjacent.filter((neighbor) => neighbor.district?.complete && !neighbor.district.pillaged &&
          (neighbor.district.type === 'entertainmentComplex' || DISTRICT_BY_ID[neighbor.district.type]?.replaces === 'entertainmentComplex')).length;
      }
      if (tile.improvement === 'openAirMuseum' && civ?.civ === 'sweden') {
        y.culture += swedishCityCenterTerrainTypeCount(state, civ) * 2;
      }
      if (tile.improvement === 'chemamull') y.culture += tileAppeal(state, tile) * 0.75;
      if (tile.improvement === 'rockHewnChurch') {
        y.faith += adjacent.filter((neighbor) => neighbor.terrain === 'mountain' || neighbor.hills).length;
      }
      if (tile.improvement === 'fishingBoats' && civ?.civ === 'maori') y.food += 1;
    if (civ?.civ === 'indonesia' && tile.improvement === 'kampung') {
      y.food += adjacent.filter((neighbor) => neighbor.improvement === 'fishingBoats' && !neighbor.improvementPillaged).length;
      if (civ.civics.includes('civilEngineering')) y.production += 1;
    }
    if (civ?.civ === 'cree' && tile.improvement === 'mekewap') {
      if (civ.civics.includes('civilService')) y.production += 1;
      const adjacentLuxuries = adjacent.filter((neighbor) => RESOURCE_BY_ID[neighbor.resource ?? '']?.kind === 'luxury').length;
      if (adjacentLuxuries > 0) y.gold += 1;
      if (hasTech(civ, 'cartography')) y.gold += adjacentLuxuries * 2;
      const adjacentBonus = adjacent.filter((neighbor) => RESOURCE_BY_ID[neighbor.resource ?? '']?.kind === 'bonus').length;
      y.food += civ.civics.includes('conservation') ? adjacentBonus : Math.floor(adjacentBonus / 2);
    }
    if (civ?.civ === 'nubia' && tile.owner === civ.id && tile.improvement === 'mine' && tile.resource) {
      const kind = RESOURCE_BY_ID[tile.resource]?.kind;
      if (kind === 'strategic') y.production += 1;
      else if (kind === 'bonus' || kind === 'luxury') y.gold += 2;
    }
    if (tile.improvement === 'nubianPyramid') {
      if (adjacent.some((neighbor) => state.cities.some((city) => city.q === neighbor.q && city.r === neighbor.r))) {
        y.food += 1;
      }
      for (const neighbor of adjacent) {
        if (!neighbor.district || neighbor.district.pillaged) continue;
        const type = DISTRICT_BY_ID[neighbor.district.type]?.replaces ?? neighbor.district.type;
        if (type === 'campus') y.science += 1;
        else if (type === 'commercialHub' || type === 'harbor') y.gold += 1;
        else if (type === 'holySite') y.faith += 1;
        else if (type === 'industrialZone') y.production += 1;
        else if (type === 'theaterSquare') y.culture += 1;
      }
    }
    if (civ?.civ === 'granColombia' && ['hacienda', 'plantation'].includes(tile.improvement)) {
      const adjacentHaciendas = adjacent.filter((neighbor) => neighbor.improvement === 'hacienda' && !neighbor.improvementPillaged).length;
      const haciendaProduction = civ.civics.includes('rapidDeployment')
        ? adjacentHaciendas
        : Math.floor(adjacentHaciendas / 2);
      y.production += haciendaProduction;
      if (tile.improvement === 'hacienda') {
        const adjacentPlantations = adjacent.filter((neighbor) => neighbor.improvement === 'plantation' && !neighbor.improvementPillaged).length;
        y.food += hasTech(civ, 'replaceableParts') ? adjacentPlantations : Math.floor(adjacentPlantations / 2);
      }
    }
    if (civ?.civ === 'inca' && tile.improvement === 'terraceFarm') {
      y.food += adjacent.filter((neighbor) => neighbor.terrain === 'mountain').length;
      const adjacentTerraceFarms = adjacent.filter((neighbor) => neighbor.improvement === 'terraceFarm' && !neighbor.improvementPillaged).length;
      if (hasTech(civ, 'replaceableParts')) y.food += adjacentTerraceFarms;
      else if (civ.civics.includes('feudalism')) y.food += Math.floor(adjacentTerraceFarms / 2);
      const adjacentAqueducts = adjacent.filter((neighbor) => neighbor.district && !neighbor.district.pillaged &&
        (neighbor.district.type === 'aqueduct' || DISTRICT_BY_ID[neighbor.district.type]?.replaces === 'aqueduct')).length;
      y.production += adjacentAqueducts * 2;
      if (!adjacentAqueducts && tile.freshWater) y.production += 1;
    }
    if (civ?.civ === 'australia' && tile.improvement === 'outbackStation') {
      y.food += adjacent.filter((neighbor) => neighbor.improvement === 'pasture' && !neighbor.improvementPillaged).length;
      const neighboringStations = adjacent.filter((neighbor) => neighbor.improvement === 'outbackStation' && !neighbor.improvementPillaged).length;
      if (hasTech(civ, 'steamPower')) y.production += Math.floor(neighboringStations / 2);
      if (civ.civics.includes('rapidDeployment')) y.food += Math.floor(neighboringStations / 2);
    }
    if (civ?.civ === 'australia' && tile.improvement === 'pasture' && hasTech(civ, 'steamPower')) {
      y.production += adjacent.filter((neighbor) => neighbor.improvement === 'outbackStation' && !neighbor.improvementPillaged).length;
    }
    if (civ && tile.improvement === 'ziggurat') {
      if (civ.civics.includes('naturalHistory')) y.culture += 1;
      if (tile.river || tile.riverEdges || tileNeighbors(state, tile).some((neighbor) => riverBetween(tile, neighbor))) {
        y.culture += 1;
      }
    }
    if (civ && tile.improvement === 'mission') {
      const adjacent = tileNeighbors(state, tile);
      if (civ.civics.includes('culturalHeritage')) y.science += 2;
      y.science += adjacent.filter((neighbor) => neighbor.district && !neighbor.district.pillaged &&
        (neighbor.district.type === 'campus' || DISTRICT_BY_ID[neighbor.district.type]?.replaces === 'campus')).length;
      y.science += adjacent.filter((neighbor) => neighbor.district && !neighbor.district.pillaged &&
        (neighbor.district.type === 'holySite' || DISTRICT_BY_ID[neighbor.district.type]?.replaces === 'holySite')).length;
      const originalCapital = state.cities.find((candidate) => candidate.originalOwner === civ.id && candidate.originalCapital);
      const capitalTile = originalCapital ? getTile(state, originalCapital.q, originalCapital.r) : undefined;
      if (capitalTile && tile.continent !== capitalTile.continent) {
        y.faith += 2;
        y.production += 1;
        y.food += 1;
      }
    }
    if (civ && tile.improvement === 'sphinx') {
      if (adjacent.some((neighbor) => neighbor.wonder)) y.faith += 2;
      if (tile.feature === 'floodplains') y.culture += 1;
      if (civ.civics.includes('naturalHistory')) y.culture += 1;
    }
    if (civ && tile.improvement === 'greatWall') {
      const wallSegments = adjacent.filter((neighbor) => neighbor.improvement === 'greatWall' && !neighbor.improvementPillaged).length;
      if (gameHasExpansion(state, 'gatheringStorm')) {
        y.gold += wallSegments * 2;
        if (hasTech(civ, 'castles')) y.culture += wallSegments * 2;
      } else {
        if (hasTech(civ, 'masonry')) y.gold += wallSegments;
        if (hasTech(civ, 'castles')) y.culture += wallSegments;
      }
    }
    if (civ && tile.improvement === 'chateau') {
      y.culture += adjacent.filter((neighbor) => neighbor.wonder).length *
        (hasTech(civ, 'flight') ? 2 : 1);
      y.gold += adjacent.filter((neighbor) => riverBetween(tile, neighbor)).length * 2;
    }
    if (civ && tile.improvement === 'stepwell') {
      if (adjacent.some((neighbor) => neighbor.district && !neighbor.district.pillaged &&
        (neighbor.district.type === 'holySite' || DISTRICT_BY_ID[neighbor.district.type]?.replaces === 'holySite'))) y.faith += 1;
      if (adjacent.some((neighbor) => neighbor.improvement === 'farm' && !neighbor.improvementPillaged)) y.food += 1;
      if (civ.civics.includes('feudalism')) y.faith += 1;
      if (civ.civics.includes('professionalSports')) y.food += 1;
    }
    if (civ && tile.improvement === 'kurgan') {
      const adjacentPastures = adjacent.filter((neighbor) => neighbor.improvement === 'pasture' && !neighbor.improvementPillaged).length;
      y.faith += adjacentPastures * (hasTech(civ, 'stirrups') ? 2 : 1);
    }
    if (civ && tile.improvement === 'pairidaeza') {
      const adjacentDistrictTypes = adjacent.flatMap((neighbor) => {
        if (!neighbor.district || neighbor.district.pillaged) return [];
        const type = neighbor.district.type;
        return [DISTRICT_BY_ID[type]?.replaces ?? type];
      });
      y.culture += adjacentDistrictTypes.filter((type) => type === 'holySite' || type === 'theaterSquare').length;
      y.gold += adjacentDistrictTypes.filter((type) => type === 'commercialHub').length;
      y.gold += adjacent.filter((neighbor) => state.cities.some((city) => city.q === neighbor.q && city.r === neighbor.r)).length;
      if (civ.civics.includes('diplomaticService')) y.culture += 1;
    }
    if (civ && hasTech(civ, 'predictiveSystems') && ['quarry', 'oilWell', 'offshorePlatform'].includes(tile.improvement)) {
      y.production += 1;
    }
    if (civ && tile.improvement === 'moai') {
      const adjacent = tileNeighbors(state, tile);
      const adjacentMoai = adjacent.filter((neighbor) => neighbor.improvement === 'moai' && !neighbor.improvementPillaged).length;
      y.culture += hasCivic(civ, 'medievalFaires') ? adjacentMoai : Math.floor(adjacentMoai / 2);
      if (gameHasExpansion(state, 'gatheringStorm') &&
          (tile.feature === 'volcanicSoil' || adjacent.some((neighbor) => neighbor.feature === 'volcanicSoil'))) y.culture += 2;
      if (adjacent.some((neighbor) => neighbor.terrain === 'coast' || neighbor.terrain === 'lake')) y.culture += 1;
    }
    if (civ && tile.improvement === 'alcazar') y.science += tileAppeal(state, tile) / 2;
    if (civ && tile.improvement === 'mahavihara') {
      const adjacent = tileNeighbors(state, tile);
      const adjacentCampuses = adjacent.filter((neighbor) => {
        if (!neighbor.district || neighbor.district.pillaged) return false;
        const type = neighbor.district.type;
        return type === 'campus' || (!!type && DISTRICT_BY_ID[type]?.replaces === 'campus');
      }).length;
      const adjacentHolySites = adjacent.filter((neighbor) => {
        if (!neighbor.district || neighbor.district.pillaged) return false;
        const type = neighbor.district.type;
        return type === 'holySite' || (!!type && DISTRICT_BY_ID[type]?.replaces === 'holySite');
      }).length;
      y.science += adjacentCampuses * (hasTech(civ, 'scientificTheory') ? 2 : 1);
      y.faith += adjacentHolySites;
    }
    if (civ && tile.improvement === 'seastead') {
      const adjacent = tileNeighbors(state, tile);
      y.production += adjacent.filter((neighbor) => neighbor.improvement === 'fishingBoats' && !neighbor.improvementPillaged).length;
      y.culture += adjacent.filter((neighbor) => neighbor.feature === 'reef').length;
    }
    if (civ && tile.improvement === 'batey') {
      const adjacency = tileNeighbors(state, tile).filter((neighbor) => {
        const districtType = neighbor.district?.type;
        const entertainmentComplex = districtType === 'entertainmentComplex' ||
          (!!districtType && DISTRICT_BY_ID[districtType]?.replaces === 'entertainmentComplex');
        return (neighbor.resource && RESOURCE_BY_ID[neighbor.resource]?.kind === 'bonus') ||
          (entertainmentComplex && !neighbor.district?.pillaged);
      }).length;
      y.culture += adjacency * (civ.civics.includes('exploration') ? 2 : 1);
    }
    if (civ && tile.improvement === 'cahokiaMound') {
      const adjacentDistricts = tileNeighbors(state, tile).filter((neighbor) => neighbor.district && !neighbor.district.pillaged).length;
      if (hasTech(civ, 'replaceableParts')) y.food += adjacentDistricts;
      else if (civ.civics.includes('feudalism')) y.food += Math.floor(adjacentDistricts / 2);
    }
    if (tile.improvement === 'monastery') {
      y.faith += Math.floor(tileNeighbors(state, tile).filter((neighbor) => neighbor.district && !neighbor.district.pillaged).length / 2);
    }
    if (tile.improvement === 'colossalHead') {
      const adjacent = tileNeighbors(state, tile);
      const adjacentWoods = adjacent.filter((neighbor) => neighbor.feature === 'forest').length;
      const adjacentRainforest = adjacent.filter((neighbor) => neighbor.feature === 'rainforest').length;
      const humanism = civ?.civics.includes('humanism') ?? false;
      y.faith += humanism ? adjacentWoods + adjacentRainforest :
        Math.floor(adjacentWoods / 2) + Math.floor(adjacentRainforest / 2);
      if (civ?.civics.includes('humanism')) y.culture += 1;
    }
    if (tile.improvement === 'tradingDome') {
      y.gold += tileNeighbors(state, tile).filter((neighbor) => RESOURCE_BY_ID[neighbor.resource ?? '']?.kind === 'luxury').length;
    }
    if (civ && tile.improvement === 'farm') {
      const adjacentFarms = tileNeighbors(state, tile).filter(
        (neighbor) => neighbor.improvement === 'farm' && !neighbor.improvementPillaged,
      ).length;
      if (hasCivic(civ, 'feudalism')) y.food += Math.floor(adjacentFarms / 2);
      if (hasTech(civ, 'replaceableParts')) y.food += adjacentFarms;
    }
    if (civ?.civ === 'canada' && tile.improvement === 'iceHockeyRink') {
      const adjacent = tileNeighbors(state, tile);
      y.culture += adjacent.filter((neighbor) => ['tundra', 'snow'].includes(neighbor.terrain)).length;
      if (civ.civics.includes('professionalSports')) {
        y.food += 2;
        y.production += 2;
      }
      if (adjacent.some((neighbor) => neighbor.district?.complete && !neighbor.district.pillaged &&
        neighbor.district.buildings.includes('stadium') && !neighbor.district.pillagedBuildings?.includes('stadium'))) y.culture += 4;
    }
    if (civ && tile.improvement === 'fishingBoats') {
      if (hasTech(civ, 'cartography')) y.gold += 2;
      if (hasTech(civ, 'plastics')) y.food += 1;
      if (hasCivic(civ, 'colonialism')) y.production += 1;
      y.production += tileNeighbors(state, tile).filter((neighbor) => neighbor.improvement === 'seastead' && !neighbor.improvementPillaged).length;
      const adjacentFishery = tileNeighbors(state, tile).some((neighbor) => neighbor.improvement === 'fishery' && !neighbor.improvementPillaged);
      if (adjacentFishery) {
        y.food += 2;
        if (tile.cityId !== undefined && hasGovernorPromotion(state, tile.cityId, 'liang', 'aquaculture')) y.production += 1;
      }
    }
    if (tile.improvement === 'fishery') {
      y.food += tileNeighbors(state, tile).filter((neighbor) => !!neighbor.resource && isWater(neighbor) &&
        RESOURCE_BY_ID[neighbor.resource]?.improvement === 'fishingBoats').length;
      if (tile.cityId !== undefined && hasGovernorPromotion(state, tile.cityId, 'liang', 'aquaculture')) y.production += 1;
    }
    if (tile.improvement === 'cityPark' && tile.cityId !== undefined &&
        hasGovernorPromotion(state, tile.cityId, 'liang', 'parksAndRecreation')) y.culture += 3;
    if (civ && tile.improvement === 'mine') {
      if (hasTech(civ, 'apprenticeship')) y.production += 1;
      if (hasTech(civ, 'industrialization')) y.production += 1;
      if (hasTech(civ, 'smartMaterials')) y.production += 1;
    }
    if (civ && tile.improvement === 'quarry') {
      if (hasTech(civ, 'rocketry')) y.production += 1;
      if (gameHasExpansion(state, 'gatheringStorm')) {
        if (hasTech(civ, 'gunpowder')) y.production += 1;
      } else if (hasTech(civ, 'banking')) {
        y.gold += 1;
      }
    }
    if (civ && tile.improvement === 'pasture') {
      if (hasTech(civ, 'stirrups')) y.food += 1;
      if (hasTech(civ, 'replaceableParts')) y.production += 1;
      if (hasTech(civ, 'robotics')) {
        if (gameHasExpansion(state, 'gatheringStorm')) y.food += 1;
        else y.production += 1;
      }
    }
    if (civ && tile.improvement === 'plantation') {
      if (hasCivic(civ, 'feudalism')) y.food += 1;
      if (hasTech(civ, 'scientificTheory')) y.food += 1;
      if (hasCivic(civ, 'globalization')) y.gold += 2;
    }
    if (civ && tile.improvement === 'camp') {
      if (hasCivic(civ, 'mercantilism')) {
        y.production += 1;
        y.food += 1;
      }
      if (hasTech(civ, 'syntheticMaterials')) y.gold += 1;
    }
    if (civ && tile.improvement === 'lumberMill') {
      if (gameHasExpansion(state, 'gatheringStorm')) {
        // The GS rework replaces the old River bonus with +2 base Production.
        y.production += 1;
        if (hasTech(civ, 'cybernetics')) y.production += 1;
      } else if (tileNeighbors(state, tile).some((neighbor) => riverBetween(tile, neighbor))) {
        y.production += 1;
      }
      if (hasTech(civ, 'steel')) y.production += 1;
    }
  }
  if (tile.cityId !== undefined && tile.terrain === 'desert' && tile.feature !== 'floodplains' &&
    state.tiles.some((wonderTile) => wonderTile.owner === tile.owner && wonderTile.cityId === tile.cityId && wonderTile.wonder === 'petra')) {
    y.food += 2;
    y.gold += 2;
    y.production += 1;
  }
  if (tile.cityId !== undefined && tile.feature === 'rainforest' &&
    state.tiles.some((wonderTile) => wonderTile.owner === tile.owner && wonderTile.cityId === tile.cityId && wonderTile.wonder === 'chichenItza')) {
    y.culture += 2;
    y.production += 1;
  }
  if (tile.cityId !== undefined && (tile.improvement === 'mine' || tile.improvement === 'quarry') &&
    !tile.improvementPillaged && state.tiles.some((wonderTile) =>
      wonderTile.owner === tile.owner && wonderTile.cityId === tile.cityId && wonderTile.wonder === 'ruhrValley')) {
    y.production += 1;
  }
  if (tile.naturalWonder) {
    const nw = NATURAL_WONDER_BY_ID[tile.naturalWonder];
    if (nw) addYields(y, nw.yields);
    if (tile.naturalWonder === 'eyeSahara' && ['atomic', 'information', 'future'].includes(state.worldEra)) {
      y.production += 1;
      y.science += 3;
    }
  }
  const adjacentNaturalWonderTiles = tileNeighbors(state, tile).filter((neighbor) => !!neighbor.naturalWonder);
  if (adjacentNaturalWonderTiles.some((neighbor) => neighbor.naturalWonder === 'kilimanjaro')) y.food += 2;
  if (!tile.naturalWonder) {
    y.science += adjacentNaturalWonderTiles.filter((neighbor) => neighbor.naturalWonder === 'galapagos').length * 2;
    y.food += adjacentNaturalWonderTiles.filter((neighbor) => neighbor.naturalWonder === 'yosemite').length;
    y.gold += adjacentNaturalWonderTiles.filter((neighbor) => neighbor.naturalWonder === 'yosemite' || neighbor.naturalWonder === 'delicateArch').length;
    y.science += adjacentNaturalWonderTiles.filter((neighbor) => neighbor.naturalWonder === 'yosemite').length;
    y.faith += adjacentNaturalWonderTiles.filter((neighbor) => neighbor.naturalWonder === 'delicateArch').length * 2;
    y.faith += adjacentNaturalWonderTiles.filter((neighbor) => neighbor.naturalWonder === 'everest').length;
    y.faith += adjacentNaturalWonderTiles.filter((neighbor) => neighbor.naturalWonder === 'mountRoraima').length;
    y.science += adjacentNaturalWonderTiles.filter((neighbor) => neighbor.naturalWonder === 'mountRoraima').length;
    y.culture += adjacentNaturalWonderTiles.filter((neighbor) => neighbor.naturalWonder === 'matterhorn').length;
    y.faith += adjacentNaturalWonderTiles.filter((neighbor) => neighbor.naturalWonder === 'uluru').length * 2;
    y.culture += adjacentNaturalWonderTiles.filter((neighbor) => neighbor.naturalWonder === 'uluru').length * 2;
    y.culture += adjacentNaturalWonderTiles.filter((neighbor) => neighbor.naturalWonder === 'tsingy').length;
    y.science += adjacentNaturalWonderTiles.filter((neighbor) => neighbor.naturalWonder === 'tsingy').length;
  }
  if (adjacentNaturalWonderTiles.some((neighbor) => neighbor.naturalWonder === 'torres')) {
    // Torres doubles base terrain yield; do not double features, resources,
    // improvements, or yields from a second adjacent Torres tile.
    addYields(y, terrain?.yields);
    if (tile.hills) y.production += 1;
  }
  if (civ?.pantheon === 'godOfTheOpenSky' && tile.improvement === 'pasture' && !tile.improvementPillaged) {
    y.culture += 1;
  }
  if (civ?.pantheon === 'stoneCircles' && tile.improvement === 'quarry' && !tile.improvementPillaged) {
    y.faith += 2;
  }
  if (civ?.pantheon === 'godOfTheSea' && tile.improvement === 'fishingBoats' && !tile.improvementPillaged) {
    y.production += 1;
  }
  if (civ?.pantheon === 'earthGoddess') {
    const appeal = appealLevel(tileAppeal(state, tile));
    if (appeal === 'breathtaking' || (!gameHasExpansion(state, 'gatheringStorm') && appeal === 'charming')) y.faith += 1;
  }
  if (gameHasExpansion(state, 'gatheringStorm') && civ?.pantheon === 'fireGoddess' &&
      ['volcanicSoil', 'geothermalFissure'].includes(tile.feature ?? '')) y.faith += 2;
  if (civ?.pantheon === 'goddessOfFestivals' && tile.improvement === 'plantation' && !tile.improvementPillaged) {
    if (gameHasExpansion(state, 'gatheringStorm')) {
      y.culture += 1;
    } else if (['wine', 'incense', 'cocoa', 'tobacco', 'coffee', 'tea'].includes(tile.resource ?? '')) {
      y.food += 1;
    }
  }
  if (civ?.pantheon === 'goddessOfTheHunt' && tile.improvement === 'camp' && !tile.improvementPillaged) {
    y.food += 1;
    if (gameHasExpansion(state, 'gatheringStorm')) y.production += 1;
  }
  if (civ && tile.owner === civ.id && !tile.improvement) {
    const appeal = tileAppeal(state, tile);
    if (appeal >= 2) {
      for (const preserve of tileNeighbors(state, tile)) {
        const district = preserve.district;
        if (!district?.complete || district.pillaged || (DISTRICT_BY_ID[district.type]?.replaces ?? district.type) !== 'preserve') continue;
        if (district.buildings.includes('grove') && !district.pillagedBuildings?.includes('grove')) {
          if (appeal >= 4) {
            y.food += 2;
            y.faith += 2;
            y.culture += 2;
          } else {
            y.food += 1;
            y.faith += 1;
          }
        }
        if (district.buildings.includes('sanctuary') && !district.pillagedBuildings?.includes('sanctuary')) {
          if (appeal >= 4) {
            y.science += 2;
            y.gold += 2;
            y.production += 2;
          } else {
            y.science += 1;
            y.gold += 1;
          }
        }
      }
    }
  }
  if (civ?.pantheon === 'godOfCraftsmen' && tile.resource && RESOURCE_BY_ID[tile.resource]?.kind === 'strategic' &&
      tile.improvement && !tile.improvementPillaged) {
    if (gameHasExpansion(state, 'gatheringStorm')) {
      y.production += 1;
      y.faith += 1;
    } else if (tile.improvement === 'mine') {
      y.production += 1;
    }
  }
  if (civ?.pantheon === 'religiousIdols' && tile.improvement === 'mine' && !tile.improvementPillaged && tile.resource &&
      ['bonus', 'luxury'].includes(RESOURCE_BY_ID[tile.resource]?.kind ?? '')) y.faith += 2;
  if (civ?.pantheon === 'ladyOfTheReeds' && (
    tile.feature === 'marsh' || tile.feature === 'oasis' || (tile.terrain === 'desert' && tile.feature === 'floodplains')
  )) {
    y.production += gameHasExpansion(state, 'gatheringStorm') ? 2 : 1;
  }
  if (tile.cityId && civ && ((tile.terrain === 'coast' && tile.resource) || tile.feature === 'reef' ||
      gameHasExpansion(state, 'riseAndFall') && hasCivic(civ, 'culturalHeritage') && tile.antiquitySite?.kind === 'shipwreck') &&
    state.tiles.some((source) => source.cityId === tile.cityId && source.district?.complete && !source.district.pillaged &&
      (source.district.type === 'waterPark' || DISTRICT_BY_ID[source.district.type]?.replaces === 'waterPark') &&
      source.district.buildings.includes('aquarium') && !source.district.pillagedBuildings?.includes('aquarium'))) {
    y.science += 1;
  }
  const droughtFeatureAvoidsFoodLoss = ['forest', 'rainforest', 'marsh'].includes(tile.feature ?? '');
  if ((tile.droughtTurns ?? 0) > 0 && !droughtFeatureAvoidsFoodLoss) {
    const droughtCity = tile.cityId === undefined ? undefined : state.cities.find((entry) =>
      entry.id === tile.cityId && entry.owner === tile.owner);
    const protectedFromFoodLoss = !!droughtCity && state.tiles.some((candidate) =>
      candidate.cityId === droughtCity.id && ((candidate.improvement === 'stepwell' && !candidate.improvementPillaged) ||
        candidate.district?.complete && !candidate.district.pillaged &&
          ['aqueduct', 'dam', 'bath'].includes(candidate.district.type)
      ));
    if (!protectedFromFoodLoss) y.food -= 1;
  }
  if (tile.district || tile.wonder) {
    // Districts and wonders replace the terrain/improvement yields. A citizen
    // working a completed district still receives that district's per-citizen yield.
    const workedDistrictYields = emptyYields();
    if (tile.district?.complete && !tile.district.pillaged) {
      const baseDistrict = DISTRICT_BY_ID[tile.district.type]?.replaces ?? tile.district.type;
      addYields(workedDistrictYields, DISTRICT_BY_ID[baseDistrict]?.citizenYields);
    }
    return workedDistrictYields;
  }
  return y;
}

export function tileYieldScore(y: Yields): number {
  return y.food * 2.4 + y.production * 2.1 + y.gold * 0.6 + y.science * 1.3 + y.culture * 1.0 + y.faith * 0.6;
}

export function districtAdjacencyYields(state: GameState, city: City, tile: Tile): Yields {
  const y = emptyYields();
  if (!tile.district || tile.district.pillaged) return y;
  const gatheringStorm = gameHasExpansion(state, 'gatheringStorm');
  const type = tile.district.type;
  const adj = tileNeighbors(state, tile);
  let mountains = 0;
  let forests = 0;
  let rainforest = 0;
  let districts = 0;
  let wonders = 0;
  let naturalWonders = 0;
  let barrierReefTiles = 0;
  let reefs = 0;
  let pamukkaleTiles = 0;
  let mines = 0;
  let quarries = 0;
  let plantations = 0;
  let farms = 0;
  let lumberMills = 0;
  let strategicResources = 0;
  let seaResources = 0;
  let adjacentCoastOrLake = 0;
  let adjacentResources = 0;
  let adjacentCommercialHubs = 0;
  let adjacentWaterWorks = 0;
  let adjacentBaths = 0;
  let adjacentGovernmentPlazas = 0;
  let entertainmentDistricts = 0;
  const riverTiles = adj.filter((neighbor) => riverBetween(tile, neighbor)).length;
  const adjacencyOwner = getCiv(state, city.owner);
  let harborAdj = false;
  let cityCenterAdj = false;
  const plannedDistricts = new Map<string, DistrictType>();
  for (const neighborCity of state.cities) {
    for (const order of neighborCity.production) {
      if (order.kind === 'district' && order.q !== undefined && order.r !== undefined) {
        plannedDistricts.set(`${order.q},${order.r}`, order.id as DistrictType);
      }
    }
  }
  for (const n of adj) {
    if (n.terrain === 'mountain') mountains++;
    if (n.terrain === 'coast' || n.terrain === 'lake') adjacentCoastOrLake++;
    if (n.feature === 'forest') forests++;
    if (n.feature === 'rainforest') rainforest++;
    // Completed, unpillaged districts and districts under construction count;
    // a pillaged district supplies no adjacency, and its tile cannot hold a
    // second queued district.
    const adjacentDistrictType = n.district
      ? n.district.pillaged ? undefined : n.district.type
      : plannedDistricts.get(`${n.q},${n.r}`);
    // The City Center is a district for adjacency counting, even though it
    // does not use the ordinary `tile.district` representation.
    const adjacentCityCenter = state.cities.some((candidate) => candidate.q === n.q && candidate.r === n.r);
    if (adjacentDistrictType || adjacentCityCenter) districts++;
    if (n.wonder) wonders++;
    if (n.naturalWonder) naturalWonders++;
    if (n.naturalWonder === 'barrierReef') barrierReefTiles++;
    if (n.feature === 'reef') reefs++;
    if (n.naturalWonder === 'pamukkale') pamukkaleTiles++;
    if (n.improvement === 'mine' && !n.improvementPillaged) mines++;
    if (n.improvement === 'quarry' && !n.improvementPillaged) quarries++;
    if (n.improvement === 'plantation' && !n.improvementPillaged) plantations++;
    if (n.improvement === 'farm' && !n.improvementPillaged) farms++;
    if (n.improvement === 'lumberMill' && !n.improvementPillaged) lumberMills++;
    const adjacentResource = n.resource ? RESOURCE_BY_ID[n.resource] : undefined;
    const resourceRevealed = !!adjacentResource &&
      (!adjacentResource.revealTech || !!adjacencyOwner && hasTech(adjacencyOwner, adjacentResource.revealTech));
    if (resourceRevealed && adjacentResource?.kind === 'strategic') strategicResources++;
    if (resourceRevealed && isWater(n)) seaResources++;
    if (resourceRevealed) adjacentResources++;
    const adjacentType = adjacentDistrictType
      ? DISTRICT_BY_ID[adjacentDistrictType]?.replaces ?? adjacentDistrictType
      : undefined;
    if (adjacentType === 'commercialHub') adjacentCommercialHubs++;
    if (adjacentDistrictType && ['aqueduct', 'dam', 'canal'].includes(adjacentDistrictType)) adjacentWaterWorks++;
    if (adjacentDistrictType === 'bath') adjacentBaths++;
    if (String(adjacentType) === 'governmentPlaza') adjacentGovernmentPlazas++;
    if (adjacentDistrictType && (adjacentDistrictType === 'entertainmentComplex' ||
      DISTRICT_BY_ID[adjacentDistrictType]?.replaces === 'entertainmentComplex' || adjacentDistrictType === 'waterPark' ||
      DISTRICT_BY_ID[adjacentDistrictType]?.replaces === 'waterPark')) entertainmentDistricts++;
    if (adjacentDistrictType &&
        (adjacentDistrictType === 'harbor' || DISTRICT_BY_ID[adjacentDistrictType]?.replaces === 'harbor')) harborAdj = true;
    if (adjacentCityCenter) cityCenterAdj = true;
  }
  // Meiji replaces the normal +0.5 per adjacent district with +1; it is not
  // an extra +1 stacked on top of the normal adjacency.
  const districtAdjacencyBonus = adjacencyOwner?.civ === 'gaul' ? 0 :
    adjacencyOwner?.civ === 'japan' ? districts : Math.floor(districts / 2);
  const holySiteDistrictAdjacency = adjacencyOwner?.civ === 'gaul' ? 0 :
    adjacencyOwner?.civ === 'poland' && adjacencyOwner.leader === 'Jadwiga' && type === 'holySite' ? districts : districtAdjacencyBonus;
  // District-specific adjacency only. The shared Government Plaza +1 is
  // applied once after this switch so replacement districts cannot double it.
  switch (type) {
    case 'campus':
      // Amazon replaces (rather than stacks with) the ordinary Campus
      // Rainforest +0.5 adjacency, granting +1 per tile instead.
      y.science += mountains + (adjacencyOwner?.civ === 'brazil' ? 0 : Math.floor(rainforest / 2)) + barrierReefTiles * 2 +
        (gameHasExpansion(state, 'riseAndFall') ? reefs * 2 : 0) +
        (gatheringStorm ? adj.filter((neighbor) => neighbor.feature === 'geothermalFissure').length * 2 : 0) +
        districtAdjacencyBonus;
      break;
    case 'observatory':
      y.science += plantations * 2 +
        (adjacencyOwner && hasCivic(adjacencyOwner, 'feudalism') ? farms : Math.floor(farms / 2)) +
        districtAdjacencyBonus +
        barrierReefTiles * 2;
      break;
    case 'seowon':
      y.science -= districts;
      break;
    case 'holySite':
    case 'lavra':
      const staveChurchWoodsAdjacency = type === 'holySite' && adjacencyOwner?.civ === 'norway' &&
        cityBuildings(state, city).includes('staveChurch') ? forests : 0;
      y.faith += mountains + Math.floor(forests / 2) + staveChurchWoodsAdjacency +
        naturalWonders * 2 + holySiteDistrictAdjacency;
      if (adjacencyOwner?.leaderVariantId === 'theodora') y.faith += farms;
      if (type === 'holySite' && adjacencyOwner?.civ === 'poland' && adjacencyOwner.leader === 'Jadwiga') {
        // Jadwiga upgrades the normal +0.5 Faith per district to +1.
        // The replacement above already applies the full per-district amount.
      }
      {
        const owner = getCiv(state, city.owner);
        if (owner?.pantheon === 'desertFolklore') y.faith += adj.filter((neighbor) => neighbor.terrain === 'desert').length;
        if (owner?.pantheon === 'danceOfTheAurora') y.faith += adj.filter((neighbor) => neighbor.terrain === 'tundra').length;
        if (owner?.pantheon === 'sacredPath') y.faith += rainforest;
      }
      break;
    case 'hippodrome':
      if (adjacencyOwner?.leaderVariantId === 'theodora') y.faith += farms;
      break;
    case 'commercialHub':
      y.gold += riverTiles * 2;
      if (harborAdj) y.gold += 2;
      y.gold += districtAdjacencyBonus;
      break;
    case 'suguba':
      y.gold += riverTiles * 2 + (harborAdj ? 2 : 0) + districtAdjacencyBonus +
        adj.filter((neighbor) => !!neighbor.district && (neighbor.district.type === 'holySite' ||
          DISTRICT_BY_ID[neighbor.district.type]?.replaces === 'holySite')).length * 2;
      break;
    case 'theaterSquare': {
      const adjacency = wonders * 2 + entertainmentDistricts * 2 + districtAdjacencyBonus;
      y.culture += adjacency;
      break;
    }
    case 'acropolis':
      // The City Center is already included in `districts`; its special +1
      // stacks with the Acropolis's +1-per-adjacent-district bonus.
      // Acropolis also receives its named +2 adjacency from Wonders and
      // Entertainment Complexes/Water Parks. The shared natural-wonder
      // handler below supplies Pamukkale's +2 for Theater Square replacements.
      // The shared Government Plaza handler below adds its distinct +1.
      y.culture += districts + (cityCenterAdj ? 1 : 0) + wonders * 2 +
        entertainmentDistricts * 2;
      break;
    case 'industrialZone':
      y.production += quarries + districtAdjacencyBonus + (gatheringStorm
        ? strategicResources + Math.floor(mines / 2) + Math.floor(lumberMills / 2) + (adjacentWaterWorks + adjacentBaths) * 2
        : mines);
      break;
    case 'hansa':
      y.production += adjacentResources + adjacentCommercialHubs * 2 + districtAdjacencyBonus +
        (gameHasExpansion(state, 'gatheringStorm') ? (adjacentWaterWorks + adjacentBaths) * 2 : 0);
      break;
    case 'oppidum':
      y.production += (quarries + strategicResources) * 2;
      break;
    case 'thanh':
      y.culture += districts * 2;
      break;
    case 'harbor':
    case 'royalDockyard':
      y.gold += seaResources + districtAdjacencyBonus;
      if (cityCenterAdj) y.gold += 2;
      if (type === 'royalDockyard') {
        const capital = state.cities.find((candidate) => candidate.owner === city.owner && candidate.isCapital);
        const capitalTile = capital ? getTile(state, capital.q, capital.r) : undefined;
        // The foreign-continent Dockyard bonus is an adjacency yield, so
        // Harbor adjacency policy cards also modify it.
        if (capitalTile && tile.continent !== capitalTile.continent) y.gold += 2;
      }
      break;
    default:
      break;
  }
  // Dutch Grote Rivieren: rivers give these three districts a Major (+2)
  // adjacency bonus. Preserve their ordinary adjacency bonuses as well.
  if (adjacencyOwner?.civ === 'netherlands' && riverTiles > 0 &&
      ['campus', 'theaterSquare', 'industrialZone'].includes(DISTRICT_BY_ID[type]?.replaces ?? type)) {
    if ((DISTRICT_BY_ID[type]?.replaces ?? type) === 'campus') y.science += 2;
    else if ((DISTRICT_BY_ID[type]?.replaces ?? type) === 'theaterSquare') y.culture += 2;
    else y.production += 2;
  }
  if (adjacencyOwner?.civ === 'khmer' && (type === 'holySite' || DISTRICT_BY_ID[type]?.replaces === 'holySite')) {
    y.faith += riverTiles * 2;
  }
  if (adjacencyOwner?.civ === 'indonesia' && adjacentCoastOrLake > 0) {
    const coastalAdjacency = Math.floor(adjacentCoastOrLake / 2);
    const baseType = DISTRICT_BY_ID[type]?.replaces ?? type;
    if (baseType === 'campus') y.science += coastalAdjacency;
    else if (baseType === 'holySite') y.faith += coastalAdjacency;
    else if (baseType === 'industrialZone') y.production += coastalAdjacency;
    else if (baseType === 'theaterSquare') y.culture += coastalAdjacency;
  }
  if (adjacencyOwner?.civ === 'gaul' && mines > 0) {
    const bonus = Math.floor(mines / 2);
    const baseType = DISTRICT_BY_ID[type]?.replaces ?? type;
    if (baseType === 'campus') y.science += bonus;
    else if (baseType === 'holySite') y.faith += bonus;
    else if (baseType === 'commercialHub' || baseType === 'harbor') y.gold += bonus;
    else if (baseType === 'theaterSquare') y.culture += bonus;
    else if (baseType === 'industrialZone') y.production += bonus;
  }
  const adjacentPamukkaleTiles = adj.filter((neighbor) => neighbor.naturalWonder === 'pamukkale').length;
  const baseTypeForWonderBonus = DISTRICT_BY_ID[type]?.replaces ?? type;
  if (type === 'campus' || type === 'observatory') y.science += adjacentPamukkaleTiles * 2;
  else if (baseTypeForWonderBonus === 'theaterSquare') y.culture += adjacentPamukkaleTiles * 2;
  else if (baseTypeForWonderBonus === 'commercialHub') y.gold += adjacentPamukkaleTiles * 2;
  else if (baseTypeForWonderBonus === 'holySite') y.faith += adjacentPamukkaleTiles;
  // The Government Plaza adds +1 to the adjacency bonus of every adjacent
  // district. Its own tile still participates in each district's normal rule.
  if (adjacentGovernmentPlazas > 0) {
    const baseType = DISTRICT_BY_ID[type]?.replaces ?? type;
    if (baseType === 'campus') y.science += 1;
    else if (baseType === 'holySite') y.faith += 1;
    else if (baseType === 'commercialHub') y.gold += 1;
    else if (baseType === 'theaterSquare') y.culture += 1;
    else if (baseType === 'industrialZone' || baseType === 'hansa') y.production += 1;
    else if (baseType === 'harbor') y.gold += 1;
  }
  const owner = getCiv(state, city.owner);
  if (owner && ['commercialHub', 'theaterSquare', 'industrialZone'].includes(DISTRICT_BY_ID[type]?.replaces ?? type) &&
    state.tiles.some((wonderTile) => wonderTile.owner === owner.id && wonderTile.wonder === 'machuPicchu')) {
    // Machu Picchu grants the standard +1-per-Mountain adjacency to these
    // district classes throughout the owner's empire.
    if ((DISTRICT_BY_ID[type]?.replaces ?? type) === 'commercialHub') y.gold += mountains;
    else if ((DISTRICT_BY_ID[type]?.replaces ?? type) === 'theaterSquare') y.culture += mountains;
    else y.production += mountains;
  }
  if (owner?.civ === 'brazil' && ['campus', 'commercialHub', 'holySite', 'lavra', 'theaterSquare'].includes(type)) {
    if (type === 'campus') y.science += rainforest;
    else if (type === 'commercialHub') y.gold += rainforest;
    else if (type === 'holySite' || type === 'lavra') y.faith += rainforest;
    else y.culture += rainforest;
  }
  if (owner && goldenAgeDedicationApplies(owner, 'freeInquiry') && (type === 'commercialHub' || type === 'harbor' ||
      DISTRICT_BY_ID[type]?.replaces === 'commercialHub' || DISTRICT_BY_ID[type]?.replaces === 'harbor')) y.science += y.gold;
  const baseType = DISTRICT_BY_ID[type]?.replaces ?? type;
  if (owner?.civ === 'australia' &&
      ['campus', 'commercialHub', 'holySite', 'theaterSquare'].includes(baseType)) {
    const appeal = tileAppeal(state, tile);
    const appealAdjacency = appeal >= 4 ? 3 : appeal >= 2 ? 1 : 0;
    if (baseType === 'campus') y.science += appealAdjacency;
    else if (baseType === 'commercialHub') y.gold += appealAdjacency;
    else if (baseType === 'holySite') y.faith += appealAdjacency;
    else y.culture += appealAdjacency;
  }
  // Scripture doubles the complete Holy Site adjacency after civ, Wonder and
  // Government Plaza bonuses have all contributed to that adjacency.
  if (hasActivePolicy(owner, 'scripture') && baseType === 'holySite') y.faith *= 2;
  // Metanoia copies the final Holy Site adjacency bonus. Scripture therefore
  // increases Theodora's Culture as well as the Faith adjacency.
  if (owner?.leaderVariantId === 'theodora' && baseType === 'holySite') y.culture += y.faith;
  if (gatheringStorm && baseType === 'holySite' &&
      cityFollowerBeliefReligions(state, city).some((religion) => religion.beliefs.includes('workEthic'))) {
    y.production += y.faith;
  }
  if (baseType === 'theaterSquare') {
    const aesthetics = (hasActivePolicy(owner, 'aesthetics') || hasActivePolicy(owner, 'sportsMedia')) ? 100 : 0;
    const vilnius = state.civs.find((cityState) => cityState.isCityState && cityState.civ === 'vilnius');
    const allianceLevel = owner ? Object.values(owner.diplomacy).reduce((highest, relation) =>
      Math.max(highest, highestAllianceLevel(relation)), 0) : 0;
    const vilniusPct = owner && vilnius && hasSuzerainBonus(state, owner.id, vilnius.id) ? allianceLevel * 50 : 0;
    // Adjacency percentage bonuses combine additively. The game rounds down
    // the bonus amount, so odd adjacency values do not create fractional yields.
    y.culture += Math.floor(y.culture * (aesthetics + vilniusPct) / 100);
  }
  if ((hasActivePolicy(owner, 'townCharters') || hasActivePolicy(owner, 'economicUnion')) && baseType === 'commercialHub') y.gold *= 2;
  if ((hasActivePolicy(owner, 'navalInfrastructure') || hasActivePolicy(owner, 'economicUnion')) && baseType === 'harbor') y.gold *= 2;
  if ((hasActivePolicy(owner, 'craftsmen') || hasActivePolicy(owner, 'fiveYearPlan')) && baseType === 'industrialZone') y.production *= 2;
  if ((hasActivePolicy(owner, 'naturalPhilosophy') || hasActivePolicy(owner, 'fiveYearPlan')) && baseType === 'campus') y.science *= 2;
  if (tile.district?.faithAdjacencyScience && baseType === 'holySite') y.science += y.faith;
  return y;
}

/** Preview placement adjacency without committing a district or changing the tile. */
export function previewDistrictAdjacencyYields(state: GameState, city: City, tile: Tile, type: DistrictType): Yields {
  const existing = tile.district;
  tile.district = { type, complete: true, buildings: [] };
  try {
    return districtAdjacencyYields(state, city, tile);
  } finally {
    tile.district = existing;
  }
}

export function cityBuildings(state: GameState, city: City): string[] {
  const out = city.buildings.filter((id) => !cityBuildingIsPillaged(city, id));
  for (const t of state.tiles) {
    if (t.cityId !== city.id || !t.district?.complete || t.district.pillaged) continue;
    for (const b of t.district.buildings) {
      if (!t.district.pillagedBuildings?.includes(b) && !out.includes(b)) out.push(b);
    }
  }
  return out;
}

export function cityBuildingIsPillaged(city: City, buildingId: string): boolean {
  return city.pillagedBuildings?.includes(buildingId) ?? false;
}

/** Tourism from housed Great Works attributed to this city (used by city-specific abilities). */
export function cityHousedGreatWorkTourism(state: GameState, civ: Civ, city: City): number {
  if (city.owner !== civ.id) return 0;
  const works = (state.greatWorks ?? []).filter((work) => work.ownerId === civ.id && work.cityId === city.id);
  const gatheringStormYields = gameHasExpansion(state, 'gatheringStorm');
  const artTourism = gatheringStormYields ? 2 : 3;
  let tourism = works.reduce((sum, work) => {
    const base = work.type === 'writing' ? (gatheringStormYields ? 2 : 4)
      : work.type === 'art' ? artTourism
        : work.type === 'music' ? 4 : work.type === 'artifact' ? 3 : 0;
    return sum + base + (work.tourismBonus ?? 0) +
      (work.type === 'writing' && civ.techs.includes('printing') ? 2 : 0) +
      (work.type === 'art' && hasActivePolicy(civ, 'heritageTourism') ? 2 : 0) +
      (work.type === 'music' && hasActivePolicy(civ, 'satelliteBroadcasts') ? 8 : 0);
  }, 0);
  const artMuseumWorks = works.filter((work) => work.type === 'art' && work.slotSource?.startsWith('building:artMuseum:'))
    .sort((a, b) => (a.slotSource ?? '').localeCompare(b.slotSource ?? ''));
  const artists = new Set<string>();
  for (const work of artMuseumWorks) {
    if (artists.has(work.creatorId)) {
      tourism += 1 - artTourism - (work.tourismBonus ?? 0) - (hasActivePolicy(civ, 'heritageTourism') ? 2 : 0);
    } else artists.add(work.creatorId);
  }
  const artThemed = artMuseumWorks.length === 3 && (civ.civ === 'sweden' ||
    artMuseumWorks.every((work) => !!work.subtype && work.subtype === artMuseumWorks[0].subtype) &&
    new Set(artMuseumWorks.map((work) => work.creatorId)).size === 3);
  if (artThemed) {
    tourism += artMuseumWorks.reduce((sum, work) => sum + artTourism + (work.tourismBonus ?? 0) +
      (hasActivePolicy(civ, 'heritageTourism') ? 2 : 0), 0);
  }
  const artifacts = works.filter((work) => work.type === 'artifact');
  const englishBaseMuseumThemed = civ.civ === 'england' && !gatheringStormYields && artifacts.length === 6;
  const archaeologicalMuseumThemed = artifacts.length === 3 &&
    artifacts.every((work) => work.creatorEra === artifacts[0].creatorEra) &&
    new Set(artifacts.map((work) => work.creatorCivId)).size === 3;
  if (cityBuildings(state, city).includes('archaeologicalMuseum') && (englishBaseMuseumThemed || archaeologicalMuseumThemed)) {
    tourism += artifacts.length * 3;
  }
  return tourism;
}

/** Tourism contributed by this city's improved tiles, before global tourism modifiers. */
export function cityImprovementTourism(state: GameState, civ: Civ, city: City): number {
  const tiles = state.tiles.filter((tile) => tile.owner === civ.id && tile.cityId === city.id &&
    hexDistance(tile.q, tile.r, city.q, city.r) <= 3 &&
    tile.improvement && !tile.improvementPillaged);
  const goldenGateBonus = state.tiles.some((tile) => tile.owner === civ.id && tile.cityId === city.id &&
    tile.wonder === 'goldenGateBridge');
  const hasFlight = hasTech(civ, 'flight');
  const hasCristoRedentor = state.tiles.some((tile) => tile.owner === civ.id && tile.wonder === 'cristoRedentor');
  let tourism = 0;

  for (const tile of tiles) {
    const improvement = tile.improvement!;
    const yields = tileYields(state, tile, civ);
    if (hasFlight) {
      let cultureTourism = ['greatWall', 'sphinx', 'chateau', 'pairidaeza', 'chemamull'].includes(improvement)
        ? yields.culture : 0;
      if (civ.civ === 'gaul' && improvement === 'mine') cultureTourism += yields.culture;
      if (civ.civ === 'scotland' && improvement === 'golfCourse') cultureTourism += yields.culture;
      if (civ.civ === 'indonesia' && improvement === 'kampung') cultureTourism += yields.food;
      if (improvement === 'batey') cultureTourism += yields.culture;

      const faithTourism = ['kurgan', 'colossalHead', 'rockHewnChurch'].includes(improvement) ? yields.faith : 0;
      tourism += cultureTourism + faithTourism;
      if (goldenGateBonus) {
        if (improvement && (
          (IMPROVEMENT_BY_ID[improvement]?.yields?.culture ?? 0) > 0 || improvement === 'greatWall' ||
          improvement === 'iceHockeyRink' || (improvement === 'colossalHead' && civ.civics.includes('humanism')) ||
          (improvement === 'seastead' && tileNeighbors(state, tile).some((neighbor) => neighbor.feature === 'reef'))
        )) tourism += yields.culture;
        if (['kurgan', 'colossalHead', 'rockHewnChurch'].includes(improvement)) tourism += yields.faith;
        if (improvement === 'batey') tourism += yields.culture;
      }
    }
    if (improvement === 'seastead') {
      const reefTourism = tileNeighbors(state, tile).filter((neighbor) => neighbor.feature === 'reef').length;
      tourism += reefTourism * (1 + Number(goldenGateBonus));
    }
    if (civ.civ === 'sweden' && improvement === 'openAirMuseum') {
      tourism += swedishCityCenterTerrainTypeCount(state, civ) * 2;
    }
    if (improvement === 'seasideResort') {
      const resortTourism = Math.max(0, tileAppeal(state, tile));
      tourism += resortTourism * (hasCristoRedentor ? 2 : 1) + (goldenGateBonus ? resortTourism : 0);
    }
  }
  return tourism;
}

function isBuildingPillaged(state: GameState, city: City, buildingId: string): boolean {
  return cityBuildingIsPillaged(city, buildingId) || state.tiles.some((tile) => tile.cityId === city.id &&
    tile.district?.buildings.includes(buildingId) &&
    (tile.district.pillaged || tile.district.pillagedBuildings?.includes(buildingId)));
}

function thermalBathGeothermalBonus(state: GameState, city: City): boolean {
  if (!gameHasExpansion(state, 'gatheringStorm')) return false;
  return cityBuildings(state, city).includes('thermalBath') && state.tiles.some((tile) =>
    tile.cityId === city.id && tile.owner === city.owner && tile.feature === 'geothermalFissure');
}

function regionalThermalBathCovers(state: GameState, target: City): boolean {
  const targetCenter = getTile(state, target.q, target.r);
  if (!targetCenter) return false;
  const regionalRangeBonus = state.civs.some((cityState) => cityState.isCityState && ['mexicoCity', 'toronto'].includes(cityState.civ)
    && hasSuzerainBonus(state, target.owner, cityState.id)) ? 3 : 0;
  return state.tiles.some((tile) => {
    const district = tile.district;
    const sourceCity = tile.cityId === undefined ? undefined : getCity(state, tile.cityId);
    return tile.owner === target.owner && sourceCity?.owner === target.owner &&
      tileDistance(tile, targetCenter) <= 6 + regionalRangeBonus && district?.complete && !district.pillaged &&
      (district.type === 'entertainmentComplex' || DISTRICT_BY_ID[district.type]?.replaces === 'entertainmentComplex') &&
      district.buildings.includes('thermalBath') && !district.pillagedBuildings?.includes('thermalBath');
  });
}

function regionalEntertainmentAmenities(state: GameState, target: City): number {
  const targetCenter = getTile(state, target.q, target.r);
  if (!targetCenter) return 0;
  const regionalRangeBonus = state.civs.some((cityState) => cityState.isCityState && cityState.civ === 'mexicoCity'
    && hasSuzerainBonus(state, target.owner, cityState.id)) ? 3 : 0;
  let total = regionalThermalBathCovers(state, target) ? 2 : 0;
  for (const tile of state.tiles) {
    const wonder = tile.wonder ? WONDER_BY_ID[tile.wonder] : undefined;
    if (tile.owner !== target.owner || !wonder) continue;
    if (wonder.effectRadius && wonder.amenities && tileDistance(tile, targetCenter) <= wonder.effectRadius) total += wonder.amenities;
    if (tile.cityId === target.id && wonder.lakeAmenityPerAdjacentTile) {
      total += tileNeighbors(state, tile).filter((neighbor) => neighbor.terrain === 'lake').length * wonder.lakeAmenityPerAdjacentTile;
    }
  }
  const targetCiv = getCiv(state, target.owner);
  for (const [buildingId, baseAmount] of [['zoo', 1], ['stadium', 1]] as const) {
    const amount = baseAmount + (buildingId === 'stadium' && hasActivePolicy(targetCiv, 'sportsMedia') ? 1 : 0);
    let poweredSource = false;
    let unpoweredSource = false;
    const inRange = state.tiles.some((tile) => {
      const district = tile.district;
      if (!district?.complete || district.pillaged || (district.type !== 'entertainmentComplex' &&
        DISTRICT_BY_ID[district.type]?.replaces !== 'entertainmentComplex') || !district.buildings.includes(buildingId) || district.pillagedBuildings?.includes(buildingId)) return false;
      const sourceCity = state.cities.find((city) => city.id === tile.cityId);
      const inCoverage = sourceCity?.owner === target.owner && tileDistance(tile, targetCenter) <= 6 + regionalRangeBonus +
        (state.civs.some((cityState) => cityState.isCityState && cityState.civ === 'toronto' && hasSuzerainBonus(state, target.owner, cityState.id)) ? 3 : 0);
      if (buildingId === 'stadium' && inCoverage) {
        if (sourceCity?.powered) poweredSource = true;
        else unpoweredSource = true;
      }
      return inCoverage;
    });
    if (inRange) total += amount + (poweredSource ? 2 : unpoweredSource ? Math.floor(2 / 3) : 0);
  }
  // Water Park regional amenities apply once per destination city, regardless
  // of how many qualifying Parks/buildings cover its City Center.
  for (const [buildingId, amount] of [['ferrisWheel', 2], ['aquarium', 1], ['aquaticsCenter', 1]] as const) {
    let poweredSource = false;
    let unpoweredSource = false;
    const inRange = state.tiles.some((tile) => {
      const district = tile.district;
      if (!district?.complete || district.pillaged || (district.type !== 'waterPark' &&
        DISTRICT_BY_ID[district.type]?.replaces !== 'waterPark') || !district.buildings.includes(buildingId) || district.pillagedBuildings?.includes(buildingId)) return false;
      const sourceCity = state.cities.find((city) => city.id === tile.cityId);
      const inCoverage = sourceCity?.owner === target.owner && tileDistance(tile, targetCenter) <= 9 + regionalRangeBonus;
      if (buildingId === 'aquaticsCenter' && inCoverage) {
        if (sourceCity?.powered) poweredSource = true;
        else unpoweredSource = true;
      }
      return inCoverage;
    });
    if (inRange) total += amount + (poweredSource ? 2 : unpoweredSource ? Math.floor(2 / 3) : 0);
  }
  return total;
}

function empireWonderAmenities(state: GameState, city: City): number {
  return state.tiles.reduce((sum, tile) => {
    if (tile.owner !== city.owner || !tile.wonder) return sum;
    const wonder = WONDER_BY_ID[tile.wonder];
    return sum + (wonder?.amenitiesEmpireWide ? wonder.amenities ?? 0 : 0);
  }, 0);
}

function pantheonRiverGoddessApplies(state: GameState, city: City): boolean {
  const civ = getCiv(state, city.owner);
  if (civ?.pantheon !== 'riverGoddess') return false;
  return state.tiles.some((tile) => tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged &&
    (tile.district.type === 'holySite' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'holySite')
    && tileNeighbors(state, tile).some((neighbor) => riverBetween(tile, neighbor)));
}

function isRegionalEntertainmentBuilding(id: string): boolean {
  return id === 'zoo' || id === 'stadium' || id === 'ferrisWheel' || id === 'aquarium' || id === 'aquaticsCenter';
}

function pamukkaleAmenities(state: GameState, city: City): number {
  const ownedTiles = state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === city.owner && tile.naturalWonder === 'pamukkale');
  if (!ownedTiles.length) return 0;
  const adjacentEntertainment = ownedTiles.some((wonderTile) => tileNeighbors(state, wonderTile).some((neighbor) => {
    const type = neighbor.district?.type;
    return !!type && neighbor.district?.complete && (type === 'entertainmentComplex' || DISTRICT_BY_ID[type]?.replaces === 'entertainmentComplex');
  }));
  return 1 + (adjacentEntertainment ? 1 : 0);
}

function templeOfArtemisAmenities(state: GameState, city: City): number {
  const wonders = state.tiles.filter((tile) => tile.owner === city.owner && tile.cityId === city.id && tile.wonder === 'templeOfArtemis');
  if (!wonders.length) return 0;
  return state.tiles.filter((tile) => ['camp', 'pasture', 'plantation'].includes(tile.improvement ?? '') && !tile.improvementPillaged &&
    wonders.some((wonder) => tileDistance(tile, wonder) <= 4)).length;
}

function cityParkAmenities(state: GameState, city: City): number {
  return state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === city.owner &&
    tile.improvement === 'cityPark' && !tile.improvementPillaged &&
    (tile.river || tileNeighbors(state, tile).some((neighbor) => ['coast', 'lake'].includes(neighbor.terrain) || riverBetween(tile, neighbor)))).length;
}

function improvementAmenities(state: GameState, city: City): number {
  return state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === city.owner &&
    tile.improvement && !tile.improvementPillaged)
    .reduce((sum, tile) => sum + (IMPROVEMENT_BY_ID[tile.improvement!]?.amenities ?? 0) +
      (tile.improvement === 'golfCourse' && gameHasExpansion(state, 'gatheringStorm') ? 1 : 0), 0);
}

function indonesiaEntertainmentAmenities(state: GameState, city: City): number {
  if (getCiv(state, city.owner)?.civ !== 'indonesia') return 0;
  return state.tiles.filter((tile) => tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged &&
    (tile.district.type === 'entertainmentComplex' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'entertainmentComplex') &&
    tileNeighbors(state, tile).some((neighbor) => neighbor.terrain === 'coast' || neighbor.terrain === 'lake')).length;
}

function mayaAdjacentLuxuryAmenities(state: GameState, city: City): number {
  if (getCiv(state, city.owner)?.civ !== 'maya') return 0;
  const center = getTile(state, city.q, city.r);
  if (!center) return 0;
  // Mayab grants this on settling, so adjacency does not require ownership,
  // an improvement, or the luxury's reveal technology.
  return tileNeighbors(state, center).filter((tile) =>
    !!tile.resource && RESOURCE_BY_ID[tile.resource]?.kind === 'luxury',
  ).length;
}

function tokugawaCapitalAuraApplies(state: GameState, city: City): boolean {
  const owner = getCiv(state, city.owner);
  if (owner?.civ !== 'japan' || owner.leaderVariantId !== 'tokugawa') return false;
  const capital = state.cities.find((candidate) => candidate.owner === owner.id && candidate.isCapital);
  return !!capital && hexDistance(capital.q, capital.r, city.q, city.r) <= 6;
}

function baseCityAmenities(state: GameState, city: City): number {
  const civ = getCiv(state, city.owner);
  let amenities = city.isCapital ? (gameHasExpansion(state, 'gatheringStorm') ? 2 : 1) : 0;
  if (tokugawaCapitalAuraApplies(state, city)) amenities += 4;
  amenities += mayaAdjacentLuxuryAmenities(state, city);
  amenities += pamukkaleAmenities(state, city) + templeOfArtemisAmenities(state, city);
  amenities += cityParkAmenities(state, city);
  amenities += indonesiaEntertainmentAmenities(state, city);
  amenities += improvementAmenities(state, city);
  if (thermalBathGeothermalBonus(state, city)) amenities += 2;
  amenities += state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === city.owner &&
    tile.improvement === 'skiResort' && !tile.improvementPillaged).length;
  const cahokiaMounds = state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === city.owner &&
    tile.improvement === 'cahokiaMound' && !tile.improvementPillaged).length;
  amenities += Math.min(1, cahokiaMounds);
  if (civ && hasCivic(civ, 'naturalHistory')) {
    amenities += Math.min(1, Math.max(0, cahokiaMounds - 1));
  }
  let districtCount = 0;
  let specialtyDistricts = 0;
  for (const tile of state.tiles) {
    if (tile.cityId !== city.id) continue;
    if (tile.district?.complete) {
      districtCount++;
      if (isSpecialtyDistrict(tile.district.type)) specialtyDistricts++;
      if (!tile.district.pillaged) {
        amenities += DISTRICT_BY_ID[tile.district.type]?.amenities ?? 0;
        if (civ?.civ === 'khmer' &&
            (tile.district.type === 'aqueduct' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'aqueduct')) {
          // Keep the luxury-allocation baseline aligned with final city stats;
          // Grand Barays grants its Aqueduct Amenity before luxuries are assigned.
          amenities += 1;
        }
        if (civ?.leaderVariantId === 'abrahamLincoln' &&
            (tile.district.type === 'industrialZone' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'industrialZone')) amenities += 2;
        amenities += tile.district.greatPersonAmenitiesBonus ?? 0;
        if (hasGovernorPromotion(state, city.id, 'liang', 'waterWorks') &&
            ['canal', 'dam'].includes(tile.district.type)) amenities += 1;
        if (gameHasExpansion(state, 'gatheringStorm') &&
            (tile.district.type === 'aqueduct' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'aqueduct') &&
            tileNeighbors(state, tile).some((neighbor) => neighbor.feature === 'geothermalFissure')) {
          amenities += 1;
        }
      }
    }
    if (tile.wonder) {
      const wonder = WONDER_BY_ID[tile.wonder];
      if (!wonder?.amenitiesEmpireWide && !wonder?.effectRadius) amenities += wonder?.amenities ?? 0;
    }
  }
  for (const id of cityBuildings(state, city)) {
    if (isBuildingPillaged(state, city, id)) continue;
    if (isRegionalEntertainmentBuilding(id)) continue;
    const building = BUILDING_BY_ID[id];
    if (building) amenities += (building.amenities ?? 0) + poweredAmenityBonus(state, building, city.powered === true);
    if (id === 'grandBazaar') {
      amenities += new Set(state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === city.owner && tile.resource &&
        tile.improvement && !tile.improvementPillaged && RESOURCE_BY_ID[tile.resource]?.kind === 'luxury' &&
        tile.improvement === resourceImprovementForTile(RESOURCE_BY_ID[tile.resource]!, tile)).map((tile) => tile.resource!)).size;
    }
  }
  const audienceChamber = !!civ && state.cities.some((ownedCity) => ownedCity.owner === civ.id &&
    cityBuildings(state, ownedCity).includes('audienceChamber'));
  if (audienceChamber && governorForCity(state, city.id)) amenities += 2;
  amenities += regionalEntertainmentAmenities(state, city) + empireWonderAmenities(state, city);
  amenities += nationalParkAmenities(state, city);
  if (civ && state.civs.some((cityState) =>
    cityState.isCityState && cityState.civ === 'muscat' && hasSuzerainBonus(state, civ.id, cityState.id)) &&
    state.tiles.some((tile) => tile.cityId === city.id && tile.district?.complete &&
      !tile.district.pillaged &&
      (tile.district.type === 'commercialHub' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'commercialHub'))) {
    amenities += 1;
  }
  const activeProject = city.production[0]?.kind === 'project' ? PROJECT_BY_ID[city.production[0].id] : undefined;
  amenities += activeProject?.activeAmenities ?? 0;
  if (civ) amenities += civMods(state, civ).amenities ?? 0;
  if (hasGovernmentEffect(civ, 'classicalRepublic') && districtCount > 0) amenities += 1;
  if (hasActivePolicy(civ, 'retainers') && cityHasGarrisonedMilitaryUnit(state, city)) amenities += 1;
  if (hasActivePolicy(civ, 'liberalism') && specialtyDistricts >= 2) amenities += 1;
  if (hasActiveGovernment(civ, 'democracy') && hasActivePolicy(civ, 'newDeal') && specialtyDistricts >= 3) amenities += 2;
  if (pantheonRiverGoddessApplies(state, city)) amenities += 2;
  // Luxury allocation ranks cities by their need after every non-luxury
  // Amenity source. Include religious sources here too, or cities with these
  // bonuses are incorrectly prioritized and can receive a luxury twice over
  // another city that actually needs it more.
  if (cityFollowerBeliefReligions(state, city).some((religion) => religion.beliefs.includes('zenMeditation')) && specialtyDistricts >= 2) {
    amenities += 1;
  }
  if (civ?.civ === 'india' && gameHasExpansion(state, 'gatheringStorm')) {
    amenities += cityFollowers(state, city).filter((entry) => entry.religion !== null).length;
  }
  amenities -= Math.max(0, city.warWearinessAmenities ?? 0);
  return amenities;
}

/** Luxury copies grant one Amenity to each of up to four cities most in need (six for Montezuma). */
function luxuryAmenitiesForCity(state: GameState, civ: Civ, target: City): number {
  const luxuries = new Map<string, number>();
  const bonusResourcesAsLuxuries = state.civs.some((cityState) =>
    cityState.isCityState && cityState.civ === 'buenosAires' && hasSuzerainBonus(state, civ.id, cityState.id));
  const hasZanzibar = state.civs.some((cityState) =>
    cityState.isCityState && cityState.civ === 'zanzibar' && hasSuzerainBonus(state, civ.id, cityState.id));
  for (const tile of state.tiles) {
    const tileOwner = tile.owner === undefined ? undefined : getCiv(state, tile.owner);
    const ownedTile = tile.owner === civ.id;
    const suzerainTile = !!tileOwner?.isCityState && getSuzerain(state, tileOwner.id) === civ.id;
    if ((!ownedTile && !suzerainTile) || !tile.resource) continue;
    const cityCenter = state.cities.some((city) => city.owner === tile.owner && city.q === tile.q && city.r === tile.r);
    const resource = RESOURCE_BY_ID[tile.resource];
    const resourceImprovement = resource ? resourceImprovementForTile(resource, tile) : undefined;
    const improvedResource = !!tile.improvement && tile.improvement === resourceImprovement && !tile.improvementPillaged;
    if (!cityCenter && !improvedResource) continue;
    const countsAsLuxury = resource?.kind === 'luxury' || (bonusResourcesAsLuxuries && resource?.kind === 'bonus');
    if (countsAsLuxury && (cityCenter || !resource.revealTech || hasTech(civ, resource.revealTech))) {
      // Montezuma's extra two cities apply to Luxuries in Aztec territory,
      // not to resources shared by a suzerained City-State.
      const cityCount = civ.civ === 'aztec' && ownedTile && resource?.kind === 'luxury' ? 6 : 4;
      luxuries.set(resource.id, Math.max(luxuries.get(resource.id) ?? 0, cityCount));
    }
  }
  for (const cityState of state.civs.filter((entry) => entry.isCityState &&
    hasAmaniCityStatePromotion(state, civ.id, entry.id, 'affluence'))) {
    for (const tile of state.tiles) {
      if (tile.owner !== cityState.id || !tile.resource) continue;
      const resource = RESOURCE_BY_ID[tile.resource];
      if (resource?.kind !== 'luxury' || resource.revealTech && !hasTech(civ, resource.revealTech)) continue;
      const cityCenter = state.cities.some((city) => city.owner === cityState.id && city.q === tile.q && city.r === tile.r);
      const resourceImprovement = resourceImprovementForTile(resource, tile);
      const improved = tile.improvement === resourceImprovement && !tile.improvementPillaged;
      if (cityCenter || improved) luxuries.set(resource.id, Math.max(luxuries.get(resource.id) ?? 0, 4));
    }
  }
  for (const resourceId of incomingLuxuryResourceIds(state, civ.id)) {
    const resource = RESOURCE_BY_ID[resourceId];
    luxuries.set(resourceId, Math.max(luxuries.get(resourceId) ?? 0, resource?.amenityCityCount ?? 4));
  }
  for (const [resourceId, count] of freeLuxuryResourceCopies(civ)) {
    const resource = RESOURCE_BY_ID[resourceId];
    if (count > 0 && resource?.kind === 'luxury') {
      const baseCityCount = resource.amenityCityCount ?? 4;
      const montezumaBonus = civ.civ === 'aztec' ? resource.montezumaAmenityCityBonus ?? 0 : 0;
      luxuries.set(resourceId, Math.max(luxuries.get(resourceId) ?? 0, baseCityCount + montezumaBonus));
    }
  }
  if (hasZanzibar) {
    luxuries.set('zanzibar:cinnamon', 6);
    luxuries.set('zanzibar:cloves', 6);
  }
  if (luxuries.size === 0) return 0;

  const cities = state.cities.filter((city) => city.owner === civ.id);
  const allocated = new Map(cities.map((city) => [city.id, 0]));
  const baseAmenities = new Map(cities.map((city) => [city.id, baseCityAmenities(state, city)]));
  const amenityNeeds = new Map(cities.map((city) => [city.id, Math.floor(Math.max(0, city.pop - 1) / 2)]));
  for (const cityCount of luxuries.values()) {
    const ranked = [...cities].sort((a, b) => {
      const needA = (amenityNeeds.get(a.id) ?? 0) - (baseAmenities.get(a.id) ?? 0) - (allocated.get(a.id) ?? 0);
      const needB = (amenityNeeds.get(b.id) ?? 0) - (baseAmenities.get(b.id) ?? 0) - (allocated.get(b.id) ?? 0);
      return needB - needA || a.id - b.id;
    });
    for (const city of ranked.slice(0, cityCount)) allocated.set(city.id, (allocated.get(city.id) ?? 0) + 1);
  }
  return allocated.get(target.id) ?? 0;
}

export function cityDistricts(state: GameState, city: City): { type: DistrictType; tile: Tile }[] {
  const out: { type: DistrictType; tile: Tile }[] = [];
  for (const t of state.tiles) {
    if (t.cityId === city.id && t.district?.complete) out.push({ type: t.district.type, tile: t });
  }
  return out;
}

export interface CityStats {
  yields: Yields;
  /** Gold generated by the Commercial Hub itself, before city-wide non-district Gold. */
  commercialHubGold: number;
  grossFood: number;
  foodConsumption: number;
  foodSurplus: number;
  growthNeeded: number;
  turnsToGrow: number;
  housing: number;
  amenities: number;
  amenitiesNeeded: number;
  loyalty: number;
  loyaltyPerTurn: number;
  workedTiles: string[];
  specialistSlots: Partial<Record<DistrictType, number>>;
  specialists: Partial<Record<DistrictType, number>>;
  districtCount: number;
  specialtyDistricts: number;
  maintenance: number;
  tourism: number;
  greatPeople: Record<GreatPersonClass, number>;
  defense: number;
  buildings: string[];
}

export function growthNeeded(pop: number, gameSpeed: GameState['gameSpeed'] = 'standard'): number {
  const standardCost = 15 + 8 * (pop - 1) + Math.pow(Math.max(0, pop - 1), 1.5);
  return Math.ceil(standardCost * gameSpeedCostMultiplier(gameSpeed));
}

function adjacentDistrictCount(state: GameState, tile: Tile): number {
  const plannedDistricts = new Set<string>();
  for (const city of state.cities) {
    for (const order of [...city.production, ...(city.productionBank ?? [])]) {
      if (order.kind === 'district' && order.q !== undefined && order.r !== undefined) {
        plannedDistricts.add(`${order.q},${order.r}`);
      }
    }
  }
  return tileNeighbors(state, tile).filter((neighbor) => {
    if (neighbor.district && !neighbor.district.pillaged) return true;
    if (state.cities.some((city) => city.q === neighbor.q && city.r === neighbor.r)) return true;
    return plannedDistricts.has(`${neighbor.q},${neighbor.r}`);
  }).length;
}

const SPECIALIST_DISTRICT_TYPES: DistrictType[] = [
  'campus', 'holySite', 'encampment', 'harbor', 'commercialHub', 'theaterSquare', 'industrialZone',
];

function specialistDistrictType(type: DistrictType): DistrictType | undefined {
  let current: DistrictType | undefined = type;
  while (current && !SPECIALIST_DISTRICT_TYPES.includes(current)) current = DISTRICT_BY_ID[current]?.replaces;
  return current;
}

export function citySpecialistSlots(state: GameState, city: City): Partial<Record<DistrictType, number>> {
  const slots: Partial<Record<DistrictType, number>> = {};
  for (const tile of state.tiles) {
    if (tile.cityId !== city.id || !tile.district?.complete || tile.district.pillaged) continue;
    const specialistType = specialistDistrictType(tile.district.type);
    if (!specialistType) continue;
    const buildings = tile.district.buildings.filter((id) => !tile.district?.pillagedBuildings?.includes(id));
    slots[specialistType] = (slots[specialistType] ?? 0) + buildings.reduce((count, id) =>
      count + Math.max(0, Math.floor(BUILDING_BY_ID[id]?.citizenSlots ?? 1)), 0);
  }
  return slots;
}

export function citySpecialistYields(state: GameState, city: City, type: DistrictType, assignedCount?: number): Yields {
  const out = emptyYields();
  const districtType = specialistDistrictType(type);
  if (!districtType) return out;
  const districts = state.tiles.filter((tile) => tile.cityId === city.id && tile.district?.complete &&
    !tile.district.pillaged && specialistDistrictType(tile.district.type) === districtType);
  const buildings = districts.flatMap((tile) => tile.district!.buildings.filter((id) => !tile.district?.pillagedBuildings?.includes(id)));
  const count = Math.max(0, Math.floor(assignedCount ?? city.workedSpecialists?.[districtType] ?? 0));
  if (!count) return out;
  switch (districtType) {
    case 'campus': out.science = 2 + (buildings.includes('researchLab') ? 1 : 0); break;
    case 'holySite': out.faith = 2 + (buildings.some((id) => BUILDING_BY_ID[id]?.worshipBelief) ? 1 : 0); break;
    case 'encampment': out.production = 1 + (buildings.includes('militaryAcademy') ? 1 : 0); out.gold = 2; break;
    case 'harbor': out.food = 1 + (buildings.includes('seaport') ? 1 : 0); out.gold = 2; break;
    case 'commercialHub': out.gold = 4 + (buildings.includes('stockExchange') ? 2 : 0); break;
    case 'theaterSquare': out.culture = 2 + (buildings.some((id) => id === 'broadcastCenter' || id === 'filmStudio') ? 1 : 0); break;
    // Gathering Storm power plants add +1 Production per Industrial Zone
    // specialist independently of the city's powered-building state.
    case 'industrialZone': out.production = 2 + (buildings.some((id) =>
      id === 'powerPlant' || id === 'oilPowerPlant' || id === 'nuclearPowerPlant') ? 1 : 0); break;
  }
  for (const key of Object.keys(out) as (keyof Yields)[]) out[key] *= count;
  return out;
}

/** Civ VI citizen work eligibility shared by simulation, controls and display. */
export function tileCanBeWorkedByCiv(tile: Tile, civ: Civ | undefined): boolean {
  if (tile.coastalFlooded || tile.district && (!tile.district.complete || tile.district.pillaged) || tile.wonder ||
      ['nazcaLine', 'seasideResort', 'skiResort'].includes(tile.improvement ?? '')) return false;
  if (tile.feature === 'ice' || tile.naturalWonder && NATURAL_WONDER_BY_ID[tile.naturalWonder]?.impassable) return false;
  if (tile.terrain === 'mountain') return civ?.civ === 'inca';
  return true;
}

function activeCitySpecialists(state: GameState, city: City, slots = citySpecialistSlots(state, city)): Partial<Record<DistrictType, number>> {
  const out: Partial<Record<DistrictType, number>> = {};
  const center = getTile(state, city.q, city.r);
  const lockCount = (city.workedTileLocks ?? []).filter((key) => {
    const [q, r] = key.split(',').map(Number);
    const tile = getTile(state, q, r);
    return !!tile && !!center && tile.owner === city.owner && tileDistance(tile, center) <= 3 &&
      !(tile.q === city.q && tile.r === city.r) && tileCanBeWorkedByCiv(tile, getCiv(state, city.owner));
  }).length;
  let remaining = Math.max(0, city.pop - lockCount);
  for (const type of SPECIALIST_DISTRICT_TYPES) {
    const count = Math.min(Math.max(0, Math.floor(city.workedSpecialists?.[type] ?? 0)), slots[type] ?? 0, remaining);
    if (!count) continue;
    out[type] = count;
    remaining -= count;
  }
  return out;
}

/**
 * Assign each civilization-owned work tile to at most one city. A tile can be
 * worked by any of that civilization's cities within three hexes, regardless
 * of which city's territorial expansion originally claimed it.
 */
function workedTilesByCity(state: GameState, ownerId: number, targetCityId?: number): Map<number, { tile: Tile; yields: Yields }[]> {
  const cities = state.cities.filter((candidate) => candidate.owner === ownerId)
    .slice().sort((a, b) => a.foundedTurn - b.foundedTurn || a.id - b.id);
  const owner = getCiv(state, ownerId);
  const reservedCenters = new Set(cities.map((candidate) => `${candidate.q},${candidate.r}`));
  const available = state.tiles.filter((tile) => tile.owner === ownerId && !reservedCenters.has(`${tile.q},${tile.r}`) &&
    tileCanBeWorkedByCiv(tile, owner));
  const availableByPosition = new Map(available.map((tile) => [`${tile.q},${tile.r}`, tile]));
  const assigned = new Set<string>();
  const result = new Map<number, { tile: Tile; yields: Yields }[]>();

  // Manual assignments take precedence over every city's automatic choices.
  const lockedByCity = new Map<number, Tile[]>();
  for (const city of cities) {
    const center = getTile(state, city.q, city.r);
    const specialistCount = Object.values(activeCitySpecialists(state, city)).reduce((sum, value) => sum + (value ?? 0), 0);
    const locked = (city.workedTileLocks ?? []).slice(0, Math.max(0, city.pop - specialistCount))
      .map((key) => availableByPosition.get(key))
      .filter((tile): tile is Tile => !!tile && !!center && tileDistance(tile, center) <= 3 && !assigned.has(`${tile.q},${tile.r}`));
    for (const tile of locked) assigned.add(`${tile.q},${tile.r}`);
    lockedByCity.set(city.id, locked);
  }

  for (const city of cities) {
    const center = getTile(state, city.q, city.r);
    const civ = getCiv(state, ownerId);
    const buildings = cityBuildings(state, city);
    if (!center || !civ) {
      result.set(city.id, []);
      continue;
    }
    const specialists = activeCitySpecialists(state, city);
    const specialistCount = Object.values(specialists).reduce((sum, value) => sum + (value ?? 0), 0);
    const candidates = hexSpiral(center.q, center.r, 3)
      .map(({ q, r }) => availableByPosition.get(`${q},${r}`))
      .filter((tile): tile is Tile => !!tile && !assigned.has(`${tile.q},${tile.r}`))
      .map((tile) => {
        const yields = tileYields(state, tile, civ);
        if (buildings.includes('lighthouse') && tile.terrain === 'coast') yields.food += 1;
        if (buildings.includes('aquarium') && (tile.feature === 'reef' || (tile.terrain === 'coast' && tile.resource))) {
          yields.science += 1;
        }
        let score = tileYieldScore(yields);
        if (city.focus === 'food') score = yields.food * 4 + yields.production * 1.2 + yields.gold * 0.2;
        else if (city.focus === 'production') score = yields.production * 4 + yields.food * 1.4 + yields.gold * 0.2;
        else if (city.focus === 'gold') score = yields.gold * 4 + yields.food * 1.5 + yields.production * 0.8;
        else if (city.focus === 'science') score = yields.science * 4 + yields.food * 1.5 + yields.production * 0.8;
        else if (city.focus === 'culture') score = yields.culture * 4 + yields.food * 1.5 + yields.production * 0.8;
        else if (city.focus === 'faith') score = yields.faith * 4 + yields.food * 1.5 + yields.production * 0.8;
        return { tile, yields, score };
      }).sort((a, b) => b.score - a.score || a.tile.q - b.tile.q || a.tile.r - b.tile.r);
    const locked = (lockedByCity.get(city.id) ?? []).slice(0, Math.max(0, city.pop - specialistCount)).map((tile) => ({
      tile,
      yields: tileYields(state, tile, civ),
    }));
    for (const entry of locked) {
      if (buildings.includes('lighthouse') && entry.tile.terrain === 'coast') entry.yields.food += 1;
      if (buildings.includes('aquarium') && (entry.tile.feature === 'reef' || (entry.tile.terrain === 'coast' && entry.tile.resource))) {
        entry.yields.science += 1;
      }
    }
    const chosen = [...locked, ...candidates.slice(0, Math.max(0, city.pop - specialistCount - locked.length))];
    for (const entry of chosen) assigned.add(`${entry.tile.q},${entry.tile.r}`);
    result.set(city.id, chosen.map(({ tile, yields }) => ({ tile, yields })));
    if (city.id === targetCityId) break;
  }
  return result;
}

type WorkedTileAssignments = Map<number, { tile: Tile; yields: Yields }[]>;

export function cityStats(state: GameState, city: City, assignments?: WorkedTileAssignments): CityStats {
  const civ = getCiv(state, city.owner);
  const mods = civ ? civMods(state, civ) : {};
  const buildings = cityBuildings(state, city);
  const specialistSlots = citySpecialistSlots(state, city);
  const specialists = activeCitySpecialists(state, city, specialistSlots);
  const y = emptyYields();
  let commercialHubGold = 0;
  let tourism = 0;
  const center = getTile(state, city.q, city.r);
  const worked: string[] = [];
  let grossFood = 0;
  let campusBuildingScience = 0;
  let campusAdjacencyScience = 0;
  let coalPowerPlantProduction = 0;
  let commercialHubBuildingGold = 0;
  let theaterSquareBuildingCulture = 0;

  // City center yields are always worked and include the palace.
  if (center) {
    const cy = tileYields(state, center, civ);
    if (city.centerBonusResourceYields) addYields(cy, city.centerBonusResourceYields);
    if (buildings.includes('lighthouse') && center.terrain === 'coast') cy.food += 1;
    // City centers always provide at least 2 food / 1 production.
    cy.food = Math.max(cy.food, 2);
    cy.production = Math.max(cy.production, 1);
    addYields(y, cy);
    grossFood += cy.food;
    worked.push(`${center.q},${center.r}`);
  }

  // The City Center is always worked for free. Population Citizens are
  // assigned to owned tiles within three hexes, with empire-wide duplicate
  // assignments prevented by workedTilesByCity.
  const citizenTiles = (assignments ?? workedTilesByCity(state, city.owner, city.id)).get(city.id) ?? [];
  for (const citizenTile of citizenTiles) {
    addYields(y, citizenTile.yields);
    grossFood += citizenTile.yields.food;
    worked.push(`${citizenTile.tile.q},${citizenTile.tile.r}`);
  }
  for (const type of SPECIALIST_DISTRICT_TYPES) {
    const count = specialists[type] ?? 0;
    if (count) {
      const specialistYields = citySpecialistYields(state, city, type, count);
      addYields(y, specialistYields);
      if (type === 'commercialHub') commercialHubGold += specialistYields.gold;
    }
  }

  // Districts and their buildings.
  let maintenance = 0;
  const greatPeople: Record<GreatPersonClass, number> = {
    scientist: 0, engineer: 0, merchant: 0, general: 0, admiral: 0, prophet: 0, writer: 0, artist: 0, musician: 0,
  };
  let housing = 2;
  const hasOracle = !!civ && state.tiles.some((tile) => tile.owner === civ.id && tile.cityId === city.id && tile.wonder === 'oracle');
  // The Palace grants +1 Amenity in Base/R&F and +2 in Gathering Storm.
  let amenities = city.isCapital ? (gameHasExpansion(state, 'gatheringStorm') ? 2 : 1) : 0;
  if (tokugawaCapitalAuraApplies(state, city)) amenities += 4;
  if (civ?.civ === 'maori' && city.isCapital) { housing += 3; amenities += 1; }
  amenities += mayaAdjacentLuxuryAmenities(state, city);
  amenities += pamukkaleAmenities(state, city);
  amenities += templeOfArtemisAmenities(state, city);
  amenities += cityParkAmenities(state, city);
  amenities += improvementAmenities(state, city);
  if (thermalBathGeothermalBonus(state, city)) amenities += 2;
  amenities += state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === city.owner &&
    tile.improvement === 'skiResort' && !tile.improvementPillaged).length;
  const cahokiaMounds = state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === city.owner &&
    tile.improvement === 'cahokiaMound' && !tile.improvementPillaged).length;
  amenities += Math.min(1, cahokiaMounds);
  if (civ && hasCivic(civ, 'naturalHistory')) {
    amenities += Math.min(1, Math.max(0, cahokiaMounds - 1));
  }
  let defense = 0;
  let districtCount = 0;
  let specialtyDistricts = 0;

  const hasMohenjoDaroHousing = !!civ && state.civs.some((cityState) =>
    cityState.isCityState && cityState.civ === 'mohenjoDaro' && hasSuzerainBonus(state, civ.id, cityState.id));
  const hasExistingFreshWater = (!!center?.freshWater || hasMohenjoDaroHousing) && civ?.civ !== 'maya';
  const coastalWithoutFreshWater = civ?.civ !== 'maya' && !hasExistingFreshWater && !!center &&
    tileNeighbors(state, center).some((neighbor) => isWater(neighbor));
  if (civ?.civ === 'australia' && center && tileNeighbors(state, center).some((neighbor) => neighbor.terrain === 'coast')) {
    housing += 3;
  }
  amenities += indonesiaEntertainmentAmenities(state, city);
  if (civ?.civ === 'ottomans' && city.originalOwner !== civ.id) amenities += 1;
  if (hasExistingFreshWater) housing += 3;
  else if (coastalWithoutFreshWater) housing += 1;
  const hasCompletedAqueduct = state.tiles.some((tile) =>
    tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged &&
      (tile.district.type === 'aqueduct' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'aqueduct'),
  );
  if (hasCompletedAqueduct) {
    // Water provides a base 2 Housing, plus 3 for fresh water or 1 for coast.
    // An Aqueduct adds 2 with fresh water; otherwise it raises the water-based
    // total to 6. Palace, Granary and other Housing remain additive.
    const waterHousingBeforeAqueduct = 2 + (coastalWithoutFreshWater ? 1 : 0);
    housing += hasExistingFreshWater ? 2 : Math.max(0, 6 - waterHousingBeforeAqueduct);
    if (civ?.civ === 'khmer') {
      amenities += 1;
      y.faith += city.pop;
    }
  }

  // Every two Farm, Pasture, Plantation, or Camp improvements in a city's
  // territory provide 1 Housing in the Standard Rules as well as expansions.
  const ruralHousingImprovements = state.tiles.filter((t) =>
    t.cityId === city.id && t.owner === city.owner && !t.improvementPillaged &&
    ['farm', 'pasture', 'plantation', 'camp'].includes(t.improvement ?? ''),
  ).length;
  housing += Math.floor(ruralHousingImprovements / 2);
  if (civ?.civ === 'maya') {
    housing += state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === city.owner &&
      tile.improvement === 'farm' && !tile.improvementPillaged).length;
  }
  housing += cahokiaMounds * (1 + (civ?.civics.includes('culturalHeritage') ? 1 : 0));
  const monasteries = state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === city.owner &&
    tile.improvement === 'monastery' && !tile.improvementPillaged).length;
  housing += monasteries * (1 + (civ?.civics.includes('colonialism') ? 1 : 0));
  housing += state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === city.owner &&
    tile.improvement === 'mahavihara' && !tile.improvementPillaged).length;
  housing += state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === city.owner &&
    !!tile.improvement && !tile.improvementPillaged).reduce((sum, tile) => sum + (IMPROVEMENT_BY_ID[tile.improvement!]?.housing ?? 0) +
      (tile.improvement === 'kampung' && civ?.civ === 'indonesia' && hasTech(civ, 'massProduction') ? 1 : 0) +
      (tile.improvement === 'mekewap' && civ?.civ === 'cree' && civ.civics.includes('civilService') ? 1 : 0) +
      (tile.improvement === 'golfCourse' && civ?.civ === 'scotland' && civ.civics.includes('professionalSports') ? 1 : 0), 0);
  housing += state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === city.owner &&
    tile.improvement === 'terraceFarm' && !tile.improvementPillaged).length;
  housing += state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === city.owner &&
    tile.improvement === 'stepwell' && !tile.improvementPillaged).length * (1 + (civ?.techs.includes('sanitation') ? 1 : 0));
  const fishingBoatHousing = state.tiles.filter((tile) =>
    tile.cityId === city.id && tile.owner === city.owner && tile.improvement === 'fishingBoats' && !tile.improvementPillaged,
  ).length * 0.5;
  housing += fishingBoatHousing;
  housing += state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === city.owner &&
    tile.improvement === 'fishery' && !tile.improvementPillaged).length * 0.5;
  housing += state.tiles.filter((tile) =>
    tile.cityId === city.id && tile.owner === city.owner && tile.improvement === 'seastead' && !tile.improvementPillaged,
  ).length * 2;
  if (buildings.includes('lighthouse') && center && tileNeighbors(state, center).some((tile) => tile.terrain === 'coast')) {
    housing += 1;
  }

  for (const t of state.tiles) {
    if (t.cityId !== city.id || !t.district?.complete) continue;
    districtCount++;
    if (isSpecialtyDistrict(t.district.type)) specialtyDistricts++;
    if (t.district.pillaged) continue;
    const bolognaSuzerain = civ && state.civs.some((cityState) =>
      cityState.isCityState && ['bologna', 'stockholm'].includes(cityState.civ) && hasSuzerainBonus(state, civ.id, cityState.id));
    const districtDef = DISTRICT_BY_ID[t.district.type];
    const districtGreatPeople = districtDef?.replaces
      ? DISTRICT_BY_ID[districtDef.replaces]?.greatPeople
      : districtDef?.greatPeople;
    const districtPointTypes = new Set<GreatPersonClass>(
      Object.entries(districtGreatPeople ?? {})
        .filter(([, points]) => (points ?? 0) > 0)
        .map(([classId]) => classId as GreatPersonClass),
    );
    if (t.district.type === 'theaterSquare' || DISTRICT_BY_ID[t.district.type]?.replaces === 'theaterSquare') {
      districtPointTypes.add('writer');
      districtPointTypes.add('artist');
      districtPointTypes.add('musician');
    }
    if (hasOracle) for (const cls of districtPointTypes) greatPeople[cls] += 2;
    if (civ?.pantheon === 'divineSpark') {
      if (t.district.type === 'holySite' || DISTRICT_BY_ID[t.district.type]?.replaces === 'holySite') greatPeople.prophet += 1;
      if ((t.district.type === 'campus' || DISTRICT_BY_ID[t.district.type]?.replaces === 'campus') &&
          t.district.buildings.includes('library')) greatPeople.scientist += 1;
      if ((t.district.type === 'theaterSquare' || DISTRICT_BY_ID[t.district.type]?.replaces === 'theaterSquare') &&
          t.district.buildings.includes('amphitheater')) greatPeople.writer += 1;
    }
    if (civ?.civ === 'byzantium' &&
      (t.district.type === 'holySite' || DISTRICT_BY_ID[t.district.type]?.replaces === 'holySite')) greatPeople.prophet += 1;
    if (civ && state.civs.some((cityState) =>
      cityState.isCityState && cityState.civ === 'nanMadol' && hasSuzerainBonus(state, civ.id, cityState.id)) &&
      (t.terrain === 'coast' || t.terrain === 'lake' ||
        tileNeighbors(state, t).some((neighbor) => neighbor.terrain === 'coast' || neighbor.terrain === 'lake'))) {
      y.culture += 2;
    }
    const dd = DISTRICT_BY_ID[t.district.type];
    if (dd) {
      addYields(y, dd.yields);
      maintenance += dd.maintenance ?? 0;
      if (t.district.type === 'neighborhood') housing += neighborhoodHousing(tileAppeal(state, t));
      else if (t.district.type === 'mbanza') housing += DISTRICT_BY_ID.mbanza.housing ?? 5;
      else if (t.district.type === 'preserve') {
        const appeal = tileAppeal(state, t);
        housing += appeal >= 4 ? 3 : appeal >= 2 ? 2 : 1;
      }
      else if (t.district.type !== 'aqueduct') housing += dd.housing ?? 0;
      if (civ?.civ === 'khmer' &&
          (t.district.type === 'holySite' || DISTRICT_BY_ID[t.district.type]?.replaces === 'holySite') &&
          tileNeighbors(state, t).some((neighbor) => riverBetween(t, neighbor))) housing += 2;
      housing += t.district.greatPersonHousingBonus ?? 0;
      if (hasGovernorPromotion(state, city.id, 'liang', 'waterWorks')) {
        if (t.district.type === 'neighborhood' || t.district.type === 'mbanza' || t.district.type === 'aqueduct' || DISTRICT_BY_ID[t.district.type]?.replaces === 'aqueduct') housing += 2;
        if (t.district.type === 'canal' || t.district.type === 'dam') amenities += 1;
      }
      if ((t.district.type === 'neighborhood' || t.district.type === 'mbanza') && hasActivePolicy(civ, 'publicTransport')) {
        const appeal = tileAppeal(state, t);
        y.gold += 1;
        if (appeal >= 2) {
          y.food += 3;
          y.production += 1;
        }
        if (appeal >= 4) {
          y.food += 1;
          y.production += 1;
        }
      }
      amenities += dd.amenities ?? 0;
      if (civ?.leaderVariantId === 'abrahamLincoln' &&
          (t.district.type === 'industrialZone' || dd.replaces === 'industrialZone')) amenities += 2;
      amenities += t.district.greatPersonAmenitiesBonus ?? 0;
      if (gameHasExpansion(state, 'gatheringStorm') &&
          (t.district.type === 'aqueduct' || DISTRICT_BY_ID[t.district.type]?.replaces === 'aqueduct') &&
          tileNeighbors(state, t).some((neighbor) => neighbor.feature === 'geothermalFissure')) {
        amenities += 1;
      }
      defense += dd.defense ?? 0;
      for (const cls of GREAT_PERSON_CLASSES) {
        greatPeople[cls] += dd.greatPeople?.[cls] ?? 0;
      }
    }
    const districtAdjacency = districtAdjacencyYields(state, city, t);
    const isCommercialHub = t.district.type === 'commercialHub' ||
      DISTRICT_BY_ID[t.district.type]?.replaces === 'commercialHub';
    if (isCommercialHub) commercialHubGold += districtAdjacency.gold;
    const districtCultureBefore = y.culture;
    addYields(y, districtAdjacency);
    if (civ?.leaderVariantId === 'ludwigII' && hasTech(civ, 'castles')) {
      tourism += districtAdjacency.culture;
    }
    if (civ?.civ === 'khmer' &&
        (t.district.type === 'holySite' || DISTRICT_BY_ID[t.district.type]?.replaces === 'holySite')) {
      y.food += districtAdjacency.faith;
    }
    const normalizedDistrict = DISTRICT_BY_ID[t.district.type]?.replaces ?? t.district.type;
    const legacyWorldGamesTier = civ?.flags.worldGamesTourismTier ?? 0;
    const worldGamesGoldTourism = !!civ?.flags.worldGamesGoldTourism || legacyWorldGamesTier === 1;
    const worldGamesSilverTourism = !!civ?.flags.worldGamesSilverTourism || legacyWorldGamesTier === 2;
    const worldGamesBronzeTourism = !!civ?.flags.worldGamesBronzeTourism || legacyWorldGamesTier >= 3;
    if (worldGamesGoldTourism && normalizedDistrict === 'campus') tourism += 2;
    if (worldGamesSilverTourism || worldGamesBronzeTourism) {
      const hasStadium = t.district.buildings.includes('stadium') && !t.district.pillagedBuildings?.includes('stadium');
      const hasAquaticsCenter = t.district.buildings.includes('aquaticsCenter') && !t.district.pillagedBuildings?.includes('aquaticsCenter');
      const tourismPerFacility = Number(worldGamesSilverTourism) * 2 + Number(worldGamesBronzeTourism);
      if (hasStadium) tourism += tourismPerFacility;
      if (hasAquaticsCenter) tourism += tourismPerFacility;
    }
    if (hasActivePolicy(civ, 'collectivism') && normalizedDistrict === 'industrialZone') {
      addYields(y, districtAdjacency);
    }
    if (hasGovernorPromotion(state, city.id, 'reyna', 'harbormaster') &&
        (normalizedDistrict === 'commercialHub' || normalizedDistrict === 'harbor')) {
      addYields(y, districtAdjacency);
      if (isCommercialHub) commercialHubGold += districtAdjacency.gold;
    }
    // A Gathering Storm Coal Power Plant converts its Industrial Zone's
    // current adjacency bonus into local Production (it is not a flat +3).
    if ((t.district.type === 'industrialZone' || DISTRICT_BY_ID[t.district.type]?.replaces === 'industrialZone') &&
        t.district.buildings.includes('powerPlant') && !t.district.pillagedBuildings?.includes('powerPlant')) {
      coalPowerPlantProduction = Math.max(coalPowerPlantProduction, districtAdjacency.production);
    }
    if (t.district.type === 'campus' || DISTRICT_BY_ID[t.district.type]?.replaces === 'campus') {
      campusAdjacencyScience += districtAdjacency.science;
    }
    for (const bid of t.district.buildings) {
      if (t.district.pillagedBuildings?.includes(bid)) continue;
      const b = BUILDING_BY_ID[bid];
      if (!b) continue;
      const baseYields = buildingBaseYields(state, b);
      const poweredYields = poweredBuildingYields(state, civ, b, city.powered === true);
      addYields(y, poweredYields);
      if (isCommercialHub) {
        commercialHubGold += (bid === 'sukiennice' && gameHasExpansion(state, 'riseAndFall')
          ? 2 : baseYields.gold ?? 0) + (poweredYields.gold ?? 0);
      }
      if (bid === 'electronicsFactory' && civ?.civ === 'japan' && hasTech(civ, 'electricity')) y.culture += 4;
      if (t.district.type === 'lavra') {
        if (bid === 'shrine') greatPeople.writer += 1;
        if (bid === 'temple') greatPeople.artist += 1;
        if (b.worshipBelief) greatPeople.musician += 1;
      }
      if (bid === 'sukiennice') y.gold += gameHasExpansion(state, 'riseAndFall') ? 2 : 3;
      else addYields(y, baseYields);
      if (bid === 'tsikhe' && civ?.age === 'golden') y.faith += 4;
      if (t.district.type === 'ikanda') {
        y.gold += 2;
        y.science += 1;
      }
      if (bid === 'madrasa') y.faith += districtAdjacency.science;
      for (const entry of civ?.greatPeopleActivated ?? []) {
        const bonus = GREAT_PERSON_BY_ID[entry.slice(entry.indexOf(':') + 1)]?.buildingYieldBonus;
        if (bonus?.buildingId === bid) {
          addYields(y, bonus.yields);
          if (isCommercialHub) commercialHubGold += bonus.yields.gold ?? 0;
        }
      }
      if (bid === 'workshop') y.culture += mods.workshopCulture ?? 0;
      const eraFaith = buildingEraFaithBonus(state, city, bid);
      y.faith += eraFaith;
      if (hasActivePolicy(civ, 'simultaneum') &&
        (t.district.type === 'holySite' || DISTRICT_BY_ID[t.district.type]?.replaces === 'holySite')) {
        y.faith += (baseYields.faith ?? 0) + (poweredYields.faith ?? 0) + eraFaith;
      }
      if (hasActivePolicy(civ, 'thirdAlternative') &&
        ['researchLab', 'militaryAcademy', 'powerPlant', 'oilPowerPlant', 'nuclearPowerPlant'].includes(bid)) {
        y.culture += 2;
        y.gold += 4;
      }
      if (t.district.type === 'campus' || DISTRICT_BY_ID[t.district.type]?.replaces === 'campus') {
        campusBuildingScience += (baseYields.science ?? 0) + (poweredBuildingYields(state, civ, b, city.powered === true).science ?? 0);
      }
      if (t.district.type === 'commercialHub' || DISTRICT_BY_ID[t.district.type]?.replaces === 'commercialHub') {
        commercialHubBuildingGold += (bid === 'sukiennice' && gameHasExpansion(state, 'riseAndFall') ? 2 : baseYields.gold ?? 0) +
          (poweredBuildingYields(state, civ, b, city.powered === true).gold ?? 0);
      }
      if (t.district.type === 'theaterSquare' || DISTRICT_BY_ID[t.district.type]?.replaces === 'theaterSquare') {
        theaterSquareBuildingCulture += (baseYields.culture ?? 0) + (poweredBuildingYields(state, civ, b, city.powered === true).culture ?? 0);
      }
      if (civ?.civ === 'vietnam') {
        if (t.feature === 'forest') y.culture += 1;
        else if (t.feature === 'rainforest') y.science += 1;
        else if (t.feature === 'marsh') y.production += 1;
      }
      if (bid !== 'gurdwara' || gameHasExpansion(state, 'gatheringStorm')) housing += b.housing ?? 0;
      if (bid === 'pagoda' && !gameHasExpansion(state, 'gatheringStorm')) housing += 1;
      if (!isRegionalEntertainmentBuilding(bid)) amenities += (b.amenities ?? 0) +
        poweredAmenityBonus(state, b, city.powered === true);
      defense += b.defense ?? 0;
      maintenance += buildingMaintenance(state, b);
      tourism += buildingTourism(city, bid);
      if (bid === 'tlachtli' && civ?.civ === 'aztec' && hasCivic(civ, 'conservation')) tourism += 1;
      if (bid === 'thermalBath' && thermalBathGeothermalBonus(state, city)) tourism += 3;
      tourism += conservationWallTourism(civ, bid);
      if (bid === 'aquaticsCenter') {
        tourism += state.tiles.filter((wonderTile) => wonderTile.cityId === city.id && wonderTile.wonder &&
          (wonderTile.terrain === 'coast' || tileNeighbors(state, wonderTile).some((neighbor) => neighbor.terrain === 'coast'))).length * 2;
      }
      for (const cls of GREAT_PERSON_CLASSES) greatPeople[cls] += b.greatPeople?.[cls] ?? 0;
      if (civ?.civ === 'sweden') {
        if (bid === 'factory') greatPeople.engineer += 1;
        if (bid === 'university') greatPeople.scientist += 1;
      }
    }
    if (t.district.type === 'thanh' && civ && hasTech(civ, 'flight')) {
      tourism += y.culture - districtCultureBefore;
    }
    if (bolognaSuzerain && t.district.buildings.some((bid) => !t.district?.pillagedBuildings?.includes(bid))) {
      for (const cls of districtPointTypes) greatPeople[cls] += 1;
    }
  }
  if (civ?.leaderVariantId === 'tokugawa' && hasTech(civ, 'flight') && tokugawaCapitalAuraApplies(state, city)) {
    tourism += districtCount;
  }
  for (const bid of city.buildings) {
    if (cityBuildingIsPillaged(city, bid)) continue;
    const b = BUILDING_BY_ID[bid];
    if (!b) continue;
    const baseYields = buildingBaseYields(state, b);
    if (bid === 'sukiennice') y.gold += gameHasExpansion(state, 'riseAndFall') ? 2 : 3;
    else addYields(y, baseYields);
    if (bid === 'tsikhe' && civ?.age === 'golden') y.faith += 4;
    addYields(y, poweredBuildingYields(state, civ, b, city.powered === true));
    y.faith += buildingEraFaithBonus(state, city, bid);
    if (bid !== 'gurdwara' || gameHasExpansion(state, 'gatheringStorm')) housing += b.housing ?? 0;
    if (bid === 'pagoda' && !gameHasExpansion(state, 'gatheringStorm')) housing += 1;
    if (!isRegionalEntertainmentBuilding(bid)) amenities += (b.amenities ?? 0) +
      poweredAmenityBonus(state, b, city.powered === true);
    defense += b.defense ?? 0;
    maintenance += buildingMaintenance(state, b);
    tourism += buildingTourism(city, bid);
    if (bid === 'tlachtli' && civ?.civ === 'aztec' && hasCivic(civ, 'conservation')) tourism += 1;
    tourism += conservationWallTourism(civ, bid);
    for (const cls of GREAT_PERSON_CLASSES) greatPeople[cls] += b.greatPeople?.[cls] ?? 0;
    if (civ?.civ === 'sweden') {
      if (bid === 'factory') greatPeople.engineer += 1;
      if (bid === 'university') greatPeople.scientist += 1;
    }
  }
  if (gameHasExpansion(state, 'riseAndFall') && (city.loyalty ?? 100) >= 100 &&
      buildings.includes('monument') && !isBuildingPillaged(state, city, 'monument')) y.culture += 1;
  if (civ?.civ === 'khmer' && buildings.includes('prasat')) {
    y.culture += city.pop * 0.5;
    if (hasTech(civ, 'flight')) tourism += city.pop >= 20 ? 20 : city.pop >= 10 ? 10 : 0;
  }
  if (buildings.some((id) => BUILDING_BY_ID[id]?.sciencePerTwoCoastalTiles)) {
    y.science += Math.floor(state.tiles.filter((tile) => tile.cityId === city.id &&
      (tile.terrain === 'coast' || tile.terrain === 'lake')).length / 2);
  }
  if (civ?.civ === 'maori' && buildings.includes('marae')) {
    const cityTiles = state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === city.owner);
    const passableFeatureTiles = cityTiles.filter((tile) =>
      tile.naturalWonder || (!!tile.feature && !['ice', 'mountain'].includes(tile.feature)));
    y.culture += passableFeatureTiles.length;
    y.faith += passableFeatureTiles.length;
    // Flight's Tourism modifier also counts impassable feature tiles such as Ice.
    if (hasTech(civ, 'flight')) {
      tourism += cityTiles.filter((tile) => tile.naturalWonder || !!tile.feature).length;
    }
  }
  if (hasActivePolicy(civ, 'medinaQuarter') && specialtyDistricts >= 3) housing += 2;
  if (hasActivePolicy(civ, 'militaryResearch')) {
    y.science += cityBuildings(state, city).filter((id) =>
      ['militaryAcademy', 'seaport', 'renaissanceWalls', 'tsikhe'].includes(id),
    ).length * 2;
  }
  if (hasGovernorPromotion(state, city.id, 'magnus', 'industrialist')) {
    y.production += buildings.filter((id) => ['powerPlant', 'oilPowerPlant', 'nuclearPowerPlant'].includes(id)).length * 2;
  }
  // Regional Industrial Zone bonuses reach City Centers within six tiles.
  // Magnus's Vertical Integration allows these normally non-stacking bonuses
  // to combine. A Coal Power Plant's adjacency Production remains local.
  if (center) {
    // Each Thermal Bath adds its regional +2 Production once per covered
    // city, matching the Amenities handled in regionalEntertainmentAmenities.
    if (regionalThermalBathCovers(state, city)) y.production += 2;
    const regionalRangeBonus = state.civs.some((cityState) => cityState.isCityState && ['mexicoCity', 'toronto'].includes(cityState.civ)
      && hasSuzerainBonus(state, city.owner, cityState.id)) ? 3 : 0;
    const sources = state.tiles.filter((source) => {
      const sourceCity = source.cityId === undefined ? undefined : getCity(state, source.cityId);
      const industrialZone = !!source.district && (source.district.type === 'industrialZone' ||
        DISTRICT_BY_ID[source.district.type]?.replaces === 'industrialZone');
      return source.owner === city.owner && sourceCity?.owner === city.owner &&
        tileDistance(source, center) <= 6 + regionalRangeBonus && source.district?.complete &&
        !source.district.pillaged && industrialZone;
    });
    const verticalIntegration = hasGovernorPromotion(state, city.id, 'magnus', 'verticalIntegration');
    const factorySources = sources.filter((source) => source.district!.buildings.some((id) =>
      !source.district?.pillagedBuildings?.includes(id) && (id === 'factory' || BUILDING_BY_ID[id]?.replaces === 'factory')));
    if (factorySources.length) y.production += verticalIntegration ? 3 * factorySources.length : 3;
    const activeElectronicsFactories = sources.filter((source) => source.district!.buildings.includes('electronicsFactory') &&
      !source.district?.pillagedBuildings?.includes('electronicsFactory')).length;
    if (!gameHasExpansion(state, 'gatheringStorm') && activeElectronicsFactories) {
      // Standard Rules electronics factories extend the regional Factory
      // bonus from +3 to +4; Vertical Integration stacks each source.
      y.production += verticalIntegration ? activeElectronicsFactories : 1;
    }
    const regionalFactoryProduction = sources.map((source) => {
      const sourceCiv = getCiv(state, source.owner ?? -1);
      const sourceCity = source.cityId === undefined ? undefined : getCity(state, source.cityId);
      return source.district!.buildings.reduce((sum, id) => {
        if (source.district?.pillagedBuildings?.includes(id)) return sum;
        const def = BUILDING_BY_ID[id];
        return sum + (def ? poweredRegionalYields(state, sourceCiv, def, sourceCity?.powered === true).production ?? 0 : 0);
      }, 0);
    });
    y.production += verticalIntegration
      ? regionalFactoryProduction.reduce((sum, value) => sum + value, 0)
      : Math.max(0, ...regionalFactoryProduction);
    const oilPlantCount = sources.reduce((sum, source) => sum + source.district!.buildings.filter((id) =>
      id === 'oilPowerPlant' && !source.district?.pillagedBuildings?.includes(id)).length, 0);
    const nuclearPlantCount = sources.reduce((sum, source) => sum + source.district!.buildings.filter((id) =>
      id === 'nuclearPowerPlant' && !source.district?.pillagedBuildings?.includes(id)).length, 0);
    y.production += coalPowerPlantProduction + (verticalIntegration
      ? oilPlantCount * 3 + nuclearPlantCount * 4
      : Math.max(oilPlantCount ? 3 : 0, nuclearPlantCount ? 4 : 0));
    if (nuclearPlantCount) y.science += 3;
  }
  housing += state.tiles.filter((tile) => tile.owner === city.owner && tile.wonder)
    .reduce((sum, tile) => sum + (WONDER_BY_ID[tile.wonder!]?.housingEmpireWide ?? 0), 0);
  for (const t of state.tiles) {
    if (t.cityId !== city.id || !t.wonder) continue;
    const w = WONDER_BY_ID[t.wonder];
    if (!w) continue;
    if (!w.effectRadius) addYields(y, w.yields);
    housing += w.housing ?? 0;
    if (!w.amenitiesEmpireWide && !w.effectRadius) amenities += w.amenities ?? 0;
    defense += w.defense ?? 0;
    const wonderEra = ERA_ORDER.indexOf(w.era);
    const worldEra = ERA_ORDER.indexOf(state.worldEra);
    if (wonderEra >= 0 && worldEra >= 0) {
      const wonderTourism = 2 + Math.max(0, worldEra - wonderEra);
      const wishYouWereHereBonus = civ && governorForCity(state, city.id)?.civ.id === civ.id &&
        goldenAgeDedicationApplies(civ, 'wishYouWereHere') ? 50 : 0;
      tourism += Math.floor(wonderTourism * (civ?.civ === 'france' ? 2 : 1) * (1 + wishYouWereHereBonus / 100));
    }
    for (const cls of GREAT_PERSON_CLASSES) greatPeople[cls] += w.greatPeople?.[cls] ?? 0;
    if (cityFollowerBeliefReligions(state, city).some((religion) => religion.beliefs.includes('divineInspiration'))) y.faith += 4;
  }

  if (civ?.leaderVariantId === 'ludwigII') {
    const wonderSites = new Map<string, Tile>();
    for (const tile of state.tiles) {
      if (tile.cityId === city.id && tile.wonder) wonderSites.set(`${tile.q},${tile.r}`, tile);
    }
    for (const order of [...city.production, ...(city.productionBank ?? [])]) {
      if (order.kind !== 'wonder' || order.q === undefined || order.r === undefined) continue;
      const tile = getTile(state, order.q, order.r);
      if (tile?.cityId === city.id) wonderSites.set(`${tile.q},${tile.r}`, tile);
    }
    const cultureAdjacency = [...wonderSites.values()].reduce((sum, wonderTile) =>
      sum + adjacentDistrictCount(state, wonderTile) * 2, 0);
    y.culture += cultureAdjacency;
    if (hasTech(civ, 'castles')) tourism += cultureAdjacency;
  }

  for (const tile of state.tiles) {
    const wonder = tile.wonder ? WONDER_BY_ID[tile.wonder] : undefined;
    const targetCenter = getTile(state, city.q, city.r);
    if (tile.owner === city.owner && targetCenter && wonder?.effectRadius && wonder.radiusYields &&
      tileDistance(tile, targetCenter) <= wonder.effectRadius) addYields(y, wonder.radiusYields);
  }

  const followerBeliefReligions = cityFollowerBeliefReligions(state, city);
  const workEthicFollowers = gameHasExpansion(state, 'gatheringStorm') ? 0 : followerBeliefReligions
    .filter((religion) => religion.beliefs.includes('workEthic'))
    .reduce((sum, religion) => sum + (cityFollowers(state, city).find((entry) => entry.religion?.id === religion.id)?.followers ?? 0), 0);
  const predominantReligion = state.religions.find((religion) => religion.id === city.religion);
  if (followerBeliefReligions.some((religion) => religion.beliefs.includes('choralMusic'))) {
    if (gameHasExpansion(state, 'gatheringStorm')) {
      for (const tile of state.tiles) {
        if (tile.cityId !== city.id || !tile.district?.complete || tile.district.pillaged) continue;
        if (tile.district.type === 'holySite' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'holySite') y.faith += 1;
        if (tile.district.type === 'theaterSquare' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'theaterSquare') y.culture += 1;
      }
    } else {
      for (const buildingId of buildings) {
        const building = BUILDING_BY_ID[buildingId];
        if (buildingId === 'shrine' || buildingId === 'temple' || building?.replaces === 'temple') {
          y.culture += building?.yields?.faith ?? 0;
        }
      }
    }
  }
  if (predominantReligion && civ && receivesFounderBelief(state, civ, 'layMinistry', predominantReligion.id)) {
    for (const tile of state.tiles) {
      if (tile.cityId !== city.id || !tile.district?.complete || tile.district.pillaged) continue;
      if (tile.district.type === 'holySite' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'holySite') y.faith += 1;
      if (tile.district.type === 'theaterSquare' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'theaterSquare') y.culture += 1;
    }
  }
  if (followerBeliefReligions.some((religion) => religion.beliefs.includes('feedTheWorld'))) {
    for (const buildingId of buildings) {
      const building = BUILDING_BY_ID[buildingId];
      if ((buildingId === 'shrine' || buildingId === 'temple' || building?.replaces === 'temple') &&
          !isBuildingPillaged(state, city, buildingId)) {
        if (gameHasExpansion(state, 'gatheringStorm')) {
          y.food += 3;
          housing += 2;
        } else {
          y.food += building?.yields?.faith ?? 0;
        }
      }
    }
  }
  if (!gameHasExpansion(state, 'gatheringStorm') &&
      followerBeliefReligions.some((religion) => religion.beliefs.includes('religiousCommunity'))) {
    for (const buildingId of buildings) {
      const building = BUILDING_BY_ID[buildingId];
      if ((buildingId === 'shrine' || buildingId === 'temple' || building?.replaces === 'temple') &&
          !isBuildingPillaged(state, city, buildingId)) housing += 1;
    }
  }

  const audienceChamber = !!civ && state.cities.some((ownedCity) => ownedCity.owner === civ.id &&
    cityBuildings(state, ownedCity).includes('audienceChamber'));
  if (audienceChamber && governorForCity(state, city.id)) { housing += 4; amenities += 2; }
  amenities += regionalEntertainmentAmenities(state, city) + empireWonderAmenities(state, city);
  amenities += nationalParkAmenities(state, city);
  if (civ && state.civs.some((cityState) =>
    cityState.isCityState && cityState.civ === 'muscat' && hasSuzerainBonus(state, civ.id, cityState.id)) &&
    state.tiles.some((tile) => tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged &&
      (tile.district.type === 'commercialHub' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'commercialHub'))) {
    amenities += 1;
  }
  const activeProject = city.production[0]?.kind === 'project' ? PROJECT_BY_ID[city.production[0].id] : undefined;
  amenities += activeProject?.activeAmenities ?? 0;
  if (pantheonRiverGoddessApplies(state, city)) {
    housing += 2;
    amenities += 2;
  }
  if (hasActivePolicy(civ, 'retainers') && cityHasGarrisonedMilitaryUnit(state, city)) amenities += 1;
  if (followerBeliefReligions.some((religion) => religion.beliefs.includes('zenMeditation')) && specialtyDistricts >= 2) amenities += 1;
  if (hasActivePolicy(civ, 'liberalism') && specialtyDistricts >= 2) amenities += 1;
  if (civ?.civ === 'india' && gameHasExpansion(state, 'gatheringStorm')) {
    amenities += cityFollowers(state, city).filter((entry) => entry.religion !== null).length;
  }

  // Allocate each improved luxury type to the four cities that need it most.
  if (civ) {
    if (hasGovernorPromotion(state, city.id, 'reyna', 'landAcquisition')) {
      const foreignRoutesThroughCity = state.civs.flatMap((owner) => owner.tradeRoutes
        .filter((route) => owner.id !== city.owner && (route.toCity === city.id ||
          route.path?.some((point) => point.q === city.q && point.r === city.r))));
      y.gold += foreignRoutesThroughCity.length * 3;
    }
    if (hasGovernorPromotion(state, city.id, 'reyna', 'forestryManagement')) {
      y.gold += state.tiles.filter((tile) => tile.cityId === city.id && tile.feature && !tile.improvement &&
        !tile.district && !tile.wonder).length * 2;
    }
    if (hasGovernorPromotion(state, city.id, 'reyna', 'taxCollector')) y.gold += city.pop * 2;
    amenities += luxuryAmenitiesForCity(state, civ, city);
  }

  // Population yields.
  y.science += city.pop * 0.5;
  if (hasGovernorPromotion(state, city.id, 'pingala', 'researcher')) y.science += city.pop;
  if (hasGovernorPromotion(state, city.id, 'pingala', 'connoisseur')) y.culture += city.pop;
  // Civ VI population Culture follows a five-citizen cycle: first of each
  // cycle contributes 0.2, the fifth 0.4, and the middle three 0.3.
  let citizenCulture = 0;
  for (let citizen = 1; citizen <= city.pop; citizen++) {
    const position = ((citizen - 1) % 5) + 1;
    citizenCulture += position === 1 ? 0.2 : position === 5 ? 0.4 : 0.3;
  }
  y.culture += citizenCulture;

  // Destination Wonder yields are credited to the city receiving the routes.
  const destinationWonders = state.tiles
    .filter((tile) => tile.cityId === city.id && tile.owner === city.owner && tile.wonder)
    .map((tile) => WONDER_BY_ID[tile.wonder!])
    .filter((wonder) => wonder?.sciencePerTradeRouteToCity || wonder?.domesticRouteFaithToCity);
  if (destinationWonders.length) {
    for (const routeOwner of state.civs) {
      for (const route of routeOwner.tradeRoutes) {
        if (route.toCity !== city.id) continue;
        const origin = state.cities.find((candidate) => candidate.id === route.fromCity);
        if (!origin) continue;
        const domestic = origin.owner === city.owner;
        for (const wonder of destinationWonders) {
          y.science += wonder.sciencePerTradeRouteToCity ?? 0;
          if (domestic) y.faith += wonder.domesticRouteFaithToCity ?? 0;
        }
      }
    }
  }

  if (civ && city.foreignTradeRouteGoldBonus) {
    for (const routeOwner of state.civs) {
      for (const route of routeOwner.tradeRoutes) {
        if (route.toCity !== city.id) continue;
        const origin = state.cities.find((candidate) => candidate.id === route.fromCity);
        if (origin && origin.owner !== city.owner) y.gold += city.foreignTradeRouteGoldBonus;
      }
    }
  }
  if (civ?.civ === 'cree') {
    const destinationCampsAndPastures = state.tiles.filter((tile) => tile.cityId === city.id && !tile.improvementPillaged &&
      (tile.improvement === 'camp' || tile.improvement === 'pasture')).length;
    for (const routeOwner of state.civs) {
      for (const route of routeOwner.tradeRoutes) {
        if (route.toCity === city.id) y.gold += destinationCampsAndPastures;
      }
    }
  }

  // All trade-route yields belong to the origin city and are modified with its
  // other yields. Destination districts determine the route's yield package.
  if (civ) {
    for (const route of civ.tradeRoutes) {
      if (route.fromCity !== city.id) continue;
      const destination = state.cities.find((candidate) => candidate.id === route.toCity);
      const currentYields = destination ? routeYields(state, civ, city, destination, route.path).yields : route.yields;
      addYields(y, currentYields);
      const greatZimbabwe = state.tiles.find((tile) => tile.cityId === city.id && tile.owner === civ.id && tile.wonder === 'greatZimbabwe');
      if (greatZimbabwe) {
        y.gold += state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === civ.id && tile.resource &&
          RESOURCE_BY_ID[tile.resource]?.kind === 'bonus' && tileDistance(tile, greatZimbabwe) <= 3).length * 2;
      }
    }
    // Democracy and Wisselbanken grant yields to both ends of qualifying
    // routes to an Ally or a City-State the route owner controls.
    for (const routeOwner of state.civs) {
      for (const route of routeOwner.tradeRoutes) {
        if (route.toCity !== city.id) continue;
        const origin = state.cities.find((candidate) => candidate.id === route.fromCity);
        const destinationOwner = getCiv(state, city.owner);
        if (!origin || !destinationOwner) continue;
        const alliedDestination = !destinationOwner.isCityState && hasActiveAlliance(routeOwner.diplomacy[destinationOwner.id]);
        const suzerainedCityStateDestination = destinationOwner.isCityState && getSuzerain(state, destinationOwner.id) === routeOwner.id;
        if (hasGovernmentEffect(routeOwner, 'democracy') && (alliedDestination || suzerainedCityStateDestination)) {
          y.food += 4;
          y.production += 4;
        }
        if (hasActivePolicy(routeOwner, 'wisselbanken') && (alliedDestination || suzerainedCityStateDestination)) {
          y.food += 2;
          y.production += 2;
        }
      }
    }
    if (civ.civ === 'egypt' && !civ.leaderVariantId) {
      for (const traderCiv of state.civs) {
        if (traderCiv.id === civ.id) continue;
        y.gold += traderCiv.tradeRoutes.filter((route) => route.toCity === city.id).length * 2;
      }
    }
  }

  if (hasGovernorPromotion(state, city.id, 'reyna', 'renewableSubsidizer')) {
    const renewableIds = new Set(['offshoreWindFarm', 'solarFarm', 'windFarm', 'geothermalPlant']);
    y.gold += state.tiles.filter((tile) => tile.cityId === city.id && tile.improvement &&
      renewableIds.has(tile.improvement) && !tile.improvementPillaged).length * 2;
    y.gold += state.tiles.filter((tile) => tile.cityId === city.id && tile.district?.type === 'dam' &&
      tile.district.complete && !tile.district.pillaged && tile.district.buildings.includes('hydroelectricDam') &&
      !tile.district.pillagedBuildings?.includes('hydroelectricDam')).length * 2;
  }

  if (civ && goldenAgeDedicationApplies(civ, 'heartbeatSteam')) y.production += campusAdjacencyScience;
  if (civ && goldenAgeDedicationApplies(civ, 'penBrushVoice')) y.culture += specialtyDistricts;

  // Envoy yields are local to the capital and eligible district buildings.
  if (civ) addYields(y, cityStateYieldBonus(state, civ, city));

  if (hasActivePolicy(civ, 'meritocracy')) y.culture += specialtyDistricts;
  y.culture += specialtyDistricts * (mods.culturePerSpecialtyDistrict ?? 0);

  if (hasGovernmentEffect(civ, 'autocracy')) {
    let qualifyingBuildings = city.buildings.filter((id) => id === 'palace').length;
    for (const tile of state.tiles) {
      if (tile.cityId !== city.id || !tile.district?.complete || tile.district.pillaged) continue;
      const district = DISTRICT_BY_ID[tile.district.type];
      if (tile.district.type !== 'governmentPlaza' && district?.replaces !== 'governmentPlaza' &&
          tile.district.type !== 'diplomaticQuarter' && district?.replaces !== 'diplomaticQuarter') continue;
      qualifyingBuildings += (tile.district.buildings ?? []).filter((id) =>
        !tile.district?.pillagedBuildings?.includes(id)).length;
    }
    y.food += qualifyingBuildings;
    y.production += qualifyingBuildings;
    y.gold += qualifyingBuildings;
    y.science += qualifyingBuildings;
    y.culture += qualifyingBuildings;
    y.faith += qualifyingBuildings;
  }

  // Flat modifiers.
  if (city.isCapital && hasActivePolicy(civ, 'godKing')) {
    y.gold += 1;
    y.faith += 1;
  }
  y.food += mods.cityFood ?? 0;
  y.production += mods.cityProduction ?? 0;
  y.gold += mods.cityGold ?? 0;
  y.science += mods.cityScience ?? 0;
  y.culture += mods.cityCulture ?? 0;
  y.faith += mods.cityFaith ?? 0;
  if (civ?.civ === 'china' && civ.leaderVariantId === 'yongle' && city.pop >= 10 &&
      gameHasExpansion(state, 'riseAndFall')) {
    y.gold += city.pop * 2;
    y.science += city.pop;
    y.culture += city.pop;
  }
  if (civ && hasGovernorPromotion(state, city.id, 'moksha', 'bishop')) y.faith += specialtyDistricts * 2;

  if (civ?.civ === 'mali' && civ.leaderVariantId === 'sundiataKeita') {
    const housedWritings = (state.greatWorks ?? []).filter((work) =>
      work.ownerId === civ.id && work.cityId === city.id && work.type === 'writing').length;
    // Sogolon's Great Work yields belong to the city housing each Writing.
    // Add them before city modifiers so Mali's Production penalty and local
    // Production bonuses apply to the +2 Production as they do to other yields.
    y.gold += housedWritings * 4;
    y.production += housedWritings * 2;
  }

  if (hasActivePolicy(civ, 'rationalism')) {
    const rationalismPct = (city.pop >= 15 ? 50 : 0) + (campusAdjacencyScience >= 4 ? 50 : 0);
    y.science += campusBuildingScience * rationalismPct / 100;
  }
  if (hasActivePolicy(civ, 'freeMarket')) {
    y.gold += commercialHubBuildingGold;
    commercialHubGold += commercialHubBuildingGold;
  }
  if (hasActivePolicy(civ, 'grandOpera')) y.culture += theaterSquareBuildingCulture;

  const originalCapital = civ
    ? state.cities.find((candidate) => candidate.originalCapital && candidate.originalOwner === civ.id)
      ?? state.cities.find((candidate) => candidate.owner === civ.id && candidate.isCapital)
    : undefined;
  const originalCapitalTile = originalCapital ? getTile(state, originalCapital.q, originalCapital.r) : undefined;
  const cityCenterTile = getTile(state, city.q, city.r);
  if (civ?.civ === 'kongo' && city.owner === civ.id) {
    const nkisiWorks = (city.relicsStored ?? 0) + (state.greatWorks ?? []).filter((work) =>
      work.ownerId === civ.id && work.cityId === city.id &&
      (work.type === 'artifact' || work.type === 'relic' || work.type === 'art' && work.subtype === 'sculpture'),
    ).length;
    y.food += nkisiWorks * 2;
    y.production += nkisiWorks * 2;
    y.faith += nkisiWorks;
    y.gold += nkisiWorks * 4;
  }
  const colonialTaxesPct = hasActivePolicy(civ, 'colonialTaxes') && originalCapitalTile && cityCenterTile &&
    cityCenterTile.continent !== originalCapitalTile.continent ? 25 : 0;
  const colonialTaxesProductionPct = colonialTaxesPct ? 10 : 0;
  const activeGovernor = governorForCity(state, city.id);
  const casaGovernorPct = civ && activeGovernor?.civ.id === civ.id && hasEstablishedGovernor(state, city.id) &&
    originalCapitalTile && cityCenterTile && cityCenterTile.continent !== originalCapitalTile.continent
      ? state.tiles.filter((tile) => tile.owner === civ.id && tile.wonder)
        .reduce((sum, tile) => sum + (WONDER_BY_ID[tile.wonder!]?.governorBonusOffOriginalCapitalContinentPct ?? 0), 0)
      : 0;
  const currentCapital = civ ? state.cities.find((candidate) => candidate.owner === civ.id && candidate.isCapital) : undefined;
  const currentCapitalTile = currentCapital ? getTile(state, currentCapital.q, currentCapital.r) : undefined;
  const nzingaContinentYieldPct = civ?.civ === 'kongo' && civ.leaderVariantId === 'nzingaMbande' &&
    cityCenterTile && currentCapitalTile
      ? cityCenterTile.continent === currentCapitalTile.continent ? 10 : -15
      : 0;
  // Ix Mutal Ajaw contributes a per-city Yield Modifier for the six standard
  // yields. Fold it into each yield's existing percentage modifier so it stacks
  // additively with other city modifiers, as the game data's modifier type does.
  const mayaCityYieldPct = civ?.civ === 'maya' && !city.isCapital && cityCenterTile && currentCapitalTile
    ? tileDistance(cityCenterTile, currentCapitalTile) <= 6 ? 10 : -15
    : 0;
  // Percent modifiers.
  const pct = (base: number, p: number | undefined) => base * (1 + (p ?? 0) / 100);
  y.food = pct(y.food, (mods.foodPct ?? 0) + nzingaContinentYieldPct + mayaCityYieldPct);
  const localProductionPct = state.tiles.reduce((sum, tile) => {
    if (tile.cityId !== city.id || !tile.wonder) return sum;
    return sum + (WONDER_BY_ID[tile.wonder]?.localProductionPct ?? 0);
  }, 0);
  const robberBaronsProductionPct = hasActivePolicy(civ, 'robberBarons') &&
    buildings.some((id) => id === 'factory' || BUILDING_BY_ID[id]?.replaces === 'factory') ? 25 : 0;
  const victoriaIndustrialBuildingPct = civ?.civ === 'england' && civ.leaderVariantId === 'victoriaAgeOfSteam' && city.owner === civ.id
    ? cityBuildings(state, city).filter((id) => BUILDING_BY_ID[id]?.district === 'industrialZone').length * 10
    : 0;
  const productionPctPerCommercialHubOrEncampment = mods.productionPerCommercialHubEncampmentPct ?? 0;
  const governmentLocalProductionPct = state.tiles.filter((tile) => tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged &&
    (tile.district.type === 'commercialHub' || tile.district.type === 'encampment' ||
      DISTRICT_BY_ID[tile.district.type]?.replaces === 'commercialHub' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'encampment')).length *
    productionPctPerCommercialHubOrEncampment;
  const governorEstablishedHere = activeGovernor?.civ.id === civ?.id && hasEstablishedGovernor(state, city.id);
  if (gameHasExpansion(state, 'riseAndFall') && hasGovernmentEffect(civ, 'communism') && governorEstablishedHere) {
    y.production += city.pop * 0.6;
  }
  if (gameHasExpansion(state, 'riseAndFall') && hasGovernmentEffect(civ, 'theocracy') && governorEstablishedHere) {
    y.faith += city.pop * 0.5;
  }
  const mapucheGovernorBonus = civ?.civ === 'mapuche' && governorEstablishedHere ? (city.originalOwner === civ.id ? 5 : 15) : 0;
  y.production = pct(y.production, (mods.productionPct ?? 0) + nzingaContinentYieldPct + mayaCityYieldPct + mapucheGovernorBonus + localProductionPct + governmentLocalProductionPct + colonialTaxesProductionPct + casaGovernorPct + robberBaronsProductionPct + victoriaIndustrialBuildingPct + Math.min(15, workEthicFollowers));
  const merchantRepublicGovernorPct = hasGovernmentEffect(civ, 'merchantRepublic') &&
    gameHasExpansion(state, 'riseAndFall') &&
    civ && activeGovernor?.civ.id === civ.id && hasEstablishedGovernor(state, city.id) ? 10 : 0;
  const robberBaronsGoldPct = hasActivePolicy(civ, 'robberBarons') && buildings.includes('stockExchange') ? 50 : 0;
  const goldPct = (mods.goldPct ?? 0) + nzingaContinentYieldPct + mayaCityYieldPct + colonialTaxesPct + casaGovernorPct + merchantRepublicGovernorPct + robberBaronsGoldPct;
  y.gold = pct(y.gold, goldPct);
  commercialHubGold = pct(commercialHubGold, goldPct);
  // Aksumite Faith is part of the city's Faith output and therefore receives
  // Faith modifiers before Menelik converts that output into other yields.
  if (civ?.civ === 'ethiopia') {
    const improvedResourceCopies = new Map<string, number>();
    for (const tile of state.tiles) {
      if (tile.cityId !== city.id || tile.owner !== city.owner || !tile.resource || !tile.improvement || tile.improvementPillaged) continue;
      const resource = RESOURCE_BY_ID[tile.resource];
      if (!resource || tile.improvement !== resourceImprovementForTile(resource, tile)) continue;
      improvedResourceCopies.set(tile.resource, (improvedResourceCopies.get(tile.resource) ?? 0) + 1);
    }
    // Each improved copy grants +1 Faith for every improved copy of that
    // resource type owned by the city, so N copies contribute N squared.
    y.faith += [...improvedResourceCopies.values()].reduce((total, copies) => total + copies * copies, 0);
  }
  const pingalaLibrarianPct = hasGovernorPromotion(state, city.id, 'pingala', 'librarian') ? 15 : 0;
  const monasticismSciencePct = hasActivePolicy(civ, 'monasticism') && state.tiles.some((tile) =>
    tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged &&
    (tile.district.type === 'holySite' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'holySite')) ? 75 : 0;
  const arabiaWorshipBuildingPct = civ?.civ === 'arabia' && civ.leaderVariantId !== 'saladinSultan' &&
    state.religions.some((religion) => religion.founder === civ.id &&
      buildings.some((id) => !!BUILDING_BY_ID[id]?.worshipBelief && religion.beliefs.includes(BUILDING_BY_ID[id]!.worshipBelief!))) ? 10 : 0;
  const localSciencePct = state.tiles.reduce((sum, tile) => {
    if (tile.cityId !== city.id || !tile.wonder) return sum;
    return sum + (WONDER_BY_ID[tile.wonder]?.localSciencePct ?? 0);
  }, 0);
  const hwarangPct = civ?.civ === 'korea' && civ.leaderVariantId !== 'sejong' && governorEstablishedHere && activeGovernor
    ? activeGovernor.governor.promotions.length * 3 : 0;
  const localCulturePct = state.tiles.reduce((sum, tile) => {
    if (tile.cityId !== city.id || !tile.wonder) return sum;
    return sum + (WONDER_BY_ID[tile.wonder]?.localCulturePct ?? 0);
  }, 0);
  const localFaithPct = state.tiles.reduce((sum, tile) => {
    if (tile.cityId !== city.id || !tile.wonder) return sum;
    return sum + (WONDER_BY_ID[tile.wonder]?.localFaithPct ?? 0);
  }, 0);
  y.faith = pct(y.faith, (mods.faithPct ?? 0) + nzingaContinentYieldPct + mayaCityYieldPct + casaGovernorPct + localFaithPct + arabiaWorshipBuildingPct);
  // Convert the modified Faith total before applying city Science/Culture
  // modifiers, so those modifiers affect the full yield the city generates.
  if (civ?.civ === 'ethiopia' && center?.hills) {
    y.science += y.faith * 0.15;
    y.culture += y.faith * 0.15;
  }
  y.science = pct(y.science, (mods.sciencePct ?? 0) + nzingaContinentYieldPct + mayaCityYieldPct + localSciencePct + pingalaLibrarianPct + monasticismSciencePct + hwarangPct + arabiaWorshipBuildingPct);
  y.culture = pct(y.culture, (mods.culturePct ?? 0) + nzingaContinentYieldPct + mayaCityYieldPct + mapucheGovernorBonus + localCulturePct + pingalaLibrarianPct + hwarangPct + arabiaWorshipBuildingPct);

  housing += mods.housing ?? 0;
  amenities += mods.amenities ?? 0;
  // War weariness reduces the city's actual Amenities as well as its priority
  // when Luxury copies are allocated among cities.
  amenities -= Math.max(0, city.warWearinessAmenities ?? 0);
  if (hasGovernmentEffect(civ, 'classicalRepublic') && districtCount > 0) {
    amenities += 1;
    // Base Game's inherent bonus is Amenity only. Rise & Fall added Housing.
    if (gameHasExpansion(state, 'riseAndFall')) housing += 1;
  }
  if (hasGovernmentEffect(civ, 'monarchy')) {
    housing += cityBuildings(state, city).filter((id) =>
      ['walls', 'medievalWalls', 'renaissanceWalls', 'tsikhe'].includes(id)).length;
  }
  if (hasActivePolicy(civ, 'insulae') && specialtyDistricts >= 2) housing += 1;
  if (hasActiveGovernment(civ, 'democracy') && hasActivePolicy(civ, 'newDeal') && specialtyDistricts >= 3) {
    housing += 4;
    amenities += 2;
  }
  defense += mods.cityDefense ?? 0;

  // Gathering Storm removed the free population Amenity from non-capital
  // cities. Its Palace Amenity is already counted above for the capital.
  const amenitiesNeeded = gameHasExpansion(state, 'gatheringStorm')
    ? Math.ceil(city.pop / 2)
    : Math.floor(Math.max(0, city.pop - 1) / 2);
  const amenitySurplus = amenities - amenitiesNeeded;
  const gatheringStormAmenities = gameHasExpansion(state, 'gatheringStorm');
  const scotlandHappyThreshold = gatheringStormAmenities ? 3 : 1;
  const scotlandEcstaticThreshold = gatheringStormAmenities ? 5 : 3;
  const scotlandHappinessBonus = civ?.civ === 'scotland'
    ? amenitySurplus >= scotlandEcstaticThreshold ? 2 : amenitySurplus >= scotlandHappyThreshold ? 1 : 0
    : 0;
  let growthMult = 1;
  let yieldMult = 1;
  // The August 2020 increase to positive thresholds is Gathering Storm-only.
  if (amenitySurplus >= (gatheringStormAmenities ? 5 : 3)) {
    growthMult = 1.2;
    // December 2020 raised Gathering Storm's positive Amenity yield bonuses;
    // Base Game and Rise & Fall retain the original 5%/10% values.
    yieldMult = gatheringStormAmenities ? 1.2 : 1.1;
  } else if (amenitySurplus >= (gatheringStormAmenities ? 3 : 1)) {
    growthMult = 1.1;
    yieldMult = gatheringStormAmenities ? 1.1 : 1.05;
  } else if (amenitySurplus <= -7) {
    // Gathering Storm changed the Revolt non-Food penalty from -60% to -40%.
    growthMult = 0;
    yieldMult = gatheringStormAmenities ? 0.6 : 0.4;
  } else if (amenitySurplus <= -5) {
    // Unrest spans -6 to -5 and stops city growth in both profiles.
    growthMult = 0;
    yieldMult = 0.7;
  } else if (amenitySurplus <= -3) {
    // Unhappy: -4 to -3 Amenities.
    growthMult = 0.7;
    yieldMult = gatheringStormAmenities ? 0.8 : 0.9;
  } else if (amenitySurplus <= -1) {
    // Displeased: -2 to -1 Amenities.
    growthMult = 0.85;
    yieldMult = gatheringStormAmenities ? 0.9 : 0.95;
  }
  if (yieldMult > 1 && (mods.amenityYieldBonusPct ?? 0) > 0) {
    yieldMult = 1 + (yieldMult - 1) * (1 + mods.amenityYieldBonusPct! / 100);
  }
  const scotlandYieldBonus = scotlandHappinessBonus * 0.05;
  if (city.pop >= housing + 5) growthMult = 0;
  else if (city.pop >= housing) growthMult *= 0.25;
  else if (city.pop >= housing - 1) growthMult *= 0.5;
  const colonialGrowth = hasActivePolicy(civ, 'colonialOffices') && originalCapitalTile && cityCenterTile &&
    cityCenterTile.continent !== originalCapitalTile.continent ? 15 : 0;
  const mitlaGrowth = civ && state.civs.some((cityState) => cityState.isCityState && cityState.alive &&
    cityState.civ === 'mitla' && !cityState.diplomacy[civ.id]?.war && hasSuzerainBonus(state, civ.id, cityState.id)) &&
    state.tiles.some((tile) => tile.cityId === city.id && tile.district?.complete &&
      (tile.district.type === 'campus' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'campus')) ? 15 : 0;
  const magnusSurplusGrowth = hasGovernorPromotion(state, city.id, 'magnus', 'surplusLogistics') ? 20 : 0;
  growthMult *= 1 + ((mods.growthPct ?? 0) + colonialGrowth + mitlaGrowth + magnusSurplusGrowth) / 100;
  const loyalty = gameHasExpansion(state, 'riseAndFall')
    ? Math.max(0, Math.min(100, city.loyalty ?? 100))
    : 100;
  let loyaltyYieldMult = 1;
  if (loyalty > 50 && loyalty <= 75) {
    loyaltyYieldMult = 0.75;
    yieldMult *= 0.75;
    growthMult *= 0.75;
  } else if (loyalty > 25 && loyalty <= 50) {
    loyaltyYieldMult = 0.5;
    yieldMult *= 0.5;
    growthMult *= 0.25;
  } else if (loyalty <= 25) {
    loyaltyYieldMult = 0;
    yieldMult = 0;
    growthMult = 0;
  }
  for (const k of Object.keys(y) as (keyof Yields)[]) {
    if (k !== 'food') y[k] *= yieldMult +
      (k === 'science' || k === 'production' ? scotlandYieldBonus * loyaltyYieldMult : 0);
  }
  commercialHubGold *= yieldMult;
  y.food *= loyaltyYieldMult;
  if (activeProject?.activeProductionYield) {
    const districtProjectBonusPct = activeProject.district ? (mods.districtProjectYieldPct ?? 0) : 0;
    const projectYieldPct = (activeProject.activeProductionYieldPct ?? 15) *
      (1 + districtProjectBonusPct / 100);
    y[activeProject.activeProductionYield] += y.production * projectYieldPct / 100;
  }

  grossFood = y.food;
  const foodConsumption = city.pop * 2;
  let foodSurplus = grossFood - foodConsumption;
  // Housing/Amenity growth modifiers scale stored positive growth only; they
  // never erase or reduce the actual Food deficit that causes starvation.
  if (foodSurplus > 0) foodSurplus *= growthMult;
  const need = growthNeeded(city.pop, state.gameSpeed);
  let turnsToGrow = foodSurplus > 0 ? Math.ceil((need - city.food) / foodSurplus) : 0;

  // Great people points percentage.
  const empireBuildings = city.isCapital
    ? state.cities.filter((ownedCity) => ownedCity.owner === city.owner)
      .flatMap((ownedCity) => cityBuildings(state, ownedCity))
    : [];
  for (const cls of GREAT_PERSON_CLASSES) {
    const pingalaGrantsPct = hasGovernorPromotion(state, city.id, 'pingala', 'grants') ? 100 : 0;
    const culturalAllianceRoute = !!civ && (civ.diplomacy ? Object.entries(civ.diplomacy).some(([allyId, relation]) => {
      if (!hasActiveAlliance(relation, 'cultural')) return false;
      const hasRoute = civ.tradeRoutes.some((route) => route.fromCity === city.id &&
        state.cities.find((destination) => destination.id === route.toCity)?.owner === Number(allyId));
      return hasRoute;
    }) : false);
    const allianceDistrictPoints = culturalAllianceRoute
      ? state.tiles.filter((tile) => tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged &&
          (DISTRICT_BY_ID[tile.district.type]?.greatPeople?.[cls] ?? 0) > 0).length
      : 0;
    const capitalPolicyPoints = city.isCapital
      ? cls === 'scientist' ? mods.greatScientistPoints ?? 0
        : cls === 'prophet' ? mods.greatProphetPoints ?? 0
          : cls === 'general' ? mods.greatGeneralPoints ?? 0 : 0
      : 0;
    const militaryOrganizationPoints = city.isCapital && cls === 'general' && hasActivePolicy(civ, 'militaryOrganization')
      ? empireBuildings.filter((id) => id === 'armory').length * 2 +
        empireBuildings.filter((id) => id === 'militaryAcademy').length * 4
      : 0;
    const scotlandDistrictPoints = scotlandHappinessBonus &&
      (cls === 'scientist' || cls === 'engineer')
      ? state.tiles.filter((tile) => tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged &&
          (cls === 'scientist'
            ? (tile.district.type === 'campus' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'campus')
            : (tile.district.type === 'industrialZone' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'industrialZone'))).length * scotlandHappinessBonus
      : 0;
    let v = civ?.civ === 'kongo' && civ.leader === 'Mvemba a Nzinga' && cls === 'prophet' ? 0 :
      (greatPeople[cls] + allianceDistrictPoints + capitalPolicyPoints + militaryOrganizationPoints + scotlandDistrictPoints) *
      (1 + ((mods.greatPeoplePct ?? 0) + pingalaGrantsPct) / 100);
    if (city.isCapital && cls === 'scientist') {
      v += empireBuildings.filter((id) => id === 'university').length * (mods.greatScientistPerUniversity ?? 0);
      v += empireBuildings.filter((id) => id === 'researchLab').length * (mods.greatScientistPerResearchLab ?? 0);
    }
    if (city.isCapital && cls === 'engineer') {
      v += mods.greatEngineerPoints ?? 0;
      v += empireBuildings.filter((id) => id === 'workshop').length * (mods.greatEngineerPerWorkshop ?? 0);
      v += empireBuildings.filter((id) => id === 'factory').length * (mods.greatEngineerPerFactory ?? 0);
      v += empireBuildings.filter((id) => ['powerPlant', 'oilPowerPlant', 'nuclearPowerPlant'].includes(id)).length * (mods.greatEngineerPerPowerPlant ?? 0);
    }
    if (cls === 'general') v *= 1 + (mods.greatGeneralPct ?? 0) / 100;
    if (cls === 'scientist') v *= 1 + (mods.greatScientistPct ?? 0) / 100;
    if (cls === 'prophet') v *= 1 + (mods.greatProphetPct ?? 0) / 100;
    if (civ?.civ === 'kongo' && ['artist', 'musician', 'merchant'].includes(cls)) v *= 1.5;
    // Mana prevents Māori from earning Great Writers; those points do not
    // convert into another yield.
    if (civ?.civ === 'maori' && cls === 'writer') v = 0;
    greatPeople[cls] = v;
  }
  tourism += state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === city.owner &&
    tile.improvement === 'skiResort' && !tile.improvementPillaged && !!center && tileDistance(tile, center) <= 3)
    .reduce((sum, tile) => sum + Math.max(0, tileAppeal(state, tile)), 0);

  const inAnarchy = (civ?.anarchyTurnsRemaining ?? 0) > 0;
  if (inAnarchy) {
    for (const key of Object.keys(y) as (keyof Yields)[]) y[key] = 0;
    commercialHubGold = 0;
    grossFood = 0;
    foodSurplus = 0;
    turnsToGrow = 0;
    tourism = 0;
    for (const cls of GREAT_PERSON_CLASSES) greatPeople[cls] = 0;
  }

  return {
    yields: y,
    commercialHubGold,
    grossFood,
    foodConsumption,
    foodSurplus,
    growthNeeded: need,
    turnsToGrow,
    housing,
    amenities,
    amenitiesNeeded,
    loyalty,
    loyaltyPerTurn: city.loyaltyPerTurn ?? 0,
    workedTiles: worked,
    specialistSlots,
    specialists,
    districtCount,
    specialtyDistricts,
    maintenance,
    tourism,
    greatPeople,
    defense,
    buildings,
  };
}

export interface CivYields {
  yields: Yields;
  maintenance: number;
  unitMaintenance: number;
  tourism: number;
  science: number;
  culture: number;
  goldIncome: number;
  faithIncome: number;
  greatPeople: Record<GreatPersonClass, number>;
}

export function civYields(state: GameState, civ: Civ): CivYields {
  const mods = civMods(state, civ);
  const total = emptyYields();
  let maintenance = 0;
  let tourism = 0;
  let unitMaintenance = 0;
  const greatPeople: Record<GreatPersonClass, number> = {
    scientist: 0, engineer: 0, merchant: 0, general: 0, admiral: 0, prophet: 0, writer: 0, artist: 0, musician: 0,
  };
  const workedAssignments = new Map<number, WorkedTileAssignments>();
  const assignmentsFor = (ownerId: number): WorkedTileAssignments => {
    let assignments = workedAssignments.get(ownerId);
    if (!assignments) {
      assignments = workedTilesByCity(state, ownerId);
      workedAssignments.set(ownerId, assignments);
    }
    return assignments;
  };
  for (const city of state.cities) {
    if (city.owner !== civ.id) continue;
    const st = cityStats(state, city, assignmentsFor(civ.id));
    addYields(total, st.yields);
    maintenance += st.maintenance;
    tourism += st.tourism;
    for (const cls of GREAT_PERSON_CLASSES) greatPeople[cls] += st.greatPeople[cls];
  }
  for (const [allyId, relation] of Object.entries(civ.diplomacy)) {
    const ally = getCiv(state, Number(allyId));
    if (!ally?.alive) continue;
    const culturalAlliance = allianceAgreement(relation, 'cultural');
    const religiousAlliance = allianceAgreement(relation, 'religious');
    if (culturalAlliance && culturalAlliance.turns > 0 && culturalAlliance.level >= 3) {
      for (const allyCity of state.cities.filter((city) => city.owner === ally.id)) {
        const allyCityStats = cityStats(state, allyCity, assignmentsFor(ally.id));
        total.culture += allyCityStats.yields.culture * 0.1;
        tourism += allyCityStats.tourism * 0.2;
      }
    }
    if (religiousAlliance && religiousAlliance.turns > 0 && religiousAlliance.level >= 3 && ally.religion !== null) {
      for (const ownCity of state.cities.filter((city) => city.owner === civ.id)) {
        total.faith += cityFollowers(state, ownCity).find((entry) => entry.religion === ally.religion)?.followers ?? 0;
      }
    }
  }
  if (state.tiles.some((tile) => tile.owner === civ.id && tile.wonder === 'biosphere')) {
    // Biosphere triples renewable output and grants Tourism equal to that
    // output, including Cardiff and free renewable power from governments.
    const renewableImprovementPower = state.tiles.filter((tile) => tile.owner === civ.id && tile.improvement && !tile.improvementPillaged)
      .reduce((sum, tile) => sum + (IMPROVEMENT_BY_ID[tile.improvement!]?.powerOutput ?? 0) +
        (tile.cityId !== undefined && hasGovernorPromotion(state, tile.cityId, 'reyna', 'renewableSubsidizer') &&
          ['offshoreWindFarm', 'solarFarm', 'windFarm', 'geothermalPlant'].includes(tile.improvement!) ? 2 : 0), 0);
    const hydroPower = state.tiles.filter((tile) => tile.owner === civ.id && tile.district?.type === 'dam' &&
      tile.district.complete && !tile.district.pillaged && tile.district.buildings.includes('hydroelectricDam') &&
      !tile.district.pillagedBuildings?.includes('hydroelectricDam'))
      .reduce((sum, tile) => sum + (BUILDING_BY_ID.hydroelectricDam?.powerOutput ?? 6) +
        (tile.cityId !== undefined && hasGovernorPromotion(state, tile.cityId, 'reyna', 'renewableSubsidizer') ? 2 : 0), 0);
    const cardiffPower = state.civs.some((cityState) => cityState.isCityState && cityState.civ === 'cardiff' &&
      hasSuzerainBonus(state, civ.id, cityState.id))
      ? state.cities.filter((city) => city.owner === civ.id)
        .reduce((sum, city) => sum + cityBuildings(state, city).filter((id) => ['lighthouse', 'shipyard', 'seaport'].includes(id)).length * 2, 0)
      : 0;
    const governmentPower = hasActiveGovernment(civ, 'syntheticTechnocracy')
      ? state.cities.filter((city) => city.owner === civ.id).length * 3
      : 0;
    tourism += (renewableImprovementPower + hydroPower + cardiffPower + governmentPower) * 3;
  }
  const goldenGateBridgeCities = new Set(state.tiles.filter((tile) =>
    tile.owner === civ.id && tile.wonder === 'goldenGateBridge' && tile.cityId !== undefined,
  ).map((tile) => tile.cityId!));
  const doubledNationalParkCities = new Set(goldenGateBridgeCities);
  if (goldenAgeDedicationApplies(civ, 'wishYouWereHere')) {
    for (const city of state.cities) {
      if (city.owner === civ.id && governorForCity(state, city.id)?.civ.id === civ.id) doubledNationalParkCities.add(city.id);
    }
  }
  if (hasTech(civ, 'flight')) {
    // These improvement Culture yields convert to Tourism after Flight, even
    // outside a Golden Gate Bridge city; that Wonder's city bonus is separate.
    tourism += state.tiles.filter((tile) => tile.owner === civ.id && tile.improvement === 'greatWall' && !tile.improvementPillaged)
      .reduce((sum, tile) => sum + tileYields(state, tile, civ).culture, 0);
    tourism += state.tiles.filter((tile) => tile.owner === civ.id && tile.improvement === 'sphinx' && !tile.improvementPillaged)
      .reduce((sum, tile) => sum + tileYields(state, tile, civ).culture, 0);
    tourism += state.tiles.filter((tile) => tile.owner === civ.id && tile.improvement === 'chateau' && !tile.improvementPillaged)
      .reduce((sum, tile) => sum + tileYields(state, tile, civ).culture, 0);
    tourism += state.tiles.filter((tile) => tile.owner === civ.id && tile.improvement === 'pairidaeza' && !tile.improvementPillaged)
      .reduce((sum, tile) => sum + tileYields(state, tile, civ).culture, 0);
    tourism += state.tiles.filter((tile) => tile.owner === civ.id && tile.improvement === 'chemamull' && !tile.improvementPillaged)
      .reduce((sum, tile) => sum + tileYields(state, tile, civ).culture, 0);
    if (civ.civ === 'gaul') {
      tourism += state.tiles.filter((tile) => tile.owner === civ.id && tile.improvement === 'mine' && !tile.improvementPillaged)
        .reduce((sum, tile) => sum + tileYields(state, tile, civ).culture, 0);
    }
    if (civ.civ === 'indonesia') {
      tourism += state.tiles.filter((tile) => tile.owner === civ.id && tile.improvement === 'kampung' && !tile.improvementPillaged)
        .reduce((sum, tile) => sum + tileYields(state, tile, civ).food, 0);
    }
    if (civ.civ === 'scotland') {
      tourism += state.tiles.filter((tile) => tile.owner === civ.id && tile.improvement === 'golfCourse' && !tile.improvementPillaged)
        .reduce((sum, tile) => sum + tileYields(state, tile, civ).culture, 0);
    }
    tourism += state.tiles.filter((tile) => tile.owner === civ.id && tile.cityId !== undefined && goldenGateBridgeCities.has(tile.cityId) &&
      tile.improvement && !tile.improvementPillaged &&
      ((IMPROVEMENT_BY_ID[tile.improvement]?.yields?.culture ?? 0) > 0 || tile.improvement === 'greatWall' ||
        tile.improvement === 'iceHockeyRink' ||
        (tile.improvement === 'colossalHead' && civ.civics.includes('humanism')) ||
        (tile.improvement === 'seastead' && tileNeighbors(state, tile).some((neighbor) => neighbor.feature === 'reef'))))
      .reduce((sum, tile) => sum + tileYields(state, tile, civ).culture, 0);
    tourism += state.tiles.filter((tile) => tile.owner === civ.id && tile.cityId !== undefined && goldenGateBridgeCities.has(tile.cityId) &&
      ['kurgan', 'colossalHead', 'rockHewnChurch'].includes(tile.improvement ?? '') && !tile.improvementPillaged)
      .reduce((sum, tile) => sum + tileYields(state, tile, civ).faith, 0);
    tourism += state.tiles.filter((tile) => tile.owner === civ.id && tile.cityId !== undefined && goldenGateBridgeCities.has(tile.cityId) &&
      tile.improvement === 'batey' && !tile.improvementPillaged)
      .reduce((sum, tile) => sum + tileYields(state, tile, civ).culture, 0);
    // These improvements convert their Faith output (rather than Culture) to Tourism after Flight.
    tourism += state.tiles.filter((tile) => tile.owner === civ.id &&
      ['kurgan', 'colossalHead', 'rockHewnChurch'].includes(tile.improvement ?? '') && !tile.improvementPillaged)
      .reduce((sum, tile) => sum + tileYields(state, tile, civ).faith, 0);
    // Caguana's Batey doubles the Tourism it receives from Culture after Flight.
    tourism += state.tiles.filter((tile) => tile.owner === civ.id && tile.improvement === 'batey' && !tile.improvementPillaged)
      .reduce((sum, tile) => sum + tileYields(state, tile, civ).culture, 0);
  }
  const seasteadReefTourism = state.tiles.filter((tile) => tile.owner === civ.id && tile.improvement === 'seastead' && !tile.improvementPillaged)
    .reduce((sum, tile) => sum + tileNeighbors(state, tile).filter((neighbor) => neighbor.feature === 'reef').length, 0);
  tourism += seasteadReefTourism + state.tiles.filter((tile) => tile.owner === civ.id && tile.cityId !== undefined &&
    goldenGateBridgeCities.has(tile.cityId) && tile.improvement === 'seastead' && !tile.improvementPillaged)
    .reduce((sum, tile) => sum + tileNeighbors(state, tile).filter((neighbor) => neighbor.feature === 'reef').length, 0);
  if (civ.civ === 'sweden') {
    tourism += state.tiles.filter((tile) => tile.owner === civ.id && tile.improvement === 'openAirMuseum' && !tile.improvementPillaged).length *
      swedishCityCenterTerrainTypeCount(state, civ) * 2;
  }
  const seasideResortTiles = state.tiles.filter((tile) => tile.owner === civ.id && tile.improvement === 'seasideResort' && !tile.improvementPillaged);
  const seasideResortTourism = seasideResortTiles.reduce((sum, tile) => sum + Math.max(0, tileAppeal(state, tile)), 0);
  const goldenGateResortTourism = seasideResortTiles.filter((tile) => tile.cityId !== undefined && goldenGateBridgeCities.has(tile.cityId))
    .reduce((sum, tile) => sum + Math.max(0, tileAppeal(state, tile)), 0);
  const hasCristoRedentor = state.tiles.some((tile) => tile.owner === civ.id && tile.wonder === 'cristoRedentor');
  tourism += seasideResortTourism * (hasCristoRedentor ? 2 : 1) + goldenGateResortTourism;
  tourism += nationalParkTourism(state, civ.id, doubledNationalParkCities);
  if (hasActivePolicy(civ, 'inspiration')) greatPeople.scientist += 2;
  if (hasActivePolicy(civ, 'revelation')) greatPeople.prophet += 2;
  if (hasActivePolicy(civ, 'strategos')) greatPeople.general += 2;
  // Revelation cannot grant Mvemba Prophet points; keep the aggregate yield
  // summary consistent with the city-level points that actually accrue.
  if (civ.civ === 'kongo' && civ.leader === 'Mvemba a Nzinga') greatPeople.prophet = 0;
  for (const u of state.units) {
    if (u.owner !== civ.id) continue;
    const def = UNIT_BY_ID[u.type];
    if (def) {
      const isCombatOrSpy = (def.strength ?? 0) > 0 || (def.rangedStrength ?? 0) > 0 ||
        (def.bombardStrength ?? 0) > 0 || (def.class as string) === 'spy';
      const eliteForcesMaintenance = hasActivePolicy(civ, 'eliteForces') && isCombatOrSpy ? 1 : 0;
      const baseMaintenance = def.maintenanceByRuleset?.[state.ruleset ?? 'gatheringStorm'] ?? def.maintenance;
      unitMaintenance += Math.max(0, Math.ceil(baseMaintenance * formationMaintenanceMultiplier(u)) +
        (mods.maintenance ?? 0) + eliteForcesMaintenance);
    }
  }
  // Spies are off-map agents, so account for their upkeep separately from
  // the normal map-unit maintenance loop above.
  for (const spy of civ.spies ?? []) {
    const eliteForcesMaintenance = hasActivePolicy(civ, 'eliteForces') ? 1 : 0;
    unitMaintenance += Math.max(0, 4 + (mods.maintenance ?? 0) + eliteForcesMaintenance);
  }
  // Diplomatic trade agreements with other major civilizations.
  for (const [id, d] of Object.entries(civ.diplomacy)) {
    if (!d.tradeAgreement || (d.tradeTurns ?? 0) <= 0) continue;
    const other = getCiv(state, Number(id));
    if (!other || !other.alive || other.isCityState) continue;
    total.gold += 2;
  }
  for (const deal of state.luxuryResourceDeals ?? []) {
    const partnerId = deal.sellerId === civ.id ? deal.buyerId : deal.buyerId === civ.id ? deal.sellerId : undefined;
    const partner = partnerId === undefined ? undefined : getCiv(state, partnerId);
    if (deal.turnsRemaining <= 0 || !partner?.alive || civ.diplomacy[partner.id]?.war) continue;
    if (deal.sellerId === civ.id) total.gold += deal.goldPerTurn;
    if (deal.buyerId === civ.id) total.gold -= deal.goldPerTurn;
  }
  for (const deal of state.goldPerTurnDeals ?? []) {
    const partnerId = deal.sellerId === civ.id ? deal.buyerId : deal.buyerId === civ.id ? deal.sellerId : undefined;
    const partner = partnerId === undefined ? undefined : getCiv(state, partnerId);
    if (deal.turnsRemaining <= 0 || !partner?.alive || civ.diplomacy[partner.id]?.war) continue;
    if (deal.sellerId === civ.id) total.gold += deal.amount;
    if (deal.buyerId === civ.id) total.gold -= deal.amount;
  }
  if (civ.civ === 'netherlands') {
    // Radio Oranje applies to the Netherlands' own international Trade Routes,
    // not foreign civilizations' routes merely passing through Dutch cities.
    total.culture += civ.tradeRoutes.filter((route) => {
      const from = state.cities.find((city) => city.id === route.fromCity);
      const to = state.cities.find((city) => city.id === route.toCity);
      return (from?.owner === civ.id && to?.owner !== civ.id) || (to?.owner === civ.id && from?.owner !== civ.id);
    }).length * 2;
  }
  total.gold += mods.empireGold ?? 0;
  total.science += mods.empireScience ?? 0;
  total.culture += mods.empireCulture ?? 0;
  total.faith += mods.empireFaith ?? 0;
  if (civ.civ === 'maori' && state.cities.every((city) => city.owner !== civ.id)) {
    total.science += 2;
    total.culture += 2;
  }
  if (civ.civ === 'india' && civ.leader === 'Gandhi') {
    const foundedAndAtPeace = state.civs.filter((other) => {
      if (!other.alive || !state.religions.some((religion) => religion.founder === other.id)) return false;
      if (other.id !== civ.id && !civ.diplomacy[other.id]?.met) return false;
      // The qualifying civilization itself must be at peace, not merely at
      // peace with Gandhi; wars with any other civilization suspend its bonus.
      return !Object.values(other.diplomacy).some((relationship) => relationship.war);
    }).length;
    total.faith += foundedAndAtPeace * 5;
  }
  const foundedReligion = state.religions.find((religion) => religion.id === civ.religion);
  if (civ.civ === 'arabia' && civ.leader === 'Saladin' && foundedReligion) {
    total.science += state.cities.filter((city) =>
      city.owner !== civ.id && city.religion === foundedReligion.id,
    ).length;
  }
  for (const founderBeliefReligion of civ ? religionsWithFounderBeliefs(state, civ) : []) {
    let totalFollowers = 0;
    let foreignFollowers = 0;
    let followingCities = 0;
    let foreignFollowingCities = 0;
    let wonderFollowingCities = 0;
    let stewardshipCampuses = 0;
    let stewardshipCommercialHubs = 0;
    for (const city of state.cities) {
      const followers = cityFollowers(state, city).find((entry) => entry.religion?.id === founderBeliefReligion.id)?.followers ?? 0;
      totalFollowers += followers;
      if (city.owner !== founderBeliefReligion.founder) foreignFollowers += followers;
      if (city.religion !== founderBeliefReligion.id) continue;
      followingCities++;
      if (city.owner !== founderBeliefReligion.founder) foreignFollowingCities++;
      if (state.tiles.some((tile) => tile.cityId === city.id && tile.wonder)) wonderFollowingCities++;
      for (const tile of state.tiles) {
        if (tile.cityId !== city.id || !tile.district?.complete || tile.district.pillaged) continue;
        const baseType = DISTRICT_BY_ID[tile.district.type]?.replaces ?? tile.district.type;
        if (baseType === 'campus') stewardshipCampuses++;
        if (baseType === 'commercialHub') stewardshipCommercialHubs++;
      }
    }
    const gatheringStorm = gameHasExpansion(state, 'gatheringStorm');
    if (founderBeliefReligion.beliefs.includes('tithe')) {
      total.gold += gatheringStorm ? followingCities * 3 : Math.floor(totalFollowers / 4);
    }
    if (!gatheringStorm && founderBeliefReligion.beliefs.includes('churchProperty')) total.gold += followingCities * 2;
    if (founderBeliefReligion.beliefs.includes('worldChurch')) {
      total.culture += gatheringStorm ? Math.floor(totalFollowers / 4) : Math.floor(foreignFollowers / 5);
    }
    if (founderBeliefReligion.beliefs.includes('crossCulturalDialogue')) {
      total.science += gatheringStorm ? Math.floor(totalFollowers / 4) : Math.floor(foreignFollowers / 5);
    }
    if (founderBeliefReligion.beliefs.includes('pilgrimage')) {
      total.faith += (gatheringStorm ? followingCities : foreignFollowingCities) * 2;
    }
    if (founderBeliefReligion.beliefs.includes('sacredPlaces')) {
      const sacredPlacesYield = wonderFollowingCities * 2;
      total.science += sacredPlacesYield;
      total.culture += sacredPlacesYield;
      total.gold += sacredPlacesYield;
      total.faith += sacredPlacesYield;
    }
    if (founderBeliefReligion.beliefs.includes('stewardship')) {
      total.science += stewardshipCampuses;
      total.gold += stewardshipCommercialHubs;
    }
  }
  const housedRelics = housedRelicCount(state, civ);
  const hasAnshanScienceBonus = state.civs.some((cityState) => cityState.isCityState &&
    (cityState.civ === 'anshan' || cityState.civ === 'babylonCityState') && hasSuzerainBonus(state, civ.id, cityState.id));
  const relicFaith = state.cities.filter((city) => city.owner === civ.id).reduce((sum, city) => {
    const relics = city.relicsStored ?? 0;
    const multiplier = cityFollowerBeliefReligions(state, city)
      .some((religion) => religion.beliefs.includes('reliquaries')) ? 3 : 1;
    return sum + (relics + swedishThemedRelicCount(state, civ, city)) * 4 * multiplier;
  }, 0);
  total.faith += relicFaith * (1 + (mods.relicFaithPct ?? 0) / 100);
  if (civ.civ === 'poland') {
    total.faith += housedRelics * 2;
    total.culture += housedRelics * 2;
    total.gold += housedRelics * 4;
  }
  if (hasAnshanScienceBonus) {
    const housedArtifacts = (state.greatWorks ?? []).filter((work) => work.ownerId === civ.id && work.type === 'artifact' &&
      work.cityId !== undefined && state.cities.some((city) => city.id === work.cityId && city.owner === civ.id)).length;
    const themedRelics = state.cities.filter((city) => city.owner === civ.id)
      .reduce((sum, city) => sum + swedishThemedRelicCount(state, civ, city), 0);
    total.science += civ.greatWorkWritings * 2 + housedRelics + housedArtifacts + themedRelics;
  }
  // Gathering Storm Great Work yields by housed work type. The current scalar
  // inventory still assumes all created works are housed; slot/limbo accounting
  // remains in the Great Works audit row.
  const gatheringStormGreatWorkYields = gameHasExpansion(state, 'gatheringStorm');
  total.culture += civ.greatWorkWritings * (gatheringStormGreatWorkYields ? 2 : 4) +
    civ.greatWorkArts * 3 + civ.greatWorkMusic * 4;
  tourism += civ.greatWorkWritings * (gatheringStormGreatWorkYields ? 2 : 4) +
    civ.greatWorkArts * (gatheringStormGreatWorkYields ? 2 : 3) + civ.greatWorkMusic * 4 + civ.bonusTourism;
  const housedGreatWorkBonuses = (state.greatWorks ?? []).filter((work) => work.ownerId === civ.id && work.cityId !== undefined &&
    state.cities.some((city) => city.id === work.cityId && city.owner === civ.id));
  total.culture += housedGreatWorkBonuses.reduce((sum, work) => sum + (work.cultureBonus ?? 0), 0);
  tourism += housedGreatWorkBonuses.reduce((sum, work) => sum + (work.tourismBonus ?? 0), 0);
  const housedArtifacts = housedGreatWorkBonuses.filter((work) => work.type === 'artifact');
  total.culture += housedArtifacts.length * 3;
  tourism += housedArtifacts.length * 3;
  for (const city of state.cities.filter((entry) => entry.owner === civ.id && cityBuildings(state, entry).includes('archaeologicalMuseum'))) {
    const works = housedArtifacts.filter((work) => work.cityId === city.id)
      .sort((a, b) => (a.slotSource ?? '').localeCompare(b.slotSource ?? ''));
    const englandBaseMuseum = civ.civ === 'england' && !gatheringStormGreatWorkYields && works.length === 6;
    const themed = englandBaseMuseum || (works.length === 3 && (civ.civ === 'sweden' ||
      works.every((work) => work.creatorEra === works[0].creatorEra) &&
      new Set(works.map((work) => work.creatorCivId)).size === 3));
    if (themed) {
      // A themed Archaeological Museum doubles the Culture and Tourism of its Artifacts.
      total.culture += works.length * 3;
      tourism += works.length * 3;
      if (hasAnshanScienceBonus) total.science += works.length;
    }
  }
  if (civ.techs.includes('printing')) tourism += civ.greatWorkWritings * 2;
  if (hasActivePolicy(civ, 'heritageTourism')) tourism += civ.greatWorkArts * 2;
  if (hasActivePolicy(civ, 'satelliteBroadcasts')) tourism += civ.greatWorkMusic * 8;
  // Art Museum effects are building-local: repeated pieces by one Artist are
  // reduced to 1/1, while a full three-piece set of one subtype by three
  // different Artists doubles the Works' Culture and Tourism output.
  const artMuseumTourism = gatheringStormGreatWorkYields ? 2 : 3;
  const artMuseumWorks = (state.greatWorks ?? []).filter((work) => work.ownerId === civ.id && work.type === 'art' &&
    work.cityId !== undefined && work.slotSource?.startsWith('building:artMuseum:') &&
    state.cities.some((city) => city.id === work.cityId && city.owner === civ.id));
  for (const city of state.cities.filter((entry) => entry.owner === civ.id && cityBuildings(state, entry).includes('artMuseum'))) {
    const works = artMuseumWorks.filter((work) => work.cityId === city.id)
      .sort((a, b) => (a.slotSource ?? '').localeCompare(b.slotSource ?? ''));
    const artists = new Set<string>();
    for (const work of works) {
      if (artists.has(work.creatorId)) {
        total.culture += 1 - 3 - (work.cultureBonus ?? 0);
        tourism += 1 - artMuseumTourism - (work.tourismBonus ?? 0) - (hasActivePolicy(civ, 'heritageTourism') ? 2 : 0);
      } else {
        artists.add(work.creatorId);
      }
    }
    const themed = civ.civ === 'sweden' && works.length === 3 ||
      works.length === 3 && works.every((work) => !!work.subtype && work.subtype === works[0].subtype) &&
      new Set(works.map((work) => work.creatorId)).size === 3;
    if (themed) {
      total.culture += works.reduce((sum, work) => sum + 3 + (work.cultureBonus ?? 0), 0);
      tourism += works.reduce((sum, work) => sum + artMuseumTourism + (work.tourismBonus ?? 0) +
        (hasActivePolicy(civ, 'heritageTourism') ? 2 : 0), 0);
    }
  }
  if (civ.civ === 'sweden') {
    const groups = new Map<string, typeof housedGreatWorkBonuses>();
    for (const work of housedGreatWorkBonuses) {
      if (!work.slotSource) continue;
      // Theme each physical building/Wonder independently. Slot source strings
      // identify a building type and slot number, while cityId distinguishes
      // separate copies of that building across the empire.
      const key = `${work.cityId}:${work.slotSource.split(':').slice(0, 2).join(':')}`;
      const group = groups.get(key) ?? [];
      group.push(work);
      groups.set(key, group);
    }
    for (const [key, works] of groups) {
      const [, sourceType, id] = key.split(':');
      const isWonder = sourceType === 'wonder';
      const buildingSlots = sourceType === 'building' ? BUILDING_BY_ID[id]?.greatWorkSlots : undefined;
      const wonderSlots = isWonder ? WONDER_BY_ID[id]?.greatWorkSlots : undefined;
      const slotCount = Object.values(buildingSlots ?? wonderSlots ?? {}).reduce((sum, count) => sum + (count ?? 0), 0);
      if (slotCount < (isWonder ? 2 : 3) || works.length < slotCount ||
          sourceType === 'building' && ['artMuseum', 'archaeologicalMuseum'].includes(id)) continue;
      for (const work of works) {
        if (hasAnshanScienceBonus) {
          if (work.type === 'writing') total.science += 2;
          else if (work.type === 'artifact') total.science += 1;
        }
        const culture = work.type === 'writing' ? (gatheringStormGreatWorkYields ? 2 : 4)
          : work.type === 'art' || work.type === 'artifact' ? 3 : work.type === 'music' ? 4 : 0;
        const workTourism = work.type === 'writing' ? (gatheringStormGreatWorkYields ? 2 : 4)
          : work.type === 'art' ? (gatheringStormGreatWorkYields ? 2 : 3)
            : work.type === 'artifact' ? 3 : work.type === 'music' ? 4 : 0;
        total.culture += culture + (work.cultureBonus ?? 0);
        tourism += workTourism + (work.tourismBonus ?? 0) +
          (work.type === 'writing' && civ.techs.includes('printing') ? 2 : 0) +
          (work.type === 'art' && hasActivePolicy(civ, 'heritageTourism') ? 2 : 0) +
          (work.type === 'music' && hasActivePolicy(civ, 'satelliteBroadcasts') ? 8 : 0);
      }
    }
  }
  tourism += religiousTourism(state, civ);
  tourism *= 1 + (mods.tourismPct ?? 0) / 100;
  const goldIncome = total.gold - maintenance - unitMaintenance;
  return {
    yields: total,
    maintenance,
    unitMaintenance,
    tourism,
    science: total.science,
    culture: total.culture,
    goldIncome,
    faithIncome: total.faith,
    greatPeople,
  };
}

export function cityDefenseStrength(state: GameState, city: City, includeGarrison = true): number {
  const civ = getCiv(state, city.owner);
  const mods = civ ? civMods(state, civ) : {};
  const st = cityStats(state, city);
  let strongestBuilt = civ?.flags['strongestUnitStrengthBuilt'] ?? 0;
  let garrisonStrength = 0;
  for (const u of state.units) {
    if (u.owner !== city.owner || u.q !== city.q || u.r !== city.r) continue;
    const def = UNIT_BY_ID[u.type];
    if (def) {
      strongestBuilt = Math.max(strongestBuilt, (def.strength ?? 0) + formationCombatBonus(state, u));
      // Civ VI uses the garrison's base Combat Strength; promotions and other
      // temporary bonuses do not increase this part of city defense.
      if (includeGarrison) garrisonStrength = Math.max(garrisonStrength, def.strength ?? 0);
    }
  }
  const unitBase = Math.max(0, strongestBuilt - 10, garrisonStrength);
  // Gathering Storm excludes Preserves and engineering districts from the
  // +2 City Strength district modifier. Resolve replacements to their base
  // district so unique variants inherit the same exception.
  const districtsWithoutCityStrength = new Set(['preserve', 'aqueduct', 'bath', 'canal', 'dam']);
  const defensiveDistrictCount = state.tiles.filter((tile) => tile.cityId === city.id && tile.district?.complete &&
    !tile.district.pillaged &&
    !districtsWithoutCityStrength.has(DISTRICT_BY_ID[tile.district.type]?.replaces ?? tile.district.type)).length;
  const districtBonus = defensiveDistrictCount * 2;
  // Ancient/Medieval/Renaissance Walls add +3 per tier only while their
  // defenses remain standing; Steel's Urban Defenses do not add this bonus.
  const wallBonus = city.urbanDefenseHp === undefined && city.wallHp > 0 ? city.walls * 3 : 0;
  const hillBonus = getTile(state, city.q, city.r)?.hills ? 3 : 0;
  const capitalBonus = city.isCapital ? 3 : 0;
  const victorBonus = hasGovernorPromotion(state, city.id, 'victor', 'redoubt') ? 5 : 0;
  let envoyBonus = 0;
  if (civ?.isCityState) {
    const suzerain = getSuzerain(state, civ.id);
    if (suzerain !== null) envoyBonus = effectiveEnvoyCount(state, suzerain, civ.id);
  }
  // cityStats already includes civilization/policy flat defense modifiers.
  return unitBase + st.defense + districtBonus + wallBonus + hillBonus + capitalBonus + envoyBonus + victorBonus;
}

/** City ranged strikes use the strongest ranged unit the civilization has built (minimum 3). */
export function cityRangedStrength(state: GameState, city: City): number {
  const civ = getCiv(state, city.owner);
  const mods = civ ? civMods(state, civ) : {};
  let strongest = civ?.flags['strongestRangedStrengthBuilt'] ?? 0;
  for (const unit of state.units) {
    if (unit.owner !== city.owner || unit.q !== city.q || unit.r !== city.r) continue;
    strongest = Math.max(strongest, (UNIT_BY_ID[unit.type]?.rangedStrength ?? 0) + formationCombatBonus(state, unit));
  }
  return Math.max(3, strongest + (mods.cityRangedCombat ?? 0));
}
