import type { CityStateDef, DifficultyDef } from '../types';

export const CITY_STATES: CityStateDef[] = [
  {
    id: 'geneva', name: 'Geneva', type: 'scientific', color: '#5b8fb9',
    bonus1: '+1 Science per turn.', bonus3: '+2 Science per turn.', bonus6: '+3 Science and +5% Science.',
    mods1: { empireScience: 1 }, mods3: { empireScience: 2 }, mods6: { empireScience: 3, sciencePct: 5 },
  },
  {
    id: 'seoul', name: 'Seoul', type: 'scientific', color: '#6aa6d9',
    bonus1: '+1 Science per turn.', bonus3: '+2 Science per turn.', bonus6: '+3 Science and +5% Science.',
    mods1: { empireScience: 1 }, mods3: { empireScience: 2 }, mods6: { empireScience: 3, sciencePct: 5 },
  },
  {
    id: 'vilnius', name: 'Vilnius', type: 'cultural', color: '#b07cc6',
    bonus1: '+1 Culture per turn.', bonus3: '+2 Culture per turn.', bonus6: '+3 Culture and +5% Culture.',
    mods1: { empireCulture: 1 }, mods3: { empireCulture: 2 }, mods6: { empireCulture: 3, culturePct: 5 },
  },
  {
    id: 'antananarivo', name: 'Antananarivo', type: 'cultural', color: '#c98bd9',
    bonus1: '+1 Culture per turn.', bonus3: '+2 Culture per turn.', bonus6: '+3 Culture and +5% Culture.',
    mods1: { empireCulture: 1 }, mods3: { empireCulture: 2 }, mods6: { empireCulture: 3, culturePct: 5 },
  },
  {
    id: 'zanzibar', name: 'Zanzibar', type: 'trade', color: '#d8a84e',
    bonus1: '+2 Gold per turn.', bonus3: '+4 Gold per turn.', bonus6: '+6 Gold and +5% Gold.',
    mods1: { empireGold: 2 }, mods3: { empireGold: 4 }, mods6: { empireGold: 6, goldPct: 5 },
  },
  {
    id: 'singapore', name: 'Singapore', type: 'trade', color: '#e0b96a',
    bonus1: '+2 Gold per turn.', bonus3: '+4 Gold per turn.', bonus6: '+6 Gold and +5% Gold.',
    mods1: { empireGold: 2 }, mods3: { empireGold: 4 }, mods6: { empireGold: 6, goldPct: 5 },
  },
  {
    id: 'valletta', name: 'Valletta', type: 'military', color: '#b25a5a',
    bonus1: '+10% unit production.', bonus3: '+15% unit production.', bonus6: '+20% unit production and +3 Combat Strength.',
    mods1: { unitProductionPct: 10 }, mods3: { unitProductionPct: 15 }, mods6: { unitProductionPct: 20, combat: 3 },
  },
  {
    id: 'kabul', name: 'Kabul', type: 'military', color: '#c26a6a',
    bonus1: '+10% unit production.', bonus3: '+15% unit production.', bonus6: '+20% unit production and +3 Combat Strength.',
    mods1: { unitProductionPct: 10 }, mods3: { unitProductionPct: 15 }, mods6: { unitProductionPct: 20, combat: 3 },
  },
  {
    id: 'jerusalem', name: 'Jerusalem', type: 'religious', color: '#c9b36a',
    bonus1: '+1 Faith per turn.', bonus3: '+2 Faith per turn.', bonus6: '+3 Faith and +5% Faith.',
    mods1: { empireFaith: 1 }, mods3: { empireFaith: 2 }, mods6: { empireFaith: 3, faithPct: 5 },
  },
  {
    id: 'kandy', name: 'Kandy', type: 'religious', color: '#d9c37a',
    bonus1: '+1 Faith per turn.', bonus3: '+2 Faith per turn.', bonus6: '+3 Faith and +5% Faith.',
    mods1: { empireFaith: 1 }, mods3: { empireFaith: 2 }, mods6: { empireFaith: 3, faithPct: 5 },
  },
  {
    id: 'hongKong', name: 'Hong Kong', type: 'industrial', color: '#6aa6a0',
    bonus1: '+10% building production.', bonus3: '+15% building production.', bonus6: '+20% building production and +5% Production.',
    mods1: { buildingProductionPct: 10 }, mods3: { buildingProductionPct: 15 }, mods6: { buildingProductionPct: 20, productionPct: 5 },
  },
  {
    id: 'buenosAires', name: 'Buenos Aires', type: 'industrial', color: '#7ab8b0',
    bonus1: '+10% building production.', bonus3: '+15% building production.', bonus6: '+20% building production and +5% Production.',
    mods1: { buildingProductionPct: 10 }, mods3: { buildingProductionPct: 15 }, mods6: { buildingProductionPct: 20, productionPct: 5 },
  },
];

export const CITY_STATE_BY_ID: Record<string, CityStateDef> = Object.fromEntries(CITY_STATES.map((c) => [c.id, c]));

export const DIFFICULTIES: DifficultyDef[] = [
  {
    id: 'settler', name: 'Settler', aiYieldPct: 0.75, aiCombat: 0.9, aiStartUnits: 0, playerCombat: 1.15,
    desc: 'A relaxed game. AI yields are reduced and your units are stronger.',
  },
  {
    id: 'prince', name: 'Prince', aiYieldPct: 1, aiCombat: 1, aiStartUnits: 1, playerCombat: 1,
    desc: 'The intended experience. No bonuses for either side.',
  },
  {
    id: 'king', name: 'King', aiYieldPct: 1.15, aiCombat: 1, aiStartUnits: 1, playerCombat: 1,
    desc: 'AI empires gain 15% more yields.',
  },
  {
    id: 'emperor', name: 'Emperor', aiYieldPct: 1.3, aiCombat: 1.05, aiStartUnits: 2, playerCombat: 1,
    desc: 'AI empires gain 30% more yields and extra starting units.',
  },
  {
    id: 'immortal', name: 'Immortal', aiYieldPct: 1.5, aiCombat: 1.1, aiStartUnits: 3, playerCombat: 1,
    desc: 'AI empires gain 50% more yields, stronger units and extra settlers.',
  },
  {
    id: 'deity', name: 'Deity', aiYieldPct: 1.75, aiCombat: 1.15, aiStartUnits: 4, playerCombat: 1,
    desc: 'The ultimate challenge. AI empires gain 75% more yields and a strong head start.',
  },
];

export const DIFFICULTY_BY_ID: Record<string, DifficultyDef> = Object.fromEntries(DIFFICULTIES.map((d) => [d.id, d]));
