import type { Feature, ImprovementDef, NaturalWonderDef, ResourceDef, Terrain, Tile, Yields } from '../types';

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
  // GS: only Desert Floodplains add Food; Grassland/Plains Floodplains use
  // the underlying flat-terrain yield.
  floodplains: { id: 'floodplains', name: 'Floodplains', yields: {}, movementCost: 1, defense: 0 },
  oasis: { id: 'oasis', name: 'Oasis', yields: { food: 3, gold: 1 }, movementCost: 1, defense: 0 },
  reef: { id: 'reef', name: 'Reef', yields: { food: 1, production: 1 }, movementCost: 1, defense: 3 },
  ice: { id: 'ice', name: 'Ice', yields: {}, movementCost: 1, defense: 0, impassable: true },
  volcanicSoil: { id: 'volcanicSoil', name: 'Volcanic Soil', yields: {}, movementCost: 1, defense: 0 },
  geothermalFissure: { id: 'geothermalFissure', name: 'Geothermal Fissure', yields: { science: 1 }, movementCost: 1, defense: -2 },
};

export const RESOURCES: ResourceDef[] = [
  // Bonus resources
  { id: 'maize', name: 'Maize', kind: 'bonus', requiresContentPack: 'mayaGranColombia', harvestTech: 'pottery', terrain: ['grassland', 'plains'], placements: [
    { terrain: ['grassland', 'plains'], featureless: true, hills: false },
    { terrain: ['grassland', 'plains'], feature: ['floodplains'], hills: false },
  ], yields: { gold: 2 }, harvestYields: { gold: 40 }, improvement: 'farm', icon: '🌽', frequency: 6 },
  { id: 'wheat', name: 'Wheat', kind: 'bonus', harvestTech: 'pottery', terrain: ['plains', 'desert'], placements: [
    { terrain: ['plains'], featureless: true, hills: false },
    { terrain: ['plains', 'desert'], feature: ['floodplains'], hills: false },
  ], feature: ['floodplains'], yields: { food: 1 }, harvestYields: { food: 20 }, improvement: 'farm', icon: '🌾', frequency: 7 },
  { id: 'rice', name: 'Rice', kind: 'bonus', harvestTech: 'pottery', terrain: ['grassland'], feature: ['floodplains', 'marsh'], yields: { food: 1 }, harvestYields: { food: 20 }, improvement: 'farm', icon: '🌾', frequency: 6 },
  { id: 'cattle', name: 'Cattle', kind: 'bonus', harvestTech: 'animalHusbandry', terrain: ['grassland'], placements: [{ terrain: ['grassland'], featureless: true, hills: false }], yields: { food: 1 }, harvestYields: { food: 20 }, improvement: 'pasture', icon: '🐄', frequency: 5 },
  { id: 'sheep', name: 'Sheep', kind: 'bonus', harvestTech: 'animalHusbandry', terrain: ['desert', 'grassland', 'plains', 'tundra'], placements: [
    { terrain: ['desert', 'grassland', 'plains', 'tundra'], featureless: true, hills: true },
  ], hills: true, yields: { food: 1 }, harvestYields: { food: 20 }, improvement: 'pasture', icon: '🐑', frequency: 4 },
  { id: 'deer', name: 'Deer', kind: 'bonus', harvestTech: 'animalHusbandry', terrain: ['tundra', 'grassland', 'plains'], placements: [
    { terrain: ['tundra'], featureless: true, hills: false },
    { terrain: ['tundra'], featureless: true, hills: true },
    { terrain: ['tundra', 'grassland', 'plains'], feature: ['forest'] },
  ], feature: ['forest'], yields: { production: 1 }, harvestYields: { production: 20 }, improvement: 'camp', icon: '🦌', frequency: 4 },
  { id: 'fish', name: 'Fish', kind: 'bonus', harvestTech: 'celestialNavigation', terrain: ['coast', 'lake'], yields: { food: 1 }, harvestYields: { food: 20 }, improvement: 'fishingBoats', icon: '🐟', frequency: 7 },
  { id: 'crabs', name: 'Crabs', kind: 'bonus', harvestTech: 'celestialNavigation', terrain: ['coast', 'lake'], yields: { gold: 2 }, harvestYields: { gold: 40 }, improvement: 'fishingBoats', icon: '🦀', frequency: 3 },
  { id: 'stone', name: 'Stone', kind: 'bonus', harvestTech: 'masonry', terrain: ['grassland'], placements: [{ terrain: ['grassland'], featureless: true, hills: false }, { terrain: ['grassland'], featureless: true, hills: true }], hills: true, yields: { production: 1 }, harvestYields: { production: 20 }, improvement: 'quarry', icon: '🪨', frequency: 5 },
  { id: 'copper', name: 'Copper', kind: 'bonus', harvestTech: 'mining', terrain: ['grassland', 'plains', 'desert', 'tundra', 'snow'], placements: [{ terrain: ['grassland', 'plains', 'desert', 'tundra', 'snow'], featureless: true, hills: true }], hills: true, yields: { gold: 2 }, harvestYields: { gold: 40 }, improvement: 'mine', icon: '🟠', frequency: 4 },
  { id: 'bananas', name: 'Bananas', kind: 'bonus', harvestTech: 'irrigation', terrain: ['grassland', 'plains'], feature: ['rainforest'], yields: { food: 1 }, harvestYields: { food: 20 }, improvement: 'plantation', icon: '🍌', frequency: 4 },

  // Luxury resources
  { id: 'amber', name: 'Amber', kind: 'luxury', requiresRuleset: 'riseAndFall', terrain: ['grassland', 'plains', 'tundra', 'coast', 'lake'], placements: [
    { terrain: ['grassland', 'plains', 'tundra'], feature: ['forest', 'rainforest'] },
    { terrain: ['coast', 'lake'], featureless: true },
  ], yields: { culture: 1 }, improvement: 'mine', alternateImprovements: ['fishingBoats'], amenities: 1, icon: '🟠', frequency: 3 },
  { id: 'citrus', name: 'Citrus', kind: 'luxury', terrain: ['grassland', 'plains'], placements: [{ terrain: ['grassland', 'plains'], featureless: true, hills: false }], yields: { food: 2 }, improvement: 'plantation', amenities: 1, icon: '🍊', frequency: 3 },
  { id: 'cotton', name: 'Cotton', kind: 'luxury', terrain: ['grassland', 'plains', 'desert'], placements: [
    { terrain: ['grassland', 'plains'], featureless: true, hills: false },
    { terrain: ['grassland', 'plains', 'desert'], feature: ['floodplains'], hills: false },
  ], yields: { gold: 3 }, improvement: 'plantation', amenities: 1, icon: '🧶', frequency: 3 },
  { id: 'diamonds', name: 'Diamonds', kind: 'luxury', terrain: ['grassland', 'plains', 'desert', 'tundra'], placements: [
    { terrain: ['grassland', 'plains', 'desert', 'tundra'], featureless: true, hills: true },
    { terrain: ['grassland', 'plains', 'desert'], feature: ['rainforest'] },
  ], yields: { gold: 3 }, improvement: 'mine', amenities: 1, icon: '💎', frequency: 3 },
  { id: 'gypsum', name: 'Gypsum', kind: 'luxury', terrain: ['plains', 'desert', 'tundra'], placements: [
    { terrain: ['plains'], featureless: true, hills: false },
    { terrain: ['plains', 'desert', 'tundra'], featureless: true, hills: true },
  ], yields: { production: 1, gold: 1 }, improvement: 'quarry', amenities: 1, icon: '🧴', frequency: 3 },
  { id: 'honey', name: 'Honey', kind: 'luxury', requiresContentPack: 'mayaGranColombia', terrain: ['grassland', 'plains'], placements: [{ terrain: ['grassland', 'plains'], featureless: true, hills: false }], yields: { food: 2 }, improvement: 'camp', amenities: 1, icon: '🍯', frequency: 3 },
  { id: 'jade', name: 'Jade', kind: 'luxury', terrain: ['grassland', 'plains', 'tundra'], placements: [{ terrain: ['grassland', 'plains', 'tundra'], featureless: true, hills: false }], yields: { culture: 1 }, improvement: 'mine', amenities: 1, icon: '🟩', frequency: 3 },
  { id: 'mercury', name: 'Mercury', kind: 'luxury', terrain: ['plains'], placements: [{ terrain: ['plains'], featureless: true, hills: false }], yields: { science: 1 }, improvement: 'mine', amenities: 1, icon: '⚗️', frequency: 3 },
  { id: 'olives', name: 'Olives', kind: 'luxury', requiresRuleset: 'riseAndFall', terrain: ['grassland'], placements: [{ terrain: ['grassland'], featureless: true, hills: false }], yields: { production: 1, gold: 1 }, improvement: 'plantation', amenities: 1, icon: '🫒', frequency: 3 },
  { id: 'sugar', name: 'Sugar', kind: 'luxury', terrain: ['grassland', 'plains', 'desert'], placements: [
    { terrain: ['grassland', 'plains', 'desert'], feature: ['floodplains'], hills: false },
    { terrain: ['grassland'], feature: ['marsh'], hills: false },
  ], yields: { food: 2 }, improvement: 'plantation', amenities: 1, icon: '🍬', frequency: 3 },
  { id: 'truffles', name: 'Truffles', kind: 'luxury', terrain: ['grassland', 'plains', 'tundra'], placements: [
    { terrain: ['grassland', 'plains'], feature: ['marsh', 'forest', 'rainforest'] },
    { terrain: ['tundra'], feature: ['forest'] },
  ], yields: { gold: 3 }, improvement: 'camp', amenities: 1, icon: '🍄', frequency: 3 },
  { id: 'turtles', name: 'Turtles', kind: 'luxury', requiresRuleset: 'riseAndFall', terrain: ['coast'], placements: [{ terrain: ['coast'], feature: ['reef'] }], yields: { science: 1 }, improvement: 'fishingBoats', amenities: 1, icon: '🐢', frequency: 2 },
  { id: 'whales', name: 'Whales', kind: 'luxury', terrain: ['coast'], placements: [{ terrain: ['coast'], featureless: true }], yields: { production: 1, gold: 1 }, improvement: 'fishingBoats', amenities: 1, icon: '🐋', frequency: 2 },
  { id: 'wine', name: 'Wine', kind: 'luxury', terrain: ['grassland', 'plains'], placements: [
    { terrain: ['grassland', 'plains'], featureless: true, hills: false },
    { terrain: ['grassland', 'plains', 'tundra'], feature: ['forest'] },
  ], yields: { food: 1, gold: 1 }, improvement: 'plantation', amenities: 1, icon: '🍷', frequency: 5 },
  { id: 'furs', name: 'Furs', kind: 'luxury', terrain: ['tundra', 'grassland', 'plains'], placements: [
    { terrain: ['tundra'], featureless: true, hills: false },
    { terrain: ['grassland', 'plains', 'tundra'], feature: ['forest'] },
  ], feature: ['forest'], yields: { food: 1, gold: 1 }, improvement: 'camp', amenities: 1, icon: '🦊', frequency: 4 },
  { id: 'silver', name: 'Silver', kind: 'luxury', terrain: ['desert', 'tundra'], placements: [
    { terrain: ['desert', 'tundra'], featureless: true, hills: false },
    { terrain: ['desert', 'tundra'], featureless: true, hills: true },
  ], hills: true, yields: { gold: 3 }, improvement: 'mine', amenities: 1, icon: '⚪', frequency: 4 },
  { id: 'spices', name: 'Spices', kind: 'luxury', terrain: ['grassland', 'plains', 'tundra'], placements: [{ terrain: ['grassland', 'plains', 'tundra'], feature: ['rainforest', 'forest'] }], feature: ['rainforest'], yields: { food: 2 }, improvement: 'plantation', amenities: 1, icon: '🌶️', frequency: 3 },
  { id: 'silk', name: 'Silk', kind: 'luxury', terrain: ['grassland', 'plains', 'tundra'], placements: [{ terrain: ['grassland', 'plains', 'tundra'], feature: ['forest'] }], feature: ['forest'], yields: { culture: 1 }, improvement: 'plantation', amenities: 1, icon: '🧵', frequency: 3 },
  { id: 'dyes', name: 'Dyes', kind: 'luxury', terrain: ['grassland', 'plains', 'tundra'], placements: [{ terrain: ['grassland', 'plains', 'tundra'], feature: ['rainforest', 'forest'] }], feature: ['rainforest'], yields: { faith: 1 }, improvement: 'plantation', amenities: 1, icon: '🟣', frequency: 3 },
  { id: 'incense', name: 'Incense', kind: 'luxury', terrain: ['desert', 'plains'], placements: [{ terrain: ['desert', 'plains'], featureless: true, hills: false }], yields: { faith: 1 }, improvement: 'plantation', amenities: 1, icon: '🕯️', frequency: 3 },
  { id: 'cocoa', name: 'Cocoa', kind: 'luxury', terrain: ['grassland', 'plains'], placements: [{ terrain: ['grassland', 'plains'], feature: ['rainforest'] }], feature: ['rainforest'], yields: { gold: 3 }, improvement: 'plantation', amenities: 1, icon: '🍫', frequency: 3 },
  { id: 'coffee', name: 'Coffee', kind: 'luxury', terrain: ['grassland', 'plains'], placements: [
    { terrain: ['grassland'], featureless: true, hills: false },
    { terrain: ['grassland', 'plains'], feature: ['rainforest'] },
  ], yields: { culture: 1 }, improvement: 'plantation', amenities: 1, icon: '☕', frequency: 3 },
  { id: 'tobacco', name: 'Tobacco', kind: 'luxury', terrain: ['grassland', 'plains'], placements: [{ terrain: ['grassland', 'plains'], featureless: true, hills: false }, { terrain: ['grassland', 'plains'], feature: ['forest', 'rainforest'] }], yields: { faith: 1 }, improvement: 'plantation', amenities: 1, icon: '🍃', frequency: 3 },
  { id: 'tea', name: 'Tea', kind: 'luxury', terrain: ['grassland', 'plains'], placements: [{ terrain: ['grassland'], featureless: true, hills: false }, { terrain: ['grassland'], featureless: true, hills: true }], hills: true, yields: { science: 1 }, improvement: 'plantation', amenities: 1, icon: '🍵', frequency: 3 },
  { id: 'salt', name: 'Salt', kind: 'luxury', terrain: ['desert', 'plains', 'tundra'], placements: [{ terrain: ['desert', 'plains', 'tundra'], featureless: true, hills: false }], yields: { food: 1, gold: 1 }, improvement: 'mine', amenities: 1, icon: '🧂', frequency: 3 },
  { id: 'marble', name: 'Marble', kind: 'luxury', terrain: ['grassland', 'plains'], placements: [{ terrain: ['grassland'], featureless: true, hills: false }, { terrain: ['grassland', 'plains'], featureless: true, hills: true }], hills: true, yields: { culture: 1 }, improvement: 'quarry', amenities: 1, icon: '🏛️', frequency: 3 },
  { id: 'ivory', name: 'Ivory', kind: 'luxury', terrain: ['plains', 'desert'], placements: [{ terrain: ['plains', 'desert'], featureless: true, hills: false }, { terrain: ['plains'], feature: ['forest', 'rainforest'] }], yields: { production: 1, gold: 1 }, improvement: 'camp', amenities: 1, icon: '🐘', frequency: 3 },
  { id: 'pearls', name: 'Pearls', kind: 'luxury', terrain: ['coast', 'lake'], yields: { faith: 1 }, improvement: 'fishingBoats', amenities: 1, icon: '🦪', frequency: 3 },
  // Great Merchant Luxuries are permanent stockpile resources, not map resources.
  { id: 'cosmetics', name: 'Cosmetics', kind: 'luxury', requiresRuleset: 'riseAndFall', offMap: true, terrain: [], amenities: 1, amenityCityCount: 4, montezumaAmenityCityBonus: 2, montezumaAttackBonus: true, icon: '💄' },
  { id: 'jeans', name: 'Jeans', kind: 'luxury', requiresRuleset: 'riseAndFall', offMap: true, terrain: [], amenities: 1, amenityCityCount: 4, montezumaAmenityCityBonus: 2, montezumaAttackBonus: true, icon: '👖' },
  { id: 'toys', name: 'Toys', kind: 'luxury', requiresRuleset: 'riseAndFall', offMap: true, terrain: [], amenities: 1, amenityCityCount: 4, montezumaAmenityCityBonus: 2, montezumaAttackBonus: true, icon: '🧸' },
  { id: 'perfume', name: 'Perfume', kind: 'luxury', requiresRuleset: 'gatheringStorm', offMap: true, terrain: [], amenities: 1, amenityCityCount: 6, montezumaAmenityCityBonus: 2, montezumaAttackBonus: true, icon: '🌸' },

  // Strategic resources
  { id: 'horses', name: 'Horses', kind: 'strategic', terrain: ['grassland', 'plains'], placements: [{ terrain: ['grassland', 'plains'], featureless: true, hills: false }], yields: { food: 1, production: 1 }, improvement: 'pasture', revealTech: 'animalHusbandry', revealTechByRuleset: { base: null, riseAndFall: null, gatheringStorm: 'animalHusbandry' }, icon: '🐎', frequency: 11, frequencyByRuleset: { gatheringStorm: 12 } },
  { id: 'iron', name: 'Iron', kind: 'strategic', terrain: ['grassland', 'plains', 'desert', 'tundra'], placements: [{ terrain: ['grassland', 'plains', 'desert', 'tundra'], featureless: true, hills: true }], hills: true, yields: { science: 1 }, improvement: 'mine', revealTech: 'bronzeWorking', icon: '⛏️', frequency: 10, frequencyByRuleset: { gatheringStorm: 12 } },
  { id: 'niter', name: 'Niter', kind: 'strategic', terrain: ['grassland', 'plains', 'desert', 'tundra'], placements: [
    { terrain: ['desert', 'grassland', 'plains', 'tundra'], featureless: true, hills: false },
    { terrain: ['grassland', 'plains'], feature: ['floodplains'], hills: false },
    { terrain: ['desert'], feature: ['floodplains'], hills: false },
  ], yields: { food: 1, production: 1 }, improvement: 'mine', revealTech: 'militaryEngineering', icon: '🧪', frequency: 10 },
  { id: 'coal', name: 'Coal', kind: 'strategic', terrain: ['grassland', 'plains', 'tundra'], placements: [
    { terrain: ['grassland', 'plains'], featureless: true, hills: true },
    { terrain: ['grassland', 'plains'], feature: ['forest'], hills: true },
  ], yields: { production: 2 }, improvement: 'mine', revealTech: 'industrialization', extractionRate: 3, icon: '⚫', frequency: 10 },
  { id: 'oil', name: 'Oil', kind: 'strategic', terrain: ['desert', 'grassland', 'tundra', 'snow', 'coast', 'lake'], placements: [
    { terrain: ['desert'], featureless: true, hills: false },
    { terrain: ['desert'], feature: ['floodplains'], hills: false },
    { terrain: ['grassland'], feature: ['marsh'], hills: false },
    { terrain: ['tundra', 'snow'], featureless: true, hills: false },
    { terrain: ['coast', 'lake'], featureless: true },
  ], yields: { production: 3 }, improvement: 'oilWell', revealTech: 'steel', revealTechByRuleset: { gatheringStorm: 'refining' }, extractionRate: 3, icon: '🛢️', frequency: 10, frequencyByRuleset: { gatheringStorm: 5 }, seaFrequency: 8 },
  { id: 'aluminum', name: 'Aluminum', kind: 'strategic', terrain: ['desert', 'plains', 'grassland'], placements: [
    { terrain: ['desert'], featureless: true, hills: false },
    { terrain: ['desert'], featureless: true, hills: true },
    { terrain: ['plains'], featureless: true, hills: false },
    { terrain: ['grassland', 'plains'], feature: ['rainforest'] },
  ], yields: { science: 1 }, improvement: 'mine', revealTech: 'radio', extractionRate: 2, icon: '🔩', frequency: 7, frequencyByRuleset: { gatheringStorm: 10 } },
  { id: 'uranium', name: 'Uranium', kind: 'strategic', terrain: ['desert', 'grassland', 'plains', 'tundra', 'snow'], placements: [
    { terrain: ['desert', 'grassland', 'plains', 'tundra', 'snow'], featureless: true, hills: false },
    { terrain: ['desert', 'grassland', 'plains', 'tundra', 'snow'], featureless: true, hills: true },
    { terrain: ['grassland', 'plains', 'tundra'], feature: ['forest'] },
    { terrain: ['grassland', 'plains'], feature: ['rainforest'] },
  ], yields: { production: 2 }, improvement: 'mine', revealTech: 'combinedArms', extractionRate: 3, icon: '☢️', frequency: 5, frequencyByRuleset: { gatheringStorm: 10 } },
];

export const RESOURCE_BY_ID: Record<string, ResourceDef> = Object.fromEntries(RESOURCES.map((r) => [r.id, r]));

export function resourceImprovementForTile(resource: ResourceDef, tile: Tile): string | undefined {
  if (resource.id === 'amber') {
    return tile.terrain === 'coast' || tile.terrain === 'lake' || tile.terrain === 'ocean'
      ? 'fishingBoats'
      : 'mine';
  }
  if (resource.id === 'oil') {
    return tile.terrain === 'coast' || tile.terrain === 'lake' || tile.terrain === 'ocean'
      ? 'offshorePlatform'
      : 'oilWell';
  }
  return resource.improvement;
}

export const IMPROVEMENTS: ImprovementDef[] = [
  { id: 'farm', name: 'Farm', pillageHeal: 50, yields: { food: 1 }, terrain: ['grassland', 'plains', 'desert'], desc: '+1 Food. Built on Grassland, Plains, eligible Floodplains or farm resources; Civil Engineering allows Grassland and Plains Hills.' },
  { id: 'mine', name: 'Mine', pillageYield: { gold: 50 }, tech: 'mining', yields: { production: 1 }, terrain: ['grassland', 'plains', 'desert', 'tundra', 'snow'], hills: true, desc: '+1 Production. Built on hills or mineral resources.' },
  { id: 'quarry', name: 'Quarry', pillageYield: { faith: 25 }, tech: 'mining', yields: { production: 1 }, desc: 'Unlocked by Mining. Base/Rise & Fall: +1 Gold after Banking and +1 Production after Rocketry. Gathering Storm: +1 Production after Gunpowder, Rocketry, and Predictive Systems; no Banking Gold. Built on a valid Quarry resource.' },
  { id: 'pasture', name: 'Pasture', pillageYield: { faith: 25 }, tech: 'animalHusbandry', yields: { production: 1 }, resourceKind: 'bonus', desc: '+1 Production. Built on Cattle, Sheep or Horses.' },
  { id: 'camp', name: 'Camp', pillageYield: { faith: 25 }, tech: 'animalHusbandry', yields: { gold: 2 }, desc: '+2 Gold. Built on eligible Camp resources.' },
  { id: 'plantation', name: 'Plantation', pillageYield: { faith: 25 }, tech: 'irrigation', yields: { gold: 2 }, desc: '+2 Gold; +1 Food after Feudalism and another +1 Food after Scientific Theory; +2 Gold after Globalization. Built on eligible Plantation resources.' },
  { id: 'fishingBoats', name: 'Fishing Boats', pillageHeal: 50, tech: 'sailing', yields: { food: 1 }, desc: '+1 Food, +0.5 Housing. Cartography adds +2 Gold, Plastics +1 Food, and Colonialism +1 Production.' },
  { id: 'fishery', requiresRuleset: 'gatheringStorm', name: 'Fishery', pillageHeal: 50, yields: { food: 1 }, terrain: ['coast', 'lake'], desc: '+1 Food, +0.5 Housing and +1 Food for each adjacent Sea resource. +1 Production while Liang is established in this city.' },
  { id: 'cityPark', requiresRuleset: 'riseAndFall', name: 'City Park', pillageHeal: 50, yields: { culture: 1 }, terrain: ['grassland', 'plains', 'desert', 'tundra', 'snow'], desc: '+2 Appeal to adjacent tiles, +1 Culture and +1 Amenity if adjacent to a River, Lake or Coast. +3 Culture while Liang is established in this city.' },
  { id: 'lumberMill', name: 'Lumber Mill', pillageYield: { gold: 50 }, tech: 'machinery', techByRuleset: { gatheringStorm: 'construction' }, civicByRuleset: { gatheringStorm: 'mercantilism' }, yields: { production: 1 }, desc: 'Base/Rise & Fall: +1 Production, +1 beside a River, +1 with Steel; requires Machinery and Woods. Gathering Storm: +2 Production, +1 with Steel, +1 with Cybernetics; requires Construction, and Mercantilism allows Rainforest placement. No River bonus in Gathering Storm.' },
  { id: 'oilWell', name: 'Oil Well', pillageYield: { gold: 50 }, tech: 'refining', yields: { production: 2 }, resource: 'oil', desc: '+2 Production. Built on Oil.' },
  { id: 'offshorePlatform', name: 'Offshore Platform', pillageYield: { gold: 50 }, tech: 'plastics', yields: { production: 2, gold: 1 }, resource: 'oil', desc: '+2 Production, +1 Gold. Built on offshore Oil.' },
  { id: 'fort', name: 'Fort', tech: 'siegeTactics', desc: 'Military Engineer improvement; Roman Legions can build it earlier. The occupying unit receives +4 Defense Strength and 2 turns of fortification.' },
  { id: 'airstrip', name: 'Airstrip', tech: 'flight', desc: 'Military Engineer improvement on flat land. Can base up to 3 aircraft and reduces Appeal of adjacent tiles by 1.' },
  { id: 'mountainTunnel', requiresRuleset: 'gatheringStorm', name: 'Mountain Tunnel', tech: 'chemistry', terrain: ['mountain'], pillageable: false, removable: false, desc: 'Built on an adjacent Mountain by a Military Engineer after Chemistry. Land units can move between this and another Mountain Tunnel or Qhapaq Ñan controlled by the same civilization on the same mountain range for 2 Movement. Each portal traversed by an international Trade Route grants 15 transportation-efficiency points, up to +100% of destination-district Gold. Cannot be pillaged or removed.' },
  { id: 'seastead', requiresRuleset: 'gatheringStorm', name: 'Seastead', pillageHeal: 50, tech: 'seasteads', yields: { food: 2 }, terrain: ['coast', 'lake', 'ocean'], desc: '+2 Food, +2 Housing, +1 Production per adjacent Fishing Boat, and +1 Culture/Tourism per adjacent Reef. Cannot be adjacent to another Seastead.' },
  { id: 'geothermalPlant', requiresRuleset: 'gatheringStorm', name: 'Geothermal Plant', pillageYield: { gold: 50 }, tech: 'syntheticMaterials', feature: 'geothermalFissure', powerOutput: 4, yields: { production: 2, science: 1 }, desc: '+2 Production, +1 Science, and 4 Power. Must be built on a Geothermal Fissure.' },
  { id: 'solarFarm', requiresRuleset: 'gatheringStorm', name: 'Solar Farm', pillageYield: { gold: 50 }, tech: 'satellites', terrain: ['grassland', 'plains', 'desert', 'tundra'], flat: true, powerOutput: 2, yields: { production: 1, gold: 1 }, desc: '+1 Production, +1 Gold and 2 Power. Must be built on flat Grassland, Plains, Desert or Tundra.' },
  { id: 'windFarm', requiresRuleset: 'gatheringStorm', name: 'Wind Farm', pillageYield: { gold: 50 }, tech: 'composites', terrain: ['grassland', 'plains', 'desert', 'tundra', 'snow'], hills: true, powerOutput: 2, yields: { production: 1, gold: 2 }, desc: '+1 Production, +2 Gold and 2 Power. Must be built on Hills.' },
  { id: 'offshoreWindFarm', requiresRuleset: 'gatheringStorm', name: 'Offshore Wind Farm', pillageYield: { gold: 50 }, tech: 'predictiveSystems', terrain: ['coast', 'lake'], powerOutput: 2, yields: { production: 2, gold: 1 }, desc: '+2 Production, +1 Gold and 2 Power. Must be built on Coast or Lake.' },
  // Unique improvements
  { id: 'mekewap', name: 'Mekewap', pillageHeal: 50, tech: 'pottery', yields: { production: 1 }, housing: 1, uniqueTo: 'cree', desc: '+1 Production and +1 Housing. Civil Service adds +1 Production and +1 Housing. +1 Gold when adjacent to a Luxury resource, and +2 additional Gold per adjacent Luxury resource with Cartography. +1 Food per 2 adjacent Bonus resources, or +1 per adjacent Bonus resource after Conservation. Must be adjacent to a Bonus or Luxury resource; cannot be adjacent to another Mekewap.' },
  { id: 'kampung', name: 'Kampung', pillageHeal: 50, tech: 'shipbuilding', yields: { production: 1 }, housing: 1, terrain: ['coast', 'lake'], uniqueTo: 'indonesia', desc: '+1 Production and +1 Housing. +1 Housing with Mass Production, +1 Production with Civil Engineering, and +1 Food per adjacent Fishing Boat. After Flight, provides Tourism equal to its Food. Build on Coast or Lake adjacent to a sea resource.' },
  { id: 'hacienda', name: 'Hacienda', pillageHeal: 50, civic: 'mercantilism', yields: { gold: 2, production: 1 }, housing: 0.5, terrain: ['grassland', 'plains'], uniqueTo: 'granColombia', desc: '+2 Gold, +1 Production and +0.5 Housing. Built on Grassland/Plains, flat or Hills. +1 Food per 2 adjacent Plantations (per Plantation after Replaceable Parts). Plantations and Haciendas gain +1 Production per 2 adjacent Haciendas (per Hacienda after Rapid Deployment).' },
  { id: 'polder', name: 'Polder', pillageYield: { faith: 25 }, civic: 'guilds', yields: { food: 1, production: 1 }, housing: 0.5, terrain: ['coast', 'lake'], uniqueTo: 'netherlands', movementCost: 3, desc: '+1 Food, +1 Production and +0.5 Housing. Requires Coast or Lake adjacent to at least 3 passable land tiles. +1 Food per adjacent Polder; after Replaceable Parts, adjacent Polders also grant +1 Production and +2 Food. Civil Engineering grants +4 Gold.' },
  { id: 'golfCourse', name: 'Golf Course', pillageHeal: 50, civic: 'reformedChurch', yields: { gold: 2 }, amenities: 1, appeal: 1,
    terrain: ['grassland', 'plains', 'tundra', 'snow'], uniqueTo: 'scotland', desc: '+2 Gold, +1 Amenity (+2 in Gathering Storm) and +1 Appeal. Woods and Rainforest are valid after Mercantilism. After Professional Sports, provides +1 Housing. After Flight, Tourism equals its Culture. Adjacent City Centers and Entertainment Complexes provide +1 Culture each.' },
  { id: 'openAirMuseum', name: 'Open-Air Museum', pillageYield: { faith: 25 }, civic: 'nationalism', yields: {}, loyaltyPerTurn: 2,
    terrain: ['grassland', 'plains', 'desert', 'tundra', 'snow'], uniqueTo: 'sweden',
    desc: '+2 Loyalty per turn in this city. +2 Culture and +2 Tourism for each terrain type (Snow, Tundra, Desert, Plains, Grassland) in which Sweden has founded a city. One per city; tiles cannot be swapped.' },
  { id: 'chemamull', name: 'Chemamüll', pillageYield: { faith: 25 }, civic: 'craftsmanship', yields: { production: 1 }, terrain: ['grassland', 'plains', 'desert', 'tundra', 'snow'], uniqueTo: 'mapuche', desc: '+1 Production and Culture equal to 75% of tile Appeal. Requires at least Breathtaking Appeal; may also be placed on Volcanic Soil. After Flight, Tourism equals its Culture output.' },
  { id: 'rockHewnChurch', name: 'Rock-Hewn Church', pillageYield: { faith: 25 }, pillageableByUnits: false, civic: 'dramaPoetry', yields: { faith: 1 }, appeal: 1,
    terrain: ['grassland', 'plains', 'desert', 'tundra', 'snow'], hills: true, uniqueTo: 'ethiopia', desc: '+1 Faith and +1 Faith for each adjacent Mountain or Hills tile. +1 Appeal; gains Tourism from Faith after Flight. Built on Hills or Volcanic Soil.' },
  { id: 'pa', name: 'Pā', yields: {}, hills: true, uniqueTo: 'maori', desc: 'Māori Toa improvement on featureless Hills in friendly or neutral territory. Occupying unit gains +4 Defense Strength and 2 turns of fortification. Māori units heal here even after moving or attacking.' },
  { id: 'feitoria', name: 'Feitoria', pillageable: false, removable: false, yields: { gold: 4, production: 1 }, terrain: ['coast', 'lake'], uniqueTo: 'portugal', desc: '+4 Gold and +1 Production. Portuguese Trade Routes to this city gain +4 Gold and +1 Production. Built by a Nau on Coast or Lake in foreign territory beside Bonus or Luxury resources; cannot be pillaged or removed.' },
  { id: 'outbackStation', name: 'Outback Station', pillageHeal: 50, civic: 'guilds', yields: { food: 1, production: 1 }, housing: 0.5, terrain: ['desert', 'grassland', 'plains'], uniqueTo: 'australia', desc: '+1 Food, +1 Production, +0.5 Housing; +1 Food per adjacent Pasture; Steam Power adds +1 Production per 2 adjacent Outback Stations and +1 Production to each adjacent Pasture; Rapid Deployment adds +1 Food per 2 adjacent Outback Stations. Buildable on Desert (including Hills), Grassland or Plains.' },
  { id: 'mission', name: 'Mission', pillageYield: { faith: 25 }, tech: 'education', yields: { faith: 2 }, terrain: ['grassland', 'plains', 'desert', 'tundra', 'snow'], uniqueTo: 'spain', desc: '+2 Faith; +2 Science after Cultural Heritage; +1 Science per adjacent Campus and Holy Site. On a continent other than Spain’s original Capital, also provides +2 Faith, +1 Production and +1 Food. Grants +2 Loyalty per turn when adjacent to its City Center on another continent.' },
  { id: 'ziggurat', name: 'Ziggurat', pillageYield: { gold: 50 }, yields: { science: 2 }, terrain: ['grassland', 'plains', 'desert', 'tundra', 'snow'], flat: true, uniqueTo: 'sumeria', desc: '+2 Science; +1 Culture if adjacent to a River, and +1 additional Culture after Natural History. Cannot be built on Hills.' },
  { id: 'sphinx', name: 'Sphinx', pillageYield: { faith: 25 }, civic: 'craftsmanship', yields: { culture: 1, faith: 1 }, terrain: ['grassland', 'plains', 'desert', 'tundra', 'snow'], uniqueTo: 'egypt', desc: '+1 Culture, +1 Faith; +2 Appeal in Gathering Storm (+1 in Base/Rise & Fall); +1 Culture on Floodplains and after Natural History; +2 Faith adjacent to a Wonder. Cannot be adjacent to another Sphinx. Base/Rise & Fall: all land terrains; Gathering Storm: cannot be built on Snow or Tundra.' },
  { id: 'greatWall', name: 'Great Wall', pillageYield: { gold: 50 }, tech: 'masonry', yields: {}, terrain: ['grassland', 'plains', 'desert', 'tundra', 'snow'], uniqueTo: 'china', desc: 'Provides a defensive bonus. Base Game/Rise & Fall: no base yield; +1 Gold per adjacent Great Wall after Masonry and +1 Culture per adjacent Great Wall after Castles. Gathering Storm: +2 Gold on the segment itself, +2 Gold per adjacent Great Wall, and +2 Culture per adjacent Great Wall after Castles. Must form a line along your border.' },
  { id: 'chateau', name: 'Château', pillageYield: { faith: 25 }, civic: 'humanism', yields: { culture: 2, gold: 1 }, terrain: ['grassland', 'plains', 'desert', 'tundra', 'snow'], uniqueTo: 'france', desc: '+2 Culture, +1 Gold; provides +1 Appeal to adjacent tiles; +1 Culture per adjacent Wonder (+2 after Flight), +2 Gold per adjacent River tile. Must be adjacent to a Bonus or Luxury resource and cannot be adjacent to another Château.' },
  { id: 'nubianPyramid', name: 'Nubian Pyramid', pillageYield: { faith: 25 }, tech: 'masonry', yields: { food: 2, faith: 2 }, terrain: ['desert'], uniqueTo: 'nubia', desc: '+2 Food, +2 Faith; +1 Food if adjacent to a City Center; +1 of the appropriate yield for each adjacent Campus, Commercial Hub, Harbor, Holy Site, Industrial Zone or Theater Square. Buildable on Desert, Desert Hills and Desert Floodplains.' },
  { id: 'stepwell', name: 'Stepwell', pillageHeal: 50, tech: 'irrigation', yields: { food: 1 }, terrain: ['grassland', 'plains', 'desert', 'tundra', 'snow'], uniqueTo: 'india', desc: '+1 Food, +1 Housing; +1 Faith adjacent to a Holy Site, +1 Food adjacent to a Farm, +1 Faith at Feudalism, +1 Food at Professional Sports, and +1 Housing at Sanitation. Prevents Drought food loss. Built on featureless land; cannot be built on Hills or adjacent to another Stepwell.' },
  { id: 'kurgan', name: 'Kurgan', pillageYield: { faith: 25 }, tech: 'animalHusbandry', yields: { faith: 1, gold: 3 }, terrain: ['grassland', 'plains', 'desert', 'tundra', 'snow'], uniqueTo: 'scythia', desc: '+1 Faith, +3 Gold, +1 Faith per adjacent Pasture (+2 after Stirrups), and Tourism equal to its Faith after Flight. Cannot be built on Hills or adjacent to another Kurgan.' },
  { id: 'pairidaeza', name: 'Pairidaeza', pillageYield: { faith: 25 }, civic: 'earlyEmpire', yields: { culture: 1, gold: 2 }, appeal: 1, terrain: ['grassland', 'plains', 'desert'], uniqueTo: 'persia', desc: '+1 Culture, +2 Gold; provides +1 Appeal to adjacent tiles; +1 Culture per adjacent Holy Site/Theater Square and +1 Gold per adjacent Commercial Hub/City Center; +1 Culture after Diplomatic Service. Cannot be built on Tundra/Snow or adjacent to another Pairidaeza.' },
  { id: 'batey', name: 'Batey', pillageYield: { faith: 25 }, yields: { culture: 1 }, terrain: ['grassland', 'plains', 'desert', 'tundra', 'snow'], desc: '+1 Culture, plus Culture for adjacent Bonus resources and Entertainment Complexes (doubled with Exploration); after Flight, provides 100% additional Tourism from its Culture.' },
  { id: 'cahokiaMound', name: 'Cahokia Mound', pillageHeal: 50, yields: { gold: 3 }, terrain: ['grassland', 'plains', 'desert', 'tundra'], desc: '+3 Gold, +1 Housing (+1 with Cultural Heritage), +1 Amenity from the first in its city and a second after Natural History; Feudalism adds +1 Food per 2 adjacent districts, Replaceable Parts per adjacent district.' },
  { id: 'monastery', name: 'Monastery', pillageYield: { faith: 25 }, yields: { faith: 2 }, terrain: ['grassland', 'plains', 'desert', 'tundra', 'snow'], desc: '+2 Faith, +1 Faith per 2 adjacent districts, +1 Housing (+1 with Colonialism); a resting friendly Missionary heals an additional 15 HP here. Cannot be built adjacent to another Monastery.' },
  { id: 'colossalHead', name: 'Colossal Head', pillageYield: { faith: 25 }, yields: { faith: 2 }, terrain: ['grassland', 'plains', 'desert', 'tundra'], desc: '+2 Faith, +1 Faith per 2 adjacent Woods and separately per 2 adjacent Rainforest tiles (each tile grants +1 Faith after Humanism), +1 Culture with Humanism, and Tourism equal to Faith after Flight. Cannot be built on Snow.' },
  { id: 'nazcaLine', name: 'Nazca Line', pillageYield: { faith: 25 }, terrain: ['desert'], desc: '+1 Faith to adjacent tiles, +1 additional Faith to adjacent resource tiles, +1 Food to adjacent Desert after Civil Service, +1 Production to adjacent flat tiles after Mass Production. +1 Appeal. This tile cannot be worked.' },
  { id: 'tradingDome', name: 'Trading Dome', pillageYield: { gold: 50 }, yields: { gold: 2 }, desc: '+2 Gold, +1 Gold for each adjacent Luxury resource; each Dome in an origin city adds +1 Gold to its outgoing international Trade Routes. Cannot be built adjacent to another Trading Dome.' },
  { id: 'moai', name: 'Moai', pillageYield: { faith: 25 }, yields: { culture: 1 }, terrain: ['grassland', 'plains'], desc: '+1 Culture; +1 for every 2 adjacent Moai, or every adjacent Moai after Medieval Faires. +2 Culture on or adjacent to Volcanic Soil; +1 Culture adjacent to Coast/Lake. Build on featureless Grassland/Plains or Volcanic Soil. Provides Tourism after Flight.' },
  { id: 'alcazar', name: 'Alcázar', pillageYield: { culture: 25 }, yields: { culture: 2 }, terrain: ['grassland', 'plains', 'desert', 'tundra', 'snow'], desc: '+2 Culture, Science equal to half the tile Appeal, and +4 defensive Strength/+2 turns of fortification for an occupying military unit. Provides Tourism after Flight. Cannot be adjacent to another Alcázar.' },
  { id: 'mahavihara', name: 'Mahavihara', pillageYield: { faith: 25 }, yields: { science: 2 }, terrain: ['grassland', 'plains', 'desert', 'tundra', 'snow'], desc: '+2 Science, +1 Housing, +1 Faith per adjacent Holy Site and +1 Science per adjacent Campus (+1 more after Scientific Theory). The first built grants a random available technology. Must be on flat land and not adjacent to another Mahavihara.' },
  { id: 'seasideResort', name: 'Seaside Resort', pillageYield: { gold: 50 }, tech: 'radio', yields: {}, terrain: ['grassland', 'plains', 'desert'], desc: 'Provides Tourism equal to tile Appeal. Requires Breathtaking Appeal on eligible coastal Grassland, Plains, Desert, or Volcanic Soil.' },
  { id: 'skiResort', name: 'Ski Resort', civic: 'professionalSports', pillageable: false, removable: false, terrain: ['mountain'], desc: '+1 Amenity to its city and Tourism equal to tile Appeal. A Builder constructs it from an adjacent tile. Cannot be adjacent to another Ski Resort and cannot be removed.' },
  { id: 'terraceFarm', name: 'Terrace Farm', pillageHeal: 50, yields: { food: 1 }, terrain: ['grassland', 'plains', 'desert'], hills: true, uniqueTo: 'inca', desc: '+1 Food, +1 Housing, and +1 Food per adjacent Mountain. Feudalism adds +1 Food for every 2 adjacent Terrace Farms; Replaceable Parts replaces this with +1 Food per adjacent Terrace Farm. +2 Production per adjacent Aqueduct; +1 Production when adjacent to Fresh Water and no Aqueduct. Buildable on Grassland, Plains or Desert Hills; Gathering Storm also allows Volcanic Soil.' },
  { id: 'qhapaqNan', name: 'Qhapaq Ñan', civic: 'foreignTrade', pillageable: false, removable: false, terrain: ['mountain'], uniqueTo: 'inca', desc: 'Mountain portal built by an Incan Builder from an adjacent tile on an owned or neutral Mountain. Land units travel between Qhapaq Ñan and Mountain Tunnel portals controlled by the same civilization on the same contiguous Mountain range for 2 Movement; a melee land unit beside one portal may attack an enemy unit beside another. Each portal traversed grants an international Trade Route 15 transportation-efficiency points, capped at +100% of destination-district Gold. Grants its controller visibility of the Mountain and adjacent tiles. Cannot be pillaged or removed; survives a change of territory owner.' },
  { id: 'iceHockeyRink', name: 'Ice Hockey Rink', pillageHeal: 50, civic: 'colonialism', amenities: 1, terrain: ['tundra', 'snow'], uniqueTo: 'canada', desc: '+1 Amenity and +1 Culture for each adjacent Tundra or Snow tile. +2 Food and Production with Professional Sports; +4 Culture when adjacent to a Stadium. Culture provides Tourism after Flight. Adds +2 Appeal to adjacent tiles and is limited to one per city.' },
];

export const IMPROVEMENT_BY_ID: Record<string, ImprovementDef> = Object.fromEntries(IMPROVEMENTS.map((i) => [i.id, i]));

export const NATURAL_WONDERS: NaturalWonderDef[] = [
  { id: 'everest', name: 'Mount Everest', terrain: ['mountain'], yields: {}, tileCount: 3, impassable: true, desc: 'Three impassable Mountain tiles. Each gives adjacent tiles +1 Faith. Missionaries that move adjacent permanently ignore Hills movement costs.', icon: '🏔️' },
  { id: 'kilimanjaro', name: 'Mount Kilimanjaro', terrain: ['mountain'], yields: {}, impassable: true, desc: 'Volcanic wonder. Adjacent tiles gain +2 Food; it can erupt.', icon: '🌋' },
  { id: 'barrierReef', name: 'Great Barrier Reef', terrain: ['coast'], yields: { food: 3, science: 2 }, tileCount: 2, desc: 'A two-tile living wonder. Each Reef tile yields +3 Food/+2 Science; adjacent Campus gets +2 Science per Reef tile.', icon: '🪸' },
  { id: 'torres', name: 'Torres del Paine', terrain: ['mountain'], yields: {}, tileCount: 2, impassable: true, desc: 'A two-tile impassable wonder. Doubles adjacent tiles’ base terrain yields.', icon: '🏞️' },
  { id: 'pantanal', name: 'Pantanal', terrain: ['grassland', 'plains'], feature: 'marsh', yields: { food: 2, culture: 2 }, tileCount: 4, desc: 'A four-tile wetland. Each tile yields +2 Food/+2 Culture and adds +2 Appeal to adjacent tiles.', icon: '🪷' },
  { id: 'sahara', requiresRuleset: 'gatheringStorm', name: 'Sahara el Beyda', terrain: ['desert'], yields: { science: 1, culture: 1, gold: 4 }, tileCount: 4, desc: 'A four-tile Natural Wonder. Each tile yields +1 Science, +1 Culture and +4 Gold.', icon: '🏜️' },
  { id: 'pamukkale', requiresRuleset: 'gatheringStorm', name: 'Pamukkale', terrain: ['grassland', 'plains', 'desert'], yields: {}, tileCount: 2, impassable: true, desc: 'Two-tile impassable Natural Wonder. Provides Fresh Water and +1 Amenity to a city owning a tile (+1 more with an adjacent Entertainment Complex). Adjacent Campus, Theater Square and Commercial Hub districts gain major adjacency; Holy Sites gain standard adjacency.', icon: '♨️' },
  { id: 'uluru', requiresContentPack: 'australia', name: 'Uluru', terrain: ['desert'], yields: {}, impassable: true, desc: 'One impassable Desert tile. Adjacent tiles gain +2 Faith, +2 Culture and +4 Appeal.', icon: '🏜️' },
  { id: 'galapagos', name: 'Galápagos Islands', terrain: ['coast'], yields: {}, tileCount: 2, impassable: true, desc: 'A two-tile impassable wonder. Each tile gives adjacent non-Wonder tiles +2 Science.', icon: '🐢' },
  { id: 'craterLake', name: 'Crater Lake', terrain: ['lake'], yields: { science: 1, faith: 5 }, desc: 'A one-tile Natural Wonder that appears as a Lake, provides Fresh Water, +1 Science and +5 Faith.', icon: '🌊' },
  { id: 'cliffsDover', name: 'Cliffs of Dover', terrain: ['grassland', 'plains'], yields: { food: 2, culture: 3, gold: 3 }, tileCount: 2, desc: 'Two land tiles beside water. Each yields +2 Food, +3 Culture and +3 Gold; adjacent tiles gain +4 Appeal.', icon: '🌊' },
  { id: 'deadSea', name: 'Dead Sea', terrain: ['lake'], yields: { culture: 2, faith: 2 }, tileCount: 2, desc: 'Two Lake tiles; does not provide Fresh Water. Units that spend a full turn healing adjacent to it recover all HP.', icon: '🌊' },
  { id: 'eyeSahara', requiresRuleset: 'riseAndFall', name: 'Eye of the Sahara', terrain: ['desert'], yields: { production: 2, science: 1 }, tileCount: 3, desc: 'Three passable Desert tiles. Each yields +2 Production/+1 Science; each gains +1 Production/+3 Science in the Atomic Era.', icon: '🏜️' },
  { id: 'yosemite', name: 'Yosemite', terrain: ['plains', 'tundra'], yields: {}, tileCount: 2, impassable: true, desc: 'Two impassable tiles. Each gives adjacent tiles +1 Food, +1 Gold and +1 Science.', icon: '🏞️' },
  { id: 'delicateArch', requiresRuleset: 'riseAndFall', name: 'Delicate Arch', terrain: ['desert'], yields: {}, impassable: true, desc: 'One impassable Desert tile. Adjacent tiles gain +2 Faith and +1 Gold.', icon: '⛰️' },
  { id: 'matterhorn', requiresRuleset: 'riseAndFall', name: 'Matterhorn', terrain: ['grassland', 'plains'], yields: {}, impassable: true, desc: 'An impassable Natural Wonder. Adjacent tiles gain +1 Culture and +2 Appeal. Land combat units that move adjacent gain permanent Hill movement and combat bonuses.', icon: '🏔️' },
  { id: 'mountRoraima', requiresRuleset: 'riseAndFall', name: 'Mount Roraima', terrain: ['grassland'], yields: {}, tileCount: 4, tileLayout: [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }, { q: 2, r: 1 }], impassable: true, desc: 'Four impassable Grassland tiles in an L-shape. Each gives adjacent tiles +1 Faith and +1 Science.', icon: '⛰️' },
  { id: 'chocolateHills', requiresRuleset: 'gatheringStorm', name: 'Chocolate Hills', terrain: ['grassland', 'plains'], yields: { food: 1, production: 2, science: 1 }, tileCount: 4, tileLayout: [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 0, r: 1 }, { q: 1, r: 1 }], desc: 'Four passable tiles in a vertical diamond; each yields +1 Food/+2 Production/+1 Science.', icon: '🍫' },
  { id: 'tsingy', name: 'Tsingy de Bemaraha', terrain: ['grassland', 'plains', 'tundra'], yields: {}, impassable: true, desc: 'One impassable tile. Adjacent tiles gain +1 Culture and +1 Science.', icon: '🌋' },
];

export const NATURAL_WONDER_BY_ID: Record<string, NaturalWonderDef> = Object.fromEntries(NATURAL_WONDERS.map((n) => [n.id, n]));
