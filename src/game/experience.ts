import type { GameSpeedId, Unit } from './types';
import { gameSpeedCostMultiplier } from './speed';

/** GS promotion thresholds use 15 XP per current unit level at Standard speed. */
export function promotionXpThreshold(level: number, gameSpeed: GameSpeedId): number {
  return Math.max(1, Math.floor(Math.max(1, level) * 15 * gameSpeedCostMultiplier(gameSpeed)));
}

/** Apply XP without allowing a unit to bank XP past its next available promotion. */
export function addUnitExperience(unit: Unit, amount: number, gameSpeed: GameSpeedId): number {
  if (unit.hp <= 0 || amount <= 0) return 0;
  const previousXp = unit.xp;
  const threshold = promotionXpThreshold(unit.level, gameSpeed);
  // Civ VI rounds the final XP award to the nearest whole point (ties up);
  // always ceiling fractional modifier results gives units extra XP.
  unit.xp = Math.min(threshold, unit.xp + Math.floor(amount + 0.5));
  return unit.xp - previousXp;
}
