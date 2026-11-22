import type { Civ, Era, GameState } from './types';
import { ERAS, eraIndex } from './types';
import { TECHS, TECH_BY_ID } from './data/techs';
import { CIVICS, CIVIC_BY_ID } from './data/civics';
import { scanBoosts, triggerBoost } from './boosts';
import { getCiv, hasCivic, hasTech } from './map';

export function techCost(state: GameState, techId: string): number {
  const t = TECH_BY_ID[techId];
  return t ? Math.round(t.cost * state.gameSpeed) : 0;
}

export function civicCost(state: GameState, civicId: string): number {
  const c = CIVIC_BY_ID[civicId];
  return c ? Math.round(c.cost * state.gameSpeed) : 0;
}

export function availableTechs(civ: Civ): string[] {
  return TECHS.filter((t) => !hasTech(civ, t.id) && t.prereqs.every((p) => hasTech(civ, p))).map((t) => t.id);
}

export function availableCivics(civ: Civ): string[] {
  return CIVICS.filter((c) => !hasCivic(civ, c.id) && c.prereqs.every((p) => hasCivic(civ, p))).map((c) => c.id);
}

export function startResearch(state: GameState, civ: Civ, techId: string): boolean {
  const t = TECH_BY_ID[techId];
  if (!t || hasTech(civ, techId)) return false;
  if (!t.prereqs.every((p) => hasTech(civ, p))) return false;
  if (civ.researching && civ.researching !== techId) {
    civ.techProgress[civ.researching] = civ.researchProgress;
  }
  civ.researching = techId;
  civ.researchProgress = civ.techProgress[techId] ?? 0;
  return true;
}

export function startCivic(state: GameState, civ: Civ, civicId: string): boolean {
  const c = CIVIC_BY_ID[civicId];
  if (!c || hasCivic(civ, civicId)) return false;
  if (!c.prereqs.every((p) => hasCivic(civ, p))) return false;
  if (civ.civic && civ.civic !== civicId) {
    civ.civicProgressMap[civ.civic] = civ.civicProgress;
  }
  civ.civic = civicId;
  civ.civicProgress = civ.civicProgressMap[civicId] ?? 0;
  return true;
}

function autoResearch(state: GameState, civ: Civ): void {
  if (civ.isHuman) return;
  const avail = availableTechs(civ);
  if (avail.length === 0) {
    civ.researching = null;
    return;
  }
  avail.sort((a, b) => techCost(state, a) - techCost(state, b));
  startResearch(state, civ, avail[0]);
}

function autoCivic(state: GameState, civ: Civ): void {
  if (civ.isHuman) return;
  const avail = availableCivics(civ);
  if (avail.length === 0) {
    civ.civic = null;
    return;
  }
  avail.sort((a, b) => civicCost(state, a) - civicCost(state, b));
  startCivic(state, civ, avail[0]);
}

export function addEraScore(state: GameState, civ: Civ, amount: number, reason?: string): void {
  if (!civ.alive) return;
  civ.eraScore += amount;
  if (civ.isHuman && amount >= 3 && reason) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `+${amount} Era Score: ${reason}`, type: 'era',
    });
  }
}

function updateEra(state: GameState, civ: Civ): void {
  let max: Era = 'ancient';
  for (const id of civ.techs) {
    const t = TECH_BY_ID[id];
    if (t && eraIndex(t.era) > eraIndex(max)) max = t.era;
  }
  for (const id of civ.civics) {
    const c = CIVIC_BY_ID[id];
    if (c && eraIndex(c.era) > eraIndex(max)) max = c.era;
  }
  if (eraIndex(max) > eraIndex(civ.era)) {
    const previous = civ.era;
    civ.era = max;
    const threshold = 8 + eraIndex(max) * 4;
    let age: 'golden' | 'normal' | 'dark' = 'normal';
    if (civ.eraScore >= threshold) age = 'golden';
    else if (civ.eraScore <= Math.floor(threshold / 2)) age = 'dark';
    civ.age = age;
    civ.ageTurns = 0;
    civ.eraScore = 0;
    if (civ.isHuman) {
      state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: age === 'golden'
          ? `A Golden Age dawns! ${civ.leader}'s empire enters the ${max} era.`
          : age === 'dark'
            ? `A Dark Age falls. The ${max} era brings hardship, but resolve remains.`
            : `Your civilization enters the ${max} era.`,
        type: 'era',
      });
    }
    // World era is the highest era reached by any living major civilization.
    let world: Era = 'ancient';
    for (const c of state.civs) {
      if (c.isCityState || !c.alive) continue;
      if (eraIndex(c.era) > eraIndex(world)) world = c.era;
    }
    state.worldEra = world;
    void previous;
  }
}

export function completeTech(state: GameState, civ: Civ, techId: string, overflow: number): void {
  const t = TECH_BY_ID[techId];
  if (!t || hasTech(civ, techId)) return;
  civ.techs.push(techId);
  civ.techProgress[techId] = 0;
  civ.researchProgress = 0;
  civ.scienceOverflow += Math.max(0, overflow);
  state.stats.techsResearched++;
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `Research complete: ${t.name}.`, type: 'science',
    });
  }
  addEraScore(state, civ, 1);
  updateEra(state, civ);
  autoResearch(state, civ);
  scanBoosts(state);
}

export function completeCivic(state: GameState, civ: Civ, civicId: string, overflow: number): void {
  const c = CIVIC_BY_ID[civicId];
  if (!c || hasCivic(civ, civicId)) return;
  civ.civics.push(civicId);
  civ.civicProgressMap[civicId] = 0;
  civ.civicProgress = 0;
  civ.cultureOverflow += Math.max(0, overflow);
  civ.envoys += 1;
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `Civic unlocked: ${c.name}. +1 Envoy available.`, type: 'culture',
    });
  }
  addEraScore(state, civ, 1);
  updateEra(state, civ);
  autoCivic(state, civ);
  scanBoosts(state);
}

export function processResearch(state: GameState, civ: Civ, science: number, culture: number): void {
  civ.scienceOverflow += science;
  if (!civ.researching && !civ.isHuman) autoResearch(state, civ);
  if (civ.researching) {
    const cost = techCost(state, civ.researching);
    civ.researchProgress += civ.scienceOverflow;
    civ.scienceOverflow = 0;
    civ.techProgress[civ.researching] = civ.researchProgress;
    if (civ.researchProgress >= cost) {
      const overflow = civ.researchProgress - cost;
      const id = civ.researching;
      civ.researching = null;
      completeTech(state, civ, id, overflow);
    }
  }

  civ.cultureOverflow += culture;
  if (!civ.civic && !civ.isHuman) autoCivic(state, civ);
  if (civ.civic) {
    const cost = civicCost(state, civ.civic);
    civ.civicProgress += civ.cultureOverflow;
    civ.cultureOverflow = 0;
    civ.civicProgressMap[civ.civic] = civ.civicProgress;
    if (civ.civicProgress >= cost) {
      const overflow = civ.civicProgress - cost;
      const id = civ.civic;
      civ.civic = null;
      completeCivic(state, civ, id, overflow);
    }
  }
}

export function researchPercent(civ: Civ, techId: string): number {
  const cost = TECH_BY_ID[techId]?.cost ?? 1;
  const p = civ.techProgress[techId] ?? 0;
  return Math.max(0, Math.min(100, (p / cost) * 100));
}

export function civicPercent(civ: Civ, civicId: string): number {
  const cost = CIVIC_BY_ID[civicId]?.cost ?? 1;
  const p = civ.civicProgressMap[civicId] ?? 0;
  return Math.max(0, Math.min(100, (p / cost) * 100));
}

export function eraName(era: Era): string {
  return era.charAt(0).toUpperCase() + era.slice(1);
}

export { ERAS, triggerBoost };
