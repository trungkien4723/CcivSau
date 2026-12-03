import type { City, GameState, Tile } from './types';
import { cityAt, getTile, tileDistance, tileNeighbors } from './map';
import { updateRoadTerritoryTier } from './types';

/** Claim the next neutral plot using Civ VI's distance-first cultural border ordering. */
export function claimNextBorderTile(state: GameState, city: City, maxRadius = 5): Tile | undefined {
  const center = getTile(state, city.q, city.r);
  if (!center) return undefined;
  const candidates = state.tiles.filter((tile) => tile.owner === undefined && tileDistance(center, tile) <= maxRadius &&
    tileNeighbors(state, tile).some((neighbor) => neighbor.cityId === city.id));
  candidates.sort((a, b) => borderCandidatePriority(state, city, a) - borderCandidatePriority(state, city, b));
  const chosen = candidates[0];
  if (chosen) {
    chosen.owner = city.owner;
    updateRoadTerritoryTier(chosen, state.civs.find((civ) => civ.id === city.owner)?.civ === 'persia');
    chosen.cityId = city.id;
  }
  return chosen;
}

function borderCandidatePriority(state: GameState, city: City, tile: Tile): number {
  const center = getTile(state, city.q, city.r);
  const distance = center ? tileDistance(center, tile) : 99;
  const hasResourceOrAdjacentResource = Boolean(tile.resource || tileNeighbors(state, tile).some((neighbor) => neighbor.resource));
  const hasNotableTerrain = Boolean(tile.naturalWonder || tile.feature || tile.terrain === 'mountain');
  // Civ VI prioritizes resource-bearing/resource-adjacent plots, then notable
  // terrain/features, then ordinary plots; nearer plots can outrank farther ones.
  const category = hasResourceOrAdjacentResource ? 0 : hasNotableTerrain ? 1 : 2;
  return distance * 100 + category * 20;
}

/**
 * City-State borders grow only from Envoys that establish or extend a lead.
 * A civilization's first Envoy does not expand the City-State's territory.
 */
export function expandCityStateBordersForEnvoys(
  state: GameState,
  cityStateId: number,
  previousEnvoys: number,
  currentEnvoys: number,
  strongestRivalEnvoys: number,
): void {
  const cityState = state.civs.find((civ) => civ.id === cityStateId && civ.isCityState);
  const city = state.cities.find((candidate) => candidate.owner === cityStateId);
  if (!cityState?.alive || !city) return;
  const leadFloor = Math.max(1, strongestRivalEnvoys);
  const previousLead = Math.max(0, previousEnvoys - leadFloor);
  const currentLead = Math.max(0, currentEnvoys - leadFloor);
  for (let i = previousLead; i < currentLead; i++) claimNextBorderTile(state, city);
}
