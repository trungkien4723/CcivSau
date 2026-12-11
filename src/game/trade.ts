import { hasActiveGovernment, hasGovernmentEffect, hasActivePolicy } from './government';
import type { City, Civ, GameState, Tile, TradeRoute, Unit } from './types';
import { addYields, advanceRoadTier, emptyYields, roadTierForEra, roadTierIndex, setRoadBaseTier, tileKey } from './types';
import { civMods, hasSuzerainBonus } from './mods';
import { activeMountainPortals, canEnterTile, canalPassageAllowed, getCiv, getTile, hasCivic, hasTech, isWater, movementPathNeighbors, mountainPortalsTraversed, tileMovementCost, tileNeighbors } from './map';
import { grantRandomCivicBoost, grantRandomTechBoost, triggerBoost } from './boosts';
import { gameSpeedCostMultiplier } from './speed';
import { hexDistance } from './hex';
import { cityFollowerBeliefReligions, cityFollowers } from './religion';
import { getSuzerain } from './mods';
import { hasGovernorPromotion } from './governors';
import { DISTRICT_BY_ID } from './data/districts';
import { BUILDING_BY_ID } from './data/buildings';
import { WONDER_BY_ID } from './data/wonders';
import { RESOURCE_BY_ID } from './data/terrain';
import { cityBuildingIsPillaged, cityBuildings, isSpecialtyDistrict } from './yields';
import { progressCityStateQuests } from './cityStateQuests';
import { activeAllianceAgreements, hasActiveAlliance } from './alliances';
import { domesticTourists, visitingTouristsFrom } from './victory';
import { goldenAgeDedicationApplies, normalAgeDedicationApplies } from './dedications';
import { addEraScore } from './moments';
import { gameHasExpansion } from './ruleset';
import { claimCreeTraderTile } from './cree';

const TRADE_ROUTE_ERA_EXTENSION: Record<GameState['worldEra'], number> = {
  ancient: 0, classical: 0, medieval: 10, renaissance: 10, industrial: 20,
  modern: 20, atomic: 20, information: 30, future: 30,
};

function tradeRouteMinimumDuration(state: GameState): number {
  const eraExtension = gameHasExpansion(state, 'gatheringStorm')
    ? TRADE_ROUTE_ERA_EXTENSION[state.worldEra]
    : 0;
  return Math.round((20 + eraExtension) * gameSpeedCostMultiplier(state.gameSpeed));
}

function tradeRouteWater(tile: Tile): boolean {
  return isWater(tile) || (tile.district?.type === 'canal' && tile.district.complete && !tile.district.pillaged) ||
    tile.wonder === 'panamaCanal';
}

/** Records this civilization's Trading Post and applies Kublai's first-post reward. */
function establishTradingPost(state: GameState, civ: Civ, city: City): boolean {
  city.tradingPostOwners ??= [];
  if (city.tradingPostOwners.includes(civ.id)) return false;
  city.tradingPostOwners.push(civ.id);
  const destinationOwner = getCiv(state, city.owner);
  const geregeRewardFlag = destinationOwner ? `kublaiGeregeRewardedTo_${destinationOwner.id}` : '';
  if (civ.leaderVariantId === 'kublaiKhan' && destinationOwner && destinationOwner.id !== civ.id &&
    !destinationOwner.isCityState &&
    !civ.flags[geregeRewardFlag]) {
    civ.flags[geregeRewardFlag] = 1;
    grantRandomTechBoost(state, civ, 'Gerege');
    grantRandomCivicBoost(state, civ, 'Gerege');
  }
  return true;
}

function layRoadForCiv(state: GameState, tile: Tile, civ: Civ): void {
  if (isWater(tile)) return;
  let tier = roadTierForEra(civ.era);
  const territorialCiv = tile.owner === undefined ? undefined : getCiv(state, tile.owner);
  if (territorialCiv?.civ === 'persia') tier = advanceRoadTier(tier);
  tile.road = true;
  if (!tile.roadTier || tile.roadTier !== 'railroad' && roadTierIndex(tier) > roadTierIndex(tile.roadTierBase ?? tile.roadTier)) {
    setRoadBaseTier(tile, roadTierForEra(civ.era), territorialCiv?.civ === 'persia');
  }
  tile.roadOwner = civ.id;
}

function routeRoundTripTurnsForPathLength(pathLength: number): number {
  return Math.max(2, 2 * Math.max(1, pathLength - 1));
}

export function tradeRouteDuration(state: GameState, pathLength: number): number {
  const roundTripTurns = routeRoundTripTurnsForPathLength(pathLength);
  return Math.ceil(tradeRouteMinimumDuration(state) / roundTripTurns) * roundTripTurns;
}

function routeRoundTripTurns(route: TradeRoute): number {
  return routeRoundTripTurnsForPathLength(route.path?.length ?? 1);
}

function estimatedRouteTurnsLeft(state: GameState, route: TradeRoute): number {
  const path = route.path;
  if (!path?.length) return route.turnsLeft;
  const index = Math.max(0, Math.min(path.length - 1, route.pathIndex ?? 0));
  const direction = route.pathDirection ?? 1;
  const distance = path.length - 1;
  const toOrigin = direction === 1 ? distance - index + distance : index;
  const elapsed = route.elapsedTurns ?? 0;
  const minimum = tradeRouteMinimumDuration(state);
  const atOriginAfter = elapsed + toOrigin;
  const extraCycles = atOriginAfter >= minimum ? 0 : Math.ceil((minimum - atOriginAfter) / routeRoundTripTurns(route));
  return Math.max(1, toOrigin + extraCycles * routeRoundTripTurns(route));
}

export function tradeRouteCapacity(state: GameState, civ: Civ): number {
  const mods = civMods(state, civ);
  let cap = (hasCivic(civ, 'foreignTrade') ? 1 : 0) + (mods.tradeRoutes ?? 0);
  if (civ.civ === 'england' && civ.leaderVariantId === 'elizabethI' && civ.flags['elizabethFirstGreatAdmiral']) cap += 2;
  if (civ.civ === 'persia' && hasCivic(civ, 'politicalPhilosophy')) cap += 1;
  // Sahel Merchants permanently adds one route slot per Golden/Heroic Age entered.
  if (civ.civ === 'mali' && civ.leaderVariantId !== 'sundiataKeita') cap += civ.goldenAgesEntered ?? 0;
  if (civ.civ === 'cree' && hasTech(civ, 'pottery')) cap += 1;
  // Porta do Cerco permanently grants capacity when a major civilization is met;
  // eliminating that civilization does not undo the first-contact reward.
  if (civ.civ === 'portugal') cap += state.civs.filter((other) => !other.isCityState && other.id !== civ.id && civ.diplomacy[other.id]?.met).length;
  if (civ.civ === 'phoenicia' && civ.leader === 'Dido') {
    cap += state.tiles.filter((tile) => tile.owner === civ.id && tile.district?.complete && !tile.district.pillaged &&
      tile.district.type === 'governmentPlaza').length;
    const governmentBuildings = new Set(state.cities.filter((city) => city.owner === civ.id)
      .flatMap((city) => cityBuildings(state, city)).filter((id) => BUILDING_BY_ID[id]?.governmentBuildingTier));
    cap += governmentBuildings.size;
  }
  // Merchant Republic grants +2 capacity in Standard Rules only; the
  // expansion rulesets replace that bonus with the Governor legacy effect.
  if (!gameHasExpansion(state, 'riseAndFall') && hasActiveGovernment(civ, 'merchantRepublic')) cap += 2;
  for (const city of state.cities) {
    if (city.owner !== civ.id) continue;
    const cityDistricts = state.tiles.filter((tile) => tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged)
      .map((tile) => DISTRICT_BY_ID[tile.district!.type]?.replaces ?? tile.district!.type);
    const hasCommercialHub = cityDistricts.includes('commercialHub');
    const hasHarbor = cityDistricts.includes('harbor');
    const hasBuilding = (id: string) => !cityBuildingIsPillaged(city, id) && city.buildings.includes(id) ||
      state.tiles.some((tile) => tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged &&
        tile.district.buildings.includes(id) && !tile.district.pillagedBuildings?.includes(id));
    const hasMarket = hasBuilding('market') || cityBuildings(state, city).some((buildingId) =>
      BUILDING_BY_ID[buildingId]?.replaces === 'market' && !cityBuildingIsPillaged(city, buildingId));
    const hasLighthouse = hasBuilding('lighthouse');
    // In Gathering Storm, the Market/Lighthouse unlocks the slot from its
    // Commercial Hub/Harbor. These are not two separate capacity sources,
    // and a city with both district/building lines still grants only one.
    if ((hasCommercialHub && hasMarket) || (hasHarbor && hasLighthouse)) cap += 1;
  }
  if (state.civs.some((cityState) => cityState.isCityState && cityState.civ === 'carthage' &&
    hasSuzerainBonus(state, civ.id, cityState.id))) {
    cap += state.tiles.filter((tile) => tile.owner === civ.id && tile.district?.complete && !tile.district.pillaged &&
      (tile.district.type === 'encampment' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'encampment')).length;
  }
  return Math.max(0, cap);
}

export function activeTradeRoutes(state: GameState, civ: Civ): number {
  return civ.tradeRoutes.length;
}

export function tradeRoutePath(state: GameState, civ: Civ, from: City, to: City, requireWater = false): Tile[] | null {
  return tradeRoutePaths(state, civ, from, [to], requireWater).get(to.id) ?? null;
}

/** Find routes to many destinations in one map search, as used by the Trader picker. */
function tradeRoutePaths(state: GameState, civ: Civ, from: City, destinations: City[], requireWater = false): Map<number, Tile[]> {
  const paths = new Map<number, Tile[]>();
  const startTile = getTile(state, from.q, from.r);
  if (!startTile || destinations.length === 0) return paths;
  const targetIds = new Set(destinations.map((city) => city.id));
  const citiesByKey = new Map(state.cities.map((city) => [tileKey(city.q, city.r), city]));
  const destinationByKey = new Map(destinations.map((city) => [tileKey(city.q, city.r), city]));
  const ports = activeMountainPortals(state);
  const portKeys = new Set(state.cities.map((city) => tileKey(city.q, city.r)));
  for (const tile of state.tiles) {
    const district = tile.district;
    if (district?.complete && !district.pillaged &&
        (district.type === 'canal' || district.type === 'harbor' || DISTRICT_BY_ID[district.type]?.replaces === 'harbor') ||
        tile.wonder === 'panamaCanal') portKeys.add(tileKey(tile.q, tile.r));
  }
  const hasPort = (tile: Tile) => portKeys.has(tileKey(tile.q, tile.r));
  const trader: Unit = {
    id: -1, type: 'trader', owner: civ.id, q: from.q, r: from.r,
    hp: 100, moves: 2, maxMoves: 2, fortified: 0, fortifyTurns: 0,
    hasAttacked: false, xp: 0, level: 1, promotions: [],
  };
  type Domain = 'land' | 'water';
  type Node = { key: string; tile: Tile; domain: Domain; steps: number; hasWater: boolean; cost: number };
  const nodeKey = (tile: Tile, domain: Domain, steps: number, hasWater: boolean) =>
    `${tile.q},${tile.r}|${domain}|${steps}|${hasWater ? 1 : 0}`;
  const heap: Node[] = [];
  const push = (node: Node) => {
    let index = heap.push(node) - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (heap[parent].cost <= node.cost) break;
      heap[index] = heap[parent];
      index = parent;
    }
    heap[index] = node;
  };
  const pop = (): Node | undefined => {
    if (!heap.length) return undefined;
    const first = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      let index = 0;
      while (true) {
        const left = index * 2 + 1;
        const right = left + 1;
        if (left >= heap.length) break;
        const child = right < heap.length && heap[right].cost < heap[left].cost ? right : left;
        if (heap[child].cost >= last.cost) break;
        heap[index] = heap[child];
        index = child;
      }
      heap[index] = last;
    }
    return first;
  };

  const startDomain: Domain = tradeRouteWater(startTile) ? 'water' : 'land';
  const startHasWater = requireWater && tradeRouteWater(startTile);
  const start: Node = {
    key: nodeKey(startTile, startDomain, 0, startHasWater), tile: startTile,
    domain: startDomain, steps: 0, hasWater: startHasWater, cost: 0,
  };
  const distance = new Map<string, number>([[start.key, 0]]);
  const previous = new Map<string, string>();
  const nodes = new Map<string, Node>([[start.key, start]]);
  push(start);

  while (heap.length) {
    const current = pop()!;
    if (current.cost !== distance.get(current.key)) continue;
    const destination = destinationByKey.get(tileKey(current.tile.q, current.tile.r));
    if (destination && targetIds.has(destination.id) && (!requireWater || current.hasWater)) {
      const path: Tile[] = [];
      for (let key: string | undefined = current.key; key; key = previous.get(key)) {
        const node = nodes.get(key);
        if (!node) break;
        path.push(node.tile);
      }
      paths.set(destination.id, path.reverse());
      targetIds.delete(destination.id);
      if (!targetIds.size) break;
    }
    for (const nextTile of movementPathNeighbors(state, current.tile, ports)) {
      if (!canEnterTile(state, trader, nextTile, true)) continue;
      if ((current.tile.district?.type === 'canal' || current.tile.wonder === 'panamaCanal' ||
          nextTile.district?.type === 'canal' || nextTile.wonder === 'panamaCanal') &&
          !canalPassageAllowed(current.tile, nextTile)) continue;
      const nextDomain: Domain = tradeRouteWater(nextTile) ? 'water' : 'land';
      const hasWater = current.hasWater || (requireWater && nextDomain === 'water');
      const changedDomain = current.domain !== nextDomain;
      if (changedDomain) {
        if (!hasPort(current.tile) && !hasPort(nextTile)) continue;
      }
      let steps = (changedDomain ? 0 : current.steps) + 1;
      const limit = nextDomain === 'water' && civ.civ === 'portugal' ? 45 : nextDomain === 'water' ? 30 : 15;
      if (steps > limit) continue;
      const city = citiesByKey.get(tileKey(nextTile.q, nextTile.r));
      if (city?.tradingPostOwners?.includes(civ.id)) steps = 0;
      const movementCost = tileMovementCost(state, trader, current.tile, nextTile);
      if (movementCost >= 999) continue;
      const next: Node = {
        key: nodeKey(nextTile, nextDomain, steps, hasWater), tile: nextTile, domain: nextDomain,
        steps, hasWater, cost: current.cost + movementCost,
      };
      if (next.cost >= (distance.get(next.key) ?? Infinity)) continue;
      distance.set(next.key, next.cost);
      previous.set(next.key, current.key);
      nodes.set(next.key, next);
      push(next);
    }
  }
  return paths;
}

/** Rome connects a newly founded or conquered city to its Capital when in route range. */
export function connectRomanCityToCapital(state: GameState, civ: Civ, city: City): void {
  if (civ.civ !== 'rome') return;
  const capital = state.cities.find((candidate) => candidate.owner === civ.id && candidate.isCapital);
  if (!capital || capital.id === city.id) return;
  const path = tradeRoutePath(state, civ, city, capital);
  if (!path) return;
  for (const tile of path) layRoadForCiv(state, tile, civ);
}

export interface TradeRouteOption {
  city: City;
  path: Tile[];
}

export function tradeRouteOptions(state: GameState, civ: Civ, fromCity: City): TradeRouteOption[] {
  const candidates: City[] = [];
  const portugalCoastalOrigin = civ.civ === 'portugal' && state.tiles.some((tile) => tile.q === fromCity.q && tile.r === fromCity.r &&
    (tile.terrain === 'coast' || tile.terrain === 'lake' || tileNeighbors(state, tile).some((neighbor) => ['coast', 'lake'].includes(neighbor.terrain))));
  for (const city of state.cities) {
    if (city.id === fromCity.id) continue;
    if (civ.tradeRoutes.some((route) => route.toCity === city.id)) continue;
    if (city.owner === civ.id) { candidates.push(city); continue; }
    const other = getCiv(state, city.owner);
    if (!other || !other.alive) continue;
    if (civ.diplomacy[city.owner]?.war) continue;
    if (!civ.diplomacy[city.owner]?.met) continue;
    if (civ.civ === 'portugal') {
      const coastalDestination = state.tiles.some((tile) => tile.q === city.q && tile.r === city.r &&
        (tile.terrain === 'coast' || tile.terrain === 'lake' || tileNeighbors(state, tile).some((neighbor) => ['coast', 'lake'].includes(neighbor.terrain))));
      const hasHarbor = state.tiles.some((tile) => tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged &&
        (tile.district.type === 'harbor' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'harbor'));
      if (!portugalCoastalOrigin || !(coastalDestination || hasHarbor)) continue;
    }
    candidates.push(city);
  }
  const paths = new Map<number, Tile[]>();
  if (civ.civ === 'portugal') {
    for (const [requireWater, group] of [
      [false, candidates.filter((city) => city.owner === civ.id)],
      [true, candidates.filter((city) => city.owner !== civ.id)],
    ] as const) {
      for (const [id, path] of tradeRoutePaths(state, civ, fromCity, group, requireWater)) paths.set(id, path);
    }
  } else {
    for (const [id, path] of tradeRoutePaths(state, civ, fromCity, candidates)) paths.set(id, path);
  }
  return candidates.flatMap((city) => {
    const path = paths.get(city.id);
    return path ? [{ city, path }] : [];
  }).map((option, index) => {
    const preview = routeYields(state, civ, fromCity, option.city,
      option.path.map(({ q, r }) => ({ q, r })));
    const y = preview.yields;
    // Put routes with the strongest combined per-turn yield first, with
    // science/culture/faith slightly ahead of raw food. Keep original order as
    // a stable tie-break so equally useful destinations do not jump around.
    const value = y.gold + y.production * 1.1 + y.food * 0.8 + y.science * 1.4 +
      y.culture * 1.3 + y.faith * 1.2;
    return { ...option, value, index };
  }).sort((a, b) => b.value - a.value || a.index - b.index)
    .map(({ city, path }) => ({ city, path }));
}

export function tradeRouteTargets(state: GameState, civ: Civ, fromCity: City): City[] {
  return tradeRouteOptions(state, civ, fromCity).map(({ city }) => city);
}

export function routeYields(state: GameState, civ: Civ, fromCity: City, toCity: City, routePath?: { q: number; r: number }[]): {
  yields: ReturnType<typeof emptyYields>;
  turns: number;
  domestic: boolean;
} {
  const y = emptyYields();
  const domestic = toCity.owner === civ.id;
  const fromTile = getTile(state, fromCity.q, fromCity.r);
  const toTile = getTile(state, toCity.q, toCity.r);
  const intercontinental = fromTile?.continent !== undefined && toTile?.continent !== undefined &&
    fromTile.continent !== toTile.continent;
  if (state.civs.some((cityState) => cityState.isCityState && cityState.civ === 'chinguetti' &&
    hasSuzerainBonus(state, civ.id, cityState.id))) {
    const religionId = civ.religion ?? fromCity.religion;
    if (religionId !== null) {
      y.faith += cityFollowers(state, fromCity)
        .find((entry) => entry.religion?.id === religionId)?.followers ?? 0;
    }
  }
  // City Center trade yields are the route's baseline. Destination districts
  // add the yield shown by their Civ VI Trade Yields entry.
  if (domestic) {
    y.food = 1;
    y.production = 1;
    if (civ.civ === 'inca') {
      y.food += state.tiles.filter((tile) => tile.cityId === fromCity.id && tile.terrain === 'mountain').length;
    }
    if (civ.civ === 'persia') {
      y.gold += 2;
      y.culture += 1;
    }
    // Domestic-route yields are credited to the origin city. Captured cities
    // retain their original founder, which is the eligibility test in Sword of Persia.
    if (civ.leaderVariantId === 'naderShah' && fromCity.originalOwner !== civ.id) {
      y.faith += 2;
      y.gold += 3;
    }
  } else {
    y.gold = 3;
    if (civ.civ === 'england' && civ.leaderVariantId === 'elizabethI' && getCiv(state, toCity.owner)?.isCityState) {
      const specialtyDistricts = state.tiles.filter((tile) => tile.cityId === fromCity.id && tile.district?.complete &&
        isSpecialtyDistrict(tile.district.type)).length;
      y.gold += specialtyDistricts * 3;
    }
    // Zhang Qian and Marco Polo add the same Gold to the foreign route's
    // origin city as to the destination city where they were activated.
    y.gold += toCity.foreignTradeRouteGoldBonus ?? 0;
    const destinationWonder = state.tiles
      .filter((tile) => tile.cityId === toCity.id && tile.owner === toCity.owner && tile.wonder)
      .map((tile) => WONDER_BY_ID[tile.wonder!])
      .find((wonder) => wonder?.foreignTradeRouteYields);
    if (destinationWonder?.foreignTradeRouteYields) addYields(y, destinationWonder.foreignTradeRouteYields);
    const originWonder = state.tiles
      .filter((tile) => tile.cityId === fromCity.id && tile.owner === fromCity.owner && tile.wonder)
      .map((tile) => WONDER_BY_ID[tile.wonder!])
      .find((wonder) => wonder?.foreignTradeRouteLuxuryGold);
    if (originWonder?.foreignTradeRouteLuxuryGold) {
      const destinationLuxuries = state.tiles.filter((tile) => tile.cityId === toCity.id && tile.owner === toCity.owner &&
        RESOURCE_BY_ID[tile.resource ?? '']?.kind === 'luxury').length;
      y.gold += originWonder.foreignTradeRouteLuxuryGold * destinationLuxuries;
    }
    if (civ.civ === 'portugal') {
      const feitoriasInDestination = state.tiles.filter((tile) => tile.cityId === toCity.id &&
        tile.improvement === 'feitoria' && !tile.improvementPillaged).length;
      y.gold += feitoriasInDestination * 4;
      y.production += feitoriasInDestination;
    }
    for (const [type] of activeAllianceAgreements(civ.diplomacy[toCity.owner])) {
      if (type === 'research') y.science += 2;
      if (type === 'cultural') y.culture += 2;
      if (type === 'religious') y.faith += 2;
      if (type === 'economic') y.gold += 6;
    }
    if (hasActivePolicy(civ, 'tradeConfederation')) {
      y.science += 1;
      y.culture += 1;
    }
    if (hasActivePolicy(civ, 'marketEconomy')) {
      y.science += 2;
      y.culture += 2;
      y.gold += state.tiles.filter((tile) => tile.cityId === toCity.id && tile.owner === toCity.owner &&
        !!tile.improvement && !tile.improvementPillaged &&
        ['luxury', 'strategic'].includes(RESOURCE_BY_ID[tile.resource ?? '']?.kind ?? '')).length;
    }
    if (civ.civ === 'egypt' && !civ.leaderVariantId) y.gold += 4;
    const destinationOwner = getCiv(state, toCity.owner);
    if (destinationOwner && !destinationOwner.isCityState && destinationOwner.alive &&
      visitingTouristsFrom(state, civ, destinationOwner) > domesticTourists(destinationOwner)) y.gold += 4;
    if (destinationOwner?.isCityState && hasActivePolicy(civ, 'raj')) y.gold += 2;
    if (destinationOwner?.civ === 'egypt' && !destinationOwner.leaderVariantId) y.food += 2;
    const alliedDestination = destinationOwner && hasActiveAlliance(civ.diplomacy[destinationOwner.id]);
    const suzerainedCityStateDestination = destinationOwner?.isCityState && getSuzerain(state, destinationOwner.id) === civ.id;
    if (hasGovernmentEffect(civ, 'democracy') && (alliedDestination || suzerainedCityStateDestination)) {
      y.food += 4;
      y.production += 4;
    }
    if (hasActivePolicy(civ, 'wisselbanken') && (alliedDestination || suzerainedCityStateDestination)) {
      y.food += 2;
      y.production += 2;
    }
    // Peter's Grand Embassy applies to Trade Routes to more advanced
    // civilizations. City-States are not civilizations for this ability.
    if (civ.civ === 'russia' && civ.leader === 'Peter the Great' && destinationOwner && !destinationOwner.isCityState) {
      y.science += Math.floor(Math.max(0, destinationOwner.techs.length - civ.techs.length) / 3);
      y.culture += Math.floor(Math.max(0, destinationOwner.civics.length - civ.civics.length) / 3);
    }
  }
  if (state.civs.some((cityState) => cityState.isCityState && cityState.civ === 'hunza'
    && hasSuzerainBonus(state, civ.id, cityState.id))) {
    // Apply after the domestic/foreign baseline assigns Gold so neither
    // route type can overwrite Hunza's distance-based bonus.
    const pathLength = routePath?.length ? routePath.length - 1 : hexDistance(fromCity.q, fromCity.r, toCity.q, toCity.r);
    y.gold += Math.floor(pathLength / 5);
  }
  if (civ.civ === 'cree') {
    // Add after the domestic/foreign baseline is assigned so domestic routes
    // retain Poundmaker's Food bonus instead of having it overwritten.
    y.food += state.tiles.filter((tile) => tile.cityId === toCity.id && !tile.improvementPillaged &&
      (tile.improvement === 'camp' || tile.improvement === 'pasture')).length;
  }
  if (civ.civ === 'spain') {
    const multiplier = intercontinental ? 3 : 1;
    y.gold += 3 * multiplier;
    y.faith += 2 * multiplier;
    y.production += multiplier;
  }
  if (domestic && hasActivePolicy(civ, 'collectivization')) y.food += 4;
  if (domestic && hasActivePolicy(civ, 'isolationism')) {
    y.food += 2;
    y.production += 2;
  }
  if (domestic && hasGovernorPromotion(state, toCity.id, 'magnus', 'surplusLogistics')) y.food += 2;
  if (hasActivePolicy(civ, 'ecommerce')) {
    y.gold += 5;
    y.production += 2;
  }
  if (civ.civ === 'poland' && cityBuildings(state, fromCity).includes('sukiennice')) {
    if (domestic) y.gold += 4;
    else y.production += 2;
  }
  const routeMods = civMods(state, civ);
  y.gold += routeMods.tradeGold ?? 0;
  y.science += routeMods.tradeScience ?? 0;
  y.culture += routeMods.tradeCulture ?? 0;
  y.faith += routeMods.tradeFaith ?? 0;
  if (civ.civ === 'ethiopia' && !domestic) {
    y.faith += state.tiles.filter((tile) => tile.cityId === fromCity.id && tile.owner === civ.id && !!tile.resource).length * 0.5;
  }
  if (civ.civ === 'mali' && civ.leaderVariantId !== 'sundiataKeita' && !domestic) {
    y.gold += state.tiles.filter((tile) => tile.cityId === fromCity.id && tile.terrain === 'desert' && !tile.hills).length;
  }
  const districts = new Set<string>(state.tiles
    .filter((tile) => tile.cityId === toCity.id && tile.district?.complete && !tile.district.pillaged)
    .map((tile) => DISTRICT_BY_ID[tile.district!.type]?.replaces ?? tile.district!.type));
  const countDistricts = (...types: string[]) => types.reduce((count, type) => count + Number(districts.has(type)), 0);
  if (domestic) {
    y.food += countDistricts('campus', 'holySite', 'theaterSquare', 'entertainmentComplex', 'governmentPlaza', 'diplomaticQuarter', 'waterPark');
    y.production += countDistricts('commercialHub', 'harbor', 'industrialZone', 'encampment', 'governmentPlaza', 'diplomaticQuarter');
    if (civ.leaderVariantId === 'tokugawa') {
      const specialtyDistricts = state.tiles.filter((tile) => tile.cityId === toCity.id && tile.district?.complete &&
        !tile.district.pillaged && isSpecialtyDistrict(tile.district.type)).length;
      y.culture += specialtyDistricts;
      y.science += specialtyDistricts;
      y.gold += specialtyDistricts * 2;
    }
  } else {
    if (districts.has('governmentPlaza')) y.gold += 2;
    if (districts.has('campus')) y.science += 1;
    if (districts.has('holySite')) y.faith += 1;
    const destinationOwner = getCiv(state, toCity.owner);
    if (destinationOwner?.civ === 'brazil' && (districts.has('entertainmentComplex') || districts.has('waterPark'))) y.food += 1;
    if (destinationOwner?.civ === 'byzantium' && state.tiles.some((tile) => tile.cityId === toCity.id &&
        tile.district?.type === 'hippodrome' && tile.district.complete && !tile.district.pillaged)) y.food += 1;
    y.culture += countDistricts('theaterSquare', 'diplomaticQuarter');
    y.gold += countDistricts('commercialHub', 'harbor') * 3;
    if (goldenAgeDedicationApplies(civ, 'reformCoinage')) {
      y.gold += countDistricts('campus', 'holySite', 'encampment', 'harbor', 'commercialHub', 'theaterSquare',
        'industrialZone', 'entertainmentComplex', 'waterPark', 'governmentPlaza', 'diplomaticQuarter', 'aerodrome') * 3;
    }
    y.production += countDistricts('industrialZone', 'encampment');
    if (gameHasExpansion(state, 'gatheringStorm')) {
      const routeTiles = routePath ?? [{ q: fromCity.q, r: fromCity.r }, { q: toCity.q, r: toCity.r }];
      const routeDistance = Math.max(1, routeTiles.length - 1);
      const efficiencyPoints = routeTiles.reduce((points, { q, r }) => {
        const tile = getTile(state, q, r);
        if (!tile) return points;
        const water = tradeRouteWater(tile);
        const railroad = !!tile.road && !tile.roadPillaged && tile.roadTier === 'railroad';
        const canal = tile.district?.type === 'canal' && tile.district.complete && !tile.district.pillaged;
        return points + (water || railroad || canal ? 2 : 0);
      }, 0);
      const portalPoints = routeTiles.slice(1).reduce((points, { q, r }, index) => {
        const from = getTile(state, routeTiles[index].q, routeTiles[index].r);
        const to = getTile(state, q, r);
        return points + (from && to ? mountainPortalsTraversed(state, from, to) * 15 : 0);
      }, 0);
      const districtGold = 3 + countDistricts('commercialHub', 'harbor') * 3 + Number(districts.has('governmentPlaza')) * 2;
      y.gold += districtGold * Math.min(1, (efficiencyPoints + portalPoints) / routeDistance);
    }
    if (districts.has('entertainmentComplex')) y.food += 1;
    if (districts.has('waterPark')) y.food += 1;
  }
  if (!domestic && state.civs.some((cityState) => cityState.isCityState &&
    ['amsterdam', 'antioch', 'venice'].includes(cityState.civ)
    && hasSuzerainBonus(state, civ.id, cityState.id))) {
    y.gold += state.tiles.filter((tile) => tile.cityId === toCity.id && tile.owner === toCity.owner &&
      !!tile.improvement && !tile.improvementPillaged && RESOURCE_BY_ID[tile.resource ?? '']?.kind === 'luxury').length;
  }
  if (!domestic && state.civs.some((cityState) => cityState.isCityState && cityState.civ === 'samarkand'
    && hasSuzerainBonus(state, civ.id, cityState.id))) {
    y.gold += state.tiles.filter((tile) => tile.cityId === fromCity.id && tile.owner === civ.id &&
      tile.improvement === 'tradingDome' && !tile.improvementPillaged).length;
  }
  if (state.civs.find((target) => target.id === toCity.owner)?.isCityState && state.civs.some((cityState) =>
    cityState.isCityState && cityState.civ === 'kumasi' && hasSuzerainBonus(state, civ.id, cityState.id))) {
    const specialtyDistricts = state.tiles.filter((tile) => tile.cityId === fromCity.id && tile.district?.complete &&
      !['aqueduct', 'bath', 'neighborhood', 'spaceport', 'thanh'].includes(tile.district.type)).length;
    y.culture += specialtyDistricts * 2;
    y.gold += specialtyDistricts;
  }
  if (civ.civ === 'rome') {
    const pathKeys = new Set((routePath ?? [{ q: fromCity.q, r: fromCity.r }, { q: toCity.q, r: toCity.r }])
      .map(({ q, r }) => `${q},${r}`));
    y.gold += state.cities.filter((city) => city.owner === civ.id && city.tradingPostOwners?.includes(civ.id) &&
      pathKeys.has(`${city.q},${city.r}`)).length;
  }
  if (state.civs.some((cityState) => cityState.isCityState && (cityState.civ === 'bandarBrunei' || cityState.civ === 'jakarta')
    && hasSuzerainBonus(state, civ.id, cityState.id))) {
    const pathKeys = new Set((routePath ?? [{ q: fromCity.q, r: fromCity.r }, { q: toCity.q, r: toCity.r }])
      .map(({ q, r }) => `${q},${r}`));
    y.gold += state.cities.filter((city) => city.owner !== civ.id && city.tradingPostOwners?.includes(civ.id)
      && pathKeys.has(`${city.q},${city.r}`)).length;
  }
  y.gold += religiousCommunityRouteGoldBetween(state, civ, fromCity, toCity);
  const routeYieldPct = routeMods.tradeRouteYieldPct ?? 0;
  if (routeYieldPct !== 0) {
    const multiplier = Math.max(0, 1 + routeYieldPct / 100);
    for (const key of Object.keys(y) as Array<keyof typeof y>) y[key] *= multiplier;
  }
  if (!domestic && civ.leaderVariantId === 'tokugawa') {
    for (const key of Object.keys(y) as Array<keyof typeof y>) y[key] *= 0.75;
  }
  if (civ.civ === 'portugal' && !domestic) {
    for (const key of Object.keys(y) as Array<keyof typeof y>) y[key] *= 1.5;
  }
  return { yields: y, turns: routePath ? tradeRouteDuration(state, routePath.length) : 30, domestic };
}

function religiousCommunityRouteGoldBetween(state: GameState, civ: Civ, origin: City, destination: City): number {
  if (!gameHasExpansion(state, 'gatheringStorm') || origin.owner !== civ.id || destination.owner === civ.id) return 0;
  if (!cityFollowerBeliefReligions(state, origin).some((religion) => religion.beliefs.includes('religiousCommunity'))) return 0;
  const holySite = state.tiles.find((tile) => tile.cityId === origin.id
    && tile.district?.complete && !tile.district.pillaged &&
    (tile.district.type === 'holySite' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'holySite'));
  if (!holySite?.district) return 0;
  const activeBuildings = holySite.district.buildings.filter((id) => !holySite.district?.pillagedBuildings?.includes(id));
  return 2 + 2 * activeBuildings.length;
}

/** Religious Community adds Gold when a following Holy Site city sends an international route. */
export function religiousCommunityRouteGold(state: GameState, civ: Civ, route: TradeRoute): number {
  const origin = state.cities.find((city) => city.id === route.fromCity && city.owner === civ.id);
  const destination = state.cities.find((city) => city.id === route.toCity);
  return origin && destination ? religiousCommunityRouteGoldBetween(state, civ, origin, destination) : 0;
}

export function establishTradeRoute(
  state: GameState,
  owner: number,
  fromCityId: number,
  toCityId?: number,
  traderUnitId?: number,
): { ok: boolean; reason?: string; route?: TradeRoute } {
  const civ = getCiv(state, owner);
  if (!civ) return { ok: false, reason: 'Unknown civilization.' };
  const fromCity = state.cities.find((c) => c.id === fromCityId && c.owner === owner);
  if (!fromCity) return { ok: false, reason: 'A Trader must start in one of your cities.' };
  if (civ.tradeRoutes.length >= tradeRouteCapacity(state, civ)) {
    return { ok: false, reason: 'No spare trade route capacity.' };
  }
  const targets = tradeRouteOptions(state, civ, fromCity);
  if (targets.length === 0) return { ok: false, reason: 'No valid trade route destinations.' };
  let target = toCityId === undefined ? undefined : targets.find((option) => option.city.id === toCityId);
  if (!target) {
    // Prefer foreign routes for their extra yields, then the largest city.
    targets.sort((a, b) => {
      const fa = a.city.owner === owner ? 0 : 1;
      const fb = b.city.owner === owner ? 0 : 1;
      if (fa !== fb) return fb - fa;
      return b.city.pop - a.city.pop;
    });
    target = targets[0];
  }
  const toCity = target.city;
  const tiles = target.path;
  const routePath = tiles.map(({ q, r }) => ({ q, r }));
  const calc = routeYields(state, civ, fromCity, toCity, routePath);
  const route: TradeRoute = {
    id: state.nextTradeRouteId++,
    owner,
    traderUnitId,
    fromCity: fromCity.id,
    toCity: toCity.id,
    path: routePath,
    pathIndex: 0,
    pathDirection: 1,
    elapsedTurns: 0,
    turnsLeft: calc.turns,
    yields: calc.yields,
  };
  route.turnsLeft = estimatedRouteTurnsLeft(state, route);
  if (civ.civ === 'mongolia') {
    establishTradingPost(state, civ, toCity);
  }
  civ.tradeRoutes.push(route);
  if (toCity.owner !== civ.id) progressCityStateQuests(state, civ.id, 'sendTradeRoute', undefined, toCity.owner);
  triggerBoost(state, civ.id, 'tradeRouteEstablished');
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
      const from = state.cities.find((c) => c.id === route.fromCity);
      const to = state.cities.find((c) => c.id === route.toCity);
      const trader = route.traderUnitId === undefined
        ? undefined
        : state.units.find((unit) => unit.id === route.traderUnitId);
      const traderLost = route.traderUnitId !== undefined && !trader;
      let routeCompleted = false;
      if (!traderLost && trader && route.path && route.path.length > 1) {
        const last = route.path.length - 1;
        let index = Math.max(0, Math.min(last, route.pathIndex ?? 0));
        let direction = route.pathDirection ?? 1;
        index += direction;
        if (index >= last) { index = last; direction = -1; }
        if (index <= 0) {
          index = 0;
          if ((route.elapsedTurns ?? 0) + 1 >= tradeRouteMinimumDuration(state)) routeCompleted = true;
          else direction = 1;
        }
        route.pathIndex = index;
        route.pathDirection = direction;
        route.elapsedTurns = (route.elapsedTurns ?? 0) + 1;
        const step = route.path[index];
        trader.q = step.q;
        trader.r = step.r;
        trader.moves = 0;
        claimCreeTraderTile(state, civ, trader.type, step.q, step.r);
        const tile = getTile(state, step.q, step.r);
        if (tile) layRoadForCiv(state, tile, civ);
      } else {
        route.turnsLeft -= 1;
      }
      if (route.path?.length) route.turnsLeft = estimatedRouteTurnsLeft(state, route);
      if (from && to && from.owner === civ.id) route.yields = routeYields(state, civ, from, to, route.path).yields;
      if (routeCompleted || traderLost || route.turnsLeft <= 0 || !from || !to || from.owner !== civ.id) {
        if (routeCompleted && from?.owner === civ.id && to) {
          if (normalAgeDedicationApplies(civ, 'reformCoinage')) {
            addEraScore(state, civ, 1, 'Completed a Trade Route for Reform the Coinage');
          }
          for (const city of [from, to]) {
            establishTradingPost(state, civ, city);
          }
        }
        civ.tradeRoutes.splice(i, 1);
        if (trader && trader.tradeRouteId === route.id) {
          trader.tradeRouteId = undefined;
          trader.destination = undefined;
          trader.moves = 0;
        }
        if (civ.isHuman && (routeCompleted || route.turnsLeft <= 0)) {
          state.notifications.push({
            id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
            text: `Trade route from ${from?.name ?? 'a lost city'} has ended.`, type: 'gold',
            ...(routeCompleted && trader ? { traderUnitId: trader.id } : {}),
          });
        }
      }
    }
  }
}

export function tradeSummary(state: GameState, civ: Civ): { capacity: number; active: number; gold: number } {
  let gold = 0;
  for (const r of civ.tradeRoutes) {
    const from = state.cities.find((city) => city.id === r.fromCity);
    const to = state.cities.find((city) => city.id === r.toCity);
    const yields = from && to ? routeYields(state, civ, from, to, r.path).yields : r.yields;
    gold += yields.gold;
  }
  return { capacity: tradeRouteCapacity(state, civ), active: civ.tradeRoutes.length, gold };
}

export function domesticRouteBonus(state: GameState, civ: Civ, city: City): { food: number; production: number } {
  let food = 0;
  let production = 0;
  for (const r of civ.tradeRoutes) {
    if (r.fromCity !== city.id) continue;
    food += r.yields.food;
    production += r.yields.production;
  }
  return { food, production };
}
