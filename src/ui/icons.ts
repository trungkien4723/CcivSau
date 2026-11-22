import type { DistrictType, Feature, Terrain, UnitClass, YieldKey } from '../game/types';

export const YIELD_ICON: Record<YieldKey, string> = {
  food: '🌾',
  production: '⚙️',
  gold: '🪙',
  science: '🧪',
  culture: '🎭',
  faith: '🕊️',
};

export const YIELD_COLOR: Record<YieldKey, string> = {
  food: '#9bd36a',
  production: '#e0a35c',
  gold: '#f0c94a',
  science: '#63c6e8',
  culture: '#c98ce8',
  faith: '#f0e6c8',
};

export const TERRAIN_COLOR: Record<Terrain, string> = {
  grassland: '#6f9e4b',
  plains: '#a89a52',
  desert: '#d3bd7e',
  tundra: '#8e9a80',
  snow: '#dfe8ec',
  coast: '#4e9cbb',
  ocean: '#2c6f92',
  lake: '#4e9cbb',
  mountain: '#8c877d',
};

export const TERRAIN_NAME: Record<Terrain, string> = {
  grassland: 'Grassland',
  plains: 'Plains',
  desert: 'Desert',
  tundra: 'Tundra',
  snow: 'Snow',
  coast: 'Coast',
  ocean: 'Ocean',
  lake: 'Lake',
  mountain: 'Mountain',
};

export const FEATURE_ICON: Record<Feature, string> = {
  forest: '🌲',
  rainforest: '🌴',
  marsh: '🌾',
  floodplains: '🌊',
  oasis: '🏝️',
  reef: '🪸',
  ice: '🧊',
};

export const DISTRICT_ICON: Record<DistrictType, string> = {
  cityCenter: '🏛️',
  campus: '🔬',
  holySite: '⛪',
  encampment: '🛡️',
  harbor: '⚓',
  commercialHub: '💰',
  theaterSquare: '🎭',
  industrialZone: '⚙️',
  aqueduct: '💧',
  entertainmentComplex: '🎪',
  neighborhood: '🏘️',
  spaceport: '🚀',
};

const UNIT_ICON_BY_ID: Record<string, string> = {
  settler: '🚩',
  builder: '🔨',
  trader: '🐫',
  missionary: '⛪',
  scout: '🧭',
  warrior: '⚔️',
  slinger: '🪨',
  archer: '🏹',
  spearman: '🔱',
  heavyChariot: '🛞',
  horseman: '🐎',
  swordsman: '🗡️',
  catapult: '🪨',
  galley: '⛵',
  quadrireme: '🚣',
  crossbowman: '🏹',
  knight: '🐴',
  pikeAndShot: '🔱',
  caravel: '⛵',
  bombard: '💣',
  musketman: '🔫',
  frigate: '⛵',
  infantry: '🪖',
  cavalry: '🐎',
  artillery: '💥',
  ironclad: '🚢',
  tank: '🛡️',
  destroyer: '🚢',
  battleship: '🛳️',
  machineGun: '🔫',
  modernArmor: '🛡️',
  rocketArtillery: '🚀',
  giantDeathRobot: '🤖',
  legion: '🛡️',
  maryannu: '🐎',
  hoplite: '🔱',
  crouchingTiger: '🐯',
  samurai: '🗡️',
  roughRider: '🐎',
  redcoat: '🔫',
  gardeImperiale: '🪖',
  uBoat: '🚢',
  cossack: '🐎',
  varu: '🐘',
  eagleWarrior: '🦅',
  keshig: '🏹',
  minasGeraes: '🛳️',
  mamluk: '🐎',
  berserker: '🪓',
  sakaHorseArcher: '🏹',
  sabumKibittum: '🛡️',
  immortal: '🗡️',
  voiChien: '🐘',
};

const UNIT_ICON_BY_CLASS: Record<UnitClass, string> = {
  melee: '⚔️',
  ranged: '🏹',
  antiCavalry: '🔱',
  cavalry: '🐎',
  siege: '💣',
  navalMelee: '⛵',
  navalRanged: '🚢',
  scout: '🧭',
  settler: '🚩',
  builder: '🔨',
  trader: '🐫',
  missionary: '⛪',
};

export function unitIcon(id: string, cls?: UnitClass): string {
  return UNIT_ICON_BY_ID[id] ?? (cls ? UNIT_ICON_BY_CLASS[cls] : '⚔️');
}

const IMPROVEMENT_ICON: Record<string, string> = {
  farm: '🌾',
  mine: '⛏️',
  quarry: '🪨',
  pasture: '🐄',
  camp: '🏕️',
  plantation: '🍌',
  fishingBoats: '🎣',
  lumberMill: '🪵',
  oilWell: '🛢️',
  offshoreOilRig: '🛢️',
  sphinx: '🐈',
  greatWall: '🧱',
  chateau: '🏰',
  stepwell: '🪜',
  kurgan: '🏺',
  pairidaeza: '🌳',
};

export function improvementIcon(id: string): string {
  return IMPROVEMENT_ICON[id] ?? '🏗️';
}

const BUILDING_ICON: Record<string, string> = {
  palace: '🏛️',
  monument: '🗿',
  granary: '🌾',
  waterMill: '💧',
  walls: '🧱',
  medievalWalls: '🏰',
  renaissanceWalls: '🏰',
  sewer: '🚰',
  supermarket: '🛒',
  airport: '✈️',
  library: '📚',
  university: '🎓',
  researchLab: '🧪',
  shrine: '⛩️',
  temple: '⛪',
  cathedral: '⛪',
  barracks: '🎖️',
  armory: '🛡️',
  militaryAcademy: '🎖️',
  lighthouse: '🗼',
  shipyard: '⚓',
  seaport: '🚢',
  market: '🏪',
  bank: '🏦',
  stockExchange: '📈',
  amphitheater: '🎭',
  artMuseum: '🖼️',
  broadcastCenter: '📡',
  workshop: '🔨',
  factory: '🏭',
  powerPlant: '⚡',
  arena: '🏟️',
  zoo: '🦁',
  stadium: '🏟️',
};

export function buildingIcon(id: string): string {
  return BUILDING_ICON[id] ?? '🏢';
}

const WONDER_ICON: Record<string, string> = {
  stonehenge: '🗿',
  pyramids: '🔺',
  hangingGardens: '🌿',
  greatLibrary: '📚',
  oracle: '🔮',
  colosseum: '🏟️',
  greatLighthouse: '🗼',
  terracottaArmy: '🗿',
  petra: '🏜️',
  chichenItza: '🛕',
  machuPicchu: '⛰️',
  alhambra: '🏰',
  forbiddenCity: '🏯',
  tajMahal: '🕌',
  potalaPalace: '🏔️',
  bigBen: '🕰️',
  ruhrValley: '🏭',
  eiffelTower: '🗼',
  oxfordUniversity: '🎓',
  goldenGateBridge: '🌉',
  broadway: '🎭',
  amundsenScott: '🧊',
  sydneyOperaHouse: '🎼',
  maracana: '🏟️',
  hubble: '🔭',
};

export function wonderIcon(id: string): string {
  return WONDER_ICON[id] ?? '🏛️';
}

export function projectIcon(id: string): string {
  if (id.includes('satellite') || id.includes('moon') || id.includes('mars')) return '🚀';
  if (id.includes('gold') || id.includes('wealth')) return '🪙';
  if (id.includes('science')) return '🧪';
  if (id.includes('culture')) return '🎭';
  if (id.includes('faith')) return '🕊️';
  return '🛠️';
}

const RESOURCE_ICON: Record<string, string> = {
  wheat: '🌾',
  rice: '🍚',
  maize: '🌽',
  bananas: '🍌',
  cattle: '🐄',
  sheep: '🐑',
  deer: '🦌',
  fish: '🐟',
  crabs: '🦀',
  stone: '🪨',
  copper: '🟠',
  iron: '⛓️',
  horses: '🐎',
  niter: '💥',
  coal: '⚫',
  oil: '🛢️',
  aluminum: '⚪',
  uranium: '☢️',
  silk: '🧵',
  spices: '🌶️',
  tea: '🍵',
  coffee: '☕',
  cocoa: '🍫',
  tobacco: '🍂',
  sugar: '🍬',
  cotton: '☁️',
  wine: '🍷',
  furs: '🦊',
  ivory: '🐘',
  marble: '🏛️',
  pearls: '🦪',
  gems: '💎',
  gold: '🪙',
  silver: '🥈',
  salt: '🧂',
  amber: '🟠',
  dyes: '🎨',
  incense: '🕯️',
  jade: '🟢',
  mercury: '🌡️',
  truffles: '🍄',
};

export function resourceIcon(id: string): string {
  return RESOURCE_ICON[id] ?? '📦';
}

export const GREAT_PERSON_ICON: Record<string, string> = {
  scientist: '🔬',
  engineer: '🔧',
  merchant: '💰',
  general: '🎖️',
  admiral: '⚓',
  prophet: '🕊️',
  writer: '✍️',
  artist: '🎨',
  musician: '🎵',
};

export const ERA_ICON: Record<string, string> = {
  ancient: '🏺',
  classical: '🏛️',
  medieval: '🏰',
  renaissance: '🎨',
  industrial: '🏭',
  modern: '🚂',
  atomic: '☢️',
  information: '💻',
  future: '🚀',
};

export const AGE_ICON: Record<string, string> = {
  golden: '🌞',
  normal: '🌤️',
  dark: '🌑',
};

export function eraLabel(era: string): string {
  return era.charAt(0).toUpperCase() + era.slice(1);
}

export const POLICY_SLOT_ICON: Record<string, string> = {
  military: '⚔️',
  economic: '🪙',
  diplomatic: '🤝',
  wildcard: '✨',
};
