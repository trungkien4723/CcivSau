import type { WonderDef } from '../types';

export const WONDERS: WonderDef[] = [
  {
    id: 'stonehenge', name: 'Stonehenge', era: 'ancient', cost: 180, tech: 'astrology',
    terrain: ['grassland', 'plains', 'desert', 'tundra'],
    yields: { faith: 2 }, greatPeople: { prophet: 1 },
    desc: '+2 Faith, +1 Great Prophet point. An ancient circle of standing stones.',
    quote: 'The stones remember what the people forget.',
  },
  {
    id: 'pyramids', name: 'Pyramids', era: 'ancient', cost: 220, tech: 'masonry',
    terrain: ['desert'], yields: { culture: 2 }, mods: { builderCharges: 1 },
    desc: '+2 Culture. All Builders gain +1 charge. Built on Desert.',
    quote: 'From the summit, all men are equal.',
  },
  {
    id: 'hangingGardens', name: 'Hanging Gardens', era: 'ancient', cost: 180, tech: 'irrigation',
    river: true, yields: { food: 2 }, housing: 2,
    desc: '+2 Food, +2 Housing. Must be built next to a River.',
    quote: 'A garden is a lovesome thing, God wot.',
  },
  {
    id: 'greatLibrary', name: 'Great Library', era: 'classical', cost: 300, civic: 'recordedHistory',
    district: 'campus', yields: { science: 3 }, greatPeople: { scientist: 1 }, freeBuilding: 'library',
    desc: '+3 Science, +1 Great Scientist point, and a free Library. Must be built in a Campus.',
    quote: 'The library is the temple of the soul.',
  },
  {
    id: 'oracle', name: 'Oracle', era: 'classical', cost: 250, civic: 'mysticism',
    terrain: ['grassland', 'plains'], yields: { faith: 1, culture: 1 }, mods: { greatPeoplePct: 15 },
    desc: '+1 Faith, +1 Culture. +15% Great People points.',
    quote: 'Know thyself.',
  },
  {
    id: 'colosseum', name: 'Colosseum', era: 'classical', cost: 300, civic: 'gamesRecreation',
    terrain: ['grassland', 'plains'], yields: { culture: 2 }, amenities: 2, tourism: 2,
    desc: '+2 Culture, +2 Amenities, +2 Tourism.',
    quote: 'Are you not entertained?',
  },
  {
    id: 'greatLighthouse', name: 'Great Lighthouse', era: 'classical', cost: 250, tech: 'celestialNavigation',
    coast: true, yields: { gold: 2 }, mods: { tradeRoutes: 1, movement: 1 },
    desc: '+2 Gold, +1 Trade Route capacity, +1 Movement for naval units. Must be built on Coast.',
    quote: 'A beacon in the dark.',
  },
  {
    id: 'terracottaArmy', name: 'Terracotta Army', era: 'classical', cost: 300, tech: 'construction',
    terrain: ['grassland', 'plains', 'desert'], yields: { culture: 1 }, mods: { unitProductionPct: 15, combat: 2 },
    desc: '+1 Culture, +2 Combat Strength for all units, +15% unit production.',
    quote: 'An army of clay, an emperor of dust.',
  },
  {
    id: 'petra', name: 'Petra', era: 'classical', cost: 300, tech: 'mathematics',
    terrain: ['desert'], yields: { gold: 2, culture: 2 }, mods: { tradeGold: 2 },
    desc: '+2 Gold, +2 Culture, +2 Gold from trade routes. Built on Desert.',
    quote: 'A rose-red city half as old as time.',
  },
  {
    id: 'chichenItza', name: 'Chichen Itza', era: 'medieval', cost: 400, civic: 'civilService',
    feature: 'rainforest', yields: { culture: 3 }, tourism: 2,
    desc: '+3 Culture, +2 Tourism. Must be built in Rainforest.',
    quote: 'The serpent descends at the equinox.',
  },
  {
    id: 'machuPicchu', name: 'Machu Picchu', era: 'medieval', cost: 400, tech: 'engineering',
    hills: true, yields: { gold: 2, culture: 1 }, mods: { tradeGold: 2 },
    desc: '+2 Gold, +1 Culture, +2 Gold from trade routes. Built on Hills.',
    quote: 'The city in the clouds.',
  },
  {
    id: 'alhambra', name: 'Alhambra', era: 'medieval', cost: 400, tech: 'castles',
    hills: true, yields: { culture: 2 }, amenities: 1, mods: { cityDefense: 6 },
    desc: '+2 Culture, +1 Amenity, +6 city defense. Built on Hills.',
    quote: 'The red fortress of Granada.',
  },
  {
    id: 'forbiddenCity', name: 'Forbidden City', era: 'renaissance', cost: 600, tech: 'printing',
    terrain: ['grassland', 'plains', 'desert'], yields: { culture: 3 }, mods: { extraWildcard: 1 },
    desc: '+3 Culture, +1 Wildcard policy slot.',
    quote: 'The center of the world, behind red walls.',
  },
  {
    id: 'tajMahal', name: 'Taj Mahal', era: 'renaissance', cost: 600, civic: 'humanism',
    terrain: ['grassland', 'plains'], yields: { culture: 3, faith: 1 }, tourism: 3,
    desc: '+3 Culture, +1 Faith, +3 Tourism.',
    quote: 'A teardrop on the cheek of time.',
  },
  {
    id: 'potalaPalace', name: 'Potala Palace', era: 'renaissance', cost: 600, civic: 'theologyCivic',
    hills: true, yields: { faith: 2, culture: 2 }, mods: { extraDiplomatic: 1 },
    desc: '+2 Faith, +2 Culture, +1 Diplomatic policy slot. Built on Hills.',
    quote: 'The palace of the high lama.',
  },
  {
    id: 'bigBen', name: 'Big Ben', era: 'industrial', cost: 800, tech: 'economics',
    terrain: ['grassland', 'plains'], yields: { gold: 4 }, mods: { extraEconomic: 1 },
    desc: '+4 Gold, +1 Economic policy slot.',
    quote: 'Time, gentlemen, time.',
  },
  {
    id: 'ruhrValley', name: 'Ruhr Valley', era: 'industrial', cost: 900, tech: 'industrialization',
    river: true, yields: { production: 5 }, mods: { cityProduction: 2 },
    desc: '+5 Production, +2 Production in all cities. Must be built next to a River.',
    quote: 'Iron and coal, the bones of empire.',
  },
  {
    id: 'eiffelTower', name: 'Eiffel Tower', era: 'industrial', cost: 800, tech: 'economics',
    terrain: ['grassland', 'plains'], yields: { culture: 4 }, tourism: 4,
    desc: '+4 Culture, +4 Tourism.',
    quote: 'The iron lady of Paris.',
  },
  {
    id: 'oxfordUniversity', name: 'Oxford University', era: 'industrial', cost: 900, tech: 'scientificTheory',
    district: 'campus', yields: { science: 3 }, greatPeople: { scientist: 2 }, freeBuilding: 'university',
    desc: '+3 Science, +2 Great Scientist points, and a free University. Must be built in a Campus.',
    quote: 'The home of lost causes and impossible loyalties.',
  },
  {
    id: 'goldenGateBridge', name: 'Golden Gate Bridge', era: 'modern', cost: 900, tech: 'combustion',
    coast: true, yields: { gold: 3 }, tourism: 3, mods: { movement: 1 },
    desc: '+3 Gold, +3 Tourism, +1 Movement for naval units. Must be built on Coast.',
    quote: 'The bridge that spans the golden gate.',
  },
  {
    id: 'broadway', name: 'Broadway', era: 'modern', cost: 900, civic: 'massMedia',
    terrain: ['grassland', 'plains'], yields: { culture: 4 }, tourism: 4,
    desc: '+4 Culture, +4 Tourism.',
    quote: 'The Great White Way.',
  },
  {
    id: 'amundsenScott', name: 'Amundsen-Scott Research Station', era: 'atomic', cost: 1200, tech: 'refrigeration',
    terrain: ['snow', 'tundra'], yields: { science: 5 },
    desc: '+5 Science. Must be built on Snow or Tundra.',
    quote: 'At the bottom of the world, knowledge is the only warmth.',
  },
  {
    id: 'sydneyOperaHouse', name: 'Sydney Opera House', era: 'atomic', cost: 1200, civic: 'culturalHeritage',
    coast: true, yields: { culture: 5 }, tourism: 5,
    desc: '+5 Culture, +5 Tourism. Must be built on Coast.',
    quote: 'A cathedral of the arts on the harbor.',
  },
  {
    id: 'maracana', name: 'Estádio do Maracanã', era: 'atomic', cost: 1200, civic: 'professionalSports',
    terrain: ['grassland', 'plains'], yields: { culture: 3 }, amenities: 2, tourism: 4,
    desc: '+3 Culture, +2 Amenities, +4 Tourism.',
    quote: 'The cathedral of football.',
  },
  {
    id: 'hubble', name: 'Hubble Space Telescope', era: 'information', cost: 1500, tech: 'satellites',
    district: 'campus', yields: { science: 6 }, tourism: 2,
    desc: '+6 Science, +2 Tourism. Must be built in a Campus.',
    quote: 'The universe, brought closer.',
  },
];

export const WONDER_BY_ID: Record<string, WonderDef> = Object.fromEntries(WONDERS.map((w) => [w.id, w]));
