import { hasActiveGovernment, hasActivePolicy } from './government';
import type { Civ, GameState, Unit } from './types';
import { eraIndex } from './types';
import { cityBuildings, cityHousedGreatWorkTourism, cityImprovementTourism, cityStats, civYields } from './yields';
import { processCityProduction, processCityYieldExtras, processPendingHippodromeCavalry, processPendingMvembaApostles, processPendingScythianUnitCopies } from './cities';
import { processPendingByzantineTagma, processResearch, processWorldEraTransition } from './research';
import { processReligion, religiousTourism, religiousTourismForCity } from './religion';
import { processTradeRoutes } from './trade';
import { processDiplomacy, meetVisibleCivs, syncSuzerainWars } from './diplomacy';
import { advanceUnitDestination, resetUnitTurn, syncMovementEscortMovement, unitMaintenanceCost, wakeAlertedUnits } from './units';
import { checkVictory, scoreCiv } from './victory';
import { aiTurn, barbarianTurn, spawnBarbarians, type AIPeaceObserver, type AITradeObserver, type AIUnitObserver } from './ai';
import { computeVisibility, getCiv, hasCivic, hasTech, shareAllianceVisibility } from './map';
import { scanBoosts } from './boosts';
import { assignPolicies, policySlots } from './politics';
import { RNG } from './rng';
import { gameSpeedCostMultiplier } from './speed';
import { civMods, getSuzerain } from './mods';
import { processStrategicResourceIncome, processStrategicResourceMaintenance } from './resources';
import { GOVERNMENT_BY_ID } from './data/governments';
import { BUILDING_BY_ID } from './data/buildings';
import { nationalParkTourismForCity } from './nationalParks';
import { WONDER_BY_ID } from './data/wonders';
import { UNIT_BY_ID } from './data/units';
import { processPendingFreeProphets, processPendingNobelGreatPeople } from './greatPeople';
import { processPendingComandanteGenerals } from './granColombia';
import { processPendingCreePotteryTraders } from './cree';
import { processCityLoyalty } from './loyalty';
import { processCityPower } from './power';
import { decayWarWeariness } from './warWeariness';
import { processGovernors } from './governors';
import { activeAllianceAgreements, allianceAgreement } from './alliances';
import { processGlobalClimate } from './climate';
import { processBlizzards, processDroughts, processHurricanes, processRiverFloods } from './disasters';
import { gameHasExpansion } from './ruleset';
import { processSpyTurn } from './espionage';
import { processPendingFreeUnitGrants } from './spawn';
import { gainDiplomaticFavor, processNobelCongressSchedule } from './swedenCompetitions';

const TIER_3_OR_4_GOVERNMENTS = new Set(['democracy', 'communism', 'fascism', 'digitalDemocracy', 'corporateLibertarianism', 'syntheticTechnocracy']);
const NON_MILITARY_UNIT_CLASSES = new Set(['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'rockBand', 'greatPerson']);

function tourismGovernmentPenalty(owner: Civ, target: Civ): number {
  const government = hasActiveGovernment(owner) ? owner.government : null;
  return government && government !== target.government && TIER_3_OR_4_GOVERNMENTS.has(government) ? -20 : 0;
}

function disbandUnit(state: GameState, civ: Civ): boolean {
  // Bankruptcy affects military units only. Civilian, trade, religious and
  // Great Person units are not eligible, while Support class units are.
  const owned = state.units.filter((unit) => {
    const def = UNIT_BY_ID[unit.type];
    return unit.owner === civ.id && !!def && !NON_MILITARY_UNIT_CLASSES.has(def.class);
  });
  if (owned.length === 0) return false;
  // Disband the unit with the highest maintenance first.
  // Use the same effective upkeep as the economy (including civilization and
  // policy modifiers), so bankruptcy removes the unit actually costing most.
  owned.sort((a, b) => unitMaintenanceCost(state, b) - unitMaintenanceCost(state, a));
  const unit = owned[0];
  state.units = state.units.filter((u) => u.id !== unit.id);
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: 'Treasury empty: a unit has disbanded.', type: 'bad',
    });
  }
  return true;
}

export function processCivEconomy(state: GameState, civ: Civ): void {
  if (!civ.alive) return;
  if ((civ.anarchyTurnsRemaining ?? 0) > 0) {
    // Anarchy suspends the empire's economy, including city production and
    // city-level yield extras. Do not advance queues or accumulate overflow.
    civ.anarchyTurnsRemaining = Math.max(0, (civ.anarchyTurnsRemaining ?? 0) - 1);
    civ.score = scoreCiv(state, civ);
    scanBoosts(state, civ.id);
    return;
  }
  if (!gameHasExpansion(state, 'riseAndFall') && civ.government) {
    civ.governmentTenureTurns ??= {};
    civ.governmentTenureTurns[civ.government] = (civ.governmentTenureTurns[civ.government] ?? 0) + 1;
  }
  processStrategicResourceIncome(state, civ);
  processStrategicResourceMaintenance(state, civ);
  if (gameHasExpansion(state, 'gatheringStorm')) processCityPower(state, civ);
  const y = civYields(state, civ);
  if (gameHasExpansion(state, 'gatheringStorm')) {
    let favorGained = Object.values(civ.diplomacy).reduce((sum, relation) =>
      sum + activeAllianceAgreements(relation).reduce((allianceSum, [, agreement]) => allianceSum + agreement.level, 0), 0);
    if (civ.government) favorGained += GOVERNMENT_BY_ID[civ.government]?.diplomaticFavorPerTurn ?? 0;
    const suzerainedCityStateCount = state.civs.filter((cityState) =>
      cityState.isCityState && cityState.alive && getSuzerain(state, cityState.id) === civ.id).length;
    favorGained += suzerainedCityStateCount;
    const suzerainFavorBonus = state.tiles
      .filter((tile) => tile.owner === civ.id && tile.wonder)
      .reduce((sum, tile) => sum + (WONDER_BY_ID[tile.wonder!]?.diplomaticFavorPerSuzerainedCityState ?? 0), 0);
    favorGained += suzerainedCityStateCount * suzerainFavorBonus;
    if (civ.civ === 'america') favorGained += policySlots(state, civ).filter((slot) => slot === 'wildcard').length;
    if (civ.government === 'monarchy') {
      favorGained += state.cities.filter((city) => city.owner === civ.id &&
        cityBuildings(state, city).some((id) => id === 'renaissanceWalls' || id === 'tsikhe')).length * 2;
    }
    for (const city of state.cities.filter((entry) => entry.owner === civ.id)) {
      const builtIds = cityBuildings(state, city);
      favorGained += builtIds.reduce((sum, id) => sum + (BUILDING_BY_ID[id]?.diplomaticFavorPerTurn ?? 0), 0);
      if (hasActivePolicy(civ, 'disinformationCampaign')) {
        favorGained += builtIds.filter((id) => id === 'broadcastCenter').length * 3;
      }
    }
    if (civ.civ === 'canada') favorGained += Math.floor(y.tourism / 100);
    gainDiplomaticFavor(state, civ, favorGained);
    if (!civ.isCityState) {
      const grievancesAgainstCiv = state.civs.reduce((sum, other) => {
        if (other.id === civ.id || other.isCityState || !other.alive) return sum;
        return sum + Math.max(0, -(civ.diplomacy[other.id]?.grievanceBalance ?? 0));
      }, 0);
      const grievancePenalty = Math.min(10, Math.floor(Math.max(0, grievancesAgainstCiv - 200) / 50));
      civ.diplomaticFavor = Math.max(0, civ.diplomaticFavor - grievancePenalty);
    }
    if (!civ.isCityState) {
      const occupiedOriginalCapitals = state.cities.filter((city) => city.owner === civ.id && city.originalCapital &&
        city.originalOwner !== civ.id && !state.civs.find((owner) => owner.id === city.originalOwner)?.isCityState).length;
      civ.diplomaticFavor = Math.max(0, civ.diplomaticFavor - occupiedOriginalCapitals * 5);
    }
  }
  civ.gold += y.goldIncome;
  const deficit = Math.max(0, -civ.gold);
  civ.flags['bankruptcyAmenityPenalty'] = Math.floor(deficit / 10);
  if (deficit >= 10) {
    const requiredDisbands = Math.floor(deficit / 10);
    for (let i = 0; i < requiredDisbands; i++) {
      if (!disbandUnit(state, civ)) break;
    }
  }
  // Civ VI does not carry national debt forward: after bankruptcy processing,
  // the unaffordable balance is reset to zero. The amenity penalty records
  // this turn's shortfall and is replaced on the next economy phase.
  if (deficit > 0) civ.gold = 0;
  civ.faith += y.faithIncome;
  if (!civ.isCityState) {
    civ.cultureLifetime += y.culture;
    civ.tourism += y.tourism;
    const mods = civMods(state, civ);
    const computerTourismBonus = hasTech(civ, 'computers')
      ? gameHasExpansion(state, 'gatheringStorm') ? 25 : 100
      : 0;
    const globalTourismBonus = computerTourismBonus
      + (gameHasExpansion(state, 'gatheringStorm') && hasCivic(civ, 'environmentalism') ? 25 : 0);
    const religiousTourismOutput = Math.max(0, Math.min(y.tourism,
      religiousTourism(state, civ) * (1 + (mods.tourismPct ?? 0) / 100)));
    const ordinaryTourismOutput = y.tourism - religiousTourismOutput;
    const filmStudioCities = civ.civ === 'america' && state.cities.some((city) => city.owner === civ.id &&
      cityBuildings(state, city).includes('filmStudio'))
      ? state.cities.filter((city) => city.owner === civ.id && cityBuildings(state, city).includes('filmStudio'))
      : [];
    const filmStudioOrdinaryTourism = filmStudioCities.reduce((sum, city) =>
      sum + cityStats(state, city).tourism + cityHousedGreatWorkTourism(state, civ, city) +
        cityImprovementTourism(state, civ, city) + nationalParkTourismForCity(state, city), 0);
    const filmStudioReligiousTourism = filmStudioCities.reduce((sum, city) =>
      sum + religiousTourismForCity(state, civ, city), 0);
    const civTourismMultiplier = Math.max(0, 1 + (mods.tourismPct ?? 0) / 100);
    const protectsReligiousTourism = state.tiles.some((tile) => tile.owner === civ.id && tile.wonder === 'cristoRedentor');
    for (const other of state.civs) {
      if (other.id === civ.id || other.isCityState || !other.alive || !civ.diplomacy[other.id]?.met) continue;
      const diplomacy = civ.diplomacy[other.id];
      const hasInternationalRoute = civ.tradeRoutes.some((route) =>
        state.cities.find((city) => city.id === route.toCity)?.owner === other.id);
      const routeBonus = hasInternationalRoute
        ? 25 + (hasActivePolicy(civ, 'onlineCommunities') ? 50 : 0) + (mods.tradeRouteTourismPct ?? 0) -
          (civ.leaderVariantId === 'tokugawa' ? 25 : 0)
        : 0;
      const governmentPenalty = tourismGovernmentPenalty(civ, other) + tourismGovernmentPenalty(other, civ);
      const relationshipBonus = (diplomacy?.openBorders ? 25 : 0) + routeBonus + governmentPenalty;
      const religiousPenalty = (civ.religion !== null && other.religion !== null && civ.religion !== other.religion ? 50 : 0)
        + (hasCivic(other, 'theEnlightenment') && !protectsReligiousTourism ? 50 : 0);
      const commonModifier = globalTourismBonus + relationshipBonus;
      const appliedTourism = ordinaryTourismOutput * Math.max(0, 1 + commonModifier / 100)
        + religiousTourismOutput * Math.max(0, 1 + (commonModifier - religiousPenalty) / 100)
        + (filmStudioCities.length && eraIndex(other.era) >= eraIndex('modern')
          ? filmStudioOrdinaryTourism * civTourismMultiplier * Math.max(0, 1 + commonModifier / 100) +
            filmStudioReligiousTourism * civTourismMultiplier * Math.max(0, 1 + (commonModifier - religiousPenalty) / 100)
          : 0);
      civ.tourismPressure[other.id] = (civ.tourismPressure[other.id] ?? 0) + appliedTourism;
    }
    const researchAllianceScience = gameHasExpansion(state, 'riseAndFall') ? Object.entries(civ.diplomacy).reduce((bonus, [allyId, relation]) => {
      const ally = getCiv(state, Number(allyId));
      const agreement = allianceAgreement(relation, 'research');
      if (!ally?.alive || !agreement || agreement.turns <= 0 || agreement.level < 3 || !civ.researching) return bonus;
      const sharedResearch = ally.techs.includes(civ.researching) || ally.researching === civ.researching;
      return bonus + (sharedResearch ? civYields(state, ally).science * 0.1 : 0);
    }, 0) : 0;
    processResearch(state, civ, y.science + researchAllianceScience, y.culture);
    if (!civ.isHuman && civ.government && civ.policies.length === 0) assignPolicies(state, civ);
  } else {
    civ.gold += 2;
    civ.faith += 1;
  }
  for (const city of state.cities) {
    if (city.owner !== civ.id) continue;
    const reusableStats = processCityProduction(state, city);
    processCityYieldExtras(state, city, reusableStats);
  }
  civ.score = scoreCiv(state, civ);
  scanBoosts(state, civ.id);
  decayWarWeariness(state, civ);
}

function resetBarbarianUnit(state: GameState, unit: Unit): void {
  // Reuse the normal reset logic; barbarians simply have no civ modifiers.
  resetUnitTurn(state, unit);
}

export type AITurnObserver = (phase: 'before' | 'after', state: GameState, civ: Civ) => void;

export function endTurn(state: GameState, observeAITurn?: AITurnObserver, observeAITrade?: AITradeObserver,
  observeAIUnit?: AIUnitObserver, observeAIPeace?: AIPeaceObserver): void {
  if (state.winner || state.defeated) return;
  // Free Government/policy reconfiguration opportunities expire when the
  // human ends the turn. New opportunities produced by Civic/building/Wonder
  // completions below remain available for the next player turn.
  for (const civ of state.civs) if (civ.isHuman) civ.freePolicyChangeAvailable = false;
  // Resolve civilization turns in order. The human has already taken their
  // actions; for each AI, run its actions before collecting that turn's yields
  // and completing its research, growth, and production.
  for (const civ of state.civs) {
    if (!civ.alive) continue;
    if (!civ.isHuman) {
      observeAITurn?.('before', state, civ);
      aiTurn(state, civ, observeAITrade, observeAIUnit, observeAIPeace);
      observeAITurn?.('after', state, civ);
      // AI gets its one decision window above; unused free changes expire
      // before any new Civic completions in this economy phase.
      civ.freePolicyChangeAvailable = false;
    }
    processCivEconomy(state, civ);
    processSpyTurn(state, civ);
    if ((civ.flags['australiaProductionBoostTurnsRemaining'] ?? 0) > 0) {
      civ.flags['australiaProductionBoostTurnsRemaining'] -= 1;
      if (civ.flags['australiaProductionBoostTurnsRemaining'] <= 0) {
        delete civ.flags['australiaProductionBoostTurnsRemaining'];
      }
    }
    // Gathering Storm clears legitimate overflow at turn end if the city has
    // no active production order, preventing overflow banking by passing turns.
    for (const city of state.cities) {
      if (city.owner === civ.id && city.production.length === 0) city.productionOverflow = 0;
    }
    if (civ.spaceship.exoplanetLaunched) {
      const target = 50 * gameSpeedCostMultiplier(state.gameSpeed);
      const poweredTerrestrialStations = gameHasExpansion(state, 'gatheringStorm') ? state.cities
        .filter((city) => city.owner === civ.id && city.powered)
        .reduce((sum, city) => sum + (city.terrestrialStations ?? 0), 0) : 0;
      const competitionSpeed = civ.flags.internationalSpaceStationLightYearsPerTurn ?? 0;
      const speed = 1 + civ.spaceship.lagrangeStations + poweredTerrestrialStations + competitionSpeed;
      civ.spaceship.lightYears = Math.min(target, civ.spaceship.lightYears + speed);
    }
  }
  if (gameHasExpansion(state, 'gatheringStorm')) processGlobalClimate(state);
  if (gameHasExpansion(state, 'riseAndFall')) {
    for (const civ of state.civs) if (civ.alive && !civ.isCityState) civ.ageTurns += 1;
    processWorldEraTransition(state);
    processGovernors(state);
    processCityLoyalty(state);
  } else {
    state.worldEra = state.civs.filter((civ) => civ.alive && !civ.isCityState)
      .reduce((era, civ) => eraIndex(civ.era) > eraIndex(era) ? civ.era : era, 'ancient' as GameState['worldEra']);
  }
  processPendingComandanteGenerals(state);
  processPendingFreeUnitGrants(state);
  processPendingByzantineTagma(state);
  processPendingHippodromeCavalry(state);
  processPendingMvembaApostles(state);
  processPendingCreePotteryTraders(state);
  syncSuzerainWars(state);
  // Barbarians act after the major powers.
  barbarianTurn(state);
  processPendingFreeProphets(state);
  processPendingNobelGreatPeople(state);
  processDiplomacy(state);
  processReligion(state);
  processTradeRoutes(state);
  checkVictory(state);
  if (state.winner) return;

  state.turn += 1;
  processNobelCongressSchedule(state);
  if (gameHasExpansion(state, 'gatheringStorm')) {
    processRiverFloods(state);
    processDroughts(state);
    processHurricanes(state);
    processBlizzards(state);
  }
  for (const city of state.cities) { city.cityAttackUsed = false; city.cityAttackCount = 0; }
  for (const tile of state.tiles) if (tile.district) { tile.district.bombardUsed = false; tile.district.bombardCount = 0; }
  // Refresh units for the new turn.
  for (const unit of state.units) {
    if (unit.owner >= 0) resetUnitTurn(state, unit);
    else resetBarbarianUnit(state, unit);
  }
  processPendingScythianUnitCopies(state);
  syncMovementEscortMovement(state);
  // Continue multi-turn journeys for everyone who still has a destination.
  for (const unit of state.units) {
    // A linked passenger shares its escort's destination and movement. Advance
    // the pair once through the escort, not once again through the passenger.
    if (unit.owner >= 0 && (unit.destination || unit.automation === 'explore') && unit.escortedBy === undefined) {
      advanceUnitDestination(state, unit);
    }
  }
  spawnBarbarians(state);
  for (const civ of state.civs) {
    if (civ.alive) computeVisibility(state, civ.id);
  }
  shareAllianceVisibility(state);
  wakeAlertedUnits(state);
  // First contact: any civilization now visible is formally met.
  for (const civ of state.civs) {
    if (civ.alive) meetVisibleCivs(state, civ);
  }
  state.notifications = state.notifications.filter((n) => state.turn - n.turn <= 30);
  for (const civ of state.civs) civ.score = scoreCiv(state, civ);
  checkVictory(state);
}

/** Advances the RNG without changing game state; useful for UI animations. */
export function cosmeticRandom(state: GameState): number {
  const rng = new RNG(state.rngState);
  const v = rng.next();
  state.rngState = rng.state;
  return v;
}

export function turnSummary(state: GameState, civ: Civ): {
  gold: number;
  faith: number;
  science: number;
  culture: number;
  tourism: number;
  maintenance: number;
} {
  const y = civYields(state, civ);
  return {
    gold: y.goldIncome,
    faith: y.faithIncome,
    science: y.science,
    culture: y.culture,
    tourism: y.tourism,
    maintenance: y.maintenance + y.unitMaintenance,
  };
}
