import type { CityStateDef, DifficultyDef } from '../types';
import { ALL_CONTENT_PACKS } from '../ruleset';

export const CITY_STATES: CityStateDef[] = [
  {
    id: 'anshan', requiresRuleset: 'riseAndFall', requiresContentPack: 'babylon', replacesCityState: 'babylonCityState', name: 'Anshan', type: 'scientific', color: '#6689b2',
    suzerainBonus: '+2 Science for each Great Work of Writing and +1 Science for each Relic or Artifact.',
    bonus1: '+2 Science in the Capital.', bonus3: '+2 Science in every Campus district.', bonus6: '+2 additional Science in every Campus district.',
  },
  {
    id: 'nalanda', requiresContentPack: 'babylon', name: 'Nalanda', type: 'scientific', color: '#6e91b5',
    suzerainBonus: 'Your Builders can construct Mahavihara improvements. The first one grants a random available technology.', uniqueImprovement: 'mahavihara',
    bonus1: '+2 Science in the Capital.', bonus3: '+2 Science in every Campus district.', bonus6: '+2 additional Science in every Campus district.',
  },
  {
    id: 'granada', requiresContentPack: 'vikings', name: 'Granada', type: 'military', color: '#8a7053',
    suzerainBonus: 'Your Builders can construct Alcázars. They provide +2 Culture, Science equal to half tile Appeal, and fortify occupying units.', uniqueImprovement: 'alcazar',
    bonus1: '+2 Production in the Capital when producing units.', bonus3: '+2 Production in every Encampment when producing units.', bonus6: '+2 additional Production in every Encampment when producing units.',
  },
  {
    id: 'rapaNui', requiresRuleset: 'gatheringStorm', name: 'Rapa Nui', type: 'cultural', color: '#a78066',
    suzerainBonus: 'Your Builders can construct Moai improvements. They gain Culture from nearby Moai, Coast/Lake adjacency, and Volcanic Soil.', uniqueImprovement: 'moai',
    bonus1: '+2 Culture in the Capital.', bonus3: '+2 Culture in every Theater Square district.', bonus6: '+2 additional Culture in every Theater Square district.',
  },
  {
    id: 'caguana', requiresContentPack: 'mayaGranColombia', name: 'Caguana', type: 'cultural', color: '#a77d59',
    suzerainBonus: 'Your Builders can build Batey improvements.',
    bonus1: '+2 Culture in the Capital.', bonus3: '+2 Culture in every Theater Square district.', bonus6: '+2 additional Culture in every Theater Square district.',
  },
  {
    id: 'cahokia', requiresRuleset: 'gatheringStorm', name: 'Cahokia', type: 'trade', color: '#a97853',
    suzerainBonus: 'Your Builders can build Cahokia Mounds.',
    bonus1: '+4 Gold in the Capital.', bonus3: '+4 Gold in every Commercial Hub district.', bonus6: '+4 additional Gold in every Commercial Hub district.',
  },
  {
    id: 'bandarBrunei', requiresContentPack: 'khmerIndonesia', replacesCityState: 'jakarta', name: 'Bandar Brunei', type: 'trade', color: '#b89b55',
    suzerainBonus: 'Your Trading Posts in foreign cities provide +1 Gold to Trade Routes that pass through or go to that city.',
    bonus1: '+4 Gold in the Capital.', bonus3: '+4 Gold in every Commercial Hub district.', bonus6: '+4 additional Gold in every Commercial Hub district.',
  },
  {
    id: 'armagh', requiresContentPack: 'vikings', name: 'Armagh', type: 'religious', color: '#9c9a69',
    suzerainBonus: 'Your Builders can build Monastery improvements.',
    bonus1: '+2 Faith in the Capital.', bonus3: '+2 Faith in every Holy Site district.', bonus6: '+2 additional Faith in every Holy Site district.',
  },
  {
    id: 'laVenta', name: 'La Venta', type: 'religious', color: '#9d8264',
    suzerainBonus: 'Your Builders can build Colossal Head improvements.',
    bonus1: '+2 Faith in the Capital.', bonus3: '+2 Faith in every Holy Site district.', bonus6: '+2 additional Faith in every Holy Site district.',
  },
  {
    id: 'nazca', requiresRuleset: 'gatheringStorm', name: 'Nazca', type: 'religious', color: '#ae936f',
    suzerainBonus: 'Your Builders can build Nazca Lines on flat Desert tiles. Lines improve adjacent tiles and cannot be worked.',
    bonus1: '+2 Faith in the Capital.', bonus3: '+2 Faith in every Holy Site district.', bonus6: '+2 additional Faith in every Holy Site district.',
  },
  {
    id: 'samarkand', requiresContentPack: 'babylon', name: 'Samarkand', type: 'trade', color: '#a48355',
    suzerainBonus: 'Your Builders can build Trading Domes; your outgoing international Trade Routes earn +1 Gold per Trading Dome in the origin city.',
    bonus1: '+4 Gold in the Capital.', bonus3: '+4 Gold in every Commercial Hub district.', bonus6: '+4 additional Gold in every Commercial Hub district.',
  },
  {
    id: 'hattusa', name: 'Hattusa', type: 'scientific', color: '#6f89b1',
    suzerainBonus: 'Each turn, gain 2 of every revealed Strategic resource for which you have no active resource extraction.',
    bonus1: '+2 Science in the Capital.', bonus3: '+2 Science in each Campus city.', bonus6: '+2 additional Science in each Campus city.',
  },
  {
    id: 'johannesburg', requiresContentPack: 'babylon', name: 'Johannesburg', type: 'industrial', color: '#789c68',
    suzerainBonus: 'Each city gains +1 Production for every improved resource type you own, increased to +2 after researching Industrialization.',
    bonus1: '+1 Production toward buildings, wonders, and districts in the Capital and each Workshop city.', bonus3: '+2 Production in each Factory or Consulate city.', bonus6: '+3 Production in each Power Plant or Chancery city.',
  },
  {
    id: 'brussels', name: 'Brussels', type: 'industrial', color: '#72a89b',
    suzerainBonus: 'Your cities gain +15% Production toward Wonders.',
    bonus1: '+1 Production toward buildings, wonders, and districts in the Capital and each Workshop city.', bonus3: '+2 Production in each Factory or Consulate city.', bonus6: '+3 Production in each Power Plant or Chancery city.',
  },
  {
    id: 'fez', requiresRuleset: 'gatheringStorm', name: 'Fez', type: 'scientific', color: '#718fb8',
    suzerainBonus: 'The first time your Religious unit converts a city, gain 20 Science per Population of that city (Standard speed).',
    bonus1: '+2 Science in the Capital.', bonus3: '+2 Science in each Campus city.', bonus6: '+2 additional Science in each Campus city.',
  },
  {
    id: 'mitla', requiresContentPack: 'vikings', name: 'Mitla', type: 'scientific', color: '#7498ba',
    suzerainBonus: 'Cities with a Campus gain +15% Growth.',
    bonus1: '+2 Science in the Capital.', bonus3: '+2 Science in every Campus district.', bonus6: '+2 additional Science in every Campus district.',
  },
  {
    id: 'chinguetti', requiresContentPack: 'babylon', name: 'Chinguetti', type: 'religious', color: '#c2a978',
    suzerainBonus: 'Domestic and international Trade Routes provide +1 Faith for each follower of your founded Religion, or the origin city’s majority Religion if you have not founded one.',
    bonus1: '+2 Faith in the Capital.', bonus3: '+2 Faith in each Holy Site city.', bonus6: '+2 additional Faith in each Holy Site city.',
  },
  {
    id: 'ngazargamu', requiresRuleset: 'gatheringStorm', requiresCiv: 'phoenicia', replacesCityState: 'carthage', name: 'Ngazargamu', type: 'military', color: '#b95e5e',
    suzerainBonus: 'Land combat and Support units cost 20% less Gold to purchase for each active Encampment building in the city.',
    bonus1: '+1 Production toward units in the Capital and each Barracks or Stable city.', bonus3: '+2 Production toward units in each Armory or Consulate city.', bonus6: '+3 Production toward units in each Military Academy or Chancery city.',
  },
  {
    id: 'auckland', requiresContentPack: 'vikings', name: 'Auckland', type: 'industrial', color: '#62aaa0',
    suzerainBonus: 'Owned shallow-water tiles provide +1 Production, increased to +2 Production in the Industrial Era and later.',
    bonus1: '+2 Production toward buildings, districts, and wonders in the Capital.', bonus3: '+2 Production toward buildings, districts, and wonders in every Industrial Zone.', bonus6: '+2 additional Production toward buildings, districts, and wonders in every Industrial Zone.',
  },
  {
    id: 'akkad', requiresRuleset: 'gatheringStorm', name: 'Akkad', type: 'military', color: '#b96b62',
    suzerainBonus: 'Melee and Anti-Cavalry units deal full damage to City Walls.',
    bonus1: '+2 Production in the Capital toward units.', bonus3: '+2 Production toward units in each Encampment.', bonus6: '+2 additional Production toward units in each Encampment.',
  },
  {
    id: 'geneva', name: 'Geneva', type: 'scientific', color: '#5b8fb9',
    suzerainBonus: 'Your cities earn +15% Science whenever you are not at war with any civilization.',
    bonus1: '+1 Science in the Capital and each Library.', bonus3: '+2 Science in each University or Consulate city.', bonus6: '+3 Science in each Research Lab or Chancery city.',
  },
  {
    id: 'cardiff', requiresRuleset: 'gatheringStorm', name: 'Cardiff', type: 'industrial', color: '#779b91',
    suzerainBonus: 'Each building in your Harbors provides +2 Power.',
    bonus1: '+1 Production toward buildings, wonders, and districts in the Capital and each Workshop city.', bonus3: '+2 Production in each Factory or Consulate city.', bonus6: '+3 Production in each Power Plant or Chancery city.',
  },
  {
    id: 'lahore', requiresContentPack: 'mayaGranColombia', name: 'Lahore', type: 'military', color: '#bd6266',
    suzerainBonus: 'Your cities can purchase Nihang units with Faith. Nihang start at 25 Combat Strength, gain +15 when you construct each Barracks, Armory, or Military Academy, have no maintenance, and have a unique promotion tree.',
    bonus1: '+2 Production in the Capital toward units.', bonus3: '+2 Production toward units in each Encampment.', bonus6: '+2 additional Production toward units in each Encampment.',
  },
  {
    id: 'yerevan', name: 'Yerevan', type: 'religious', color: '#c4aa77',
    suzerainBonus: 'Your Apostles may choose from all available religious-unit promotions when purchased instead of receiving a random selection.',
    bonus1: '+2 Faith in the Capital.', bonus3: '+2 Faith in every Holy Site district.', bonus6: '+2 additional Faith in every Holy Site district.',
  },
  {
    id: 'bologna', requiresRuleset: 'gatheringStorm', requiresCiv: 'sweden', replacesCityState: 'stockholm', name: 'Bologna', type: 'scientific', color: '#6686bd',
    suzerainBonus: 'Districts containing a building provide +1 Great Person point of each type they generate.',
    bonus1: '+1 Science in the Capital and each Library.', bonus3: '+2 Science in each University or Consulate city.', bonus6: '+3 Science in each Research Lab or Chancery city.',
  },
  {
    id: 'vilnius', name: 'Vilnius', type: 'cultural', color: '#b07cc6',
    suzerainBonus: 'For each level of your highest active Alliance, your Theater Squares gain +50% adjacency bonus.',
    bonus1: '+1 Culture in the Capital and each Amphitheater city.', bonus3: '+2 Culture in each Art Museum or Consulate city.', bonus6: '+3 Culture in each Broadcast Center or Chancery city.',
  },
  {
    id: 'antananarivo', requiresContentPack: 'vikings', name: 'Antananarivo', type: 'cultural', color: '#c98bd9',
    suzerainBonus: 'Gain +2% Culture for each Great Person you have ever earned, up to +30%.',
    bonus1: '+1 Culture in the Capital and each Amphitheater city.', bonus3: '+2 Culture in each Art Museum or Consulate city.', bonus6: '+3 Culture in each Broadcast Center or Chancery city.',
  },
  {
    id: 'zanzibar', name: 'Zanzibar', type: 'trade', color: '#d8a84e',
    suzerainBonus: 'Receive the Cinnamon and Cloves Luxury resources; each provides 6 Amenities.',
    bonus1: '+2 Gold in the Capital and each Market or Lighthouse city.', bonus3: '+4 Gold in each Bank, Shipyard, or Consulate city.', bonus6: '+6 Gold in each Stock Exchange, Seaport, or Chancery city.',
  },
  {
    id: 'singapore', requiresContentPack: 'mayaGranColombia', name: 'Singapore', type: 'industrial', color: '#789c68',
    suzerainBonus: 'Each of your cities gains +2 Production for each distinct foreign civilization it has a Trade Route to.',
    bonus1: '+2 Production in the Capital toward Wonders, Buildings, and Districts.',
    bonus3: '+2 Production in every Industrial Zone district and every Workshop city toward Wonders, Buildings, and Districts.',
    bonus6: '+4 Production in every Industrial Zone district and +2 Production in every Factory city toward Wonders, Buildings, and Districts.',
  },
  {
    id: 'valletta', name: 'Valletta', type: 'military', color: '#b25a5a',
    suzerainBonus: 'City Center and Encampment buildings can be purchased with Faith. Ancient, Medieval, and Renaissance Walls cost 50% less Faith and can only be purchased with Faith.',
    bonus1: '+1 Production toward units in the Capital and each Barracks or Stable city.', bonus3: '+2 Production toward units in each Armory or Consulate city.', bonus6: '+3 Production toward units in each Military Academy or Chancery city.',
  },
  {
    id: 'kabul', name: 'Kabul', type: 'military', color: '#c26a6a',
    suzerainBonus: 'Your units receive double experience from battles they initiate.',
    bonus1: '+1 Production toward units in the Capital and each Barracks or Stable city.', bonus3: '+2 Production toward units in each Armory or Consulate city.', bonus6: '+3 Production toward units in each Military Academy or Chancery city.',
  },
  {
    id: 'jerusalem', name: 'Jerusalem', type: 'religious', color: '#c9b36a',
    suzerainBonus: 'Your cities with Holy Sites exert Religious pressure as if they were Holy Cities (4× pressure within 10 tiles).',
    bonus1: '+1 Faith in the Capital and each Shrine city.', bonus3: '+2 Faith in each Temple or Consulate city.', bonus6: '+3 Faith in each Cathedral or Chancery city.',
  },
  {
    id: 'kandy', name: 'Kandy', type: 'religious', color: '#d9c37a',
    suzerainBonus: 'Receive a Relic when you discover a Natural Wonder. Your Relics provide +50% Faith.',
    bonus1: '+1 Faith in the Capital and each Shrine city.', bonus3: '+2 Faith in each Temple or Consulate city.', bonus6: '+3 Faith in each Cathedral or Chancery city.',
  },
  {
    id: 'hongKong', name: 'Hong Kong', type: 'industrial', color: '#6aa6a0',
    suzerainBonus: 'Your cities get +20% Production towards City Projects.',
    bonus1: '+1 Production toward buildings, wonders, and districts in the Capital and each Workshop city.', bonus3: '+2 Production in each Factory or Consulate city.', bonus6: '+3 Production in each Power Plant or Chancery city.',
  },
  {
    id: 'buenosAires', name: 'Buenos Aires', type: 'industrial', color: '#7ab8b0',
    suzerainBonus: 'Your Bonus resources behave like Luxury resources, providing 1 Amenity per type.',
    bonus1: '+1 Production toward buildings, wonders, and districts in the Capital and each Workshop city.', bonus3: '+2 Production in each Factory or Consulate city.', bonus6: '+3 Production in each Power Plant or Chancery city.',
  },
  {
    id: 'mohenjoDaro', name: 'Mohenjo-Daro', type: 'cultural', color: '#b78d75',
    suzerainBonus: 'Your cities have full Housing from water, as if they were all next to a River.',
    bonus1: '+2 Culture in the Capital.', bonus3: '+2 Culture in every Theater Square district.', bonus6: '+2 additional Culture in every Theater Square district.',
  },
  {
    id: 'nanMadol', name: 'Nan Madol', type: 'cultural', color: '#4e9b9a',
    suzerainBonus: 'Your districts on or next to Coast or Lake tiles provide +2 Culture.',
    bonus1: '+2 Culture in the Capital.', bonus3: '+2 Culture in every Theater Square district.', bonus6: '+2 additional Culture in every Theater Square district.',
  },
  {
    id: 'ayutthaya', requiresContentPack: 'babylon', name: 'Ayutthaya', type: 'cultural', color: '#a86d83',
    suzerainBonus: 'Gain Culture equal to 10% of the Production cost when finishing Buildings.',
    bonus1: '+2 Culture in the Capital.', bonus3: '+2 Culture in every Theater Square district.', bonus6: '+2 additional Culture in every Theater Square district.',
  },
  {
    id: 'taruga', requiresContentPack: 'mayaGranColombia', name: 'Taruga', type: 'scientific', color: '#729a78',
    suzerainBonus: 'Gain +5% Science in all cities for each different improved Strategic resource you have.',
    bonus1: '+2 Science in the Capital.', bonus3: '+2 Science in every Campus district.', bonus6: '+2 additional Science in every Campus district.',
  },
  {
    id: 'muscat', requiresContentPack: 'vikings', name: 'Muscat', type: 'trade', color: '#c59b58',
    suzerainBonus: 'Cities with a Commercial Hub district receive +1 Amenity.',
    bonus1: '+4 Gold in the Capital.', bonus3: '+4 Gold in every Commercial Hub district.', bonus6: '+4 additional Gold in every Commercial Hub district.',
  },
  {
    id: 'wolin', requiresContentPack: 'babylon', name: 'Wolin', type: 'military', color: '#a75e77',
    suzerainBonus: 'Land units gain Great General points and naval units gain Great Admiral points equal to 25% of the defeated unit’s Combat Strength (Standard speed).',
    bonus1: '+2 Production toward units in the Capital.', bonus3: '+2 Production toward units in every Encampment district.', bonus6: '+2 additional Production toward units in every Encampment district.',
  },
  {
    id: 'mexicoCity', requiresRuleset: 'gatheringStorm', requiresCiv: 'canada', replacesCityState: 'toronto', name: 'Mexico City', type: 'industrial', color: '#669e8d',
    suzerainBonus: 'Regional effects from your Industrial Zone, Water Park, and Entertainment Complex districts reach 3 tiles farther.',
    bonus1: '+2 Production toward buildings, wonders, and districts in your Capital.', bonus3: '+2 Production toward buildings, wonders, and districts in every Industrial Zone district.', bonus6: '+2 additional Production toward buildings, wonders, and districts in every Industrial Zone district.',
  },
  {
    id: 'kumasi', name: 'Kumasi', type: 'cultural', color: '#b48c56',
    suzerainBonus: 'Trade Routes to City-States provide +2 Culture and +1 Gold for each Specialty District in the origin city.',
    bonus1: '+2 Culture in the Capital.', bonus3: '+2 Culture in every Theater Square district.', bonus6: '+2 additional Culture in every Theater Square district.',
  },
  {
    id: 'preslav', name: 'Preslav', type: 'military', color: '#b75d66',
    suzerainBonus: 'Light and Heavy Cavalry units gain +5 Combat Strength while fighting on Hills.',
    bonus1: '+2 Production toward units in the Capital.', bonus3: '+2 Production toward units in every Encampment district.', bonus6: '+2 additional Production toward units in every Encampment district.',
  },
  {
    id: 'hunza', requiresContentPack: 'mayaGranColombia', name: 'Hunza', type: 'trade', color: '#d2a94f',
    suzerainBonus: 'Trade Routes generate +1 Gold for every 5 tiles they travel.',
    bonus1: '+4 Gold in the Capital.', bonus3: '+4 Gold in every Commercial Hub district.', bonus6: '+4 additional Gold in every Commercial Hub district.',
  },
  {
    id: 'mogadishu', name: 'Mogadishu', type: 'trade', color: '#b9934d',
    suzerainBonus: 'Your Trader units are immune to being plundered on water tiles.',
    bonus1: '+4 Gold in the Capital.', bonus3: '+4 Gold in every Commercial Hub district.', bonus6: '+4 additional Gold in every Commercial Hub district.',
  },
  {
    id: 'vaticanCity', requiresContentPack: 'mayaGranColombia', name: 'Vatican City', type: 'religious', color: '#b9aa84',
    suzerainBonus: 'Activating a Great Person spreads 400 Religious pressure of your founded or majority Religion to cities within 10 tiles.',
    bonus1: '+2 Faith in the Capital.', bonus3: '+2 Faith in every Holy Site district.', bonus6: '+2 additional Faith in every Holy Site district.',
  },
];

// Seoul is part of the Base Game pool. Rise & Fall adds the Babylon replacement;
// the Babylon Pack swaps that entry for Anshan.
const BASE_REPLACEMENT_CITY_STATES: CityStateDef[] = [
  { id: 'seoul', name: 'Seoul', type: 'scientific', color: '#6aa6d9',
    suzerainBonus: 'When you enter a new Era, earn a random Eureka from that Era.', bonus1: '', bonus3: '', bonus6: '' },
  { id: 'amsterdam', name: 'Amsterdam', type: 'trade', color: '#9274b3',
    suzerainBonus: 'Trade Routes to foreign cities earn +1 Gold for each Luxury resource at the destination.', bonus1: '', bonus3: '', bonus6: '' },
  { id: 'carthage', name: 'Carthage', type: 'military', color: '#bf715e',
    suzerainBonus: 'Each Encampment district provides +1 Trade Route capacity.', bonus1: '', bonus3: '', bonus6: '' },
  { id: 'stockholm', name: 'Stockholm', type: 'scientific', color: '#6c91bd',
    suzerainBonus: 'Districts with a building provide +1 Great Person point of their type; Theater Squares provide Writer, Artist, and Musician points.', bonus1: '', bonus3: '', bonus6: '' },
  { id: 'toronto', name: 'Toronto', type: 'industrial', color: '#70a695',
    suzerainBonus: 'Regional effects from Industrial Zone and Entertainment Complex districts reach 3 tiles farther.', bonus1: '', bonus3: '', bonus6: '' },
];

// Rise & Fall replaces Base Game Seoul with Babylon. The Babylon Pack then
// replaces that city-state with Anshan.
const RISE_AND_FALL_REPLACEMENT_CITY_STATES: CityStateDef[] = [
  { id: 'babylonCityState', requiresRuleset: 'riseAndFall', replacesCityState: 'seoul', name: 'Babylon', type: 'scientific', color: '#8b79af',
    suzerainBonus: 'Gain additional Science from each Great Work of Writing, Relic, and Artifact.',
    bonus1: '', bonus3: '', bonus6: '' },
  { id: 'antioch', requiresRuleset: 'riseAndFall', replacesCityState: 'amsterdam', name: 'Antioch', type: 'trade', color: '#a87956',
    suzerainBonus: 'Trade Routes to foreign cities earn +1 Gold for each Luxury resource at the destination.', bonus1: '', bonus3: '', bonus6: '' },
];

const PACK_REPLACEMENT_CITY_STATES: CityStateDef[] = [
  { id: 'jakarta', replacesCityState: 'bandarBrunei', name: 'Jakarta', type: 'trade', color: '#b89b55',
    suzerainBonus: 'Your Trading Posts in foreign cities provide +1 Gold to Trade Routes passing through or going to those cities.',
    bonus1: '', bonus3: '', bonus6: '' },
  { id: 'venice', requiresContentPack: 'byzantiumGaul', replacesCityState: 'antioch', replacesCityStateWithPack: 'byzantiumGaul', name: 'Venice', type: 'trade', color: '#4f8f9c',
    suzerainBonus: 'Your Trade Routes to foreign cities earn +1 Gold for each improved Luxury resource at the destination.',
    bonus1: '', bonus3: '', bonus6: '' },
];

const CITY_STATE_ENVOY_BONUSES: Record<CityStateDef['type'], [string, string, string]> = {
  scientific: ['1 Envoy: +2 Science in your Capital.', '3 Envoys: +2 Science in every Campus district.', '6 Envoys: +2 additional Science in every Campus district.'],
  cultural: ['1 Envoy: +2 Culture in your Capital.', '3 Envoys: +2 Culture in every Theater Square district.', '6 Envoys: +2 additional Culture in every Theater Square district.'],
  religious: ['1 Envoy: +2 Faith in your Capital.', '3 Envoys: +2 Faith in every Holy Site district.', '6 Envoys: +2 additional Faith in every Holy Site district.'],
  trade: ['1 Envoy: +4 Gold in your Capital.', '3 Envoys: +4 Gold in every Commercial Hub district.', '6 Envoys: +4 additional Gold in every Commercial Hub district.'],
  military: ['1 Envoy: +2 Production toward units in your Capital.', '3 Envoys: +2 Production toward units in every Encampment district.', '6 Envoys: +2 additional Production toward units in every Encampment district.'],
  industrial: ['1 Envoy: +2 Production toward buildings, wonders, and districts in your Capital.', '3 Envoys: +2 Production toward buildings, wonders, and districts in every Industrial Zone district.', '6 Envoys: +2 additional Production toward buildings, wonders, and districts in every Industrial Zone district.'],
};
for (const cityState of [...CITY_STATES, ...BASE_REPLACEMENT_CITY_STATES, ...RISE_AND_FALL_REPLACEMENT_CITY_STATES, ...PACK_REPLACEMENT_CITY_STATES]) {
  [cityState.bonus1, cityState.bonus3, cityState.bonus6] = CITY_STATE_ENVOY_BONUSES[cityState.type];
}

export const CITY_STATE_BY_ID: Record<string, CityStateDef> = Object.fromEntries(
  [...CITY_STATES, ...BASE_REPLACEMENT_CITY_STATES, ...RISE_AND_FALL_REPLACEMENT_CITY_STATES, ...PACK_REPLACEMENT_CITY_STATES].map((cityState) => [cityState.id, cityState]),
);

export function cityStatesForGame(ruleset: import('../types').RulesetId, packs: readonly import('../types').ContentPackId[] = ALL_CONTENT_PACKS): CityStateDef[] {
  return cityStatesForMatch(ruleset, packs);
}

export function cityStatesForMatch(
  ruleset: import('../types').RulesetId,
  _packs: readonly import('../types').ContentPackId[] = ALL_CONTENT_PACKS,
  activeCivs?: ReadonlySet<string>,
): CityStateDef[] {
  const rank = { base: 0, riseAndFall: 1, gatheringStorm: 2 } as const;
  const available = [...CITY_STATES, ...BASE_REPLACEMENT_CITY_STATES, ...RISE_AND_FALL_REPLACEMENT_CITY_STATES, ...PACK_REPLACEMENT_CITY_STATES].filter((cityState) =>
    (!cityState.requiresRuleset || rank[ruleset] >= rank[cityState.requiresRuleset]) &&
    (!cityState.requiresContentPack || ALL_CONTENT_PACKS.includes(cityState.requiresContentPack) ||
      cityState.id === 'venice' && !!activeCivs?.has('netherlands')) &&
    (!cityState.requiresCiv || !activeCivs || activeCivs.has(cityState.requiresCiv)));
  const replaced = new Set(available.filter((cityState) =>
    !cityState.replacesCityStateWithPack || ALL_CONTENT_PACKS.includes(cityState.replacesCityStateWithPack))
    .map((cityState) => cityState.replacesCityState).filter((id): id is string => !!id));
  if (available.some((cityState) => cityState.id === 'venice') && activeCivs?.has('netherlands')) {
    replaced.add('amsterdam');
  }
  return available.filter((cityState) => !replaced.has(cityState.id));
}

export const DIFFICULTIES: DifficultyDef[] = [
  {
    id: 'settler', name: 'Settler', aiSciencePct: 0, aiCulturePct: 0, aiFaithPct: 0, aiProductionPct: 0, aiGoldPct: 0,
    aiCombat: -1, playerCombat: 3, aiCombatXpPct: 0, playerCombatXpPct: 45,
    aiStartingSettlers: 1, aiStartingWarriors: 1, aiBuildersAfterFirstDistrict: 0, aiBuildersOnCityFound: 0, aiFreeTechBoostsPerEra: 0, aiFreeCivicBoostsPerEra: 0, barbarianCampGold: 45,
    desc: 'AI starts with no yield bonuses; your units gain +3 Combat Strength and +45% combat XP.',
  },
  {
    id: 'chieftain', name: 'Chieftain', aiSciencePct: 0, aiCulturePct: 0, aiFaithPct: 0, aiProductionPct: 0, aiGoldPct: 0,
    aiCombat: -1, playerCombat: 2, aiCombatXpPct: 0, playerCombatXpPct: 30,
    aiStartingSettlers: 1, aiStartingWarriors: 1, aiBuildersAfterFirstDistrict: 0, aiBuildersOnCityFound: 0, aiFreeTechBoostsPerEra: 0, aiFreeCivicBoostsPerEra: 0, barbarianCampGold: 40,
    desc: 'AI starts with no yield bonuses; your units gain +2 Combat Strength and +30% combat XP.',
  },
  {
    id: 'warlord', name: 'Warlord', aiSciencePct: 0, aiCulturePct: 0, aiFaithPct: 0, aiProductionPct: 0, aiGoldPct: 0,
    aiCombat: -1, playerCombat: 1, aiCombatXpPct: 0, playerCombatXpPct: 15,
    aiStartingSettlers: 1, aiStartingWarriors: 1, aiBuildersAfterFirstDistrict: 0, aiBuildersOnCityFound: 0, aiFreeTechBoostsPerEra: 0, aiFreeCivicBoostsPerEra: 0, barbarianCampGold: 35,
    desc: 'AI starts with no yield bonuses; your units gain +1 Combat Strength and +15% combat XP.',
  },
  {
    id: 'prince', name: 'Prince', aiSciencePct: 0, aiCulturePct: 0, aiFaithPct: 0, aiProductionPct: 0, aiGoldPct: 0,
    aiCombat: 0, playerCombat: 0, aiCombatXpPct: 0, playerCombatXpPct: 0,
    aiStartingSettlers: 1, aiStartingWarriors: 1, aiBuildersAfterFirstDistrict: 0, aiBuildersOnCityFound: 0, aiFreeTechBoostsPerEra: 0, aiFreeCivicBoostsPerEra: 0, barbarianCampGold: 30,
    desc: 'No difficulty-specific yield, combat, or combat XP bonuses.',
  },
  {
    id: 'king', name: 'King', aiSciencePct: 8, aiCulturePct: 8, aiFaithPct: 8, aiProductionPct: 20, aiGoldPct: 20,
    aiCombat: 1, playerCombat: 0, aiCombatXpPct: 10, playerCombatXpPct: 0,
    aiStartingSettlers: 1, aiStartingWarriors: 2, aiBuildersAfterFirstDistrict: 1, aiBuildersOnCityFound: 0, aiFreeTechBoostsPerEra: 1, aiFreeCivicBoostsPerEra: 1, barbarianCampGold: 30,
    desc: 'AI gains +8% Science/Culture/Faith, +20% Production/Gold, +1 Combat Strength and extra starting power.',
  },
  {
    id: 'emperor', name: 'Emperor', aiSciencePct: 16, aiCulturePct: 16, aiFaithPct: 16, aiProductionPct: 40, aiGoldPct: 40,
    aiCombat: 2, playerCombat: 0, aiCombatXpPct: 20, playerCombatXpPct: 0,
    aiStartingSettlers: 2, aiStartingWarriors: 3, aiBuildersAfterFirstDistrict: 0, aiBuildersOnCityFound: 1, aiFreeTechBoostsPerEra: 2, aiFreeCivicBoostsPerEra: 2, barbarianCampGold: 30,
    desc: 'AI gains +16% Science/Culture/Faith, +40% Production/Gold, +2 Combat Strength and extra starting power.',
  },
  {
    id: 'immortal', name: 'Immortal', aiSciencePct: 24, aiCulturePct: 24, aiFaithPct: 24, aiProductionPct: 60, aiGoldPct: 60,
    aiCombat: 3, playerCombat: 0, aiCombatXpPct: 30, playerCombatXpPct: 0,
    aiStartingSettlers: 2, aiStartingWarriors: 4, aiBuildersAfterFirstDistrict: 0, aiBuildersOnCityFound: 2, aiFreeTechBoostsPerEra: 3, aiFreeCivicBoostsPerEra: 3, barbarianCampGold: 30,
    desc: 'AI gains +24% Science/Culture/Faith, +60% Production/Gold, +3 Combat Strength and extra starting power.',
  },
  {
    id: 'deity', name: 'Deity', aiSciencePct: 32, aiCulturePct: 32, aiFaithPct: 32, aiProductionPct: 80, aiGoldPct: 80,
    aiCombat: 4, playerCombat: 0, aiCombatXpPct: 40, playerCombatXpPct: 0,
    aiStartingSettlers: 3, aiStartingWarriors: 5, aiBuildersAfterFirstDistrict: 0, aiBuildersOnCityFound: 2, aiFreeTechBoostsPerEra: 4, aiFreeCivicBoostsPerEra: 4, barbarianCampGold: 25,
    desc: 'AI gains +32% Science/Culture/Faith, +80% Production/Gold, +4 Combat Strength and a major starting advantage.',
  },
];

export const DIFFICULTY_BY_ID: Record<string, DifficultyDef> = Object.fromEntries(DIFFICULTIES.map((d) => [d.id, d]));
