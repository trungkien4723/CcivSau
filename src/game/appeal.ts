import type { Tile } from './types';
import { DISTRICT_BY_ID } from './data/districts';
import { BUILDING_BY_ID } from './data/buildings';
import { getCiv, tileNeighbors, hasCivic } from './map';
import { hasGovernorPromotion } from './governors';
import { gameHasExpansion } from './ruleset';
import { IMPROVEMENT_BY_ID } from './data/terrain';

export type AppealLevel = 'disgusting' | 'uninviting' | 'average' | 'charming' | 'breathtaking';

/** Gathering Storm tile Appeal from terrain, adjacent map contents, and represented improvements. */
export function tileAppeal(state: Parameters<typeof tileNeighbors>[0], tile: Tile): number {
  // Natural Wonder tiles start at Breathtaking Appeal (5), unaffected by
  // ordinary adjacent features. Other modifiers still apply to that base.
  let appeal = tile.naturalWonder ? 5 : tile.terrain === 'mountain' ? 4 : 0;
  if (tile.river || tile.terrain === 'lake') appeal += 1;
  if (tile.improvement && !tile.improvementPillaged) appeal += IMPROVEMENT_BY_ID[tile.improvement]?.appeal ?? 0;
  if (gameHasExpansion(state, 'gatheringStorm') && tile.feature === 'geothermalFissure') appeal -= 1;
  const owner = tile.owner === undefined ? undefined : getCiv(state, tile.owner);
  if (owner?.civ === 'america' && owner.leaderVariantId === 'teddyBullMoose' && tile.cityId !== undefined &&
      state.tiles.some((parkTile) => parkTile.cityId === tile.cityId && parkTile.nationalParkId !== undefined)) appeal += 1;
  if (tile.feature === 'forest' && tile.woodsOldGrowth && owner && hasCivic(owner, 'conservation')) appeal += 1;
  if (owner && state.tiles.some((wonderTile) => wonderTile.owner === owner.id && wonderTile.wonder === 'eiffelTower')) appeal += 2;
  if (owner && tile.cityId !== undefined && state.tiles.some((wonderTile) =>
    wonderTile.owner === owner.id && wonderTile.cityId === tile.cityId && wonderTile.wonder === 'goldenGateBridge')) appeal += 4;
  if (owner && tile.cityId !== undefined && hasGovernorPromotion(state, tile.cityId, 'reyna', 'forestryManagement') &&
      tileNeighbors(state, tile).some((neighbor) => !!neighbor.feature && !neighbor.improvement && !neighbor.district && !neighbor.wonder)) appeal += 1;
  const ownsBiosphere = !!owner && state.tiles.some((wonderTile) => wonderTile.owner === owner.id && wonderTile.wonder === 'biosphere');

  for (const neighbor of tileNeighbors(state, tile)) {
    if (!neighbor.improvementPillaged && neighbor.improvement === 'sphinx') appeal += gameHasExpansion(state, 'gatheringStorm') ? 2 : 1;
    if (!neighbor.improvementPillaged && ['iceHockeyRink', 'cityPark'].includes(neighbor.improvement ?? '')) appeal += 2;
    if (!neighbor.improvementPillaged && ['chateau', 'pairidaeza', 'nazcaLine'].includes(neighbor.improvement ?? '')) appeal += 1;
    if (neighbor.naturalWonder) appeal += ['cliffsDover', 'uluru'].includes(neighbor.naturalWonder) ? 4 : 2;
    if (neighbor.district && !neighbor.district.pillaged) {
      const type = neighbor.district.type;
      const def = DISTRICT_BY_ID[type];
      const normalized = def?.replaces ?? type;
      if (['holySite', 'theaterSquare', 'entertainmentComplex', 'waterPark', 'dam', 'canal'].includes(normalized) || neighbor.wonder) appeal += 1;
      if (normalized === 'preserve') appeal += 1;
      if (['industrialZone', 'encampment', 'spaceport'].includes(normalized)) appeal -= 1;
      // Appeal is reduced by the Airport building, not by an empty Aerodrome
      // district or one that only contains a Hangar.
      if (normalized === 'aerodrome' && neighbor.district.buildings.some((id) =>
        id === 'airport' && !neighbor.district?.pillagedBuildings?.includes(id) && !!BUILDING_BY_ID[id])) appeal -= 1;
    } else if (neighbor.wonder) {
      appeal += 1;
    }
    if (neighbor.terrain === 'mountain' || neighbor.terrain === 'coast') appeal += 1;
    if (!tile.naturalWonder) {
      if (neighbor.feature === 'forest' || neighbor.feature === 'oasis') appeal += 1;
      if (neighbor.feature === 'rainforest') {
        const rainforestOwner = neighbor.owner === undefined ? undefined : getCiv(state, neighbor.owner);
        if (rainforestOwner?.civ === 'brazil') appeal += 1;
        else appeal -= 1;
      }
      if (neighbor.feature === 'marsh') appeal -= 1;
      else if (neighbor.feature === 'floodplains') {
        const neighborOwner = neighbor.owner === undefined ? undefined : getCiv(state, neighbor.owner);
        if (neighborOwner?.civ === 'egypt' && neighborOwner.leaderVariantId === 'cleopatraPtolemaic') appeal += 1;
        else appeal -= 1;
      }
    }
    if (ownsBiosphere && (neighbor.feature === 'marsh' || neighbor.feature === 'rainforest')) appeal += 1;
    if (neighbor.improvementPillaged || neighbor.district?.pillaged) appeal -= 1;
    if (['mine', 'quarry', 'oilWell', 'offshorePlatform', 'airstrip'].includes(neighbor.improvement ?? '')) appeal -= 1;
  }
  return appeal;
}

export function appealLevel(value: number): AppealLevel {
  if (value >= 4) return 'breathtaking';
  if (value >= 2) return 'charming';
  if (value >= 0) return 'average';
  if (value >= -3) return 'uninviting';
  return 'disgusting';
}

export function neighborhoodHousing(appeal: number): number {
  switch (appealLevel(appeal)) {
    case 'breathtaking': return 6;
    case 'charming': return 5;
    case 'average': return 4;
    case 'uninviting': return 3;
    case 'disgusting': return 2;
  }
}

