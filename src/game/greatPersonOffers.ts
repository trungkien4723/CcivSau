import type { GameState, GreatPersonClass, GreatPersonDef } from './types';
import { GREAT_PEOPLE, GREAT_PERSON_BY_ID } from './data/greatPeople';
import { contentPackIncludes, rulesetIncludes } from './ruleset';
import { hashString, RNG } from './rng';

const GREAT_PERSON_ERA_ORDER = ['ancient', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'atomic', 'information', 'future'];

export function isGreatPersonTaken(state: GameState, def: GreatPersonDef): boolean {
  return state.civs.some((civ) => civ.greatPeopleRecruited?.includes(`${def.class}:${def.id}`));
}

/** One shared offer per class; it stays offered until some civilization claims it. */
export function currentGreatPersonOffer(state: GameState, cls: GreatPersonClass): GreatPersonDef | undefined {
  state.greatPeopleOffers ??= {};
  const storedId = state.greatPeopleOffers[cls];
  const stored = storedId ? GREAT_PERSON_BY_ID[storedId] : undefined;
  if (stored && stored.class === cls && rulesetIncludes(state, stored.requiresRuleset) &&
      contentPackIncludes(state, stored.requiresContentPack) && !isGreatPersonTaken(state, stored)) return stored;

  const eraIndex = (era: string) => GREAT_PERSON_ERA_ORDER.indexOf(era);
  const worldEra = eraIndex(state.worldEra);
  // Keep unclaimed offers from their original era. Once one is claimed, move
  // forward to the later of that person's era and the current World Era.
  const minimumEra = stored ? Math.max(eraIndex(stored.era), worldEra) : Math.max(1, worldEra);
  const candidates = GREAT_PEOPLE.filter((person) => person.class === cls && rulesetIncludes(state, person.requiresRuleset) &&
    contentPackIncludes(state, person.requiresContentPack) && !isGreatPersonTaken(state, person))
    .filter((person) => eraIndex(person.era) >= minimumEra && eraIndex(person.era) <= worldEra + 1)
    .sort((a, b) => eraIndex(a.era) - eraIndex(b.era) || a.cost - b.cost);
  const firstEra = candidates[0] ? eraIndex(candidates[0].era) : -1;
  const sameEra = candidates.filter((person) => eraIndex(person.era) === firstEra);
  const claimedInClass = state.civs.reduce((count, civ) => count +
    civ.greatPeopleRecruited.filter((entry) => entry.startsWith(`${cls}:`)).length, 0);
  // Selecting or merely viewing an offer must not consume the main gameplay RNG.
  const offerSeed = (state.seed ^ hashString(`${cls}:${worldEra}:${claimedInClass}`)) >>> 0;
  const rng = new RNG(offerSeed);
  const offer = sameEra.length ? rng.pick(sameEra) : undefined;
  if (offer) state.greatPeopleOffers[cls] = offer.id;
  else delete state.greatPeopleOffers[cls];
  return offer;
}
