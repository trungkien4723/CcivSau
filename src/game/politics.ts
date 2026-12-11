import { governmentInherentText } from './government';
import { eraIndex, type Civ, type GameState, type GovernmentDef, type PolicyDef, type PolicySlot } from './types';
import { GOVERNMENTS, GOVERNMENT_BY_ID, POLICIES, POLICY_BY_ID } from './data/governments';
import { civMods } from './mods';
import { hasCivic } from './map';
import { scanBoosts } from './boosts';
import { addEraScore } from './research';
import { gameHasExpansion, rulesetIncludes } from './ruleset';
import { gameSpeedDef } from './speed';
import { cityStats } from './yields';
import { UNIT_BY_ID } from './data/units';
import { DISTRICT_BY_ID } from './data/districts';
import { getSuzerain } from './mods';

/**
 * Approximation of the Civ VI policy reconfiguration quote. The public game
 * data gives a speed-scaled per-turn decay, but not the full runtime formula.
 * Scale the estimated starting quote with completed Civics to reproduce the
 * observed early/mid/late-game range, then decay it until another Civic or
 * payment resets the anchor. This remains an approximation pending a
 * reference-runtime price table.
 */
export function policyReconfigurationCost(state: GameState, civ: Civ): number {
  const speed = gameSpeedDef(state.gameSpeed);
  const anchor = civ.policyChangeCostAnchorTurn ?? state.turn;
  const turnsSinceAnchor = Math.max(0, state.turn - anchor);
  const civicCount = Math.max(0, civ.civics.length);
  const estimatedBase = 40 + civicCount * 13;
  const scaledBase = Math.round(estimatedBase * speed.costMultiplier);
  // policyChangeCostDrop and Minimum already contain each speed's scaling.
  return Math.max(speed.policyChangeCostMinimum, scaledBase - turnsSinceAnchor * speed.policyChangeCostDrop);
}

/** Charge once to open this turn's complete Government/policy editor. */
export function unlockPolicyReconfiguration(state: GameState, civ: Civ, waiveGold = false): { ok: boolean; reason?: string } {
  if (civ.policyReconfigurationTurn === state.turn) {
    // This turn's complete editor is already open, so a newly earned free
    // change has been covered by that same unlock and should not linger.
    civ.freePolicyChangeAvailable = false;
    return { ok: true };
  }
  if ((civ.anarchyTurnsRemaining ?? 0) > 0) return { ok: false, reason: 'Cannot change Government or policies during Anarchy.' };
  if (civ.freePolicyChangeAvailable) {
    civ.freePolicyChangeAvailable = false;
  } else if (!waiveGold) {
    const cost = policyReconfigurationCost(state, civ);
    if (civ.gold < cost) return { ok: false, reason: `Changing Government or policies costs ${cost} Gold; you have ${Math.floor(civ.gold)}.` };
    civ.gold -= cost;
    civ.policyChangeCostAnchorTurn = state.turn;
  }
  civ.policyReconfigurationTurn = state.turn;
  return { ok: true };
}
function policyIsObsolete(civ: Civ, policy: PolicyDef): boolean {
  if (policy.obsoleteCivic && hasCivic(civ, policy.obsoleteCivic)) return true;
  const replacement = policy.obsoleteByPolicy ? POLICY_BY_ID[policy.obsoleteByPolicy] : undefined;
  return !!replacement && !!replacement.civic && hasCivic(civ, replacement.civic);
}

function policyIsAvailable(state: GameState, civ: Civ, policy: PolicyDef, governmentId = civ.government): boolean {
  if (!rulesetIncludes(state, policy.requiresRuleset)) return false;
  // Dark Age cards and Government legacy cards were introduced by Rise & Fall.
  if ((policy.darkAgeOnly || policy.legacyGovernment) && !gameHasExpansion(state, 'riseAndFall')) return false;
  if (!hasCivic(civ, policy.civic)) return false;
  if (policyIsObsolete(civ, policy)) return false;
  if (policy.requiresGovernment && policy.requiresGovernment !== governmentId) return false;
  if (policy.legacyGovernment && !((civ.flags[`governmentLegacy:${policy.legacyGovernment}`] ?? 0) > 0 &&
      governmentId !== policy.legacyGovernment)) return false;
  if (policy.darkAgeOnly && civ.age !== 'dark') return false;
  if (policy.minWorldEra && eraIndex(state.worldEra) < eraIndex(policy.minWorldEra)) return false;
  if (policy.maxWorldEra && eraIndex(state.worldEra) > eraIndex(policy.maxWorldEra)) return false;
  return true;
}

export function availableGovernments(state: GameState, civ: Civ): GovernmentDef[] {
  return GOVERNMENTS.filter((g) => rulesetIncludes(state, g.requiresRuleset) && hasCivic(civ, g.civic));
}

export function currentGovernment(civ: Civ): GovernmentDef | undefined {
  return civ.government ? GOVERNMENT_BY_ID[civ.government] : undefined;
}

export function bestGovernment(state: GameState, civ: Civ): GovernmentDef | undefined {
  const avail = availableGovernments(state, civ);
  if (avail.length === 0) return undefined;
  const eraOrder = ['ancient', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'atomic', 'information', 'future'];
  return avail.sort((a, b) => {
    const ea = eraOrder.indexOf(a.era);
    const eb = eraOrder.indexOf(b.era);
    if (ea !== eb) return eb - ea;
    return b.slots.length - a.slots.length;
  })[0];
}

export function policySlots(state: GameState, civ: Civ): PolicySlot[] {
  const gov = currentGovernment(civ);
  const slots: PolicySlot[] = gov ? [...gov.slots] : [];
  const mods = civMods(state, civ);
  for (let i = 0; i < (mods.extraMilitary ?? 0); i++) slots.push('military');
  for (let i = 0; i < (mods.extraEconomic ?? 0); i++) slots.push('economic');
  for (let i = 0; i < (mods.extraDiplomatic ?? 0); i++) slots.push('diplomatic');
  for (let i = 0; i < (mods.extraWildcard ?? 0); i++) slots.push('wildcard');
  // Founding Fathers changed with the expansions: Base Game doubles the rate
  // of Government Legacy accumulation; Rise & Fall adds Diplomatic-to-Wildcard
  // slot conversion (retained in Gathering Storm).
  if (civ.civ === 'america' && gameHasExpansion(state, 'riseAndFall')) {
    for (let i = slots.length - 1; i >= 0; i--) {
      if (slots[i] === 'diplomatic') slots[i] = 'wildcard';
    }
  }
  if (civ.civ === 'poland') {
    const militarySlot = slots.indexOf('military');
    if (militarySlot >= 0) slots[militarySlot] = 'wildcard';
  }
  return slots;
}

/** Civ VI requires every available government slot to hold a policy card. */
export function policySlotsBlocker(state: GameState, civ: Civ): string | null {
  if (!civ.government || ((civ.anarchyTurnsRemaining ?? 0) > 0 && civ.policyReconfigurationTurn !== state.turn)) return null;
  const assignments = assignedPolicySlots(state, civ);
  const filled = assignments.filter(({ policy }) => policy).length;
  if (filled === assignments.length) return null;
  return `Fill all ${assignments.length} Government policy slots before ending the turn (${filled}/${assignments.length} filled).`;
}

export function unlockedPolicies(state: GameState, civ: Civ, governmentId = civ.government): PolicyDef[] {
  return POLICIES.filter((policy) => policyIsAvailable(state, civ, policy, governmentId));
}

interface PolicyScoringContext {
  cities: ReturnType<typeof cityStats>[];
  cityCount: number;
  cityYields: ReturnType<typeof cityStats>['yields'];
  weights: { food: number; production: number; gold: number; science: number; culture: number; faith: number };
  army: number;
  needSettlers: boolean;
  needBuilders: boolean;
  atWar: boolean;
  amenityDeficits: number;
  housingDeficits: number;
  tradeRoutes: number;
  internationalTradeRoutes: number;
  suzerainedCityStates: number;
  specialtyDistricts: number;
  theaterBuildings: number;
  hasKnownBarbarianCamp: boolean;
  campusCount: number;
  holySiteCount: number;
  industrialZoneCount: number;
}

function policyScoringContext(state: GameState, civ: Civ): PolicyScoringContext {
  const cities = state.cities.filter((city) => city.owner === civ.id);
  const cityStatsForEmpire = cities.map((city) => cityStats(state, city));
  const cityYields = cityStatsForEmpire.reduce((sum, stats) => ({
    food: sum.food + stats.yields.food, production: sum.production + stats.yields.production,
    gold: sum.gold + stats.yields.gold, science: sum.science + stats.yields.science,
    culture: sum.culture + stats.yields.culture, faith: sum.faith + stats.yields.faith,
  }), { food: 0, production: 0, gold: 0, science: 0, culture: 0, faith: 0 });
  const districtsByType = new Map<string, Set<number>>();
  for (const tile of state.tiles) {
    if (tile.owner !== civ.id || !tile.cityId || !tile.district?.complete || tile.district.pillaged) continue;
    const type = DISTRICT_BY_ID[tile.district.type]?.replaces ?? tile.district.type;
    const citiesWithDistrict = districtsByType.get(type) ?? new Set<number>();
    citiesWithDistrict.add(tile.cityId);
    districtsByType.set(type, citiesWithDistrict);
  }
  const internationalTradeRoutes = civ.tradeRoutes.filter((route) =>
    state.cities.find((city) => city.id === route.toCity)?.owner !== civ.id).length;
  const suzerainedCityStates = state.civs.filter((other) => other.isCityState && getSuzerain(state, other.id) === civ.id).length;
  const army = state.units.filter((unit) => {
    if (unit.owner !== civ.id) return false;
    const cls = UNIT_BY_ID[unit.type]?.class;
    return !!cls && !['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'greatPerson', 'rockBand', 'spy'].includes(cls) && unit.type !== 'militaryEngineer';
  }).length;
  const settlerCommitments = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'settler').length +
    cities.reduce((count, city) => count + city.production.filter((item) => item.kind === 'unit' && item.id === 'settler').length, 0);
  const desiredCities = Math.min(10, 6 + Math.floor(eraIndex(civ.era) * 1.2));
  const needSettlers = cities.length + settlerCommitments < desiredCities;
  const builders = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'builder').length;
  const needBuilders = builders < Math.max(1, Math.ceil(cities.length * 0.6));
  const atWar = Object.values(civ.diplomacy).some((relation) => relation.war);
  const weights = { food: 1.1, production: 1.6, gold: 1.0, science: 1.5, culture: 1.6, faith: 0.8 };
  if (civ.aiVictoryGoal === 'science') weights.science += 0.8;
  if (civ.aiVictoryGoal === 'culture') weights.culture += 0.8;
  if (civ.aiVictoryGoal === 'religion') weights.faith += 0.8;
  return {
    cities: cityStatsForEmpire, cityCount: cities.length, cityYields, weights, army,
    needSettlers, needBuilders, atWar,
    amenityDeficits: cityStatsForEmpire.filter((stats) => stats.amenities < stats.amenitiesNeeded).length,
    housingDeficits: cityStatsForEmpire.filter((stats, index) => stats.housing <= cities[index].pop + 1).length,
    tradeRoutes: civ.tradeRoutes.length,
    internationalTradeRoutes, suzerainedCityStates,
    specialtyDistricts: cityStatsForEmpire.reduce((sum, stats) => sum + stats.specialtyDistricts, 0),
    theaterBuildings: cityStatsForEmpire.reduce((sum, stats) => sum + stats.buildings.filter((id) =>
      ['amphitheater', 'artMuseum', 'archaeologicalMuseum', 'broadcastCenter'].includes(id)).length, 0),
    hasKnownBarbarianCamp: state.tiles.some((tile) => tile.barbCamp && civ.explored[`${tile.q},${tile.r}`]),
    campusCount: districtsByType.get('campus')?.size ?? 0,
    holySiteCount: districtsByType.get('holySite')?.size ?? 0,
    industrialZoneCount: districtsByType.get('industrialZone')?.size ?? 0,
  };
}

function policyScore(civ: Civ, p: PolicyDef, context: PolicyScoringContext): number {
  const { cities, cityCount, cityYields, weights, army, needSettlers, needBuilders, atWar,
    amenityDeficits, housingDeficits, tradeRoutes, internationalTradeRoutes, suzerainedCityStates,
    specialtyDistricts, theaterBuildings, hasKnownBarbarianCamp, campusCount,
    holySiteCount, industrialZoneCount } = context;
  const perTurnValue = (key: keyof typeof weights) => cityYields[key] * weights[key];
  const mods = p.mods ?? {};
  let score = 0;
  score += (mods.cityFood ?? 0) * cityCount * weights.food;
  score += (mods.cityProduction ?? 0) * cityCount * weights.production;
  score += (mods.cityGold ?? 0) * cityCount * weights.gold;
  score += (mods.cityScience ?? 0) * cityCount * weights.science;
  score += (mods.cityCulture ?? 0) * cityCount * weights.culture;
  score += (mods.cityFaith ?? 0) * cityCount * weights.faith;
  score += (mods.foodPct ?? 0) * perTurnValue('food') / 100;
  score += (mods.productionPct ?? 0) * perTurnValue('production') / 100;
  score += (mods.goldPct ?? 0) * perTurnValue('gold') / 100;
  score += (mods.sciencePct ?? 0) * perTurnValue('science') / 100;
  score += (mods.culturePct ?? 0) * perTurnValue('culture') / 100;
  score += (mods.faithPct ?? 0) * perTurnValue('faith') / 100;
  score += (mods.empireGold ?? 0) * weights.gold;
  score += (mods.empireScience ?? 0) * weights.science;
  score += (mods.empireCulture ?? 0) * weights.culture;
  score += (mods.empireFaith ?? 0) * weights.faith;
  score += -(mods.maintenance ?? 0) * army * 1.2;
  score += (mods.amenities ?? 0) * (amenityDeficits ? amenityDeficits * 3 : cityCount * 0.25);
  score += (mods.housing ?? 0) * housingDeficits * 1.5;
  score += (mods.housingEmpireWide ?? 0) * cityCount * 0.5;
  score += (mods.populationAllCurrentCities ?? 0) * cityCount * 0.5;
  score += (mods.settlerProductionPct ?? 0) * (needSettlers ? 0.2 : -0.08);
  score += (mods.builderProductionPct ?? 0) * (needBuilders ? 0.12 : -0.05);
  score += (mods.militaryUnitProductionPct ?? 0) * (atWar || army < cities.length ? 0.12 : -0.04);
  score += (mods.unitProductionPct ?? 0) * (atWar || army < cities.length ? 0.1 : -0.03);
  score += (mods.combat ?? 0) * (atWar ? 1.5 : army < cities.length ? 0.5 : 0.08);
  score += (mods.vsBarbarians ?? 0) * (hasKnownBarbarianCamp ? 0.9 : 0.1);
  score += (mods.tradeGold ?? 0) * Math.max(1, tradeRoutes);
  score += (mods.tradeScience ?? 0) * tradeRoutes * weights.science;
  score += (mods.tradeCulture ?? 0) * tradeRoutes * weights.culture;
  score += (mods.tradeFaith ?? 0) * tradeRoutes * weights.faith;
  score += (mods.culturePerSpecialtyDistrict ?? 0) * cities.reduce((sum, stats) => sum + stats.specialtyDistricts, 0) * weights.culture;
  if (p.id === 'colonization' && needSettlers) score += 16;
  if (p.id === 'isolationism' && needSettlers) score -= 40;
  if (p.id === 'ilkum' && needBuilders) score += 8;
  if (p.id === 'agoge' && army < Math.max(2, cities.length)) score += 6;
  if (p.id === 'maneuver' && army < Math.max(2, cities.length) && !atWar) score += 3;
  if (p.id === 'naturalPhilosophy') score += campusCount * weights.science * 2;
  if (p.id === 'craftsmen') score += industrialZoneCount * weights.production * 2;
  if (p.id === 'scripture' && (civ.aiVictoryGoal === 'religion' || civ.religion)) score += holySiteCount * weights.faith * 2;
  if (p.id === 'meritocracy') score += specialtyDistricts * weights.culture;
  if (p.id === 'tradeConfederation') score += internationalTradeRoutes * (weights.culture + weights.science);
  if (p.id === 'marketEconomy') score += internationalTradeRoutes * (2 * weights.culture + 2 * weights.science + weights.gold);
  if (p.id === 'ecommerce') score += tradeRoutes * (2 * weights.production + 5 * weights.gold);
  if (p.id === 'collectiveActivism') score += suzerainedCityStates * cityYields.culture * 0.05;
  if (p.id === 'internationalSpaceAgency') score += suzerainedCityStates * cityYields.science * 0.05;
  if (p.id === 'grandOpera') score += theaterBuildings * weights.culture * 1.5;
  if (p.id === 'rationalism') score += campusCount * weights.science * 1.5;
  if (p.id === 'monasticism') score += (holySiteCount ? cityYields.science * 0.75 : 0) - cityYields.culture * 0.4;
  if (p.id === 'inquisition') score += civ.religion ? -cityYields.science * 0.35 : -20;
  if (p.id === 'godKing' && !civ.pantheon) score += 3;

  const eraOrder = ['ancient', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'atomic', 'information', 'future'];
  // Era is only a tie-breaker; current empire needs should drive card choices.
  score += eraOrder.indexOf(p.era) * 0.1;
  return score;
}

export function assignedPolicySlots(state: GameState, civ: Civ, policyIds = civ.policies): { slot: PolicySlot; policy?: PolicyDef }[] {
  const assignments = policySlots(state, civ).map((slot): { slot: PolicySlot; policy?: PolicyDef } => ({ slot }));
  const remaining = [...new Set(policyIds)].map((id) => POLICY_BY_ID[id])
    .filter((policy) => policy && policyIsAvailable(state, civ, policy));
  for (const assignment of assignments) {
    if (assignment.slot === 'wildcard') continue;
    const index = remaining.findIndex((policy) => policy.slot === assignment.slot);
    if (index >= 0) assignment.policy = remaining.splice(index, 1)[0];
  }
  for (const assignment of assignments) {
    if (assignment.slot === 'wildcard') assignment.policy = remaining.shift();
  }
  return assignments;
}

export function assignPolicies(state: GameState, civ: Civ, force = false): void {
  const slots = policySlots(state, civ);
  const available = unlockedPolicies(state, civ, civ.government);
  const optionsSignature = `${civ.government ?? ''}:${available.map((policy) => policy.id).sort().join(',')}`;
  const lastEvaluation = civ.aiPolicyEvaluationTurn;
  if (!force && civ.aiPolicyOptionsSignature === optionsSignature && lastEvaluation !== undefined &&
      state.turn - lastEvaluation < 5) return;
  const context = policyScoringContext(state, civ);
  const scored = available.map((policy) => ({
    policy, score: policyScore(civ, policy, context),
  }));
  scored.sort((a, b) => b.score - a.score || a.policy.id.localeCompare(b.policy.id));
  const avail = scored.map((entry) => entry.policy);
  const chosen: PolicyDef[] = [];
  for (const slot of slots.filter((slot) => slot !== 'wildcard')) {
    const index = avail.findIndex((policy) => policy.slot === slot);
    if (index >= 0) chosen.push(avail.splice(index, 1)[0]);
  }
  const wildcards = slots.filter((slot) => slot === 'wildcard').length;
  const policyIds = [...chosen, ...avail.slice(0, wildcards)].map((policy) => policy.id);
  const changed = policyIds.length !== civ.policies.length || policyIds.some((id, index) => id !== civ.policies[index]);
  if (changed && !unlockPolicyReconfiguration(state, civ).ok) return;
  civ.policies = policyIds;
  civ.aiPolicyEvaluationTurn = state.turn;
  civ.aiPolicyOptionsSignature = optionsSignature;
}


function governmentTier(governmentId: string | null): number {
  if (!governmentId) return 0;
  if (['chiefdom', 'autocracy', 'oligarchy', 'classicalRepublic'].includes(governmentId)) return 1;
  if (['merchantRepublic', 'monarchy', 'theocracy'].includes(governmentId)) return 2;
  if (['democracy', 'communism', 'fascism'].includes(governmentId)) return 3;
  if (['digitalDemocracy', 'corporateLibertarianism', 'syntheticTechnocracy'].includes(governmentId)) return 4;
  return 0;
}

export function adoptGovernment(state: GameState, civ: Civ, governmentId: string): { ok: boolean; reason?: string } {
  const gov = GOVERNMENT_BY_ID[governmentId];
  if (!gov) return { ok: false, reason: 'Unknown government.' };
  if (!rulesetIncludes(state, gov.requiresRuleset)) return { ok: false, reason: 'This government is unavailable in this ruleset.' };
  if (!hasCivic(civ, gov.civic)) return { ok: false, reason: `Requires the ${gov.civic} civic.` };
  if ((civ.anarchyTurnsRemaining ?? 0) > 0) return { ok: false, reason: 'Cannot change government during Anarchy.' };
  if (civ.government === governmentId) return { ok: false, reason: 'This government is already active.' };
  const adoptions = civ.governmentAdoptions ??= {};
  const previousAdoptions = adoptions[governmentId] ?? 0;
  // Returning to a government already adopted starts Anarchy, but opening its
  // configuration does not charge the policy-change fee.
  const reconfiguration = unlockPolicyReconfiguration(state, civ, previousAdoptions > 0);
  if (!reconfiguration.ok) return reconfiguration;
  if (previousAdoptions > 0) {
    // Returning to a previously adopted Government causes 3 Standard-speed
    // turns of Anarchy. Scale this approximate fixed duration with game speed.
    civ.anarchyTurnsRemaining = Math.max(1, Math.round(3 * gameSpeedDef(state.gameSpeed).costMultiplier));
  }
  adoptions[governmentId] = previousAdoptions + 1;
  civ.government = governmentId;
  civ.governmentTenureTurns ??= {};
  civ.governmentTenureTurns[governmentId] ??= 0;
  civ.governmentHistory ??= [];
  civ.governmentHistory.push(governmentId);
  const tier = governmentTier(gov.id);
  const personalMoment = `firstTier${tier}GovernmentMoment`;
  const worldMoment = `firstTier${tier}GovernmentWorldMoment`;
  if (tier > 0 && !civ.flags[personalMoment]) {
    const worldAlreadyClaimed = state.civs.some((other) => other.flags[worldMoment]);
    const existingGovernment = state.civs.some((other) => other.id !== civ.id && other.government &&
      governmentTier(other.government) === tier);
    civ.flags[personalMoment] = 1;
    if (!worldAlreadyClaimed && !existingGovernment) {
      civ.flags[worldMoment] = 1;
      addEraScore(state, civ, 3, `First Tier ${tier} Government in the world`);
    } else {
      addEraScore(state, civ, 2, `Adopted first Tier ${tier} Government`);
    }
  }
  // Human players choose the new government's cards in the policy panel.
  // The Civ VI AI may auto-fill because it has no interactive selection flow.
  if (civ.isHuman) civ.policies = [];
  else assignPolicies(state, civ, true);
  scanBoosts(state, civ.id);
  if (civ.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
      text: `Government adopted: ${gov.name}. ${governmentInherentText(state, gov)}`, type: 'culture',
    });
  }
  return { ok: true };
}

export function adoptBestGovernment(state: GameState, civ: Civ): boolean {
  const best = bestGovernment(state, civ);
  if (!best) return false;
  if (civ.government === best.id) {
    assignPolicies(state, civ);
    return false;
  }
  const current = currentGovernment(civ);
  const eraOrder = ['ancient', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'atomic', 'information', 'future'];
  if (current && eraOrder.indexOf(current.era) >= eraOrder.indexOf(best.era) && current.slots.length >= best.slots.length) {
    assignPolicies(state, civ);
    return false;
  }
  const result = adoptGovernment(state, civ, best.id);
  return result.ok;
}

export function setPolicies(state: GameState, civ: Civ, policyIds: string[]): { ok: boolean; reason?: string } {
  if ((civ.anarchyTurnsRemaining ?? 0) > 0 && civ.policyReconfigurationTurn !== state.turn) {
    return { ok: false, reason: 'Cannot change policies during Anarchy.' };
  }
  const slots = policySlots(state, civ);
  if (policyIds.length > slots.length) return { ok: false, reason: 'Too many policies for your government slots.' };
  const seen = new Set<string>();
  for (const id of policyIds) {
    if (seen.has(id)) return { ok: false, reason: 'Duplicate policy.' };
    seen.add(id);
    const p = POLICY_BY_ID[id];
    if (!p) return { ok: false, reason: 'Unknown policy.' };
    if (!policyIsAvailable(state, civ, p)) return { ok: false, reason: `${p.name} is not currently available.` };
  }
  const assignedIds = new Set(assignedPolicySlots(state, civ, policyIds).map(({ policy }) => policy?.id));
  const unassigned = policyIds.find((id) => !assignedIds.has(id));
  if (unassigned) {
    const policy = POLICY_BY_ID[unassigned];
    return { ok: false, reason: `No compatible slot available for ${policy.name}.` };
  }
  const changed = policyIds.length !== civ.policies.length || policyIds.some((id, index) => id !== civ.policies[index]);
  if (changed) {
    const reconfiguration = unlockPolicyReconfiguration(state, civ);
    if (!reconfiguration.ok) return reconfiguration;
  }
  civ.policies = [...policyIds];
  return { ok: true };
}

export function togglePolicy(state: GameState, civ: Civ, policyId: string): { ok: boolean; reason?: string } {
  if (civ.policies.includes(policyId)) {
    return setPolicies(state, civ, civ.policies.filter((p) => p !== policyId));
  }
  return setPolicies(state, civ, [...civ.policies, policyId]);
}

export function governmentSummary(state: GameState, civ: Civ): string {
  const gov = currentGovernment(civ);
  if (!gov) return 'No government (research Political Philosophy)';
  return `${gov.name} — ${policySlots(state, civ).length} policy slots`;
}

export { GOVERNMENTS, GOVERNMENT_BY_ID, POLICIES, POLICY_BY_ID };
