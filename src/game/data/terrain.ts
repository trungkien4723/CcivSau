import type { Feature, ImprovementDef, NaturalWonderDef, ResourceDef, Terrain, Yields } from '../types';

export interface TerrainDef {
  id: Terrain;
  name: string;
  yields: Partial<Yields>;
  water?: boolean;
  impassable?: boolean;
  fresh?: boolean;
}

export const TERRAINS: Record<Terrain, TerrainDef> = {
  grassland: { id: 'grassland', name: 'Grassland', yields: { food: 2 } },
  plains: { id: 'plains', name: 'Plains', yields: { food: 1, production: 1 } },
  desert: { id: 'desert', name: 'Desert', yields: {} },
  tundra: { id: 'tundra', name: 'Tundra', yields: { food: 1 } },
  snow: { id: 'snow', name: 'Snow', yields: {} },
  coast: { id: 'coast', name: 'Coast', yields: { food: 1, gold: 1 }, water: true },
  ocean: { id: 'ocean', name: 'Ocean', yields: { food: 1 }, water: true },
  lake: { id: 'lake', name: 'Lake', yields: { food: 1, gold: 1 }, water: true, fresh: true },
  mountain: { id: 'mountain', name: 'Mountain', yields: {}, impassable: true },
};

export interface FeatureDef {
  id: Feature;
  name: string;
  yields: Partial<Yields>;
  movementCost: number;
  defense: number;
  impassable?: boolean;
}

export const FEATURES: Record<Feature, FeatureDef> = {
  forest: { id: 'forest', name: 'Woods', yields: { production: 1 }, movementCost: 2, defense: 3 },
  rainforest: { id: 'rainforest', name: 'Rainforest', yields: { food: 1 }, movementCost: 2, defense: 3 },
  marsh: { id: 'marsh', name: 'Marsh', yields: { food: 1 }, movementCost: 2, defense: -2 },
  floodplains: { id: 'floodplains', name: 'Floodplains', yields: { food: 1 }, movementCost: 1, defense: 0 },
  oasis: { id: 'oasis', name: 'Oasis', yields: { food: 3, gold: 1 }, movementCost: 1, defense: 0 },
  reef: { id: 'reef', name: 'Reef', yields: { food: 1, production: 1 }, movementCost: 1, defense: 3 },
  ice: { id: 'ice', name: 'Ice', yields: {}, movementCost: 1, defense: 0, impassable: true },
};

export const RESOURCES: ResourceDef[] = [
  // Bonus resources
  { id: 'wheat', name: 'Wheat', kind: 'bonus', terrain: ['plains'], feature: ['floodplains'], yields: { food: 1 }, improvement: 'farm', icon: '🌾', frequency: 7 },
  { id: 'rice', name: 'Rice', kind: 'bonus', terrain: ['grassland'], feature: ['floodplains', 'marsh'], yields: { food: 1 }, improvement: 'farm', icon: '🌾', frequency: 6 },
  { id: 'cattle', name: 'Cattle', kind: 'bonus', terrain: ['grassland'], yields: { food: 1 }, improvement: 'pasture', icon: '🐄', frequency: 5 },
  { id: 'sheep', name: 'Sheep', kind: 'bonus', terrain: ['grassland', 'plains'], hills: true, yields: { food: 1 }, improvement: 'pasture', icon: '🐑', frequency: 5 },
  { id: 'deer', name: 'Deer', kind: 'bonus', terrain: ['tundra', 'grassland', 'plains'], feature: ['forest'], yields: { food: 1, production: 1 }, improvement: 'camp', icon: '🦌', frequency: 4 },
  { id: 'fish', name: 'Fish', kind: 'bonus', terrain: ['coast'], yields: { food: 1 }, improvement: 'fishingBoats', icon: '🐟', frequency: 7 },
  { id: 'crabs', name: 'Crabs', kind: 'bonus', terrain: ['coast'], yields: { food: 1, gold: 1 }, improvement: 'fishingBoats', icon: '🦀', frequency: 3 },
  { id: 'stone', name: 'Stone', kind: 'bonus', terrain: ['grassland', 'plains', 'desert'], hills: true, yields: { production: 1 }, improvement: 'quarry', icon: '🪨', frequency: 5 },
  { id: 'copper', name: 'Copper', kind: 'bonus', terrain: ['desert', 'plains', 'tundra'], hills: true, yields: { gold: 2 }, improvement: 'mine', icon: '🟠', frequency: 4 },
  { id: 'bananas', name: 'Bananas', kind: 'bonus', terrain: ['grassland', 'plains'], feature: ['rainforest'], yields: { food: 1 }, improvement: 'plantation', icon: '🍌', frequency: 4 },

  // Luxury resources
  { id: 'wine', name: 'Wine', kind: 'luxury', terrain: ['grassland', 'plains'], yields: { food: 1, gold: 1 }, improvement: 'plantation', amenities: 1, icon: '🍷', frequency: 5 },
  { id: 'furs', name: 'Furs', kind: 'luxury', terrain: ['tundra', 'grassland', 'plains'], feature: ['forest'], yields: { food: 1, gold: 1 }, improvement: 'camp', amenities: 1, icon: '🦊', frequency: 4 },
  { id: 'silver', name: 'Silver', kind: 'luxury', terrain: ['desert', 'tundra', 'plains'], hills: true, yields: { gold: 2 }, improvement: 'mine', amenities: 1, icon: '⚪', frequency: 4 },
  { id: 'gems', name: 'Gems', kind: 'luxury', terrain: ['grassland', 'plains', 'desert'], hills: true, feature: ['rainforest'], yields: { gold: 2 }, improvement: 'mine', amenities: 1, icon: '💎', frequency: 3 },
  { id: 'spices', name: 'Spices', kind: 'luxury', terrain: ['grassland', 'plains'], feature: ['rainforest'], yields: { food: 1, gold: 1 }, improvement: 'plantation', amenities: 1, icon: '🌶️', frequency: 3 },
  { id: 'silk', name: 'Silk', kind: 'luxury', terrain: ['grassland', 'plains'], feature: ['forest'], yields: { culture: 1, gold: 1 }, improvement: 'plantation', amenities: 1, icon: '🧵', frequency: 3 },
  { id: 'dyes', name: 'Dyes', kind: 'luxury', terrain: ['grassland', 'plains'], feature: ['rainforest'], yields: { faith: 1, gold: 1 }, improvement: 'plantation', amenities: 1, icon: '🟣', frequency: 3 },
  { id: 'incense', name: 'Incense', kind: 'luxury', terrain: ['desert', 'plains'], yields: { faith: 1, gold: 1 }, improvement: 'plantation', amenities: 1, icon: '🕯️', frequency: 3 },
  { id: 'cocoa', name: 'Cocoa', kind: 'luxury', terrain: ['grassland', 'plains'], feature: ['rainforest'], yields: { food: 1, gold: 1 }, improvement: 'plantation', amenities: 1, icon: '🍫', frequency: 3 },
  { id: 'coffee', name: 'Coffee', kind: 'luxury', terrain: ['grassland', 'plains'], hills: true, yields: { food: 1, gold: 1 }, improvement: 'plantation', amenities: 1, icon: '☕', frequency: 3 },
  { id: 'tobacco', name: 'Tobacco', kind: 'luxury', terrain: ['grassland', 'plains'], yields: { faith: 1, gold: 1 }, improvement: 'plantation', amenities: 1, icon: '🍃', frequency: 3 },
  { id: 'tea', name: 'Tea', kind: 'luxury', terrain: ['grassland', 'plains'], hills: true, yields: { science: 1, gold: 1 }, improvement: 'plantation', amenities: 1, icon: '🍵', frequency: 3 },
  { id: 'salt', name: 'Salt', kind: 'luxury', terrain: ['desert', 'plains', 'tundra'], yields: { food: 1, gold: 1 }, improvement: 'mine', amenities: 1, icon: '🧂', frequency: 3 },
  { id: 'marble', name: 'Marble', kind: 'luxury', terrain: ['grassland', 'plains'], hills: true, yields: { culture: 1, gold: 1 }, improvement: 'quarry', amenities: 1, icon: '🏛️', frequency: 3 },
  { id: 'ivory', name: 'Ivory', kind: 'luxury', terrain: ['plains', 'desert'], yields: { production: 1, gold: 1 }, improvement: 'camp', amenities: 1, icon: '🐘', frequency: 3 },
  { id: 'pearls', name: 'Pearls', kind: 'luxury', terrain: ['coast'], yields: { faith: 1, gold: 1 }, improvement: 'fishingBoats', amenities: 1, icon: '🦪', frequency: 3 },

  // Strategic resources
  { id: 'horses', name: 'Horses', kind: 'strategic', terrain: ['grassland', 'plains'], yields: { food: 1, production: 1 }, improvement: 'pasture', revealTech: 'animalHusbandry', icon: '🐎', frequency: 6 },
  { id: 'iron', name: 'Iron', kind: 'strategic', terrain: ['grassland', 'plains', 'desert', 'tundra'], hills: true, yields: { production: 1 }, improvement: 'mine', revealTech: 'bronzeWorking', icon: '⛏️', frequency: 6 },
  { id: 'niter', name: 'Niter', kind: 'strategic', terrain: ['grassland', 'plains', 'desert', 'tundra'], yields: { food: 1, production: 1 }, improvement: 'mine', revealTech: 'militaryEngineering', icon: '🧪', frequency: 5 },
  { id: 'coal', name: 'Coal', kind: 'strategic', terrain: ['grassland', 'plains', 'tundra'], hills: true, yields: { production: 2 }, improvement: 'mine', revealTech: 'industrialization', icon: '⚫', frequency: 5 },
  { id: 'oil', name: 'Oil', kind: 'strategic', terrain: ['desert', 'tundra', 'snow', 'coast'], feature: ['marsh'], yields: { production: 2 }, improvement: 'oilWell', revealTech: 'combustion', icon: '🛢️', frequency: 4 },
  { id: 'aluminum', name: 'Aluminum', kind: 'strategic', terrain: ['desert', 'plains', 'tundra'], hills: true, yields: { production: 1 }, improvement: 'mine', revealTech: 'radio', icon: '🔩', frequency: 4 },
  { id: 'uranium', name: 'Uranium', kind: 'strategic', terrain: ['desert', 'tundra', 'snow'], hills: true, yields: { production: 2 }, improvement: 'mine', revealTech: 'nuclearFission', icon: '☢️', frequency: 3 },
];

export const RESOURCE_BY_ID: Record<string, ResourceDef> = Object.fromEntries(RESOURCES.map((r) => [r.id, r]));

export const IMPROVEMENTS: ImprovementDef[] = [
  { id: 'farm', name: 'Farm', yields: { food: 1 }, terrain: ['grassland', 'plains', 'desert', 'tundra'], desc: '+1 Food. Requires flat land.' },
  { id: 'mine', name: 'Mine', tech: 'mining', yields: { production: 1 }, terrain: ['grassland', 'plains', 'desert', 'tundra', 'snow'], hills: true, desc: '+1 Production. Built on hills or mineral resources.' },
  { id: 'quarry', name: 'Quarry', tech: 'masonry', yields: { production: 1, gold: 1 }, resource: 'stone', desc: '+1 Production, +1 Gold. Built on Stone or Marble.' },
  { id: 'pasture', name: 'Pasture', tech: 'animalHusbandry', yields: { production: 1 }, resourceKind: 'bonus', desc: '+1 Production. Built on Cattle, Sheep or Horses.' },
  { id: 'camp', name: 'Camp', tech: 'animalHusbandry', yields: { gold: 1, food: 1 }, desc: '+1 Food, +1 Gold. Built on Deer, Furs or Ivory.' },
  { id: 'plantation', name: 'Plantation', tech: 'irrigation', yields: { gold: 2 }, desc: '+2 Gold. Built on plantation resources.' },
  { id: 'fishingBoats', name: 'Fishing Boats', tech: 'sailing', yields: { food: 1, gold: 1 }, desc: '+1 Food, +1 Gold. Built on sea resources.' },
  { id: 'lumberMill', name: 'Lumber Mill', tech: 'machinery', yields: { production: 1 }, feature: 'forest', desc: '+1 Production. Built in Woods.' },
  { id: 'oilWell', name: 'Oil Well', tech: 'combustion', yields: { production: 2 }, resource: 'oil', desc: '+2 Production. Built on Oil.' },
  { id: 'offshorePlatform', name: 'Offshore Platform', tech: 'combustion', yields: { production: 2, gold: 1 }, resource: 'oil', desc: '+2 Production, +1 Gold. Built on offshore Oil.' },
  // Unique improvements
  { id: 'sphinx', name: 'Sphinx', tech: 'masonry', yields: { culture: 1, faith: 1 }, terrain: ['desert'], feature: 'floodplains', uniqueTo: 'egypt', desc: '+1 Culture, +1 Faith. Egypt only.' },
  { id: 'greatWall', name: 'Great Wall', tech: 'masonry', yields: { culture: 1, gold: 1 }, terrain: ['grassland', 'plains', 'desert', 'tundra'], uniqueTo: 'china', desc: '+1 Culture, +1 Gold. China only.' },
  { id: 'chateau', name: 'Château', tech: 'castles', yields: { culture: 1, gold: 1 }, terrain: ['grassland', 'plains'], uniqueTo: 'france', desc: '+1 Culture, +1 Gold. France only.' },
  { id: 'stepwell', name: 'Stepwell', tech: 'irrigation', yields: { food: 1, faith: 1 }, terrain: ['grassland', 'plains', 'desert'], uniqueTo: 'india', desc: '+1 Food, +1 Faith. India only.' },
  { id: 'kurgan', name: 'Kurgan', tech: 'animalHusbandry', yields: { faith: 1, gold: 1 }, terrain: ['grassland', 'plains', 'tundra'], uniqueTo: 'scythia', desc: '+1 Faith, +1 Gold. Scythia only.' },
  { id: 'pairidaeza', name: 'Pairidaeza', civic: 'earlyEmpire', yields: { culture: 1, gold: 1 }, terrain: ['grassland', 'plains', 'desert'], uniqueTo: 'persia', desc: '+1 Culture, +1 Gold. Persia only.' },
];

export const IMPROVEMENT_BY_ID: Record<string, ImprovementDef> = Object.fromEntries(IMPROVEMENTS.map((i) => [i.id, i]));

export const NATURAL_WONDERS: NaturalWonderDef[] = [
  { id: 'everest', name: 'Mount Everest', terrain: ['mountain'], yields: { faith: 2 }, impassable: true, desc: 'Sacred mountain. Adjacent Holy Sites gain +2 Faith.', icon: '🏔️' },
  { id: 'kilimanjaro', name: 'Mount Kilimanjaro', terrain: ['mountain'], yields: { food: 2, faith: 1 }, impassable: true, desc: 'Fertile slopes. Adjacent tiles gain +1 Food.', icon: '🌋' },
  { id: 'barrierReef', name: 'Great Barrier Reef', terrain: ['coast'], yields: { food: 2, science: 1 }, desc: 'A living wonder. Adjacent Campus gains +2 Science.', icon: '🪸' },
  { id: 'torres', name: 'Torres del Paine', terrain: ['mountain'], yields: { production: 2, culture: 1 }, impassable: true, desc: 'Jagged peaks. Adjacent tiles gain +1 Production.', icon: '🏞️' },
  { id: 'zhangjiajie', name: 'Zhangjiajie', terrain: ['mountain'], yields: { culture: 2 }, impassable: true, desc: 'Pillars of stone. Adjacent Theater Squares gain +2 Culture.', icon: '🗻' },
  { id: 'pantanal', name: 'Pantanal', terrain: ['grassland', 'plains'], feature: 'marsh', yields: { food: 3 }, desc: 'A vast wetland. Adjacent tiles gain +1 Food.', icon: '🪷' },
  { id: 'sahara', name: 'Sahara el Beyda', terrain: ['desert'], yields: { culture: 1, faith: 1 }, desc: 'White desert. Adjacent tiles gain +1 Culture.', icon: '🏜️' },
  { id: 'uluru', name: 'Uluru', terrain: ['desert', 'plains'], yields: { faith: 2, culture: 1 }, impassable: true, desc: 'The red heart. Adjacent Holy Sites gain +2 Faith.', icon: '🪨' },
  { id: 'galapagos', name: 'Galápagos Islands', terrain: ['coast'], yields: { science: 2, food: 1 }, desc: 'A living laboratory. Adjacent Campus gains +2 Science.', icon: '🐢' },
  { id: 'tundra', name: 'Lake Baikal', terrain: ['lake', 'tundra'], yields: { faith: 2, food: 1 }, desc: 'The sacred sea. Adjacent Holy Sites gain +1 Faith.', icon: '💧' },
];

export const NATURAL_WONDER_BY_ID: Record<string, NaturalWonderDef> = Object.fromEntries(NATURAL_WONDERS.map((n) => [n.id, n]));
