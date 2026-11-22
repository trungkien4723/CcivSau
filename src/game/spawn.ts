import type { GameState, Unit } from './types';
import { UNIT_BY_ID } from './data/units';
import { civMods } from './mods';
import { getCiv, getTile, nearestFreeTile } from './map';

export function spawnUnit(
  state: GameState,
  owner: number,
  type: string,
  q: number,
  r: number,
  opts: { fullMoves?: boolean; religion?: number } = {},
): Unit | null {
  const def = UNIT_BY_ID[type];
  if (!def) return null;
  let tile = getTile(state, q, r);
  if (!tile) return null;
  const probe: Unit = {
    id: -1, type, owner, q, r, hp: 100, moves: 0, maxMoves: 0,
    fortified: 0, fortifyTurns: 0, hasAttacked: false, xp: 0, level: 1, promotions: [],
  };
  if (!tile || (def.domain === 'sea' && !['coast', 'ocean', 'lake'].includes(tile.terrain)) ||
      (def.domain === 'land' && ['coast', 'ocean', 'lake'].includes(tile.terrain)) ||
      tile.terrain === 'mountain') {
    const free = nearestFreeTile(state, q, r, probe);
    if (!free) return null;
    tile = free;
  } else {
    const occupants = state.units.filter((u) => u.q === tile!.q && u.r === tile!.r);
    if (occupants.length > 0) {
      const free = nearestFreeTile(state, q, r, probe);
      if (free) tile = free;
    }
  }
  const civ = getCiv(state, owner);
  const mods = civ ? civMods(state, civ) : {};
  const moves = Math.max(1, def.movement + (mods.movement ?? 0));
  const unit: Unit = {
    id: state.nextUnitId++,
    type,
    owner,
    q: tile.q,
    r: tile.r,
    hp: 100,
    moves: opts.fullMoves === false ? 0 : moves,
    maxMoves: moves,
    fortified: 0,
    fortifyTurns: 0,
    hasAttacked: false,
    xp: 0,
    level: 1,
    promotions: [],
  };
  if (def.charges) unit.charges = def.charges + (def.class === 'builder' ? (mods.builderCharges ?? 0) : 0);
  if (def.class === 'missionary') unit.religion = opts.religion ?? civ?.religion ?? undefined;
  state.units.push(unit);
  return unit;
}

export function removeUnit(state: GameState, unit: Unit): void {
  const i = state.units.findIndex((u) => u.id === unit.id);
  if (i >= 0) state.units.splice(i, 1);
}

export function unitMaxHp(): number {
  return 100;
}
