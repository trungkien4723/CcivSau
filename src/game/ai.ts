import type { City, Civ, DistrictType, GameState, Tile, TradeTableOffer, Unit, UnitDef } from './types';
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
  availableBuildingsForCity, availableDistrictsForCity, availableProjectsForCity, availableUnitsForCiv,
  bestSettleSpot, buyWithFaith, buyWithGold, canFoundCity, districtCountForCity, findDistrictTile, findWonderTile,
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
  formMovementEscort, movementEscortBlocker,
} from './units';
import {
  canEnterTile, cityAt, findPath, findPathToAdjacent, getCiv, getTile, isAtWar, isWater, mountainsShareRange, tileDistance,
  tileNeighbors, unitsAt,
} from './map';
import {
  availableCivics, availableTechs, startCivic, startResearch,
} from './research';
import {
  availableBeliefs, availablePantheons, availableReligionNames, canFoundPantheon, canFoundReligion, canLaunchInquisition, canRemoveHeresy, evangelizeBelief, evangelizeBeliefOptions,
  foundPantheon, foundReligionWithProphet, launchInquisition, removeHeresy,
} from './religion';
import { activateGreatPersonUnit, availableGreatPeople, canActivateGreatPersonUnit, canRecruit, greatPersonActivationTargets, greatGeneralPromotionTargets, greatGeneralCombatStrengthTargets, greatAdmiralCityStateTakeoverTargets, greatAdmiralPromotionTargets, retireGreatGeneralForPromotion, retireGreatGeneralForCombatStrength, retireGreatAdmiralForPromotion, retireGreatAdmiralToCityState, recruitGreatPerson } from './greatPeople';
import { canDeclareGoldenAgeWar, canDeclareHolyWar, canDeclareLiberationWar, canDeclareTerritorialExpansionWar, canMakePeace, declareFriendship, declareWar, denounce, ensureDiplomacy, greetCiv, makePeace, sendEnvoy } from './diplomacy';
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
import { gameSpeedCostMultiplier } from './speed';
import { assignGovernor, availableGovernorPromotions, promoteGovernor, recruitGovernor } from './governors';

function isMilitary(unit: Unit): boolean {
  const def = UNIT_BY_ID[unit.type];
  return !!def && unit.type !== 'militaryEngineer' && !['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'greatPerson'].includes(def.class);
}

function militaryUnits(state: GameState, civ: Civ): Unit[] {
  return state.units.filter((u) => u.owner === civ.id && isMilitary(u));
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

function nearestOwnCity(state: GameState, civ: Civ, from: Tile): City | undefined {
  let best: City | undefined;
  let bestDist = Infinity;
  for (const c of state.cities) {
    if (c.owner !== civ.id) continue;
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

function moveAndAttack(state: GameState, unit: Unit, targetQ: number, targetR: number): boolean {
  const tile = getTile(state, unit.q, unit.r);
  const target = getTile(state, targetQ, targetR);
  if (!tile || !target) return false;
  const def = UNIT_BY_ID[unit.type];
  if (!def) return false;
  const targetDistrictType = target.district && (DISTRICT_BY_ID[target.district.type]?.replaces ?? target.district.type);
  if (targetDistrictType === 'encampment' && target.district?.complete && !target.district.pillaged && target.owner !== unit.owner) {
    const distanceToDistrict = tileDistance(tile, target);
    const rangeToDistrict = isRangedUnit(unit) ? (def.range ?? 2) : 1;
    if (distanceToDistrict <= rangeToDistrict && attackWhileAble(state, unit)) return true;
    if (unit.moves > 0) {
      const path = findPathToAdjacent(state, unit, targetQ, targetR);
      if (path && path.tiles.length > 0) moveAlongPath(state, unit, path.tiles);
    }
    if (unit.moves > 0 || !unit.hasAttacked) attackWhileAble(state, unit);
    return true;
  }
  const dist = tileDistance(tile, target);
  const range = isRangedUnit(unit) ? (def.range ?? 2) : 1;
  if (dist <= range && attackWhileAble(state, unit)) return true;
  if (dist <= range) return false;
  if (isRangedUnit(unit)) {
    // Move into range.
    moveToward(state, unit, targetQ, targetR);
    if (unit.moves > 0 || !unit.hasAttacked) attackWhileAble(state, unit);
    return true;
  }
  // Melee: keep one movement point for the attack.
  const budget = Math.max(0, unit.moves - 1);
  if (budget > 0) {
    const path = findPathToAdjacent(state, unit, targetQ, targetR);
    if (path && path.tiles.length > 0) moveAlongPath(state, unit, path.tiles);
  }
  if (unit.moves > 0 || !unit.hasAttacked) attackWhileAble(state, unit);
  return true;
}

function chooseBestMilitaryUnit(state: GameState, civ: Civ, city: City): UnitDef | undefined {
  const avail = availableUnitsForCiv(state, civ).filter((u) =>
    !u.faithCost && u.id !== 'militaryEngineer' && !['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist'].includes(u.class) && !unitBuildBlocker(state, civ, u, city),
  );
  if (avail.length === 0) return undefined;
  avail.sort((a, b) => {
    const sa = (a.strength ?? 0) + (a.rangedStrength ?? a.bombardStrength ?? 0) * 0.7 + eraIndex(a.era) * 4;
    const sb = (b.strength ?? 0) + (b.rangedStrength ?? b.bombardStrength ?? 0) * 0.7 + eraIndex(b.era) * 4;
    return sb - sa;
  });
  return avail[0];
}

function settlerCommitmentCount(state: GameState, civ: Civ): number {
  const units = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'settler').length;
  const queued = state.cities
    .filter((city) => city.owner === civ.id)
    .reduce((count, city) => count + city.production.filter((item) => item.kind === 'unit' && item.id === 'settler').length, 0);
  return units + queued;
}

function queuePreferredDistrict(state: GameState, civ: Civ, city: City, harborAllowed: boolean): boolean {
  if (districtCountForCity(state, city) >= maxDistricts(state, city)) return false;
  const avail = availableDistrictsForCity(state, city);
  const babylonDistrictKinds = civ.civ === 'babylon'
    ? new Set(state.tiles.filter((tile) => tile.owner === civ.id && tile.district?.complete)
      .map((tile) => DISTRICT_BY_ID[tile.district!.type]?.replaces ?? tile.district!.type))
    : undefined;
  const priority: Record<string, number> = {
    campus: 100, commercialHub: 92, harbor: 86, royalDockyard: 86, holySite: civ.religion ? 72 : 155, lavra: civ.religion ? 72 : 155, theaterSquare: 62,
    industrialZone: 58, hansa: 58, encampment: 48, thanh: 48, aqueduct: 52, entertainmentComplex: 36, streetCarnival: 36,
    neighborhood: 30, mbanza: 30, spaceport: 200,
  };
  const sorted = avail.slice().sort((a, b) => {
    const babylonPriority = (type: DistrictType) => babylonDistrictKinds &&
      !babylonDistrictKinds.has(DISTRICT_BY_ID[type]?.replaces ?? type) ? 200 : 0;
    return (babylonPriority(b) + (priority[b] ?? 0)) - (babylonPriority(a) + (priority[a] ?? 0));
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

function aiCityProduction(state: GameState, civ: Civ, city: City): void {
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
  const builders = state.units.filter((u) => u.owner === civ.id && u.type === 'builder').length;
  const settlers = settlerCommitmentCount(state, civ);
  const improvements = state.tiles.filter((t) => t.owner === civ.id && t.improvement).length;
  const desiredCities = Math.min(10, 6 + Math.floor(eraIndex(civ.era) * 1.2));
  const stats = cityStats(state, city);
  const atWar = Object.values(civ.diplomacy).some((d) => d.war);

  // Settlers early; Provision allows them without reducing the city below its current population.
  if (cities.length < desiredCities && (city.pop >= 2 || hasGovernorPromotion(state, city.id, 'magnus', 'provision')) &&
      settlers === 0 && city.production.length === 0) {
    if (queueItem(state, city, { kind: 'unit', id: 'settler', progress: 0 })) return;
  }
  // Faith is the gateway to a religion: finish the Holy Site, then a Shrine.
  if (!civ.religion && !state.religions.some((r) => r.founder === civ.id)) {
    if (hasDistrict(state, city, 'holySite')) {
      if (!city.buildings.includes('shrine') && availableBuildingsForCity(state, city).some((b) => b.id === 'shrine')) {
        if (queueItem(state, city, { kind: 'building', id: 'shrine', progress: 0 })) return;
      }
    } else if (availableDistrictsForCity(state, city).includes('holySite')) {
      const tile = findDistrictTile(state, city, 'holySite');
      if (tile && queueItem(state, city, { kind: 'district', id: 'holySite', q: tile.q, r: tile.r, progress: 0 })) return;
    }
  }
  // Builders keep the empire's tiles productive, but do not overbuild them.
  if ((builders === 0 || improvements < cities.length) && builders < (civ.religion ? 2 : 1)) {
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
  const militaryTarget = cities.length + (atWar ? 4 : 1);
  if (military.length < militaryTarget) {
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
  // Buildings: cheap and useful first.
  const buildings = availableBuildingsForCity(state, city);
  const built = cityStats(state, city).buildings;
  if (buildings.length > 0) {
    buildings.sort((a, b) => {
      const score = (b: typeof a) => {
        let s = 0;
        if (b.uniqueTo) s += 20;
        const arabianReligion = civ.civ === 'arabia' && !civ.leaderVariantId && civ.religion !== null
          ? state.religions.find((religion) => religion.id === civ.religion)
          : undefined;
        if (arabianReligion && b.worshipBelief && arabianReligion.beliefs.includes(b.worshipBelief)) s += 60;
        if (['monument', 'granary', 'shrine', 'library', 'market', 'amphitheater', 'temple', 'workshop', 'university', 'bank', 'factory'].includes(b.id)) s += 18;
        for (const v of Object.values(buildingBaseYields(state, b))) s += (v ?? 0) * 2;
        s -= b.cost / 20;
        return s;
      };
      return score(b) - score(a);
    });
    const pick = buildings[0];
    if (pick && pick.cost < stats.yields.production * 35) {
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
  void built;
}

function aiSettler(state: GameState, civ: Civ, unit: Unit): void {
  const cities = state.cities.filter((c) => c.owner === civ.id);
  const desired = Math.min(9, 4 + Math.floor(eraIndex(civ.era) / 2));
  const here = getTile(state, unit.q, unit.r);
  if (!here) return;
  if (canFoundCity(state, unit.owner, unit.q, unit.r).ok) {
    if (foundCityWithUnit(state, unit).ok) return;
  }
  // The city target is an AI planning preference, not a Settler unit action.
  // Never consume an extra Settler to grant population (Civ VI has no such rule).
  if (cities.length >= desired) return;
  const spot = bestSettleSpot(state, civ, unit.q, unit.r, 14);
  if (!spot) {
    const nearest = nearestOwnCity(state, civ, here);
    if (nearest) moveToward(state, unit, nearest.q, nearest.r);
    return;
  }
  if (spot.q === unit.q && spot.r === unit.r) {
    if (foundCityWithUnit(state, unit).ok) return;
  }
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
  let bestScore = -Infinity;
  for (const t of state.tiles) {
    if (t.owner !== civ.id) continue;
    if (t.improvement || t.district || t.wonder || t.naturalWonder) continue;
    if (t.terrain === 'mountain' || t.terrain === 'ocean') continue;
    const d = tileDistance(tile, t);
    if (d > 10) continue;
    const clearableFeature = ['forest', 'rainforest', 'marsh'].includes(t.feature ?? '');
    const ramsesFeatureTarget = civ.civ === 'egypt' && civ.leaderVariantId === 'ramsesII' && clearableFeature;
    let score = (t.resource ? 8 : 0) + (ramsesFeatureTarget || t.feature === 'forest' ? 1 : 0) - d;
    if (t.resource) score += 4;
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  if (best) {
    if (best.q === unit.q && best.r === unit.r) {
      const validHere = validImprovementsForTile(state, unit, best);
      if (validHere.length > 0) buildImprovement(state, unit, validHere[0].id);
    } else {
      moveToward(state, unit, best.q, best.r);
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
    const nearest = nearestOwnCity(state, civ, tile);
    if (nearest) moveToward(state, unit, nearest.q, nearest.r);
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
  const nearest = nearestOwnCity(state, civ, here);
  if (nearest) moveToward(state, unit, nearest.q, nearest.r);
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

function aiMilitary(state: GameState, civ: Civ, unit: Unit): void {
  const here = getTile(state, unit.q, unit.r);
  if (!here) return;
  if (civ.leaderVariantId === 'qinUnifier' && canConvertAdjacentBarbarians(state, unit)) {
    convertAdjacentBarbarians(state, unit);
    return;
  }
  // Heal badly damaged units.
  if (unit.hp < 45) {
    const nearest = nearestOwnCity(state, civ, here);
    if (nearest) {
      const nt = getTile(state, nearest.q, nearest.r);
      if (nt && tileDistance(here, nt) <= 1) {
        unit.fortified = 1;
        unit.moves = 0;
        return;
      }
      moveToward(state, unit, nearest.q, nearest.r);
      return;
    }
  }
  // Attack anything in range.
  if (attackWhileAble(state, unit)) return;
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
      return;
    }
  }

  const wars = Object.values(civ.diplomacy).filter((d) => d.war).length;
  if (wars > 0) {
    const target = nearestEnemyCity(state, civ, here);
    const targetTile = target ? getTile(state, target.q, target.r) : undefined;
    const targetDistance = targetTile ? tileDistance(here, targetTile) : Infinity;
    const enemyEncampment = state.tiles.filter((candidate) => candidate.owner !== civ.id && candidate.owner !== undefined &&
      civ.diplomacy[candidate.owner]?.war && candidate.district?.complete && !candidate.district.pillaged &&
      (candidate.district.type === 'encampment' || DISTRICT_BY_ID[candidate.district.type]?.replaces === 'encampment'))
      .sort((a, b) => tileDistance(here, a) - tileDistance(here, b))[0];
    if (enemyEncampment && tileDistance(here, enemyEncampment) < targetDistance) {
      if (moveAndAttack(state, unit, enemyEncampment.q, enemyEncampment.r)) return;
    } else if (target) {
      if (moveAndAttack(state, unit, target.q, target.r)) return;
    }
    // Hunt enemy units near our cities.
    let best: Unit | undefined;
    let bestDist = Infinity;
    for (const other of state.units) {
      if (other.owner === civ.id) continue;
      const otherCiv = getCiv(state, other.owner);
      if (other.owner !== -1 && !civ.diplomacy[other.owner]?.war) continue;
      void otherCiv;
      const t = getTile(state, other.q, other.r);
      if (!t) continue;
      const d = tileDistance(here, t);
      if (d < bestDist) {
        bestDist = d;
        best = other;
      }
    }
    if (best && bestDist <= 8) {
      if (moveAndAttack(state, unit, best.q, best.r)) return;
    }
  }

  // Clear barbarian camps near our territory.
  const camp = nearestBarbCamp(state, civ, unit, here);
  if (camp) {
    const d = tileDistance(here, camp);
    if (d <= 8) {
      if (d <= 1 && unit.moves > 0) {
        moveAlongPath(state, unit, [camp]);
        return;
      }
      const path = findPath(state, unit, camp.q, camp.r) ?? findPathToAdjacent(state, unit, camp.q, camp.r);
      if (path) moveAlongPath(state, unit, path.tiles);
      return;
    }
  }

  // Garrison undefended cities.
  const nearest = nearestOwnCity(state, civ, here);
  if (nearest) {
    const nt = getTile(state, nearest.q, nearest.r);
    if (nt) {
      const defenders = state.units.filter((u) => u.owner === civ.id && isMilitary(u) && tileDistance(getTile(state, u.q, u.r)!, nt) <= 1).length;
      if (defenders === 0 && tileDistance(here, nt) > 0) {
        moveToward(state, unit, nearest.q, nearest.r);
        return;
      }
    }
  }
  // Otherwise explore.
  const target = nearestUnexplored(state, civ, unit, here, 16);
  if (target) {
    moveToward(state, unit, target.q, target.r);
    return;
  }
  if (nearest) {
    const nt = getTile(state, nearest.q, nearest.r);
    if (nt && tileDistance(here, nt) > 1) {
      moveToward(state, unit, nearest.q, nearest.r);
      return;
    }
  }
  if (unit.type === 'toa' && (aiToaDefense(state, civ, unit) || aiToaClearFeature(state, civ, unit))) return;
  unit.fortified = 1;
  unit.moves = 0;
}

function aiUnit(state: GameState, civ: Civ, unit: Unit): void {
  if (unit.escortedBy !== undefined) return;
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
  if (def.class === 'settler') aiSettler(state, civ, unit);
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
    aiMilitary(state, civ, unit);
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

function resourceTradeNeed(state: GameState, civ: Civ): { resourceId: string; amount: number } | undefined {
  for (const unit of availableUnitsForCiv(state, civ)) {
    if (!unit.resource || RESOURCE_BY_ID[unit.resource]?.kind !== 'strategic') continue;
    if (gameHasExpansion(state, 'gatheringStorm')) {
      const stock = civ.strategicStockpile[unit.resource] ?? 0;
      const target = Math.max(10, (unit.resourceCost ?? 1) * 2);
      if (stock < target) return { resourceId: unit.resource, amount: Math.ceil(target - stock) };
    } else if (strategicResourceAccessCount(state, civ, unit.resource) < 1) {
      return { resourceId: unit.resource, amount: 1 };
    }
  }
  const cities = state.cities.filter((city) => city.owner === civ.id);
  const amenityDeficit = cities.some((city) => {
    const stats = cityStats(state, city);
    return stats.amenities < stats.amenitiesNeeded;
  });
  if (!amenityDeficit) return undefined;
  const held = ownedLuxuryCopies(state, civ.id);
  for (const deal of state.luxuryResourceDeals ?? []) {
    if (deal.buyerId === civ.id && deal.turnsRemaining > 0) held.set(deal.resourceId, (held.get(deal.resourceId) ?? 0) + 1);
  }
  const missingLuxury = Object.values(RESOURCE_BY_ID).find((resource) => resource.kind === 'luxury' &&
    !held.has(resource.id) && !state.luxuryResourceDeals?.some((deal) => deal.buyerId === civ.id && deal.resourceId === resource.id && deal.turnsRemaining > 0));
  return missingLuxury ? { resourceId: missingLuxury.id, amount: 1 } : undefined;
}

function aiDiplomacy(state: GameState, civ: Civ): void {
  const majors = state.civs.filter((c) => !c.isCityState && c.alive && c.id !== civ.id);
  const myStrength = militaryStrength(state, civ);
  const martialCivs = new Set(['aztec', 'granColombia', 'hungary', 'macedon', 'mongolia', 'norway', 'rome', 'scythia', 'zulu']);
  const commercialCivs = new Set(['cree', 'dutch', 'mali', 'portugal', 'spain', 'venice']);
  const martial = martialCivs.has(civ.civ);
  const commercial = commercialCivs.has(civ.civ);
  const agendaYieldCache = new Map<number, ReturnType<typeof civYields>>();
  let wars = 0;
  let magnificenceLuxuryDealMade = false;
  for (const other of majors) {
    const d = civ.diplomacy[other.id];
    if (!d?.met) continue;
    // Leave first contact with a human for the player's greeting choice; AI–AI
    // introductions can still complete automatically.
    if (!d.greeted && !d.war && !other.isHuman) greetCiv(state, civ.id, other.id);
    if (d.war) {
      wars++;
      if (d.warTurns >= 6) {
        const rng = new RNG(state.rngState);
        const otherStrength = militaryStrength(state, other);
        const losing = myStrength < otherStrength * 0.9;
        const roll = rng.next();
        state.rngState = rng.state;
        if (losing || roll < 0.08 || d.warTurns > 20) {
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
          } else {
            makePeace(state, civ.id, other.id);
            wars--;
          }
        }
      }
      continue;
    }
    if (d.peaceTurns > 0) continue;

    // Civ VI has no empire-wide per-turn cap on resource deals. Evaluate each
    // met counterpart independently; resource inventory and deal checks below
    // prevent selling committed copies or stock the civilization does not have.
    if (d.greeted && d.attitude > -10) {
      const aiNeed = resourceTradeNeed(state, civ);
      const otherNeed = other.isHuman ? resourceTradeNeed(state, other) : undefined;
      const buyer = aiNeed ? civ : otherNeed ? other : undefined;
      const seller = buyer?.id === civ.id ? other : buyer ? civ : undefined;
      const need = buyer ? (buyer.id === civ.id ? aiNeed : otherNeed) : undefined;
      const available = seller ? tradeableResourceOptions(state, seller.id).find((entry) =>
        entry.resourceId === need?.resourceId && entry.available >= (need?.amount ?? 0)) : undefined;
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
        if (seller.isHuman) {
          const humanView = ensureDiplomacy(seller, civ.id);
          if (!d.tradeOfferPending && (d.tradeOfferDeclinedUntilTurn ?? 0) <= state.turn) {
            d.tradeOfferPending = offer;
            humanView.tradeOfferPending = offer;
            state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: seller.id,
              text: `${civ.leader} proposes trading for ${amount} ${available.name}. Review it in Diplomacy.`, type: 'diplo' });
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
          }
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
    if (!d.friendship && attitude >= (martial ? 32 : commercial ? 18 : 24) &&
        myStrength < otherStrength * (martial ? 1.25 : 1.8)) {
      declareFriendship(state, civ.id, other.id);
    }
    const aggressionThreshold = martial ? -15 : -30;
    const strengthRatio = martial ? 1.2 : commercial ? 1.7 : 1.5;
    if (wars < 2 && attitude < aggressionThreshold && myStrength > otherStrength * strengthRatio && roll < (martial ? 0.12 : 0.04)) {
      const myCapital = state.cities.find((c) => c.owner === civ.id);
      const theirCapital = state.cities.find((c) => c.owner === other.id);
      if (myCapital && theirCapital) {
        const a = getTile(state, myCapital.q, myCapital.r);
        const b = getTile(state, theirCapital.q, theirCapital.r);
        if (a && b && tileDistance(a, b) < 14) {
          if (civ.civ === 'india' && civ.leaderVariantId === 'chandragupta') {
            if (canDeclareTerritorialExpansionWar(state, civ.id, other.id).ok) {
              declareWar(state, civ.id, other.id, 'territorialExpansion');
              wars++;
            } else if (!d.denounced && canDeclareTerritorialExpansionWar(state, civ.id, other.id).reason?.startsWith('Formal War is available')) {
              // Prepare the early Territorial Expansion Casus Belli instead of
              // spending Chandragupta's opportunity on a Surprise War.
              denounce(state, civ.id, other.id);
            }
          } else if (civ.civ === 'scotland' && civ.leader === 'Robert the Bruce' && canDeclareLiberationWar(state, civ.id, other.id).ok) {
            declareWar(state, civ.id, other.id, 'liberation');
            wars++;
          } else if (civ.age === 'golden' && civ.ageDedications?.includes('toArms')) {
            if (canDeclareGoldenAgeWar(state, civ.id, other.id).ok) {
              declareWar(state, civ.id, other.id, 'goldenAge');
              wars++;
            } else if (!d.denounced) {
              denounce(state, civ.id, other.id);
            }
          } else if (canDeclareHolyWar(state, civ.id, other.id).ok) {
            declareWar(state, civ.id, other.id, 'holy');
            wars++;
          } else if (!d.denounced && canDeclareHolyWar(state, civ.id, other.id).reason?.startsWith('Formal War is available')) {
            denounce(state, civ.id, other.id);
          } else if (canDeclareTerritorialExpansionWar(state, civ.id, other.id).ok) {
            declareWar(state, civ.id, other.id, 'territorialExpansion');
            wars++;
          } else if (!d.denounced && canDeclareTerritorialExpansionWar(state, civ.id, other.id).reason?.startsWith('Formal War is available')) {
            denounce(state, civ.id, other.id);
          } else {
            declareWar(state, civ.id, other.id);
            wars++;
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

export function aiTurn(state: GameState, civ: Civ): void {
  if (!civ.alive || civ.isHuman) return;
  if (civ.isCityState) {
    cityStateTurn(state, civ);
    return;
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
  // Make sure something is always being researched.
  if (!civ.researching) {
    const avail = availableTechs(state, civ);
    if (avail.length > 0) {
      let pick = avail.slice().sort((a, b) => (TECH_BY_ID[a]?.cost ?? 0) - (TECH_BY_ID[b]?.cost ?? 0))[0];
      if (!civ.religion && avail.includes('astrology')) pick = 'astrology';
      else if (!state.cities.some((c) => c.owner === civ.id && hasDistrict(state, c, 'campus')) && avail.includes('writing')) pick = 'writing';
      startResearch(state, civ, pick);
    }
  }
  if (!civ.civic) {
    const avail = availableCivics(state, civ);
    if (avail.length > 0) {
      avail.sort((a, b) => (CIVIC_BY_ID[a]?.cost ?? 0) - (CIVIC_BY_ID[b]?.cost ?? 0));
      startCivic(state, civ, avail[0]);
    }
  }
  aiReligion(state, civ);
  aiGreatPeople(state, civ);
  for (const city of state.cities.filter((c) => c.owner === civ.id)) aiCityProduction(state, civ, city);
  aiSpendGold(state, civ);
  aiDiplomacy(state, civ);
  const units = state.units.filter((u) => u.owner === civ.id);
  for (const unit of units) aiUnit(state, civ, unit);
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
