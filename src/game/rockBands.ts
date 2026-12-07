import type { GameState, Unit } from './types';
import { BUILDING_BY_ID } from './data/buildings';
import { PROMOTION_BY_ID } from './data/units';
import { CIV_BY_ID } from './data/civs';
import { getCiv, getTile } from './map';
import { hasActivePolicy } from './government';
import { removeUnit } from './spawn';
import { tileKey } from './types';
import { RNG } from './rng';
import { hexDistance } from './hex';
import { synchronizeCityReligion } from './religion';
import { refreshRockBandPromotionOffers } from './rockBandPromotions';

// Civ VI's performance bands are transcribed from observed Gathering Storm
// outcomes. They vary with level; promotions that modify a venue's effective
// level are not represented yet.
const PERFORMANCE_TIERS: readonly (readonly number[])[] = [
  [18.4, 26.5, 26.5, 18.4, 8.2, 2.0],
  [12.1, 22.3, 26.2, 22.3, 12.1, 4.9],
  [7.6, 17.0, 24.5, 24.5, 17.0, 9.4],
  [4.2, 11.6, 21.4, 25.1, 21.4, 16.3],
  [1.9, 7.4, 16.7, 24.1, 24.1, 25.9],
  [0.5, 4.2, 11.6, 21.3, 25.0, 37.5],
];
const TOURISM_BOMB_PCT = [-25, 100, -25, 150, 0, 200];
const ALBUM_SALES_GAIN = [0, 0, 50, 100, 150, 200];

function concertVenue(state: GameState, unit: Unit): { tourism: number; targetCivId: number; levelBonus: number } | undefined {
  const tile = getTile(state, unit.q, unit.r);
  if (!tile || tile.owner === undefined) return undefined;
  const target = getCiv(state, tile.owner);
  if (!target || target.id === unit.owner || target.isCityState || !target.alive) return undefined;
  const relation = getCiv(state, unit.owner)?.diplomacy[target.id];
  if (!relation?.met || relation.war) return undefined;
  const promotions = unit.promotions.map((id) => PROMOTION_BY_ID[id]).filter((promotion) => promotion?.promotionClass === 'rockBand');
  if (tile.wonder) {
    const albumArt = promotions.find((promotion) => promotion.rockBandWonderVenue);
    return {
      tourism: 1000,
      targetCivId: target.id,
      levelBonus: albumArt?.rockBandPerformanceLevelBonus ?? 0,
    };
  }
  const festival = promotions.find((promotion) => promotion.rockBandNationalParkVenue &&
    (tile.nationalParkId !== undefined || tile.naturalWonder && promotion.rockBandNaturalWonderVenue));
  if (festival) {
    return {
      tourism: festival.rockBandVenueTourismBonus ?? 1000,
      targetCivId: target.id,
      levelBonus: festival.rockBandPerformanceLevelBonus ?? 0,
    };
  }
  const district = tile.district;
  if (district && (!district.complete || district.pillaged)) return undefined;
  const matchingPromotions = promotions.filter((promotion) => district && promotion.rockBandVenueDistricts?.includes(district.type));
  const improvementPromotion = promotions.find((promotion) => promotion.rockBandVenueImprovements?.includes(tile.improvement ?? ''));
  const buildings = district?.buildings.filter((id) => !district.pillagedBuildings?.includes(id)) ?? [];
  const buildingTourism = buildings.reduce((best, id) => Math.max(best, BUILDING_BY_ID[id]?.tourismFromRockConcerts ?? 0), 0);
  if (!buildingTourism && !matchingPromotions.length && !improvementPromotion) return undefined;
  const spaceRockUniversityBonus = unit.promotions.includes('spaceRock') && district?.type === 'campus' &&
    buildings.includes('university') ? 500 : 0;
  const surfShipyardBonus = unit.promotions.includes('surfBand') && district?.type === 'harbor' &&
    buildings.includes('shipyard') ? 500 : 0;
  const venueTourismBonus = matchingPromotions.reduce((best, promotion) =>
    Math.max(best, promotion.rockBandVenueTourismBonus ?? 0), 0) + (improvementPromotion?.rockBandVenueTourismBonus ?? 0);
  return {
    tourism: Math.max(buildingTourism, venueTourismBonus) + spaceRockUniversityBonus + surfShipyardBonus,
    targetCivId: target.id,
    levelBonus: matchingPromotions.reduce((sum, promotion) => sum + (promotion.rockBandPerformanceLevelBonus ?? 0), 0) +
      (improvementPromotion?.rockBandPerformanceLevelBonus ?? 0),
  };
}

export function canPerformRockBandConcert(state: GameState, unit: Unit): boolean {
  return unit.type === 'rockBand' && unit.moves > 0 && !!concertVenue(state, unit) &&
    !(unit.rockBandConcertTiles ?? []).includes(tileKey(unit.q, unit.r));
}

/** Reachable concert locations exposed to the AI, using the same venue rules as the player action. */
export function rockBandConcertTargets(state: GameState, unit: Unit): Array<{ tile: NonNullable<ReturnType<typeof getTile>>; tourism: number }> {
  if (unit.type !== 'rockBand') return [];
  const used = new Set(unit.rockBandConcertTiles ?? []);
  const targets: Array<{ tile: NonNullable<ReturnType<typeof getTile>>; tourism: number }> = [];
  for (const tile of state.tiles) {
    if (tile.owner === undefined || tile.owner === unit.owner || used.has(tileKey(tile.q, tile.r))) continue;
    const venue = concertVenue(state, { ...unit, q: tile.q, r: tile.r, moves: Math.max(1, unit.moves) });
    if (venue) targets.push({ tile, tourism: venue.tourism });
  }
  return targets;
}

export function performRockBandConcert(state: GameState, unit: Unit): { ok: boolean; reason?: string; tourism?: number; disbanded?: boolean } {
  if (!canPerformRockBandConcert(state, unit)) {
    return { ok: false, reason: 'This Rock Band needs movement and a valid foreign concert venue it has not used before.' };
  }
  const venue = concertVenue(state, unit);
  const civ = getCiv(state, unit.owner);
  const target = venue && getCiv(state, venue.targetCivId);
  if (!venue || !civ || !target) return { ok: false, reason: 'The concert venue is no longer available.' };

  const level = Math.max(1, Math.min(6, (unit.level || 1) + venue.levelBonus));
  const roll = new RNG(state.rngState);
  const tiers = PERFORMANCE_TIERS[level - 1];
  let choice = roll.next() * 100;
  let tier = 1;
  for (let index = 0; index < tiers.length; index++) {
    choice -= tiers[index];
    if (choice < 0) { tier = index + 1; break; }
  }
  state.rngState = roll.state;

  const albumSales = unit.rockBandAlbumSales ?? 0;
  let tourism = Math.max(0, Math.round(venue.tourism * (1 + TOURISM_BOMB_PCT[tier - 1] / 100 + albumSales / 100)));
  if (hasActivePolicy(civ, 'flowerPower') && !civ.diplomacy[target.id]?.war) tourism *= 2;
  civ.tourismPressure[target.id] = (civ.tourismPressure[target.id] ?? 0) + tourism;
  const activePromotions = unit.promotions.map((id) => PROMOTION_BY_ID[id]).filter((promotion) => promotion?.promotionClass === 'rockBand');
  if (activePromotions.some((promotion) => promotion.rockBandNearbyTourismRadius !== undefined)) {
    const radius = Math.max(...activePromotions.map((promotion) => promotion.rockBandNearbyTourismRadius ?? 0));
    for (const other of state.civs) {
      if (!other.alive || other.isCityState || other.id === unit.owner || other.id === target.id) continue;
      if (state.cities.some((city) => city.owner === other.id && hexDistance(city.q, city.r, unit.q, unit.r) <= radius)) {
        civ.tourismPressure[other.id] = (civ.tourismPressure[other.id] ?? 0) + Math.floor(tourism / 2);
      }
    }
  }
  const hostCity = state.cities.find((city) => city.id === getTile(state, unit.q, unit.r)?.cityId);
  if (hostCity) {
    if (activePromotions.some((promotion) => promotion.rockBandVenueLoyaltyLoss)) {
      hostCity.loyalty = Math.max(0, (hostCity.loyalty ?? 100) - 40);
    }
    if (activePromotions.some((promotion) => promotion.rockBandConvertsReligion) && civ.religion !== null) {
      const religionId = String(civ.religion);
      const competingPressure = Object.entries(hostCity.pressure)
        .filter(([id]) => id !== religionId)
        .reduce((sum, [, pressure]) => sum + pressure, 0);
      hostCity.pressure[religionId] = Math.max(hostCity.pressure[religionId] ?? 0, competingPressure + hostCity.pop * 200);
      synchronizeCityReligion(state, hostCity);
    }
  }
  const goldPct = Math.max(0, ...activePromotions.map((promotion) => promotion.rockBandGoldFromTourismPct ?? 0));
  if (goldPct) civ.gold += Math.floor(tourism * goldPct / 100);
  unit.rockBandConcertTiles = [...(unit.rockBandConcertTiles ?? []), tileKey(unit.q, unit.r)];
  unit.moves = 0;
  unit.movedThisTurn = true;
  unit.hasMovedThisTurn = true;

  const performanceName = ['Aging Rockers', 'Creative Differences', 'Opening Act', 'Rising Stars', 'Headliners', 'Legends of Rock'][tier - 1];
  if (tier >= 5) {
    unit.rockBandAlbumSales = albumSales + ALBUM_SALES_GAIN[tier - 1];
    // Gaining a Rock Band level is a promotion choice. Keep the level itself
    // unchanged until the player selects that promotion in the unit panel.
    if (unit.promotions.length < 3) {
      unit.freePromotions = (unit.freePromotions ?? 0) + 1;
      refreshRockBandPromotionOffers(state, unit);
    }
  } else if (tier >= 3) {
    unit.rockBandAlbumSales = albumSales + ALBUM_SALES_GAIN[tier - 1];
  }
  const disbanded = tier <= 2;
  if (disbanded) removeUnit(state, unit);
  if (civ.isHuman) state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
    text: `${performanceName} in ${cityName(state, unit.q, unit.r)}: +${tourism} Tourism pressure against ${CIV_BY_ID[target.civ]?.name ?? target.leader ?? target.civ}.${disbanded ? ' The Rock Band disbanded.' : ''}`,
    type: 'culture', q: unit.q, r: unit.r,
  });
  return { ok: true, tourism, disbanded };
}

function cityName(state: GameState, q: number, r: number): string {
  const tile = getTile(state, q, r);
  return state.cities.find((city) => city.id === tile?.cityId)?.name ?? 'foreign venue';
}
