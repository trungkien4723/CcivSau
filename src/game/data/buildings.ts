import type { BuildingDef } from '../types';

export const BUILDINGS: BuildingDef[] = [
  // ---------------------------------------------------------------- City center
  {
    id: 'palace', name: 'Palace', cost: 0, maintenance: 0, district: 'cityCenter',
    yields: { science: 2, culture: 2, gold: 2, production: 2 },
    desc: 'Seat of government. Built automatically in your capital.',
  },
  {
    id: 'monument', name: 'Monument', cost: 60, maintenance: 1, district: 'cityCenter',
    yields: { culture: 1, gold: 1 }, desc: '+1 Culture, +1 Gold.',
  },
  {
    id: 'granary', name: 'Granary', cost: 65, maintenance: 1, district: 'cityCenter',
    yields: { food: 1 }, housing: 1, desc: '+1 Food, +1 Housing.',
  },
  {
    id: 'waterMill', name: 'Water Mill', cost: 80, maintenance: 1, tech: 'wheel', district: 'cityCenter',
    river: true, yields: { food: 1, production: 1 }, desc: '+1 Food, +1 Production. Requires a River.',
  },
  {
    id: 'walls', name: 'Ancient Walls', cost: 80, maintenance: 0, tech: 'masonry', district: 'cityCenter',
    defense: 4, walls: 100, desc: '+100 Wall HP, +4 Defense Strength.',
  },
  {
    id: 'medievalWalls', name: 'Medieval Walls', cost: 150, maintenance: 0, tech: 'castles', district: 'cityCenter',
    requiresBuilding: 'walls', defense: 8, walls: 100, desc: '+100 Wall HP, +8 Defense Strength.',
  },
  {
    id: 'renaissanceWalls', name: 'Renaissance Walls', cost: 225, maintenance: 0, tech: 'siegeTactics', district: 'cityCenter',
    requiresBuilding: 'medievalWalls', defense: 12, walls: 100, desc: '+100 Wall HP, +12 Defense Strength.',
  },
  {
    id: 'sewer', name: 'Sewer', cost: 200, maintenance: 1, tech: 'sanitation', district: 'cityCenter',
    housing: 2, desc: '+2 Housing.',
  },
  {
    id: 'supermarket', name: 'Supermarket', cost: 200, maintenance: 2, tech: 'refrigeration', district: 'cityCenter',
    yields: { food: 2, gold: 1 }, housing: 1, desc: '+2 Food, +1 Gold, +1 Housing.',
  },
  {
    id: 'airport', name: 'Airport', cost: 300, maintenance: 3, tech: 'advancedFlight', district: 'cityCenter',
    yields: { gold: 2 }, tourism: 2, desc: '+2 Gold, +2 Tourism. Boosts late-game tourism.',
  },

  // ---------------------------------------------------------------- Campus
  {
    id: 'library', name: 'Library', cost: 90, maintenance: 1, tech: 'writing', district: 'campus',
    yields: { science: 2 }, greatPeople: { scientist: 1 }, desc: '+2 Science, +1 Great Scientist point.',
  },
  {
    id: 'university', name: 'University', cost: 180, maintenance: 2, tech: 'education', district: 'campus',
    requiresBuilding: 'library', yields: { science: 3 }, greatPeople: { scientist: 1 },
    desc: '+3 Science, +1 Great Scientist point.',
  },
  {
    id: 'researchLab', name: 'Research Lab', cost: 300, maintenance: 3, tech: 'chemistry', district: 'campus',
    requiresBuilding: 'university', yields: { science: 5 }, greatPeople: { scientist: 2 },
    desc: '+5 Science, +2 Great Scientist points.',
  },

  // ---------------------------------------------------------------- Holy Site
  {
    id: 'shrine', name: 'Shrine', cost: 70, maintenance: 1, tech: 'astrology', district: 'holySite',
    yields: { faith: 2 }, greatPeople: { prophet: 1 }, desc: '+2 Faith, +1 Great Prophet point.',
  },
  {
    id: 'temple', name: 'Temple', cost: 150, maintenance: 2, civic: 'theologyCivic', district: 'holySite',
    requiresBuilding: 'shrine', yields: { faith: 3 }, greatPeople: { prophet: 1 },
    desc: '+3 Faith, +1 Great Prophet point.',
  },
  {
    id: 'cathedral', name: 'Cathedral', cost: 220, maintenance: 2, civic: 'reformedChurch', district: 'holySite',
    requiresBuilding: 'temple', yields: { faith: 3, culture: 1 }, tourism: 1, desc: '+3 Faith, +1 Culture, +1 Tourism.',
  },

  // ---------------------------------------------------------------- Encampment
  {
    id: 'barracks', name: 'Barracks', cost: 90, maintenance: 1, tech: 'bronzeWorking', district: 'encampment',
    yields: { production: 1 }, greatPeople: { general: 1 }, desc: '+1 Production, +1 Great General point. Units heal faster here.',
  },
  {
    id: 'armory', name: 'Armory', cost: 180, maintenance: 2, tech: 'militaryEngineering', district: 'encampment',
    requiresBuilding: 'barracks', yields: { production: 2 }, greatPeople: { general: 1 },
    desc: '+2 Production, +1 Great General point.',
  },
  {
    id: 'militaryAcademy', name: 'Military Academy', cost: 300, maintenance: 3, tech: 'militaryScience', district: 'encampment',
    requiresBuilding: 'armory', yields: { production: 3 }, greatPeople: { general: 2 },
    desc: '+3 Production, +2 Great General points.',
  },

  // ---------------------------------------------------------------- Harbor
  {
    id: 'lighthouse', name: 'Lighthouse', cost: 90, maintenance: 1, tech: 'celestialNavigation', district: 'harbor',
    yields: { gold: 1, food: 1 }, housing: 1, greatPeople: { admiral: 1 }, desc: '+1 Gold, +1 Food, +1 Housing.',
  },
  {
    id: 'shipyard', name: 'Shipyard', cost: 180, maintenance: 2, tech: 'massProduction', district: 'harbor',
    requiresBuilding: 'lighthouse', yields: { production: 2 }, greatPeople: { admiral: 1 },
    desc: '+2 Production, +1 Great Admiral point.',
  },
  {
    id: 'seaport', name: 'Seaport', cost: 300, maintenance: 3, tech: 'electricity', district: 'harbor',
    requiresBuilding: 'shipyard', yields: { gold: 3, production: 2 }, desc: '+3 Gold, +2 Production.',
  },

  // ---------------------------------------------------------------- Commercial Hub
  {
    id: 'market', name: 'Market', cost: 90, maintenance: 1, tech: 'currency', district: 'commercialHub',
    yields: { gold: 3 }, greatPeople: { merchant: 1 }, desc: '+3 Gold, +1 Great Merchant point.',
  },
  {
    id: 'bank', name: 'Bank', cost: 180, maintenance: 2, tech: 'banking', district: 'commercialHub',
    requiresBuilding: 'market', yields: { gold: 5 }, greatPeople: { merchant: 1 },
    desc: '+5 Gold, +1 Great Merchant point.',
  },
  {
    id: 'stockExchange', name: 'Stock Exchange', cost: 300, maintenance: 3, tech: 'economics', district: 'commercialHub',
    requiresBuilding: 'bank', yields: { gold: 8 }, greatPeople: { merchant: 2 },
    desc: '+8 Gold, +2 Great Merchant points.',
  },

  // ---------------------------------------------------------------- Theater Square
  {
    id: 'amphitheater', name: 'Amphitheater', cost: 90, maintenance: 1, civic: 'dramaPoetry', district: 'theaterSquare',
    yields: { culture: 2 }, greatPeople: { writer: 1 }, desc: '+2 Culture, +1 Great Writer point.',
  },
  {
    id: 'artMuseum', name: 'Art Museum', cost: 180, maintenance: 2, civic: 'humanism', district: 'theaterSquare',
    requiresBuilding: 'amphitheater', yields: { culture: 3 }, greatPeople: { artist: 1 }, tourism: 2,
    desc: '+3 Culture, +2 Tourism, +1 Great Artist point.',
  },
  {
    id: 'broadcastCenter', name: 'Broadcast Center', cost: 300, maintenance: 3, tech: 'radio', district: 'theaterSquare',
    requiresBuilding: 'artMuseum', yields: { culture: 5 }, greatPeople: { musician: 1 }, tourism: 3,
    desc: '+5 Culture, +3 Tourism, +1 Great Musician point.',
  },

  // ---------------------------------------------------------------- Industrial Zone
  {
    id: 'workshop', name: 'Workshop', cost: 90, maintenance: 1, tech: 'apprenticeship', district: 'industrialZone',
    yields: { production: 2 }, greatPeople: { engineer: 1 }, desc: '+2 Production, +1 Great Engineer point.',
  },
  {
    id: 'factory', name: 'Factory', cost: 180, maintenance: 2, tech: 'industrialization', district: 'industrialZone',
    requiresBuilding: 'workshop', yields: { production: 4 }, greatPeople: { engineer: 1 },
    desc: '+4 Production, +1 Great Engineer point.',
  },
  {
    id: 'powerPlant', name: 'Power Plant', cost: 300, maintenance: 3, tech: 'electricity', district: 'industrialZone',
    requiresBuilding: 'factory', yields: { production: 6 }, greatPeople: { engineer: 2 },
    desc: '+6 Production, +2 Great Engineer points.',
  },

  // ---------------------------------------------------------------- Entertainment Complex
  {
    id: 'arena', name: 'Arena', cost: 90, maintenance: 1, civic: 'gamesRecreation', district: 'entertainmentComplex',
    yields: { culture: 1 }, amenities: 1, desc: '+1 Amenity, +1 Culture.',
  },
  {
    id: 'zoo', name: 'Zoo', cost: 180, maintenance: 2, civic: 'conservation', district: 'entertainmentComplex',
    requiresBuilding: 'arena', amenities: 1, tourism: 1, desc: '+1 Amenity, +1 Tourism.',
  },
  {
    id: 'stadium', name: 'Stadium', cost: 300, maintenance: 3, civic: 'professionalSports', district: 'entertainmentComplex',
    requiresBuilding: 'zoo', yields: { culture: 2 }, amenities: 2, tourism: 2, desc: '+2 Amenities, +2 Culture, +2 Tourism.',
  },

  // ---------------------------------------------------------------- Unique buildings
  {
    id: 'bath', name: 'Bath', cost: 100, maintenance: 1, tech: 'engineering', district: 'aqueduct',
    housing: 2, amenities: 1, uniqueTo: 'rome', desc: 'Roman unique building. +2 Housing, +1 Amenity.',
  },
  {
    id: 'odeon', name: 'Odeon', cost: 100, maintenance: 1, civic: 'dramaPoetry', district: 'theaterSquare',
    requiresBuilding: 'amphitheater', yields: { culture: 2 }, uniqueTo: 'greece', desc: 'Greek unique building. +2 Culture.',
  },
  {
    id: 'electronicsFactory', name: 'Electronics Factory', cost: 180, maintenance: 2, tech: 'industrialization',
    district: 'industrialZone', requiresBuilding: 'factory', yields: { production: 5 }, uniqueTo: 'japan',
    desc: 'Japanese unique building. +5 Production.',
  },
  {
    id: 'filmStudio', name: 'Film Studio', cost: 300, maintenance: 3, tech: 'radio', district: 'theaterSquare',
    requiresBuilding: 'artMuseum', yields: { culture: 2 }, tourism: 3, uniqueTo: 'america',
    desc: 'American unique building. +2 Culture, +3 Tourism.',
  },
  {
    id: 'royalDockyard', name: 'Royal Dockyard', cost: 180, maintenance: 2, tech: 'massProduction',
    district: 'harbor', requiresBuilding: 'lighthouse', yields: { gold: 3, production: 1 }, uniqueTo: 'england',
    desc: 'English unique building. +3 Gold, +1 Production.',
  },
  {
    id: 'hansa', name: 'Hansa', cost: 180, maintenance: 2, tech: 'industrialization', district: 'industrialZone',
    requiresBuilding: 'workshop', yields: { production: 4 }, uniqueTo: 'germany',
    desc: 'German unique building. +4 Production.',
  },
  {
    id: 'lavra', name: 'Lavra', cost: 150, maintenance: 2, civic: 'theologyCivic', district: 'holySite',
    requiresBuilding: 'shrine', yields: { faith: 2 }, greatPeople: { prophet: 1 }, uniqueTo: 'russia',
    desc: 'Russian unique building. +2 Faith, +1 Great Prophet point.',
  },
  {
    id: 'tlachtli', name: 'Tlachtli', cost: 90, maintenance: 1, civic: 'gamesRecreation', district: 'entertainmentComplex',
    amenities: 1, yields: { faith: 1 }, uniqueTo: 'aztec', desc: 'Aztec unique building. +1 Amenity, +1 Faith.',
  },
  {
    id: 'ordu', name: 'Ordu', cost: 180, maintenance: 2, tech: 'militaryEngineering', district: 'encampment',
    requiresBuilding: 'barracks', yields: { production: 2 }, uniqueTo: 'mongolia',
    desc: 'Mongolian unique building. +2 Production.',
  },
  {
    id: 'streetCarnival', name: 'Street Carnival', cost: 90, maintenance: 1, civic: 'gamesRecreation',
    district: 'entertainmentComplex', amenities: 2, uniqueTo: 'brazil',
    desc: 'Brazilian unique building. +2 Amenities.',
  },
  {
    id: 'madrasa', name: 'Madrasa', cost: 180, maintenance: 2, tech: 'education', district: 'campus',
    requiresBuilding: 'library', yields: { science: 2, faith: 2 }, uniqueTo: 'arabia',
    desc: 'Arabian unique building. +2 Science, +2 Faith.',
  },
  {
    id: 'staveChurch', name: 'Stave Church', cost: 150, maintenance: 2, civic: 'theologyCivic', district: 'holySite',
    requiresBuilding: 'shrine', yields: { faith: 3 }, uniqueTo: 'norway',
    desc: 'Norwegian unique building. +3 Faith.',
  },
  {
    id: 'palgum', name: 'Palgum', cost: 80, maintenance: 1, tech: 'wheel', district: 'cityCenter',
    river: true, yields: { food: 2, production: 1 }, uniqueTo: 'babylon', replaces: 'waterMill',
    desc: 'Babylonian unique Water Mill. +2 Food, +1 Production.',
  },
  {
    id: 'thanh', name: 'Thành', cost: 180, maintenance: 2, tech: 'militaryEngineering', district: 'encampment',
    requiresBuilding: 'barracks', defense: 6, yields: { production: 2 }, uniqueTo: 'vietnam',
    desc: 'Vietnamese unique building. +6 Defense, +2 Production.',
  },
];

export const BUILDING_BY_ID: Record<string, BuildingDef> = Object.fromEntries(BUILDINGS.map((b) => [b.id, b]));
