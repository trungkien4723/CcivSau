import type { ContentPackId, GameState, ImprovementDef, ResourceDef, RulesetId, UnitDef } from './types';

export type ExpansionId = 'riseAndFall' | 'gatheringStorm';
export const ALL_CONTENT_PACKS: ContentPackId[] = [
  'vikings', 'mayaGranColombia', 'babylon', 'khmerIndonesia', 'byzantiumGaul', 'australia', 'vietnamKublai',
];
const RULESET_RANK: Record<RulesetId, number> = {
  base: 0,
  riseAndFall: 1,
  gatheringStorm: 2,
};

/** Gathering Storm includes Rise & Fall mechanics; legacy saves preserve that profile. */
export function gameHasExpansion(state: Pick<GameState, 'ruleset'>, expansion: ExpansionId): boolean {
  const ruleset: RulesetId = state.ruleset ?? 'gatheringStorm';
  if (expansion === 'riseAndFall') return ruleset === 'riseAndFall' || ruleset === 'gatheringStorm';
  return ruleset === 'gatheringStorm';
}

export function rulesetLabel(ruleset: RulesetId): string {
  if (ruleset === 'riseAndFall') return 'Rise & Fall';
  if (ruleset === 'gatheringStorm') return 'Gathering Storm';
  return 'Base Game';
}

/** Checks content metadata against the selected cumulative ruleset profile. */
export function rulesetIncludes(state: Pick<GameState, 'ruleset'>, required: RulesetId | undefined): boolean {
  if (!required) return true;
  const selected = state.ruleset ?? 'gatheringStorm';
  return RULESET_RANK[selected] >= RULESET_RANK[required];
}

/** All represented individual-pack content is included in every ruleset. */
export function contentPackIncludes(_state: Pick<GameState, 'enabledContentPacks'>, required: ContentPackId | undefined): boolean {
  return !required || ALL_CONTENT_PACKS.includes(required);
}

/** Resolves an improvement's unlock technology for the active ruleset. */
export function improvementRequiredTech(state: Pick<GameState, 'ruleset'>, improvement: ImprovementDef): string | undefined {
  return improvement.techByRuleset?.[state.ruleset ?? 'gatheringStorm'] ?? improvement.tech;
}

/** Resolves an improvement's unlock civic for the active ruleset. */
export function improvementRequiredCivic(state: Pick<GameState, 'ruleset'>, improvement: ImprovementDef): string | undefined {
  return improvement.civicByRuleset?.[state.ruleset ?? 'gatheringStorm'] ?? improvement.civic;
}

/** Resolves a unit's unlock technology for the active ruleset. */
export function unitRequiredTech(state: Pick<GameState, 'ruleset'>, unit: UnitDef): string | undefined {
  return unit.techByRuleset?.[state.ruleset ?? 'gatheringStorm'] ?? unit.tech;
}

/** Resolves a unit's unlock civic for the active ruleset. */
export function unitRequiredCivic(state: Pick<GameState, 'ruleset'>, unit: UnitDef): string | undefined {
  return unit.civicByRuleset?.[state.ruleset ?? 'gatheringStorm'] ?? unit.civic;
}

/** Resolves when a resource becomes visible in the selected ruleset. */
export function resourceRevealTech(state: Pick<GameState, 'ruleset'>, resource: ResourceDef): string | undefined {
  const ruleset = state.ruleset ?? 'gatheringStorm';
  const configured = resource.revealTechByRuleset?.[ruleset];
  return configured === null ? undefined : configured ?? resource.revealTech;
}
