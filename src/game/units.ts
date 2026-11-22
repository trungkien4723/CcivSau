import type { Civ, GameState, ImprovementDef, Tile, Unit, UnitDef } from './types';
import { emptyYields } from './types';
import { UNIT_BY_ID, PROMOTIONS, PROMOTION_BY_ID } from './data/units';
import { IMPROVEMENTS, IMPROVEMENT_BY_ID, RESOURCE_BY_ID } from './data/terrain';
import { civMods } from './mods';
import { cityStats, tileYields } from './yields';
import { triggerBoost, scanBoosts } from './boosts';
import {
  canEnterTile, cityAt, findPath, getCiv, getCity, getTile, hasTech, isAtWar, isWater, nearestFreeTile,
  reachableTiles, tileDistance, tileMovementCost, tileNeighbors, unitsAt,
} from './map';
import { foundCity, canFoundCity, hasDistrict, hasResource } from './cities';
import { removeUnit, spawnUnit } from './spawn';
import { spreadReligion } from './religion';
import { establishTradeRoute } from './trade';
import { addEraScore } from './research';
import { RNG } from './rng';

export function unitStrength(state: GameState, unit: Unit, attacking = false, defending = false): number {
  const def = UNIT_BY_ID[unit.type];
  if (!def) return 0;
  const civ = getCiv(state, unit.owner);
  const mods = civ ? civMods(state, civ) : {};
  let strength = def.strength ?? 0;
  const tile = getTile(state, unit.q, unit.r);
  if (tile) {
    if (tile.hills) strength += 3;
    if (tile.feature === 'forest' || tile.feature === 'rainforest') strength += 3;
    if (tile.feature === 'marsh') strength -= 2;
    if (def.domain === 'land' && isWater(tile)) strength = Math.max(0, Math.floor(strength * 0.4));
  }
  if (unit.fortified > 0) strength += 6;
  for (const p of unit.promotions) {
    const promo = PROMOTION_BY_ID[p];
    if (!promo) continue;
    if (attacking && promo.strength) strength += promo.strength;
    if (defending && promo.defense) strength += promo.defense;
    if (defending && promo.strength) strength += promo.strength;
  }
  strength += mods.combat ?? 0;
  if (unit.hp < 100) strength -= Math.floor((100 - unit.hp) / 10);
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
  if (unit.hp < 100) s -= Math.floor((100 - unit.hp) / 10);
  return Math.max(1, s);
}

export function unitIsRanged(unit: Unit): boolean {
  const def = UNIT_BY_ID[unit.type];
  return !!def?.rangedStrength;
}

export function unitIsCivilian(unit: Unit): boolean {
  const def = UNIT_BY_ID[unit.type];
  return !!def && ['settler', 'builder', 'trader', 'missionary'].includes(def.class);
}

export function unitCanAttack(state: GameState, unit: Unit): boolean {
  if (unit.hasAttacked) return false;
  const def = UNIT_BY_ID[unit.type];
  if (!def || unitIsCivilian(unit)) return false;
  if (unit.hp <= 0) return false;
  const tile = getTile(state, unit.q, unit.r);
  if (def.domain === 'land' && tile && isWater(tile)) return false;
  if (unit.moves <= 0) return false;
  return true;
}

export function resetUnitTurn(state: GameState, unit: Unit): void {
  const def = UNIT_BY_ID[unit.type];
  if (!def) return;
  const civ = getCiv(state, unit.owner);
  const mods = civ ? civMods(state, civ) : {};
  let maxMoves = def.movement + (mods.movement ?? 0);
  for (const p of unit.promotions) {
    const promo = PROMOTION_BY_ID[p];
    if (promo?.movement) maxMoves += promo.movement;
  }
  const remainedInactive = !unit.movedThisTurn && !unit.hasAttacked;
  unit.maxMoves = Math.max(1, maxMoves);
  unit.moves = unit.maxMoves;
  unit.hasAttacked = false;
  if (unit.fortified > 0) unit.fortifyTurns += 1;

  // A unit must remain inactive for the turn to heal.
  const tile = getTile(state, unit.q, unit.r);
  if (tile && unit.hp < 100 && remainedInactive) {
    const def = UNIT_BY_ID[unit.type];
    if (def?.domain === 'sea') {
      if (tile.owner === unit.owner) unit.hp = Math.min(100, unit.hp + 2);
    } else if (isWater(tile)) {
      // Embarked units can heal only in friendly waters.
      if (tile.owner === unit.owner) unit.hp = Math.min(100, unit.hp + 15);
    } else {
      let heal = tile.owner === undefined ? 10 : tile.owner === unit.owner ? 15 : 5;
      const city = tile.cityId !== undefined ? getCity(state, tile.cityId) : undefined;
      if (city?.owner === unit.owner || (tile.district?.complete && tile.district.type === 'encampment' && tile.owner === unit.owner)) heal = 20;
      unit.hp = Math.min(100, unit.hp + heal);
    }
  }
  unit.movedThisTurn = false;
}

export function collectGoodyHut(state: GameState, unit: Unit, tile: Tile): void {
  if (!tile.goodyHut) return;
  tile.goodyHut = false;
  const civ = getCiv(state, unit.owner);
  if (!civ) return;
  const rng = new RNG(state.rngState);
  const roll = rng.int(0, 5);
  state.rngState = rng.state;
  let text = '';
  if (roll === 0) {
    const amount = 40 + state.turn;
    civ.gold += amount;
    text = `A tribal village gifts ${amount} Gold.`;
  } else if (roll === 1) {
    const amount = 25 + Math.floor(state.turn / 2);
    civ.faith += amount;
    text = `A tribal village shares ancient rites: +${amount} Faith.`;
  } else if (roll === 2) {
    const amount = 30 + Math.floor(state.turn / 2);
    civ.scienceOverflow += amount;
    text = `A tribal village shares knowledge: +${amount} Science.`;
  } else if (roll === 3) {
    const amount = 25 + Math.floor(state.turn / 2);
    civ.cultureOverflow += amount;
    text = `A tribal village shares songs and stories: +${amount} Culture.`;
  } else if (roll === 4) {
    const unitType = state.turn < 40 ? 'scout' : state.turn < 100 ? 'archer' : 'swordsman';
    const spawned = spawnUnit(state, civ.id, unitType, tile.q, tile.r);
    text = spawned ? `A tribal village joins your cause: a ${UNIT_BY_ID[unitType].name}.` : 'A tribal village offers supplies.';
    if (!spawned) civ.gold += 30;
  } else {
    const city = state.cities.find((c) => c.owner === civ.id);
    if (city && city.pop < 10) {
      city.pop += 1;
      text = `A tribal village joins ${city.name}: +1 Population.`;
    } else {
      civ.gold += 40;
      text = 'A tribal village offers supplies: +40 Gold.';
    }
  }
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id, text, type: 'good', q: tile.q, r: tile.r,
    });
  }
}

export function clearBarbarianCamp(state: GameState, unit: Unit, tile: Tile): void {
  if (!tile.barbCamp) return;
  tile.barbCamp = false;
  const civ = getCiv(state, unit.owner);
  if (!civ) return;
  civ.gold += 50;
  civ.flags['clearedBarbCamp'] = (civ.flags['clearedBarbCamp'] ?? 0) + 1;
  addEraScore(state, civ, 2, 'Cleared a barbarian camp');
  triggerBoost(state, civ.id, 'barbCamp');
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: 'Barbarian camp cleared: +50 Gold.', type: 'good', q: tile.q, r: tile.r,
    });
  }
}

export function moveUnit(state: GameState, unit: Unit, tq: number, tr: number): boolean {
  const start = getTile(state, unit.q, unit.r);
  const goal = getTile(state, tq, tr);
  if (!start || !goal) return false;
  if (start.q === tq && start.r === tr) return false;
  const occupants = unitsAt(state, tq, tr).filter((u) => u.id !== unit.id);
  const myDef = UNIT_BY_ID[unit.type];
  if (!myDef) return false;
  const myCivilian = myDef.class === 'settler' || myDef.class === 'builder' || myDef.class === 'trader' || myDef.class === 'missionary';
  const dist = tileDistance(start, goal);
  // Out of movement: still allow queueing (or changing) the destination for next turn.
  if (unit.moves <= 0) {
    const queued = findPath(state, unit, tq, tr, {});
    if (!queued || queued.tiles.length === 0) return false;
    unit.destination = { q: tq, r: tr };
    return true;
  }
  const canStack = occupants.length === 0 || occupants.every((u) => {
    if (u.owner !== unit.owner) return false;
    const od = UNIT_BY_ID[u.type];
    if (!od) return false;
    const oCivilian = od.class === 'settler' || od.class === 'builder' || od.class === 'trader' || od.class === 'missionary';
    if (myCivilian && !oCivilian) return true;
    if (!myCivilian && oCivilian) return false;
    return oCivilian === myCivilian;
  });
  // Single-step move (possibly stacking with a friendly unit). Costs the real terrain price.
  const stepCost = tileMovementCost(state, unit, start, goal);
  if (dist === 1 && canStack && stepCost <= unit.moves + 1e-6 && canEnterTile(state, unit, goal, false)) {
    unit.q = tq;
    unit.r = tr;
    unit.moves = Math.max(0, unit.moves - stepCost);
    unit.fortified = 0;
    unit.fortifyTurns = 0;
    unit.movedThisTurn = true;
    if (goal.goodyHut) collectGoodyHut(state, unit, goal);
    if (goal.barbCamp && !unitIsCivilian(unit)) clearBarbarianCamp(state, unit, goal);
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

export function moveAlongPath(state: GameState, unit: Unit, path: Tile[]): boolean {
  let moved = false;
  for (const next of path) {
    if (unit.moves <= 0) break;
    if (next.q === unit.q && next.r === unit.r) continue;
    const cur = getTile(state, unit.q, unit.r);
    if (!cur) break;
    const occupants = unitsAt(state, next.q, next.r).filter((u) => u.id !== unit.id);
    const myDef = UNIT_BY_ID[unit.type];
    if (!myDef) break;
    const myCivilian = myDef.class === 'settler' || myDef.class === 'builder' || myDef.class === 'trader' || myDef.class === 'missionary';
    const hostile = occupants.find((u) => {
      if (u.owner === -1 || unit.owner === -1) return true;
      return u.owner !== unit.owner && isAtWar(state, unit.owner, u.owner);
    });
    if (hostile) break;
    const friendlyCombat = occupants.some((u) => {
      if (u.owner !== unit.owner) return false;
      const od = UNIT_BY_ID[u.type];
      if (!od) return false;
      const oCivilian = od.class === 'settler' || od.class === 'builder' || od.class === 'trader' || od.class === 'missionary';
      if (myCivilian && !oCivilian) return false;
      if (!myCivilian && oCivilian) return false;
      return oCivilian === myCivilian;
    });
    if (friendlyCombat) break;
    if (!canEnterTile(state, unit, next, true)) break;
    const step = tileMovementCost(state, unit, cur, next);
    if (step >= 999 || step > unit.moves + 1e-6) break;
    unit.q = next.q;
    unit.r = next.r;
    unit.moves = Math.max(0, unit.moves - step);
    unit.fortified = 0;
    unit.fortifyTurns = 0;
    unit.movedThisTurn = true;
    moved = true;
    if (next.goodyHut) collectGoodyHut(state, unit, next);
    if (next.barbCamp && !unitIsCivilian(unit)) clearBarbarianCamp(state, unit, next);
    if (unit.moves <= 0) break;
  }
  if (moved) scanBoosts(state);
  return moved;
}

export function movementTiles(state: GameState, unit: Unit): Set<string> {
  return new Set(reachableTiles(state, unit).keys());
}

export function improvementValidForTile(state: GameState, civ: Civ, tile: Tile, imp: ImprovementDef, opts: { ignoreTech?: boolean } = {}): boolean {
  if (tile.owner !== civ.id) return false;
  if (tile.district || tile.wonder || tile.naturalWonder) return false;
  if (tile.terrain === 'mountain' || tile.terrain === 'ocean') return false;
  if (tile.improvement === imp.id) return false;
  if (imp.uniqueTo && imp.uniqueTo !== civ.civ) return false;
  if (!opts.ignoreTech) {
    if (imp.tech && !hasTech(civ, imp.tech)) return false;
    if (imp.civic && !civ.civics.includes(imp.civic)) return false;
  }
  if (imp.terrain && !imp.terrain.includes(tile.terrain)) return false;
  if (imp.feature && tile.feature !== imp.feature) return false;
  if (imp.resource && tile.resource !== imp.resource) return false;
  if (tile.resource && !imp.resource && !imp.uniqueTo) {
    const res = RESOURCE_BY_ID[tile.resource];
    if (!res || res.improvement !== imp.id) return false;
  }
  if (tile.feature === 'forest' && !['mine', 'lumberMill', 'camp', 'plantation'].includes(imp.id) && !imp.uniqueTo) return false;
  if (tile.feature === 'rainforest' && !['mine', 'plantation'].includes(imp.id) && !imp.uniqueTo) return false;
  if (tile.feature === 'marsh' && !imp.uniqueTo) return false;
  if (imp.hills && !tile.hills) {
    if (!tile.resource) return false;
  }
  if (imp.id === 'mine' && !tile.hills && !tile.resource) return false;
  if (imp.id === 'fishingBoats' && !isWater(tile)) return false;
  if (imp.id === 'oilWell' && tile.resource !== 'oil') return false;
  if (imp.id === 'offshorePlatform' && tile.resource !== 'oil') return false;
  if (imp.id === 'lumberMill' && tile.feature !== 'forest') return false;
  return true;
}

export function validImprovementsForTile(state: GameState, unit: Unit, tile: Tile, opts: { ignoreTech?: boolean } = {}): ImprovementDef[] {
  const civ = getCiv(state, unit.owner);
  if (!civ) return [];
  if (unit.type !== 'builder') return [];
  if (tile.q !== unit.q || tile.r !== unit.r) return [];
  return IMPROVEMENTS.filter((imp) => improvementValidForTile(state, civ, tile, imp, opts));
}

export function buildImprovement(state: GameState, unit: Unit, impId: string): { ok: boolean; reason?: string } {
  const civ = getCiv(state, unit.owner);
  const tile = getTile(state, unit.q, unit.r);
  if (!civ || !tile) return { ok: false, reason: 'Invalid builder.' };
  if (unit.type !== 'builder') return { ok: false, reason: 'Only Builders can build improvements.' };
  if (!unit.charges || unit.charges <= 0) return { ok: false, reason: 'No charges left.' };
  const imp = IMPROVEMENT_BY_ID[impId];
  if (!imp) return { ok: false, reason: 'Unknown improvement.' };
  if (!improvementValidForTile(state, civ, tile, imp)) return { ok: false, reason: 'Cannot build here.' };
  tile.improvement = imp.id;
  tile.improvementPillaged = false;
  unit.charges -= 1;
  unit.moves = 0;
  civ.flags['improvementsAny'] = (civ.flags['improvementsAny'] ?? 0) + 1;
  civ.flags[`improvement:${imp.id}`] = (civ.flags[`improvement:${imp.id}`] ?? 0) + 1;
  triggerBoost(state, civ.id, `improvement:${imp.id}`);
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
  scanBoosts(state);
  return { ok: true };
}

export function harvestFeature(state: GameState, unit: Unit): { ok: boolean; reason?: string } {
  const civ = getCiv(state, unit.owner);
  const tile = getTile(state, unit.q, unit.r);
  if (!civ || !tile) return { ok: false, reason: 'Invalid tile.' };
  if (unit.type !== 'builder') return { ok: false, reason: 'Only Builders can harvest.' };
  if (!unit.charges || unit.charges <= 0) return { ok: false, reason: 'No charges left.' };
  if (!tile.feature || tile.feature === 'oasis' || tile.feature === 'reef' || tile.feature === 'ice' || tile.feature === 'floodplains') {
    return { ok: false, reason: 'Nothing to harvest here.' };
  }
  const city = state.cities.find((c) => c.owner === civ.id && c.id === tile.cityId) ??
    state.cities.filter((c) => c.owner === civ.id).sort((a, b) => tileDistance(getTile(state, a.q, a.r)!, tile) - tileDistance(getTile(state, b.q, b.r)!, tile))[0];
  const amount = tile.feature === 'forest' ? 25 : tile.feature === 'rainforest' ? 20 : 15;
  if (city) {
    city.production.unshift({ kind: 'project', id: 'harvest', progress: 0 });
    city.production.shift();
    const first = city.production[0];
    if (first) first.progress += amount;
    else city.food += 0; // no queue: the production is lost
  }
  tile.feature = undefined;
  unit.charges -= 1;
  unit.moves = 0;
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `Harvested ${tile.feature ?? 'the land'} for ${amount} Production.`, type: 'good', q: tile.q, r: tile.r,
    });
  }
  if (unit.charges <= 0) removeUnit(state, unit);
  return { ok: true };
}

export function foundCityWithUnit(state: GameState, unit: Unit): { ok: boolean; reason?: string } {
  if (unit.type !== 'settler') return { ok: false, reason: 'Only a Settler can found a city.' };
  const check = canFoundCity(state, unit.q, unit.r);
  if (!check.ok) return { ok: false, reason: check.reason };
  const city = foundCity(state, unit);
  return city ? { ok: true } : { ok: false, reason: 'Could not found the city.' };
}

export function spreadReligionWithUnit(state: GameState, unit: Unit, cityId: number): { ok: boolean; reason?: string } {
  if (unit.type !== 'missionary') return { ok: false, reason: 'Only a Missionary can spread religion.' };
  const city = getCity(state, cityId);
  if (!city) return { ok: false, reason: 'No city.' };
  if (!unit.religion) return { ok: false, reason: 'This Missionary has no religion.' };
  if (tileDistance(getTile(state, unit.q, unit.r)!, getTile(state, city.q, city.r)!) > 1) {
    return { ok: false, reason: 'Move next to the city.' };
  }
  if (!unit.charges || unit.charges <= 0) return { ok: false, reason: 'No charges left.' };
  spreadReligion(state, unit.religion, city, 100);
  unit.charges -= 1;
  unit.moves = 0;
  if (unit.charges <= 0) removeUnit(state, unit);
  return { ok: true };
}

export function establishRouteWithUnit(state: GameState, unit: Unit): { ok: boolean; reason?: string } {
  if (unit.type !== 'trader') return { ok: false, reason: 'Only a Trader can establish a trade route.' };
  const city = cityAt(state, unit.q, unit.r);
  if (!city || city.owner !== unit.owner) return { ok: false, reason: 'Move the Trader into one of your cities.' };
  const result = establishTradeRoute(state, unit.owner, city.id);
  if (result.ok) removeUnit(state, unit);
  return result;
}

export function fortifyUnit(unit: Unit): void {
  unit.fortified = 1;
  unit.fortifyTurns = 0;
  unit.moves = 0;
  unit.destination = undefined;
}

export function disbandUnit(state: GameState, unit: Unit): void {
  removeUnit(state, unit);
}

export function xpThreshold(level: number): number {
  return [0, 10, 25, 45, 70][Math.min(level, 4)] ?? 100;
}

export function availablePromotions(state: GameState, unit: Unit): string[] {
  const def = UNIT_BY_ID[unit.type];
  if (!def) return [];
  if (unit.xp < xpThreshold(unit.level)) return [];
  return PROMOTIONS.filter((p) => p.class.includes(def.class) && !unit.promotions.includes(p.id)).map((p) => p.id);
}

export function promoteUnit(state: GameState, unit: Unit, promotionId: string): boolean {
  const def = UNIT_BY_ID[unit.type];
  const promo = PROMOTION_BY_ID[promotionId];
  if (!def || !promo || !promo.class.includes(def.class)) return false;
  if (unit.promotions.includes(promotionId)) return false;
  if (unit.xp < xpThreshold(unit.level)) return false;
  unit.xp -= xpThreshold(unit.level);
  unit.level += 1;
  unit.promotions.push(promotionId);
  unit.hp = Math.min(100, unit.hp + 30);
  unit.moves = 0;
  const civ = getCiv(state, unit.owner);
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
  return Math.max(0, def.maintenance + (mods.maintenance ?? 0));
}

export function unitSight(state: GameState, unit: Unit): number {
  const def = UNIT_BY_ID[unit.type];
  if (!def) return 2;
  const civ = getCiv(state, unit.owner);
  const mods = civ ? civMods(state, civ) : {};
  let sight = (def.sight ?? 2) + (mods.sight ?? 0);
  const tile = getTile(state, unit.q, unit.r);
  if (tile?.hills) sight += 1;
  for (const p of unit.promotions) {
    const promo = PROMOTION_BY_ID[p];
    if (promo?.id === 'sentry') sight += 1;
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

export function canUpgrade(_state: GameState, _unit: Unit): boolean {
  return false;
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
