import type { DistrictType, Feature, Terrain, UnitClass, YieldKey } from '../game/types';
import { el } from './dom';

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
  volcanicSoil: '🌋',
  geothermalFissure: '♨️',
};

export const DISTRICT_ICON: Record<DistrictType, string> = {
  cityCenter: '🏛️',
  campus: '🔬',
  holySite: '⛪',
  lavra: '⛪',
  acropolis: '🏛️',
  suguba: '💰',
  cothon: '⚓',
  hippodrome: '🏇',
  encampment: '🛡️',
  ikanda: '🛡️',
  thanh: '🏯',
  streetCarnival: '🎭',
  copacabana: '🏖️',
  governmentPlaza: '🏛️',
  bath: '♨️',
  harbor: '⚓',
  royalDockyard: '⚓',
  commercialHub: '💰',
  theaterSquare: '🎭',
  industrialZone: '⚙️',
  hansa: '🏭',
  aqueduct: '💧',
  canal: '🌉',
  dam: '🌊',
  aerodrome: '🛫',
  preserve: '🌿',
  entertainmentComplex: '🎪',
  waterPark: '🏖️',
  neighborhood: '🏘️',
  mbanza: '🏘️',
  spaceport: '🚀',
  diplomaticQuarter: '🏛️',
  seowon: '🔬',
  observatory: '🔭',
  oppidum: '🏰',
};

export const SPEAR_ICON = '➶';
export const SLINGER_ICON = '⦿';
export const CATAPULT_ICON = '⛟';

export function iconGlyph(glyph: string): string | HTMLElement {
  if (glyph === SPEAR_ICON) return el('span', { className: 'spear-icon', attrs: { 'aria-hidden': 'true' } });
  if (glyph === SLINGER_ICON) return el('span', { className: 'slinger-icon', attrs: { 'aria-hidden': 'true' } });
  if (glyph === CATAPULT_ICON) return el('span', { className: 'catapult-icon', attrs: { 'aria-hidden': 'true' } });
  return glyph;
}

const UNIT_ICON_BY_ID: Record<string, string> = {
  settler: '🚩',
  builder: '🔨',
  trader: '🐫',
  missionary: '⛪',
  drone: '🛸',
  scout: '🧭',
  warrior: '⚔️',
  slinger: SLINGER_ICON,
  archer: '🏹',
  spearman: SPEAR_ICON,
  heavyChariot: '🛞',
  horseman: '♞',
  swordsman: '🗡️',
  catapult: CATAPULT_ICON,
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
  cavalry: '♞',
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
  maryannu: '♞',
  hoplite: '🔱',
  crouchingTiger: '🐯',
  samurai: '🗡️',
  roughRider: '♞',
  redcoat: '🔫',
  gardeImperiale: '🪖',
  uBoat: '🚢',
  cossack: '♞',
  varu: '🐘',
  eagleWarrior: '🦅',
  keshig: '🏹',
  minasGeraes: '🛳️',
  mamluk: '♞',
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
  cavalry: '♞',
  siege: '💣',
  support: '🛸',
  navalMelee: '⛵',
  navalRanged: '🚢',
  navalRaider: '🛥️',
  carrier: '🛳️',
  scout: '🧭',
  settler: '🚩',
  builder: '🔨',
  trader: '🐫',
  missionary: '⛪',
  naturalist: '🌲',
  archaeologist: '🧭',
  spy: '🕵️',
  rockBand: '🎸',
  greatPerson: '🕊️',
  airFighter: '🛩️',
  airBomber: '🛫',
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
  fort: '🛡️',
  airstrip: '🛬',
  mountainTunnel: '🚇',
  sphinx: '🐈',
  greatWall: '🧱',
  chateau: '🏰',
  stepwell: '🪜',
  kurgan: '🏺',
  pairidaeza: '🌳',
  mahavihara: '🛕',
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
  uluru: '🏜️',
  galapagos: '🐢',
  cliffsDover: '🌊',
  delicateArch: '⛰️',
  tsingy: '🌋',
};

export function wonderIcon(id: string): string {
  return WONDER_ICON[id] ?? '🏛️';
}

export function projectIcon(id: string): string {
  if (id === 'lijiaFood') return '🌾';
  if (id === 'lijiaGold') return '🪙';
  if (id === 'lijiaFaith') return '🕊️';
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
  citrus: '🍊',
  diamonds: '💎',
  gypsum: '🧴',
  honey: '🍯',
  olives: '🫒',
  turtles: '🐢',
  whales: '🐋',
  wine: '🍷',
  furs: '🦊',
  ivory: '🐘',
  marble: '🪨',
  pearls: '🦪',
  gems: '💠',
  gold: '🪙',
  silver: '🥈',
  salt: '🧂',
  amber: '🟡',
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
  heroic: '✨',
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
