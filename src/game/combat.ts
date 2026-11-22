import type { City, Civ, GameState, Unit } from './types';
import { UNIT_BY_ID, PROMOTION_BY_ID } from './data/units';
import { getCiv, getTile, isWater, tileDistance, tileNeighbors, unitsAt } from './map';
import { cityDefenseStrength } from './yields';
import { civMods } from './mods';
import { captureCity } from './cities';
import { removeUnit } from './spawn';
import { triggerBoost } from './boosts';
import { RNG } from './rng';

export interface CombatResult {
  ok: boolean;
  reason?: string;
  attackerDamage?: number;
  defenderDamage?: number;
  killed?: boolean;
  captured?: boolean;
  cityCaptured?: boolean;
  xpGained?: number;
}

function damageFactor(attack: number, defense: number): number {
  return 30 * Math.exp(0.04 * (attack - defense));
}

function rollVariance(rng: RNG): number {
  return 0.85 + rng.next() * 0.3;
}

function grantXp(unit: Unit, amount: number): void {
  if (unit.hp <= 0) return;
  unit.xp += amount;
}

export function isRangedUnit(unit: Unit): boolean {
  return !!UNIT_BY_ID[unit.type]?.rangedStrength;
}

export function attackRange(unit: Unit): number {
  const def = UNIT_BY_ID[unit.type];
  if (!def) return 0;
  if (def.rangedStrength) return def.range ?? 2;
  return 1;
}

function isCombatUnit(unit: Unit): boolean {
  const def = UNIT_BY_ID[unit.type];
  return !!def && !['settler', 'builder', 'trader', 'missionary'].includes(def.class) &&
    ((def.strength ?? 0) > 0 || (def.rangedStrength ?? 0) > 0);
}

export function canAttackUnit(state: GameState, attacker: Unit, defender: Unit): boolean {
  if (!isCombatUnit(attacker)) return false;
  if (attacker.owner === defender.owner) return false;
  if (attacker.hp <= 0 || defender.hp <= 0) return false;
  if (attacker.hasAttacked || attacker.moves <= 0) return false;
  const a = getTile(state, attacker.q, attacker.r);
  const b = getTile(state, defender.q, defender.r);
  if (!a || !b) return false;
  const dist = tileDistance(a, b);
  if (dist > attackRange(attacker)) return false;
  if (dist === 0) return false;
  if (attacker.owner === -1 || defender.owner === -1) return true;
  const civ = getCiv(state, attacker.owner);
  if (!civ) return false;
  return !!civ.diplomacy[defender.owner]?.war;
}

export function canAttackCity(state: GameState, attacker: Unit, city: City): boolean {
  if (!isCombatUnit(attacker)) return false;
  if (city.owner === attacker.owner) return false;
  if (attacker.hp <= 0 || attacker.hasAttacked || attacker.moves <= 0) return false;
  const a = getTile(state, attacker.q, attacker.r);
  const b = getTile(state, city.q, city.r);
  if (!a || !b) return false;
  if (tileDistance(a, b) > attackRange(attacker)) return false;
  if (attacker.owner === -1) return true;
  const civ = getCiv(state, attacker.owner);
  return !!civ?.diplomacy[city.owner]?.war;
}

export function attackTargets(state: GameState, unit: Unit): { units: Unit[]; cities: City[] } {
  const units: Unit[] = [];
  const cities: City[] = [];
  const a = getTile(state, unit.q, unit.r);
  if (!a) return { units, cities };
  const range = attackRange(unit);
  for (const other of state.units) {
    if (other.owner === unit.owner || other.hp <= 0) continue;
    const b = getTile(state, other.q, other.r);
    if (!b) continue;
    if (tileDistance(a, b) > range) continue;
    if (canAttackUnit(state, unit, other)) units.push(other);
  }
  for (const city of state.cities) {
    if (city.owner === unit.owner) continue;
    const b = getTile(state, city.q, city.r);
    if (!b) continue;
    if (tileDistance(a, b) > range) continue;
    if (canAttackCity(state, unit, city)) cities.push(city);
  }
  return { units, cities };
}

function effectiveStrength(state: GameState, unit: Unit, attacking: boolean, isDefending: boolean): number {
  const def = UNIT_BY_ID[unit.type];
  if (!def) return 1;
  const civ = getCiv(state, unit.owner);
  const mods = civ ? civMods(state, civ) : {};
  let strength = (def.strength ?? 10) + (mods.combat ?? 0);
  const tile = getTile(state, unit.q, unit.r);
  if (tile) {
    if (tile.hills) strength += 3;
    if (tile.feature === 'forest' || tile.feature === 'rainforest') strength += 3;
    if (tile.feature === 'marsh') strength -= 2;
    if (def.domain === 'land' && isWater(tile)) strength = Math.floor(strength * 0.4);
  }
  if (isDefending) {
    if (unit.fortified > 0) strength += Math.min(6, unit.fortifyTurns * 3);
    // Anti-cavalry bonus against cavalry.
    if (def.class === 'antiCavalry') strength += 0; // applied in resolve
  }
  for (const p of unit.promotions) {
    const promo = PROMOTION_BY_ID[p];
    if (!promo) continue;
    if (attacking && promo.strength) strength += promo.strength;
    if (isDefending && (promo.defense ?? promo.strength)) strength += promo.defense ?? promo.strength ?? 0;
    if (attacking && promo.vsCity) strength += 0;
  }
  if (unit.hp < 100 && def.id !== 'samurai') strength -= Math.floor((100 - unit.hp) / 10);
  return Math.max(1, strength);
}

function applyAntiCavalryBonus(attacker: Unit, defender: Unit, strength: number): number {
  const a = UNIT_BY_ID[attacker.type];
  const d = UNIT_BY_ID[defender.type];
  if (a?.class === 'antiCavalry' && d?.class === 'cavalry') return strength + 10;
  return strength;
}

export function resolveUnitCombat(state: GameState, attacker: Unit, defender: Unit): CombatResult {
  if (!canAttackUnit(state, attacker, defender)) return { ok: false, reason: 'Cannot attack that unit.' };
  const rng = new RNG(state.rngState);
  const defDef = UNIT_BY_ID[defender.type];
  if (!defDef) return { ok: false, reason: 'Unknown defender.' };

  // Civilian capture: a melee unit that attacks an undefended civilian captures it.
  if (['settler', 'builder', 'trader', 'missionary'].includes(defDef.class) && !isRangedUnit(attacker)) {
    defender.owner = attacker.owner;
    defender.moves = 0;
    defender.hp = 100;
    defender.promotions = [];
    defender.xp = 0;
    defender.level = 1;
    attacker.hasAttacked = true;
    attacker.moves = 0;
    attacker.movedThisTurn = true;
    state.rngState = rng.state;
    return { ok: true, captured: true, xpGained: 2 };
  }

  let atk = effectiveStrength(state, attacker, true, false);
  let def = effectiveStrength(state, defender, false, true);
  atk = applyAntiCavalryBonus(attacker, defender, atk);

  const ranged = isRangedUnit(attacker);
  const variance = rollVariance(rng);
  let defenderDamage = Math.round(damageFactor(atk, def) * variance);
  let attackerDamage = 0;
  if (!ranged) {
    attackerDamage = Math.round(damageFactor(def, atk) * (0.85 + rng.next() * 0.3));
  }
  // Cities provide protection to units inside them.
  const defCity = state.cities.find((c) => c.q === defender.q && c.r === defender.r);
  if (defCity && defCity.owner === defender.owner) defenderDamage = Math.max(1, Math.round(defenderDamage * 0.7));

  defenderDamage = Math.max(1, Math.min(defender.hp, defenderDamage));
  attackerDamage = Math.max(0, Math.min(attacker.hp, attackerDamage));
  defender.hp -= defenderDamage;
  attacker.hp -= attackerDamage;
  attacker.hasAttacked = true;
  attacker.movedThisTurn = true;
  attacker.moves = 0;

  let killed = false;
  if (defender.hp <= 0) {
    killed = true;
    removeUnit(state, defender);
    grantXp(attacker, 8);
    state.stats.battlesWon++;
    const civ = getCiv(state, attacker.owner);
    if (civ) {
      civ.flags['kills'] = (civ.flags['kills'] ?? 0) + 1;
      if (defender.owner === -1) {
        civ.flags['barbKills'] = (civ.flags['barbKills'] ?? 0) + 1;
        triggerBoost(state, civ.id, `killBarbarians:${Math.min(3, civ.flags['barbKills'])}`);
      }
      triggerBoost(state, civ.id, `kill:${defender.type}`);
    }
    // Melee units can advance into the tile.
    if (!ranged) {
      const tile = getTile(state, defender.q, defender.r);
      const occupied = unitsAt(state, defender.q, defender.r).some((u) => u.owner !== attacker.owner);
      if (tile && !occupied && !state.cities.some((c) => c.q === tile.q && c.r === tile.r)) {
        const def = UNIT_BY_ID[attacker.type];
        if (def?.domain === 'sea' ? isWater(tile) : !isWater(tile)) {
          attacker.q = tile.q;
          attacker.r = tile.r;
        }
      }
    }
  } else {
    grantXp(attacker, 4);
    grantXp(defender, 3);
  }
  if (attacker.hp <= 0) {
    removeUnit(state, attacker);
    grantXp(defender, 8);
  }
  state.rngState = rng.state;
  return {
    ok: true,
    attackerDamage,
    defenderDamage,
    killed,
    xpGained: killed ? 8 : 4,
  };
}

export function resolveCityCombat(state: GameState, attacker: Unit, city: City): CombatResult {
  if (!canAttackCity(state, attacker, city)) return { ok: false, reason: 'Cannot attack that city.' };
  const rng = new RNG(state.rngState);
  const defDef = UNIT_BY_ID[attacker.type];
  const ranged = isRangedUnit(attacker);
  const civ = getCiv(state, attacker.owner);
  const mods = civ ? civMods(state, civ) : {};
  let atk = effectiveStrength(state, attacker, true, false);
  for (const p of attacker.promotions) {
    const promo = PROMOTION_BY_ID[p];
    if (promo?.vsCity) atk += promo.vsCity;
  }
  atk += mods.vsCity ?? 0;
  if (defDef?.class === 'siege') atk += 5;
  const defense = cityDefenseStrength(state, city);
  let damage = Math.round(damageFactor(atk, defense) * rollVariance(rng));

  let wallDamage = 0;
  if (city.wallHp > 0) {
    wallDamage = Math.min(city.wallHp, Math.round(damage * (defDef?.class === 'siege' ? 1.5 : 1)));
    city.wallHp -= wallDamage;
    damage = Math.max(1, Math.round(damage * 0.25));
  }
  city.hp = Math.max(0, city.hp - damage);

  // City retaliation, stronger against melee attackers.
  let attackerDamage = 0;
  if (!ranged) {
    attackerDamage = Math.round(damageFactor(defense, atk) * (0.85 + rng.next() * 0.3));
    // Garrison unit takes some damage too.
    const garrison = state.units.find((u) => u.owner === city.owner && u.q === city.q && u.r === city.r);
    if (garrison) garrison.hp = Math.max(1, garrison.hp - Math.round(attackerDamage * 0.25));
  }
  attacker.hp = Math.max(0, attacker.hp - attackerDamage);
  attacker.hasAttacked = true;
  attacker.moves = 0;
  attacker.movedThisTurn = true;

  let cityCaptured = false;
  if (city.hp <= 0) {
    if (!ranged) {
      const attackerCiv = getCiv(state, attacker.owner);
      if (attackerCiv) {
        captureCity(state, city, attacker.owner);
        cityCaptured = true;
        grantXp(attacker, 10);
        state.stats.battlesWon++;
        attacker.moves = 0;
        // Move the attacker into the city.
        attacker.q = city.q;
        attacker.r = city.r;
      } else {
        // Non-civilization attackers (e.g. barbarians) cannot capture cities.
        city.hp = 1;
      }
    } else {
      city.hp = 1;
    }
  } else {
    grantXp(attacker, 4);
  }
  if (attacker.hp <= 0) removeUnit(state, attacker);
  state.rngState = rng.state;
  return { ok: true, attackerDamage, defenderDamage: damage + wallDamage, cityCaptured };
}

export function combatPrediction(state: GameState, attacker: Unit, defender: Unit | City): {
  attackStrength: number;
  defenseStrength: number;
  estimatedDamage: number;
  estimatedRetaliation: number;
  estimatedCityDamage: number;
  estimatedWallDamage: number;
  isCity: boolean;
} {
  const isCity = 'pop' in defender;
  const ranged = isRangedUnit(attacker);
  let atk = effectiveStrength(state, attacker, true, false);
  let def = isCity ? cityDefenseStrength(state, defender as City) : effectiveStrength(state, defender as Unit, false, true);
  if (!isCity) {
    atk = applyAntiCavalryBonus(attacker, defender as Unit, atk);
  } else {
    const attackerDef = UNIT_BY_ID[attacker.type];
    const civ = getCiv(state, attacker.owner);
    const mods = civ ? civMods(state, civ) : {};
    for (const p of attacker.promotions) {
      const promo = PROMOTION_BY_ID[p];
      if (promo?.vsCity) atk += promo.vsCity;
    }
    atk += mods.vsCity ?? 0;
    if (attackerDef?.class === 'siege') atk += 5;
  }
  let damage = Math.round(damageFactor(atk, def));
  let cityDamage = isCity ? damage : 0;
  let wallDamage = 0;
  if (isCity && (defender as City).wallHp > 0) {
    const attackerDef = UNIT_BY_ID[attacker.type];
    wallDamage = Math.min((defender as City).wallHp, Math.round(damage * (attackerDef?.class === 'siege' ? 1.5 : 1)));
    cityDamage = Math.max(1, Math.round(damage * 0.25));
    damage = cityDamage + wallDamage;
  }
  const defenderDef = !isCity ? UNIT_BY_ID[(defender as Unit).type] : undefined;
  const civilianDefender = !!defenderDef && ['settler', 'builder', 'trader', 'missionary'].includes(defenderDef.class);
  const retaliation = ranged || civilianDefender ? 0 : Math.round(damageFactor(def, atk));
  return {
    attackStrength: Math.round(atk),
    defenseStrength: Math.round(def),
    estimatedDamage: damage,
    estimatedRetaliation: retaliation,
    estimatedCityDamage: cityDamage,
    estimatedWallDamage: wallDamage,
    isCity,
  };
}

export function bestAttackTarget(state: GameState, unit: Unit): Unit | City | null {
  const targets = attackTargets(state, unit);
  let best: Unit | City | null = null;
  let bestScore = -Infinity;
  for (const u of targets.units) {
    const pred = combatPrediction(state, unit, u);
    const score = pred.estimatedDamage - pred.estimatedRetaliation * 0.7 + (u.hp < pred.estimatedDamage ? 20 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = u;
    }
  }
  for (const c of targets.cities) {
    const pred = combatPrediction(state, unit, c);
    const score = pred.estimatedDamage - pred.estimatedRetaliation * 0.5 + (c.hp < pred.estimatedDamage ? 15 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

export function cityCanBeAttackedByMelee(state: GameState, unit: Unit, city: City): boolean {
  if (isRangedUnit(unit)) return false;
  const a = getTile(state, unit.q, unit.r);
  const b = getTile(state, city.q, city.r);
  return !!a && !!b && tileDistance(a, b) === 1;
}

export function adjacentEnemyUnits(state: GameState, unit: Unit): Unit[] {
  const out: Unit[] = [];
  const tile = getTile(state, unit.q, unit.r);
  if (!tile) return out;
  for (const n of tileNeighbors(state, tile)) {
    for (const u of unitsAt(state, n.q, n.r)) {
      if (u.owner !== unit.owner) out.push(u);
    }
  }
  return out;
}

export function isAtWarWithOwner(state: GameState, civ: Civ, owner: number): boolean {
  if (owner === -1) return true;
  return !!civ.diplomacy[owner]?.war;
}
