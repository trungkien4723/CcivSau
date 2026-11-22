import type { PromotionDef, UnitDef } from '../types';

export const UNITS: UnitDef[] = [
  // ---------------------------------------------------------------- Civilian
  {
    id: 'settler', name: 'Settler', class: 'settler', domain: 'land', era: 'ancient', cost: 80, maintenance: 0,
    movement: 2, sight: 2, desc: 'Founds a new city. Cities cannot be founded within 4 tiles of another city. Costs 1 population when completed.',
    icon: '⚑',
  },
  {
    id: 'builder', name: 'Builder', class: 'builder', domain: 'land', era: 'ancient', cost: 50, maintenance: 0,
    movement: 2, sight: 2, charges: 3, desc: 'Builds improvements and harvests features. Has 3 charges.',
    icon: '🔨',
  },
  {
    id: 'trader', name: 'Trader', class: 'trader', domain: 'land', era: 'ancient', cost: 60, maintenance: 0,
    movement: 2, sight: 2, civic: 'foreignTrade', desc: 'Establishes a trade route from a city with spare capacity. Yields gold and other bonuses for 30 turns.',
    icon: '🐫',
  },
  {
    id: 'missionary', name: 'Missionary', class: 'missionary', domain: 'land', era: 'classical', cost: 100, maintenance: 0,
    movement: 2, sight: 2, charges: 3, civic: 'theologyCivic', district: 'holySite',
    desc: 'Spreads your religion to a city within 1 tile. Has 3 charges. Can be purchased with Faith.',
    icon: '✝',
  },

  // ---------------------------------------------------------------- Ancient
  {
    id: 'scout', name: 'Scout', class: 'scout', domain: 'land', era: 'ancient', cost: 30, maintenance: 0,
    strength: 10, movement: 3, sight: 3, desc: 'Fast explorer with extended sight.',
    icon: '👁',
  },
  {
    id: 'warrior', name: 'Warrior', class: 'melee', domain: 'land', era: 'ancient', cost: 40, maintenance: 0,
    strength: 20, movement: 2, sight: 2, desc: 'Basic melee infantry.',
    icon: '⚔',
  },
  {
    id: 'slinger', name: 'Slinger', class: 'ranged', domain: 'land', era: 'ancient', cost: 35, maintenance: 0,
    strength: 15, rangedStrength: 10, range: 1, movement: 2, sight: 2, desc: 'Weak ranged unit. Good for early defense.',
    icon: '➶',
  },
  {
    id: 'archer', name: 'Archer', class: 'ranged', domain: 'land', era: 'ancient', cost: 60, maintenance: 1,
    strength: 15, rangedStrength: 25, range: 2, movement: 2, sight: 2, tech: 'archery',
    desc: 'Ranged unit that attacks from 2 tiles away.',
    icon: '🏹',
  },
  {
    id: 'spearman', name: 'Spearman', class: 'antiCavalry', domain: 'land', era: 'ancient', cost: 55, maintenance: 1,
    strength: 25, movement: 2, sight: 2, tech: 'bronzeWorking', desc: '+10 Combat Strength against cavalry.',
    icon: '🛡',
  },
  {
    id: 'heavyChariot', name: 'Heavy Chariot', class: 'cavalry', domain: 'land', era: 'ancient', cost: 65, maintenance: 1,
    strength: 28, movement: 2, sight: 2, tech: 'wheel', desc: 'Heavy cavalry. Fast and strong in the open.',
    icon: '🛞',
  },
  {
    id: 'horseman', name: 'Horseman', class: 'cavalry', domain: 'land', era: 'ancient', cost: 80, maintenance: 1,
    strength: 36, movement: 4, sight: 3, tech: 'horsebackRiding', resource: 'horses',
    desc: 'Fast cavalry. Requires Horses. Can move after attacking.',
    icon: '🐎',
  },

  // ---------------------------------------------------------------- Classical
  {
    id: 'swordsman', name: 'Swordsman', class: 'melee', domain: 'land', era: 'classical', cost: 90, maintenance: 1,
    strength: 36, movement: 2, sight: 2, tech: 'ironWorking', resource: 'iron',
    desc: 'Strong melee infantry. Requires Iron.',
    icon: '🗡',
  },
  {
    id: 'catapult', name: 'Catapult', class: 'siege', domain: 'land', era: 'classical', cost: 100, maintenance: 1,
    strength: 30, rangedStrength: 35, range: 2, movement: 2, sight: 2, tech: 'engineering',
    desc: 'Siege unit. Deals bonus damage to city defenses.',
    icon: '🪨',
  },
  {
    id: 'galley', name: 'Galley', class: 'navalMelee', domain: 'sea', era: 'ancient', cost: 65, maintenance: 1,
    strength: 25, movement: 3, sight: 2, tech: 'sailing', desc: 'Early naval melee unit.',
    icon: '⛵',
  },
  {
    id: 'quadrireme', name: 'Quadrireme', class: 'navalRanged', domain: 'sea', era: 'classical', cost: 80, maintenance: 1,
    strength: 20, rangedStrength: 25, range: 2, movement: 3, sight: 2, tech: 'shipbuilding',
    desc: 'Early naval ranged unit.',
    icon: '🚣',
  },

  // ---------------------------------------------------------------- Medieval
  {
    id: 'crossbowman', name: 'Crossbowman', class: 'ranged', domain: 'land', era: 'medieval', cost: 140, maintenance: 1,
    strength: 30, rangedStrength: 40, range: 2, movement: 2, sight: 2, tech: 'machinery',
    desc: 'Powerful ranged unit.',
    icon: '🏹',
  },
  {
    id: 'knight', name: 'Knight', class: 'cavalry', domain: 'land', era: 'medieval', cost: 180, maintenance: 2,
    strength: 48, movement: 4, sight: 3, tech: 'stirrups', resource: 'iron',
    desc: 'Heavy cavalry. Requires Iron.',
    icon: '🐎',
  },
  {
    id: 'pikeAndShot', name: 'Pike and Shot', class: 'antiCavalry', domain: 'land', era: 'renaissance', cost: 180, maintenance: 2,
    strength: 50, movement: 2, sight: 2, tech: 'gunpowder', resource: 'niter',
    desc: '+10 Combat Strength against cavalry. Requires Niter.',
    icon: '🔱',
  },
  {
    id: 'caravel', name: 'Caravel', class: 'navalMelee', domain: 'sea', era: 'renaissance', cost: 180, maintenance: 2,
    strength: 40, movement: 4, sight: 3, tech: 'cartography', desc: 'Ocean-going naval melee unit.',
    icon: '⛵',
  },
  {
    id: 'bombard', name: 'Bombard', class: 'siege', domain: 'land', era: 'renaissance', cost: 220, maintenance: 2,
    strength: 40, rangedStrength: 55, range: 2, movement: 2, sight: 2, tech: 'metalCasting', resource: 'niter',
    desc: 'Siege unit. Deals bonus damage to city defenses. Requires Niter.',
    icon: '💣',
  },

  // ---------------------------------------------------------------- Renaissance / Industrial
  {
    id: 'musketman', name: 'Musketman', class: 'melee', domain: 'land', era: 'renaissance', cost: 200, maintenance: 2,
    strength: 55, movement: 2, sight: 2, tech: 'gunpowder', resource: 'niter',
    desc: 'Gunpowder infantry. Requires Niter.',
    icon: '🔫',
  },
  {
    id: 'frigate', name: 'Frigate', class: 'navalRanged', domain: 'sea', era: 'renaissance', cost: 240, maintenance: 2,
    strength: 45, rangedStrength: 55, range: 2, movement: 4, sight: 2, tech: 'squareRigging', resource: 'niter',
    desc: 'Naval ranged unit. Requires Niter.',
    icon: '🚢',
  },
  {
    id: 'infantry', name: 'Infantry', class: 'melee', domain: 'land', era: 'industrial', cost: 300, maintenance: 2,
    strength: 70, movement: 2, sight: 2, tech: 'rifling', resource: 'niter',
    desc: 'Modern line infantry. Requires Niter.',
    icon: '🔫',
  },
  {
    id: 'cavalry', name: 'Cavalry', class: 'cavalry', domain: 'land', era: 'industrial', cost: 300, maintenance: 2,
    strength: 65, movement: 4, sight: 3, tech: 'militaryScience', resource: 'horses',
    desc: 'Industrial cavalry. Requires Horses.',
    icon: '🐎',
  },
  {
    id: 'artillery', name: 'Artillery', class: 'siege', domain: 'land', era: 'industrial', cost: 320, maintenance: 2,
    strength: 55, rangedStrength: 75, range: 3, movement: 2, sight: 2, tech: 'ballistics', resource: 'niter',
    desc: 'Long-range siege unit. Requires Niter.',
    icon: '💥',
  },
  {
    id: 'ironclad', name: 'Ironclad', class: 'navalMelee', domain: 'sea', era: 'industrial', cost: 300, maintenance: 2,
    strength: 60, movement: 4, sight: 2, tech: 'steamPower', resource: 'coal',
    desc: 'Steam-powered warship. Requires Coal.',
    icon: '🚢',
  },

  // ---------------------------------------------------------------- Modern
  {
    id: 'tank', name: 'Tank', class: 'cavalry', domain: 'land', era: 'modern', cost: 400, maintenance: 3,
    strength: 85, movement: 4, sight: 3, tech: 'combustion', resource: 'oil',
    desc: 'Armored cavalry. Requires Oil.',
    icon: '🛡',
  },
  {
    id: 'destroyer', name: 'Destroyer', class: 'navalMelee', domain: 'sea', era: 'modern', cost: 400, maintenance: 3,
    strength: 75, movement: 5, sight: 3, tech: 'combustion', resource: 'oil',
    desc: 'Fast modern warship. Requires Oil.',
    icon: '🚢',
  },
  {
    id: 'battleship', name: 'Battleship', class: 'navalRanged', domain: 'sea', era: 'modern', cost: 450, maintenance: 3,
    strength: 70, rangedStrength: 90, range: 3, movement: 5, sight: 3, tech: 'steel', resource: 'oil',
    desc: 'Heavy naval ranged unit. Requires Oil.',
    icon: '🚢',
  },
  {
    id: 'machineGun', name: 'Machine Gun', class: 'ranged', domain: 'land', era: 'modern', cost: 400, maintenance: 3,
    strength: 65, rangedStrength: 75, range: 2, movement: 2, sight: 2, tech: 'replaceableParts',
    desc: 'Rapid-fire ranged unit.',
    icon: '🔫',
  },

  // ---------------------------------------------------------------- Atomic / Information
  {
    id: 'modernArmor', name: 'Modern Armor', class: 'cavalry', domain: 'land', era: 'atomic', cost: 550, maintenance: 3,
    strength: 100, movement: 5, sight: 3, tech: 'combinedArms', resource: 'oil',
    desc: 'Main battle tank. Requires Oil.',
    icon: '🛡',
  },
  {
    id: 'rocketArtillery', name: 'Rocket Artillery', class: 'siege', domain: 'land', era: 'information', cost: 550, maintenance: 3,
    strength: 80, rangedStrength: 110, range: 3, movement: 3, sight: 2, tech: 'guidanceSystems', resource: 'aluminum',
    desc: 'Devastating long-range siege unit. Requires Aluminum.',
    icon: '🚀',
  },
  {
    id: 'giantDeathRobot', name: 'Giant Death Robot', class: 'melee', domain: 'land', era: 'information', cost: 800, maintenance: 5,
    strength: 130, movement: 4, sight: 3, tech: 'nuclearFusion', resource: 'uranium',
    desc: 'A colossal war machine. Requires Uranium.',
    icon: '🤖',
  },

  // ---------------------------------------------------------------- Unique units
  {
    id: 'legion', name: 'Legion', class: 'melee', domain: 'land', era: 'classical', cost: 90, maintenance: 1,
    strength: 40, movement: 2, sight: 2, tech: 'ironWorking', resource: 'iron', uniqueTo: 'rome', replaces: 'swordsman',
    desc: 'Roman unique Swordsman. Stronger and can build roads (flavor).',
    icon: '🗡',
  },
  {
    id: 'maryannu', name: 'Maryannu Chariot Archer', class: 'cavalry', domain: 'land', era: 'ancient', cost: 70, maintenance: 1,
    strength: 25, rangedStrength: 30, range: 2, movement: 3, sight: 2, tech: 'horsebackRiding', resource: 'horses',
    uniqueTo: 'egypt', replaces: 'heavyChariot',
    desc: 'Egyptian unique ranged chariot. Fast and flexible.',
    icon: '🏹',
  },
  {
    id: 'hoplite', name: 'Hoplite', class: 'antiCavalry', domain: 'land', era: 'ancient', cost: 55, maintenance: 1,
    strength: 28, movement: 2, sight: 2, tech: 'bronzeWorking', uniqueTo: 'greece', replaces: 'spearman',
    desc: 'Greek unique Spearman. +10 Combat Strength against cavalry.',
    icon: '🛡',
  },
  {
    id: 'crouchingTiger', name: 'Crouching Tiger', class: 'ranged', domain: 'land', era: 'medieval', cost: 140, maintenance: 1,
    strength: 30, rangedStrength: 45, range: 2, movement: 2, sight: 2, tech: 'machinery', uniqueTo: 'china', replaces: 'crossbowman',
    desc: 'Chinese unique ranged unit with strong firepower.',
    icon: '🏹',
  },
  {
    id: 'samurai', name: 'Samurai', class: 'melee', domain: 'land', era: 'medieval', cost: 90, maintenance: 1,
    strength: 42, movement: 2, sight: 2, tech: 'militaryTactics', resource: 'iron', uniqueTo: 'japan', replaces: 'swordsman',
    desc: 'Japanese unique Swordsman. Does not lose combat strength when damaged.',
    icon: '🗡',
  },
  {
    id: 'roughRider', name: 'Rough Rider', class: 'cavalry', domain: 'land', era: 'industrial', cost: 300, maintenance: 2,
    strength: 70, movement: 4, sight: 3, tech: 'militaryScience', resource: 'horses', uniqueTo: 'america', replaces: 'cavalry',
    desc: 'American unique cavalry. Earns promotions faster.',
    icon: '🐎',
  },
  {
    id: 'redcoat', name: 'Redcoat', class: 'melee', domain: 'land', era: 'industrial', cost: 300, maintenance: 2,
    strength: 75, movement: 2, sight: 2, tech: 'rifling', resource: 'niter', uniqueTo: 'england', replaces: 'infantry',
    desc: 'English unique Infantry. +5 Combat Strength on foreign continents.',
    icon: '🔫',
  },
  {
    id: 'gardeImperiale', name: 'Garde Impériale', class: 'melee', domain: 'land', era: 'industrial', cost: 300, maintenance: 2,
    strength: 75, movement: 2, sight: 2, tech: 'rifling', resource: 'niter', uniqueTo: 'france', replaces: 'infantry',
    desc: 'French unique Infantry. +5 Combat Strength in your territory.',
    icon: '🔫',
  },
  {
    id: 'uBoat', name: 'U-Boat', class: 'navalMelee', domain: 'sea', era: 'modern', cost: 400, maintenance: 3,
    strength: 80, movement: 5, sight: 3, tech: 'combustion', resource: 'oil', uniqueTo: 'germany', replaces: 'destroyer',
    desc: 'German unique Destroyer. Invisible to most units (flavor).',
    icon: '🚢',
  },
  {
    id: 'cossack', name: 'Cossack', class: 'cavalry', domain: 'land', era: 'industrial', cost: 300, maintenance: 2,
    strength: 70, movement: 4, sight: 3, tech: 'militaryScience', resource: 'horses', uniqueTo: 'russia', replaces: 'cavalry',
    desc: 'Russian unique cavalry. +5 Combat Strength in your territory.',
    icon: '🐎',
  },
  {
    id: 'varu', name: 'Varu', class: 'cavalry', domain: 'land', era: 'ancient', cost: 80, maintenance: 1,
    strength: 35, movement: 3, sight: 2, tech: 'horsebackRiding', resource: 'horses', uniqueTo: 'india', replaces: 'horseman',
    desc: 'Indian unique cavalry. Nearby enemy units lose Combat Strength.',
    icon: '🐘',
  },
  {
    id: 'eagleWarrior', name: 'Eagle Warrior', class: 'melee', domain: 'land', era: 'ancient', cost: 40, maintenance: 0,
    strength: 25, movement: 2, sight: 2, uniqueTo: 'aztec', replaces: 'warrior',
    desc: 'Aztec unique Warrior. Can capture defeated units as Builders.',
    icon: '🦅',
  },
  {
    id: 'keshig', name: 'Keshig', class: 'cavalry', domain: 'land', era: 'medieval', cost: 180, maintenance: 2,
    strength: 45, rangedStrength: 40, range: 2, movement: 5, sight: 3, tech: 'stirrups', resource: 'horses',
    uniqueTo: 'mongolia', replaces: 'knight',
    desc: 'Mongolian unique ranged cavalry. Extremely mobile.',
    icon: '🏹',
  },
  {
    id: 'minasGeraes', name: 'Minas Geraes', class: 'navalRanged', domain: 'sea', era: 'modern', cost: 450, maintenance: 3,
    strength: 75, rangedStrength: 95, range: 3, movement: 5, sight: 3, tech: 'steel', resource: 'oil',
    uniqueTo: 'brazil', replaces: 'battleship',
    desc: 'Brazilian unique Battleship. Devastating firepower.',
    icon: '🚢',
  },
  {
    id: 'mamluk', name: 'Mamluk', class: 'cavalry', domain: 'land', era: 'medieval', cost: 180, maintenance: 2,
    strength: 50, movement: 4, sight: 3, tech: 'stirrups', resource: 'iron', uniqueTo: 'arabia', replaces: 'knight',
    desc: 'Arabian unique Knight. Heals at the end of every turn.',
    icon: '🐎',
  },
  {
    id: 'berserker', name: 'Berserker', class: 'melee', domain: 'land', era: 'medieval', cost: 90, maintenance: 1,
    strength: 40, movement: 3, sight: 2, tech: 'ironWorking', resource: 'iron', uniqueTo: 'norway', replaces: 'swordsman',
    desc: 'Norwegian unique Swordsman. +1 Movement and can raid coasts.',
    icon: '🪓',
  },
  {
    id: 'sakaHorseArcher', name: 'Saka Horse Archer', class: 'cavalry', domain: 'land', era: 'ancient', cost: 80, maintenance: 1,
    strength: 30, rangedStrength: 30, range: 1, movement: 4, sight: 3, tech: 'horsebackRiding', resource: 'horses',
    uniqueTo: 'scythia', replaces: 'horseman',
    desc: 'Scythian unique ranged cavalry. Fast and deadly.',
    icon: '🏹',
  },
  {
    id: 'sabumKibittum', name: 'Sabum Kibittum', class: 'melee', domain: 'land', era: 'ancient', cost: 40, maintenance: 0,
    strength: 22, movement: 2, sight: 2, uniqueTo: 'babylon', replaces: 'warrior',
    desc: 'Babylonian unique Warrior. Gains extra experience.',
    icon: '⚔',
  },
  {
    id: 'immortal', name: 'Immortal', class: 'melee', domain: 'land', era: 'classical', cost: 90, maintenance: 1,
    strength: 38, movement: 2, sight: 2, tech: 'ironWorking', resource: 'iron', uniqueTo: 'persia', replaces: 'swordsman',
    desc: 'Persian unique Swordsman. Heals faster.',
    icon: '🗡',
  },
  {
    id: 'voiChien', name: 'Voi Chiến', class: 'ranged', domain: 'land', era: 'medieval', cost: 140, maintenance: 1,
    strength: 35, rangedStrength: 45, range: 2, movement: 2, sight: 2, tech: 'machinery', uniqueTo: 'vietnam', replaces: 'crossbowman',
    desc: 'Vietnamese unique ranged unit. Stronger in rainforest and woods.',
    icon: '🏹',
  },
];

export const UNIT_BY_ID: Record<string, UnitDef> = Object.fromEntries(UNITS.map((u) => [u.id, u]));

export const PROMOTIONS: PromotionDef[] = [
  // melee
  { id: 'battlecry', name: 'Battlecry', class: ['melee', 'antiCavalry'], desc: '+5 Combat Strength.', strength: 5 },
  { id: 'tortoise', name: 'Tortoise', class: ['melee', 'antiCavalry'], desc: '+10 Defense Strength when defending.', defense: 10 },
  { id: 'commando', name: 'Commando', class: ['melee', 'antiCavalry'], desc: '+1 Movement.', movement: 1 },
  { id: 'zweihander', name: 'Zweihänder', class: ['melee'], desc: '+7 Combat Strength.', strength: 7 },
  // ranged
  { id: 'volley', name: 'Volley', class: ['ranged', 'navalRanged'], desc: '+5 Ranged Strength.', rangedStrength: 5 },
  { id: 'arrowStorm', name: 'Arrow Storm', class: ['ranged'], desc: '+7 Ranged Strength.', rangedStrength: 7 },
  { id: 'incendiaries', name: 'Incendiaries', class: ['ranged', 'siege'], desc: '+10 Combat Strength versus cities.', vsCity: 10 },
  { id: 'garrison', name: 'Garrison', class: ['ranged'], desc: '+10 Defense Strength.', defense: 10 },
  // anti-cavalry
  { id: 'echelon', name: 'Echelon', class: ['antiCavalry'], desc: '+10 Combat Strength versus cavalry.', strength: 3 },
  { id: 'square', name: 'Square', class: ['antiCavalry'], desc: '+10 Defense Strength.', defense: 10 },
  { id: 'thrust', name: 'Thrust', class: ['antiCavalry'], desc: '+5 Combat Strength.', strength: 5 },
  // cavalry
  { id: 'caparison', name: 'Caparison', class: ['cavalry'], desc: '+10 Defense Strength.', defense: 10 },
  { id: 'depredation', name: 'Depredation', class: ['cavalry'], desc: '+5 Combat Strength.', strength: 5 },
  { id: 'doubleEnvelopment', name: 'Double Envelopment', class: ['cavalry'], desc: '+7 Combat Strength.', strength: 7 },
  { id: 'pursuit', name: 'Pursuit', class: ['cavalry'], desc: '+1 Movement.', movement: 1 },
  // siege
  { id: 'grapplers', name: 'Grapplers', class: ['siege'], desc: '+10 Combat Strength versus cities.', vsCity: 10 },
  { id: 'shrapnel', name: 'Shrapnel', class: ['siege'], desc: '+5 Ranged Strength.', rangedStrength: 5 },
  { id: 'crewWeapons', name: 'Crew Weapons', class: ['siege'], desc: '+7 Ranged Strength.', rangedStrength: 7 },
  // naval
  { id: 'reinforcedHull', name: 'Reinforced Hull', class: ['navalMelee', 'navalRanged'], desc: '+10 Defense Strength.', defense: 10 },
  { id: 'helmsman', name: 'Helmsman', class: ['navalMelee', 'navalRanged'], desc: '+1 Movement.', movement: 1 },
  { id: 'lineOfBattle', name: 'Line of Battle', class: ['navalMelee', 'navalRanged'], desc: '+5 Combat Strength.', strength: 5 },
  // scout
  { id: 'ranger', name: 'Ranger', class: ['scout'], desc: '+5 Combat Strength.', strength: 5 },
  { id: 'alpine', name: 'Alpine', class: ['scout'], desc: '+1 Movement.', movement: 1 },
  { id: 'sentry', name: 'Sentry', class: ['scout'], desc: '+1 Sight.', heal: 0 },
];

export const PROMOTION_BY_ID: Record<string, PromotionDef> = Object.fromEntries(PROMOTIONS.map((p) => [p.id, p]));
