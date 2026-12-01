import type { GameState, Unit } from './types';
import { UNIT_BY_ID } from './data/units';
import { getCiv, hasCivic } from './map';
import type { City, UnitDef } from './types';
import { BUILDING_BY_ID } from './data/buildings';
import { hexDistance } from './hex';
import { GREAT_PERSON_BY_ID } from './data/greatPeople';
import { removeUnit } from './spawn';

export type FormationKind = 'corps' | 'army' | 'fleet' | 'armada';

export function greatGeneralFormationTargets(state: GameState, general: Unit): Unit[] {
  const person = GREAT_PERSON_BY_ID[general.greatPersonId ?? ''];
  if (general.type !== 'greatGeneral' || !person?.retireToFormationSize || general.moves <= 0 || (general.charges ?? 0) <= 0) return [];
  return state.units.filter((unit) => {
    const def = UNIT_BY_ID[unit.type];
    return unit.owner === general.owner && def?.domain === 'land' && !!(def.strength || def.rangedStrength || def.bombardStrength) &&
      unit.leviedFrom === undefined && unit.type !== 'giantDeathRobot' && (unit.formationSize ?? 1) === 1;
  });
}

export function retireGreatGeneralToFormation(state: GameState, general: Unit, targetId: number): { ok: boolean; kind?: FormationKind; reason?: string } {
  const person = GREAT_PERSON_BY_ID[general.greatPersonId ?? ''];
  const target = greatGeneralFormationTargets(state, general).find((unit) => unit.id === targetId);
  const size = person?.retireToFormationSize;
  if (!target || !size) return { ok: false, reason: 'Choose an eligible owned military land unit to receive this Great General’s formation.' };
  target.formationSize = size;
  const civ = getCiv(state, general.owner);
  const def = UNIT_BY_ID[target.type];
  if (civ && def) {
    const bonus = size === 3 ? 17 : 10;
    if (def.strength) civ.flags['strongestUnitStrengthBuilt'] = Math.max(civ.flags['strongestUnitStrengthBuilt'] ?? 0, def.strength + bonus);
    if (def.rangedStrength) civ.flags['strongestRangedStrengthBuilt'] = Math.max(civ.flags['strongestRangedStrengthBuilt'] ?? 0, def.rangedStrength + bonus);
  }
  const kind: FormationKind = size === 3 ? 'army' : 'corps';
  removeUnit(state, general);
  state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: general.owner,
    text: `${person.name} retired and formed a ${kind} from ${def?.name ?? target.type}.`,
    type: 'good', q: target.q, r: target.r,
  });
  return { ok: true, kind };
}

export function greatAdmiralFormationTargets(state: GameState, admiral: Unit): Unit[] {
  const person = GREAT_PERSON_BY_ID[admiral.greatPersonId ?? ''];
  if (admiral.type !== 'greatAdmiral' || !(person?.retireToFleet || person?.retireToArmada) || admiral.moves <= 0 || (admiral.charges ?? 0) <= 0) return [];
  return state.units.filter((unit) => {
    const def = UNIT_BY_ID[unit.type];
    return unit.owner === admiral.owner && def?.domain === 'sea' && !!(def.strength || def.rangedStrength || def.bombardStrength) &&
      unit.leviedFrom === undefined && (unit.formationSize ?? 1) === 1 &&
      hexDistance(admiral.q, admiral.r, unit.q, unit.r) <= 2;
  });
}

export function retireGreatAdmiralToFleet(state: GameState, admiral: Unit, targetId: number): { ok: boolean; kind?: FormationKind; reason?: string } {
  const person = GREAT_PERSON_BY_ID[admiral.greatPersonId ?? ''];
  const target = greatAdmiralFormationTargets(state, admiral).find((unit) => unit.id === targetId);
  if (!(person?.retireToFleet || person?.retireToArmada) || !target) return { ok: false, reason: 'Choose an eligible owned naval military unit within 2 tiles.' };
  const size = person.retireToArmada ? 3 : 2;
  const kind: FormationKind = size === 3 ? 'armada' : 'fleet';
  target.formationSize = size;
  const civ = getCiv(state, admiral.owner);
  const def = UNIT_BY_ID[target.type];
  if (civ && def) {
    const bonus = size === 3 ? 17 : 10;
    if (def.strength) civ.flags['strongestUnitStrengthBuilt'] = Math.max(civ.flags['strongestUnitStrengthBuilt'] ?? 0, def.strength + bonus);
    if (def.rangedStrength) civ.flags['strongestRangedStrengthBuilt'] = Math.max(civ.flags['strongestRangedStrengthBuilt'] ?? 0, def.rangedStrength + bonus);
  }
  removeUnit(state, admiral);
  state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: admiral.owner,
    text: `${person.name} retired and formed an ${kind === 'armada' ? 'Armada' : 'Fleet'} from ${def?.name ?? target.type}.`,
    type: 'good', q: target.q, r: target.r,
  });
  return { ok: true, kind };
}

export function formationKind(unit: Unit): FormationKind | undefined {
  const def = UNIT_BY_ID[unit.type];
  if (!def || !(def.strength || def.rangedStrength || def.bombardStrength) || unit.leviedFrom !== undefined || unit.type === 'giantDeathRobot') return undefined;
  const size = unit.formationSize ?? 1;
  if (def.domain === 'sea') return size === 3 ? 'armada' : size === 2 ? 'fleet' : undefined;
  return size === 3 ? 'army' : size === 2 ? 'corps' : undefined;
}

export function formationCombatBonus(state: GameState, unit: Unit): number {
  const kind = formationKind(unit);
  const standardBonus = kind === 'corps' || kind === 'fleet' ? 10 : kind === 'army' || kind === 'armada' ? 17 : 0;
  const owner = getCiv(state, unit.owner);
  const shakaBonus = owner?.civ === 'zulu' && owner.leader === 'Shaka' &&
    (kind === 'corps' || kind === 'army') ? 5 : 0;
  const jongBonus = owner?.civ === 'indonesia' && unit.type === 'jong' &&
    (kind !== undefined || state.units.some((candidate) => candidate.escortedBy === unit.id &&
      candidate.owner === unit.owner && candidate.q === unit.q && candidate.r === unit.r)) ? 5 : 0;
  return standardBonus + shakaBonus + jongBonus;
}

export function formationBlocker(state: GameState, unit: Unit): string | undefined {
  const civ = getCiv(state, unit.owner);
  const def = UNIT_BY_ID[unit.type];
  if (!civ || !def || !(def.strength || def.rangedStrength || def.bombardStrength) || unit.leviedFrom !== undefined || unit.type === 'giantDeathRobot') {
    return 'Only owned military units can form Corps, Armies, Fleets, or Armadas.';
  }
  const size = unit.formationSize ?? 1;
  if (size >= 3) return 'This unit is already in a full formation.';
  const nextSize = size + 1;
  const shaka = civ.civ === 'zulu' && civ.leader === 'Shaka';
  const requiredCivic = shaka && def.domain === 'land'
    ? nextSize === 2 ? 'mercenaries' : 'nationalism'
    : def.domain === 'sea'
    ? civ.civ === 'spain' ? 'mercantilism' : nextSize === 2 ? 'mercantilism' : 'mobilization'
    : nextSize === 2 ? 'nationalism' : 'mobilization';
  if (!hasCivic(civ, requiredCivic)) return `Requires the ${requiredCivic} Civic.`;
  const partner = state.units.find((candidate) => candidate.id !== unit.id && candidate.owner === unit.owner &&
    candidate.type === unit.type && hexDistance(candidate.q, candidate.r, unit.q, unit.r) <= 1 &&
    candidate.leviedFrom === undefined && (candidate.formationSize ?? 1) === 1);
  if (!partner) {
    const name = def.domain === 'sea' ? (nextSize === 2 ? 'Fleet' : 'Armada') : (nextSize === 2 ? 'Corps' : 'Army');
    return `A matching unformed ${def.name} must be on this or an adjacent tile to create a ${name}.`;
  }
  return undefined;
}

export function formMilitaryFormation(state: GameState, unit: Unit): { ok: boolean; kind?: FormationKind; reason?: string } {
  const reason = formationBlocker(state, unit);
  if (reason) return { ok: false, reason };
  const partner = state.units.find((candidate) => candidate.id !== unit.id && candidate.owner === unit.owner &&
    candidate.type === unit.type && hexDistance(candidate.q, candidate.r, unit.q, unit.r) <= 1 &&
    candidate.leviedFrom === undefined && (candidate.formationSize ?? 1) === 1)!;
  const nextSize = (unit.formationSize ?? 1) + 1;
  // Civ VI keeps the more experienced unit's experience and promotions.
  // The selected unit remains the surviving unit, with its location and turn state.
  if (partner.xp > unit.xp) {
    unit.xp = partner.xp;
    unit.level = partner.level;
    unit.promotions = [...partner.promotions];
    unit.freePromotions = partner.freePromotions;
    unit.combatXpBonusPct = partner.combatXpBonusPct;
  }
  unit.greatPersonCombatStrengthBonus = Math.max(
    unit.greatPersonCombatStrengthBonus ?? 0,
    partner.greatPersonCombatStrengthBonus ?? 0,
  );
  unit.formationSize = nextSize as 2 | 3;
  const civ = getCiv(state, unit.owner);
  const def = UNIT_BY_ID[unit.type];
  if (civ && def) {
    const bonus = nextSize === 3 ? 17 : 10;
    if (def.strength) civ.flags['strongestUnitStrengthBuilt'] = Math.max(civ.flags['strongestUnitStrengthBuilt'] ?? 0, def.strength + bonus);
    if (def.rangedStrength) civ.flags['strongestRangedStrengthBuilt'] = Math.max(civ.flags['strongestRangedStrengthBuilt'] ?? 0, def.rangedStrength + bonus);
  }
  state.units = state.units.filter((candidate) => candidate.id !== partner.id);
  return { ok: true, kind: formationKind(unit) };
}

export function formationMaintenanceMultiplier(unit: Unit): number {
  const size = unit.formationSize ?? 1;
  return size === 3 ? 2 : size === 2 ? 1.5 : 1;
}

export function formationProductionBlocker(state: GameState, city: City, def: UnitDef, size: 2 | 3): string | undefined {
  const civ = getCiv(state, city.owner);
  if (!civ || !(def.strength || def.rangedStrength || def.bombardStrength) || def.id === 'giantDeathRobot') {
    return 'Only eligible military units can be trained as formations.';
  }
  const naval = def.domain === 'sea';
  const isShaka = civ.civ === 'zulu' && civ.leader === 'Shaka';
  const required = isShaka && !naval
    ? size === 2 ? ['mercenaries'] : ['nationalism']
    : civ.civ === 'spain' && naval ? ['mercantilism'] :
    size === 3 ? ['mobilization', naval ? 'mercantilism' : 'nationalism'] :
      [naval ? 'mercantilism' : 'nationalism'];
  const missing = required.find((civic) => !hasCivic(civ, civic));
  if (missing) return `Requires the ${missing} Civic.`;
  const building = naval ? 'seaport' : 'militaryAcademy';
  const activeBuildings = [
    ...city.buildings.filter((id) => !city.pillagedBuildings?.includes(id)),
    ...state.tiles.filter((tile) => tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged)
      .flatMap((tile) => (tile.district?.buildings ?? []).filter((id) => !tile.district?.pillagedBuildings?.includes(id))),
  ];
  const hasTrainingBuilding = activeBuildings.some((id) => id === building || BUILDING_BY_ID[id]?.replaces === building);
  const hasZuluIkanda = isShaka && !naval && state.tiles.some((tile) => tile.cityId === city.id &&
    tile.district?.type === 'ikanda' && tile.district.complete && !tile.district.pillaged);
  if (!hasTrainingBuilding && !hasZuluIkanda) {
    return `Requires a ${naval ? 'Seaport' : 'Military Academy'} in this city.`;
  }
  return undefined;
}
