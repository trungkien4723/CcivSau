import type { GovernmentDef, PolicyDef } from '../types';

export const GOVERNMENTS: GovernmentDef[] = [
  {
    id: 'chiefdom', name: 'Chiefdom', era: 'ancient', civic: 'codeOfLaws', slots: ['military', 'economic'],
    influencePointsPerTurn: 1, influencePointsThreshold: 100, influenceTokensPerThreshold: 1,
    inherent: 'The first stirrings of organized power.', mods: {},
  },
  {
    id: 'autocracy', name: 'Autocracy', era: 'ancient', civic: 'politicalPhilosophy',
    slots: ['military', 'economic', 'diplomatic', 'wildcard'],
    baseGameInherent: '+1 to all yields for each Palace in a city.',
    influencePointsPerTurn: 3, influencePointsThreshold: 100, influenceTokensPerThreshold: 1,
    diplomaticFavorPerTurn: 1,
    inherent: '+1 to all yields for each Government Plaza building, Diplomatic Quarter building, and Palace in a city.',
    mods: {},
  },
  {
    id: 'oligarchy', name: 'Oligarchy', era: 'ancient', civic: 'politicalPhilosophy',
    slots: ['military', 'military', 'economic', 'wildcard'],
    baseGameInherent: 'All land melee units gain +4 Combat Strength.',
    influencePointsPerTurn: 3, influencePointsThreshold: 100, influenceTokensPerThreshold: 1,
    diplomaticFavorPerTurn: 1,
    inherent: '+4 Combat Strength for land melee, anti-cavalry, and naval melee units.',
    mods: {},
  },
  {
    id: 'classicalRepublic', name: 'Classical Republic', era: 'classical', civic: 'politicalPhilosophy',
    slots: ['economic', 'economic', 'diplomatic', 'wildcard'],
    baseGameInherent: '+1 Amenity in each city with a district.',
    influencePointsPerTurn: 3, influencePointsThreshold: 100, influenceTokensPerThreshold: 1,
    diplomaticFavorPerTurn: 1,
    inherent: '+1 Housing and +1 Amenity in each city with a district.',
    mods: {},
  },
  {
    id: 'merchantRepublic', name: 'Merchant Republic', era: 'medieval', civic: 'exploration',
    slots: ['military', 'economic', 'economic', 'diplomatic', 'diplomatic', 'wildcard'],
    baseGameInherent: '+2 Trade Route capacity.',
    influencePointsPerTurn: 5, influencePointsThreshold: 150, influenceTokensPerThreshold: 2,
    diplomaticFavorPerTurn: 2,
    inherent: '+10% Gold in cities with an established Governor.',
    mods: {},
  },
  {
    id: 'monarchy', name: 'Monarchy', era: 'medieval', civic: 'divineRight',
    slots: ['military', 'military', 'economic', 'diplomatic', 'wildcard', 'wildcard'],
    baseGameInherent: '+50% Production toward defensive buildings; +1 Housing per level of Walls.',
    influencePointsPerTurn: 5, influencePointsThreshold: 150, influenceTokensPerThreshold: 2,
    diplomaticFavorPerTurn: 2,
    inherent: '+1 Housing per level of Walls.',
    mods: {},
  },
  {
    id: 'theocracy', name: 'Theocracy', era: 'medieval', civic: 'reformedChurch',
    slots: ['military', 'military', 'economic', 'economic', 'diplomatic', 'wildcard'],
    baseGameInherent: 'Land military units may be purchased with Faith in cities with a Holy Site; all units gain +5 Religious Strength in Theological Combat.',
    influencePointsPerTurn: 5, influencePointsThreshold: 150, influenceTokensPerThreshold: 2,
    diplomaticFavorPerTurn: 2,
    inherent: '+5 Religious Strength in Theological Combat; +0.5 Faith per Citizen in cities with an established Governor.',
    mods: {},
  },
  {
    id: 'democracy', name: 'Democracy', era: 'modern', civic: 'suffrage',
    slots: ['military', 'economic', 'economic', 'economic', 'diplomatic', 'diplomatic', 'wildcard', 'wildcard'],
    baseGameInherent: 'Great People patronage costs 50% less Gold.',
    influencePointsPerTurn: 7, influencePointsThreshold: 200, influenceTokensPerThreshold: 3,
    diplomaticFavorPerTurn: 3,
    inherent: 'Trade Routes to an Ally or Suzerain city provide +4 Food and +4 Production for both cities; Alliance Points with all Allies increase by +0.25 per turn.',
    mods: {},
  },
  {
    id: 'communism', name: 'Communism', era: 'modern', civic: 'ideology',
    slots: ['military', 'military', 'military', 'economic', 'economic', 'economic', 'diplomatic', 'wildcard'],
    baseGameInherent: 'Land units gain +4 Defense Strength.',
    influencePointsPerTurn: 7, influencePointsThreshold: 200, influenceTokensPerThreshold: 3,
    diplomaticFavorPerTurn: 3,
    inherent: '+0.6 Production per Citizen in cities with an established Governor.',
    mods: {},
  },
  {
    id: 'fascism', name: 'Fascism', era: 'modern', civic: 'totalitarianism',
    slots: ['military', 'military', 'military', 'military', 'economic', 'diplomatic', 'wildcard', 'wildcard'],
    baseGameInherent: 'All combat units gain +5 Combat Strength.',
    influencePointsPerTurn: 7, influencePointsThreshold: 200, influenceTokensPerThreshold: 3,
    diplomaticFavorPerTurn: 3,
    inherent: '+5 Combat Strength for all units; 15% less War Weariness.',
    mods: { combat: 5 },
  },
  {
    id: 'digitalDemocracy', requiresRuleset: 'gatheringStorm', name: 'Digital Democracy', era: 'information', civic: 'distributedSovereignty',
    slots: ['military', 'economic', 'diplomatic', 'diplomatic', 'diplomatic', 'wildcard', 'wildcard', 'wildcard', 'wildcard', 'wildcard'],
    influencePointsPerTurn: 9, influencePointsThreshold: 250, influenceTokensPerThreshold: 4,
    diplomaticFavorPerTurn: 4,
    inherent: '+2 Amenities in all cities, +2 Culture per Specialty District.',
    mods: { amenities: 2, culturePerSpecialtyDistrict: 2 },
  },
  {
    id: 'corporateLibertarianism', requiresRuleset: 'gatheringStorm', name: 'Corporate Libertarianism', era: 'information', civic: 'venturePolitics',
    slots: ['military', 'military', 'military', 'economic', 'diplomatic', 'wildcard', 'wildcard', 'wildcard', 'wildcard', 'wildcard'],
    influencePointsPerTurn: 9, influencePointsThreshold: 250, influenceTokensPerThreshold: 4,
    diplomaticFavorPerTurn: 4,
    inherent: 'Commercial Hubs and Encampments provide +10% Production to their cities; improved strategic resources provide +1 per turn.',
    mods: { productionPerCommercialHubEncampmentPct: 10 },
  },
  {
    id: 'syntheticTechnocracy', requiresRuleset: 'gatheringStorm', name: 'Synthetic Technocracy', era: 'information', civic: 'optimizationImperative',
    slots: ['military', 'economic', 'economic', 'economic', 'diplomatic', 'wildcard', 'wildcard', 'wildcard', 'wildcard', 'wildcard'],
    influencePointsPerTurn: 9, influencePointsThreshold: 250, influenceTokensPerThreshold: 4,
    diplomaticFavorPerTurn: 4,
    inherent: '+3 Power in all cities and +30% Production toward City Projects.',
    mods: { projectProductionPct: 30 },
  },
];

export const GOVERNMENT_BY_ID: Record<string, GovernmentDef> = Object.fromEntries(GOVERNMENTS.map((g) => [g.id, g]));

export const POLICIES: PolicyDef[] = [
  {
    id: 'hallyu', requiresRuleset: 'gatheringStorm', name: 'Hallyu', era: 'future', slot: 'wildcard', civic: 'culturalHegemony',
    desc: 'Rock Bands may choose any possible promotion instead of receiving a random selection.',
  },
  {
    id: 'isolationism', name: 'Isolationism', era: 'classical', slot: 'wildcard', civic: 'codeOfLaws', darkAgeOnly: true,
    minWorldEra: 'classical', maxWorldEra: 'industrial',
    desc: 'Domestic Trade Routes provide +2 Food and +2 Production. BUT you cannot train or purchase Settlers, or found new cities.',
  },
  {
    id: 'monasticism', name: 'Monasticism', era: 'classical', slot: 'wildcard', civic: 'codeOfLaws', darkAgeOnly: true,
    minWorldEra: 'classical', maxWorldEra: 'medieval',
    desc: '+75% Science in cities with a Holy Site. BUT -25% Culture in all cities.',
  },
  {
    id: 'robberBarons', name: 'Robber Barons', era: 'industrial', slot: 'wildcard', civic: 'codeOfLaws', darkAgeOnly: true,
    minWorldEra: 'industrial', maxWorldEra: 'atomic',
    desc: '+50% Gold in cities with a Stock Exchange. +25% Production in cities with a Factory. BUT -2 Amenities in all cities.',
  },
  {
    id: 'collectivism', name: 'Collectivism', era: 'modern', slot: 'wildcard', civic: 'codeOfLaws', darkAgeOnly: true,
    minWorldEra: 'modern', maxWorldEra: 'atomic',
    desc: 'Farms provide +1 Food. All cities gain +2 Housing. Industrial Zones provide +100% adjacency bonuses. BUT Great Person Points are earned 50% slower.',
  },
  {
    id: 'inquisition', name: 'Inquisition', era: 'classical', slot: 'wildcard', civic: 'codeOfLaws', darkAgeOnly: true,
    minWorldEra: 'classical', maxWorldEra: 'renaissance',
    desc: 'Start an Inquisition with 1 Apostle charge. Religious units gain +15 Religious Combat Strength in friendly territory. BUT -25% Science in all cities.',
  },
  {
    id: 'twilightValor', name: 'Twilight Valor', era: 'classical', slot: 'wildcard', civic: 'codeOfLaws', darkAgeOnly: true,
    minWorldEra: 'classical', maxWorldEra: 'renaissance',
    desc: '+5 Combat Strength when making melee attacks with eligible military units. BUT units cannot heal outside your territory.',
  },
  {
    id: 'eliteForces', name: 'Elite Forces', era: 'classical', slot: 'wildcard', civic: 'codeOfLaws', darkAgeOnly: true,
    minWorldEra: 'classical', maxWorldEra: 'renaissance',
    desc: '+100% combat experience for all units. BUT combat and Spy units cost +1 Gold maintenance.',
  },
  {
    id: 'disinformationCampaign', name: 'Disinformation Campaign', era: 'information', slot: 'wildcard', civic: 'codeOfLaws', darkAgeOnly: true,
    minWorldEra: 'information', maxWorldEra: 'future',
    desc: 'Each Broadcast Center provides +3 Diplomatic Favor per turn. BUT -10% Science and Culture in all cities.',
  },
  {
    id: 'cyberWarfare', name: 'Cyber Warfare', era: 'information', slot: 'wildcard', civic: 'codeOfLaws', darkAgeOnly: true,
    minWorldEra: 'information', maxWorldEra: 'future',
    desc: '+10 Combat Strength against units from the Information and Future Eras. BUT grievances against you do not decay.',
  },
  {
    id: 'flowerPower', name: 'Flower Power', era: 'atomic', slot: 'wildcard', civic: 'codeOfLaws', darkAgeOnly: true,
    minWorldEra: 'atomic', maxWorldEra: 'future',
    desc: 'Civilizations at peace receive +100% Tourism from your Concerts. BUT Production and purchase costs for land units other than Rock Bands are increased by 100%.',
  },
  {
    id: 'automatedWorkforce', name: 'Automated Workforce', era: 'information', slot: 'wildcard', civic: 'codeOfLaws', darkAgeOnly: true,
    minWorldEra: 'information', maxWorldEra: 'future',
    desc: '+20% Production towards City Projects. BUT -1 Amenity and -5 Loyalty per turn in all cities.',
  },
  {
    id: 'autocracyLegacy', name: 'Autocratic Legacy', era: 'ancient', slot: 'wildcard', civic: 'politicalPhilosophy',
    legacyGovernment: 'autocracy', desc: '+1 to all yields for each Government Plaza building, Diplomatic Quarter building, and Palace in a city.',
  },
  {
    id: 'oligarchyLegacy', name: 'Oligarchic Legacy', era: 'ancient', slot: 'wildcard', civic: 'politicalPhilosophy',
    legacyGovernment: 'oligarchy', desc: '+4 Combat Strength for land melee, anti-cavalry, and naval melee units.',
  },
  {
    id: 'mercantileLegacy', name: 'Mercantile Legacy', era: 'medieval', slot: 'wildcard', civic: 'exploration',
    legacyGovernment: 'merchantRepublic', desc: '+10% Gold in cities with an established Governor.',
  },
  {
    id: 'monarchicLegacy', name: 'Monarchic Legacy', era: 'medieval', slot: 'wildcard', civic: 'divineRight',
    legacyGovernment: 'monarchy', desc: '+1 Housing per level of Walls.',
  },
  {
    id: 'theocraticLegacy', name: 'Theocratic Legacy', era: 'medieval', slot: 'wildcard', civic: 'reformedChurch',
    legacyGovernment: 'theocracy', desc: '+5 Religious Strength in Theological Combat; +0.5 Faith per Citizen in cities with an established Governor.',
  },
  {
    id: 'democraticLegacy', name: 'Democratic Legacy', era: 'modern', slot: 'wildcard', civic: 'suffrage',
    legacyGovernment: 'democracy', desc: 'Trade Routes to an Ally or Suzerain city provide +4 Food and +4 Production for both cities; Alliance Points with all Allies increase by +0.25 per turn.',
  },
  {
    id: 'communistLegacy', name: 'Communist Legacy', era: 'modern', slot: 'wildcard', civic: 'ideology',
    legacyGovernment: 'communism', desc: '+0.6 Production per Citizen in cities with an established Governor.',
  },
  {
    id: 'fascistLegacy', name: 'Fascist Legacy', era: 'modern', slot: 'wildcard', civic: 'totalitarianism',
    legacyGovernment: 'fascism', desc: '+5 Combat Strength for all units; 15% less War Weariness.',
  },
  {
    id: 'classicalRepublicLegacy', name: 'Republican Legacy', era: 'classical', slot: 'wildcard', civic: 'politicalPhilosophy',
    legacyGovernment: 'classicalRepublic', desc: '+1 Housing and +1 Amenity in each city with a district.',
  },
  // Ancient
  {
    id: 'urbanPlanning', name: 'Urban Planning', era: 'ancient', slot: 'economic', civic: 'codeOfLaws', obsoleteCivic: 'theEnlightenment', obsoleteByPolicy: 'rationalism',
    desc: '+1 Production in every city.', mods: { cityProduction: 1 },
  },
  {
    id: 'godKing', name: 'God King', era: 'ancient', slot: 'economic', civic: 'codeOfLaws', obsoleteByPolicy: 'scripture',
    desc: '+1 Faith and +1 Gold in the Capital.',
  },
  {
    id: 'discipline', name: 'Discipline', era: 'ancient', slot: 'military', civic: 'codeOfLaws',
    desc: '+5 Combat Strength against barbarians.', mods: { vsBarbarians: 5 },
  },
  {
    id: 'survey', name: 'Survey', era: 'ancient', slot: 'wildcard', civic: 'codeOfLaws',
    desc: 'Recon units gain +100% experience.',
  },
  {
    id: 'agoge', name: 'Agoge', era: 'ancient', slot: 'military', civic: 'craftsmanship',
    desc: '+50% Production toward Ancient and Classical melee, ranged and anti-cavalry units.',
  },
  {
    id: 'ilkum', name: 'Ilkum', era: 'ancient', slot: 'economic', civic: 'craftsmanship',
    desc: '+30% Production toward Builders.', mods: { builderProductionPct: 30 },
  },
  {
    id: 'caravansaries', name: 'Caravansaries', era: 'ancient', slot: 'economic', civic: 'foreignTrade', obsoleteByPolicy: 'triangularTrade',
    desc: '+2 Gold from trade routes.', mods: { tradeGold: 2 },
  },
  {
    id: 'triangularTrade', name: 'Triangular Trade', era: 'renaissance', slot: 'economic', civic: 'mercantilism',
    desc: '+4 Gold and +1 Faith from all Trade Routes.', mods: { tradeGold: 4, tradeFaith: 1 },
  },
  {
    id: 'logistics', name: 'Logistics', era: 'renaissance', slot: 'military', civic: 'mercantilism',
    desc: '+1 Movement for units starting their turn in your territory.',
  },
  {
    id: 'maritimeIndustries', name: 'Maritime Industries', era: 'ancient', slot: 'economic', civic: 'foreignTrade', obsoleteByPolicy: 'pressGangs',
    desc: '+100% Production toward Ancient and Classical era naval units.',
  },
  {
    id: 'conscription', name: 'Conscription', era: 'ancient', slot: 'military', civic: 'stateWorkforce', obsoleteByPolicy: 'leveeEnMasse',
    desc: '-1 Gold maintenance per unit.', mods: { maintenance: -1 },
  },
  {
    id: 'landSurveyors', name: 'Land Surveyors', era: 'ancient', slot: 'economic', civic: 'stateWorkforce', obsoleteByPolicy: 'expropriation',
    desc: 'Reduces the Gold cost to purchase a tile by 20%.', mods: { tilePurchaseDiscount: 20 },
  },
  {
    id: 'colonization', name: 'Colonization', era: 'ancient', slot: 'economic', civic: 'earlyEmpire', obsoleteByPolicy: 'expropriation',
    desc: '+50% Production toward Settlers.', mods: { settlerProductionPct: 50 },
  },
  {
    id: 'limitanei', name: 'Limitanei', era: 'ancient', slot: 'military', civic: 'earlyEmpire',
    desc: '+2 Loyalty per turn in cities with a garrisoned unit.', mods: { loyaltyIfGarrisoned: 2 },
  },
  {
    id: 'inspiration', name: 'Inspiration', era: 'ancient', slot: 'wildcard', civic: 'mysticism', obsoleteByPolicy: 'scienceFoundations',
    desc: '+2 Great Scientist points per turn.', mods: { greatScientistPoints: 2 },
  },
  {
    id: 'revelation', name: 'Revelation', era: 'ancient', slot: 'wildcard', civic: 'mysticism', obsoleteByPolicy: 'invention',
    desc: '+2 Great Prophet points per turn.', mods: { greatProphetPoints: 2 },
  },
  {
    id: 'invention', name: 'Invention', era: 'renaissance', slot: 'wildcard', civic: 'humanism',
    desc: '+4 Great Engineer points per turn. +2 Great Engineer points per Workshop.',
    mods: { greatEngineerPoints: 4, greatEngineerPerWorkshop: 2 },
  },
  {
    id: 'maneuver', name: 'Maneuver', era: 'ancient', slot: 'military', civic: 'militaryTradition', obsoleteByPolicy: 'chivalry',
    desc: '+50% Production toward Ancient and Classical cavalry units.',
  },
  {
    id: 'chivalry', name: 'Chivalry', era: 'medieval', slot: 'military', civic: 'divineRight', obsoleteByPolicy: 'lightningWarfare',
    desc: '+50% Production toward Industrial era and earlier heavy and light cavalry units.',
  },
  {
    id: 'limes', name: 'Limes', era: 'classical', slot: 'military', civic: 'defensiveTactics', obsoleteByPolicy: 'lightningWarfare',
    desc: '+100% Production toward defensive buildings.',
  },
  {
    id: 'corvee', name: 'Corvée', era: 'ancient', slot: 'economic', civic: 'stateWorkforce',
    obsoleteCivic: 'divineRight', obsoleteByPolicy: 'skyscrapers',
    desc: '+15% Production toward Ancient and Classical Wonders.',
  },
  {
    id: 'gothicArchitecture', name: 'Gothic Architecture', era: 'medieval', slot: 'economic', civic: 'divineRight', obsoleteCivic: 'civilEngineering',
    desc: '+15% Production toward Ancient, Classical, Medieval, and Renaissance Wonders.',
  },
  {
    id: 'skyscrapers', name: 'Skyscrapers', era: 'industrial', slot: 'economic', civic: 'civilEngineering',
    desc: '+15% Production toward all Wonders.',
  },
  {
    id: 'equestrianOrders', name: 'Equestrian Orders', era: 'classical', slot: 'military', civic: 'militaryTrainingCivic', requiresRuleset: 'gatheringStorm',
    desc: 'Improved Horses and Iron resources yield +1 additional resource per turn.',
  },
  {
    id: 'drillManuals', name: 'Drill Manuals', era: 'renaissance', slot: 'military', civic: 'mercantilism', requiresRuleset: 'gatheringStorm',
    desc: 'Improved Niter and Coal resources yield +1 additional resource per turn.',
  },
  {
    id: 'veterancy', name: 'Veterancy', era: 'classical', slot: 'military', civic: 'militaryTrainingCivic',
    desc: '+30% Production toward Encampment and Harbor districts and their buildings.',
  },
  {
    id: 'pressGangs', name: 'Press Gangs', era: 'renaissance', slot: 'military', civic: 'exploration', obsoleteByPolicy: 'internationalWaters',
    desc: '+100% Production toward Industrial era and earlier naval units.',
  },
  {
    id: 'internationalWaters', name: 'International Waters', era: 'atomic', slot: 'military', civic: 'coldWar',
    desc: '+100% Production toward all naval units, excluding Carriers.',
  },
  {
    id: 'propaganda', name: 'Propaganda', era: 'atomic', slot: 'diplomatic', civic: 'coldWar',
    desc: 'Accumulate 25% less War Weariness.', mods: { warWearinessReductionPct: 25 },
  },
  {
    id: 'lightningWarfare', name: 'Lightning Warfare', era: 'modern', slot: 'military', civic: 'totalitarianism',
    desc: '+50% Production toward all heavy and light cavalry units.',
  },
  {
    id: 'feudalContract', name: 'Feudal Contract', era: 'medieval', slot: 'military', civic: 'feudalism', obsoleteByPolicy: 'grandeArmee',
    desc: '+50% Production toward Ancient through Renaissance melee, anti-cavalry, and ranged units.',
  },
  {
    id: 'grandeArmee', name: 'Grande Armée', era: 'industrial', slot: 'military', civic: 'nationalism', obsoleteByPolicy: 'militaryFirst',
    desc: '+50% Production toward Industrial era and earlier melee, anti-cavalry, and ranged units.',
  },
  {
    id: 'militaryFirst', name: 'Military First', era: 'atomic', slot: 'military', civic: 'rapidDeployment',
    desc: '+50% Production toward all melee, anti-cavalry, and ranged units.',
  },
  {
    id: 'strategos', name: 'Strategos', era: 'ancient', slot: 'wildcard', civic: 'militaryTradition',
    desc: '+2 Great General points per turn.', mods: { greatGeneralPoints: 2 },
  },
  {
    id: 'diplomaticLeague', name: 'Diplomatic League', era: 'classical', slot: 'diplomatic', civic: 'politicalPhilosophy',
    desc: 'The first Envoy you send to each City-State counts as two Envoys.',
  },
  {
    id: 'charismaticLeader', name: 'Charismatic Leader', era: 'classical', slot: 'diplomatic', civic: 'politicalPhilosophy', obsoleteByPolicy: 'gunboatDiplomacy',
    desc: '+2 Influence Points per turn toward earning City-State Envoys.', mods: { influencePoints: 2 },
  },
  {
    id: 'raid', name: 'Raid', era: 'classical', slot: 'military', civic: 'militaryTrainingCivic',
    desc: '+50% yields from pillaging and Coastal Raids.', mods: { pillageYieldPct: 50 },
  },
  {
    id: 'warsOfReligion', name: 'Wars of Religion', era: 'classical', slot: 'military', civic: 'theologyCivic',
    desc: '+4 Combat Strength against units of civilizations that follow a different Religion.',
    mods: { vsDifferentReligion: 4 },
  },
  {
    id: 'religiousOrders', name: 'Religious Orders', era: 'medieval', slot: 'military', civic: 'reformedChurch',
    desc: '+5 Religious Strength in Theological Combat for all Religious units.',
  },
  {
    id: 'bastions', name: 'Bastions', era: 'classical', slot: 'military', civic: 'defensiveTactics',
    desc: '+6 City Defense Strength and +5 City Ranged Strength.', mods: { cityDefense: 6, cityRangedCombat: 5 },
  },
  {
    id: 'scripture', name: 'Scripture', era: 'classical', slot: 'wildcard', civic: 'theologyCivic',
    desc: '+100% Holy Site district adjacency bonuses.',
  },
  {
    id: 'aesthetics', name: 'Aesthetics', era: 'classical', slot: 'wildcard', civic: 'humanism', obsoleteByPolicy: 'sportsMedia',
    desc: '+100% Theater Square district adjacency bonuses.',
  },
  {
    id: 'praetorium', requiresRuleset: 'riseAndFall', name: 'Praetorium', era: 'classical', slot: 'diplomatic', civic: 'recordedHistory', obsoleteCivic: 'socialMedia',
    desc: 'Governors provide +2 Loyalty per turn to their city.',
  },
  {
    id: 'naturalPhilosophy', name: 'Natural Philosophy', era: 'classical', slot: 'economic', civic: 'recordedHistory', obsoleteByPolicy: 'fiveYearPlan',
    desc: '+100% Campus district adjacency bonuses.',
  },
  {
    id: 'serfdom', name: 'Serfdom', era: 'medieval', slot: 'economic', civic: 'feudalism',
    desc: '+2 charges for newly trained Builders.', mods: { builderCharges: 2 },
  },
  {
    id: 'townCharters', name: 'Town Charters', era: 'medieval', slot: 'economic', civic: 'civilService', obsoleteByPolicy: 'economicUnion',
    desc: '+100% Commercial Hub district adjacency bonuses.',
  },
  {
    id: 'craftsmen', name: 'Craftsmen', era: 'medieval', slot: 'economic', civic: 'guilds', obsoleteByPolicy: 'fiveYearPlan',
    desc: '+100% Industrial Zone district adjacency bonuses.',
  },
  {
    id: 'navalInfrastructure', name: 'Naval Infrastructure', era: 'medieval', slot: 'economic', civic: 'navalTradition', obsoleteByPolicy: 'economicUnion',
    desc: '+100% Harbor district adjacency bonuses.',
  },
  {
    id: 'economicUnion', name: 'Economic Union', era: 'modern', slot: 'economic', civic: 'suffrage',
    desc: '+100% Commercial Hub and Harbor district adjacency bonuses.',
  },
  {
    id: 'fiveYearPlan', name: 'Five-Year Plan', era: 'modern', slot: 'economic', civic: 'classStruggle',
    desc: '+100% Campus and Industrial Zone district adjacency bonuses.',
  },
  {
    id: 'collectivization', name: 'Collectivization', era: 'modern', slot: 'economic', civic: 'classStruggle',
    desc: '+4 Food from domestic Trade Routes. Requires Communism.', requiresGovernment: 'communism',
  },
  {
    id: 'liberalism', name: 'Liberalism', era: 'renaissance', slot: 'economic', civic: 'theEnlightenment',
    desc: '+1 Amenity to cities with at least 2 Specialty Districts.',
  },
  {
    id: 'tradeConfederation', name: 'Trade Confederation', era: 'renaissance', slot: 'economic', civic: 'mercenaries', obsoleteByPolicy: 'marketEconomy',
    desc: '+1 Culture and +1 Science from international Trade Routes.',
  },
  {
    id: 'marketEconomy', name: 'Market Economy', era: 'information', slot: 'economic', civic: 'globalization',
    desc: 'International Trade Routes provide +1 Gold per improved Luxury and Strategic resource at the destination, and +2 Culture and +2 Science.',
  },
  {
    id: 'nativeConquest', name: 'Native Conquest', era: 'industrial', slot: 'military', civic: 'colonialism',
    desc: 'Combat victories over units from earlier eras provide Gold equal to 50% of the defeated unit’s Combat Strength (on Standard Speed).',
  },
  {
    id: 'raj', name: 'Raj', era: 'industrial', slot: 'diplomatic', civic: 'colonialism',
    desc: '+2 Science, Culture, Faith, and Gold from each City-State you are Suzerain of. +2 Gold from international Trade Routes to City-States.',
  },
  {
    id: 'wisselbanken', name: 'Wisselbanken', era: 'renaissance', slot: 'diplomatic', civic: 'diplomaticService',
    desc: 'Trade Routes to an Ally or a City-State you are Suzerain of provide +2 Food and +2 Production for both cities.',
  },
  {
    id: 'professionalArmy', name: 'Professional Army', era: 'renaissance', slot: 'military', civic: 'mercenaries', obsoleteByPolicy: 'forceModernization',
    desc: '-50% Gold cost for unit upgrades.', mods: { unitUpgradeDiscount: 50 },
  },
  {
    id: 'retinues', name: 'Retinues', era: 'renaissance', slot: 'military', civic: 'mercenaries', obsoleteByPolicy: 'forceModernization',
    desc: '-50% strategic resource cost for unit upgrades.', mods: { unitUpgradeResourceDiscount: 50 },
  },
  {
    id: 'rationalism', name: 'Rationalism', era: 'renaissance', slot: 'wildcard', civic: 'theEnlightenment',
    desc: '+50% Science from Campus buildings in cities with at least 15 Population; another +50% if the Campus adjacency bonus is at least +4.',
  },
  {
    id: 'publicWorks', name: 'Public Works', era: 'renaissance', slot: 'economic', civic: 'civilEngineering',
    desc: '+30% Production toward Builders. Newly trained Builders gain 2 extra build charges.',
    mods: { builderProductionPct: 30, builderCharges: 2 },
  },
  {
    id: 'meritocracy', name: 'Meritocracy', era: 'medieval', slot: 'economic', civic: 'civilService',
    desc: '+1 Culture in each city for each Specialty District it has built.',
  },
  {
    id: 'retainers', name: 'Retainers', era: 'medieval', slot: 'military', civic: 'civilService', obsoleteByPolicy: 'propaganda',
    desc: '+1 Amenity in each city with a garrisoned unit.',
  },
  {
    id: 'nationalIdentity', name: 'National Identity', era: 'industrial', slot: 'military', civic: 'nationalism',
    desc: 'Units have 50% less Combat Strength reduction from being injured.',
  },
  {
    id: 'militaryResearch', name: 'Military Research', era: 'modern', slot: 'military', civic: 'urbanization', obsoleteByPolicy: 'integratedSpaceCell',
    desc: 'Military Academies, Seaports, and Renaissance Walls generate +2 Science.',
  },
  {
    id: 'militaryOrganization', name: 'Military Organization', era: 'industrial', slot: 'wildcard', civic: 'scorchedEarth',
    desc: '+2 Great General points per Armory and +4 per Military Academy; Great Generals gain +2 Movement.',
  },
  {
    id: 'simultaneum', name: 'Simultaneum', era: 'medieval', slot: 'economic', civic: 'reformedChurch',
    desc: 'Doubles Faith yield from Holy Site district buildings.',
  },
  {
    id: 'medinaQuarter', name: 'Medina Quarter', era: 'medieval', slot: 'economic', civic: 'medievalFaires', obsoleteByPolicy: 'newDeal',
    desc: '+2 Housing in each city with at least 3 Specialty Districts.',
  },
  {
    id: 'insulae', name: 'Insulae', era: 'classical', slot: 'economic', civic: 'gamesRecreation', obsoleteByPolicy: 'medinaQuarter',
    desc: '+1 Housing in each city with at least 2 Specialty Districts.',
  },
  {
    id: 'leveeEnMasse', name: 'Levée en Masse', era: 'industrial', slot: 'military', civic: 'nationalism',
    desc: 'Reduces unit maintenance by 2 Gold per turn.', mods: { maintenance: -2 },
  },
  {
    id: 'forceModernization', name: 'Force Modernization', era: 'industrial', slot: 'military', civic: 'urbanization',
    desc: '-50% Gold and strategic resource cost for unit upgrades.',
    mods: { unitUpgradeDiscount: 50, unitUpgradeResourceDiscount: 50 },
  },
  {
    id: 'expropriation', name: 'Expropriation', era: 'industrial', slot: 'economic', civic: 'scorchedEarth',
    desc: '+50% Production toward Settlers. Plot purchase cost reduced by 20%.',
    mods: { settlerProductionPct: 50, tilePurchaseDiscount: 20 },
  },
  {
    id: 'publicTransport', name: 'Public Transport', era: 'industrial', slot: 'economic', civic: 'urbanization',
    desc: '+1 Gold from every Neighborhood. Charming Neighborhoods gain +3 Food and +1 Production; Breathtaking Neighborhoods gain +4 Food and +2 Production.',
  },
  {
    id: 'colonialOffices', name: 'Colonial Offices', era: 'renaissance', slot: 'economic', civic: 'exploration',
    desc: '+15% faster growth in cities not on your original Capital’s continent.',
  },
  {
    id: 'colonialTaxes', name: 'Colonial Taxes', era: 'industrial', slot: 'economic', civic: 'colonialism',
    desc: '+25% Gold and +10% Production in cities not on your original Capital’s continent.',
  },
  {
    id: 'freeMarket', name: 'Free Market', era: 'renaissance', slot: 'economic', civic: 'theEnlightenment',
    desc: '+100% Gold yield from Commercial Hub district buildings.',
  },
  {
    id: 'resourceManagement', name: 'Resource Management', era: 'modern', slot: 'economic', civic: 'conservation',
    desc: 'Improved Aluminum and Oil resources yield +1 additional resource per turn.',
  },
  {
    id: 'sportsMedia', name: 'Sports Media', era: 'modern', slot: 'wildcard', civic: 'professionalSports',
    desc: 'Doubles Theater Square adjacency bonuses; Stadiums provide +1 additional Amenity to cities within 6 tiles.',
  },
  {
    id: 'thirdAlternative', name: 'Third Alternative', era: 'modern', slot: 'economic', civic: 'totalitarianism',
    desc: '+2 Culture and +4 Gold from each Research Lab, Military Academy, and Power Plant. Requires Fascism.', requiresGovernment: 'fascism',
  },
  {
    id: 'martialLaw', name: 'Martial Law', era: 'modern', slot: 'wildcard', civic: 'totalitarianism',
    desc: 'Accumulate 25% less War Weariness. Cities with a garrisoned unit get +4 Loyalty per turn. Requires Fascism.',
    requiresGovernment: 'fascism', mods: { warWearinessReductionPct: 25, loyaltyIfGarrisoned: 4 },
  },
  {
    id: 'patrioticWar', name: 'Patriotic War', era: 'modern', slot: 'military', civic: 'classStruggle',
    desc: '+100% Production toward Modern, Atomic, and Information era Support units.',
    mods: { supportUnitProductionPct: 100 },
  },
  {
    id: 'defenseOfMotherland', name: 'Defense of the Motherland', era: 'modern', slot: 'wildcard', civic: 'classStruggle',
    desc: 'No War Weariness from combat in your territory. +100% Production toward Modern, Atomic, and Information Era Support units. Requires Communism.',
    requiresGovernment: 'communism', mods: { supportUnitProductionPct: 100 },
  },
  {
    id: 'theirFinestHour', name: 'Their Finest Hour', era: 'modern', slot: 'wildcard', civic: 'suffrage',
    desc: '+5 Combat Strength when fighting in or adjacent to your territory. Requires Democracy.', requiresGovernment: 'democracy',
  },
  {
    id: 'newDeal', name: 'New Deal', era: 'modern', slot: 'economic', civic: 'suffrage',
    desc: '+4 Housing and +2 Amenities in cities with at least 3 specialty districts. Requires Democracy.', requiresGovernment: 'democracy',
  },
  {
    id: 'totalWar', name: 'Total War', era: 'industrial', slot: 'military', civic: 'scorchedEarth',
    desc: '+50% yields from pillaging and Coastal Raids.', mods: { pillageYieldPct: 50 },
  },
  {
    id: 'lettersOfMarque', name: 'Letters of Marque', era: 'renaissance', slot: 'wildcard', civic: 'colonialism', darkAgeOnly: true,
    minWorldEra: 'renaissance', maxWorldEra: 'modern',
    desc: 'Naval Raiders gain +100% Production and +2 Movement. Plundered Trade Routes yield +100% Gold. BUT Trade Route yields are reduced by 50%.',
    mods: { tradeRoutePlunderPct: 100, tradeRouteYieldPct: -50 },
  },
  {
    id: 'grandOpera', name: 'Grand Opera', era: 'modern', slot: 'wildcard', civic: 'massMedia',
    desc: '+100% Culture yield from Theater Square district buildings.',
  },
  {
    id: 'heritageTourism', name: 'Heritage Tourism', era: 'atomic', slot: 'wildcard', civic: 'culturalHeritage',
    desc: '+100% Tourism from Great Works of Art and Artifacts.',
  },
  {
    id: 'satelliteBroadcasts', name: 'Satellite Broadcasts', era: 'atomic', slot: 'economic', civic: 'spaceRace',
    desc: 'Triples Tourism from Great Works of Music.',
  },
  {
    id: 'containment', name: 'Containment', era: 'atomic', slot: 'diplomatic', civic: 'coldWar',
    desc: 'Each Envoy sent counts as two if the City-State Suzerain has a different Government.',
  },
  {
    id: 'gunboatDiplomacy', name: 'Gunboat Diplomacy', era: 'modern', slot: 'diplomatic', civic: 'totalitarianism',
    desc: '+4 Influence Points per turn toward Envoys, and Open Borders with all City-States.',
    mods: { influencePoints: 4 },
  },
  {
    id: 'integratedSpaceCell', name: 'Integrated Space Cell', era: 'atomic', slot: 'military', civic: 'spaceRace',
    desc: '+15% Production toward Space Race projects in cities with a Military Academy or Seaport.',
  },
  {
    id: 'ecommerce', name: 'E-Commerce', era: 'information', slot: 'economic', civic: 'globalization',
    desc: '+2 Production and +5 Gold from all Trade Routes.',
  },
  {
    id: 'onlineCommunities', name: 'Online Communities', era: 'information', slot: 'wildcard', civic: 'socialMedia',
    desc: '+50% Tourism towards civilizations with which you have a Trade Route.',
  },
  {
    id: 'collectiveActivism', name: 'Collective Activism', era: 'information', slot: 'diplomatic', civic: 'socialMedia',
    desc: '+5% Culture per City-State you are Suzerain of. Requires Democracy.', requiresGovernment: 'democracy',
  },
  {
    id: 'internationalSpaceAgency', name: 'International Space Agency', era: 'information', slot: 'diplomatic', civic: 'socialMedia',
    desc: '+5% Science per City-State you are Suzerain of. Requires Democracy.', requiresGovernment: 'democracy',
  },
  {
    id: 'scienceFoundations', name: 'Science Foundations', era: 'modern', slot: 'wildcard', civic: 'nuclearProgram',
    desc: '+2 Great Scientist points per University and +4 per Research Lab; +2 Great Engineer points per Factory and +4 per Power Plant.',
    mods: { greatScientistPerUniversity: 2, greatScientistPerResearchLab: 4, greatEngineerPerFactory: 2, greatEngineerPerPowerPlant: 4 },
  },
];

export const POLICY_BY_ID: Record<string, PolicyDef> = Object.fromEntries(POLICIES.map((p) => [p.id, p]));
