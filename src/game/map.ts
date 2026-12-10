import { hasActivePolicy } from './government';
import type { City, Civ, Domain, GameState, Tile, Unit, UnitDef } from './types';
import { isWaterTerrain, roadTierMovementCost, tileKey } from './types';
import { HEX_DIRS, hexDistance, hexLines, hexSpiral } from './hex';
import { PROMOTION_BY_ID, UNIT_BY_ID } from './data/units';
import { TECH_BY_ID } from './data/techs';
import { CIVIC_BY_ID } from './data/civics';
import { FEATURES, IMPROVEMENT_BY_ID, NATURAL_WONDER_BY_ID } from './data/terrain';
import { DISTRICT_BY_ID } from './data/districts';
import { triggerBoost } from './boosts';
import { addUnitExperience } from './experience';
import { addEraScore } from './moments';
import { effectiveEnvoyCount } from './governors';
import { allianceAgreement, hasActiveAlliance } from './alliances';
import { normalAgeDedicationApplies } from './dedications';
import { addRelic } from './religion';
import { receivesFounderBelief } from './beliefAccess';
import { gameHasExpansion } from './ruleset';

const tileCaches = new WeakMap<GameState, Map<string, Tile>>();
const mountainPortalCaches = new WeakMap<GameState, readonly Tile[]>();

type UnitSpatialIndex = {
  byTile: Map<string, Unit[]>;
  groupsByUnitId: Map<number, { units: Unit[]; ids: Set<number> }>;
};

/** Build a stable unit-position snapshot for one path or reachability search. */
function unitSpatialIndex(state: GameState): UnitSpatialIndex {
  const byTile = new Map<string, Unit[]>();
  const byId = new Map<number, Unit>();
  const escortedBy = new Map<number, Unit[]>();
  for (const unit of state.units) {
    byId.set(unit.id, unit);
    if (unit.hp > 0) {
      const key = tileKey(unit.q, unit.r);
      const occupants = byTile.get(key) ?? [];
      occupants.push(unit);
      byTile.set(key, occupants);
    }
    if (unit.escortedBy !== undefined) {
      const group = escortedBy.get(unit.escortedBy) ?? [];
      group.push(unit);
      escortedBy.set(unit.escortedBy, group);
    }
  }
  const groupsByUnitId = new Map<number, { units: Unit[]; ids: Set<number> }>();
  for (const unit of state.units) {
    const escort = unit.escortedBy === undefined ? unit : byId.get(unit.escortedBy) ?? unit;
    const members = [escort, ...(escortedBy.get(escort.id) ?? [])];
    const group = { units: members, ids: new Set(members.map((member) => member.id)) };
    for (const member of members) groupsByUnitId.set(member.id, group);
  }
  return { byTile, groupsByUnitId };
}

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

export function riverBetween(from: Tile, to: Tile): boolean {
  const direction = HEX_DIRS.findIndex((d) => from.q + d.q === to.q && from.r + d.r === to.r);
  if (direction < 0) return false;
  const fromHasEdges = from.riverEdges !== undefined;
  const toHasEdges = to.riverEdges !== undefined;
  if (fromHasEdges || toHasEdges) {
    return !!((from.riverEdges ?? 0) & (1 << direction)) ||
      !!((to.riverEdges ?? 0) & (1 << ((direction + 3) % 6)));
  }
  // Legacy saves only stored a river flag per tile; retain their best available approximation.
  return from.river && to.river;
}

/** River ID shared by at least two river edges crossing a valid Dam hex. */
export function damRiverId(tile: Tile): number | undefined {
  const counts = new Map<number, number>();
  for (let direction = 0; direction < 6; direction++) {
    if (!((tile.riverEdges ?? 0) & (1 << direction))) continue;
    const id = tile.riverEdgeIds?.[direction];
    if (id !== undefined) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts].find(([, count]) => count >= 2)?.[0];
}

export function isWater(tile: Tile): boolean {
  return isWaterTerrain(tile.terrain);
}

/** Canal and Panama tiles behave as navigable water for naval routefinding only. */
export function isNavigableWater(tile: Tile, state?: GameState): boolean {
  return isWater(tile) || (tile.district?.type === 'canal' && tile.district.complete && !tile.district.pillaged) ||
    tile.wonder === 'panamaCanal' || !!state?.cities.some((city) => city.q === tile.q && city.r === tile.r);
}

export function canalPassageAllowed(from: Tile, to: Tile): boolean {
  const dirsFor = (tile: Tile): number[] | undefined => {
    if (tile.district?.type === 'canal') return tile.district.canalAxis === undefined ? undefined :
      [tile.district.canalAxis, tile.district.canalExitDir ?? ((tile.district.canalAxis + 3) % 6)];
    if (tile.wonder === 'panamaCanal') return tile.canalAxis === undefined ? undefined :
      [tile.canalAxis, tile.canalExitDir ?? ((tile.canalAxis + 3) % 6)];
    return undefined;
  };
  const a = dirsFor(from);
  const b = dirsFor(to);
  const direction = HEX_DIRS.findIndex((d) => from.q + d.q === to.q && from.r + d.r === to.r);
  if (direction < 0) return false;
  if (a && !a.includes(direction)) return false;
  if (b && !b.includes((direction + 3) % 6)) return false;
  return true;
}

/** Civ VI gives embarked land units an era-scaled defensive strength. */
export function embarkedDefenseStrength(state: GameState, unit: Unit): number {
  const civ = getCiv(state, unit.owner);
  const era = civ?.era ?? state.worldEra;
  const maoriBonus = civ?.civ === 'maori' ? 5 : 0;
  if (era === 'ancient') return 10 + maoriBonus;
  if (era === 'classical' || era === 'medieval') return 15 + maoriBonus;
  if (era === 'renaissance') return 30 + maoriBonus;
  if (era === 'industrial') return 35 + maoriBonus;
  if (era === 'modern') return 50 + maoriBonus;
  return 55 + maoriBonus;
}

export function maoriToaAdjacencyPenalty(state: GameState, unit: Unit): number {
  const tile = getTile(state, unit.q, unit.r);
  if (!tile) return 0;
  return state.units.some((other) => {
    const otherTile = other.type === 'toa' && getCiv(state, other.owner)?.civ === 'maori'
      ? getTile(state, other.q, other.r) : undefined;
    return !!otherTile && other.owner !== unit.owner && tileDistance(tile, otherTile) === 1;
  }) ? 5 : 0;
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

/** Active Mountain Tunnel and Qhapaq Ñan portals. */
export function activeMountainPortals(state: GameState): readonly Tile[] {
  const cached = mountainPortalCaches.get(state);
  if (cached) return cached;
  const portals = state.tiles.filter((tile) => ['qhapaqNan', 'mountainTunnel'].includes(tile.improvement ?? '') && !tile.improvementPillaged);
  mountainPortalCaches.set(state, portals);
  return portals;
}

/** Call when a Mountain Tunnel or Qhapaq Ñan is created or removed. */
export function invalidateMountainPortalCache(state: GameState): void {
  mountainPortalCaches.delete(state);
}

/** The territory owner controls a claimed portal; in neutral land the builder does. */
function mountainPortalOwner(tile: Tile): number | undefined {
  return tile.owner ?? tile.improvementOwner;
}

export function movementPathNeighbors(state: GameState, from: Tile, portals: readonly Tile[] = activeMountainPortals(state)): Tile[] {
  if (portals.length === 0) return tileNeighbors(state, from);
  const neighbors = new Map<string, Tile>();
  for (const d of HEX_DIRS) {
    const tile = getTile(state, from.q + d.q, from.r + d.r);
    if (tile) neighbors.set(tileKey(tile.q, tile.r), tile);
  }
  const entrances = portals.filter((portal) => tileDistance(from, portal) === 1);
  for (const entrance of entrances) {
    for (const exit of portals) {
      if (exit === entrance || mountainPortalOwner(entrance) === undefined ||
          mountainPortalOwner(entrance) !== mountainPortalOwner(exit) || !sameMountainRange(state, entrance, exit)) continue;
      for (const d of HEX_DIRS) {
        const tile = getTile(state, exit.q + d.q, exit.r + d.r);
        if (tile && tile.terrain !== 'mountain') neighbors.set(tileKey(tile.q, tile.r), tile);
      }
    }
  }
  return [...neighbors.values()];
}

function sameMountainRange(state: GameState, a: Tile, b: Tile): boolean {
  if (a.q === b.q && a.r === b.r) return true;
  const pending = [a];
  const visited = new Set<string>([tileKey(a.q, a.r)]);
  while (pending.length) {
    const current = pending.pop()!;
    for (const d of HEX_DIRS) {
      const next = getTile(state, current.q + d.q, current.r + d.r);
      if (!next || next.terrain !== 'mountain') continue;
      if (next.q === b.q && next.r === b.r) return true;
      const key = tileKey(next.q, next.r);
      if (!visited.has(key)) { visited.add(key); pending.push(next); }
    }
  }
  return false;
}

export function mountainsShareRange(state: GameState, a: Tile, b: Tile): boolean {
  return a !== b && sameMountainRange(state, a, b);
}

export function usesMountainPortal(state: GameState, from: Tile, to: Tile): boolean {
  if (tileDistance(from, to) <= 1) return false;
  const portals = activeMountainPortals(state);
  return portals.some((entrance) => tileDistance(from, entrance) === 1 &&
    portals.some((exit) => exit !== entrance && mountainPortalOwner(entrance) !== undefined &&
      mountainPortalOwner(entrance) === mountainPortalOwner(exit) && tileDistance(to, exit) === 1 &&
      sameMountainRange(state, entrance, exit)));
}

/** Only Qhapaq Ñan grants the Incan melee attack through a portal network. */
export function usesQhapaqNanAttackPortal(state: GameState, from: Tile, to: Tile): boolean {
  if (tileDistance(from, to) <= 1) return false;
  const entrances = state.tiles.filter((tile) => tile.improvement === 'qhapaqNan' && !tile.improvementPillaged);
  const exits = activeMountainPortals(state);
  return entrances.some((entrance) => tileDistance(from, entrance) === 1 &&
    exits.some((exit) => exit !== entrance && mountainPortalOwner(entrance) !== undefined &&
      mountainPortalOwner(entrance) === mountainPortalOwner(exit) && tileDistance(to, exit) === 1 &&
      sameMountainRange(state, entrance, exit)));
}

/** One portal edge traverses both mountain improvements for Trade Route efficiency. */
export function mountainPortalsTraversed(state: GameState, from: Tile, to: Tile): number {
  return usesMountainPortal(state, from, to) ? 2 : 0;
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

/** Whether a civilization can currently detect a unit (including Camouflage). */
export function unitVisibleToCiv(state: GameState, unit: Unit, civId: number): boolean {
  if (unit.owner === civId) return true;
  const civ = getCiv(state, civId);
  if (!civ) return true;
  if (!civ.visible[tileKey(unit.q, unit.r)]) return false;
  const unitDef = UNIT_BY_ID[unit.type];
  if (unitDef?.hiddenFromNonAdjacent || unitDef?.class === 'navalRaider') {
    const detected = state.units.some((observer) => {
      if (observer.owner !== civId || observer.hp <= 0) return false;
      const observerDef = UNIT_BY_ID[observer.type];
      const distance = hexDistance(observer.q, observer.r, unit.q, unit.r);
      return distance <= 1 ||
        (observerDef?.class === 'navalRaider' && distance <= (observerDef.sight ?? 1)) ||
        (observerDef?.revealsStealthedUnits && distance <= (observerDef.sight ?? 1)) ||
        (observerDef?.revealsUnitClass === unitDef.class && distance <= (observerDef.sight ?? 1));
    });
    if (!detected) return false;
  }
  if (!unit.promotions.some((id) => PROMOTION_BY_ID[id]?.camouflage)) return true;
  return state.units.some((observer) => {
    if (observer.owner !== civId || observer.hp <= 0) return false;
    const distance = hexDistance(observer.q, observer.r, unit.q, unit.r);
    return distance <= 1 || (UNIT_BY_ID[observer.type]?.revealsStealthedUnits &&
      distance <= (UNIT_BY_ID[observer.type]?.sight ?? 1));
  });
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
  if (a < 0 || b < 0) return true; // barbarians and Free Cities are hostile to all major civilizations
  const ca = getCiv(state, a);
  return !!ca?.diplomacy[b]?.war;
}

export function isFriends(state: GameState, a: number, b: number): boolean {
  const ca = getCiv(state, a);
  return !!ca?.diplomacy[b]?.friendship;
}

export function isEnemyUnit(state: GameState, unit: Unit, other: Unit): boolean {
  if (unit.owner === other.owner) return false;
  return isAtWar(state, unit.owner, other.owner);
}

/** Whether any hostile, eligible combat unit projects ZOC onto a tile. */
export function isTileInEnemyZoneOfControl(state: GameState, owner: number, tile: Tile, domain: Domain, movingUnit?: Unit): boolean {
  if ((domain === 'sea') !== isWater(tile)) return false;
  const unitProjectsControl = state.units.some((other) => {
    if (movingUnit && UNIT_BY_ID[movingUnit.type]?.ignoresUnitZoneOfControl) return false;
    if (other.owner === owner || other.hp <= 0) return false;
    const def = UNIT_BY_ID[other.type];
    const movingReligious = movingUnit && UNIT_BY_ID[movingUnit.type]?.class === 'missionary';
    const sourceReligious = def?.class === 'missionary';
    if (movingReligious && sourceReligious) {
      if (movingUnit.religion === other.religion) return false;
      const source = getTile(state, other.q, other.r);
      return !!source && def?.domain === domain && (domain === 'sea') === isWater(source) &&
        tileDistance(source, tile) === 1 && !riverBetween(source, tile);
    }
    if (!isAtWar(state, owner, other.owner)) return false;
    const landMeleeClass = ['melee', 'antiCavalry', 'scout'].includes(def?.class ?? '') ||
      (def?.class === 'cavalry' && def.cavalryRole !== 'ranged');
    const navalClass = ['navalMelee', 'navalRanged', 'navalRaider'].includes(def?.class ?? '') &&
      !['submarine', 'nuclearSubmarine', 'uBoat'].includes(other.type);
    const exertsControl = def?.exertsZoneOfControl === true ||
      (def?.domain === 'land' && landMeleeClass) ||
      (def?.domain === 'sea' && navalClass) ||
      other.promotions.some((promotion) => PROMOTION_BY_ID[promotion]?.exertsZoneOfControl);
    if (!def || !exertsControl || def.domain !== domain) return false;
    const source = getTile(state, other.q, other.r);
    return !!source && (domain === 'sea') === isWater(source) && tileDistance(source, tile) === 1 && !riverBetween(source, tile);
  });
  if (unitProjectsControl) return true;

  // City Centers and active defensible districts exert ZOC into both domains,
  // including across rivers. This matters for both movement and siege rings.
  const defensiveFeatureProjectsControl = state.cities.some((city) => city.owner !== owner && isAtWar(state, owner, city.owner) &&
    hexDistance(city.q, city.r, tile.q, tile.r) === 1) || state.tiles.some((source) => {
      const district = source.district;
      const type = district && String(DISTRICT_BY_ID[district.type]?.replaces ?? district.type);
      const hostileGreatWall = source.improvement === 'greatWall' && !source.improvementPillaged &&
        source.owner !== undefined && source.owner !== owner && isAtWar(state, owner, source.owner) &&
        tileDistance(source, tile) <= 1;
      const hostileDefensiveDistrict = source.owner !== undefined && source.owner !== owner && isAtWar(state, owner, source.owner) &&
        !!district && district.complete && !district.pillaged &&
        (type === 'encampment' || type === 'oppidum') && tileDistance(source, tile) === 1;
      return hostileGreatWall || hostileDefensiveDistrict;
    });
  return defensiveFeatureProjectsControl;
}

/** Whether a hostile combat unit controls this tile for the moving unit. */
export function isInEnemyZoneOfControl(state: GameState, unit: Unit, tile: Tile): boolean {
  const movingDef = UNIT_BY_ID[unit.type];
  if (!movingDef || movingDef.class === 'cavalry' || movingDef.class === 'navalRaider') return false;
  return isTileInEnemyZoneOfControl(state, unit.owner, tile, movingDef.domain, unit);
}

export function unitOccupiesTile(state: GameState, unit: Unit, tile: Tile, spatialIndex?: UnitSpatialIndex): boolean {
  const indexedGroup = spatialIndex?.groupsByUnitId.get(unit.id);
  let group = indexedGroup?.units;
  if (!group) {
    const escort = unit.escortedBy === undefined ? unit :
      state.units.find((candidate) => candidate.id === unit.escortedBy) ?? unit;
    group = escort === unit
      ? [unit, ...state.units.filter((candidate) => candidate.escortedBy === unit.id)]
      : [escort, ...state.units.filter((candidate) => candidate.escortedBy === escort.id)];
  }
  const groupIds = indexedGroup?.ids ?? new Set(group.map((member) => member.id));
  const tileUnits = spatialIndex?.byTile.get(tileKey(tile.q, tile.r)) ?? unitsAt(state, tile.q, tile.r);
  const occupants = tileUnits.filter((other) => !groupIds.has(other.id) &&
    (UNIT_BY_ID[other.type]?.domain !== 'air' || other.airPatrolling) &&
    (UNIT_BY_ID[other.type]?.domain !== 'air' || other.owner !== unit.owner));
  if (occupants.length === 0) return false;
  // Different civilizations cannot stack units. In particular, religious
  // units do not bypass this rule during war.
  if (occupants.some((other) => other.owner !== unit.owner)) return true;
  const category = (candidate: Unit): 'combat' | 'support' | 'civilian' | undefined => {
    const def = UNIT_BY_ID[candidate.type];
    if (!def) return undefined;
    if (def.class === 'support') return 'support';
    if ((def.strength ?? 0) > 0 || (def.rangedStrength ?? 0) > 0 || (def.bombardStrength ?? 0) > 0) return 'combat';
    return 'civilian';
  };
  const movingCategories = group.map(category);
  const occupiedCategories = occupants.map(category).filter(
    (entry): entry is 'combat' | 'support' | 'civilian' => entry !== undefined,
  );
  if (movingCategories.some((entry) => entry === undefined) || occupiedCategories.length !== occupants.length) return true;
  const allCategories = [...movingCategories, ...occupiedCategories] as ('combat' | 'support' | 'civilian')[];
  if (new Set(allCategories).size !== allCategories.length) return true;

  // Escort formations are a single linked group and may use all three normal
  // land slots (combat, civilian, Support) even away from a City Center.
  if (group.length > 1) return occupants.length > 0;

  // A City Center can hold Civ VI's three separate occupancy slots at once:
  // one combat unit, one Support unit, and one non-combat unit.
  if (cityAt(state, tile.q, tile.r)?.owner === unit.owner) {
    return allCategories.length > 3;
  }

  // On ordinary tiles a Support unit must accompany a combat unit; support
  // units cannot stack with one another or with an unescorted civilian.
  if (occupants.length !== 1) return true;
  const movingCategory = movingCategories[0];
  const otherCategory = occupiedCategories[0];
  return !((movingCategory === 'combat' && otherCategory !== 'combat') ||
    (otherCategory === 'combat' && movingCategory !== 'combat'));
}

export function canShareMilitaryReligiousTile(a: Unit, b: Unit): boolean {
  const aDef = UNIT_BY_ID[a.type];
  const bDef = UNIT_BY_ID[b.type];
  if (!aDef || !bDef) return false;
  const aReligious = aDef.class === 'missionary';
  const bReligious = bDef.class === 'missionary';
  const aMilitary = (aDef.strength ?? 0) > 0 || (aDef.rangedStrength ?? 0) > 0 || (aDef.bombardStrength ?? 0) > 0;
  const bMilitary = (bDef.strength ?? 0) > 0 || (bDef.rangedStrength ?? 0) > 0 || (bDef.bombardStrength ?? 0) > 0;
  return aReligious && bMilitary || bReligious && aMilitary;
}

function canCrossForeignTerritory(state: GameState, unit: Unit, ownerId: number): boolean {
  if (ownerId === -2) return true;
  const owner = getCiv(state, ownerId);
  const visitor = getCiv(state, unit.owner);
  if (!owner || !visitor) return false;
  const relation = visitor.diplomacy[ownerId];
  const def = UNIT_BY_ID[unit.type];
  const ignoresBorders = def?.class === 'trader' || def?.class === 'missionary' || !!unit.ignoresClosedBorders;
  if (ignoresBorders) return true;
  if (owner.isCityState && !relation?.war) {
    const envoyCount = effectiveEnvoyCount(state, visitor.id, ownerId);
    const isSuzerain = envoyCount >= 3 && state.civs.every((other) =>
      other.isCityState || !other.alive || other.id === visitor.id || effectiveEnvoyCount(state, other.id, ownerId) < envoyCount);
    if (isSuzerain || hasActivePolicy(visitor, 'gunboatDiplomacy')) return true;
    // City-States do not negotiate Open Borders. Their territory is accessible
    // only to their Suzerain (or through Gunboat Diplomacy), even before Early Empire.
    return false;
  }
  // Borders close when their owner adopts Early Empire. Before that civic,
  // civilizations have not established closed borders yet.
  return !!relation?.war || !!relation?.openBorders || !hasCivic(owner, 'earlyEmpire');
}

export function canEnterTile(state: GameState, unit: Unit, tile: Tile, ignoreUnits = false,
  spatialIndex?: UnitSpatialIndex): boolean {
  if (isImpassable(tile)) return false;
  const districtType = tile.district && (DISTRICT_BY_ID[tile.district.type]?.replaces ?? tile.district.type);
  if (tile.owner !== unit.owner && tile.district?.complete && !tile.district.pillaged && districtType === 'encampment') return false;
  const def = UNIT_BY_ID[unit.type];
  if (!def) return false;
  // Aircraft are based in Aerodromes; sorties use their separate air-operation
  // actions and must never enter the ordinary map movement/pathfinding flow.
  if (def.domain === 'air') return false;
  const ownerCiv = getCiv(state, unit.owner);
  const hasOceanTech = ownerCiv && (ownerCiv.civ === 'maori' || hasTech(ownerCiv, ownerCiv.civ === 'norway' ? 'shipbuilding' : 'cartography'));
  const canSailOcean = !!hasOceanTech || !!ownerCiv && (ownerCiv.bonusMods.navalOceanAccess ?? 0) > 0;
  if (def.domain === 'sea') {
    if (!isNavigableWater(tile, state)) return false;
    if (tile.terrain === 'ocean' && !canSailOcean) return false;
  } else {
    const current = getTile(state, unit.q, unit.r);
    if (isWater(tile)) {
      const alreadyEmbarked = !!current && isWater(current);
      const unitClass = def.class;
      const canEmbark = !!ownerCiv && (
        hasTech(ownerCiv, 'shipbuilding') ||
        (unitClass === 'builder' && hasTech(ownerCiv, 'sailing')) ||
        (unitClass === 'trader' && (hasTech(ownerCiv, 'celestialNavigation') || ownerCiv?.civ === 'portugal'))
      );
      if (!alreadyEmbarked && !canEmbark) return false;
      if (tile.terrain === 'ocean' && !hasOceanTech) return false;
    }
  }
  const city = cityAt(state, tile.q, tile.r);
  if (city) {
    if (city.owner !== unit.owner) {
      // A Free City has no diplomacy or open-borders action; take its center
      // through melee combat instead of walking into it.
      if (city.owner === -2) return false;
      const relation = ownerCiv?.diplomacy[city.owner];
      // City centers cannot be entered while at war; they must be captured
      // through combat. Religious units also cannot enter foreign city centers.
      if (relation?.war || UNIT_BY_ID[unit.type].class === 'missionary') return false;
      if (unit.type !== 'trader' && !canCrossForeignTerritory(state, unit, city.owner)) return false;
    }
    if (def.domain === 'sea' && !isNavigableWater(tile, state)) return false;
  }
  // War grants access to enemy territory; Traders ignore cultural borders.
  if (unit.type !== 'trader' && tile.owner !== undefined && tile.owner !== unit.owner && ownerCiv) {
    if (!canCrossForeignTerritory(state, unit, tile.owner)) return false;
  }
  if (!ignoreUnits && unitOccupiesTile(state, unit, tile, spatialIndex)) return false;
  return true;
}

export function embarkConsumesAllMovement(state: GameState, unit: Unit, from: Tile, to: Tile): boolean {
  if (isWater(from) || !isWater(to) || UNIT_BY_ID[unit.type]?.domain !== 'land' ||
    getCiv(state, unit.owner)?.civ === 'norway') return false;
  // Gitarja's religious units pay no movement to embark. `tileMovementCost`
  // already removes the extra transition cost; this helper handles the
  // separate default rule that would otherwise consume all remaining moves.
  if (getCiv(state, unit.owner)?.civ === 'indonesia' && UNIT_BY_ID[unit.type]?.class === 'missionary') return false;
  if (getCiv(state, unit.owner)?.civ === 'phoenicia' && UNIT_BY_ID[unit.type]?.class === 'settler') return false;
  if ([from, to].some((tile) => tile.owner === unit.owner && tile.district?.type === 'royalDockyard' &&
    tile.district.complete && !tile.district.pillaged)) return false;
  const fromCity = cityAt(state, from.q, from.r)?.owner === unit.owner;
  const fromHarbor = from.owner === unit.owner && from.district?.type === 'harbor' && from.district.complete;
  return !fromCity && !fromHarbor;
}

export function tileMovementCost(
  state: GameState,
  unit: Unit,
  from: Tile,
  to: Tile,
  opts: { allowEnemyCity?: boolean; allowEnemyDefensibleDistrict?: boolean; amphibiousAttack?: boolean } = {},
): number {
  // Ordinary movement always crosses one hex edge. The only legal long edge
  // is a same-owner link between mountain portals; rejecting
  // everything else here keeps pathfinding and execution from skipping an
  // expensive or restricted tile in between.
  if (hexDistance(from.q, from.r, to.q, to.r) !== 1 && !usesMountainPortal(state, from, to)) return 999;
  const def = UNIT_BY_ID[unit.type];
  if (!def) return 999;
  const improvementMovementCost = to.improvement && !to.improvementPillaged
    ? IMPROVEMENT_BY_ID[to.improvement]?.movementCost
    : undefined;
  // Mountain portals connect land movement across a mountain range; they must not
  // create an artificial sea lane between coastal tiles beside two portals.
  if (def.domain !== 'land' && usesMountainPortal(state, from, to)) return 999;
  const enemyCityTarget = opts.allowEnemyCity && state.cities.some((city) => city.q === to.q && city.r === to.r && city.owner !== unit.owner);
  const targetDistrict = to.district && (DISTRICT_BY_ID[to.district.type]?.replaces ?? to.district.type);
  const enemyDefensibleDistrictTarget = opts.allowEnemyDefensibleDistrict && to.owner !== unit.owner &&
    to.district?.complete && !to.district.pillaged && targetDistrict === 'encampment';
  if (!canEnterTile(state, unit, to, true) && !enemyCityTarget && !enemyDefensibleDistrictTarget) return 999;
  if (UNIT_BY_ID[unit.type]?.domain === 'sea' && !canalPassageAllowed(from, to)) return 999;
  if (def.domain === 'sea') return Math.max(1, improvementMovementCost ?? 1);
  if (usesMountainPortal(state, from, to)) return 2;
  const civ = getCiv(state, unit.owner);
  let cost = 1;
  const missionaryZeal = UNIT_BY_ID[unit.type]?.class === 'missionary' && civ && unit.religion !== undefined &&
    receivesFounderBelief(state, civ, 'missionaryZeal', unit.religion);
  if (!missionaryZeal && to.hills && !def.ignoresHillsMovement && !unit.altitudeTraining &&
      !(gameHasExpansion(state, 'riseAndFall') && unit.matterhornTraining)) cost += 1;
  if (!missionaryZeal && to.feature &&
      !(def.ignoresWoodsMovement && (to.feature === 'forest' || to.feature === 'rainforest'))) {
    cost += (FEATURES[to.feature]?.movementCost ?? 1) - 1;
  }
  const terrainDiscount = unit.promotions.reduce((discount, id) => {
    const promotion = PROMOTION_BY_ID[id];
    const featureDiscount = promotion?.movementDiscountFeatures?.includes(to.feature as NonNullable<Tile['feature']>) ? 1 : 0;
    const hillDiscount = to.hills && promotion?.movementDiscountHills ? 1 : 0;
    return discount + featureDiscount + hillDiscount;
  }, 0);
  cost = Math.max(1, cost - terrainDiscount);
  const roadAccessible = (tile: Tile) => tile.owner === undefined || !isAtWar(state, unit.owner, tile.owner);
  const canUseRoadSegment = from.road && !from.roadPillaged && to.road && !to.roadPillaged &&
    roadAccessible(from) && roadAccessible(to);
  if (canUseRoadSegment) {
    // Route quality is attached to the destination tile, like the terrain
    // movement cost it replaces. Legacy roads without a tier are Ancient.
    cost = roadTierMovementCost(to.roadTier ?? 'ancient');
  }
  const naval = UNIT_BY_ID[unit.type]?.domain === 'sea';
  const fromWaterDomain = naval ? isNavigableWater(from, state) : isWater(from);
  const toWaterDomain = naval ? isNavigableWater(to, state) : isWater(to);
  if (naval && !canalPassageAllowed(from, to)) return 999;
  if (fromWaterDomain !== toWaterDomain) {
    const IndonesianReligiousUnit = civ?.civ === 'indonesia' && def.class === 'missionary';
    const PhoenicianSettler = civ?.civ === 'phoenicia' && def.class === 'settler';
    const hasActiveRoyalDockyard = (tile: Tile) => tile.owner === unit.owner &&
      tile.district?.type === 'royalDockyard' && tile.district.complete && !tile.district.pillaged;
    const royalDockyardTransition = hasActiveRoyalDockyard(from) || hasActiveRoyalDockyard(to);
    if (opts.amphibiousAttack) cost = 1;
    else if (IndonesianReligiousUnit || PhoenicianSettler) {
      // These abilities remove only the embark/disembark surcharge. Preserve
      // the normal terrain cost of the land tile when disembarking onto Hills,
      // Woods, Marsh, etc.
      if (toWaterDomain) cost = 1;
    }
    else if (civ?.civ === 'norway') cost = toWaterDomain ? 1 : cost;
    else if (royalDockyardTransition) cost = toWaterDomain ? 1 : cost;
    else if (toWaterDomain) cost = 1; // Embarking spends all remaining MP when the move is applied.
    else if (def.ignoresDisembarkMovementPenalty) cost = 1;
    else cost += 1; // Disembarking has an additional movement cost.
  }
  else if (toWaterDomain) cost = 1;
  const bridgeTier = (tier: Tile['roadTier']) => tier !== undefined && tier !== 'ancient';
  const hasBridge = canUseRoadSegment &&
    (bridgeTier(from.roadTier) || bridgeTier(to.roadTier));
  // Crossing a river consumes 3 movement points total (not 3 extra).
  if (riverBetween(from, to) && !hasBridge && !opts.amphibiousAttack) cost = Math.max(cost, 3);
  // Improvements such as the Dutch Polder can raise a tile's entry cost.
  // Pillage disables this movement effect until the improvement is repaired.
  if (improvementMovementCost !== undefined) cost = Math.max(cost, improvementMovementCost);
  return cost;
}

/** Full-movement units may spend their entire allotment to enter one costly tile. */
export function movementCostForTurnStep(unit: Unit, terrainCost: number, alreadyMoved = !!unit.movedThisTurn): number {
  if (terrainCost >= 999) return terrainCost;
  if (!alreadyMoved && unit.moves >= unit.maxMoves && terrainCost > unit.moves) return unit.moves;
  return terrainCost;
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
  const convoyBonus = !unit.supplyConvoyMovementBonusGranted && !unit.movedThisTurn && !unit.hasMovedThisTurn &&
    state.units.some((other) => other.id !== unit.id && other.owner === unit.owner && other.type === 'supplyConvoy' &&
      tileDistance(start, getTile(state, other.q, other.r) ?? start) <= 1);
  const movementUnit = convoyBonus ? { ...unit, moves: unit.moves + 1, maxMoves: unit.maxMoves + 1 } : unit;
  result.set(startKey, { tile: start, cost: 0, from: null });
  const frontier: { tile: Tile; cost: number }[] = [{ tile: start, cost: 0 }];
  const best = new Map<string, number>([[startKey, 0]]);
  const portals = activeMountainPortals(state);
  const spatialIndex = unitSpatialIndex(state);
  while (frontier.length > 0) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift()!;
    if (cur.cost > movementUnit.moves) continue;
    if (cur.cost > 0 && isInEnemyZoneOfControl(state, unit, cur.tile)) continue;
    for (const next of movementPathNeighbors(state, cur.tile, portals)) {
      if (unitOccupiesTile(state, unit, next, spatialIndex)) continue;
      const key = tileKey(next.q, next.r);
      const terrainCost = tileMovementCost(state, unit, cur.tile, next);
      const stepCost = movementCostForTurnStep(movementUnit, terrainCost, !!movementUnit.movedThisTurn || cur.cost > 0);
      const entryCost = cur.cost + stepCost;
      if (entryCost >= 999 || entryCost > movementUnit.moves + 1e-6) continue;
      const endsMovement = embarkConsumesAllMovement(state, unit, cur.tile, next);
      const cost = endsMovement ? movementUnit.moves : entryCost;
      if ((best.get(key) ?? 999) <= cost) continue;
      best.set(key, cost);
      result.set(key, { tile: next, cost, from: tileKey(cur.tile.q, cur.tile.r) });
      if (endsMovement) continue;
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

function findPathWithPortals(
  state: GameState,
  unit: Unit,
  tq: number,
  tr: number,
  opts: { maxCost?: number; ignoreUnits?: boolean; adjacentToTarget?: boolean } = {},
  portals: readonly Tile[],
  spatialIndex = unitSpatialIndex(state),
): PathResult | null {
  const start = getTile(state, unit.q, unit.r);
  const goal = getTile(state, tq, tr);
  if (!start || !goal) return null;
  if (start.q === tq && start.r === tr) return { tiles: [], cost: 0 };
  if (opts.adjacentToTarget || !canEnterTile(state, unit, goal, opts.ignoreUnits, spatialIndex)) return null;

  const h = (t: Tile) => portals.length ? 0 : hexDistance(t.q, t.r, tq, tr);
  type PathNode = { tile: Tile; g: number; f: number; order: number };
  const open: PathNode[] = [];
  let order = 0;
  const before = (a: PathNode, b: PathNode) => a.f < b.f || a.f === b.f && a.order < b.order;
  const pushOpen = (node: PathNode) => {
    let index = open.push(node) - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (before(open[parent], node)) break;
      open[index] = open[parent];
      index = parent;
    }
    open[index] = node;
  };
  const popOpen = (): PathNode | undefined => {
    if (!open.length) return undefined;
    const first = open[0];
    const last = open.pop()!;
    if (open.length) {
      let index = 0;
      while (true) {
        const left = index * 2 + 1;
        const right = left + 1;
        if (left >= open.length) break;
        const child = right < open.length && before(open[right], open[left]) ? right : left;
        if (before(last, open[child])) break;
        open[index] = open[child];
        index = child;
      }
      open[index] = last;
    }
    return first;
  };
  pushOpen({ tile: start, g: 0, f: h(start), order: order++ });
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[tileKey(start.q, start.r), 0]]);
  const closed = new Set<string>();
  const maxCost = opts.maxCost ?? 9999;
  let iterations = 0;

  while (open.length > 0 && iterations++ < 8000) {
    const cur = popOpen()!;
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
    for (const next of movementPathNeighbors(state, cur.tile, portals)) {
      const nk = tileKey(next.q, next.r);
      if (closed.has(nk)) continue;
      // Check every tile, including the destination. A path preview must not
      // make a closed foreign border look traversable just because it is the
      // requested endpoint.
      if (!canEnterTile(state, unit, next, opts.ignoreUnits, spatialIndex)) continue;
      const step = tileMovementCost(state, unit, cur.tile, next);
      if (step >= 999) continue;
      const ng = cur.g + step;
      if (ng > maxCost) continue;
      if ((gScore.get(nk) ?? Infinity) <= ng) continue;
      gScore.set(nk, ng);
      cameFrom.set(nk, ck);
      pushOpen({ tile: next, g: ng, f: ng + h(next), order: order++ });
    }
  }
  return null;
}

export function findPath(
  state: GameState,
  unit: Unit,
  tq: number,
  tr: number,
  opts: { maxCost?: number; ignoreUnits?: boolean; adjacentToTarget?: boolean } = {},
): PathResult | null {
  return findPathWithPortals(state, unit, tq, tr, opts, activeMountainPortals(state));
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
  // A six-neighbor approach can run up to six A* searches. Mountain portals
  // rarely change, so scan the map once for the whole target query instead of
  // once per adjacent tile.
  const portals = activeMountainPortals(state);
  const spatialIndex = unitSpatialIndex(state);
  let best: PathResult | null = null;
  for (const d of HEX_DIRS) {
    const adj = getTile(state, tq + d.q, tr + d.r);
    if (!adj) continue;
    if (!canEnterTile(state, unit, adj, opts.ignoreUnits, spatialIndex)) continue;
    const p = findPathWithPortals(state, unit, adj.q, adj.r, opts, portals, spatialIndex);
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
    if (unit && !unitOccupiesTile(state, unit, t)) return t;
  }
  return undefined;
}

/** Find a legal refuge at the closest friendly city, without an arbitrary retreat-distance cap. */
export function nearestCityRefuge(state: GameState, unit: Unit, excludedCityId?: number): Tile | undefined {
  const cities = state.cities
    .filter((city) => city.owner === unit.owner && city.id !== excludedCityId)
    .sort((a, b) => hexDistance(a.q, a.r, unit.q, unit.r) - hexDistance(b.q, b.r, unit.q, unit.r));
  for (const city of cities) {
    const center = getTile(state, city.q, city.r);
    if (center && canEnterTile(state, unit, center) && !unitOccupiesTile(state, unit, center)) return center;
    const nearby = nearestFreeTile(state, city.q, city.r, unit);
    if (nearby) return nearby;
  }
  return undefined;
}

export function computeVisibility(state: GameState, civId: number): void {
  const civ = getCiv(state, civId);
  if (!civ) return;
  civ.visible = {};
  const cityCenterKeys = new Set(state.cities
    .filter((city) => city.owner === civId)
    .map((city) => tileKey(city.q, city.r)));
  const exploredContinents = new Set(state.tiles
    .filter((tile) => civ.explored[tileKey(tile.q, tile.r)] === 1)
    .map((tile) => tile.continent));
  const blocksSight = (tile: Tile, observerHasVantage: boolean, sentry: boolean, ignoresWoods: boolean): boolean => {
    if (tile.terrain === 'mountain' || !!tile.naturalWonder) return true;
    const hasWoods = tile.feature === 'forest' || tile.feature === 'rainforest';
    if (ignoresWoods && hasWoods) return false;
    if (sentry && hasWoods && !tile.hills) return false;
    if (observerHasVantage) return tile.hills && hasWoods;
    return tile.hills || hasWoods;
  };
  const canSee = (origin: Tile, target: Tile, sentry = false, ignoresWoods = false): boolean => {
    if (origin.q === target.q && origin.r === target.r) return true;
    const cityCenterVantage = cityCenterKeys.has(tileKey(origin.q, origin.r));
    const encampmentVantage = origin.owner === civId && !!origin.district?.complete && !origin.district.pillaged &&
      (origin.district.type === 'encampment' || DISTRICT_BY_ID[origin.district.type]?.replaces === 'encampment');
    const observerHasVantage = !!origin.hills || cityCenterVantage || encampmentVantage;
    // If a ray touches a hex vertex, one clear bordering line is enough; the
    // target is fully hidden only when both possible lines are obstructed.
    return hexLines(origin.q, origin.r, target.q, target.r).some((line) =>
      line.slice(1, -1).every((point) => {
        const between = getTile(state, point.q, point.r);
        return !between || !blocksSight(between, observerHasVantage, sentry, ignoresWoods);
      }));
  };
  const reveal = (t: Tile, radius: number, sentry = false, scoutingUnit?: Unit) => {
    for (const p of hexSpiral(t.q, t.r, radius)) {
      const tile = getTile(state, p.q, p.r);
      if (!tile || !canSee(t, tile, sentry, !!scoutingUnit && !!UNIT_BY_ID[scoutingUnit.type]?.ignoresWoodsSight)) continue;
      const k = tileKey(tile.q, tile.r);
      civ.visible[k] = 1;
      if (!civ.explored[k]) {
        const continentPreviouslyExplored = exploredContinents.has(tile.continent);
        civ.explored[k] = 1;
        exploredContinents.add(tile.continent);
        if (normalAgeDedicationApplies(civ, 'hicSuntDracones') &&
            !continentPreviouslyExplored) {
          addEraScore(state, civ, 3, `Discovered a new continent for Hic Sunt Dracones (${tile.continent})`);
        }
        if (tile.naturalWonder) {
          const wonderFlag = `naturalWonderDiscovered:${tile.naturalWonder}`;
          const alreadyDiscovered = civ.flags[wonderFlag] === 1;
          civ.flags[wonderFlag] = 1;
          const worldFirstFlag = `naturalWonderFirstInWorld:${tile.naturalWonder}`;
          const worldFirst = !state.civs.some((other) => !other.isCityState && other.flags[worldFirstFlag] === 1);
          const wonderName = tile.naturalWonder.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
          if (!alreadyDiscovered) {
            if (normalAgeDedicationApplies(civ, 'hicSuntDracones')) {
              addEraScore(state, civ, 3, `Discovered ${wonderName} for Hic Sunt Dracones`);
            }
            if (!civ.isCityState) {
              civ.flags[worldFirstFlag] = 1;
              addEraScore(state, civ, worldFirst ? 3 : 1,
                worldFirst ? `First civilization to discover ${wonderName}` : `Discovered ${wonderName}`);
            }
            state.notifications.push({
              id: state.nextNotificationId++, turn: state.turn, civ: civId,
              text: `Discovered ${wonderName}!`, type: 'good', q: tile.q, r: tile.r,
            });
            triggerBoost(state, civId, 'naturalWonder');
            if (scoutingUnit && UNIT_BY_ID[scoutingUnit.type]?.class === 'scout') {
              addUnitExperience(scoutingUnit, hasActivePolicy(civ, 'survey') ? 20 : 10, state.gameSpeed);
            }
          }
          const kandy = state.civs.find((candidate) => candidate.isCityState && candidate.civ === 'kandy' && candidate.alive);
          if (!alreadyDiscovered && kandy) {
            const envoyCount = effectiveEnvoyCount(state, civ.id, kandy.id);
            const isSuzerain = envoyCount >= 3 && state.civs.every((other) =>
              other.isCityState || !other.alive || other.id === civ.id || effectiveEnvoyCount(state, other.id, kandy.id) < envoyCount);
            if (isSuzerain) {
              if (addRelic(state, civ, false)) {
                state.notifications.push({
                  id: state.nextNotificationId++, turn: state.turn, civ: civId,
                  text: `Kandy's blessing: you found a Relic at ${wonderName}.`,
                  type: 'good', q: tile.q, r: tile.r,
                });
              }
            }
          }
        }
      }
    }
  };
  // Qhapaq Ñan grants its controlling civilization vision of the mountain
  // and the six tiles around it, including while the mountain is neutral.
  for (const tile of state.tiles) {
    if (tile.improvement === 'qhapaqNan' && !tile.improvementPillaged &&
        mountainPortalOwner(tile) === civId) reveal(tile, 1);
  }
  // Territory remains visible to its owner, with one additional tile of
  // visibility beyond each border tile.
  for (const tile of state.tiles) {
    if (tile.owner === civId) reveal(tile, 1);
  }
  for (const u of state.units) {
    if (u.owner !== civId) continue;
    const def = UNIT_BY_ID[u.type];
    const tile = getTile(state, u.q, u.r);
    if (!tile) continue;
    let sight = def?.sight ?? 2;
    sight += civ.bonusMods.sight ?? 0;
    // Porta do Cerco grants +1 Sight to Portuguese units. Keep the actual fog
    // of war radius in sync with unitSight(), which also exposes this bonus to
    // unit panels and targeting previews.
    if (civ.civ === 'portugal') sight += 1;
    if (tile.hills) sight += 1;
    const sentry = u.promotions.some((id) => id === 'sentry');
    sight += u.promotions.reduce((bonus, id) => bonus + (PROMOTION_BY_ID[id]?.sight ?? 0), 0);
    reveal(tile, sight, sentry, u);
  }
  for (const c of state.cities) {
    if (c.owner !== civId) continue;
    const tile = getTile(state, c.q, c.r);
    if (!tile) continue;
    // A City Center has a two-tile base sight radius. Walls defend it but do
    // not grant the project-only four-tile scouting radius used previously.
    reveal(tile, 2);
  }
  // A City-State's current Suzerain sees its territory and the 3-hex ring
  // around it, plus the normal sight of the City-State's units.
  for (const cityState of state.civs) {
    if (!cityState.isCityState || !cityState.alive) continue;
    const suzerain = state.civs.find((candidate) => candidate.id === civId && !candidate.isCityState && candidate.alive);
    if (!suzerain || effectiveEnvoyCount(state, civId, cityState.id) < 3 ||
      state.civs.some((candidate) => candidate.alive && !candidate.isCityState && candidate.id !== civId &&
        effectiveEnvoyCount(state, candidate.id, cityState.id) >= effectiveEnvoyCount(state, civId, cityState.id))) continue;
    for (const tile of state.tiles) {
      if (tile.owner === cityState.id) reveal(tile, 3);
    }
    for (const unit of state.units) {
      if (unit.owner !== cityState.id) continue;
      const tile = getTile(state, unit.q, unit.r);
      const def = UNIT_BY_ID[unit.type];
      if (!tile || !def) continue;
      let sight = def.sight ?? 2;
      if (tile.hills) sight += 1;
      const sentry = unit.promotions.some((id) => id === 'sentry');
      sight += unit.promotions.reduce((bonus, id) => bonus + (PROMOTION_BY_ID[id]?.sight ?? 0), 0);
      reveal(tile, sight, sentry);
    }
  }
  // Sleep is persistent, but units wake when an enemy enters their sight.
  // The shared visibility map handles line-of-sight; the distance check keeps
  // a distant enemy spotted by an ally from waking every sleeper.
  for (const unit of state.units) {
    if (unit.owner !== civId || !unit.sleeping) continue;
    const unitTile = getTile(state, unit.q, unit.r);
    const def = UNIT_BY_ID[unit.type];
    if (!unitTile || !def) continue;
    const sight = (def.sight ?? 2) + (unitTile.hills ? 1 : 0) +
      (civ.bonusMods.sight ?? 0) + (civ.civ === 'portugal' ? 1 : 0) +
      unit.promotions.reduce((bonus, id) => bonus + (PROMOTION_BY_ID[id]?.sight ?? 0), 0);
    const enemySpotted = state.units.some((enemy) => {
      if (enemy.owner === civId) return false;
      if (enemy.owner >= 0 && (!getCiv(state, enemy.owner)?.alive || !isAtWar(state, civId, enemy.owner))) return false;
      const enemyTile = getTile(state, enemy.q, enemy.r);
      return !!enemyTile && civ.visible[tileKey(enemy.q, enemy.r)] === 1 && hexDistance(unit.q, unit.r, enemy.q, enemy.r) <= sight;
    });
    if (enemySpotted) unit.sleeping = false;
  }
}

/** Military Alliances of Level 2+ share vision normally; Poundmaker shares it through every active Alliance type. */
export function shareAllianceVisibility(state: GameState): void {
  for (let i = 0; i < state.civs.length; i++) {
    const a = state.civs[i];
    if (!a.alive || a.isCityState) continue;
    for (let j = i + 1; j < state.civs.length; j++) {
      const b = state.civs[j];
      const relation = a.diplomacy[b.id];
      const militaryAlliance = allianceAgreement(relation, 'military');
      const creeAlliance = (a.civ === 'cree' || b.civ === 'cree') && hasActiveAlliance(relation);
      const standardSharedVision = !!militaryAlliance && militaryAlliance.turns > 0 && militaryAlliance.level >= 2;
      if (!b.alive || b.isCityState || !(creeAlliance || standardSharedVision)) continue;
      a.visible = { ...a.visible, ...b.visible };
      b.visible = { ...b.visible, ...a.visible };
      a.explored = { ...a.explored, ...b.explored };
      b.explored = { ...b.explored, ...a.explored };
    }
  }
}

// Called by visibility and other modules.
