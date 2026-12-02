import type { City, GameState, Tile, Unit } from './types';
import { hexDistance } from './hex';
import { getCiv, getTile } from './map';
import { tileAppeal } from './appeal';
import { triggerBoost } from './boosts';

export type NationalParkFootprint = [Tile, Tile, Tile, Tile];

// In the game's pointy-top, odd-r map, this is the vertical diamond:
// one tile above, two side-by-side, and one below.
const VERTICAL_DIAMOND = [
  { q: 0, r: 0 }, { q: -1, r: 1 }, { q: 0, r: 1 }, { q: -1, r: 2 },
] as const;

function footprintAt(state: GameState, ownerId: number, anchorQ: number, anchorR: number): NationalParkFootprint | null {
  const tiles = VERTICAL_DIAMOND.map((delta) => getTile(state, anchorQ + delta.q, anchorR + delta.r));
  if (tiles.some((tile): tile is undefined => !tile)) return null;
  const park = tiles as NationalParkFootprint;
  const cityId = park[0].cityId;
  const city = state.cities.find((entry) => entry.id === cityId && entry.owner === ownerId);
  if (!city || park.some((tile) => tile.cityId !== cityId || tile.owner !== ownerId || tile.improvement || tile.district || tile.wonder || tile.nationalParkId !== undefined)) return null;
  if (park.some((tile) => tile.terrain !== 'mountain' && !tile.naturalWonder && tileAppeal(state, tile) < 2)) return null;
  return park;
}

export function allValidNationalParkFootprints(state: GameState, ownerId: number): NationalParkFootprint[] {
  const out: NationalParkFootprint[] = [];
  const seen = new Set<string>();
  for (const anchor of state.tiles) {
    const anchorQ = anchor.q;
    const anchorR = anchor.r;
    const key = `${anchorQ},${anchorR}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const park = footprintAt(state, ownerId, anchorQ, anchorR);
    if (park) out.push(park);
  }
  return out;
}

export function validNationalParkFootprints(state: GameState, unit: Unit): NationalParkFootprint[] {
  if (unit.type !== 'naturalist' && unit.type !== 'mountie') return [];
  if (unit.moves <= 0 || unit.type === 'mountie' && (unit.charges ?? 0) <= 0) return [];
  return allValidNationalParkFootprints(state, unit.owner).filter((park) =>
    park.some((tile) => tile.q === unit.q && tile.r === unit.r));
}

export function designateNationalPark(state: GameState, unit: Unit, footprintIndex = 0): { ok: boolean; reason?: string } {
  const footprints = validNationalParkFootprints(state, unit);
  if (!footprints.length) return { ok: false, reason: unit.type === 'mountie'
    ? 'Move a charged Mountie onto a valid four-tile National Park site owned by one of your cities.'
    : 'Move the Naturalist onto a valid four-tile National Park site owned by one of your cities.' };
  if (!Number.isInteger(footprintIndex) || footprintIndex < 0 || footprintIndex >= footprints.length) {
    return { ok: false, reason: 'That National Park site is no longer available.' };
  }
  const parkId = state.nextNationalParkId ?? 1;
  state.nextNationalParkId = parkId + 1;
  for (const tile of footprints[footprintIndex]) tile.nationalParkId = parkId;
  triggerBoost(state, unit.owner, 'nationalParkCreated');
  if (unit.type === 'naturalist') {
    state.units = state.units.filter((entry) => entry.id !== unit.id);
  } else {
    unit.charges = Math.max(0, (unit.charges ?? 0) - 1);
    unit.moves = 0;
    unit.movedThisTurn = true;
    unit.hasMovedThisTurn = true;
  }
  return { ok: true };
}

function nationalParks(state: GameState): Map<number, Tile[]> {
  const parks = new Map<number, Tile[]>();
  for (const tile of state.tiles) {
    if (tile.nationalParkId === undefined) continue;
    const tiles = parks.get(tile.nationalParkId) ?? [];
    tiles.push(tile);
    parks.set(tile.nationalParkId, tiles);
  }
  return parks;
}

function nationalParkTourismByCity(state: GameState, civId: number): Map<number, number> {
  const tourismByCity = new Map<number, number>();
  for (const tiles of nationalParks(state).values()) {
    if (tiles.length !== 4 || tiles.some((tile) => tile.owner !== civId)) continue;
    const cityId = tiles[0].cityId;
    if (cityId === undefined || !state.cities.some((city) => city.id === cityId && city.owner === civId)) continue;
    const parkTourism = tiles.reduce((sum, tile) => sum + tileAppeal(state, tile), 0);
    tourismByCity.set(cityId, (tourismByCity.get(cityId) ?? 0) + parkTourism);
  }
  return tourismByCity;
}

export function nationalParkTourismForCity(state: GameState, city: City): number {
  return nationalParkTourismByCity(state, city.owner).get(city.id) ?? 0;
}

export function nationalParkTourism(state: GameState, civId: number, doubledCityIds: ReadonlySet<number> = new Set()): number {
  return [...nationalParkTourismByCity(state, civId)].reduce((total, [cityId, tourism]) =>
    total + tourism * (doubledCityIds.has(cityId) ? 2 : 1), 0);
}

export function nationalParkAmenities(state: GameState, city: City): number {
  const civ = getCiv(state, city.owner);
  if (!civ) return 0;
  let amenities = 0;
  for (const tiles of nationalParks(state).values()) {
    if (tiles.length !== 4 || tiles.some((tile) => tile.owner !== city.owner)) continue;
    const parkCity = state.cities.find((entry) => entry.id === tiles[0].cityId && entry.owner === city.owner);
    if (!parkCity) continue;
    if (parkCity.id === city.id) amenities += 2;
    else {
      const nearest = state.cities.filter((entry) => entry.owner === city.owner && entry.id !== parkCity.id)
        .sort((a, b) => hexDistance(a.q, a.r, parkCity.q, parkCity.r) - hexDistance(b.q, b.r, parkCity.q, parkCity.r) || a.id - b.id)
        .slice(0, 4);
      if (nearest.some((entry) => entry.id === city.id)) amenities += 1;
    }
  }
  return amenities;
}
