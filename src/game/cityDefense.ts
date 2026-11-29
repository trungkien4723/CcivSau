import type { City } from './types';

/** Current outer-defense HP: Steel's Urban Defenses replace the wall HP pool. */
export function outerDefenseHp(city: City): number {
  return city.urbanDefenseHp ?? city.wallHp;
}

/** Max HP of the active outer-defense layer. Urban Defenses have a fixed 400 HP. */
export function outerDefenseMaxHp(city: City): number {
  return city.urbanDefenseHp !== undefined ? 400 : (city.wallMaxHp ?? city.walls * 100);
}
