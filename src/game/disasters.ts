import type { DisasterIntensity, GameState, Tile } from './types';
import { BUILDING_BY_ID } from './data/buildings';
import { UNIT_BY_ID } from './data/units';
import { RNG } from './rng';
import { gameHasExpansion } from './ruleset';

type FloodSeverity = 'moderate' | 'major' | '1000Year';

// RandomEvent_Values.OccurrencesPerGame, indexed by Civ VI's five Realism settings.
const FLOOD_OCCURRENCES: Record<FloodSeverity, readonly number[]> = {
  moderate: [1, 1.5, 2, 3, 1.5],
  major: [0.6, 1, 1.5, 2, 2],
  '1000Year': [0, 0.6, 1, 1.5, 3],
};
const FLOOD_SEVERITY: readonly FloodSeverity[] = ['moderate', 'major', '1000Year'];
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
const CIVILIAN_CLASSES = new Set(['settler', 'builder', 'trader', 'missionary', 'naturalist', 'greatPerson']);

function tileRiverIds(tile: Tile): number[] {
  return [...new Set((tile.riverEdgeIds ?? []).filter((id): id is number => id !== undefined))];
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
    if (tile.improvement && !tile.improvementPillaged) {
      if (severity === '1000Year' && rng.chance(damage.destroyImprovement / 100) && tile.improvement !== 'greatWall') {
        tile.improvement = undefined;
        tile.improvementPillaged = false;
      } else {
        tile.improvementPillaged = true;
      }
    }
    if (tile.district?.complete && !tile.district.pillaged) {
      if (tile.district.buildings.length) {
        const intactBuildings = tile.district.buildings.filter((id) => !tile.district?.pillagedBuildings?.includes(id));
        if (intactBuildings.length) {
          intactBuildings.sort((a, b) => (BUILDING_BY_ID[b]?.cost ?? 0) - (BUILDING_BY_ID[a]?.cost ?? 0));
          tile.district.pillagedBuildings = [...(tile.district.pillagedBuildings ?? []), intactBuildings[0]];
        }
      }
    }
    const city = tile.cityId === undefined ? undefined : state.cities.find((entry) => entry.id === tile.cityId && entry.owner === tile.owner);
    if (city) {
      const intactCityBuildings = city.buildings.filter((id) => !city.pillagedBuildings?.includes(id));
      if (intactCityBuildings.length) {
        intactCityBuildings.sort((a, b) => (BUILDING_BY_ID[b]?.cost ?? 0) - (BUILDING_BY_ID[a]?.cost ?? 0));
        city.pillagedBuildings = [...(city.pillagedBuildings ?? []), intactCityBuildings[0]];
      }
    }
    if (tile.district?.complete && !tile.district.pillaged && damage.damageDistrict > 0 && rng.chance(damage.damageDistrict / 100)) {
      tile.district.pillaged = true;
    }
  }

  if (!state.climatePhase || state.climatePhase < 4) {
    const terrain = tile.terrain;
    const fertility = FLOOD_FERTILITY[severity][terrain as 'desert' | 'grassland' | 'plains'];
    if (fertility) {
      const reduction = protectedRiver ? 0.5 : 1;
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
  if (!affectedFloodplains.length) return;
  // Settling removes the Floodplains feature from the City Center tile, but
  // the center can still be hit by a flood on its adjacent river.
  const affectedCenters = state.cities.flatMap((city) => {
    const center = state.tiles.find((tile) => tile.q === city.q && tile.r === city.r);
    return center && tileRiverIds(center).includes(riverId) ? [center] : [];
  });
  const affected = [...new Map([...affectedFloodplains, ...affectedCenters].map((tile) => [`${tile.q},${tile.r}`, tile])).values()];
  const protectedRiver = riverIsProtected(state, riverId);
  state.riverFloodsByRiver ??= {};
  state.riverFloodsByRiver[riverId] = (state.riverFloodsByRiver[riverId] ?? 0) + 1;
  for (const tile of affected) applyFloodToTile(state, tile, severity, protectedRiver, rng);

  const affectedCities = state.cities.filter((city) => affected.some((tile) => tile.cityId === city.id && tile.owner === city.owner));
  for (const city of affectedCities) {
    const owner = state.civs.find((civ) => civ.id === city.owner);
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
    if (!affected.some((tile) => tile.q === unit.q && tile.r === unit.r)) continue;
    const def = UNIT_BY_ID[unit.type];
    const owner = state.civs.find((civ) => civ.id === unit.owner);
    if (protectedRiver || owner?.civ === 'egypt' || !def) continue;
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
