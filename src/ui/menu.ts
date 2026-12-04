import type { ContentPackId, DisasterIntensity, GameState, MapSizeId, NewGameOptions, RulesetId, SelectableVictoryType } from '../game/types';
import { VICTORY_TYPES } from '../game/types';
import { CIVS, civAbilityForRuleset } from '../game/data/civs';
import { cityStatesForGame, DIFFICULTIES } from '../game/data/cityStates';
import { createGame } from '../game/state';
import { normalizeGameSpeed } from '../game/speed';
import { ALL_CONTENT_PACKS } from '../game/ruleset';
import { hasSave, loadGame, loadAutosave, uploadSave } from '../game/save';
import { button, el, modal, toast } from './dom';
import { ERA_ICON } from './icons';
import { USER_MODS, USER_MOD_IDS } from '../game/userMods';

interface MenuOptions {
  onStart: (state: GameState) => void;
}

interface StoredSettings {
  spectator: boolean;
  humanCiv: string;
  humanLeaderVariantId?: string;
  humanPlayerCount: number;
  hotSeatCivs: string[];
  hotSeatLeaderVariantIds: (string | undefined)[];
  aiCivs: string[];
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
  enabledModIds: string[];
}

const SETTINGS_KEY = 'civsau-settings-v1';

const DEFAULT_SETTINGS: StoredSettings = {
  spectator: false,
  humanCiv: 'random',
  humanLeaderVariantId: 'random',
  humanPlayerCount: 1,
  hotSeatCivs: ['random'],
  hotSeatLeaderVariantIds: [],
  aiCivs: [],
  civCount: 8,
  cityStateCount: 12,
  difficulty: 'prince',
  mapType: 'continents',
  gameSpeed: 'standard',
  mapSize: 'standard',
  disasterIntensity: 2,
  victoryTypes: VICTORY_TYPES.filter((type) => type !== 'diplomatic'),
  ruleset: 'base',
  enabledContentPacks: [...ALL_CONTENT_PACKS],
  enabledModIds: [],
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
    // Civilization and individual-pack content are always available. Only the
    // selected ruleset controls which expansion rules are active.
    const enabledContentPacks = [...ALL_CONTENT_PACKS];
    const enabledModIds = Array.isArray(parsed.enabledModIds)
      ? [...new Set(parsed.enabledModIds.filter((id): id is string => typeof id === 'string' && USER_MOD_IDS.includes(id)))]
      : [];
    const cityStateCount = Math.min(Number.isFinite(parsed.cityStateCount) ? Math.max(0, Number(parsed.cityStateCount)) : DEFAULT_SETTINGS.cityStateCount,
      cityStateLimits(mapSize).max, cityStatesForGame(ruleset, enabledContentPacks).length);
    const humanPlayerCount = Math.max(1, Math.min(4, Math.floor(Number(parsed.humanPlayerCount) || 1)));
    const civLimits = civilizationLimits(mapSize);
    const civCount = Math.max(humanPlayerCount, Math.min(civLimits.max, Math.max(2,
      Number.isFinite(parsed.civCount) ? Math.floor(Number(parsed.civCount)) : civLimits.default)));
    const primaryCiv = parsed.humanCiv === 'random' || CIVS.some((civ) => civ.id === parsed.humanCiv)
      ? parsed.humanCiv! : DEFAULT_SETTINGS.humanCiv;
    const requestedHotSeatCivs = [primaryCiv, ...(Array.isArray(parsed.hotSeatCivs) ? parsed.hotSeatCivs.slice(1) : [])];
    const hotSeatCivs = requestedHotSeatCivs
      .filter((id, index, all): id is string => typeof id === 'string' && (id === 'random' || CIVS.some((civ) => civ.id === id)) &&
        (id === 'random' || all.indexOf(id) === index))
      .slice(0, humanPlayerCount);
    while (hotSeatCivs.length < humanPlayerCount) {
      hotSeatCivs.push('random');
    }
    const hotSeatLeaderVariantIds = Array.isArray(parsed.hotSeatLeaderVariantIds)
      ? parsed.hotSeatLeaderVariantIds.slice(0, humanPlayerCount).map((id) => typeof id === 'string' ? id : undefined)
      : [];
    if (primaryCiv === 'random') hotSeatLeaderVariantIds[0] = 'random';
    for (let player = 1; player < humanPlayerCount; player++) {
      if (hotSeatCivs[player] === 'random') hotSeatLeaderVariantIds[player] = 'random';
      else if (hotSeatLeaderVariantIds[player] === 'random') hotSeatLeaderVariantIds[player] = undefined;
    }
    const aiCivs = normalizeAiCivs(parsed.aiCivs, hotSeatCivs, civCount - humanPlayerCount);
    return {
      ...DEFAULT_SETTINGS, ...parsed, mapSize, disasterIntensity, ruleset, enabledContentPacks, enabledModIds, civCount,
      spectator: Boolean(parsed.spectator), humanCiv: primaryCiv,
      humanLeaderVariantId: primaryCiv === 'random' ? 'random' : parsed.humanLeaderVariantId,
      humanPlayerCount, hotSeatCivs, hotSeatLeaderVariantIds, aiCivs,
      cityStateCount,
      victoryTypes: ruleset === 'gatheringStorm' ? victoryTypes : victoryTypes.filter((type) => type !== 'diplomatic'),
      gameSpeed: normalizeGameSpeed(parsed.gameSpeed),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function normalizeAiCivs(selected: unknown, humanCivs: string[], count: number): string[] {
  const unavailable = new Set(humanCivs);
  const chosen: string[] = [];
  if (Array.isArray(selected)) for (const id of selected) {
    if (id === 'random') { chosen.push(id); continue; }
    if (typeof id === 'string' && CIVS.some((civ) => civ.id === id) && !unavailable.has(id) && !chosen.includes(id)) {
      chosen.push(id);
      unavailable.add(id);
    }
  }
  while (chosen.length < count) chosen.push('random');
  return chosen.slice(0, Math.max(0, count));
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
    el('h1', { className: 'logo', text: 'CcivSau' }),
    el('p', { className: 'tagline', text: 'Explore a world. Shape an empire.' }),
    el('p', { className: 'menu-sub', text: 'An independent open-source 4X strategy game. Explore, expand, and shape an empire across a hex world.' }),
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
      el('span', { text: 'GPL-3.0-or-later · Independent project · See PROJECT.md for attribution and trademark information.' }),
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
  const settings = { ...initial, hotSeatCivs: [...initial.hotSeatCivs], aiCivs: [...initial.aiCivs] };
  let cityStateInput: HTMLInputElement | undefined;
  const refreshCityStateCount = () => {
    if (!cityStateInput) return;
    const mapLimit = cityStateLimits(settings.mapSize).max;
    const max = Math.min(mapLimit, cityStatesForGame(settings.ruleset, settings.enabledContentPacks).length);
    settings.cityStateCount = Math.min(settings.cityStateCount, max);
    cityStateInput.max = String(max);
    cityStateInput.value = String(settings.cityStateCount);
  };
  parent.innerHTML = '';
  const screen = el('div', { className: 'setup-screen' });
  const head = el('div', { className: 'setup-head' },
    el('div', {},
      el('h1', { className: 'setup-title', text: 'New Game' }),
    el('p', { className: 'muted', text: 'All 50 civilizations and their individual DLC content are included. Use Ruleset to choose Base Game, Rise & Fall, or Gathering Storm mechanics.' }),
    ),
    button('← Back', 'btn btn-ghost', () => showMainMenu(parent.parentElement as HTMLElement ?? document.body, opts)),
  );

  const civGrid = el('div', { className: 'civ-grid' });
  const leaderChoices = (civ = CIVS.find((c) => c.id === settings.humanCiv) ?? CIVS[0]) => [
    { id: '', leader: civ.leader, leaderTitle: civ.leaderTitle, abilityName: civ.leaderAbilityName ?? '',
      abilityDesc: civ.leaderAbilityDesc ?? '', agenda: civ.agenda },
    ...(civ.alternateLeaders ?? []),
  ];
  const selectedLeader = (civ = CIVS.find((c) => c.id === settings.humanCiv) ?? CIVS[0]) =>
    leaderChoices(civ).find((leader) => leader.id === settings.humanLeaderVariantId) ?? leaderChoices(civ)[0];
  let leaderSelect: HTMLSelectElement | undefined;
  const renderCivs = () => {
    civGrid.innerHTML = '';
    civGrid.append(el('button', {
      className: `civ-card random-civ-card ${settings.humanCiv === 'random' && !settings.spectator ? 'selected' : ''}`,
      onclick: () => {
        setSpectator(false);
        settings.humanCiv = 'random';
        settings.hotSeatCivs[0] = 'random';
        settings.humanLeaderVariantId = 'random';
        civSelect.value = 'random';
        renderHotSeatPlayers();
        renderAiPlayers();
        refreshLeaderOptions();
        renderCivs();
        renderInfo();
      },
    }, el('div', { className: 'civ-flag big', text: '🎲' }),
    el('div', { className: 'civ-card-body' }, el('div', { className: 'civ-card-name', text: 'Random Nation' }),
      el('div', { className: 'civ-card-leader', text: 'Random leader' }))));
    civGrid.append(el('button', {
      className: `civ-card random-civ-card ${settings.spectator ? 'selected' : ''}`,
      onclick: () => {
        settings.humanCiv = 'random';
        settings.hotSeatCivs[0] = 'random';
        settings.humanLeaderVariantId = 'random';
        civSelect.value = 'spectator';
        roleSelect.value = 'spectator';
        setSpectator(true);
        renderCivs();
        renderInfo();
      },
    }, el('div', { className: 'civ-flag big', text: '👁️' }),
    el('div', { className: 'civ-card-body' }, el('div', { className: 'civ-card-name', text: 'Spectator' }),
      el('div', { className: 'civ-card-leader', text: 'Watch the AI game' }))));
    for (const civ of CIVS) {
      const ability = civAbilityForRuleset(civ.id, settings.ruleset);
      const selected = settings.humanCiv === civ.id;
      const card = el('button', {
        className: `civ-card ${selected ? 'selected' : ''}`,
        style: { '--civ-color': civ.color, '--civ-color2': civ.color2 },
        onclick: () => {
          setSpectator(false);
          settings.humanCiv = civ.id;
          settings.hotSeatCivs[0] = civ.id;
          settings.humanLeaderVariantId = undefined;
          civSelect.value = civ.id;
          renderHotSeatPlayers();
          renderAiPlayers();
          refreshLeaderOptions();
          renderCivs();
          renderInfo();
        },
      },
        el('div', { className: 'civ-flag', text: civ.adjective.charAt(0) }),
        el('div', { className: 'civ-card-body' },
          el('div', { className: 'civ-card-name', text: civ.name }),
          el('div', { className: 'civ-card-leader', text: `${selectedLeader(civ).leader} · ${selectedLeader(civ).leaderTitle}` }),
          el('div', { className: 'civ-card-ability', text: ability.name }),
        ),
      );
      civGrid.append(card);
    }
  };
  renderCivs();

  const selectedInfo = el('div', { className: 'selected-civ-info' });
  const renderInfo = () => {
    const civ = CIVS.find((c) => c.id === settings.humanCiv);
    selectedInfo.innerHTML = '';
    if (settings.humanCiv === 'random' || !civ) {
      selectedInfo.append(el('div', { className: 'civ-flag big', text: '🎲' }),
        el('div', {}, el('h2', { text: 'Random Nation' }),
          el('div', { className: 'ability-line', text: 'A nation and leader will be chosen when the game starts.' })));
      return;
    }
    const leader = selectedLeader(civ);
    const ability = civAbilityForRuleset(civ.id, settings.ruleset);
    selectedInfo.append(
      el('div', { className: 'civ-flag big', style: { '--civ-color': civ.color }, text: civ.adjective.charAt(0) }),
      el('div', {},
        el('h2', { text: `${leader.leader} of ${civ.name}` }),
          el('div', { className: 'ability-line', text: `${ability.name}: ${ability.desc}` }),
          leader.abilityName ? el('div', { className: 'ability-line', text: `${leader.abilityName}: ${leader.abilityDesc ?? ''}` }) : null,
        el('div', { className: 'muted small', text: `Agenda: ${leader.agenda}` }),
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

  const localPlayersSelect = addSelect('Local human players', String(settings.humanPlayerCount), [1, 2, 3, 4].map((count) => ({
    value: String(count), label: count === 1 ? '1 player' : `${count} players (Hot Seat)`,
  })), (value) => {
    settings.humanPlayerCount = Number(value);
    settings.hotSeatCivs = settings.hotSeatCivs.slice(0, settings.humanPlayerCount);
    settings.hotSeatLeaderVariantIds = settings.hotSeatLeaderVariantIds.slice(0, settings.humanPlayerCount);
    while (settings.hotSeatCivs.length < settings.humanPlayerCount) {
      settings.hotSeatCivs.push('random');
    }
    settings.civCount = Math.max(settings.civCount, settings.humanPlayerCount);
    civCountInput.value = String(settings.civCount);
    renderHotSeatPlayers();
    renderAiPlayers();
  });
  const localPlayersField = localPlayersSelect.parentElement as HTMLElement;
  const civSelect = addSelect('Nation', settings.spectator ? 'spectator' : settings.humanCiv, [
    { value: 'random', label: '🎲 Random Nation' },
    { value: 'spectator', label: '👁️ Spectator' },
    ...CIVS.map((c) => ({ value: c.id, label: c.name })),
  ], (v) => {
    if (v === 'spectator') {
      settings.humanCiv = 'random';
      settings.hotSeatCivs[0] = 'random';
      settings.humanLeaderVariantId = 'random';
      roleSelect.value = 'spectator';
      setSpectator(true);
      renderCivs();
      renderInfo();
      return;
    }
    setSpectator(false);
    settings.humanCiv = v;
    settings.hotSeatCivs[0] = v;
    settings.humanLeaderVariantId = v === 'random' ? 'random' : undefined;
    renderHotSeatPlayers();
    renderAiPlayers();
    refreshLeaderOptions();
    renderCivs();
    renderInfo();
  });
  const nationField = civSelect.parentElement as HTMLElement;
  const makeLeaderSelect = (civId: string, value: string | undefined, onChange: (id: string | undefined) => void) => {
    const select = el('select', { className: 'select', onchange: (event) => onChange((event.target as HTMLSelectElement).value || undefined) });
    const civ = CIVS.find((entry) => entry.id === civId);
    if (civId === 'random' || !civ) {
      select.append(el('option', { text: '🎲 Random leader', attrs: { value: 'random' } }));
      select.value = 'random';
      select.disabled = true;
      return select;
    }
    for (const choice of leaderChoices(civ)) {
      const option = el('option', { text: `${choice.leader} — ${choice.leaderTitle}`, attrs: { value: choice.id } });
      if (choice.id === (value ?? '')) option.selected = true;
      select.append(option);
    }
    return select;
  };
  const leaderField = el('label', { className: 'field' }, el('span', { text: 'Leader' }));
  leaderSelect = makeLeaderSelect(settings.humanCiv, settings.humanLeaderVariantId, (id) => {
    settings.humanLeaderVariantId = id;
    renderCivs();
    renderInfo();
  });
  leaderField.append(leaderSelect);
  controls.append(leaderField);
  const refreshLeaderOptions = () => {
    if (!leaderSelect) return;
    const civ = CIVS.find((c) => c.id === settings.humanCiv);
    if (settings.humanCiv === 'random' || !civ) settings.humanLeaderVariantId = 'random';
    else if (!leaderChoices(civ).some((choice) => choice.id === settings.humanLeaderVariantId)) settings.humanLeaderVariantId = undefined;
    leaderSelect.replaceWith(makeLeaderSelect(settings.humanCiv, settings.humanLeaderVariantId, (id) => {
      settings.humanLeaderVariantId = id;
      renderCivs();
      renderInfo();
    }));
    leaderSelect = leaderField.querySelector('select') ?? undefined;
  };
  refreshLeaderOptions();
  const hotSeatFields = el('div', { className: 'hotseat-player-fields' });
  controls.append(hotSeatFields);
  const aiPlayerFields = el('div', { className: 'hotseat-player-fields ai-player-fields' });
  function renderAiPlayers(): void {
    settings.civCount = Math.max(settings.spectator ? 2 : settings.humanPlayerCount, settings.civCount);
    settings.aiCivs = normalizeAiCivs(settings.aiCivs, settings.spectator ? [] : settings.hotSeatCivs.slice(0, settings.humanPlayerCount),
      settings.civCount - (settings.spectator ? 0 : settings.humanPlayerCount));
    aiPlayerFields.innerHTML = '';
    if (settings.aiCivs.length === 0) return;
    aiPlayerFields.append(el('h3', { className: 'section-title', text: 'AI nations' }));
    for (let index = 0; index < settings.aiCivs.length; index++) {
      const current = settings.aiCivs[index];
      const usedByOthers = new Set([
        ...settings.hotSeatCivs.slice(0, settings.humanPlayerCount),
        ...settings.aiCivs.filter((_, otherIndex) => otherIndex !== index),
      ]);
      const select = el('select', {
        className: 'select',
        onchange: (event) => {
          settings.aiCivs[index] = (event.target as HTMLSelectElement).value;
          renderAiPlayers();
        },
      });
      select.append(el('option', { text: '🎲 Random Nation', attrs: { value: 'random' } }));
      if (current === 'random') select.value = 'random';
      for (const civ of CIVS) {
        if (usedByOthers.has(civ.id)) continue;
        const option = el('option', { text: civ.name, attrs: { value: civ.id } });
        if (civ.id === current) option.selected = true;
        select.append(option);
      }
      aiPlayerFields.append(el('div', { className: 'hotseat-player-row' },
        el('strong', { text: `AI ${index + 1}` }),
        el('label', { className: 'field' }, el('span', { text: 'Nation' }), select),
      ));
    }
  }
  const roleSelect = el('select', { className: 'select', onchange: (event) => {
    settings.spectator = (event.target as HTMLSelectElement).value === 'spectator';
    civGrid.hidden = selectedInfo.hidden = localPlayersField.hidden = nationField.hidden = leaderField.hidden = hotSeatFields.hidden = settings.spectator;
    renderAiPlayers();
  } },
    el('option', { text: 'Player', attrs: { value: 'player' } }),
    el('option', { text: 'Spectator', attrs: { value: 'spectator' } }));
  roleSelect.value = settings.spectator ? 'spectator' : 'player';
  function setSpectator(enabled: boolean): void {
    settings.spectator = enabled;
    roleSelect.value = enabled ? 'spectator' : 'player';
    civGrid.hidden = selectedInfo.hidden = localPlayersField.hidden = nationField.hidden = leaderField.hidden = hotSeatFields.hidden = enabled;
    renderAiPlayers();
  }
  roleSelect.onchange = () => setSpectator(roleSelect.value === 'spectator');
  controls.prepend(el('label', { className: 'field' }, el('span', { text: 'Role' }), roleSelect));
  civGrid.hidden = selectedInfo.hidden = localPlayersField.hidden = nationField.hidden = leaderField.hidden = hotSeatFields.hidden = settings.spectator;
  function renderHotSeatPlayers(): void {
    hotSeatFields.innerHTML = '';
    const usedCivs = new Set(settings.humanCiv === 'random' ? [] : [settings.humanCiv]);
    for (let player = 1; player < settings.humanPlayerCount; player++) {
      const nation = settings.hotSeatCivs[player];
      if (nation !== 'random' && usedCivs.has(nation)) {
        settings.hotSeatCivs[player] = CIVS.find((civ) => !usedCivs.has(civ.id))?.id ?? nation;
      }
      if (settings.hotSeatCivs[player] !== 'random') usedCivs.add(settings.hotSeatCivs[player]);
      if (settings.hotSeatCivs[player] === 'random') settings.hotSeatLeaderVariantIds[player] = 'random';
      else if (settings.hotSeatLeaderVariantIds[player] === 'random') settings.hotSeatLeaderVariantIds[player] = undefined;
    }
    for (let player = 1; player < settings.humanPlayerCount; player++) {
      const nationSelect = el('select', {
        className: 'select',
        onchange: (event) => {
          settings.hotSeatCivs[player] = (event.target as HTMLSelectElement).value;
          settings.hotSeatLeaderVariantIds[player] = settings.hotSeatCivs[player] === 'random' ? 'random' : undefined;
          renderHotSeatPlayers();
          renderAiPlayers();
        },
      });
      const usedByOthers = new Set(settings.hotSeatCivs.filter((id, index) => index !== player && id !== 'random'));
      nationSelect.append(el('option', { text: '🎲 Random Nation', attrs: { value: 'random' } }));
      for (const civ of CIVS) {
        if (usedByOthers.has(civ.id)) continue;
        const option = el('option', { text: civ.name, attrs: { value: civ.id } });
        if (civ.id === settings.hotSeatCivs[player]) option.selected = true;
        nationSelect.append(option);
      }
      const leaderSelectForPlayer = makeLeaderSelect(settings.hotSeatCivs[player], settings.hotSeatLeaderVariantIds[player], (id) => {
        settings.hotSeatLeaderVariantIds[player] = id;
      });
      hotSeatFields.append(el('div', { className: 'hotseat-player-row' },
        el('strong', { text: `Player ${player + 1}` }),
        el('label', { className: 'field' }, el('span', { text: 'Nation' }), nationSelect),
        el('label', { className: 'field' }, el('span', { text: 'Leader' }), leaderSelectForPlayer),
      ));
    }
  }
  renderHotSeatPlayers();
  renderAiPlayers();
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
    renderCivs();
    renderInfo();
    refreshCityStateCount();
    refreshVictoryOptions();
  });
  if (USER_MODS.length) {
    const modChoices = el('div', { className: 'mod-options' });
    for (const mod of USER_MODS) {
      const input = el('input', {
        attrs: { type: 'checkbox', checked: settings.enabledModIds.includes(mod.id) },
        onchange: (event) => {
          settings.enabledModIds = (event.target as HTMLInputElement).checked
            ? [...new Set([...settings.enabledModIds, mod.id])]
            : settings.enabledModIds.filter((id) => id !== mod.id);
        },
      });
      modChoices.append(el('label', { className: 'checkbox-field mod-choice' }, input,
        el('span', {}, el('strong', { text: mod.name }),
          el('small', { className: 'muted', text: mod.description ?? `Version ${mod.version}` }))));
    }
    controls.append(el('div', { className: 'field' }, el('span', { text: 'Mods' }), modChoices));
  }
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
    settings.civCount = Math.max(settings.civCount, settings.humanPlayerCount);
    civCountInput.max = String(nextCivs.max);
    civCountInput.value = String(settings.civCount);
    if (cityStateInput) {
      cityStateInput.max = String(maxCityStates);
      cityStateInput.value = String(settings.cityStateCount);
    }
    renderAiPlayers();
  });
  const civLimits = civilizationLimits(settings.mapSize);
  civCountInput = addNumber('Major civilizations', settings.civCount, 2, civLimits.max, (v) => {
    settings.civCount = Math.max(settings.humanPlayerCount, Math.min(civilizationLimits(settings.mapSize).max, v));
    civCountInput.value = String(settings.civCount);
    renderAiPlayers();
  });
  controls.append(aiPlayerFields);
  renderAiPlayers();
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
      humanCiv: settings.spectator ? 'random' : settings.humanCiv,
      humanCivs: settings.spectator ? [] : settings.hotSeatCivs.slice(0, settings.humanPlayerCount),
      spectator: settings.spectator,
      spectatorAutoTurnSeconds: 5,
      humanLeaderVariantId: settings.humanLeaderVariantId,
      humanLeaderVariantIds: settings.hotSeatLeaderVariantIds.slice(0, settings.humanPlayerCount),
      aiCivs: settings.aiCivs.slice(0, settings.civCount - (settings.spectator ? 0 : settings.humanPlayerCount)),
      civCount: settings.civCount,
      cityStateCount: settings.cityStateCount,
      difficulty: settings.difficulty,
      mapType: settings.mapType,
      naturalWonderCount: { duel: 2, tiny: 3, small: 4, standard: 5, large: 6, huge: 7 }[settings.mapSize],
      gameSpeed: settings.gameSpeed,
      disasterIntensity: settings.disasterIntensity,
      ruleset: settings.ruleset,
      enabledContentPacks: [...settings.enabledContentPacks],
      enabledModIds: [...settings.enabledModIds],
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
      toast('That file is not a valid CcivSau save.', 'bad');
    }
  });
  document.body.append(input);
  input.click();
  window.setTimeout(() => input.remove(), 5000);
}

function showAbout(): void {
  const m = modal('About CcivSau');
  m.body.append(
    el('p', { text: 'CcivSau is an independent open-source 4X strategy game built with TypeScript and Canvas 2D.' }),
    el('p', { text: 'The game includes hex maps, cities and districts, technology and civics trees, governments and policy cards, religions, great people, trade routes, diplomacy, city-states, barbarians, natural wonders and five victory conditions.' }),
    el('div', { className: 'about-grid' },
      el('div', {}, el('h3', { text: 'License' }), el('p', { text: 'GPL-3.0-or-later. The source code is free to use, study, modify and redistribute under the same license.' })),
      el('div', {}, el('h3', { text: 'Credits' }), el('p', { text: 'CcivSau is an independent project informed by historical strategy games, including Sid Meier’s Civilization VI. It is not affiliated with or endorsed by Take-Two Interactive, 2K, or Firaxis Games. No Civilization VI game files or official artwork are included. See PROJECT.md for license and trademark information.' })),
      el('div', {}, el('h3', { text: 'Privacy' }), el('p', { text: 'No accounts, analytics or tracking. Saves are stored locally in your browser. Export a save file to move it between devices.' })),
      el('div', {}, el('h3', { text: 'Era' }), el('p', { text: `${ERA_ICON.ancient} Ancient → ${ERA_ICON.future} Future. Can you stand the test of time?` })),
    ),
  );
}
