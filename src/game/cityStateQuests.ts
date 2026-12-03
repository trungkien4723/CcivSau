import type { CityStateQuestType, Civ, GameState } from './types';
import { ERAS } from './types';
import { CITY_STATE_BY_ID } from './data/cityStates';
import { CIVICS } from './data/civics';
import { TECHS } from './data/techs';
import { DISTRICTS, DISTRICT_BY_ID } from './data/districts';
import { UNIT_BY_ID, unitReplacementForRuleset, unitUpgradeTargetId, UNITS } from './data/units';
import { GREAT_PEOPLE } from './data/greatPeople';
import { hasCivic, hasTech } from './map';
import { hexDistance } from './hex';
import { RNG } from './rng';
import { tradeRouteCapacity, tradeRouteTargets } from './trade';
import { syncSuzerainWars } from './diplomacy';
import { expandCityStateBordersForEnvoys } from './borders';
import { canAffordUnitResource } from './resources';
import { contentPackIncludes, rulesetIncludes } from './ruleset';
import { availableDistrictsForCity, districtPlacementValid, productionQueueBlockerReason } from './cities';
import { envoyAssignmentMultiplier } from './governors';

type QuestCandidate = { type: CityStateQuestType; target?: string };

function unitQuestIsObsolete(state: GameState, civ: Civ, unitId: string): boolean {
  const unit = UNIT_BY_ID[unitId];
  if (!unit) return true;
  const ruleset = state.ruleset ?? 'gatheringStorm';
  const baseId = unitReplacementForRuleset(unit, ruleset) ?? unit.id;
  const nextId = unit.upgradesTo ?? unitUpgradeTargetId(unit.id, ruleset) ??
    unitUpgradeTargetId(baseId, ruleset);
  const standardSuccessor = nextId ? UNIT_BY_ID[nextId] : undefined;
  const successor = (standardSuccessor && UNITS.find((candidate) =>
    candidate.uniqueTo === civ.civ && unitReplacementForRuleset(candidate, ruleset) === standardSuccessor.id)) || standardSuccessor;
  return !!successor && (!successor.uniqueTo || successor.uniqueTo === civ.civ) &&
    (!successor.tech || hasTech(civ, successor.tech)) &&
    (!successor.civic || hasCivic(civ, successor.civic));
}

function candidateGroups(state: GameState, civ: Civ, cityStateId: number): QuestCandidate[][] {
  const groups: QuestCandidate[][] = [];
  const csCity = state.cities.find((city) => city.owner === cityStateId);
  if (csCity) {
    const nearbyCamps = state.tiles.filter((tile) => tile.barbCamp &&
      hexDistance(tile.q, tile.r, csCity.q, csCity.r) <= 5);
    if (nearbyCamps.length) {
      // The quest is assigned to one eligible Outpost; another camp nearby
      // does not substitute if a different civilization clears the target.
      groups.push(nearbyCamps.map((tile) => ({
        type: 'clearBarbarianCamp', target: `${tile.q},${tile.r}`,
      })));
    }
  }
  if (civ.tradeRoutes.length < tradeRouteCapacity(state, civ) && csCity &&
    state.cities.some((city) => city.owner === civ.id && tradeRouteTargets(state, civ, city).some((target) => target.id === csCity.id))) {
    groups.push([{ type: 'sendTradeRoute' }]);
  }
  const tech = TECHS.filter((item) => rulesetIncludes(state, item.requiresRuleset) && item.boost && !civ.boosts[item.id] && !hasTech(civ, item.id));
  const civic = CIVICS.filter((item) => rulesetIncludes(state, item.requiresRuleset) && item.inspiration && !civ.inspirations[item.id] && !civ.civics.includes(item.id));
  if (tech.length) groups.push(tech.map((item) => ({ type: 'triggerTechBoost', target: item.id })));
  if (civic.length) groups.push(civic.map((item) => ({ type: 'triggerCivicBoost', target: item.id })));
  const replacedUnits = new Set(UNITS
    .filter((unit) => unit.uniqueTo === civ.civ)
    .map((unit) => unitReplacementForRuleset(unit, state.ruleset ?? 'gatheringStorm'))
    .filter((id): id is string => !!id));
  const militaryUnits = UNITS.filter((unit) =>
    rulesetIncludes(state, unit.requiresRuleset) &&
    ['melee', 'ranged', 'antiCavalry', 'cavalry', 'siege', 'navalMelee', 'navalRanged', 'navalRaider'].includes(unit.class) &&
    !unit.faithCost && !unitQuestIsObsolete(state, civ, unit.id) &&
    !replacedUnits.has(unit.id) &&
    ERAS.indexOf(unit.era) <= ERAS.indexOf(civ.era) && (!unit.tech || hasTech(civ, unit.tech)) &&
    (!unit.civic || hasCivic(civ, unit.civic)) && (!unit.uniqueTo || unit.uniqueTo === civ.civ) &&
    state.cities.some((city) => city.owner === civ.id && canAffordUnitResource(state, civ, unit, city.id)));
  if (militaryUnits.length) groups.push(militaryUnits.map((unit) => ({ type: 'trainUnit', target: unit.id })));
  const specialtyDistricts = DISTRICTS.filter((district) =>
    rulesetIncludes(state, district.requiresRuleset) && district.id !== 'cityCenter' && district.costProgression !== 'none' &&
    (!district.tech || hasTech(civ, district.tech)) && (!district.civic || hasCivic(civ, district.civic)) &&
    (!district.uniqueTo || district.uniqueTo === civ.civ) &&
    state.cities.some((city) => city.owner === civ.id &&
      availableDistrictsForCity(state, city).includes(district.id) &&
      !productionQueueBlockerReason(state, city, { kind: 'district', id: district.id, progress: 0 }, true) &&
      state.tiles.some((tile) => districtPlacementValid(state, city, tile, district.id))));
  if (specialtyDistricts.length) groups.push(specialtyDistricts.map((district) => ({ type: 'constructDistrict', target: district.id })));
  const currentEra = ERAS.indexOf(civ.era);
  const availableGreatPersonClasses = GREAT_PEOPLE.filter((person) =>
    rulesetIncludes(state, person.requiresRuleset) && contentPackIncludes(state, person.requiresContentPack) &&
    ERAS.indexOf(person.era) <= currentEra + 1 &&
    !state.civs.some((owner) => owner.greatPeopleRecruited.includes(`${person.class}:${person.id}`)));
  const greatPersonClasses = [...new Set(availableGreatPersonClasses.map((person) => person.class))];
  if (greatPersonClasses.length) groups.push(greatPersonClasses.map((target) => ({ type: 'recruitGreatPerson', target })));
  if (civ.religion !== null && csCity?.religion !== civ.religion) {
    groups.push([{ type: 'convertCityStateReligion', target: String(civ.religion) }]);
  }
  return groups;
}

export function assignCityStateQuest(state: GameState, civ: Civ, cityStateId: number): void {
  const relation = civ.diplomacy[cityStateId];
  const cityState = state.civs.find((item) => item.id === cityStateId);
  if (!cityState?.alive || !cityState.isCityState) return;
  if (!relation || relation.war || (civ.envoysSent[cityStateId] ?? 0) < 1) return;
  if (relation.cityStateQuest && relation.cityStateQuest.assignedWorldEra === state.worldEra) return;
  const groups = candidateGroups(state, civ, cityStateId);
  if (!groups.length) {
    delete relation.cityStateQuest;
    return;
  }
  const rng = new RNG(state.rngState);
  const picked = rng.pick(rng.pick(groups));
  state.rngState = rng.state;
  relation.cityStateQuest = { ...picked, assignedWorldEra: state.worldEra };
}

export function progressCityStateQuests(state: GameState, civId: number, type: CityStateQuestType, target?: string, cityStateId?: number): void {
  const civ = state.civs.find((item) => item.id === civId);
  if (!civ || civ.isCityState) return;
  let envoyAwarded = false;
  for (const [id, relation] of Object.entries(civ.diplomacy)) {
    const csId = Number(id);
    const quest = relation.cityStateQuest;
    if (!quest || quest.completed || quest.failed || relation.war || (cityStateId !== undefined && csId !== cityStateId)) continue;
    if (quest.type !== type) continue;
    const districtMatch = type === 'constructDistrict' && quest.target !== undefined && target !== undefined &&
      (quest.target === target || DISTRICT_BY_ID[target as keyof typeof DISTRICT_BY_ID]?.replaces === quest.target);
    if (quest.target !== undefined && quest.target !== target && !districtMatch) continue;
    quest.completed = true;
    // Quest Envoys are placed immediately and can expand City-State borders.
    const previousEnvoys = civ.envoysSent[csId] ?? 0;
    const awardedEnvoys = envoyAssignmentMultiplier(state, civId, csId);
    const strongestRivalEnvoys = state.civs
      .filter((other) => other.alive && !other.isCityState && other.id !== civId)
      .reduce((highest, other) => Math.max(highest, other.envoysSent[csId] ?? 0), 0);
    civ.envoysSent[csId] = previousEnvoys + awardedEnvoys;
    expandCityStateBordersForEnvoys(state, csId, previousEnvoys, civ.envoysSent[csId], strongestRivalEnvoys);
    envoyAwarded = true;
    if (civ.isHuman) {
      const cityStateCiv = state.civs.find((item) => item.id === csId);
      const name = CITY_STATE_BY_ID[cityStateCiv?.civ ?? '']?.name ?? 'City-State';
      state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: civ.id, text: `Quest complete for ${name}: +${awardedEnvoys} Envoy${awardedEnvoys === 1 ? '' : 's'}.`, type: 'diplo' });
    }
  }
  if (envoyAwarded) syncSuzerainWars(state);
}

export function failCityStateQuestTargets(civ: Civ, type: 'triggerTechBoost' | 'triggerCivicBoost', target: string): void {
  for (const relation of Object.values(civ.diplomacy)) {
    const quest = relation.cityStateQuest;
    if (quest && !quest.completed && !quest.failed && quest.type === type && quest.target === target) quest.failed = true;
  }
}

/** A unit-training quest ends when research unlocks that unit's next upgrade. */
export function failObsoleteUnitCityStateQuests(state: GameState, civ: Civ): void {
  for (const relation of Object.values(civ.diplomacy)) {
    const quest = relation.cityStateQuest;
    if (!quest || quest.completed || quest.failed || quest.type !== 'trainUnit' || !quest.target) continue;
    if (unitQuestIsObsolete(state, civ, quest.target)) quest.failed = true;
  }
}

export function cancelCityStateQuest(civ: Civ, cityStateId: number): void {
  const quest = civ.diplomacy[cityStateId]?.cityStateQuest;
  if (quest && !quest.completed) quest.failed = true;
}

export function progressBarbarianCampQuests(state: GameState, civId: number, q: number, r: number): void {
  const campTile = state.tiles.find((tile) => tile.q === q && tile.r === r);
  if (!campTile) return;
  for (const civ of state.civs) {
    if (!civ.alive || civ.isCityState) continue;
    for (const [id, relation] of Object.entries(civ.diplomacy)) {
      const quest = relation.cityStateQuest;
      const cityStateId = Number(id);
      const city = state.cities.find((item) => item.owner === cityStateId);
      const target = `${campTile.q},${campTile.r}`;
      if (!city || !quest || quest.completed || quest.failed || quest.type !== 'clearBarbarianCamp' ||
        (quest.target !== undefined && quest.target !== target) ||
        hexDistance(campTile.q, campTile.r, city.q, city.r) > 5) continue;
      if (civ.id === civId && !relation.war) {
        // This camp qualifies only for this City-State's own five-tile quest.
        progressCityStateQuests(state, civ.id, 'clearBarbarianCamp', target, cityStateId);
      } else if (quest.target === target) {
        // Keep old saves' explicitly targeted quests valid; new quests are
        // proximity-based and remain possible if a different camp is cleared.
        quest.failed = true;
      } else if (quest.target === undefined && !state.tiles.some((tile) => tile.barbCamp &&
        hexDistance(tile.q, tile.r, city.q, city.r) <= 5)) {
        // A foreign player cleared the last remaining camp that could satisfy
        // this proximity objective, so the quest is no longer achievable.
        quest.failed = true;
      }
    }
  }
}

export function refreshCityStateQuests(state: GameState, civ: Civ): void {
  if (civ.isCityState || !civ.alive) return;
  for (const id of Object.keys(civ.diplomacy).map(Number)) {
    const relation = civ.diplomacy[id];
    const cityState = state.civs.find((item) => item.id === id);
    const quest = relation.cityStateQuest;
    const canIssueQuest = !quest || ((quest.completed || quest.failed) && quest.assignedWorldEra !== state.worldEra);
    if (cityState?.alive && cityState.isCityState && (civ.envoysSent[id] ?? 0) > 0 && canIssueQuest) {
      // Open quests carry across World Era transitions. Closed quests wait for
      // a later Era before another is issued.
      assignCityStateQuest(state, civ, id);
    }
  }
}
