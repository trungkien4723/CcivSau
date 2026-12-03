import type { BuildingDef } from '../types';

export const BUILDINGS: BuildingDef[] = [
  {
    id: 'grove', requiresContentPack: 'vietnamKublai', name: 'Grove', cost: 150, maintenance: 0, civic: 'mysticism', district: 'preserve',
    desc: '+1 Food and Faith to adjacent unimproved Charming tiles; +2 Food, Faith and Culture to adjacent unimproved Breathtaking tiles.',
  },
  {
    id: 'sanctuary', requiresContentPack: 'vietnamKublai', name: 'Sanctuary', cost: 440, maintenance: 0, civic: 'conservation', district: 'preserve',
    desc: '+1 Science and Gold to adjacent unimproved Charming tiles; +2 Science, Gold and Production to adjacent unimproved Breathtaking tiles.',
  },
  {
    id: 'hydroelectricDam', requiresRuleset: 'gatheringStorm', name: 'Hydroelectric Dam', cost: 440, maintenance: 1, tech: 'electricity', district: 'dam',
    powerOutput: 6, desc: 'Provides +6 renewable Power to this city.',
  },
  // ---------------------------------------------------------------- City center
  {
    id: 'palace', name: 'Palace', cost: 0, maintenance: 0, district: 'cityCenter',
    yields: { science: 2, culture: 1, gold: 5, production: 2 }, housing: 1,
    greatWorkSlots: { any: 1 },
    desc: 'Seat of government. Built automatically in your capital.',
  },
  {
    id: 'monument', name: 'Monument', cost: 60, maintenance: 1, district: 'cityCenter',
    yields: { culture: 2 }, desc: '+2 Culture.',
  },
  {
    id: 'granary', name: 'Granary', cost: 65, maintenance: 1, tech: 'pottery', district: 'cityCenter',
    yields: { food: 1 }, housing: 2, desc: '+1 Food, +2 Housing.',
  },
  {
    id: 'waterMill', name: 'Water Mill', cost: 80, maintenance: 1, tech: 'wheel', district: 'cityCenter',
    river: true, yields: { food: 1, production: 1 }, desc: '+1 Food, +1 Production. Requires a River.',
  },
  {
    id: 'walls', name: 'Ancient Walls', cost: 80, maintenance: 0, tech: 'masonry', district: 'cityCenter',
    walls: 100, desc: '+100 Outer Defense HP, +3 City Combat Strength.',
  },
  {
    id: 'medievalWalls', name: 'Medieval Walls', cost: 150, maintenance: 0, tech: 'castles', district: 'cityCenter',
    requiresBuilding: 'walls', walls: 100, desc: '+100 Outer Defense HP, +3 City Combat Strength.',
  },
  {
    id: 'renaissanceWalls', name: 'Renaissance Walls', cost: 300, maintenance: 0, tech: 'siegeTactics', district: 'cityCenter',
    requiresBuilding: 'medievalWalls', walls: 100, desc: '+100 Outer Defense HP, +3 City Combat Strength.',
  },
  {
    id: 'tsikhe', name: 'Tsikhe', cost: 260, maintenance: 0, tech: 'siegeTactics', district: 'cityCenter',
    requiresBuilding: 'medievalWalls', walls: 200, yields: { faith: 4 },
    uniqueTo: 'georgia', replaces: 'renaissanceWalls',
    desc: 'Georgian Renaissance Walls replacement. +200 Outer Defense HP, +4 Faith, and +3 Tourism after Conservation. Faith and Tourism double during a Golden Age.',
  },
  {
    id: 'sewer', name: 'Sewer', cost: 200, maintenance: 1, tech: 'sanitation', district: 'cityCenter',
    housing: 2, desc: '+2 Housing.',
  },
  {
    id: 'floodBarrier', requiresRuleset: 'gatheringStorm', name: 'Flood Barrier', cost: 80, maintenance: 1, tech: 'computers', district: 'cityCenter',
    desc: 'Protects this city’s Coastal Lowlands from rising seas. Flooded tiles recover when completed; submerged tiles are lost.',
  },
  {
    id: 'hangar', name: 'Hangar', cost: 380, maintenance: 1, tech: 'flight', district: 'aerodrome',
    yields: { production: 2 }, aircraftSlots: 2,
    desc: '+2 aircraft slots and +25% combat experience for air units trained in this city.',
  },
  {
    id: 'airport', name: 'Airport', cost: 480, maintenance: 2, tech: 'advancedFlight', district: 'aerodrome',
    requiresBuilding: 'hangar', yields: { production: 4 }, powerLoad: 1, poweredYields: { production: 2 }, aircraftSlots: 2,
    desc: '+4 Production, +2 more when Powered, and +2 aircraft slots. Requires a Hangar; unlocks airlifting land units after Rapid Deployment.',
  },

  // ------------------------------------------------------ Diplomatic Quarter
  {
    id: 'consulate', name: 'Consulate', cost: 150, maintenance: 1, tech: 'mathematics', district: 'diplomaticQuarter',
    desc: '+2 Influence Points per turn. Enemy Spy level is reduced by 1 when targeting this city or cities with an Encampment. Influence and Spy effects require the diplomacy/espionage systems.',
  },

  // ------------------------------------------------------ Government Plaza
  {
    id: 'ancestralHall', requiresRuleset: 'riseAndFall', name: 'Ancestral Hall', cost: 150, maintenance: 1, district: 'governmentPlaza',
    governmentBuildingTier: 1, mutuallyExclusiveWith: ['audienceChamber', 'warlordsThrone'], settlerProductionPct: 50, governorTitles: 1,
    desc: '+50% Production toward Settlers in this city. New cities receive a free Builder. Awards +1 Governor Title.',
  },
  {
    id: 'audienceChamber', requiresRuleset: 'riseAndFall', name: 'Audience Chamber', cost: 150, maintenance: 1, district: 'governmentPlaza',
    governmentBuildingTier: 1, mutuallyExclusiveWith: ['ancestralHall', 'warlordsThrone'], governorTitles: 1,
    desc: '+4 Housing and +2 Amenities in each city with a Governor; cities without Governors lose 2 Loyalty per turn. Awards +1 Governor Title.',
  },
  {
    id: 'warlordsThrone', requiresRuleset: 'riseAndFall', name: "Warlord's Throne", cost: 150, maintenance: 1, district: 'governmentPlaza',
    governmentBuildingTier: 1, mutuallyExclusiveWith: ['ancestralHall', 'audienceChamber'], governorTitles: 1,
    desc: 'Capturing an enemy city grants +20% Production in all cities for 5 turns. Awards +1 Governor Title.',
  },
  {
    id: 'grandMastersChapel', requiresRuleset: 'riseAndFall', name: "Grand Master's Chapel", cost: 290, maintenance: 1, district: 'governmentPlaza',
    requiredGovernmentTier: 2, governmentBuildingTier: 2, requiresGovernmentBuildingTier: 1,
    faithPurchaseLandMilitary: true, governorTitles: 1,
    yields: { faith: 5 },
    desc: '+5 Faith. Allows land military units to be purchased with Faith; pillaging Improvements and Districts also provides bonus Faith. Awards +1 Governor Title.',
  },
  {
    id: 'foreignMinistry', requiresRuleset: 'riseAndFall', name: 'Foreign Ministry', cost: 290, maintenance: 1, civic: 'diplomaticService', district: 'governmentPlaza',
    requiredGovernmentTier: 2, governmentBuildingTier: 2, requiresGovernmentBuildingTier: 1,
    levyCostDiscountPct: 50, levyCombatStrength: 4,
    governorTitles: 1, diplomaticFavorPerTurn: 3,
    desc: '+3 Diplomatic Favor per turn. City-State levies cost 50% less Gold; City-State units gain +4 Combat Strength while you are their Suzerain. Awards +1 Governor Title.',
  },
  {
    id: 'queensBibliotheque', requiresRuleset: 'riseAndFall', name: 'Queen’s Bibliotheque', cost: 217, maintenance: 2,
    civic: 'diplomaticService', district: 'governmentPlaza', uniqueTo: 'sweden', requiredGovernmentTier: 2,
    governmentBuildingTier: 2, requiresGovernmentBuildingTier: 1,
    mutuallyExclusiveWith: ['foreignMinistry', 'grandMastersChapel', 'intelligenceAgency'],
    governorTitles: 1, greatPeople: { writer: 2, artist: 2, musician: 2 },
    greatWorkSlots: { writing: 2, art: 2, music: 2 },
    desc: 'Unique Swedish Government Plaza building. Provides 2 Writing, 2 Art and 2 Music Great Work slots, +2 Great Writer, Artist and Musician points, and +1 Governor Title.',
  },
  {
    id: 'warDepartment', requiresRuleset: 'riseAndFall', name: 'War Department', cost: 440, maintenance: 3, district: 'governmentPlaza',
    requiredGovernmentTier: 3, governmentBuildingTier: 3, requiresGovernmentBuildingTier: 2,
    mutuallyExclusiveWith: ['nationalHistoryMuseum', 'royalSociety'],
    healOnKill: 20, governorTitles: 1,
    desc: 'All units heal up to 20 HP when they eliminate an enemy unit. Awards +1 Governor Title.',
  },
  {
    id: 'nationalHistoryMuseum', requiresRuleset: 'riseAndFall', name: 'National History Museum', cost: 440, maintenance: 3, civic: 'naturalHistory', district: 'governmentPlaza',
    requiredGovernmentTier: 3, governmentBuildingTier: 3, requiresGovernmentBuildingTier: 2,
    mutuallyExclusiveWith: ['warDepartment', 'royalSociety'], greatWorkSlots: { any: 4 }, governorTitles: 1,
    desc: 'Provides 4 slots for any Great Work. Awards +1 Governor Title.',
  },
  {
    id: 'royalSociety', requiresRuleset: 'riseAndFall', name: 'Royal Society', cost: 440, maintenance: 3, civic: 'naturalHistory', district: 'governmentPlaza',
    requiredGovernmentTier: 3, governmentBuildingTier: 3, requiresGovernmentBuildingTier: 2,
    mutuallyExclusiveWith: ['nationalHistoryMuseum', 'warDepartment'], governorTitles: 1,
    desc: 'Builders can spend all charges to add Production to a District Project, once per city per turn. Awards +1 Governor Title.',
  },
  {
    id: 'chancery', name: 'Chancery', cost: 290, maintenance: 2, civic: 'diplomaticService', district: 'diplomaticQuarter', requiresBuilding: 'consulate',
    desc: '+3 Influence Points per turn. Gain 50 Science per level when capturing or killing an enemy Spy. Influence and Spy effects require the diplomacy/espionage systems.',
  },

  // ---------------------------------------------------------------- Campus
  {
    id: 'library', name: 'Library', cost: 90, maintenance: 1, tech: 'writing', district: 'campus',
    yields: { science: 2 }, greatPeople: { scientist: 1 }, desc: '+2 Science, +1 Great Scientist point.',
  },
  {
    id: 'university', name: 'University', cost: 250, maintenance: 2, tech: 'education', district: 'campus',
    requiresBuilding: 'library', yields: { science: 4 }, housing: 1, citizenSlots: 1, greatPeople: { scientist: 1 }, tourismFromRockConcerts: 500,
    desc: '+4 Science, +1 Housing, +1 Citizen slot, +1 Great Scientist point.',
  },
  {
    id: 'navigationSchool', name: 'Navigation School', cost: 250, maintenance: 2, tech: 'education', district: 'campus',
    requiresBuilding: 'library', replaces: 'university', yields: { science: 4 }, housing: 1, citizenSlots: 1,
    greatPeople: { admiral: 1, scientist: 1 }, navalUnitProductionPct: 25, sciencePerTwoCoastalTiles: true,
    tourismFromRockConcerts: 500, uniqueTo: 'portugal',
    desc: 'Portuguese University replacement. +4 Science, +1 Housing, +1 Citizen slot, +1 Great Admiral and Scientist point, +25% Naval unit Production, and +1 Science per two Coast/Lake tiles in the city. Rock Band concerts gain +500 Tourism here.',
  },
  {
    id: 'researchLab', name: 'Research Lab', cost: 300, maintenance: 3, tech: 'chemistry', district: 'campus',
    requiresBuilding: 'university', yields: { science: 3 }, powerLoad: 3, poweredYields: { science: 5 }, greatPeople: { scientist: 1 },
    desc: '+3 Science, +1 Great Scientist point; powered Research Labs gain +5 additional Science.',
  },

  // ---------------------------------------------------------------- Neighborhood
  {
    id: 'foodMarket', name: 'Food Market', cost: 380, maintenance: 1, tech: 'replaceableParts', district: 'neighborhood',
    yields: { food: 4 }, powerLoad: 1, poweredYields: { food: 2 }, mutuallyExclusiveWith: 'shoppingMall',
    desc: '+4 Food; powered Food Markets gain +2 additional Food. Limited to one per city.',
  },
  {
    id: 'shoppingMall', name: 'Shopping Mall', cost: 580, maintenance: 1, civic: 'capitalism', district: 'neighborhood',
    yields: { gold: 2 }, amenities: 1, tourism: 4, powerLoad: 1, poweredYields: { gold: 2 }, poweredAmenities: 1,
    mutuallyExclusiveWith: 'foodMarket', desc: '+2 Gold, +1 Amenity and +4 Tourism; when powered, adds +2 Gold and +1 Amenity. Limited to one per city.',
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
    id: 'prasat', name: 'Prasat', cost: 120, maintenance: 2, civic: 'theologyCivic', district: 'holySite',
    requiresBuilding: 'shrine', yields: { faith: 6 }, greatPeople: { prophet: 1 }, citizenSlots: 1, greatWorkSlots: { relic: 1 },
    uniqueTo: 'khmer', replaces: 'temple', desc: 'Khmer Temple replacement. +6 Faith, +1 Great Prophet point, a Relic slot, and +0.5 Culture per Population. Missionaries produced in this city create a Relic if killed in theological combat. After Flight, +10 Tourism at 10 Population or +20 at 20.'
  },
  {
    id: 'cathedral', name: 'Cathedral', cost: 190, maintenance: 2, district: 'holySite', requiresBuilding: 'temple',
    faithOnlyPurchase: true, worshipBelief: 'cathedral', citizenSlots: 1, yields: { faith: 3 }, desc: '+3 Faith and a Great Work of Religious Art slot.',
  },
  {
    id: 'mosque', name: 'Mosque', cost: 190, maintenance: 2, district: 'holySite', requiresBuilding: 'temple',
    faithOnlyPurchase: true, worshipBelief: 'mosque', religiousSpreadCharges: 1, citizenSlots: 1,
    yields: { faith: 3 }, desc: '+3 Faith. Religious units trained in this city gain +1 Spread Religion charge.',
  },
  {
    id: 'pagoda', name: 'Pagoda', cost: 190, maintenance: 2, district: 'holySite', requiresBuilding: 'temple',
    faithOnlyPurchase: true, worshipBelief: 'pagoda', citizenSlots: 1, yields: { faith: 3 }, diplomaticFavorPerTurn: 1,
    desc: '+3 Faith; +1 Housing before Gathering Storm, or +1 Diplomatic Favor per turn in Gathering Storm.',
  },
  {
    id: 'meetingHouse', name: 'Meeting House', cost: 190, maintenance: 2, district: 'holySite', requiresBuilding: 'temple',
    faithOnlyPurchase: true, worshipBelief: 'meetingHouse', citizenSlots: 1,
    yields: { faith: 3, production: 2 }, desc: '+3 Faith, +2 Production.',
  },
  {
    id: 'synagogue', name: 'Synagogue', cost: 190, maintenance: 2, district: 'holySite', requiresBuilding: 'temple',
    faithOnlyPurchase: true, worshipBelief: 'synagogue', citizenSlots: 1, yields: { faith: 5 }, desc: '+5 Faith.',
  },
  {
    id: 'wat', name: 'Wat', cost: 190, maintenance: 2, district: 'holySite', requiresBuilding: 'temple',
    faithOnlyPurchase: true, worshipBelief: 'wat', citizenSlots: 1, yields: { faith: 3, science: 2 }, desc: '+3 Faith, +2 Science.',
  },
  {
    id: 'stupa', name: 'Stupa', cost: 190, maintenance: 2, district: 'holySite', requiresBuilding: 'temple',
    faithOnlyPurchase: true, worshipBelief: 'stupa', citizenSlots: 1, yields: { faith: 3 }, amenities: 1, desc: '+3 Faith, +1 Amenity.',
  },
  {
    id: 'darEMehr', name: 'Dar-e Mehr', cost: 190, maintenance: 2, district: 'holySite', requiresBuilding: 'temple',
    faithOnlyPurchase: true, worshipBelief: 'darEMehr', citizenSlots: 1, yields: { faith: 3 }, desc: '+3 Faith, plus +1 for each era since built or last repaired.',
  },
  {
    id: 'gurdwara', name: 'Gurdwara', cost: 190, maintenance: 2, district: 'holySite', requiresBuilding: 'temple',
    faithOnlyPurchase: true, worshipBelief: 'gurdwara', citizenSlots: 1, yields: { faith: 3, food: 2 }, housing: 1, desc: '+3 Faith and +2 Food; Gathering Storm adds +1 Housing.',
  },

  // ---------------------------------------------------------------- Encampment
  {
    id: 'stable', name: 'Stable', cost: 120, maintenance: 1, tech: 'horsebackRiding', district: 'encampment',
    yields: { production: 1 }, housing: 1, citizenSlots: 1, greatPeople: { general: 1 }, mutuallyExclusiveWith: ['barracks', 'basilikoiPaides'],
    combatXpBonus: { cavalry: 25, siege: 25 },
    desc: '+1 Production, +1 Housing, +1 Great General point. Cavalry and Siege units trained in this city gain +25% Combat Experience. Cannot coexist with a Barracks in the Encampment.',
  },
  {
    id: 'barracks', name: 'Barracks', cost: 90, maintenance: 1, tech: 'bronzeWorking', district: 'encampment',
    yields: { production: 1 }, housing: 1, citizenSlots: 1, greatPeople: { general: 1 }, mutuallyExclusiveWith: ['stable', 'ordu'],
    combatXpBonus: { melee: 25, ranged: 25 },
    desc: '+1 Production, +1 Housing, +1 Great General point. Melee and Ranged units trained in this city gain +25% Combat Experience.',
  },
  {
    id: 'basilikoiPaides', name: 'Basilikoi Paides', cost: 90, maintenance: 1, tech: 'bronzeWorking', district: 'encampment',
    yields: { production: 1 }, housing: 1, citizenSlots: 1, greatPeople: { general: 1 },
    mutuallyExclusiveWith: ['stable'], combatXpBonus: { melee: 25, ranged: 25 }, combatXpBonusUnitTypes: { hetairoi: 25 },
    uniqueTo: 'macedon', replaces: 'barracks',
    desc: 'Macedonian Barracks replacement. +1 Production, +1 Housing, +1 Great General point. Melee and ranged land units, plus Hetairoi, trained here gain +25% Combat Experience. Gain Science equal to 25% of a non-civilian unit’s Production cost when trained here. In Gathering Storm, increases Strategic Resource Stockpile capacity by 10 (Standard Speed).',
  },
  {
    id: 'armory', name: 'Armory', cost: 180, maintenance: 2, tech: 'militaryEngineering', district: 'encampment',
    requiresAnyBuilding: ['barracks', 'stable'], yields: { production: 2 }, greatPeople: { general: 1 },
    combatXpBonus: { melee: 25, ranged: 25, antiCavalry: 25, cavalry: 25, siege: 25, scout: 25 },
    desc: '+2 Production, +1 Great General point. Land units trained in this city gain +25% Combat Experience.',
  },
  {
    id: 'militaryAcademy', name: 'Military Academy', cost: 300, maintenance: 3, tech: 'militaryScience', district: 'encampment',
    requiresBuilding: 'armory', yields: { production: 3 }, greatPeople: { general: 2 },
    combatXpBonus: { melee: 25, ranged: 25, antiCavalry: 25, cavalry: 25, siege: 25, scout: 25 },
    desc: '+3 Production, +2 Great General points.',
  },

  // ---------------------------------------------------------------- Harbor
  {
    id: 'lighthouse', name: 'Lighthouse', cost: 120, maintenance: 1, tech: 'celestialNavigation', district: 'harbor',
    yields: { gold: 1 }, housing: 1, greatPeople: { admiral: 1 },
    combatXpBonus: { navalMelee: 25, navalRanged: 25, navalRaider: 25 },
    desc: '+1 Gold, +1 Housing. +1 Food on Coast tiles; +1 Housing if city is adjacent to Coast. Naval units trained here gain +25% Combat Experience.',
  },
  {
    id: 'shipyard', name: 'Shipyard', cost: 180, maintenance: 2, tech: 'massProduction', district: 'harbor',
    requiresBuilding: 'lighthouse', yields: { production: 2 }, greatPeople: { admiral: 1 }, tourismFromRockConcerts: 500,
    combatXpBonus: { navalMelee: 25, navalRanged: 25, navalRaider: 25 },
    desc: '+2 Production, +1 Great Admiral point.',
  },
  {
    id: 'seaport', name: 'Seaport', cost: 300, maintenance: 3, tech: 'electricity', district: 'harbor',
    requiresBuilding: 'shipyard', yields: { gold: 3, production: 2 },
    combatXpBonus: { navalMelee: 25, navalRanged: 25, navalRaider: 25 },
    desc: '+3 Gold, +2 Production.',
  },

  // ---------------------------------------------------------------- Commercial Hub
  {
    id: 'market', name: 'Market', cost: 120, maintenance: 1, tech: 'currency', district: 'commercialHub',
    yields: { gold: 3 }, greatPeople: { merchant: 1 }, desc: '+3 Gold, +1 Great Merchant point.',
  },
  {
    id: 'sukiennice', name: 'Sukiennice', cost: 120, maintenance: 1, tech: 'currency', district: 'commercialHub',
    uniqueTo: 'poland', replaces: 'market', yields: { gold: 3 }, yieldsByRuleset: { riseAndFall: { gold: 2 }, gatheringStorm: { gold: 2 } },
    greatPeople: { merchant: 1 }, citizenSlots: 1,
    desc: 'Polish Market replacement. Domestic Trade Routes from this city provide +4 Gold; International Trade Routes provide +2 Production.',
  },
  {
    id: 'bank', name: 'Bank', cost: 180, maintenance: 2, tech: 'banking', district: 'commercialHub',
    requiresBuilding: 'market', yields: { gold: 5 }, greatPeople: { merchant: 1 },
    desc: '+5 Gold, +1 Great Merchant point.',
  },
  {
    id: 'grandBazaar', name: 'Grand Bazaar', cost: 220, maintenance: 2, tech: 'banking', district: 'commercialHub',
    requiresBuilding: 'market', yields: { gold: 5 }, greatPeople: { merchant: 1 }, citizenSlots: 1,
    uniqueTo: 'ottomans', replaces: 'bank',
    desc: 'Ottoman Bank replacement. Provides +1 Amenity and +1 Strategic Resource per improved Strategic Resource type in this city.',
  },
  {
    id: 'stockExchange', name: 'Stock Exchange', cost: 300, maintenance: 3, tech: 'economics', district: 'commercialHub',
    requiresBuilding: 'bank', yields: { gold: 8 }, powerLoad: 3, poweredYields: { gold: 7 }, greatPeople: { merchant: 2 },
    desc: '+8 Gold, +2 Great Merchant points.',
  },

  // ---------------------------------------------------------------- Theater Square
  {
    id: 'amphitheater', name: 'Amphitheater', cost: 90, maintenance: 1, civic: 'dramaPoetry', district: 'theaterSquare',
    yields: { culture: 2 }, greatPeople: { writer: 1 }, greatWorkSlots: { writing: 2 }, tourismFromRockConcerts: 250, desc: '+2 Culture, +1 Great Writer point; 2 Writing slots.',
  },
  {
    id: 'marae', name: 'Marae', cost: 150, maintenance: 0, civic: 'dramaPoetry', district: 'theaterSquare',
    uniqueTo: 'maori', replaces: 'amphitheater', citizenSlots: 1, tourismFromRockConcerts: 250,
    desc: 'Māori Amphitheater replacement. Each city tile with a passable Feature or Natural Wonder grants +1 Culture and Faith. After Flight, each city tile with a Feature or Natural Wonder grants +1 Tourism, including Ice. Rock Band concerts gain +250 Tourism here. No Great Work slots.'
  },
  {
    id: 'artMuseum', name: 'Art Museum', cost: 180, maintenance: 2, civic: 'humanism', district: 'theaterSquare',
    requiresBuilding: 'amphitheater', mutuallyExclusiveWith: 'archaeologicalMuseum', yields: { culture: 3 }, greatPeople: { artist: 1 }, tourism: 2, greatWorkSlots: { art: 3 },
    desc: '+3 Culture, +2 Tourism, +1 Great Artist point.',
  },
  {
    id: 'archaeologicalMuseum', name: 'Archaeological Museum', cost: 290, maintenance: 2, civic: 'humanism', district: 'theaterSquare',
    requiresBuilding: 'amphitheater', mutuallyExclusiveWith: 'artMuseum', yields: { culture: 2 }, citizenSlots: 1,
    greatPeople: { writer: 1, artist: 2 }, greatWorkSlots: { artifact: 3 },
    desc: '+2 Culture, +1 Citizen slot, +1 Great Writer point, +2 Great Artist points, and 3 Artifact slots. Cannot share a Theater Square with an Art Museum.',
  },
  {
    id: 'broadcastCenter', name: 'Broadcast Center', cost: 300, maintenance: 3, tech: 'radio', district: 'theaterSquare',
    requiresBuilding: 'artMuseum', yields: { culture: 4 }, powerLoad: 3, poweredYields: { culture: 4 }, greatPeople: { artist: 1, musician: 2 }, greatWorkSlots: { music: 1 }, tourismFromRockConcerts: 750,
    desc: '+4 Culture, +1 Great Artist point, +2 Great Musician points; includes a Citizen slot and Great Work of Music slot.',
  },

  // ---------------------------------------------------------------- Industrial Zone
  {
    id: 'workshop', name: 'Workshop', cost: 90, maintenance: 1, tech: 'apprenticeship', district: 'industrialZone',
    yields: { production: 2 }, greatPeople: { engineer: 1 }, desc: '+2 Production, +1 Great Engineer point.',
  },
  {
    id: 'factory', name: 'Factory', cost: 180, maintenance: 2, tech: 'industrialization', district: 'industrialZone',
    requiresBuilding: 'workshop', yields: {}, powerLoad: 2, poweredRegionalYields: { production: 3 }, greatPeople: { engineer: 1 },
    desc: '+3 Production to City Centers within 6 tiles; powered Factories add another +3. +1 Great Engineer point.',
  },
  {
    id: 'powerPlant', requiresRuleset: 'gatheringStorm', name: 'Coal Power Plant', cost: 300, maintenance: 3, tech: 'industrialization', district: 'industrialZone',
    requiresBuilding: 'factory', mutuallyExclusiveWith: ['oilPowerPlant', 'nuclearPowerPlant'], citizenSlots: 1, yields: {}, greatPeople: { engineer: 1 },
    desc: 'Converts Coal into Power for this city and nearby cities; adds Production equal to this Industrial Zone’s current adjacency bonus. +1 Great Engineer point.',
  },
  {
    id: 'oilPowerPlant', requiresRuleset: 'gatheringStorm', name: 'Oil Power Plant', cost: 360, maintenance: 3, tech: 'electricity', district: 'industrialZone',
    requiresBuilding: 'factory', mutuallyExclusiveWith: ['powerPlant', 'nuclearPowerPlant'], citizenSlots: 1, yields: {}, greatPeople: { engineer: 1 },
    desc: 'Converts Oil into Power for this city and nearby cities; provides +3 Production to City Centers within 6 tiles of its Industrial Zone. +1 Production per Industrial Zone specialist.',
  },
  {
    id: 'nuclearPowerPlant', requiresRuleset: 'gatheringStorm', name: 'Nuclear Power Plant', cost: 480, maintenance: 3, tech: 'nuclearFission', district: 'industrialZone',
    requiresBuilding: 'factory', mutuallyExclusiveWith: ['powerPlant', 'oilPowerPlant'], citizenSlots: 1, yields: {}, greatPeople: { engineer: 1 },
    desc: 'Provides +4 Production and +3 Science to City Centers within 6 tiles of its Industrial Zone; converts Uranium into Power. +1 Production per Industrial Zone specialist.',
  },

  // ---------------------------------------------------------------- Entertainment Complex
  {
    id: 'arena', name: 'Arena', cost: 90, maintenance: 1, civic: 'gamesRecreation', district: 'entertainmentComplex',
    yields: { culture: 1 }, amenities: 2, tourismFromRockConcerts: 250, desc: '+2 Amenities, +1 Culture.',
  },
  {
    id: 'zoo', name: 'Zoo', cost: 360, maintenance: 2, civic: 'naturalHistory', district: 'entertainmentComplex',
    requiresBuilding: 'arena', amenities: 1, tourism: 1, desc: '+1 Amenity, +1 Tourism.',
  },
  {
    id: 'thermalBath', requiresRuleset: 'gatheringStorm', name: 'Thermal Bath', cost: 360, maintenance: 2, civic: 'naturalHistory', district: 'entertainmentComplex',
    requiresBuilding: 'arena', uniqueTo: 'hungary', replaces: 'zoo',
    desc: 'Hungarian Zoo replacement. City Centers within 6 tiles receive +2 Amenities and +2 Production (once per city). If this city has a Geothermal Fissure, it gains +2 Amenities and +3 Tourism.',
  },
  {
    id: 'stadium', name: 'Stadium', cost: 300, maintenance: 3, civic: 'professionalSports', district: 'entertainmentComplex',
    requiresBuilding: 'zoo', yields: { culture: 2 }, amenities: 1, powerLoad: 2, poweredAmenities: 2, tourismFromRockConcerts: 750, desc: '+1 regional Amenity within 6 tiles; +2 more when powered; Sports Media adds +1 regional Amenity. Provides +2 Tourism at 10 Population or +5 at 20 Population.',
  },
  // ---------------------------------------------------------------- Water Park
  {
    id: 'ferrisWheel', requiresRuleset: 'riseAndFall', name: 'Ferris Wheel', cost: 290, maintenance: 1, civic: 'naturalHistory', district: 'waterPark',
    yields: { culture: 3 }, tourism: 2, tourismFromRockConcerts: 250, desc: '+3 Culture, +2 Tourism and +2 regional Amenities within 9 tiles.',
  },
  {
    id: 'aquarium', requiresRuleset: 'riseAndFall', name: 'Aquarium', cost: 360, maintenance: 2, civic: 'naturalHistory', district: 'waterPark',
    requiresBuilding: 'ferrisWheel', desc: '+1 regional Amenity within 9 tiles (once per city); +1 Science on this city’s coastal resource, Shipwreck and Reef tiles.',
  },
  {
    id: 'aquaticsCenter', requiresRuleset: 'riseAndFall', name: 'Aquatics Center', cost: 480, maintenance: 3, civic: 'professionalSports', district: 'waterPark',
    requiresBuilding: 'aquarium', powerLoad: 2, poweredAmenities: 2, tourismFromRockConcerts: 750, desc: '+1 regional Amenity within 9 tiles (once per city); Powered adds +2 more.',
  },

  // ---------------------------------------------------------------- Unique buildings
  {
    id: 'electronicsFactory', name: 'Electronics Factory', cost: 330, costByRuleset: { base: 390, riseAndFall: 390, gatheringStorm: 330 }, maintenance: 2, maintenanceByRuleset: { base: 3, riseAndFall: 3, gatheringStorm: 2 }, tech: 'industrialization',
    district: 'industrialZone', requiresBuilding: 'workshop', replaces: 'factory', powerLoad: 2, citizenSlots: 1, greatPeople: { engineer: 1 },
    poweredRegionalYields: { production: 5 }, uniqueTo: 'japan',
    desc: 'Japanese Factory replacement. Gathering Storm: +3 Production to eligible City Centers within 6 tiles, with +5 more while powered. Base/Rise & Fall: +4 Production to City Centers within 6 tiles. +4 Culture in this city after Electricity; +1 Citizen slot and +1 Great Engineer point.',
  },
  {
    id: 'filmStudio', name: 'Film Studio', cost: 440, costByRuleset: { base: 580, riseAndFall: 580, gatheringStorm: 440 }, maintenance: 3, tech: 'radio', district: 'theaterSquare',
    requiresAnyBuilding: ['artMuseum', 'archaeologicalMuseum'], replaces: 'broadcastCenter', yields: { culture: 4 }, powerLoad: 3,
    yieldsByRuleset: { gatheringStorm: { culture: 2 } }, poweredYields: { culture: 4 }, citizenSlots: 1,
    greatPeople: { artist: 1, musician: 2 }, greatWorkSlots: { music: 1 }, tourismFromRockConcerts: 750, uniqueTo: 'america',
    desc: 'American Broadcast Center replacement. Base/Rise & Fall: +4 Culture. Gathering Storm: +2 Culture and +4 additional when Powered. Also +1 Citizen slot, +1 Great Artist point, +2 Great Musician points, and 1 Music Great Work slot. Doubles this city\'s Tourism pressure against civilizations that have entered the Modern Era.',
  },
  {
    id: 'tlachtli', name: 'Tlachtli', cost: 135, maintenance: 1, civic: 'gamesRecreation', district: 'entertainmentComplex',
    replaces: 'arena', amenities: 2, yields: { faith: 2, culture: 2 },
    yieldsByRuleset: { base: { culture: 1 } }, greatPeople: { general: 1 }, tourismFromRockConcerts: 250, uniqueTo: 'aztec',
    desc: 'Aztec Arena replacement. +2 Amenities, +1 Culture in Base Game (+2 in Rise & Fall/Gathering Storm), +2 Faith, +1 Great General point per turn, +1 Tourism after Conservation, and +250 Tourism from Rock Band concerts.',
  },
  {
    id: 'ordu', name: 'Ordu', cost: 120, maintenance: 1, tech: 'horsebackRiding', district: 'encampment',
    yields: { production: 1 }, housing: 1, citizenSlots: 1, greatPeople: { general: 1 },
    mutuallyExclusiveWith: 'barracks', replaces: 'stable', uniqueTo: 'mongolia',
    desc: 'Mongolian Stable replacement. +1 Production, Housing, Citizen slot and Great General point; all Cavalry-class and Siege units gain +25% Combat Experience. Light and Heavy Cavalry trained here gain +1 Movement.',
  },
  {
    id: 'madrasa', name: 'Madrasa', cost: 250, maintenance: 2, civic: 'theologyCivic', district: 'campus',
    requiresBuilding: 'library', replaces: 'university', yields: { science: 5 }, housing: 1, citizenSlots: 1, tourismFromRockConcerts: 500,
    greatPeople: { scientist: 1 }, uniqueTo: 'arabia',
    desc: 'Arabian University replacement. +5 Science, +1 Housing, +1 Citizen slot, +1 Great Scientist point, and Faith equal to this Campus\' Science adjacency bonus.',
  },
  {
    id: 'staveChurch', name: 'Stave Church', cost: 120, maintenance: 2, civic: 'theologyCivic', district: 'holySite',
    requiresBuilding: 'shrine', replaces: 'temple', yields: { faith: 4 }, housing: 1, citizenSlots: 1,
    greatPeople: { prophet: 1 }, greatWorkSlots: { relic: 1 }, uniqueTo: 'norway',
    desc: 'Norwegian unique Temple replacement. +4 Faith, +1 Housing, +1 Citizen slot, +1 Great Prophet point and a Relic slot. Holy Sites gain the standard Woods adjacency bonus; each revealed resource on a Coast tile in this city gains +1 Production.',
  },
  {
    id: 'palgum', name: 'Palgum', cost: 80, maintenance: 1, tech: 'irrigation', district: 'cityCenter',
    river: true, yields: { production: 2 }, housing: 1, uniqueTo: 'babylon', replaces: 'waterMill',
    desc: 'Babylonian Water Mill replacement unlocked at Irrigation. +2 Production, +1 Housing and +1 Food on every Freshwater tile in this city. City must be adjacent to a River.',
  },
];

export const BUILDING_BY_ID: Record<string, BuildingDef> = Object.fromEntries(BUILDINGS.map((b) => [b.id, b]));
