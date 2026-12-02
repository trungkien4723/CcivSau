export interface SpyPromotionDef {
  id: string;
  name: string;
  desc: string;
  requiresRuleset?: 'riseAndFall' | 'gatheringStorm';
}

/** Standard Spy promotions plus the three Rise & Fall operation-specific promotions. */
export const SPY_PROMOTIONS: SpyPromotionDef[] = [
  { id: 'aceDriver', name: 'Ace Driver', desc: 'If caught on a mission, greatly improves the Spy’s chance to escape.' },
  { id: 'catBurglar', name: 'Cat Burglar', desc: 'Steal Great Works as if two Spy levels higher.' },
  { id: 'conArtist', name: 'Con Artist', desc: 'Siphon Funds as if two Spy levels higher.' },
  { id: 'demolitions', name: 'Demolitions', desc: 'Sabotage Production as if two Spy levels higher.' },
  { id: 'disguise', name: 'Disguise', desc: 'Takes no time to establish a presence in an enemy city.' },
  { id: 'guerrillaLeader', name: 'Guerrilla Leader', desc: 'Recruit Partisans as if two Spy levels higher.' },
  { id: 'covertAction', name: 'Covert Action', desc: 'Foment Unrest as if two Spy levels higher.', requiresRuleset: 'riseAndFall' },
  { id: 'licenseToKill', name: 'License to Kill', desc: 'Neutralize Governor as if two Spy levels higher.', requiresRuleset: 'riseAndFall' },
  { id: 'linguist', name: 'Linguist', desc: 'Reduces the duration of Spy missions by 25%.' },
  { id: 'quartermaster', name: 'Quartermaster', desc: 'Spies operating in home territory act one level higher.' },
  { id: 'rocketScientist', name: 'Rocket Scientist', desc: 'Disrupt Rocketry as if two Spy levels higher.' },
  { id: 'seduction', name: 'Seduction', desc: 'Counterspy as if two Spy levels higher.' },
  { id: 'satchelCharges', name: 'Satchel Charges', desc: 'Breach Dam as if two Spy levels higher.', requiresRuleset: 'gatheringStorm' },
  { id: 'smearCampaign', name: 'Smear Campaign', desc: 'Fabricate Scandal as if two Spy levels higher.', requiresRuleset: 'riseAndFall' },
  { id: 'technologist', name: 'Technologist', desc: 'Steal Tech Boost as if two Spy levels higher.' },
];

export const SPY_PROMOTION_BY_ID: Record<string, SpyPromotionDef> =
  Object.fromEntries(SPY_PROMOTIONS.map((promotion) => [promotion.id, promotion]));
