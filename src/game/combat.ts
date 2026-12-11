import { baseGovernmentLegacyPct, hasActiveGovernment, hasGovernmentEffect, hasActivePolicy } from './government';
import { eraIndex, type City, type Civ, type Domain, type GameState, type Tile, type Unit, type UnitDef } from './types';
import { tileKey } from './types';
import { UNIT_BY_ID, PROMOTION_BY_ID } from './data/units';
import { DISTRICT_BY_ID } from './data/districts';
import { BUILDING_BY_ID } from './data/buildings';
import { WONDER_BY_ID } from './data/wonders';
import { IMPROVEMENT_BY_ID } from './data/terrain';
import { CIV_BY_ID } from './data/civs';
import { embarkedDefenseStrength, getCiv, getTile, hasTech, isAtWar, isWater, maoriToaAdjacencyPenalty, movementCostForTurnStep, nearestCityRefuge, riverBetween, tileDistance, tileMovementCost, tileNeighbors, unitVisibleToCiv, unitsAt, canEnterTile, unitOccupiesTile, usesQhapaqNanAttackPortal } from './map';
import { cityBuildings, cityDefenseStrength, cityRangedStrength } from './yields';
import { aztecLuxuryAttackBonus, civMods, getSuzerain, hasSuzerainBonus, governmentUnitCombatBonus, governmentUnitDefenseBonus } from './mods';
import { captureCity } from './cities';
import { removeUnit, spawnUnit } from './spawn';
import { triggerBoost } from './boosts';
import { DIFFICULTY_BY_ID } from './data/cityStates';
import { RNG } from './rng';
import { resourceShortagePenalty } from './resources';
import { hexDistance, hexLines, HEX_DIRS } from './hex';
import { outerDefenseHp, outerDefenseMaxHp } from './cityDefense';
import { addUnitExperience } from './experience';
import { canDeclareWar, diplomaticVisibilityLevel } from './diplomacy';
import { gameSpeedCostMultiplier } from './speed';
import { addRelic, applyTheologicalCombatPressure, religionById } from './religion';
import { addGreatPersonPoints } from './greatPersonPoints';
import { greatPersonAuraCombatStrength } from './greatGeneral';
import { activeAllianceAgreements, allianceAgreement } from './alliances';
import { recordWarWearinessCombat } from './warWeariness';
import { hasGovernorPromotion } from './governors';
import { goldenAgeDedicationApplies, normalAgeDedicationApplies } from './dedications';
import { addEraScore, checkAssistedKillMoments } from './moments';
import { formationCombatBonus } from './formations';
import { receivesFounderBelief } from './beliefAccess';
import { gameHasExpansion } from './ruleset';
import { clearBarbarianCamp, clearUnitFortification, hasActiveDefensiveImprovement, syncMovementEscortMovement } from './units';
import { assignedPolicySlots } from './politics';
import { applySwiftHawkLoyaltyLoss } from './swiftHawk';

export interface CombatResult {
  ok: boolean;
  reason?: string;
  attackerDamage?: number;
  interceptionDamage?: number;
  interceptorUnitIds?: number[];
  interceptorUnitId?: number;
  defenderDamage?: number;
  killed?: boolean;
  captured?: boolean;
  retreated?: boolean;
  captureChance?: number;
  cityCaptured?: boolean;
  districtConquered?: boolean;
  xpGained?: number;
  plunderGold?: number;
}

function notifyCombatant(state: GameState, civId: number, text: string, q: number, r: number): void {
  if (!getCiv(state, civId)?.isHuman) return;
  state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: civId, text, type: 'war', q, r });
}

function receivesMongolHordeStrength(def: UnitDef | undefined): boolean {
  if (!def) return false;
  // The game-data ability targets Light/Heavy Cavalry and explicitly Keshig;
  // other Ranged Cavalry (Maryannu, Saka Horse Archer) can be captured but do
  // not receive the Strength/capture ability. War-Cart has its own Heavy
  // Chariot tag rather than the Heavy Cavalry tag; Heavy Chariot itself has both.
  return ((def.cavalryRole === 'light' || def.cavalryRole === 'heavy') &&
    !def.combatTags?.includes('heavyChariot') && def.promotionClass !== 'ranged') ||
    def.combatTags?.includes('mongolHordeEligible') === true;
}

/** Shared strategic estimate of combat-only abilities against a specific rival. */
export function strategicCombatStrengthBonus(state: GameState, unit: Unit, opponentId?: number,
  rangedAttack = false): number {
  const civ = getCiv(state, unit.owner);
  const def = UNIT_BY_ID[unit.type];
  if (!civ || !def) return 0;
  let bonus = 0;
  const opponent = opponentId === undefined ? undefined : getCiv(state, opponentId);
  if (opponent && !civ.isCityState && !opponent.isCityState) {
    const visibilityAdvantage = Math.max(0,
      diplomaticVisibilityLevel(state, civ, opponent.id) - diplomaticVisibilityLevel(state, opponent, civ.id));
    bonus += visibilityAdvantage * (civ.civ === 'mongolia' ? 6 : 3);
  }
  // Mongol Horde adds Combat Strength rather than Ranged Strength.
  if (civ.civ === 'mongolia' && civ.leader === 'Genghis Khan' && receivesMongolHordeStrength(def) && !rangedAttack) bonus += 3;
  return bonus;
}

/** Shared strength loss from unit damage, also used by AI force estimates. */
export function woundedUnitCombatStrengthPenalty(state: GameState, unit: Unit): number {
  const def = UNIT_BY_ID[unit.type];
  if (!def || unit.hp >= 100 || def.id === 'samurai' ||
      unit.type === 'nihang' && unit.promotions.includes('sanjo')) return 0;
  const penalty = Math.round((100 - unit.hp) / 10);
  const civ = getCiv(state, unit.owner);
  return civ && hasActivePolicy(civ, 'nationalIdentity') ? penalty * 0.5 : penalty;
}

/** Opponent-aware field estimate shared by war planning and peace evaluation. */
export function strategicFieldStrengthEstimate(state: GameState, unit: Unit, opponentId?: number): number {
  const def = UNIT_BY_ID[unit.type];
  if (!def) return 0;
  const woundedPenalty = woundedUnitCombatStrengthPenalty(state, unit);
  const melee = (def.strength ?? 0) + strategicCombatStrengthBonus(state, unit, opponentId) - woundedPenalty;
  const rangedBase = def.rangedStrength ?? def.bombardStrength ?? 0;
  const ranged = rangedBase > 0
    ? rangedBase + strategicCombatStrengthBonus(state, unit, opponentId, true) - woundedPenalty
    : 0;
  return Math.max(0, melee) + Math.max(0, ranged) * 0.5;
}

/** Aggregate field strength without repeating diplomacy lookups for every unit. */
export function civFieldStrengthEstimate(state: GameState, civId: number, opponentId?: number): number {
  const civ = getCiv(state, civId);
  if (!civ) return 0;
  const opponent = opponentId === undefined ? undefined : getCiv(state, opponentId);
  const visibilityAdvantage = opponent && !civ.isCityState && !opponent.isCityState
    ? Math.max(0, diplomaticVisibilityLevel(state, civ, opponent.id) -
      diplomaticVisibilityLevel(state, opponent, civ.id)) : 0;
  const visibilityBonus = visibilityAdvantage * (civ.civ === 'mongolia' ? 6 : 3);
  const identityBonusActive = hasActivePolicy(civ, 'nationalIdentity');
  let total = 0;
  for (const unit of state.units) {
    if (unit.owner !== civId) continue;
    const def = UNIT_BY_ID[unit.type];
    if (!def) continue;
    const hasMeleeStrength = (def.strength ?? 0) > 0;
    const rangedBase = def.rangedStrength ?? def.bombardStrength ?? 0;
    if (!hasMeleeStrength && rangedBase <= 0) continue;
    let woundedPenalty = 0;
    if (unit.hp < 100 && def.id !== 'samurai' &&
        !(unit.type === 'nihang' && unit.promotions.includes('sanjo'))) {
      const rawPenalty = Math.round((100 - unit.hp) / 10);
      woundedPenalty = identityBonusActive ? rawPenalty * 0.5 : rawPenalty;
    }
    const mongolHordeBonus = civ.civ === 'mongolia' && civ.leader === 'Genghis Khan' &&
      receivesMongolHordeStrength(def) ? 3 : 0;
    const melee = (def.strength ?? 0) + visibilityBonus + mongolHordeBonus - woundedPenalty;
    const ranged = rangedBase > 0 ? rangedBase + visibilityBonus - woundedPenalty : 0;
    total += Math.max(0, melee) + Math.max(0, ranged) * 0.5;
  }
  return total;
}

function isMongolCavalryCaptureClass(def: UnitDef | undefined): boolean {
  return def?.class === 'cavalry' || def?.cavalryRole === 'ranged';
}

export type UnitAttackMode = 'melee' | 'ranged';

function hasHybridMeleeRangedAttack(unit: Unit): boolean {
  const def = UNIT_BY_ID[unit.type];
  return def?.class === 'melee' && (def.strength ?? 0) > 0 && (def.rangedStrength ?? 0) > 0;
}

export function attackUsesRanged(unit: Unit, mode?: UnitAttackMode): boolean {
  if (hasHybridMeleeRangedAttack(unit)) return mode !== 'melee';
  return isRangedUnit(unit);
}

function attackModeIsValid(unit: Unit, mode?: UnitAttackMode): boolean {
  if (!mode) return true;
  if (mode === 'melee') return hasHybridMeleeRangedAttack(unit);
  return !!UNIT_BY_ID[unit.type]?.rangedStrength;
}

function damageFactor(attack: number, defense: number): number {
  return 30 * Math.exp(0.04 * (attack - defense));
}

function rollVariance(rng: RNG): number {
  return 0.8 + rng.next() * 0.4;
}

function cityHpDamageThroughWalls(damage: number, wallHp: number, maxWallHp: number, siegeTower = false): number {
  if (wallHp <= 0 || maxWallHp <= 0) return damage;
  if (siegeTower) return damage;
  // Intact walls keep attacks from damaging the city itself (minimum 1 HP).
  if (wallHp >= maxWallHp) return 1;
  // City HP damage rises as the outer defenses lose integrity.
  const integrity = Math.min(1, wallHp / maxWallHp);
  return Math.max(1, Math.round(damage * (1 - integrity)));
}

function groupedCitySiegeSupport(state: GameState, unit: Unit, city: City): { ram: boolean; tower: boolean } {
  const unitClass = UNIT_BY_ID[unit.type]?.class;
  if (unitClass !== 'melee' && unitClass !== 'antiCavalry') return { ram: false, tower: false };
  const grouped = state.units.filter((support) => support.id !== unit.id && support.owner === unit.owner &&
    support.q === unit.q && support.r === unit.r);
  const akkad = state.civs.some((cityState) => cityState.isCityState && cityState.civ === 'akkad' &&
    hasSuzerainBonus(state, unit.owner, cityState.id));
  const hasRam = grouped.some((support) => support.type === 'batteringRam');
  const hasTower = grouped.some((support) => support.type === 'siegeTower');
  return {
    ram: city.walls > 0 && (akkad || (city.urbanDefenseHp === undefined && hasRam && city.walls === 1)),
    tower: hasTower && city.walls > 0 && city.walls <= 2 && city.urbanDefenseHp === undefined,
  };
}

function cityWallDamagePercent(state: GameState, unit: Unit, city: City, ranged: boolean): number {
  const def = UNIT_BY_ID[unit.type];
  const civ = getCiv(state, unit.owner);
  if (civ?.civ === 'byzantium' && civ.leader === 'Basil II' &&
      (def?.cavalryRole === 'heavy' || def?.cavalryRole === 'light') && city.religion === civ.religion) return 1;
  if ((def?.bombardStrength ?? 0) > 0) return 1;
  if (groupedCitySiegeSupport(state, unit, city).ram) return 1;
  const cityStateSuzerain = state.civs.some((cityState) =>
    cityState.isCityState && cityState.civ === 'akkad' && hasSuzerainBonus(state, unit.owner, cityState.id));
  if (cityStateSuzerain && (def?.class === 'melee' || def?.class === 'antiCavalry')) return 1;
  return ranged ? 0.5 : 0.15;
}

function grantXp(state: GameState, unit: Unit, amount: number, initiatedBattle = false): number {
  if (unit.hp <= 0 || amount <= 0) return 0;
  const civ = getCiv(state, unit.owner);
  if (civ && !civ.isCityState) {
    const difficulty = DIFFICULTY_BY_ID[state.difficulty];
    const bonus = civ.isHuman ? difficulty?.playerCombatXpPct ?? 0 : difficulty?.aiCombatXpPct ?? 0;
    amount *= 1 + bonus / 100;
    if (initiatedBattle && state.civs.some((cityState) =>
      cityState.isCityState && cityState.civ === 'kabul' && hasSuzerainBonus(state, civ.id, cityState.id))) {
      amount *= 2;
    }
    if (gameHasExpansion(state, 'riseAndFall')) {
      if (hasActiveGovernment(civ, 'oligarchy')) amount *= 1.2;
    } else {
      amount *= 1 + baseGovernmentLegacyPct(state, civ, 'oligarchy', 20, 5) / 100;
    }
    if (civ.civ === 'nubia' && UNIT_BY_ID[unit.type]?.class === 'ranged') amount *= 1.5;
  }
  if (hasActivePolicy(civ, 'eliteForces')) amount *= 2;
  amount *= 1 + (unit.combatXpBonusPct ?? 0) / 100;
  if (hasActivePolicy(civ, 'survey') && UNIT_BY_ID[unit.type]?.class === 'scout') amount *= 2;
  // addUnitExperience rounds the fully modified award to Civ VI's nearest
  // integer (half up) and prevents banking past a pending promotion.
  return addUnitExperience(unit, amount, state.gameSpeed);
}

const SCYTHIAN_KILLER_OF_CYRUS_EXCLUDED_CLASSES = new Set([
  'settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'spy', 'rockBand', 'greatPerson', 'support',
]);
const SCYTHIAN_KILLER_OF_CYRUS_EXCLUDED_UNITS = new Set(['giantDeathRobot', 'warriorMonk', 'warCart']);

/** Base-game unit-ability data excludes civilian, Support, religious, GDR, Monk and War-Cart units. */
function scythianKillerOfCyrusEligible(unit: Unit): boolean {
  const def = UNIT_BY_ID[unit.type];
  return !!def && !SCYTHIAN_KILLER_OF_CYRUS_EXCLUDED_CLASSES.has(def.class) &&
    !SCYTHIAN_KILLER_OF_CYRUS_EXCLUDED_UNITS.has(def.id);
}

function healAfterUnitKill(state: GameState, unit: Unit): void {
  if (unit.hp <= 0) return;
  const civ = getCiv(state, unit.owner);
  if (civ?.civ === 'scythia' && scythianKillerOfCyrusEligible(unit)) unit.hp = Math.min(100, unit.hp + 30);
  const heal = state.cities.some((city) => city.owner === unit.owner &&
    cityBuildings(state, city).some((id) => (BUILDING_BY_ID[id]?.healOnKill ?? 0) > 0))
    ? Math.max(0, ...state.cities.filter((city) => city.owner === unit.owner)
      .flatMap((city) => cityBuildings(state, city).map((id) => BUILDING_BY_ID[id]?.healOnKill ?? 0)))
    : 0;
  if (heal > 0) unit.hp = Math.min(100, unit.hp + heal);
}

function awardRoughRiderKillCulture(state: GameState, unit: Unit, defeatedType: string, q: number, r: number): void {
  const civ = getCiv(state, unit.owner);
  const capital = state.cities.find((city) => city.owner === unit.owner && city.isCapital);
  const capitalContinent = capital ? getTile(state, capital.q, capital.r)?.continent : undefined;
  const battleContinent = getTile(state, q, r)?.continent;
  if (UNIT_BY_ID[unit.type]?.id === 'roughRider' && civ?.civ === 'america' &&
      civ.leaderVariantId === undefined && capitalContinent !== undefined && battleContinent === capitalContinent) {
    const culture = Math.floor((UNIT_BY_ID[defeatedType]?.strength ?? 0) * 0.5 * gameSpeedCostMultiplier(state.gameSpeed));
    civ.cultureOverflow += culture;
    civ.cultureLifetime += culture;
  }
}

function awardGorgoKillCulture(state: GameState, unit: Unit, defeatedType: string): void {
  const civ = getCiv(state, unit.owner);
  if (civ?.civ !== 'greece' || civ.leaderVariantId !== 'gorgo') return;
  // Thermopylae can award fractional Culture (for example, 7.5 for an
  // Archer's 15 base Melee Strength); do not round the yield to an integer.
  const culture = (UNIT_BY_ID[defeatedType]?.strength ?? 0) * 0.5 * gameSpeedCostMultiplier(state.gameSpeed);
  civ.cultureOverflow += culture;
  civ.cultureLifetime += culture;
}

function awardGeorgiaKillFaith(state: GameState, unit: Unit, defeatedType: string): void {
  const civ = getCiv(state, unit.owner);
  if (civ?.civ !== 'georgia') return;
  // Tamar's combat-victory Faith is exactly half the defeated unit's base
  // Combat Strength, including fractional values such as 7.5 for an Archer.
  civ.faith += (UNIT_BY_ID[defeatedType]?.strength ?? 0) * 0.5 * gameSpeedCostMultiplier(state.gameSpeed);
}

function awardVarangianLeviedKillYields(state: GameState, unit: Unit, defeatedType: string): void {
  const civ = getCiv(state, unit.owner);
  if (civ?.civ !== 'norway' || civ.leaderVariantId !== 'haraldVarangian' ||
      unit.leviedFrom === undefined || !gameHasExpansion(state, 'riseAndFall')) return;
  // Varangian Guard grants exactly half the defeated unit's melee Strength;
  // preserve fractions (for example, 7.5 from a 15-Strength Archer).
  const reward = (UNIT_BY_ID[defeatedType]?.strength ?? 0) * 0.5 * gameSpeedCostMultiplier(state.gameSpeed);
  civ.faith += reward;
  civ.cultureOverflow += reward;
  civ.cultureLifetime += reward;
  civ.scienceOverflow += reward;
}

/** Apply kill-triggered effects when interception destroys an aircraft. */
function awardAirCombatKillEffects(state: GameState, killer: Unit, defeated: Unit, q: number, r: number): void {
  const civ = getCiv(state, killer.owner);
  if (!civ) return;
  awardVarangianLeviedKillYields(state, killer, defeated.type);
  civ.flags['kills'] = (civ.flags['kills'] ?? 0) + 1;
  if (defeated.owner === -1) {
    civ.flags['barbKills'] = (civ.flags['barbKills'] ?? 0) + 1;
    triggerBoost(state, civ.id, `killBarbarians:${Math.min(3, civ.flags['barbKills'])}`);
  }
  awardGorgoKillCulture(state, killer, defeated.type);
  awardGeorgiaKillFaith(state, killer, defeated.type);
  awardGodOfWarFaith(state, civ.id, defeated, q, r);
  applySwiftHawkLoyaltyLoss(state, killer, defeated);
  if (civ.civ === 'byzantium' && civ.religion !== null && defeated.owner !== -1 &&
      getCiv(state, defeated.owner)?.alive) {
    applyTheologicalCombatPressure(state, civ.religion, undefined, q, r);
  }
  triggerBoost(state, civ.id, `kill:${defeated.type}`);
  triggerBoost(state, civ.id, `killWith:${killer.type}`);
}

function unitCombatExperience(state: GameState, unit: Unit, opponent: Unit, ranged: boolean, initiated: boolean, opponentKilled: boolean): number {
  if (UNIT_BY_ID[unit.type]?.class === 'support' || UNIT_BY_ID[opponent.type]?.class === 'support') return 0;
  const civ = getCiv(state, unit.owner);
  const hasBarbarianXpImmunity = civ?.leaderVariantId === 'juliusCaesar' ||
    civ?.civ === 'norway' && civ.leaderVariantId === 'haraldVarangian';
  if (opponent.owner === -1 && unit.level >= 2 && !hasBarbarianXpImmunity) return 1;
  const ownStrength = Math.max(1, UNIT_BY_ID[unit.type]?.strength ?? 10);
  const opponentStrength = Math.max(1, UNIT_BY_ID[opponent.type]?.strength ?? 10);
  let xp = opponentStrength / ownStrength;
  if (opponentKilled) xp *= 2;
  xp += ranged ? 1 : 2;
  if (initiated) xp += 1;
  // Gathering Storm's ordinary unit combat XP has an 8-point pre-modifier cap.
  return Math.min(8, xp);
}

export function isRangedUnit(unit: Unit): boolean {
  const def = UNIT_BY_ID[unit.type];
  return !!(def?.rangedStrength || def?.bombardStrength);
}

export function canTheologicalCombat(state: GameState, attacker: Unit, defender: Unit): boolean {
  if (!['apostle', 'inquisitor'].includes(attacker.type) || !UNIT_BY_ID[defender.type] ||
      UNIT_BY_ID[defender.type].class !== 'missionary') return false;
  if (attacker.owner === defender.owner || !attacker.religion || !defender.religion || attacker.religion === defender.religion) return false;
  if (!canStartUnitAttack(attacker) || defender.hp <= 0) return false;
  if (isShelteredByCityOrEncampment(state, defender)) return false;
  const attackingCiv = getCiv(state, attacker.owner);
  if (attackingCiv && !unitVisibleToCiv(state, defender, attackingCiv.id)) return false;
  const from = getTile(state, attacker.q, attacker.r);
  const to = getTile(state, defender.q, defender.r);
  return !!from && !!to && tileDistance(from, to) === 1 && meleeHasMovementToAttack(state, attacker, from, to);
}

function theologicalCombatStrength(state: GameState, unit: Unit, defender: Unit, defending: boolean): number {
  const base = UNIT_BY_ID[unit.type]?.religiousStrength ?? 0;
  const debaterBonus = unit.promotions.includes('debater') ? 20 : 0;
  const civ = getCiv(state, unit.owner);
  // Montezuma's Luxury attack bonus also affects Religious Strength in
  // theological combat, but only for the initiating attacker.
  const aztecLuxuryBonus = !defending && civ ? aztecLuxuryAttackBonus(state, civ) : 0;
  const taxisHolyCities = civ?.civ === 'byzantium' && civ.religion !== null
    ? state.religions.filter((religion) => state.cities.find((city) => city.id === religion.holyCity)?.religion === civ.religion).length : 0;
  const taxisBonus = civ?.civ === 'byzantium' ? 3 * taxisHolyCities : 0;
  const arthashastraBonus = civ?.civ === 'india' && civ.leaderVariantId === 'chandragupta' &&
    (civ.flags['arthashastraTurnsRemaining'] ?? 0) > 0 ? 5 : 0;
  const tile = getTile(state, unit.q, unit.r);
  const religiousUnit = ['missionary', 'apostle', 'inquisitor', 'guru'].includes(unit.type);
  const tagmaAuraBonus = religiousUnit && tile && state.units.some((other) => other.id !== unit.id && other.owner === unit.owner &&
    other.type === 'tagma' && other.hp > 0 && tileDistance(tile, getTile(state, other.q, other.r) ?? tile) <= 1) ? 4 : 0;
  const inquisitionBonus = defending && religiousUnit && hasActivePolicy(civ, 'inquisition') && tile?.owner === unit.owner ? 15 : 0;
  const territoryCity = tile?.cityId === undefined ? undefined : state.cities.find((candidate) => candidate.id === tile.cityId);
  const territorialBonus = defending && unit.type === 'inquisitor' && tile?.owner === unit.owner ? 35 : 0;
  const grandInquisitorBonus = territoryCity?.owner === unit.owner &&
    hasGovernorPromotion(state, territoryCity.id, 'moksha', 'grandInquisitor') ? 10 : 0;
  const ibrahimHeadFalconerBonus = territoryCity?.owner === unit.owner &&
    hasGovernorPromotion(state, territoryCity.id, 'ibrahim', 'headFalconer') ? 5 : 0;
  const governmentBonus = hasGovernmentEffect(civ, 'theocracy') ? 5 : 0;
  const religiousOrderBonus = hasActivePolicy(civ, 'religiousOrders') ? 5 : 0;
  const hasMeenakshi = state.tiles.some((wonderTile) => wonderTile.owner === unit.owner && wonderTile.wonder &&
    WONDER_BY_ID[wonderTile.wonder]?.guruReligiousUnitAura);
  const guruAuraBonus = hasMeenakshi && tile && state.units.some((other) => other.id !== unit.id &&
    other.owner === unit.owner && other.type === 'guru' && tileDistance(tile, getTile(state, other.q, other.r) ?? tile) <= 1) ? 5 : 0;
  const religiousAllianceBonus = civ && unit.religion && state.civs.some((ally) => {
    const agreement = civ.diplomacy[ally.id];
    if (ally.id === civ.id || (allianceAgreement(agreement, 'religious')?.turns ?? 0) <= 0) return false;
    const opponentFounder = religionById(state, defender.religion ?? -1)?.founder;
    return opponentFounder !== undefined && opponentFounder !== civ.id && opponentFounder !== ally.id;
  }) ? 10 : 0;
  const opponentCiv = getCiv(state, defender.owner);
  const spanishReligiousBonus = civ?.civ === 'spain' && opponentCiv &&
    civilizationMajorityReligion(state, civ.id) !== null && civilizationMajorityReligion(state, opponentCiv.id) !== null &&
    civilizationMajorityReligion(state, civ.id) !== civilizationMajorityReligion(state, opponentCiv.id) ? 5 : 0;
  const holyGroundBonus = defending && territoryCity?.religion === unit.religion ? 5 : 0;
  const holyCityBonus = defending && territoryCity && religionById(state, unit.religion)?.holyCity === territoryCity.id ? 15 : 0;
  const holySiteBonus = defending && tile && state.tiles.some((site) => {
    if (!site.district?.complete || (site.district.type !== 'holySite' && DISTRICT_BY_ID[site.district.type]?.replaces !== 'holySite')) return false;
    if (tileDistance(site, tile) > 1) return false;
    const siteCity = site.cityId === undefined ? undefined : state.cities.find((candidate) => candidate.id === site.cityId);
    return siteCity?.religion === unit.religion;
  }) ? 5 : 0;
  const religiousCombatUnits = new Set(['missionary', 'apostle', 'inquisitor', 'guru']);
  const formationUnits = civ?.civics.includes('militaryTradition') && tile
    ? tileNeighbors(state, defending ? tile : getTile(state, defender.q, defender.r) ?? tile)
      .flatMap((neighbor) => unitsAt(state, neighbor.q, neighbor.r))
      .filter((other) => other.id !== unit.id && other.owner === unit.owner &&
        (isCombatUnit(other) || religiousCombatUnits.has(other.type))).length
    : 0;
  // Military Tradition gives religious combat the same +2 flanking/support
  // formation bonuses as unit combat. The attacking unit itself is included
  // among units adjacent to its target, so the first flanking unit is not a bonus.
  const formationBase = defending ? formationUnits * 2 : Math.max(0, formationUnits - 1) * 2;
  const formationBonus = formationBase *
    (civ?.civ === 'arabia' && civ.leaderVariantId === 'saladinSultan' ? 2 : 1);
  const woundedPenalty = Math.round((100 - unit.hp) / 10);
  return Math.max(1, base + debaterBonus + aztecLuxuryBonus + taxisBonus + arthashastraBonus + tagmaAuraBonus + territorialBonus + inquisitionBonus + grandInquisitorBonus + ibrahimHeadFalconerBonus + governmentBonus + religiousOrderBonus +
    guruAuraBonus + religiousAllianceBonus + holyGroundBonus + holyCityBonus + holySiteBonus + formationBonus + spanishReligiousBonus - woundedPenalty);
}

function civilizationMajorityReligion(state: GameState, civId: number): number | null {
  const cities = state.cities.filter((city) => city.owner === civId);
  if (!cities.length) return null;
  const counts = new Map<number, number>();
  for (const city of cities) {
    if (city.religion !== null) counts.set(city.religion, (counts.get(city.religion) ?? 0) + 1);
  }
  for (const [religionId, count] of counts) if (count > cities.length / 2) return religionId;
  return null;
}

/** Taxis and Warrior Monk Disciples must not double the same Religion's kill pressure. */
function duplicatesTaxisDisciplePressure(killer: Unit, civ: Civ): boolean {
  return civ.civ === 'byzantium' && civ.religion !== null && killer.type === 'warriorMonk' &&
    killer.promotions.includes('disciples') && killer.religion === civ.religion;
}

function awardByzantineTaxisUnitDefeat(state: GameState, killerOwner: number, defeatedOwner: number, q: number, r: number): void {
  const killerCiv = getCiv(state, killerOwner);
  const defeatedCiv = getCiv(state, defeatedOwner);
  if (killerCiv?.civ !== 'byzantium' || killerCiv.religion === null || killerCiv.religion === undefined ||
      defeatedOwner < 0 || !defeatedCiv?.alive) return;
  applyTheologicalCombatPressure(state, killerCiv.religion, undefined, q, r);
}

export function theologicalCombatPrediction(state: GameState, attacker: Unit, defender: Unit): {
  attackStrength: number;
  defenseStrength: number;
  estimatedDamage: number;
  estimatedRetaliation: number;
} {
  const attackStrength = theologicalCombatStrength(state, attacker, defender, false);
  const defenseStrength = theologicalCombatStrength(state, defender, attacker, true);
  return {
    attackStrength,
    defenseStrength,
    estimatedDamage: Math.round(damageFactor(attackStrength, defenseStrength)),
    estimatedRetaliation: Math.round(damageFactor(defenseStrength, attackStrength)),
  };
}

export function resolveTheologicalCombat(state: GameState, attacker: Unit, defender: Unit): CombatResult {
  if (!canTheologicalCombat(state, attacker, defender)) return { ok: false, reason: 'Cannot initiate theological combat against that unit.' };
  const rng = new RNG(state.rngState);
  const prediction = theologicalCombatPrediction(state, attacker, defender);
  const defenderDamage = Math.max(1, Math.min(defender.hp, Math.round(damageFactor(prediction.attackStrength, prediction.defenseStrength) * rollVariance(rng))));
  const attackerDamage = Math.max(0, Math.min(attacker.hp, Math.round(damageFactor(prediction.defenseStrength, prediction.attackStrength) * rollVariance(rng))));
  attacker.hp -= attackerDamage;
  defender.hp -= defenderDamage;
  attacker.hasAttacked = true;
  attacker.moves = 0;
  const attackerDefeated = attacker.hp <= 0;
  const defenderDefeated = defender.hp <= 0;
  if (attackerDefeated && (attacker.promotions.includes('martyr') || attacker.relicOnTheologicalDeath)) {
    const owner = getCiv(state, attacker.owner);
    if (owner) addRelic(state, owner);
  }
  if (defenderDefeated && (defender.promotions.includes('martyr') || defender.relicOnTheologicalDeath)) {
    const owner = getCiv(state, defender.owner);
    if (owner) addRelic(state, owner);
  }
  if (attackerDefeated) removeUnit(state, attacker, 'combat');
  if (defenderDefeated) removeUnit(state, defender, 'combat');
  if (attackerDefeated && !defenderDefeated) healAfterUnitKill(state, defender);
  if (defenderDefeated && !attackerDefeated) healAfterUnitKill(state, attacker);
  const battleQ = defender.q;
  const battleR = defender.r;
  if (attackerDefeated && defenderDefeated) {
    applyTheologicalCombatPressure(state, undefined, attacker.religion, battleQ, battleR);
    applyTheologicalCombatPressure(state, undefined, defender.religion, battleQ, battleR);
  } else if (attackerDefeated) {
    applyTheologicalCombatPressure(state, defender.religion, attacker.religion, battleQ, battleR);
  } else if (defenderDefeated) {
    applyTheologicalCombatPressure(state, attacker.religion, defender.religion, battleQ, battleR);
  }
  // Swift Hawk triggers on unit defeats, including theological combat. Use
  // the killer's combat tile; religious units do not advance after victory.
  if (defenderDefeated) applySwiftHawkLoyaltyLoss(state, attacker, defender);
  if (attackerDefeated) applySwiftHawkLoyaltyLoss(state, defender, attacker);
  const applyTaxisTheologicalKill = (killer: Unit, defeated: Unit, winningReligion: number | undefined) => {
    const killerCiv = getCiv(state, killer.owner);
    const defeatedCiv = getCiv(state, defeated.owner);
    if (killerCiv?.civ !== 'byzantium' || killerCiv.religion === null || killerCiv.religion === undefined ||
        defeated.owner < 0 || !defeatedCiv?.alive || winningReligion === killerCiv.religion) return;
    // The ordinary theological-combat pressure already supplied Taxis' +250
    // when this unit follows Byzantium's founded Religion. If the unit follows
    // a different Religion, Taxis spreads Byzantium's founded Religion too.
    applyTheologicalCombatPressure(state, killerCiv.religion, undefined, battleQ, battleR);
  };
  if (defenderDefeated) applyTaxisTheologicalKill(attacker, defender, attacker.religion);
  if (attackerDefeated) applyTaxisTheologicalKill(defender, attacker, defender.religion);
  state.rngState = rng.state;
  return { ok: true, attackerDamage, defenderDamage, killed: defenderDefeated };
}

function hasAdjacentUnitSupport(state: GameState, unit: Unit, supportType: string): boolean {
  const tile = getTile(state, unit.q, unit.r);
  return !!tile && state.units.some((other) => {
    if (other.owner !== unit.owner || other.type !== supportType) return false;
    const supportTile = getTile(state, other.q, other.r);
    return !!supportTile && tileDistance(tile, supportTile) <= 1;
  });
}

function hasAdjacentDroneSupport(state: GameState, unit: Unit): boolean {
  return hasAdjacentUnitSupport(state, unit, 'drone');
}

export function attackRange(state: GameState, unit: Unit, mode?: UnitAttackMode): number {
  const def = UNIT_BY_ID[unit.type];
  if (!def) return 0;
  if (mode === 'melee' && hasHybridMeleeRangedAttack(unit)) return 1;
  if (!def.rangedStrength && !def.bombardStrength) return 1;
  const isSiege = def.class === 'siege';
  const droneSupport = isSiege && hasAdjacentDroneSupport(state, unit);
  const balloonSupport = isSiege && hasAdjacentUnitSupport(state, unit, 'observationBalloon');
  const promotionRange = unit.promotions.reduce((bonus, id) => bonus + (PROMOTION_BY_ID[id]?.range ?? 0), 0);
  return (def.range ?? 2) + (droneSupport ? 1 : 0) + (balloonSupport ? 1 : 0) + promotionRange;
}

function blocksRangedSight(tile: NonNullable<ReturnType<typeof getTile>>): boolean {
  return tile.terrain === 'mountain' || !!tile.naturalWonder || tile.hills || tile.feature === 'forest' || tile.feature === 'rainforest';
}

/** Ranged fire can pass one ordinary blocker from elevated ground, but not a mountain or a hill covered by woods. */
function hasRangedLineOfSight(state: GameState, from: NonNullable<ReturnType<typeof getTile>>, to: NonNullable<ReturnType<typeof getTile>>, shooterOwner?: number): boolean {
  const distance = tileDistance(from, to);
  if (distance <= 1) return true;
  const shooterHasVantage = !!from.hills || shooterOwner !== undefined && (
    state.cities.some((city) => city.owner === shooterOwner && city.q === from.q && city.r === from.r) ||
    from.owner === shooterOwner && isDefensibleDistrict(from)
  );
  const lineIsClear = (line: Array<{ q: number; r: number }>) => {
    let blockers = 0;
    for (const point of line.slice(1, -1)) {
      const tile = getTile(state, point.q, point.r);
      if (!tile) continue;
      const woods = tile.feature === 'forest' || tile.feature === 'rainforest';
      if (!blocksRangedSight(tile)) continue;
      if (tile.terrain === 'mountain' || !!tile.naturalWonder || (tile.hills && woods)) return false;
      // Civ VI grants elevated shooters a view over one hill/wooded hex.
      blockers++;
      if (!shooterHasVantage || blockers > 1) return false;
    }
    return true;
  };
  return hexLines(from.q, from.r, to.q, to.r).some(lineIsClear);
}

/** GS ranged attacks with total Range 3+ can lob over terrain blockers. */
function rangedAttackHasLine(state: GameState, attacker: Unit, from: NonNullable<ReturnType<typeof getTile>>, to: NonNullable<ReturnType<typeof getTile>>, mode?: UnitAttackMode): boolean {
  return attackRange(state, attacker, mode) >= 3 ||
    hasRangedLineOfSight(state, from, to, attacker.owner);
}

function isCombatUnit(unit: Unit): boolean {
  const def = UNIT_BY_ID[unit.type];
  return !!def && !['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'greatPerson'].includes(def.class) &&
    ((def.strength ?? 0) > 0 || (def.rangedStrength ?? 0) > 0 || (def.bombardStrength ?? 0) > 0);
}

/** God of War also rewards military-unit kills from city and Encampment attacks. */
function awardGodOfWarFaith(state: GameState, ownerId: number, defeated: Unit, q: number, r: number): void {
  const civ = getCiv(state, ownerId);
  const def = UNIT_BY_ID[defeated.type];
  const tile = getTile(state, q, r);
  if (civ?.pantheon !== 'godOfWar' || !def || !isCombatUnit(defeated) || !(def.strength ?? 0) || !tile) return;
  const hasHolySiteInRange = state.tiles.some((site) => site.owner === ownerId && site.district?.complete && !site.district.pillaged &&
    (site.district.type === 'holySite' || DISTRICT_BY_ID[site.district.type]?.replaces === 'holySite') &&
    tileDistance(site, tile) <= 8);
  if (hasHolySiteInRange) {
    civ.faith += Math.round((def.strength ?? 0) * 0.5 * gameSpeedCostMultiplier(state.gameSpeed));
  }
}

const WINGED_HUSSAR_PINNED_STRENGTH_BONUS = 10;

/** Returns one of the three legal hexes behind a Winged Hussar's defender. */
function wingedHussarRetreatTile(state: GameState, attacker: Unit, defender: Unit): Tile | undefined {
  const direction = HEX_DIRS.findIndex((offset) => attacker.q + offset.q === defender.q && attacker.r + offset.r === defender.r);
  if (direction < 0) return undefined;
  for (const retreatDirection of [direction, (direction + 1) % 6, (direction + 5) % 6]) {
    const offset = HEX_DIRS[retreatDirection];
    const tile = getTile(state, defender.q + offset.q, defender.r + offset.r);
    if (tile && !unitOccupiesTile(state, defender, tile) && canEnterTile(state, defender, tile, true)) return tile;
  }
  return undefined;
}

function siegeCanFireAfterMove(unit: Unit, def: NonNullable<typeof UNIT_BY_ID[string]>): boolean {
  // Units explicitly marked as unable to move and attack (currently the
  // Hwacha) keep that restriction even if another effect increases Movement.
  if (def.cannotMoveAndAttack && unit.movedThisTurn) return false;
  if (def.canMoveAndAttack) return true;
  if (def.class !== 'siege' || !unit.movedThisTurn || unit.promotions.includes('expertCrew')) return true;
  return unit.maxMoves > def.movement;
}

function meleeHasMovementToAttack(state: GameState, attacker: Unit, from: NonNullable<ReturnType<typeof getTile>>, to: NonNullable<ReturnType<typeof getTile>>, allowCity = false, allowDefensibleDistrict = false, mode?: UnitAttackMode): boolean {
  if (attackUsesRanged(attacker, mode)) return true;
  const cost = tileMovementCost(state, attacker, from, to, {
    allowEnemyCity: allowCity,
    allowEnemyDefensibleDistrict: allowDefensibleDistrict,
    amphibiousAttack: attacker.promotions.includes('amphibious'),
  });
  return movementCostForTurnStep(attacker, cost) <= attacker.moves;
}

function isShelteredByCityOrEncampment(state: GameState, unit: Unit): boolean {
  if (state.cities.some((city) => city.owner === unit.owner && city.q === unit.q && city.r === unit.r)) return true;
  return state.tiles.some((tile) => tile.owner === unit.owner && tile.q === unit.q && tile.r === unit.r &&
    tile.district?.complete && (tile.district.type === 'encampment' || tile.district.type === 'oppidum' || tile.district.type === 'thanh'));
}

function canMakeExpertMarksmanFollowUp(unit: Unit): boolean {
  return unit.promotions.some((id) => PROMOTION_BY_ID[id]?.extraAttack) &&
    !unit.hasMovedThisTurn && (unit.attacksThisTurn ?? 0) === 1;
}

function canMakeMovementGatedFollowUp(unit: Unit): boolean {
  return (!!UNIT_BY_ID[unit.type]?.extraAttackIfMovementAllows ||
    unit.promotions.some((id) => PROMOTION_BY_ID[id]?.extraAttackIfMovementAllows)) &&
    (unit.attacksThisTurn ?? 0) === 1 && unit.moves > 0;
}

function canStartUnitAttack(unit: Unit): boolean {
  if (unit.hp <= 0) return false;
  if (unit.hasAttacked || unit.moves <= 0) return canMakeExpertMarksmanFollowUp(unit) || canMakeMovementGatedFollowUp(unit);
  return true;
}

function movementCostForAttack(state: GameState, unit: Unit, target: { q: number; r: number }, isCity: boolean, mode?: UnitAttackMode): number {
  const from = getTile(state, unit.q, unit.r);
  const to = getTile(state, target.q, target.r);
  if (!from || !to || attackUsesRanged(unit, mode)) return 0;
  if (hasQhapaqNanCombatAbility(state, unit) && usesQhapaqNanAttackPortal(state, from, to)) {
    return movementCostForTurnStep(unit, 2);
  }
  const cost = tileMovementCost(state, unit, from, to, {
    allowEnemyCity: isCity,
    amphibiousAttack: unit.promotions.includes('amphibious'),
  });
  return movementCostForTurnStep(unit, cost);
}

/** Only Inca land melee units can make the extra attack through Qhapaq Ñan. */
function hasQhapaqNanCombatAbility(state: GameState, unit: Unit): boolean {
  const civ = getCiv(state, unit.owner);
  const definition = civ && CIV_BY_ID[civ.civ];
  return !!definition && (definition.uniqueImprovement === 'qhapaqNan' ||
    !!definition.additionalUniqueImprovements?.includes('qhapaqNan'));
}

/** Inca's Qhapaq Ñan lets land melee units attack across a paired portal edge. */
export function canMeleeAttackThroughQhapaqNan(state: GameState, attacker: Unit, defender: Unit, mode?: UnitAttackMode): boolean {
  if (!hasQhapaqNanCombatAbility(state, attacker)) return false;
  const attackerDef = UNIT_BY_ID[attacker.type];
  const defenderDef = UNIT_BY_ID[defender.type];
  const from = getTile(state, attacker.q, attacker.r);
  const to = getTile(state, defender.q, defender.r);
  return !!from && !!to && !attackUsesRanged(attacker, mode) && attackerDef?.class === 'melee' && attackerDef.domain === 'land' &&
    defenderDef?.domain === 'land' && isCombatUnit(defender) && usesQhapaqNanAttackPortal(state, from, to);
}

function recordUnitAttack(state: GameState, unit: Unit, canMoveAfterAttack: boolean, target: { q: number; r: number }, isCity: boolean, mode?: UnitAttackMode): void {
  unit.attacksThisTurn = (unit.attacksThisTurn ?? 0) + 1;
  const hasExpertMarksmanFollowUp = unit.promotions.some((id) => PROMOTION_BY_ID[id]?.extraAttack) &&
    !unit.hasMovedThisTurn && unit.attacksThisTurn === 1;
  const eliteGuard = unit.promotions.some((id) => PROMOTION_BY_ID[id]?.moveAfterAttack);
  const movementGateCost = eliteGuard ? movementCostForAttack(state, unit, target, isCity, mode) : 1;
  const hasMovementGatedFollowUp = (!!UNIT_BY_ID[unit.type]?.extraAttackIfMovementAllows ||
    unit.promotions.some((id) => PROMOTION_BY_ID[id]?.extraAttackIfMovementAllows)) &&
    unit.attacksThisTurn === 1 && unit.moves > movementGateCost;
  const hasFollowUp = hasExpertMarksmanFollowUp || hasMovementGatedFollowUp;
  unit.hasAttacked = !hasFollowUp;
  // Attacking consumes the attack action, not the unit's movement flag. Keep
  // hasMovedThisTurn reserved for actual movement so Expert Marksman can fire
  // its follow-up shot when the unit stayed in place.
  if (eliteGuard) unit.moves = Math.max(0, unit.moves - movementCostForAttack(state, unit, target, isCity, mode));
  else if (unit.type === 'cossack' && canMoveAfterAttack) {
    // The Cossack keeps whatever Movement remains after paying the cost to
    // enter the battle tile; rough terrain and river crossings can cost more
    // than the flat one-point attack cost used by ranged move-after-attack units.
    unit.moves = Math.max(0, unit.moves - movementCostForAttack(state, unit, target, isCity, mode));
  } else if (hasMovementGatedFollowUp) unit.moves = Math.max(0, unit.moves - 1);
  else unit.moves = canMoveAfterAttack ? Math.max(0, unit.moves - 1) : 0;
  syncMovementEscortMovement(state);
}

export function canAttackUnit(state: GameState, attacker: Unit, defender: Unit, includeWarIntent = false, mode?: UnitAttackMode): boolean {
  if (!isCombatUnit(attacker)) return false;
  if (!attackModeIsValid(attacker, mode)) return false;
  const attackerDomain = UNIT_BY_ID[attacker.type]?.domain;
  const defenderDomain = UNIT_BY_ID[defender.type]?.domain;
  // Stationed aircraft cannot be attacked directly. Patrolling Fighters are
  // exposed to ranged fire and can be engaged in a Fighter dogfight.
  if (defenderDomain === 'air') {
    const attackerClass = UNIT_BY_ID[attacker.type]?.class;
    if (attackerDomain === 'air') {
      if (attackerClass !== 'airFighter' || !defender.airPatrolling) return false;
    } else if (!defender.airPatrolling || !attackUsesRanged(attacker, mode)) return false;
  }
  // Military units use Condemn Heretic on the same tile; a Missionary is not
  // an ordinary civilian capture or military-combat target.
  if (UNIT_BY_ID[defender.type]?.class === 'missionary') return false;
  if (attacker.owner === defender.owner) return false;
  // Civilians and support units are normally resolved by entering their
  // tile. Spec Ops can directly target Support units through an escort.
  const directSupportAttack = UNIT_BY_ID[attacker.type]?.canAttackSupportDirectly &&
    UNIT_BY_ID[defender.type]?.class === 'support';
  if (!isCombatUnit(defender) && !directSupportAttack) {
    if (attackUsesRanged(attacker, mode)) return false;
    if (unitsAt(state, defender.q, defender.r).some((unit) => unit.id !== defender.id &&
      unit.owner === defender.owner && isCombatUnit(unit))) return false;
  }
  if (isShelteredByCityOrEncampment(state, defender) && !defender.airPatrolling) return false;
  if (defender.hp <= 0 || !canStartUnitAttack(attacker)) return false;
  const attackerDef = UNIT_BY_ID[attacker.type];
  if (!attackerDef || !siegeCanFireAfterMove(attacker, attackerDef)) return false;
  if (attackerDef.class === 'airFighter' && defenderDomain !== 'air' &&
      unitsAt(state, defender.q, defender.r).some((unit) => unit.id !== attacker.id && unit.owner === defender.owner && unit.airPatrolling)) return false;
  if (attackerDef.bombardStrength && attacker.moves < 2) return false;
  const a = getTile(state, attacker.q, attacker.r);
  const b = getTile(state, defender.q, defender.r);
  if (!a || !b) return false;
  const traderOwner = getCiv(state, defender.owner);
  if (defender.type === 'trader' && traderOwner?.civ === 'phoenicia' && isWater(b) && state.units.some((unit) => {
    const biremeTile = getTile(state, unit.q, unit.r);
    return unit.owner === defender.owner && unit.type === 'bireme' && !!biremeTile && tileDistance(biremeTile, b) <= 4;
  })) return false;
  if (defender.type === 'trader' && traderOwner?.civ === 'mali' && !isWater(b) && state.units.some((unit) => {
    const cavalryTile = getTile(state, unit.q, unit.r);
    return unit.owner === traderOwner.id && unit.type === 'mandekaluCavalry' && !!cavalryTile && tileDistance(cavalryTile, b) <= 4;
  })) return false;
  if (defender.type === 'trader' && traderOwner && goldenAgeDedicationApplies(traderOwner, 'reformCoinage')) return false;
  if (defender.type === 'trader' && isWater(b) && traderOwner && state.civs.some((cityState) =>
    cityState.isCityState && cityState.civ === 'mogadishu' && hasSuzerainBonus(state, traderOwner.id, cityState.id))) return false;
  if (attackerDef.domain === 'land' && isWater(a) && attackUsesRanged(attacker, mode)) return false;
  if (attackerDef.domain === 'land' && isWater(a) && isWater(b)) return false;
  const attackingCiv = attacker.owner >= 0 ? getCiv(state, attacker.owner) : undefined;
  if (attackingCiv && !unitVisibleToCiv(state, defender, attackingCiv.id)) return false;
  const dist = tileDistance(a, b);
  const portalMeleeAttack = canMeleeAttackThroughQhapaqNan(state, attacker, defender, mode);
  if (dist > attackRange(state, attacker, mode) && !portalMeleeAttack) return false;
  if (dist === 0) return false;
  if (dist === 1 && !meleeHasMovementToAttack(state, attacker, a, b, false, false, mode)) return false;
  if (portalMeleeAttack && movementCostForTurnStep(attacker, 2) > attacker.moves) return false;
  if (attackerDef.domain !== 'air' && attackUsesRanged(attacker, mode) && !rangedAttackHasLine(state, attacker, a, b, mode)) return false;
  if (attacker.owner < 0 || defender.owner < 0) return attacker.owner !== defender.owner;
  const civ = getCiv(state, attacker.owner);
  if (!civ) return false;
  if (civ.diplomacy[defender.owner]?.war) return true;
  return includeWarIntent && canDeclareWar(state, attacker.owner, defender.owner).ok;
}

export function canAttackCity(state: GameState, attacker: Unit, city: City, includeWarIntent = false, mode?: UnitAttackMode): boolean {
  if (!isCombatUnit(attacker)) return false;
  if (!attackModeIsValid(attacker, mode)) return false;
  if (city.owner === attacker.owner) return false;
  if (!canStartUnitAttack(attacker)) return false;
  const attackerDef = UNIT_BY_ID[attacker.type];
  if (!attackerDef || !siegeCanFireAfterMove(attacker, attackerDef)) return false;
  if (attackerDef.bombardStrength && attacker.moves < 2) return false;
  const a = getTile(state, attacker.q, attacker.r);
  const b = getTile(state, city.q, city.r);
  if (!a || !b) return false;
  if (attackerDef.domain === 'land' && isWater(a) && attackUsesRanged(attacker, mode)) return false;
  const attackingCiv = attacker.owner >= 0 ? getCiv(state, attacker.owner) : undefined;
  if (attackingCiv && !attackingCiv.visible[tileKey(b.q, b.r)]) return false;
  if (tileDistance(a, b) > attackRange(state, attacker, mode)) return false;
  if (tileDistance(a, b) === 1 && !meleeHasMovementToAttack(state, attacker, a, b, true, false, mode)) return false;
  if (attackerDef.domain !== 'air' && attackUsesRanged(attacker, mode) && !rangedAttackHasLine(state, attacker, a, b, mode)) return false;
  if (city.owner === -2 || attacker.owner < 0) return true;
  const civ = getCiv(state, attacker.owner);
  if (civ?.diplomacy[city.owner]?.war) return true;
  return !!civ && includeWarIntent && canDeclareWar(state, attacker.owner, city.owner).ok;
}

function isDefensibleDistrict(tile: Tile): boolean {
  return !!tile.district?.complete && !tile.district.pillaged &&
    (tile.district.type === 'encampment' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'encampment' ||
      tile.district.type === 'oppidum');
}

export function canAttackDefensibleDistrict(state: GameState, attacker: Unit, tile: Tile, includeWarIntent = false, mode?: UnitAttackMode): boolean {
  if (!isCombatUnit(attacker) || !isDefensibleDistrict(tile) || tile.owner === undefined || tile.owner === attacker.owner ||
      !attackModeIsValid(attacker, mode) || ((tile.district?.hp ?? 100) <= 0 && attackUsesRanged(attacker, mode)) || !canStartUnitAttack(attacker)) return false;
  const attackerDef = UNIT_BY_ID[attacker.type];
  if (!attackerDef || !siegeCanFireAfterMove(attacker, attackerDef) || attackerDef.bombardStrength && attacker.moves < 2) return false;
  const from = getTile(state, attacker.q, attacker.r);
  if (!from) return false;
  const dist = tileDistance(from, tile);
  if (dist > attackRange(state, attacker, mode) || dist === 0) return false;
  if (dist === 1 && !meleeHasMovementToAttack(state, attacker, from, tile, false, true, mode)) return false;
  if (attackerDef.domain !== 'air' && attackUsesRanged(attacker, mode) && !rangedAttackHasLine(state, attacker, from, tile, mode)) return false;
  const civ = getCiv(state, attacker.owner);
  if (civ && !civ.visible[tileKey(tile.q, tile.r)]) return false;
  if (attacker.owner < 0 || tile.owner < 0) return attacker.owner !== tile.owner;
  if (civ?.diplomacy[tile.owner]?.war) return true;
  return includeWarIntent && !!civ && canDeclareWar(state, attacker.owner, tile.owner).ok;
}

function defensibleDistrictStrength(state: GameState, tile: Tile): number {
  const city = tile.cityId === undefined ? undefined : state.cities.find((entry) => entry.id === tile.cityId);
  if (!city) return 10;
  // Encampments use the parent city's defensive strength without either the
  // City Center garrison bonus or a bonus for a unit stationed in the district.
  const maxHp = 100;
  const hp = Math.max(0, Math.min(maxHp, tile.district?.hp ?? maxHp));
  const damagePenalty = Math.floor((maxHp - hp) / 10);
  return Math.max(0, cityDefenseStrength(state, city, false) - damagePenalty);
}

export function defensibleDistrictCombatPreview(state: GameState, attacker: Unit, tile: Tile, mode?: UnitAttackMode): {
  attackStrength: number; defenseStrength: number; districtDamage: number; wallDamage: number; retaliation: number;
  interceptionDamage: number;
} {
  const attackerDef = UNIT_BY_ID[attacker.type];
  if (!attackerDef) return { attackStrength: 1, defenseStrength: 1, districtDamage: 1, wallDamage: 0, retaliation: 0, interceptionDamage: 0 };
  const ranged = attackUsesRanged(attacker, mode);
  const civ = getCiv(state, attacker.owner);
  const mods = civ ? civMods(state, civ) : {};
  let attack = effectiveStrength(state, attacker, true, false, 'city', undefined, tile, mode);
  attack += attacker.promotions.reduce((sum, id) => sum + (PROMOTION_BY_ID[id]?.vsCity ?? 0), 0);
  attack += mods.vsCity ?? 0;
  attack += riverAttackPenalty(state, attacker, tile, mode);
  attack += amphibiousAttackPenalty(state, attacker, tile, mode);
  const defense = defensibleDistrictStrength(state, tile);
  const baseDamage = Math.round(damageFactor(attack, defense));
  const city = tile.cityId === undefined ? undefined : state.cities.find((entry) => entry.id === tile.cityId);
  const maxWallHp = city ? outerDefenseMaxHp(city) : 0;
  const wallHp = tile.district?.outerDefenseHp ?? (city ? outerDefenseHp(city) : 0);
  const interceptionDamage = attackerDef.domain === 'air' ? estimatedAirInterceptionDamage(state, attacker, tile) : 0;
  const interceptedBelowStrikeThreshold = attackerDef.class === 'airBomber' && attacker.hp - interceptionDamage < 50;
  const fighterDiverted = attackerDef.class === 'airFighter' && visibleFighterInterceptor(state, attacker, tile);
  if (interceptedBelowStrikeThreshold || fighterDiverted) {
    return { attackStrength: attack, defenseStrength: defense, districtDamage: 0, wallDamage: 0, retaliation: 0, interceptionDamage };
  }
  let wallDamage = 0;
  let districtDamage = baseDamage;
  if (wallHp > 0 && maxWallHp > 0 && city) {
    wallDamage = Math.min(wallHp, Math.round(baseDamage * cityWallDamagePercent(state, attacker, city, ranged)));
    districtDamage = cityHpDamageThroughWalls(baseDamage, wallHp, maxWallHp,
      groupedCitySiegeSupport(state, attacker, city).tower);
  }
  const retaliation = ranged ? 0 : Math.round(damageFactor(defense, attack));
  return { attackStrength: attack, defenseStrength: defense, districtDamage, wallDamage, retaliation, interceptionDamage };
}

export function resolveDefensibleDistrictCombat(state: GameState, attacker: Unit, tile: Tile, mode?: UnitAttackMode): CombatResult {
  if (!canAttackDefensibleDistrict(state, attacker, tile, false, mode)) return { ok: false, reason: 'Cannot attack that defensible district.' };
  const district = tile.district!;
  if (UNIT_BY_ID[attacker.type]?.domain === 'air') {
    attacker.airCombatThisTurn = true;
    attacker.airAttackedThisTurn = true;
  }
  const city = tile.cityId === undefined ? undefined : state.cities.find((entry) => entry.id === tile.cityId);
  if (!city) return { ok: false, reason: 'The district has no owning city.' };
  clearUnitFortification(attacker);
  const rng = new RNG(state.rngState);
  const interception = UNIT_BY_ID[attacker.type]?.domain === 'air'
    ? resolveAirInterception(state, attacker, tile, rng)
    : { damage: 0, interceptorUnitIds: [] };
  if (attacker.hp <= 0) {
    state.rngState = rng.state;
    return { ok: true, attackerDamage: interception.damage, interceptionDamage: interception.damage,
      interceptorUnitIds: interception.interceptorUnitIds, defenderDamage: 0 };
  }
  const failedAirStrike = interceptedAirStrikeFailure(state, attacker, tile, interception, rng);
  if (failedAirStrike) return failedAirStrike;
  const estimate = defensibleDistrictCombatPreview(state, attacker, tile, mode);
  const variance = rollVariance(rng);
  const baseDamage = Math.round(damageFactor(estimate.attackStrength, estimate.defenseStrength) * variance);
  const ranged = attackUsesRanged(attacker, mode);
  const maxWallHp = outerDefenseMaxHp(city);
  const wallHp = district.outerDefenseHp ?? outerDefenseHp(city);
  let wallDamage = 0;
  let districtDamage = baseDamage;
  if (wallHp > 0 && maxWallHp > 0) {
    wallDamage = Math.min(wallHp, Math.round(baseDamage * cityWallDamagePercent(state, attacker, city, ranged)));
    district.outerDefenseHp = Math.max(0, wallHp - wallDamage);
    if (wallDamage > 0) district.wallLastDamagedTurn = state.turn;
    districtDamage = cityHpDamageThroughWalls(baseDamage, wallHp, maxWallHp,
      groupedCitySiegeSupport(state, attacker, city).tower);
  }
  district.hp ??= 100;
  districtDamage = Math.min(district.hp, districtDamage);
  const retaliation = ranged ? 0 : Math.round(damageFactor(estimate.defenseStrength, estimate.attackStrength) * rollVariance(rng));
  district.hp = Math.max(0, district.hp - districtDamage);
  attacker.hp = Math.max(0, attacker.hp - retaliation);
  const conqueredByMelee = district.hp <= 0 && !ranged && attacker.hp > 0;
  recordWarWearinessCombat(state, attacker.owner, tile.owner!, tile, {
    attackerDied: attacker.hp <= 0,
    defenderDied: conqueredByMelee,
    cityCombat: true,
  });
  recordUnitAttack(state, attacker, !!UNIT_BY_ID[attacker.type]?.canMoveAfterAttack, tile, true, mode);
  let conquered = false;
  if (district.hp <= 0) {
    if (ranged) district.hp = 1;
    else if (attacker.hp <= 0) district.hp = 0;
    else {
      district.pillaged = true;
      district.outerDefenseHp = 0;
      state.units = state.units.filter((unit) => unit.owner !== tile.owner || unit.q !== tile.q || unit.r !== tile.r);
      attacker.q = tile.q;
      attacker.r = tile.r;
      attacker.hasMovedThisTurn = true;
      conquered = true;
    }
  }
  grantXp(state, attacker, conquered ? 10 : 3, true);
  if (attacker.hp <= 0) removeUnit(state, attacker, 'combat');
  state.rngState = rng.state;
  return { ok: true, attackerDamage: interception.damage + retaliation, ...(interception.damage ? { interceptionDamage: interception.damage,
    interceptorUnitIds: interception.interceptorUnitIds } : {}), defenderDamage: districtDamage + wallDamage, districtConquered: conquered };
}

export function attackTargets(state: GameState, unit: Unit, mode?: UnitAttackMode): { units: Unit[]; cities: City[]; districts: Tile[] } {
  const units: Unit[] = [];
  const cities: City[] = [];
  const districts: Tile[] = [];
  const a = getTile(state, unit.q, unit.r);
  if (!a) return { units, cities, districts };
  const range = attackRange(state, unit, mode);
  for (const other of state.units) {
    if (other.owner === unit.owner || other.hp <= 0) continue;
    const b = getTile(state, other.q, other.r);
    if (!b) continue;
    if (tileDistance(a, b) > range && !canMeleeAttackThroughQhapaqNan(state, unit, other, mode)) continue;
    if (canAttackUnit(state, unit, other, unit.owner === state.humanCiv, mode)) units.push(other);
  }
  for (const city of state.cities) {
    if (city.owner === unit.owner) continue;
    const b = getTile(state, city.q, city.r);
    if (!b) continue;
    if (tileDistance(a, b) > range) continue;
    if (canAttackCity(state, unit, city, unit.owner === state.humanCiv, mode)) cities.push(city);
  }
  for (const tile of state.tiles) {
    if (tile.owner === unit.owner || tileDistance(a, tile) > range || !isDefensibleDistrict(tile)) continue;
    if (canAttackDefensibleDistrict(state, unit, tile, unit.owner === state.humanCiv, mode)) districts.push(tile);
  }
  return { units, cities, districts };
}

/** Bomber targets that can be pillaged by an air mission instead of a combat strike. */
export function canAirPillageTile(state: GameState, unit: Unit, tile: Tile): boolean {
  const def = UNIT_BY_ID[unit.type];
  const civ = getCiv(state, unit.owner);
  if (def?.class !== 'airBomber' || !civ || unit.airPatrolling || unit.hp <= 0 || unit.moves <= 0 || unit.hasAttacked) return false;
  if (tile.owner === undefined || tile.owner === unit.owner) return false;
  const mayDeclareWar = unit.owner === state.humanCiv && tile.owner >= 0 && canDeclareWar(state, unit.owner, tile.owner).ok;
  if (!isAtWar(state, unit.owner, tile.owner) && !mayDeclareWar) return false;
  if (!civ.visible[tileKey(tile.q, tile.r)] || hexDistance(unit.q, unit.r, tile.q, tile.r) > attackRange(state, unit)) return false;
  if (unit.hp < 50 && !unit.promotions.includes('superfortress')) return false;
  if (state.units.some((other) => other.q === tile.q && other.r === tile.r && UNIT_BY_ID[other.type]?.domain === 'land')) return false;
  const improvement = tile.improvement ? IMPROVEMENT_BY_ID[tile.improvement] : undefined;
  const pillageableImprovement = !!improvement && !tile.improvementPillaged && improvement.pillageable !== false && improvement.pillageableByUnits !== false;
  const pillageableDistrict = !!tile.district?.complete && !tile.district.pillaged &&
    tile.district.buildings.some((id) => !(tile.district?.pillagedBuildings ?? []).includes(id));
  return pillageableImprovement || pillageableDistrict;
}

export function airPillageTargets(state: GameState, unit: Unit): Tile[] {
  if (UNIT_BY_ID[unit.type]?.class !== 'airBomber') return [];
  const range = attackRange(state, unit);
  return state.tiles.filter((tile) => hexDistance(unit.q, unit.r, tile.q, tile.r) <= range && canAirPillageTile(state, unit, tile));
}

/** Execute an air pillage mission. Aircraft receive no material pillage reward. */
export function resolveAirPillage(state: GameState, unit: Unit, tile: Tile): CombatResult {
  if (!canAirPillageTile(state, unit, tile)) return { ok: false, reason: 'Cannot pillage that tile by air.' };
  const rng = new RNG(state.rngState);
  const interception = resolveAirInterception(state, unit, tile, rng);
  if (unit.hp <= 0) {
    state.rngState = rng.state;
    return { ok: true, attackerDamage: interception.damage, interceptionDamage: interception.damage,
      interceptorUnitIds: interception.interceptorUnitIds };
  }
  unit.airCombatThisTurn = true;
  unit.airAttackedThisTurn = true;
  recordUnitAttack(state, unit, false, tile, false);
  const canPillageAfterInterception = unit.hp >= 50 || unit.promotions.includes('superfortress');
  if (canPillageAfterInterception && unit.hp > 0) {
    const district = tile.district;
    const building = district?.buildings
      .filter((id) => !(district.pillagedBuildings ?? []).includes(id))
      .sort((a, b) => (BUILDING_BY_ID[b]?.cost ?? 0) - (BUILDING_BY_ID[a]?.cost ?? 0))[0];
    if (building && district) district.pillagedBuildings = [...(district.pillagedBuildings ?? []), building];
    else if (tile.improvement && IMPROVEMENT_BY_ID[tile.improvement]?.pillageable !== false && IMPROVEMENT_BY_ID[tile.improvement]?.pillageableByUnits !== false) tile.improvementPillaged = true;
    const civ = getCiv(state, unit.owner);
    if (civ?.isHuman) state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: unit.owner,
      text: `Air strike pillaged ${building ? BUILDING_BY_ID[building]?.name ?? building : IMPROVEMENT_BY_ID[tile.improvement ?? '']?.name ?? 'the improvement'}; no material yields were collected.`,
      type: 'good', q: tile.q, r: tile.r,
    });
  } else if (unit.hp > 0 && getCiv(state, unit.owner)?.isHuman) {
    state.notifications.push({
      id: state.nextNotificationId++, turn: state.turn, civ: unit.owner,
      text: 'Air defenses damaged the Bomber below 50 HP; the target was not pillaged.',
      type: 'bad', q: tile.q, r: tile.r,
    });
  }
  if (unit.hp <= 0) removeUnit(state, unit, 'combat');
  state.rngState = rng.state;
  return { ok: true, attackerDamage: interception.damage, interceptionDamage: interception.damage,
    interceptorUnitIds: interception.interceptorUnitIds };
}

export function cityCanBombard(state: GameState, city: City): boolean {
  const maxStrikes = 1 + (hasGovernorPromotion(state, city.id, 'victor', 'embrasure') ? 1 : 0);
  const strikesUsed = city.cityAttackCount ?? (city.cityAttackUsed ? 1 : 0);
  return outerDefenseMaxHp(city) > 0 && outerDefenseHp(city) > 0 && strikesUsed < maxStrikes && city.hp > 0;
}

export function cityBombardTargets(state: GameState, city: City): Unit[] {
  if (!cityCanBombard(state, city)) return [];
  const from = getTile(state, city.q, city.r);
  if (!from) return [];
  return state.units.filter((unit) => {
    if (unit.owner === city.owner || unit.hp <= 0) return false;
    if (!unitVisibleToCiv(state, unit, city.owner)) return false;
    if (isShelteredByCityOrEncampment(state, unit)) return false;
    const target = getTile(state, unit.q, unit.r);
    if (!target || tileDistance(from, target) > 2 || !hasRangedLineOfSight(state, from, target, city.owner)) return false;
    if (city.owner < 0 || unit.owner < 0) return city.owner !== unit.owner;
    return !!getCiv(state, city.owner)?.diplomacy[unit.owner]?.war;
  });
}

function cityDefensiveDistrict(state: GameState, city: City, type: 'encampment' | 'oppidum'): NonNullable<ReturnType<typeof getTile>> | undefined {
  return state.tiles.find((tile) => tile.cityId === city.id && tile.owner === city.owner && tile.district?.complete &&
    !tile.district.pillaged && (type === 'oppidum'
      ? tile.district.type === 'oppidum'
      : tile.district.type === 'encampment' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'encampment'));
}

function defensiveDistrictCanBombard(state: GameState, city: City, type: 'encampment' | 'oppidum'): boolean {
  const tile = cityDefensiveDistrict(state, city, type);
  const maxStrikes = 1 + (hasGovernorPromotion(state, city.id, 'victor', 'embrasure') ? 1 : 0);
  const strikesUsed = tile?.district ? tile.district.bombardCount ?? (tile.district.bombardUsed ? 1 : 0) : 0;
  if (!tile?.district || outerDefenseMaxHp(city) <= 0 || city.hp <= 0 || strikesUsed >= maxStrikes) return false;
  return (tile.district.outerDefenseHp ?? outerDefenseMaxHp(city)) > 0;
}

export function encampmentCanBombard(state: GameState, city: City): boolean {
  return defensiveDistrictCanBombard(state, city, 'encampment');
}

export function oppidumCanBombard(state: GameState, city: City): boolean {
  return defensiveDistrictCanBombard(state, city, 'oppidum');
}

function defensiveDistrictBombardTargets(state: GameState, city: City, type: 'encampment' | 'oppidum'): Unit[] {
  if (!defensiveDistrictCanBombard(state, city, type)) return [];
  const from = cityDefensiveDistrict(state, city, type)!;
  return state.units.filter((unit) => {
    if (unit.owner === city.owner || unit.hp <= 0 || !unitVisibleToCiv(state, unit, city.owner)) return false;
    if (isShelteredByCityOrEncampment(state, unit)) return false;
    const target = getTile(state, unit.q, unit.r);
    if (!target || tileDistance(from, target) > 2 || !hasRangedLineOfSight(state, from, target, city.owner)) return false;
    if (city.owner < 0 || unit.owner < 0) return city.owner !== unit.owner;
    return !!getCiv(state, city.owner)?.diplomacy[unit.owner]?.war;
  });
}

export function encampmentBombardTargets(state: GameState, city: City): Unit[] {
  return defensiveDistrictBombardTargets(state, city, 'encampment');
}

export function oppidumBombardTargets(state: GameState, city: City): Unit[] {
  return defensiveDistrictBombardTargets(state, city, 'oppidum');
}

function resolveDefensiveDistrictBombard(state: GameState, city: City, target: Unit, type: 'encampment' | 'oppidum'): CombatResult {
  if (!defensiveDistrictBombardTargets(state, city, type).some((unit) => unit.id === target.id)) {
    return { ok: false, reason: `This ${type === 'oppidum' ? 'Oppidum' : 'Encampment'} cannot bombard that unit.` };
  }
  const district = cityDefensiveDistrict(state, city, type)!;
  const rng = new RNG(state.rngState);
  const attack = cityRangedStrength(state, city);
  const defense = effectiveStrength(state, target, false, true, 'unit', undefined, undefined, undefined, true) + target.promotions.reduce((bonus, id) => {
    const promotion = PROMOTION_BY_ID[id];
    return bonus + (promotion?.defenseVsRanged ?? 0) + (promotion?.defenseVsCityAttacks ?? 0);
  }, 0);
  const damage = Math.min(target.hp, Math.max(1, Math.round(damageFactor(attack, defense) * rollVariance(rng))));
  target.hp -= damage;
  const maxStrikes = 1 + (hasGovernorPromotion(state, city.id, 'victor', 'embrasure') ? 1 : 0);
  const strikesUsed = (district.district!.bombardCount ?? (district.district!.bombardUsed ? 1 : 0)) + 1;
  district.district!.bombardCount = strikesUsed;
  district.district!.bombardUsed = strikesUsed >= maxStrikes;
  const killed = target.hp <= 0;
  recordWarWearinessCombat(state, city.owner, target.owner, target, {
    defenderDied: killed && isCombatUnit(target),
    cityCombat: true,
  });
  if (killed) {
    awardGodOfWarFaith(state, city.owner, target, target.q, target.r);
    awardByzantineTaxisUnitDefeat(state, city.owner, target.owner, target.q, target.r);
    removeUnit(state, target, 'combat');
  }
  else if (UNIT_BY_ID[target.type]?.class !== 'support') grantXp(state, target, 2);
  state.rngState = rng.state;
  notifyCombatant(state, target.owner, `Your ${UNIT_BY_ID[target.type]?.name ?? target.type} was bombarded by ${type === 'oppidum' ? 'an Oppidum' : 'an Encampment'} in ${city.name}: ${damage} damage${killed ? ' · unit lost' : ` · ${Math.round(target.hp)} HP left`}.`, target.q, target.r);
  return { ok: true, attackerDamage: 0, defenderDamage: damage, killed };
}

export function resolveEncampmentBombard(state: GameState, city: City, target: Unit): CombatResult {
  return resolveDefensiveDistrictBombard(state, city, target, 'encampment');
}

export function resolveOppidumBombard(state: GameState, city: City, target: Unit): CombatResult {
  return resolveDefensiveDistrictBombard(state, city, target, 'oppidum');
}

export function resolveCityBombard(state: GameState, city: City, target: Unit): CombatResult {
  if (!cityBombardTargets(state, city).some((unit) => unit.id === target.id)) {
    return { ok: false, reason: 'This city cannot bombard that unit.' };
  }
  const rng = new RNG(state.rngState);
  const attack = cityRangedStrength(state, city);
  const defense = effectiveStrength(state, target, false, true, 'unit', undefined, undefined, undefined, true) + target.promotions.reduce((bonus, id) => {
    const promotion = PROMOTION_BY_ID[id];
    return bonus + (promotion?.defenseVsRanged ?? 0) + (promotion?.defenseVsCityAttacks ?? 0);
  }, 0);
  const damage = Math.min(target.hp, Math.max(1, Math.round(damageFactor(attack, defense) * rollVariance(rng))));
  target.hp -= damage;
  const maxStrikes = 1 + (hasGovernorPromotion(state, city.id, 'victor', 'embrasure') ? 1 : 0);
  const strikesUsed = (city.cityAttackCount ?? (city.cityAttackUsed ? 1 : 0)) + 1;
  city.cityAttackCount = strikesUsed;
  city.cityAttackUsed = strikesUsed >= maxStrikes;
  const killed = target.hp <= 0;
  recordWarWearinessCombat(state, city.owner, target.owner, target, {
    defenderDied: killed && isCombatUnit(target),
    cityCombat: true,
  });
  if (killed) {
    awardGodOfWarFaith(state, city.owner, target, target.q, target.r);
    awardByzantineTaxisUnitDefeat(state, city.owner, target.owner, target.q, target.r);
    removeUnit(state, target, 'combat');
  }
  else if (UNIT_BY_ID[target.type]?.class !== 'support') grantXp(state, target, 2);
  state.rngState = rng.state;
  notifyCombatant(state, target.owner, `Your ${UNIT_BY_ID[target.type]?.name ?? target.type} was bombarded by ${city.name}: ${damage} damage${killed ? ' · unit lost' : ` · ${Math.round(target.hp)} HP left`}.`, target.q, target.r);
  return { ok: true, attackerDamage: 0, defenderDamage: damage, killed };
}

function effectiveStrength(state: GameState, unit: Unit, attacking: boolean, isDefending: boolean, targetKind?: 'unit' | 'city', targetDomain?: Domain, combatTarget?: { id?: number; q: number; r: number; owner?: number }, mode?: UnitAttackMode, incomingRangedAttack = false, antiAirAttack = false, airDogfightStrength = false): number {
  const def = UNIT_BY_ID[unit.type];
  if (!def) return 1;
  const civ = getCiv(state, unit.owner);
  const opposingUnit = targetKind === 'unit' && combatTarget
    ? state.units.find((candidate) => combatTarget.id !== undefined
      ? candidate.id === combatTarget.id
      : candidate.q === combatTarget.q && candidate.r === combatTarget.r && candidate.owner === combatTarget.owner)
    : undefined;
  const opposingEra = opposingUnit ? UNIT_BY_ID[opposingUnit.type]?.era : undefined;
  const mods = civ ? civMods(state, civ) : {};
  const bombardAttack = !antiAirAttack && attacking && (def.bombardStrength ?? 0) > 0;
  const rangedAttack = !antiAirAttack && !airDogfightStrength && attacking && attackUsesRanged(unit, mode) && (def.rangedStrength ?? 0) > 0;
  // Ranged attacks use Ranged Strength. Combat Strength still applies as a
  // separate bonus, while terrain defense and fortification do not improve
  // the attacker's ranged firepower.
  let strength = (antiAirAttack ? def.antiAirStrength ?? 10 : airDogfightStrength ? def.strength ?? 10 : bombardAttack ? def.bombardStrength! : rangedAttack ? def.rangedStrength! : def.strength ?? 10)
    + (unit.type === 'nihang' && civ ?
      15 * ['barracks', 'armory', 'militaryAcademy'].filter((buildingId) => civ.flags[`nihangBuilding:${buildingId}`]).length : 0)
    + (mods.combat ?? 0) + governmentUnitCombatBonus(state, civ, def.class)
    + (unit.greatPersonCombatStrengthBonus ?? 0)
    + (unit.leaderCombatStrengthBonus ?? 0)
    + (attacking && targetKind === 'city' ? unit.greatPersonDistrictDefenseBonus ?? 0 : 0);
  if (attacking && civ?.leaderVariantId === 'juliusCaesar' && combatTarget?.owner === -1) strength += 5;
  // Sword of Persia applies to attacks against full-health units, never cities.
  if (attacking && targetKind === 'unit' && civ?.leaderVariantId === 'naderShah' && opposingUnit?.hp === 100) strength += 5;
  if (def.unusedMovementCombatBonus && unit.moves > 0) {
    // Carolean's Gå-På adds strength for each unused Movement point on either
    // attack or defense; the reference game rounds a remaining fraction up.
    strength += Math.ceil(unit.moves) * def.unusedMovementCombatBonus;
  }
  if (antiAirAttack && unit.type === 'giantDeathRobot' && civ && hasTech(civ, 'advancedAi')) strength += 100;
  if (civ?.civ === 'greece' && civ.leaderVariantId === 'gorgo') {
    strength += assignedPolicySlots(state, civ).filter((assignment) => assignment.policy?.slot === 'military').length;
  }
  const unitTile = getTile(state, unit.q, unit.r);
  if (civ?.civ === 'maori' && def.domain === 'land' && unitTile && isWater(unitTile)) strength += 5;
  if (attacking) strength += def.strengthWhenAttacking ?? 0;
  if (isDefending && opposingUnit) {
    strength += def.strengthPenaltyWhenDefendingAgainstClass?.[UNIT_BY_ID[opposingUnit.type]?.class ?? 'support'] ?? 0;
    if (def.antiAirStrength && UNIT_BY_ID[opposingUnit.type]?.domain === 'air') {
      strength += supportingAntiAirStrength(state, unit, unit);
    }
  }
  if (civ?.civ === 'byzantium' && civ.religion !== null) {
    strength += 3 * state.religions.filter((religion) =>
      state.cities.find((city) => city.id === religion.holyCity)?.religion === civ.religion,
    ).length;
  }
  if (attacking && targetKind === 'city' && def.districtAttackBonus) strength += def.districtAttackBonus;
  if (unit.type === 'hetairoi' && state.units.some((general) => general.owner === unit.owner && general.type === 'greatGeneral' &&
      general.hp > 0 && hexDistance(general.q, general.r, unit.q, unit.r) === 1)) strength += 5;
  if (unit.type === 'khevsur') {
    const combatTile = attacking && combatTarget ? getTile(state, combatTarget.q, combatTarget.r) : getTile(state, unit.q, unit.r);
    if (combatTile?.hills) strength += 7;
  }
  const targetCiv = combatTarget?.owner === undefined ? undefined : getCiv(state, combatTarget.owner);
  if (civ && targetCiv && !civ.isCityState && !targetCiv.isCityState) {
    if (targetKind === 'unit' && civ.civ === 'ottomans' && civ.leaderVariantId === 'suleimanMagnificent' &&
        !['golden', 'heroic'].includes(civ.age) && !['golden', 'heroic'].includes(targetCiv.age)) strength += 4;
  }
  strength += strategicCombatStrengthBonus(state, unit, targetCiv?.id, rangedAttack);
  if (unit.type === 'hoplite') {
    const unitTile = getTile(state, unit.q, unit.r);
    if (unitTile && tileNeighbors(state, unitTile).some((neighbor) =>
      unitsAt(state, neighbor.q, neighbor.r).some((adjacent) =>
        adjacent.id !== unit.id && adjacent.owner === unit.owner && adjacent.type === 'hoplite'))) {
      strength += 10;
    }
  }
  if (unit.type === 'llanero') {
    const unitTile = getTile(state, unit.q, unit.r);
    if (unitTile) strength += tileNeighbors(state, unitTile).flatMap((neighbor) => unitsAt(state, neighbor.q, neighbor.r))
      .filter((adjacent) => adjacent.id !== unit.id && adjacent.owner === unit.owner && adjacent.type === 'llanero').length * 2;
  }
  if (isDefending) strength += governmentUnitDefenseBonus(state, civ, def.domain);
  if (!attacking && unit.type === 'ngaoMbeba' && incomingRangedAttack) {
    strength += 10;
  }
  if (opposingEra && eraIndex(opposingEra) >= eraIndex('information') &&
      hasActivePolicy(civ, 'cyberWarfare') && unit.type !== 'warriorMonk') strength += 10;
  if (!antiAirAttack && attacking && !rangedAttack && !bombardAttack && hasActivePolicy(civ, 'twilightValor') &&
      ['melee', 'antiCavalry', 'cavalry', 'navalMelee', 'scout'].includes(def.class) &&
      !['warCart', 'warriorMonk', 'giantDeathRobot'].includes(unit.type)) strength += 5;
  if (civ && combatTarget?.owner !== undefined && combatTarget.owner !== civ.id && !getCiv(state, combatTarget.owner)?.isCityState) {
    const militaryAllianceCommonEnemy = gameHasExpansion(state, 'riseAndFall') && state.civs.some((ally) =>
      ally.id !== civ.id && ally.alive && !ally.isCityState &&
      (allianceAgreement(ally.diplomacy[civ.id], 'military')?.turns ?? 0) > 0 &&
      civ.diplomacy[combatTarget.owner!]?.war && ally.diplomacy[combatTarget.owner!]?.war);
    if (militaryAllianceCommonEnemy) strength += 5;
    if (gameHasExpansion(state, 'riseAndFall')) {
      const commonEnkiduEnemy = state.civs.some((ally) => {
        if (ally.id === civ.id || ally.isCityState || !ally.alive) return false;
        const alliance = civ.civ === 'sumeria'
          ? activeAllianceAgreements(civ.diplomacy[ally.id]).length > 0
          : ally.civ === 'sumeria' && activeAllianceAgreements(ally.diplomacy[civ.id]).length > 0;
        return alliance && civ.diplomacy[combatTarget.owner!]?.war && ally.diplomacy[combatTarget.owner!]?.war;
      });
      if (commonEnkiduEnemy) strength += 5;
    }
  }
  if (unit.type === 'nihang' && targetKind === 'unit' &&
      UNIT_BY_ID[opposingUnit?.type ?? '']?.class === 'antiCavalry') strength += 5;
  if (civ?.civ === 'hungary' && unit.leviedFrom !== undefined) strength += 5;
  if (civ?.civ === 'hungary' && unit.type === 'huszar') {
    strength += 3 * Object.values(civ.diplomacy).reduce((count, relation) => count + activeAllianceAgreements(relation).length, 0);
  }
  const protectedCityStateId = unit.leviedFrom ?? (civ?.isCityState ? civ.id : undefined);
  const foreignMinistryOwner = unit.leviedFrom !== undefined ? civ?.id :
    protectedCityStateId === undefined ? undefined : getSuzerain(state, protectedCityStateId);
  if (protectedCityStateId !== undefined && foreignMinistryOwner !== undefined && state.cities
    .filter((city) => city.owner === foreignMinistryOwner)
    .some((city) => cityBuildings(state, city).includes('foreignMinistry'))) {
    strength += BUILDING_BY_ID.foreignMinistry?.levyCombatStrength ?? 0;
  }
  if (unit.type === 'blackArmy') {
    const unitTile = getTile(state, unit.q, unit.r);
    if (unitTile) {
      strength += tileNeighbors(state, unitTile)
        .reduce((count, tile) => count + state.units.filter((other) => other.owner === unit.owner &&
          other.leviedFrom !== undefined && other.q === tile.q && other.r === tile.r).length * 3, 0);
    }
  }
  if (unit.type === 'nihang' && unit.promotions.includes('jangiKara') &&
      hasSuzerainBonus(state, unit.owner, state.civs.find((cityState) => cityState.isCityState && cityState.civ === 'lahore')?.id ?? -1)) {
    strength += 10;
  }
  const battleTile = isDefending
    ? getTile(state, unit.q, unit.r)
    : getTile(state, combatTarget?.q ?? unit.q, combatTarget?.r ?? unit.r);
  if (gameHasExpansion(state, 'riseAndFall') && unit.matterhornTraining && def.domain === 'land' &&
      unit.type !== 'warriorMonk' && battleTile?.hills) {
    strength += 3;
  }
  if (unit.type === 'digger' && battleTile) {
    if (tileNeighbors(state, battleTile).some((neighbor) => neighbor.terrain === 'coast')) strength += 10;
    if (battleTile.owner !== unit.owner) strength += 5;
  }
  const battleCity = battleTile?.cityId === undefined ? undefined : state.cities.find((city) => city.id === battleTile.cityId);
  if (battleCity && civ && battleCity.owner === civ.id && hasGovernorPromotion(state, battleCity.id, 'ibrahim', 'headFalconer')) strength += 5;
  if (attacking && civ?.civ === 'ottomans' && civ.leader === 'Suleiman' && !civ.leaderVariantId &&
      targetKind === 'city') {
    const ibrahim = civ.governors?.find((governor) => governor.id === 'ibrahim' && governor.promotions.includes('serasker'));
    const governorCity = ibrahim?.assignedCityId === undefined ? undefined : state.cities.find((city) => city.id === ibrahim.assignedCityId);
    if (ibrahim && governorCity && (ibrahim.establishmentTurnsRemaining ?? 0) <= 0 &&
        hexDistance(unit.q, unit.r, governorCity.q, governorCity.r) <= 10) strength += 10;
  }
  if (isDefending && battleCity?.owner === unit.owner && hasGovernorPromotion(state, battleCity.id, 'victor', 'garrisonCommander')) strength += 5;
  if (battleCity && battleCity.owner !== civ?.id && battleCity.religion !== null && civ &&
      receivesFounderBelief(state, civ, 'crusade', battleCity.religion)) strength += 10;
  if (battleCity && battleCity.owner === civ?.id && battleCity.religion !== null && civ &&
      receivesFounderBelief(state, civ, 'defenderOfTheFaith', battleCity.religion)) strength += 5;
  if (civ && hasActivePolicy(civ, 'theirFinestHour') && combatTarget &&
    !['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'support'].includes(def.class) &&
    !['giantDeathRobot', 'aircraftCarrier', 'warriorMonk'].includes(unit.type)) {
    const battleTile = getTile(state, combatTarget.q, combatTarget.r);
    if (battleTile && (battleTile.owner === civ.id || tileNeighbors(state, battleTile).some((neighbor) => neighbor.owner === civ.id))) {
      strength += 5;
    }
  }
  if (unit.type === 'conquistador' && state.units.some((other) => other.id !== unit.id &&
      other.owner === unit.owner &&
      UNIT_BY_ID[other.type]?.religiousStrength !== undefined &&
      hexDistance(unit.q, unit.r, other.q, other.r) <= 1)) strength += 10;
  if (civ && mods.vsDifferentReligion && combatTarget) {
    const opponentCiv = combatTarget.owner === undefined ? undefined : getCiv(state, combatTarget.owner);
    if (opponentCiv) {
      const ownReligion = civilizationMajorityReligion(state, civ.id);
      const opponentReligion = civilizationMajorityReligion(state, opponentCiv.id);
      if (ownReligion !== null && opponentReligion !== null && ownReligion !== opponentReligion) {
        strength += mods.vsDifferentReligion;
      }
    }
  }
  if (civ?.civ === 'vietnam') {
    if (battleTile && ['forest', 'rainforest', 'marsh'].includes(battleTile.feature ?? '')) {
      strength += battleTile.owner === civ.id ? 10 : 5;
    }
  }
  if (civ?.civ === 'maya') {
    const capital = state.cities.find((city) => city.owner === civ.id && city.isCapital);
    const capitalTile = capital ? getTile(state, capital.q, capital.r) : undefined;
    const unitTile = getTile(state, unit.q, unit.r);
    if (capitalTile && unitTile && tileDistance(unitTile, capitalTile) <= 6) strength += 5;
  }
  if (civ?.civ === 'ethiopia') {
    if (battleTile?.hills) strength += 4;
  }
  if (civ?.civ === 'mapuche' && combatTarget) {
    const rival = getCiv(state, combatTarget.owner ?? -1);
    if (combatTarget.owner === -2 || rival && (rival.age === 'golden' || rival.age === 'heroic')) strength += 10;
  }
  if (def.combatBonusVsUnits && targetKind === 'unit') strength += def.combatBonusVsUnits;
  if (rangedAttack && targetKind === 'unit' && def.woundedTargetRangedBonus && combatTarget) {
    const targetUnit = combatTarget.id !== undefined
      ? state.units.find((other) => other.id === combatTarget.id)
      : state.units.find((other) => other.owner === combatTarget.owner && other.q === combatTarget.q && other.r === combatTarget.r);
    if (targetUnit && targetUnit.hp < 100) strength += def.woundedTargetRangedBonus;
  }
  if (unit.type === 'highlander') {
    // Highlander gains its bonus from the battle tile: the defender's tile
    // when defending, or the target tile when attacking.
    if (battleTile?.hills || battleTile?.feature === 'forest') strength += 5;
  }
  if (unit.type === 'malonRaider') {
    const unitTile = getTile(state, unit.q, unit.r);
    if (unitTile && state.tiles.some((friendly) => friendly.owner === unit.owner && tileDistance(friendly, unitTile) <= 4)) strength += 5;
  }
  if (civ?.civ === 'gaul' && ['melee', 'antiCavalry', 'ranged'].includes(def.class)) {
    const unitTile = getTile(state, unit.q, unit.r);
    if (unitTile) strength += tileNeighbors(state, unitTile).reduce((bonus, neighbor) =>
      bonus + state.units.filter((other) => {
        if (other.id === unit.id || other.q !== neighbor.q || other.r !== neighbor.r) return false;
        const adjacentDef = UNIT_BY_ID[other.type];
        return !!adjacentDef && !!(adjacentDef.strength || adjacentDef.rangedStrength || adjacentDef.bombardStrength);
      }).length * 2, 0);
  }
  if (unit.type === 'gaesatae' && targetKind === 'unit' &&
      (UNIT_BY_ID[opposingUnit?.type ?? '']?.strength ?? 0) > (def.strength ?? 0)) strength += 10;
  else if (unit.type === 'gaesatae' && targetKind === 'city') strength += 5;
  if (civ?.civ === 'ottomans' && def.class === 'siege' && targetKind === 'city') strength += 5;
  if (civ?.civ === 'japan' && civ.leader === 'Hojo Tokimune') {
    const attacksOnTargetTile = attacking && def.domain === 'land' && !!combatTarget;
    const battleTile = getTile(state, attacksOnTargetTile ? combatTarget.q : unit.q,
      attacksOnTargetTile ? combatTarget.r : unit.r);
    const coastalBattle = battleTile && (def.domain === 'sea'
      ? battleTile.terrain === 'coast' || battleTile.terrain === 'lake'
      : def.domain === 'land' && tileNeighbors(state, battleTile).some((neighbor) => neighbor.terrain === 'coast'));
    if (coastalBattle) strength += 5;
  }
  if (attacking && civ?.civ === 'germany' && civ.leader === 'Frederick Barbarossa' && combatTarget) {
    if (combatTarget.owner !== undefined && getCiv(state, combatTarget.owner)?.isCityState) strength += 7;
  }
  if (civ?.civ === 'america' && civ.leader === 'Teddy Roosevelt' && civ.leaderVariantId !== 'teddyBullMoose') {
    const capital = state.cities.find((city) => city.owner === civ.id && city.isCapital);
    const homeContinent = capital ? getTile(state, capital.q, capital.r)?.continent : undefined;
    // Roosevelt Corollary depends on the continent occupied by this unit.
    // For ranged attacks the target can be on another continent; defenders
    // must likewise use their own tile rather than the attacker's tile.
    if (homeContinent !== undefined && unitTile?.continent === homeContinent) strength += 5;
  }
  if (def.id === 'roughRider' && battleTile?.hills) strength += 10;
  if (def.id === 'mountie' && battleTile) {
    const parks = new Map<number, Tile[]>();
    for (const parkTile of state.tiles) {
      if (parkTile.nationalParkId === undefined) continue;
      const tiles = parks.get(parkTile.nationalParkId) ?? [];
      tiles.push(parkTile);
      parks.set(parkTile.nationalParkId, tiles);
    }
    const nearbyParks = [...parks.values()].filter((park) => park.some((parkTile) =>
      tileDistance(battleTile, parkTile) <= 2));
    if (nearbyParks.length) strength += 5;
    if (nearbyParks.some((park) => park.some((parkTile) => parkTile.owner === unit.owner))) strength += 5;
  }
  if (attacking && civ) strength += aztecLuxuryAttackBonus(state, civ);
  if (attacking && civ?.civ === 'scythia' && scythianKillerOfCyrusEligible(unit) && targetKind === 'unit' && combatTarget) {
    // Use the exact combat target resolved above; units can share a tile.
    const defender = opposingUnit;
    if (defender && defender.hp < 100) strength += 5;
  }
  if (rangedAttack) strength += mods.rangedCombat ?? 0;
  if (rangedAttack && targetKind === 'city' && def.domain === 'land') strength -= 17;
  if (rangedAttack && targetKind === 'unit' && targetDomain === 'sea' && def.domain !== 'air') strength -= 17;
  if (bombardAttack && targetKind === 'unit' && targetDomain === 'land') strength -= 17;
  if (bombardAttack && def.class === 'siege' && hasAdjacentDroneSupport(state, unit)) strength += 5;
  const tile = getTile(state, unit.q, unit.r);
  if (tile?.hills && (def.cavalryRole === 'light' || def.cavalryRole === 'heavy') && civ &&
    state.civs.some((cityState) => cityState.isCityState && cityState.civ === 'preslav'
      && hasSuzerainBonus(state, civ.id, cityState.id))) strength += 5;
  if (def.id === 'redcoat' || def.id === 'gardeImperiale') {
    const capital = state.cities.find((city) => city.owner === unit.owner && city.isCapital);
    const capitalTile = capital ? getTile(state, capital.q, capital.r) : undefined;
    if (capitalTile && battleTile && ((def.id === 'redcoat' && battleTile.continent !== capitalTile.continent) ||
      (def.id === 'gardeImperiale' && battleTile.continent === capitalTile.continent))) strength += 10;
  }
  if (def.id === 'uBoat' && tile?.terrain === 'ocean') strength += 10;
  // The source ability's UNIT_IN_OWNER_TERRITORY / UNIT_ADJACENT_TO_OWNER_TERRITORY
  // requirements evaluate the Cossack's plot, including on attacks. Do not use
  // the target's plot for offensive combat strength.
  if (def.id === 'cossack' && civ && tile &&
      (tile.owner === civ.id || tileNeighbors(state, tile).some((neighbor) => neighbor.owner === civ.id))) strength += 5;
  // Terrain defenses apply only while defending. Attacking units do not gain
  // the hill/feature defense bonus from the hex they fire or charge from.
  if (tile && isDefending && !rangedAttack) {
    if (def.domain === 'land' && isWater(tile)) strength = embarkedDefenseStrength(state, unit);
  }
  if (tile && isDefending && !rangedAttack && def.domain !== 'air' && !(def.domain === 'land' && isWater(tile))) {
    if (tile.hills) strength += 3;
    if (tile.feature === 'forest' || tile.feature === 'rainforest') strength += 3;
    if (tile.feature === 'marsh') strength -= 2;
    if (gameHasExpansion(state, 'gatheringStorm') && tile.feature === 'geothermalFissure') strength -= 2;
  }
  strength -= maoriToaAdjacencyPenalty(state, unit);
  if (tile?.wonder === 'alhambra' && isDefending) strength += 4;
  const defensiveImprovement = hasActiveDefensiveImprovement(tile);
  if (defensiveImprovement && isDefending) strength += 4;
  if (isDefending && tile && (tile.hills || ['forest', 'rainforest', 'marsh'].includes(tile.feature ?? ''))) {
    strength += unit.promotions.reduce((bonus, id) => bonus + (PROMOTION_BY_ID[id]?.defenseInRoughTerrain ?? 0), 0);
  }
  if (isDefending) {
    if (unit.fortified > 0) strength += Math.min(6, unit.fortifyTurns * 3);
    // Anti-cavalry bonus against cavalry.
    if (def.class === 'antiCavalry') strength += 0; // applied in resolve
  }
  const cityCenter = !!tile && state.cities.some((city) => city.q === tile.q && city.r === tile.r);
  const targetTile = combatTarget ? getTile(state, combatTarget.q, combatTarget.r) : undefined;
  const targetIsDistrict = !!targetTile?.district || !!targetTile &&
    state.cities.some((city) => city.q === targetTile.q && city.r === targetTile.r);
  for (const p of unit.promotions) {
    const promo = PROMOTION_BY_ID[p];
    if (!promo) continue;
    if (attacking && promo.strength) strength += promo.strength;
    if (isDefending && promo.strengthOnDefense) strength += promo.strengthOnDefense;
    if (promo.strengthWhenFightingInDistrict &&
      (attacking && targetIsDistrict || isDefending && (cityCenter || !!tile?.district))) {
      strength += promo.strengthWhenFightingInDistrict;
    }
    if (promo.strengthInDefensivePosition && (cityCenter || tile?.district || defensiveImprovement)) {
      strength += promo.strengthInDefensivePosition;
    }
    if (rangedAttack && targetKind === 'unit' && targetDomain) {
      strength += promo.rangedStrengthVsDomain?.[targetDomain] ?? 0;
    }
    if (bombardAttack && targetKind === 'unit' && targetDomain) {
      strength += promo.bombardStrengthVsDomain?.[targetDomain] ?? 0;
    }
    if (rangedAttack && promo.rangedStrength) strength += promo.rangedStrength;
    if (bombardAttack && promo.bombardStrength) strength += promo.bombardStrength;
    if (isDefending && (promo.defense ?? promo.strength)) strength += promo.defense ?? promo.strength ?? 0;
    if (attacking && promo.vsCity) strength += 0;
  }
  strength -= woundedUnitCombatStrengthPenalty(state, unit);
  if (civ && !civ.isCityState) {
    const difficulty = DIFFICULTY_BY_ID[state.difficulty];
    strength += civ.isHuman ? difficulty?.playerCombat ?? 0 : difficulty?.aiCombat ?? 0;
  }
  strength += greatPersonAuraCombatStrength(state, unit);
  if (unitTile && def.strength && def.domain === 'land' && def.class !== 'support' && state.units.some((other) => {
    if (other.id === unit.id || other.owner !== unit.owner || other.type !== 'tagma' || other.hp <= 0) return false;
    const otherTile = getTile(state, other.q, other.r);
    return !!otherTile && tileDistance(unitTile, otherTile) <= 1;
  })) strength += 4;
  if (civ) strength -= resourceShortagePenalty(civ, def);
  if ((unit.formationSize ?? 1) > 1 && unit.promotions.includes('convoy')) strength += 10;
  strength += formationCombatBonus(state, unit);
  const adjacentEnemyVarus = state.units.filter((candidate) => candidate.type === 'varu' &&
    candidate.owner !== unit.owner && hexDistance(unit.q, unit.r, candidate.q, candidate.r) === 1 &&
    isAtWar(state, unit.owner, candidate.owner)).length;
  if (adjacentEnemyVarus) {
    // Gathering Storm removed Varu debuff stacking; Base and Rise & Fall retain it.
    const debuff = 5 * (gameHasExpansion(state, 'gatheringStorm') ? 1 : adjacentEnemyVarus);
    const embarkedOnWater = def.domain === 'land' && !!unitTile && isWater(unitTile);
    // The aura cannot push an embarked land unit below the era's embarked
    // Strength. Apply after the normal water-defense override so it is not lost.
    strength = embarkedOnWater
      ? Math.max(embarkedDefenseStrength(state, unit), strength - debuff)
      : strength - debuff;
  }
  return Math.max(1, strength);
}

/** Capture effects use base unit strengths: ±20 strength difference maps to 100%/0%. */
export function unitCaptureChance(attacker: Unit, defender: Unit, state?: GameState): number {
  const attackerDef = UNIT_BY_ID[attacker.type];
  const defenderDef = UNIT_BY_ID[defender.type];
  if (defender.owner === -1) return 0;
  if (attacker.type === 'seaDog') {
    if (defenderDef?.domain !== 'sea' || defenderDef.class === 'support') return 0;
    const attackerStrength = attackerDef?.rangedStrength ?? 0;
    const defenderStrength = defenderDef?.strength ?? 0;
    return Math.max(0, Math.min(100, 50 + (attackerStrength - defenderStrength) * 2.5));
  }
  const attackerCiv = state ? getCiv(state, attacker.owner) : undefined;
  if (attackerCiv?.civ === 'mongolia' && attackerCiv.leader === 'Genghis Khan' &&
      receivesMongolHordeStrength(attackerDef) && isMongolCavalryCaptureClass(defenderDef)) {
    const attackerStrength = Math.max(attackerDef?.strength ?? 0, attackerDef?.rangedStrength ?? 0);
    const defenderStrength = defenderDef?.strength ?? 0;
    return Math.max(0, Math.min(100, 50 + (attackerStrength - defenderStrength) * 2.5));
  }
  if (attacker.type !== 'eagleWarrior') return 0;
  // Eagle Warriors capture military units, not civilian, religious, or support units.
  // Air units cannot be attacked by this land melee unit, but keep them out of this
  // conversion path if another combat route ever supplies one here.
  if (!defenderDef || ![
    'melee', 'ranged', 'antiCavalry', 'cavalry', 'siege',
    'navalMelee', 'navalRanged', 'navalRaider', 'carrier', 'scout',
  ].includes(defenderDef.class)) return 0;
  const attackerStrength = attackerDef?.strength ?? 0;
  const defenderStrength = defenderDef?.strength ?? 0;
  return Math.max(0, Math.min(100, 50 + (attackerStrength - defenderStrength) * 2.5));
}

function applyUnitClassCombatBonuses(state: GameState, unit: Unit, opponent: Unit, strength: number, defending = false): number {
  const def = UNIT_BY_ID[unit.type];
  const opponentClass = UNIT_BY_ID[opponent.type]?.class;
  const opponentRole = UNIT_BY_ID[opponent.type]?.cavalryRole;
  if (!def || !opponentClass) return strength;
  strength += def.combatBonusVsUnitClasses?.[opponentClass] ?? 0;
  if (opponentClass === 'cavalry' && opponentRole) strength += def.combatBonusVsCavalryRoles?.[opponentRole] ?? 0;
  const civ = getCiv(state, unit.owner);
  if (opponent.owner === -1 && civ) strength += civMods(state, civ).vsBarbarians ?? 0;
  if (def.class === 'melee' && opponentClass === 'antiCavalry') strength += 5;
  if (def.class === 'antiCavalry' && opponentClass === 'cavalry' &&
      !UNIT_BY_ID[opponent.type]?.ignoresAntiCavalryBonus) strength += 10;
  for (const id of unit.promotions) {
    const promo = PROMOTION_BY_ID[id];
    strength += promo?.strengthVsClass?.[opponentClass] ?? 0;
    if (opponentClass !== 'cavalry') strength += promo?.strengthVsNonCavalryUnits ?? 0;
    if (UNIT_BY_ID[opponent.type]?.domain) strength += promo?.strengthVsDomain?.[UNIT_BY_ID[opponent.type].domain] ?? 0;
    if (defending && UNIT_BY_ID[opponent.type]?.domain) {
      strength += promo?.defenseVsDomain?.[UNIT_BY_ID[opponent.type].domain] ?? 0;
    }
    if (opponentRole) strength += promo?.strengthVsCavalryRole?.[opponentRole] ?? 0;
    if (defending) strength += promo?.defenseVsClass?.[opponentClass] ?? 0;
    if (defending) strength += promo?.defenseVsUnitTypes?.[opponent.type] ?? 0;
    if (defending && opponentRole) strength += promo?.defenseVsCavalryRole?.[opponentRole] ?? 0;
    if (!defending) strength += promo?.attackStrengthVsClass?.[opponentClass] ?? 0;
    if (!defending && opponent.fortified > 0) strength += promo?.attackStrengthVsFortified ?? 0;
    if (opponent.hp < 100) strength += promo?.strengthVsDamagedUnit ?? 0;
    if (defending && promo?.defenseVsRanged && (UNIT_BY_ID[opponent.type]?.rangedStrength ?? 0) > 0) {
      strength += promo.defenseVsRanged;
    }
  }
  if (opponentClass === 'cavalry' && def.class !== 'antiCavalry') {
    const tile = getTile(state, unit.q, unit.r);
    if (tile) {
      const protectedByHoldTheLine = tileNeighbors(state, tile).flatMap((neighbor) => unitsAt(state, neighbor.q, neighbor.r))
        .some((support) => support.owner === unit.owner && UNIT_BY_ID[support.type]?.class === 'antiCavalry' &&
          support.promotions.includes('holdTheLine'));
      if (protectedByHoldTheLine) strength += 10;
    }
  }
  return strength;
}

function airInterceptorCandidates(state: GameState, aircraft: Unit, target: { q: number; r: number }, onlyVisible = false): Unit[] {
  if (UNIT_BY_ID[aircraft.type]?.domain !== 'air') return [];
  const candidates = state.units.filter((unit) => {
    if (unit.id === aircraft.id || unit.owner === aircraft.owner || unit.hp <= 0) return false;
    const def = UNIT_BY_ID[unit.type];
    const groundAirDefense = !!def?.antiAirStrength && def.antiAirStrength > 0;
    const fighterPatrol = def?.class === 'airFighter' && unit.airPatrolling;
    if (!groundAirDefense && !fighterPatrol) return false;
    if (groundAirDefense && unit.airInterceptedThisTurn) return false;
    if (!isAtWar(state, unit.owner, aircraft.owner)) return false;
    if (onlyVisible && !unitVisibleToCiv(state, unit, aircraft.owner)) return false;
    const radius = groundAirDefense ? (def?.antiAirRange ?? 1) : 1;
    return hexDistance(unit.q, unit.r, target.q, target.r) <= radius;
  });
  const ground = candidates.filter((unit) => !!UNIT_BY_ID[unit.type]?.antiAirStrength)
    .sort((a, b) => interceptionCombatStrength(state, b, aircraft, false, target) - interceptionCombatStrength(state, a, aircraft, false, target) || a.id - b.id);
  const fighters = candidates.filter((unit) => UNIT_BY_ID[unit.type]?.class === 'airFighter')
    .sort((a, b) => interceptionCombatStrength(state, b, aircraft, true, target) - interceptionCombatStrength(state, a, aircraft, true, target) || a.id - b.id);
  // Civ VI selects only the strongest interceptor from each category.
  const mainFighter = fighters[0];
  return [...ground.slice(0, 1), ...(mainFighter ? [mainFighter] : [])];
}

function interceptionCombatStrength(state: GameState, interceptor: Unit, aircraft: Unit, airInterception: boolean, target: { q: number; r: number }): number {
  const airFighter = UNIT_BY_ID[interceptor.type]?.class === 'airFighter';
  const strength = effectiveStrength(state, interceptor, true, false, 'unit', 'air', aircraft, undefined,
    false, !airFighter, airFighter);
  return strength + (airInterception
    ? supportingPatrolStrength(state, interceptor, aircraft, target)
    : supportingAntiAirStrength(state, interceptor, target));
}

function supportingAntiAirStrength(state: GameState, interceptor: Unit, target: { q: number; r: number }): number {
  return state.units.filter((unit) => unit.id !== interceptor.id && unit.owner === interceptor.owner && unit.hp > 0 &&
    !!UNIT_BY_ID[unit.type]?.antiAirStrength && (unit.q !== target.q || unit.r !== target.r) &&
    hexDistance(unit.q, unit.r, target.q, target.r) <= 1).length * 5;
}

function supportingPatrolStrength(state: GameState, interceptor: Unit, aircraft: Unit, target: { q: number; r: number }): number {
  return state.units.filter((unit) => unit.id !== interceptor.id && unit.owner === interceptor.owner && unit.airPatrolling &&
    UNIT_BY_ID[unit.type]?.class === 'airFighter' && unit.hp > 0 &&
    (unit.q !== target.q || unit.r !== target.r) &&
    hexDistance(unit.q, unit.r, target.q, target.r) <= 1 && isAtWar(state, unit.owner, aircraft.owner)).length * 5;
}

function estimatedAirInterceptionDamage(state: GameState, aircraft: Unit, target: { q: number; r: number }): number {
  let remainingHp = aircraft.hp;
  for (const interceptor of airInterceptorCandidates(state, aircraft, target, true)) {
    if (remainingHp <= 0) break;
    const airFighterInterceptor = UNIT_BY_ID[interceptor.type]?.class === 'airFighter';
    const airDogfight = airFighterInterceptor && UNIT_BY_ID[aircraft.type]?.class === 'airFighter';
    const attackStrength = interceptionCombatStrength(state, interceptor, aircraft, airFighterInterceptor, target);
    const defenseStrength = effectiveStrength(state, aircraft, false, true, 'unit', UNIT_BY_ID[interceptor.type]?.domain,
      interceptor, undefined, true, false, airDogfight) + (airFighterInterceptor
      ? supportingPatrolStrength(state, aircraft, interceptor, target)
      : 0);
    const attack = applyUnitClassCombatBonuses(state, interceptor, aircraft, attackStrength);
    const defense = applyUnitClassCombatBonuses(state, aircraft, interceptor, defenseStrength, true);
    remainingHp -= Math.max(1, Math.min(remainingHp, Math.round(damageFactor(attack, defense))));
  }
  return aircraft.hp - Math.max(0, remainingHp);
}

function visibleFighterInterceptor(state: GameState, aircraft: Unit, target: { q: number; r: number }): boolean {
  return airInterceptorCandidates(state, aircraft, target, true).some((unit) => UNIT_BY_ID[unit.type]?.class === 'airFighter');
}

/** Resolve automatic ground/naval Anti-Air cover before the air strike itself. */
function resolveAirInterception(state: GameState, aircraft: Unit, target: { q: number; r: number }, rng: RNG): {
  damage: number; interceptorUnitIds: number[]; fighterDamage: number; fighterIntercepted: boolean;
} {
  const candidates = airInterceptorCandidates(state, aircraft, target);
  let totalDamage = 0;
  let totalFighterDamage = 0;
  let fighterIntercepted = false;
  const interceptorUnitIds: number[] = [];
  for (const interceptor of candidates) {
    if (aircraft.hp <= 0) break;
    aircraft.airCombatThisTurn = true;
    interceptor.airCombatThisTurn = true;
    if (UNIT_BY_ID[interceptor.type]?.antiAirStrength) interceptor.airInterceptedThisTurn = true;
    const airFighterInterceptor = UNIT_BY_ID[interceptor.type]?.class === 'airFighter';
    const airDogfight = airFighterInterceptor && UNIT_BY_ID[aircraft.type]?.class === 'airFighter';
    const attackStrength = interceptionCombatStrength(state, interceptor, aircraft, airFighterInterceptor, target);
    const defenseStrength = effectiveStrength(state, aircraft, false, true, 'unit', UNIT_BY_ID[interceptor.type]?.domain,
      interceptor, undefined, true, false, airDogfight) + (airFighterInterceptor
      ? supportingPatrolStrength(state, aircraft, interceptor, target)
      : 0);
    const attack = applyUnitClassCombatBonuses(state, interceptor, aircraft, attackStrength);
    const defense = applyUnitClassCombatBonuses(state, aircraft, interceptor, defenseStrength, true);
    const damage = Math.max(1, Math.min(aircraft.hp, Math.round(damageFactor(attack, defense) * rollVariance(rng))));
    aircraft.hp -= damage;
    totalDamage += damage;
    interceptorUnitIds.push(interceptor.id);
    const fighterDogfight = UNIT_BY_ID[aircraft.type]?.class === 'airFighter' && UNIT_BY_ID[interceptor.type]?.class === 'airFighter';
    if (fighterDogfight) fighterIntercepted = true;
    if (fighterDogfight && aircraft.hp > 0 && interceptor.hp > 0) {
      const counterAttack = effectiveStrength(state, aircraft, true, false, 'unit', 'air', interceptor, undefined, false, false, true) +
        supportingPatrolStrength(state, aircraft, interceptor, target);
      const counterDefense = effectiveStrength(state, interceptor, false, true, 'unit', 'air', aircraft, undefined, true, false, true) +
        supportingPatrolStrength(state, interceptor, aircraft, target);
      const counterStrength = applyUnitClassCombatBonuses(state, aircraft, interceptor, counterAttack);
      const defenseStrength = applyUnitClassCombatBonuses(state, interceptor, aircraft, counterDefense, true);
      const counterDamage = Math.max(1, Math.min(interceptor.hp, Math.round(damageFactor(counterStrength, defenseStrength) * rollVariance(rng))));
      interceptor.hp -= counterDamage;
      totalFighterDamage += counterDamage;
      recordWarWearinessCombat(state, aircraft.owner, interceptor.owner, getTile(state, target.q, target.r) ?? target, {
        attackerDied: interceptor.hp <= 0,
      });
      if (interceptor.hp <= 0) {
        removeUnit(state, interceptor, 'combat');
        awardAirCombatKillEffects(state, aircraft, interceptor, target.q, target.r);
        if (aircraft.hp > 0) healAfterUnitKill(state, aircraft);
      }
    }
    recordWarWearinessCombat(state, interceptor.owner, aircraft.owner, getTile(state, target.q, target.r) ?? target, {
      attackerDied: aircraft.hp <= 0,
    });
    if (aircraft.hp <= 0) {
      removeUnit(state, aircraft, 'combat');
      awardAirCombatKillEffects(state, interceptor, aircraft, target.q, target.r);
      if (interceptor.hp > 0) healAfterUnitKill(state, interceptor);
    }
    // Air interceptions and fighter dogfights are combat engagements too.
    // Award ordinary combat XP to each survivor; this also applies unit XP
    // bonuses such as the P-51's +50% Combat XP. Neither participant initiated
    // this interception engagement, so it does not grant the initiator bonus.
    const interceptorXp = interceptor.hp > 0
      ? grantXp(state, interceptor, unitCombatExperience(state, interceptor, aircraft, true, false, aircraft.hp <= 0))
      : 0;
    const aircraftXp = aircraft.hp > 0
      ? grantXp(state, aircraft, unitCombatExperience(state, aircraft, interceptor, true, false, interceptor.hp <= 0))
      : 0;
    shareEnkiduCombatExperience(state, interceptor, aircraft.owner, interceptorXp);
    shareEnkiduCombatExperience(state, aircraft, interceptor.owner, aircraftXp);
  }
  return { damage: totalDamage, interceptorUnitIds, fighterDamage: totalFighterDamage, fighterIntercepted };
}

function interceptedAirStrikeFailure(state: GameState, aircraft: Unit, target: { q: number; r: number },
  interception: { damage: number; interceptorUnitIds: number[]; fighterDamage?: number; fighterIntercepted?: boolean }, rng: RNG): CombatResult | null {
  const aircraftClass = UNIT_BY_ID[aircraft.type]?.class;
  const interceptedByFighter = aircraftClass === 'airFighter' && interception.fighterIntercepted === true;
  const bomberFailsThreshold = aircraftClass === 'airBomber' && aircraft.hp < 50;
  if ((!interceptedByFighter && !bomberFailsThreshold) || aircraft.hp <= 0) return null;
  aircraft.attacksThisTurn = (aircraft.attacksThisTurn ?? 0) + 1;
  aircraft.hasAttacked = true;
  aircraft.moves = 0;
  aircraft.hasMovedThisTurn = true;
  aircraft.movedThisTurn = true;
  delete aircraft.destination;
  delete aircraft.automation;
  syncMovementEscortMovement(state);
  state.rngState = rng.state;
  return { ok: true, attackerDamage: interception.damage, interceptionDamage: interception.damage,
    interceptorUnitIds: interception.interceptorUnitIds, defenderDamage: interceptedByFighter ? interception.fighterDamage ?? 0 : 0 };
}

function usesMeleeCombat(unit: Unit, mode?: UnitAttackMode): boolean {
  const def = UNIT_BY_ID[unit.type];
  if (!def || !isCombatUnit(unit)) return false;
  // Immortals are Melee-class units with a selectable ranged attack. An
  // unspecified mode is retained for adjacent-unit class checks; attack
  // callers normalize their omitted mode to the default ranged shot below.
  if (hasHybridMeleeRangedAttack(unit)) return mode !== 'ranged';
  return !def.rangedStrength && !def.bombardStrength;
}

function resolvedMeleeAttackMode(unit: Unit, mode?: UnitAttackMode): UnitAttackMode | undefined {
  return hasHybridMeleeRangedAttack(unit) ? mode ?? 'ranged' : mode;
}

function riverAttackPenalty(state: GameState, attacker: Unit, target: { q: number; r: number }, mode?: UnitAttackMode): number {
  if (!usesMeleeCombat(attacker, resolvedMeleeAttackMode(attacker, mode)) || attacker.promotions.includes('amphibious')) return 0;
  const from = getTile(state, attacker.q, attacker.r);
  const to = getTile(state, target.q, target.r);
  return from && to && riverBetween(from, to) ? -5 : 0;
}

function amphibiousAttackPenalty(state: GameState, attacker: Unit, target: { q: number; r: number }, mode?: UnitAttackMode): number {
  if (!usesMeleeCombat(attacker, resolvedMeleeAttackMode(attacker, mode)) || attacker.promotions.includes('amphibious')) return 0;
  const from = getTile(state, attacker.q, attacker.r);
  const to = getTile(state, target.q, target.r);
  return from && to && isWater(from) && !isWater(to) ? -10 : 0;
}

function formationCombatBonuses(state: GameState, attacker: Unit, defender: Unit, mode?: UnitAttackMode): { attack: number; defense: number } {
  const attackerCiv = getCiv(state, attacker.owner);
  const defenderCiv = getCiv(state, defender.owner);
  const defenderTile = getTile(state, defender.q, defender.r);
  if (!defenderTile) return { attack: 0, defense: 0 };
  const adjacent = tileNeighbors(state, defenderTile).flatMap((tile) => unitsAt(state, tile.q, tile.r));
  // Flanking is part of melee combat, even when the target is a ranged unit:
  // ranged units use their Melee Strength when defending against this attack.
  const flankingUnits = usesMeleeCombat(attacker, resolvedMeleeAttackMode(attacker, mode))
    ? adjacent.filter((unit) => unit.owner === attacker.owner && usesMeleeCombat(unit)).length
    : 0;
  const attackerDomain = UNIT_BY_ID[attacker.type]?.domain;
  const flankingBonusPct = attackerCiv
    ? attackerDomain === 'sea' ? (civMods(state, attackerCiv).navalFlankingBonusPct ?? 0)
      : attackerDomain === 'land' ? (civMods(state, attackerCiv).landFlankingBonusPct ?? 0) : 0
    : 0;
  const flankingBonusMultiplier = 1 + (flankingBonusPct + (UNIT_BY_ID[attacker.type]?.flankingBonusPct ?? 0)) / 100;
  const flankingMultiplier = attacker.promotions.reduce((multiplier, id) =>
    multiplier * (PROMOTION_BY_ID[id]?.flankingBonusMultiplier ?? (id === 'doubleEnvelopment' ? 2 : 1)), 1);
  const attackerBonus = attackerCiv?.civics.includes('militaryTradition') && usesMeleeCombat(attacker, resolvedMeleeAttackMode(attacker, mode)) && flankingUnits >= 2
    ? (flankingUnits - 1) * 2 * flankingMultiplier * flankingBonusMultiplier
    : 0;
  const supportMultiplier = defender.promotions.reduce((multiplier, id) =>
    multiplier * (PROMOTION_BY_ID[id]?.supportBonusMultiplier ?? 1), 1);
  const unitSupportMultiplier = UNIT_BY_ID[defender.type]?.supportBonusMultiplier ?? 1;
  const civSupportMultiplier = 1 + (defenderCiv ? (civMods(state, defenderCiv).supportBonusPct ?? 0) / 100 : 0);
  const defendingSupport = defenderCiv?.civics.includes('militaryTradition') && usesMeleeCombat(attacker, resolvedMeleeAttackMode(attacker, mode))
    ? adjacent.filter((unit) => unit.owner === defender.owner && isCombatUnit(unit)).length * 2 * supportMultiplier * unitSupportMultiplier * civSupportMultiplier
    : 0;
  const nihangFlankingBonus = attacker.type === 'nihang' && attacker.promotions.includes('tegh') && flankingUnits > 0 ? 7 : 0;
  return { attack: attackerBonus + nihangFlankingBonus, defense: defendingSupport };
}

/** Adventures with Enkidu: combat experience is also awarded to the nearest allied unit within five tiles. */
function shareEnkiduCombatExperience(state: GameState, source: Unit, enemyOwner: number, amount: number): void {
  if (amount <= 0 || enemyOwner < 0) return;
  const owner = getCiv(state, source.owner);
  const enemy = getCiv(state, enemyOwner);
  if (!owner || owner.isCityState || !enemy || enemy.isCityState || !owner.diplomacy[enemyOwner]?.war) return;
  const candidates = state.units.flatMap((unit) => {
    if (unit.id === source.id || unit.hp <= 0 || hexDistance(source.q, source.r, unit.q, unit.r) > 5) return [];
    const ally = getCiv(state, unit.owner);
    // Levied units are controlled by their suzerain and count as that civ's
    // units for Adventures with Enkidu's shared combat experience.
    if (!ally || ally.isCityState || !ally.alive) return [];
    const enkiduAlliance = gameHasExpansion(state, 'riseAndFall')
      ? owner.civ === 'sumeria'
        ? activeAllianceAgreements(owner.diplomacy[ally.id]).length > 0
        : ally.civ === 'sumeria' && activeAllianceAgreements(ally.diplomacy[owner.id]).length > 0
      : owner.civ === 'sumeria'
        ? !!owner.diplomacy[ally.id]?.friendship
        : ally.civ === 'sumeria' && !!ally.diplomacy[owner.id]?.friendship;
    if (!enkiduAlliance || !ally.diplomacy[enemyOwner]?.war) return [];
    const def = UNIT_BY_ID[unit.type];
    if (!def || !['melee', 'ranged', 'antiCavalry', 'cavalry', 'siege', 'scout', 'navalMelee',
      'navalRanged', 'navalRaider', 'carrier', 'airFighter', 'airBomber'].includes(def.class)) return [];
    return [{ unit, distance: hexDistance(source.q, source.r, unit.q, unit.r) }];
  }).sort((a, b) => a.distance - b.distance || a.unit.id - b.unit.id);
  if (candidates.length) addUnitExperience(candidates[0].unit, amount, state.gameSpeed);
}

export function resolveUnitCombat(state: GameState, attacker: Unit, defender: Unit, mode?: UnitAttackMode): CombatResult {
  if (!canAttackUnit(state, attacker, defender, false, mode)) return { ok: false, reason: 'Cannot attack that unit.' };
  const attackerOwner = attacker.owner;
  const defenderOwner = defender.owner;
  const battleQ = defender.q;
  const battleR = defender.r;
  const attackerName = UNIT_BY_ID[attacker.type]?.name ?? attacker.type;
  const defenderName = UNIT_BY_ID[defender.type]?.name ?? defender.type;
  const rng = new RNG(state.rngState);
  const defDef = UNIT_BY_ID[defender.type];
  const attackerDef = UNIT_BY_ID[attacker.type];
  if (!defDef || !attackerDef) return { ok: false, reason: 'Unknown combat unit.' };
  if (attackerDef.domain === 'air' || defDef.domain === 'air') {
    if (attackerDef.domain === 'air') {
      attacker.airCombatThisTurn = true;
      attacker.airAttackedThisTurn = true;
    }
    if (defDef.domain === 'air') defender.airCombatThisTurn = true;
  }
  clearUnitFortification(attacker);
  const interception = attackerDef.domain === 'air' && defDef.domain !== 'air'
    ? resolveAirInterception(state, attacker, defender, rng)
    : { damage: 0, interceptorUnitIds: [] };
  if (attacker.hp <= 0) {
    state.rngState = rng.state;
    return { ok: true, attackerDamage: interception.damage, interceptionDamage: interception.damage,
      interceptorUnitIds: interception.interceptorUnitIds, defenderDamage: 0 };
  }
  const failedAirStrike = interceptedAirStrikeFailure(state, attacker, defender, interception, rng);
  if (failedAirStrike) return failedAirStrike;

  // Civ VI resolves an exposed noncombat unit when a military unit enters its
  // tile. Spec Ops are the specific exception: their ranged attack can target
  // and destroy an enemy Support unit without entering its escorted tile.
  const directSupportAttack = attackerDef.canAttackSupportDirectly && defDef.class === 'support';
  if (!isCombatUnit(defender) && !directSupportAttack) {
    const wasCapturable = defDef.class === 'settler' || defDef.class === 'builder' || defDef.class === 'rockBand';
    let retreated = false;
    let plunderGold = 0;
    attacker.q = defender.q;
    attacker.r = defender.r;
    if (wasCapturable) {
      defender.owner = attacker.owner;
      defender.moves = 0;
      defender.hp = 100;
      defender.promotions = [];
      defender.xp = 0;
      defender.level = 1;
    } else if (defDef.class === 'trader') {
      // A plundered Trader is destroyed and its Trade Route ends immediately.
      const routeOwner = getCiv(state, defender.owner);
      const route = routeOwner?.tradeRoutes.find((candidate) => candidate.id === defender.tradeRouteId);
      const plunderer = getCiv(state, attacker.owner);
      if (route && plunderer) {
        // Trade Route plunder is a separate reward action from pillaging an
        // improvement or district. Its game-speed and percentage modifiers are
        // modeled here; whether its base reward scales by era is unverified.
        const isSeaRoute = route.path?.some((point) => {
          const tile = getTile(state, point.q, point.r);
          return !!tile && isWater(tile);
        }) ?? false;
        const plunderMods = civMods(state, plunderer);
        const plunderBonusPct = (plunderMods.pillageYieldPct ?? 0) +
          (plunderMods.tradeRoutePlunderPct ?? 0) +
          (attackerDef.domain === 'sea' && plunderer.civ === 'england' && plunderer.leaderVariantId === 'elizabethI' ? 100 : 0) +
          (isSeaRoute ? plunderMods.seaTradeRoutePlunderPct ?? 0 : 0);
        const seaBonusPct = isSeaRoute ? 50 : 0;
        plunderGold = Math.round(50 * gameSpeedCostMultiplier(state.gameSpeed) *
          (1 + (plunderBonusPct + seaBonusPct) / 100));
        plunderer.gold += plunderGold;
        if (plunderer.isHuman) state.notifications.push({
          id: state.nextNotificationId++, turn: state.turn, civ: plunderer.id,
          text: `Plundered an enemy Trade Route. +${plunderGold} Gold.`, type: 'gold', q: defender.q, r: defender.r,
        });
      }
      removeUnit(state, defender, 'combat');
    } else if (['greatPerson', 'missionary', 'naturalist', 'archaeologist'].includes(defDef.class)) {
      const refuge = nearestCityRefuge(state, defender);
      if (refuge) {
        defender.q = refuge.q;
        defender.r = refuge.r;
        retreated = true;
      } else {
        removeUnit(state, defender, 'combat');
      }
    } else {
      removeUnit(state, defender, 'combat');
    }
    attacker.hasAttacked = true;
    attacker.moves = 0;
    attacker.movedThisTurn = true;
    state.rngState = rng.state;
    return { ok: true, ...(wasCapturable ? { captured: true } : {}), ...(retreated ? { retreated: true } : {}),
      ...(plunderGold ? { plunderGold } : {}), xpGained: 0 };
  }

  const airDogfight = attackerDef.domain === 'air' && defDef.domain === 'air';
  let atk = effectiveStrength(state, attacker, true, false, 'unit', defDef.domain, defender, mode, false, false, airDogfight);
  let def = effectiveStrength(state, defender, false, true, 'unit', UNIT_BY_ID[attacker.type]?.domain, attacker, undefined,
    !airDogfight && attackUsesRanged(attacker, mode), false, airDogfight);
  if (airDogfight && defender.airPatrolling) {
    def += supportingPatrolStrength(state, defender, attacker, defender);
  }
  atk = applyUnitClassCombatBonuses(state, attacker, defender, atk);
  def = applyUnitClassCombatBonuses(state, defender, attacker, def, true);
  atk += riverAttackPenalty(state, attacker, defender, mode);
  atk += amphibiousAttackPenalty(state, attacker, defender, mode);
  const formation = formationCombatBonuses(state, attacker, defender, mode);
  atk += formation.attack;
  def += formation.defense;

  const ranged = !airDogfight && attackUsesRanged(attacker, mode);
  const variance = rollVariance(rng);
  let defenderDamage = Math.round(damageFactor(atk, def) * variance);
  let attackerDamage = 0;
  if (!ranged) {
    attackerDamage = Math.round(damageFactor(def, atk) * rollVariance(rng));
  }
  defenderDamage = Math.max(1, Math.min(defender.hp, defenderDamage));
  attackerDamage = Math.max(0, Math.min(attacker.hp, attackerDamage));
  let retreated = false;
  if (attackerDef.pushesDefender && defenderDamage > attackerDamage && defenderDamage < defender.hp) {
    const retreatTile = wingedHussarRetreatTile(state, attacker, defender);
    if (retreatTile) {
      defender.q = retreatTile.q;
      defender.r = retreatTile.r;
      clearUnitFortification(defender);
      retreated = true;
    } else {
      // Controlled-game/community combat observations indicate the blocked
      // defender takes damage as if the Hussar had +10 Combat Strength.
      defenderDamage = Math.max(1, Math.min(defender.hp,
        Math.round(damageFactor(atk + WINGED_HUSSAR_PINNED_STRENGTH_BONUS, def) * variance)));
    }
  }
  defender.hp -= defenderDamage;
  attacker.hp -= attackerDamage;
  // Unit abilities that reward kills also trigger when their defensive damage
  // destroys an attacker, not only when the unique unit attacks and kills.
  if (attacker.hp <= 0 && ['gardeImperiale', 'hetairoi'].includes(defender.type)) {
    const defendingCiv = getCiv(state, defender.owner);
    if (defendingCiv) {
      const points = defender.type === 'gardeImperiale' ? 10 : 5 * gameSpeedCostMultiplier(state.gameSpeed);
      addGreatPersonPoints(state, defendingCiv, 'general', points);
    }
  }
  recordWarWearinessCombat(state, attacker.owner, defender.owner, defender, {
    attackerDied: attacker.hp <= 0,
    defenderDied: defender.hp <= 0,
  });
  const portalMeleeAttack = canMeleeAttackThroughQhapaqNan(state, attacker, defender, mode);
  recordUnitAttack(state, attacker, !!attackerDef.canMoveAfterAttack && !portalMeleeAttack, defender, false, mode);

  let killed = false;
  let capturedAsBuilder = false;
  let capturedBySeaDog = false;
  let capturedByMongol = false;
  let captureChance = 0;
  const defeatedOwner = defender.owner;
  if (defender.hp <= 0) {
    killed = true;
    awardVarangianLeviedKillYields(state, attacker, defender.type);
    if (attacker.type === 'mandekaluCavalry' && getCiv(state, attacker.owner)?.civ === 'mali') {
      const baseStrength = UNIT_BY_ID[defender.type]?.strength ?? 0;
      getCiv(state, attacker.owner)!.gold += Math.round(baseStrength * gameSpeedCostMultiplier(state.gameSpeed));
    }
    if (hasActivePolicy(getCiv(state, attacker.owner), 'nativeConquest') &&
        eraIndex(defDef.era) < eraIndex(attackerDef.era)) {
      const reward = Math.round((defDef.strength ?? 0) * 0.5 * gameSpeedCostMultiplier(state.gameSpeed));
      getCiv(state, attacker.owner)!.gold += reward;
    }
    if (attacker.type === 'warriorMonk' && attacker.promotions.includes('disciples') && attacker.religion !== undefined) {
      applyTheologicalCombatPressure(state, attacker.religion, undefined, defender.q, defender.r);
    }
    const attackerCiv = getCiv(state, attacker.owner);
    if (attackerCiv?.civ === 'byzantium' && attackerCiv.religion !== null &&
        !duplicatesTaxisDisciplePressure(attacker, attackerCiv) && defender.owner !== -1 &&
        getCiv(state, defender.owner)?.alive) {
      applyTheologicalCombatPressure(state, attackerCiv.religion, undefined, defender.q, defender.r);
    }
    const defenderCiv = getCiv(state, defender.owner);
    const defenderTile = getTile(state, defender.q, defender.r);
    const defenderIsActiveFreeCity = defender.owner === -2 && defender.freeCityHomeCityId !== undefined &&
      state.cities.some((city) => city.id === defender.freeCityHomeCityId && city.isFreeCity);
    if (attacker.type === 'eagleWarrior' && (defenderCiv?.alive || defenderIsActiveFreeCity) && defenderTile && !isWater(defenderTile)) {
      captureChance = unitCaptureChance(attacker, defender, state);
      if (captureChance >= 100 || (captureChance > 0 && rng.next() * 100 < captureChance)) {
        removeUnit(state, defender, 'combat');
        capturedAsBuilder = !!spawnUnit(state, attacker.owner, 'builder', defender.q, defender.r, {
          fullMoves: false, countForProgression: false,
        });
      }
    }
    if (attacker.type === 'seaDog' && defender.owner !== -1 && defenderCiv?.alive && !defenderCiv.isCityState &&
        defDef.domain === 'sea') {
      captureChance = unitCaptureChance(attacker, defender, state);
      capturedBySeaDog = captureChance >= 100 || (captureChance > 0 && rng.next() * 100 < captureChance);
    }
    if (!capturedAsBuilder && !capturedBySeaDog) {
      const attackerCiv = getCiv(state, attacker.owner);
      if (attacker.hp > 0 && attackerCiv?.civ === 'mongolia' && attackerCiv.leader === 'Genghis Khan') {
        captureChance = unitCaptureChance(attacker, defender, state);
        capturedByMongol = captureChance >= 100 || (captureChance > 0 && rng.next() * 100 < captureChance);
      }
    }
    if (!capturedAsBuilder && !capturedBySeaDog && !capturedByMongol) removeUnit(state, defender, 'combat');
    healAfterUnitKill(state, attacker);
    awardRoughRiderKillCulture(state, attacker, defender.type, defender.q, defender.r);
    state.stats.battlesWon++;
    const civ = getCiv(state, attacker.owner);
    if (civ) {
      checkAssistedKillMoments(state, civ, attacker, defender.q, defender.r);
      civ.flags['kills'] = (civ.flags['kills'] ?? 0) + 1;
      if (defender.owner === -1) {
        civ.flags['barbKills'] = (civ.flags['barbKills'] ?? 0) + 1;
        triggerBoost(state, civ.id, `killBarbarians:${Math.min(3, civ.flags['barbKills'])}`);
      }
      const defeatedFormationSize = defender.formationSize ?? 1;
      awardGorgoKillCulture(state, attacker, defender.type);
      if (attacker.type === 'giantDeathRobot' && defender.owner !== -1 && normalAgeDedicationApplies(civ, 'automatonWarfare')) {
        addEraScore(state, civ, 1, 'Destroyed a non-Barbarian unit with Automaton Warfare');
      }
      if (defDef.domain === 'land' && defender.owner !== -1 && normalAgeDedicationApplies(civ, 'toArms') &&
          (defeatedFormationSize === 2 || defeatedFormationSize === 3)) {
        addEraScore(state, civ, defeatedFormationSize === 2 ? 1 : 2, `Destroyed a non-Barbarian ${defeatedFormationSize === 2 ? 'Corps' : 'Army'} for To Arms!`);
      }
      if (defDef.domain === 'sea' && defender.owner !== -1 && normalAgeDedicationApplies(civ, 'hicSuntDracones')) {
        addEraScore(state, civ, 1, 'Destroyed a non-Barbarian Naval unit for Hic Sunt Dracones');
      }
      if (defDef.domain === 'sea' && attacker.promotions.some((id) => PROMOTION_BY_ID[id]?.goldFromNavalVictory)) {
        civ.gold += Math.round((defDef.strength ?? 0) * gameSpeedCostMultiplier(state.gameSpeed));
      }
      if (attacker.type === 'nihang' && attacker.promotions.includes('trehsoolMukh')) {
        civ.faith += Math.round((defDef.strength ?? 0) * 0.5 * gameSpeedCostMultiplier(state.gameSpeed));
      }
      awardGodOfWarFaith(state, civ.id, defender, defender.q, defender.r);
      awardGeorgiaKillFaith(state, attacker, defender.type);
      if (attacker.type === 'hetairoi') {
        addGreatPersonPoints(state, civ, 'general', 5 * gameSpeedCostMultiplier(state.gameSpeed));
      }
      if (defender.owner >= 0 && state.civs.some((cityState) =>
        cityState.isCityState && cityState.civ === 'wolin' && hasSuzerainBonus(state, civ.id, cityState.id))) {
        const greatPersonPoints = (defDef.strength ?? 0) * 0.25 * gameSpeedCostMultiplier(state.gameSpeed);
        if (attackerDef.domain === 'sea') addGreatPersonPoints(state, civ, 'admiral', greatPersonPoints);
        else if (attackerDef.domain === 'land') addGreatPersonPoints(state, civ, 'general', greatPersonPoints);
      }
      if (attacker.type === 'gardeImperiale') addGreatPersonPoints(state, civ, 'general', 10);
      triggerBoost(state, civ.id, `kill:${defender.type}`);
      triggerBoost(state, civ.id, `killWith:${attacker.type}`);
    }
    // Melee units can advance into the tile; Fighter dogfights never rebase
    // the surviving aircraft onto the other plane's patrol hex.
    if (!ranged && !airDogfight && !portalMeleeAttack) {
      const tile = getTile(state, defender.q, defender.r);
      const occupied = unitsAt(state, defender.q, defender.r).some((u) => u.owner !== attacker.owner);
      if (attacker.hp > 0 && tile && !occupied && !state.cities.some((c) => c.q === tile.q && c.r === tile.r)) {
        const def = UNIT_BY_ID[attacker.type];
        if (def?.domain === 'sea' ? isWater(tile) : !isWater(tile)) {
          attacker.q = tile.q;
          attacker.r = tile.r;
          attacker.hasMovedThisTurn = true;
          if (tile.barbCamp) clearBarbarianCamp(state, attacker, tile);
        }
      }
    }
    if (defender.hp <= 0) applySwiftHawkLoyaltyLoss(state, attacker, defender);
  }
  if (attacker.hp <= 0) {
    removeUnit(state, attacker, 'combat');
    const defendingCiv = getCiv(state, defender.owner);
    awardVarangianLeviedKillYields(state, defender, attacker.type);
    awardGorgoKillCulture(state, defender, attacker.type);
    awardGeorgiaKillFaith(state, defender, attacker.type);
    awardGodOfWarFaith(state, defender.owner, attacker, attacker.q, attacker.r);
      applySwiftHawkLoyaltyLoss(state, defender, attacker);
    if (defendingCiv?.civ === 'byzantium' && defendingCiv.religion !== null &&
        !duplicatesTaxisDisciplePressure(defender, defendingCiv) && attacker.owner !== -1 &&
        getCiv(state, attacker.owner)?.alive) {
      applyTheologicalCombatPressure(state, defendingCiv.religion, undefined, attacker.q, attacker.r);
    }
    if (defender.type === 'warriorMonk' && defender.promotions.includes('disciples') && defender.religion !== undefined) {
      applyTheologicalCombatPressure(state, defender.religion, undefined, attacker.q, attacker.r);
    }
    if (defendingCiv?.civ === 'mali' && defender.type === 'mandekaluCavalry') {
      defendingCiv.gold += Math.round((UNIT_BY_ID[attacker.type]?.strength ?? 0) * gameSpeedCostMultiplier(state.gameSpeed));
    }
    if (defendingCiv && hasActivePolicy(defendingCiv, 'nativeConquest') &&
        eraIndex(attackerDef.era) < eraIndex(defDef.era)) {
      defendingCiv.gold += Math.round((attackerDef.strength ?? 0) * 0.5 * gameSpeedCostMultiplier(state.gameSpeed));
    }
    if (defendingCiv && defender.type === 'nihang' && defender.promotions.includes('trehsoolMukh')) {
      defendingCiv.faith += Math.round((UNIT_BY_ID[attacker.type]?.strength ?? 0) * 0.5 * gameSpeedCostMultiplier(state.gameSpeed));
    }
    if (attacker.owner >= 0) {
      for (const cityState of state.civs) {
        if (!cityState.isCityState || cityState.civ !== 'wolin' || !hasSuzerainBonus(state, defender.owner, cityState.id)) continue;
        const defeatedStrength = UNIT_BY_ID[attacker.type]?.strength ?? 0;
        const points = defeatedStrength * 0.25 * gameSpeedCostMultiplier(state.gameSpeed);
        const killerDomain = UNIT_BY_ID[defender.type]?.domain;
        if (defendingCiv && killerDomain === 'sea') addGreatPersonPoints(state, defendingCiv, 'admiral', points);
        else if (defendingCiv && killerDomain === 'land') addGreatPersonPoints(state, defendingCiv, 'general', points);
      }
    }
    if (UNIT_BY_ID[attacker.type]?.domain === 'sea' && defender.promotions.some((id) => PROMOTION_BY_ID[id]?.goldFromNavalVictory)) {
      if (defendingCiv) defendingCiv.gold += Math.round((UNIT_BY_ID[attacker.type]?.strength ?? 0) * gameSpeedCostMultiplier(state.gameSpeed));
    }
    if (defendingCiv) {
      defendingCiv.flags['kills'] = (defendingCiv.flags['kills'] ?? 0) + 1;
      if (attacker.owner === -1) {
        defendingCiv.flags['barbKills'] = (defendingCiv.flags['barbKills'] ?? 0) + 1;
        triggerBoost(state, defendingCiv.id, `killBarbarians:${Math.min(3, defendingCiv.flags['barbKills'])}`);
      }
      const defeatedFormationSize = attacker.formationSize ?? 1;
      if (defender.type === 'giantDeathRobot' && attacker.owner !== -1 && normalAgeDedicationApplies(defendingCiv, 'automatonWarfare')) {
        addEraScore(state, defendingCiv, 1, 'Destroyed a non-Barbarian unit with Automaton Warfare');
      }
      if (attackerDef.domain === 'land' && attacker.owner !== -1 && normalAgeDedicationApplies(defendingCiv, 'toArms') &&
          (defeatedFormationSize === 2 || defeatedFormationSize === 3)) {
        addEraScore(state, defendingCiv, defeatedFormationSize === 2 ? 1 : 2,
          `Destroyed a non-Barbarian ${defeatedFormationSize === 2 ? 'Corps' : 'Army'} for To Arms!`);
      }
      if (attackerDef.domain === 'sea' && attacker.owner !== -1 && normalAgeDedicationApplies(defendingCiv, 'hicSuntDracones')) {
        addEraScore(state, defendingCiv, 1, 'Destroyed a non-Barbarian Naval unit for Hic Sunt Dracones');
      }
      triggerBoost(state, defendingCiv.id, `kill:${attacker.type}`);
      triggerBoost(state, defendingCiv.id, `killWith:${defender.type}`);
      if (defender.hp > 0) state.stats.battlesWon++;
    }
    awardRoughRiderKillCulture(state, defender, attacker.type, defender.q, defender.r);
    if (defender.hp > 0) {
      // Elimination rewards apply to the unit that made the kill, including
      // kills caused by defensive damage during the attacker's turn.
      healAfterUnitKill(state, defender);
    }
  }
  const attackerXp = attacker.hp > 0
    ? grantXp(state, attacker, unitCombatExperience(state, attacker, defender, ranged, true, defender.hp <= 0), true)
    : 0;
  let defenderXp = 0;
  if (capturedBySeaDog) {
    defender.owner = attacker.owner;
    defender.hp = 25;
    defender.moves = 0;
    defender.hasAttacked = true;
    defender.movedThisTurn = true;
  } else if (capturedByMongol) {
    defender.owner = attacker.owner;
    defender.hp = 25;
    defender.moves = 0;
    defender.hasAttacked = true;
    defender.movedThisTurn = true;
    delete defender.leviedFrom;
    delete defender.levyTurnsRemaining;
  } else if (defender.hp > 0) {
    defenderXp = grantXp(state, defender, unitCombatExperience(state, defender, attacker, ranged, false, attacker.hp <= 0));
  }
  shareEnkiduCombatExperience(state, attacker, defeatedOwner, attackerXp);
  if (!capturedBySeaDog) shareEnkiduCombatExperience(state, defender, attacker.owner, defenderXp);
  state.rngState = rng.state;
  const resultText = `${attackerName} vs ${defenderName}: ${defenderDamage} damage dealt, ${attackerDamage + interception.damage} received${killed ? ' · defeated' : retreated ? ' · retreated' : ''}${capturedAsBuilder || capturedBySeaDog || capturedByMongol ? ' · captured' : ''}.`;
  notifyCombatant(state, defenderOwner, `${attackerName} attacked your ${defenderName}: took ${defenderDamage} damage${killed ? ' · unit lost' : retreated ? ' · unit retreated' : ''}.`, battleQ, battleR);
  notifyCombatant(state, attackerOwner, `Your ${resultText}`, battleQ, battleR);
  return {
    ok: true,
    attackerDamage: attackerDamage + interception.damage,
    ...(interception.damage ? { interceptionDamage: interception.damage, interceptorUnitIds: interception.interceptorUnitIds } : {}),
    defenderDamage,
    killed,
    ...(retreated ? { retreated: true } : {}),
    ...(capturedAsBuilder || capturedBySeaDog || capturedByMongol ? { captured: true, captureChance } : {}),
    xpGained: attackerXp,
  };
}

export function resolveCityCombat(state: GameState, attacker: Unit, city: City, mode?: UnitAttackMode): CombatResult {
  if (!canAttackCity(state, attacker, city, false, mode)) return { ok: false, reason: 'Cannot attack that city.' };
  const defendingOwner = city.owner;
  const cityName = city.name;
  const battleQ = city.q;
  const battleR = city.r;
  const rng = new RNG(state.rngState);
  const defDef = UNIT_BY_ID[attacker.type];
  if (!defDef) return { ok: false, reason: 'Unknown attacking unit.' };
  clearUnitFortification(attacker);
  if (UNIT_BY_ID[attacker.type]?.domain === 'air') {
    attacker.airCombatThisTurn = true;
    attacker.airAttackedThisTurn = true;
  }
  const interception = defDef.domain === 'air'
    ? resolveAirInterception(state, attacker, city, rng)
    : { damage: 0, interceptorUnitIds: [] };
  if (attacker.hp <= 0) {
    state.rngState = rng.state;
    return { ok: true, attackerDamage: interception.damage, interceptionDamage: interception.damage,
      interceptorUnitIds: interception.interceptorUnitIds, defenderDamage: 0 };
  }
  const failedAirStrike = interceptedAirStrikeFailure(state, attacker, city, interception, rng);
  if (failedAirStrike) return failedAirStrike;
  const ranged = attackUsesRanged(attacker, mode);
  const civ = getCiv(state, attacker.owner);
  const mods = civ ? civMods(state, civ) : {};
  let atk = effectiveStrength(state, attacker, true, false, 'city', undefined, city, mode);
  for (const p of attacker.promotions) {
    const promo = PROMOTION_BY_ID[p];
    if (promo?.vsCity) atk += promo.vsCity;
  }
  atk += mods.vsCity ?? 0;
  atk += riverAttackPenalty(state, attacker, city, mode);
  atk += amphibiousAttackPenalty(state, attacker, city, mode);
  const defense = cityDefenseStrength(state, city);
  let damage = Math.round(damageFactor(atk, defense) * rollVariance(rng));

  let wallDamage = 0;
  const defenseHpBeforeAttack = outerDefenseHp(city);
  if (defenseHpBeforeAttack > 0) {
    // Civ VI walls absorb 15% of melee damage, 50% of ranged damage, and
    // 100% of Bombard damage. Siege units use Bombard-class damage here.
    const wallDamagePct = cityWallDamagePercent(state, attacker, city, ranged);
    wallDamage = Math.min(defenseHpBeforeAttack, Math.round(damage * wallDamagePct));
    if (city.urbanDefenseHp !== undefined) city.urbanDefenseHp = Math.max(0, city.urbanDefenseHp - wallDamage);
    else city.wallHp = Math.max(0, city.wallHp - wallDamage);
    if (wallDamage > 0) city.wallLastDamagedTurn = state.turn;
    damage = cityHpDamageThroughWalls(damage, defenseHpBeforeAttack, outerDefenseMaxHp(city),
      groupedCitySiegeSupport(state, attacker, city).tower);
  }
  city.hp = Math.max(0, city.hp - damage);
  const cityReachedZero = city.hp <= 0;

  // City retaliation, stronger against melee attackers.
  let attackerDamage = 0;
  if (!ranged) {
    attackerDamage = Math.round(damageFactor(defense, atk) * rollVariance(rng));
  }
  attacker.hp = Math.max(0, attacker.hp - attackerDamage);
  recordWarWearinessCombat(state, attacker.owner, city.owner, city, {
    attackerDied: attacker.hp <= 0,
    cityCombat: true,
  });
  recordUnitAttack(state, attacker, !!defDef.canMoveAfterAttack, city, true, mode);

  let cityCaptured = false;
  if (city.hp <= 0) {
    if (!ranged) {
      const attackerCiv = getCiv(state, attacker.owner);
      if (attackerCiv && attacker.hp > 0) {
        const capturedFromOwner = city.owner;
        const cityCaptureUnitIds = new Set(state.units
          .filter((unit) => unit.owner === capturedFromOwner &&
            (unit.q === city.q && unit.r === city.r || state.tiles.some((tile) => tile.q === unit.q &&
              tile.r === unit.r && tile.cityId === city.id && tile.district &&
              (tile.district.type === 'encampment' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'encampment'))))
          .map((unit) => unit.id));
        captureCity(state, city, attacker.owner);
        // Units destroyed as part of a military city capture count as defeated
        // units for Taxis, just like units removed by combat resolution.
        for (const unitId of cityCaptureUnitIds) {
          if (!state.units.some((unit) => unit.id === unitId)) {
            // captureCity removes the unit, so use the captured city's former owner.
            awardByzantineTaxisUnitDefeat(state, attacker.owner, capturedFromOwner, city.q, city.r);
          }
        }
        cityCaptured = true;
        state.stats.battlesWon++;
        // Move the attacker into the city while retaining any Cossack movement.
        attacker.q = city.q;
        attacker.r = city.r;
        attacker.hasMovedThisTurn = true;
        // Isibongo promotes the capturing unit into the strongest formation
        // unlocked for its domain. Shaka's early Mercenaries/Nationalism
        // thresholds apply to land units; naval units use Mercantilism/
        // Mobilization for Fleets/Armadas.
        if (attackerCiv.civ === 'zulu') {
          const naval = UNIT_BY_ID[attacker.type]?.domain === 'sea';
          const corpsOrFleetCivic = naval ? 'mercantilism' : 'mercenaries';
          const armyOrArmadaCivic = naval ? 'mobilization' : 'nationalism';
          if (attackerCiv.civics.includes(armyOrArmadaCivic) && (attacker.formationSize ?? 1) < 3) {
            attacker.formationSize = 3;
          } else if ((attacker.formationSize ?? 1) === 1 && attackerCiv.civics.includes(corpsOrFleetCivic)) {
            attacker.formationSize = 2;
          }
          const formedDef = UNIT_BY_ID[attacker.type];
          if (formedDef?.strength) attackerCiv.flags['strongestUnitStrengthBuilt'] = Math.max(
            attackerCiv.flags['strongestUnitStrengthBuilt'] ?? 0,
            formedDef.strength + formationCombatBonus(state, attacker),
          );
          if (formedDef?.rangedStrength) attackerCiv.flags['strongestRangedStrengthBuilt'] = Math.max(
            attackerCiv.flags['strongestRangedStrengthBuilt'] ?? 0,
            formedDef.rangedStrength + formationCombatBonus(state, attacker),
          );
        }
      } else if (!attackerCiv) {
        // Barbarians cannot take a city. A surviving player's melee unit can
        // still enter the 0-HP City Center on a later attack.
        city.hp = 1;
      } else {
        // Capture requires the attacker to survive and enter the City Center.
        // Leave the city at 0 HP so another living melee unit can occupy it.
      }
    } else {
      city.hp = 1;
    }
  }
  grantXp(state, attacker, cityReachedZero ? 10 : 3, true);
  if (attacker.hp <= 0) removeUnit(state, attacker, 'combat');
  state.rngState = rng.state;
  notifyCombatant(state, defendingOwner, `${cityName} was attacked: ${damage + wallDamage} damage${cityCaptured ? ' · city captured' : ` · ${Math.round(city.hp)} City HP left`}.`, battleQ, battleR);
  notifyCombatant(state, attacker.owner, `Your ${UNIT_BY_ID[attacker.type]?.name ?? attacker.type} attacked ${cityName}: ${damage + wallDamage} damage${cityCaptured ? ' · city captured' : ''}.`, battleQ, battleR);
  return { ok: true, attackerDamage: attackerDamage + interception.damage, ...(interception.damage ? { interceptionDamage: interception.damage,
    interceptorUnitIds: interception.interceptorUnitIds } : {}), defenderDamage: damage + wallDamage, cityCaptured };
}

export function combatPrediction(state: GameState, attacker: Unit, defender: Unit | City, mode?: UnitAttackMode): {
  attackStrength: number;
  defenseStrength: number;
  estimatedDamage: number;
  estimatedRetaliation: number;
  estimatedCityDamage: number;
  estimatedWallDamage: number;
  estimatedInterceptionDamage: number;
  isCity: boolean;
} {
  const isCity = 'pop' in defender;
  const defenderDefForStrength = !isCity ? UNIT_BY_ID[(defender as Unit).type] : undefined;
  const airDogfight = !isCity && UNIT_BY_ID[attacker.type]?.domain === 'air' && defenderDefForStrength?.domain === 'air';
  const ranged = !airDogfight && attackUsesRanged(attacker, mode);
  let atk = effectiveStrength(state, attacker, true, false, isCity ? 'city' : 'unit', defenderDefForStrength?.domain,
    defender, mode, false, false, airDogfight);
  let def = isCity ? cityDefenseStrength(state, defender as City)
    : effectiveStrength(state, defender as Unit, false, true, 'unit', UNIT_BY_ID[attacker.type]?.domain, attacker, undefined,
      !airDogfight && attackUsesRanged(attacker, mode), false, airDogfight);
  if (airDogfight && (defender as Unit).airPatrolling) {
    def += supportingPatrolStrength(state, defender as Unit, attacker, defender as Unit);
  }
  if (!isCity) {
    atk = applyUnitClassCombatBonuses(state, attacker, defender as Unit, atk);
    def = applyUnitClassCombatBonuses(state, defender as Unit, attacker, def, true);
    atk += riverAttackPenalty(state, attacker, defender as Unit, mode);
    atk += amphibiousAttackPenalty(state, attacker, defender as Unit, mode);
    const formation = formationCombatBonuses(state, attacker, defender as Unit, mode);
    atk += formation.attack;
    def += formation.defense;
  } else {
    const attackerDef = UNIT_BY_ID[attacker.type];
    const civ = getCiv(state, attacker.owner);
    const mods = civ ? civMods(state, civ) : {};
    for (const p of attacker.promotions) {
      const promo = PROMOTION_BY_ID[p];
      if (promo?.vsCity) atk += promo.vsCity;
    }
    atk += mods.vsCity ?? 0;
    atk += riverAttackPenalty(state, attacker, defender as City, mode);
    atk += amphibiousAttackPenalty(state, attacker, defender as City, mode);
  }
  let damage = Math.round(damageFactor(atk, def));
  if (!isCity && UNIT_BY_ID[attacker.type]?.pushesDefender) {
    const defenderUnit = defender as Unit;
    const retaliationEstimate = ranged ? 0 : Math.round(damageFactor(def, atk));
    if (damage > retaliationEstimate && damage < defenderUnit.hp && !wingedHussarRetreatTile(state, attacker, defenderUnit)) {
      damage = Math.round(damageFactor(atk + WINGED_HUSSAR_PINNED_STRENGTH_BONUS, def));
    }
  }
  let cityDamage = isCity ? damage : 0;
  let wallDamage = 0;
  if (isCity && outerDefenseHp(defender as City) > 0) {
    const city = defender as City;
    const defenseHpBeforeAttack = outerDefenseHp(city);
    const wallDamagePct = cityWallDamagePercent(state, attacker, city, ranged);
    wallDamage = Math.min(defenseHpBeforeAttack, Math.round(damage * wallDamagePct));
    cityDamage = cityHpDamageThroughWalls(damage, defenseHpBeforeAttack, outerDefenseMaxHp(city),
      groupedCitySiegeSupport(state, attacker, city).tower);
    damage = cityDamage + wallDamage;
  }
  const defenderDef = !isCity ? UNIT_BY_ID[(defender as Unit).type] : undefined;
  const attackerDef = UNIT_BY_ID[attacker.type];
  const civilianDefender = !!defenderDef && (!isCity && (defender as Unit).type === 'militaryEngineer' || ['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'greatPerson', 'support'].includes(defenderDef.class));
  const retaliation = ranged || civilianDefender ? 0 : Math.round(damageFactor(def, atk));
  const interceptionDamage = attackerDef?.domain === 'air' && (!defenderDef || defenderDef.domain !== 'air')
    ? estimatedAirInterceptionDamage(state, attacker, defender)
    : 0;
  const interceptionStopsStrike = attackerDef?.class === 'airBomber' && attacker.hp - interceptionDamage < 50;
  const interceptionDivertsFighter = attackerDef?.class === 'airFighter' && visibleFighterInterceptor(state, attacker, defender);
  return {
    attackStrength: Math.round(atk),
    defenseStrength: Math.round(def),
    estimatedDamage: interceptionStopsStrike || interceptionDivertsFighter ? 0 : damage,
    estimatedRetaliation: interceptionDivertsFighter ? 0 : retaliation,
    estimatedCityDamage: interceptionStopsStrike || interceptionDivertsFighter ? 0 : cityDamage,
    estimatedWallDamage: interceptionStopsStrike || interceptionDivertsFighter ? 0 : wallDamage,
    estimatedInterceptionDamage: interceptionDamage,
    isCity,
  };
}

export function bestAttackOption(state: GameState, unit: Unit): { target: Unit | City | Tile; mode?: UnitAttackMode } | null {
  const modes: (UnitAttackMode | undefined)[] = hasHybridMeleeRangedAttack(unit) ? ['melee', 'ranged'] : [undefined];
  let best: { target: Unit | City | Tile; mode?: UnitAttackMode } | null = null;
  let bestScore = -Infinity;
  for (const mode of modes) {
    const targets = attackTargets(state, unit, mode);
    for (const u of targets.units) {
      const pred = combatPrediction(state, unit, u, mode);
      const score = pred.estimatedDamage - pred.estimatedRetaliation * 0.7 - pred.estimatedInterceptionDamage * 0.7 +
        (u.hp < pred.estimatedDamage ? 20 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = { target: u, mode };
      }
    }
    for (const c of targets.cities) {
      const pred = combatPrediction(state, unit, c, mode);
      const score = pred.estimatedCityDamage - pred.estimatedRetaliation * 0.5 - pred.estimatedInterceptionDamage * 0.7 +
        (c.hp < pred.estimatedCityDamage ? 15 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = { target: c, mode };
      }
    }
    for (const tile of targets.districts) {
      const preview = defensibleDistrictCombatPreview(state, unit, tile, mode);
      const hp = tile.district?.hp ?? 100;
      const score = preview.districtDamage - preview.retaliation * 0.5 - preview.interceptionDamage * 0.7 +
        (hp <= preview.districtDamage ? 15 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = { target: tile, mode };
      }
    }
  }
  return best;
}

export function bestAttackTarget(state: GameState, unit: Unit): Unit | City | Tile | null {
  return bestAttackOption(state, unit)?.target ?? null;
}

export function cityCanBeAttackedByMelee(state: GameState, unit: Unit, city: City): boolean {
  if (isRangedUnit(unit)) return false;
  const a = getTile(state, unit.q, unit.r);
  const b = getTile(state, city.q, city.r);
  return !!a && !!b && tileDistance(a, b) === 1;
}

export function adjacentEnemyUnits(state: GameState, unit: Unit): Unit[] {
  const out: Unit[] = [];
  const tile = getTile(state, unit.q, unit.r);
  if (!tile) return out;
  for (const n of tileNeighbors(state, tile)) {
    for (const u of unitsAt(state, n.q, n.r)) {
      if (u.owner !== unit.owner) out.push(u);
    }
  }
  return out;
}

export function isAtWarWithOwner(state: GameState, civ: Civ, owner: number): boolean {
  if (owner < 0) return true;
  return !!civ.diplomacy[owner]?.war;
}
