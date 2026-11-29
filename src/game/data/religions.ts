import type { BeliefDef } from '../types';

export const BELIEFS: BeliefDef[] = [
  // ---------------------------------------------------------------- Pantheon
  {
    id: 'earthGoddess', name: 'Earth Goddess', kind: 'pantheon',
    desc: '+1 Faith from tiles with Breathtaking Appeal.',
  },
  {
    id: 'fireGoddess', name: 'Fire Goddess', kind: 'pantheon',
    desc: '+2 Faith from Geothermal Fissures and Volcanic Soil.',
  },
  {
    id: 'goddessOfFestivals', name: 'Goddess of Festivals', kind: 'pantheon',
    desc: '+1 Culture from Plantations.',
  },
  {
    id: 'goddessOfTheHunt', name: 'Goddess of the Hunt', kind: 'pantheon',
    desc: '+1 Food and +1 Production from Camps.',
  },
  {
    id: 'godOfCraftsmen', name: 'God of Craftsmen', kind: 'pantheon',
    desc: '+1 Production and +1 Faith from improved Strategic resources.',
  },
  {
    id: 'godOfHealing', name: 'God of Healing', kind: 'pantheon',
    desc: '+30 healing in your Holy Site district and adjacent tiles.',
  },
  {
    id: 'godOfWar', name: 'God of War', kind: 'pantheon',
    desc: '+50% of a defeated combat unit’s Strength as Faith when defeated within 8 tiles of your Holy Site.',
  },
  {
    id: 'initiationRites', name: 'Initiation Rites', kind: 'pantheon',
    desc: '+50 Faith for each Barbarian Outpost cleared; the unit that clears it heals 100 HP.',
  },
  {
    id: 'religiousIdols', name: 'Religious Idols', kind: 'pantheon',
    desc: '+2 Faith from Mines on Luxury and Bonus resources.',
  },
  {
    id: 'godOfTheOpenSky', name: 'God of the Open Sky', kind: 'pantheon',
    desc: '+1 Culture from each Pasture.',
  },
  {
    id: 'stoneCircles', name: 'Stone Circles', kind: 'pantheon',
    desc: '+2 Faith from each Quarry.',
  },
  {
    id: 'religiousSettlements', name: 'Religious Settlements', kind: 'pantheon',
    desc: 'Receive a Settler in your Capital; border expansion is 15% faster.', mods: { borderGrowthPct: 15 },
  },
  {
    id: 'divineSpark', name: 'Divine Spark', kind: 'pantheon',
    desc: '+1 Great Person point from Holy Sites; +1 from Campuses with a Library and Theater Squares with an Amphitheater.',
  },
  {
    id: 'fertilityRites', name: 'Fertility Rites', kind: 'pantheon',
    desc: '+10% city growth.', mods: { growthPct: 10 },
  },
  {
    id: 'godOfTheSea', name: 'God of the Sea', kind: 'pantheon',
    desc: '+1 Production from each Fishing Boats improvement.',
  },
  {
    id: 'ladyOfTheReeds', name: 'Lady of the Reeds and Marshes', kind: 'pantheon',
    desc: '+2 Production from Marsh, Oasis, and Desert Floodplains tiles.',
  },
  {
    id: 'desertFolklore', name: 'Desert Folklore', kind: 'pantheon',
    desc: 'Holy Sites get +1 Faith for each adjacent Desert tile.',
  },
  {
    id: 'danceOfTheAurora', name: 'Dance of the Aurora', kind: 'pantheon',
    desc: 'Holy Sites get +1 Faith for each adjacent Tundra tile.',
  },
  {
    id: 'sacredPath', name: 'Sacred Path', kind: 'pantheon',
    desc: 'Holy Sites get +1 Faith for each adjacent Rainforest tile.',
  },
  {
    id: 'riverGoddess', name: 'River Goddess', kind: 'pantheon',
    desc: '+2 Housing and +2 Amenities in cities with a Holy Site adjacent to a River.',
  },
  {
    id: 'monumentToTheGods', name: 'Monument to the Gods', kind: 'pantheon',
    desc: '+15% Production toward Ancient and Classical Wonders.',
  },
  {
    id: 'cityPatronGoddess', name: 'City Patron Goddess', kind: 'pantheon',
    desc: '+25% Production toward districts in cities without a specialty district.',
  },
  {
    id: 'godOfTheForge', name: 'God of the Forge', kind: 'pantheon',
    desc: '+25% Production toward Ancient and Classical military units.',
  },

  // ---------------------------------------------------------------- Founder
  {
    id: 'churchProperty', name: 'Church Property', kind: 'founder',
    desc: '+2 Gold for each city following this Religion.', availableRulesets: ['base', 'riseAndFall'],
  },
  {
    id: 'tithe', name: 'Tithe', kind: 'founder',
    desc: '+3 Gold for each city following this Religion.',
  },
  {
    id: 'worldChurch', name: 'World Church', kind: 'founder',
    desc: '+1 Culture for every 4 Followers of this Religion.',
  },
  {
    id: 'crossCulturalDialogue', name: 'Cross-Cultural Dialogue', kind: 'founder',
    desc: '+1 Science for every 4 Followers of this Religion.',
  },
  {
    id: 'pilgrimage', name: 'Pilgrimage', kind: 'founder',
    desc: '+2 Faith for each city following this Religion.',
  },
  {
    id: 'sacredPlaces', name: 'Sacred Places', kind: 'founder',
    desc: '+2 Science, Culture, Gold, and Faith for each city following this Religion that has a World Wonder.', availableRulesets: ['gatheringStorm'],
  },
  {
    id: 'layMinistry', name: 'Lay Ministry', kind: 'founder',
    desc: '+1 Faith from each Holy Site and +1 Culture from each Theater Square in cities following this Religion.',
  },
  {
    id: 'stewardship', name: 'Stewardship', kind: 'founder',
    desc: '+1 Science from each Campus and +1 Gold from each Commercial Hub in cities following this Religion.',
  },
  {
    id: 'religiousUnity', name: 'Religious Unity', kind: 'founder',
    desc: '+1 Envoy when a City-State first adopts this Religion.',
  },
  {
    id: 'papalPrimacy', name: 'Papal Primacy', kind: 'founder',
    desc: 'City-State type bonuses from Envoys are 50% stronger while the City-State follows this Religion.',
  },

  // ---------------------------------------------------------------- Follower
  {
    id: 'jesuitEducation', name: 'Jesuit Education', kind: 'follower',
    desc: 'Allows Campus and Theater Square buildings to be purchased with Faith in cities following this Religion.',
  },
  {
    id: 'reliquaries', name: 'Reliquaries', kind: 'follower',
    desc: 'Relics and Heroic Relics generate triple Faith and Tourism.',
  },
  {
    id: 'feedTheWorld', name: 'Feed the World', kind: 'follower',
    desc: 'Shrines and Temples provide +3 Food and +2 Housing each in cities following this Religion.',
  },
  {
    id: 'choralMusic', name: 'Choral Music', kind: 'follower',
    desc: '+1 Faith from each Holy Site and +1 Culture from each Theater Square in cities following this Religion.',
  },
  {
    id: 'zenMeditation', name: 'Zen Meditation', kind: 'follower',
    desc: '+1 Amenity in cities following this Religion with at least two specialty districts.',
  },
  {
    id: 'workEthic', name: 'Work Ethic', kind: 'follower',
    desc: 'Holy Site Faith adjacency also provides Production.',
  },
  {
    id: 'religiousCommunity', name: 'Religious Community', kind: 'follower',
    desc: 'International Trade Routes provide +2 Gold to cities with Holy Sites and +2 for each building in the Holy Site district.',
  },
  {
    id: 'divineInspiration', name: 'Divine Inspiration', kind: 'follower',
    desc: 'World Wonders provide +4 Faith in cities following this Religion.',
  },
  {
    id: 'warriorMonks', name: 'Warrior Monks', kind: 'follower',
    desc: 'Allows Faith purchase of Warrior Monks; completing a Holy Site culture bombs adjacent tiles.',
  },

  // ---------------------------------------------------------------- Enhancer
  {
    id: 'crusade', name: 'Crusade', kind: 'enhancer',
    desc: '+10 Combat Strength within foreign cities following this Religion.',
  },
  {
    id: 'defenderOfTheFaith', name: 'Defender of the Faith', kind: 'enhancer',
    desc: '+5 Combat Strength within friendly cities following this Religion.',
  },
  {
    id: 'holyOrder', name: 'Holy Order', kind: 'enhancer',
    desc: 'Missionaries and Apostles are 30% cheaper to purchase with Faith.',
  },
  {
    id: 'holyWaters', name: 'Holy Waters', kind: 'enhancer',
    desc: '+10 healing for religious units in or adjacent to a Holy Site in a city following this Religion.', availableRulesets: ['gatheringStorm'],
  },
  {
    id: 'itinerantPreachers', name: 'Itinerant Preachers', kind: 'enhancer',
    desc: 'Religion spreads to cities 30% farther away.',
  },
  {
    id: 'missionaryZeal', name: 'Missionary Zeal', kind: 'enhancer',
    desc: 'Religious units ignore additional movement costs from terrain and features.',
  },
  {
    id: 'monasticIsolation', name: 'Monastic Isolation', kind: 'enhancer',
    desc: 'This Religion’s pressure never drops due to losses in Theological Combat, including Condemn Heretic.',
  },
  {
    id: 'religiousColonization', name: 'Religious Colonization', kind: 'enhancer',
    desc: 'New cities founded by a civilization following this Religion start with it.',
  },
  {
    id: 'scripture', name: 'Scripture', kind: 'enhancer',
    desc: 'Religious spread from adjacent city pressure is 25% stronger, or 50% after Printing.',
  },

  // ---------------------------------------------------------------- Worship
  {
    id: 'cathedral', name: 'Cathedral', kind: 'worship',
    desc: 'Allows construction or Faith purchase of a Cathedral in cities following this Religion.', faithCost: 380, worshipBuilding: 'cathedral',
  },
  {
    id: 'mosque', name: 'Mosque', kind: 'worship',
    desc: 'Allows construction or Faith purchase of a Mosque in cities following this Religion.', faithCost: 380, worshipBuilding: 'mosque',
  },
  {
    id: 'pagoda', name: 'Pagoda', kind: 'worship',
    desc: 'Allows construction or Faith purchase of a Pagoda in cities following this Religion.', faithCost: 380, worshipBuilding: 'pagoda',
  },
  {
    id: 'meetingHouse', name: 'Meeting House', kind: 'worship',
    desc: 'Allows construction or Faith purchase of a Meeting House in cities following this Religion.', faithCost: 380, worshipBuilding: 'meetingHouse',
  },
  {
    id: 'synagogue', name: 'Synagogue', kind: 'worship',
    desc: 'Allows construction or Faith purchase of a Synagogue in cities following this Religion.', faithCost: 380, worshipBuilding: 'synagogue',
  },
  {
    id: 'wat', name: 'Wat', kind: 'worship',
    desc: 'Allows construction or Faith purchase of a Wat in cities following this Religion.', faithCost: 380, worshipBuilding: 'wat',
  },
  {
    id: 'stupa', name: 'Stupa', kind: 'worship',
    desc: 'Allows construction or Faith purchase of a Stupa in cities following this Religion.', faithCost: 380, worshipBuilding: 'stupa',
  },
  {
    id: 'darEMehr', name: 'Dar-e Mehr', kind: 'worship',
    desc: 'Allows construction or Faith purchase of a Dar-e Mehr (+3 Faith and +1 Faith for each era since it was built or last repaired).', faithCost: 380, worshipBuilding: 'darEMehr',
  },
  {
    id: 'gurdwara', name: 'Gurdwara', kind: 'worship',
    desc: 'Allows construction or Faith purchase of a Gurdwara (+3 Faith, +2 Food, +1 Housing).', faithCost: 380, worshipBuilding: 'gurdwara',
  },
];

export const BELIEF_BY_ID: Record<string, BeliefDef> = Object.fromEntries(BELIEFS.map((b) => [b.id, b]));
export const PANTHEONS = BELIEFS.filter((b) => b.kind === 'pantheon');
export const FOUNDER_BELIEFS = BELIEFS.filter((b) => b.kind === 'founder');
export const FOLLOWER_BELIEFS = BELIEFS.filter((b) => b.kind === 'follower');
export const WORSHIP_BELIEFS = BELIEFS.filter((b) => b.kind === 'worship');
export const ENHANCER_BELIEFS = BELIEFS.filter((b) => b.kind === 'enhancer');

export const RELIGION_NAMES = [
  'Buddhism', 'Christianity', 'Confucianism', 'Hinduism', 'Islam', 'Judaism',
  'Shinto', 'Sikhism', 'Taoism', 'Zoroastrianism', 'Catholicism', 'Orthodoxy',
];

export const RELIGION_COLORS = [
  '#f4d35e', '#e05a47', '#7fb069', '#ff8c42', '#3fa7d6', '#9b5de5',
  '#f15bb5', '#00bbf9', '#fee440', '#00f5d4', '#ffb703', '#8ecae6',
];
