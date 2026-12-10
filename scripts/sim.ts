import { createGame } from '../src/game/state';
import { endTurn } from '../src/game/turn';
import { victoryProgress } from '../src/game/victory';
import { civDisplayName } from '../src/game/state';
import { VICTORY_TYPES, type GameSpeedId, type SelectableVictoryType } from '../src/game/types';
import { GAME_SPEEDS } from '../src/game/speed';
import { UNIT_BY_ID } from '../src/game/data/units';
import { CIV_BY_ID } from '../src/game/data/civs';
import { bestAttackOption, canAttackCity } from '../src/game/combat';
import { hexDistance } from '../src/game/hex';
import { cityIsBesieged } from '../src/game/cities';
import { getTile, isImpassable, isTileInEnemyZoneOfControl, isWater, tileNeighbors } from '../src/game/map';
import { techCost } from '../src/game/research';
import { cityBuildings, cityStats, civYields } from '../src/game/yields';
import { PROJECT_BY_ID } from '../src/game/data/projects';
import { DISTRICT_BY_ID } from '../src/game/data/districts';
import { techRoute } from '../src/game/research';
import { availableDistrictsForCity, availableProjectsForCity, districtCountForCity, findDistrictTile, maxDistricts, productionCost, unitBuildBlocker } from '../src/game/cities';
import { tradeRouteCapacity, tradeRouteOptions } from '../src/game/trade';
import { strategicResourceAccessCount } from '../src/game/resources';
import { RESOURCE_BY_ID } from '../src/game/data/terrain';
import { unitUpgradeInfos } from '../src/game/units';

const victoryArg = process.argv[9];
const victoryTypes: SelectableVictoryType[] | undefined = victoryArg === undefined ? undefined
  : victoryArg === 'none' ? [] : victoryArg.split(',') as SelectableVictoryType[];
const turnLimit = process.argv[10] ? Number(process.argv[10]) : undefined;
const gameSpeed = process.argv[11] as GameSpeedId | undefined;
const aiCivs = process.argv[12]?.split(',').filter(Boolean);
const mapType = process.argv[13] as 'continents' | 'pangaea' | 'archipelago' | undefined;
if (victoryTypes?.some((type) => !VICTORY_TYPES.includes(type))) {
  throw new Error(`Unknown victory type: ${victoryArg}`);
}
if (turnLimit !== undefined && (!Number.isInteger(turnLimit) || turnLimit < 1)) {
  throw new Error(`Invalid turn limit: ${process.argv[10]}`);
}
if (gameSpeed && !Object.hasOwn(GAME_SPEEDS, gameSpeed)) {
  throw new Error(`Unknown game speed: ${gameSpeed}`);
}
if (mapType && !['continents', 'pangaea', 'archipelago'].includes(mapType)) {
  throw new Error(`Unknown map type: ${mapType}`);
}

const state = createGame({
  seed: Number(process.argv[2] ?? 12345),
  spectator: true,
  civCount: Number(process.argv[3] ?? 6),
  cityStateCount: Number(process.argv[5] ?? 6),
  width: process.argv[6] ? Number(process.argv[6]) : undefined,
  height: process.argv[7] ? Number(process.argv[7]) : undefined,
  difficulty: process.argv[8] ?? 'prince',
  ...(gameSpeed ? { gameSpeed } : {}),
  ...(aiCivs ? { aiCivs } : {}),
  ...(mapType ? { mapType } : {}),
  ...(victoryTypes?.includes('diplomatic') ? { ruleset: 'gatheringStorm' as const } : {}),
  ...(victoryTypes ? { victoryTypes } : {}),
  ...(turnLimit !== undefined ? { turnLimit } : {}),
});
// Autoplay every civilization.
for (const civ of state.civs) civ.isHuman = false;

const turns = Number(process.argv[4] ?? 100);
console.log(`Ruleset: ${state.ruleset}; speed: ${state.gameSpeed}; turn limit: ${state.turnLimit}; victory types: ${state.victoryTypes.length ? state.victoryTypes.join(', ') : 'none'}`);
const t0 = Date.now();
for (let i = 0; i < turns; i++) {
  if (state.winner) break;
  endTurn(state, undefined, (currentState, civ, observation) => {
    if (observation.kind === 'strategic') {
      console.log(`  ai-trade T${currentState.turn} ${civ.civ} ${currentState.civs[observation.buyerId]?.civ}<-` +
        `${currentState.civs[observation.sellerId]?.civ} ${observation.amount} ${observation.resourceId} ${observation.outcome}`);
    }
  }, (currentState, civ, observation) => {
    if (observation.decisionReason?.startsWith('gather-for-domination') ||
        observation.decisionReason === 'domination-siege-ring' ||
        observation.decisionReason === 'domination-capital-ring-clear' ||
        observation.decisionReason === 'domination-city-assault' ||
        observation.decisionReason === 'domination-capital-strike' ||
        observation.decisionReason === 'domination-capital-assault') {
      console.log(`  ai-action T${currentState.turn} ${civ.civ} unit=${observation.unitId}/${observation.type} ${observation.decisionReason} at=${observation.q},${observation.r} target=${observation.decisionTarget?.q ?? '?'},${observation.decisionTarget?.r ?? '?'} moved=${observation.moved} attacked=${observation.attacked} hp=${observation.hpAfter} moves=${observation.movesBefore}->${observation.movesAfter}`);
    }
  }, (_currentState, civ, peace) => {
    console.log(`  peace T${_currentState.turn} ${civ.civ} offerer=${_currentState.civs[peace.offererId]?.civ} recipient=${_currentState.civs[peace.recipientId]?.civ} outcome=${peace.outcome}${peace.reason ? ` reason=${peace.reason}` : ''} terms=${JSON.stringify(peace.terms)}`);
  });
  if ((i + 1) % 10 === 0) {
    const alive = state.civs.filter((c) => !c.isCityState && c.alive);
    const wars = state.civs.flatMap((civ) => Object.entries(civ.diplomacy)
      .filter(([id, relation]) => Number(id) > civ.id && relation.war).map(([id, relation]) =>
        `${civ.civ}-${state.civs[Number(id)]?.civ ?? id}:${relation.warTurns ?? 0}`));
    const capitals = state.cities.filter((city) => city.originalCapital)
      .map((city) => `${state.civs[city.originalOwner]?.civ ?? city.originalOwner}>${state.civs[city.owner]?.civ ?? city.owner}`);
    const relations = alive.flatMap((civ) => alive.filter((other) => other.id !== civ.id && other.id > civ.id)
      .map((other) => {
        const relation = civ.diplomacy[other.id];
        const reverseRelation = other.diplomacy[civ.id];
        const strength = (ownerId: number) => state.units.filter((unit) => unit.owner === ownerId)
          .reduce((sum, unit) => sum + Math.max(UNIT_BY_ID[unit.type]?.strength ?? 0,
            UNIT_BY_ID[unit.type]?.rangedStrength ?? 0, UNIT_BY_ID[unit.type]?.bombardStrength ?? 0), 0);
        return `${civ.civ}-${other.civ}:met=${!!relation?.met},friend=${!!relation?.friendship},att=${Math.round(relation?.attitude ?? 0)},force=${Math.round(strength(civ.id))}/${Math.round(strength(other.id))},warTurns=${relation?.warTurns ?? 0}/${reverseRelation?.warTurns ?? 0},peaceOffer=${!!relation?.peaceOfferPending}/${!!reverseRelation?.peaceOfferPending},peaceDeclinedUntil=${relation?.peaceOfferDeclinedUntilTurn ?? 0}/${reverseRelation?.peaceOfferDeclinedUntilTurn ?? 0},rally=${civ.flags.aiWarRallyTargetCiv ?? 0}`;
      }));
    const front = alive.flatMap((civ) => {
      const enemyCapitals = state.cities.filter((city) => city.originalCapital && city.owner !== civ.id && civ.diplomacy[city.owner]?.war);
      return enemyCapitals.flatMap((city) => state.units.filter((unit) => unit.owner === civ.id &&
        hexDistance(unit.q, unit.r, city.q, city.r) <= 3).map((unit) => {
        const option = bestAttackOption(state, unit);
        const target = option?.target;
        return `${civ.civ}.${unit.type}@${unit.q},${unit.r}:hp${unit.hp}:mv${unit.moves}:att${unit.hasAttacked}:canCity${canAttackCity(state, unit, city)}:best=${target && 'pop' in target ? `city${target.id}` : target && 'moves' in target ? `unit${target.owner}/${target.type}` : 'none'}`;
      }));
    });
    const capitalRings = state.cities.filter((city) => city.originalCapital &&
      state.civs.some((civ) => civ.aiVictoryGoal === 'domination' && civ.diplomacy[city.owner]?.war))
      .map((city) => `${state.civs[city.owner]?.civ}@${city.q},${city.r}[${tileNeighbors(state, getTile(state, city.q, city.r)!).map((tile) => {
        const domain = isWater(tile) ? 'sea' : 'land';
        const occupants = state.units.filter((unit) => unit.q === tile.q && unit.r === tile.r)
          .map((unit) => `${state.civs[unit.owner]?.civ ?? unit.owner}:${unit.type}`).join('+') || '-';
        const blocked = isImpassable(tile) ? 'impassable' : `zoc:${isTileInEnemyZoneOfControl(state, city.owner, tile, domain) ? 'yes' : 'no'}`;
        return `${tile.q},${tile.r}/${domain}/${occupants}/${blocked}`;
      }).join(';')}]`);
    const sciencePlans = alive.map((civ) => {
      const spaceports = state.tiles.filter((tile) => tile.owner === civ.id && tile.district?.complete &&
        (DISTRICT_BY_ID[tile.district.type]?.replaces ?? tile.district.type) === 'spaceport').length;
      const queuedSpaceports = state.cities.filter((city) => city.owner === civ.id).filter((city) => {
        const order = city.production[0];
        return order?.kind === 'district' && (DISTRICT_BY_ID[order.id as keyof typeof DISTRICT_BY_ID]?.replaces ?? order.id) === 'spaceport';
      }).length;
      const spaceportWork = state.cities.filter((city) => city.owner === civ.id).flatMap((city) => {
        const order = city.production[0];
        return order?.kind === 'district' &&
          (DISTRICT_BY_ID[order.id as keyof typeof DISTRICT_BY_ID]?.replaces ?? order.id) === 'spaceport'
          ? [`${city.name}:${Math.floor(order.progress)}/${productionCost(state, city, order)}`] : [];
      });
      const ownedTiles = state.tiles.filter((tile) => tile.owner === civ.id);
      const campuses = ownedTiles.filter((tile) => tile.district?.complete &&
        (DISTRICT_BY_ID[tile.district.type]?.replaces ?? tile.district.type) === 'campus').length;
      const queuedCampuses = state.cities.filter((city) => city.owner === civ.id).filter((city) => {
        const order = city.production[0];
        return order?.kind === 'district' && (DISTRICT_BY_ID[order.id as keyof typeof DISTRICT_BY_ID]?.replaces ?? order.id) === 'campus';
      }).length;
      const scienceBuildings = ownedTiles.flatMap((tile) => tile.district?.buildings ?? [])
        .filter((id) => ['library', 'university', 'researchLab'].includes(id)).length;
      const districtMix = ownedTiles.filter((tile) => tile.district?.complete)
        .map((tile) => DISTRICT_BY_ID[tile.district!.type]?.replaces ?? tile.district!.type)
        .reduce<Record<string, number>>((counts, id) => ({ ...counts, [id]: (counts[id] ?? 0) + 1 }), {});
      const productionQueue = state.cities.filter((city) => city.owner === civ.id)
        .map((city) => `${city.name}:${city.production[0]?.kind ?? '-'}-${city.production[0]?.id ?? '-'}`).join('|');
      const campusOptions = state.cities.filter((city) => city.owner === civ.id)
        .map((city) => {
          const eligible = availableDistrictsForCity(state, city).some((type) =>
            (DISTRICT_BY_ID[type]?.replaces ?? type) === 'campus');
          const capacity = districtCountForCity(state, city) < maxDistricts(state, city);
          const tile = eligible && capacity ? findDistrictTile(state, city, civ.civ === 'korea' ? 'seowon' : 'campus') : null;
          return `${city.name}:${eligible ? 1 : 0}${capacity ? 1 : 0}${tile ? `@${tile.q},${tile.r}` : ''}`;
        }).join('|');
      const spaceOrders = state.cities.filter((city) => city.owner === civ.id).flatMap((city) => {
        const order = city.production[0];
        return order?.kind === 'project' && PROJECT_BY_ID[order.id]?.space
          ? [`${city.name}:${order.id}=${Math.floor(order.progress)}`] : [];
      });
      const spaceportOptions = state.cities.filter((city) => city.owner === civ.id)
        .map((city) => {
          const eligible = availableDistrictsForCity(state, city).some((type) =>
            (DISTRICT_BY_ID[type]?.replaces ?? type) === 'spaceport');
          const capacity = districtCountForCity(state, city) < maxDistricts(state, city);
          const site = eligible && capacity ? findDistrictTile(state, city, 'spaceport') : null;
          const production = cityStats(state, city).yields.production.toFixed(0);
          return `${city.name}:p${production}:d${districtCountForCity(state, city)}/${maxDistricts(state, city)}${site ? `@${site.q},${site.r}` : ''}`;
        });
      const spaceProjectOptions = state.cities.filter((city) => city.owner === civ.id && city.production.length === 0)
        .flatMap((city) => {
          const hasSpaceport = state.tiles.some((tile) => tile.cityId === city.id && tile.district?.complete &&
            (DISTRICT_BY_ID[tile.district.type]?.replaces ?? tile.district.type) === 'spaceport');
          return hasSpaceport
            ? availableProjectsForCity(state, city).filter((id) => PROJECT_BY_ID[id]?.space)
              .map((id) => `${city.name}:${id}`)
            : [];
        });
      const researchCost = civ.researching ? techCost(state, civ.researching) : 0;
      const science = civYields(state, civ).science;
      const rocketRoute = techRoute(state, civ, 'rocketry');
      const traders = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'trader').length +
        state.cities.filter((city) => city.owner === civ.id).reduce((count, city) => count + Number(city.production[0]?.kind === 'unit' && city.production[0].id === 'trader'), 0);
      const civDef = CIV_BY_ID[civ.civ];
      const uniqueDistrictStatus = [...new Set([civDef?.uniqueDistrict, ...(civDef?.additionalUniqueDistricts ?? [])]
        .filter((id): id is string => !!id))].map((id) => {
        const complete = state.tiles.filter((tile) => tile.owner === civ.id && tile.district?.complete && tile.district.type === id).length;
        const queued = state.cities.filter((city) => city.owner === civ.id).reduce((count, city) => count +
          city.production.filter((item) => item.kind === 'district' && item.id === id).length, 0);
        return `${id}:${complete}+${queued}`;
      }).join('|') || '-';
      const uniqueImprovementStatus = [...new Set([civDef?.uniqueImprovement, ...(civDef?.additionalUniqueImprovements ?? [])]
        .filter((id): id is string => !!id))].map((id) =>
        `${id}:${state.tiles.filter((tile) => tile.owner === civ.id && tile.improvement === id).length}`,
      ).join('|') || '-';
      const routeCapacity = tradeRouteCapacity(state, civ);
      const routeOptions = civ.tradeRoutes.length < routeCapacity
        ? state.cities.filter((city) => city.owner === civ.id).reduce((count, city) => count + tradeRouteOptions(state, civ, city).length, 0)
        : 0;
      const foreignTradingPosts = state.cities.filter((city) => city.owner !== civ.id && city.tradingPostOwners?.includes(civ.id)).length;
      const traderStates = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'trader').map((unit) =>
        `${unit.q},${unit.r}@${state.cities.find((city) => city.owner === civ.id && city.q === unit.q && city.r === unit.r)?.name ?? '-'}:route${unit.tradeRouteId ?? '-'}`).join('|') || '-';
      return `${civ.civ}:${civ.aiVictoryGoal ?? '-'}:goalChangedTurn=${civ.flags.aiVictoryGoalChangedTurn ?? '-'}:goalLead=${civ.flags.aiVictoryGoalLead ?? '-'}:goalAlt=${VICTORY_TYPES[civ.flags.aiVictoryGoalAlternative ?? -1] ?? '-'}:sci${science.toFixed(1)}:tech${civ.techs.length}:rocketRoute=${rocketRoute?.length ?? 'blocked'}:research=${civ.researching ?? '-'}(${civ.researchGoal ?? '-'}):${Math.floor(civ.researchProgress)}/${researchCost}:civic=${civ.civic ?? '-'}(${civ.civicGoal ?? '-'}):campuses=${campuses}+${queuedCampuses}:scienceBuildings=${scienceBuildings}:districts=${JSON.stringify(districtMix)}:uniqueDistricts=${uniqueDistrictStatus}:uniqueImprovements=${uniqueImprovementStatus}:spaceports=${spaceports}+${queuedSpaceports}[${spaceportWork.join('|') || '-'}]:spaceportSites=${spaceportOptions.join('|')}:spaceProjectOptions=${spaceProjectOptions.join('|') || '-'}:policies=${civ.policies.join(',') || '-'}:campusSites=${campusOptions}:tradeRoutes=${civ.tradeRoutes.length}/${routeCapacity}:traders=${traders}:routeOptions=${routeOptions}:foreignPosts=${foreignTradingPosts}:traderStates=${traderStates}:milestones=${Number(civ.spaceship.satellite)}${Number(civ.spaceship.moon)}${Number(civ.spaceship.mars)}:spaceProjects=${spaceOrders.join('|') || '-'}:queue=${productionQueue}`;
    });
    console.log(`turn ${state.turn}: cities=${state.cities.length} units=${state.units.length} civs=${alive.length} religions=${state.religions.length} wars=${wars.join(',') || 'none'} capitals=${capitals.join(',')} goals=${alive.map((c) => `${c.civ}:${c.aiVictoryGoal ?? '-'}`).join(',')} relations=${relations.join(';')} cityHp=${state.cities.filter((city) => city.originalCapital).map((city) => `${state.civs[city.owner]?.civ}@${city.q},${city.r}:${city.hp}/wall${city.wallHp}/sieged${cityIsBesieged(state, city)}`).join(',')} ring=${capitalRings.join(' ')} science=${sciencePlans.join(';')} front=${front.slice(0, 18).join('|')}`);
  }
}
const elapsed = Date.now() - t0;
console.log(`\nSimulated ${state.turn - 1} turns in ${elapsed}ms (${(elapsed / Math.max(1, state.turn - 1)).toFixed(1)}ms/turn)`);
if (state.winner) console.log(`Winner: ${civDisplayName(state.civs[state.winner.civ])} (${state.winner.type})`);
for (const civ of state.civs) {
  if (civ.isCityState) continue;
  const p = victoryProgress(state, civ);
  const civCities = state.cities.filter((city) => city.owner === civ.id);
  const foreignOriginCities = civCities.filter((city) => city.originalOwner !== civ.id).length;
  const foreignCapitals = civCities.filter((city) => city.originalCapital && city.originalOwner !== civ.id).length;
  const capital = state.cities.find((city) => city.owner === civ.id && city.isCapital);
  const convertedForeignCities = civ.religion === null ? 0 : state.cities.filter((city) => city.owner !== civ.id && city.religion === civ.religion).length;
  const greatWorks = (state.greatWorks ?? []).filter((work) => work.ownerId === civ.id).length;
  const wars = Object.entries(civ.diplomacy).filter(([, relation]) => relation.war)
    .map(([id, relation]) => `${state.civs[Number(id)]?.civ ?? id}:${relation.warTurns ?? 0}`).join(',') || 'none';
  const relations = state.civs.filter((other) => !other.isCityState && other.id !== civ.id).map((other) => {
    const relation = civ.diplomacy[other.id];
    return `${other.civ}:met=${!!relation?.met},friend=${!!relation?.friendship},att=${Math.round(relation?.attitude ?? 0)}`;
  }).join(';') || 'none';
  const unitCounts = state.units.filter((unit) => unit.owner === civ.id).reduce<Record<string, number>>((counts, unit) => {
    counts[unit.type] = (counts[unit.type] ?? 0) + 1;
    return counts;
  }, {});
  const cityDetails = civCities.map((city) => `${city.name}@${city.q},${city.r}:hp${city.hp}:walls${city.wallHp}/${city.wallMaxHp ?? 0}:pop${city.pop}${city.originalCapital ? ':capital' : ''}`).join('|');
  const productionQueueDetails = civCities.map((city) => `${city.name}:${city.production.length}[${city.production.map((item) => `${item.kind}-${item.id}`).join(',')}]`).join('|') || '-';
  const armyDetails = state.units.filter((unit) => unit.owner === civ.id && UNIT_BY_ID[unit.type]?.strength)
    .map((unit) => `${unit.type}@${unit.q},${unit.r}:hp${unit.hp}:mv${unit.moves}`).join('|');
  const traderDetails = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'trader')
    .map((unit) => `${unit.q},${unit.r}:route${unit.tradeRouteId ?? '-'}`).join('|') || '-';
  const builderDetails = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'builder')
    .map((unit) => `${unit.q},${unit.r}:charges${unit.charges ?? 0}:moves${unit.moves}${unit.aiSettleTarget ? `:target${unit.aiSettleTarget.q},${unit.aiSettleTarget.r}` : ''}`).join('|') || '-';
  const uniqueUnitId = CIV_BY_ID[civ.civ]?.uniqueUnit;
  const uniqueUnit = uniqueUnitId ? UNIT_BY_ID[uniqueUnitId] : undefined;
  const uniqueUnitCount = uniqueUnit ? unitCounts[uniqueUnit.id] ?? 0 : 0;
  const uniqueUnitBuildCity = uniqueUnit && civCities.find((city) => !unitBuildBlocker(state, civ, uniqueUnit, city));
  const uniqueUnitBlocker = uniqueUnitBuildCity
    ? `available@${uniqueUnitBuildCity.name}`
    : uniqueUnit ? [...new Set(civCities.map((city) => unitBuildBlocker(state, civ, uniqueUnit, city) ?? 'available'))].join('|') || 'no-city' : 'none';
  const uniqueUnitIds = [...new Set([CIV_BY_ID[civ.civ]?.uniqueUnit, CIV_BY_ID[civ.civ]?.leaderUniqueUnit,
    ...(CIV_BY_ID[civ.civ]?.additionalUniqueUnits ?? [])].filter((id): id is string => !!id))];
  const uniqueUnits = uniqueUnitIds.map((id) => {
    const def = UNIT_BY_ID[id];
    const count = unitCounts[id] ?? 0;
    const eligible = def && civCities.some((city) => !unitBuildBlocker(state, civ, def, city));
    return `${id}:${count}${eligible ? '+available' : ''}`;
  }).join('|') || '-';
  const queuedUniqueUnits = uniqueUnitIds.map((id) => {
    const queued = civCities.reduce((count, city) => count + city.production.filter((item) => item.kind === 'unit' && item.id === id).length, 0);
    return queued ? `${id}:${queued}` : undefined;
  }).filter((entry): entry is string => !!entry).join('|') || '-';
  const uniqueResource = uniqueUnit?.resource
    ? `${uniqueUnit.resource}:${strategicResourceAccessCount(state, civ, uniqueUnit.resource)} ownedTiles=${state.tiles.filter((tile) =>
      tile.owner === civ.id && tile.resource === uniqueUnit.resource).map((tile) => `${tile.q},${tile.r}:${tile.improvement ?? 'unimproved'}`).join('|') || '-'} worldTiles=${state.tiles.filter((tile) =>
      tile.resource === uniqueUnit.resource).map((tile) => `${tile.q},${tile.r}:owner${tile.owner ?? '-'}`).join('|') || '-'}`
    : 'none';
  const foreignTradeRoutes = civ.tradeRoutes.filter((route) =>
    state.cities.find((city) => city.id === route.toCity)?.owner !== civ.id).length;
  const foreignTradingPosts = state.cities.filter((city) => city.owner !== civ.id && city.tradingPostOwners?.includes(civ.id)).length;
  const civDef = CIV_BY_ID[civ.civ];
  const uniqueDistrictStatus = [...new Set([civDef?.uniqueDistrict, ...(civDef?.additionalUniqueDistricts ?? [])]
    .filter((id): id is string => !!id))].map((id) => {
    const complete = state.tiles.filter((tile) => tile.owner === civ.id && tile.district?.complete && tile.district.type === id).length;
    const queued = civCities.reduce((count, city) => count + city.production.filter((item) => item.kind === 'district' && item.id === id).length, 0);
    return `${id}:${complete}+${queued}`;
  }).join('|') || '-';
  const uniqueImprovementStatus = [...new Set([civDef?.uniqueImprovement, ...(civDef?.additionalUniqueImprovements ?? [])]
    .filter((id): id is string => !!id))].map((id) =>
    `${id}:${state.tiles.filter((tile) => tile.owner === civ.id && tile.improvement === id).length}`,
  ).join('|') || '-';
  const uniqueBuildingIds = [...new Set([civDef?.uniqueBuilding, civDef?.leaderUniqueBuilding, ...(civDef?.additionalUniqueBuildings ?? [])]
    .filter((id): id is string => !!id))];
  const uniqueBuildings = uniqueBuildingIds.map((id) =>
    `${id}:${civCities.reduce((count, city) => count + Number(cityBuildings(state, city).includes(id)), 0)}`,
  ).join('|') || '-';
  const strategicResources = [...new Set(state.tiles.filter((tile) => tile.resource &&
    RESOURCE_BY_ID[tile.resource]?.kind === 'strategic' &&
    (!RESOURCE_BY_ID[tile.resource]?.revealTech || civ.techs.includes(RESOURCE_BY_ID[tile.resource]!.revealTech!)))
    .map((tile) => tile.resource!))].map((resourceId) => {
    const tiles = state.tiles.filter((tile) => tile.resource === resourceId).map((tile) =>
      `${tile.q},${tile.r}:owner${tile.owner ?? '-'}:${tile.terrain}${tile.hills ? 'Hill' : ''}:${tile.feature ?? '-'}:${tile.improvement ?? 'unimproved'}${tile.improvementPillaged ? ':pillaged' : ''}`);
    return `${resourceId}[${tiles.join('|')}]`;
  }).join(';') || '-';
  const upgradeReadiness = state.units.filter((unit) => unit.owner === civ.id).flatMap((unit) =>
    unitUpgradeInfos(state, unit).map((info) => `${unit.type}>${info.target.id}:${info.reason ?? 'ready'}`),
  ).reduce<Record<string, number>>((counts, status) => {
    counts[status] = (counts[status] ?? 0) + 1;
    return counts;
  }, {});
  const upgradeSummary = Object.entries(upgradeReadiness).map(([status, count]) => `${status}x${count}`).join('|') || '-';
  const uniqueAssets = ` unique={units:${uniqueUnits},queuedUnits:${queuedUniqueUnits},unit:${uniqueUnitId ?? 'none'}:${uniqueUnitCount},unitBlocker:${uniqueUnitBlocker},resource:${uniqueResource},buildings:${uniqueBuildings},districts:${uniqueDistrictStatus},improvements:${uniqueImprovementStatus},tradeRoutes:${civ.tradeRoutes.length},foreignTradeRoutes:${foreignTradeRoutes},foreignTradingPosts:${foreignTradingPosts}}`;
  console.log(`${civDisplayName(civ).padEnd(10)} leader=${civ.leader}${civ.leaderVariantId ? `(${civ.leaderVariantId})` : ''} alive=${civ.alive} goal=${civ.aiVictoryGoal ?? 'unset'} era=${civ.era} capital=${capital ? `${capital.q},${capital.r}` : 'none'} cities=${civCities.length} cityDetails=${cityDetails} productionQueues=${productionQueueDetails} armyDetails=${armyDetails} builderDetails=${builderDetails} traderDetails=${traderDetails} foreignOriginCities=${foreignOriginCities} capturedCapitals=${foreignCapitals} techs=${civ.techs.length}[${civ.techs.join(',')}] civics=${civ.civics.length} score=${p.score} gold=${Math.round(civ.gold)} faith=${Math.round(civ.faith)} dom=${p.domination}% sci=${p.science}% space=${JSON.stringify(civ.spaceship)} cul=${p.culture}% greatWorks=${greatWorks} rel=${p.religion}% convertedForeignCities=${convertedForeignCities} diploVP=${civ.diplomaticVictoryPoints} favor=${Math.round(civ.diplomaticFavor)} wars=${wars} relations=${relations} rally=${civ.flags.aiWarRallyTargetCiv ?? 0} units=${JSON.stringify(unitCounts)} upgrades=${upgradeSummary} strategicResources=${strategicResources}${uniqueAssets}`);
}
