import type { Civ, GameState, GreatPersonClass, GreatPersonDef, Yields } from './types';
import { emptyYields, GREAT_PERSON_CLASSES } from './types';
import { GREAT_PEOPLE, GREAT_PERSON_BY_ID } from './data/greatPeople';
import { addMods } from './mods';
import { addYields } from './types';
import { getCiv, getTile } from './map';
import { capitalOf } from './mods';
import { spawnUnit } from './spawn';
import { addBuildingToCity } from './cities';
import { techCost, civicCost } from './research';
import { foundReligion, canFoundReligion } from './religion';
import { triggerBoost } from './boosts';

export function greatPersonCost(state: GameState, civ: Civ, def: GreatPersonDef): number {
  const era = ['ancient', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'atomic', 'information', 'future'].indexOf(civ.era);
  return Math.round(def.cost * (1 + Math.max(0, era - 1) * 0.15) * state.gameSpeed);
}

export function greatPersonPoints(state: GameState, civ: Civ, cls: GreatPersonClass): number {
  return civ.greatPeoplePoints[cls] ?? 0;
}

export function isGreatPersonTaken(state: GameState, def: GreatPersonDef): boolean {
  return state.civs.some((c) => c.greatPeopleRecruited.includes(`${def.class}:${def.id}`));
}

export function availableGreatPeople(state: GameState, civ: Civ): GreatPersonDef[] {
  const era = ['ancient', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'atomic', 'information', 'future'].indexOf(civ.era);
  return GREAT_PEOPLE.filter((g) => {
    if (isGreatPersonTaken(state, g)) return false;
    const gEra = ['ancient', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'atomic', 'information', 'future'].indexOf(g.era);
    return gEra <= era + 1;
  });
}

export function nextGreatPerson(state: GameState, civ: Civ, cls: GreatPersonClass): GreatPersonDef | undefined {
  return availableGreatPeople(state, civ)
    .filter((g) => g.class === cls)
    .sort((a, b) => a.cost - b.cost)[0];
}

export function canRecruit(state: GameState, civ: Civ, def: GreatPersonDef): { ok: boolean; reason?: string; cost: number; points: number } {
  const cost = greatPersonCost(state, civ, def);
  const points = greatPersonPoints(state, civ, def.class);
  if (isGreatPersonTaken(state, def)) return { ok: false, reason: 'Already recruited.', cost, points };
  if (points < cost) return { ok: false, reason: `Requires ${Math.ceil(cost - points)} more ${def.class} points.`, cost, points };
  return { ok: true, cost, points };
}

function applyInstantYields(state: GameState, civ: Civ, y: Partial<Yields> | undefined): void {
  if (!y) return;
  const capital = capitalOf(state, civ.id);
  if (y.science) civ.scienceOverflow += y.science;
  if (y.culture) civ.cultureOverflow += y.culture;
  if (y.gold) civ.gold += y.gold;
  if (y.faith) civ.faith += y.faith;
  if (y.food && capital) capital.food += y.food;
  if (y.production && capital) {
    if (capital.production.length > 0) capital.production[0].progress += y.production;
    else civ.gold += Math.round(y.production * 0.5);
  }
}

export function recruitGreatPerson(state: GameState, civ: Civ, personId: string): { ok: boolean; reason?: string } {
  const def = GREAT_PERSON_BY_ID[personId];
  if (!def) return { ok: false, reason: 'Unknown Great Person.' };
  const check = canRecruit(state, civ, def);
  if (!check.ok) return { ok: false, reason: check.reason };
  civ.greatPeoplePoints[def.class] -= check.cost;
  civ.greatPeopleRecruited.push(`${def.class}:${def.id}`);
  const capital = capitalOf(state, civ.id);
  applyInstantYields(state, civ, def.instantYields);
  if (def.mods) addMods(civ.bonusMods, def.mods);
  if (def.tourism) civ.bonusTourism += def.tourism;
  if (def.greatWork) civ.greatWorks += 1;
  if (def.freeTech) {
    if (civ.researching) {
      civ.researchProgress = Math.max(civ.researchProgress, techCost(state, civ.researching));
    } else {
      const avail = civ.techs;
      void avail;
      civ.scienceOverflow += 100;
    }
  }
  if (def.freeCivic) {
    if (civ.civic) civ.civicProgress = Math.max(civ.civicProgress, civicCost(state, civ.civic));
    else civ.cultureOverflow += 100;
  }
  if (def.freeUnit && capital) spawnUnit(state, civ.id, def.freeUnit, capital.q, capital.r);
  if (def.freeBuilding && capital) addBuildingToCity(state, capital, def.freeBuilding);
  if (def.goldenAgePoints) civ.eraScore += def.goldenAgePoints;
  if (def.class === 'prophet') {
    const checkRel = canFoundReligion(state, civ, true);
    if (checkRel.ok) {
      foundReligion(state, civ, { free: true });
    }
  }
  triggerBoost(state, civ.id, `greatPerson:${def.class}`);
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `${def.name} joins your civilization! ${def.effect}`, type: 'good',
    });
  }
  return { ok: true };
}

export function greatPersonProgress(state: GameState, civ: Civ, cls: GreatPersonClass): {
  def: GreatPersonDef | undefined;
  cost: number;
  points: number;
  pct: number;
} {
  const def = nextGreatPerson(state, civ, cls);
  if (!def) return { def: undefined, cost: 0, points: greatPersonPoints(state, civ, cls), pct: 100 };
  const cost = greatPersonCost(state, civ, def);
  const points = greatPersonPoints(state, civ, cls);
  return { def, cost, points, pct: Math.max(0, Math.min(100, (points / cost) * 100)) };
}

export function allGreatPersonProgress(state: GameState, civ: Civ): Record<GreatPersonClass, ReturnType<typeof greatPersonProgress>> {
  const out = {} as Record<GreatPersonClass, ReturnType<typeof greatPersonProgress>>;
  for (const cls of GREAT_PERSON_CLASSES) out[cls] = greatPersonProgress(state, civ, cls);
  return out;
}

export function greatPersonSummary(state: GameState, civ: Civ): string {
  const lines: string[] = [];
  for (const cls of GREAT_PERSON_CLASSES) {
    const p = greatPersonProgress(state, civ, cls);
    if (p.def) lines.push(`${cls}: ${p.def.name} (${Math.floor(p.points)}/${p.cost})`);
  }
  return lines.join('\n');
}

export function greatPersonYields(_state: GameState, def: GreatPersonDef): Yields {
  return { ...emptyYields(), ...(def.yields ?? {}) };
}

export { GREAT_PEOPLE, GREAT_PERSON_BY_ID };
