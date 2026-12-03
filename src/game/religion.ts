import { hasActivePolicy } from './government';
import type { City, Civ, GameState, MapSizeId, Religion, Unit } from './types';
import { BELIEFS, BELIEF_BY_ID, RELIGION_COLORS, RELIGION_NAMES, PANTHEONS, FOUNDER_BELIEFS, FOLLOWER_BELIEFS, WORSHIP_BELIEFS, ENHANCER_BELIEFS } from './data/religions';
import { hasSuzerainBonus } from './mods';
import { expandCityStateBordersForEnvoys } from './borders';
import { getCiv, getTile, isAtWar, tileDistance } from './map';
import { hexDistance } from './hex';
import { triggerBoost } from './boosts';
import { removeUnit, spawnUnit } from './spawn';
import { DISTRICT_BY_ID } from './data/districts';
import { cityBuildingIsPillaged, cityBuildings } from './yields';
import { progressCityStateQuests } from './cityStateQuests';
import { addEraScore } from './moments';
import { syncSuzerainWars } from './diplomacy';
import { envoyAssignmentMultiplier, hasGovernorPromotion } from './governors';
import { hasActiveAlliance, allianceAgreement } from './alliances';
import { normalAgeDedicationApplies } from './dedications';
import { transferGreatWorksWithCity } from './greatWorks';
import { founderBeliefReligions } from './beliefAccess';
import { gameSpeedCostMultiplier } from './speed';
import { gameHasExpansion } from './ruleset';

const CITY_RELIC_SLOTS: Readonly<Record<string, number>> = {
  montStMichel: 2,
  stBasilsCathedral: 3,
};

function cityRelicSlotSources(state: GameState, city: City, ownerId: number): string[] {
  const slots: string[] = [];
  if (city.isCapital) {
    const palaceSlots = getCiv(state, ownerId)?.civ === 'kongo' ? 5 : 1;
    for (let index = 0; index < palaceSlots; index++) slots.push(`building:palace:${index}`);
  }
  const buildings = cityBuildings(state, city);
  const relicBuilding = ['temple', 'prasat', 'staveChurch'].find((id) => buildings.includes(id));
  if (relicBuilding) slots.push(`building:${relicBuilding}:0`);
  for (const tile of state.tiles) {
    if (tile.owner !== ownerId || tile.cityId !== city.id || !tile.wonder) continue;
    for (let index = 0; index < (CITY_RELIC_SLOTS[tile.wonder] ?? 0); index++) {
      slots.push(`wonder:${tile.wonder}:${index}`);
    }
  }
  return slots;
}

function syncCityRelicSlots(state: GameState, city: City, ownerId: number): string[] {
  const availableSlots = cityRelicSlotSources(state, city, ownerId);
  const stored = Math.max(0, city.relicsStored ?? 0);
  const slots = new Set(availableSlots);
  const occupied = (city.relicSlotSources ?? []).filter((source, index, all) =>
    slots.has(source) && all.indexOf(source) === index &&
    !(state.greatWorks ?? []).some((work) => work.cityId === city.id && work.slotSource === source));
  // Older saves only stored an empire/city count. Migrate it into currently
  // available physical slots, preserving the old Palace marker where possible.
  if (!city.relicSlotSources && (city.relicsInPalaceSlot ?? 0) > 0 && availableSlots.includes('building:palace:0') &&
      !(state.greatWorks ?? []).some((work) => work.cityId === city.id && work.slotSource === 'building:palace:0')) {
    occupied.unshift('building:palace:0');
  }
  for (const source of availableSlots) {
    if (occupied.length >= stored) break;
    if (occupied.includes(source) || (state.greatWorks ?? []).some((work) => work.cityId === city.id && work.slotSource === source)) continue;
    occupied.push(source);
  }
  city.relicSlotSources = occupied.slice(0, stored);
  city.relicsInPalaceSlot = city.relicSlotSources.filter((source) => source.startsWith('building:palace:')).length;
  return city.relicSlotSources;
}

function storeOneRelicInCity(state: GameState, city: City, ownerId: number): boolean {
  const current = syncCityRelicSlots(state, city, ownerId);
  const occupied = new Set(current);
  const source = cityRelicSlotSources(state, city, ownerId).find((slot) => !occupied.has(slot) &&
    !(state.greatWorks ?? []).some((work) => work.cityId === city.id && work.slotSource === slot));
  if (!source) return false;
  city.relicsStored = (city.relicsStored ?? 0) + 1;
  city.relicSlotSources = [...current, source];
  city.relicsInPalaceSlot = city.relicSlotSources.filter((source) => source.startsWith('building:palace:')).length;
  return true;
}

function hasFreeRelicSlot(state: GameState, city: City, ownerId: number): boolean {
  const occupied = new Set(syncCityRelicSlots(state, city, ownerId));
  return cityRelicSlotSources(state, city, ownerId).some((slot) => !occupied.has(slot) &&
    !(state.greatWorks ?? []).some((work) => work.cityId === city.id && work.slotSource === slot));
}

/** Number of Swedish Relics whose physical building/Wonder is automatically themed. */
export function swedishThemedRelicCount(state: GameState, civ: Civ, city: City): number {
  if (civ.civ !== 'sweden' || city.owner !== civ.id) return 0;
  const sources = syncCityRelicSlots(state, city, civ.id);
  const slotsByGroup = new Map<string, string[]>();
  for (const source of cityRelicSlotSources(state, city, civ.id)) {
    const group = source.split(':').slice(0, 2).join(':');
    const slots = slotsByGroup.get(group) ?? [];
    slots.push(source);
    slotsByGroup.set(group, slots);
  }
  let themed = 0;
  for (const [group, slots] of slotsByGroup) {
    const [kind] = group.split(':');
    if (slots.length < (kind === 'wonder' ? 2 : 3)) continue;
    const relicsInGroup = sources.filter((source) => source.startsWith(`${group}:`)).length +
      (state.greatWorks ?? []).filter((work) => work.ownerId === civ.id && work.cityId === city.id &&
        work.type === 'relic' && work.slotSource?.startsWith(`${group}:`)).length;
    if (relicsInGroup >= slots.length) themed += relicsInGroup;
  }
  return themed;
}

/** Relics may be housed in the Palace's general slot or a dedicated Wonder slot. */
export function canStoreRelic(state: GameState, civ: Civ): boolean {
  return state.cities.some((city) => city.owner === civ.id && hasFreeRelicSlot(state, city, civ.id));
}

/** Place a new Relic in the first available owned city slot and update the empire total. */
export function addRelic(state: GameState, civ: Civ, notify = true): boolean {
  const cities = state.cities.filter((city) => city.owner === civ.id);
  for (const city of cities) {
    if (!storeOneRelicInCity(state, city, civ.id)) continue;
    civ.relics += 1;
    if (notify) {
      state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `A Relic has been housed in ${city.name}.`, type: 'faith', q: city.q, r: city.r,
      });
    }
    return true;
  }
  return false;
}

export function housedRelicCount(state: GameState, civ: Civ): number {
  return state.cities.filter((city) => city.owner === civ.id)
    .reduce((sum, city) => sum + (city.relicsStored ?? 0), 0);
}

/** Restore legacy empire totals into currently free slots without duplicating the total. */
export function restoreRelicSlots(state: GameState, civ: Civ): void {
  for (const city of state.cities.filter((entry) => entry.owner === civ.id)) syncCityRelicSlots(state, city, civ.id);
  let unplaced = Math.max(0, civ.relics - housedRelicCount(state, civ));
  for (const city of state.cities) {
    if (!unplaced || city.owner !== civ.id) continue;
    while (unplaced > 0 && storeOneRelicInCity(state, city, civ.id)) unplaced--;
  }
}

/** Add physical slot provenance to saves that only persisted the city Relic count. */
export function initializeRelicSlotSources(state: GameState, civ: Civ): void {
  for (const city of state.cities.filter((entry) => entry.owner === civ.id)) syncCityRelicSlots(state, city, civ.id);
}

/** Transfer a city's stored Relics, then place them in the new owner's first free slots. */
export function transferStoredRelicOwnership(
  state: GameState,
  city: City,
  newOwnerId: number,
  oldOwnerId = city.owner,
  preservePalaceRelic = false,
): void {
  const count = city.relicsStored ?? 0;
  if (oldOwnerId === newOwnerId) return;
  // Military capture changes the city's owner and Wonder tile owners before
  // this helper runs, so preserve the pre-transfer source records without
  // trying to validate them against the now-new owner's slot set.
  const oldSources = city.relicSlotSources ?? [];
  const oldOwner = getCiv(state, oldOwnerId);
  const newOwner = getCiv(state, newOwnerId);
  if (!count) {
    if (newOwner) transferGreatWorksWithCity(state, city, newOwner, oldOwner);
    return;
  }
  const palaceRelicCount = oldSources.filter((source) => source.startsWith('building:palace:')).length ||
    Math.min(count, city.relicsInPalaceSlot ?? 0);
  const palaceRelicTargets: City[] = [];
  if (preservePalaceRelic && oldOwner) {
    // The Palace moves to the previous owner's replacement Capital. Kongo's
    // Palace has five general Great Work slots, each of which can hold a Relic.
    for (let index = 0; index < palaceRelicCount; index++) {
      const target = state.cities.find((candidate) => candidate.owner === oldOwner.id &&
        hasFreeRelicSlot(state, candidate, oldOwner.id));
      if (!target || !storeOneRelicInCity(state, target, oldOwner.id)) break;
      palaceRelicTargets.push(target);
    }
  }
  const retainedPalaceRelics = palaceRelicTargets.length;
  const transferredRelics = count - retainedPalaceRelics;
  if (oldOwner) oldOwner.relics = Math.max(0, oldOwner.relics - transferredRelics);
  if (newOwner) {
    // Free the captured city's legacy Relic sources before transferring Great
    // Work records, so those records can correctly reuse an emptied Palace slot.
    city.relicsStored = 0;
    city.relicSlotSources = [];
    city.relicsInPalaceSlot = 0;
    transferGreatWorksWithCity(state, city, newOwner, oldOwner);
    newOwner.relics += transferredRelics;
    // A captured city's slot may not be valid for the recipient; preserve its
    // work total and place only what fits in the recipient's available slots.
    for (let i = 0; i < transferredRelics; i++) {
      let placed = false;
      for (const target of state.cities) {
        if (target.owner !== newOwner.id || !storeOneRelicInCity(state, target, newOwner.id)) continue;
        placed = true;
        break;
      }
      if (!placed) break;
    }
  }
}

export const PANTHEON_COST = 25;
export const RELIGION_FAITH_COST = 200;
export const MISSIONARY_FAITH_COST = 150;
export const ATHEISM_PRESSURE_PER_POP = 50;

const RELIGIONS_BY_MAP_SIZE: Record<MapSizeId, number> = {
  duel: 2, tiny: 3, small: 4, standard: 5, large: 6, huge: 7,
};

export function religionCapacity(state: GameState): number {
  return RELIGIONS_BY_MAP_SIZE[state.mapSize ?? 'standard'];
}

export function religionById(state: GameState, id: number | null | undefined): Religion | undefined {
  if (id === null || id === undefined) return undefined;
  return state.religions.find((r) => r.id === id);
}

function citadelRejectsReligion(state: GameState, city: City, religionId: number): boolean {
  const religion = religionById(state, religionId);
  return !!religion && religion.founder !== city.owner &&
    hasGovernorPromotion(state, city.id, 'moksha', 'citadelOfGod');
}

export function religionName(state: GameState, id: number | null | undefined): string {
  return religionById(state, id)?.name ?? 'No religion';
}

export function availableReligionNames(state: GameState): string[] {
  const used = new Set(state.religions.map((r) => r.name));
  return RELIGION_NAMES.filter((n) => !used.has(n));
}

export function beliefDescription(state: GameState, beliefId: string): string {
  if (!gameHasExpansion(state, 'gatheringStorm')) {
    const legacyDescriptions: Record<string, string> = {
      earthGoddess: '+1 Faith from tiles with Charming or Breathtaking Appeal.',
      goddessOfFestivals: '+1 Food from Wine, Incense, Cocoa, Tobacco, Coffee, and Tea Plantations.',
      goddessOfTheHunt: '+1 Food from Camps.',
      godOfCraftsmen: '+1 Production from Mines over Strategic resources.',
      ladyOfTheReeds: '+1 Production from Marsh, Oasis, and Floodplains.',
      choralMusic: 'Shrines and Temples provide Culture equal to their intrinsic Faith output.',
      feedTheWorld: 'Shrines and Temples provide Food equal to their intrinsic Faith output.',
      religiousCommunity: 'Shrines and Temples each provide +1 Housing.',
      tithe: '+1 Gold for every 4 Followers of this Religion.',
      workEthic: '+1% Production for each Citizen following this Religion in the city, up to +15%.',
      warriorMonks: 'Allows spending Faith to train Warrior Monks.',
      worldChurch: '+1 Culture for every 5 Followers of this Religion in other civilizations.',
      crossCulturalDialogue: '+1 Science for every 5 Followers of this Religion in other civilizations.',
      pilgrimage: '+2 Faith for every city in another civilization or City-State following this Religion.',
      pagoda: 'Allows construction or Faith purchase of a Pagoda (+3 Faith, +1 Housing).',
      gurdwara: 'Allows construction or Faith purchase of a Gurdwara (+3 Faith, +2 Food).',
    };
    if (legacyDescriptions[beliefId]) return legacyDescriptions[beliefId];
  }
  return BELIEF_BY_ID[beliefId]?.desc ?? '';
}

export function availableBeliefs(state: GameState, kind: 'founder' | 'follower' | 'worship' | 'enhancer'): string[] {
  const used = new Set<string>();
  for (const r of state.religions) for (const b of r.beliefs) used.add(b);
  const list = kind === 'founder' ? FOUNDER_BELIEFS : kind === 'follower' ? FOLLOWER_BELIEFS :
    kind === 'worship' ? WORSHIP_BELIEFS : ENHANCER_BELIEFS;
  const ruleset = state.ruleset ?? 'gatheringStorm';
  return list.filter((belief) => !used.has(belief.id) &&
    (!belief.availableRulesets || belief.availableRulesets.includes(ruleset))).map((belief) => belief.id);
}

export function evangelizeBeliefOptions(state: GameState, unit: Unit): string[] {
  if (unit.type !== 'apostle' || !unit.religion || unit.moves <= 0 || (unit.charges ?? 0) < 3) return [];
  const religion = religionById(state, unit.religion);
  if (!religion || religion.beliefs.length >= 4) return [];
  const existingKinds = new Set(religion.beliefs.map((id) => BELIEF_BY_ID[id]?.kind).filter(Boolean));
  return (['founder', 'worship', 'enhancer'] as const)
    .filter((kind) => !existingKinds.has(kind))
    .flatMap((kind) => availableBeliefs(state, kind));
}

export function evangelizeBelief(state: GameState, unit: Unit, beliefId: string): { ok: boolean; reason?: string } {
  const options = evangelizeBeliefOptions(state, unit);
  if (!options.includes(beliefId)) {
    if (unit.type !== 'apostle') return { ok: false, reason: 'Only an Apostle can Evangelize a Belief.' };
    if ((unit.charges ?? 0) < 3) return { ok: false, reason: 'An Apostle needs at least 3 Spread charges to Evangelize.' };
    if (!unit.moves) return { ok: false, reason: 'This Apostle has no movement remaining.' };
    return { ok: false, reason: 'No eligible unused Founder, Worship, or Enhancer belief is available.' };
  }
  const religion = religionById(state, unit.religion);
  if (!religion) return { ok: false, reason: 'This Apostle has no Religion.' };
  religion.beliefs.push(beliefId);
  if (religion.beliefs.length === 4) {
    const worldFirst = !state.religions.some((other) => other.id !== religion.id && other.beliefs.length >= 4);
    addEraScore(state, getCiv(state, religion.founder)!, worldFirst ? 4 : 3,
      worldFirst ? `First Religion in the world to adopt all Beliefs: ${religion.name}` : `Completed all Beliefs for ${religion.name}`);
  }
  removeUnit(state, unit);
  return { ok: true };
}

export function canLaunchInquisition(state: GameState, unit: Unit): boolean {
  const religion = religionById(state, unit.religion);
  const minimumCharges = hasActivePolicy(getCiv(state, unit.owner), 'inquisition') ? 1 : 3;
  return unit.type === 'apostle' && !!religion && !religion.inquisitionLaunched &&
    unit.moves > 0 && (unit.charges ?? 0) >= minimumCharges;
}

export function launchInquisition(state: GameState, unit: Unit): { ok: boolean; reason?: string } {
  if (!canLaunchInquisition(state, unit)) {
    if (unit.type !== 'apostle') return { ok: false, reason: 'Only an Apostle can launch an Inquisition.' };
    const minimumCharges = hasActivePolicy(getCiv(state, unit.owner), 'inquisition') ? 1 : 3;
    if ((unit.charges ?? 0) < minimumCharges) return { ok: false, reason: `An Apostle needs at least ${minimumCharges} Spread charge${minimumCharges === 1 ? '' : 's'} to launch an Inquisition.` };
    if (unit.religion && religionById(state, unit.religion)?.inquisitionLaunched) return { ok: false, reason: 'This Religion has already launched an Inquisition.' };
    return { ok: false, reason: 'This Apostle cannot launch an Inquisition.' };
  }
  const religion = religionById(state, unit.religion);
  if (!religion) return { ok: false, reason: 'This Apostle has no Religion.' };
  const founder = getCiv(state, religion.founder);
  if (founder) {
    const worldFirst = !state.religions.some((other) => other.id !== religion.id && other.inquisitionLaunched);
    addEraScore(state, founder, worldFirst ? 2 : 1,
      worldFirst ? `Launched the world’s first Inquisition for ${religion.name}` : `Launched an Inquisition for ${religion.name}`);
  }
  religion.inquisitionLaunched = true;
  removeUnit(state, unit);
  return { ok: true };
}

export function canRemoveHeresy(state: GameState, unit: Unit): boolean {
  if (unit.type !== 'inquisitor' || !unit.religion || !unit.moves || (unit.charges ?? 0) <= 0) return false;
  const city = state.cities.find((candidate) => candidate.owner === unit.owner && candidate.q === unit.q && candidate.r === unit.r);
  return !!city && city.religion === unit.religion &&
    Object.entries(city.pressure).some(([id, pressure]) => id !== String(unit.religion) && id !== 'atheism' &&
      pressure > 0 && !citadelRejectsReligion(state, city, Number(id)));
}

export function removeHeresy(state: GameState, unit: Unit): { ok: boolean; reason?: string } {
  if (unit.type !== 'inquisitor' || !unit.religion) return { ok: false, reason: 'Only an Inquisitor can Remove Heresy.' };
  if (!unit.moves) return { ok: false, reason: 'This unit has no movement remaining.' };
  if (!unit.charges || unit.charges <= 0) return { ok: false, reason: 'No charges left.' };
  const city = state.cities.find((candidate) => candidate.owner === unit.owner && candidate.q === unit.q && candidate.r === unit.r);
  if (!city || city.religion !== unit.religion) return { ok: false, reason: 'Move into one of your cities following this Religion.' };
  const hasForeignPressure = Object.entries(city.pressure).some(([id, pressure]) => id !== String(unit.religion) && id !== 'atheism' &&
    pressure > 0 && !citadelRejectsReligion(state, city, Number(id)));
  if (!hasForeignPressure) return { ok: false, reason: 'There is no Heresy to remove in this city.' };
  const foreignPressureRetention = getCiv(state, unit.owner)?.civ === 'spain' ? 0 : 0.25;
  for (const [id, pressure] of Object.entries(city.pressure)) {
    if (id !== String(unit.religion) && id !== 'atheism' && !citadelRejectsReligion(state, city, Number(id))) {
      city.pressure[id] = pressure * foreignPressureRetention;
    }
  }
  updateCityMajority(state, city);
  unit.charges -= 1;
  unit.moves = 0;
  unit.movedThisTurn = true;
  unit.hasMovedThisTurn = true;
  if (unit.charges <= 0) removeUnit(state, unit);
  return { ok: true };
}

export function availablePantheons(state: GameState): string[] {
  const used = new Set(state.civs.map((c) => c.pantheon).filter(Boolean) as string[]);
  const ruleset = state.ruleset ?? 'gatheringStorm';
  return PANTHEONS.filter((belief) => !used.has(belief.id) &&
    (!belief.availableRulesets || belief.availableRulesets.includes(ruleset)) &&
    (belief.id !== 'fireGoddess' || gameHasExpansion(state, 'gatheringStorm'))).map((belief) => belief.id);
}

export function pantheonFaithCost(state: GameState): number {
  return Math.floor(PANTHEON_COST * gameSpeedCostMultiplier(state.gameSpeed));
}

export function canFoundPantheon(state: GameState, civ: Civ): boolean {
  return !civ.pantheon && !civ.religion && civ.faith >= pantheonFaithCost(state) && civ.alive;
}

export function foundPantheon(state: GameState, civ: Civ, beliefId: string): { ok: boolean; reason?: string } {
  if (civ.pantheon) return { ok: false, reason: 'You already have a pantheon.' };
  if (civ.religion) return { ok: false, reason: 'You have already founded a religion.' };
  const cost = pantheonFaithCost(state);
  if (civ.faith < cost) return { ok: false, reason: `Requires ${cost} Faith.` };
  const belief = BELIEF_BY_ID[beliefId];
  if (!belief || belief.kind !== 'pantheon' || !availablePantheons(state).includes(beliefId)) {
    return { ok: false, reason: 'This Pantheon is not available in the selected ruleset.' };
  }
  civ.faith -= cost;
  civ.pantheon = beliefId;
  triggerBoost(state, civ.id, 'pantheon');
  if (beliefId === 'fertilityRites' || beliefId === 'religiousSettlements') {
    const capital = state.cities.find((city) => city.owner === civ.id && city.isCapital);
    if (capital) spawnUnit(state, civ.id, beliefId === 'fertilityRites' ? 'builder' : 'settler', capital.q, capital.r);
  }
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `Pantheon founded: ${belief.name}. ${belief.desc}`, type: 'faith',
    });
  }
  return { ok: true };
}

function cityHasHolySite(state: GameState, city: City): boolean {
  return state.tiles.some((tile) =>
    tile.cityId === city.id && tile.district?.complete &&
      (tile.district.type === 'holySite' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'holySite'),
  );
}

function cityHasStonehenge(state: GameState, city: City): boolean {
  return state.tiles.some((tile) => tile.cityId === city.id && tile.wonder === 'stonehenge');
}

function cityCanHostReligion(state: GameState, city: City): boolean {
  return cityHasHolySite(state, city) || cityHasStonehenge(state, city);
}

export function canFoundReligion(state: GameState, civ: Civ, free = false): { ok: boolean; reason?: string } {
  if (civ.civ === 'kongo' && civ.leader === 'Mvemba a Nzinga') {
    return { ok: false, reason: 'Mvemba a Nzinga cannot found a Religion.' };
  }
  if (civ.religion) return { ok: false, reason: 'You have already founded a religion.' };
  if (state.religions.length >= religionCapacity(state)) return { ok: false, reason: 'No religions remain to be founded for this map size.' };
  if (!free && civ.faith < RELIGION_FAITH_COST) return { ok: false, reason: `Requires ${RELIGION_FAITH_COST} Faith.` };
  if (!state.cities.some((city) => city.owner === civ.id && cityCanHostReligion(state, city))) {
    return { ok: false, reason: 'Requires a completed Holy Site or Stonehenge.' };
  }
  return { ok: true };
}

export function foundReligion(
  state: GameState,
  civ: Civ,
  opts: { name?: string; beliefs?: string[]; holyCityId?: number; free?: boolean } = {},
): { ok: boolean; reason?: string; religion?: Religion } {
  const check = canFoundReligion(state, civ, opts.free);
  if (!check.ok) return check;
  const names = availableReligionNames(state);
  const name = opts.name && names.includes(opts.name) ? opts.name : names[0];
  if (!name) return { ok: false, reason: 'No religion names remain.' };
  const holyCity = opts.holyCityId !== undefined
    ? state.cities.find((city) => city.id === opts.holyCityId && city.owner === civ.id && cityCanHostReligion(state, city))
    : state.cities.find((city) => city.owner === civ.id && city.buildings.includes('temple') && !cityBuildingIsPillaged(city, 'temple') && cityHasHolySite(state, city)) ??
      state.cities.find((city) => city.owner === civ.id && cityCanHostReligion(state, city));
  if (!holyCity) return { ok: false, reason: 'Choose a city with a completed Holy Site or Stonehenge.' };
  const chosen: string[] = [];
  const wanted = opts.beliefs ?? [];
  for (const b of wanted) {
    const def = BELIEF_BY_ID[b];
    if (!def || (def.kind !== 'founder' && def.kind !== 'follower' && def.kind !== 'worship' && def.kind !== 'enhancer')) {
      return { ok: false, reason: 'Invalid founding belief.' };
    }
    if (chosen.length >= 2) {
      return { ok: false, reason: 'Choose exactly one Follower belief and one other belief.' };
    }
    if (chosen.some((id) => BELIEF_BY_ID[id]?.kind === def.kind)) {
      return { ok: false, reason: `Only one ${def.kind} belief may be chosen when founding.` };
    }
    if (!availableBeliefs(state, def.kind).includes(b)) {
      return { ok: false, reason: 'That belief is already taken.' };
    }
    chosen.push(b);
  }
  const selectedKinds = chosen.map((id) => BELIEF_BY_ID[id]?.kind);
  if (selectedKinds.filter((kind) => kind === 'follower').length > 1 || selectedKinds.length > 2 ||
    selectedKinds.some((kind) => kind === undefined)) {
    return { ok: false, reason: 'Choose exactly one Follower belief and one Founder, Worship, or Enhancer belief.' };
  }
  if (!chosen.some((id) => BELIEF_BY_ID[id]?.kind === 'follower')) {
    const available = availableBeliefs(state, 'follower');
    if (!available.length) return { ok: false, reason: 'No Follower beliefs remain.' };
    chosen.push(available[0]);
  }
  if (chosen.length < 2) {
    const other = (['founder', 'worship', 'enhancer'] as const)
      .flatMap((kind) => availableBeliefs(state, kind))
      .find((id) => !chosen.includes(id));
    if (!other) return { ok: false, reason: 'No additional beliefs remain.' };
    chosen.push(other);
  }
  if (chosen.length !== 2 || !chosen.some((id) => BELIEF_BY_ID[id]?.kind === 'follower') ||
    chosen.filter((id) => BELIEF_BY_ID[id]?.kind !== 'follower').length !== 1) {
    return { ok: false, reason: 'Choose exactly one Follower belief and one Founder, Worship, or Enhancer belief.' };
  }
  civ.faith -= opts.free ? 0 : RELIGION_FAITH_COST;
  const religion: Religion = {
    id: state.nextReligionId++,
    name,
    founder: civ.id,
    holyCity: holyCity.id,
    beliefs: chosen,
    color: RELIGION_COLORS[state.religions.length % RELIGION_COLORS.length],
  };
  const worldFirstReligion = state.religions.length === 0;
  state.religions.push(religion);
  addEraScore(state, civ, worldFirstReligion ? 3 : 2,
    worldFirstReligion ? 'Founded the world’s first Religion' : 'Founded a Religion');
  civ.religion = religion.id;
  civ.flags['religionFounded'] = 1;
  for (const city of state.cities) {
    if (city.owner !== civ.id || (city.id !== holyCity.id && !cityHasHolySite(state, city))) continue;
    const previousReligion = city.religion;
    city.religion = religion.id;
    awardReligiousConversionMoments(state, city, previousReligion, religion.id);
    const otherPressure = Object.entries(city.pressure)
      .filter(([id]) => id !== String(religion.id))
      .reduce((sum, [, pressure]) => sum + Math.max(0, pressure), 0);
    city.pressure[String(religion.id)] = Math.max(
      city.pressure[String(religion.id)] ?? 0,
      otherPressure + 1,
      200 * city.pop,
    );
  }
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `${name} has been founded in ${holyCity.name}!`, type: 'religion', q: holyCity.q, r: holyCity.r,
    });
  }
  triggerBoost(state, civ.id, 'religion');
  return { ok: true, religion };
}

export function canFoundReligionWithProphet(state: GameState, unit: Unit): { ok: boolean; reason?: string; city?: City } {
  if (unit.type !== 'greatProphet' || unit.owner < 0) return { ok: false, reason: 'Only a Great Prophet can found a Religion.' };
  if (unit.moves <= 0) return { ok: false, reason: 'The Great Prophet has no movement remaining.' };
  const tile = getTile(state, unit.q, unit.r);
  if (!tile || tile.owner !== unit.owner) return { ok: false, reason: 'Activate the Great Prophet on your Holy Site or Stonehenge.' };
  const atHolySite = !!tile.district?.complete &&
    (tile.district.type === 'holySite' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'holySite');
  const atStonehenge = tile.wonder === 'stonehenge';
  if (!atHolySite && !atStonehenge) return { ok: false, reason: 'Activate the Great Prophet on your Holy Site or Stonehenge.' };
  const city = tile.cityId === undefined ? undefined : state.cities.find((candidate) => candidate.id === tile.cityId && candidate.owner === unit.owner);
  if (!city) return { ok: false, reason: 'The Holy Site or Stonehenge must belong to one of your cities.' };
  const civ = getCiv(state, unit.owner);
  if (!civ) return { ok: false, reason: 'No civilization owns this Great Prophet.' };
  const check = canFoundReligion(state, civ, true);
  return check.ok ? { ok: true, city } : { ok: false, reason: check.reason };
}

export function foundReligionWithProphet(
  state: GameState,
  unit: Unit,
  name: string,
  beliefs: string[],
): { ok: boolean; reason?: string } {
  const check = canFoundReligionWithProphet(state, unit);
  if (!check.ok || !check.city) return { ok: false, reason: check.reason };
  const civ = getCiv(state, unit.owner);
  if (!civ) return { ok: false, reason: 'No civilization owns this Great Prophet.' };
  const result = foundReligion(state, civ, { name, beliefs, holyCityId: check.city.id, free: true });
  if (!result.ok) return { ok: false, reason: result.reason };
  removeUnit(state, unit);
  return { ok: true };
}

/** Adds religious pressure to a city and updates its majority religion. */
export function spreadReligion(state: GameState, religionId: number, city: City, amount: number, bypassCitadel = false): void {
  const rel = religionById(state, religionId);
  if (!rel || !city || (!bypassCitadel && citadelRejectsReligion(state, city, religionId))) return;
  const key = String(religionId);
  city.pressure[key] = (city.pressure[key] ?? 0) + amount;
  updateCityMajority(state, city);
}

/** Apply a religious unit's burst and remove the specified share of rival pressure. */
export function spreadReligionByUnit(
  state: GameState,
  religionId: number,
  city: City,
  amount: number,
  rivalPressureReductionPct: number,
): void {
  if (!religionById(state, religionId) || !city || citadelRejectsReligion(state, city, religionId)) return;
  const key = String(religionId);
  city.pressure[key] = (city.pressure[key] ?? 0) + amount;
  const retain = Math.max(0, 1 - rivalPressureReductionPct / 100);
  for (const id of Object.keys(city.pressure)) {
    if (id === key || id === 'atheism') continue;
    city.pressure[id] *= retain;
  }
  updateCityMajority(state, city);
}

/** Condemning a religious unit removes 125 pressure from its Religion nearby. */
export function applyCondemnHereticPressureLoss(state: GameState, religionId: number, q: number, r: number): void {
  const religion = religionById(state, religionId);
  if (!religion || religion.beliefs.includes('monasticIsolation')) return;
  for (const city of state.cities) {
    if (hexDistance(q, r, city.q, city.r) > 6) continue;
    if (citadelRejectsReligion(state, city, religionId)) continue;
    const key = String(religionId);
    city.pressure[key] = Math.max(0, (city.pressure[key] ?? 0) - 125);
    updateCityMajority(state, city);
  }
}

/** Apply the pressure swing when a religious unit is defeated in theological combat. */
export function applyTheologicalCombatPressure(state: GameState, winningReligionId: number | undefined, losingReligionId: number | undefined, q: number, r: number): void {
  const losingReligion = religionById(state, losingReligionId);
  for (const city of state.cities) {
    if (hexDistance(q, r, city.q, city.r) > 10) continue;
    if (losingReligion && !losingReligion.beliefs.includes('monasticIsolation') &&
        !citadelRejectsReligion(state, city, losingReligion.id)) {
      const key = String(losingReligion.id);
      city.pressure[key] = Math.max(0, (city.pressure[key] ?? 0) - 250);
    }
    if (winningReligionId !== undefined && !citadelRejectsReligion(state, city, winningReligionId)) {
      const key = String(winningReligionId);
      city.pressure[key] = (city.pressure[key] ?? 0) + 250;
    }
    updateCityMajority(state, city);
  }
}

function awardReligiousConversionMoments(state: GameState, city: City, oldReligionId: number | null, newReligionId: number): void {
  const religion = religionById(state, newReligionId);
  const founder = religion ? getCiv(state, religion.founder) : undefined;
  if (!religion || !founder?.alive || founder.isCityState) return;
  if (founder.religion === religion.id && normalAgeDedicationApplies(founder, 'exodusEvangelists')) {
    const dedicationKey = `exodusCityConverted:${city.id}:${religion.id}`;
    if (!founder.flags[dedicationKey]) {
      founder.flags[dedicationKey] = 1;
      addEraScore(state, founder, 2, `Converted ${city.name} to your Religion for Exodus of the Evangelists`);
    }
  }
  const target = getCiv(state, city.owner);
  if (target && !target.isCityState && target.id !== founder.id && isAtWar(state, founder.id, target.id)) {
    const key = `enemyCityAdoptsReligion:${city.id}:${newReligionId}`;
    if (!founder.flags[key]) {
      founder.flags[key] = 1;
      addEraScore(state, founder, 3, `Enemy city ${city.name} adopted your Religion during war`);
    }
  }
  const rivalHolyReligion = oldReligionId === null ? undefined : state.religions.find((candidate) =>
    candidate.id === oldReligionId && candidate.holyCity === city.id && candidate.founder !== founder.id);
  if (rivalHolyReligion) {
    const key = `rivalHolyCityConverted:${city.id}`;
    if (!founder.flags[key]) {
      founder.flags[key] = 1;
      addEraScore(state, founder, 4, `Converted the rival Holy City of ${rivalHolyReligion.name}`);
    }
  }
}

function updateCityMajority(state: GameState, city: City): void {
  // Followers include atheists. A religion is predominant only when its
  // allocated Citizens exceed half of the city's population.
  const followers = cityFollowers(state, city);
  const predominant = followers.find((entry) => entry.religion !== null && entry.followers > city.pop / 2)?.religion?.id ?? null;
  if (city.religion !== predominant) {
    const previousReligion = city.religion;
    city.religion = predominant;
    if (predominant !== null) awardReligiousConversionMoments(state, city, previousReligion, predominant);
    awardReligiousUnityEnvoy(state, city, previousReligion, predominant);
    const owner = getCiv(state, city.owner);
    if (owner?.isCityState && predominant !== null) {
      for (const major of state.civs) {
        if (major.alive && !major.isCityState && major.religion === predominant) {
          progressCityStateQuests(state, major.id, 'convertCityStateReligion', String(predominant), owner.id);
        }
      }
    }
    if (owner?.isHuman && predominant !== owner.religion) {
      const relName = predominant === null ? 'no Religion' : religionById(state, predominant)?.name ?? 'a foreign faith';
      state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: city.owner,
        text: `${city.name} ${predominant === null ? 'no longer has a majority Religion' : `has converted to ${relName}`}.`,
        type: 'religion', q: city.q, r: city.r,
      });
    }
  }
}

export function cityPressureSummary(state: GameState, city: City): { religion: Religion | undefined; pressure: number }[] {
  return Object.entries(city.pressure)
    .map(([id, p]) => ({ religion: religionById(state, Number(id)), pressure: p }))
    .filter((x) => !!x.religion)
    .sort((a, b) => b.pressure - a.pressure);
}

/** Allocate the city's Citizens by cumulative religious and atheist pressure. */
export function cityFollowers(state: GameState, city: City): { religion: Religion | null; followers: number }[] {
  const entries: { religion: Religion | null; pressure: number }[] = [];
  for (const [id, pressure] of Object.entries(city.pressure)) {
    if (id === 'atheism') entries.push({ religion: null, pressure: Math.max(0, pressure) });
    else {
      const religionId = Number(id);
      if (citadelRejectsReligion(state, city, religionId)) continue;
      const religion = religionById(state, religionId);
      if (religion) entries.push({ religion, pressure: Math.max(0, pressure) });
    }
  }
  const total = entries.reduce((sum, entry) => sum + entry.pressure, 0);
  if (total <= 0 || city.pop <= 0) return [];
  const allocations = entries.map((entry) => ({
    religion: entry.religion,
    exact: city.pop * entry.pressure / total,
    followers: 0,
  }));
  let assigned = 0;
  for (const allocation of allocations) {
    allocation.followers = Math.floor(allocation.exact);
    assigned += allocation.followers;
  }
  allocations.sort((a, b) => (b.exact - b.followers) - (a.exact - a.followers));
  for (let i = 0; i < city.pop - assigned; i++) allocations[i % allocations.length].followers++;
  return allocations.filter((entry) => entry.followers > 0).map(({ religion, followers }) => ({ religion, followers }));
}

/** Religions whose Follower beliefs benefit this city, including India's Dharma. */
export function cityFollowerBeliefReligions(state: GameState, city: City): Religion[] {
  const owner = getCiv(state, city.owner);
  if (owner?.civ === 'india') {
    return cityFollowers(state, city).flatMap((entry) => entry.religion ? [entry.religion] : []);
  }
  const majority = religionById(state, city.religion);
  return majority ? [majority] : [];
}

/** A newly grown Citizen adds 50 pressure to the current majority, or to atheism. */
export function addPopulationReligiousPressure(city: City): void {
  const key = city.religion === null ? 'atheism' : String(city.religion);
  city.pressure[key] = (city.pressure[key] ?? 0) + ATHEISM_PRESSURE_PER_POP;
}

/** Recalculate the city banner religion from the current citizen allocation. */
export function synchronizeCityReligion(state: GameState, city: City): void {
  const previousReligion = city.religion;
  const predominant = cityFollowers(state, city)
    .find((entry) => entry.religion !== null && entry.followers > city.pop / 2)?.religion?.id ?? null;
  city.religion = predominant;
  if (predominant !== null && predominant !== previousReligion) {
    awardReligiousConversionMoments(state, city, previousReligion, predominant);
  }
  awardReligiousUnityEnvoy(state, city, previousReligion, predominant);
}

/** Religious Unity grants one Envoy the first time a City-State adopts that Religion. */
function awardReligiousUnityEnvoy(state: GameState, city: City, previousReligion: number | null, predominant: number | null): void {
  if (predominant === null || predominant === previousReligion) return;
  const cityState = getCiv(state, city.owner);
  const religion = religionById(state, predominant);
  if (!cityState?.isCityState || !religion?.beliefs.includes('religiousUnity')) return;
  religion.religiousUnityCityStates ??= [];
  if (religion.religiousUnityCityStates.includes(cityState.id)) return;
  religion.religiousUnityCityStates.push(cityState.id);
  const recipients = state.civs.filter((civ) => civ.alive && !civ.isCityState &&
    founderBeliefReligions(state, civ).some((beneficiaryReligion) => beneficiaryReligion.id === religion.id));
  for (const recipient of recipients) {
    const previousEnvoys = recipient.envoysSent[cityState.id] ?? 0;
    const strongestRivalEnvoys = state.civs
      .filter((other) => other.alive && !other.isCityState && other.id !== recipient.id)
      .reduce((highest, other) => Math.max(highest, other.envoysSent[cityState.id] ?? 0), 0);
    recipient.envoysSent[cityState.id] = previousEnvoys + envoyAssignmentMultiplier(state, recipient.id, cityState.id);
    expandCityStateBordersForEnvoys(state, cityState.id, previousEnvoys, recipient.envoysSent[cityState.id], strongestRivalEnvoys);
  }
  if (recipients.length) syncSuzerainWars(state);
}

/** Level-3 Religious Alliances increase a member's pressure by 20% in cities with no followers of the ally's Religion. */
function religiousAlliancePressureMultiplier(state: GameState, sourceOwnerId: number, target: City): number {
  const sourceOwner = getCiv(state, sourceOwnerId);
  if (!sourceOwner) return 1;
  for (const [allyId, agreement] of Object.entries(sourceOwner.diplomacy)) {
    const alliance = allianceAgreement(agreement, 'religious');
    if (!alliance || alliance.turns <= 0 || alliance.level < 3) continue;
    const ally = getCiv(state, Number(allyId));
    if (!ally?.alive || ally.religion === null) continue;
    if (!cityFollowers(state, target).some((entry) => entry.religion === ally.religion && entry.followers > 0)) return 1.2;
  }
  return 1;
}

/** Per-turn passive religious pressure from majority cities, Holy Cities and trade routes. */
export function processReligion(state: GameState): void {
  const controlsJerusalem = new Set(state.civs.filter((civ) => civ.alive && state.civs.some((cityState) =>
    cityState.isCityState && cityState.civ === 'jerusalem' && hasSuzerainBonus(state, civ.id, cityState.id),
  )).map((civ) => civ.id));
  const holyCityIds = new Set(state.religions.map((religion) => religion.holyCity));
  // Snapshot origins before applying any pressure so a city converted during
  // this phase cannot start radiating its new religion until the next turn.
  const cityReligions = new Map(state.cities.map((city) => [city.id, city.religion]));
  for (const source of state.cities) {
    const religionId = cityReligions.get(source.id);
    if (religionId === null || religionId === undefined || !religionById(state, religionId)) continue;
    const religion = religionById(state, religionId)!;
    const owner = getCiv(state, source.owner);
    const jerusalemHolySite = !!owner && controlsJerusalem.has(owner.id) && cityHasHolySite(state, source);
    const hasHolySite = cityHasHolySite(state, source);
    // India's Dharma boosts pressure from its outgoing Trade Routes, not the
    // passive pressure naturally exerted by its cities.
    // Holy Site and Holy City are independent pressure multipliers. Their
    // effects stack, so a Holy City with a Holy Site exerts 8x pressure.
    const multiplier = (hasHolySite ? 2 : 1) * (holyCityIds.has(source.id) || jerusalemHolySite ? 4 : 1);
    const pressureRange = religion.beliefs.includes('itinerantPreachers') ? 13 : 10;
    const founder = getCiv(state, religion.founder);
    const scriptureMultiplier = religion.beliefs.includes('scripture')
      ? (founder?.techs.includes('printing') ? 1.5 : 1.25) : 1;
    for (const target of state.cities) {
      if (target.id === source.id) continue;
      const targetOwner = getCiv(state, target.owner);
      const religiousAlliance = owner && targetOwner && owner.id !== targetOwner.id &&
        hasActiveAlliance(owner.diplomacy[targetOwner.id], 'religious');
      if (religiousAlliance) continue;
      const a = getTile(state, source.q, source.r);
      const b = getTile(state, target.q, target.r);
      if (!a || !b || tileDistance(a, b) > pressureRange) continue;
      const allianceMultiplier = owner ? religiousAlliancePressureMultiplier(state, owner.id, target) : 1;
      spreadReligion(state, religionId, target, multiplier * scriptureMultiplier * allianceMultiplier);
    }
  }
  // Trade routes exert 1 pressure/turn from origin to destination and 0.5
  // in reverse. India's Dharma doubles outgoing route pressure only.
  for (const civ of state.civs) for (const route of civ.tradeRoutes) {
    const origin = state.cities.find((city) => city.id === route.fromCity);
    const destination = state.cities.find((city) => city.id === route.toCity);
    if (!origin || !destination) continue;
    const originReligion = cityReligions.get(origin.id);
    const destinationReligion = cityReligions.get(destination.id);
    const originPressure = gameHasExpansion(state, 'gatheringStorm') && getCiv(state, origin.owner)?.civ === 'india' ? 2 : 1;
    const destinationPressure = 0.5;
    if (originReligion !== null && originReligion !== undefined) {
      const pressure = originPressure * religiousAlliancePressureMultiplier(state, origin.owner, destination);
      spreadReligion(state, originReligion, destination, pressure);
    }
    if (destinationReligion !== null && destinationReligion !== undefined) {
      const pressure = destinationPressure * religiousAlliancePressureMultiplier(state, destination.owner, origin);
      spreadReligion(state, destinationReligion, origin, pressure);
    }
  }
}

export function religiousTourismForCity(state: GameState, civ: Civ, city: City): number {
  if (city.owner !== civ.id) return 0;
  const hasStBasilsCathedral = state.tiles.some((tile) => tile.cityId === city.id &&
    tile.owner === civ.id && tile.wonder === 'stBasilsCathedral');
  const themedRelics = swedishThemedRelicCount(state, civ, city);
  const relics = city.relicsStored ?? 0;
  const reliquariesMultiplier = cityFollowerBeliefReligions(state, city)
    .some((religion) => religion.beliefs.includes('reliquaries')) ? 3 : 1;
  // Reliquaries' +200% Tourism and Kristina's +100% theming bonus are
  // additive Tourism yield bonuses: a themed Reliquary is 4x base (32), not 6x.
  const relicBaseTourism = relics * 8;
  const relicTourism = relicBaseTourism * reliquariesMultiplier + themedRelics * 8;
  const holyCityTourism = state.religions.filter((religion) => religion.founder === civ.id && religion.holyCity === city.id).length * 8;
  const baseReligiousTourism = relicBaseTourism + holyCityTourism;
  // The +100% Wonder bonus adds to existing Religious Tourism percentage
  // bonuses, rather than multiplying their already-boosted result again.
  return relicTourism + holyCityTourism + (hasStBasilsCathedral ? baseReligiousTourism : 0);
}

export function religiousTourism(state: GameState, civ: Civ): number {
  return state.cities.filter((city) => city.owner === civ.id)
    .reduce((total, city) => total + religiousTourismForCity(state, civ, city), 0);
}

export function beliefDef(id: string) {
  return BELIEF_BY_ID[id];
}

export { BELIEFS, PANTHEONS, FOUNDER_BELIEFS, FOLLOWER_BELIEFS, WORSHIP_BELIEFS, ENHANCER_BELIEFS };
