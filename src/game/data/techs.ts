import type { TechDef } from '../types';

// The technology tree. Costs are tuned for the standard game speed; the engine
// multiplies them by GameState.gameSpeed.
export const TECHS: TechDef[] = [
  // ---------------------------------------------------------------- Ancient
  {
    id: 'pottery', name: 'Pottery', era: 'ancient', cost: 25, prereqs: [],
    boost: { text: 'Build a Farm', trigger: 'improvement:farm' },
  },
  {
    id: 'animalHusbandry', name: 'Animal Husbandry', era: 'ancient', cost: 25, prereqs: [],
    boost: { text: 'Build a Pasture', trigger: 'improvement:pasture' },
  },
  {
    id: 'mining', name: 'Mining', era: 'ancient', cost: 25, prereqs: [],
    boost: { text: 'Build a Mine', trigger: 'improvement:mine' },
  },
  {
    id: 'sailing', name: 'Sailing', era: 'ancient', cost: 50, prereqs: ['pottery'],
    boost: { text: 'Found a coastal city', trigger: 'coastalCity' },
  },
  {
    id: 'astrology', name: 'Astrology', era: 'ancient', cost: 50, prereqs: ['pottery'],
    boost: { text: 'Discover a Natural Wonder', trigger: 'naturalWonder' },
  },
  {
    id: 'irrigation', name: 'Irrigation', era: 'ancient', cost: 50, prereqs: ['pottery'],
    boost: { text: 'Improve a Wheat, Rice or Maize resource', trigger: 'improve:wheat' },
  },
  {
    id: 'writing', name: 'Writing', era: 'ancient', cost: 50, prereqs: ['pottery'],
    boost: { text: 'Meet another civilization', trigger: 'meetCiv' },
  },
  {
    id: 'archery', name: 'Archery', era: 'ancient', cost: 50, prereqs: ['animalHusbandry'],
    boost: { text: 'Train an Archer', trigger: 'units:archer' },
  },
  {
    id: 'masonry', name: 'Masonry', era: 'ancient', cost: 80, prereqs: ['mining'],
    boost: { text: 'Build a Quarry', trigger: 'improvement:quarry' },
  },
  {
    id: 'bronzeWorking', name: 'Bronze Working', era: 'ancient', cost: 80, prereqs: ['mining'],
    boost: { text: 'Clear a barbarian camp', trigger: 'barbCamp' },
  },
  {
    id: 'wheel', name: 'The Wheel', era: 'ancient', cost: 80, prereqs: ['mining'],
    boost: { text: 'Found a second city', trigger: 'cities:2' },
  },

  // ---------------------------------------------------------------- Classical
  {
    id: 'horsebackRiding', name: 'Horseback Riding', era: 'classical', cost: 120, prereqs: ['animalHusbandry'],
    boost: { text: 'Build a Pasture', trigger: 'improvement:pasture' },
  },
  {
    id: 'ironWorking', name: 'Iron Working', era: 'classical', cost: 120, prereqs: ['bronzeWorking'],
    boost: { text: 'Build a Mine', trigger: 'improvement:mine' },
  },
  {
    id: 'currency', name: 'Currency', era: 'classical', cost: 120, prereqs: ['writing'],
    boost: { text: 'Build a Market', trigger: 'building:market' },
  },
  {
    id: 'construction', name: 'Construction', era: 'classical', cost: 150, prereqs: ['masonry', 'wheel'],
    boost: { text: 'Build a Water Mill', trigger: 'building:waterMill' },
  },
  {
    id: 'engineering', name: 'Engineering', era: 'classical', cost: 150, prereqs: ['wheel', 'masonry'],
    boost: { text: 'Build an Aqueduct', trigger: 'district:aqueduct' },
  },
  {
    id: 'mathematics', name: 'Mathematics', era: 'classical', cost: 180, prereqs: ['writing', 'currency'],
    boost: { text: 'Build 2 Campuses', trigger: 'district:campus:2' },
  },
  {
    id: 'shipbuilding', name: 'Shipbuilding', era: 'classical', cost: 150, prereqs: ['sailing'],
    boost: { text: 'Own 2 Galleys', trigger: 'units:galley:2' },
  },
  {
    id: 'celestialNavigation', name: 'Celestial Navigation', era: 'classical', cost: 180, prereqs: ['sailing', 'astrology'],
    boost: { text: 'Build Fishing Boats', trigger: 'improvement:fishingBoats' },
  },
  {
    id: 'metalCasting', name: 'Metal Casting', era: 'classical', cost: 180, prereqs: ['ironWorking'],
    boost: { text: 'Build 2 Mines', trigger: 'improvement:mine:2' },
  },

  // ---------------------------------------------------------------- Medieval
  {
    id: 'apprenticeship', name: 'Apprenticeship', era: 'medieval', cost: 250, prereqs: ['currency', 'ironWorking'],
    boost: { text: 'Build a Workshop', trigger: 'building:workshop' },
  },
  {
    id: 'machinery', name: 'Machinery', era: 'medieval', cost: 250, prereqs: ['engineering'],
    boost: { text: 'Build a Lumber Mill', trigger: 'improvement:lumberMill' },
  },
  {
    id: 'castles', name: 'Castles', era: 'medieval', cost: 250, prereqs: ['construction'],
    boost: { text: 'Build Ancient Walls', trigger: 'building:walls' },
  },
  {
    id: 'education', name: 'Education', era: 'medieval', cost: 250, prereqs: ['apprenticeship', 'mathematics'],
    boost: { text: 'Build a University', trigger: 'building:university' },
  },
  {
    id: 'militaryTactics', name: 'Military Tactics', era: 'medieval', cost: 275, prereqs: ['mathematics'],
    boost: { text: 'Recruit a Great General', trigger: 'greatPerson:general' },
  },
  {
    id: 'stirrups', name: 'Stirrups', era: 'medieval', cost: 275, prereqs: ['horsebackRiding'],
    boost: { text: 'Build a Knight', trigger: 'units:knight' },
  },
  {
    id: 'siegeTactics', name: 'Siege Tactics', era: 'medieval', cost: 275, prereqs: ['engineering'],
    boost: { text: 'Train a Catapult', trigger: 'units:catapult' },
  },
  {
    id: 'militaryEngineering', name: 'Military Engineering', era: 'medieval', cost: 300, prereqs: ['construction', 'engineering'],
    boost: { text: 'Build an Aqueduct', trigger: 'district:aqueduct' },
  },
  {
    id: 'printing', name: 'Printing', era: 'medieval', cost: 300, prereqs: ['education'],
    boost: { text: 'Build 2 Universities', trigger: 'building:university:2' },
  },

  // ---------------------------------------------------------------- Renaissance
  {
    id: 'banking', name: 'Banking', era: 'renaissance', cost: 400, prereqs: ['currency', 'education'],
    boost: { text: 'Build 2 Markets', trigger: 'building:market:2' },
  },
  {
    id: 'gunpowder', name: 'Gunpowder', era: 'renaissance', cost: 400, prereqs: ['militaryEngineering', 'stirrups'],
    boost: { text: 'Recruit a Great General', trigger: 'greatPerson:general' },
  },
  {
    id: 'economics', name: 'Economics', era: 'renaissance', cost: 450, prereqs: ['banking'],
    boost: { text: 'Build a Bank', trigger: 'building:bank' },
  },
  {
    id: 'cartography', name: 'Cartography', era: 'renaissance', cost: 400, prereqs: ['shipbuilding', 'printing'],
    boost: { text: 'Found 2 coastal cities', trigger: 'coastalCities:2' },
  },
  {
    id: 'massProduction', name: 'Mass Production', era: 'renaissance', cost: 450, prereqs: ['education', 'machinery'],
    boost: { text: 'Build 2 Workshops', trigger: 'building:workshop:2' },
  },
  {
    id: 'scientificTheory', name: 'Scientific Theory', era: 'renaissance', cost: 500, prereqs: ['printing', 'education'],
    boost: { text: 'Build 3 Campuses', trigger: 'district:campus:3' },
  },
  {
    id: 'sanitation', name: 'Sanitation', era: 'renaissance', cost: 500, prereqs: ['massProduction'],
    boost: { text: 'Build 2 Aqueducts', trigger: 'district:aqueduct:2' },
  },
  {
    id: 'astronomy', name: 'Astronomy', era: 'renaissance', cost: 450, prereqs: ['celestialNavigation', 'printing'],
    boost: { text: 'Build a Campus next to a Mountain', trigger: 'district:campus:2' },
  },
  {
    id: 'squareRigging', name: 'Square Rigging', era: 'renaissance', cost: 500, prereqs: ['cartography', 'gunpowder'],
    boost: { text: 'Build a Harbor', trigger: 'district:harbor' },
  },

  // ---------------------------------------------------------------- Industrial
  {
    id: 'industrialization', name: 'Industrialization', era: 'industrial', cost: 600, prereqs: ['massProduction', 'economics'],
    boost: { text: 'Build 3 Mines', trigger: 'improvement:mine:3' },
  },
  {
    id: 'steamPower', name: 'Steam Power', era: 'industrial', cost: 600, prereqs: ['industrialization', 'sanitation'],
    boost: { text: 'Build an Industrial Zone', trigger: 'district:industrialZone' },
  },
  {
    id: 'rifling', name: 'Rifling', era: 'industrial', cost: 650, prereqs: ['gunpowder', 'massProduction'],
    boost: { text: 'Own 4 Musketmen', trigger: 'units:musketman:4' },
  },
  {
    id: 'ballistics', name: 'Ballistics', era: 'industrial', cost: 650, prereqs: ['rifling', 'militaryTactics'],
    boost: { text: 'Build a Field Cannon', trigger: 'units:fieldCannon' },
  },
  {
    id: 'militaryScience', name: 'Military Science', era: 'industrial', cost: 650, prereqs: ['militaryEngineering', 'gunpowder'],
    boost: { text: 'Recruit a Great General', trigger: 'greatPerson:general' },
  },
  {
    id: 'electricity', name: 'Electricity', era: 'industrial', cost: 700, prereqs: ['steamPower'],
    boost: { text: 'Build 2 Industrial Zones', trigger: 'district:industrialZone:2' },
  },
  {
    id: 'replaceableParts', name: 'Replaceable Parts', era: 'industrial', cost: 700, prereqs: ['rifling', 'economics'],
    boost: { text: 'Improve 6 tiles', trigger: 'improvements:any:6' },
  },
  {
    id: 'steel', name: 'Steel', era: 'industrial', cost: 750, prereqs: ['steamPower', 'rifling'],
    boost: { text: 'Build a Factory', trigger: 'building:factory' },
  },
  {
    id: 'refrigeration', name: 'Refrigeration', era: 'industrial', cost: 750, prereqs: ['electricity'],
    boost: { text: 'Build a Sewer', trigger: 'building:sewer' },
  },

  // ---------------------------------------------------------------- Modern
  {
    id: 'combustion', name: 'Combustion', era: 'modern', cost: 800, prereqs: ['steel', 'electricity'],
    boost: { text: 'Improve an Oil resource', trigger: 'improve:oil' },
  },
  {
    id: 'radio', name: 'Radio', era: 'modern', cost: 800, prereqs: ['electricity'],
    boost: { text: 'Build 2 Theater Squares', trigger: 'district:theaterSquare:2' },
  },
  {
    id: 'chemistry', name: 'Chemistry', era: 'modern', cost: 850, prereqs: ['scientificTheory', 'sanitation'],
    boost: { text: 'Build 3 Campuses', trigger: 'district:campus:3' },
  },
  {
    id: 'flight', name: 'Flight', era: 'modern', cost: 850, prereqs: ['combustion', 'ballistics'],
    boost: { text: 'Build an Aerodrome', trigger: 'district:encampment:2' },
  },
  {
    id: 'advancedFlight', name: 'Advanced Flight', era: 'modern', cost: 900, prereqs: ['flight', 'radio'],
    boost: { text: 'Build an Airport', trigger: 'building:airport' },
  },
  {
    id: 'combinedArms', name: 'Combined Arms', era: 'modern', cost: 950, prereqs: ['militaryScience', 'combustion'],
    boost: { text: 'Own 8 military units', trigger: 'militaryUnits:8' },
  },
  {
    id: 'rocketry', name: 'Rocketry', era: 'modern', cost: 950, prereqs: ['chemistry', 'advancedFlight'],
    boost: { text: 'Recruit a Great Scientist', trigger: 'greatPerson:scientist' },
  },
  {
    id: 'computers', name: 'Computers', era: 'modern', cost: 950, prereqs: ['radio', 'chemistry'],
    boost: { text: 'Build a Research Lab', trigger: 'building:researchLab' },
  },

  // ---------------------------------------------------------------- Atomic
  {
    id: 'nuclearFission', name: 'Nuclear Fission', era: 'atomic', cost: 1000, prereqs: ['chemistry', 'combinedArms'],
    boost: { text: 'Improve a Uranium resource', trigger: 'improve:uranium' },
  },
  {
    id: 'satellites', name: 'Satellites', era: 'atomic', cost: 1100, prereqs: ['rocketry', 'computers'],
    boost: { text: 'Launch an Earth Satellite', trigger: 'spaceship:satellite' },
  },
  {
    id: 'guidanceSystems', name: 'Guidance Systems', era: 'atomic', cost: 1100, prereqs: ['rocketry', 'computers'],
    boost: { text: 'Launch a Moon Landing', trigger: 'spaceship:moon' },
  },
  {
    id: 'nuclearFusion', name: 'Nuclear Fusion', era: 'atomic', cost: 1200, prereqs: ['nuclearFission', 'guidanceSystems'],
    boost: { text: 'Launch a Mars Colony', trigger: 'spaceship:mars' },
  },
  {
    id: 'lasers', name: 'Lasers', era: 'atomic', cost: 1100, prereqs: ['computers'],
    boost: { text: 'Recruit a Great Scientist', trigger: 'greatPerson:scientist' },
  },
  {
    id: 'telecommunications', name: 'Telecommunications', era: 'atomic', cost: 1050, prereqs: ['computers'],
    boost: { text: 'Build 3 Broadcast Centers', trigger: 'building:broadcastCenter:3' },
  },
  {
    id: 'robotics', name: 'Robotics', era: 'atomic', cost: 1150, prereqs: ['computers', 'nuclearFission'],
    boost: { text: 'Build 3 Factories', trigger: 'building:factory:3' },
  },
  {
    id: 'nanotechnology', name: 'Nanotechnology', era: 'atomic', cost: 1200, prereqs: ['robotics'],
    boost: { text: 'Build 3 Research Labs', trigger: 'building:researchLab:3' },
  },

  // ---------------------------------------------------------------- Information
  {
    id: 'internet', name: 'The Internet', era: 'information', cost: 1300, prereqs: ['computers', 'telecommunications'],
    boost: { text: 'Have 3 trade routes', trigger: 'tradeRoutes:3' },
  },
  {
    id: 'genetics', name: 'Genetics', era: 'information', cost: 1300, prereqs: ['nanotechnology', 'chemistry'],
    boost: { text: 'Recruit a Great Scientist', trigger: 'greatPerson:scientist' },
  },
  {
    id: 'smartMaterials', name: 'Smart Materials', era: 'information', cost: 1350, prereqs: ['nanotechnology', 'robotics'],
    boost: { text: 'Build 3 Industrial Zones', trigger: 'district:industrialZone:3' },
  },
  {
    id: 'predictiveSystems', name: 'Predictive Systems', era: 'information', cost: 1400, prereqs: ['internet', 'genetics'],
    boost: { text: 'Build 3 Research Labs', trigger: 'building:researchLab:3' },
  },
  {
    id: 'futureTech', name: 'Future Technology', era: 'future', cost: 1500, prereqs: ['smartMaterials', 'predictiveSystems'],
    boost: { text: 'Complete the Space Race', trigger: 'spaceship:mars' },
    quote: 'Any sufficiently advanced technology is indistinguishable from magic.',
  },
];

export const TECH_BY_ID: Record<string, TechDef> = Object.fromEntries(TECHS.map((t) => [t.id, t]));

export const TECH_ERAS = ['ancient', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'atomic', 'information', 'future'] as const;
