import type { BeliefDef } from '../types';

export const BELIEFS: BeliefDef[] = [
  // ---------------------------------------------------------------- Pantheon
  {
    id: 'godOfTheOpenSky', name: 'God of the Open Sky', kind: 'pantheon',
    desc: '+1 Culture in every city.', mods: { cityCulture: 1 },
  },
  {
    id: 'stoneCircles', name: 'Stone Circles', kind: 'pantheon',
    desc: '+2 Faith in every city.', mods: { cityFaith: 2 },
  },
  {
    id: 'religiousSettlements', name: 'Religious Settlements', kind: 'pantheon',
    desc: '+15% border growth.', mods: { borderGrowthPct: 15 },
  },
  {
    id: 'divineSpark', name: 'Divine Spark', kind: 'pantheon',
    desc: '+15% Great People points.', mods: { greatPeoplePct: 15 },
  },
  {
    id: 'fertilityRites', name: 'Fertility Rites', kind: 'pantheon',
    desc: '+10% city growth.', mods: { growthPct: 10 },
  },
  {
    id: 'godOfTheSea', name: 'God of the Sea', kind: 'pantheon',
    desc: '+1 Production in every city.', mods: { cityProduction: 1 },
  },
  {
    id: 'ladyOfTheReeds', name: 'Lady of the Reeds and Marshes', kind: 'pantheon',
    desc: '+1 Production in every city.', mods: { cityProduction: 1 },
  },
  {
    id: 'desertFolklore', name: 'Desert Folklore', kind: 'pantheon',
    desc: '+1 Faith in every city.', mods: { cityFaith: 1 },
  },
  {
    id: 'danceOfTheAurora', name: 'Dance of the Aurora', kind: 'pantheon',
    desc: '+1 Faith in every city.', mods: { cityFaith: 1 },
  },
  {
    id: 'sacredPath', name: 'Sacred Path', kind: 'pantheon',
    desc: '+1 Faith in every city.', mods: { cityFaith: 1 },
  },
  {
    id: 'riverGoddess', name: 'River Goddess', kind: 'pantheon',
    desc: '+1 Housing, +1 Amenity in every city.', mods: { housing: 1, amenities: 1 },
  },
  {
    id: 'monumentToTheGods', name: 'Monument to the Gods', kind: 'pantheon',
    desc: '+15% Production toward Wonders.', mods: { wonderProductionPct: 15 },
  },
  {
    id: 'godOfTheForge', name: 'God of the Forge', kind: 'pantheon',
    desc: '+25% Production toward units.', mods: { unitProductionPct: 25 },
  },

  // ---------------------------------------------------------------- Founder
  {
    id: 'churchProperty', name: 'Church Property', kind: 'founder',
    desc: '+2 Gold in every city.', mods: { cityGold: 2 },
  },
  {
    id: 'tithe', name: 'Tithe', kind: 'founder',
    desc: '+1 Gold in every city.', mods: { cityGold: 1 },
  },
  {
    id: 'worldChurch', name: 'World Church', kind: 'founder',
    desc: '+1 Culture in every city.', mods: { cityCulture: 1 },
  },
  {
    id: 'crossCulturalDialogue', name: 'Cross-Cultural Dialogue', kind: 'founder',
    desc: '+1 Science in every city.', mods: { cityScience: 1 },
  },
  {
    id: 'pilgrimage', name: 'Pilgrimage', kind: 'founder',
    desc: '+1 Faith in every city.', mods: { cityFaith: 1 },
  },
  {
    id: 'layMinistry', name: 'Lay Ministry', kind: 'founder',
    desc: '+1 Faith and +1 Gold in every city.', mods: { cityFaith: 1, cityGold: 1 },
  },

  // ---------------------------------------------------------------- Follower
  {
    id: 'jesuitEducation', name: 'Jesuit Education', kind: 'follower',
    desc: '20% cheaper Faith purchases.', mods: { faithPurchaseDiscount: 20 },
  },
  {
    id: 'reliquaries', name: 'Reliquaries', kind: 'follower',
    desc: '+20% Tourism.', mods: { tourismPct: 20 },
  },
  {
    id: 'feedTheWorld', name: 'Feed the World', kind: 'follower',
    desc: '+1 Food and +1 Housing in every city.', mods: { cityFood: 1, housing: 1 },
  },
  {
    id: 'choralMusic', name: 'Choral Music', kind: 'follower',
    desc: '+1 Culture in every city.', mods: { cityCulture: 1 },
  },
  {
    id: 'zenMeditation', name: 'Zen Meditation', kind: 'follower',
    desc: '+1 Amenity in every city.', mods: { amenities: 1 },
  },
  {
    id: 'workEthic', name: 'Work Ethic', kind: 'follower',
    desc: '+1 Production in every city.', mods: { cityProduction: 1 },
  },
  {
    id: 'religiousCommunity', name: 'Religious Community', kind: 'follower',
    desc: '+1 Housing in every city.', mods: { housing: 1 },
  },
  {
    id: 'divineInspiration', name: 'Divine Inspiration', kind: 'follower',
    desc: '+10% Great People points.', mods: { greatPeoplePct: 10 },
  },

  // ---------------------------------------------------------------- Worship
  {
    id: 'cathedral', name: 'Cathedral', kind: 'worship',
    desc: '+2 Faith in every city, +10% Tourism.', mods: { cityFaith: 2, tourismPct: 10 },
  },
  {
    id: 'mosque', name: 'Mosque', kind: 'worship',
    desc: '+10% Faith.', mods: { faithPct: 10 },
  },
  {
    id: 'pagoda', name: 'Pagoda', kind: 'worship',
    desc: '+1 Amenity in every city, +5% Faith.', mods: { amenities: 1, faithPct: 5 },
  },
  {
    id: 'meetingHouse', name: 'Meeting House', kind: 'worship',
    desc: '+1 Production and +1 Faith in every city.', mods: { cityProduction: 1, cityFaith: 1 },
  },
  {
    id: 'synagogue', name: 'Synagogue', kind: 'worship',
    desc: '+2 Gold and +1 Faith in every city.', mods: { cityGold: 2, cityFaith: 1 },
  },
  {
    id: 'wat', name: 'Wat', kind: 'worship',
    desc: '+1 Science and +1 Faith in every city.', mods: { cityScience: 1, cityFaith: 1 },
  },
  {
    id: 'stupa', name: 'Stupa', kind: 'worship',
    desc: '+1 Amenity and +1 Faith in every city.', mods: { amenities: 1, cityFaith: 1 },
  },
];

export const BELIEF_BY_ID: Record<string, BeliefDef> = Object.fromEntries(BELIEFS.map((b) => [b.id, b]));
export const PANTHEONS = BELIEFS.filter((b) => b.kind === 'pantheon');
export const FOUNDER_BELIEFS = BELIEFS.filter((b) => b.kind === 'founder');
export const FOLLOWER_BELIEFS = BELIEFS.filter((b) => b.kind === 'follower');
export const WORSHIP_BELIEFS = BELIEFS.filter((b) => b.kind === 'worship');

export const RELIGION_NAMES = [
  'Buddhism', 'Christianity', 'Confucianism', 'Hinduism', 'Islam', 'Judaism',
  'Shinto', 'Sikhism', 'Taoism', 'Zoroastrianism', 'Catholicism', 'Orthodoxy',
];

export const RELIGION_COLORS = [
  '#f4d35e', '#e05a47', '#7fb069', '#ff8c42', '#3fa7d6', '#9b5de5',
  '#f15bb5', '#00bbf9', '#fee440', '#00f5d4', '#ffb703', '#8ecae6',
];
