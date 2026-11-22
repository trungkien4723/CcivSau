import type { Civ, GameState, Unit } from './types';
import { civYields } from './yields';
import { UNIT_BY_ID } from './data/units';
import { processCityProduction, processCityYieldExtras } from './cities';
import { processResearch } from './research';
import { processReligion } from './religion';
import { processTradeRoutes } from './trade';
import { processDiplomacy, meetVisibleCivs } from './diplomacy';
import { advanceUnitDestination } from './units';
import { resetUnitTurn } from './units';
import { checkVictory, scoreCiv } from './victory';
import { aiTurn, barbarianTurn, spawnBarbarians } from './ai';
import { computeVisibility } from './map';
import { scanBoosts } from './boosts';
import { assignPolicies } from './politics';
import { RNG } from './rng';

function disbandUnit(state: GameState, civ: Civ): boolean {
  const owned = state.units.filter((u) => u.owner === civ.id);
  if (owned.length === 0) return false;
  // Disband the unit with the highest maintenance first.
  owned.sort((a, b) => (UNIT_BY_ID[b.type]?.maintenance ?? 0) - (UNIT_BY_ID[a.type]?.maintenance ?? 0));
  const unit = owned[0];
  state.units = state.units.filter((u) => u.id !== unit.id);
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: 'Treasury empty: a unit has disbanded.', type: 'bad',
    });
  }
  return true;
}

export function processCivEconomy(state: GameState, civ: Civ): void {
  if (!civ.alive) return;
  const y = civYields(state, civ);
  civ.gold += y.goldIncome;
  if (civ.gold < 0) {
    let guard = 0;
    while (civ.gold < 0 && guard++ < 10) {
      if (!disbandUnit(state, civ)) break;
      civ.gold += 4;
    }
    civ.gold = Math.max(0, civ.gold);
  }
  civ.faith += y.faithIncome;
  if (!civ.isCityState) {
    civ.cultureLifetime += y.culture;
    civ.tourism += y.tourism;
    for (const other of state.civs) {
      if (other.id === civ.id || other.isCityState || !other.alive) continue;
      civ.tourismPressure[other.id] = (civ.tourismPressure[other.id] ?? 0) + y.tourism * 0.5;
    }
    processResearch(state, civ, y.science, y.culture);
    if (civ.government && civ.policies.length === 0) assignPolicies(state, civ);
  } else {
    civ.gold += 2;
    civ.faith += 1;
  }
  for (const city of state.cities) {
    if (city.owner !== civ.id) continue;
    processCityProduction(state, city);
    processCityYieldExtras(state, city);
  }
  civ.score = scoreCiv(state, civ);
  scanBoosts(state);
}

function resetBarbarianUnit(state: GameState, unit: Unit): void {
  // Reuse the normal reset logic; barbarians simply have no civ modifiers.
  resetUnitTurn(state, unit);
}

export function endTurn(state: GameState): void {
  if (state.winner) return;
  // Economy for every living civilization.
  for (const civ of state.civs) {
    if (civ.alive) processCivEconomy(state, civ);
  }
  // AI actions.
  for (const civ of state.civs) {
    if (!civ.isHuman && civ.alive) aiTurn(state, civ);
  }
  // Barbarians act after the major powers.
  barbarianTurn(state);
  processDiplomacy(state);
  processReligion(state);
  processTradeRoutes(state);
  checkVictory(state);
  if (state.winner) return;

  state.turn += 1;
  // Refresh units for the new turn.
  for (const unit of state.units) {
    if (unit.owner >= 0) resetUnitTurn(state, unit);
    else resetBarbarianUnit(state, unit);
  }
  // Continue multi-turn journeys for everyone who still has a destination.
  for (const unit of state.units) {
    if (unit.owner >= 0 && unit.destination) advanceUnitDestination(state, unit);
  }
  spawnBarbarians(state);
  for (const civ of state.civs) {
    if (civ.alive) computeVisibility(state, civ.id);
  }
  // First contact: any civilization now visible is formally met.
  for (const civ of state.civs) {
    if (civ.alive && civ.isHuman) meetVisibleCivs(state, civ);
  }
  state.notifications = state.notifications.filter((n) => state.turn - n.turn <= 30);
  for (const civ of state.civs) civ.score = scoreCiv(state, civ);
  checkVictory(state);
}

/** Advances the RNG without changing game state; useful for UI animations. */
export function cosmeticRandom(state: GameState): number {
  const rng = new RNG(state.rngState);
  const v = rng.next();
  state.rngState = rng.state;
  return v;
}

export function turnSummary(state: GameState, civ: Civ): {
  gold: number;
  faith: number;
  science: number;
  culture: number;
  tourism: number;
  maintenance: number;
} {
  const y = civYields(state, civ);
  return {
    gold: y.goldIncome,
    faith: y.faithIncome,
    science: y.science,
    culture: y.culture,
    tourism: y.tourism,
    maintenance: y.maintenance + y.unitMaintenance,
  };
}
