import type { GreatPersonDef } from '../types';

export const GREAT_PEOPLE: GreatPersonDef[] = [
  // ---------------------------------------------------------------- Scientists
  {
    id: 'aryabhata', name: 'Aryabhata', class: 'scientist', era: 'classical', cost: 60,
    effect: '+60 Science', desc: 'Instant Science toward your current research.',
    instantYields: { science: 60 },
  },
  {
    id: 'hypatia', name: 'Hypatia', class: 'scientist', era: 'classical', cost: 90,
    effect: '+1 Science per turn, +5% Science', desc: 'A permanent boost to your empire\'s research.',
    mods: { empireScience: 1, sciencePct: 5 },
  },
  {
    id: 'newton', name: 'Isaac Newton', class: 'scientist', era: 'renaissance', cost: 220,
    effect: 'Free technology, +5% Science', desc: 'Instantly completes your current research.',
    freeTech: true, mods: { sciencePct: 5 },
  },
  {
    id: 'einstein', name: 'Albert Einstein', class: 'scientist', era: 'modern', cost: 520,
    effect: '+500 Science, +10% Science', desc: 'A burst of scientific insight and lasting genius.',
    instantYields: { science: 500 }, mods: { sciencePct: 10 },
  },

  // ---------------------------------------------------------------- Engineers
  {
    id: 'biSheng', name: 'Bi Sheng', class: 'engineer', era: 'medieval', cost: 120,
    effect: '+150 Production in the capital', desc: 'Adds Production to your capital\'s current build.',
    instantYields: { production: 150 },
  },
  {
    id: 'daVinci', name: 'Leonardo da Vinci', class: 'engineer', era: 'renaissance', cost: 220,
    effect: 'Free Workshop, +5% Production', desc: 'A free Workshop in your capital and a lasting bonus.',
    freeBuilding: 'workshop', mods: { productionPct: 5 },
  },
  {
    id: 'jamesWatt', name: 'James Watt', class: 'engineer', era: 'industrial', cost: 360,
    effect: '+1 Production per city, +10% Production', desc: 'Steam power transforms your workshops.',
    mods: { cityProduction: 1, productionPct: 10 },
  },

  // ---------------------------------------------------------------- Merchants
  {
    id: 'zhangQian', name: 'Zhang Qian', class: 'merchant', era: 'classical', cost: 80,
    effect: '+100 Gold, +1 Trade Gold', desc: 'Opens the Silk Road and fills your treasury.',
    instantYields: { gold: 100 }, mods: { tradeGold: 1 },
  },
  {
    id: 'marcoPolo', name: 'Marco Polo', class: 'merchant', era: 'medieval', cost: 160,
    effect: '+1 Trade Route capacity', desc: 'A new trade route stretches across the world.',
    mods: { tradeRoutes: 1 },
  },
  {
    id: 'adamSmith', name: 'Adam Smith', class: 'merchant', era: 'industrial', cost: 360,
    effect: '+10% Gold, +3 Gold per turn', desc: 'The invisible hand enriches your empire.',
    mods: { goldPct: 10, empireGold: 3 },
  },

  // ---------------------------------------------------------------- Generals
  {
    id: 'sunTzu', name: 'Sun Tzu', class: 'general', era: 'classical', cost: 80,
    effect: '+2 Combat Strength', desc: 'The art of war strengthens every soldier.',
    mods: { combat: 2 },
  },
  {
    id: 'elCid', name: 'El Cid', class: 'general', era: 'medieval', cost: 160,
    effect: 'Free Knight, +2 Combat Strength', desc: 'A legendary commander joins your cause.',
    freeUnit: 'knight', mods: { combat: 2 },
  },
  {
    id: 'napoleon', name: 'Napoleon Bonaparte', class: 'general', era: 'industrial', cost: 360,
    effect: '+3 Combat Strength, +10% unit production', desc: 'The Grande Armée marches.',
    mods: { combat: 3, unitProductionPct: 10 },
  },

  // ---------------------------------------------------------------- Admirals
  {
    id: 'themistocles', name: 'Themistocles', class: 'admiral', era: 'classical', cost: 80,
    effect: '+2 Combat Strength, +1 naval Movement', desc: 'Wooden walls protect the city.',
    mods: { combat: 2, movement: 1 },
  },
  {
    id: 'zhengHe', name: 'Zheng He', class: 'admiral', era: 'medieval', cost: 160,
    effect: '+1 Trade Route capacity, +1 Movement', desc: 'A treasure fleet opens new horizons.',
    mods: { tradeRoutes: 1, movement: 1 },
  },
  {
    id: 'nelson', name: 'Horatio Nelson', class: 'admiral', era: 'industrial', cost: 360,
    effect: '+3 Combat Strength', desc: 'England expects every man to do his duty.',
    mods: { combat: 3 },
  },

  // ---------------------------------------------------------------- Prophets
  {
    id: 'laozi', name: 'Laozi', class: 'prophet', era: 'classical', cost: 60,
    effect: 'Found a religion', desc: 'A great prophet ready to found a new faith.',
  },
  {
    id: 'confucius', name: 'Confucius', class: 'prophet', era: 'classical', cost: 90,
    effect: 'Found a religion, +100 Faith', desc: 'Wisdom and faith guide your people.',
    instantYields: { faith: 100 },
  },
  {
    id: 'aquinas', name: 'Thomas Aquinas', class: 'prophet', era: 'medieval', cost: 180,
    effect: 'Found a religion, +10% Faith', desc: 'Scholasticism strengthens the faith.',
    mods: { faithPct: 10 },
  },
  {
    id: 'nanak', name: 'Guru Nanak', class: 'prophet', era: 'renaissance', cost: 280,
    effect: 'Found a religion, +15% Faith', desc: 'A new faith of unity and devotion.',
    mods: { faithPct: 15 },
  },

  // ---------------------------------------------------------------- Writers
  {
    id: 'homer', name: 'Homer', class: 'writer', era: 'classical', cost: 60,
    effect: '+1 Great Work, +30 Culture', desc: 'Epic poetry becomes a permanent cultural treasure.',
    greatWork: true, instantYields: { culture: 30 },
  },
  {
    id: 'shakespeare', name: 'William Shakespeare', class: 'writer', era: 'renaissance', cost: 220,
    effect: '+1 Great Work, +100 Culture', desc: 'The world is a stage.',
    greatWork: true, instantYields: { culture: 100 },
  },
  {
    id: 'tolstoy', name: 'Leo Tolstoy', class: 'writer', era: 'industrial', cost: 360,
    effect: '+1 Great Work, +150 Culture', desc: 'Great novels capture the soul of a people.',
    greatWork: true, instantYields: { culture: 150 },
  },

  // ---------------------------------------------------------------- Artists
  {
    id: 'michelangelo', name: 'Michelangelo', class: 'artist', era: 'renaissance', cost: 220,
    effect: '+1 Great Work, +2 Tourism', desc: 'A masterpiece for the ages.',
    greatWork: true, tourism: 2,
  },
  {
    id: 'rembrandt', name: 'Rembrandt', class: 'artist', era: 'renaissance', cost: 260,
    effect: '+1 Great Work, +2 Tourism', desc: 'Light and shadow become immortal.',
    greatWork: true, tourism: 2,
  },
  {
    id: 'monet', name: 'Claude Monet', class: 'artist', era: 'industrial', cost: 380,
    effect: '+1 Great Work, +3 Tourism', desc: 'Impressionism changes how the world sees.',
    greatWork: true, tourism: 3,
  },

  // ---------------------------------------------------------------- Musicians
  {
    id: 'bach', name: 'Johann Sebastian Bach', class: 'musician', era: 'renaissance', cost: 220,
    effect: '+1 Great Work, +2 Tourism', desc: 'Music that lifts the spirit.',
    greatWork: true, tourism: 2,
  },
  {
    id: 'mozart', name: 'Wolfgang Amadeus Mozart', class: 'musician', era: 'renaissance', cost: 260,
    effect: '+1 Great Work, +2 Tourism', desc: 'A prodigy whose music never fades.',
    greatWork: true, tourism: 2,
  },
  {
    id: 'beethoven', name: 'Ludwig van Beethoven', class: 'musician', era: 'industrial', cost: 380,
    effect: '+1 Great Work, +3 Tourism', desc: 'A symphony that shakes the heavens.',
    greatWork: true, tourism: 3,
  },
];

export const GREAT_PERSON_BY_ID: Record<string, GreatPersonDef> = Object.fromEntries(GREAT_PEOPLE.map((g) => [g.id, g]));
