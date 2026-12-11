import { baseGovernmentLegacyPct, hasActiveGovernment, hasGovernmentEffect, hasActivePolicy } from './government';
import type { City, Civ, CityStateDef, GameState, Mods, UnitClass } from './types';
import { CIV_BY_ID } from './data/civs';
import { GOVERNMENT_BY_ID, POLICY_BY_ID } from './data/governments';
import { BELIEF_BY_ID } from './data/religions';
import { WONDER_BY_ID } from './data/wonders';
import { CITY_STATE_BY_ID, DIFFICULTY_BY_ID } from './data/cityStates';
import { BUILDING_BY_ID } from './data/buildings';
import { RESOURCE_BY_ID, resourceImprovementForTile } from './data/terrain';
import { DISTRICT_BY_ID } from './data/districts';
import { getCiv, getTile, hasTech } from './map';
import { effectiveEnvoyCount } from './governors';
import { allianceAgreement } from './alliances';
import { founderBeliefReligions } from './beliefAccess';
import { gameHasExpansion, resourceRevealTech } from './ruleset';
import { addUserModModifiers } from './userMods';

type NumericModKey = { [Key in keyof Mods]-?: Mods[Key] extends number | undefined ? Key : never }[keyof Mods];

const MOD_KEYS = [
  'cityFood', 'cityProduction', 'cityGold', 'cityScience', 'cityCulture', 'cityFaith',
  'foodPct', 'productionPct', 'goldPct', 'sciencePct', 'culturePct', 'faithPct',
  'empireGold', 'empireScience', 'empireCulture', 'empireFaith',
  'housing', 'amenities', 'amenityYieldBonusPct', 'combat', 'navalOceanAccess', 'vsDifferentReligion', 'pillageYieldPct', 'tradeRoutePlunderPct', 'seaTradeRoutePlunderPct', 'landFlankingBonusPct', 'navalFlankingBonusPct', 'supportBonusPct', 'tradeRouteYieldPct', 'productionPerCommercialHubEncampmentPct', 'culturePerSpecialtyDistrict', 'rangedCombat', 'cityDefense', 'loyaltyIfGarrisoned', 'cityRangedCombat',
  'unitProductionPct', 'militaryUnitProductionPct', 'siegeUnitProductionPct', 'rangedUnitProductionPct', 'navalRangedProductionPct', 'navalRaiderProductionPct', 'antiCavalryProductionPct', 'supportUnitProductionPct', 'settlerProductionPct', 'builderProductionPct',
  'districtProductionPct', 'wonderProductionPct', 'buildingProductionPct', 'projectProductionPct', 'districtProjectYieldPct',
  'tradeRoutes', 'tradeGold', 'tradeScience', 'tradeCulture', 'tradeFaith',
  'greatPeoplePct', 'greatScientistPoints', 'greatProphetPoints', 'greatGeneralPoints', 'greatEngineerPoints', 'greatEngineerPerWorkshop', 'greatScientistPerUniversity',
  'greatScientistPerResearchLab', 'greatEngineerPerFactory', 'greatEngineerPerPowerPlant',
  'tourismPct', 'tradeRouteTourismPct', 'workshopCulture', 'relicFaithPct', 'movement', 'navalMovement', 'sight', 'builderCharges',
  'militaryEngineerCharges', 'militaryEngineerProductionPct',
  'borderGrowthPct', 'growthPct', 'maintenance', 'unitCostPct',
  'eurekaPct', 'inspirationPct', 'eraScore',
  'influencePoints',
  'goldPurchaseDiscount', 'tilePurchaseDiscount', 'faithPurchaseDiscount', 'warWearinessReductionPct', 'unitUpgradeDiscount', 'unitUpgradeResourceDiscount',
  'vsCity', 'vsBarbarians', 'heal',
  'extraWildcard', 'extraMilitary', 'extraEconomic', 'extraDiplomatic',
  'firstStrikeDamage', 'greatGeneralPct', 'greatScientistPct', 'greatProphetPct',
] as const satisfies readonly NumericModKey[];

// These numeric fields describe direct, one-time effects and must not be summed
// into the additive modifier bundle. Keep this list exhaustive with Mods.
const DIRECT_EFFECT_MOD_KEYS = ['housingEmpireWide', 'populationAllCurrentCities'] as const satisfies readonly NumericModKey[];
type UnclassifiedNumericModKey = Exclude<
  NumericModKey,
  (typeof MOD_KEYS)[number] | (typeof DIRECT_EFFECT_MOD_KEYS)[number]
>;
const allNumericModsAreClassified: UnclassifiedNumericModKey extends never ? true : never = true;
void allNumericModsAreClassified;

export function addMods(target: Mods, add: Mods | undefined): Mods {
  if (!add) return target;
  for (const k of MOD_KEYS) {
    const v = add[k];
    if (typeof v === 'number' && v !== 0) {
      target[k] = ((target[k] as number | undefined) ?? 0) + v;
    }
  }
  return target;
}

export function modTotal(mods: Mods, key: keyof Mods): number {
  return (mods[key] as number | undefined) ?? 0;
}

/** Oligarchy's combat bonus changed between Standard Rules and Gathering Storm. */
export function governmentUnitCombatBonus(state: GameState, civ: Civ | undefined, unitClass: UnitClass): number {
  if (!hasGovernmentEffect(civ, 'oligarchy')) return 0;
  const baseGame = !gameHasExpansion(state, 'riseAndFall');
  const applies = baseGame
    ? unitClass === 'melee'
    : unitClass === 'melee' || unitClass === 'antiCavalry' || unitClass === 'navalMelee';
  return applies ? 4 : 0;
}

/** Base Game Communism gives land units +4 Defense Strength, not city Production. */
export function governmentUnitDefenseBonus(state: GameState, civ: Civ | undefined, domain: string): number {
  return !gameHasExpansion(state, 'riseAndFall') && domain === 'land' &&
    hasActiveGovernment(civ, 'communism') ? 4 : 0;
}

/** Montezuma gains +1 attack strength for each distinct improved luxury in Aztec territory. */
export function aztecLuxuryAttackBonus(state: GameState, civ: Civ): number {
  if (civ.civ !== 'aztec') return 0;
  const luxuries = new Set(state.tiles
    .filter((tile) => tile.owner === civ.id && tile.resource)
    .filter((tile) => {
      const resource = RESOURCE_BY_ID[tile.resource!];
      return resource?.kind === 'luxury' &&
        (!resourceRevealTech(state, resource) || hasTech(civ, resourceRevealTech(state, resource)!)) &&
        tile.improvement === resourceImprovementForTile(resource, tile) &&
        !tile.improvementPillaged;
    })
    .map((tile) => tile.resource!));
  // Great Merchant Luxuries are off-map and therefore have no improvement tile,
  // but the reference game explicitly includes these four types in this bonus.
  const freeLuxuryPrefix = 'greatPersonLuxuryCopy:';
  for (const [flag, copies] of Object.entries(civ.flags)) {
    if (!flag.startsWith(freeLuxuryPrefix) || !Number.isFinite(copies) || copies <= 0) continue;
    const resource = RESOURCE_BY_ID[flag.slice(freeLuxuryPrefix.length)];
    if (resource?.kind === 'luxury' && resource.montezumaAttackBonus) luxuries.add(resource.id);
  }
  return luxuries.size;
}

export function civMods(state: GameState, civ: Civ): Mods {
  const mods: Mods = {};
  const def = CIV_BY_ID[civ.civ];
  addMods(mods, def?.mods);
  if (civ.civ === 'ottomans' && civ.leaderVariantId === 'suleimanMagnificent' &&
      (civ.age === 'golden' || civ.age === 'heroic')) {
    mods.sciencePct = (mods.sciencePct ?? 0) + 15;
    mods.culturePct = (mods.culturePct ?? 0) + 15;
  }
  if (civ.civ === 'arabia' && civ.leaderVariantId === 'saladinSultan') {
    mods.landFlankingBonusPct = (mods.landFlankingBonusPct ?? 0) + 100;
    mods.navalFlankingBonusPct = (mods.navalFlankingBonusPct ?? 0) + 100;
    mods.supportBonusPct = (mods.supportBonusPct ?? 0) + 100;
  }
  if (civ.leaderVariantId === 'kublaiKhan') {
    mods.extraEconomic = (mods.extraEconomic ?? 0) + 1;
  }
  // Holy Roman Emperor is Frederick Barbarossa's leader ability, not shared
  // Germany content; Ludwig II must not inherit the extra Military slot.
  if (civ.civ === 'germany' && civ.leaderVariantId === undefined) {
    mods.extraMilitary = (mods.extraMilitary ?? 0) + 1;
  }
  // To the World's End is Alexander's leader ability, not a Macedon-wide trait.
  if (civ.civ === 'macedon' && civ.leader === 'Alexander' && civ.leaderVariantId === undefined) {
    mods.warWearinessReductionPct = (mods.warWearinessReductionPct ?? 0) + 100;
  }
  if (civ.civ === 'norway' && civ.leaderVariantId === 'haraldVarangian') {
    // The 2023 leader update applies the maintenance reduction in every
    // ruleset; Rise & Fall / GS add levied-unit kill yields on top.
    mods.maintenance = (mods.maintenance ?? 0) - 2;
    // The August 2023 leader update added a Barbarian combat bonus for
    // Varangian Harald (separate from Konge's naval raiding kit).
    mods.vsBarbarians = (mods.vsBarbarians ?? 0) + 5;
    const staveChurches = state.cities.filter((city) => {
      if (city.owner !== civ.id) return false;
      const districtRecords = state.tiles.filter((tile) => tile.cityId === city.id &&
        tile.district?.buildings.includes('staveChurch'));
      // District state is authoritative when it exists: old city-level saves
      // can retain a duplicate entry after the district building is pillaged.
      if (districtRecords.length) return districtRecords.some((tile) => tile.district?.complete &&
        !tile.district.pillaged && !tile.district.pillagedBuildings?.includes('staveChurch'));
      return city.buildings.includes('staveChurch') && !city.pillagedBuildings?.includes('staveChurch');
    }).length;
    mods.influencePoints = (mods.influencePoints ?? 0) + staveChurches;
  }
  if (civ.civ === 'england' && gameHasExpansion(state, 'gatheringStorm')) {
    mods.militaryEngineerCharges = (mods.militaryEngineerCharges ?? 0) + 2;
    mods.militaryEngineerProductionPct = (mods.militaryEngineerProductionPct ?? 0) + 100;
  }
  addMods(mods, civ.bonusMods);
  mods.amenities = (mods.amenities ?? 0) - Math.max(0, civ.flags['bankruptcyAmenityPenalty'] ?? 0);
  if (civ.civ === 'australia' && civ.leader === 'John Curtin' &&
      (civ.flags['australiaProductionBoostTurnsRemaining'] ?? 0) > 0) {
    mods.productionPct = (mods.productionPct ?? 0) + 100;
  }
  if ((civ.flags['warlordsThroneProductionUntilTurn'] ?? 0) > state.turn) {
    mods.productionPct = (mods.productionPct ?? 0) + 20;
  }
  if ((civ.flags['bannockburnTurnsRemaining'] ?? 0) > 0) {
    mods.productionPct = (mods.productionPct ?? 0) + 100;
    mods.movement = (mods.movement ?? 0) + 2;
  }
  if (civ.civ === 'india' && civ.leaderVariantId === 'chandragupta' &&
      (civ.flags['arthashastraTurnsRemaining'] ?? 0) > 0) {
    mods.movement = (mods.movement ?? 0) + 2;
    mods.combat = (mods.combat ?? 0) + 5;
  }

  if (civ.civ === 'persia' && civ.leader === 'Cyrus' && (civ.flags['cyrusSurpriseWarTurnsRemaining'] ?? 0) > 0) {
    mods.movement = (mods.movement ?? 0) + 2;
  }

  // Surrounded by Glory belongs to Pericles; Gorgo replaces it with Thermopylae.
  if (civ.civ === 'greece' && civ.leaderVariantId === undefined) {
    const suzerainedCityStates = state.civs.filter((cityState) => cityState.isCityState && getSuzerain(state, cityState.id) === civ.id).length;
    mods.culturePct = (mods.culturePct ?? 0) + suzerainedCityStates * 5;
  }

  if (!civ.isHuman && !civ.isCityState) {
    const difficulty = DIFFICULTY_BY_ID[state.difficulty];
    if (difficulty) {
      mods.sciencePct = (mods.sciencePct ?? 0) + difficulty.aiSciencePct;
      mods.culturePct = (mods.culturePct ?? 0) + difficulty.aiCulturePct;
      mods.faithPct = (mods.faithPct ?? 0) + difficulty.aiFaithPct;
      mods.productionPct = (mods.productionPct ?? 0) + difficulty.aiProductionPct;
      mods.goldPct = (mods.goldPct ?? 0) + difficulty.aiGoldPct;
    }
  }

  if (civ.government && hasActiveGovernment(civ)) {
    const g = GOVERNMENT_BY_ID[civ.government];
    addMods(mods, g?.mods);
    if (civ.government === 'fascism' && gameHasExpansion(state, 'riseAndFall')) {
      mods.warWearinessReductionPct = (mods.warWearinessReductionPct ?? 0) + 15;
    }
  }
  if (!gameHasExpansion(state, 'riseAndFall')) {
    const autocracy = baseGovernmentLegacyPct(state, civ, 'autocracy', 10, 20);
    const classicalRepublic = baseGovernmentLegacyPct(state, civ, 'classicalRepublic', 15, 15);
    const merchantRepublic = baseGovernmentLegacyPct(state, civ, 'merchantRepublic', 15, 15);
    const theocracy = baseGovernmentLegacyPct(state, civ, 'theocracy', 15, 15);
    const democracy = baseGovernmentLegacyPct(state, civ, 'democracy', 30, 10);
    const communism = baseGovernmentLegacyPct(state, civ, 'communism', 10, 20);
    const fascism = baseGovernmentLegacyPct(state, civ, 'fascism', 20, 10);
    if (autocracy) mods.wonderProductionPct = (mods.wonderProductionPct ?? 0) + autocracy;
    if (classicalRepublic) mods.greatPeoplePct = (mods.greatPeoplePct ?? 0) + classicalRepublic;
    if (merchantRepublic) mods.goldPurchaseDiscount = (mods.goldPurchaseDiscount ?? 0) + merchantRepublic;
    if (theocracy) mods.faithPurchaseDiscount = (mods.faithPurchaseDiscount ?? 0) + theocracy;
    if (democracy) mods.districtProjectYieldPct = (mods.districtProjectYieldPct ?? 0) + democracy;
    if (communism) mods.productionPct = (mods.productionPct ?? 0) + communism;
    if (fascism) mods.militaryUnitProductionPct = (mods.militaryUnitProductionPct ?? 0) + fascism;
  }
  if (hasActivePolicy(civ, 'fascistLegacy')) {
    addMods(mods, { combat: 5, warWearinessReductionPct: 15 });
  }
  if (civ.atWarWith.length === 0 && state.civs.some((cityState) =>
    cityState.isCityState && cityState.civ === 'geneva' && hasSuzerainBonus(state, civ.id, cityState.id))) {
    mods.sciencePct = (mods.sciencePct ?? 0) + 15;
  }
  if (state.civs.some((cityState) =>
    cityState.isCityState && cityState.civ === 'antananarivo' && hasSuzerainBonus(state, civ.id, cityState.id))) {
    mods.culturePct = (mods.culturePct ?? 0) + Math.min(30, civ.greatPeopleRecruited.length * 2);
  }
  if (state.civs.some((cityState) =>
    cityState.isCityState && cityState.civ === 'hongKong' && hasSuzerainBonus(state, civ.id, cityState.id))) {
    mods.projectProductionPct = (mods.projectProductionPct ?? 0) + 20;
  }
  if (state.civs.some((cityState) =>
    cityState.isCityState && cityState.civ === 'brussels' && hasSuzerainBonus(state, civ.id, cityState.id))) {
    mods.wonderProductionPct = (mods.wonderProductionPct ?? 0) + 15;
  }
  if (state.civs.some((cityState) =>
    cityState.isCityState && cityState.civ === 'johannesburg' && hasSuzerainBonus(state, civ.id, cityState.id))) {
    const improvedResourceTypes = new Set(state.tiles.filter((tile) =>
      tile.owner === civ.id && !!tile.resource && !!tile.improvement && !tile.improvementPillaged,
    ).map((tile) => tile.resource));
    mods.cityProduction = (mods.cityProduction ?? 0) + improvedResourceTypes.size * (hasTech(civ, 'industrialization') ? 2 : 1);
  }
  if (state.civs.some((cityState) =>
    cityState.isCityState && cityState.civ === 'taruga' && hasSuzerainBonus(state, civ.id, cityState.id))) {
    const suzerainedCityStateIds = new Set(state.civs.filter((cityState) =>
      cityState.isCityState && hasSuzerainBonus(state, civ.id, cityState.id)).map((cityState) => cityState.id));
    const improvedStrategicTypes = new Set(state.tiles.filter((tile) =>
      (tile.owner === civ.id || (tile.owner !== undefined && suzerainedCityStateIds.has(tile.owner))) &&
      !!tile.resource && !!tile.improvement && !tile.improvementPillaged && RESOURCE_BY_ID[tile.resource]?.kind === 'strategic',
    ).map((tile) => tile.resource));
    mods.sciencePct = (mods.sciencePct ?? 0) + improvedStrategicTypes.size * 5;
  }
  if (state.civs.some((cityState) =>
    cityState.isCityState && cityState.civ === 'kandy' && hasSuzerainBonus(state, civ.id, cityState.id))) {
    mods.relicFaithPct = (mods.relicFaithPct ?? 0) + 50;
  }
  if (hasActivePolicy(civ, 'collectiveActivism') || hasActivePolicy(civ, 'internationalSpaceAgency')) {
    const suzerainedCityStates = state.civs.filter((cityState) => cityState.isCityState && getSuzerain(state, cityState.id) === civ.id).length;
    if (hasActivePolicy(civ, 'collectiveActivism')) mods.culturePct = (mods.culturePct ?? 0) + suzerainedCityStates * 5;
    if (hasActivePolicy(civ, 'internationalSpaceAgency')) mods.sciencePct = (mods.sciencePct ?? 0) + suzerainedCityStates * 5;
  }
  if (hasActivePolicy(civ, 'raj')) {
    const suzerainedCityStates = state.civs.filter((cityState) => cityState.isCityState && getSuzerain(state, cityState.id) === civ.id).length;
    mods.empireScience = (mods.empireScience ?? 0) + suzerainedCityStates * 2;
    mods.empireCulture = (mods.empireCulture ?? 0) + suzerainedCityStates * 2;
    mods.empireFaith = (mods.empireFaith ?? 0) + suzerainedCityStates * 2;
    mods.empireGold = (mods.empireGold ?? 0) + suzerainedCityStates * 2;
  }
  for (const p of civ.policies) {
    if (!hasActivePolicy(civ, p)) continue;
    const pol = POLICY_BY_ID[p];
    if (pol?.obsoleteCivic && civ.civics.includes(pol.obsoleteCivic)) continue;
    addMods(mods, pol?.mods);
  }
  if (hasActivePolicy(civ, 'monasticism')) mods.culturePct = (mods.culturePct ?? 0) - 25;
  if (hasActivePolicy(civ, 'inquisition')) mods.sciencePct = (mods.sciencePct ?? 0) - 25;
  if (hasActivePolicy(civ, 'disinformationCampaign')) {
    mods.sciencePct = (mods.sciencePct ?? 0) - 10;
    mods.culturePct = (mods.culturePct ?? 0) - 10;
  }
  if (hasActivePolicy(civ, 'automatedWorkforce')) {
    mods.projectProductionPct = (mods.projectProductionPct ?? 0) + 20;
    mods.amenities = (mods.amenities ?? 0) - 1;
  }
  if (hasActivePolicy(civ, 'robberBarons')) mods.amenities = (mods.amenities ?? 0) - 2;
  if (hasActivePolicy(civ, 'collectivism')) {
    mods.housing = (mods.housing ?? 0) + 2;
    mods.greatPeoplePct = (mods.greatPeoplePct ?? 0) - 50;
  }
  if (civ.pantheon) {
    addMods(mods, BELIEF_BY_ID[civ.pantheon]?.mods);
  }
  if (civ.religion) {
    const rel = state.religions.find((r) => r.id === civ.religion);
    if (rel) for (const b of rel.beliefs) addMods(mods, BELIEF_BY_ID[b]?.mods);
  }

  // Wonders owned by this civilization.
  for (const tile of state.tiles) {
    if (!tile.wonder || tile.owner !== civ.id) continue;
    const w = WONDER_BY_ID[tile.wonder];
    if (w) addMods(mods, w.mods);
  }

  addUserModModifiers(mods, state.enabledModIds, civ.civ);
  return mods;
}

export function getSuzerain(state: GameState, cityStateId: number): number | null {
  const cityState = state.civs.find((c) => c.id === cityStateId);
  if (!cityState?.isCityState || !cityState.alive) return null;
  let best: number | null = null;
  let bestCount = 0;
  for (const civ of state.civs) {
    if (civ.isCityState || !civ.alive) continue;
    const count = effectiveEnvoyCount(state, civ.id, cityStateId);
    if (count > bestCount) {
      best = civ.id;
      bestCount = count;
    }
  }
  if (bestCount < 3) return null;
  // Require strict lead.
  const tied = state.civs.filter((c) => c.alive && !c.isCityState && c.id !== best && effectiveEnvoyCount(state, c.id, cityStateId) === bestCount);
  return tied.length > 0 ? null : best;
}

/** Whether a civilization gets a City-State's unique Suzerain power directly or from a Level 3 Economic Alliance. */
export function hasSuzerainBonus(state: GameState, civId: number, cityStateId: number): boolean {
  const suzerainId = getSuzerain(state, cityStateId);
  if (suzerainId === null) return false;
  if (suzerainId === civId) return true;
  const civ = getCiv(state, civId);
  const agreement = allianceAgreement(civ?.diplomacy[suzerainId], 'economic');
  return !!agreement && agreement.turns > 0 && agreement.level >= 3;
}

function cityHasDistrict(state: GameState, city: City, type: string): boolean {
  return state.tiles.some((tile) => tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged &&
    (tile.district.type === type || DISTRICT_BY_ID[tile.district.type]?.replaces === type));
}

function cityHasActiveBuilding(state: GameState, city: City, buildingId: string): boolean {
  const eligibleIds = new Set([buildingId, ...Object.values(BUILDING_BY_ID)
    .filter((building) => building.replaces === buildingId)
    .map((building) => building.id)]);
  if (city.buildings.some((id) => eligibleIds.has(id) && !city.pillagedBuildings?.includes(id))) return true;
  return state.tiles.some((tile) => tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged &&
    tile.district.buildings.some((id) => eligibleIds.has(id) && !tile.district?.pillagedBuildings?.includes(id)));
}

function cityStateYield(type: CityStateDef['type']): keyof import('./types').Yields | null {
  if (type === 'scientific') return 'science';
  if (type === 'cultural') return 'culture';
  if (type === 'religious') return 'faith';
  if (type === 'trade') return 'gold';
  return null;
}

function papalPrimacyMultiplier(state: GameState, civ: Civ, cityStateId: number): number {
  const city = state.cities.find((entry) => entry.owner === cityStateId && entry.isCapital) ??
    state.cities.find((entry) => entry.owner === cityStateId);
  return city && founderBeliefReligions(state, civ).some((religion) =>
    religion.id === city.religion && religion.beliefs.includes('papalPrimacy')) ? 1.5 : 1;
}

/** Gathering Storm Envoy yields attach to the capital and matching tier buildings. */
function kilwaTypeBonusMultiplier(state: GameState, civId: number, cityId: number, cityStateId: number, type: CityStateDef['type']): number {
  if (getSuzerain(state, cityStateId) !== civId) return 1;
  const cityHasKilwa = state.tiles.some((tile) => tile.owner === civId && tile.cityId === cityId && tile.wonder === 'kilwaKisiwani');
  const sameTypeSuzerainCount = state.civs.filter((candidate) => {
    if (!candidate.isCityState || !candidate.alive || CITY_STATE_BY_ID[candidate.civ]?.type !== type) return false;
    return getSuzerain(state, candidate.id) === civId;
  }).length;
  return 1 + (cityHasKilwa ? 0.15 : 0) + (sameTypeSuzerainCount >= 2 ? 0.15 : 0);
}

export function cityStateYieldBonus(state: GameState, civ: Civ, city: City): Partial<import('./types').Yields> {
  const bonus: Partial<import('./types').Yields> = {};
  if (!civ.alive || civ.isCityState) return bonus;
  for (const cs of state.civs) {
    if (!cs.isCityState || !cs.alive || cs.diplomacy[civ.id]?.war) continue;
    const def = CITY_STATE_BY_ID[cs.civ];
    if (!def) continue;
    const sent = effectiveEnvoyCount(state, civ.id, cs.id);
    // Singapore's Suzerainty Production is local to each city and counts
    // distinct foreign civilizations reached from that city's Trade Routes.
    if (cs.civ === 'singapore' && hasSuzerainBonus(state, civ.id, cs.id)) {
      const foreignDestinations = new Set(civ.tradeRoutes.flatMap((route) => {
        if (route.fromCity !== city.id) return [];
        const destination = state.cities.find((candidate) => candidate.id === route.toCity);
        return destination && destination.owner !== civ.id ? [destination.owner] : [];
      }));
      bonus.production = (bonus.production ?? 0) + foreignDestinations.size * 2;
    }
    const yieldKey = cityStateYield(def.type);
    if (!yieldKey) continue;
    const districtByType: Record<CityStateDef['type'], string> = {
      scientific: 'campus', cultural: 'theaterSquare', religious: 'holySite', trade: 'commercialHub',
      industrial: 'industrialZone', military: 'encampment',
    };
    const district = districtByType[def.type];
    const amount = (def.type === 'trade' ? 4 : 2) * papalPrimacyMultiplier(state, civ, cs.id) *
      kilwaTypeBonusMultiplier(state, civ.id, city.id, cs.id, def.type);
    const add = (amount: number) => { bonus[yieldKey] = (bonus[yieldKey] ?? 0) + amount; };
    if (sent >= 1 && city.isCapital) add(amount);
    if (sent >= 3 && cityHasDistrict(state, city, district)) add(amount);
    if (sent >= 6 && cityHasDistrict(state, city, district)) add(amount);
  }
  return bonus;
}

/** Industrial and Militaristic envoy bonuses add local Production to eligible orders. */
export function cityStateProductionBonus(state: GameState, civ: Civ, city: City, kind: string): number {
  if (!civ.alive || civ.isCityState) return 0;
  let bonus = 0;
  const militaryOrder = kind === 'unit';
  const industrialOrder = kind === 'building' || kind === 'district' || kind === 'wonder';
  for (const cs of state.civs) {
    if (!cs.isCityState || !cs.alive || cs.diplomacy[civ.id]?.war) continue;
    const def = CITY_STATE_BY_ID[cs.civ];
    if (!def || (def.type !== 'military' && def.type !== 'industrial')) continue;
    const sent = effectiveEnvoyCount(state, civ.id, cs.id);
    if (!sent) continue;
    const allowed = def.type === 'military' ? militaryOrder : industrialOrder;
    if (!allowed) continue;
    const district = def.type === 'military' ? 'encampment' : 'industrialZone';
    const amount = 2 * papalPrimacyMultiplier(state, civ, cs.id) *
      kilwaTypeBonusMultiplier(state, civ.id, city.id, cs.id, def.type);
    if (sent >= 1 && city.isCapital) bonus += amount;
    if (sent >= 3 && cityHasDistrict(state, city, district)) bonus += amount;
    if (sent >= 6 && cityHasDistrict(state, city, district)) bonus += amount;
    if (def.type === 'industrial' && (kind === 'building' || kind === 'district' || kind === 'wonder')) {
      if (cs.civ === 'singapore') {
        if (sent >= 3 && cityHasActiveBuilding(state, city, 'workshop')) bonus += amount;
        if (sent >= 6 && cityHasActiveBuilding(state, city, 'factory')) bonus += amount;
      }
    }
  }
  return bonus;
}

export function capitalOf(state: GameState, civId: number): City | undefined {
  return state.cities.find((c) => c.owner === civId && c.isCapital) ??
    state.cities.find((c) => c.owner === civId);
}

export function ownerOfWonder(state: GameState, wonderId: string): number | null {
  const tile = state.tiles.find((t) => t.wonder === wonderId);
  return tile ? tile.owner ?? null : null;
}

export function tileOwnerCiv(state: GameState, tile: { owner?: number }): Civ | undefined {
  return tile.owner !== undefined ? getCiv(state, tile.owner) : undefined;
}

export function isNaturalWonderAdjacent(state: GameState, tile: { q: number; r: number }): boolean {
  const dirs = [{ q: 1, r: 0 }, { q: 1, r: -1 }, { q: 0, r: -1 }, { q: -1, r: 0 }, { q: -1, r: 1 }, { q: 0, r: 1 }];
  for (const d of dirs) {
    const t = getTile(state, tile.q + d.q, tile.r + d.r);
    if (t?.naturalWonder) return true;
  }
  return false;
}

export function adjacentTiles(state: GameState, tile: { q: number; r: number }) {
  const dirs = [{ q: 1, r: 0 }, { q: 1, r: -1 }, { q: 0, r: -1 }, { q: -1, r: 0 }, { q: -1, r: 1 }, { q: 0, r: 1 }];
  const out = [];
  for (const d of dirs) {
    const t = getTile(state, tile.q + d.q, tile.r + d.r);
    if (t) out.push(t);
  }
  return out;
}
