import type { ProjectDef } from '../types';

export const PROJECTS: ProjectDef[] = [
  {
    id: 'lijiaFood', name: 'Lijia (Food)', cost: 25, costProgression: 'game', costProgressionParam: 1000,
    uniqueTo: 'china', uniqueToLeaderVariantId: 'yongle', effect: 'productionConversion', repeatable: true,
    activeProductionYield: 'food', activeProductionYieldPct: 50,
    desc: 'Yongle’s Lijia project: while active, converts 50% of this city’s Production into Food.',
  },
  {
    id: 'lijiaFaith', name: 'Lijia (Faith)', cost: 25, costProgression: 'game', costProgressionParam: 1000,
    uniqueTo: 'china', uniqueToLeaderVariantId: 'yongle', effect: 'productionConversion', repeatable: true,
    activeProductionYield: 'faith', activeProductionYieldPct: 50,
    desc: 'Yongle’s Lijia project: while active, converts 50% of this city’s Production into Faith.',
  },
  {
    id: 'lijiaGold', name: 'Lijia (Gold)', cost: 25, costProgression: 'game', costProgressionParam: 1000,
    uniqueTo: 'china', uniqueToLeaderVariantId: 'yongle', effect: 'productionConversion', repeatable: true,
    activeProductionYield: 'gold', activeProductionYieldPct: 100,
    desc: 'Yongle’s Lijia project: while active, converts 100% of this city’s Production into Gold.',
  },
  {
    id: 'moveCapital', name: 'Move Capital', cost: 25, costProgression: 'game', costProgressionParam: 1000,
    district: 'cothon', uniqueTo: 'phoenicia', effect: 'moveCapital',
    desc: 'Phoenician project: move the original Capital to this city. Requires a Cothon in a city founded by Phoenicia.',
  },
  {
    id: 'carbonRecapture', requiresRuleset: 'gatheringStorm', name: 'Carbon Recapture', cost: 400, costProgression: 'game', costProgressionParam: 1000,
    civic: 'globalWarmingMitigation', district: 'industrialZone', effect: 'carbonRecapture', repeatable: true,
    desc: 'Reduces lifetime civilization CO₂ emissions by 50,000 and grants 30 Diplomatic Favor.',
  },
  {
    id: 'carnival', name: 'Carnival', cost: 25, costProgression: 'game', costProgressionParam: 1000,
    civic: 'gamesRecreation', uniqueTo: 'brazil', repeatable: true,
    effect: 'carnival', activeAmenities: 1,
    desc: 'Brazilian project: +1 Amenity while active and Great Engineer, Merchant, Writer, Artist and Musician points on completion.',
  },
  {
    id: 'courtFestival', name: 'Court Festival', cost: 65, costProgression: 'game', costProgressionParam: 1000,
    district: 'theaterSquare', uniqueTo: 'france', uniqueToLeaderVariantId: 'catherineMagnificence',
    effect: 'courtFestival', repeatable: true,
    desc: 'Catherine de Medici (Magnificence): on completion, gain 50 Culture and 50 Tourism per excess Luxury copy France possesses (Standard Speed).',
  },
  {
    id: 'repairOuterDefenses', name: 'Repair Outer Defenses', cost: 1,
    effect: 'repairOuterDefenses',
    desc: 'Repair this city’s walls. Requires 3 turns without wall damage.',
  },
  {
    id: 'campusResearchGrants', name: 'Campus Research Grants', cost: 25, costProgression: 'game', costProgressionParam: 1000, tech: 'writing', district: 'campus',
    effect: 'scienceProject', repeatable: true, activeProductionYield: 'science', completionGreatPersonClass: 'scientist', greatPersonPointRate: 0.22,
    desc: 'While active, converts 15% of this city’s Production to Science. Grants Great Scientist points on completion.',
  },
  {
    id: 'theaterSquareFestival', name: 'Theater Square Festival', cost: 25, costProgression: 'game', costProgressionParam: 1000, civic: 'dramaAndPoetry', district: 'theaterSquare',
    effect: 'cultureProject', repeatable: true, activeProductionYield: 'culture', completionGreatPersonClasses: ['writer', 'artist', 'musician'], greatPersonPointRate: 0.22,
    desc: 'While active, converts 15% of this city’s Production to Culture. Grants Great Writer, Artist and Musician points on completion.',
  },
  {
    id: 'breadAndCircuses', name: 'Bread and Circuses', cost: 25, costProgression: 'game', costProgressionParam: 1000, civic: 'gamesRecreation',
    effect: 'breadAndCircuses', repeatable: true,
    desc: 'While active, each Citizen adds +0.5 Loyalty pressure to this city and nearby cities. Completing it grants +20 Loyalty.',
  },
  {
    id: 'trainAthletes', requiresRuleset: 'gatheringStorm', name: 'Train Athletes', cost: 25, costProgression: 'game', costProgressionParam: 1000,
    effect: 'worldGamesTraining', repeatable: true,
    desc: 'World Games competition project. Completing it grants 50 competition points.',
  },
  {
    id: 'trainAstronauts', requiresRuleset: 'gatheringStorm', name: 'Train Astronauts', cost: 200,
    district: 'spaceport', effect: 'internationalSpaceStationTraining', repeatable: true,
    desc: 'International Space Station competition project. Completing it grants 30 competition points.',
  },
  {
    id: 'decommissionCoalPowerPlant', requiresRuleset: 'gatheringStorm', name: 'Decommission Coal Power Plant', cost: 400,
    district: 'industrialZone', requiredBuilding: 'powerPlant', effect: 'climateAccordsDecommission',
    desc: 'Climate Accords competition project. Removes this city’s Coal Power Plant and grants 100 competition points.',
  },
  {
    id: 'decommissionOilPowerPlant', requiresRuleset: 'gatheringStorm', name: 'Decommission Oil Power Plant', cost: 400,
    district: 'industrialZone', requiredBuilding: 'oilPowerPlant', effect: 'climateAccordsDecommission',
    desc: 'Climate Accords competition project. Removes this city’s Oil Power Plant and grants 100 competition points.',
  },
  {
    id: 'decommissionNuclearPowerPlant', requiresRuleset: 'gatheringStorm', name: 'Decommission Nuclear Power Plant', cost: 400,
    district: 'industrialZone', requiredBuilding: 'nuclearPowerPlant', effect: 'climateAccordsDecommission',
    desc: 'Climate Accords competition project. Removes this city’s Nuclear Power Plant and grants 100 competition points.',
  },
  {
    id: 'encampmentTraining', name: 'Encampment Training', cost: 25, costProgression: 'game', costProgressionParam: 1000, tech: 'bronzeWorking', district: 'encampment',
    effect: 'goldProject', repeatable: true, activeProductionYield: 'gold', completionGreatPersonClass: 'general', greatPersonPointRate: 0.22,
    desc: 'While active, converts 15% of this city’s Production to Gold. Grants Great General points on completion.',
  },
  {
    id: 'commercialHubInvestment', name: 'Commercial Hub Investment', cost: 25, costProgression: 'game', costProgressionParam: 1000, tech: 'currency', district: 'commercialHub',
    effect: 'goldProject', repeatable: true, activeProductionYield: 'gold', activeProductionYieldPct: 30, completionGreatPersonClass: 'merchant', greatPersonPointRate: 0.22,
    desc: 'While active, converts 30% of this city’s Production to Gold. Grants Great Merchant points on completion.',
  },
  {
    id: 'harborShipping', name: 'Harbor Shipping', cost: 25, costProgression: 'game', costProgressionParam: 1000, tech: 'celestialNavigation', district: 'harbor',
    effect: 'goldProject', repeatable: true, activeProductionYield: 'gold', completionGreatPersonClass: 'admiral', greatPersonPointRate: 0.22,
    desc: 'While active, converts 15% of this city’s Production to Gold. Grants Great Admiral points on completion.',
  },
  {
    id: 'industrialZoneLogistics', name: 'Industrial Zone Logistics', cost: 25, costProgression: 'game', costProgressionParam: 1000, tech: 'apprenticeship', district: 'industrialZone',
    effect: 'goldProject', repeatable: true, activeProductionYield: 'gold', completionGreatPersonClass: 'engineer', greatPersonPointRate: 0.22,
    desc: 'While active, converts 15% of this city’s Production to Gold. Grants Great Engineer points on completion.',
  },
  {
    id: 'prayer', name: 'Holy Site Prayers', cost: 25, costProgression: 'game', costProgressionParam: 1000, tech: 'astrology', district: 'holySite',
    effect: 'faithProject', repeatable: true, activeProductionYield: 'faith', completionGreatPersonClass: 'prophet', greatPersonPointRate: 0.22,
    desc: 'While active, converts 15% of this city’s Production to Faith. Grants Great Prophet points on completion.',
  },
  {
    id: 'spaceSatellite', name: 'Launch Earth Satellite', cost: 1500, tech: 'rocketry', district: 'spaceport',
    effect: 'spaceSatellite', space: true,
    desc: 'Launch a satellite into orbit. The first step of the Science Victory.',
  },
  {
    id: 'spaceMoon', name: 'Launch Moon Landing', cost: 1500, tech: 'satellites', district: 'spaceport',
    effect: 'spaceMoon', space: true,
    desc: 'Land humans on the Moon. The second step of the Science Victory.',
  },
  {
    id: 'spaceMars', name: 'Launch Mars Colony', cost: 1800, tech: 'nanotechnology', district: 'spaceport',
    effect: 'spaceMars', space: true, desc: 'Establish a colony on Mars. The third step of the Science Victory.',
  },
  {
    id: 'spaceExoplanet', requiresRuleset: 'gatheringStorm', name: 'Launch Exoplanet Expedition', cost: 2100, tech: 'smartMaterials', district: 'spaceport',
    effect: 'spaceExoplanet', space: true, desc: 'Launch the expedition that travels toward a distant star system.',
  },
  {
    id: 'spaceLagrange', requiresRuleset: 'gatheringStorm', name: 'Lagrange Laser Station', cost: 1500, tech: 'offworldMission', district: 'spaceport', resource: 'aluminum', resourceCost: 30,
    effect: 'spaceLagrange', repeatable: true, desc: 'Accelerate the Exoplanet Expedition by 1 light-year per turn.',
  },
  {
    id: 'spaceTerrestrial', requiresRuleset: 'gatheringStorm', name: 'Terrestrial Laser Station', cost: 1500, tech: 'offworldMission', district: 'spaceport',
    effect: 'spaceTerrestrial', repeatable: true, desc: 'Accelerate the Exoplanet Expedition by 1 light-year per turn while powered.',
  },
];

export const PROJECT_BY_ID: Record<string, ProjectDef> = Object.fromEntries(PROJECTS.map((p) => [p.id, p]));
