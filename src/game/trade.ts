import type { City, Civ, GameState, TradeRoute } from './types';
import { emptyYields } from './types';
import { civMods } from './mods';
import { getCiv, getTile, tileDistance } from './map';
import { triggerBoost } from './boosts';

export function tradeRouteCapacity(state: GameState, civ: Civ): number {
  const mods = civMods(state, civ);
  let cap = 1 + (mods.tradeRoutes ?? 0);
  for (const t of state.tiles) {
    if (!t.cityId || !t.district?.complete) continue;
    const city = state.cities.find((c) => c.id === t.cityId);
    if (!city || city.owner !== civ.id) continue;
    if (t.district.type === 'commercialHub' || t.district.type === 'harbor') cap += 1;
  }
  return Math.max(0, Math.min(12, cap));
}

export function activeTradeRoutes(state: GameState, civ: Civ): number {
  return civ.tradeRoutes.length;
}

export function tradeRouteTargets(state: GameState, civ: Civ, fromCity: City): City[] {
  const out: City[] = [];
  for (const city of state.cities) {
    if (city.id === fromCity.id) continue;
    if (city.owner === civ.id) {
      out.push(city);
      continue;
    }
    const other = getCiv(state, city.owner);
    if (!other || !other.alive) continue;
    if (civ.diplomacy[city.owner]?.war) continue;
    if (!civ.diplomacy[city.owner]?.met) continue;
    out.push(city);
  }
  return out;
}

export function routeYields(state: GameState, civ: Civ, fromCity: City, toCity: City): {
  yields: ReturnType<typeof emptyYields>;
  turns: number;
  domestic: boolean;
} {
  const y = emptyYields();
  const mods = civMods(state, civ);
  const a = getTile(state, fromCity.q, fromCity.r);
  const b = getTile(state, toCity.q, toCity.r);
  const dist = a && b ? tileDistance(a, b) : 1;
  const domestic = toCity.owner === civ.id;
  const baseGold = 2 + Math.floor(fromCity.pop / 2) + Math.floor(toCity.pop / 2);
  y.gold = baseGold + (mods.tradeGold ?? 0);
  if (domestic) {
    // Domestic routes feed the destination city.
    y.food = 1 + Math.floor(dist / 6);
    y.production = 1;
  } else {
    y.science = 1 + (mods.tradeScience ?? 0);
    y.culture = 1 + (mods.tradeCulture ?? 0);
    y.faith = (mods.tradeFaith ?? 0);
    const target = getCiv(state, toCity.owner);
    if (target?.isCityState && target.cityStateType === 'scientific') y.science += 1;
    if (target?.isCityState && target.cityStateType === 'cultural') y.culture += 1;
    if (target?.isCityState && target.cityStateType === 'religious') y.faith += 1;
  }
  y.gold += Math.floor(dist / 4);
  return { yields: y, turns: 30, domestic };
}

export function establishTradeRoute(
  state: GameState,
  owner: number,
  fromCityId: number,
  toCityId?: number,
): { ok: boolean; reason?: string; route?: TradeRoute } {
  const civ = getCiv(state, owner);
  if (!civ) return { ok: false, reason: 'Unknown civilization.' };
  const fromCity = state.cities.find((c) => c.id === fromCityId && c.owner === owner);
  if (!fromCity) return { ok: false, reason: 'A Trader must start in one of your cities.' };
  if (civ.tradeRoutes.length >= tradeRouteCapacity(state, civ)) {
    return { ok: false, reason: 'No spare trade route capacity.' };
  }
  const targets = tradeRouteTargets(state, civ, fromCity);
  if (targets.length === 0) return { ok: false, reason: 'No valid trade route destinations.' };
  let toCity: City | undefined;
  if (toCityId !== undefined) toCity = targets.find((c) => c.id === toCityId);
  if (!toCity) {
    // Prefer foreign routes for their extra yields, then the largest city.
    targets.sort((a, b) => {
      const fa = a.owner === owner ? 0 : 1;
      const fb = b.owner === owner ? 0 : 1;
      if (fa !== fb) return fb - fa;
      return b.pop - a.pop;
    });
    toCity = targets[0];
  }
  const calc = routeYields(state, civ, fromCity, toCity);
  const route: TradeRoute = {
    id: state.nextTradeRouteId++,
    owner,
    fromCity: fromCity.id,
    toCity: toCity.id,
    turnsLeft: calc.turns,
    yields: calc.yields,
  };
  civ.tradeRoutes.push(route);
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `Trade route established: ${fromCity.name} → ${toCity.name}.`, type: 'gold', q: toCity.q, r: toCity.r,
    });
  }
  if (civ.tradeRoutes.length >= 3) triggerBoost(state, civ.id, 'tradeRoutes:3');
  return { ok: true, route };
}

export function processTradeRoutes(state: GameState): void {
  for (const civ of state.civs) {
    if (!civ.alive) continue;
    for (let i = civ.tradeRoutes.length - 1; i >= 0; i--) {
      const route = civ.tradeRoutes[i];
      route.turnsLeft -= 1;
      const from = state.cities.find((c) => c.id === route.fromCity);
      const to = state.cities.find((c) => c.id === route.toCity);
      if (route.turnsLeft <= 0 || !from || !to || from.owner !== civ.id) {
        civ.tradeRoutes.splice(i, 1);
        if (civ.isHuman && route.turnsLeft <= 0) {
          state.notifications.push({
            id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
            text: `Trade route from ${from?.name ?? 'a lost city'} has ended.`, type: 'gold',
          });
        }
      }
    }
  }
}

export function tradeSummary(state: GameState, civ: Civ): { capacity: number; active: number; gold: number } {
  let gold = 0;
  for (const r of civ.tradeRoutes) gold += r.yields.gold;
  return { capacity: tradeRouteCapacity(state, civ), active: civ.tradeRoutes.length, gold };
}

export function domesticRouteBonus(state: GameState, civ: Civ, city: City): { food: number; production: number } {
  let food = 0;
  let production = 0;
  for (const r of civ.tradeRoutes) {
    if (r.toCity !== city.id) continue;
    food += r.yields.food;
    production += r.yields.production;
  }
  return { food, production };
}
