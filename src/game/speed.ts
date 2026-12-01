import type { GameSpeedId } from './types';

export interface GameSpeedDef {
  id: GameSpeedId;
  label: string;
  costMultiplier: number;
  turnLimit: number;
  policyChangeCostMaximum: number;
  policyChangeCostDrop: number;
  policyChangeCostMinimum: number;
}

export const GAME_SPEEDS: Record<GameSpeedId, GameSpeedDef> = {
  online: { id: 'online', label: 'Online', costMultiplier: 0.5, turnLimit: 250, policyChangeCostMaximum: 50, policyChangeCostDrop: 5, policyChangeCostMinimum: 10 },
  quick: { id: 'quick', label: 'Quick', costMultiplier: 0.67, turnLimit: 330, policyChangeCostMaximum: 75, policyChangeCostDrop: 10, policyChangeCostMinimum: 15 },
  standard: { id: 'standard', label: 'Standard', costMultiplier: 1, turnLimit: 500, policyChangeCostMaximum: 100, policyChangeCostDrop: 10, policyChangeCostMinimum: 20 },
  epic: { id: 'epic', label: 'Epic', costMultiplier: 1.5, turnLimit: 750, policyChangeCostMaximum: 150, policyChangeCostDrop: 15, policyChangeCostMinimum: 30 },
  marathon: { id: 'marathon', label: 'Marathon', costMultiplier: 3, turnLimit: 1500, policyChangeCostMaximum: 300, policyChangeCostDrop: 30, policyChangeCostMinimum: 60 },
};

/** Convert saves/settings created before speed IDs were introduced. */
export function normalizeGameSpeed(value: unknown): GameSpeedId {
  if (typeof value === 'string' && value in GAME_SPEEDS) return value as GameSpeedId;
  if (typeof value === 'number') {
    // Legacy menu values were 0.5 Marathon, 1 Standard, 1.5 Quick, 2 Online.
    if (value === 0.5) return 'marathon';
    if (value === 1.5) return 'quick';
    if (value === 2) return 'online';
  }
  return 'standard';
}

export function gameSpeedDef(speed: unknown): GameSpeedDef {
  return GAME_SPEEDS[normalizeGameSpeed(speed)];
}

export function gameSpeedCostMultiplier(speed: unknown): number {
  return gameSpeedDef(speed).costMultiplier;
}

export function gameSpeedTurnLimit(speed: unknown): number {
  return gameSpeedDef(speed).turnLimit;
}
