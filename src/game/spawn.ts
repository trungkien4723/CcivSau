import type { GameState, Unit } from './types';
import { UNIT_BY_ID } from './data/units';
import { BUILDING_BY_ID } from './data/buildings';
import { DISTRICT_BY_ID } from './data/districts';
import { WONDER_BY_ID } from './data/wonders';
import { civMods } from './mods';
import { canEnterTile, getCiv, getTile, isAtWar, isWater, nearestFreeTile } from './map';
import { hasEstablishedGovernor, hasGovernorPromotion } from './governors';
import { allianceAgreement } from './alliances';
import { goldenAgeDedicationApplies } from './dedications';
import { greatPersonAuraMovementAt } from './greatGeneral';
import { availableAircraftBase } from './aircraft';
import { gameHasExpansion } from './ruleset';

export function spawnUnit(
  state: GameState,
  owner: number,
  type: string,
  q: number,
  r: number,
  opts: { fullMoves?: boolean; religion?: number; trainedInCity?: boolean; greatPersonId?: string; charges?: number; countForProgression?: boolean; formationSize?: 2 | 3; noResourceMaintenance?: boolean } = {},
): Unit | null {
  const def = UNIT_BY_ID[type];
  if (!def) return null;
  const tile = findUnitSpawnTile(state, owner, type, q, r);
  if (!tile) return null;
  const civ = getCiv(state, owner);
  // Settler cost progression counts all Settlers spawned for this civilization,
  // including starting/free Settlers. Captured Settlers are transferred without
  // calling spawnUnit and therefore correctly do not increase the counter.
  if (civ && def.class === 'settler') {
    civ.flags['settlersBuilt'] = (civ.flags['settlersBuilt'] ?? 0) + 1;
  }
  // Free Builders (including reward/wonder grants) raise later Builder costs.
  // Captured Builders are the exception and opt out at their conversion path.
  if (civ && def.class === 'builder' && opts.countForProgression !== false) {
    civ.flags['buildersBuilt'] = (civ.flags['buildersBuilt'] ?? 0) + 1;
  }
  if (civ && (def.strength ?? 0) > 0) {
    const formationBonus = opts.formationSize === 3 ? 17 : opts.formationSize === 2 ? 10 : 0;
    civ.flags['strongestUnitStrengthBuilt'] = Math.max(
      civ.flags['strongestUnitStrengthBuilt'] ?? 0,
      (def.strength ?? 0) + formationBonus,
    );
  }
  if (civ && (def.rangedStrength ?? 0) > 0) {
    const formationBonus = opts.formationSize === 3 ? 17 : opts.formationSize === 2 ? 10 : 0;
    civ.flags['strongestRangedStrengthBuilt'] = Math.max(
      civ.flags['strongestRangedStrengthBuilt'] ?? 0,
      (def.rangedStrength ?? 0) + formationBonus,
    );
  }
  const mods = civ ? civMods(state, civ) : {};
  const trainingCity = opts.trainedInCity ? (state.cities.find((city) => city.owner === owner && city.q === q && city.r === r) ??
    state.cities.find((city) => city.owner === owner && city.id === tile?.cityId)) : undefined;
  const cityBuildingIds = trainingCity ? [
    ...trainingCity.buildings.filter((id) => !trainingCity.pillagedBuildings?.includes(id)),
    ...state.tiles.filter((t) => t.cityId === trainingCity.id && t.district?.complete && !t.district.pillaged)
      .flatMap((t) => (t.district?.buildings ?? []).filter((id) => !t.district?.pillagedBuildings?.includes(id))),
  ] : [];
  const trainingBuildings = [...new Set(cityBuildingIds)].map((id) => BUILDING_BY_ID[id]).filter(Boolean);
  const districtMovementBonus = trainingCity && def.domain === 'sea' ? state.tiles
    .filter((tile) => tile.cityId === trainingCity.id && tile.district?.complete && !tile.district.pillaged)
    .reduce((sum, tile) => sum + (DISTRICT_BY_ID[tile.district!.type]?.unitMovementBonus?.[def.class] ?? 0), 0) : 0;
  const logisticsBonus = civ?.policies.includes('logistics') && tile.owner === civ.id ? 1 : 0;
  const hicSuntMovementBonus = civ && goldenAgeDedicationApplies(civ, 'hicSuntDracones') &&
    (def.domain === 'sea' || !!tile && isWater(tile)) ? 2 : 0;
  const moves = Math.max(1, def.movement + (mods.movement ?? 0) + (def.domain === 'sea' ? (mods.navalMovement ?? 0) : 0) +
    (def.coastalMovementBonus && tile?.terrain === 'coast' ? def.coastalMovementBonus : 0) +
    (def.enemyTerritoryMovementBonus && civ && tile?.owner !== undefined && tile.owner !== civ.id &&
      isAtWar(state, civ.id, tile.owner) ? def.enemyTerritoryMovementBonus : 0) +
    (def.openTerrainMovementBonus && tile && !tile.hills &&
      !['forest', 'rainforest', 'marsh'].includes(tile.feature ?? '') ? def.openTerrainMovementBonus : 0) +
    greatPersonAuraMovementAt(state, owner, type, q, r) + logisticsBonus + districtMovementBonus + hicSuntMovementBonus +
    trainingBuildings.reduce((sum, building) => sum + (building.unitMovementBonus?.[def.class] ?? 0) +
      (building.id === 'ordu' && (def.cavalryRole === 'light' || def.cavalryRole === 'heavy') ? 1 : 0), 0) +
    (def.class === 'builder' && civ && goldenAgeDedicationApplies(civ, 'monumentality') ? 2 : 0) +
    (civ && goldenAgeDedicationApplies(civ, 'exodusEvangelists') &&
      ['missionary', 'apostle', 'inquisitor', 'guru'].includes(def.id) ? 2 : 0));
  const unit: Unit = {
    id: state.nextUnitId++,
    type,
    owner,
    q: tile.q,
    r: tile.r,
    hp: 100,
    ...(opts.formationSize ? { formationSize: opts.formationSize } : {}),
    ...(opts.noResourceMaintenance ? { noResourceMaintenance: true } : {}),
    moves: opts.fullMoves === false ? 0 : moves,
    maxMoves: moves,
    fortified: 0,
    fortifyTurns: 0,
    hasAttacked: false,
    xp: 0,
    level: 1,
    promotions: [],
  };
  if (def.freePromotionCount) unit.freePromotions = def.freePromotionCount;
  const mapucheGovernorXpBonus = civ?.civ === 'mapuche' && trainingCity && hasEstablishedGovernor(state, trainingCity.id)
    ? (trainingCity.originalOwner === civ.id ? 10 : 30) : 0;
  const trainedXpBonus = (def.combatXpBonusPct ?? 0) + mapucheGovernorXpBonus +
    trainingBuildings.reduce((sum, building) => sum + (building.combatXpBonus?.[def.class] ?? 0) +
      (building.combatXpBonusUnitTypes?.[type] ?? 0) +
      (building.id === 'ordu' && (def.class === 'cavalry' || def.class === 'siege') ? 25 : 0), 0);
  if (trainedXpBonus) unit.combatXpBonusPct = trainedXpBonus;
  if (def.charges || opts.charges !== undefined) {
    const religiousCharges = ['missionary', 'apostle'].includes(def.id)
      ? trainingBuildings.reduce((sum, building) => sum + (building.religiousSpreadCharges ?? 0), 0)
      : 0;
    const wonderSpreadCharges = ['missionary', 'apostle'].includes(def.id)
      ? state.tiles.filter((ownedTile) => ownedTile.owner === owner && !!ownedTile.wonder)
        .reduce((sum, ownedTile) => sum + (WONDER_BY_ID[ownedTile.wonder!]?.religiousSpreadCharges ?? 0), 0)
      : 0;
    unit.charges = (opts.charges ?? def.charges ?? 0) + (def.class === 'builder' ? (mods.builderCharges ?? 0) : 0) +
      (def.class === 'builder' && civ?.civ === 'china' && civ.leader === 'Qin Shi Huang' &&
        civ.leaderVariantId !== 'qinUnifier' ? 1 : 0) +
      (civ && goldenAgeDedicationApplies(civ, 'exodusEvangelists') &&
        ['missionary', 'apostle', 'inquisitor', 'guru'].includes(def.id) ? 2 : 0) +
      (civ?.civ === 'spain' && def.id === 'inquisitor' ? 1 : 0) +
      (gameHasExpansion(state, 'gatheringStorm') && civ?.civ === 'india' && def.id === 'missionary' ? 2 : 0) +
      (def.class === 'builder' && trainingCity && hasGovernorPromotion(state, trainingCity.id, 'liang', 'guildmaster') ? 1 : 0) +
      (def.id === 'militaryEngineer' ? (mods.militaryEngineerCharges ?? 0) : 0) + religiousCharges + wonderSpreadCharges;
  }
  if (trainingCity && def.strength && def.strength > 0 &&
      ['melee', 'ranged', 'antiCavalry', 'cavalry', 'siege', 'scout', 'navalMelee', 'navalRanged', 'navalRaider'].includes(def.class) &&
      hasGovernorPromotion(state, trainingCity.id, 'victor', 'embrasure')) {
    unit.freePromotions = (unit.freePromotions ?? 0) + 1;
  }
  if (opts.trainedInCity && civ && (def.strength ?? 0) > 0 &&
      Object.values(civ.diplomacy).some((relation) => {
        const alliance = allianceAgreement(relation, 'military');
        return !!alliance && alliance.turns > 0 && alliance.level >= 3;
      })) {
    unit.freePromotions = (unit.freePromotions ?? 0) + 1;
  }
  if (def.class === 'missionary') unit.religion = opts.religion ?? civ?.religion ?? undefined;
  if (type === 'apostle' && civ) {
    const wonderPromotion = state.tiles
      .filter((ownedTile) => ownedTile.owner === owner && ownedTile.wonder)
      .map((ownedTile) => WONDER_BY_ID[ownedTile.wonder!]?.apostlePromotion)
      .find((promotion): promotion is string => !!promotion);
    if (wonderPromotion) unit.promotions.push(wonderPromotion);
  }
  if (def.id === 'warriorMonk') unit.religion = opts.religion;
  if (def.id === 'warriorMonk' && trainingCity && hasGovernorPromotion(state, trainingCity.id, 'moksha', 'patronSaint')) {
    unit.patronSaintPromotionPending = true;
  }
  if (def.class === 'greatPerson') unit.greatPersonId = opts.greatPersonId;
  state.units.push(unit);
  return unit;
}

/** Pure placement check shared by purchase UI and actual unit spawning. */
export function findUnitSpawnTile(state: GameState, owner: number, type: string, q: number, r: number) {
  const def = UNIT_BY_ID[type];
  let tile = getTile(state, q, r);
  if (!def || !tile) return undefined;
  if (def.domain === 'air') {
    const city = state.cities.find((candidate) => candidate.owner === owner &&
      (candidate.q === q && candidate.r === r || tile?.cityId === candidate.id));
    return city ? availableAircraftBase(state, city) : undefined;
  }
  const probe: Unit = {
    id: -1, type, owner, q, r, hp: 100, moves: 0, maxMoves: 0,
    fortified: 0, fortifyTurns: 0, hasAttacked: false, xp: 0, level: 1, promotions: [],
  };
  if ((def.domain === 'sea' && !['coast', 'ocean', 'lake'].includes(tile.terrain)) ||
      (def.domain === 'land' && ['coast', 'ocean', 'lake'].includes(tile.terrain)) ||
      tile.terrain === 'mountain') {
    return nearestFreeTile(state, q, r, probe);
  }
  const occupants = state.units.filter((u) => u.q === tile!.q && u.r === tile!.r);
  if (occupants.length > 0 && !canEnterTile(state, probe, tile)) {
    tile = nearestFreeTile(state, q, r, probe);
  }
  return tile;
}

export function removeUnit(state: GameState, unit: Unit): void {
  if (unit.type === 'trader' && unit.tradeRouteId !== undefined) {
    const owner = state.civs.find((civ) => civ.id === unit.owner);
    if (owner) owner.tradeRoutes = owner.tradeRoutes.filter((route) => route.id !== unit.tradeRouteId);
  }
  delete unit.escortedBy;
  for (const passenger of state.units) if (passenger.escortedBy === unit.id) delete passenger.escortedBy;
  const i = state.units.findIndex((u) => u.id === unit.id);
  if (i >= 0) state.units.splice(i, 1);
}

export function unitMaxHp(): number {
  return 100;
}
