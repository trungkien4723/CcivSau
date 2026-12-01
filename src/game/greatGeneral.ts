import type { GameState, GreatPersonDef, Unit } from './types';
import { GREAT_PERSON_BY_ID } from './data/greatPeople';
import { UNIT_BY_ID } from './data/units';
import { getTile, tileDistance } from './map';

type MilitaryAura = NonNullable<GreatPersonDef['militaryAura']>;
type AuraSource = { aura: MilitaryAura; stackGroup: 'comandante' | 'standard' };

function greatPersonAuraSources(state: GameState, owner: number, type: string, q: number, r: number, excludeUnitId?: number): AuraSource[] {
  const definition = UNIT_BY_ID[type];
  if (!definition || definition.class === 'greatPerson' ||
      definition.class === 'support' || !definition.strength) return [];
  const tile = getTile(state, q, r);
  if (!tile) return [];
  return state.units.flatMap((general) => {
    const aura = GREAT_PERSON_BY_ID[general.greatPersonId ?? '']?.militaryAura;
    const expectedType = aura?.domain === 'sea' ? 'greatAdmiral' : 'greatGeneral';
    if (general.id === excludeUnitId || general.type !== expectedType || general.owner !== owner || general.hp <= 0) return [];
    const generalTile = getTile(state, general.q, general.r);
    if (!aura || (aura.domain ?? 'land') !== definition.domain || !generalTile || !aura.unitEras.includes(definition.era) ||
        tileDistance(tile, generalTile) > aura.range) return [];
    return [{ aura, stackGroup: general.greatPersonId?.startsWith('comandante_') ? 'comandante' : 'standard' }];
  });
}

function summedAura(state: GameState, owner: number, type: string, q: number, r: number, field: 'combatStrength' | 'movement', excludeUnitId?: number): number {
  const byStackGroup = new Map<AuraSource['stackGroup'], number>();
  for (const { aura, stackGroup } of greatPersonAuraSources(state, owner, type, q, r, excludeUnitId)) {
    // Comandante Generals use a separate passive modifier and stack with
    // ordinary Great Generals; duplicate auras within either group do not.
    byStackGroup.set(stackGroup, Math.max(byStackGroup.get(stackGroup) ?? 0, aura[field] ?? 0));
  }
  return [...byStackGroup.values()].reduce((sum, amount) => sum + amount, 0);
}

export function greatPersonAuraCombatStrength(state: GameState, unit: Unit): number {
  return summedAura(state, unit.owner, unit.type, unit.q, unit.r, 'combatStrength', unit.id);
}

export function greatPersonAuraMovement(state: GameState, unit: Unit): number {
  return summedAura(state, unit.owner, unit.type, unit.q, unit.r, 'movement', unit.id);
}

export function greatPersonAuraMovementAt(state: GameState, owner: number, type: string, q: number, r: number): number {
  return summedAura(state, owner, type, q, r, 'movement');
}
