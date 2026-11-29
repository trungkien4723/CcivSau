import type { Civ, GameState, Religion } from './types';

/**
 * Founder/Enhancer beliefs normally belong to the civilization that founded
 * the Religion. Mvemba also receives them after one Religion is the majority
 * Religion in more than half of Kongo's cities.
 */
export function founderBeliefReligions(state: GameState, civ: Civ): Religion[] {
  const religions = new Map<number, Religion>();
  for (const religion of state.religions) {
    if (religion.founder === civ.id || religion.id === civ.religion) religions.set(religion.id, religion);
  }

  if (civ.civ !== 'kongo' || civ.leader !== 'Mvemba a Nzinga') return [...religions.values()];
  const ownedCities = state.cities.filter((city) => city.owner === civ.id);
  if (!ownedCities.length) return [...religions.values()];
  for (const religion of state.religions) {
    const majorityCities = ownedCities.filter((city) => city.religion === religion.id).length;
    if (majorityCities * 2 > ownedCities.length) religions.set(religion.id, religion);
  }
  return [...religions.values()];
}

export function receivesFounderBelief(state: GameState, civ: Civ, beliefId: string, religionId?: number): boolean {
  return founderBeliefReligions(state, civ).some((religion) =>
    (religionId === undefined || religion.id === religionId) && religion.beliefs.includes(beliefId));
}
