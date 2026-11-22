import type {
  BuildingDef, City, Civ, DistrictType, GameState, ProductionItem, Tile, Unit, UnitDef, WonderDef, Yields,
} from './types';
import { emptyYields, tileKey } from './types';
import { CIV_BY_ID } from './data/civs';
import { UNIT_BY_ID, UNITS } from './data/units';
import { BUILDING_BY_ID, BUILDINGS } from './data/buildings';
import { DISTRICT_BY_ID, DISTRICT_BUILD_ORDER } from './data/districts';
import { WONDER_BY_ID, WONDERS } from './data/wonders';
import { PROJECT_BY_ID, PROJECTS } from './data/projects';
import { TECH_BY_ID } from './data/techs';
import { CIVIC_BY_ID } from './data/civics';
import { RESOURCE_BY_ID } from './data/terrain';
import { civMods } from './mods';
import { cityBuildings, cityStats, tileYields } from './yields';
import { addEraScore } from './research';
import { scanBoosts, triggerBoost } from './boosts';
import {
  cityAt, getCiv, getCity, getTile, hasCivic, hasTech, isImpassable, isWater,
  tileDistance, tileNeighbors, tileNeighborsIncludingUndefined,
} from './map';
import { spawnUnit } from './spawn';

export function canFoundCity(state: GameState, q: number, r: number): { ok: boolean; reason?: string } {
  const tile = getTile(state, q, r);
  if (!tile) return { ok: false, reason: 'Invalid tile.' };
  if (tile.terrain === 'mountain') return { ok: false, reason: 'Cannot found a city on a mountain.' };
  if (isWater(tile)) return { ok: false, reason: 'Cannot found a city on water.' };
  if (tile.naturalWonder) return { ok: false, reason: 'Cannot found a city on a Natural Wonder.' };
  if (cityAt(state, q, r)) return { ok: false, reason: 'There is already a city here.' };
  for (const c of state.cities) {
    const t = getTile(state, c.q, c.r);
    if (t && tileDistance(tile, t) < 4) {
      return { ok: false, reason: 'Cities must be at least 4 tiles apart.' };
    }
  }
  return { ok: true };
}

export function foundCity(state: GameState, unit: Unit): City | null {
  const civ = getCiv(state, unit.owner);
  if (!civ) return null;
  const check = canFoundCity(state, unit.q, unit.r);
  if (!check.ok) return null;
  const tile = getTile(state, unit.q, unit.r);
  if (!tile) return null;
  const def = CIV_BY_ID[civ.civ];
  const existing = state.cities.filter((c) => c.owner === civ.id);
  const usedNames = new Set(state.cities.map((c) => c.name));
  let name = def?.cityNames.find((n) => !usedNames.has(n));
  if (!name) name = `${def?.adjective ?? 'New'} City ${existing.length + 1}`;
  const isCapital = !state.cities.some((c) => c.owner === civ.id && c.isCapital);
  const city: City = {
    id: state.nextCityId++,
    name,
    owner: civ.id,
    q: tile.q,
    r: tile.r,
    pop: 1,
    food: 0,
    production: [],
    buildings: [],
    hp: 200,
    wallHp: 0,
    walls: 0,
    isCapital,
    originalOwner: civ.id,
    originalCapital: isCapital,
    foundedTurn: state.turn,
    resistanceTurns: 0,
    focus: 'balanced',
    cultureStored: 0,
    cultureThreshold: 10,
    religion: null,
    pressure: {},
    lastYields: emptyYields(),
    foodSurplus: 0,
    turnsToGrow: 0,
  };
  if (isCapital) {
    city.buildings.push('palace');
    tile.owner = civ.id;
    tile.cityId = city.id;
  }
  state.cities.push(city);
  if (civ.isHuman) city.production = [];
  tile.owner = civ.id;
  tile.cityId = city.id;
  for (const n of tileNeighbors(state, tile)) {
    if (n.owner === undefined && !cityAt(state, n.q, n.r)) {
      n.owner = civ.id;
      n.cityId = city.id;
    }
  }
  state.units = state.units.filter((u) => u.id !== unit.id);
  civ.flags['citiesFounded'] = (civ.flags['citiesFounded'] ?? 0) + 1;
  state.stats.citiesFounded++;
  addEraScore(state, civ, isCapital ? 2 : 1, isCapital ? 'Founded the capital' : 'Founded a city');
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `${name} founded${isCapital ? ' — your capital' : ''}.`, type: 'city', q: tile.q, r: tile.r,
    });
  }
  scanBoosts(state);
  triggerBoost(state, civ.id, 'cities:2');
  return city;
}

export function tileOwnedByCity(state: GameState, city: City, tile: Tile): boolean {
  return tile.cityId === city.id && tile.owner === city.owner;
}

function claimTile(state: GameState, city: City, tile: Tile): void {
  tile.owner = city.owner;
  tile.cityId = city.id;
}

function borderCandidateScore(state: GameState, city: City, tile: Tile): number {
  const civ = getCiv(state, city.owner);
  const y = tileYields(state, tile, civ);
  let score = y.food * 2 + y.production * 2 + y.gold * 0.5 + y.science * 1.5 + y.culture * 1.2 + y.faith * 0.8;
  if (tile.resource) {
    const r = RESOURCE_BY_ID[tile.resource];
    if (r?.kind === 'luxury') score += 8;
    else if (r?.kind === 'strategic') score += 6;
    else score += 3;
  }
  if (tile.naturalWonder) score += 12;
  if (tile.river) score += 2;
  if (tile.hills) score += 1;
  const center = getTile(state, city.q, city.r);
  if (center) score -= tileDistance(center, tile) * 0.6;
  return score;
}

export function expandBorders(state: GameState, city: City): void {
  const civ = getCiv(state, city.owner);
  if (!civ) return;
  const mods = civMods(state, civ);
  let guard = 0;
  while (city.cultureStored >= city.cultureThreshold && guard++ < 20) {
    city.cultureStored -= city.cultureThreshold;
    city.cultureThreshold = Math.floor(city.cultureThreshold * 1.22 + 4);
    const candidates: Tile[] = [];
    const center = getTile(state, city.q, city.r);
    if (!center) break;
    for (const t of state.tiles) {
      if (t.owner !== undefined) continue;
      if (tileDistance(center, t) > 3) continue;
      if (!tileNeighbors(state, t).some((n) => n.cityId === city.id)) continue;
      candidates.push(t);
    }
    if (candidates.length === 0) break;
    candidates.sort((a, b) => borderCandidateScore(state, city, b) - borderCandidateScore(state, city, a));
    const chosen = candidates[0];
    claimTile(state, city, chosen);
    if (civ.isHuman) {
      state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `${city.name}'s borders expand.`, type: 'city', q: chosen.q, r: chosen.r,
      });
    }
  }
  // culture growth modifier is applied when adding culture in processCity.
  void mods;
}

export function productionCost(state: GameState, city: City, item: ProductionItem): number {
  const civ = getCiv(state, city.owner);
  let base = 0;
  if (item.kind === 'unit') {
    const def = UNIT_BY_ID[item.id];
    if (!def) return 0;
    base = def.cost;
    if (item.id === 'settler') {
      const built = civ?.flags['settlersBuilt'] ?? 0;
      base *= 1 + built * 0.15;
    }
    if (civ) base *= 1 + (civMods(state, civ).unitCostPct ?? 0) / 100;
  } else if (item.kind === 'building') {
    base = BUILDING_BY_ID[item.id]?.cost ?? 0;
  } else if (item.kind === 'district') {
    base = DISTRICT_BY_ID[item.id as DistrictType]?.cost ?? 0;
    const progress = (civ?.techs.length ?? 0) + (civ?.civics.length ?? 0);
    base *= 1 + progress * 0.012;
  } else if (item.kind === 'wonder') {
    base = WONDER_BY_ID[item.id]?.cost ?? 0;
  } else if (item.kind === 'project') {
    base = PROJECT_BY_ID[item.id]?.cost ?? 0;
  }
  return Math.max(1, Math.round(base * state.gameSpeed));
}

export function productionPerTurn(state: GameState, city: City, item: ProductionItem): number {
  const civ = getCiv(state, city.owner);
  const stats = cityStats(state, city);
  let p = stats.yields.production;
  if (!civ) return p;
  const mods = civMods(state, civ);
  if (item.kind === 'unit') {
    const def = UNIT_BY_ID[item.id];
    if (def?.class === 'settler') p *= 1 + (mods.settlerProductionPct ?? 0) / 100;
    else if (def?.class === 'builder') p *= 1 + (mods.builderProductionPct ?? 0) / 100;
    else p *= 1 + (mods.unitProductionPct ?? 0) / 100;
  } else if (item.kind === 'building') {
    p *= 1 + (mods.buildingProductionPct ?? 0) / 100;
  } else if (item.kind === 'district') {
    p *= 1 + (mods.districtProductionPct ?? 0) / 100;
  } else if (item.kind === 'wonder') {
    p *= 1 + (mods.wonderProductionPct ?? 0) / 100;
  }
  return Math.max(0, p);
}

export function itemName(item: ProductionItem): string {
  if (item.kind === 'unit') return UNIT_BY_ID[item.id]?.name ?? item.id;
  if (item.kind === 'building') return BUILDING_BY_ID[item.id]?.name ?? item.id;
  if (item.kind === 'district') return DISTRICT_BY_ID[item.id as DistrictType]?.name ?? item.id;
  if (item.kind === 'wonder') return WONDER_BY_ID[item.id]?.name ?? item.id;
  if (item.kind === 'project') return PROJECT_BY_ID[item.id]?.name ?? item.id;
  return item.id;
}

export function queueItem(state: GameState, city: City, item: ProductionItem): boolean {
  if (productionQueueBlockerReason(state, city, item)) return false;
  city.production.push({ ...item, progress: 0 });
  return true;
}

/** Shared queue validation so the UI and the action enforce the same rules. */
export function productionQueueBlockerReason(state: GameState, city: City, item: ProductionItem, allowPlacementSelection = false): string | null {
  const blocker = productionBlockerReason(state, city, item);
  if (blocker && !(allowPlacementSelection && blocker === 'Choose a tile for this district.' || allowPlacementSelection && blocker === 'Choose a tile for this wonder.')) return blocker;
  // Units and projects are repeatable queue items. Buildings, districts and
  // wonders are unique, so duplicate entries there can never complete.
  if (['building', 'district', 'wonder'].includes(item.kind) &&
      city.production.some((p) => p.kind === item.kind && p.id === item.id)) {
    return `Already in this city's production queue.`;
  }
  if (item.kind === 'district' && !isSpecialDistrict(item.id as DistrictType)) {
    const queued = city.production.filter((p) => p.kind === 'district' && !isSpecialDistrict(p.id as DistrictType)).length;
    if (districtCountForCity(state, city) + queued >= maxDistricts(state, city)) return 'District limit reached — grow the city.';
  }
  return null;
}

function isSpecialDistrict(type: DistrictType): boolean {
  return type === 'aqueduct' || type === 'neighborhood';
}

/** Why this item cannot be produced right now (tech, civic, prereq, tile, limit…). */
export function productionBlockerReason(state: GameState, city: City, item: ProductionItem): string | null {
  const civ = getCiv(state, city.owner);
  if (!civ) return 'No civilization.';

  if (item.kind === 'unit') {
    const def = UNIT_BY_ID[item.id];
    if (!def) return 'Unknown unit.';
    if (def.uniqueTo && def.uniqueTo !== civ.civ) return 'Unique to another civilization.';
    if (def.class === 'settler' && city.pop < 2) return 'Requires at least 2 population.';
    return unitBuildBlocker(state, civ, def, city);
  }

  if (item.kind === 'building') {
    const b = BUILDING_BY_ID[item.id];
    if (!b) return 'Unknown building.';
    if (b.uniqueTo && b.uniqueTo !== civ.civ) return 'Unique to another civilization.';
    if (b.tech && !hasTech(civ, b.tech)) return `Requires ${TECH_BY_ID[b.tech]?.name ?? b.tech}.`;
    if (b.civic && !hasCivic(civ, b.civic)) return `Requires ${CIVIC_BY_ID[b.civic]?.name ?? b.civic}.`;
    if (b.district && b.district !== 'cityCenter' && !hasDistrict(state, city, b.district)) {
      return `Requires a ${DISTRICT_BY_ID[b.district]?.name ?? b.district}.`;
    }
    if (b.requiresBuilding && !cityBuildings(state, city).includes(b.requiresBuilding)) {
      return `Requires ${BUILDING_BY_ID[b.requiresBuilding]?.name ?? b.requiresBuilding}.`;
    }
    return null;
  }

  if (item.kind === 'district') {
    const d = DISTRICT_BY_ID[item.id as DistrictType];
    if (!d) return 'Unknown district.';
    if (d.tech && !hasTech(civ, d.tech)) return `Requires ${TECH_BY_ID[d.tech]?.name ?? d.tech}.`;
    if (d.civic && !hasCivic(civ, d.civic)) return `Requires ${CIVIC_BY_ID[d.civic]?.name ?? d.civic}.`;
    if (!isSpecialDistrict(item.id as DistrictType) && districtCountForCity(state, city) >= maxDistricts(state, city)) return 'District limit reached — grow the city.';
    if (item.q === undefined || item.r === undefined) return 'Choose a tile for this district.';
    const tile = getTile(state, item.q, item.r);
    if (!tile) return 'That tile does not exist.';
    if (!districtPlacementValid(state, city, tile, item.id as DistrictType)) return 'Cannot place this district on that tile.';
    return null;
  }

  if (item.kind === 'wonder') {
    const w = WONDER_BY_ID[item.id];
    if (!w) return 'Unknown wonder.';
    if (w.tech && !hasTech(civ, w.tech)) return `Requires ${TECH_BY_ID[w.tech]?.name ?? w.tech}.`;
    if (w.civic && !hasCivic(civ, w.civic)) return `Requires ${CIVIC_BY_ID[w.civic]?.name ?? w.civic}.`;
    if (state.tiles.some((t) => t.wonder === w.id)) return 'Already built.';
    if (item.q === undefined || item.r === undefined) return 'Choose a tile for this wonder.';
    const tile = getTile(state, item.q, item.r);
    if (!tile || !wonderPlacementValid(state, city, tile, w)) return 'Cannot place this wonder on that tile.';
    return null;
  }

  if (item.kind === 'project') {
    const p = PROJECT_BY_ID[item.id];
    if (!p) return 'Unknown project.';
    if (p.tech && !hasTech(civ, p.tech)) return `Requires ${TECH_BY_ID[p.tech]?.name ?? p.tech}.`;
    return null;
  }

  return null;
}

export function cancelQueueItem(city: City, index: number): void {
  if (index >= 0 && index < city.production.length) city.production.splice(index, 1);
}

export function moveQueueItem(city: City, index: number, delta: number): void {
  const j = index + delta;
  if (index < 0 || index >= city.production.length || j < 0 || j >= city.production.length) return;
  const [it] = city.production.splice(index, 1);
  city.production.splice(j, 0, it);
}

export function hasDistrict(state: GameState, city: City, type: DistrictType): boolean {
  if (type === 'cityCenter') return true;
  return state.tiles.some((t) => t.cityId === city.id && t.district?.complete && t.district.type === type);
}

export function districtCountForCity(state: GameState, city: City): number {
  return state.tiles.filter((t) => t.cityId === city.id && t.district?.complete &&
    t.district.type !== 'aqueduct' && t.district.type !== 'neighborhood').length;
}

export function maxDistricts(state: GameState, city: City): number {
  const populationLimit = Math.max(1, 1 + Math.floor((city.pop - 1) / 3));
  const germanExtraDistrict = getCiv(state, city.owner)?.civ === 'germany' ? 1 : 0;
  return populationLimit + germanExtraDistrict;
}

/** Civ VI siege: every hex around the city center must be blocked by enemies or impassable terrain. */
export function cityIsBesieged(state: GameState, city: City): boolean {
  const center = getTile(state, city.q, city.r);
  if (!center) return false;
  const owner = getCiv(state, city.owner);
  const ring = tileNeighborsIncludingUndefined(state, center);
  return ring.length === 6 && ring.every((tile) => {
    if (!tile || isImpassable(tile)) return true;
    const enemyUnits = state.units.filter((unit) => {
      if (unit.q !== tile.q || unit.r !== tile.r || unit.owner === city.owner) return false;
      return unit.owner < 0 || !!owner?.diplomacy[unit.owner]?.war;
    });
    if (enemyUnits.length > 0) return true;

    // Ranged and Bombard (siege) classes do not project ZOC into adjacent hexes.
    return state.units.some((unit) => {
      const unitTile = getTile(state, unit.q, unit.r);
      if (unit.owner === city.owner || unit.hp <= 0 || !unitTile || tileDistance(unitTile, tile) !== 1) return false;
      if (unit.owner >= 0 && !owner?.diplomacy[unit.owner]?.war) return false;
      const def = UNIT_BY_ID[unit.type];
      if (!def || ['settler', 'builder', 'trader', 'missionary', 'ranged', 'siege', 'navalRanged'].includes(def.class)) return false;
      return true;
    });
  });
}

export function hasResource(state: GameState, civ: Civ, resource: string): boolean {
  const def = RESOURCE_BY_ID[resource];
  if (!def) return false;
  if (def.revealTech && !hasTech(civ, def.revealTech)) return false;
  return state.tiles.some((t) =>
    t.owner === civ.id && t.resource === resource && !!t.improvement && !t.improvementPillaged,
  );
}

export function uniqueReplacements(civ: Civ, kind: 'unit' | 'building'): Set<string> {
  const set = new Set<string>();
  if (kind === 'unit') {
    for (const u of UNITS) if (u.uniqueTo === civ.civ && u.replaces) set.add(u.replaces);
  } else {
    for (const b of BUILDINGS) if (b.uniqueTo === civ.civ && b.replaces) set.add(b.replaces);
  }
  return set;
}

export function unitUnlocked(state: GameState, civ: Civ, def: UnitDef): boolean {
  if (def.uniqueTo && def.uniqueTo !== civ.civ) return false;
  if (def.tech && !hasTech(civ, def.tech)) return false;
  if (def.civic && !hasCivic(civ, def.civic)) return false;
  return true;
}

export function unitBuildBlocker(state: GameState, civ: Civ, def: UnitDef, city: City): string | null {
  if (!unitUnlocked(state, civ, def)) return 'Not yet unlocked.';
  if (def.class === 'settler' && city.pop < 2) return 'Requires at least 2 population.';
  if (def.resource && !hasResource(state, civ, def.resource)) {
    return `Requires improved ${RESOURCE_BY_ID[def.resource]?.name ?? def.resource}.`;
  }
  if (def.district && !hasDistrict(state, city, def.district)) {
    return `Requires a ${DISTRICT_BY_ID[def.district].name}.`;
  }
  if (def.domain === 'sea') {
    const t = getTile(state, city.q, city.r);
    const coastal = !!t && tileNeighbors(state, t).some((n) => isWater(n));
    if (!coastal && !hasDistrict(state, city, 'harbor')) return 'City is not coastal.';
  }
  return null;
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
  const replaced = uniqueReplacements(civ, 'unit');
  return UNITS.filter((u) => {
    if (u.uniqueTo && u.uniqueTo !== civ.civ) return false;
    if (replaced.has(u.id)) return false;
    return unitUnlocked(state, civ, u);
  });
}

export function availableBuildingsForCity(state: GameState, city: City): BuildingDef[] {
  const civ = getCiv(state, city.owner);
  if (!civ) return [];
  const replaced = uniqueReplacements(civ, 'building');
  const built = cityBuildings(state, city);
  return BUILDINGS.filter((b) => {
    if (b.id === 'palace') return false;
    if (b.uniqueTo && b.uniqueTo !== civ.civ) return false;
    if (replaced.has(b.id)) return false;
    if (built.includes(b.id)) return false;
    if (b.tech && !hasTech(civ, b.tech)) return false;
    if (b.civic && !hasCivic(civ, b.civic)) return false;
    if (b.district && b.district !== 'cityCenter' && !hasDistrict(state, city, b.district)) return false;
    if (b.requiresBuilding && !built.includes(b.requiresBuilding)) return false;
    if (b.river) {
      const center = getTile(state, city.q, city.r);
      if (!center?.river) return false;
    }
    return true;
  });
}

export function availableDistrictsForCity(state: GameState, city: City): DistrictType[] {
  const civ = getCiv(state, city.owner);
  if (!civ) return [];
  return DISTRICT_BUILD_ORDER.filter((type) => {
    const d = DISTRICT_BY_ID[type];
    if (!d) return false;
    if (hasDistrict(state, city, type)) return false;
    if (d.tech && !hasTech(civ, d.tech)) return false;
    if (d.civic && !hasCivic(civ, d.civic)) return false;
    return true;
  });
}

export function availableProjectsForCity(state: GameState, city: City): string[] {
  const civ = getCiv(state, city.owner);
  if (!civ) return [];
  return PROJECTS.filter((p) => {
    if (p.tech && !hasTech(civ, p.tech)) return false;
    if (p.civic && !hasCivic(civ, p.civic)) return false;
    if (p.district && !hasDistrict(state, city, p.district)) return false;
    if (p.space && civ.spaceship[p.effect === 'spaceSatellite' ? 'satellite' : p.effect === 'spaceMoon' ? 'moon' : 'mars']) return false;
    return true;
  }).map((p) => p.id);
}

export function districtPlacementValid(state: GameState, city: City, tile: Tile, type: DistrictType): boolean {
  if (tile.cityId !== city.id || tile.owner !== city.owner) return false;
  if (tile.q === city.q && tile.r === city.r) return false;
  if (tile.district || tile.wonder) return false;
  if (tile.naturalWonder) return false;
  const center = getTile(state, city.q, city.r);
  if (!center || tileDistance(center, tile) > 3) return false;
  const def = DISTRICT_BY_ID[type];
  if (!def) return false;
  if (type === 'harbor') {
    if (tile.terrain !== 'coast') return false;
    if (!tileNeighbors(state, tile).some((n) => !isWater(n))) return false;
    return true;
  }
  if (isWater(tile) || tile.terrain === 'mountain') return false;
  if (type === 'aqueduct') {
    if (tileDistance(center, tile) !== 1) return false;
    const nearWater = tile.river || tile.freshWater || tileNeighbors(state, tile).some((n) => n.terrain === 'mountain' || n.terrain === 'lake');
    return nearWater;
  }
  if (def.coast && tile.terrain !== 'coast') return false;
  if (def.coastal && !tileNeighbors(state, center).some((n) => n.terrain === 'coast')) return false;
  if (type === 'entertainmentComplex' || type === 'neighborhood' || type === 'spaceport') {
    if (tile.hills) return false;
  }
  return true;
}

export function findDistrictTile(state: GameState, city: City, type: DistrictType): Tile | null {
  let best: Tile | null = null;
  let bestScore = -Infinity;
  const center = getTile(state, city.q, city.r);
  for (const t of state.tiles) {
    if (!districtPlacementValid(state, city, t, type)) continue;
    let score = 0;
    // Approximate adjacency value by counting likely adjacent features.
    for (const n of tileNeighbors(state, t)) {
      if (n.terrain === 'mountain') score += type === 'campus' || type === 'holySite' ? 2 : 0;
      if (n.feature === 'rainforest' && type === 'campus') score += 0.5;
      if (n.feature === 'forest' && type === 'holySite') score += 0.5;
      if (n.district) score += 0.5;
      if (n.wonder && type === 'theaterSquare') score += 1;
      if (n.improvement === 'mine' || n.improvement === 'quarry') score += type === 'industrialZone' ? 1 : 0;
      if (n.resource && isWater(n) && type === 'harbor') score += 1;
      if (n.river && type === 'commercialHub') score += 2;
    }
    if (type === 'aqueduct') score += 4;
    if (center) score -= tileDistance(center, t) * 0.2;
    const y = tileYields(state, t, getCiv(state, city.owner));
    score += y.food * 0.2 + y.production * 0.2;
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

export function wonderPlacementValid(state: GameState, city: City, tile: Tile, wonder: WonderDef): boolean {
  if (tile.cityId !== city.id || tile.owner !== city.owner) return false;
  if (tile.q === city.q && tile.r === city.r) return false;
  if (tile.district || tile.wonder) return false;
  if (tile.naturalWonder) return false;
  const center = getTile(state, city.q, city.r);
  if (!center || tileDistance(center, tile) > 3) return false;
  if (wonder.coast) {
    if (tile.terrain !== 'coast') return false;
  } else {
    if (isWater(tile) || tile.terrain === 'mountain') return false;
    if (wonder.terrain && !wonder.terrain.includes(tile.terrain)) return false;
    if (wonder.feature && tile.feature !== wonder.feature) return false;
    if (wonder.hills && !tile.hills) return false;
  }
  if (wonder.river) {
    if (!tile.river && !tileNeighbors(state, tile).some((n) => n.river)) return false;
  }
  if (wonder.district) {
    if (!tileNeighbors(state, tile).some((n) => n.district?.complete && n.district.type === wonder.district)) return false;
  }
  return true;
}

export function findWonderTile(state: GameState, city: City, wonder: WonderDef): Tile | null {
  let best: Tile | null = null;
  let bestScore = -Infinity;
  for (const t of state.tiles) {
    if (!wonderPlacementValid(state, city, t, wonder)) continue;
    const y = tileYields(state, t, getCiv(state, city.owner));
    const score = y.food + y.production + y.gold * 0.5 + y.science + y.culture + y.faith;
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
  return !state.tiles.some((t) => t.wonder === wonder.id);
}

export function productionOptions(state: GameState, city: City): ProductionOption[] {
  const civ = getCiv(state, city.owner);
  if (!civ) return [];
  const out: ProductionOption[] = [];
  const built = cityBuildings(state, city);
  for (const u of availableUnitsForCiv(state, civ)) {
    const blocker = unitBuildBlocker(state, civ, u, city);
    out.push(option(state, city, 'unit', u.id, u.name, u.desc ?? '', !!blocker, blocker ?? undefined));
  }
  for (const b of availableBuildingsForCity(state, city)) {
    out.push(option(state, city, 'building', b.id, b.name, b.desc ?? ''));
  }
  const districtLimitReached = districtCountForCity(state, city) >= maxDistricts(state, city);
  const queuedSpecialty = city.production.filter((p) => p.kind === 'district' && !isSpecialDistrict(p.id as DistrictType)).length;
  for (const type of availableDistrictsForCity(state, city)) {
    const d = DISTRICT_BY_ID[type];
    const tile = findDistrictTile(state, city, type);
    const special = isSpecialDistrict(type);
    const atLimit = districtLimitReached || districtCountForCity(state, city) + queuedSpecialty >= maxDistricts(state, city);
    const blocked = !tile || (!special && atLimit);
    const reason = !tile ? 'No valid tile to place this district.' : (!special && atLimit ? 'District limit reached — grow the city.' : undefined);
    out.push(option(state, city, 'district', type, d.name, d.desc ?? '', blocked, reason, tile?.q, tile?.r));
  }
  for (const w of WONDERS) {
    if (!wonderAvailable(state, civ, w)) continue;
    const tile = findWonderTile(state, city, w);
    out.push(option(state, city, 'wonder', w.id, w.name, w.desc, !tile, !tile ? 'No valid tile to build this Wonder.' : undefined, tile?.q, tile?.r));
  }
  for (const pid of availableProjectsForCity(state, city)) {
    const p = PROJECT_BY_ID[pid];
    out.push(option(state, city, 'project', pid, p.name, p.desc));
  }
  void built;
  return out;
}

function applyProject(state: GameState, civ: Civ, city: City, projectId: string): void {
  const p = PROJECT_BY_ID[projectId];
  if (!p) return;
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
  }
}

export function completeProductionItem(state: GameState, city: City, item: ProductionItem): void {
  const civ = getCiv(state, city.owner);
  if (!civ) return;
  if (item.kind === 'unit') {
    const def = UNIT_BY_ID[item.id];
    if (!def) return;
    if (def.class === 'settler' && city.pop < 2) return;
    const unit = spawnUnit(state, city.owner, item.id, city.q, city.r);
    if (unit) {
      if (def.class === 'settler') city.pop -= 1;
      civ.flags[`builtUnit:${item.id}`] = (civ.flags[`builtUnit:${item.id}`] ?? 0) + 1;
      civ.flags['unitsBuilt'] = (civ.flags['unitsBuilt'] ?? 0) + 1;
      if (item.id === 'settler') civ.flags['settlersBuilt'] = (civ.flags['settlersBuilt'] ?? 0) + 1;
      if (civ.isHuman) {
        state.notifications.push({
          id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
          text: `${def.name} trained in ${city.name}.`, type: 'info', q: city.q, r: city.r,
        });
      }
    }
  } else if (item.kind === 'building') {
    const b = BUILDING_BY_ID[item.id];
    if (!b) return;
    addBuilding(state, city, item.id);
    if (civ.isHuman) {
      state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `${b.name} completed in ${city.name}.`, type: 'city', q: city.q, r: city.r,
      });
    }
    civ.flags[`builtBuilding:${item.id}`] = (civ.flags[`builtBuilding:${item.id}`] ?? 0) + 1;
    const builtCount = civ.flags[`builtBuilding:${item.id}`] ?? 0;
    triggerBoost(state, civ.id, `building:${item.id}`);
    triggerBoost(state, civ.id, `building:${item.id}:${builtCount}`);
  } else if (item.kind === 'district') {
    const type = item.id as DistrictType;
    const tile = item.q !== undefined && item.r !== undefined ? getTile(state, item.q, item.r) : findDistrictTile(state, city, type);
    if (!tile) return;
    tile.district = { type, complete: true, buildings: [] };
    tile.feature = undefined;
    tile.improvement = undefined;
    civ.flags['districtsAny'] = (civ.flags['districtsAny'] ?? 0) + 1;
    civ.flags[`district:${type}`] = (civ.flags[`district:${type}`] ?? 0) + 1;
    triggerBoost(state, civ.id, `district:${type}`);
    triggerBoost(state, civ.id, 'district:any');
    const cnt = civ.flags[`district:${type}`] ?? 0;
    triggerBoost(state, civ.id, `district:${type}:${cnt}`);
    addEraScore(state, civ, 1, 'Built a district');
    if (civ.isHuman) {
      state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `${DISTRICT_BY_ID[type].name} completed in ${city.name}.`, type: 'city', q: tile.q, r: tile.r,
      });
    }
  } else if (item.kind === 'wonder') {
    const w = WONDER_BY_ID[item.id];
    const tile = item.q !== undefined && item.r !== undefined ? getTile(state, item.q, item.r) : findWonderTile(state, city, w!);
    if (!w || !tile) return;
    tile.wonder = w.id;
    tile.feature = undefined;
    tile.improvement = undefined;
    if (w.freeBuilding) addBuilding(state, city, w.freeBuilding);
    if (w.freeUnits) {
      for (const fu of w.freeUnits) for (let i = 0; i < fu.count; i++) spawnUnit(state, civ.id, fu.unit, city.q, city.r);
    }
    state.stats.wondersBuilt++;
    addEraScore(state, civ, 4, `Built ${w.name}`);
    if (civ.isHuman) {
      state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `Wonder completed: ${w.name} in ${city.name}!`, type: 'wonder', q: tile.q, r: tile.r,
      });
    }
  } else if (item.kind === 'project') {
    applyProject(state, civ, city, item.id);
  }
  scanBoosts(state);
}

function addBuilding(state: GameState, city: City, buildingId: string): void {
  const b = BUILDING_BY_ID[buildingId];
  if (!b) return;
  if (b.district && b.district !== 'cityCenter') {
    const tile = state.tiles.find((t) => t.cityId === city.id && t.district?.complete && t.district.type === b.district);
    if (tile?.district) {
      if (!tile.district.buildings.includes(buildingId)) tile.district.buildings.push(buildingId);
      return;
    }
  }
  if (!city.buildings.includes(buildingId)) city.buildings.push(buildingId);
}

export function processCityProduction(state: GameState, city: City): void {
  const stats = cityStats(state, city);
  city.lastYields = stats.yields;
  city.foodSurplus = stats.foodSurplus;
  city.turnsToGrow = stats.turnsToGrow;
  if (city.resistanceTurns > 0) city.resistanceTurns--;

  // Civ VI pauses food storage and growth while a Settler is the active order.
  const trainingSettler = city.production[0]?.kind === 'unit' && UNIT_BY_ID[city.production[0].id]?.class === 'settler';
  if (!trainingSettler) {
    city.food += stats.foodSurplus;
    if (city.food >= stats.growthNeeded) {
      city.food -= stats.growthNeeded;
      city.pop += 1;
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
        const owner = getCiv(state, city.owner);
        if (owner?.isHuman) {
          state.notifications.push({
            id: state.nextNotificationId++, turn: state.turn, civ: owner.id,
            text: `${city.name} is starving! Population falls to ${city.pop}.`, type: 'bad', q: city.q, r: city.r,
          });
        }
      }
    }
  }

  // Culture and border growth.
  const civ = getCiv(state, city.owner);
  if (civ) {
    const mods = civMods(state, civ);
    city.cultureStored += stats.yields.culture * (1 + (mods.borderGrowthPct ?? 0) / 100);
  }
  expandBorders(state, city);

  // Production.
  if (city.production.length > 0) {
    let carry = 0;
    let guard = 0;
    while (city.production.length > 0 && guard++ < 10) {
      const item = city.production[0];
      // Queued orders can become illegal as the city changes (for example,
      // starvation can lower a city's population below the Settler minimum).
      if (productionBlockerReason(state, city, item)) break;
      const cost = productionCost(state, city, item);
      const perTurn = productionPerTurn(state, city, item);
      item.progress += perTurn + carry;
      carry = 0;
      if (item.progress < cost) break;
      carry = item.progress - cost;
      city.production.shift();
      completeProductionItem(state, city, item);
    }
  }

  // City HP regeneration.
  if (city.hp < 200 && !cityIsBesieged(state, city)) city.hp = Math.min(200, city.hp + 10);
}

export function processCityYieldExtras(state: GameState, city: City): void {
  const civ = getCiv(state, city.owner);
  if (!civ) return;
  const stats = cityStats(state, city);
  for (const cls of Object.keys(stats.greatPeople) as (keyof typeof stats.greatPeople)[]) {
    civ.greatPeoplePoints[cls] += stats.greatPeople[cls];
  }
}

export function purchaseCostGold(state: GameState, city: City, item: ProductionItem): number {
  const civ = getCiv(state, city.owner);
  const mods = civ ? civMods(state, civ) : {};
  return Math.round(productionCost(state, city, item) * 2 * (1 - (mods.goldPurchaseDiscount ?? 0) / 100));
}

export function purchaseCostFaith(state: GameState, city: City, item: ProductionItem): number {
  const civ = getCiv(state, city.owner);
  const mods = civ ? civMods(state, civ) : {};
  return Math.round(productionCost(state, city, item) * (1 - (mods.faithPurchaseDiscount ?? 0) / 100));
}

export function buyWithGold(state: GameState, city: City, kind: 'unit' | 'building', id: string): { ok: boolean; reason?: string } {
  const civ = getCiv(state, city.owner);
  if (!civ) return { ok: false, reason: 'No owner.' };
  const item: ProductionItem = { kind, id, progress: 0 };
  if (kind === 'unit') {
    const def = UNIT_BY_ID[id];
    if (!def) return { ok: false, reason: 'Unknown unit.' };
    const blocker = unitBuildBlocker(state, civ, def, city);
    if (blocker) return { ok: false, reason: blocker };
  } else {
    if (!availableBuildingsForCity(state, city).some((b) => b.id === id)) return { ok: false, reason: 'Building unavailable.' };
  }
  const cost = purchaseCostGold(state, city, item);
  if (civ.gold < cost) return { ok: false, reason: 'Not enough Gold.' };
  civ.gold -= cost;
  completeProductionItem(state, city, item);
  return { ok: true };
}

export function buyWithFaith(state: GameState, city: City, id: string): { ok: boolean; reason?: string } {
  const civ = getCiv(state, city.owner);
  if (!civ) return { ok: false, reason: 'No owner.' };
  const def = UNIT_BY_ID[id];
  if (!def || def.class !== 'missionary') return { ok: false, reason: 'Only Missionaries can be purchased with Faith.' };
  if (!civ.religion) return { ok: false, reason: 'You have not founded a religion.' };
  if (!hasDistrict(state, city, 'holySite')) return { ok: false, reason: 'Requires a Holy Site.' };
  const item: ProductionItem = { kind: 'unit', id, progress: 0 };
  const cost = purchaseCostFaith(state, city, item);
  if (civ.faith < cost) return { ok: false, reason: 'Not enough Faith.' };
  civ.faith -= cost;
  spawnUnit(state, civ.id, id, city.q, city.r, { religion: civ.religion });
  return { ok: true };
}

export function captureCity(state: GameState, city: City, newOwner: number): void {
  const oldOwner = city.owner;
  const oldCiv = getCiv(state, oldOwner);
  const newCiv = getCiv(state, newOwner);
  if (!newCiv) return;
  city.owner = newOwner;
  city.pop = Math.max(1, Math.floor(city.pop / 2));
  city.resistanceTurns = 3;
  city.hp = 200;
  city.wallHp = 0;
  city.walls = 0;
  city.production = [];
  city.buildings = city.buildings.filter((b) => b === 'palace' || b === 'monument');
  for (const t of state.tiles) {
    if (t.cityId === city.id) t.owner = newOwner;
    if (t.district?.buildings) t.district.buildings = t.district.buildings.filter((b) => b === 'walls');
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
  // The captured city keeps its original-capital status for Domination Victory.
  addEraScore(state, newCiv, 3, 'Captured a city');
  if (newCiv.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: newOwner,
      text: `${city.name} captured!`, type: 'war', q: city.q, r: city.r,
    });
  }
  if (oldCiv?.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: oldOwner,
      text: `${city.name} has fallen to ${newCiv.leader}.`, type: 'bad', q: city.q, r: city.r,
    });
  }
  // City-state conquest.
  if (oldCiv?.isCityState) {
    oldCiv.alive = false;
    for (const c of state.civs) delete c.envoysSent[oldCiv.id];
  }
  // Eliminate a civilization with no cities.
  if (oldCiv && !oldCiv.isCityState) {
    const remaining = state.cities.some((c) => c.owner === oldOwner);
    if (!remaining) {
      oldCiv.alive = false;
      state.units = state.units.filter((u) => u.owner !== oldOwner);
      if (oldCiv.isHuman) {
        state.notifications.push({
          id: state.nextNotificationId++, turn: state.turn, civ: oldOwner,
          text: 'Your civilization has been eliminated.', type: 'bad',
        });
      }
    }
  }
}

export function bestSettleSpot(state: GameState, civ: Civ, fromQ: number, fromR: number, radius = 12): Tile | null {
  const from = getTile(state, fromQ, fromR);
  if (!from) return null;
  let best: Tile | null = null;
  let bestScore = -Infinity;
  for (const t of state.tiles) {
    if (tileDistance(from, t) > radius) continue;
    const check = canFoundCity(state, t.q, t.r);
    if (!check.ok) continue;
    let score = 0;
    const y = tileYields(state, t, civ);
    score += y.food * 3 + y.production * 2 + y.gold + y.science * 1.5 + y.culture * 1.2 + y.faith;
    if (t.river) score += 8;
    if (t.freshWater) score += 6;
    if (t.hills) score += 3;
    for (const n of tileNeighbors(state, t)) {
      if (n.resource) {
        const r = RESOURCE_BY_ID[n.resource];
        if (r?.kind === 'luxury') score += 5;
        else if (r?.kind === 'strategic') score += 4;
        else score += 2;
      }
      if (n.terrain === 'coast' || n.terrain === 'ocean') score += 1;
      if (n.naturalWonder) score += 6;
    }
    // Prefer spots closer to the settler but not too close to other cities.
    score -= tileDistance(from, t) * 1.5;
    const nearestCity = Math.min(...state.cities.filter((c) => c.owner === civ.id).map((c) => {
      const ct = getTile(state, c.q, c.r);
      return ct ? tileDistance(ct, t) : 99;
    }), 99);
    score += Math.min(nearestCity, 8) * 1.5;
    if (score > bestScore) {
      bestScore = score;
      best = t;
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
