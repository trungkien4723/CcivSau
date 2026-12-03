import type { ActiveBlizzard, ActiveHurricane, DisasterIntensity, GameState, Tile } from './types';
import { BUILDING_BY_ID } from './data/buildings';
import { IMPROVEMENT_BY_ID } from './data/terrain';
import { UNIT_BY_ID } from './data/units';
import { RNG } from './rng';
import { gameHasExpansion } from './ruleset';
import { tileDistance, tileNeighbors } from './map';
import { HEX_DIRS } from './hex';

type FloodSeverity = 'moderate' | 'major' | '1000Year';

// RandomEvent_Values.OccurrencesPerGame, indexed by Civ VI's five Realism settings.
const FLOOD_OCCURRENCES: Record<FloodSeverity, readonly number[]> = {
  moderate: [1, 1.5, 2, 3, 1.5],
  major: [0.6, 1, 1.5, 2, 2],
  '1000Year': [0, 0.6, 1, 1.5, 3],
};
const FLOOD_SEVERITY: readonly FloodSeverity[] = ['moderate', 'major', '1000Year'];
type DroughtSeverity = 'major' | 'extreme';
const DROUGHT_OCCURRENCES: Record<DroughtSeverity, readonly number[]> = {
  major: [6, 15, 23, 30, 15],
  extreme: [0, 3, 5, 15, 30],
};
const FLOOD_DAMAGE: Record<FloodSeverity, { destroyImprovement: number; damageDistrict: number; losePopulation: number; killCivilian: number; unitDamage: readonly [number, number] }> = {
  moderate: { destroyImprovement: 0, damageDistrict: 0, losePopulation: 0, killCivilian: 0, unitDamage: [0, 0] },
  major: { destroyImprovement: 50, damageDistrict: 50, losePopulation: 15, killCivilian: 15, unitDamage: [30, 50] },
  '1000Year': { destroyImprovement: 80, damageDistrict: 80, losePopulation: 25, killCivilian: 25, unitDamage: [50, 70] },
};
const FLOOD_FERTILITY: Record<FloodSeverity, Record<'desert' | 'grassland' | 'plains', { food: number; production: number }>> = {
  moderate: {
    desert: { food: 25, production: 0 }, grassland: { food: 15, production: 0 }, plains: { food: 30, production: 0 },
  },
  major: {
    desert: { food: 30, production: 15 }, grassland: { food: 25, production: 30 }, plains: { food: 45, production: 10 },
  },
  '1000Year': {
    desert: { food: 45, production: 25 }, grassland: { food: 40, production: 40 }, plains: { food: 60, production: 15 },
  },
};
const CIVILIAN_CLASSES = new Set(['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'rockBand', 'greatPerson']);
const HURRICANE_OCCURRENCES: Record<4 | 5, readonly number[]> = {
  4: [4, 10, 15, 20, 10],
  5: [0, 2, 3, 10, 20],
};
const STORM_SPACING = 15;
const BLIZZARD_OCCURRENCES: Record<ActiveBlizzard['severity'], readonly number[]> = {
  significant: [2, 5, 8, 10, 5],
  crippling: [0, 1, 2, 5, 10],
};

function tileRiverIds(tile: Tile): number[] {
  return [...new Set((tile.riverEdgeIds ?? []).filter((id): id is number => id !== undefined))];
}

/** Storms/floods damage the most advanced intact building before the district itself. */
function damageDistrictAndBuildings(
  tile: Tile,
  buildingPillageChance: number,
  districtPillageChance: number,
  rng: RNG,
): void {
  const district = tile.district;
  if (!district?.complete || district.pillaged) return;
  const intact = district.buildings.filter((id) => !district.pillagedBuildings?.includes(id));
  if (intact.length) {
    if (buildingPillageChance > 0 && rng.chance(buildingPillageChance / 100)) {
      intact.sort((a, b) => (BUILDING_BY_ID[b]?.cost ?? 0) - (BUILDING_BY_ID[a]?.cost ?? 0));
      district.pillagedBuildings = [...(district.pillagedBuildings ?? []), intact[0]];
    }
    return;
  }
  if (districtPillageChance > 0 && rng.chance(districtPillageChance / 100)) district.pillaged = true;
}

function damageImprovement(tile: Tile, destructionChance: number, pillageChance: number, rng: RNG): void {
  if (!tile.improvement || tile.improvementPillaged || IMPROVEMENT_BY_ID[tile.improvement]?.pillageable === false) return;
  const cannotBeDestroyed = ['greatWall', 'rockHewnChurch'].includes(tile.improvement);
  if (destructionChance > 0 && rng.chance(destructionChance / 100) && !cannotBeDestroyed) {
    tile.improvement = undefined;
    tile.improvementPillaged = false;
    delete tile.improvementOwner;
  } else if (pillageChance > 0 && rng.chance(pillageChance / 100)) {
    tile.improvementPillaged = true;
  }
}

function droughtCenterEligible(state: GameState, tile: Tile): boolean {
  if (!['grassland', 'plains'].includes(tile.terrain) || tile.hills || tile.feature) return false;
  const nearby = tileNeighbors(state, tile);
  if (tile.river || nearby.some((neighbor) => neighbor.river)) return false;
  if (nearby.some((neighbor) => neighbor.terrain === 'coast' || neighbor.terrain === 'lake')) return false;
  return nearby.filter((neighbor) => ['grassland', 'plains'].includes(neighbor.terrain) &&
    !neighbor.hills && !neighbor.feature).length >= 4;
}

function droughtAffectedTiles(state: GameState, center: Tile): Tile[] {
  // Gathering Storm event data sets Hexes=7: the center and its six adjacent
  // hexes, where the map has eligible Grassland/Plains tiles.
  return state.tiles.filter((tile) => tileDistance(center, tile) <= 1 &&
    ['grassland', 'plains'].includes(tile.terrain));
}

function startDrought(state: GameState, center: Tile, severity: DroughtSeverity, rng: RNG): void {
  const duration = severity === 'extreme' ? 10 : 5;
  const vulnerableImprovements = new Set([
    'farm', 'camp', 'plantation', 'pasture', 'mekewap', 'outbackStation', 'cahokiaMound',
    'terraceFarm', 'hacienda',
  ]);
  const affected = droughtAffectedTiles(state, center);
  for (const tile of affected) {
    tile.droughtTurns = Math.max(tile.droughtTurns ?? 0, duration);
    if (!tile.improvement || !vulnerableImprovements.has(tile.improvement) || tile.improvementPillaged) continue;
    if (severity === 'extreme' && rng.chance(0.3)) {
      tile.improvement = undefined;
      tile.improvementPillaged = false;
      delete tile.improvementOwner;
    } else tile.improvementPillaged = true;
  }
  const human = state.civs.find((civ) => civ.isHuman && civ.alive);
  if (human && affected.some((tile) => tile.owner === human.id ||
      state.cities.some((city) => city.owner === human.id && city.q === tile.q && city.r === tile.r))) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: human.id,
      text: `${severity === 'extreme' ? 'Extreme' : 'Major'} Drought struck the region.`, type: 'bad', q: center.q, r: center.r,
    });
  }
}

/** Resolves Gathering Storm Droughts and their active tile effects at a new turn. */
export function processDroughts(state: GameState): void {
  if (!gameHasExpansion(state, 'gatheringStorm')) return;
  for (const tile of state.tiles) {
    if ((tile.droughtTurns ?? 0) <= 0) continue;
    tile.droughtTurns = (tile.droughtTurns ?? 1) - 1;
    if (tile.droughtTurns <= 0) delete tile.droughtTurns;
  }
  const centers = state.tiles.filter((tile) => droughtCenterEligible(state, tile));
  if (!centers.length || state.turnLimit <= 0) return;
  const intensity = Math.max(0, Math.min(4, state.disasterIntensity ?? 2)) as DisasterIntensity;
  const majorRate = DROUGHT_OCCURRENCES.major[intensity];
  const extremeRate = DROUGHT_OCCURRENCES.extreme[intensity];
  const climateMultiplier = 1 + Math.max(0, state.climatePhase ?? 0) * 0.1;
  const rng = new RNG(state.rngState);
  if (!rng.chance(Math.min(1, (majorRate + extremeRate) * climateMultiplier / state.turnLimit))) {
    state.rngState = rng.state;
    return;
  }
  const severity = rng.weighted(['major', 'extreme'] as DroughtSeverity[], [majorRate, extremeRate]);
  const center = rng.pick(centers);
  startDrought(state, center, severity, rng);
  state.rngState = rng.state;
}

function riverIsProtected(state: GameState, riverId: number): boolean {
  return state.tiles.some((tile) => tileRiverIds(tile).includes(riverId) && (
    tile.district?.type === 'dam' && tile.district.complete && !tile.district.pillaged ||
    tile.wonder === 'greatBath'
  ));
}

function applyFloodToTile(state: GameState, tile: Tile, severity: FloodSeverity, protectedRiver: boolean, rng: RNG): void {
  const owner = state.civs.find((civ) => civ.id === tile.owner);
  const egyptImmune = owner?.civ === 'egypt';
  const city = tile.cityId === undefined ? undefined : state.cities.find((entry) => entry.id === tile.cityId && entry.owner === tile.owner);
  const cityHasGreatBath = city && state.tiles.some((candidate) => candidate.cityId === city.id && candidate.wonder === 'greatBath');
  const damage = FLOOD_DAMAGE[severity];
  if (!protectedRiver && !egyptImmune) {
    // Great Wall and Rock-Hewn Church can be pillaged but never removed.
    // Ski Resorts and Qhapaq Ñan cannot be damaged by natural disasters.
    damageImprovement(tile, severity === '1000Year' ? damage.destroyImprovement : 0, 100, rng);
    damageDistrictAndBuildings(tile, 100, damage.damageDistrict, rng);
    const city = tile.cityId === undefined ? undefined : state.cities.find((entry) => entry.id === tile.cityId && entry.owner === tile.owner);
    if (city) {
      const intactCityBuildings = city.buildings.filter((id) => !city.pillagedBuildings?.includes(id));
      if (intactCityBuildings.length) {
        intactCityBuildings.sort((a, b) => (BUILDING_BY_ID[b]?.cost ?? 0) - (BUILDING_BY_ID[a]?.cost ?? 0));
        city.pillagedBuildings = [...(city.pillagedBuildings ?? []), intactCityBuildings[0]];
      }
    }
  }

  if (!state.climatePhase || state.climatePhase < 4) {
    const terrain = tile.terrain;
    const fertility = FLOOD_FERTILITY[severity][terrain as 'desert' | 'grassland' | 'plains'];
    if (fertility) {
      // A Dam/Great Bath or Iteru prevents flood damage and applies the same
      // half-fertility rule to each protected tile. Egypt's protection is
      // territorial, so neighboring tiles outside Egyptian borders keep the
      // ordinary flood-fertility chances.
      const reduction = protectedRiver || egyptImmune ? 0.5 : 1;
      const foodChance = fertility.food * reduction;
      const productionChance = fertility.production * reduction;
      tile.disasterYields ??= {};
      if (foodChance && rng.chance(foodChance / 100)) tile.disasterYields.food = (tile.disasterYields.food ?? 0) + 1;
      if (productionChance && rng.chance(productionChance / 100)) tile.disasterYields.production = (tile.disasterYields.production ?? 0) + 1;
      if (Object.keys(tile.disasterYields).length === 0) delete tile.disasterYields;
    }
  }

  // The Great Bath permanently adds Faith to each tile in its city every time
  // that tile floods, including floods mitigated by the wonder or a Dam.
  if (cityHasGreatBath) {
    tile.disasterYields ??= {};
    tile.disasterYields.faith = (tile.disasterYields.faith ?? 0) + 1;
  }
}

function resolveRiverFlood(state: GameState, riverId: number, severity: FloodSeverity, rng: RNG): void {
  const affectedFloodplains = state.tiles.filter((tile) => tile.feature === 'floodplains' && tileRiverIds(tile).includes(riverId));
  // Settling removes the Floodplains feature from the City Center tile, but
  // the center can still be hit by a flood on its adjacent river.
  const affectedCenters = state.cities.flatMap((city) => {
    const center = state.tiles.find((tile) => tile.q === city.q && tile.r === city.r);
    return center && tileRiverIds(center).includes(riverId) ? [center] : [];
  });
  const affected = [...new Map([...affectedFloodplains, ...affectedCenters].map((tile) => [`${tile.q},${tile.r}`, tile])).values()];
  if (!affected.length) return;
  const protectedRiver = riverIsProtected(state, riverId);
  state.riverFloodsByRiver ??= {};
  state.riverFloodsByRiver[riverId] = (state.riverFloodsByRiver[riverId] ?? 0) + 1;
  for (const tile of affected) applyFloodToTile(state, tile, severity, protectedRiver, rng);

  // City damage and population loss are tied to the City Center being struck,
  // not merely to a Floodplain tile in that city's territory being flooded.
  const affectedCities = state.cities.filter((city) => affectedCenters.some((center) =>
    center.q === city.q && center.r === city.r));
  for (const city of affectedCities) {
    const owner = state.civs.find((civ) => civ.id === city.owner);
    // Iteru prevents all flood damage to Egyptian cities, including the
    // population loss that can accompany a flood striking the City Center.
    if (!owner || owner.civ === 'egypt' || protectedRiver) continue;
    const center = state.tiles.find((tile) => tile.q === city.q && tile.r === city.r);
    if (center && tileRiverIds(center).includes(riverId) && FLOOD_DAMAGE[severity].unitDamage[1] > 0) {
      const cityDamage = rng.int(...FLOOD_DAMAGE[severity].unitDamage);
      city.hp = Math.max(1, city.hp - cityDamage);
      if (city.urbanDefenseHp !== undefined || city.walls > 0) {
        const defenseDamage = rng.int(...FLOOD_DAMAGE[severity].unitDamage);
        if (city.urbanDefenseHp !== undefined) city.urbanDefenseHp = Math.max(0, city.urbanDefenseHp - defenseDamage);
        else city.wallHp = Math.max(0, city.wallHp - defenseDamage);
        city.wallLastDamagedTurn = state.turn;
      }
    }
    if (FLOOD_DAMAGE[severity].losePopulation && rng.chance(FLOOD_DAMAGE[severity].losePopulation / 100)) {
      city.pop = Math.max(1, city.pop - 1);
    }
  }

  for (const unit of [...state.units]) {
    const floodTile = affected.find((tile) => tile.q === unit.q && tile.r === unit.r);
    if (!floodTile) continue;
    const def = UNIT_BY_ID[unit.type];
    const owner = state.civs.find((civ) => civ.id === unit.owner);
    // Iteru protects Egyptian units only while they are inside Egyptian
    // territory; unlike district/improvement immunity, unit immunity follows
    // the tile the unit occupies rather than the unit's owner alone.
    const egyptianUnitInOwnTerritory = owner?.civ === 'egypt' && floodTile.owner === unit.owner;
    if (protectedRiver || egyptianUnitInOwnTerritory || !def) continue;
    if (CIVILIAN_CLASSES.has(def.class)) {
      if (FLOOD_DAMAGE[severity].killCivilian && rng.chance(FLOOD_DAMAGE[severity].killCivilian / 100)) {
        state.units = state.units.filter((entry) => entry.id !== unit.id);
      }
    } else if (FLOOD_DAMAGE[severity].unitDamage[1]) {
      unit.hp -= rng.int(...FLOOD_DAMAGE[severity].unitDamage);
      if (unit.hp <= 0) state.units = state.units.filter((entry) => entry.id !== unit.id);
    }
  }

  const human = state.civs.find((civ) => civ.isHuman && civ.alive);
  if (human && affected.some((tile) => tile.owner === human.id)) {
    const name = severity === '1000Year' ? '1000-Year Flood' : severity === 'major' ? 'Major Flood' : 'Moderate Flood';
    state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: human.id, text: `${name} struck river ${riverId}.`, type: 'bad' });
  }
}

/** A successful Breach Dam operation forces an immediate flood on that River. */
export function triggerDamBreachFlood(state: GameState, riverId: number): void {
  if (!gameHasExpansion(state, 'gatheringStorm')) return;
  const intensity = Math.max(0, Math.min(4, state.disasterIntensity ?? 2)) as DisasterIntensity;
  const rng = new RNG(state.rngState);
  const severity = rng.weighted(FLOOD_SEVERITY as FloodSeverity[],
    FLOOD_SEVERITY.map((entry) => FLOOD_OCCURRENCES[entry][intensity]));
  resolveRiverFlood(state, riverId, severity, rng);
  state.rngState = rng.state;
}

/** Resolves Gathering Storm River Floods at the beginning of a new game turn. */
export function processRiverFloods(state: GameState): void {
  if (!gameHasExpansion(state, 'gatheringStorm')) return;
  const floodplainRivers = [...new Set(state.tiles
    .filter((tile) => tile.feature === 'floodplains')
    .flatMap(tileRiverIds))];
  if (!floodplainRivers.length || state.turnLimit <= 0) return;

  const intensity = Math.max(0, Math.min(4, state.disasterIntensity ?? 2)) as DisasterIntensity;
  const occurrences = FLOOD_SEVERITY.map((severity) => FLOOD_OCCURRENCES[severity][intensity]);
  const climateMultiplier = 1 + Math.max(0, state.climatePhase ?? 0) * 0.1;
  const rng = new RNG(state.rngState);
  const ratePerGame = occurrences.reduce((sum, value) => sum + value, 0);
  const anyFloodChance = Math.min(1, ratePerGame * floodplainRivers.length * climateMultiplier / state.turnLimit);
  if (!rng.chance(anyFloodChance)) {
    state.rngState = rng.state;
    return;
  }
  const riverId = rng.weighted(floodplainRivers, floodplainRivers.map((id) => 1 / (1 + (state.riverFloodsByRiver?.[id] ?? 0))));
  const severity = rng.weighted(FLOOD_SEVERITY as FloodSeverity[], occurrences);
  resolveRiverFlood(state, riverId, severity, rng);
  state.rngState = rng.state;
}

function hurricaneDamage(state: GameState, tile: Tile, hurricane: ActiveHurricane, rng: RNG): void {
  const severity = hurricane.category;
  const owner = state.civs.find((civ) => civ.id === tile.owner);
  // Divine Wind belongs to Hojo Tokimune and is replaced by Bakuhan for Tokugawa.
  const japaneseTerritory = owner?.civ === 'japan' && owner.leader === 'Hojo Tokimune';
  const lowland = !!tile.coastalLowland;
  const destructionChance = severity === 4 ? 25 : 50;
  const improvementPillageChance = severity === 4 ? (lowland ? 100 : 50) : 100;
  const districtPillageChance = severity === 4 ? (lowland ? 100 : 15) : (lowland ? 100 : 50);
  const buildingPillageChance = severity === 4 ? 40 : 100;

  damageImprovement(tile, destructionChance, improvementPillageChance, rng);

  damageDistrictAndBuildings(tile, buildingPillageChance, districtPillageChance, rng);

  const city = tile.cityId === undefined ? undefined : state.cities.find((entry) => entry.id === tile.cityId && entry.owner === tile.owner);
  if (city) {
    if (city.buildings.length && rng.chance(buildingPillageChance / 100)) {
      const intact = city.buildings.filter((id) => !city.pillagedBuildings?.includes(id));
      intact.sort((a, b) => (BUILDING_BY_ID[b]?.cost ?? 0) - (BUILDING_BY_ID[a]?.cost ?? 0));
      if (intact.length) city.pillagedBuildings = [...(city.pillagedBuildings ?? []), intact[0]];
    }
    if (severity === 5 && tile.q === city.q && tile.r === city.r && rng.chance(0.15)) {
      city.pop = Math.max(1, city.pop - 1);
    }
  }

  for (const unit of [...state.units]) {
    if (unit.q !== tile.q || unit.r !== tile.r) continue;
    const unitCiv = state.civs.find((civ) => civ.id === unit.owner);
    const def = UNIT_BY_ID[unit.type];
    // Divine Wind protects Japanese units from Hurricane damage wherever they
    // are; the source trait does not grant matching immunity to improvements
    // or districts.
    if (!unitCiv || !def || unitCiv.civ === 'japan' && unitCiv.leader === 'Hojo Tokimune') continue;
    if (severity === 4 && def.domain !== 'sea') continue;
    if (severity === 5 && CIVILIAN_CLASSES.has(def.class)) {
      if (rng.chance(0.2)) state.units = state.units.filter((entry) => entry.id !== unit.id);
      continue;
    }
    if (CIVILIAN_CLASSES.has(def.class)) continue;
    const warWithJapan = japaneseTerritory && unitCiv.diplomacy[owner?.id ?? -1]?.war;
    const minDamage = severity === 4 || def.domain !== 'sea' ? 40 : 60;
    const maxDamage = severity === 4 || def.domain !== 'sea' ? 60 : 80;
    if (severity === 4 && !rng.chance(0.6)) continue;
    unit.hp -= rng.int(minDamage, maxDamage) * (warWithJapan ? 2 : 1);
    if (unit.hp <= 0) state.units = state.units.filter((entry) => entry.id !== unit.id);
  }
}

function moveHurricane(state: GameState, hurricane: ActiveHurricane): boolean {
  const direction = HEX_DIRS[hurricane.direction] ?? HEX_DIRS[0];
  for (let step = 0; step < 8; step++) {
    const next = state.tiles.find((tile) => tile.q === hurricane.q + direction.q && tile.r === hurricane.r + direction.r);
    if (!next) {
      // A storm that reaches the edge of the generated world leaves the map.
      return false;
    }
    hurricane.q = next.q;
    hurricane.r = next.r;
  }
  return true;
}

function advanceHurricane(state: GameState, hurricane: ActiveHurricane, rng: RNG): void {
  if (hurricane.turnsRemaining < 3 && !moveHurricane(state, hurricane)) {
    hurricane.turnsRemaining = 0;
    return;
  }
  const radius = hurricane.category === 4 ? 1 : 2;
  const center = state.tiles.find((tile) => tile.q === hurricane.q && tile.r === hurricane.r);
  if (!center) return;
  const affected = state.tiles.filter((tile) => tileDistance(tile, center) <= radius);
  const seen = new Set(hurricane.affectedTileKeys ?? []);
  for (const tile of affected) {
    hurricaneDamage(state, tile, hurricane, rng);
    const key = `${tile.q},${tile.r}`;
    if (!seen.has(key)) {
      seen.add(key);
      // The post-launch GS event data only permits Hurricane fertility on Ice.
      // Phase IV halts new fertility; phases V–VII can instead remove it.
      if (state.climatePhase !== undefined && state.climatePhase >= 5) {
        const removalChance = [15, 30, 45][Math.min(2, state.climatePhase - 5)];
        for (const yieldType of ['food', 'production'] as const) {
          const currentYield = tile.disasterYields?.[yieldType] ?? 0;
          if (currentYield > 0 && rng.chance(removalChance / 100)) {
            tile.disasterYields![yieldType] = currentYield - 1;
            if (tile.disasterYields![yieldType] === 0) delete tile.disasterYields![yieldType];
          }
        }
        if (tile.disasterYields && Object.keys(tile.disasterYields).length === 0) delete tile.disasterYields;
      } else if ((state.climatePhase ?? 0) < 4 && tile.feature === 'ice') {
        tile.disasterYields ??= {};
        const foodChance = hurricane.category === 4 ? 30 : 45;
        if (rng.chance(foodChance / 100)) tile.disasterYields.food = (tile.disasterYields.food ?? 0) + 1;
        if (hurricane.category === 5 && rng.chance(0.15)) tile.disasterYields.production = (tile.disasterYields.production ?? 0) + 1;
      }
    }
  }
  hurricane.affectedTileKeys = [...seen];
  hurricane.turnsRemaining -= 1;
}

/** Processes Gathering Storm Hurricanes and their three-turn moving damage path. */
export function processHurricanes(state: GameState): void {
  if (!gameHasExpansion(state, 'gatheringStorm')) return;
  const rng = new RNG(state.rngState);
  state.activeHurricanes ??= [];
  for (const hurricane of state.activeHurricanes) advanceHurricane(state, hurricane, rng);
  state.activeHurricanes = state.activeHurricanes.filter((hurricane) => hurricane.turnsRemaining > 0);

  const intensity = Math.max(0, Math.min(4, state.disasterIntensity ?? 2)) as DisasterIntensity;
  const occurrences = ([4, 5] as const).map((category) => HURRICANE_OCCURRENCES[category][intensity]);
  const ratePerGame = occurrences.reduce((sum, value) => sum + value, 0);
  const oceans = state.tiles.filter((tile) => tile.terrain === 'ocean');
  const spacingElapsed = state.lastHurricaneTurn === undefined || state.turn - state.lastHurricaneTurn >= STORM_SPACING;
  const phaseMultiplier = 1 + Math.max(0, state.climatePhase ?? 0) * 0.25;
  if (spacingElapsed && oceans.length && state.turnLimit > 0 &&
      rng.chance(Math.min(1, ratePerGame * phaseMultiplier / state.turnLimit))) {
    const category = rng.weighted([4, 5] as const, occurrences);
    const origin = rng.pick(oceans);
    const hurricane: ActiveHurricane = {
      id: state.activeHurricanes.reduce((max, active) => Math.max(max, active.id), 0) + 1,
      category,
      q: origin.q,
      r: origin.r,
      direction: rng.int(0, 5),
      turnsRemaining: 3,
    };
    state.activeHurricanes.push(hurricane);
    state.lastHurricaneTurn = state.turn;
    advanceHurricane(state, hurricane, rng);
    state.activeHurricanes = state.activeHurricanes.filter((active) => active.turnsRemaining > 0);
  }
  state.rngState = rng.state;
}

function blizzardDamage(state: GameState, tile: Tile, blizzard: ActiveBlizzard, rng: RNG): void {
  const severe = blizzard.severity === 'crippling';
  const owner = state.civs.find((civ) => civ.id === tile.owner);
  const destructionChance = severe ? 50 : 25;
  const improvementPillageChance = severe ? 100 : 50;
  const districtPillageChance = severe ? 50 : 15;
  const buildingPillageChance = severe ? 100 : 40;

  damageImprovement(tile, destructionChance, improvementPillageChance, rng);

  damageDistrictAndBuildings(tile, buildingPillageChance, districtPillageChance, rng);

  const city = tile.cityId === undefined ? undefined : state.cities.find((entry) => entry.id === tile.cityId && entry.owner === tile.owner);
  if (city) {
    if (city.buildings.length && rng.chance(buildingPillageChance / 100)) {
      const intact = city.buildings.filter((id) => !city.pillagedBuildings?.includes(id));
      intact.sort((a, b) => (BUILDING_BY_ID[b]?.cost ?? 0) - (BUILDING_BY_ID[a]?.cost ?? 0));
      if (intact.length) city.pillagedBuildings = [...(city.pillagedBuildings ?? []), intact[0]];
    }
    if (severe && tile.q === city.q && tile.r === city.r && rng.chance(0.15)) city.pop = Math.max(1, city.pop - 1);
  }

  for (const unit of [...state.units]) {
    if (unit.q !== tile.q || unit.r !== tile.r) continue;
    const unitCiv = state.civs.find((civ) => civ.id === unit.owner);
    const def = UNIT_BY_ID[unit.type];
    // Mother Russia's unit immunity is global; only enemy units at war with
    // Russia receive the doubled damage while in Russian-owned territory.
    if (!unitCiv || !def || unitCiv.civ === 'russia') continue;
    if (severe && CIVILIAN_CLASSES.has(def.class)) {
      if (rng.chance(0.2)) state.units = state.units.filter((entry) => entry.id !== unit.id);
      continue;
    }
    if (!severe || CIVILIAN_CLASSES.has(def.class)) continue;
    const warWithRussia = owner?.civ === 'russia' && unitCiv.diplomacy[owner.id]?.war;
    const minDamage = 40;
    const maxDamage = 60;
    if (def.domain === 'sea' && !rng.chance(0.6)) continue;
    unit.hp -= rng.int(minDamage, maxDamage) * (warWithRussia ? 2 : 1);
    if (unit.hp <= 0) state.units = state.units.filter((entry) => entry.id !== unit.id);
  }
}

function moveBlizzard(state: GameState, blizzard: ActiveBlizzard): boolean {
  const direction = HEX_DIRS[blizzard.direction] ?? HEX_DIRS[0];
  for (let step = 0; step < 8; step++) {
    const next = state.tiles.find((tile) => tile.q === blizzard.q + direction.q && tile.r === blizzard.r + direction.r);
    if (!next) return false;
    blizzard.q = next.q;
    blizzard.r = next.r;
  }
  return true;
}

function advanceBlizzard(state: GameState, blizzard: ActiveBlizzard, rng: RNG): void {
  if (blizzard.turnsRemaining < 3 && !moveBlizzard(state, blizzard)) {
    blizzard.turnsRemaining = 0;
    return;
  }
  const center = state.tiles.find((tile) => tile.q === blizzard.q && tile.r === blizzard.r);
  if (!center) return;
  const radius = blizzard.severity === 'significant' ? 1 : 2;
  const seen = new Set(blizzard.affectedTileKeys ?? []);
  for (const tile of state.tiles.filter((candidate) => tileDistance(candidate, center) <= radius)) {
    blizzardDamage(state, tile, blizzard, rng);
    const key = `${tile.q},${tile.r}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (state.climatePhase !== undefined && state.climatePhase >= 5) {
      const removalChance = [15, 30, 45][Math.min(2, state.climatePhase - 5)];
      const food = tile.disasterYields?.food ?? 0;
      if (food > 0 && rng.chance(removalChance / 100)) {
        tile.disasterYields!.food = food - 1;
        if (!tile.disasterYields!.food) delete tile.disasterYields!.food;
        if (Object.keys(tile.disasterYields!).length === 0) delete tile.disasterYields;
      }
    } else if ((state.climatePhase ?? 0) < 4) {
      const chance = blizzard.severity === 'significant' ? 0.1 : 0.2;
      if (rng.chance(chance)) {
        tile.disasterYields ??= {};
        tile.disasterYields.food = (tile.disasterYields.food ?? 0) + 1;
      }
    }
  }
  blizzard.affectedTileKeys = [...seen];
  blizzard.turnsRemaining -= 1;
}

/** Processes Gathering Storm Blizzards, including Mother Russia's unit modifiers. */
export function processBlizzards(state: GameState): void {
  if (!gameHasExpansion(state, 'gatheringStorm')) return;
  const rng = new RNG(state.rngState);
  state.activeBlizzards ??= [];
  for (const blizzard of state.activeBlizzards) advanceBlizzard(state, blizzard, rng);
  state.activeBlizzards = state.activeBlizzards.filter((blizzard) => blizzard.turnsRemaining > 0);

  const intensity = Math.max(0, Math.min(4, state.disasterIntensity ?? 2)) as DisasterIntensity;
  const occurrences = (['significant', 'crippling'] as const).map((severity) => BLIZZARD_OCCURRENCES[severity][intensity]);
  const ratePerGame = occurrences.reduce((sum, value) => sum + value, 0);
  const origins = state.tiles.filter((tile) => ['tundra', 'snow'].includes(tile.terrain));
  const spacingElapsed = state.lastBlizzardTurn === undefined || state.turn - state.lastBlizzardTurn >= STORM_SPACING;
  const phaseMultiplier = 1 + Math.max(0, state.climatePhase ?? 0) * 0.25;
  if (spacingElapsed && origins.length && state.turnLimit > 0 &&
      rng.chance(Math.min(1, ratePerGame * phaseMultiplier / state.turnLimit))) {
    const severity = rng.weighted(['significant', 'crippling'] as const, occurrences);
    const origin = rng.pick(origins);
    const blizzard: ActiveBlizzard = {
      id: state.activeBlizzards.reduce((max, active) => Math.max(max, active.id), 0) + 1,
      severity,
      q: origin.q,
      r: origin.r,
      direction: rng.int(0, 5),
      turnsRemaining: 3,
    };
    state.activeBlizzards.push(blizzard);
    state.lastBlizzardTurn = state.turn;
    advanceBlizzard(state, blizzard, rng);
    state.activeBlizzards = state.activeBlizzards.filter((active) => active.turnsRemaining > 0);
  }
  state.rngState = rng.state;
}
