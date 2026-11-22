import type { Civ, Diplomacy, GameState } from './types';
import { getCiv } from './map';
import { CIV_BY_ID } from './data/civs';
import { CITY_STATE_BY_ID } from './data/cityStates';
import { getSuzerain } from './mods';
import { triggerBoost } from './boosts';

export function emptyDiplomacy(): Diplomacy {
  return {
    met: false,
    war: false,
    warTurns: 0,
    friendship: false,
    attitude: 0,
    gifted: 0,
    denounced: false,
    peaceTurns: 0,
  };
}

export function ensureDiplomacy(civ: Civ, otherId: number): Diplomacy {
  if (!civ.diplomacy[otherId]) civ.diplomacy[otherId] = emptyDiplomacy();
  return civ.diplomacy[otherId];
}

function syncWarLists(state: GameState): void {
  for (const civ of state.civs) {
    const list: number[] = [];
    for (const [id, d] of Object.entries(civ.diplomacy)) {
      if (d.war) list.push(Number(id));
    }
    civ.atWarWith = list;
  }
}

export function areMet(state: GameState, a: number, b: number): boolean {
  const ca = getCiv(state, a);
  return !!ca?.diplomacy[b]?.met;
}

export function knownCivs(state: GameState, civId: number): Civ[] {
  const civ = getCiv(state, civId);
  if (!civ) return [];
  return state.civs.filter((c) => c.id !== civId && c.alive && civ.diplomacy[c.id]?.met);
}

export function meetCiv(state: GameState, a: number, b: number): boolean {
  if (a === b) return false;
  const ca = getCiv(state, a);
  const cb = getCiv(state, b);
  if (!ca || !cb || !ca.alive || !cb.alive) return false;
  const da = ensureDiplomacy(ca, b);
  const db = ensureDiplomacy(cb, a);
  if (da.met && db.met) return false;
  da.met = true;
  db.met = true;
  da.attitude = Math.max(da.attitude, 5);
  db.attitude = Math.max(db.attitude, 5);
  if (ca.isHuman || cb.isHuman) {
    const human = ca.isHuman ? ca : cb;
    const other = ca.isHuman ? cb : ca;
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: human.id,
      text: `You have met ${other.leader} of ${civDisplayNameSafe(other)}.`,
      type: 'diplo',
      meetCiv: other.id,
    });
  }
  if (!ca.isCityState && !cb.isCityState) {
    triggerBoost(state, a, 'meetCiv');
    triggerBoost(state, b, 'meetCiv');
  }
  // Meeting a city-state counts toward the "meet N city-states" inspiration.
  for (const [major, cs] of [[ca, cb], [cb, ca]] as const) {
    if (cs.isCityState && !major.isCityState) {
      const count = state.civs.filter((c) => c.isCityState && major.diplomacy[c.id]?.met).length;
      for (let n = 1; n <= count; n++) triggerBoost(state, major.id, `meetCityStates:${n}`);
    }
  }
  return true;
}

function civDisplayNameSafe(civ: Civ): string {
  if (civ.isCityState) return CITY_STATE_BY_ID[civ.civ]?.name ?? civ.civ;
  return CIV_BY_ID[civ.civ]?.name ?? civ.civ;
}

/** First formal greeting. Small attitude bump, once per civilization. */
export function greetCiv(state: GameState, aId: number, bId: number): boolean {
  const a = getCiv(state, aId);
  const b = getCiv(state, bId);
  if (!a || !b) return false;
  const da = ensureDiplomacy(a, bId);
  const db = ensureDiplomacy(b, aId);
  if (!da.met || da.greeted) return false;
  da.greeted = true;
  db.greeted = true;
  da.attitude += 8;
  db.attitude += 8;
  if (a.isHuman || b.isHuman) {
    const human = a.isHuman ? a : b;
    const other = a.isHuman ? b : a;
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: human.id,
      text: `You exchanged greetings with ${other.leader} of ${civDisplayNameSafe(other)}. Relations improve.`,
      type: 'diplo',
    });
  }
  return true;
}

/** Open borders: units may enter the other civilization's territory. */
export function toggleOpenBorders(state: GameState, aId: number, bId: number): { ok: boolean; reason?: string } {
  const a = getCiv(state, aId);
  const b = getCiv(state, bId);
  if (!a || !b) return { ok: false, reason: 'Unknown civilization.' };
  const da = ensureDiplomacy(a, bId);
  const db = ensureDiplomacy(b, aId);
  if (!da.met) return { ok: false, reason: 'You have not met this civilization.' };
  if (da.war || db.war) return { ok: false, reason: 'Cannot open borders during war.' };
  if (da.openBorders) {
    da.openBorders = false;
    db.openBorders = false;
    return { ok: true };
  }
  if (da.attitude < 0) return { ok: false, reason: 'They refuse while relations are poor.' };
  da.openBorders = true;
  db.openBorders = true;
  da.attitude += 4;
  db.attitude += 4;
  if (a.isHuman || b.isHuman) {
    const human = a.isHuman ? a : b;
    const other = a.isHuman ? b : a;
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: human.id,
      text: `Open borders agreed with ${other.leader} of ${civDisplayNameSafe(other)}.`,
      type: 'diplo',
    });
  }
  return { ok: true };
}

/** Trade agreement: both sides gain Gold each turn for a limited time. */
export function toggleTradeAgreement(state: GameState, aId: number, bId: number): { ok: boolean; reason?: string } {
  const a = getCiv(state, aId);
  const b = getCiv(state, bId);
  if (!a || !b) return { ok: false, reason: 'Unknown civilization.' };
  const da = ensureDiplomacy(a, bId);
  const db = ensureDiplomacy(b, aId);
  if (!da.met) return { ok: false, reason: 'You have not met this civilization.' };
  if (da.war || db.war) return { ok: false, reason: 'Cannot trade during war.' };
  if (da.tradeAgreement) {
    da.tradeAgreement = false;
    db.tradeAgreement = false;
    da.tradeTurns = 0;
    db.tradeTurns = 0;
    return { ok: true };
  }
  if (da.attitude < -10) return { ok: false, reason: 'They refuse while relations are poor.' };
  da.tradeAgreement = true;
  db.tradeAgreement = true;
  da.tradeTurns = 30;
  db.tradeTurns = 30;
  da.attitude += 6;
  db.attitude += 6;
  if (a.isHuman || b.isHuman) {
    const human = a.isHuman ? a : b;
    const other = a.isHuman ? b : a;
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: human.id,
      text: `Trade agreement signed with ${other.leader} of ${civDisplayNameSafe(other)}. +2 Gold per turn for 30 turns.`,
      type: 'gold',
    });
  }
  return { ok: true };
}

export function tradeAgreementGold(state: GameState, civ: Civ): number {
  let gold = 0;
  for (const [id, d] of Object.entries(civ.diplomacy)) {
    if (!d.tradeAgreement || (d.tradeTurns ?? 0) <= 0) continue;
    const other = getCiv(state, Number(id));
    if (!other || !other.alive || other.isCityState) continue;
    gold += 2;
  }
  return gold;
}

export function meetNearbyCivs(state: GameState, civ: Civ, radius = 6): void {
  const myCities = state.cities.filter((c) => c.owner === civ.id);
  const myUnits = state.units.filter((u) => u.owner === civ.id);
  const anchors: { q: number; r: number }[] = [...myCities, ...myUnits];
  for (const other of state.civs) {
    if (other.id === civ.id || !other.alive) continue;
    if (civ.diplomacy[other.id]?.met) continue;
    const theirCities = state.cities.filter((c) => c.owner === other.id);
    const theirUnits = state.units.filter((u) => u.owner === other.id);
    let close = false;
    for (const a of anchors) {
      for (const b of [...theirCities, ...theirUnits]) {
        const dq = a.q - b.q;
        const dr = a.r - b.r;
        if ((Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2 <= radius) {
          close = true;
          break;
        }
      }
      if (close) break;
    }
    if (close) meetCiv(state, civ.id, other.id);
  }
}

/** Meet any civilization whose units or cities are currently visible. */
export function meetVisibleCivs(state: GameState, civ: Civ): number[] {
  const met: number[] = [];
  for (const other of state.civs) {
    if (other.id === civ.id || !other.alive) continue;
    if (civ.diplomacy[other.id]?.met) continue;
    const theirs: { q: number; r: number }[] = [
      ...state.cities.filter((c) => c.owner === other.id),
      ...state.units.filter((u) => u.owner === other.id),
    ];
    const seen = theirs.some((t) => civ.visible[`${t.q},${t.r}`]);
    if (seen && meetCiv(state, civ.id, other.id)) met.push(other.id);
  }
  return met;
}

export function declareWar(state: GameState, attackerId: number, defenderId: number, reason = ''): boolean {
  if (attackerId === defenderId) return false;
  const attacker = getCiv(state, attackerId);
  const defender = getCiv(state, defenderId);
  if (!attacker || !defender || !attacker.alive || !defender.alive) return false;
  if (defender.isCityState && defender.isCityState) {
    // Declaring war on a city-state is allowed; its suzerain may join later.
  }
  const da = ensureDiplomacy(attacker, defenderId);
  const db = ensureDiplomacy(defender, attackerId);
  if (da.war) return false;
  da.met = true;
  db.met = true;
  da.war = true;
  db.war = true;
  da.warTurns = 0;
  db.warTurns = 0;
  da.friendship = false;
  db.friendship = false;
  da.peaceTurns = 0;
  db.peaceTurns = 0;
  da.attitude -= 60;
  db.attitude -= 80;
  attacker.flags['declaredWar'] = (attacker.flags['declaredWar'] ?? 0) + 1;
  triggerBoost(state, attackerId, 'declareWar');
  // Cancel trade routes between the two civilizations.
  for (const civ of [attacker, defender]) {
    civ.tradeRoutes = civ.tradeRoutes.filter((r) => {
      const to = state.cities.find((c) => c.id === r.toCity);
      return to?.owner !== (civ.id === attackerId ? defenderId : attackerId);
    });
  }
  syncWarLists(state);
  if (attacker.isHuman || defender.isHuman) {
    const human = attacker.isHuman ? attacker : defender;
    const other = attacker.isHuman ? defender : attacker;
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: human.id,
      text: attacker.isHuman
        ? `You have declared war on ${other.leader} of ${other.civ}.`
        : `${other.leader} of ${other.civ} has declared war on you!`,
      type: 'war',
    });
  }
  void reason;
  return true;
}

export function makePeace(state: GameState, aId: number, bId: number): boolean {
  const a = getCiv(state, aId);
  const b = getCiv(state, bId);
  if (!a || !b) return false;
  const da = ensureDiplomacy(a, bId);
  const db = ensureDiplomacy(b, aId);
  if (!da.war || !db.war) return false;
  da.war = false;
  db.war = false;
  da.warTurns = 0;
  db.warTurns = 0;
  da.peaceTurns = 10;
  db.peaceTurns = 10;
  da.attitude = Math.max(da.attitude, -30);
  db.attitude = Math.max(db.attitude, -30);
  syncWarLists(state);
  if (a.isHuman || b.isHuman) {
    const human = a.isHuman ? a : b;
    const other = a.isHuman ? b : a;
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: human.id,
      text: `Peace has been made with ${other.leader} of ${other.civ}.`, type: 'diplo',
    });
  }
  return true;
}

export function declareFriendship(state: GameState, aId: number, bId: number): boolean {
  const a = getCiv(state, aId);
  const b = getCiv(state, bId);
  if (!a || !b) return false;
  const da = ensureDiplomacy(a, bId);
  const db = ensureDiplomacy(b, aId);
  if (da.war || db.war) return false;
  if (da.friendship) return false;
  da.friendship = true;
  db.friendship = true;
  da.attitude += 25;
  db.attitude += 25;
  if (a.isHuman || b.isHuman) {
    const human = a.isHuman ? a : b;
    const other = a.isHuman ? b : a;
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: human.id,
      text: `You are now friends with ${other.leader} of ${other.civ}.`, type: 'diplo',
    });
  }
  return true;
}

export function denounce(state: GameState, aId: number, bId: number): boolean {
  const a = getCiv(state, aId);
  const b = getCiv(state, bId);
  if (!a || !b) return false;
  const da = ensureDiplomacy(a, bId);
  const db = ensureDiplomacy(b, aId);
  da.denounced = true;
  da.friendship = false;
  db.friendship = false;
  da.attitude -= 30;
  db.attitude -= 20;
  if (a.isHuman || b.isHuman) {
    const human = a.isHuman ? a : b;
    const other = a.isHuman ? b : a;
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: human.id,
      text: `${other.leader} of ${other.civ} has denounced you.`, type: 'diplo',
    });
  }
  return true;
}

export function sendEnvoy(state: GameState, civId: number, cityStateId: number, count = 1): { ok: boolean; reason?: string; suzerain?: boolean } {
  const civ = getCiv(state, civId);
  const cs = getCiv(state, cityStateId);
  if (!civ || !cs || !cs.isCityState) return { ok: false, reason: 'Not a city-state.' };
  if (civ.envoys < count) return { ok: false, reason: 'Not enough Envoys.' };
  const d = ensureDiplomacy(civ, cityStateId);
  if (d.war) return { ok: false, reason: 'You are at war with this city-state.' };
  civ.envoys -= count;
  civ.envoysSent[cityStateId] = (civ.envoysSent[cityStateId] ?? 0) + count;
  d.met = true;
  const total = civ.envoysSent[cityStateId];
  const suzerain = getSuzerain(state, cityStateId) === civ.id;
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `Envoy sent to ${cs.civ.charAt(0).toUpperCase() + cs.civ.slice(1)} (${total}).${suzerain ? ' You are now its Suzerain!' : ''}`,
      type: 'diplo',
    });
  }
  return { ok: true, suzerain };
}

export function giftGold(state: GameState, civId: number, targetId: number, amount: number): boolean {
  const civ = getCiv(state, civId);
  const target = getCiv(state, targetId);
  if (!civ || !target || amount <= 0 || civ.gold < amount) return false;
  civ.gold -= amount;
  target.gold += amount;
  const d = ensureDiplomacy(civ, targetId);
  d.gifted += amount;
  d.attitude += Math.min(20, Math.floor(amount / 25));
  const back = ensureDiplomacy(target, civId);
  back.attitude += Math.min(25, Math.floor(amount / 20));
  if (civ.isHuman || target.isHuman) {
    const human = civ.isHuman ? civ : target;
    const other = civ.isHuman ? target : civ;
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: human.id,
      text: `${amount} Gold gifted to ${other.leader} of ${other.civ}.`, type: 'gold',
    });
  }
  return true;
}

export function attitudeLabel(attitude: number): string {
  if (attitude >= 60) return 'Allied';
  if (attitude >= 25) return 'Friendly';
  if (attitude >= 5) return 'Neutral';
  if (attitude >= -25) return 'Unfriendly';
  if (attitude >= -60) return 'Hostile';
  return 'At War';
}

export function relationshipSummary(state: GameState, civ: Civ, otherId: number): string {
  const d = civ.diplomacy[otherId];
  if (!d?.met) return 'Unmet';
  if (d.war) return 'At War';
  if (d.friendship) return 'Friendly';
  if (d.denounced) return 'Denounced';
  return attitudeLabel(d.attitude);
}

export function canDeclareWar(state: GameState, civId: number, targetId: number): { ok: boolean; reason?: string } {
  const civ = getCiv(state, civId);
  const target = getCiv(state, targetId);
  if (!civ || !target) return { ok: false, reason: 'Unknown civilization.' };
  const d = civ.diplomacy[targetId];
  if (!d?.met) return { ok: false, reason: 'You have not met this civilization.' };
  if (d.war) return { ok: false, reason: 'Already at war.' };
  if (d.peaceTurns > 0) return { ok: false, reason: `Peace treaty: ${d.peaceTurns} turns remaining.` };
  if (d.friendship) return { ok: false, reason: 'Declare friendship first must be broken by denouncing.' };
  return { ok: true };
}

export function canMakePeace(state: GameState, civId: number, targetId: number): boolean {
  const civ = getCiv(state, civId);
  const d = civ?.diplomacy[targetId];
  return !!d?.war;
}

export function processDiplomacy(state: GameState): void {
  for (const civ of state.civs) {
    for (const [id, d] of Object.entries(civ.diplomacy)) {
      if (d.war) {
        d.warTurns += 1;
        if (d.warTurns > 12 && d.warTurns % 6 === 0) {
          // Long wars slowly wear down both sides' willingness to fight.
          d.attitude = Math.min(0, d.attitude + 4);
        }
      }
      if (d.peaceTurns > 0) d.peaceTurns -= 1;
      if (d.tradeAgreement) {
        const left = (d.tradeTurns ?? 0) - 1;
        d.tradeTurns = left;
        if (left <= 0) {
          d.tradeAgreement = false;
          const other = getCiv(state, Number(id));
          const human = civ.isHuman ? civ : other?.isHuman ? other : null;
          if (human && other && !other.isCityState) {
            state.notifications.push({
              id: state.nextNotificationId++, turn: state.turn, civ: human.id,
              text: `Trade agreement with ${other.leader} of ${CIV_BY_ID[other.civ]?.name ?? other.civ} has ended.`,
              type: 'diplo',
            });
          }
        }
      }
      if (!d.war) {
        if (d.attitude > 0) d.attitude = Math.max(0, d.attitude - 0.25);
        else if (d.attitude < 0) d.attitude = Math.min(0, d.attitude + 0.25);
      }
      if (d.gifted > 0) d.gifted = Math.max(0, d.gifted - 1);
      void id;
    }
  }
  syncWarLists(state);
}

export function warWeariness(state: GameState, civ: Civ): number {
  let turns = 0;
  for (const d of Object.values(civ.diplomacy)) if (d.war) turns += d.warTurns;
  return Math.max(0, turns - 8);
}

export function suzerainOf(state: GameState, cityStateId: number): number | null {
  return getSuzerain(state, cityStateId);
}
