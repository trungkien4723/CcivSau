import type { City, GameState } from './types';
import { UNIT_BY_ID } from './data/units';

/** A military unit of the city owner occupying the City Center tile. */
export function cityHasGarrisonedMilitaryUnit(state: GameState, city: City): boolean {
  return state.units.some((unit) => unit.owner === city.owner && unit.q === city.q && unit.r === city.r &&
    ['melee', 'ranged', 'antiCavalry', 'cavalry', 'siege', 'scout']
      .includes(UNIT_BY_ID[unit.type]?.class ?? 'support'));
}
