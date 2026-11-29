import type { Civ, GameState } from './types';
import { COMANDANTE_GENERALS } from './data/greatPeople';
import { RNG } from './rng';
import { spawnUnit } from './spawn';

function spawnPendingComandante(state: GameState, civ: Civ): boolean {
  const personId = civ.pendingComandanteGeneralIds?.[0];
  if (!personId) return false;
  const cities = state.cities.filter((city) => city.owner === civ.id)
    .sort((a, b) => Number(b.isCapital) - Number(a.isCapital) || a.id - b.id);
  for (const city of cities) {
    const unit = spawnUnit(state, civ.id, 'greatGeneral', city.q, city.r, {
      greatPersonId: personId, charges: 1,
    });
    if (!unit) continue;
    civ.comandanteGeneralsGranted ??= [];
    civ.comandanteGeneralsGranted.push(personId);
    civ.pendingComandanteGeneralIds!.shift();
    if (!civ.pendingComandanteGeneralIds!.length) delete civ.pendingComandanteGeneralIds;
    if (civ.isHuman) {
      const name = COMANDANTE_GENERALS.find((person) => person.id === personId)?.name ?? 'Comandante General';
      state.notifications.push({ id: state.nextNotificationId++, turn: state.turn, civ: civ.id,
        text: `${name} joins your army.`, type: 'good', q: unit.q, r: unit.r });
    }
    return true;
  }
  return false;
}

/** Bolívar receives one new, non-repeating Comandante when the ruleset advances an era. */
export function grantComandanteGeneral(state: GameState, civ: Civ): void {
  if (civ.civ !== 'granColombia' || !civ.alive) return;
  const granted = new Set([...(civ.comandanteGeneralsGranted ?? []), ...(civ.pendingComandanteGeneralIds ?? [])]);
  const available = COMANDANTE_GENERALS.filter((person) => !granted.has(person.id));
  if (!available.length) return;
  const rng = new RNG(state.rngState);
  civ.pendingComandanteGeneralIds ??= [];
  civ.pendingComandanteGeneralIds.push(rng.pick(available).id);
  state.rngState = rng.state;
  spawnPendingComandante(state, civ);
}

/** Retry a blocked era grant after units move and the map has room again. */
export function processPendingComandanteGenerals(state: GameState): void {
  for (const civ of state.civs) {
    if (!civ.alive) continue;
    while (civ.pendingComandanteGeneralIds?.length && spawnPendingComandante(state, civ)) { /* drain available grants */ }
  }
}
