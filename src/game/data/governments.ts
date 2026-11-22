import type { GovernmentDef, PolicyDef } from '../types';

export const GOVERNMENTS: GovernmentDef[] = [
  {
    id: 'chiefdom', name: 'Chiefdom', era: 'ancient', civic: 'codeOfLaws', slots: ['military'],
    inherent: 'The first stirrings of organized power.', mods: {},
  },
  {
    id: 'autocracy', name: 'Autocracy', era: 'ancient', civic: 'politicalPhilosophy',
    slots: ['military', 'economic', 'wildcard'],
    inherent: '+1 Production and +1 Gold in every city.',
    mods: { cityProduction: 1, cityGold: 1 },
  },
  {
    id: 'oligarchy', name: 'Oligarchy', era: 'ancient', civic: 'politicalPhilosophy',
    slots: ['military', 'military', 'wildcard'],
    inherent: '+4 Combat Strength for all units.',
    mods: { combat: 4 },
  },
  {
    id: 'classicalRepublic', name: 'Classical Republic', era: 'classical', civic: 'politicalPhilosophy',
    slots: ['economic', 'economic', 'wildcard'],
    inherent: '+1 Amenity in every city, +10% Great People points.',
    mods: { amenities: 1, greatPeoplePct: 10 },
  },
  {
    id: 'merchantRepublic', name: 'Merchant Republic', era: 'medieval', civic: 'exploration',
    slots: ['economic', 'economic', 'diplomatic', 'wildcard'],
    inherent: '+2 Trade Route capacity, +15% Gold.',
    mods: { tradeRoutes: 2, goldPct: 15 },
  },
  {
    id: 'monarchy', name: 'Monarchy', era: 'medieval', civic: 'divineRight',
    slots: ['military', 'military', 'economic', 'wildcard'],
    inherent: '+2 Housing in every city, +1 Production.',
    mods: { housing: 2, cityProduction: 1 },
  },
  {
    id: 'theocracy', name: 'Theocracy', era: 'medieval', civic: 'reformedChurch',
    slots: ['military', 'economic', 'economic', 'wildcard'],
    inherent: '+10% Faith, 15% cheaper Faith purchases.',
    mods: { faithPct: 10, faithPurchaseDiscount: 15 },
  },
  {
    id: 'democracy', name: 'Democracy', era: 'modern', civic: 'suffrage',
    slots: ['economic', 'economic', 'economic', 'wildcard', 'wildcard'],
    inherent: '+15% Great People points, 15% cheaper Gold purchases.',
    mods: { greatPeoplePct: 15, goldPurchaseDiscount: 15 },
  },
  {
    id: 'communism', name: 'Communism', era: 'modern', civic: 'ideology',
    slots: ['military', 'economic', 'economic', 'wildcard', 'wildcard'],
    inherent: '+10% Production, +5% Science.',
    mods: { productionPct: 10, sciencePct: 5 },
  },
  {
    id: 'fascism', name: 'Fascism', era: 'modern', civic: 'totalitarianism',
    slots: ['military', 'military', 'military', 'economic', 'wildcard'],
    inherent: '+5 Combat Strength, +15% unit production.',
    mods: { combat: 5, unitProductionPct: 15 },
  },
  {
    id: 'technocracy', name: 'Technocracy', era: 'information', civic: 'socialMedia',
    slots: ['economic', 'economic', 'diplomatic', 'wildcard', 'wildcard'],
    inherent: '+10% Science, +10% Great People points.',
    mods: { sciencePct: 10, greatPeoplePct: 10 },
  },
];

export const GOVERNMENT_BY_ID: Record<string, GovernmentDef> = Object.fromEntries(GOVERNMENTS.map((g) => [g.id, g]));

export const POLICIES: PolicyDef[] = [
  // Ancient
  {
    id: 'urbanPlanning', name: 'Urban Planning', era: 'ancient', slot: 'economic', civic: 'codeOfLaws',
    desc: '+1 Production in every city.', mods: { cityProduction: 1 },
  },
  {
    id: 'godKing', name: 'God King', era: 'ancient', slot: 'economic', civic: 'codeOfLaws',
    desc: '+1 Faith and +1 Gold in every city.', mods: { cityFaith: 1, cityGold: 1 },
  },
  {
    id: 'discipline', name: 'Discipline', era: 'ancient', slot: 'military', civic: 'codeOfLaws',
    desc: '+5 Combat Strength against barbarians.', mods: { vsBarbarians: 5 },
  },
  {
    id: 'survey', name: 'Survey', era: 'ancient', slot: 'wildcard', civic: 'codeOfLaws',
    desc: '+1 Sight for all units.', mods: { sight: 1 },
  },
  {
    id: 'agoge', name: 'Agoge', era: 'ancient', slot: 'military', civic: 'craftsmanship',
    desc: '+50% Production toward melee, ranged and anti-cavalry units.', mods: { unitProductionPct: 50 },
  },
  {
    id: 'ilkum', name: 'Ilkum', era: 'ancient', slot: 'economic', civic: 'craftsmanship',
    desc: '+30% Production toward Builders.', mods: { builderProductionPct: 30 },
  },
  {
    id: 'caravansaries', name: 'Caravansaries', era: 'ancient', slot: 'economic', civic: 'foreignTrade',
    desc: '+2 Gold from trade routes.', mods: { tradeGold: 2 },
  },
  {
    id: 'maritimeIndustries', name: 'Maritime Industries', era: 'ancient', slot: 'economic', civic: 'foreignTrade',
    desc: '+1 Production in every city.', mods: { cityProduction: 1 },
  },
  {
    id: 'conscription', name: 'Conscription', era: 'ancient', slot: 'military', civic: 'stateWorkforce',
    desc: '-1 Gold maintenance per unit.', mods: { maintenance: -1 },
  },
  {
    id: 'landSurveyors', name: 'Land Surveyors', era: 'ancient', slot: 'economic', civic: 'stateWorkforce',
    desc: '-25% Gold purchase cost.', mods: { goldPurchaseDiscount: 25 },
  },
  {
    id: 'colonization', name: 'Colonization', era: 'ancient', slot: 'economic', civic: 'earlyEmpire',
    desc: '+50% Production toward Settlers.', mods: { settlerProductionPct: 50 },
  },
  {
    id: 'limitanei', name: 'Limitanei', era: 'ancient', slot: 'military', civic: 'earlyEmpire',
    desc: '+5 city defense.', mods: { cityDefense: 5 },
  },
  {
    id: 'inspiration', name: 'Inspiration', era: 'ancient', slot: 'wildcard', civic: 'mysticism',
    desc: '+25% Great People points.', mods: { greatPeoplePct: 25 },
  },
  {
    id: 'revelation', name: 'Revelation', era: 'ancient', slot: 'wildcard', civic: 'mysticism',
    desc: '+50% Great Prophet points.', mods: { greatProphetPct: 50 },
  },
  {
    id: 'maneuver', name: 'Maneuver', era: 'ancient', slot: 'military', civic: 'militaryTradition',
    desc: '+25% Production toward all units.', mods: { unitProductionPct: 25 },
  },
  {
    id: 'strategos', name: 'Strategos', era: 'ancient', slot: 'wildcard', civic: 'militaryTradition',
    desc: '+50% Great General points.', mods: { greatGeneralPct: 50 },
  },
  {
    id: 'diplomaticLeague', name: 'Diplomatic League', era: 'classical', slot: 'diplomatic', civic: 'politicalPhilosophy',
    desc: '+2 Gold per turn from diplomacy.', mods: { empireGold: 2 },
  },
  {
    id: 'bastions', name: 'Bastions', era: 'classical', slot: 'military', civic: 'defensiveTactics',
    desc: '+6 city defense.', mods: { cityDefense: 6 },
  },
  {
    id: 'scripture', name: 'Scripture', era: 'classical', slot: 'wildcard', civic: 'theologyCivic',
    desc: '+25% Faith.', mods: { faithPct: 25 },
  },
  {
    id: 'aesthetics', name: 'Aesthetics', era: 'classical', slot: 'wildcard', civic: 'humanism',
    desc: '+20% Culture.', mods: { culturePct: 20 },
  },
  {
    id: 'serfdom', name: 'Serfdom', era: 'medieval', slot: 'economic', civic: 'feudalism',
    desc: '+2 charges for newly trained Builders.', mods: { builderCharges: 2 },
  },
  {
    id: 'townCharters', name: 'Town Charters', era: 'medieval', slot: 'economic', civic: 'civilService',
    desc: '+1 Gold in every city.', mods: { cityGold: 1 },
  },
  {
    id: 'craftsmen', name: 'Craftsmen', era: 'medieval', slot: 'economic', civic: 'guilds',
    desc: '+25% Production toward buildings.', mods: { buildingProductionPct: 25 },
  },
  {
    id: 'tradeConfederation', name: 'Trade Confederation', era: 'medieval', slot: 'economic', civic: 'guilds',
    desc: '+1 Trade Route capacity.', mods: { tradeRoutes: 1 },
  },
  {
    id: 'professionalArmy', name: 'Professional Army', era: 'renaissance', slot: 'military', civic: 'mercenaries',
    desc: '-1 Gold maintenance per unit.', mods: { maintenance: -1 },
  },
  {
    id: 'rationalism', name: 'Rationalism', era: 'renaissance', slot: 'wildcard', civic: 'theEnlightenment',
    desc: '+15% Science.', mods: { sciencePct: 15 },
  },
  {
    id: 'publicWorks', name: 'Public Works', era: 'renaissance', slot: 'economic', civic: 'civilEngineering',
    desc: '+10% Production.', mods: { productionPct: 10 },
  },
  {
    id: 'leveeEnMasse', name: 'Levée en Masse', era: 'industrial', slot: 'military', civic: 'nationalism',
    desc: '+25% Production toward all units.', mods: { unitProductionPct: 25 },
  },
  {
    id: 'colonialOffices', name: 'Colonial Offices', era: 'renaissance', slot: 'economic', civic: 'colonialism',
    desc: '+2 Gold in every city.', mods: { cityGold: 2 },
  },
  {
    id: 'freeMarket', name: 'Free Market', era: 'industrial', slot: 'economic', civic: 'capitalism',
    desc: '+15% Gold.', mods: { goldPct: 15 },
  },
  {
    id: 'newDeal', name: 'New Deal', era: 'modern', slot: 'economic', civic: 'suffrage',
    desc: '+2 Housing, +1 Amenity in every city.', mods: { housing: 2, amenities: 1 },
  },
  {
    id: 'totalWar', name: 'Total War', era: 'modern', slot: 'military', civic: 'totalitarianism',
    desc: '+4 Combat Strength for all units.', mods: { combat: 4 },
  },
  {
    id: 'grandOpera', name: 'Grand Opera', era: 'modern', slot: 'wildcard', civic: 'massMedia',
    desc: '+20% Culture.', mods: { culturePct: 20 },
  },
  {
    id: 'heritageTourism', name: 'Heritage Tourism', era: 'atomic', slot: 'wildcard', civic: 'culturalHeritage',
    desc: '+50% Tourism.', mods: { tourismPct: 50 },
  },
  {
    id: 'containment', name: 'Containment', era: 'atomic', slot: 'diplomatic', civic: 'coldWar',
    desc: '+3 Combat Strength for all units.', mods: { combat: 3 },
  },
  {
    id: 'spacefaring', name: 'Spacefaring', era: 'atomic', slot: 'wildcard', civic: 'spaceRace',
    desc: '+10% Production.', mods: { productionPct: 10 },
  },
  {
    id: 'ecommerce', name: 'E-Commerce', era: 'information', slot: 'economic', civic: 'globalization',
    desc: '+20% Gold.', mods: { goldPct: 20 },
  },
  {
    id: 'socialMedia', name: 'Social Media', era: 'information', slot: 'wildcard', civic: 'socialMedia',
    desc: '+50% Tourism.', mods: { tourismPct: 50 },
  },
];

export const POLICY_BY_ID: Record<string, PolicyDef> = Object.fromEntries(POLICIES.map((p) => [p.id, p]));
