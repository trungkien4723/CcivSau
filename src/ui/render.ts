import type { City, Civ, GameState, Tile, Unit, UnitClass, Yields } from '../game/types';
import { tileKey } from '../game/types';
import { HEX_DIRS, hexCornerIndexForEdge, hexCorners, hexToPixel, pixelToHex } from '../game/hex';
import { tileMap, getTile, isWater, tileNeighbors, unitVisibleToCiv } from '../game/map';
import { tileYields } from '../game/yields';
import { RESOURCE_BY_ID, NATURAL_WONDER_BY_ID } from '../game/data/terrain';
import { resourceRevealTech } from '../game/ruleset';
import { UNIT_BY_ID } from '../game/data/units';
import { TECH_BY_ID } from '../game/data/techs';
import {
  DISTRICT_ICON, FEATURE_ICON, TERRAIN_COLOR, TERRAIN_NAME, YIELD_COLOR, YIELD_ICON,
  buildingIcon, improvementIcon, resourceIcon, SPEAR_ICON, SLINGER_ICON, CATAPULT_ICON, unitIcon, unitIconParts, wonderIcon, naturalWonderDisplayIcon,
} from './icons';

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export interface RenderSelection {
  unitId: number | null;
  cityId: number | null;
  tileKey: string | null;
  hoverKey: string | null;
  moveTiles: Set<string>;
  paradropTiles: Set<string>;
  rebaseTiles: Set<string>;
  patrolTiles: Set<string>;
  /** Tiles inside the selected unit's attack envelope. */
  rangeTiles: Set<string>;
  attackUnits: Set<number>;
  attackCities: Set<number>;
  attackDistricts: Set<string>;
  airPillageTiles: Set<string>;
  placementTiles: Set<string>;
  placementInvalidTiles: Set<string>;
  placementYields: Map<string, Yields>;
  buyingTiles: boolean;
  showGrid: boolean;
  showYields: boolean;
  showBorders: boolean;
}

const BASE_HEX = 38;

function hash2(q: number, r: number): number {
  let h = (q * 374761393 + r * 668265263) | 0;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function shade(hex: string, amount: number): string {
  const m = hex.match(/^#?([0-9a-f]{6})$/i);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const r = clamp(((n >> 16) & 255) + amount);
  const g = clamp(((n >> 8) & 255) + amount);
  const b = clamp((n & 255) + amount);
  return `rgb(${r},${g},${b})`;
}

function withAlpha(hex: string, alpha: number): string {
  const m = hex.match(/^#?([0-9a-f]{6})$/i);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function isRevealedResource(state: GameState, civ: Civ, id: string): boolean {
  const res = RESOURCE_BY_ID[id];
  if (!res) return true;
  const revealTech = resourceRevealTech(state, res);
  return !revealTech || civ.techs.includes(revealTech);
}

export class MapRenderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  state: GameState;
  camera: Camera = { x: 0, y: 0, zoom: 1 };
  selection: RenderSelection = {
    unitId: null, cityId: null, tileKey: null, hoverKey: null,
    moveTiles: new Set(), paradropTiles: new Set(), rebaseTiles: new Set(), patrolTiles: new Set(), rangeTiles: new Set(), attackUnits: new Set(), attackCities: new Set(), attackDistricts: new Set(), airPillageTiles: new Set(), placementTiles: new Set(), placementInvalidTiles: new Set(), placementYields: new Map(),
    buyingTiles: false, showGrid: true, showYields: false, showBorders: true,
  };
  width = 1;
  height = 1;
  dpr = 1;
  private tileLookup = new Map<string, Tile>();
  private lookupSource: Tile[] | null = null;
  private raf = 0;
  private dirty = true;
  private started = false;
  private minimapLayer: HTMLCanvasElement | undefined;
  private minimapDirty = true;
  private minimapTransformCache?: { tiles: Tile[]; width: number; height: number; q: number; r: number; scale: number; x: number; y: number };

  constructor(canvas: HTMLCanvasElement, state: GameState, private minimap?: HTMLCanvasElement) {
    this.canvas = canvas;
    this.state = state;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D is not available.');
    this.ctx = ctx;
    this.resize();
  }

  private tileExplored(civ: Civ, key: string): boolean {
    return !!this.state.spectatorViewAll || !!civ.explored[key];
  }

  private tileSeen(civ: Civ, key: string): boolean {
    return !!this.state.spectatorViewAll || !!civ.visible[key];
  }

  setState(state: GameState): void {
    this.state = state;
    this.lookupSource = null;
    this.invalidateMinimap();
  }

  invalidate(): void {
    this.dirty = true;
    if (this.started && !this.raf) {
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        if (this.dirty) this.draw();
      });
    }
  }

  resize(): void {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect?.width ?? window.innerWidth));
    const h = Math.max(1, Math.floor(rect?.height ?? window.innerHeight));
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.width = w;
    this.height = h;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.invalidate();
  }

  private lookup(): Map<string, Tile> {
    if (this.lookupSource !== this.state.tiles) {
      this.tileLookup = tileMap(this.state);
      this.lookupSource = this.state.tiles;
    }
    return this.tileLookup;
  }

  screenToWorld(sx: number, sy: number): { x: number; y: number } {
    return {
      x: (sx - this.width / 2) / this.camera.zoom + this.camera.x,
      y: (sy - this.height / 2) / this.camera.zoom + this.camera.y,
    };
  }

  worldToScreen(x: number, y: number): { x: number; y: number } {
    return {
      x: (x - this.camera.x) * this.camera.zoom + this.width / 2,
      y: (y - this.camera.y) * this.camera.zoom + this.height / 2,
    };
  }

  tileAtScreen(sx: number, sy: number): Tile | undefined {
    const w = this.screenToWorld(sx, sy);
    const { q, r } = pixelToHex(w.x, w.y, BASE_HEX);
    return this.lookup().get(tileKey(q, r));
  }

  centerOn(q: number, r: number, zoom?: number): void {
    const p = hexToPixel(q, r, BASE_HEX);
    this.camera.x = p.x;
    this.camera.y = p.y;
    if (zoom !== undefined) this.camera.zoom = Math.max(0.3, Math.min(2.2, zoom));
    this.invalidate();
  }

  invalidateMinimap(): void {
    this.minimapDirty = true;
    this.invalidate();
  }

  private minimapTransform() {
    const { width, height } = this.minimap!;
    const human = this.state.civs[this.state.humanCiv];
    const start = human?.startPosition ?? this.state.units.find((unit) => unit.owner === human?.id && unit.type === 'settler') ??
      this.state.cities.find((city) => city.owner === human?.id && city.isCapital);
    const q = start?.q ?? 0;
    const r = start?.r ?? 0;
    const cached = this.minimapTransformCache;
    if (cached?.tiles === this.state.tiles && cached.width === width && cached.height === height && cached.q === q && cached.r === r) {
      return cached;
    }
    const startPoint = hexToPixel(q, r, BASE_HEX);
    let maxX = 1, maxY = 1;
    for (const tile of this.state.tiles) {
      const point = hexToPixel(tile.q, tile.r, BASE_HEX);
      maxX = Math.max(maxX, Math.abs(point.x - startPoint.x));
      maxY = Math.max(maxY, Math.abs(point.y - startPoint.y));
    }
    const scale = Math.min((width / 2 - 4) / maxX, (height / 2 - 4) / maxY);
    this.minimapTransformCache = {
      tiles: this.state.tiles, width, height, q, r,
      scale,
      x: width / 2 - startPoint.x * scale,
      y: height / 2 - startPoint.y * scale,
    };
    return this.minimapTransformCache;
  }

  centerFromMinimap(clientX: number, clientY: number): void {
    if (!this.minimap) return;
    const rect = this.minimap.getBoundingClientRect();
    const { scale, x, y } = this.minimapTransform();
    const worldX = ((clientX - rect.left - this.minimap.clientLeft) * this.minimap.width / this.minimap.clientWidth - x) / scale;
    const worldY = ((clientY - rect.top - this.minimap.clientTop) * this.minimap.height / this.minimap.clientHeight - y) / scale;
    const tile = pixelToHex(worldX, worldY, BASE_HEX);
    const human = this.state.civs[this.state.humanCiv];
    if (human?.explored[tileKey(tile.q, tile.r)]) this.centerOn(tile.q, tile.r);
  }

  private drawMinimap(human: Civ): void {
    const canvas = this.minimap;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const { scale, x, y } = this.minimapTransform();
    const { width, height } = canvas;
    const layer = this.minimapLayer ??= document.createElement('canvas');
    if (this.minimapDirty || layer.width !== width || layer.height !== height) {
      layer.width = width;
      layer.height = height;
      const backing = layer.getContext('2d')!;
      backing.fillStyle = '#101c27';
      backing.fillRect(0, 0, width, height);
      for (const tile of this.state.tiles) {
        const key = tileKey(tile.q, tile.r);
        if (!this.tileExplored(human, key)) continue;
        const point = hexToPixel(tile.q, tile.r, BASE_HEX);
        const owner = tile.owner === human.id || this.tileSeen(human, key) ? tile.owner : undefined;
        this.hexPath(backing, x + point.x * scale, y + point.y * scale, BASE_HEX * scale + 0.25);
        backing.fillStyle = owner !== undefined ? this.state.civs[owner]?.color ?? TERRAIN_COLOR[tile.terrain] : TERRAIN_COLOR[tile.terrain];
        backing.fill();
      }
      this.minimapDirty = false;
    }
    ctx.drawImage(layer, 0, 0);
    const viewWidth = this.width * scale / this.camera.zoom;
    const viewHeight = this.height * scale / this.camera.zoom;
    ctx.strokeStyle = '#f9e9b2';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + this.camera.x * scale - viewWidth / 2, y + this.camera.y * scale - viewHeight / 2, viewWidth, viewHeight);
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe39a';
    ctx.fill();
    ctx.strokeStyle = '#17212a';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  fitToTiles(tiles: Tile[], padding = 80): void {
    if (tiles.length === 0) return;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const t of tiles) {
      const p = hexToPixel(t.q, t.r, BASE_HEX);
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const spanX = Math.max(1, maxX - minX + BASE_HEX * 2);
    const spanY = Math.max(1, maxY - minY + BASE_HEX * 2);
    const zoom = Math.max(0.35, Math.min(1.2, Math.min((this.width - padding) / spanX, (this.height - padding) / spanY)));
    this.camera = { x: cx, y: cy, zoom };
    this.invalidate();
  }

  start(): void {
    this.started = true;
    this.invalidate();
  }

  stop(): void {
    this.started = false;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  draw(): void {
    this.dirty = false;
    const ctx = this.ctx;
    const state = this.state;
    const human = state.civs[state.humanCiv];
    if (!human) return;
    const zoom = this.camera.zoom;
    const hexSize = BASE_HEX * zoom;
    const map = this.lookup();
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#0a1420';
    ctx.fillRect(0, 0, this.width, this.height);

    // Visible tiles, back to front (top rows first).
    const viewportHexes = [
      this.screenToWorld(0, 0), this.screenToWorld(this.width, 0),
      this.screenToWorld(0, this.height), this.screenToWorld(this.width, this.height),
    ].map(({ x, y }) => pixelToHex(x, y, BASE_HEX));
    const minQ = Math.min(...viewportHexes.map(({ q }) => q)) - 3;
    const maxQ = Math.max(...viewportHexes.map(({ q }) => q)) + 3;
    const minR = Math.min(...viewportHexes.map(({ r }) => r)) - 3;
    const maxR = Math.max(...viewportHexes.map(({ r }) => r)) + 3;
    const visible: { tile: Tile; cx: number; cy: number; explored: boolean; seen: boolean }[] = [];
    for (let r = minR; r <= maxR; r++) {
      for (let q = minQ; q <= maxQ; q++) {
        const tile = map.get(tileKey(q, r));
        if (!tile) continue;
        const p = hexToPixel(tile.q, tile.r, BASE_HEX);
        const s = this.worldToScreen(p.x, p.y);
        if (s.x < -hexSize * 2 || s.x > this.width + hexSize * 2 || s.y < -hexSize * 2 || s.y > this.height + hexSize * 2) continue;
        const key = tileKey(tile.q, tile.r);
        visible.push({ tile, cx: s.x, cy: s.y, explored: !!this.tileExplored(human, key), seen: !!this.tileSeen(human, key) });
      }
    }
    visible.sort((a, b) => a.tile.row - b.tile.row || a.tile.col - b.tile.col);

    const citiesByTile = new Map<string, City>();
    for (const city of state.cities) citiesByTile.set(tileKey(city.q, city.r), city);
    const unitsByTile = new Map<string, Unit[]>();
    for (const unit of state.units) {
      if (unit.hp <= 0) continue;
      const key = tileKey(unit.q, unit.r);
      const occupants = unitsByTile.get(key);
      if (occupants) occupants.push(unit);
      else unitsByTile.set(key, [unit]);
    }

    // Terrain, features and borders.
    for (const v of visible) {
      if (!v.explored) continue;
      this.drawTerrain(ctx, v.tile, v.cx, v.cy, hexSize, human, v.seen);
    }

    // Draw riverbanks after terrain so either neighboring hex can reveal the edge.
    ctx.lineWidth = Math.max(2, hexSize * 0.08);
    ctx.lineCap = 'round';
    for (const { tile, cx, cy, explored, seen } of visible) {
      if (!explored || !(tile.riverEdges ?? 0)) continue;
      const corners = hexCorners(cx, cy, hexSize);
      for (const [direction, delta] of HEX_DIRS.entries()) {
        if (!((tile.riverEdges ?? 0) & (1 << direction))) continue;
        const neighbor = getTile(state, tile.q + delta.q, tile.r + delta.r);
        const neighborKey = neighbor && tileKey(neighbor.q, neighbor.r);
        const neighborSeen = !!(neighborKey && this.tileSeen(human, neighborKey));
        const neighborSharesEdge = !!((neighbor?.riverEdges ?? 0) & (1 << ((direction + 3) % 6)));
        if (direction >= 3 && neighborSharesEdge && neighborKey && this.tileExplored(human, neighborKey)) continue;
        const i = hexCornerIndexForEdge(direction);
        const a = corners[i];
        const b = corners[(i + 1) % 6];
        ctx.strokeStyle = seen || neighborSeen ? 'rgba(105,190,235,0.95)' : 'rgba(87,139,165,0.8)';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
    ctx.lineCap = 'butt';

    // Grid.
    if (this.selection.showGrid) {
      ctx.strokeStyle = 'rgba(0,0,0,0.12)';
      ctx.lineWidth = 1;
      for (const v of visible) {
        if (!v.explored) continue;
        this.hexPath(ctx, v.cx, v.cy, hexSize * 0.98);
        ctx.stroke();
      }
    }

    // Movement and placement overlays sit below units but above terrain.
    if (this.selection.moveTiles.size > 0) {
      for (const v of visible) {
        if (!v.explored) continue;
        const key = tileKey(v.tile.q, v.tile.r);
        if (!this.selection.moveTiles.has(key)) continue;
        this.hexPath(ctx, v.cx, v.cy, hexSize * 0.94);
        ctx.fillStyle = 'rgba(70,140,255,0.40)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(195,232,255,0.95)';
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(v.cx, v.cy, Math.max(1.6, hexSize * 0.055), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(220,242,255,0.85)';
        ctx.fill();
      }
    }

    // Spec Ops paradrop destinations use a separate marker from ordinary movement.
    if (this.selection.paradropTiles.size > 0) {
      for (const v of visible) {
        if (!v.explored || !this.selection.paradropTiles.has(tileKey(v.tile.q, v.tile.r))) continue;
        this.hexPath(ctx, v.cx, v.cy, hexSize * 0.84);
        ctx.fillStyle = 'rgba(70,220,205,0.18)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(110,255,235,0.9)';
        ctx.lineWidth = 2;
        ctx.setLineDash([3, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    if (this.selection.rebaseTiles.size > 0) {
      for (const v of visible) {
        if (!v.explored || !this.selection.rebaseTiles.has(tileKey(v.tile.q, v.tile.r))) continue;
        this.hexPath(ctx, v.cx, v.cy, hexSize * 0.86);
        ctx.fillStyle = 'rgba(80,180,255,0.22)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(120,210,255,0.95)';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
    }

    if (this.selection.patrolTiles.size > 0) {
      for (const v of visible) {
        if (!v.explored || !this.selection.patrolTiles.has(tileKey(v.tile.q, v.tile.r))) continue;
        this.hexPath(ctx, v.cx, v.cy, hexSize * 0.86);
        ctx.fillStyle = 'rgba(255,205,65,0.22)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,220,100,0.95)';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
    }

    // Attack envelope for ranged units sits just above the movement overlay.
    if (this.selection.rangeTiles.size > 0) {
      for (const v of visible) {
        if (!v.explored) continue;
        if (!this.selection.rangeTiles.has(tileKey(v.tile.q, v.tile.r))) continue;
        this.hexPath(ctx, v.cx, v.cy, hexSize * 0.88);
        ctx.fillStyle = 'rgba(255,90,80,0.10)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,120,110,0.40)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Multi-turn destinations: dashed route + flag.
    for (const unit of state.units) {
      if (unit.owner !== human.id || !unit.destination) continue;
      const dest = unit.destination;
      const from = hexToPixel(unit.q, unit.r, BASE_HEX);
      const to = hexToPixel(dest.q, dest.r, BASE_HEX);
      const a = this.worldToScreen(from.x, from.y);
      const b = this.worldToScreen(to.x, to.y);
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = 'rgba(255,225,120,0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.restore();
      ctx.font = `${Math.max(14, hexSize * 0.42)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🚩', b.x, b.y);
    }
    if (this.selection.placementTiles.size > 0) {
      for (const v of visible) {
        const key = tileKey(v.tile.q, v.tile.r);
        if (!v.explored || !this.selection.placementTiles.has(key)) continue;
        this.hexPath(ctx, v.cx, v.cy, hexSize * 0.9);
        ctx.fillStyle = this.selection.buyingTiles ? 'rgba(241,193,85,0.24)' : 'rgba(120,230,140,0.28)';
        ctx.fill();
        ctx.strokeStyle = this.selection.buyingTiles ? '#f4cd72' : 'rgba(150,255,170,0.9)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    if (this.selection.placementInvalidTiles.size > 0) {
      for (const v of visible) {
        const key = tileKey(v.tile.q, v.tile.r);
        if (!v.explored || !this.selection.placementInvalidTiles.has(key)) continue;
        this.hexPath(ctx, v.cx, v.cy, hexSize * 0.9);
        ctx.fillStyle = 'rgba(226, 67, 67, 0.28)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 105, 105, 0.96)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
    }

    // Icons and objects.
    for (const v of visible) {
      if (!v.explored) continue;
      this.drawTileIcons(ctx, v.tile, v.cx, v.cy, hexSize, human, v.seen);
      const placementYields = this.selection.placementYields.get(tileKey(v.tile.q, v.tile.r));
      if (placementYields) this.drawPlacementYieldPreview(ctx, placementYields, v.cx, v.cy, hexSize);
    }

    // Cities and units.
    for (const v of visible) {
      if (!v.explored) continue;
      const city = citiesByTile.get(tileKey(v.tile.q, v.tile.r));
      if (city) this.drawCity(ctx, city, v.cx, v.cy, hexSize, zoom);
    }
    for (const v of visible) {
      if (!v.seen) continue;
      const units = (unitsByTile.get(tileKey(v.tile.q, v.tile.r)) ?? []).filter((u) =>
        state.spectatorViewAll || unitVisibleToCiv(state, u, human.id));
      if (units.length > 0) this.drawUnits(ctx, units, v.cx, v.cy, hexSize, zoom, human);
    }
    // Camps start with a guardian and a scout on the same tile. Draw their
    // marker after units so the outpost remains identifiable underneath them.
    for (const v of visible) {
      if (v.seen && v.tile.barbCamp) this.drawBarbarianCampMarker(ctx, v.cx, v.cy, hexSize);
    }

    // Yield overlay.
    if (this.selection.showYields) {
      for (const v of visible) {
        if (!v.explored) continue;
        this.drawYieldOverlay(ctx, v.tile, v.cx, v.cy, hexSize, human);
      }
    }

    // Attack targets and selection.
    for (const v of visible) {
      if (!v.explored) continue;
      const key = tileKey(v.tile.q, v.tile.r);
      if (this.selection.tileKey === key) {
        this.hexPath(ctx, v.cx, v.cy, hexSize * 0.94);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      if (this.selection.hoverKey === key) {
        this.hexPath(ctx, v.cx, v.cy, hexSize * 0.94);
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      const city = citiesByTile.get(key);
      const unit = unitsByTile.get(key)?.[0];
      const targetCity = city && this.selection.attackCities.has(city.id);
      const targetUnit = unit && this.selection.attackUnits.has(unit.id);
      const targetDistrict = this.selection.attackDistricts.has(key);
      const targetAirPillage = this.selection.airPillageTiles.has(key);
      if (targetCity || targetUnit || targetDistrict || targetAirPillage) {
        this.hexPath(ctx, v.cx, v.cy, hexSize * 0.9);
        ctx.strokeStyle = targetAirPillage ? 'rgba(255,190,60,0.98)' : 'rgba(255,90,80,0.95)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = targetAirPillage ? 'rgba(255,170,40,0.18)' : 'rgba(255,70,60,0.14)';
        ctx.fill();
        const selectedUnit = this.selection.unitId === null ? undefined : state.units.find((candidate) => candidate.id === this.selection.unitId);
        const selectedDef = selectedUnit ? UNIT_BY_ID[selectedUnit.type] : undefined;
        if (selectedDef && ((selectedDef.rangedStrength ?? 0) > 0 || (selectedDef.bombardStrength ?? 0) > 0)) {
          this.drawTargetReticle(ctx, v.cx, v.cy, hexSize);
        }
      }
    }

    ctx.restore();
    this.drawMinimap(human);
  }

  private hexPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number): void {
    const pts = hexCorners(cx, cy, size);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
  }

  private drawTerrain(ctx: CanvasRenderingContext2D, tile: Tile, cx: number, cy: number, size: number, human: Civ, seen: boolean): void {
    const h = hash2(tile.q, tile.r);
    let color = TERRAIN_COLOR[tile.terrain];
    color = shade(color, (h - 0.5) * 10);
    if (tile.terrain === 'mountain') color = shade(color, (h - 0.5) * 16);
    this.hexPath(ctx, cx, cy, size);
    ctx.fillStyle = color;
    ctx.fill();

    if (seen && tile.coastalFlooded) {
      this.hexPath(ctx, cx, cy, size);
      ctx.fillStyle = 'rgba(35,145,205,0.42)';
      ctx.fill();
      this.hexPath(ctx, cx, cy, size);
      ctx.strokeStyle = 'rgba(115,220,255,0.9)';
      ctx.lineWidth = Math.max(1, size * 0.055);
      ctx.stroke();
    }

    // Hills.
    if (tile.hills && tile.terrain !== 'mountain') {
      ctx.strokeStyle = 'rgba(0,0,0,0.18)';
      ctx.lineWidth = Math.max(1, size * 0.045);
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.arc(cx + i * size * 0.22, cy + size * 0.08, size * 0.17, Math.PI * 1.08, Math.PI * 1.92);
        ctx.stroke();
      }
    }

    // Mountains.
    if (tile.terrain === 'mountain') {
      ctx.fillStyle = 'rgba(60,56,50,0.55)';
      ctx.beginPath();
      ctx.moveTo(cx - size * 0.5, cy + size * 0.32);
      ctx.lineTo(cx - size * 0.08, cy - size * 0.38);
      ctx.lineTo(cx + size * 0.26, cy + size * 0.32);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(240,246,250,0.75)';
      ctx.beginPath();
      ctx.moveTo(cx - size * 0.18, cy - size * 0.12);
      ctx.lineTo(cx - size * 0.08, cy - size * 0.38);
      ctx.lineTo(cx + size * 0.04, cy - size * 0.12);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(80,76,68,0.5)';
      ctx.beginPath();
      ctx.moveTo(cx + size * 0.04, cy + size * 0.32);
      ctx.lineTo(cx + size * 0.28, cy - size * 0.2);
      ctx.lineTo(cx + size * 0.5, cy + size * 0.32);
      ctx.closePath();
      ctx.fill();
    }

    // Features (vector where possible).
    if (tile.feature === 'forest' || tile.feature === 'rainforest') {
      const dark = tile.feature === 'rainforest' ? '#1f5a35' : '#245c33';
      const light = tile.feature === 'rainforest' ? '#2e7a45' : '#367a42';
      for (let i = 0; i < 3; i++) {
        const ox = (i - 1) * size * 0.26 + (h - 0.5) * size * 0.08;
        const oy = size * 0.12 + (i % 2) * size * 0.06;
        const r = size * (0.16 + (i % 2) * 0.02);
        ctx.fillStyle = dark;
        ctx.beginPath();
        ctx.moveTo(cx + ox, cy + oy - r * 1.6);
        ctx.lineTo(cx + ox - r * 0.75, cy + oy);
        ctx.lineTo(cx + ox + r * 0.75, cy + oy);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = light;
        ctx.beginPath();
        ctx.moveTo(cx + ox, cy + oy - r * 1.7);
        ctx.lineTo(cx + ox - r * 0.35, cy + oy - r * 0.3);
        ctx.lineTo(cx + ox + r * 0.35, cy + oy - r * 0.3);
        ctx.closePath();
        ctx.fill();
      }
    } else if (tile.feature === 'marsh') {
      ctx.strokeStyle = 'rgba(40,90,70,0.7)';
      ctx.lineWidth = Math.max(1, size * 0.04);
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(cx - size * 0.3, cy + i * size * 0.14);
        ctx.quadraticCurveTo(cx, cy + i * size * 0.14 - size * 0.05, cx + size * 0.3, cy + i * size * 0.14);
        ctx.stroke();
      }
    } else if (tile.feature === 'floodplains') {
      ctx.strokeStyle = 'rgba(90,150,190,0.5)';
      ctx.lineWidth = Math.max(1, size * 0.035);
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(cx - size * 0.32, cy + i * size * 0.16);
        ctx.lineTo(cx + size * 0.32, cy + i * size * 0.16);
        ctx.stroke();
      }
    } else if (tile.feature === 'ice') {
      ctx.fillStyle = 'rgba(235,245,250,0.85)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, size * 0.42, size * 0.3, h * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    } else if (tile.feature === 'volcanicSoil') {
      ctx.fillStyle = 'rgba(65,43,36,0.6)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + size * 0.12, size * 0.34, size * 0.18, h * Math.PI, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(218,104,43,0.8)';
      ctx.beginPath();
      ctx.arc(cx, cy + size * 0.08, size * 0.07, 0, Math.PI * 2);
      ctx.fill();
    } else if (tile.feature === 'geothermalFissure') {
      ctx.strokeStyle = 'rgba(80,38,30,0.9)';
      ctx.lineWidth = Math.max(2, size * 0.07);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - size * 0.24, cy + size * 0.2);
      ctx.lineTo(cx - size * 0.08, cy - size * 0.18);
      ctx.lineTo(cx + size * 0.02, cy + size * 0.12);
      ctx.lineTo(cx + size * 0.2, cy - size * 0.23);
      ctx.stroke();
      ctx.fillStyle = 'rgba(239,130,67,0.82)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + size * 0.03, size * 0.28, size * 0.12, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Resources drawn as vector icons on top of terrain.
    if (tile.resource && isRevealedResource(this.state, human, tile.resource)) {
      const rdef = RESOURCE_BY_ID[tile.resource];
      const icon = resourceIcon(tile.resource);
      const isLux = rdef?.kind === 'luxury';
      const isStrategic = rdef?.kind === 'strategic';
      const isBonus = rdef?.kind === 'bonus';
      const cx2 = cx + size * 0.18;
      const cy2 = cy - size * 0.18;
      ctx.save();
      ctx.fillStyle = isLux ? 'rgba(255,215,80,0.9)' : isStrategic ? 'rgba(180,200,220,0.9)' : isBonus ? 'rgba(180,230,160,0.9)' : 'rgba(220,220,200,0.9)';
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = Math.max(1, size * 0.02);
      ctx.beginPath();
      ctx.arc(cx2, cy2, size * 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (icon.length <= 2) {
        ctx.font = `${Math.max(8, size * 0.22)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#1b1b1b';
        ctx.fillText(icon, cx2, cy2 + size * 0.01);
      } else {
        ctx.font = `bold ${Math.max(7, size * 0.16)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#1b1b1b';
        ctx.fillText(icon.slice(0, 2), cx2, cy2 + size * 0.01);
      }
      ctx.restore();
    }

    // Coast foam.
    if (tile.terrain === 'coast' || tile.terrain === 'lake') {
      const pts = hexCorners(cx, cy, size);
      ctx.strokeStyle = 'rgba(230,250,255,0.35)';
      ctx.lineWidth = Math.max(1, size * 0.035);
      for (let i = 0; i < 6; i++) {
        const delta = HEX_DIRS[i];
        const n = getTile(this.state, tile.q + delta.q, tile.r + delta.r);
        if (n && !isWater(n)) {
          const corner = hexCornerIndexForEdge(i);
          const a = pts[corner];
          const b = pts[(corner + 1) % 6];
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }

    // Borders.
    if (this.selection.showBorders && tile.owner !== undefined) {
      const civ = this.state.civs[tile.owner];
      if (civ) {
        this.hexPath(ctx, cx, cy, size);
        ctx.fillStyle = withAlpha(civ.color, 0.1);
        ctx.fill();
        const pts = hexCorners(cx, cy, size * 0.99);
        ctx.strokeStyle = civ.color;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        for (const [direction, delta] of HEX_DIRS.entries()) {
          const n = getTile(this.state, tile.q + delta.q, tile.r + delta.r);
          if (n && n.owner === tile.owner) continue;
          const i = hexCornerIndexForEdge(direction);
          const a = pts[i];
          const b = pts[(i + 1) % 6];
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }

    // Fog of war: explored but not currently visible.
    if (!seen) {
      this.hexPath(ctx, cx, cy, size);
      ctx.fillStyle = 'rgba(7,13,20,0.44)';
      ctx.fill();
    }
  }

  private drawTileIcons(ctx: CanvasRenderingContext2D, tile: Tile, cx: number, cy: number, size: number, human: Civ, seen: boolean): void {
    const iconSize = Math.max(9, Math.min(24, size * 0.46));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (seen && tile.road) {
      const railroad = tile.roadTier === 'railroad';
      const origin = hexToPixel(tile.q, tile.r, size);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = tile.roadPillaged ? 'rgba(225,85,70,0.55)' : railroad ? 'rgba(42,48,54,0.9)' : 'rgba(190,156,102,0.82)';
      ctx.lineWidth = Math.max(2, size * (railroad ? 0.11 : 0.075));
      if (tile.roadPillaged) ctx.setLineDash([size * 0.12, size * 0.1]);
      for (const neighbor of tileNeighbors(this.state, tile)) {
        if (!neighbor.road) continue;
        const destination = hexToPixel(neighbor.q, neighbor.r, size);
        const dx = (destination.x - origin.x) / 2;
        const dy = (destination.y - origin.y) / 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + dx, cy + dy);
        ctx.stroke();
      }
      ctx.restore();
      if (railroad) {
        ctx.font = `${Math.max(8, size * 0.22)}px serif`;
        ctx.fillText('🚂', cx, cy + size * 0.34);
      }
    }

    if (tile.naturalWonder) {
      const nw = NATURAL_WONDER_BY_ID[tile.naturalWonder];
      const emblem = naturalWonderDisplayIcon(tile.naturalWonder);
      ctx.save();
      ctx.shadowColor = 'rgba(255,230,130,0.9)';
      ctx.shadowBlur = size * 0.35;
      ctx.font = `${iconSize * 1.35}px serif`;
      ctx.fillText(typeof emblem === 'string' ? emblem : emblem.primary, cx, cy - size * 0.05);
      if (typeof emblem !== 'string' && emblem.secondary) {
        ctx.shadowBlur = 0;
        ctx.font = `700 ${Math.max(8, size * 0.25)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fff4cf';
        ctx.strokeStyle = '#30251b';
        ctx.lineWidth = Math.max(2, size * 0.07);
        ctx.strokeText(emblem.secondary, cx + size * 0.3, cy - size * 0.26);
        ctx.fillText(emblem.secondary, cx + size * 0.3, cy - size * 0.26);
        if (emblem.tertiary) {
          ctx.strokeText(emblem.tertiary, cx + size * 0.3, cy + size * 0.05);
          ctx.fillText(emblem.tertiary, cx + size * 0.3, cy + size * 0.05);
        }
      }
      ctx.restore();
      if (size > 24) {
        ctx.font = `600 ${Math.max(8, size * 0.19)}px Inter, system-ui, sans-serif`;
        ctx.fillStyle = 'rgba(255,245,210,0.95)';
        ctx.fillText(nw?.name ?? 'Natural Wonder', cx, cy + size * 0.42);
      }
      return;
    }

    if (tile.wonder) {
      this.drawStructureMarker(ctx, wonderIcon(tile.wonder), cx, cy, size, 'rgba(255,212,133,0.95)');
    } else if (tile.district) {
      this.drawStructureMarker(ctx, DISTRICT_ICON[tile.district.type] ?? '🏙️', cx, cy, size,
        'rgba(200,229,252,0.92)', !tile.district.complete, tile.district.pillaged);
      const activeBuildings = tile.district.buildings.filter((id) => !tile.district?.pillagedBuildings?.includes(id));
      if (activeBuildings.length) this.drawBuildingBadge(ctx, buildingIcon(activeBuildings[0]), activeBuildings.length, cx, cy, size);
    } else if (tile.improvement) {
      this.drawStructureMarker(ctx, improvementIcon(tile.improvement), cx, cy, size,
        'rgba(211,225,182,0.85)', false, tile.improvementPillaged);
    }

    if (tile.goodyHut) {
      ctx.font = `${iconSize * 1.05}px serif`;
      ctx.fillText('🎁', cx, cy + size * 0.06);
    }

    if (seen && tile.antiquitySite && (tile.antiquitySite.kind === 'shipwreck'
      ? human.civics.includes('culturalHeritage')
      : human.civics.includes('naturalHistory'))) {
      ctx.font = `${iconSize * 0.92}px serif`;
      ctx.fillText(tile.antiquitySite.kind === 'shipwreck' ? '⚓' : '🏺', cx - size * 0.23, cy + size * 0.25);
    }

    if (!seen) {
      this.hexPath(ctx, cx, cy, size);
      ctx.fillStyle = 'rgba(7,13,20,0.2)';
      ctx.fill();
    }

    // Terrain art is drawn before development markers. Re-draw the resource
    // as a small corner badge so a district, Wonder, or improvement cannot
    // hide the resource underneath it.
    if (seen && tile.resource && isRevealedResource(this.state, human, tile.resource)) {
      const kind = RESOURCE_BY_ID[tile.resource]?.kind;
      const fill = kind === 'luxury' ? '#ffd750' : kind === 'strategic' ? '#b4c8dc'
        : kind === 'bonus' ? '#b6e69f' : '#e6e2ce';
      const badgeX = cx + size * 0.27;
      const badgeY = cy - size * 0.27;
      const radius = Math.max(5, Math.min(12, size * 0.14));
      const icon = resourceIcon(tile.resource);
      ctx.save();
      ctx.beginPath();
      ctx.arc(badgeX, badgeY, radius, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = 'rgba(8,13,17,0.96)';
      ctx.lineWidth = Math.max(1.5, radius * 0.18);
      ctx.stroke();
      ctx.font = `bold ${Math.max(7, radius * 1.12)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#17202a';
      ctx.fillText(icon.length <= 2 ? icon : icon.slice(0, 2), badgeX, badgeY);
      ctx.restore();
    }
  }

  private drawStructureMarker(
    ctx: CanvasRenderingContext2D, glyph: string, x: number, y: number, size: number,
    border: string, unfinished = false, pillaged = false,
  ): void {
    const radius = Math.max(7, Math.min(37, size * 0.46));
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15,24,30,0.91)';
    ctx.fill();
    ctx.strokeStyle = pillaged ? '#f87969' : border;
    ctx.lineWidth = Math.max(1, radius * 0.1);
    if (unfinished) ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = pillaged || unfinished ? 0.62 : 1;
    ctx.font = `${radius * 1.48}px serif`;
    ctx.fillStyle = '#f6efde';
    ctx.fillText(glyph, x, y);
    if (pillaged) {
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.moveTo(x - radius * 0.58, y + radius * 0.58);
      ctx.lineTo(x + radius * 0.58, y - radius * 0.58);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawBarbarianCampMarker(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
    const radius = Math.max(8, Math.min(16, size * 0.25));
    const bx = x - size * 0.31;
    const by = y + size * 0.29;
    ctx.save();
    ctx.beginPath();
    ctx.arc(bx, by, radius, 0, Math.PI * 2);
    ctx.fillStyle = '#08090b';
    ctx.fill();
    ctx.strokeStyle = '#ff3948';
    ctx.lineWidth = Math.max(1.5, radius * 0.16);
    ctx.stroke();
    ctx.font = `${radius * 1.45}px serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ff6873';
    ctx.fillText('⛺', bx, by + 0.5);
    if (size >= 54) {
      ctx.font = `700 ${Math.max(8, size * 0.15)}px system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fff0f0';
      ctx.shadowColor = '#08090b';
      ctx.shadowBlur = 4;
      ctx.fillText('BARB CAMP', bx + radius + 3, by);
    }
    ctx.restore();
  }

  private drawPlacementYieldPreview(ctx: CanvasRenderingContext2D, yields: Yields, x: number, y: number, size: number): void {
    const entries = (['food', 'production', 'gold', 'science', 'culture', 'faith'] as const)
      .filter((key) => Math.abs(yields[key]) >= 0.5)
      .map((key) => `${yields[key] > 0 ? '+' : ''}${Math.round(yields[key])}${YIELD_ICON[key]}`);
    if (!entries.length) return;
    const fontSize = Math.max(8, Math.min(12, size * 0.23));
    ctx.save();
    ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
    const text = entries.join(' ');
    const width = ctx.measureText(text).width + fontSize * 0.8;
    const height = fontSize * 1.6;
    const left = x - width / 2;
    const top = y - size * 0.66 - height / 2;
    ctx.beginPath();
    ctx.roundRect(left, top, width, height, height * 0.35);
    ctx.fillStyle = 'rgba(13,22,30,0.94)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(245,211,126,0.95)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f5e9c8';
    ctx.fillText(text, x, top + height / 2);
    ctx.restore();
  }

  private drawBuildingBadge(ctx: CanvasRenderingContext2D, glyph: string, count: number, x: number, y: number, size: number): void {
    const radius = Math.max(6, Math.min(13, size * 0.22));
    const bx = x + size * 0.32;
    const by = y + size * 0.31;
    ctx.save();
    ctx.beginPath();
    ctx.arc(bx, by, radius, 0, Math.PI * 2);
    ctx.fillStyle = '#172532';
    ctx.fill();
    ctx.strokeStyle = '#f4cf79';
    ctx.lineWidth = Math.max(1, radius * 0.16);
    ctx.stroke();
    ctx.font = `${radius * 1.35}px serif`;
    ctx.fillStyle = '#fff4d5';
    ctx.fillText(glyph, bx, by);
    if (count > 1) {
      ctx.font = `700 ${Math.max(7, radius * 0.75)}px system-ui`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff';
      ctx.fillText(String(count), bx + radius * 0.72, by - radius * 0.72);
    }
    ctx.restore();
  }

  private drawTargetReticle(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
    const radius = Math.max(7, size * 0.25);
    ctx.save();
    ctx.strokeStyle = '#fff0d1';
    ctx.fillStyle = '#ff665d';
    ctx.lineWidth = Math.max(1.6, size * 0.055);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.moveTo(x - radius * 1.45, y); ctx.lineTo(x - radius * 0.62, y);
    ctx.moveTo(x + radius * 0.62, y); ctx.lineTo(x + radius * 1.45, y);
    ctx.moveTo(x, y - radius * 1.45); ctx.lineTo(x, y - radius * 0.62);
    ctx.moveTo(x, y + radius * 0.62); ctx.lineTo(x, y + radius * 1.45);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1.8, size * 0.06), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawUnitGlyph(ctx: CanvasRenderingContext2D, glyph: string, x: number, y: number, size: number): void {
    if (glyph !== SPEAR_ICON && glyph !== SLINGER_ICON && glyph !== CATAPULT_ICON) {
      ctx.fillText(glyph, x, y);
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
    if (glyph === SLINGER_ICON) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 0.11;
      ctx.strokeStyle = '#d7ad73';
      ctx.beginPath();
      ctx.moveTo(-0.36, 0.43); ctx.lineTo(-0.16, -0.22); ctx.lineTo(0, 0.07);
      ctx.moveTo(0.36, 0.43); ctx.lineTo(0.16, -0.22); ctx.lineTo(0, 0.07);
      ctx.stroke();
      ctx.strokeStyle = '#d9e1e8';
      ctx.beginPath(); ctx.moveTo(-0.16, -0.22); ctx.lineTo(0, -0.02); ctx.lineTo(0.16, -0.22); ctx.stroke();
      ctx.fillStyle = '#edc878'; ctx.beginPath(); ctx.arc(0, -0.27, 0.13, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      return;
    }
    if (glyph === CATAPULT_ICON) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 0.12;
      ctx.strokeStyle = '#d7ad73';
      ctx.beginPath();
      ctx.moveTo(-0.4, 0.3); ctx.lineTo(0.34, 0.3); ctx.lineTo(0.08, -0.12);
      ctx.moveTo(-0.1, 0.3); ctx.lineTo(0.12, -0.3); ctx.lineTo(0.36, -0.42);
      ctx.stroke();
      ctx.fillStyle = '#d9e1e8'; ctx.beginPath(); ctx.arc(0.42, -0.47, 0.12, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      return;
    }
    ctx.lineCap = 'round';
    ctx.lineWidth = 0.11;
    ctx.strokeStyle = '#dfad75';
    ctx.beginPath();
    ctx.moveTo(-0.44, 0.44);
    ctx.lineTo(0.19, -0.19);
    ctx.stroke();
    ctx.fillStyle = '#f3f5df';
    ctx.beginPath();
    ctx.moveTo(0.47, -0.47);
    ctx.lineTo(0.34, -0.16);
    ctx.lineTo(0.18, -0.08);
    ctx.lineTo(0.08, -0.18);
    ctx.lineTo(0.16, -0.34);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawUnitEmblem(ctx: CanvasRenderingContext2D, unitId: string, cls: UnitClass, x: number, y: number, radius: number): void {
    const [primary, ...marks] = unitIconParts(unitId, cls);
    this.drawUnitGlyph(ctx, primary ?? unitIcon(unitId, cls), x, y + 0.5, radius * 1.12);
    for (const [index, mark] of marks.slice(0, 2).entries()) {
      const mx = x + (index === 0 ? -1 : 1) * radius * 0.46;
      const my = y - radius * 0.46;
      const badgeRadius = Math.max(2.6, radius * 0.25);
      ctx.beginPath(); ctx.arc(mx, my, badgeRadius, 0, Math.PI * 2);
      ctx.fillStyle = '#17202a'; ctx.fill();
      ctx.strokeStyle = '#f2dfb2'; ctx.lineWidth = Math.max(0.7, radius * 0.055); ctx.stroke();
      ctx.fillStyle = '#fff4cf'; ctx.font = `${Math.max(5, radius * 0.42)}px serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      this.drawUnitGlyph(ctx, mark, mx, my + 0.2, Math.max(5, radius * 0.46));
    }
  }

  private drawYieldOverlay(ctx: CanvasRenderingContext2D, tile: Tile, cx: number, cy: number, size: number, human: Civ): void {
    const y = tileYields(this.state, tile, human);
    const keys = (['food', 'production', 'gold', 'science', 'culture', 'faith'] as const).filter((k) => y[k] > 0);
    if (keys.length === 0) return;
    const iconSize = Math.max(7, Math.min(13, size * 0.24));
    ctx.font = `${iconSize}px serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(8,14,20,0.55)';
    const w = keys.length * iconSize * 1.2 + 4;
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, cy + size * 0.45, w, iconSize * 1.35, 4);
    ctx.fill();
    keys.forEach((k, i) => {
      ctx.fillStyle = YIELD_COLOR[k];
      ctx.fillText(YIELD_ICON[k], cx - w / 2 + 4 + iconSize * 0.6 + i * iconSize * 1.2, cy + size * 0.45 + iconSize * 0.68);
    });
  }

  private drawCity(ctx: CanvasRenderingContext2D, city: City, cx: number, cy: number, size: number, zoom: number): void {
    const civ = this.state.civs[city.owner];
    const color = civ?.color ?? (city.isFreeCity || city.owner === -2 ? '#777a86' : '#5e6470');
    const r = Math.max(8, size * 0.34);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#f4efe0';
    ctx.fill();
    ctx.lineWidth = Math.max(2, size * 0.06);
    ctx.strokeStyle = color;
    ctx.stroke();

    // Stylized city skyline so the settlement reads clearly at any zoom.
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r - 1, 0, Math.PI * 2);
    ctx.clip();
    const wall = shade(color, -22);
    ctx.fillStyle = wall;
    ctx.fillRect(cx - r * 0.58, cy - r * 0.02, r * 0.28, r * 0.58);
    ctx.fillRect(cx - r * 0.14, cy - r * 0.38, r * 0.34, r * 0.94);
    ctx.fillRect(cx + r * 0.36, cy - r * 0.02, r * 0.24, r * 0.58);
    // Battlements.
    ctx.fillStyle = shade(color, -40);
    for (const [x, w, top] of [
      [cx - r * 0.58, r * 0.28, cy - r * 0.02],
      [cx - r * 0.14, r * 0.34, cy - r * 0.38],
      [cx + r * 0.36, r * 0.24, cy - r * 0.02],
    ] as const) {
      ctx.fillRect(x, top - r * 0.07, w, r * 0.07);
    }
    // Windows.
    ctx.fillStyle = 'rgba(255,244,206,0.95)';
    ctx.fillRect(cx - r * 0.47, cy + r * 0.12, r * 0.07, r * 0.09);
    ctx.fillRect(cx - r * 0.47, cy + r * 0.32, r * 0.07, r * 0.09);
    ctx.fillRect(cx - r * 0.05, cy - r * 0.22, r * 0.07, r * 0.09);
    ctx.fillRect(cx + r * 0.08, cy - r * 0.22, r * 0.07, r * 0.09);
    ctx.fillRect(cx - r * 0.05, cy + r * 0.02, r * 0.07, r * 0.09);
    ctx.fillRect(cx + r * 0.08, cy + r * 0.02, r * 0.07, r * 0.09);
    ctx.fillRect(cx + r * 0.43, cy + r * 0.12, r * 0.06, r * 0.09);
    // Gate.
    ctx.fillStyle = '#3b2a1d';
    ctx.beginPath();
    ctx.arc(cx, cy + r * 0.56, r * 0.1, Math.PI, 0);
    ctx.fill();
    ctx.restore();

    // HP ring.
    const hpFrac = Math.max(0, Math.min(1, city.hp / 200));
    if (hpFrac < 1) {
      ctx.beginPath();
      ctx.arc(cx, cy, r + 2, -Math.PI / 2, -Math.PI / 2 + hpFrac * Math.PI * 2);
      ctx.strokeStyle = hpFrac > 0.5 ? '#7fe08a' : '#ff6b5e';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    if (city.isCapital) {
      ctx.font = `${Math.max(9, size * 0.28)}px serif`;
      ctx.fillText('👑', cx + r * 0.8, cy - r * 0.82);
    }
    ctx.restore();

    if (zoom < 0.46) return;
    const label = `${city.name} ${city.pop}`;
    ctx.font = `600 ${Math.max(9, Math.min(13, size * 0.26))}px Inter, system-ui, sans-serif`;
    const tw = ctx.measureText(label).width;
    const bw = tw + 16;
    const bh = Math.max(16, size * 0.38);
    const bx = cx - bw / 2;
    const by = cy + r + 3;
    ctx.fillStyle = withAlpha(color, 0.92);
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, bh / 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, by + bh / 2 + 0.5);
    if (city.production.length > 0) {
      const item = city.production[0];
      const def = UNIT_BY_ID[item.id];
      const iconText = item.kind === 'unit' ? unitIcon(item.id, def?.class) : item.kind === 'district' ? DISTRICT_ICON[item.id as keyof typeof DISTRICT_ICON] : item.kind === 'wonder' ? wonderIcon(item.id) : item.kind === 'building' ? '🏢' : '🛠️';
      ctx.font = `${Math.max(8, size * 0.22)}px serif`;
      this.drawUnitGlyph(ctx, iconText ?? '⏳', cx, by + bh + Math.max(7, size * 0.16), Math.max(8, size * 0.22));
    }
  }

  private drawUnits(ctx: CanvasRenderingContext2D, units: Unit[], cx: number, cy: number, size: number, zoom: number, human: Civ): void {
    const r = Math.max(7, size * 0.29);
    const spacing = r * 1.55;
    const total = units.length;
    units.forEach((unit, i) => {
      const def = UNIT_BY_ID[unit.type];
      if (!def) return;
      const civ = this.state.civs[unit.owner];
      const ox = total === 1 ? 0 : (i - (total - 1) / 2) * spacing;
      const oy = total === 1 ? 0 : -r * 0.15;
      const x = cx + ox;
      const y = cy + oy;
      const selected = this.selection.unitId === unit.id;
      const barbarian = unit.owner < 0;
      const exhausted = !barbarian && unit.moves <= 0;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      // Keep national units identifiable on the map with their civilization
      // color, while barbarians retain a distinct black-and-red treatment.
      ctx.fillStyle = barbarian ? '#08090b' : exhausted ? '#24282c' : '#101820';
      ctx.fill();
      if (!barbarian && civ?.color) {
        ctx.globalAlpha = exhausted ? 0.28 : 0.48;
        ctx.fillStyle = civ.color;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.lineWidth = selected ? 3 : barbarian ? 2.8 : 2;
      ctx.strokeStyle = selected ? '#ffffff' : (civ?.color ?? '#aa3333');
      if (barbarian) ctx.strokeStyle = '#ff3948';
      ctx.stroke();
      if (selected) {
        ctx.beginPath();
        ctx.arc(x, y, r + 4, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.font = `${r * 1.2}px serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (exhausted) ctx.globalAlpha = 0.58;
      this.drawUnitEmblem(ctx, unit.type, def.class, x, y, r);
      ctx.globalAlpha = 1;
      if (barbarian) {
        const badgeR = Math.max(3.5, r * 0.36);
        const badgeX = x + r * 0.78;
        const badgeY = y - r * 0.72;
        ctx.beginPath(); ctx.arc(badgeX, badgeY, badgeR, 0, Math.PI * 2);
        ctx.fillStyle = '#19191b'; ctx.fill();
        ctx.strokeStyle = '#ff3948'; ctx.lineWidth = 1; ctx.stroke();
        ctx.font = `${badgeR * 1.4}px serif`; ctx.fillStyle = '#ff5965';
        ctx.fillText('☠', badgeX, badgeY + 0.5);
      }
      // HP bar.
      const hpFrac = Math.max(0, Math.min(1, unit.hp / 100));
      if (hpFrac < 0.999) {
        const bw = r * 2;
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(x - r, y + r + 2, bw, 3);
        ctx.fillStyle = hpFrac > 0.5 ? '#7fe08a' : hpFrac > 0.25 ? '#f0c94a' : '#ff6b5e';
        ctx.fillRect(x - r, y + r + 2, bw * hpFrac, 3);
      }
      if (unit.fortified > 0) {
        ctx.font = `${Math.max(7, r * 0.75)}px serif`;
        ctx.fillText('🛡️', x + r * (barbarian ? -0.85 : 0.85), y - r * 0.85);
      }
      if (exhausted && zoom > 0.5) {
        ctx.beginPath();
        ctx.arc(x, y, r + 2.5, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(205,215,223,0.8)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([2.5, 2]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        const markerR = Math.max(3, r * 0.23);
        const markerX = x + r * 0.78;
        const markerY = y + r * 0.78;
        ctx.arc(markerX, markerY, markerR, 0, Math.PI * 2);
        ctx.fillStyle = '#30363b';
        ctx.fill();
        ctx.strokeStyle = '#cdd7df'; ctx.lineWidth = 1; ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(markerX, markerY - markerR * 0.55);
        ctx.lineTo(markerX, markerY);
        ctx.lineTo(markerX + markerR * 0.42, markerY);
        ctx.strokeStyle = '#eaf0f3'; ctx.lineWidth = 1; ctx.stroke();
      }
      ctx.restore();
    });
    void human;
  }
}
