import { baseGovernmentLegacyPct, hasActivePolicy, hasActiveGovernment, hasGovernmentEffect } from './government';
import type { AllianceType, Civ, Diplomacy, GameState } from './types';
import { activeAllianceAgreements, allianceAgreement, allianceAgreements, clearAllianceAgreements, hasActiveAlliance, setAllianceAgreement } from './alliances';
import { eraIndex } from './types';
import { computeVisibility, getCiv, getTile, hasCivic, shareAllianceVisibility } from './map';
import { hexDistance } from './hex';
import { addEraScore } from './research';
import { CIV_BY_ID } from './data/civs';
import { CITY_STATE_BY_ID } from './data/cityStates';
import { GOVERNMENT_BY_ID } from './data/governments';
import { civMods, getSuzerain } from './mods';
import { gameSpeedCostMultiplier } from './speed';
import { grantAllianceTechBoost, triggerBoost } from './boosts';
import { UNIT_BY_ID } from './data/units';
import { BUILDING_BY_ID } from './data/buildings';
import { expandCityStateBordersForEnvoys } from './borders';
import { gameHasExpansion } from './ruleset';
import { effectiveEnvoyCount, envoyAssignmentMultiplier } from './governors';
import { hasIbrahimForeignCapitalPromotion } from './governors';
import { assignCityStateQuest, cancelCityStateQuest, refreshCityStateQuests } from './cityStateQuests';
import { reduceWarWearinessForPeace } from './warWeariness';
import { hasAgeDedication } from './dedications';
import { processLuxuryResourceDeals } from './luxuryDeals';
import { religionById } from './religion';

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

/** Diplomatic Visibility sources currently represented by the Base Game implementation. */
export function diplomaticVisibilityLevel(state: GameState, civ: Civ, otherId: number): number {
  const relation = civ.diplomacy[otherId];
  if (!relation?.met) return 0;
  const printing = civ.techs.includes('printing') ? 1 : 0;
  const blackQueen = civ.civ === 'france' && civ.leader === 'Catherine de Medici' &&
    civ.leaderVariantId !== 'catherineMagnificence' ? 1 : 0;
  const activeTradeRoute = civ.tradeRoutes.some((route) =>
    state.cities.find((city) => city.id === route.toCity)?.owner === otherId);
  const mongolianTradingPost = civ.civ === 'mongolia' && state.cities.some((city) =>
    city.owner === otherId && city.tradingPostOwners?.includes(civ.id));
  // Access levels run from None (0) through Top Secret (4). Keep the stored
  // source tally from exceeding the final level: combat consumes this value
  // directly, while the UI label is independently clamped for display.
  return Math.min(4, printing + blackQueen + Number(activeTradeRoute) + Number(mongolianTradingPost) +
    (relation.spyVisibilityLevel ?? 0));
}

export function diplomaticVisibilityName(level: number): string {
  return ['None', 'Limited', 'Open', 'Secret', 'Top Secret'][Math.max(0, Math.min(4, Math.floor(level)))] ?? 'None';
}

/** Religion followed by a majority of a civilization's cities, if one exists. */
function civilizationMajorityReligion(state: GameState, civId: number): number | null {
  const cities = state.cities.filter((candidate) => candidate.owner === civId);
  if (!cities.length) return null;
  const counts = new Map<number, number>();
  for (const city of cities) {
    if (city.religion !== null) counts.set(city.religion, (counts.get(city.religion) ?? 0) + 1);
  }
  for (const [religionId, count] of counts) {
    if (count > cities.length / 2) return religionId;
  }
  return null;
}

/** Form a Gathering Storm Alliance after both major civilizations are friends and know Civil Service. */
export function formAlliance(state: GameState, aId: number, bId: number, type: AllianceType): { ok: boolean; reason?: string } {
  const a = getCiv(state, aId);
  const b = getCiv(state, bId);
  if (!a || !b || !a.alive || !b.alive || a.isCityState || b.isCityState || aId === bId) {
    return { ok: false, reason: 'Alliances require two living major civilizations.' };
  }
  const da = ensureDiplomacy(a, bId);
  const db = ensureDiplomacy(b, aId);
  if (!da.met || !db.met) return { ok: false, reason: 'You have not met this civilization.' };
  if (da.war || db.war) return { ok: false, reason: 'Cannot form an Alliance during war.' };
  if (!da.friendship || !db.friendship) return { ok: false, reason: 'Both civilizations must be declared friends.' };
  if (!hasCivic(a, 'civilService') || !hasCivic(b, 'civilService')) {
    return { ok: false, reason: 'Both civilizations need the Civil Service civic.' };
  }
  if (hasActiveAlliance(da, type)) return { ok: false, reason: `A ${type} Alliance already exists with this civilization.` };
  for (const civ of [a, b]) {
    const occupied = Object.entries(civ.diplomacy).some(([otherId, relation]) => Number(otherId) !== (civ.id === a.id ? b.id : a.id) &&
      hasActiveAlliance(relation, type));
    if (occupied) return { ok: false, reason: `You already have a ${type} Alliance.` };
  }
  const duration = Math.round(30 * gameSpeedCostMultiplier(state.gameSpeed));
  const previousA = allianceAgreement(da, type);
  const previousB = allianceAgreement(db, type);
  const points = Math.max(previousA?.points ?? 0, previousB?.points ?? 0);
  const level = points >= 240 * gameSpeedCostMultiplier(state.gameSpeed) ? 3
    : points >= 80 * gameSpeedCostMultiplier(state.gameSpeed) ? 2 : 1;
  const agreement = { turns: duration, points, level: level as 1 | 2 | 3, researchTurns: 0 };
  setAllianceAgreement(da, type, { ...agreement });
  setAllianceAgreement(db, type, { ...agreement });
  da.friendshipTurns = db.friendshipTurns = Math.max(da.friendshipTurns ?? 0, duration);
  // Alliances grant mutual Open Borders for their full duration.
  da.openBorders = db.openBorders = true;
  da.openBordersTurns = db.openBordersTurns = duration;
  if (type === 'military' && agreement.level >= 2) {
    computeVisibility(state, a.id);
    computeVisibility(state, b.id);
    shareAllianceVisibility(state);
  }
  if (a.isHuman || b.isHuman) {
    const human = a.isHuman ? a : b;
    const other = a.isHuman ? b : a;
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: human.id,
      text: `You formed a ${type[0].toUpperCase()}${type.slice(1)} Alliance with ${other.leader}.`, type: 'diplo',
    });
  }
  triggerBoost(state, a.id, 'alliance');
  triggerBoost(state, b.id, 'alliance');
  if (agreement.level >= 2) {
    triggerBoost(state, a.id, 'allianceLevel:2');
    triggerBoost(state, b.id, 'allianceLevel:2');
  }
  return { ok: true };
}

export function allianceLevel(diplomacy: Diplomacy | undefined): number {
  return activeAllianceAgreements(diplomacy).reduce((highest, [, agreement]) => Math.max(highest, agreement.level), 0);
}

/** Adds or removes a pairwise grievance balance; positive means the victim has grievances against the transgressor. */
export function adjustGrievances(
  state: GameState, victimId: number, transgressorId: number, amount: number, shareWithDeclaredFriends = false,
): void {
  const victim = getCiv(state, victimId);
  const transgressor = getCiv(state, transgressorId);
  if (!victim || !transgressor || victimId === transgressorId || !Number.isFinite(amount)) return;
  const adjustPair = (againstId: number, byId: number, delta: number): void => {
    const against = getCiv(state, againstId);
    const by = getCiv(state, byId);
    if (!against || !by || againstId === byId) return;
    const againstView = ensureDiplomacy(against, byId);
    const byView = ensureDiplomacy(by, againstId);
    againstView.grievanceBalance = (againstView.grievanceBalance ?? 0) + delta;
    byView.grievanceBalance = -againstView.grievanceBalance;
  };
  adjustPair(victimId, transgressorId, amount);
  if (!shareWithDeclaredFriends || amount === 0 || victim.isCityState) return;
  // GS shares transgressions at 50% with the victim's active allies and 25%
  // with declared friends. Alliance and friendship are mutually exclusive for
  // this calculation: an ally receives the larger share once.
  for (const friend of state.civs) {
    if (friend.id === victimId || friend.id === transgressorId || friend.isCityState || !friend.alive) continue;
    if (!friend.diplomacy[transgressorId]?.met) continue;
    const spillover = hasActiveAlliance(victim.diplomacy[friend.id]) ? 0.5
      : victim.diplomacy[friend.id]?.friendship ? 0.25 : 0;
    if (spillover) adjustPair(friend.id, transgressorId, amount * spillover);
  }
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

function cancelTradeRoutesBetween(state: GameState, aId: number, bId: number): void {
  for (const [ownerId, targetId] of [[aId, bId], [bId, aId]] as const) {
    const owner = getCiv(state, ownerId);
    if (!owner) continue;
    owner.tradeRoutes = owner.tradeRoutes.filter((route) => {
      const destination = state.cities.find((city) => city.id === route.toCity);
      if (destination?.owner !== targetId) return true;
      const trader = route.traderUnitId === undefined
        ? undefined
        : state.units.find((unit) => unit.id === route.traderUnitId && unit.owner === ownerId);
      const origin = state.cities.find((city) => city.id === route.fromCity && city.owner === ownerId);
      if (trader) {
        if (origin) {
          trader.q = origin.q;
          trader.r = origin.r;
        }
        trader.tradeRouteId = undefined;
        trader.destination = undefined;
        trader.moves = 0;
        trader.movedThisTurn = true;
        trader.hasMovedThisTurn = true;
        trader.tradeRouteLockedUntilNextTurn = true;
      }
      return false;
    });
  }
}

/** Alliances include a defensive pact; bring the attacked side's alliance network into the war. */
function joinDefensiveAllianceWars(state: GameState, attackerId: number, defenderId: number): void {
  const attacker = getCiv(state, attackerId);
  if (!attacker) return;
  const queued = [defenderId];
  const joined = new Set([attackerId, defenderId]);
  while (queued.length) {
    const defendingId = queued.shift()!;
    const defendingCiv = getCiv(state, defendingId);
    if (!defendingCiv) continue;
    for (const ally of state.civs) {
      if (!ally.alive || ally.isCityState || joined.has(ally.id)) continue;
      const pact = defendingCiv.diplomacy[ally.id];
      if (!hasActiveAlliance(pact)) continue;
      const defenderView = ensureDiplomacy(ally, attackerId);
      const attackerView = ensureDiplomacy(attacker, ally.id);
      if (defenderView.war || attackerView.war) {
        defenderView.met = attackerView.met = true;
        defenderView.war = attackerView.war = true;
        joined.add(ally.id);
        queued.push(ally.id);
        continue;
      }
      if (!defenderView.war && !attackerView.war) {
        defenderView.met = attackerView.met = true;
        defenderView.war = attackerView.war = true;
        defenderView.warTurns = attackerView.warTurns = 0;
        defenderView.warDeclaredBy = attackerView.warDeclaredBy = attackerId;
        defenderView.warBySuzerainty = attackerView.warBySuzerainty = false;
        defenderView.peaceTurns = attackerView.peaceTurns = 0;
        defenderView.friendship = attackerView.friendship = false;
        delete defenderView.friendshipTurns;
        delete attackerView.friendshipTurns;
        defenderView.openBorders = attackerView.openBorders = false;
        delete defenderView.openBordersTurns;
        delete attackerView.openBordersTurns;
        clearAllianceAgreements(defenderView);
        clearAllianceAgreements(attackerView);
        cancelTradeRoutesBetween(state, attackerId, ally.id);
        // A defensive pact makes this an automatic declaration of war against
        // the attacker. It must trigger leader abilities that listen for a
        // declaration received, including John Curtin's Citadel of Civilization.
        if (ally.civ === 'australia' && ally.leader === 'John Curtin') {
          ally.flags['australiaProductionBoostTurnsRemaining'] = 10;
        }
        joined.add(ally.id);
        queued.push(ally.id);
        if (ally.isHuman) state.notifications.push({
          id: state.nextNotificationId++, turn: state.turn, civ: ally.id,
          text: `Your Alliance with ${defendingCiv.leader} brings you into a defensive war against ${attacker.leader}.`, type: 'war',
        });
      }
    }
  }
}

/** Keep each City-State's wars aligned with its current Suzerain's wars. */
export function syncSuzerainWars(state: GameState): void {
  const living = state.civs.filter((civ) => civ.alive);
  for (let i = 0; i < living.length; i++) {
    for (let j = i + 1; j < living.length; j++) {
      const a = living[i];
      const b = living[j];
      if (!a.isCityState && !b.isCityState) continue;
      let sourceId: number | undefined;
      let sourceWar: Diplomacy | undefined;
      for (const [cityState, rival] of [[a, b], [b, a]] as const) {
        if (!cityState.isCityState) continue;
        const suzerainId = getSuzerain(state, cityState.id);
        const suzerain = suzerainId === null ? undefined : getCiv(state, suzerainId);
        const war = suzerain?.diplomacy[rival.id];
        if (war?.war) {
          sourceId = war.warDeclaredBy ?? suzerainId ?? undefined;
          sourceWar = war;
          break;
        }
      }

      const da = ensureDiplomacy(a, b.id);
      const db = ensureDiplomacy(b, a.id);
      if (sourceWar) {
        if (!da.war && !db.war) {
          da.met = db.met = true;
          da.war = db.war = true;
          da.warTurns = db.warTurns = 0;
          da.friendship = db.friendship = false;
          da.peaceTurns = db.peaceTurns = 0;
          da.warDeclaredBy = db.warDeclaredBy = sourceId;
          da.warBySuzerainty = db.warBySuzerainty = true;
          cancelTradeRoutesBetween(state, a.id, b.id);
        } else if (da.warBySuzerainty || db.warBySuzerainty) {
          da.war = db.war = true;
          da.met = db.met = true;
          da.warDeclaredBy = db.warDeclaredBy = sourceId;
          da.warBySuzerainty = db.warBySuzerainty = true;
        }
        if (a.isCityState && !b.isCityState) cancelCityStateQuest(b, a.id);
        if (b.isCityState && !a.isCityState) cancelCityStateQuest(a, b.id);
      } else if (da.warBySuzerainty || db.warBySuzerainty) {
        da.war = db.war = false;
        da.warTurns = db.warTurns = 0;
        da.peaceTurns = db.peaceTurns = 10;
        delete da.warDeclaredBy;
        delete db.warDeclaredBy;
        delete da.warBySuzerainty;
        delete db.warBySuzerainty;
      }
    }
  }
  // This Historic Moment belongs to the City-State and can occur only once in
  // its history, no matter how often its allegiance later changes.
  for (const cityState of state.civs) {
    if (!cityState.isCityState || !cityState.alive || cityState.cityStateHasHadSuzerain) continue;
    const suzerainId = getSuzerain(state, cityState.id);
    if (suzerainId === null) continue;
    const suzerain = getCiv(state, suzerainId);
    if (!suzerain || !suzerain.alive || suzerain.isCityState) continue;
    cityState.cityStateHasHadSuzerain = true;
    addEraScore(state, suzerain, 2, `Became the first Suzerain of ${CITY_STATE_BY_ID[cityState.civ]?.name ?? cityState.civ}`);
  }
  syncWarLists(state);
  reconcileCityStateLevies(state);
}

/** Restore a conquered City-State when a civilization liberates its original city. */
export function restoreLiberatedCityState(state: GameState, cityStateId: number, liberatorId: number): number {
  const cityState = getCiv(state, cityStateId);
  const liberator = getCiv(state, liberatorId);
  if (!cityState?.isCityState || !liberator || !liberator.alive || liberator.isCityState) return 0;

  cityState.alive = true;
  // Conquest removes all Envoys. Re-establish diplomatic contact and clear
  // stale wars from the City-State's previous life before its new Suzerain's
  // wars are synchronized below.
  for (const other of state.civs) {
    if (other.id === cityState.id || other.isCityState) continue;
    const cityStateView = ensureDiplomacy(cityState, other.id);
    const otherView = ensureDiplomacy(other, cityState.id);
    cityStateView.war = otherView.war = false;
    cityStateView.warTurns = otherView.warTurns = 0;
    cityStateView.peaceTurns = otherView.peaceTurns = 0;
    delete cityStateView.warDeclaredBy;
    delete otherView.warDeclaredBy;
    delete cityStateView.warBySuzerainty;
    delete otherView.warBySuzerainty;
    if (other.id === liberatorId) cityStateView.met = otherView.met = true;
    delete otherView.cityStateQuest;
  }

  // Liberation awards Envoys tied to this City-State. Base Game uses 2 in
  // Ancient, then 3/6/9 by era. Rise & Fall raised the early award to 3 before
  // Medieval; expansions use the shared World Era, while Base Game uses the
  // liberator's individual Era.
  const hasRiseAndFallRules = gameHasExpansion(state, 'riseAndFall');
  const liberationEra = hasRiseAndFallRules ? state.worldEra : liberator.era;
  const era = eraIndex(liberationEra);
  const liberatedEnvoys = era <= (hasRiseAndFallRules ? 2 : 0) ? (hasRiseAndFallRules ? 3 : 2)
    : era <= 2 ? 3 : era <= 4 ? 6 : 9;
  for (const civ of state.civs) delete civ.envoysSent[cityStateId];
  liberator.envoysSent[cityStateId] = liberatedEnvoys;

  const strongestRivalEnvoys = state.civs
    .filter((civ) => civ.alive && !civ.isCityState && civ.id !== liberatorId)
    .reduce((highest, civ) => Math.max(highest, civ.envoysSent[cityStateId] ?? 0), 0);
  expandCityStateBordersForEnvoys(state, cityStateId, 0, liberatedEnvoys, strongestRivalEnvoys);
  syncSuzerainWars(state);
  computeVisibility(state, liberatorId);
  return liberatedEnvoys;
}

function isLevyMilitaryUnit(unitType: string): boolean {
  const def = UNIT_BY_ID[unitType];
  return !!def && ((def.strength ?? 0) > 0 || (def.rangedStrength ?? 0) > 0 || (def.bombardStrength ?? 0) > 0);
}

export function cityStateLevyCost(state: GameState, cityStateId: number, suzerainId?: number): number {
  const baseProduction = state.units
    .filter((unit) => unit.owner === cityStateId && unit.hp > 0 && isLevyMilitaryUnit(unit.type))
    .reduce((total, unit) => total + (UNIT_BY_ID[unit.type]?.cost ?? 0), 0);
  const hasForeignMinistry = suzerainId !== undefined && (
    state.cities.some((city) => city.owner === suzerainId && city.buildings.includes('foreignMinistry') &&
      !city.pillagedBuildings?.includes('foreignMinistry')) ||
    state.tiles.some((tile) => tile.owner === suzerainId && tile.district?.complete && !tile.district.pillaged &&
      tile.district.buildings.includes('foreignMinistry') && !tile.district.pillagedBuildings?.includes('foreignMinistry'))
  );
  const discount = hasForeignMinistry ? BUILDING_BY_ID.foreignMinistry?.levyCostDiscountPct ?? 0 : 0;
  const suzerain = suzerainId === undefined ? undefined : getCiv(state, suzerainId);
  const civilizationDiscount = suzerain?.civ === 'sumeria' ? 50 : 0;
  const leaderDiscount = suzerain?.civ === 'norway' && suzerain.leaderVariantId === 'haraldVarangian' ? 75 : 0;
  return Math.round(baseProduction * gameSpeedCostMultiplier(state.gameSpeed) *
    (1 - discount / 100) * (1 - civilizationDiscount / 100) * (1 - leaderDiscount / 100));
}

export function canLevyCityState(state: GameState, suzerainId: number, cityStateId: number): { ok: boolean; cost: number; reason?: string } {
  const suzerain = getCiv(state, suzerainId);
  const cityState = getCiv(state, cityStateId);
  const cost = cityStateLevyCost(state, cityStateId, suzerainId);
  if (!suzerain || !suzerain.alive || suzerain.isCityState) return { ok: false, cost, reason: 'Only a living major civilization can levy a City-State army.' };
  if (!cityState || !cityState.alive || !cityState.isCityState) return { ok: false, cost, reason: 'That City-State is no longer available.' };
  if (!suzerain.diplomacy[cityStateId]?.met) return { ok: false, cost, reason: 'You must meet this City-State first.' };
  if (cityState.diplomacy[suzerainId]?.war) return { ok: false, cost, reason: 'You cannot levy a City-State while at war with it.' };
  if (getSuzerain(state, cityStateId) !== suzerainId) return { ok: false, cost, reason: 'Only the current Suzerain can levy this army.' };
  if (state.units.some((unit) => unit.hp > 0 && unit.leviedFrom === cityStateId && unit.levyTurnsRemaining !== undefined)) {
    return { ok: false, cost, reason: 'This City-State army is already levied.' };
  }
  if (cost <= 0) return { ok: false, cost, reason: 'This City-State has no military units to levy.' };
  if (suzerain.gold < cost) return { ok: false, cost, reason: `Levying this army costs ${cost} Gold.` };
  return { ok: true, cost };
}

export function levyCityState(state: GameState, suzerainId: number, cityStateId: number): { ok: boolean; reason?: string; cost?: number; count?: number } {
  const legal = canLevyCityState(state, suzerainId, cityStateId);
  if (!legal.ok) return legal;
  const suzerain = getCiv(state, suzerainId)!;
  const army = state.units.filter((unit) => unit.owner === cityStateId && unit.hp > 0 && isLevyMilitaryUnit(unit.type));
  suzerain.gold -= legal.cost;
  for (const unit of army) {
    unit.leviedFrom = cityStateId;
    unit.levyTurnsRemaining = Math.max(1, Math.round(30 * gameSpeedCostMultiplier(state.gameSpeed)));
    unit.owner = suzerainId;
    if (suzerain.civ === 'hungary') {
      unit.maxMoves += 2;
      unit.moves += 2;
    }
  }
  if (suzerain.civ === 'hungary') {
    const previousEnvoys = suzerain.envoysSent[cityStateId] ?? 0;
    const total = previousEnvoys + 2;
    suzerain.envoysSent[cityStateId] = total;
    const strongestRivalEnvoys = state.civs.filter((other) => other.alive && !other.isCityState && other.id !== suzerainId)
      .reduce((highest, other) => Math.max(highest, other.envoysSent[cityStateId] ?? 0), 0);
    expandCityStateBordersForEnvoys(state, cityStateId, previousEnvoys, total, strongestRivalEnvoys);
    if (previousEnvoys === 0) assignCityStateQuest(state, suzerain, cityStateId);
    syncSuzerainWars(state);
    computeVisibility(state, suzerainId);
  }
  const cityStateCity = state.cities.find((city) => city.owner === cityStateId && city.originalCapital) ??
    state.cities.find((city) => city.owner === cityStateId);
  const nearEnemyCity = !!cityStateCity && state.cities.some((city) => city.owner !== suzerainId &&
    city.owner !== cityStateId && suzerain.diplomacy[city.owner]?.war &&
    hexDistance(city.q, city.r, cityStateCity.q, cityStateCity.r) <= 6);
  addEraScore(state, suzerain, nearEnemyCity ? 2 : 1,
    nearEnemyCity ? 'Levied a City-State army near an enemy civilization' : 'Levied a City-State army');
  return { ok: true, cost: legal.cost, count: army.length };
}

/** Return leased units if the lease ends, the Suzerain changes, or it declares war on its City-State. */
export function reconcileCityStateLevies(state: GameState): void {
  for (const unit of state.units) {
    if (unit.leviedFrom === undefined || unit.levyTurnsRemaining === undefined) continue;
    const cityStateId = unit.leviedFrom;
    const suzerainId = unit.owner;
    const suzerain = getCiv(state, suzerainId);
    const cityState = getCiv(state, cityStateId);
    const shouldReturn = !cityState?.alive || getSuzerain(state, cityStateId) !== suzerainId ||
      !!cityState?.diplomacy[suzerainId]?.war || unit.levyTurnsRemaining <= 0;
    if (!shouldReturn) continue;
    unit.owner = cityState?.alive ? cityStateId : -1;
    if (!cityState?.alive) unit.hp = 0;
    if (suzerain?.civ === 'hungary') unit.maxMoves = Math.max(1, unit.maxMoves - 2);
    delete unit.leviedFrom;
    delete unit.levyTurnsRemaining;
    delete unit.destination;
    unit.moves = 0;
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
  let firstDiscoveryEnvoy = false;
  const cityState = ca.isCityState ? ca : cb.isCityState ? cb : undefined;
  const discoverer = ca.isCityState ? cb : ca;
  if (cityState && !discoverer.isCityState && cityState.flags['firstDiscoveredBy'] === undefined) {
    // The first major civilization to establish contact receives an Envoy
    // already assigned to this City-State, not an unassigned Envoy.
    cityState.flags['firstDiscoveredBy'] = discoverer.id;
    const previousEnvoys = discoverer.envoysSent[cityState.id] ?? 0;
    discoverer.envoysSent[cityState.id] = previousEnvoys + envoyAssignmentMultiplier(state, discoverer.id, cityState.id);
    assignCityStateQuest(state, discoverer, cityState.id);
    firstDiscoveryEnvoy = true;
  }
  if (ca.isHuman || cb.isHuman) {
    const human = ca.isHuman ? ca : cb;
    const other = ca.isHuman ? cb : ca;
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: human.id,
      text: `You have met ${other.leader} of ${civDisplayNameSafe(other)}.${firstDiscoveryEnvoy ? ' Your civilization was first to discover this City-State and gains 1 Envoy with it.' : ''}`,
      type: 'diplo',
      meetCiv: other.id,
    });
  }
  if (!ca.isCityState && !cb.isCityState) {
    triggerBoost(state, a, 'meetCiv');
    triggerBoost(state, b, 'meetCiv');
  }
  for (const civ of [ca, cb]) {
    if (civ.isCityState || civ.flags.metAllLivingMajorsMoment) continue;
    const livingMajors = state.civs.filter((other) => other.alive && !other.isCityState);
    if (livingMajors.every((other) => other.id === civ.id || civ.diplomacy[other.id]?.met)) {
      civ.flags.metAllLivingMajorsMoment = 1;
      addEraScore(state, civ, 3, 'Met all living civilizations');
    }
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
export function toggleOpenBorders(state: GameState, aId: number, bId: number, targetMayEnterA = false): { ok: boolean; reason?: string } {
  const a = getCiv(state, aId);
  const b = getCiv(state, bId);
  if (!a || !b || !a.alive || !b.alive || a.isCityState || b.isCityState) return { ok: false, reason: 'Open Borders requires two living major civilizations.' };
  const da = ensureDiplomacy(a, bId);
  const db = ensureDiplomacy(b, aId);
  if (!da.met) return { ok: false, reason: 'You have not met this civilization.' };
  if (da.war || db.war) return { ok: false, reason: 'Cannot open borders during war.' };
  if (hasActiveAlliance(da)) return { ok: false, reason: 'Alliance Open Borders cannot be revoked while an Alliance is active.' };
  if (!hasCivic(a, 'earlyEmpire') || !hasCivic(b, 'earlyEmpire')) return { ok: false, reason: 'Both civilizations need the Early Empire civic.' };
  // The visitor stores the permission to enter the grantor's territory.
  const access = targetMayEnterA ? db : da;
  const grantorOpinion = targetMayEnterA ? a.diplomacy[bId] : b.diplomacy[aId];
  if (access.openBorders) {
    access.openBorders = false;
    delete access.openBordersTurns;
    return { ok: true };
  }
  if (!targetMayEnterA && grantorOpinion?.attitude !== undefined && grantorOpinion.attitude < 0) {
    return { ok: false, reason: 'They refuse while relations are poor.' };
  }
  access.openBorders = true;
  access.openBordersTurns = Math.round(30 * gameSpeedCostMultiplier(state.gameSpeed));
  if (a.isHuman || b.isHuman) {
    const human = a.isHuman ? a : b;
    const other = a.isHuman ? b : a;
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: human.id,
      text: targetMayEnterA
        ? `You granted ${other.leader} of ${civDisplayNameSafe(other)} access to your territory.`
        : `${other.leader} of ${civDisplayNameSafe(other)} granted you access to their territory.`,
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
  const duration = Math.round(30 * gameSpeedCostMultiplier(state.gameSpeed));
  da.tradeTurns = duration;
  db.tradeTurns = duration;
  da.attitude += 6;
  db.attitude += 6;
  if (a.isHuman || b.isHuman) {
    const human = a.isHuman ? a : b;
    const other = a.isHuman ? b : a;
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: human.id,
      text: `Trade agreement signed with ${other.leader} of ${civDisplayNameSafe(other)}. +2 Gold per turn for ${duration} turns.`,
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

export type WarDeclarationType = 'surprise' | 'formal' | 'holy' | 'protectorate' | 'goldenAge' | 'liberation' | 'territorialExpansion';

/** Scotland's Bannockburn grants an early Liberation War against a conqueror
 * of a friend or ally. The standard Casus Belli remains unlocked at Diplomatic
 * Service for other leaders; Robert the Bruce gets it at Defensive Tactics. */
export function canDeclareLiberationWar(state: GameState, civId: number, targetId: number): { ok: boolean; reason?: string } {
  const basic = canDeclareWar(state, civId, targetId, 'liberation');
  if (!basic.ok) return basic;
  const civ = getCiv(state, civId);
  const target = getCiv(state, targetId);
  if (!civ || !target || civ.isCityState || target.isCityState) {
    return { ok: false, reason: 'A Liberation War requires two major civilizations.' };
  }
  if (civ.civ !== 'scotland' || civ.leader !== 'Robert the Bruce') {
    return { ok: false, reason: 'Only Robert the Bruce can use Bannockburn.' };
  }
  if (!hasCivic(civ, 'defensiveTactics')) {
    return { ok: false, reason: 'Bannockburn requires Defensive Tactics.' };
  }
  const hasLiberationTarget = state.cities.some((city) => {
    if (city.owner !== targetId || city.originalOwner === civId || city.originalOwner === targetId) return false;
    const friend = getCiv(state, city.originalOwner);
    if (!friend?.alive || friend.isCityState) return false;
    const relation = civ.diplomacy[friend.id];
    return !!relation?.friendship || activeAllianceAgreements(relation).length > 0;
  });
  if (!hasLiberationTarget) {
    return { ok: false, reason: 'A living friend or ally must have a city conquered by this civilization.' };
  }
  // Bannockburn changes the Civic unlock from Diplomatic Service to
  // Defensive Tactics; the ordinary Liberation War still requires a
  // denunciation and the standard five-turn wait before it can be declared.
  return canDeclareFormalWar(state, civId, targetId);
}

/** Holy War is available at Diplomatic Service against the founder of a Religion that converted one of your cities. */
export function canDeclareHolyWar(state: GameState, civId: number, targetId: number): { ok: boolean; reason?: string } {
  const basic = canDeclareWar(state, civId, targetId, 'formal');
  if (!basic.ok) return basic;
  const civ = getCiv(state, civId);
  const target = getCiv(state, targetId);
  if (!civ || !target || civ.isCityState || target.isCityState) {
    return { ok: false, reason: 'Holy War requires two major civilizations.' };
  }
  if (!hasCivic(civ, 'diplomaticService')) {
    return { ok: false, reason: 'Holy War requires Diplomatic Service.' };
  }
  const convertedCity = state.cities.some((city) => city.owner === civId && city.religion !== null &&
    religionById(state, city.religion)?.founder === targetId);
  if (!convertedCity) {
    return { ok: false, reason: 'Holy War requires this civilization’s Religion to have converted one of your cities.' };
  }
  return canDeclareFormalWar(state, civId, targetId);
}

/** Territorial Expansion is unlocked at Mobilization, or early for Chandragupta at Military Training. */
export function canDeclareTerritorialExpansionWar(state: GameState, civId: number, targetId: number): { ok: boolean; reason?: string } {
  const basic = canDeclareWar(state, civId, targetId, 'formal');
  if (!basic.ok) return basic;
  const civ = getCiv(state, civId);
  const target = getCiv(state, targetId);
  if (!civ || !target || civ.isCityState || target.isCityState) {
    return { ok: false, reason: 'Territorial Expansion War requires two major civilizations.' };
  }
  const chandragupta = civ.civ === 'india' && civ.leaderVariantId === 'chandragupta';
  const requiredCivic = chandragupta ? 'militaryTrainingCivic' : 'mobilization';
  if (!hasCivic(civ, requiredCivic)) {
    return { ok: false, reason: chandragupta
      ? 'Arthashastra requires Military Training.'
      : 'War of Territorial Expansion requires Mobilization.' };
  }
  const ourCities = state.cities.filter((city) => city.owner === civId);
  const targetCities = state.cities.filter((city) => city.owner === targetId);
  const ourNearbyCities = ourCities.filter((city) => targetCities.some((other) =>
    hexDistance(city.q, city.r, other.q, other.r) <= 10));
  const targetNearbyCities = targetCities.filter((city) => ourCities.some((other) =>
    hexDistance(city.q, city.r, other.q, other.r) <= 10));
  if (ourNearbyCities.length < 2 || targetNearbyCities.length < 2) {
    return { ok: false, reason: 'You and this civilization each need two cities within 10 tiles of the other civilization’s cities.' };
  }
  return canDeclareFormalWar(state, civId, targetId);
}

export function canDeclareFormalWar(state: GameState, civId: number, targetId: number): { ok: boolean; reason?: string } {
  const basic = canDeclareWar(state, civId, targetId, 'formal');
  if (!basic.ok) return basic;
  const civ = getCiv(state, civId);
  const target = getCiv(state, targetId);
  if (!civ || !target || civ.isCityState || target.isCityState) {
    return { ok: false, reason: 'Formal War requires two major civilizations.' };
  }
  const d = civ.diplomacy[targetId];
  const denunciationDuration = Math.round(30 * gameSpeedCostMultiplier(state.gameSpeed));
  const requiredWait = Math.round(5 * gameSpeedCostMultiplier(state.gameSpeed));
  const elapsed = d.denounced ? denunciationDuration - (d.denouncedTurns ?? denunciationDuration) : 0;
  if (!d.denounced || elapsed < requiredWait) {
    return { ok: false, reason: 'Formal War is available 5 turns after you denounce this civilization.' };
  }
  return { ok: true };
}

export function canDeclareGoldenAgeWar(state: GameState, civId: number, targetId: number): { ok: boolean; reason?: string } {
  const basic = canDeclareWar(state, civId, targetId, 'goldenAge');
  if (!basic.ok) return basic;
  const civ = getCiv(state, civId);
  const target = getCiv(state, targetId);
  if (!civ || !target || civ.isCityState || target.isCityState) {
    return { ok: false, reason: 'Golden Age War requires two major civilizations.' };
  }
  if (civ.age !== 'golden' || !hasAgeDedication(civ, 'toArms')) {
    return { ok: false, reason: 'Requires a Golden Age with the To Arms! Dedication.' };
  }
  if (!civ.diplomacy[targetId]?.denounced) {
    return { ok: false, reason: 'Denounce this civilization before declaring a Golden Age War.' };
  }
  return { ok: true };
}

export function canDeclareProtectorateWar(state: GameState, civId: number, targetId: number): { ok: boolean; reason?: string } {
  const basic = canDeclareWar(state, civId, targetId, 'protectorate');
  if (!basic.ok) return basic;
  const civ = getCiv(state, civId);
  const target = getCiv(state, targetId);
  if (!civ || !target || civ.isCityState || target.isCityState) {
    return { ok: false, reason: 'Protectorate War requires two major civilizations.' };
  }
  if (!hasCivic(civ, 'defensiveTactics')) return { ok: false, reason: 'Requires Defensive Tactics.' };
  const attackedCityState = state.civs.find((cityState) => cityState.alive && cityState.isCityState &&
    getSuzerain(state, cityState.id) === civId && cityState.diplomacy[targetId]?.war &&
    cityState.diplomacy[targetId]?.warDeclaredBy === targetId && !cityState.diplomacy[targetId]?.warBySuzerainty);
  if (!attackedCityState) return { ok: false, reason: 'A City-State you are Suzerain of must be at war with this civilization.' };
  return { ok: true };
}

export function declareWar(state: GameState, attackerId: number, defenderId: number, type: WarDeclarationType = 'surprise'): boolean {
  if (attackerId === defenderId) return false;
  const attacker = getCiv(state, attackerId);
  const defender = getCiv(state, defenderId);
  if (!attacker || !defender || !attacker.alive || !defender.alive) return false;
  if (type === 'formal' && !canDeclareFormalWar(state, attackerId, defenderId).ok) return false;
  if (type === 'holy' && !canDeclareHolyWar(state, attackerId, defenderId).ok) return false;
  if (type === 'goldenAge' && !canDeclareGoldenAgeWar(state, attackerId, defenderId).ok) return false;
  if (type === 'protectorate' && !canDeclareProtectorateWar(state, attackerId, defenderId).ok) return false;
  if (type === 'liberation' && !canDeclareLiberationWar(state, attackerId, defenderId).ok) return false;
  if (type === 'territorialExpansion' && !canDeclareTerritorialExpansionWar(state, attackerId, defenderId).ok) return false;
  if (type === 'surprise' && !canDeclareWar(state, attackerId, defenderId, type).ok) return false;
  const enkiduGrievanceExemption = attacker.civ === 'sumeria' && state.civs.some((ally) =>
    ally.id !== attackerId && !ally.isCityState && ally.alive &&
    activeAllianceAgreements(attacker.diplomacy[ally.id]).length > 0 && ally.diplomacy[defenderId]?.war);
  const da = ensureDiplomacy(attacker, defenderId);
  const db = ensureDiplomacy(defender, attackerId);
  if (da.war) return false;
  const warStartedWithAlliance = hasActiveAlliance(da);
  da.met = true;
  db.met = true;
  da.war = true;
  db.war = true;
  da.warStartedWithAlliance = db.warStartedWithAlliance = warStartedWithAlliance;
  da.warDeclaredBy = attackerId;
  db.warDeclaredBy = attackerId;
  // Big Stick Policy remembers wars started against City-States generally,
  // or against a major civilization whose capital was on that continent.
  // Keep this history on the aggressor so making peace does not erase it.
  if (defender.isCityState) {
    attacker.flags['bigStickDeclaredWarAgainstCityState'] = 1;
  } else {
    const defenderCapital = state.cities.find((city) => city.owner === defenderId && city.isCapital);
    const defenderContinent = defenderCapital ? getTile(state, defenderCapital.q, defenderCapital.r)?.continent : undefined;
    if (defenderContinent !== undefined) attacker.flags[`bigStickDeclaredWarOnContinent:${defenderContinent}`] = 1;
  }
  if (defender.civ === 'vietnam') {
    defender.flags[`vietnamAgendaDeclaredBy:${attackerId}`] = 1;
  }
  da.warBySuzerainty = false;
  db.warBySuzerainty = false;
  da.warTurns = 0;
  db.warTurns = 0;
  if (type === 'surprise' && !attacker.isCityState && !defender.isCityState) {
    attacker.flags['surpriseWarDeclarations'] = (attacker.flags['surpriseWarDeclarations'] ?? 0) + 1;
    attacker.flags['surpriseWarLastTurn'] = state.turn;
    const targetKey = `surpriseWarTarget:${defenderId}`;
    attacker.flags[targetKey] = (attacker.flags[targetKey] ?? 0) + 1;
    // Backstab Averse reacts to Surprise War declarations generally; the
    // source agenda applies this to the war declarer, not only attacks on a
    // Scythian friend/ally. Store a per-Scythia event for agenda evaluation.
    for (const scythia of state.civs) {
      if (!scythia.alive || scythia.civ !== 'scythia' || scythia.id === attackerId) continue;
      const agendaKey = `surpriseWarAgainstFriend:${scythia.id}`;
      attacker.flags[agendaKey] = (attacker.flags[agendaKey] ?? 0) + 1;
      attacker.flags[`backstabAverseSurpriseWarTurn:${scythia.id}`] = state.turn;
    }
  }
  da.friendship = false;
  db.friendship = false;
  delete da.friendshipTurns;
  delete db.friendshipTurns;
  clearAllianceAgreements(da);
  clearAllianceAgreements(db);
  da.openBorders = db.openBorders = false;
  delete da.openBordersTurns;
  delete db.openBordersTurns;
  da.peaceTurns = 0;
  db.peaceTurns = 0;
  da.attitude -= 60;
  db.attitude -= 80;
  if (defender.civ === 'australia' && defender.leader === 'John Curtin' && !defender.isCityState) {
    defender.flags['australiaProductionBoostTurnsRemaining'] = 10;
  }
  if (defender.isCityState && !attacker.isCityState) {
    const suzerainId = getSuzerain(state, defenderId);
    for (const observer of state.civs) {
      if (observer.id === attackerId || observer.isCityState || !observer.alive ||
          effectiveEnvoyCount(state, observer.id, defenderId) < 1) continue;
      adjustGrievances(state, observer.id, attackerId, observer.id === suzerainId ? 100 : 50, true);
    }
  }
  const removedEnvoys = defender.isCityState && !attacker.isCityState
    ? attacker.envoysSent[defenderId] ?? 0
    : 0;
  if (defender.isCityState && !attacker.isCityState) {
    // Declaring war directly on a City-State removes the declarer's Envoys.
    attacker.envoysSent[defenderId] = 0;
    cancelCityStateQuest(attacker, defenderId);
  } else if (attacker.isCityState && !defender.isCityState) {
    // A City-State declaration also fails its active quest for the target.
    cancelCityStateQuest(defender, attackerId);
  }
  attacker.flags['declaredWar'] = (attacker.flags['declaredWar'] ?? 0) + 1;
  if (type === 'protectorate') {
    attacker.flags['protectorateWarsDeclared'] = (attacker.flags['protectorateWarsDeclared'] ?? 0) + 1;
  }
  if (!attacker.isCityState && defender.isCityState) {
    attacker.flags['cityStatesAttacked'] = (attacker.flags['cityStatesAttacked'] ?? 0) + 1;
  }
  if (!attacker.isCityState && !defender.isCityState && !enkiduGrievanceExemption) {
    // GS baseline declaration grievances: 150 for Surprise War, 100 for Formal War.
    const cyrusTreatsSurpriseAsFormal = type === 'surprise' && attacker.civ === 'persia' && attacker.leader === 'Cyrus';
    adjustGrievances(state, defenderId, attackerId,
      type === 'formal' || cyrusTreatsSurpriseAsFormal ? 100
        : type === 'holy' ? 50
        : type === 'territorialExpansion' ? 75
        : type === 'goldenAge' ? 25
          : type === 'protectorate' || type === 'liberation' ? 0 : 150, true);
  }
  // Surprise War is distinct from a Formal War declared after a denunciation.
  if (type === 'surprise' && attacker.civ === 'persia' && attacker.leader === 'Cyrus' && !defender.isCityState) {
    attacker.flags['cyrusSurpriseWarTurnsRemaining'] = 10;
    for (const unit of state.units) {
      if (unit.owner !== attackerId) continue;
      unit.maxMoves += 2;
      unit.moves += 2;
    }
  }
  // Casus Belli declarations count toward the civic boost.
  triggerBoost(state, attackerId, type === 'protectorate' || type === 'goldenAge' || type === 'liberation' || type === 'territorialExpansion' ? 'declareWar:casusBelli' : 'declareWar');
  if (type === 'liberation' && attacker.civ === 'scotland' && attacker.leader === 'Robert the Bruce') {
    attacker.flags['bannockburnTurnsRemaining'] = 10;
    // Apply Bannockburn during the declaring turn as well as future turn resets.
    for (const unit of state.units) {
      if (unit.owner !== attackerId) continue;
      unit.maxMoves += 2;
      unit.moves += 2;
    }
  }
  if (type === 'territorialExpansion' && attacker.civ === 'india' && attacker.leaderVariantId === 'chandragupta') {
    attacker.flags['arthashastraTurnsRemaining'] = 10;
    // Apply the turn-one movement immediately; later resets use civMods.
    for (const unit of state.units) {
      if (unit.owner !== attackerId) continue;
      unit.maxMoves += 2;
      unit.moves += 2;
    }
  }
  triggerBoost(state, defenderId, 'warDeclaredOnYou');
  cancelTradeRoutesBetween(state, attackerId, defenderId);
  joinDefensiveAllianceWars(state, attackerId, defenderId);
  syncSuzerainWars(state);
  // Historic agendas such as Gorgo's distinguish civilizations that have
  // participated in war from those that have never fought. Keep this history
  // after peace; item concessions are tracked separately once peace terms exist.
  for (const participant of state.civs) {
    if (participant.isCityState || !participant.alive) continue;
    if (Object.values(participant.diplomacy).some((relation) => relation.war)) {
      participant.flags['warsParticipated'] = 1;
    }
  }
  const humanParties = [attacker, defender].filter((civ) => civ.isHuman);
  for (const human of humanParties) {
    const other = human.id === attacker.id ? defender : attacker;
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: human.id,
      text: human.id === attacker.id
        ? `You have declared war on ${other.leader} of ${other.civ}.${removedEnvoys ? ` Your ${removedEnvoys} Envoy${removedEnvoys === 1 ? '' : 's'} there have been removed.` : ''}`
        : `${other.leader} of ${other.civ} has declared war on you!`,
      type: 'war',
    });
  }
  return true;
}

export function makePeace(state: GameState, aId: number, bId: number, acceptedByHumanId?: number): boolean {
  const a = getCiv(state, aId);
  const b = getCiv(state, bId);
  if (!a || !b) return false;
  const humanParties = [a, b].filter((civ) => civ.isHuman);
  const humanParty = humanParties.find((civ) => civ.id === acceptedByHumanId) ?? humanParties[0];
  // AI diplomacy must offer peace to a human and wait for an explicit player
  // action. Keep this invariant at the mutation boundary so a new call site
  // cannot silently end the player's war again.
  if (humanParty && acceptedByHumanId !== humanParty.id) return false;
  const da = ensureDiplomacy(a, bId);
  const db = ensureDiplomacy(b, aId);
  if (!da.war || !db.war) return false;
  const cityState = a.isCityState ? a : b.isCityState ? b : undefined;
  const opposingCiv = cityState?.id === a.id ? b : a;
  const suzerainId = cityState ? getSuzerain(state, cityState.id) : null;
  if (suzerainId !== null && getCiv(state, suzerainId)?.diplomacy[opposingCiv.id]?.war) return false;
  da.war = false;
  db.war = false;
  delete da.peaceOfferPending;
  delete db.peaceOfferPending;
  delete da.peaceOfferTerms;
  delete db.peaceOfferTerms;
  delete da.peaceOfferDeclinedUntilTurn;
  delete db.peaceOfferDeclinedUntilTurn;
  da.warTurns = 0;
  db.warTurns = 0;
  delete da.warDeclaredBy;
  delete db.warDeclaredBy;
  delete da.warBySuzerainty;
  delete db.warBySuzerainty;
  delete da.warStartedWithAlliance;
  delete db.warStartedWithAlliance;
  da.peaceTurns = 10;
  db.peaceTurns = 10;
  reduceWarWearinessForPeace(state, a, b);
  da.attitude = Math.max(da.attitude, -30);
  db.attitude = Math.max(db.attitude, -30);
  syncSuzerainWars(state);
  if (humanParties.length) {
    for (const human of humanParties) {
      const other = human.id === a.id ? b : a;
      state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: human.id,
        text: `Peace has been made with ${other.leader} of ${other.civ}.`, type: 'diplo',
      });
    }
  }
  return true;
}

/** Reject an AI peace offer without ending the war. */
export function rejectPeaceOffer(state: GameState, humanId: number, otherId: number): boolean {
  const human = getCiv(state, humanId);
  const other = getCiv(state, otherId);
  if (!human?.isHuman || !other || other.isHuman) return false;
  const humanView = ensureDiplomacy(human, otherId);
  const otherView = ensureDiplomacy(other, humanId);
  if (!humanView.war || !humanView.peaceOfferPending) return false;
  delete humanView.peaceOfferPending;
  delete otherView.peaceOfferPending;
  delete humanView.peaceOfferTerms;
  delete otherView.peaceOfferTerms;
  otherView.peaceOfferDeclinedUntilTurn = state.turn + Math.max(5, Math.round(10 * gameSpeedCostMultiplier(state.gameSpeed)));
  return true;
}

export function declareFriendship(state: GameState, aId: number, bId: number): boolean {
  const a = getCiv(state, aId);
  const b = getCiv(state, bId);
  if (!a || !b || !a.alive || !b.alive || a.isCityState || b.isCityState) return false;
  const da = ensureDiplomacy(a, bId);
  const db = ensureDiplomacy(b, aId);
  if (!da.met || !db.met || da.war || db.war || da.denounced || db.denounced || da.denouncedBy || db.denouncedBy) return false;
  if (da.friendship) return false;
  da.friendship = true;
  db.friendship = true;
  da.friendshipTurns = db.friendshipTurns = Math.round(30 * gameSpeedCostMultiplier(state.gameSpeed));
  if (a.civ === 'scythia') b.flags[`backstabAverseFriendTurn:${a.id}`] = state.turn;
  if (b.civ === 'scythia') a.flags[`backstabAverseFriendTurn:${b.id}`] = state.turn;
  if (a.civ === 'sumeria') b.flags[`allyOfEnkiduFriendTurn:${a.id}`] = state.turn;
  if (b.civ === 'sumeria') a.flags[`allyOfEnkiduFriendTurn:${b.id}`] = state.turn;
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
  if (!a || !b || !a.alive || !b.alive || a.isCityState || b.isCityState) return false;
  const da = ensureDiplomacy(a, bId);
  const db = ensureDiplomacy(b, aId);
  if (!da.met || !db.met || da.war || db.war || da.denounced) return false;
  if (hasActiveAlliance(da)) return false;
  da.denounced = true;
  da.denouncedTurns = Math.round(30 * gameSpeedCostMultiplier(state.gameSpeed));
  db.denouncedBy = true;
  db.denouncedByTurns = da.denouncedTurns;
  for (const gilgamesh of state.civs) {
    if (gilgamesh.civ !== 'sumeria' || gilgamesh.id === aId || gilgamesh.id === bId) continue;
    if (gilgamesh.diplomacy[bId]?.friendship) {
      a.flags[`allyOfEnkiduDenouncedFriendTurn:${gilgamesh.id}`] = state.turn;
    }
  }
  da.friendship = false;
  db.friendship = false;
  delete da.friendshipTurns;
  delete db.friendshipTurns;
  da.attitude -= 30;
  db.attitude -= 20;
  // A denunciation is a transgression recorded by its target.
  adjustGrievances(state, bId, aId, 25);
  if (a.isHuman || b.isHuman) {
    const human = a.isHuman ? a : b;
    const other = a.isHuman ? b : a;
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: human.id,
      text: a.isHuman
        ? `You have denounced ${other.leader} of ${other.civ}.`
        : `${other.leader} of ${other.civ} has denounced you.`,
      type: 'diplo',
    });
  }
  return true;
}

export function previewEnvoyAssignment(state: GameState, civId: number, cityStateId: number, count = 1): {
  ok: boolean; reason?: string; total?: number;
} {
  const civ = getCiv(state, civId);
  const cityState = getCiv(state, cityStateId);
  if (!civ || !civ.alive || civ.isCityState) return { ok: false, reason: 'Only a living major civilization can send Envoys.' };
  if (!cityState || !cityState.isCityState || !cityState.alive) return { ok: false, reason: 'Not a living city-state.' };
  const relation = civ.diplomacy[cityStateId];
  if (!relation?.met) return { ok: false, reason: 'You have not discovered this city-state.' };
  if (!Number.isSafeInteger(count) || count <= 0) return { ok: false, reason: 'Envoy count must be a positive whole number.' };
  if (civ.envoys < count) return { ok: false, reason: 'Not enough Envoys.' };
  if (relation.war && relation.warDeclaredBy === civId && !relation.warBySuzerainty) {
    return { ok: false, reason: 'You cannot send Envoys to a City-State you directly declared war on.' };
  }
  const previouslySent = civ.envoysSent[cityStateId] ?? 0;
  const diplomaticLeagueBonus = previouslySent === 0 && hasActivePolicy(civ, 'diplomaticLeague') ? 1 : 0;
  const suzerainId = getSuzerain(state, cityStateId);
  const suzerain = suzerainId === null ? undefined : getCiv(state, suzerainId);
  const containmentBonus = suzerain && suzerain.government !== civ.government && hasActivePolicy(civ, 'containment') ? count : 0;
  const cityStateCities = state.cities.filter((candidate) => candidate.owner === cityStateId);
  // City-State religion is represented per city in this project. Resolve the
  // City-State's displayed/faction religion from its capital when present;
  // fall back to its first surviving city for legacy or capital-less states.
  const city = cityStateCities.find((candidate) => candidate.isCapital) ?? cityStateCities[0];
  const envoyMultiplier = envoyAssignmentMultiplier(state, civId, cityStateId);
  const majorityReligion = civ.civ === 'georgia' ? civilizationMajorityReligion(state, civ.id) : null;
  const georgiaMultiplier = majorityReligion !== null && city?.religion === majorityReligion ? 2 : 1;
  return { ok: true, total: previouslySent + count * envoyMultiplier * georgiaMultiplier + diplomaticLeagueBonus + containmentBonus };
}

export function sendEnvoy(state: GameState, civId: number, cityStateId: number, count = 1): { ok: boolean; reason?: string; suzerain?: boolean } {
  const preview = previewEnvoyAssignment(state, civId, cityStateId, count);
  if (!preview.ok || preview.total === undefined) return { ok: false, reason: preview.reason };
  const civ = getCiv(state, civId)!;
  const cs = getCiv(state, cityStateId)!;
  const d = civ.diplomacy[cityStateId];
  const previouslySent = civ.envoysSent[cityStateId] ?? 0;
  const suzerainIdBeforeSending = getSuzerain(state, cityStateId);
  const wasHostileSuzerainWar = d.war && !!d.warBySuzerainty && suzerainIdBeforeSending !== null && suzerainIdBeforeSending !== civId;
  civ.envoys -= count;
  civ.envoysSent[cityStateId] = preview.total;
  const strongestRivalEnvoys = state.civs
    .filter((other) => other.alive && !other.isCityState && other.id !== civId)
    .reduce((highest, other) => Math.max(highest, other.envoysSent[cityStateId] ?? 0), 0);
  expandCityStateBordersForEnvoys(state, cityStateId, previouslySent, civ.envoysSent[cityStateId], strongestRivalEnvoys);
  if (previouslySent === 0) assignCityStateQuest(state, civ, cityStateId);
  const total = civ.envoysSent[cityStateId];
  syncSuzerainWars(state);
  const suzerain = getSuzerain(state, cityStateId) === civ.id;
  // Envoy placement can both change the Suzerain and expand City-State
  // borders. Refresh both the former and current Suzerain's shared sight now.
  const suzerainIdAfterSending = getSuzerain(state, cityStateId);
  const pacificationFlag = `pacifiedEnemyCityState:${cityStateId}`;
  if (wasHostileSuzerainWar && suzerainIdAfterSending === civId && !civ.diplomacy[cityStateId]?.war && !civ.flags[pacificationFlag]) {
    civ.flags[pacificationFlag] = 1;
    addEraScore(state, civ, 2, `Pacified ${CITY_STATE_BY_ID[cs.civ]?.name ?? cs.civ} by toppling its hostile Suzerain`);
  }
  if (suzerainIdBeforeSending !== null) computeVisibility(state, suzerainIdBeforeSending);
  if (suzerainIdAfterSending !== null && suzerainIdAfterSending !== suzerainIdBeforeSending) {
    computeVisibility(state, suzerainIdAfterSending);
  }
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `${count} Envoy${count === 1 ? '' : 's'} sent to ${CITY_STATE_BY_ID[cs.civ]?.name ?? cs.civ} (${total}).${suzerain && suzerainIdBeforeSending !== civId ? ' You are now its Suzerain!' : ''}`,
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
  if (d.denouncedBy) return 'Denounced by them';
  return attitudeLabel(d.attitude);
}

export function canDeclareWar(state: GameState, civId: number, targetId: number, type: WarDeclarationType = 'surprise'): { ok: boolean; reason?: string } {
  const civ = getCiv(state, civId);
  const target = getCiv(state, targetId);
  if (!civ || !target) return { ok: false, reason: 'Unknown civilization.' };
  if (civ.civ === 'canada' && target.isCityState) return { ok: false, reason: 'Canada cannot declare war on City-States.' };
  if (type === 'surprise' && (civ.civ === 'canada' || target.civ === 'canada')) {
    return { ok: false, reason: 'Canada cannot declare or be targeted by Surprise Wars.' };
  }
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
  if (!civ || !d?.war) return false;
  const target = getCiv(state, targetId);
  if (!target) return false;
  const cityState = civ.isCityState ? civ : target.isCityState ? target : undefined;
  const opposingCiv = cityState?.id === civ.id ? target : civ;
  const suzerainId = cityState ? getSuzerain(state, cityState.id) : null;
  if (suzerainId !== null && getCiv(state, suzerainId)?.diplomacy[opposingCiv.id]?.war) return false;
  return true;
}

export function processDiplomacy(state: GameState): void {
  // GS grievance balances naturally decay toward zero while the pair is at peace.
  // The base rate is 10 per turn in Ancient Era, decreasing by 1 each Era to 2.
  const grievanceDecay = Math.max(2, 10 - eraIndex(state.worldEra));
  for (const city of state.cities) {
    if (!city.originalCapital || city.owner === city.originalOwner || city.owner < 0 || city.occupiedBy === undefined) continue;
    const victim = getCiv(state, city.originalOwner);
    const occupier = getCiv(state, city.owner);
    if (victim?.alive && occupier?.alive && !victim.diplomacy[occupier.id]?.war && !occupier.diplomacy[victim.id]?.war) {
      // Keeping another living civilization's original Capital at peace adds
      // 3 grievances to its grievance balance each turn.
      adjustGrievances(state, victim.id, occupier.id, 3, true);
    }
  }
  for (const civ of state.civs) {
    for (const [rawOtherId, relation] of Object.entries(civ.diplomacy)) {
      const otherId = Number(rawOtherId);
      if (civ.id >= otherId || relation.war || !civ.alive) continue;
      const other = getCiv(state, otherId);
      if (!other?.alive || other.diplomacy[civ.id]?.war) continue;
      const balance = relation.grievanceBalance ?? 0;
      if (balance === 0) continue;
      // Occupation changes the rate at which the grievance holder's balance
      // decays: occupying the grievance holder's capital slows it by 3 per
      // turn; another occupied city slows it by 1. The occupier's own balance
      // against the victim decays faster by the matching amount.
      const victimId = balance > 0 ? civ.id : otherId;
      const occupierId = balance > 0 ? otherId : civ.id;
      const occupiedCities = state.cities.filter((city) =>
        city.owner === occupierId && city.occupiedBy === victimId,
      );
      const occupationModifier = occupiedCities.some((city) => city.originalCapital) ? 3 : occupiedCities.length ? 1 : 0;
      const grievanceTransgressorId = balance > 0 ? otherId : civ.id;
      const ibrahimCapouAghaBonus = hasIbrahimForeignCapitalPromotion(state, grievanceTransgressorId, victimId, 'capouAgha') ? 1 : 0;
      const cyberWarfareBlocksDecay = hasActivePolicy(getCiv(state, grievanceTransgressorId), 'cyberWarfare');
      const decay = cyberWarfareBlocksDecay ? 0 :
        Math.max(0, grievanceDecay + (balance > 0 ? -occupationModifier : occupationModifier) + ibrahimCapouAghaBonus);
      const next = Math.sign(balance) * Math.max(0, Math.abs(balance) - decay);
      relation.grievanceBalance = next;
      ensureDiplomacy(other, civ.id).grievanceBalance = -next;
    }
  }
  for (const unit of state.units) {
    if (unit.levyTurnsRemaining !== undefined) unit.levyTurnsRemaining -= 1;
  }
  // Alliance progress and expiry are pairwise, so process each agreement once.
  for (const civ of state.civs) {
    if (!civ.alive || civ.isCityState) continue;
    for (const [rawOtherId, relation] of Object.entries(civ.diplomacy)) {
      const otherId = Number(rawOtherId);
      if (civ.id >= otherId || !hasActiveAlliance(relation)) continue;
      const other = getCiv(state, otherId);
      if (!other?.alive) continue;
      const reverse = ensureDiplomacy(other, civ.id);
      const outgoing = civ.tradeRoutes.some((route) => state.cities.find((city) => city.id === route.toCity)?.owner === otherId);
      const incoming = other.tradeRoutes.some((route) => state.cities.find((city) => city.id === route.toCity)?.owner === civ.id);
      for (const [type, sourceAgreement] of Object.entries(allianceAgreements(relation)) as Array<[AllianceType, NonNullable<ReturnType<typeof allianceAgreement>>]>) {
        if (sourceAgreement.turns <= 0) continue;
        const otherAgreement = allianceAgreement(reverse, type);
        const agreement = { ...sourceAgreement, turns: sourceAgreement.turns || Math.round(30 * gameSpeedCostMultiplier(state.gameSpeed)) };
        agreement.points = Math.max(agreement.points, otherAgreement?.points ?? 0) + 1;
        if (outgoing) {
          agreement.points += 0.25;
          if (civ.civ === 'egypt' && !civ.leaderVariantId) agreement.points += 0.25;
        }
        if (incoming) agreement.points += 0.25;
        if (hasActivePolicy(civ, 'wisselbanken')) agreement.points += 0.25;
        if (hasActivePolicy(other, 'wisselbanken')) agreement.points += 0.25;
        if (hasGovernmentEffect(civ, 'democracy')) agreement.points += 0.25;
        if (hasGovernmentEffect(other, 'democracy')) agreement.points += 0.25;
        const sumerianCommonWar = (civ.civ === 'sumeria' || other.civ === 'sumeria') &&
          state.civs.some((foe) => foe.id !== civ.id && foe.id !== other.id &&
            civ.diplomacy[foe.id]?.war && other.diplomacy[foe.id]?.war);
        if (sumerianCommonWar) agreement.points += 0.5;
        if (hasIbrahimForeignCapitalPromotion(state, civ.id, otherId, 'khassOdaBashi') ||
            hasIbrahimForeignCapitalPromotion(state, otherId, civ.id, 'khassOdaBashi')) agreement.points += 0.5;
        // Standard speed thresholds are 80 points to Level 2 and 160 additional to Level 3.
        agreement.level = agreement.points >= 240 * gameSpeedCostMultiplier(state.gameSpeed) ? 3
          : agreement.points >= 80 * gameSpeedCostMultiplier(state.gameSpeed) ? 2 : 1;
        if (type === 'research' && agreement.level >= 2) {
          const boostInterval = Math.round(30 * gameSpeedCostMultiplier(state.gameSpeed));
          agreement.researchTurns += 1;
          if (agreement.researchTurns >= boostInterval) {
            grantAllianceTechBoost(state, civ, other);
            grantAllianceTechBoost(state, other, civ);
            agreement.researchTurns = 0;
          }
        }
        agreement.turns -= 1;
        setAllianceAgreement(relation, type, { ...agreement });
        setAllianceAgreement(reverse, type, { ...agreement });
      }
    }
  }
  for (const civ of state.civs) {
    if (civ.civ === 'vietnam' && civ.alive) {
      for (const [rawOtherId, relation] of Object.entries(civ.diplomacy)) {
        const otherId = Number(rawOtherId);
        if (!relation.war || relation.warBySuzerainty || relation.warStartedWithAlliance === undefined ||
            relation.warDeclaredBy !== otherId) continue;
        const durationKey = `vietnamAgendaWarTurns:${otherId}`;
        civ.flags[durationKey] = (civ.flags[durationKey] ?? 0) + 1;
      }
    }
    refreshCityStateQuests(state, civ);
    if ((civ.flags['cyrusSurpriseWarTurnsRemaining'] ?? 0) > 0) {
      civ.flags['cyrusSurpriseWarTurnsRemaining'] -= 1;
      if (civ.flags['cyrusSurpriseWarTurnsRemaining'] <= 0) delete civ.flags['cyrusSurpriseWarTurnsRemaining'];
    }
    if ((civ.flags['bannockburnTurnsRemaining'] ?? 0) > 0) {
      civ.flags['bannockburnTurnsRemaining'] -= 1;
      if (civ.flags['bannockburnTurnsRemaining'] <= 0) delete civ.flags['bannockburnTurnsRemaining'];
    }
    if ((civ.flags['arthashastraTurnsRemaining'] ?? 0) > 0) {
      civ.flags['arthashastraTurnsRemaining'] -= 1;
      if (civ.flags['arthashastraTurnsRemaining'] <= 0) delete civ.flags['arthashastraTurnsRemaining'];
    }
    if (civ.alive && !civ.isCityState && (civ.anarchyTurnsRemaining ?? 0) <= 0) {
      const government = GOVERNMENT_BY_ID[civ.government ?? 'chiefdom'];
      const allianceEnvoyPoints = Object.entries(civ.diplomacy).reduce((sum, [allyId, relation]) => {
        const ally = getCiv(state, Number(allyId));
        const agreement = allianceAgreement(relation, 'economic');
        if (!ally?.alive || !agreement || agreement.turns <= 0 || agreement.level < 2) return sum;
        return sum + state.civs.filter((cityState) => cityState.isCityState && cityState.alive &&
          getSuzerain(state, cityState.id) === ally.id).length;
      }, 0);
      const diplomaticQuarterInfluence = state.cities
        .filter((city) => city.owner === civ.id)
        .reduce((total, city) => {
          total += ['consulate', 'chancery'].reduce((sum, buildingId) => {
            if (city.buildings.includes(buildingId) && !city.pillagedBuildings?.includes(buildingId)) {
              return sum + (buildingId === 'consulate' ? 2 : 3);
            }
            return sum;
          }, 0);
          return total + state.tiles
            .filter((tile) => tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged)
            .reduce((districtTotal, tile) => districtTotal + ['consulate', 'chancery'].reduce((sum, buildingId) =>
              tile.district!.buildings.includes(buildingId) && !tile.district!.pillagedBuildings?.includes(buildingId)
                ? sum + (buildingId === 'consulate' ? 2 : 3) : sum, 0), 0);
        }, 0);
      const baseInfluencePerTurn = (government?.influencePointsPerTurn ?? 1) +
        (civMods(state, civ).influencePoints ?? 0) + allianceEnvoyPoints + diplomaticQuarterInfluence;
      // Expansion Monarchy increases Influence Points from all sources;
      // Base Game instead accumulates its legacy percentage over tenure.
      const monarchyMultiplier = gameHasExpansion(state, 'riseAndFall')
        ? (hasActiveGovernment(civ, 'monarchy') ? 1.5 : 1)
        : 1 + baseGovernmentLegacyPct(state, civ, 'monarchy', 20, 10) / 100;
      const pointsPerTurn = baseInfluencePerTurn * monarchyMultiplier;
      const threshold = (government?.influencePointsThreshold ?? 100) * gameSpeedCostMultiplier(state.gameSpeed);
      const tokensPerThreshold = government?.influenceTokensPerThreshold ?? 1;
      civ.influencePoints += Math.max(0, pointsPerTurn);
      let earned = 0;
      while (threshold > 0 && civ.influencePoints >= threshold) {
        civ.influencePoints -= threshold;
        civ.envoys += tokensPerThreshold;
        earned += tokensPerThreshold;
      }
      if (earned > 0 && civ.isHuman) {
        state.notifications.push({
          id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
          text: `Influence accumulated: you gained ${earned} Envoy${earned === 1 ? '' : 's'}.`, type: 'diplo',
        });
      }
    }
    for (const [id, d] of Object.entries(civ.diplomacy)) {
      if (d.openBorders) {
        d.openBordersTurns ??= Math.round(30 * gameSpeedCostMultiplier(state.gameSpeed));
        d.openBordersTurns -= 1;
        if (d.openBordersTurns <= 0) {
          d.openBorders = false;
          delete d.openBordersTurns;
        }
      }
      if (d.friendship) {
        // Legacy saves have a friendship flag without a remaining-duration field.
        d.friendshipTurns ??= Math.round(30 * gameSpeedCostMultiplier(state.gameSpeed));
        d.friendshipTurns -= 1;
        if (d.friendshipTurns <= 0) {
          d.friendship = false;
          delete d.friendshipTurns;
        }
      }
      if (d.denounced) {
        d.denouncedTurns ??= Math.round(30 * gameSpeedCostMultiplier(state.gameSpeed));
        d.denouncedTurns -= 1;
        if (d.denouncedTurns <= 0) {
          d.denounced = false;
          delete d.denouncedTurns;
        }
      }
      if (d.denouncedBy) {
        d.denouncedByTurns ??= Math.round(30 * gameSpeedCostMultiplier(state.gameSpeed));
        d.denouncedByTurns -= 1;
        if (d.denouncedByTurns <= 0) {
          d.denouncedBy = false;
          delete d.denouncedByTurns;
        }
      }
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
  const liveGoldDeals = state.goldPerTurnDeals ?? [];
  state.goldPerTurnDeals = liveGoldDeals.filter((deal) => {
    const seller = getCiv(state, deal.sellerId);
    const buyer = getCiv(state, deal.buyerId);
    const relation = seller?.diplomacy[deal.buyerId];
    if (!seller?.alive || !buyer?.alive || relation?.war) return false;
    deal.turnsRemaining -= 1;
    return deal.turnsRemaining > 0;
  });
  const resourceAccessDeals = state.strategicResourceAccessDeals ?? [];
  state.strategicResourceAccessDeals = resourceAccessDeals.filter((deal) => {
    const seller = getCiv(state, deal.sellerId);
    const buyer = getCiv(state, deal.buyerId);
    if (!seller?.alive || !buyer?.alive || seller.diplomacy[buyer.id]?.war) return false;
    deal.turnsRemaining -= 1;
    return deal.turnsRemaining > 0;
  });
  processLuxuryResourceDeals(state);
  reconcileCityStateLevies(state);
  syncWarLists(state);
}

export function suzerainOf(state: GameState, cityStateId: number): number | null {
  return getSuzerain(state, cityStateId);
}
