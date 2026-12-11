// ---------------------------------------------------------------------------
// CcivSau — core shared types
// ---------------------------------------------------------------------------

export const YIELD_KEYS = ['food', 'production', 'gold', 'science', 'culture', 'faith'] as const;
export type YieldKey = (typeof YIELD_KEYS)[number];
export type Yields = Record<YieldKey, number>;

export type GameSpeedId = 'online' | 'quick' | 'standard' | 'epic' | 'marathon';
export type MapSizeId = 'duel' | 'tiny' | 'small' | 'standard' | 'large' | 'huge';
export type RulesetId = 'base' | 'riseAndFall' | 'gatheringStorm';
export type DisasterIntensity = 0 | 1 | 2 | 3 | 4;
export type ContentPackId = 'vikings' | 'mayaGranColombia' | 'babylon' | 'khmerIndonesia' | 'byzantiumGaul' | 'australia' | 'vietnamKublai';

export function inferMapSize(width: number, height: number): MapSizeId {
  const sizes: { id: MapSizeId; width: number; height: number }[] = [
    { id: 'duel', width: 44, height: 26 }, { id: 'tiny', width: 60, height: 38 },
    { id: 'small', width: 74, height: 46 }, { id: 'standard', width: 84, height: 54 },
    { id: 'large', width: 96, height: 60 }, { id: 'huge', width: 106, height: 66 },
  ];
  return sizes.slice().sort((a, b) =>
    Math.abs(width - a.width) + Math.abs(height - a.height) - (Math.abs(width - b.width) + Math.abs(height - b.height)),
  )[0].id;
}

export type Era =
  | 'ancient'
  | 'classical'
  | 'medieval'
  | 'renaissance'
  | 'industrial'
  | 'modern'
  | 'atomic'
  | 'information'
  | 'future';

export type RoadTier = 'ancient' | 'classical' | 'industrial' | 'modern' | 'railroad';

export function roadTierForEra(era: Era): Exclude<RoadTier, 'railroad'> {
  const index = eraIndex(era);
  if (index < eraIndex('classical')) return 'ancient';
  if (index < eraIndex('industrial')) return 'classical';
  if (index < eraIndex('modern')) return 'industrial';
  return 'modern';
}

export function advanceRoadTier(tier: Exclude<RoadTier, 'railroad'>): Exclude<RoadTier, 'railroad'> {
  switch (tier) {
    case 'ancient': return 'classical';
    case 'classical': return 'industrial';
    case 'industrial': return 'modern';
    default: return 'modern';
  }
}

export function retreatRoadTier(tier: Exclude<RoadTier, 'railroad'>): Exclude<RoadTier, 'railroad'> {
  switch (tier) {
    case 'modern': return 'industrial';
    case 'industrial': return 'classical';
    case 'classical': return 'ancient';
    default: return 'ancient';
  }
}

/** Set an intrinsic road tier and derive the displayed/effective Persian tier. */
export function setRoadBaseTier(tile: Tile, tier: RoadTier, inPersianTerritory: boolean): void {
  if (tier === 'railroad') {
    tile.roadTier = 'railroad';
    delete tile.roadTierBase;
    return;
  }
  if (tile.roadTier === 'railroad') return;
  const currentBase = tile.roadTierBase ?? tile.roadTier;
  const base = currentBase && roadTierIndex(currentBase) > roadTierIndex(tier) ? currentBase : tier;
  if (!inPersianTerritory) {
    tile.roadTier = base;
    delete tile.roadTierBase;
    return;
  }
  const effective = advanceRoadTier(base);
  tile.roadTier = effective;
  if (effective !== base) tile.roadTierBase = base;
  else delete tile.roadTierBase;
}

/** Recalculate a road when its tile enters or leaves Persian territory. */
export function updateRoadTerritoryTier(tile: Tile, inPersianTerritory: boolean): void {
  if (!tile.road || !tile.roadTier || tile.roadTier === 'railroad') return;
  if (inPersianTerritory) {
    setRoadBaseTier(tile, tile.roadTierBase ?? tile.roadTier, true);
  } else if (tile.roadTierBase) {
    tile.roadTier = tile.roadTierBase;
    delete tile.roadTierBase;
  }
}

export function roadTierMovementCost(tier: RoadTier): number {
  switch (tier) {
    case 'industrial': return 0.75;
    case 'modern': return 0.5;
    case 'railroad': return 0.25;
    default: return 1;
  }
}

export function roadTierIndex(tier: RoadTier): number {
  return (['ancient', 'classical', 'industrial', 'modern', 'railroad'] as RoadTier[]).indexOf(tier);
}

export const ERAS: Era[] = [
  'ancient',
  'classical',
  'medieval',
  'renaissance',
  'industrial',
  'modern',
  'atomic',
  'information',
  'future',
];

export type Terrain =
  | 'grassland'
  | 'plains'
  | 'desert'
  | 'tundra'
  | 'snow'
  | 'coast'
  | 'ocean'
  | 'lake'
  | 'mountain';

export type Feature = 'forest' | 'rainforest' | 'marsh' | 'floodplains' | 'oasis' | 'reef' | 'ice' | 'volcanicSoil' | 'geothermalFissure';

export type ResourceKind = 'bonus' | 'luxury' | 'strategic';

export type UnitClass =
  | 'melee'
  | 'ranged'
  | 'antiCavalry'
  | 'cavalry'
  | 'siege'
  | 'support'
  | 'navalMelee'
  | 'navalRanged'
  | 'navalRaider'
  | 'carrier'
  | 'scout'
  | 'settler'
  | 'builder'
  | 'trader'
  | 'missionary'
  | 'naturalist'
  | 'archaeologist'
  | 'spy'
  | 'rockBand'
  | 'greatPerson'
  | 'airFighter'
  | 'airBomber';

export type Domain = 'land' | 'sea' | 'air';

export type DistrictType =
  | 'cityCenter'
  | 'campus'
  | 'holySite'
  | 'encampment'
  | 'harbor'
  | 'commercialHub'
  | 'theaterSquare'
  | 'acropolis'
  | 'industrialZone'
  | 'aqueduct'
  | 'entertainmentComplex'
  | 'neighborhood'
  | 'mbanza'
  | 'spaceport'
  | 'diplomaticQuarter'
  | 'thanh'
  | 'streetCarnival'
  | 'bath'
  | 'ikanda'
  | 'hansa'
  | 'lavra'
  | 'royalDockyard'
  | 'waterPark'
  | 'copacabana'
  | 'governmentPlaza'
  | 'dam'
  | 'canal'
  | 'aerodrome'
  | 'preserve'
  | 'seowon'
  | 'observatory'
  | 'oppidum'
  | 'suguba'
  | 'cothon'
  | 'hippodrome';

export type PolicySlot = 'military' | 'economic' | 'diplomatic' | 'wildcard';

export type GreatPersonClass =
  | 'scientist'
  | 'engineer'
  | 'merchant'
  | 'general'
  | 'admiral'
  | 'prophet'
  | 'writer'
  | 'artist'
  | 'musician';

export const GREAT_PERSON_CLASSES: GreatPersonClass[] = [
  'scientist',
  'engineer',
  'merchant',
  'general',
  'admiral',
  'prophet',
  'writer',
  'artist',
  'musician',
];

export type Age = 'golden' | 'heroic' | 'normal' | 'dark';

export type SelectableVictoryType = 'domination' | 'science' | 'culture' | 'religion' | 'diplomatic' | 'score';
export type VictoryType = SelectableVictoryType | 'default';
export const VICTORY_TYPES: readonly SelectableVictoryType[] = ['domination', 'science', 'culture', 'religion', 'diplomatic', 'score'];

// ---------------------------------------------------------------------------
// Definitions
// ---------------------------------------------------------------------------

export interface Mods {
  cityFood?: number;
  cityProduction?: number;
  cityGold?: number;
  cityScience?: number;
  cityCulture?: number;
  cityFaith?: number;
  foodPct?: number;
  productionPct?: number;
  productionPerCommercialHubEncampmentPct?: number;
  culturePerSpecialtyDistrict?: number;
  goldPct?: number;
  sciencePct?: number;
  culturePct?: number;
  faithPct?: number;
  empireGold?: number;
  empireScience?: number;
  empireCulture?: number;
  empireFaith?: number;
  housing?: number;
  housingEmpireWide?: number;
  populationAllCurrentCities?: number;
  amenities?: number;
  amenityYieldBonusPct?: number;
  combat?: number;
  vsDifferentReligion?: number;
  pillageYieldPct?: number;
  /** Additive bonus for Gold rewards from plundering any Trade Route. */
  tradeRoutePlunderPct?: number;
  /** Additive bonus for Gold rewards from plundering sea Trade Routes. */
  seaTradeRoutePlunderPct?: number;
  landFlankingBonusPct?: number;
  navalFlankingBonusPct?: number;
  supportBonusPct?: number;
  /** Allows naval units to enter ocean without the normal technology. */
  navalOceanAccess?: number;
  /** Yield percentage applied to all active Trade Routes. */
  tradeRouteYieldPct?: number;
  militaryUnitProductionPct?: number;
  /** Production modifier applied only to Siege class units. */
  siegeUnitProductionPct?: number;
  /** Production modifier applied only to land ranged units. */
  rangedUnitProductionPct?: number;
  /** Production modifier applied only to naval ranged units. */
  navalRangedProductionPct?: number;
  /** Production modifier applied only to naval raider units. */
  navalRaiderProductionPct?: number;
  rangedCombat?: number;
  cityDefense?: number;
  loyaltyIfGarrisoned?: number;
  cityRangedCombat?: number;
  unitProductionPct?: number;
  antiCavalryProductionPct?: number;
  supportUnitProductionPct?: number;
  settlerProductionPct?: number;
  builderProductionPct?: number;
  districtProductionPct?: number;
  wonderProductionPct?: number;
  buildingProductionPct?: number;
  projectProductionPct?: number;
  /** Base Game Democracy legacy bonus to active yields from district projects. */
  districtProjectYieldPct?: number;
  tradeRoutes?: number;
  tradeGold?: number;
  tradeScience?: number;
  tradeCulture?: number;
  tradeFaith?: number;
  greatPeoplePct?: number;
  greatScientistPoints?: number;
  greatProphetPoints?: number;
  greatGeneralPoints?: number;
  greatEngineerPoints?: number;
  greatEngineerPerWorkshop?: number;
  greatScientistPerUniversity?: number;
  greatScientistPerResearchLab?: number;
  greatEngineerPerFactory?: number;
  greatEngineerPerPowerPlant?: number;
  tourismPct?: number;
  tradeRouteTourismPct?: number;
  workshopCulture?: number;
  relicFaithPct?: number;
  movement?: number;
  navalMovement?: number;
  sight?: number;
  builderCharges?: number;
  militaryEngineerCharges?: number;
  militaryEngineerProductionPct?: number;
  borderGrowthPct?: number;
  growthPct?: number;
  maintenance?: number;
  unitCostPct?: number;
  eurekaPct?: number;
  inspirationPct?: number;
  eraScore?: number;
  goldPurchaseDiscount?: number;
  tilePurchaseDiscount?: number;
  faithPurchaseDiscount?: number;
  warWearinessReductionPct?: number;
  unitUpgradeDiscount?: number;
  unitUpgradeResourceDiscount?: number;
  vsCity?: number;
  vsBarbarians?: number;
  heal?: number;
  goldFromNavalVictory?: boolean;
  extraWildcard?: number;
  extraMilitary?: number;
  extraEconomic?: number;
  extraDiplomatic?: number;
  firstStrikeDamage?: number;
  greatGeneralPct?: number;
  greatScientistPct?: number;
  greatProphetPct?: number;
  influencePoints?: number;
}

export interface TechDef {
  id: string;
  /** Minimum ruleset profile that includes this technology node. */
  requiresRuleset?: RulesetId;
  name: string;
  era: Era;
  cost: number;
  /** Standard-speed base cost when a ruleset uses a different balance value. */
  costByRuleset?: Partial<Record<RulesetId, number>>;
  prereqs: string[];
  boost?: { text: string; trigger: string };
  repeatable?: boolean;
  quote?: string;
}

export interface CivicDef {
  id: string;
  /** Minimum ruleset profile that includes this civic node. */
  requiresRuleset?: RulesetId;
  name: string;
  era: Era;
  cost: number;
  /** Standard-speed base costs that differ by cumulative ruleset profile. */
  costByRuleset?: Partial<Record<RulesetId, number>>;
  prereqs: string[];
  inspiration?: { text: string; trigger: string };
  inspirationProgressPct?: number;
  repeatable?: boolean;
  quote?: string;
}

export interface UnitDef {
  id: string;
  /** Minimum ruleset profile that includes this non-civilization content. */
  requiresRuleset?: RulesetId;
  name: string;
  class: UnitClass;
  promotionClass?: string;
  cavalryRole?: 'light' | 'heavy' | 'ranged';
  domain: Domain;
  era: Era;
  cost: number;
  /** Ruleset-specific Production cost for units rebalanced by expansions. */
  costByRuleset?: Partial<Record<RulesetId, number>>;
  maintenance: number;
  /** Ruleset-specific upkeep for unique units rebalanced by expansions. */
  maintenanceByRuleset?: Partial<Record<RulesetId, number>>;
  faithCost?: number;
  faithPurchaseIncrement?: number;
  faithCostProgressionPct?: number;
  religiousStrength?: number;
  strength?: number;
  rangedStrength?: number;
  /** Strength used to damage attacking aircraft through automatic interception. */
  antiAirStrength?: number;
  /** Radius from this unit in which it intercepts air attacks. */
  antiAirRange?: number;
  bombardStrength?: number;
  /** Number of aircraft this naval Carrier can base on its tile. */
  aircraftCapacity?: number;
  range?: number;
  movement: number;
  /** Extra movement when the unit refreshes its turn in coastal waters. */
  coastalMovementBonus?: number;
  /** Extra movement when refreshing inside hostile territory while at war. */
  enemyTerritoryMovementBonus?: number;
  /** Passenger categories this unit may link to and move at its speed. */
  movementEscortCategories?: Array<'civilian' | 'support' | 'landMilitary'>;
  /** Maximum number of linked passengers, if this unit is a movement escort. */
  movementEscortCapacity?: number;
  /** Maximum passengers of any one category; defaults to the escort capacity. */
  movementEscortMaxPerCategory?: number;
  /** Extra movement when refreshing on open terrain (flat, without a blocking feature). */
  openTerrainMovementBonus?: number;
  /** This unit ignores enemy combat-unit Zone of Control. */
  ignoresUnitZoneOfControl?: boolean;
  /** This unit projects enemy Zone of Control even if its class normally does not. */
  exertsZoneOfControl?: boolean;
  /** Data tags for shared Combat effects that apply to selected unit categories. */
  combatTags?: string[];
  /** This land unit pays no additional Movement when disembarking. */
  ignoresDisembarkMovementPenalty?: boolean;
  /** Enemy units only detect this unit when adjacent or when they are Naval Raiders. */
  hiddenFromNonAdjacent?: boolean;
  /** This unit reveals enemy units of this class within its sight radius. */
  revealsUnitClass?: UnitClass;
  /** Coastal raids by this unit do not consume Movement. */
  coastalRaidsCostNoMovement?: boolean;
  /** This unit can detect units with the Camouflage promotion within sight. */
  revealsStealthedUnits?: boolean;
  /** Conditional strength modifiers used by unique units such as the Berserker. */
  strengthWhenAttacking?: number;
  strengthPenaltyWhenDefendingAgainstClass?: Partial<Record<UnitClass, number>>;
  sight?: number;
  /** Minimum city population required to train or purchase this unit. */
  prereqPopulation?: number;
  /** City Population consumed when this unit is completed. */
  populationCost?: number;
  tech?: string;
  /** Technology override for rulesets with different unit unlock trees. */
  techByRuleset?: Partial<Record<RulesetId, string>>;
  /** Technology or Civic that makes this unit unavailable for new production. */
  obsoleteTech?: string;
  obsoleteCivic?: string;
  civic?: string;
  /** Civic override for rulesets with different unit unlock trees. */
  civicByRuleset?: Partial<Record<RulesetId, string>>;
  resource?: string;
  resourceCost?: number;
  /** Some unique units require this resource only in the named cumulative ruleset. */
  resourceRequiredRuleset?: RulesetId;
  resourceMaintenance?: { resource: string; amount: number };
  canMoveAfterAttack?: boolean;
  /** Siege units with this flag may attack after spending Movement this turn. */
  canMoveAndAttack?: boolean;
  /** Mapuche Malón Raider uses only one Movement point to pillage. */
  canPillageWithOneMovement?: boolean;
  /** Flat ranged Strength when attacking a damaged enemy unit. */
  woundedTargetRangedBonus?: number;
  /** Strength gained for each Movement point left when combat begins. */
  unusedMovementCombatBonus?: number;
  /** Extra Combat Strength against military units. */
  combatBonusVsUnits?: number;
  /** Extra Combat Strength against specific military unit classes. */
  combatBonusVsUnitClasses?: Partial<Record<UnitClass, number>>;
  /** Extra Combat Strength against specific Light/Heavy/Ranged Cavalry roles. */
  combatBonusVsCavalryRoles?: Partial<Record<'light' | 'heavy' | 'ranged', number>>;
  /** Percent increase to this unit's combat XP from its unique unit trait. */
  combatXpBonusPct?: number;
  /** Multiplier applied to the ordinary adjacent-unit Support bonus. */
  supportBonusMultiplier?: number;
  /** Extra Combat Strength when attacking a City Center or defensible District. */
  districtAttackBonus?: number;
  /** Free promotion choices available immediately after this unit is trained. */
  freePromotionCount?: number;
  /** Percent increase to this unit's flanking strength bonus. */
  flankingBonusPct?: number;
  /** The unit can force a surviving defender to retreat after dealing more damage. */
  pushesDefender?: boolean;
  /** Cannot make a ranged attack after moving unless it has extra maximum Movement. */
  cannotMoveAndAttack?: boolean;
  /** Unit gets one extra attack this turn when enough Movement remains. */
  extraAttackIfMovementAllows?: boolean;
  /** Maximum paradrop distance from a normal friendly tile. */
  paradropRange?: number;
  /** Paradrop distance from an Aerodrome or Airstrip tile. */
  paradropExtendedRange?: number;
  /** Can target an enemy Support unit directly without removing its escort first. */
  canAttackSupportDirectly?: boolean;
  /** War-Cart ignores the normal anti-Cavalry strength bonus against Cavalry. */
  ignoresAntiCavalryBonus?: boolean;
  /** Kongo's Ngao Mbeba can move and see through Woods and Rainforest. */
  ignoresWoodsMovement?: boolean;
  /** Khevsur ignores the extra Movement cost of Hills. */
  ignoresHillsMovement?: boolean;
  ignoresWoodsSight?: boolean;
  district?: DistrictType;
  uniqueTo?: string;
  /** Persona-specific restrictions for unique units that must not leak to another leader profile. */
  unavailableToLeaderVariants?: string[];
  replaces?: string;
  /** Unique unit replacements that become standalone additions in later rulesets. */
  standaloneRulesets?: RulesetId[];
  /** Explicit upgrade destination for units outside the normal replacement chain. */
  upgradesTo?: string;
  charges?: number;
  desc?: string;
  abilities?: string[];
  icon?: string;
  /** Optional 1–3-symbol recipe for combined badges (for example, elephant + bow). */
  iconParts?: string[];
}

export interface BuildingDef {
  id: string;
  /** Minimum ruleset profile that includes this non-civilization content. */
  requiresRuleset?: RulesetId;
  /** Optional DLC pack required for this content. */
  requiresContentPack?: ContentPackId;
  name: string;
  cost: number;
  /** Ruleset-specific base Production cost for balance changes between versions. */
  costByRuleset?: Partial<Record<RulesetId, number>>;
  /** Ruleset-specific base yields for balance changes between versions. */
  yieldsByRuleset?: Partial<Record<RulesetId, Partial<Yields>>>;
  maintenance: number;
  maintenanceByRuleset?: Partial<Record<RulesetId, number>>;
  tech?: string;
  civic?: string;
  district?: DistrictType;
  requiredBuilding?: string;
  requiresBuilding?: string;
  /** At least one listed building must already be present in the city. */
  requiresAnyBuilding?: string[];
  /** Minimum Government tier required to build this Government Plaza building. */
  requiredGovernmentTier?: 1 | 2 | 3;
  /** Government Plaza buildings share one empire-wide choice slot per tier. */
  governmentBuildingTier?: 1 | 2 | 3;
  /** Requires an already-built or queued Government Plaza building at this tier. */
  requiresGovernmentBuildingTier?: 1 | 2;
  /** Unlocks Faith purchase of eligible land military units empire-wide. */
  faithPurchaseLandMilitary?: boolean;
  /** Foreign Ministry discounts City-State levies and strengthens levied units. */
  levyCostDiscountPct?: number;
  levyCombatStrength?: number;
  /** Heal the unit that kills an enemy unit. */
  healOnKill?: number;
  /** Production percentage toward Naval units trained in this building's city. */
  navalUnitProductionPct?: number;
  /** Add Science per two Coast/Lake tiles assigned to the building's city. */
  sciencePerTwoCoastalTiles?: boolean;
  /** Tourism awarded for Rock Band concerts at this building; requires concert support. */
  tourismFromRockConcerts?: number;
  mutuallyExclusiveWith?: string | string[];
  combatXpBonus?: Partial<Record<UnitClass, number>>;
  /** Extra training XP for listed unit types, used by unique-unit buildings. */
  combatXpBonusUnitTypes?: Record<string, number>;
  unitMovementBonus?: Partial<Record<UnitClass, number>>;
  citizenSlots?: number;
  settlerProductionPct?: number;
  governorTitles?: number;
  resource?: string;
  river?: boolean;
  coast?: boolean;
  yields?: Partial<Yields>;
  /** Gathering Storm electricity demand, paid by the city's local/regional supply. */
  powerLoad?: number;
  /** Renewable Power provided by a completed building, such as a Hydroelectric Plant. */
  powerOutput?: number;
  aircraftSlots?: number;
  /** Additional yields when the host city receives its full Power requirement. */
  poweredYields?: Partial<Yields>;
  /** Powered regional yield supplied to eligible City Centers. */
  poweredRegionalYields?: Partial<Yields>;
  poweredAmenities?: number;
  housing?: number;
  amenities?: number;
  loyaltyPerTurn?: number;
  diplomaticFavorPerTurn?: number;
  defense?: number;
  walls?: number;
  greatPeople?: Partial<Record<GreatPersonClass, number>>;
  greatWorkSlots?: Partial<Record<GreatWorkSlotType, number>>;
  tourism?: number;
  mods?: Mods;
  worshipBelief?: string;
  faithOnlyPurchase?: boolean;
  religiousSpreadCharges?: number;
  uniqueTo?: string;
  replaces?: string;
  desc?: string;
  maxPerCity?: number;
}

export interface DistrictDef {
  id: DistrictType;
  /** Minimum ruleset profile that includes this non-civilization content. */
  requiresRuleset?: RulesetId;
  /** Optional DLC pack required for this content. */
  requiresContentPack?: ContentPackId;
  name: string;
  cost: number;
  tech?: string;
  civic?: string;
  yields?: Partial<Yields>;
  /** Yields generated when a citizen works this district tile. */
  citizenYields?: Partial<Yields>;
  housing?: number;
  /** Adds Housing to every city owned by the Wonder's civilization. */
  housingEmpireWide?: number;
  /** Population granted to each owned city that exists when completed. */
  populationAllCurrentCities?: number;
  amenities?: number;
  defense?: number;
  maintenance?: number;
  greatPeople?: Partial<Record<GreatPersonClass, number>>;
  unitMovementBonus?: Partial<Record<UnitClass, number>>;
  tourism?: number;
  uniqueTo?: string;
  replaces?: DistrictType;
  coastal?: boolean;
  coast?: boolean;
  hillsOnly?: boolean;
  aircraftCapacity?: number;
  costProgression?: 'tree' | 'game' | 'none';
  costProgressionParam?: number;
  desc?: string;
}

export interface WonderDef {
  id: string;
  /** Minimum ruleset profile that includes this non-civilization content. */
  requiresRuleset?: RulesetId;
  name: string;
  era: Era;
  cost: number;
  tech?: string;
  civic?: string;
  district?: DistrictType;
  /** Adjacent required building inside the required District. */
  districtBuilding?: string;
  terrain?: Terrain[];
  feature?: Feature;
  /** Any one of these features is a legal placement feature and is preserved. */
  features?: Feature[];
  hills?: boolean;
  mountain?: boolean;
  flat?: boolean;
  river?: boolean;
  coast?: boolean;
  lake?: boolean;
  adjacentCoast?: boolean;
  /** Adds local Amenity per adjacent Lake tile around this Wonder. */
  lakeAmenityPerAdjacentTile?: number;
  /** Must occupy a tile adjacent to the owner's current Capital City Center. */
  capitalAdjacent?: boolean;
  /** Envoys granted for each Wonder completed in the city containing this Wonder. */
  envoysPerWonderBuiltInCity?: number;
  /** Missionaries/Apostles in this civilization gain this many spread charges. */
  religiousSpreadCharges?: number;
  /** Some Wonders require the owner civilization to have founded a Religion. */
  requiresReligion?: boolean;
  yields?: Partial<Yields>;
  housing?: number;
  /** Adds Housing to every city owned by the Wonder's civilization. */
  housingEmpireWide?: number;
  /** Population granted to each owned city that exists when completed. */
  populationAllCurrentCities?: number;
  amenities?: number;
  amenitiesEmpireWide?: boolean;
  effectRadius?: number;
  radiusYields?: Partial<Yields>;
  /** Added to owned tiles of this terrain in the Wonder's city. */
  cityTerrainYields?: Partial<Yields>;
  cityTerrain?: Terrain;
  cityCenterAdjacent?: boolean;
  localProductionPct?: number;
  treasuryPct?: number;
  localCulturePct?: number;
  localFaithPct?: number;
  civicBoostEra?: Era;
  localSciencePct?: number;
  freeTechCount?: number;
  /** Number of random, unresearched civics granted on completion. */
  freeCivicCount?: number;
  /** Automatically grants this Apostle promotion to Apostles created by the owner. */
  apostlePromotion?: string;
  /** Science generated in this city for every active Trade Route arriving here. */
  sciencePerTradeRouteToCity?: number;
  /** Faith generated here for every active domestic Trade Route arriving here. */
  domesticRouteFaithToCity?: number;
  /** Yields added to foreign routes whose destination contains this Wonder. */
  foreignTradeRouteYields?: Partial<Yields>;
  /** Governor titles granted immediately when the Wonder is completed. */
  governorTitles?: number;
  /** Yield bonus in cities with an established owner Governor off its original Capital continent. */
  governorBonusOffOriginalCapitalContinentPct?: number;
  /** Gold per Luxury resource at destination cities for international routes from this city. */
  foreignTradeRouteLuxuryGold?: number;
  /** Grants each off-original-Capital-continent city its cheapest currently available City Center building. */
  freeCheapestCityCenterBuildingOffOriginalCapitalContinent?: boolean;
  /** Faith purchase discount for Guru units when this Wonder is owned. */
  guruFaithPurchaseDiscountPct?: number;
  /** Religious units gain +5 Theological Combat Strength and +1 Movement near friendly Gurus. */
  guruReligiousUnitAura?: boolean;
  /** Panama Canal enables naval traversal and constructs adjacent Canal districts. */
  panamaCanal?: boolean;
  diplomaticVictoryPoints?: number;
  /** Additional Diplomatic Favor per turn for each City-State this civ suzerains. */
  diplomaticFavorPerSuzerainedCityState?: number;
  /** Per-turn strategic-resource income produced by owning this Wonder. */
  strategicResourcePerTurn?: Record<string, number>;
  mods?: Mods;
  tourism?: number;
  defense?: number;
  greatPeople?: Partial<Record<GreatPersonClass, number>>;
  greatWorkSlots?: Partial<Record<GreatWorkSlotType, number>>;
  freeBuilding?: string;
  freeUnits?: { unit: string; count: number }[];
  desc: string;
  quote?: string;
}

export interface ImprovementDef {
  id: string;
  /** Minimum ruleset profile that includes this non-civilization content. */
  requiresRuleset?: RulesetId;
  name: string;
  tech?: string;
  /** Improvement technology override for rulesets whose unlock tree differs. */
  techByRuleset?: Partial<Record<RulesetId, string>>;
  civic?: string;
  /** Improvement civic override for rulesets whose unlock tree differs. */
  civicByRuleset?: Partial<Record<RulesetId, string>>;
  yields?: Partial<Yields>;
  housing?: number;
  amenities?: number;
  /** Sweden's Open-Air Museum grants Loyalty to its city each turn. */
  loyaltyPerTurn?: number;
  terrain?: Terrain[];
  feature?: Feature;
  hills?: boolean;
  flat?: boolean;
  /** Movement points required to enter this improved tile. */
  movementCost?: number;
  appeal?: number;
  /** Local renewable Power supplied to the improvement's city each turn. */
  powerOutput?: number;
  resource?: string;
  resourceKind?: ResourceKind;
  removesFeature?: boolean;
  uniqueTo?: string;
  desc?: string;
  pillageYield?: Partial<Yields>;
  pillageHeal?: number;
  pillageable?: boolean;
  /** Some improvements can be damaged only by natural disasters, not by military pillage. */
  pillageableByUnits?: boolean;
  /** False when Builders cannot replace/remove this improvement. */
  removable?: boolean;
}

export interface ResourceDef {
  id: string;
  name: string;
  kind: ResourceKind;
  /** Minimum cumulative expansion profile that includes this resource. */
  requiresRuleset?: RulesetId;
  /** Optional individual content pack that includes this resource. */
  requiresContentPack?: ContentPackId;
  /** Luxury types granted directly to a civilization; never generated on map tiles. */
  offMap?: boolean;
  terrain: Terrain[];
  /** Exact alternative spawn patterns for resources with multiple placement forms. */
  placements?: ResourcePlacement[];
  feature?: Feature[];
  hills?: boolean;
  yields?: Partial<Yields>;
  /** One-time Builder harvest reward before game-progress scaling. */
  harvestYields?: Partial<Yields>;
  improvement?: string;
  alternateImprovements?: string[];
  tech?: string;
  revealTech?: string;
  /** Strategic-resource reveal technology can differ between rulesets; null means visible from game start. */
  revealTechByRuleset?: Partial<Record<RulesetId, string | null>>;
  extractionRate?: number;
  harvestTech?: string;
  amenities?: number;
  /** Number of cities receiving this Luxury's Amenity; defaults to four. */
  amenityCityCount?: number;
  /** Montezuma's extra-city Amenity effect for this off-map Great Merchant Luxury. */
  montezumaAmenityCityBonus?: number;
  /** This Great Merchant Luxury counts as an improved type for Montezuma's attack bonus. */
  montezumaAttackBonus?: boolean;
  icon: string;
  /** Land spawn weight. This is a relative map-generation weight, not a tile count. */
  frequency?: number;
  /** Optional Gathering Storm / expansion-specific land spawn weights. */
  frequencyByRuleset?: Partial<Record<RulesetId, number>>;
  /** Relative spawn weight on coastal/lake water tiles. */
  seaFrequency?: number;
  desc?: string;
}

export interface ResourcePlacement {
  terrain: Terrain[];
  feature?: Feature[];
  featureless?: boolean;
  hills?: boolean;
}

export interface NaturalWonderDef {
  id: string;
  name: string;
  requiresRuleset?: RulesetId;
  requiresContentPack?: ContentPackId;
  terrain: Terrain[];
  yields: Partial<Yields>;
  /** Number of contiguous map tiles occupied by this wonder. */
  tileCount?: number;
  /** Exact axial offsets from an origin tile when a specific footprint shape is required. */
  tileLayout?: Array<{ q: number; r: number }>;
  feature?: Feature;
  impassable?: boolean;
  desc: string;
  icon: string;
}

export interface PromotionDef {
  id: string;
  name: string;
  class: UnitClass[];
  promotionClass?: string;
  cavalryRole?: UnitDef['cavalryRole'];
  requiresAnyPromotion?: string[];
  desc: string;
  strength?: number;
  strengthOnDefense?: number;
  strengthVsClass?: Partial<Record<UnitClass, number>>;
  strengthVsNonCavalryUnits?: number;
  strengthVsDomain?: Partial<Record<Domain, number>>;
  defenseVsDomain?: Partial<Record<Domain, number>>;
  strengthVsCavalryRole?: Partial<Record<NonNullable<UnitDef['cavalryRole']>, number>>;
  defenseVsClass?: Partial<Record<UnitClass, number>>;
  /** Defensive bonus against named anti-air unit definitions. */
  defenseVsUnitTypes?: Record<string, number>;
  /** Additional airbase slots granted by a Carrier promotion. */
  aircraftSlots?: number;
  defenseVsCavalryRole?: Partial<Record<NonNullable<UnitDef['cavalryRole']>, number>>;
  attackStrengthVsClass?: Partial<Record<UnitClass, number>>;
  attackStrengthVsFortified?: number;
  strengthVsDamagedUnit?: number;
  bombardStrengthVsDomain?: Partial<Record<Domain, number>>;
  strengthWhenFightingInDistrict?: number;
  defenseInRoughTerrain?: number;
  rangedStrengthVsDomain?: Partial<Record<Domain, number>>;
  defenseVsRanged?: number;
  strengthInDefensivePosition?: number;
  supportBonusMultiplier?: number;
  flankingBonusMultiplier?: number;
  defenseVsCityAttacks?: number;
  exertsZoneOfControl?: boolean;
  extraAttackIfMovementAllows?: boolean;
  moveAfterAttack?: boolean;
  rangedStrength?: number;
  bombardStrength?: number;
  range?: number;
  defense?: number;
  movement?: number;
  sight?: number;
  heal?: number;
  vsCity?: number;
  /** Gold awarded for defeating a naval unit with this promotion. */
  goldFromNavalVictory?: boolean;
  extraAttack?: boolean;
  movementDiscountFeatures?: Feature[];
  movementDiscountHills?: boolean;
  camouflage?: boolean;
  /** District venue restriction for Rock Band promotions. */
  rockBandVenueDistricts?: DistrictType[];
  /** Rock Band promotions may target a listed tile improvement. */
  rockBandVenueImprovements?: string[];
  /** Rock Band promotions may target a built World Wonder tile. */
  rockBandWonderVenue?: boolean;
  /** Rock Band promotions may target a National Park tile. */
  rockBandNationalParkVenue?: boolean;
  /** Rock Band promotions may target a Natural Wonder tile. */
  rockBandNaturalWonderVenue?: boolean;
  /** Raises the performance table level at a matching Rock Band venue. */
  rockBandPerformanceLevelBonus?: number;
  /** Adds a fixed base Tourism value at matching Rock Band venues. */
  rockBandVenueTourismBonus?: number;
  /** Fraction of concert Tourism paid to the owner as Gold. */
  rockBandGoldFromTourismPct?: number;
  /** One-time Loyalty loss applied to the city hosting the concert. */
  rockBandVenueLoyaltyLoss?: number;
  /** Half of the concert Tourism is also applied to other nearby civilizations. */
  rockBandNearbyTourismRadius?: number;
  /** Applies the Rock Band owner's Religion as the host city's majority Religion. */
  rockBandConvertsReligion?: boolean;
}

export interface PolicyDef {
  id: string;
  /** Minimum ruleset profile that includes this non-civilization card. */
  requiresRuleset?: RulesetId;
  name: string;
  era: Era;
  slot: PolicySlot;
  civic: string;
  /** Dark Age-only policy cards are available only while the civilization is in a Dark Age. */
  darkAgeOnly?: boolean;
  minWorldEra?: Era;
  maxWorldEra?: Era;
  /** Civic that makes this card obsolete and no longer usable. */
  obsoleteCivic?: string;
  /** Policy whose civic unlock makes this card obsolete. */
  obsoleteByPolicy?: string;
  desc: string;
  requiresGovernment?: string;
  /** Government whose legacy policy this card represents; earned from its tier's Plaza building. */
  legacyGovernment?: string;
  mods?: Mods;
}

export interface GovernmentDef {
  id: string;
  /** Minimum ruleset profile that includes this government. */
  requiresRuleset?: RulesetId;
  name: string;
  era: Era;
  civic: string;
  slots: PolicySlot[];
  inherent: string;
  /** Standard Rules/Base Game inherent text where later rulesets changed it. */
  baseGameInherent?: string;
  influencePointsPerTurn?: number;
  influencePointsThreshold?: number;
  influenceTokensPerThreshold?: number;
  diplomaticFavorPerTurn?: number;
  mods?: Mods;
  legacy?: string;
}

export interface BeliefDef {
  id: string;
  name: string;
  kind: 'pantheon' | 'founder' | 'follower' | 'worship' | 'enhancer';
  desc: string;
  /** Rulesets where this belief exists; omitted means every profile. */
  availableRulesets?: RulesetId[];
  mods?: Mods;
  faithCost?: number;
  worshipBuilding?: string;
}

export interface GreatPersonDef {
  id: string;
  requiresRuleset?: RulesetId;
  requiresContentPack?: ContentPackId;
  name: string;
  class: GreatPersonClass;
  era: Era;
  cost: number;
  effect: string;
  desc: string;
  mods?: Mods;
  yields?: Partial<Yields>;
  instantYields?: Partial<Yields>;
  greatWork?: boolean;
  /** Number of type-specific Great Works created by activating this Person. */
  greatWorkCount?: number;
  /** Exact individual work titles, emitted one at a time in this order. */
  greatWorkTitles?: string[];
  /** Art subtype for each corresponding work title. */
  greatWorkSubtypes?: GreatWorkSubtype[];
  /** Great Work type created by this Person when its unit is retired. */
  greatWorkType?: GreatWorkType;
  /** Additional per-work yield beyond the standard yield for its work type. */
  greatWorkYieldBonus?: { culture?: number; tourism?: number };
  /** Passive General/Admiral aura; applies to units of the matching domain/eras in range. */
  militaryAura?: { range: number; unitEras: Era[]; domain?: Domain; combatStrength?: number; movement?: number };
  /** Comandante retirement refreshes nearby allied Movement and attacks. */
  retireNearbyUnitActions?: boolean;
  /** Comandante retirement permanently strengthens matching nearby friendly unit classes. */
  retireNearbyUnitClassCombatStrength?: { classes: UnitClass[]; amount: number };
  /** Base Game Comandante retirement grants one random available Civic. */
  retireRandomCivicInBase?: boolean;
  /** Rise & Fall/Gathering Storm Comandante retirement grants a Governor Title. */
  retireGovernorTitleInExpansions?: boolean;
  /** One-time Great General retirement that turns one land unit into this formation size. */
  retireToFormationSize?: 2 | 3;
  /** One-time Great Admiral retirement forms a Fleet from a naval military unit. */
  retireToFleet?: boolean;
  /** One-time Great Admiral retirement forms an Armada from a naval military unit. */
  retireToArmada?: boolean;
  /** One-time Great Admiral retirement takes over Envoy influence at a selected City-State. */
  retireCityStateEnvoyTakeover?: boolean;
  /** This Great Person can enter territory with closed borders. */
  ignoresClosedBorders?: boolean;
  /** One-time Great Admiral retirement grants a promotion to a military naval unit. */
  retireNavalUnitPromotion?: boolean;
  /** One-time retirement converts every adjacent Barbarian unit to the owner's control. */
  retireConvertBarbarians?: boolean;
  /** One-time retirement grants a selected land combat unit one promotion level. */
  retireUnitPromotion?: boolean;
  /** Extra combat XP, in percent, permanently granted by the promotion retirement. */
  retireUnitPromotionXpBonusPct?: number;
  /** Bonus Gold as a percentage of the promoted unit's Gold purchase cost. */
  retireUnitPromotionGoldPct?: number;
  /** Retirement permanently adds Combat Strength to one selected nearby military unit. */
  retireOneUnitCombatStrength?: number;
  /** One-time retirement grants a Trader in the nearest friendly city. */
  retireTraderInNearestCity?: boolean;
  /** Permanent bonus versus city and district defenses for units in two tiles. */
  retireNearbyDistrictDefenseBonus?: number;
  /** One-time retirement removes this much HP from enemy units within two tiles. */
  retireNearbyEnemyUnitDamage?: number;
  /** Creates the strongest unit currently buildable by this civilization. */
  retireStrongestAvailableUnit?: boolean;
  /** Great Person action is unavailable while another military unit occupies its tile. */
  retireRequiresNoMilitaryUnitOnTile?: boolean;
  /** One-time retirement creates one Relic, requiring an available Relic slot. */
  retireRelic?: boolean;
  /** One-time Great Admiral retirement grants a free copy of the Luxury on its tile. */
  retireLuxuryResourceFromTile?: boolean;
  /** One-time Great Admiral retirement that creates a unit beside the Admiral. */
  retireFreeUnit?: string;
  /** Free promotion levels granted to a unit created by a Great Person retirement. */
  retireFreeUnitPromotionLevels?: number;
  /** Extra movement permanently granted to a unit created by a Great Person retirement. */
  retireFreeUnitMovementBonus?: number;
  /** In Rise & Fall, retirement adds this Loyalty per turn to the city the unit occupies. */
  retireCityLoyaltyPerTurn?: number;
  /** Envoys gained by a Great Person's one-time retirement ability. */
  retireEnvoys?: number;
  /** Aircraft slots permanently added to the Aerodrome where this Great General retires. */
  retireAircraftSlots?: number;
  /** Gold amount specified at Standard speed by a Great Person's retirement. */
  retireGoldStandardSpeed?: number;
  /** Empire modifiers applied only when a Great Person's retirement ability is used. */
  retireMods?: Mods;
  freeTech?: boolean;
  freeCivic?: boolean;
  freeUnit?: string;
  freeUnitPromotionCount?: number;
  /** Gold amount specified at Standard speed; scaled with game speed on activation. */
  standardSpeedGold?: number;
  /** One-time Great Admiral retirement grants random Eurekas from these eras. */
  retireRandomTechBoostEras?: Era[];
  retireRandomTechBoostCount?: number;
  freeBuilding?: string;
  goldenAgePoints?: number;
  /** Grant one random Eureka from this technology era when recruited. */
  randomTechBoostEra?: Era;
  /** Grant this many distinct random Eurekas from the listed eras on activation. */
  randomTechBoostEras?: Era[];
  randomTechBoostCount?: number;
  /** Great Persons with a map action are spawned as this unit type when recruited. */
  activationUnitType?: string;
  activationCharges?: number;
  activationTerrainAdjacency?: { terrain: Terrain; countAtLeast?: number };
  activationEffects?: {
    districtCapacity?: number;
    techBoost?: string;
    districtFaithAdjacencyScience?: boolean;
    districtHousing?: number;
    districtAmenities?: number;
    amenityYieldBonusPct?: number;
    instantYields?: Partial<Yields>;
    sciencePerAdjacentMountainStandardSpeed?: number;
    /** Add this unit at the city where the Great Person activates. */
    freeUnit?: string;
    /** Gold added to both ends of every foreign Trade Route arriving here. */
    foreignTradeRouteGoldBonus?: number;
    /** Add permanent Luxury copies to the owner's inventory. */
    luxuryResource?: { resourceId: string; copies: number };
  };
  workshopCultureBonus?: number;
  activationDistrict?: string;
  freeDistrictBuildings?: string[];
  buildingYieldBonus?: { buildingId: string; yields: Partial<Yields> };
}

export interface CivDef {
  id: string;
  name: string;
  adjective: string;
  leader: string;
  leaderTitle: string;
  color: string;
  color2: string;
  abilityName: string;
  abilityDesc: string;
  leaderAbilityName?: string;
  leaderAbilityDesc?: string;
  alternateLeaders?: LeaderProfileDef[];
  mods?: Mods;
  uniqueUnit?: string;
  /** Leader-specific unique unit in profiles that have multiple unique units. */
  leaderUniqueUnit?: string;
  additionalUniqueUnits?: string[];
  uniqueBuilding?: string;
  /** Building granted or unlocked by a leader ability rather than shared civ identity. */
  leaderUniqueBuilding?: string;
  additionalUniqueBuildings?: string[];
  uniqueDistrict?: string;
  additionalUniqueDistricts?: string[];
  uniqueImprovement?: string;
  additionalUniqueImprovements?: string[];
  startBias?: Terrain[];
  startBiasHills?: boolean;
  /** Terrain-specific Hills preferences, used when the source lists only certain Hill types. */
  startBiasHillTerrains?: Terrain[];
  /** Source Tier 2 biases for Mountains, keyed by the terrain beneath them. */
  startBiasMountainTier2Terrains?: Terrain[];
  /** Source Tier 5 biases for Mountains, keyed by the terrain beneath them. */
  startBiasMountainTier5Terrains?: Terrain[];
  /** Lower-priority terrain preferences from source Tier 3 start biases. */
  startBiasTier3Terrains?: Terrain[];
  /** Lower-priority Hills preferences from source Tier 3 start biases. */
  startBiasTier3HillTerrains?: Terrain[];
  /** Whether the civilization has a source Tier 3 River start bias. */
  startBiasTier3Rivers?: boolean;
  startBiasRivers?: boolean;
  startBiasMountains?: boolean;
  /** Specific resources with a lower-priority start preference. */
  startBiasResources?: string[];
  /** Specific features with a lower-priority start preference. */
  startBiasFeatures?: Feature[];
  agenda: string;
  cityNames: string[];
}

export interface LeaderProfileDef {
  id: string;
  leader: string;
  leaderTitle: string;
  abilityName: string;
  abilityDesc: string;
  agenda: string;
}

export interface CityStateDef {
  id: string;
  requiresRuleset?: RulesetId;
  requiresContentPack?: ContentPackId;
  requiresCiv?: string;
  replacesCityState?: string;
  replacesCityStateWithPack?: ContentPackId;
  name: string;
  type: 'scientific' | 'cultural' | 'trade' | 'military' | 'religious' | 'industrial';
  color: string;
  bonus1: string;
  bonus3: string;
  bonus6: string;
  suzerainBonus?: string;
  uniqueImprovement?: string;
}

export interface DifficultyDef {
  id: string;
  name: string;
  aiSciencePct: number;
  aiCulturePct: number;
  aiFaithPct: number;
  aiProductionPct: number;
  aiGoldPct: number;
  aiCombat: number;
  playerCombat: number;
  aiCombatXpPct: number;
  playerCombatXpPct: number;
  aiStartingSettlers: number;
  aiStartingWarriors: number;
  aiBuildersAfterFirstDistrict: number;
  aiBuildersOnCityFound: number;
  aiFreeTechBoostsPerEra: number;
  aiFreeCivicBoostsPerEra: number;
  barbarianCampGold: number;
  desc: string;
}

export interface ProjectDef {
  id: string;
  /** Minimum ruleset profile that includes this non-civilization content. */
  requiresRuleset?: RulesetId;
  name: string;
  cost: number;
  tech?: string;
  civic?: string;
  district?: DistrictType;
  requiredBuilding?: string;
  resource?: string;
  resourceCost?: number;
  desc: string;
  effect: 'science' | 'gold' | 'culture' | 'faith' | 'scienceProject' | 'faithProject' | 'cultureProject' | 'goldProject' | 'productionConversion' | 'spaceSatellite' | 'spaceMoon' | 'spaceMars' | 'spaceExoplanet' | 'spaceLagrange' | 'spaceTerrestrial' | 'repairOuterDefenses' | 'carnival' | 'courtFestival' | 'breadAndCircuses' | 'carbonRecapture' | 'moveCapital' | 'worldGamesTraining' | 'internationalSpaceStationTraining' | 'climateAccordsDecommission';
  amount?: number;
  repeatable?: boolean;
  space?: boolean;
  uniqueTo?: string;
  uniqueToLeaderVariantId?: string;
  costProgression?: 'game';
  costProgressionParam?: number;
  greatPersonPointRate?: number;
  activeAmenities?: number;
  activeProductionYield?: 'science' | 'food' | 'faith' | 'culture' | 'gold';
  activeProductionYieldPct?: number;
  completionGreatPersonClass?: GreatPersonClass;
  completionGreatPersonClasses?: GreatPersonClass[];
}

// ---------------------------------------------------------------------------
// Runtime state
// ---------------------------------------------------------------------------

export interface DistrictState {
  type: DistrictType;
  complete: boolean;
  /** Civilization that completed this district; remains unchanged on city capture. */
  constructedByCivId?: number;
  pillaged?: boolean;
  /** Separate wall health and bombard action for a defensible Encampment. */
  outerDefenseHp?: number;
  /** Defensible-district health; Encampments and Oppidums use a 100 HP pool. */
  hp?: number;
  wallLastDamagedTurn?: number;
  bombardUsed?: boolean;
  bombardCount?: number;
  /** Unscaled base Production cost when this district was completed. */
  baseProductionCost?: number;
  buildings: string[];
  pillagedBuildings?: string[];
  unique?: string;
  /** River network used for a Dam's one-per-river limit. */
  riverId?: number;
  /** Two outgoing HEX_DIRS indices that form this Canal's straight or bent channel. */
  canalAxis?: number;
  canalExitDir?: number;
  /** Hildegard of Bingen: this Holy Site also yields Science equal to its Faith adjacency. */
  faithAdjacencyScience?: boolean;
  /** Permanent district Housing/Amenity bonuses from Great People. */
  greatPersonHousingBonus?: number;
  greatPersonAmenitiesBonus?: number;
  /** Permanent aircraft capacity granted by Great General Marina Raskova. */
  greatPersonAircraftSlotsBonus?: number;
}

export interface Tile {
  q: number;
  r: number;
  row: number;
  col: number;
  terrain: Terrain;
  /** Base terrain used underneath a Mountain, retained for terrain-specific start biases. */
  mountainBaseTerrain?: Terrain;
  hills: boolean;
  feature?: Feature;
  /** True only for Woods that have never been removed or replanted. */
  woodsOldGrowth?: boolean;
  resource?: string;
  improvement?: string;
  /** Owner of improvements that can exist outside owned territory (e.g. Airstrip). */
  improvementOwner?: number;
  nationalParkId?: number;
  improvementPillaged?: boolean;
  river: boolean;
  /** Bit i marks a river along the edge toward HEX_DIRS[i]. */
  riverEdges?: number;
  /** River-network ID for each marked edge; enables Dam placement/uniqueness rules. */
  riverEdgeIds?: (number | undefined)[];
  freshWater: boolean;
  continent: number;
  elevation: number;
  /** Gathering Storm coastal lowland height band (1m, 2m, or 3m). */
  coastalLowland?: 1 | 2 | 3;
  /** Permanent Food/Production fertility and Great Bath Faith from River Floods. */
  disasterYields?: Partial<Yields>;
  /** Remaining Gathering Storm drought turns; affected improvements cannot be rebuilt during this time. */
  droughtTurns?: number;
  coastalFlooded?: boolean;
  coastalSubmerged?: boolean;
  naturalWonder?: string;
  owner?: number;
  cityId?: number;
  district?: DistrictState;
  wonder?: string;
  /** Two outgoing HEX_DIRS indices for the navigable Panama Canal Wonder tile. */
  canalAxis?: number;
  canalExitDir?: number;
  road?: boolean;
  roadTier?: RoadTier;
  /** Intrinsic tier when roadTier includes Persia's territorial bonus. */
  roadTierBase?: Exclude<RoadTier, 'railroad'>;
  /** Civilization that most recently constructed or upgraded this route. */
  roadOwner?: number;
  /** A pillaged route remains drawn but does not grant road movement until repaired. */
  roadPillaged?: boolean;
  goodyHut?: boolean;
  barbCamp?: boolean;
  barbarianOutpostInitialized?: boolean;
  barbarianRaidTargetCityId?: number;
  /** Hidden artifact site: land Antiquity Site (Natural History) or aquatic Shipwreck (Cultural Heritage). */
  antiquitySite?: { era: Era; originCivId: number; kind?: 'shipwreck' };
}

export interface ProductionItem {
  kind: 'unit' | 'building' | 'district' | 'wonder' | 'project';
  id: string;
  q?: number;
  r?: number;
  progress: number;
  /** Directly produced Corps/Fleet (2) or Army/Armada (3). */
  formationSize?: 2 | 3;
  /** Required strategic resource cost was paid when this order began production. */
  resourcePaid?: boolean;
  /** District cost is fixed when its tile is placed/queued. */
  lockedCost?: number;
  /** Pre-speed district cost, retained for later repair pricing. */
  lockedBaseCost?: number;
}

export interface City {
  id: number;
  name: string;
  owner: number;
  q: number;
  r: number;
  pop: number;
  /** Bonus-resource yield retained after the resource is removed beneath the City Center. */
  centerBonusResourceYields?: Partial<Yields>;
  /** Spain: founded outside its original Capital continent; permanent +25% District Production. */
  spainForeignContinent?: boolean;
  /** Extra specialty-district capacity granted by a Great Person activation. */
  districtCapacityBonus?: number;
  /** Zhang Qian / Marco Polo: Gold granted to both ends of incoming foreign Trade Routes. */
  foreignTradeRouteGoldBonus?: number;
  food: number;
  production: ProductionItem[];
  /** Invested Production remains available when the city switches away from an item. */
  productionBank?: ProductionItem[];
  /** Unspent city Production, including Builder harvest overflow. */
  productionOverflow?: number;
  /** Gathering Storm: harvest Production bonus from the order active at last turn end. */
  harvestProductionOrderMultiplier?: number;
  /** Completed Terrestrial Laser Stations increase this city's Power demand. */
  terrestrialStations?: number;
  /** Last processed total Power demand and supply for the city. */
  powerDemand?: number;
  powerSupplied?: number;
  powerSources?: { renewable: number; cardiff: number; fuelPlant: number; government: number };
  /** Fuel burned by this city's Power Plants during the last processed turn. */
  powerFuelUsed?: { coal: number; oil: number; uranium: number };
  buildings: string[];
  /** Era in which each unique building was built or last repaired. */
  buildingBuiltEra?: Partial<Record<string, Era>>;
  hp: number;
  wallHp: number;
  walls: number;
  /** Maximum HP in the current wall layer; differs for Tsikhe (+200). */
  wallMaxHp?: number;
  /** Current HP of the 400-HP Steel Urban Defenses layer; undefined until unlocked. */
  urbanDefenseHp?: number;
  /** Relics housed in this city; ownership transfers with the city. */
  relicsStored?: number;
  /** Physical slots occupied by scalar Relics, retained for effects such as Kristina's theming. */
  relicSlotSources?: string[];
  /** Relics using the Palace's general Great Work slots (five for Kongo). */
  relicsInPalaceSlot?: number;
  /** Turn on which the Royal Society Builder action was last used in this city. */
  royalSocietyUsedTurn?: number;
  wallLastDamagedTurn?: number;
  cityAttackUsed: boolean;
  cityAttackCount?: number;
  isCapital: boolean;
  originalOwner: number;
  pillagedBuildings?: string[];
  originalCapital: boolean;
  /** Loyalty in the Gathering Storm city identity system (0–100). */
  loyalty?: number;
  /** Last processed Loyalty change per turn. */
  loyaltyPerTurn?: number;
  /** Permanent city Loyalty per turn granted by a Great Person retirement. */
  greatPersonLoyaltyPerTurn?: number;
  /** Civilization that owned this city immediately before its latest capture. */
  occupiedBy?: number;
  /** Owner before the latest ownership transfer other than liberation; used to gate liberation eligibility. */
  lastCapturedFromOwner?: number;
  /** True while ownership is the neutral Free Cities faction (owner -2). */
  isFreeCity?: boolean;
  /** Cumulative Citizen pressure by major civilization since independence. */
  freeCityIdentity?: Record<string, number>;
  freeCityDefenderId?: number;
  foundedTurn: number;
  focus: 'balanced' | 'food' | 'production' | 'gold' | 'science' | 'culture' | 'faith';
  cultureStored: number;
  cultureThreshold: number;
  /** Cultural border plots acquired; excludes founding, purchases and wonder claims. */
  culturePlotsAcquired?: number;
  religion: number | null;
  pressure: Record<string, number>;
  lastYields: Yields;
  foodSurplus: number;
  turnsToGrow: number;
  claimedNaturalWonder?: boolean;
  /** Civilization IDs whose Traders have established a Trading Post here. */
  tradingPostOwners?: number[];
  /** Tile keys manually assigned to Citizens in this city. */
  workedTileLocks?: string[];
  /** Number of Citizens assigned as specialists in each specialist district. */
  workedSpecialists?: Partial<Record<DistrictType, number>>;
  /** Set during the owning civilization's economy phase from available Power. */
  powered?: boolean;
  /** Current per-city Amenity loss assigned from Gathering Storm War Weariness. */
  warWearinessAmenities?: number;
}

export interface Unit {
  id: number;
  type: string;
  owner: number;
  /** Free City that spawned this unit, for cleanup when it joins an empire. */
  freeCityHomeCityId?: number;
  q: number;
  r: number;
  hp: number;
  /** Members represented by a Gathering Storm Corps/Army/Fleet/Armada. */
  formationSize?: 2 | 3;
  /** Keshig or Jong unit ID escorting this civilian or Support unit. */
  escortedBy?: number;
  moves: number;
  maxMoves: number;
  fortified: number;
  fortifyTurns: number;
  fortifyOrder?: 'hold' | 'heal';
  /** Persistent Sleep order; the unit receives movement each turn but is skipped by auto-order prompts. */
  sleeping?: boolean;
  /** Alert order: fortified and automatically woken when a hostile unit enters sight. */
  alerting?: boolean;
  hasAttacked: boolean;
  /** Fighter is deployed over the map on a persistent Patrol mission. */
  airPatrolling?: boolean;
  /** Aircraft took part in an offensive or defensive air combat this turn. */
  airCombatThisTurn?: boolean;
  /** Aircraft initiated an air attack this turn (used by Tactical Maintenance). */
  airAttackedThisTurn?: boolean;
  /** Ground/naval Anti-Air unit has already intercepted an air attack this turn. */
  airInterceptedThisTurn?: boolean;
  attacksThisTurn?: number;
  hasMovedThisTurn?: boolean;
  movedThisTurn?: boolean;
  destination?: { q: number; r: number };
  /** AI Settlers retain their selected founding site between turns. */
  aiSettleTarget?: { q: number; r: number };
  /** Back off twenty turns after proving that no legal site is currently reachable. */
  aiSettleRetryTurn?: number;
  barbarianHomeCamp?: { q: number; r: number };
  barbarianScoutTargetCityId?: number;
  barbarianReturningToCamp?: boolean;
  barbarianRaidTargetCityId?: number;
  /** A rebel recruited by the Recruit Partisans Spy mission, independent of camp spawns. */
  barbarianRebel?: boolean;
  xp: number;
  level: number;
  promotions: string[];
  /** Unused free promotion choices granted by effects such as Terracotta Army. */
  freePromotions?: number;
  /** Permanent movement bonus granted by a Great Person retirement. */
  greatPersonMovementBonus?: number;
  /** Permanent +1 Movement from Light/Heavy Cavalry training in a Mongolian Ordu city. */
  orduMovementBonus?: number;
  /** Permanent Movement from Naval training at an English Royal Navy Dockyard; retained on upgrade. */
  royalDockyardMovementBonus?: number;
  /** Permanent flat Combat Strength earned from a Great Person retirement. */
  greatPersonCombatStrengthBonus?: number;
  /** Permanent flat Combat Strength granted to a unit by a leader ability. */
  leaderCombatStrengthBonus?: number;
  /** Great Person retirement bonus when attacking city or district defenses. */
  greatPersonDistrictDefenseBonus?: number;
  /** A Great Person-created unit pays no strategic-resource upkeep. */
  greatPersonNoResourceMaintenance?: boolean;
  /** A rules effect grants this unit without strategic-resource upkeep. */
  noResourceMaintenance?: boolean;
  combatXpBonusPct?: number;
  /** Permanent Altitude Training from moving adjacent to Mount Everest. */
  altitudeTraining?: boolean;
  /** Permanent Hill movement/combat training from moving adjacent to Matterhorn. */
  matterhornTraining?: boolean;
  /** Apostle Pilgrim's one-time Natural Wonder charge trigger. */
  pilgrimSpreadAwarded?: boolean;
  /** One-time per-unit promotion rewards already claimed. */
  promotionRewards?: string[];
  /** Moksha Patron Saint bonus reserved for this Warrior Monk's first promotion. */
  patronSaintPromotionPending?: boolean;
  /** Khmer Missionary produced in a Prasat city creates a Relic if killed in theological combat. */
  relicOnTheologicalDeath?: boolean;
  /** Cumulative album sales used to scale Rock Band concert Tourism. */
  rockBandAlbumSales?: number;
  /** Current random three-promotion offer for the Rock Band's next promotion. */
  rockBandPromotionOffers?: string[];
  /** Tile keys where this Rock Band has already performed. */
  rockBandConcertTiles?: string[];
  charges?: number;
  religion?: number;
  tradeRouteId?: number;
  /** Trade Routes broken by war cannot be reassigned until the next unit refresh. */
  tradeRouteLockedUntilNextTurn?: boolean;
  automation?: 'explore' | 'none';
  name?: string;
  greatPersonId?: string;
  /** Great Person ability allows movement through foreign closed borders. */
  ignoresClosedBorders?: boolean;
  greatPersonEffectApplied?: boolean;
  /** Archaeologist city whose Museum receives this unit's excavated Artifacts. */
  archaeologistMuseumCityId?: number;
  /** Temporary City-State army control purchased by the current Suzerain. */
  leviedFrom?: number;
  levyTurnsRemaining?: number;
  /** Supply Convoy's once-per-turn movement bonus has been applied. */
  supplyConvoyMovementBonusGranted?: boolean;
}

export interface Diplomacy {
  met: boolean;
  war: boolean;
  /** Signed pairwise GS grievance balance from this civilization's perspective. */
  grievanceBalance?: number;
  warTurns: number;
  warDeclaredBy?: number;
  warBySuzerainty?: boolean;
  /** Pending AI peace offer shown to the human; war remains active until accepted. */
  peaceOfferPending?: boolean;
  /** Assets requested/offered by the AI's pending peace deal, viewed symmetrically. */
  peaceOfferTerms?: PeaceDealTerms;
  /** Pending AI trade table proposal waiting for the human's response. */
  tradeOfferPending?: TradeTableOffer;
  tradeOfferDeclinedUntilTurn?: number;
  /** Prevents repeating a peace offer immediately after the human rejects it. */
  peaceOfferDeclinedUntilTurn?: number;
  /** Extra AI-only cooldown after a long, no-concession peace to prevent a stale war loop. */
  aiWarCooldownUntilTurn?: number;
  /** Civ VI: this pair were allies when their current war began; cities captured from that ally cannot be razed. */
  warStartedWithAlliance?: boolean;
  friendship: boolean;
  friendshipTurns?: number;
  /** Gathering Storm Alliance agreement; stored symmetrically on both civs. */
  alliances?: Partial<Record<AllianceType, AllianceAgreement>>;
  /** Legacy single-Alliance fields retained for loading pre-v65 saves. */
  allianceType?: AllianceType;
  allianceTurns?: number;
  alliancePoints?: number;
  allianceLevel?: 1 | 2 | 3;
  allianceResearchTurns?: number;
  attitude: number;
  gifted: number;
  denounced: boolean;
  denouncedTurns?: number;
  denouncedBy?: boolean;
  denouncedByTurns?: number;
  peaceTurns: number;
  greeted?: boolean;
  openBorders?: boolean;
  /** Spy Listening Post visibility granted by this civilization, in levels/turns. */
  spyVisibilityLevel?: number;
  spyVisibilityTurns?: number;
  openBordersTurns?: number;
  tradeAgreement?: boolean;
  tradeTurns?: number;
  /** Player-specific City-State quest; only created after the player places an Envoy. */
  cityStateQuest?: CityStateQuest;
}

/** One-time items negotiated as part of a peace deal. City IDs are validated at execution time. */
export interface PeaceDealTerms {
  fromCivId: number;
  toCivId: number;
  goldFromOfferer?: number;
  goldFromRecipient?: number;
  cityFromOffererId?: number;
  cityFromRecipientId?: number;
}

export interface AllianceAgreement {
  turns: number;
  points: number;
  level: 1 | 2 | 3;
  researchTurns: number;
}

export type AllianceType = 'research' | 'cultural' | 'military' | 'religious' | 'economic';

export type NobelCompetitionType = 'nobelPeacePrize' | 'nobelPrizeInPhysics' | 'nobelPrizeInLiterature';
export type ScoredCompetitionType = NobelCompetitionType | 'worldGames' | 'internationalSpaceStation' | 'worldsFair' | 'climateAccords';

export interface ActiveNobelCompetition {
  type: ScoredCompetitionType;
  startedTurn: number;
  endsTurn: number;
  /** Competition points earned while active, keyed by civilization id. */
  scores: Record<number, number>;
  /** Civilizations that voted in favor and are eligible to compete. */
  participants?: number[];
}

export interface WorldCongressNobelProposal {
  type: ScoredCompetitionType;
  votes: Record<number, { approve: boolean; favor: number }>;
}

export type CityStateQuestType = 'clearBarbarianCamp' | 'sendTradeRoute' | 'triggerTechBoost' | 'triggerCivicBoost' | 'trainUnit' | 'constructDistrict' | 'recruitGreatPerson' | 'convertCityStateReligion';

export interface CityStateQuest {
  type: CityStateQuestType;
  target?: string;
  assignedWorldEra: Era;
  completed?: boolean;
  failed?: boolean;
}

export interface TradeRoute {
  id: number;
  owner: number;
  traderUnitId?: number;
  fromCity: number;
  toCity: number;
  path?: { q: number; r: number }[];
  pathIndex?: number;
  pathDirection?: 1 | -1;
  elapsedTurns?: number;
  turnsLeft: number;
  yields: Yields;
}

export interface LuxuryResourceDeal {
  id: number;
  resourceId: string;
  sellerId: number;
  buyerId: number;
  goldPerTurn: number;
  turnsRemaining: number;
}

export interface GoldPerTurnDeal {
  id: number;
  sellerId: number;
  buyerId: number;
  amount: number;
  turnsRemaining: number;
}

export interface StrategicResourceAccessDeal {
  id: number;
  sellerId: number;
  buyerId: number;
  resourceId: string;
  amount: number;
  turnsRemaining: number;
}

export interface TradeResourceOffer {
  resourceId: string;
  amount: number;
}

export interface TradeTableOffer {
  goldFromHuman?: number;
  goldFromAI?: number;
  goldPerTurnFromHuman?: number;
  goldPerTurnFromAI?: number;
  resourceFromHuman?: TradeResourceOffer;
  resourceFromAI?: TradeResourceOffer;
  /** Multiple resource items can be bundled in one table deal; singular fields remain for older pending AI offers. */
  resourcesFromHuman?: TradeResourceOffer[];
  resourcesFromAI?: TradeResourceOffer[];
  /** GPT paid by the buyer to the seller of the resource offered by the human. */
  resourcePriceFromHuman?: number;
  /** GPT paid by the buyer to the seller of the resource offered by the AI. */
  resourcePriceFromAI?: number;
  humanGrantsOpenBorders?: boolean;
  aiGrantsOpenBorders?: boolean;
}

export interface Religion {
  id: number;
  name: string;
  founder: number;
  holyCity: number;
  beliefs: string[];
  inquisitionLaunched?: boolean;
  /** City-States that have already triggered Religious Unity for this Religion. */
  religiousUnityCityStates?: number[];
  color: string;
}

export interface Notification {
  id: number;
  turn: number;
  civ: number;
  text: string;
  type: 'info' | 'good' | 'bad' | 'war' | 'science' | 'culture' | 'faith' | 'gold' | 'city' | 'era' | 'wonder' | 'diplo' | 'religion' | 'victory';
  q?: number;
  r?: number;
  meetCiv?: number;
  /** Trader whose Trade Route just completed, so the UI can prompt for its next route. */
  traderUnitId?: number;
}

export interface Civ {
  id: number;
  civ: string;
  /** Original spawn point used to center the minimap consistently for this player. */
  startPosition?: { q: number; r: number };
  leader: string;
  /** Optional selected alternate leader persona; omitted for the default leader. */
  leaderVariantId?: string;
  color: string;
  color2: string;
  isHuman: boolean;
  isCityState: boolean;
  cityStateType?: CityStateDef['type'];
  /** Whether this City-State has ever had a Suzerain, for its one-time Historic Moment. */
  cityStateHasHadSuzerain?: boolean;
  alive: boolean;
  gold: number;
  faith: number;
  techs: string[];
  futureTechCompletions: number;
  civics: string[];
  futureCivicCompletions: number;
  governorTitles: number;
  /** Recruited Governors, their titles, and current assignments. */
  governors?: Governor[];
  diplomaticFavor: number;
  diplomaticVictoryPoints: number;
  strategicStockpile: Record<string, number>;
  researching: string | null;
  researchGoal?: string | null;
  /** Strategic victory plan chosen by the AI and retained across turns/saves. */
  aiVictoryGoal?: SelectableVictoryType;
  /** Turn and unlocked-card signature used to avoid rescoring AI policies every single turn. */
  aiPolicyEvaluationTurn?: number;
  aiPolicyOptionsSignature?: string;
  researchProgress: number;
  scienceOverflow: number;
  techProgress: Record<string, number>;
  civic: string | null;
  civicGoal?: string | null;
  civicProgress: number;
  cultureOverflow: number;
  civicProgressMap: Record<string, number>;
  boosts: Record<string, boolean>;
  inspirations: Record<string, boolean>;
  era: Era;
  eraScore: number;
  age: Age;
  ageTurns: number;
  /** Gathering Storm Dedications selected for the current World Era. */
  ageDedications?: string[];
  /** Human civilizations must choose a Dedication before taking their new-era turn. */
  dedicationPending?: boolean;
  /** Cities owned at the start of the current World Era; used by its Age Score thresholds. */
  ageStartCityCount?: number;
  /** Number of completed Golden/Heroic Ages used by future Era Score thresholds. */
  goldenAgesEntered?: number;
  /** Number of completed Dark Ages used by future Era Score thresholds. */
  darkAgesEntered?: number;
  government: string | null;
  /** Number of times each Gathering Storm government has been adopted. */
  governmentAdoptions?: Record<string, number>;
  /** Turns spent in each government for the Base Game's accumulating legacy bonuses. */
  governmentTenureTurns?: Record<string, number>;
  /** Adopted governments in order, used to award the correct Plaza legacy card. */
  governmentHistory?: string[];
  /** Remaining civilization turns in government-change Anarchy. */
  anarchyTurnsRemaining?: number;
  /** Civics-tree unlocks grant one free Government/policy configuration change. */
  freePolicyChangeAvailable?: boolean;
  /** Turn on which the current policy configuration was unlocked for editing. */
  policyReconfigurationTurn?: number;
  /** Turn of the last Civic completion or paid policy reconfiguration. */
  policyChangeCostAnchorTurn?: number;
  policies: string[];
  pantheon: string | null;
  religion: number | null;
  /** Apostle promotion choices already selected from this civilization's random pool. */
  apostlePromotionsChosen?: string[];
  envoys: number;
  influencePoints: number;
  envoysSent: Record<number, number>;
  greatPeoplePoints: Record<GreatPersonClass, number>;
  greatPeopleRecruited: string[];
  /** Great Person abilities whose unit charge has been activated. */
  greatPeopleActivated: string[];
  /** Great People this civilization has individually passed on. */
  greatPeoplePassed: string[];
  /** Gran Colombia's era-granted Comandantes already used this save. */
  comandanteGeneralsGranted?: string[];
  /** Era-granted Comandantes waiting for available military-unit spawn tiles. */
  pendingComandanteGeneralIds?: string[];
  /** Free unit rewards waiting for a legal map spawn tile. */
  pendingFreeUnitGrants?: {
    unitType: string;
    cityId?: number;
    preferredQ?: number;
    preferredR?: number;
    trainedInCity?: boolean;
    noResourceMaintenance?: boolean;
    religion?: number;
    combatStrengthBonus?: number;
  }[];
  /** Nobel Peace Prize Great People waiting for a legal activation tile or offer. */
  pendingNobelGreatPeople?: { class: GreatPersonClass; count: number }[];
  /** Spies are strategic agents assigned to cities, not map units. */
  spies?: Spy[];
  /** Gain Sources bonuses, keyed by the foreign city where the operation succeeded. */
  spySourceBoosts?: Record<number, { levelBonus: number; turnsRemaining: number }>;
  tradeRoutes: TradeRoute[];
  tourism: number;
  tourismPressure: Record<number, number>;
  cultureLifetime: number;
  /** Culture actually applied to Civic costs; only this accrues Domestic Tourists. */
  civicCultureAppliedLifetime: number;
  civicBoostCultureLifetime: number;
  greatWorks: number;
  greatWorkWritings: number;
  greatWorkArts: number;
  greatWorkMusic: number;
  /** Total Relics owned, including legacy Relics not assigned to a known slot. */
  relics: number;
  bonusMods: Mods;
  bonusTourism: number;
  explored: Record<string, 1>;
  visible: Record<string, 1>;
  diplomacy: Record<number, Diplomacy>;
  score: number;
  flags: Record<string, number>;
  spaceship: {
    satellite: boolean;
    moon: boolean;
    mars: boolean;
    exoplanetLaunched: boolean;
    lightYears: number;
    lagrangeStations: number;
    terrestrialStations: number;
  };
  atWarWith: number[];
  /** Persistent GS War Weariness points. Legacy saves default to zero. */
  warWearinessPoints?: number;
  /** GS keeps separate War Weariness pools for each opponent. */
  warWearinessPointsByOpponent?: Record<number, number>;
  /** Most recent battle location used to prioritize nearby city assignment. */
  lastWarWearinessBattle?: { q: number; r: number };
  /** Latest relevant battle site for each separate opponent pool. */
  warWearinessBattleByOpponent?: Record<number, { q: number; r: number }>;
}

export interface Spy {
  id: number;
  cityId: number | null;
  level: number;
  promotions: string[];
  /** Random Base Game promotion options awaiting the player's selection. */
  promotionChoices?: string[];
  /** Additional promotion choices earned while an earlier choice is unselected. */
  pendingPromotionCount?: number;
  status: 'idle' | 'traveling' | 'operating' | 'counterspy';
  targetCityId?: number;
  targetDistrict?: DistrictType;
  mission?: string;
  missionTargetOwner?: number;
  /** Gold accumulated by an active Siphon Funds operation. */
  missionGoldAccumulated?: number;
  /** Eureka selected when a Steal Tech Boost operation begins. */
  missionTechId?: string;
  /** Great Work selected when a Great Work Heist operation begins. */
  missionGreatWorkId?: number;
  /** Coordinates of the selected district for district-targeting Spy operations. */
  missionTargetTileQ?: number;
  missionTargetTileR?: number;
  turnsRemaining?: number;
}

export type GovernorId = 'amani' | 'ibrahim' | 'liang' | 'magnus' | 'moksha' | 'pingala' | 'reyna' | 'victor';

export interface Governor {
  id: GovernorId;
  /** Base title plus any purchased promotion titles. */
  promotions: string[];
  assignedCityId?: number;
  /** Turns remaining before this Governor's city effects establish. */
  establishmentTurnsRemaining?: number;
  /** Turns remaining before a Neutralize Governor operation returns this Governor to the pool. */
  neutralizedTurnsRemaining?: number;
}

export interface GameState {
  version: number;
  seed: number;
  rngState: number;
  turn: number;
  turnLimit: number;
  gameSpeed: GameSpeedId;
  /** Gathering Storm random-disaster intensity: 0 (minimal) through 4 (hyperreal). */
  disasterIntensity?: DisasterIntensity;
  /** Expansion profile. Older saves are migrated to Gathering Storm behavior. */
  ruleset?: RulesetId;
  /** Optional non-civilization DLC packs; civ identities remain available regardless. */
  enabledContentPacks?: ContentPackId[];
  /** Data-only user mods enabled for this match. */
  enabledModIds?: string[];
  difficulty: string;
  width: number;
  height: number;
  /** Original rules map size, persisted because Great Prophet limits use it. */
  mapSize?: MapSizeId;
  tiles: Tile[];
  units: Unit[];
  cities: City[];
  civs: Civ[];
  religions: Religion[];
  /** Great Work records persist even when a work has no compatible free slot. */
  greatWorks?: GreatWorkRecord[];
  /** Active 30-turn Luxury transfers; one copy per deal. */
  luxuryResourceDeals?: LuxuryResourceDeal[];
  /** Negotiated bilateral Gold-per-turn items; canceled by war/elimination. */
  goldPerTurnDeals?: GoldPerTurnDeal[];
  /** Base/R&F strategic resource access rented for the duration of a deal. */
  strategicResourceAccessDeals?: StrategicResourceAccessDeal[];
  notifications: Notification[];
  nextUnitId: number;
  nextCityId: number;
  nextReligionId: number;
  nextNationalParkId?: number;
  nextTradeRouteId: number;
  nextNotificationId: number;
  /** Human-controlled major civilization IDs in their local hot-seat order. */
  humanCivOrder?: number[];
  /** Civilization currently controlled through the shared local interface. */
  humanCiv: number;
  /** This client is observing an AI-only game and cannot issue game orders. */
  spectator?: boolean;
  /** Spectator view reveals the whole map and hides civilization statistics. */
  spectatorViewAll?: boolean;
  /** Auto-advance delay for AI-only spectator games; zero pauses the simulation. */
  spectatorAutoTurnSeconds?: number;
  winner: { civ: number; type: VictoryType } | null;
  victoryTypes: SelectableVictoryType[];
  /** Persisted shared offer for each Great Person class. */
  greatPeopleOffers?: Partial<Record<GreatPersonClass, string>>;
  /** Active modeled Scored Competition; legacy property name is retained for existing saves. */
  activeNobelCompetition?: ActiveNobelCompetition;
  /** Turn of the next scheduled World Congress session (Gathering Storm). */
  worldCongressNextSessionTurn?: number;
  /** Modeled Scored Competition awaiting the Congress vote; legacy property name is retained for existing saves. */
  worldCongressNobelProposal?: WorldCongressNobelProposal;
  defeated: boolean;
  defeatReason?: 'elimination' | 'time';
  worldEra: Era;
  /** Completed turns since the current global Era began. */
  worldEraTurnsElapsed?: number;
  /** Fixed turn countdown once the next global Era transition is scheduled. */
  worldEraCountdown?: number | null;
  /** Gathering Storm global warming state; CO₂ source totals live on Civ.flags. */
  climatePhase?: number;
  /** River Flood occurrences keyed by generated river ID, used to spread events across rivers. */
  riverFloodsByRiver?: Record<number, number>;
  /** Active Gathering Storm hurricanes. Persisted so their three-turn path survives saves. */
  activeHurricanes?: ActiveHurricane[];
  /** Last Hurricane start turn; the source event data enforces storm spacing. */
  lastHurricaneTurn?: number;
  /** Active Gathering Storm blizzards. Persisted so their three-turn path survives saves. */
  activeBlizzards?: ActiveBlizzard[];
  /** Last Blizzard start turn; the source event data enforces storm spacing. */
  lastBlizzardTurn?: number;
  climateChangePoints?: number;
  /** Historical removals and total removable Woods/Rainforest/Marsh for GS CO₂ scaling. */
  climateFeaturesCleared?: number;
  climateRemovableFeatureTotal?: number;
  barbarianRage: number;
  stats: {
    unitsBuilt: number;
    citiesFounded: number;
    battlesWon: number;
    techsResearched: number;
    wondersBuilt: number;
  };
}

export interface ActiveHurricane {
  id: number;
  category: 4 | 5;
  q: number;
  r: number;
  direction: number;
  turnsRemaining: number;
  /** Tiles already encountered by this storm, preventing duplicate fertility rolls per tile. */
  affectedTileKeys?: string[];
}

export interface ActiveBlizzard {
  id: number;
  severity: 'significant' | 'crippling';
  q: number;
  r: number;
  direction: number;
  turnsRemaining: number;
  /** Tiles already encountered by this storm, preventing duplicate fertility rolls per tile. */
  affectedTileKeys?: string[];
}

export type GreatWorkType = 'writing' | 'art' | 'music' | 'artifact' | 'relic';
export type GreatWorkSlotType = GreatWorkType | 'any';
export type GreatWorkSubtype = 'portrait' | 'landscape' | 'sculpture' | 'religious';

export interface GreatWorkRecord {
  id: number;
  type: GreatWorkType;
  title?: string;
  subtype?: GreatWorkSubtype;
  creatorId: string;
  creatorCivId: number;
  ownerId: number;
  createdTurn: number;
  creatorEra?: Era;
  cultureBonus?: number;
  tourismBonus?: number;
  /** Undefined means the work exists but is not housed in a compatible slot. */
  cityId?: number;
  slotType?: GreatWorkSlotType;
  slotSource?: string;
}

export interface NewGameOptions {
  seed?: number;
  width?: number;
  height?: number;
  mapSize?: MapSizeId;
  civCount?: number;
  cityStateCount?: number;
  difficulty?: string;
  gameSpeed?: GameSpeedId | number;
  disasterIntensity?: DisasterIntensity;
  ruleset?: RulesetId;
  enabledContentPacks?: ContentPackId[];
  enabledModIds?: string[];
  turnLimit?: number;
  victoryTypes?: SelectableVictoryType[];
  humanCiv?: string;
  spectator?: boolean;
  spectatorAutoTurnSeconds?: number;
  /** Ordered civilization IDs for local hot-seat players; first entry is humanCiv. */
  humanCivs?: string[];
  humanLeaderVariantId?: string;
  /** Leader variants indexed to the ordered hot-seat `humanCivs` list. */
  humanLeaderVariantIds?: (string | undefined)[];
  /** Ordered civilization IDs to assign to AI players before filling remaining slots randomly. */
  aiCivs?: string[];
  naturalWonderCount?: number;
  mapType?: 'continents' | 'pangaea' | 'archipelago';
}

export interface ModifierContext {
  city?: City;
  unit?: Unit;
  tile?: Tile;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function emptyYields(): Yields {
  return { food: 0, production: 0, gold: 0, science: 0, culture: 0, faith: 0 };
}

export function addYields(target: Yields, add: Partial<Yields> | undefined, mult = 1): Yields {
  if (!add) return target;
  for (const k of YIELD_KEYS) {
    const v = add[k];
    if (v) target[k] += v * mult;
  }
  return target;
}

export function cloneYields(y: Yields): Yields {
  return { ...y };
}

export function tileKey(q: number, r: number): string {
  return `${q},${r}`;
}

export function keyToQr(key: string): [number, number] {
  const [q, r] = key.split(',').map(Number);
  return [q, r];
}

export function eraIndex(era: Era): number {
  return ERAS.indexOf(era);
}

export function maxEra(a: Era, b: Era): Era {
  return eraIndex(a) >= eraIndex(b) ? a : b;
}

export function isWaterTerrain(t: Terrain): boolean {
  return t === 'coast' || t === 'ocean' || t === 'lake';
}

export function isLandTerrain(t: Terrain): boolean {
  return !isWaterTerrain(t) && t !== 'mountain';
}

export function slotLabel(slot: PolicySlot): string {
  return slot.charAt(0).toUpperCase() + slot.slice(1);
}
