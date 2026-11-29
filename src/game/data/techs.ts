import type { TechDef } from '../types';

// The technology tree. Costs are tuned for the standard game speed; the engine
// scales them through the selected GameSpeed definition.
export const TECHS: TechDef[] = [
  // ---------------------------------------------------------------- Ancient
  {
    id: 'pottery', name: 'Pottery', era: 'ancient', cost: 25, prereqs: [],
  },
  {
    id: 'animalHusbandry', name: 'Animal Husbandry', era: 'ancient', cost: 25, prereqs: [],
  },
  {
    id: 'mining', name: 'Mining', era: 'ancient', cost: 25, prereqs: [],
  },
  {
    id: 'sailing', name: 'Sailing', era: 'ancient', cost: 50, prereqs: [],
    boost: { text: 'Found a coastal city', trigger: 'coastalCity' },
  },
  {
    id: 'astrology', name: 'Astrology', era: 'ancient', cost: 50, prereqs: [],
    boost: { text: 'Discover a Natural Wonder', trigger: 'naturalWonder' },
  },
  {
    id: 'irrigation', name: 'Irrigation', era: 'ancient', cost: 50, prereqs: ['pottery'],
    boost: { text: 'Build a Farm on a Resource', trigger: 'farmResource' },
  },
  {
    id: 'writing', name: 'Writing', era: 'ancient', cost: 50, prereqs: ['pottery'],
    boost: { text: 'Meet another civilization', trigger: 'meetCiv' },
  },
  {
    id: 'archery', name: 'Archery', era: 'ancient', cost: 50, prereqs: ['animalHusbandry'],
    boost: { text: 'Kill a unit with a Slinger', trigger: 'killWith:slinger' },
  },
  {
    id: 'masonry', name: 'Masonry', era: 'ancient', cost: 80, prereqs: ['mining'],
    boost: { text: 'Build a Quarry', trigger: 'improvement:quarry' },
  },
  {
    id: 'bronzeWorking', name: 'Bronze Working', era: 'ancient', cost: 80, prereqs: ['mining'],
    boost: { text: 'Kill 3 Barbarians', trigger: 'killBarbarians:3' },
  },
  {
    id: 'wheel', name: 'The Wheel', era: 'ancient', cost: 80, prereqs: ['mining'],
    boost: { text: 'Build a Mine on a Resource', trigger: 'mineResource' },
  },

  // ---------------------------------------------------------------- Classical
  {
    id: 'horsebackRiding', name: 'Horseback Riding', era: 'classical', cost: 120, prereqs: ['archery'],
    boost: { text: 'Build a Pasture on a Resource', trigger: 'pastureResource' },
  },
  {
    id: 'ironWorking', name: 'Iron Working', era: 'classical', cost: 120, prereqs: ['bronzeWorking'],
    boost: { text: 'Build a Mine on Iron', trigger: 'mineIron' },
  },
  {
    id: 'currency', name: 'Currency', era: 'classical', cost: 120, prereqs: ['writing'],
    boost: { text: 'Establish a Trade Route', trigger: 'tradeRouteEstablished' },
  },
  {
    id: 'construction', name: 'Construction', era: 'classical', cost: 200, prereqs: ['horsebackRiding', 'masonry'],
    boost: { text: 'Build a Water Mill', trigger: 'building:waterMill' },
  },
  {
    id: 'engineering', name: 'Engineering', era: 'classical', cost: 200, prereqs: ['wheel'],
    boost: { text: 'Build Ancient Walls', trigger: 'building:walls' },
  },
  {
    id: 'mathematics', name: 'Mathematics', era: 'classical', cost: 200, prereqs: ['currency'],
    boost: { text: 'Build 3 different specialty Districts', trigger: 'builtSpecialtyDistrictTypes:3' },
  },
  {
    id: 'shipbuilding', name: 'Shipbuilding', era: 'classical', cost: 200, prereqs: ['sailing'],
    boost: { text: 'Own 2 Galleys', trigger: 'units:galley:2' },
  },
  {
    id: 'celestialNavigation', name: 'Celestial Navigation', era: 'classical', cost: 120, prereqs: ['sailing', 'astrology'],
    boost: { text: 'Improve 2 Sea Resources', trigger: 'seaResourceBoats:2' },
  },
  {
    id: 'metalCasting', name: 'Metal Casting', era: 'renaissance', cost: 730, prereqs: ['gunpowder'],
    boost: { text: 'Own 2 Crossbowmen', trigger: 'units:crossbowman:2' },
  },

  // ---------------------------------------------------------------- Medieval
  {
    id: 'buttress', name: 'Buttress', era: 'medieval', cost: 300, prereqs: ['mathematics', 'shipbuilding'],
    boost: { text: 'Own a Wonder from the Classical Era or later', trigger: 'wonderEra:classical' },
  },
  {
    id: 'apprenticeship', name: 'Apprenticeship', era: 'medieval', cost: 300, prereqs: ['currency', 'horsebackRiding'],
    boost: { text: 'Build 3 Mines', trigger: 'improvement:mine:3' },
  },
  {
    id: 'machinery', name: 'Machinery', era: 'medieval', cost: 300, prereqs: ['engineering', 'ironWorking'],
    boost: { text: 'Own 3 Archers', trigger: 'units:archer:3' },
  },
  {
    id: 'castles', name: 'Castles', era: 'medieval', cost: 250, prereqs: ['construction'],
    boost: { text: 'Adopt a Tier 2 Government', trigger: 'governmentTier:2' },
  },
  {
    id: 'education', name: 'Education', era: 'medieval', cost: 250, prereqs: ['apprenticeship', 'mathematics'],
    boost: { text: 'Recruit a Great Scientist', trigger: 'greatPerson:scientist' },
  },
  {
    id: 'militaryTactics', name: 'Military Tactics', era: 'medieval', cost: 300, prereqs: ['mathematics'],
    boost: { text: 'Kill a unit with a Spearman', trigger: 'killWith:spearman' },
  },
  {
    id: 'stirrups', name: 'Stirrups', era: 'medieval', cost: 390, prereqs: ['apprenticeship', 'horsebackRiding'],
    boost: { text: 'Have the Feudalism civic', trigger: 'civic:feudalism' },
  },
  {
    id: 'siegeTactics', name: 'Siege Tactics', era: 'renaissance', cost: 730, prereqs: ['castles'],
    boost: { text: 'Own 2 Trebuchets', trigger: 'units:trebuchet:2' },
  },
  {
    id: 'militaryEngineering', name: 'Military Engineering', era: 'medieval', cost: 390, prereqs: ['construction'],
    boost: { text: 'Build an Aqueduct', trigger: 'district:aqueduct' },
  },
  {
    id: 'printing', name: 'Printing', era: 'renaissance', cost: 600, prereqs: ['machinery'],
    boost: { text: 'Build 2 Universities', trigger: 'building:university:2' },
  },

  // ---------------------------------------------------------------- Renaissance
  {
    id: 'banking', name: 'Banking', era: 'renaissance', cost: 600, prereqs: ['education', 'stirrups'],
    boost: { text: 'Have the Guilds civic', trigger: 'civic:guilds' },
  },
  {
    id: 'gunpowder', name: 'Gunpowder', era: 'renaissance', cost: 600, prereqs: ['apprenticeship', 'militaryEngineering', 'stirrups'],
    boost: { text: 'Build an Armory', trigger: 'building:armory' },
  },
  {
    id: 'economics', name: 'Economics', era: 'industrial', cost: 1070, costByRuleset: { base: 970, riseAndFall: 970 }, prereqs: ['metalCasting', 'scientificTheory'],
    boost: { text: 'Build a Bank', trigger: 'building:bank' },
  },
  {
    id: 'cartography', name: 'Cartography', era: 'renaissance', cost: 600, prereqs: ['buttress'],
    boost: { text: 'Build 2 Harbors', trigger: 'district:harbor:2' },
  },
  {
    id: 'massProduction', name: 'Mass Production', era: 'renaissance', cost: 600, costByRuleset: { base: 540, riseAndFall: 540 }, prereqs: ['buttress', 'education', 'militaryTactics'],
    boost: { text: 'Build a Lumber Mill', trigger: 'improvement:lumberMill' },
  },
  {
    id: 'scientificTheory', name: 'Scientific Theory', era: 'industrial', cost: 930, costByRuleset: { base: 845, riseAndFall: 845 }, prereqs: ['astronomy', 'banking'],
    boost: { text: 'Have The Enlightenment civic', trigger: 'civic:theEnlightenment' },
  },
  {
    id: 'sanitation', name: 'Sanitation', era: 'industrial', cost: 1070, costByRuleset: { base: 970, riseAndFall: 970 }, prereqs: ['scientificTheory'],
    boost: { text: 'Build 2 Neighborhoods', trigger: 'district:neighborhood:2' },
  },
  {
    id: 'astronomy', name: 'Astronomy', era: 'renaissance', cost: 730, prereqs: ['education'],
    boost: { text: 'Build a University next to a Mountain', trigger: 'universityMountain' },
  },
  {
    id: 'squareRigging', name: 'Square Rigging', era: 'renaissance', cost: 730, prereqs: ['cartography'],
    boost: { text: 'Kill a unit with a Musketman', trigger: 'killWith:musketman' },
  },

  // ---------------------------------------------------------------- Industrial
  {
    id: 'industrialization', name: 'Industrialization', era: 'industrial', cost: 930, costByRuleset: { base: 845, riseAndFall: 845 }, prereqs: ['massProduction', 'squareRigging'],
    boost: { text: 'Own 2 Workshops', trigger: 'building:workshop:2' },
  },
  {
    id: 'steamPower', name: 'Steam Power', era: 'industrial', cost: 1070, costByRuleset: { base: 970, riseAndFall: 970 }, prereqs: ['industrialization'],
    boost: { text: 'Own 2 Shipyards', trigger: 'building:shipyard:2' },
  },
  {
    id: 'rifling', name: 'Rifling', era: 'industrial', cost: 1070, costByRuleset: { base: 970, riseAndFall: 970 }, prereqs: ['ballistics', 'militaryScience'],
    boost: { text: 'Build a Mine on a Niter resource', trigger: 'mineNiter' },
  },
  {
    id: 'ballistics', name: 'Ballistics', era: 'industrial', cost: 930, costByRuleset: { base: 845, riseAndFall: 845 }, prereqs: ['metalCasting'],
    boost: { text: 'Own 2 Forts', trigger: 'improvement:fort:2' },
  },
  {
    id: 'militaryScience', name: 'Military Science', era: 'industrial', cost: 930, costByRuleset: { base: 845, riseAndFall: 845 }, prereqs: ['printing', 'siegeTactics'],
    boost: { text: 'Destroy an enemy unit with a Knight', trigger: 'killWith:knight' },
  },
  {
    id: 'electricity', name: 'Electricity', era: 'modern', cost: 1370, prereqs: ['steamPower'],
    boost: { text: 'Own 2 Privateers', trigger: 'units:privateer:2' },
  },
  {
    id: 'replaceableParts', name: 'Replaceable Parts', era: 'modern', cost: 1250, costByRuleset: { base: 1140, riseAndFall: 1140 }, prereqs: ['economics'],
    boost: { text: 'Own 3 Line Infantry', trigger: 'units:lineInfantry:3' },
  },
  {
    id: 'steel', name: 'Steel', era: 'modern', cost: 1250, costByRuleset: { base: 1140, riseAndFall: 1140 }, prereqs: ['rifling'],
    boost: { text: 'Own an Ironclad and a Mine on Coal', trigger: 'ironcladCoalMine' },
  },

  // ---------------------------------------------------------------- Modern
  {
    id: 'refining', name: 'Refining', era: 'modern', cost: 1250, prereqs: ['rifling'],
    boost: { text: 'Own a Coal Power Plant', trigger: 'building:powerPlant' },
  },
  {
    id: 'combustion', name: 'Combustion', era: 'modern', cost: 1370, costByRuleset: { base: 1250, riseAndFall: 1250 }, prereqs: ['refining', 'steel'],
    boost: { text: 'Extract an Artifact', trigger: 'artifactExcavated' },
  },
  {
    id: 'radio', name: 'Radio', era: 'modern', cost: 1370, prereqs: ['flight', 'steamPower'],
    boost: { text: 'Create a National Park', trigger: 'nationalParkCreated' },
  },
  {
    id: 'chemistry', name: 'Chemistry', era: 'modern', cost: 1370, prereqs: ['replaceableParts', 'sanitation'],
    boost: { text: 'Reach Alliance Level 2', trigger: 'allianceLevel:2' },
  },
  {
    id: 'flight', name: 'Flight', era: 'modern', cost: 1250, costByRuleset: { base: 1140, riseAndFall: 1140 }, prereqs: ['industrialization', 'scientificTheory'],
    boost: { text: 'Own a Wonder from the Industrial Era or later', trigger: 'wonderEra:industrial' },
  },
  {
    id: 'advancedFlight', name: 'Advanced Flight', era: 'atomic', cost: 1480, costByRuleset: { base: 1410, riseAndFall: 1410 }, prereqs: ['radio'],
    boost: { text: 'Own 2 Biplanes', trigger: 'units:biplane:2' },
  },
  {
    id: 'combinedArms', name: 'Combined Arms', era: 'atomic', cost: 1480, costByRuleset: { base: 1410, riseAndFall: 1410 }, prereqs: ['combustion', 'steel'],
    boost: { text: 'Own 3 Armies', trigger: 'armies:3' },
  },
  {
    id: 'rocketry', name: 'Rocketry', era: 'atomic', cost: 1480, costByRuleset: { base: 1410, riseAndFall: 1410 }, prereqs: ['chemistry', 'radio'],
  },
  {
    id: 'computers', name: 'Computers', era: 'atomic', cost: 1660, costByRuleset: { base: 1580, riseAndFall: 1580 }, prereqs: ['electricity', 'radio'],
    boost: { text: 'Adopt a Tier 3 Government', trigger: 'governmentTier:3' },
  },

  // ---------------------------------------------------------------- Atomic
  {
    id: 'advancedBallistics', name: 'Advanced Ballistics', era: 'atomic', cost: 1480, costByRuleset: { base: 1410, riseAndFall: 1410 }, prereqs: ['replaceableParts', 'steel'],
    boost: { text: 'Own an Oil Power Plant', trigger: 'building:oilPowerPlant' },
  },
  {
    id: 'plastics', name: 'Plastics', era: 'atomic', cost: 1480, prereqs: ['combustion'],
    boost: { text: 'Build an Oil Well on an Oil resource', trigger: 'oilWellOnOil' },
  },
  {
    id: 'syntheticMaterials', name: 'Synthetic Materials', era: 'atomic', cost: 1660, prereqs: ['plastics'],
    boost: { text: 'Own 2 Aerodromes', trigger: 'district:aerodrome:2' },
  },
  {
    id: 'nuclearFission', name: 'Nuclear Fission', era: 'atomic', cost: 1660, costByRuleset: { base: 1580, riseAndFall: 1580 }, prereqs: ['advancedBallistics', 'combinedArms'],
  },
  {
    id: 'satellites', name: 'Satellites', era: 'information', cost: 1850, prereqs: ['advancedFlight', 'rocketry'],
    boost: { text: 'Build 2 Broadcast Centers', trigger: 'building:broadcastCenter:2' },
  },
  {
    id: 'guidanceSystems', name: 'Guidance Systems', era: 'information', cost: 1850, prereqs: ['advancedBallistics', 'rocketry'],
    boost: { text: 'Destroy an enemy Fighter', trigger: 'kill:fighter' },
  },
  {
    id: 'nuclearFusion', name: 'Nuclear Fusion', era: 'information', cost: 2155, prereqs: ['lasers'],
    boost: { text: 'Build a Nuclear Power Plant', trigger: 'building:nuclearPowerPlant' },
  },
  {
    id: 'lasers', name: 'Lasers', era: 'information', cost: 1850, prereqs: ['nuclearFission'],
    boost: { text: 'Build 2 Drones', trigger: 'units:drone:2' },
  },
  {
    id: 'composites', name: 'Composites', era: 'information', cost: 1850, prereqs: ['syntheticMaterials'],
    boost: { text: 'Own 3 Tanks', trigger: 'units:tank:3' },
  },
  {
    id: 'stealthTechnology', name: 'Stealth Technology', era: 'information', cost: 1850, prereqs: ['syntheticMaterials'],
  },
  {
    id: 'telecommunications', name: 'Telecommunications', era: 'information', cost: 1850, prereqs: ['computers'],
  },
  {
    id: 'robotics', name: 'Robotics', era: 'information', cost: 2155, prereqs: ['computers', 'guidanceSystems', 'lasers', 'satellites'],
    boost: { text: 'Have the Globalization civic', trigger: 'civic:globalization' },
  },
  {
    id: 'nanotechnology', name: 'Nanotechnology', era: 'information', cost: 2155, prereqs: ['composites'],
    boost: { text: 'Build a Mine on Aluminum', trigger: 'mineAluminum' },
  },

  // ---------------------------------------------------------------- Information
  {
    id: 'smartMaterials', requiresRuleset: 'gatheringStorm', name: 'Smart Materials', era: 'future', cost: 2200, prereqs: [],
  },
  {
    id: 'predictiveSystems', requiresRuleset: 'gatheringStorm', name: 'Predictive Systems', era: 'future', cost: 2200, prereqs: [],
  },
  {
    id: 'advancedAi', requiresRuleset: 'gatheringStorm', name: 'Advanced AI', era: 'future', cost: 2200, prereqs: [],
  },
  {
    id: 'advancedPowerCells', requiresRuleset: 'gatheringStorm', name: 'Advanced Power Cells', era: 'future', cost: 2200, prereqs: [],
  },
  {
    id: 'cybernetics', requiresRuleset: 'gatheringStorm', name: 'Cybernetics', era: 'future', cost: 2200, prereqs: [],
  },
  {
    id: 'seasteads', requiresRuleset: 'gatheringStorm', name: 'Seasteads', era: 'future', cost: 2200, prereqs: [],
  },
  {
    id: 'offworldMission', requiresRuleset: 'gatheringStorm', name: 'Offworld Mission', era: 'future', cost: 2500, prereqs: [],
  },
  {
    id: 'futureTech', name: 'Future Tech', era: 'future', cost: 2600, prereqs: ['offworldMission'], repeatable: true,
    quote: 'Any sufficiently advanced technology is indistinguishable from magic.',
  },
];

export const TECH_BY_ID: Record<string, TechDef> = Object.fromEntries(TECHS.map((t) => [t.id, t]));

export const TECH_ERAS = ['ancient', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'atomic', 'information', 'future'] as const;
