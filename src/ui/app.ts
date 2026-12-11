import type { City, Civ, DistrictType, GameState, Tile, Unit } from '../game/types';
import { formationBlocker, formationKind } from '../game/formations';
import { greatGeneralCombatStrengthTargets } from '../game/greatPeople';
import { policySlotsBlocker } from '../game/politics';
import { tileKey } from '../game/types';
import { hexToPixel, hexDistance, hexSpiral } from '../game/hex';
import { MapRenderer } from './render';
import { bar, button, clear, confirmDialog, el, fmt, icon, modal, span, toast } from './dom';
import {
  civName, civLeader, openCityListPanel, openCityPanel, openCivicsPanel, openDiplomacyPanel,
  openGovernmentPanel, openGreatPeoplePanel, openNotificationsPanel, openRankingsPanel,
  openReligionPanel, openResearchPanel, openSavePanel,
} from './panels';
import {
  activateGreatPersonAction, activateGreatWorkAction, airPillageAction, alertAction, automateExploreAction, attackCityAction, attackDefensibleDistrictAction, attackUnitAction, buildImprovementAction, buildMilitaryRoadAction, canLiberateCityAction, canRazeCityAction, condemnHereticAction, convertAdjacentBarbariansAction, disbandAction, endTurnAction, formMilitaryFormationAction, formMovementEscortAction, releaseMovementEscortAction, liberateCityAction, razeCityAction, retireGreatGeneralAction, retireGreatGeneralForPromotionAction, retireGreatGeneralForCombatStrengthAction, retireGreatAdmiralAction, retireGreatAdmiralForPromotionAction, retireGreatAdmiralToCityStateAction, evangelizeBeliefAction, foundReligionWithProphetAction, harvestFeatureAction, harvestResourceAction, healReligiousUnitsAction, launchInquisitionAction, plantWoodsAction, pillageImprovementAction, removeHeresyAction, repairImprovementAction, royalSocietyAction, rockBandConcertAction, rushDistrictAction, rushEngineeringDistrictAction, rushWonderAction, theologicalCombatAction, upgradeUnitAction, excavateAntiquitySiteAction,
  establishTradeRouteAction, fortifyAction, sleepAction, wakeAction, foundCityAction, moveUnitAction, paradropUnitAction, promoteAction, rebaseAircraftAction, patrolAircraftAction,
  cityBombardAction, encampmentBombardAction, oppidumBombardAction, declareWarAction, purchaseCityTileAction,
  setCityProductionAction, buyFaithDistrictAction, buyGoldDistrictAction, setCivicAction, setResearchAction, spreadReligionAction, designateNationalParkAction, unlockPolicyReconfigurationAction, greetAction,
  unitActionView, selectDedicationsAction,
} from '../game/actions';
import { dedicationsAvailableInEra, requiredDedicationCount } from '../game/dedications';
import { gameHasExpansion, improvementRequiredCivic, improvementRequiredTech, resourceRevealTech } from '../game/ruleset';
import { canActivateGreatPersonUnit, greatAdmiralCityStateTakeoverTargets, greatAdmiralPromotionTargets } from '../game/greatPeople';
import { GREAT_PERSON_BY_ID } from '../game/data/greatPeople';
import { aircraftAtBase, aircraftBaseCapacity } from '../game/aircraft';
import { greatGeneralFormationTargets, greatAdmiralFormationTargets } from '../game/formations';
import {
  availablePromotions, promotionsForFreeLevel, canFortifyUnit, canPillageCurrent, canExcavateAntiquitySite, coastalRaidTargets, movementTiles, paradropTargets, aircraftRebaseTiles, aircraftPatrolTiles, validImprovementsForTile, unitAwaitsOrders, unitIsCivilian, movementEscortBlocker,
} from '../game/units';
import { airPillageTargets, attackRange, attackTargets, attackUsesRanged, canAttackCity, canAttackDefensibleDistrict, canAttackUnit, cityBombardTargets, combatPrediction, defensibleDistrictCombatPreview, encampmentBombardTargets, oppidumBombardTargets, isRangedUnit, theologicalCombatPrediction, unitCaptureChance, type UnitAttackMode } from '../game/combat';
import {
  canFoundCity, cityTilePurchaseBlocker, cityTilePurchaseCost, districtPlacementValid, productionCost, wonderPlacementValid,
} from '../game/cities';
import { cityStats, civYields, previewDistrictAdjacencyYields, tileYields } from '../game/yields';
import { FEATURES } from '../game/data/terrain';
import { appealLevel, tileAppeal } from '../game/appeal';
import { validNationalParkFootprints } from '../game/nationalParks';
import { outerDefenseHp, outerDefenseMaxHp } from '../game/cityDefense';
import { BELIEF_BY_ID } from '../game/data/religions';
import { availableBeliefs, availableReligionNames, beliefDescription, evangelizeBeliefOptions } from '../game/religion';
import { canLaunchInquisition } from '../game/religion';
import { availableTechs, availableCivics, researchPercent, civicPercent, techCost, civicCost } from '../game/research';
import {
  cityAt, getCity, getCiv, getTile, tileDistance, unitsAt, findPathToAdjacent, computeVisibility, hasTech,
  canEnterTile, nearestCityRefuge, reachableTiles, tileMovementCost, unitVisibleToCiv,
} from '../game/map';
import { UNIT_BY_ID, PROMOTION_BY_ID } from '../game/data/units';
import { BUILDING_BY_ID } from '../game/data/buildings';
import { DISTRICT_BY_ID } from '../game/data/districts';
import { WONDER_BY_ID } from '../game/data/wonders';
import { PROJECT_BY_ID } from '../game/data/projects';
import { RESOURCE_BY_ID, IMPROVEMENT_BY_ID, IMPROVEMENTS } from '../game/data/terrain';
import { CIV_BY_ID } from '../game/data/civs';
import { CIVIC_BY_ID } from '../game/data/civics';
import { CITY_STATE_BY_ID } from '../game/data/cityStates';
import { canDeclareWar, relationshipSummary, meetVisibleCivs } from '../game/diplomacy';
import { TECH_BY_ID } from '../game/data/techs';
import { autosave } from '../game/save';
import { endTurn as advanceGameTurn } from '../game/turn';
import { victoryName } from '../game/victory';
import { tradeRouteCapacity, tradeRouteOptions, routeYields } from '../game/trade';
import { climateChangePoints, deforestationCO2Multiplier, globalCO2 } from '../game/climate';
import {
  districtDisplayIcon, YIELD_COLOR, YIELD_ICON, improvementIcon, projectIcon,
  resourceIcon, iconGlyph, unitDisplayIcon, wonderDisplayIcon, eraLabel, AGE_ICON, ERA_ICON,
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
  payWithFaith?: boolean;
  payWithGold?: boolean;
}

interface AttackHealth {
  name: string;
  current: number;
  remaining: number;
  max: number;
}

interface PendingAttack {
  q: number;
  r: number;
  health: AttackHealth[];
  missionLabel?: string;
  icon?: string;
  mode?: UnitAttackMode;
  modeOptions?: UnitAttackMode[];
  selectMode?: (mode: UnitAttackMode) => void;
  note?: string;
  warWarning?: string;
  execute: () => void;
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
  /** Naval raider waiting for the player to choose an adjacent Coastal Raid plot. */
  coastalRaidUnitId: number | null = null;
  rebaseUnitId: number | null = null;
  patrolUnitId: number | null = null;
  airPillageUnitId: number | null = null;

  pendingMove: { unitId: number; q: number; r: number } | null = null;
  private pendingAttack: PendingAttack | null = null;
  private tilePurchase: { cityId: number; target: Tile | null } | null = null;
  /** Open city/unit chooser anchored on a tile. */
  tileChoice: { q: number; r: number } | null = null;

  showGrid = true;
  showYields = false;
  showBorders = true;

  private canvas!: HTMLCanvasElement;
  private topbarStatus!: HTMLElement;
  private toolbar!: HTMLElement;
  private unitPanel!: HTMLElement;
  private cityPanel!: HTMLElement;
  private tilePanel!: HTMLElement;
  private tileActions!: HTMLElement;
  private placementBanner!: HTMLElement;
  private busyOverlay!: HTMLElement;
  private busy = false;
  private spectatorTimer: number | null = null;
  private hotSeatHandoffActive = false;
  private lastNotificationId = 0;
  private lastAutoGovernmentPrompt = '';
  private lastEnvoyPromptedCount = -1;
  private lastObservedTurn = 0;
  private lastFocusedDefensiveNotificationId = 0;
  private focusedCityIndex = -1;
  private unread = 0;
  private pointers = new Map<number, { x: number; y: number }>();
  private pointerStart: { x: number; y: number; camX: number; camY: number } | null = null;
  private dragging = false;
  private pinchStart: { dist: number; zoom: number } | null = null;
  private keyHandler = (ev: KeyboardEvent) => this.onKey(ev);

  constructor(state: GameState) {
    this.state = state;
    this.lastObservedTurn = state.turn;
    this.root = document.getElementById('app') ?? document.body;
  }

  get human() {
    return getCiv(this.state, this.state.humanCiv)!;
  }

  mount(): void {
    this.root.innerHTML = '';
    const screen = el('div', { className: 'game-screen' });
    this.topbarStatus = el('div', { className: 'topbar-status' });
    const mapWrap = el('div', { className: 'map-wrap' });
    this.canvas = el('canvas', { className: 'map-canvas' });
    const minimap = el('canvas', {
      className: 'minimap', title: 'Click an explored tile to center the map',
      attrs: { width: 300, height: 180, 'aria-label': 'Minimap of explored territory' },
      onclick: (event) => {
        this.renderer.centerFromMinimap(event.clientX, event.clientY);
        this.positionTileActions();
      },
    });
    this.unitPanel = el('div', { className: 'unit-panel panel hidden' });
    this.cityPanel = el('div', { className: 'city-panel panel hidden' });
    this.tilePanel = el('div', { className: 'tile-panel panel hidden' });
    this.tileActions = el('div', { className: 'tile-actions hidden' });
    this.placementBanner = el('div', { className: 'placement-banner hidden' });
    this.toolbar = el('nav', { className: 'toolbar', attrs: { 'aria-label': 'Game menu' } });
    const topbar = el('header', { className: 'topbar' }, this.topbarStatus, this.toolbar);
    this.busyOverlay = el('div', { className: 'busy-overlay hidden' },
      el('div', { className: 'spinner' }),
      el('div', { className: 'busy-text', text: 'The world moves…' }),
    );
    mapWrap.append(this.canvas, minimap, this.unitPanel, this.cityPanel, this.tilePanel, this.tileActions, this.placementBanner, this.busyOverlay);
    screen.append(topbar, mapWrap);
    this.root.append(screen);

    this.renderer = new MapRenderer(this.canvas, this.state, minimap);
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
    if (!this.state.spectator) this.showPendingGreetings();
    this.scheduleSpectatorTurn();
  }

  unmount(): void {
    if (this.spectatorTimer !== null) window.clearTimeout(this.spectatorTimer);
    this.renderer?.stop();
    window.removeEventListener('keydown', this.keyHandler);
    this.root.innerHTML = '';
  }

  replaceState(state: GameState): void {
    this.tilePurchase = null;
    this.state = state;
    this.lastObservedTurn = state.turn;
    this.lastAutoGovernmentPrompt = '';
    this.lastEnvoyPromptedCount = -1;
    this.lastFocusedDefensiveNotificationId = 0;
    this.pendingAttack = null;
    this.selectedUnitId = null;
    this.selectedCityId = null;
    this.selectedTileKey = null;
    this.placement = null;
    this.coastalRaidUnitId = null;
    this.rebaseUnitId = null;
    this.patrolUnitId = null;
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

  private focusNextCity(): void {
    const cities = this.state.cities.filter((city) => city.owner === this.human.id)
      .sort((a, b) => Number(b.isCapital) - Number(a.isCapital) || a.id - b.id);
    if (!cities.length) return;
    this.focusedCityIndex = (this.focusedCityIndex + 1) % cities.length;
    const city = cities[this.focusedCityIndex];
    this.selectCity(city.id);
    this.focus(city.q, city.r, true);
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
          if (tile) {
            // On touch devices the browser dispatches a compatibility click
            // immediately after pointerup. Defer the map selection until the
            // next frame so a Move/Attack button created at the release point
            // cannot receive that same physical tap.
            if (ev.pointerType === 'touch' || ev.pointerType === 'pen') {
              requestAnimationFrame(() => this.handleTileTap(tile));
            } else this.handleTileTap(tile);
          }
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
    if (this.state.spectator) {
      if (ev.key === 'Escape') this.clearSelection();
      return;
    }
    if (this.hotSeatHandoffActive) {
      ev.preventDefault();
      return;
    }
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
      if (this.tilePurchase) { this.cancelTilePurchase(); return; }
      if (this.placement) { this.cancelPlacement(); return; }
      if (this.pendingAttack) { this.cancelAttack(); return; }
      this.clearSelection();
    } else if (ev.key === ' ' || ev.key === 'Enter') {
      if (target?.closest('.tile-actions button')) return;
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
    this.tilePurchase = null;
    this.pendingAttack = null;
    this.selectedUnitId = null;
    this.selectedCityId = null;
    this.selectedTileKey = null;
    this.placement = null;
    this.pendingMove = null;
    this.tileChoice = null;
    this.coastalRaidUnitId = null;
    this.rebaseUnitId = null;
    this.patrolUnitId = null;
    this.updateOverlays();
    this.refresh();
  }

  /** Deselect the current unit without advancing to another unit. */
  private deselectUnit(): void {
    this.pendingAttack = null;
    this.rebaseUnitId = null;
    this.patrolUnitId = null;
    const unit = this.selectedUnitId === null
      ? undefined
      : this.state.units.find((u) => u.id === this.selectedUnitId);
    this.selectedUnitId = null;
    this.rebaseUnitId = null;
    this.selectedCityId = null;
    this.coastalRaidUnitId = null;
    if (unit) this.selectedTileKey = tileKey(unit.q, unit.r);
    this.pendingMove = null;
    this.tileChoice = null;
    this.updateOverlays();
    this.refresh();
  }

  selectUnit(unitId: number): void {
    this.pendingMove = null;
    this.tileChoice = null;
    this.tilePurchase = null;
    this.pendingAttack = null;
    this.rebaseUnitId = null;
    const unit = this.state.units.find((u) => u.id === unitId && u.owner === this.state.humanCiv);
    if (!unit) return;
    if (!this.state.spectator) unit.fortifyOrder = undefined;
    // If the flagged destination is already reachable this turn, drop the march order.
    if (!this.state.spectator && unit.destination && unit.moves > 0) {
      const reach = reachableTiles(this.state, unit);
      if (reach.has(tileKey(unit.destination.q, unit.destination.r))) {
        unit.destination = undefined;
      }
    }
    this.selectedUnitId = unitId;
    if (this.coastalRaidUnitId !== unitId) this.coastalRaidUnitId = null;
    this.selectedCityId = null;
    this.selectedTileKey = tileKey(unit.q, unit.r);
    this.updateOverlays();
    this.refresh();
    if (!this.state.spectator && unit.type === 'trader' && unit.tradeRouteId === undefined && !unit.tradeRouteLockedUntilNextTurn && unit.moves > 0) {
      this.openTradeRoutePicker(unit.id);
    }
  }

  selectCity(cityId: number): void {
    this.pendingMove = null;
    this.tileChoice = null;
    this.tilePurchase = null;
    this.pendingAttack = null;
    const city = getCity(this.state, cityId);
    if (!city) return;
    this.selectedCityId = cityId;
    this.selectedUnitId = null;
    this.rebaseUnitId = null;
    this.coastalRaidUnitId = null;
    this.selectedTileKey = tileKey(city.q, city.r);
    this.updateOverlays();
    this.refresh();
  }

  selectTile(tile: Tile): void {
    this.pendingMove = null;
    this.tileChoice = null;
    this.tilePurchase = null;
    this.pendingAttack = null;
    this.selectedUnitId = null;
    this.selectedCityId = null;
    this.coastalRaidUnitId = null;
    this.rebaseUnitId = null;
    this.selectedTileKey = tileKey(tile.q, tile.r);
    this.updateOverlays();
    this.refresh();
  }

  /** Units that can still act this turn and have not already been moved/acted. */
  movableUnits(): Unit[] {
    return this.state.units
      .filter((u) => u.owner === this.state.humanCiv && unitAwaitsOrders(u))
      .sort((a, b) => a.id - b.id);
  }

  selectNextUnit(): void {
    const units = this.movableUnits();
    if (units.length === 0) {
      toast('No units need orders. End your turn when ready.', 'info');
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
    sel.paradropTiles = new Set();
    sel.rebaseTiles = new Set();
    sel.patrolTiles = new Set();
    sel.rangeTiles = new Set();
    sel.attackUnits = new Set();
    sel.attackCities = new Set();
    sel.attackDistricts = new Set();
    sel.airPillageTiles = new Set();
    sel.placementTiles = new Set();
    sel.placementInvalidTiles = new Set();
    sel.placementYields = new Map();
    sel.buyingTiles = !!this.tilePurchase;
    if (this.state.spectator) {
      this.renderer.invalidate();
      return;
    }
    if (this.tilePurchase) {
      const city = getCity(this.state, this.tilePurchase.cityId);
      if (city?.owner === this.state.humanCiv) {
        for (const { q, r } of hexSpiral(city.q, city.r, 3)) {
          const tile = getTile(this.state, q, r);
          if (tile && !cityTilePurchaseBlocker(this.state, city, tile)) sel.placementTiles.add(tileKey(q, r));
        }
      }
    }
    if (unit && unit.moves > 0) {
      sel.moveTiles = movementTiles(this.state, unit);
      for (const tile of paradropTargets(this.state, unit)) sel.paradropTiles.add(tileKey(tile.q, tile.r));
    }
    if (this.rebaseUnitId !== null) {
      const rebasingUnit = this.state.units.find((candidate) => candidate.id === this.rebaseUnitId);
      if (!rebasingUnit) this.rebaseUnitId = null;
      else for (const target of aircraftRebaseTiles(this.state, rebasingUnit)) sel.rebaseTiles.add(tileKey(target.q, target.r));
    }
    if (this.patrolUnitId !== null) {
      const patrollingUnit = this.state.units.find((candidate) => candidate.id === this.patrolUnitId);
      if (!patrollingUnit) this.patrolUnitId = null;
      else for (const target of aircraftPatrolTiles(this.state, patrollingUnit)) sel.patrolTiles.add(tileKey(target.q, target.r));
    }
    if (this.airPillageUnitId !== null) {
      const bomber = this.state.units.find((candidate) => candidate.id === this.airPillageUnitId);
      if (!bomber) this.airPillageUnitId = null;
      else for (const target of airPillageTargets(this.state, bomber)) sel.airPillageTiles.add(tileKey(target.q, target.r));
    }
    if (unit) {
      // Attack envelope: every tile the selected unit could shoot into right now.
      const human = this.human;
      const from = getTile(this.state, unit.q, unit.r);
      const range = attackRange(this.state, unit);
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
      for (const district of targets.districts) sel.attackDistricts.add(tileKey(district.q, district.r));
      if (unit.type === 'naturalist' || unit.type === 'mountie') {
        for (const site of validNationalParkFootprints(this.state, unit)) {
          for (const tile of site) sel.placementTiles.add(tileKey(tile.q, tile.r));
        }
      }
    }
    if (this.placement) {
      const city = getCity(this.state, this.placement.cityId);
      if (city) {
        for (const t of this.state.tiles) {
          const ok = this.placement.kind === 'district'
            ? districtPlacementValid(this.state, city, t, this.placement.id as never)
            : wonderPlacementValid(this.state, city, t, WONDER_BY_ID[this.placement.id]);
          const key = tileKey(t.q, t.r);
          if (ok) {
            sel.placementTiles.add(key);
            if (this.placement.kind === 'district') {
              sel.placementYields.set(key, previewDistrictAdjacencyYields(this.state, city, t, this.placement.id as DistrictType));
            }
          } else if (this.placement.kind === 'district' && t.cityId === city.id &&
              tileKey(t.q, t.r) !== tileKey(city.q, city.r)) {
            sel.placementInvalidTiles.add(key);
          }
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
    if (this.state.spectator) {
      if (this.state.spectatorViewAll) { this.clearSelection(); return; }
      const civId = this.state.humanCiv;
      const ownCity = cityAt(this.state, tile.q, tile.r);
      const ownUnits = unitsAt(this.state, tile.q, tile.r).filter((unit) => unit.owner === civId);
      if (ownCity?.owner === civId && ownUnits.length || ownUnits.length > 1) {
        this.tileChoice = { q: tile.q, r: tile.r };
        this.selectedTileKey = tileKey(tile.q, tile.r);
        this.updateOverlays();
        this.refresh();
      } else if (ownCity?.owner === civId) this.selectCity(ownCity.id);
      else if (ownUnits[0]) this.selectUnit(ownUnits[0].id);
      else {
        this.selectedUnitId = null;
        this.selectedCityId = null;
        this.selectedTileKey = tileKey(tile.q, tile.r);
        this.updateOverlays();
        this.refresh();
      }
      return;
    }
    if (this.tilePurchase) {
      const city = getCity(this.state, this.tilePurchase.cityId);
      if (!city || city.owner !== this.state.humanCiv) { this.cancelTilePurchase(); return; }
      const blocker = cityTilePurchaseBlocker(this.state, city, tile);
      this.tilePurchase.target = blocker ? null : tile;
      this.selectedTileKey = blocker ? tileKey(city.q, city.r) : tileKey(tile.q, tile.r);
      if (blocker) toast(blocker, 'info');
      this.updateOverlays();
      this.refresh();
      return;
    }

    if (this.airPillageUnitId !== null) {
      const bomber = this.state.units.find((candidate) => candidate.id === this.airPillageUnitId);
      if (bomber && this.renderer.selection.airPillageTiles.has(tileKey(tile.q, tile.r))) this.previewAirPillage(bomber, tile);
      this.airPillageUnitId = null;
      this.updateOverlays();
      this.refresh();
      return;
    }
    if (this.pendingAttack) this.cancelAttack();
    if (this.placement) {
      this.tryPlace(tile);
      return;
    }
    const human = this.human;
    const selected = this.selectedUnitId !== null ? this.state.units.find((u) => u.id === this.selectedUnitId) : undefined;
    const cityHere = cityAt(this.state, tile.q, tile.r);
    const unitsHere = unitsAt(this.state, tile.q, tile.r).filter((u) => unitVisibleToCiv(this.state, u, human.id));

    if (this.rebaseUnitId !== null) {
      const rebasingUnit = this.state.units.find((candidate) => candidate.id === this.rebaseUnitId);
      if (rebasingUnit && this.renderer.selection.rebaseTiles.has(tileKey(tile.q, tile.r))) {
        const result = rebaseAircraftAction(this.state, rebasingUnit.id, tile.q, tile.r);
        if (!result.ok) toast(result.reason ?? 'Cannot rebase aircraft there.', 'bad');
        else this.selectedTileKey = tileKey(tile.q, tile.r);
      }
      this.rebaseUnitId = null;
      this.updateOverlays();
      this.refresh();
      return;
    }

    if (this.patrolUnitId !== null) {
      const patrollingUnit = this.state.units.find((candidate) => candidate.id === this.patrolUnitId);
      if (patrollingUnit && this.renderer.selection.patrolTiles.has(tileKey(tile.q, tile.r))) {
        const result = patrolAircraftAction(this.state, patrollingUnit.id, tile.q, tile.r);
        if (!result.ok) toast(result.reason ?? 'Cannot deploy fighter on Patrol.', 'bad');
        else this.selectedTileKey = tileKey(tile.q, tile.r);
      }
      this.patrolUnitId = null;
      this.updateOverlays();
      this.refresh();
      return;
    }

    if (selected && selected.hp > 0) {
      if (this.coastalRaidUnitId === selected.id) {
        const result = pillageImprovementAction(this.state, selected.id, tile.q, tile.r);
        if (!result.ok) toast(result.reason ?? 'Cannot raid this tile.', 'bad');
        else this.coastalRaidUnitId = null;
        this.updateOverlays();
        this.refresh();
        return;
      }
      const distToTile = tileDistance(getTile(this.state, selected.q, selected.r)!, tile);
      const directSupportTarget = selected && UNIT_BY_ID[selected.type]?.canAttackSupportDirectly
        ? unitsHere.find((u) => u.owner !== human.id && UNIT_BY_ID[u.type]?.class === 'support') : undefined;
      const enemyHere = directSupportTarget ?? unitsHere.find((u) => u.owner !== human.id);
      const enemyCity = cityHere && cityHere.owner !== human.id ? cityHere : undefined;
      const enemyDefensibleDistrict = tile.owner !== undefined && tile.owner !== human.id && tile.district?.complete && !tile.district.pillaged &&
        (tile.district.type === 'encampment' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'encampment');

      if (enemyDefensibleDistrict) {
        this.previewAttack(selected, tile);
        return;
      }

      if (enemyCity) {
        this.previewAttack(selected, enemyCity);
        return;
      }
      if (enemyHere) {
        this.previewAttack(selected, enemyHere);
        return;
      }

      if (selected.type === 'specOps' && this.renderer.selection.paradropTiles.has(tileKey(tile.q, tile.r))) {
        const result = paradropUnitAction(this.state, selected.id, tile.q, tile.r);
        if (!result.ok) toast(result.reason ?? 'Cannot paradrop there.', 'bad');
        this.selectedTileKey = tileKey(selected.q, selected.r);
        this.updateOverlays();
        this.refresh();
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
      if (selected.type === 'trader') {
        this.selectedTileKey = tileKey(tile.q, tile.r);
        this.updateOverlays();
        this.refresh();
        return;
      }
      this.tileChoice = null;
      this.pendingMove = { unitId: selected.id, q: tile.q, r: tile.r };
      this.selectedTileKey = tileKey(tile.q, tile.r);
      this.updateOverlays();
      this.refresh();
      return;
    }

    // No unit selected: select a city, unit, or tile.
    const ownUnits = unitsHere.filter((unit) => unit.owner === human.id);
    if (ownUnits.length > 1 || (cityHere?.owner === human.id && ownUnits.length > 0)) {
      this.pendingMove = null;
      this.tileChoice = { q: tile.q, r: tile.r };
      this.selectedTileKey = tileKey(tile.q, tile.r);
      this.updateOverlays();
      this.refresh();
      return;
    }
    if (cityHere) {
      this.selectCity(cityHere.id);
      return;
    }
    const ownUnit = ownUnits[0];
    if (ownUnit) {
      this.selectUnit(ownUnit.id);
      return;
    }
    this.selectTile(tile);
  }

  private previewAttack(unit: Unit, target: Unit | City | Tile, requestedMode?: UnitAttackMode): void {
    const owner = target.owner;
    if (owner === undefined) return;
    const isDistrict = 'terrain' in target;
    const isCity = 'pop' in target;
    const isUnit = !isDistrict && !isCity;
    const from = getTile(this.state, unit.q, unit.r);
    const unitDef = UNIT_BY_ID[unit.type];
    const hybridAttack = unitDef?.class === 'melee' && !!unitDef.strength && !!unitDef.rangedStrength;
    const mode = hybridAttack ? requestedMode ?? 'ranged' : undefined;
    const modeOptions: UnitAttackMode[] = hybridAttack && hexDistance(unit.q, unit.r, target.q, target.r) === 1
      ? ['melee', 'ranged'] : hybridAttack ? ['ranged'] : [];
    const range = attackRange(this.state, unit, mode);
    if (!from || !range) return;

    let warWarning: string | undefined;
    if (owner >= 0 && !this.human.diplomacy[owner]?.war) {
      const declaration = canDeclareWar(this.state, unit.owner, owner);
      if (!declaration.ok) {
        toast(declaration.reason ?? 'Cannot declare war on this civilization.', 'info');
        return;
      }
      const targetCiv = getCiv(this.state, owner);
      if (!targetCiv) return;
      const envoys = targetCiv.isCityState ? this.human.envoysSent[owner] ?? 0 : 0;
      warWarning = `Declares war on ${civName(targetCiv)}${envoys ? ` · lose ${envoys} Envoy${envoys === 1 ? '' : 's'}` : ''}`;
    }

    if (hexDistance(unit.q, unit.r, target.q, target.r) > range &&
        !(isUnit && canAttackUnit(this.state, unit, target as Unit, true, mode))) {
      const path = unit.moves > 0 ? findPathToAdjacent(this.state, unit, target.q, target.r) : null;
      const destination = path?.tiles.at(-1);
      if (destination) {
        this.tileChoice = null;
        this.pendingMove = { unitId: unit.id, q: destination.q, r: destination.r };
        this.selectedTileKey = tileKey(destination.q, destination.r);
        this.updateOverlays();
        this.refresh();
      }
      toast('Move into range to preview this attack.', 'info');
      return;
    }

    const canAttack = () => isDistrict ? canAttackDefensibleDistrict(this.state, unit, target, true, mode)
      : isCity ? canAttackCity(this.state, unit, target, true, mode)
      : canAttackUnit(this.state, unit, target, true, mode);
    if (!canAttack()) {
      toast('That unit cannot attack this target from its current position.', 'info');
      return;
    }

    const attacker: AttackHealth = { name: UNIT_BY_ID[unit.type]?.name ?? unit.type, current: unit.hp, remaining: unit.hp, max: 100 };
    const health = [attacker];
    const minimumHp = attackUsesRanged(unit, mode) && (isCity || isDistrict) ? 1 : 0;
    let note: string | undefined;
    if (isDistrict) {
      const prediction = defensibleDistrictCombatPreview(this.state, unit, target, mode);
      const district = target.district!;
      const hp = district.hp ?? 100;
      const city = target.cityId === undefined ? undefined : getCity(this.state, target.cityId);
      const wallHp = district.outerDefenseHp ?? (city ? outerDefenseHp(city) : 0);
      attacker.remaining = Math.max(0, unit.hp - prediction.retaliation - prediction.interceptionDamage);
      if (UNIT_BY_ID[unit.type]?.class === 'airBomber' && attacker.remaining < 50) {
        note = 'The bomber would finish below 50 HP, so it cannot damage the target.';
      }
      health.push({ name: DISTRICT_BY_ID[district.type]?.name ?? 'Encampment', current: hp, remaining: Math.max(minimumHp, hp - prediction.districtDamage), max: Math.max(100, hp) });
      if (wallHp > 0) health.push({ name: 'Defenses', current: wallHp, remaining: Math.max(0, wallHp - prediction.wallDamage), max: city ? outerDefenseMaxHp(city) : wallHp });
    } else {
      const prediction = combatPrediction(this.state, unit, target, mode);
      const def = isCity ? undefined : UNIT_BY_ID[target.type];
      const directSupportAttack = def?.class === 'support' && UNIT_BY_ID[unit.type]?.canAttackSupportDirectly;
      const combatTarget = isCity || directSupportAttack || !!(def?.strength || def?.rangedStrength || def?.bombardStrength);
      let remaining = Math.max(minimumHp, target.hp - (isCity ? prediction.estimatedCityDamage : prediction.estimatedDamage));
      attacker.remaining = Math.max(0, unit.hp - prediction.estimatedRetaliation - prediction.estimatedInterceptionDamage);
      if (UNIT_BY_ID[unit.type]?.class === 'airBomber' && attacker.remaining < 50) {
        note = 'The bomber would finish below 50 HP, so it cannot damage the target.';
      }
      if (combatTarget) {
        const captureChance = !isCity ? unitCaptureChance(unit, target, this.state) : 0;
        if (captureChance > 0) note = unit.type === 'eagleWarrior'
          ? `${captureChance}% chance to create a Builder on defeat`
          : `${captureChance}% chance to capture the Cavalry unit on defeat`;
      } else if (def?.class === 'settler' || def?.class === 'builder') {
        remaining = 100;
        note = 'Civilian will be captured';
      } else if (!isCity && (def?.class === 'greatPerson' || def?.class === 'naturalist' || def?.class === 'archaeologist')) {
        remaining = nearestCityRefuge(this.state, target) ? target.hp : 0;
        note = remaining ? 'Civilian will retreat' : 'Civilian will be destroyed';
      } else {
        remaining = 0;
        note = 'Target will be removed';
      }
      health.push({ name: isCity ? target.name : def?.name ?? target.type, current: target.hp, remaining, max: isCity ? 200 : 100 });
      if (isCity) {
        const wallHp = outerDefenseHp(target);
        if (wallHp > 0) health.push({ name: 'Defenses', current: wallHp, remaining: Math.max(0, wallHp - prediction.estimatedWallDamage), max: outerDefenseMaxHp(target) });
      }
    }

    this.showAttackPreview({
      q: target.q, r: target.r, health, note, warWarning, mode, modeOptions,
      selectMode: hybridAttack ? (selectedMode) => this.previewAttack(unit, target, selectedMode) : undefined,
      execute: () => {
        if (target.owner !== owner || !canAttack()) {
          toast('That target is no longer available.', 'info');
          return;
        }
        if (warWarning && !this.human.diplomacy[owner]?.war) {
          const result = declareWarAction(this.state, owner);
          if (!result.ok) { toast(result.reason ?? 'Could not declare war.', 'bad'); return; }
        }
        const result = isDistrict ? attackDefensibleDistrictAction(this.state, unit.id, target.q, target.r, mode)
          : isCity ? attackCityAction(this.state, unit.id, target.id, mode)
          : attackUnitAction(this.state, unit.id, target.id, mode);
        if (!result.ok) toast(result.reason ?? 'Cannot attack that target.', 'bad');
        else if (result.combat) {
          const c = result.combat;
          const outcome = c.cityCaptured ? ' · city captured' : c.captured ? ' · unit captured' : c.killed ? ' · target defeated' : '';
          toast(`Combat · dealt ${c.defenderDamage ?? 0} damage${c.attackerDamage ? ` · took ${c.attackerDamage}` : ''}${outcome}`, 'war', 4500);
        }
        else if (isCity && target.owner === unit.owner && owner !== unit.owner &&
          (canLiberateCityAction(this.state, target.id).ok || canRazeCityAction(this.state, target.id).ok)) {
          this.openCityCaptureChoice(target.id);
        }
        this.selectedTileKey = tileKey(unit.q, unit.r);
      },
    });
  }

  private previewAirPillage(unit: Unit, target: Tile): void {
    const owner = target.owner;
    if (owner === undefined) return;
    const targetCiv = owner >= 0 ? getCiv(this.state, owner) : undefined;
    const warWarning = targetCiv && !this.human.diplomacy[owner]?.war
      ? `Declares war on ${civName(targetCiv)}` : undefined;
    const building = target.district?.buildings
      .filter((id) => !(target.district?.pillagedBuildings ?? []).includes(id))
      .sort((a, b) => (BUILDING_BY_ID[b]?.cost ?? 0) - (BUILDING_BY_ID[a]?.cost ?? 0))[0];
    const label = building ? BUILDING_BY_ID[building]?.name ?? building :
      target.improvement ? (IMPROVEMENT_BY_ID[target.improvement]?.name ?? target.improvement) : 'District improvement';
    const hasSuperfortress = unit.promotions.includes('superfortress');
    this.showAttackPreview({
      q: target.q, r: target.r, health: [], missionLabel: 'Strategic Bombing', icon: '💣',
      note: `${label} will be pillaged with no material reward.${hasSuperfortress ? '' : ' The Bomber must remain at 50 HP or more after interception.'}`,
      warWarning,
      execute: () => {
        if (!airPillageTargets(this.state, unit).some((tile) => tile.q === target.q && tile.r === target.r)) {
          toast('That tile can no longer be pillaged by air.', 'info');
          return;
        }
        if (warWarning && !this.human.diplomacy[owner]?.war) {
          const result = declareWarAction(this.state, owner);
          if (!result.ok) { toast(result.reason ?? 'Could not declare war.', 'bad'); return; }
        }
        const result = airPillageAction(this.state, unit.id, target.q, target.r);
        if (!result.ok) toast(result.reason ?? 'Air pillage failed.', 'bad');
        this.selectedTileKey = tileKey(unit.q, unit.r);
      },
    });
  }

  private showAttackPreview(attack: PendingAttack): void {
    this.pendingMove = null;
    this.tileChoice = null;
    this.pendingAttack = attack;
    this.selectedTileKey = tileKey(attack.q, attack.r);
    this.updateOverlays();
    this.refresh();
  }

  private cancelAttack(): void {
    this.pendingAttack = null;
    const unit = this.state.units.find((candidate) => candidate.id === this.selectedUnitId);
    if (unit) this.selectedTileKey = tileKey(unit.q, unit.r);
    this.updateOverlays();
    this.refresh();
  }

  private openCityCaptureChoice(cityId: number): void {
    const city = getCity(this.state, cityId);
    if (!city) return;
    const mayLiberate = canLiberateCityAction(this.state, cityId).ok;
    const mayRaze = canRazeCityAction(this.state, cityId).ok;
    if (!mayLiberate && !mayRaze) return;
    const originalOwner = this.state.civs.find((civ) => civ.id === city.originalOwner);
    const dialog = modal(`Capture ${city.name}`);
    dialog.body.append(
      el('p', { className: 'small muted', text: `Choose whether to keep ${city.name}${mayLiberate && originalOwner ? `, liberate it to ${originalOwner.leader},` : ''}${mayRaze ? ', or raze it' : ''}.` }),
      el('div', { className: 'modal-actions' },
        button('Keep City', 'btn btn-ghost', () => dialog.close()),
        mayLiberate ? button('🏳️ Liberate', 'btn btn-primary', () => {
          const result = liberateCityAction(this.state, cityId);
          dialog.close();
          if (!result.ok) toast(result.reason ?? 'Cannot liberate this city.', 'bad');
          else toast(`${city.name} liberated to ${originalOwner?.leader}.`, 'good');
          this.updateOverlays();
          this.refresh();
        }) : null,
        mayRaze ? button('🔥 Raze City', 'btn btn-danger', () => {
          const result = razeCityAction(this.state, cityId);
          dialog.close();
          if (!result.ok) toast(result.reason ?? 'Cannot raze this city.', 'bad');
          else toast(`${city.name} was razed.`, 'bad');
          this.updateOverlays();
          this.refresh();
        }) : null,
      ),
    );
  }

  // -------------------------------------------------------------------------
  // Placement
  // -------------------------------------------------------------------------

  enterTilePurchase(cityId: number): void {
    const city = getCity(this.state, cityId);
    if (!city || city.owner !== this.state.humanCiv || this.busy) return;
    this.placement = null;
    this.pendingMove = null;
    this.pendingAttack = null;
    this.tileChoice = null;
    this.coastalRaidUnitId = null;
    this.selectedUnitId = null;
    this.selectedCityId = city.id;
    this.selectedTileKey = tileKey(city.q, city.r);
    this.tilePurchase = { cityId, target: null };
    this.focus(city.q, city.r, true);
    this.updateOverlays();
    this.refresh();
  }

  private cancelTilePurchase(): void {
    const cityId = this.tilePurchase?.cityId;
    this.tilePurchase = null;
    const city = cityId === undefined ? undefined : getCity(this.state, cityId);
    if (city?.owner === this.state.humanCiv) this.selectCity(city.id);
    else this.clearSelection();
  }

  enterPlacement(p: Placement): void {
    this.tilePurchase = null;
    this.pendingAttack = null;
    this.placement = p;
    this.selectedCityId = p.cityId;
    this.selectedUnitId = null;
    const city = getCity(this.state, p.cityId);
    if (city) {
      const fit = Math.min(1.2, Math.max(0.55, Math.min(this.renderer.width, this.renderer.height) / (38 * 7.5)));
      this.renderer.centerOn(city.q, city.r, fit);
      this.selectedTileKey = tileKey(city.q, city.r);
    }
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
      ? districtPlacementValid(this.state, city, tile, this.placement.id as DistrictType)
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
    const placement = this.placement;
    const result = placement.payWithFaith && placement.kind === 'district'
      ? buyFaithDistrictAction(this.state, city.id, placement.id as DistrictType, tile.q, tile.r)
      : placement.payWithGold && placement.kind === 'district'
        ? buyGoldDistrictAction(this.state, city.id, placement.id as DistrictType, tile.q, tile.r)
      : setCityProductionAction(this.state, city.id, item);
    if (!result.ok) toast(result.reason ?? 'Could not place the item.', 'bad');
    else toast(placement.payWithFaith || placement.payWithGold ? `${DISTRICT_BY_ID[placement.id as keyof typeof DISTRICT_BY_ID]?.name ?? 'District'} purchased with ${placement.payWithFaith ? 'Faith' : 'Gold'} in ${city.name}.` :
      `${placement.kind === 'district' ? 'District' : 'Wonder'} added to ${city.name}'s production.`, 'good');
    this.placement = null;
    this.updateOverlays();
    this.refresh();
  }

  // -------------------------------------------------------------------------
  // Refresh UI
  // -------------------------------------------------------------------------

  refresh(): void {
    this.renderer.selection.showGrid = this.showGrid;
    this.renderer.selection.showYields = this.showYields;
    this.renderer.selection.showBorders = this.showBorders;
    this.renderer.invalidateMinimap();
    this.renderTopbar();
    this.renderToolbar();
    this.renderUnitPanel();
    this.renderCityPanel();
    this.renderTilePanel();
    this.renderTileActions();
    this.renderPlacementBanner();
    this.handleTurnStartFocus();
    this.handleEarnedChoices();
    if (this.state.winner || this.state.defeated) this.showVictory();
    this.scheduleSpectatorTurn();
  }

  private handleTurnStartFocus(): void {
    if (this.state.turn === this.lastObservedTurn) return;
    const previousTurn = this.lastObservedTurn;
    this.lastObservedTurn = this.state.turn;
    const newest = this.state.notifications
      .filter((notification) => notification.civ === this.human.id && notification.q !== undefined && notification.r !== undefined &&
        notification.turn >= previousTurn &&
        notification.id > this.lastFocusedDefensiveNotificationId &&
        (/attacked your /i.test(notification.text) || /was bombarded by /i.test(notification.text)))
      .sort((a, b) => b.id - a.id)[0];
    if (!newest || newest.q === undefined || newest.r === undefined) return;
    this.lastFocusedDefensiveNotificationId = newest.id;
    this.focus(newest.q, newest.r, true);
  }

  private handleEarnedChoices(): void {
    if (this.state.spectator || document.querySelector('.modal-backdrop')) return;
    const civ = this.human;
    if (civ.freePolicyChangeAvailable) {
      const key = `${this.state.turn}:${civ.policyChangeCostAnchorTurn ?? 0}:${civ.civics.length}`;
      if (key !== this.lastAutoGovernmentPrompt) {
        const unlocked = unlockPolicyReconfigurationAction(this.state);
        if (!unlocked.ok) return;
        this.lastAutoGovernmentPrompt = key;
        openGovernmentPanel(this);
      }
      return;
    }
    if (this.lastEnvoyPromptedCount > civ.envoys) this.lastEnvoyPromptedCount = civ.envoys;
    if (civ.envoys > 0 && civ.envoys > this.lastEnvoyPromptedCount) {
      this.lastEnvoyPromptedCount = civ.envoys;
      openDiplomacyPanel(this);
    }
  }

  private renderTopbar(): void {
    if (this.state.spectator) {
      this.renderSpectatorTopbar();
      return;
    }
    const state = this.state;
    const civ = this.human;
    const livingHotSeatPlayers = (state.humanCivOrder ?? [state.humanCiv]).filter((id) => state.civs[id]?.alive);
    const currentHotSeatPlayer = livingHotSeatPlayers.indexOf(civ.id) + 1;
    const y = civYields(state, civ);
    const diff = state.difficulty;
    clear(this.topbarStatus);
    const unread = state.notifications.filter((n) => n.civ === civ.id && n.id > this.lastNotificationId).length;
    const left = el('div', { className: 'topbar-left' },
      el('button', { className: 'icon-btn menu-btn', text: '☰', title: 'Game menu', onclick: () => this.openPanel('save') }),
      el('div', { className: 'civ-identity' },
        el('span', { className: 'civ-dot', style: { background: civ.color } }),
        el('div', { className: 'civ-id-text' },
          el('strong', { text: civName(civ) }),
          el('span', { className: 'small muted', text: `${civLeader(civ)} · ${ERA_ICON[civ.era] ?? ''} ${eraLabel(civ.era)}${civ.age !== 'normal' ? ` · ${AGE_ICON[civ.age]} ${civ.age}` : ''}` }),
          el('span', { className: 'small muted', text: `World: ${eraLabel(state.worldEra)}${state.worldEraCountdown !== null && state.worldEraCountdown !== undefined ? ` · advances in ${state.worldEraCountdown} turns` : ''}` }),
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
    const routeCapacity = tradeRouteCapacity(state, civ);
    yields.append(el('span', {
      className: 'yield-chip topbar-chip', style: { '--yc': '#b98b53' },
      title: `${civ.tradeRoutes.length} active Trade Routes · capacity ${routeCapacity}`,
    },
    el('span', { className: 'yc-icon', text: '🛤️' }),
    el('span', { className: 'yc-val', text: `${civ.tradeRoutes.length}/${routeCapacity}` }),
    ));
    const co2 = globalCO2(state);
    const climatePoints = climateChangePoints(state);
    const deforestationPct = Math.round((deforestationCO2Multiplier(state) - 1) * 100);
    yields.append(el('span', {
      className: 'yield-chip topbar-chip', style: { '--yc': '#87c66b' },
      title: `Global CO₂ ${fmt(co2)} · ${climatePoints} climate points · Phase ${state.climatePhase ?? 0} · deforestation ${deforestationPct >= 0 ? '+' : ''}${deforestationPct}%`,
    },
    el('span', { className: 'yc-icon', text: '🌍' }),
    el('span', { className: 'yc-val', text: `${climatePoints} · ${fmt(co2)}` }),
    ));

    const needs = this.turnBlockers();
    const movableUnits = this.movableUnits();
    const hasMovable = movableUnits.length > 0;
    const nextLabel = needs.congress ? '🏛️ Vote in Congress' : needs.dedication ? '✨ Choose Dedication' : needs.research ? '🔬 Choose Research' : needs.civic ? '🎭 Choose Civic' : needs.production ? '🏛️ Choose Production' : needs.policies ? '🃏 Fill Policies' : hasMovable ? `➡️ Select Unit (${movableUnits.length})` : 'Next Turn  ›';
    const nextAction = () => {
      if (needs.congress) openDiplomacyPanel(this);
      else if (needs.dedication) this.openDedicationPicker();
      else if (needs.research) this.openPanel('research');
      else if (needs.civic) this.openPanel('civics');
      else if (needs.production) {
        const city = state.cities.find((c) => c.owner === civ.id && c.production.length === 0);
        if (city) openCityPanel(this, city.id);
      } else if (needs.policies) openGovernmentPanel(this);
      else if (hasMovable) this.selectNextUnit();
      else this.endTurn();
    };

    const right = el('div', { className: 'topbar-right' },
      el('button', { className: 'icon-btn', title: 'Focus next city', attrs: { 'aria-label': 'Focus next city' },
        onclick: () => this.focusNextCity() }, icon('🏙️')),
      el('button', {
        className: 'icon-btn notif-btn',
        title: 'Notifications',
        onclick: () => { this.lastNotificationId = Math.max(this.lastNotificationId, ...state.notifications.filter((n) => n.civ === civ.id).map((n) => n.id), 0); this.unread = 0; this.openPanel('notifications'); },
      }, icon('🔔'), unread > 0 ? el('span', { className: 'notif-badge', text: unread > 9 ? '9+' : String(unread) }) : null),
      el('div', { className: 'turn-box' },
        el('div', { className: 'turn-num', text: String(state.turn) }),
        el('div', { className: 'turn-label', text: `/${state.turnLimit}` }),
        (state.humanCivOrder?.length ?? 0) > 1
          ? el('div', { className: 'turn-label', text: `Player ${currentHotSeatPlayer}/${livingHotSeatPlayers.length}` })
          : null,
      ),
      button(nextLabel, `btn ${needs.congress || needs.dedication || needs.research || needs.civic || needs.production || needs.policies ? 'btn-gold' : 'btn-primary'} next-turn`, nextAction, { disabled: this.busy, title: needs.congress ? 'Cast the required World Congress vote' : needs.policies ? 'Fill all Government policy slots before ending the turn' : needs.dedication ? 'Choose this Era’s Dedication' : 'End turn (Space)' }),
      hasMovable && !needs.dedication && !needs.congress ? button('End Turn', 'btn btn-ghost end-turn-alt', () => this.endTurn(), { disabled: this.busy || needs.policies, title: needs.policies ? 'Fill all Government policy slots first' : 'End turn now' }) : null,
    );
    this.topbarStatus.append(left, yields, right);
    void diff;
  }

  private renderSpectatorTopbar(): void {
    const state = this.state;
    clear(this.topbarStatus);
    const followed = this.human;
    const all = !!state.spectatorViewAll;
    const left = el('div', { className: 'topbar-left' },
      el('div', { className: 'civ-identity' },
        el('span', { className: 'civ-dot', style: { background: all ? '#87909a' : followed.color } }),
        el('div', { className: 'civ-id-text' },
          el('strong', { text: all ? 'All civilizations' : `${civName(followed)} · Spectator` }),
          el('span', { className: 'small muted', text: all ? 'Full map · civilization statistics hidden' : `${civLeader(followed)} · ${ERA_ICON[followed.era] ?? ''} ${eraLabel(followed.era)}` }),
        ),
      ),
    );
    const yields = el('div', { className: 'topbar-yields' });
    if (all) {
      for (const [name, glyph] of [['science', '🔬'], ['culture', '🎭'], ['faith', '🕊️'], ['gold', '🪙'], ['trade routes', '🛤️'], ['world', '🌍']]) {
        yields.append(el('span', { className: 'yield-chip topbar-chip', title: name },
          el('span', { className: 'yc-icon', text: glyph }), el('span', { className: 'yc-val', text: '?' })));
      }
    } else {
      const y = civYields(state, followed);
      const values: [string, number, string][] = [
        ['science', y.science, YIELD_ICON.science], ['culture', y.culture, YIELD_ICON.culture],
        ['faith', y.faithIncome, YIELD_ICON.faith], ['gold', y.goldIncome, YIELD_ICON.gold],
        ['treasury', followed.gold, '🪙'], ['faith stored', followed.faith, '🕊️'],
        ['trade routes', followed.tradeRoutes.length, '🛤️'],
      ];
      for (const [label, value, glyph] of values) yields.append(el('span', {
        className: 'yield-chip topbar-chip', title: label,
        style: { '--yc': YIELD_COLOR[label as keyof typeof YIELD_COLOR] ?? '#c2ad86' },
      }, el('span', { className: 'yc-icon', text: glyph }), el('span', { className: 'yc-val', text: fmt(value, 1) })));
    }
    const follow = el('select', { className: 'select spectator-select', attrs: { 'aria-label': 'Nation to follow' }, onchange: (event) => {
      const value = (event.target as HTMLSelectElement).value;
      state.spectatorViewAll = value === 'all';
      if (value !== 'all') state.humanCiv = Number(value);
      this.selectedUnitId = null;
      this.selectedCityId = null;
      this.selectedTileKey = null;
      this.updateOverlays();
      this.focusInitial();
      this.refresh();
    } },
      el('option', { text: '🌐 All · full map', attrs: { value: 'all' } }),
      ...state.civs.filter((civ) => !civ.isCityState).map((civ) => el('option', {
        text: `${civ.alive ? '👁️' : '☠️'} ${civName(civ)}`, attrs: { value: String(civ.id) },
      })),
    );
    follow.value = all ? 'all' : String(state.humanCiv);
    const hasHumanPlayers = (state.humanCivOrder?.length ?? 0) > 0;
    const delay = el('select', { className: 'select spectator-select', attrs: { 'aria-label': 'Seconds between turns' }, onchange: (event) => {
      state.spectatorAutoTurnSeconds = Number((event.target as HTMLSelectElement).value);
      this.cancelSpectatorTimer();
      this.scheduleSpectatorTurn();
    } },
      ...[0, 2, 5, 10, 20, 30, 60].map((seconds) => el('option', {
        text: seconds === 0 ? 'Paused' : `${seconds}s / turn`, attrs: { value: String(seconds) },
      })),
    );
    delay.value = String(state.spectatorAutoTurnSeconds ?? 5);
    delay.disabled = hasHumanPlayers;
    const right = el('div', { className: 'topbar-right spectator-controls' },
      el('label', { className: 'field spectator-field' }, el('span', { text: 'Follow' }), follow),
      el('label', { className: 'field spectator-field' }, el('span', { text: hasHumanPlayers ? 'Waiting for players' : 'Turn speed' }), delay),
      el('div', { className: 'turn-box' }, el('div', { className: 'turn-num', text: String(state.turn) }), el('div', { className: 'turn-label', text: `/${state.turnLimit}` })),
    );
    this.topbarStatus.append(left, yields, right);
  }

  private cancelSpectatorTimer(): void {
    if (this.spectatorTimer !== null) window.clearTimeout(this.spectatorTimer);
    this.spectatorTimer = null;
  }

  private scheduleSpectatorTurn(): void {
    if (!this.state.spectator || this.spectatorTimer !== null || this.busy || this.state.winner || this.state.defeated ||
      (this.state.humanCivOrder?.length ?? 0) > 0 || (this.state.spectatorAutoTurnSeconds ?? 0) <= 0) return;
    this.spectatorTimer = window.setTimeout(() => {
      this.spectatorTimer = null;
      if (!this.state.spectator || this.state.winner || this.state.defeated) return;
      this.busy = true;
      this.busyOverlay.classList.remove('hidden');
      window.setTimeout(() => {
        try {
          advanceGameTurn(this.state);
          autosave(this.state);
        } catch (error) {
          console.error(error);
          this.state.spectatorAutoTurnSeconds = 0;
          toast('Spectator simulation stopped because the turn could not be completed.', 'bad', 6000);
        } finally {
          this.busy = false;
          this.busyOverlay.classList.add('hidden');
          this.refresh();
        }
      }, 30);
    }, Math.max(0, this.state.spectatorAutoTurnSeconds ?? 5) * 1000);
  }

  private turnBlockers(): { congress: boolean; dedication: boolean; research: boolean; civic: boolean; production: boolean; policies: boolean } {
    const civ = this.human;
    const congress = !!this.state.worldCongressNobelProposal && !this.state.worldCongressNobelProposal.votes[civ.id];
    const dedication = gameHasExpansion(this.state, 'riseAndFall') && !!civ.dedicationPending;
    const research = !civ.researching && availableTechs(this.state, civ).length > 0;
    const civic = !civ.civic && availableCivics(this.state, civ).length > 0;
    const production = this.state.cities.some((c) => c.owner === civ.id && c.production.length === 0);
    const policies = !!policySlotsBlocker(this.state, civ);
    return { congress, dedication, research, civic, production, policies };
  }

  private openDedicationPicker(): void {
    const civ = this.human;
    if (!gameHasExpansion(this.state, 'riseAndFall') || !civ.dedicationPending) return;
    const options = dedicationsAvailableInEra(this.state.worldEra);
    const needed = requiredDedicationCount(civ.age);
    const chosen = new Set<string>();
    const handle = modal(`${civ.age === 'heroic' ? 'Heroic Age' : `${civ.age[0].toUpperCase()}${civ.age.slice(1)} Age`} Dedication`, { wide: true, className: 'modal-wide' });
    const render = () => {
      handle.body.replaceChildren(
        el('p', { className: 'muted', text: `Choose ${needed} different Dedication${needed === 1 ? '' : 's'} for the ${this.state.worldEra} World Era.` }),
      );
      for (const option of options) {
        const selected = chosen.has(option.id);
        const effect = civ.age === 'golden' || civ.age === 'heroic' ? option.goldenEffect : option.normalEffect;
        const card = button(selected ? `✓ ${option.name}` : option.name,
          `btn ${selected ? 'btn-primary' : 'btn-ghost'} dedication-choice`, () => {
            if (selected) chosen.delete(option.id);
            else if (chosen.size < needed) chosen.add(option.id);
            render();
          });
        handle.body.append(el('div', { className: `option-row ${selected ? 'selected' : ''}` },
          el('div', { className: 'option-main' }, el('strong', { text: option.name }), el('div', { className: 'small muted', text: effect })),
          card,
        ));
      }
      handle.body.append(el('div', { className: 'modal-actions' },
        button(`Choose ${chosen.size}/${needed}`, 'btn btn-primary', () => {
          const result = selectDedicationsAction(this.state, [...chosen]);
          if (!result.ok) { toast(result.reason ?? 'Cannot choose these Dedications.', 'bad'); return; }
          handle.close();
          autosave(this.state);
          this.refresh();
        }, { disabled: chosen.size !== needed }),
      ));
    };
    render();
  }

  private renderToolbar(): void {
    const scroll = this.toolbar.scrollLeft;
    clear(this.toolbar);
    if (this.state.spectator) { this.toolbar.classList.add('hidden'); return; }
    this.toolbar.classList.remove('hidden');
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
    ];
    for (const item of items) {
      this.toolbar.append(el('button', {
        className: `tool-btn ${item.badge ? 'has-badge' : ''}`,
        title: item.label,
        attrs: { 'aria-label': item.label },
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
      attrs: { 'aria-label': 'Next unit' },
      onclick: () => this.selectNextUnit(),
    }, el('span', { className: 'tool-ico', text: '➡️' }), el('span', { className: 'tool-label', text: `Next unit${movable ? ` (${movable})` : ''}` })));
    this.toolbar.scrollLeft = scroll;
  }

  private renderTileActions(): void {
    clear(this.tileActions);
    if (this.state.spectator) {
      if (this.state.spectatorViewAll || !this.tileChoice) { this.tileActions.classList.add('hidden'); return; }
      const { q, r } = this.tileChoice;
      const units = unitsAt(this.state, q, r).filter((unit) => unit.owner === this.state.humanCiv);
      const city = cityAt(this.state, q, r);
      const showCity = city?.owner === this.state.humanCiv;
      const rows: HTMLElement[] = [];
      if (showCity) rows.push(el('button', {
        className: 'tile-action-btn move', title: `Inspect ${city!.name}`, attrs: { 'aria-label': `Inspect city ${city!.name}` },
        onclick: () => this.selectCity(city!.id),
      }, span('', '🏛️')));
      for (const unit of units) {
        const def = UNIT_BY_ID[unit.type];
        rows.push(el('button', {
          className: 'tile-action-btn', title: `Inspect ${def?.name ?? 'unit'}`, attrs: { 'aria-label': `Inspect ${def?.name ?? 'unit'}` },
          onclick: () => this.selectUnit(unit.id),
        }, iconGlyph(unitDisplayIcon(unit.type, def?.class))));
      }
      rows.push(el('button', { className: 'tile-action-btn', title: 'Close', onclick: () => {
        this.tileChoice = null;
        this.updateOverlays();
        this.refresh();
      } }, span('', '✕')));
      this.tileActions.classList.remove('hidden');
      this.tileActions.append(...rows);
      this.positionTileActions();
      return;
    }
    const attack = this.pendingAttack;
    this.tileActions.classList.toggle('attack-preview', !!attack);
    if (attack) {
      this.tileActions.classList.remove('hidden');
      const health = attack.health.map(({ name, current, remaining, max }, index) => {
        const range = Math.max(1, max, current, remaining);
        return el('div', { className: `attack-health attack-health-${index}` },
          el('div', { className: 'attack-health-label' },
            el('span', { className: 'attack-health-name', text: name, title: name }),
            el('strong', { text: `${Math.round(current)} → ${Math.round(remaining)} HP` }),
          ),
          el('progress', {
            attrs: { max: range, value: remaining, 'aria-label': `${name}: estimated remaining health ${Math.round(remaining)} of ${range}` },
          }),
        );
      });
      this.tileActions.append(
        el('div', { className: 'attack-preview-head' },
          el('span', { className: 'small muted', text: attack.health.length
            ? `Estimated HP after attack${attack.mode ? ` · ${attack.mode} attack` : ''}`
            : `Confirm ${attack.missionLabel ?? 'attack'}` }),
          el('div', { className: 'attack-preview-buttons' },
            el('button', {
              className: 'tile-action-btn attack', title: attack.warWarning ? 'Declare war and attack' : `Confirm ${attack.missionLabel ?? 'attack'}`,
              attrs: { 'aria-label': attack.warWarning ? 'Declare war and attack' : `Confirm ${attack.missionLabel ?? 'attack'}` },
              onclick: () => {
                if (this.busy || this.pendingAttack !== attack) return;
                this.pendingAttack = null;
                attack.execute();
                this.updateOverlays();
                this.refresh();
              },
            }, attack.icon ?? '⚔️'),
            el('button', {
              className: 'tile-action-btn', title: 'Cancel attack',
              attrs: { 'aria-label': 'Cancel attack' }, onclick: () => this.cancelAttack(),
            }, '✕'),
          ),
        ),
        ...(attack.modeOptions && attack.modeOptions.length > 1 && attack.selectMode
          ? [el('div', { className: 'attack-mode-options', attrs: { 'aria-label': 'Choose attack mode' } },
            ...attack.modeOptions.map((mode) => el('button', {
              className: `attack-mode-option ${attack.mode === mode ? 'selected' : ''}`,
              attrs: { 'aria-pressed': attack.mode === mode, 'aria-label': `${mode === 'melee' ? 'Melee' : 'Ranged'} attack` },
              onclick: () => {
                if (this.busy || this.pendingAttack !== attack || attack.mode === mode) return;
                attack.selectMode?.(mode);
              },
            }, `${mode === 'melee' ? '⚔️ Melee' : '🏹 Ranged'}`)),
          )] : []),
        ...health,
      );
      if (attack.note) this.tileActions.append(el('div', { className: 'small muted attack-preview-note', text: attack.note }));
      if (attack.warWarning) this.tileActions.append(el('div', { className: 'small attack-preview-warning', text: attack.warWarning }));
      this.positionTileActions();
      return;
    }


    if (this.tilePurchase) {
      const { cityId, target } = this.tilePurchase;
      const city = getCity(this.state, cityId);
      if (!target || !city || city.owner !== this.state.humanCiv) {
        this.tileActions.classList.add('hidden');
        return;
      }
      const cost = cityTilePurchaseCost(this.state, city, target);
      const blocker = cityTilePurchaseBlocker(this.state, city, target);
      const canAfford = this.human.gold >= cost;
      this.tileActions.classList.remove('hidden');
      this.tileActions.append(
        button(`🪙 Buy · ${cost}`, 'btn btn-gold btn-sm', () => {
          if (this.busy || this.tilePurchase?.target !== target) return;
          const result = purchaseCityTileAction(this.state, cityId, target.q, target.r);
          if (!result.ok) toast(result.reason ?? 'Cannot purchase this tile.', 'bad');
          else {
            this.tilePurchase.target = null;
            this.selectedTileKey = tileKey(city.q, city.r);
            toast(`Tile added to ${city.name}.`, 'good');
          }
          this.updateOverlays();
          this.refresh();
        }, { disabled: !!blocker || !canAfford, title: blocker ?? (canAfford ? 'Confirm tile purchase' : `Need ${cost} Gold`),
          attrs: { 'aria-label': `Buy tile for ${cost} Gold` } }),
        el('button', {
          className: 'tile-action-btn', text: '✕', title: 'Clear tile choice',
          attrs: { 'aria-label': 'Clear tile choice' },
          onclick: () => {
            if (!this.tilePurchase) return;
            this.tilePurchase.target = null;
            this.selectedTileKey = tileKey(city.q, city.r);
            this.updateOverlays();
            this.refresh();
          },
        }),
      );
      this.positionTileActions();
      return;
    }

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
          attrs: { 'aria-label': `Open city ${city!.name}` },
          onclick: () => {
            this.selectCity(city!.id);
            openCityPanel(this, city!.id);
          },
        }, span('', '🏛️')));
      }
      for (const u of here) {
        const ud = UNIT_BY_ID[u.type];
        rows.push(el('button', {
          className: 'tile-action-btn',
          title: `Select ${ud?.name ?? 'unit'}`,
          attrs: { 'aria-label': `Select ${ud?.name ?? 'unit'}` },
          onclick: () => {
            this.tileChoice = null;
            this.selectUnit(u.id);
          },
        }, iconGlyph(unitDisplayIcon(u.type, ud?.class))));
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
    const blocker = this.pendingMoveBlocker(unit, tile);
    this.tileActions.classList.remove('hidden');
    const rows: HTMLElement[] = [];
    const city = cityAt(this.state, tile.q, tile.r);
    if (city?.owner === human.id && occupants.length) {
      rows.push(el('button', {
        className: 'tile-action-btn',
        title: `Open ${city.name}`,
        attrs: { 'aria-label': `Open city ${city.name}` },
        onclick: () => { this.selectCity(city.id); openCityPanel(this, city.id); },
      }, '🏛️'));
    }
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
      }, iconGlyph(unitDisplayIcon(other.type, od?.class))));
    }
    if (blocker) {
      rows.push(el('button', {
        className: 'tile-action-btn',
        title: blocker,
        attrs: { 'aria-label': blocker },
        onclick: () => toast(blocker, 'info'),
      }, span('', '💤')));
    } else {
      rows.push(el('button', {
        className: 'tile-action-btn move',
        title: `Move ${def?.name ?? 'unit'} here`,
        attrs: { 'aria-label': `Move ${def?.name ?? 'unit'} here` },
        onclick: () => this.confirmMove(),
      }, span('', '🚶')));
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
    const anchoredPreview = this.pendingAttack ?? this.tilePurchase?.target;
    const target = anchoredPreview ?? this.pendingMove ?? this.tileChoice;
    if (!target || this.tileActions.classList.contains('hidden')) return;
    const p = hexToPixel(target.q, target.r, 38);
    const s = this.renderer.worldToScreen(p.x, p.y);
    const halfWidth = this.tileActions.offsetWidth / 2 + 4;
    const halfHeight = this.tileActions.offsetHeight / 2 + 4;
    this.tileActions.style.left = `${anchoredPreview ? Math.max(halfWidth, Math.min(this.canvas.clientWidth - halfWidth, s.x)) : s.x}px`;
    this.tileActions.style.top = `${anchoredPreview ? Math.max(halfHeight, Math.min(this.canvas.clientHeight - halfHeight, s.y)) : s.y}px`;
    this.tileActions.style.visibility = anchoredPreview &&
      (s.x < 0 || s.y < 0 || s.x > this.canvas.clientWidth || s.y > this.canvas.clientHeight) ? 'hidden' : '';
  }

  private pendingMoveBlocker(unit: Unit, tile: Tile): string | null {
    if (unit.moves <= 0) return 'That unit has no movement left this turn.';
    const from = getTile(this.state, unit.q, unit.r);
    if (!from || !canEnterTile(this.state, unit, tile)) return 'That unit cannot enter this tile.';
    if (tileDistance(from, tile) !== 1 || this.renderer.selection.moveTiles.has(tileKey(tile.q, tile.r))) return null;
    const cost = tileMovementCost(this.state, unit, from, tile);
    return cost >= 999 ? 'That unit cannot enter this tile.' : `Not enough movement (needs ${cost}).`;
  }

  /** Executes the pending move and refreshes vision + first contact. */
  confirmMove(): void {
    const pending = this.pendingMove;
    if (!pending) return;
    const unit = this.state.units.find((u) => u.id === pending.unitId);
    this.pendingMove = null;
    if (!unit) { this.refresh(); return; }
    const dest = getTile(this.state, pending.q, pending.r);
    const blocker = dest ? this.pendingMoveBlocker(unit, dest) : 'No such destination.';
    if (blocker) {
      toast(blocker, 'info');
      this.selectedTileKey = tileKey(unit.q, unit.r);
      this.updateOverlays();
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
    if (this.state.spectator && this.state.spectatorViewAll) { this.unitPanel.classList.add('hidden'); return; }
    const unit = this.selectedUnitId !== null ? this.state.units.find((u) => u.id === this.selectedUnitId) : undefined;
    if (!unit) { this.unitPanel.classList.add('hidden'); return; }
    this.unitPanel.classList.remove('hidden');
    const def = UNIT_BY_ID[unit.type];
    if (!def) { this.unitPanel.classList.add('hidden'); return; }
    const civ = this.human;
    const view = unitActionView(this.state, unit.id);
    const raidTargets = coastalRaidTargets(this.state, unit);
    const tile = getTile(this.state, unit.q, unit.r);
    const tileInfo = tile ? `${tile.terrain}${tile.hills ? ' hills' : ''}${tile.feature ? ` · ${FEATURES[tile.feature]?.name ?? tile.feature}` : ''}${tile.resource ? ` · ${RESOURCE_BY_ID[tile.resource]?.name ?? tile.resource}` : ''}` : '';
    const hpColor = unit.hp > 60 ? '#7fe08a' : unit.hp > 30 ? '#f0c94a' : '#ff6b5e';
    const header = el('div', { className: 'unit-head' },
      el('div', { className: 'unit-portrait', style: { '--civ-color': civ.color } }, iconGlyph(unitDisplayIcon(unit.type, def.class))),
      el('div', { className: 'unit-title' },
        el('div', { className: 'unit-name' }, el('strong', { text: `${def.name}${formationKind(unit) ? ` · ${formationKind(unit)![0].toUpperCase()}${formationKind(unit)!.slice(1)}` : ''}` }), span('pill', unit.airPatrolling ? 'Patrolling' : unit.fortified ? 'Fortified' : `${Math.round(unit.hp)} HP`),
          ...(unit.hasAttacked ? [span('pill', 'Attack used this turn')] : [])),
        el('div', { className: 'small muted', text: `${unit.escortedBy !== undefined ? `Escorted by ${this.state.units.find((candidate) => candidate.id === unit.escortedBy)?.type === 'jong' ? 'Jong' : 'Keshig'} · ` : ''}${tileInfo} · ${def.desc}` }),
      ),
      el('div', { className: 'unit-hp' },
        el('div', { className: 'hp-bar', style: { '--hp': `${unit.hp}%`, '--hp-color': hpColor } }),
      ),
      button('✕', 'icon-btn small', () => this.deselectUnit(), { title: 'Deselect unit (does not select the next unit)' }),
    );
    const stats = el('div', { className: 'unit-stats' },
      el('div', { className: 'unit-stat' }, span('muted small', 'Moves'), el('strong', { text: `${fmt(unit.moves, 1)} / ${fmt(unit.maxMoves, 1)}` })),
      el('div', { className: 'unit-stat' }, span('muted small', 'XP'), el('strong', { text: `${Math.round(unit.xp)}` })),
      def.class === 'carrier' && tile
        ? el('div', { className: 'unit-stat' }, span('muted small', 'Aircraft'), el('strong', { text: `${aircraftAtBase(this.state, unit.owner, tile)}/${aircraftBaseCapacity(this.state, tile, unit.owner)}` }))
        : null,
      unit.charges !== undefined ? el('div', { className: 'unit-stat' }, span('muted small', 'Charges'), el('strong', { text: String(unit.charges) })) : null,
    );
    if (this.state.spectator) {
      if (this.state.spectatorViewAll) { this.unitPanel.classList.add('hidden'); return; }
      this.unitPanel.append(header, stats);
      return;
    }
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
      const target = getTile(this.state, this.pendingMove.q, this.pendingMove.r);
      const blocker = target ? this.pendingMoveBlocker(unit, target) : 'No such destination.';
      const moveBtn = button('✅ Move Here', 'btn btn-sm btn-primary', () => this.confirmMove(), {
        disabled: !!blocker, title: blocker ?? undefined,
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
    if (def.domain === 'air') {
      const destinations = aircraftRebaseTiles(this.state, unit);
      if (def.class === 'airBomber') {
        const targets = airPillageTargets(this.state, unit);
        if (this.airPillageUnitId === unit.id) {
          actions.append(button('✕ Cancel Strategic Bombing', 'btn btn-sm btn-ghost', () => {
            this.airPillageUnitId = null;
            this.updateOverlays();
            this.refresh();
          }));
        } else if (targets.length) {
          actions.append(button(`💣 Strategic Bombing (${targets.length})`, 'btn btn-sm btn-danger', () => {
            this.airPillageUnitId = unit.id;
            this.updateOverlays();
            this.refresh();
          }, { title: 'Choose a visible enemy improvement or district building within range. Air defenses may intercept.' }));
        }
      }
      if (def.class === 'airFighter' && !unit.airPatrolling) {
        const patrolTargets = aircraftPatrolTiles(this.state, unit);
        if (this.patrolUnitId === unit.id) {
          actions.append(button('✕ Cancel Patrol', 'btn btn-sm btn-ghost', () => {
            this.patrolUnitId = null;
            this.updateOverlays();
            this.refresh();
          }));
        } else if (patrolTargets.length) {
          actions.append(button(`🛡 Patrol (${patrolTargets.length})`, 'btn btn-sm btn-primary', () => {
            this.patrolUnitId = unit.id;
            this.updateOverlays();
            this.refresh();
          }, { title: 'Deploy this Fighter from a friendly air base to a hex within its Movement. It will intercept air attacks within 1 hex until ordered otherwise.' }));
        }
      }
      if (this.rebaseUnitId === unit.id) {
        actions.append(button('✕ Cancel Rebase', 'btn btn-sm btn-ghost', () => {
          this.rebaseUnitId = null;
          this.updateOverlays();
          this.refresh();
        }));
      } else if (destinations.length) {
        actions.append(button(`${unit.airPatrolling ? '↩ Return to Base' : '↗ Rebase'} (${destinations.length})`, 'btn btn-sm btn-primary', () => {
          this.rebaseUnitId = unit.id;
          this.updateOverlays();
          this.refresh();
        }, { title: unit.airPatrolling ? 'Return this patrolling Fighter to a friendly air base within twice its Movement.' : 'Choose a friendly Airbase within twice this aircraft’s Movement. Rebase uses its turn.' }));
      }
    }
    if (unit.escortedBy !== undefined) {
      actions.append(button('🔗 Unlink', 'btn btn-sm', () => {
        const result = releaseMovementEscortAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot release this escort.', 'bad');
        this.updateOverlays();
        this.refresh();
      }));
    } else {
      const isCombatUnit = !!(def.strength || def.rangedStrength || def.bombardStrength) && def.domain !== 'air';
      const escort = isCombatUnit ? unit : this.state.units.find((candidate) => {
        const candidateDef = UNIT_BY_ID[candidate.type];
        return candidate.owner === unit.owner && candidate.id !== unit.id && candidate.q === unit.q && candidate.r === unit.r &&
          !!candidateDef && !!(candidateDef.strength || candidateDef.rangedStrength || candidateDef.bombardStrength) &&
          candidateDef.domain !== 'air';
      });
      const passenger = isCombatUnit
        ? this.state.units.find((candidate) => candidate.owner === unit.owner && candidate.id !== unit.id &&
          candidate.q === unit.q && candidate.r === unit.r && (unitIsCivilian(candidate) || UNIT_BY_ID[candidate.type]?.class === 'support'))
        : escort ? unit : undefined;
      if (escort && passenger) {
        const escortBlocker = movementEscortBlocker(this.state, escort, passenger);
        const uniqueEscort = escort.type === 'keshig' || escort.type === 'jong';
        actions.append(button(`🔗 Link ${UNIT_BY_ID[passenger.type]?.name ?? passenger.type}`, 'btn btn-sm', () => {
          const result = formMovementEscortAction(this.state, escort.id, passenger.id);
          if (!result.ok) toast(result.reason ?? 'Cannot form this escort.', 'bad');
          this.updateOverlays();
          this.refresh();
        }, { disabled: !!escortBlocker, title: escortBlocker ?? (uniqueEscort
          ? `Link these units; the passenger inherits the ${escort.type === 'keshig' ? 'Keshig' : 'Jong'}’s movement each turn.`
          : 'Link these units into an escort formation so they move together.') }));
      }
    }
    const formationReason = formationBlocker(this.state, unit);
    if ((def.strength || def.rangedStrength || def.bombardStrength) && unit.leviedFrom === undefined) {
      const formationSize = unit.formationSize ?? 1;
      const formationName = def.domain === 'sea'
        ? formationSize >= 2 ? 'Armada' : 'Fleet'
        : formationSize >= 2 ? 'Army' : 'Corps';
      actions.append(button(`⚔ Form ${formationName}`, 'btn btn-sm', () => {
        const result = formMilitaryFormationAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot form this unit group.', 'bad');
        this.updateOverlays();
        this.refresh();
      }, { disabled: !!formationReason, title: formationReason ?? 'Combine a matching unit on this or an adjacent tile.' }));
    }
    for (const upgrade of view.upgrades ?? []) {
      if (upgrade.reason) continue;
      const resourceCost = upgrade.resourceCost > 0 ? ` + ${upgrade.resourceCost} ${upgrade.resourceName}` : '';
      actions.append(button(`⬆ Upgrade to ${upgrade.targetName} · ${fmt(upgrade.goldCost)} Gold`, 'btn btn-sm btn-primary', () => {
        const result = upgradeUnitAction(this.state, unit.id, upgrade.targetId);
        if (!result.ok) toast(result.reason ?? 'Cannot upgrade this unit.', 'bad');
        this.updateOverlays();
        this.refresh();
      }, { title: `Upgrade cost: ${fmt(upgrade.goldCost)} Gold${resourceCost}. XP and promotions are retained.` }));
    }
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
      if (!view.canFoundCity && view.cityReason) {
        actions.append(el('div', { className: 'unit-action-note', text: view.cityReason }));
      }
    }
    if (view.canRepairImprovement) {
      actions.append(button('🛠️ Repair', 'btn btn-sm btn-primary', () => {
        const r = repairImprovementAction(this.state, unit.id);
        if (!r.ok) toast(r.reason ?? 'Cannot repair here.', 'bad');
        this.updateOverlays();
        this.refresh();
      }));
    }
    if (view.canPillage && unit.moves > 0) {
      if (raidTargets.length) {
        actions.append(button(this.coastalRaidUnitId === unit.id ? '✕ Cancel Coastal Raid' : `🌊 Coastal Raid (${raidTargets.length})`, 'btn btn-sm btn-danger', () => {
          this.coastalRaidUnitId = this.coastalRaidUnitId === unit.id ? null : unit.id;
          if (this.coastalRaidUnitId !== null) toast('Choose an adjacent enemy coastal tile to raid.', 'info');
          this.updateOverlays();
          this.refresh();
        }));
      }
      if (canPillageCurrent(this.state, unit)) {
        actions.append(button('🔥 Pillage', 'btn btn-sm btn-danger', () => {
          const r = pillageImprovementAction(this.state, unit.id);
          if (!r.ok) toast(r.reason ?? 'Cannot pillage here.', 'bad');
          this.updateOverlays();
          this.refresh();
        }));
      }
    }
    if (unit.type === 'militaryEngineer') {
      actions.append(
        button('🏗 Add Production (20%)', 'btn btn-sm', () => {
          const result = rushEngineeringDistrictAction(this.state, unit.id);
          if (!result.ok) toast(result.reason ?? 'Cannot add Production here.', 'bad');
          this.updateOverlays();
          this.refresh();
        }, { disabled: !view.canRushEngineeringDistrict, title: view.canRushEngineeringDistrict ? 'Spend one Military Engineer charge to add 20% of the active Aqueduct, Bath, Canal, Dam, or Flood Barrier cost.' : 'Requires a Military Engineer with a charge at an active Aqueduct, Bath, Canal, or Dam construction site, or at the City Center while its Flood Barrier is under construction.' }),
        button('🛤 Build Road', 'btn btn-sm', () => {
          const result = buildMilitaryRoadAction(this.state, unit.id);
          if (!result.ok) toast(result.reason ?? 'Cannot build a road here.', 'bad');
          this.updateOverlays();
          this.refresh();
        }, { disabled: !view.canBuildRoad, title: view.canBuildRoad ? 'Spend one Military Engineer charge to build or upgrade this tile’s road.' : 'Requires Military Engineering, a build charge and an eligible tile.' }),
        button('🚂 Build Railroad', 'btn btn-sm', () => {
          const result = buildMilitaryRoadAction(this.state, unit.id, true);
          if (!result.ok) toast(result.reason ?? 'Cannot build a Railroad here.', 'bad');
          this.updateOverlays();
          this.refresh();
        }, { disabled: !view.canBuildRailroad, title: view.canBuildRailroad ? 'Build a Railroad here for 1 Iron and 1 Coal; this does not consume a build charge.' : 'Requires Steam Power, 1 Iron, 1 Coal and a tile without a Railroad.' }),
      );
    }
    if (view.canCondemnHeretic) {
      actions.append(button('⚖️ Condemn Heretic', 'btn btn-sm btn-danger', () => {
        const result = condemnHereticAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot condemn a religious unit here.', 'bad');
        this.updateOverlays();
        this.refresh();
      }, { title: 'Destroy the enemy Missionary and reduce its Religion’s pressure in nearby cities.' }));
    }
    if (unit.type === 'builder') {
      actions.append(button('🏛 Rush Wonder (15%)', 'btn btn-sm', () => {
        const result = rushWonderAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot add Production to this Wonder.', 'bad');
        this.updateOverlays();
        this.refresh();
      }, { disabled: !view.canRushWonder, title: view.canRushWonder ? 'Spend one Builder charge to add 15% of the Wonder’s cost to its active construction order.' : 'Requires Qin Shi Huang’s charged Builder on the active Wonder construction site.' }));
      actions.append(button('🏛 Royal Society Project Boost', 'btn btn-sm', () => {
        const result = royalSocietyAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot boost this project.', 'bad');
        this.updateOverlays();
        this.refresh();
      }, { disabled: !view.canUseRoyalSociety, title: view.canUseRoyalSociety ? 'Spend all Builder charges to add 2% of the active project cost per charge. One use per city per turn.' : 'Requires a charged Builder on the matching completed district, an active District Project, and an unused Royal Society action in this city this turn.' }));
      actions.append(button('🏛 Rush District (20%)', 'btn btn-sm', () => {
        const r = rushDistrictAction(this.state, unit.id);
        if (!r.ok) toast(r.reason ?? 'Cannot rush this district.', 'bad');
        this.updateOverlays();
        this.refresh();
      }, { disabled: !view.canRushDistrict, title: view.canRushDistrict ? 'Spend one Builder charge to add 20% of the district’s original Production cost.' : 'Requires an Aztec Builder on the active district construction site.' }));
      actions.append(button('🌿 Harvest Feature', 'btn btn-sm', () => {
        const r = harvestFeatureAction(this.state, unit.id);
        if (!r.ok) toast(r.reason ?? 'Cannot remove this feature.', 'bad');
        this.updateOverlays();
        this.refresh();
      }, { disabled: !view.canHarvestFeature, title: view.canHarvestFeature ? 'Remove the feature and receive its city yield.' : 'Requires a removable feature, its technology, charges and movement.' }));
      if (view.canPlantWoods || this.human.civics.includes('conservation')) {
        actions.append(button('🌲 Plant Woods', 'btn btn-sm', () => {
          const result = plantWoodsAction(this.state, unit.id);
          if (!result.ok) toast(result.reason ?? 'Cannot plant Woods here.', 'bad');
          this.updateOverlays();
          this.refresh();
        }, { disabled: !view.canPlantWoods, title: view.canPlantWoods ? 'Spend one Builder charge to plant second-growth Woods.' : 'Requires Conservation and a legal resource-free Grassland, Plains or Tundra tile.' }));
      }
    }
    if (unit.type === 'toa' && this.human.civ === 'maori') {
      actions.append(button('🌿 Clear Feature', 'btn btn-sm', () => {
        const result = harvestFeatureAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot remove this feature.', 'bad');
        this.updateOverlays();
        this.refresh();
      }, { disabled: !view.canHarvestFeature, title: view.canHarvestFeature ? 'Spend the Toa’s build charge to clear Woods, Rainforest or Marsh and receive the feature’s city yield.' : 'Requires an eligible feature in your territory, its technology, and an unused Toa build charge.' }));
    }
    if (unit.type === 'builder' && (view.canHarvestResource || getTile(this.state, unit.q, unit.r)?.resource)) {
      actions.append(button('⛏️ Harvest Resource', 'btn btn-sm', () => {
        const r = harvestResourceAction(this.state, unit.id);
        if (!r.ok) toast(r.reason ?? 'Cannot harvest this resource.', 'bad');
        this.updateOverlays();
        this.refresh();
      }, { disabled: !view.canHarvestResource, title: view.canHarvestResource ? 'Remove this Bonus resource and receive its city yield.' : 'Only eligible Bonus resources can be harvested after their technology.' }));
    }
    const canBuildAdjacentMountainImprovement = ['builder', 'militaryEngineer'].includes(unit.type) && this.state.tiles.some((target) =>
      target.terrain === 'mountain' && hexDistance(target.q, target.r, unit.q, unit.r) === 1 &&
      validImprovementsForTile(this.state, unit, target).some((imp) => unit.type === 'builder'
        ? ['skiResort', 'qhapaqNan'].includes(imp.id) : imp.id === 'mountainTunnel'));
    if (view.improvements.length > 0 || canBuildAdjacentMountainImprovement) {
      actions.append(button('🔨 Build', 'btn btn-sm', () => this.openImprovementPicker(unit.id)));
    }
    if (unit.type === 'missionary' || unit.type === 'apostle') {
      actions.append(button('⛪ Spread', 'btn btn-sm', () => this.openSpreadPicker(unit.id), { disabled: !view.canSpreadReligion }));
    }
    if (view.canConvertBarbarians) {
      const qinSacrifice = getCiv(this.state, unit.owner)?.leaderVariantId === 'qinUnifier';
      actions.append(button('⚑ Convert Barbarians', 'btn btn-sm', () => {
        const result = convertAdjacentBarbariansAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot convert Barbarians.', 'bad');
        this.updateOverlays();
        this.refresh();
      }, { title: qinSacrifice
        ? 'Sacrifice this Melee unit to convert all adjacent Barbarian units.'
        : 'Spend one Spread charge to convert all adjacent Barbarian units.' }));
    }
    if (unit.type === 'greatProphet') {
      actions.append(button('🕊️ Found Religion', 'btn btn-sm btn-primary', () => this.openFoundReligionPicker(unit.id), {
        disabled: !view.canFoundReligion,
        title: view.canFoundReligion ? 'Found a Religion in this Holy Site or Stonehenge.' : 'Stand on your completed Holy Site or Stonehenge with movement remaining; your civilization must not already have a Religion.',
      }));
    }
    if (unit.type === 'greatEngineer' || unit.type === 'greatScientist' || unit.type === 'greatMerchant') {
      const greatPerson = GREAT_PERSON_BY_ID[unit.greatPersonId ?? ''];
      const activationLocation = greatPerson?.activationDistrict === 'cityCenter' ? 'City Center'
        : greatPerson?.activationDistrict === 'commercialHub' ? 'Commercial Hub'
        : `${greatPerson?.activationDistrict ?? 'any tile'}`;
      const canActivate = canActivateGreatPersonUnit(this.state, unit);
      const personType = unit.type === 'greatEngineer' ? 'Great Engineer' : unit.type === 'greatScientist' ? 'Great Scientist' : 'Great Merchant';
      actions.append(button(`⚙️ Activate ${personType}`, 'btn btn-sm btn-primary', () => {
        const result = activateGreatPersonAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? `Cannot activate this ${personType} here.`, 'bad');
        if (!this.state.units.some((candidate) => candidate.id === unit.id)) this.selectedUnitId = null;
        this.updateOverlays();
        this.refresh();
      }, { disabled: !canActivate, title: canActivate ? `Use one charge for ${unit.name ?? personType}'s ability.` : greatPerson?.activationTerrainAdjacency
        ? `Stand next to at least ${greatPerson.activationTerrainAdjacency.countAtLeast ?? 1} ${greatPerson.activationTerrainAdjacency.terrain} tile${(greatPerson.activationTerrainAdjacency.countAtLeast ?? 1) === 1 ? '' : 's'} with movement remaining.`
        : activationLocation === 'any tile' ? 'Wait until this unit has movement remaining.'
        : `Move onto ${activationLocation === 'City Center' ? 'your City Center' : `a completed, unpillaged ${activationLocation}`} with movement remaining.` }));
    }
    if (unit.type === 'greatAdmiral' && unit.greatPersonId) {
      const person = GREAT_PERSON_BY_ID[unit.greatPersonId];
      if (person?.retireNavalUnitPromotion || person?.retireUnitPromotion) {
        const targets = greatAdmiralPromotionTargets(this.state, unit);
        actions.append(button('⚓ Retire to promote a naval unit', 'btn btn-sm btn-primary', () => this.openGreatAdmiralPromotionPicker(unit.id), {
          disabled: targets.length === 0,
          title: targets.length ? `Choose a naval military unit within 2 tiles and grant it one promotion level${person.retireUnitPromotionXpBonusPct ? ` and +${person.retireUnitPromotionXpBonusPct}% combat experience` : ''}.` : 'No eligible naval military unit with an available promotion is within 2 tiles.',
        }));
      } else if (person?.retireToFleet || person?.retireToArmada) {
        const targets = greatAdmiralFormationTargets(this.state, unit);
        const formation = person.retireToArmada ? 'Armada' : 'Fleet';
        actions.append(button(`⚓ Retire to form ${formation}`, 'btn btn-sm btn-primary', () => this.openGreatAdmiralFormationPicker(unit.id), {
          disabled: targets.length === 0,
          title: targets.length ? `Choose a naval military unit within 2 tiles; ${person.name} will be consumed to form an ${formation}.` : 'No eligible unformed naval military unit is within 2 tiles.',
        }));
      } else if (person?.retireCityStateEnvoyTakeover) {
        const targets = greatAdmiralCityStateTakeoverTargets(this.state, unit);
        actions.append(button('⚓ Retire to seize City-State suzerainty', 'btn btn-sm btn-primary', () => this.openGreatAdmiralCityStatePicker(unit.id), {
          disabled: targets.length === 0,
          title: targets.length ? 'Choose a discovered coastal City-State. This removes other civilizations’ Envoys and makes you Suzerain.' : 'No discovered City-State with accessible coastal water.',
        }));
      } else {
        const canRetire = canActivateGreatPersonUnit(this.state, unit);
        actions.append(button(`⚓ Retire ${person?.name ?? 'Great Admiral'}`, 'btn btn-sm btn-primary', () => {
          const result = activateGreatPersonAction(this.state, unit.id);
          if (!result.ok) toast(result.reason ?? 'Cannot retire this Great Admiral.', 'bad');
          if (!this.state.units.some((candidate) => candidate.id === unit.id)) this.selectedUnitId = null;
          this.updateOverlays();
          this.refresh();
        }, { disabled: !canRetire, title: canRetire ? `Use ${person?.name ?? 'this Great Admiral'}’s unique retirement ability.` : 'This Great Admiral has no charge, movement, or legal retirement placement.' }));
      }
    }
    if (unit.type === 'greatGeneral' && GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireToFormationSize) {
      const person = GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']!;
      const kind = person.retireToFormationSize === 3 ? 'Army' : 'Corps';
      const targets = greatGeneralFormationTargets(this.state, unit);
      actions.append(button(`🎖️ Retire to form ${kind}`, 'btn btn-sm btn-primary', () => this.openGreatGeneralFormationPicker(unit.id), {
        disabled: targets.length === 0,
        title: targets.length ? `Consume ${person.name} to promote one land unit into a ${kind}.` : `No eligible military land unit is available for ${kind}.`,
      }));
    }
    if (unit.type === 'greatGeneral' && GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireConvertBarbarians) {
      const person = GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']!;
      const canRetire = canActivateGreatPersonUnit(this.state, unit);
      actions.append(button(`🎖️ Retire ${person.name} · Convert Barbarians`, 'btn btn-sm btn-primary', () => {
        const result = activateGreatPersonAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot retire this Great General.', 'bad');
        if (!this.state.units.some((candidate) => candidate.id === unit.id)) this.selectedUnitId = null;
        this.updateOverlays();
        this.refresh();
      }, { disabled: !canRetire, title: canRetire
        ? 'Retire Boudica to convert every adjacent Barbarian unit to your control.'
        : 'Move Boudica adjacent to at least one Barbarian unit with movement remaining.' }));
    }
    if (unit.type === 'greatGeneral' && GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireUnitPromotion) {
      const targets = this.greatGeneralPromotionTargets(unit);
      actions.append(button('🎖️ Retire to promote a land unit', 'btn btn-sm btn-primary', () => this.openGreatGeneralPromotionPicker(unit.id), {
        disabled: targets.length === 0,
        title: targets.length ? `Choose a military land unit within 2 tiles and grant it one promotion level${GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireUnitPromotionXpBonusPct ? ` and +${GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireUnitPromotionXpBonusPct}% combat experience` : ''}${GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireUnitPromotionGoldPct ? ` plus Gold equal to ${GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireUnitPromotionGoldPct}% of its purchase cost` : ''}.` : 'No eligible military land unit with an available promotion is within 2 tiles.',
      }));
    }
    if (unit.type === 'greatGeneral' && GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireOneUnitCombatStrength) {
      const targets = greatGeneralCombatStrengthTargets(this.state, unit);
      actions.append(button('🎖️ Retire to strengthen one unit', 'btn btn-sm btn-primary', () => this.openGreatGeneralCombatStrengthPicker(unit.id), {
        disabled: targets.length === 0,
        title: targets.length ? `Choose a friendly land military unit on this tile to gain +${GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireOneUnitCombatStrength} Combat Strength permanently.` : 'No eligible friendly land military unit is on this tile.',
      }));
    }
    if (unit.type === 'greatGeneral' && GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireRelic) {
      const person = GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']!;
      const canRetire = canActivateGreatPersonUnit(this.state, unit);
      actions.append(button(`🎖️ Retire ${person.name} · Create Relic`, 'btn btn-sm btn-primary', () => {
        const result = activateGreatPersonAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot retire this Great General.', 'bad');
        if (!this.state.units.some((candidate) => candidate.id === unit.id)) this.selectedUnitId = null;
        this.updateOverlays();
        this.refresh();
      }, { disabled: !canRetire, title: canRetire ? 'Retire Jeanne d’Arc to create a Relic in an available city slot.' : 'No Relic slot is available, or this Great General has no movement or charge remaining.' }));
    }
    if (unit.type === 'greatGeneral' && GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireCityLoyaltyPerTurn && gameHasExpansion(this.state, 'riseAndFall')) {
      const person = GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']!;
      const canRetire = canActivateGreatPersonUnit(this.state, unit);
      actions.append(button(`🎖️ Retire ${person.name} · Grant +${person.retireCityLoyaltyPerTurn} Loyalty`, 'btn btn-sm btn-primary', () => {
        const result = activateGreatPersonAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot retire this Great General.', 'bad');
        if (!this.state.units.some((candidate) => candidate.id === unit.id)) this.selectedUnitId = null;
        this.updateOverlays();
        this.refresh();
      }, { disabled: !canRetire, title: canRetire ? `Retire ${person.name} in your city to permanently grant +${person.retireCityLoyaltyPerTurn} Loyalty per turn.` : 'Move this Great General onto one of your City Centers with a charge and movement remaining.' }));
    }
    if (unit.type === 'greatGeneral' && (GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireRandomCivicInBase ||
        GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireGovernorTitleInExpansions)) {
      const person = GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']!;
      const canRetire = canActivateGreatPersonUnit(this.state, unit);
      const expansionRules = gameHasExpansion(this.state, 'riseAndFall');
      actions.append(button(`🎖️ Retire ${person.name} · ${expansionRules ? 'Gain Governor Title' : 'Gain random Civic'}`, 'btn btn-sm btn-primary', () => {
        const result = activateGreatPersonAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? `Cannot retire ${person.name}.`, 'bad');
        if (!this.state.units.some((candidate) => candidate.id === unit.id)) this.selectedUnitId = null;
        this.updateOverlays();
        this.refresh();
      }, { disabled: !canRetire, title: canRetire
        ? expansionRules ? 'Retire to gain one Governor Title.' : 'Retire to gain one random available Civic.'
        : 'This Comandante has no movement or charge remaining.' }));
    }
    if (unit.type === 'greatGeneral' && GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireNearbyUnitActions) {
      const person = GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']!;
      const canRetire = canActivateGreatPersonUnit(this.state, unit);
      actions.append(button(`🎖️ Retire ${person.name} · Restore nearby units`, 'btn btn-sm btn-primary', () => {
        const result = activateGreatPersonAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? `Cannot retire ${person.name}.`, 'bad');
        if (!this.state.units.some((candidate) => candidate.id === unit.id)) this.selectedUnitId = null;
        this.updateOverlays();
        this.refresh();
      }, { disabled: !canRetire, title: canRetire
        ? 'Restore all Movement and attacks for friendly units within 2 tiles; nearby Llaneros fully heal.'
        : 'This Comandante has no movement or charge remaining.' }));
    }
    if (unit.type === 'greatGeneral' && GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireNearbyUnitClassCombatStrength) {
      const person = GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']!;
      const canRetire = canActivateGreatPersonUnit(this.state, unit);
      actions.append(button(`🎖️ Retire ${person.name} · Strengthen nearby units`, 'btn btn-sm btn-primary', () => {
        const result = activateGreatPersonAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? `Cannot retire ${person.name}.`, 'bad');
        if (!this.state.units.some((candidate) => candidate.id === unit.id)) this.selectedUnitId = null;
        this.updateOverlays();
        this.refresh();
      }, { disabled: !canRetire, title: canRetire
        ? (person.retireNearbyUnitClassCombatStrength?.classes.includes('cavalry')
          ? 'Permanently grant +4 Combat Strength to friendly Cavalry-class units within 2 tiles, including ranged Cavalry.'
          : 'Permanently grant +4 Combat Strength to friendly Melee and Anti-Cavalry units within 2 tiles.')
        : 'This Comandante has no movement or charge remaining.' }));
    }
    if (unit.type === 'greatGeneral' && GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireNearbyEnemyUnitDamage) {
      const person = GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']!;
      const canRetire = canActivateGreatPersonUnit(this.state, unit);
      actions.append(button('🎖️ Retire ' + person.name + ' · Damage nearby enemies', 'btn btn-sm btn-primary', () => {
        const result = activateGreatPersonAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot retire ' + person.name + '.', 'bad');
        if (!this.state.units.some((candidate) => candidate.id === unit.id)) this.selectedUnitId = null;
        this.updateOverlays();
        this.refresh();
      }, { disabled: !canRetire, title: canRetire
        ? 'Opposing units within 2 tiles lose 30 HP.'
        : 'No enemy units are within 2 tiles, or this Comandante has no movement or charge remaining.' }));
    }
    if (unit.type === 'greatGeneral' && GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireStrongestAvailableUnit) {
      const person = GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']!;
      const canRetire = canActivateGreatPersonUnit(this.state, unit);
      actions.append(button('🎖️ Retire ' + person.name + ' · Create strongest unit', 'btn btn-sm btn-primary', () => {
        const result = activateGreatPersonAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot retire ' + person.name + '.', 'bad');
        if (!this.state.units.some((candidate) => candidate.id === unit.id)) this.selectedUnitId = null;
        this.updateOverlays();
        this.refresh();
      }, { disabled: !canRetire, title: canRetire
        ? 'Create the strongest military unit you can currently build with one free promotion; in Gathering Storm it requires no resource maintenance.'
        : 'No currently buildable military unit can be placed beside this Comandante, or the Comandante has no movement or charge remaining.' }));
    }
    if (unit.type === 'greatGeneral' && GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireNearbyDistrictDefenseBonus) {
      const person = GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']!;
      const canRetire = canActivateGreatPersonUnit(this.state, unit);
      actions.append(button('🎖️ Retire ' + person.name + ' · Strengthen city attacks', 'btn btn-sm btn-primary', () => {
        const result = activateGreatPersonAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot retire ' + person.name + '.', 'bad');
        if (!this.state.units.some((candidate) => candidate.id === unit.id)) this.selectedUnitId = null;
        this.updateOverlays();
        this.refresh();
      }, { disabled: !canRetire, title: canRetire
        ? 'Permanently grant +4 Combat Strength versus City and District Defenses to friendly land military units within 2 tiles.'
        : 'This Comandante has no movement or charge remaining.' }));
    }
    if (unit.type === 'greatGeneral' && GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireTraderInNearestCity) {
      const person = GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']!;
      const canRetire = canActivateGreatPersonUnit(this.state, unit);
      actions.append(button(`🎖️ Retire ${person.name} · Gain Trade Route and Trader`, 'btn btn-sm btn-primary', () => {
        const result = activateGreatPersonAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? `Cannot retire ${person.name}.`, 'bad');
        if (!this.state.units.some((candidate) => candidate.id === unit.id)) this.selectedUnitId = null;
        this.updateOverlays();
        this.refresh();
      }, { disabled: !canRetire, title: canRetire
        ? 'Permanently gain +1 Trade Route capacity and create a Trader in the nearest friendly city.'
        : 'No legal tile is available for a Trader in the nearest friendly city, or this Comandante has no movement or charge remaining.' }));
    }
    if (unit.type === 'greatGeneral' && GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireFreeUnit &&
        !(GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireCityLoyaltyPerTurn && gameHasExpansion(this.state, 'riseAndFall'))) {
      const person = GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']!;
      const canRetire = canActivateGreatPersonUnit(this.state, unit);
      const created = UNIT_BY_ID[person.retireFreeUnit!]?.name ?? person.retireFreeUnit;
      actions.append(button(`🎖️ Retire ${person.name} · Create ${created}`, 'btn btn-sm btn-primary', () => {
        const result = activateGreatPersonAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot retire this Great General.', 'bad');
        if (!this.state.units.some((candidate) => candidate.id === unit.id)) this.selectedUnitId = null;
        this.updateOverlays();
        this.refresh();
      }, { disabled: !canRetire, title: canRetire ? `Retire ${person.name} to create a ${created}${person.retireFreeUnitPromotionLevels ? ` with ${person.retireFreeUnitPromotionLevels} free promotion level` : ''}.` : `No legal tile is available to create a ${created}, or this Great General has no movement or charge remaining.` }));
    }
    if (unit.type === 'greatGeneral' && (GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireMods || GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireAircraftSlots)) {
      const person = GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']!;
      const canRetire = canActivateGreatPersonUnit(this.state, unit);
      actions.append(button(`🎖️ Retire ${person.name} · ${person.retireAircraftSlots ? `Add ${person.retireAircraftSlots} Aerodrome aircraft slot` : 'Apply ability'}`, 'btn btn-sm btn-primary', () => {
        const result = activateGreatPersonAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot retire this Great General.', 'bad');
        if (!this.state.units.some((candidate) => candidate.id === unit.id)) this.selectedUnitId = null;
        this.updateOverlays();
        this.refresh();
      }, { disabled: !canRetire, title: canRetire ? 'Retire this Great General to apply its empire-wide military ability.' : 'This Great General has no movement or charge remaining.' }));
    }
    if (unit.type === 'greatGeneral' && GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.retireEnvoys) {
      const person = GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']!;
      const canRetire = canActivateGreatPersonUnit(this.state, unit);
      actions.append(button(`🎖️ Retire ${person.name} · Gain ${person.retireEnvoys} Envoy`, 'btn btn-sm btn-primary', () => {
        const result = activateGreatPersonAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot retire this Great General.', 'bad');
        if (!this.state.units.some((candidate) => candidate.id === unit.id)) this.selectedUnitId = null;
        this.updateOverlays();
        this.refresh();
      }, { disabled: !canRetire, title: canRetire ? `Retire ${person.name} to gain ${person.retireEnvoys} Envoy.` : 'This Great General has no movement or charge remaining.' }));
    }
    if (['greatWriter', 'greatArtist', 'greatMusician'].includes(unit.type) ||
        unit.type === 'greatGeneral' && !!GREAT_PERSON_BY_ID[unit.greatPersonId ?? '']?.greatWorkType) {
      const person = GREAT_PERSON_BY_ID[unit.greatPersonId ?? ''];
      const workType = person?.greatWorkType ?? (unit.type === 'greatWriter' ? 'writing' : unit.type === 'greatArtist' ? 'art' : 'music');
      const label = workType === 'writing' ? 'Writing' : workType === 'art' ? 'Art' : 'Music';
      actions.append(button(`🎨 Create Great Work of ${label}`, 'btn btn-sm btn-primary', () => {
        const result = activateGreatWorkAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot create a Great Work here.', 'bad');
        else this.selectedUnitId = null;
        this.updateOverlays();
        this.refresh();
      }, { disabled: !view.canActivateGreatWork, title: view.canActivateGreatWork ? `Use one charge to create a Great Work of ${label}.` : `Move this Great Person onto a building or Wonder with a compatible, empty ${label} slot.` }));
    }
    if (unit.type === 'rockBand') {
      actions.append(button('🎸 Perform Rock Concert', 'btn btn-sm btn-primary', () => {
        const result = rockBandConcertAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot perform here.', 'bad');
        if (!this.state.units.some((candidate) => candidate.id === unit.id)) this.selectedUnitId = null;
        this.updateOverlays();
        this.refresh();
      }, { disabled: !view.canPerformRockBandConcert, title: view.canPerformRockBandConcert ? 'Perform here to add Tourism pressure against this civilization.' : 'Requires movement and an unused foreign Wonder or concert-building venue.' }));
    }
    if (unit.type === 'apostle' && view.canEvangelizeBelief) {
      actions.append(button('✨ Evangelize Belief', 'btn btn-sm', () => this.openEvangelizePicker(unit.id)));
    }
    if (unit.type === 'apostle') {
      actions.append(button('⚖️ Launch Inquisition', 'btn btn-sm', () => {
        if (!canLaunchInquisition(this.state, unit)) return;
        confirmDialog('Launch an Inquisition? This consumes the Apostle and permanently unlocks Inquisitors for this Religion.', () => {
          const result = launchInquisitionAction(this.state, unit.id);
          if (!result.ok) toast(result.reason ?? 'Cannot launch this Inquisition.', 'bad');
          else this.selectedUnitId = null;
          this.updateOverlays();
          this.refresh();
        }, 'Launch');
      }, { disabled: !view.canLaunchInquisition, title: 'Requires 3 charges and a Religion that has not launched an Inquisition.' }));
    }
    if (unit.type === 'inquisitor') {
      actions.append(button('⚖️ Remove Heresy', 'btn btn-sm', () => {
        const result = removeHeresyAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot remove heresy here.', 'bad');
        this.updateOverlays();
        this.refresh();
      }, { disabled: !view.canRemoveHeresy, title: 'Use one charge in a city following this Religion to remove 75% of rival Religion pressure.' }));
    }
    if (unit.type === 'guru') {
      actions.append(button('💚 Heal Religious Units', 'btn btn-sm', () => {
        const result = healReligiousUnitsAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot heal religious units here.', 'bad');
        this.updateOverlays();
        this.refresh();
      }, { disabled: !view.canHealReligiousUnits, title: 'Spend one charge to restore up to 40 HP to this Guru and adjacent friendly religious units.' }));
    }
    if (unit.type === 'apostle' || unit.type === 'inquisitor') {
      actions.append(button('⚔️ Theological Combat', 'btn btn-sm btn-danger', () => this.openTheologicalCombatPicker(unit.id), {
        disabled: view.theologicalTargets.length === 0,
        title: view.theologicalTargets.length ? 'Attack an adjacent religious unit without declaring war.' : 'Requires an adjacent unit of another Religion and available movement.',
      }));
    }
    if (unit.type === 'archaeologist') {
      const canExcavate = canExcavateAntiquitySite(this.state, unit);
      const siteName = getTile(this.state, unit.q, unit.r)?.antiquitySite?.kind === 'shipwreck' ? 'Shipwreck' : 'Antiquity Site';
      actions.append(button('🏺 Excavate Artifact', 'btn btn-sm btn-gold', () => {
        const result = excavateAntiquitySiteAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot excavate this site.', 'bad');
        if (!this.state.units.some((candidate) => candidate.id === unit.id)) this.selectedUnitId = null;
        this.refresh();
      }, { disabled: !canExcavate, title: canExcavate
        ? `Excavate this ${siteName} and place the Artifact in the Archaeological Museum that trained this unit.`
        : 'Requires the revealing Civic for this site, movement, charges and a free slot in the home Museum.' }));
    }
    if (unit.type === 'naturalist' || unit.type === 'mountie') {
      const sites = validNationalParkFootprints(this.state, unit);
      if (!sites.length) {
        actions.append(button('🌲 Designate National Park', 'btn btn-sm', () => {}, {
          disabled: true, title: unit.type === 'mountie' && (unit.charges ?? 0) <= 0
            ? 'This Mountie has used both National Park charges.'
            : 'Move onto a valid four-tile vertical diamond owned by one of your cities.',
        }));
      } else {
        sites.forEach((site, index) => actions.append(button(
          sites.length === 1 ? '🌲 Designate National Park' : `🌲 National Park site ${index + 1}`,
          'btn btn-sm',
          () => {
            const result = designateNationalParkAction(this.state, unit.id, index);
            if (!result.ok) toast(result.reason ?? 'Cannot designate a National Park.', 'bad');
            else this.selectedUnitId = null;
            this.updateOverlays();
            this.refresh();
          },
          { title: unit.type === 'naturalist'
            ? `Establish the park across ${site.map((tile) => `${tile.q},${tile.r}`).join(' · ')} and consume the Naturalist.`
            : `Establish the park across ${site.map((tile) => `${tile.q},${tile.r}`).join(' · ')} and spend one Mountie charge.` },
        )));
      }
    }
    if (unit.type === 'trader') {
      const activeTradeRoute = unit.tradeRouteId === undefined
        ? undefined
        : this.state.civs[unit.owner]?.tradeRoutes.find((route) => route.id === unit.tradeRouteId);
      actions.append(button(activeTradeRoute ? `🐫 Trading (${activeTradeRoute.turnsLeft} turns)` : '🐫 Trade Route', 'btn btn-sm', () => {
        if (activeTradeRoute) return;
        this.openTradeRoutePicker(unit.id);
      }, { disabled: !view.canEstablishRoute }));
    }
    if (UNIT_BY_ID[unit.type]?.class === 'scout') {
      const automated = unit.automation === 'explore';
      actions.append(button(automated ? '⏹ Stop Auto Explore' : '🧭 Auto Explore',
        automated ? 'btn btn-sm btn-ghost' : 'btn btn-sm', () => {
          const result = automateExploreAction(this.state, unit.id, !automated);
          if (!result.ok) toast(result.reason ?? 'Cannot change exploration automation.', 'bad');
          this.updateOverlays();
          this.refresh();
        }, { title: automated
          ? 'Cancel automatic exploration and return control of this Scout.'
          : 'Automatically explore unknown land each turn. The Scout stops when it finds a Goody Hut or spots a foreign unit.' }));
    }
    const promos = availablePromotions(this.state, unit);
    if (promos.length > 0) {
      actions.append(button(`⭐ Promote`, 'btn btn-sm btn-gold', () => this.openPromotionPicker(unit.id)));
    }
    if (canFortifyUnit(this.state, unit)) {
      const fortify = (untilHealed: boolean) => {
        const result = fortifyAction(this.state, unit.id, untilHealed);
        if (!result.ok) toast(result.reason ?? 'Cannot fortify.', 'bad');
        this.updateOverlays();
        this.refresh();
      };
      actions.append(button('🛡️ Fortify', 'btn btn-sm', () => fortify(false)));
      if (UNIT_BY_ID[unit.type]?.strength || UNIT_BY_ID[unit.type]?.rangedStrength || UNIT_BY_ID[unit.type]?.bombardStrength) {
        actions.append(button('🔔 Alert', 'btn btn-sm', () => {
          const result = alertAction(this.state, unit.id);
          if (!result.ok) toast(result.reason ?? 'Cannot place unit on Alert.', 'bad');
          this.updateOverlays();
          this.refresh();
        }, { title: 'Fortify here and wake automatically when a hostile unit enters this unit’s sight.' }));
      }
      if (unit.hp < 100) actions.append(button('❤️ Fortify Until Healed', 'btn btn-sm', () => fortify(true)));
    }
    if (unit.sleeping || unit.alerting) {
      actions.append(button(unit.alerting ? '🔔 Cancel Alert' : '☀️ Wake', 'btn btn-sm', () => {
        const result = wakeAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot wake unit.', 'bad');
        this.updateOverlays();
        this.refresh();
      }));
    } else if (unit.moves > 0 && unit.hp > 0) {
      actions.append(button('🌙 Sleep', 'btn btn-sm', () => {
        const result = sleepAction(this.state, unit.id);
        if (!result.ok) toast(result.reason ?? 'Cannot put unit to sleep.', 'bad');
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
      }, { disabled: unit.hp < 100, title: unit.hp < 100 ? 'Damaged units cannot be disbanded' : 'Disband unit' }),
    );
    this.unitPanel.append(header, stats, march ?? el('div'), actions);
  }

  private openGreatGeneralFormationPicker(generalId: number): void {
    const general = this.state.units.find((unit) => unit.id === generalId && unit.owner === this.state.humanCiv);
    if (!general) return;
    const person = GREAT_PERSON_BY_ID[general.greatPersonId ?? ''];
    const size = person?.retireToFormationSize;
    if (!size) return;
    const kind = size === 3 ? 'Army' : 'Corps';
    const targets = greatGeneralFormationTargets(this.state, general);
    if (!targets.length) return;
    const picker = modal(`Retire ${person.name} · Form ${kind}`, { wide: true, className: 'modal-wide' });
    picker.body.append(el('p', { className: 'small muted', text: `Choose one military land unit. ${person.name} will be consumed; the target unit becomes a ${kind}.` }));
    for (const target of targets) {
      const definition = UNIT_BY_ID[target.type];
      picker.body.append(el('div', { className: 'option-row' },
        el('div', { className: 'option-main' },
          el('strong', { text: `${definition?.name ?? target.type} · ${Math.round(target.hp)} HP${(target.formationSize ?? 1) > 1 ? ` · Formation ${target.formationSize}` : ''}` }),
          el('div', { className: 'small muted', text: `At ${target.q}, ${target.r}${target.moves > 0 ? ` · ${target.moves} movement remaining` : ''}` }),
        ),
        button(`Form ${kind}`, 'btn btn-sm btn-primary', () => {
          const result = retireGreatGeneralAction(this.state, general.id, target.id);
          picker.close();
          if (!result.ok) toast(result.reason ?? `Could not form a ${kind}.`, 'bad');
          else this.selectedUnitId = target.id;
          this.updateOverlays();
          this.refresh();
        }),
      ));
    }
  }

  private openGreatAdmiralFormationPicker(admiralId: number): void {
    const admiral = this.state.units.find((unit) => unit.id === admiralId && unit.owner === this.state.humanCiv);
    const person = admiral ? GREAT_PERSON_BY_ID[admiral.greatPersonId ?? ''] : undefined;
    if (!admiral || !(person?.retireToFleet || person?.retireToArmada)) return;
    const targets = greatAdmiralFormationTargets(this.state, admiral);
    if (!targets.length) return;
    const formation = person.retireToArmada ? 'Armada' : 'Fleet';
    const picker = modal(`Retire ${person.name} · Form ${formation}`, { wide: true, className: 'modal-wide' });
    picker.body.append(el('p', { className: 'small muted', text: `Choose one unformed naval military unit within 2 tiles. ${person.name} will be consumed; the target becomes a ${formation}.` }));
    for (const target of targets) {
      const definition = UNIT_BY_ID[target.type];
      picker.body.append(el('div', { className: 'option-row' },
        el('div', { className: 'option-main' },
          el('strong', { text: `${definition?.name ?? target.type} · ${Math.round(target.hp)} HP` }),
          el('div', { className: 'small muted', text: `At ${target.q}, ${target.r}` }),
        ),
        button(`Form ${formation}`, 'btn btn-sm btn-primary', () => {
          const result = retireGreatAdmiralAction(this.state, admiral.id, target.id);
          picker.close();
          if (!result.ok) toast(result.reason ?? 'Could not form a Fleet.', 'bad');
          else this.selectedUnitId = target.id;
          this.updateOverlays();
          this.refresh();
        }),
      ));
    }
  }

  private openGreatAdmiralCityStatePicker(admiralId: number): void {
    const admiral = this.state.units.find((unit) => unit.id === admiralId && unit.owner === this.state.humanCiv);
    const person = admiral ? GREAT_PERSON_BY_ID[admiral.greatPersonId ?? ''] : undefined;
    if (!admiral || !person?.retireCityStateEnvoyTakeover) return;
    const targets = greatAdmiralCityStateTakeoverTargets(this.state, admiral);
    const picker = modal(`Retire ${person.name} · Choose a City-State`);
    if (!targets.length) {
      picker.body.append(el('div', { className: 'empty-state', text: 'No discovered City-State with accessible coastal water.' }));
      return;
    }
    for (const target of targets) {
      const stateName = target.leader ?? target.civ;
      const current = this.state.civs.filter((civ) => civ.alive && !civ.isCityState)
        .sort((a, b) => (b.envoysSent[target.id] ?? 0) - (a.envoysSent[target.id] ?? 0))[0];
      picker.body.append(el('div', { className: 'option-row' },
        el('div', { className: 'option-main' },
          el('strong', { text: stateName }),
          el('div', { className: 'small muted', text: `Current leader: ${current?.leader ?? 'None'} · ${current?.envoysSent[target.id] ?? 0} Envoys` }),
        ),
        button('Seize Suzerain status', 'btn btn-sm btn-primary', () => {
          const result = retireGreatAdmiralToCityStateAction(this.state, admiral.id, target.id);
          picker.close();
          if (!result.ok) toast(result.reason ?? 'Could not retire this Great Admiral.', 'bad');
          else this.selectedUnitId = null;
          this.updateOverlays();
          this.refresh();
        }),
      ));
    }
  }

  private openGreatAdmiralPromotionPicker(admiralId: number): void {
    const admiral = this.state.units.find((unit) => unit.id === admiralId && unit.owner === this.state.humanCiv);
    const person = admiral ? GREAT_PERSON_BY_ID[admiral.greatPersonId ?? ''] : undefined;
    if (!admiral || !(person?.retireNavalUnitPromotion || person?.retireUnitPromotion)) return;
    const targets = greatAdmiralPromotionTargets(this.state, admiral);
    if (!targets.length) return;
    const picker = modal(`Retire ${person.name} · Grant Naval Promotion`, { wide: true, className: 'modal-wide' });
    picker.body.append(el('p', { className: 'small muted', text: 'Choose a naval military unit within 2 tiles. Retiring this Great Admiral grants one promotion level.' }));
    for (const target of targets) {
      const definition = UNIT_BY_ID[target.type];
      picker.body.append(el('div', { className: 'option-row' },
        el('div', { className: 'option-main' },
          el('strong', { text: `${definition?.name ?? target.type} · Level ${target.level}` }),
          el('div', { className: 'small muted', text: `At ${target.q}, ${target.r}` }),
        ),
        button('Choose promotion', 'btn btn-sm btn-primary', () => {
          const options = promotionsForFreeLevel(target);
          picker.body.replaceChildren(el('p', { className: 'small muted', text: `Choose a promotion for ${definition?.name ?? target.type}. Retiring ${person.name} consumes the Great Admiral.` }));
          for (const promotionId of options) {
            const promotion = PROMOTION_BY_ID[promotionId];
            if (!promotion) continue;
            picker.body.append(el('div', { className: 'option-row' },
              el('div', { className: 'option-main' }, el('strong', { text: promotion.name }), el('div', { className: 'small muted', text: promotion.desc })),
              button('Take', 'btn btn-sm btn-primary', () => {
                const result = retireGreatAdmiralForPromotionAction(this.state, admiral.id, target.id, promotionId);
                picker.close();
                if (!result.ok) toast(result.reason ?? 'Could not apply the promotion.', 'bad');
                else this.selectedUnitId = target.id;
                this.updateOverlays();
                this.refresh();
              }),
            ));
          }
        }),
      ));
    }
  }

  private openGreatGeneralCombatStrengthPicker(generalId: number): void {
    const general = this.state.units.find((unit) => unit.id === generalId && unit.owner === this.state.humanCiv);
    const person = general ? GREAT_PERSON_BY_ID[general.greatPersonId ?? ''] : undefined;
    if (!general || !person?.retireOneUnitCombatStrength) return;
    const targets = greatGeneralCombatStrengthTargets(this.state, general);
    if (!targets.length) return;
    const picker = modal(`Retire ${person.name} · Strengthen Unit`, { wide: true, className: 'modal-wide' });
    picker.body.append(el('p', { className: 'small muted', text: `Choose a friendly land military unit on this tile to gain +${person.retireOneUnitCombatStrength} Combat Strength permanently.` }));
    for (const target of targets) {
      const name = UNIT_BY_ID[target.type]?.name ?? target.type;
      picker.body.append(el('div', { className: 'option-row' },
        el('div', { className: 'option-main' }, el('strong', { text: `${name} · ${target.hp} HP` }), el('div', { className: 'small muted', text: `At ${target.q}, ${target.r}` })),
        button('Choose', 'btn btn-sm btn-primary', () => {
          const result = retireGreatGeneralForCombatStrengthAction(this.state, general.id, target.id);
          picker.close();
          if (!result.ok) toast(result.reason ?? 'Could not strengthen that unit.', 'bad');
          else this.selectedUnitId = target.id;
          this.updateOverlays();
          this.refresh();
        }),
      ));
    }
  }

  private greatGeneralPromotionTargets(general: Unit): Unit[] {
    if (general.moves <= 0 || (general.charges ?? 0) <= 0) return [];
    return this.state.units.filter((target) => {
      const def = UNIT_BY_ID[target.type];
      return target.owner === general.owner && def?.domain === 'land' && !!(def.strength || def.rangedStrength || def.bombardStrength) &&
        hexDistance(general.q, general.r, target.q, target.r) <= 2 && promotionsForFreeLevel(target).length > 0;
    });
  }

  private openGreatGeneralPromotionPicker(generalId: number): void {
    const general = this.state.units.find((unit) => unit.id === generalId && unit.owner === this.state.humanCiv);
    const person = general ? GREAT_PERSON_BY_ID[general.greatPersonId ?? ''] : undefined;
    if (!general || !person?.retireUnitPromotion) return;
    const targets = this.greatGeneralPromotionTargets(general);
    if (!targets.length) return;
    const picker = modal(`Retire ${person.name} · Grant Promotion`, { wide: true, className: 'modal-wide' });
    picker.body.append(el('p', { className: 'small muted', text: `Choose a military land unit within 2 tiles. Retiring this Great General grants one promotion level${person.retireUnitPromotionXpBonusPct ? ` and +${person.retireUnitPromotionXpBonusPct}% combat experience` : ''}${person.retireUnitPromotionGoldPct ? ` and Gold equal to ${person.retireUnitPromotionGoldPct}% of its purchase cost` : ''}.` }));
    for (const target of targets) {
      const definition = UNIT_BY_ID[target.type];
      picker.body.append(el('div', { className: 'option-row' },
        el('div', { className: 'option-main' },
          el('strong', { text: `${definition?.name ?? target.type} · Level ${target.level}` }),
          el('div', { className: 'small muted', text: `At ${target.q}, ${target.r}` }),
        ),
        button('Choose promotion', 'btn btn-sm btn-primary', () => {
          const options = promotionsForFreeLevel(target);
          picker.body.replaceChildren(el('p', { className: 'small muted', text: `Choose a promotion for ${definition?.name ?? target.type}. Retiring ${person.name} will consume the Great General.` }));
          for (const promotionId of options) {
            const promotion = PROMOTION_BY_ID[promotionId];
            if (!promotion) continue;
            picker.body.append(el('div', { className: 'option-row' },
              el('div', { className: 'option-main' }, el('strong', { text: promotion.name }), el('div', { className: 'small muted', text: promotion.desc })),
              button('Take', 'btn btn-sm btn-primary', () => {
                const result = retireGreatGeneralForPromotionAction(this.state, general.id, target.id, promotionId);
                picker.close();
                if (!result.ok) toast(result.reason ?? 'Could not apply the promotion.', 'bad');
                else this.selectedUnitId = target.id;
                this.updateOverlays();
                this.refresh();
              }),
            ));
          }
        }),
      ));
    }
  }

  private openImprovementPicker(unitId: number): void {
    const unit = this.state.units.find((u) => u.id === unitId);
    if (!unit) return;
    const tile = getTile(this.state, unit.q, unit.r);
    if (!tile) return;
    const placements = [{ tile, imp: validImprovementsForTile(this.state, unit, tile, { ignoreTech: true }) }];
    if (unit.type === 'builder' || unit.type === 'militaryEngineer') {
      for (const target of this.state.tiles.filter((candidate) => candidate.terrain === 'mountain' && hexDistance(candidate.q, candidate.r, unit.q, unit.r) === 1)) {
        const mountainImprovements = validImprovementsForTile(this.state, unit, target, { ignoreTech: true })
          .filter((imp) => unit.type === 'builder' ? ['skiResort', 'qhapaqNan'].includes(imp.id) : imp.id === 'mountainTunnel');
        if (mountainImprovements.length) placements.push({ tile: target, imp: mountainImprovements });
      }
    }
    const imps = placements.flatMap(({ tile: target, imp }) => imp.map((definition) => ({ tile: target, imp: definition })));
    const m = modal('Build Improvement');
    const civ = this.human;
    const list = el('div', { className: 'option-list' });
    const unlocked = imps.filter(({ imp }) => {
      const requiredTech = improvementRequiredTech(this.state, imp);
      const requiredCivic = improvementRequiredCivic(this.state, imp);
      return (!requiredTech || hasTech(civ, requiredTech)) && (!requiredCivic || civ.civics.includes(requiredCivic));
    });
    const locked = imps.filter((entry) => !unlocked.includes(entry));
    for (const { tile: target, imp } of unlocked) {
      const requiredTech = improvementRequiredTech(this.state, imp);
      const requiredCivic = improvementRequiredCivic(this.state, imp);
      const techName = requiredTech ? TECH_BY_ID[requiredTech]?.name ?? requiredTech : null;
      const civicName = requiredCivic ? CIVIC_BY_ID[requiredCivic]?.name ?? requiredCivic : null;
      const shownYields = imp.id === 'lumberMill' && gameHasExpansion(this.state, 'gatheringStorm')
        ? { ...imp.yields, production: 2 }
        : imp.yields;
      list.append(el('div', { className: 'option-row' },
        el('div', { className: 'option-icon', text: improvementIcon(imp.id) }),
        el('div', { className: 'option-main' },
          el('strong', { text: imp.name }),
          el('div', { className: 'small muted', text: imp.desc ?? '' }),
          el('div', { className: 'small muted', text: techName ? `Requires ${techName}` : civicName ? `Requires ${civicName}` : 'No technology required' }),
          el('div', { className: 'small', text: shownYields ? Object.entries(shownYields).filter(([, v]) => v).map(([k, v]) => `${YIELD_ICON[k as keyof typeof YIELD_ICON] ?? k}${v && v > 0 ? '+' : ''}${v}`).join(' ') : '' }),
        ),
        button(['skiResort', 'qhapaqNan', 'mountainTunnel'].includes(imp.id) && (target.q !== tile.q || target.r !== tile.r)
          ? `Build at ${target.q}, ${target.r}` : 'Build', 'btn btn-sm btn-primary', () => {
          const r = buildImprovementAction(this.state, unitId, imp.id, { q: target.q, r: target.r });
          if (!r.ok) toast(r.reason ?? 'Cannot build that here.', 'bad');
          m.close();
          this.updateOverlays();
          this.refresh();
        }),
      ));
    }
    for (const { imp } of locked) {
      const requiredTech = improvementRequiredTech(this.state, imp);
      const requiredCivic = improvementRequiredCivic(this.state, imp);
      const techName = requiredTech ? TECH_BY_ID[requiredTech]?.name ?? requiredTech : null;
      const civicName = requiredCivic ? CIVIC_BY_ID[requiredCivic]?.name ?? requiredCivic : null;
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

  private openFoundReligionPicker(unitId: number): void {
    const unit = this.state.units.find((candidate) => candidate.id === unitId);
    if (!unit || unit.type !== 'greatProphet') return;
    const names = availableReligionNames(this.state);
    const additional = (['founder', 'worship', 'enhancer'] as const).flatMap((kind) => availableBeliefs(this.state, kind));
    const follower = availableBeliefs(this.state, 'follower');
    const m = modal('Found a Religion');
    if (!names.length || !additional.length || !follower.length) {
      m.body.append(el('div', { className: 'empty-state', text: 'No Religion name or required beliefs remain.' }));
      return;
    }
    const form = el('div', { className: 'religion-form' });
    const makeSelect = (label: string, ids: string[], display: (id: string) => string): HTMLSelectElement => {
      const select = el('select', { className: 'select' });
      for (const id of ids) select.append(el('option', { text: display(id), attrs: { value: id } }));
      form.append(el('label', { className: 'field' }, span('', label), select));
      return select;
    };
    const name = makeSelect('Religion name', names, (id) => id);
    const otherBelief = makeSelect('Additional belief', additional, (id) => `${BELIEF_BY_ID[id]?.kind}: ${BELIEF_BY_ID[id]?.name ?? id} — ${beliefDescription(this.state, id)}`);
    const followerBelief = makeSelect('Follower belief', follower, (id) => `${BELIEF_BY_ID[id]?.name ?? id} — ${beliefDescription(this.state, id)}`);
    form.append(button('Found Religion', 'btn btn-primary', () => {
      const result = foundReligionWithProphetAction(this.state, unitId, name.value, [otherBelief.value, followerBelief.value]);
      if (!result.ok) toast(result.reason ?? 'Cannot found Religion.', 'bad');
      else { this.selectedUnitId = null; m.close(); }
      this.updateOverlays();
      this.refresh();
    }));
    m.body.append(form);
  }

  private openEvangelizePicker(unitId: number): void {
    const unit = this.state.units.find((candidate) => candidate.id === unitId);
    if (!unit) return;
    const m = modal('Evangelize a Belief');
    const options = evangelizeBeliefOptions(this.state, unit);
    if (options.length === 0) {
      m.body.append(el('div', { className: 'empty-state', text: 'This Apostle cannot Evangelize: it needs 3 charges, movement, and a religion with room for another belief.' }));
      return;
    }
    for (const id of options) {
      const belief = BELIEF_BY_ID[id];
      if (!belief) continue;
      m.body.append(el('div', { className: 'option-row' },
        el('div', { className: 'option-icon', text: belief.kind === 'worship' ? '🏛️' : '📿' }),
        el('div', { className: 'option-main' },
          el('strong', { text: belief.name }),
          el('div', { className: 'small muted', text: `${belief.kind} · ${beliefDescription(this.state, id)}` }),
        ),
        button('Choose', 'btn btn-sm btn-primary', () => {
          const result = evangelizeBeliefAction(this.state, unitId, id);
          if (!result.ok) toast(result.reason ?? 'Cannot Evangelize this Belief.', 'bad');
          else this.selectedUnitId = null;
          m.close();
          this.updateOverlays();
          this.refresh();
        }),
      ));
    }
  }

  private openTheologicalCombatPicker(unitId: number): void {
    const attacker = this.state.units.find((candidate) => candidate.id === unitId);
    if (!attacker) return;
    const m = modal('Theological Combat');
    const targetIds = new Set(unitActionView(this.state, unitId).theologicalTargets);
    const targets = this.state.units.filter((target) => targetIds.has(target.id));
    for (const defender of targets) {
      const prediction = theologicalCombatPrediction(this.state, attacker, defender);
      m.body.append(el('div', { className: 'option-row' },
        el('div', { className: 'option-icon', text: '⚔️' }),
        el('div', { className: 'option-main' },
          el('strong', { text: `${UNIT_BY_ID[defender.type]?.name ?? defender.type} · ${defender.hp} HP` }),
          el('div', { className: 'small muted', text: `Strength ${prediction.attackStrength} vs ${prediction.defenseStrength} · estimated damage ${prediction.estimatedDamage} / ${prediction.estimatedRetaliation}` }),
        ),
        button('Review', 'btn btn-sm btn-danger', () => {
          m.close();
          this.focus(defender.q, defender.r);
          this.showAttackPreview({
            q: defender.q,
            r: defender.r,
            health: [
              { name: UNIT_BY_ID[attacker.type]?.name ?? attacker.type, current: attacker.hp, remaining: Math.max(0, attacker.hp - prediction.estimatedRetaliation), max: 100 },
              { name: UNIT_BY_ID[defender.type]?.name ?? defender.type, current: defender.hp, remaining: Math.max(0, defender.hp - prediction.estimatedDamage), max: 100 },
            ],
            execute: () => {
              const result = theologicalCombatAction(this.state, attacker.id, defender.id);
              if (!result.ok) toast(result.reason ?? 'Theological combat failed.', 'bad');
              else this.selectedUnitId = null;
            },
          });
        }),
      ));
    }
    if (targets.length === 0) m.body.append(el('div', { className: 'empty-state', text: 'No adjacent religious units of another Religion.' }));
  }

  private openTradeRoutePicker(unitId: number): void {
    const unit = this.state.units.find((candidate) => candidate.id === unitId);
    const origin = unit ? cityAt(this.state, unit.q, unit.r) : undefined;
    const civ = unit ? getCiv(this.state, unit.owner) : undefined;
    if (!unit || !origin || !civ) return;
    const hasCapacity = civ.tradeRoutes.length < tradeRouteCapacity(this.state, civ);
    const targets = hasCapacity ? tradeRouteOptions(this.state, civ, origin) : [];
    const m = modal('Choose Trade Route Destination');
    m.body.append(el('div', { className: 'trade-route-capacity small', text: `Trade Routes in use: ${civ.tradeRoutes.length} / ${tradeRouteCapacity(this.state, civ)}` }));
    if (!targets.length) {
      m.body.append(el('div', { className: 'empty-state', text: hasCapacity
        ? 'No valid cities are in Trade Route range.'
        : 'All Trade Route capacity is in use. This Trader can choose a route when capacity is available.' }));
      return;
    }
    const list = el('div', { className: 'option-list' });
    for (const { city: destination, path } of targets) {
      const routePreview = routeYields(this.state, civ, origin, destination,
        path.map(({ q, r }) => ({ q, r })));
      const yieldText = Object.entries(routePreview.yields).filter(([, value]) => value)
        .map(([key, value]) => `${YIELD_ICON[key as keyof typeof YIELD_ICON] ?? key}${value > 0 ? '+' : ''}${value}`).join(' ');
      const owner = getCiv(this.state, destination.owner);
      list.append(el('div', { className: 'option-row' },
        el('div', { className: 'option-icon', text: '🏙️' }),
        el('div', { className: 'option-main' },
          el('strong', { text: destination.name }),
          el('div', { className: 'small muted', text: `${destination.owner === civ.id ? 'Domestic' : owner?.leader ?? 'Foreign'} · ${destination.pop} population` }),
          el('div', { className: 'small muted', text: `⏳ ${routePreview.turns} turns for a complete round trip` }),
          el('div', { className: 'small', text: yieldText }),
        ),
        button('Establish', 'btn btn-sm btn-primary', () => {
          const result = establishTradeRouteAction(this.state, unitId, destination.id);
          if (!result.ok) toast(result.reason ?? 'Cannot establish this route.', 'bad');
          else toast(`Trade route established: ${origin.name} → ${destination.name}.`, 'good');
          m.close();
          this.updateOverlays();
          this.refresh();
        }),
      ));
    }
    m.body.append(el('div', { className: 'small muted', text: 'Trade yields go to the origin city and can change as destination districts are built.' }), list);
  }

  private renderCityPanel(): void {
    clear(this.cityPanel);
    if (this.state.spectator && this.state.spectatorViewAll) { this.cityPanel.classList.add('hidden'); return; }
    const city = this.selectedCityId !== null ? getCity(this.state, this.selectedCityId) : undefined;
    if (!city || city.owner !== this.state.humanCiv || this.tilePurchase) { this.cityPanel.classList.add('hidden'); return; }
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
    const encampment = this.state.tiles.find((tile) => tile.cityId === city.id && tile.district?.complete && !tile.district.pillaged &&
      (tile.district.type === 'encampment' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'encampment'));
    const oppidum = this.state.tiles.find((tile) => tile.cityId === city.id && tile.district?.type === 'oppidum' && tile.district.complete && !tile.district.pillaged);
    const prod = el('div', { className: 'city-compact-prod' },
      el('div', { className: 'small muted', text: item ? 'Producing' : 'Idle' }),
      el('div', { className: 'city-prod-title' }, el('strong', { text: item ? itemName(item) : 'Nothing' })),
      item ? bar(item.progress, Math.max(1, cost), 'bar bar-sm', '#e0a35c') : null,
    );
    if (this.state.spectator) {
      if (this.state.spectatorViewAll) { this.cityPanel.classList.add('hidden'); return; }
      this.cityPanel.append(header, yields, growth, prod);
      return;
    }
    const actions = el('div', { className: 'city-compact-actions' },
      button('Manage City', 'btn btn-primary btn-sm', () => openCityPanel(this, city.id)),
      button('Buy Tiles', 'btn btn-sm', () => this.enterTilePurchase(city.id)),
      outerDefenseHp(city) > 0 ? button(city.cityAttackUsed ? 'Bombard Used' : '🏹 Bombard', 'btn btn-sm', () => this.openCityBombard(city.id), { disabled: city.cityAttackUsed || cityBombardTargets(this.state, city).filter((u) => this.human.visible[tileKey(u.q, u.r)]).length === 0 }) : null,
      encampment && outerDefenseMaxHp(city) > 0 ? button(encampment.district?.bombardUsed ? 'Encampment Used' : '🏹 Encampment', 'btn btn-sm', () => this.openCityBombard(city.id, true), { disabled: !!encampment.district?.bombardUsed || encampmentBombardTargets(this.state, city).filter((u) => this.human.visible[tileKey(u.q, u.r)]).length === 0 }) : null,
      oppidum && outerDefenseMaxHp(city) > 0 ? button(oppidum.district?.bombardUsed ? 'Oppidum Used' : '🏹 Oppidum', 'btn btn-sm', () => this.openCityBombard(city.id, 'oppidum'), { disabled: !!oppidum.district?.bombardUsed || oppidumBombardTargets(this.state, city).filter((u) => this.human.visible[tileKey(u.q, u.r)]).length === 0 }) : null,
      item ? null : button('Choose Production', 'btn btn-gold btn-sm', () => openCityPanel(this, city.id)),
    );
    this.cityPanel.append(header, yields, growth, prod, actions);
  }

  private openCityBombard(cityId: number, fromEncampment: boolean | 'oppidum' = false): void {
    const city = getCity(this.state, cityId);
    if (!city || city.owner !== this.state.humanCiv) return;
    const targets = (fromEncampment === 'oppidum' ? oppidumBombardTargets(this.state, city) : fromEncampment ? encampmentBombardTargets(this.state, city) : cityBombardTargets(this.state, city))
      .filter((unit) => this.human.visible[tileKey(unit.q, unit.r)]);
    if (!targets.length) return;
    const dialog = modal(`Bombard from ${fromEncampment === 'oppidum' ? 'Oppidum' : fromEncampment ? 'Encampment' : 'City Center'} · ${city.name}`);
    for (const target of targets) {
      const name = UNIT_BY_ID[target.type]?.name ?? target.type;
      dialog.body.append(el('div', { className: 'option-row' },
        el('div', { className: 'option-main' },
          el('strong', { text: `${name} · ${Math.round(target.hp)} HP` }),
          el('div', { className: 'small muted', text: `At ${target.q}, ${target.r}` }),
        ),
        button('Fire', 'btn btn-sm btn-danger', () => {
          const result = fromEncampment === 'oppidum'
            ? oppidumBombardAction(this.state, city.id, target.id)
            : fromEncampment
              ? encampmentBombardAction(this.state, city.id, target.id)
              : cityBombardAction(this.state, city.id, target.id);
          dialog.close();
          if (!result.ok) toast(result.reason ?? 'Cannot bombard that target.', 'bad');
          else if (result.combat) toast(`Bombardment · dealt ${result.combat.defenderDamage ?? 0} damage${result.combat.killed ? ' · target defeated' : ''}`, 'war', 4000);
          this.refresh();
        }),
      ));
    }
  }

  private renderTilePanel(): void {
    clear(this.tilePanel);
    if (this.state.spectator && this.state.spectatorViewAll) { this.tilePanel.classList.add('hidden'); return; }
    if (this.selectedTileKey === null || this.pendingAttack || this.tilePurchase) {
      this.tilePanel.classList.add('hidden');
      return;
    }
    const [q, r] = this.selectedTileKey.split(',').map(Number);
    const tile = getTile(this.state, q, r);
    if (!tile) { this.tilePanel.classList.add('hidden'); return; }
    const human = this.human;
    const explored = !!human.explored[this.selectedTileKey];
    const unitsHere = unitsAt(this.state, tile.q, tile.r).filter((u) => unitVisibleToCiv(this.state, u, human.id));
    const enemy = unitsHere.find((u) => u.owner !== human.id);
    const city = tile.cityId !== undefined ? getCity(this.state, tile.cityId) : undefined;

    this.tilePanel.classList.remove('hidden');

    if (!explored) {
      this.tilePanel.append(el('div', { className: 'tile-head' }, el('strong', { text: 'Unexplored' }), el('button', { className: 'icon-btn small', text: '✕', onclick: () => this.clearSelection() })),
        el('div', { className: 'small muted', text: 'Send a unit to explore this area.' }));
      return;
    }

    const y = tileYields(this.state, tile, human);
    const appeal = tileAppeal(this.state, tile);
    const owner = tile.owner !== undefined ? this.state.civs[tile.owner] : undefined;
    const pendingMoveUnit = this.pendingMove?.q === tile.q && this.pendingMove.r === tile.r
      ? this.state.units.find((unit) => unit.id === this.pendingMove?.unitId)
      : undefined;
    const res = tile.resource ? RESOURCE_BY_ID[tile.resource] : undefined;
    const revealTech = res && resourceRevealTech(this.state, res);
    const visibleRes = res && (!revealTech || hasTech(human, revealTech)) ? res : undefined;
    const droughtFoodProtected = !!city && this.state.tiles.some((candidate) => candidate.cityId === city.id && (
      candidate.improvement === 'stepwell' ||
      candidate.district?.complete && !candidate.district.pillaged &&
        ['aqueduct', 'dam', 'bath'].includes(candidate.district.type)
    ));
    const rows: HTMLElement[] = [
      el('div', { className: 'tile-head' },
        el('div', {},
          el('strong', { text: `${tile.terrain.charAt(0).toUpperCase() + tile.terrain.slice(1)}${tile.hills ? ' Hills' : ''}` }),
          el('div', { className: 'small muted', text: [tile.feature, tile.river ? 'river' : '', tile.freshWater ? 'fresh water' : ''].filter(Boolean).join(' · ') }),
        ),
        el('button', { className: 'icon-btn small', text: '✕', onclick: () => this.clearSelection() }),
      ),
      ...(pendingMoveUnit ? [el('div', { className: 'tile-move-notice small muted', text: `Move preview · ${UNIT_BY_ID[pendingMoveUnit.type]?.name ?? 'Unit'} · confirm from the unit panel.` })] : []),
      el('div', { className: 'tile-line' }, span('tile-ico', '✨'), span('', `Appeal ${appeal >= 0 ? '+' : ''}${appeal} (${appealLevel(appeal)})`)),
    ];
    if (tile.coastalLowland) rows.push(el('div', { className: 'tile-line' }, span('tile-ico', '🌊'), span('',
      tile.coastalSubmerged ? `Coastal Lowland ${tile.coastalLowland}m · permanently submerged` :
        `Coastal Lowland ${tile.coastalLowland}m${tile.coastalFlooded ? ' · flooded (unworkable)' : ''}`)));
    if ((tile.droughtTurns ?? 0) > 0) rows.push(el('div', { className: 'tile-line' },
      span('tile-ico', '🌵'), span('', `Drought · ${droughtFoodProtected ? 'Food loss prevented' : '−1 Food'} · ${tile.droughtTurns} turns remaining`)));
    for (const hurricane of this.state.activeHurricanes ?? []) {
      const center = getTile(this.state, hurricane.q, hurricane.r);
      const radius = hurricane.category === 4 ? 1 : 2;
      if (center && tileDistance(tile, center) <= radius) rows.push(el('div', { className: 'tile-line' },
        span('tile-ico', '🌀'), span('', `Category ${hurricane.category} Hurricane · ${hurricane.turnsRemaining} turns remaining`)));
    }
    for (const blizzard of this.state.activeBlizzards ?? []) {
      const center = getTile(this.state, blizzard.q, blizzard.r);
      const radius = blizzard.severity === 'significant' ? 1 : 2;
      if (center && tileDistance(tile, center) <= radius) rows.push(el('div', { className: 'tile-line' },
        span('tile-ico', '❄️'), span('', `${blizzard.severity === 'crippling' ? 'Crippling' : 'Significant'} Blizzard · ${blizzard.turnsRemaining} turns remaining`)));
    }
    if (visibleRes) rows.push(el('div', { className: 'tile-line' }, span('tile-ico', resourceIcon(visibleRes.id)), span('', `${visibleRes.name} (${visibleRes.kind})`)));
    if (tile.nationalParkId !== undefined) rows.push(el('div', { className: 'tile-line' }, span('tile-ico', '🌲'), span('', 'National Park')));
    if (tile.improvement) {
      const imp = IMPROVEMENT_BY_ID[tile.improvement];
      rows.push(el('div', { className: 'tile-line' }, span('tile-ico', improvementIcon(tile.improvement)), span('', `${imp?.name ?? tile.improvement}${tile.improvementPillaged ? ' (pillaged)' : ''}`)));
    }
    if (tile.district) {
      const d = DISTRICT_BY_ID[tile.district.type];
      rows.push(el('div', { className: 'tile-line' }, el('span', { className: 'tile-ico' }, iconGlyph(districtDisplayIcon(tile.district.type))), span('', `${d?.name ?? tile.district.type}${tile.district.complete ? '' : ' (under construction)'}`)));
      if (tile.district.complete && (tile.district.type === 'encampment' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'encampment')) {
        const districtHp = tile.district.hp ?? 200;
        const defensesHp = tile.district.outerDefenseHp ?? (city ? outerDefenseHp(city) : 0);
        rows.push(el('div', { className: 'tile-line' }, span('tile-ico', '🛡️'), span('', `Encampment HP ${districtHp}/200${defensesHp > 0 ? ` · Walls ${Math.round(defensesHp)} HP` : ''}${tile.district.pillaged ? ' · Conquered' : ''}`)));
      }
    }
    if (tile.wonder) rows.push(el('div', { className: 'tile-line' }, el('span', { className: 'tile-ico' }, iconGlyph(wonderDisplayIcon(tile.wonder))), span('', WONDER_BY_ID[tile.wonder]?.name ?? tile.wonder)));
    if (tile.naturalWonder) rows.push(el('div', { className: 'tile-line' }, span('tile-ico', '✨'), span('', 'Natural Wonder')));
    if (tile.antiquitySite && (tile.antiquitySite.kind === 'shipwreck'
      ? human.civics.includes('culturalHeritage')
      : human.civics.includes('naturalHistory'))) {
      const shipwreck = tile.antiquitySite.kind === 'shipwreck';
      rows.push(el('div', { className: 'tile-line' }, span('tile-ico', shipwreck ? '⚓' : '🏺'),
        span('', `${shipwreck ? 'Shipwreck' : 'Antiquity Site'} — an Archaeologist can excavate an Artifact here.`)));
    }

    if (enemy) {
      const edef = UNIT_BY_ID[enemy.type];
      const enemyOwner = this.state.civs.find((civ) => civ.id === enemy.owner);
      const enemyLabel = enemy.owner < 0 ? 'Barbarian' : this.human.diplomacy[enemy.owner]?.war ? 'Enemy' : 'Foreign unit';
      rows.push(el('div', { className: 'tile-enemy' },
        el('span', { className: 'tile-ico' }, iconGlyph(edef ? unitDisplayIcon(edef.id, edef.class) : '⚔️')),
        span('', `${enemyLabel}${enemyOwner ? ` · ${civName(enemyOwner)}` : ''} ${edef?.name ?? 'Unit'} · ${Math.round(enemy.hp)} HP`),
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
    if (this.tilePurchase) {
      const city = getCity(this.state, this.tilePurchase.cityId);
      this.placementBanner.classList.remove('hidden');
      this.placementBanner.append(
        el('span', { className: 'placement-text', text: this.renderer.selection.placementTiles.size
          ? `Buy tiles for ${city?.name ?? 'city'} · 🪙 ${fmt(this.human.gold)} · Tap a highlighted tile.`
          : 'No border tiles available to buy.' }),
        button('Done', 'btn btn-sm btn-ghost', () => this.cancelTilePurchase()),
      );
      return;
    }
    if (!this.placement) { this.placementBanner.classList.add('hidden'); return; }
    this.placementBanner.classList.remove('hidden');
    const city = getCity(this.state, this.placement.cityId);
    const name = this.placement.kind === 'district'
      ? DISTRICT_BY_ID[this.placement.id as keyof typeof DISTRICT_BY_ID]?.name ?? this.placement.id
      : WONDER_BY_ID[this.placement.id]?.name ?? this.placement.id;
    const legalTileCount = this.renderer.selection.placementTiles.size;
    this.placementBanner.append(
      el('span', { className: 'placement-text', text: legalTileCount
        ? this.placement.kind === 'district'
          ? `Place ${name} for ${city?.name ?? 'city'} · Green: valid · Red: blocked · ${legalTileCount} valid tiles. Badges show adjacency yields.`
          : `Place ${name} for ${city?.name ?? 'city'} · ${legalTileCount} legal tiles highlighted.`
        : `No legal tiles for ${name} in ${city?.name ?? 'city'} yet. Red tiles are blocked by ownership, terrain, or district rules.` }),
      button('Cancel', 'btn btn-sm btn-ghost', () => this.cancelPlacement()),
    );
  }

  // -------------------------------------------------------------------------
  // Actions
  // -------------------------------------------------------------------------

  endTurn(): void {
    if (this.state.spectator) return;
    if (this.busy || this.state.winner || this.state.defeated) return;
    if (this.state.worldCongressNobelProposal && !this.state.worldCongressNobelProposal.votes[this.human.id]) { openDiplomacyPanel(this); return; }
    if (gameHasExpansion(this.state, 'riseAndFall') && this.human.dedicationPending) { this.openDedicationPicker(); return; }
    const policyBlocker = policySlotsBlocker(this.state, this.human);
    if (policyBlocker) { toast(policyBlocker, 'bad'); openGovernmentPanel(this); return; }
    if (this.tilePurchase) this.cancelTilePurchase();
    this.pendingAttack = null;
    this.renderTileActions();
    this.coastalRaidUnitId = null;
    this.busy = true;
    this.busyOverlay.classList.remove('hidden');
    const beforeNotes = this.state.notifications.length;
    window.setTimeout(() => {
      let nextHumanPlayer = false;
      let turnAdvanced = false;
      let turnError: string | undefined;
      try {
        const result = endTurnAction(this.state);
        if (!result.ok) turnError = result.reason ?? 'Could not end the turn.';
        nextHumanPlayer = !!result.nextHumanPlayer;
        turnAdvanced = !!result.turnAdvanced;
      } catch (err) {
        console.error(err);
        turnError = 'Something went wrong while ending the turn. The game has been saved.';
        autosave(this.state);
      }
      this.busy = false;
      this.busyOverlay.classList.add('hidden');
      if (turnError) {
        toast(turnError, 'bad', 6000);
        this.refresh();
        return;
      }
      if (nextHumanPlayer && !turnAdvanced) {
        this.selectedUnitId = null;
        this.selectedCityId = null;
        this.selectedTileKey = null;
        this.pendingAttack = null;
        this.placement = null;
        this.refresh();
        this.showHotSeatHandoff();
        return;
      }
      this.processNewNotifications(beforeNotes);
      if (this.selectedUnitId !== null) {
        const selected = this.state.units.find((unit) => unit.id === this.selectedUnitId);
        if (!selected || selected.owner !== this.human.id || !unitAwaitsOrders(selected)) this.selectedUnitId = null;
      }
      if (this.selectedCityId !== null && !this.state.cities.some((c) => c.id === this.selectedCityId)) this.selectedCityId = null;
      this.updateOverlays();
      this.refresh();
      if (this.state.winner || this.state.defeated) this.showVictory();
      else {
        const human = this.human;
        const y = civYields(this.state, human);
        toast(`Turn ${this.state.turn} · +${fmt(y.science, 1)} science · +${fmt(y.culture, 1)} culture · ${y.goldIncome >= 0 ? '+' : ''}${fmt(y.goldIncome, 1)} gold`, 'info', 3000);
        if (nextHumanPlayer) {
          this.selectedUnitId = null;
          this.selectedCityId = null;
          this.selectedTileKey = null;
          this.refresh();
          this.showHotSeatHandoff();
          return;
        }
        const completedRoute = this.state.notifications.slice(beforeNotes)
          .find((notification) => notification.civ === human.id && notification.traderUnitId !== undefined);
        const completedTrader = completedRoute?.traderUnitId === undefined
          ? undefined
          : this.state.units.find((unit) => unit.id === completedRoute.traderUnitId && unit.owner === human.id);
        if (completedTrader?.tradeRouteId === undefined && completedTrader && completedTrader.moves > 0) {
          this.selectUnit(completedTrader.id);
        } else {
          const selected = this.selectedUnitId === null ? undefined : this.state.units.find((unit) => unit.id === this.selectedUnitId);
          if (selected?.type === 'trader' && selected.tradeRouteId === undefined && selected.moves > 0) {
            this.openTradeRoutePicker(selected.id);
          } else if (this.state.units.some((u) => u.owner === human.id && u.moves > 0) && !this.selectedUnitId) this.selectNextUnit();
        }
      }
    }, 40);
  }

  private showHotSeatHandoff(): void {
    this.hotSeatHandoffActive = true;
    const next = this.human;
    const overlay = el('div', { className: 'hotseat-handoff' },
      el('div', { className: 'hotseat-handoff-card' },
        el('div', { className: 'hotseat-handoff-icon', text: '♟' }),
        el('h2', { text: `Pass the device to ${civLeader(next)} of ${civDisplayNameFor(next)}` }),
        el('p', { text: 'The map is hidden until the next player is ready.' }),
        button(`Continue as ${civLeader(next)}`, 'btn btn-primary btn-lg', () => {
          this.hotSeatHandoffActive = false;
          overlay.remove();
          this.refresh();
          if (next.isHuman && Object.values(next.diplomacy).some((relation) => !!relation.tradeOfferPending)) {
            openDiplomacyPanel(this);
            return;
          }
          const waitingTrader = this.state.units.find((unit) => unit.owner === next.id && unit.type === 'trader' &&
            unit.tradeRouteId === undefined && !unit.tradeRouteLockedUntilNextTurn && unit.moves > 0);
          if (waitingTrader) this.selectUnit(waitingTrader.id);
          else {
            this.focusInitial();
            this.showPendingGreetings();
          }
        }),
      ),
    );
    document.body.append(overlay);
    overlay.querySelector('button')?.focus();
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
      // Saves made before the first-contact Continue button completed the
      // formal greeting may already have this UI-seen flag. Finish that
      // greeting once on load so diplomacy and trade offers can proceed.
      if (!other.isCityState && civ.flags[`greeted:${other.id}`] && !civ.diplomacy[other.id]?.greeted) {
        greetAction(this.state, other.id);
      }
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
      ? `${CITY_STATE_BY_ID[other.civ]?.name ?? civDisplayNameFor(other)} welcomes contact. ${other.flags['firstDiscoveredBy'] === civ.id
        ? 'Your civilization was first to discover them, so an Envoy has been assigned automatically.'
        : 'You can assign earned Envoys later from the City-States panel.'}`
      : `${civLeader(other)} of ${civDisplayNameFor(other)} greets you. “May our peoples prosper side by side.”`;
    m.body.append(
      el('div', { className: 'meet-portrait', text: other.isCityState ? '🏛️' : civLeaderIcon(other) }),
      el('p', { className: 'meet-text', text }),
      el('div', { className: 'small muted', text: `${civLeader(other)} · ${relationshipSummaryText(this.state, civ, other)} · attitude ${Math.round(d?.attitude ?? 0)}` }),
    );
    const actions = el('div', { className: 'meet-actions' });
    const close = () => {
      if (!other.isCityState && !d?.greeted) greetAction(this.state, other.id);
      m.close(); this.refresh();
    };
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
    const defeated = !winner && this.state.defeated;
    if (!winner && !defeated) return;
    if (defeated) {
      const timeDefeat = this.state.defeatReason === 'time';
      const screen = el('div', { className: 'victory-screen' },
        el('div', { className: 'victory-modal' },
          el('div', { className: 'victory-big-icon', text: '🌍' }),
          el('h1', { text: 'Defeat' }),
          el('h2', { text: timeDefeat ? 'The turn limit was reached' : 'Your civilization has been eliminated' }),
          el('p', { className: 'muted', text: timeDefeat
            ? 'Score Victory was disabled, so the game ended without a winner.'
            : 'You lost your final city. Your civilization can no longer take actions.' }),
          el('div', { className: 'victory-actions' },
            button('View Rankings', 'btn btn-ghost', () => { screen.remove(); openRankingsPanel(this); }),
            button('Main Menu', 'btn btn-primary', () => { screen.remove(); this.exitToMenu(); }),
          ),
        ),
      );
      document.body.append(screen);
      return;
    }
    if (!winner) return;
    const civ = this.state.civs[winner.civ];
    const humanWon = (this.state.humanCivOrder ?? [this.state.humanCiv]).includes(winner.civ);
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
