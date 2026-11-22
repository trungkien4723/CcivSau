import type { Civ, GameState } from './types';
import { TECHS, TECH_BY_ID } from './data/techs';
import { CIVICS, CIVIC_BY_ID } from './data/civics';
import { UNIT_BY_ID } from './data/units';
import { CIV_BY_ID } from './data/civs';
import { getCiv, getTile, hasTech, tileDistance } from './map';

function notify(state: GameState, civ: Civ, text: string, type: 'good' | 'science' | 'culture'): void {
  if (!civ.isHuman) return;
  state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: civ.id, text, type,
  });
}

/** Fires a named trigger for a civilization. Called by gameplay events. */
export function triggerBoost(state: GameState, civId: number, trigger: string): void {
  const civ = getCiv(state, civId);
  if (!civ) return;
  for (const tech of TECHS) {
    if (tech.boost?.trigger !== trigger || civ.boosts[tech.id] || hasTech(civ, tech.id)) continue;
    civ.boosts[tech.id] = true;
    const pct = 0.4 * (1 + ((CIV_BY_ID[civ.civ]?.mods?.eurekaPct ?? 0) + (civ.bonusMods.eurekaPct ?? 0)) / 100);
    const amount = tech.cost * pct;
    civ.techProgress[tech.id] = (civ.techProgress[tech.id] ?? 0) + amount;
    if (civ.researching === tech.id) {
      civ.researchProgress += amount;
    }
    notify(state, civ, `Eureka! ${tech.name}: ${tech.boost.text}.`, 'science');
  }
  for (const civic of CIVICS) {
    if (civic.inspiration?.trigger !== trigger || civ.inspirations[civic.id] || civ.civics.includes(civic.id)) continue;
    civ.inspirations[civic.id] = true;
    const pct = 0.4 * (1 + ((CIV_BY_ID[civ.civ]?.mods?.inspirationPct ?? 0) + (civ.bonusMods.inspirationPct ?? 0)) / 100);
    const amount = civic.cost * pct;
    civ.civicProgressMap[civic.id] = (civ.civicProgressMap[civic.id] ?? 0) + amount;
    if (civ.civic === civic.id) {
      civ.civicProgress += amount;
    }
    notify(state, civ, `Inspiration! ${civic.name}: ${civic.inspiration.text}.`, 'culture');
  }
}

/** Checks state-based boost conditions that don't have a single discrete event. */
export function scanBoosts(state: GameState): void {
  for (const civ of state.civs) {
    if (!civ.alive) continue;
    const cities = state.cities.filter((c) => c.owner === civ.id);
    const units = state.units.filter((u) => u.owner === civ.id);
    const coastal = cities.filter((c) => {
      const t = getTile(state, c.q, c.r);
      if (!t) return false;
      for (const d of [{ q: 1, r: 0 }, { q: 1, r: -1 }, { q: 0, r: -1 }, { q: -1, r: 0 }, { q: -1, r: 1 }, { q: 0, r: 1 }]) {
        const n = getTile(state, t.q + d.q, t.r + d.r);
        if (n && (n.terrain === 'coast' || n.terrain === 'ocean')) return true;
      }
      return false;
    }).length;
    if (coastal >= 1) triggerBoost(state, civ.id, 'coastalCity');
    if (coastal >= 2) triggerBoost(state, civ.id, 'coastalCities:2');
    if (cities.length >= 2) triggerBoost(state, civ.id, 'cities:2');
    if (cities.length >= 4) triggerBoost(state, civ.id, 'cities:4');
    if (cities.some((c) => c.pop >= 6)) triggerBoost(state, civ.id, 'cityPop:6');
    const military = units.filter((u) => {
      const def = UNIT_BY_ID[u.type];
      return def && def.class !== 'settler' && def.class !== 'builder' && def.class !== 'trader' && def.class !== 'missionary';
    }).length;
    if (military >= 8) triggerBoost(state, civ.id, 'militaryUnits:8');
    if (civ.tradeRoutes.length >= 3) triggerBoost(state, civ.id, 'tradeRoutes:3');
    if (civ.religion) triggerBoost(state, civ.id, 'religion');
    if (civ.spaceship.satellite) triggerBoost(state, civ.id, 'spaceship:satellite');
    if (civ.spaceship.moon) triggerBoost(state, civ.id, 'spaceship:moon');
    if (civ.spaceship.mars) triggerBoost(state, civ.id, 'spaceship:mars');
    for (const u of units) {
      triggerBoost(state, civ.id, `units:${u.type}`);
    }
    // Continents discovered
    const continents = new Set<number>();
    for (const key of Object.keys(civ.explored)) {
      const [q, r] = key.split(',').map(Number);
      const t = getTile(state, q, r);
      if (t) continents.add(t.continent);
    }
    if (continents.size >= 2) triggerBoost(state, civ.id, 'continents:2');
    // Improvements / districts counters stored in flags
    const imp = civ.flags['improvementsAny'] ?? 0;
    if (imp >= 3) triggerBoost(state, civ.id, 'improvements:any:3');
    if (imp >= 6) triggerBoost(state, civ.id, 'improvements:any:6');
    const districts = civ.flags['districtsAny'] ?? 0;
    if (districts >= 3) triggerBoost(state, civ.id, 'districts:any:3');
    if (civ.flags['religionFounded']) triggerBoost(state, civ.id, 'religion');
    if (civ.flags['declaredWar']) triggerBoost(state, civ.id, 'declareWar');
    if (civ.flags['clearedBarbCamp']) triggerBoost(state, civ.id, 'barbCamp');
    for (const gp of civ.greatPeopleRecruited) {
      const cls = gp.split(':')[0];
      if (cls) triggerBoost(state, civ.id, `greatPerson:${cls}`);
    }
  }
}

export function boostPercent(techId: string, civ: Civ): boolean {
  return !!civ.boosts[techId];
}

export function civicBoostPercent(civicId: string, civ: Civ): boolean {
  return !!civ.inspirations[civicId];
}

export { TECH_BY_ID, CIVIC_BY_ID };
