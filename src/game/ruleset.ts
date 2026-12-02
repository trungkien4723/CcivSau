import type { ContentPackId, GameState, ImprovementDef, RulesetId } from './types';

export type ExpansionId = 'riseAndFall' | 'gatheringStorm';
export const ALL_CONTENT_PACKS: ContentPackId[] = [
  'vikings', 'mayaGranColombia', 'babylon', 'khmerIndonesia', 'byzantiumGaul', 'australia', 'vietnamKublai',
];
export const CONTENT_PACK_OPTIONS: { id: ContentPackId; name: string }[] = [
  { id: 'vikings', name: 'Vikings Scenario Pack' },
  { id: 'mayaGranColombia', name: 'Maya & Gran Colombia Pack' },
  { id: 'babylon', name: 'Babylon Pack' },
  { id: 'khmerIndonesia', name: 'Khmer & Indonesia Pack' },
  { id: 'byzantiumGaul', name: 'Byzantium & Gaul Pack' },
  { id: 'australia', name: 'Australia & Scenario Pack' },
  { id: 'vietnamKublai', name: 'Vietnam & Kublai Khan Pack' },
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

/** Only content explicitly tagged to a selected optional pack is included. */
export function contentPackIncludes(state: Pick<GameState, 'enabledContentPacks'>, required: ContentPackId | undefined): boolean {
  return !required || ALL_CONTENT_PACKS.includes(required) && !!state.enabledContentPacks?.includes(required);
}

/** Resolves an improvement's unlock technology for the active ruleset. */
export function improvementRequiredTech(state: Pick<GameState, 'ruleset'>, improvement: ImprovementDef): string | undefined {
  return improvement.techByRuleset?.[state.ruleset ?? 'gatheringStorm'] ?? improvement.tech;
}

/** Resolves an improvement's unlock civic for the active ruleset. */
export function improvementRequiredCivic(state: Pick<GameState, 'ruleset'>, improvement: ImprovementDef): string | undefined {
  return improvement.civicByRuleset?.[state.ruleset ?? 'gatheringStorm'] ?? improvement.civic;
}
