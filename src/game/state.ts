import type { City, Civ, GameState, GreatPersonClass, NewGameOptions, Terrain, Tile } from './types';
import { emptyYields, GREAT_PERSON_CLASSES, inferMapSize, tileKey, updateRoadTerritoryTier, VICTORY_TYPES } from './types';
import { CIVS, CIV_BY_ID } from './data/civs';
import { CITY_STATE_BY_ID, cityStatesForGame, cityStatesForMatch, DIFFICULTY_BY_ID } from './data/cityStates';
import { generateMap } from './mapgen';
import { RNG } from './rng';
import { getCiv, getTile, hasTech, isImpassable, isLand, tileNeighbors } from './map';
import { hexDistance } from './hex';
import { spawnUnit } from './spawn';
import { computeVisibility } from './map';
import { meetVisibleCivs } from './diplomacy';
import { addBuildingToCity, claimInitialCityTiles } from './cities';
import { gameSpeedCostMultiplier, gameSpeedTurnLimit, normalizeGameSpeed } from './speed';
import { initializeBarbarianOutposts } from './ai';
import { ALL_CONTENT_PACKS } from './ruleset';
import { countClimateFeatures } from './climate';
import { USER_MOD_IDS } from './userMods';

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
  leaderVariantId?: string,
): Civ {
  const def = CIV_BY_ID[civId];
  const leaderVariant = def?.alternateLeaders?.find((entry) => entry.id === leaderVariantId);
  const cs = CITY_STATE_BY_ID[civId];
  return {
    id,
    civ: civId,
    leader: leaderVariant?.leader ?? def?.leader ?? cs?.name ?? civId,
    leaderVariantId: leaderVariant?.id,
    color: def?.color ?? cs?.color ?? '#888888',
    color2: def?.color2 ?? '#ffffff',
    isHuman,
    isCityState,
    cityStateType: csType,
    cityStateHasHadSuzerain: false,
    alive: true,
    gold: isCityState ? 50 : 10,
    faith: 0,
    techs: civId === 'maori' ? ['sailing', 'shipbuilding'] : [],
    futureTechCompletions: 0,
    civics: [],
    futureCivicCompletions: 0,
    governorTitles: 0,
    governors: [],
    diplomaticFavor: 0,
    diplomaticVictoryPoints: 0,
    strategicStockpile: {},
    researching: null,
    researchProgress: 0,
    scienceOverflow: 0,
    techProgress: {},
    civic: null,
    civicProgress: 0,
    cultureOverflow: 0,
    civicProgressMap: {},
    // Phoenician Writing Eureka is present from turn one, as in Gathering Storm.
    boosts: civId === 'phoenicia' ? { writing: true } : {},
    inspirations: {},
    era: 'ancient',
    eraScore: 0,
    age: 'normal',
    ageTurns: 0,
    ageStartCityCount: 1,
    goldenAgesEntered: 0,
    darkAgesEntered: 0,
    government: null,
    governmentAdoptions: {},
    governmentTenureTurns: {},
    governmentHistory: [],
    anarchyTurnsRemaining: 0,
    freePolicyChangeAvailable: false,
    policies: [],
    pantheon: null,
    religion: null,
    // Envoys are earned through Influence Points, civics, and first contact;
    // majors do not begin with an unassigned free Envoy.
    envoys: 0,
    influencePoints: 0,
    envoysSent: {},
    greatPeoplePoints: emptyGreatPeoplePoints(),
    greatPeopleRecruited: [],
    greatPeopleActivated: [],
    greatPeoplePassed: [],
    spies: [],
    tradeRoutes: [],
    tourism: 0,
    tourismPressure: {},
    cultureLifetime: 0,
    civicCultureAppliedLifetime: 0,
    civicBoostCultureLifetime: 0,
    greatWorks: 0,
    greatWorkWritings: 0,
    greatWorkArts: 0,
    greatWorkMusic: 0,
    relics: 0,
    bonusMods: {},
    bonusTourism: 0,
    explored: {},
    visible: {},
    diplomacy: {},
    score: 0,
    flags: {},
    spaceship: {
      satellite: false, moon: false, mars: false,
      exoplanetLaunched: false, lightYears: 0, lagrangeStations: 0, terrestrialStations: 0,
    },
    atWarWith: [],
  };
}

function makeCity(
  state: GameState,
  civ: Civ,
  tile: Tile,
  name: string,
  opts: { capital?: boolean; pop?: number; cityState?: boolean; cityStateWalls?: boolean } = {},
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
    urbanDefenseHp: hasTech(civ, 'steel') ? 400 : undefined,
    cityAttackUsed: false,
    isCapital: opts.capital ?? false,
    originalOwner: civ.id,
    originalCapital: opts.capital ?? false,
    loyalty: 100,
    loyaltyPerTurn: 0,
    foundedTurn: state.turn,
    focus: 'balanced',
    cultureStored: 0,
    cultureThreshold: 10 * gameSpeedCostMultiplier(state.gameSpeed),
    culturePlotsAcquired: 0,
    religion: null,
    pressure: { atheism: 50 },
    lastYields: emptyYields(),
    foodSurplus: 0,
    turnsToGrow: 0,
    tradingPostOwners: civ.civ === 'rome' ? [civ.id] : [],
  };
  state.cities.push(city);
  tile.owner = civ.id;
  updateRoadTerritoryTier(tile, civ.civ === 'persia');
  tile.cityId = city.id;
  tile.goodyHut = false;
  tile.barbCamp = false;
  claimInitialCityTiles(state, city);
  if (opts.capital && !opts.cityState) addBuildingToCity(state, city, 'palace');
  if (civ.civ === 'rome' && civ.leader === 'Trajan') city.buildings.push('monument');
  if (opts.cityState) {
    addBuildingToCity(state, city, 'monument');
    if (opts.cityStateWalls) {
      addBuildingToCity(state, city, 'walls');
      city.hp = 220;
    }
    city.pop = opts.pop ?? 3;
  }
  city.pressure.atheism = city.pop * 50;
  return city;
}

function startingUnits(state: GameState, civ: Civ, q: number, r: number, difficultyId: string, reservedStarts: ReadonlySet<string>): void {
  const diff = DIFFICULTY_BY_ID[difficultyId] ?? DIFFICULTY_BY_ID['prince'];
  const kupeOceanStart = civ.civ === 'maori'
    ? state.tiles.filter((tile) => tile.terrain === 'ocean' &&
      state.tiles.some((land) => land.terrain !== 'ocean' && land.terrain !== 'coast' &&
        hexDistance(tile.q, tile.r, land.q, land.r) <= 2))
      .sort((a, b) => hexDistance(a.q, a.r, q, r) - hexDistance(b.q, b.r, q, r))[0]
    : undefined;
  civ.startPosition = { q: kupeOceanStart?.q ?? q, r: kupeOceanStart?.r ?? r };
  spawnUnit(state, civ.id, 'settler', kupeOceanStart?.q ?? q, kupeOceanStart?.r ?? r);
  const warriorCount = civ.isHuman ? 1 : diff.aiStartingWarriors;
  // Civ VI replaces the free starting Warrior for these two civilizations.
  // Other early unique melee units (for example Babylon's Sabum Kibittum)
  // are separate buildable units and do not replace the starting Warrior.
  const startingWarrior = civ.civ === 'aztec' ? 'eagleWarrior' : civ.civ === 'gaul' ? 'gaesatae' : 'warrior';
  const available = (tile: Tile) => isLand(tile) && !isImpassable(tile) &&
    !reservedStarts.has(tileKey(tile.q, tile.r)) &&
    !state.units.some((unit) => unit.q === tile.q && unit.r === tile.r);
  const start = getTile(state, q, r);
  for (let i = 0; i < warriorCount; i++) {
    const target = (start && tileNeighbors(state, start).find(available)) ??
      state.tiles.filter(available).sort((a, b) => hexDistance(q, r, a.q, a.r) - hexDistance(q, r, b.q, b.r))[0];
    if (target) spawnUnit(state, civ.id, startingWarrior, target.q, target.r);
  }
  if (civ.isHuman) {
    civ.gold += 20;
  }
}

export function createGame(options: NewGameOptions = {}): GameState {
  const seed = options.seed ?? Math.floor(Math.random() * 0x7fffffff);
  const rng = new RNG(seed);
  const requestedCivCount = Math.max(2, Math.min(CIVS.length, options.civCount ?? 8));
  const difficulty = options.difficulty ?? 'prince';
  const gameSpeed = normalizeGameSpeed(options.gameSpeed ?? 'standard');
  const ruleset = options.ruleset ?? 'base';
  // Individual civilization/content packs are always included. The selected
  // ruleset independently controls expansion mechanics.
  const enabledContentPacks = [...ALL_CONTENT_PACKS];
  const enabledModIds = [...new Set(options.enabledModIds ?? [])].filter((id) => USER_MOD_IDS.includes(id));
  const cityStatePool = cityStatesForGame(ruleset, enabledContentPacks);
  const cityStateCount = Math.max(0, Math.min(cityStatePool.length, options.cityStateCount ?? 12));
  const mapType = options.mapType ?? 'continents';
  const primaryHumanRequest = options.humanCiv === 'random' || options.humanCiv && CIV_BY_ID[options.humanCiv]
    ? options.humanCiv : 'rome';
  const humanRequests = options.spectator ? [] : [primaryHumanRequest, ...(options.humanCivs ?? [])
    .filter((id, index) => !(index === 0 && id === primaryHumanRequest))].slice(0, 8);
  const requestedAiCivs = options.aiCivs ?? [];
  const reservedAiCivs = new Set(requestedAiCivs.filter((id) => id !== 'random' && !!CIV_BY_ID[id]));
  const reservedHumanCivs = new Set(humanRequests.filter((id) => id !== 'random' && !!CIV_BY_ID[id]));
  const humanSlots: { civId: string; leaderVariant?: string }[] = [];
  const humanCivIds: string[] = [];
  for (let index = 0; index < humanRequests.length; index++) {
    const request = humanRequests[index];
    let civId: string | undefined;
    if (request === 'random') {
      const available = CIVS.filter((civ) => !humanCivIds.includes(civ.id) && !reservedHumanCivs.has(civ.id) &&
        !reservedAiCivs.has(civ.id));
      if (available.length) civId = rng.pick(available).id;
    } else if (CIV_BY_ID[request] && !humanCivIds.includes(request)) civId = request;
    if (!civId) continue;
    humanCivIds.push(civId);
    humanSlots.push({ civId, leaderVariant: index === 0 ? options.humanLeaderVariantId : options.humanLeaderVariantIds?.[index] });
  }
  if (!humanCivIds.length && !options.spectator) humanCivIds.push('rome');
  const civCount = Math.max(requestedCivCount, humanCivIds.length);
  const width = options.width ?? Math.min(78, 34 + civCount * 3 + Math.floor(cityStateCount / 2) * 2);
  const height = options.height ?? Math.min(52, 24 + Math.floor(civCount * 1.4) + Math.floor(cityStateCount / 2));
  const aiSlots = civCount - humanCivIds.length;
  for (const humanId of humanCivIds) reservedAiCivs.delete(humanId);
  const randomAiPool = rng.shuffle(CIVS.filter((civ) => !humanCivIds.includes(civ.id) && !reservedAiCivs.has(civ.id)));
  const aiCivIds: string[] = [];
  for (const request of requestedAiCivs.slice(0, aiSlots)) {
    if (request === 'random') {
      const candidate = randomAiPool.pop();
      if (candidate) aiCivIds.push(candidate.id);
    } else if (CIV_BY_ID[request] && !humanCivIds.includes(request) && !aiCivIds.includes(request)) {
      aiCivIds.push(request);
    }
  }
  while (aiCivIds.length < aiSlots) {
    const candidate = randomAiPool.pop();
    if (!candidate) break;
    aiCivIds.push(candidate.id);
  }
  const humanLeaderVariantByCiv = new Map<string, string>();
  const usedLeaderVariantIdsForHumans = new Set(humanSlots.flatMap(({ civId, leaderVariant }) =>
    leaderVariant && leaderVariant !== 'random' && CIV_BY_ID[civId]?.alternateLeaders?.some((leader) => leader.id === leaderVariant)
      ? [leaderVariant] : []));
  for (const { civId, leaderVariant: requestedLeader } of humanSlots) {
    const alternateLeaders = CIV_BY_ID[civId]?.alternateLeaders ?? [];
    if (requestedLeader === 'random') {
      const randomLeaderChoices: (string | undefined)[] = [undefined, ...alternateLeaders
        .filter((leader) => !usedLeaderVariantIdsForHumans.has(leader.id)).map((leader) => leader.id)];
      const chosenLeader = rng.pick(randomLeaderChoices);
      if (chosenLeader) {
        humanLeaderVariantByCiv.set(civId, chosenLeader);
        usedLeaderVariantIdsForHumans.add(chosenLeader);
      }
    } else if (alternateLeaders.some((leader) => leader.id === requestedLeader) && requestedLeader) {
      humanLeaderVariantByCiv.set(civId, requestedLeader);
      usedLeaderVariantIdsForHumans.add(requestedLeader);
    }
  }
  // Alternate leader selection must happen before map generation so persona-
  // specific start biases can affect both human and AI starting locations.
  const usedLeaderVariantIds = new Set(humanLeaderVariantByCiv.values());
  const leaderVariantByCiv = new Map<string, string>(humanLeaderVariantByCiv);
  for (const civId of aiCivIds) {
    const alternateLeaders = (CIV_BY_ID[civId]?.alternateLeaders ?? [])
      .filter((leader) => !usedLeaderVariantIds.has(leader.id));
    const leaderVariantId = alternateLeaders.length && rng.chance(0.5) ? rng.pick(alternateLeaders).id : undefined;
    if (leaderVariantId) {
      usedLeaderVariantIds.add(leaderVariantId);
      leaderVariantByCiv.set(civId, leaderVariantId);
    }
  }
  const majorCivIds = [...humanCivIds, ...aiCivIds];
  const majorStartBiases = majorCivIds.map((civId) => CIV_BY_ID[civId]?.startBias ?? []);
  const majorStartBiasHills = majorCivIds.map((civId) => CIV_BY_ID[civId]?.startBiasHills ?? false);
  const majorStartBiasHillTerrains = majorCivIds.map((civId) => CIV_BY_ID[civId]?.startBiasHillTerrains ?? []);
  const majorStartBiasMountainTier2Terrains = majorCivIds.map((civId) => CIV_BY_ID[civId]?.startBiasMountainTier2Terrains ?? []);
  const majorStartBiasMountainTier3Terrains = majorCivIds.map((civId) =>
    civId === 'america' && leaderVariantByCiv.get(civId) === 'teddyBullMoose' ? ['grassland', 'plains'] as Terrain[] : []);
  const majorStartBiasMountainTier5Terrains = majorCivIds.map((civId) =>
    civId === 'america' && leaderVariantByCiv.get(civId) === 'teddyBullMoose'
      ? ['desert', 'tundra'] as Terrain[] : CIV_BY_ID[civId]?.startBiasMountainTier5Terrains ?? []);
  const majorStartBiasTier3Terrains = majorCivIds.map((civId) => CIV_BY_ID[civId]?.startBiasTier3Terrains ?? []);
  const majorStartBiasTier3HillTerrains = majorCivIds.map((civId) => CIV_BY_ID[civId]?.startBiasTier3HillTerrains ?? []);
  const majorStartBiasRivers = majorCivIds.map((civId) => CIV_BY_ID[civId]?.startBiasRivers ?? false);
  const majorStartBiasTier3Rivers = majorCivIds.map((civId) => CIV_BY_ID[civId]?.startBiasTier3Rivers ?? false);
  const majorStartBiasMountains = majorCivIds.map((civId) => CIV_BY_ID[civId]?.startBiasMountains ?? false);
  const majorStartBiasResources = majorCivIds.map((civId) => CIV_BY_ID[civId]?.startBiasResources ?? []);
  const majorStartBiasFeatures = majorCivIds.map((civId) => CIV_BY_ID[civId]?.startBiasFeatures ?? []);
  const turnLimit = options.turnLimit ?? gameSpeedTurnLimit(gameSpeed);

  const mapResult = generateMap({
    width,
    height,
    seed,
    mapType,
    ruleset,
    enabledContentPacks,
    startCount: civCount + cityStateCount,
    majorCivIds,
    majorLeaderVariantIds: majorCivIds.map((civId) => leaderVariantByCiv.get(civId)),
    startBiases: majorStartBiases,
    startBiasHills: majorStartBiasHills,
    startBiasHillTerrains: majorStartBiasHillTerrains,
    startBiasMountainTier2Terrains: majorStartBiasMountainTier2Terrains,
    startBiasMountainTier3Terrains: majorStartBiasMountainTier3Terrains,
    startBiasMountainTier5Terrains: majorStartBiasMountainTier5Terrains,
    startBiasTier3Terrains: majorStartBiasTier3Terrains,
    startBiasTier3HillTerrains: majorStartBiasTier3HillTerrains,
    startBiasRivers: majorStartBiasRivers,
    startBiasTier3Rivers: majorStartBiasTier3Rivers,
    startBiasMountains: majorStartBiasMountains,
    startBiasResources: majorStartBiasResources,
    startBiasFeatures: majorStartBiasFeatures,
    naturalWonderCount: options.naturalWonderCount,
  });

  const state: GameState = {
    version: 1,
    seed,
    rngState: (seed ^ 0x9e3779b9) >>> 0,
    turn: 1,
    turnLimit,
    gameSpeed,
    disasterIntensity: options.disasterIntensity ?? 2,
    ruleset,
    enabledContentPacks,
    enabledModIds,
    difficulty,
    width,
    height,
    mapSize: options.mapSize ?? inferMapSize(width, height),
    tiles: mapResult.tiles,
    units: [],
    cities: [],
    civs: [],
    religions: [],
    greatWorks: [],
    luxuryResourceDeals: [],
    notifications: [],
    nextUnitId: 1,
    nextCityId: 1,
    nextReligionId: 1,
    nextNationalParkId: 1,
    nextTradeRouteId: 1,
    nextNotificationId: 1,
    humanCiv: 0,
    humanCivOrder: [],
    spectator: !!options.spectator,
    spectatorViewAll: false,
    spectatorAutoTurnSeconds: options.spectatorAutoTurnSeconds ?? 5,
    winner: null,
    victoryTypes: [...new Set(options.victoryTypes ?? VICTORY_TYPES)]
      .filter((type) => type !== 'diplomatic' || ruleset === 'gatheringStorm'),
    greatPeopleOffers: {},
    defeated: false,
    worldEra: 'ancient',
    worldEraTurnsElapsed: 0,
    worldEraCountdown: null,
    climatePhase: 0,
    climateChangePoints: 0,
    barbarianRage: 0,
    stats: { unitsBuilt: 0, citiesFounded: 0, battlesWon: 0, techsResearched: 0, wondersBuilt: 0 },
  };
  state.climateRemovableFeatureTotal = countClimateFeatures(state);
  state.climateFeaturesCleared = 0;

  for (const civId of humanCivIds) {
    const playerCiv = makeCiv(state.civs.length, civId, true, false, undefined, leaderVariantByCiv.get(civId));
    state.civs.push(playerCiv);
    state.humanCivOrder!.push(playerCiv.id);
  }
  for (const civId of aiCivIds) {
    state.civs.push(makeCiv(state.civs.length, civId, false, false, undefined, leaderVariantByCiv.get(civId)));
  }
  state.humanCiv = options.spectator
    ? state.civs.find((civ) => !civ.isCityState)?.id ?? 0
    : state.humanCivOrder![0] ?? state.civs[0]?.id ?? 0;
  const matchCityStatePool = cityStatesForMatch(ruleset, enabledContentPacks, new Set(majorCivIds));
  const csIds = rng.shuffle(matchCityStatePool.map((c) => c.id)).slice(0, Math.min(cityStateCount, matchCityStatePool.length));
  for (const csId of csIds) {
    const def = CITY_STATE_BY_ID[csId];
    state.civs.push(makeCiv(state.civs.length, csId, false, true, def?.type));
  }

  const starts = mapResult.starts;
  const reservedStarts = new Set(starts.map((start) => tileKey(start.q, start.r)));
  let startIndex = 0;
  for (const civ of state.civs) {
    if (!civ.isCityState) {
      const start = starts[startIndex++] ?? starts[0] ?? { q: 0, r: 0 };
      startingUnits(state, civ, start.q, start.r, difficulty, reservedStarts);
    }
  }
  for (const civ of state.civs) {
    if (!civ.isCityState) continue;
    const start = starts[startIndex++] ?? starts[0] ?? { q: 0, r: 0 };
    const tile = getTile(state, start.q, start.r);
    if (!tile) continue;
    const def = CITY_STATE_BY_ID[civ.civ];
    makeCity(state, civ, tile, def?.name ?? civ.civ, {
      capital: true,
      pop: 3,
      cityState: true,
      cityStateWalls: difficulty === 'immortal' || difficulty === 'deity',
    });
    spawnUnit(state, civ.id, 'warrior', tile.q, tile.r);
    spawnUnit(state, civ.id, 'warrior', tile.q, tile.r);
    spawnUnit(state, civ.id, 'builder', tile.q, tile.r);
  }

  initializeBarbarianOutposts(state);

  // Everyone can see their starting surroundings.
  for (const civ of state.civs) computeVisibility(state, civ.id);
  // First contact requires actually seeing their units or cities, not just proximity.
  for (const civ of state.civs) meetVisibleCivs(state, civ);
  // City-states and majors meet only when actually visible to each other.
  for (const cs of state.civs.filter((c) => c.isCityState)) meetVisibleCivs(state, cs);
  for (const major of state.civs.filter((c) => !c.isCityState)) meetVisibleCivs(state, major);

  const human = state.spectator ? undefined : state.civs[state.humanCiv];
  if (human) {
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
  }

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

export function turnLimitForSpeed(speed: number | import('./types').GameSpeedId): number {
  return gameSpeedTurnLimit(speed);
}
