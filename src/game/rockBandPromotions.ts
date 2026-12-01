import type { GameState, Unit } from './types';
import { PROMOTIONS } from './data/units';
import { RNG } from './rng';

/** Civ VI offers three random, unowned Rock Band promotions. */
export function refreshRockBandPromotionOffers(state: GameState, unit: Unit): void {
  if (unit.type !== 'rockBand') return;
  const available = PROMOTIONS.filter((promotion) => promotion.promotionClass === 'rockBand' &&
    !unit.promotions.includes(promotion.id)).map((promotion) => promotion.id);
  const rng = new RNG(state.rngState);
  unit.rockBandPromotionOffers = rng.shuffle(available).slice(0, Math.min(3, available.length));
  state.rngState = rng.state;
}
