export interface SpyPromotionDef {
  id: string;
  name: string;
  desc: string;
}

/** The eleven promotion choices in the Standard Rules Spy pool. */
export const SPY_PROMOTIONS: SpyPromotionDef[] = [
  { id: 'aceDriver', name: 'Ace Driver', desc: 'If caught on a mission, greatly improves the Spy’s chance to escape.' },
  { id: 'catBurglar', name: 'Cat Burglar', desc: 'Steal Great Works as if two Spy levels higher.' },
  { id: 'conArtist', name: 'Con Artist', desc: 'Siphon Funds as if two Spy levels higher.' },
  { id: 'demolitions', name: 'Demolitions', desc: 'Sabotage Production as if two Spy levels higher.' },
  { id: 'disguise', name: 'Disguise', desc: 'Takes no time to establish a presence in an enemy city.' },
  { id: 'guerrillaLeader', name: 'Guerrilla Leader', desc: 'Recruit Partisans as if two Spy levels higher.' },
  { id: 'linguist', name: 'Linguist', desc: 'Reduces the duration of Spy missions by 25%.' },
  { id: 'quartermaster', name: 'Quartermaster', desc: 'Spies operating in home territory act one level higher.' },
  { id: 'rocketScientist', name: 'Rocket Scientist', desc: 'Disrupt Rocketry as if two Spy levels higher.' },
  { id: 'seduction', name: 'Seduction', desc: 'Counterspy as if two Spy levels higher.' },
  { id: 'technologist', name: 'Technologist', desc: 'Steal Tech Boost as if two Spy levels higher.' },
];

export const SPY_PROMOTION_BY_ID: Record<string, SpyPromotionDef> =
  Object.fromEntries(SPY_PROMOTIONS.map((promotion) => [promotion.id, promotion]));
