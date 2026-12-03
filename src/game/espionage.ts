import type { Civ, GameState, Spy } from './types';
import { eraIndex, tileKey } from './types';
import { gameSpeedCostMultiplier } from './speed';
import { gameHasExpansion, rulesetIncludes } from './ruleset';
import { RNG } from './rng';
import { SPY_PROMOTIONS, SPY_PROMOTION_BY_ID } from './data/spyPromotions';
import { DISTRICT_BY_ID } from './data/districts';
import { cityDistricts, cityStats } from './yields';
import { addEraScore } from './moments';
import { goldenAgeDedicationApplies, normalAgeDedicationApplies } from './dedications';
import { TECHS, TECH_BY_ID } from './data/techs';
import { grantTechBoost } from './boosts';
import { stealableGreatWorks, stealGreatWork } from './greatWorks';
import { damRiverId, getTile, hasCivic, hasTech, isImpassable, isWater } from './map';
import { hexDistance } from './hex';
import { spawnUnit } from './spawn';
import { UNITS } from './data/units';
import { governorForCity, hasEstablishedGovernor } from './governors';
import { getSuzerain } from './mods';
import { syncSuzerainWars } from './diplomacy';
import { triggerDamBreachFlood } from './disasters';

export type SpyMissionId = 'gainSources' | 'listeningPost' | 'siphonFunds' | 'stealTechBoost' | 'greatWorkHeist' | 'sabotageProduction' | 'counterspy' | 'recruitPartisans' | 'disruptRocketry' | 'fomentUnrest' | 'neutralizeGovernor' | 'fabricateScandal' | 'breachDam';

const missionName = (mission: SpyMissionId | string | undefined): string => ({
  gainSources: 'Gain Sources', listeningPost: 'Listening Post', siphonFunds: 'Siphon Funds', stealTechBoost: 'Steal Tech Boost', greatWorkHeist: 'Great Work Heist', sabotageProduction: 'Sabotage Production', counterspy: 'Counterspy', recruitPartisans: 'Recruit Partisans', disruptRocketry: 'Disrupt Rocketry', fomentUnrest: 'Foment Unrest', neutralizeGovernor: 'Neutralize Governor', fabricateScandal: 'Fabricate Scandal', breachDam: 'Breach Dam',
})[mission as SpyMissionId] ?? 'Spy Operation';

function neighborhoodDistricts(state: GameState, cityId: number) {
  const city = state.cities.find((entry) => entry.id === cityId);
  return city ? cityDistricts(state, city).filter(({ type }) =>
    type === 'neighborhood' || DISTRICT_BY_ID[type]?.replaces === 'neighborhood') : [];
}

function spaceportTarget(state: GameState, cityId: number) {
  const city = state.cities.find((entry) => entry.id === cityId);
  return city && cityDistricts(state, city).find(({ type, tile }) =>
    (type === 'spaceport' || DISTRICT_BY_ID[type]?.replaces === 'spaceport') && !tile.district?.pillaged);
}

function partisanUnitTypes(state: GameState): string[] {
  const unlockedAntiCavalry = UNITS.filter((unit) => !unit.uniqueTo && !unit.faithCost && unit.domain === 'land' &&
    unit.class === 'antiCavalry' && (!unit.requiresRuleset || rulesetIncludes(state, unit.requiresRuleset)) &&
    state.civs.some((civ) => civ.alive && !civ.isCityState &&
      (!unit.tech || hasTech(civ, unit.tech)) && (!unit.civic || hasCivic(civ, unit.civic))));
  const latestEra = unlockedAntiCavalry.reduce((highest, unit) => Math.max(highest, eraIndex(unit.era)), -1);
  return unlockedAntiCavalry.filter((unit) => eraIndex(unit.era) === latestEra).map((unit) => unit.id);
}

function spawnPartisans(state: GameState, targetCityId: number, q: number, r: number): number {
  const districtTile = getTile(state, q, r);
  const city = state.cities.find((entry) => entry.id === targetCityId);
  const types = partisanUnitTypes(state);
  if (!districtTile?.district || districtTile.cityId !== targetCityId || districtTile.district.pillaged || !city || !types.length) return 0;
  const rng = new RNG(state.rngState);
  const count = rng.int(2, 4);
  const unitType = rng.pick(types);
  const spawned: Set<string> = new Set();
  for (const radius of [1, 2]) {
    const candidates = rng.shuffle(state.tiles.filter((tile) => hexDistance(tile.q, tile.r, q, r) === radius &&
      !isWater(tile) && !isImpassable(tile) &&
      !state.cities.some((candidate) => candidate.q === tile.q && candidate.r === tile.r) &&
      !(tile.district?.complete && !tile.district.pillaged &&
        (tile.district.type === 'encampment' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'encampment')) &&
      !state.units.some((unit) => unit.q === tile.q && unit.r === tile.r) &&
      !spawned.has(tileKey(tile.q, tile.r))));
    for (const tile of candidates) {
      if (spawned.size >= count) break;
      const unit = spawnUnit(state, -1, unitType, tile.q, tile.r, { fullMoves: false });
      if (!unit || unit.q !== tile.q || unit.r !== tile.r) continue;
      unit.barbarianRebel = true;
      spawned.add(tileKey(tile.q, tile.r));
    }
    if (spawned.size >= count) break;
  }
  state.rngState = rng.state;
  // The district is pillaged even if an unusually crowded area leaves fewer
  // than the normal 2–4 legal unit spawn tiles.
  districtTile.district.pillaged = true;
  return spawned.size;
}

function targetDistrictForMission(state: GameState, cityId: number, mission: SpyMissionId) {
  if (mission === 'fomentUnrest' || mission === 'neutralizeGovernor') {
    const city = state.cities.find((entry) => entry.id === cityId);
    const tile = city && getTile(state, city.q, city.r);
    return city && tile ? { type: 'cityCenter' as const, tile } : undefined;
  }
  if (mission === 'breachDam') {
    const city = state.cities.find((entry) => entry.id === cityId);
    return city && cityDistricts(state, city).find(({ type, tile }) => type === 'dam' && !tile.district?.pillaged);
  }
  if (mission === 'siphonFunds') return cityDistricts(state, state.cities.find((city) => city.id === cityId)!)
    .find(({ type, tile }) => (type === 'commercialHub' || DISTRICT_BY_ID[type]?.replaces === 'commercialHub') && !tile.district?.pillaged);
  if (mission === 'stealTechBoost') return campusTarget(state, cityId);
  if (mission === 'greatWorkHeist') {
    const city = state.cities.find((entry) => entry.id === cityId);
    return city && cityDistricts(state, city).find(({ type }) => type === 'theaterSquare' || DISTRICT_BY_ID[type]?.replaces === 'theaterSquare');
  }
  if (mission === 'sabotageProduction') return industrialZoneTarget(state, cityId);
  if (mission === 'recruitPartisans') return neighborhoodDistricts(state, cityId)
    .find(({ tile }) => !tile.district?.pillaged);
  if (mission === 'disruptRocketry') return spaceportTarget(state, cityId);
  return undefined;
}

function counterspyCoversTarget(state: GameState, defendingCiv: Civ, cityId: number, q: number, r: number): Spy[] {
  return (defendingCiv.spies ?? []).filter((spy) => {
    if (spy.status !== 'counterspy' || spy.mission !== 'counterspy' || spy.targetCityId === undefined ||
        spy.missionTargetTileQ === undefined || spy.missionTargetTileR === undefined) return false;
    // A Counterspy protects its assigned District and adjacent Districts.
    // The selected district can cover a neighboring city district as well.
    const protectedTile = getTile(state, spy.missionTargetTileQ, spy.missionTargetTileR);
    const targetTile = getTile(state, q, r);
    const targetCity = state.cities.find((city) => city.id === cityId);
    return !!protectedTile && !!targetTile && !!targetCity && targetCity.owner === defendingCiv.id &&
      hexDistance(protectedTile.q, protectedTile.r, targetTile.q, targetTile.r) <= 1;
  });
}

function resolveCounterspyInterception(state: GameState, attacker: Civ, spy: Spy, city: GameState['cities'][number]): boolean {
  if (!['siphonFunds', 'stealTechBoost', 'greatWorkHeist', 'sabotageProduction', 'recruitPartisans', 'disruptRocketry', 'fomentUnrest', 'neutralizeGovernor', 'breachDam'].includes(spy.mission ?? '') ||
      spy.missionTargetTileQ === undefined || spy.missionTargetTileR === undefined) return false;
  const defendingCiv = state.civs.find((entry) => entry.id === city.owner);
  if (!defendingCiv) return false;
  const defenders = counterspyCoversTarget(state, defendingCiv, city.id, spy.missionTargetTileQ, spy.missionTargetTileR);
  for (const defender of defenders) {
    // No Counterspy interception probability is listed in its operation
    // briefing. This uses a provisional 20% placeholder; relative Spy ranks
    // and Seduction modify the first-pass capture roll. Native
    // executable odds and capture/recovery outcomes remain an audit item.
    const defenseLevel = spyOperationalLevel(defendingCiv, defender) + Number(defender.promotions.includes('seduction')) * 2;
    const attackLevel = spyOperationalLevel(attacker, spy);
    const captureChance = Math.max(5, Math.min(80, 20 + (defenseLevel - attackLevel) * 10));
    const rng = new RNG(state.rngState);
    const caught = rng.int(0, 99) < captureChance;
    state.rngState = rng.state;
    if (!caught) continue;
    attacker.spies = (attacker.spies ?? []).filter((entry) => entry.id !== spy.id);
    if (defender.level < 4) {
      defender.level += 1;
      if (defender.promotionChoices?.length) defender.pendingPromotionCount = (defender.pendingPromotionCount ?? 0) + 1;
      else giveFreePromotionChoice(state, defender);
    }
    if (attacker.isHuman) state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: attacker.id,
      text: `Spy ${spy.id} was caught by a Counterspy in ${city.name}; the operation failed.`,
      type: 'bad', q: city.q, r: city.r,
    });
    if (defendingCiv.isHuman) state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: defendingCiv.id,
      text: `A Counterspy caught an enemy Spy attempting an operation in ${city.name}.`,
      type: 'good', q: city.q, r: city.r,
    });
    return true;
  }
  return false;
}

function rollOffensiveMissionOutcome(state: GameState, civ: Civ, spy: Spy, mission: SpyMissionId): 'success' | 'failure' | 'captured' {
  const baseProbability: Partial<Record<SpyMissionId, number>> = {
    greatWorkHeist: 20, recruitPartisans: 10, disruptRocketry: 20,
    sabotageProduction: 35, siphonFunds: 56, stealTechBoost: 35, fomentUnrest: 56, neutralizeGovernor: 35, fabricateScandal: 56, breachDam: 20,
  };
  const levelPromotion: Partial<Record<SpyMissionId, string>> = {
    greatWorkHeist: 'catBurglar', recruitPartisans: 'guerrillaLeader', disruptRocketry: 'rocketScientist',
    sabotageProduction: 'demolitions', siphonFunds: 'conArtist', stealTechBoost: 'technologist', neutralizeGovernor: 'licenseToKill', fabricateScandal: 'smearCampaign',
    fomentUnrest: 'covertAction', breachDam: 'satchelCharges',
  };
  const rankBonus = Math.max(0, spyOperationalLevel(civ, spy) - 1);
  const missionPromotion = levelPromotion[mission];
  const promotionBonus = missionPromotion && spy.promotions.includes(missionPromotion) ? 2 : 0;
  // Civilopedia Base Probability values are used directly. Extracted operation
  // data gives +1 point per level; promotion bonuses are expressed as levels.
  // Counterspy security, visibility and exact discovery/capture formulas are
  // still incomplete, so the remaining outcome split is explicitly provisional.
  const successChance = Math.min(90, (baseProbability[mission] ?? 20) + rankBonus + promotionBonus);
  const captureChance = Math.max(4, 16 - rankBonus * 4);
  const rng = new RNG(state.rngState);
  const roll = rng.int(0, 99);
  state.rngState = rng.state;
  if (roll < successChance) return 'success';
  if (roll >= 100 - captureChance) return 'captured';
  return 'failure';
}

function hasCommercialHub(state: GameState, cityId: number): boolean {
  const city = state.cities.find((entry) => entry.id === cityId);
  return !!city && cityDistricts(state, city)
    .some(({ type, tile }) => (type === 'commercialHub' || DISTRICT_BY_ID[type]?.replaces === 'commercialHub') && !tile.district?.pillaged);
}

function industrialZoneTarget(state: GameState, cityId: number) {
  const city = state.cities.find((entry) => entry.id === cityId);
  return city && cityDistricts(state, city).find(({ type, tile }) =>
    (type === 'industrialZone' || DISTRICT_BY_ID[type]?.replaces === 'industrialZone') &&
    !tile.district?.pillaged && !!tile.district?.buildings.some((id) => !tile.district?.pillagedBuildings?.includes(id)));
}

function campusTarget(state: GameState, cityId: number) {
  const city = state.cities.find((entry) => entry.id === cityId);
  return city && cityDistricts(state, city).find(({ type, tile }) =>
    (type === 'campus' || DISTRICT_BY_ID[type]?.replaces === 'campus') && !tile.district?.pillaged);
}

function stealableTechs(state: GameState, civ: Civ, target: Civ): string[] {
  return TECHS.filter((tech) => rulesetIncludes(state, tech.requiresRuleset) && tech.boost &&
    target.techs.includes(tech.id) && !civ.techs.includes(tech.id) && !civ.boosts[tech.id]).map((tech) => tech.id);
}

const isBlackQueen = (civ: Civ): boolean => civ.civ === 'france' && civ.leader === 'Catherine de Medici' &&
  civ.leaderVariantId !== 'catherineMagnificence';

function giveFreePromotionChoice(state: GameState, spy: Spy): void {
  const available = SPY_PROMOTIONS.map((promotion) => promotion.id)
    .filter((promotionId) => !spy.promotions.includes(promotionId) &&
      rulesetIncludes(state, SPY_PROMOTIONS.find((promotion) => promotion.id === promotionId)?.requiresRuleset));
  const rng = new RNG(state.rngState);
  spy.promotionChoices = rng.shuffle(available).slice(0, 3);
  state.rngState = rng.state;
}

export function createSpy(state: GameState, civ: Civ, id: number, cityId: number | null): Spy {
  const spy: Spy = {
    id,
    cityId,
    level: isBlackQueen(civ) ? 2 : 1,
    promotions: [],
    status: 'idle',
  };
  if (isBlackQueen(civ)) giveFreePromotionChoice(state, spy);
  return spy;
}

export function migrateBlackQueenSpyPromotions(state: GameState, civ: Civ): void {
  if (!isBlackQueen(civ)) return;
  for (const spy of civ.spies ?? []) {
    spy.level = Math.max(2, spy.level);
    if (!spy.promotions.length && !spy.promotionChoices?.length) giveFreePromotionChoice(state, spy);
  }
}

export function selectSpyPromotion(state: GameState, civ: Civ, spyId: number, promotionId: string): boolean {
  const spy = civ.spies?.find((entry) => entry.id === spyId);
  const promotion = SPY_PROMOTION_BY_ID[promotionId];
  if (!spy || !promotion || !rulesetIncludes(state, promotion.requiresRuleset) || !spy.promotionChoices?.includes(promotionId)) return false;
  spy.promotions.push(promotionId);
  spy.promotionChoices = undefined;
  if ((spy.pendingPromotionCount ?? 0) > 0) {
    spy.pendingPromotionCount!--;
    giveFreePromotionChoice(state, spy);
  }
  return true;
}

export function spyRankName(level: number): string {
  return ['Recruit', 'Agent', 'Secret Agent', 'Master Spy'][Math.max(1, Math.min(4, Math.floor(level))) - 1] ?? 'Recruit';
}

export function spyOperationalLevel(civ: Civ, spy: Spy): number {
  return spy.level + Number(civ.civ === 'china' && civ.leaderVariantId === 'wuZetian');
}

export function spyMissionDuration(state: GameState, spy: Spy, offensive = false, mission?: SpyMissionId): number {
  const owner = state.civs.find((civ) => civ.spies?.includes(spy));
  const baseTurns = mission === 'counterspy' || mission === 'fabricateScandal' ? 16 : 8;
  const linguistTurns = spy.promotions.includes('linguist') ? Math.round(baseTurns * 0.75) : baseTurns;
  const standardTurns = offensive && owner && goldenAgeDedicationApplies(owner, 'bodyguardLies')
    ? Math.round(linguistTurns * 0.75) : linguistTurns;
  return scaledTurns(standardTurns, state);
}

/** Base Game Spy capacity from Diplomatic Service, Nationalism, Ideology, Cold War and Computers. */
export function spyCapacity(civ: Civ): number {
  const baseCapacity = Number(civ.civics.includes('diplomaticService')) +
    Number(civ.civics.includes('nationalism')) +
    Number(civ.civics.includes('ideology')) +
    Number(civ.civics.includes('coldWar')) +
    Number(civ.techs.includes('computers'));
  const catherineCapacity = civ.civ === 'france' && civ.leader === 'Catherine de Medici' &&
    civ.leaderVariantId !== 'catherineMagnificence' && civ.techs.includes('castles') ? 1 : 0;
  const wuCapacity = civ.civ === 'china' && civ.leaderVariantId === 'wuZetian' && civ.civics.includes('defensiveTactics') ? 1 : 0;
  return baseCapacity + catherineCapacity + wuCapacity;
}

/** Wu Zetian gains a free Spy and one additional slot at Defensive Tactics. */
export function grantWuDefensiveTacticsSpy(state: GameState, civ: Civ): boolean {
  if (civ.civ !== 'china' || civ.leaderVariantId !== 'wuZetian' ||
      !civ.civics.includes('defensiveTactics') || civ.flags.wuDefensiveTacticsSpyGranted) return false;
  civ.spies ??= [];
  civ.spies.push(createSpy(state, civ, civ.spies.reduce((max, spy) => Math.max(max, spy.id), 0) + 1, null));
  civ.flags.wuDefensiveTacticsSpyGranted = 1;
  if (civ.isHuman) state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
    text: 'Wu Zetian’s Manual of Entrapment grants a free Spy and +1 Spy capacity.', type: 'diplo',
  });
  return true;
}

/** Catherine's Black Queen receives one free Spy and one capacity at Castles. */
export function grantCatherineCastleSpy(state: GameState, civ: Civ): boolean {
  if (civ.civ !== 'france' || civ.leader !== 'Catherine de Medici' || civ.leaderVariantId === 'catherineMagnificence' || !civ.techs.includes('castles') ||
      civ.flags.catherineCastleSpyGranted) return false;
  civ.spies ??= [];
  civ.spies.push(createSpy(state, civ, civ.spies.reduce((max, spy) => Math.max(max, spy.id), 0) + 1, null));
  civ.flags.catherineCastleSpyGranted = 1;
  if (civ.isHuman) state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
    text: 'Catherine’s Black Queen ability grants a free Spy at Castles.', type: 'diplo',
  });
  return true;
}

export function spyMissionBlocker(state: GameState, civId: number, spyId: number, targetCityId: number, mission: SpyMissionId): string | null {
  if (mission === 'fabricateScandal') {
    if (!gameHasExpansion(state, 'riseAndFall')) return 'Fabricate Scandal requires Rise and Fall rules.';
    const civ = state.civs.find((entry) => entry.id === civId);
    const city = state.cities.find((entry) => entry.id === targetCityId);
    const target = city && state.civs.find((entry) => entry.id === city.owner);
    if (!civ || !city || !target?.alive || !target.isCityState) return 'Fabricate Scandal requires a living City-State.';
    if (!civ.diplomacy[target.id]?.met) return 'You must meet this City-State first.';
    if (getSuzerain(state, target.id) === civ.id) return 'You cannot Fabricate Scandal in a City-State where you are Suzerain.';
  }
  if (mission === 'breachDam') {
    if (!gameHasExpansion(state, 'gatheringStorm')) return 'Breach Dam requires Gathering Storm rules.';
    if (!targetDistrictForMission(state, targetCityId, mission)) return 'Breach Dam requires a completed, unpillaged Dam.';
  }
  if (mission === 'fomentUnrest') {
    if (!gameHasExpansion(state, 'riseAndFall')) return 'Foment Unrest requires Rise and Fall rules.';
    const civ = state.civs.find((entry) => entry.id === civId);
    const city = state.cities.find((entry) => entry.id === targetCityId);
    const target = city && state.civs.find((entry) => entry.id === city.owner);
    const relation = target && civ?.diplomacy[target.id];
    if (!civ || !city || !target?.alive || target.isCityState) return 'Foment Unrest requires a living major-civilization city.';
    if (relation?.friendship || Object.values(relation?.alliances ?? {}).some((alliance) => alliance.turns > 0) ||
        (relation?.allianceTurns ?? 0) > 0) return 'Foment Unrest cannot target a friend or ally.';
  }
  if (mission === 'neutralizeGovernor') {
    if (!gameHasExpansion(state, 'riseAndFall')) return 'Neutralize Governor requires Rise and Fall rules.';
    const city = state.cities.find((entry) => entry.id === targetCityId);
    const assignment = city && governorForCity(state, city.id);
    if (!city || !assignment || assignment.civ.id !== city.owner || !hasEstablishedGovernor(state, city.id)) {
      return 'Neutralize Governor requires an established Governor in the target city.';
    }
  }
  if (mission === 'fabricateScandal') {
    const city = state.cities.find((entry) => entry.id === targetCityId);
    const cityState = city && state.civs.find((entry) => entry.id === city.owner);
    if (!cityState || getSuzerain(state, cityState.id) === civId) return 'Fabricate Scandal requires a City-State where you are not Suzerain.';
  }
  if (mission === 'siphonFunds' && !hasCommercialHub(state, targetCityId)) {
    return 'Siphon Funds requires a completed, unpillaged Commercial Hub.';
  }
  if (mission === 'stealTechBoost' && !campusTarget(state, targetCityId)) return 'Steal Tech Boost requires a completed, unpillaged Campus.';
  if (mission === 'stealTechBoost') {
    const civ = state.civs.find((entry) => entry.id === civId);
    const city = state.cities.find((entry) => entry.id === targetCityId);
    const target = city && state.civs.find((entry) => entry.id === city.owner);
    if (!civ || !target || !stealableTechs(state, civ, target).length) return 'This civilization has no available Eureka to steal.';
  }
  if (mission === 'greatWorkHeist' && !stealableGreatWorks(state, targetCityId, civId).length) {
    return 'Great Work Heist requires an active Theater Square holding a work and an empty compatible slot in your empire.';
  }
  if (mission === 'sabotageProduction' && !industrialZoneTarget(state, targetCityId)) {
    return 'Sabotage Production requires an active Industrial Zone with at least one unpillaged building.';
  }
  if (mission === 'recruitPartisans') {
    const neighborhoods = neighborhoodDistricts(state, targetCityId);
    if (!neighborhoods.length) return 'Recruit Partisans requires a completed Neighborhood or Mbanza.';
    if (neighborhoods.some(({ tile }) => tile.district?.pillaged)) {
      return 'Recruit Partisans is unavailable while any Neighborhood in this city is pillaged.';
    }
    if (!partisanUnitTypes(state).length) return 'No civilization has unlocked a standard anti-cavalry unit for the partisans to use.';
  }
  if (mission === 'disruptRocketry' && !spaceportTarget(state, targetCityId)) {
    return 'Disrupt Rocketry requires a completed, unpillaged Spaceport.';
  }
  const alreadyAssigned = state.civs.some((owner) => owner.spies?.some((other) =>
    (owner.id !== civId || other.id !== spyId) && other.status === 'operating' &&
      other.targetCityId === targetCityId && other.mission === mission,
  ));
  return alreadyAssigned ? `A Spy is already performing ${missionName(mission)} in this city.` : null;
}

const scaledTurns = (standardTurns: number, state: GameState): number =>
  Math.max(1, Math.round(standardTurns * gameSpeedCostMultiplier(state.gameSpeed)));

/**
 * Sends an agent to a revealed city. Civ VI uses air/sea/road/foot travel
 * methods with different durations. Until those route methods are modeled,
 * this uses the game's SPY_TRAVEL_NEW_CITY base of 3 Standard turns.
 */
export function sendSpyToCity(state: GameState, civId: number, spyId: number, targetCityId: number): { ok: boolean; reason?: string } {
  const civ = state.civs.find((entry) => entry.id === civId);
  const spy = civ?.spies?.find((entry) => entry.id === spyId);
  const target = state.cities.find((entry) => entry.id === targetCityId);
  if (!civ || !spy || !target) return { ok: false, reason: 'Spy or destination city no longer exists.' };
  if (spy.status !== 'idle' && spy.status !== 'counterspy') return { ok: false, reason: 'This Spy is already traveling or on an operation.' };
  if (spy.cityId === target.id) return { ok: false, reason: 'This Spy is already established in that city.' };
  if (!civ.explored[tileKey(target.q, target.r)]) return { ok: false, reason: 'The destination city must be revealed first.' };
  if (target.owner !== civ.id) {
    const relation = civ.diplomacy[target.owner];
    if (!relation?.met) return { ok: false, reason: 'You must meet this civilization first.' };
    if (Object.values(relation.alliances ?? {}).some((alliance) => alliance.turns > 0) || (relation.allianceTurns ?? 0) > 0) {
      return { ok: false, reason: 'Spies cannot be sent to an ally’s city.' };
    }
    const owner = state.civs.find((entry) => entry.id === target.owner);
    if (owner?.isCityState && !gameHasExpansion(state, 'riseAndFall')) {
      return { ok: false, reason: 'Espionage against City-States is not available in the Base Game.' };
    }
  }
  spy.cityId = null;
  spy.targetCityId = target.id;
  spy.status = 'traveling';
  spy.turnsRemaining = scaledTurns(3, state);
  spy.mission = undefined;
  spy.missionTargetOwner = undefined;
  spy.targetDistrict = undefined;
  spy.missionTechId = undefined;
  spy.missionGreatWorkId = undefined;
  spy.missionTargetTileQ = undefined;
  spy.missionTargetTileR = undefined;
  spy.targetDistrict = undefined;
  return { ok: true };
}

/** Assigns a home-city Spy to defend its selected District and adjacent Districts for 16 Standard turns. */
export function startCounterspy(state: GameState, civId: number, spyId: number, q: number, r: number): { ok: boolean; reason?: string } {
  const civ = state.civs.find((entry) => entry.id === civId);
  const spy = civ?.spies?.find((entry) => entry.id === spyId);
  const city = spy?.cityId == null ? undefined : state.cities.find((entry) => entry.id === spy.cityId);
  const tile = getTile(state, q, r);
  if (!civ || !spy || !city || city.owner !== civ.id) return { ok: false, reason: 'Counterspy requires an established Spy in one of your cities.' };
  if (spy.status !== 'idle' && spy.status !== 'counterspy') return { ok: false, reason: 'This Spy is already traveling or on an operation.' };
  if (!tile || (tile.q !== city.q || tile.r !== city.r) && (tile.cityId !== city.id || !tile.district?.complete)) {
    return { ok: false, reason: 'Choose this city center or one of its completed Districts.' };
  }
  spy.status = 'counterspy';
  spy.mission = 'counterspy';
  spy.targetCityId = city.id;
  spy.targetDistrict = tile.district?.type ?? 'cityCenter';
  spy.missionTargetOwner = civ.id;
  spy.missionTargetTileQ = q;
  spy.missionTargetTileR = r;
  spy.turnsRemaining = spyMissionDuration(state, spy, false, 'counterspy');
  return { ok: true };
}

export function startSpyMission(state: GameState, civId: number, spyId: number, mission: SpyMissionId): { ok: boolean; reason?: string } {
  const civ = state.civs.find((entry) => entry.id === civId);
  const spy = civ?.spies?.find((entry) => entry.id === spyId);
  const city = spy?.cityId == null ? undefined : state.cities.find((entry) => entry.id === spy.cityId);
  if (!civ || !spy || !city) return { ok: false, reason: 'This Spy is not established in a city.' };
  if (spy.status !== 'idle') return { ok: false, reason: 'This Spy is already assigned.' };
  if (city.owner === civ.id) return { ok: false, reason: 'Choose a foreign city for this operation.' };
  const target = state.civs.find((entry) => entry.id === city.owner);
  if (!target?.alive || !civ.diplomacy[target.id]?.met || target.isCityState && mission !== 'fabricateScandal' || !target.isCityState && mission === 'fabricateScandal') {
    return { ok: false, reason: mission === 'fabricateScandal' ? 'Fabricate Scandal requires a met, living City-State.' : 'This operation requires a met, living major civilization.' };
  }
  const relation = civ.diplomacy[target.id];
  if (Object.values(relation?.alliances ?? {}).some((alliance) => alliance.turns > 0) || (relation?.allianceTurns ?? 0) > 0) {
    return { ok: false, reason: 'Spies cannot operate in an ally’s city.' };
  }
  if (!['gainSources', 'listeningPost', 'siphonFunds', 'stealTechBoost', 'greatWorkHeist', 'sabotageProduction', 'recruitPartisans', 'disruptRocketry', 'fomentUnrest', 'neutralizeGovernor', 'fabricateScandal', 'breachDam'].includes(mission)) return { ok: false, reason: 'Unknown Spy operation.' };
  const blocker = spyMissionBlocker(state, civ.id, spy.id, city.id, mission);
  if (blocker) return { ok: false, reason: blocker };
  spy.status = 'operating';
  spy.mission = mission;
  spy.targetCityId = city.id;
  spy.missionTargetOwner = city.owner;
  spy.turnsRemaining = spyMissionDuration(state, spy, mission === 'siphonFunds' || mission === 'stealTechBoost' || mission === 'greatWorkHeist' || mission === 'sabotageProduction' || mission === 'recruitPartisans' || mission === 'disruptRocketry' || mission === 'fomentUnrest' || mission === 'neutralizeGovernor' || mission === 'fabricateScandal' || mission === 'breachDam', mission);
  if (mission === 'siphonFunds') spy.missionGoldAccumulated = 0;
  const districtTarget = targetDistrictForMission(state, city.id, mission);
  if (districtTarget) {
    spy.targetDistrict = districtTarget.type;
    spy.missionTargetTileQ = districtTarget.tile.q;
    spy.missionTargetTileR = districtTarget.tile.r;
  }
  if (mission === 'stealTechBoost') {
    const targetCiv = state.civs.find((entry) => entry.id === city.owner)!;
    const rng = new RNG(state.rngState);
    spy.missionTechId = rng.pick(stealableTechs(state, civ, targetCiv));
    state.rngState = rng.state;
    spy.targetDistrict = campusTarget(state, city.id)?.type;
  }
  if (mission === 'greatWorkHeist') {
    const works = stealableGreatWorks(state, city.id, civ.id);
    const rng = new RNG(state.rngState);
    spy.missionGreatWorkId = rng.pick(works).id;
    state.rngState = rng.state;
    spy.targetDistrict = 'theaterSquare';
  }
  if (mission === 'sabotageProduction') {
    const targetDistrict = industrialZoneTarget(state, city.id)!;
    spy.targetDistrict = targetDistrict.type;
    spy.missionTargetTileQ = targetDistrict.tile.q;
    spy.missionTargetTileR = targetDistrict.tile.r;
  }
  if (mission === 'recruitPartisans') {
    const targetDistrict = targetDistrictForMission(state, city.id, mission)!;
    spy.targetDistrict = targetDistrict.type;
    spy.missionTargetTileQ = targetDistrict.tile.q;
    spy.missionTargetTileR = targetDistrict.tile.r;
  }
  if (mission === 'disruptRocketry') {
    const targetDistrict = spaceportTarget(state, city.id)!;
    spy.targetDistrict = targetDistrict.type;
    spy.missionTargetTileQ = targetDistrict.tile.q;
    spy.missionTargetTileR = targetDistrict.tile.r;
  }
  if (mission === 'fomentUnrest' || mission === 'neutralizeGovernor') {
    const center = getTile(state, city.q, city.r)!;
    spy.targetDistrict = 'cityCenter';
    spy.missionTargetTileQ = center.q;
    spy.missionTargetTileR = center.r;
  }
  return { ok: true };
}

function awardWuOffensiveMissionYields(state: GameState, civ: Civ, city: GameState['cities'][number]): void {
  if (civ.civ !== 'china' || civ.leaderVariantId !== 'wuZetian') return;
  const yields = cityStats(state, city).yields;
  civ.scienceOverflow += yields.science;
  civ.cultureOverflow += yields.culture;
  civ.faith += yields.faith;
}

function finishMission(state: GameState, civ: Civ, spy: Spy): void {
  const city = state.cities.find((entry) => entry.id === spy.targetCityId);
  if (!city || city.owner === civ.id ||
      spy.missionTargetOwner !== undefined && city.owner !== spy.missionTargetOwner ||
      spy.mission === 'siphonFunds' && !hasCommercialHub(state, city.id) ||
      spy.mission === 'fomentUnrest' && !gameHasExpansion(state, 'riseAndFall') ||
      spy.mission === 'neutralizeGovernor' && (!gameHasExpansion(state, 'riseAndFall') ||
        !governorForCity(state, city.id) || governorForCity(state, city.id)?.civ.id !== city.owner || !hasEstablishedGovernor(state, city.id)) ||
      spy.mission === 'fabricateScandal' && (!gameHasExpansion(state, 'riseAndFall') ||
        !state.civs.find((entry) => entry.id === city.owner)?.isCityState || getSuzerain(state, city.owner) === civ.id) ||
      spy.mission === 'breachDam' && (!gameHasExpansion(state, 'gatheringStorm') ||
        !state.tiles.some((tile) => tile.q === spy.missionTargetTileQ && tile.r === spy.missionTargetTileR &&
          tile.cityId === city.id && tile.district?.type === 'dam' && tile.district.complete && !tile.district.pillaged)) ||
      spy.mission === 'recruitPartisans' && !neighborhoodDistricts(state, city.id).some(({ tile }) =>
        tile.q === spy.missionTargetTileQ && tile.r === spy.missionTargetTileR && !tile.district?.pillaged) ||
      spy.mission === 'disruptRocketry' && !state.tiles.some((tile) => tile.cityId === city.id &&
        tile.q === spy.missionTargetTileQ && tile.r === spy.missionTargetTileR && tile.district?.complete &&
        !tile.district.pillaged && (tile.district.type === 'spaceport' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'spaceport'))) {
    spy.status = 'idle';
    spy.mission = undefined;
    spy.missionTargetOwner = undefined;
    spy.targetCityId = undefined;
    spy.turnsRemaining = undefined;
    spy.missionGoldAccumulated = undefined;
    spy.missionTechId = undefined;
    spy.missionGreatWorkId = undefined;
    spy.missionTargetTileQ = undefined;
    spy.missionTargetTileR = undefined;
    return;
  }
  if (resolveCounterspyInterception(state, civ, spy, city)) return;
  if (spy.mission === 'breachDam') {
    const damTile = state.tiles.find((tile) => tile.q === spy.missionTargetTileQ && tile.r === spy.missionTargetTileR &&
      tile.cityId === city.id && tile.district?.type === 'dam' && tile.district.complete && !tile.district.pillaged);
    const outcome = rollOffensiveMissionOutcome(state, civ, spy, 'breachDam');
    if (damTile?.district && outcome === 'success') {
      const yields = cityStats(state, city).yields;
      damTile.district.pillaged = true;
      const riverId = damRiverId(damTile);
      if (riverId !== undefined) triggerDamBreachFlood(state, riverId);
      if (civ.leaderVariantId === 'wuZetian') {
        civ.scienceOverflow += yields.science;
        civ.cultureOverflow += yields.culture;
        civ.faith += yields.faith;
      }
      if (normalAgeDedicationApplies(civ, 'bodyguardLies')) addEraScore(state, civ, 1, 'completed a successful offensive Spy operation');
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `Breach Dam succeeded in ${city.name}: the Dam was pillaged${riverId !== undefined ? ' and a Flood struck its River' : '; its river could not be resolved from this save'}${civ.leaderVariantId === 'wuZetian' ? `; Wu Zetian gains ${yields.science} Science, ${yields.culture} Culture and ${yields.faith} Faith` : ''}.`,
        type: 'good', q: city.q, r: city.r,
      });
    } else if (outcome === 'failure') {
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `Breach Dam failed in ${city.name}; the Spy escaped detection.`, type: 'bad', q: city.q, r: city.r,
      });
    } else {
      civ.spies = (civ.spies ?? []).filter((entry) => entry.id !== spy.id);
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `The Spy was caught and lost during Breach Dam in ${city.name}.`, type: 'bad', q: city.q, r: city.r,
      });
      return;
    }
  } else if (spy.mission === 'fabricateScandal') {
    const outcome = rollOffensiveMissionOutcome(state, civ, spy, 'fabricateScandal');
    if (outcome === 'success') {
      // At Recruit the operation removes three Envoys (two plus the Spy's
      // effective level); Smear Campaign and Wu Zetian count as extra levels.
      const removed = 2 + spyOperationalLevel(civ, spy) + (spy.promotions.includes('smearCampaign') ? 2 : 0);
      for (const rival of state.civs) {
        if (!rival.alive || rival.isCityState || rival.id === civ.id) continue;
        rival.envoysSent[city.owner] = Math.max(0, (rival.envoysSent[city.owner] ?? 0) - removed);
      }
      for (const owner of state.civs) {
        const diplomat = owner.governors?.find((governor) => governor.id === 'amani' && governor.assignedCityId === city.id);
        if (diplomat) {
          delete diplomat.assignedCityId;
          delete diplomat.establishmentTurnsRemaining;
        }
      }
      if (civ.leaderVariantId === 'wuZetian') {
        const yields = cityStats(state, city).yields;
        civ.scienceOverflow += yields.science;
        civ.cultureOverflow += yields.culture;
        civ.faith += yields.faith;
      }
      syncSuzerainWars(state);
      if (normalAgeDedicationApplies(civ, 'bodyguardLies')) addEraScore(state, civ, 1, 'completed a successful offensive Spy operation');
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `Fabricate Scandal succeeded in ${city.name}: other civilizations lost up to ${removed} Envoys and all Diplomat Governors were expelled${civ.leaderVariantId === 'wuZetian' ? '; Wu Zetian gained the City-State’s Science, Culture and Faith yields' : ''}.`,
        type: 'good', q: city.q, r: city.r,
      });
    } else if (outcome === 'failure') {
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `Fabricate Scandal failed in ${city.name}; the Spy escaped detection.`, type: 'bad', q: city.q, r: city.r,
      });
    } else {
      civ.spies = (civ.spies ?? []).filter((entry) => entry.id !== spy.id);
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `The Spy was caught and lost during Fabricate Scandal in ${city.name}.`, type: 'bad', q: city.q, r: city.r,
      });
      return;
    }
  } else if (spy.mission === 'siphonFunds') {
    // The mission-specific Civilopedia base probability feeds the success roll;
    // security and the failure-versus-capture split remain provisional.
    const outcome = rollOffensiveMissionOutcome(state, civ, spy, 'siphonFunds');
    if (outcome === 'success') {
      const targetCiv = state.civs.find((entry) => entry.id === city.owner);
      const stolen = Math.max(0, Math.round(spy.missionGoldAccumulated ?? 0));
      civ.gold += stolen;
      if (targetCiv) targetCiv.gold = Math.max(0, targetCiv.gold - stolen);
      const targetYields = cityStats(state, city).yields;
      if (civ.leaderVariantId === 'wuZetian') {
        civ.scienceOverflow += targetYields.science;
        civ.cultureOverflow += targetYields.culture;
        civ.faith += targetYields.faith;
      }
      if (normalAgeDedicationApplies(civ, 'bodyguardLies')) {
        addEraScore(state, civ, 1, 'completed a successful offensive Spy operation');
      }
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `Siphon Funds succeeded in ${city.name}: +${stolen} Gold${civ.leaderVariantId === 'wuZetian' ? `, +${targetYields.science} Science, +${targetYields.culture} Culture, +${targetYields.faith} Faith` : ''}.`,
        type: 'good', q: city.q, r: city.r,
      });
    } else if (outcome === 'failure') {
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `Siphon Funds failed in ${city.name}; the Spy escaped detection.`, type: 'bad', q: city.q, r: city.r,
      });
    } else {
      civ.spies = (civ.spies ?? []).filter((entry) => entry.id !== spy.id);
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `The Spy was caught and lost during Siphon Funds in ${city.name}.`, type: 'bad', q: city.q, r: city.r,
      });
      return;
    }
    spy.missionGoldAccumulated = undefined;
  } else if (spy.mission === 'neutralizeGovernor') {
    const assignment = governorForCity(state, city.id);
    const outcome = rollOffensiveMissionOutcome(state, civ, spy, 'neutralizeGovernor');
    if (outcome === 'success' && assignment && assignment.civ.id === city.owner) {
      const yields = cityStats(state, city).yields;
      const neutralizedTurns = scaledTurns(7 + spyOperationalLevel(civ, spy), state);
      delete assignment.governor.assignedCityId;
      delete assignment.governor.establishmentTurnsRemaining;
      assignment.governor.neutralizedTurnsRemaining = neutralizedTurns;
      if (civ.leaderVariantId === 'wuZetian') {
        civ.scienceOverflow += yields.science;
        civ.cultureOverflow += yields.culture;
        civ.faith += yields.faith;
      }
      if (normalAgeDedicationApplies(civ, 'bodyguardLies')) addEraScore(state, civ, 1, 'completed a successful offensive Spy operation');
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `Neutralize Governor succeeded in ${city.name}: ${assignment.governor.id} is unavailable for ${neutralizedTurns} turns${civ.leaderVariantId === 'wuZetian' ? `; Wu Zetian gains ${yields.science} Science, ${yields.culture} Culture and ${yields.faith} Faith` : ''}.`,
        type: 'good', q: city.q, r: city.r,
      });
    } else if (outcome === 'failure') {
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `Neutralize Governor failed in ${city.name}; the Spy escaped detection.`, type: 'bad', q: city.q, r: city.r,
      });
    } else {
      civ.spies = (civ.spies ?? []).filter((entry) => entry.id !== spy.id);
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `The Spy was caught and lost during Neutralize Governor in ${city.name}.`, type: 'bad', q: city.q, r: city.r,
      });
      return;
    }
  } else if (spy.mission === 'fomentUnrest') {
    const outcome = rollOffensiveMissionOutcome(state, civ, spy, 'fomentUnrest');
    if (outcome === 'success') {
      const spyLevel = spyOperationalLevel(civ, spy);
      const effectiveLevel = spyLevel + (spy.promotions.includes('covertAction') ? 2 : 0);
      const loyaltyLoss = 20 + Math.max(0, effectiveLevel - 1) * 5;
      city.loyalty = Math.max(0, (city.loyalty ?? 100) - loyaltyLoss);
      const yields = cityStats(state, city).yields;
      if (civ.leaderVariantId === 'wuZetian') {
        civ.scienceOverflow += yields.science;
        civ.cultureOverflow += yields.culture;
        civ.faith += yields.faith;
      }
      if (normalAgeDedicationApplies(civ, 'bodyguardLies')) addEraScore(state, civ, 1, 'completed a successful offensive Spy operation');
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `Foment Unrest succeeded in ${city.name}: −${loyaltyLoss} Loyalty${civ.leaderVariantId === 'wuZetian' ? `; Wu Zetian gains ${yields.science} Science, ${yields.culture} Culture and ${yields.faith} Faith` : ''}.`,
        type: 'good', q: city.q, r: city.r,
      });
    } else if (outcome === 'failure') {
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `Foment Unrest failed in ${city.name}; the Spy escaped detection.`, type: 'bad', q: city.q, r: city.r,
      });
    } else {
      civ.spies = (civ.spies ?? []).filter((entry) => entry.id !== spy.id);
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `The Spy was caught and lost during Foment Unrest in ${city.name}.`, type: 'bad', q: city.q, r: city.r,
      });
      return;
    }
  } else if (spy.mission === 'gainSources') {
    civ.spySourceBoosts ??= {};
    civ.spySourceBoosts[city.id] = { levelBonus: 2, turnsRemaining: scaledTurns(24, state) };
    awardWuOffensiveMissionYields(state, civ, city);
    if (normalAgeDedicationApplies(civ, 'bodyguardLies')) addEraScore(state, civ, 1, 'completed a successful offensive Spy operation');
  } else if (spy.mission === 'listeningPost') {
    const relation = civ.diplomacy[city.owner];
    if (relation) {
      relation.spyVisibilityLevel = Math.max(relation.spyVisibilityLevel ?? 0, spyOperationalLevel(civ, spy) >= 3 ? 2 : 1);
      relation.spyVisibilityTurns = scaledTurns(8, state);
    }
    awardWuOffensiveMissionYields(state, civ, city);
    if (normalAgeDedicationApplies(civ, 'bodyguardLies')) addEraScore(state, civ, 1, 'completed a successful offensive Spy operation');
  } else if (spy.mission === 'stealTechBoost') {
    const targetCiv = state.civs.find((entry) => entry.id === city.owner);
    const techId = spy.missionTechId;
    const tech = techId ? TECH_BY_ID[techId] : undefined;
    if (!targetCiv || !tech || !campusTarget(state, city.id) || !stealableTechs(state, civ, targetCiv).includes(techId!)) {
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `Steal Tech Boost failed in ${city.name}; the targeted Eureka is no longer available.`,
        type: 'bad', q: city.q, r: city.r,
      });
    } else {
      const outcome = rollOffensiveMissionOutcome(state, civ, spy, 'stealTechBoost');
      if (outcome === 'success') {
        grantTechBoost(state, civ, techId!, `Stolen Eureka: ${tech.name}.`);
        const yields = cityStats(state, city).yields;
        if (civ.leaderVariantId === 'wuZetian') {
          civ.scienceOverflow += yields.science;
          civ.cultureOverflow += yields.culture;
          civ.faith += yields.faith;
        }
        if (normalAgeDedicationApplies(civ, 'bodyguardLies')) addEraScore(state, civ, 1, 'completed a successful offensive Spy operation');
        if (civ.isHuman) state.notifications.push({
          id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
          text: `Steal Tech Boost succeeded in ${city.name}: Eureka for ${tech.name}${civ.leaderVariantId === 'wuZetian' ? `; Wu Zetian also gains ${yields.science} Science, ${yields.culture} Culture and ${yields.faith} Faith` : ''}.`,
          type: 'good', q: city.q, r: city.r,
        });
      } else if (outcome === 'failure') {
        if (civ.isHuman) state.notifications.push({
          id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
          text: `Steal Tech Boost failed in ${city.name}; the Spy escaped detection.`, type: 'bad', q: city.q, r: city.r,
        });
      } else {
        civ.spies = (civ.spies ?? []).filter((entry) => entry.id !== spy.id);
        if (civ.isHuman) state.notifications.push({
          id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
          text: `The Spy was caught and lost during Steal Tech Boost in ${city.name}.`, type: 'bad', q: city.q, r: city.r,
        });
        return;
      }
    }
  } else if (spy.mission === 'greatWorkHeist') {
    const works = stealableGreatWorks(state, city.id, civ.id);
    const targetWork = works.find((work) => work.id === spy.missionGreatWorkId);
    if (!targetWork) {
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `Great Work Heist failed in ${city.name}; the selected work or a compatible slot is no longer available.`,
        type: 'bad', q: city.q, r: city.r,
      });
    } else {
      const outcome = rollOffensiveMissionOutcome(state, civ, spy, 'greatWorkHeist');
      if (outcome === 'success') {
        const yields = cityStats(state, city).yields;
        const work = stealGreatWork(state, civ.id, city.id, targetWork.id);
        if (!work) {
          if (civ.isHuman) state.notifications.push({
            id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
            text: `Great Work Heist failed in ${city.name}; no compatible slot remained.`, type: 'bad', q: city.q, r: city.r,
          });
        } else {
          if (civ.leaderVariantId === 'wuZetian') {
            civ.scienceOverflow += yields.science;
            civ.cultureOverflow += yields.culture;
            civ.faith += yields.faith;
          }
          if (normalAgeDedicationApplies(civ, 'bodyguardLies')) addEraScore(state, civ, 1, 'completed a successful offensive Spy operation');
          if (civ.isHuman) state.notifications.push({
            id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
            text: `Great Work Heist succeeded in ${city.name}: stole “${work.title ?? 'a Great Work'}”${civ.leaderVariantId === 'wuZetian' ? `; Wu Zetian also gains ${yields.science} Science, ${yields.culture} Culture and ${yields.faith} Faith` : ''}.`,
            type: 'good', q: city.q, r: city.r,
          });
        }
      } else if (outcome === 'failure') {
        if (civ.isHuman) state.notifications.push({
          id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
          text: `Great Work Heist failed in ${city.name}; the Spy escaped detection.`, type: 'bad', q: city.q, r: city.r,
        });
      } else {
        civ.spies = (civ.spies ?? []).filter((entry) => entry.id !== spy.id);
        if (civ.isHuman) state.notifications.push({
          id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
          text: `The Spy was caught and lost during Great Work Heist in ${city.name}.`, type: 'bad', q: city.q, r: city.r,
        });
        return;
      }
    }
  } else if (spy.mission === 'sabotageProduction') {
    const districtTile = state.tiles.find((tile) => tile.q === spy.missionTargetTileQ && tile.r === spy.missionTargetTileR &&
      tile.cityId === city.id && tile.owner === city.owner && tile.district && !tile.district.pillaged &&
      (tile.district.type === 'industrialZone' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'industrialZone'));
    const intactBuildings = districtTile?.district?.buildings.filter((id) =>
      !districtTile.district?.pillagedBuildings?.includes(id)) ?? [];
    if (!districtTile?.district || !intactBuildings.length) {
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `Sabotage Production failed in ${city.name}; the target Industrial Zone no longer has an intact building.`,
        type: 'bad', q: city.q, r: city.r,
      });
    } else {
      const outcome = rollOffensiveMissionOutcome(state, civ, spy, 'sabotageProduction');
      if (outcome === 'success') {
        const yields = cityStats(state, city).yields;
        districtTile.district.pillagedBuildings = [...new Set([...(districtTile.district.pillagedBuildings ?? []), ...intactBuildings])];
        if (civ.leaderVariantId === 'wuZetian') {
          civ.scienceOverflow += yields.science;
          civ.cultureOverflow += yields.culture;
          civ.faith += yields.faith;
        }
        if (normalAgeDedicationApplies(civ, 'bodyguardLies')) addEraScore(state, civ, 1, 'completed a successful offensive Spy operation');
        if (civ.isHuman) state.notifications.push({
          id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
          text: `Sabotage Production succeeded in ${city.name}: pillaged ${intactBuildings.length} Industrial Zone building${intactBuildings.length === 1 ? '' : 's'}${civ.leaderVariantId === 'wuZetian' ? `; Wu Zetian gains ${yields.science} Science, ${yields.culture} Culture and ${yields.faith} Faith` : ''}.`,
          type: 'good', q: city.q, r: city.r,
        });
      } else if (outcome === 'failure') {
        if (civ.isHuman) state.notifications.push({
          id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
          text: `Sabotage Production failed in ${city.name}; the Spy escaped detection.`, type: 'bad', q: city.q, r: city.r,
        });
      } else {
        civ.spies = (civ.spies ?? []).filter((entry) => entry.id !== spy.id);
        if (civ.isHuman) state.notifications.push({
          id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
          text: `The Spy was caught and lost during Sabotage Production in ${city.name}.`, type: 'bad', q: city.q, r: city.r,
        });
        return;
      }
    }
  } else if (spy.mission === 'recruitPartisans') {
    const outcome = rollOffensiveMissionOutcome(state, civ, spy, 'recruitPartisans');
    if (outcome === 'success') {
      const yields = cityStats(state, city).yields;
      const count = spawnPartisans(state, city.id, spy.missionTargetTileQ!, spy.missionTargetTileR!);
      if (civ.leaderVariantId === 'wuZetian') {
        civ.scienceOverflow += yields.science;
        civ.cultureOverflow += yields.culture;
        civ.faith += yields.faith;
      }
      if (normalAgeDedicationApplies(civ, 'bodyguardLies')) addEraScore(state, civ, 1, 'completed a successful offensive Spy operation');
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `Recruit Partisans succeeded in ${city.name}: spawned ${count} rebel anti-cavalry unit${count === 1 ? '' : 's'} and pillaged the Neighborhood${civ.leaderVariantId === 'wuZetian' ? `; Wu Zetian also gains ${yields.science} Science, ${yields.culture} Culture and ${yields.faith} Faith` : ''}.`,
        type: 'good', q: city.q, r: city.r,
      });
    } else if (outcome === 'failure') {
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `Recruit Partisans failed in ${city.name}; the Spy escaped detection.`, type: 'bad', q: city.q, r: city.r,
      });
    } else {
      civ.spies = (civ.spies ?? []).filter((entry) => entry.id !== spy.id);
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `The Spy was caught and lost during Recruit Partisans in ${city.name}.`, type: 'bad', q: city.q, r: city.r,
      });
      return;
    }
  } else if (spy.mission === 'disruptRocketry') {
    const targetTile = state.tiles.find((tile) => tile.cityId === city.id &&
      tile.q === spy.missionTargetTileQ && tile.r === spy.missionTargetTileR && tile.district?.complete &&
      !tile.district.pillaged && (tile.district.type === 'spaceport' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'spaceport'));
    if (!targetTile?.district) {
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `Disrupt Rocketry failed in ${city.name}; the targeted Spaceport is no longer operational.`,
        type: 'bad', q: city.q, r: city.r,
      });
    } else {
      const outcome = rollOffensiveMissionOutcome(state, civ, spy, 'disruptRocketry');
      if (outcome === 'success') {
        const targetYields = cityStats(state, city).yields;
        targetTile.district.pillaged = true;
        if (civ.leaderVariantId === 'wuZetian') {
          civ.scienceOverflow += targetYields.science;
          civ.cultureOverflow += targetYields.culture;
          civ.faith += targetYields.faith;
        }
        if (normalAgeDedicationApplies(civ, 'bodyguardLies')) addEraScore(state, civ, 1, 'completed a successful offensive Spy operation');
        if (civ.isHuman) state.notifications.push({
          id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
          text: `Disrupt Rocketry succeeded in ${city.name}: pillaged the Spaceport. Repair it before resuming Space Race projects${civ.leaderVariantId === 'wuZetian' ? `; Wu Zetian gains ${targetYields.science} Science, ${targetYields.culture} Culture and ${targetYields.faith} Faith` : ''}.`,
          type: 'good', q: city.q, r: city.r,
        });
      } else if (outcome === 'failure') {
        if (civ.isHuman) state.notifications.push({
          id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
          text: `Disrupt Rocketry failed in ${city.name}; the Spy escaped detection.`, type: 'bad', q: city.q, r: city.r,
        });
      } else {
        civ.spies = (civ.spies ?? []).filter((entry) => entry.id !== spy.id);
        if (civ.isHuman) state.notifications.push({
          id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
          text: `The Spy was caught and lost during Disrupt Rocketry in ${city.name}.`, type: 'bad', q: city.q, r: city.r,
        });
        return;
      }
    }
  }
  if (civ.isHuman && spy.mission !== 'siphonFunds' && spy.mission !== 'stealTechBoost' && spy.mission !== 'greatWorkHeist' && spy.mission !== 'recruitPartisans' && spy.mission !== 'disruptRocketry' && spy.mission !== 'fomentUnrest' && spy.mission !== 'neutralizeGovernor' && spy.mission !== 'fabricateScandal' && spy.mission !== 'breachDam') state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
    text: `${missionName(spy.mission)} completed in ${city.name}.`,
    type: 'diplo', q: city.q, r: city.r,
  });
  spy.status = 'idle';
  spy.mission = undefined;
  spy.missionTargetOwner = undefined;
  spy.missionTechId = undefined;
  spy.missionGreatWorkId = undefined;
  spy.missionTargetTileQ = undefined;
  spy.missionTargetTileR = undefined;
  spy.targetCityId = city.id;
  spy.turnsRemaining = undefined;
}

/** Advance Spy travel, timed operations and their temporary effects. */
export function processSpyTurn(state: GameState, civ: Civ): void {
  // Tick already active effects before finishing current operations so a new
  // 8/24-turn effect retains its full duration when first granted.
  for (const [cityId, boost] of Object.entries(civ.spySourceBoosts ?? {})) {
    boost.turnsRemaining -= 1;
    if (boost.turnsRemaining <= 0) delete civ.spySourceBoosts![Number(cityId)];
  }
  for (const relation of Object.values(civ.diplomacy)) {
    if ((relation.spyVisibilityTurns ?? 0) > 0) {
      const turnsRemaining = (relation.spyVisibilityTurns ?? 0) - 1;
      relation.spyVisibilityTurns = turnsRemaining;
      if (turnsRemaining <= 0) {
        relation.spyVisibilityTurns = 0;
        relation.spyVisibilityLevel = 0;
      }
    }
  }
  for (const spy of civ.spies ?? []) {
    if (spy.status === 'operating' && spy.mission === 'siphonFunds' && spy.targetCityId !== undefined) {
      const targetCity = state.cities.find((city) => city.id === spy.targetCityId);
      if (targetCity && targetCity.owner === (spy.missionTargetOwner ?? targetCity.owner) &&
          targetCity.owner !== civ.id && hasCommercialHub(state, targetCity.id)) {
        spy.missionGoldAccumulated = (spy.missionGoldAccumulated ?? 0) + cityStats(state, targetCity).commercialHubGold;
      }
    }
    if ((spy.turnsRemaining ?? 0) > 0) spy.turnsRemaining!--;
    if (spy.status === 'traveling' && (spy.turnsRemaining ?? 0) <= 0) {
      const destination = state.cities.find((city) => city.id === spy.targetCityId);
      if (!destination) {
        spy.status = 'idle';
        spy.targetCityId = undefined;
        spy.turnsRemaining = undefined;
        continue;
      }
      spy.cityId = destination.id;
      spy.status = 'idle';
      spy.turnsRemaining = undefined;
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `Spy established in ${destination.name}.`, type: 'diplo', q: destination.q, r: destination.r,
      });
      continue;
    }
    if (spy.status === 'counterspy' && (spy.turnsRemaining ?? 0) <= 0) {
      spy.status = 'idle';
      spy.mission = undefined;
      spy.targetCityId = undefined;
      spy.targetDistrict = undefined;
      spy.missionTargetOwner = undefined;
      spy.missionTargetTileQ = undefined;
      spy.missionTargetTileR = undefined;
      spy.turnsRemaining = undefined;
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `Spy ${spy.id} completed its Counterspy assignment and is available again.`, type: 'diplo',
      });
      continue;
    }
    if (spy.status === 'operating' && (spy.turnsRemaining ?? 0) <= 0) finishMission(state, civ, spy);
  }
}
