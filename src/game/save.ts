import type { GameState } from './types';
import { createGame } from './state';

export const SAVE_VERSION = 1;
const SAVE_KEY = 'civsau-save-v1';
const AUTOSAVE_KEY = 'civsau-autosave-v1';

export function serializeGame(state: GameState): string {
  return JSON.stringify({ version: SAVE_VERSION, savedAt: Date.now(), state });
}

export function deserializeGame(raw: string): GameState {
  const parsed = JSON.parse(raw) as { version?: number; state?: GameState };
  if (!parsed.state) throw new Error('Invalid save file.');
  const state = parsed.state;
  if (!state.tiles || !state.civs || !state.units) throw new Error('Save file is missing game data.');
  // Fill fields added in later versions so old saves keep working.
  state.version = state.version ?? SAVE_VERSION;
  state.notifications = state.notifications ?? [];
  state.religions = state.religions ?? [];
  state.stats = state.stats ?? { unitsBuilt: 0, citiesFounded: 0, battlesWon: 0, techsResearched: 0, wondersBuilt: 0 };
  for (const civ of state.civs) {
    civ.techProgress = civ.techProgress ?? {};
    civ.civicProgressMap = civ.civicProgressMap ?? {};
    civ.boosts = civ.boosts ?? {};
    civ.inspirations = civ.inspirations ?? {};
    civ.tourismPressure = civ.tourismPressure ?? {};
    civ.bonusMods = civ.bonusMods ?? {};
    civ.greatPeoplePoints = civ.greatPeoplePoints ?? {};
    civ.greatPeopleRecruited = civ.greatPeopleRecruited ?? [];
    civ.flags = civ.flags ?? {};
    civ.atWarWith = civ.atWarWith ?? [];
    civ.spaceship = civ.spaceship ?? { satellite: false, moon: false, mars: false };
  }
  return state;
}

function storage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function saveGame(state: GameState, slot = SAVE_KEY): boolean {
  const s = storage();
  if (!s) return false;
  try {
    s.setItem(slot, serializeGame(state));
    return true;
  } catch {
    return false;
  }
}

export function loadGame(slot = SAVE_KEY): GameState | null {
  const s = storage();
  if (!s) return null;
  const raw = s.getItem(slot);
  if (!raw) return null;
  try {
    return deserializeGame(raw);
  } catch {
    return null;
  }
}

export function hasSave(slot = SAVE_KEY): boolean {
  return !!storage()?.getItem(slot);
}

export function deleteSave(slot = SAVE_KEY): void {
  storage()?.removeItem(slot);
}

export function autosave(state: GameState): boolean {
  return saveGame(state, AUTOSAVE_KEY);
}

export function loadAutosave(): GameState | null {
  return loadGame(AUTOSAVE_KEY);
}

export function downloadSave(state: GameState): void {
  const raw = serializeGame(state);
  const blob = new Blob([raw], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `civsau-turn-${state.turn}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function uploadSave(file: File): Promise<GameState> {
  const text = await file.text();
  return deserializeGame(text);
}

export { createGame };
