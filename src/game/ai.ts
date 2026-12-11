import type { City, Civ, DistrictType, GameState, PeaceDealTerms, SelectableVictoryType, Tile, TradeTableOffer, Unit, UnitDef } from './types';
import { eraIndex, tileKey } from './types';
import { UNIT_BY_ID, UNITS } from './data/units';
import { CIV_BY_ID } from './data/civs';
import { BUILDING_BY_ID } from './data/buildings';
import { DISTRICT_BY_ID } from './data/districts';
import { WONDER_BY_ID, WONDERS } from './data/wonders';
import { PROJECT_BY_ID } from './data/projects';
import { TECH_BY_ID } from './data/techs';
import { CIVIC_BY_ID } from './data/civics';
import { GREAT_PERSON_BY_ID } from './data/greatPeople';
import { IMPROVEMENT_BY_ID, RESOURCE_BY_ID } from './data/terrain';
import { hexDistance } from './hex';
import {
  availableBuildingsForCity, availableDistrictsForCity, availableProjectsForCity, availableUnitsForCiv, cityIsBesieged,
  bestSettleSpot, buyWithFaith, buyWithGold, canFoundCity, districtCountForCity, findDistrictTile, findWonderTile, productionCost,
  hasDistrict, maxDistricts, productionPerTurn, purchaseCostFaith, purchaseCostGold, cityTilePurchaseBlocker,
  cityTilePurchaseCost, purchaseCityTile, queueItem, cancelQueueItem, moveQueueItem,
  productionQueueBlockerReason, unitBuildBlocker, wonderAvailable,
} from './cities';
import { buildingBaseYields, cityBuildings, cityStats, civYields } from './yields';
import { hasGovernorPromotion } from './governors';
import {
  attackTargets, bestAttackOption, canAttackCity, canAttackDefensibleDistrict, canAttackUnit, canTheologicalCombat, cityBombardTargets, combatPrediction, encampmentBombardTargets, oppidumBombardTargets, isRangedUnit,
  civFieldStrengthEstimate,
  airPillageTargets, resolveAirPillage, resolveCityBombard, resolveCityCombat, resolveDefensibleDistrictCombat, resolveEncampmentBombard, resolveOppidumBombard, resolveTheologicalCombat, resolveUnitCombat, theologicalCombatPrediction,
  type UnitAttackMode,
} from './combat';
import {
  availablePromotions, promotionsForFreeLevel, buildImprovement, buildMilitaryRoute, canBuildMilitaryRoad, canBuildRailroad, canCondemnHeretic, canHarvestFeature, harvestFeature, canParadropTo, canUseRoyalSociety, useRoyalSociety, paradropUnit, condemnHeretic, establishRouteWithUnit, foundCityWithUnit, moveAlongPath, promoteUnit,
  canHealReligiousUnits, canExcavateAntiquitySite, canConvertAdjacentBarbarians, convertAdjacentBarbarians,
  excavateAntiquitySite, healReligiousUnits, spreadReligionWithUnit, unitIsCivilian, validImprovementsForTile,
  unitUpgradeInfos, upgradeUnit,
  formMovementEscort, movementEscortBlocker, releaseMovementEscort,
} from './units';
import {
  canEnterTile, cityAt, findPath, findPathToAdjacent, getCiv, getTile, isAtWar, isImpassable, isTileInEnemyZoneOfControl,
  isWater, mountainsShareRange, tileDistance, tileNeighbors, unitsAt, type PathResult,
} from './map';
import {
  availableCivics, availableTechs, startCivic, startResearch,
} from './research';
import {
  availableBeliefs, availablePantheons, availableReligionNames, canFoundPantheon, canFoundReligion, canLaunchInquisition, canRemoveHeresy, evangelizeBelief, evangelizeBeliefOptions,
  foundPantheon, foundReligionWithProphet, launchInquisition, removeHeresy,
} from './religion';
import { activateGreatPersonUnit, availableGreatPeople, canActivateGreatPersonUnit, canRecruit, greatPersonActivationTargets, greatGeneralPromotionTargets, greatGeneralCombatStrengthTargets, greatAdmiralCityStateTakeoverTargets, greatAdmiralPromotionTargets, retireGreatGeneralForPromotion, retireGreatGeneralForCombatStrength, retireGreatAdmiralForPromotion, retireGreatAdmiralToCityState, recruitGreatPerson } from './greatPeople';
import { canDeclareGoldenAgeWar, canDeclareHolyWar, canDeclareLiberationWar, canDeclareTerritorialExpansionWar, canMakePeace, declareFriendship, declareWar, denounce, ensureDiplomacy, greetCiv, sendEnvoy, toggleOpenBorders, type WarDeclarationType } from './diplomacy';
import { formMilitaryFormation, formationBlocker, greatGeneralFormationTargets, retireGreatGeneralToFormation, greatAdmiralFormationTargets, retireGreatAdmiralToFleet } from './formations';
import { adoptBestGovernment } from './politics';
import { tradeRouteCapacity, tradeRouteOptions, routeYields } from './trade';
import { scanBoosts } from './boosts';
import { spawnUnit } from './spawn';
import { RNG } from './rng';
import { activateGreatWorkUnit, archaeologicalMuseumCapacity, canActivateGreatWorkUnit, greatWorkActivationTargets } from './greatWorks';
import { strategicResourceAccessCount, strategicResourceTargetForUnit } from './resources';
import { gameHasExpansion, resourceRevealTech } from './ruleset';
import { agendaOpinion } from './agendas';
import { createLuxuryResourceDeal, luxuryTradeOptions } from './luxuryDeals';
import { ownedLuxuryCopies } from './luxuryDeals';
import { tradeableResourceOptions, transferTradeResource } from './tradeTable';
import { createAIPeaceOffer, resolveAIPeaceOffer, shouldContinueDominationWar,
  type AIPeaceOfferBlocker } from './peaceDeals';

export type AITradeObservation = {
  buyerId: number;
  sellerId: number;
  resourceId: string;
  amount: number;
  requestedAmount?: number;
  kind: 'luxury' | 'strategic';
  outcome: 'no-stock' | 'reserved-for-own-demand' | 'blocked-by-war' | 'offer-pending' | 'blocked-by-pending-offer' | 'completed' | 'transfer-failed';
};

export type AITradeObserver = (state: GameState, civ: Civ, observation: AITradeObservation) => void;
export type AIPeaceObservation = { offererId: number; recipientId: number; outcome: 'offered' | 'accepted' | 'rejected' | 'invalid' | 'blocked';
  reason?: AIPeaceOfferBlocker; terms?: PeaceDealTerms;
  balances?: { offererBefore: number; recipientBefore: number; offererAfter: number; recipientAfter: number } };
export type AIPeaceObserver = (state: GameState, civ: Civ, observation: AIPeaceObservation) => void;
export type AIUnitTurnObservation = {
  unitId: number;
  type: string;
  q: number;
  r: number;
  movesBefore: number;
  movesAfter: number;
  hpBefore: number;
  hpAfter: number;
  escortedBefore: boolean;
  attacked: boolean;
  moved: boolean;
  decisionEvents?: { reason: string; target?: { q: number; r: number } }[];
  decisionReason?: string;
  decisionTarget?: { q: number; r: number };
  skipReason?: 'escorted' | 'dead' | 'no-movement';
};
export type AIUnitObserver = (state: GameState, civ: Civ, observation: AIUnitTurnObservation) => void;
type AIUnitDecisionTrace = (reason: string, target?: { q: number; r: number }) => void;
import { gameSpeedCostMultiplier } from './speed';
import { assignGovernor, availableGovernorPromotions, promoteGovernor, recruitGovernor } from './governors';
import { allValidNationalParkFootprints, designateNationalPark } from './nationalParks';
import { canPerformRockBandConcert, performRockBandConcert, rockBandConcertTargets } from './rockBands';
import { selectSpyPromotion, sendSpyToCity, spyMissionBlocker, startCounterspy, startSpyMission, type SpyMissionId } from './espionage';
import { civicRoute, techRoute } from './research';
import { VICTORY_TYPES } from './types';
import { victoryProgress } from './victory';
import { tileAppeal } from './appeal';
import { AI_VICTORY_PROFILES } from './data/aiVictoryProfiles';

export function aiVictoryGoalScores(state: GameState, civ: Civ): Record<SelectableVictoryType, number> {
  const enabled = state.victoryTypes?.length ? state.victoryTypes : VICTORY_TYPES;
  const yields = civYields(state, civ);
  const cities = state.cities.filter((city) => city.owner === civ.id);
  const progress = victoryProgress(state, civ);
  const wars = Object.values(civ.diplomacy).filter((relation) => relation.war).length;
  const capturedCapitals = state.cities.filter((city) => city.originalCapital && city.owner === civ.id &&
    city.originalOwner !== civ.id && !getCiv(state, city.originalOwner)?.isCityState).length;
  // Victory intent follows the empire's real output and current military
  // position. Unique units, districts, improvements, and leader abilities
  // affect those values through their normal game rules, so the same planner
  // can adapt without a civilization-name whitelist.
  const enemyStrengths = state.civs.filter((other) => other.alive && !other.isCityState && other.id !== civ.id)
    .map((other) => militaryStrength(state, other));
  const relativeForce = militaryStrength(state, civ) / Math.max(1, ...enemyStrengths);
  const uniqueBias = uniqueVictoryBias(state, civ);
  const victoryProfile = AI_VICTORY_PROFILES[civ.civ];
  const leaderBias = civ.leaderVariantId ? victoryProfile.leaders?.[civ.leaderVariantId] : undefined;
  const profileValues = (['science', 'culture', 'religion', 'domination', 'diplomatic'] as const)
    .map((goal) => ({ goal, value: (victoryProfile.civilization[goal] ?? 0) + (leaderBias?.[goal] ?? 0) }))
    .sort((a, b) => b.value - a.value || a.goal.localeCompare(b.goal));
  const preferredGoal = profileValues[0]?.value > 0 ? profileValues[0].goal : undefined;
  // Use the strongest declared civilization/leader tendency as an actual
  // strategic prior, like a preferred victory type, while live yields,
  // military conditions, and victory progress can still change the plan.
  const profileBias = (goal: 'science' | 'culture' | 'religion' | 'domination' | 'diplomatic') =>
    (victoryProfile.civilization[goal] ?? 0) + (leaderBias?.[goal] ?? 0) + (goal === preferredGoal ? 3 : 0);
  const scores: Record<SelectableVictoryType, number> = {
    // Science's raw yield is naturally high from the first turn, so comparing
    // its raw output against Culture's underweights cultural specialization.
    // Keep the correction modest: the first goal-balance screen moved 14/18
    // paired civs to Culture, so a large flat Culture bonus is not suitable.
    science: 4.75 + yields.science / 3 + civ.techs.length * 0.13 + progress.science * 0.35 + uniqueBias.science + profileBias('science'),
    culture: 4.25 + yields.culture / 3 + yields.tourism / 2 + civ.greatWorks * 1.2 + progress.culture * 0.4 + uniqueBias.culture + profileBias('culture'),
    religion: 2.25 + (civ.religion === null ? 0 : 7) + yields.faithIncome / 12 + progress.religion * 0.4 + uniqueBias.religion + profileBias('religion'),
    // The victory-progress display starts at one captured capital (your own),
    // so use actual foreign capitals captured instead of its misleading baseline.
    // A small starting-army advantage is not, by itself, a credible domination
    // plan. Otherwise most civs lock into a military tech path, even when they
    // stay peaceful for 100 turns. Reward force only when it is clearly above
    // parity; active wars and captured capitals remain strong commitment cues.
    domination: 2.25 + Math.min(7, Math.max(0, relativeForce - 1.2) * 4.5) + wars * 7 +
      capturedCapitals * 12 + uniqueBias.domination * 2.5 + profileBias('domination'),
    diplomatic: (gameHasExpansion(state, 'gatheringStorm') ? 3.5 : 0) + civ.diplomaticVictoryPoints * 2.5 +
      civ.diplomaticFavor / 60 + uniqueBias.diplomatic + profileBias('diplomatic'),
    score: 2 + cities.length * 0.5 + cities.reduce((sum, city) => sum + city.pop * 0.1, 0) + progress.score / 50,
  };
  return scores;
}

function chooseAIVictoryGoal(state: GameState, civ: Civ): SelectableVictoryType {
  const enabled = state.victoryTypes?.length ? state.victoryTypes : VICTORY_TYPES;
  const scores = aiVictoryGoalScores(state, civ);
  return enabled.slice().sort((a, b) => scores[b] - scores[a] || a.localeCompare(b))[0] ?? 'science';
}

function uniqueVictoryBias(state: GameState, civ: Civ): Record<'science' | 'culture' | 'religion' | 'domination' | 'diplomatic', number> {
  const bias = { science: 0, culture: 0, religion: 0, domination: 0, diplomatic: 0 };
  const civDef = CIV_BY_ID[civ.civ];
  if (!civDef) return bias;
  const yieldBias = (values?: Partial<Record<'science' | 'culture' | 'faith' | 'gold' | 'tourism', number>>) => {
    if (!values) return;
    bias.science += (values.science ?? 0) * 0.5;
    bias.culture += (values.culture ?? 0) * 0.5 + (values.tourism ?? 0) * 0.3;
    bias.religion += (values.faith ?? 0) * 0.4;
    bias.diplomatic += (values.gold ?? 0) * 0.2;
  };
  // Unique infrastructure can specialize a civilization through Great Person
  // generation even when its tile yields are neutral. Treat those points as
  // an early capability signal so the victory planner sees, for example,
  // a Prophet-focused Holy Site or a culture-focused Theater Square before
  // the empire has accumulated enough output for the yield scorer to notice.
  const greatPersonBias = (points?: Partial<Record<string, number>>) => {
    if (!points) return;
    bias.science += (points.scientist ?? 0) * 0.45;
    bias.culture += ((points.writer ?? 0) + (points.artist ?? 0) + (points.musician ?? 0)) * 0.45;
    bias.religion += (points.prophet ?? 0) * 0.65;
    bias.domination += (points.general ?? 0) * 0.2;
    bias.diplomatic += (points.merchant ?? 0) * 0.15;
  };
  const districtIds = [civDef.uniqueDistrict, ...(civDef.additionalUniqueDistricts ?? [])]
    .filter((id): id is DistrictType => !!id);
  for (const id of districtIds) {
    const unique = DISTRICT_BY_ID[id];
    if (!unique) continue;
    yieldBias(unique.yields);
    greatPersonBias(unique.greatPeople);
  }
  const improvementIds = [civDef.uniqueImprovement, ...(civDef.additionalUniqueImprovements ?? [])]
    .filter((id): id is string => !!id);
  for (const id of improvementIds) yieldBias(IMPROVEMENT_BY_ID[id]?.yields);
  const buildingIds = [civDef.uniqueBuilding, civDef.leaderUniqueBuilding, ...(civDef.additionalUniqueBuildings ?? [])]
    .filter((id): id is string => !!id);
  for (const id of buildingIds) {
    const unique = BUILDING_BY_ID[id];
    yieldBias(unique?.yields);
    greatPersonBias(unique?.greatPeople);
  }

  // Many implemented civilization abilities are represented as structured
  // Mods. Fold those declared effects into the same goal dimensions so an
  // empire whose unique kit boosts trade, culture, faith, science, or combat
  // can plan around that actual strength before it has fully accumulated.
  const mods = civDef.mods;
  if (mods) {
    bias.science += (mods.cityScience ?? 0) * 0.35 + (mods.empireScience ?? 0) * 0.35 +
      (mods.sciencePct ?? 0) * 0.04 + (mods.eurekaPct ?? 0) * 0.03 +
      (mods.greatScientistPoints ?? 0) * 0.1;
    bias.culture += (mods.cityCulture ?? 0) * 0.35 + (mods.empireCulture ?? 0) * 0.35 +
      (mods.culturePct ?? 0) * 0.04 + (mods.culturePerSpecialtyDistrict ?? 0) * 0.4 +
      (mods.tourismPct ?? 0) * 0.035 + (mods.tradeRouteTourismPct ?? 0) * 0.025;
    bias.religion += (mods.cityFaith ?? 0) * 0.35 + (mods.empireFaith ?? 0) * 0.35 +
      (mods.faithPct ?? 0) * 0.04 + (mods.relicFaithPct ?? 0) * 0.02 +
      (mods.greatProphetPoints ?? 0) * 0.1;
    bias.domination += (mods.combat ?? 0) * 0.4 + (mods.rangedCombat ?? 0) * 0.3 +
      (mods.vsCity ?? 0) * 0.25 + (mods.vsBarbarians ?? 0) * 0.15 +
      (mods.militaryUnitProductionPct ?? 0) * 0.025 + (mods.siegeUnitProductionPct ?? 0) * 0.02 +
      (mods.rangedUnitProductionPct ?? 0) * 0.02 + (mods.landFlankingBonusPct ?? 0) * 0.015;
    bias.diplomatic += (mods.tradeRoutes ?? 0) * 1.5 + (mods.tradeGold ?? 0) * 0.2 +
      (mods.tradeRouteYieldPct ?? 0) * 0.025 + (mods.influencePoints ?? 0) * 0.2 +
      (mods.cityGold ?? 0) * 0.1 + (mods.empireGold ?? 0) * 0.1;
  }

  // Compare each declared Unique Unit with the unit it replaces. This lets a
  // civ's actual catalog entry inform the shared victory planner without an
  // identity check in AI code. Strength, mobility, flanking, experience,
  // escort, and affordability are generic signals the unit system already
  // exposes. Standalone Unique Units use the closest ordinary unit with the
  // same military class, domain, and era as their baseline; otherwise units
  // such as the War-Cart or Saka Horse Archer would contribute no military
  // strategy signal simply because they replace no catalog entry.
  for (const unique of uniqueMilitaryUnits(civ)) {
    const base = unique.replaces ? UNIT_BY_ID[unique.replaces] : Object.values(UNIT_BY_ID)
      .filter((unit) => !unit.uniqueTo && unit.domain === unique.domain && unit.class === unique.class &&
        isMilitaryType(unit.id))
      .sort((a, b) => Math.abs(eraIndex(a.era) - eraIndex(unique.era)) - Math.abs(eraIndex(b.era) - eraIndex(unique.era)) ||
        Math.abs(a.cost - unique.cost) - Math.abs(b.cost - unique.cost) || a.id.localeCompare(b.id))[0];
    if (!base) continue;
    const techSteps = unique.tech && !civ.techs.includes(unique.tech)
      ? techRoute(state, civ, unique.tech)?.length : 0;
    const civicSteps = unique.civic && !civ.civics.includes(unique.civic)
      ? civicRoute(state, civ, unique.civic)?.length : 0;
    if (techSteps === undefined || civicSteps === undefined) continue;
    const unlockSteps = techSteps + civicSteps;
    const eraSteps = Math.max(0, eraIndex(unique.era) - eraIndex(civ.era));
    // A distant UU should influence long-term planning without outweighing
    // units the empire can field now. Research/civic distance and era gap are
    // shared data signals, so every civilization follows the same rule.
    const timingFactor = 1 / (1 + Math.max(0, unlockSteps - 1) * 0.22 + eraSteps * 0.6);
    const canCaptureCity = unique.class === 'melee' || unique.class === 'antiCavalry' ||
      unique.class === 'cavalry' && unique.cavalryRole !== 'ranged';
    const strategicRoleFactor = unique.domain !== 'land' ? 0.2 : canCaptureCity ? 1 : 0.65;
    const combatValue = (unit: UnitDef) => (unit.strength ?? 0) +
      (unit.rangedStrength ?? unit.bombardStrength ?? 0) * 0.7 + unit.movement * 2 +
      (unit.combatBonusVsUnits ?? 0) + (unit.districtAttackBonus ?? 0) * 0.5 +
      (unit.combatXpBonusPct ?? 0) / 25 + (unit.flankingBonusPct ?? 0) / 50 +
      (unit.movementEscortCapacity ?? 0) * 2 + (unit.pushesDefender ? 3 : 0) +
      (unit.extraAttackIfMovementAllows ? 2 : 0) +
      (unit.openTerrainMovementBonus ?? 0) * 2 + (unit.ignoresAntiCavalryBonus ? 3 : 0) +
      (unit.ignoresUnitZoneOfControl ? 1.5 : 0) + (unit.ignoresWoodsMovement ? 1.5 : 0) +
      (unit.ignoresHillsMovement ? 1 : 0) + (unit.canMoveAfterAttack ? 2 : 0);
    const affordabilityBonus = Math.max(-4, Math.min(6, (base.cost - unique.cost) / 30));
    // A better-than-baseline unique military unit is a strategic advantage,
    // not merely a small tie-breaker. The previous /8 scale left even a
    // resource-free, high-mobility Ancient UU far below Science's raw-yield
    // score, so the AI never invested in the early military window it enables.
    bias.domination += Math.max(0, combatValue(unique) - combatValue(base) + affordabilityBonus) / 4 *
      timingFactor * strategicRoleFactor;
  }
  for (const key of Object.keys(bias) as (keyof typeof bias)[]) bias[key] = Math.min(4, bias[key]);
  return bias;
}

function ensureAIVictoryGoal(state: GameState, civ: Civ): SelectableVictoryType {
  const enabled = state.victoryTypes?.length ? state.victoryTypes : VICTORY_TYPES;
  const reassessAt = civ.flags.aiVictoryGoalReassessTurn ?? 0;
  if (!civ.aiVictoryGoal || !enabled.includes(civ.aiVictoryGoal)) {
    civ.aiVictoryGoal = chooseAIVictoryGoal(state, civ);
    civ.flags.aiVictoryGoalReassessTurn = state.turn + 30;
  } else if (state.turn >= reassessAt) {
    const scores = aiVictoryGoalScores(state, civ);
    const rankedGoals = enabled.slice().sort((a, b) => scores[b] - scores[a] || a.localeCompare(b));
    const candidate = rankedGoals[0] ?? civ.aiVictoryGoal;
    const currentScore = scores[civ.aiVictoryGoal] ?? Number.NEGATIVE_INFINITY;
    const alternative = rankedGoals.find((goal) => goal !== civ.aiVictoryGoal);
    civ.flags.aiVictoryGoalLead = alternative ? Math.round((currentScore - scores[alternative]) * 100) / 100 : 0;
    civ.flags.aiVictoryGoalAlternative = alternative ? VICTORY_TYPES.indexOf(alternative) : -1;
    const challengerLead = scores[candidate] - currentScore;
    const challengerCode = VICTORY_TYPES.indexOf(candidate) + 1;
    const pendingCode = civ.flags.aiVictoryGoalPendingCode;
    const pendingChecks = civ.flags.aiVictoryGoalPendingChecks ?? 0;
    if (candidate !== civ.aiVictoryGoal && challengerLead >= 1.5) {
      const confirmedChecks = pendingCode === challengerCode ? pendingChecks + 1 : 1;
      civ.flags.aiVictoryGoalPendingCode = challengerCode;
      civ.flags.aiVictoryGoalPendingChecks = confirmedChecks;
      // Small score swings must persist across two 30-turn reviews before
      // replacing the current plan. Large live advantages (such as an active
      // war or substantial victory progress) can still trigger an immediate
      // pivot. This follows the same preference-plus-situation scoring model
      // without letting one noisy review bounce a civilization between goals.
      if (challengerLead < 5 && confirmedChecks < 2) {
        civ.flags.aiVictoryGoalReassessTurn = state.turn + 30;
        return civ.aiVictoryGoal;
      }
      civ.aiVictoryGoal = candidate;
      delete civ.flags.aiVictoryGoalPendingCode;
      delete civ.flags.aiVictoryGoalPendingChecks;
      // Require a meaningful score lead and give the selected plan time to act
      // before evaluating again; otherwise noisy output changes cause strategy
      // churn without committing to a victory path.
      civ.flags.aiVictoryGoalReassessTurn = state.turn + 30;
      if (state.turn > 0) civ.flags.aiVictoryGoalChangedTurn = state.turn;
    } else {
      delete civ.flags.aiVictoryGoalPendingCode;
      delete civ.flags.aiVictoryGoalPendingChecks;
      civ.flags.aiVictoryGoalReassessTurn = state.turn + 30;
    }
  }
  return civ.aiVictoryGoal;
}

function preferredAITechGoal(state: GameState, civ: Civ, goal: SelectableVictoryType): string | undefined {
  const viable = (id: string) => !civ.techs.includes(id) && !!techRoute(state, civ, id);
  if (goal === 'science') {
    if (viable('writing')) return 'writing';
    const spaceGoals = [
      ...(!civ.spaceship.satellite ? ['rocketry'] : []),
      ...(!civ.spaceship.moon ? ['satellites'] : []),
      ...(!civ.spaceship.mars ? ['nanotechnology'] : []),
      ...(gameHasExpansion(state, 'gatheringStorm') && !civ.spaceship.exoplanetLaunched ? ['smartMaterials'] : []),
      ...(civ.spaceship.exoplanetLaunched ? ['offworldMission'] : []),
    ];
    return spaceGoals.find(viable) ?? (viable('writing') ? 'writing' : undefined);
  }
  if (goal === 'culture') {
    // Flight converts several improvement yields into Tourism, including
    // yields from civ-specific improvements. Reach that broad Tourism unlock
    // before the global Computers multiplier once Radio is complete.
    return ['writing', 'radio', 'flight', 'computers'].find(viable);
  }
  if (goal === 'religion') return ['astrology', 'writing', 'education'].find(viable);
  if (goal === 'domination') {
    const declaredUniqueUnitIds = new Set(uniqueMilitaryUnits(civ).map((unit) => unit.id));
    const candidates = Object.values(UNIT_BY_ID).filter((unit) => unit.tech &&
      (!unit.uniqueTo || declaredUniqueUnitIds.has(unit.id)) && ['melee', 'antiCavalry', 'ranged', 'siege', 'cavalry', 'navalMelee', 'navalRanged'].includes(unit.class) &&
      viable(unit.tech) && (unit.strength ?? 0) + (unit.rangedStrength ?? unit.bombardStrength ?? 0) > 0)
      .map((unit) => {
        const route = techRoute(state, civ, unit.tech!) ?? [];
        const strength = (unit.strength ?? 0) + (unit.rangedStrength ?? unit.bombardStrength ?? 0) * 0.65;
        const declaredUnique = declaredUniqueUnitIds.has(unit.id);
        // Let a Domination civ plan toward its own catalogued UU from a
        // slightly longer tech distance. This is still bounded by era and
        // path length, so a distant unique cannot displace nearer military
        // upgrades indefinitely; no civilization-specific branch is needed.
        const uniqueReadinessBonus = declaredUnique ? 12 : 0;
        return { tech: unit.tech!, score: strength + eraIndex(unit.era) * 8 - route.length * 5 + uniqueReadinessBonus,
          declaredUnique };
      }).filter((candidate) => (techRoute(state, civ, candidate.tech)?.length ?? Infinity) <= (candidate.declaredUnique ? 8 : 6) &&
        eraIndex(TECH_BY_ID[candidate.tech]?.era ?? civ.era) <= eraIndex(civ.era) + (candidate.declaredUnique ? 2 : 1))
      .sort((a, b) => b.score - a.score || a.tech.localeCompare(b.tech));
    const upgradeCandidates = state.units.filter((unit) => unit.owner === civ.id &&
      ['melee', 'antiCavalry', 'ranged', 'siege', 'cavalry', 'navalMelee', 'navalRanged'].includes(UNIT_BY_ID[unit.type]?.class ?? ''))
      .flatMap((unit) => {
        const current = UNIT_BY_ID[unit.type];
        if (!current) return [];
        const currentValue = (def: UnitDef) => (def.strength ?? 0) +
          (def.rangedStrength ?? def.bombardStrength ?? 0) * 0.72 + def.movement * 3 + eraIndex(def.era) * 4;
        return unitUpgradeInfos(state, unit).filter((info) => info.target.tech && viable(info.target.tech) &&
          info.reason === `Requires ${TECH_BY_ID[info.target.tech]?.name ?? info.target.tech}.` &&
          currentValue(info.target) >= currentValue(current) + 6)
          .map((info) => {
            const tech = info.target.tech!;
            const route = techRoute(state, civ, tech) ?? [];
            const improvement = currentValue(info.target) - currentValue(current);
            const duplicateCount = state.units.filter((owned) => owned.owner === civ.id && owned.type === current.id).length;
            const uniqueBonus = current.uniqueTo === civ.civ ? 8 : 0;
            return { tech, score: improvement + eraIndex(info.target.era) * 4 +
              Math.min(12, duplicateCount * 3) + uniqueBonus - route.length * 5 };
          });
      }).filter((candidate) => (techRoute(state, civ, candidate.tech)?.length ?? Infinity) <= 8 &&
        eraIndex(TECH_BY_ID[candidate.tech]?.era ?? civ.era) <= eraIndex(civ.era) + 2)
      .sort((a, b) => b.score - a.score || a.tech.localeCompare(b.tech));
    // Compare UU unlocks and practical upgrades on the same score scale.
    // Returning the top upgrade unconditionally made the first eligible
    // upgrade hide stronger civ-specific units from the research planner.
    const best = [...candidates, ...upgradeCandidates]
      .sort((a, b) => b.score - a.score || a.tech.localeCompare(b.tech))[0];
    if (best) return best.tech;
  }
  return availableTechs(state, civ).sort((a, b) => (TECH_BY_ID[a]?.cost ?? 0) - (TECH_BY_ID[b]?.cost ?? 0))[0];
}

function uniqueMilitaryUnits(civ: Civ): UnitDef[] {
  const civDef = CIV_BY_ID[civ.civ];
  if (!civDef) return [];
  const unitIds = [civDef.uniqueUnit, civDef.leaderUniqueUnit, ...(civDef.additionalUniqueUnits ?? [])]
    .filter((id): id is string => !!id);
  return [...new Set(unitIds)].map((id) => UNIT_BY_ID[id]).filter((unit): unit is UnitDef =>
    !!unit && isMilitaryType(unit.id) && unit.uniqueTo === civ.civ &&
    !unit.unavailableToLeaderVariants?.includes(civ.leaderVariantId ?? ''),
  );
}

function trimExcessQueuedUniqueMilitaryUnits(state: GameState, civ: Civ): void {
  const uniqueIds = new Set(uniqueMilitaryUnits(civ).map((unit) => unit.id));
  if (!uniqueIds.size) return;
  const fielded = state.units.filter((unit) => unit.owner === civ.id && uniqueIds.has(unit.type)).length;
  const activeWar = Object.values(civ.diplomacy).some((relation) => relation.war);
  const target = civ.aiVictoryGoal === 'domination' && activeWar ? 2 : 1;
  const keepCount = Math.max(0, target - fielded);
  const queued = state.cities.filter((city) => city.owner === civ.id).flatMap((city) =>
    city.production.flatMap((item, index) => item.kind === 'unit' && uniqueIds.has(item.id)
      ? [{ city, index, progressRatio: item.progress / Math.max(1, productionCost(state, city, item)) }]
      : []));
  // Preserve the most advanced Unique Unit commitment and bank redundant
  // copies. The general wartime force builder also scores unique units, so a
  // single-package cap must be enforced across every production path and
  // repaired in saves that already contain duplicate queues.
  const keep = new Set(queued.slice().sort((a, b) => b.progressRatio - a.progressRatio ||
    a.city.id - b.city.id || a.index - b.index).slice(0, keepCount));
  for (const entry of queued.slice().sort((a, b) => b.city.id - a.city.id || b.index - a.index)) {
    if (!keep.has(entry)) cancelQueueItem(state, entry.city, entry.index);
  }
}

function uniqueMilitaryWarPackage(state: GameState, civ: Civ, city?: City): {
  fielded: boolean;
  pending: boolean;
  trainable?: UnitDef;
} {
  // A Unique Unit does not become unavailable merely because the empire has
  // entered a later Era. Let the real unlock/obsolescence/resource checks
  // below decide whether it can still be trained; this keeps early UUs such
  // as Rome's Legion in the shared planner instead of silently dropping them.
  const relevant = uniqueMilitaryUnits(civ).filter((unit) =>
    !(unit.obsoleteTech && civ.techs.includes(unit.obsoleteTech)) &&
    !(unit.obsoleteCivic && civ.civics.includes(unit.obsoleteCivic)));
  const ids = new Set(relevant.map((unit) => unit.id));
  const fieldedCount = state.units.filter((unit) => unit.owner === civ.id && ids.has(unit.type)).length;
  const pendingCount = state.cities.filter((ownedCity) => ownedCity.owner === civ.id)
    .reduce((count, ownedCity) => count + ownedCity.production.filter((item) =>
      item.kind === 'unit' && ids.has(item.id)).length, 0);
  const fielded = fieldedCount > 0;
  const pending = pendingCount > 0;
  const activeWar = Object.values(civ.diplomacy).some((relation) => relation.war);
  const targetCount = civ.aiVictoryGoal === 'domination' && activeWar ? 2 : 1;
  // Finish one committed Unique Unit before queuing another. Otherwise every
  // idle city can append a second UU behind a long generic production queue,
  // leaving neither unit deployed during a short campaign.
  if (pendingCount > 0 || fieldedCount >= targetCount) return { fielded, pending };
  const candidates = relevant.filter((unit) => {
    const canQueue = (ownedCity: City) => !unitBuildBlocker(state, civ, unit, ownedCity) &&
      !productionQueueBlockerReason(state, ownedCity, { kind: 'unit', id: unit.id, progress: 0 });
    return city ? canQueue(city) : state.cities.some((ownedCity) => ownedCity.owner === civ.id && canQueue(ownedCity));
  });
  const trainable = candidates.sort((a, b) => eraIndex(b.era) - eraIndex(a.era) || a.cost - b.cost || a.id.localeCompare(b.id))[0];
  return { fielded, pending, trainable };
}

function prioritizeQueuedUniqueMilitaryUnit(state: GameState, civ: Civ, city: City): boolean {
  if (civ.aiVictoryGoal !== 'domination' || !Object.values(civ.diplomacy).some((relation) => relation.war)) return false;
  const ids = new Set(uniqueMilitaryUnits(civ).map((unit) => unit.id));
  const fieldedCount = state.units.filter((unit) => unit.owner === civ.id && ids.has(unit.type)).length;
  if (fieldedCount >= 2) return false;
  const queuedIndex = city.production.findIndex((item) => item.kind === 'unit' && ids.has(item.id) &&
    UNIT_BY_ID[item.id] && !unitBuildBlocker(state, civ, UNIT_BY_ID[item.id]!, city));
  if (queuedIndex <= 0) return false;
  moveQueueItem(state, city, queuedIndex, -queuedIndex);
  return true;
}

function uniqueResourceUnitUndeployed(state: GameState, civ: Civ, resourceId: string): boolean {
  return uniqueMilitaryUnits(civ).some((unit) => unit.resource === resourceId &&
    !(unit.obsoleteTech && civ.techs.includes(unit.obsoleteTech)) &&
    !(unit.obsoleteCivic && civ.civics.includes(unit.obsoleteCivic)) &&
    !state.units.some((ownedUnit) => ownedUnit.owner === civ.id && ownedUnit.type === unit.id));
}

/** Declared resource-gated Unique Units relevant to the current era/research plan. */
function uniqueMilitaryUnitsRelevantSoon(state: GameState, civ: Civ): UnitDef[] {
  const researchDistance = civ.aiVictoryGoal === 'domination' ? 8 : 4;
  return uniqueMilitaryUnits(civ)
    .filter((unit) => unit.resource && RESOURCE_BY_ID[unit.resource]?.kind === 'strategic' &&
      eraIndex(unit.era) >= eraIndex(civ.era) - 1 && eraIndex(unit.era) <= eraIndex(civ.era) + 1 && (
        !unit.tech || civ.techs.includes(unit.tech) ||
        (techRoute(state, civ, unit.tech)?.length ?? Infinity) <= researchDistance
      ) && (!unit.civic || civ.civics.includes(unit.civic) ||
        (civicRoute(state, civ, unit.civic)?.length ?? Infinity) <= researchDistance) &&
      !(unit.obsoleteTech && civ.techs.includes(unit.obsoleteTech)) &&
      !(unit.obsoleteCivic && civ.civics.includes(unit.obsoleteCivic)));
}

function missingUniqueUnitResources(state: GameState, civ: Civ): Set<string> {
  return new Set(uniqueMilitaryUnitsRelevantSoon(state, civ)
    .filter((unit) =>
      (!resourceRevealTech(state, RESOURCE_BY_ID[unit.resource!]!) || civ.techs.includes(resourceRevealTech(state, RESOURCE_BY_ID[unit.resource!]!)!)) &&
      !state.units.some((ownedUnit) => ownedUnit.owner === civ.id && ownedUnit.type === unit.id) &&
      !state.cities.some((city) => city.owner === civ.id && city.production.some((item) => item.kind === 'unit' && item.id === unit.id)) &&
      (gameHasExpansion(state, 'gatheringStorm')
        ? (civ.strategicStockpile[unit.resource!] ?? 0) < strategicResourceTargetForUnit(state, civ, unit)
        : strategicResourceAccessCount(state, civ, unit.resource!) < strategicResourceTargetForUnit(state, civ, unit)))
    .map((unit) => unit.resource!));
}

function uniqueResourceDistrictPlan(state: GameState, civ: Civ): { cityId: number; district: DistrictType;
  q: number; r: number; unitId: string } | undefined {
  if (gameHasExpansion(state, 'gatheringStorm')) return undefined;
  const cities = state.cities.filter((city) => city.owner === civ.id);
  if (!cities.length) return undefined;
  const units = uniqueMilitaryUnits(civ).filter((unit) => unit.resource &&
    availableUnitsForCiv(state, civ).some((available) => available.id === unit.id) &&
    !state.units.some((owned) => owned.owner === civ.id && owned.type === unit.id) &&
    strategicResourceAccessCount(state, civ, unit.resource) === 1)
    .sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id));
  for (const unit of units) {
    const queuedCities = cities.filter((city) => city.production.some((item) => item.kind === 'unit' && item.id === unit.id));
    const candidates = queuedCities.length ? queuedCities : cities;
    const blockers = candidates.map((city) => ({ city, reason: unitBuildBlocker(state, civ, unit, city) }));
    if (blockers.some(({ reason }) => !reason)) continue;
    const blockedHere = blockers.filter(({ reason }) => reason?.startsWith('Requires 2 improved ') && reason.includes('in this city.'));
    if (!blockedHere.length) continue;
    const baseDistrict = unit.district
      ? (DISTRICT_BY_ID[unit.district]?.replaces ?? unit.district)
      : unit.domain === 'sea' ? 'harbor' : unit.domain === 'air' ? 'aerodrome' : 'encampment';
    // Once one eligible city has committed the required training District,
    // keep that single plan. Without this early return, another city's higher
    // production could cause the UU planner to queue a duplicate District
    // before the first one completes.
    const queuedPlan = blockedHere.flatMap(({ city }) => {
      const queuedDistrict = city.production.find((item) => item.kind === 'district' &&
        (DISTRICT_BY_ID[item.id as DistrictType]?.replaces ?? item.id) === baseDistrict &&
        item.q !== undefined && item.r !== undefined);
      return queuedDistrict?.kind === 'district' && queuedDistrict.q !== undefined && queuedDistrict.r !== undefined
        ? [{ cityId: city.id, district: queuedDistrict.id as DistrictType,
          q: queuedDistrict.q, r: queuedDistrict.r, unitId: unit.id, production: cityStats(state, city).yields.production }]
        : [];
    }).sort((a, b) => b.production - a.production || a.cityId - b.cityId)[0];
    if (queuedPlan) return queuedPlan;
    const target = blockedHere.flatMap(({ city }) => {
      const queuedDistrict = city.production.find((item) => item.kind === 'district' &&
        (DISTRICT_BY_ID[item.id as DistrictType]?.replaces ?? item.id) === baseDistrict);
      if (queuedDistrict?.kind === 'district' && queuedDistrict.q !== undefined && queuedDistrict.r !== undefined) {
        return [{ cityId: city.id, district: queuedDistrict.id as DistrictType,
          q: queuedDistrict.q, r: queuedDistrict.r, unitId: unit.id, production: cityStats(state, city).yields.production }];
      }
      if (hasDistrict(state, city, unit.district ?? baseDistrict as DistrictType)) return [];
      return availableDistrictsForCity(state, city)
      .filter((district) => (DISTRICT_BY_ID[district]?.replaces ?? district) === baseDistrict)
      .flatMap((district) => {
        const tile = findDistrictTile(state, city, district);
        return tile ? [{ cityId: city.id, district, q: tile.q, r: tile.r,
          unitId: unit.id, production: cityStats(state, city).yields.production }] : [];
      });
    }).sort((a, b) => b.production - a.production || a.cityId - b.cityId)[0];
    if (target) return target;
  }
  return undefined;
}

function uniqueBuildingIds(civ: Civ): string[] {
  const civDef = CIV_BY_ID[civ.civ];
  return [...new Set([civDef?.uniqueBuilding, civDef?.leaderUniqueBuilding,
    ...(civDef?.additionalUniqueBuildings ?? [])].filter((id): id is string => !!id))];
}

function uniqueDistrictIds(civ: Civ): Set<DistrictType> {
  const civDef = CIV_BY_ID[civ.civ];
  return new Set([civDef?.uniqueDistrict, ...(civDef?.additionalUniqueDistricts ?? [])]
    .filter((id): id is DistrictType => !!id && id in DISTRICT_BY_ID));
}

function uniqueImprovementIds(civ: Civ): string[] {
  const civDef = CIV_BY_ID[civ.civ];
  return [...new Set([civDef?.uniqueImprovement, ...(civDef?.additionalUniqueImprovements ?? [])]
    .filter((id): id is string => !!id))];
}

function preferredUniqueTechGoal(state: GameState, civ: Civ): string | undefined {
  const viable = (id: string | undefined) => !!id && !civ.techs.includes(id) && !!techRoute(state, civ, id);
  const uniqueDistrictTechGoals = [...uniqueDistrictIds(civ)]
    .map((id) => DISTRICT_BY_ID[id]?.tech)
    .filter((id): id is string => viable(id))
    .sort((a, b) => (techRoute(state, civ, a)?.length ?? Infinity) - (techRoute(state, civ, b)?.length ?? Infinity) ||
      (TECH_BY_ID[a]?.cost ?? Infinity) - (TECH_BY_ID[b]?.cost ?? Infinity) || a.localeCompare(b));
  const uniqueBuildingDistrictTechGoals = uniqueBuildingIds(civ)
    .map((id) => BUILDING_BY_ID[id]?.district ? DISTRICT_BY_ID[BUILDING_BY_ID[id]!.district!]?.tech : undefined)
    .filter((id): id is string => viable(id));
  const uniqueBuildingTechGoals = uniqueBuildingIds(civ).map((id) => BUILDING_BY_ID[id]?.tech)
    .filter((id): id is string => viable(id));
  const uniqueImprovementTechGoals = uniqueImprovementIds(civ)
    .map((id) => IMPROVEMENT_BY_ID[id]?.tech)
    .filter((id): id is string => viable(id));
  // Resource-gated UUs sometimes unlock with a Civic instead of a Technology.
  // If their Strategic Resource is still hidden, research the resource's
  // reveal Technology so the AI can find, improve, trade, or settle for it.
  const uniqueUnitResourceTechGoals = uniqueMilitaryUnits(civ)
    .filter((unit) => unit.resource && eraIndex(unit.era) >= eraIndex(civ.era) - 1 &&
      eraIndex(unit.era) <= eraIndex(civ.era) + 1 &&
      !state.units.some((ownedUnit) => ownedUnit.owner === civ.id && ownedUnit.type === unit.id) &&
      !(unit.obsoleteTech && civ.techs.includes(unit.obsoleteTech)) &&
      !(unit.obsoleteCivic && civ.civics.includes(unit.obsoleteCivic)) &&
      strategicResourceAccessCount(state, civ, unit.resource) < 1)
    .map((unit) => RESOURCE_BY_ID[unit.resource!] && resourceRevealTech(state, RESOURCE_BY_ID[unit.resource!]!))
    .filter((id): id is string => viable(id))
    .sort((a, b) => (techRoute(state, civ, a)?.length ?? Infinity) - (techRoute(state, civ, b)?.length ?? Infinity) || a.localeCompare(b));
  // A civilization's replacement military unit is part of its kit even when
  // it is pursuing Science, Culture, or another victory. Route toward a
  // relevant, near-era UU for every AI; war readiness remains a separate
  // domination decision.
  const uniqueUnitGoals = uniqueMilitaryUnits(civ)
    .filter((unit) => unit.tech && eraIndex(unit.era) >= eraIndex(civ.era) - 1 && viable(unit.tech))
    .map((unit) => ({ tech: unit.tech!, eraGap: Math.max(0, eraIndex(unit.era) - eraIndex(civ.era)), cost: unit.cost }));
  const uniqueUnitGoal = uniqueUnitGoals.sort((a, b) => a.eraGap - b.eraGap || a.cost - b.cost || a.tech.localeCompare(b.tech))[0]?.tech;
  const candidates = [
    uniqueDistrictTechGoals[0],
    ...uniqueBuildingDistrictTechGoals,
    ...uniqueUnitResourceTechGoals,
    uniqueUnitGoal,
    ...uniqueBuildingTechGoals,
    ...uniqueImprovementTechGoals,
  ].filter((id): id is string => viable(id));
  return candidates[0];
}

function preferredUniqueCivicGoal(state: GameState, civ: Civ): string | undefined {
  const viable = (id: string) => !civ.civics.includes(id) && !!civicRoute(state, civ, id);
  const uniqueUnitCivic = uniqueMilitaryUnits(civ)
    .filter((unit) => unit.civic && eraIndex(unit.era) >= eraIndex(civ.era) - 1 && viable(unit.civic))
    .sort((a, b) => eraIndex(a.era) - eraIndex(b.era) || a.cost - b.cost || a.id.localeCompare(b.id))[0]?.civic;
  if (uniqueUnitCivic) return uniqueUnitCivic;
  const uniqueDistrictCivic = [...uniqueDistrictIds(civ)]
    .map((id) => DISTRICT_BY_ID[id]?.civic)
    .filter((id): id is string => !!id && viable(id))
    .sort((a, b) => (civicRoute(state, civ, a)?.length ?? Infinity) - (civicRoute(state, civ, b)?.length ?? Infinity) ||
      (CIVIC_BY_ID[a]?.cost ?? Infinity) - (CIVIC_BY_ID[b]?.cost ?? Infinity) || a.localeCompare(b))[0];
  if (uniqueDistrictCivic) return uniqueDistrictCivic;
  const uniqueContentCivic = [...uniqueBuildingIds(civ).map((id) => BUILDING_BY_ID[id]?.civic),
    ...uniqueImprovementIds(civ).map((id) => IMPROVEMENT_BY_ID[id]?.civic)]
    .filter((id): id is string => !!id && viable(id))
    .sort((a, b) => (civicRoute(state, civ, a)?.length ?? Infinity) - (civicRoute(state, civ, b)?.length ?? Infinity) ||
      (CIVIC_BY_ID[a]?.cost ?? Infinity) - (CIVIC_BY_ID[b]?.cost ?? Infinity) || a.localeCompare(b))[0];
  return uniqueContentCivic;
}

function preferredAICivicGoal(state: GameState, civ: Civ, goal: SelectableVictoryType): string | undefined {
  const uniqueCivic = preferredUniqueCivicGoal(state, civ);
  if (uniqueCivic) return uniqueCivic;
  const viable = (id: string) => !civ.civics.includes(id) && !!civicRoute(state, civ, id);
  // Drama and Poetry is an early, low-cost branch from the shared civic tree.
  // Prefer it before the ninth Civic, then resume the selected victory path.
  if (civ.civics.length < 9 && viable('dramaPoetry')) return 'dramaPoetry';
  const priorities: Partial<Record<SelectableVictoryType, string[]>> = {
    science: ['spaceRace', 'coldWar', 'enlightenment', 'craftsmanship'],
    // Prioritize the early Theater Square building unlock before late-game
    // tourism civics. civicRoute() considers distant prerequisites viable too,
    // so placing Social Media first made Culture AIs commit to it from the
    // Medieval Era and leave Amphitheaters without the Humanism museum line.
    culture: ['humanism', 'operaAndBallet', 'colonialism', 'naturalHistory', 'culturalHeritage',
      'conservation', 'massMedia', 'socialMedia', 'coldWar', 'dramaPoetry'],
    religion: ['reformedChurch', 'theologyCivic', 'mysticism'],
    domination: ['mobilization', 'nationalism', 'mercenaries', 'militaryTrainingCivic'],
    diplomatic: ['globalWarmingMitigation', 'nearFutureGovernance', 'internationalSpaceStation', 'diplomaticService'],
    score: ['globalization', 'capitalism', 'enlightenment'],
  };
  return priorities[goal]?.find(viable) ?? availableCivics(state, civ).sort((a, b) => (CIVIC_BY_ID[a]?.cost ?? 0) - (CIVIC_BY_ID[b]?.cost ?? 0))[0];
}

function preferredAIFoundationCivic(state: GameState, civ: Civ): string | undefined {
  const dramaPoetry = CIVIC_BY_ID.dramaPoetry;
  if (civ.civics.length < 9 && dramaPoetry && !civ.civics.includes(dramaPoetry.id) &&
      civicRoute(state, civ, dramaPoetry.id)) return dramaPoetry.id;
  return availableCivics(state, civ)
    .sort((a, b) => (CIVIC_BY_ID[a]?.cost ?? 0) - (CIVIC_BY_ID[b]?.cost ?? 0) || a.localeCompare(b))[0];
}

function isMilitaryType(type: string): boolean {
  const def = UNIT_BY_ID[type];
  return !!def && type !== 'militaryEngineer' && !['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'greatPerson', 'rockBand', 'spy'].includes(def.class);
}

function isMilitary(unit: Unit): boolean {
  return isMilitaryType(unit.type);
}

function militaryUnits(state: GameState, civ: Civ): Unit[] {
  return state.units.filter((u) => u.owner === civ.id && isMilitary(u));
}

function queuedMilitaryCount(state: GameState, civ: Civ): number {
  return state.cities.filter((city) => city.owner === civ.id).reduce((count, city) => {
    const current = city.production[0];
    return count + (current?.kind === 'unit' && isMilitaryType(current.id) ? 1 : 0);
  }, 0);
}

function uniqueDistrictCommitted(state: GameState, civ: Civ, districtType: string): boolean {
  const ownedCities = state.cities.filter((city) => city.owner === civ.id);
  return state.tiles.some((tile) => tile.owner === civ.id && tile.district?.complete && !tile.district.pillaged &&
    (DISTRICT_BY_ID[tile.district.type]?.replaces ?? tile.district.type) === districtType) ||
    ownedCities.some((city) => city.production.some((item) => item.kind === 'district' &&
      (DISTRICT_BY_ID[item.id as DistrictType]?.replaces ?? item.id) === districtType));
}

function uniqueBuildingCommitted(state: GameState, civ: Civ, buildingId: string): boolean {
  return state.cities.some((city) => city.owner === civ.id &&
    (cityBuildings(state, city).includes(buildingId) || city.production.some((item) => item.kind === 'building' && item.id === buildingId)));
}

function holySiteCommitments(state: GameState, civ: Civ): number {
  return state.cities.filter((city) => city.owner === civ.id && (
    hasDistrict(state, city, 'holySite') || city.production.some((item) => item.kind === 'district' &&
      (DISTRICT_BY_ID[item.id as DistrictType]?.replaces ?? item.id) === 'holySite')
  )).length;
}

function militaryStrength(state: GameState, civ: Civ, opponentId?: number): number {
  return civFieldStrengthEstimate(state, civ.id, opponentId);
}

function landCampaignForceSnapshot(state: GameState): Map<number, { strength: number; units: number }> {
  const forces = new Map<number, { strength: number; units: number }>();
  for (const unit of state.units) {
    if (!isMilitary(unit)) continue;
    const def = UNIT_BY_ID[unit.type];
    if (!isLandCampaignUnitDef(def)) continue;
    const force = forces.get(unit.owner) ?? { strength: 0, units: 0 };
    force.strength += (def.strength ?? 0) + (def.rangedStrength ?? def.bombardStrength ?? 0) * 0.5;
    force.units++;
    forces.set(unit.owner, force);
  }
  return forces;
}

function nearestOwnCity(state: GameState, civ: Civ, from: Tile, unit?: Unit): City | undefined {
  const cities = state.cities.filter((city) => city.owner === civ.id && getTile(state, city.q, city.r))
    .sort((a, b) => tileDistance(from, getTile(state, a.q, a.r)!) - tileDistance(from, getTile(state, b.q, b.r)!));
  if (!unit) return cities[0];
  return cities.find((city) => !!findPath(state, unit, city.q, city.r) ||
    !!findPathToAdjacent(state, unit, city.q, city.r));
}

function moveTowardOwnCity(state: GameState, unit: Unit, city: City): boolean {
  const path = findPath(state, unit, city.q, city.r) ?? findPathToAdjacent(state, unit, city.q, city.r);
  return !!path && moveAlongPath(state, unit, path.tiles);
}

function nearestEnemyCity(state: GameState, civ: Civ, from: Tile): City | undefined {
  let best: City | undefined;
  let bestDist = Infinity;
  for (const c of state.cities) {
    if (c.owner === civ.id) continue;
    const other = getCiv(state, c.owner);
    if (!other) continue;
    if (!civ.diplomacy[c.owner]?.war && c.owner !== -1) continue;
    const t = getTile(state, c.q, c.r);
    if (!t) continue;
    const d = tileDistance(from, t);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

function cityHasNavalAccess(state: GameState, city: City): boolean {
  const center = getTile(state, city.q, city.r);
  return !!center && tileNeighbors(state, center).some(isWater);
}

const AI_WAR_RALLY_TARGET_FLAG = 'aiWarRallyTargetCiv';
const AI_WAR_RALLY_STARTED_FLAG = 'aiWarRallyStartedTurn';
// Closed borders can make the 8-hex staging ring unreachable before war.
// Stage the composed force on accessible terrain farther out, then approach
// through the newly opened border after declaring.
const AI_DOMINATION_STAGING_RANGE = 12;

const aiWarRallyCityCache = new WeakMap<GameState, Map<string, {
  turn: number; owners: string; cityId: number;
}>>();
const aiWarRallyPathCooldownCache = new WeakMap<GameState, Map<string, Map<number, {
  cityId: number; q: number; r: number; retryAfterTurn: number;
}>>>();

function canAIUnitCaptureCity(unit: Unit): boolean {
  const def = UNIT_BY_ID[unit.type];
  return !!def && canUnitDefCaptureCity(def);
}

function canUnitDefCaptureCity(def: UnitDef): boolean {
  return def.class === 'melee' || def.class === 'antiCavalry' ||
    def.class === 'cavalry' && def.cavalryRole !== 'ranged';
}

function isLandCampaignUnitDef(def: UnitDef | undefined): def is UnitDef {
  return !!def && def.domain === 'land' && def.class !== 'scout' && def.class !== 'support';
}

function clearAIWarRally(civ: Civ): void {
  delete civ.flags[AI_WAR_RALLY_TARGET_FLAG];
  delete civ.flags[AI_WAR_RALLY_STARTED_FLAG];
}

function aiWarRallyCity(state: GameState, civ: Civ, targetCivId: number): City | undefined {
  const home = state.cities.find((city) => city.owner === civ.id && city.isCapital) ??
    state.cities.find((city) => city.owner === civ.id);
  const cities = state.cities.filter((city) => city.owner === targetCivId)
    .sort((a, b) => Number(b.isCapital) - Number(a.isCapital) ||
      (home ? hexDistance(home.q, home.r, a.q, a.r) - hexDistance(home.q, home.r, b.q, b.r) : 0) || a.id - b.id);
  const owners = cities.map((city) => city.id).sort((a, b) => a - b).join(',');
  const cache = aiWarRallyCityCache.get(state) ?? new Map<string, { turn: number; owners: string; cityId: number }>();
  aiWarRallyCityCache.set(state, cache);
  const cacheKey = `${civ.id}:${targetCivId}`;
  const cached = cache.get(cacheKey);
  if (cached?.turn === state.turn && cached.owners === owners) {
    return cities.find((city) => city.id === cached.cityId) ?? cities[0];
  }

  // Prefer the required Capital when a land force can actually reach its
  // staging ring. On separated landmasses or behind an impassable corridor,
  // rally at the nearest enemy city that can be reached; after war begins the
  // campaign will take that foothold and continue toward the Capital.
  const army = militaryUnits(state, civ).filter((unit) => UNIT_BY_ID[unit.type]?.domain === 'land');
  const target = cities.find((city) => army.some((unit) => {
    const tile = getTile(state, unit.q, unit.r);
    return (hexDistance(unit.q, unit.r, city.q, city.r) <= AI_DOMINATION_STAGING_RANGE &&
      tile?.owner !== targetCivId) || !!aiWarStagingPath(state, unit, targetCivId, city);
  })) ?? cities[0];
  cache.set(cacheKey, { turn: state.turn, owners, cityId: target.id });
  return target;
}

/** A Domination army must reclaim its own original Capital before opening another capital front. */
function aiDominationCapitalTarget(state: GameState, civ: Civ, unit: Unit): City | undefined {
  // City-States have original capitals too, but capturing them does not count
  // toward a Domination victory. Do not let their capitals displace a major's
  // required capital as the army's primary conquest target.
  return state.cities.filter((city) => city.originalCapital && city.owner !== civ.id &&
    !getCiv(state, city.originalOwner)?.isCityState && civ.diplomacy[city.owner]?.war)
    .sort((a, b) => Number(b.originalOwner === civ.id) - Number(a.originalOwner === civ.id) ||
      hexDistance(unit.q, unit.r, a.q, a.r) - hexDistance(unit.q, unit.r, b.q, b.r) || a.id - b.id)[0];
}

function aiCapturedCapitalToGarrison(state: GameState, civ: Civ): City | undefined {
  return state.cities.filter((city) => city.originalCapital && city.owner === civ.id && city.originalOwner !== civ.id &&
    !getCiv(state, city.originalOwner)?.isCityState &&
    civ.diplomacy[city.originalOwner]?.war)
    .sort((a, b) => {
      const nearestEnemyDistance = (city: City) => {
        const originalOwner = state.civs.find((candidate) => candidate.id === city.originalOwner);
        return originalOwner ? Math.min(Infinity, ...militaryUnits(state, originalOwner)
          .map((enemy) => hexDistance(enemy.q, enemy.r, city.q, city.r))) : Infinity;
      };
      return nearestEnemyDistance(a) - nearestEnemyDistance(b) || a.id - b.id;
    })[0];
}

function aiWarFrontReady(state: GameState, civ: Civ, targetCivId: number): boolean {
  const city = aiWarRallyCity(state, civ, targetCivId);
  if (!city) return false;
  const army = militaryUnits(state, civ).filter((unit) => UNIT_BY_ID[unit.type]?.domain === 'land');
  // A Domination-focused leader commits its prepared land force when the
  // civilizations meet; waiting for units to cross closed borders before
  // declaring can strand the army in a long pre-war staging loop.
  if (civ.aiVictoryGoal === 'domination') {
    const uniquePackage = uniqueMilitaryWarPackage(state, civ);
    const activeUniqueResourceDeal = (state.strategicResourceAccessDeals ?? []).some((deal) => {
        const concernsPair = deal.sellerId === civ.id && deal.buyerId === targetCivId ||
          deal.buyerId === civ.id && deal.sellerId === targetCivId;
        const seller = state.civs.find((candidate) => candidate.id === deal.sellerId);
        const buyer = state.civs.find((candidate) => candidate.id === deal.buyerId);
        return concernsPair && deal.turnsRemaining > 0 && !!seller && !!buyer &&
          (uniqueResourceUnitUndeployed(state, seller, deal.resourceId) ||
            uniqueResourceUnitUndeployed(state, buyer, deal.resourceId));
      });
    // If a useful Unique Unit is unlocked or already being produced, stage
    // the campaign until one reaches the field. This lets an active resource
    // deal turn into a real unit instead of being canceled by the declaration.
    // A researched resource-gated unique may still be a few technologies away;
    // keep the supplying partner at peace until that deal expires or the unit
    // has actually deployed, so the resource doesn't vanish mid-preparation.
    if (activeUniqueResourceDeal || !uniquePackage.fielded && (uniquePackage.pending || uniquePackage.trainable)) return false;
    // Require actual city-capturing units near the target; a large army with
    // only Archers cannot finish an assault. Siege remains a production goal,
    // not a declaration prerequisite, so an unavailable early Catapult cannot
    // stall the whole campaign.
    const capturers = army.filter(canAIUnitCaptureCity).length;
    const stagingRange = AI_DOMINATION_STAGING_RANGE;
    const nearbyCapturers = army.filter((unit) => canAIUnitCaptureCity(unit) &&
      hexDistance(unit.q, unit.r, city.q, city.r) <= stagingRange).length;
    const ownedCities = state.cities.filter((ownedCity) => ownedCity.owner === civ.id).length;
    const minimumCampaignForce = Math.max(6, Math.ceil(ownedCities * 1.25));
    const trainableSiege = availableUnitsForCiv(state, civ).some((unit) => unit.class === 'siege' &&
      state.cities.some((ownedCity) => ownedCity.owner === civ.id && !unitBuildBlocker(state, civ, unit, ownedCity)));
    const nearbySiege = army.filter((unit) => UNIT_BY_ID[unit.type]?.class === 'siege' &&
      hexDistance(unit.q, unit.r, city.q, city.r) <= stagingRange).length;
    const rangedOrSiege = army.filter((unit) => {
      const def = UNIT_BY_ID[unit.type];
      return (def?.rangedStrength ?? 0) > 0 || (def?.bombardStrength ?? 0) > 0;
    }).length;
    // A field-strength ratio can be misleading when the rival is tiny: a four-
    // unit army may look overwhelmingly strong against one Slinger, then get
    // trapped in a second front. Keep an absolute, empire-size-scaled floor,
    // actual city capturers, and a city-breaking unit at the front. If a Siege
    // unit is already trainable, require one at the staging line so Archers do
    // not start an assault against defended cities without a way to finish it.
    return army.length >= minimumCampaignForce && capturers >= 2 && nearbyCapturers >= 2 &&
      rangedOrSiege >= 1 && (!trainableSiege || nearbySiege >= 1);
  }
  // Before war, the opponent's borders make its city-adjacent tiles illegal
  // destinations. Measure arrival at the nearest staging ring instead of
  // requiring a path onto a foreign tile that cannot legally be entered yet.
  const stagingRange = 4;
  const required = Math.min(army.length, Math.max(3, Math.ceil(army.length * 0.3)));
  return army.length >= required && army.filter((unit) =>
    hexDistance(unit.q, unit.r, city.q, city.r) <= stagingRange).length >= required;
}

function aiWarStagingPath(state: GameState, unit: Unit, targetCivId: number, targetCity: City): PathResult | undefined {
  // A target-distance-first ranking can fill the entire small search window
  // with the closest ring tiles even when those tiles are cut off by closed
  // third-party borders or impassable terrain. Mix distance to the staging
  // point with distance from this unit so reachable approaches remain in the
  // bounded candidate set while still favoring positions nearer the city.
  const candidates = state.tiles.filter((tile) => tile.owner !== targetCivId &&
    (tile.q !== targetCity.q || tile.r !== targetCity.r) &&
    hexDistance(tile.q, tile.r, targetCity.q, targetCity.r) <= AI_DOMINATION_STAGING_RANGE &&
    !state.units.some((occupant) => occupant.id !== unit.id && occupant.q === tile.q && occupant.r === tile.r))
    .sort((a, b) => (hexDistance(a.q, a.r, targetCity.q, targetCity.r) * 2 +
        hexDistance(unit.q, unit.r, a.q, a.r)) -
      (hexDistance(b.q, b.r, targetCity.q, targetCity.r) * 2 +
        hexDistance(unit.q, unit.r, b.q, b.r)) || a.q - b.q || a.r - b.r);
  for (const tile of candidates.slice(0, 24)) {
    if (tile.q === unit.q && tile.r === unit.r) continue;
    const path = findPath(state, unit, tile.q, tile.r);
    if (path?.tiles.length) return path;
  }
  return undefined;
}

function nearestBarbCamp(state: GameState, civ: Civ, unit: Unit, from: Tile): Tile | undefined {
  return state.tiles.filter((tile) => tile.barbCamp)
    .sort((a, b) => tileDistance(from, a) - tileDistance(from, b))
    .find((camp) => !!findPath(state, unit, camp.q, camp.r) ||
      !!findPathToAdjacent(state, unit, camp.q, camp.r));
}

function nearestUnexplored(state: GameState, civ: Civ, unit: Unit, from: Tile, maxDist = 18): Tile | undefined {
  const candidates = state.tiles.filter((tile) => !civ.explored[`${tile.q},${tile.r}`] &&
    !(tile.q === unit.q && tile.r === unit.r) && tile.terrain !== 'ocean' && tile.terrain !== 'mountain' &&
    tileDistance(from, tile) <= maxDist)
    .sort((a, b) => {
      const score = (tile: Tile) => -tileDistance(from, tile) + (tile.naturalWonder ? 8 : 0) + (tile.goodyHut ? 5 : 0);
      return score(b) - score(a);
    });
  // The closest unknown hex may sit behind a closed foreign border or be
  // blocked by units. Skip unreachable goals so explorers do not idle on the
  // same failed path every turn.
  return candidates.slice(0, 12).find((tile) => !!findPath(state, unit, tile.q, tile.r));
}

function moveToward(state: GameState, unit: Unit, q: number, r: number, maxCost?: number): boolean {
  const budget = Math.min(unit.moves, maxCost ?? unit.moves);
  if (budget <= 0) return false;
  // Pathfind to the destination without a movement budget, then walk as far as
  // the unit can afford this turn. Otherwise distant targets are unreachable.
  const path = findPath(state, unit, q, r, { ignoreUnits: false });
  if (!path || path.tiles.length === 0) return false;
  return moveAlongPath(state, unit, path.tiles);
}

function attackAICityIfSafe(state: GameState, unit: Unit, city: City, mode?: UnitAttackMode,
  traceDecision?: AIUnitDecisionTrace): boolean {
  if (!canAttackCity(state, unit, city, false, mode)) {
    traceDecision?.(`domination-capital-strike-unavailable:${unit.type}:${city.id}`);
    return false;
  }
  const prediction = combatPrediction(state, unit, city, mode);
  const projectedUnitRetaliation = state.units.reduce((damage, enemy) => {
    if (enemy.owner !== city.owner || !isMilitary(enemy) || enemy.hp <= 0) return damage;
    // Enemy units have another turn before this attacker can act again. Restore
    // their normal movement/attack readiness for a conservative estimate of
    // which units already in range can join the city in killing the capturer.
    const response = { ...enemy, moves: enemy.maxMoves, hasAttacked: false,
      movedThisTurn: false, hasMovedThisTurn: false };
    if (!canAttackUnit(state, response, unit)) return damage;
    return damage + combatPrediction(state, response, unit).estimatedDamage;
  }, 0);
  // Preserve city-capturers and siege weapons when the city plus units in range
  // can kill them. Siege bombardment is ranged damage, but the slow unit itself
  // is exposed to enemy-unit retaliation and must not be treated like a mobile
  // Archer that can safely fire from a distant position.
  const siegeUnit = UNIT_BY_ID[unit.type]?.class === 'siege';
  if ((!isRangedUnit(unit) || siegeUnit) &&
      prediction.estimatedRetaliation + projectedUnitRetaliation >= unit.hp &&
      city.hp > prediction.estimatedCityDamage) {
    traceDecision?.(`domination-capital-strike-held:${unit.type}:${city.id}:city=${prediction.estimatedCityDamage}:` +
      `cityRet=${prediction.estimatedRetaliation}:unitRet=${projectedUnitRetaliation}:hp=${unit.hp}`);
    return false;
  }
  resolveCityCombat(state, unit, city, mode);
  traceDecision?.(`domination-capital-strike-resolved:${unit.type}:${city.id}:city=${prediction.estimatedCityDamage}:` +
    `cityRet=${prediction.estimatedRetaliation}:unitRet=${projectedUnitRetaliation}:hp=${unit.hp}`);
  return true;
}

function attackIfPossible(state: GameState, unit: Unit): boolean {
  const option = bestAttackOption(state, unit);
  if (!option) return false;
  const { target, mode } = option;
  if ('pop' in target) {
    return attackAICityIfSafe(state, unit, target, mode);
  }
  if ('district' in target) {
    if (!canAttackDefensibleDistrict(state, unit, target, false, mode)) return false;
    resolveDefensibleDistrictCombat(state, unit, target, mode);
    return true;
  }
  if (!('moves' in target)) return false;
  if (!canAttackUnit(state, unit, target, false, mode)) return false;
  resolveUnitCombat(state, unit, target, mode);
  return true;
}

function attackWhileAble(state: GameState, unit: Unit): boolean {
  let attacked = false;
  while (attackIfPossible(state, unit)) attacked = true;
  return attacked;
}

/** Ranged attackers must path to an open firing hex, since enemy cities and units block their center tile. */
function moveRangedToAttackRange(state: GameState, unit: Unit, targetQ: number, targetR: number, range: number,
  traceDecision?: AIUnitDecisionTrace): boolean {
  const def = UNIT_BY_ID[unit.type];
  const here = getTile(state, unit.q, unit.r);
  const target = getTile(state, targetQ, targetR);
  if (!def || !here || !target || unit.moves <= 0) return false;
  const startQ = unit.q;
  const startR = unit.r;
  const targetCity = state.cities.find((city) => city.q === targetQ && city.r === targetR);
  const firingHexes = state.tiles.filter((tile) => tileDistance(tile, target) > 0 &&
    (def.domain === 'sea') === isWater(tile) &&
    tileDistance(tile, target) <= range)
    .sort((a, b) => tileDistance(here, a) - tileDistance(here, b) || a.q - b.q || a.r - b.r);
  // Prefer a reachable hex with legal line of fire. Merely being in range is
  // insufficient when hills, woods, or mountains block ranged sight; without
  // this check artillery can keep shuffling between unusable firing positions.
  const canFireFrom = (tile: Tile): boolean => {
    if (!targetCity) return true;
    const oldQ = unit.q;
    const oldR = unit.r;
    const oldMoves = unit.moves;
    const oldMoved = unit.movedThisTurn;
    unit.q = tile.q;
    unit.r = tile.r;
    // Evaluate whether the position can fire once the unit has settled there.
    unit.moves = unit.maxMoves;
    unit.movedThisTurn = false;
    const legal = canAttackCity(state, unit, targetCity);
    unit.q = oldQ;
    unit.r = oldR;
    unit.moves = oldMoves;
    unit.movedThisTurn = oldMoved;
    return legal;
  };
  const legalFiringHexes = firingHexes.filter(canFireFrom);
  for (const tile of legalFiringHexes.length > 0 ? legalFiringHexes : firingHexes) {
    if (tile.q === unit.q && tile.r === unit.r) continue;
    const path = findPath(state, unit, tile.q, tile.r);
    if (path?.tiles.length && moveAlongPath(state, unit, path.tiles)) {
      traceDecision?.(`domination-ranged-approach:${unit.type}:${targetCity?.id ?? 'none'}:from=${startQ},${startR}:` +
        `to=${tile.q},${tile.r}:legal=${legalFiringHexes.length}/${firingHexes.length}:path=${path.cost}`);
      return true;
    }
  }
  traceDecision?.(`domination-ranged-no-path:${unit.type}:${targetCity?.id ?? 'none'}:from=${startQ},${startR}:` +
    `legal=${legalFiringHexes.length}/${firingHexes.length}:dist=${tileDistance(here, target)}`);
  return false;
}

function moveAndAttack(state: GameState, unit: Unit, targetQ: number, targetR: number,
  traceDecision?: AIUnitDecisionTrace): boolean {
  const tile = getTile(state, unit.q, unit.r);
  const target = getTile(state, targetQ, targetR);
  if (!tile || !target) return false;
  const targetCity = state.cities.find((city) => city.q === targetQ && city.r === targetR);
  const def = UNIT_BY_ID[unit.type];
  if (!def) return false;
  const startQ = unit.q;
  const startR = unit.r;
  const startMoves = unit.moves;
  const acted = (attacked = false) => attacked || unit.q !== startQ || unit.r !== startR || unit.moves < startMoves;
  const traceCityDamage = (before: number | undefined) => {
    if (targetCity && before !== undefined && targetCity.hp < before) {
      traceDecision?.(`domination-city-damage:${targetCity.id}:${unit.type}:dealt=${before - targetCity.hp}:hp=${targetCity.hp}`);
    }
  };
  const targetDistrictType = target.district && (DISTRICT_BY_ID[target.district.type]?.replaces ?? target.district.type);
  if (targetDistrictType === 'encampment' && target.district?.complete && !target.district.pillaged && target.owner !== unit.owner) {
    const distanceToDistrict = tileDistance(tile, target);
    const rangeToDistrict = isRangedUnit(unit) ? (def.range ?? 2) : 1;
    if (distanceToDistrict <= rangeToDistrict && attackWhileAble(state, unit)) return true;
    if (unit.moves > 0) {
      const path = findPathToAdjacent(state, unit, targetQ, targetR);
      if (path && path.tiles.length > 0) moveAlongPath(state, unit, path.tiles);
    }
    const attacked = (unit.moves > 0 || !unit.hasAttacked) && attackWhileAble(state, unit);
    return acted(attacked);
  }
  const dist = tileDistance(tile, target);
  const range = isRangedUnit(unit) ? (def.range ?? 2) : 1;
  if (dist <= range) {
    const hpBefore = targetCity?.hp;
    const attacked = attackWhileAble(state, unit);
    traceCityDamage(hpBefore);
    if (attacked) return true;
  }
  if (dist <= range && !isRangedUnit(unit)) return false;
  if (isRangedUnit(unit)) {
    // Move into an open firing hex; the enemy city or unit itself is blocked.
    moveRangedToAttackRange(state, unit, targetQ, targetR, range, traceDecision);
    const hpBefore = targetCity?.hp;
    const attacked = (unit.moves > 0 || !unit.hasAttacked) && attackWhileAble(state, unit);
    traceCityDamage(hpBefore);
    return acted(attacked);
  }
  // Melee: keep one movement point for the attack.
  const budget = unit.moves > 1 ? unit.moves - 1 : unit.moves;
  if (budget > 0) {
    const path = findPathToAdjacent(state, unit, targetQ, targetR);
    if (path && path.tiles.length > 0) {
      const fullMovement = unit.moves;
      unit.moves = budget;
      if (!moveAlongPath(state, unit, path.tiles)) {
        // Rough terrain can cost two Movement points for the first step. If
        // preserving an attack point would leave the unit stalled, spend its
        // full allowance to close the distance and attack next turn.
        unit.moves = fullMovement;
        moveAlongPath(state, unit, path.tiles);
      }
    }
  }
  const hpBefore = targetCity?.hp;
  const attacked = (unit.moves > 0 || !unit.hasAttacked) && attackWhileAble(state, unit);
  traceCityDamage(hpBefore);
  return acted(attacked);
}

/** Find a reachable, unoccupied gap in a hostile city's siege ring. */
function dominationSiegeRingGap(state: GameState, unit: Unit, city: City): PathResult | null | undefined {
  const def = UNIT_BY_ID[unit.type];
  const here = getTile(state, unit.q, unit.r);
  const center = getTile(state, city.q, city.r);
  if (!def || unit.moves <= 0 || !['melee', 'antiCavalry', 'cavalry', 'navalMelee', 'navalRanged', 'navalRaider'].includes(def.class) ||
      !here || def.cavalryRole === 'ranged' || hexDistance(unit.q, unit.r, city.q, city.r) > 8 ||
      !center || cityIsBesieged(state, city)) return undefined;
  const ring = tileNeighbors(state, center).filter((tile) => !isImpassable(tile));
  // A unit already occupying the perimeter contributes to the siege. Keep it
  // there instead of retargeting it to another gap on the next turn.
  if (ring.some((tile) => tile.q === unit.q && tile.r === unit.r)) return undefined;
  const assignedByOthers = new Set(state.units.filter((other) => other.owner === unit.owner && other.id !== unit.id &&
    other.destination && hexDistance(other.destination.q, other.destination.r, city.q, city.r) === 1)
    .map((other) => `${other.destination!.q},${other.destination!.r}`));
  const candidates = ring.filter((tile) => {
    if (!tile || isImpassable(tile) || (def.domain === 'sea') !== isWater(tile)) return false;
    if (state.units.some((other) => other.id !== unit.id && other.q === tile.q && other.r === tile.r)) return false;
    if (assignedByOthers.has(`${tile.q},${tile.r}`)) return false;
    const domain = isWater(tile) ? 'sea' : 'land';
    return !isTileInEnemyZoneOfControl(state, city.owner, tile, domain);
  }).sort((a, b) => tileDistance(here, a) - tileDistance(here, b) || a.q - b.q || a.r - b.r);
  let destination = unit.destination && candidates.find((tile) =>
    tile.q === unit.destination!.q && tile.r === unit.destination!.r);
  if (!destination) {
    unit.destination = undefined;
    for (const tile of candidates) {
      const path = findPath(state, unit, tile.q, tile.r);
      if (path?.tiles.length) {
        destination = tile;
        unit.destination = { q: tile.q, r: tile.r };
        break;
      }
    }
  }
  return destination ? findPath(state, unit, destination.q, destination.r) : undefined;
}

function chooseBestMilitaryUnit(state: GameState, civ: Civ, city: City): UnitDef | undefined {
  // This chooser fills the field army used for exploration, defense, and
  // land campaigns. Naval commitments have their own coastal planner below;
  // allowing a Quadrireme to satisfy a land-force quota creates false army
  // strength on island and coastal maps.
  const avail = availableUnitsForCiv(state, civ).filter((u) =>
    isLandCampaignUnitDef(u) && !u.faithCost && u.id !== 'militaryEngineer' &&
    !['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'greatPerson', 'rockBand', 'spy'].includes(u.class) &&
    !unitBuildBlocker(state, civ, u, city),
  );
  if (avail.length === 0) return undefined;
  const army = militaryUnits(state, civ);
  const landCampaignArmy = army.filter((unit) => isLandCampaignUnitDef(UNIT_BY_ID[unit.type]));
  // Each city is planned in sequence, but fielded units do not change until a
  // queued unit finishes. Include the current unit commitment from every city
  // when balancing roles so multiple cities cannot all see the same siege
  // shortage and queue Trebuchets in parallel.
  const queuedLandCampaignUnits = state.cities.filter((ownedCity) => ownedCity.owner === civ.id)
    .flatMap((ownedCity) => {
      const current = ownedCity.production[0];
      const def = current?.kind === 'unit' ? UNIT_BY_ID[current.id] : undefined;
      return isLandCampaignUnitDef(def) ? [def] : [];
    });
  const projectedLandCampaignArmy = [
    ...landCampaignArmy.map((unit) => UNIT_BY_ID[unit.type]).filter((def): def is UnitDef => !!def),
    ...queuedLandCampaignUnits,
  ];
  const rangedCount = projectedLandCampaignArmy.filter((unit) => (unit.rangedStrength ?? 0) > 0).length;
  const siegeCount = projectedLandCampaignArmy.filter((unit) => unit.class === 'siege').length;
  const cityCapturerCount = projectedLandCampaignArmy.filter(canUnitDefCaptureCity).length;
  const meleeCount = projectedLandCampaignArmy.filter((unit) => (unit.strength ?? 0) > 0 &&
    !(unit.rangedStrength ?? 0) && unit.class !== 'siege').length;
  const rangedShare = projectedLandCampaignArmy.length ? rangedCount / projectedLandCampaignArmy.length : 0;
  const siegeShare = projectedLandCampaignArmy.length ? siegeCount / projectedLandCampaignArmy.length : 0;
  const meleeShare = projectedLandCampaignArmy.length ? meleeCount / projectedLandCampaignArmy.length : 0;
  const atWar = Object.values(civ.diplomacy).some((d) => d.war);
  const conquestFocus = civ.aiVictoryGoal === 'domination';
  const siegeShareTarget = conquestFocus ? 0.25 : atWar ? 0.20 : 0.08;
  const uniqueUnitIds = new Set(uniqueMilitaryUnits(civ).map((unit) => unit.id));
  const uniqueUnitsCommitted = army.filter((unit) => uniqueUnitIds.has(unit.type)).length +
    state.cities.filter((ownedCity) => ownedCity.owner === civ.id)
      .reduce((count, ownedCity) => count + ownedCity.production.filter((item) =>
        item.kind === 'unit' && uniqueUnitIds.has(item.id)).length, 0);
  const uniqueUnitTarget = conquestFocus && atWar ? 2 : 1;
  const underTargetAvail = avail.filter((unit) => !uniqueUnitIds.has(unit.id) || uniqueUnitsCommitted < uniqueUnitTarget);
  // The shared UU package planner commits one or two units by strategic need.
  // Do not let the generic wartime force builder bypass that cap and fill every
  // city's queue with the same Unique Unit.
  const forceCandidates = underTargetAvail;
  if (forceCandidates.length === 0) return undefined;
  const projectedForceSize = projectedLandCampaignArmy.length;
  const desiredCapturerCount = conquestFocus
    ? Math.min(5, Math.max(2, Math.ceil(projectedForceSize * 0.3))) : 0;
  const committedCapturers = cityCapturerCount;
  const trainableSiege = conquestFocus && availableUnitsForCiv(state, civ).some((unit) => unit.class === 'siege' &&
    state.cities.some((ownedCity) => ownedCity.owner === civ.id && !unitBuildBlocker(state, civ, unit, ownedCity)));
  const desiredSiegeCount = trainableSiege ? Math.min(3, Math.max(1, Math.ceil(projectedForceSize * 0.2))) : 0;
  const cityProduction = Math.max(1, cityStats(state, city).yields.production);
  const score = (def: UnitDef) => {
    const ranged = (def.rangedStrength ?? def.bombardStrength ?? 0) > 0;
    const siege = def.class === 'siege';
    const melee = (def.strength ?? 0) > 0 && !ranged && !siege;
    const roleBonus = ranged ? Math.max(0, 0.34 - rangedShare) * 65
      : siege ? Math.max(0, siegeShareTarget - siegeShare) * 65
        : melee ? Math.max(0, 0.48 - meleeShare) * 35 : 0;
    const strength = (def.strength ?? 0) + (def.rangedStrength ?? def.bombardStrength ?? 0) * 0.72;
    const uniqueUnitBonus = uniqueUnitIds.has(def.id) ? 14 : 0;
    const cost = productionCost(state, city, { kind: 'unit', id: def.id, progress: 0 });
    const turns = cost / cityProduction;
    return strength + eraIndex(def.era) * 3 + roleBonus + uniqueUnitBonus - Math.max(0, turns - 5) * 1.6;
  };
  let candidates = forceCandidates;
  // A blanket melee-share floor can starve siege weapons forever: a large
  // Archer-heavy army stays below 35% melee and keeps choosing melee units,
  // even after it already has the two units needed to capture a city. For a
  // Domination campaign, fill the minimum capturer role first, then let the
  // siege-share target bring actual city breakers into the force.
  if ((conquestFocus && committedCapturers < desiredCapturerCount || atWar && !conquestFocus && meleeShare < 0.35)) {
    const meleeOptions = forceCandidates.filter(canUnitDefCaptureCity);
    if (meleeOptions.length) candidates = meleeOptions;
  } else if (conquestFocus && trainableSiege && siegeCount < desiredSiegeCount) {
    const siegeOptions = forceCandidates.filter((unit) => unit.class === 'siege');
    if (siegeOptions.length) candidates = siegeOptions;
  } else if ((atWar || conquestFocus) && siegeShare >= 0.35) {
    const nonSiegeOptions = forceCandidates.filter((unit) => unit.class !== 'siege');
    if (nonSiegeOptions.length) candidates = nonSiegeOptions;
  }
  candidates.sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id));
  return candidates[0];
}

function aiBuildingScore(state: GameState, civ: Civ, city: City, cityState: ReturnType<typeof cityStats>,
  building: NonNullable<(typeof BUILDING_BY_ID)[string]>): number {
  const yields = buildingBaseYields(state, building);
  const weights: Record<string, number> = { food: 1.15, production: 1.8, science: 1.55, culture: 1.35, gold: 1.1, faith: civ.religion ? 0.9 : 0.45 };
  let value = Object.entries(yields).reduce((sum, [yieldType, amount]) => sum + (amount ?? 0) * (weights[yieldType] ?? 0.7), 0);
  if (building.uniqueTo) value += 2;
  if (uniqueBuildingIds(civ).includes(building.id)) value += 8;
  if (building.id === 'monument' && civ.civics.length < 5) value += 5;
  if (building.id === 'granary' && cityState.housing <= city.pop + 1) value += 7;
  if (building.id === 'shrine' && civ.religion) value += 3;
  if (building.id === 'library' && civ.techs.length < 10) value += 4;
  const districtType = building.district ? DISTRICT_BY_ID[building.district]?.replaces ?? building.district : undefined;
  if (civ.aiVictoryGoal === 'science' && districtType === 'campus') value += 5;
  if (civ.aiVictoryGoal === 'culture' && districtType === 'theaterSquare') value += 5;
  if (civ.aiVictoryGoal === 'religion' && districtType === 'holySite') value += 5;
  if (civ.aiVictoryGoal === 'domination' && districtType === 'encampment') value += 5;
  const production = Math.max(1, cityState.yields.production);
  const turns = productionCost(state, city, { kind: 'building', id: building.id, progress: 0 }) / production;
  // Discount investments with a long payback time while avoiding a hard cutoff
  // that made productive late-game cities idle through all useful buildings.
  return (value * 12 + 4) / (1 + turns / 18);
}

function settlerCommitmentCount(state: GameState, civ: Civ): number {
  const units = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'settler').length;
  const queued = state.cities
    .filter((city) => city.owner === civ.id)
    .reduce((count, city) => count + city.production.filter((item) => item.kind === 'unit' && item.id === 'settler').length, 0);
  return units + queued;
}

function builderCommitmentCount(state: GameState, civ: Civ): number {
  // Exhausted Builders remain on the map but cannot improve another tile.
  // They must not block production of a replacement Builder.
  const units = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'builder' && (unit.charges ?? 0) > 0).length;
  const queued = state.cities
    .filter((city) => city.owner === civ.id)
    .reduce((count, city) => count + city.production.filter((item) => item.kind === 'unit' && item.id === 'builder').length, 0);
  return units + queued;
}

export function desiredAICityCount(civ: Civ): number {
  return Math.min(10, 6 + Math.floor(eraIndex(civ.era) * 1.2));
}

function bestScienceSpaceportCityId(state: GameState, civ: Civ): number | undefined {
  if (civ.aiVictoryGoal !== 'science') return undefined;
  const hasRocketry = civ.techs.includes('rocketry');
  const cities = state.cities.filter((city) => city.owner === civ.id);
  const complete = state.tiles.filter((tile) => tile.owner === civ.id && tile.district?.complete &&
    (DISTRICT_BY_ID[tile.district.type]?.replaces ?? tile.district.type) === 'spaceport').length;
  const target = complete > 0 ? 2 : 1;
  const committed = state.tiles.filter((tile) => tile.owner === civ.id && tile.district &&
    (DISTRICT_BY_ID[tile.district.type]?.replaces ?? tile.district.type) === 'spaceport').length +
    cities.reduce((count, candidate) => count + candidate.production.filter((item) => item.kind === 'district' &&
      (DISTRICT_BY_ID[item.id as DistrictType]?.replaces ?? item.id) === 'spaceport').length, 0);
  if (committed >= target) return undefined;
  return cities.filter((city) => {
    const districtCommitments = districtCountForCity(state, city) +
      city.production.filter((item) => item.kind === 'district').length;
    const hasDistrictCapacity = districtCommitments < maxDistricts(state, city);
    const hasFutureLaunchSlot = hasRocketry || districtCommitments <= maxDistricts(state, city) - 1;
    return hasDistrictCapacity && hasFutureLaunchSlot &&
      (!hasRocketry || (availableDistrictsForCity(state, city)
        .some((type) => (DISTRICT_BY_ID[type]?.replaces ?? type) === 'spaceport'))) &&
      !!findDistrictTile(state, city, 'spaceport');
  })
    .sort((a, b) => cityStats(state, b).yields.production - cityStats(state, a).yields.production || a.id - b.id)[0]?.id;
}

type AIScienceProjectPlan = { cityId: number; projectId: string };

function bestScienceProjectPlan(state: GameState, civ: Civ): AIScienceProjectPlan | undefined {
  if (civ.aiVictoryGoal !== 'science') return undefined;
  const cities = state.cities.filter((city) => city.owner === civ.id && hasDistrict(state, city, 'spaceport'));
  const existing = cities.flatMap((city) => city.production
    .filter((item) => item.kind === 'project' && PROJECT_BY_ID[item.id]?.space &&
      availableProjectsForCity(state, city).includes(item.id))
    .map((item) => ({ cityId: city.id, projectId: item.id })))[0];
  if (existing) return existing;
  return cities.flatMap((city) => availableProjectsForCity(state, city)
    .filter((id) => PROJECT_BY_ID[id]?.space)
    .map((projectId) => ({ city, projectId })))
    .sort((a, b) => cityStats(state, b.city).yields.production - cityStats(state, a.city).yields.production ||
      a.city.id - b.city.id)
    .map(({ city, projectId }) => ({ cityId: city.id, projectId }))[0];
}

function prioritizeScienceProject(state: GameState, civ: Civ, city: City,
  scienceProjectPlan?: AIScienceProjectPlan): boolean {
  if (civ.aiVictoryGoal !== 'science' || city.id !== scienceProjectPlan?.cityId) return false;
  const queuedIndex = city.production.findIndex((item) => item.kind === 'project' && item.id === scienceProjectPlan.projectId);
  if (queuedIndex >= 0) {
    if (queuedIndex > 0) moveQueueItem(state, city, queuedIndex, -queuedIndex);
    return true;
  }
  if (!availableProjectsForCity(state, city).includes(scienceProjectPlan.projectId)) return false;
  const interrupted = city.production[0];
  if (interrupted) cancelQueueItem(state, city, 0);
  if (!queueItem(state, city, { kind: 'project', id: scienceProjectPlan.projectId, progress: 0 })) {
    if (interrupted && queueItem(state, city, interrupted)) {
      const restoredIndex = city.production.findIndex((item) => item.kind === interrupted.kind &&
        item.id === interrupted.id && item.q === interrupted.q && item.r === interrupted.r);
      if (restoredIndex > 0) moveQueueItem(state, city, restoredIndex, -restoredIndex);
    }
    return false;
  }
  const projectIndex = city.production.findIndex((item) => item.kind === 'project' &&
    item.id === scienceProjectPlan.projectId);
  if (projectIndex > 0) moveQueueItem(state, city, projectIndex, -projectIndex);
  return true;
}

type AICultureTheaterPlan = { cityId: number; buildingId: string };
const AI_CULTURE_THEATER_BUILDINGS = ['amphitheater', 'marae', 'artMuseum', 'archaeologicalMuseum',
  'broadcastCenter', 'filmStudio'] as const;

function cultureBuildingBaseId(buildingId: string): string {
  const replacement = BUILDING_BY_ID[buildingId]?.replaces;
  return replacement === 'amphitheater' || replacement === 'broadcastCenter' ? replacement : buildingId;
}

function hasCultureBuilding(civ: Civ, buildings: Set<string>, baseId: string): boolean {
  return buildings.has(baseId) || uniqueBuildingIds(civ).some((id) =>
    BUILDING_BY_ID[id]?.replaces === baseId && buildings.has(id));
}

function cultureBuildingForCity(state: GameState, civ: Civ, city: City, baseId: string): string {
  const replacement = uniqueBuildingIds(civ).find((id) => BUILDING_BY_ID[id]?.replaces === baseId &&
    productionQueueBlockerReason(state, city, { kind: 'building', id, progress: 0 }) === null);
  return replacement ?? baseId;
}

function bestCultureTheaterBuildingPlan(state: GameState, civ: Civ): AICultureTheaterPlan | undefined {
  if (civ.aiVictoryGoal !== 'culture' || civ.flags.disableCultureTheaterPlan) {
    delete civ.flags.aiCultureTheaterCity;
    delete civ.flags.aiCultureTheaterBuilding;
    return undefined;
  }
  const cachedCityId = (civ.flags.aiCultureTheaterCity ?? 0) - 1;
  const cachedBuilding = AI_CULTURE_THEATER_BUILDINGS[(civ.flags.aiCultureTheaterBuilding ?? 0) - 1];
  if (cachedCityId >= 0 && cachedBuilding) {
    const cachedCity = state.cities.find((candidate) => candidate.id === cachedCityId && candidate.owner === civ.id);
    const cachedBuildings = cachedCity && new Set(cityBuildings(state, cachedCity));
    if (cachedCity && cachedBuildings && hasDistrict(state, cachedCity, 'theaterSquare') &&
        !hasCultureBuilding(civ, cachedBuildings, cultureBuildingBaseId(cachedBuilding))) {
      return { cityId: cachedCity.id, buildingId: cachedBuilding };
    }
  }
  delete civ.flags.aiCultureTheaterCity;
  delete civ.flags.aiCultureTheaterBuilding;
  const cities = state.cities.filter((candidate) => candidate.owner === civ.id);
  const expansionStillNeeded = cities.length < desiredAICityCount(civ);
  const cityBuildingsById = new Map(cities.map((city) => [city.id, new Set(city.buildings)]));
  const theaterCities = new Set<number>();
  for (const tile of state.tiles) {
    if (tile.owner !== civ.id || tile.cityId === undefined || !tile.district?.complete) continue;
    const buildings = cityBuildingsById.get(tile.cityId);
    for (const buildingId of tile.district.buildings) buildings?.add(buildingId);
    if ((DISTRICT_BY_ID[tile.district.type]?.replaces ?? tile.district.type) === 'theaterSquare') {
      theaterCities.add(tile.cityId);
    }
  }
  const candidates = cities.flatMap((candidate) => {
    if (!theaterCities.has(candidate.id)) return [];
    const currentOrder = candidate.production[0];
    if (currentOrder?.kind === 'unit' && (currentOrder.id === 'builder' ||
        currentOrder.id === 'settler' && expansionStillNeeded)) return [];
    const built = cityBuildingsById.get(candidate.id)!;
    const queue = candidate.production;
    const queuedBuilding = queue.find((item) => item.kind === 'building' &&
      AI_CULTURE_THEATER_BUILDINGS.includes(item.id as typeof AI_CULTURE_THEATER_BUILDINGS[number]));
    let next: string | undefined;
    if (queuedBuilding) next = queuedBuilding.id;
    else if (!hasCultureBuilding(civ, built, 'amphitheater')) {
      next = cultureBuildingForCity(state, civ, candidate, 'amphitheater');
    }
    else if (!built.has('artMuseum') && !built.has('archaeologicalMuseum')) {
      const artMuseum: import('./types').ProductionItem = { kind: 'building', id: 'artMuseum', progress: 0 };
      next = productionQueueBlockerReason(state, candidate, artMuseum) === null ? 'artMuseum' : 'archaeologicalMuseum';
      if (next === 'archaeologicalMuseum' && productionQueueBlockerReason(state, candidate,
          { kind: 'building', id: next, progress: 0 }) !== null) return [];
    } else if (!hasCultureBuilding(civ, built, 'broadcastCenter')) {
      next = cultureBuildingForCity(state, civ, candidate, 'broadcastCenter');
    }
    if (!next) return [];
    const queuedIndex = queue.findIndex((item) => item.kind === 'building' && item.id === next);
    if (queuedIndex < 0 && productionQueueBlockerReason(state, candidate,
        { kind: 'building', id: next, progress: 0 }) !== null) return [];
    const baseId = cultureBuildingBaseId(next);
    const stage = baseId === 'amphitheater' ? 0 : baseId === 'artMuseum' || baseId === 'archaeologicalMuseum' ? 1 : 2;
    return [{ city: candidate, buildingId: next, stage, queuedIndex }];
  }).sort((a, b) => Number(b.queuedIndex >= 0) - Number(a.queuedIndex >= 0) ||
    cityStats(state, b.city).yields.production - cityStats(state, a.city).yields.production || a.city.id - b.city.id);
  const completedAmphitheaters = [...cityBuildingsById.values()].filter((buildings) =>
    hasCultureBuilding(civ, buildings, 'amphitheater')).length;
  const completedMuseums = [...cityBuildingsById.values()].filter((buildings) =>
    buildings.has('artMuseum') || buildings.has('archaeologicalMuseum')).length;
  const completedBroadcastCenters = [...cityBuildingsById.values()].filter((buildings) =>
    hasCultureBuilding(civ, buildings, 'broadcastCenter')).length;
  // Secure one of each major tourism milestone before spending production on
  // every Theater Square's Amphitheater. Otherwise the planner can keep adding
  // early Great Work slots and never finish the first Museum or Broadcast
  // Center, even after their unlocks are available.
  const firstMilestone = completedAmphitheaters === 0
    ? candidates.filter((candidate) => cultureBuildingBaseId(candidate.buildingId) === 'amphitheater')
    : completedMuseums === 0
      ? candidates.filter((candidate) => ['artMuseum', 'archaeologicalMuseum'].includes(cultureBuildingBaseId(candidate.buildingId)))
      : completedBroadcastCenters === 0
        ? candidates.filter((candidate) => cultureBuildingBaseId(candidate.buildingId) === 'broadcastCenter')
        : [];
  const target = (firstMilestone.length > 0 ? firstMilestone : candidates)[0];
  if (!target) return undefined;
  const buildingCode = AI_CULTURE_THEATER_BUILDINGS.indexOf(target.buildingId as typeof AI_CULTURE_THEATER_BUILDINGS[number]) + 1;
  civ.flags.aiCultureTheaterCity = target.city.id + 1;
  civ.flags.aiCultureTheaterBuilding = buildingCode;
  return { cityId: target.city.id, buildingId: target.buildingId };
}

function prioritizeCultureTheaterBuilding(state: GameState, civ: Civ, city: City,
  culturePlan?: AICultureTheaterPlan): boolean {
  if (civ.aiVictoryGoal !== 'culture' || city.id !== culturePlan?.cityId) return false;
  const buildingId = culturePlan.buildingId;
  const queuedIndex = city.production.findIndex((item) => item.kind === 'building' && item.id === buildingId);
  if (queuedIndex >= 0) {
    if (queuedIndex > 0) moveQueueItem(state, city, queuedIndex, -queuedIndex);
    return true;
  }
  if (!availableBuildingsForCity(state, city).some((building) => building.id === buildingId)) return false;
  const interrupted = city.production[0];
  if (interrupted) cancelQueueItem(state, city, 0);
  if (!queueItem(state, city, { kind: 'building', id: buildingId, progress: 0 })) {
    if (interrupted && queueItem(state, city, interrupted)) {
      const restoredIndex = city.production.findIndex((item) => item.kind === interrupted.kind &&
        item.id === interrupted.id && item.q === interrupted.q && item.r === interrupted.r);
      if (restoredIndex > 0) moveQueueItem(state, city, restoredIndex, -restoredIndex);
    }
    return false;
  }
  const index = city.production.findIndex((item) => item.kind === 'building' && item.id === buildingId);
  if (index > 0) moveQueueItem(state, city, index, -index);
  return true;
}

function prioritizeScienceSpaceport(state: GameState, civ: Civ, city: City,
  preferredSpaceportCityId?: number): boolean {
  if (civ.aiVictoryGoal !== 'science' || city.id !== preferredSpaceportCityId ||
      state.cities.some((candidate) => candidate.owner === civ.id && candidate.production.some((item) =>
        item.kind === 'project' && PROJECT_BY_ID[item.id]?.space))) return false;
  const queuedSpaceportIndex = city.production.findIndex((item) => item.kind === 'district' &&
    (DISTRICT_BY_ID[item.id as DistrictType]?.replaces ?? item.id) === 'spaceport');
  if (queuedSpaceportIndex >= 0) {
    if (queuedSpaceportIndex > 0) moveQueueItem(state, city, queuedSpaceportIndex, -queuedSpaceportIndex);
    return true;
  }
  const spaceportType = availableDistrictsForCity(state, city)
    .find((type) => (DISTRICT_BY_ID[type]?.replaces ?? type) === 'spaceport');
  const tile = spaceportType && findDistrictTile(state, city, spaceportType);
  if (!spaceportType || !tile || city.production.length === 0) return false;

  // A selected launch city can otherwise stay locked into a long military or
  // building order. Bank that order so the Spaceport starts now, then resume
  // its saved progress after the launch site is complete.
  const interrupted = city.production[0];
  cancelQueueItem(state, city, 0);
  if (!queueItem(state, city, { kind: 'district', id: spaceportType, q: tile.q, r: tile.r, progress: 0 })) {
    if (queueItem(state, city, interrupted)) {
      const restoredIndex = city.production.findIndex((item) => item.kind === interrupted.kind &&
        item.id === interrupted.id && item.q === interrupted.q && item.r === interrupted.r);
      if (restoredIndex > 0) moveQueueItem(state, city, restoredIndex, -restoredIndex);
    }
    return false;
  }
  const spaceportIndex = city.production.findIndex((item) => item.kind === 'district' &&
    item.id === spaceportType && item.q === tile.q && item.r === tile.r);
  if (spaceportIndex > 0) moveQueueItem(state, city, spaceportIndex, -spaceportIndex);
  return true;
}

function queuePreferredDistrict(state: GameState, civ: Civ, city: City, harborAllowed: boolean,
  preferredSpaceportCityId?: number): boolean {
  if (districtCountForCity(state, city) >= maxDistricts(state, city)) return false;
  const avail = availableDistrictsForCity(state, city);
  const holySiteTarget = civ.aiVictoryGoal === 'religion' ? 2 : 1;
  const needsHolySite = !civ.religion && holySiteCommitments(state, civ) < holySiteTarget;
  const babylonDistrictKinds = civ.civ === 'babylon'
    ? new Set(state.tiles.filter((tile) => tile.owner === civ.id && tile.district?.complete)
      .map((tile) => DISTRICT_BY_ID[tile.district!.type]?.replaces ?? tile.district!.type))
    : undefined;
  const scienceCities = state.cities.filter((candidate) => candidate.owner === civ.id);
  const scienceIndustrialZoneCommitments = state.tiles.filter((tile) => tile.owner === civ.id && tile.district?.complete &&
    (DISTRICT_BY_ID[tile.district.type]?.replaces ?? tile.district.type) === 'industrialZone').length +
    scienceCities.reduce((count, candidate) => count + candidate.production.filter((item) => item.kind === 'district' &&
      (DISTRICT_BY_ID[item.id as DistrictType]?.replaces ?? item.id) === 'industrialZone').length, 0);
  const scienceIndustrialZoneTarget = Math.min(3, Math.max(1, Math.ceil(scienceCities.length / 3)));
  // Spaceports are expensive. Finish one launch site before splitting
  // Production, then allow a second site so both can run space projects.
  const completedScienceSpaceports = state.tiles.filter((tile) => tile.owner === civ.id && tile.district?.complete &&
    (DISTRICT_BY_ID[tile.district.type]?.replaces ?? tile.district.type) === 'spaceport').length;
  const scienceSpaceportTarget = completedScienceSpaceports > 0 ? 2 : 1;
  const scienceSpaceportCommitments = state.tiles.filter((tile) => tile.owner === civ.id && tile.district &&
    (DISTRICT_BY_ID[tile.district.type]?.replaces ?? tile.district.type) === 'spaceport').length +
    scienceCities.reduce((count, candidate) => count + candidate.production.filter((item) => item.kind === 'district' &&
      (DISTRICT_BY_ID[item.id as DistrictType]?.replaces ?? item.id) === 'spaceport').length, 0);
  const priority: Record<string, number> = {
    campus: 100, commercialHub: 92, harbor: 86, royalDockyard: 86,
    // Keep queuePreferredDistrict consistent with the one/two-site commitment
    // above. Otherwise every non-religious city prefers another Holy Site at
    // 155 priority, even after the empire already met its faith target.
    holySite: needsHolySite ? 155 : civ.religion ? 72 : 36,
    lavra: needsHolySite ? 155 : civ.religion ? 72 : 36,
    theaterSquare: 62,
    industrialZone: 58, hansa: 58, encampment: 48, thanh: 48, aqueduct: 52, entertainmentComplex: 36, streetCarnival: 36,
    neighborhood: 30, mbanza: 30, spaceport: 200,
  };
  const uniqueDistricts = uniqueDistrictIds(civ);
  const committedUniqueDistricts = new Set<string>([
    ...state.tiles.filter((tile) => tile.owner === civ.id && tile.district?.complete)
      .map((tile) => tile.district!.type),
    ...scienceCities.flatMap((candidate) => candidate.production
      .filter((item) => item.kind === 'district').map((item) => item.id)),
  ]);
  const sorted = avail.slice().sort((a, b) => {
    const babylonPriority = (type: DistrictType) => babylonDistrictKinds &&
      !babylonDistrictKinds.has(DISTRICT_BY_ID[type]?.replaces ?? type)
      ? civ.aiVictoryGoal === 'science' ? 35 : 200
      : 0;
    const goalBonus = (type: DistrictType) => {
      const base = DISTRICT_BY_ID[type]?.replaces ?? type;
      if (civ.aiVictoryGoal === 'science' && base === 'campus') return 200;
      if (civ.aiVictoryGoal === 'science' && base === 'industrialZone' &&
          scienceIndustrialZoneCommitments < scienceIndustrialZoneTarget) return 140;
      if (civ.aiVictoryGoal === 'culture' && base === 'theaterSquare') return 42;
      if (civ.aiVictoryGoal === 'religion' && base === 'holySite' && needsHolySite) return 42;
      if (civ.aiVictoryGoal === 'domination' && base === 'encampment') return 42;
      if (civ.aiVictoryGoal === 'diplomatic' && (base === 'commercialHub' || base === 'harbor')) return 25;
      return 0;
    };
    const districtPriority = (type: DistrictType) => {
      const base = DISTRICT_BY_ID[type]?.replaces ?? type;
      const uniqueCommitment = uniqueDistricts.has(type) && !committedUniqueDistricts.has(type) ? 140 : 0;
      return (priority[type] ?? priority[base] ?? 0) + uniqueCommitment;
    };
    return (babylonPriority(b) + goalBonus(b) + districtPriority(b)) -
      (babylonPriority(a) + goalBonus(a) + districtPriority(a));
  });
  for (const type of sorted) {
    if (type === 'aqueduct' || type === 'neighborhood' || type === 'mbanza' && !uniqueDistricts.has(type)) continue;
    if (civ.aiVictoryGoal === 'science' && !civ.techs.includes('rocketry') && city.id === preferredSpaceportCityId &&
        districtCountForCity(state, city) >= maxDistricts(state, city) - 1 &&
        (DISTRICT_BY_ID[type]?.replaces ?? type) !== 'spaceport') continue;
    if (civ.aiVictoryGoal === 'science' && (DISTRICT_BY_ID[type]?.replaces ?? type) === 'spaceport' &&
        (scienceSpaceportCommitments >= scienceSpaceportTarget || city.id !== preferredSpaceportCityId)) continue;
    if (type === 'harbor' && !harborAllowed) continue;
    const tile = findDistrictTile(state, city, type);
    if (!tile) continue;
    if (queueItem(state, city, { kind: 'district', id: type, q: tile.q, r: tile.r, progress: 0 })) return true;
  }
  return false;
}

function hasReachableSettlementSite(state: GameState, civ: Civ, city: City): boolean {
  const template = state.units.find((unit) => unit.owner === civ.id);
  // A civilization with no remaining units can still produce a Settler; it
  // will become its own pathfinding origin after completion.
  if (!template) return true;
  const settlerProbe: Unit = { ...template, type: 'settler', q: city.q, r: city.r, moves: 2, maxMoves: 2 };
  return !!bestSettleSpot(state, civ, city.q, city.r, state.width + state.height,
    (tile) => !!findPath(state, settlerProbe, tile.q, tile.r, { ignoreUnits: true }));
}

function aiCityProduction(state: GameState, civ: Civ, city: City, highestCityProduction: () => number,
  preferredSpaceportCityId?: number, scienceProjectPlan?: AIScienceProjectPlan,
  cultureTheaterPlan?: AICultureTheaterPlan, dominationForceTarget?: number): void {
  if (prioritizeScienceProject(state, civ, city, scienceProjectPlan)) return;
  if (!scienceProjectPlan && prioritizeScienceSpaceport(state, civ, city, preferredSpaceportCityId)) return;
  if (prioritizeQueuedUniqueMilitaryUnit(state, civ, city)) return;
  {
    const uniquePackage = uniqueMilitaryWarPackage(state, civ);
    if (uniquePackage.trainable) {
      const trainingCity = state.cities.filter((candidate) => candidate.owner === civ.id &&
        !unitBuildBlocker(state, civ, uniquePackage.trainable!, candidate) &&
        !productionQueueBlockerReason(state, candidate, { kind: 'unit', id: uniquePackage.trainable!.id, progress: 0 }))
        .sort((a, b) => cityStats(state, b).yields.production - cityStats(state, a).yields.production || a.id - b.id)[0];
      if (trainingCity?.id === city.id) {
        const alreadyQueued = city.production.some((item) => item.kind === 'unit' && item.id === uniquePackage.trainable!.id);
        if (!alreadyQueued && queueItem(state, city, {
          kind: 'unit', id: uniquePackage.trainable.id, progress: 0,
        })) {
          const uniqueIndex = city.production.findIndex((item) => item.kind === 'unit' && item.id === uniquePackage.trainable!.id);
          if (uniqueIndex > 0) moveQueueItem(state, city, uniqueIndex, -uniqueIndex);
          return;
        }
      }
    }
  }
  const cityTile = getTile(state, city.q, city.r);
  const atWar = Object.values(civ.diplomacy).some((relation) => relation.war);
  const nearbyVisibleEnemies = atWar ? state.units.filter((enemy) => {
      const enemyTile = getTile(state, enemy.q, enemy.r);
      return enemy.owner !== civ.id && !!civ.diplomacy[enemy.owner]?.war && isMilitary(enemy) && !!enemyTile &&
        !!civ.visible[tileKey(enemy.q, enemy.r)] && hexDistance(enemy.q, enemy.r, city.q, city.r) <= 5;
  }) : [];
  const nearbyVisibleEnemyStrength = nearbyVisibleEnemies.reduce((sum, enemy) => sum +
    (UNIT_BY_ID[enemy.type]?.strength ?? 0) +
    (UNIT_BY_ID[enemy.type]?.rangedStrength ?? UNIT_BY_ID[enemy.type]?.bombardStrength ?? 0) * 0.7, 0);
  const visibleWarThreat = !!cityTile && nearbyVisibleEnemies.some((enemy) =>
    hexDistance(enemy.q, enemy.r, city.q, city.r) <= 4);
  const nearbyDefenders = militaryUnits(state, civ).filter((unit) =>
    hexDistance(unit.q, unit.r, city.q, city.r) <= 3).length;
  const localDefenseTarget = Math.min(4, Math.max(2, Math.ceil(nearbyVisibleEnemyStrength / 15)));
  const queuedDefender = city.production.some((item) => item.kind === 'unit' && isMilitaryType(item.id));
  const damagedCityUnderWar = atWar && city.hp <= 160;
  if ((visibleWarThreat || damagedCityUnderWar) && nearbyDefenders < localDefenseTarget && !queuedDefender) {
    const defender = chooseBestMilitaryUnit(state, civ, city);
    if (defender && !unitBuildBlocker(state, civ, defender, city)) {
      const interrupted = city.production[0];
      if (interrupted) cancelQueueItem(state, city, 0);
      if (queueItem(state, city, { kind: 'unit', id: defender.id, progress: 0 })) {
        const defenderIndex = city.production.findIndex((item) => item.kind === 'unit' && item.id === defender.id);
        if (defenderIndex > 0) moveQueueItem(state, city, defenderIndex, -defenderIndex);
        return;
      }
      if (interrupted && queueItem(state, city, interrupted)) {
        const restoredIndex = city.production.findIndex((item) => item.kind === interrupted.kind &&
          item.id === interrupted.id && item.q === interrupted.q && item.r === interrupted.r);
        if (restoredIndex > 0) moveQueueItem(state, city, restoredIndex, -restoredIndex);
      }
    }
  }
  const resourceDistrictPlan = uniqueResourceDistrictPlan(state, civ);
  if (resourceDistrictPlan?.cityId === city.id) {
    const queuedIndex = city.production.findIndex((item) => item.kind === 'district' &&
      item.id === resourceDistrictPlan.district && item.q === resourceDistrictPlan.q && item.r === resourceDistrictPlan.r);
    const queued = queuedIndex >= 0 || queueItem(state, city, {
      kind: 'district', id: resourceDistrictPlan.district, q: resourceDistrictPlan.q,
      r: resourceDistrictPlan.r, progress: 0,
    });
    if (queued) {
      const index = city.production.findIndex((item) => item.kind === 'district' &&
        item.id === resourceDistrictPlan.district && item.q === resourceDistrictPlan.q && item.r === resourceDistrictPlan.r);
      if (index > 0) moveQueueItem(state, city, index, -index);
      return;
    }
  }
  // Do not leave a declared Unique Unit's revealed resource idle behind a
  // long production queue. The ordinary Builder planner can only work a tile
  // after a Builder exists, so put that commitment at the front while keeping
  // the interrupted production order in the queue.
  {
    const missingUniqueResources = missingUniqueUnitResources(state, civ);
    const hasWorkableResource = state.tiles.some((tile) => tile.owner === civ.id && tile.resource &&
      missingUniqueResources.has(tile.resource) && !tile.improvement && !tile.district && !tile.wonder &&
      tile.terrain !== 'mountain' && tile.terrain !== 'ocean');
    const builderCommitments = state.units.filter((ownedUnit) => ownedUnit.owner === civ.id && ownedUnit.type === 'builder' &&
      (ownedUnit.charges ?? 0) > 0).length +
      state.cities.filter((ownedCity) => ownedCity.owner === civ.id)
        .reduce((count, ownedCity) => count + ownedCity.production.filter((item) => item.kind === 'unit' && item.id === 'builder').length, 0);
    if (hasWorkableResource && builderCommitments === 0) {
      const builder = availableUnitsForCiv(state, civ).find((unit) => unit.id === 'builder');
      if (builder && !unitBuildBlocker(state, civ, builder, city)) {
        const alreadyQueuedHere = city.production.some((item) => item.kind === 'unit' && item.id === 'builder');
        if (alreadyQueuedHere || queueItem(state, city, { kind: 'unit', id: builder.id, progress: 0 })) {
          const builderIndex = city.production.findIndex((item) => item.kind === 'unit' && item.id === 'builder');
          if (builderIndex > 0) moveQueueItem(state, city, builderIndex, -builderIndex);
          return;
        }
      }
    }
  }
  // Unlike ordinary production selection, a culture commitment must be able
  // to reprioritize a city that already has a long queue. Keep an active
  // expansion Settler and a Builder at the front, but let one Theater Square
  // city advance its next Great Work/Tourism building instead of leaving the
  // culture plan stranded behind an old queue.
  const cultureOrder = city.production[0];
  const cultureCities = state.cities.filter((candidate) => candidate.owner === civ.id);
  const protectsCultureQueue = cultureOrder?.kind === 'unit' &&
    (cultureOrder.id === 'builder' || cultureOrder.id === 'settler' && cultureCities.length < desiredAICityCount(civ));
  if (!protectsCultureQueue && prioritizeCultureTheaterBuilding(state, civ, city, cultureTheaterPlan)) return;
  if (city.production.length > 0) {
    const current = city.production[0];
    // Cancel wonders or districts that have become invalid.
    if (current.kind === 'wonder' && state.tiles.some((t) => t.wonder === current.id)) {
      city.production.shift();
    } else {
      return;
    }
  }
  const cities = state.cities.filter((c) => c.owner === civ.id);
  const military = militaryUnits(state, civ);
  // Include units already being built. Since each city is evaluated in turn,
  // counting only completed units makes every idle city queue another soldier
  // on the same AI turn and causes severe military overproduction.
  const projectedMilitary = military.length + queuedMilitaryCount(state, civ);
  // Naval units, Scouts, and Support units do not replace a field army for
  // defending cities or taking inland targets. Use the same land-combat
  // definition as the unit-role planner when sizing those commitments.
  const landCampaignMilitary = military.filter((unit) => isLandCampaignUnitDef(UNIT_BY_ID[unit.type]));
  const queuedLandCampaignMilitary = cities.reduce((count, ownedCity) => {
    const current = ownedCity.production[0];
    const def = current?.kind === 'unit' ? UNIT_BY_ID[current.id] : undefined;
    return count + (isLandCampaignUnitDef(def) ? 1 : 0);
  }, 0);
  const projectedLandCampaignMilitary = landCampaignMilitary.length + queuedLandCampaignMilitary;
  const builders = state.units.filter((u) => u.owner === civ.id && u.type === 'builder' && (u.charges ?? 0) > 0).length;
  const builderCommitments = builderCommitmentCount(state, civ);
  const settlers = settlerCommitmentCount(state, civ);
  const improvements = state.tiles.filter((t) => t.owner === civ.id && t.improvement).length;
  const desiredCities = desiredAICityCount(civ);
  const desiredSettlerCommitments = Math.min(4, Math.max(1, Math.ceil((desiredCities - cities.length) / 1.5)));
  let firstSettlerHasReachableSite: boolean | undefined;
  const shouldPrioritizeFirstSettler = (): boolean => firstSettlerHasReachableSite ??=
    cities.length < desiredCities && settlers === 0 && city.production.length === 0 &&
    (city.pop >= 2 || hasGovernorPromotion(state, city.id, 'magnus', 'provision')) &&
    hasReachableSettlementSite(state, civ, city);
  const stats = cityStats(state, city);
  const reservingScienceSpaceportSlot = civ.aiVictoryGoal === 'science' && !civ.techs.includes('rocketry') &&
    city.id === preferredSpaceportCityId && districtCountForCity(state, city) >= maxDistricts(state, city) - 1;
  const barbarianThreat = cities.some((ownedCity) => {
    const center = getTile(state, ownedCity.q, ownedCity.r);
    return !!center && (state.units.some((enemy) => {
      const enemyTile = getTile(state, enemy.q, enemy.r);
      return (enemy.owner === -1 || enemy.owner === -2) && !!enemyTile &&
        !!civ.visible[tileKey(enemy.q, enemy.r)] && isMilitary(enemy) && tileDistance(center, enemyTile) <= 7;
    }) ||
      state.tiles.some((tile) => tile.barbCamp && civ.explored[tileKey(tile.q, tile.r)] &&
        tileDistance(center, tile) <= 7));
  });

  // Expansion is not safe if every field unit has been lost. Keep a small
  // defensive force online before adding more Settlers, with one extra unit
  // when a barbarian threat is known. This prevents the Settler queue from
  // monopolizing every city while nearby camps remain unchallenged.
  const minimumFieldForce = barbarianThreat
    ? Math.min(4, cities.length + 1)
    : Math.min(2, Math.max(1, cities.length));
  if (projectedMilitary < 1) {
    const defender = chooseBestMilitaryUnit(state, civ, city);
    if (defender && queueItem(state, city, { kind: 'unit', id: defender.id, progress: 0 })) return;
  }

  // Establish one early Recon unit so the AI discovers settlement space,
  // resources, city-states and natural wonders instead of using its only
  // Warrior as a repeatedly recalled city guard. Reserve the best idle city
  // and count both deployed and queued Scouts to prevent duplicate orders.
  const scoutCommitments = state.units.filter((unit) => unit.owner === civ.id &&
    UNIT_BY_ID[unit.type]?.class === 'scout').length + cities.reduce((count, ownedCity) =>
    count + ownedCity.production.filter((item) => item.kind === 'unit' &&
      UNIT_BY_ID[item.id]?.class === 'scout').length, 0);
  if (state.turn < 40 && scoutCommitments === 0) {
    const scout = availableUnitsForCiv(state, civ).find((unit) => unit.class === 'scout' &&
      !unitBuildBlocker(state, civ, unit, city));
    const scoutCity = scout && cities.filter((candidate) => candidate.production.length === 0 &&
      !unitBuildBlocker(state, civ, scout, candidate))
      .sort((a, b) => cityStats(state, b).yields.production - cityStats(state, a).yields.production || a.id - b.id)[0];
    if (scout && scoutCity?.id === city.id && queueItem(state, city, {
      kind: 'unit', id: scout.id, progress: 0,
    })) return;
  }

  if (projectedMilitary >= 1) {
    const uniquePackage = uniqueMilitaryWarPackage(state, civ, city);
    if (uniquePackage.trainable && queueItem(state, city, { kind: 'unit', id: uniquePackage.trainable.id, progress: 0 })) return;
  }

  // Build each declared Unique District at least once as soon as it is
  // available. Repeatedly restoring the full field-force target during a war
  // otherwise starves District uniques forever, even after the civ has a
  // minimum defending unit. Existing or queued copies satisfy the commitment.
  if (projectedMilitary >= 1 && districtCountForCity(state, city) < maxDistricts(state, city)) {
    const committed = new Set<string>([
      ...state.tiles.filter((tile) => tile.owner === civ.id && tile.district?.complete).map((tile) => tile.district!.type),
      ...cities.flatMap((ownedCity) => ownedCity.production.filter((item) => item.kind === 'district').map((item) => item.id)),
    ]);
    const missingUniqueDistrict = [...uniqueDistrictIds(civ)].find((id) => !committed.has(id));
    if (missingUniqueDistrict && availableDistrictsForCity(state, city).includes(missingUniqueDistrict)) {
      const tile = findDistrictTile(state, city, missingUniqueDistrict);
      if (tile && queueItem(state, city, { kind: 'district', id: missingUniqueDistrict, q: tile.q, r: tile.r, progress: 0 })) return;
    }
  }

  // Commit to each civilization/leader Unique Building through its declared
  // district metadata. This covers Campus, Commercial Hub, Encampment, City
  // Center and other replacements with one planner rather than an
  // Encampment-only path.
  const missingUniqueBuilding = uniqueBuildingIds(civ).map((id) => BUILDING_BY_ID[id])
    .find((building) => building && !uniqueBuildingCommitted(state, civ, building.id));
  if (missingUniqueBuilding?.district) {
    const districtType = missingUniqueBuilding.district;
    const districtBase = DISTRICT_BY_ID[districtType]?.replaces ?? districtType;
    const hasRequiredDistrict = districtBase === 'cityCenter' || uniqueDistrictCommitted(state, civ, districtBase);
    if (!hasRequiredDistrict &&
        districtCountForCity(state, city) < maxDistricts(state, city)) {
      const requiredDistrict = availableDistrictsForCity(state, city).find((type) =>
        (DISTRICT_BY_ID[type]?.replaces ?? type) === districtBase);
      const tile = requiredDistrict && findDistrictTile(state, city, requiredDistrict);
      if (requiredDistrict && tile && queueItem(state, city, {
        kind: 'district', id: requiredDistrict, q: tile.q, r: tile.r, progress: 0,
      })) return;
    } else if (hasRequiredDistrict) {
      const uniqueBuilding = availableBuildingsForCity(state, city).find((building) => building.id === missingUniqueBuilding.id);
      if (uniqueBuilding && queueItem(state, city, { kind: 'building', id: uniqueBuilding.id, progress: 0 })) return;
    }
  }

  // In the base ruleset, one improved Strategic Resource copy is sufficient
  // for a resource-gated UU only when its required district is complete in the
  // training city. Build that district from the unit's own metadata rather
  // than leaving the unit permanently blocked after the Builder improves the
  // sole local copy.
  if (!gameHasExpansion(state, 'gatheringStorm')) {
    const resourceGatedUnique = uniqueMilitaryUnits(civ).find((unit) => unit.resource &&
      (unit.tech && civ.techs.includes(unit.tech) || unit.civic && civ.civics.includes(unit.civic)) &&
      !(unit.obsoleteTech && civ.techs.includes(unit.obsoleteTech)) &&
      !(unit.obsoleteCivic && civ.civics.includes(unit.obsoleteCivic)) &&
      strategicResourceAccessCount(state, civ, unit.resource) === 1 &&
      !state.units.some((ownedUnit) => ownedUnit.owner === civ.id && ownedUnit.type === unit.id) &&
      !cities.some((ownedCity) => ownedCity.production.some((item) => item.kind === 'unit' && item.id === unit.id)));
    if (resourceGatedUnique) {
      const requiredDistrict = resourceGatedUnique.district ??
        (resourceGatedUnique.domain === 'sea' ? 'harbor' : 'encampment');
      const requiredDistrictBase = DISTRICT_BY_ID[requiredDistrict]?.replaces ?? requiredDistrict;
      // This is an empire commitment: once a suitable district is complete
      // or queued in any city, later city evaluations must not queue one copy
      // per city for the same resource-gated Unique Unit.
      if (!uniqueDistrictCommitted(state, civ, requiredDistrictBase) &&
          !hasDistrict(state, city, requiredDistrict) && districtCountForCity(state, city) < maxDistricts(state, city)) {
        const district = availableDistrictsForCity(state, city).find((type) =>
          (DISTRICT_BY_ID[type]?.replaces ?? type) === requiredDistrictBase);
        const tile = district && findDistrictTile(state, city, district);
        if (district && tile && queueItem(state, city, {
          kind: 'district', id: district, q: tile.q, r: tile.r, progress: 0,
        })) return;
      }
    }
  }

  // Improved Strategic Resources can unlock Unique Units and create trade
  // surplus for partners. Keep Builder coverage for revealed owned copies even
  // when the ordinary improvement-per-city quota has already been met.
  const hasUnworkedStrategicResource = state.tiles.some((tile) => {
    if (tile.owner !== civ.id || !tile.resource || tile.improvement || tile.improvementPillaged ||
        tile.district || tile.wonder || tile.terrain === 'mountain' || tile.terrain === 'ocean') return false;
    const resource = RESOURCE_BY_ID[tile.resource];
    const revealTech = resource && resourceRevealTech(state, resource);
    return resource?.kind === 'strategic' && (!revealTech || civ.techs.includes(revealTech));
  });
  if (hasUnworkedStrategicResource && builderCommitments === 0) {
    const builder = availableUnitsForCiv(state, civ).find((unit) => unit.id === 'builder');
    if (builder && !unitBuildBlocker(state, civ, builder, city) &&
        queueItem(state, city, { kind: 'unit', id: builder.id, progress: 0 })) return;
  }

  // Secure an early yield district before another round of Settler, Trader,
  // or routine unit orders. Previously those higher-priority queues could
  // occupy every city through the Classical Era, leaving even Science-goal
  // empires with no Campus and only a few completed technologies. The target
  // scales from the empire's current size and resolves to the actual unique
  // replacement declared in the shared district catalog.
  const strategicDistrictBase: Partial<Record<SelectableVictoryType, DistrictType>> = {
    science: 'campus', culture: 'theaterSquare', religion: 'holySite',
    domination: 'encampment', diplomatic: 'commercialHub',
  };
  const strategicDistrict = strategicDistrictBase[civ.aiVictoryGoal ?? 'score'];
  const strategicDistrictTarget = civ.aiVictoryGoal === 'religion'
    ? Math.min(2, cities.length)
    : strategicDistrict === 'encampment' ? 1 : Math.max(1, Math.ceil(cities.length / 2));
  const strategicDistrictCount = strategicDistrict ?
    state.tiles.filter((tile) => tile.owner === civ.id && tile.district?.complete && !tile.district.pillaged &&
      (DISTRICT_BY_ID[tile.district.type]?.replaces ?? tile.district.type) === strategicDistrict).length +
    cities.reduce((count, ownedCity) => count + ownedCity.production.filter((item) => item.kind === 'district' &&
      (DISTRICT_BY_ID[item.id as DistrictType]?.replaces ?? item.id) === strategicDistrict).length, 0)
    : strategicDistrictTarget;
  if (strategicDistrict && strategicDistrictCount < strategicDistrictTarget &&
      !reservingScienceSpaceportSlot && districtCountForCity(state, city) < maxDistricts(state, city) &&
      !hasDistrict(state, city, strategicDistrict) && !shouldPrioritizeFirstSettler()) {
    const district = availableDistrictsForCity(state, city).find((type) =>
      (DISTRICT_BY_ID[type]?.replaces ?? type) === strategicDistrict);
    const tile = district && findDistrictTile(state, city, district);
    if (district && tile && queueItem(state, city, { kind: 'district', id: district, q: tile.q, r: tile.r, progress: 0 })) return;
  }

  if (projectedLandCampaignMilitary < minimumFieldForce) {
    const defender = chooseBestMilitaryUnit(state, civ, city);
    if (defender && queueItem(state, city, { kind: 'unit', id: defender.id, progress: 0 })) return;
  }

  // Maintain one Trader for every available Route slot so trade, foreign
  // Trading Posts, and resource access can become deliberate AI tools instead
  // of benefits that only appear when a Trader happens to spawn.
  const traderCommitments = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'trader').length +
    cities.reduce((count, ownedCity) => count + ownedCity.production.filter((item) => item.kind === 'unit' && item.id === 'trader').length, 0);
  const routeCapacity = tradeRouteCapacity(state, civ);
  // Route reachability is pathfinding; probe one idle origin per turn and
  // rotate the probe so inaccessible capital paths do not block other cities.
  const idleTradeOrigins = cities.filter((ownedCity) => ownedCity.production.length === 0);
  const tradeOrigin = idleTradeOrigins[(state.turn + civ.id) % Math.max(1, idleTradeOrigins.length)];
  if (city.id === tradeOrigin?.id && projectedLandCampaignMilitary >= minimumFieldForce && traderCommitments < routeCapacity && civ.tradeRoutes.length < routeCapacity &&
      tradeRouteOptions(state, civ, city).length > 0) {
    const trader = availableUnitsForCiv(state, civ).find((unit) => unit.id === 'trader');
    if (trader && !unitBuildBlocker(state, civ, trader, city) &&
        queueItem(state, city, { kind: 'unit', id: trader.id, progress: 0 })) return;
  }

  // A land-only Domination force cannot close or fight through the sea gaps
  // around a coastal original capital. Build a small naval component during
  // that campaign instead of allowing the generic land-unit score to consume
  // every military commitment.
  if (atWar && civ.aiVictoryGoal === 'domination') {
    const target = state.cities.filter((candidate) => candidate.originalCapital && candidate.owner !== civ.id &&
      !getCiv(state, candidate.originalOwner)?.isCityState &&
      civ.diplomacy[candidate.owner]?.war)
      .sort((a, b) => hexDistance(city.q, city.r, a.q, a.r) - hexDistance(city.q, city.r, b.q, b.r))[0];
    const center = target && getTile(state, target.q, target.r);
    const seaGaps = center ? tileNeighbors(state, center).filter(isWater).length : 0;
    const navalCommitments = state.units.filter((unit) => unit.owner === civ.id && UNIT_BY_ID[unit.type]?.domain === 'sea').length +
      cities.reduce((count, ownedCity) => {
        const order = ownedCity.production[0];
        return count + Number(order?.kind === 'unit' && UNIT_BY_ID[order.id]?.domain === 'sea');
      }, 0);
    const navalTarget = Math.min(2, seaGaps);
    if (navalTarget > navalCommitments) {
      const naval = availableUnitsForCiv(state, civ)
        .filter((unit) => ['navalMelee', 'navalRaider', 'navalRanged'].includes(unit.class) &&
          !unit.faithCost && !unitBuildBlocker(state, civ, unit, city))
        .sort((a, b) => Number(b.class === 'navalMelee') - Number(a.class === 'navalMelee') ||
          ((b.strength ?? 0) + (b.rangedStrength ?? 0) * 0.7) - ((a.strength ?? 0) + (a.rangedStrength ?? 0) * 0.7) ||
          a.id.localeCompare(b.id))[0];
      if (naval && queueItem(state, city, { kind: 'unit', id: naval.id, progress: 0 })) return;
    }
  }

  // Settlers early; Provision allows them without reducing the city below its current population.
  // Keep enough Settlers in the pipeline to expand toward the empire target.
  // At the old one-per-two-missing-cities ratio, a capital could queue only
  // three commitments and then wait too long for each new city to grow to pop 2.
  const hasReachableSite = cities.length < desiredCities && settlers < desiredSettlerCommitments &&
    (shouldPrioritizeFirstSettler() || hasReachableSettlementSite(state, civ, city));
  const coastalAccess = !civ.techs.includes('shipbuilding') && settlers === 0 &&
    cities.some((ownedCity) => {
      const center = getTile(state, ownedCity.q, ownedCity.r);
      return !!center && state.tiles.some((tile) => isWater(tile) && tileDistance(center, tile) <= 3);
    });
  const hasOtherLegalSite = !hasReachableSite &&
    !!bestSettleSpot(state, civ, city.q, city.r, state.width + state.height);
  // A civilization on an isolated shore can have hundreds of legal sites on
  // another landmass but no land path before Shipbuilding. Allow one Settler
  // to expose that bottleneck so the navigation research fallback can unlock
  // embarkation; never fill the queue with additional unreachable Settlers.
  const seafaringBootstrap = cities.length < desiredCities && settlers === 0 &&
    coastalAccess && hasOtherLegalSite;
  if (cities.length < desiredCities && (city.pop >= 2 || hasGovernorPromotion(state, city.id, 'magnus', 'provision')) &&
      settlers < desiredSettlerCommitments && city.production.length === 0 &&
      (hasReachableSite || seafaringBootstrap)) {
    if (queueItem(state, city, { kind: 'unit', id: 'settler', progress: 0 })) {
      if (seafaringBootstrap) civ.flags.aiSeafaringBootstrapPending = state.turn;
      return;
    }
  }

  // Once Rocketry is researched, reserve the best available production city
  // for the launch site before routine Campus, building, or military choices.
  // The generic district picker runs much later and could let every idle city
  // fill its remaining capacity first, leaving no legal Spaceport city.
  if (civ.aiVictoryGoal === 'science' && city.id === preferredSpaceportCityId &&
      districtCountForCity(state, city) < maxDistricts(state, city)) {
    const spaceport = availableDistrictsForCity(state, city).find((type) =>
      (DISTRICT_BY_ID[type]?.replaces ?? type) === 'spaceport');
    const tile = spaceport && findDistrictTile(state, city, spaceport);
    if (spaceport && tile && queueItem(state, city, {
      kind: 'district', id: spaceport, q: tile.q, r: tile.r, progress: 0,
    })) return;
  }
  // Monuments are available as soon as a city is founded. New population-1
  // cities without one produce very little Culture and stall Civic progress,
  // so build one after Settler commitments and the Science Campus priority.
  if (civ.civics.length < 9 && city.pop >= 1 && !city.buildings.includes('monument') &&
      availableBuildingsForCity(state, city).some((building) => building.id === 'monument')) {
    if (queueItem(state, city, { kind: 'building', id: 'monument', progress: 0 })) return;
  }
  // Faith is the gateway to a religion: finish the Holy Site, then a Shrine.
  const holySiteTarget = civ.aiVictoryGoal === 'religion' ? 2 : 1;
  if (!civ.religion && !state.religions.some((r) => r.founder === civ.id)) {
    if (hasDistrict(state, city, 'holySite')) {
      if (!city.buildings.includes('shrine') && availableBuildingsForCity(state, city).some((b) => b.id === 'shrine')) {
        if (queueItem(state, city, { kind: 'building', id: 'shrine', progress: 0 })) return;
      }
    } else if (holySiteCommitments(state, civ) < holySiteTarget &&
        availableDistrictsForCity(state, city).includes('holySite')) {
      const tile = findDistrictTile(state, city, 'holySite');
      if (tile && queueItem(state, city, { kind: 'district', id: 'holySite', q: tile.q, r: tile.r, progress: 0 })) return;
    }
  }
  // Builders keep the empire's tiles productive, but do not overbuild them.
  const builderTarget = civ.religion ? 2 : 1;
  const uniqueImprovementTargets = new Set(uniqueImprovementIds(civ));
  const builderDef = availableUnitsForCiv(state, civ).find((unit) => unit.id === 'builder');
  const hasBuildableUniqueImprovement = !!builderDef && uniqueImprovementTargets.size > 0 && state.tiles.some((tile) => {
    if (tile.owner !== civ.id || tile.improvement || tile.district || tile.wonder || tile.naturalWonder ||
        tile.terrain === 'mountain' || tile.terrain === 'ocean') return false;
    const builderProbe: Unit = {
      id: -1, type: builderDef.id, owner: civ.id, q: tile.q, r: tile.r, hp: 100,
      moves: builderDef.movement, maxMoves: builderDef.movement, fortified: 0, fortifyTurns: 0,
      hasAttacked: false, xp: 0, level: 0, promotions: [], charges: 3,
    };
    return validImprovementsForTile(state, builderProbe, tile).some((improvement) => uniqueImprovementTargets.has(improvement.id));
  });
  // A legal Unique Improvement site is actionable only if the empire keeps a
  // Builder available to work it. Prioritize that worker from the same metadata
  // used by the improvement planner, including leader and additional uniques.
  if (hasBuildableUniqueImprovement && builderCommitments === 0 && builderDef &&
      !unitBuildBlocker(state, civ, builderDef, city) &&
      queueItem(state, city, { kind: 'unit', id: builderDef.id, progress: 0 })) return;
  if ((builders === 0 || improvements < cities.length) && builderCommitments < builderTarget) {
    if (queueItem(state, city, { kind: 'unit', id: 'builder', progress: 0 })) return;
  }
  if (civ.civics.includes('naturalHistory') && cityBuildings(state, city).includes('archaeologicalMuseum')) {
    const museumCapacity = archaeologicalMuseumCapacity(state, city);
    const artifacts = (state.greatWorks ?? []).filter((work) => work.ownerId === civ.id && work.cityId === city.id && work.type === 'artifact').length;
    const archaeologists = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'archaeologist' &&
      unit.archaeologistMuseumCityId === city.id).length;
    const maxArchaeologists = civ.civ === 'england' && !gameHasExpansion(state, 'gatheringStorm') ? 2 : 1;
    if (artifacts < museumCapacity && archaeologists < maxArchaeologists &&
        availableUnitsForCiv(state, civ).some((unit) => unit.id === 'archaeologist' && !unitBuildBlocker(state, civ, unit, city))) {
      if (queueItem(state, city, { kind: 'unit', id: 'archaeologist', progress: 0 })) return;
    }
  }
  const hasMilitaryEngineer = state.units.some((unit) => unit.owner === civ.id && unit.type === 'militaryEngineer');
  const hasRoadNetwork = state.tiles.some((tile) => tile.owner === civ.id && tile.road && !tile.roadPillaged);
  const militaryEngineer = !hasMilitaryEngineer && hasRoadNetwork &&
    availableUnitsForCiv(state, civ).find((unit) => unit.id === 'militaryEngineer');
  if (militaryEngineer && !unitBuildBlocker(state, civ, militaryEngineer, city)) {
    if (queueItem(state, city, { kind: 'unit', id: 'militaryEngineer', progress: 0 })) return;
  }
  // Keep every city housed and on the aqueduct/neighborhood track.
  const centerTile = getTile(state, city.q, city.r);
  const coastalCity = centerTile?.terrain === 'coast' || (centerTile ? tileNeighbors(state, centerTile).some((n) => n.terrain === 'coast') : false);
  const harborAllowed = coastalCity || (centerTile ? tileNeighbors(state, centerTile).some((n) => n.terrain === 'coast') : false);
  const needsHousing = stats.housing <= city.pop + 1;
  if (needsHousing && !reservingScienceSpaceportSlot) {
    const aqueductTile = !hasDistrict(state, city, 'aqueduct') ? findDistrictTile(state, city, 'aqueduct') : null;
    if (aqueductTile && queueItem(state, city, { kind: 'district', id: 'aqueduct', q: aqueductTile.q, r: aqueductTile.r, progress: 0 })) return;
    if (!hasDistrict(state, city, 'neighborhood')) {
      const neighborhoodReplacement = [...uniqueDistrictIds(civ)].find((id) =>
        (DISTRICT_BY_ID[id]?.replaces ?? id) === 'neighborhood' &&
        (DISTRICT_BY_ID[id]?.housing ?? 0) >= (DISTRICT_BY_ID.neighborhood?.housing ?? 0) &&
        availableDistrictsForCity(state, city).includes(id));
      const districtType = neighborhoodReplacement ?? 'neighborhood';
      const nhTile = findDistrictTile(state, city, districtType);
      if (nhTile && queueItem(state, city, { kind: 'district', id: districtType, q: nhTile.q, r: nhTile.r, progress: 0 })) return;
    }
  }
  const scoredCompetition = state.activeNobelCompetition;
  const worldGamesParticipant = scoredCompetition?.type === 'worldGames' &&
    (!scoredCompetition.participants || scoredCompetition.participants.includes(civ.id));
  if (worldGamesParticipant && cities.filter((candidate) => candidate.owner === civ.id)
      .sort((a, b) => cityStats(state, b).yields.production - cityStats(state, a).yields.production)[0]?.id === city.id) {
    if (queueItem(state, city, { kind: 'project', id: 'trainAthletes', progress: 0 })) return;
  }
  const spaceStationParticipant = scoredCompetition?.type === 'internationalSpaceStation' &&
    (!scoredCompetition.participants || scoredCompetition.participants.includes(civ.id));
  if (spaceStationParticipant && hasDistrict(state, city, 'spaceport') &&
      cities.filter((candidate) => candidate.owner === civ.id && hasDistrict(state, candidate, 'spaceport'))
        .sort((a, b) => cityStats(state, b).yields.production - cityStats(state, a).yields.production)[0]?.id === city.id) {
    if (queueItem(state, city, { kind: 'project', id: 'trainAstronauts', progress: 0 })) return;
  }
  const climateParticipant = scoredCompetition?.type === 'climateAccords' &&
    (!scoredCompetition.participants || scoredCompetition.participants.includes(civ.id));
  const climateProject = climateParticipant && availableProjectsForCity(state, city).find((id) =>
    ['decommissionCoalPowerPlant', 'decommissionOilPowerPlant', 'decommissionNuclearPowerPlant'].includes(id));
  if (climateProject && cities.filter((candidate) => candidate.owner === civ.id &&
      availableProjectsForCity(state, candidate).some((id) =>
        ['decommissionCoalPowerPlant', 'decommissionOilPowerPlant', 'decommissionNuclearPowerPlant'].includes(id)))
      .sort((a, b) => cityStats(state, b).yields.production - cityStats(state, a).yields.production)[0]?.id === city.id) {
    if (queueItem(state, city, { kind: 'project', id: climateProject, progress: 0 })) return;
  }
  // A science victory is won by completing the Spaceport projects, so once a
  // city has a Spaceport and a launch project is unlocked, keep that project
  // ahead of routine units, buildings, and speculative Wonders.
  if (civ.aiVictoryGoal === 'science' && scienceProjectPlan?.cityId === city.id) {
    const spaceProject = availableProjectsForCity(state, city).find((id) => PROJECT_BY_ID[id]?.space);
    if (spaceProject && queueItem(state, city, { kind: 'project', id: spaceProject, progress: 0 })) return;
  }
  // Amanitore's City Planner agenda always seeks to fill each city's
  // population-based District capacity; give that plan priority over routine
  // peacetime military production when a legal, placeable District exists.
  if (civ.civ === 'nubia' && queuePreferredDistrict(state, civ, city, harborAllowed, preferredSpaceportCityId)) return;
  // Keep a minimum field force even in peace, then add reserves when fighting.
  // The previous one-unit-per-city target left the AI unable to explore or
  // defend once its starting army was lost.
  const domination = civ.aiVictoryGoal === 'domination';
  // Keep science-goal empires safe without letting a nearby camp turn every
  // city into a unit factory. The separate minimumFieldForce above still
  // guarantees a small defensive army; active wars retain the full wartime
  // target regardless of victory goal.
  const sciencePeacetimeForce = civ.aiVictoryGoal === 'science'
    ? cities.length * (barbarianThreat ? 0.45 : 0.35) + (barbarianThreat ? 1 : 0)
    : undefined;
  const militaryTarget = atWar ? cities.length * 2.5 + 3
    : domination ? Math.max(cities.length * 1.0 + 1, dominationForceTarget ?? 0)
      : sciencePeacetimeForce ?? cities.length * (barbarianThreat ? 1.25 : 0.8) + (barbarianThreat ? 1 : 0);
  const cityCanSupportMilitary = atWar || domination || barbarianThreat ||
    stats.yields.production >= highestCityProduction() * 0.8;
  if (projectedLandCampaignMilitary < militaryTarget && cityCanSupportMilitary) {
    const warriorMonk = availableUnitsForCiv(state, civ).find((unit) => unit.id === 'warriorMonk');
    if (warriorMonk && !unitBuildBlocker(state, civ, warriorMonk, city)) {
      const monkCost = purchaseCostFaith(state, city, { kind: 'unit', id: warriorMonk.id, progress: 0 });
      if (civ.faith >= monkCost && buyWithFaith(state, city, warriorMonk.id).ok) return;
    }
    const best = chooseBestMilitaryUnit(state, civ, city);
    if (best) {
      if (queueItem(state, city, { kind: 'unit', id: best.id, progress: 0 })) return;
    }
  }
  // Districts are the backbone of a strong economy. Amanitore already got an
  // earlier chance to prioritize these for City Planner.
  if (civ.civ !== 'nubia' && queuePreferredDistrict(state, civ, city, harborAllowed, preferredSpaceportCityId)) return;
  // Buildings: compare yield value with the time this city must invest.
  const buildings = availableBuildingsForCity(state, city);
  if (buildings.length > 0) {
    const arabianReligion = civ.civ === 'arabia' && !civ.leaderVariantId && civ.religion !== null
      ? state.religions.find((religion) => religion.id === civ.religion)
      : undefined;
    const scoredBuildings = buildings.map((building) => {
      const specialBonus = (building: (typeof buildings)[number]) => arabianReligion && building.worshipBelief &&
        arabianReligion.beliefs.includes(building.worshipBelief) ? 12 : 0;
      return { building, score: aiBuildingScore(state, civ, city, stats, building) + specialBonus(building) };
    }).sort((a, b) => b.score - a.score || a.building.id.localeCompare(b.building.id));
    const pick = scoredBuildings[0]?.building;
    if (pick) {
      if (queueItem(state, city, { kind: 'building', id: pick.id, progress: 0 })) return;
    }
  }
  // Occasional wonder.
  if (city.pop >= 4 && stats.yields.production >= 8) {
    const rng = new RNG(state.rngState);
    const roll = rng.next();
    state.rngState = rng.state;
    if (roll < 0.18) {
      const avail = WONDERS.filter((w) => wonderAvailable(state, civ, w));
      avail.sort((a, b) => a.cost - b.cost);
      for (const w of avail.slice(0, 4)) {
        const tile = findWonderTile(state, city, w);
        if (tile) {
          if (queueItem(state, city, { kind: 'wonder', id: w.id, q: tile.q, r: tile.r, progress: 0 })) return;
        }
      }
    }
  }
  // Projects as a fallback (space projects are high priority).
  const projects = availableProjectsForCity(state, city);
  const space = projects.find((id) => PROJECT_BY_ID[id]?.space);
  if (space) {
    if (queueItem(state, city, { kind: 'project', id: space, progress: 0 })) return;
  }
  if (projects.length > 0 && stats.yields.production > 10) {
    if (queueItem(state, city, { kind: 'project', id: projects[0], progress: 0 })) return;
  }
  // Last resort: a warrior.
  if (queueItem(state, city, { kind: 'unit', id: 'warrior', progress: 0 })) return;
}

function aiSettler(state: GameState, civ: Civ, unit: Unit, traceDecision?: AIUnitDecisionTrace): void {
  const cities = state.cities.filter((c) => c.owner === civ.id);
  const desired = desiredAICityCount(civ);
  const here = getTile(state, unit.q, unit.r);
  if (!here) return;
  const claimedByAnotherSettler = (q: number, r: number) => state.units.some((other) =>
    other.id !== unit.id && other.owner === civ.id && other.type === 'settler' &&
    other.aiSettleTarget?.q === q && other.aiSettleTarget?.r === r);
  if (canFoundCity(state, unit.owner, unit.q, unit.r).ok) {
    if (foundCityWithUnit(state, unit).ok) return;
  }
  // The city target is an AI planning preference, not a Settler unit action.
  // Never consume an extra Settler to grant population (Civ VI has no such rule).
  if (cities.length >= desired) {
    // Keep an unused Settler's panel and map marker free of an obsolete
    // founding order while the empire is already at its current city target.
    delete unit.aiSettleTarget;
    return;
  }
  // If a visible Barbarian can reach this tile in one move, do not continue a
  // founding route that steps even closer and leaves the Settler exposed on
  // the Barbarian phase. Take a legal one-turn escape that increases distance
  // from every nearby threat, preferring to exit the two-hex danger area. If
  // terrain offers no retreat, preserve the unit instead of advancing.
  const nearbyVisibleBarbarians = state.units.filter((enemy) => enemy.owner === -1 && isMilitary(enemy) &&
    !!civ.visible[tileKey(enemy.q, enemy.r)] && hexDistance(unit.q, unit.r, enemy.q, enemy.r) <= 2);
  if (nearbyVisibleBarbarians.length > 0) {
    const currentThreatDistance = Math.min(...nearbyVisibleBarbarians.map((enemy) => hexDistance(unit.q, unit.r, enemy.q, enemy.r)));
    const safeEscapes = tileNeighbors(state, here).filter((tile) => canEnterTile(state, unit, tile))
      .map((tile) => ({ tile, path: findPath(state, unit, tile.q, tile.r),
        threatDistance: Math.min(...nearbyVisibleBarbarians.map((enemy) => hexDistance(tile.q, tile.r, enemy.q, enemy.r))) }))
      .filter((candidate) => candidate.path && candidate.path.cost <= unit.moves + 1e-6 &&
        candidate.threatDistance > currentThreatDistance)
      .sort((a, b) => b.threatDistance - a.threatDistance ||
        tileDistance(a.tile, getTile(state, unit.aiSettleTarget?.q ?? unit.q, unit.aiSettleTarget?.r ?? unit.r) ?? here) -
        tileDistance(b.tile, getTile(state, unit.aiSettleTarget?.q ?? unit.q, unit.aiSettleTarget?.r ?? unit.r) ?? here));
    if (safeEscapes[0]?.path && moveAlongPath(state, unit, safeEscapes[0].path.tiles)) {
      traceDecision?.('evade-visible-barbarian', { q: safeEscapes[0].tile.q, r: safeEscapes[0].tile.r });
      return;
    }
    unit.moves = 0;
    unit.movedThisTurn = true;
    traceDecision?.('hold-from-visible-barbarian', { q: unit.q, r: unit.r });
    return;
  }
  if (unit.aiSettleRetryTurn !== undefined && state.turn < unit.aiSettleRetryTurn) {
    unit.moves = 0;
    unit.movedThisTurn = true;
    return;
  }
  delete unit.aiSettleRetryTurn;
  // Keep a valid founding destination across turns. Re-ranking every tile and
  // rerunning pathfinding each turn was expensive and could make a Settler
  // oscillate between equally attractive sites as the map changed. Each site
  // is reserved by one Settler so multiple units do not race toward the same
  // city location.
  const savedTarget = unit.aiSettleTarget;
  let targetBlockedByUnits = false;
  if (savedTarget && !claimedByAnotherSettler(savedTarget.q, savedTarget.r)) {
    if (canFoundCity(state, civ.id, savedTarget.q, savedTarget.r).ok &&
        findPath(state, unit, savedTarget.q, savedTarget.r, { ignoreUnits: true })) {
      // A friendly unit temporarily occupying a chokepoint should delay this
      // Settler briefly, but not leave it repeating a route it cannot execute.
      if (moveToward(state, unit, savedTarget.q, savedTarget.r) || unit.moves <= 0) return;
      targetBlockedByUnits = true;
      delete unit.aiSettleTarget;
    } else {
      delete unit.aiSettleTarget;
    }
  } else if (savedTarget) {
    delete unit.aiSettleTarget;
  }
  // Rank only sites the Settler can actually reach. Without this path check a
  // highly scoring tile behind closed borders or blockers could be selected
  // every turn, leaving the Settler circling or idle indefinitely.
  // Ignore temporary unit occupancy while selecting a long-term founding site;
  // movement itself still respects units and retries around the same target.
  const canReachSite = (tile: Tile) => !claimedByAnotherSettler(tile.q, tile.r) &&
    !!findPath(state, unit, tile.q, tile.r, { ignoreUnits: !targetBlockedByUnits });
  const nearbySpot = bestSettleSpot(state, civ, unit.q, unit.r, 14, canReachSite);
  // Dense borders can leave no legal site in the local radius even though
  // unsettled land remains elsewhere. Search the full map before sending the
  // Settler back toward an old city.
  const mapRadius = Math.max(14, state.width + state.height);
  const spot = nearbySpot ?? bestSettleSpot(state, civ, unit.q, unit.r, mapRadius, canReachSite);
  if (!spot) {
    const needsOceanAccess = cities.length < desired && civ.techs.includes('shipbuilding') &&
      !civ.techs.includes('cartography') && tileNeighbors(state, here).some(isWater);
    if (needsOceanAccess) {
      // Do not send the whole empire down the long Cartography route just
      // because a Settler is stuck. First prove that ocean access exposes a
      // legal, reachable founding site that is unavailable with current tech.
      const currentTechs = civ.techs;
      civ.techs = [...currentTechs, 'cartography'];
      let oceanSite: Tile | null = null;
      try {
        oceanSite = bestSettleSpot(state, civ, unit.q, unit.r, mapRadius, (candidate) =>
          !claimedByAnotherSettler(candidate.q, candidate.r) &&
          !!findPath(state, unit, candidate.q, candidate.r, { ignoreUnits: true }));
      } finally {
        civ.techs = currentTechs;
      }
      if (oceanSite) {
        civ.flags.aiCartographyForSettlement = unit.id + 1;
        traceDecision?.('settler-await-cartography', { q: oceanSite.q, r: oceanSite.r });
      }
    }
    // No currently reachable legal site exists. Avoid rescanning every tile
    // every turn while borders/settlements remain unchanged.
    // Recheck sooner after a live unit blockage; stable unreachable terrain
    // keeps the longer backoff to avoid scanning the full map every turn.
    unit.aiSettleRetryTurn = state.turn + (targetBlockedByUnits ? 2 : 20);
    unit.moves = 0;
    unit.movedThisTurn = true;
    return;
  }
  if (spot.q === unit.q && spot.r === unit.r) {
    if (foundCityWithUnit(state, unit).ok) return;
  }
  if (civ.flags.aiCartographyForSettlement === unit.id + 1) delete civ.flags.aiCartographyForSettlement;
  unit.aiSettleTarget = { q: spot.q, r: spot.r };
  delete unit.aiSettleRetryTurn;
  moveToward(state, unit, spot.q, spot.r);
}

function aiBuilder(state: GameState, civ: Civ, unit: Unit, traceDecision?: AIUnitDecisionTrace): void {
  const tile = getTile(state, unit.q, unit.r);
  if (!tile) return;
  const missingUniqueResources = missingUniqueUnitResources(state, civ);
  traceDecision?.(missingUniqueResources.size
    ? `builder-needs-unique-resource:${[...missingUniqueResources].sort().join(',')}`
    : 'builder-no-unique-resource-need');
  const uniqueImprovements = new Set(uniqueImprovementIds(civ));
  const valid = validImprovementsForTile(state, unit, tile);
  // Ramses's Ma'at agenda explicitly directs the AI to clear removable
  // features before it decides which improvement to place on that tile.
  if (civ.civ === 'egypt' && civ.leaderVariantId === 'ramsesII' && canHarvestFeature(state, unit)) {
    if (harvestFeature(state, unit).ok) return;
  }
  if (valid.length > 0) {
    // Prefer an improvement matching the tile's resource.
    const match = valid.find((imp) => imp.resource === tile.resource) ??
      valid.find((imp) => uniqueImprovements.has(imp.id)) ??
      valid.find((imp) => imp.id === 'farm') ?? valid[0];
    traceDecision?.('builder-improve-current-tile', { q: tile.q, r: tile.r });
    if (buildImprovement(state, unit, match.id).ok) return;
  }
  // Find the nearest owned tile that still needs an improvement.
  let best: Tile | undefined;
  let bestPath: Tile[] | undefined;
  const targets: { tile: Tile; score: number }[] = [];
  for (const t of state.tiles) {
    if (t.owner !== civ.id) continue;
    if (t.improvement || t.district || t.wonder || t.naturalWonder) continue;
    if (t.terrain === 'mountain' || t.terrain === 'ocean') continue;
    const d = tileDistance(tile, t);
    if (d > 10) continue;
    // Do not repeatedly route a Builder onto blank land where its current
    // technologies, civics, terrain, or resource do not permit any improvement.
    const builderAtTarget = { ...unit, q: t.q, r: t.r };
    const improvements = validImprovementsForTile(state, builderAtTarget, t);
    if (improvements.length === 0) continue;
    const hasUniqueImprovement = improvements.some((improvement) => uniqueImprovements.has(improvement.id));
    const clearableFeature = ['forest', 'rainforest', 'marsh'].includes(t.feature ?? '');
    const ramsesFeatureTarget = civ.civ === 'egypt' && civ.leaderVariantId === 'ramsesII' && clearableFeature;
    let score = (t.resource ? 8 : 0) + (hasUniqueImprovement ? 18 : 0) +
      (ramsesFeatureTarget || t.feature === 'forest' ? 1 : 0) - d;
    if (t.resource && missingUniqueResources.has(t.resource)) score += 40;
    if (t.resource) score += 4;
    targets.push({ tile: t, score });
  }
  // Preserve the resource/feature priority while pathfinding only in ranked
  // order. Testing every owned tile on every Builder turn caused expensive
  // repeated route searches in mature empires.
  targets.sort((a, b) => b.score - a.score || tileDistance(tile, a.tile) - tileDistance(tile, b.tile));
  // A pocket split off by water or blocked terrain can have many attractive
  // but unreachable owned tiles. Bound searches per Builder turn; when none of
  // the leading tasks is reachable, the city fallback below still gives it a
  // useful route without scanning the whole empire's task list.
  for (const target of targets.slice(0, 2)) {
    const path = findPath(state, unit, target.tile.q, target.tile.r);
    if (!path) continue;
    best = target.tile;
    bestPath = path.tiles;
    break;
  }
  if (best) {
    if (best.q === unit.q && best.r === unit.r) {
      const validHere = validImprovementsForTile(state, unit, best);
      traceDecision?.(best.resource && missingUniqueResources.has(best.resource)
        ? 'builder-improve-unique-resource' : 'builder-improve-target', { q: best.q, r: best.r });
      if (validHere.length > 0) buildImprovement(state, unit, validHere[0].id);
    } else {
      traceDecision?.(best.resource && missingUniqueResources.has(best.resource)
        ? 'builder-move-to-unique-resource' : 'builder-move-to-improvement', { q: best.q, r: best.r });
      if (!bestPath || !moveAlongPath(state, unit, bestPath)) {
        traceDecision?.('builder-route-no-progress', { q: best.q, r: best.r });
        const nearest = nearestOwnCity(state, civ, tile, unit);
        if (nearest) moveTowardOwnCity(state, unit, nearest);
      }
    }
  } else {
    traceDecision?.('builder-no-reachable-improvement');
    if (civ.civ === 'inca' && civ.civics.includes('foreignTrade') && (unit.charges ?? 0) > 0) {
      const mountainTargets = state.tiles.filter((mountain) => mountain.owner === civ.id && mountain.terrain === 'mountain' &&
        !mountain.improvement && !mountain.district && !mountain.wonder && !mountain.naturalWonder &&
        !state.cities.some((city) => city.q === mountain.q && city.r === mountain.r));
      const buildSites = mountainTargets.flatMap((mountain) => tileNeighbors(state, mountain)
        .filter((approach) => approach.owner === civ.id && approach.terrain !== 'mountain' && !approach.improvement &&
          !approach.district && !approach.wonder && !approach.naturalWonder &&
          !state.cities.some((city) => city.q === approach.q && city.r === approach.r))
        .map((approach) => ({ mountain, approach, distance: tileDistance(tile, approach) })))
        .sort((a, b) => a.distance - b.distance);
      const site = buildSites[0];
      if (site) {
        if (site.distance === 0) buildImprovement(state, unit, 'qhapaqNan', { q: site.mountain.q, r: site.mountain.r });
        else moveToward(state, unit, site.approach.q, site.approach.r);
        return;
      }
    }
    const nearest = nearestOwnCity(state, civ, tile, unit);
    if (nearest) moveTowardOwnCity(state, unit, nearest);
  }
}

/** Use the Māori Toa's one-use Pā construction defensively without interrupting attacks. */
function aiToaDefense(state: GameState, civ: Civ, unit: Unit): boolean {
  if (civ.civ !== 'maori' || (unit.charges ?? 0) <= 0 || unit.moves <= 0) return false;
  const tile = getTile(state, unit.q, unit.r);
  if (!tile) return false;
  const nearbyThreat = state.units.some((other) => {
    const otherTile = getTile(state, other.q, other.r);
    if (other.owner === civ.id || other.hp <= 0 || !otherTile || tileDistance(tile, otherTile) > 3) return false;
    return other.owner === -1 || !!civ.diplomacy[other.owner]?.war;
  });
  if (!nearbyThreat && unit.hp >= 80) return false;
  const pa = validImprovementsForTile(state, unit, tile).find((improvement) => improvement.id === 'pa');
  if (!pa) return false;
  return buildImprovement(state, unit, pa.id).ok;
}

/** Spend a spare Toa charge on a city feature only when the unit is safe and
 * the tile cannot be reserved for a Pā. This is an economic AI heuristic. */
function aiToaClearFeature(state: GameState, civ: Civ, unit: Unit): boolean {
  if (civ.civ !== 'maori' || Object.values(civ.diplomacy).some((relation) => relation.war) ||
      (unit.charges ?? 0) <= 0 || unit.moves <= 0) return false;
  const tile = getTile(state, unit.q, unit.r);
  if (!tile || tile.hills || tile.improvement || tile.district || tile.wonder || tile.naturalWonder ||
      !canHarvestFeature(state, unit)) return false;
  const city = tile.cityId === undefined ? undefined : state.cities.find((entry) =>
    entry.id === tile.cityId && entry.owner === civ.id);
  if (!city) return false;
  const nearbyThreat = state.units.some((other) => {
    const otherTile = getTile(state, other.q, other.r);
    if (other.owner === civ.id || other.hp <= 0 || !otherTile || tileDistance(tile, otherTile) > 4) return false;
    return other.owner === -1 || !!civ.diplomacy[other.owner]?.war;
  });
  if (nearbyThreat) return false;
  return harvestFeature(state, unit).ok;
}

function aiTrader(state: GameState, civ: Civ, unit: Unit): void {
  if (unit.tradeRouteId !== undefined) {
    unit.moves = 0;
    return;
  }
  const city = cityAt(state, unit.q, unit.r);
  if (city && city.owner === civ.id) {
    if (civ.tradeRoutes.length < tradeRouteCapacity(state, civ)) {
      const options = tradeRouteOptions(state, civ, city);
      const weights: Record<string, number> = {
        food: civ.aiVictoryGoal === 'score' ? 1.2 : 0.8,
        production: civ.aiVictoryGoal === 'science' || civ.aiVictoryGoal === 'domination' ? 1.25 : 1,
        gold: civ.aiVictoryGoal === 'diplomatic' ? 1.3 : 1,
        science: civ.aiVictoryGoal === 'science' ? 1.5 : 0.8,
        culture: civ.aiVictoryGoal === 'culture' ? 1.5 : 0.8,
        faith: civ.aiVictoryGoal === 'religion' ? 1.5 : 0.7,
      };
      const bestTarget = options.map(({ city: target, path }) => {
        const yields = routeYields(state, civ, city, target, path).yields;
        const yieldValue = Object.entries(yields).reduce((sum, [kind, amount]) =>
          sum + amount * (weights[kind] ?? 0.5), 0);
        const foreign = target.owner !== civ.id;
        const distance = hexDistance(city.q, city.r, target.q, target.r);
        // Trading Posts are broadly useful for route reach; Mongolia's Örtöö
        // additionally grants visibility, and Kublai's Gerege rewards a first
        // post in each foreign civilization. Score those actual one-time
        // effects so AI route choice exploits the selected leader's ability.
        const newForeignPost = foreign && !target.tradingPostOwners?.includes(civ.id);
        const visibilityAbility = CIV_BY_ID[civ.civ]?.abilityName === 'Örtöö';
        const geregePost = civ.leaderVariantId === 'kublaiKhan' && foreign &&
          !civ.flags[`kublaiGeregeRewardedTo_${target.owner}`];
        const newPostValue = newForeignPost ? 3 + (visibilityAbility ? 5 : 0) : 0;
        const geregeValue = geregePost ? 6 : 0;
        return { id: target.id, score: yieldValue + (foreign ? 2 : 0) + newPostValue + geregeValue - distance * 0.08 };
      }).sort((a, b) => b.score - a.score || a.id - b.id)[0];
      if (establishRouteWithUnit(state, unit, bestTarget?.id).ok) return;
    }
  }
  const here = getTile(state, unit.q, unit.r);
  if (!here) return;
  // A Trader can return to a city whose foreign destinations became illegal
  // during a war. Search nearby own cities for any currently legal origin
  // instead of repeatedly idling at that one city while other routes exist.
  if (civ.tradeRoutes.length < tradeRouteCapacity(state, civ)) {
    const origins = state.cities.filter((candidate) => candidate.owner === civ.id)
      .sort((a, b) => tileDistance(here, getTile(state, a.q, a.r) ?? here) -
        tileDistance(here, getTile(state, b.q, b.r) ?? here));
    for (const origin of origins) {
      const originTile = getTile(state, origin.q, origin.r);
      if (!originTile) continue;
      const path = findPath(state, unit, origin.q, origin.r);
      if (!path || !tradeRouteOptions(state, civ, origin).length) continue;
      if (path.tiles.length) moveAlongPath(state, unit, path.tiles);
      return;
    }
  }
  const nearest = nearestOwnCity(state, civ, here, unit);
  if (nearest) moveTowardOwnCity(state, unit, nearest);
}

function aiMissionary(state: GameState, civ: Civ, unit: Unit): void {
  const here = getTile(state, unit.q, unit.r);
  if (!here) return;
  if (!unit.religion) return;
  let target: City | undefined;
  let bestDist = Infinity;
  for (const city of state.cities) {
    if (city.religion === unit.religion) continue;
    if (city.owner === civ.id && city.religion === null && civ.religion === unit.religion) continue;
    const t = getTile(state, city.q, city.r);
    if (!t) continue;
    const d = tileDistance(here, t);
    if (d < bestDist) {
      bestDist = d;
      target = city;
    }
  }
  if (!target) return;
  if (bestDist <= 1) {
    spreadReligionWithUnit(state, unit, target.id);
  } else {
    moveToward(state, unit, target.q, target.r);
  }
}

function aiInquisitor(state: GameState, unit: Unit): void {
  const origin = getTile(state, unit.q, unit.r);
  if (!origin || !unit.religion) { unit.moves = 0; return; }
  const targets = state.cities.filter((city) => city.owner === unit.owner && city.religion === unit.religion &&
    Object.entries(city.pressure).some(([id, pressure]) => id !== String(unit.religion) && id !== 'atheism' && pressure > 0));
  const target = targets.sort((a, b) => tileDistance(origin, getTile(state, a.q, a.r)!) - tileDistance(origin, getTile(state, b.q, b.r)!))[0];
  if (!target) { unit.moves = 0; return; }
  if (target.q === unit.q && target.r === unit.r && canRemoveHeresy(state, unit)) removeHeresy(state, unit);
  else moveToward(state, unit, target.q, target.r);
}

function aiGuru(state: GameState, unit: Unit): void {
  if (canHealReligiousUnits(state, unit)) {
    healReligiousUnits(state, unit);
    return;
  }
  const here = getTile(state, unit.q, unit.r);
  if (!here) { unit.moves = 0; unit.movedThisTurn = true; return; }
  const target = state.units.filter((candidate) => candidate.owner === unit.owner && candidate.id !== unit.id &&
    ['missionary', 'apostle', 'inquisitor', 'guru'].includes(candidate.type) && candidate.hp < 100)
    .sort((a, b) => tileDistance(here!, getTile(state, a.q, a.r)!) - tileDistance(here!, getTile(state, b.q, b.r)!))[0];
  const path = target ? findPathToAdjacent(state, unit, target.q, target.r) : null;
  if (path && path.tiles.length) moveAlongPath(state, unit, path.tiles);
  else { unit.moves = 0; unit.movedThisTurn = true; }
}

function aiSiegeSupport(state: GameState, unit: Unit): void {
  const here = getTile(state, unit.q, unit.r);
  if (!here) { unit.moves = 0; unit.movedThisTurn = true; return; }
  const siegeUnits = state.units.filter((candidate) => candidate.owner === unit.owner && candidate.id !== unit.id &&
    UNIT_BY_ID[candidate.type]?.class === 'siege' && !!getTile(state, candidate.q, candidate.r))
    .sort((a, b) => tileDistance(here, getTile(state, a.q, a.r)!) - tileDistance(here, getTile(state, b.q, b.r)!));
  if (siegeUnits.some((siege) => tileDistance(here, getTile(state, siege.q, siege.r)!) <= 1)) {
    unit.moves = 0;
    unit.movedThisTurn = true;
    return;
  }
  for (const siege of siegeUnits) {
    const path = findPathToAdjacent(state, unit, siege.q, siege.r);
    if (path?.tiles.length && moveAlongPath(state, unit, path.tiles)) return;
  }
  unit.moves = 0;
  unit.movedThisTurn = true;
}

function aiScout(state: GameState, civ: Civ, unit: Unit): void {
  const here = getTile(state, unit.q, unit.r);
  if (!here) return;
  const target = nearestUnexplored(state, civ, unit, here, 22);
  if (target) {
    if (target.q === unit.q && target.r === unit.r) {
      unit.moves = 0;
      return;
    }
    if (unit.type === 'specOps') {
      const targetDistance = tileDistance(here, target);
      const dropZones = state.tiles.filter((tile) => canParadropTo(state, unit, tile) &&
        tileDistance(tile, target) < targetDistance)
        .sort((a, b) => tileDistance(a, target) - tileDistance(b, target));
      if (dropZones.length && paradropUnit(state, unit, dropZones[0])) return;
    }
    moveToward(state, unit, target.q, target.r);
    return;
  }
  // Wander toward the map edge / unexplored ocean.
  const rng = new RNG(state.rngState);
  const options = tileNeighbors(state, here).filter((t) => canEnterTile(state, unit, t));
  state.rngState = rng.state;
  if (options.length > 0) {
    const t = rng.pick(options);
    moveAlongPath(state, unit, [t]);
  }
}

function aiNaturalist(state: GameState, unit: Unit): void {
  const current = allValidNationalParkFootprints(state, unit.owner)
    .filter((park) => park.some((tile) => tile.q === unit.q && tile.r === unit.r))
    .sort((a, b) => b.reduce((sum, tile) => sum + tileAppeal(state, tile), 0) -
      a.reduce((sum, tile) => sum + tileAppeal(state, tile), 0))[0];
  if (current && designateNationalPark(state, unit).ok) return;
  const here = getTile(state, unit.q, unit.r);
  if (!here) { unit.moves = 0; return; }
  const candidates = allValidNationalParkFootprints(state, unit.owner).flatMap((park) =>
    park.map((tile) => ({ tile, appeal: park.reduce((sum, entry) => sum + tileAppeal(state, entry), 0) }))
      .map((candidate) => ({ ...candidate, distance: tileDistance(here, candidate.tile) })))
    .filter(({ tile }) => !!findPath(state, unit, tile.q, tile.r))
    .sort((a, b) => b.appeal - a.appeal || a.distance - b.distance || a.tile.q - b.tile.q || a.tile.r - b.tile.r);
  const target = candidates[0]?.tile;
  if (target) moveToward(state, unit, target.q, target.r);
  else unit.moves = 0;
}

function aiRockBand(state: GameState, civ: Civ, unit: Unit): void {
  if (canPerformRockBandConcert(state, unit)) {
    performRockBandConcert(state, unit);
    return;
  }
  const here = getTile(state, unit.q, unit.r);
  if (!here) { unit.moves = 0; return; }
  const targets = rockBandConcertTargets(state, unit)
    .map((target) => ({ ...target, distance: tileDistance(here, target.tile) }))
    .filter(({ tile }) => civ.visible[tileKey(tile.q, tile.r)] && !!findPath(state, unit, tile.q, tile.r))
    .sort((a, b) => (b.tourism - b.distance * 2) - (a.tourism - a.distance * 2) ||
      a.distance - b.distance || a.tile.q - b.tile.q || a.tile.r - b.tile.r);
  if (targets[0]) moveToward(state, unit, targets[0].tile.q, targets[0].tile.r);
  else unit.moves = 0;
}

function aiEspionage(state: GameState, civ: Civ): void {
  const spies = civ.spies ?? [];
  if (!spies.length) return;
  const knownCities = state.cities.filter((city) => civ.explored[tileKey(city.q, city.r)] &&
    (city.owner === civ.id || !!civ.diplomacy[city.owner]?.met));
  const missionPriority: Record<SpyMissionId, number> = {
    gainSources: 5, listeningPost: 4, siphonFunds: civ.gold < 150 ? 10 : 6,
    stealTechBoost: civ.aiVictoryGoal === 'science' ? 13 : 8,
    greatWorkHeist: civ.aiVictoryGoal === 'culture' ? 14 : 7,
    sabotageProduction: Object.values(civ.diplomacy).some((relation) => relation.war) ? 12 : 0,
    counterspy: 0,
    recruitPartisans: Object.values(civ.diplomacy).some((relation) => relation.war) ? 8 : 0,
    disruptRocketry: civ.aiVictoryGoal === 'science' ? 10 : 0,
    fomentUnrest: 0, neutralizeGovernor: 0, fabricateScandal: 0, breachDam: 0,
  };
  for (const spy of spies) {
    if (spy.promotionChoices?.length) {
      const promotion = spy.promotionChoices.find((id) => id === 'linguist' || id === 'surveillance' || id === 'rocketScientist') ?? spy.promotionChoices[0];
      selectSpyPromotion(state, civ, spy.id, promotion);
    }
    if (spy.status !== 'idle') continue;
    let city = spy.cityId === null ? undefined : knownCities.find((entry) => entry.id === spy.cityId);
    if (city?.owner === civ.id) city = undefined;
    const bestOperation = (targetCity: City): { mission: SpyMissionId; score: number } | undefined => {
      const missions: SpyMissionId[] = [
        'stealTechBoost', 'greatWorkHeist', 'siphonFunds', 'sabotageProduction',
        'recruitPartisans', 'disruptRocketry', 'gainSources', 'listeningPost',
      ];
      return missions.filter((mission) => missionPriority[mission] > 0 &&
        !spyMissionBlocker(state, civ.id, spy.id, targetCity.id, mission))
        .map((mission) => ({ mission, score: missionPriority[mission] +
          (targetCity.isCapital ? 2 : 0) + Math.min(5, targetCity.pop / 3) }))
        .sort((a, b) => b.score - a.score || a.mission.localeCompare(b.mission))[0];
    };
    if (city) {
      const operation = bestOperation(city);
      if (operation) startSpyMission(state, civ.id, spy.id, operation.mission);
      continue;
    }
    const targets = knownCities.filter((entry) => entry.owner !== civ.id &&
      !Object.values(civ.diplomacy[entry.owner]?.alliances ?? {}).some((alliance) => alliance.turns > 0) &&
      (civ.diplomacy[entry.owner]?.allianceTurns ?? 0) <= 0)
      .map((targetCity) => {
        const operation = bestOperation(targetCity);
        const anotherSpyEnroute = spies.some((other) => other.id !== spy.id && other.targetCityId === targetCity.id &&
          (other.status === 'traveling' || other.status === 'operating'));
        return { targetCity, operation, score: (operation?.score ?? 0) + (targetCity.isCapital ? 2 : 0) -
          (anotherSpyEnroute ? 20 : 0) };
      }).filter((candidate) => candidate.operation && candidate.score > 0)
      .sort((a, b) => b.score - a.score || a.targetCity.id - b.targetCity.id);
    const target = targets[0];
    if (target) {
      if (spy.cityId !== target.targetCity.id) sendSpyToCity(state, civ.id, spy.id, target.targetCity.id);
      continue;
    }
    // If no legal foreign mission is available, keep the agent protecting a
    // productive home city instead of leaving its capacity unused.
    if (spy.cityId === null) {
      const home = state.cities.filter((entry) => entry.owner === civ.id)
        .sort((a, b) => cityStats(state, b).yields.production - cityStats(state, a).yields.production || a.id - b.id)[0];
      if (home) sendSpyToCity(state, civ.id, spy.id, home.id);
    } else if (spy.cityId !== undefined) {
      const home = state.cities.find((entry) => entry.id === spy.cityId && entry.owner === civ.id);
      const tile = home && getTile(state, home.q, home.r);
      if (home && tile) startCounterspy(state, civ.id, spy.id, tile.q, tile.r);
    }
  }
}

function aiPurchaseVictoryUnits(state: GameState, civ: Civ): void {
  if (civ.aiVictoryGoal !== 'culture') return;
  const cities = state.cities.filter((city) => city.owner === civ.id)
    .sort((a, b) => cityStats(state, b).yields.production - cityStats(state, a).yields.production || a.id - b.id);
  if (!cities.length) return;
  const parks = allValidNationalParkFootprints(state, civ.id);
  const naturalists = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'naturalist').length;
  const naturalist = availableUnitsForCiv(state, civ).find((unit) => unit.id === 'naturalist');
  if (parks.length && naturalist && naturalists === 0 && !cities.some((city) => city.production.some((item) => item.id === 'naturalist')) &&
      !unitBuildBlocker(state, civ, naturalist, cities[0])) {
    for (const city of cities) if (buyWithFaith(state, city, 'unit', naturalist.id).ok) return;
  }
  const rockBands = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'rockBand').length;
  const rockBand = availableUnitsForCiv(state, civ).find((unit) => unit.id === 'rockBand');
  const hasKnownVenue = state.tiles.some((tile) => (tile.wonder || tile.district?.buildings.some((id) =>
    (BUILDING_BY_ID[id]?.tourismFromRockConcerts ?? 0) > 0)) && tile.owner !== undefined && tile.owner !== civ.id &&
    civ.visible[tileKey(tile.q, tile.r)] && civ.diplomacy[tile.owner]?.met && !civ.diplomacy[tile.owner]?.war);
  if (rockBand && hasKnownVenue && rockBands < 1 && !unitBuildBlocker(state, civ, rockBand, cities[0])) {
    for (const city of cities) if (buyWithFaith(state, city, 'unit', rockBand.id).ok) return;
  }
}

function aiMilitary(state: GameState, civ: Civ, unit: Unit, traceDecision?: AIUnitDecisionTrace): void {
  const here = getTile(state, unit.q, unit.r);
  if (!here) return;
  const currentDef = UNIT_BY_ID[unit.type];
  if (currentDef && unit.moves > 0 && unit.escortedBy === undefined) {
    const combatValue = (def: UnitDef) => (def.strength ?? 0) +
      (def.rangedStrength ?? def.bombardStrength ?? 0) * 0.72 + def.movement * 3 + eraIndex(def.era) * 4;
    const currentValue = combatValue(currentDef);
    const upgrade = unitUpgradeInfos(state, unit)
      .filter((info) => !info.reason && combatValue(info.target) >= currentValue + 6)
      .sort((a, b) => combatValue(b.target) - combatValue(a.target) || a.goldCost - b.goldCost)[0];
    if (upgrade && upgradeUnit(state, unit, upgrade.target.id).ok) {
      traceDecision?.('upgrade-unit');
      return;
    }
  }
  const rallyTargetCode = civ.flags[AI_WAR_RALLY_TARGET_FLAG];
  const rallyTargetId = rallyTargetCode === undefined ? -1 : rallyTargetCode - 1;
  const rallyTarget = state.civs.find((candidate) => candidate.id === rallyTargetId);
  const rallyRelation = civ.diplomacy[rallyTargetId];
  if (civ.aiVictoryGoal === 'domination' && rallyTarget?.alive && rallyRelation?.met &&
      !rallyRelation.war && !rallyRelation.friendship && unit.moves > 0) {
    const targetCity = aiWarRallyCity(state, civ, rallyTargetId);
    const army = militaryUnits(state, civ);
    if (targetCity && army.length >= 3) {
      const army = militaryUnits(state, civ).filter((candidate) => UNIT_BY_ID[candidate.type]?.domain === 'land');
      const needed = Math.min(army.length, 3);
      const stagingRange = AI_DOMINATION_STAGING_RANGE;
      const isStaged = (candidate: Unit) => hexDistance(candidate.q, candidate.r, targetCity.q, targetCity.r) <= stagingRange;
      const ready = army.filter(isStaged).length;
      const stagedCapturers = army.filter((candidate) => canAIUnitCaptureCity(candidate) && isStaged(candidate)).length;
      const needsCapturers = Math.max(0, 2 - stagedCapturers);
      if (ready < needed || stagedCapturers < 2) {
        // Count units already sent this turn that are still travelling, so the
        // army moves no more than the required staging force each turn.
        const travelling = army.filter((candidate) => candidate.movedThisTurn && !isStaged(candidate));
        const travellingCapturers = travelling.filter(canAIUnitCaptureCity).length;
        const alreadyTravelling = travelling.length;
        const roleDeficit = Math.max(0, needsCapturers - travellingCapturers);
        const remainingRalliers = Math.max(0, needed - ready - alreadyTravelling, roleDeficit);
        const home = state.cities.find((city) => city.owner === civ.id && city.isCapital) ??
          state.cities.find((city) => city.owner === civ.id);
        const reserveCount = Math.min(army.length - needed, Math.max(2, Math.ceil(state.cities.filter((city) => city.owner === civ.id).length * 0.5)));
        const homeGuardIds = new Set(home ? army.slice().sort((a, b) =>
          hexDistance(a.q, a.r, home.q, home.r) - hexDistance(b.q, b.r, home.q, home.r) || a.id - b.id)
          .slice(0, reserveCount).map((candidate) => candidate.id) : []);
        const cooldownCache = aiWarRallyPathCooldownCache.get(state) ??
          new Map<string, Map<number, { cityId: number; q: number; r: number; retryAfterTurn: number }>>();
        aiWarRallyPathCooldownCache.set(state, cooldownCache);
        const cooldownKey = `${civ.id}:${rallyTargetId}`;
        const cooldowns = cooldownCache.get(cooldownKey) ?? new Map<number, {
          cityId: number; q: number; r: number; retryAfterTurn: number;
        }>();
        cooldownCache.set(cooldownKey, cooldowns);
        const rallyCandidates = army.filter((candidate) => (!homeGuardIds.has(candidate.id) ||
            stagedCapturers + travellingCapturers < 2 && canAIUnitCaptureCity(candidate)) &&
          UNIT_BY_ID[candidate.type]?.domain === 'land' && candidate.escortedBy === undefined &&
            !candidate.movedThisTurn && (() => {
              const failure = cooldowns.get(candidate.id);
              if (!failure) return true;
              if (failure.cityId !== targetCity.id || failure.q !== candidate.q || failure.r !== candidate.r ||
                  failure.retryAfterTurn <= state.turn) {
                cooldowns.delete(candidate.id);
                return true;
              }
              return false;
            })() &&
          !state.tiles.some((tile) => tile.barbCamp && hexDistance(candidate.q, candidate.r, tile.q, tile.r) <= 3))
          .sort((a, b) => Number(stagedCapturers + travellingCapturers < 2 && canAIUnitCaptureCity(b)) -
            Number(stagedCapturers + travellingCapturers < 2 && canAIUnitCaptureCity(a)) ||
            hexDistance(a.q, a.r, targetCity.q, targetCity.r) -
            hexDistance(b.q, b.r, targetCity.q, targetCity.r) || a.id - b.id)
          .filter((candidate) => !isStaged(candidate))
          .slice(0, remainingRalliers);
        if (rallyCandidates.some((candidate) => candidate.id === unit.id)) {
          const path = aiWarStagingPath(state, unit, rallyTargetId, targetCity);
          if (path?.tiles.length && moveAlongPath(state, unit, path.tiles)) {
            cooldowns.delete(unit.id);
            traceDecision?.('gather-for-domination', { q: targetCity.q, r: targetCity.r });
          } else {
            unit.moves = 0;
            cooldowns.set(unit.id, { cityId: targetCity.id, q: unit.q, r: unit.r,
              retryAfterTurn: state.turn + (path ? 1 : 3) });
            traceDecision?.(path ? 'gather-for-domination-stalled' : 'gather-for-domination-no-reachable-path',
              { q: targetCity.q, r: targetCity.r });
          }
          return;
        }
        if (army.some((candidate) => candidate.id === unit.id) && remainingRalliers > 0 && rallyCandidates.length === 0) {
          traceDecision?.('gather-for-domination-no-eligible-units', { q: targetCity.q, r: targetCity.r });
        }
      }
    }
  }
  if (civ.leaderVariantId === 'qinUnifier' && canConvertAdjacentBarbarians(state, unit)) {
    convertAdjacentBarbarians(state, unit);
    traceDecision?.('convert-barbarian-before-camp');
    return;
  }
  // Withdraw a moderately wounded unit only when no other friendly force is
  // close enough to support a camp approach.
  const nearbyCamp = state.tiles.find((tile) => tile.barbCamp && tileDistance(here, tile) <= 3);
  const campSupport = nearbyCamp && militaryUnits(state, civ).some((ally) => ally.id !== unit.id &&
    tileDistance(getTile(state, ally.q, ally.r) ?? nearbyCamp, nearbyCamp) <= 3 && ally.hp >= 40);
  // A wounded unit normally withdraws before looking for attacks. Make an
  // exception when a visible Barbarian is threatening a Settler it can defend;
  // otherwise an adjacent defender may abandon the civilian without taking
  // the legal attack that could stop the capture.
  const protectedSettler = state.units.find((settler) => settler.owner === civ.id && settler.type === 'settler' &&
    hexDistance(unit.q, unit.r, settler.q, settler.r) <= 1 && state.units.some((enemy) => enemy.owner === -1 &&
      isMilitary(enemy) && !!civ.visible[tileKey(enemy.q, enemy.r)] &&
      hexDistance(settler.q, settler.r, enemy.q, enemy.r) <= 1));
  if (protectedSettler) {
    const allowSettlerEscort = civ.flags.disableAISettlerEscort !== 1;
    const alreadyEscorted = protectedSettler.escortedBy !== undefined || state.units.some((ally) => ally.owner === civ.id &&
      ally.id !== protectedSettler.id && ally.q === protectedSettler.q && ally.r === protectedSettler.r &&
      !movementEscortBlocker(state, ally, protectedSettler));
    if (allowSettlerEscort && !alreadyEscorted && unit.q === protectedSettler.q && unit.r === protectedSettler.r &&
        !movementEscortBlocker(state, unit, protectedSettler)) {
      formMovementEscort(state, unit, protectedSettler);
      traceDecision?.('escort-threatened-settler', { q: protectedSettler.q, r: protectedSettler.r });
      return;
    }
    if (allowSettlerEscort && !alreadyEscorted && unit.moves > 0 &&
        moveToward(state, unit, protectedSettler.q, protectedSettler.r) &&
        unit.q === protectedSettler.q && unit.r === protectedSettler.r &&
        !movementEscortBlocker(state, unit, protectedSettler)) {
      formMovementEscort(state, unit, protectedSettler);
      traceDecision?.('escort-threatened-settler', { q: protectedSettler.q, r: protectedSettler.r });
      return;
    }
    if (attackWhileAble(state, unit)) {
      traceDecision?.('attack-to-defend-threatened-settler', { q: protectedSettler.q, r: protectedSettler.r });
      return;
    }
  }
  const capturedCapital = aiCapturedCapitalToGarrison(state, civ);
  if (capturedCapital) {
    const existingGarrison = state.units.find((candidate) => candidate.owner === civ.id && isMilitary(candidate) &&
      candidate.q === capturedCapital.q && candidate.r === capturedCapital.r);
    if (existingGarrison?.id === unit.id) {
      if (attackWhileAble(state, unit)) {
        traceDecision?.('attack-to-defend-captured-capital', { q: capturedCapital.q, r: capturedCapital.r });
        return;
      }
      unit.destination = undefined;
      unit.fortified = 1;
      unit.moves = 0;
      unit.movedThisTurn = true;
      traceDecision?.('hold-captured-capital', { q: capturedCapital.q, r: capturedCapital.r });
      return;
    }
    if (!existingGarrison) {
      const garrisonCandidate = militaryUnits(state, civ).filter(canAIUnitCaptureCity)
        .map((candidate) => ({ unit: candidate, path: findPath(state, candidate, capturedCapital.q, capturedCapital.r) }))
        .filter((entry): entry is { unit: Unit; path: PathResult } => !!entry.path)
        .sort((a, b) => a.path.cost - b.path.cost ||
          (UNIT_BY_ID[b.unit.type]?.strength ?? 0) - (UNIT_BY_ID[a.unit.type]?.strength ?? 0) || a.unit.id - b.unit.id)[0];
      if (garrisonCandidate?.unit.id === unit.id && unit.moves > 0 &&
          moveToward(state, unit, capturedCapital.q, capturedCapital.r)) {
        unit.destination = { q: capturedCapital.q, r: capturedCapital.r };
        if (unit.q === capturedCapital.q && unit.r === capturedCapital.r) {
          unit.fortified = 1;
          unit.moves = 0;
          unit.movedThisTurn = true;
        }
        traceDecision?.('garrison-captured-capital', { q: capturedCapital.q, r: capturedCapital.r });
        return;
      }
    }
  }
  const selectedCapital = civ.aiVictoryGoal === 'domination' ? aiDominationCapitalTarget(state, civ, unit) : undefined;
  // Naval forces can bombard a coastal capital but cannot reach or capture an
  // inland one. Sending ships toward an inland City Center repeatedly creates
  // unavailable attack orders and consumes the fleet's turns.
  const conquestCapital = currentDef?.domain === 'sea' && selectedCapital && !cityHasNavalAccess(state, selectedCapital)
    ? undefined : selectedCapital;
  const atConquestFront = !!conquestCapital && hexDistance(unit.q, unit.r, conquestCapital.q, conquestCapital.r) <= 4;
  // Keep out-of-range attack attempts out of the city-assault loop. Besides
  // avoiding a no-op strike for every unit every turn, this leaves the unit's
  // movement budget available for the later path-to-siege-position decision.
  if (conquestCapital && canAttackCity(state, unit, conquestCapital) &&
      attackAICityIfSafe(state, unit, conquestCapital, undefined, traceDecision)) {
    traceDecision?.(conquestCapital.originalOwner === civ.id ? 'domination-recapture-capital-strike' : 'domination-capital-strike',
      { q: conquestCapital.q, r: conquestCapital.r });
    return;
  }
  const retreatThreshold = atConquestFront ? 20 : 45;
  const willRetreat = unit.hp < retreatThreshold || (unit.hp < 55 && nearbyCamp && !campSupport && !atConquestFront);
  // A damaged unit should not abandon a nearby camp before taking a safe
  // attack that can remove a Barbarian defender or leave the unit above its
  // normal retreat threshold. This avoids losing a full turn to retreat when
  // the unit already has a favorable attack, while preserving emergency
  // withdrawal from lethal fights.
  const safeCampAttack = willRetreat && nearbyCamp && unit.hp >= retreatThreshold
    ? state.units.filter((enemy) => enemy.owner === -1 && enemy.hp > 0 && isMilitary(enemy) &&
      !!civ.visible[tileKey(enemy.q, enemy.r)] &&
      tileDistance(here, getTile(state, enemy.q, enemy.r) ?? nearbyCamp) <= Math.max(1, currentDef?.range ?? 1) &&
      tileDistance(getTile(state, enemy.q, enemy.r) ?? nearbyCamp, nearbyCamp) <= 3 &&
      canAttackUnit(state, unit, enemy))
      .map((target) => ({ target, prediction: combatPrediction(state, unit, target) }))
      .filter(({ target, prediction }) => prediction.estimatedDamage >= target.hp ||
        prediction.estimatedRetaliation < unit.hp - retreatThreshold)
      .sort((a, b) => {
        const score = (target: Unit, prediction: ReturnType<typeof combatPrediction>) =>
          prediction.estimatedDamage - prediction.estimatedRetaliation * 0.7 - prediction.estimatedInterceptionDamage * 0.7 +
          (target.hp < prediction.estimatedDamage ? 20 : 0);
        return score(b.target, b.prediction) - score(a.target, a.prediction) || a.target.id - b.target.id;
      })[0]
    : undefined;
  if (safeCampAttack && nearbyCamp) {
    const result = resolveUnitCombat(state, unit, safeCampAttack.target);
    if (result.ok) {
      traceDecision?.('safe-barbarian-attack-before-camp-retreat', { q: safeCampAttack.target.q, r: safeCampAttack.target.r });
      return;
    }
  }
  if (willRetreat) {
    const nearest = nearestOwnCity(state, civ, here, unit);
    if (nearest) {
      const nt = getTile(state, nearest.q, nearest.r);
      if (nt && tileDistance(here, nt) <= 1) {
        unit.fortified = 1;
        unit.moves = 0;
        traceDecision?.(nearbyCamp ? (unit.hp < 45 ? 'emergency-camp-retreat' : 'unsupported-camp-retreat')
          : 'fortify-while-retreating-from-camp', nearbyCamp && { q: nearbyCamp.q, r: nearbyCamp.r });
        return;
      }
      const moved = moveTowardOwnCity(state, unit, nearest);
      traceDecision?.(nearbyCamp ? (unit.hp < 45 ? 'emergency-camp-retreat' : 'unsupported-camp-retreat')
        : moved ? 'retreat-to-nearest-city-before-camp' : 'retreat-to-nearest-city-no-progress',
      nearbyCamp ? { q: nearbyCamp.q, r: nearbyCamp.r } : { q: nearest.q, r: nearest.r });
      return;
    }
    // There is no legal route to a friendly city (for example, an unopen
    // border seals the land corridor). Stop advancing into danger and fortify
    // where possible instead of leaving the damaged unit's orders untouched.
    unit.fortified = 1;
    unit.moves = 0;
    unit.movedThisTurn = true;
    traceDecision?.('fortify-isolated-wounded-unit-before-camp');
    return;
  }
  // Attack anything in range.
  if (attackWhileAble(state, unit)) {
    traceDecision?.('attack-before-camp');
    return;
  }
  // A Settler is especially exposed while choosing a destination or waiting
  // for a legal route. If a visible Barbarian closes to striking distance,
  // keep one nearby field unit beside the civilian instead of sending every
  // defender toward camps and distant objectives.
  const nearbySettlers = state.units.filter((candidate) => candidate.owner === civ.id && candidate.type === 'settler' &&
    hexDistance(unit.q, unit.r, candidate.q, candidate.r) <= 3);
  const visibleBarbarians = nearbySettlers.length > 0 ? state.units.filter((enemy) => enemy.owner === -1 && isMilitary(enemy) &&
    !!civ.visible[tileKey(enemy.q, enemy.r)]) : [];
  const threatenedSettler = nearbySettlers.map((settler) => ({ settler, barbarians: visibleBarbarians.filter((enemy) =>
    hexDistance(settler.q, settler.r, enemy.q, enemy.r) <= 1) }))
    .filter((entry) => entry.barbarians.length > 0)
    .sort((a, b) => Math.min(...a.barbarians.map((enemy) => hexDistance(a.settler.q, a.settler.r, enemy.q, enemy.r))) -
      Math.min(...b.barbarians.map((enemy) => hexDistance(b.settler.q, b.settler.r, enemy.q, enemy.r))) ||
      hexDistance(unit.q, unit.r, a.settler.q, a.settler.r) - hexDistance(unit.q, unit.r, b.settler.q, b.settler.r))[0]?.settler;
  const defenderAlreadyNearby = threatenedSettler && (threatenedSettler.escortedBy !== undefined ||
    militaryUnits(state, civ).some((ally) => ally.id !== unit.id && ally.q === threatenedSettler.q && ally.r === threatenedSettler.r &&
      !movementEscortBlocker(state, ally, threatenedSettler)));
  if (threatenedSettler && !defenderAlreadyNearby && civ.flags.disableAISettlerEscort !== 1) {
    if (hexDistance(here.q, here.r, threatenedSettler.q, threatenedSettler.r) > 0 &&
        moveToward(state, unit, threatenedSettler.q, threatenedSettler.r)) {
      // A ranged defender can reach firing range while moving toward the
      // civilian. Resolve that attack now instead of returning after movement
      // and giving the Barbarian a free capture window.
      const attacked = attackWhileAble(state, unit);
      const passenger = state.units.find((candidate) => candidate.id === threatenedSettler.id &&
        candidate.q === unit.q && candidate.r === unit.r && !movementEscortBlocker(state, unit, candidate));
      if (passenger) formMovementEscort(state, unit, passenger);
      traceDecision?.('guard-threatened-settler', { q: threatenedSettler.q, r: threatenedSettler.r });
      if (attacked) traceDecision?.('guard-threatened-settler-attacked', { q: unit.q, r: unit.r });
      return;
    }
    unit.destination = undefined;
    unit.fortified = 1;
    unit.moves = 0;
    unit.movedThisTurn = true;
    traceDecision?.('hold-near-threatened-settler', { q: threatenedSettler.q, r: threatenedSettler.r });
    return;
  }
  // Do not let later defensive movement/fortification consume the Toa's
  // remaining movement before it can build a Pā under a nearby threat.
  if (unit.type === 'toa' && aiToaDefense(state, civ, unit)) return;

  // When a Bomber has no worthwhile direct strike, use the separate Strategic
  // Bombing operation against the most valuable legal hostile infrastructure.
  // Combat strikes are considered first above so pillaging never consumes an
  // attack that could have damaged or destroyed a military target instead.
  if (UNIT_BY_ID[unit.type]?.class === 'airBomber') {
    const targets = airPillageTargets(state, unit).sort((a, b) => {
      const score = (tile: Tile): number => {
        const intactBuildings = (tile.district?.buildings ?? [])
          .filter((id) => !(tile.district?.pillagedBuildings ?? []).includes(id));
        const highestBuildingCost = Math.max(0, ...intactBuildings.map((id) => BUILDING_BY_ID[id]?.cost ?? 0));
        const resource = tile.resource ? RESOURCE_BY_ID[tile.resource] : undefined;
        const resourceScore = resource?.kind === 'strategic' ? 120 : resource?.kind === 'luxury' ? 80 : resource?.kind === 'bonus' ? 45 : 0;
        const districtType = tile.district?.type;
        const strategicDistrictBonus = districtType === 'campus' || districtType === 'commercialHub' ||
          districtType === 'industrialZone' || districtType === 'encampment' ? 35 : 0;
        return (highestBuildingCost > 0 ? 100 + highestBuildingCost / 10 + strategicDistrictBonus : 0) +
          resourceScore + (tile.improvement && !tile.improvementPillaged ? 25 : 0);
      };
      return score(b) - score(a) || tileDistance(here, a) - tileDistance(here, b);
    });
    if (targets[0]) {
      resolveAirPillage(state, unit, targets[0]);
      traceDecision?.('air-pillage-before-camp', { q: targets[0].q, r: targets[0].r });
      return;
    }
  }

  const wars = Object.values(civ.diplomacy).filter((d) => d.war).length;
  if (wars > 0) {
    if (civ.aiVictoryGoal === 'domination') {
      const capitalTarget = aiDominationCapitalTarget(state, civ, unit);
      // Prioritize a forward city only when its defenses are already broken
      // and its remaining City HP is low enough for a near-term capture. This
      // lets the army convert siege damage into a foothold without reverting
      // to nearest-city targeting, which can permanently divert the campaign
      // away from original Capitals.
      let targetCity = capitalTarget;
      if (capitalTarget) {
        const capitalApproach = findPath(state, unit, capitalTarget.q, capitalTarget.r) ??
          findPathToAdjacent(state, unit, capitalTarget.q, capitalTarget.r);
        const capitalTile = getTile(state, capitalTarget.q, capitalTarget.r);
        const capitalRingBlocked = !!capitalTile && tileNeighbors(state, capitalTile).some((ringTile) =>
          state.units.some((occupant) => occupant.owner !== civ.id && occupant.owner !== -1 &&
            civ.diplomacy[occupant.owner]?.war && occupant.q === ringTile.q && occupant.r === ringTile.r));
        const capitalDistance = hexDistance(unit.q, unit.r, capitalTarget.q, capitalTarget.r);
        const vulnerableForwardCity = state.cities.filter((city) => city.owner === capitalTarget.owner &&
          city.id !== capitalTarget.id && civ.explored[tileKey(city.q, city.r)] && city.hp <= 80 &&
          (city.wallHp ?? 0) <= 0 && (city.urbanDefenseHp ?? 0) <= 0)
          .map((city) => ({ city, distance: hexDistance(unit.q, unit.r, city.q, city.r) }))
          .filter(({ distance }) => distance <= capitalDistance + 4)
          .sort((a, b) => a.city.hp - b.city.hp || a.distance - b.distance || a.city.id - b.city.id)
          .find(({ city }) => !!findPathToAdjacent(state, unit, city.q, city.r))?.city;
        if (vulnerableForwardCity) targetCity = vulnerableForwardCity;
        else if (!capitalApproach && !capitalRingBlocked) {
          const closerCity = state.cities.filter((city) => city.owner === capitalTarget.owner &&
            city.id !== capitalTarget.id && civ.explored[tileKey(city.q, city.r)])
            .map((city) => ({ city, distance: hexDistance(unit.q, unit.r, city.q, city.r) }))
            .sort((a, b) => a.distance - b.distance || a.city.id - b.city.id)
            .find(({ city, distance }) => distance <= capitalDistance - 3 &&
              (currentDef?.domain !== 'sea' || cityHasNavalAccess(state, city)) &&
              !!findPathToAdjacent(state, unit, city.q, city.r))?.city;
          if (closerCity) targetCity = closerCity;
        }
      }
      if (targetCity) {
        const siegeGap = dominationSiegeRingGap(state, unit, targetCity);
        if (siegeGap && moveAlongPath(state, unit, siegeGap.tiles)) {
          const recapturing = targetCity.originalOwner === civ.id;
          traceDecision?.(recapturing ? 'domination-recapture-capital-siege-ring' : 'domination-siege-ring',
            { q: targetCity.q, r: targetCity.r });
          return;
        }
      }
      if (targetCity && moveAndAttack(state, unit, targetCity.q, targetCity.r, traceDecision)) {
        const recapturing = targetCity.originalCapital && targetCity.originalOwner === civ.id;
        traceDecision?.(recapturing ? 'domination-recapture-capital-assault' : 'domination-city-assault',
          { q: targetCity.q, r: targetCity.r });
        return;
      }
    }
    // Choose a military objective by value and travel cost. Counting friendly
    // units already near an objective nudges reinforcements toward the same
    // front while leaving room to intercept immediate threats.
    const objectives: Array<{ tile: Tile; value: number; reason?: string }> = [];
    for (const city of state.cities) {
      if (city.owner === civ.id || !civ.diplomacy[city.owner]?.war) continue;
      if (currentDef?.domain === 'sea' && !cityHasNavalAccess(state, city)) continue;
      const tile = getTile(state, city.q, city.r);
      if (tile) objectives.push({ tile, value: 34 + Math.min(10, city.pop) });
    }
    for (const tile of state.tiles) {
      if (tile.owner === undefined || tile.owner === civ.id || !civ.diplomacy[tile.owner]?.war ||
          !tile.district?.complete || tile.district.pillaged) continue;
      if ((DISTRICT_BY_ID[tile.district.type]?.replaces ?? tile.district.type) === 'encampment') {
        objectives.push({ tile, value: 29 });
      }
    }
    for (const enemy of state.units) {
      if (enemy.owner === civ.id || (enemy.owner !== -1 && !civ.diplomacy[enemy.owner]?.war)) continue;
      const tile = getTile(state, enemy.q, enemy.r);
      if (!tile || !civ.visible[tileKey(tile.q, tile.r)]) continue;
      const def = UNIT_BY_ID[enemy.type];
      if (!def) continue;
      const civilian = unitIsCivilian(enemy);
      const blocksEnemyCapitalSiege = state.cities.some((city) => city.originalCapital && city.owner !== civ.id &&
        !getCiv(state, city.originalOwner)?.isCityState &&
        civ.diplomacy[city.owner]?.war && hexDistance(tile.q, tile.r, city.q, city.r) === 1);
      const threatenedOwnCity = state.cities.some((city) => city.owner === civ.id &&
        tileDistance(tile, getTile(state, city.q, city.r) ?? tile) <= 4);
      const value = (civilian ? 27 : 21) + (threatenedOwnCity ? 12 : 0) + (enemy.hp < 50 ? 8 : 0) +
        Math.min(6, (def.strength ?? def.rangedStrength ?? 0) / 10) + (blocksEnemyCapitalSiege ? 40 : 0);
      objectives.push({ tile, value, reason: blocksEnemyCapitalSiege ? 'domination-capital-ring-clear' : undefined });
    }
    const friendlyArmy = militaryUnits(state, civ).filter((friendly) => friendly.id !== unit.id);
    const scoredObjectives = objectives.map(({ tile, value, reason }) => {
      const distance = tileDistance(here, tile);
      const nearbyCommitment = friendlyArmy.filter((friendly) =>
        tileDistance(getTile(state, friendly.q, friendly.r) ?? tile, tile) <= 2).length;
      const threat = state.units.some((enemy) => enemy.owner !== civ.id && enemy.q === tile.q && enemy.r === tile.r &&
        (enemy.owner === -1 || !!civ.diplomacy[enemy.owner]?.war)) ? 5 : 0;
      return { tile, reason, score: value - distance * 1.25 - Math.max(0, nearbyCommitment - 2) * 5 + threat, distance };
    }).sort((a, b) => b.score - a.score || a.distance - b.distance || a.tile.q - b.tile.q || a.tile.r - b.tile.r);
    const objective = scoredObjectives.find(({ tile }) => !!findPath(state, unit, tile.q, tile.r) ||
      !!findPathToAdjacent(state, unit, tile.q, tile.r));
    if (objective && moveAndAttack(state, unit, objective.tile.q, objective.tile.r, traceDecision)) {
      traceDecision?.(objective.reason ?? 'war-objective-before-camp', { q: objective.tile.q, r: objective.tile.r });
      return;
    }
  }

  // Clear barbarian camps near our territory.
  const camp = nearestBarbCamp(state, civ, unit, here);
  if (camp) {
    const d = tileDistance(here, camp);
    if (d <= 8) {
      traceDecision?.('camp-target-selected', { q: camp.q, r: camp.r });
      if (d <= 1 && unit.moves > 0) {
        if (!moveAlongPath(state, unit, [camp])) traceDecision?.('camp-entry-no-progress', { q: camp.q, r: camp.r });
        return;
      }
      const path = findPath(state, unit, camp.q, camp.r) ?? findPathToAdjacent(state, unit, camp.q, camp.r);
      if (path) {
        if (!moveAlongPath(state, unit, path.tiles)) traceDecision?.('camp-approach-no-progress', { q: camp.q, r: camp.r });
      } else traceDecision?.('camp-path-disappeared', { q: camp.q, r: camp.r });
      return;
    }
  }

  // Garrison undefended cities.
  const nearest = nearestOwnCity(state, civ, here, unit);
  if (nearest) {
    const nt = getTile(state, nearest.q, nearest.r);
    if (nt) {
      const defenders = state.units.filter((u) => u.owner === civ.id && isMilitary(u) && tileDistance(getTile(state, u.q, u.r)!, nt) <= 1).length;
      const hasAnotherFieldUnit = militaryUnits(state, civ).some((candidate) => candidate.id !== unit.id);
      if (defenders === 0 && hasAnotherFieldUnit && tileDistance(here, nt) > 0) {
        if (!moveTowardOwnCity(state, unit, nearest)) {
          traceDecision?.('garrison-nearest-city-no-progress', { q: nearest.q, r: nearest.r });
        }
        return;
      }
    }
  }
  // Otherwise explore.
  const target = nearestUnexplored(state, civ, unit, here, 16);
  if (target) {
    if (!moveToward(state, unit, target.q, target.r)) traceDecision?.('explore-target-no-progress', { q: target.q, r: target.r });
    return;
  }
  if (nearest) {
    const nt = getTile(state, nearest.q, nearest.r);
    if (nt && tileDistance(here, nt) > 1) {
      if (!moveTowardOwnCity(state, unit, nearest)) {
        traceDecision?.('fallback-nearest-city-no-progress', { q: nearest.q, r: nearest.r });
      }
      return;
    }
  }
  if (unit.type === 'toa' && (aiToaDefense(state, civ, unit) || aiToaClearFeature(state, civ, unit))) return;
  unit.fortified = 1;
  unit.moves = 0;
}

function aiUnit(state: GameState, civ: Civ, unit: Unit, traceDecision?: AIUnitDecisionTrace): void {
  if (unit.escortedBy !== undefined) {
    // Escorted Settlers still need their civilian founding action when an
    // escort reaches a legal site.
    if (unit.type === 'settler' && canFoundCity(state, unit.owner, unit.q, unit.r).ok) foundCityWithUnit(state, unit);
    return;
  }
  if (!unit || unit.hp <= 0 || unit.moves <= 0) return;
  if (unit.type === 'greatAdmiral' && unit.greatPersonId) {
    const person = GREAT_PERSON_BY_ID[unit.greatPersonId];
    if (person?.retireNavalUnitPromotion || person?.retireUnitPromotion) {
      const target = greatAdmiralPromotionTargets(state, unit).sort((a, b) => {
        const aDef = UNIT_BY_ID[a.type];
        const bDef = UNIT_BY_ID[b.type];
        return ((bDef?.strength ?? 0) + (bDef?.rangedStrength ?? 0) + b.level) -
          ((aDef?.strength ?? 0) + (aDef?.rangedStrength ?? 0) + a.level);
      })[0];
      const promotionId = target && promotionsForFreeLevel(target)[0];
      if (target && promotionId) retireGreatAdmiralForPromotion(state, unit, target.id, promotionId);
      else { unit.moves = 0; unit.movedThisTurn = true; }
    } else if (person?.retireCityStateEnvoyTakeover) {
      const target = greatAdmiralCityStateTakeoverTargets(state, unit).sort((a, b) => {
        const pressure = (cityStateId: number) => state.civs.reduce((highest, player) =>
          player.id === civ.id || player.isCityState || !player.alive ? highest : Math.max(highest, player.envoysSent[cityStateId] ?? 0), 0);
        return pressure(b.id) - pressure(a.id);
      })[0];
      if (target) retireGreatAdmiralToCityState(state, unit, target.id);
      else { unit.moves = 0; unit.movedThisTurn = true; }
    } else if (person?.retireToFleet || person?.retireToArmada) {
      const target = greatAdmiralFormationTargets(state, unit).sort((a, b) => {
        const aDef = UNIT_BY_ID[a.type];
        const bDef = UNIT_BY_ID[b.type];
        return ((bDef?.strength ?? 0) + (bDef?.rangedStrength ?? 0) + b.hp / 10) -
          ((aDef?.strength ?? 0) + (aDef?.rangedStrength ?? 0) + a.hp / 10);
      })[0];
      if (target) retireGreatAdmiralToFleet(state, unit, target.id);
      else { unit.moves = 0; unit.movedThisTurn = true; }
    } else if (canActivateGreatPersonUnit(state, unit)) activateGreatPersonUnit(state, unit);
    else { unit.moves = 0; unit.movedThisTurn = true; }
    return;
  }
  if (unit.type === 'archaeologist') {
    if (canExcavateAntiquitySite(state, unit)) {
      excavateAntiquitySite(state, unit);
      return;
    }
    const museumCity = unit.archaeologistMuseumCityId === undefined ? undefined : state.cities.find((city) => city.id === unit.archaeologistMuseumCityId);
    const capacity = museumCity ? archaeologicalMuseumCapacity(state, museumCity) : 0;
    const artifacts = museumCity ? (state.greatWorks ?? []).filter((work) => work.ownerId === civ.id && work.cityId === museumCity.id && work.type === 'artifact').length : 0;
    const here = getTile(state, unit.q, unit.r);
    const site = capacity > artifacts ? state.tiles.filter((tile) => tile.antiquitySite &&
      (tile.antiquitySite.kind === 'shipwreck'
        ? gameHasExpansion(state, 'riseAndFall') && civ.civics.includes('culturalHeritage')
        : civ.civics.includes('naturalHistory')))
      .sort((a, b) => tileDistance(here ?? a, a) - tileDistance(here ?? b, b))
      .find((tile) => !!findPath(state, unit, tile.q, tile.r)) : undefined;
    if (site && moveToward(state, unit, site.q, site.r)) return;
    unit.moves = 0;
    unit.movedThisTurn = true;
    return;
  }
  if (unit.type === 'naturalist') {
    aiNaturalist(state, unit);
    return;
  }
  if (unit.type === 'rockBand') {
    aiRockBand(state, civ, unit);
    return;
  }
  if (unit.type === 'greatGeneral' && unit.greatPersonId) {
    const person = GREAT_PERSON_BY_ID[unit.greatPersonId];
    if (person?.retireOneUnitCombatStrength) {
      const target = greatGeneralCombatStrengthTargets(state, unit).sort((a, b) => {
        const aDef = UNIT_BY_ID[a.type];
        const bDef = UNIT_BY_ID[b.type];
        return Math.max(bDef?.strength ?? 0, bDef?.rangedStrength ?? 0, bDef?.bombardStrength ?? 0) -
          Math.max(aDef?.strength ?? 0, aDef?.rangedStrength ?? 0, aDef?.bombardStrength ?? 0);
      })[0];
      if (target) retireGreatGeneralForCombatStrength(state, unit, target.id);
      else {
        const hereTile = getTile(state, unit.q, unit.r);
        const nearbyTarget = state.units.filter((candidate) => candidate.owner === civ.id &&
          UNIT_BY_ID[candidate.type]?.domain === 'land' &&
          UNIT_BY_ID[candidate.type]?.class !== 'support' &&
          !!(UNIT_BY_ID[candidate.type]?.strength || UNIT_BY_ID[candidate.type]?.rangedStrength || UNIT_BY_ID[candidate.type]?.bombardStrength))
          .sort((a, b) => {
            const tileA = getTile(state, a.q, a.r);
            const tileB = getTile(state, b.q, b.r);
            return (hereTile && tileA ? tileDistance(hereTile, tileA) : 999) -
              (hereTile && tileB ? tileDistance(hereTile, tileB) : 999);
          })[0];
        if (nearbyTarget) moveToward(state, unit, nearbyTarget.q, nearbyTarget.r);
        else { unit.moves = 0; unit.movedThisTurn = true; }
      }
      return;
    }
    if (person?.retireNearbyEnemyUnitDamage && !canActivateGreatPersonUnit(state, unit)) {
      const hereTile = getTile(state, unit.q, unit.r);
      const target = state.units.filter((candidate) => candidate.owner !== civ.id &&
        (candidate.owner === -1 || isAtWar(state, civ.id, candidate.owner)) &&
        !!(UNIT_BY_ID[candidate.type]?.strength || UNIT_BY_ID[candidate.type]?.rangedStrength || UNIT_BY_ID[candidate.type]?.bombardStrength))
        .sort((a, b) => {
          const tileA = getTile(state, a.q, a.r);
          const tileB = getTile(state, b.q, b.r);
          return (hereTile && tileA ? tileDistance(hereTile, tileA) : 999) -
            (hereTile && tileB ? tileDistance(hereTile, tileB) : 999);
        })[0];
      if (target) moveToward(state, unit, target.q, target.r);
      else { unit.moves = 0; unit.movedThisTurn = true; }
      return;
    }
    if (person?.retireUnitPromotion) {
      const target = greatGeneralPromotionTargets(state, unit).sort((a, b) => {
        const aDef = UNIT_BY_ID[a.type];
        const bDef = UNIT_BY_ID[b.type];
        return ((bDef?.strength ?? 0) + (bDef?.rangedStrength ?? 0) + b.level) -
          ((aDef?.strength ?? 0) + (aDef?.rangedStrength ?? 0) + a.level);
      })[0];
      const promotionId = target && promotionsForFreeLevel(target)[0];
      if (target && promotionId) retireGreatGeneralForPromotion(state, unit, target.id, promotionId);
      else { unit.moves = 0; unit.movedThisTurn = true; }
      return;
    }
    if (person && (person.retireRelic || person.retireFreeUnit || person.retireConvertBarbarians || person.retireMods || person.retireEnvoys ||
        person.retireNearbyUnitActions || person.retireNearbyUnitClassCombatStrength || person.retireNearbyDistrictDefenseBonus ||
        person.retireNearbyEnemyUnitDamage || person.retireStrongestAvailableUnit || person.retireTraderInNearestCity)) {
      if (canActivateGreatPersonUnit(state, unit)) activateGreatPersonUnit(state, unit);
      else { unit.moves = 0; unit.movedThisTurn = true; }
      return;
    }
    if (person?.retireToFormationSize) {
      const target = greatGeneralFormationTargets(state, unit).sort((a, b) => {
        const aDef = UNIT_BY_ID[a.type];
        const bDef = UNIT_BY_ID[b.type];
        return ((bDef?.strength ?? 0) + (bDef?.rangedStrength ?? 0) + b.hp / 10) -
          ((aDef?.strength ?? 0) + (aDef?.rangedStrength ?? 0) + a.hp / 10);
      })[0];
      if (target) retireGreatGeneralToFormation(state, unit, target.id);
      else { unit.moves = 0; unit.movedThisTurn = true; }
      return;
    }
    if (canActivateGreatWorkUnit(state, unit)) {
      activateGreatWorkUnit(state, unit);
      return;
    }
    const here = getTile(state, unit.q, unit.r);
    const targets = greatWorkActivationTargets(state, unit)
      .sort((a, b) => tileDistance(here ?? a, a) - tileDistance(here ?? b, b));
    if (targets[0]) moveToward(state, unit, targets[0].q, targets[0].r);
    else { unit.moves = 0; unit.movedThisTurn = true; }
    return;
  }
  if ((unit.type === 'greatEngineer' || unit.type === 'greatScientist' || unit.type === 'greatMerchant') && unit.greatPersonId) {
    const person = GREAT_PERSON_BY_ID[unit.greatPersonId];
    if (canActivateGreatPersonUnit(state, unit)) {
      activateGreatPersonUnit(state, unit);
      return;
    }
    if (!person || !person.activationDistrict && !person.activationTerrainAdjacency) { unit.moves = 0; unit.movedThisTurn = true; return; }
    const here = getTile(state, unit.q, unit.r);
    const targets = greatPersonActivationTargets(state, civ.id, person);
    targets.sort((a, b) => tileDistance(here ?? a, a) - tileDistance(here ?? b, b));
    if (targets[0]) {
      if (tileDistance(here ?? targets[0], targets[0]) === 0) activateGreatPersonUnit(state, unit);
      else moveToward(state, unit, targets[0].q, targets[0].r);
    } else { unit.moves = 0; unit.movedThisTurn = true; }
    return;
  }
  if (unit.type === 'greatProphet') {
    const here = getTile(state, unit.q, unit.r);
    const atSite = !!here && here.owner === civ.id && (here.wonder === 'stonehenge' || !!here.district?.complete &&
      (here.district.type === 'holySite' || DISTRICT_BY_ID[here.district.type]?.replaces === 'holySite'));
    if (atSite) {
      const additional = (['founder', 'worship', 'enhancer'] as const).flatMap((kind) => availableBeliefs(state, kind))[0];
      const follower = availableBeliefs(state, 'follower')[0];
      const result = foundReligionWithProphet(state, unit, availableReligionNames(state)[0] ?? '', [additional, follower].filter(Boolean));
      if (result.ok) return;
    }
    const sites = state.tiles.filter((tile) => tile.owner === civ.id &&
      (tile.wonder === 'stonehenge' || !!tile.district?.complete &&
        (tile.district.type === 'holySite' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'holySite')) &&
      tile.cityId !== undefined && state.cities.some((city) => city.id === tile.cityId && city.owner === civ.id));
    sites.sort((a, b) => (here ? tileDistance(here, a) : 0) - (here ? tileDistance(here, b) : 0));
    if (sites[0]) moveToward(state, unit, sites[0].q, sites[0].r);
    else { unit.moves = 0; unit.movedThisTurn = true; }
    return;
  }
  const evangelizeOptions = evangelizeBeliefOptions(state, unit);
  if (evangelizeOptions.length > 0) {
    evangelizeBelief(state, unit, evangelizeOptions[0]);
    return;
  }
  const shouldLaunchInquisition = state.cities.some((city) => city.owner === civ.id &&
    Object.entries(city.pressure).some(([id, pressure]) => id !== String(civ.religion) && id !== 'atheism' && pressure > 0));
  if (unit.type === 'apostle' && shouldLaunchInquisition && canLaunchInquisition(state, unit)) {
    launchInquisition(state, unit);
    return;
  }
  if (canCondemnHeretic(state, unit)) {
    condemnHeretic(state, unit);
    return;
  }
  const religiousTargets = state.units.filter((target) => canTheologicalCombat(state, unit, target));
  const theologicalTarget = religiousTargets.sort((a, b) => {
    const aPrediction = theologicalCombatPrediction(state, unit, a);
    const bPrediction = theologicalCombatPrediction(state, unit, b);
    return (bPrediction.estimatedDamage - bPrediction.estimatedRetaliation) -
      (aPrediction.estimatedDamage - aPrediction.estimatedRetaliation);
  })[0];
  if (theologicalTarget) {
    resolveTheologicalCombat(state, unit, theologicalTarget);
    return;
  }
  // Use the same game-speed-aware eligibility gate as the human action.
  const promos = availablePromotions(state, unit);
  if (promos.length > 0) promoteUnit(state, unit, promos[0]);
  if (['greatWriter', 'greatArtist', 'greatMusician'].includes(unit.type)) {
    if (canActivateGreatWorkUnit(state, unit)) activateGreatWorkUnit(state, unit);
    else {
      const currentTile = getTile(state, unit.q, unit.r);
      const target = greatWorkActivationTargets(state, unit).sort((a, b) =>
        tileDistance(currentTile ?? a, a) - tileDistance(currentTile ?? b, b))[0];
      if (target) moveToward(state, unit, target.q, target.r);
      else { unit.moves = 0; unit.movedThisTurn = true; }
    }
    return;
  }
  const def = UNIT_BY_ID[unit.type];
  if (!def) return;
  if (def.class === 'settler') aiSettler(state, civ, unit, traceDecision);
  else if (def.class === 'builder') {
    if (canUseRoyalSociety(state, unit)) useRoyalSociety(state, unit);
    else aiBuilder(state, civ, unit, traceDecision);
  }
  else if (def.class === 'trader') aiTrader(state, civ, unit);
  else if (unit.type === 'guru') aiGuru(state, unit);
  else if (unit.type === 'inquisitor') aiInquisitor(state, unit);
  else if (def.class === 'missionary') aiMissionary(state, civ, unit);
  else if (def.class === 'scout') aiScout(state, civ, unit);
  else if (unit.type === 'militaryEngineer') aiMilitaryEngineer(state, civ, unit);
  else if (unit.type === 'observationBalloon' || unit.type === 'drone') aiSiegeSupport(state, unit);
  else if (def.class === 'support') { unit.moves = 0; unit.movedThisTurn = true; }
  else {
    aiMilitary(state, civ, unit, traceDecision);
    // The regular military planner acts first; if the Toa still has movement,
    // it may spend its unique charge to fortify a threatened hill position.
    if (unit.type === 'toa' && (aiToaDefense(state, civ, unit) || aiToaClearFeature(state, civ, unit))) return;
  }
}

function aiMilitaryEngineer(state: GameState, civ: Civ, unit: Unit): void {
  const here = getTile(state, unit.q, unit.r);
  if (!here) { unit.moves = 0; return; }
  const linked = (tile: Tile) => tileNeighbors(state, tile).some((neighbor) => neighbor.road && !neighbor.roadPillaged);
  if (here.owner === civ.id && (here.road || linked(here)) && canBuildRailroad(state, unit)) {
    buildMilitaryRoute(state, unit, true);
    return;
  }
  if (here.owner === civ.id && !here.road && linked(here) && canBuildMilitaryRoad(state, unit)) {
    buildMilitaryRoute(state, unit, false);
    return;
  }
  const canExtendRoad = civ.techs.includes('militaryEngineering') && (unit.charges ?? 0) > 0;
  const hasRailResources = gameHasExpansion(state, 'gatheringStorm')
    ? (civ.strategicStockpile.iron ?? 0) >= 1 && (civ.strategicStockpile.coal ?? 0) >= 1
    : strategicResourceAccessCount(state, civ, 'iron') >= 1 && strategicResourceAccessCount(state, civ, 'coal') >= 1;
  const canExtendRailroad = civ.techs.includes('steamPower') && hasRailResources;
  const targets = state.tiles.filter((tile) => tile.owner === civ.id && (
    canExtendRailroad && tile.road && !tile.roadPillaged && tile.roadTier !== 'railroad' ||
    canExtendRoad && !tile.road && linked(tile)
  )).sort((a, b) => tileDistance(here, a) - tileDistance(here, b));
  const target = targets.find((tile) => tileDistance(here, tile) > 0 && !!findPath(state, unit, tile.q, tile.r));
  if (target && moveToward(state, unit, target.q, target.r)) return;
  if (gameHasExpansion(state, 'gatheringStorm') && civ.techs.includes('chemistry') && (unit.charges ?? 0) > 0) {
    const mountainTargets = state.tiles.filter((mountain) =>
      mountain.terrain === 'mountain' && (mountain.owner === undefined || mountain.owner === civ.id) &&
      !mountain.improvement && !mountain.district && !mountain.wonder && !mountain.naturalWonder &&
      mountain.nationalParkId === undefined && !state.cities.some((city) => city.q === mountain.q && city.r === mountain.r));
    const activePortals = state.tiles.filter((portal) =>
      ['qhapaqNan', 'mountainTunnel'].includes(portal.improvement ?? '') && !portal.improvementPillaged &&
      (portal.owner ?? portal.improvementOwner) === civ.id);
    const tunnelSites = mountainTargets.flatMap((mountain) => {
      const joinsNetwork = activePortals.some((portal) => mountainsShareRange(state, mountain, portal));
      const canBecomePair = mountainTargets.some((other) => mountainsShareRange(state, mountain, other) &&
        tileNeighbors(state, other).some((approach) => (approach.owner === undefined || approach.owner === civ.id) &&
          approach.terrain !== 'mountain'));
      if (!joinsNetwork && !canBecomePair) return [];
      return tileNeighbors(state, mountain)
        .filter((approach) => (approach.owner === undefined || approach.owner === civ.id) && approach.terrain !== 'mountain' &&
          !!findPath(state, unit, approach.q, approach.r))
        .map((approach) => ({ mountain, approach, joinsNetwork, distance: tileDistance(here, approach) }));
    }).sort((a, b) => Number(b.joinsNetwork) - Number(a.joinsNetwork) || a.distance - b.distance);
    const site = tunnelSites[0];
    if (site) {
      if (site.distance === 0) {
        if (validImprovementsForTile(state, unit, site.mountain).some((imp) => imp.id === 'mountainTunnel')) {
          buildImprovement(state, unit, 'mountainTunnel', { q: site.mountain.q, r: site.mountain.r });
          return;
        }
      } else if (moveToward(state, unit, site.approach.q, site.approach.r)) return;
    }
  }
  unit.moves = 0;
}

export function resourceTradeNeeds(state: GameState, civ: Civ): { resourceId: string; amount: number }[] {
  const needs = new Map<string, number>();
  const futureUniqueUnits = uniqueMilitaryUnitsRelevantSoon(state, civ);
  const uniqueResourcePriority = new Map<string, number>();
  for (const unit of futureUniqueUnits) {
    if (!unit.resource) continue;
    const techSteps = unit.tech && !civ.techs.includes(unit.tech)
      ? techRoute(state, civ, unit.tech)?.length : 0;
    const civicSteps = unit.civic && !civ.civics.includes(unit.civic)
      ? civicRoute(state, civ, unit.civic)?.length : 0;
    if (techSteps === undefined || civicSteps === undefined) continue;
    const researchDistance = techSteps + civicSteps;
    const eraDistance = Math.max(0, eraIndex(unit.era) - eraIndex(civ.era));
    const alreadyFielded = state.units.some((owned) => owned.owner === civ.id && owned.type === unit.id);
    const alreadyQueued = state.cities.some((city) => city.owner === civ.id && city.production.some((item) =>
      item.kind === 'unit' && item.id === unit.id));
    // Give the empire's own resource-gated Unique Unit first claim on a
    // diplomatic import. The score is derived only from declared unit data,
    // unlock distance, the selected strategic goal, and actual deployment;
    // it applies uniformly to every civilization and leader.
    const priority = 100 + (civ.aiVictoryGoal === 'domination' ? 20 : 0) -
      researchDistance * 7 - eraDistance * 18 - (alreadyQueued ? 28 : 0) - (alreadyFielded ? 40 : 0);
    uniqueResourcePriority.set(unit.resource, Math.max(uniqueResourcePriority.get(unit.resource) ?? -Infinity, priority));
  }
  for (const unit of [...availableUnitsForCiv(state, civ), ...futureUniqueUnits]) {
    if (!unit.resource || RESOURCE_BY_ID[unit.resource]?.kind !== 'strategic') continue;
    if (gameHasExpansion(state, 'gatheringStorm')) {
      const stock = civ.strategicStockpile[unit.resource] ?? 0;
      const target = strategicResourceTargetForUnit(state, civ, unit);
      if (stock < target) needs.set(unit.resource,
        Math.max(needs.get(unit.resource) ?? 0, Math.ceil(target - stock)));
    } else {
      const access = strategicResourceAccessCount(state, civ, unit.resource);
      const target = strategicResourceTargetForUnit(state, civ, unit);
      if (access < target) needs.set(unit.resource,
        Math.max(needs.get(unit.resource) ?? 0, target - access));
    }
  }
  const cities = state.cities.filter((city) => city.owner === civ.id);
  const amenityDeficits = cities.map((city) => {
    const stats = cityStats(state, city);
    return Math.max(0, stats.amenitiesNeeded - stats.amenities);
  }).filter((deficit) => deficit > 0);
  const amenityShortfall = amenityDeficits.reduce((sum, deficit) => sum + deficit, 0);
  if (amenityShortfall > 0) {
    const held = ownedLuxuryCopies(state, civ.id);
    for (const deal of state.luxuryResourceDeals ?? []) {
      if (deal.buyerId === civ.id && deal.turnsRemaining > 0) held.set(deal.resourceId, (held.get(deal.resourceId) ?? 0) + 1);
    }
    // One distinct Luxury type serves at most four cities at once (six for
    // Aztec-owned copies). Asking for every missing type turns a local Amenity
    // gap into dozens of pointless offers. Estimate only enough types to cover
    // the current city deficits, with city-count-aware coverage.
    const citiesCoveredPerLuxury = Math.min(civ.civ === 'aztec' ? 6 : 4, amenityDeficits.length);
    let luxuryTypesNeeded = citiesCoveredPerLuxury > 0 ? Math.ceil(amenityShortfall / citiesCoveredPerLuxury) : 0;
    for (const resource of Object.values(RESOURCE_BY_ID)) {
      if (luxuryTypesNeeded > 0 && resource.kind === 'luxury' && !held.has(resource.id) &&
          !state.luxuryResourceDeals?.some((deal) => deal.buyerId === civ.id && deal.resourceId === resource.id && deal.turnsRemaining > 0)) {
        needs.set(resource.id, 1);
        luxuryTypesNeeded--;
      }
    }
  }
  return [...needs].map(([resourceId, amount]) => ({ resourceId, amount }))
    .sort((a, b) => (uniqueResourcePriority.get(b.resourceId) ?? 0) - (uniqueResourcePriority.get(a.resourceId) ?? 0) ||
      b.amount - a.amount || a.resourceId.localeCompare(b.resourceId));
}

export function resourceTradeNeed(state: GameState, civ: Civ): { resourceId: string; amount: number } | undefined {
  return resourceTradeNeeds(state, civ)[0];
}

/** Return only the surplus the seller can safely transfer after protecting its own demand. */
function aiSellableResourceAmount(state: GameState, seller: Civ, resourceId: string,
  sellerNeeds?: { resourceId: string; amount: number }[]): number {
  const resource = RESOURCE_BY_ID[resourceId];
  if (!resource) return 0;
  const needs = sellerNeeds ?? resourceTradeNeeds(state, seller);
  if (resource.kind === 'luxury') return needs
    .some((need) => need.resourceId === resourceId) ? 0 : 1;
  if (resource.kind !== 'strategic') return 0;
  const demandedUnits = availableUnitsForCiv(state, seller).filter((unit) => unit.resource === resourceId);
  if (gameHasExpansion(state, 'gatheringStorm')) {
    const currentAmount = seller.strategicStockpile[resourceId] ?? 0;
    const unitReserve = demandedUnits.length
      ? Math.max(10, ...demandedUnits.map((unit) => (unit.resourceCost ?? 1) * 2))
      : 0;
    const futureNeed = needs.find((need) => need.resourceId === resourceId)?.amount ?? 0;
    const futureNeedReserve = futureNeed > 0 ? currentAmount + futureNeed : 0;
    return Math.max(0, currentAmount - Math.max(unitReserve, futureNeedReserve));
  }
  const currentAmount = strategicResourceAccessCount(state, seller, resourceId);
  const unitReserve = demandedUnits.reduce((maximum, unit) =>
    Math.max(maximum, strategicResourceTargetForUnit(state, seller, unit)), 0);
  const futureNeed = needs.find((need) => need.resourceId === resourceId)?.amount ?? 0;
  const futureNeedReserve = futureNeed > 0 ? currentAmount + futureNeed : 0;
  return Math.max(0, currentAmount - Math.max(unitReserve, futureNeedReserve));
}

function aiDiplomacy(state: GameState, civ: Civ, observeTrade?: AITradeObserver, observePeace?: AIPeaceObserver): void {
  const conquestIntent = civ.aiVictoryGoal === 'domination';
  const requiredCapitalOwners = new Set(conquestIntent
    ? state.cities.filter((city) => city.originalCapital && city.owner !== civ.id &&
      !getCiv(state, city.originalOwner)?.isCityState)
      .map((city) => city.owner)
      .filter((ownerId) => {
        const owner = getCiv(state, ownerId);
        return !!owner?.alive && !owner.isCityState && owner.id !== civ.id;
      })
    : []);
  const majors = state.civs.filter((c) => !c.isCityState && c.alive && c.id !== civ.id)
    .sort((a, b) => Number(requiredCapitalOwners.has(b.id)) - Number(requiredCapitalOwners.has(a.id)) || a.id - b.id);
  const agendaYieldCache = new Map<number, ReturnType<typeof civYields>>();
  const tradeNeedsCache = new Map<number, { resourceId: string; amount: number }[]>();
  const tradeNeedsFor = (candidate: Civ) => {
    const cached = tradeNeedsCache.get(candidate.id);
    if (cached) return cached;
    const needs = resourceTradeNeeds(state, candidate);
    tradeNeedsCache.set(candidate.id, needs);
    return needs;
  };
  const rallyCode = civ.flags[AI_WAR_RALLY_TARGET_FLAG];
  if (rallyCode !== undefined) {
    const targetId = rallyCode - 1;
    const target = state.civs.find((candidate) => candidate.id === targetId);
    const relation = civ.diplomacy[targetId];
    const started = civ.flags[AI_WAR_RALLY_STARTED_FLAG] ?? state.turn;
    const rallyTimeout = civ.aiVictoryGoal === 'domination' ? 36 : 12;
    if (!target?.alive || !relation?.met || relation.war || relation.friendship ||
        (relation.peaceTurns ?? 0) > 0 || state.turn - started > rallyTimeout ||
        Object.values(civ.diplomacy).some((entry) => entry.war)) clearAIWarRally(civ);
  }
  // Combat strength is unchanged during this diplomacy pass, so calculate it
  // once per pair instead of repeating full unit scans for every prospective
  // declaration and every active opponent.
  const strengthAgainstMajor = new Map(majors.map((other) =>
    [other.id, militaryStrength(state, civ, other.id)] as const));
  const majorStrengthAgainstUs = new Map(majors.map((other) =>
    [other.id, militaryStrength(state, other, civ.id)] as const));
  let wars = 0;
  let combinedEnemyStrength = 0;
  for (const other of majors) {
    if (!civ.diplomacy[other.id]?.war) continue;
    wars++;
    combinedEnemyStrength += majorStrengthAgainstUs.get(other.id) ?? 0;
  }
  let magnificenceLuxuryDealMade = false;
  const declarePreparedWar = (other: Civ, type: WarDeclarationType): boolean => {
    if (!aiWarFrontReady(state, civ, other.id)) {
      if (civ.flags[AI_WAR_RALLY_TARGET_FLAG] !== other.id + 1) {
        civ.flags[AI_WAR_RALLY_TARGET_FLAG] = other.id + 1;
        civ.flags[AI_WAR_RALLY_STARTED_FLAG] = state.turn;
      }
      return false;
    }
    clearAIWarRally(civ);
    const declared = declareWar(state, civ.id, other.id, type);
    if (declared) {
      wars++;
      combinedEnemyStrength += majorStrengthAgainstUs.get(other.id) ?? 0;
    }
    return declared;
  };
  for (const other of majors) {
    const d = civ.diplomacy[other.id];
    if (!d?.met) continue;
    // Use the actual pair's Combat Strength modifiers. Diplomatic Visibility
    // comes from Printing, Spies, Trade Routes, and (for Mongolia) Trading
    // Posts, so diplomacy must account for those bonuses before choosing war.
    const myStrength = strengthAgainstMajor.get(other.id) ?? 0;
    // Leave first contact with a human for the player's greeting choice; AI–AI
    // introductions can still complete automatically.
    if (!d.greeted && !d.war && !other.isHuman) greetCiv(state, civ.id, other.id);
    if (d.war) {
      // Keep strategic-resource shortages visible in diagnostics during war.
      // They cannot be traded in this state, but separating a war-blocked
      // surplus from genuinely absent stock prevents natural-game telemetry
      // from mislabeling every unavailable deal as "no stock".
      if (d.greeted) {
        const wartimeTradeDirections = [
          { buyer: civ, seller: other, needs: tradeNeedsFor(civ), sellerNeeds: tradeNeedsFor(other) },
          { buyer: other, seller: civ, needs: tradeNeedsFor(other), sellerNeeds: tradeNeedsFor(civ) },
        ];
        for (const direction of wartimeTradeDirections) {
          for (const need of direction.needs) {
            const resource = RESOURCE_BY_ID[need.resourceId];
            if (resource?.kind !== 'strategic') continue;
            const available = tradeableResourceOptions(state, direction.seller.id)
              .find((entry) => entry.resourceId === need.resourceId && entry.available > 0);
            const sellable = available
              ? aiSellableResourceAmount(state, direction.seller, need.resourceId, direction.sellerNeeds)
              : 0;
            observeTrade?.(state, civ, { buyerId: direction.buyer.id, sellerId: direction.seller.id,
              resourceId: need.resourceId, amount: need.amount, kind: 'strategic',
              outcome: sellable > 0 ? 'blocked-by-war' : available ? 'reserved-for-own-demand' : 'no-stock' });
          }
        }
      }
      if (d.peaceOfferPending && d.peaceOfferTerms?.toCivId === civ.id && !other.isHuman) {
        const terms = d.peaceOfferTerms;
        const offererGoldBefore = other.gold;
        const recipientGoldBefore = civ.gold;
        const outcome = resolveAIPeaceOffer(state, civ.id, other.id);
        observePeace?.(state, civ, { offererId: other.id, recipientId: civ.id, outcome, terms,
          balances: { offererBefore: offererGoldBefore, recipientBefore: recipientGoldBefore,
            offererAfter: other.gold, recipientAfter: civ.gold } });
        if (outcome === 'accepted') {
          wars--;
          combinedEnemyStrength -= majorStrengthAgainstUs.get(other.id) ?? 0;
        }
        // Resolve one incoming offer before considering a counteroffer from
        // this civilization on the same AI turn.
        continue;
      }
      if (d.warTurns >= 6) {
        const rng = new RNG(state.rngState);
        const otherStrength = majorStrengthAgainstUs.get(other.id) ?? 0;
        const losingThreshold = civ.aiVictoryGoal === 'domination' ? 0.65 : 0.9;
        const losing = myStrength < otherStrength * losingThreshold;
        const roll = rng.next();
        state.rngState = rng.state;
        const enemyCities = state.cities.filter((city) => city.owner === other.id);
        const hasFrontPressure = militaryUnits(state, civ).some((unit) => enemyCities.some((city) =>
          hexDistance(unit.q, unit.r, city.q, city.r) <= 3));
        const hasCapturedCity = state.cities.some((city) => city.owner === civ.id && city.originalOwner === other.id);
        // Do not abandon an active offensive merely because a random roll
        // fired early. Keep the low-probability diplomatic exit for long
        // stalemates, while losses or an overlong war still trigger peace.
        const randomStalematePeace = d.warTurns >= 12 && roll < 0.08 && !hasFrontPressure && !hasCapturedCity;
        if (losing || randomStalematePeace || d.warTurns > 20) {
          if (other.isHuman) {
            if (canMakePeace(state, civ.id, other.id)) {
              const humanView = ensureDiplomacy(other, civ.id);
              const returnCity = losing
                ? state.cities.find((city) => city.owner === civ.id && !city.isCapital && city.originalOwner === other.id &&
                  !(civ.aiVictoryGoal === 'domination' && city.originalCapital &&
                    !getCiv(state, city.originalOwner)?.isCityState) &&
                  state.cities.filter((owned) => owned.owner === civ.id).length > 1)
                : undefined;
              const goldFromRecipient = losing ? 0 : Math.min(Math.floor(other.gold), d.warTurns * 10);
              if (!humanView.peaceOfferPending && (d.peaceOfferDeclinedUntilTurn ?? 0) <= state.turn &&
                  !shouldContinueDominationWar(state, civ.id, other.id, losing, returnCity?.id, goldFromRecipient)) {
                d.peaceOfferPending = true;
                humanView.peaceOfferPending = true;
                const peaceOfferTerms = {
                  fromCivId: civ.id,
                  toCivId: other.id,
                  goldFromOfferer: losing ? Math.min(Math.floor(civ.gold), d.warTurns * 10) : 0,
                  goldFromRecipient,
                  cityFromOffererId: returnCity?.id,
                };
                d.peaceOfferTerms = peaceOfferTerms;
                humanView.peaceOfferTerms = peaceOfferTerms;
                state.notifications.push({
                  id: state.nextNotificationId++, turn: state.turn, civ: other.id,
                  text: `${civ.leader} offers peace. Review the offer in Diplomacy; the war remains active until you accept.`,
                  type: 'diplo',
                });
              }
            }
          } else {
            const offered = createAIPeaceOffer(state, civ.id, other.id, losing, (reason) => {
              observePeace?.(state, civ, { offererId: civ.id, recipientId: other.id, outcome: 'blocked', reason });
            });
            if (offered) {
              observePeace?.(state, civ, { offererId: civ.id, recipientId: other.id,
                outcome: 'offered', terms: d.peaceOfferTerms });
            }
          }
        }
      }
      continue;
    }
    if (d.peaceTurns > 0 || (d.aiWarCooldownUntilTurn ?? 0) > state.turn) continue;

    // A civilization that has formally met the player should occasionally
    // initiate a concrete, reviewable diplomatic proposal. Open Borders is a
    // low-stakes first agreement in Civ VI; offer it after both sides reach
    // Early Empire, and respect the normal decline cooldown so it cannot spam.
    if (other.isHuman && d.greeted && d.attitude >= 0 &&
        civ.civics.includes('earlyEmpire') && other.civics.includes('earlyEmpire') &&
        !d.openBorders && !d.tradeOfferPending &&
        (d.tradeOfferDeclinedUntilTurn ?? 0) <= state.turn) {
      const offer: TradeTableOffer = { aiGrantsOpenBorders: true, goldPerTurnFromAI: 1 };
      const humanView = ensureDiplomacy(other, civ.id);
      d.tradeOfferPending = offer;
      humanView.tradeOfferPending = offer;
      state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: other.id,
        text: `${civ.leader} offers Open Borders and 1 Gold per turn. Review the proposal in Diplomacy.`, type: 'diplo' });
      continue;
    }

    // Expansion access is a real diplomatic need: when a Settler has already
    // failed to find a legal route, consider Open Borders with the specific
    // civilization whose owned tiles surround it. AI partners can agree to a
    // reciprocal opening when relations allow it; a human receives a normal
    // trade-table offer and keeps the decision.
    const strandedSettlers = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'settler' &&
      unit.aiSettleRetryTurn !== undefined);
    const blocksSettlers = strandedSettlers.some((unit) => state.tiles.some((tile) => tile.owner === other.id &&
      hexDistance(unit.q, unit.r, tile.q, tile.r) <= 2));
    if (strandedSettlers.length && blocksSettlers && d.greeted && !d.openBorders &&
        civ.civics.includes('earlyEmpire') && other.civics.includes('earlyEmpire')) {
      if (other.isHuman) {
        const humanView = ensureDiplomacy(other, civ.id);
        if (!d.tradeOfferPending && (d.tradeOfferDeclinedUntilTurn ?? 0) <= state.turn) {
          const offer: TradeTableOffer = { humanGrantsOpenBorders: true, goldPerTurnFromAI: 1 };
          d.tradeOfferPending = offer;
          humanView.tradeOfferPending = offer;
          state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: other.id,
            text: `${civ.leader} requests Open Borders to let a Settler pass. Review the trade-table offer in Diplomacy.`, type: 'diplo' });
        }
      } else if (d.attitude >= 0) {
        const access = toggleOpenBorders(state, civ.id, other.id);
        if (access.ok) {
          // Offer matching access so the agreement is reciprocal when both
          // civilizations regard the other favorably enough to grant it.
          toggleOpenBorders(state, other.id, civ.id);
          for (const settler of strandedSettlers) delete settler.aiSettleRetryTurn;
        }
      }
    }

    // Civ VI has no empire-wide per-turn cap on resource deals. Evaluate each
    // met counterpart independently; resource inventory and deal checks below
    // prevent selling committed copies or stock the civilization does not have.
    // A severe attitude penalty should not suppress an essential Strategic
    // Resource trade while the civilizations remain at peace; attitude still
    // gates optional Luxury trades.
    const strategicNeed = d.greeted && [...tradeNeedsFor(civ), ...tradeNeedsFor(other)]
      .some((need) => RESOURCE_BY_ID[need.resourceId]?.kind === 'strategic');
    if (d.greeted && (d.attitude > -10 || strategicNeed)) {
      // AI civilizations can identify one another's shortages too. Restricting
      // this check to humans silently disabled every AI-to-AI resource sale.
      const aiNeeds = tradeNeedsFor(civ);
      const otherNeeds = tradeNeedsFor(other);
      // Consider every distinct shortage in both directions. An earlier
      // unmet unit resource must not hide a later resource the seller can
      // actually supply, and amenity deficits can justify multiple luxuries.
      const directionalNeeds = (buyer: Civ, seller: Civ,
        buyerNeeds: { resourceId: string; amount: number }[], sellerNeeds: { resourceId: string; amount: number }[]) => {
        const candidates = buyerNeeds.filter((need) => RESOURCE_BY_ID[need.resourceId]?.kind === 'strategic')
          .map((need) => ({ buyer, seller, need, sellerNeeds }));
        const luxuryNeedCount = buyerNeeds.filter((need) => RESOURCE_BY_ID[need.resourceId]?.kind === 'luxury').length;
        if (luxuryNeedCount > 0) {
          const held = ownedLuxuryCopies(state, buyer.id);
          for (const deal of state.luxuryResourceDeals ?? []) {
            if (deal.buyerId === buyer.id && deal.turnsRemaining > 0) held.set(deal.resourceId, 1);
          }
          const availableLuxury = tradeableResourceOptions(state, seller.id).find((entry) =>
            entry.kind === 'luxury' && !held.has(entry.resourceId) &&
            !sellerNeeds.some((need) => need.resourceId === entry.resourceId));
          // A luxury need means any new Luxury type can relieve the deficit.
          // Prefer one the partner can actually supply, keeping the bounded
          // Amenity estimate from hiding a valid trade behind another type.
          candidates.push({ buyer, seller,
            need: availableLuxury ? { resourceId: availableLuxury.resourceId, amount: 1 } :
              buyerNeeds.find((need) => RESOURCE_BY_ID[need.resourceId]?.kind === 'luxury')!, sellerNeeds });
        }
        return candidates;
      };
      const tradeNeeds = [...directionalNeeds(civ, other, aiNeeds, otherNeeds),
        ...directionalNeeds(other, civ, otherNeeds, aiNeeds)];
      const tradeCandidates = tradeNeeds.map((candidate) => {
        const available = tradeableResourceOptions(state, candidate.seller.id).find((entry) =>
          entry.resourceId === candidate.need.resourceId && entry.available > 0);
        const sellableAmount = aiSellableResourceAmount(state, candidate.seller, candidate.need.resourceId, candidate.sellerNeeds);
        const transferAmount = Math.min(available?.available ?? 0, candidate.need.amount, sellableAmount);
        return { ...candidate, available, transferAmount, canSell: transferAmount > 0 };
      });
      const selectedTrade = tradeCandidates.find((candidate) => candidate.available && candidate.canSell);
      if (!selectedTrade) {
        for (const candidate of tradeCandidates) {
          const tradeKind = RESOURCE_BY_ID[candidate.need.resourceId]?.kind;
          if (tradeKind === 'luxury' || tradeKind === 'strategic') {
            observeTrade?.(state, civ, { buyerId: candidate.buyer.id, sellerId: candidate.seller.id,
              resourceId: candidate.need.resourceId, amount: candidate.need.amount, kind: tradeKind,
              outcome: candidate.available ? 'reserved-for-own-demand' : 'no-stock' });
          }
        }
      }
      const buyer = selectedTrade?.buyer;
      const seller = selectedTrade?.seller;
      const need = selectedTrade?.need;
      const available = selectedTrade?.available;
      if (buyer && seller && need && available) {
        const amount = selectedTrade.transferAmount;
        const gatheringStormStrategic = available.kind === 'strategic' && available.lumpSum;
        const luxury = available.kind === 'luxury';
        const lumpPrice = gatheringStormStrategic ? Math.min(buyer.gold, amount * 20) : 0;
        const gptPrice = luxury || available.kind === 'strategic' && !available.lumpSum ? 3 : 0;
        const offer: TradeTableOffer = {
          resourceFromHuman: seller.isHuman ? { resourceId: available.resourceId, amount } : undefined,
          resourceFromAI: buyer.isHuman ? { resourceId: available.resourceId, amount } : undefined,
          goldFromAI: seller.isHuman && buyer.id === civ.id ? lumpPrice : 0,
          goldFromHuman: buyer.isHuman && seller.id === civ.id ? lumpPrice : 0,
          goldPerTurnFromAI: seller.isHuman && buyer.id === civ.id && !luxury ? gptPrice * amount : 0,
          goldPerTurnFromHuman: buyer.isHuman && seller.id === civ.id && !luxury ? gptPrice * amount : 0,
          resourcePriceFromHuman: seller.isHuman && luxury ? gptPrice : 0,
          resourcePriceFromAI: seller.id === civ.id && luxury ? gptPrice : 0,
        };
        if (seller.isHuman || buyer.isHuman) {
          // A human must review the full terms whichever side is buying. Do
          // not silently apply an AI seller's offer to a human buyer.
          const humanParty = seller.isHuman ? seller : buyer;
          const humanView = ensureDiplomacy(humanParty, civ.id);
          if (!d.tradeOfferPending && (d.tradeOfferDeclinedUntilTurn ?? 0) <= state.turn) {
            d.tradeOfferPending = offer;
            humanView.tradeOfferPending = offer;
            state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: humanParty.id,
              text: `${civ.leader} proposes trading for ${amount} ${available.name}. Review it in Diplomacy.`, type: 'diplo' });
            observeTrade?.(state, civ, { buyerId: buyer.id, sellerId: seller.id, resourceId: available.resourceId,
              amount, requestedAmount: need.amount, kind: available.kind, outcome: 'offer-pending' });
          } else {
            observeTrade?.(state, civ, { buyerId: buyer.id, sellerId: seller.id, resourceId: available.resourceId,
              amount, requestedAmount: need.amount, kind: available.kind, outcome: 'blocked-by-pending-offer' });
          }
        } else if (buyer.gold >= lumpPrice) {
          const transfer = transferTradeResource(state, seller, buyer, available.resourceId, amount, luxury ? gptPrice : 0);
          if (transfer.ok) {
            if (lumpPrice > 0) { buyer.gold -= lumpPrice; seller.gold += lumpPrice; }
            if (!luxury && !gatheringStormStrategic && gptPrice > 0) {
              const deals = state.goldPerTurnDeals ??= [];
              deals.push({ id: deals.reduce((max, entry) => Math.max(max, entry.id), 0) + 1,
                sellerId: seller.id, buyerId: buyer.id, amount: gptPrice * amount,
                turnsRemaining: Math.max(1, Math.round(30 * gameSpeedCostMultiplier(state.gameSpeed))) });
            }
            // A transferred Luxury changes Amenities and Strategic access or
            // stock changes demand. Recalculate only for these two parties
            // before the next counterpart is evaluated this AI turn.
            tradeNeedsCache.delete(buyer.id);
            tradeNeedsCache.delete(seller.id);
          }
          observeTrade?.(state, civ, { buyerId: buyer.id, sellerId: seller.id, resourceId: available.resourceId,
            amount, requestedAmount: need.amount, kind: available.kind, outcome: transfer.ok ? 'completed' : 'transfer-failed' });
        }
      }
    }

    // Approximate Civ VI's "troops near my borders" diplomatic warning. The
    // warning is one-shot while the force remains nearby; dispersing it clears
    // the trigger so a later incursion can prompt again.
    const targetCities = state.cities.filter((city) => city.owner === civ.id);
    const nearBorderUnits = militaryUnits(state, other).filter((unit) => {
      const tile = getTile(state, unit.q, unit.r);
      return tile?.owner !== civ.id && targetCities.some((city) => hexDistance(unit.q, unit.r, city.q, city.r) <= 2);
    }).length;
    const borderWarningKey = `troopsNearBorders:${other.id}`;
    if (nearBorderUnits >= 3) {
      if (!civ.flags[borderWarningKey]) {
        civ.flags[borderWarningKey] = 1;
        d.attitude -= 8;
        if (other.isHuman) {
          state.notifications.push({
            id: state.nextNotificationId++, turn: state.turn, civ: other.id,
            text: `${civ.leader} warns that your military units are too close to ${civ.leader}'s borders.`,
            type: 'diplo',
          });
        }
      }
    } else {
      delete civ.flags[borderWarningKey];
    }
    const otherStrength = majorStrengthAgainstUs.get(other.id) ?? 0;
    const attitude = d.attitude + agendaOpinion(state, civ, other, agendaYieldCache);
    const rng = new RNG(state.rngState);
    const roll = rng.next();
    state.rngState = rng.state;
    if (!magnificenceLuxuryDealMade && civ.civ === 'france' && civ.leaderVariantId === 'catherineMagnificence' &&
        !other.isHuman && attitude >= 0) {
      const option = luxuryTradeOptions(state, other.id).find((entry) =>
        !(state.luxuryResourceDeals ?? []).some((deal) => deal.sellerId === other.id && deal.buyerId === civ.id &&
          deal.resourceId === entry.resourceId && deal.turnsRemaining > 0));
      if (option && createLuxuryResourceDeal(state, other.id, civ.id, option.resourceId).ok) magnificenceLuxuryDealMade = true;
    }
    if (!conquestIntent && !d.friendship && attitude >= 24 && myStrength < otherStrength * 1.8) {
      declareFriendship(state, civ.id, other.id);
    }
    const aggressionThreshold = -30;
    // A domination goal sets the intended victory path, but it must not turn
    // into a declaration at a fraction of the opponent's field strength. Keep
    // the decision shared across all leaders and wait until the AI has a
    // credible advantage before committing to an offensive war.
    const strengthRatio = conquestIntent ? 1.15 : 1.5;
    const rallyingForThisCiv = civ.flags[AI_WAR_RALLY_TARGET_FLAG] === other.id + 1;
    // Finish or reassess the current conquest before opening another offensive
    // theater. Incoming wars still count and remain active so the civilization can defend itself.
    // Let an overwhelmingly stronger Domination empire open one additional
    // theater, but compare its force against the combined strength of all
    // current opponents plus the prospective target. This retains the
    // civilization-wide active-war count while avoiding both a rigid
    // single-front freeze and the old ID-order loophole.
    const canFundSecondFront = wars === 0 ||
      myStrength >= (otherStrength + combinedEnemyStrength) * 1.5;
    const hasRequiredCapitalFront = conquestIntent && majors.some((opponent) =>
      civ.diplomacy[opponent.id]?.war && requiredCapitalOwners.has(opponent.id));
    const maxInitiatedWars = conquestIntent
      ? wars === 0 ? 1 : canFundSecondFront && !hasRequiredCapitalFront ? 2 : 1
      : 2;
    if (wars < maxInitiatedWars && (!conquestIntent || requiredCapitalOwners.has(other.id)) &&
        !d.friendship && myStrength > otherStrength * strengthRatio &&
        (conquestIntent || rallyingForThisCiv || attitude < aggressionThreshold && roll < 0.04)) {
      const myCapital = state.cities.find((c) => c.owner === civ.id);
      const theirCapital = state.cities.find((c) => c.owner === other.id);
      if (myCapital && theirCapital) {
        const a = getTile(state, myCapital.q, myCapital.r);
        const b = getTile(state, theirCapital.q, theirCapital.r);
        // Domination cannot make progress if distant opponents are excluded
        // before war starts; this especially blocked edge-to-edge capitals on
        // Continents. Other victory goals retain the local-war distance gate.
        const engagementRange = conquestIntent ? state.width + state.height : 14;
        if (a && b && tileDistance(a, b) < engagementRange) {
          if (civ.civ === 'india' && civ.leaderVariantId === 'chandragupta') {
            if (canDeclareTerritorialExpansionWar(state, civ.id, other.id).ok) {
              declarePreparedWar(other, 'territorialExpansion');
            } else if (!d.denounced && canDeclareTerritorialExpansionWar(state, civ.id, other.id).reason?.startsWith('Formal War is available')) {
              // Prepare the early Territorial Expansion Casus Belli instead of
              // spending Chandragupta's opportunity on a Surprise War.
              denounce(state, civ.id, other.id);
            }
          } else if (civ.civ === 'scotland' && civ.leader === 'Robert the Bruce' && canDeclareLiberationWar(state, civ.id, other.id).ok) {
            declarePreparedWar(other, 'liberation');
          } else if (civ.age === 'golden' && civ.ageDedications?.includes('toArms')) {
            if (canDeclareGoldenAgeWar(state, civ.id, other.id).ok) {
              declarePreparedWar(other, 'goldenAge');
            } else if (!d.denounced) {
              denounce(state, civ.id, other.id);
            }
          } else if (canDeclareHolyWar(state, civ.id, other.id).ok) {
              declarePreparedWar(other, 'holy');
          } else if (!d.denounced && canDeclareHolyWar(state, civ.id, other.id).reason?.startsWith('Formal War is available')) {
            denounce(state, civ.id, other.id);
          } else if (canDeclareTerritorialExpansionWar(state, civ.id, other.id).ok) {
            declarePreparedWar(other, 'territorialExpansion');
          } else if (!d.denounced && canDeclareTerritorialExpansionWar(state, civ.id, other.id).reason?.startsWith('Formal War is available')) {
            denounce(state, civ.id, other.id);
          } else {
            declarePreparedWar(other, 'surprise');
          }
        }
      }
    } else if (attitude > 35 && !d.friendship && roll > 0.9) {
      declareFriendship(state, civ.id, other.id);
    }
  }

  // Spend envoys on city-states that are not at war with us.
  if (civ.envoys > 0) {
    const cityStates = state.civs.filter((c) => c.isCityState && c.alive && civ.diplomacy[c.id]?.met && !civ.diplomacy[c.id]?.war);
    if (cityStates.length > 0) {
      cityStates.sort((a, b) => (civ.envoysSent[a.id] ?? 0) - (civ.envoysSent[b.id] ?? 0));
      sendEnvoy(state, civ.id, cityStates[0].id);
    }
  }
}

function aiReligion(state: GameState, civ: Civ): void {
  if (!civ.pantheon && canFoundPantheon(state, civ)) {
    const avail = availablePantheons(state);
    if (avail.length > 0) {
      const rng = new RNG(state.rngState);
      const belief = rng.pick(avail);
      state.rngState = rng.state;
      foundPantheon(state, civ, belief);
    }
  }
}

function aiGreatPeople(state: GameState, civ: Civ): void {
  const avail = availableGreatPeople(state, civ);
  avail.sort((a, b) => a.cost - b.cost);
  for (const person of avail) {
    if (canRecruit(state, civ, person).ok) {
      recruitGreatPerson(state, civ, person.id);
      break;
    }
  }
}

function aiSpendGold(state: GameState, civ: Civ): void {
  const cities = state.cities.filter((c) => c.owner === civ.id);
  if (cities.length === 0) return;
  if (Object.values(civ.diplomacy).some((relation) => relation.war)) {
    const endangeredCities = cities.filter((city) => city.hp <= 100)
      .sort((a, b) => a.hp - b.hp || a.id - b.id);
    for (const city of endangeredCities) {
      const affordableDefenders = availableUnitsForCiv(state, civ).filter((unit) =>
        !unit.faithCost && isMilitaryType(unit.id) && !unitBuildBlocker(state, civ, unit, city))
        .map((unit) => ({ unit, cost: purchaseCostGold(state, city, { kind: 'unit', id: unit.id, progress: 0 }) }))
        .filter(({ cost }) => cost <= civ.gold)
        .sort((a, b) => ((b.unit.strength ?? 0) + (b.unit.rangedStrength ?? b.unit.bombardStrength ?? 0) * 0.7) -
          ((a.unit.strength ?? 0) + (a.unit.rangedStrength ?? a.unit.bombardStrength ?? 0) * 0.7) || a.cost - b.cost);
      const defender = affordableDefenders[0]?.unit;
      if (defender && buyWithGold(state, city, 'unit', defender.id).ok) return;
    }
  }
  const desiredCities = Math.min(10, 6 + Math.floor(eraIndex(civ.era) * 1.2));
  const settlers = settlerCommitmentCount(state, civ);
  if (civ.gold >= 500 && cities.length < desiredCities && settlers === 0) {
    const ordered = cities.slice().sort((a, b) => cityStats(state, b).yields.production - cityStats(state, a).yields.production);
    for (const city of ordered) {
      if (buyWithGold(state, city, 'unit', 'settler').ok) return;
    }
  }
  // Secure a legal, unowned strategic-resource plot when it unlocks a declared
  // Unique Unit and normal border growth has not reached it. This shared
  // resource plan works for every civilization's resource-gated UU.
  const missingUniqueResources = missingUniqueUnitResources(state, civ);
  if (missingUniqueResources.size && civ.gold >= 100) {
    const resourcePlots = cities.flatMap((city) => state.tiles.filter((tile) => tile.owner === undefined &&
      !!tile.resource && missingUniqueResources.has(tile.resource) &&
      !cityTilePurchaseBlocker(state, city, tile)).map((tile) => ({ city, tile,
        cost: cityTilePurchaseCost(state, city, tile),
        distance: hexDistance(city.q, city.r, tile.q, tile.r) }))
    ).sort((a, b) => a.cost - b.cost || a.distance - b.distance || a.tile.q - b.tile.q || a.tile.r - b.tile.r);
    const affordable = resourcePlots.find(({ cost }) => cost <= civ.gold - 80);
    if (affordable && purchaseCityTile(state, affordable.city, affordable.tile).ok) return;
  }
  if (civ.gold < 180) return;
  // Spend surplus gold on buildings, keeping a small reserve.
  for (const city of cities) {
    const avail = availableBuildingsForCity(state, city).sort((a, b) => a.cost - b.cost);
    for (const b of avail.slice(0, 4)) {
      const cost = purchaseCostGold(state, city, { kind: 'building', id: b.id, progress: 0 });
      if (cost > civ.gold - 100) continue;
      if (buyWithGold(state, city, 'building', b.id).ok) return;
    }
  }
}

/** Suleiman's AI recruits and uses Ibrahim when a legal foreign capital exists. */
function aiOttomanIbrahim(state: GameState, civ: Civ): void {
  if (civ.civ !== 'ottomans' || civ.leader !== 'Suleiman' || civ.leaderVariantId || !gameHasExpansion(state, 'gatheringStorm')) return;
  const hasAlliance = (ownerId: number): boolean => {
    const relationship = civ.diplomacy[ownerId];
    return !!relationship?.allianceType || Object.keys(relationship?.alliances ?? {}).length > 0;
  };
  const capitals = state.cities.filter((city) => {
    if (!city.isCapital || city.owner === civ.id) return false;
    const owner = getCiv(state, city.owner);
    return !!owner?.alive && !owner.isCityState && !!civ.diplomacy[owner.id]?.met && !civ.diplomacy[owner.id]?.war;
  }).sort((a, b) => Number(hasAlliance(b.owner)) - Number(hasAlliance(a.owner)) || a.id - b.id);
  if (!capitals.length) return;

  let ibrahim = civ.governors?.find((governor) => governor.id === 'ibrahim');
  if (!ibrahim && civ.governorTitles > 0 && recruitGovernor(civ, 'ibrahim').ok) {
    ibrahim = civ.governors?.find((governor) => governor.id === 'ibrahim');
  }
  if (!ibrahim) return;

  const assignedCity = state.cities.find((city) => city.id === ibrahim!.assignedCityId);
  const assignedCapital = capitals.find((city) => city.id === assignedCity?.id) ?? capitals[0];
  if (assignedCity?.id !== assignedCapital.id) assignGovernor(state, civ.id, 'ibrahim', assignedCapital.id);

  if (civ.governorTitles < 1) return;
  const available = availableGovernorPromotions(civ, 'ibrahim');
  const assignedOwnerId = assignedCapital.owner;
  const preference = [
    'grandVizier',
    'headFalconer',
    ...(hasAlliance(assignedOwnerId) ? ['khassOdaBashi', 'serasker', 'capouAgha'] : ['serasker', 'capouAgha', 'khassOdaBashi']),
  ];
  const promotion = preference.map((id) => available.find((entry) => entry.id === id)).find(Boolean);
  if (promotion) promoteGovernor(civ, 'ibrahim', promotion.id);
}

export function aiTurn(state: GameState, civ: Civ, observeTrade?: AITradeObserver, observeUnit?: AIUnitObserver,
  observePeace?: AIPeaceObserver): void {
  if (!civ.alive || civ.isHuman) return;
  if (civ.isCityState) {
    cityStateTurn(state, civ);
    return;
  }
  ensureAIVictoryGoal(state, civ);
  // Threat-triggered escorts are temporary. Release generic land escorts as
  // soon as the Settler has no visible Barbarian within its immediate danger
  // radius, so it can resume its own settlement route this turn.
  for (const settler of state.units.filter((unit) => unit.owner === civ.id && unit.type === 'settler' &&
      unit.escortedBy !== undefined)) {
    const escort = state.units.find((unit) => unit.id === settler.escortedBy);
    if (!escort || UNIT_BY_ID[escort.type]?.movementEscortCategories?.length) continue;
    const immediateBarbarian = state.units.some((enemy) => enemy.owner === -1 && isMilitary(enemy) &&
      !!civ.visible[tileKey(enemy.q, enemy.r)] && hexDistance(settler.q, settler.r, enemy.q, enemy.r) <= 2);
    if (!immediateBarbarian) releaseMovementEscort(state, settler);
  }
  const escorts = state.units.filter((unit) => unit.owner === civ.id && UNIT_BY_ID[unit.type]?.movementEscortCategories?.length);
  for (const escort of escorts) {
    let passenger = state.units.find((unit) => unit.owner === civ.id && unit.id !== escort.id &&
      unit.q === escort.q && unit.r === escort.r &&
      (unitIsCivilian(unit) || UNIT_BY_ID[unit.type]?.class === 'support') &&
      !movementEscortBlocker(state, escort, unit));
    while (passenger) {
      formMovementEscort(state, escort, passenger);
      passenger = state.units.find((unit) => unit.owner === civ.id && unit.id !== escort.id &&
        unit.q === escort.q && unit.r === escort.r &&
        (unitIsCivilian(unit) || UNIT_BY_ID[unit.type]?.class === 'support') &&
        !movementEscortBlocker(state, escort, unit));
    }
  }
  adoptBestGovernment(state, civ);
  aiOttomanIbrahim(state, civ);
  if (civ.flags.aiSeafaringBootstrapPending !== undefined &&
      (civ.techs.includes('shipbuilding') || state.units.some((unit) =>
        unit.owner === civ.id && unit.type === 'settler' && !!unit.aiSettleTarget))) {
    delete civ.flags.aiSeafaringBootstrapPending;
  }
  const cartographySettlerId = civ.flags.aiCartographyForSettlement === undefined
    ? undefined : civ.flags.aiCartographyForSettlement - 1;
  const cartographySettler = cartographySettlerId === undefined ? undefined
    : state.units.find((unit) => unit.id === cartographySettlerId && unit.owner === civ.id && unit.type === 'settler');
  if (civ.techs.includes('cartography') || cartographySettlerId !== undefined &&
      (!cartographySettler || !!cartographySettler.aiSettleTarget) ||
      !state.units.some((unit) => unit.owner === civ.id && unit.type === 'settler') ||
      state.cities.filter((city) => city.owner === civ.id).length >= desiredAICityCount(civ)) {
    delete civ.flags.aiCartographyForSettlement;
  }
  // Shipbuilding unlocks embarked land units; Cartography unlocks ocean
  // access. A normal Settler triggers this only when directly adjacent to
  // water. The one Settler created by the isolated-shore bootstrap can also
  // trigger it from its nearby City Center, so it need not walk onto the coast
  // before the technology that lets it embark has been researched.
  const needsEmbarkation = state.units.some((unit) => {
    if (unit.owner !== civ.id || unit.type !== 'settler' || unit.aiSettleRetryTurn === undefined) return false;
    const here = getTile(state, unit.q, unit.r);
    const adjacentToWater = !!here && tileNeighbors(state, here).some(isWater);
    const bootstrapNearShore = civ.flags.aiSeafaringBootstrapPending !== undefined &&
      state.tiles.some((tile) => isWater(tile) && hexDistance(unit.q, unit.r, tile.q, tile.r) <= 3);
    return adjacentToWater || bootstrapNearShore;
  });
  const navigationGoal = !civ.techs.includes('shipbuilding') ? 'shipbuilding'
    // Cartography is a long Renaissance route. Do not let one stranded
    // Settler derail the whole early technology tree unless a Settler probe
    // proved that Cartography opens a legal reachable city site. Without that
    // specific expansion need, wait until the empire has a basic research base.
    : (civ.techs.length >= 12 || civ.flags.aiCartographyForSettlement !== undefined) &&
      !civ.techs.includes('cartography') ? 'cartography' : undefined;
  if (needsEmbarkation && navigationGoal && civ.researchGoal !== navigationGoal &&
      techRoute(state, civ, navigationGoal)) {
    startResearch(state, civ, navigationGoal);
  }
  // Let the early empire collect affordable foundation technologies before
  // locking back onto a long victory route. Reasserting a distant goal after
  // every completion left broad early tech coverage far below the benchmark
  // gate. Once a Science, Culture, or Religion AI has twelve technologies, or
  // a Domination war is active, the victory route is urgent enough to override
  // the normal affordable pick.
  const uniqueTechTarget = preferredUniqueTechGoal(state, civ);
  const uniqueTechRoute = uniqueTechTarget ? techRoute(state, civ, uniqueTechTarget) : undefined;
  const nearUniqueTechTarget = uniqueTechRoute && uniqueTechRoute.length <= 3 ? uniqueTechTarget : undefined;
  // Writing unlocks the Campus, the largest missing early Science multiplier
  // in recent self-play traces. Do not let a far-era Unique Unit package pull
  // research past this basic yield foundation; resume the generic unique
  // planner immediately after Writing is complete.
  const writingFoundation = !civ.techs.includes('writing') && civ.techs.length < 6 &&
    !!techRoute(state, civ, 'writing') ? 'writing' : undefined;
  const techTarget = needsEmbarkation && navigationGoal ? navigationGoal
    : writingFoundation ?? nearUniqueTechTarget ?? preferredAITechGoal(state, civ, civ.aiVictoryGoal!);
  const urgentTechPath = needsEmbarkation || !!nearUniqueTechTarget ||
    ['science', 'culture', 'religion'].includes(civ.aiVictoryGoal!) && civ.techs.length >= 12 ||
    civ.aiVictoryGoal === 'domination' && Object.values(civ.diplomacy).some((relation) => relation.war);
  if (techTarget && civ.researchGoal !== techTarget && (urgentTechPath || !civ.researching)) {
    startResearch(state, civ, techTarget);
  }
  // Avoid locking into a distant victory Civic before the empire has a basic
  // policy and culture foundation. In the Standard benchmark, most Science
  // AIs targeted Space Race at 7–9 completed Civics and none had unlocked the
  // Civil Service culture card Meritocracy by turn 100. Revisit the victory
  // route after twelve Civics; Domination civic routing is unchanged.
  const strategicCivicTarget = preferredAICivicGoal(state, civ, civ.aiVictoryGoal!);
  const uniqueCivicTarget = preferredUniqueCivicGoal(state, civ);
  const uniqueCivicRoute = uniqueCivicTarget ? civicRoute(state, civ, uniqueCivicTarget) : undefined;
  const expansionCivicFoundationReady = civ.civics.includes('earlyEmpire') && civ.civics.includes('politicalPhilosophy');
  const nearUniqueCivicTarget = expansionCivicFoundationReady && uniqueCivicRoute && uniqueCivicRoute.length <= 5
    ? uniqueCivicTarget : undefined;
  const delayVictoryCivicPath = civ.civics.length < 12 &&
    ['science', 'culture', 'religion'].includes(civ.aiVictoryGoal!);
  const civicTarget = delayVictoryCivicPath
    ? nearUniqueCivicTarget ?? preferredAIFoundationCivic(state, civ) : strategicCivicTarget;
  if (civicTarget && civ.civicGoal !== civicTarget) startCivic(state, civ, civicTarget);
  aiReligion(state, civ);
  aiGreatPeople(state, civ);
  const productionCities = state.cities.filter((city) => city.owner === civ.id);
  let cachedHighestCityProduction: number | undefined;
  const highestCityProduction = () => cachedHighestCityProduction ??= Math.max(1,
    ...productionCities.map((city) => cityStats(state, city).yields.production));
  const preferredSpaceportCityId = bestScienceSpaceportCityId(state, civ);
  const scienceProjectPlan = bestScienceProjectPlan(state, civ);
  const cultureTheaterPlan = bestCultureTheaterBuildingPlan(state, civ);
  const ownedCityCount = productionCities.length;
  const landForces = landCampaignForceSnapshot(state);
  const ownLandForce = landForces.get(civ.id) ?? { strength: 0, units: 0 };
  const ownLandStrength = ownLandForce.strength;
  const strongestKnownRivalLandStrength = Math.max(0, ...state.civs
    .filter((other) => other.alive && !other.isCityState && other.id !== civ.id && civ.diplomacy[other.id]?.met)
    .map((other) => landForces.get(other.id)?.strength ?? 0));
  const avgLandUnitStrength = ownLandForce.units
    ? ownLandStrength / ownLandForce.units
    : 20;
  // Keep a separate military-investment response from the war-declaration
  // rules: a Domination AI should prepare additional defenders and campaign
  // units when a met rival has built a much larger land force, without
  // automatically declaring war just because it selected a conquest goal.
  const dominationThreatGap = Math.max(0, strongestKnownRivalLandStrength - ownLandStrength * 1.15);
  const dominationPreparationBoost = Math.min(ownedCityCount,
    Math.ceil(dominationThreatGap / Math.max(1, avgLandUnitStrength) * 0.5));
  const dominationForceTarget = ownedCityCount + 1 + dominationPreparationBoost;
  // This repair scans every owned city and its production queue. Run once per
  // civilization turn instead of repeating the same empire-wide scan from
  // every city's production planner.
  trimExcessQueuedUniqueMilitaryUnits(state, civ);
  for (const city of productionCities) {
    aiCityProduction(state, civ, city, highestCityProduction, preferredSpaceportCityId,
      scienceProjectPlan, cultureTheaterPlan, dominationForceTarget);
  }
  aiSpendGold(state, civ);
  aiDiplomacy(state, civ, observeTrade, observePeace);
  aiEspionage(state, civ);
  aiPurchaseVictoryUnits(state, civ);
  const units = state.units.filter((unit) => unit.owner === civ.id);
  for (const unit of units) {
    const before = { q: unit.q, r: unit.r, moves: unit.moves, hp: unit.hp,
      attacks: unit.attacksThisTurn ?? 0, escorted: unit.escortedBy !== undefined };
    let decisionReason: string | undefined;
    let decisionTarget: { q: number; r: number } | undefined;
    const decisionEvents: { reason: string; target?: { q: number; r: number } }[] = [];
    aiUnit(state, civ, unit, observeUnit ? (reason, target) => {
      decisionReason = reason;
      decisionTarget = target;
      decisionEvents.push({ reason, ...(target ? { target } : {}) });
    } : undefined);
    if (observeUnit) {
      const observation: AIUnitTurnObservation = {
        unitId: unit.id, type: unit.type, q: unit.q, r: unit.r,
        movesBefore: before.moves, movesAfter: unit.moves, hpBefore: before.hp, hpAfter: unit.hp,
        escortedBefore: before.escorted, attacked: (unit.attacksThisTurn ?? 0) > before.attacks,
        moved: unit.q !== before.q || unit.r !== before.r,
        ...(decisionEvents.length ? { decisionEvents } : {}),
        ...(decisionReason ? { decisionReason } : {}),
        ...(decisionTarget ? { decisionTarget } : {}),
        ...(!before.escorted && before.hp > 0 && before.moves > 0 ? {} : {
          skipReason: before.escorted ? 'escorted' as const : before.hp <= 0 ? 'dead' as const : 'no-movement' as const,
        }),
      };
      observeUnit(state, civ, observation);
    }
  }
  aiCityBombard(state, civ);
  for (const unit of state.units.filter((candidate) => candidate.owner === civ.id)) {
    if (!formationBlocker(state, unit)) formMilitaryFormation(state, unit);
  }
  scanBoosts(state, civ.id);
}

function aiCityBombard(state: GameState, civ: Civ): void {
  for (const city of state.cities.filter((candidate) => candidate.owner === civ.id)) {
    const target = cityBombardTargets(state, city).sort((a, b) => a.hp - b.hp)[0];
    if (target) resolveCityBombard(state, city, target);
    const encampmentTarget = encampmentBombardTargets(state, city).sort((a, b) => a.hp - b.hp)[0];
    if (encampmentTarget) resolveEncampmentBombard(state, city, encampmentTarget);
    const oppidumTarget = oppidumBombardTargets(state, city).sort((a, b) => a.hp - b.hp)[0];
    if (oppidumTarget) resolveOppidumBombard(state, city, oppidumTarget);
  }
}

function cityStateProduction(state: GameState, civ: Civ, city: City): void {
  if (city.production.length > 0) return;
  const military = militaryUnits(state, civ).length;
  const era = eraIndex(civ.era);
  const unit = era >= 4 ? 'infantry' : era >= 2 ? 'crossbowman' : era >= 1 ? 'archer' : 'warrior';
  if (military < 4) {
    queueItem(state, city, { kind: 'unit', id: unit, progress: 0 });
    return;
  }
  if (!city.buildings.includes('walls')) {
    queueItem(state, city, { kind: 'building', id: 'walls', progress: 0 });
    return;
  }
  queueItem(state, city, { kind: 'unit', id: 'warrior', progress: 0 });
}

export function cityStateTurn(state: GameState, civ: Civ): void {
  if (!civ.alive) return;
  for (const city of state.cities.filter((c) => c.owner === civ.id)) cityStateProduction(state, civ, city);
  for (const unit of state.units.filter((u) => u.owner === civ.id)) {
    if (unit.moves <= 0) continue;
    const here = getTile(state, unit.q, unit.r);
    if (!here) continue;
    // Attack adjacent enemies (usually barbarians).
    if (attackWhileAble(state, unit)) continue;
    // Stay near the city and heal.
    const city = nearestOwnCity(state, civ, here);
    if (!city) continue;
    const ct = getTile(state, city.q, city.r);
    if (!ct) continue;
    if (tileDistance(here, ct) > 3) {
      moveToward(state, unit, city.q, city.r);
    } else {
      unit.fortified = 1;
      unit.moves = 0;
    }
  }
  aiCityBombard(state, civ);
}

export function barbarianTurn(state: GameState): void {
  const barbs = state.units.filter((u) => u.owner === -1 || u.owner === -2);
  for (const unit of barbs) {
    if (unit.hp <= 0 || unit.moves <= 0) continue;
    const here = getTile(state, unit.q, unit.r);
    if (!here) continue;
    if (unit.type === 'scout' && unit.barbarianHomeCamp && unit.barbarianScoutTargetCityId === undefined) {
      const city = state.cities
        .filter((entry) => {
          const cityTile = getTile(state, entry.q, entry.r);
          return !!cityTile && tileDistance(here, cityTile) <= (UNIT_BY_ID.scout?.sight ?? 3);
        })
        .sort((a, b) => tileDistance(here, getTile(state, a.q, a.r)!) - tileDistance(here, getTile(state, b.q, b.r)!))[0];
      if (city) {
        unit.barbarianScoutTargetCityId = city.id;
        unit.barbarianReturningToCamp = true;
      }
    }
    if (unit.type === 'scout' && unit.barbarianReturningToCamp && unit.barbarianHomeCamp) {
      if (unit.q === unit.barbarianHomeCamp.q && unit.r === unit.barbarianHomeCamp.r) {
        const camp = getTile(state, unit.barbarianHomeCamp.q, unit.barbarianHomeCamp.r);
        if (camp?.barbCamp && unit.barbarianScoutTargetCityId !== undefined) {
          camp.barbarianRaidTargetCityId = unit.barbarianScoutTargetCityId;
        }
        unit.barbarianReturningToCamp = false;
        unit.moves = 0;
      } else {
        const reachedPath = moveToward(state, unit, unit.barbarianHomeCamp.q, unit.barbarianHomeCamp.r);
        if (!reachedPath) {
          const alternate = state.tiles.filter((tile) => tile.barbCamp)
            .sort((a, b) => tileDistance(here, a) - tileDistance(here, b))
            .find((camp) => !!findPath(state, unit, camp.q, camp.r, { ignoreUnits: false }));
          if (alternate) unit.barbarianHomeCamp = { q: alternate.q, r: alternate.r };
          else {
            unit.barbarianReturningToCamp = false;
            unit.barbarianScoutTargetCityId = undefined;
          }
        }
      }
      continue;
    }
    if (attackWhileAble(state, unit)) continue;
    if (unit.type === 'spearman' && unit.barbarianHomeCamp && unit.q === unit.barbarianHomeCamp.q &&
        unit.r === unit.barbarianHomeCamp.r && here.barbCamp) {
      unit.fortified = 1;
      unit.moves = 0;
      continue;
    }
    if (unit.barbarianRaidTargetCityId !== undefined) {
      const targetCity = state.cities.find((city) => city.id === unit.barbarianRaidTargetCityId);
      if (targetCity) {
        moveAndAttack(state, unit, targetCity.q, targetCity.r);
        continue;
      }
      delete unit.barbarianRaidTargetCityId;
    }
    // Prefer soft civilian targets nearby.
    let target: Unit | City | undefined;
    let bestDist = Infinity;
    for (const other of state.units) {
      if (other.owner < 0 && other.owner !== unit.owner || other.owner === unit.owner) continue;
      const t = getTile(state, other.q, other.r);
      if (!t) continue;
      const d = tileDistance(here, t);
      if (d < bestDist && d <= 10) {
        bestDist = d;
        target = other;
      }
    }
    for (const city of state.cities) {
      if (unit.owner === -2 && city.owner < 0) continue;
      const t = getTile(state, city.q, city.r);
      if (!t) continue;
      const d = tileDistance(here, t);
      if (d < bestDist && d <= 12) {
        bestDist = d;
        target = city;
      }
    }
    if (target) {
      moveAndAttack(state, unit, target.q, target.r);
      continue;
    }
    // Wander.
    const rng = new RNG(state.rngState);
    const opts = tileNeighbors(state, here).filter((t) => canEnterTile(state, unit, t));
    state.rngState = rng.state;
    if (opts.length > 0) moveAlongPath(state, unit, [rng.pick(opts)]);
  }
  // Free Cities use the normal city bombardment rules when hostile units enter
  // range; unlike a civilization they have no diplomacy record to consult.
  for (const city of state.cities.filter((entry) => entry.owner === -2 || entry.isFreeCity)) {
    const target = cityBombardTargets(state, city).sort((a, b) => a.hp - b.hp)[0];
    if (target) resolveCityBombard(state, city, target);
    const encampmentTarget = encampmentBombardTargets(state, city).sort((a, b) => a.hp - b.hp)[0];
    if (encampmentTarget) resolveEncampmentBombard(state, city, encampmentTarget);
    const oppidumTarget = oppidumBombardTargets(state, city).sort((a, b) => a.hp - b.hp)[0];
    if (oppidumTarget) resolveOppidumBombard(state, city, oppidumTarget);
  }
}

export function initializeBarbarianOutposts(state: GameState): void {
  const camps = state.tiles.filter((tile) => tile.barbCamp);
  // Every outpost begins with a fortified anti-cavalry guardian and a Scout.
  // Optional fields keep the setup safe for older saves and custom maps.
  for (const camp of camps) {
    if (camp.barbarianOutpostInitialized) continue;
    const home = (unit: Unit) => unit.barbarianHomeCamp?.q === camp.q && unit.barbarianHomeCamp?.r === camp.r;
    const nearCamp = (unit: Unit) => {
      const tile = getTile(state, unit.q, unit.r);
      return unit.owner === -1 && !!tile && tileDistance(tile, camp) <= 2;
    };
    let guardian = state.units.find((unit) => unit.owner === -1 && unit.type === 'spearman' &&
      (home(unit) || (!unit.barbarianHomeCamp && nearCamp(unit))));
    if (!guardian) {
      guardian = spawnUnit(state, -1, 'spearman', camp.q, camp.r) ?? undefined;
    }
    if (guardian) guardian.barbarianHomeCamp = { q: camp.q, r: camp.r };
    let scout = state.units.find((unit) => unit.owner === -1 && unit.type === 'scout' &&
      (home(unit) || (!unit.barbarianHomeCamp && nearCamp(unit))));
    if (!scout) {
      scout = spawnUnit(state, -1, 'scout', camp.q, camp.r) ?? undefined;
    }
    if (scout) scout.barbarianHomeCamp = { q: camp.q, r: camp.r };
    if (guardian && scout) camp.barbarianOutpostInitialized = true;
  }
}

export function spawnBarbarians(state: GameState): void {
  const rng = new RNG(state.rngState);
  initializeBarbarianOutposts(state);
  maybeSpawnBarbarianOutpost(state, rng);
  initializeBarbarianOutposts(state);
  const camps = state.tiles.filter((tile) => tile.barbCamp);
  // Migrate pre-cap saves: older barbarian reinforcements were not tagged with
  // their source camp and therefore escaped the new per-camp population limit.
  for (const unit of state.units) {
    if (unit.owner !== -1 || unit.barbarianHomeCamp || unit.barbarianRebel || camps.length === 0) continue;
    const here = getTile(state, unit.q, unit.r);
    const home = here ? camps.reduce((nearest, camp) =>
      tileDistance(here, camp) < tileDistance(here, nearest) ? camp : nearest) : undefined;
    if (home) unit.barbarianHomeCamp = { q: home.q, r: home.r };
  }
  if (state.turn % 3 !== 0) { state.rngState = rng.state; return; }
  for (const camp of camps) {
    const homeUnits = state.units.filter((unit) => unit.owner === -1 &&
      unit.barbarianHomeCamp?.q === camp.q && unit.barbarianHomeCamp?.r === camp.r).length;
    // Keep a camp's active force bounded. Units are otherwise allowed to roam,
    // so counting only units standing next to the camp caused endless waves.
    if (homeUnits >= 3) continue;
    const targetCity = camp.barbarianRaidTargetCityId === undefined
      ? undefined : state.cities.find((city) => city.id === camp.barbarianRaidTargetCityId);
    if (targetCity) {
      const raiders = state.units.filter((unit) => unit.owner === -1 && unit.barbarianRaidTargetCityId === targetCity.id);
      if (raiders.length >= 4) continue;
      const type = barbarianSpawnUnit(state, rng);
      const raider = spawnUnit(state, -1, type, camp.q, camp.r);
      if (raider) {
        raider.barbarianHomeCamp = { q: camp.q, r: camp.r };
        raider.barbarianRaidTargetCityId = targetCity.id;
      }
      continue;
    }
    if (camp.barbarianRaidTargetCityId !== undefined) delete camp.barbarianRaidTargetCityId;
    const nearby = state.units.filter((u) => {
      if (u.owner !== -1) return false;
      if (u.barbarianRebel) return false;
      if (u.barbarianHomeCamp?.q === camp.q && u.barbarianHomeCamp?.r === camp.r) return true;
      const t = getTile(state, u.q, u.r);
      return t ? tileDistance(t, camp) <= 4 : false;
    }).length;
    if (nearby >= 3) continue;
    if (!rng.chance(0.55)) continue;
    const type = barbarianSpawnUnit(state, rng);
    const spawned = spawnUnit(state, -1, type, camp.q, camp.r);
    if (spawned) spawned.barbarianHomeCamp = { q: camp.q, r: camp.r };
    if (spawned && homeUnits + 1 < 3 && rng.chance(0.25)) {
      const naval = state.tiles.filter((t) => t.terrain === 'coast' && tileDistance(t, camp) <= 3);
      if (naval.length > 0) {
        const t = rng.pick(naval);
        const ship = spawnUnit(state, -1, 'galley', t.q, t.r);
        if (ship) ship.barbarianHomeCamp = { q: camp.q, r: camp.r };
      }
    }
  }
  // Barbarians grow bolder as the game progresses.
  state.barbarianRage = Math.min(5, Math.floor(state.turn / 40));
  state.rngState = rng.state;
}

function barbarianSpawnUnit(state: GameState, rng: RNG): string {
  const majors = state.civs.filter((civ) => civ.alive && !civ.isCityState);
  // Standard Rules barbarians use the strongest ordinary land units that a
  // living major has actually unlocked. This avoids era-index shortcuts that
  // could spawn Infantry in the Industrial Era or leave barbarians behind a
  // civilization's researched military technology.
  const available = majors.flatMap((civ) => availableUnitsForCiv(state, civ))
    .filter((unit) => !unit.uniqueTo && !unit.faithCost && unit.domain === 'land' &&
      ['melee', 'antiCavalry', 'ranged', 'siege', 'cavalry'].includes(unit.class) &&
      ((unit.strength ?? 0) > 0 || (unit.rangedStrength ?? unit.bombardStrength ?? 0) > 0));
  const highestEra = available.reduce((highest, unit) => Math.max(highest, eraIndex(unit.era)), -1);
  const current = available.filter((unit) => eraIndex(unit.era) === highestEra);
  if (!current.length) return 'warrior';
  const ranged = current.filter((unit) => ['ranged', 'siege'].includes(unit.class));
  const melee = current.filter((unit) => !['ranged', 'siege'].includes(unit.class));
  const candidates = ranged.length && melee.length ? (rng.chance(0.32) ? ranged : melee) : current;
  return rng.pick(candidates).id;
}

function maybeSpawnBarbarianOutpost(state: GameState, rng: RNG): void {
  const target = Math.max(2, Math.round(state.tiles.length / 550));
  if (state.turn % 6 !== 0 || state.tiles.filter((tile) => tile.barbCamp).length >= target || !rng.chance(0.5)) return;
  const majors = state.civs.filter((civ) => civ.alive && !civ.isCityState);
  const candidates = state.tiles.filter((tile) => {
    if (tile.barbCamp || tile.goodyHut || tile.naturalWonder || tile.district || tile.wonder || tile.improvement ||
        tile.terrain === 'mountain' || ['coast', 'ocean', 'lake'].includes(tile.terrain) || tile.resource) return false;
    if (state.cities.some((city) => {
      const cityTile = getTile(state, city.q, city.r);
      return !!cityTile && tileDistance(tile, cityTile) < 5;
    })) return false;
    if (state.units.some((unit) => unit.q === tile.q && unit.r === tile.r)) return false;
    return !majors.some((civ) => civ.visible[tileKey(tile.q, tile.r)]);
  });
  if (!candidates.length) return;
  const camp = rng.pick(candidates);
  camp.barbCamp = true;
  camp.barbarianOutpostInitialized = false;
}

export function aiScore(state: GameState, civ: Civ): number {
  let score = 0;
  for (const city of state.cities.filter((c) => c.owner === civ.id)) {
    const st = cityStats(state, city);
    score += city.pop * 3 + st.yields.production + st.yields.science * 2 + st.yields.culture * 2;
  }
  score += militaryStrength(state, civ) * 0.5;
  score += (civ.techs.length + Math.max(0, civ.futureTechCompletions - 1)) * 2
    + (civ.civics.length + Math.max(0, civ.futureCivicCompletions - 1)) * 3;
  return score;
}

export { BUILDING_BY_ID, DISTRICT_BY_ID, WONDER_BY_ID, isMilitary, nearestOwnCity, nearestEnemyCity };
