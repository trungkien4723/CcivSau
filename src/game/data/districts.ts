import type { DistrictDef, DistrictType } from '../types';

export const DISTRICTS: DistrictDef[] = [
  {
    id: 'cityCenter', name: 'City Center', cost: 0, coastal: true,
    desc: 'The heart of every city. Provides base housing and defense.',
  },
  {
    id: 'campus', name: 'Campus', cost: 54, tech: 'writing',
    greatPeople: { scientist: 1 },
    desc: 'A center of learning. +1 Science per adjacent Mountain, +1 per 2 adjacent Rainforest, +1 per 2 adjacent districts.',
  },
  {
    id: 'holySite', name: 'Holy Site', cost: 54, tech: 'astrology',
    greatPeople: { prophet: 1 },
    desc: 'A place of worship. +1 Faith per adjacent Mountain, +1 per 2 adjacent Woods, +2 per adjacent Natural Wonder.',
  },
  {
    id: 'encampment', name: 'Encampment', cost: 54, tech: 'bronzeWorking',
    defense: 4, greatPeople: { general: 1 },
    desc: 'A military base. +4 city defense. Required for many military buildings.',
  },
  {
    id: 'harbor', name: 'Harbor', cost: 54, tech: 'celestialNavigation',
    housing: 1, coast: true, greatPeople: { admiral: 1 },
    desc: 'A coastal district. +1 Gold per adjacent sea resource, +1 per 2 adjacent districts. Must be built on Coast.',
  },
  {
    id: 'commercialHub', name: 'Commercial Hub', cost: 54, tech: 'currency',
    greatPeople: { merchant: 1 },
    desc: 'A center of trade. +2 Gold if adjacent to a River, +1 per adjacent Harbor, +1 per 2 adjacent districts.',
  },
  {
    id: 'theaterSquare', name: 'Theater Square', cost: 54, civic: 'dramaPoetry',
    greatPeople: { writer: 1 },
    desc: 'A home for the arts. +1 Culture per adjacent Wonder, +1 per 2 adjacent districts.',
  },
  {
    id: 'industrialZone', name: 'Industrial Zone', cost: 54, tech: 'apprenticeship',
    greatPeople: { engineer: 1 },
    desc: 'A center of industry. +1 Production per adjacent Mine or Quarry, +1 per 2 adjacent districts.',
  },
  {
    id: 'aqueduct', name: 'Aqueduct', cost: 36, tech: 'engineering', housing: 2,
    desc: 'Brings fresh water to the city. +2 Housing. Must be adjacent to the City Center and a River, Lake or Mountain.',
  },
  {
    id: 'entertainmentComplex', name: 'Entertainment Complex', cost: 54, civic: 'gamesRecreation',
    amenities: 1,
    desc: 'Keeps citizens happy. +1 Amenity. Must be built on flat land.',
  },
  {
    id: 'neighborhood', name: 'Neighborhood', cost: 54, civic: 'urbanization', housing: 4,
    desc: 'A residential district. +4 Housing. Must be built on flat land.',
  },
  {
    id: 'spaceport', name: 'Spaceport', cost: 1000, tech: 'rocketry',
    desc: 'Enables the Space Race projects required for a Science Victory. Must be built on flat land.',
  },
];

export const DISTRICT_BY_ID: Record<DistrictType, DistrictDef> = Object.fromEntries(
  DISTRICTS.map((d) => [d.id, d]),
) as Record<DistrictType, DistrictDef>;

export const DISTRICT_BUILD_ORDER: DistrictType[] = [
  'campus', 'holySite', 'encampment', 'harbor', 'commercialHub', 'theaterSquare',
  'industrialZone', 'aqueduct', 'entertainmentComplex', 'neighborhood', 'spaceport',
];
