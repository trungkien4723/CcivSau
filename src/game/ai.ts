import type { City, Civ, DistrictType, GameState, PeaceDealTerms, SelectableVictoryType, Tile, TradeTableOffer, Unit, UnitDef } from './types';
import { eraIndex, tileKey } from './types';
import { UNIT_BY_ID, UNITS } from './data/units';
import { BUILDING_BY_ID } from './data/buildings';
import { DISTRICT_BY_ID } from './data/districts';
import { WONDER_BY_ID, WONDERS } from './data/wonders';
import { PROJECT_BY_ID } from './data/projects';
import { TECH_BY_ID } from './data/techs';
import { CIVIC_BY_ID } from './data/civics';
import { GREAT_PERSON_BY_ID } from './data/greatPeople';
import { RESOURCE_BY_ID } from './data/terrain';
import { hexDistance } from './hex';
import {
  availableBuildingsForCity, availableDistrictsForCity, availableProjectsForCity, availableUnitsForCiv, cityIsBesieged,
  bestSettleSpot, buyWithFaith, buyWithGold, canFoundCity, districtCountForCity, findDistrictTile, findWonderTile, productionCost,
  hasDistrict, maxDistricts, productionPerTurn, purchaseCostFaith, purchaseCostGold, queueItem, unitBuildBlocker, wonderAvailable,
} from './cities';
import { buildingBaseYields, cityBuildings, cityStats, civYields } from './yields';
import { hasGovernorPromotion } from './governors';
import {
  attackTargets, bestAttackOption, canAttackCity, canAttackDefensibleDistrict, canAttackUnit, canTheologicalCombat, cityBombardTargets, encampmentBombardTargets, oppidumBombardTargets, isRangedUnit,
  airPillageTargets, resolveAirPillage, resolveCityBombard, resolveCityCombat, resolveDefensibleDistrictCombat, resolveEncampmentBombard, resolveOppidumBombard, resolveTheologicalCombat, resolveUnitCombat, theologicalCombatPrediction,
} from './combat';
import {
  availablePromotions, promotionsForFreeLevel, buildImprovement, buildMilitaryRoute, canBuildMilitaryRoad, canBuildRailroad, canCondemnHeretic, canHarvestFeature, harvestFeature, canParadropTo, canUseRoyalSociety, useRoyalSociety, paradropUnit, condemnHeretic, establishRouteWithUnit, foundCityWithUnit, moveAlongPath, promoteUnit,
  canHealReligiousUnits, canExcavateAntiquitySite, canConvertAdjacentBarbarians, convertAdjacentBarbarians,
  excavateAntiquitySite, healReligiousUnits, spreadReligionWithUnit, unitIsCivilian, validImprovementsForTile,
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
import { canDeclareGoldenAgeWar, canDeclareHolyWar, canDeclareLiberationWar, canDeclareTerritorialExpansionWar, canMakePeace, declareFriendship, declareWar, denounce, ensureDiplomacy, greetCiv, makePeace, sendEnvoy, toggleOpenBorders, type WarDeclarationType } from './diplomacy';
import { formMilitaryFormation, formationBlocker, greatGeneralFormationTargets, retireGreatGeneralToFormation, greatAdmiralFormationTargets, retireGreatAdmiralToFleet } from './formations';
import { adoptBestGovernment } from './politics';
import { tradeRouteCapacity } from './trade';
import { scanBoosts } from './boosts';
import { spawnUnit } from './spawn';
import { RNG } from './rng';
import { activateGreatWorkUnit, archaeologicalMuseumCapacity, canActivateGreatWorkUnit, greatWorkActivationTargets } from './greatWorks';
import { strategicResourceAccessCount } from './resources';
import { gameHasExpansion } from './ruleset';
import { agendaOpinion } from './agendas';
import { createLuxuryResourceDeal, luxuryTradeOptions } from './luxuryDeals';
import { ownedLuxuryCopies } from './luxuryDeals';
import { tradeableResourceOptions, transferTradeResource } from './tradeTable';
import { createAIPeaceOffer, resolveAIPeaceOffer } from './peaceDeals';

export type AITradeObservation = {
  buyerId: number;
  sellerId: number;
  resourceId: string;
  amount: number;
  kind: 'luxury' | 'strategic';
  outcome: 'no-stock' | 'reserved-for-own-demand' | 'offer-pending' | 'blocked-by-pending-offer' | 'completed' | 'transfer-failed';
};

export type AITradeObserver = (state: GameState, civ: Civ, observation: AITradeObservation) => void;
export type AIPeaceObservation = { offererId: number; recipientId: number; outcome: 'offered' | 'accepted' | 'rejected' | 'invalid';
  terms?: PeaceDealTerms; balances?: { offererBefore: number; recipientBefore: number; offererAfter: number; recipientAfter: number } };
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

function chooseAIVictoryGoal(state: GameState, civ: Civ): SelectableVictoryType {
  const enabled = state.victoryTypes?.length ? state.victoryTypes : VICTORY_TYPES;
  const yields = civYields(state, civ);
  const cities = state.cities.filter((city) => city.owner === civ.id);
  const progress = victoryProgress(state, civ);
  const wars = Object.values(civ.diplomacy).filter((relation) => relation.war).length;
  const capturedCapitals = state.cities.filter((city) => city.originalCapital && city.owner === civ.id && city.originalOwner !== civ.id).length;
  const scienceFocused = new Set(['babylon', 'korea', 'arabia', 'scotland', 'china']);
  const cultureFocused = new Set(['greece', 'france', 'brazil', 'sweden', 'canada', 'khmer']);
  const religionFocused = new Set(['georgia', 'india', 'ethiopia', 'mali', 'byzantium']);
  const dominationFocused = new Set(['aztec', 'granColombia', 'hungary', 'macedon', 'mongolia', 'norway', 'rome', 'scythia', 'zulu']);
  const enemyStrengths = state.civs.filter((other) => other.alive && !other.isCityState && other.id !== civ.id)
    .map((other) => militaryStrength(state, other));
  const relativeForce = militaryStrength(state, civ) / Math.max(1, ...enemyStrengths);
  const scores: Record<SelectableVictoryType, number> = {
    science: 7 + yields.science / 4 + civ.techs.length * 0.15 + progress.science * 0.35 + (scienceFocused.has(civ.civ) ? 5 : 0),
    culture: 5 + yields.culture / 5 + yields.tourism / 3 + civ.greatWorks * 1.2 + progress.culture * 0.4 + (cultureFocused.has(civ.civ) ? 5 : 0),
    // Religion-focused civilizations should consider a faith victory before
    // founding a religion; a base score of 1 made their identity bonus too
    // weak to compete with the generic Science score on turn 1.
    religion: (civ.religion === null ? 4 : 12) + yields.faithIncome / 20 + progress.religion * 0.4 + (religionFocused.has(civ.civ) ? 5 : 0),
    // The victory-progress display starts at one captured capital (your own),
    // so use actual foreign capitals captured instead of its misleading baseline.
    // A small starting-army advantage is not, by itself, a credible domination
    // plan. Otherwise most civs lock into a military tech path, even when they
    // stay peaceful for 100 turns. Reward force only when it is clearly above
    // parity; active wars and captured capitals remain strong commitment cues.
    domination: 3 + Math.min(6, Math.max(0, relativeForce - 1) * 3) + wars * 9 +
      capturedCapitals * 12 + (dominationFocused.has(civ.civ) ? 5 : 0),
    diplomatic: (gameHasExpansion(state, 'gatheringStorm') ? 6 : 0) + civ.diplomaticVictoryPoints * 2.5 + civ.diplomaticFavor / 100,
    score: 2 + cities.length * 0.5 + cities.reduce((sum, city) => sum + city.pop * 0.1, 0) + progress.score / 50,
  };
  return enabled.slice().sort((a, b) => scores[b] - scores[a] || a.localeCompare(b))[0] ?? 'science';
}

function ensureAIVictoryGoal(state: GameState, civ: Civ): SelectableVictoryType {
  const enabled = state.victoryTypes?.length ? state.victoryTypes : VICTORY_TYPES;
  if (!civ.aiVictoryGoal || !enabled.includes(civ.aiVictoryGoal)) civ.aiVictoryGoal = chooseAIVictoryGoal(state, civ);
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
    return ['writing', 'radio', 'computers', 'flight'].find(viable);
  }
  if (goal === 'religion') return ['astrology', 'writing', 'education'].find(viable);
  if (goal === 'domination') {
    const candidates = Object.values(UNIT_BY_ID).filter((unit) => unit.tech &&
      (!unit.uniqueTo || unit.uniqueTo === civ.civ) && ['melee', 'antiCavalry', 'ranged', 'siege', 'cavalry', 'navalMelee', 'navalRanged'].includes(unit.class) &&
      viable(unit.tech) && (unit.strength ?? 0) + (unit.rangedStrength ?? unit.bombardStrength ?? 0) > 0)
      .map((unit) => {
        const route = techRoute(state, civ, unit.tech!) ?? [];
        const strength = (unit.strength ?? 0) + (unit.rangedStrength ?? unit.bombardStrength ?? 0) * 0.65;
        return { tech: unit.tech!, score: strength + eraIndex(unit.era) * 8 - route.length * 5 };
      }).filter((candidate) => (techRoute(state, civ, candidate.tech)?.length ?? Infinity) <= 6 &&
        eraIndex(TECH_BY_ID[candidate.tech]?.era ?? civ.era) <= eraIndex(civ.era) + 1)
      .sort((a, b) => b.score - a.score || a.tech.localeCompare(b.tech));
    if (candidates[0]) return candidates[0].tech;
  }
  return availableTechs(state, civ).sort((a, b) => (TECH_BY_ID[a]?.cost ?? 0) - (TECH_BY_ID[b]?.cost ?? 0))[0];
}

function preferredAICivicGoal(state: GameState, civ: Civ, goal: SelectableVictoryType): string | undefined {
  const viable = (id: string) => !civ.civics.includes(id) && !!civicRoute(state, civ, id);
  // Drama and Poetry is an early, low-cost branch from the shared civic tree.
  // Prefer it before the ninth Civic, then resume the selected victory path.
  if (civ.civics.length < 9 && viable('dramaPoetry')) return 'dramaPoetry';
  const priorities: Partial<Record<SelectableVictoryType, string[]>> = {
    science: ['spaceRace', 'coldWar', 'enlightenment', 'craftsmanship'],
    culture: ['socialMedia', 'culturalHeritage', 'conservation', 'coldWar', 'massMedia', 'dramaPoetry'],
    religion: ['reformedChurch', 'theologyCivic', 'mysticism'],
    domination: ['mobilization', 'nationalism', 'mercenaries', 'militaryTrainingCivic'],
    diplomatic: ['globalWarmingMitigation', 'nearFutureGovernance', 'internationalSpaceStation', 'diplomaticService'],
    score: ['globalization', 'capitalism', 'enlightenment'],
  };
  return priorities[goal]?.find(viable) ?? availableCivics(state, civ).sort((a, b) => (CIVIC_BY_ID[a]?.cost ?? 0) - (CIVIC_BY_ID[b]?.cost ?? 0))[0];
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

function holySiteCommitments(state: GameState, civ: Civ): number {
  return state.cities.filter((city) => city.owner === civ.id && (
    hasDistrict(state, city, 'holySite') || city.production.some((item) => item.kind === 'district' &&
      (DISTRICT_BY_ID[item.id as DistrictType]?.replaces ?? item.id) === 'holySite')
  )).length;
}

function militaryStrength(state: GameState, civ: Civ): number {
  let total = 0;
  for (const u of state.units) {
    if (u.owner !== civ.id) continue;
    const def = UNIT_BY_ID[u.type];
    if (!def) continue;
    total += (def.strength ?? 0) + (def.rangedStrength ?? def.bombardStrength ?? 0) * 0.5;
  }
  return total;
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

const AI_WAR_RALLY_TARGET_FLAG = 'aiWarRallyTargetCiv';
const AI_WAR_RALLY_STARTED_FLAG = 'aiWarRallyStartedTurn';

function clearAIWarRally(civ: Civ): void {
  delete civ.flags[AI_WAR_RALLY_TARGET_FLAG];
  delete civ.flags[AI_WAR_RALLY_STARTED_FLAG];
}

function aiWarRallyCity(state: GameState, civ: Civ, targetCivId: number): City | undefined {
  const home = state.cities.find((city) => city.owner === civ.id && city.isCapital) ??
    state.cities.find((city) => city.owner === civ.id);
  return state.cities.filter((city) => city.owner === targetCivId)
    .sort((a, b) => Number(b.isCapital) - Number(a.isCapital) ||
      (home ? hexDistance(home.q, home.r, a.q, a.r) - hexDistance(home.q, home.r, b.q, b.r) : 0) || a.id - b.id)[0];
}

function aiWarFrontReady(state: GameState, civ: Civ, targetCivId: number): boolean {
  const city = aiWarRallyCity(state, civ, targetCivId);
  if (!city) return false;
  const army = militaryUnits(state, civ).filter((unit) => UNIT_BY_ID[unit.type]?.domain === 'land');
  // A Domination-focused leader commits its prepared land force when the
  // civilizations meet; waiting for units to cross closed borders before
  // declaring can strand the army in a long pre-war staging loop.
  if (civ.aiVictoryGoal === 'domination') return army.length >= 3;
  // Before war, the opponent's borders make its city-adjacent tiles illegal
  // destinations. Measure arrival at the nearest staging ring instead of
  // requiring a path onto a foreign tile that cannot legally be entered yet.
  const stagingRange = 4;
  const required = Math.min(army.length, Math.max(3, Math.ceil(army.length * 0.3)));
  return army.length >= required && army.filter((unit) =>
    hexDistance(unit.q, unit.r, city.q, city.r) <= stagingRange).length >= required;
}

function aiWarStagingPath(state: GameState, unit: Unit, targetCivId: number, targetCity: City): PathResult | undefined {
  const candidates = state.tiles.filter((tile) => tile.owner !== targetCivId &&
    (tile.q !== targetCity.q || tile.r !== targetCity.r) &&
    hexDistance(tile.q, tile.r, targetCity.q, targetCity.r) <= 8 &&
    !state.units.some((occupant) => occupant.id !== unit.id && occupant.q === tile.q && occupant.r === tile.r))
    .sort((a, b) => hexDistance(a.q, a.r, targetCity.q, targetCity.r) - hexDistance(b.q, b.r, targetCity.q, targetCity.r) ||
      hexDistance(unit.q, unit.r, a.q, a.r) - hexDistance(unit.q, unit.r, b.q, b.r) || a.q - b.q || a.r - b.r);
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

function attackIfPossible(state: GameState, unit: Unit): boolean {
  const option = bestAttackOption(state, unit);
  if (!option) return false;
  const { target, mode } = option;
  if ('pop' in target) {
    if (!canAttackCity(state, unit, target, false, mode)) return false;
    resolveCityCombat(state, unit, target, mode);
    return true;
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
function moveRangedToAttackRange(state: GameState, unit: Unit, targetQ: number, targetR: number, range: number): boolean {
  const here = getTile(state, unit.q, unit.r);
  const target = getTile(state, targetQ, targetR);
  if (!here || !target || unit.moves <= 0) return false;
  const targetCity = state.cities.find((city) => city.q === targetQ && city.r === targetR);
  const firingHexes = state.tiles.filter((tile) => tileDistance(tile, target) > 0 &&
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
    if (path?.tiles.length && moveAlongPath(state, unit, path.tiles)) return true;
  }
  return false;
}

function moveAndAttack(state: GameState, unit: Unit, targetQ: number, targetR: number): boolean {
  const tile = getTile(state, unit.q, unit.r);
  const target = getTile(state, targetQ, targetR);
  if (!tile || !target) return false;
  const def = UNIT_BY_ID[unit.type];
  if (!def) return false;
  const startQ = unit.q;
  const startR = unit.r;
  const startMoves = unit.moves;
  const acted = (attacked = false) => attacked || unit.q !== startQ || unit.r !== startR || unit.moves < startMoves;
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
  if (dist <= range && attackWhileAble(state, unit)) return true;
  if (dist <= range && !isRangedUnit(unit)) return false;
  if (isRangedUnit(unit)) {
    // Move into an open firing hex; the enemy city or unit itself is blocked.
    moveRangedToAttackRange(state, unit, targetQ, targetR, range);
    const attacked = (unit.moves > 0 || !unit.hasAttacked) && attackWhileAble(state, unit);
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
  const attacked = (unit.moves > 0 || !unit.hasAttacked) && attackWhileAble(state, unit);
  return acted(attacked);
}

/** Find a reachable, unoccupied gap in a hostile city's siege ring. */
function dominationSiegeRingGap(state: GameState, unit: Unit, city: City): PathResult | null | undefined {
  const def = UNIT_BY_ID[unit.type];
  const here = getTile(state, unit.q, unit.r);
  const center = getTile(state, city.q, city.r);
  const home = state.cities.find((candidate) => candidate.owner === unit.owner && candidate.isCapital) ??
    state.cities.find((candidate) => candidate.owner === unit.owner);
  if (!def || unit.moves <= 0 || !['melee', 'antiCavalry', 'cavalry', 'navalMelee', 'navalRanged', 'navalRaider'].includes(def.class) ||
      !here || def.cavalryRole === 'ranged' || hexDistance(unit.q, unit.r, city.q, city.r) > 8 ||
      !center || !home || hexDistance(home.q, home.r, city.q, city.r) <= 14 || cityIsBesieged(state, city)) return undefined;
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
  const avail = availableUnitsForCiv(state, civ).filter((u) =>
    !u.faithCost && u.id !== 'militaryEngineer' && !['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'greatPerson', 'rockBand', 'spy', 'support'].includes(u.class) && !unitBuildBlocker(state, civ, u, city),
  );
  if (avail.length === 0) return undefined;
  const army = militaryUnits(state, civ);
  const rangedCount = army.filter((unit) => (UNIT_BY_ID[unit.type]?.rangedStrength ?? 0) > 0).length;
  const siegeCount = army.filter((unit) => UNIT_BY_ID[unit.type]?.class === 'siege').length;
  const meleeCount = army.filter((unit) => (UNIT_BY_ID[unit.type]?.strength ?? 0) > 0 &&
    !(UNIT_BY_ID[unit.type]?.rangedStrength ?? 0) && UNIT_BY_ID[unit.type]?.class !== 'siege').length;
  const rangedShare = army.length ? rangedCount / army.length : 0;
  const siegeShare = army.length ? siegeCount / army.length : 0;
  const meleeShare = army.length ? meleeCount / army.length : 0;
  const atWar = Object.values(civ.diplomacy).some((d) => d.war);
  const conquestFocus = civ.aiVictoryGoal === 'domination';
  const cityProduction = Math.max(1, cityStats(state, city).yields.production);
  const score = (def: UnitDef) => {
    const ranged = (def.rangedStrength ?? def.bombardStrength ?? 0) > 0;
    const siege = def.class === 'siege';
    const melee = (def.strength ?? 0) > 0 && !ranged && !siege;
    const roleBonus = ranged ? Math.max(0, 0.34 - rangedShare) * 65
      : siege ? Math.max(0, (atWar ? 0.20 : 0.08) - siegeShare) * 65
        : melee ? Math.max(0, 0.48 - meleeShare) * 35 : 0;
    const strength = (def.strength ?? 0) + (def.rangedStrength ?? def.bombardStrength ?? 0) * 0.72;
    const cost = productionCost(state, city, { kind: 'unit', id: def.id, progress: 0 });
    const turns = cost / cityProduction;
    return strength + eraIndex(def.era) * 3 + roleBonus - Math.max(0, turns - 5) * 1.6;
  };
  let candidates = avail;
  if ((atWar || conquestFocus) && meleeShare < 0.35) {
    const meleeOptions = avail.filter((unit) => (unit.strength ?? 0) > 0 &&
      !(unit.rangedStrength ?? unit.bombardStrength ?? 0) && unit.class !== 'siege');
    if (meleeOptions.length) candidates = meleeOptions;
  } else if ((atWar || conquestFocus) && siegeShare >= 0.35) {
    const nonSiegeOptions = avail.filter((unit) => unit.class !== 'siege');
    if (nonSiegeOptions.length) candidates = nonSiegeOptions;
  }
  candidates.sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id));
  return candidates[0];
}

function aiBuildingScore(state: GameState, civ: Civ, city: City, building: NonNullable<(typeof BUILDING_BY_ID)[string]>): number {
  const cityState = cityStats(state, city);
  const yields = buildingBaseYields(state, building);
  const weights: Record<string, number> = { food: 1.15, production: 1.8, science: 1.55, culture: 1.35, gold: 1.1, faith: civ.religion ? 0.9 : 0.45 };
  let value = Object.entries(yields).reduce((sum, [yieldType, amount]) => sum + (amount ?? 0) * (weights[yieldType] ?? 0.7), 0);
  if (building.uniqueTo) value += 2;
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
  const units = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'builder').length;
  const queued = state.cities
    .filter((city) => city.owner === civ.id)
    .reduce((count, city) => count + city.production.filter((item) => item.kind === 'unit' && item.id === 'builder').length, 0);
  return units + queued;
}

export function desiredAICityCount(civ: Civ): number {
  return Math.min(10, 6 + Math.floor(eraIndex(civ.era) * 1.2));
}

function queuePreferredDistrict(state: GameState, civ: Civ, city: City, harborAllowed: boolean): boolean {
  if (districtCountForCity(state, city) >= maxDistricts(state, city)) return false;
  const avail = availableDistrictsForCity(state, city);
  const holySiteTarget = civ.aiVictoryGoal === 'religion' ? 2 : 1;
  const needsHolySite = !civ.religion && holySiteCommitments(state, civ) < holySiteTarget;
  const babylonDistrictKinds = civ.civ === 'babylon'
    ? new Set(state.tiles.filter((tile) => tile.owner === civ.id && tile.district?.complete)
      .map((tile) => DISTRICT_BY_ID[tile.district!.type]?.replaces ?? tile.district!.type))
    : undefined;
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
  const sorted = avail.slice().sort((a, b) => {
    const babylonPriority = (type: DistrictType) => babylonDistrictKinds &&
      !babylonDistrictKinds.has(DISTRICT_BY_ID[type]?.replaces ?? type) ? 200 : 0;
    const goalBonus = (type: DistrictType) => {
      const base = DISTRICT_BY_ID[type]?.replaces ?? type;
      if (civ.aiVictoryGoal === 'science' && base === 'campus') return 42;
      if (civ.aiVictoryGoal === 'culture' && base === 'theaterSquare') return 42;
      if (civ.aiVictoryGoal === 'religion' && base === 'holySite' && needsHolySite) return 42;
      if (civ.aiVictoryGoal === 'domination' && base === 'encampment') return 42;
      if (civ.aiVictoryGoal === 'diplomatic' && (base === 'commercialHub' || base === 'harbor')) return 25;
      return 0;
    };
    return (babylonPriority(b) + goalBonus(b) + (priority[b] ?? 0)) -
      (babylonPriority(a) + goalBonus(a) + (priority[a] ?? 0));
  });
  for (const type of sorted) {
    if (type === 'aqueduct' || type === 'neighborhood' || type === 'mbanza') continue;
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

function aiCityProduction(state: GameState, civ: Civ, city: City, highestCityProduction: () => number): void {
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
  const builders = state.units.filter((u) => u.owner === civ.id && u.type === 'builder').length;
  const builderCommitments = builderCommitmentCount(state, civ);
  const settlers = settlerCommitmentCount(state, civ);
  const improvements = state.tiles.filter((t) => t.owner === civ.id && t.improvement).length;
  const desiredCities = desiredAICityCount(civ);
  const stats = cityStats(state, city);
  const atWar = Object.values(civ.diplomacy).some((d) => d.war);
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
  if (projectedMilitary < minimumFieldForce) {
    const defender = chooseBestMilitaryUnit(state, civ, city);
    if (defender && queueItem(state, city, { kind: 'unit', id: defender.id, progress: 0 })) return;
  }

  // A land-only Domination force cannot close or fight through the sea gaps
  // around a coastal original capital. Build a small naval component during
  // that campaign instead of allowing the generic land-unit score to consume
  // every military commitment.
  if (atWar && civ.aiVictoryGoal === 'domination') {
    const target = state.cities.filter((candidate) => candidate.originalCapital && candidate.owner !== civ.id &&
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
  // Keep enough Settlers in the pipeline to expand toward the empire target.
  // At the old one-per-two-missing-cities ratio, a capital could queue only
  // three commitments and then wait too long for each new city to grow to pop 2.
  const desiredSettlerCommitments = Math.min(4, Math.max(1, Math.ceil((desiredCities - cities.length) / 1.5)));
  const hasReachableSite = cities.length < desiredCities && settlers < desiredSettlerCommitments &&
    hasReachableSettlementSite(state, civ, city);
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
  // Monuments are available as soon as a city is founded. New population-1
  // New population-1 cities without a Monument produce very little Culture
  // and stall the Civic tree, so build one after Settler commitments are met.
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
  if (needsHousing) {
    const aqueductTile = !hasDistrict(state, city, 'aqueduct') ? findDistrictTile(state, city, 'aqueduct') : null;
    if (aqueductTile && queueItem(state, city, { kind: 'district', id: 'aqueduct', q: aqueductTile.q, r: aqueductTile.r, progress: 0 })) return;
    if (!hasDistrict(state, city, 'neighborhood')) {
      const districtType = civ.civ === 'kongo' ? 'mbanza' : 'neighborhood';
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
  // Amanitore's City Planner agenda always seeks to fill each city's
  // population-based District capacity; give that plan priority over routine
  // peacetime military production when a legal, placeable District exists.
  if (civ.civ === 'nubia' && queuePreferredDistrict(state, civ, city, harborAllowed)) return;
  // Keep a minimum field force even in peace, then add reserves when fighting.
  // The previous one-unit-per-city target left the AI unable to explore or
  // defend once its starting army was lost.
  const domination = civ.aiVictoryGoal === 'domination';
  const militaryTarget = cities.length * (atWar ? 2.5 : domination ? 1.0 : barbarianThreat ? 1.25 : 0.8) +
    (atWar ? 3 : domination ? 1 : barbarianThreat ? 1 : 0);
  const cityCanSupportMilitary = atWar || domination || barbarianThreat ||
    stats.yields.production >= highestCityProduction() * 0.8;
  if (projectedMilitary < militaryTarget && cityCanSupportMilitary) {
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
  if (civ.civ !== 'nubia' && queuePreferredDistrict(state, civ, city, harborAllowed)) return;
  // Buildings: compare yield value with the time this city must invest.
  const buildings = availableBuildingsForCity(state, city);
  if (buildings.length > 0) {
    const arabianReligion = civ.civ === 'arabia' && !civ.leaderVariantId && civ.religion !== null
      ? state.religions.find((religion) => religion.id === civ.religion)
      : undefined;
    const scoredBuildings = buildings.map((building) => {
      const specialBonus = (building: (typeof buildings)[number]) => arabianReligion && building.worshipBelief &&
        arabianReligion.beliefs.includes(building.worshipBelief) ? 12 : 0;
      return { building, score: aiBuildingScore(state, civ, city, building) + specialBonus(building) };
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
  unit.aiSettleTarget = { q: spot.q, r: spot.r };
  delete unit.aiSettleRetryTurn;
  moveToward(state, unit, spot.q, spot.r);
}

function aiBuilder(state: GameState, civ: Civ, unit: Unit): void {
  const tile = getTile(state, unit.q, unit.r);
  if (!tile) return;
  const valid = validImprovementsForTile(state, unit, tile);
  // Ramses's Ma'at agenda explicitly directs the AI to clear removable
  // features before it decides which improvement to place on that tile.
  if (civ.civ === 'egypt' && civ.leaderVariantId === 'ramsesII' && canHarvestFeature(state, unit)) {
    if (harvestFeature(state, unit).ok) return;
  }
  if (valid.length > 0) {
    // Prefer an improvement matching the tile's resource.
    const match = valid.find((imp) => imp.resource === tile.resource) ??
      valid.find((imp) => imp.id === 'farm') ?? valid[0];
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
    if (validImprovementsForTile(state, builderAtTarget, t).length === 0) continue;
    const clearableFeature = ['forest', 'rainforest', 'marsh'].includes(t.feature ?? '');
    const ramsesFeatureTarget = civ.civ === 'egypt' && civ.leaderVariantId === 'ramsesII' && clearableFeature;
    let score = (t.resource ? 8 : 0) + (ramsesFeatureTarget || t.feature === 'forest' ? 1 : 0) - d;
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
      if (validHere.length > 0) buildImprovement(state, unit, validHere[0].id);
    } else {
      if (!bestPath || !moveAlongPath(state, unit, bestPath)) {
        const nearest = nearestOwnCity(state, civ, tile, unit);
        if (nearest) moveTowardOwnCity(state, unit, nearest);
      }
    }
  } else {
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
  const city = cityAt(state, unit.q, unit.r);
  if (city && city.owner === civ.id) {
    if (civ.tradeRoutes.length < tradeRouteCapacity(state, civ)) {
      if (establishRouteWithUnit(state, unit).ok) return;
    }
  }
  const here = getTile(state, unit.q, unit.r);
  if (!here) return;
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
      const ready = army.filter((candidate) => hexDistance(candidate.q, candidate.r, targetCity.q, targetCity.r) <= 4).length;
      if (ready < needed) {
        // Count units already sent this turn that are still travelling, so the
        // army moves no more than the required staging force each turn.
        const alreadyTravelling = army.filter((candidate) => candidate.movedThisTurn &&
          hexDistance(candidate.q, candidate.r, targetCity.q, targetCity.r) > 4).length;
        const remainingRalliers = Math.max(0, needed - ready - alreadyTravelling);
        const home = state.cities.find((city) => city.owner === civ.id && city.isCapital) ??
          state.cities.find((city) => city.owner === civ.id);
        const reserveCount = Math.min(army.length - needed, Math.max(2, Math.ceil(state.cities.filter((city) => city.owner === civ.id).length * 0.5)));
        const homeGuardIds = new Set(home ? army.slice().sort((a, b) =>
          hexDistance(a.q, a.r, home.q, home.r) - hexDistance(b.q, b.r, home.q, home.r) || a.id - b.id)
          .slice(0, reserveCount).map((candidate) => candidate.id) : []);
        const rallyCandidates = army.filter((candidate) => !homeGuardIds.has(candidate.id) &&
          UNIT_BY_ID[candidate.type]?.domain === 'land' && candidate.escortedBy === undefined &&
          !candidate.movedThisTurn &&
          !state.tiles.some((tile) => tile.barbCamp && hexDistance(candidate.q, candidate.r, tile.q, tile.r) <= 3))
          .sort((a, b) => Number(UNIT_BY_ID[b.type]?.class === 'siege') - Number(UNIT_BY_ID[a.type]?.class === 'siege') ||
            hexDistance(a.q, a.r, targetCity.q, targetCity.r) -
            hexDistance(b.q, b.r, targetCity.q, targetCity.r) || a.id - b.id)
          .filter((candidate) => hexDistance(candidate.q, candidate.r, targetCity.q, targetCity.r) > 4)
          .slice(0, remainingRalliers);
        if (rallyCandidates.some((candidate) => candidate.id === unit.id)) {
          const path = aiWarStagingPath(state, unit, rallyTargetId, targetCity);
          if (path?.tiles.length && moveAlongPath(state, unit, path.tiles)) {
            traceDecision?.('gather-for-domination', { q: targetCity.q, r: targetCity.r });
          } else {
            unit.moves = 0;
            unit.movedThisTurn = true;
            traceDecision?.(path ? 'gather-for-domination-stalled' : 'gather-for-domination-no-path',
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
  const conquestCapital = civ.aiVictoryGoal === 'domination'
    ? state.cities.filter((city) => city.originalCapital && city.owner !== civ.id && civ.diplomacy[city.owner]?.war)
      .sort((a, b) => hexDistance(unit.q, unit.r, a.q, a.r) - hexDistance(unit.q, unit.r, b.q, b.r) || a.id - b.id)[0]
    : undefined;
  const atConquestFront = !!conquestCapital && hexDistance(unit.q, unit.r, conquestCapital.q, conquestCapital.r) <= 4;
  if (conquestCapital && canAttackCity(state, unit, conquestCapital)) {
    resolveCityCombat(state, unit, conquestCapital);
    traceDecision?.('domination-capital-strike', { q: conquestCapital.q, r: conquestCapital.r });
    return;
  }
  const retreatThreshold = atConquestFront ? 20 : 45;
  if (unit.hp < retreatThreshold || (unit.hp < 55 && nearbyCamp && !campSupport && !atConquestFront)) {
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
      const targetCity = state.cities.filter((city) => city.originalCapital && city.owner !== civ.id &&
        civ.diplomacy[city.owner]?.war)
        .sort((a, b) => hexDistance(unit.q, unit.r, a.q, a.r) - hexDistance(unit.q, unit.r, b.q, b.r) || a.id - b.id)[0];
      if (targetCity) {
        const siegeGap = dominationSiegeRingGap(state, unit, targetCity);
        if (siegeGap && moveAlongPath(state, unit, siegeGap.tiles)) {
          traceDecision?.('domination-siege-ring', { q: targetCity.q, r: targetCity.r });
          return;
        }
      }
      if (targetCity && moveAndAttack(state, unit, targetCity.q, targetCity.r)) {
        traceDecision?.('domination-capital-assault', { q: targetCity.q, r: targetCity.r });
        return;
      }
    }
    // Choose a military objective by value and travel cost. Counting friendly
    // units already near an objective nudges reinforcements toward the same
    // front while leaving room to intercept immediate threats.
    const objectives: Array<{ tile: Tile; value: number }> = [];
    for (const city of state.cities) {
      if (city.owner === civ.id || !civ.diplomacy[city.owner]?.war) continue;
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
      const threatenedOwnCity = state.cities.some((city) => city.owner === civ.id &&
        tileDistance(tile, getTile(state, city.q, city.r) ?? tile) <= 4);
      const value = (civilian ? 27 : 21) + (threatenedOwnCity ? 12 : 0) + (enemy.hp < 50 ? 8 : 0) +
        Math.min(6, (def.strength ?? def.rangedStrength ?? 0) / 10);
      objectives.push({ tile, value });
    }
    const friendlyArmy = militaryUnits(state, civ).filter((friendly) => friendly.id !== unit.id);
    const scoredObjectives = objectives.map(({ tile, value }) => {
      const distance = tileDistance(here, tile);
      const nearbyCommitment = friendlyArmy.filter((friendly) =>
        tileDistance(getTile(state, friendly.q, friendly.r) ?? tile, tile) <= 2).length;
      const threat = state.units.some((enemy) => enemy.owner !== civ.id && enemy.q === tile.q && enemy.r === tile.r &&
        (enemy.owner === -1 || !!civ.diplomacy[enemy.owner]?.war)) ? 5 : 0;
      return { tile, score: value - distance * 1.25 - Math.max(0, nearbyCommitment - 2) * 5 + threat, distance };
    }).sort((a, b) => b.score - a.score || a.distance - b.distance || a.tile.q - b.tile.q || a.tile.r - b.tile.r);
    const objective = scoredObjectives.find(({ tile }) => !!findPath(state, unit, tile.q, tile.r) ||
      !!findPathToAdjacent(state, unit, tile.q, tile.r));
    if (objective && moveAndAttack(state, unit, objective.tile.q, objective.tile.r)) {
      traceDecision?.('war-objective-before-camp', { q: objective.tile.q, r: objective.tile.r });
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
      if (defenders === 0 && tileDistance(here, nt) > 0) {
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
    else aiBuilder(state, civ, unit);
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
  for (const unit of availableUnitsForCiv(state, civ)) {
    if (!unit.resource || RESOURCE_BY_ID[unit.resource]?.kind !== 'strategic') continue;
    if (gameHasExpansion(state, 'gatheringStorm')) {
      const stock = civ.strategicStockpile[unit.resource] ?? 0;
      const target = Math.max(10, (unit.resourceCost ?? 1) * 2);
      if (stock < target) needs.set(unit.resource,
        Math.max(needs.get(unit.resource) ?? 0, Math.ceil(target - stock)));
    } else if (strategicResourceAccessCount(state, civ, unit.resource) < 1) {
      needs.set(unit.resource, 1);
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
  return [...needs].map(([resourceId, amount]) => ({ resourceId, amount }));
}

export function resourceTradeNeed(state: GameState, civ: Civ): { resourceId: string; amount: number } | undefined {
  return resourceTradeNeeds(state, civ)[0];
}

/** Keep the seller's minimum usable supply before making an AI resource deal. */
function aiCanSellResource(state: GameState, seller: Civ, resourceId: string, amount: number,
  sellerNeeds?: { resourceId: string; amount: number }[]): boolean {
  const resource = RESOURCE_BY_ID[resourceId];
  if (!resource) return false;
  if (resource.kind === 'luxury') return !(sellerNeeds ?? resourceTradeNeeds(state, seller)).some((need) => need.resourceId === resourceId);
  if (resource.kind !== 'strategic') return false;
  const demandedUnits = availableUnitsForCiv(state, seller).filter((unit) => unit.resource === resourceId);
  if (gameHasExpansion(state, 'gatheringStorm')) {
    const reserve = demandedUnits.length
      ? Math.max(10, ...demandedUnits.map((unit) => (unit.resourceCost ?? 1) * 2))
      : 0;
    return (seller.strategicStockpile[resourceId] ?? 0) - amount >= reserve;
  }
  const reserve = demandedUnits.length ? 1 : 0;
  return strategicResourceAccessCount(state, seller, resourceId) - amount >= reserve;
}

function aiDiplomacy(state: GameState, civ: Civ, observeTrade?: AITradeObserver, observePeace?: AIPeaceObserver): void {
  const majors = state.civs.filter((c) => !c.isCityState && c.alive && c.id !== civ.id);
  const myStrength = militaryStrength(state, civ);
  const martialCivs = new Set(['aztec', 'granColombia', 'hungary', 'macedon', 'mongolia', 'norway', 'rome', 'scythia', 'zulu']);
  const commercialCivs = new Set(['cree', 'dutch', 'mali', 'portugal', 'spain', 'venice']);
  const martial = martialCivs.has(civ.civ);
  const commercial = commercialCivs.has(civ.civ);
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
  let wars = 0;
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
    return declareWar(state, civ.id, other.id, type);
  };
  for (const other of majors) {
    const d = civ.diplomacy[other.id];
    if (!d?.met) continue;
    // Leave first contact with a human for the player's greeting choice; AI–AI
    // introductions can still complete automatically.
    if (!d.greeted && !d.war && !other.isHuman) greetCiv(state, civ.id, other.id);
    if (d.war) {
      wars++;
      if (d.peaceOfferPending && d.peaceOfferTerms?.toCivId === civ.id && !other.isHuman) {
        const terms = d.peaceOfferTerms;
        const offererGoldBefore = other.gold;
        const recipientGoldBefore = civ.gold;
        const outcome = resolveAIPeaceOffer(state, civ.id, other.id);
        observePeace?.(state, civ, { offererId: other.id, recipientId: civ.id, outcome, terms,
          balances: { offererBefore: offererGoldBefore, recipientBefore: recipientGoldBefore,
            offererAfter: other.gold, recipientAfter: civ.gold } });
        if (outcome === 'accepted') wars--;
        // Resolve one incoming offer before considering a counteroffer from
        // this civilization on the same AI turn.
        continue;
      }
      if (d.warTurns >= 6) {
        const rng = new RNG(state.rngState);
        const otherStrength = militaryStrength(state, other);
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
              if (!humanView.peaceOfferPending && (d.peaceOfferDeclinedUntilTurn ?? 0) <= state.turn) {
                d.peaceOfferPending = true;
                humanView.peaceOfferPending = true;
                const returnCity = losing
                  ? state.cities.find((city) => city.owner === civ.id && !city.isCapital && city.originalOwner === other.id &&
                    state.cities.filter((owned) => owned.owner === civ.id).length > 1)
                  : undefined;
                const peaceOfferTerms = {
                  fromCivId: civ.id,
                  toCivId: other.id,
                  goldFromOfferer: losing ? Math.min(civ.gold, d.warTurns * 10) : 0,
                  goldFromRecipient: losing ? 0 : Math.min(other.gold, d.warTurns * 10),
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
        } else if (d.warTurns > (civ.aiVictoryGoal === 'domination' ? 240 : 24)) {
            makePeace(state, civ.id, other.id);
            wars--;
          } else {
            if (createAIPeaceOffer(state, civ.id, other.id, losing)) {
              observePeace?.(state, civ, { offererId: civ.id, recipientId: other.id,
                outcome: 'offered', terms: d.peaceOfferTerms });
            }
          }
        }
      }
      continue;
    }
    if (d.peaceTurns > 0) continue;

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
    if (d.greeted && d.attitude > -10) {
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
      const tradeCandidates = tradeNeeds.map((candidate) => ({ ...candidate,
        available: tradeableResourceOptions(state, candidate.seller.id).find((entry) =>
          entry.resourceId === candidate.need.resourceId && entry.available >= candidate.need.amount),
        canSell: aiCanSellResource(state, candidate.seller, candidate.need.resourceId, candidate.need.amount,
          candidate.sellerNeeds),
      }));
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
        const amount = Math.min(available.available, need.amount);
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
              amount, kind: available.kind, outcome: 'offer-pending' });
          } else {
            observeTrade?.(state, civ, { buyerId: buyer.id, sellerId: seller.id, resourceId: available.resourceId,
              amount, kind: available.kind, outcome: 'blocked-by-pending-offer' });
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
            amount, kind: available.kind, outcome: transfer.ok ? 'completed' : 'transfer-failed' });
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
    const otherStrength = militaryStrength(state, other);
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
    const conquestIntent = civ.aiVictoryGoal === 'domination';
    if (!conquestIntent && !d.friendship && attitude >= (martial ? 32 : commercial ? 18 : 24) &&
        myStrength < otherStrength * (martial ? 1.25 : 1.8)) {
      declareFriendship(state, civ.id, other.id);
    }
    const aggressionThreshold = martial ? -15 : -30;
    const strengthRatio = conquestIntent ? 0.45 : martial ? 1.2 : commercial ? 1.7 : 1.5;
    const rallyingForThisCiv = civ.flags[AI_WAR_RALLY_TARGET_FLAG] === other.id + 1;
    if (wars < 2 && !d.friendship && myStrength > otherStrength * strengthRatio &&
        (conquestIntent || rallyingForThisCiv || attitude < aggressionThreshold && roll < (martial ? 0.12 : 0.04))) {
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
              if (declarePreparedWar(other, 'territorialExpansion')) wars++;
            } else if (!d.denounced && canDeclareTerritorialExpansionWar(state, civ.id, other.id).reason?.startsWith('Formal War is available')) {
              // Prepare the early Territorial Expansion Casus Belli instead of
              // spending Chandragupta's opportunity on a Surprise War.
              denounce(state, civ.id, other.id);
            }
          } else if (civ.civ === 'scotland' && civ.leader === 'Robert the Bruce' && canDeclareLiberationWar(state, civ.id, other.id).ok) {
            if (declarePreparedWar(other, 'liberation')) wars++;
          } else if (civ.age === 'golden' && civ.ageDedications?.includes('toArms')) {
            if (canDeclareGoldenAgeWar(state, civ.id, other.id).ok) {
              if (declarePreparedWar(other, 'goldenAge')) wars++;
            } else if (!d.denounced) {
              denounce(state, civ.id, other.id);
            }
          } else if (canDeclareHolyWar(state, civ.id, other.id).ok) {
              if (declarePreparedWar(other, 'holy')) wars++;
          } else if (!d.denounced && canDeclareHolyWar(state, civ.id, other.id).reason?.startsWith('Formal War is available')) {
            denounce(state, civ.id, other.id);
          } else if (canDeclareTerritorialExpansionWar(state, civ.id, other.id).ok) {
            if (declarePreparedWar(other, 'territorialExpansion')) wars++;
          } else if (!d.denounced && canDeclareTerritorialExpansionWar(state, civ.id, other.id).reason?.startsWith('Formal War is available')) {
            denounce(state, civ.id, other.id);
          } else {
            if (declarePreparedWar(other, 'surprise')) wars++;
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
  const desiredCities = Math.min(10, 6 + Math.floor(eraIndex(civ.era) * 1.2));
  const settlers = settlerCommitmentCount(state, civ);
  if (civ.gold >= 500 && cities.length < desiredCities && settlers === 0) {
    const ordered = cities.slice().sort((a, b) => cityStats(state, b).yields.production - cityStats(state, a).yields.production);
    for (const city of ordered) {
      if (buyWithGold(state, city, 'unit', 'settler').ok) return;
    }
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
    if (!escort || escort.type === 'keshig' || escort.type === 'jong') continue;
    const immediateBarbarian = state.units.some((enemy) => enemy.owner === -1 && isMilitary(enemy) &&
      !!civ.visible[tileKey(enemy.q, enemy.r)] && hexDistance(settler.q, settler.r, enemy.q, enemy.r) <= 2);
    if (!immediateBarbarian) releaseMovementEscort(state, settler);
  }
  if (civ.civ === 'mongolia' || civ.civ === 'indonesia') {
    const escorts = state.units.filter((unit) => unit.owner === civ.id &&
      (civ.civ === 'mongolia' ? unit.type === 'keshig' : unit.type === 'jong'));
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
  }
  adoptBestGovernment(state, civ);
  aiOttomanIbrahim(state, civ);
  if (civ.flags.aiSeafaringBootstrapPending !== undefined &&
      (civ.techs.includes('shipbuilding') || state.units.some((unit) =>
        unit.owner === civ.id && unit.type === 'settler' && !!unit.aiSettleTarget))) {
    delete civ.flags.aiSeafaringBootstrapPending;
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
    // Settler derail the whole early technology tree; pursue ocean access only
    // after the empire has established a basic research base.
    : civ.techs.length >= 12 && !civ.techs.includes('cartography') ? 'cartography' : undefined;
  if (needsEmbarkation && navigationGoal && civ.researchGoal !== navigationGoal &&
      techRoute(state, civ, navigationGoal)) {
    startResearch(state, civ, navigationGoal);
  }
  // Make sure something is always being researched.
  if (!civ.researching) {
    const target = preferredAITechGoal(state, civ, civ.aiVictoryGoal!);
    if (target) startResearch(state, civ, target);
  }
  if (!civ.civic) {
    const target = preferredAICivicGoal(state, civ, civ.aiVictoryGoal!);
    if (target) startCivic(state, civ, target);
  }
  aiReligion(state, civ);
  aiGreatPeople(state, civ);
  const productionCities = state.cities.filter((city) => city.owner === civ.id);
  let cachedHighestCityProduction: number | undefined;
  const highestCityProduction = () => cachedHighestCityProduction ??= Math.max(1,
    ...productionCities.map((city) => cityStats(state, city).yields.production));
  for (const city of productionCities) aiCityProduction(state, civ, city, highestCityProduction);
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
    aiUnit(state, civ, unit, observeUnit ? (reason, target) => {
      decisionReason = reason;
      decisionTarget = target;
    } : undefined);
    if (observeUnit) {
      const observation: AIUnitTurnObservation = {
        unitId: unit.id, type: unit.type, q: unit.q, r: unit.r,
        movesBefore: before.moves, movesAfter: unit.moves, hpBefore: before.hp, hpAfter: unit.hp,
        escortedBefore: before.escorted, attacked: (unit.attacksThisTurn ?? 0) > before.attacks,
        moved: unit.q !== before.q || unit.r !== before.r,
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
