import type { DistrictType, Feature, Terrain, UnitClass, YieldKey } from '../game/types';
import { UNIT_BY_ID } from '../game/data/units';
import { BUILDINGS } from '../game/data/buildings';
import { WONDERS } from '../game/data/wonders';
import { NATURAL_WONDERS } from '../game/data/terrain';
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

const DISTRICT_ICON_MARK: Partial<Record<DistrictType, string>> = {
  cityCenter: 'Ⅰ', acropolis: 'Ⅱ', governmentPlaza: 'Ⅲ',
  holySite: 'Ⅰ', lavra: 'Ⅱ',
  harbor: 'Ⅰ', royalDockyard: 'Ⅱ', cothon: 'Ⅲ',
  encampment: 'Ⅰ', ikanda: 'Ⅱ', oppidum: 'Ⅲ',
  theaterSquare: 'Ⅰ', streetCarnival: 'Ⅱ',
  waterPark: 'Ⅰ', copacabana: 'Ⅱ',
  campus: 'Ⅰ', seowon: 'Ⅱ', observatory: 'Ⅲ',
  commercialHub: 'Ⅰ', suguba: 'Ⅱ',
  neighborhood: 'Ⅰ', mbanza: 'Ⅱ',
};

export function districtDisplayIcon(id: DistrictType): IconGlyph {
  const mark = DISTRICT_ICON_MARK[id];
  return mark ? { primary: DISTRICT_ICON[id], secondary: mark, label: id } : DISTRICT_ICON[id];
}

export const SPEAR_ICON = '➶';
export const SLINGER_ICON = '⦿';
export const CATAPULT_ICON = '⛟';

export type IconGlyph = string | { primary: string; secondary?: string; tertiary?: string; label?: string };

// When content shares a pictogram, give each entry a stable corner mark. This
// keeps the emblem readable while making every unit/building/wonder distinct.
const DISTINCT_MARKS = [...'⚔✦☾★♜☼⚓⚙✚⌄✹☭♞➶☀⚒♛♟♢♧♡♤♨♬♭♮♾☯☸⚑⚐⚕⚖⚗⚙⚜⚛⚡❖❂❈❉❋❄❇❊❂❁❀❦❧♙♘♗♖♕♔'];
const iconCollisionMarks = new Map<string, [string, string | undefined]>();
let iconCollisionsIndexed = false;
function indexIconCollisions(): void {
  if (iconCollisionsIndexed) return;
  iconCollisionsIndexed = true;
  const iconCatalogBase = new Map<string, string>();
  for (const [id, unit] of Object.entries(UNIT_BY_ID)) iconCatalogBase.set(`unit:${id}`, UNIT_ICON_BY_ID[id] ?? (unit.icon ?? '⚔️'));
  for (const building of BUILDINGS) iconCatalogBase.set(`building:${building.id}`, BUILDING_ICON[building.id] ?? '🏢');
  for (const wonder of WONDERS) iconCatalogBase.set(`wonder:${wonder.id}`, WONDER_ICON[wonder.id] ?? '🏛️');
  for (const wonder of NATURAL_WONDERS) iconCatalogBase.set(`naturalWonder:${wonder.id}`, wonder.icon);
  const entriesByBase = new Map<string, string[]>();
  for (const [key, base] of iconCatalogBase) entriesByBase.set(base, [...(entriesByBase.get(base) ?? []), key]);
  for (const keys of entriesByBase.values()) {
    if (keys.length < 2) continue;
    keys.sort();
    keys.forEach((key, index) => iconCollisionMarks.set(key, [
      DISTINCT_MARKS[index % DISTINCT_MARKS.length],
      index >= DISTINCT_MARKS.length ? DISTINCT_MARKS[Math.floor(index / DISTINCT_MARKS.length) % DISTINCT_MARKS.length] : undefined,
    ]));
  }
}

function distinctCatalogIcon(key: string, parts: string[], label: string): IconGlyph {
  indexIconCollisions();
  const marks = iconCollisionMarks.get(key);
  if (!marks) return parts.length > 1 ? { primary: parts[0], secondary: parts[1], tertiary: parts[2], label } : parts[0];
  // Preserve configured two-symbol emblems (e.g. Voi Chiến) and use the third
  // corner for uniqueness. Existing three-part emblems use a stable unique mark.
  return parts.length >= 2
    ? { primary: parts[0]!, secondary: parts[1]!, tertiary: marks[0], label }
    : { primary: parts[0]!, secondary: marks[0], tertiary: marks[1], label };
}

export function iconGlyph(glyph: IconGlyph): string | HTMLElement {
  if (typeof glyph !== 'string') {
    const badge = el('span', { className: 'composite-icon', attrs: { 'aria-label': glyph.label ?? 'Distinctive icon' },
      title: glyph.label ?? undefined },
      el('span', { className: 'composite-icon-main', attrs: { 'aria-hidden': 'true' } }, glyph.primary),
      glyph.secondary ? el('span', { className: 'composite-icon-mark', attrs: { 'aria-hidden': 'true' } }, glyph.secondary) : null,
      glyph.tertiary ? el('span', { className: 'composite-icon-mark composite-icon-mark-tertiary', attrs: { 'aria-hidden': 'true' } }, glyph.tertiary) : null);
    return badge;
  }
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
  warCart: '🛞',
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

export function unitIconParts(id: string, cls?: UnitClass): string[] {
  const configured = UNIT_BY_ID[id]?.iconParts?.filter(Boolean).slice(0, 3);
  if (configured?.length) return configured;
  const base = unitIcon(id, cls);
  const marks = [UNIT_ICON_MARK[id], UNIT_ICON_MARK_2[id]].filter((mark): mark is string => !!mark);
  return [base, ...marks].slice(0, 3);
}

// Small secondary marks distinguish content that intentionally shares a family icon.
const UNIT_ICON_MARK: Record<string, string> = {
  horseman: '⚔', cavalry: '✦', cossack: '☭', mamluk: '☾', roughRider: '★', maryannu: '𓃗', knight: '♜',
  galley: 'Ⅰ', caravel: 'Ⅱ', frigate: '⚓', ironclad: '⚙', destroyer: '✚', uBoat: '⌄', battleship: '✹', minasGeraes: '✦',
  archer: 'Ⅰ', crossbowman: 'Ⅱ', keshig: '♞', sakaHorseArcher: '☾',
  musketman: 'Ⅰ', redcoat: 'Ⅱ', machineGun: '✹',
  legion: 'Ⅰ', tank: 'Ⅱ', modernArmor: 'Ⅲ', sabumKibittum: '★',
  swordsman: 'Ⅰ', samurai: 'Ⅱ', immortal: 'Ⅲ',
};

const UNIT_ICON_MARK_2: Record<string, string> = {
  maryannu: '🏹', pitatiArcher: '☀', hulche: '➶', warCart: '🐎',
};

export function unitDisplayIcon(id: string, cls?: UnitClass): IconGlyph {
  return distinctCatalogIcon(`unit:${id}`, unitIconParts(id, cls), id);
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

const BUILDING_ICON_MARK: Record<string, string> = {
  walls: 'Ⅰ', medievalWalls: 'Ⅱ', renaissanceWalls: 'Ⅲ',
  barracks: 'Ⅰ', militaryAcademy: 'Ⅲ', armory: 'Ⅱ',
  temple: 'Ⅰ', cathedral: 'Ⅱ',
  arena: 'Ⅰ', stadium: 'Ⅲ',
  lighthouse: 'Ⅰ', eiffelTower: 'Ⅲ',
};
export function buildingDisplayIcon(id: string): IconGlyph {
  const mark = BUILDING_ICON_MARK[id];
  return distinctCatalogIcon(`building:${id}`, [buildingIcon(id), ...(mark ? [mark] : [])], id);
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

const WONDER_ICON_MARK: Record<string, string> = {
  stonehenge: '☼', terracottaArmy: '⚔', greatLighthouse: '⚓', eiffelTower: '✦',
  petra: '🏛', uluru: '🪃', machuPicchu: '🏛', delicateArch: '⤴',
  colosseum: '⚔', maracana: '⚽',
};
export function wonderDisplayIcon(id: string): IconGlyph {
  const mark = WONDER_ICON_MARK[id];
  return distinctCatalogIcon(`wonder:${id}`, [wonderIcon(id), ...(mark ? [mark] : [])], id);
}

export function naturalWonderDisplayIcon(id: string): IconGlyph {
  const wonder = NATURAL_WONDERS.find((candidate) => candidate.id === id);
  return distinctCatalogIcon(`naturalWonder:${id}`, [wonder?.icon ?? '✨'], id);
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
