import type { CivicDef } from '../types';

export const CIVICS: CivicDef[] = [
  // ---------------------------------------------------------------- Ancient
  {
    id: 'codeOfLaws', name: 'Code of Laws', era: 'ancient', cost: 20, prereqs: [],
  },
  {
    id: 'craftsmanship', name: 'Craftsmanship', era: 'ancient', cost: 40, prereqs: ['codeOfLaws'],
    inspiration: { text: 'Improve 3 tiles', trigger: 'improvements:any:3' },
  },
  {
    id: 'foreignTrade', name: 'Foreign Trade', era: 'ancient', cost: 40, prereqs: ['codeOfLaws'],
    inspiration: { text: 'Discover a second continent', trigger: 'continents:2' },
  },
  {
    id: 'stateWorkforce', name: 'State Workforce', era: 'ancient', cost: 70, prereqs: ['craftsmanship'],
    inspiration: { text: 'Own a specialty District', trigger: 'district:specialty' },
  },
  {
    id: 'earlyEmpire', name: 'Early Empire', era: 'ancient', cost: 70, prereqs: ['foreignTrade'],
    inspiration: { text: 'Reach a total population of 6', trigger: 'empirePopulation:6' },
  },
  {
    id: 'mysticism', name: 'Mysticism', era: 'ancient', cost: 50, prereqs: ['foreignTrade'],
    inspiration: { text: 'Found a Pantheon', trigger: 'pantheon' },
  },
  {
    id: 'militaryTradition', name: 'Military Tradition', era: 'ancient', cost: 50, prereqs: ['craftsmanship'],
    inspiration: { text: 'Clear a barbarian camp', trigger: 'barbCamp' },
  },
  {
    id: 'politicalPhilosophy', name: 'Political Philosophy', era: 'classical', cost: 110, prereqs: ['stateWorkforce', 'earlyEmpire'],
    inspiration: { text: 'Meet 3 city-states', trigger: 'meetCityStates:3' },
  },

  // ---------------------------------------------------------------- Classical
  {
    id: 'gamesRecreation', name: 'Games and Recreation', era: 'classical', cost: 110, prereqs: ['stateWorkforce'],
    inspiration: { text: 'Research Construction', trigger: 'tech:construction' },
  },
  {
    id: 'dramaPoetry', name: 'Drama and Poetry', era: 'classical', cost: 110, prereqs: ['earlyEmpire'],
    inspiration: { text: 'Complete a Wonder', trigger: 'wonderCompleted' },
  },
  {
    id: 'recordedHistory', name: 'Recorded History', era: 'classical', cost: 175, prereqs: ['politicalPhilosophy', 'dramaPoetry'],
    inspiration: { text: 'Build 2 Campuses', trigger: 'district:campus:2' },
  },
  {
    id: 'defensiveTactics', name: 'Defensive Tactics', era: 'classical', cost: 175, prereqs: ['gamesRecreation', 'politicalPhilosophy'],
    inspiration: { text: 'Have another civilization declare war on you', trigger: 'warDeclaredOnYou' },
  },
  { id: 'navalTradition', name: 'Naval Tradition', era: 'medieval', cost: 220, prereqs: ['defensiveTactics'], inspiration: { text: 'Destroy an enemy unit with a Quadrireme', trigger: 'killWith:quadrireme' } },
  {
    id: 'militaryTrainingCivic', name: 'Military Training', era: 'classical', cost: 120, prereqs: ['militaryTradition', 'gamesRecreation'],
    inspiration: { text: 'Own an Encampment', trigger: 'district:encampment' },
  },
  {
    id: 'theologyCivic', name: 'Theology', era: 'classical', cost: 120, prereqs: ['mysticism', 'dramaPoetry'],
    inspiration: { text: 'Found a religion', trigger: 'religion' },
  },
  {
    id: 'humanism', name: 'Humanism', era: 'renaissance', cost: 600, prereqs: ['guilds', 'medievalFaires'],
    inspiration: { text: 'Recruit a Great Artist', trigger: 'greatPerson:artist' },
  },
  { id: 'mercantilism', name: 'Mercantilism', era: 'renaissance', cost: 720, prereqs: ['humanism'], inspiration: { text: 'Recruit a Great Merchant', trigger: 'greatPerson:merchant' } },
  { id: 'operaAndBallet', name: 'Opera and Ballet', era: 'industrial', cost: 800, prereqs: ['theEnlightenment'], inspiration: { text: 'Own an Art Museum', trigger: 'building:artMuseum' } },
  { id: 'naturalHistory', name: 'Natural History', era: 'industrial', cost: 1050, costByRuleset: { base: 870, riseAndFall: 870 }, prereqs: ['colonialism'], inspiration: { text: 'Own an Archaeological Museum', trigger: 'building:archaeologicalMuseum' } },
  {
    id: 'feudalism', name: 'Feudalism', era: 'medieval', cost: 300, prereqs: ['defensiveTactics'],
    inspiration: { text: 'Build 6 Farms', trigger: 'improvement:farm:6' },
  },

  // ---------------------------------------------------------------- Medieval
  {
    id: 'civilService', name: 'Civil Service', era: 'medieval', cost: 300, prereqs: ['defensiveTactics', 'recordedHistory'],
    inspiration: { text: 'Have a city with population 10', trigger: 'cityPopulation:10' },
  },
  {
    id: 'guilds', name: 'Guilds', era: 'medieval', cost: 420, prereqs: ['civilService', 'feudalism'],
    inspiration: { text: 'Build 2 Markets', trigger: 'building:market:2' },
  },
  {
    id: 'divineRight', name: 'Divine Right', era: 'medieval', cost: 340, prereqs: ['civilService', 'theologyCivic'],
    inspiration: { text: 'Build 2 Temples', trigger: 'building:temple:2' },
  },
  {
    id: 'mercenaries', name: 'Mercenaries', era: 'medieval', cost: 340, prereqs: ['feudalism', 'militaryTrainingCivic'],
    inspiration: { text: 'Own 8 land combat units', trigger: 'landCombatUnits:8' },
  },
  {
    id: 'medievalFaires', name: 'Medieval Faires', era: 'medieval', cost: 420, prereqs: ['feudalism'],
    inspiration: { text: 'Have 4 active Trade Routes', trigger: 'tradeRoutes:4' },
  },
  {
    id: 'exploration', name: 'Exploration', era: 'renaissance', cost: 440, prereqs: ['mercenaries', 'medievalFaires'],
    inspiration: { text: 'Own 2 Caravels', trigger: 'units:caravel:2' },
  },
  {
    id: 'reformedChurch', name: 'Reformed Church', era: 'renaissance', cost: 440, prereqs: ['divineRight', 'guilds'],
    inspiration: { text: 'Have 6 cities following your Religion', trigger: 'religionCities:6' },
  },

  // ---------------------------------------------------------------- Renaissance
  {
    id: 'diplomaticService', name: 'Diplomatic Service', era: 'renaissance', cost: 600, prereqs: ['guilds'],
    inspiration: { text: 'Form an alliance', trigger: 'alliance' },
  },
  {
    id: 'theEnlightenment', name: 'The Enlightenment', era: 'renaissance', cost: 720, prereqs: ['diplomaticService', 'humanism'],
    inspiration: { text: 'Earn 3 Great People', trigger: 'greatPeople:3' },
  },
  {
    id: 'civilEngineering', name: 'Civil Engineering', era: 'industrial', cost: 1010, costByRuleset: { base: 920, riseAndFall: 920 }, prereqs: ['mercantilism'],
    inspiration: { text: 'Own 7 different specialty Districts', trigger: 'specialtyDistrictTypes:7' },
  },
  {
    id: 'nationalism', name: 'Nationalism', era: 'industrial', cost: 1010, prereqs: ['theEnlightenment'],
    inspiration: { text: 'Declare war using a Casus Belli', trigger: 'declareWar:casusBelli' },
  },
  {
    id: 'colonialism', name: 'Colonialism', era: 'industrial', cost: 800, prereqs: ['mercantilism'],
    inspiration: { text: 'Research Astronomy', trigger: 'tech:astronomy' },
  },
  {
    id: 'urbanization', name: 'Urbanization', era: 'industrial', cost: 1210, costByRuleset: { base: 1060, riseAndFall: 1060 }, prereqs: ['civilEngineering', 'nationalism'],
    inspiration: { text: 'Have a city with population 15', trigger: 'cityPopulation:15' },
  },

  // ---------------------------------------------------------------- Industrial
  {
    id: 'capitalism', name: 'Capitalism', era: 'modern', cost: 1580, prereqs: ['massMedia'],
    inspiration: { text: 'Build 2 Stock Exchanges', trigger: 'building:stockExchange:2' },
  },
  {
    id: 'ideology', name: 'Ideology', era: 'modern', cost: 1640, prereqs: ['massMedia', 'mobilization'],
  },
  {
    id: 'suffrage', name: 'Suffrage', era: 'modern', cost: 1640, prereqs: ['ideology'],
    inspiration: { text: 'Build 4 Sewers', trigger: 'building:sewer:4' },
  },
  {
    id: 'totalitarianism', name: 'Totalitarianism', era: 'modern', cost: 1640, prereqs: ['ideology'],
    inspiration: { text: 'Build 3 Military Academies', trigger: 'building:militaryAcademy:3' },
  },
  {
    id: 'mobilization', name: 'Mobilization', era: 'modern', cost: 1540, prereqs: ['scorchedEarth', 'urbanization'],
    inspiration: { text: 'Own 3 Corps', trigger: 'corps:3' },
  },

  // ---------------------------------------------------------------- Modern
  {
    id: 'conservation', name: 'Conservation', era: 'modern', cost: 1540, costByRuleset: { base: 1255, riseAndFall: 1255 }, prereqs: ['naturalHistory'],
    inspiration: { text: 'Have a Neighborhood with Appeal 4 or higher', trigger: 'neighborhoodAppeal:4' },
  },
  {
    id: 'massMedia', name: 'Mass Media', era: 'modern', cost: 1540, prereqs: ['naturalHistory', 'urbanization'],
    inspiration: { text: 'Research Radio', trigger: 'tech:radio' },
  },
  {
    id: 'rapidDeployment', name: 'Rapid Deployment', era: 'atomic', cost: 2415, prereqs: ['coldWar'],
    inspiration: { text: 'Have an Aerodrome or Airstrip on a foreign continent', trigger: 'aerodromeForeignContinent' },
  },
  {
    id: 'nuclearProgram', name: 'Nuclear Program', era: 'modern', cost: 1715, prereqs: ['ideology'],
    inspiration: { text: 'Build a Research Lab', trigger: 'building:researchLab' },
  },

  // ---------------------------------------------------------------- Atomic
  {
    id: 'culturalHeritage', name: 'Cultural Heritage', era: 'atomic', cost: 1955, prereqs: ['conservation'],
    inspiration: { text: 'Own a themed building', trigger: 'themedBuilding' },
  },
  {
    id: 'coldWar', name: 'Cold War', era: 'atomic', cost: 2185, prereqs: ['ideology'],
    inspiration: { text: 'Research Nuclear Fission', trigger: 'tech:nuclearFission' },
  },
  {
    id: 'professionalSports', name: 'Professional Sports', era: 'atomic', cost: 2185, prereqs: ['ideology'],
    inspiration: { text: 'Own 2 Entertainment Complexes', trigger: 'district:entertainmentComplex:2' },
  },
  {
    id: 'spaceRace', name: 'Space Race', era: 'atomic', cost: 2415, prereqs: ['coldWar'],
    inspiration: { text: 'Build a Spaceport', trigger: 'district:spaceport' },
  },
  {
    id: 'globalization', name: 'Globalization', era: 'information', cost: 2880, prereqs: ['rapidDeployment', 'spaceRace'],
    inspiration: { text: 'Build 2 Airports', trigger: 'building:airport:2' },
  },

  // ---------------------------------------------------------------- Information
  {
    id: 'socialMedia', name: 'Social Media', era: 'information', cost: 2880, prereqs: ['professionalSports', 'spaceRace'],
    inspiration: { text: 'Research Telecommunications', trigger: 'tech:telecommunications' },
  },
  {
    id: 'futureCivic', name: 'Future Civic', era: 'future', cost: 3500, prereqs: ['globalization', 'socialMedia'], repeatable: true,
    quote: 'We do not inherit the earth from our ancestors; we borrow it from our children.',
  },
  { id: 'scorchedEarth', name: 'Scorched Earth', era: 'industrial', cost: 1210, prereqs: ['nationalism'], inspiration: { text: 'Own 2 Field Cannons', trigger: 'units:fieldCannon:2' } },
  { id: 'classStruggle', name: 'Class Struggle', era: 'modern', cost: 1640, prereqs: ['ideology'], inspiration: { text: 'Own 3 Factories', trigger: 'building:factory:3' } },
  { id: 'environmentalism', requiresRuleset: 'gatheringStorm', name: 'Environmentalism', era: 'information', cost: 2880, prereqs: ['culturalHeritage', 'rapidDeployment'], inspiration: { text: 'Own 2 Solar Farms', trigger: 'improvement:solarFarm:2' } },
  { id: 'venturePolitics', requiresRuleset: 'gatheringStorm', name: 'Venture Politics', era: 'information', cost: 3000, prereqs: ['globalization', 'socialMedia'], inspiration: { text: 'Build a Mine on Uranium', trigger: 'mineUranium' } },
  { id: 'distributedSovereignty', requiresRuleset: 'gatheringStorm', name: 'Distributed Sovereignty', era: 'information', cost: 3000, prereqs: ['globalization', 'socialMedia'], inspiration: { text: 'Obtain a Rock Band', trigger: 'unit:rockBand' } },
  { id: 'optimizationImperative', requiresRuleset: 'gatheringStorm', name: 'Optimization Imperative', era: 'information', cost: 3000, prereqs: ['globalization', 'socialMedia'], inspiration: { text: 'Research Robotics', trigger: 'tech:robotics' } },
  { id: 'nearFutureGovernance', requiresRuleset: 'gatheringStorm', name: 'Near Future Governance', era: 'information', cost: 3100, prereqs: ['environmentalism', 'globalization'], inspirationProgressPct: 90, inspiration: { text: 'Adopt a Tier 4 government', trigger: 'governmentTier:4' } },
  { id: 'culturalHegemony', requiresRuleset: 'gatheringStorm', name: 'Cultural Hegemony', era: 'future', cost: 3200, prereqs: [] },
  { id: 'exodusImperative', requiresRuleset: 'gatheringStorm', name: 'Exodus Imperative', era: 'future', cost: 3200, prereqs: [] },
  { id: 'globalWarmingMitigation', requiresRuleset: 'gatheringStorm', name: 'Global Warming Mitigation', era: 'future', cost: 3200, prereqs: [] },
  { id: 'informationWarfare', requiresRuleset: 'gatheringStorm', name: 'Information Warfare', era: 'future', cost: 3200, prereqs: [] },
  { id: 'smartPowerDoctrine', requiresRuleset: 'gatheringStorm', name: 'Smart Power Doctrine', era: 'future', cost: 3200, prereqs: [] },
];

export const CIVIC_BY_ID: Record<string, CivicDef> = Object.fromEntries(CIVICS.map((c) => [c.id, c]));
