import type { City, GameState, Tile } from './types';
import { BUILDING_BY_ID } from './data/buildings';
import { DISTRICT_BY_ID } from './data/districts';
import { PROMOTION_BY_ID, UNIT_BY_ID } from './data/units';
import { hexDistance } from './hex';
import { gameHasExpansion } from './ruleset';

/** Civ VI stores aircraft on an airbase instead of moving them between tiles. */
export function isAircraftType(type: string): boolean {
  return UNIT_BY_ID[type]?.domain === 'air';
}

export function aircraftBaseCapacity(state: GameState, tile: Tile, owner?: number): number {
  const district = tile.district;
  if (district?.type === 'aerodrome' && district.complete && !district.pillaged) {
    const city = tile.cityId === undefined ? undefined : state.cities.find((candidate) => candidate.id === tile.cityId);
    if (owner !== undefined && (city?.owner ?? tile.owner) !== owner) return 0;
    const base = gameHasExpansion(state, 'gatheringStorm')
      ? (DISTRICT_BY_ID.aerodrome?.aircraftCapacity ?? 0)
      : 4;
    const buildings = (district.buildings ?? []).filter((id) => !district.pillagedBuildings?.includes(id));
    return base + (district.greatPersonAircraftSlotsBonus ?? 0) +
      buildings.reduce((slots, id) => slots + (BUILDING_BY_ID[id]?.aircraftSlots ?? 0), 0);
  }
  if (tile.improvement === 'airstrip' && !tile.improvementPillaged &&
      (owner === undefined || (tile.improvementOwner ?? tile.owner) === owner)) return 3;
  if (state.cities.some((city) => city.q === tile.q && city.r === tile.r && (owner === undefined || city.owner === owner))) return 1;
  const carrier = state.units.find((unit) => unit.q === tile.q && unit.r === tile.r &&
    (owner === undefined || unit.owner === owner) && UNIT_BY_ID[unit.type]?.class === 'carrier');
  if (!carrier) return 0;
  const def = UNIT_BY_ID[carrier.type];
  return (def?.aircraftCapacity ?? 0) + carrier.promotions.reduce((slots, id) =>
    slots + (PROMOTION_BY_ID[id]?.aircraftSlots ?? 0), 0);
}

export function aircraftAtBase(state: GameState, owner: number, tile: Tile): number {
  return state.units.filter((unit) => unit.owner === owner && unit.q === tile.q && unit.r === tile.r &&
    isAircraftType(unit.type) && !unit.airPatrolling).length;
}

/** Backward-compatible names for callers that still display Aerodrome capacity. */
export const aerodromeAircraftCapacity = aircraftBaseCapacity;
export const aircraftAtAerodrome = aircraftAtBase;

/** Return a completed, unpillaged Aerodrome with an unused slot in this city. */
export function availableAircraftBase(state: GameState, city: City): Tile | undefined {
  return state.tiles.find((tile) => tile.cityId === city.id && tile.district?.type === 'aerodrome' &&
    aircraftBaseCapacity(state, tile, city.owner) > aircraftAtBase(state, city.owner, tile));
}

export function canRebaseAircraft(state: GameState, unit: GameState['units'][number], target: Tile): boolean {
  if (!isAircraftType(unit.type) || unit.hp <= 0 || (!unit.airPatrolling && (unit.moves <= 0 || unit.hasAttacked ||
      (unit.hasMovedThisTurn ?? unit.movedThisTurn)))) return false;
  const source = state.tiles.find((tile) => tile.q === unit.q && tile.r === unit.r);
  if (!source || (!unit.airPatrolling && aircraftBaseCapacity(state, source, unit.owner) <= 0)) return false;
  const targetCapacity = aircraftBaseCapacity(state, target, unit.owner);
  if (targetCapacity <= aircraftAtBase(state, unit.owner, target)) return false;
  if (hexDistance(source.q, source.r, target.q, target.r) > Math.max(1, unit.maxMoves) * 2) return false;
  return unit.airPatrolling || target.q !== source.q || target.r !== source.r;
}

export function aircraftRebaseTargets(state: GameState, unit: GameState['units'][number]): Tile[] {
  if (!isAircraftType(unit.type)) return [];
  return state.tiles.filter((tile) => canRebaseAircraft(state, unit, tile));
}

export function rebaseAircraft(state: GameState, unit: GameState['units'][number], target: Tile): boolean {
  if (!canRebaseAircraft(state, unit, target)) return false;
  unit.q = target.q;
  unit.r = target.r;
  unit.moves = 0;
  unit.hasMovedThisTurn = true;
  unit.movedThisTurn = true;
  unit.hasAttacked = true;
  delete unit.airPatrolling;
  return true;
}

/** Fighters launch from an owned base and establish a persistent one-hex patrol. */
export function canPatrolAircraft(state: GameState, unit: GameState['units'][number], target: Tile): boolean {
  if (UNIT_BY_ID[unit.type]?.class !== 'airFighter' || unit.airPatrolling || unit.hp <= 0 ||
      unit.moves <= 0 || unit.hasAttacked || (unit.hasMovedThisTurn ?? unit.movedThisTurn)) return false;
  const source = state.tiles.find((tile) => tile.q === unit.q && tile.r === unit.r);
  if (!source || aircraftBaseCapacity(state, source, unit.owner) <= 0) return false;
  // Civ VI permits Patrol deployment over friendly or neutral hexes, not a
  // different civilization's territory, even when borders are open.
  if (target.owner !== undefined && target.owner !== unit.owner) return false;
  if (hexDistance(source.q, source.r, target.q, target.r) > unit.maxMoves) return false;
  if (target.q === source.q && target.r === source.r) return false;
  return true;
}

export function aircraftPatrolTargets(state: GameState, unit: GameState['units'][number]): Tile[] {
  if (!isAircraftType(unit.type)) return [];
  return state.tiles.filter((tile) => canPatrolAircraft(state, unit, tile));
}

export function patrolAircraft(state: GameState, unit: GameState['units'][number], target: Tile): boolean {
  if (!canPatrolAircraft(state, unit, target)) return false;
  unit.q = target.q;
  unit.r = target.r;
  unit.moves = 0;
  unit.hasMovedThisTurn = true;
  unit.movedThisTurn = true;
  unit.hasAttacked = true;
  unit.airPatrolling = true;
  return true;
}
