import type { City, Civ, GameState, Tile, Unit } from '../game/types';
import { tileKey } from '../game/types';
import { hexToPixel, hexDistance } from '../game/hex';
import { MapRenderer } from './render';
import { bar, button, clear, el, fmt, icon, modal, span, toast } from './dom';
import {
  civName, civLeader, openCityListPanel, openCityPanel, openCivicsPanel, openDiplomacyPanel,
  openGovernmentPanel, openGreatPeoplePanel, openNotificationsPanel, openRankingsPanel,
  openReligionPanel, openResearchPanel, openSavePanel,
} from './panels';
import {
  attackCityAction, attackUnitAction, buildImprovementAction, disbandAction, endTurnAction,
  establishTradeRouteAction, fortifyAction, foundCityAction, moveUnitAction, promoteAction,
  greetAction, openBordersAction, tradeAgreementAction,
  setCityProductionAction, setCivicAction, setResearchAction, spreadReligionAction,
  unitActionView,
} from '../game/actions';
import {
  availablePromotions, movementTiles, validImprovementsForTile, unitIsCivilian,
} from '../game/units';
import { attackRange, attackTargets, combatPrediction } from '../game/combat';
import {
  canFoundCity, districtPlacementValid, productionCost, queueItem, wonderPlacementValid,
} from '../game/cities';
import { cityStats, civYields, tileYields } from '../game/yields';
import { availableTechs, availableCivics, researchPercent, civicPercent, techCost, civicCost } from '../game/research';
import {
  cityAt, getCity, getCiv, getTile, tileDistance, unitsAt, findPath, findPathToAdjacent, computeVisibility, hasTech,
  reachableTiles, tileMovementCost,
} from '../game/map';
import { moveAlongPath } from '../game/units';
import { UNIT_BY_ID, PROMOTION_BY_ID } from '../game/data/units';
import { BUILDING_BY_ID } from '../game/data/buildings';
import { DISTRICT_BY_ID } from '../game/data/districts';
import { WONDER_BY_ID } from '../game/data/wonders';
import { PROJECT_BY_ID } from '../game/data/projects';
import { RESOURCE_BY_ID, IMPROVEMENT_BY_ID, IMPROVEMENTS } from '../game/data/terrain';
import { CIV_BY_ID } from '../game/data/civs';
import { CIVIC_BY_ID } from '../game/data/civics';
import { CITY_STATE_BY_ID } from '../game/data/cityStates';
import { relationshipSummary, meetVisibleCivs } from '../game/diplomacy';
import { TECH_BY_ID } from '../game/data/techs';
import { autosave } from '../game/save';
import { victoryName } from '../game/victory';
import {
  DISTRICT_ICON, YIELD_COLOR, YIELD_ICON, buildingIcon, improvementIcon, projectIcon,
  resourceIcon, unitIcon, wonderIcon, eraLabel, AGE_ICON, ERA_ICON,
} from './icons';

export type PanelKind =
  | 'research' | 'civics' | 'government' | 'religion' | 'greatPeople'
  | 'diplomacy' | 'rankings' | 'notifications' | 'save' | 'cities';

function civDisplayNameFor(civ: Civ): string {
  if (civ.isCityState) return CITY_STATE_BY_ID[civ.civ]?.name ?? civ.civ;
  return CIV_BY_ID[civ.civ]?.name ?? civ.civ;
}

function civLeaderIcon(civ: Civ): string {
  return CIV_BY_ID[civ.civ]?.adjective?.charAt(0)?.toUpperCase() ?? '👑';
}

function relationshipSummaryText(state: GameState, civ: Civ, other: Civ): string {
  const d = civ.diplomacy[other.id];
  if (!d?.met) return 'Unmet';
  return relationshipSummary(state, civ, other.id);
}

export interface Placement {
  kind: 'district' | 'wonder';
  id: string;
  cityId: number;
}

export class GameApp {
  state: GameState;
  renderer!: MapRenderer;
  root: HTMLElement;
  onExit: (() => void) | null = null;

  selectedUnitId: number | null = null;
  selectedCityId: number | null = null;
  selectedTileKey: string | null = null;
  hoverKey: string | null = null;
  placement: Placement | null = null;

  pendingMove: { unitId: number; q: number; r: number } | null = null;
  /** Open city/unit chooser anchored on a tile. */
  tileChoice: { q: number; r: number } | null = null;

  showGrid = true;
  showYields = false;
  showBorders = true;

  private canvas!: HTMLCanvasElement;
  private topbar!: HTMLElement;
  private toolbar!: HTMLElement;
  private unitPanel!: HTMLElement;
  private cityPanel!: HTMLElement;
  private tilePanel!: HTMLElement;
  private tileActions!: HTMLElement;
  private placementBanner!: HTMLElement;
  private busyOverlay!: HTMLElement;
  private busy = false;
  private lastNotificationId = 0;
  private unread = 0;
  private pointers = new Map<number, { x: number; y: number }>();
  private pointerStart: { x: number; y: number; camX: number; camY: number } | null = null;
  private dragging = false;
  private pinchStart: { dist: number; zoom: number } | null = null;
  private keyHandler = (ev: KeyboardEvent) => this.onKey(ev);

  constructor(state: GameState) {
    this.state = state;
    this.root = document.getElementById('app') ?? document.body;
  }

  get human() {
    return getCiv(this.state, this.state.humanCiv)!;
  }

  mount(): void {
    this.root.innerHTML = '';
    const screen = el('div', { className: 'game-screen' });
    this.topbar = el('header', { className: 'topbar' });
    const mapWrap = el('div', { className: 'map-wrap' });
    this.canvas = el('canvas', { className: 'map-canvas' });
    this.unitPanel = el('div', { className: 'unit-panel panel hidden' });
    this.cityPanel = el('div', { className: 'city-panel panel hidden' });
    this.tilePanel = el('div', { className: 'tile-panel panel hidden' });
    this.tileActions = el('div', { className: 'tile-actions hidden' });
    this.placementBanner = el('div', { className: 'placement-banner hidden' });
    this.toolbar = el('nav', { className: 'toolbar' });
    this.busyOverlay = el('div', { className: 'busy-overlay hidden' },
      el('div', { className: 'spinner' }),
      el('div', { className: 'busy-text', text: 'The world moves…' }),
    );
    mapWrap.append(this.canvas, this.toolbar, this.unitPanel, this.cityPanel, this.tilePanel, this.tileActions, this.placementBanner, this.busyOverlay);
    screen.append(this.topbar, mapWrap);
    this.root.append(screen);

    this.renderer = new MapRenderer(this.canvas, this.state);
    this.renderer.selection.showGrid = this.showGrid;
    this.renderer.selection.showYields = this.showYields;
    this.renderer.selection.showBorders = this.showBorders;
    this.renderer.start();

    (window as unknown as { __civsau?: GameApp }).__civsau = this;

    this.bindCanvas();
    this.bindResize();
    window.addEventListener('keydown', this.keyHandler);

    // Show the welcome messages once.
    const welcome = this.state.notifications.filter((n) => n.civ === this.state.humanCiv);
    for (const n of welcome.slice(-2)) toast(n.text, n.type, 5000);
    this.lastNotificationId = welcome.reduce((max, n) => Math.max(max, n.id), 0);

    this.refresh();
    this.focusInitial();
    autosave(this.state);
    this.showPendingGreetings();
  }

  unmount(): void {
    this.renderer?.stop();
    window.removeEventListener('keydown', this.keyHandler);
    this.root.innerHTML = '';
  }

  replaceState(state: GameState): void {
    this.state = state;
    this.selectedUnitId = null;
    this.selectedCityId = null;
    this.selectedTileKey = null;
    this.placement = null;
    this.renderer.setState(state);
    this.lastNotificationId = state.notifications.filter((n) => n.civ === state.humanCiv).reduce((max, n) => Math.max(max, n.id), 0);
    this.unread = 0;
    this.refresh();
    this.focusInitial();
  }

  exitToMenu(): void {
    this.renderer?.stop();
    window.removeEventListener('keydown', this.keyHandler);
    this.onExit?.();
  }

  // -------------------------------------------------------------------------
  // Camera & input
  // -------------------------------------------------------------------------

  focusInitial(): void {
    const human = this.human;
    const capital = this.state.cities.find((c) => c.owner === human.id && c.isCapital) ?? this.state.cities.find((c) => c.owner === human.id);
    if (capital) {
      this.renderer.centerOn(capital.q, capital.r, window.innerWidth < 700 ? 0.85 : 1);
      return;
    }
    const unit = this.state.units.find((u) => u.owner === human.id && u.type === 'settler') ?? this.state.units.find((u) => u.owner === human.id);
    if (unit) {
      this.renderer.centerOn(unit.q, unit.r, window.innerWidth < 700 ? 0.9 : 1.1);
      return;
    }
    this.renderer.centerOn(0, 0, 0.8);
  }

  focus(q: number, r: number, force = false): void {
    if (!force) {
      // Keep the camera still when the tile is already comfortably on screen.
      const p = hexToPixel(q, r, 38);
      const s = this.renderer.worldToScreen(p.x, p.y);
      const pad = 90;
      if (s.x > pad && s.x < this.renderer.width - pad && s.y > pad && s.y < this.renderer.height - pad) return;
    }
    this.renderer.centerOn(q, r);
    this.renderer.invalidate();
  }

  private bindResize(): void {
    window.addEventListener('resize', () => {
      this.renderer.resize();
      this.renderer.invalidate();
    });
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => {
        this.renderer.resize();
        this.renderer.invalidate();
      });
      ro.observe(this.canvas.parentElement ?? this.canvas);
    }
  }

  private bindCanvas(): void {
    const c = this.canvas;
    c.addEventListener('contextmenu', (ev) => ev.preventDefault());
    c.addEventListener('pointerdown', (ev) => {
      try { c.setPointerCapture(ev.pointerId); } catch {}
      this.pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (this.pointers.size === 1) {
        const rect = c.getBoundingClientRect();
        this.pointerStart = {
          x: ev.clientX - rect.left, y: ev.clientY - rect.top,
          camX: this.renderer.camera.x, camY: this.renderer.camera.y,
        };
        this.dragging = false;
      } else if (this.pointers.size === 2) {
        const pts = [...this.pointers.values()];
        this.pinchStart = {
          dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
          zoom: this.renderer.camera.zoom,
        };
        this.pointerStart = null;
      }
    });
    c.addEventListener('pointermove', (ev) => {
      const rect = c.getBoundingClientRect();
      const sx = ev.clientX - rect.left;
      const sy = ev.clientY - rect.top;
      if (this.pointers.has(ev.pointerId)) this.pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (this.pointers.size === 2 && this.pinchStart) {
        const pts = [...this.pointers.values()];
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const ratio = dist / Math.max(1, this.pinchStart.dist);
        this.renderer.camera.zoom = Math.max(0.3, Math.min(2.2, this.pinchStart.zoom * ratio));
        this.renderer.invalidate();
        this.positionTileActions();
        return;
      }
      if (this.pointerStart && this.pointers.size === 1) {
        const dx = sx - this.pointerStart.x;
        const dy = sy - this.pointerStart.y;
        if (!this.dragging && Math.hypot(dx, dy) > 5) this.dragging = true;
        if (this.dragging) {
          this.renderer.camera.x = this.pointerStart.camX - dx / this.renderer.camera.zoom;
          this.renderer.camera.y = this.pointerStart.camY - dy / this.renderer.camera.zoom;
          this.renderer.invalidate();
          this.positionTileActions();
        }
      }
      const tile = this.renderer.tileAtScreen(sx, sy);
      const key = tile ? tileKey(tile.q, tile.r) : null;
      if (key !== this.hoverKey) {
        this.hoverKey = key;
        this.renderer.selection.hoverKey = key;
        this.renderer.invalidate();
      }
    });
    const finish = (ev: PointerEvent) => {
      const rect = c.getBoundingClientRect();
      const sx = ev.clientX - rect.left;
      const sy = ev.clientY - rect.top;
      this.pointers.delete(ev.pointerId);
      if (this.pointers.size < 2) this.pinchStart = null;
      if (this.pointers.size === 0) {
        const wasDragging = this.dragging;
        this.pointerStart = null;
        this.dragging = false;
        if (!wasDragging && ev.type === 'pointerup') {
          const tile = this.renderer.tileAtScreen(sx, sy);
          if (tile) this.handleTileTap(tile);
        }
      }
    };
    c.addEventListener('pointerup', finish);
    c.addEventListener('pointercancel', finish);
    c.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      const rect = c.getBoundingClientRect();
      const sx = ev.clientX - rect.left;
      const sy = ev.clientY - rect.top;
      const before = this.renderer.screenToWorld(sx, sy);
      const factor = ev.deltaY < 0 ? 1.12 : 1 / 1.12;
      this.renderer.camera.zoom = Math.max(0.3, Math.min(2.2, this.renderer.camera.zoom * factor));
      const after = this.renderer.screenToWorld(sx, sy);
      this.renderer.camera.x += before.x - after.x;
      this.renderer.camera.y += before.y - after.y;
      this.renderer.invalidate();
      this.positionTileActions();
    }, { passive: false });
  }

  private onKey(ev: KeyboardEvent): void {
    const target = ev.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) return;
    if (document.querySelector('.modal-backdrop')) {
      if (ev.key === 'Escape') {
        const close = document.querySelector('.modal-close') as HTMLElement | null;
        close?.click();
      }
      return;
    }
    if (ev.key === 'Escape') {
      if (this.placement) { this.cancelPlacement(); return; }
      this.clearSelection();
    } else if (ev.key === ' ' || ev.key === 'Enter') {
      ev.preventDefault();
      this.endTurn();
    } else if (ev.key === 'u' || ev.key === 'U') {
      this.selectNextUnit();
    } else if (ev.key === '+' || ev.key === '=') {
      this.renderer.camera.zoom = Math.min(2.2, this.renderer.camera.zoom * 1.15);
      this.renderer.invalidate();
    } else if (ev.key === '-') {
      this.renderer.camera.zoom = Math.max(0.3, this.renderer.camera.zoom / 1.15);
      this.renderer.invalidate();
    } else if (ev.key === 'r' || ev.key === 'R') {
      this.openPanel('research');
    } else if (ev.key === 'c' || ev.key === 'C') {
      this.openPanel('civics');
    }
  }

  // -------------------------------------------------------------------------
  // Selection
  // -------------------------------------------------------------------------

  clearSelection(): void {
    this.selectedUnitId = null;
    this.selectedCityId = null;
    this.selectedTileKey = null;
    this.placement = null;
    this.pendingMove = null;
    this.tileChoice = null;
    this.updateOverlays();
    this.refresh();
  }

  /** Deselect the current unit without advancing to another unit. */
  private deselectUnit(): void {
    const unit = this.selectedUnitId === null
      ? undefined
      : this.state.units.find((u) => u.id === this.selectedUnitId);
    this.selectedUnitId = null;
    this.selectedCityId = null;
    if (unit) this.selectedTileKey = tileKey(unit.q, unit.r);
    this.pendingMove = null;
    this.tileChoice = null;
    this.updateOverlays();
    this.refresh();
  }

  selectUnit(unitId: number): void {
    const unit = this.state.units.find((u) => u.id === unitId && u.owner === this.state.humanCiv);
    if (!unit) return;
    // If the flagged destination is already reachable this turn, drop the march order.
    if (unit.destination && unit.moves > 0) {
      const reach = reachableTiles(this.state, unit);
      if (reach.has(tileKey(unit.destination.q, unit.destination.r))) {
        unit.destination = undefined;
      }
    }
    this.selectedUnitId = unitId;
    this.selectedCityId = null;
    this.selectedTileKey = tileKey(unit.q, unit.r);
    this.updateOverlays();
    this.refresh();
  }

  selectCity(cityId: number): void {
    const city = getCity(this.state, cityId);
    if (!city) return;
    this.selectedCityId = cityId;
    this.selectedUnitId = null;
    this.selectedTileKey = tileKey(city.q, city.r);
    this.updateOverlays();
    this.refresh();
  }

  selectTile(tile: Tile): void {
    this.selectedUnitId = null;
    this.selectedCityId = null;
    this.selectedTileKey = tileKey(tile.q, tile.r);
    this.updateOverlays();
    this.refresh();
  }

  /** Units that can still act this turn and have not already been moved/acted. */
  movableUnits(): Unit[] {
    return this.state.units
      .filter((u) => u.owner === this.state.humanCiv && u.moves > 0 && !u.movedThisTurn)
      .sort((a, b) => a.id - b.id);
  }

  selectNextUnit(): void {
    const units = this.movableUnits();
    if (units.length === 0) {
      const idle = this.state.units.some((u) => u.owner === this.state.humanCiv && u.moves > 0);
      toast(idle ? 'All remaining units have already acted this turn.' : 'All units have moved. End your turn when ready.', 'info');
      return;
    }
    // Always advance to a different unit; never silently reselect the current one.
    const others = units.filter((u) => u.id !== this.selectedUnitId);
    if (others.length === 0) {
      if (units[0].id === this.selectedUnitId) {
        toast('This is the only unit that can still act. Move it or press End Turn.', 'info');
        return;
      }
      const only = units[0];
      this.selectUnit(only.id);
      this.focus(only.q, only.r);
      return;
    }
    const next = others[0];
    this.selectUnit(next.id);
    this.focus(next.q, next.r, true);
  }

  private updateOverlays(): void {
    const unit = this.selectedUnitId !== null ? this.state.units.find((u) => u.id === this.selectedUnitId) : undefined;
    const sel = this.renderer.selection;
    sel.unitId = this.selectedUnitId;
    sel.cityId = this.selectedCityId;
    sel.tileKey = this.selectedTileKey;
    sel.hoverKey = this.hoverKey;
    sel.moveTiles = new Set();
    sel.rangeTiles = new Set();
    sel.attackUnits = new Set();
    sel.attackCities = new Set();
    sel.placementTiles = new Set();
    if (unit && unit.moves > 0) {
      sel.moveTiles = movementTiles(this.state, unit);
    }
    if (unit) {
      // Attack envelope: every tile the selected unit could shoot into right now.
      const human = this.human;
      const from = getTile(this.state, unit.q, unit.r);
      const range = attackRange(unit);
      if (from && range > 0) {
        for (let dq = -range; dq <= range; dq++) {
          for (let dr = -range; dr <= range; dr++) {
            if (dq === 0 && dr === 0) continue;
            if (hexDistance(0, 0, dq, dr) > range) continue;
            const t = getTile(this.state, from.q + dq, from.r + dr);
            if (!t || !human.explored[tileKey(t.q, t.r)]) continue;
            sel.rangeTiles.add(tileKey(t.q, t.r));
          }
        }
      }
      const targets = attackTargets(this.state, unit);
      for (const u of targets.units) sel.attackUnits.add(u.id);
      for (const c of targets.cities) sel.attackCities.add(c.id);
    }
    if (this.placement) {
      const city = getCity(this.state, this.placement.cityId);
      if (city) {
        for (const t of this.state.tiles) {
          const ok = this.placement.kind === 'district'
            ? districtPlacementValid(this.state, city, t, this.placement.id as never)
            : wonderPlacementValid(this.state, city, t, WONDER_BY_ID[this.placement.id]);
          if (ok) sel.placementTiles.add(tileKey(t.q, t.r));
        }
      }
    }
    this.renderer.invalidate();
  }

  // -------------------------------------------------------------------------
  // Tile interaction
  // -------------------------------------------------------------------------

  private handleTileTap(tile: Tile): void {
    if (this.busy) return;
    if (this.placement) {
      this.tryPlace(tile);
      return;
    }
    const human = this.human;
    const selected = this.selectedUnitId !== null ? this.state.units.find((u) => u.id === this.selectedUnitId) : undefined;
    const cityHere = cityAt(this.state, tile.q, tile.r);
    const unitsHere = unitsAt(this.state, tile.q, tile.r).filter((u) => u.owner === human.id || human.visible[tileKey(u.q, u.r)]);

    if (selected && selected.hp > 0) {
      const distToTile = tileDistance(getTile(this.state, selected.q, selected.r)!, tile);
      const enemyHere = unitsHere.find((u) => u.owner !== human.id);
      const enemyCity = cityHere && cityHere.owner !== human.id ? cityHere : undefined;

      // Attack enemy unit/city if present (regardless of own units on tile).
      if (enemyHere) {
        this.approachAndAttack(selected, enemyHere);
        return;
      }
      if (enemyCity) {
        this.approachAndAttack(selected, enemyCity);
        return;
      }

      // Clicking the tile the unit stands on: stacked units first, then city/unit choice.
      if (distToTile === 0) {
        const stack = unitsHere.filter((u) => u.owner === human.id);
        const ownCity = cityHere && cityHere.owner === human.id ? cityHere : undefined;
        if (stack.length > 1 || (stack.length >= 1 && ownCity)) {
          this.pendingMove = null;
          this.tileChoice = { q: tile.q, r: tile.r };
          this.selectedTileKey = tileKey(tile.q, tile.r);
          this.updateOverlays();
          this.refresh();
          return;
        }
        if (ownCity) { this.selectCity(ownCity.id); return; }
        if (stack.length === 1) {
          // Keep the unit selected so its movement range stays visible.
          if (this.selectedUnitId !== stack[0].id) this.selectUnit(stack[0].id);
          else this.refresh();
          return;
        }
        this.selectTile(tile);
        return;
      }

      // Otherwise offer a choice on the clicked tile: move (or queue a march) or pick a unit.
      this.tileChoice = null;
      this.pendingMove = { unitId: selected.id, q: tile.q, r: tile.r };
      this.selectedTileKey = tileKey(tile.q, tile.r);
      this.updateOverlays();
      this.refresh();
      return;
    }

    // No unit selected: select a city, unit, or tile.
    if (cityHere) {
      this.selectCity(cityHere.id);
      return;
    }
    const ownUnit = unitsHere.find((u) => u.owner === human.id);
    if (ownUnit) {
      this.selectUnit(ownUnit.id);
      return;
    }
    this.selectTile(tile);
  }

  private approachAndAttack(unit: Unit, target: Unit | City): void {
    const tile = getTile(this.state, unit.q, unit.r);
    const targetTile = getTile(this.state, target.q, target.r);
    if (!tile || !targetTile) return;
    const def = UNIT_BY_ID[unit.type];
    if (!def) return;
    const range = def.rangedStrength ? (def.range ?? 2) : 1;
    let dist = tileDistance(tile, targetTile);
    if (dist > range && unit.moves > 0) {
      const path = def.rangedStrength
        ? findPath(this.state, unit, target.q, target.r, {})
        : findPathToAdjacent(this.state, unit, target.q, target.r, {});
      if (path && path.tiles.length > 0) {
        moveAlongPath(this.state, unit, path.tiles);
        const newTile = getTile(this.state, unit.q, unit.r);
        if (newTile) dist = tileDistance(newTile, targetTile);
      }
    }
    if (dist > range) {
      toast('Move closer to attack that target.', 'info');
      this.updateOverlays();
      this.refresh();
      return;
    }
    if (unit.moves <= 0 || unit.hasAttacked) {
      toast('The unit reached its position but cannot attack again this turn.', 'info');
      this.updateOverlays();
      this.refresh();
      return;
    }
    this.confirmAttack(unit, target);
  }

  private confirmAttack(unit: Unit, target: Unit | City): void {
    const prediction = combatPrediction(this.state, unit, target);
    const isCity = 'pop' in target;
    const targetName = isCity ? target.name : UNIT_BY_ID[target.type]?.name ?? target.type;
    const attackerHpAfter = Math.max(0, unit.hp - Math.min(unit.hp, prediction.estimatedRetaliation));
    const defenderHp = isCity ? target.hp : target.hp;
    const defenderDamage = isCity ? prediction.estimatedCityDamage : Math.min(target.hp, prediction.estimatedDamage);
    const defenderHpAfter = Math.max(0, defenderHp - defenderDamage);
    const wallLine = isCity && target.wallHp > 0
      ? `Walls: ${Math.round(target.wallHp)} → ${Math.max(0, Math.round(target.wallHp - prediction.estimatedWallDamage))} HP (about ${prediction.estimatedWallDamage} damage)`
      : null;
    const targetClass = !isCity ? UNIT_BY_ID[target.type]?.class : undefined;
    const capturedCivilian = targetClass === 'settler' || targetClass === 'builder' || targetClass === 'trader' || targetClass === 'missionary';
    const estimate = modal(`Confirm attack: ${targetName}`, { className: 'combat-confirm-modal' });
    estimate.body.append(
      el('div', { className: 'combat-preview' },
        el('div', { className: 'combat-preview-row' },
          el('strong', { text: `${UNIT_BY_ID[unit.type]?.name ?? unit.type} · ${Math.round(unit.hp)} HP` }),
          el('span', { text: `Estimated after: ${Math.round(attackerHpAfter)} HP${prediction.estimatedRetaliation ? ` (−${prediction.estimatedRetaliation})` : ''}` }),
        ),
        el('div', { className: 'combat-preview-row' },
          el('strong', { text: `${targetName} · ${Math.round(defenderHp)} HP` }),
          el('span', { text: capturedCivilian
            ? 'Will be captured if the melee attack succeeds.'
            : `Estimated after: ${Math.round(defenderHpAfter)} HP${defenderDamage ? ` (−${defenderDamage})` : ''}` }),
        ),
        wallLine ? el('div', { className: 'combat-preview-row' }, el('strong', { text: 'City walls' }), el('span', { text: wallLine })) : null,
        el('p', { className: 'small muted', text: `Estimated combat strength: ${prediction.attackStrength} vs ${prediction.defenseStrength}. Damage is randomized, so actual remaining HP may differ.` }),
      ),
      el('div', { className: 'modal-actions' },
        button('Cancel', 'btn btn-ghost', () => estimate.close()),
        button('⚔️ Attack', 'btn btn-danger', () => {
          estimate.close();
          const result = isCity
            ? attackCityAction(this.state, unit.id, target.id)
            : attackUnitAction(this.state, unit.id, target.id);
          if (!result.ok) toast(result.reason ?? 'Cannot attack that target.', 'bad');
          this.selectedTileKey = tileKey(unit.q, unit.r);
          this.updateOverlays();
          this.refresh();
        }),
      ),
    );
  }

  // -------------------------------------------------------------------------
  // Placement
  // -------------------------------------------------------------------------

  enterPlacement(p: Placement): void {
    this.placement = p;
    this.selectedCityId = p.cityId;
    this.selectedUnitId = null;
    this.updateOverlays();
    this.refresh();
    toast(`Choose a tile for ${p.kind === 'district' ? DISTRICT_BY_ID[p.id as keyof typeof DISTRICT_BY_ID]?.name ?? p.id : WONDER_BY_ID[p.id]?.name ?? p.id}.`, 'info');
  }

  cancelPlacement(): void {
    this.placement = null;
    this.updateOverlays();
    this.refresh();
  }

  private tryPlace(tile: Tile): void {
    if (!this.placement) return;
    const city = getCity(this.state, this.placement.cityId);
    if (!city) { this.cancelPlacement(); return; }
    const ok = this.placement.kind === 'district'
      ? districtPlacementValid(this.state, city, tile, this.placement.id as never)
      : wonderPlacementValid(this.state, city, tile, WONDER_BY_ID[this.placement.id]);
    if (!ok) {
      toast('That tile is not valid for this placement.', 'bad');
      return;
    }
    const item = {
      kind: this.placement.kind,
      id: this.placement.id,
      q: tile.q,
      r: tile.r,
      progress: 0,
    } as const;
    const queued = queueItem(this.state, city, item);
    if (!queued) toast('That item is already in the production queue.', 'bad');
    else toast(`${this.placement.kind === 'district' ? 'District' : 'Wonder'} added to ${city.name}'s production.`, 'good');
    this.placement = null;
    this.updateOverlays();
    this.refresh();
  }

  // -------------------------------------------------------------------------
  // Refresh UI
  // -------------------------------------------------------------------------

  refresh(): void {
    const selectedUnit = this.selectedUnitId === null
      ? undefined
      : this.state.units.find((u) => u.id === this.selectedUnitId);
    if (selectedUnit && selectedUnit.moves <= 0) {
      this.selectedUnitId = null;
      this.selectedCityId = null;
      this.selectedTileKey = tileKey(selectedUnit.q, selectedUnit.r);
      this.pendingMove = null;
      this.tileChoice = null;
      this.updateOverlays();
    }
    this.renderer.selection.showGrid = this.showGrid;
    this.renderer.selection.showYields = this.showYields;
    this.renderer.selection.showBorders = this.showBorders;
    this.renderer.invalidate();
    this.renderTopbar();
    this.renderToolbar();
    this.renderUnitPanel();
    this.renderCityPanel();
    this.renderTilePanel();
    this.renderTileActions();
    this.renderPlacementBanner();
    if (this.state.winner) this.showVictory();
  }

  private renderTopbar(): void {
    const state = this.state;
    const civ = this.human;
    const y = civYields(state, civ);
    const diff = state.difficulty;
    clear(this.topbar);
    const unread = state.notifications.filter((n) => n.civ === civ.id && n.id > this.lastNotificationId).length;
    const left = el('div', { className: 'topbar-left' },
      el('button', { className: 'icon-btn menu-btn', text: '☰', title: 'Game menu', onclick: () => this.openPanel('save') }),
      el('div', { className: 'civ-identity' },
        el('span', { className: 'civ-dot', style: { background: civ.color } }),
        el('div', { className: 'civ-id-text' },
          el('strong', { text: civName(civ) }),
          el('span', { className: 'small muted', text: `${civLeader(civ)} · ${ERA_ICON[civ.era] ?? ''} ${eraLabel(civ.era)}${civ.age !== 'normal' ? ` · ${AGE_ICON[civ.age]} ${civ.age}` : ''}` }),
        ),
      ),
    );
    const yields = el('div', { className: 'topbar-yields' });
    const chips: [string, number, string, number][] = [
      ['science', y.science, YIELD_ICON.science, 1],
      ['culture', y.culture, YIELD_ICON.culture, 1],
      ['faith', y.faithIncome, YIELD_ICON.faith, 1],
      ['gold', y.goldIncome, YIELD_ICON.gold, 1],
    ];
    for (const [key, val, ico, digits] of chips) {
      yields.append(el('span', { className: 'yield-chip topbar-chip', style: { '--yc': YIELD_COLOR[key as keyof typeof YIELD_COLOR] }, title: key },
        el('span', { className: 'yc-icon', text: ico }),
        el('span', { className: 'yc-val', text: `${val >= 0 ? '+' : ''}${fmt(val, digits)}` }),
      ));
    }
    yields.append(el('span', { className: 'yield-chip topbar-chip gold-pile', style: { '--yc': '#f0c94a' }, title: 'Treasury' },
      el('span', { className: 'yc-icon', text: '🪙' }),
      el('span', { className: 'yc-val', text: fmt(civ.gold) }),
    ));
    yields.append(el('span', { className: 'yield-chip topbar-chip', style: { '--yc': '#f0e6c8' }, title: 'Faith stored' },
      el('span', { className: 'yc-icon', text: '🕊️' }),
      el('span', { className: 'yc-val', text: fmt(civ.faith) }),
    ));

    const needs = this.turnBlockers();
    const movableUnits = this.movableUnits();
    const hasMovable = movableUnits.length > 0;
    const nextLabel = needs.research ? '🔬 Choose Research' : needs.civic ? '🎭 Choose Civic' : needs.production ? '🏛️ Choose Production' : hasMovable ? `➡️ Select Unit (${movableUnits.length})` : 'Next Turn  ›';
    const nextAction = () => {
      if (needs.research) this.openPanel('research');
      else if (needs.civic) this.openPanel('civics');
      else if (needs.production) {
        const city = state.cities.find((c) => c.owner === civ.id && c.production.length === 0);
        if (city) openCityPanel(this, city.id);
      } else if (hasMovable) this.selectNextUnit();
      else this.endTurn();
    };

    const right = el('div', { className: 'topbar-right' },
      el('button', {
        className: 'icon-btn notif-btn',
        title: 'Notifications',
        onclick: () => { this.lastNotificationId = Math.max(this.lastNotificationId, ...state.notifications.filter((n) => n.civ === civ.id).map((n) => n.id), 0); this.unread = 0; this.openPanel('notifications'); },
      }, icon('🔔'), unread > 0 ? el('span', { className: 'notif-badge', text: unread > 9 ? '9+' : String(unread) }) : null),
      el('div', { className: 'turn-box' },
        el('div', { className: 'turn-num', text: String(state.turn) }),
        el('div', { className: 'turn-label', text: `/${state.turnLimit}` }),
      ),
      button(nextLabel, `btn ${needs.research || needs.civic || needs.production ? 'btn-gold' : 'btn-primary'} next-turn`, nextAction, { disabled: this.busy, title: 'End turn (Space)' }),
      hasMovable ? button('End Turn', 'btn btn-ghost end-turn-alt', () => this.endTurn(), { disabled: this.busy, title: 'End turn now' }) : null,
    );
    this.topbar.append(left, yields, right);
    void diff;
  }

  private turnBlockers(): { research: boolean; civic: boolean; production: boolean } {
    const civ = this.human;
    const research = !civ.researching && availableTechs(civ).length > 0;
    const civic = !civ.civic && availableCivics(civ).length > 0;
    const production = this.state.cities.some((c) => c.owner === civ.id && c.production.length === 0);
    return { research, civic, production };
  }

  private renderToolbar(): void {
    clear(this.toolbar);
    const civ = this.human;
    const needResearch = !civ.researching;
    const needCivic = !civ.civic;
    const items: { id: PanelKind; iconText: string; label: string; badge?: boolean }[] = [
      { id: 'research', iconText: '🔬', label: 'Research', badge: needResearch },
      { id: 'civics', iconText: '🎭', label: 'Civics', badge: needCivic },
      { id: 'government', iconText: '🏛️', label: 'Government' },
      { id: 'religion', iconText: '🕊️', label: 'Religion' },
      { id: 'greatPeople', iconText: '⭐', label: 'Great People' },
      { id: 'diplomacy', iconText: '🤝', label: 'Diplomacy' },
      { id: 'cities', iconText: '🏙️', label: 'Cities' },
      { id: 'rankings', iconText: '📊', label: 'Rankings' },
      { id: 'save', iconText: '☰', label: 'Menu' },
    ];
    for (const item of items) {
      this.toolbar.append(el('button', {
        className: `tool-btn ${item.badge ? 'has-badge' : ''}`,
        title: item.label,
        onclick: () => this.openPanel(item.id),
      },
        el('span', { className: 'tool-ico', text: item.iconText }),
        el('span', { className: 'tool-label', text: item.label }),
        item.badge ? el('span', { className: 'tool-badge', text: '!' }) : null,
      ));
    }
    // Next unit button at the end of the toolbar.
    const movable = this.movableUnits().length;
    this.toolbar.append(el('button', {
      className: 'tool-btn next-unit-btn',
      title: 'Next unit (U)',
      onclick: () => this.selectNextUnit(),
    }, el('span', { className: 'tool-ico', text: '➡️' }), el('span', { className: 'tool-label', text: `Next unit${movable ? ` (${movable})` : ''}` })));
  }

private renderTileActions(): void {
    clear(this.tileActions);

    // City/unit chooser (unit standing inside your city).
    if (this.tileChoice) {
      const { q, r } = this.tileChoice;
      const here = unitsAt(this.state, q, r).filter((u) => u.owner === this.human.id);
      const city = cityAt(this.state, q, r);
      const showCity = city && city.owner === this.human.id;
      if (!showCity && here.length === 0) {
        this.tileChoice = null;
        this.tileActions.classList.add('hidden');
        return;
      }
      this.tileActions.classList.remove('hidden');
      const rows: HTMLElement[] = [];
      if (showCity) {
        rows.push(el('button', {
          className: 'tile-action-btn move',
          title: `Open ${city!.name}`,
          onclick: () => {
            this.tileChoice = null;
            openCityPanel(this, city!.id);
          },
        }, span('', '🏛️')));
      }
      for (const u of here) {
        const ud = UNIT_BY_ID[u.type];
        rows.push(el('button', {
          className: 'tile-action-btn',
          title: `Select ${ud?.name ?? 'unit'}`,
          onclick: () => {
            this.tileChoice = null;
            this.selectUnit(u.id);
          },
        }, span('', unitIcon(u.type, ud?.class))));
      }
      rows.push(el('button', {
        className: 'tile-action-btn',
        title: 'Close',
        onclick: () => {
          this.tileChoice = null;
          this.updateOverlays();
          this.refresh();
        },
      }, span('', '✕')));
      this.tileActions.append(...rows);
      this.positionTileActions();
      return;
    }

    const pending = this.pendingMove;
    const unit = pending ? this.state.units.find((u) => u.id === pending.unitId) : undefined;
    const tile = pending ? getTile(this.state, pending.q, pending.r) : undefined;
    if (!pending || !unit || !tile) {
      this.tileActions.classList.add('hidden');
      return;
    }
    const human = this.human;
    const occupants = unitsAt(this.state, tile.q, tile.r).filter((u) => u.owner === human.id && u.id !== unit.id);
    const def = UNIT_BY_ID[unit.type];
    const outOfMoves = unit.moves <= 0;
    const adjacent = hexDistance(unit.q, unit.r, tile.q, tile.r) === 1;
    this.tileActions.classList.remove('hidden');
    const rows: HTMLElement[] = [];
    // One icon per friendly unit standing on the target tile.
    for (const other of occupants) {
      const od = UNIT_BY_ID[other.type];
      const name = od?.name ?? 'Unit';
      rows.push(el('button', {
        className: 'tile-action-btn',
        title: `Select ${name}`,
        onclick: () => {
          this.pendingMove = null;
          this.selectUnit(other.id);
        },
      }, span('', unitIcon(other.type, od?.class))));
    }
    // No movement left (or the step costs more than the remaining movement): no move.
    const stepCost = adjacent ? tileMovementCost(this.state, unit, getTile(this.state, unit.q, unit.r)!, tile) : 999;
    const canStep = !outOfMoves && (!adjacent || stepCost <= unit.moves + 1e-6);
    if (!canStep) {
      rows.push(el('button', {
        className: 'tile-action-btn',
        title: outOfMoves ? 'No movement left' : `Needs ${stepCost} movement`,
        onclick: () => toast(outOfMoves ? 'That unit has no movement left this turn.' : `Not enough movement (needs ${stepCost}).`, 'info'),
      }, span('', '💤')));
    } else {
      rows.push(el('button', {
        className: 'tile-action-btn move',
        title: outOfMoves ? 'March here (starts next turn)' : `Move ${def?.name ?? 'unit'} here`,
        onclick: () => this.confirmMove(),
      }, span('', outOfMoves ? '🚩' : '🚶')));
    }
    // Cancel.
    rows.push(el('button', {
      className: 'tile-action-btn',
      title: 'Cancel',
      onclick: () => {
        this.pendingMove = null;
        const u = this.state.units.find((x) => x.id === unit.id);
        this.selectedTileKey = u ? tileKey(u.q, u.r) : null;
        this.updateOverlays();
        this.refresh();
      },
    }, span('', '✕')));
    this.tileActions.append(...rows);
    this.positionTileActions();
  }

  private positionTileActions(): void {
    const pending = this.pendingMove;
    const choice = this.tileChoice;
    const q = pending ? pending.q : choice ? choice.q : null;
    const r = pending ? pending.r : choice ? choice.r : null;
    if (q === null || r === null || this.tileActions.classList.contains('hidden')) return;
    const p = hexToPixel(q, r, 38);
    const s = this.renderer.worldToScreen(p.x, p.y);
    this.tileActions.style.left = `${s.x}px`;
    this.tileActions.style.top = `${s.y}px`;
  }

  /** Executes the pending move and refreshes vision + first contact. */
  confirmMove(): void {
    const pending = this.pendingMove;
    if (!pending) return;
    const unit = this.state.units.find((u) => u.id === pending.unitId);
    this.pendingMove = null;
    if (!unit) { this.refresh(); return; }
    const dest = getTile(this.state, pending.q, pending.r);
    if (dest && hexDistance(unit.q, unit.r, dest.q, dest.r) === 1 && unit.moves <= 0) {
      toast('That unit has no movement left this turn.', 'info');
      this.refresh();
      return;
    }
    const r = moveUnitAction(this.state, unit.id, pending.q, pending.r);
    if (!r.ok) {
      toast(r.reason ?? 'Cannot move there.', 'bad');
      this.selectedTileKey = tileKey(unit.q, unit.r);
      this.updateOverlays();
      this.refresh();
      return;
    }
    computeVisibility(this.state, this.state.humanCiv);
    this.selectedUnitId = unit.id;
    this.selectedCityId = null;
    this.selectedTileKey = tileKey(unit.q, unit.r);
    if (unit.destination) {
      const left = hexDistance(unit.q, unit.r, unit.destination.q, unit.destination.r);
      toast(`Marching to the flagged tile · ${left} tile${left === 1 ? '' : 's'} to go`, 'info', 3000);
    }
    this.updateOverlays();
    this.refresh();
    this.checkFirstContact();
  }

  private renderUnitPanel(): void {
    clear(this.unitPanel);
    const unit = this.selectedUnitId !== null ? this.state.units.find((u) => u.id === this.selectedUnitId) : undefined;
    if (!unit) { this.unitPanel.classList.add('hidden'); return; }
    this.unitPanel.classList.remove('hidden');
    const def = UNIT_BY_ID[unit.type];
    if (!def) { this.unitPanel.classList.add('hidden'); return; }
    const civ = this.human;
    const view = unitActionView(this.state, unit.id);
    const tile = getTile(this.state, unit.q, unit.r);
    const tileInfo = tile ? `${tile.terrain}${tile.hills ? ' hills' : ''}${tile.feature ? ` · ${tile.feature}` : ''}${tile.resource ? ` · ${RESOURCE_BY_ID[tile.resource]?.name ?? tile.resource}` : ''}` : '';
    const hpColor = unit.hp > 60 ? '#7fe08a' : unit.hp > 30 ? '#f0c94a' : '#ff6b5e';
    const header = el('div', { className: 'unit-head' },
      el('div', { className: 'unit-portrait', style: { '--civ-color': civ.color }, text: unitIcon(unit.type, def.class) }),
      el('div', { className: 'unit-title' },
        el('div', { className: 'unit-name' }, el('strong', { text: def.name }), span('pill', unit.fortified ? 'Fortified' : `${Math.round(unit.hp)} HP`)),
        el('div', { className: 'small muted', text: `${tileInfo} · ${def.desc}` }),
      ),
      el('div', { className: 'unit-hp' },
        el('div', { className: 'hp-bar', style: { '--hp': `${unit.hp}%`, '--hp-color': hpColor } }),
      ),
      button('✕', 'icon-btn small', () => this.deselectUnit(), { title: 'Deselect unit (does not select the next unit)' }),
    );
    const stats = el('div', { className: 'unit-stats' },
      el('div', { className: 'unit-stat' }, span('muted small', 'Moves'), el('strong', { text: `${fmt(unit.moves, 1)} / ${fmt(unit.maxMoves, 1)}` })),
      el('div', { className: 'unit-stat' }, span('muted small', 'XP'), el('strong', { text: `${Math.round(unit.xp)}` })),
      unit.charges !== undefined ? el('div', { className: 'unit-stat' }, span('muted small', 'Charges'), el('strong', { text: String(unit.charges) })) : null,
    );
    const march = unit.destination
      ? el('div', { className: 'unit-march' },
        span('', '🚩'),
        span('', `Marching · ${hexDistance(unit.q, unit.r, unit.destination.q, unit.destination.r)} tiles to go`),
        el('button', {
          className: 'icon-btn small',
          text: '✕',
          title: 'Stop marching',
          onclick: () => {
            unit.destination = undefined;
            this.updateOverlays();
            this.refresh();
          },
        }))
      : null;

    if (this.pendingMove && this.pendingMove.unitId === unit.id) {
      const moveBtn = button('✅ Move Here', 'btn btn-sm btn-primary', () => {
        const r = moveUnitAction(this.state, unit.id, this.pendingMove!.q, this.pendingMove!.r);
        this.pendingMove = null;
        if (!r.ok) toast(r.reason ?? 'Cannot move there.', 'bad');
        else computeVisibility(this.state, this.state.humanCiv);
        this.selectedTileKey = tileKey(unit.q, unit.r);
        this.updateOverlays();
        this.refresh();
      });
      const cancelBtn = button('✕ Cancel', 'btn btn-sm btn-ghost', () => {
        this.pendingMove = null;
        this.selectedTileKey = tileKey(unit.q, unit.r);
        this.updateOverlays();
        this.refresh();
      });
      this.unitPanel.append(header, stats, el('div', { className: 'unit-actions' }, moveBtn, cancelBtn));
      return;
    }

    const actions = el('div', { className: 'unit-actions' });
    if (unit.type === 'settler') {
      actions.append(button(`🚩 Found City`, 'btn btn-sm btn-primary', () => {
        const foundingQ = unit.q;
        const foundingR = unit.r;
        const r = foundCityAction(this.state, unit.id);
        if (!r.ok) toast(r.reason ?? 'Cannot found a city here.', 'bad');
        else {
          const city = this.state.cities[this.state.cities.length - 1];
          openCityPanel(this, city.id);
          // Settlers commonly share their starting tile with a Warrior. Keep
          // that surviving unit selected behind the city panel so closing it
          // returns control to the unit instead of leaving an empty city view.
          const stackedUnit = this.state.units.find((u) =>
            u.owner === this.state.humanCiv && u.q === foundingQ && u.r === foundingR && u.moves > 0,
          );
          if (stackedUnit) this.selectUnit(stackedUnit.id);
          else this.selectCity(city.id);
        }
        this.updateOverlays();
        this.refresh();
      }, { disabled: !view.canFoundCity, title: view.cityReason ?? '' }));
    }
    if (view.improvements.length > 0) {
      actions.append(button('🔨 Build', 'btn btn-sm', () => this.openImprovementPicker(unit.id)));
    }
    if (unit.type === 'missionary') {
      actions.append(button('⛪ Spread', 'btn btn-sm', () => this.openSpreadPicker(unit.id), { disabled: !view.canSpreadReligion }));
    }
    if (unit.type === 'trader') {
      actions.append(button('🐫 Trade Route', 'btn btn-sm', () => {
        const r = establishTradeRouteAction(this.state, unit.id);
        if (!r.ok) toast(r.reason ?? 'Cannot establish a route here.', 'bad');
        else toast('Trade route established.', 'good');
        this.updateOverlays();
        this.refresh();
      }, { disabled: !view.canEstablishRoute }));
    }
    const promos = availablePromotions(this.state, unit);
    if (promos.length > 0) {
      actions.append(button(`⭐ Promote`, 'btn btn-sm btn-gold', () => this.openPromotionPicker(unit.id)));
    }
    if (def.class !== 'settler' && def.class !== 'builder' && def.class !== 'trader' && def.class !== 'missionary') {
      actions.append(button(unit.fortified ? '🛡️ Fortified' : '🛡️ Fortify', 'btn btn-sm', () => {
        fortifyAction(this.state, unit.id);
        this.updateOverlays();
        this.refresh();
      }));
    }
    actions.append(
      button('⏭️ Skip', 'btn btn-sm btn-ghost', () => {
        unit.moves = 0;
        unit.movedThisTurn = true;
        unit.destination = undefined;
        this.pendingMove = null;
        this.tileChoice = null;
        this.selectedUnitId = null;
        this.selectedTileKey = null;
        this.updateOverlays();
        this.refresh();
      }),
      button('🗑️', 'btn btn-sm btn-ghost danger', () => {
        if (confirm(`Disband ${def.name}?`)) {
          disbandAction(this.state, unit.id);
          this.selectedUnitId = null;
          this.updateOverlays();
          this.refresh();
        }
      }, { title: 'Disband unit' }),
    );
    this.unitPanel.append(header, stats, march ?? el('div'), actions);
  }

  private openImprovementPicker(unitId: number): void {
    const unit = this.state.units.find((u) => u.id === unitId);
    if (!unit) return;
    const tile = getTile(this.state, unit.q, unit.r);
    if (!tile) return;
    const imps = validImprovementsForTile(this.state, unit, tile, { ignoreTech: true });
    const m = modal('Build Improvement');
    const civ = this.human;
    const list = el('div', { className: 'option-list' });
    const unlocked = imps.filter((imp) => (!imp.tech || hasTech(civ, imp.tech)) && (!imp.civic || civ.civics.includes(imp.civic)));
    const locked = imps.filter((imp) => !unlocked.includes(imp));
    for (const imp of unlocked) {
      const techName = imp.tech ? TECH_BY_ID[imp.tech]?.name ?? imp.tech : null;
      const civicName = imp.civic ? CIVIC_BY_ID[imp.civic]?.name ?? imp.civic : null;
      list.append(el('div', { className: 'option-row' },
        el('div', { className: 'option-icon', text: improvementIcon(imp.id) }),
        el('div', { className: 'option-main' },
          el('strong', { text: imp.name }),
          el('div', { className: 'small muted', text: imp.desc ?? '' }),
          el('div', { className: 'small muted', text: techName ? `Requires ${techName}` : civicName ? `Requires ${civicName}` : 'No technology required' }),
          el('div', { className: 'small', text: imp.yields ? Object.entries(imp.yields).filter(([, v]) => v).map(([k, v]) => `${YIELD_ICON[k as keyof typeof YIELD_ICON] ?? k}${v && v > 0 ? '+' : ''}${v}`).join(' ') : '' }),
        ),
        button('Build', 'btn btn-sm btn-primary', () => {
          const r = buildImprovementAction(this.state, unitId, imp.id);
          if (!r.ok) toast(r.reason ?? 'Cannot build that here.', 'bad');
          m.close();
          this.updateOverlays();
          this.refresh();
        }),
      ));
    }
    for (const imp of locked) {
      const techName = imp.tech ? TECH_BY_ID[imp.tech]?.name ?? imp.tech : null;
      const civicName = imp.civic ? CIVIC_BY_ID[imp.civic]?.name ?? imp.civic : null;
      list.append(el('div', { className: 'option-row locked' },
        el('div', { className: 'option-icon', text: '🔒' }),
        el('div', { className: 'option-main' },
          el('strong', { text: imp.name }),
          el('div', { className: 'small muted', text: imp.desc ?? '' }),
          el('div', { className: 'small locked-note', text: `🔒 Requires ${techName ?? civicName ?? 'technology'}` }),
        ),
        button('Locked', 'btn btn-sm', () => {}, { disabled: true }),
      ));
    }
    if (imps.length === 0) {
      list.append(el('div', { className: 'empty-state', text: 'No improvements can be built on this tile.' }));
    }
    m.body.append(el('div', { className: 'small muted', text: 'Improvements require the matching technology or civic. Builders have limited charges.' }));
    m.body.append(list);
  }

  private openPromotionPicker(unitId: number): void {
    const unit = this.state.units.find((u) => u.id === unitId);
    if (!unit) return;
    const promos = availablePromotions(this.state, unit);
    const m = modal('Promote Unit');
    const list = el('div', { className: 'option-list' });
    for (const id of promos) {
      const p = PROMOTION_BY_ID[id];
      if (!p) continue;
      list.append(el('div', { className: 'option-row' },
        el('div', { className: 'option-icon', text: '⭐' }),
        el('div', { className: 'option-main' }, el('strong', { text: p.name }), el('div', { className: 'small muted', text: p.desc })),
        button('Take', 'btn btn-sm btn-primary', () => {
          promoteAction(this.state, unitId, id);
          m.close();
          this.refresh();
        }),
      ));
    }
    m.body.append(list);
  }

  private openSpreadPicker(unitId: number): void {
    const unit = this.state.units.find((u) => u.id === unitId);
    if (!unit) return;
    const m = modal('Spread Religion');
    const cities = this.state.cities.filter((c) => {
      const t = getTile(this.state, c.q, c.r);
      const ut = getTile(this.state, unit.q, unit.r);
      return t && ut && tileDistance(t, ut) <= 1;
    });
    if (cities.length === 0) m.body.append(el('div', { className: 'empty-state', text: 'Move next to a city to spread religion.' }));
    for (const c of cities) {
      m.body.append(el('div', { className: 'option-row' },
        el('div', { className: 'option-icon', text: '🏙️' }),
        el('div', { className: 'option-main' }, el('strong', { text: c.name }), el('div', { className: 'small muted', text: c.religion !== null ? 'Has a majority religion' : 'No majority religion' })),
        button('Spread', 'btn btn-sm btn-primary', () => {
          const r = spreadReligionAction(this.state, unitId, c.id);
          if (!r.ok) toast(r.reason ?? 'Cannot spread here.', 'bad');
          m.close();
          this.refresh();
        }),
      ));
    }
  }

  private renderCityPanel(): void {
    clear(this.cityPanel);
    const city = this.selectedCityId !== null ? getCity(this.state, this.selectedCityId) : undefined;
    if (!city || city.owner !== this.state.humanCiv) { this.cityPanel.classList.add('hidden'); return; }
    this.cityPanel.classList.remove('hidden');
    const st = cityStats(this.state, city);
    const item = city.production[0];
    const cost = item ? productionCost(this.state, city, item) : 0;
    const header = el('div', { className: 'city-compact-head' },
      el('div', { className: 'city-compact-icon', text: '🏙️' }),
      el('div', { className: 'city-compact-title' },
        el('div', { className: 'city-compact-name' }, el('strong', { text: city.name }), city.isCapital ? span('pill pill-gold', 'Capital') : null),
        el('div', { className: 'small muted', text: `Pop ${city.pop} · ${st.districtCount} districts · ${st.buildings.length} buildings` }),
      ),
      el('button', { className: 'icon-btn small', text: '✕', onclick: () => { this.selectedCityId = null; this.updateOverlays(); this.refresh(); } }),
    );
    const yields = el('div', { className: 'yield-row compact' });
    for (const k of ['food', 'production', 'gold', 'science', 'culture', 'faith'] as const) {
      yields.append(el('span', { className: 'yield-chip', style: { '--yc': YIELD_COLOR[k] } },
        el('span', { className: 'yc-icon', text: YIELD_ICON[k] }),
        el('span', { className: 'yc-val', text: fmt(st.yields[k], 1) }),
      ));
    }
    const growth = el('div', { className: 'small muted', text: `🌱 ${st.foodSurplus >= 0 ? '+' : ''}${st.foodSurplus.toFixed(1)} food · growth in ${st.turnsToGrow > 0 ? `${st.turnsToGrow} turns` : '—'} · 🏠 ${st.housing} housing · 🎭 ${st.amenities} amenities` });
    const prod = el('div', { className: 'city-compact-prod' },
      el('div', { className: 'small muted', text: item ? 'Producing' : 'Idle' }),
      el('div', { className: 'city-prod-title' }, el('strong', { text: item ? itemName(item) : 'Nothing' })),
      item ? bar(item.progress, Math.max(1, cost), 'bar bar-sm', '#e0a35c') : null,
    );
    const actions = el('div', { className: 'city-compact-actions' },
      button('Manage City', 'btn btn-primary btn-sm', () => openCityPanel(this, city.id)),
      item ? null : button('Choose Production', 'btn btn-gold btn-sm', () => openCityPanel(this, city.id)),
    );
    this.cityPanel.append(header, yields, growth, prod, actions);
  }

  private renderTilePanel(): void {
    clear(this.tilePanel);
    if (this.selectedTileKey === null) {
      this.tilePanel.classList.add('hidden');
      return;
    }
    const [q, r] = this.selectedTileKey.split(',').map(Number);
    const tile = getTile(this.state, q, r);
    if (!tile) { this.tilePanel.classList.add('hidden'); return; }
    const human = this.human;
    const explored = !!human.explored[this.selectedTileKey];
    const unitsHere = unitsAt(this.state, tile.q, tile.r).filter((u) => u.owner === human.id || human.visible[tileKey(u.q, u.r)]);
    const enemy = unitsHere.find((u) => u.owner !== human.id);
    const city = tile.cityId !== undefined ? getCity(this.state, tile.cityId) : undefined;
    const selected = this.selectedUnitId !== null ? this.state.units.find((u) => u.id === this.selectedUnitId) : undefined;

    this.tilePanel.classList.remove('hidden');

    if (this.pendingMove && this.pendingMove.q === tile.q && this.pendingMove.r === tile.r && selected) {
      const def = UNIT_BY_ID[selected.type];
      const enemyLine = enemy ? el('div', { className: 'small' }, span('', `Enemy ${UNIT_BY_ID[enemy.type]?.name ?? 'unit'}: ${Math.round(enemy.hp)} HP`)) : null;
      this.tilePanel.append(
        el('div', { className: 'tile-head' }, el('strong', { text: `Move ${def?.name ?? 'unit'} to ${tile.terrain}${tile.hills ? ' hills' : ''}` })),
        enemyLine ?? el('div'),
        el('div', { className: 'small muted' }, span('', 'Tap the unit panel button to confirm.')),
      );
      return;
    }

    if (!explored) {
      this.tilePanel.append(el('div', { className: 'tile-head' }, el('strong', { text: 'Unexplored' }), el('button', { className: 'icon-btn small', text: '✕', onclick: () => this.clearSelection() })),
        el('div', { className: 'small muted', text: 'Send a unit to explore this area.' }));
      return;
    }

    const y = tileYields(this.state, tile, human);
    const owner = tile.owner !== undefined ? this.state.civs[tile.owner] : undefined;
    const res = tile.resource ? RESOURCE_BY_ID[tile.resource] : undefined;
    const visibleRes = res && (!res.revealTech || hasTech(human, res.revealTech)) ? res : undefined;
    const rows: HTMLElement[] = [
      el('div', { className: 'tile-head' },
        el('div', {},
          el('strong', { text: `${tile.terrain.charAt(0).toUpperCase() + tile.terrain.slice(1)}${tile.hills ? ' Hills' : ''}` }),
          el('div', { className: 'small muted', text: [tile.feature, tile.river ? 'river' : '', tile.freshWater ? 'fresh water' : ''].filter(Boolean).join(' · ') }),
        ),
        el('button', { className: 'icon-btn small', text: '✕', onclick: () => this.clearSelection() }),
      ),
    ];
    if (visibleRes) rows.push(el('div', { className: 'tile-line' }, span('tile-ico', resourceIcon(visibleRes.id)), span('', `${visibleRes.name} (${visibleRes.kind})`)));
    if (tile.improvement) {
      const imp = IMPROVEMENT_BY_ID[tile.improvement];
      rows.push(el('div', { className: 'tile-line' }, span('tile-ico', improvementIcon(tile.improvement)), span('', `${imp?.name ?? tile.improvement}${tile.improvementPillaged ? ' (pillaged)' : ''}`)));
    }
    if (tile.district) {
      const d = DISTRICT_BY_ID[tile.district.type];
      rows.push(el('div', { className: 'tile-line' }, span('tile-ico', DISTRICT_ICON[tile.district.type]), span('', `${d?.name ?? tile.district.type}${tile.district.complete ? '' : ' (under construction)'}`)));
    }
    if (tile.wonder) rows.push(el('div', { className: 'tile-line' }, span('tile-ico', wonderIcon(tile.wonder)), span('', WONDER_BY_ID[tile.wonder]?.name ?? tile.wonder)));
    if (tile.naturalWonder) rows.push(el('div', { className: 'tile-line' }, span('tile-ico', '✨'), span('', 'Natural Wonder')));

    if (enemy) {
      const edef = UNIT_BY_ID[enemy.type];
      rows.push(el('div', { className: 'tile-enemy' },
        span('tile-ico', edef ? unitIcon(edef.id, edef.class) : '⚔️'),
        span('', `Enemy ${edef?.name ?? 'Unit'} · ${Math.round(enemy.hp)} HP`),
      ));
    }

    const yields = el('div', { className: 'yield-row compact' });
    for (const k of ['food', 'production', 'gold', 'science', 'culture', 'faith'] as const) {
      if (y[k] === 0) continue;
      yields.append(el('span', { className: 'yield-chip', style: { '--yc': YIELD_COLOR[k] } }, span('yc-icon', YIELD_ICON[k]), span('yc-val', fmt(y[k], 1))));
    }
    rows.push(yields);
    if (owner && city) rows.push(el('div', { className: 'tile-owner' }, el('span', { className: 'civ-dot', style: { background: owner.color } }), span('', `${civName(owner)} · ${city.name}`)));
    else if (owner) rows.push(el('div', { className: 'tile-owner' }, el('span', { className: 'civ-dot', style: { background: owner.color } }), span('', civName(owner))));
    if (tile.goodyHut) rows.push(el('div', { className: 'tile-line' }, span('tile-ico', '🎁'), span('', 'Tribal Village — move a unit here to claim it.')));
    if (tile.barbCamp) rows.push(el('div', { className: 'tile-line' }, span('tile-ico', '🏴‍☠️'), span('', 'Barbarian Camp — clear it with a military unit.')));
    this.tilePanel.append(...rows);
  }

  private renderPlacementBanner(): void {
    clear(this.placementBanner);
    if (!this.placement) { this.placementBanner.classList.add('hidden'); return; }
    this.placementBanner.classList.remove('hidden');
    const city = getCity(this.state, this.placement.cityId);
    const name = this.placement.kind === 'district'
      ? DISTRICT_BY_ID[this.placement.id as keyof typeof DISTRICT_BY_ID]?.name ?? this.placement.id
      : WONDER_BY_ID[this.placement.id]?.name ?? this.placement.id;
    this.placementBanner.append(
      el('span', { className: 'placement-text', text: `Place ${name} for ${city?.name ?? 'city'} — tap a highlighted tile.` }),
      button('Cancel', 'btn btn-sm btn-ghost', () => this.cancelPlacement()),
    );
  }

  // -------------------------------------------------------------------------
  // Actions
  // -------------------------------------------------------------------------

  endTurn(): void {
    if (this.busy || this.state.winner) return;
    this.busy = true;
    this.busyOverlay.classList.remove('hidden');
    const beforeNotes = this.state.notifications.length;
    window.setTimeout(() => {
      try {
        endTurnAction(this.state);
      } catch (err) {
        console.error(err);
        toast('Something went wrong while ending the turn. The game has been saved.', 'bad', 6000);
        autosave(this.state);
      }
      this.busy = false;
      this.busyOverlay.classList.add('hidden');
      this.processNewNotifications(beforeNotes);
      if (this.selectedUnitId !== null && !this.state.units.some((u) => u.id === this.selectedUnitId)) this.selectedUnitId = null;
      if (this.selectedCityId !== null && !this.state.cities.some((c) => c.id === this.selectedCityId)) this.selectedCityId = null;
      this.updateOverlays();
      this.refresh();
      if (this.state.winner) this.showVictory();
      else {
        const human = this.human;
        const y = civYields(this.state, human);
        toast(`Turn ${this.state.turn} · +${fmt(y.science, 1)} science · +${fmt(y.culture, 1)} culture · ${y.goldIncome >= 0 ? '+' : ''}${fmt(y.goldIncome, 1)} gold`, 'info', 3000);
        if (this.state.units.some((u) => u.owner === human.id && u.moves > 0) && !this.selectedUnitId) this.selectNextUnit();
      }
    }, 40);
  }

  private processNewNotifications(beforeNotes: number): void {
    const human = this.state.humanCiv;
    const fresh = this.state.notifications.slice(beforeNotes).filter((n) => n.civ === human);
    this.unread += fresh.length;
    for (const n of fresh.slice(0, 3)) {
      if (n.meetCiv !== undefined) continue;
      toast(n.text, n.type === 'bad' || n.type === 'war' ? 'bad' : n.type === 'good' || n.type === 'wonder' ? 'good' : 'info', 4200);
    }
    if (fresh.length > 3) toast(`…and ${fresh.length - 3} more notifications. Open the bell to review.`, 'info');
    this.lastNotificationId = Math.max(this.lastNotificationId, ...this.state.notifications.filter((n) => n.civ === human).map((n) => n.id), 0);
    this.showPendingGreetings(fresh);
  }

  /** Greeting popup when the human first meets another civilization. */
  private checkFirstContact(): void {
    const civ = this.human;
    const newlyMet = meetVisibleCivs(this.state, civ);
    if (newlyMet.length === 0) return;
    this.showPendingGreetings(newlyMet.map((id) => ({ meetCiv: id })));
  }

  private showPendingGreetings(fresh: { meetCiv?: number }[] = []): void {
    const civ = this.human;
    const candidates = new Set<number>();
    for (const n of fresh) if (n.meetCiv !== undefined) candidates.add(n.meetCiv);
    for (const other of this.state.civs) {
      if (other.id === civ.id || !civ.diplomacy[other.id]?.met) continue;
      if (civ.flags[`greeted:${other.id}`]) continue;
      candidates.add(other.id);
    }
    const first = [...candidates][0];
    if (first === undefined) return;
    const other = getCiv(this.state, first);
    if (!other) return;
    const d = civ.diplomacy[first];
    civ.flags[`greeted:${first}`] = 1;

    const m = modal('First Contact', { className: 'meet-modal' });
    const text = other.isCityState
      ? `${CITY_STATE_BY_ID[other.civ]?.name ?? civDisplayNameFor(other)} sends greetings. They offer trade and protection in exchange for Envoys.`
      : `${civLeader(other)} of ${civDisplayNameFor(other)} greets you. “May our peoples prosper side by side.”`;
    m.body.append(
      el('div', { className: 'meet-portrait', text: other.isCityState ? '🏛️' : civLeaderIcon(other) }),
      el('p', { className: 'meet-text', text }),
      el('div', { className: 'small muted', text: `${civLeader(other)} · ${relationshipSummaryText(this.state, civ, other)} · attitude ${Math.round(d?.attitude ?? 0)}` }),
    );
    const actions = el('div', { className: 'meet-actions' });
    const close = () => { m.close(); this.refresh(); };
    if (!other.isCityState) {
      actions.append(
        button(d?.greeted ? '👋 Greeted' : '👋 Greet', 'btn btn-primary', () => {
          const r = greetAction(this.state, other.id);
          if (!r.ok) toast(r.reason ?? 'Cannot greet.', 'bad');
          close();
        }, { disabled: !!d?.greeted }),
        button('🤝 Trade Deal', 'btn btn-gold', () => {
          const r = tradeAgreementAction(this.state, other.id);
          if (!r.ok) toast(r.reason ?? 'Cannot trade.', 'bad');
          else toast('Trade agreement signed.', 'good');
          close();
        }, { disabled: !d?.met || (d?.attitude ?? 0) < -10 }),
        button('🧭 Open Borders', 'btn btn-ghost', () => {
          const r = openBordersAction(this.state, other.id);
          if (!r.ok) toast(r.reason ?? 'Cannot open borders.', 'bad');
          close();
        }, { disabled: !d?.met || (d?.attitude ?? 0) < 0 }),
      );
    } else {
      actions.append(button('Send Envoy', 'btn btn-primary', () => {
        this.openPanel('diplomacy');
        close();
      }));
    }
    actions.append(button('Continue', 'btn btn-ghost', close));
    m.body.append(actions);
    this.refresh();
  }

  openPanel(panel: PanelKind): void {
    switch (panel) {
      case 'research': openResearchPanel(this); break;
      case 'civics': openCivicsPanel(this); break;
      case 'government': openGovernmentPanel(this); break;
      case 'religion': openReligionPanel(this); break;
      case 'greatPeople': openGreatPeoplePanel(this); break;
      case 'diplomacy': openDiplomacyPanel(this); break;
      case 'rankings': openRankingsPanel(this); break;
      case 'notifications': openNotificationsPanel(this); break;
      case 'save': openSavePanel(this); break;
      case 'cities': openCityListPanel(this); break;
    }
  }

  private showVictory(): void {
    if (document.querySelector('.victory-screen')) return;
    const winner = this.state.winner;
    if (!winner) return;
    const civ = this.state.civs[winner.civ];
    const humanWon = winner.civ === this.state.humanCiv;
    const screen = el('div', { className: 'victory-screen' },
      el('div', { className: 'victory-modal' },
        el('div', { className: 'victory-big-icon', text: humanWon ? '🏆' : '🌍' }),
        el('h1', { text: humanWon ? 'Victory!' : 'The World Has Changed' }),
        el('h2', { text: `${civLeader(civ)} of ${civName(civ)} wins a ${victoryName(winner.type)} Victory` }),
        el('p', { className: 'muted', text: humanWon ? 'Your civilization has stood the test of time. The world remembers your name.' : 'Another civilization has achieved its ultimate goal. Your story ends here — for now.' }),
        el('div', { className: 'victory-actions' },
          button('View Rankings', 'btn btn-ghost', () => { screen.remove(); openRankingsPanel(this); }),
          button('Main Menu', 'btn btn-primary', () => { screen.remove(); this.exitToMenu(); }),
        ),
      ),
    );
    document.body.append(screen);
  }

  // -------------------------------------------------------------------------
  // Public helpers used by panels
  // -------------------------------------------------------------------------

  refreshAfterPanelAction(): void {
    this.refresh();
  }
}

function itemName(item: { kind: string; id: string }): string {
  if (item.kind === 'unit') return UNIT_BY_ID[item.id]?.name ?? item.id;
  if (item.kind === 'building') return BUILDING_BY_ID[item.id]?.name ?? item.id;
  if (item.kind === 'district') return DISTRICT_BY_ID[item.id as keyof typeof DISTRICT_BY_ID]?.name ?? item.id;
  if (item.kind === 'wonder') return WONDER_BY_ID[item.id]?.name ?? item.id;
  if (item.kind === 'project') return PROJECT_BY_ID[item.id]?.name ?? item.id;
  return item.id;
}
