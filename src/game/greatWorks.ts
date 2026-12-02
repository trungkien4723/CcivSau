import type { City, Civ, GameState, GreatWorkRecord, GreatWorkSlotType, GreatWorkType, Tile, Unit } from './types';
import { BUILDING_BY_ID } from './data/buildings';
import { WONDER_BY_ID } from './data/wonders';
import { GREAT_PERSON_BY_ID } from './data/greatPeople';
import { removeUnit } from './spawn';
import { gameHasExpansion } from './ruleset';

type Slot = { type: GreatWorkSlotType; source: string; q: number; r: number };

function occupiedByRelic(city: City, slotSource: string): boolean {
  return !!city.relicSlotSources?.includes(slotSource) ||
    (!city.relicSlotSources && slotSource === 'building:palace:0' && (city.relicsInPalaceSlot ?? 0) > 0);
}

export function archaeologicalMuseumCapacity(state: GameState, city: City): number {
  const hasMuseum = city.buildings.includes('archaeologicalMuseum') && !city.pillagedBuildings?.includes('archaeologicalMuseum') ||
    state.tiles.some((tile) => tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged &&
      tile.district.buildings.includes('archaeologicalMuseum') && !tile.district.pillagedBuildings?.includes('archaeologicalMuseum'));
  if (!hasMuseum) return 0;
  const owner = state.civs.find((civ) => civ.id === city.owner);
  return owner?.civ === 'england' && !gameHasExpansion(state, 'gatheringStorm') ? 6 : 3;
}

function citySlots(state: GameState, city: City): Slot[] {
  const slots: Slot[] = [];
  const buildings = city.buildings.filter((id) => !city.pillagedBuildings?.includes(id))
    .map((id) => ({ id, q: city.q, r: city.r }));
  for (const tile of state.tiles) {
    if (tile.cityId !== city.id || !tile.district?.complete || tile.district.pillaged) continue;
    for (const id of tile.district.buildings) {
      if (!tile.district.pillagedBuildings?.includes(id) && !city.pillagedBuildings?.includes(id) &&
          !buildings.some((entry) => entry.id === id)) buildings.push({ id, q: tile.q, r: tile.r });
    }
  }
  for (const { id, q, r } of buildings) {
    const def = BUILDING_BY_ID[id];
    for (const [type, count] of Object.entries(def?.greatWorkSlots ?? {})) {
      const owner = state.civs.find((civ) => civ.id === city.owner);
      const englandMuseum = id === 'archaeologicalMuseum' && owner?.civ === 'england' &&
        !gameHasExpansion(state, 'gatheringStorm');
      const sundiataMarket = id === 'market' && owner?.civ === 'mali' && owner.leaderVariantId === 'sundiataKeita' &&
        city.originalOwner === owner.id;
      const slotCount = id === 'palace' && owner?.civ === 'kongo' ? 5
        : sundiataMarket ? 2 : englandMuseum ? 6 : count ?? 0;
      for (let n = 0; n < slotCount; n++) slots.push({ type: type as GreatWorkSlotType, source: `building:${id}:${n}`, q, r });
    }
  }
  for (const tile of state.tiles) {
    if (tile.owner !== city.owner || tile.cityId !== city.id || !tile.wonder) continue;
    for (const [type, count] of Object.entries(WONDER_BY_ID[tile.wonder]?.greatWorkSlots ?? {})) {
      for (let n = 0; n < (count ?? 0); n++) slots.push({ type: type as GreatWorkSlotType, source: `wonder:${tile.wonder}:${n}`, q: tile.q, r: tile.r });
    }
  }
  return slots;
}

function compatible(slot: GreatWorkSlotType, type: GreatWorkType): boolean {
  return slot === 'any' || slot === type;
}

function workTypeForUnit(unit: Unit): GreatWorkType | undefined {
  if (unit.type === 'greatWriter') return 'writing';
  if (unit.type === 'greatArtist') return 'art';
  if (unit.type === 'greatMusician') return 'music';
  return GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.greatWorkType;
}

export function greatWorkActivationTargets(state: GameState, unit: Unit): Tile[] {
  const type = workTypeForUnit(unit);
  if (!type || (unit.charges ?? 0) <= 0) return [];
  const targets: Tile[] = [];
  for (const city of state.cities.filter((entry) => entry.owner === unit.owner)) {
    for (const slot of citySlots(state, city)) {
      if (!compatible(slot.type, type) || state.greatWorks?.some((work) => work.cityId === city.id && work.slotSource === slot.source)) continue;
      if (occupiedByRelic(city, slot.source)) continue;
      const tile = state.tiles.find((entry) => entry.q === slot.q && entry.r === slot.r);
      if (tile && !targets.some((entry) => entry.q === tile.q && entry.r === tile.r)) targets.push(tile);
    }
  }
  return targets;
}

export function canActivateGreatWorkUnit(state: GameState, unit: Unit): boolean {
  return unit.moves > 0 && greatWorkActivationTargets(state, unit).some((tile) => tile.q === unit.q && tile.r === unit.r);
}

export function activateGreatWorkUnit(state: GameState, unit: Unit): { ok: boolean; reason?: string } {
  const type = workTypeForUnit(unit);
  if (!type || !canActivateGreatWorkUnit(state, unit)) {
    return { ok: false, reason: 'Move this Great Person onto a building or Wonder with a compatible empty Great Work slot.' };
  }
  const city = state.cities.find((entry) => entry.owner === unit.owner &&
    citySlots(state, entry).some((slot) => slot.q === unit.q && slot.r === unit.r && compatible(slot.type, type) &&
      !state.greatWorks?.some((work) => work.cityId === entry.id && work.slotSource === slot.source) &&
      !occupiedByRelic(entry, slot.source)));
  if (!city) return { ok: false, reason: 'No compatible Great Work slot is available on this tile.' };
  const slot = citySlots(state, city).find((entry) => entry.q === unit.q && entry.r === unit.r && compatible(entry.type, type) &&
    !state.greatWorks?.some((work) => work.cityId === city.id && work.slotSource === entry.source) &&
    !occupiedByRelic(city, entry.source));
  if (!slot) return { ok: false, reason: 'No compatible Great Work slot is available on this tile.' };
  const civ = state.civs.find((entry) => entry.id === unit.owner);
  const creatorId = unit.greatPersonId;
  const creator = creatorId ? GREAT_PERSON_BY_ID[creatorId] : undefined;
  if (!civ || !creatorId || !creator) return { ok: false, reason: 'This Great Person has no valid creator record.' };
  const titleIndex = (state.greatWorks ?? []).filter((work) => work.creatorId === creatorId).length;
  const record: GreatWorkRecord = {
    id: nextId(state), type, creatorId, title: creator.greatWorkTitles?.[titleIndex],
    subtype: creator.greatWorkSubtypes?.[titleIndex], creatorCivId: civ.id, ownerId: civ.id,
    createdTurn: state.turn, creatorEra: creator.era, cityId: city.id, slotType: slot.type, slotSource: slot.source,
    cultureBonus: gameHasExpansion(state, 'gatheringStorm') ? creator.greatWorkYieldBonus?.culture : undefined,
    tourismBonus: gameHasExpansion(state, 'gatheringStorm') ? creator.greatWorkYieldBonus?.tourism : undefined,
  };
  (state.greatWorks ??= []).push(record);
  refreshGreatWorkCounts(state, civ);
  unit.charges = (unit.charges ?? 1) - 1;
  unit.moves = 0;
  unit.movedThisTurn = true;
  unit.hasMovedThisTurn = true;
  if (unit.charges <= 0) removeUnit(state, unit);
  if (civ.isHuman) state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
    text: `${creator.name} created a Great Work of ${type} in ${city.name}.`,
    type: 'culture', q: unit.q, r: unit.r,
  });
  return { ok: true };
}

function freeSlot(state: GameState, city: City, type: GreatWorkType, ignoreWorkId?: number): Slot | undefined {
  const records = state.greatWorks ?? [];
  return citySlots(state, city).find((slot) => compatible(slot.type, type) &&
    !records.some((work) => work.id !== ignoreWorkId && work.cityId === city.id && work.slotSource === slot.source) &&
    !occupiedByRelic(city, slot.source));
}

export function canMoveGreatWorkToCity(state: GameState, civ: Civ, workId: number, cityId: number): boolean {
  const work = (state.greatWorks ?? []).find((entry) => entry.id === workId && entry.ownerId === civ.id);
  const city = state.cities.find((entry) => entry.id === cityId && entry.owner === civ.id);
  return !!work && !!city && !!freeSlot(state, city, work.type, work.id);
}

export function canPlacePalaceRelic(state: GameState, city: City): boolean {
  if (!city.isCapital) return false;
  return citySlots(state, city).some((slot) => slot.source.startsWith('building:palace:') &&
    !occupiedByRelic(city, slot.source) &&
    !(state.greatWorks ?? []).some((work) => work.cityId === city.id && work.slotSource === slot.source));
}

export function moveGreatWorkToCity(state: GameState, civ: Civ, workId: number, cityId: number): boolean {
  const work = (state.greatWorks ?? []).find((entry) => entry.id === workId && entry.ownerId === civ.id);
  const city = state.cities.find((entry) => entry.id === cityId && entry.owner === civ.id);
  if (!work || !city) return false;
  const previous = { cityId: work.cityId, slotType: work.slotType, slotSource: work.slotSource };
  delete work.cityId;
  delete work.slotType;
  delete work.slotSource;
  const slot = freeSlot(state, city, work.type);
  if (!slot) {
    Object.assign(work, previous);
    return false;
  }
  work.cityId = city.id;
  work.slotType = slot.type;
  work.slotSource = slot.source;
  refreshGreatWorkCounts(state, civ);
  return true;
}

/** Eligible works housed in the active Theater Square buildings of a target city. */
export function stealableGreatWorks(state: GameState, targetCityId: number, receiverId: number): GreatWorkRecord[] {
  const target = state.cities.find((city) => city.id === targetCityId);
  const receiver = state.civs.find((civ) => civ.id === receiverId);
  if (!target || !receiver) return [];
  const theater = state.tiles.find((tile) => tile.cityId === target.id && tile.district?.type === 'theaterSquare' &&
    tile.district.complete && !tile.district.pillaged);
  if (!theater?.district) return [];
  const activeBuildings = theater.district.buildings.filter((id) =>
    !theater.district!.pillagedBuildings?.includes(id) && !target.pillagedBuildings?.includes(id));
  return (state.greatWorks ?? []).filter((work) => work.ownerId === target.owner && work.cityId === target.id &&
    !!work.slotSource && activeBuildings.some((id) => work.slotSource!.startsWith(`building:${id}:`)) &&
    state.cities.some((city) => city.owner === receiverId && !!freeSlot(state, city, work.type)));
}

/** Move one selected Great Work from a foreign Theater Square into the first compatible owned slot. */
export function stealGreatWork(state: GameState, receiverId: number, targetCityId: number, workId: number): GreatWorkRecord | undefined {
  const receiver = state.civs.find((civ) => civ.id === receiverId);
  const target = state.cities.find((city) => city.id === targetCityId);
  const work = stealableGreatWorks(state, targetCityId, receiverId).find((entry) => entry.id === workId);
  if (!receiver || !target || !work) return undefined;
  const destination = state.cities.find((city) => city.owner === receiverId && !!freeSlot(state, city, work.type));
  const slot = destination && freeSlot(state, destination, work.type);
  if (!destination || !slot) return undefined;
  work.ownerId = receiverId;
  work.cityId = destination.id;
  work.slotType = slot.type;
  work.slotSource = slot.source;
  const previousOwner = state.civs.find((civ) => civ.id === target.owner);
  if (previousOwner) refreshGreatWorkCounts(state, previousOwner);
  refreshGreatWorkCounts(state, receiver);
  return work;
}

function nextId(state: GameState): number {
  return (state.greatWorks ?? []).reduce((max, work) => Math.max(max, work.id), 0) + 1;
}

export function houseGreatWork(state: GameState, civ: Civ, type: GreatWorkType, creatorId: string, preferredCityId?: number): GreatWorkRecord {
  const creator = GREAT_PERSON_BY_ID[creatorId];
  const titleIndex = (state.greatWorks ?? []).filter((work) => work.creatorId === creatorId).length;
  const record: GreatWorkRecord = {
    id: nextId(state), type, creatorId, title: creator?.greatWorkTitles?.[titleIndex],
    subtype: creator?.greatWorkSubtypes?.[titleIndex], creatorCivId: civ.id, ownerId: civ.id, createdTurn: state.turn,
    creatorEra: creator?.era,
    cultureBonus: gameHasExpansion(state, 'gatheringStorm') ? creator?.greatWorkYieldBonus?.culture : undefined,
    tourismBonus: gameHasExpansion(state, 'gatheringStorm') ? creator?.greatWorkYieldBonus?.tourism : undefined,
  };
  const cities = state.cities.filter((city) => city.owner === civ.id);
  const ordered = [...cities].sort((a, b) => Number(b.id === preferredCityId) - Number(a.id === preferredCityId));
  for (const city of ordered) {
    const slot = freeSlot(state, city, type);
    if (!slot) continue;
    record.cityId = city.id;
    record.slotType = slot.type;
    record.slotSource = slot.source;
    break;
  }
  (state.greatWorks ??= []).push(record);
  refreshGreatWorkCounts(state, civ);
  return record;
}

export function refreshGreatWorkCounts(state: GameState, civ: Civ): void {
  const housed = (state.greatWorks ?? []).filter((work) => work.ownerId === civ.id && work.cityId !== undefined &&
    state.cities.some((city) => city.id === work.cityId && city.owner === civ.id));
  civ.greatWorkWritings = housed.filter((work) => work.type === 'writing').length;
  civ.greatWorkArts = housed.filter((work) => work.type === 'art').length;
  civ.greatWorkMusic = housed.filter((work) => work.type === 'music').length;
  civ.greatWorks = housed.length;
}

export function transferGreatWorksWithCity(state: GameState, city: City, newOwner: Civ, oldOwner?: Civ): void {
  const works = (state.greatWorks ?? []).filter((work) => work.cityId === city.id && work.ownerId === (oldOwner?.id ?? work.ownerId));
  // The Palace itself moves to the previous owner's replacement Capital when
  // the original Capital is captured. Its works move with that Palace; works
  // in the captured city's other buildings transfer to the conqueror.
  const formerOwnerCapital = oldOwner && state.cities.find((entry) => entry.owner === oldOwner.id && entry.isCapital);
  for (const work of works) {
    const palaceWork = work.slotSource?.startsWith('building:palace:') && formerOwnerCapital;
    work.ownerId = palaceWork ? oldOwner!.id : newOwner.id;
    delete work.cityId;
    delete work.slotType;
    delete work.slotSource;
  }
  for (const work of works) {
    const palaceWork = work.ownerId === oldOwner?.id && !!formerOwnerCapital;
    const recipient = palaceWork ? oldOwner! : newOwner;
    const target = (palaceWork
      ? [formerOwnerCapital!, ...state.cities.filter((entry) => entry.owner === recipient.id && entry.id !== formerOwnerCapital!.id)]
      : [city, ...state.cities.filter((entry) => entry.owner === recipient.id && entry.id !== city.id)])
      .filter((entry) => entry.owner === recipient.id)
      .map((entry) => ({ city: entry, slot: freeSlot(state, entry, work.type) }))
      .find((candidate) => candidate.slot);
    if (!target?.slot) continue;
    work.cityId = target.city.id;
    work.slotType = target.slot.type;
    work.slotSource = target.slot.source;
  }
  if (oldOwner) refreshGreatWorkCounts(state, oldOwner);
  refreshGreatWorkCounts(state, newOwner);
}

/** Rebuild aggregate yields for old saves by turning recruited creators into works. */
export function restoreGreatWorks(state: GameState, civ: Civ, migrateLegacyCreators = true): void {
  const existing = state.greatWorks ??= [];
  const represented = new Map<string, number>();
  for (const work of existing) represented.set(work.creatorId, (represented.get(work.creatorId) ?? 0) + 1);
  for (const creatorId of new Set(existing.map((work) => work.creatorId))) {
    const creator = GREAT_PERSON_BY_ID[creatorId];
    if (!creator?.greatWorkTitles?.length) continue;
    existing.filter((work) => work.creatorId === creatorId)
      .sort((a, b) => a.createdTurn - b.createdTurn || a.id - b.id)
      .forEach((work, index) => {
        work.title ??= creator.greatWorkTitles?.[index];
        work.subtype ??= creator.greatWorkSubtypes?.[index];
      });
  }
  const legacyEntries = migrateLegacyCreators ? civ.greatPeopleRecruited ?? [] : [];
  for (const entry of legacyEntries) {
    const [personClass, personId] = entry.split(':');
    const person = GREAT_PERSON_BY_ID[personId];
    if (!person?.greatWork || !['writer', 'artist', 'musician'].includes(personClass)) continue;
    const type: GreatWorkType = personClass === 'writer' ? 'writing' : personClass === 'artist' ? 'art' : 'music';
    const wanted = person.greatWorkCount ?? 1;
    const missing = Math.max(0, wanted - (represented.get(personId) ?? 0));
    for (let i = 0; i < missing; i++) {
      houseGreatWork(state, civ, type, personId);
      represented.set(personId, (represented.get(personId) ?? 0) + 1);
    }
  }
  refreshGreatWorkCounts(state, civ);
}
