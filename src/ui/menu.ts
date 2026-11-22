import type { GameState, NewGameOptions } from '../game/types';
import { CIVS } from '../game/data/civs';
import { DIFFICULTIES } from '../game/data/cityStates';
import { createGame } from '../game/state';
import { hasSave, loadGame, loadAutosave, uploadSave } from '../game/save';
import { button, el, modal, toast } from './dom';
import { ERA_ICON } from './icons';

interface MenuOptions {
  onStart: (state: GameState) => void;
}

interface StoredSettings {
  humanCiv: string;
  civCount: number;
  cityStateCount: number;
  difficulty: string;
  mapType: 'continents' | 'pangaea' | 'archipelago';
  gameSpeed: number;
  mapSize: 'small' | 'standard' | 'large';
}

const SETTINGS_KEY = 'civsau-settings-v1';

const DEFAULT_SETTINGS: StoredSettings = {
  humanCiv: 'rome',
  civCount: 6,
  cityStateCount: 6,
  difficulty: 'prince',
  mapType: 'continents',
  gameSpeed: 1,
  mapSize: 'standard',
};

function loadSettings(): StoredSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<StoredSettings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(s: StoredSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // Ignore storage failures.
  }
}

function sizeFor(size: StoredSettings['mapSize']): { width: number; height: number } {
  if (size === 'small') return { width: 52, height: 36 };
  if (size === 'large') return { width: 86, height: 56 };
  return { width: 68, height: 44 };
}

export function showMainMenu(root: HTMLElement, opts: MenuOptions): void {
  root.innerHTML = '';
  const settings = loadSettings();
  const menu = el('div', { className: 'menu-screen' });
  const hero = el('div', { className: 'menu-hero' },
    el('div', { className: 'logo-mark', text: '⬢' }),
    el('h1', { className: 'logo', text: 'CivSau' }),
    el('p', { className: 'tagline', text: 'Build a civilization to stand the test of time.' }),
    el('p', { className: 'menu-sub', text: 'An open-source 4X strategy game inspired by Civilization VI. Explore, expand, exploit, and exterminate — on the web and on Android.' }),
  );

  const actions = el('div', { className: 'menu-actions' });
  if (hasSave()) {
    actions.append(button('▶  Continue', 'btn btn-primary btn-lg', () => {
      const state = loadGame() ?? loadAutosave();
      if (state) opts.onStart(state);
      else toast('No save could be loaded.', 'bad');
    }));
  }
  actions.append(
    button('✦  New Game', `btn btn-lg ${hasSave() ? 'btn-ghost' : 'btn-primary'}`, () => showSetup(menu, settings, opts)),
    button('📁  Load Save File', 'btn btn-ghost btn-lg', () => importSave(opts)),
    button('ⓘ  About', 'btn btn-ghost btn-lg', () => showAbout()),
  );

  const features = el('div', { className: 'menu-features' },
    feature('🗺️', 'Hex world', 'Procedurally generated continents, islands, rivers, resources and natural wonders.'),
    feature('🏛️', 'Deep empires', 'Districts, wonders, governments, policy cards, religions, great people and trade.'),
    feature('⚔️', 'Many paths', 'Domination, science, culture, religion and score victories against a capable AI.'),
    feature('📱', 'Play anywhere', 'Installable PWA for desktop and Android. Saves stay on your device.'),
  );

  menu.append(hero, actions, features,
    el('div', { className: 'menu-footer' },
      el('span', { text: 'GPL-3.0-or-later · Original code and art · Inspired by Civilization VI and Unciv' }),
    ),
  );
  root.append(menu);
}

function feature(icon: string, title: string, desc: string): HTMLElement {
  return el('div', { className: 'feature-card' },
    el('div', { className: 'feature-icon', text: icon }),
    el('div', {},
      el('h3', { text: title }),
      el('p', { text: desc }),
    ),
  );
}

function showSetup(parent: HTMLElement, initial: StoredSettings, opts: MenuOptions): void {
  const settings = { ...initial };
  parent.innerHTML = '';
  const screen = el('div', { className: 'setup-screen' });
  const head = el('div', { className: 'setup-head' },
    el('div', {},
      el('h1', { className: 'setup-title', text: 'New Game' }),
      el('p', { className: 'muted', text: 'Choose your civilization and shape the world.' }),
    ),
    button('← Back', 'btn btn-ghost', () => showMainMenu(parent.parentElement as HTMLElement ?? document.body, opts)),
  );

  const civGrid = el('div', { className: 'civ-grid' });
  const renderCivs = () => {
    civGrid.innerHTML = '';
    for (const civ of CIVS) {
      const selected = settings.humanCiv === civ.id;
      const card = el('button', {
        className: `civ-card ${selected ? 'selected' : ''}`,
        style: { '--civ-color': civ.color, '--civ-color2': civ.color2 },
        onclick: () => {
          settings.humanCiv = civ.id;
          renderCivs();
        },
      },
        el('div', { className: 'civ-flag', text: civ.adjective.charAt(0) }),
        el('div', { className: 'civ-card-body' },
          el('div', { className: 'civ-card-name', text: civ.name }),
          el('div', { className: 'civ-card-leader', text: `${civ.leader} · ${civ.leaderTitle}` }),
          el('div', { className: 'civ-card-ability', text: civ.abilityName }),
        ),
      );
      civGrid.append(card);
    }
  };
  renderCivs();

  const selectedInfo = el('div', { className: 'selected-civ-info' });
  const renderInfo = () => {
    const civ = CIVS.find((c) => c.id === settings.humanCiv) ?? CIVS[0];
    selectedInfo.innerHTML = '';
    selectedInfo.append(
      el('div', { className: 'civ-flag big', style: { '--civ-color': civ.color }, text: civ.adjective.charAt(0) }),
      el('div', {},
        el('h2', { text: `${civ.leader} of ${civ.name}` }),
        el('div', { className: 'ability-line', text: `${civ.abilityName}: ${civ.abilityDesc}` }),
        el('div', { className: 'muted small', text: `Agenda: ${civ.agenda}` }),
      ),
    );
  };
  renderInfo();

  const controls = el('div', { className: 'setup-controls' });
  const addSelect = (label: string, value: string, options: { value: string; label: string }[], onChange: (v: string) => void) => {
    const sel = el('select', { className: 'select', onchange: (ev) => onChange((ev.target as HTMLSelectElement).value) });
    for (const o of options) {
      const option = el('option', { text: o.label, attrs: { value: o.value } });
      if (o.value === value) option.selected = true;
      sel.append(option);
    }
    controls.append(el('label', { className: 'field' }, el('span', { text: label }), sel));
  };
  const addNumber = (label: string, value: number, min: number, max: number, onChange: (v: number) => void) => {
    const input = el('input', {
      className: 'input',
      attrs: { type: 'number', min, max, value },
      onchange: (ev) => onChange(Number((ev.target as HTMLInputElement).value)),
    });
    controls.append(el('label', { className: 'field' }, el('span', { text: label }), input));
  };

  addSelect('Civilization', settings.humanCiv, CIVS.map((c) => ({ value: c.id, label: `${c.name} — ${c.leader}` })), (v) => {
    settings.humanCiv = v;
    renderCivs();
    renderInfo();
  });
  addSelect('Difficulty', settings.difficulty, DIFFICULTIES.map((d) => ({ value: d.id, label: d.name })), (v) => { settings.difficulty = v; });
  addSelect('Map type', settings.mapType, [
    { value: 'continents', label: 'Continents' },
    { value: 'pangaea', label: 'Pangaea' },
    { value: 'archipelago', label: 'Archipelago' },
  ], (v) => { settings.mapType = v as StoredSettings['mapType']; });
  addSelect('Map size', settings.mapSize, [
    { value: 'small', label: 'Small' },
    { value: 'standard', label: 'Standard' },
    { value: 'large', label: 'Large' },
  ], (v) => { settings.mapSize = v as StoredSettings['mapSize']; });
  addNumber('Major civilizations', settings.civCount, 2, 12, (v) => { settings.civCount = Math.max(2, Math.min(12, v)); });
  addNumber('City-states', settings.cityStateCount, 0, 12, (v) => { settings.cityStateCount = Math.max(0, Math.min(12, v)); });
  addSelect('Game speed', String(settings.gameSpeed), [
    { value: '0.5', label: 'Marathon (slower)' },
    { value: '1', label: 'Standard' },
    { value: '1.5', label: 'Quick' },
    { value: '2', label: 'Online (fastest)' },
  ], (v) => { settings.gameSpeed = Number(v); });

  const seedInput = el('input', {
    className: 'input',
    attrs: { type: 'number', placeholder: 'Random', min: 1 },
  });
  controls.append(el('label', { className: 'field' }, el('span', { text: 'World seed (optional)' }), seedInput));

  const start = () => {
    saveSettings(settings);
    const size = sizeFor(settings.mapSize);
    const options: NewGameOptions = {
      humanCiv: settings.humanCiv,
      civCount: settings.civCount,
      cityStateCount: settings.cityStateCount,
      difficulty: settings.difficulty,
      mapType: settings.mapType,
      gameSpeed: settings.gameSpeed,
      width: size.width,
      height: size.height,
      turnLimit: Math.round(250 * settings.gameSpeed),
      seed: seedInput.value ? Number(seedInput.value) : undefined,
    };
    toast('Creating world…', 'info', 1200);
    window.setTimeout(() => {
      try {
        const state = createGame(options);
        opts.onStart(state);
      } catch (err) {
        console.error(err);
        toast('Could not create the game. Try a different seed or map size.', 'bad', 5000);
      }
    }, 60);
  };

  screen.append(
    head,
    el('div', { className: 'setup-body' },
      el('div', { className: 'setup-left' }, civGrid, selectedInfo),
      el('div', { className: 'setup-right' },
        el('h2', { className: 'setup-subtitle', text: 'World Settings' }),
        controls,
        el('div', { className: 'setup-start' },
          button('Start Game', 'btn btn-primary btn-lg btn-block', start),
          el('p', { className: 'muted small', text: 'You can save and resume at any time. Autosave runs at the end of each turn.' }),
        ),
      ),
    ),
  );
  parent.append(screen);
}

function importSave(opts: MenuOptions): void {
  const input = el('input', { attrs: { type: 'file', accept: '.json,application/json' }, style: { display: 'none' } });
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const state = await uploadSave(file);
      opts.onStart(state);
    } catch (err) {
      console.error(err);
      toast('That file is not a valid CivSau save.', 'bad');
    }
  });
  document.body.append(input);
  input.click();
  window.setTimeout(() => input.remove(), 5000);
}

function showAbout(): void {
  const m = modal('About CivSau');
  m.body.append(
    el('p', { text: 'CivSau is an open-source, Civ 6-inspired 4X strategy game. It is built with TypeScript and Canvas 2D, runs entirely in the browser, and can be installed as a PWA on Android.' }),
    el('p', { text: 'The game includes hex maps, cities and districts, technology and civics trees, governments and policy cards, religions, great people, trade routes, diplomacy, city-states, barbarians, natural wonders and five victory conditions.' }),
    el('div', { className: 'about-grid' },
      el('div', {}, el('h3', { text: 'License' }), el('p', { text: 'GPL-3.0-or-later. The source code is free to use, study, modify and redistribute under the same license.' })),
      el('div', {}, el('h3', { text: 'Credits' }), el('p', { text: 'Gameplay design inspired by Civilization VI (Firaxis Games) and Unciv. All code, data and graphics in CivSau are original or generated for this project.' })),
      el('div', {}, el('h3', { text: 'Privacy' }), el('p', { text: 'No accounts, analytics or tracking. Saves are stored locally in your browser. Export a save file to move it between devices.' })),
      el('div', {}, el('h3', { text: 'Era' }), el('p', { text: `${ERA_ICON.ancient} Ancient → ${ERA_ICON.future} Future. Can you stand the test of time?` })),
    ),
  );
}
