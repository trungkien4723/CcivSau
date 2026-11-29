import type { Civ, GameState } from './types';
import { BUILDING_BY_ID } from './data/buildings';
import { IMPROVEMENT_BY_ID } from './data/terrain';
import { tileDistance } from './map';
import { cityBuildings } from './yields';
import { strategicResourceIncome } from './resources';
import { hasSuzerainBonus } from './mods';
import { hasGovernorPromotion } from './governors';
import { hasActiveGovernment } from './government';
import { recordPowerCO2 } from './climate';

const PLANT_RULES = {
  powerPlant: { resource: 'coal', perUnit: 4, rank: 0 },
  oilPowerPlant: { resource: 'oil', perUnit: 4, rank: 1 },
  nuclearPowerPlant: { resource: 'uranium', perUnit: 16, rank: 2 },
} as const;

/** Resolve the currently represented Gathering Storm Power sources for one empire. */
export function processCityPower(state: GameState, civ: Civ): void {
  const resourceIncome = strategicResourceIncome(state, civ);
  const cities = state.cities.filter((city) => city.owner === civ.id).sort((a, b) => a.id - b.id);
  const demand = new Map(cities.map((city) => [city.id, cityBuildings(state, city).reduce((sum, id) => {
    const def = stateBuilding(id);
    return sum + (def?.powerLoad ?? 0);
  }, 0) + (city.terrestrialStations ?? 0) * 5]));
  const biosphereBuilt = state.tiles.some((tile) => tile.owner === civ.id && tile.wonder === 'biosphere');
  const cardiff = state.civs.some((cityState) => cityState.isCityState && cityState.civ === 'cardiff' &&
    hasSuzerainBonus(state, civ.id, cityState.id));
  const mexicoCityRange = state.civs.some((cityState) => state.ruleset === 'gatheringStorm' && cityState.isCityState && ['mexicoCity', 'toronto'].includes(cityState.civ) &&
    hasSuzerainBonus(state, civ.id, cityState.id)) ? 3 : 0;
  const renewableSupply = new Map(cities.map((city) => [city.id,
    state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === civ.id && tile.improvement && !tile.improvementPillaged)
      .reduce((sum, tile) => sum + ((IMPROVEMENT_BY_ID[tile.improvement!]?.powerOutput ?? 0) +
        (hasGovernorPromotion(state, city.id, 'reyna', 'renewableSubsidizer') &&
          ['offshoreWindFarm', 'solarFarm', 'windFarm', 'geothermalPlant'].includes(tile.improvement!) ? 2 : 0)) * (biosphereBuilt ? 3 : 1), 0) +
      state.tiles.filter((tile) => tile.cityId === city.id && tile.owner === civ.id && tile.district?.type === 'dam' &&
        tile.district.complete && !tile.district.pillaged && tile.district.buildings.includes('hydroelectricDam') &&
        !tile.district.pillagedBuildings?.includes('hydroelectricDam'))
        .reduce((sum) => sum + ((BUILDING_BY_ID.hydroelectricDam?.powerOutput ?? 6) +
          (hasGovernorPromotion(state, city.id, 'reyna', 'renewableSubsidizer') ? 2 : 0)) * (biosphereBuilt ? 3 : 1), 0)]));
  const renewableMultiplier = biosphereBuilt ? 3 : 1;
  const cardiffSupply = new Map(cities.map((city) => [city.id, cardiff
    ? cityBuildings(state, city).filter((id) => ['lighthouse', 'shipyard', 'seaport'].includes(id)).length * 2 * renewableMultiplier : 0]));
  const governmentSupply = new Map(cities.map((city) => [city.id, hasActiveGovernment(civ, 'syntheticTechnocracy')
    ? 3 * renewableMultiplier : 0]));
  const fuelSupply = new Map(cities.map((city) => [city.id, 0]));
  const fuelUsed = new Map(cities.map((city) => [city.id, { coal: 0, oil: 0, uranium: 0 }]));
  const supplied = new Map(cities.map((city) => [city.id,
    (renewableSupply.get(city.id) ?? 0) + (cardiffSupply.get(city.id) ?? 0) + (governmentSupply.get(city.id) ?? 0)]));
  const plants = state.tiles.flatMap((tile) => {
    const district = tile.district;
    if (tile.owner !== civ.id || !district?.complete || district.pillaged) return [];
    const plantId = district.buildings.find((id) => id in PLANT_RULES && !district.pillagedBuildings?.includes(id));
    if (!plantId) return [];
    const rule = PLANT_RULES[plantId as keyof typeof PLANT_RULES];
    const industrialistBonus = tile.cityId !== undefined && hasGovernorPromotion(state, tile.cityId, 'magnus', 'industrialist') ? 1 : 0;
    return [{ tile, resource: rule.resource, perUnit: rule.perUnit + industrialistBonus, rank: rule.rank, buffer: 0 }];
  });

  // Renewable power in a city is used before drawing fuel from a regional plant.
  for (const city of cities) {
    let unmet = Math.max(0, (demand.get(city.id) ?? 0) - (supplied.get(city.id) ?? 0));
    const center = state.tiles.find((tile) => tile.q === city.q && tile.r === city.r);
    if (!center || unmet <= 0) continue;
    const sources = plants.filter((plant) => tileDistance(plant.tile, center) <= 6 + mexicoCityRange).sort((a, b) => {
      // Civ VI uses the most power-efficient fuel first; stockpile and income
      // break ties, followed by the more advanced plant/resource type.
      const efficiencyDifference = b.perUnit - a.perUnit;
      const stockDifference = (civ.strategicStockpile[b.resource] ?? 0) - (civ.strategicStockpile[a.resource] ?? 0);
      const incomeDifference = (resourceIncome.get(b.resource) ?? 0) - (resourceIncome.get(a.resource) ?? 0);
      return efficiencyDifference || stockDifference || incomeDifference || b.rank - a.rank;
    });
    for (const plant of sources) {
      if (unmet <= 0) break;
      const stock = Math.max(0, Math.floor(civ.strategicStockpile[plant.resource] ?? 0));
      if (plant.buffer < unmet && stock > 0) {
        const neededFuel = Math.ceil((unmet - plant.buffer) / plant.perUnit);
        const fuel = Math.min(stock, neededFuel);
        plant.buffer += fuel * plant.perUnit;
        civ.strategicStockpile[plant.resource] -= fuel;
        if (plant.tile.cityId !== undefined) {
          const burned = fuelUsed.get(plant.tile.cityId);
          if (burned) burned[plant.resource] += fuel;
        }
        // Power is generated in whole resource chunks (4/16 Power each), so
        // emissions follow the fuel burned even if some generated Power is
        // left unused after all regional demand has been served.
        recordPowerCO2(civ, plant.resource, fuel * plant.perUnit);
      }
      const draw = Math.min(unmet, plant.buffer);
      plant.buffer -= draw;
      unmet -= draw;
      supplied.set(city.id, (supplied.get(city.id) ?? 0) + draw);
      fuelSupply.set(city.id, (fuelSupply.get(city.id) ?? 0) + draw);
    }
  }

  for (const city of cities) {
    city.powerDemand = demand.get(city.id) ?? 0;
    city.powerSupplied = supplied.get(city.id) ?? 0;
    city.powerSources = {
      renewable: renewableSupply.get(city.id) ?? 0,
      cardiff: cardiffSupply.get(city.id) ?? 0,
      fuelPlant: fuelSupply.get(city.id) ?? 0,
      government: governmentSupply.get(city.id) ?? 0,
    };
    city.powerFuelUsed = fuelUsed.get(city.id) ?? { coal: 0, oil: 0, uranium: 0 };
    city.powered = city.powerDemand === 0 || city.powerSupplied >= city.powerDemand;
  }
}

function stateBuilding(id: string) {
  return BUILDING_BY_ID[id];
}
