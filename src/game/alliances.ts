import type { AllianceAgreement, AllianceType, Diplomacy } from './types';

/** Read the new per-type agreement or adapt a pre-v65 single-Alliance save. */
export function allianceAgreement(diplomacy: Diplomacy | undefined, type: AllianceType): AllianceAgreement | undefined {
  if (!diplomacy) return undefined;
  const current = diplomacy.alliances?.[type];
  if (current) return current;
  if (diplomacy.allianceType !== type) return undefined;
  return {
    turns: diplomacy.allianceTurns ?? 1,
    points: diplomacy.alliancePoints ?? 0,
    level: diplomacy.allianceLevel ?? 1,
    researchTurns: diplomacy.allianceResearchTurns ?? 0,
  };
}

/** Includes expired records so same-type progress can be retained on renewal. */
export function allianceAgreements(diplomacy: Diplomacy | undefined): Partial<Record<AllianceType, AllianceAgreement>> {
  if (!diplomacy) return {};
  const agreements = { ...(diplomacy.alliances ?? {}) };
  if (diplomacy.allianceType && !agreements[diplomacy.allianceType]) {
    agreements[diplomacy.allianceType] = allianceAgreement(diplomacy, diplomacy.allianceType);
  }
  return agreements;
}

export function activeAllianceAgreements(diplomacy: Diplomacy | undefined): Array<[AllianceType, AllianceAgreement]> {
  return (Object.entries(allianceAgreements(diplomacy)) as Array<[AllianceType, AllianceAgreement | undefined]>)
    .filter((entry): entry is [AllianceType, AllianceAgreement] => !!entry[1] && entry[1].turns > 0);
}

export function hasActiveAlliance(diplomacy: Diplomacy | undefined, type?: AllianceType): boolean {
  return type ? (allianceAgreement(diplomacy, type)?.turns ?? 0) > 0 : activeAllianceAgreements(diplomacy).length > 0;
}

export function highestAllianceLevel(diplomacy: Diplomacy | undefined): number {
  return activeAllianceAgreements(diplomacy).reduce((highest, [, agreement]) => Math.max(highest, agreement.level), 0);
}

export function setAllianceAgreement(diplomacy: Diplomacy, type: AllianceType, agreement: AllianceAgreement): void {
  diplomacy.alliances ??= {};
  diplomacy.alliances[type] = agreement;
  if (diplomacy.allianceType === type) {
    delete diplomacy.allianceType;
    delete diplomacy.allianceTurns;
    delete diplomacy.alliancePoints;
    delete diplomacy.allianceLevel;
    delete diplomacy.allianceResearchTurns;
  }
}

export function clearAllianceAgreements(diplomacy: Diplomacy): void {
  delete diplomacy.alliances;
  delete diplomacy.allianceType;
  delete diplomacy.allianceTurns;
  delete diplomacy.alliancePoints;
  delete diplomacy.allianceLevel;
  delete diplomacy.allianceResearchTurns;
}
