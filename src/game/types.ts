// ---------------------------------------------------------------------------
// CivSau — core shared types
// ---------------------------------------------------------------------------

export const YIELD_KEYS = ['food', 'production', 'gold', 'science', 'culture', 'faith'] as const;
export type YieldKey = (typeof YIELD_KEYS)[number];
export type Yields = Record<YieldKey, number>;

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

export type Feature = 'forest' | 'rainforest' | 'marsh' | 'floodplains' | 'oasis' | 'reef' | 'ice';

export type ResourceKind = 'bonus' | 'luxury' | 'strategic';

export type UnitClass =
  | 'melee'
  | 'ranged'
  | 'antiCavalry'
  | 'cavalry'
  | 'siege'
  | 'navalMelee'
  | 'navalRanged'
  | 'scout'
  | 'settler'
  | 'builder'
  | 'trader'
  | 'missionary';

export type Domain = 'land' | 'sea';

export type DistrictType =
  | 'cityCenter'
  | 'campus'
  | 'holySite'
  | 'encampment'
  | 'harbor'
  | 'commercialHub'
  | 'theaterSquare'
  | 'industrialZone'
  | 'aqueduct'
  | 'entertainmentComplex'
  | 'neighborhood'
  | 'spaceport';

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

export type Age = 'golden' | 'normal' | 'dark';

export type VictoryType = 'domination' | 'science' | 'culture' | 'religion' | 'score';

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
  goldPct?: number;
  sciencePct?: number;
  culturePct?: number;
  faithPct?: number;
  empireGold?: number;
  empireScience?: number;
  empireCulture?: number;
  empireFaith?: number;
  housing?: number;
  amenities?: number;
  combat?: number;
  rangedCombat?: number;
  cityDefense?: number;
  unitProductionPct?: number;
  settlerProductionPct?: number;
  builderProductionPct?: number;
  districtProductionPct?: number;
  wonderProductionPct?: number;
  buildingProductionPct?: number;
  tradeRoutes?: number;
  tradeGold?: number;
  tradeScience?: number;
  tradeCulture?: number;
  tradeFaith?: number;
  greatPeoplePct?: number;
  tourismPct?: number;
  movement?: number;
  sight?: number;
  builderCharges?: number;
  borderGrowthPct?: number;
  growthPct?: number;
  maintenance?: number;
  unitCostPct?: number;
  eurekaPct?: number;
  inspirationPct?: number;
  eraScore?: number;
  warWeariness?: number;
  goldPurchaseDiscount?: number;
  faithPurchaseDiscount?: number;
  vsCity?: number;
  vsBarbarians?: number;
  heal?: number;
  extraWildcard?: number;
  extraMilitary?: number;
  extraEconomic?: number;
  extraDiplomatic?: number;
  firstStrikeDamage?: number;
  greatGeneralPct?: number;
  greatScientistPct?: number;
  greatProphetPct?: number;
}

export interface TechDef {
  id: string;
  name: string;
  era: Era;
  cost: number;
  prereqs: string[];
  boost?: { text: string; trigger: string };
  quote?: string;
}

export interface CivicDef {
  id: string;
  name: string;
  era: Era;
  cost: number;
  prereqs: string[];
  inspiration?: { text: string; trigger: string };
  quote?: string;
}

export interface UnitDef {
  id: string;
  name: string;
  class: UnitClass;
  domain: Domain;
  era: Era;
  cost: number;
  maintenance: number;
  strength?: number;
  rangedStrength?: number;
  range?: number;
  movement: number;
  sight?: number;
  tech?: string;
  civic?: string;
  resource?: string;
  district?: DistrictType;
  uniqueTo?: string;
  replaces?: string;
  charges?: number;
  desc?: string;
  abilities?: string[];
  icon?: string;
}

export interface BuildingDef {
  id: string;
  name: string;
  cost: number;
  maintenance: number;
  tech?: string;
  civic?: string;
  district?: DistrictType;
  requiresBuilding?: string;
  resource?: string;
  river?: boolean;
  coast?: boolean;
  yields?: Partial<Yields>;
  housing?: number;
  amenities?: number;
  defense?: number;
  walls?: number;
  greatPeople?: Partial<Record<GreatPersonClass, number>>;
  tourism?: number;
  mods?: Mods;
  uniqueTo?: string;
  replaces?: string;
  desc?: string;
  maxPerCity?: number;
}

export interface DistrictDef {
  id: DistrictType;
  name: string;
  cost: number;
  tech?: string;
  civic?: string;
  yields?: Partial<Yields>;
  housing?: number;
  amenities?: number;
  defense?: number;
  greatPeople?: Partial<Record<GreatPersonClass, number>>;
  tourism?: number;
  uniqueTo?: string;
  replaces?: DistrictType;
  coastal?: boolean;
  coast?: boolean;
  desc?: string;
}

export interface WonderDef {
  id: string;
  name: string;
  era: Era;
  cost: number;
  tech?: string;
  civic?: string;
  district?: DistrictType;
  terrain?: Terrain[];
  feature?: Feature;
  hills?: boolean;
  river?: boolean;
  coast?: boolean;
  yields?: Partial<Yields>;
  housing?: number;
  amenities?: number;
  mods?: Mods;
  tourism?: number;
  defense?: number;
  greatPeople?: Partial<Record<GreatPersonClass, number>>;
  freeBuilding?: string;
  freeUnits?: { unit: string; count: number }[];
  desc: string;
  quote?: string;
}

export interface ImprovementDef {
  id: string;
  name: string;
  tech?: string;
  civic?: string;
  yields?: Partial<Yields>;
  terrain?: Terrain[];
  feature?: Feature;
  hills?: boolean;
  resource?: string;
  resourceKind?: ResourceKind;
  removesFeature?: boolean;
  uniqueTo?: string;
  desc?: string;
}

export interface ResourceDef {
  id: string;
  name: string;
  kind: ResourceKind;
  terrain: Terrain[];
  feature?: Feature[];
  hills?: boolean;
  yields?: Partial<Yields>;
  improvement?: string;
  tech?: string;
  revealTech?: string;
  amenities?: number;
  icon: string;
  frequency?: number;
  desc?: string;
}

export interface NaturalWonderDef {
  id: string;
  name: string;
  terrain: Terrain[];
  yields: Partial<Yields>;
  feature?: Feature;
  impassable?: boolean;
  desc: string;
  icon: string;
}

export interface PromotionDef {
  id: string;
  name: string;
  class: UnitClass[];
  desc: string;
  strength?: number;
  rangedStrength?: number;
  defense?: number;
  movement?: number;
  heal?: number;
  vsCity?: number;
  extraAttack?: boolean;
}

export interface PolicyDef {
  id: string;
  name: string;
  era: Era;
  slot: PolicySlot;
  civic: string;
  desc: string;
  mods?: Mods;
}

export interface GovernmentDef {
  id: string;
  name: string;
  era: Era;
  civic: string;
  slots: PolicySlot[];
  inherent: string;
  mods?: Mods;
  legacy?: string;
}

export interface BeliefDef {
  id: string;
  name: string;
  kind: 'pantheon' | 'founder' | 'follower' | 'worship';
  desc: string;
  mods?: Mods;
  faithCost?: number;
}

export interface GreatPersonDef {
  id: string;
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
  tourism?: number;
  freeTech?: boolean;
  freeCivic?: boolean;
  freeUnit?: string;
  freeBuilding?: string;
  goldenAgePoints?: number;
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
  mods?: Mods;
  uniqueUnit?: string;
  uniqueBuilding?: string;
  uniqueDistrict?: string;
  uniqueImprovement?: string;
  startBias?: Terrain[];
  agenda: string;
  cityNames: string[];
}

export interface CityStateDef {
  id: string;
  name: string;
  type: 'scientific' | 'cultural' | 'trade' | 'military' | 'religious' | 'industrial';
  color: string;
  bonus1: string;
  bonus3: string;
  bonus6: string;
  mods1?: Mods;
  mods3?: Mods;
  mods6?: Mods;
}

export interface DifficultyDef {
  id: string;
  name: string;
  aiYieldPct: number;
  aiCombat: number;
  aiStartUnits: number;
  playerCombat: number;
  desc: string;
}

export interface ProjectDef {
  id: string;
  name: string;
  cost: number;
  tech?: string;
  civic?: string;
  district?: DistrictType;
  desc: string;
  effect: 'science' | 'gold' | 'culture' | 'faith' | 'spaceSatellite' | 'spaceMoon' | 'spaceMars';
  amount?: number;
  repeatable?: boolean;
  space?: boolean;
}

// ---------------------------------------------------------------------------
// Runtime state
// ---------------------------------------------------------------------------

export interface DistrictState {
  type: DistrictType;
  complete: boolean;
  pillaged?: boolean;
  buildings: string[];
  unique?: string;
}

export interface Tile {
  q: number;
  r: number;
  row: number;
  col: number;
  terrain: Terrain;
  hills: boolean;
  feature?: Feature;
  resource?: string;
  improvement?: string;
  improvementPillaged?: boolean;
  river: boolean;
  freshWater: boolean;
  continent: number;
  elevation: number;
  naturalWonder?: string;
  owner?: number;
  cityId?: number;
  district?: DistrictState;
  wonder?: string;
  road?: boolean;
  goodyHut?: boolean;
  barbCamp?: boolean;
}

export interface ProductionItem {
  kind: 'unit' | 'building' | 'district' | 'wonder' | 'project';
  id: string;
  q?: number;
  r?: number;
  progress: number;
}

export interface City {
  id: number;
  name: string;
  owner: number;
  q: number;
  r: number;
  pop: number;
  food: number;
  production: ProductionItem[];
  buildings: string[];
  hp: number;
  wallHp: number;
  walls: number;
  isCapital: boolean;
  originalOwner: number;
  originalCapital: boolean;
  foundedTurn: number;
  resistanceTurns: number;
  focus: 'balanced' | 'food' | 'production' | 'gold' | 'science' | 'culture' | 'faith';
  cultureStored: number;
  cultureThreshold: number;
  religion: number | null;
  pressure: Record<string, number>;
  lastYields: Yields;
  foodSurplus: number;
  turnsToGrow: number;
  claimedNaturalWonder?: boolean;
}

export interface Unit {
  id: number;
  type: string;
  owner: number;
  q: number;
  r: number;
  hp: number;
  moves: number;
  maxMoves: number;
  fortified: number;
  fortifyTurns: number;
  hasAttacked: boolean;
  movedThisTurn?: boolean;
  destination?: { q: number; r: number };
  xp: number;
  level: number;
  promotions: string[];
  charges?: number;
  religion?: number;
  tradeRouteId?: number;
  automation?: 'explore' | 'none';
  name?: string;
}

export interface Diplomacy {
  met: boolean;
  war: boolean;
  warTurns: number;
  friendship: boolean;
  attitude: number;
  gifted: number;
  denounced: boolean;
  peaceTurns: number;
  greeted?: boolean;
  openBorders?: boolean;
  tradeAgreement?: boolean;
  tradeTurns?: number;
}

export interface TradeRoute {
  id: number;
  owner: number;
  fromCity: number;
  toCity: number;
  turnsLeft: number;
  yields: Yields;
}

export interface Religion {
  id: number;
  name: string;
  founder: number;
  holyCity: number;
  beliefs: string[];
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
}

export interface Civ {
  id: number;
  civ: string;
  leader: string;
  color: string;
  color2: string;
  isHuman: boolean;
  isCityState: boolean;
  cityStateType?: CityStateDef['type'];
  alive: boolean;
  gold: number;
  faith: number;
  techs: string[];
  civics: string[];
  researching: string | null;
  researchProgress: number;
  scienceOverflow: number;
  techProgress: Record<string, number>;
  civic: string | null;
  civicProgress: number;
  cultureOverflow: number;
  civicProgressMap: Record<string, number>;
  boosts: Record<string, boolean>;
  inspirations: Record<string, boolean>;
  era: Era;
  eraScore: number;
  age: Age;
  ageTurns: number;
  government: string | null;
  policies: string[];
  pantheon: string | null;
  religion: number | null;
  envoys: number;
  envoysSent: Record<number, number>;
  greatPeoplePoints: Record<GreatPersonClass, number>;
  greatPeopleRecruited: string[];
  tradeRoutes: TradeRoute[];
  tourism: number;
  tourismPressure: Record<number, number>;
  cultureLifetime: number;
  greatWorks: number;
  bonusMods: Mods;
  bonusTourism: number;
  explored: Record<string, 1>;
  visible: Record<string, 1>;
  diplomacy: Record<number, Diplomacy>;
  score: number;
  flags: Record<string, number>;
  spaceship: { satellite: boolean; moon: boolean; mars: boolean };
  atWarWith: number[];
}

export interface GameState {
  version: number;
  seed: number;
  rngState: number;
  turn: number;
  turnLimit: number;
  gameSpeed: number;
  difficulty: string;
  width: number;
  height: number;
  tiles: Tile[];
  units: Unit[];
  cities: City[];
  civs: Civ[];
  religions: Religion[];
  notifications: Notification[];
  nextUnitId: number;
  nextCityId: number;
  nextReligionId: number;
  nextTradeRouteId: number;
  nextNotificationId: number;
  humanCiv: number;
  winner: { civ: number; type: VictoryType } | null;
  worldEra: Era;
  barbarianRage: number;
  stats: {
    unitsBuilt: number;
    citiesFounded: number;
    battlesWon: number;
    techsResearched: number;
    wondersBuilt: number;
  };
}

export interface NewGameOptions {
  seed?: number;
  width?: number;
  height?: number;
  civCount?: number;
  cityStateCount?: number;
  difficulty?: string;
  gameSpeed?: number;
  turnLimit?: number;
  humanCiv?: string;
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
