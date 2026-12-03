import { hasActiveGovernment } from './government';
import type { Civ, GameState, GreatPersonClass, GreatPersonDef, Unit, UnitDef, Yields } from './types';
import { emptyYields, GREAT_PERSON_CLASSES, eraIndex } from './types';
import { GREAT_PEOPLE, GREAT_PERSON_BY_ID } from './data/greatPeople';
import { UNIT_BY_ID } from './data/units';
import { addMods, capitalOf, hasSuzerainBonus } from './mods';
import { addYields } from './types';
import { computeVisibility, getCiv, getTile, hasTech, isAtWar, tileDistance, tileNeighbors } from './map';
import { findUnitSpawnTile, removeUnit, spawnUnit } from './spawn';
import { addBuildingToCity, availableUnitsForCiv, purchaseCostGold, unitBuildBlocker } from './cities';
import { DISTRICT_BY_ID } from './data/districts';
import { RESOURCE_BY_ID } from './data/terrain';
import { addEraScore, techCost, civicCost } from './research';
import { normalAgeDedicationApplies } from './dedications';
import { foundReligion, canFoundReligion, religionCapacity, spreadReligion, canStoreRelic, addRelic } from './religion';
import { grantRandomFreeCivics, grantRandomTechBoost, grantRandomTechBoosts, grantTechBoost, triggerBoost } from './boosts';
import { TECHS, TECH_BY_ID } from './data/techs';
import { gameSpeedCostMultiplier } from './speed';
import { progressCityStateQuests } from './cityStateQuests';
import { currentGreatPersonOffer, isGreatPersonTaken } from './greatPersonOffers';
import { gameHasExpansion, rulesetIncludes } from './ruleset';
import { hexDistance } from './hex';
import { promotionsForFreeLevel, promoteUnit } from './units';
import { effectiveEnvoyCount } from './governors';
import { syncSuzerainWars } from './diplomacy';
import { claimNextBorderTile, expandCityStateBordersForEnvoys } from './borders';
import { grantSwedenGreatPersonFavor } from './diplomaticFavor';

function strongestBuildableMilitaryUnit(state: GameState, civ: Civ): UnitDef | undefined {
  const cities = state.cities.filter((city) => city.owner === civ.id);
  if (!cities.length) return undefined;
  return availableUnitsForCiv(state, civ)
    .filter((def) => def.domain === 'land' && !!(def.strength || def.rangedStrength || def.bombardStrength) && def.class !== 'support')
    .filter((def) => cities.some((city) => !unitBuildBlocker(state, civ, def, city, false, 1)))
    .sort((a, b) => Math.max(b.strength ?? 0, b.rangedStrength ?? 0, b.bombardStrength ?? 0) -
      Math.max(a.strength ?? 0, a.rangedStrength ?? 0, a.bombardStrength ?? 0))[0];
}

function isMilitaryCombatUnit(unit: Unit): boolean {
  const def = UNIT_BY_ID[unit.type];
  return !!def && def.class !== 'support' && !!(def.strength || def.rangedStrength || def.bombardStrength);
}

function greatPersonBaseCost(state: GameState, def: GreatPersonDef): number {
  const eras = ['ancient', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'atomic', 'information', 'future'];
  const baseCosts: Record<string, number> = {
    classical: 60, medieval: 120, renaissance: 240, industrial: 420,
    modern: 660, atomic: 960, information: 1320, future: 1800,
  };
  const personEra = eras.indexOf(def.era);
  const worldEra = eras.indexOf(state.worldEra);
  const eraGap = Math.max(0, personEra - worldEra);
  const scalesAheadEra = !['prophet', 'writer', 'artist', 'musician'].includes(def.class);
  const eraMultiplier = scalesAheadEra ? (1 + 0.3 * eraGap) ** eraGap : 1;
  const rawCost = (baseCosts[def.era] ?? def.cost) * eraMultiplier * gameSpeedCostMultiplier(state.gameSpeed);
  // The reference game rounds Great Person point costs down to a multiple of 5.
  return Math.floor(rawCost / 5) * 5;
}

/** Passing sacrifices 20% of the current point cost and discounts the shared offer by 20% for each passer. */
export function greatPersonCost(state: GameState, _civ: Civ, def: GreatPersonDef): number {
  const passers = state.civs.filter((player) => player.greatPeoplePassed?.includes(def.id)).length;
  return Math.max(0, greatPersonBaseCost(state, def) * (1 - 0.2 * passers));
}

export function greatPersonPoints(state: GameState, civ: Civ, cls: GreatPersonClass): number {
  return civ.greatPeoplePoints[cls] ?? 0;
}

export function greatPersonRestriction(civ: Civ, def: GreatPersonDef): string | undefined {
  return civ.civ === 'maori' && def.class === 'writer'
    ? 'Māori cannot earn or recruit Great Writers (Mana).'
    : undefined;
}

export function canActivateGreatPerson(state: GameState, civ: Civ, def: GreatPersonDef, cityId?: number): boolean {
  if (def.activationUnitType) {
    const city = state.cities.find((entry) => entry.id === cityId && entry.owner === civ.id);
    return !!city && !!findUnitSpawnTile(state, civ.id, def.activationUnitType, city.q, city.r);
  }
  if (!def.activationDistrict) return true;
  const city = state.cities.find((entry) => entry.id === cityId && entry.owner === civ.id);
  return !!city && state.tiles.some((tile) => tile.cityId === city.id && tile.district?.complete &&
    !tile.district.pillaged &&
    (tile.district.type === def.activationDistrict || DISTRICT_BY_ID[tile.district.type]?.replaces === def.activationDistrict));
}

export function greatPersonActivationTargets(state: GameState, owner: number, def: GreatPersonDef) {
  if (!def.activationDistrict && !def.activationTerrainAdjacency) return [];
  const cityCenter = def.activationDistrict === 'cityCenter';
  let targets = state.tiles.filter((tile) => tile.owner === owner && (cityCenter
    ? state.cities.some((city) => city.owner === owner && city.q === tile.q && city.r === tile.r)
    : !def.activationDistrict || !!tile.district?.complete && !tile.district.pillaged &&
      (tile.district.type === def.activationDistrict || DISTRICT_BY_ID[tile.district.type]?.replaces === def.activationDistrict)));
  if (def.activationTerrainAdjacency) {
    const { terrain, countAtLeast = 1 } = def.activationTerrainAdjacency;
    targets = targets.filter((tile) => tileNeighbors(state, tile).filter((neighbor) => neighbor.terrain === terrain).length >= countAtLeast);
  }
  return targets;
}

const ARABIA_LAST_PROPHET_PENDING = 'arabiaLastProphetPending';
const STONEHENGE_PROPHET_PENDING = 'stonehengeProphetPending';

function spawnReservedProphet(state: GameState, recipient: Civ, personId: string, pendingFlag: string): boolean {
  for (const city of state.cities.filter((entry) => entry.owner === recipient.id)) {
    const tile = findUnitSpawnTile(state, recipient.id, 'greatProphet', city.q, city.r);
    if (!tile) continue;
    const unit = spawnUnit(state, recipient.id, 'greatProphet', tile.q, tile.r, { greatPersonId: personId });
    if (!unit) continue;
    delete recipient.flags[pendingFlag];
    if (recipient.isHuman) state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: recipient.id,
      text: recipient.civ === 'arabia'
        ? 'Arabia receives the final Great Prophet through The Last Prophet.'
        : 'Stonehenge grants you a Great Prophet. Activate it on a Holy Site or Stonehenge to found a Religion.',
      type: 'good',
    });
    return true;
  }
  return false;
}

/** Retries free Prophets reserved by Arabia or Stonehenge when space opens. */
export function processPendingFreeProphets(state: GameState): void {
  for (const recipient of state.civs) {
    const pendingFlag = recipient.flags[ARABIA_LAST_PROPHET_PENDING] ? ARABIA_LAST_PROPHET_PENDING :
      recipient.flags[STONEHENGE_PROPHET_PENDING] ? STONEHENGE_PROPHET_PENDING : undefined;
    if (!pendingFlag) continue;
    const reservedId = recipient.greatPeopleRecruited.find((entry) => entry.startsWith('prophet:'))?.slice('prophet:'.length);
    if (!recipient.alive) {
      // Unlike Arabia's civilization ability, Stonehenge's unspawned free
      // Prophet is lost when its owner is eliminated and returns to the pool.
      if (pendingFlag === STONEHENGE_PROPHET_PENDING && reservedId) {
        recipient.greatPeopleRecruited = recipient.greatPeopleRecruited.filter((entry) => entry !== `prophet:${reservedId}`);
        delete recipient.flags[pendingFlag];
      }
      continue;
    }
    if (!reservedId || state.units.some((unit) => unit.owner === recipient.id && unit.type === 'greatProphet' && unit.greatPersonId === reservedId)) {
      delete recipient.flags[pendingFlag];
      continue;
    }
    spawnReservedProphet(state, recipient, reservedId, pendingFlag);
  }
}

export function grantArabiaLastProphetIfEligible(state: GameState): void {
  const capacity = religionCapacity(state);
  const prophetEntries = state.civs.flatMap((civ) => civ.greatPeopleRecruited.filter((entry) => entry.startsWith('prophet:')));
  if (prophetEntries.length !== capacity - 1) return;
  const arabia = state.civs.find((civ) => civ.civ === 'arabia');
  // The Last Prophet remains reserved even if Arabia has been eliminated;
  // keep the pending grant until Arabia is liberated and can receive it.
  if (!arabia || arabia.religion !== null ||
      arabia.greatPeopleRecruited.some((entry) => entry.startsWith('prophet:'))) return;
  const prophet = currentGreatPersonOffer(state, 'prophet');
  if (!prophet) return;
  // Claim immediately so another civilization cannot recruit the last Prophet
  // before Arabia has a legal tile on which to receive the unit.
  arabia.greatPeopleRecruited.push(`prophet:${prophet.id}`);
  addEraScore(state, arabia, 1, `${prophet.name} joins Arabia`);
  if (normalAgeDedicationApplies(arabia, 'skyStars')) {
    addEraScore(state, arabia, 1, `Earned a Great Person for Sky and Stars (${prophet.name})`);
  }
  progressCityStateQuests(state, arabia.id, 'recruitGreatPerson', 'prophet');
  if (!spawnReservedProphet(state, arabia, prophet.id, ARABIA_LAST_PROPHET_PENDING)) arabia.flags[ARABIA_LAST_PROPHET_PENDING] = 1;
}

export function availableGreatPeople(state: GameState, civ: Civ): GreatPersonDef[] {
  const recruitedProphets = state.civs.reduce((sum, player) =>
    sum + player.greatPeopleRecruited.filter((entry) => entry.startsWith('prophet:')).length, 0);
  const offered: GreatPersonDef[] = [];
  for (const cls of GREAT_PERSON_CLASSES) {
    if (cls === 'prophet' && recruitedProphets >= religionCapacity(state)) continue;
    const current = currentGreatPersonOffer(state, cls);
    if (!current || civ.greatPeoplePassed.includes(current.id)) continue;
    if (cls === 'prophet' && (civ.religion !== null || civ.greatPeopleRecruited.some((entry) => entry.startsWith('prophet:')) || !canFoundReligion(state, civ, true).ok)) continue;
    offered.push(current);
  }
  return offered;
}

export function nextGreatPerson(state: GameState, civ: Civ, cls: GreatPersonClass): GreatPersonDef | undefined {
  return availableGreatPeople(state, civ)
    .filter((g) => g.class === cls)
    .sort((a, b) => a.cost - b.cost)[0];
}

export function canRecruit(state: GameState, civ: Civ, def: GreatPersonDef): { ok: boolean; reason?: string; cost: number; points: number } {
  const cost = greatPersonCost(state, civ, def);
  const points = greatPersonPoints(state, civ, def.class);
  const restriction = greatPersonRestriction(civ, def);
  if (restriction) return { ok: false, reason: restriction, cost, points };
  if (isGreatPersonTaken(state, def)) return { ok: false, reason: 'Already recruited.', cost, points };
  const currentOffer = nextGreatPerson(state, civ, def.class);
  if (!currentOffer || currentOffer.id !== def.id) {
    return { ok: false, reason: `This is not the currently available ${def.class}.`, cost, points };
  }
  if (points < cost) return { ok: false, reason: `Requires ${Math.ceil(cost - points)} more ${def.class} points.`, cost, points };
  return { ok: true, cost, points };
}

export function passGreatPerson(state: GameState, civ: Civ, personId: string): { ok: boolean; reason?: string } {
  const def = GREAT_PERSON_BY_ID[personId];
  if (!def) return { ok: false, reason: 'Unknown Great Person.' };
  const restriction = greatPersonRestriction(civ, def);
  if (restriction) return { ok: false, reason: restriction };
  if (isGreatPersonTaken(state, def) || civ.greatPeoplePassed.includes(def.id)) {
    return { ok: false, reason: 'This Great Person is no longer available to pass.' };
  }
  const offer = nextGreatPerson(state, civ, def.class);
  if (offer?.id !== def.id) return { ok: false, reason: `This is not the current ${def.class} offer.` };
  const cost = greatPersonCost(state, civ, def);
  const points = greatPersonPoints(state, civ, def.class);
  if (points < cost) {
    return { ok: false, reason: `Earn ${Math.ceil(cost - points)} more ${def.class} points before passing.` };
  }
  civ.greatPeoplePoints[def.class] = Math.max(0, points - cost * 0.2);
  civ.greatPeoplePassed.push(def.id);
  return { ok: true };
}

export function greatPersonPatronageCost(state: GameState, civ: Civ, def: GreatPersonDef, currency: 'gold' | 'faith'): number {
  const remaining = Math.max(0, Math.ceil(greatPersonCost(state, civ, def) - greatPersonPoints(state, civ, def.class)));
  let price = currency === 'gold' ? 200 + 15 * remaining : 150 + 10 * remaining;
  const goldPatronageDiscount = currency === 'gold'
    ? (civ.civ === 'mali' && civ.leaderVariantId === 'sundiataKeita' ? 20 : 0) +
      (!gameHasExpansion(state, 'riseAndFall') && hasActiveGovernment(civ, 'democracy') ? 50 : 0)
    : 0;
  // Civ VI patronage discounts stack additively; round the final price once.
  if (goldPatronageDiscount > 0) price = Math.round(price * (1 - Math.min(100, goldPatronageDiscount) / 100));
  const hasOracle = currency === 'faith' && state.tiles.some((tile) => tile.owner === civ.id && tile.wonder === 'oracle');
  return hasOracle ? Math.round(price * 0.75) : price;
}

function applyInstantYields(state: GameState, civ: Civ, y: Partial<Yields> | undefined): void {
  if (!y) return;
  const capital = capitalOf(state, civ.id);
  if (y.science) civ.scienceOverflow += y.science;
  if (y.culture) civ.cultureOverflow += y.culture;
  if (y.gold) civ.gold += y.gold;
  if (y.faith) civ.faith += y.faith;
  if (y.food && capital) capital.food += y.food;
  if (y.production && capital) {
    if (capital.production.length > 0) capital.production[0].progress += y.production;
    else civ.gold += Math.round(y.production * 0.5);
  }
}

export function recruitGreatPerson(
  state: GameState,
  civ: Civ,
  personId: string,
  activationCityId?: number,
  patronage?: 'gold' | 'faith',
  freeRecruitment = false,
): { ok: boolean; reason?: string } {
  const def = GREAT_PERSON_BY_ID[personId];
  if (!def) return { ok: false, reason: 'Unknown Great Person.' };
  const restriction = greatPersonRestriction(civ, def);
  if (restriction) return { ok: false, reason: restriction };
  const capital = capitalOf(state, civ.id);
  const activationCity = state.cities.find((city) => city.id === activationCityId && city.owner === civ.id) ?? capital;
  if (!canActivateGreatPerson(state, civ, def, activationCity?.id)) {
    return { ok: false, reason: `${def.name} must activate on a completed ${def.activationDistrict} district.` };
  }
  if (def.class === 'prophet') {
    const religionCheck = canFoundReligion(state, civ, true);
    if (!religionCheck.ok) return { ok: false, reason: religionCheck.reason };
    if (!activationCity) return { ok: false, reason: 'Requires an owned city to receive the Great Prophet.' };
    if (!findUnitSpawnTile(state, civ.id, 'greatProphet', activationCity.q, activationCity.r)) {
      return { ok: false, reason: 'No legal tile is available to place the Great Prophet.' };
    }
  }
  const greatWorkUnitType = def.class === 'writer' ? 'greatWriter' : def.class === 'artist' ? 'greatArtist' :
    def.class === 'musician' ? 'greatMusician' : undefined;
  if (def.greatWork && greatWorkUnitType && (!activationCity || !findUnitSpawnTile(state, civ.id, greatWorkUnitType, activationCity.q, activationCity.r))) {
    return { ok: false, reason: 'No legal tile is available to place this Great Person.' };
  }
  if (def.activationUnitType && (!activationCity || !findUnitSpawnTile(state, civ.id, def.activationUnitType, activationCity.q, activationCity.r))) {
    return { ok: false, reason: 'No legal tile is available to place this Great Person.' };
  }
  const check = canRecruit(state, civ, def);
  const pointsBeforeRecruitment = greatPersonPoints(state, civ, def.class);
  if (freeRecruitment) {
    if (isGreatPersonTaken(state, def)) return { ok: false, reason: 'Already recruited.' };
    const currentOffer = nextGreatPerson(state, civ, def.class);
    if (!currentOffer || currentOffer.id !== def.id) return { ok: false, reason: `This is not the currently available ${def.class}.` };
  } else if (!patronage) {
    if (!check.ok) return { ok: false, reason: check.reason };
    civ.greatPeoplePoints[def.class] -= check.cost;
  } else {
    if (isGreatPersonTaken(state, def)) return { ok: false, reason: 'Already recruited.' };
    const currentOffer = nextGreatPerson(state, civ, def.class);
    if (!currentOffer || currentOffer.id !== def.id) return { ok: false, reason: `This is not the currently available ${def.class}.` };
    const price = greatPersonPatronageCost(state, civ, def, patronage);
    if (civ[patronage] < price) return { ok: false, reason: `Requires ${price} ${patronage === 'gold' ? 'Gold' : 'Faith'}.` };
    civ[patronage] -= price;
  }
  if (civ.civ === 'brazil' && civ.leader === 'Pedro II') {
    civ.greatPeoplePoints[def.class] += Math.floor(check.cost * 0.2);
  }
  const patronageEarnedMoreThanHalf = !!patronage && pointsBeforeRecruitment * 2 < check.cost;
  addEraScore(state, civ, patronageEarnedMoreThanHalf ? 3 : 1,
    patronageEarnedMoreThanHalf ? `${def.name} recruited through ${patronage} patronage` : `${def.name} recruited`);
  if (normalAgeDedicationApplies(civ, 'skyStars')) {
    addEraScore(state, civ, 1, `Earned or purchased a Great Person for Sky and Stars (${def.name})`);
  }
  civ.greatPeopleRecruited.push(`${def.class}:${def.id}`);
  // Drake's Legacy triggers permanently on the first Renaissance-or-earlier
  // Great Admiral from the Standard Ruleset. Expansion- and pack-only people
  // do not satisfy that condition, even when offered in an expanded game.
  if (civ.civ === 'england' && civ.leaderVariantId === 'elizabethI' &&
      def.class === 'admiral' && !def.requiresRuleset && !def.requiresContentPack &&
      eraIndex(def.era) <= eraIndex('renaissance')) {
    civ.flags['elizabethFirstGreatAdmiral'] = 1;
  }
  grantSwedenGreatPersonFavor(state, civ);
  progressCityStateQuests(state, civ.id, 'recruitGreatPerson', def.class);
  if (def.class === 'scientist') {
    for (const libraryOwner of state.civs) {
      if (libraryOwner.id !== civ.id && libraryOwner.alive && state.tiles.some((tile) =>
        tile.owner === libraryOwner.id && tile.wonder === 'greatLibrary')) {
        grantRandomTechBoost(state, libraryOwner, 'Great Library');
      }
    }
  }
  if (def.randomTechBoostEra && !def.activationUnitType) grantRandomTechBoost(state, civ, def.name, def.randomTechBoostEra);
  if (def.activationUnitType && activationCity) {
    const extraEngineerCharge = def.class === 'engineer' && state.tiles.some((tile) => tile.owner === civ.id && tile.wonder === 'mausoleumAtHalicarnassus') ? 1 : 0;
    const unit = spawnUnit(state, civ.id, def.activationUnitType, activationCity.q, activationCity.r, {
      greatPersonId: def.id, charges: (def.activationCharges ?? 1) + extraEngineerCharge,
    });
    if (unit) {
      unit.name = def.name;
      unit.ignoresClosedBorders = !!def.ignoresClosedBorders;
    }
  } else if (def.class === 'prophet') {
    spawnUnit(state, civ.id, 'greatProphet', activationCity!.q, activationCity!.r, { greatPersonId: def.id });
    grantArabiaLastProphetIfEligible(state);
  } else if (!def.greatWork) {
    applyInstantYields(state, civ, def.instantYields);
  }
  if (def.greatWork && greatWorkUnitType && activationCity) {
    spawnUnit(state, civ.id, greatWorkUnitType, activationCity.q, activationCity.r, {
      greatPersonId: def.id, charges: def.greatWorkCount ?? 1,
    });
  }
  if (activationCity && def.freeDistrictBuildings && !def.activationUnitType) {
    for (const buildingId of def.freeDistrictBuildings) addBuildingToCity(state, activationCity, buildingId);
  }
  if (!def.activationUnitType && def.buildingYieldBonus) civ.greatPeopleActivated.push(def.id);
  if (def.class !== 'prophet' && !def.activationUnitType && def.mods) addMods(civ.bonusMods, def.mods);
  if (def.freeTech) {
    if (civ.researching) {
      civ.researchProgress = Math.max(civ.researchProgress, techCost(state, civ.researching));
    } else {
      const avail = civ.techs;
      void avail;
      civ.scienceOverflow += 100;
    }
  }
  if (def.freeCivic) {
    if (civ.civic) civ.civicProgress = Math.max(civ.civicProgress, civicCost(state, civ.civic));
    else civ.cultureOverflow += 100;
  }
  if (def.freeUnit && capital) {
    const unit = spawnUnit(state, civ.id, def.freeUnit, capital.q, capital.r);
    if (unit && def.freeUnitPromotionCount) unit.freePromotions = (unit.freePromotions ?? 0) + def.freeUnitPromotionCount;
  }
  if (def.standardSpeedGold) {
    civ.gold += Math.round(def.standardSpeedGold * gameSpeedCostMultiplier(state.gameSpeed));
  }
  if (def.freeBuilding && capital) addBuildingToCity(state, capital, def.freeBuilding);
  if (def.goldenAgePoints && gameHasExpansion(state, 'riseAndFall')) civ.eraScore += def.goldenAgePoints;
  if (activationCity && state.civs.some((cityState) => cityState.isCityState && cityState.civ === 'vaticanCity'
    && hasSuzerainBonus(state, civ.id, cityState.id))) {
    const religionId = civ.religion ?? activationCity.religion;
    const origin = getTile(state, activationCity.q, activationCity.r);
    if (religionId !== null && origin) {
      for (const city of state.cities) {
        const target = getTile(state, city.q, city.r);
        if (target && tileDistance(origin, target) <= 10) spreadReligion(state, religionId, city, 400);
      }
    }
  }
  triggerBoost(state, civ.id, `greatPerson:${def.class}`);
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `${def.name} joins your civilization! ${def.effect}`, type: 'good',
    });
  }
  return { ok: true };
}

/** Deliver Nobel Great Person prizes when the current offer and activation tile are available. */
export function processPendingNobelGreatPeople(state: GameState): void {
  for (const civ of state.civs) {
    const pending = civ.pendingNobelGreatPeople;
    if (!pending?.length || !civ.alive) continue;
    for (let index = 0; index < pending.length;) {
      const reward = pending[index];
      const person = nextGreatPerson(state, civ, reward.class);
      if (!person) { index++; continue; }
      const activationCity = state.cities.find((city) => city.owner === civ.id && canActivateGreatPerson(state, civ, person, city.id));
      if (!activationCity && (person.activationDistrict || person.activationUnitType || person.greatWork)) { index++; continue; }
      const result = recruitGreatPerson(state, civ, person.id, activationCity?.id, undefined, true);
      if (!result.ok) { index++; continue; }
      reward.count--;
      if (reward.count <= 0) pending.splice(index, 1);
      else index++;
    }
    if (pending.length === 0) delete civ.pendingNobelGreatPeople;
  }
}

export function canActivateGreatPersonUnit(state: GameState, unit: Unit): boolean {
  const def = GREAT_PERSON_BY_ID[unit.greatPersonId ?? ''];
  if (!def?.activationUnitType || unit.type !== def.activationUnitType ||
      unit.moves <= 0 || (unit.charges ?? 0) <= 0) return false;
  if (unit.greatPersonId?.startsWith('comandante_') &&
      !def.retireNearbyUnitActions && !def.retireNearbyUnitClassCombatStrength && !def.retireOneUnitCombatStrength &&
      !def.retireRandomCivicInBase && !def.retireGovernorTitleInExpansions && !def.retireTraderInNearestCity && !def.retireNearbyDistrictDefenseBonus && !def.retireNearbyEnemyUnitDamage && !def.retireStrongestAvailableUnit) return false;
  if (def.retireCityStateEnvoyTakeover) return false;
  if (def.retireRequiresNoMilitaryUnitOnTile && state.units.some((target) =>
      target.id !== unit.id && target.q === unit.q && target.r === unit.r && isMilitaryCombatUnit(target))) return false;
  if (def.retireNearbyEnemyUnitDamage && !state.units.some((target) =>
      target.owner !== unit.owner && isMilitaryCombatUnit(target) &&
      (target.owner === -1 || isAtWar(state, unit.owner, target.owner)) &&
      hexDistance(unit.q, unit.r, target.q, target.r) <= 2)) return false;
  if (def.retireRandomTechBoostEras) {
    const civ = state.civs.find((entry) => entry.id === unit.owner);
    const candidates = civ && TECHS.filter((tech) => rulesetIncludes(state, tech.requiresRuleset) &&
      def.retireRandomTechBoostEras!.includes(tech.era) && tech.boost && !civ.boosts[tech.id] && !hasTech(civ, tech.id));
    if (!candidates?.length) return false;
  }
  if (def.retireStrongestAvailableUnit) {
    const civ = state.civs.find((entry) => entry.id === unit.owner);
    const strongest = civ && strongestBuildableMilitaryUnit(state, civ);
    if (!strongest || !findUnitSpawnTile(state, unit.owner, strongest.id, unit.q, unit.r)) return false;
  }
  if (def.retireFreeUnit && !(def.retireCityLoyaltyPerTurn && gameHasExpansion(state, 'riseAndFall')) &&
      !findUnitSpawnTile(state, unit.owner, def.retireFreeUnit, unit.q, unit.r)) return false;
  if (def.retireTraderInNearestCity) {
    const nearestCity = state.cities.filter((city) => city.owner === unit.owner).sort((a, b) =>
      hexDistance(unit.q, unit.r, a.q, a.r) - hexDistance(unit.q, unit.r, b.q, b.r))[0];
    if (!nearestCity || !findUnitSpawnTile(state, unit.owner, 'trader', nearestCity.q, nearestCity.r)) return false;
  }
  if (def.activationEffects?.freeUnit && !findUnitSpawnTile(state, unit.owner, def.activationEffects.freeUnit, unit.q, unit.r)) return false;
  if (def.retireCityLoyaltyPerTurn && gameHasExpansion(state, 'riseAndFall')) {
    const city = state.cities.find((entry) => entry.owner === unit.owner && entry.q === unit.q && entry.r === unit.r);
    if (!city) return false;
  }
  if (def.retireRelic) {
    const civ = state.civs.find((entry) => entry.id === unit.owner);
    if (!civ || !canStoreRelic(state, civ)) return false;
  }
  const tile = getTile(state, unit.q, unit.r);
  if (def.retireLuxuryResourceFromTile &&
      (!tile?.resource || RESOURCE_BY_ID[tile.resource]?.kind !== 'luxury' ||
       !capitalOf(state, unit.owner))) return false;
  if (def.activationTerrainAdjacency) {
    const { terrain, countAtLeast = 1 } = def.activationTerrainAdjacency;
    if (!tile || tileNeighbors(state, tile).filter((neighbor) => neighbor.terrain === terrain).length < countAtLeast) return false;
  }
  if (def.retireConvertBarbarians) {
    const tile = getTile(state, unit.q, unit.r);
    if (!tile || !tileNeighbors(state, tile).some((neighbor) =>
      state.units.some((candidate) => candidate.owner === -1 && candidate.q === neighbor.q && candidate.r === neighbor.r))) return false;
  }
  const city = tile?.cityId === undefined ? undefined : state.cities.find((entry) => entry.id === tile.cityId);
  if (def.activationDistrict === 'cityCenter') return !!city && city.owner === unit.owner && city.q === unit.q && city.r === unit.r;
  if (!def.activationDistrict) return true;
  const district = tile?.district;
  if (!city || city.owner !== unit.owner || !district?.complete || district.pillaged) return false;
  const baseDistrict = DISTRICT_BY_ID[district.type]?.replaces ?? district.type;
  return baseDistrict === def.activationDistrict;
}

export function greatGeneralCombatStrengthTargets(state: GameState, general: Unit): Unit[] {
  const person = GREAT_PERSON_BY_ID[general.greatPersonId ?? ''];
  if (general.type !== 'greatGeneral' || !person?.retireOneUnitCombatStrength || general.moves <= 0 || (general.charges ?? 0) <= 0) return [];
  return state.units.filter((target) => {
    const def = UNIT_BY_ID[target.type];
    return target.owner === general.owner && def?.domain === 'land' &&
      !!(def.strength || def.rangedStrength || def.bombardStrength) &&
      def.class !== 'support' && target.q === general.q && target.r === general.r;
  });
}

export function retireGreatGeneralForCombatStrength(state: GameState, general: Unit, targetId: number): { ok: boolean; reason?: string } {
  const person = GREAT_PERSON_BY_ID[general.greatPersonId ?? ''];
  const target = greatGeneralCombatStrengthTargets(state, general).find((unit) => unit.id === targetId);
  if (!target || !person?.retireOneUnitCombatStrength) return { ok: false, reason: 'Choose an eligible friendly land combat unit on the Comandante’s tile.' };
  target.greatPersonCombatStrengthBonus = (target.greatPersonCombatStrengthBonus ?? 0) + person.retireOneUnitCombatStrength;
  removeUnit(state, general);
  return { ok: true };
}

export function greatGeneralPromotionTargets(state: GameState, general: Unit): Unit[] {
  const person = GREAT_PERSON_BY_ID[general.greatPersonId ?? ''];
  if (general.type !== 'greatGeneral' || !person?.retireUnitPromotion || general.moves <= 0 || (general.charges ?? 0) <= 0) return [];
  return state.units.filter((target) => {
    const def = UNIT_BY_ID[target.type];
    return target.owner === general.owner && def?.domain === 'land' && !!(def.strength || def.rangedStrength || def.bombardStrength) &&
      hexDistance(general.q, general.r, target.q, target.r) <= 2 && promotionsForFreeLevel(target).length > 0;
  });
}

export function retireGreatGeneralForPromotion(state: GameState, general: Unit, targetId: number, promotionId: string): { ok: boolean; reason?: string } {
  const person = GREAT_PERSON_BY_ID[general.greatPersonId ?? ''];
  const target = greatGeneralPromotionTargets(state, general).find((unit) => unit.id === targetId);
  if (!target || !person?.retireUnitPromotion) return { ok: false, reason: 'Choose an eligible military land unit within 2 tiles.' };
  if (!promotionsForFreeLevel(target).includes(promotionId)) return { ok: false, reason: 'That unit cannot take the selected promotion.' };
  target.freePromotions = (target.freePromotions ?? 0) + 1;
  if (!promoteUnit(state, target, promotionId)) {
    target.freePromotions -= 1;
    return { ok: false, reason: 'Could not apply that promotion.' };
  }
  if (person.retireUnitPromotionXpBonusPct) {
    target.combatXpBonusPct = (target.combatXpBonusPct ?? 0) + person.retireUnitPromotionXpBonusPct;
  }
  if (person.retireUnitPromotionGoldPct) {
    const ownerCities = state.cities.filter((city) => city.owner === general.owner);
    const nearestCity = ownerCities.sort((a, b) =>
      hexDistance(target.q, target.r, a.q, a.r) - hexDistance(target.q, target.r, b.q, b.r))[0];
    if (nearestCity) {
      const unitPurchaseCost = purchaseCostGold(state, nearestCity, { kind: 'unit', id: target.type, progress: 0 });
      const civ = getCiv(state, general.owner);
      if (civ) civ.gold += Math.floor(unitPurchaseCost * person.retireUnitPromotionGoldPct / 100);
    }
  }
  removeUnit(state, general);
  return { ok: true };
}

export function greatAdmiralPromotionTargets(state: GameState, admiral: Unit): Unit[] {
  const person = GREAT_PERSON_BY_ID[admiral.greatPersonId ?? ''];
  if (admiral.type !== 'greatAdmiral' || !(person?.retireNavalUnitPromotion || person?.retireUnitPromotion) || admiral.moves <= 0 || (admiral.charges ?? 0) <= 0) return [];
  return state.units.filter((target) => {
    const def = UNIT_BY_ID[target.type];
    return target.owner === admiral.owner && def?.domain === 'sea' && !!(def.strength || def.rangedStrength || def.bombardStrength) &&
      hexDistance(admiral.q, admiral.r, target.q, target.r) <= 2 && promotionsForFreeLevel(target).length > 0;
  });
}

export function retireGreatAdmiralForPromotion(state: GameState, admiral: Unit, targetId: number, promotionId: string): { ok: boolean; reason?: string } {
  const person = GREAT_PERSON_BY_ID[admiral.greatPersonId ?? ''];
  const target = greatAdmiralPromotionTargets(state, admiral).find((unit) => unit.id === targetId);
  if (!target || !(person?.retireNavalUnitPromotion || person?.retireUnitPromotion)) return { ok: false, reason: 'Choose an eligible naval military unit within 2 tiles.' };
  if (!promotionsForFreeLevel(target).includes(promotionId)) return { ok: false, reason: 'That unit cannot take the selected promotion.' };
  target.freePromotions = (target.freePromotions ?? 0) + 1;
  if (!promoteUnit(state, target, promotionId)) {
    target.freePromotions -= 1;
    return { ok: false, reason: 'Could not apply that promotion.' };
  }
  if (person.retireUnitPromotionXpBonusPct) {
    target.combatXpBonusPct = (target.combatXpBonusPct ?? 0) + person.retireUnitPromotionXpBonusPct;
  }
  removeUnit(state, admiral);
  return { ok: true };
}

export function greatAdmiralCityStateTakeoverTargets(state: GameState, admiral: Unit): Civ[] {
  const person = GREAT_PERSON_BY_ID[admiral.greatPersonId ?? ''];
  if (admiral.type !== 'greatAdmiral' || !person?.retireCityStateEnvoyTakeover || admiral.moves <= 0 || (admiral.charges ?? 0) <= 0) return [];
  const owner = getCiv(state, admiral.owner);
  if (!owner || !owner.alive || owner.isCityState) return [];
  return state.civs.filter((target) => target.alive && target.isCityState && !!owner.diplomacy[target.id]?.met &&
    state.tiles.some((tile) => tile.owner === target.id && (tile.terrain === 'coast' || tile.terrain === 'ocean')));
}

export function retireGreatAdmiralToCityState(state: GameState, admiral: Unit, cityStateId: number): { ok: boolean; reason?: string } {
  const person = GREAT_PERSON_BY_ID[admiral.greatPersonId ?? ''];
  const target = greatAdmiralCityStateTakeoverTargets(state, admiral).find((cityState) => cityState.id === cityStateId);
  const owner = getCiv(state, admiral.owner);
  if (!person?.retireCityStateEnvoyTakeover || !target || !owner) {
    return { ok: false, reason: 'Choose a discovered City-State with accessible coastal water.' };
  }
  const previous = owner.envoysSent[target.id] ?? 0;
  for (const rival of state.civs) {
    if (!rival.isCityState && rival.id !== owner.id) rival.envoysSent[target.id] = 0;
  }
  const highestRival = state.civs.filter((rival) => rival.alive && !rival.isCityState && rival.id !== owner.id)
    .reduce((highest, rival) => Math.max(highest, effectiveEnvoyCount(state, rival.id, target.id)), 0);
  owner.envoysSent[target.id] = Math.max(previous, highestRival + 1, 3);
  expandCityStateBordersForEnvoys(state, target.id, previous, owner.envoysSent[target.id], highestRival);
  owner.greatPeopleActivated.push(person.id);
  removeUnit(state, admiral);
  syncSuzerainWars(state);
  for (const civ of state.civs) computeVisibility(state, civ.id);
  state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: owner.id,
    text: `${person.name} retired and secured Suzerain status in ${target.leader ?? target.civ}.`, type: 'good',
  });
  return { ok: true };
}

export function activateGreatPersonUnit(state: GameState, unit: Unit): { ok: boolean; reason?: string } {
  const def = GREAT_PERSON_BY_ID[unit.greatPersonId ?? ''];
  if (!def?.activationUnitType || unit.type !== def.activationUnitType) return { ok: false, reason: 'This unit has no Great Person activation.' };
  if (def.retireCityStateEnvoyTakeover) return { ok: false, reason: 'Choose a discovered coastal City-State for this Great Admiral’s retirement.' };
  if (!canActivateGreatPersonUnit(state, unit)) return { ok: false, reason: def.activationDistrict
    ? `Move ${def.name} onto a completed, unpillaged ${def.activationDistrict} in your territory with movement remaining.`
    : `Wait until ${def.name} has movement remaining before activating.` };
  const civ = state.civs.find((entry) => entry.id === unit.owner);
  if (!civ) return { ok: false, reason: 'No owner.' };
  if (def.retireLuxuryResourceFromTile) {
    const tile = getTile(state, unit.q, unit.r);
    const resource = tile?.resource ? RESOURCE_BY_ID[tile.resource] : undefined;
    if (resource?.kind !== 'luxury' || !capitalOf(state, civ.id)) {
      return { ok: false, reason: 'Retire Ferdinand Magellan on a Luxury Resource tile while you have a Capital.' };
    }
    const key = 'greatPersonLuxuryCopy:' + resource.id;
    civ.flags[key] = (civ.flags[key] ?? 0) + 1;
  }
  const commanderTile = unit.type === 'greatGeneral' ? getTile(state, unit.q, unit.r) : undefined;
  if (def.retireNearbyUnitActions && commanderTile) {
    for (const nearby of state.units) {
      const nearbyDef = UNIT_BY_ID[nearby.type];
      if (nearby.owner !== unit.owner || !nearbyDef || nearbyDef.domain !== 'land' || nearbyDef.class === 'support' ||
          !(nearbyDef.strength || nearbyDef.rangedStrength || nearbyDef.bombardStrength) ||
          hexDistance(unit.q, unit.r, nearby.q, nearby.r) > 2) continue;
      nearby.moves = nearby.maxMoves;
      nearby.hasAttacked = false;
      nearby.attacksThisTurn = 0;
      nearby.hasMovedThisTurn = false;
      nearby.movedThisTurn = false;
    }
  }
  if (def.retireRandomCivicInBase && !gameHasExpansion(state, 'riseAndFall')) {
    grantRandomFreeCivics(state, civ, 1, def.name);
  }
  if (def.retireGovernorTitleInExpansions && gameHasExpansion(state, 'riseAndFall')) civ.governorTitles += 1;
  if (def.retireStrongestAvailableUnit) {
    const strongest = strongestBuildableMilitaryUnit(state, civ);
    const spawnTile = strongest && findUnitSpawnTile(state, civ.id, strongest.id, unit.q, unit.r);
    const created = spawnTile && strongest && spawnUnit(state, civ.id, strongest.id, spawnTile.q, spawnTile.r);
    if (!created) return { ok: false, reason: 'No currently buildable military unit can be spawned beside this Comandante.' };
    created.freePromotions = (created.freePromotions ?? 0) + 1;
    if (gameHasExpansion(state, 'gatheringStorm')) created.greatPersonNoResourceMaintenance = true;
  }
  if (def.retireNearbyEnemyUnitDamage && commanderTile) {
    const targets = state.units.filter((target) => target.owner !== unit.owner &&
      isMilitaryCombatUnit(target) &&
      (target.owner === -1 || isAtWar(state, unit.owner, target.owner)) &&
      hexDistance(unit.q, unit.r, target.q, target.r) <= 2);
    for (const target of targets) {
      target.hp -= def.retireNearbyEnemyUnitDamage;
      if (target.hp <= 0) removeUnit(state, target);
    }
  }
  if (def.retireNearbyDistrictDefenseBonus && commanderTile) {
    for (const nearby of state.units) {
      const targetDef = UNIT_BY_ID[nearby.type];
      if (nearby.owner !== unit.owner || !targetDef || targetDef.class === 'support' ||
          !(targetDef.strength || targetDef.rangedStrength || targetDef.bombardStrength) ||
          hexDistance(unit.q, unit.r, nearby.q, nearby.r) > 2) continue;
      nearby.greatPersonDistrictDefenseBonus = (nearby.greatPersonDistrictDefenseBonus ?? 0) + def.retireNearbyDistrictDefenseBonus;
    }
  }
  if (def.retireNearbyUnitClassCombatStrength && commanderTile) {
    for (const nearby of state.units) {
      const targetDef = UNIT_BY_ID[nearby.type];
      if (nearby.owner !== unit.owner || !targetDef ||
          !def.retireNearbyUnitClassCombatStrength.classes.includes(targetDef.class) ||
          hexDistance(unit.q, unit.r, nearby.q, nearby.r) > 2) continue;
      nearby.greatPersonCombatStrengthBonus = (nearby.greatPersonCombatStrengthBonus ?? 0) + def.retireNearbyUnitClassCombatStrength.amount;
    }
  }
  if (unit.greatPersonId?.startsWith('comandante_') && commanderTile) {
    for (const nearby of state.units) {
      if (nearby.owner === unit.owner && nearby.type === 'llanero' &&
          hexDistance(unit.q, unit.r, nearby.q, nearby.r) <= 2) nearby.hp = 100;
    }
  }
  if (def.retireRelic && !addRelic(state, civ, false)) return { ok: false, reason: 'No city has an available Relic slot.' };
  const loyaltyVariant = !!def.retireCityLoyaltyPerTurn && gameHasExpansion(state, 'riseAndFall');
  const loyaltyCity = loyaltyVariant
    ? state.cities.find((entry) => entry.owner === unit.owner && entry.q === unit.q && entry.r === unit.r)
    : undefined;
  if (loyaltyVariant && loyaltyCity) {
    loyaltyCity.greatPersonLoyaltyPerTurn = (loyaltyCity.greatPersonLoyaltyPerTurn ?? 0) + def.retireCityLoyaltyPerTurn!;
  }
  if (def.retireTraderInNearestCity) {
    const nearestCity = state.cities.filter((city) => city.owner === civ.id).sort((a, b) =>
      hexDistance(unit.q, unit.r, a.q, a.r) - hexDistance(unit.q, unit.r, b.q, b.r))[0];
    const spawnTile = nearestCity && findUnitSpawnTile(state, civ.id, 'trader', nearestCity.q, nearestCity.r);
    if (!spawnTile || !spawnUnit(state, civ.id, 'trader', spawnTile.q, spawnTile.r)) {
      return { ok: false, reason: 'No legal tile is available to create a Trader in the nearest friendly city.' };
    }
  }
  if (def.retireFreeUnit && !loyaltyVariant) {
    const spawnTile = findUnitSpawnTile(state, civ.id, def.retireFreeUnit, unit.q, unit.r);
    const createdUnit = spawnTile && spawnUnit(state, civ.id, def.retireFreeUnit, spawnTile.q, spawnTile.r);
    if (!createdUnit) {
      return { ok: false, reason: `No legal tile is available to create ${UNIT_BY_ID[def.retireFreeUnit]?.name ?? def.retireFreeUnit}.` };
    }
    if (def.retireFreeUnitPromotionLevels) {
      createdUnit.freePromotions = (createdUnit.freePromotions ?? 0) + def.retireFreeUnitPromotionLevels;
    }
    if (def.retireFreeUnitMovementBonus) {
      createdUnit.greatPersonMovementBonus = (createdUnit.greatPersonMovementBonus ?? 0) + def.retireFreeUnitMovementBonus;
      createdUnit.maxMoves += def.retireFreeUnitMovementBonus;
      createdUnit.moves += def.retireFreeUnitMovementBonus;
    }
  }
  if (def.retireConvertBarbarians) {
    const tile = getTile(state, unit.q, unit.r);
    const adjacent = tile ? tileNeighbors(state, tile) : [];
    const barbarians = state.units.filter((candidate) => candidate.owner === -1 &&
      adjacent.some((neighbor) => neighbor.q === candidate.q && neighbor.r === candidate.r));
    if (!barbarians.length) return { ok: false, reason: 'There are no adjacent Barbarian units to convert.' };
    for (const barbarian of barbarians) {
      barbarian.owner = civ.id;
      delete barbarian.barbarianHomeCamp;
      delete barbarian.barbarianScoutTargetCityId;
      delete barbarian.barbarianReturningToCamp;
      delete barbarian.barbarianRaidTargetCityId;
      delete barbarian.barbarianRebel;
      barbarian.moves = 0;
      barbarian.hasMovedThisTurn = true;
    }
  }
  if (def.activationEffects?.freeUnit) {
    const spawnTile = findUnitSpawnTile(state, civ.id, def.activationEffects.freeUnit, unit.q, unit.r);
    if (!spawnTile || !spawnUnit(state, civ.id, def.activationEffects.freeUnit, spawnTile.q, spawnTile.r)) {
      return { ok: false, reason: `No legal tile is available to create ${UNIT_BY_ID[def.activationEffects.freeUnit]?.name ?? def.activationEffects.freeUnit}.` };
    }
  }
  if (def.activationEffects?.luxuryResource) {
    const { resourceId, copies } = def.activationEffects.luxuryResource;
    if (RESOURCE_BY_ID[resourceId]?.kind !== 'luxury' || !Number.isInteger(copies) || copies <= 0) {
      return { ok: false, reason: `${def.name} has an invalid Luxury resource reward.` };
    }
    const key = 'greatPersonLuxuryCopy:' + resourceId;
    civ.flags[key] = (civ.flags[key] ?? 0) + copies;
  }
  if (def.retireEnvoys) civ.envoys += def.retireEnvoys;
  if (def.retireAircraftSlots) {
    const tile = getTile(state, unit.q, unit.r);
    if (!tile?.district || tile.district.pillaged ||
        (DISTRICT_BY_ID[tile.district.type]?.replaces ?? tile.district.type) !== 'aerodrome') {
      return { ok: false, reason: 'Retire Marina Raskova on a completed, unpillaged Aerodrome.' };
    }
    tile.district.greatPersonAircraftSlotsBonus = (tile.district.greatPersonAircraftSlotsBonus ?? 0) + def.retireAircraftSlots;
  }
  if (def.retireGoldStandardSpeed) civ.gold += Math.round(def.retireGoldStandardSpeed * gameSpeedCostMultiplier(state.gameSpeed));
  if (def.retireRandomTechBoostEras) {
    grantRandomTechBoosts(state, civ, def.name, def.retireRandomTechBoostEras,
      def.retireRandomTechBoostCount ?? 1);
  }
  if (def.retireMods) addMods(civ.bonusMods, def.retireMods);
  const tile = getTile(state, unit.q, unit.r);
  const city = tile?.cityId === undefined ? undefined : state.cities.find((entry) => entry.id === tile.cityId && entry.owner === civ.id);
  if (city && def.activationEffects?.districtCapacity) {
    city.districtCapacityBonus = (city.districtCapacityBonus ?? 0) + def.activationEffects.districtCapacity;
  }
  if (city && def.activationEffects?.foreignTradeRouteGoldBonus) {
    city.foreignTradeRouteGoldBonus = (city.foreignTradeRouteGoldBonus ?? 0) + def.activationEffects.foreignTradeRouteGoldBonus;
  }
  if (def.activationEffects?.techBoost) {
    const techId = def.activationEffects.techBoost;
    grantTechBoost(state, civ, techId, `${def.name} triggers the Eureka for ${TECH_BY_ID[techId]?.name ?? techId}.`);
  }
  if (tile?.district && def.activationEffects?.districtFaithAdjacencyScience) {
    tile.district.faithAdjacencyScience = true;
  }
  if (tile?.district && def.activationEffects?.districtHousing) {
    tile.district.greatPersonHousingBonus = (tile.district.greatPersonHousingBonus ?? 0) + def.activationEffects.districtHousing;
  }
  if (tile?.district && def.activationEffects?.districtAmenities) {
    tile.district.greatPersonAmenitiesBonus = (tile.district.greatPersonAmenitiesBonus ?? 0) + def.activationEffects.districtAmenities;
  }
  if (def.activationEffects?.amenityYieldBonusPct) {
    addMods(civ.bonusMods, { amenityYieldBonusPct: def.activationEffects.amenityYieldBonusPct });
  }
  if (city && def.freeDistrictBuildings) {
    for (const buildingId of def.freeDistrictBuildings) addBuildingToCity(state, city, buildingId);
  }
  const activationYields = { ...def.activationEffects?.instantYields };
  if (def.activationEffects?.sciencePerAdjacentMountainStandardSpeed && tile) {
    const mountains = tileNeighbors(state, tile).filter((neighbor) => neighbor.terrain === 'mountain').length;
    activationYields.science = (activationYields.science ?? 0) +
      def.activationEffects.sciencePerAdjacentMountainStandardSpeed * mountains * gameSpeedCostMultiplier(state.gameSpeed);
  }
  applyInstantYields(state, civ, activationYields);
  if (def.mods) addMods(civ.bonusMods, def.mods);
  if (def.workshopCultureBonus) addMods(civ.bonusMods, { workshopCulture: def.workshopCultureBonus });
  if (def.randomTechBoostEras) {
    grantRandomTechBoosts(state, civ, def.name, def.randomTechBoostEras, def.randomTechBoostCount ?? 1);
  }
  if (def.randomTechBoostEra) grantRandomTechBoost(state, civ, def.name, def.randomTechBoostEra);
  if (civ.civ === 'russia' && city && tile && state.tiles.some((districtTile) =>
    districtTile.cityId === city.id && districtTile.owner === civ.id && districtTile.district?.type === 'lavra' &&
    districtTile.district.complete && !districtTile.district.pillaged)) {
    const expandedTile = claimNextBorderTile(state, city);
    if (expandedTile) {
      state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `${city.name}'s Lavra claims an additional tile after a Great Person is expended.`,
        type: 'city', q: expandedTile.q, r: expandedTile.r,
      });
    }
  }
  // Each charge is a separate activation. A Great Engineer can have an extra
  // charge from the Mausoleum, and additive permanent effects (for example
  // James Watt's Factory Production) must stack once per spent charge.
  civ.greatPeopleActivated.push(def.id);
  unit.charges = Math.max(0, (unit.charges ?? 0) - 1);
  unit.moves = 0;
  state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
    text: `${def.name} activated: ${def.effect}`, type: 'good', q: unit.q, r: unit.r,
  });
  if (unit.charges === 0) removeUnit(state, unit);
  return { ok: true };
}

export function greatPersonProgress(state: GameState, civ: Civ, cls: GreatPersonClass): {
  def: GreatPersonDef | undefined;
  cost: number;
  points: number;
  pct: number;
} {
  const def = nextGreatPerson(state, civ, cls);
  if (!def) return { def: undefined, cost: 0, points: greatPersonPoints(state, civ, cls), pct: 100 };
  const cost = greatPersonCost(state, civ, def);
  const points = greatPersonPoints(state, civ, cls);
  return { def, cost, points, pct: Math.max(0, Math.min(100, (points / cost) * 100)) };
}

export function allGreatPersonProgress(state: GameState, civ: Civ): Record<GreatPersonClass, ReturnType<typeof greatPersonProgress>> {
  const out = {} as Record<GreatPersonClass, ReturnType<typeof greatPersonProgress>>;
  for (const cls of GREAT_PERSON_CLASSES) out[cls] = greatPersonProgress(state, civ, cls);
  return out;
}

export function greatPersonSummary(state: GameState, civ: Civ): string {
  const lines: string[] = [];
  for (const cls of GREAT_PERSON_CLASSES) {
    const p = greatPersonProgress(state, civ, cls);
    if (p.def) lines.push(`${cls}: ${p.def.name} (${Math.floor(p.points)}/${p.cost})`);
  }
  return lines.join('\n');
}

export function greatPersonYields(_state: GameState, def: GreatPersonDef): Yields {
  return { ...emptyYields(), ...(def.yields ?? {}) };
}

export { GREAT_PEOPLE, GREAT_PERSON_BY_ID };
