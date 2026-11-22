import type { CivicDef } from '../types';

export const CIVICS: CivicDef[] = [
  // ---------------------------------------------------------------- Ancient
  {
    id: 'codeOfLaws', name: 'Code of Laws', era: 'ancient', cost: 20, prereqs: [],
    inspiration: { text: 'Meet another civilization', trigger: 'meetCiv' },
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
    inspiration: { text: 'Build any district', trigger: 'district:any' },
  },
  {
    id: 'earlyEmpire', name: 'Early Empire', era: 'ancient', cost: 70, prereqs: ['foreignTrade'],
    inspiration: { text: 'Found a second city', trigger: 'cities:2' },
  },
  {
    id: 'mysticism', name: 'Mysticism', era: 'ancient', cost: 50, prereqs: ['foreignTrade'],
    inspiration: { text: 'Build a Shrine', trigger: 'building:shrine' },
  },
  {
    id: 'militaryTradition', name: 'Military Tradition', era: 'ancient', cost: 50, prereqs: ['craftsmanship'],
    inspiration: { text: 'Clear a barbarian camp', trigger: 'barbCamp' },
  },
  {
    id: 'politicalPhilosophy', name: 'Political Philosophy', era: 'ancient', cost: 110, prereqs: ['stateWorkforce', 'earlyEmpire'],
    inspiration: { text: 'Meet 3 city-states', trigger: 'meetCityStates:3' },
  },

  // ---------------------------------------------------------------- Classical
  {
    id: 'gamesRecreation', name: 'Games and Recreation', era: 'classical', cost: 120, prereqs: ['stateWorkforce'],
    inspiration: { text: 'Build an Entertainment Complex', trigger: 'district:entertainmentComplex' },
  },
  {
    id: 'dramaPoetry', name: 'Drama and Poetry', era: 'classical', cost: 120, prereqs: ['earlyEmpire'],
    inspiration: { text: 'Build an Amphitheater', trigger: 'building:amphitheater' },
  },
  {
    id: 'recordedHistory', name: 'Recorded History', era: 'classical', cost: 150, prereqs: ['politicalPhilosophy', 'dramaPoetry'],
    inspiration: { text: 'Build 2 Campuses', trigger: 'district:campus:2' },
  },
  {
    id: 'defensiveTactics', name: 'Defensive Tactics', era: 'classical', cost: 150, prereqs: ['militaryTradition'],
    inspiration: { text: 'Declare war', trigger: 'declareWar' },
  },
  {
    id: 'militaryTrainingCivic', name: 'Military Training', era: 'classical', cost: 150, prereqs: ['militaryTradition', 'gamesRecreation'],
    inspiration: { text: 'Build a Barracks', trigger: 'building:barracks' },
  },
  {
    id: 'theologyCivic', name: 'Theology', era: 'classical', cost: 150, prereqs: ['mysticism', 'dramaPoetry'],
    inspiration: { text: 'Found a religion', trigger: 'religion' },
  },
  {
    id: 'humanism', name: 'Humanism', era: 'classical', cost: 200, prereqs: ['recordedHistory', 'dramaPoetry'],
    inspiration: { text: 'Build 2 Libraries', trigger: 'building:library:2' },
  },
  {
    id: 'feudalism', name: 'Feudalism', era: 'classical', cost: 220, prereqs: ['defensiveTactics'],
    inspiration: { text: 'Improve 6 tiles', trigger: 'improvements:any:6' },
  },

  // ---------------------------------------------------------------- Medieval
  {
    id: 'civilService', name: 'Civil Service', era: 'medieval', cost: 250, prereqs: ['feudalism', 'humanism'],
    inspiration: { text: 'Build 2 Aqueducts', trigger: 'district:aqueduct:2' },
  },
  {
    id: 'guilds', name: 'Guilds', era: 'medieval', cost: 250, prereqs: ['civilService'],
    inspiration: { text: 'Build 2 Markets', trigger: 'building:market:2' },
  },
  {
    id: 'divineRight', name: 'Divine Right', era: 'medieval', cost: 250, prereqs: ['theologyCivic'],
    inspiration: { text: 'Build 2 Temples', trigger: 'building:temple:2' },
  },
  {
    id: 'mercenaries', name: 'Mercenaries', era: 'medieval', cost: 300, prereqs: ['feudalism', 'militaryTrainingCivic'],
    inspiration: { text: 'Own 8 military units', trigger: 'militaryUnits:8' },
  },
  {
    id: 'medievalFaires', name: 'Medieval Faires', era: 'medieval', cost: 300, prereqs: ['guilds'],
    inspiration: { text: 'Build 2 Theater Squares', trigger: 'district:theaterSquare:2' },
  },
  {
    id: 'educationCivic', name: 'Education', era: 'medieval', cost: 300, prereqs: ['humanism', 'civilService'],
    inspiration: { text: 'Build 2 Universities', trigger: 'building:university:2' },
  },
  {
    id: 'exploration', name: 'Exploration', era: 'medieval', cost: 350, prereqs: ['mercenaries', 'medievalFaires'],
    inspiration: { text: 'Build 2 Harbors', trigger: 'district:harbor:2' },
  },
  {
    id: 'reformedChurch', name: 'Reformed Church', era: 'medieval', cost: 350, prereqs: ['divineRight'],
    inspiration: { text: 'Build 2 Temples', trigger: 'building:temple:2' },
  },

  // ---------------------------------------------------------------- Renaissance
  {
    id: 'diplomaticService', name: 'Diplomatic Service', era: 'renaissance', cost: 400, prereqs: ['exploration'],
    inspiration: { text: 'Meet 5 city-states', trigger: 'meetCityStates:5' },
  },
  {
    id: 'theEnlightenment', name: 'The Enlightenment', era: 'renaissance', cost: 450, prereqs: ['educationCivic', 'diplomaticService'],
    inspiration: { text: 'Recruit a Great Scientist', trigger: 'greatPerson:scientist' },
  },
  {
    id: 'civilEngineering', name: 'Civil Engineering', era: 'renaissance', cost: 450, prereqs: ['educationCivic'],
    inspiration: { text: 'Build 2 Aqueducts', trigger: 'district:aqueduct:2' },
  },
  {
    id: 'nationalism', name: 'Nationalism', era: 'renaissance', cost: 500, prereqs: ['theEnlightenment'],
    inspiration: { text: 'Declare war', trigger: 'declareWar' },
  },
  {
    id: 'colonialism', name: 'Colonialism', era: 'renaissance', cost: 500, prereqs: ['exploration'],
    inspiration: { text: 'Found 4 cities', trigger: 'cities:4' },
  },
  {
    id: 'civilDisobedience', name: 'Civil Disobedience', era: 'renaissance', cost: 550, prereqs: ['theEnlightenment'],
    inspiration: { text: 'Build 2 Banks', trigger: 'building:bank:2' },
  },
  {
    id: 'urbanization', name: 'Urbanization', era: 'renaissance', cost: 600, prereqs: ['civilEngineering'],
    inspiration: { text: 'Build 2 Neighborhoods', trigger: 'district:neighborhood:2' },
  },

  // ---------------------------------------------------------------- Industrial
  {
    id: 'capitalism', name: 'Capitalism', era: 'industrial', cost: 650, prereqs: ['civilDisobedience'],
    inspiration: { text: 'Build 2 Stock Exchanges', trigger: 'building:stockExchange:2' },
  },
  {
    id: 'ideology', name: 'Ideology', era: 'industrial', cost: 700, prereqs: ['nationalism', 'capitalism'],
    inspiration: { text: 'Build 3 districts', trigger: 'districts:any:3' },
  },
  {
    id: 'suffrage', name: 'Suffrage', era: 'industrial', cost: 750, prereqs: ['ideology'],
    inspiration: { text: 'Build 2 Sewers', trigger: 'building:sewer:2' },
  },
  {
    id: 'totalitarianism', name: 'Totalitarianism', era: 'industrial', cost: 750, prereqs: ['ideology'],
    inspiration: { text: 'Build 2 Encampments', trigger: 'district:encampment:2' },
  },
  {
    id: 'mobilization', name: 'Mobilization', era: 'industrial', cost: 800, prereqs: ['totalitarianism'],
    inspiration: { text: 'Build 2 Military Academies', trigger: 'building:militaryAcademy:2' },
  },
  {
    id: 'propaganda', name: 'Propaganda', era: 'industrial', cost: 800, prereqs: ['totalitarianism'],
    inspiration: { text: 'Build 2 Broadcast Centers', trigger: 'building:broadcastCenter:2' },
  },

  // ---------------------------------------------------------------- Modern
  {
    id: 'conservation', name: 'Conservation', era: 'modern', cost: 850, prereqs: ['urbanization'],
    inspiration: { text: 'Discover a Natural Wonder', trigger: 'naturalWonder' },
  },
  {
    id: 'massMedia', name: 'Mass Media', era: 'modern', cost: 900, prereqs: ['propaganda'],
    inspiration: { text: 'Build 2 Broadcast Centers', trigger: 'building:broadcastCenter:2' },
  },
  {
    id: 'rapidDeployment', name: 'Rapid Deployment', era: 'modern', cost: 900, prereqs: ['mobilization'],
    inspiration: { text: 'Build 2 Airports', trigger: 'building:airport:2' },
  },
  {
    id: 'nuclearProgram', name: 'Nuclear Program', era: 'modern', cost: 950, prereqs: ['massMedia'],
    inspiration: { text: 'Build 2 Research Labs', trigger: 'building:researchLab:2' },
  },

  // ---------------------------------------------------------------- Atomic
  {
    id: 'culturalHeritage', name: 'Cultural Heritage', era: 'atomic', cost: 1000, prereqs: ['conservation'],
    inspiration: { text: 'Build 3 Museums', trigger: 'building:artMuseum:3' },
  },
  {
    id: 'coldWar', name: 'Cold War', era: 'atomic', cost: 1050, prereqs: ['nuclearProgram'],
    inspiration: { text: 'Build 2 Airports', trigger: 'building:airport:2' },
  },
  {
    id: 'professionalSports', name: 'Professional Sports', era: 'atomic', cost: 1050, prereqs: ['massMedia'],
    inspiration: { text: 'Build 2 Stadiums', trigger: 'building:stadium:2' },
  },
  {
    id: 'spaceRace', name: 'Space Race', era: 'atomic', cost: 1100, prereqs: ['coldWar'],
    inspiration: { text: 'Build a Spaceport', trigger: 'district:spaceport' },
  },
  {
    id: 'globalization', name: 'Globalization', era: 'atomic', cost: 1200, prereqs: ['coldWar'],
    inspiration: { text: 'Have 3 trade routes', trigger: 'tradeRoutes:3' },
  },

  // ---------------------------------------------------------------- Information
  {
    id: 'socialMedia', name: 'Social Media', era: 'information', cost: 1300, prereqs: ['globalization'],
    inspiration: { text: 'Build 3 Broadcast Centers', trigger: 'building:broadcastCenter:3' },
  },
  {
    id: 'futureCivic', name: 'Future Civic', era: 'information', cost: 1400, prereqs: ['socialMedia'],
    inspiration: { text: 'Build a Spaceport', trigger: 'district:spaceport' },
    quote: 'We do not inherit the earth from our ancestors; we borrow it from our children.',
  },
];

export const CIVIC_BY_ID: Record<string, CivicDef> = Object.fromEntries(CIVICS.map((c) => [c.id, c]));
