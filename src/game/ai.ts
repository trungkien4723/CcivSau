import type { City, Civ, GameState, Tile, Unit, UnitDef } from './types';
import { eraIndex } from './types';
import { UNIT_BY_ID } from './data/units';
import { BUILDING_BY_ID } from './data/buildings';
import { DISTRICT_BY_ID } from './data/districts';
import { WONDER_BY_ID, WONDERS } from './data/wonders';
import { PROJECT_BY_ID } from './data/projects';
import { TECH_BY_ID } from './data/techs';
import { CIVIC_BY_ID } from './data/civics';
import {
  availableBuildingsForCity, availableDistrictsForCity, availableProjectsForCity, availableUnitsForCiv,
  bestSettleSpot, buyWithGold, canFoundCity, districtCountForCity, findDistrictTile, findWonderTile,
  hasDistrict, maxDistricts, productionPerTurn, purchaseCostGold, queueItem, unitBuildBlocker, wonderAvailable,
} from './cities';
import { cityStats } from './yields';
import {
  attackTargets, bestAttackTarget, canAttackCity, canAttackUnit, resolveCityCombat, resolveUnitCombat,
} from './combat';
import {
  availablePromotions, buildImprovement, establishRouteWithUnit, foundCityWithUnit, moveAlongPath, promoteUnit,
  spreadReligionWithUnit, unitIsCivilian, validImprovementsForTile,
} from './units';
import {
  canEnterTile, cityAt, findPath, findPathToAdjacent, getCiv, getTile, isWater, tileDistance,
  tileNeighbors, unitsAt,
} from './map';
import {
  availableCivics, availableTechs, startCivic, startResearch,
} from './research';
import {
  availablePantheons, canFoundPantheon, canFoundReligion, foundPantheon, foundReligion,
} from './religion';
import { availableGreatPeople, canRecruit, recruitGreatPerson } from './greatPeople';
import { declareFriendship, declareWar, makePeace, sendEnvoy } from './diplomacy';
import { adoptBestGovernment } from './politics';
import { tradeRouteCapacity } from './trade';
import { scanBoosts } from './boosts';
import { spawnUnit } from './spawn';
import { RNG } from './rng';

function isMilitary(unit: Unit): boolean {
  const def = UNIT_BY_ID[unit.type];
  return !!def && !['settler', 'builder', 'trader', 'missionary'].includes(def.class);
}

function militaryUnits(state: GameState, civ: Civ): Unit[] {
  return state.units.filter((u) => u.owner === civ.id && isMilitary(u));
}

function militaryStrength(state: GameState, civ: Civ): number {
  let total = 0;
  for (const u of state.units) {
    if (u.owner !== civ.id) continue;
    const def = UNIT_BY_ID[u.type];
    if (!def) continue;
    total += (def.strength ?? 0) + (def.rangedStrength ?? 0) * 0.5;
  }
  return total;
}

function nearestOwnCity(state: GameState, civ: Civ, from: Tile): City | undefined {
  let best: City | undefined;
  let bestDist = Infinity;
  for (const c of state.cities) {
    if (c.owner !== civ.id) continue;
    const t = getTile(state, c.q, c.r);
    if (!t) continue;
    const d = tileDistance(from, t);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

function nearestEnemyCity(state: GameState, civ: Civ, from: Tile): City | undefined {
  let best: City | undefined;
  let bestDist = Infinity;
  for (const c of state.cities) {
    if (c.owner === civ.id) continue;
    const other = getCiv(state, c.owner);
    if (!other) continue;
    if (!civ.diplomacy[c.owner]?.war && c.owner !== -1) continue;
    const t = getTile(state, c.q, c.r);
    if (!t) continue;
    const d = tileDistance(from, t);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

function nearestBarbCamp(state: GameState, civ: Civ, from: Tile): Tile | undefined {
  let best: Tile | undefined;
  let bestDist = Infinity;
  for (const t of state.tiles) {
    if (!t.barbCamp) continue;
    const d = tileDistance(from, t);
    if (d < bestDist) {
      bestDist = d;
      best = t;
    }
  }
  return best;
}

function nearestUnexplored(state: GameState, civ: Civ, from: Tile, maxDist = 18): Tile | undefined {
  let best: Tile | undefined;
  let bestScore = -Infinity;
  for (const t of state.tiles) {
    if (civ.explored[`${t.q},${t.r}`]) continue;
    if (t.terrain === 'ocean' || t.terrain === 'mountain') continue;
    const d = tileDistance(from, t);
    if (d > maxDist) continue;
    const score = -d + (t.naturalWonder ? 8 : 0) + (t.goodyHut ? 5 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

function moveToward(state: GameState, unit: Unit, q: number, r: number, maxCost?: number): boolean {
  const budget = Math.min(unit.moves, maxCost ?? unit.moves);
  if (budget <= 0) return false;
  // Pathfind to the destination without a movement budget, then walk as far as
  // the unit can afford this turn. Otherwise distant targets are unreachable.
  const path = findPath(state, unit, q, r, { ignoreUnits: false });
  if (!path || path.tiles.length === 0) return false;
  return moveAlongPath(state, unit, path.tiles);
}

function attackIfPossible(state: GameState, unit: Unit): boolean {
  const target = bestAttackTarget(state, unit);
  if (!target) return false;
  if ('pop' in target) {
    if (!canAttackCity(state, unit, target)) return false;
    resolveCityCombat(state, unit, target);
    return true;
  }
  if (!canAttackUnit(state, unit, target)) return false;
  resolveUnitCombat(state, unit, target);
  return true;
}

function moveAndAttack(state: GameState, unit: Unit, targetQ: number, targetR: number): boolean {
  const tile = getTile(state, unit.q, unit.r);
  const target = getTile(state, targetQ, targetR);
  if (!tile || !target) return false;
  const def = UNIT_BY_ID[unit.type];
  if (!def) return false;
  const dist = tileDistance(tile, target);
  const range = def.rangedStrength ? (def.range ?? 2) : 1;
  if (dist <= range && attackIfPossible(state, unit)) return true;
  if (dist <= range) return false;
  if (def.rangedStrength) {
    // Move into range.
    moveToward(state, unit, targetQ, targetR);
    if (unit.moves > 0) attackIfPossible(state, unit);
    return true;
  }
  // Melee: keep one movement point for the attack.
  const budget = Math.max(0, unit.moves - 1);
  if (budget > 0) {
    const path = findPathToAdjacent(state, unit, targetQ, targetR);
    if (path && path.tiles.length > 0) moveAlongPath(state, unit, path.tiles);
  }
  if (unit.moves > 0) attackIfPossible(state, unit);
  return true;
}

function chooseBestMilitaryUnit(state: GameState, civ: Civ, city: City): UnitDef | undefined {
  const avail = availableUnitsForCiv(state, civ).filter((u) =>
    !['settler', 'builder', 'trader', 'missionary'].includes(u.class) && !unitBuildBlocker(state, civ, u, city),
  );
  if (avail.length === 0) return undefined;
  avail.sort((a, b) => {
    const sa = (a.strength ?? 0) + (a.rangedStrength ?? 0) * 0.7 + eraIndex(a.era) * 4;
    const sb = (b.strength ?? 0) + (b.rangedStrength ?? 0) * 0.7 + eraIndex(b.era) * 4;
    return sb - sa;
  });
  return avail[0];
}

function aiCityProduction(state: GameState, civ: Civ, city: City): void {
  if (city.production.length > 0) {
    const current = city.production[0];
    // Cancel wonders or districts that have become invalid.
    if (current.kind === 'wonder' && state.tiles.some((t) => t.wonder === current.id)) {
      city.production.shift();
    } else {
      return;
    }
  }
  const cities = state.cities.filter((c) => c.owner === civ.id);
  const military = militaryUnits(state, civ);
  const builders = state.units.filter((u) => u.owner === civ.id && u.type === 'builder').length;
  const settlers = state.units.filter((u) => u.owner === civ.id && u.type === 'settler').length;
  const improvements = state.tiles.filter((t) => t.owner === civ.id && t.improvement).length;
  const desiredCities = Math.min(10, 6 + Math.floor(eraIndex(civ.era) * 1.2));
  const stats = cityStats(state, city);
  const atWar = Object.values(civ.diplomacy).some((d) => d.war);

  // Settlers early, but never starve a city below 2 population.
  if (cities.length < desiredCities && city.pop >= 2 && settlers === 0 && city.production.length === 0) {
    if (queueItem(state, city, { kind: 'unit', id: 'settler', progress: 0 })) return;
  }
  // Faith is the gateway to a religion: finish the Holy Site, then a Shrine.
  if (!civ.religion && !state.religions.some((r) => r.founder === civ.id)) {
    if (hasDistrict(state, city, 'holySite')) {
      if (!city.buildings.includes('shrine') && availableBuildingsForCity(state, city).some((b) => b.id === 'shrine')) {
        if (queueItem(state, city, { kind: 'building', id: 'shrine', progress: 0 })) return;
      }
    } else if (availableDistrictsForCity(state, city).includes('holySite')) {
      const tile = findDistrictTile(state, city, 'holySite');
      if (tile && queueItem(state, city, { kind: 'district', id: 'holySite', q: tile.q, r: tile.r, progress: 0 })) return;
    }
  }
  // Builders keep the empire's tiles productive, but do not overbuild them.
  if ((builders === 0 || improvements < cities.length) && builders < (civ.religion ? 2 : 1)) {
    if (queueItem(state, city, { kind: 'unit', id: 'builder', progress: 0 })) return;
  }
  // Keep every city housed and on the aqueduct/neighborhood track.
  const centerTile = getTile(state, city.q, city.r);
  const coastalCity = centerTile?.terrain === 'coast' || (centerTile ? tileNeighbors(state, centerTile).some((n) => n.terrain === 'coast') : false);
  const harborAllowed = coastalCity || (centerTile ? tileNeighbors(state, centerTile).some((n) => n.terrain === 'coast') : false);
  const needsHousing = stats.housing <= city.pop + 1;
  if (needsHousing) {
    const aqueductTile = !hasDistrict(state, city, 'aqueduct') ? findDistrictTile(state, city, 'aqueduct') : null;
    if (aqueductTile && queueItem(state, city, { kind: 'district', id: 'aqueduct', q: aqueductTile.q, r: aqueductTile.r, progress: 0 })) return;
    if (!aqueductTile && coastalCity && !hasDistrict(state, city, 'neighborhood')) {
      const nhTile = findDistrictTile(state, city, 'neighborhood');
      if (nhTile && queueItem(state, city, { kind: 'district', id: 'neighborhood', q: nhTile.q, r: nhTile.r, progress: 0 })) return;
    }
  }
  const militaryTarget = cities.length + (atWar ? 4 : 1);
  if (military.length < militaryTarget) {
    const best = chooseBestMilitaryUnit(state, civ, city);
    if (best) {
      if (queueItem(state, city, { kind: 'unit', id: best.id, progress: 0 })) return;
    }
  }
  // Districts are the backbone of a strong economy.
  if (districtCountForCity(state, city) < maxDistricts(state, city)) {
    const avail = availableDistrictsForCity(state, city);
    const priority: Record<string, number> = {
      campus: 100, commercialHub: 92, harbor: 86, holySite: civ.religion ? 72 : 155, theaterSquare: 62,
      industrialZone: 58, encampment: 48, aqueduct: 52, entertainmentComplex: 36,
      neighborhood: 30, spaceport: 200,
    };
    const sorted = avail.slice().sort((a, b) => (priority[b] ?? 0) - (priority[a] ?? 0));
    for (const type of sorted) {
      if (type === 'aqueduct' || type === 'neighborhood') continue;
      if (type === 'harbor' && !harborAllowed) continue;
      const tile = findDistrictTile(state, city, type);
      if (!tile) continue;
      if (queueItem(state, city, { kind: 'district', id: type, q: tile.q, r: tile.r, progress: 0 })) return;
    }
  }
  // Buildings: cheap and useful first.
  const buildings = availableBuildingsForCity(state, city);
  const built = cityStats(state, city).buildings;
  if (buildings.length > 0) {
    buildings.sort((a, b) => {
      const score = (b: typeof a) => {
        let s = 0;
        if (b.uniqueTo) s += 20;
        if (['monument', 'granary', 'shrine', 'library', 'market', 'amphitheater', 'temple', 'workshop', 'university', 'bank', 'factory'].includes(b.id)) s += 18;
        for (const v of Object.values(b.yields ?? {})) s += (v ?? 0) * 2;
        s -= b.cost / 20;
        return s;
      };
      return score(b) - score(a);
    });
    const pick = buildings[0];
    if (pick && pick.cost < stats.yields.production * 35) {
      if (queueItem(state, city, { kind: 'building', id: pick.id, progress: 0 })) return;
    }
  }
  // Occasional wonder.
  if (city.pop >= 4 && stats.yields.production >= 8) {
    const rng = new RNG(state.rngState);
    const roll = rng.next();
    state.rngState = rng.state;
    if (roll < 0.18) {
      const avail = WONDERS.filter((w) => wonderAvailable(state, civ, w));
      avail.sort((a, b) => a.cost - b.cost);
      for (const w of avail.slice(0, 4)) {
        const tile = findWonderTile(state, city, w);
        if (tile) {
          if (queueItem(state, city, { kind: 'wonder', id: w.id, q: tile.q, r: tile.r, progress: 0 })) return;
        }
      }
    }
  }
  // Projects as a fallback (space projects are high priority).
  const projects = availableProjectsForCity(state, city);
  const space = projects.find((id) => PROJECT_BY_ID[id]?.space);
  if (space) {
    if (queueItem(state, city, { kind: 'project', id: space, progress: 0 })) return;
  }
  if (projects.length > 0 && stats.yields.production > 10) {
    if (queueItem(state, city, { kind: 'project', id: projects[0], progress: 0 })) return;
  }
  // Last resort: a warrior.
  if (queueItem(state, city, { kind: 'unit', id: 'warrior', progress: 0 })) return;
  void built;
}

function aiSettler(state: GameState, civ: Civ, unit: Unit): void {
  const cities = state.cities.filter((c) => c.owner === civ.id);
  const desired = Math.min(9, 4 + Math.floor(eraIndex(civ.era) / 2));
  const here = getTile(state, unit.q, unit.r);
  if (!here) return;
  if (cities.length < desired && canFoundCity(state, unit.q, unit.r).ok) {
    if (foundCityWithUnit(state, unit).ok) return;
  }
  if (cities.length >= desired) {
    // Settlers beyond the target join the nearest city as population.
    const nearest = nearestOwnCity(state, civ, here);
    if (nearest) {
      if (here.q === nearest.q && here.r === nearest.r) {
        nearest.pop += 1;
        state.units = state.units.filter((u) => u.id !== unit.id);
      } else {
        moveToward(state, unit, nearest.q, nearest.r);
      }
    }
    return;
  }
  const spot = bestSettleSpot(state, civ, unit.q, unit.r, 14);
  if (!spot) {
    const nearest = nearestOwnCity(state, civ, here);
    if (nearest) moveToward(state, unit, nearest.q, nearest.r);
    return;
  }
  if (spot.q === unit.q && spot.r === unit.r) {
    if (foundCityWithUnit(state, unit).ok) return;
  }
  moveToward(state, unit, spot.q, spot.r);
}

function aiBuilder(state: GameState, civ: Civ, unit: Unit): void {
  const tile = getTile(state, unit.q, unit.r);
  if (!tile) return;
  const valid = validImprovementsForTile(state, unit, tile);
  if (valid.length > 0) {
    // Prefer an improvement matching the tile's resource.
    const match = valid.find((imp) => imp.resource === tile.resource) ??
      valid.find((imp) => imp.id === 'farm') ?? valid[0];
    if (buildImprovement(state, unit, match.id).ok) return;
  }
  // Find the nearest owned tile that still needs an improvement.
  let best: Tile | undefined;
  let bestScore = -Infinity;
  for (const t of state.tiles) {
    if (t.owner !== civ.id) continue;
    if (t.improvement || t.district || t.wonder || t.naturalWonder) continue;
    if (t.terrain === 'mountain' || t.terrain === 'ocean') continue;
    const d = tileDistance(tile, t);
    if (d > 10) continue;
    let score = (t.resource ? 8 : 0) + (t.feature === 'forest' ? 1 : 0) - d;
    if (t.resource) score += 4;
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  if (best) {
    if (best.q === unit.q && best.r === unit.r) {
      const validHere = validImprovementsForTile(state, unit, best);
      if (validHere.length > 0) buildImprovement(state, unit, validHere[0].id);
    } else {
      moveToward(state, unit, best.q, best.r);
    }
  } else {
    const nearest = nearestOwnCity(state, civ, tile);
    if (nearest) moveToward(state, unit, nearest.q, nearest.r);
  }
}

function aiTrader(state: GameState, civ: Civ, unit: Unit): void {
  const city = cityAt(state, unit.q, unit.r);
  if (city && city.owner === civ.id) {
    if (civ.tradeRoutes.length < tradeRouteCapacity(state, civ)) {
      if (establishRouteWithUnit(state, unit).ok) return;
    }
  }
  const here = getTile(state, unit.q, unit.r);
  if (!here) return;
  const nearest = nearestOwnCity(state, civ, here);
  if (nearest) moveToward(state, unit, nearest.q, nearest.r);
}

function aiMissionary(state: GameState, civ: Civ, unit: Unit): void {
  const here = getTile(state, unit.q, unit.r);
  if (!here) return;
  if (!unit.religion) return;
  let target: City | undefined;
  let bestDist = Infinity;
  for (const city of state.cities) {
    if (city.religion === unit.religion) continue;
    if (city.owner === civ.id && city.religion === null && civ.religion === unit.religion) continue;
    const t = getTile(state, city.q, city.r);
    if (!t) continue;
    const d = tileDistance(here, t);
    if (d < bestDist) {
      bestDist = d;
      target = city;
    }
  }
  if (!target) return;
  if (bestDist <= 1) {
    spreadReligionWithUnit(state, unit, target.id);
  } else {
    moveToward(state, unit, target.q, target.r);
  }
}

function aiScout(state: GameState, civ: Civ, unit: Unit): void {
  const here = getTile(state, unit.q, unit.r);
  if (!here) return;
  const target = nearestUnexplored(state, civ, here, 22);
  if (target) {
    if (target.q === unit.q && target.r === unit.r) {
      unit.moves = 0;
      return;
    }
    moveToward(state, unit, target.q, target.r);
    return;
  }
  // Wander toward the map edge / unexplored ocean.
  const rng = new RNG(state.rngState);
  const options = tileNeighbors(state, here).filter((t) => canEnterTile(state, unit, t));
  state.rngState = rng.state;
  if (options.length > 0) {
    const t = rng.pick(options);
    moveAlongPath(state, unit, [t]);
  }
}

function aiMilitary(state: GameState, civ: Civ, unit: Unit): void {
  const here = getTile(state, unit.q, unit.r);
  if (!here) return;
  // Heal badly damaged units.
  if (unit.hp < 45) {
    const nearest = nearestOwnCity(state, civ, here);
    if (nearest) {
      const nt = getTile(state, nearest.q, nearest.r);
      if (nt && tileDistance(here, nt) <= 1) {
        unit.fortified = 1;
        unit.moves = 0;
        return;
      }
      moveToward(state, unit, nearest.q, nearest.r);
      return;
    }
  }
  // Attack anything in range.
  if (attackIfPossible(state, unit)) return;

  const wars = Object.values(civ.diplomacy).filter((d) => d.war).length;
  if (wars > 0) {
    const target = nearestEnemyCity(state, civ, here);
    if (target) {
      if (moveAndAttack(state, unit, target.q, target.r)) return;
    }
    // Hunt enemy units near our cities.
    let best: Unit | undefined;
    let bestDist = Infinity;
    for (const other of state.units) {
      if (other.owner === civ.id) continue;
      const otherCiv = getCiv(state, other.owner);
      if (other.owner !== -1 && !civ.diplomacy[other.owner]?.war) continue;
      void otherCiv;
      const t = getTile(state, other.q, other.r);
      if (!t) continue;
      const d = tileDistance(here, t);
      if (d < bestDist) {
        bestDist = d;
        best = other;
      }
    }
    if (best && bestDist <= 8) {
      if (moveAndAttack(state, unit, best.q, best.r)) return;
    }
  }

  // Clear barbarian camps near our territory.
  const camp = nearestBarbCamp(state, civ, here);
  if (camp) {
    const d = tileDistance(here, camp);
    if (d <= 8) {
      if (d <= 1 && unit.moves > 0) {
        moveAlongPath(state, unit, [camp]);
        return;
      }
      moveToward(state, unit, camp.q, camp.r);
      return;
    }
  }

  // Garrison undefended cities.
  const nearest = nearestOwnCity(state, civ, here);
  if (nearest) {
    const nt = getTile(state, nearest.q, nearest.r);
    if (nt) {
      const defenders = state.units.filter((u) => u.owner === civ.id && isMilitary(u) && tileDistance(getTile(state, u.q, u.r)!, nt) <= 1).length;
      if (defenders === 0 && tileDistance(here, nt) > 0) {
        moveToward(state, unit, nearest.q, nearest.r);
        return;
      }
    }
  }
  // Otherwise explore.
  const target = nearestUnexplored(state, civ, here, 16);
  if (target) {
    moveToward(state, unit, target.q, target.r);
    return;
  }
  if (nearest) {
    const nt = getTile(state, nearest.q, nearest.r);
    if (nt && tileDistance(here, nt) > 1) {
      moveToward(state, unit, nearest.q, nearest.r);
      return;
    }
  }
  unit.fortified = 1;
  unit.moves = 0;
}

function aiUnit(state: GameState, civ: Civ, unit: Unit): void {
  if (!unit || unit.hp <= 0 || unit.moves <= 0) return;
  // Promotions are always worth taking.
  if (unit.xp >= ([0, 10, 25, 45, 70][Math.min(unit.level, 4)] ?? 100)) {
    const def = UNIT_BY_ID[unit.type];
    if (def) {
      const promos = availablePromotions(state, unit);
      if (promos.length > 0) promoteUnit(state, unit, promos[0]);
    }
  }
  const def = UNIT_BY_ID[unit.type];
  if (!def) return;
  if (def.class === 'settler') aiSettler(state, civ, unit);
  else if (def.class === 'builder') aiBuilder(state, civ, unit);
  else if (def.class === 'trader') aiTrader(state, civ, unit);
  else if (def.class === 'missionary') aiMissionary(state, civ, unit);
  else if (def.class === 'scout') aiScout(state, civ, unit);
  else aiMilitary(state, civ, unit);
}

function aiDiplomacy(state: GameState, civ: Civ): void {
  const majors = state.civs.filter((c) => !c.isCityState && c.alive && c.id !== civ.id);
  const myStrength = militaryStrength(state, civ);
  let wars = 0;
  for (const other of majors) {
    const d = civ.diplomacy[other.id];
    if (!d?.met) continue;
    if (d.war) {
      wars++;
      if (d.warTurns >= 6) {
        const rng = new RNG(state.rngState);
        const otherStrength = militaryStrength(state, other);
        const losing = myStrength < otherStrength * 0.9;
        const roll = rng.next();
        state.rngState = rng.state;
        if (losing || roll < 0.08 || d.warTurns > 20) {
          makePeace(state, civ.id, other.id);
          wars--;
        }
      }
      continue;
    }
    if (d.peaceTurns > 0) continue;
    const otherStrength = militaryStrength(state, other);
    const rng = new RNG(state.rngState);
    const roll = rng.next();
    state.rngState = rng.state;
    if (wars < 2 && d.attitude < -25 && myStrength > otherStrength * 1.35 && roll < 0.06) {
      const myCapital = state.cities.find((c) => c.owner === civ.id);
      const theirCapital = state.cities.find((c) => c.owner === other.id);
      if (myCapital && theirCapital) {
        const a = getTile(state, myCapital.q, myCapital.r);
        const b = getTile(state, theirCapital.q, theirCapital.r);
        if (a && b && tileDistance(a, b) < 14) {
          declareWar(state, civ.id, other.id);
          wars++;
        }
      }
    } else if (d.attitude > 35 && !d.friendship && roll > 0.9) {
      declareFriendship(state, civ.id, other.id);
    }
  }

  // Spend envoys on city-states that are not at war with us.
  if (civ.envoys > 0) {
    const cityStates = state.civs.filter((c) => c.isCityState && c.alive && civ.diplomacy[c.id]?.met && !civ.diplomacy[c.id]?.war);
    if (cityStates.length > 0) {
      cityStates.sort((a, b) => (civ.envoysSent[a.id] ?? 0) - (civ.envoysSent[b.id] ?? 0));
      sendEnvoy(state, civ.id, cityStates[0].id);
    }
  }
}

function aiReligion(state: GameState, civ: Civ): void {
  if (!civ.pantheon && canFoundPantheon(state, civ)) {
    const avail = availablePantheons(state);
    if (avail.length > 0) {
      const rng = new RNG(state.rngState);
      const belief = rng.pick(avail);
      state.rngState = rng.state;
      foundPantheon(state, civ, belief);
    }
  }
  if (!civ.religion && canFoundReligion(state, civ).ok) {
    foundReligion(state, civ);
  }
}

function aiGreatPeople(state: GameState, civ: Civ): void {
  const avail = availableGreatPeople(state, civ);
  avail.sort((a, b) => a.cost - b.cost);
  for (const person of avail) {
    if (canRecruit(state, civ, person).ok) {
      recruitGreatPerson(state, civ, person.id);
      break;
    }
  }
}

function aiSpendGold(state: GameState, civ: Civ): void {
  const cities = state.cities.filter((c) => c.owner === civ.id);
  if (cities.length === 0) return;
  const desiredCities = Math.min(10, 6 + Math.floor(eraIndex(civ.era) * 1.2));
  const settlers = state.units.filter((u) => u.owner === civ.id && u.type === 'settler').length;
  if (civ.gold >= 500 && cities.length < desiredCities && settlers === 0) {
    const ordered = cities.slice().sort((a, b) => cityStats(state, b).yields.production - cityStats(state, a).yields.production);
    for (const city of ordered) {
      if (buyWithGold(state, city, 'unit', 'settler').ok) return;
    }
  }
  if (civ.gold < 180) return;
  // Spend surplus gold on buildings, keeping a small reserve.
  for (const city of cities) {
    const avail = availableBuildingsForCity(state, city).sort((a, b) => a.cost - b.cost);
    for (const b of avail.slice(0, 4)) {
      const cost = purchaseCostGold(state, city, { kind: 'building', id: b.id, progress: 0 });
      if (cost > civ.gold - 100) continue;
      if (buyWithGold(state, city, 'building', b.id).ok) return;
    }
  }
}

export function aiTurn(state: GameState, civ: Civ): void {
  if (!civ.alive || civ.isHuman) return;
  if (civ.isCityState) {
    cityStateTurn(state, civ);
    return;
  }
  adoptBestGovernment(state, civ);
  // Make sure something is always being researched.
  if (!civ.researching) {
    const avail = availableTechs(civ);
    if (avail.length > 0) {
      let pick = avail.slice().sort((a, b) => (TECH_BY_ID[a]?.cost ?? 0) - (TECH_BY_ID[b]?.cost ?? 0))[0];
      if (!civ.religion && avail.includes('astrology')) pick = 'astrology';
      else if (!state.cities.some((c) => c.owner === civ.id && hasDistrict(state, c, 'campus')) && avail.includes('writing')) pick = 'writing';
      startResearch(state, civ, pick);
    }
  }
  if (!civ.civic) {
    const avail = availableCivics(civ);
    if (avail.length > 0) {
      avail.sort((a, b) => (CIVIC_BY_ID[a]?.cost ?? 0) - (CIVIC_BY_ID[b]?.cost ?? 0));
      startCivic(state, civ, avail[0]);
    }
  }
  aiReligion(state, civ);
  aiGreatPeople(state, civ);
  for (const city of state.cities.filter((c) => c.owner === civ.id)) aiCityProduction(state, civ, city);
  aiSpendGold(state, civ);
  aiDiplomacy(state, civ);
  const units = state.units.filter((u) => u.owner === civ.id);
  for (const unit of units) aiUnit(state, civ, unit);
  scanBoosts(state);
}

function cityStateProduction(state: GameState, civ: Civ, city: City): void {
  if (city.production.length > 0) return;
  const military = militaryUnits(state, civ).length;
  const era = eraIndex(civ.era);
  const unit = era >= 4 ? 'infantry' : era >= 2 ? 'crossbowman' : era >= 1 ? 'archer' : 'warrior';
  if (military < 4) {
    queueItem(state, city, { kind: 'unit', id: unit, progress: 0 });
    return;
  }
  if (!city.buildings.includes('walls')) {
    queueItem(state, city, { kind: 'building', id: 'walls', progress: 0 });
    return;
  }
  queueItem(state, city, { kind: 'unit', id: 'warrior', progress: 0 });
}

export function cityStateTurn(state: GameState, civ: Civ): void {
  if (!civ.alive) return;
  for (const city of state.cities.filter((c) => c.owner === civ.id)) cityStateProduction(state, civ, city);
  for (const unit of state.units.filter((u) => u.owner === civ.id)) {
    if (unit.moves <= 0) continue;
    const here = getTile(state, unit.q, unit.r);
    if (!here) continue;
    // Attack adjacent enemies (usually barbarians).
    if (attackIfPossible(state, unit)) continue;
    // Stay near the city and heal.
    const city = nearestOwnCity(state, civ, here);
    if (!city) continue;
    const ct = getTile(state, city.q, city.r);
    if (!ct) continue;
    if (tileDistance(here, ct) > 3) {
      moveToward(state, unit, city.q, city.r);
    } else {
      unit.fortified = 1;
      unit.moves = 0;
    }
  }
}

export function barbarianTurn(state: GameState): void {
  const barbs = state.units.filter((u) => u.owner === -1);
  for (const unit of barbs) {
    if (unit.hp <= 0 || unit.moves <= 0) continue;
    const here = getTile(state, unit.q, unit.r);
    if (!here) continue;
    if (attackIfPossible(state, unit)) continue;
    // Prefer soft civilian targets nearby.
    let target: Unit | City | undefined;
    let bestDist = Infinity;
    for (const other of state.units) {
      if (other.owner === -1 || other.owner === unit.owner) continue;
      const t = getTile(state, other.q, other.r);
      if (!t) continue;
      const d = tileDistance(here, t);
      if (d < bestDist && d <= 10) {
        bestDist = d;
        target = other;
      }
    }
    for (const city of state.cities) {
      const t = getTile(state, city.q, city.r);
      if (!t) continue;
      const d = tileDistance(here, t);
      if (d < bestDist && d <= 12) {
        bestDist = d;
        target = city;
      }
    }
    if (target) {
      moveAndAttack(state, unit, target.q, target.r);
      continue;
    }
    // Wander.
    const rng = new RNG(state.rngState);
    const opts = tileNeighbors(state, here).filter((t) => canEnterTile(state, unit, t));
    state.rngState = rng.state;
    if (opts.length > 0) moveAlongPath(state, unit, [rng.pick(opts)]);
  }
}

export function spawnBarbarians(state: GameState): void {
  if (state.turn % 3 !== 0) return;
  const rng = new RNG(state.rngState);
  const camps = state.tiles.filter((t) => t.barbCamp);
  for (const camp of camps) {
    const nearby = state.units.filter((u) => {
      if (u.owner !== -1) return false;
      const t = getTile(state, u.q, u.r);
      return t ? tileDistance(t, camp) <= 2 : false;
    }).length;
    if (nearby >= 2) continue;
    if (!rng.chance(0.55)) continue;
    const era = eraIndex(state.worldEra);
    const type = era >= 4 ? 'infantry' : era >= 2 ? 'crossbowman' : era >= 1 ? 'archer' : 'warrior';
    spawnUnit(state, -1, type, camp.q, camp.r);
    if (rng.chance(0.25)) {
      const naval = state.tiles.filter((t) => t.terrain === 'coast' && tileDistance(t, camp) <= 3);
      if (naval.length > 0) {
        const t = rng.pick(naval);
        spawnUnit(state, -1, 'galley', t.q, t.r);
      }
    }
  }
  // Barbarians grow bolder as the game progresses.
  state.barbarianRage = Math.min(5, Math.floor(state.turn / 40));
  state.rngState = rng.state;
}

export function aiScore(state: GameState, civ: Civ): number {
  let score = 0;
  for (const city of state.cities.filter((c) => c.owner === civ.id)) {
    const st = cityStats(state, city);
    score += city.pop * 3 + st.yields.production + st.yields.science * 2 + st.yields.culture * 2;
  }
  score += militaryStrength(state, civ) * 0.5;
  score += civ.techs.length * 4 + civ.civics.length * 3;
  return score;
}

export { BUILDING_BY_ID, DISTRICT_BY_ID, WONDER_BY_ID, isMilitary, nearestOwnCity, nearestEnemyCity };
