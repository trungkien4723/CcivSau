import type { ContentPackId, Feature, GameState, ResourceDef, RulesetId, Terrain, Tile } from './types';
import { TERRAINS, FEATURES, RESOURCES, NATURAL_WONDERS } from './data/terrain';
import { RNG, fbm2, clamp } from './rng';
import { HEX_DIRS, offsetToAxial } from './hex';
import { tileKey } from './types';
import { contentPackIncludes, rulesetIncludes } from './ruleset';
import { CIV_BY_ID } from './data/civs';
import { UNIT_BY_ID } from './data/units';

export interface StartPosition {
  q: number;
  r: number;
}

export interface MapGenOptions {
  width: number;
  height: number;
  seed: number;
  mapType: 'continents' | 'pangaea' | 'archipelago';
  ruleset: RulesetId;
  enabledContentPacks?: ContentPackId[];
  startCount: number;
  /** Major-civilization ids in the same order as the first start positions. */
  majorCivIds?: string[];
  /** Selected leader variants aligned with majorCivIds. */
  majorLeaderVariantIds?: (string | undefined)[];
  /** Start-bias terrain preferences for major civilizations, in start order. */
  startBiases?: Terrain[][];
  /** Whether each major civilization has a Hills start bias, in start order. */
  startBiasHills?: boolean[];
  /** Terrain-specific Hill preferences, in start order. */
  startBiasHillTerrains?: Terrain[][];
  /** Terrain types beneath Mountains with a source Tier 2 preference. */
  startBiasMountainTier2Terrains?: Terrain[][];
  /** Terrain types beneath Mountains with a source Tier 3 preference. */
  startBiasMountainTier3Terrains?: Terrain[][];
  /** Terrain types beneath Mountains with a source Tier 5 preference. */
  startBiasMountainTier5Terrains?: Terrain[][];
  /** Lower-priority terrain biases, in start order. */
  startBiasTier3Terrains?: Terrain[][];
  /** Lower-priority terrain-specific Hill biases, in start order. */
  startBiasTier3HillTerrains?: Terrain[][];
  /** Whether each major civilization has a Tier 3 River start bias, in start order. */
  startBiasTier3Rivers?: boolean[];
  /** Whether each major civilization has a River start bias, in start order. */
  startBiasRivers?: boolean[];
  /** Whether each major civilization has a Mountain start bias, in start order. */
  startBiasMountains?: boolean[];
  /** Resource preferences used as lower-priority start biases, in start order. */
  startBiasResources?: string[][];
  /** Feature preferences used as lower-priority start biases, in start order. */
  startBiasFeatures?: Feature[][];
  naturalWonderCount?: number;
}

export interface MapGenResult {
  tiles: Tile[];
  starts: StartPosition[];
}

function neighborsOf(tiles: Map<string, Tile>, t: Tile): Tile[] {
  const out: Tile[] = [];
  for (const d of HEX_DIRS) {
    const n = tiles.get(tileKey(t.q + d.q, t.r + d.r));
    if (n) out.push(n);
  }
  return out;
}

function isWaterT(t: Terrain): boolean {
  return t === 'coast' || t === 'ocean' || t === 'lake';
}

function startBiasScore(tile: Tile, biases: Terrain[], hillsBias: boolean, hillTerrains: Terrain[], mountainTier2Terrains: Terrain[], mountainTier3Terrains: Terrain[], mountainTier5Terrains: Terrain[], tier3Terrains: Terrain[], tier3HillTerrains: Terrain[], riversBias: boolean, tier3RiversBias: boolean, mountainsBias: boolean, resourceBiases: string[], featureBiases: Feature[], map: Map<string, Tile>): number {
  if (!biases.length && !hillsBias && !hillTerrains.length && !mountainTier2Terrains.length && !mountainTier3Terrains.length && !mountainTier5Terrains.length && !tier3Terrains.length && !tier3HillTerrains.length && !riversBias && !tier3RiversBias && !mountainsBias && !resourceBiases.length && !featureBiases.length) return 0;
  const nearby: { tile: Tile; distance: number }[] = [{ tile, distance: 0 }];
  for (const first of neighborsOf(map, tile)) {
    nearby.push({ tile: first, distance: 1 });
    for (const second of neighborsOf(map, first)) {
      if (mapDistance(tile, second) === 2) nearby.push({ tile: second, distance: 2 });
    }
  }
  let score = 0;
  for (const bias of biases) {
    const distance = Math.min(...nearby.filter((entry) => entry.tile.terrain === bias).map((entry) => entry.distance), Infinity);
    if (distance === 0) score += 12;
    else if (distance === 1) score += 8;
    else if (distance === 2) score += 3;
  }
  if (hillsBias) {
    const distance = Math.min(...nearby.filter((entry) => entry.tile.hills).map((entry) => entry.distance), Infinity);
    if (distance === 0) score += 12;
    else if (distance === 1) score += 8;
    else if (distance === 2) score += 3;
  }
  for (const terrain of hillTerrains) {
    const distance = Math.min(...nearby.filter((entry) => entry.tile.hills && entry.tile.terrain === terrain).map((entry) => entry.distance), Infinity);
    if (distance === 0) score += 12;
    else if (distance === 1) score += 8;
    else if (distance === 2) score += 3;
  }
  for (const terrain of mountainTier2Terrains) {
    const distance = Math.min(...nearby.filter((entry) => entry.tile.terrain === 'mountain' && entry.tile.mountainBaseTerrain === terrain)
      .map((entry) => entry.distance), Infinity);
    if (distance === 1) score += 8;
    else if (distance === 2) score += 3;
  }
  for (const terrain of mountainTier3Terrains) {
    const distance = Math.min(...nearby.filter((entry) => entry.tile.terrain === 'mountain' && entry.tile.mountainBaseTerrain === terrain)
      .map((entry) => entry.distance), Infinity);
    if (distance === 1) score += 1;
  }
  for (const terrain of mountainTier5Terrains) {
    const distance = Math.min(...nearby.filter((entry) => entry.tile.terrain === 'mountain' && entry.tile.mountainBaseTerrain === terrain)
      .map((entry) => entry.distance), Infinity);
    if (distance === 1) score += 2;
    else if (distance === 2) score += 1;
  }
  // The game exposes ordered start-bias tiers, but not their exact scoring
  // curve. Keep Tier 3 materially below the primary and secondary heuristics.
  for (const terrain of tier3Terrains) {
    const distance = Math.min(...nearby.filter((entry) => entry.tile.terrain === terrain).map((entry) => entry.distance), Infinity);
    if (distance === 0) score += 2;
    else if (distance === 1) score += 1;
  }
  for (const terrain of tier3HillTerrains) {
    const distance = Math.min(...nearby.filter((entry) => entry.tile.hills && entry.tile.terrain === terrain).map((entry) => entry.distance), Infinity);
    if (distance === 0) score += 2;
    else if (distance === 1) score += 1;
  }
  if (riversBias) {
    const distance = Math.min(...nearby.filter((entry) => entry.tile.river || (entry.tile.riverEdges ?? 0) !== 0).map((entry) => entry.distance), Infinity);
    if (distance === 0) score += 12;
    else if (distance === 1) score += 8;
    else if (distance === 2) score += 3;
  }
  if (tier3RiversBias) {
    const distance = Math.min(...nearby.filter((entry) => entry.tile.river || (entry.tile.riverEdges ?? 0) !== 0).map((entry) => entry.distance), Infinity);
    if (distance === 0) score += 2;
    else if (distance === 1) score += 1;
  }
  if (mountainsBias) {
    const distance = Math.min(...nearby.filter((entry) => entry.tile.terrain === 'mountain').map((entry) => entry.distance), Infinity);
    if (distance === 0) score += 12;
    else if (distance === 1) score += 8;
    else if (distance === 2) score += 3;
  }
  let resourcePreferenceScore = 0;
  for (const resource of resourceBiases) {
    const distance = Math.min(...nearby.filter((entry) => entry.tile.resource === resource).map((entry) => entry.distance), Infinity);
    // Resource start preferences are often the only reliable way to reach a
    // civilization's resource-gated Unique Unit. Terrain and river scores
    // routinely outweighed the old 5/3/1 resource weight, leaving Mongolia
    // without nearby Horses across otherwise valid maps. Give preferred
    // resources a stronger signal, but cap the combined score so civs with
    // long preference lists do not receive an unbounded map-generation bonus.
    if (distance === 0) resourcePreferenceScore += 24;
    else if (distance === 1) resourcePreferenceScore += 16;
    else if (distance === 2) resourcePreferenceScore += 8;
  }
  score += Math.min(32, resourcePreferenceScore);
  for (const feature of featureBiases) {
    const distance = Math.min(...nearby.filter((entry) => entry.tile.feature === feature).map((entry) => entry.distance), Infinity);
    if (distance === 0) score += 5;
    else if (distance === 1) score += 3;
    else if (distance === 2) score += 1;
  }
  return score;
}

function pickTerrain(lat: number, moisture: number): Terrain {
  if (lat > 0.86) return 'snow';
  if (lat > 0.68) return moisture > 0.45 ? 'tundra' : 'snow';
  if (lat < 0.32) {
    if (moisture > 0.62) return 'grassland';
    if (moisture > 0.38) return 'plains';
    return 'desert';
  }
  if (moisture > 0.68) return 'grassland';
  if (moisture > 0.44) return 'plains';
  if (moisture > 0.28) return 'desert';
  return 'plains';
}

function resourceFits(tile: Tile, res: ResourceDef): boolean {
  if (res.offMap) return false;
  if (res.placements) {
    return res.placements.some((placement) => {
      if (!placement.terrain.includes(tile.terrain)) return false;
      if (placement.hills !== undefined && tile.hills !== placement.hills) return false;
      if (placement.featureless && tile.feature !== undefined) return false;
      if (placement.feature && (!tile.feature || !placement.feature.includes(tile.feature))) return false;
      return true;
    });
  }
  if (!res.terrain.includes(tile.terrain)) return false;
  if (res.hills && !tile.hills) return false;
  if (res.feature && (!tile.feature || !res.feature.includes(tile.feature))) return false;
  return true;
}

export function generateMap(opts: MapGenOptions): MapGenResult {
  const { width, height, seed, mapType, startCount } = opts;
  const rng = new RNG(seed);
  const resourceAvailable = (resource: ResourceDef): boolean =>
    !resource.offMap &&
    rulesetIncludes({ ruleset: opts.ruleset }, resource.requiresRuleset) &&
    contentPackIncludes({ enabledContentPacks: opts.enabledContentPacks }, resource.requiresContentPack);
  const tiles: Tile[] = [];
  const map = new Map<string, Tile>();
  const landThreshold = mapType === 'archipelago' ? 0.53 : mapType === 'pangaea' ? 0.44 : 0.47;

  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const { q, r } = offsetToAxial(row, col);
      const nx = col / width;
      const ny = row / height;
      const lat = Math.abs(ny * 2 - 1);
      let elevation = fbm2(nx * 5.2, ny * 4.4, seed, 4, 0.52, 2.1) * 0.72 +
        fbm2(nx * 11 + 17, ny * 9 + 31, seed + 77, 3, 0.5, 2) * 0.28;
      const cx = nx * 2 - 1;
      const cy = ny * 2 - 1;
      const center = Math.max(0, 1 - Math.sqrt(cx * cx + cy * cy * 1.1));
      if (mapType === 'pangaea') elevation += center * 0.22;
      if (mapType === 'continents') {
        const band = fbm2(nx * 2.1 + 5, ny * 1.4 + 9, seed + 401, 3, 0.55, 2);
        elevation += (band - 0.5) * 0.18;
      }
      if (mapType === 'archipelago') elevation -= center * 0.04;
      const edge = Math.min(col, width - 1 - col, row, height - 1 - row);
      if (edge === 0) elevation -= 0.16;
      if (edge === 1) elevation -= 0.07;

      let terrain: Terrain;
      let hills = false;
      let mountainBaseTerrain: Terrain | undefined;
      if (elevation < landThreshold) {
        terrain = 'ocean';
      } else {
        terrain = pickTerrain(lat, fbm2(nx * 7 + 3, ny * 7 + 3, seed + 190, 3, 0.5, 2));
        if (elevation > 0.7 && lat < 0.96) {
          mountainBaseTerrain = terrain;
          terrain = 'mountain';
        } else if (elevation > 0.66 || (elevation > 0.62 && rng.chance(0.15))) {
          hills = true;
        }
      }
      const tile: Tile = {
        q,
        r,
        row,
        col,
        terrain,
        ...(mountainBaseTerrain ? { mountainBaseTerrain } : {}),
        hills,
        river: false,
        riverEdges: 0,
        riverEdgeIds: [],
        freshWater: false,
        continent: 0,
        elevation,
      };
      tiles.push(tile);
      map.set(tileKey(q, r), tile);
    }
  }

  // Coasts, lakes, and fresh water.
  for (const tile of tiles) {
    if (isWaterT(tile.terrain)) {
      const landNeighbors = neighborsOf(map, tile).filter((n) => !isWaterT(n.terrain)).length;
      if (landNeighbors > 0) tile.terrain = 'coast';
      if (landNeighbors === 6) {
        tile.terrain = 'lake';
        tile.freshWater = true;
      }
    }
  }

  // Rivers: a handful of winding paths from high ground toward water.
  const riverSources = tiles
    .filter((t) => t.terrain === 'mountain' || (t.hills && t.terrain !== 'snow'))
    .sort(() => rng.next() - 0.5)
    .slice(0, 8);
  let nextRiverId = 0;
  for (const source of riverSources) {
    const riverId = nextRiverId++;
    let cur = source;
    let incomingDirection: number | undefined;
    const visited = new Set<string>();
    for (let step = 0; step < 12; step++) {
      visited.add(tileKey(cur.q, cur.r));
      const candidates = neighborsOf(map, cur).filter((n) => !visited.has(tileKey(n.q, n.r)) && n.terrain !== 'mountain');
      if (candidates.length === 0) break;
      const water = candidates.find((n) => isWaterT(n.terrain));
      if (!water) candidates.sort((a, b) => a.elevation - b.elevation);
      const next = water ?? candidates[0];
      const direction = HEX_DIRS.findIndex((d) => cur.q + d.q === next.q && cur.r + d.r === next.r);
      // Consecutive crossings can lie on opposite sides of a tile. Follow
      // its perimeter between them so the river stays on connected edges.
      const firstEdge = incomingDirection ?? direction;
      const clockwise = (direction - firstEdge + 6) % 6;
      const turn = clockwise <= 3 ? 1 : -1;
      let joinedRiver = false;
      for (let edge = incomingDirection === undefined ? firstEdge : (firstEdge + turn + 6) % 6;
        ; edge = (edge + turn + 6) % 6) {
        const existing = cur.riverEdgeIds?.[edge];
        if (existing !== undefined && existing !== riverId) {
          joinedRiver = true;
          break;
        }
        const delta = HEX_DIRS[edge];
        const bank = map.get(tileKey(cur.q + delta.q, cur.r + delta.r));
        cur.riverEdges = (cur.riverEdges ?? 0) | (1 << edge);
        cur.riverEdgeIds ??= [];
        cur.riverEdgeIds[edge] = riverId;
        cur.river = cur.freshWater = true;
        if (bank) {
          const opposite = (edge + 3) % 6;
          bank.riverEdges = (bank.riverEdges ?? 0) | (1 << opposite);
          bank.riverEdgeIds ??= [];
          bank.riverEdgeIds[opposite] = riverId;
          bank.freshWater = true;
          if (!isWaterT(bank.terrain)) bank.river = true;
        }
        if (edge === direction) break;
      }
      if (water || joinedRiver) break;
      incomingDirection = (direction + 3) % 6;
      cur = next;
    }
  }

  // Features.
  for (const tile of tiles) {
    const lat = Math.abs(tile.row / height * 2 - 1);
    if (isWaterT(tile.terrain)) {
      if (opts.ruleset !== 'base' && tile.terrain === 'coast' && lat < 0.75 && rng.chance(0.07)) tile.feature = 'reef';
      else if (lat > 0.88 && rng.chance(0.5)) tile.feature = 'ice';
      continue;
    }
    if (tile.terrain === 'mountain') continue;
    const moisture = fbm2(tile.col * 0.22, tile.row * 0.22, seed + 190, 3, 0.5, 2);
    if (lat < 0.3 && moisture > 0.58) {
      if (rng.chance(0.45)) tile.feature = 'rainforest';
    } else if (moisture > 0.56 && rng.chance(0.32)) {
      tile.feature = 'forest';
      tile.woodsOldGrowth = true;
    } else if (!tile.hills && moisture > 0.7 && rng.chance(0.1)) {
      tile.feature = 'marsh';
    }
    const hasRiverBank = (tile.riverEdges ?? 0) !== 0;
    const floodplainTerrain = tile.terrain === 'desert' ||
      opts.ruleset === 'gatheringStorm' && (tile.terrain === 'grassland' || tile.terrain === 'plains');
    if (hasRiverBank && !tile.hills && !tile.feature && floodplainTerrain) {
      if (rng.chance(0.22)) tile.feature = 'floodplains';
    }
    if (tile.terrain === 'desert' && !tile.feature && !tile.river && rng.chance(0.045)) {
      tile.feature = 'oasis';
    }
  }

  // Fresh water near rivers/lakes/oases.
  for (const tile of tiles) {
    if (tile.naturalWonder === 'pamukkale' || neighborsOf(map, tile).some((neighbor) => neighbor.naturalWonder === 'pamukkale')) {
      tile.freshWater = true;
    }
    if (tile.river || tile.terrain === 'lake' || tile.feature === 'oasis') tile.freshWater = true;
    if (!tile.freshWater) {
      for (const n of neighborsOf(map, tile)) {
        if (n.river || n.terrain === 'lake' || n.feature === 'oasis') {
          tile.freshWater = true;
          break;
        }
      }
    }
  }

  // Resources.
  for (const tile of tiles) {
    if (tile.naturalWonder) continue;
    const water = isWaterT(tile.terrain);
    const chance = water ? 0.08 : 0.16;
    if (!rng.chance(chance)) continue;
    const fits = RESOURCES.filter((res) => resourceAvailable(res) && resourceFits(tile, res));
    if (fits.length === 0) continue;
    const weights = fits.map((r) => water && r.seaFrequency !== undefined
      ? r.seaFrequency
      : r.frequencyByRuleset?.[opts.ruleset] ?? r.frequency ?? 3);
    const res = rng.weighted(fits, weights);
    tile.resource = res.id;
  }

  // Natural wonders.
  const defaultWonderCount = Math.max(2, Math.min(7, Math.round((width * height) / 907)));
  const availableWonders = NATURAL_WONDERS.filter((wonder) =>
    rulesetIncludes({ ruleset: opts.ruleset }, wonder.requiresRuleset) &&
    contentPackIncludes({ enabledContentPacks: opts.enabledContentPacks }, wonder.requiresContentPack));
  const wonderCount = Math.min(availableWonders.length, Math.max(0, opts.naturalWonderCount ?? defaultWonderCount));
  const usedWonderTiles = new Set<string>();
  const placedWonders: string[] = [];
  const candidates = rng.shuffle(tiles.filter((t) => !t.resource && !t.naturalWonder));
  for (const nw of rng.shuffle(availableWonders)) {
    if (placedWonders.length >= wonderCount) break;
    const tileCount = Math.max(1, nw.tileCount ?? 1);
    const validFootprintTile = (tile: Tile): boolean => {
      if (usedWonderTiles.has(tileKey(tile.q, tile.r)) || tile.resource || tile.naturalWonder) return false;
      if (!nw.terrain.includes(tile.terrain)) return false;
      if (nw.feature ? tile.feature !== nw.feature : !!tile.feature) return false;
      if (nw.id === 'barrierReef' || nw.id === 'galapagos') return tile.terrain === 'coast';
      if (nw.id === 'craterLake' || nw.id === 'deadSea') return tile.terrain === 'lake';
      if (nw.id === 'cliffsDover') return !isWaterT(tile.terrain) && neighborsOf(map, tile).some((neighbor) => isWaterT(neighbor.terrain));
      return !isWaterT(tile.terrain);
    };
    let footprint: Tile[] | undefined;
    if (nw.tileLayout) {
      const rotations = rng.shuffle([0, 1, 2, 3, 4, 5]);
      for (const candidate of candidates) {
        if (!validFootprintTile(candidate)) continue;
        for (const rotation of rotations) {
          const rotated = nw.tileLayout.map((offset) => {
            let q = offset.q;
            let r = offset.r;
            for (let i = 0; i < rotation; i++) [q, r] = [-r, q + r];
            return map.get(tileKey(candidate.q + q, candidate.r + r));
          });
          if (rotated.length === tileCount && rotated.every((tile): tile is Tile => !!tile && validFootprintTile(tile))) {
            footprint = rotated;
            break;
          }
        }
        if (footprint) break;
      }
    } else {
      const tile = candidates.find((candidate) => validFootprintTile(candidate) &&
        neighborsOf(map, candidate).filter(validFootprintTile).length >= tileCount - 1);
      if (tile) {
        footprint = [tile];
        if (tileCount > 1) {
          footprint.push(...rng.shuffle(neighborsOf(map, tile).filter(validFootprintTile)).slice(0, tileCount - 1));
        }
      }
    }
    if (!footprint || footprint.length !== tileCount) continue;
    for (const wonderTile of footprint) {
      wonderTile.naturalWonder = nw.id;
      wonderTile.resource = undefined;
      usedWonderTiles.add(tileKey(wonderTile.q, wonderTile.r));
    }
    placedWonders.push(nw.id);
  }

  // Dead Sea is a lake-shaped Natural Wonder, but unlike ordinary Lakes it
  // does not supply Fresh Water to its tiles or neighboring land.
  const deadSeaAffected = new Set<string>();
  for (const tile of tiles.filter((candidate) => candidate.naturalWonder === 'deadSea')) {
    deadSeaAffected.add(tileKey(tile.q, tile.r));
    for (const neighbor of neighborsOf(map, tile)) deadSeaAffected.add(tileKey(neighbor.q, neighbor.r));
  }
  for (const tile of tiles) {
    if (!deadSeaAffected.has(tileKey(tile.q, tile.r))) continue;
    const sources = [tile, ...neighborsOf(map, tile)];
    tile.freshWater = sources.some((source) => source.river || source.feature === 'oasis' ||
      (source.terrain === 'lake' && source.naturalWonder !== 'deadSea') || source.naturalWonder === 'pamukkale');
  }

  // Connected landmasses via flood fill. Settlement spacing uses the smaller
  // inter-landmass minimum when city centers are separated by water.
  let continentId = 0;
  const continentSizes: number[] = [];
  for (const tile of tiles) {
    if (isWaterT(tile.terrain) || tile.continent !== 0) continue;
    continentId++;
    let size = 0;
    const queue: Tile[] = [tile];
    const seen = new Set<string>();
    while (queue.length > 0) {
      const t = queue.pop()!;
      const key = tileKey(t.q, t.r);
      if (seen.has(key)) continue;
      seen.add(key);
      t.continent = continentId;
      size++;
      for (const n of neighborsOf(map, t)) {
        if (!isWaterT(n.terrain) && !seen.has(tileKey(n.q, n.r))) queue.push(n);
      }
    }
    continentSizes.push(size);
  }
  // Renumber continents by size, largest = 1.
  const order = continentSizes
    .map((size, i) => ({ size, id: i + 1 }))
    .sort((a, b) => b.size - a.size)
    .map((x) => x.id);
  const remap = new Map<number, number>();
  order.forEach((id, i) => remap.set(id, i + 1));
  for (const tile of tiles) {
    if (!isWaterT(tile.terrain)) tile.continent = remap.get(tile.continent) ?? 0;
  }

  if (opts.ruleset === 'gatheringStorm') {
    // Geothermal Fissures are Gathering Storm features. The custom map
    // generator has no plate-boundary simulation, so it approximates their
    // sparse mountain-foothill distribution only in that ruleset.
    const fissureCandidates = rng.shuffle(tiles.filter((tile) => !isWaterT(tile.terrain) &&
      tile.terrain !== 'mountain' && !tile.feature && !tile.resource && !tile.naturalWonder &&
      neighborsOf(map, tile).some((neighbor) => neighbor.terrain === 'mountain')));
    const landTileCount = tiles.filter((tile) => !isWaterT(tile.terrain)).length;
    const fissureTarget = Math.max(1, Math.round(landTileCount / 230));
    const fissures: Tile[] = [];
    for (const candidate of fissureCandidates) {
      if (fissures.length >= fissureTarget) break;
      if (fissures.some((placed) => mapDistance(placed, candidate) < 3)) continue;
      candidate.feature = 'geothermalFissure';
      fissures.push(candidate);
    }
  }

  // Starting positions: good land, separated from each other.
  const startScores = new Map<string, number>();
  for (const tile of tiles) {
    if (isWaterT(tile.terrain) || tile.terrain === 'mountain' || tile.naturalWonder) continue;
    if (tile.terrain === 'snow') continue;
    let score = 0;
    const tdef = TERRAINS[tile.terrain];
    score += (tdef.yields.food ?? 0) * 2 + (tdef.yields.production ?? 0) * 2;
    if (tile.hills) score += 2;
    if (tile.river) score += 7;
    if (tile.freshWater) score += 5;
    if (tile.feature === 'forest') score += 1;
    if (tile.feature === 'rainforest') score -= 1;
    if (tile.feature === 'marsh') score -= 2;
    if (tile.terrain === 'desert' || tile.terrain === 'tundra') score -= 3;
    for (const n of neighborsOf(map, tile)) {
      if (isWaterT(n.terrain)) score += n.terrain === 'coast' ? 2 : 1;
      if (n.resource) {
        const r = RESOURCES.find((x) => x.id === n.resource);
        if (r?.kind === 'luxury') score += 4;
        else if (r?.kind === 'strategic') score += 4;
        else score += 2;
      }
      if (n.terrain === 'mountain') score += 1;
      if (n.river) score += 1;
    }
    startScores.set(tileKey(tile.q, tile.r), score);
  }
  const sortedStarts = [...startScores.entries()].sort((a, b) => b[1] - a[1]);
  const starts: StartPosition[] = [];
  let minDist = 8;
  while (starts.length < startCount) {
    const biases = opts.startBiases?.[starts.length] ?? [];
    const hillsBias = opts.startBiasHills?.[starts.length] ?? false;
    const hillTerrainBiases = opts.startBiasHillTerrains?.[starts.length] ?? [];
    const mountainTier2Biases = opts.startBiasMountainTier2Terrains?.[starts.length] ?? [];
    const mountainTier3Biases = opts.startBiasMountainTier3Terrains?.[starts.length] ?? [];
    const mountainTier5Biases = opts.startBiasMountainTier5Terrains?.[starts.length] ?? [];
    const tier3TerrainBiases = opts.startBiasTier3Terrains?.[starts.length] ?? [];
    const tier3HillTerrainBiases = opts.startBiasTier3HillTerrains?.[starts.length] ?? [];
    const riversBias = opts.startBiasRivers?.[starts.length] ?? false;
    const tier3RiversBias = opts.startBiasTier3Rivers?.[starts.length] ?? false;
    const mountainsBias = opts.startBiasMountains?.[starts.length] ?? false;
    const resourceBiases = opts.startBiasResources?.[starts.length] ?? [];
    const featureBiases = opts.startBiasFeatures?.[starts.length] ?? [];
    let selected: StartPosition | undefined;
    while (minDist >= 3 && !selected) {
      const candidates = sortedStarts.flatMap(([key, baseScore]) => {
        const [q, r] = key.split(',').map(Number);
        if (starts.some((start) => mapDistance(start, { q, r }) < minDist)) return [];
        const tile = map.get(key);
        if (!tile) return [];
        return [{ q, r, score: baseScore + startBiasScore(tile, biases, hillsBias, hillTerrainBiases, mountainTier2Biases, mountainTier3Biases, mountainTier5Biases, tier3TerrainBiases, tier3HillTerrainBiases, riversBias, tier3RiversBias, mountainsBias, resourceBiases, featureBiases, map) }];
      });
      candidates.sort((a, b) => b.score - a.score);
      if (candidates.length) selected = { q: candidates[0].q, r: candidates[0].r };
      else minDist -= 1;
    }
    if (!selected) {
      const candidate = sortedStarts.find(([key]) => !starts.some((start) => tileKey(start.q, start.r) === key));
      if (!candidate) break;
      const [q, r] = candidate[0].split(',').map(Number);
      selected = { q, r };
    }
    starts.push(selected);
  }
  // Fallback: any land tile.
  if (starts.length < startCount) {
    for (const tile of tiles) {
      if (starts.length >= startCount) break;
      if (isWaterT(tile.terrain) || tile.terrain === 'mountain' || tile.naturalWonder) continue;
      if (starts.some((s) => s.q === tile.q && s.r === tile.r)) continue;
      starts.push({ q: tile.q, r: tile.r });
    }
  }

  // Keep a few affordable first moves around each capital site. The height
  // noise still controls regional relief, but it must not roll an opening ring
  // where nearly every direction costs extra movement on hills.
  for (const start of starts) {
    const firstRing = neighborsOf(map, map.get(tileKey(start.q, start.r))!)
      .filter((tile) => !isWaterT(tile.terrain) && tile.terrain !== 'mountain' && !tile.naturalWonder);
    const hillLimit = Math.floor(firstRing.length / 2);
    const excess = rng.shuffle(firstRing.filter((tile) => tile.hills)).slice(hillLimit);
    for (const tile of excess) tile.hills = false;
  }

  // Improve start access to resources without manufacturing invalid placements.
  // A strategic deposit chosen at random is not enough for civs whose declared
  // Unique Unit needs a particular resource (for example, Horses for Keshigs).
  // Derive the preferred set from each civ's data, then place a valid nearby
  // copy if the map did not naturally provide one.
  for (const [startIndex, start] of starts.entries()) {
    const st = map.get(tileKey(start.q, start.r));
    if (!st) continue;
    const near = [st, ...neighborsOf(map, st), ...neighborsOf(map, st).flatMap((n) => neighborsOf(map, n))];
    const civDef = CIV_BY_ID[opts.majorCivIds?.[startIndex] ?? ''];
    const declaredUniqueUnitIds = [civDef?.uniqueUnit, civDef?.leaderUniqueUnit,
      ...(civDef?.additionalUniqueUnits ?? [])].filter((id): id is string => !!id);
    const uniqueUnitResources = declaredUniqueUnitIds.map((id) => UNIT_BY_ID[id])
      .filter((unit) => unit?.resource &&
        !unit.unavailableToLeaderVariants?.includes(opts.majorLeaderVariantIds?.[startIndex] ?? '') &&
        (!unit.resourceRequiredRuleset || rulesetIncludes({ ruleset: opts.ruleset }, unit.resourceRequiredRuleset)))
      .map((unit) => unit!.resource!);
    const preferredStrategicResources = [...new Set([
      ...(opts.startBiasResources?.[startIndex] ?? []), ...uniqueUnitResources,
    ])].filter((id) => RESOURCES.some((resource) => resource.id === id && resource.kind === 'strategic' && resourceAvailable(resource)));
    const hasPreferredStrategic = near.some((tile) => preferredStrategicResources.includes(tile.resource ?? ''));
    if (preferredStrategicResources.length && !hasPreferredStrategic) {
      const candidates = near.filter((tile) => !tile.resource && !tile.naturalWonder &&
        preferredStrategicResources.some((id) => {
          const resource = RESOURCES.find((entry) => entry.id === id);
          return !!resource && resourceFits(tile, resource);
        }));
      if (candidates.length) {
        const tile = rng.pick(candidates);
        const resources = preferredStrategicResources.map((id) => RESOURCES.find((resource) => resource.id === id)!)
          .filter((resource) => resourceFits(tile, resource));
        if (resources.length) tile.resource = rng.pick(resources).id;
      }
    }
    const hasStrategic = near.some((t) => {
      if (!t.resource) return false;
      const r = RESOURCES.find((x) => x.id === t.resource);
      return r?.kind === 'strategic';
    });
    if (!hasStrategic) {
      const candidates = near.filter((tile) => !tile.resource && !tile.naturalWonder &&
        RESOURCES.some((resource) => resourceAvailable(resource) && resource.kind === 'strategic' && resourceFits(tile, resource)));
      if (candidates.length) {
        const tile = rng.pick(candidates);
        const resources = RESOURCES.filter((resource) => resourceAvailable(resource) && resource.kind === 'strategic' && resourceFits(tile, resource));
        tile.resource = rng.pick(resources).id;
      }
    }
    // A bonus food resource as well.
    const hasBonus = near.some((t) => {
      if (!t.resource) return false;
      const r = RESOURCES.find((x) => x.id === t.resource);
      return r?.kind === 'bonus';
    });
    if (!hasBonus) {
      const candidates = near.filter((tile) => !tile.resource && !tile.naturalWonder &&
        RESOURCES.some((resource) => resourceAvailable(resource) && resource.kind === 'bonus' &&
          (resource.yields?.food ?? 0) > 0 && resourceFits(tile, resource)));
      if (candidates.length) {
        const tile = rng.pick(candidates);
        const resources = RESOURCES.filter((resource) => resourceAvailable(resource) && resource.kind === 'bonus' &&
          (resource.yields?.food ?? 0) > 0 && resourceFits(tile, resource));
        tile.resource = rng.pick(resources).id;
      }
    }
  }

  // Goody huts and barbarian camps away from starts.
  const distToStart = (t: Tile): number => {
    let d = Infinity;
    for (const s of starts) {
      const dq = s.q - t.q;
      const dr = s.r - t.r;
      d = Math.min(d, (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2);
    }
    return d;
  };
  const landTiles = rng.shuffle(tiles.filter((t) => !isWaterT(t.terrain) && t.terrain !== 'mountain' && !t.naturalWonder && distToStart(t) >= 3));
  let huts = 0;
  for (const t of landTiles) {
    if (huts >= 10) break;
    if (t.resource || t.goodyHut || t.barbCamp) continue;
    t.goodyHut = true;
    huts++;
  }
  const campTiles = rng.shuffle(tiles.filter((t) => !isWaterT(t.terrain) && t.terrain !== 'mountain' && !t.naturalWonder && distToStart(t) >= 6));
  let camps = 0;
  for (const t of campTiles) {
    if (camps >= 8) break;
    if (t.goodyHut || t.barbCamp) continue;
    t.barbCamp = true;
    camps++;
  }

  // Antiquity Sites are seeded as historical map records and remain hidden
  // until Natural History. Their source civilization is the nearest original
  // major start; this is an approximation of Civ VI's world-history events.
  if (opts.majorCivIds?.length) {
    const siteCount = Math.min(Math.max(4, Math.floor(opts.startCount * 1.35)), Math.floor(tiles.length / 18));
    const siteTiles = rng.shuffle(tiles.filter((tile) => !isWaterT(tile.terrain) && tile.terrain !== 'mountain' &&
      !tile.naturalWonder && !tile.goodyHut && !tile.barbCamp && tile.elevation > landThreshold + 0.06 &&
      mapDistance(tile, starts[0] ?? { q: 0, r: 0 }) >= 2));
    const eras = ['ancient', 'classical', 'medieval', 'renaissance'] as const;
    for (const tile of siteTiles.slice(0, siteCount)) {
      const closest = starts.slice(0, opts.majorCivIds.length).reduce((best, start, index) => {
        const distance = mapDistance(tile, start);
        return distance < best.distance ? { distance, index } : best;
      }, { distance: Infinity, index: 0 });
      tile.antiquitySite = { era: rng.pick([...eras]), originCivId: closest.index };
    }
  }

  // The procedural map has no Civ VI coastline script, so designate vulnerable
  // flat coastal land from its generated elevation bands. Tier 1 is lowest.
  for (const tile of tiles) {
    if (tile.hills || tile.terrain === 'mountain' || tile.naturalWonder) continue;
    if (!neighborsOf(map, tile).some((neighbor) => neighbor.terrain === 'coast')) continue;
    const rise = tile.elevation - landThreshold;
    if (rise < 0 || rise >= 0.135) continue;
    tile.coastalLowland = rise < 0.045 ? 1 : rise < 0.09 ? 2 : 3;
  }

  return { tiles, starts: starts.slice(0, startCount) };
}

export function findSpawnTile(state: GameState, q: number, r: number): StartPosition | undefined {
  const map = new Map<string, Tile>();
  for (const t of state.tiles) map.set(tileKey(t.q, t.r), t);
  const origin = map.get(tileKey(q, r));
  if (!origin) return undefined;
  const seen = new Set<string>([tileKey(q, r)]);
  const queue: Tile[] = [origin];
  while (queue.length > 0) {
    const t = queue.shift()!;
    if (!isWaterT(t.terrain) && t.terrain !== 'mountain' && !t.naturalWonder) return { q: t.q, r: t.r };
    for (const n of neighborsOf(map, t)) {
      const key = tileKey(n.q, n.r);
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push(n);
    }
  }
  return undefined;
}

export function mapDistance(a: { q: number; r: number }, b: { q: number; r: number }): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

export { clamp, FEATURES };
