import type { Feature, GameState, ResourceDef, Terrain, Tile } from './types';
import { TERRAINS, FEATURES, RESOURCES, NATURAL_WONDERS } from './data/terrain';
import { RNG, fbm2, clamp } from './rng';
import { HEX_DIRS, offsetToAxial } from './hex';
import { tileKey } from './types';

export interface StartPosition {
  q: number;
  r: number;
}

export interface MapGenOptions {
  width: number;
  height: number;
  seed: number;
  mapType: 'continents' | 'pangaea' | 'archipelago';
  startCount: number;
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
  if (!res.terrain.includes(tile.terrain)) return false;
  if (res.hills && !tile.hills) return false;
  if (res.feature && (!tile.feature || !res.feature.includes(tile.feature))) return false;
  return true;
}

export function generateMap(opts: MapGenOptions): MapGenResult {
  const { width, height, seed, mapType, startCount } = opts;
  const rng = new RNG(seed);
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
      if (elevation < landThreshold) {
        terrain = 'ocean';
      } else {
        terrain = pickTerrain(lat, fbm2(nx * 7 + 3, ny * 7 + 3, seed + 190, 3, 0.5, 2));
        if (elevation > 0.7 && lat < 0.82) {
          terrain = 'mountain';
        } else if (elevation > 0.59 || (elevation > 0.55 && rng.chance(0.35))) {
          hills = true;
        }
      }
      const tile: Tile = {
        q,
        r,
        row,
        col,
        terrain,
        hills,
        river: false,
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
  for (const source of riverSources) {
    let cur = source;
    const visited = new Set<string>();
    for (let step = 0; step < 12; step++) {
      if (cur.terrain === 'mountain' || isWaterT(cur.terrain)) break;
      cur.river = true;
      cur.freshWater = true;
      visited.add(tileKey(cur.q, cur.r));
      const candidates = neighborsOf(map, cur).filter((n) => !visited.has(tileKey(n.q, n.r)) && n.terrain !== 'mountain');
      if (candidates.length === 0) break;
      const water = candidates.find((n) => isWaterT(n.terrain));
      if (water) {
        water.freshWater = true;
        break;
      }
      candidates.sort((a, b) => a.elevation - b.elevation);
      cur = candidates[0];
    }
  }

  // Features.
  for (const tile of tiles) {
    const lat = Math.abs(tile.row / height * 2 - 1);
    if (isWaterT(tile.terrain)) {
      if (tile.terrain === 'coast' && lat < 0.75 && rng.chance(0.07)) tile.feature = 'reef';
      else if (lat > 0.88 && rng.chance(0.5)) tile.feature = 'ice';
      continue;
    }
    if (tile.terrain === 'mountain') continue;
    const moisture = fbm2(tile.col * 0.22, tile.row * 0.22, seed + 190, 3, 0.5, 2);
    if (lat < 0.3 && moisture > 0.58) {
      if (rng.chance(0.45)) tile.feature = 'rainforest';
    } else if (moisture > 0.56 && rng.chance(0.32)) {
      tile.feature = 'forest';
    } else if (!tile.hills && moisture > 0.7 && rng.chance(0.1)) {
      tile.feature = 'marsh';
    }
    if (tile.river && !tile.feature && (tile.terrain === 'desert' || tile.terrain === 'grassland' || tile.terrain === 'plains')) {
      if (rng.chance(0.22)) tile.feature = 'floodplains';
    }
    if (tile.terrain === 'desert' && !tile.feature && !tile.river && rng.chance(0.045)) {
      tile.feature = 'oasis';
    }
  }

  // Fresh water near rivers/lakes/oases.
  for (const tile of tiles) {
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
    const fits = RESOURCES.filter((res) => resourceFits(tile, res));
    if (fits.length === 0) continue;
    const weights = fits.map((r) => r.frequency ?? 3);
    const res = rng.weighted(fits, weights);
    tile.resource = res.id;
  }

  // Natural wonders.
  const wonderCount = Math.min(NATURAL_WONDERS.length, 4 + Math.floor(rng.next() * 3));
  const usedWonderTiles = new Set<string>();
  const placedWonders: string[] = [];
  const candidates = rng.shuffle(tiles.filter((t) => !t.resource && !t.feature));
  for (const nw of rng.shuffle(NATURAL_WONDERS.slice())) {
    if (placedWonders.length >= wonderCount) break;
    const tile = candidates.find((t) => {
      if (usedWonderTiles.has(tileKey(t.q, t.r))) return false;
      if (!nw.terrain.includes(t.terrain)) return false;
      if (nw.feature && t.feature !== nw.feature) return false;
      if (nw.id === 'barrierReef' || nw.id === 'galapagos') return t.terrain === 'coast';
      return !isWaterT(t.terrain);
    });
    if (!tile) continue;
    tile.naturalWonder = nw.id;
    tile.resource = undefined;
    usedWonderTiles.add(tileKey(tile.q, tile.r));
    placedWonders.push(nw.id);
  }

  // Continents via flood fill.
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
  while (starts.length < startCount && minDist >= 3) {
    for (const [key, score] of sortedStarts) {
      if (starts.length >= startCount) break;
      const [q, r] = key.split(',').map(Number);
      if (starts.some((s) => {
        const dq = s.q - q;
        const dr = s.r - r;
        return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2 < minDist;
      })) continue;
      starts.push({ q, r });
      void score;
    }
    if (starts.length < startCount) minDist -= 1;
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

  // Guarantee fresh water or a coastal site near each start.
  for (const start of starts) {
    const st = map.get(tileKey(start.q, start.r));
    if (!st) continue;
    const coastal = neighborsOf(map, st).some((n) => isWaterT(n.terrain));
    if (!st.freshWater && !coastal) st.freshWater = true;
  }

  // Guarantee strategic resources near each start.
  for (const start of starts) {
    const st = map.get(tileKey(start.q, start.r));
    if (!st) continue;
    const near = [st, ...neighborsOf(map, st), ...neighborsOf(map, st).flatMap((n) => neighborsOf(map, n))];
    const hasStrategic = near.some((t) => {
      if (!t.resource) return false;
      const r = RESOURCES.find((x) => x.id === t.resource);
      return r?.kind === 'strategic';
    });
    if (!hasStrategic) {
      const candidate = near.find((t) => !isWaterT(t.terrain) && t.terrain !== 'mountain' && !t.resource && !t.naturalWonder && !t.feature);
      if (candidate) candidate.resource = rng.chance(0.5) ? 'horses' : 'iron';
    }
    // A bonus food resource as well.
    const hasBonus = near.some((t) => {
      if (!t.resource) return false;
      const r = RESOURCES.find((x) => x.id === t.resource);
      return r?.kind === 'bonus';
    });
    if (!hasBonus) {
      const candidate = near.find((t) => !isWaterT(t.terrain) && t.terrain !== 'mountain' && !t.resource && !t.naturalWonder && !t.feature);
      if (candidate) candidate.resource = 'wheat';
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
