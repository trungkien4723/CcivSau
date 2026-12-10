import { createGame, civDisplayName } from '../src/game/state';
import { aiVictoryGoalScores, desiredAICityCount, resourceTradeNeed, resourceTradeNeeds, type AIPeaceObservation, type AITradeObservation, type AIUnitTurnObservation } from '../src/game/ai';
import { endTurn } from '../src/game/turn';
import { domesticTourists, visitingTourists, visitingTouristsFrom, victoryProgress } from '../src/game/victory';
import { cityBuildings, cityStats, civYields } from '../src/game/yields';
import { civicCost, techCost } from '../src/game/research';
import { availableUnitsForCiv, bestSettleSpot, canFoundCity, captureCity, productionCost, unitBuildBlocker } from '../src/game/cities';
import { canEnterTile, findPath, findPathToAdjacent, getTile, reachableTiles, tileNeighbors, tileMovementCost, movementCostForTurnStep } from '../src/game/map';
import { tileKey, type SelectableVictoryType } from '../src/game/types';
import { declareWar, ensureDiplomacy } from '../src/game/diplomacy';
import { UNIT_BY_ID } from '../src/game/data/units';
import { BUILDING_BY_ID } from '../src/game/data/buildings';
import { CIV_BY_ID } from '../src/game/data/civs';
import { bestAttackOption, civFieldStrengthEstimate } from '../src/game/combat';
import { canHarvestFeature, validImprovementsForTile } from '../src/game/units';
import { strategicResourceAccessCount, strategicResourceTargetForUnit } from '../src/game/resources';
import { acceptTradeOfferAction, rejectTradeOfferAction } from '../src/game/actions';
import { tradeRouteCapacity, tradeRouteOptions } from '../src/game/trade';
import { RESOURCE_BY_ID, resourceImprovementForTile } from '../src/game/data/terrain';
import { DISTRICT_BY_ID } from '../src/game/data/districts';
import { unlockedPolicies } from '../src/game/politics';
import { spawnUnit } from '../src/game/spawn';

const args = process.argv.slice(2);
const [seedArg = '12345', civArg = '6', cityStateArg = '6', turnsArg = '100'] = args;
// Permit the common no-custom-map form `... <turns> <difficulty>` as well as
// the explicit `<turns> <width> <height> <difficulty>` form. Treating the
// difficulty token as a width silently created invalid zero-turn benchmarks.
const compactDifficulty = args[4] && !Number.isFinite(Number(args[4])) ? args[4] : undefined;
const dominationOnly = args.includes('domination-only');
const victoryOnlyArg = args.find((arg) => arg.startsWith('victory-only='))?.slice('victory-only='.length);
const victoryOnly = victoryOnlyArg && ['domination', 'science', 'culture', 'religion', 'diplomatic', 'score']
  .includes(victoryOnlyArg) ? victoryOnlyArg as SelectableVictoryType : undefined;
if (victoryOnlyArg && !victoryOnly) throw new Error(`Unknown victory type: ${victoryOnlyArg}`);
const aiRoster = args.find((arg) => arg.startsWith('ai-roster='))?.slice('ai-roster='.length)
  .split(',').filter(Boolean);
const warStressEnabled = args.includes('war-stress');
const peaceCityStressEnabled = args.includes('peace-city-stress');
const warRallyStressEnabled = args.includes('war-rally-stress');
const cityAssaultStressEnabled = args.includes('city-assault-stress');
const dominationCampaignTraceEnabled = args.includes('domination-campaign-trace');
const warRallyDiagnosticsEnabled = args.includes('war-rally-diagnostics');
const disableCultureTheaterPlan = args.includes('no-culture-theater-priority');
const expansionDiagnosticsEnabled = args.includes('expansion-diagnostics');
const settlementDiagnosticsEnabled = args.includes('settlement-site-diagnostics');
const researchDiagnosticsEnabled = args.includes('research-diagnostics');
const disableAISettlerEscort = args.includes('no-settler-escort');
const aiTradeStressGSEnabled = args.includes('ai-trade-stress-gs');
const aiTradePartialStressEnabled = args.includes('ai-trade-partial-stress');
const aiTradeMultiNeedStressEnabled = args.includes('ai-trade-multi-need-stress');
const aiTradeHumanBuyerEnabled = args.includes('ai-trade-human-buyer');
const aiTradeHumanSellerEnabled = args.includes('ai-trade-human-seller');
const aiTradeHumanDecision = args.includes('ai-trade-human-accept') ? 'accept'
  : args.includes('ai-trade-human-reject') ? 'reject' : undefined;
const aiTradeStressEnabled = args.includes('ai-trade-stress') || aiTradeStressGSEnabled ||
  aiTradePartialStressEnabled || aiTradeMultiNeedStressEnabled || aiTradeHumanBuyerEnabled || aiTradeHumanSellerEnabled;
const widthArg = compactDifficulty ? undefined : args[4];
const heightArg = compactDifficulty ? undefined : args[5];
const difficulty = (compactDifficulty ?? args[6] ?? 'prince');
const seeds = seedArg.split(',').map(Number).filter(Number.isFinite);
const options = {
  civCount: Number(civArg), cityStateCount: Number(cityStateArg),
  turns: Number(turnsArg), difficulty,
  ...(widthArg ? { width: Number(widthArg) } : {}),
  ...(heightArg ? { height: Number(heightArg) } : {}),
};
if (!Number.isInteger(options.civCount) || options.civCount < 1 ||
    !Number.isInteger(options.cityStateCount) || options.cityStateCount < 0 ||
    !Number.isInteger(options.turns) || options.turns < 1 ||
    (options.width !== undefined && (!Number.isFinite(options.width) || options.width < 8)) ||
    (options.height !== undefined && (!Number.isFinite(options.height) || options.height < 8))) {
  throw new Error('Invalid benchmark dimensions or game counts.');
}

type UnitActionSnapshot = {
  q: number; r: number; hp: number; charges: number; fortified: number; sleeping: boolean; alerting: boolean;
  hasAttacked: boolean; attacks: number; tradeRouteId: number | null; destination: string | null; promotions: number;
  type: string; moves: number; legalMove: boolean; legalAttack: boolean;
};

for (const seed of seeds) {
  const state = createGame({ seed, civCount: options.civCount, cityStateCount: options.cityStateCount,
    difficulty: options.difficulty, width: options.width, height: options.height,
    ...(aiRoster ? { spectator: true, aiCivs: aiRoster } : {}),
    ...(victoryOnly ? { victoryTypes: [victoryOnly] } :
      dominationOnly ? { victoryTypes: ['domination'] as SelectableVictoryType[] } : {}),
    ...(aiTradeStressGSEnabled ? { ruleset: 'gatheringStorm' as const } : {}) });
  if (state.tiles.length === 0) throw new Error(`Seed ${seed} created an empty map; refusing invalid benchmark.`);
  for (const civ of state.civs) civ.isHuman = false;
  if (disableCultureTheaterPlan) for (const civ of state.civs) civ.flags.disableCultureTheaterPlan = 1;
  const cityOwnerHistory: { turn: number; cityId: number; city: string; originalOwner: string | null;
    from: string; to: string; originalCapital: boolean }[] = [];
  const previousCityOwners = new Map(state.cities.map((city) => [city.id, city.owner]));
  if (disableAISettlerEscort) for (const civ of state.civs) civ.flags.disableAISettlerEscort = 1;
  const goalHistory = new Map<number, { turn: number; goal: string }[]>();
  const priorGoals = new Map<number, string>();
  const researchProgressAudit = new Map<number, {
    maxTechZeroProgressStreak: number; maxCivicZeroProgressStreak: number;
    techZeroProgressStreak: number; civicZeroProgressStreak: number;
    stalledTechs: Array<{ id: string; startTurn: number; endTurn: number }>;
    stalledCivics: Array<{ id: string; startTurn: number; endTurn: number }>;
  }>();
  let progressBeforeTurn: Map<number, { tech: string | null; techProgress: number; science: number;
    civic: string | null; civicProgress: number; culture: number }> | undefined;
  const activeWarPairs = new Map<string, { civA: string; civB: string; declaredBy: string; declaredByCivId: number | null;
    bySuzerainty: boolean }>();
  const dominationCampaignTrace: Array<Record<string, unknown>> = [];
  const warStartHistory: { turn: number; civA: string; civB: string;
    declaredBy: string; declaredByCivId: number | null; bySuzerainty: boolean;
    forceA: { cities: number; strength: number; capturers: number; rangedOrSiege: number; units: Record<string, number> };
    forceB: { cities: number; strength: number; capturers: number; rangedOrSiege: number; units: Record<string, number> } }[] = [];
  const warEndHistory: { turn: number; civA: string; civB: string; declaredBy: string; declaredByCivId: number | null;
    bySuzerainty: boolean }[] = [];
  const warForceSnapshot = (civId: number) => {
    const units = state.units.filter((unit) => {
      const def = UNIT_BY_ID[unit.type];
      return unit.owner === civId && !!def && !!(def.strength || def.rangedStrength || def.bombardStrength);
    });
    const unitsByType: Record<string, number> = {};
    let strength = 0;
    let capturers = 0;
    let rangedOrSiege = 0;
    for (const unit of units) {
      const def = UNIT_BY_ID[unit.type];
      if (!def) continue;
      unitsByType[unit.type] = (unitsByType[unit.type] ?? 0) + 1;
      strength += (def.strength ?? 0) + (def.rangedStrength ?? def.bombardStrength ?? 0) * 0.5;
      if (def.class === 'melee' || def.class === 'antiCavalry' || def.class === 'cavalry' && def.cavalryRole !== 'ranged') capturers++;
      if (def.class === 'siege' || (def.rangedStrength ?? 0) > 0) rangedOrSiege++;
    }
    return { cities: state.cities.filter((city) => city.owner === civId).length,
      strength: Number(strength.toFixed(1)), capturers, rangedOrSiege, units: unitsByType };
  };
  const started = Date.now();
  const campResponse = new Map<number, { eligible: number; successful: number; routeEligible: number;
    routeProgressed: number; failedExamples: unknown[] }>();
  let campWindow: Map<number, { q: number; r: number; nearestMilitary: number; nearestPathCost: number | null;
    nearestUnits: unknown[] }[]> | undefined;
  const settlerPathResponse = new Map<number, { observed: number; eligible: number; progressed: number; stalledExamples: unknown[] }>();
  let settlerWindow: Map<number, { id: number; q: number; r: number; targetQ: number; targetR: number; pathCost: number; cityCount: number }[]> | undefined;
  let settlerObservationWindow: Map<number, number> | undefined;
  const unitControl = new Map<number, { eligible: number; acted: number; repeatedNoOpOrders: number; maxNoOpStreak: number;
    unactedByType: Record<string, number>; unactedExamples: unknown[]; failedExamples: unknown[] }>();
  const aiTradeObservations: AITradeObservation[] = [];
  const aiPeaceObservations: { turn: number; civId: number; observation: AIPeaceObservation; cityOwnerAfter?: number }[] = [];
  let aiTradeStress: { buyerId: number; sellerId: number; resourceId: string; setupTurn: number;
    initialNeeds?: { resourceId: string; amount: number }[]; humanRole?: 'buyer' | 'seller' } | undefined;
  let aiTradeHumanResolution: { decision: 'accept' | 'reject'; ok: boolean; reason?: string } | undefined;
  const aiTradeStressChecks: { turn: number; ruleset?: string; need?: { resourceId: string; amount: number }; needs: { resourceId: string; amount: number }[]; access: number; stock: number; otherAccess: number; otherStock: number; otherNeed?: { resourceId: string; amount: number }; otherNeeds: { resourceId: string; amount: number }[]; deals: { sellerId: number; buyerId: number; amount: number; turnsRemaining: number }[]; war: boolean; revealed: boolean }[] = [];
  const observeAITrade = (currentState: typeof state, _civ: (typeof state.civs)[number], observation: AITradeObservation) => {
    const buyer = currentState.civs.find((candidate) => candidate.id === observation.buyerId);
    const seller = currentState.civs.find((candidate) => candidate.id === observation.sellerId);
    const isStressPair = !!aiTradeStress &&
      (observation.buyerId === aiTradeStress.buyerId && observation.sellerId === aiTradeStress.sellerId ||
        observation.buyerId === aiTradeStress.sellerId && observation.sellerId === aiTradeStress.buyerId);
    if (buyer && seller && !buyer.isCityState && !seller.isCityState &&
        (!buyer.isHuman && !seller.isHuman || isStressPair)) {
      aiTradeObservations.push(observation);
      if (aiTradeStress && ((observation.buyerId === aiTradeStress.buyerId && observation.sellerId === aiTradeStress.sellerId) ||
          (observation.buyerId === aiTradeStress.sellerId && observation.sellerId === aiTradeStress.buyerId)) &&
          observation.resourceId === aiTradeStress.resourceId &&
          (observation.outcome === 'completed' || observation.outcome === 'offer-pending')) {
        aiTradeStressChecks.push({ turn: currentState.turn, ruleset: currentState.ruleset, need: resourceTradeNeed(currentState, buyer),
          needs: resourceTradeNeeds(currentState, buyer),
          access: strategicResourceAccessCount(currentState, buyer, aiTradeStress.resourceId),
          stock: buyer.strategicStockpile[aiTradeStress.resourceId] ?? 0,
          otherAccess: strategicResourceAccessCount(currentState, seller, aiTradeStress.resourceId),
          otherStock: seller.strategicStockpile[aiTradeStress.resourceId] ?? 0,
          otherNeed: resourceTradeNeed(currentState, seller), otherNeeds: resourceTradeNeeds(currentState, seller),
          deals: (currentState.strategicResourceAccessDeals ?? []).filter((deal) => deal.resourceId === aiTradeStress!.resourceId &&
            ((deal.sellerId === buyer.id && deal.buyerId === seller.id) || (deal.sellerId === seller.id && deal.buyerId === buyer.id)) &&
            deal.turnsRemaining > 0).map((deal) => ({ sellerId: deal.sellerId, buyerId: deal.buyerId,
              amount: deal.amount, turnsRemaining: deal.turnsRemaining })),
          war: !!buyer.diplomacy[seller.id]?.war, revealed: buyer.techs.includes('bronzeWorking') });
      }
    }
  };
  const unitSnapshots = new Map<number, Map<number, UnitActionSnapshot>>();
  const expansionTimeline = new Map<number, Array<Record<string, unknown>>>();
  const unitTurnObservations = new Map<number, Map<number, AIUnitTurnObservation>>();
  const unitDecisionReasonCounts = new Map<number, Map<string, number>>();
  const dominationCombatTrace: Array<Record<string, unknown>> = [];
  const builderDecisionHistory = new Map<number, Array<Record<string, unknown>>>();
  const campDecisionTargetCounts = new Map<number, Map<string, number>>();
  const campRetreatTargetCounts = new Map<number, Map<string, number>>();
  const nearestCampPathCost = (army: typeof state.units, camp: { q: number; r: number }): number | null => {
    const candidates = army.slice().sort((a, b) => hexDistance(a, camp) - hexDistance(b, camp)).slice(0, 3);
    let best = Infinity;
    for (const unit of candidates) {
      const path = findPath(state, unit, camp.q, camp.r) ?? findPathToAdjacent(state, unit, camp.q, camp.r);
      if (path) best = Math.min(best, path.cost);
    }
    return Number.isFinite(best) ? best : null;
  };
  const expansionEvents = new Map<number, { founded: string[]; settlersProduced: number;
    settlersLost: { id: number; q: number; r: number; capturedBy: number | null; cityFoundedSameTurn: boolean;
      settlerAction?: { q: number; r: number; movesBefore: number; movesAfter: number; decisionReason?: string } | null;
      nearbyMilitaryActions?: { unitId: number; type: string; q: number; r: number; movesBefore: number; movesAfter: number;
        hpBefore: number; hpAfter: number; moved: boolean; attacked: boolean; decisionReason?: string }[] }[] }>();
  const settlerLossTotals = new Map<number, { captured: number; killed: number }>();
  const observeAIUnit = (currentState: typeof state, civ: (typeof state.civs)[number], observation: AIUnitTurnObservation) => {
    const observations = unitTurnObservations.get(civ.id) ?? new Map<number, AIUnitTurnObservation>();
    observations.set(observation.unitId, observation);
    unitTurnObservations.set(civ.id, observations);
    if (observation.decisionReason) {
      const reasons = unitDecisionReasonCounts.get(civ.id) ?? new Map<string, number>();
      reasons.set(observation.decisionReason, (reasons.get(observation.decisionReason) ?? 0) + 1);
      unitDecisionReasonCounts.set(civ.id, reasons);
    }
    for (const event of observation.decisionEvents ?? []) {
      const parts = event.reason.split(':');
      const capitalStrike = event.reason.startsWith('domination-capital-strike-resolved:');
      const cityDamage = event.reason.startsWith('domination-city-damage:');
      const rangedApproach = event.reason.startsWith('domination-ranged-approach:');
      const rangedNoPath = event.reason.startsWith('domination-ranged-no-path:');
      if (!capitalStrike && !cityDamage && !rangedApproach && !rangedNoPath) continue;
      const cityIdIndex = capitalStrike || rangedApproach || rangedNoPath ? 2 : 1;
      const cityIdValue = Number(parts[cityIdIndex]);
      const cityId = Number.isFinite(cityIdValue) ? cityIdValue : null;
      const city = cityId === null ? undefined : currentState.cities.find((candidate) => candidate.id === cityId);
      dominationCombatTrace.push({ turn: currentState.turn, civ: civDisplayName(civ), unitId: observation.unitId,
        type: observation.type, q: observation.q, r: observation.r, cityId,
        cityName: city?.name ?? null, cityHpAfter: city?.hp ?? null, result: event.reason });
    }
    if (observation.type === 'builder') {
      const builder = currentState.units.find((unit) => unit.id === observation.unitId);
      const history = builderDecisionHistory.get(civ.id) ?? [];
      history.push({ turn: currentState.turn, unitId: observation.unitId,
        q: observation.q, r: observation.r, movesBefore: observation.movesBefore,
        movesAfter: observation.movesAfter, moved: observation.moved,
        charges: builder?.charges ?? 0, decisionReason: observation.decisionReason ?? null,
        decisionTarget: observation.decisionTarget ?? null,
        decisionEvents: observation.decisionEvents ?? [] });
      if (history.length > 500) history.shift();
      builderDecisionHistory.set(civ.id, history);
    }
    if (observation.decisionReason === 'camp-target-selected' && observation.decisionTarget) {
      const targets = campDecisionTargetCounts.get(civ.id) ?? new Map<string, number>();
      const key = `${observation.decisionTarget.q},${observation.decisionTarget.r}`;
      targets.set(key, (targets.get(key) ?? 0) + 1);
      campDecisionTargetCounts.set(civ.id, targets);
    }
    if ((observation.decisionReason === 'emergency-camp-retreat' || observation.decisionReason === 'unsupported-camp-retreat') &&
        observation.decisionTarget) {
      const targets = campRetreatTargetCounts.get(civ.id) ?? new Map<string, number>();
      const key = `${observation.decisionTarget.q},${observation.decisionTarget.r}`;
      targets.set(key, (targets.get(key) ?? 0) + 1);
      campRetreatTargetCounts.set(civ.id, targets);
    }
  };
  const noOpStreaks = new Map<number, { q: number; r: number; order: string; streak: number; recorded: boolean }>();
  const warTransitions: Array<{ turn: number; phase: string; civ?: string; civA: string; civB: string;
    wasAtWar: boolean; isAtWar: boolean; previousWarTurns: number; warTurns: number;
    previousPeaceTurns: number; peaceTurns: number; previousSuzerainty: boolean; suzerainty: boolean }> = [];
  const observedWarStates = new Map<string, { war: boolean; warTurns: number; peaceTurns: number; suzerainty: boolean }>();
  const observeWarTransitions = (phase: string, currentState: typeof state, activeCiv?: (typeof state.civs)[number]) => {
    const livingMajors = currentState.civs.filter((candidate) => !candidate.isCityState);
    for (const civ of livingMajors) for (const other of livingMajors) {
      if (civ.id >= other.id) continue;
      const relation = civ.diplomacy[other.id];
      if (!relation) continue;
      const key = `${civ.id}:${other.id}`;
      const next = { war: !!relation.war, warTurns: relation.warTurns ?? 0, peaceTurns: relation.peaceTurns ?? 0,
        suzerainty: !!relation.warBySuzerainty };
      const previous = observedWarStates.get(key);
      if (previous && previous.war !== next.war) warTransitions.push({ turn: currentState.turn, phase,
        ...(activeCiv ? { civ: civDisplayName(activeCiv) } : {}), civA: civDisplayName(civ), civB: civDisplayName(other),
        wasAtWar: previous.war, isAtWar: next.war, previousWarTurns: previous.warTurns, warTurns: next.warTurns,
        previousPeaceTurns: previous.peaceTurns, peaceTurns: next.peaceTurns,
        previousSuzerainty: previous.suzerainty, suzerainty: next.suzerainty });
      observedWarStates.set(key, next);
    }
  };
  const observeAITurn = (phase: 'before' | 'after', currentState: typeof state, civ: (typeof state.civs)[number]) => {
    if (warRallyDiagnosticsEnabled) observeWarTransitions(`ai-${phase}`, currentState, civ);
    if (civ.isCityState || civ.isHuman || !civ.alive) return;
    const stats = unitControl.get(civ.id) ?? { eligible: 0, acted: 0, repeatedNoOpOrders: 0, maxNoOpStreak: 0,
      unactedByType: {}, unactedExamples: [], failedExamples: [] };
    unitControl.set(civ.id, stats);
    if (phase === 'before') {
      unitTurnObservations.set(civ.id, new Map());
      const snapshots = new Map<number, UnitActionSnapshot>();
      for (const unit of currentState.units.filter((candidate) => candidate.owner === civ.id && candidate.moves > 0 &&
        !candidate.sleeping && !candidate.alerting && candidate.fortified <= 0 && candidate.escortedBy === undefined &&
        candidate.tradeRouteId === undefined)) {
        if (UNIT_BY_ID[unit.type]?.class === 'trader') {
          const origin = currentState.cities.find((city) => city.owner === civ.id && city.q === unit.q && city.r === unit.r);
          if (civ.tradeRoutes.length >= tradeRouteCapacity(currentState, civ) ||
              origin && tradeRouteOptions(currentState, civ, origin).length === 0) continue;
        }
        if (unit.type === 'settler' && (currentState.cities.filter((city) => city.owner === civ.id).length >= desiredAICityCount(civ) ||
            (unit.aiSettleRetryTurn !== undefined && currentState.turn < unit.aiSettleRetryTurn))) continue;
        if (UNIT_BY_ID[unit.type]?.class === 'builder') {
          const here = getTile(currentState, unit.q, unit.r);
          const canWorkHere = !!here && (validImprovementsForTile(currentState, unit, here).length > 0 ||
            civ.civ === 'egypt' && civ.leaderVariantId === 'ramsesII' && canHarvestFeature(currentState, unit));
          const hasWorkTarget = canWorkHere || currentState.tiles.some((tile) => {
            if (tile.owner !== civ.id || tile.improvement || tile.district || tile.wonder || tile.naturalWonder ||
                tile.terrain === 'mountain' || tile.terrain === 'ocean' ||
                Math.max(Math.abs(unit.q - tile.q), Math.abs(unit.r - tile.r), Math.abs(unit.q + unit.r - tile.q - tile.r)) > 10) return false;
            const atTarget = { ...unit, q: tile.q, r: tile.r };
            return validImprovementsForTile(currentState, atTarget, tile).length > 0 &&
              !!findPath(currentState, unit, tile.q, tile.r, { ignoreUnits: true });
          });
          if (!hasWorkTarget) continue;
        }
        const hasLegalMove = reachableTiles(currentState, unit).size > 1;
        const hasLegalAttack = !!bestAttackOption(currentState, unit);
        if (!hasLegalMove && !hasLegalAttack) continue;
        const order = unit.destination ? `${unit.destination.q},${unit.destination.r}`
          : unit.aiSettleTarget ? `${unit.aiSettleTarget.q},${unit.aiSettleTarget.r}` : null;
        snapshots.set(unit.id, { q: unit.q, r: unit.r, hp: unit.hp, charges: unit.charges ?? 0,
          fortified: unit.fortified, sleeping: !!unit.sleeping, alerting: !!unit.alerting, hasAttacked: unit.hasAttacked,
          attacks: unit.attacksThisTurn ?? 0, tradeRouteId: unit.tradeRouteId ?? null, destination: order,
          promotions: unit.promotions.length, type: unit.type, moves: unit.moves,
          legalMove: hasLegalMove, legalAttack: hasLegalAttack });
      }
      unitSnapshots.set(civ.id, snapshots);
      return;
    }
    const snapshots = unitSnapshots.get(civ.id) ?? new Map();
    const current = new Map(currentState.units.filter((unit) => unit.owner === civ.id).map((unit) => [unit.id, unit]));
    for (const [unitId, before] of snapshots) {
      stats.eligible++;
      const unit = current.get(unitId);
      const acted = !unit || unit.q !== before.q || unit.r !== before.r || unit.hp !== before.hp ||
        unit.moves < before.moves ||
        (unit.charges ?? 0) !== before.charges || unit.fortified !== before.fortified ||
        !!unit.sleeping !== before.sleeping || !!unit.alerting !== before.alerting ||
        unit.hasAttacked !== before.hasAttacked || (unit.attacksThisTurn ?? 0) > before.attacks ||
        (unit.tradeRouteId ?? null) !== before.tradeRouteId || unit.promotions.length !== before.promotions;
      if (acted) {
        stats.acted++;
        noOpStreaks.delete(unitId);
        continue;
      }
      stats.unactedByType[before.type] = (stats.unactedByType[before.type] ?? 0) + 1;
      if (unit && stats.unactedExamples.length < 6) {
        const target = before.destination?.split(',').map(Number);
        const targetTile = target?.length === 2 ? getTile(currentState, target[0], target[1]) : undefined;
        const occupants = target?.length === 2 ? currentState.units.filter((other) => other.q === target[0] && other.r === target[1] && other.id !== unit.id)
          .map((other) => ({ owner: other.owner, type: other.type, id: other.id })) : [];
        const here = getTile(currentState, unit.q, unit.r);
        const reachable = reachableTiles(currentState, unit);
        const adjacentSteps = here ? tileNeighbors(currentState, here).map((tile) => {
          const terrainCost = tileMovementCost(currentState, unit, here, tile);
          return { q: tile.q, r: tile.r, terrain: tile.terrain, hills: !!tile.hills, feature: tile.feature ?? null,
            owner: tile.owner ?? null, resource: tile.resource ?? null, canEnter: canEnterTile(currentState, unit, tile, false),
            terrainCost, turnStepCost: movementCostForTurnStep(unit, terrainCost),
            reachableThisTurn: reachable.has(`${tile.q},${tile.r}`),
            occupants: currentState.units.filter((other) => other.q === tile.q && other.r === tile.r && other.id !== unit.id)
              .map((other) => ({ owner: other.owner, type: other.type, id: other.id })) };
        }) : [];
        const ownCitiesByDistance = currentState.cities.filter((city) => city.owner === civ.id)
          .map((city) => ({ city, distance: hexDistance(unit, city) }))
          .sort((a, b) => a.distance - b.distance);
        const closestOwnCity = ownCitiesByDistance[0]
          ? { name: ownCitiesByDistance[0].city.name, distance: ownCitiesByDistance[0].distance,
            q: ownCitiesByDistance[0].city.q, r: ownCitiesByDistance[0].city.r,
            path: findPath(currentState, unit, ownCitiesByDistance[0].city.q, ownCitiesByDistance[0].city.r)?.tiles
              .slice(0, 5).map((tile) => `${tile.q},${tile.r}`) ?? null }
          : null;
        const closestReachableOwnCity = ownCitiesByDistance.map(({ city, distance }) => ({ city, distance,
          path: findPath(currentState, unit, city.q, city.r) }))
          .find(({ path }) => !!path);
        const closestCamp = currentState.tiles.filter((tile) => tile.barbCamp)
          .map((tile) => ({ q: tile.q, r: tile.r, distance: hexDistance(unit, tile),
            hasPath: !!findPath(currentState, unit, tile.q, tile.r),
            hasAdjacentPath: !!findPathToAdjacent(currentState, unit, tile.q, tile.r) }))
          .sort((a, b) => a.distance - b.distance)[0] ?? null;
        stats.unactedExamples.push({ unitId, type: unit.type, q: unit.q, r: unit.r, startMoves: before.moves,
          legalMove: before.legalMove, legalAttack: before.legalAttack, destination: before.destination,
          hp: unit.hp, maxMoves: unit.maxMoves, movesAfterAI: unit.moves, fortified: unit.fortified,
          sleeping: !!unit.sleeping, alerting: !!unit.alerting, escortedBy: unit.escortedBy ?? null,
          movedThisTurn: !!unit.movedThisTurn, hasMovedThisTurn: !!unit.hasMovedThisTurn,
          aiSettleTarget: unit.aiSettleTarget ?? null, closestOwnCity,
          closestReachableOwnCity: closestReachableOwnCity ? { name: closestReachableOwnCity.city.name,
            distance: closestReachableOwnCity.distance, q: closestReachableOwnCity.city.q, r: closestReachableOwnCity.city.r,
            path: closestReachableOwnCity.path?.tiles.slice(0, 5).map((tile) => `${tile.q},${tile.r}`) } : null,
          closestCamp, adjacentSteps,
          aiUnitDecision: unitTurnObservations.get(civ.id)?.get(unitId) ?? null,
          targetTile: targetTile ? { terrain: targetTile.terrain, hills: !!targetTile.hills, feature: targetTile.feature ?? null,
            owner: targetTile.owner ?? null, canEnter: canEnterTile(currentState, unit, targetTile, false) } : null, occupants });
      }
      if (!unit || !before.destination || unit.q !== before.q || unit.r !== before.r) {
        noOpStreaks.delete(unitId);
        continue;
      }
      const prior = noOpStreaks.get(unitId);
      const streak = prior && prior.q === unit.q && prior.r === unit.r && prior.order === before.destination ? prior.streak + 1 : 1;
      const recorded = prior?.recorded ?? false;
      noOpStreaks.set(unitId, { q: unit.q, r: unit.r, order: before.destination, streak, recorded: recorded || streak >= 3 });
      stats.maxNoOpStreak = Math.max(stats.maxNoOpStreak, streak);
      if (streak >= 3 && !recorded) {
        stats.repeatedNoOpOrders++;
        if (stats.failedExamples.length < 3) {
          const target = before.destination.split(',').map(Number);
          const path = target.length === 2 ? findPath(currentState, unit, target[0], target[1]) : undefined;
          const nextStep = path?.tiles[0];
          stats.failedExamples.push({ unitId, type: unit.type, q: unit.q, r: unit.r, order: before.destination, streak,
            moves: unit.moves, movedThisTurn: !!unit.movedThisTurn, hasMovedThisTurn: !!unit.hasMovedThisTurn,
            aiSettleRetryTurn: unit.aiSettleRetryTurn ?? null,
            pathSteps: path?.tiles.slice(0, 4).map((tile) => `${tile.q},${tile.r}`) ?? null,
            nextStepReachable: nextStep ? reachableTiles(currentState, unit).has(`${nextStep.q},${nextStep.r}`) : null,
            nextStepBlockers: nextStep ? currentState.units.filter((other) => other.q === nextStep.q && other.r === nextStep.r && other.id !== unit.id)
              .map((other) => ({ owner: other.owner, type: other.type, id: other.id })) : [] });
        }
      }
    }
    unitSnapshots.delete(civ.id);
  };
  let warStress: { attackerId: number; defenderId: number; forceRatio: number; startedTurn: number;
    initialUnitHp: Map<number, number>; targetCityIds: number[]; trace: Array<Record<string, unknown>>;
    stagedCity?: { id: number; name: string; originalOwner: number }; result?: unknown } | undefined;
  let warRallyStress: { attackerId: number; defenderId: number; forceRatio: number; startedTurn: number;
    declaredTurn?: number; targetCityId: number; trace: Array<Record<string, unknown>> } | undefined;
  let cityAssaultStress: { attackerId: number; defenderId: number; forceRatio: number; startedTurn: number;
    targetCityId: number; initialCityHp: number; initialWallHp: number; stagedUnitIds: number[]; initialUnitHp: Map<number, number>;
    trace: Array<Record<string, unknown>>; result?: Record<string, unknown> } | undefined;
  let cityAssaultSetupResult: string | undefined;
  const hexDistance = (a: { q: number; r: number }, b: { q: number; r: number }) =>
    Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r));
  for (let turn = 0; turn < options.turns && !state.winner; turn++) {
    if (aiTradeStressEnabled && !aiTradeStress && turn === options.turns - 2) {
      const [buyer, seller] = state.civs.filter((candidate) => !candidate.isCityState && candidate.alive).slice(0, 2);
      if (buyer && seller) {
        const resourceRevealTechs = [...new Set(Object.values(RESOURCE_BY_ID)
          .filter((resource) => resource.kind === 'strategic' && !!resource.revealTech)
          .map((resource) => resource.revealTech!))];
        buyer.techs = [...new Set([...buyer.techs, 'bronzeWorking', 'ironWorking', ...(aiTradeMultiNeedStressEnabled ? ['horsebackRiding'] : [])])];
        seller.techs = [...new Set([...seller.techs, 'bronzeWorking', 'ironWorking', ...(aiTradeMultiNeedStressEnabled ? ['horsebackRiding'] : [])])];
        // A resource-import fixture must reveal the tested resource to both
        // parties; otherwise an apparent AI trade failure is only hidden-map
        // knowledge blocking the ordinary tradeable-resource list.
        buyer.techs = [...new Set([...buyer.techs, ...resourceRevealTechs])];
        seller.techs = [...new Set([...seller.techs, ...resourceRevealTechs])];
        if (aiTradeStressGSEnabled) buyer.strategicStockpile.iron = 0;
        const buyerNeeds = resourceTradeNeeds(state, buyer);
        if (aiTradeMultiNeedStressEnabled && buyerNeeds.length < 2) {
          throw new Error(`Multi-need trade fixture requires two distinct shortages; found ${buyerNeeds.map((entry) => entry.resourceId).join(', ') || 'none'}.`);
        }
        const need = aiTradeMultiNeedStressEnabled ? buyerNeeds[1] : resourceTradeNeed(state, buyer);
        if (need) {
          // A controlled, isolated strategic-resource opportunity lets the stress
          // profile verify the complete AI-AI decision and transfer path.
          // Existing contracts can offset imports and would confound this one-
          // opportunity validation, so isolate the tested resource's ledger.
          const buyerShortagesToPreserve = aiTradeMultiNeedStressEnabled ? buyerNeeds : [need];
          state.strategicResourceAccessDeals = (state.strategicResourceAccessDeals ?? [])
            .filter((deal) => !buyerShortagesToPreserve.some((shortage) => deal.resourceId === shortage.resourceId));
          for (const shortage of buyerShortagesToPreserve) {
            if (aiTradeStressGSEnabled) buyer.strategicStockpile[shortage.resourceId] = 0;
            for (const tile of state.tiles) {
              if (tile.owner === buyer.id && tile.resource === shortage.resourceId) {
                delete tile.resource;
                delete tile.improvement;
              }
            }
          }
          if (aiTradeStressGSEnabled) {
            const sellerReserve = Math.max(10, ...(availableUnitsForCiv(state, seller)
              .filter((unit) => unit.resource === need.resourceId).map((unit) => (unit.resourceCost ?? 1) * 2)));
            seller.strategicStockpile[need.resourceId] = sellerReserve +
              (aiTradePartialStressEnabled ? Math.min(1, need.amount) : need.amount);
          } else {
            const resource = RESOURCE_BY_ID[need.resourceId];
            const sellerReserve = availableUnitsForCiv(state, seller).filter((unit) => unit.resource === need.resourceId)
              .reduce((maximum, unit) => Math.max(maximum, strategicResourceTargetForUnit(state, seller, unit)), 0);
            const fixtureSupply = aiTradePartialStressEnabled ? Math.min(1, need.amount) : need.amount;
            const resourceCopiesToAdd = Math.max(2, sellerReserve + fixtureSupply -
              strategicResourceAccessCount(state, seller, need.resourceId));
            const sellerTiles = state.tiles.filter((tile) => (tile.owner === seller.id || tile.owner === undefined) &&
              !tile.resource && !tile.improvement &&
              !tile.improvementPillaged && !tile.district && !tile.wonder && !tile.naturalWonder &&
              !state.cities.some((city) => city.q === tile.q && city.r === tile.r) &&
              !!resource && !!resourceImprovementForTile(resource, tile)).slice(0, resourceCopiesToAdd);
            for (const sellerTile of sellerTiles) {
              sellerTile.owner = seller.id;
              sellerTile.resource = need.resourceId;
              sellerTile.improvement = resourceImprovementForTile(resource!, sellerTile);
              delete sellerTile.improvementPillaged;
            }
            if (sellerTiles.length < resourceCopiesToAdd) throw new Error(`Trade fixture could not place ${resourceCopiesToAdd} improved ${need.resourceId} copies.`);
          }
          // Keep the stress relation isolated from pre-existing diplomacy so the
          // observation is attributable to this one buyer/seller pair.
          for (const civ of state.civs.filter((candidate) => !candidate.isCityState)) {
            for (const other of state.civs.filter((candidate) => !candidate.isCityState && candidate.id !== civ.id)) {
              const relation = ensureDiplomacy(civ, other.id);
              relation.met = false;
              relation.greeted = false;
            }
          }
          const buyerRelation = ensureDiplomacy(buyer, seller.id);
          const sellerRelation = ensureDiplomacy(seller, buyer.id);
          buyerRelation.met = sellerRelation.met = true;
          buyerRelation.greeted = sellerRelation.greeted = true;
          buyerRelation.attitude = sellerRelation.attitude = 40;
          buyerRelation.war = sellerRelation.war = false;
          buyerRelation.peaceTurns = sellerRelation.peaceTurns = 0;
          const humanRole = aiTradeHumanBuyerEnabled ? 'buyer' : aiTradeHumanSellerEnabled ? 'seller' : undefined;
          if (humanRole === 'buyer') { buyer.isHuman = true; state.humanCiv = buyer.id; buyer.gold += 500; }
          if (humanRole === 'seller') { seller.isHuman = true; state.humanCiv = seller.id; seller.gold += 500; }
          aiTradeStress = { buyerId: buyer.id, sellerId: seller.id, resourceId: need.resourceId, setupTurn: state.turn,
            ...(aiTradeMultiNeedStressEnabled ? { initialNeeds: buyerNeeds } : {}), humanRole };
        }
      }
    }
    if (aiTradeStressEnabled && aiTradeStress && turn > options.turns - 2) {
      const buyer = state.civs.find((civ) => civ.id === aiTradeStress!.buyerId);
      const seller = state.civs.find((civ) => civ.id === aiTradeStress!.sellerId);
      if (buyer && seller) aiTradeStressChecks.push({ turn: state.turn, ruleset: state.ruleset, need: resourceTradeNeed(state, buyer),
        needs: resourceTradeNeeds(state, buyer),
        access: strategicResourceAccessCount(state, buyer, aiTradeStress.resourceId),
        stock: buyer.strategicStockpile[aiTradeStress.resourceId] ?? 0,
        otherAccess: strategicResourceAccessCount(state, seller, aiTradeStress.resourceId),
        otherStock: seller.strategicStockpile[aiTradeStress.resourceId] ?? 0,
        otherNeed: resourceTradeNeed(state, seller), otherNeeds: resourceTradeNeeds(state, seller),
        deals: (state.strategicResourceAccessDeals ?? []).filter((deal) => deal.resourceId === aiTradeStress!.resourceId &&
          ((deal.sellerId === buyer.id && deal.buyerId === aiTradeStress!.sellerId) ||
            (deal.sellerId === aiTradeStress!.sellerId && deal.buyerId === buyer.id)) && deal.turnsRemaining > 0)
          .map((deal) => ({ sellerId: deal.sellerId, buyerId: deal.buyerId, amount: deal.amount, turnsRemaining: deal.turnsRemaining })),
        war: !!buyer.diplomacy[aiTradeStress.sellerId]?.war,
        revealed: buyer.techs.includes('bronzeWorking') });
    }
    if ((warStressEnabled || peaceCityStressEnabled || warRallyStressEnabled) && turn >= 30 && turn <= 80 &&
        !(warStress || warRallyStress)) {
      const majors = state.civs.filter((candidate) => !candidate.isCityState && candidate.alive);
      const strength = (civId: number) => state.units.filter((unit) => unit.owner === civId).reduce((sum, unit) => {
        const def = UNIT_BY_ID[unit.type];
        return sum + (def?.strength ?? 0) + (def?.rangedStrength ?? def?.bombardStrength ?? 0) * 0.5;
      }, 0);
      const capital = (civId: number) => state.cities.find((city) => city.owner === civId && city.isCapital) ??
        state.cities.find((city) => city.owner === civId);
      const candidates = majors.flatMap((attacker) => majors.filter((defender) => defender.id !== attacker.id)
        .map((defender) => ({ attacker, defender, attackerStrength: strength(attacker.id), defenderStrength: strength(defender.id) })))
        .filter(({ attackerStrength, defenderStrength }) => defenderStrength >= 20 && attackerStrength >= defenderStrength * 1.25)
        .filter(({ attacker, defender }) => attacker.civ !== 'canada' && defender.civ !== 'canada' &&
          attacker.diplomacy[defender.id]?.met && !attacker.diplomacy[defender.id]?.war &&
          !attacker.diplomacy[defender.id]?.friendship && (attacker.diplomacy[defender.id]?.peaceTurns ?? 0) <= 0 &&
          !Object.values(attacker.diplomacy).some((relation) => relation.war) &&
          !Object.values(defender.diplomacy).some((relation) => relation.war))
        .sort((a, b) => {
          const ac = capital(a.attacker.id); const ad = capital(a.defender.id);
          const bc = capital(b.attacker.id); const bd = capital(b.defender.id);
          return hexDistance(ac ?? { q: 0, r: 0 }, ad ?? { q: 0, r: 0 }) -
            hexDistance(bc ?? { q: 0, r: 0 }, bd ?? { q: 0, r: 0 });
        });
      const chosen = candidates[0];
      if (chosen) {
        const ratio = Number((chosen.attackerStrength / Math.max(1, chosen.defenderStrength)).toFixed(2));
        if (warRallyStressEnabled) {
          const targetCity = capital(chosen.defender.id);
          if (targetCity) {
            chosen.attacker.flags.aiWarRallyTargetCiv = chosen.defender.id + 1;
            chosen.attacker.flags.aiWarRallyStartedTurn = state.turn;
            chosen.attacker.diplomacy[chosen.defender.id].attitude = -100;
            chosen.defender.diplomacy[chosen.attacker.id].attitude = -100;
            warRallyStress = { attackerId: chosen.attacker.id, defenderId: chosen.defender.id,
              forceRatio: ratio, startedTurn: turn, targetCityId: targetCity.id, trace: [] };
          }
        } else if (peaceCityStressEnabled) {
          const stagedCity = state.cities.filter((city) => city.owner === chosen.defender.id && !city.isCapital &&
            state.cities.filter((owned) => owned.owner === chosen.defender.id).length > 1)
            .sort((a, b) => a.pop - b.pop || a.id - b.id)[0];
          if (stagedCity) {
            const originalOwner = stagedCity.originalOwner;
            captureCity(state, stagedCity, chosen.attacker.id, 'peaceDeal');
            if (declareWar(state, chosen.attacker.id, chosen.defender.id, 'surprise')) {
              warStress = { attackerId: chosen.attacker.id, defenderId: chosen.defender.id,
                forceRatio: ratio, startedTurn: turn,
                initialUnitHp: new Map(state.units.filter((unit) => unit.owner === chosen.defender.id).map((unit) => [unit.id, unit.hp])),
                targetCityIds: state.cities.filter((city) => city.owner === chosen.defender.id).map((city) => city.id),
                stagedCity: { id: stagedCity.id, name: stagedCity.name, originalOwner }, trace: [] };
            } else captureCity(state, stagedCity, chosen.defender.id, 'peaceDeal');
          }
        } else if (declareWar(state, chosen.attacker.id, chosen.defender.id, 'surprise')) {
          warStress = { attackerId: chosen.attacker.id, defenderId: chosen.defender.id,
            forceRatio: ratio, startedTurn: turn,
            initialUnitHp: new Map(state.units.filter((unit) => unit.owner === chosen.defender.id).map((unit) => [unit.id, unit.hp])),
            targetCityIds: state.cities.filter((city) => city.owner === chosen.defender.id).map((city) => city.id), trace: [] };
        }
      }
    }
    if (cityAssaultStressEnabled && !warStressEnabled && !peaceCityStressEnabled && !warRallyStressEnabled &&
        turn >= 30 && turn <= 50 && !cityAssaultStress) {
      const majors = state.civs.filter((candidate) => !candidate.isCityState && candidate.alive);
      const strength = (civId: number) => state.units.filter((unit) => unit.owner === civId).reduce((sum, unit) => {
        const def = UNIT_BY_ID[unit.type];
        return sum + (def?.strength ?? 0) + (def?.rangedStrength ?? def?.bombardStrength ?? 0) * 0.5;
      }, 0);
      const capital = (civId: number) => state.cities.find((city) => city.owner === civId && city.isCapital) ??
        state.cities.find((city) => city.owner === civId);
      const candidates = majors.flatMap((attacker) => majors.filter((defender) => defender.id !== attacker.id)
        .map((defender) => ({ attacker, defender, attackerStrength: strength(attacker.id), defenderStrength: strength(defender.id) })))
        .filter(({ attackerStrength, defenderStrength }) => defenderStrength >= 20 && attackerStrength >= defenderStrength * 1.25)
        .filter(({ attacker, defender }) => attacker.diplomacy[defender.id]?.met && !attacker.diplomacy[defender.id]?.war &&
          !attacker.diplomacy[defender.id]?.friendship && (attacker.diplomacy[defender.id]?.peaceTurns ?? 0) <= 0 &&
          !Object.values(attacker.diplomacy).some((relation) => relation.war) &&
          !Object.values(defender.diplomacy).some((relation) => relation.war))
        .map((entry) => {
          const stagedStrength = (UNIT_BY_ID.warrior?.strength ?? 0) +
            (UNIT_BY_ID.slinger?.rangedStrength ?? 0);
          const city = capital(entry.defender.id);
          return { ...entry, projectedStrength: entry.attackerStrength + stagedStrength, city,
            distance: city ? hexDistance(capital(entry.attacker.id) ?? city, city) : Infinity };
        })
        .filter((entry) => !!entry.city && entry.projectedStrength >= entry.defenderStrength * 1.25)
        .sort((a, b) => a.distance - b.distance || b.attackerStrength / b.defenderStrength - a.attackerStrength / a.defenderStrength);
      const chosen = candidates[0];
      if (chosen?.city) {
        const homeCity = capital(chosen.attacker.id);
        const spawned = homeCity ? [
          spawnUnit(state, chosen.attacker.id, 'warrior', homeCity.q, homeCity.r),
          spawnUnit(state, chosen.attacker.id, 'slinger', homeCity.q, homeCity.r),
          spawnUnit(state, chosen.attacker.id, 'slinger', homeCity.q, homeCity.r),
        ] : [];
        const attackingUnits = spawned.filter((unit): unit is NonNullable<typeof unit> => !!unit);
        const stagedIds = new Set(attackingUnits.map((unit) => unit.id));
        const stagingCandidates = state.tiles.filter((tile) => tile.q !== chosen.city!.q || tile.r !== chosen.city!.r)
          .filter((tile) => hexDistance(tile, chosen.city!) >= 1 && hexDistance(tile, chosen.city!) <= 3 &&
            tile.terrain !== 'ocean' && tile.terrain !== 'mountain' &&
            !state.units.some((unit) => !stagedIds.has(unit.id) && unit.q === tile.q && unit.r === tile.r))
          .sort((a, b) => hexDistance(a, chosen.city!) - hexDistance(b, chosen.city!) || a.q - b.q || a.r - b.r);
        if (stagingCandidates.length >= 3 && attackingUnits.length === 3) {
          const ratio = Number((chosen.projectedStrength / Math.max(1, chosen.defenderStrength)).toFixed(2));
          chosen.attacker.diplomacy[chosen.defender.id].attitude = -100;
          chosen.defender.diplomacy[chosen.attacker.id].attitude = -100;
          if (declareWar(state, chosen.attacker.id, chosen.defender.id, 'surprise')) {
            const stagedTiles = stagingCandidates.filter((tile) => canEnterTile(state, attackingUnits[0], tile)).slice(0, 3);
            for (let index = 0; index < Math.min(stagedTiles.length, attackingUnits.length); index++) {
              const unit = attackingUnits[index];
              unit.q = stagedTiles[index].q;
              unit.r = stagedTiles[index].r;
              unit.moves = 0;
              unit.fortified = 0;
              unit.fortifyTurns = 0;
              unit.movedThisTurn = true;
              unit.hasMovedThisTurn = true;
              unit.hasAttacked = false;
              delete unit.destination;
            }
            cityAssaultStress = { attackerId: chosen.attacker.id, defenderId: chosen.defender.id,
              forceRatio: ratio, startedTurn: turn, targetCityId: chosen.city.id,
              initialCityHp: chosen.city.hp, initialWallHp: chosen.city.wallHp ?? 0,
              stagedUnitIds: attackingUnits.map((unit) => unit.id),
              initialUnitHp: new Map(state.units.filter((unit) => unit.owner === chosen.attacker.id)
                .map((unit) => [unit.id, unit.hp])), trace: [] };
          } else if (turn === 50) {
            cityAssaultSetupResult = 'war declaration was blocked';
          }
        } else if (turn === 50) {
          cityAssaultSetupResult = 'fewer than three empty staging tiles near the target capital';
        }
      }
      if (turn === 50 && !cityAssaultStress && !cityAssaultSetupResult) {
        cityAssaultSetupResult = 'no met pair had a 1.25x strength edge and 1 melee + 2 ranged/siege units';
      }
    }
    if (turn % 15 === 0) {
      campWindow = new Map();
      for (const civ of state.civs.filter((candidate) => !candidate.isCityState && candidate.alive)) {
        const cities = state.cities.filter((city) => city.owner === civ.id);
        const army = state.units.filter((unit) => unit.owner === civ.id &&
          !['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'greatPerson', 'rockBand', 'spy'].includes(unit.type));
        const camps = state.tiles.filter((tile) => tile.barbCamp && civ.explored[tileKey(tile.q, tile.r)] &&
          cities.some((city) => hexDistance(city, tile) <= 8));
        campWindow.set(civ.id, camps.map((camp) => {
          const nearestUnits = army.slice().sort((a, b) => hexDistance(a, camp) - hexDistance(b, camp)).slice(0, 3)
            .map((unit) => ({ id: unit.id, type: unit.type, q: unit.q, r: unit.r, hp: unit.hp }));
          return { q: camp.q, r: camp.r,
            nearestMilitary: army.length ? Math.min(...army.map((unit) => hexDistance(unit, camp))) : Infinity,
            nearestPathCost: nearestCampPathCost(army, camp),
            nearestUnits };
        }));
      }
    }
    if (turn % 12 === 0) {
      settlerWindow = new Map();
      settlerObservationWindow = new Map();
      for (const civ of state.civs.filter((candidate) => !candidate.isCityState && candidate.alive)) {
        const ownedSettlers = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'settler');
        settlerObservationWindow.set(civ.id, ownedSettlers.length);
        const settlers = ownedSettlers.flatMap((unit) => {
          const claimedByOther = (q: number, r: number) => ownedSettlers.some((other) => other.id !== unit.id &&
            other.aiSettleTarget?.q === q && other.aiSettleTarget?.r === r);
          const savedTarget = unit.aiSettleTarget && !claimedByOther(unit.aiSettleTarget.q, unit.aiSettleTarget.r) &&
            canFoundCity(state, civ.id, unit.aiSettleTarget.q, unit.aiSettleTarget.r).ok &&
            findPath(state, unit, unit.aiSettleTarget.q, unit.aiSettleTarget.r, { ignoreUnits: true })
            ? unit.aiSettleTarget : undefined;
          const target = savedTarget ?? bestSettleSpot(state, civ, unit.q, unit.r, state.width + state.height,
            (tile) => !claimedByOther(tile.q, tile.r) && !!findPath(state, unit, tile.q, tile.r, { ignoreUnits: true }));
          if (!target || !canFoundCity(state, civ.id, target.q, target.r).ok) return [];
          const path = findPath(state, unit, target.q, target.r, { ignoreUnits: true });
          return path ? [{ id: unit.id, q: unit.q, r: unit.r, targetQ: target.q, targetR: target.r,
            pathCost: path.cost, cityCount: state.cities.filter((city) => city.owner === civ.id).length }] : [];
        });
        settlerWindow.set(civ.id, settlers);
      }
    }
    const cityIdsBeforeTurn = expansionDiagnosticsEnabled ? new Set(state.cities.map((city) => city.id)) : undefined;
    const settlersBeforeTurn = expansionDiagnosticsEnabled ? state.units
      .filter((unit) => unit.type === 'settler').map((unit) => {
        const owner = state.civs.find((civ) => civ.id === unit.owner);
        const nearby = (other: typeof unit) => hexDistance(unit, other) <= 5;
        return {
          id: unit.id, owner: unit.owner, q: unit.q, r: unit.r,
          nearbyBarbarians: state.units.filter((enemy) => enemy.owner === -1 && nearby(enemy) &&
            ((UNIT_BY_ID[enemy.type]?.strength ?? 0) > 0 || (UNIT_BY_ID[enemy.type]?.rangedStrength ?? 0) > 0))
            .map((enemy) => ({ id: enemy.id, type: enemy.type, q: enemy.q, r: enemy.r,
              visibleToOwner: !!owner?.visible[tileKey(enemy.q, enemy.r)] })),
          nearbyMilitary: state.units.filter((ally) => ally.owner === unit.owner && ally.id !== unit.id && nearby(ally) &&
            ((UNIT_BY_ID[ally.type]?.strength ?? 0) > 0 || (UNIT_BY_ID[ally.type]?.rangedStrength ?? 0) > 0))
            .map((ally) => ({ id: ally.id, type: ally.type, q: ally.q, r: ally.r, moves: ally.moves, hp: ally.hp })),
        };
      }) : undefined;
    if (researchDiagnosticsEnabled) {
      progressBeforeTurn = new Map(state.civs.filter((civ) => !civ.isCityState && !civ.isHuman && civ.alive)
        .map((civ) => {
          const yields = civYields(state, civ);
          return [civ.id, { tech: civ.researching, techProgress: civ.researchProgress, science: yields.science,
            civic: civ.civic, civicProgress: civ.civicProgress, culture: yields.culture }] as const;
        }));
    }
    endTurn(state, observeAITurn, observeAITrade, observeAIUnit, (currentState, civ, observation) => {
      const transferredCityId = observation.outcome === 'accepted'
        ? observation.terms?.cityFromOffererId ?? observation.terms?.cityFromRecipientId : undefined;
      const cityOwnerAfter = transferredCityId === undefined ? undefined
        : currentState.cities.find((city) => city.id === transferredCityId)?.owner;
      aiPeaceObservations.push({ turn: currentState.turn, civId: civ.id, observation,
        ...(transferredCityId !== undefined ? { cityOwnerAfter } : {}) });
    });
    if (warRallyDiagnosticsEnabled) observeWarTransitions('end-turn', state);
    if (dominationCampaignTraceEnabled && state.turn % 5 === 0) {
      const majorCivs = state.civs.filter((candidate) => !candidate.isCityState && candidate.alive);
      const combatUnits = (ownerId: number) => state.units.filter((unit) => unit.owner === ownerId && (() => {
        const def = UNIT_BY_ID[unit.type];
        return !!def && !!(def.strength || def.rangedStrength || def.bombardStrength) && def.class !== 'support';
      })());
      for (const attacker of majorCivs) for (const defender of majorCivs) {
        if (attacker.id === defender.id || attacker.id > defender.id || !attacker.diplomacy[defender.id]?.war) continue;
        const nearestCities = (ownerId: number, enemyId: number) => {
          const cities = state.cities.filter((city) => city.owner === enemyId);
          return cities.map((city) => {
            const troops = combatUnits(ownerId).map((unit) => ({ unit, distance: hexDistance(unit, city) }))
              .sort((a, b) => a.distance - b.distance || a.unit.id - b.unit.id);
            const capturers = troops.filter(({ unit }) => {
              const cls = UNIT_BY_ID[unit.type]?.class;
              const def = UNIT_BY_ID[unit.type];
              return cls === 'melee' || cls === 'antiCavalry' || cls === 'cavalry' && def?.cavalryRole !== 'ranged';
            });
            const defenders = state.units.filter((unit) => unit.owner === enemyId && hexDistance(unit, city) <= 1);
            return { id: city.id, name: city.name, q: city.q, r: city.r, population: city.pop,
              capital: !!city.isCapital, hp: city.hp, wallHp: city.wallHp ?? 0,
              urbanDefenseHp: city.urbanDefenseHp ?? 0, nearestUnitDistance: troops[0]?.distance ?? null,
              nearestCapturerDistance: capturers[0]?.distance ?? null, defendersWithin1: defenders.length,
              nearestUnits: troops.slice(0, 3).map(({ unit, distance }) => ({ id: unit.id, type: unit.type,
                q: unit.q, r: unit.r, hp: unit.hp, moves: unit.moves, distance,
                canCapture: UNIT_BY_ID[unit.type]?.class === 'melee' || UNIT_BY_ID[unit.type]?.class === 'antiCavalry' ||
                  UNIT_BY_ID[unit.type]?.class === 'cavalry' && UNIT_BY_ID[unit.type]?.cavalryRole !== 'ranged' })) };
          }).sort((a, b) => Number(b.capital) - Number(a.capital) ||
            (a.nearestUnitDistance ?? Infinity) - (b.nearestUnitDistance ?? Infinity));
        };
        const relation = attacker.diplomacy[defender.id];
        const declaredBy = state.civs.find((candidate) => candidate.id === relation?.warDeclaredBy);
        dominationCampaignTrace.push({ turn: state.turn - 1, civA: civDisplayName(attacker), civB: civDisplayName(defender),
          warTurns: relation?.warTurns ?? 0, declaredBy: declaredBy ? civDisplayName(declaredBy) : 'unknown',
          sideA: { cities: state.cities.filter((city) => city.owner === attacker.id).length,
            units: combatUnits(attacker.id).length, targets: nearestCities(attacker.id, defender.id) },
          sideB: { cities: state.cities.filter((city) => city.owner === defender.id).length,
            units: combatUnits(defender.id).length, targets: nearestCities(defender.id, attacker.id) } });
      }
    }
    for (const city of state.cities) {
      const previousOwner = previousCityOwners.get(city.id);
      if (previousOwner !== undefined && previousOwner !== city.owner) {
        const previousOwnerCiv = state.civs.find((candidate) => candidate.id === previousOwner);
        const currentOwnerCiv = state.civs.find((candidate) => candidate.id === city.owner);
        const originalOwnerCiv = state.civs.find((candidate) => candidate.id === city.originalOwner);
        cityOwnerHistory.push({ turn: state.turn - 1, cityId: city.id, city: city.name,
          originalOwner: originalOwnerCiv ? civDisplayName(originalOwnerCiv) : null,
          from: previousOwnerCiv ? civDisplayName(previousOwnerCiv) : String(previousOwner),
          to: currentOwnerCiv ? civDisplayName(currentOwnerCiv) : String(city.owner),
          originalCapital: !!city.originalCapital });
      }
      previousCityOwners.set(city.id, city.owner);
    }
    if (progressBeforeTurn) {
      for (const civ of state.civs.filter((candidate) => !candidate.isCityState && !candidate.isHuman)) {
        const before = progressBeforeTurn.get(civ.id);
        if (!before) continue;
        const audit = researchProgressAudit.get(civ.id) ?? {
          maxTechZeroProgressStreak: 0, maxCivicZeroProgressStreak: 0,
          techZeroProgressStreak: 0, civicZeroProgressStreak: 0,
          stalledTechs: [], stalledCivics: [],
        };
        const techStalled = civ.alive && !!before.tech && before.science > 0 &&
          civ.researching === before.tech && civ.researchProgress <= before.techProgress;
        const civicStalled = civ.alive && !!before.civic && before.culture > 0 &&
          civ.civic === before.civic && civ.civicProgress <= before.civicProgress;
        if (techStalled) {
          audit.techZeroProgressStreak++;
          audit.maxTechZeroProgressStreak = Math.max(audit.maxTechZeroProgressStreak, audit.techZeroProgressStreak);
          if (audit.techZeroProgressStreak === 5) audit.stalledTechs.push({
            id: before.tech!, startTurn: state.turn - 5, endTurn: state.turn - 1,
          });
        } else audit.techZeroProgressStreak = 0;
        if (civicStalled) {
          audit.civicZeroProgressStreak++;
          audit.maxCivicZeroProgressStreak = Math.max(audit.maxCivicZeroProgressStreak, audit.civicZeroProgressStreak);
          if (audit.civicZeroProgressStreak === 5) audit.stalledCivics.push({
            id: before.civic!, startTurn: state.turn - 5, endTurn: state.turn - 1,
          });
        } else audit.civicZeroProgressStreak = 0;
        researchProgressAudit.set(civ.id, audit);
      }
    }
    const currentWarPairs = new Map<string, { civA: string; civB: string; declaredBy: string; declaredByCivId: number | null;
      bySuzerainty: boolean }>();
    for (const civ of state.civs.filter((candidate) => !candidate.isCityState)) {
      if (civ.aiVictoryGoal) {
        const prior = priorGoals.get(civ.id);
        if (prior !== civ.aiVictoryGoal) {
          const history = goalHistory.get(civ.id) ?? [];
          history.push({ turn: state.turn - 1, goal: civ.aiVictoryGoal });
          goalHistory.set(civ.id, history);
          priorGoals.set(civ.id, civ.aiVictoryGoal);
        }
      }
      for (const other of state.civs) {
        if (other.isCityState || other.id <= civ.id || !civ.diplomacy[other.id]?.war) continue;
        const pairKey = `${civ.id}:${other.id}`;
        const relation = civ.diplomacy[other.id];
        const declaringCiv = relation?.warDeclaredBy === undefined ? undefined :
          state.civs.find((candidate) => candidate.id === relation.warDeclaredBy);
        const pair = { civA: civDisplayName(civ), civB: civDisplayName(other),
          declaredBy: declaringCiv ? civDisplayName(declaringCiv) : 'unknown',
          declaredByCivId: declaringCiv?.id ?? null, bySuzerainty: !!relation?.warBySuzerainty };
        currentWarPairs.set(pairKey, pair);
        if (!activeWarPairs.has(pairKey)) warStartHistory.push({ turn: state.turn - 1, ...pair,
          forceA: warForceSnapshot(civ.id), forceB: warForceSnapshot(other.id) });
      }
    }
    for (const [pairKey, pair] of activeWarPairs) {
      if (!currentWarPairs.has(pairKey)) warEndHistory.push({ turn: state.turn - 1, ...pair });
    }
    activeWarPairs.clear();
    for (const [pairKey, pair] of currentWarPairs) activeWarPairs.set(pairKey, pair);
    if ((turn + 1) % 10 === 0) {
      console.error(`[ai-benchmark] seed=${seed} turn=${state.turn - 1}/${options.turns} elapsed=${Math.round((Date.now() - started) / 1000)}s`);
    }
    if (warRallyStress) {
      const attacker = state.civs.find((candidate) => candidate.id === warRallyStress!.attackerId)!;
      const relation = attacker.diplomacy[warRallyStress.defenderId];
      const city = state.cities.find((candidate) => candidate.id === warRallyStress!.targetCityId);
      if (relation?.war && warRallyStress.declaredTurn === undefined) warRallyStress.declaredTurn = turn;
      if (warRallyStress.trace.length < 25) {
        const fieldUnits = state.units.filter((unit) => unit.owner === attacker.id &&
          !!(UNIT_BY_ID[unit.type]?.strength || UNIT_BY_ID[unit.type]?.rangedStrength || UNIT_BY_ID[unit.type]?.bombardStrength));
        const distances = city ? fieldUnits.map((unit) => hexDistance(unit, city)) : [];
        const defender = state.civs.find((candidate) => candidate.id === warRallyStress!.defenderId)!;
        const capital = (civId: number) => state.cities.find((candidate) => candidate.owner === civId && candidate.isCapital) ??
          state.cities.find((candidate) => candidate.owner === civId);
        const weightedStrength = (civId: number) => state.units.filter((unit) => unit.owner === civId).reduce((sum, unit) => {
          const def = UNIT_BY_ID[unit.type];
          return sum + (def?.strength ?? 0) + (def?.rangedStrength ?? def?.bombardStrength ?? 0) * 0.5;
        }, 0);
        warRallyStress.trace.push({ turn: state.turn, declared: !!relation?.war, warTurns: relation?.warTurns ?? 0,
          cityOwner: city?.owner ?? null, cityHp: city?.hp ?? null, forceWithin4: distances.filter((distance) => distance <= 4).length,
          forceWithin2: distances.filter((distance) => distance <= 2).length,
          rallyTarget: attacker.flags.aiWarRallyTargetCiv ?? null, friendship: !!relation?.friendship,
          peaceTurns: relation?.peaceTurns ?? 0, forceRatio: weightedStrength(attacker.id) / Math.max(1, weightedStrength(defender.id)),
          capitalDistance: capital(attacker.id) && capital(defender.id)
            ? hexDistance(capital(attacker.id)!, capital(defender.id)!) : null,
          activeWars: Object.values(attacker.diplomacy).filter((entry) => entry.war).length,
          units: fieldUnits.map((unit) => ({ type: unit.type, q: unit.q, r: unit.r, hp: unit.hp,
            distance: city ? hexDistance(unit, city) : null })).sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity)).slice(0, 8) });
      }
    }
    if (warStress && turn >= warStress.startedTurn && turn <= warStress.startedTurn + 9) {
      const attackerId = warStress.attackerId;
      const defenderId = warStress.defenderId;
      const targetCities = state.cities.filter((city) => warStress!.targetCityIds.includes(city.id));
      const fieldUnits = state.units.filter((unit) => unit.owner === attackerId && (() => {
        const def = UNIT_BY_ID[unit.type];
        return !!def && !!(def.strength || def.rangedStrength || def.bombardStrength) && def.class !== 'support';
      })());
      const militaryStrengthNow = (ownerId: number) => state.units.filter((unit) => unit.owner === ownerId).reduce((sum, unit) => {
        const def = UNIT_BY_ID[unit.type];
        return sum + (def?.strength ?? 0) + (def?.rangedStrength ?? def?.bombardStrength ?? 0) * 0.5;
      }, 0);
      const frontUnits = fieldUnits.map((unit) => {
        const city = targetCities.filter((target) => target.owner === defenderId)
          .sort((a, b) => hexDistance(unit, a) - hexDistance(unit, b))[0];
        const distance = city ? hexDistance(unit, city) : null;
        return { id: unit.id, type: unit.type, q: unit.q, r: unit.r, hp: unit.hp, moves: unit.moves,
          cityId: city?.id ?? null, distance,
          hasPathToAdjacentCity: city ? !!findPathToAdjacent(state, unit, city.q, city.r) : false };
      }).sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity)).slice(0, 10);
      const relation = state.civs.find((candidate) => candidate.id === attackerId)?.diplomacy[defenderId];
      warStress.trace.push({ turn: state.turn, war: !!relation?.war, warTurns: relation?.warTurns ?? 0,
        peaceTurns: relation?.peaceTurns ?? 0, attackerStrength: militaryStrengthNow(attackerId),
        defenderStrength: militaryStrengthNow(defenderId),
        peaceOfferPending: !!relation?.peaceOfferPending,
        peaceOfferTerms: relation?.peaceOfferTerms ? { fromCivId: relation.peaceOfferTerms.fromCivId,
          toCivId: relation.peaceOfferTerms.toCivId, goldFromOfferer: relation.peaceOfferTerms.goldFromOfferer ?? 0,
          goldFromRecipient: relation.peaceOfferTerms.goldFromRecipient ?? 0,
          cityFromOffererId: relation.peaceOfferTerms.cityFromOffererId ?? null,
          cityFromRecipientId: relation.peaceOfferTerms.cityFromRecipientId ?? null } : null,
        cities: targetCities.map((city) => ({ id: city.id, name: city.name, owner: city.owner,
          q: city.q, r: city.r, hp: city.hp, wallHp: city.wallHp ?? 0, urbanDefenseHp: city.urbanDefenseHp ?? 0 })),
        attackerUnitsWithin3: frontUnits.filter((unit) => (unit.distance ?? Infinity) <= 3).length,
        attackerUnits: frontUnits });
    }
    if (cityAssaultStress && !cityAssaultStress.result && turn <= cityAssaultStress.startedTurn + 20) {
      const attacker = state.civs.find((candidate) => candidate.id === cityAssaultStress!.attackerId)!;
      const relation = attacker.diplomacy[cityAssaultStress.defenderId];
      const city = state.cities.find((candidate) => candidate.id === cityAssaultStress!.targetCityId);
      const combatUnits = state.units.filter((unit) => unit.owner === attacker.id &&
        ((UNIT_BY_ID[unit.type]?.strength ?? 0) > 0 || (UNIT_BY_ID[unit.type]?.rangedStrength ?? 0) > 0 ||
          (UNIT_BY_ID[unit.type]?.bombardStrength ?? 0) > 0));
      const unitAtStart = cityAssaultStress.stagedUnitIds.filter((id) => combatUnits.some((unit) => unit.id === id)).length;
      const near2 = combatUnits.filter((unit) => !!city && hexDistance(unit, city) <= 2).length;
      const near4 = combatUnits.filter((unit) => !!city && hexDistance(unit, city) <= 4).length;
      cityAssaultStress.trace.push({ turn: state.turn, war: !!relation?.war, warTurns: relation?.warTurns ?? 0,
        peaceTurns: relation?.peaceTurns ?? 0, targetCityOwner: city?.owner ?? null,
        targetCityHp: city?.hp ?? null, targetWallHp: city?.wallHp ?? 0,
        targetUrbanDefenseHp: city?.urbanDefenseHp ?? 0, captured: city?.owner === attacker.id,
        stagedUnitsAlive: unitAtStart, attackerUnitsWithin2: near2, attackerUnitsWithin4: near4,
        attackerUnitHp: combatUnits.map((unit) => ({ id: unit.id, type: unit.type, hp: unit.hp,
          q: unit.q, r: unit.r, distance: city ? hexDistance(unit, city) : null }))
          .sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity)).slice(0, 8) });
      if (turn >= cityAssaultStress.startedTurn + 20) {
        const finalCity = state.cities.find((candidate) => candidate.id === cityAssaultStress!.targetCityId);
        const finalUnits = new Map(state.units.filter((unit) => unit.owner === attacker.id).map((unit) => [unit.id, unit.hp]));
        const hpLoss = [...cityAssaultStress.initialUnitHp].reduce((sum, [id, hp]) =>
          sum + Math.max(0, hp - (finalUnits.get(id) ?? 0)), 0);
        const lostUnits = [...cityAssaultStress.initialUnitHp.keys()].filter((id) => !finalUnits.has(id)).length;
        const captured = finalCity?.owner === attacker.id;
        cityAssaultStress.result = { afterTurns: turn - cityAssaultStress.startedTurn, captured,
          cityOwner: finalCity?.owner ?? null,
          cityDamage: finalCity ? Math.max(0, cityAssaultStress.initialCityHp - finalCity.hp) : cityAssaultStress.initialCityHp,
          cityHp: finalCity?.hp ?? null, wallHp: finalCity?.wallHp ?? 0, urbanDefenseHp: finalCity?.urbanDefenseHp ?? 0,
          attackerUnitHpLoss: hpLoss, attackerUnitsLost: lostUnits, attackerUnitsWithin2: near2,
          warStillActive: !!relation?.war, peaceTurnsRemaining: relation?.peaceTurns ?? 0,
          reassessedPeace: !relation?.war && (relation?.peaceTurns ?? 0) > 0,
          objectiveProgress: captured || hpLoss > 0 || (finalCity !== undefined && finalCity.hp < cityAssaultStress.initialCityHp) };
      }
    }
    if (expansionDiagnosticsEnabled && cityIdsBeforeTurn && settlersBeforeTurn) {
      for (const civ of state.civs.filter((candidate) => !candidate.isCityState)) {
        const events = expansionEvents.get(civ.id) ?? { founded: [], settlersProduced: 0, settlersLost: [] };
        events.founded.push(...state.cities.filter((city) => city.owner === civ.id && !cityIdsBeforeTurn.has(city.id))
          .map((city) => city.name));
        events.settlersProduced += state.units.filter((unit) => unit.owner === civ.id && unit.type === 'settler' &&
          !settlersBeforeTurn.some((before) => before.id === unit.id)).length;
        for (const before of settlersBeforeTurn.filter((unit) => unit.owner === civ.id)) {
          const after = state.units.find((unit) => unit.id === before.id);
          if (!after || after.owner !== civ.id) {
            const foundedAtSettlerTile = state.cities.some((city) => city.owner === civ.id &&
              city.q === before.q && city.r === before.r && !cityIdsBeforeTurn.has(city.id));
            const turnUnitActions = unitTurnObservations.get(before.owner) ?? new Map();
            const settlerAction = turnUnitActions.get(before.id);
            const nearbyMilitaryActions = [...turnUnitActions.values()]
              .filter((action) => action.type !== 'settler' && action.type !== 'builder' && action.type !== 'trader' &&
                action.type !== 'missionary' && action.type !== 'naturalist' && action.type !== 'archaeologist' &&
                action.type !== 'rockBand' && action.type !== 'spy' &&
                ((UNIT_BY_ID[action.type]?.strength ?? 0) > 0 || (UNIT_BY_ID[action.type]?.rangedStrength ?? 0) > 0) &&
                hexDistance(action, before) <= 5)
              .map((action) => ({ unitId: action.unitId, type: action.type, q: action.q, r: action.r,
                movesBefore: action.movesBefore, movesAfter: action.movesAfter, hpBefore: action.hpBefore,
                hpAfter: action.hpAfter, moved: action.moved, attacked: action.attacked,
                decisionReason: action.decisionReason }));
            events.settlersLost.push({ id: before.id, q: before.q, r: before.r,
              capturedBy: after ? after.owner : null, cityFoundedSameTurn: foundedAtSettlerTile,
              settlerAction: settlerAction ? { q: settlerAction.q, r: settlerAction.r,
                movesBefore: settlerAction.movesBefore, movesAfter: settlerAction.movesAfter,
                decisionReason: settlerAction.decisionReason } : null,
              nearbyMilitaryActions,
              ...(expansionDiagnosticsEnabled ? {
                nearbyBarbariansBeforeTurn: before.nearbyBarbarians,
                nearbyMilitaryBeforeTurn: before.nearbyMilitary,
                barbariansOnTileAfterTurn: after ? state.units.filter((enemy) => enemy.owner === -1 &&
                  enemy.q === after.q && enemy.r === after.r && enemy.id !== after.id)
                  .map((enemy) => ({ id: enemy.id, type: enemy.type })) : [],
              } : {}),
            });
            if (!foundedAtSettlerTile) {
              const totals = settlerLossTotals.get(civ.id) ?? { captured: 0, killed: 0 };
              if (after && after.owner !== civ.id) totals.captured++;
              else totals.killed++;
              settlerLossTotals.set(civ.id, totals);
            }
          }
        }
        expansionEvents.set(civ.id, events);
      }
    }
    if (expansionDiagnosticsEnabled && state.turn % 10 === 0) {
      for (const civ of state.civs.filter((candidate) => !candidate.isCityState && candidate.alive)) {
        const cities = state.cities.filter((city) => city.owner === civ.id);
        const onMapSettlers = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'settler');
        const queuedSettlers = state.cities.filter((city) => city.owner === civ.id)
          .reduce((count, city) => count + city.production.filter((item) => item.kind === 'unit' && item.id === 'settler').length, 0);
        const timeline = expansionTimeline.get(civ.id) ?? [];
        const events = expansionEvents.get(civ.id) ?? { founded: [], settlersProduced: 0, settlersLost: [] };
        timeline.push({ turn: state.turn, cityCount: cities.length,
          foundedSincePreviousSample: events.founded,
          settlersProducedSincePreviousSample: events.settlersProduced,
          settlersLostSincePreviousSample: events.settlersLost,
          settlersOnMap: onMapSettlers.length, settlersInProduction: queuedSettlers,
          settlerTargets: onMapSettlers.map((unit) => ({ id: unit.id, q: unit.q, r: unit.r,
            target: unit.aiSettleTarget ?? null, retryTurn: unit.aiSettleRetryTurn ?? null })),
          culture: Number(civYields(state, civ).culture.toFixed(1)), civics: civ.civics.length,
          production: cities.map((city) => ({ name: city.name, pop: city.pop,
            queue: city.production[0] ? `${city.production[0].kind}:${city.production[0].id}` : null })) });
        expansionTimeline.set(civ.id, timeline);
        expansionEvents.set(civ.id, { founded: [], settlersProduced: 0, settlersLost: [] });
      }
    }
    if (warStress && turn === warStress.startedTurn + 9 && !warStress.result) {
      const attacker = state.civs.find((candidate) => candidate.id === warStress!.attackerId)!;
      const defender = state.civs.find((candidate) => candidate.id === warStress!.defenderId)!;
      const remainingUnits = new Map(state.units.filter((unit) => unit.owner === defender.id).map((unit) => [unit.id, unit.hp]));
      const hpLoss = [...warStress.initialUnitHp].reduce((sum, [id, hp]) => sum + Math.max(0, hp - (remainingUnits.get(id) ?? 0)), 0);
      const capturedCities = warStress.targetCityIds.filter((id) => state.cities.find((city) => city.id === id)?.owner === attacker.id).length;
      const nonMilitary = new Set(['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'greatPerson', 'rockBand', 'spy']);
      const occupiedTilesNearCities = state.units.filter((unit) => unit.owner === attacker.id && !nonMilitary.has(unit.type) &&
        state.cities.some((city) => city.owner === defender.id && hexDistance(unit, city) <= 2)).length;
      const finalRelation = attacker.diplomacy[defender.id];
      const warStillActive = !!finalRelation?.war;
      const reassessedPeace = !warStillActive && (finalRelation?.peaceTurns ?? 0) > 0;
      const objectiveProgress = hpLoss > 0 || capturedCities > 0 || occupiedTilesNearCities > 0;
      warStress.result = { afterTurns: 10, hpLoss, capturedCities, attackerUnitsNearTargetCities: occupiedTilesNearCities,
        warStillActive, warTurnsRemaining: finalRelation?.warTurns ?? 0,
        peaceTurnsRemaining: finalRelation?.peaceTurns ?? 0, reassessedPeace,
        objectiveProgress, acceptableOutcome: objectiveProgress || reassessedPeace };
    }
    if (turn % 15 === 14 && campWindow) {
      for (const [civId, camps] of campWindow) {
        const stats = campResponse.get(civId) ?? { eligible: 0, successful: 0, routeEligible: 0,
          routeProgressed: 0, failedExamples: [] };
        const army = state.units.filter((unit) => unit.owner === civId &&
          !['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'greatPerson', 'rockBand', 'spy'].includes(unit.type));
        for (const start of camps) {
          stats.eligible += 1;
          const stillExists = state.tiles.some((tile) => tile.q === start.q && tile.r === start.r && tile.barbCamp);
          const nearest = stillExists && army.length
            ? Math.min(...army.map((unit) => hexDistance(unit, start))) : Infinity;
          const pathCost = stillExists ? nearestCampPathCost(army, start) : null;
          if (start.nearestPathCost !== null && pathCost !== null) {
            stats.routeEligible++;
            if (pathCost < start.nearestPathCost) stats.routeProgressed++;
          }
          if (!stillExists || nearest <= 3 || nearest < start.nearestMilitary) stats.successful += 1;
          else if (stats.failedExamples.length < 6) stats.failedExamples.push({
            camp: `${start.q},${start.r}`, startNearest: Number.isFinite(start.nearestMilitary) ? start.nearestMilitary : null,
            endNearest: Number.isFinite(nearest) ? nearest : null, campStillExists: stillExists,
            startUnits: start.nearestUnits,
            endUnits: army.slice().sort((a, b) => hexDistance(a, start) - hexDistance(b, start)).slice(0, 3)
              .map((unit) => ({ id: unit.id, type: unit.type, q: unit.q, r: unit.r, hp: unit.hp })),
          });
        }
        campResponse.set(civId, stats);
      }
      campWindow = undefined;
    }
    if (turn % 12 === 11 && settlerWindow) {
      for (const [civId, settlers] of settlerWindow) {
        const stats = settlerPathResponse.get(civId) ?? { observed: 0, eligible: 0, progressed: 0, stalledExamples: [] };
        stats.observed += settlerObservationWindow?.get(civId) ?? 0;
        for (const start of settlers) {
          stats.eligible += 1;
          const founded = state.cities.some((city) => city.owner === civId &&
            city.q === start.targetQ && city.r === start.targetR);
          const currentCityCount = state.cities.filter((city) => city.owner === civId).length;
          const unit = state.units.find((candidate) => candidate.id === start.id && candidate.owner === civId);
          const path = unit && canFoundCity(state, civId, start.targetQ, start.targetR).ok
            ? findPath(state, unit, start.targetQ, start.targetR, { ignoreUnits: true }) : null;
          const foundedAnyCity = currentCityCount > start.cityCount;
          if (founded || foundedAnyCity || path && path.cost < start.pathCost) stats.progressed += 1;
          else if (stats.stalledExamples.length < 6) stats.stalledExamples.push({
            unitId: start.id, start: `${start.q},${start.r}`, end: unit ? `${unit.q},${unit.r}` : null,
            target: `${start.targetQ},${start.targetR}`, startPathCost: start.pathCost,
            endPathCost: path?.cost ?? null, moves: unit?.moves ?? null,
            destination: unit?.destination ?? null, sleeping: !!unit?.sleeping,
            cityCountChange: currentCityCount - start.cityCount,
          });
        }
        settlerPathResponse.set(civId, stats);
      }
      settlerWindow = undefined;
      settlerObservationWindow = undefined;
    }
  }
  const majors = state.civs.filter((civ) => !civ.isCityState);
  const summary = majors.map((civ) => {
    const cities = state.cities.filter((city) => city.owner === civ.id);
    const military = state.units.filter((unit) => unit.owner === civ.id &&
      !['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'greatPerson', 'rockBand', 'spy'].includes(unit.type));
    const settlerTargetCounts = new Map<string, number>();
    for (const unit of state.units.filter((candidate) => candidate.owner === civ.id && candidate.type === 'settler' && candidate.aiSettleTarget)) {
      const key = `${unit.aiSettleTarget!.q},${unit.aiSettleTarget!.r}`;
      settlerTargetCounts.set(key, (settlerTargetCounts.get(key) ?? 0) + 1);
    }
    const duplicateSettlerTargets = [...settlerTargetCounts].filter(([, count]) => count > 1).map(([target, count]) => ({ target, count }));
    const settlers = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'settler').map((unit) => {
      const spot = unit.aiSettleTarget ?? bestSettleSpot(state, civ, unit.q, unit.r, 14,
        (tile) => !!findPath(state, unit, tile.q, tile.r, { ignoreUnits: false }));
      let cartographyTarget: string | null = null;
      if (!unit.aiSettleTarget && civ.techs.includes('shipbuilding') && !civ.techs.includes('cartography')) {
        const landReachableSpot = bestSettleSpot(state, civ, unit.q, unit.r, state.width + state.height,
          (tile) => !!findPath(state, unit, tile.q, tile.r, { ignoreUnits: true }));
        if (!landReachableSpot) {
        civ.techs.push('cartography');
        const oceanReachableSpot = bestSettleSpot(state, civ, unit.q, unit.r, state.width + state.height,
          (tile) => !!findPath(state, unit, tile.q, tile.r, { ignoreUnits: true }));
        civ.techs.pop();
        if (oceanReachableSpot) cartographyTarget = `${oceanReachableSpot.q},${oceanReachableSpot.r}`;
        }
      }
      const closedBorderOwners = [...new Set(state.tiles.filter((tile) => tile.owner !== undefined && tile.owner >= 0 &&
        tile.owner !== civ.id && !civ.diplomacy[tile.owner]?.openBorders &&
        Math.max(Math.abs(unit.q - tile.q), Math.abs(unit.r - tile.r), Math.abs(unit.q + unit.r - tile.q - tile.r)) <= 3)
        .map((tile) => tile.owner!))];
      return { q: unit.q, r: unit.r, moves: unit.moves, sleeping: !!unit.sleeping,
        fortified: unit.fortified > 0, destination: unit.destination ?? null,
        currentTileLegal: canFoundCity(state, civ.id, unit.q, unit.r).ok,
        retryTurn: unit.aiSettleRetryTurn ?? null,
        aiTarget: unit.aiSettleTarget ? `${unit.aiSettleTarget.q},${unit.aiSettleTarget.r}` : null,
        target: spot ? `${spot.q},${spot.r}` : null,
        targetIfCartography: cartographyTarget,
        targetStillLegal: spot ? canFoundCity(state, civ.id, spot.q, spot.r).ok : false,
        legalSiteCount: state.tiles.reduce((count, tile) => count + Number(canFoundCity(state, civ.id, tile.q, tile.r).ok), 0),
        closedBorderOwnersNear: closedBorderOwners,
        nearbyTiles: spot ? undefined : state.tiles.filter((tile) =>
          Math.max(Math.abs(unit.q - tile.q), Math.abs(unit.r - tile.r), Math.abs(unit.q + unit.r - tile.q - tile.r)) <= 1)
          .map((tile) => ({ q: tile.q, r: tile.r, terrain: tile.terrain, feature: tile.feature ?? null,
            owner: tile.owner ?? null, enterable: canEnterTile(state, unit, tile, false) })),
        stepsAway: spot ? Math.max(Math.abs(unit.q - spot.q), Math.abs(unit.r - spot.r), Math.abs(unit.q + unit.r - spot.q - spot.r)) : null };
    });
    const queued = cities.map((city) => city.production[0]?.id).filter(Boolean);
    const establishedCities = cities.filter((city) => city.pop >= 2).length;
    const camps = state.tiles.filter((tile) => tile.barbCamp);
    const nearbyCamps = camps.filter((camp) => cities.some((city) =>
      Math.max(Math.abs(city.q - camp.q), Math.abs(city.r - camp.r), Math.abs(city.q + city.r - camp.q - camp.r)) <= 8));
    const fieldUnitsNearCamps = military.filter((unit) => nearbyCamps.some((camp) =>
      Math.max(Math.abs(unit.q - camp.q), Math.abs(unit.r - camp.r), Math.abs(unit.q + unit.r - camp.q - camp.r)) <= 3)).length;
    const warOpponents = Object.entries(civ.diplomacy).filter(([, relation]) => relation.war).map(([id]) => Number(id));
    const yields = civYields(state, civ);
    const unitTypeCounts = Object.fromEntries([...new Set(state.units.filter((unit) => unit.owner === civ.id).map((unit) => unit.type))]
      .map((type) => [type, state.units.filter((unit) => unit.owner === civ.id && unit.type === type).length]));
    const civDef = CIV_BY_ID[civ.civ];
    const declaredUniqueUnitIds = [...new Set([
      civDef?.uniqueUnit, civDef?.leaderUniqueUnit, ...(civDef?.additionalUniqueUnits ?? []),
    ].filter((id): id is string => !!id))];
    const availableUnitIds = new Set(availableUnitsForCiv(state, civ).map((unit) => unit.id));
    const uniqueMilitaryUnitStatus = declaredUniqueUnitIds.flatMap((id) => {
      const unit = UNIT_BY_ID[id];
      if (!unit || (!unit.strength && !unit.rangedStrength && !unit.bombardStrength)) return [];
      const fielded = state.units.filter((candidate) => candidate.owner === civ.id && candidate.type === id).length;
      const queued = cities.reduce((count, city) => count + city.production.filter((item) => item.kind === 'unit' && item.id === id).length, 0);
      const trainableCities = unit ? cities.filter((city) => unitBuildBlocker(state, civ, unit, city) === null) : [];
      const buildBlockers = unit ? [...new Set(cities.map((city) => unitBuildBlocker(state, civ, unit, city)).filter((reason): reason is string => !!reason))] : [];
      const resourceAccess = unit.resource ? strategicResourceAccessCount(state, civ, unit.resource) : undefined;
      const resourceTiles = unit.resource ? state.tiles.filter((tile) => tile.resource === unit.resource) : [];
      const builders = state.units.filter((candidate) => candidate.owner === civ.id && candidate.type === 'builder');
      return [{ id, name: unit.name, era: unit.era, tech: unit.tech ?? null, civic: unit.civic ?? null,
        techUnlocked: !unit.tech || civ.techs.includes(unit.tech), civicUnlocked: !unit.civic || civ.civics.includes(unit.civic),
        resource: unit.resource ?? null, resourceAccess: resourceAccess ?? null,
        resourceCopiesOnMap: resourceTiles.length,
        resourceCopiesKnown: resourceTiles.filter((tile) => !!civ.explored[tileKey(tile.q, tile.r)]).length,
        resourceCopiesOwned: resourceTiles.filter((tile) => tile.owner === civ.id).length,
        resourceCopiesOwnedImproved: resourceTiles.filter((tile) => tile.owner === civ.id && tile.improvement && !tile.improvementPillaged).length,
        resourceTiles: resourceTiles.map((tile) => ({ q: tile.q, r: tile.r, owner: tile.owner ?? null,
          terrain: tile.terrain, feature: tile.feature ?? null, cityId: tile.cityId ?? null,
          improvement: tile.improvement ?? null, pillaged: !!tile.improvementPillaged,
          known: !!civ.explored[tileKey(tile.q, tile.r)],
          occupants: state.units.filter((candidate) => candidate.q === tile.q && candidate.r === tile.r)
            .map((candidate) => ({ id: candidate.id, type: candidate.type, owner: candidate.owner })),
          builderOptions: builders.flatMap((builder) => validImprovementsForTile(state,
            { ...builder, q: tile.q, r: tile.r }, tile).map((improvement) => improvement.id)),
          nearestBuilderDistance: builders.length ? Math.min(...builders.map((builder) => hexDistance(builder, tile))) : null,
          builderPaths: builders.map((builder) => ({ builderId: builder.id,
            steps: findPath(state, builder, tile.q, tile.r)?.tiles.length ?? null })) })),
        builders: builders.map((builder) => ({ q: builder.q, r: builder.r, charges: builder.charges ?? 0,
          moves: builder.moves, sleeping: !!builder.sleeping })),
        availableNow: availableUnitIds.has(id), trainableNow: trainableCities.length > 0,
        trainableCityCount: trainableCities.length, buildBlockers, fielded, queued }];
    });
    const districtCounts = state.tiles.filter((tile) => tile.owner === civ.id && tile.district?.complete && !tile.district.pillaged)
      .reduce<Record<string, number>>((counts, tile) => {
        const type = DISTRICT_BY_ID[tile.district!.type]?.replaces ?? tile.district!.type;
        counts[type] = (counts[type] ?? 0) + 1;
        return counts;
      }, {});
    const declaredUniqueDistrictIds = new Set([
      civDef?.uniqueDistrict, ...(civDef?.additionalUniqueDistricts ?? []),
    ].filter((id): id is string => !!id));
    const uniqueDistrictCounts = state.tiles.filter((tile) => tile.owner === civ.id && tile.district?.complete &&
      !tile.district.pillaged && declaredUniqueDistrictIds.has(tile.district.type))
      .reduce<Record<string, number>>((counts, tile) => {
        const id = tile.district!.type;
        counts[id] = (counts[id] ?? 0) + 1;
        return counts;
      }, {});
    const progress = victoryProgress(state, civ);
    return {
      name: civDisplayName(civ), alive: civ.alive, cities: cities.length,
      ...(settlementDiagnosticsEnabled && cities.length <= 3 ? {
        legalFoundingSites: state.tiles.reduce((count, tile) =>
          count + Number(canFoundCity(state, civ.id, tile.q, tile.r).ok), 0),
        nearestLegalFoundingSites: cities.map((city) => ({
          city: city.name,
          sites: state.tiles.filter((tile) => canFoundCity(state, civ.id, tile.q, tile.r).ok)
            .sort((a, b) => hexDistance(city, a) - hexDistance(city, b))
            .slice(0, 6).map((tile) => ({
              q: tile.q, r: tile.r, distance: hexDistance(city, tile), terrain: tile.terrain,
              feature: tile.feature ?? null, owner: tile.owner ?? null, continent: tile.continent,
              explored: !!civ.explored[tileKey(tile.q, tile.r)],
            })),
        })),
        reachableFoundingSites: cities.map((city) => {
          const template = state.units.find((unit) => unit.owner === civ.id);
          const probe = template ? { ...template, type: 'settler' as const, q: city.q, r: city.r, moves: 2, maxMoves: 2 } : undefined;
          const spot = probe && bestSettleSpot(state, civ, city.q, city.r, state.width + state.height,
            (tile) => !!findPath(state, probe, tile.q, tile.r, { ignoreUnits: true }));
          const borderOpenProbe = probe ? { ...probe, ignoresClosedBorders: true } : undefined;
          const spotIfBordersOpen = borderOpenProbe && bestSettleSpot(state, civ, city.q, city.r, state.width + state.height,
            (tile) => !!findPath(state, borderOpenProbe, tile.q, tile.r, { ignoreUnits: true }));
          return { city: city.name, hasReachableSite: template ? !!spot : true,
            hasReachableSiteIfBordersOpen: template ? !!spotIfBordersOpen : true };
        }),
      } : {}),
      population: cities.reduce((sum, city) => sum + city.pop, 0),
      citiesPop2Plus: establishedCities, policies: civ.policies,
      ...(expansionDiagnosticsEnabled ? {
        completedTechnologies: civ.techs,
        completedCivics: civ.civics,
        currentCivic: civ.civic ?? null,
        unlockedPolicyIds: unlockedPolicies(state, civ).map((policy) => policy.id),
        districtCounts,
        uniqueDistrictCounts,
      } : {}),
      era: civ.era, technologies: civ.techs.length, civics: civ.civics.length, military: military.length,
      aiVictoryGoal: civ.aiVictoryGoal ?? null, civicGoal: civ.civicGoal ?? null, currentCivic: civ.civic ?? null,
      ...(warRallyDiagnosticsEnabled ? { warRally: {
        targetCivId: civ.flags.aiWarRallyTargetCiv === undefined ? null : civ.flags.aiWarRallyTargetCiv - 1,
        targetLeader: civ.flags.aiWarRallyTargetCiv === undefined ? null :
          civDisplayName(state.civs.find((candidate) => candidate.id === civ.flags.aiWarRallyTargetCiv! - 1) ?? civ),
        startedTurn: civ.flags.aiWarRallyStartedTurn ?? null,
        forces: state.civs.filter((other) => !other.isCityState && other.alive && other.id !== civ.id).map((other) => {
          const relation = civ.diplomacy[other.id];
          const city = state.cities.find((candidate) => candidate.owner === other.id && candidate.isCapital) ??
            state.cities.find((candidate) => candidate.owner === other.id);
          const units = state.units.filter((unit) => unit.owner === civ.id &&
            UNIT_BY_ID[unit.type]?.domain === 'land' && (UNIT_BY_ID[unit.type]?.strength ?? 0) > 0);
          const capturers = units.filter((unit) => {
            const def = UNIT_BY_ID[unit.type];
            return !!def && (def.class === 'melee' || def.class === 'antiCavalry' ||
              def.class === 'cavalry' && def.cavalryRole !== 'ranged');
          });
          return { other: civDisplayName(other), met: !!relation?.met, war: !!relation?.war,
            friendship: !!relation?.friendship, peaceTurns: relation?.peaceTurns ?? 0,
            cooldownUntil: relation?.aiWarCooldownUntilTurn ?? 0,
            forceRatio: Number((civFieldStrengthEstimate(state, civ.id, other.id) /
              Math.max(1, civFieldStrengthEstimate(state, other.id, civ.id))).toFixed(2)),
            landUnits: units.length, capturers: capturers.length,
            nearbyCapturers: city ? capturers.filter((unit) => hexDistance(unit, city) <= 12).length : 0,
            capitalDistance: city ? hexDistance(state.cities.find((candidate) => candidate.owner === civ.id && candidate.isCapital) ??
              { q: 0, r: 0 }, city) : null,
            units: units.map((unit) => ({ type: unit.type, q: unit.q, r: unit.r, hp: unit.hp,
              distanceToCapital: city ? hexDistance(unit, city) : null })) };
        }),
      } } : {}),
      uniqueMilitaryUnitStatus,
      barbarianCampsWithin8: nearbyCamps.length, militaryUnitsWithin3OfThoseCamps: fieldUnitsNearCamps,
      barbarianCamp15TurnResponse: (() => {
        const response = campResponse.get(civ.id) ?? { eligible: 0, successful: 0, routeEligible: 0,
          routeProgressed: 0, failedExamples: [] };
        return { ...response,
          rate: response.eligible ? Number((response.successful / response.eligible).toFixed(2)) : null,
          routeProgressRate: response.routeEligible
            ? Number((response.routeProgressed / response.routeEligible).toFixed(2)) : null };
      })(),
      settlerPath12TurnResponse: (() => {
        const response = settlerPathResponse.get(civ.id) ?? { observed: 0, eligible: 0, progressed: 0, stalledExamples: [] };
        return { ...response,
          coverage: response.observed ? Number((response.eligible / response.observed).toFixed(2)) : null,
          rate: response.eligible ? Number((response.progressed / response.eligible).toFixed(2)) : null };
      })(),
      ...(expansionDiagnosticsEnabled ? { settlerLosses: settlerLossTotals.get(civ.id) ?? { captured: 0, killed: 0 } } : {}),
      duplicateSettlerTargets,
      unitControl: (() => {
        const control = unitControl.get(civ.id) ?? { eligible: 0, acted: 0, repeatedNoOpOrders: 0, maxNoOpStreak: 0,
          unactedByType: {}, unactedExamples: [], failedExamples: [] };
        return { ...control, rate: control.eligible ? Number((control.acted / control.eligible).toFixed(3)) : null };
      })(),
      unitDecisionReasons: Object.fromEntries(unitDecisionReasonCounts.get(civ.id) ?? []),
      ...(expansionDiagnosticsEnabled ? { builderDecisionHistory: builderDecisionHistory.get(civ.id) ?? [] } : {}),
      campDecisionTargets: Object.fromEntries(campDecisionTargetCounts.get(civ.id) ?? []),
      campRetreatTargets: Object.fromEntries(campRetreatTargetCounts.get(civ.id) ?? []),
      plan: civ.aiVictoryGoal,
      victoryProgress: progress,
      ...(civ.aiVictoryGoal === 'culture' ? { culturePlan: {
        plannedBuilding: ['amphitheater', 'marae', 'artMuseum', 'archaeologicalMuseum', 'broadcastCenter', 'filmStudio']
          [(civ.flags.aiCultureTheaterBuilding ?? 0) - 1] ?? null,
        plannedCity: state.cities.find((city) => city.id === (civ.flags.aiCultureTheaterCity ?? 0) - 1)?.name ?? null,
        tourismPerTurn: Number(yields.tourism.toFixed(1)),
        accumulatedTourism: Number(civ.tourism.toFixed(1)),
        greatWorks: civ.greatWorks,
        greatWorkWritings: civ.greatWorkWritings,
        greatWorkArts: civ.greatWorkArts,
        greatWorkMusic: civ.greatWorkMusic,
        domesticTourists: domesticTourists(civ),
        visitingTourists: visitingTourists(state, civ),
        theaterSquares: state.tiles.filter((tile) => tile.owner === civ.id && tile.district?.complete &&
          (DISTRICT_BY_ID[tile.district.type]?.replaces ?? tile.district.type) === 'theaterSquare').length,
        amphitheaters: cities.filter((city) => cityBuildings(state, city).some((id) =>
          id === 'amphitheater' || BUILDING_BY_ID[id]?.replaces === 'amphitheater')).length,
        museums: cities.reduce((count, city) => count + Number(cityBuildings(state, city).some((id) =>
          ['artMuseum', 'archaeologicalMuseum'].includes(id))), 0),
        broadcastCenters: cities.filter((city) => cityBuildings(state, city).some((id) =>
          id === 'broadcastCenter' || BUILDING_BY_ID[id]?.replaces === 'broadcastCenter')).length,
        naturalists: state.units.filter((unit) => unit.owner === civ.id && unit.type === 'naturalist').length,
        rockBands: state.units.filter((unit) => unit.owner === civ.id && unit.type === 'rockBand').length,
        rivalTourism: state.civs.filter((other) => other.alive && !other.isCityState && other.id !== civ.id)
          .map((other) => ({ name: civDisplayName(other), pressure: Number((civ.tourismPressure[other.id] ?? 0).toFixed(1)),
            visitingTourists: visitingTouristsFrom(state, civ, other), domesticTourists: domesticTourists(other) })),
      } } : {}),
      victoryGoalScores: Object.fromEntries(Object.entries(aiVictoryGoalScores(state, civ))
        .map(([goal, score]) => [goal, Number(score.toFixed(2))])),
      religion: {
        pantheon: civ.pantheon,
        founded: state.religions.some((religion) => religion.founder === civ.id),
        religionId: civ.religion,
        prophetPoints: Number((civ.greatPeoplePoints.prophet ?? 0).toFixed(1)),
        holySitesBuilt: state.tiles.filter((tile) => tile.owner === civ.id &&
          (tile.district?.type === 'holySite' || tile.district?.type === 'lavra')).length,
        holySitesQueued: cities.reduce((count, city) => count + city.production.filter((item) => item.kind === 'district' &&
          (item.id === 'holySite' || item.id === 'lavra')).length, 0),
        shrines: cities.filter((city) => city.buildings.includes('shrine')).length,
        faithIncome: Number(yields.faithIncome.toFixed(1)),
      },
      research: civ.researching ? { id: civ.researching, progress: Math.round(civ.researchProgress), cost: techCost(state, civ.researching), goal: civ.researchGoal } : null,
      civic: civ.civic ? { id: civ.civic, progress: Math.round(civ.civicProgress), cost: civicCost(state, civ.civic), goal: civ.civicGoal } : null,
      science: Number(yields.science.toFixed(1)), culture: Number(yields.culture.toFixed(1)),
      cityCulture: cities.map((city) => ({
        name: city.name,
        foundedTurn: city.foundedTurn,
        population: city.pop,
        focus: city.focus,
        yields: Object.fromEntries(Object.entries(cityStats(state, city).yields)
          .map(([yieldType, amount]) => [yieldType, Number(amount.toFixed(1))])),
        monument: city.buildings.includes('monument'),
        queue: city.production[0] ? { kind: city.production[0].kind, id: city.production[0].id,
          progress: Number(city.production[0].progress.toFixed(1)),
          cost: productionCost(state, city, city.production[0]) } : null,
      })),
      netGold: Number(yields.goldIncome.toFixed(1)),
      goldBreakdown: { gross: Number(yields.yields.gold.toFixed(1)), cityAndBuildingMaintenance: Number(yields.maintenance.toFixed(1)),
        unitMaintenance: Number(yields.unitMaintenance.toFixed(1)) },
      unitTypeCounts,
      wars: warOpponents.length, warOpponents,
      diplomacy: Object.entries(civ.diplomacy).flatMap(([otherId, relation]) => {
        if (!relation.met || Number(otherId) === civ.id) return [];
        const other = state.civs.find((candidate) => candidate.id === Number(otherId));
        return [{ other: other ? civDisplayName(other) : otherId, attitude: relation.attitude,
          war: relation.war, warTurns: relation.warTurns ?? 0, denounced: relation.denounced,
          friendship: relation.friendship, openBorders: relation.openBorders }];
      }),
      foreignCitiesHeld: cities.filter((city) => city.originalOwner !== civ.id).length,
      queued, score: progress.score,
      settlers,
    };
  });
  const tradeEvaluationCounts = aiTradeObservations.reduce((counts, observation) => {
    counts[observation.outcome]++;
    counts.byKind[observation.kind]++;
    return counts;
  }, {
    'no-stock': 0, 'reserved-for-own-demand': 0, 'blocked-by-war': 0,
    'offer-pending': 0, 'blocked-by-pending-offer': 0, completed: 0, 'transfer-failed': 0,
    byKind: { luxury: 0, strategic: 0 },
  });
  const tradeEvaluationByResource = aiTradeObservations.reduce<Record<string, {
    name: string; kind: 'luxury' | 'strategic'; outcomes: Record<string, number>;
    requestedCopiesEvaluated: number; completedCopies: number; offeredCopies: number;
    partialFills: number; pairs: Record<string, number>;
  }>>((groups, observation) => {
    const resource = RESOURCE_BY_ID[observation.resourceId];
    const group = groups[observation.resourceId] ??= {
      name: resource?.name ?? observation.resourceId, kind: observation.kind,
      outcomes: {}, requestedCopiesEvaluated: 0, completedCopies: 0, offeredCopies: 0, partialFills: 0, pairs: {},
    };
    group.outcomes[observation.outcome] = (group.outcomes[observation.outcome] ?? 0) + 1;
    group.requestedCopiesEvaluated += observation.requestedAmount ?? observation.amount;
    if (observation.outcome === 'completed') group.completedCopies += observation.amount;
    if (observation.outcome === 'offer-pending') group.offeredCopies += observation.amount;
    if (observation.amount < (observation.requestedAmount ?? observation.amount) &&
        ['completed', 'offer-pending'].includes(observation.outcome)) group.partialFills++;
    const buyer = state.civs.find((civ) => civ.id === observation.buyerId);
    const seller = state.civs.find((civ) => civ.id === observation.sellerId);
    const pair = `${buyer ? civDisplayName(buyer) : observation.buyerId} -> ${seller ? civDisplayName(seller) : observation.sellerId}`;
    group.pairs[pair] = (group.pairs[pair] ?? 0) + 1;
    return groups;
  }, {});
  if (aiTradeStress && !aiTradeStress.humanRole) {
    const stressObservations = aiTradeObservations.filter((entry) => entry.buyerId === aiTradeStress!.buyerId &&
      entry.sellerId === aiTradeStress!.sellerId && entry.resourceId === aiTradeStress!.resourceId);
    const completed = stressObservations.filter((entry) => entry.outcome === 'completed').length;
    const activeDeals = (state.strategicResourceAccessDeals ?? []).filter((deal) => deal.turnsRemaining > 0 &&
      deal.resourceId === aiTradeStress!.resourceId && deal.buyerId === aiTradeStress!.buyerId &&
      deal.sellerId === aiTradeStress!.sellerId).length;
    const initialNeeds = aiTradeStress.initialNeeds ?? [];
    const expectedActiveDeals = state.ruleset === 'gatheringStorm' ? 0 : 1;
    if (completed !== 1 || activeDeals !== expectedActiveDeals ||
        stressObservations.some((entry) => entry.outcome === 'transfer-failed') ||
        (aiTradeMultiNeedStressEnabled && (initialNeeds.length < 2 ||
          initialNeeds[0]?.resourceId === aiTradeStress.resourceId || initialNeeds[1]?.resourceId !== aiTradeStress.resourceId))) {
      throw new Error(`AI trade stress failed: completed=${completed}, activeDeals=${activeDeals}, expected=${expectedActiveDeals}` +
        `${aiTradeMultiNeedStressEnabled ? `, initialNeeds=${initialNeeds.map((need) => need.resourceId).join(',')}` : ''}.`);
    }
  }
  if (aiTradeStress?.humanRole) {
    const stressObservations = aiTradeObservations.filter((entry) => entry.buyerId === aiTradeStress!.buyerId &&
      entry.sellerId === aiTradeStress!.sellerId && entry.resourceId === aiTradeStress!.resourceId);
    const pendingBuyer = state.civs.find((civ) => civ.id === aiTradeStress!.buyerId)?.diplomacy[aiTradeStress.sellerId]?.tradeOfferPending;
    const pendingSeller = state.civs.find((civ) => civ.id === aiTradeStress!.sellerId)?.diplomacy[aiTradeStress.buyerId]?.tradeOfferPending;
    const pendingResourceDeals = [...(state.strategicResourceAccessDeals ?? []), ...(state.luxuryResourceDeals ?? [])]
      .filter((deal) => deal.resourceId === aiTradeStress!.resourceId && deal.turnsRemaining > 0 &&
        ((deal.buyerId === aiTradeStress!.buyerId && deal.sellerId === aiTradeStress!.sellerId) ||
          (deal.buyerId === aiTradeStress!.sellerId && deal.sellerId === aiTradeStress!.buyerId)));
    const humanCivId = aiTradeStress.humanRole === 'buyer' ? aiTradeStress.buyerId : aiTradeStress.sellerId;
    const pendingNotifications = state.notifications.filter((notification) => notification.civ === humanCivId &&
      notification.text.toLowerCase().includes('proposes trading'));
    const expectedResource = aiTradeStress.humanRole === 'buyer'
      ? pendingBuyer?.resourceFromAI : pendingBuyer?.resourceFromHuman;
    const expectedGoldPerTurn = aiTradeStress.humanRole === 'buyer'
      ? pendingBuyer?.goldPerTurnFromHuman : pendingBuyer?.goldPerTurnFromAI;
    if (stressObservations.filter((entry) => entry.outcome === 'offer-pending').length !== 1 ||
        stressObservations.some((entry) => entry.outcome === 'completed' || entry.outcome === 'transfer-failed') ||
        !pendingBuyer || !pendingSeller || JSON.stringify(pendingBuyer) !== JSON.stringify(pendingSeller) ||
        expectedResource?.resourceId !== aiTradeStress.resourceId || expectedResource.amount !== 1 || expectedGoldPerTurn !== 3 ||
        pendingResourceDeals.length !== 0 || pendingNotifications.length !== 1) {
      throw new Error(`Human trade stress failed (${aiTradeStress.humanRole}): offer must remain pending without transferring resources.`);
    }
    if (aiTradeHumanDecision) {
      const result = aiTradeHumanDecision === 'accept'
        ? acceptTradeOfferAction(state, aiTradeStress.humanRole === 'buyer' ? aiTradeStress.sellerId : aiTradeStress.buyerId)
        : rejectTradeOfferAction(state, aiTradeStress.humanRole === 'buyer' ? aiTradeStress.sellerId : aiTradeStress.buyerId);
      aiTradeHumanResolution = { decision: aiTradeHumanDecision, ok: result.ok,
        ...('reason' in result && result.reason ? { reason: result.reason } : {}) };
      const acceptedResourceDeals = [...(state.strategicResourceAccessDeals ?? []), ...(state.luxuryResourceDeals ?? [])]
        .filter((deal) => deal.resourceId === aiTradeStress!.resourceId && deal.turnsRemaining > 0 &&
          ((deal.buyerId === aiTradeStress!.buyerId && deal.sellerId === aiTradeStress!.sellerId) ||
            (deal.buyerId === aiTradeStress!.sellerId && deal.sellerId === aiTradeStress!.buyerId)));
      // The trade ledger stores the recipient of GPT in sellerId and payer in buyerId.
      const expectedGptSeller = aiTradeStress.sellerId;
      const expectedGptBuyer = aiTradeStress.buyerId;
      const matchingGptDeals = (state.goldPerTurnDeals ?? []).filter((deal) => deal.turnsRemaining > 0 && deal.amount === 3 &&
        deal.sellerId === expectedGptSeller && deal.buyerId === expectedGptBuyer);
      const humanOfferStillPending = state.civs.find((civ) => civ.id === humanCivId)?.diplomacy[
        aiTradeStress.humanRole === 'buyer' ? aiTradeStress.sellerId : aiTradeStress.buyerId]?.tradeOfferPending;
      const decliningRelation = state.civs.find((civ) => civ.id ===
        (aiTradeStress.humanRole === 'buyer' ? aiTradeStress.sellerId : aiTradeStress.buyerId))?.diplomacy[humanCivId];
      if (!result.ok || humanOfferStillPending || (aiTradeHumanDecision === 'accept' && acceptedResourceDeals.length !== 1) ||
          (aiTradeHumanDecision === 'reject' && (acceptedResourceDeals.length !== 0 ||
            (decliningRelation?.tradeOfferDeclinedUntilTurn ?? 0) <= state.turn)) ||
          (aiTradeHumanDecision === 'accept' && matchingGptDeals.length !== 1) ||
          (aiTradeHumanDecision === 'reject' && matchingGptDeals.length !== 0)) {
        throw new Error(`Human trade ${aiTradeHumanDecision} stress failed: ${result.reason ?? 'unexpected deal state'}`);
      }
    }
  }
  const activeLuxuryDeals = (state.luxuryResourceDeals ?? []).filter((deal) => deal.turnsRemaining > 0);
  const activeStrategicDeals = (state.strategicResourceAccessDeals ?? []).filter((deal) => deal.turnsRemaining > 0);
  const activeResourceDeals = [...activeLuxuryDeals, ...activeStrategicDeals];
  const dealDirectionCounts = activeResourceDeals.reduce((counts, deal) => {
    const seller = state.civs.find((candidate) => candidate.id === deal.sellerId);
    const buyer = state.civs.find((candidate) => candidate.id === deal.buyerId);
    if (seller?.isHuman && buyer?.isHuman) counts.humanToHuman++;
    else if (seller?.isHuman) counts.humanToAI++;
    else if (buyer?.isHuman) counts.aiToHuman++;
    else counts.aiToAI++;
    return counts;
  }, { aiToAI: 0, aiToHuman: 0, humanToAI: 0, humanToHuman: 0 });
  console.log(JSON.stringify({ seed, turn: state.turn - 1, victoryTypes: state.victoryTypes,
    elapsedMs: Date.now() - started,
    goalHistory: Object.fromEntries([...goalHistory].map(([civId, history]) => [
      civDisplayName(state.civs.find((candidate) => candidate.id === civId)!), history,
    ])), warStartHistory, warEndHistory,
    ...(warRallyDiagnosticsEnabled ? { warTransitions } : {}),
    peaceEvents: aiPeaceObservations.map(({ turn, civId, observation }) => ({
      turn, civ: civDisplayName(state.civs.find((candidate) => candidate.id === civId)!), ...observation,
    })),
    aiTradeHumanResolution,
    aiTradeStress: aiTradeStress ? { ...aiTradeStress, checks: aiTradeStressChecks,
      buyerStock: state.civs.find((civ) => civ.id === aiTradeStress!.buyerId)?.strategicStockpile[aiTradeStress.resourceId] ?? 0,
      sellerStock: state.civs.find((civ) => civ.id === aiTradeStress!.sellerId)?.strategicStockpile[aiTradeStress.resourceId] ?? 0,
      pendingOffer: {
        buyerSide: state.civs.find((civ) => civ.id === aiTradeStress!.buyerId)?.diplomacy[aiTradeStress!.sellerId]?.tradeOfferPending ?? null,
        sellerSide: state.civs.find((civ) => civ.id === aiTradeStress!.sellerId)?.diplomacy[aiTradeStress!.buyerId]?.tradeOfferPending ?? null,
      },
      activeResourceDeals: [...(state.strategicResourceAccessDeals ?? []), ...(state.luxuryResourceDeals ?? [])]
        .filter((deal) => deal.resourceId === aiTradeStress!.resourceId &&
          ((deal.buyerId === aiTradeStress!.buyerId && deal.sellerId === aiTradeStress!.sellerId) ||
            (deal.buyerId === aiTradeStress!.sellerId && deal.sellerId === aiTradeStress!.buyerId)) && deal.turnsRemaining > 0).length,
      humanTradeNotifications: state.notifications.filter((notification) =>
        notification.civ === (aiTradeStress!.humanRole === 'buyer' ? aiTradeStress!.buyerId : aiTradeStress!.sellerId) &&
        notification.text.toLowerCase().includes('proposes trading')).length,
      sellerProduction: state.cities.filter((city) => city.owner === aiTradeStress!.sellerId)
        .flatMap((city) => city.production.map((item) => ({ kind: item.kind, id: item.id, resourcePaid: !!item.resourcePaid }))),
      observations: aiTradeObservations.filter((entry) => entry.buyerId === aiTradeStress!.buyerId &&
        entry.sellerId === aiTradeStress!.sellerId && entry.resourceId === aiTradeStress!.resourceId)
        .reduce((counts, entry) => ({ ...counts, [entry.outcome]: (counts[entry.outcome] ?? 0) + 1 }), {} as Record<string, number>),
      activeDeals: [...(state.strategicResourceAccessDeals ?? []), ...(state.luxuryResourceDeals ?? [])]
        .filter((deal) => deal.buyerId === aiTradeStress!.buyerId && deal.sellerId === aiTradeStress!.sellerId &&
          deal.resourceId === aiTradeStress!.resourceId && deal.turnsRemaining > 0).length } : null,
    warStress: warStress ? { attacker: civDisplayName(state.civs.find((candidate) => candidate.id === warStress!.attackerId)!),
      defender: civDisplayName(state.civs.find((candidate) => candidate.id === warStress!.defenderId)!),
      forceRatio: warStress.forceRatio, startedTurn: warStress.startedTurn,
      stagedCity: warStress.stagedCity ? { ...warStress.stagedCity,
        ownerAtEnd: state.cities.find((city) => city.id === warStress!.stagedCity!.id)?.owner ?? null } : null,
      trace: warStress.trace,
      peaceEvents: aiPeaceObservations.filter(({ observation }) =>
        observation.offererId === warStress!.attackerId && observation.recipientId === warStress!.defenderId ||
        observation.offererId === warStress!.defenderId && observation.recipientId === warStress!.attackerId),
      ...(warStress.result as object ?? { result: '10-turn window not reached' }) }
      : warStressEnabled || peaceCityStressEnabled ? { result: 'no eligible 1.25x force advantage and transferable city by turn 80' } : null,
    cityAssaultStress: cityAssaultStress ? { attacker: civDisplayName(state.civs.find((candidate) => candidate.id === cityAssaultStress!.attackerId)!),
      defender: civDisplayName(state.civs.find((candidate) => candidate.id === cityAssaultStress!.defenderId)!),
      forceRatio: cityAssaultStress.forceRatio, startedTurn: cityAssaultStress.startedTurn,
      targetCityId: cityAssaultStress.targetCityId, initialCityHp: cityAssaultStress.initialCityHp,
      initialWallHp: cityAssaultStress.initialWallHp, stagedUnitIds: cityAssaultStress.stagedUnitIds,
      result: cityAssaultStress.result ?? { result: '20-turn assault window not reached' }, trace: cityAssaultStress.trace }
      : cityAssaultStressEnabled ? { result: cityAssaultSetupResult ?? 'no eligible assault setup by turn 50' } : null,
    warRallyStress: warRallyStress ? { attacker: civDisplayName(state.civs.find((candidate) => candidate.id === warRallyStress!.attackerId)!),
      defender: civDisplayName(state.civs.find((candidate) => candidate.id === warRallyStress!.defenderId)!),
      forceRatio: warRallyStress.forceRatio, startedTurn: warRallyStress.startedTurn,
      declaredTurn: warRallyStress.declaredTurn ?? null, rallyTurns: warRallyStress.declaredTurn === undefined ? null
        : warRallyStress.declaredTurn - warRallyStress.startedTurn, trace: warRallyStress.trace }
      : warRallyStressEnabled ? { result: 'no eligible 1.25x force advantage by turn 80' } : null,
    ...(expansionDiagnosticsEnabled ? { expansionTimeline: Object.fromEntries([...expansionTimeline].map(([id, entries]) => [
      civDisplayName(state.civs.find((civ) => civ.id === id)!), entries])) } : {}),
    ...(researchDiagnosticsEnabled ? { researchProgressAudit: Object.fromEntries([...researchProgressAudit].map(([id, audit]) => [
      civDisplayName(state.civs.find((civ) => civ.id === id)!), audit])) } : {}),
    totalCities: state.cities.length, winner: state.winner?.type ?? null,
    cityOwnerHistory,
    ...(dominationCampaignTraceEnabled ? { dominationCampaignTrace, dominationCombatTrace } : {}),
    barbarianCamps: state.tiles.filter((tile) => tile.barbCamp).length,
    activeResourceDeals: activeResourceDeals.length,
    activeGoldPerTurnDeals: (state.goldPerTurnDeals ?? []).filter((deal) => deal.turnsRemaining > 0).length,
    resourceDealDirectionCounts: dealDirectionCounts,
    aiResourceTradeEvaluations: tradeEvaluationCounts,
    aiResourceTradeByResource: tradeEvaluationByResource,
    averages: {
      cities: Number((summary.reduce((sum, civ) => sum + civ.cities, 0) / Math.max(1, summary.length)).toFixed(2)),
      technologies: Number((summary.reduce((sum, civ) => sum + civ.technologies, 0) / Math.max(1, summary.length)).toFixed(2)),
      civics: Number((summary.reduce((sum, civ) => sum + civ.civics, 0) / Math.max(1, summary.length)).toFixed(2)),
      netGold: Number((summary.reduce((sum, civ) => sum + civ.netGold, 0) / Math.max(1, summary.length)).toFixed(2)),
      citiesPop2Plus: Number((summary.reduce((sum, civ) => sum + civ.citiesPop2Plus, 0) / Math.max(1, summary.length)).toFixed(2)),
      positiveNetGoldMajors: summary.filter((civ) => civ.netGold > 0).length,
      majorsWith3Pop2PlusCities: summary.filter((civ) => civ.citiesPop2Plus >= 3).length,
      campWindowsEligible: summary.reduce((sum, civ) => sum + civ.barbarianCamp15TurnResponse.eligible, 0),
      campWindowsSuccessful: summary.reduce((sum, civ) => sum + civ.barbarianCamp15TurnResponse.successful, 0),
      settlerPathWindowsEligible: summary.reduce((sum, civ) => sum + civ.settlerPath12TurnResponse.eligible, 0),
      settlerPathWindowsProgressed: summary.reduce((sum, civ) => sum + civ.settlerPath12TurnResponse.progressed, 0),
      unitActionsEligible: summary.reduce((sum, civ) => sum + civ.unitControl.eligible, 0),
      unitActionsTaken: summary.reduce((sum, civ) => sum + civ.unitControl.acted, 0),
      repeatedNoOpOrders: summary.reduce((sum, civ) => sum + civ.unitControl.repeatedNoOpOrders, 0),
      settlerObservations: summary.reduce((sum, civ) => sum + civ.settlerPath12TurnResponse.observed, 0),
      ...(expansionDiagnosticsEnabled ? {
        settlersCaptured: [...settlerLossTotals.values()].reduce((sum, losses) => sum + losses.captured, 0),
        settlersKilled: [...settlerLossTotals.values()].reduce((sum, losses) => sum + losses.killed, 0),
      } : {}),
    }, majors: summary }));
}
