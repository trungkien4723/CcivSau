import { hasActivePolicy } from './government';
import type { City, Civ, GameState } from './types';
import { updateRoadTerritoryTier } from './types';
import { cityStats } from './yields';
import { cityHasGarrisonedMilitaryUnit } from './cityRules';
import { hexDistance } from './hex';
import { spawnUnit } from './spawn';
import { captureCity, removeFeitoria } from './cities';
import { civMods } from './mods';
import { governorForCity, hasEstablishedGovernor, hasGovernorPromotion, hasIbrahimForeignCapitalPromotion } from './governors';
import { hasActiveAlliance } from './alliances';
import { goldenAgeDedicationApplies } from './dedications';
import { transferStoredRelicOwnership } from './religion';
import { UNIT_BY_ID } from './data/units';
import { DISTRICT_BY_ID } from './data/districts';
import { IMPROVEMENT_BY_ID } from './data/terrain';
import { gameHasExpansion } from './ruleset';

const LOYALTY_PRESSURE_RADIUS = 9;
const MAX_LOYALTY_CHANGE = 20;

function agePressureFactor(civ: Civ): number {
  if (civ.age === 'golden' || civ.age === 'heroic') return 1.5;
  if (civ.age === 'dark') return 0.5;
  return 1;
}

function citizensExertedBy(civ: Civ, source: City, target: City): number {
  const distance = hexDistance(source.q, source.r, target.q, target.r);
  if (distance > LOYALTY_PRESSURE_RADIUS) return 0;
  // A Capital's extra citizen pressure is unaffected by the civilization's Age.
  // Bread and Circuses adds one citizen-equivalent of pressure per citizen.
  const breadAndCircuses = source.production[0]?.kind === 'project' && source.production[0].id === 'breadAndCircuses' ? 1 : 0;
  const basePerCitizen = agePressureFactor(civ) + breadAndCircuses + (source.isCapital ? 1 : 0);
  const distanceFactor = Math.floor(256 - 25.6 * distance) / 256;
  return source.pop * basePerCitizen * distanceFactor;
}

function citizenPressureByCivilization(state: GameState, target: City): Map<number, number> {
  const pressure = new Map<number, number>();
  for (const source of state.cities) {
    const civ = state.civs.find((entry) => entry.id === source.owner);
    // City-States exert no pressure on foreign cities, but their citizens still
    // count as domestic pressure in their own city.
    if (!civ || !civ.alive || civ.isCityState && source.owner !== target.owner) continue;
    if (source.owner !== target.owner && hasIbrahimForeignCapitalPromotion(state, target.owner, source.owner, 'grandVizier')) continue;
    const alliance = civ.diplomacy[target.owner];
    if (civ.id !== target.owner && hasActiveAlliance(alliance, 'cultural')) continue;
    pressure.set(civ.id, (pressure.get(civ.id) ?? 0) + citizensExertedBy(civ, source, target));
  }
  return pressure;
}

/** Eleanor's housed Great Works each apply a flat one-point Loyalty loss to foreign cities within 9 tiles. */
function eleanorGreatWorkInfluence(state: GameState, target: City): Map<number, number> {
  const influence = new Map<number, number>();
  if (!gameHasExpansion(state, 'riseAndFall')) return influence;
  const citiesById = new Map(state.cities.map((city) => [city.id, city]));
  for (const work of state.greatWorks ?? []) {
    if (work.cityId === undefined) continue;
    const source = citiesById.get(work.cityId);
    const owner = source && state.civs.find((civ) => civ.id === source.owner);
    if (!source || !owner?.alive || owner.isCityState || owner.leaderVariantId !== 'eleanorAquitaine' ||
        owner.id === target.owner || hexDistance(source.q, source.r, target.q, target.r) > LOYALTY_PRESSURE_RADIUS) continue;
    influence.set(owner.id, (influence.get(owner.id) ?? 0) + 1);
  }
  return influence;
}

/** The leader whose civilization exerts the greatest foreign influence when a city revolts. */
function strongestForeignLoyaltyInfluence(state: GameState, target: City): Civ | undefined {
  const pressure = citizenPressureByCivilization(state, target);
  const courtInfluence = eleanorGreatWorkInfluence(state, target);
  for (const mapuche of mapucheToquiInfluencers(state, target)) {
    pressure.set(mapuche.id, (pressure.get(mapuche.id) ?? 0) + 4);
  }
  const candidates = state.civs.filter((civ) => civ.alive && !civ.isCityState && civ.id !== target.owner);
  const scores = candidates.map((civ) => ({
    civ,
    value: (pressure.get(civ.id) ?? 0) + (courtInfluence.get(civ.id) ?? 0),
  })).sort((a, b) => b.value - a.value || a.civ.id - b.civ.id);
  if (!scores[0] || scores[0].value <= 0 || scores[0].value === scores[1]?.value) return undefined;
  return scores[0].civ;
}

function mapucheToquiInfluencers(state: GameState, target: City): Civ[] {
  return state.civs.filter((civ) => civ.alive && !civ.isCityState && civ.civ === 'mapuche' &&
    state.cities.some((governorCity) => governorCity.owner === civ.id &&
      governorForCity(state, governorCity.id)?.civ.id === civ.id &&
      hasEstablishedGovernor(state, governorCity.id) &&
      hexDistance(governorCity.q, governorCity.r, target.q, target.r) <= 9));
}

function pressureLoyaltyDelta(friendly: number, foreign: number): number {
  if (friendly === foreign) return 0;
  const stronger = Math.max(friendly, foreign);
  const weaker = Math.min(friendly, foreign);
  const ratio = weaker === 0 ? 3 : Math.min(3, stronger / weaker);
  // GS interpolates from neutral pressure (1:1 => 0) to a 3:1 ratio (+/-20),
  // quantizing the ratio fraction to the engine's 1/256 fixed-point steps.
  const fraction = Math.floor(((ratio - 1) / 2) * 256) / 256;
  return Math.sign(friendly - foreign) * fraction * MAX_LOYALTY_CHANGE;
}

function amenityLoyalty(state: GameState, city: City): number {
  const stats = cityStats(state, city);
  const surplus = stats.amenities - stats.amenitiesNeeded;
  const happyThreshold = gameHasExpansion(state, 'gatheringStorm') ? 3 : 1;
  const ecstaticThreshold = gameHasExpansion(state, 'gatheringStorm') ? 5 : 3;
  if (surplus >= ecstaticThreshold) return 6;
  if (surplus >= happyThreshold) return 3;
  if (surplus <= -3) return -6;
  if (surplus <= -1) return -3;
  return 0;
}

/** Gathering Storm city citizen pressure and non-pressure Loyalty modifiers. */
export function loyaltyPerTurn(state: GameState, city: City): number {
  const owner = state.civs.find((civ) => civ.id === city.owner);
  if (!owner) return 0;
  const pressures = citizenPressureByCivilization(state, city);
  const friendlyPressure = pressures.get(owner.id) ?? 0;
  const foreignPressure = [...pressures].reduce((sum, [civId, pressure]) => civId === owner.id ? sum : sum + pressure, 0);

  let result = pressureLoyaltyDelta(friendlyPressure, foreignPressure);
  const courtInfluence = eleanorGreatWorkInfluence(state, city);
  result -= [...courtInfluence.values()].reduce((sum, amount) => sum + amount, 0);
  const currentCapital = state.cities.find((candidate) => candidate.owner === owner.id && candidate.isCapital);
  const capitalTile = currentCapital && state.tiles.find((tile) => tile.q === currentCapital.q && tile.r === currentCapital.r);
  const cityTile = state.tiles.find((tile) => tile.q === city.q && tile.r === city.r);
  if (capitalTile && cityTile && cityTile.continent !== capitalTile.continent &&
      goldenAgeDedicationApplies(owner, 'hicSuntDracones')) result += 2;
  if (owner.civ === 'england' && gameHasExpansion(state, 'riseAndFall') && capitalTile && cityTile &&
      cityTile.continent !== capitalTile.continent && state.tiles.some((tile) => tile.cityId === city.id &&
        tile.district?.type === 'royalDockyard' && tile.district.complete && !tile.district.pillaged)) result += 4;
  if (owner.civ === 'america' && owner.leaderVariantId === 'abrahamLincoln' && gameHasExpansion(state, 'riseAndFall')) {
    result += state.tiles.filter((tile) => tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged &&
      (tile.district.type === 'industrialZone' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'industrialZone')).length * 3;
    result -= state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === owner.id &&
      tile.improvement === 'plantation' && !tile.improvementPillaged).length * 2;
  }
  const originalSpanishCapital = owner.civ === 'spain'
    ? state.cities.find((candidate) => candidate.originalOwner === owner.id && candidate.originalCapital)
    : undefined;
  const originalSpanishCapitalTile = originalSpanishCapital
    ? state.tiles.find((tile) => tile.q === originalSpanishCapital.q && tile.r === originalSpanishCapital.r)
    : undefined;
  if (owner.civ === 'spain' && gameHasExpansion(state, 'riseAndFall') && originalSpanishCapitalTile && cityTile &&
      cityTile.continent !== originalSpanishCapitalTile.continent &&
      state.tiles.some((tile) => tile.improvement === 'mission' && !tile.improvementPillaged &&
        hexDistance(tile.q, tile.r, cityTile.q, cityTile.r) === 1 && tile.cityId !== undefined &&
        state.cities.find((candidate) => candidate.id === tile.cityId)?.owner === owner.id)) result += 2;
  if (state.tiles.some((tile) => tile.cityId === city.id && tile.district?.type === 'governmentPlaza' &&
      tile.district.complete && !tile.district.pillaged)) result += 8;
  const hasMonument = city.buildings.includes('monument') && !city.pillagedBuildings?.includes('monument') ||
    state.tiles.some((tile) => tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged &&
      tile.district.buildings.includes('monument') && !tile.district.pillagedBuildings?.includes('monument'));
  if (hasMonument) result += 1;
  if (governorForCity(state, city.id)?.civ.id === owner.id) result += 8;
  for (const mapuche of mapucheToquiInfluencers(state, city)) result += mapuche.id === owner.id ? 4 : -4;
  const audienceChamber = state.cities.some((ownedCity) => ownedCity.owner === owner.id &&
    (ownedCity.buildings.includes('audienceChamber') && !ownedCity.pillagedBuildings?.includes('audienceChamber') ||
      state.tiles.some((tile) => tile.cityId === ownedCity.id && tile.district?.complete && !tile.district.pillaged &&
        tile.district.buildings.includes('audienceChamber') && !tile.district.pillagedBuildings?.includes('audienceChamber'))));
  if (audienceChamber && !governorForCity(state, city.id)) result -= 2;
  for (const governorCity of state.cities) {
    if (governorCity.owner === owner.id || hexDistance(governorCity.q, governorCity.r, city.q, city.r) > 9) continue;
    if (hasGovernorPromotion(state, governorCity.id, 'amani', 'emissary')) result -= 2;
  }
  if (state.cities.some((governorCity) => governorCity.id !== city.id && governorCity.owner === owner.id &&
      hexDistance(governorCity.q, governorCity.r, city.q, city.r) <= 9 &&
      hasGovernorPromotion(state, governorCity.id, 'victor', 'garrisonCommander'))) result += 4;
  if (state.cities.some((governorCity) => governorCity.id !== city.id && governorCity.owner === owner.id &&
      hexDistance(governorCity.q, governorCity.r, city.q, city.r) <= 9 &&
      hasGovernorPromotion(state, governorCity.id, 'amani', 'prestige'))) result += 2;
  if (governorForCity(state, city.id)?.civ.id === owner.id && hasActivePolicy(owner, 'praetorium')) result += 2;
  const garrison = state.units.find((unit) => unit.owner === city.owner && unit.q === city.q && unit.r === city.r &&
    ((UNIT_BY_ID[unit.type]?.strength ?? 0) > 0 || (UNIT_BY_ID[unit.type]?.rangedStrength ?? 0) > 0 ||
      (UNIT_BY_ID[unit.type]?.bombardStrength ?? 0) > 0));
  if (garrison) {
    result += civMods(state, owner).loyaltyIfGarrisoned ?? 0;
    if (owner.civ === 'zulu') {
      const isCorpsOrArmy = UNIT_BY_ID[garrison.type]?.domain === 'land' && (garrison.formationSize ?? 1) > 1;
      result += isCorpsOrArmy ? 5 : 3;
    }
  }
  const ownerReligion = state.religions.find((religion) => religion.founder === owner.id);
  if (ownerReligion && city.religion !== null) result += city.religion === ownerReligion.id ? 3 : -3;
  result += amenityLoyalty(state, city);
  if (cityStats(state, city).foodSurplus < 0) result -= 4;
  if (city.occupiedBy !== undefined && state.civs.some((civ) => civ.id === city.occupiedBy && civ.alive)) {
    result += cityHasGarrisonedMilitaryUnit(state, city) ? 0 : -5;
  }
  if (owner.civ === 'persia' && owner.leader === 'Cyrus' && city.occupiedBy !== undefined && cityHasGarrisonedMilitaryUnit(state, city)) result += 5;
  if (hasActivePolicy(owner, 'automatedWorkforce')) result -= 5;
  result += city.greatPersonLoyaltyPerTurn ?? 0;
  if (owner.civ === 'ottomans' && city.originalOwner !== owner.id) result += 4;
  if (owner.civ === 'netherlands') {
    for (const route of owner.tradeRoutes) {
      const origin = state.cities.find((candidate) => candidate.id === route.fromCity);
      const destination = state.cities.find((candidate) => candidate.id === route.toCity);
      if (origin?.id === city.id && destination?.owner === owner.id) result += 2;
    }
  }
  if (owner.civ === 'sweden') {
    result += state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === owner.id &&
      tile.improvement === 'openAirMuseum' && !tile.improvementPillaged)
      .reduce((sum, tile) => sum + (IMPROVEMENT_BY_ID.openAirMuseum?.loyaltyPerTurn ?? 0), 0);
  }
  if (owner.isCityState) {
    // City-States have a strong +20 Loyalty baseline, with +1 more for every
    // Envoy sent by any major civilization. External population pressure and
    // direct abilities can still overcome it and create a Free City.
    result += 20 + state.civs.filter((civ) => civ.alive && !civ.isCityState)
      .reduce((sum, civ) => sum + (civ.envoysSent[owner.id] ?? 0), 0);
  }
  return result;
}

/** Approximate turns until a city with a continuing negative Loyalty rate revolts. */
export function loyaltyTurnsToRevolt(state: GameState, city: City): number | undefined {
  const loyalty = city.loyalty ?? 100;
  if (city.owner === -2 || loyalty <= 0) return undefined;
  const perTurn = loyaltyPerTurn(state, city);
  if (perTurn >= 0) return undefined;
  return Math.max(1, Math.ceil(loyalty / -perTurn));
}

function makeFreeCity(state: GameState, city: City, formerOwner: Civ): void {
  transferStoredRelicOwnership(state, city, -2);
  city.owner = -2;
  city.isFreeCity = true;
  city.freeCityIdentity = {};
  delete city.freeCityDefenderId;
  city.loyalty = 100;
  city.loyaltyPerTurn = 0;
  delete city.occupiedBy;
  const formerCityTiles = new Set(state.tiles.filter((tile) => tile.cityId === city.id).map((tile) => `${tile.q},${tile.r}`));
  for (const tile of state.tiles) if (tile.cityId === city.id) {
    tile.owner = -2;
    updateRoadTerritoryTier(tile, false);
    removeFeitoria(tile);
  }
  if (city.isCapital) {
    city.isCapital = false;
    city.buildings = city.buildings.filter((id) => id !== 'palace');
    const nextCapital = state.cities.find((candidate) => candidate.id !== city.id && candidate.owner === formerOwner.id);
    if (nextCapital) {
      nextCapital.isCapital = true;
      if (!nextCapital.buildings.includes('palace')) nextCapital.buildings.push('palace');
    }
  }
  // Military units cannot remain stationed inside the newly hostile city's territory.
  for (const unit of state.units.filter((entry) => entry.owner === formerOwner.id && formerCityTiles.has(`${entry.q},${entry.r}`))) {
    const destination = state.tiles
      .filter((tile) => tile.owner === formerOwner.id && !formerCityTiles.has(`${tile.q},${tile.r}`) &&
        !state.units.some((other) => other.id !== unit.id && other.q === tile.q && other.r === tile.r))
      .sort((a, b) => hexDistance(a.q, a.r, city.q, city.r) - hexDistance(b.q, b.r, city.q, city.r))[0];
    if (destination) {
      unit.q = destination.q;
      unit.r = destination.r;
      unit.moves = 0;
      unit.hasMovedThisTurn = true;
    } else {
      state.units = state.units.filter((entry) => entry.id !== unit.id);
    }
  }
  if (!state.units.some((unit) => unit.id === city.freeCityDefenderId)) {
    const defender = spawnUnit(state, -2, 'warrior', city.q, city.r, { fullMoves: false });
    if (defender) {
      defender.freeCityHomeCityId = city.id;
      city.freeCityDefenderId = defender.id;
    }
  }
  if (formerOwner.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: formerOwner.id,
      text: `${city.name} has revolted and become a Free City.`, type: 'bad', q: city.q, r: city.r,
    });
  }
  if (!state.cities.some((candidate) => candidate.id !== city.id && candidate.owner === formerOwner.id)) {
    formerOwner.alive = false;
    state.units = state.units.filter((unit) => unit.owner !== formerOwner.id);
    if (formerOwner.isCityState) {
      for (const civ of state.civs) {
        delete civ.envoysSent[formerOwner.id];
        if (civ.diplomacy[formerOwner.id]) delete civ.diplomacy[formerOwner.id].cityStateQuest;
      }
    }
    const livingHumanCivs = (state.humanCivOrder ?? [formerOwner.id]).filter((id) => state.civs[id]?.alive);
    if (formerOwner.isHuman && livingHumanCivs.length === 0) {
      state.defeated = true;
      state.defeatReason = 'elimination';
    }
    if (formerOwner.isHuman) {
      state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: formerOwner.id,
        text: 'Your civilization has been eliminated.', type: 'bad',
      });
    }
  }
}

function joinFreeCity(state: GameState, city: City, newOwner: Civ): void {
  captureCity(state, city, newOwner.id, 'loyalty');
  state.units = state.units.filter((unit) => unit.freeCityHomeCityId !== city.id);
  delete city.freeCityDefenderId;
  state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: newOwner.id,
    text: `${city.name} has joined your civilization through Loyalty.`, type: 'city', q: city.q, r: city.r,
  });
}

/** Apply the once-per-turn Loyalty delta after all civilizations have played. */
export function processCityLoyalty(state: GameState): void {
  for (const city of state.cities) {
    if (city.isFreeCity || city.owner === -2) {
      const pressureByCiv = citizenPressureByCivilization(state, city);
      const mapucheInfluencers = mapucheToquiInfluencers(state, city);
      const totalPressure = [...pressureByCiv.values()].reduce((sum, value) => sum + value, 0);
      city.freeCityIdentity ??= {};
      for (const [civId, pressure] of pressureByCiv) {
        const key = String(civId);
        city.freeCityIdentity[key] = (city.freeCityIdentity[key] ?? 0) + pressure;
      }
      // Toqui adds a separate +4 Loyalty toward Mapuche, not four citizens'
      // worth of pressure. Preserve that allegiance in the Free City's
      // accumulated identity as well as its per-turn Loyalty change below.
      for (const mapuche of mapucheInfluencers) {
        const key = String(mapuche.id);
        city.freeCityIdentity[key] = (city.freeCityIdentity[key] ?? 0) + 4;
      }
      // Free Cities recover +10 Loyalty each turn by default; citizen pressure
      // can overcome this and eventually make the city seek a major civilization.
      const delta = 10 + (totalPressure > 0 ? pressureLoyaltyDelta(0, totalPressure) : 0) - mapucheInfluencers.length * 4;
      city.loyaltyPerTurn = delta;
      city.loyalty = Math.max(0, Math.min(100, (city.loyalty ?? 100) + delta));
      if (city.loyalty <= 0) {
        const strongest = state.civs.filter((civ) => civ.alive && !civ.isCityState)
          .sort((a, b) => (city.freeCityIdentity?.[String(b.id)] ?? 0) - (city.freeCityIdentity?.[String(a.id)] ?? 0))[0];
        if (strongest && (city.freeCityIdentity?.[String(strongest.id)] ?? 0) > 0) joinFreeCity(state, city, strongest);
      }
      if (city.isFreeCity && !state.units.some((unit) => unit.id === city.freeCityDefenderId)) {
        const defender = spawnUnit(state, -2, 'warrior', city.q, city.r, { fullMoves: false });
        if (defender) {
          defender.freeCityHomeCityId = city.id;
          city.freeCityDefenderId = defender.id;
        }
      }
      continue;
    }
    if (city.occupiedBy !== undefined && !state.civs.some((civ) => civ.id === city.occupiedBy && civ.alive)) {
      delete city.occupiedBy;
    }
    const owner = state.civs.find((civ) => civ.id === city.owner);
    const protectedByStatue = state.tiles.some((tile) => tile.owner === city.owner && tile.wonder === 'statueOfLiberty' &&
      hexDistance(tile.q, tile.r, city.q, city.r) <= 6);
    const currentCapital = state.cities.find((candidate) => candidate.owner === city.owner && candidate.isCapital);
    const capitalTile = currentCapital && state.tiles.find((tile) => tile.q === currentCapital.q && tile.r === currentCapital.r);
    const cityTile = state.tiles.find((tile) => tile.q === city.q && tile.r === city.r);
    const tokugawaProtected = owner?.civ === 'japan' && owner.leaderVariantId === 'tokugawa' &&
      gameHasExpansion(state, 'riseAndFall') && currentCapital &&
      hexDistance(currentCapital.q, currentCapital.r, city.q, city.r) <= 6;
    const phoenicianCoastalColony = owner?.civ === 'phoenicia' && city.originalOwner === city.owner && cityTile && capitalTile &&
      cityTile.continent === capitalTile.continent && state.tiles.some((tile) => tile.q === city.q && tile.r === city.r &&
        (tile.terrain === 'coast' || tile.terrain === 'lake' || state.tiles.some((neighbor) =>
          hexDistance(neighbor.q, neighbor.r, tile.q, tile.r) === 1 && ['coast', 'lake'].includes(neighbor.terrain))));
    if (protectedByStatue || phoenicianCoastalColony || tokugawaProtected) {
      city.loyalty = 100;
      city.loyaltyPerTurn = 0;
      continue;
    }
    const current = city.loyalty ?? 100;
    const delta = loyaltyPerTurn(state, city);
    city.loyaltyPerTurn = delta;
    city.loyalty = Math.max(0, Math.min(100, current + delta));
    if (current + delta <= 0 && delta < 0 && owner) {
      const strongestInfluence = strongestForeignLoyaltyInfluence(state, city);
      if (strongestInfluence?.leaderVariantId === 'eleanorAquitaine' &&
          (eleanorGreatWorkInfluence(state, city).get(strongestInfluence.id) ?? 0) > 0) {
        joinFreeCity(state, city, strongestInfluence);
      } else {
        makeFreeCity(state, city, owner);
      }
    }
  }
}
