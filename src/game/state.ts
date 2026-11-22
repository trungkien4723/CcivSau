import type { City, Civ, GameState, GreatPersonClass, NewGameOptions, Tile } from './types';
import { emptyYields, GREAT_PERSON_CLASSES } from './types';
import { CIVS, CIV_BY_ID } from './data/civs';
import { CITY_STATES, CITY_STATE_BY_ID, DIFFICULTY_BY_ID } from './data/cityStates';
import { generateMap } from './mapgen';
import { RNG } from './rng';
import { getCiv, getTile, tileNeighbors } from './map';
import { spawnUnit } from './spawn';
import { computeVisibility } from './map';
import { meetVisibleCivs } from './diplomacy';
import { addBuildingToCity } from './cities';

function emptyGreatPeoplePoints(): Record<GreatPersonClass, number> {
  const out = {} as Record<GreatPersonClass, number>;
  for (const cls of GREAT_PERSON_CLASSES) out[cls] = 0;
  return out;
}

function makeCiv(
  id: number,
  civId: string,
  isHuman: boolean,
  isCityState: boolean,
  csType?: Civ['cityStateType'],
): Civ {
  const def = CIV_BY_ID[civId];
  const cs = CITY_STATE_BY_ID[civId];
  return {
    id,
    civ: civId,
    leader: def?.leader ?? cs?.name ?? civId,
    color: def?.color ?? cs?.color ?? '#888888',
    color2: def?.color2 ?? '#ffffff',
    isHuman,
    isCityState,
    cityStateType: csType,
    alive: true,
    gold: isCityState ? 50 : 10,
    faith: 0,
    techs: [],
    civics: [],
    researching: null,
    researchProgress: 0,
    scienceOverflow: 0,
    techProgress: {},
    civic: null,
    civicProgress: 0,
    cultureOverflow: 0,
    civicProgressMap: {},
    boosts: {},
    inspirations: {},
    era: 'ancient',
    eraScore: 0,
    age: 'normal',
    ageTurns: 0,
    government: null,
    policies: [],
    pantheon: null,
    religion: null,
    envoys: isCityState ? 0 : 1,
    envoysSent: {},
    greatPeoplePoints: emptyGreatPeoplePoints(),
    greatPeopleRecruited: [],
    tradeRoutes: [],
    tourism: 0,
    tourismPressure: {},
    cultureLifetime: 0,
    greatWorks: 0,
    bonusMods: {},
    bonusTourism: 0,
    explored: {},
    visible: {},
    diplomacy: {},
    score: 0,
    flags: {},
    spaceship: { satellite: false, moon: false, mars: false },
    atWarWith: [],
  };
}

function makeCity(
  state: GameState,
  civ: Civ,
  tile: Tile,
  name: string,
  opts: { capital?: boolean; pop?: number; cityState?: boolean } = {},
): City {
  const city: City = {
    id: state.nextCityId++,
    name,
    owner: civ.id,
    q: tile.q,
    r: tile.r,
    pop: opts.pop ?? 1,
    food: 0,
    production: [],
    buildings: [],
    hp: 200,
    wallHp: 0,
    walls: 0,
    isCapital: opts.capital ?? false,
    originalOwner: civ.id,
    originalCapital: opts.capital ?? false,
    foundedTurn: state.turn,
    resistanceTurns: 0,
    focus: 'balanced',
    cultureStored: 0,
    cultureThreshold: 10,
    religion: null,
    pressure: {},
    lastYields: emptyYields(),
    foodSurplus: 0,
    turnsToGrow: 0,
  };
  state.cities.push(city);
  tile.owner = civ.id;
  tile.cityId = city.id;
  tile.goodyHut = false;
  tile.barbCamp = false;
  for (const n of tileNeighbors(state, tile)) {
    if (n.owner === undefined) {
      n.owner = civ.id;
      n.cityId = city.id;
    }
  }
  if (opts.capital) addBuildingToCity(state, city, 'palace');
  if (opts.cityState) {
    addBuildingToCity(state, city, 'monument');
    addBuildingToCity(state, city, 'walls');
    city.walls = 1;
    city.wallHp = 100;
    city.hp = 220;
    city.pop = opts.pop ?? 3;
  }
  return city;
}

function startingUnits(state: GameState, civ: Civ, q: number, r: number, difficultyId: string): void {
  const diff = DIFFICULTY_BY_ID[difficultyId] ?? DIFFICULTY_BY_ID['prince'];
  spawnUnit(state, civ.id, 'settler', q, r);
  spawnUnit(state, civ.id, 'warrior', q, r);
  const extra = diff?.aiStartUnits ?? 0;
  if (!civ.isHuman && extra > 0) {
    for (let i = 0; i < extra; i++) spawnUnit(state, civ.id, 'warrior', q, r);
  }
  if (civ.isHuman) {
    civ.gold += 20;
  }
}

export function createGame(options: NewGameOptions = {}): GameState {
  const seed = options.seed ?? Math.floor(Math.random() * 0x7fffffff);
  const rng = new RNG(seed);
  const civCount = Math.max(2, Math.min(CIVS.length, options.civCount ?? 6));
  const cityStateCount = Math.max(0, Math.min(CITY_STATES.length, options.cityStateCount ?? 6));
  const difficulty = options.difficulty ?? 'prince';
  const gameSpeed = options.gameSpeed ?? 1;
  const mapType = options.mapType ?? 'continents';
  const width = options.width ?? Math.min(78, 34 + civCount * 3 + Math.floor(cityStateCount / 2) * 2);
  const height = options.height ?? Math.min(52, 24 + Math.floor(civCount * 1.4) + Math.floor(cityStateCount / 2));
  const humanCivId = options.humanCiv && CIV_BY_ID[options.humanCiv] ? options.humanCiv : 'rome';
  const turnLimit = options.turnLimit ?? 250;

  const mapResult = generateMap({
    width,
    height,
    seed,
    mapType,
    startCount: civCount + cityStateCount,
  });

  const state: GameState = {
    version: 1,
    seed,
    rngState: (seed ^ 0x9e3779b9) >>> 0,
    turn: 1,
    turnLimit,
    gameSpeed,
    difficulty,
    width,
    height,
    tiles: mapResult.tiles,
    units: [],
    cities: [],
    civs: [],
    religions: [],
    notifications: [],
    nextUnitId: 1,
    nextCityId: 1,
    nextReligionId: 1,
    nextTradeRouteId: 1,
    nextNotificationId: 1,
    humanCiv: 0,
    winner: null,
    worldEra: 'ancient',
    barbarianRage: 0,
    stats: { unitsBuilt: 0, citiesFounded: 0, battlesWon: 0, techsResearched: 0, wondersBuilt: 0 },
  };

  const human = makeCiv(0, humanCivId, true, false);
  state.civs.push(human);
  state.humanCiv = human.id;

  const aiCivIds = rng.shuffle(CIVS.filter((c) => c.id !== humanCivId).map((c) => c.id)).slice(0, civCount - 1);
  for (const civId of aiCivIds) {
    state.civs.push(makeCiv(state.civs.length, civId, false, false));
  }
  const csIds = rng.shuffle(CITY_STATES.map((c) => c.id)).slice(0, cityStateCount);
  for (const csId of csIds) {
    const def = CITY_STATE_BY_ID[csId];
    state.civs.push(makeCiv(state.civs.length, csId, false, true, def?.type));
  }

  const starts = mapResult.starts;
  let startIndex = 0;
  for (const civ of state.civs) {
    if (!civ.isCityState) {
      const start = starts[startIndex++] ?? starts[0] ?? { q: 0, r: 0 };
      startingUnits(state, civ, start.q, start.r, difficulty);
    }
  }
  for (const civ of state.civs) {
    if (!civ.isCityState) continue;
    const start = starts[startIndex++] ?? starts[0] ?? { q: 0, r: 0 };
    const tile = getTile(state, start.q, start.r);
    if (!tile) continue;
    const def = CITY_STATE_BY_ID[civ.civ];
    makeCity(state, civ, tile, def?.name ?? civ.civ, { capital: true, pop: 3, cityState: true });
    spawnUnit(state, civ.id, 'warrior', tile.q, tile.r);
    spawnUnit(state, civ.id, 'warrior', tile.q, tile.r);
    spawnUnit(state, civ.id, 'builder', tile.q, tile.r);
  }

  // Everyone can see their starting surroundings.
  for (const civ of state.civs) computeVisibility(state, civ.id);
  // First contact requires actually seeing their units or cities, not just proximity.
  for (const civ of state.civs) meetVisibleCivs(state, civ);
  // City-states and majors meet only when actually visible to each other.
  for (const cs of state.civs.filter((c) => c.isCityState)) meetVisibleCivs(state, cs);
  for (const major of state.civs.filter((c) => !c.isCityState)) meetVisibleCivs(state, major);

  const humanDef = CIV_BY_ID[human.civ];
  state.notifications.push({
    id: state.nextNotificationId++, turn: 1, civ: human.id,
    text: `Welcome, ${humanDef?.leader ?? 'leader'}. Settle your capital and begin your journey.`,
    type: 'info',
  });
  state.notifications.push({
    id: state.nextNotificationId++, turn: 1, civ: human.id,
    text: 'Select your Settler and found your first city. Research and production can be chosen in the city and technology panels.',
    type: 'info',
  });

  return state;
}

export function newGame(options: NewGameOptions = {}): GameState {
  return createGame(options);
}

export function civDef(civ: Civ) {
  return CIV_BY_ID[civ.civ];
}

export function cityStateDef(civ: Civ) {
  return CITY_STATE_BY_ID[civ.civ];
}

export function humanCiv(state: GameState): Civ | undefined {
  return getCiv(state, state.humanCiv);
}

export function civDisplayName(civ: Civ): string {
  if (civ.isCityState) return CITY_STATE_BY_ID[civ.civ]?.name ?? civ.civ;
  return CIV_BY_ID[civ.civ]?.name ?? civ.civ;
}

export function turnLimitForSpeed(speed: number): number {
  return Math.round(250 / Math.max(0.25, speed));
}
