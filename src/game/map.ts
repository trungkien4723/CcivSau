import type { City, Civ, GameState, Tile, Unit, UnitDef } from './types';
import { isWaterTerrain, tileKey } from './types';
import { HEX_DIRS, hexDistance, hexSpiral } from './hex';
import { UNIT_BY_ID } from './data/units';
import { TECH_BY_ID } from './data/techs';
import { CIVIC_BY_ID } from './data/civics';
import { NATURAL_WONDER_BY_ID } from './data/terrain';
import { triggerBoost } from './boosts';

const tileCaches = new WeakMap<GameState, Map<string, Tile>>();

export function tileMap(state: GameState): Map<string, Tile> {
  let m = tileCaches.get(state);
  if (!m) {
    m = new Map();
    for (const t of state.tiles) m.set(tileKey(t.q, t.r), t);
    tileCaches.set(state, m);
  }
  return m;
}

export function getTile(state: GameState, q: number, r: number): Tile | undefined {
  return tileMap(state).get(tileKey(q, r));
}

export function getTileByKey(state: GameState, key: string): Tile | undefined {
  return tileMap(state).get(key);
}

export function tileAt(state: GameState, row: number, col: number): Tile | undefined {
  if (row < 0 || row >= state.height || col < 0 || col >= state.width) return undefined;
  return state.tiles[row * state.width + col];
}

export function tileNeighbors(state: GameState, tile: Tile): Tile[] {
  const out: Tile[] = [];
  for (const d of HEX_DIRS) {
    const t = getTile(state, tile.q + d.q, tile.r + d.r);
    if (t) out.push(t);
  }
  return out;
}

export function tileNeighborsIncludingUndefined(state: GameState, tile: Tile): (Tile | undefined)[] {
  return HEX_DIRS.map((d) => getTile(state, tile.q + d.q, tile.r + d.r));
}

export function tileDistance(a: Tile, b: Tile): number {
  return hexDistance(a.q, a.r, b.q, b.r);
}

export function isWater(tile: Tile): boolean {
  return isWaterTerrain(tile.terrain);
}

export function isLand(tile: Tile): boolean {
  return !isWater(tile) && tile.terrain !== 'mountain';
}

export function isImpassable(tile: Tile): boolean {
  if (tile.terrain === 'mountain') return true;
  if (tile.feature === 'ice') return true;
  if (tile.naturalWonder) {
    const nw = NATURAL_WONDER_BY_ID[tile.naturalWonder];
    if (nw?.impassable) return true;
  }
  return false;
}

export function getUnit(state: GameState, id: number): Unit | undefined {
  return state.units.find((u) => u.id === id);
}

export function getCity(state: GameState, id: number): City | undefined {
  return state.cities.find((c) => c.id === id);
}

export function getCiv(state: GameState, id: number): Civ | undefined {
  return state.civs.find((c) => c.id === id);
}

export function getUnitDef(unit: Unit): UnitDef {
  return UNIT_BY_ID[unit.type];
}

export function unitsAt(state: GameState, q: number, r: number, includeDead = false): Unit[] {
  return state.units.filter((u) => u.q === q && u.r === r && (includeDead || u.hp > 0));
}

export function cityAt(state: GameState, q: number, r: number): City | undefined {
  return state.cities.find((c) => c.q === q && c.r === r);
}

export function citiesOf(state: GameState, civId: number): City[] {
  return state.cities.filter((c) => c.owner === civId);
}

export function unitsOf(state: GameState, civId: number): Unit[] {
  return state.units.filter((u) => u.owner === civId);
}

export function hasTech(civ: Civ, tech: string): boolean {
  return civ.techs.includes(tech);
}

export function hasCivic(civ: Civ, civic: string): boolean {
  return civ.civics.includes(civic);
}

export function techEra(civ: Civ): number {
  let max = 0;
  for (const id of civ.techs) {
    const t = TECH_BY_ID[id];
    if (t) max = Math.max(max, ['ancient', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'atomic', 'information', 'future'].indexOf(t.era));
  }
  for (const id of civ.civics) {
    const c = CIVIC_BY_ID[id];
    if (c) max = Math.max(max, ['ancient', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'atomic', 'information', 'future'].indexOf(c.era));
  }
  return max;
}

export function isAtWar(state: GameState, a: number, b: number): boolean {
  if (a === b) return false;
  if (a === -1 || b === -1) return true; // barbarians at war with everyone
  const ca = getCiv(state, a);
  return !!ca?.diplomacy[b]?.war;
}

export function isFriends(state: GameState, a: number, b: number): boolean {
  const ca = getCiv(state, a);
  return !!ca?.diplomacy[b]?.friendship;
}

export function isEnemyUnit(state: GameState, unit: Unit, other: Unit): boolean {
  if (unit.owner === other.owner) return false;
  if (unit.owner === -1 || other.owner === -1) return true;
  return isAtWar(state, unit.owner, other.owner);
}

export function unitOccupiesTile(state: GameState, unit: Unit, tile: Tile): boolean {
  const occupants = unitsAt(state, tile.q, tile.r);
  for (const o of occupants) {
    if (o.id === unit.id) continue;
    const od = UNIT_BY_ID[o.type];
    const md = UNIT_BY_ID[unit.type];
    if (!od || !md) continue;
    const oCivilian = od.class === 'settler' || od.class === 'builder' || od.class === 'trader' || od.class === 'missionary';
    const mCivilian = md.class === 'settler' || md.class === 'builder' || md.class === 'trader' || md.class === 'missionary';
    if (oCivilian === mCivilian) return true;
  }
  return false;
}

function canCrossForeignTerritory(state: GameState, unit: Unit, ownerId: number): boolean {
  const owner = getCiv(state, ownerId);
  const visitor = getCiv(state, unit.owner);
  if (!owner || !visitor) return false;
  const relation = visitor.diplomacy[ownerId];
  const def = UNIT_BY_ID[unit.type];
  const ignoresBorders = def?.class === 'trader' || def?.class === 'missionary';
  // Borders close when their owner adopts Early Empire. Before that civic,
  // civilizations have not established closed borders yet.
  return !!relation?.war || !!relation?.openBorders || !hasCivic(owner, 'earlyEmpire') || ignoresBorders;
}

export function canEnterTile(state: GameState, unit: Unit, tile: Tile, ignoreUnits = false): boolean {
  if (isImpassable(tile)) return false;
  const def = UNIT_BY_ID[unit.type];
  if (!def) return false;
  const ownerCiv = getCiv(state, unit.owner);
  const canSailOcean = ownerCiv ? hasTech(ownerCiv, 'cartography') : false;
  if (def.domain === 'sea') {
    if (!isWater(tile)) return false;
  } else {
    const current = getTile(state, unit.q, unit.r);
    if (isWater(tile)) {
      const alreadyEmbarked = !!current && isWater(current);
      const unitClass = def.class;
      const canEmbark = !!ownerCiv && (
        hasTech(ownerCiv, 'shipbuilding') ||
        (unitClass === 'builder' && hasTech(ownerCiv, 'sailing')) ||
        (unitClass === 'trader' && hasTech(ownerCiv, 'celestialNavigation'))
      );
      if (!alreadyEmbarked && !canEmbark) return false;
      if (tile.terrain === 'ocean' && !canSailOcean) return false;
    }
  }
  const city = cityAt(state, tile.q, tile.r);
  if (city) {
    if (city.owner !== unit.owner) {
      const relation = ownerCiv?.diplomacy[city.owner];
      // City centers cannot be entered while at war; they must be captured
      // through combat. Religious units also cannot enter foreign city centers.
      if (relation?.war || UNIT_BY_ID[unit.type].class === 'missionary') return false;
      if (!canCrossForeignTerritory(state, unit, city.owner)) return false;
    }
    if (def.domain === 'sea' && !isWater(tile)) return false;
  }
  // War grants access to enemy territory. In peace, respect closed borders.
  if (tile.owner !== undefined && tile.owner !== unit.owner && ownerCiv) {
    if (!canCrossForeignTerritory(state, unit, tile.owner)) return false;
  }
  if (!ignoreUnits && unitOccupiesTile(state, unit, tile)) return false;
  return true;
}

export function tileMovementCost(state: GameState, unit: Unit, from: Tile, to: Tile): number {
  const def = UNIT_BY_ID[unit.type];
  if (!def) return 999;
  if (!canEnterTile(state, unit, to, true)) return 999;
  if (def.domain === 'sea') return 1;
  let cost = 1;
  if (to.hills) cost += 1;
  if (to.feature === 'forest' || to.feature === 'rainforest' || to.feature === 'marsh') cost += 1;
  if (from.road && to.road) cost = 1;
  if (isWater(from) !== isWater(to)) cost = 2; // embark/disembark
  else if (isWater(to)) cost = 1;
  const civ = getCiv(state, unit.owner);
  const hasBridge = from.road && to.road && !!civ && hasTech(civ, 'engineering');
  // River crossing consumes 3 movement points total (not 3 extra). The map
  // currently stores rivers on tiles, so this crossing check remains an
  // approximation until river edges are represented explicitly.
  if (from.river && to.river && !hasBridge) cost = Math.max(cost, 3);
  return cost;
}

export interface ReachableEntry {
  tile: Tile;
  cost: number;
  from: string | null;
}

export function reachableTiles(state: GameState, unit: Unit): Map<string, ReachableEntry> {
  const result = new Map<string, ReachableEntry>();
  const start = getTile(state, unit.q, unit.r);
  if (!start) return result;
  const startKey = tileKey(start.q, start.r);
  result.set(startKey, { tile: start, cost: 0, from: null });
  const frontier: { tile: Tile; cost: number }[] = [{ tile: start, cost: 0 }];
  const best = new Map<string, number>([[startKey, 0]]);
  while (frontier.length > 0) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift()!;
    if (cur.cost > unit.moves) continue;
    for (const d of HEX_DIRS) {
      const next = getTile(state, cur.tile.q + d.q, cur.tile.r + d.r);
      if (!next) continue;
      const key = tileKey(next.q, next.r);
      const cost = cur.cost + tileMovementCost(state, unit, cur.tile, next);
      if (cost >= 999 || cost > unit.moves + 1e-6) continue;
      if ((best.get(key) ?? 999) <= cost) continue;
      best.set(key, cost);
      result.set(key, { tile: next, cost, from: tileKey(cur.tile.q, cur.tile.r) });
      frontier.push({ tile: next, cost });
    }
  }
  result.delete(startKey);
  return result;
}

export interface PathResult {
  tiles: Tile[];
  cost: number;
}

export function findPath(
  state: GameState,
  unit: Unit,
  tq: number,
  tr: number,
  opts: { maxCost?: number; ignoreUnits?: boolean; adjacentToTarget?: boolean } = {},
): PathResult | null {
  const start = getTile(state, unit.q, unit.r);
  const goal = getTile(state, tq, tr);
  if (!start || !goal) return null;
  if (start.q === tq && start.r === tr) return { tiles: [], cost: 0 };

  const h = (t: Tile) => hexDistance(t.q, t.r, tq, tr);
  const open: { tile: Tile; g: number; f: number }[] = [{ tile: start, g: 0, f: h(start) }];
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[tileKey(start.q, start.r), 0]]);
  const closed = new Set<string>();
  const maxCost = opts.maxCost ?? 9999;
  let iterations = 0;

  while (open.length > 0 && iterations++ < 8000) {
    open.sort((a, b) => a.f - b.f);
    const cur = open.shift()!;
    const ck = tileKey(cur.tile.q, cur.tile.r);
    if (closed.has(ck)) continue;
    closed.add(ck);
    if (cur.tile.q === tq && cur.tile.r === tr) {
      const path: Tile[] = [];
      let k = ck;
      while (k !== tileKey(start.q, start.r)) {
        const [q, r] = k.split(',').map(Number);
        const t = getTile(state, q, r);
        if (!t) break;
        path.unshift(t);
        k = cameFrom.get(k) ?? tileKey(start.q, start.r);
      }
      return { tiles: path, cost: cur.g };
    }
    for (const d of HEX_DIRS) {
      const next = getTile(state, cur.tile.q + d.q, cur.tile.r + d.r);
      if (!next) continue;
      const nk = tileKey(next.q, next.r);
      if (closed.has(nk)) continue;
      const isGoal = next.q === tq && next.r === tr;
      if (!isGoal && !canEnterTile(state, unit, next, opts.ignoreUnits)) continue;
      if (isGoal && opts.adjacentToTarget) {
        // We're pathing to a tile adjacent to the goal; allow entering intermediate tiles only.
        continue;
      }
      if (isGoal && !canEnterTile(state, unit, next, opts.ignoreUnits) && !opts.adjacentToTarget) continue;
      const step = tileMovementCost(state, unit, cur.tile, next);
      if (step >= 999) continue;
      const ng = cur.g + step;
      if (ng > maxCost) continue;
      if ((gScore.get(nk) ?? Infinity) <= ng) continue;
      gScore.set(nk, ng);
      cameFrom.set(nk, ck);
      open.push({ tile: next, g: ng, f: ng + h(next) });
    }
  }
  return null;
}

export function findPathToAdjacent(
  state: GameState,
  unit: Unit,
  tq: number,
  tr: number,
  opts: { maxCost?: number; ignoreUnits?: boolean } = {},
): PathResult | null {
  const goal = getTile(state, tq, tr);
  if (!goal) return null;
  let best: PathResult | null = null;
  for (const d of HEX_DIRS) {
    const adj = getTile(state, tq + d.q, tr + d.r);
    if (!adj) continue;
    if (!canEnterTile(state, unit, adj, opts.ignoreUnits)) continue;
    const p = findPath(state, unit, adj.q, adj.r, opts);
    if (!p) continue;
    if (!best || p.cost < best.cost) best = p;
  }
  return best;
}

export function nearestFreeTile(state: GameState, q: number, r: number, unit: Unit | null, maxRadius = 4): Tile | undefined {
  const origin = getTile(state, q, r);
  if (!origin) return undefined;
  for (const pos of hexSpiral(q, r, maxRadius)) {
    const t = getTile(state, pos.q, pos.r);
    if (!t) continue;
    if (isImpassable(t)) continue;
    if (t.terrain === 'mountain') continue;
    if (cityAt(state, t.q, t.r)) continue;
    if (unit && !canEnterTile(state, unit, t)) continue;
    if (unit) {
      const def = UNIT_BY_ID[unit.type];
      if (def.domain === 'sea' && !isWater(t)) continue;
      if (def.domain === 'land' && isWater(t)) continue;
    }
    const occupants = unitsAt(state, t.q, t.r);
    if (occupants.length === 0) return t;
    if (unit) {
      const def = UNIT_BY_ID[unit.type];
      const civilian = def.class === 'settler' || def.class === 'builder' || def.class === 'trader' || def.class === 'missionary';
      const canStack = occupants.every((o) => {
        const od = UNIT_BY_ID[o.type];
        const oc = od.class === 'settler' || od.class === 'builder' || od.class === 'trader' || od.class === 'missionary';
        return oc !== civilian;
      });
      if (canStack) return t;
    }
  }
  return undefined;
}

export function computeVisibility(state: GameState, civId: number): void {
  const civ = getCiv(state, civId);
  if (!civ) return;
  civ.visible = {};
  const reveal = (t: Tile, radius: number) => {
    for (const p of hexSpiral(t.q, t.r, radius)) {
      const tile = getTile(state, p.q, p.r);
      if (!tile) continue;
      const k = tileKey(tile.q, tile.r);
      civ.visible[k] = 1;
      if (!civ.explored[k]) {
        civ.explored[k] = 1;
        if (tile.naturalWonder) {
          state.notifications.push({
            id: state.nextNotificationId++, turn: state.turn, civ: civId,
            text: `Discovered ${tile.naturalWonder.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())}!`,
            type: 'good', q: tile.q, r: tile.r,
          });
          triggerBoost(state, civId, 'naturalWonder');
        }
      }
    }
  };
  for (const u of state.units) {
    if (u.owner !== civId) continue;
    const def = UNIT_BY_ID[u.type];
    const tile = getTile(state, u.q, u.r);
    if (!tile) continue;
    let sight = def?.sight ?? 2;
    sight += civ.bonusMods.sight ?? 0;
    if (tile.hills) sight += 1;
    reveal(tile, sight);
  }
  for (const c of state.cities) {
    if (c.owner !== civId) continue;
    const tile = getTile(state, c.q, c.r);
    if (!tile) continue;
    reveal(tile, 4);
  }
}

// Called by visibility and other modules.
