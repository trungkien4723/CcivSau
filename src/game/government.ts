import type { Civ, GameState, GovernmentDef } from './types';
import { gameSpeedCostMultiplier } from './speed';
import { gameHasExpansion } from './ruleset';

/** Whether the civilization's current government effects are active this turn. */
export function hasActiveGovernment(civ: Pick<Civ, 'government' | 'anarchyTurnsRemaining'> | null | undefined,
  governmentId?: string): boolean {
  return !!civ?.government && (civ.anarchyTurnsRemaining ?? 0) <= 0 &&
    (governmentId === undefined || civ.government === governmentId);
}

/** Policy-card effects are suspended during Government-change Anarchy. */
export function hasActivePolicy(civ: Pick<Civ, 'policies' | 'anarchyTurnsRemaining'> | null | undefined,
  policyId: string): boolean {
  return !!civ && (civ.anarchyTurnsRemaining ?? 0) <= 0 && civ.policies.includes(policyId);
}

export function governmentInherentText(state: Pick<GameState, 'ruleset'>, government: GovernmentDef): string {
  return !gameHasExpansion(state, 'riseAndFall') ? government.baseGameInherent ?? government.inherent : government.inherent;
}

/** A current government or its earned Legacy policy supplies the same primary bonus. */
export function hasGovernmentEffect(civ: Pick<Civ, 'government' | 'anarchyTurnsRemaining' | 'policies'> | null | undefined, governmentId: string): boolean {
  const legacyPolicyByGovernment: Record<string, string> = {
    autocracy: 'autocracyLegacy', oligarchy: 'oligarchyLegacy', classicalRepublic: 'classicalRepublicLegacy',
    merchantRepublic: 'mercantileLegacy', monarchy: 'monarchicLegacy', theocracy: 'theocraticLegacy',
    democracy: 'democraticLegacy', communism: 'communistLegacy', fascism: 'fascistLegacy',
  };
  return hasActiveGovernment(civ, governmentId) || hasActivePolicy(civ, legacyPolicyByGovernment[governmentId] ?? '');
}

/** Base Game accumulation: starting legacy percentage plus one per scaled tenure interval. */
export function baseGovernmentLegacyPct(state: GameState, civ: Civ, governmentId: string,
  initialPct: number, standardTurnsPerStep: number): number {
  if (gameHasExpansion(state, 'riseAndFall')) return 0;
  const tenure = civ.governmentTenureTurns?.[governmentId];
  if (tenure === undefined) return 0;
  const americanLegacyRate = civ.civ === 'america' ? 0.5 : 1;
  const interval = Math.max(1, standardTurnsPerStep * gameSpeedCostMultiplier(state.gameSpeed) * americanLegacyRate);
  return initialPct + Math.floor(tenure / interval);
}
