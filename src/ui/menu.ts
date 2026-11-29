import type { ContentPackId, DisasterIntensity, GameState, MapSizeId, NewGameOptions, RulesetId, SelectableVictoryType } from '../game/types';
import { VICTORY_TYPES } from '../game/types';
import { CIVS } from '../game/data/civs';
import { cityStatesForGame, DIFFICULTIES } from '../game/data/cityStates';
import { createGame } from '../game/state';
import { normalizeGameSpeed } from '../game/speed';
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
  gameSpeed: import('../game/types').GameSpeedId;
  mapSize: MapSizeId;
  disasterIntensity: DisasterIntensity;
  victoryTypes: SelectableVictoryType[];
  ruleset: RulesetId;
  enabledContentPacks: ContentPackId[];
}

const SETTINGS_KEY = 'civsau-settings-v1';

const DEFAULT_SETTINGS: StoredSettings = {
  humanCiv: 'rome',
  civCount: 8,
  cityStateCount: 12,
  difficulty: 'prince',
  mapType: 'continents',
  gameSpeed: 'standard',
  mapSize: 'standard',
  disasterIntensity: 2,
  victoryTypes: VICTORY_TYPES.filter((type) => type !== 'diplomatic'),
  ruleset: 'base',
  enabledContentPacks: [],
};

function loadSettings(): StoredSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<StoredSettings> & { gameSpeed?: unknown };
    const victoryTypes = Array.isArray(parsed.victoryTypes)
      ? parsed.victoryTypes.filter((type): type is SelectableVictoryType => VICTORY_TYPES.includes(type as SelectableVictoryType))
      : [...VICTORY_TYPES];
    const sizes: StoredSettings['mapSize'][] = ['duel', 'tiny', 'small', 'standard', 'large', 'huge'];
    const mapSize = sizes.includes(parsed.mapSize as StoredSettings['mapSize'])
      ? parsed.mapSize as StoredSettings['mapSize'] : DEFAULT_SETTINGS.mapSize;
    const disasterIntensity = Number.isInteger(parsed.disasterIntensity) && Number(parsed.disasterIntensity) >= 0 && Number(parsed.disasterIntensity) <= 4
      ? Number(parsed.disasterIntensity) as DisasterIntensity : DEFAULT_SETTINGS.disasterIntensity;
    const rulesets: RulesetId[] = ['base', 'riseAndFall', 'gatheringStorm'];
    const ruleset = rulesets.includes(parsed.ruleset as RulesetId) ? parsed.ruleset as RulesetId : DEFAULT_SETTINGS.ruleset;
    const enabledContentPacks = Array.isArray(parsed.enabledContentPacks)
      ? parsed.enabledContentPacks.filter((pack): pack is ContentPackId =>
        pack === 'babylon' || pack === 'vikings' || pack === 'mayaGranColombia' || pack === 'khmerIndonesia' || pack === 'byzantiumGaul' || pack === 'australia' || pack === 'vietnamKublai') : DEFAULT_SETTINGS.enabledContentPacks;
    const cityStateCount = Math.min(Number.isFinite(parsed.cityStateCount) ? Math.max(0, Number(parsed.cityStateCount)) : DEFAULT_SETTINGS.cityStateCount,
      cityStateLimits(mapSize).max, cityStatesForGame(ruleset, enabledContentPacks).length);
    return {
      ...DEFAULT_SETTINGS, ...parsed, mapSize, disasterIntensity, ruleset, enabledContentPacks, cityStateCount,
      victoryTypes: ruleset === 'gatheringStorm' ? victoryTypes : victoryTypes.filter((type) => type !== 'diplomatic'),
      gameSpeed: normalizeGameSpeed(parsed.gameSpeed),
    };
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
  const sizes: Record<StoredSettings['mapSize'], { width: number; height: number }> = {
    duel: { width: 44, height: 26 },
    tiny: { width: 60, height: 38 },
    small: { width: 74, height: 46 },
    standard: { width: 84, height: 54 },
    large: { width: 96, height: 60 },
    huge: { width: 106, height: 66 },
  };
  return sizes[size];
}

function cityStateLimits(size: StoredSettings['mapSize']): { default: number; max: number } {
  const limits: Record<StoredSettings['mapSize'], { default: number; max: number }> = {
    duel: { default: 3, max: 6 }, tiny: { default: 6, max: 10 }, small: { default: 9, max: 14 },
    standard: { default: 12, max: 18 }, large: { default: 15, max: 22 }, huge: { default: 18, max: 24 },
  };
  return limits[size];
}

function civilizationLimits(size: StoredSettings['mapSize']): { default: number; max: number } {
  const limits: Record<StoredSettings['mapSize'], { default: number; max: number }> = {
    duel: { default: 2, max: 4 }, tiny: { default: 4, max: 6 }, small: { default: 6, max: 10 },
    standard: { default: 8, max: 14 }, large: { default: 10, max: 16 }, huge: { default: 12, max: 20 },
  };
  return limits[size];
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
  let cityStateInput: HTMLInputElement | undefined;
  const refreshCityStateCount = () => {
    if (!cityStateInput) return;
    const mapLimit = cityStateLimits(settings.mapSize).max;
    const max = Math.min(mapLimit, cityStatesForGame(settings.ruleset, settings.enabledContentPacks).length);
    settings.cityStateCount = Math.min(settings.cityStateCount, max);
    cityStateInput.max = String(max);
    cityStateInput.value = String(settings.cityStateCount);
  };
  const toggleContentPack = (pack: ContentPackId, enabled: boolean) => {
    const packs = new Set(settings.enabledContentPacks);
    if (enabled) packs.add(pack); else packs.delete(pack);
    settings.enabledContentPacks = [...packs];
    refreshCityStateCount();
  };
  parent.innerHTML = '';
  const screen = el('div', { className: 'setup-screen' });
  const head = el('div', { className: 'setup-head' },
    el('div', {},
      el('h1', { className: 'setup-title', text: 'New Game' }),
    el('p', { className: 'muted', text: 'Base Game is the default playtest ruleset. Optional DLC content packs start off. All 50 Gathering Storm and New Frontier Pass civilization identities are selectable regardless of pack switches. Some identities still lack their unique gameplay effects.' }),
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
          civSelect.value = civ.id;
          renderCivs();
          renderInfo();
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
          civ.leaderAbilityName ? el('div', { className: 'ability-line', text: `${civ.leaderAbilityName}: ${civ.leaderAbilityDesc ?? ''}` }) : null,
        el('div', { className: 'muted small', text: `Agenda: ${civ.agenda}` }),
      ),
    );
  };
  renderInfo();

  const controls = el('div', { className: 'setup-controls' });
  let refreshVictoryOptions = () => {};
  const addSelect = (label: string, value: string, options: { value: string; label: string }[], onChange: (v: string) => void) => {
    const sel = el('select', { className: 'select', onchange: (ev) => onChange((ev.target as HTMLSelectElement).value) });
    for (const o of options) {
      const option = el('option', { text: o.label, attrs: { value: o.value } });
      if (o.value === value) option.selected = true;
      sel.append(option);
    }
    controls.append(el('label', { className: 'field' }, el('span', { text: label }), sel));
    return sel;
  };
  const addNumber = (label: string, value: number, min: number, max: number, onChange: (v: number) => void) => {
    const input = el('input', {
      className: 'input',
      attrs: { type: 'number', min, max, value },
      onchange: (ev) => onChange(Number((ev.target as HTMLInputElement).value)),
    });
    controls.append(el('label', { className: 'field' }, el('span', { text: label }), input));
    return input;
  };

  const civSelect = addSelect('Civilization', settings.humanCiv, CIVS.map((c) => ({ value: c.id, label: `${c.name} — ${c.leader}` })), (v) => {
    settings.humanCiv = v;
    renderCivs();
    renderInfo();
  });
  addSelect('Difficulty', settings.difficulty, DIFFICULTIES.map((d) => ({ value: d.id, label: d.name })), (v) => { settings.difficulty = v; });
  addSelect('Ruleset', settings.ruleset, [
    { value: 'base', label: 'Base Game' },
    { value: 'riseAndFall', label: 'Rise & Fall' },
    { value: 'gatheringStorm', label: 'Gathering Storm' },
  ], (v) => {
    const previous = settings.ruleset;
    settings.ruleset = v as RulesetId;
    if (settings.ruleset === 'gatheringStorm' && previous !== 'gatheringStorm') {
      settings.victoryTypes = [...new Set([...settings.victoryTypes, 'diplomatic' as const])];
    } else if (settings.ruleset !== 'gatheringStorm') {
      settings.victoryTypes = settings.victoryTypes.filter((type) => type !== 'diplomatic');
    }
    disasterIntensityField.hidden = settings.ruleset !== 'gatheringStorm';
    refreshCityStateCount();
    refreshVictoryOptions();
  });
  controls.append(el('p', { className: 'small muted', text: 'Base Game is the default. Pack switches filter represented optional content; civilization choices are not pack-gated.' }));
  const packToggle = (pack: ContentPackId) => el('input', {
    attrs: { type: 'checkbox', checked: settings.enabledContentPacks.includes(pack) },
    onchange: (event) => toggleContentPack(pack, (event.target as HTMLInputElement).checked),
  });
  controls.append(
    el('label', { className: 'checkbox-field' }, packToggle('vikings'), el('span', { text: 'Vikings Scenario Pack · 6 represented City-States' })),
    el('label', { className: 'checkbox-field' }, packToggle('khmerIndonesia'), el('span', { text: 'Khmer & Indonesia Pack · Jakarta/Bandar Brunei City-State replacement' })),
    el('label', { className: 'checkbox-field' }, packToggle('byzantiumGaul'), el('span', { text: 'Byzantium & Gaul Pack · Antioch/Venice City-State replacement' })),
    el('label', { className: 'checkbox-field' }, packToggle('mayaGranColombia'), el('span', { text: 'Maya & Gran Colombia Pack · 6 represented City-States' })),
    el('label', { className: 'checkbox-field' }, packToggle('babylon'), el('span', { text: 'Babylon Pack · 6 represented City-States and modeled Great People' })),
    el('label', { className: 'checkbox-field' }, packToggle('australia'), el('span', { text: 'Australia & Scenario Pack · Uluru natural wonder' })),
    el('label', { className: 'checkbox-field' }, packToggle('vietnamKublai'), el('span', { text: 'Vietnam & Kublai Khan Pack · Preserve, Grove and Sanctuary' })),
    el('p', { className: 'small muted', text: 'Optional DLC packs default to off and filter only their tagged content; all 50 civilization identities and their unique content stay available in every selection. Several civilization abilities and agendas are still being implemented.' }),
  );
  addSelect('Map type', settings.mapType, [
    { value: 'continents', label: 'Continents' },
    { value: 'pangaea', label: 'Pangaea' },
    { value: 'archipelago', label: 'Archipelago' },
  ], (v) => { settings.mapType = v as StoredSettings['mapType']; });
  const disasterIntensitySelect = addSelect('Disaster intensity', String(settings.disasterIntensity), [
    { value: '0', label: 'Minimal' }, { value: '1', label: 'Light' }, { value: '2', label: 'Moderate' },
    { value: '3', label: 'Heavy' }, { value: '4', label: 'Hyperreal' },
  ], (v) => { settings.disasterIntensity = Number(v) as DisasterIntensity; });
  const disasterIntensityField = disasterIntensitySelect.parentElement as HTMLLabelElement;
  disasterIntensityField.hidden = settings.ruleset !== 'gatheringStorm';
  let civCountInput: HTMLInputElement;
  addSelect('Map size', settings.mapSize, [
    { value: 'duel', label: 'Duel' },
    { value: 'tiny', label: 'Tiny' },
    { value: 'small', label: 'Small' },
    { value: 'standard', label: 'Standard' },
    { value: 'large', label: 'Large' },
    { value: 'huge', label: 'Huge' },
  ], (v) => {
    const previous = cityStateLimits(settings.mapSize);
    const previousCivs = civilizationLimits(settings.mapSize);
    const nextSize = v as StoredSettings['mapSize'];
    const next = cityStateLimits(nextSize);
    const maxCityStates = Math.min(next.max, cityStatesForGame(settings.ruleset, settings.enabledContentPacks).length);
    const nextCivs = civilizationLimits(nextSize);
    const followedDefault = settings.cityStateCount === previous.default;
    const followedCivDefault = settings.civCount === previousCivs.default;
    settings.mapSize = nextSize;
    if (followedDefault) settings.cityStateCount = next.default;
    else settings.cityStateCount = Math.min(settings.cityStateCount, maxCityStates);
    if (followedCivDefault) settings.civCount = nextCivs.default;
    else settings.civCount = Math.min(settings.civCount, nextCivs.max);
    civCountInput.max = String(nextCivs.max);
    civCountInput.value = String(settings.civCount);
    if (cityStateInput) {
      cityStateInput.max = String(maxCityStates);
      cityStateInput.value = String(settings.cityStateCount);
    }
  });
  const civLimits = civilizationLimits(settings.mapSize);
  civCountInput = addNumber('Major civilizations', settings.civCount, 2, civLimits.max, (v) => {
    settings.civCount = Math.max(2, Math.min(civilizationLimits(settings.mapSize).max, v));
    civCountInput.value = String(settings.civCount);
  });
  const currentCityStateMax = () => Math.min(cityStateLimits(settings.mapSize).max,
    cityStatesForGame(settings.ruleset, settings.enabledContentPacks).length);
  cityStateInput = addNumber('City-states', settings.cityStateCount, 0, currentCityStateMax(), (v) => {
    settings.cityStateCount = Math.max(0, Math.min(currentCityStateMax(), v));
    refreshCityStateCount();
  });
  addSelect('Game speed', settings.gameSpeed, [
    { value: 'online', label: 'Online (fastest)' },
    { value: 'quick', label: 'Quick' },
    { value: 'standard', label: 'Standard' },
    { value: 'epic', label: 'Epic' },
    { value: 'marathon', label: 'Marathon (slowest)' },
  ], (v) => { settings.gameSpeed = normalizeGameSpeed(v); });

  const victoryOptions = el('div', { className: 'victory-options' });
  const victoryNames: Record<SelectableVictoryType, string> = {
    domination: 'Domination', science: 'Science', culture: 'Culture', religion: 'Religion',
    diplomatic: 'Diplomatic', score: 'Score at turn limit',
  };
  refreshVictoryOptions = () => {
    victoryOptions.innerHTML = '';
    const available = VICTORY_TYPES.filter((type) => type !== 'diplomatic' || settings.ruleset === 'gatheringStorm');
    for (const type of available) {
      const input = el('input', {
        attrs: { type: 'checkbox', checked: settings.victoryTypes.includes(type) },
        onchange: (event) => {
          settings.victoryTypes = (event.target as HTMLInputElement).checked
            ? [...new Set([...settings.victoryTypes, type])]
            : settings.victoryTypes.filter((entry) => entry !== type);
        },
      });
      victoryOptions.append(el('label', { className: 'checkbox-field' }, input, el('span', { text: victoryNames[type] })));
    }
  };
  refreshVictoryOptions();
  controls.append(el('div', { className: 'field' }, el('span', { text: 'Victory conditions' }), victoryOptions));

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
      naturalWonderCount: { duel: 2, tiny: 3, small: 4, standard: 5, large: 6, huge: 7 }[settings.mapSize],
      gameSpeed: settings.gameSpeed,
      disasterIntensity: settings.disasterIntensity,
      ruleset: settings.ruleset,
      enabledContentPacks: [...settings.enabledContentPacks],
      victoryTypes: [...settings.victoryTypes],
      width: size.width,
      height: size.height,
      mapSize: settings.mapSize,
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
