import type { GameState, Unit } from './types';
import { GREAT_PERSON_BY_ID } from './data/greatPeople';
import { UNIT_BY_ID } from './data/units';
import { getTile, tileDistance } from './map';

function greatPersonAuraSources(state: GameState, owner: number, type: string, q: number, r: number, excludeUnitId?: number) {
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
    return [aura];
  });
}

export function greatPersonAuraCombatStrength(state: GameState, unit: Unit): number {
  return Math.max(0, ...greatPersonAuraSources(state, unit.owner, unit.type, unit.q, unit.r, unit.id)
    .map((aura) => aura.combatStrength ?? 0));
}

export function greatPersonAuraMovement(state: GameState, unit: Unit): number {
  return Math.max(0, ...greatPersonAuraSources(state, unit.owner, unit.type, unit.q, unit.r, unit.id)
    .map((aura) => aura.movement ?? 0));
}

export function greatPersonAuraMovementAt(state: GameState, owner: number, type: string, q: number, r: number): number {
  return Math.max(0, ...greatPersonAuraSources(state, owner, type, q, r).map((aura) => aura.movement ?? 0));
}
