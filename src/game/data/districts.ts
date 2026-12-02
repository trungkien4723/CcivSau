import type { DistrictDef, DistrictType } from '../types';

export const DISTRICTS: DistrictDef[] = [
  {
    id: 'suguba', name: 'Suguba', cost: 27, tech: 'currency', costProgression: 'tree', costProgressionParam: 40,
    maintenance: 1, greatPeople: { merchant: 1 }, uniqueTo: 'mali', replaces: 'commercialHub',
    desc: 'Malian Commercial Hub replacement. Units, Buildings, and Districts cost 20% less Gold and Faith to purchase in this city. Gains +2 Gold from adjacent Holy Sites, River edges, and Pamukkale; +1 per two adjacent Districts; and +1 from an adjacent Government Plaza. Secret Societies Ley Line adjacency is not modeled.',
  },
  {
    id: 'cothon', name: 'Cothon', cost: 27, tech: 'celestialNavigation', costProgression: 'tree', costProgressionParam: 40,
    housing: 1, coast: true, greatPeople: { admiral: 1 }, uniqueTo: 'phoenicia', replaces: 'harbor',
    desc: 'Phoenician Harbor replacement. +50% Production toward Settlers and Naval units in this city, and wounded Naval units in this city’s borders heal completely in one turn. Keeps Harbor adjacency: +2 Gold from the City Center, +1 per adjacent sea resource and every two adjacent Districts, and +1 from a Government Plaza.',
  },
  {
    id: 'hippodrome', name: 'Hippodrome', cost: 27, civic: 'gamesRecreation', costProgression: 'tree', costProgressionParam: 40,
    maintenance: 1, amenities: 3, uniqueTo: 'byzantium', replaces: 'entertainmentComplex',
    desc: 'Byzantine Entertainment Complex replacement. Cheaper to build and provides +3 Amenities. Completing it and its buildings grants a free Heavy Cavalry unit.',
  },
  {
    id: 'cityCenter', name: 'City Center', cost: 0, coastal: true, costProgression: 'none',
    desc: 'The heart of every city. Provides base housing and defense.',
  },
  {
    id: 'campus', costProgression: 'tree', costProgressionParam: 40, name: 'Campus', cost: 54, tech: 'writing',
    citizenYields: { science: 2 }, greatPeople: { scientist: 1 },
    maintenance: 1,
    desc: 'A center of learning. Adjacency: +1 Science per Mountain and every two Rainforest or District tiles; +2 per adjacent Great Barrier Reef, Reef (Rise & Fall), Pamukkale, or Geothermal Fissure (Gathering Storm); +1 per adjacent Government Plaza.',
  },
  {
    id: 'seowon', name: 'Seowon', cost: 27, tech: 'writing', costProgression: 'tree', costProgressionParam: 40,
    maintenance: 1, yields: { science: 4 }, greatPeople: { scientist: 1 }, uniqueTo: 'korea', replaces: 'campus', hillsOnly: true,
    desc: 'Korean Campus replacement. +4 Science, −1 Science per adjacent District, and must be built on Hills. Gains +1 Science from an adjacent Government Plaza. Secret Societies Ley Line adjacency is not modeled.',
  },
  {
    id: 'observatory', name: 'Observatory', cost: 27, tech: 'writing', costProgression: 'tree', costProgressionParam: 40,
    maintenance: 1, greatPeople: { scientist: 1 }, uniqueTo: 'maya', replaces: 'campus',
    desc: 'Mayan Campus replacement. +2 Science per adjacent Plantation, Great Barrier Reef, or Pamukkale; +1 per two adjacent Farms (or +1 per Farm after Feudalism) and +1 per two adjacent Districts; and +1 per adjacent Government Plaza. Secret Societies Ley Line adjacency is not modeled. Citizens provide +2 Science; domestic Trade Routes to this city provide +1 Food and international Trade Routes to this city provide +1 Science.',
  },
  {
    id: 'holySite', costProgression: 'tree', costProgressionParam: 40, name: 'Holy Site', cost: 54, tech: 'astrology',
    citizenYields: { faith: 2 }, greatPeople: { prophet: 1 },
    maintenance: 1,
    desc: 'A place of worship. Adjacency: +1 Faith per adjacent Mountain, Pamukkale, Government Plaza, and every two Woods or District tiles; +2 per adjacent Natural Wonder.',
  },
  {
    id: 'lavra', name: 'Lavra', cost: 27, tech: 'astrology', costProgression: 'tree', costProgressionParam: 40,
    maintenance: 1, greatPeople: { prophet: 2 }, uniqueTo: 'russia', replaces: 'holySite',
    desc: 'Russian Holy Site replacement. +2 Great Prophet points per turn and the Holy Site adjacency bonuses, including +1 from a Government Plaza. Each Great Person expended in this city claims one additional tile. A Shrine, Temple, and Worship building each add +1 Great Writer, Artist, and Musician point per turn, respectively. Secret Societies Ley Line adjacency is not modeled.',
  },
  {
    id: 'encampment', costProgression: 'tree', costProgressionParam: 40, name: 'Encampment', cost: 54, tech: 'bronzeWorking',
    maintenance: 1, citizenYields: { gold: 2, production: 1 }, greatPeople: { general: 1 },
    desc: 'A military base. Adds the normal +2 City Combat Strength district modifier and is required for many military buildings.',
  },
  {
    id: 'ikanda', name: 'Ikanda', cost: 27, tech: 'bronzeWorking', costProgression: 'tree', costProgressionParam: 40,
    maintenance: 1, housing: 1, greatPeople: { general: 1 }, uniqueTo: 'zulu', replaces: 'encampment',
    desc: 'Zulu Encampment replacement. Buildings here yield +2 Gold and +1 Science. Allows direct Corps and Army training at the matching Civic and gives +25% Production toward them.',
  },
  {
    id: 'thanh', name: 'Thành', cost: 27, tech: 'bronzeWorking', costProgression: 'tree', costProgressionParam: 40,
    maintenance: 1, uniqueTo: 'vietnam', replaces: 'encampment',
    desc: 'Vietnamese district replacing the Encampment. +2 Culture per adjacent district; after Flight, Tourism equal to its Culture. Does not require Population, provide Great Person points, or allow City Center adjacency.',
  },
  {
    id: 'harbor', costProgression: 'tree', costProgressionParam: 40, name: 'Harbor', cost: 54, tech: 'celestialNavigation',
    housing: 1, coast: true, citizenYields: { gold: 2 }, greatPeople: { admiral: 1 },
    desc: 'A coastal district. Adjacency: +2 Gold from the City Center, +1 per adjacent sea resource and every two adjacent Districts, and +1 from an adjacent Government Plaza. Must be built on Coast.',
  },
  {
    id: 'royalDockyard', name: 'Royal Navy Dockyard', cost: 27, tech: 'celestialNavigation',
    costProgression: 'tree', costProgressionParam: 40, housing: 1, coast: true,
    greatPeople: { admiral: 2 }, uniqueTo: 'england', replaces: 'harbor',
    unitMovementBonus: { navalMelee: 1, navalRanged: 1, navalRaider: 1, carrier: 1 },
    desc: 'English Harbor replacement. Removes embark/disembark penalties on its tile and gives +1 Movement to Naval units trained in its city; grants +2 Gold on a foreign continent. Keeps Harbor adjacency: +2 Gold from the City Center, +1 per adjacent sea resource and every two adjacent Districts, and +1 from a Government Plaza.',
  },
  {
    id: 'commercialHub', costProgression: 'tree', costProgressionParam: 40, name: 'Commercial Hub', cost: 54, tech: 'currency',
    citizenYields: { gold: 4 }, greatPeople: { merchant: 1 },
    desc: 'A center of trade. Adjacency: +2 Gold per adjacent River edge, Pamukkale, or Harbor; +1 per two adjacent Districts and per adjacent Government Plaza.',
  },
  {
    id: 'theaterSquare', costProgression: 'tree', costProgressionParam: 40, name: 'Theater Square', cost: 54, civic: 'dramaPoetry',
    citizenYields: { culture: 2 }, greatPeople: { writer: 1 },
    maintenance: 1,
    desc: 'A home for the arts. Adjacency: +2 Culture per adjacent Wonder, Entertainment Complex, Water Park, or Pamukkale; +1 per two adjacent Districts and per adjacent Government Plaza.',
  },
  {
    id: 'acropolis', name: 'Acropolis', cost: 27, civic: 'dramaPoetry', costProgression: 'tree', costProgressionParam: 40,
    greatPeople: { writer: 1, artist: 1, musician: 1 }, uniqueTo: 'greece', replaces: 'theaterSquare', hillsOnly: true,
    desc: 'Greek Theater Square replacement. Must be built on a Hill adjacent to the City Center. +1 Culture per adjacent District, +1 more for the City Center, and +1 more for each Government Plaza; +2 per adjacent Wonder, Entertainment Complex, Water Park, or Pamukkale. +1 Appeal to adjacent tiles; awards 1 Envoy when completed.',
  },
  {
    id: 'industrialZone', costProgression: 'tree', costProgressionParam: 40, name: 'Industrial Zone', cost: 54, tech: 'apprenticeship',
    citizenYields: { production: 2 }, greatPeople: { engineer: 1 },
    maintenance: 1,
    desc: 'A center of industry. +1 Production per adjacent Quarry and every two adjacent Districts; +1 from a Government Plaza. Base Game and Rise & Fall also give +1 per adjacent Mine. Gathering Storm instead gives +1 per adjacent Strategic Resource and every two Mines or Lumber Mills, plus +2 per adjacent Aqueduct, Bath, Dam, or Canal.',
  },
  {
    id: 'hansa', name: 'Hansa', cost: 27, tech: 'apprenticeship', costProgression: 'tree', costProgressionParam: 40,
    maintenance: 1, greatPeople: { engineer: 1 }, uniqueTo: 'germany', replaces: 'industrialZone',
    desc: 'German Industrial Zone replacement. +1 Production per adjacent Resource tile, +2 per Commercial Hub, Aqueduct, Bath, Dam, or Canal in Gathering Storm, +1 per Government Plaza and every two adjacent Districts. Secret Societies Ley Line adjacency is not modeled.',
  },
  {
    id: 'oppidum', name: 'Oppidum', cost: 27, tech: 'ironWorking', costProgression: 'tree', costProgressionParam: 40,
    maintenance: 1, greatPeople: { engineer: 1 }, uniqueTo: 'gaul', replaces: 'industrialZone',
    desc: 'Gallic Industrial Zone replacement, available at Iron Working. +2 Production per adjacent Quarry and Strategic Resource, and +1 per adjacent Government Plaza. The first Oppidum unlocks Apprenticeship. Secret Societies Ley Line adjacency is not modeled.',
  },
  {
    id: 'aqueduct', name: 'Aqueduct', cost: 36, tech: 'engineering', costProgression: 'game', costProgressionParam: 1000,
    desc: 'Brings fresh water to the city. +2 Housing. Must be adjacent to the City Center and a River, Lake or Mountain.',
  },
  {
    id: 'bath', name: 'Bath', cost: 18, tech: 'engineering', costProgression: 'game', costProgressionParam: 1000,
    housing: 2, amenities: 1, uniqueTo: 'rome', replaces: 'aqueduct',
    desc: 'Roman Aqueduct replacement. Provides fresh water, +2 Housing and +1 Amenity; gains another Amenity beside a Geothermal Fissure.',
  },
  {
    id: 'dam', requiresRuleset: 'gatheringStorm', name: 'Dam', cost: 81, tech: 'buttress', costProgression: 'game', costProgressionParam: 1000,
    housing: 3, amenities: 1,
    desc: '+3 Housing and +1 Amenity. Must be built on Floodplains where the same River crosses at least two sides; only one Dam may be built on each River.',
  },
  {
    id: 'canal', requiresRuleset: 'gatheringStorm', name: 'Canal', cost: 81, tech: 'steamPower', costProgression: 'game', costProgressionParam: 1000,
    desc: 'A flat-land waterway connecting two bodies of water, or a body of water to a City Center. Trade Routes traveling through it gain destination district Gold.',
  },
  {
    id: 'aerodrome', name: 'Aerodrome', cost: 54, tech: 'flight', costProgression: 'tree', costProgressionParam: 40,
    maintenance: 1, defense: 2, aircraftCapacity: 2,
    desc: 'Provides 2 aircraft slots. Must be built on flat land; Aerodromes reduce adjacent tile Appeal by 1.',
  },
  {
    id: 'preserve', requiresContentPack: 'vietnamKublai', name: 'Preserve', cost: 54, civic: 'mysticism', costProgression: 'game', costProgressionParam: 1000,
    housing: 1,
    desc: 'Grants up to 3 Housing based on Appeal, increases adjacent tile Appeal by 1, and culture bombs adjacent neutral tiles. Grove and Sanctuary improve adjacent unimproved tiles.',
  },
  {
    id: 'entertainmentComplex', costProgression: 'tree', costProgressionParam: 40, name: 'Entertainment Complex', cost: 54, civic: 'gamesRecreation',
    maintenance: 1, amenities: 1,
    desc: 'Keeps citizens happy. +1 Amenity. Must be built on flat land.',
  },
  {
    id: 'streetCarnival', name: 'Street Carnival', cost: 27, civic: 'gamesRecreation',
    costProgression: 'tree', costProgressionParam: 40, maintenance: 1, amenities: 2,
    uniqueTo: 'brazil', replaces: 'entertainmentComplex',
    desc: 'Brazilian district replacing the Entertainment Complex. Provides +2 Amenities, +1 Appeal to adjacent tiles and +1 Food to Trade Routes to this city; unlocks the Carnival project.',
  },
  {
    id: 'waterPark', requiresRuleset: 'riseAndFall', name: 'Water Park', cost: 54, civic: 'naturalHistory',
    costProgression: 'tree', costProgressionParam: 40, maintenance: 1, coast: true, amenities: 1,
    desc: 'Water-based Entertainment district. Provides +1 Amenity, +1 Appeal to adjacent tiles, and unlocks Ferris Wheel, Aquarium and Aquatics Center. Must be on Coast adjacent to land and cannot be built on Reef or in a city with an Entertainment Complex.',
  },
  {
    id: 'copacabana', requiresRuleset: 'riseAndFall', name: 'Copacabana', cost: 27, civic: 'naturalHistory',
    costProgression: 'tree', costProgressionParam: 40, maintenance: 1, coast: true, amenities: 2,
    uniqueTo: 'brazil', replaces: 'waterPark',
    desc: 'Brazilian Water Park replacement. Provides +2 Amenities, +1 Appeal to adjacent tiles and +1 Food to Trade Routes to this city; unlocks the Carnival project. Cannot be built on Reef or in a city with a Street Carnival.',
  },
  {
    id: 'neighborhood', name: 'Neighborhood', cost: 54, civic: 'urbanization', housing: 4, costProgression: 'game', costProgressionParam: 1000,
    desc: 'A residential district. +4 Housing. Must be built on flat land.',
  },
  {
    id: 'mbanza', name: 'Mbanza', cost: 27, civic: 'guilds', housing: 5, yields: { food: 2, gold: 4 },
    uniqueTo: 'kongo', replaces: 'neighborhood', costProgression: 'game', costProgressionParam: 1000,
    desc: 'Kongo unique Neighborhood replacement. +5 Housing and +2 Food/+4 Gold. May be built on Woods or Rainforest, on flat land or hills.',
  },
  {
    id: 'spaceport', name: 'Spaceport', cost: 1800, tech: 'rocketry', costProgression: 'none',
    desc: 'Enables the Space Race projects required for a Science Victory. Must be built on flat land.',
  },
  {
    id: 'diplomaticQuarter', requiresRuleset: 'gatheringStorm', name: 'Diplomatic Quarter', cost: 30, tech: 'mathematics', maintenance: 1, costProgression: 'tree', costProgressionParam: 25,
    desc: '+1 Envoy when built adjacent to the City Center. Only one per civilization. Enemy Spies operate at 2 lower levels against this and adjacent districts.',
  },
  {
    id: 'governmentPlaza', requiresRuleset: 'riseAndFall', name: 'Government Plaza', cost: 30, civic: 'stateWorkforce', maintenance: 1,
    costProgression: 'tree', costProgressionParam: 25,
    desc: 'Can be built once per civilization. Grants a Governor Title and +1 adjacency bonus to adjacent districts; provides +8 Loyalty per turn in its city when Loyalty is modeled.',
  },
];

export const DISTRICT_BY_ID: Record<DistrictType, DistrictDef> = Object.fromEntries(
  DISTRICTS.map((d) => [d.id, d]),
) as Record<DistrictType, DistrictDef>;

export const SPECIALTY_DISTRICT_TYPES: ReadonlySet<DistrictType> = new Set([
  'campus', 'holySite', 'lavra', 'encampment', 'ikanda', 'harbor', 'royalDockyard',
  'commercialHub', 'theaterSquare', 'acropolis', 'industrialZone', 'hansa',
  'entertainmentComplex', 'streetCarnival', 'waterPark', 'copacabana',
  'governmentPlaza', 'diplomaticQuarter', 'aerodrome',
  'preserve', 'seowon', 'observatory', 'oppidum',
]);

export function specialtyDistrictBaseType(type: DistrictType): DistrictType | undefined {
  if (!SPECIALTY_DISTRICT_TYPES.has(type)) return undefined;
  return DISTRICT_BY_ID[type]?.replaces ?? type;
}

export const DISTRICT_BUILD_ORDER: DistrictType[] = [
  'campus', 'seowon', 'observatory', 'holySite', 'lavra', 'encampment', 'ikanda', 'thanh', 'harbor', 'royalDockyard', 'commercialHub', 'theaterSquare', 'acropolis',
  'industrialZone', 'hansa', 'oppidum', 'aqueduct', 'bath', 'dam', 'aerodrome', 'entertainmentComplex', 'streetCarnival',
  'waterPark', 'copacabana', 'neighborhood', 'mbanza', 'spaceport', 'diplomaticQuarter', 'governmentPlaza', 'canal', 'preserve',
];
