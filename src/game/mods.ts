import type { City, Civ, GameState, Mods } from './types';
import { CIV_BY_ID } from './data/civs';
import { GOVERNMENT_BY_ID, POLICY_BY_ID } from './data/governments';
import { BELIEF_BY_ID } from './data/religions';
import { WONDER_BY_ID } from './data/wonders';
import { CITY_STATE_BY_ID } from './data/cityStates';
import { getCiv, getTile } from './map';

const MOD_KEYS: (keyof Mods)[] = [
  'cityFood', 'cityProduction', 'cityGold', 'cityScience', 'cityCulture', 'cityFaith',
  'foodPct', 'productionPct', 'goldPct', 'sciencePct', 'culturePct', 'faithPct',
  'empireGold', 'empireScience', 'empireCulture', 'empireFaith',
  'housing', 'amenities', 'combat', 'rangedCombat', 'cityDefense',
  'unitProductionPct', 'settlerProductionPct', 'builderProductionPct',
  'districtProductionPct', 'wonderProductionPct', 'buildingProductionPct',
  'tradeRoutes', 'tradeGold', 'tradeScience', 'tradeCulture', 'tradeFaith',
  'greatPeoplePct', 'tourismPct', 'movement', 'sight', 'builderCharges',
  'borderGrowthPct', 'growthPct', 'maintenance', 'unitCostPct',
  'eurekaPct', 'inspirationPct', 'eraScore', 'warWeariness',
  'goldPurchaseDiscount', 'faithPurchaseDiscount', 'vsCity', 'vsBarbarians', 'heal',
  'extraWildcard', 'extraMilitary', 'extraEconomic', 'extraDiplomatic',
  'firstStrikeDamage', 'greatGeneralPct', 'greatScientistPct', 'greatProphetPct',
];

export function addMods(target: Mods, add: Mods | undefined): Mods {
  if (!add) return target;
  for (const k of MOD_KEYS) {
    const v = add[k];
    if (typeof v === 'number' && v !== 0) {
      target[k] = (target[k] ?? 0) + v;
    }
  }
  return target;
}

export function modTotal(mods: Mods, key: keyof Mods): number {
  return mods[key] ?? 0;
}

export function civMods(state: GameState, civ: Civ): Mods {
  const mods: Mods = {};
  const def = CIV_BY_ID[civ.civ];
  addMods(mods, def?.mods);
  addMods(mods, civ.bonusMods);

  if (civ.government) {
    const g = GOVERNMENT_BY_ID[civ.government];
    addMods(mods, g?.mods);
  }
  for (const p of civ.policies) {
    const pol = POLICY_BY_ID[p];
    addMods(mods, pol?.mods);
  }
  if (civ.pantheon) {
    addMods(mods, BELIEF_BY_ID[civ.pantheon]?.mods);
  }
  if (civ.religion) {
    const rel = state.religions.find((r) => r.id === civ.religion);
    if (rel) for (const b of rel.beliefs) addMods(mods, BELIEF_BY_ID[b]?.mods);
  }

  // Wonders owned by this civilization.
  for (const tile of state.tiles) {
    if (!tile.wonder || tile.owner !== civ.id) continue;
    const w = WONDER_BY_ID[tile.wonder];
    if (w) addMods(mods, w.mods);
  }

  // City-state envoy bonuses.
  for (const cs of state.civs) {
    if (!cs.isCityState || !cs.alive) continue;
    const sent = civ.envoysSent[cs.id] ?? 0;
    if (sent <= 0) continue;
    if (cs.diplomacy[civ.id]?.war) continue;
    const defCs = CITY_STATE_BY_ID[cs.civ];
    if (!defCs) continue;
    addMods(mods, defCs.mods1);
    if (sent >= 3) addMods(mods, defCs.mods3);
    const suzerain = getSuzerain(state, cs.id);
    if (suzerain === civ.id && sent >= 6) addMods(mods, defCs.mods6);
  }

  if (civ.age === 'golden') {
    mods.amenities = (mods.amenities ?? 0) + 1;
    mods.growthPct = (mods.growthPct ?? 0) + 5;
    mods.productionPct = (mods.productionPct ?? 0) + 5;
  } else if (civ.age === 'dark') {
    mods.amenities = (mods.amenities ?? 0) - 1;
    mods.sciencePct = (mods.sciencePct ?? 0) - 5;
    mods.culturePct = (mods.culturePct ?? 0) - 5;
  }

  return mods;
}

export function getSuzerain(state: GameState, cityStateId: number): number | null {
  let best: number | null = null;
  let bestCount = 0;
  for (const civ of state.civs) {
    if (civ.isCityState) continue;
    const count = civ.envoysSent[cityStateId] ?? 0;
    if (count > bestCount) {
      best = civ.id;
      bestCount = count;
    }
  }
  if (bestCount < 3) return null;
  // Require strict lead.
  const tied = state.civs.filter((c) => !c.isCityState && c.id !== best && (c.envoysSent[cityStateId] ?? 0) === bestCount);
  return tied.length > 0 ? null : best;
}

export function cityStateBonus(state: GameState, civ: Civ, cs: Civ): Mods {
  const def = CITY_STATE_BY_ID[cs.civ];
  const mods: Mods = {};
  if (!def) return mods;
  const sent = civ.envoysSent[cs.id] ?? 0;
  if (sent >= 1) addMods(mods, def.mods1);
  if (sent >= 3) addMods(mods, def.mods3);
  if (sent >= 6 && getSuzerain(state, cs.id) === civ.id) addMods(mods, def.mods6);
  return mods;
}

export function capitalOf(state: GameState, civId: number): City | undefined {
  return state.cities.find((c) => c.owner === civId && c.isCapital) ??
    state.cities.find((c) => c.owner === civId);
}

export function ownerOfWonder(state: GameState, wonderId: string): number | null {
  const tile = state.tiles.find((t) => t.wonder === wonderId);
  return tile ? tile.owner ?? null : null;
}

export function tileOwnerCiv(state: GameState, tile: { owner?: number }): Civ | undefined {
  return tile.owner !== undefined ? getCiv(state, tile.owner) : undefined;
}

export function isNaturalWonderAdjacent(state: GameState, tile: { q: number; r: number }): boolean {
  const dirs = [{ q: 1, r: 0 }, { q: 1, r: -1 }, { q: 0, r: -1 }, { q: -1, r: 0 }, { q: -1, r: 1 }, { q: 0, r: 1 }];
  for (const d of dirs) {
    const t = getTile(state, tile.q + d.q, tile.r + d.r);
    if (t?.naturalWonder) return true;
  }
  return false;
}

export function adjacentTiles(state: GameState, tile: { q: number; r: number }) {
  const dirs = [{ q: 1, r: 0 }, { q: 1, r: -1 }, { q: 0, r: -1 }, { q: -1, r: 0 }, { q: -1, r: 1 }, { q: 0, r: 1 }];
  const out = [];
  for (const d of dirs) {
    const t = getTile(state, tile.q + d.q, tile.r + d.r);
    if (t) out.push(t);
  }
  return out;
}
