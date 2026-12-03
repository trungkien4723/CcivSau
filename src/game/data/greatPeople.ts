import type { GreatPersonDef } from '../types';

export const GREAT_PEOPLE: GreatPersonDef[] = [
  // ---------------------------------------------------------------- Scientists
  {
    id: 'aryabhata', name: 'Aryabhata', class: 'scientist', era: 'classical', cost: 60,
    effect: 'Triggers the Eureka moment for 3 random technologies from the Classical or Medieval era.',
    desc: 'Activate to trigger three random Classical or Medieval technology Eurekas.',
    activationUnitType: 'greatScientist', activationCharges: 1,
    randomTechBoostEras: ['classical', 'medieval'], randomTechBoostCount: 3,
  },
  {
    id: 'euclid', name: 'Euclid', class: 'scientist', era: 'classical', cost: 60,
    effect: 'Triggers the Mathematics Eureka and a random Medieval technology Eureka.',
    desc: 'Activate on a Campus to trigger the Mathematics Eureka and a random Medieval technology Eureka.',
    activationDistrict: 'campus', activationUnitType: 'greatScientist', activationCharges: 1,
    activationEffects: { techBoost: 'mathematics' }, randomTechBoostEra: 'medieval',
  },
  {
    id: 'hildegardOfBingen', name: 'Hildegard of Bingen', class: 'scientist', era: 'medieval', cost: 120,
    effect: 'The chosen Holy Site also provides Science equal to its Faith adjacency bonus. Gain 100 Faith.',
    desc: 'Activate on a Holy Site. Its Faith adjacency bonus also provides Science, and you gain 100 Faith.',
    activationDistrict: 'holySite', activationUnitType: 'greatScientist', activationCharges: 1,
    activationEffects: { districtFaithAdjacencyScience: true, instantYields: { faith: 100 } },
  },
  {
    id: 'galileoGalilei', name: 'Galileo Galilei', class: 'scientist', era: 'renaissance', cost: 240,
    effect: 'Gain 250 Science (Standard speed) for each adjacent Mountain tile.',
    desc: 'Activate on a tile adjacent to one or more Mountains to gain Science for each adjacent Mountain.',
    activationUnitType: 'greatScientist', activationCharges: 1,
    activationTerrainAdjacency: { terrain: 'mountain', countAtLeast: 1 },
    activationEffects: { sciencePerAdjacentMountainStandardSpeed: 250 },
  },
  {
    id: 'ibnKhaldun', requiresContentPack: 'babylon', name: 'Ibn Khaldun', class: 'scientist', era: 'renaissance', cost: 240,
    effect: 'The chosen Campus gains +2 Housing and +1 Amenity. Increases positive non-Food yield benefits from Happiness by 40%.',
    desc: 'Activate on a Campus to add +2 Housing and +1 Amenity there, and increase positive non-Food yield bonuses from Amenities by 40% empirewide.',
    activationDistrict: 'campus', activationUnitType: 'greatScientist', activationCharges: 1,
    activationEffects: { districtHousing: 2, districtAmenities: 1, amenityYieldBonusPct: 40 },
  },
  {
    id: 'hypatia', name: 'Hypatia', class: 'scientist', era: 'classical', cost: 90,
    effect: 'Instantly builds a Library in this Campus; all Libraries provide +1 Science.',
    desc: 'Activate on a Campus. Instantly builds a Library there and permanently adds +1 Science to all your Libraries.',
    activationDistrict: 'campus', activationUnitType: 'greatScientist', activationCharges: 1,
    freeDistrictBuildings: ['library'], buildingYieldBonus: { buildingId: 'library', yields: { science: 1 } },
  },
  {
    id: 'newton', name: 'Isaac Newton', class: 'scientist', era: 'renaissance', cost: 220,
    effect: 'Instantly builds a Library and University in this Campus; all Universities provide +2 Science.',
    desc: 'Activate on a Campus. Instantly builds a Library and University there and permanently adds +2 Science to all your Universities.',
    activationDistrict: 'campus', activationUnitType: 'greatScientist', activationCharges: 1,
    freeDistrictBuildings: ['library', 'university'], buildingYieldBonus: { buildingId: 'university', yields: { science: 2 } },
  },
  {
    id: 'einstein', name: 'Albert Einstein', class: 'scientist', era: 'modern', cost: 520,
    effect: 'Research Labs provide +4 Science. Triggers one random Modern or Atomic Eureka.',
    desc: 'Activate to permanently add +4 Science to all your Research Labs and trigger a random Modern or Atomic technology Eureka.',
    activationUnitType: 'greatScientist', activationCharges: 1,
    buildingYieldBonus: { buildingId: 'researchLab', yields: { science: 4 } },
    randomTechBoostEras: ['modern', 'atomic'], randomTechBoostCount: 1,
  },

  // ---------------------------------------------------------------- Engineers
  {
    id: 'biSheng', name: 'Bi Sheng', class: 'engineer', era: 'medieval', cost: 120,
    effect: 'This city can build one additional District beyond its Population limit. Triggers the Printing Eureka.',
    desc: 'Activate on a City Center. Adds one District to this city\'s Population limit and triggers the Eureka for Printing.',
    activationDistrict: 'cityCenter', activationUnitType: 'greatEngineer', activationCharges: 1,
    activationEffects: { districtCapacity: 1, techBoost: 'printing' },
  },
  {
    id: 'daVinci', name: 'Leonardo da Vinci', class: 'engineer', era: 'renaissance', cost: 220,
    effect: 'Workshops provide +3 Culture. Triggers a Eureka for one random Modern Era technology.',
    desc: 'Workshops across your civilization provide +3 Culture, and a random Modern Era Eureka is triggered.',
    activationDistrict: 'industrialZone', activationUnitType: 'greatEngineer', activationCharges: 1,
    workshopCultureBonus: 3, randomTechBoostEra: 'modern',
  },
  {
    id: 'jamesWatt', name: 'James Watt', class: 'engineer', era: 'industrial', cost: 360,
    effect: 'Instantly builds a Factory and Workshop in this Industrial Zone. Factories provide +2 Production.',
    desc: 'Activate on an Industrial Zone to instantly build a Factory and Workshop there and permanently add +2 Production to all Factories.',
    activationDistrict: 'industrialZone', activationUnitType: 'greatEngineer', activationCharges: 1,
    freeDistrictBuildings: ['factory', 'workshop'], buildingYieldBonus: { buildingId: 'factory', yields: { production: 2 } },
  },

  // ---------------------------------------------------------------- Merchants
  {
    id: 'zhangQian', name: 'Zhang Qian', class: 'merchant', era: 'classical', cost: 80,
    effect: '+1 Trade Route capacity. Foreign Trade Routes to this city provide +2 Gold to both cities.',
    desc: 'Activate in a Commercial Hub. Increases Trade Route capacity by 1; foreign routes to this city provide +2 Gold to both cities.',
    activationDistrict: 'commercialHub', activationUnitType: 'greatMerchant', activationCharges: 1,
    activationEffects: { foreignTradeRouteGoldBonus: 2 }, mods: { tradeRoutes: 1 },
  },
  {
    id: 'marcoPolo', name: 'Marco Polo', class: 'merchant', era: 'medieval', cost: 160,
    effect: 'Gain a free Trader in this city and +1 Trade Route capacity. Foreign Trade Routes to this city provide +2 Gold to both cities.',
    desc: 'Activate in a Commercial Hub to gain a Trader, increase Trade Route capacity by 1, and make foreign routes to this city provide +2 Gold to both cities.',
    activationDistrict: 'commercialHub', activationUnitType: 'greatMerchant', activationCharges: 1,
    activationEffects: { foreignTradeRouteGoldBonus: 2, freeUnit: 'trader' }, mods: { tradeRoutes: 1 },
  },
  {
    id: 'adamSmith', name: 'Adam Smith', class: 'merchant', era: 'industrial', cost: 360,
    effect: '+1 Economic policy slot in any government.',
    desc: 'Activate in a Commercial Hub to add one Economic policy slot to your governments.',
    activationDistrict: 'commercialHub', activationUnitType: 'greatMerchant', activationCharges: 1,
    mods: { extraEconomic: 1 },
  },
  {
    id: 'sarahBreedlove', name: 'Sarah Breedlove', class: 'merchant', era: 'modern', cost: 660,
    effect: '+25% Tourism towards civilizations you have a Trade Route to.',
    desc: 'International Trade Routes generate 25% more Tourism pressure towards their destination civilizations.',
    activationDistrict: 'commercialHub', activationUnitType: 'greatMerchant', activationCharges: 1,
    mods: { tradeRouteTourismPct: 25 },
  },
  {
    id: 'melittaBentz', name: 'Melitta Bentz', class: 'merchant', era: 'atomic', cost: 960,
    effect: '+25% Tourism towards civilizations you have a Trade Route to. +1 Trade Route capacity.',
    desc: 'International Trade Routes generate 25% more Tourism pressure towards their destination civilizations. Adds one Trade Route capacity.',
    activationDistrict: 'commercialHub', activationUnitType: 'greatMerchant', activationCharges: 1,
    mods: { tradeRouteTourismPct: 25, tradeRoutes: 1 },
  },
  {
    id: 'johnSpilsbury', requiresRuleset: 'riseAndFall', name: 'John Spilsbury', class: 'merchant', era: 'industrial', cost: 360,
    effect: 'Grants 1 copy of Toys, a unique Luxury resource that provides +4 Amenities.',
    desc: 'Activate in a Commercial Hub to gain one copy of Toys, a unique Luxury resource that provides +4 Amenities.',
    activationDistrict: 'commercialHub', activationUnitType: 'greatMerchant', activationCharges: 1,
    activationEffects: { luxuryResource: { resourceId: 'toys', copies: 1 } },
  },
  {
    id: 'helenaRubinstein', requiresRuleset: 'riseAndFall', name: 'Helena Rubinstein', class: 'merchant', era: 'atomic', cost: 960,
    effect: 'Grants 2 copies of Cosmetics, a unique Luxury resource that provides +4 Amenities.',
    desc: 'Activate in a Commercial Hub to gain two copies of Cosmetics, a unique Luxury resource that provides +4 Amenities.',
    activationDistrict: 'commercialHub', activationUnitType: 'greatMerchant', activationCharges: 1,
    activationEffects: { luxuryResource: { resourceId: 'cosmetics', copies: 2 } },
  },
  {
    id: 'leviStrauss', requiresRuleset: 'riseAndFall', name: 'Levi Strauss', class: 'merchant', era: 'atomic', cost: 960,
    effect: 'Grants 2 copies of Jeans, a unique Luxury resource that provides +4 Amenities.',
    desc: 'Activate in a Commercial Hub to gain two copies of Jeans, a unique Luxury resource that provides +4 Amenities.',
    activationDistrict: 'commercialHub', activationUnitType: 'greatMerchant', activationCharges: 1,
    activationEffects: { luxuryResource: { resourceId: 'jeans', copies: 2 } },
  },
  {
    id: 'esteeLauder', requiresRuleset: 'gatheringStorm', name: 'Estée Lauder', class: 'merchant', era: 'information', cost: 1320,
    effect: 'Grants 2 copies of Perfume, a unique Luxury resource that provides +6 Amenities.',
    desc: 'Activate in a Commercial Hub to gain two copies of Perfume, a unique Luxury resource that provides +6 Amenities.',
    activationDistrict: 'commercialHub', activationUnitType: 'greatMerchant', activationCharges: 1,
    activationEffects: { luxuryResource: { resourceId: 'perfume', copies: 2 } },
  },

  // ---------------------------------------------------------------- Generals
  {
    id: 'hannibalBarca', name: 'Hannibal Barca', class: 'general', era: 'classical', cost: 60,
    effect: 'Classical and Medieval land units within 2 tiles gain +5 Combat Strength and +1 Movement. Retire to grant 1 promotion level to a military land unit.',
    desc: 'Provides +5 Combat Strength and +1 Movement to Classical and Medieval land units within 2 tiles. Retire to grant one promotion level to an eligible military land unit within 2 tiles.',
    activationUnitType: 'greatGeneral', activationCharges: 1, retireUnitPromotion: true,
    militaryAura: { range: 2, unitEras: ['classical', 'medieval'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'genghisKhan', name: 'Genghis Khan', class: 'general', era: 'medieval', cost: 120,
    effect: 'Medieval and Renaissance land units within 2 tiles gain +5 Combat Strength and +1 Movement. Retire to grant 1 promotion level and +25% combat experience to a military land unit.',
    desc: 'Provides +5 Combat Strength and +1 Movement to Medieval and Renaissance land units within 2 tiles. Retire to grant one promotion level and +25% combat experience to an eligible military land unit within 2 tiles.',
    activationUnitType: 'greatGeneral', activationCharges: 1, retireUnitPromotion: true, retireUnitPromotionXpBonusPct: 25,
    militaryAura: { range: 2, unitEras: ['medieval', 'renaissance'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'aethelflaed', name: 'Æthelflæd', class: 'general', era: 'medieval', cost: 120,
    effect: 'Medieval and Renaissance land units within 2 tiles gain +5 Combat Strength and +1 Movement. In Standard Rules, retire to create a Knight; in Rise & Fall, retire on one of your City Centers to grant that city +2 Loyalty per turn.',
    desc: 'Provides +5 Combat Strength and +1 Movement to Medieval and Renaissance land units within 2 tiles. In Standard Rules, retire to create a Knight; in Rise & Fall, retire on one of your City Centers to grant that city +2 Loyalty per turn.',
    activationUnitType: 'greatGeneral', activationCharges: 1, retireFreeUnit: 'knight', retireCityLoyaltyPerTurn: 2,
    militaryAura: { range: 2, unitEras: ['medieval', 'renaissance'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'boudica', name: 'Boudica', class: 'general', era: 'classical', cost: 60,
    effect: 'Classical and Medieval land units within 2 tiles gain +5 Combat Strength and +1 Movement. Retire to convert adjacent Barbarian units to your control.',
    desc: 'Provides +5 Combat Strength and +1 Movement to Classical and Medieval land units within 2 tiles. Retire to convert all adjacent Barbarian units to your control.',
    activationUnitType: 'greatGeneral', activationCharges: 1, retireConvertBarbarians: true,
    militaryAura: { range: 2, unitEras: ['classical', 'medieval'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'sunTzu', name: 'Sun Tzu', class: 'general', era: 'classical', cost: 80,
    effect: 'Classical and Medieval land units within 2 tiles gain +5 Combat Strength and +1 Movement. Can create The Art of War, a Great Work of Writing.',
    desc: 'Provides +5 Combat Strength and +1 Movement to Classical and Medieval land units within 2 tiles. Activate at a district or Wonder with an empty Great Work slot to create The Art of War.',
    activationUnitType: 'greatGeneral', activationCharges: 1, greatWork: true, greatWorkCount: 1,
    greatWorkType: 'writing', greatWorkTitles: ['The Art of War'], greatWorkYieldBonus: { culture: 2, tourism: 2 },
    militaryAura: { range: 2, unitEras: ['classical', 'medieval'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'elCid', name: 'El Cid', class: 'general', era: 'medieval', cost: 160,
    effect: 'Retire to form a Corps from one military land unit. Medieval and Renaissance land units within 2 tiles gain +5 Combat Strength and +1 Movement.',
    desc: 'Retire to form a Corps from a military land unit. Provides +5 Combat Strength and +1 Movement to Medieval and Renaissance land units within 2 tiles.',
    activationUnitType: 'greatGeneral', activationCharges: 1, retireToFormationSize: 2,
    militaryAura: { range: 2, unitEras: ['medieval', 'renaissance'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'jeanneDArc', name: "Jeanne d'Arc", class: 'general', era: 'renaissance', cost: 240,
    effect: 'Renaissance and Industrial land units within 2 tiles gain +5 Combat Strength and +1 Movement. Retire to create a Relic for one of your cities.',
    desc: "Provides +5 Combat Strength and +1 Movement to Renaissance and Industrial land units within 2 tiles. Retire to create a Relic in an available slot in one of your cities.",
    activationUnitType: 'greatGeneral', activationCharges: 1, retireRelic: true,
    militaryAura: { range: 2, unitEras: ['renaissance', 'industrial'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'anaNzinga', name: 'Ana Nzinga', class: 'general', era: 'renaissance', cost: 240,
    effect: 'Renaissance and Industrial land units within 2 tiles gain +5 Combat Strength and +1 Movement. Retire to gain 1 Envoy.',
    desc: 'Provides +5 Combat Strength and +1 Movement to Renaissance and Industrial land units within 2 tiles. Retire to gain one Envoy.',
    activationUnitType: 'greatGeneral', activationCharges: 1, retireEnvoys: 1,
    militaryAura: { range: 2, unitEras: ['renaissance', 'industrial'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'gustavusAdolphus', name: 'Gustavus Adolphus', class: 'general', era: 'renaissance', cost: 240,
    effect: 'Renaissance and Industrial land units within 2 tiles gain +5 Combat Strength and +1 Movement. Retire to create a Bombard with 1 promotion level.',
    desc: 'Provides +5 Combat Strength and +1 Movement to Renaissance and Industrial land units within 2 tiles. Retire to create a Bombard with one free promotion level.',
    activationUnitType: 'greatGeneral', activationCharges: 1, retireFreeUnit: 'bombard', retireFreeUnitPromotionLevels: 1,
    militaryAura: { range: 2, unitEras: ['renaissance', 'industrial'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'johnMonash', name: 'John Monash', class: 'general', era: 'modern', cost: 660,
    effect: 'Modern and Atomic land units within 2 tiles gain +5 Combat Strength and +1 Movement. Retire to grant 1 promotion level and +75% combat experience to a military land unit.',
    desc: 'Provides +5 Combat Strength and +1 Movement to Modern and Atomic land units within 2 tiles. Retire to grant one promotion level and +75% combat experience to an eligible military land unit within 2 tiles.',
    activationUnitType: 'greatGeneral', activationCharges: 1, retireUnitPromotion: true, retireUnitPromotionXpBonusPct: 75,
    militaryAura: { range: 2, unitEras: ['modern', 'atomic'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'marinaRaskova', name: 'Marina Raskova', class: 'general', era: 'modern', cost: 660,
    effect: 'Modern and Atomic land units within 2 tiles gain +5 Combat Strength and +1 Movement. Retire on an Aerodrome to permanently add 1 aircraft slot to it.',
    desc: 'Provides +5 Combat Strength and +1 Movement to Modern and Atomic land units within 2 tiles. Retire on an Aerodrome to add one aircraft slot to that district.',
    activationDistrict: 'aerodrome', activationUnitType: 'greatGeneral', activationCharges: 1, retireAircraftSlots: 1,
    militaryAura: { range: 2, unitEras: ['modern', 'atomic'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'sudirman', name: 'Sudirman', class: 'general', era: 'atomic', cost: 960,
    effect: 'Atomic and Information era land units within 2 tiles gain +5 Combat Strength and +1 Movement. Retire to grant 1 promotion level and +100% combat experience to a military land unit.',
    desc: 'Provides +5 Combat Strength and +1 Movement to Atomic and Information era land units within 2 tiles. Retire to grant one promotion level and +100% combat experience to an eligible military land unit within 2 tiles.',
    activationUnitType: 'greatGeneral', activationCharges: 1, retireUnitPromotion: true, retireUnitPromotionXpBonusPct: 100,
    militaryAura: { range: 2, unitEras: ['atomic', 'information'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'georgyZhukov', name: 'Georgy Zhukov', class: 'general', era: 'atomic', cost: 960,
    effect: 'Atomic and Information era land units within 2 tiles gain +5 Combat Strength and +1 Movement. Retire to give all land units +50% flanking bonus.',
    desc: 'Provides +5 Combat Strength and +1 Movement to Atomic and Information era land units within 2 tiles. Retire to increase the flanking bonus of all land units by 50%.',
    activationUnitType: 'greatGeneral', activationCharges: 1, retireMods: { landFlankingBonusPct: 50 },
    militaryAura: { range: 2, unitEras: ['atomic', 'information'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'dwightEisenhower', name: 'Dwight Eisenhower', class: 'general', era: 'atomic', cost: 960,
    effect: 'Atomic and Information era land units within 2 tiles gain +5 Combat Strength and +1 Movement. Retire to permanently increase Production towards military units by +5%.',
    desc: 'Provides +5 Combat Strength and +1 Movement to Atomic and Information era land units within 2 tiles. Retire to permanently increase Production towards military units by 5%.',
    activationUnitType: 'greatGeneral', activationCharges: 1, retireMods: { militaryUnitProductionPct: 5 },
    militaryAura: { range: 2, unitEras: ['atomic', 'information'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'vijayaWimalaratne', name: 'Vijaya Wimalaratne', class: 'general', era: 'information', cost: 1320,
    effect: 'Information era land units within 2 tiles gain +5 Combat Strength and +1 Movement. Retire to grant 1 promotion level and +100% combat experience to a military land unit.',
    desc: 'Provides +5 Combat Strength and +1 Movement to Information era land units within 2 tiles. Retire to grant one promotion level and +100% combat experience to an eligible military land unit within 2 tiles.',
    activationUnitType: 'greatGeneral', activationCharges: 1, retireUnitPromotion: true, retireUnitPromotionXpBonusPct: 100,
    militaryAura: { range: 2, unitEras: ['information'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'ahmadShahMassoud', name: 'Ahmad Shah Massoud', class: 'general', era: 'information', cost: 1320,
    effect: 'Information era land units within 2 tiles gain +5 Combat Strength and +1 Movement. Retire to create a Modern AT unit with 1 promotion level.',
    desc: 'Provides +5 Combat Strength and +1 Movement to Information era land units within 2 tiles. Retire to create a Modern AT unit with one free promotion level.',
    activationUnitType: 'greatGeneral', activationCharges: 1, retireFreeUnit: 'modernAT', retireFreeUnitPromotionLevels: 1,
    militaryAura: { range: 2, unitEras: ['information'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'douglasMacArthur', requiresRuleset: 'riseAndFall', name: 'Douglas MacArthur', class: 'general', era: 'atomic', cost: 960,
    effect: 'Atomic and Information era land units within 2 tiles gain +5 Combat Strength and +1 Movement. Retire to create a Tank with 1 promotion level.',
    desc: 'Provides +5 Combat Strength and +1 Movement to Atomic and Information era land units within 2 tiles. Retire to create a Tank with one free promotion level.',
    activationUnitType: 'greatGeneral', activationCharges: 1, retireFreeUnit: 'tank', retireFreeUnitPromotionLevels: 1,
    militaryAura: { range: 2, unitEras: ['atomic', 'information'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'napoleon', name: 'Napoleon Bonaparte', class: 'general', era: 'industrial', cost: 360,
    effect: 'Retire to form an Army from one military land unit. Industrial and Modern land units within 2 tiles gain +5 Combat Strength and +1 Movement.',
    desc: 'Retire to form an Army from a military land unit. Provides +5 Combat Strength and +1 Movement to Industrial and Modern land units within 2 tiles.',
    activationUnitType: 'greatGeneral', activationCharges: 1, retireToFormationSize: 3,
    militaryAura: { range: 2, unitEras: ['industrial', 'modern'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'raniLakshmibai', name: 'Rani Lakshmibai', class: 'general', era: 'industrial', cost: 420,
    effect: 'Industrial and Modern land units within 2 tiles gain +5 Combat Strength and +1 Movement. Retire to create a Cavalry unit with 1 promotion level.',
    desc: 'Provides +5 Combat Strength and +1 Movement to Industrial and Modern land units within 2 tiles. Retire to create a Cavalry unit with one free promotion level.',
    activationUnitType: 'greatGeneral', activationCharges: 1, retireFreeUnit: 'cavalry', retireFreeUnitPromotionLevels: 1,
    militaryAura: { range: 2, unitEras: ['industrial', 'modern'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'samoriTure', name: 'Samori Touré', class: 'general', era: 'modern', cost: 660,
    effect: 'Modern and Atomic land units within 2 tiles gain +5 Combat Strength and +1 Movement. Retire to create an Infantry unit with 1 promotion level.',
    desc: 'Provides +5 Combat Strength and +1 Movement to Modern and Atomic land units within 2 tiles. Retire to create an Infantry unit with one free promotion level.',
    activationUnitType: 'greatGeneral', activationCharges: 1, retireFreeUnit: 'infantry', retireFreeUnitPromotionLevels: 1,
    militaryAura: { range: 2, unitEras: ['modern', 'atomic'], combatStrength: 5, movement: 1 },
  },

  // ---------------------------------------------------------------- Admirals
  {
    id: 'artemisia', name: 'Artemisia', class: 'admiral', era: 'classical', cost: 80,
    effect: 'Classical and Medieval naval units within 2 tiles gain +5 Combat Strength and +1 Movement. Retire to grant 1 promotion level to a military naval unit.',
    desc: 'Provides +5 Combat Strength and +1 Movement to Classical and Medieval naval units within 2 tiles. Retire to grant one promotion level to an eligible naval military unit within 2 tiles.',
    activationUnitType: 'greatAdmiral', activationCharges: 1, retireNavalUnitPromotion: true,
    militaryAura: { domain: 'sea', range: 2, unitEras: ['classical', 'medieval'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'gaiusDuilius', name: 'Gaius Duilius', class: 'admiral', era: 'classical', cost: 80,
    effect: 'Classical and Medieval naval units within 2 tiles gain +5 Combat Strength and +1 Movement. Retire to form a Fleet from one military naval unit.',
    desc: 'Provides +5 Combat Strength and +1 Movement to Classical and Medieval naval units within 2 tiles. Retire to form a Fleet from an eligible naval military unit within 2 tiles.',
    activationUnitType: 'greatAdmiral', activationCharges: 1, retireToFleet: true,
    militaryAura: { domain: 'sea', range: 2, unitEras: ['classical', 'medieval'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'hannoNavigator', requiresContentPack: 'babylon', name: 'Hanno the Navigator', class: 'admiral', era: 'classical', cost: 80,
    effect: 'Retire to create a Galley with +2 Movement. Classical and Medieval naval units within 2 tiles gain +5 Combat Strength and +1 Movement.',
    desc: 'Retire to create a Galley with +2 Movement. Provides +5 Combat Strength and +1 Movement to Classical and Medieval naval units within 2 tiles.',
    activationUnitType: 'greatAdmiral', activationCharges: 1, retireFreeUnit: 'galley', retireFreeUnitMovementBonus: 2,
    militaryAura: { domain: 'sea', range: 2, unitEras: ['classical', 'medieval'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'leifErikson', name: 'Leif Erikson', class: 'admiral', era: 'medieval', cost: 160,
    effect: 'Retire to allow all naval units to enter Ocean tiles without Cartography. Medieval and Renaissance naval units within 2 tiles gain +5 Combat Strength and +1 Movement.',
    desc: 'Retire to allow all naval units to enter Ocean tiles without Cartography. Provides +5 Combat Strength and +1 Movement to Medieval and Renaissance naval units within 2 tiles.',
    activationUnitType: 'greatAdmiral', activationCharges: 1, retireMods: { navalOceanAccess: 1 },
    militaryAura: { domain: 'sea', range: 2, unitEras: ['medieval', 'renaissance'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'rajendraChola', requiresRuleset: 'gatheringStorm', name: 'Rajendra Chola', class: 'admiral', era: 'medieval', cost: 160,
    effect: 'Retire to gain 50 Gold (Standard speed) and grant military units +40% rewards for plundering sea Trade Routes. Medieval and Renaissance naval units within 2 tiles gain +5 Combat Strength and +1 Movement.',
    desc: 'Retire to gain 50 Gold and grant military units +40% rewards for plundering sea Trade Routes. Provides +5 Combat Strength and +1 Movement to Medieval and Renaissance naval units within 2 tiles.',
    activationUnitType: 'greatAdmiral', activationCharges: 1, retireGoldStandardSpeed: 50,
    retireMods: { seaTradeRoutePlunderPct: 40 },
    militaryAura: { domain: 'sea', range: 2, unitEras: ['medieval', 'renaissance'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'yiSunSin', name: 'Yi Sun-sin', class: 'admiral', era: 'renaissance', cost: 240,
    effect: 'Retire to instantly create an Ironclad with 1 promotion level. Renaissance and Industrial naval units within 2 tiles gain +5 Combat Strength and +1 Movement.',
    desc: 'Retire to create an Ironclad with one free promotion level. Provides +5 Combat Strength and +1 Movement to Renaissance and Industrial naval units within 2 tiles.',
    activationUnitType: 'greatAdmiral', activationCharges: 1, retireFreeUnit: 'ironclad', retireFreeUnitPromotionLevels: 1,
    militaryAura: { domain: 'sea', range: 2, unitEras: ['renaissance', 'industrial'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'ferdinandMagellan', requiresRuleset: 'riseAndFall', name: 'Ferdinand Magellan', class: 'admiral', era: 'renaissance', cost: 240,
    effect: 'Retire on a Luxury Resource to gain 300 Gold (Standard speed) and grant one free copy of that Luxury to your Capital.',
    desc: 'Retire on a tile with a Luxury Resource. Gain 300 Gold and add one permanent copy of that resource to your civilization.',
    activationUnitType: 'greatAdmiral', activationCharges: 1,
    retireGoldStandardSpeed: 300, retireLuxuryResourceFromTile: true,
    militaryAura: { domain: 'sea', range: 2, unitEras: ['renaissance', 'industrial'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'themistocles', name: 'Themistocles', class: 'admiral', era: 'classical', cost: 80,
    effect: 'Retire to instantly create a Quadrireme and grant +20% Production toward Naval Ranged units. Classical and Medieval naval units within 2 tiles gain +5 Combat Strength and +1 Movement.',
    desc: 'Retire to create a Quadrireme and grant +20% Production toward Naval Ranged units. Provides +5 Combat Strength and +1 Movement to Classical and Medieval naval units within 2 tiles.',
    activationUnitType: 'greatAdmiral', activationCharges: 1, retireFreeUnit: 'quadrireme', retireMods: { navalRangedProductionPct: 20 },
    militaryAura: { domain: 'sea', range: 2, unitEras: ['classical', 'medieval'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'zhengHe', name: 'Zheng He', class: 'admiral', era: 'medieval', cost: 160,
    effect: 'Retire to gain 1 Envoy. Medieval and Renaissance naval units within 2 tiles gain +5 Combat Strength and +1 Movement.',
    desc: 'Retire to gain one Envoy. Provides +5 Combat Strength and +1 Movement to Medieval and Renaissance naval units within 2 tiles.',
    activationUnitType: 'greatAdmiral', activationCharges: 1, retireEnvoys: 1,
    militaryAura: { domain: 'sea', range: 2, unitEras: ['medieval', 'renaissance'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'himerios', requiresRuleset: 'riseAndFall', requiresContentPack: 'babylon', name: 'Himerios', class: 'admiral', era: 'medieval', cost: 160,
    effect: 'Retire to grant 1 promotion level and +25% Combat Experience to a military naval unit. Medieval and Renaissance naval units within 2 tiles gain +5 Combat Strength and +1 Movement.',
    desc: 'Retire to grant one promotion level and +25% Combat Experience to a military naval unit within 2 tiles. Provides +5 Combat Strength and +1 Movement to Medieval and Renaissance naval units within 2 tiles.',
    activationUnitType: 'greatAdmiral', activationCharges: 1, retireUnitPromotion: true, retireUnitPromotionXpBonusPct: 25,
    militaryAura: { domain: 'sea', range: 2, unitEras: ['medieval', 'renaissance'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'francisDrake', name: 'Francis Drake', class: 'admiral', era: 'renaissance', cost: 240,
    effect: 'Retire to gain 75 Gold (Standard speed) and grant military units +50% rewards for plundering sea Trade Routes. Renaissance and Industrial naval units within 2 tiles gain +5 Combat Strength and +1 Movement.',
    desc: 'Retire to gain 75 Gold and grant military units +50% sea Trade Route plunder rewards. Provides +5 Combat Strength and +1 Movement to Renaissance and Industrial naval units within 2 tiles.',
    activationUnitType: 'greatAdmiral', activationCharges: 1, retireGoldStandardSpeed: 75,
    retireMods: { seaTradeRoutePlunderPct: 50 },
    militaryAura: { domain: 'sea', range: 2, unitEras: ['renaissance', 'industrial'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'santaCruz', name: 'Santa Cruz', class: 'admiral', era: 'renaissance', cost: 240,
    effect: 'Retire to form an Armada from one military naval unit. Renaissance and Industrial naval units within 2 tiles gain +5 Combat Strength and +1 Movement.',
    desc: 'Retire to form an Armada from an eligible military naval unit. Provides +5 Combat Strength and +1 Movement to Renaissance and Industrial naval units within 2 tiles.',
    activationUnitType: 'greatAdmiral', activationCharges: 1, retireToArmada: true,
    militaryAura: { domain: 'sea', range: 2, unitEras: ['renaissance', 'industrial'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'laskarinaBouboulina', name: 'Laskarina Bouboulina', class: 'admiral', era: 'industrial', cost: 420,
    effect: 'Retire to grant 1 promotion level and +50% Combat Experience to a military naval unit. Industrial and Modern naval units within 2 tiles gain +5 Combat Strength and +1 Movement.',
    desc: 'Grant one promotion level and +50% Combat Experience to an eligible naval military unit. Provides +5 Combat Strength and +1 Movement to Industrial and Modern naval units within 2 tiles.',
    activationUnitType: 'greatAdmiral', activationCharges: 1, retireUnitPromotion: true, retireUnitPromotionXpBonusPct: 50,
    militaryAura: { domain: 'sea', range: 2, unitEras: ['industrial', 'modern'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'nelson', name: 'Horatio Nelson', class: 'admiral', era: 'industrial', cost: 360,
    effect: 'Retire in a Harbor to instantly build a Lighthouse and Shipyard there, and give all naval units +50% flanking bonus. Industrial and Modern naval units within 2 tiles gain +5 Combat Strength and +1 Movement.',
    desc: 'Retire in a completed, unpillaged Harbor to instantly build its Lighthouse and Shipyard and give all naval units +50% flanking bonus. Provides +5 Combat Strength and +1 Movement to Industrial and Modern naval units within 2 tiles.',
    activationDistrict: 'harbor', activationUnitType: 'greatAdmiral', activationCharges: 1,
    freeDistrictBuildings: ['lighthouse', 'shipyard'], retireMods: { navalFlankingBonusPct: 50 },
    militaryAura: { domain: 'sea', range: 2, unitEras: ['industrial', 'modern'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'chingShih', name: 'Ching Shih', class: 'admiral', era: 'industrial', cost: 420,
    effect: 'Retire to gain 100 Gold (Standard speed) and grant military units +60% rewards for plundering sea Trade Routes. Industrial and Modern naval units within 2 tiles gain +5 Combat Strength and +1 Movement.',
    desc: 'Retire to gain 100 Gold and grant military units +60% sea Trade Route plunder rewards. Provides +5 Combat Strength and +1 Movement to Industrial and Modern naval units within 2 tiles.',
    activationUnitType: 'greatAdmiral', activationCharges: 1, retireGoldStandardSpeed: 100,
    retireMods: { seaTradeRoutePlunderPct: 60 },
    militaryAura: { domain: 'sea', range: 2, unitEras: ['industrial', 'modern'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'franzVonHipper', name: 'Franz von Hipper', class: 'admiral', era: 'modern', cost: 660,
    effect: 'Retire to create a Battleship with 1 promotion level. Modern and Atomic naval units within 2 tiles gain +5 Combat Strength and +1 Movement.',
    desc: 'Retire to create a Battleship with one free promotion level. Provides +5 Combat Strength and +1 Movement to Modern and Atomic naval units within 2 tiles.',
    activationUnitType: 'greatAdmiral', activationCharges: 1, retireFreeUnit: 'battleship', retireFreeUnitPromotionLevels: 1,
    militaryAura: { domain: 'sea', range: 2, unitEras: ['modern', 'atomic'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'joaquimMarquesLisboa', name: 'Joaquim Marques Lisboa', class: 'admiral', era: 'modern', cost: 660,
    effect: 'Retire to accumulate 25% less War Weariness. Modern and Atomic naval units within 2 tiles gain +5 Combat Strength and +1 Movement.',
    desc: 'Accumulate 25% less War Weariness. Provides +5 Combat Strength and +1 Movement to Modern and Atomic naval units within 2 tiles.',
    activationUnitType: 'greatAdmiral', activationCharges: 1, retireMods: { warWearinessReductionPct: 25 },
    militaryAura: { domain: 'sea', range: 2, unitEras: ['modern', 'atomic'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'togoHeihachiro', name: 'Tōgō Heihachirō', class: 'admiral', era: 'modern', cost: 660,
    effect: 'Retire to grant 1 promotion level and +75% Combat Experience to a military naval unit. Modern and Atomic naval units within 2 tiles gain +5 Combat Strength and +1 Movement.',
    desc: 'Grant one promotion level and +75% Combat Experience to an eligible naval military unit. Provides +5 Combat Strength and +1 Movement to Modern and Atomic naval units within 2 tiles.',
    activationUnitType: 'greatAdmiral', activationCharges: 1, retireUnitPromotion: true, retireUnitPromotionXpBonusPct: 75,
    militaryAura: { domain: 'sea', range: 2, unitEras: ['modern', 'atomic'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'chesterNimitz', name: 'Chester Nimitz', class: 'admiral', era: 'atomic', cost: 900,
    effect: 'Retire to grant +20% Production toward Naval Raider units. Atomic and Information naval units within 2 tiles gain +5 Combat Strength and +1 Movement.',
    desc: 'Retire to grant +20% Production toward Naval Raider units. Provides +5 Combat Strength and +1 Movement to Atomic and Information naval units within 2 tiles.',
    activationUnitType: 'greatAdmiral', activationCharges: 1, retireMods: { navalRaiderProductionPct: 20 },
    militaryAura: { domain: 'sea', range: 2, unitEras: ['atomic', 'information'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'graceHopper', name: 'Grace Hopper', class: 'admiral', era: 'atomic', cost: 960,
    effect: 'Retire to trigger the Eureka for 1 random Atomic or Information technology. Atomic and Information naval units within 2 tiles gain +5 Combat Strength and +1 Movement.',
    desc: 'Trigger the Eureka for one random eligible Atomic or Information technology. Provides +5 Combat Strength and +1 Movement to Atomic and Information naval units within 2 tiles.',
    activationUnitType: 'greatAdmiral', activationCharges: 1, retireRandomTechBoostEras: ['atomic', 'information'],
    militaryAura: { domain: 'sea', range: 2, unitEras: ['atomic', 'information'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'sergeiGorshkov', name: 'Sergei Gorshkov', class: 'admiral', era: 'atomic', cost: 960,
    effect: 'Retire to grant 1 promotion level and +100% Combat Experience to a military naval unit. Atomic and Information naval units within 2 tiles gain +5 Combat Strength and +1 Movement.',
    desc: 'Grant one promotion level and +100% Combat Experience to an eligible naval military unit. Provides +5 Combat Strength and +1 Movement to Atomic and Information naval units within 2 tiles.',
    activationUnitType: 'greatAdmiral', activationCharges: 1, retireUnitPromotion: true, retireUnitPromotionXpBonusPct: 100,
    militaryAura: { domain: 'sea', range: 2, unitEras: ['atomic', 'information'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'clancyFernando', name: 'Clancy Fernando', class: 'admiral', era: 'information', cost: 1320,
    effect: 'Retire to grant 1 promotion level and +200% Combat Experience to a military naval unit. Information-era naval units within 2 tiles gain +5 Combat Strength and +1 Movement.',
    desc: 'Grant one promotion level and +200% Combat Experience to an eligible naval military unit. Provides +5 Combat Strength and +1 Movement to Information-era naval units within 2 tiles.',
    activationUnitType: 'greatAdmiral', activationCharges: 1, retireUnitPromotion: true, retireUnitPromotionXpBonusPct: 200,
    militaryAura: { domain: 'sea', range: 2, unitEras: ['information'], combatStrength: 5, movement: 1 },
  },
  {
    id: 'matthewPerry', requiresContentPack: 'babylon', name: 'Matthew Perry', class: 'admiral', era: 'modern', cost: 660,
    effect: 'Retire to become Suzerain of a selected City-State, removing all other civilizations’ Envoys there. This Great Person ignores closed borders. Modern and Atomic naval units within 2 tiles gain +5 Combat Strength and +1 Movement.',
    desc: 'Retire to become Suzerain of a selected discovered City-State and remove other civilizations’ Envoys there. This Great Person ignores closed borders. Provides +5 Combat Strength and +1 Movement to Modern and Atomic naval units within 2 tiles.',
    activationUnitType: 'greatAdmiral', activationCharges: 1, retireCityStateEnvoyTakeover: true, ignoresClosedBorders: true,
    militaryAura: { domain: 'sea', range: 2, unitEras: ['modern', 'atomic'], combatStrength: 5, movement: 1 },
  },

  // ---------------------------------------------------------------- Prophets
  {
    id: 'laozi', name: 'Laozi', class: 'prophet', era: 'classical', cost: 60,
    effect: 'Found a Religion', desc: 'Activate on a completed Holy Site or Stonehenge to found a Religion.',
  },
  {
    id: 'confucius', name: 'Confucius', class: 'prophet', era: 'classical', cost: 65,
    effect: 'Found a Religion', desc: 'Activate on a completed Holy Site or Stonehenge to found a Religion.',
  },
  {
    id: 'johnTheBaptist', name: 'John the Baptist', class: 'prophet', era: 'classical', cost: 70,
    effect: 'Found a Religion', desc: 'Activate on a completed Holy Site or Stonehenge to found a Religion.',
  },
  {
    id: 'siddharthaGautama', name: 'Siddhartha Gautama', class: 'prophet', era: 'classical', cost: 75,
    effect: 'Found a Religion', desc: 'Activate on a completed Holy Site or Stonehenge to found a Religion.',
  },
  {
    id: 'simonPeter', name: 'Simon Peter', class: 'prophet', era: 'classical', cost: 80,
    effect: 'Found a Religion', desc: 'Activate on a completed Holy Site or Stonehenge to found a Religion.',
  },
  {
    id: 'zoroaster', name: 'Zoroaster', class: 'prophet', era: 'classical', cost: 85,
    effect: 'Found a Religion', desc: 'Activate on a completed Holy Site or Stonehenge to found a Religion.',
  },
  {
    id: 'adiShankara', name: 'Adi Shankara', class: 'prophet', era: 'medieval', cost: 120,
    effect: 'Found a Religion', desc: 'Activate on a completed Holy Site or Stonehenge to found a Religion.',
  },
  {
    id: 'bodhidharma', name: 'Bodhidharma', class: 'prophet', era: 'medieval', cost: 130,
    effect: 'Found a Religion', desc: 'Activate on a completed Holy Site or Stonehenge to found a Religion.',
  },
  {
    id: 'irenaeus', name: 'Irenaeus', class: 'prophet', era: 'medieval', cost: 140,
    effect: 'Found a Religion', desc: 'Activate on a completed Holy Site or Stonehenge to found a Religion.',
  },
  {
    id: 'onoYasumaro', name: 'O no Yasumaro', class: 'prophet', era: 'medieval', cost: 150,
    effect: 'Found a Religion', desc: 'Activate on a completed Holy Site or Stonehenge to found a Religion.',
  },
  {
    id: 'songtsenGampo', name: 'Songtsen Gampo', class: 'prophet', era: 'medieval', cost: 160,
    effect: 'Found a Religion', desc: 'Activate on a completed Holy Site or Stonehenge to found a Religion.',
  },
  {
    id: 'hajiHuud', name: 'Haji Huud', class: 'prophet', era: 'renaissance', cost: 240,
    effect: 'Found a Religion', desc: 'Activate on a completed Holy Site or Stonehenge to found a Religion.',
  },
  {
    id: 'madhvaAcharya', name: 'Madhva Acharya', class: 'prophet', era: 'renaissance', cost: 250,
    effect: 'Found a Religion', desc: 'Activate on a completed Holy Site or Stonehenge to found a Religion.',
  },
  {
    id: 'martinLuther', name: 'Martin Luther', class: 'prophet', era: 'renaissance', cost: 260,
    effect: 'Found a Religion', desc: 'Activate on a completed Holy Site or Stonehenge to found a Religion.',
  },
  {
    id: 'thomasAquinas', name: 'Thomas Aquinas', class: 'prophet', era: 'renaissance', cost: 270,
    effect: 'Found a Religion', desc: 'Activate on a completed Holy Site or Stonehenge to found a Religion.',
  },
  {
    id: 'francisOfAssisi', name: 'Francis of Assisi', class: 'prophet', era: 'renaissance', cost: 280,
    effect: 'Found a Religion', desc: 'Activate on a completed Holy Site or Stonehenge to found a Religion.',
  },

  // ---------------------------------------------------------------- Writers
  {
    id: 'homer', name: 'Homer', class: 'writer', era: 'classical', cost: 60,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.',
    greatWork: true, greatWorkCount: 2, greatWorkTitles: ['The Odyssey', 'The Iliad'],
  },
  {
    id: 'shakespeare', name: 'William Shakespeare', class: 'writer', era: 'renaissance', cost: 240,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.',
    greatWork: true, greatWorkCount: 2, greatWorkTitles: ['Romeo and Juliet', 'Hamlet'],
  },
  {
    id: 'tolstoy', name: 'Leo Tolstoy', class: 'writer', era: 'industrial', cost: 420,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.',
    greatWork: true, greatWorkCount: 2, greatWorkTitles: ['War and Peace', 'Anna Karenina'],
  },
  {
    id: 'bhasa', name: 'Bhasa', class: 'writer', era: 'classical', cost: 60,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.', greatWork: true, greatWorkCount: 2, greatWorkTitles: ["The Madhyama Vyayoga", "Pratima-nataka"],
  },
  {
    id: 'ovid', name: 'Ovid', class: 'writer', era: 'classical', cost: 60,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.', greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Metamorphoses", "Heroides"],
  },
  {
    id: 'quYuan', name: 'Qu Yuan', class: 'writer', era: 'classical', cost: 60,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.', greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Chu Ci (Songs of Chu)", "Lament for Ying"],
  },
  {
    id: 'geoffreyChaucer', name: 'Geoffrey Chaucer', class: 'writer', era: 'medieval', cost: 120,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.', greatWork: true, greatWorkCount: 2, greatWorkTitles: ["The Canterbury Tales", "Troilus and Criseyde"],
  },
  {
    id: 'liBai', name: 'Li Bai', class: 'writer', era: 'medieval', cost: 120,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.', greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Drinking Alone by Moonlight", "In the Mountains on a Summer Day"],
  },
  {
    id: 'murasakiShikibu', name: 'Murasaki Shikibu', class: 'writer', era: 'medieval', cost: 120,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.', greatWork: true, greatWorkCount: 2, greatWorkTitles: ["The Diary of Lady Murasaki", "The Tale of Genji"],
  },
  {
    id: 'margaretCavendish', name: 'Margaret Cavendish', class: 'writer', era: 'renaissance', cost: 240,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.', greatWork: true, greatWorkCount: 2, greatWorkTitles: ["The Blazing World", "Observations upon Experimental Philosophy"],
  },
  {
    id: 'miguelDeCervantes', name: 'Miguel de Cervantes', class: 'writer', era: 'renaissance', cost: 240,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.', greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Don Quixote", "Novelas Ejemplares (Exemplary Novels)"],
  },
  {
    id: 'niccoloMachiavelli', name: 'Niccolò Machiavelli', class: 'writer', era: 'renaissance', cost: 240,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.', greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Discourses on Livy", "The Prince"],
  },
  {
    id: 'marieCatherineDAulnoy', name: "Marie-Catherine d'Aulnoy", class: 'writer', era: 'renaissance', cost: 240,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.', greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Fair Goldilocks", "The Dolphin"],
  },
  {
    id: 'alexanderPushkin', name: 'Alexander Pushkin', class: 'writer', era: 'industrial', cost: 420,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.', greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Eugene Onegin", "Boris Godunov"],
  },
  {
    id: 'edgarAllanPoe', name: 'Edgar Allan Poe', class: 'writer', era: 'industrial', cost: 420,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.', greatWork: true, greatWorkCount: 2, greatWorkTitles: ["The Tell-Tale Heart", "The Raven"],
  },
  {
    id: 'janeAusten', name: 'Jane Austen', class: 'writer', era: 'industrial', cost: 420,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.', greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Pride and Prejudice", "Sense and Sensibility"],
  },
  {
    id: 'johannWolfgangVonGoethe', name: 'Johann Wolfgang von Goethe', class: 'writer', era: 'industrial', cost: 420,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.', greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Faust", "The Sorrows of Young Werther"],
  },
  {
    id: 'maryShelley', name: 'Mary Shelley', class: 'writer', era: 'industrial', cost: 420,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.', greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Frankenstein", "The Last Man"],
  },
  {
    id: 'jamesJoyce', name: 'James Joyce', class: 'writer', era: 'modern', cost: 660,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.', greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Ulysses", "Dubliners"],
  },
  {
    id: 'emilyDickinson', name: 'Emily Dickinson', class: 'writer', era: 'modern', cost: 660,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.', greatWork: true, greatWorkCount: 2, greatWorkTitles: ["A Bird came down", "Success is counted sweetest"],
  },
  {
    id: 'markTwain', name: 'Mark Twain', class: 'writer', era: 'modern', cost: 660,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.', greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Adventures of Huckleberry Finn", "The Adventures of Tom Sawyer"],
  },
  {
    id: 'fScottFitzgerald', name: 'F. Scott Fitzgerald', class: 'writer', era: 'modern', cost: 660,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.', greatWork: true, greatWorkCount: 2, greatWorkTitles: ["This Side of Paradise", "The Beautiful and Damned"],
  },
  {
    id: 'hGWells', name: 'H. G. Wells', class: 'writer', era: 'atomic', cost: 960,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.', greatWork: true, greatWorkCount: 2, greatWorkTitles: ["The War of the Worlds", "The Time Machine"],
  },
  {
    id: 'rabindranathTagore', name: 'Rabindranath Tagore', class: 'writer', era: 'atomic', cost: 960,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.', greatWork: true, greatWorkCount: 2, greatWorkTitles: ["The Home and the World", "The Gardener"],
  },
  {
    id: 'karelCapek', name: 'Karel Čapek', class: 'writer', era: 'information', cost: 1320,
    effect: '+2 Great Works of Writing', desc: 'Creates two Great Works of Writing.', greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Rossum’s Universal Robots (R.U.R.)", "War with the Newts"],
  },

  // ---------------------------------------------------------------- Artists
  {
    id: 'andreiRublev', name: 'Andrei Rublev', class: 'artist', era: 'renaissance', cost: 240,
    effect: '+3 Great Works of Art', desc: 'Creates three Great Works of Art.', greatWork: true, greatWorkCount: 3, greatWorkTitles: ["Annunciation", "Saviour in Glory", "Ascension"], greatWorkSubtypes: ["religious", "religious", "religious"],
  },
  {
    id: 'donatello', name: 'Donatello', class: 'artist', era: 'renaissance', cost: 240,
    effect: '+3 Great Works of Art', desc: 'Creates three Great Works of Art.', greatWork: true, greatWorkCount: 3, greatWorkTitles: ["Saint Mark", "Equestrian Statue of Gattamelata", "Judith Slaying Holofernes"], greatWorkSubtypes: ["sculpture", "sculpture", "sculpture"],
  },
  {
    id: 'hieronymusBosch', name: 'Hieronymus Bosch', class: 'artist', era: 'renaissance', cost: 240,
    effect: '+3 Great Works of Art', desc: 'Creates three Great Works of Art.', greatWork: true, greatWorkCount: 3, greatWorkTitles: ["The Garden of Earthly Delights", "The Last Judgement", "The Haywain Triptych"], greatWorkSubtypes: ["religious", "religious", "religious"],
  },
  {
    id: 'michelangelo', name: 'Michelangelo', class: 'artist', era: 'renaissance', cost: 220,
    effect: '+3 Great Works of Art', desc: 'A masterpiece for the ages.',
    greatWork: true, greatWorkCount: 3, greatWorkTitles: ["Sistine Chapel Ceiling", "Pietà", "David"], greatWorkSubtypes: ["religious", "sculpture", "sculpture"],
  },
  {
    id: 'rembrandt', name: 'Rembrandt', class: 'artist', era: 'renaissance', cost: 260,
    effect: '+3 Great Works of Art', desc: 'Light and shadow become immortal.',
    greatWork: true, greatWorkCount: 3, greatWorkTitles: ["Andries de Graeff", "Agatha Bas", "Abraham and Isaac"], greatWorkSubtypes: ["portrait", "portrait", "religious"],
  },
  {
    id: 'elGreco', name: 'El Greco', class: 'artist', era: 'industrial', cost: 420,
    effect: '+3 Great Works of Art', desc: 'Creates three Great Works of Art.', greatWork: true, greatWorkCount: 3, greatWorkTitles: ["Adoration of the Magi", "The Assumption of the Virgin", "View of Toledo"], greatWorkSubtypes: ["religious", "religious", "landscape"],
  },
  {
    id: 'qiuYing', name: 'Qiu Ying', class: 'artist', era: 'industrial', cost: 420,
    effect: '+3 Great Works of Art', desc: 'Creates three Great Works of Art.', greatWork: true, greatWorkCount: 3, greatWorkTitles: ["Spring Morning in the Han Palace", "Fishermen in Reclusion Among the Lotus Stream", "Red Cliff"], greatWorkSubtypes: ["landscape", "landscape", "landscape"],
  },
  {
    id: 'titian', name: 'Titian', class: 'artist', era: 'industrial', cost: 420,
    effect: '+3 Great Works of Art', desc: 'Creates three Great Works of Art.', greatWork: true, greatWorkCount: 3, greatWorkTitles: ["Assunta", "Salome with the Head of John the Baptist", "Equestrian Portrait of Charles V"], greatWorkSubtypes: ["religious", "religious", "portrait"],
  },
  {
    id: 'angelicaKauffman', name: 'Angelica Kauffman', class: 'artist', era: 'modern', cost: 660,
    effect: '+3 Great Works of Art', desc: 'Creates three Great Works of Art.', greatWork: true, greatWorkCount: 3, greatWorkTitles: ["Anna Maria Jenkins and Thomas Jenkins", "Portrait of Johann Joachim Winckelmann", "Sarah Harrop as a Muse"], greatWorkSubtypes: ["portrait", "portrait", "portrait"],
  },
  {
    id: 'jangSeungEop', name: 'Jang Seung-eop', class: 'artist', era: 'modern', cost: 660,
    effect: '+3 Great Works of Art', desc: 'Creates three Great Works of Art.', greatWork: true, greatWorkCount: 3, greatWorkTitles: ["Samin munnyeondo", "Rooster", "Ssangma immuldo"], greatWorkSubtypes: ["landscape", "landscape", "landscape"],
  },
  {
    id: 'katsushikaHokusai', name: 'Katsushika Hokusai', class: 'artist', era: 'modern', cost: 660,
    effect: '+3 Great Works of Art', desc: 'Creates three Great Works of Art.', greatWork: true, greatWorkCount: 3, greatWorkTitles: ["The Great Wave off Kanagawa", "Lake Suwa in Shinano Province", "Fine Wind, Clear Morning"], greatWorkSubtypes: ["landscape", "landscape", "landscape"],
  },
  {
    id: 'sofonisbaAnguissola', name: 'Sofonisba Anguissola', class: 'artist', era: 'modern', cost: 660,
    effect: '+3 Great Works of Art', desc: 'Creates three Great Works of Art.', greatWork: true, greatWorkCount: 3, greatWorkTitles: ["Three Sisters Playing Chess", "Philip II of Spain", "A Monk"], greatWorkSubtypes: ["portrait", "portrait", "portrait"],
  },
  {
    id: 'amritaSherGil', name: 'Amrita Sher-Gil', class: 'artist', era: 'information', cost: 1320,
    effect: '+3 Great Works of Art', desc: 'Creates three Great Works of Art.', greatWork: true, greatWorkCount: 3, greatWorkTitles: ["Three Girls", "Bride's Toilet", "Self Portrait"], greatWorkSubtypes: ["portrait", "portrait", "portrait"],
  },
  {
    id: 'borisOrlovsky', name: 'Boris Orlovsky', class: 'artist', era: 'information', cost: 1320,
    effect: '+3 Great Works of Art', desc: 'Creates three Great Works of Art.', greatWork: true, greatWorkCount: 3, greatWorkTitles: ["Mikhail Kutuzov", "Alexander Column", "Bust of Tsar Alexander"], greatWorkSubtypes: ["sculpture", "sculpture", "sculpture"],
  },
  {
    id: 'gustavKlimt', name: 'Gustav Klimt', class: 'artist', era: 'information', cost: 1320,
    effect: '+3 Great Works of Art', desc: 'Creates three Great Works of Art.', greatWork: true, greatWorkCount: 3, greatWorkTitles: ["The Kiss", "Avenue in the Park of Schloss Kammer", "Farm Garden with Sunflowers"], greatWorkSubtypes: ["portrait", "landscape", "landscape"],
  },
  {
    id: 'edmoniaLewis', name: 'Edmonia Lewis', class: 'artist', era: 'atomic', cost: 960,
    effect: '+3 Great Works of Art', desc: 'Creates three Great Works of Art.', greatWork: true, greatWorkCount: 3, greatWorkTitles: ["The Death of Cleopatra", "Marriage of Hiawatha and Minnehaha", "Hagar"], greatWorkSubtypes: ["sculpture", "sculpture", "sculpture"],
  },
  {
    id: 'monet', name: 'Claude Monet', class: 'artist', era: 'atomic', cost: 960,
    effect: '+3 Great Works of Art', desc: 'Creates three Great Works of Art.',
    greatWork: true, greatWorkCount: 3, greatWorkTitles: ["Water Lilies", "Impression, Sunrise", "Haystack at Giverny"], greatWorkSubtypes: ["landscape", "landscape", "landscape"],
  },
  {
    id: 'marieAnneCollot', name: 'Marie-Anne Collot', class: 'artist', era: 'atomic', cost: 960,
    effect: '+3 Great Works of Art', desc: 'Creates three Great Works of Art.', greatWork: true, greatWorkCount: 3, greatWorkTitles: ["Portrait of Pierre-Étienne Falconet", "Portrait of Catherine II", "Portrait of Marie Cathcart"], greatWorkSubtypes: ["sculpture", "sculpture", "sculpture"],
  },
  {
    id: 'vincentVanGogh', name: 'Vincent van Gogh', class: 'artist', era: 'atomic', cost: 960,
    effect: '+3 Great Works of Art', desc: 'Creates three Great Works of Art.', greatWork: true, greatWorkCount: 3, greatWorkTitles: ["Starry Night", "Café Terrace at Night", "The Night Café"], greatWorkSubtypes: ["landscape", "landscape", "landscape"],
  },
  {
    id: 'maryCassatt', name: 'Mary Cassatt', class: 'artist', era: 'information', cost: 1320,
    effect: '+3 Great Works of Art', desc: 'Creates three Great Works of Art.', greatWork: true, greatWorkCount: 3, greatWorkTitles: ["Lydia Leaning on Her Arms", "The Child's Bath", "The Cup of Tea"], greatWorkSubtypes: ["portrait", "portrait", "portrait"],
  },

  // ---------------------------------------------------------------- Musicians
  {
    id: 'bach', name: 'Johann Sebastian Bach', class: 'musician', era: 'industrial', cost: 420,
    effect: '+2 Great Works of Music', desc: 'Music that lifts the spirit.',
    greatWork: true, greatWorkCount: 2, greatWorkTitles: ['“Little” Fugue in G minor', 'Cello Suite No. 1 in G Major'],
  },
  {
    id: 'mozart', name: 'Wolfgang Amadeus Mozart', class: 'musician', era: 'industrial', cost: 420,
    effect: '+2 Great Works of Music', desc: 'A prodigy whose music never fades.',
    greatWork: true, greatWorkCount: 2, greatWorkTitles: ['Eine Kleine Nachtmusik', 'Symphony 40, Mvt. 1'],
  },
  {
    id: 'beethoven', name: 'Ludwig van Beethoven', class: 'musician', era: 'industrial', cost: 420,
    effect: '+2 Great Works of Music', desc: 'A symphony that shakes the heavens.',
    greatWork: true, greatWorkCount: 2, greatWorkTitles: ['Ode to Joy (Symphony #9)', 'Symphony #3 (Eroica Symphony) Mvt. 1'],
  },
  {
    id: 'vivaldi', name: "Antonio Vivaldi", class: 'musician', era: 'industrial', cost: 420,
    effect: '+2 Great Works of Music', desc: 'Creates two Great Works of Music.',
    greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Four Seasons: Winter", "La Notte Concerto"],
  },
  {
    id: 'yatsuhashiKengyo', name: "Yatsuhashi Kengyo", class: 'musician', era: 'industrial', cost: 420,
    effect: '+2 Great Works of Music', desc: 'Creates two Great Works of Music.',
    greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Rokudan no Shirabe", "Hachidan no Shirabe"],
  },
  {
    id: 'antonioCarlosGomes', name: "Antônio Carlos Gomes", class: 'musician', era: 'modern', cost: 660,
    effect: '+2 Great Works of Music', desc: 'Creates two Great Works of Music.',
    greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Fosca - Mvt. 1 (Abertura)", "Alvorada"],
  },
  {
    id: 'franzLiszt', name: "Franz Liszt", class: 'musician', era: 'modern', cost: 660,
    effect: '+2 Great Works of Music', desc: 'Creates two Great Works of Music.',
    greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Transcendental Étude No. 9", "Mephisto Waltz No. 1: The Dance in the Village Inn"],
  },
  {
    id: 'fredericChopin', name: "Frédéric Chopin", class: 'musician', era: 'modern', cost: 660,
    effect: '+2 Great Works of Music', desc: 'Creates two Great Works of Music.',
    greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Nocturne in E-flat Major", "Grande Valse Brillante, Op. 18"],
  },
  {
    id: 'tchaikovsky', name: "Peter Ilyich Tchaikovsky", class: 'musician', era: 'modern', cost: 660,
    effect: '+2 Great Works of Music', desc: 'Creates two Great Works of Music.',
    greatWork: true, greatWorkCount: 2, greatWorkTitles: ["1812 Overture", "Dance of the Little Swans"],
  },
  {
    id: 'liuTianhua', name: "Liu Tianhua", class: 'musician', era: 'modern', cost: 660,
    effect: '+2 Great Works of Music', desc: 'Creates two Great Works of Music.',
    greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Liang Xiao", "Kong Shan Niao Yu"],
  },
  {
    id: 'juventinoRosas', name: "Juventino Rosas", class: 'musician', era: 'atomic', cost: 960,
    effect: '+2 Great Works of Music', desc: 'Creates two Great Works of Music.',
    greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Sobre las Olas", "Vals Carmen"],
  },
  {
    id: 'dvorak', name: "Antonín Dvořák", class: 'musician', era: 'atomic', cost: 960,
    effect: '+2 Great Works of Music', desc: 'Creates two Great Works of Music.',
    greatWork: true, greatWorkCount: 2, greatWorkTitles: ["New World Symphony (no. 9) - Mvt. 4", "Serenade for Strings, Op. 22 - Mvt. 2"],
  },
  {
    id: 'liliuokalani', name: "Lili'uokalani", class: 'musician', era: 'atomic', cost: 960,
    effect: '+2 Great Works of Music', desc: 'Creates two Great Works of Music.',
    greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Lili'uokalani's Prayer", "Sanoe"],
  },
  {
    id: 'claraSchumann', name: "Clara Schumann", class: 'musician', era: 'atomic', cost: 960,
    effect: '+2 Great Works of Music', desc: 'Creates two Great Works of Music.',
    greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Prelude and Fugue Op. 16, No. 3", "Toccatina in A minor"],
  },
  {
    id: 'gauharJaan', name: "Gauhar Jaan", class: 'musician', era: 'information', cost: 1320,
    effect: '+2 Great Works of Music', desc: 'Creates two Great Works of Music.',
    greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Raga Khamaj Jogiya", "Raga Bhairavi"],
  },
  {
    id: 'mykolaLeontovych', name: "Mykola Leontovych", class: 'musician', era: 'information', cost: 1320,
    effect: '+2 Great Works of Music', desc: 'Creates two Great Works of Music.',
    greatWork: true, greatWorkCount: 2, greatWorkTitles: ["Carol of the Bells", "Prelude for Choir"],
  },
];

const COMANDANTE_GENERAL_NAMES = [
  ['antonioJoseDeSucre', 'Antonio José de Sucre'],
  ['franciscoDePaulaSantander', 'Francisco de Paula Santander'],
  ['joseAntonioPaez', 'José Antonio Páez'],
  ['rafaelUrdaneta', 'Rafael Urdaneta'],
  ['santiagoMarino', 'Santiago Mariño'],
  ['gregorMacGregor', 'Gregor MacGregor'],
  ['manuelPiar', 'Manuel Piar'],
  ['antonioNarino', 'Antonio Nariño'],
  ['marianoMontilla', 'Mariano Montilla'],
  ['joseFelixRibas', 'José Félix Ribas'],
] as const;

const ALL_UNIT_ERAS = ['ancient', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'atomic', 'information', 'future'] as const;
export const COMANDANTE_GENERALS: GreatPersonDef[] = COMANDANTE_GENERAL_NAMES.map(([id, name]) => ({
  id: `comandante_${id}`, name, class: 'general', era: 'industrial', cost: 0,
  effect: id === 'rafaelUrdaneta'
    ? 'Restores the Movement and attacks of friendly units within 2 tiles.'
    : id === 'franciscoDePaulaSantander'
      ? 'Base Game: grants a random Civic. Rise & Fall/Gathering Storm: grants a Governor Title.'
      : id === 'joseAntonioPaez'
        ? '+4 Combat Strength to friendly Cavalry-class units within 2 tiles.'
        : id === 'santiagoMarino'
          ? '+4 Combat Strength to friendly Melee and Anti-Cavalry units within 2 tiles.'
          : id === 'gregorMacGregor'
            ? 'Grants a promotion level to a military land unit and Gold equal to 50% of its purchase cost.'
            : id === 'manuelPiar'
              ? 'Grants +7 Combat Strength to one land military unit.'
              : id === 'antonioNarino'
                ? '+1 Trade Route capacity and a Trader in the nearest friendly city.'
                : id === 'marianoMontilla'
                  ? '+4 Combat Strength versus District Defenses for nearby units.'
                  : id === 'joseFelixRibas'
                    ? 'Opposing units within 2 tiles lose 30 HP.'
                    : id === 'antonioJoseDeSucre'
                      ? 'Creates the strongest unit you can build with one free promotion; in Gathering Storm it has no resource maintenance.'
    : 'Grants +5 Combat Strength to friendly land military units within 2 tiles; retirement ability is defined per individual.',
  desc: id === 'rafaelUrdaneta'
    ? 'Retire to restore the Movement and attacks of friendly units within 2 tiles.'
    : id === 'franciscoDePaulaSantander'
      ? 'Retire to gain a random Civic in Base Game or a Governor Title with Rise & Fall/Gathering Storm.'
      : id === 'joseAntonioPaez'
        ? 'Retire to permanently grant +4 Combat Strength to friendly Cavalry-class units within 2 tiles.'
        : id === 'santiagoMarino'
          ? 'Retire to permanently grant +4 Combat Strength to friendly Melee and Anti-Cavalry units within 2 tiles.'
          : id === 'gregorMacGregor'
            ? 'Retire to grant one promotion level to a military land unit and Gold equal to 50% of its purchase cost.'
            : id === 'manuelPiar'
              ? 'Retire to permanently grant +7 Combat Strength to one friendly land military unit on this tile.'
              : id === 'antonioNarino'
                ? 'Retire to gain +1 Trade Route capacity and create a Trader in the nearest friendly city.'
                : id === 'marianoMontilla'
                  ? 'Retire to permanently grant nearby friendly units +4 Combat Strength when attacking District Defenses.'
                  : id === 'joseFelixRibas'
                    ? 'Retire to deal 30 damage to opposing units within 2 tiles.'
                    : id === 'antonioJoseDeSucre'
                      ? 'Retire to create the strongest currently buildable unit with one free promotion; no resource maintenance in Gathering Storm.'
    : 'Gran Colombian Comandante General. Retire to activate this individual’s unique ability.',
  activationUnitType: 'greatGeneral', activationCharges: 1,
  ...(id === 'rafaelUrdaneta' ? { retireNearbyUnitActions: true } : {}),
  ...(id === 'joseAntonioPaez' ? { retireNearbyUnitClassCombatStrength: { classes: ['cavalry'], amount: 4 } } : {}),
  ...(id === 'santiagoMarino' ? { retireNearbyUnitClassCombatStrength: { classes: ['melee', 'antiCavalry'], amount: 4 } } : {}),
  ...(id === 'gregorMacGregor' ? { retireUnitPromotion: true, retireUnitPromotionGoldPct: 50 } : {}),
  ...(id === 'manuelPiar' ? { retireOneUnitCombatStrength: 7 } : {}),
  ...(id === 'antonioNarino' ? { retireMods: { tradeRoutes: 1 }, retireTraderInNearestCity: true } : {}),
  ...(id === 'marianoMontilla' ? { retireNearbyDistrictDefenseBonus: 4 } : {}),
  ...(id === 'joseFelixRibas' ? { retireNearbyEnemyUnitDamage: 30 } : {}),
  ...(id === 'antonioJoseDeSucre' ? {
    retireStrongestAvailableUnit: true,
    retireRequiresNoMilitaryUnitOnTile: true,
  } : {}),
  ...(id === 'franciscoDePaulaSantander' ? { retireRandomCivicInBase: true, retireGovernorTitleInExpansions: true } : {}),
  militaryAura: { range: 2, unitEras: [...ALL_UNIT_ERAS], combatStrength: 5 },
}));

export const GREAT_PERSON_BY_ID: Record<string, GreatPersonDef> = Object.fromEntries(
  [...GREAT_PEOPLE, ...COMANDANTE_GENERALS].map((g) => [g.id, g]),
);
