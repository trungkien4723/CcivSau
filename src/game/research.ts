import type { Age, Civ, Era, GameState } from './types';
import { ERAS, eraIndex, roadTierForEra, roadTierIndex, setRoadBaseTier } from './types';
import { TECHS, TECH_BY_ID } from './data/techs';
import { DISTRICT_BY_ID } from './data/districts';
import { CIVICS, CIVIC_BY_ID } from './data/civics';
import { GOVERNMENTS, POLICIES, POLICY_BY_ID } from './data/governments';
import { grantDifficultyEraBoosts, grantTechBoost, scanBoosts, triggerBoost } from './boosts';
import { getCiv, hasCivic, hasTech } from './map';
import { gameSpeedCostMultiplier } from './speed';
import { failCityStateQuestTargets, failObsoleteUnitCityStateQuests } from './cityStateQuests';
import { RNG } from './rng';
import { addEraScore } from './moments';
import { upgradeObsoleteUnitProduction } from './cities';
import { dedicationsAvailableInEra, goldenAgeDedicationApplies, requiredDedicationCount, skyAndStarsEurekas } from './dedications';
import { applyDedicationSelectionRewards } from './dedicationRewards';
import { gameHasExpansion, rulesetIncludes } from './ruleset';
import { hasSuzerainBonus } from './mods';
import { grantCatherineCastleSpy, grantWuDefensiveTacticsSpy } from './espionage';
import { grantComandanteGeneral } from './granColombia';
import { grantCreePotteryTrader } from './cree';
import { grantFreeUnitOrQueue, spawnUnit } from './spawn';
import { civYields } from './yields';
import { gainDiplomaticFavor } from './swedenCompetitions';
export { addEraScore } from './moments';

/** Standard Rules and Rise & Fall Future Tech has these four direct prerequisites. */
export const STANDARD_FUTURE_TECH_PREREQUISITES = ['satellites', 'robotics', 'nanotechnology', 'nuclearFusion'] as const;

// Immediate Envoy rewards on civic completion for nodes present in this tree.
// Missing Gathering Storm civics and their rewards are tracked in the audit ledger.
export const CIVIC_ENVOY_REWARDS: Record<string, number> = {
  mysticism: 1,
  militaryTrainingCivic: 1,
  theologyCivic: 1,
  navalTradition: 1,
  mercenaries: 1,
  colonialism: 2,
  operaAndBallet: 2,
  naturalHistory: 2,
  scorchedEarth: 2,
  conservation: 3,
  capitalism: 1,
  nuclearProgram: 3,
  culturalHeritage: 3,
  nearFutureGovernance: 3,
  globalWarmingMitigation: 3,
};

export function isRepeatableTech(techId: string): boolean {
  return TECH_BY_ID[techId]?.repeatable === true;
}

export function isRepeatableCivic(civicId: string): boolean {
  return CIVIC_BY_ID[civicId]?.repeatable === true;
}

export function grantVillageFreeTech(state: GameState, civ: Civ, rng = new RNG(state.rngState)): string | null {
  const candidates = availableTechs(state, civ).filter((id) => !isRepeatableTech(id));
  if (candidates.length === 0) return null;
  const techId = candidates[rng.int(0, candidates.length - 1)];
  state.rngState = rng.state;
  completeTech(state, civ, techId, 0);
  return TECH_BY_ID[techId]?.name ?? techId;
}

export function techCost(state: GameState, techId: string): number {
  const t = TECH_BY_ID[techId];
  if (!t) return 0;
  const standardFutureTech = techId === 'futureTech' && !gameHasExpansion(state, 'gatheringStorm');
  const selectedRuleset = state.ruleset ?? 'gatheringStorm';
  const baseCost = standardFutureTech ? 2500 : t.costByRuleset?.[selectedRuleset] ?? t.cost;
  const nodeEra = standardFutureTech ? 'information' : t.era;
  return Math.round(baseCost * gameSpeedCostMultiplier(state.gameSpeed) * eraCostMultiplier(state.worldEra, nodeEra));
}

export function civicCost(state: GameState, civicId: string): number {
  const c = CIVIC_BY_ID[civicId];
  if (!c) return 0;
  const standardFutureCivic = civicId === 'futureCivic' && !gameHasExpansion(state, 'gatheringStorm');
  const selectedRuleset = state.ruleset ?? 'gatheringStorm';
  const baseCost = standardFutureCivic ? 3200 : c.costByRuleset?.[selectedRuleset] ?? c.cost;
  const nodeEra = standardFutureCivic ? 'information' : c.era;
  return Math.round(baseCost * gameSpeedCostMultiplier(state.gameSpeed) * eraCostMultiplier(state.worldEra, nodeEra));
}

/** Progress through only the nodes present in the selected technology tree. */
export function techTreeProgress(state: GameState, civ: Civ): number {
  const nodes = TECHS.filter((node) => rulesetIncludes(state, node.requiresRuleset));
  return nodes.length ? civ.techs.filter((id) => rulesetIncludes(state, TECH_BY_ID[id]?.requiresRuleset)).length / nodes.length : 0;
}

/** Progress through only the nodes present in the selected civic tree. */
export function civicTreeProgress(state: GameState, civ: Civ): number {
  const nodes = CIVICS.filter((node) => rulesetIncludes(state, node.requiresRuleset));
  return nodes.length ? civ.civics.filter((id) => rulesetIncludes(state, CIVIC_BY_ID[id]?.requiresRuleset)).length / nodes.length : 0;
}

export function combinedTreeProgress(state: GameState, civ: Civ): number {
  return Math.max(techTreeProgress(state, civ), civicTreeProgress(state, civ));
}

function eraCostMultiplier(worldEra: Era, nodeEra: Era): number {
  const distance = eraIndex(nodeEra) - eraIndex(worldEra);
  return distance < 0 ? 0.8 : distance > 0 ? 1.2 : 1;
}

function baseFutureTechReady(state: GameState, civ: Civ): boolean {
  return STANDARD_FUTURE_TECH_PREREQUISITES.every((id) => hasTech(civ, id));
}

export function availableTechs(state: GameState, civ: Civ): string[] {
  return TECHS.filter((t) => rulesetIncludes(state, t.requiresRuleset) &&
    (!hasTech(civ, t.id) || isRepeatableTech(t.id)) &&
    (t.id === 'futureTech' && !gameHasExpansion(state, 'gatheringStorm')
      ? baseFutureTechReady(state, civ) : t.prereqs.every((p) => hasTech(civ, p))))
    .map((t) => t.id);
}

export function availableCivics(state: GameState, civ: Civ): string[] {
  return CIVICS.filter((c) => rulesetIncludes(state, c.requiresRuleset) &&
    (!hasCivic(civ, c.id) || isRepeatableCivic(c.id)) &&
    c.prereqs.every((p) => hasCivic(civ, p)))
    .map((c) => c.id);
}

function prerequisiteRoute<T extends { id: string; prereqs: string[] }>(
  goal: string, owned: (id: string) => boolean, defs: Record<string, T>, allowed: (id: string) => boolean = () => true,
): string[] | null {
  const route: string[] = [];
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string): boolean => {
    if (owned(id) || visited.has(id)) return true;
    const def = defs[id];
    if (!def || !allowed(id) || visiting.has(id)) return false;
    visiting.add(id);
    for (const prereq of def.prereqs) if (!visit(prereq)) return false;
    visiting.delete(id);
    visited.add(id);
    route.push(id);
    return true;
  };
  return visit(goal) ? route : null;
}

export function selectableTechs(state: GameState, civ: Civ): string[] {
  return TECHS.filter((t) => {
    if (!rulesetIncludes(state, t.requiresRuleset)) return false;
    if (t.id === 'futureTech' && !gameHasExpansion(state, 'gatheringStorm')) return baseFutureTechReady(state, civ);
    if (!hasTech(civ, t.id)) return prerequisiteRoute(t.id, (id) => hasTech(civ, id), TECH_BY_ID,
      (id) => rulesetIncludes(state, TECH_BY_ID[id]?.requiresRuleset)) !== null;
    return isRepeatableTech(t.id) && availableTechs(state, civ).includes(t.id);
  }).map((t) => t.id);
}

export function selectableCivics(state: GameState, civ: Civ): string[] {
  return CIVICS.filter((c) => {
    if (!rulesetIncludes(state, c.requiresRuleset)) return false;
    if (!hasCivic(civ, c.id)) return prerequisiteRoute(c.id, (id) => hasCivic(civ, id), CIVIC_BY_ID,
      (id) => rulesetIncludes(state, CIVIC_BY_ID[id]?.requiresRuleset)) !== null;
    return isRepeatableCivic(c.id) && availableCivics(state, civ).includes(c.id);
  }).map((c) => c.id);
}

export function techRoute(state: GameState, civ: Civ, goal: string): string[] | null {
  if (goal === 'futureTech' && !gameHasExpansion(state, 'gatheringStorm')) {
    return baseFutureTechReady(state, civ) ? ['futureTech'] : null;
  }
  return prerequisiteRoute(goal, (id) => hasTech(civ, id), TECH_BY_ID,
    (id) => rulesetIncludes(state, TECH_BY_ID[id]?.requiresRuleset));
}

export function civicRoute(state: GameState, civ: Civ, goal: string): string[] | null {
  return prerequisiteRoute(goal, (id) => hasCivic(civ, id), CIVIC_BY_ID,
    (id) => rulesetIncludes(state, CIVIC_BY_ID[id]?.requiresRuleset));
}

export function startResearch(state: GameState, civ: Civ, techId: string): boolean {
  const t = TECH_BY_ID[techId];
  if (!t || !rulesetIncludes(state, t.requiresRuleset) || (hasTech(civ, techId) && !isRepeatableTech(techId))) return false;
  if (techId === 'futureTech' && !gameHasExpansion(state, 'gatheringStorm') && !baseFutureTechReady(state, civ)) return false;
  const route = hasTech(civ, techId) && isRepeatableTech(techId) ? [techId] : techRoute(state, civ, techId);
  if (!route?.length) return false;
  const first = route[0];
  if (civ.researching && civ.researching !== techId) {
    civ.techProgress[civ.researching] = civ.researchProgress;
  }
  civ.researchGoal = techId;
  civ.researching = first;
  civ.researchProgress = civ.techProgress[first] ?? 0;
  return true;
}

export function startCivic(state: GameState, civ: Civ, civicId: string): boolean {
  const c = CIVIC_BY_ID[civicId];
  if (!c || !rulesetIncludes(state, c.requiresRuleset) || (hasCivic(civ, civicId) && !isRepeatableCivic(civicId))) return false;
  const route = hasCivic(civ, civicId) && isRepeatableCivic(civicId) ? [civicId] : civicRoute(state, civ, civicId);
  if (!route?.length) return false;
  const first = route[0];
  if (civ.civic && civ.civic !== civicId) {
    civ.civicProgressMap[civ.civic] = civ.civicProgress;
  }
  civ.civicGoal = civicId;
  civ.civic = first;
  civ.civicProgress = civ.civicProgressMap[first] ?? 0;
  return true;
}

function autoResearch(state: GameState, civ: Civ): void {
  if (civ.isHuman) return;
  const avail = availableTechs(state, civ);
  if (avail.length === 0) {
    civ.researching = null;
    return;
  }
  avail.sort((a, b) => techCost(state, a) - techCost(state, b));
  startResearch(state, civ, avail[0]);
}

function autoCivic(state: GameState, civ: Civ): void {
  if (civ.isHuman) return;
  const avail = availableCivics(state, civ);
  if (avail.length === 0) {
    civ.civic = null;
    return;
  }
  avail.sort((a, b) => civicCost(state, a) - civicCost(state, b));
  startCivic(state, civ, avail[0]);
}

function hasResearchFromEra(civ: Civ, era: Era, track: 'tech' | 'civic'): boolean {
  const ids = track === 'tech' ? civ.techs : civ.civics;
  const definitions = track === 'tech' ? TECH_BY_ID : CIVIC_BY_ID;
  return ids.some((id) => definitions[id]?.era === era);
}

function awardFirstResearchOfEra(state: GameState, civ: Civ, era: Era, track: 'tech' | 'civic'): void {
  // Ancient is the starting Era; Future research repeats and has no following Era.
  if (!gameHasExpansion(state, 'riseAndFall') || civ.isCityState || era === 'ancient' || era === 'future' || hasResearchFromEra(civ, era, track)) return;
  const worldFirst = !state.civs.some((other) => other.id !== civ.id && !other.isCityState &&
    hasResearchFromEra(other, era, track));
  const trackName = track === 'tech' ? 'technology' : 'civic';
  addEraScore(state, civ, worldFirst ? 2 : 1,
    worldFirst ? `Completed the world's first ${trackName} of the ${era} era` : `Completed the first ${trackName} of the ${era} era`);
}

function updateEra(state: GameState, civ: Civ): void {
  let max: Era = 'ancient';
  for (const id of civ.techs) {
    const t = TECH_BY_ID[id];
    if (t && eraIndex(t.era) > eraIndex(max)) max = t.era;
  }
  for (const id of civ.civics) {
    const c = CIVIC_BY_ID[id];
    if (c && eraIndex(c.era) > eraIndex(max)) max = c.era;
  }
  // Future Era is a Gathering Storm era; Standard Rules and Rise & Fall end
  // at the Information Era even though repeatable Future Tech/Civic exist.
  if (!gameHasExpansion(state, 'gatheringStorm') && max === 'future') max = 'information';
  if (eraIndex(max) > eraIndex(civ.era)) {
    civ.era = max;
    if (!gameHasExpansion(state, 'riseAndFall')) grantComandanteGeneral(state, civ);
    const seoul = state.civs.find((cityState) => cityState.isCityState && cityState.civ === 'seoul' &&
      hasSuzerainBonus(state, civ.id, cityState.id));
    if (seoul) {
      const eurekas = TECHS.filter((tech) => tech.era === max && tech.boost && rulesetIncludes(state, tech.requiresRuleset) &&
        !civ.boosts[tech.id] && !hasTech(civ, tech.id));
      if (eurekas.length) {
        const rng = new RNG(state.rngState);
        const picked = rng.pick(eurekas);
        state.rngState = rng.state;
        grantTechBoost(state, civ, picked.id, `Seoul granted a ${max} Era Eureka: ${picked.name}.`);
      }
    }
    for (const tile of state.tiles) {
      if (!tile.road) continue;
      const routeOwner = tile.roadOwner === undefined ? undefined : getCiv(state, tile.roadOwner);
      const territoryOwner = tile.owner === undefined ? undefined : getCiv(state, tile.owner);
      if (tile.roadOwner !== civ.id && territoryOwner?.id !== civ.id) continue;
      const routeTier = roadTierForEra(routeOwner?.era ?? state.worldEra);
      if (tile.roadTier !== 'railroad' && (!tile.roadTier ||
          roadTierIndex(routeTier) > roadTierIndex(tile.roadTierBase ?? tile.roadTier))) {
        setRoadBaseTier(tile, routeTier, territoryOwner?.civ === 'persia');
      }
    }
    grantDifficultyEraBoosts(state, civ);
  }
}

/** Resolve Age Score for every civilization at the shared world-era boundary. */
export function processWorldEraTransition(state: GameState): void {
  const nextEraIndex = eraIndex(state.worldEra) + 1;
  if (nextEraIndex >= ERAS.length) return;

  const players = state.civs.filter((civ) => civ.alive && !civ.isCityState);
  if (!players.length) return;
  const nextEraPlayers = players.filter((civ) => eraIndex(civ.era) >= nextEraIndex).length;
  const minimumTurns = Math.round(40 * gameSpeedCostMultiplier(state.gameSpeed));
  const maximumTurns = Math.round(60 * gameSpeedCostMultiplier(state.gameSpeed));
  const countdownLength = 10;
  const elapsed = (state.worldEraTurnsElapsed ?? 0) + 1;
  let countdown = state.worldEraCountdown ?? null;

  if (countdown !== null) {
    countdown -= 1;
  } else if ((elapsed >= minimumTurns && nextEraPlayers >= Math.ceil(players.length / 2)) ||
    elapsed >= maximumTurns - countdownLength) {
    countdown = countdownLength;
    for (const civ of players) {
      if (!civ.isHuman) continue;
      state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `The World Era will advance to ${ERAS[nextEraIndex]} in ${countdownLength} turns.`, type: 'era',
      });
    }
  }

  if (elapsed < maximumTurns && !(countdown !== null && countdown <= 0)) {
    state.worldEraTurnsElapsed = elapsed;
    state.worldEraCountdown = countdown;
    return;
  }

  const nextWorldEra = ERAS[nextEraIndex];
  state.worldEra = nextWorldEra;
  state.worldEraTurnsElapsed = 0;
  state.worldEraCountdown = null;
  for (const civ of state.civs) {
    if (!civ.alive || civ.isCityState) continue;
    grantComandanteGeneral(state, civ);
    // Rise & Fall adds a free government/policy configuration change at each
    // World Era transition; Standard Rules only grants the documented
    // civic/slot-change opportunities.
    if (gameHasExpansion(state, 'riseAndFall')) civ.freePolicyChangeAvailable = true;
    const previousAge = civ.age;
    const currentCityCount = state.cities.filter((city) => city.owner === civ.id).length;
    // Age thresholds use the empire size when this World Era began, not the
    // potentially larger or smaller empire at the transition boundary.
    const thresholdCityCount = civ.ageStartCityCount ?? currentCityCount;
    const priorAgeShift = 5 * ((civ.goldenAgesEntered ?? 0) - (civ.darkAgesEntered ?? 0));
    const darkAgeThreshold = 12 + thresholdCityCount + priorAgeShift;
    const goldenAgeThreshold = 24 + thresholdCityCount + priorAgeShift;
    let age: Age = 'normal';
    if (civ.eraScore >= goldenAgeThreshold) age = previousAge === 'dark' ? 'heroic' : 'golden';
    else if (civ.eraScore < darkAgeThreshold) age = 'dark';
    civ.age = age;
    // Age- and World-Era-limited cards stop being active as soon as their
    // eligibility ends. Civilopedia documents Dark Age cards as active only
    // during a Dark Age; the shipped patch notes also fixed cards persisting
    // beyond their appropriate era. A free reconfiguration opportunity is
    // granted above for this Rise & Fall / Gathering Storm transition.
    civ.policies = civ.policies.filter((policyId) => {
      const policy = POLICY_BY_ID[policyId];
      if (!policy) return true;
      if (policy.darkAgeOnly && age !== 'dark') return false;
      if (policy.minWorldEra && eraIndex(nextWorldEra) < eraIndex(policy.minWorldEra)) return false;
      if (policy.maxWorldEra && eraIndex(nextWorldEra) > eraIndex(policy.maxWorldEra)) return false;
      return true;
    });
    if (age === 'golden' || age === 'heroic') {
      civ.goldenAgesEntered = (civ.goldenAgesEntered ?? 0) + 1;
    }
    else if (age === 'dark') civ.darkAgesEntered = (civ.darkAgesEntered ?? 0) + 1;
    civ.ageTurns = 0;
    civ.ageStartCityCount = currentCityCount;
    civ.eraScore = 0;
    const availableDedications = dedicationsAvailableInEra(nextWorldEra);
    civ.ageDedications = [];
    civ.dedicationPending = availableDedications.length > 0 && civ.isHuman;
    if (availableDedications.length && !civ.isHuman) {
      // The AI makes a legal choice; strategy weighting can refine its selection
      // without changing the set of options or age-specific selection count.
      civ.ageDedications = availableDedications.slice(0, requiredDedicationCount(age)).map((entry) => entry.id);
      applyDedicationSelectionRewards(state, civ);
      if (goldenAgeDedicationApplies(civ, 'skyStars')) {
        for (const techId of skyAndStarsEurekas(nextWorldEra)) {
          grantTechBoost(state, civ, techId, `Sky and Stars grants the Eureka for ${TECH_BY_ID[techId]?.name ?? techId}.`);
        }
      }
    }
    if (civ.isHuman) {
      state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: age === 'golden' || age === 'heroic'
          ? `A ${age === 'heroic' ? 'Heroic' : 'Golden'} Age dawns! ${civ.leader}'s empire enters the ${nextWorldEra} era.${availableDedications.length ? ' Choose your Dedication.' : ''}`
          : age === 'dark'
            ? `A Dark Age falls. The ${nextWorldEra} era brings hardship, but resolve remains.${availableDedications.length ? ' Choose your Dedication.' : ''}`
            : `Your civilization enters the ${nextWorldEra} era.${availableDedications.length ? ' Choose your Dedication.' : ''}`,
        type: 'era',
      });
    }
  }
}

export function completeTech(state: GameState, civ: Civ, techId: string, overflow: number): void {
  const t = TECH_BY_ID[techId];
  if (!t || !rulesetIncludes(state, t.requiresRuleset)) return;
  const repeatable = isRepeatableTech(techId);
  const firstCompletion = !hasTech(civ, techId);
  if (!firstCompletion && !repeatable) return;
  // Navigation research can make a previously unreachable settlement route
  // viable. Wake stranded AI Settlers immediately instead of leaving them
  // asleep until the generic 20-turn retry timer expires.
  if (firstCompletion && ['shipbuilding', 'cartography'].includes(techId)) {
    for (const unit of state.units) {
      if (unit.owner === civ.id && unit.type === 'settler') delete unit.aiSettleRetryTurn;
    }
  }
  const sejongFirstTechOfEra = firstCompletion && civ.civ === 'korea' && civ.leaderVariantId === 'sejong' &&
    t.era !== 'ancient' && (t.era !== 'future' || gameHasExpansion(state, 'gatheringStorm')) &&
    !hasResearchFromEra(civ, t.era, 'tech');
  if (firstCompletion) awardFirstResearchOfEra(state, civ, t.era, 'tech');
  if (firstCompletion) civ.techs.push(techId);
  if (sejongFirstTechOfEra) {
    const cultureReward = 2 * civYields(state, civ).science;
    civ.cultureOverflow += cultureReward;
    if (civ.isHuman) state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `Hangul: gained ${cultureReward} Culture for completing your first ${t.era} Technology.`, type: 'culture',
    });
  }
  if (firstCompletion && techId === 'pottery') grantCreePotteryTrader(state, civ);
  if (firstCompletion && techId === 'sailing' && civ.civ === 'norway' && civ.leader === 'Harald Hardrada' && !civ.leaderVariantId) {
    const capital = state.cities.find((city) => city.owner === civ.id && city.isCapital);
    if (capital) grantFreeUnitOrQueue(state, civ.id, 'vikingLongship', capital.q, capital.r);
  }
  const ottomanGunpowderCapital = firstCompletion && techId === 'gunpowder' && civ.civ === 'ottomans' && !civ.leaderVariantId
    ? state.cities.find((city) => city.owner === civ.id && city.isCapital) ?? state.cities.find((city) => city.owner === civ.id)
    : undefined;
  const freeJanissary = ottomanGunpowderCapital
    ? grantFreeUnitOrQueue(state, civ.id, 'janissary', ottomanGunpowderCapital.q, ottomanGunpowderCapital.r)
    : null;
  const ottomanGovernorTitle = firstCompletion && techId === 'gunpowder' && civ.civ === 'ottomans' && !civ.leaderVariantId &&
    gameHasExpansion(state, 'riseAndFall');
  if (ottomanGovernorTitle) civ.governorTitles += 1;
  if (firstCompletion && techId === 'castles') grantCatherineCastleSpy(state, civ);
  if (firstCompletion) upgradeObsoleteUnitProduction(state, civ);
  if (firstCompletion) failObsoleteUnitCityStateQuests(state, civ);
  if (firstCompletion) failCityStateQuestTargets(civ, 'triggerTechBoost', techId);
  if (firstCompletion && techId === 'steel') {
    for (const city of state.cities) {
      if (city.owner === civ.id) city.urbanDefenseHp = 400;
    }
    for (const tile of state.tiles) {
      const district = tile.district;
      if (tile.owner === civ.id && district?.complete && !district.pillaged &&
          (district.type === 'encampment' || DISTRICT_BY_ID[district.type]?.replaces === 'encampment' || district.type === 'oppidum')) {
        district.outerDefenseHp = 400;
        district.wallLastDamagedTurn = undefined;
      }
    }
  }
  if (repeatable) civ.futureTechCompletions += 1;
  triggerBoost(state, civ.id, `tech:${techId}`);
  civ.techProgress[techId] = 0;
  if (civ.researching === techId) civ.researchProgress = 0;
  civ.scienceOverflow += Math.max(0, overflow);
  state.stats.techsResearched++;
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `Research complete: ${t.name}.${freeJanissary || ottomanGovernorTitle ? ` Suleiman receives${freeJanissary ? ' a free Janissary' : ''}${freeJanissary && ottomanGovernorTitle ? ' and' : ''}${ottomanGovernorTitle ? ' a Governor Title' : ''}.` : ''}`, type: 'science',
    });
  }
  if (firstCompletion) updateEra(state, civ);
  if (civ.researchGoal && civ.researchGoal !== techId) {
    const route = techRoute(state, civ, civ.researchGoal);
    civ.researching = route?.[0] ?? null;
    civ.researchProgress = civ.researching ? civ.techProgress[civ.researching] ?? 0 : 0;
  } else {
    civ.researchGoal = null;
    if (!civ.researching) autoResearch(state, civ);
  }
  scanBoosts(state, civ.id);
}

export function completeCivic(state: GameState, civ: Civ, civicId: string, overflow: number): void {
  const c = CIVIC_BY_ID[civicId];
  if (!c || !rulesetIncludes(state, c.requiresRuleset)) return;
  // A new Civic resets the estimate; decay begins on the following turn if
  // the player does not use the free Government/policy change immediately.
  civ.policyChangeCostAnchorTurn = state.turn;
  const repeatable = isRepeatableCivic(civicId);
  const firstCompletion = !hasCivic(civ, civicId);
  if (!firstCompletion && !repeatable) return;
  const byzantineCapital = civicId === 'divineRight' && civ.civ === 'byzantium' && civ.leader === 'Basil II'
    ? state.cities.find((city) => city.owner === civ.id && city.isCapital) ?? state.cities.find((city) => city.owner === civ.id)
    : undefined;
  const byzantineFreeTagma = firstCompletion && byzantineCapital
    ? spawnUnit(state, civ.id, 'tagma', byzantineCapital.q, byzantineCapital.r)
    : null;
  if (firstCompletion && byzantineCapital && !byzantineFreeTagma) {
    // A one-time civic reward must not disappear just because every nearby
    // unit tile is occupied when Divine Right completes.
    civ.flags['pendingByzantineTagma'] = 1;
  }
  const newlyUnlockedGovernmentOrPolicy = firstCompletion && (
    GOVERNMENTS.some((government) => government.civic === civicId && rulesetIncludes(state, government.requiresRuleset)) ||
    POLICIES.some((policy) => policy.civic === civicId &&
      rulesetIncludes(state, policy.requiresRuleset) &&
      (!(policy.darkAgeOnly || policy.legacyGovernment) || gameHasExpansion(state, 'riseAndFall')) &&
      (!policy.requiresGovernment || policy.requiresGovernment === civ.government) &&
      (!policy.legacyGovernment || ((civ.flags[`governmentLegacy:${policy.legacyGovernment}`] ?? 0) > 0 &&
        civ.government !== policy.legacyGovernment)) &&
      !(policy.obsoleteCivic && hasCivic(civ, policy.obsoleteCivic)) &&
      !(policy.obsoleteByPolicy && POLICY_BY_ID[policy.obsoleteByPolicy] &&
        hasCivic(civ, POLICY_BY_ID[policy.obsoleteByPolicy].civic)))
  );
  if (firstCompletion) awardFirstResearchOfEra(state, civ, c.era, 'civic');
  if (firstCompletion) civ.civics.push(civicId);
  if (firstCompletion && civicId === 'defensiveTactics') grantWuDefensiveTacticsSpy(state, civ);
  // Code of Laws is the first Civic: completing it establishes the default
  // Chiefdom government so the newly unlocked Military/Economic cards can be
  // equipped immediately, as in Civ VI. Requiring a separate Government
  // adoption left human players with no slots and made the whole system look
  // unavailable after researching the starting Civic.
  if (firstCompletion && civicId === 'codeOfLaws' && !civ.government) {
    civ.government = 'chiefdom';
    civ.governmentAdoptions ??= {};
    civ.governmentAdoptions.chiefdom = Math.max(1, civ.governmentAdoptions.chiefdom ?? 0);
    civ.governmentTenureTurns ??= {};
    civ.governmentTenureTurns.chiefdom ??= 0;
    civ.governmentHistory ??= [];
    if (!civ.governmentHistory.includes('chiefdom')) civ.governmentHistory.push('chiefdom');
    civ.policies = [];
  }
  if (newlyUnlockedGovernmentOrPolicy) civ.freePolicyChangeAvailable = true;
  if (firstCompletion) upgradeObsoleteUnitProduction(state, civ);
  if (firstCompletion) failObsoleteUnitCityStateQuests(state, civ);
  if (firstCompletion) {
    const previousPolicies = civ.policies ?? [];
    civ.policies = (civ.policies ?? []).filter((id) => {
      const policy = POLICY_BY_ID[id];
      if (!policy) return true;
      if (policy.obsoleteCivic && hasCivic(civ, policy.obsoleteCivic)) return false;
      const replacement = policy.obsoleteByPolicy ? POLICY_BY_ID[policy.obsoleteByPolicy] : undefined;
      return !replacement || !hasCivic(civ, replacement.civic);
    });
    // A newly obsolete slotted card leaves a slot that the player may refill
    // immediately without paying for a separate configuration change.
    if (civ.policies.length !== previousPolicies.length) civ.freePolicyChangeAvailable = true;
  }
  if (firstCompletion) failCityStateQuestTargets(civ, 'triggerCivicBoost', civicId);
  if (civicId === 'futureCivic') {
    civ.futureCivicCompletions += 1;
    if (gameHasExpansion(state, 'gatheringStorm')) {
      civ.governorTitles += 1;
      gainDiplomaticFavor(state, civ, 50);
    }
  }
  if (civicId === 'nearFutureGovernance') civ.governorTitles += 1;
  if (civicId === 'globalWarmingMitigation') civ.diplomaticVictoryPoints += 1;
  civ.civicProgressMap[civicId] = 0;
  if (civ.civic === civicId) civ.civicProgress = 0;
  civ.cultureOverflow += Math.max(0, overflow);
  const gainedEnvoys = CIVIC_ENVOY_REWARDS[civicId] ?? 0;
  if (gainedEnvoys) civ.envoys += gainedEnvoys;
  if (civ.isHuman) {
    const bonusText = [
      gainedEnvoys ? `+${gainedEnvoys} Envoys available` : '',
      civicId === 'futureCivic' && gameHasExpansion(state, 'gatheringStorm') ? '+1 Governor Title, +50 Diplomatic Favor' : '',
      civicId === 'nearFutureGovernance' ? '+1 Governor Title' : '',
      civicId === 'globalWarmingMitigation' ? '+1 Diplomatic Victory point' : '',
      byzantineFreeTagma ? 'Basil II receives a free Tagma' : '',
    ].filter(Boolean).join('; ');
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `Civic unlocked: ${c.name}.${bonusText ? ` ${bonusText}.` : ''}`, type: 'culture',
    });
  }
  if (firstCompletion) updateEra(state, civ);
  if (civ.civicGoal && civ.civicGoal !== civicId) {
    const route = civicRoute(state, civ, civ.civicGoal);
    civ.civic = route?.[0] ?? null;
    civ.civicProgress = civ.civic ? civ.civicProgressMap[civ.civic] ?? 0 : 0;
  } else {
    civ.civicGoal = null;
    if (!civ.civic) autoCivic(state, civ);
  }
  scanBoosts(state, civ.id);
}

/** Retry Basil II's blocked Divine Right reward once an owned city has space. */
export function processPendingByzantineTagma(state: GameState): void {
  for (const civ of state.civs) {
    if (!civ.alive || civ.civ !== 'byzantium' || civ.leader !== 'Basil II' ||
        !(civ.flags['pendingByzantineTagma'] ?? 0)) continue;
    const cities = state.cities.filter((city) => city.owner === civ.id)
      .sort((a, b) => Number(b.isCapital) - Number(a.isCapital) || a.id - b.id);
    for (const city of cities) {
      const unit = spawnUnit(state, civ.id, 'tagma', city.q, city.r);
      if (!unit) continue;
      delete civ.flags['pendingByzantineTagma'];
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: 'A Tagma joins your army from Divine Right.', type: 'good', q: unit.q, r: unit.r,
      });
      break;
    }
  }
}

export function processResearch(state: GameState, civ: Civ, science: number, culture: number): void {
  civ.scienceOverflow += science;
  if (!civ.researching && !civ.isHuman) autoResearch(state, civ);
  if (civ.researching) {
    const cost = techCost(state, civ.researching);
    civ.researchProgress += civ.scienceOverflow;
    civ.scienceOverflow = 0;
    civ.techProgress[civ.researching] = civ.researchProgress;
    if (civ.researchProgress >= cost) {
      const overflow = civ.researchProgress - cost;
      const id = civ.researching;
      civ.researching = null;
      civ.researchProgress = 0;
      completeTech(state, civ, id, overflow);
    }
  }

  civ.cultureOverflow += culture;
  if (!civ.civic && !civ.isHuman) autoCivic(state, civ);
  if (civ.civic) {
    const cost = civicCost(state, civ.civic);
    const availableCulture = civ.cultureOverflow;
    const appliedCulture = Math.min(availableCulture, Math.max(0, cost - civ.civicProgress));
    civ.civicCultureAppliedLifetime += appliedCulture;
    civ.civicProgress += availableCulture;
    civ.cultureOverflow = 0;
    civ.civicProgressMap[civ.civic] = civ.civicProgress;
    if (civ.civicProgress >= cost) {
      const overflow = civ.civicProgress - cost;
      const id = civ.civic;
      civ.civic = null;
      civ.civicProgress = 0;
      completeCivic(state, civ, id, overflow);
    }
  }
}

export function researchPercent(state: GameState, civ: Civ, techId: string): number {
  const cost = techCost(state, techId) || 1;
  const p = civ.techProgress[techId] ?? 0;
  return Math.max(0, Math.min(100, (p / cost) * 100));
}

export function civicPercent(state: GameState, civ: Civ, civicId: string): number {
  const cost = civicCost(state, civicId) || 1;
  const p = civ.civicProgressMap[civicId] ?? 0;
  return Math.max(0, Math.min(100, (p / cost) * 100));
}

export function eraName(era: Era): string {
  return era.charAt(0).toUpperCase() + era.slice(1);
}

export { ERAS, triggerBoost };
