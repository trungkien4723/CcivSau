import type { City, Civ, GameState, Tile, Unit } from '../game/types';
import { tileKey } from '../game/types';
import { hexCorners, hexToPixel, pixelToHex } from '../game/hex';
import { tileMap, getTile, cityAt, unitsAt, isWater, tileNeighbors } from '../game/map';
import { tileYields } from '../game/yields';
import { RESOURCE_BY_ID, FEATURES, NATURAL_WONDER_BY_ID, IMPROVEMENT_BY_ID } from '../game/data/terrain';
import { DISTRICT_BY_ID } from '../game/data/districts';
import { WONDER_BY_ID } from '../game/data/wonders';
import { UNIT_BY_ID } from '../game/data/units';
import { TECH_BY_ID } from '../game/data/techs';
import {
  DISTRICT_ICON, FEATURE_ICON, TERRAIN_COLOR, TERRAIN_NAME, YIELD_COLOR, YIELD_ICON,
  improvementIcon, resourceIcon, unitIcon, wonderIcon,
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
  /** Tiles inside the selected unit's attack envelope. */
  rangeTiles: Set<string>;
  attackUnits: Set<number>;
  attackCities: Set<number>;
  placementTiles: Set<string>;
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
  if (!res.revealTech) return true;
  return civ.techs.includes(res.revealTech);
}

export class MapRenderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  state: GameState;
  camera: Camera = { x: 0, y: 0, zoom: 1 };
  selection: RenderSelection = {
    unitId: null, cityId: null, tileKey: null, hoverKey: null,
    moveTiles: new Set(), rangeTiles: new Set(), attackUnits: new Set(), attackCities: new Set(), placementTiles: new Set(),
    showGrid: true, showYields: false, showBorders: true,
  };
  width = 1;
  height = 1;
  dpr = 1;
  private tileLookup = new Map<string, Tile>();
  private lookupSource: Tile[] | null = null;
  private anim = 0;
  private raf = 0;
  private dirty = true;

  constructor(canvas: HTMLCanvasElement, state: GameState) {
    this.canvas = canvas;
    this.state = state;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D is not available.');
    this.ctx = ctx;
    this.resize();
  }

  setState(state: GameState): void {
    this.state = state;
    this.lookupSource = null;
    this.invalidate();
  }

  invalidate(): void {
    this.dirty = true;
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
    const loop = () => {
      this.anim += 1;
      if (this.dirty || this.anim % 30 === 0) this.draw();
      this.raf = requestAnimationFrame(loop);
    };
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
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
    const visible: { tile: Tile; cx: number; cy: number; explored: boolean; seen: boolean }[] = [];
    for (const tile of state.tiles) {
      const p = hexToPixel(tile.q, tile.r, BASE_HEX);
      const s = this.worldToScreen(p.x, p.y);
      if (s.x < -hexSize * 2 || s.x > this.width + hexSize * 2 || s.y < -hexSize * 2 || s.y > this.height + hexSize * 2) continue;
      const key = tileKey(tile.q, tile.r);
      visible.push({ tile, cx: s.x, cy: s.y, explored: !!human.explored[key], seen: !!human.visible[key] });
    }
    visible.sort((a, b) => a.tile.row - b.tile.row || a.tile.col - b.tile.col);

    // Terrain, features, borders, rivers.
    for (const v of visible) {
      if (!v.explored) {
        this.drawUnknownHex(ctx, v.cx, v.cy, hexSize);
        continue;
      }
      this.drawTerrain(ctx, v.tile, v.cx, v.cy, hexSize, human, v.seen);
    }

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
        if (!this.selection.placementTiles.has(key)) continue;
        this.hexPath(ctx, v.cx, v.cy, hexSize * 0.9);
        ctx.fillStyle = 'rgba(120,230,140,0.28)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(150,255,170,0.9)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    // Icons and objects.
    for (const v of visible) {
      if (!v.explored) continue;
      this.drawTileIcons(ctx, v.tile, v.cx, v.cy, hexSize, human, v.seen);
    }

    // Cities and units.
    for (const v of visible) {
      if (!v.explored) continue;
      const city = cityAt(state, v.tile.q, v.tile.r);
      if (city) this.drawCity(ctx, city, v.cx, v.cy, hexSize, zoom);
    }
    for (const v of visible) {
      if (!v.seen) continue;
      const units = unitsAt(state, v.tile.q, v.tile.r).filter((u) => u.owner === human.id || human.visible[tileKey(u.q, u.r)]);
      if (units.length > 0) this.drawUnits(ctx, units, v.cx, v.cy, hexSize, zoom, human);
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
      const city = cityAt(state, v.tile.q, v.tile.r);
      const unit = unitsAt(state, v.tile.q, v.tile.r)[0];
      const targetCity = city && this.selection.attackCities.has(city.id);
      const targetUnit = unit && this.selection.attackUnits.has(unit.id);
      if (targetCity || targetUnit) {
        this.hexPath(ctx, v.cx, v.cy, hexSize * 0.9);
        ctx.strokeStyle = 'rgba(255,90,80,0.95)';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,70,60,0.14)';
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private hexPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number): void {
    const pts = hexCorners(cx, cy, size);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
  }

  private drawUnknownHex(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number): void {
    const h = hash2(Math.round(cx), Math.round(cy));
    this.hexPath(ctx, cx, cy, size * 0.97);
    ctx.fillStyle = '#0d1a26';
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,160,190,0.055)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Faint clouds over unexplored land.
    ctx.fillStyle = 'rgba(120,155,185,0.022)';
    for (let i = 0; i < 2; i++) {
      const ox = (h * 2 - 1) * size * 0.2 + (i - 0.5) * size * 0.35;
      const oy = (h * 1.7 - 0.85) * size * 0.18 + (i - 0.5) * size * 0.12;
      ctx.beginPath();
      ctx.ellipse(cx + ox, cy + oy, size * 0.24, size * 0.13, h * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawTerrain(ctx: CanvasRenderingContext2D, tile: Tile, cx: number, cy: number, size: number, human: Civ, seen: boolean): void {
    const h = hash2(tile.q, tile.r);
    let color = TERRAIN_COLOR[tile.terrain];
    color = shade(color, (h - 0.5) * 10);
    if (tile.terrain === 'mountain') color = shade(color, (h - 0.5) * 16);
    this.hexPath(ctx, cx, cy, size);
    ctx.fillStyle = color;
    ctx.fill();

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

    // Rivers on edges toward lower ground or water.
    if (tile.river) {
      const pts = hexCorners(cx, cy, size);
      const dirs = [
        { q: 1, r: 0 }, { q: 1, r: -1 }, { q: 0, r: -1 }, { q: -1, r: 0 }, { q: -1, r: 1 }, { q: 0, r: 1 },
      ];
      ctx.strokeStyle = 'rgba(105,190,235,0.95)';
      ctx.lineWidth = Math.max(2, size * 0.08);
      ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const n = getTile(this.state, tile.q + dirs[i].q, tile.r + dirs[i].r);
        const lower = !n || n.elevation < tile.elevation - 0.005 || isWater(n);
        if (!lower) continue;
        const a = pts[i];
        const b = pts[(i + 1) % 6];
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }

    // Coast foam.
    if (tile.terrain === 'coast' || tile.terrain === 'lake') {
      const pts = hexCorners(cx, cy, size);
      ctx.strokeStyle = 'rgba(230,250,255,0.35)';
      ctx.lineWidth = Math.max(1, size * 0.035);
      for (let i = 0; i < 6; i++) {
        const n = getTile(this.state, tile.q + [1, 1, 0, -1, -1, 0][i], tile.r + [0, -1, -1, 0, 1, 1][i]);
        if (n && !isWater(n)) {
          const a = pts[i];
          const b = pts[(i + 1) % 6];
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
        const dirs = [
          { q: 1, r: 0 }, { q: 1, r: -1 }, { q: 0, r: -1 }, { q: -1, r: 0 }, { q: -1, r: 1 }, { q: 0, r: 1 },
        ];
        ctx.strokeStyle = civ.color;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        for (let i = 0; i < 6; i++) {
          const n = getTile(this.state, tile.q + dirs[i].q, tile.r + dirs[i].r);
          if (n && n.owner === tile.owner) continue;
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

    if (tile.naturalWonder) {
      const nw = NATURAL_WONDER_BY_ID[tile.naturalWonder];
      ctx.save();
      ctx.shadowColor = 'rgba(255,230,130,0.9)';
      ctx.shadowBlur = size * 0.35;
      ctx.font = `${iconSize * 1.35}px serif`;
      ctx.fillText(nw?.icon ?? '✨', cx, cy - size * 0.05);
      ctx.restore();
      if (size > 24) {
        ctx.font = `600 ${Math.max(8, size * 0.19)}px Inter, system-ui, sans-serif`;
        ctx.fillStyle = 'rgba(255,245,210,0.95)';
        ctx.fillText(nw?.name ?? 'Natural Wonder', cx, cy + size * 0.42);
      }
      return;
    }

    if (tile.wonder) {
      const w = WONDER_BY_ID[tile.wonder];
      ctx.font = `${iconSize * 1.15}px serif`;
      ctx.fillText(wonderIcon(tile.wonder), cx, cy - size * 0.02);
      return;
    }

    if (tile.district) {
      const d = DISTRICT_BY_ID[tile.district.type];
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.34, 0, Math.PI * 2);
      ctx.fillStyle = tile.district.complete ? 'rgba(20,28,38,0.55)' : 'rgba(20,28,38,0.28)';
      ctx.fill();
      ctx.strokeStyle = tile.district.complete ? 'rgba(240,230,190,0.7)' : 'rgba(240,230,190,0.35)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash(tile.district.complete ? [] : [3, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = `${iconSize}px serif`;
      ctx.fillText(DISTRICT_ICON[tile.district.type] ?? '🏙️', cx, cy);
      if (!tile.district.complete) {
        ctx.font = `700 ${Math.max(7, size * 0.17)}px Inter, sans-serif`;
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.fillText('…', cx, cy + size * 0.4);
      }
      void d;
      return;
    }

    if (tile.improvement) {
      ctx.font = `${iconSize * 0.82}px serif`;
      ctx.globalAlpha = tile.improvementPillaged ? 0.45 : 0.95;
      ctx.fillText(improvementIcon(tile.improvement), cx - size * 0.34, cy + size * 0.3);
      ctx.globalAlpha = 1;
      if (tile.improvementPillaged) {
        ctx.strokeStyle = 'rgba(255,80,70,0.9)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - size * 0.48, cy + size * 0.44);
        ctx.lineTo(cx - size * 0.2, cy + size * 0.16);
        ctx.stroke();
      }
    }

    if (tile.resource && isRevealedResource(this.state, human, tile.resource)) {
      ctx.font = `${iconSize * 0.86}px serif`;
      ctx.fillText(resourceIcon(tile.resource), cx + size * 0.28, cy - size * 0.28);
    }

    if (tile.goodyHut) {
      ctx.font = `${iconSize * 1.05}px serif`;
      ctx.fillText('🎁', cx, cy + size * 0.06);
    } else if (tile.barbCamp) {
      ctx.font = `${iconSize * 1.05}px serif`;
      ctx.fillText('🏴‍☠️', cx, cy + size * 0.06);
    }

    if (!seen) {
      this.hexPath(ctx, cx, cy, size);
      ctx.fillStyle = 'rgba(7,13,20,0.2)';
      ctx.fill();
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
    if (!civ) return;
    const r = Math.max(8, size * 0.34);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#f4efe0';
    ctx.fill();
    ctx.lineWidth = Math.max(2, size * 0.06);
    ctx.strokeStyle = civ.color;
    ctx.stroke();

    // Stylized city skyline so the settlement reads clearly at any zoom.
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r - 1, 0, Math.PI * 2);
    ctx.clip();
    const wall = shade(civ.color, -22);
    ctx.fillStyle = wall;
    ctx.fillRect(cx - r * 0.58, cy - r * 0.02, r * 0.28, r * 0.58);
    ctx.fillRect(cx - r * 0.14, cy - r * 0.38, r * 0.34, r * 0.94);
    ctx.fillRect(cx + r * 0.36, cy - r * 0.02, r * 0.24, r * 0.58);
    // Battlements.
    ctx.fillStyle = shade(civ.color, -40);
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
    ctx.fillStyle = withAlpha(civ.color, 0.92);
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
      ctx.fillText(iconText ?? '⏳', cx, by + bh + Math.max(7, size * 0.16));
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
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = unit.owner === -1 ? '#2a1c1c' : '#1b2430';
      ctx.fill();
      ctx.lineWidth = selected ? 3 : 2;
      ctx.strokeStyle = selected ? '#ffffff' : (civ?.color ?? '#aa3333');
      if (unit.owner === -1) ctx.strokeStyle = '#b23b35';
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
      ctx.fillText(unitIcon(unit.type, def.class), x, y + 0.5);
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
        ctx.fillText('🛡️', x + r * 0.85, y - r * 0.85);
      }
      if (unit.owner !== -1 && unit.moves <= 0 && zoom > 0.5) {
        ctx.beginPath();
        ctx.arc(x + r * 0.8, y + r * 0.8, Math.max(2, r * 0.15), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.fill();
      }
      ctx.restore();
    });
    void human;
  }
}
