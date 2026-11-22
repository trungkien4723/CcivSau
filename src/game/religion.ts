import type { City, Civ, GameState, Religion } from './types';
import { BELIEFS, BELIEF_BY_ID, RELIGION_COLORS, RELIGION_NAMES, PANTHEONS, FOUNDER_BELIEFS, FOLLOWER_BELIEFS, WORSHIP_BELIEFS } from './data/religions';
import { civMods } from './mods';
import { getCiv, getTile, tileDistance } from './map';
import { triggerBoost } from './boosts';

export const PANTHEON_COST = 25;
export const RELIGION_FAITH_COST = 200;
export const MISSIONARY_FAITH_COST = 100;

export function religionById(state: GameState, id: number | null | undefined): Religion | undefined {
  if (id === null || id === undefined) return undefined;
  return state.religions.find((r) => r.id === id);
}

export function religionName(state: GameState, id: number | null | undefined): string {
  return religionById(state, id)?.name ?? 'No religion';
}

export function availableReligionNames(state: GameState): string[] {
  const used = new Set(state.religions.map((r) => r.name));
  return RELIGION_NAMES.filter((n) => !used.has(n));
}

export function availableBeliefs(state: GameState, kind: 'founder' | 'follower' | 'worship'): string[] {
  const used = new Set<string>();
  for (const r of state.religions) for (const b of r.beliefs) used.add(b);
  const list = kind === 'founder' ? FOUNDER_BELIEFS : kind === 'follower' ? FOLLOWER_BELIEFS : WORSHIP_BELIEFS;
  return list.filter((b) => !used.has(b.id)).map((b) => b.id);
}

export function availablePantheons(state: GameState): string[] {
  const used = new Set(state.civs.map((c) => c.pantheon).filter(Boolean) as string[]);
  return PANTHEONS.filter((p) => !used.has(p.id)).map((p) => p.id);
}

export function canFoundPantheon(state: GameState, civ: Civ): boolean {
  return !civ.pantheon && !civ.religion && civ.faith >= PANTHEON_COST && civ.alive;
}

export function foundPantheon(state: GameState, civ: Civ, beliefId: string): { ok: boolean; reason?: string } {
  if (civ.pantheon) return { ok: false, reason: 'You already have a pantheon.' };
  if (civ.religion) return { ok: false, reason: 'You have already founded a religion.' };
  if (civ.faith < PANTHEON_COST) return { ok: false, reason: `Requires ${PANTHEON_COST} Faith.` };
  const belief = BELIEF_BY_ID[beliefId];
  if (!belief || belief.kind !== 'pantheon') return { ok: false, reason: 'Invalid pantheon belief.' };
  civ.faith -= PANTHEON_COST;
  civ.pantheon = beliefId;
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `Pantheon founded: ${belief.name}. ${belief.desc}`, type: 'faith',
    });
  }
  return { ok: true };
}

export function canFoundReligion(state: GameState, civ: Civ, free = false): { ok: boolean; reason?: string } {
  if (civ.religion) return { ok: false, reason: 'You have already founded a religion.' };
  if (state.religions.length >= RELIGION_NAMES.length) return { ok: false, reason: 'No religions remain to be founded.' };
  if (!free && civ.faith < RELIGION_FAITH_COST) return { ok: false, reason: `Requires ${RELIGION_FAITH_COST} Faith.` };
  const holy = state.cities.find((c) => c.owner === civ.id && c.buildings.includes('temple')) ??
    state.cities.find((c) => c.owner === civ.id);
  if (!holy) return { ok: false, reason: 'You need a city to host your religion.' };
  return { ok: true };
}

export function foundReligion(
  state: GameState,
  civ: Civ,
  opts: { name?: string; beliefs?: string[]; holyCityId?: number; free?: boolean } = {},
): { ok: boolean; reason?: string; religion?: Religion } {
  const check = canFoundReligion(state, civ, opts.free);
  if (!check.ok) return check;
  const names = availableReligionNames(state);
  const name = opts.name && names.includes(opts.name) ? opts.name : names[0];
  if (!name) return { ok: false, reason: 'No religion names remain.' };
  const holyCity = opts.holyCityId !== undefined
    ? state.cities.find((c) => c.id === opts.holyCityId && c.owner === civ.id)
    : state.cities.find((c) => c.owner === civ.id && c.buildings.includes('temple')) ??
      state.cities.find((c) => c.owner === civ.id);
  if (!holyCity) return { ok: false, reason: 'You need a holy city.' };
  const chosen: string[] = [];
  const wanted = opts.beliefs ?? [];
  for (const b of wanted) {
    const def = BELIEF_BY_ID[b];
    if (!def || def.kind === 'pantheon') continue;
    if (chosen.includes(b)) continue;
    chosen.push(b);
  }
  const pick = (kind: 'founder' | 'follower' | 'worship') => {
    if (chosen.some((id) => BELIEF_BY_ID[id]?.kind === kind)) return;
    const avail = availableBeliefs(state, kind);
    if (avail.length > 0) chosen.push(avail[0]);
  };
  pick('founder');
  pick('follower');
  pick('worship');
  civ.faith -= opts.free ? 0 : RELIGION_FAITH_COST;
  const religion: Religion = {
    id: state.nextReligionId++,
    name,
    founder: civ.id,
    holyCity: holyCity.id,
    beliefs: chosen,
    color: RELIGION_COLORS[state.religions.length % RELIGION_COLORS.length],
  };
  state.religions.push(religion);
  civ.religion = religion.id;
  civ.flags['religionFounded'] = 1;
  holyCity.religion = religion.id;
  holyCity.pressure[String(religion.id)] = 200;
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `${name} has been founded in ${holyCity.name}!`, type: 'religion', q: holyCity.q, r: holyCity.r,
    });
  }
  triggerBoost(state, civ.id, 'religion');
  return { ok: true, religion };
}

/** Adds religious pressure to a city and updates its majority religion. */
export function spreadReligion(state: GameState, religionId: number, city: City, amount: number): void {
  const rel = religionById(state, religionId);
  if (!rel || !city) return;
  const key = String(religionId);
  city.pressure[key] = (city.pressure[key] ?? 0) + amount;
  // Conversion: a religion becomes dominant when it has at least 50 pressure
  // and leads every other religion by 20%.
  let bestId = city.religion;
  let bestPressure = bestId !== null ? city.pressure[String(bestId)] ?? 0 : 0;
  for (const [id, p] of Object.entries(city.pressure)) {
    if (p > bestPressure) {
      bestPressure = p;
      bestId = Number(id);
    }
  }
  if (bestId === null || bestId === undefined) return;
  if (bestPressure < 50) return;
  const second = Object.entries(city.pressure)
    .filter(([id]) => Number(id) !== bestId)
    .reduce((m, [, p]) => Math.max(m, p), 0);
  if (bestPressure < second * 1.2) return;
  if (city.religion !== bestId) {
    city.religion = bestId;
    const owner = getCiv(state, city.owner);
    if (owner?.isHuman && bestId !== owner.religion) {
      const relName = religionById(state, bestId)?.name ?? 'a foreign faith';
      state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: city.owner,
        text: `${city.name} has converted to ${relName}.`, type: 'religion', q: city.q, r: city.r,
      });
    }
  }
}

export function cityPressureSummary(state: GameState, city: City): { religion: Religion | undefined; pressure: number }[] {
  return Object.entries(city.pressure)
    .map(([id, p]) => ({ religion: religionById(state, Number(id)), pressure: p }))
    .filter((x) => !!x.religion)
    .sort((a, b) => b.pressure - a.pressure);
}

/** Per-turn religious pressure from holy cities and majority cities. */
export function processReligion(state: GameState): void {
  for (const civ of state.civs) {
    if (!civ.alive || civ.isCityState) continue;
    if (!civ.religion) continue;
    const rel = religionById(state, civ.religion);
    if (!rel) continue;
    const holy = state.cities.find((c) => c.id === rel.holyCity);
    if (holy && holy.owner === civ.id) {
      // The holy city radiates pressure to nearby cities.
      for (const city of state.cities) {
        if (city.id === holy.id) continue;
        const a = getTile(state, holy.q, holy.r);
        const b = getTile(state, city.q, city.r);
        if (!a || !b) continue;
        const dist = tileDistance(a, b);
        if (dist > 8) continue;
        spreadReligion(state, rel.id, city, Math.max(1, 5 - Math.floor(dist / 2)));
      }
    }
    // Each majority city slowly applies pressure to adjacent cities.
    for (const city of state.cities) {
      if (city.religion !== rel.id) continue;
      for (const other of state.cities) {
        if (other.id === city.id) continue;
        const a = getTile(state, city.q, city.r);
        const b = getTile(state, other.q, other.r);
        if (!a || !b || tileDistance(a, b) > 4) continue;
        spreadReligion(state, rel.id, other, 1);
      }
    }
  }
  // Passive decay of minority pressure keeps maps from freezing.
  for (const city of state.cities) {
    for (const key of Object.keys(city.pressure)) {
      if (city.religion !== null && Number(key) === city.religion) continue;
      city.pressure[key] = Math.max(0, (city.pressure[key] ?? 0) * 0.995);
    }
  }
}

export function religiousTourism(state: GameState, civ: Civ): number {
  let tourism = 0;
  for (const city of state.cities) {
    if (city.owner !== civ.id) continue;
    if (civ.religion !== null && city.religion === civ.religion) tourism += 1;
  }
  return tourism;
}

export function beliefDef(id: string) {
  return BELIEF_BY_ID[id];
}

export { BELIEFS, PANTHEONS, FOUNDER_BELIEFS, FOLLOWER_BELIEFS, WORSHIP_BELIEFS };
