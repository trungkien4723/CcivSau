import { hasActivePolicy } from './government';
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
import { refreshRockBandPromotionOffers } from './rockBandPromotions';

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
  const orduMovementBonus = trainingBuildings.some((building) => building.id === 'ordu') &&
    (def.cavalryRole === 'light' || def.cavalryRole === 'heavy' || def.id === 'keshig') ? 1 : 0;
  const districtMovementBonus = trainingCity && def.domain === 'sea' ? state.tiles
    .filter((tile) => tile.cityId === trainingCity.id && tile.district?.complete && !tile.district.pillaged)
    .reduce((sum, tile) => sum + (DISTRICT_BY_ID[tile.district!.type]?.unitMovementBonus?.[def.class] ?? 0), 0) : 0;
  const logisticsBonus = civ && hasActivePolicy(civ, 'logistics') && tile.owner === civ.id ? 1 : 0;
  const hicSuntMovementBonus = civ && goldenAgeDedicationApplies(civ, 'hicSuntDracones') &&
    (def.domain === 'sea' || !!tile && isWater(tile)) ? 2 : 0;
  const moves = Math.max(1, def.movement + (mods.movement ?? 0) + (def.domain === 'sea' ? (mods.navalMovement ?? 0) : 0) +
    (def.coastalMovementBonus && tile?.terrain === 'coast' ? def.coastalMovementBonus : 0) +
    (def.enemyTerritoryMovementBonus && civ && tile?.owner !== undefined && tile.owner !== civ.id &&
      isAtWar(state, civ.id, tile.owner) ? def.enemyTerritoryMovementBonus : 0) +
    (def.openTerrainMovementBonus && tile && !tile.hills &&
      !['forest', 'rainforest', 'marsh'].includes(tile.feature ?? '') ? def.openTerrainMovementBonus : 0) +
    greatPersonAuraMovementAt(state, owner, type, q, r) + logisticsBonus + districtMovementBonus + hicSuntMovementBonus +
    trainingBuildings.reduce((sum, building) => sum + (building.unitMovementBonus?.[def.class] ?? 0), 0) +
    orduMovementBonus +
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
    ...(orduMovementBonus ? { orduMovementBonus } : {}),
    ...(districtMovementBonus ? { royalDockyardMovementBonus: districtMovementBonus } : {}),
    fortified: 0,
    fortifyTurns: 0,
    hasAttacked: false,
    xp: 0,
    level: 1,
    promotions: [],
  };
  if (def.freePromotionCount) unit.freePromotions = def.freePromotionCount;
  if (type === 'rockBand') refreshRockBandPromotionOffers(state, unit);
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
  if (type === 'missionary' && civ?.civ === 'khmer' && trainingBuildings.some((building) => building.id === 'prasat')) {
    unit.relicOnTheologicalDeath = true;
  }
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

/** Spawn a free unit reward now, or preserve it until a legal tile opens. */
export function grantFreeUnitOrQueue(
  state: GameState,
  owner: number,
  type: string,
  q: number,
  r: number,
  opts: { trainedInCity?: boolean; noResourceMaintenance?: boolean; religion?: number; combatStrengthBonus?: number; preferSourceTile?: boolean } = {},
): Unit | null {
  const { combatStrengthBonus = 0, preferSourceTile = false, ...spawnOptions } = opts;
  const unit = spawnUnit(state, owner, type, q, r, spawnOptions);
  if (unit) {
    if (combatStrengthBonus) unit.leaderCombatStrengthBonus = (unit.leaderCombatStrengthBonus ?? 0) + combatStrengthBonus;
    return unit;
  }
  const civ = getCiv(state, owner);
  if (!civ || !UNIT_BY_ID[type]) return null;
  const tile = getTile(state, q, r);
  const sourceCity = state.cities.find((city) => city.owner === owner && city.q === q && city.r === r) ??
    (tile?.cityId === undefined ? undefined : state.cities.find((city) => city.id === tile.cityId && city.owner === owner));
  civ.pendingFreeUnitGrants ??= [];
  civ.pendingFreeUnitGrants.push({
    unitType: type,
    ...(sourceCity ? { cityId: sourceCity.id } : {}),
    ...(preferSourceTile ? { preferredQ: q, preferredR: r } : {}),
    ...spawnOptions,
    ...(combatStrengthBonus ? { combatStrengthBonus } : {}),
  });
  if (civ.isHuman) state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
    text: `Free ${UNIT_BY_ID[type].name} reward is waiting for an available deployment tile.`,
    type: 'good', q, r,
  });
  return null;
}

/** Retry serialized free-unit rewards after players have had a chance to clear spawn tiles. */
export function processPendingFreeUnitGrants(state: GameState): void {
  for (const civ of state.civs) {
    if (!civ.pendingFreeUnitGrants?.length) continue;
    let index = 0;
    while (index < civ.pendingFreeUnitGrants.length) {
      const grant = civ.pendingFreeUnitGrants[index];
      if (!UNIT_BY_ID[grant.unitType]) {
        civ.pendingFreeUnitGrants.splice(index, 1);
        continue;
      }
      const preferredCity = grant.cityId === undefined ? undefined :
        state.cities.find((city) => city.id === grant.cityId && city.owner === civ.id);
      const cities = [
        ...(preferredCity ? [preferredCity] : []),
        ...state.cities.filter((city) => city.owner === civ.id && city.id !== preferredCity?.id)
          .sort((a, b) => Number(b.isCapital) - Number(a.isCapital) || a.id - b.id),
      ];
      let unit: Unit | null = null;
      if (grant.preferredQ !== undefined && grant.preferredR !== undefined) {
        const preferredTile = getTile(state, grant.preferredQ, grant.preferredR);
        if (preferredTile?.owner === civ.id) {
          unit = spawnUnit(state, civ.id, grant.unitType, preferredTile.q, preferredTile.r, {
            ...(grant.trainedInCity ? { trainedInCity: true } : {}),
            ...(grant.noResourceMaintenance ? { noResourceMaintenance: true } : {}),
            ...(grant.religion !== undefined ? { religion: grant.religion } : {}),
          });
        }
      }
      for (const city of cities) {
        if (unit) break;
        unit = spawnUnit(state, civ.id, grant.unitType, city.q, city.r, {
          ...(grant.trainedInCity ? { trainedInCity: true } : {}),
          ...(grant.noResourceMaintenance ? { noResourceMaintenance: true } : {}),
          ...(grant.religion !== undefined ? { religion: grant.religion } : {}),
        });
        if (unit) break;
      }
      if (!unit) break;
      if (grant.combatStrengthBonus) {
        unit.leaderCombatStrengthBonus = (unit.leaderCombatStrengthBonus ?? 0) + grant.combatStrengthBonus;
      }
      civ.pendingFreeUnitGrants.splice(index, 1);
      if (civ.isHuman) state.notifications.push({
        id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `A free ${UNIT_BY_ID[grant.unitType].name} reward has been deployed.`,
        type: 'good', q: unit.q, r: unit.r,
      });
    }
    if (!civ.pendingFreeUnitGrants.length) delete civ.pendingFreeUnitGrants;
  }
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

export function removeUnit(state: GameState, unit: Unit, cause?: 'combat'): void {
  if (cause === 'combat' && gameHasExpansion(state, 'riseAndFall') && UNIT_BY_ID[unit.type]?.domain === 'sea') {
    const tile = getTile(state, unit.q, unit.r);
    if (tile && isWater(tile) && !tile.resource && !tile.antiquitySite && !tile.district && !tile.wonder && !tile.naturalWonder) {
      const owner = getCiv(state, unit.owner);
      tile.antiquitySite = {
        kind: 'shipwreck',
        era: UNIT_BY_ID[unit.type]?.era ?? owner?.era ?? state.worldEra,
        originCivId: unit.owner,
      };
    }
  }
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
