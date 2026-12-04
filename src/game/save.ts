import type { GameState } from './types';
import { advanceRoadTier, inferMapSize, retreatRoadTier, roadTierForEra, roadTierIndex, tileKey } from './types';
import { createGame } from './state';
import { UNIT_BY_ID } from './data/units';
import { PROJECT_BY_ID } from './data/projects';
import { DIFFICULTY_BY_ID } from './data/cityStates';
import { gameSpeedCostMultiplier, normalizeGameSpeed } from './speed';
import { initializeRelicSlotSources, restoreRelicSlots, synchronizeCityReligion } from './religion';
import { hasTech, riverBetween, tileNeighbors } from './map';
import { HEX_DIRS, hexDistance } from './hex';
import { isWaterTerrain } from './types';
import { tileDistance } from './map';
import { POLICY_BY_ID } from './data/governments';
import { spawnUnit } from './spawn';
import { countClimateFeatures } from './climate';
import { DISTRICT_BY_ID } from './data/districts';
import { WONDER_BY_ID } from './data/wonders';
import { GREAT_PERSON_BY_ID } from './data/greatPeople';
import { restoreGreatWorks } from './greatWorks';
import { RESOURCE_BY_ID } from './data/terrain';
import { ALL_CONTENT_PACKS, contentPackIncludes, rulesetIncludes } from './ruleset';
import { USER_MOD_IDS } from './userMods';
import { grantCatherineCastleSpy, grantWuDefensiveTacticsSpy, migrateBlackQueenSpyPromotions } from './espionage';
import { outerDefenseMaxHp } from './cityDefense';

export const SAVE_VERSION = 93;
const SAVE_KEY = 'civsau-save-v1';
const AUTOSAVE_KEY = 'civsau-autosave-v1';

export function serializeGame(state: GameState): string {
  return JSON.stringify({ version: SAVE_VERSION, savedAt: Date.now(), state });
}

export function deserializeGame(raw: string): GameState {
  const parsed = JSON.parse(raw) as { version?: number; state?: GameState };
  if (!parsed.state) throw new Error('Invalid save file.');
  const state = parsed.state;
  state.luxuryResourceDeals ??= [];
  state.goldPerTurnDeals ??= [];
  state.strategicResourceAccessDeals ??= [];
  const saveVersion = parsed.version ?? 1;
  if (!Number.isInteger(saveVersion) || saveVersion < 1) throw new Error('Invalid save version.');
  if (saveVersion > SAVE_VERSION) throw new Error('This save was created by a newer version of CcivSau.');
  if (!state.tiles || !state.civs || !state.units) throw new Error('Save file is missing game data.');
  if (saveVersion < 93) {
    // Older saves did not retain the original spawn point; the capital is the
    // stable available approximation, and new games record the true start.
    for (const civ of state.civs) {
      if (civ.startPosition) continue;
      const capital = state.cities.find((city) => city.owner === civ.id && city.isCapital);
      const settler = state.units.find((unit) => unit.owner === civ.id && unit.type === 'settler');
      const position = capital ?? settler;
      if (position) civ.startPosition = { q: position.q, r: position.r };
    }
  }
  if (saveVersion < 82) {
    // Lake Baikal is a cosmetic name for an ordinary lake in Civ VI, not a
    // Natural Wonder. Older CcivSau saves incorrectly represented it as one.
    for (const tile of state.tiles) {
      if (tile.naturalWonder === 'tundra') tile.naturalWonder = undefined;
    }
  }
  if (saveVersion < 83) {
    // Zhangjiajie is not a Civilization VI Natural Wonder. Older project
    // saves generated it as one, so restore those mountain tiles to ordinary
    // terrain instead of keeping an unsupported Culture/district bonus.
    for (const tile of state.tiles) {
      if (tile.naturalWonder === 'zhangjiajie') tile.naturalWonder = undefined;
    }
  }
  const completedWonders = new Set(state.tiles.flatMap((tile) => tile.wonder ? [tile.wonder] : []));
  for (const city of state.cities ?? []) {
    const staleWonders = (city.production ?? []).filter((item) =>
      item.kind === 'wonder' && completedWonders.has(item.id) && !!WONDER_BY_ID[item.id]);
    if (staleWonders.length) {
      city.production = city.production.filter((item) =>
        !(item.kind === 'wonder' && completedWonders.has(item.id) && !!WONDER_BY_ID[item.id]));
      city.productionOverflow = (city.productionOverflow ?? 0) + staleWonders.reduce((sum, item) =>
        sum + Math.floor(Math.max(0, item.progress) / 2), 0);
    }
  }
  for (const civ of state.civs) {
    civ.spies ??= [];
    civ.policies = (civ.policies ?? []).filter((id) => {
      const policy = POLICY_BY_ID[id];
      if (!policy) return true;
      if (policy.obsoleteCivic && civ.civics?.includes(policy.obsoleteCivic)) return false;
      const replacement = policy.obsoleteByPolicy ? POLICY_BY_ID[policy.obsoleteByPolicy] : undefined;
      return !replacement || !civ.civics?.includes(replacement.civic);
    });
  }
  state.mapSize ??= inferMapSize(state.width, state.height);
  state.ruleset ??= 'gatheringStorm';
  state.enabledContentPacks = [...ALL_CONTENT_PACKS];
  state.enabledModIds = Array.isArray(state.enabledModIds)
    ? [...new Set(state.enabledModIds.filter((id) => USER_MOD_IDS.includes(id)))] : [];
  if (saveVersion < 85) {
    // Remove resources that were incorrectly generated in a ruleset or pack
    // where Civ VI does not include them. Remove only their resource improvement.
    for (const tile of state.tiles) {
      const resource = RESOURCE_BY_ID[tile.resource ?? ''];
      if (!resource || (rulesetIncludes(state, resource.requiresRuleset) &&
          contentPackIncludes(state, resource.requiresContentPack))) continue;
      tile.resource = undefined;
      if (tile.improvement === resource.improvement || resource.alternateImprovements?.includes(tile.improvement ?? '')) {
        tile.improvement = undefined;
        tile.improvementPillaged = false;
      }
    }
  }
  if (state.tiles.every((tile) => tile.coastalLowland === undefined)) {
    // Legacy maps did not persist lowland bands. Reconstruct them from the
    // generated elevation field and adjacent coastline as a best-effort migration.
    const waterline = Math.max(0, ...state.tiles.filter((tile) => tile.terrain === 'coast' || tile.terrain === 'ocean')
      .map((tile) => tile.elevation));
    for (const tile of state.tiles) {
      if (tile.hills || tile.terrain === 'mountain' || tile.naturalWonder ||
          !tileNeighbors(state, tile).some((neighbor) => neighbor.terrain === 'coast')) continue;
      const rise = tile.elevation - waterline;
      if (rise >= 0 && rise < 0.135) tile.coastalLowland = rise < 0.045 ? 1 : rise < 0.09 ? 2 : 3;
    }
  }
  // Earlier saves did not persist feature history; initialize a baseline from
  // surviving features, then track all removals made after this migration.
  state.climateRemovableFeatureTotal ??= countClimateFeatures(state);
  state.climateFeaturesCleared ??= 0;
  if (saveVersion < 27) {
    for (const tile of state.tiles) {
      if (tile.resource === 'gems') tile.resource = 'diamonds';
    }
  }
  if (saveVersion < 65) {
    for (const civ of state.civs) for (const relation of Object.values(civ.diplomacy ?? {})) {
      if (!relation.allianceType) continue;
      relation.alliances ??= {};
      relation.alliances[relation.allianceType] ??= {
        turns: relation.allianceTurns ?? 1,
        points: relation.alliancePoints ?? 0,
        level: relation.allianceLevel ?? 1,
        researchTurns: relation.allianceResearchTurns ?? 0,
      };
      delete relation.allianceType;
      delete relation.allianceTurns;
      delete relation.alliancePoints;
      delete relation.allianceLevel;
      delete relation.allianceResearchTurns;
    }
  }
  if (saveVersion < 41) {
    for (const tile of state.tiles) {
      if (!tile.road) continue;
      const owner = tile.owner === undefined ? undefined : state.civs.find((civ) => civ.id === tile.owner);
      tile.roadOwner ??= owner?.id;
      tile.roadTier ??= owner?.civ === 'persia'
        ? advanceRoadTier(roadTierForEra(owner.era))
        : roadTierForEra(owner?.era ?? state.worldEra);
    }
  }
  if (saveVersion < 92) {
    for (const tile of state.tiles) {
      if (!tile.road || !tile.roadTier || tile.roadTier === 'railroad') continue;
      const territoryOwner = tile.owner === undefined ? undefined : state.civs.find((civ) => civ.id === tile.owner);
      if (territoryOwner?.civ !== 'persia') continue;
      const roadOwner = tile.roadOwner === undefined ? undefined : state.civs.find((civ) => civ.id === tile.roadOwner);
      const eraTier = roadTierForEra(roadOwner?.era ?? territoryOwner.era ?? state.worldEra);
      if (roadTierIndex(eraTier) < roadTierIndex('modern') && roadTierIndex(tile.roadTier) > roadTierIndex(eraTier)) {
        // Older saves stored Satrapies directly in roadTier. Preserve that
        // effective tier while recording the one-step-lower intrinsic tier.
        tile.roadTierBase = retreatRoadTier(tile.roadTier);
      } else {
        // If the old road was not yet upgraded, apply the currently active
        // territorial bonus during migration.
        const effectiveTier = advanceRoadTier(tile.roadTier);
        if (effectiveTier !== tile.roadTier) {
          tile.roadTierBase = tile.roadTier;
          tile.roadTier = effectiveTier;
        }
      }
    }
  }
  // Fill fields added in later versions so old saves keep working.
  if (saveVersion < 31) {
    for (const city of state.cities) {
      city.buildingBuiltEra ??= {};
      for (const buildingId of [...city.buildings, ...state.tiles
        .filter((tile) => tile.cityId === city.id && tile.district)
        .flatMap((tile) => tile.district!.buildings)]) {
        city.buildingBuiltEra[buildingId] ??= state.worldEra;
      }
    }
  }
  if (saveVersion < 32) {
    for (const religion of state.religions) {
      religion.religiousUnityCityStates ??= state.cities
        .filter((city) => state.civs.find((civ) => civ.id === city.owner)?.isCityState && city.religion === religion.id)
        .map((city) => city.owner);
    }
  }
  if (saveVersion < 34) {
    for (const city of state.cities) {
      for (const item of city.production) {
        if (item.kind === 'project' && item.id === 'townCharters') item.id = 'commercialHubInvestment';
      }
    }
  }
  if (saveVersion < 48) {
    for (const city of state.cities) {
      const activeOrder = city.production[0];
      const project = activeOrder?.kind === 'project' ? PROJECT_BY_ID[activeOrder.id] : undefined;
      const owner = state.civs.find((civ) => civ.id === city.owner);
      if (!activeOrder || !project?.resource || !owner) continue;
      const cost = Math.round((project.resourceCost ?? 0) * gameSpeedCostMultiplier(state.gameSpeed));
      const available = owner.strategicStockpile[project.resource] ?? 0;
      if (available >= cost) {
        owner.strategicStockpile[project.resource] = available - cost;
        activeOrder.resourcePaid = true;
      }
    }
  }
  if (saveVersion < 61) {
    // Nihang keep the permanent +15 strength milestones for each Encampment
    // building type the owner has previously constructed. Older saves do not
    // retain build/loss history, so owned copies are the closest recoverable proof.
    for (const civ of state.civs) {
      civ.flags ??= {};
      for (const buildingId of ['barracks', 'armory', 'militaryAcademy']) {
        const hasBuilding = state.cities.some((city) => city.owner === civ.id && (
          city.buildings.includes(buildingId) || state.tiles.some((tile) => tile.cityId === city.id &&
            tile.district?.buildings.includes(buildingId))
        ));
        if (hasBuilding) civ.flags[`nihangBuilding:${buildingId}`] = 1;
      }
    }
  }
  if (saveVersion < 62) {
    // Before version 62 the full difficulty Settler bonus was granted at game
    // setup. Preserve that already-awarded count in legacy saves so the new
    // city-settlement trigger cannot issue those Settlers a second time.
    for (const civ of state.civs) {
      civ.flags ??= {};
      const difficulty = DIFFICULTY_BY_ID[state.difficulty];
      civ.flags['difficultySettlersGranted'] = civ.isHuman || civ.isCityState
        ? 0 : Math.max(0, (difficulty?.aiStartingSettlers ?? 1) - 1);
      if (civ.isHuman || civ.isCityState) {
        civ.flags['difficultyCityBuildersGranted'] = 0;
      } else {
        const builderBonusTotal = difficulty?.aiBuildersOnCityFound ?? 0;
        const previouslyGranted = Math.min(builderBonusTotal, civ.flags['difficultyBuildersGranted'] ?? 0);
        const qualifyingCities = Math.min(builderBonusTotal, state.cities.filter((city) =>
          city.originalOwner === civ.id,
        ).length);
        let restored = previouslyGranted;
        const spawnCity = state.cities.find((city) => city.owner === civ.id && city.isCapital) ??
          state.cities.find((city) => city.owner === civ.id);
        while (restored < qualifyingCities && spawnCity &&
          spawnUnit(state, civ.id, 'builder', spawnCity.q, spawnCity.r)) restored++;
        civ.flags['difficultyCityBuildersGranted'] = restored;
      }
    }
  }
  // Defensible districts use a 100 HP pool. Normalize older project saves that
  // initialized Encampments with 200 HP, and include Gaul's Oppidum.
  for (const tile of state.tiles) {
    const district = tile.district;
    if (!district || !(district.type === 'encampment' || DISTRICT_BY_ID[district.type]?.replaces === 'encampment' || district.type === 'oppidum')) continue;
    district.hp = Math.min(100, district.hp ?? 100);
  }
  if (saveVersion < 78) {
    for (const civ of state.civs) {
      const recruited = new Set((civ.greatPeopleRecruited ?? []).map((entry) => entry.slice(entry.indexOf(':') + 1)));
      const capital = state.cities.find((city) => city.owner === civ.id && city.isCapital);
      const removeLegacyBonus = (key: 'tradeGold' | 'goldPct' | 'empireGold', amount: number) => {
        const remaining = Math.max(0, (civ.bonusMods[key] ?? 0) - amount);
        if (remaining) civ.bonusMods[key] = remaining;
        else delete civ.bonusMods[key];
      };
      if (recruited.has('zhangQian')) {
        removeLegacyBonus('tradeGold', 1);
        civ.bonusMods.tradeRoutes = (civ.bonusMods.tradeRoutes ?? 0) + 1;
        if (capital) capital.foreignTradeRouteGoldBonus = (capital.foreignTradeRouteGoldBonus ?? 0) + 2;
      }
      if (recruited.has('marcoPolo')) {
        // His old +1 Trade Route capacity remains; city selection history was
        // not saved, so restore his city-targeted effects at the Capital.
        if (capital) capital.foreignTradeRouteGoldBonus = (capital.foreignTradeRouteGoldBonus ?? 0) + 2;
        if (capital) spawnUnit(state, civ.id, 'trader', capital.q, capital.r);
      }
      if (recruited.has('adamSmith')) {
        removeLegacyBonus('goldPct', 10);
        removeLegacyBonus('empireGold', 3);
        civ.bonusMods.extraEconomic = (civ.bonusMods.extraEconomic ?? 0) + 1;
      }
    }
  }
  if (saveVersion < 80) {
    for (const civ of state.civs) {
      if (!civ.greatPeopleActivated?.includes('zhengHe')) continue;
      const remainingRouteBonus = Math.max(0, (civ.bonusMods.tradeRoutes ?? 0) - 1);
      if (remainingRouteBonus) civ.bonusMods.tradeRoutes = remainingRouteBonus;
      else delete civ.bonusMods.tradeRoutes;
    }
  }
  if (saveVersion < 86) {
    // Odeon was a non-Civ-VI extra building. Remove it from old saves so it
    // cannot remain purchasable after Greece receives its actual Acropolis.
    for (const city of state.cities) {
      city.buildings = city.buildings.filter((id) => id !== 'odeon');
      const hasAmphitheater = city.buildings.includes('amphitheater') ||
        state.tiles.some((tile) => tile.cityId === city.id && tile.district?.buildings.includes('amphitheater'));
      city.production = city.production.filter((item) => {
        if (item.kind !== 'building' || item.id !== 'odeon') return true;
        if (hasAmphitheater) return false;
        item.id = 'amphitheater';
        return true;
      });
    }
    for (const tile of state.tiles) {
      if (state.ruleset === 'base' && tile.feature === 'reef') tile.feature = undefined;
      const buildings = tile.district?.buildings;
      if (!buildings?.includes('odeon')) continue;
      tile.district!.buildings = buildings.filter((id) => id !== 'odeon');
    }
  }
  state.version = SAVE_VERSION;
  for (const passenger of state.units) {
    if (passenger.escortedBy === undefined) continue;
    const escort = state.units.find((unit) => unit.id === passenger.escortedBy);
    const escortDef = escort ? UNIT_BY_ID[escort.type] : undefined;
    if (!escort || !escortDef || escortDef.domain === 'air' ||
        !(escortDef.strength || escortDef.rangedStrength || escortDef.bombardStrength) ||
        escort.owner !== passenger.owner || escort.q !== passenger.q || escort.r !== passenger.r) {
      delete passenger.escortedBy;
    }
  }
  for (const civ of state.civs) {
    civ.governmentAdoptions ??= civ.government ? { [civ.government]: 1 } : {};
    civ.governmentHistory ??= civ.government ? [civ.government] : [];
    civ.governmentTenureTurns ??= {};
    civ.anarchyTurnsRemaining ??= 0;
    civ.freePolicyChangeAvailable ??= false;
    civ.policyReconfigurationTurn ??= -1;
    civ.policyChangeCostAnchorTurn ??= state.turn;
  }
  for (const city of state.cities) {
    city.relicsStored ??= 0;
    city.relicsInPalaceSlot ??= city.isCapital ? Math.min(1, city.relicsStored) : 0;
    city.terrestrialStations ??= 0;
    city.powerDemand ??= 0;
    city.powerSupplied ??= 0;
    city.powerSources ??= { renewable: 0, cardiff: 0, fuelPlant: 0, government: 0 };
    city.powerSources.government ??= 0;
    city.loyalty ??= city.owner === city.originalOwner ? 100 : 50;
    city.loyaltyPerTurn ??= 0;
    city.isFreeCity ??= city.owner === -2;
    if (city.isFreeCity) {
      city.owner = -2;
      city.freeCityIdentity ??= {};
      delete city.occupiedBy;
    } else if (city.occupiedBy === undefined && city.owner !== city.originalOwner) {
      city.occupiedBy = city.originalOwner;
    }
  }
  state.victoryTypes = state.victoryTypes ?? ['domination', 'science', 'culture', 'religion', 'diplomatic', 'score'];
  state.greatPeopleOffers = state.greatPeopleOffers ?? {};
  state.worldEraTurnsElapsed ??= 0;
  state.worldEraCountdown ??= null;
  state.disasterIntensity ??= 2;
  state.riverFloodsByRiver ??= {};
  state.activeHurricanes ??= [];
  state.activeBlizzards ??= [];
  for (const civ of state.civs) {
    civ.flags ??= {};
    if (saveVersion < 54 && !civ.isCityState) {
      // The old save has no moment history; suppress a possible duplicate if
      // its current contact graph already satisfies this one-time condition.
      const livingMajors = state.civs.filter((other) => other.alive && !other.isCityState);
      if (livingMajors.every((other) => other.id === civ.id || civ.diplomacy[other.id]?.met)) {
        civ.flags.metAllLivingMajorsMoment = 1;
      }
    }
    if (saveVersion < 81 && !civ.isCityState) {
      // Historic moments are not stored in these saves. Existing Neighborhoods
      // and unique replacements suppress a potentially duplicated first-build award.
      if (state.tiles.some((tile) => tile.district?.complete &&
          (tile.district.type === 'neighborhood' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'neighborhood'))) {
        civ.flags.worldFirstNeighborhoodMoment = 1;
      }
      if (state.tiles.some((tile) => tile.owner === civ.id && tile.district?.complete &&
          (tile.district.type === 'neighborhood' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'neighborhood'))) {
        civ.flags.firstNeighborhoodMoment = 1;
      }
    }
    if (saveVersion < 59 && !civ.isCityState && state.tiles.some((tile) =>
      tile.owner === civ.id && tile.district?.complete &&
      (tile.district.type === 'encampment' || tile.district.type === 'thanh') &&
      tile.district.buildings.some((id) => ['barracks', 'stable', 'ordu'].includes(id)) &&
      tile.district.buildings.includes('armory') && tile.district.buildings.includes('militaryAcademy'))) {
      civ.flags.fullyDevelopedEncampmentMoment = 1;
    }
    if (saveVersion < 58 && !civ.isCityState) {
      const ownCityCount = state.cities.filter((city) => city.owner === civ.id).length;
      const largestRivalCityCount = Math.max(0, ...state.civs
        .filter((rival) => rival.alive && !rival.isCityState && rival.id !== civ.id)
        .map((rival) => state.cities.filter((city) => city.owner === rival.id).length));
      if (ownCityCount >= largestRivalCityCount + 3) civ.flags.largestCivilizationMoment = 1;
    }
    if (saveVersion < 57) {
      // Natural Wonder discovery moments have no historical event log. Existing
      // explored wonders are treated as already scored to prevent re-awarding.
      for (const tile of state.tiles) {
        if (!tile.naturalWonder || !civ.explored?.[tileKey(tile.q, tile.r)]) continue;
        civ.flags[`naturalWonderDiscovered:${tile.naturalWonder}`] = 1;
        civ.flags[`naturalWonderFirstInWorld:${tile.naturalWonder}`] = 1;
      }
    }
    if (saveVersion < 55 && !civ.isCityState) {
      const tierOf = (id: string | null) => !id ? 0
        : ['chiefdom', 'autocracy', 'oligarchy', 'classicalRepublic'].includes(id) ? 1
          : ['merchantRepublic', 'monarchy', 'theocracy'].includes(id) ? 2
            : ['democracy', 'communism', 'fascism'].includes(id) ? 3 : 0;
      const currentTier = tierOf(civ.government);
      // Adopting a higher-tier Government requires progressing through earlier
      // Government tiers, so the current tier is a lower bound on past moments.
      for (let tier = 1; tier <= currentTier; tier++) {
        civ.flags[`firstTier${tier}GovernmentMoment`] = 1;
      }
      const highestObservedTier = Math.max(0, ...state.civs.map((other) => tierOf(other.government)));
      for (let tier = 1; tier <= highestObservedTier; tier++) {
        civ.flags[`firstTier${tier}GovernmentWorldMoment`] = 1;
      }
    }
    // Older saves did not retain the one-time City-State first-Suzerain event;
    // conservatively suppress it rather than award a possibly repeated moment.
    if (saveVersion < 53 && civ.isCityState) civ.cityStateHasHadSuzerain = true;
    else civ.cityStateHasHadSuzerain ??= false;
    civ.goldenAgesEntered ??= 0;
    civ.darkAgesEntered ??= 0;
    // A pre-v51 save did not retain era-start city counts; current ownership
    // is the closest recoverable baseline for its in-progress World Era.
    civ.ageStartCityCount ??= state.cities.filter((city) => city.owner === civ.id).length;
  }
  if (saveVersion < 52) {
    for (const civ of state.civs) {
      for (const [rawCityStateId, relation] of Object.entries(civ.diplomacy)) {
        const quest = relation.cityStateQuest;
        if (!quest || quest.type !== 'clearBarbarianCamp' || quest.completed || quest.failed || quest.target !== undefined) continue;
        const cityStateId = Number(rawCityStateId);
        const city = state.cities.find((item) => item.owner === cityStateId);
        const target = city && state.tiles
          .filter((tile) => tile.barbCamp && hexDistance(tile.q, tile.r, city.q, city.r) <= 5)
          .sort((a, b) => hexDistance(a.q, a.r, city.q, city.r) - hexDistance(b.q, b.r, city.q, city.r))[0];
        if (target) quest.target = `${target.q},${target.r}`;
        else quest.failed = true;
      }
    }
  }
  if (saveVersion < 22) {
    for (const tile of state.tiles) {
      if (tile.wonder === 'hubble') {
        delete tile.wonder;
        state.stats.wondersBuilt = Math.max(0, state.stats.wondersBuilt - 1);
      }
    }
    for (const city of state.cities) {
      const legacyHubbleOrders = city.production.filter((item) => item.kind === 'wonder' && item.id === 'hubble');
      if (legacyHubbleOrders.length) {
        city.production = city.production.filter((item) => item.kind !== 'wonder' || item.id !== 'hubble');
        city.productionOverflow = (city.productionOverflow ?? 0) + legacyHubbleOrders.reduce((sum, item) => sum + Math.floor(item.progress / 2), 0);
      }
    }
  }
  state.defeated = state.defeated ?? false;
  if (state.defeated && !state.defeatReason) state.defeatReason = 'elimination';
  state.nextNationalParkId = state.nextNationalParkId ?? (Math.max(0, ...state.tiles.map((tile) => tile.nationalParkId ?? 0)) + 1);
  if (saveVersion < 25) {
    for (const tile of state.tiles) if (tile.feature === 'forest') tile.woodsOldGrowth = true;
  }
  state.gameSpeed = normalizeGameSpeed(state.gameSpeed);
  state.notifications = state.notifications ?? [];
  state.religions = state.religions ?? [];
  state.stats = state.stats ?? { unitsBuilt: 0, citiesFounded: 0, battlesWon: 0, techsResearched: 0, wondersBuilt: 0 };
  for (const civ of state.civs) {
    if (civ.government === 'technocracy') {
      civ.government = 'syntheticTechnocracy';
      const legacyAdoptions = civ.governmentAdoptions?.technocracy;
      if (legacyAdoptions) {
        civ.governmentAdoptions ??= {};
        civ.governmentAdoptions.syntheticTechnocracy = Math.max(
          civ.governmentAdoptions.syntheticTechnocracy ?? 0, legacyAdoptions,
        );
        delete civ.governmentAdoptions.technocracy;
      }
    }
    civ.policies = (civ.policies ?? []).map((id) => id === 'spacefaring' ? 'integratedSpaceCell' : id);
    if (saveVersion < 12) civ.policies = (civ.policies ?? []).map((id) => id === 'socialMedia' ? 'onlineCommunities' : id);
    if (saveVersion < 23) {
      civ.policies = [...new Set((civ.policies ?? []).map((id) => id === 'totalWar' ? 'warsOfReligion' : id))];
    }
    civ.futureTechCompletions = civ.futureTechCompletions ?? (civ.techs.includes('futureTech') ? 1 : 0);
    civ.futureCivicCompletions = civ.futureCivicCompletions ?? (civ.civics.includes('futureCivic') ? 1 : 0);
    civ.governorTitles = civ.governorTitles ?? 0;
    civ.governors = civ.governors ?? [];
    // Older saves preserved a Governor's establishment state in cities they
    // had left. Civ VI removes those city effects on reassignment.
    for (const governor of civ.governors) {
      delete (governor as typeof governor & { establishmentDecayByCity?: Record<string, number> }).establishmentDecayByCity;
    }
    civ.diplomaticFavor = civ.diplomaticFavor ?? 0;
    civ.diplomaticVictoryPoints = civ.diplomaticVictoryPoints ?? 0;
    civ.strategicStockpile = civ.strategicStockpile ?? {};
    civ.techProgress = civ.techProgress ?? {};
    civ.civicProgressMap = civ.civicProgressMap ?? {};
    civ.boosts = civ.boosts ?? {};
    civ.inspirations = civ.inspirations ?? {};
    civ.tourismPressure = civ.tourismPressure ?? {};
    // Legacy saves only tracked lifetime generated Culture, not how much had
    // actually been applied to Civic costs; preserve their displayed progress.
    civ.civicCultureAppliedLifetime ??= civ.cultureLifetime ?? 0;
    civ.civicBoostCultureLifetime = civ.civicBoostCultureLifetime ?? 0;
    civ.bonusMods = civ.bonusMods ?? {};
    civ.greatPeoplePoints = civ.greatPeoplePoints ?? {};
    civ.greatPeopleRecruited = civ.greatPeopleRecruited ?? [];
    civ.greatPeopleActivated = civ.greatPeopleActivated ?? [];
    if (saveVersion < 76) {
      civ.greatPeopleActivated.push(...civ.greatPeopleRecruited
        .map((entry) => entry.slice(entry.indexOf(':') + 1))
        .filter((id) => (GREAT_PERSON_BY_ID[id]?.buildingYieldBonus || GREAT_PERSON_BY_ID[id]?.workshopCultureBonus) &&
          !civ.greatPeopleActivated.includes(id)));
    }
    // Before version 77, Bi Sheng incorrectly granted an immediate +150
    // Production effect. Old saves do not record which city received it, so
    // preserve that result and retire the person rather than granting it again.
    if (saveVersion < 77 && civ.greatPeopleRecruited.includes('engineer:biSheng') &&
        !civ.greatPeopleActivated.includes('biSheng')) {
      civ.greatPeopleActivated.push('biSheng');
    }
    civ.greatPeoplePassed = civ.greatPeoplePassed ?? [];
    civ.relics = civ.relics ?? 0;
    civ.greatWorkWritings = civ.greatWorkWritings ?? (civ.greatPeopleRecruited ?? []).filter((id) => id.startsWith('writer:')).length;
    civ.greatWorkArts = civ.greatWorkArts ?? (civ.greatPeopleRecruited ?? []).filter((id) => id.startsWith('artist:')).length;
    civ.greatWorkMusic = civ.greatWorkMusic ?? (civ.greatPeopleRecruited ?? []).filter((id) => id.startsWith('musician:')).length;
    civ.flags = civ.flags ?? {};
    civ.spies ??= [];
    if (saveVersion < 88) migrateBlackQueenSpyPromotions(state, civ);
    civ.flags.spiesBuilt ??= civ.spies.length;
    if (saveVersion < 38 && !civ.isCityState) {
      const difficulty = DIFFICULTY_BY_ID[state.difficulty];
      const extraAIStartingSettlers = civ.isHuman ? 0 : Math.max(0, (difficulty?.aiStartingSettlers ?? 1) - 1);
      const freePantheonSettler = civ.pantheon === 'religiousSettlements' ? 1 : 0;
      // Older saves counted only Settlers completed in a city's production.
      // Reconstruct the free initial and Religious Settlements copies here;
      // historical captures correctly remain excluded.
      civ.flags['settlersBuilt'] = (civ.flags['settlersBuilt'] ?? 0) + 1 + extraAIStartingSettlers + freePantheonSettler;
    }
    if (saveVersion < 39 && !civ.isCityState) {
      const freeFertilityBuilder = civ.pantheon === 'fertilityRites' ? 1 : 0;
      const freePyramidsBuilder = state.tiles.some((tile) => tile.owner === civ.id && tile.wonder === 'pyramids' &&
        state.cities.find((city) => city.id === tile.cityId)?.originalOwner === civ.id) ? 1 : 0;
      const trackedDifficultyBuilders = civ.flags['difficultyBuildersGranted'] ?? 0;
      // Village rewards and pre-save Ancestral Hall grants were not recorded,
      // so these known sources are a best-effort lower bound for legacy saves.
      civ.flags['buildersBuilt'] = (civ.flags['buildersBuilt'] ?? 0) + freeFertilityBuilder +
        freePyramidsBuilder + trackedDifficultyBuilders;
    }
    civ.atWarWith = civ.atWarWith ?? [];
    civ.diplomacy = civ.diplomacy ?? {};
    for (const relation of Object.values(civ.diplomacy)) relation.grievanceBalance = relation.grievanceBalance ?? 0;
    civ.researchGoal = civ.researchGoal ?? civ.researching;
    civ.civicGoal = civ.civicGoal ?? civ.civic;
    civ.envoys = civ.envoys ?? 0;
    civ.influencePoints = civ.influencePoints ?? 0;
    civ.envoysSent = civ.envoysSent ?? {};
    civ.spaceship = civ.spaceship ?? { satellite: false, moon: false, mars: false } as GameState['civs'][number]['spaceship'];
    civ.spaceship.exoplanetLaunched = civ.spaceship.exoplanetLaunched ?? false;
    civ.spaceship.lightYears = civ.spaceship.lightYears ?? 0;
    civ.spaceship.lagrangeStations = civ.spaceship.lagrangeStations ?? 0;
    civ.spaceship.terrestrialStations = civ.spaceship.terrestrialStations ?? 0;
    let strongest = civ.flags['strongestUnitStrengthBuilt'] ?? 0;
    let strongestRanged = civ.flags['strongestRangedStrengthBuilt'] ?? 0;
    for (const [key, count] of Object.entries(civ.flags)) {
      if (!key.startsWith('builtUnit:') || count <= 0) continue;
      const def = UNIT_BY_ID[key.slice('builtUnit:'.length)];
      strongest = Math.max(strongest, def?.strength ?? 0);
      strongestRanged = Math.max(strongestRanged, def?.rangedStrength ?? 0);
    }
    for (const unit of state.units) {
      if (unit.owner !== civ.id) continue;
      strongest = Math.max(strongest, UNIT_BY_ID[unit.type]?.strength ?? 0);
      strongestRanged = Math.max(strongestRanged, UNIT_BY_ID[unit.type]?.rangedStrength ?? 0);
    }
    civ.flags['strongestUnitStrengthBuilt'] = strongest;
    civ.flags['strongestRangedStrengthBuilt'] = strongestRanged;
    // Version 1 gave every major civilization one generic Envoy at setup.
    // Remove only that fabricated starting Envoy; civic-earned Envoys remain.
    if (saveVersion < 2 && !civ.isCityState) civ.envoys = Math.max(0, (civ.envoys ?? 0) - 1);
    // Earlier project versions created wars only through explicit declarations;
    // they had no Suzerain-propagated war state.
    if (saveVersion < 3) {
      for (const relation of Object.values(civ.diplomacy ?? {})) {
        if (relation.war) relation.warBySuzerainty = false;
      }
    }
  }
  for (const civ of state.civs) {
    grantCatherineCastleSpy(state, civ);
    grantWuDefensiveTacticsSpy(state, civ);
  }
  // Great Work yields are now based on actual housed records. Rebuild records
  // for legacy saves from the Great People that produced them.
  for (const civ of state.civs) restoreGreatWorks(state, civ, saveVersion < 74);
  if (saveVersion < 72) {
    for (const civ of state.civs) {
      const worksByClass = (personClass: string) => (civ.greatPeopleRecruited ?? []).reduce((sum, entry) => {
        const [entryClass, personId] = entry.split(':');
        const person = GREAT_PERSON_BY_ID[personId];
        return sum + (entryClass === personClass && person?.greatWork ? person.greatWorkCount ?? 1 : 0);
      }, 0);
      civ.greatWorkWritings = worksByClass('writer');
      civ.greatWorkArts = worksByClass('artist');
      civ.greatWorkMusic = worksByClass('musician');
      civ.greatWorks = civ.greatWorkWritings + civ.greatWorkArts + civ.greatWorkMusic;
    }
  }
  for (const civ of state.civs) initializeRelicSlotSources(state, civ);
  if (saveVersion < 71) {
    // Reconstruct as many legacy aggregate Relics as current city slots allow.
    // Any remainder stays in the empire record but is unplaced and yields nothing.
    for (const civ of state.civs) restoreRelicSlots(state, civ);
  }
  if (saveVersion < 42) {
    for (const civ of state.civs) {
      const knownStations = state.cities.filter((city) => city.owner === civ.id)
        .reduce((sum, city) => sum + (city.terrestrialStations ?? 0), 0);
      const legacyStations = Math.max(0, civ.spaceship.terrestrialStations - knownStations);
      if (legacyStations > 0) {
        const capital = state.cities.find((city) => city.owner === civ.id && city.isCapital) ??
          state.cities.find((city) => city.owner === civ.id);
        if (capital) capital.terrestrialStations = (capital.terrestrialStations ?? 0) + legacyStations;
      }
    }
  }
  if (saveVersion < 43) {
    // Earlier maps retained river-side bits but not the river identity needed
    // to enforce Gathering Storm's one-Dam-per-river limit. Rebuild connected
    // river networks; legacy flag-only saves receive inferred river-side bits.
    for (const tile of state.tiles) {
      if (tile.riverEdges !== undefined || !tile.river) continue;
      tile.riverEdges = 0;
      for (const neighbor of tileNeighbors(state, tile)) {
        if (!neighbor.river) continue;
        const direction = HEX_DIRS.findIndex((delta) => tile.q + delta.q === neighbor.q && tile.r + delta.r === neighbor.r);
        if (direction >= 0) tile.riverEdges |= 1 << direction;
      }
    }
    let riverId = 0;
    const visited = new Set<string>();
    for (const tile of state.tiles) {
      const key = `${tile.q},${tile.r}`;
      if (!tile.riverEdges || visited.has(key)) continue;
      const network: typeof state.tiles = [];
      const pending = [tile];
      visited.add(key);
      while (pending.length) {
        const current = pending.pop()!;
        network.push(current);
        for (const neighbor of tileNeighbors(state, current)) {
          const neighborKey = `${neighbor.q},${neighbor.r}`;
          if (!visited.has(neighborKey) && riverBetween(current, neighbor)) {
            visited.add(neighborKey);
            pending.push(neighbor);
          }
        }
      }
      for (const riverTile of network) {
        riverTile.riverEdgeIds ??= [];
        for (let direction = 0; direction < 6; direction++) {
          if ((riverTile.riverEdges ?? 0) & (1 << direction)) riverTile.riverEdgeIds[direction] = riverId;
        }
      }
      riverId++;
    }
  }
  for (const city of state.cities) {
    if (saveVersion < 47) {
      const activeOrder = city.production[0];
      const activeUnit = activeOrder?.kind === 'unit' ? UNIT_BY_ID[activeOrder.id] : undefined;
      const owner = state.civs.find((civ) => civ.id === city.owner);
      if (activeOrder && activeUnit?.resource && owner) {
        const cost = Math.round((activeUnit.resourceCost ?? 0) * gameSpeedCostMultiplier(state.gameSpeed));
        const available = owner.strategicStockpile[activeUnit.resource] ?? 0;
        if (available >= cost) {
          owner.strategicStockpile[activeUnit.resource] = available - cost;
          activeOrder.resourcePaid = true;
        }
      }
    }
    if (city.culturePlotsAcquired === undefined) {
      // Older saves only stored the project's former threshold recurrence.
      // Reconstruct its expansion count so the corrected cost curve does not
      // reset a mature city's progress to its first plot.
      let legacyThreshold = 10;
      let acquired = 0;
      while (legacyThreshold < city.cultureThreshold && acquired < 200) {
        legacyThreshold = Math.floor(legacyThreshold * 1.22 + 4);
        acquired++;
      }
      city.culturePlotsAcquired = acquired;
    }
    city.tradingPostOwners = city.tradingPostOwners ?? [];
    const currentOwner = state.civs.find((civ) => civ.id === city.owner);
    if (currentOwner?.civ === 'rome' && !city.tradingPostOwners.includes(currentOwner.id)) {
      city.tradingPostOwners.push(currentOwner.id);
    }
    const founder = state.civs.find((civ) => civ.id === city.originalOwner);
    if (founder?.civ === 'rome' && founder.leader === 'Trajan' && !city.buildings.includes('monument')) {
      city.buildings.push('monument');
    }
    city.pressure = city.pressure ?? {};
    city.pop = Math.max(1, city.pop ?? 1);
    if (city.pressure.atheism === undefined) city.pressure.atheism = city.pop * 50;
    synchronizeCityReligion(state, city);
    city.cityAttackUsed = city.cityAttackUsed ?? false;
    city.walls = city.walls ?? 0;
    city.wallHp = city.wallHp ?? 0;
    if (city.urbanDefenseHp === undefined && currentOwner && hasTech(currentOwner, 'steel')) city.urbanDefenseHp = 400;
    const wallIds = ['walls', 'medievalWalls', 'renaissanceWalls', 'tsikhe'];
    const savedWallLevels = wallIds.filter((id) => city.buildings.includes(id)).length;
    city.walls = Math.max(city.walls ?? 0, savedWallLevels);
    const savedWallMaxHp = city.buildings.reduce((total, id) => total + (id === 'tsikhe' ? 200 : wallIds.includes(id) ? 100 : 0), 0);
    city.wallMaxHp = Math.max(city.wallMaxHp ?? 0, savedWallMaxHp, city.walls * 100);
    if (city.walls > 0 && city.wallHp <= 0) city.wallHp = outerDefenseMaxHp(city);
    if (city.wallLastDamagedTurn === undefined && city.walls > 0 && city.wallHp < outerDefenseMaxHp(city)) {
      city.wallLastDamagedTurn = state.turn - 3;
    }
  }
  if (saveVersion < 46) {
    // Earlier versions modeled Airport as a City Center building. Move it to
    // the Aerodrome and preserve it as a completed building for existing saves.
    for (const city of state.cities) {
      if (!city.buildings.includes('airport')) continue;
      const owner = state.civs.find((civ) => civ.id === city.owner);
      const completedAero = state.tiles.find((tile) => tile.cityId === city.id &&
        tile.district?.type === 'aerodrome' && tile.district.complete);
      const aero = completedAero ?? state.tiles.find((tile) => {
        if (tile.cityId !== city.id || tile.owner !== city.owner || tile.district || tile.wonder ||
            tile.naturalWonder || tile.nationalParkId !== undefined || tile.hills ||
            isWaterTerrain(tile.terrain) || tile.terrain === 'mountain' || !owner ||
            tile.feature === 'floodplains') return false;
        if (tile.feature === 'forest' && !hasTech(owner!, 'mining')) return false;
        if (tile.feature === 'rainforest' && !hasTech(owner!, 'bronzeWorking')) return false;
        if (tile.feature === 'marsh' && !hasTech(owner!, 'irrigation')) return false;
        const center = state.tiles.find((candidate) => candidate.q === city.q && candidate.r === city.r);
        return !!center && tileDistance(center, tile) <= 3;
      });
      if (!aero) continue;
      if (!aero.district) aero.district = { type: 'aerodrome', complete: true, buildings: [] };
      aero.district.buildings = [...new Set([...aero.district.buildings, 'hangar', 'airport'])];
      if (!completedAero) {
        if (['forest', 'rainforest', 'marsh'].includes(aero.feature ?? '')) {
          if (aero.feature === 'forest') aero.woodsOldGrowth = false;
          aero.feature = undefined;
        }
        aero.improvement = undefined;
        aero.improvementPillaged = undefined;
      }
      if (city.pillagedBuildings?.includes('airport')) {
        aero.district.pillagedBuildings = [...new Set([...(aero.district.pillagedBuildings ?? []), 'airport'])];
      }
      city.buildings = city.buildings.filter((id) => id !== 'airport');
      if (city.pillagedBuildings) city.pillagedBuildings = city.pillagedBuildings.filter((id) => id !== 'airport');
    }
  }
  if (saveVersion < 15) {
    const vietnamOwners = new Set(state.civs.filter((civ) => civ.civ === 'vietnam').map((civ) => civ.id));
    for (const tile of state.tiles) {
      if (!tile.district || tile.district.type !== 'encampment' || !vietnamOwners.has(tile.owner ?? -1)) continue;
      if (!tile.district.buildings.includes('thanh')) continue;
      tile.district.type = 'thanh';
      tile.district.buildings = tile.district.buildings.filter((id) => id !== 'thanh');
    }
    for (const city of state.cities) {
      city.buildings = city.buildings.filter((id) => id !== 'thanh');
      for (const item of city.production) {
        if (item.kind === 'building' && item.id === 'thanh') {
          item.kind = 'district';
          item.id = 'thanh';
        }
      }
    }
  }
  if (saveVersion < 16) {
    const brazilOwners = new Set(state.civs.filter((civ) => civ.civ === 'brazil').map((civ) => civ.id));
    for (const tile of state.tiles) {
      if (!tile.district || tile.district.type !== 'entertainmentComplex' || !brazilOwners.has(tile.owner ?? -1)) continue;
      if (!tile.district.buildings.includes('streetCarnival')) continue;
      tile.district.type = 'streetCarnival';
      tile.district.buildings = tile.district.buildings.filter((id) => id !== 'streetCarnival');
    }
    for (const city of state.cities) {
      city.buildings = city.buildings.filter((id) => id !== 'streetCarnival');
      for (const item of city.production) {
        if (item.kind === 'building' && item.id === 'streetCarnival') {
          item.kind = 'district';
          item.id = 'streetCarnival';
        }
      }
    }
  }
  if (saveVersion < 17) {
    const romanOwners = new Set(state.civs.filter((civ) => civ.civ === 'rome').map((civ) => civ.id));
    for (const tile of state.tiles) {
      if (!tile.district || tile.district.type !== 'aqueduct' || !romanOwners.has(tile.owner ?? -1)) continue;
      if (!tile.district.buildings.includes('bath')) continue;
      tile.district.type = 'bath';
      tile.district.buildings = tile.district.buildings.filter((id) => id !== 'bath');
    }
    for (const city of state.cities) {
      city.buildings = city.buildings.filter((id) => id !== 'bath');
      for (const item of city.production) {
        if (item.kind === 'building' && item.id === 'bath') {
          item.kind = 'district';
          item.id = 'bath';
        }
      }
    }
  }
  if (saveVersion < 18) {
    const germanOwners = new Set(state.civs.filter((civ) => civ.civ === 'germany').map((civ) => civ.id));
    for (const tile of state.tiles) {
      if (!tile.district || tile.district.type !== 'industrialZone' || !germanOwners.has(tile.owner ?? -1)) continue;
      if (!tile.district.buildings.includes('hansa')) continue;
      tile.district.type = 'hansa';
      tile.district.buildings = tile.district.buildings.filter((id) => id !== 'hansa');
    }
    for (const city of state.cities) {
      city.buildings = city.buildings.filter((id) => id !== 'hansa');
      for (const item of city.production) {
        if (item.kind === 'building' && item.id === 'hansa') {
          item.kind = 'district';
          item.id = 'hansa';
        }
      }
    }
  }
  if (saveVersion < 19) {
    const russianOwners = new Set(state.civs.filter((civ) => civ.civ === 'russia').map((civ) => civ.id));
    for (const tile of state.tiles) {
      if (!tile.district || tile.district.type !== 'holySite' || !russianOwners.has(tile.owner ?? -1)) continue;
      if (!tile.district.buildings.includes('lavra')) continue;
      tile.district.type = 'lavra';
      tile.district.buildings = tile.district.buildings.filter((id) => id !== 'lavra');
    }
    for (const city of state.cities) {
      city.buildings = city.buildings.filter((id) => id !== 'lavra');
      for (const item of city.production) {
        if (item.kind === 'building' && item.id === 'lavra') {
          item.kind = 'district';
          item.id = 'lavra';
        }
      }
    }
  }
  if (saveVersion < 20) {
    const englishOwners = new Set(state.civs.filter((civ) => civ.civ === 'england').map((civ) => civ.id));
    for (const tile of state.tiles) {
      if (!tile.district || tile.district.type !== 'harbor' || !englishOwners.has(tile.owner ?? -1)) continue;
      if (!tile.district.buildings.includes('royalDockyard')) continue;
      tile.district.type = 'royalDockyard';
      tile.district.buildings = tile.district.buildings.filter((id) => id !== 'royalDockyard');
    }
    for (const city of state.cities) {
      city.buildings = city.buildings.filter((id) => id !== 'royalDockyard');
      for (const item of city.production) {
        if (item.kind === 'building' && item.id === 'royalDockyard') {
          item.kind = 'district';
          item.id = 'royalDockyard';
        }
      }
    }
  }
  return state;
}

function storage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function saveGame(state: GameState, slot = SAVE_KEY): boolean {
  const s = storage();
  if (!s) return false;
  try {
    s.setItem(slot, serializeGame(state));
    return true;
  } catch {
    return false;
  }
}

export function loadGame(slot = SAVE_KEY): GameState | null {
  const s = storage();
  if (!s) return null;
  const raw = s.getItem(slot);
  if (!raw) return null;
  try {
    return deserializeGame(raw);
  } catch {
    return null;
  }
}

export function hasSave(slot = SAVE_KEY): boolean {
  return !!storage()?.getItem(slot);
}

export function deleteSave(slot = SAVE_KEY): void {
  storage()?.removeItem(slot);
}

export function autosave(state: GameState): boolean {
  return saveGame(state, AUTOSAVE_KEY);
}

export function loadAutosave(): GameState | null {
  return loadGame(AUTOSAVE_KEY);
}

export function downloadSave(state: GameState): void {
  const raw = serializeGame(state);
  const blob = new Blob([raw], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `civsau-turn-${state.turn}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function uploadSave(file: File): Promise<GameState> {
  const text = await file.text();
  return deserializeGame(text);
}

export { createGame };
