import type { City, Civ, DistrictType, GameState, GreatPersonClass, Tile, Yields } from './types';
import { addYields, emptyYields, GREAT_PERSON_CLASSES } from './types';
import { TERRAINS, FEATURES, RESOURCE_BY_ID, IMPROVEMENT_BY_ID, NATURAL_WONDER_BY_ID } from './data/terrain';
import { DISTRICT_BY_ID } from './data/districts';
import { BUILDING_BY_ID } from './data/buildings';
import { WONDER_BY_ID } from './data/wonders';
import { UNIT_BY_ID } from './data/units';
import { civMods } from './mods';
import { getCiv, getTile, hasTech, isWater, tileNeighbors } from './map';

export function tileYields(state: GameState, tile: Tile, civ?: Civ): Yields {
  const y = emptyYields();
  const terrain = TERRAINS[tile.terrain];
  if (terrain) addYields(y, terrain.yields);
  if (tile.hills) y.production += 1;
  if (tile.feature) addYields(y, FEATURES[tile.feature]?.yields);
  if (tile.resource) {
    const res = RESOURCE_BY_ID[tile.resource];
    if (res) {
      const visible = !res.revealTech || !civ || hasTech(civ, res.revealTech);
      if (visible) addYields(y, res.yields);
    }
  }
  if (tile.improvement && !tile.improvementPillaged) {
    const imp = IMPROVEMENT_BY_ID[tile.improvement];
    if (imp) addYields(y, imp.yields);
  }
  if (tile.naturalWonder) {
    const nw = NATURAL_WONDER_BY_ID[tile.naturalWonder];
    if (nw) addYields(y, nw.yields);
  }
  if (tile.district || tile.wonder) {
    // Districts and wonders replace the tile's worked yields.
    return emptyYields();
  }
  return y;
}

export function tileYieldScore(y: Yields): number {
  return y.food * 2.4 + y.production * 2.1 + y.gold * 0.6 + y.science * 1.3 + y.culture * 1.0 + y.faith * 0.6;
}

export function districtAdjacencyYields(state: GameState, city: City, tile: Tile): Yields {
  const y = emptyYields();
  if (!tile.district) return y;
  const type = tile.district.type;
  const adj = tileNeighbors(state, tile);
  let mountains = 0;
  let forests = 0;
  let rainforest = 0;
  let districts = 0;
  let wonders = 0;
  let mines = 0;
  let seaResources = 0;
  let naturalWonders = 0;
  let river = tile.river;
  let harborAdj = false;
  let cityCenterAdj = false;
  for (const n of adj) {
    if (n.terrain === 'mountain') mountains++;
    if (n.feature === 'forest') forests++;
    if (n.feature === 'rainforest') rainforest++;
    if (n.district) districts++;
    if (n.wonder) wonders++;
    if (n.improvement === 'mine' || n.improvement === 'quarry') mines++;
    if (n.resource && RESOURCE_BY_ID[n.resource] && isWater(n)) seaResources++;
    if (n.naturalWonder) naturalWonders++;
    if (n.river) river = true;
    if (n.district?.type === 'harbor') harborAdj = true;
    if (n.cityId === city.id && n.q === city.q && n.r === city.r) cityCenterAdj = true;
  }
  switch (type) {
    case 'campus':
      y.science += mountains + Math.floor(rainforest / 2) + Math.floor(districts / 2) + naturalWonders;
      break;
    case 'holySite':
      y.faith += mountains + Math.floor(forests / 2) + naturalWonders * 2;
      break;
    case 'commercialHub':
      if (river) y.gold += 2;
      if (harborAdj) y.gold += 1;
      y.gold += Math.floor(districts / 2);
      break;
    case 'theaterSquare':
      y.culture += wonders + Math.floor(districts / 2);
      break;
    case 'industrialZone':
      y.production += mines + Math.floor(districts / 2);
      break;
    case 'harbor':
      y.gold += seaResources + Math.floor(districts / 2);
      if (cityCenterAdj) y.gold += 1;
      break;
    default:
      break;
  }
  return y;
}

export function cityBuildings(state: GameState, city: City): string[] {
  const out = [...city.buildings];
  for (const t of state.tiles) {
    if (t.cityId !== city.id || !t.district?.complete) continue;
    for (const b of t.district.buildings) if (!out.includes(b)) out.push(b);
  }
  return out;
}

function baseCityAmenities(state: GameState, city: City): number {
  const civ = getCiv(state, city.owner);
  let amenities = city.isCapital ? 1 : 0;
  for (const tile of state.tiles) {
    if (tile.cityId !== city.id) continue;
    if (tile.district?.complete) amenities += DISTRICT_BY_ID[tile.district.type]?.amenities ?? 0;
    if (tile.wonder) amenities += WONDER_BY_ID[tile.wonder]?.amenities ?? 0;
  }
  for (const id of cityBuildings(state, city)) amenities += BUILDING_BY_ID[id]?.amenities ?? 0;
  if (civ) {
    amenities += civMods(state, civ).amenities ?? 0;
    if (Object.values(civ.diplomacy).some((d) => d.war && d.warTurns > 8)) amenities -= 1;
  }
  return amenities;
}

/** Luxury copies grant one Amenity to each of up to four cities most in need. */
function luxuryAmenitiesForCity(state: GameState, civ: Civ, target: City): number {
  const luxuries = new Set<string>();
  for (const tile of state.tiles) {
    if (tile.owner !== civ.id || !tile.resource || !tile.improvement || tile.improvementPillaged) continue;
    const resource = RESOURCE_BY_ID[tile.resource];
    if (resource?.kind === 'luxury' && (!resource.revealTech || hasTech(civ, resource.revealTech))) luxuries.add(resource.id);
  }
  if (luxuries.size === 0) return 0;

  const cities = state.cities.filter((city) => city.owner === civ.id);
  const allocated = new Map(cities.map((city) => [city.id, 0]));
  const baseAmenities = new Map(cities.map((city) => [city.id, baseCityAmenities(state, city)]));
  const amenityNeeds = new Map(cities.map((city) => [city.id, Math.floor(Math.max(0, city.pop - 1) / 2)]));
  for (const _luxury of luxuries) {
    const ranked = [...cities].sort((a, b) => {
      const needA = (amenityNeeds.get(a.id) ?? 0) - (baseAmenities.get(a.id) ?? 0) - (allocated.get(a.id) ?? 0);
      const needB = (amenityNeeds.get(b.id) ?? 0) - (baseAmenities.get(b.id) ?? 0) - (allocated.get(b.id) ?? 0);
      return needB - needA || a.id - b.id;
    });
    for (const city of ranked.slice(0, 4)) allocated.set(city.id, (allocated.get(city.id) ?? 0) + 1);
  }
  return allocated.get(target.id) ?? 0;
}

export function cityDistricts(state: GameState, city: City): { type: DistrictType; tile: Tile }[] {
  const out: { type: DistrictType; tile: Tile }[] = [];
  for (const t of state.tiles) {
    if (t.cityId === city.id && t.district?.complete) out.push({ type: t.district.type, tile: t });
  }
  return out;
}

export interface CityStats {
  yields: Yields;
  grossFood: number;
  foodConsumption: number;
  foodSurplus: number;
  growthNeeded: number;
  turnsToGrow: number;
  housing: number;
  amenities: number;
  amenitiesNeeded: number;
  workedTiles: string[];
  districtCount: number;
  specialtyDistricts: number;
  maintenance: number;
  tourism: number;
  greatPeople: Record<GreatPersonClass, number>;
  defense: number;
  buildings: string[];
}

export function growthNeeded(pop: number): number {
  return Math.floor(15 + 8 * (pop - 1) + Math.pow(Math.max(0, pop - 1), 1.5));
}

export function cityStats(state: GameState, city: City): CityStats {
  const civ = getCiv(state, city.owner);
  const mods = civ ? civMods(state, civ) : {};
  const y = emptyYields();
  const center = getTile(state, city.q, city.r);
  const worked: string[] = [];
  let grossFood = 0;

  // City center yields are always worked and include the palace.
  if (center) {
    const cy = tileYields(state, center, civ);
    // City centers always provide at least 2 food / 1 production.
    cy.food = Math.max(cy.food, 2);
    cy.production = Math.max(cy.production, 1);
    addYields(y, cy);
    grossFood += cy.food;
    worked.push(`${center.q},${center.r}`);
  }

  // Choose the best tiles for the population.
  const candidates: { tile: Tile; y: Yields; score: number }[] = [];
  for (const t of state.tiles) {
    if (t.cityId !== city.id || (t.q === city.q && t.r === city.r)) continue;
    if (t.district || t.wonder) continue;
    if (!civ) continue;
    const ty = tileYields(state, t, civ);
    let score = tileYieldScore(ty);
    if (city.focus === 'food') score = ty.food * 4 + ty.production * 1.2 + ty.gold * 0.2;
    else if (city.focus === 'production') score = ty.production * 4 + ty.food * 1.4 + ty.gold * 0.2;
    else if (city.focus === 'gold') score = ty.gold * 4 + ty.food * 1.5 + ty.production * 0.8;
    else if (city.focus === 'science') score = ty.science * 4 + ty.food * 1.5 + ty.production * 0.8;
    else if (city.focus === 'culture') score = ty.culture * 4 + ty.food * 1.5 + ty.production * 0.8;
    else if (city.focus === 'faith') score = ty.faith * 4 + ty.food * 1.5 + ty.production * 0.8;
    candidates.push({ tile: t, y: ty, score });
  }
  candidates.sort((a, b) => b.score - a.score);
  const workCount = Math.max(0, city.pop);
  for (let i = 0; i < Math.min(workCount, candidates.length); i++) {
    const c = candidates[i];
    addYields(y, c.y);
    grossFood += c.y.food;
    worked.push(`${c.tile.q},${c.tile.r}`);
  }

  // Districts and their buildings.
  const buildings = cityBuildings(state, city);
  let maintenance = 0;
  let tourism = 0;
  const greatPeople: Record<GreatPersonClass, number> = {
    scientist: 0, engineer: 0, merchant: 0, general: 0, admiral: 0, prophet: 0, writer: 0, artist: 0, musician: 0,
  };
  let housing = 2;
  // The capital starts with one free Amenity; other cities do not.
  let amenities = city.isCapital ? 1 : 0;
  let defense = 0;
  let districtCount = 0;
  let specialtyDistricts = 0;

  if (center?.freshWater) housing += 3;
  else if (center) {
    const coastal = tileNeighbors(state, center).some((n) => isWater(n));
    if (coastal) housing += 1;
  }

  for (const t of state.tiles) {
    if (t.cityId !== city.id || !t.district?.complete) continue;
    districtCount++;
    const dd = DISTRICT_BY_ID[t.district.type];
    if (t.district.type !== 'aqueduct' && t.district.type !== 'neighborhood') specialtyDistricts++;
    if (dd) {
      addYields(y, dd.yields);
      housing += dd.housing ?? 0;
      amenities += dd.amenities ?? 0;
      defense += dd.defense ?? 0;
      for (const cls of GREAT_PERSON_CLASSES) {
        greatPeople[cls] += dd.greatPeople?.[cls] ?? 0;
      }
    }
    addYields(y, districtAdjacencyYields(state, city, t));
    for (const bid of t.district.buildings) {
      const b = BUILDING_BY_ID[bid];
      if (!b) continue;
      addYields(y, b.yields);
      housing += b.housing ?? 0;
      amenities += b.amenities ?? 0;
      defense += b.defense ?? 0;
      maintenance += b.maintenance;
      tourism += b.tourism ?? 0;
      for (const cls of GREAT_PERSON_CLASSES) greatPeople[cls] += b.greatPeople?.[cls] ?? 0;
    }
  }
  for (const bid of city.buildings) {
    const b = BUILDING_BY_ID[bid];
    if (!b) continue;
    addYields(y, b.yields);
    housing += b.housing ?? 0;
    amenities += b.amenities ?? 0;
    defense += b.defense ?? 0;
    maintenance += b.maintenance;
    tourism += b.tourism ?? 0;
    for (const cls of GREAT_PERSON_CLASSES) greatPeople[cls] += b.greatPeople?.[cls] ?? 0;
  }
  for (const t of state.tiles) {
    if (t.cityId !== city.id || !t.wonder) continue;
    const w = WONDER_BY_ID[t.wonder];
    if (!w) continue;
    addYields(y, w.yields);
    housing += w.housing ?? 0;
    amenities += w.amenities ?? 0;
    defense += w.defense ?? 0;
    tourism += w.tourism ?? 0;
    for (const cls of GREAT_PERSON_CLASSES) greatPeople[cls] += w.greatPeople?.[cls] ?? 0;
  }

  // Allocate each improved luxury type to the four cities that need it most.
  if (civ) {
    amenities += luxuryAmenitiesForCity(state, civ, city);
    // War weariness.
    const wars = Object.values(civ.diplomacy).filter((d) => d.war);
    if (wars.some((d) => d.warTurns > 8)) amenities -= 1;
  }

  // Population yields.
  y.science += city.pop * 0.5;
  y.culture += city.pop * 0.3;

  // Domestic trade route Food and Production belong to the destination city.
  // They are not empire-wide yields, so apply them before city modifiers.
  if (civ) {
    for (const route of civ.tradeRoutes) {
      if (route.toCity !== city.id) continue;
      y.food += route.yields.food;
      y.production += route.yields.production;
    }
  }

  // Flat modifiers.
  y.food += mods.cityFood ?? 0;
  y.production += mods.cityProduction ?? 0;
  y.gold += mods.cityGold ?? 0;
  y.science += mods.cityScience ?? 0;
  y.culture += mods.cityCulture ?? 0;
  y.faith += mods.cityFaith ?? 0;

  // Percent modifiers.
  const pct = (base: number, p: number | undefined) => base * (1 + (p ?? 0) / 100);
  y.food = pct(y.food, mods.foodPct);
  y.production = pct(y.production, mods.productionPct);
  y.gold = pct(y.gold, mods.goldPct);
  y.science = pct(y.science, mods.sciencePct);
  y.culture = pct(y.culture, mods.culturePct);
  y.faith = pct(y.faith, mods.faithPct);

  housing += mods.housing ?? 0;
  amenities += mods.amenities ?? 0;
  defense += mods.cityDefense ?? 0;

  // The first two citizens require no Amenities; each additional pair does.
  const amenitiesNeeded = Math.floor(Math.max(0, city.pop - 1) / 2);
  const amenitySurplus = amenities - amenitiesNeeded;
  let growthMult = 1;
  let yieldMult = 1;
  if (amenitySurplus >= 3) {
    growthMult = 1.2;
    yieldMult = 1.1;
  } else if (amenitySurplus >= 1) {
    growthMult = 1.1;
    yieldMult = 1.05;
  } else if (amenitySurplus <= -3) {
    growthMult = 0.7;
    yieldMult = 0.9;
  } else if (amenitySurplus < 0) {
    growthMult = 0.85;
    yieldMult = 0.95;
  }
  if (city.pop >= housing + 5) growthMult = 0;
  else if (city.pop >= housing) growthMult *= 0.25;
  else if (city.pop >= housing - 1) growthMult *= 0.5;
  growthMult *= 1 + (mods.growthPct ?? 0) / 100;
  if (city.resistanceTurns > 0) {
    y.production = 0;
    y.gold = 0;
    y.science = 0;
    y.culture = 0;
    y.faith = 0;
  }
  for (const k of Object.keys(y) as (keyof Yields)[]) {
    if (k !== 'food') y[k] *= yieldMult;
  }

  grossFood = y.food;
  const foodConsumption = city.pop * 2;
  let foodSurplus = grossFood - foodConsumption;
  foodSurplus *= growthMult;
  const need = growthNeeded(city.pop);
  const turnsToGrow = foodSurplus > 0 ? Math.ceil((need - city.food) / foodSurplus) : 0;

  // Great people points percentage.
  for (const cls of GREAT_PERSON_CLASSES) {
    let v = greatPeople[cls] * (1 + (mods.greatPeoplePct ?? 0) / 100);
    if (cls === 'general') v *= 1 + (mods.greatGeneralPct ?? 0) / 100;
    if (cls === 'scientist') v *= 1 + (mods.greatScientistPct ?? 0) / 100;
    if (cls === 'prophet') v *= 1 + (mods.greatProphetPct ?? 0) / 100;
    greatPeople[cls] = v;
  }

  return {
    yields: y,
    grossFood,
    foodConsumption,
    foodSurplus,
    growthNeeded: need,
    turnsToGrow,
    housing,
    amenities,
    amenitiesNeeded,
    workedTiles: worked,
    districtCount,
    specialtyDistricts,
    maintenance,
    tourism,
    greatPeople,
    defense,
    buildings,
  };
}

export interface CivYields {
  yields: Yields;
  maintenance: number;
  unitMaintenance: number;
  tourism: number;
  science: number;
  culture: number;
  goldIncome: number;
  faithIncome: number;
  greatPeople: Record<GreatPersonClass, number>;
}

export function civYields(state: GameState, civ: Civ): CivYields {
  const mods = civMods(state, civ);
  const total = emptyYields();
  let maintenance = 0;
  let tourism = 0;
  let unitMaintenance = 0;
  const greatPeople: Record<GreatPersonClass, number> = {
    scientist: 0, engineer: 0, merchant: 0, general: 0, admiral: 0, prophet: 0, writer: 0, artist: 0, musician: 0,
  };
  for (const city of state.cities) {
    if (city.owner !== civ.id) continue;
    const st = cityStats(state, city);
    addYields(total, st.yields);
    maintenance += st.maintenance;
    tourism += st.tourism;
    for (const cls of GREAT_PERSON_CLASSES) greatPeople[cls] += st.greatPeople[cls];
  }
  for (const u of state.units) {
    if (u.owner !== civ.id) continue;
    const def = UNIT_BY_ID[u.type];
    if (def) unitMaintenance += Math.max(0, def.maintenance + (mods.maintenance ?? 0));
  }
  // Trade routes yield Gold, Science, Culture and Faith empire-wide. Domestic
  // route Food and Production are applied to their destination city above.
  for (const tr of civ.tradeRoutes) {
    total.gold += tr.yields.gold;
    total.science += tr.yields.science;
    total.culture += tr.yields.culture;
    total.faith += tr.yields.faith;
  }
  // Diplomatic trade agreements with other major civilizations.
  for (const [id, d] of Object.entries(civ.diplomacy)) {
    if (!d.tradeAgreement || (d.tradeTurns ?? 0) <= 0) continue;
    const other = getCiv(state, Number(id));
    if (!other || !other.alive || other.isCityState) continue;
    total.gold += 2;
  }
  total.gold += mods.empireGold ?? 0;
  total.science += mods.empireScience ?? 0;
  total.culture += mods.empireCulture ?? 0;
  total.faith += mods.empireFaith ?? 0;
  // Trade modifiers.
  total.gold += (mods.tradeGold ?? 0) * civ.tradeRoutes.length;
  total.science += (mods.tradeScience ?? 0) * civ.tradeRoutes.length;
  total.culture += (mods.tradeCulture ?? 0) * civ.tradeRoutes.length;
  total.faith += (mods.tradeFaith ?? 0) * civ.tradeRoutes.length;
  // Great works and wonders.
  tourism += civ.greatWorks * 2 + civ.bonusTourism;
  tourism *= 1 + (mods.tourismPct ?? 0) / 100;
  // Golden age.
  if (civ.age === 'golden') tourism *= 1.05;
  const goldIncome = total.gold - maintenance - unitMaintenance;
  return {
    yields: total,
    maintenance,
    unitMaintenance,
    tourism,
    science: total.science,
    culture: total.culture,
    goldIncome,
    faithIncome: total.faith,
    greatPeople,
  };
}

export function cityDefenseStrength(state: GameState, city: City): number {
  const civ = getCiv(state, city.owner);
  const mods = civ ? civMods(state, civ) : {};
  const st = cityStats(state, city);
  const era = civ ? ['ancient', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'atomic', 'information', 'future'].indexOf(civ.era) : 0;
  let best = 0;
  for (const u of state.units) {
    if (u.owner !== city.owner || u.q !== city.q || u.r !== city.r) continue;
    const def = UNIT_BY_ID[u.type];
    if (def) best = Math.max(best, def.strength ?? 0);
  }
  return 10 + era * 4 + st.defense + Math.floor(best * 0.4) + (mods.cityDefense ?? 0);
}
