import type { City, Civ, GameState } from './types';
import { DISTRICT_BY_ID } from './data/districts';
import { gameHasExpansion } from './ruleset';

/** Apply Gathering Storm Era Score, including Taj Mahal's +1 to moments worth at least 2. */
export function addEraScore(state: GameState, civ: Civ, amount: number, reason?: string): void {
  if (!gameHasExpansion(state, 'riseAndFall') || !civ.alive || civ.isCityState) return;
  const hasTajMahal = state.tiles.some((tile) => tile.owner === civ.id && tile.wonder === 'tajMahal');
  const score = amount + (hasTajMahal && amount >= 2 ? 1 : 0);
  civ.eraScore += score;
  if (civ.isHuman && score >= 3 && reason) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `+${score} Era Score: ${reason}`, type: 'era',
    });
  }
}

/** Award the one-time moment when this major civilization leads by at least 3 cities. */
export function checkLargestCivilizationMoment(state: GameState, civ: Civ): void {
  if (!civ.alive || civ.isCityState || civ.flags.largestCivilizationMoment) return;
  const ownCityCount = state.cities.filter((city) => city.owner === civ.id).length;
  const largestRivalCityCount = Math.max(0, ...state.civs
    .filter((rival) => rival.alive && !rival.isCityState && rival.id !== civ.id)
    .map((rival) => state.cities.filter((city) => city.owner === rival.id).length));
  if (ownCityCount < largestRivalCityCount + 3) return;
  civ.flags.largestCivilizationMoment = 1;
  addEraScore(state, civ, 3, 'Became the world’s largest civilization by 3 cities');
}

/** Award the first fully built Encampment chain in a civilization. */
export function checkFullyDevelopedEncampmentMoment(state: GameState, civ: Civ, city: City): void {
  if (!civ.alive || civ.isCityState || civ.flags.fullyDevelopedEncampmentMoment) return;
  const fullyDeveloped = state.tiles.some((tile) => {
    if (tile.cityId !== city.id || !tile.district?.complete ||
      !(tile.district.type === 'encampment' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'encampment')) return false;
    const buildings = tile.district.buildings;
    return buildings.some((id) => ['barracks', 'stable', 'ordu'].includes(id)) &&
      buildings.includes('armory') && buildings.includes('militaryAcademy');
  });
  if (!fullyDeveloped) return;
  civ.flags.fullyDevelopedEncampmentMoment = 1;
  addEraScore(state, civ, 3, 'Completed every building in an Encampment');
}
