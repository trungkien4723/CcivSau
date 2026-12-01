import { hasActivePolicy } from './government';
import type { City, Civ, GameState } from './types';
import { ERAS } from './types';
import { getCiv, getTile } from './map';
import { gameSpeedCostMultiplier } from './speed';
import { civMods } from './mods';
import { hasActiveAlliance } from './alliances';

const POINTS_PER_AMENITY = 400;
const WAR_DECAY_PER_TURN = 50;
const PEACE_DECAY_PER_TURN = 200;
const PEACE_TREATY_DECAY = 2000;

function eraBase(civ: Civ): number {
  const era = Math.max(0, ERAS.indexOf(civ.era));
  const eraStep = Math.min(4, era);
  // Current direct declarations are Surprise Wars; Civ VI's era table is
  // 16, 25, 34, 43, then 52 points for those wars.
  return 16 + 9 * eraStep;
}

function isGandhi(civ: Civ): boolean {
  return civ.civ === 'india' && civ.leader.toLowerCase() === 'gandhi';
}

function requiredAmenities(city: City): number {
  return Math.floor(Math.max(0, city.pop - 1) / 2);
}

function currentWarWeariness(civ: Civ): number {
  if (civ.warWearinessPointsByOpponent) {
    return Math.max(0, ...Object.values(civ.warWearinessPointsByOpponent));
  }
  return Math.max(0, civ.warWearinessPoints ?? 0);
}

function highestPoolBattle(civ: Civ): { q: number; r: number } | undefined {
  const pools = Object.entries(civ.warWearinessPointsByOpponent ?? {});
  if (!pools.length) return civ.warWearinessPointsByOpponent ? undefined : civ.lastWarWearinessBattle;
  pools.sort((a, b) => Number(b[1]) - Number(a[1]) || Number(a[0]) - Number(b[0]));
  const opponentId = Number(pools[0][0]);
  return civ.warWearinessBattleByOpponent
    ? civ.warWearinessBattleByOpponent[opponentId]
    : civ.lastWarWearinessBattle;
}

function hexDistance(a: { q: number; r: number }, b: { q: number; r: number }): number {
  return (Math.abs(a.q - b.q) + Math.abs(a.q + a.r - b.q - b.r) + Math.abs(a.r - b.r)) / 2;
}

/** Assign accumulated War Weariness to city Amenity losses by GS priority. */
export function updateWarWearinessAmenities(state: GameState, civ: Civ): void {
  const cities = state.cities.filter((city) => city.owner === civ.id);
  for (const city of cities) city.warWearinessAmenities = 0;
  let remaining = Math.floor(currentWarWeariness(civ) / POINTS_PER_AMENITY);
  if (!remaining || !cities.length) return;

  const battle = highestPoolBattle(civ);
  cities.sort((a, b) => {
    const aForeign = a.originalOwner !== civ.id ? 1 : 0;
    const bForeign = b.originalOwner !== civ.id ? 1 : 0;
    if (aForeign !== bForeign) return bForeign - aForeign;
    if (a.pop !== b.pop) return b.pop - a.pop;
    const aDistance = battle ? hexDistance(a, battle) : 0;
    const bDistance = battle ? hexDistance(b, battle) : 0;
    return aDistance - bDistance;
  });

  for (const city of cities) {
    if (remaining <= 0) break;
    const required = requiredAmenities(city);
    const foundedHere = city.originalOwner === civ.id;
    const atWarWithOriginalOwner = !foundedHere && !!civ.diplomacy[city.originalOwner]?.war;
    // Game data sets the over-requirement allowance to 0 for founded cities,
    // 1 for other foreign cities and 3 for a city whose original owner is at war.
    const capMultiplier = atWarWithOriginalOwner ? 4 : foundedHere ? 1 : 2;
    const assigned = Math.min(remaining, required * capMultiplier);
    city.warWearinessAmenities = assigned;
    remaining -= assigned;
  }
}

/** Record one military battle for both major civilizations that are at war. */
export function recordWarWearinessCombat(
  state: GameState,
  attackerId: number,
  defenderId: number,
  target: { q: number; r: number },
  options: { attackerDied?: boolean; defenderDied?: boolean; cityCombat?: boolean } = {},
): void {
  if (attackerId < 0 || defenderId < 0 || attackerId === defenderId) return;
  const attacker = getCiv(state, attackerId);
  const defender = getCiv(state, defenderId);
  if (!attacker?.alive || !defender?.alive || attacker.isCityState || defender.isCityState) return;
  if (!attacker.diplomacy[defenderId]?.war || !defender.diplomacy[attackerId]?.war) return;

  const tile = getTile(state, target.q, target.r);
  const base = gameSpeedCostMultiplier(state.gameSpeed);
  for (const [civ, opponent, died] of [
    [attacker, defender, options.attackerDied],
    [defender, attacker, options.defenderDied],
  ] as const) {
    const ownTerritory = tile?.owner === civ.id;
    const territoryOwner = tile?.owner === undefined ? undefined : getCiv(state, tile.owner);
    const alliedTerritory = !!territoryOwner && !territoryOwner.isCityState &&
      hasActiveAlliance(civ.diplomacy[territoryOwner.id]);
    const locationMultiplier = options.cityCombat || (!ownTerritory && !alliedTerritory) ? 2 : 1;
    const casualtyMultiplier = died ? 3 : 0;
    const leaderMultiplier = isGandhi(opponent) ? 2 : 1;
    const reductionPct = Math.min(100, civMods(state, civ).warWearinessReductionPct ?? 0);
    const immuneToHomeCombatWeariness = ownTerritory && hasActivePolicy(civ, 'defenseOfMotherland');
    const points = immuneToHomeCombatWeariness ? 0
      : Math.round(eraBase(civ) * (locationMultiplier + casualtyMultiplier) * leaderMultiplier * base * (1 - reductionPct / 100));
    if (!civ.warWearinessPointsByOpponent) {
      civ.warWearinessPointsByOpponent = {};
      if ((civ.warWearinessPoints ?? 0) > 0) {
        civ.warWearinessPointsByOpponent[opponent.id] = civ.warWearinessPoints!;
      }
    }
    civ.warWearinessPointsByOpponent[opponent.id] =
      Math.max(0, civ.warWearinessPointsByOpponent[opponent.id] ?? 0) + points;
    civ.warWearinessPoints = currentWarWeariness(civ);
    civ.lastWarWearinessBattle = { q: target.q, r: target.r };
    civ.warWearinessBattleByOpponent ??= {};
    civ.warWearinessBattleByOpponent[opponent.id] = { q: target.q, r: target.r };
    updateWarWearinessAmenities(state, civ);
  }
}

/** A signed peace deal rapidly removes points; persistent points also decay each turn. */
export function reduceWarWearinessForPeace(state: GameState, a: Civ, b: Civ): void {
  const reduction = Math.round(PEACE_TREATY_DECAY * gameSpeedCostMultiplier(state.gameSpeed));
  for (const [civ, opponent] of [[a, b], [b, a]] as const) {
    if (civ.warWearinessPointsByOpponent) {
      civ.warWearinessPointsByOpponent[opponent.id] = Math.max(0,
        (civ.warWearinessPointsByOpponent[opponent.id] ?? 0) - reduction);
      if (civ.warWearinessPointsByOpponent[opponent.id] === 0) {
        delete civ.warWearinessPointsByOpponent[opponent.id];
        delete civ.warWearinessBattleByOpponent?.[opponent.id];
      }
    } else {
      // Compatibility for a save created by the first local implementation.
      civ.warWearinessPoints = Math.max(0, (civ.warWearinessPoints ?? 0) - reduction);
    }
    civ.warWearinessPoints = currentWarWeariness(civ);
    updateWarWearinessAmenities(state, civ);
  }
}

/** Apply GS's ongoing-war or universal-peace decay after this civ's economy turn. */
export function decayWarWeariness(state: GameState, civ: Civ): void {
  const fightingMajor = state.civs.some((other) => !other.isCityState && other.id !== civ.id && other.alive &&
    civ.diplomacy[other.id]?.war);
  const rate = fightingMajor ? WAR_DECAY_PER_TURN : PEACE_DECAY_PER_TURN;
  const decay = Math.round(rate * gameSpeedCostMultiplier(state.gameSpeed));
  if (civ.warWearinessPointsByOpponent) {
    for (const id of Object.keys(civ.warWearinessPointsByOpponent)) {
      const opponentId = Number(id);
      const remaining = Math.max(0, (civ.warWearinessPointsByOpponent[opponentId] ?? 0) - decay);
      if (remaining === 0) {
        delete civ.warWearinessPointsByOpponent[opponentId];
        delete civ.warWearinessBattleByOpponent?.[opponentId];
      }
      else civ.warWearinessPointsByOpponent[opponentId] = remaining;
    }
  } else {
    civ.warWearinessPoints = Math.max(0, (civ.warWearinessPoints ?? 0) - decay);
  }
  civ.warWearinessPoints = currentWarWeariness(civ);
  updateWarWearinessAmenities(state, civ);
}
