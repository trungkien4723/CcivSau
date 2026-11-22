import type { Civ, GameState, GovernmentDef, PolicyDef, PolicySlot } from './types';
import { GOVERNMENTS, GOVERNMENT_BY_ID, POLICIES, POLICY_BY_ID } from './data/governments';
import { civMods } from './mods';
import { hasCivic } from './map';

export function availableGovernments(civ: Civ): GovernmentDef[] {
  return GOVERNMENTS.filter((g) => hasCivic(civ, g.civic));
}

export function currentGovernment(civ: Civ): GovernmentDef | undefined {
  return civ.government ? GOVERNMENT_BY_ID[civ.government] : undefined;
}

export function bestGovernment(civ: Civ): GovernmentDef | undefined {
  const avail = availableGovernments(civ);
  if (avail.length === 0) return undefined;
  const eraOrder = ['ancient', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'atomic', 'information', 'future'];
  return avail.sort((a, b) => {
    const ea = eraOrder.indexOf(a.era);
    const eb = eraOrder.indexOf(b.era);
    if (ea !== eb) return eb - ea;
    return b.slots.length - a.slots.length;
  })[0];
}

export function policySlots(state: GameState, civ: Civ): PolicySlot[] {
  const gov = currentGovernment(civ);
  const slots: PolicySlot[] = gov ? [...gov.slots] : [];
  const mods = civMods(state, civ);
  for (let i = 0; i < (mods.extraMilitary ?? 0); i++) slots.push('military');
  for (let i = 0; i < (mods.extraEconomic ?? 0); i++) slots.push('economic');
  for (let i = 0; i < (mods.extraDiplomatic ?? 0); i++) slots.push('diplomatic');
  for (let i = 0; i < (mods.extraWildcard ?? 0); i++) slots.push('wildcard');
  return slots;
}

export function unlockedPolicies(civ: Civ): PolicyDef[] {
  return POLICIES.filter((p) => hasCivic(civ, p.civic));
}

function policyScore(p: PolicyDef): number {
  let score = 0;
  if (p.mods) {
    for (const v of Object.values(p.mods)) if (typeof v === 'number') score += Math.abs(v);
  }
  const eraOrder = ['ancient', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'atomic', 'information', 'future'];
  score += eraOrder.indexOf(p.era) * 2;
  return score;
}

function fits(p: PolicyDef, slot: PolicySlot): boolean {
  return slot === 'wildcard' || p.slot === slot;
}

export function assignPolicies(state: GameState, civ: Civ): void {
  const slots = policySlots(state, civ);
  const avail = unlockedPolicies(civ).sort((a, b) => policyScore(b) - policyScore(a));
  const used = new Set<string>();
  const chosen: string[] = [];
  for (const slot of slots) {
    const pick = avail.find((p) => !used.has(p.id) && fits(p, slot));
    if (!pick) continue;
    used.add(pick.id);
    chosen.push(pick.id);
  }
  civ.policies = chosen;
}

export function adoptGovernment(state: GameState, civ: Civ, governmentId: string): { ok: boolean; reason?: string } {
  const gov = GOVERNMENT_BY_ID[governmentId];
  if (!gov) return { ok: false, reason: 'Unknown government.' };
  if (!hasCivic(civ, gov.civic)) return { ok: false, reason: `Requires the ${gov.civic} civic.` };
  civ.government = governmentId;
  assignPolicies(state, civ);
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `Government adopted: ${gov.name}. ${gov.inherent}`, type: 'culture',
    });
  }
  return { ok: true };
}

export function adoptBestGovernment(state: GameState, civ: Civ): boolean {
  const best = bestGovernment(civ);
  if (!best) return false;
  if (civ.government === best.id) {
    assignPolicies(state, civ);
    return false;
  }
  const current = currentGovernment(civ);
  const eraOrder = ['ancient', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'atomic', 'information', 'future'];
  if (current && eraOrder.indexOf(current.era) >= eraOrder.indexOf(best.era) && current.slots.length >= best.slots.length) {
    assignPolicies(state, civ);
    return false;
  }
  const result = adoptGovernment(state, civ, best.id);
  return result.ok;
}

export function setPolicies(state: GameState, civ: Civ, policyIds: string[]): { ok: boolean; reason?: string } {
  const slots = policySlots(state, civ);
  if (policyIds.length > slots.length) return { ok: false, reason: 'Too many policies for your government slots.' };
  const seen = new Set<string>();
  for (const id of policyIds) {
    if (seen.has(id)) return { ok: false, reason: 'Duplicate policy.' };
    seen.add(id);
    const p = POLICY_BY_ID[id];
    if (!p) return { ok: false, reason: 'Unknown policy.' };
    if (!hasCivic(civ, p.civic)) return { ok: false, reason: `${p.name} is not unlocked.` };
  }
  // Validate slot fit.
  const remaining = [...slots];
  for (const id of policyIds) {
    const p = POLICY_BY_ID[id];
    const idx = remaining.findIndex((s) => s === p.slot || s === 'wildcard');
    if (idx < 0) return { ok: false, reason: `No ${p.slot} slot available for ${p.name}.` };
    remaining.splice(idx, 1);
  }
  civ.policies = [...policyIds];
  return { ok: true };
}

export function togglePolicy(state: GameState, civ: Civ, policyId: string): { ok: boolean; reason?: string } {
  if (civ.policies.includes(policyId)) {
    return setPolicies(state, civ, civ.policies.filter((p) => p !== policyId));
  }
  return setPolicies(state, civ, [...civ.policies, policyId]);
}

export function governmentSummary(state: GameState, civ: Civ): string {
  const gov = currentGovernment(civ);
  if (!gov) return 'No government (research Political Philosophy)';
  return `${gov.name} — ${policySlots(state, civ).length} policy slots`;
}

export { GOVERNMENTS, GOVERNMENT_BY_ID, POLICIES, POLICY_BY_ID };
