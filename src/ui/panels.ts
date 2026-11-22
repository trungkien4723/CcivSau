import type { City, Civ, GameState, Mods, ProductionItem } from '../game/types';
import type { GameApp, PanelKind } from './app';
import { GREAT_PERSON_CLASSES, YIELD_KEYS, tileKey } from '../game/types';
import { TECHS, TECH_BY_ID } from '../game/data/techs';
import { CIVICS, CIVIC_BY_ID } from '../game/data/civics';
import { UNITS, UNIT_BY_ID } from '../game/data/units';
import { BUILDING_BY_ID } from '../game/data/buildings';
import { DISTRICT_BY_ID } from '../game/data/districts';
import { WONDER_BY_ID, WONDERS } from '../game/data/wonders';
import { PROJECT_BY_ID } from '../game/data/projects';
import { GOVERNMENTS, GOVERNMENT_BY_ID, POLICIES, POLICY_BY_ID } from '../game/data/governments';
import { BELIEFS, BELIEF_BY_ID, RELIGION_NAMES } from '../game/data/religions';
import { CITY_STATE_BY_ID, DIFFICULTY_BY_ID } from '../game/data/cityStates';
import { CIV_BY_ID } from '../game/data/civs';
import { GREAT_PERSON_BY_ID } from '../game/data/greatPeople';
import { RESOURCE_BY_ID, IMPROVEMENT_BY_ID, NATURAL_WONDER_BY_ID } from '../game/data/terrain';
import {
  availableBuildingsForCity, availableDistrictsForCity, availableProjectsForCity, availableUnitsForCiv,
  districtCountForCity, maxDistricts, productionCost, productionPerTurn, queueItem, purchaseCostGold,
  purchaseCostFaith, itemName, productionQueueBlockerReason, cityIsBesieged,
} from '../game/cities';
import { cityStats, cityBuildings, civYields, cityDefenseStrength } from '../game/yields';
import {
  availableCivics, availableTechs, civicCost, civicPercent, researchPercent, techCost,
} from '../game/research';
import {
  availablePantheons, availableBeliefs, availableReligionNames, canFoundPantheon, canFoundReligion,
  religionById, cityPressureSummary,
} from '../game/religion';
import { allGreatPersonProgress, canRecruit } from '../game/greatPeople';
import { currentGovernment, policySlots, availableGovernments, unlockedPolicies } from '../game/politics';
import { attitudeLabel, canDeclareWar, canMakePeace, relationshipSummary, suzerainOf } from '../game/diplomacy';
import { scoreCiv, victoryProgress, victoryName } from '../game/victory';
import { tradeRouteCapacity, tradeRouteTargets, tradeSummary, routeYields } from '../game/trade';
import { civMods, getSuzerain } from '../game/mods';
import { getCiv, getTile, getCity, tileDistance } from '../game/map';
import { eraIndex } from '../game/types';
import {
  buyGoldAction, buyFaithAction, denounceAction, declareFriendshipAction, declareWarAction,
  giftGoldAction, greetAction, makePeaceAction, openBordersAction, sendEnvoyAction,
  tradeAgreementAction, setCivicAction, setResearchAction,
  adoptGovernmentAction, togglePolicyAction, foundPantheonAction, foundReligionAction,
  recruitGreatPersonAction, setCityProductionAction, cancelProductionAction, moveProductionAction,
  setCityFocusAction,
} from '../game/actions';
import {
  DISTRICT_ICON, ERA_ICON, GREAT_PERSON_ICON, POLICY_SLOT_ICON, YIELD_COLOR, YIELD_ICON,
  buildingIcon, improvementIcon, projectIcon, resourceIcon, unitIcon, wonderIcon, eraLabel,
} from './icons';
import { bar, button, clear, confirmDialog, div, el, fmt, icon, modal, progressLine, section, signed, span, toast } from './dom';
import { saveGame, downloadSave, uploadSave, autosave } from '../game/save';

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

export function civName(civ: Civ): string {
  if (civ.isCityState) return CITY_STATE_BY_ID[civ.civ]?.name ?? civ.civ;
  return CIV_BY_ID[civ.civ]?.name ?? civ.civ;
}

export function civLeader(civ: Civ): string {
  if (civ.isCityState) return CITY_STATE_BY_ID[civ.civ]?.name ?? civ.civ;
  return CIV_BY_ID[civ.civ]?.leader ?? civ.leader;
}

export function civAdjective(civ: Civ): string {
  if (civ.isCityState) return CITY_STATE_BY_ID[civ.civ]?.name ?? civ.civ;
  return CIV_BY_ID[civ.civ]?.adjective ?? civ.civ;
}

export function modsText(mods?: Mods): string {
  if (!mods) return '';
  const labels: Record<string, string> = {
    cityFood: 'Food', cityProduction: 'Production', cityGold: 'Gold', cityScience: 'Science',
    cityCulture: 'Culture', cityFaith: 'Faith', foodPct: 'Food %', productionPct: 'Production %',
    goldPct: 'Gold %', sciencePct: 'Science %', culturePct: 'Culture %', faithPct: 'Faith %',
    empireGold: 'Empire Gold', empireScience: 'Empire Science', empireCulture: 'Empire Culture',
    empireFaith: 'Empire Faith', housing: 'Housing', amenities: 'Amenities', combat: 'Combat',
    rangedCombat: 'Ranged Combat', cityDefense: 'City Defense', unitProductionPct: 'Unit Production %',
    settlerProductionPct: 'Settler Production %', builderProductionPct: 'Builder Production %',
    districtProductionPct: 'District Production %', wonderProductionPct: 'Wonder Production %',
    buildingProductionPct: 'Building Production %', tradeRoutes: 'Trade Routes', tradeGold: 'Trade Gold',
    tradeScience: 'Trade Science', tradeCulture: 'Trade Culture', tradeFaith: 'Trade Faith',
    greatPeoplePct: 'Great People %', tourismPct: 'Tourism %', movement: 'Movement', sight: 'Sight',
    builderCharges: 'Builder Charges', borderGrowthPct: 'Border Growth %', growthPct: 'Growth %',
    maintenance: 'Maintenance', unitCostPct: 'Unit Cost %', eurekaPct: 'Eureka %',
    inspirationPct: 'Inspiration %', eraScore: 'Era Score', warWeariness: 'War Weariness',
    goldPurchaseDiscount: 'Gold Purchase Discount %', faithPurchaseDiscount: 'Faith Purchase Discount %',
    vsCity: 'vs Cities', vsBarbarians: 'vs Barbarians', heal: 'Healing', extraWildcard: 'Wildcard Slot',
    extraMilitary: 'Military Slot', extraEconomic: 'Economic Slot', extraDiplomatic: 'Diplomatic Slot',
    firstStrikeDamage: 'First Strike', greatGeneralPct: 'Great General %',
    greatScientistPct: 'Great Scientist %', greatProphetPct: 'Great Prophet %',
  };
  const parts: string[] = [];
  for (const [k, v] of Object.entries(mods)) {
    if (typeof v !== 'number' || v === 0) continue;
    const suffix = k.endsWith('Pct') || k.includes('Discount') ? '%' : '';
    parts.push(`${signed(v, Number.isInteger(v) ? 0 : 1)}${suffix} ${labels[k] ?? k}`);
  }
  return parts.join(' · ');
}

function civDot(civ: Civ, size = 10): HTMLElement {
  return el('span', { className: 'civ-dot', style: { width: `${size}px`, height: `${size}px`, background: civ.color } });
}

function queueWithFeedback(app: GameApp, state: GameState, cityId: number, item: ProductionItem): void {
  const r = setCityProductionAction(state, cityId, item);
  if (!r.ok) toast(r.reason ?? 'Cannot produce that.', 'bad');
  else toast(`${itemName(item)} added to the queue.`, 'good');
}

function lockedNote(text: string): HTMLElement {
  return el('div', { className: 'locked-note' }, icon('🔒'), span('', text));
}

function tabBar(tabs: { id: string; label: string; iconText?: string }[], active: string, onSelect: (id: string) => void): HTMLElement {
  const barNode = el('div', { className: 'tab-bar' });
  for (const t of tabs) {
    barNode.append(el('button', {
      className: `tab ${active === t.id ? 'active' : ''}`,
      onclick: () => onSelect(t.id),
    }, t.iconText ? span('tab-ico', t.iconText) : null, span('', t.label)));
  }
  return barNode;
}

// ---------------------------------------------------------------------------
// City panel
// ---------------------------------------------------------------------------

export function openCityPanel(app: GameApp, cityId: number): void {
  const state = app.state;
  const city = getCity(state, cityId);
  if (!city) return;
  const m = modal(city.name, { wide: true, className: 'city-modal' });
  let tab: 'units' | 'buildings' | 'districts' | 'wonders' | 'projects' | 'queue' = 'units';
  let buyMode: 'gold' | 'faith' = 'gold';

  const render = () => {
    const live = getCity(state, cityId);
    if (!live) { m.close(); return; }
    const civ = getCiv(state, live.owner);
    if (!civ) { m.close(); return; }
    const st = cityStats(state, live);
    m.setTitle(`${live.name}${live.isCapital ? ' 👑' : ''}`);
    clear(m.body);

    const head = el('div', { className: 'city-head' },
      el('div', { className: 'city-badge', style: { '--civ-color': civ.color } },
        el('span', { className: 'city-badge-icon', text: '🏙️' }),
        el('span', { className: 'city-badge-pop', text: String(live.pop) }),
      ),
      el('div', { className: 'city-head-info' },
        el('div', { className: 'city-head-line' },
          el('strong', { text: civName(civ) }),
          span('muted', ` · founded turn ${live.foundedTurn}`),
          live.religion !== null ? el('span', { className: 'pill religion-pill', text: religionById(state, live.religion)?.name ?? 'Religion' }) : null,
        ),
        el('div', { className: 'city-head-line small muted', text: `${live.focus} focus · ${st.workedTiles.length} worked tiles · ${st.districtCount} ${st.districtCount === 1 ? 'district' : 'districts'}` }),
      ),
      el('div', { className: 'city-hp' },
        el('div', { className: 'small muted', text: `HP ${Math.round(live.hp)} · Defense ${cityDefenseStrength(state, live)}${cityIsBesieged(state, live) ? ' · Besieged (no healing)' : ''}` }),
        bar(live.hp, 200, 'bar bar-sm', '#7fe08a'),
      ),
    );

    const yieldsRow = el('div', { className: 'yield-row' });
    for (const k of YIELD_KEYS) {
      yieldsRow.append(el('span', { className: 'yield-chip', style: { '--yc': YIELD_COLOR[k] } },
        el('span', { className: 'yc-icon', text: YIELD_ICON[k] }),
        el('span', { className: 'yc-val', text: fmt(st.yields[k], 1) }),
      ));
    }
    yieldsRow.append(el('span', { className: 'yield-chip', style: { '--yc': '#8fe3a0' } },
      el('span', { className: 'yc-icon', text: '🌱' }),
      el('span', { className: 'yc-val', text: `${signed(st.foodSurplus, 1)}/turn` }),
    ));

    const statsRow = el('div', { className: 'city-stats-row' },
      statBox('Population', `${live.pop}`, `Growth in ${st.turnsToGrow > 0 ? `${st.turnsToGrow} turns` : '—'}`, bar(live.food, st.growthNeeded, 'bar bar-sm', '#9bd36a')),
      statBox('Housing', `${st.housing}`, live.pop >= st.housing ? 'Growth capped' : live.pop >= st.housing - 1 ? 'Growth slowed' : 'Comfortable', bar(live.pop, st.housing, 'bar bar-sm', '#63c6e8')),
      statBox('Amenities', `${st.amenities}`, `Needs ${st.amenitiesNeeded}`, bar(st.amenities, Math.max(1, st.amenitiesNeeded), 'bar bar-sm', '#c98ce8')),
      statBox('Production', `${fmt(st.yields.production, 1)}`, `${st.buildings.length} ${st.buildings.length === 1 ? 'building' : 'buildings'}`, null),
    );

    const focusRow = el('div', { className: 'focus-row' },
      span('small muted', 'Focus'),
      ...(['balanced', 'food', 'production', 'gold', 'science', 'culture', 'faith'] as const).map((f) =>
        el('button', {
          className: `chip ${live.focus === f ? 'active' : ''}`,
          onclick: () => { setCityFocusAction(state, cityId, f); app.refresh(); render(); },
        }, f.charAt(0).toUpperCase() + f.slice(1)),
      ),
    );

    const queueBox = el('div', { className: 'city-queue' });
    if (live.production.length === 0) {
      queueBox.append(el('div', { className: 'empty-state' }, icon('🏗️'), span('', 'Nothing is being produced. Choose something below.')));
    } else {
      live.production.forEach((item, idx) => {
        const cost = productionCost(state, live, item);
        const per = productionPerTurn(state, live, item);
        const row = el('div', { className: `queue-row ${idx === 0 ? 'current' : ''}` },
          el('div', { className: 'queue-icon', text: productionIcon(item) }),
          el('div', { className: 'queue-main' },
            el('div', { className: 'queue-title' },
              el('strong', { text: itemName(item) }),
              idx === 0 ? el('span', { className: 'pill pill-blue', text: `${per > 0 ? Math.ceil((cost - item.progress) / per) : '∞'} turns` }) : null,
            ),
            bar(item.progress, cost, 'bar bar-sm', '#e0a35c'),
            el('div', { className: 'small muted', text: `${fmt(item.progress)} / ${fmt(cost)} production${item.q !== undefined ? ` · ${item.q},${item.r}` : ''}` }),
          ),
          el('div', { className: 'queue-actions' },
            idx > 0 ? el('button', { className: 'icon-btn small', text: '↑', title: 'Move up', onclick: () => { moveProductionAction(state, cityId, idx, -1); app.refresh(); render(); } }) : null,
            idx < live.production.length - 1 ? el('button', { className: 'icon-btn small', text: '↓', title: 'Move down', onclick: () => { moveProductionAction(state, cityId, idx, 1); app.refresh(); render(); } }) : null,
            el('button', { className: 'icon-btn small danger', text: '✕', title: 'Cancel', onclick: () => { cancelProductionAction(state, cityId, idx); app.refresh(); render(); } }),
          ),
        );
        queueBox.append(row);
      });
    }

    const tabs = tabBar([
      { id: 'queue', label: 'Queue', iconText: '📋' },
      { id: 'units', label: 'Units', iconText: '⚔️' },
      { id: 'buildings', label: 'Buildings', iconText: '🏢' },
      { id: 'districts', label: 'Districts', iconText: '🏙️' },
      { id: 'wonders', label: 'Wonders', iconText: '🏛️' },
      { id: 'projects', label: 'Projects', iconText: '🛠️' },
    ], tab, (id) => { tab = id as typeof tab; render(); });

    const optionsBox = el('div', { className: 'options-list' });
    if (tab === 'queue') {
      optionsBox.append(el('div', { className: 'queue-help' },
        el('h3', { text: 'Production Queue' }),
        el('p', { className: 'muted small', text: 'Add items from the other tabs. The city works on the first item, then continues down the queue.' }),
        el('div', { className: 'quick-links' },
          button('⚔️ Units', 'btn btn-ghost btn-sm', () => { tab = 'units'; render(); }),
          button('🏢 Buildings', 'btn btn-ghost btn-sm', () => { tab = 'buildings'; render(); }),
          button('🏙️ Districts', 'btn btn-ghost btn-sm', () => { tab = 'districts'; render(); }),
          button('🏛️ Wonders', 'btn btn-ghost btn-sm', () => { tab = 'wonders'; render(); }),
        ),
        el('h3', { className: 'mt', text: 'City Details' }),
        el('div', { className: 'detail-list' },
          detailLine('Buildings', st.buildings.map((b) => BUILDING_BY_ID[b]?.name ?? b).join(', ') || 'None'),
          detailLine('Districts', state.tiles.filter((t) => t.cityId === live.id && t.district).map((t) => DISTRICT_BY_ID[t.district!.type]?.name ?? t.district!.type).join(', ') || 'None'),
          detailLine('Religion', live.religion !== null ? religionById(state, live.religion)?.name ?? '—' : 'None'),
          detailLine('Maintenance', `${fmt(st.maintenance, 1)} Gold/turn`),
          detailLine('Tourism', `${fmt(st.tourism, 1)}/turn`),
        ),
      ));
    } else if (tab === 'units') {
      const units = availableUnitsForCiv(state, civ);
      for (const u of units) {
        const item: ProductionItem = { kind: 'unit', id: u.id, progress: 0 };
        const cost = productionCost(state, live, item);
        const per = productionPerTurn(state, live, item);
        const blocker = unitBlocker(civ, live, u.id, state);
        const queueBlocker = productionQueueBlockerReason(state, live, item, true) ?? blocker;
        const goldCost = purchaseCostGold(state, live, item);
        optionsBox.append(optionRow({
          iconText: unitIcon(u.id, u.class),
          title: u.name,
          subtitle: `${u.class} · ${u.era}${u.strength ? ` · ${u.strength} STR` : ''}${u.rangedStrength ? ` · ${u.rangedStrength} RNG` : ''}${u.movement ? ` · ${u.movement} MOV` : ''}`,
          desc: u.desc ?? '',
          cost,
          turns: per > 0 ? Math.ceil(cost / per) : 999,
          disabled: !!queueBlocker,
          reason: queueBlocker ?? undefined,
          onQueue: () => { queueWithFeedback(app, state, cityId, item); app.refresh(); render(); },
          buy: civ.gold >= goldCost && !blocker ? {
            label: `🪙 ${fmt(goldCost)}`,
            title: 'Buy with Gold',
            onClick: () => {
              const r = buyGoldAction(state, cityId, 'unit', u.id);
              if (!r.ok) toast(r.reason ?? 'Purchase failed.', 'bad');
              app.refresh(); render();
            },
          } : undefined,
        }));
      }
    } else if (tab === 'buildings') {
      const buildings = availableBuildingsForCity(state, live);
      if (buildings.length === 0) optionsBox.append(el('div', { className: 'empty-state', text: 'No buildings are available yet. Research more technologies and build districts.' }));
      for (const b of buildings) {
        const item: ProductionItem = { kind: 'building', id: b.id, progress: 0 };
        const cost = productionCost(state, live, item);
        const per = productionPerTurn(state, live, item);
        const goldCost = purchaseCostGold(state, live, item);
        const queueBlocker = productionQueueBlockerReason(state, live, item, true);
        optionsBox.append(optionRow({
          iconText: buildingIcon(b.id),
          title: b.name,
          subtitle: `${b.district ?? 'city center'} · ${fmt(b.maintenance, 1)} maintenance${b.housing ? ` · +${b.housing} housing` : ''}${b.amenities ? ` · +${b.amenities} amenities` : ''}`,
          desc: [b.desc, b.yields ? Object.entries(b.yields).filter(([, v]) => v).map(([k, v]) => `${YIELD_ICON[k as keyof typeof YIELD_ICON] ?? k}${signed(v ?? 0)}`).join(' ') : ''].filter(Boolean).join(' · '),
          cost,
          turns: per > 0 ? Math.ceil(cost / per) : 999,
          disabled: !!queueBlocker,
          reason: queueBlocker ?? undefined,
          onQueue: () => { queueWithFeedback(app, state, cityId, item); app.refresh(); render(); },
          buy: civ.gold >= goldCost ? {
            label: `🪙 ${fmt(goldCost)}`,
            title: 'Buy with Gold',
            onClick: () => {
              const r = buyGoldAction(state, cityId, 'building', b.id);
              if (!r.ok) toast(r.reason ?? 'Purchase failed.', 'bad');
              app.refresh(); render();
            },
          } : undefined,
        }));
      }
    } else if (tab === 'districts') {
      const types = availableDistrictsForCity(state, live);
      const limitReached = districtCountForCity(state, live) >= maxDistricts(state, live);
      optionsBox.append(el('div', { className: 'small muted mb', text: `Districts: ${districtCountForCity(state, live)} / ${maxDistricts(state, live)} (limit grows with population). Special districts such as Aqueducts and Neighborhoods do not count.` }));
      for (const type of types) {
        const d = DISTRICT_BY_ID[type];
        const item: ProductionItem = { kind: 'district', id: type, progress: 0 };
        const cost = productionCost(state, live, item);
        const per = productionPerTurn(state, live, item);
        const special = type === 'aqueduct' || type === 'neighborhood';
        const queueBlocker = productionQueueBlockerReason(state, live, item, true);
        const blocked = !!queueBlocker || (limitReached && !special);
        optionsBox.append(optionRow({
          iconText: DISTRICT_ICON[type],
          title: d.name,
          subtitle: `${d.desc ?? ''}`,
          desc: d.yields ? Object.entries(d.yields).filter(([, v]) => v).map(([k, v]) => `${YIELD_ICON[k as keyof typeof YIELD_ICON] ?? k}${signed(v ?? 0)}`).join(' ') : '',
          cost,
          turns: per > 0 ? Math.ceil(cost / per) : 999,
          disabled: blocked,
          reason: queueBlocker ?? (blocked ? 'District limit reached. Grow the city to unlock more districts.' : undefined),
          onQueue: () => {
            app.enterPlacement({ kind: 'district', id: type, cityId });
            m.close();
          },
          queueLabel: 'Place…',
        }));
      }
    } else if (tab === 'wonders') {
      for (const w of WONDERS) {
        if (!wonderAvailableFor(state, civ, w.id)) continue;
        const item: ProductionItem = { kind: 'wonder', id: w.id, progress: 0 };
        const cost = productionCost(state, live, item);
        const per = productionPerTurn(state, live, item);
        const queueBlocker = productionQueueBlockerReason(state, live, item, true);
        optionsBox.append(optionRow({
          iconText: wonderIcon(w.id),
          title: w.name,
          subtitle: `${eraLabel(w.era)} · ${w.desc}`,
          desc: [w.quote, w.mods ? modsText(w.mods) : ''].filter(Boolean).join(' · '),
          cost,
          turns: per > 0 ? Math.ceil(cost / per) : 999,
          disabled: !!queueBlocker,
          reason: queueBlocker ?? undefined,
          onQueue: () => {
            app.enterPlacement({ kind: 'wonder', id: w.id, cityId });
            m.close();
          },
          queueLabel: 'Place…',
        }));
      }
    } else if (tab === 'projects') {
      const projects = availableProjectsForCity(state, live);
      if (projects.length === 0) optionsBox.append(el('div', { className: 'empty-state', text: 'No projects are available.' }));
      for (const pid of projects) {
        const p = PROJECT_BY_ID[pid];
        const item: ProductionItem = { kind: 'project', id: pid, progress: 0 };
        const cost = productionCost(state, live, item);
        const per = productionPerTurn(state, live, item);
        const queueBlocker = productionQueueBlockerReason(state, live, item, true);
        optionsBox.append(optionRow({
          iconText: projectIcon(pid),
          title: p.name,
          subtitle: p.space ? 'Space Race project' : 'City project',
          desc: p.desc,
          cost,
          turns: per > 0 ? Math.ceil(cost / per) : 999,
          disabled: !!queueBlocker,
          reason: queueBlocker ?? undefined,
          onQueue: () => { queueWithFeedback(app, state, cityId, item); app.refresh(); render(); },
        }));
      }
    }

    m.body.append(head, yieldsRow, statsRow, focusRow, queueBox, tabs, optionsBox);
  };

  render();
}

function productionIcon(item: ProductionItem): string {
  if (item.kind === 'unit') return unitIcon(item.id, UNIT_BY_ID[item.id]?.class);
  if (item.kind === 'building') return buildingIcon(item.id);
  if (item.kind === 'district') return DISTRICT_ICON[item.id as keyof typeof DISTRICT_ICON] ?? '🏙️';
  if (item.kind === 'wonder') return wonderIcon(item.id);
  return projectIcon(item.id);
}

function statBox(title: string, value: string, sub: string, barNode: HTMLElement | null): HTMLElement {
  return el('div', { className: 'stat-box' },
    el('div', { className: 'stat-title', text: title }),
    el('div', { className: 'stat-value', text: value }),
    barNode,
    el('div', { className: 'small muted', text: sub }),
  );
}

function detailLine(label: string, value: string): HTMLElement {
  return el('div', { className: 'detail-line' }, el('span', { className: 'muted', text: label }), el('span', { text: value }));
}

interface OptionRowOpts {
  iconText: string;
  title: string;
  subtitle: string;
  desc: string;
  cost: number;
  turns: number;
  disabled?: boolean;
  reason?: string;
  onQueue?: () => void;
  queueLabel?: string;
  buy?: { label: string; title: string; onClick: () => void };
}

function optionRow(o: OptionRowOpts): HTMLElement {
  return el('div', { className: `option-row ${o.disabled ? 'disabled' : ''}` },
    el('div', { className: 'option-icon', text: o.iconText }),
    el('div', { className: 'option-main' },
      el('div', { className: 'option-title' }, el('strong', { text: o.title }), el('span', { className: 'option-cost', text: `⚙️ ${fmt(o.cost)} · ${o.turns >= 999 ? '—' : o.turns}t` })),
      el('div', { className: 'option-subtitle', text: o.subtitle }),
      o.desc ? el('div', { className: 'option-desc small muted', text: o.desc }) : null,
      o.reason ? el('div', { className: 'option-reason small', text: o.reason }) : null,
    ),
    el('div', { className: 'option-actions' },
      o.buy ? button(o.buy.label, 'btn btn-gold btn-sm', o.buy.onClick, { title: o.buy.title }) : null,
      o.onQueue ? button(o.queueLabel ?? 'Queue', 'btn btn-primary btn-sm', o.onQueue, { disabled: o.disabled }) : null,
    ),
  );
}

interface TreeNode {
  id: string;
  era: string;
  prereqs: string[];
}

const ERA_ORDER = ['ancient', 'classical', 'medieval', 'renaissance', 'industrial', 'modern', 'atomic', 'information', 'future'];

function drawTreeLinks(canvas: HTMLElement, svg: SVGSVGElement, cards: Map<string, HTMLElement>, nodes: TreeNode[]): void {
  const base = canvas.getBoundingClientRect();
  const paths: string[] = [];
  for (const n of nodes) {
    const child = cards.get(n.id);
    if (!child) continue;
    const cr = child.getBoundingClientRect();
    if (cr.width === 0) continue;
    const cx = cr.left - base.left;
    const cy = cr.top - base.top + cr.height / 2;
    for (const p of n.prereqs) {
      const parent = cards.get(p);
      if (!parent) continue;
      const pr = parent.getBoundingClientRect();
      if (pr.width === 0) continue;
      const px = pr.right - base.left;
      const py = pr.top - base.top + pr.height / 2;
      const mid = px + Math.max(14, (cx - px) / 2);
      paths.push(`M ${px.toFixed(1)} ${py.toFixed(1)} H ${mid.toFixed(1)} V ${cy.toFixed(1)} H ${cx.toFixed(1)}`);
    }
  }
  svg.setAttribute('width', String(Math.max(1, canvas.scrollWidth)));
  svg.setAttribute('height', String(Math.max(1, canvas.scrollHeight)));
  svg.innerHTML = `<path class="tree-link" d="${paths.join(' ')}" />`;
}

/** Lays nodes out in era columns and draws prerequisite links between cards. */
function treeBody(body: HTMLElement, nodes: TreeNode[], renderCard: (n: TreeNode) => HTMLElement): void {
  const scroll = el('div', { className: 'tree-scroll' });
  const canvas = el('div', { className: 'tree-canvas' });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'tree-links');
  const cols = el('div', { className: 'tree-cols' });
  const cards = new Map<string, HTMLElement>();
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const depthCache = new Map<string, number>();
  const depth = (id: string, seen: Set<string> = new Set()): number => {
    if (depthCache.has(id)) return depthCache.get(id)!;
    if (seen.has(id)) return 0;
    seen.add(id);
    const n = byId.get(id);
    if (!n || n.prereqs.length === 0) {
      depthCache.set(id, 0);
      return 0;
    }
    const d = 1 + Math.max(...n.prereqs.map((p) => depth(p, new Set(seen))));
    depthCache.set(id, d);
    return d;
  };
  for (const era of ERA_ORDER) {
    const items = nodes.filter((n) => n.era === era);
    if (items.length === 0) continue;
    const sorted = items
      .map((n, i) => ({ n, i, d: depth(n.id) }))
      .sort((a, b) => a.d - b.d || a.i - b.i)
      .map((x) => x.n);
    const col = el('div', { className: 'tree-col' },
      el('div', { className: 'era-head' },
        el('span', { className: 'era-icon', text: ERA_ICON[era] ?? '' }),
        el('strong', { text: eraLabel(era) })),
    );
    for (const n of sorted) {
      const card = renderCard(n);
      cards.set(n.id, card);
      col.append(el('div', { className: 'tree-node' }, card));
    }
    cols.append(col);
  }
  canvas.append(svg, cols);
  scroll.append(canvas);
  body.append(scroll);
  requestAnimationFrame(() => drawTreeLinks(canvas, svg, cards, nodes));
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
    if (canvas.isConnected) drawTreeLinks(canvas, svg, cards, nodes);
  }) : null;
  ro?.observe(canvas);
}

function civicNameOrId(id: string): string {
  return CIVIC_BY_ID[id]?.name ?? id;
}

function unitBlocker(civ: Civ, city: City, unitId: string, state: GameState): string | null {
  const def = UNIT_BY_ID[unitId];
  if (!def) return 'Unknown unit.';
  if (def.uniqueTo && def.uniqueTo !== civ.civ) return 'Unique to another civilization.';
  if (def.resource) {
    const has = state.tiles.some((t) => t.owner === civ.id && t.resource === def.resource && t.improvement);
    if (!has) return `Requires improved ${RESOURCE_BY_ID[def.resource]?.name ?? def.resource}.`;
  }
  if (def.district && !state.tiles.some((t) => t.cityId === city.id && t.district?.complete && t.district.type === def.district)) {
    return `Requires a ${DISTRICT_BY_ID[def.district]?.name ?? def.district}.`;
  }
  return null;
}

function wonderAvailableFor(state: GameState, civ: Civ, id: string): boolean {
  const w = WONDER_BY_ID[id];
  if (!w) return false;
  if (w.tech && !civ.techs.includes(w.tech)) return false;
  if (w.civic && !civ.civics.includes(w.civic)) return false;
  return !state.tiles.some((t) => t.wonder === id);
}

// ---------------------------------------------------------------------------
// Research & civics
// ---------------------------------------------------------------------------

export function openResearchPanel(app: GameApp): void {
  const state = app.state;
  const civ = getCiv(state, state.humanCiv);
  if (!civ) return;
  const m = modal('Technology', { wide: true, className: 'tree-modal' });
  const render = () => {
    clear(m.body);
    const available = new Set(availableTechs(civ));
    const current = civ.researching ? TECH_BY_ID[civ.researching] : undefined;
    const head = el('div', { className: 'tree-head' },
      el('div', {},
        el('h3', { text: current ? `Researching: ${current.name}` : 'Choose a technology' }),
        current ? progressLine(civ.researchProgress, techCost(state, current.id), `${fmt(civ.researchProgress)} / ${fmt(techCost(state, current.id))} · ${Math.round(researchPercent(civ, current.id))}% per turn`, '#63c6e8') : el('p', { className: 'muted small', text: 'Research drives new units, buildings, districts and wonders.' }),
      ),
      el('div', { className: 'tree-yields' },
        el('span', { className: 'yield-chip', style: { '--yc': '#63c6e8' } }, span('yc-icon', '🧪'), span('yc-val', fmt(civYields(state, civ).science, 1))),
        el('span', { className: 'small muted', text: 'Science / turn' }),
      ),
    );
    const nodes: TreeNode[] = TECHS.map((t) => ({ id: t.id, era: t.era, prereqs: t.prereqs }));
    const eraTotal = (era: string) => TECHS.filter((t) => t.era === era).length;
    const eraKnown = (era: string) => TECHS.filter((t) => t.era === era && civ.techs.includes(t.id)).length;
    treeBody(m.body, nodes, (n) => {
      const t = TECH_BY_ID[n.id];
      const researched = civ.techs.includes(t.id);
      const isCurrent = civ.researching === t.id;
      const can = available.has(t.id);
      const boost = !!civ.boosts[t.id];
      return el('button', {
        className: `tech-card ${researched ? 'researched' : isCurrent ? 'current' : can ? 'available' : 'locked'}`,
        disabled: researched,
        onclick: () => {
          if (researched) return;
          const r = setResearchAction(state, t.id);
          if (!r.ok) toast(r.reason ?? 'Cannot research that yet.', 'bad');
          app.refresh(); render();
        },
      },
        el('div', { className: 'tech-top' },
          el('span', { className: 'tech-name', text: t.name }),
          researched ? icon('✔️') : isCurrent ? icon('⏳') : icon(can ? '🔬' : '🔒'),
        ),
        el('div', { className: 'tech-meta' },
          span('', `${fmt(techCost(state, t.id))} science`),
          span('muted', ` · ${eraKnown(t.era)}/${eraTotal(t.era)}`),
          t.prereqs.length ? span('muted', ` ← ${t.prereqs.map((p) => TECH_BY_ID[p]?.name ?? p).join(', ')}`) : null,
        ),
        t.boost ? el('div', { className: `tech-boost ${boost ? 'done' : ''}` },
          icon(boost ? '⚡' : '💡'),
          span('', `${boost ? 'Eureka triggered' : 'Eureka'}: ${t.boost.text}`),
        ) : null,
      );
    });
    m.body.append(head);
  };
  render();
}

export function openCivicsPanel(app: GameApp): void {
  const state = app.state;
  const civ = getCiv(state, state.humanCiv);
  if (!civ) return;
  const m = modal('Civics', { wide: true, className: 'tree-modal' });
  const render = () => {
    clear(m.body);
    const available = new Set(availableCivics(civ));
    const current = civ.civic ? CIVIC_BY_ID[civ.civic] : undefined;
    const head = el('div', { className: 'tree-head' },
      el('div', {},
        el('h3', { text: current ? `Developing: ${current.name}` : 'Choose a civic' }),
        current ? progressLine(civ.civicProgress, civicCost(state, current.id), `${fmt(civ.civicProgress)} / ${fmt(civicCost(state, current.id))} · ${Math.round(civicPercent(civ, current.id))}% per turn`, '#c98ce8') : el('p', { className: 'muted small', text: 'Civics unlock governments, policy cards and new districts.' }),
      ),
      el('div', { className: 'tree-yields' },
        el('span', { className: 'yield-chip', style: { '--yc': '#c98ce8' } }, span('yc-icon', '🎭'), span('yc-val', fmt(civYields(state, civ).culture, 1))),
        el('span', { className: 'small muted', text: 'Culture / turn' }),
      ),
    );
    const nodes: TreeNode[] = CIVICS.map((c) => ({ id: c.id, era: c.era, prereqs: c.prereqs }));
    const eraTotal = (era: string) => CIVICS.filter((c) => c.era === era).length;
    const eraKnown = (era: string) => CIVICS.filter((c) => c.era === era && civ.civics.includes(c.id)).length;
    treeBody(m.body, nodes, (n) => {
      const c = CIVIC_BY_ID[n.id];
      const researched = civ.civics.includes(c.id);
      const isCurrent = civ.civic === c.id;
      const can = available.has(c.id);
      const boost = !!civ.inspirations[c.id];
      return el('button', {
        className: `tech-card civic ${researched ? 'researched' : isCurrent ? 'current' : can ? 'available' : 'locked'}`,
        disabled: researched,
        onclick: () => {
          if (researched) return;
          const r = setCivicAction(state, c.id);
          if (!r.ok) toast(r.reason ?? 'Cannot develop that yet.', 'bad');
          app.refresh(); render();
        },
      },
        el('div', { className: 'tech-top' },
          el('span', { className: 'tech-name', text: c.name }),
          researched ? icon('✔️') : isCurrent ? icon('⏳') : icon(can ? '🎭' : '🔒'),
        ),
        el('div', { className: 'tech-meta' },
          span('', `${fmt(civicCost(state, c.id))} culture`),
          span('muted', ` · ${eraKnown(c.era)}/${eraTotal(c.era)}`),
          c.prereqs.length ? span('muted', ` ← ${c.prereqs.map((p) => CIVIC_BY_ID[p]?.name ?? p).join(', ')}`) : null,
        ),
        c.inspiration ? el('div', { className: `tech-boost ${boost ? 'done' : ''}` },
          icon(boost ? '⚡' : '💡'),
          span('', `${boost ? 'Inspiration triggered' : 'Inspiration'}: ${c.inspiration.text}`),
        ) : null,
      );
    });
    m.body.append(head);
  };
  render();
}

// ---------------------------------------------------------------------------
// Government & policies
// ---------------------------------------------------------------------------

export function openGovernmentPanel(app: GameApp): void {
  const state = app.state;
  const civ = getCiv(state, state.humanCiv);
  if (!civ) return;
  const m = modal('Government', { wide: true });
  const render = () => {
    clear(m.body);
    const gov = currentGovernment(civ);
    const slots = policySlots(state, civ);
    const used = civ.policies.length;
    const head = el('div', { className: 'gov-head' },
      el('div', { className: 'gov-current' },
        el('div', { className: 'gov-icon', text: '🏛️' }),
        el('div', {},
          el('h3', { text: gov?.name ?? 'No Government' }),
          el('p', { className: 'muted small', text: gov?.inherent ?? 'Develop the Political Philosophy civic to choose a government.' }),
          el('div', { className: 'slot-row' },
            ...slots.map((s, i) => el('span', { className: `policy-slot ${i < used ? 'filled' : ''}`, title: s }, POLICY_SLOT_ICON[s])),
          ),
        ),
      ),
      el('div', { className: 'gov-mods small muted', text: gov?.mods ? modsText(gov.mods) : '' }),
    );

    const govs = el('div', { className: 'gov-list' });
    for (const g of availableGovernments(civ)) {
      const active = civ.government === g.id;
      govs.append(el('div', { className: `gov-card ${active ? 'active' : ''}` },
        el('div', {},
          el('strong', { text: g.name }),
          el('div', { className: 'small muted', text: `${eraLabel(g.era)} · ${g.slots.length} slots · ${g.slots.map((s) => POLICY_SLOT_ICON[s]).join(' ')}` }),
          el('div', { className: 'small', text: g.inherent }),
          g.mods ? el('div', { className: 'small muted', text: modsText(g.mods) }) : null,
        ),
        active ? el('span', { className: 'pill pill-green', text: 'Current' }) : button('Adopt', 'btn btn-sm btn-primary', () => {
          const r = adoptGovernmentAction(state, g.id);
          if (!r.ok) toast(r.reason ?? 'Cannot adopt.', 'bad');
          app.refresh(); render();
        }),
      ));
    }

    const policyBox = el('div', { className: 'policy-tree' });
    const unlocked = unlockedPolicies(civ);
    const nodes: TreeNode[] = unlocked.map((p) => ({ id: p.id, era: p.era, prereqs: [] }));
    if (nodes.length === 0) {
      policyBox.append(el('div', { className: 'empty-state', text: 'No policy cards unlocked yet.' }));
    } else {
      treeBody(policyBox, nodes, (n) => {
        const p = POLICY_BY_ID[n.id];
        const active = civ.policies.includes(p.id);
        return el('div', { className: `policy-card tree-policy ${active ? 'active' : ''}` },
          el('div', { className: 'policy-slot-icon', text: POLICY_SLOT_ICON[p.slot] ?? '✨' }),
          el('div', { className: 'policy-main' },
            el('strong', { text: p.name }),
            el('div', { className: 'small', text: p.desc }),
            el('div', { className: 'small muted', text: `${p.slot} · ${civicNameOrId(p.civic)}` }),
            el('div', { className: 'small muted', text: modsText(p.mods) }),
          ),
          button(active ? 'Remove' : 'Equip', `btn btn-sm ${active ? 'btn-ghost' : 'btn-primary'}`, () => {
            const r = togglePolicyAction(state, p.id);
            if (!r.ok) toast(r.reason ?? 'No free slot for that policy.', 'bad');
            app.refresh(); render();
          }),
        );
      });
    }

    m.body.append(head, section('Governments', govs), section(`Policy Cards (${used}/${slots.length} slots)`, policyBox));
  };
  render();
}

// ---------------------------------------------------------------------------
// Religion
// ---------------------------------------------------------------------------

export function openReligionPanel(app: GameApp): void {
  const state = app.state;
  const civ = getCiv(state, state.humanCiv);
  if (!civ) return;
  const m = modal('Religion', { wide: true });
  const render = () => {
    clear(m.body);
    const religion = religionById(state, civ.religion);
    const head = el('div', { className: 'religion-head' },
      el('div', { className: 'religion-faith' }, span('big-ico', '🕊️'), el('div', {}, el('div', { className: 'big-num', text: fmt(civ.faith, 1) }), el('div', { className: 'small muted', text: 'Faith' }))),
      el('div', {},
        el('h3', { text: religion ? religion.name : civ.pantheon ? 'Pantheon founded' : 'No religion yet' }),
        el('p', { className: 'muted small', text: religion ? `Founded in ${getCity(state, religion.holyCity)?.name ?? 'your holy city'}.` : civ.pantheon ? `Pantheon: ${BELIEF_BY_ID[civ.pantheon]?.name ?? civ.pantheon}. Found a religion with 200 Faith.` : 'Earn Faith, found a Pantheon, then found a Religion with 200 Faith.' }),
      ),
    );

    const content: HTMLElement[] = [];
    if (!civ.pantheon && !civ.religion) {
      const pantheons = availablePantheons(state);
      const can = canFoundPantheon(state, civ);
      content.push(section('Found a Pantheon (25 Faith)', el('div', { className: 'belief-grid' },
        ...pantheons.map((id) => {
          const b = BELIEF_BY_ID[id];
          return el('div', { className: 'belief-card' },
            el('strong', { text: b.name }),
            el('div', { className: 'small muted', text: b.desc }),
            button('Found', `btn btn-sm ${can ? 'btn-primary' : ''}`, () => {
              const r = foundPantheonAction(state, id);
              if (!r.ok) toast(r.reason ?? 'Cannot found pantheon.', 'bad');
              app.refresh(); render();
            }, { disabled: !can }),
          );
        }),
      )));
    }

    if (!civ.religion) {
      const check = canFoundReligion(state, civ);
      const names = availableReligionNames(state);
      const founder = availableBeliefs(state, 'founder');
      const follower = availableBeliefs(state, 'follower');
      const worship = availableBeliefs(state, 'worship');
      let chosenName = names[0] ?? '';
      let chosenFounder = founder[0] ?? '';
      let chosenFollower = follower[0] ?? '';
      let chosenWorship = worship[0] ?? '';
      const form = el('div', { className: 'religion-form' });
      const addBeliefSelect = (label: string, ids: string[], value: string, onChange: (v: string) => void) => {
        const sel = el('select', { className: 'select', onchange: (ev) => onChange((ev.target as HTMLSelectElement).value) });
        for (const id of ids) {
          const b = BELIEF_BY_ID[id];
          const o = el('option', { text: `${b.name} — ${b.desc}`, attrs: { value: id } });
          if (id === value) o.selected = true;
          sel.append(o);
        }
        form.append(el('label', { className: 'field' }, span('', label), sel));
      };
      const nameSel = el('select', { className: 'select', onchange: (ev) => { chosenName = (ev.target as HTMLSelectElement).value; } });
      for (const n of names) nameSel.append(el('option', { text: n, attrs: { value: n } }));
      form.append(el('label', { className: 'field' }, span('', 'Religion name'), nameSel));
      if (founder.length) addBeliefSelect('Founder belief', founder, chosenFounder, (v) => { chosenFounder = v; });
      if (follower.length) addBeliefSelect('Follower belief', follower, chosenFollower, (v) => { chosenFollower = v; });
      if (worship.length) addBeliefSelect('Worship belief', worship, chosenWorship, (v) => { chosenWorship = v; });
      form.append(
        check.ok
          ? button('Found Religion (200 Faith)', 'btn btn-primary', () => {
            const r = foundReligionAction(state, chosenName, [chosenFounder, chosenFollower, chosenWorship].filter(Boolean));
            if (!r.ok) toast(r.reason ?? 'Cannot found religion.', 'bad');
            app.refresh(); render();
          })
          : el('div', { className: 'locked-note' }, icon('🔒'), span('', check.reason ?? 'Cannot found a religion yet.')),
      );
      content.push(section('Found a Religion', form));
    }

    if (religion) {
      content.push(section('Your Religion', el('div', { className: 'belief-grid' },
        ...religion.beliefs.map((id) => {
          const b = BELIEF_BY_ID[id];
          return el('div', { className: 'belief-card' }, el('strong', { text: b?.name ?? id }), el('div', { className: 'small muted', text: b?.desc ?? '' }));
        }),
      )));
    }

    const allReligions = el('div', { className: 'religion-list' });
    if (state.religions.length === 0) allReligions.append(el('div', { className: 'empty-state', text: 'No religions have been founded yet.' }));
    for (const r of state.religions) {
      const founder = getCiv(state, r.founder);
      const cities = state.cities.filter((c) => c.religion === r.id).length;
      allReligions.append(el('div', { className: 'religion-row' },
        el('span', { className: 'religion-swatch', style: { background: r.color } }),
        el('div', { className: 'religion-row-main' },
          el('strong', { text: r.name }),
          el('div', { className: 'small muted', text: `Founded by ${founder ? civLeader(founder) : 'unknown'} · ${cities} cities · Holy city ${getCity(state, r.holyCity)?.name ?? '—'}` }),
        ),
      ));
    }
    content.push(section('Religions of the World', allReligions));

    const cityList = el('div', { className: 'pressure-list' });
    for (const city of state.cities.filter((c) => c.owner === civ.id)) {
      const pressure = cityPressureSummary(state, city);
      cityList.append(el('div', { className: 'pressure-row' },
        el('strong', { text: city.name }),
        el('div', { className: 'small muted', text: city.religion !== null ? religionById(state, city.religion)?.name ?? '—' : 'No majority religion' }),
        el('div', { className: 'small', text: pressure.map((p) => `${p.religion?.name ?? '—'} ${Math.round(p.pressure)}`).join(' · ') || 'No pressure' }),
      ));
    }
    content.push(section('Religious Pressure in Your Cities', cityList));
    m.body.append(head, ...content);
  };
  render();
}

// ---------------------------------------------------------------------------
// Great people
// ---------------------------------------------------------------------------

export function openGreatPeoplePanel(app: GameApp): void {
  const state = app.state;
  const civ = getCiv(state, state.humanCiv);
  if (!civ) return;
  const m = modal('Great People', { wide: true });
  const render = () => {
    clear(m.body);
    const progress = allGreatPersonProgress(state, civ);
    const grid = el('div', { className: 'gp-grid' });
    for (const cls of GREAT_PERSON_CLASSES) {
      const p = progress[cls];
      const check = p.def ? canRecruit(state, civ, p.def) : null;
      const card = el('div', { className: `gp-card ${check?.ok ? 'ready' : ''}` },
        el('div', { className: 'gp-icon', text: GREAT_PERSON_ICON[cls] ?? '⭐' }),
        el('div', { className: 'gp-main' },
          el('div', { className: 'gp-title' },
            el('strong', { text: p.def?.name ?? `Next ${cls}` }),
            el('span', { className: 'small muted', text: cls }),
          ),
          p.def ? el('div', { className: 'small muted', text: `${p.def.era} · ${p.def.effect}` }) : null,
          p.def ? progressLine(p.points, p.cost, `${Math.floor(p.points)} / ${p.cost} points`, '#f0c94a') : null,
          p.def?.desc ? el('div', { className: 'small', text: p.def.desc }) : null,
          el('div', { className: 'gp-actions' },
            p.def ? button(check?.ok ? `Recruit (${p.cost} GP)` : `${Math.floor(p.points)}/${p.cost}`, `btn btn-sm ${check?.ok ? 'btn-primary' : ''}`, () => {
              const r = recruitGreatPersonAction(state, p.def!.id);
              if (!r.ok) toast(r.reason ?? 'Cannot recruit yet.', 'bad');
              app.refresh(); render();
            }, { disabled: !check?.ok }) : null,
          ),
        ),
      );
      grid.append(card);
    }
    const recruited = el('div', { className: 'gp-recruited' });
    if (civ.greatPeopleRecruited.length === 0) recruited.append(el('div', { className: 'empty-state', text: 'No Great People recruited yet. Earn points from districts and buildings.' }));
    for (const key of civ.greatPeopleRecruited) {
      const [cls, id] = key.split(':');
      const def = GREAT_PERSON_BY_ID[id];
      recruited.append(el('div', { className: 'gp-recruited-row' },
        span('gp-small-icon', GREAT_PERSON_ICON[cls] ?? '⭐'),
        el('div', {}, el('strong', { text: def?.name ?? id }), el('div', { className: 'small muted', text: def?.effect ?? cls })),
      ));
    }
    m.body.append(
      el('p', { className: 'muted', text: 'Great People are earned with Great Person points from districts and buildings. Recruiting one grants a powerful one-time effect.' }),
      grid,
      section('Recruited', recruited),
    );
  };
  render();
}

// ---------------------------------------------------------------------------
// Diplomacy
// ---------------------------------------------------------------------------

export function openDiplomacyPanel(app: GameApp): void {
  const state = app.state;
  const civ = getCiv(state, state.humanCiv);
  if (!civ) return;
  const m = modal('Diplomacy', { wide: true });
  const render = () => {
    clear(m.body);
    const majors = state.civs.filter((c) => !c.isCityState && c.id !== civ.id);
    const cityStates = state.civs.filter((c) => c.isCityState && c.alive && civ.diplomacy[c.id]?.met);
    const known = majors.filter((c) => civ.diplomacy[c.id]?.met);

    const majorList = el('div', { className: 'diplo-list' });
    if (known.length === 0) majorList.append(el('div', { className: 'empty-state', text: 'You have not met any other civilizations yet. Explore the world to find them.' }));
    for (const other of known) {
      const d = civ.diplomacy[other.id];
      if (!d) continue;
      const status = relationshipSummary(state, civ, other.id);
      const war = d.war;
      const checkWar = canDeclareWar(state, civ.id, other.id);
      const canPeace = canMakePeace(state, civ.id, other.id);
      const actions = el('div', { className: 'diplo-actions' });
      if (war) {
        actions.append(button('Make Peace', 'btn btn-sm btn-primary', () => {
          const r = makePeaceAction(state, other.id);
          if (!r.ok) toast(r.reason ?? 'Cannot make peace.', 'bad');
          app.refresh(); render();
        }, { disabled: !canPeace }));
      } else {
        actions.append(
          button('Declare War', 'btn btn-sm btn-danger', () => {
            confirmDialog(`Declare war on ${civLeader(other)} of ${civName(other)}?`, () => {
              const r = declareWarAction(state, other.id);
              if (!r.ok) toast(r.reason ?? 'Cannot declare war.', 'bad');
              app.refresh(); render();
            }, 'Declare War');
          }, { disabled: !checkWar.ok, title: checkWar.reason ?? '' }),
          button('Friendship', 'btn btn-sm btn-ghost', () => {
            const r = declareFriendshipAction(state, other.id);
            if (!r.ok) toast(r.reason ?? 'Cannot declare friendship.', 'bad');
            app.refresh(); render();
          }, { disabled: d.friendship }),
          button('Denounce', 'btn btn-sm btn-ghost', () => {
            const r = denounceAction(state, other.id);
            if (!r.ok) toast(r.reason ?? 'Cannot denounce.', 'bad');
            app.refresh(); render();
          }, { disabled: d.denounced }),
        );
      }
      actions.append(
        button('Gift 50 🪙', 'btn btn-sm btn-gold', () => {
          const r = giftGoldAction(state, other.id, 50);
          if (!r.ok) toast(r.reason ?? 'Not enough Gold.', 'bad');
          app.refresh(); render();
        }, { disabled: civ.gold < 50 }),
        button('Gift 100 🪙', 'btn btn-sm btn-gold', () => {
          const r = giftGoldAction(state, other.id, 100);
          if (!r.ok) toast(r.reason ?? 'Not enough Gold.', 'bad');
          app.refresh(); render();
        }, { disabled: civ.gold < 100 }),
      );
      if (!war) {
        actions.append(
          button(d.greeted ? '👋 Greeted' : '👋 Greet', 'btn btn-sm btn-ghost', () => {
            const r = greetAction(state, other.id);
            if (!r.ok) toast(r.reason ?? 'Cannot greet.', 'bad');
            else toast(`You greet ${civLeader(other)}. Relations improve.`, 'good');
            app.refresh(); render();
          }, { disabled: !!d.greeted }),
          button(d.tradeAgreement ? `Trade Deal (${d.tradeTurns ?? 0}t)` : 'Trade Deal', 'btn btn-sm btn-ghost', () => {
            const r = tradeAgreementAction(state, other.id);
            if (!r.ok) toast(r.reason ?? 'Cannot trade.', 'bad');
            app.refresh(); render();
          }, { disabled: d.attitude < -10 }),
          button(d.openBorders ? 'Open Borders ✓' : 'Open Borders', 'btn btn-sm btn-ghost', () => {
            const r = openBordersAction(state, other.id);
            if (!r.ok) toast(r.reason ?? 'Cannot open borders.', 'bad');
            app.refresh(); render();
          }, { disabled: d.attitude < 0 }),
        );
      }
      majorList.append(el('div', { className: `diplo-card ${war ? 'at-war' : ''}` },
        el('div', { className: 'diplo-head' },
          civDot(other, 14),
          el('div', { className: 'diplo-name' },
            el('strong', { text: `${civLeader(other)} of ${civName(other)}` }),
            el('div', { className: 'small muted', text: `${CIV_BY_ID[other.civ]?.abilityName ?? ''} · ${status} · attitude ${Math.round(d.attitude)}` }),
          ),
          war ? el('span', { className: 'pill pill-red', text: 'AT WAR' }) : d.friendship ? el('span', { className: 'pill pill-green', text: 'FRIENDS' }) : el('span', { className: 'pill', text: attitudeLabel(d.attitude).toUpperCase() }),
        ),
        el('div', { className: 'small muted', text: CIV_BY_ID[other.civ]?.abilityDesc ?? '' }),
        actions,
      ));
    }

    const csList = el('div', { className: 'diplo-list' });
    for (const cs of cityStates) {
      const d = civ.diplomacy[cs.id];
      const def = CITY_STATE_BY_ID[cs.civ];
      const envoys = civ.envoysSent[cs.id] ?? 0;
      const suzerain = getSuzerain(state, cs.id);
      const isSuzerain = suzerain === civ.id;
      csList.append(el('div', { className: 'diplo-card cs-card' },
        el('div', { className: 'diplo-head' },
          civDot(cs, 12),
          el('div', { className: 'diplo-name' },
            el('strong', { text: def?.name ?? cs.civ }),
            el('div', { className: 'small muted', text: `${def?.type ?? 'city-state'} · ${envoys} envoys · ${isSuzerain ? 'You are Suzerain' : suzerain !== null ? `Suzerain: ${civLeader(state.civs[suzerain])}` : 'No Suzerain'}` }),
          ),
          d?.war ? el('span', { className: 'pill pill-red', text: 'WAR' }) : null,
        ),
        el('div', { className: 'small', text: `${def?.bonus1 ?? ''} ${def?.bonus3 ?? ''} ${def?.bonus6 ?? ''}` }),
        el('div', { className: 'diplo-actions' },
          button(`Send Envoy (${civ.envoys})`, 'btn btn-sm btn-primary', () => {
            const r = sendEnvoyAction(state, cs.id);
            if (!r.ok) toast(r.reason ?? 'Cannot send envoy.', 'bad');
            app.refresh(); render();
          }, { disabled: civ.envoys <= 0 || !!d?.war }),
          d?.war ? button('Make Peace', 'btn btn-sm btn-ghost', () => {
            const r = makePeaceAction(state, cs.id);
            if (!r.ok) toast(r.reason ?? 'Cannot make peace.', 'bad');
            app.refresh(); render();
          }) : button('Declare War', 'btn btn-sm btn-danger', () => {
            const r = declareWarAction(state, cs.id);
            if (!r.ok) toast(r.reason ?? 'Cannot declare war.', 'bad');
            app.refresh(); render();
          }),
        ),
      ));
    }
    if (cityStates.length === 0) csList.append(el('div', { className: 'empty-state', text: 'No city-states met yet.' }));

    m.body.append(
      el('p', { className: 'muted', text: `You have ${civ.envoys} unassigned Envoys. Send them to city-states to earn bonuses and become Suzerain.` }),
      section(`Known Civilizations (${known.length})`, majorList),
      section(`City-States (${cityStates.length})`, csList),
    );
  };
  render();
}

// ---------------------------------------------------------------------------
// Rankings & victory
// ---------------------------------------------------------------------------

export function openRankingsPanel(app: GameApp): void {
  const state = app.state;
  const civ = getCiv(state, state.humanCiv);
  if (!civ) return;
  const m = modal('World Rankings', { wide: true });
  const render = () => {
    clear(m.body);
    const majors = state.civs.filter((c) => !c.isCityState).sort((a, b) => scoreCiv(state, b) - scoreCiv(state, a));
    const rows = el('div', { className: 'ranking-list' });
    majors.forEach((c, idx) => {
      const cities = state.cities.filter((x) => x.owner === c.id).length;
      const units = state.units.filter((u) => u.owner === c.id).length;
      const progress = victoryProgress(state, c);
      rows.append(el('div', { className: `ranking-row ${c.id === civ.id ? 'you' : ''} ${!c.alive ? 'dead' : ''}` },
        el('span', { className: 'rank-num', text: String(idx + 1) }),
        civDot(c, 12),
        el('div', { className: 'ranking-name' },
          el('strong', { text: `${civName(c)}${c.id === civ.id ? ' (you)' : ''}` }),
          el('div', { className: 'small muted', text: `${c.alive ? 'Alive' : 'Eliminated'} · ${cities} cities · ${units} units · ${c.techs.length} techs · ${c.civics.length} civics` }),
        ),
        el('div', { className: 'ranking-score' }, el('strong', { text: fmt(progress.score) }), el('div', { className: 'small muted', text: 'score' })),
      ));
    });

    const p = victoryProgress(state, civ);
    const victoryBox = el('div', { className: 'victory-grid' });
    const rowsData: { key: keyof typeof p; label: string; iconText: string; desc: string; color: string }[] = [
      { key: 'domination', label: 'Domination', iconText: '⚔️', desc: 'Capture every original capital.', color: '#e46b5f' },
      { key: 'science', label: 'Science', iconText: '🚀', desc: 'Launch a satellite, land on the Moon and colonize Mars.', color: '#63c6e8' },
      { key: 'culture', label: 'Culture', iconText: '🎭', desc: 'Attract enough tourists from every civilization.', color: '#c98ce8' },
      { key: 'religion', label: 'Religion', iconText: '🕊️', desc: 'Convert 60% of the world’s cities to your religion.', color: '#f0e6c8' },
    ];
    for (const r of rowsData) {
      const val = p[r.key] as number;
      victoryBox.append(el('div', { className: 'victory-card' },
        el('div', { className: 'victory-head' }, span('victory-ico', r.iconText), el('strong', { text: r.label }), span('victory-pct', `${val}%`)),
        bar(val, 100, 'bar bar-md', r.color),
        el('div', { className: 'small muted', text: r.desc }),
      ));
    }
    victoryBox.append(el('div', { className: 'victory-card' },
      el('div', { className: 'victory-head' }, span('victory-ico', '🏆'), el('strong', { text: 'Score' }), span('victory-pct', fmt(p.score))),
      el('div', { className: 'small muted', text: `The highest score wins on turn ${state.turnLimit}.` }),
    ));

    m.body.append(
      el('div', { className: 'rank-head' }, el('div', {}, el('h3', { text: `Turn ${state.turn} / ${state.turnLimit}` }), el('div', { className: 'small muted', text: `${state.civs.filter((c) => !c.isCityState && c.alive).length} civilizations remain · World era: ${eraLabel(state.worldEra)}` })),
        el('span', { className: 'pill', text: DIFFICULTY_BY_ID[state.difficulty]?.name ?? state.difficulty }),
      ),
      section('Civilizations', rows),
      section('Your Victory Progress', victoryBox),
    );
  };
  render();
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export function openNotificationsPanel(app: GameApp): void {
  const state = app.state;
  const m = modal('Notifications');
  const notes = state.notifications.filter((n) => n.civ === state.humanCiv).slice().reverse();
  if (notes.length === 0) m.body.append(el('div', { className: 'empty-state', text: 'No notifications yet.' }));
  const list = el('div', { className: 'notif-list' });
  for (const n of notes) {
    list.append(el('div', {
      className: `notif-row notif-${n.type}`,
      onclick: () => {
        if (n.q !== undefined && n.r !== undefined) {
          app.focus(n.q, n.r);
          m.close();
        }
      },
    },
      el('span', { className: 'notif-turn', text: `T${n.turn}` }),
      el('span', { className: 'notif-text', text: n.text }),
    ));
  }
  m.body.append(list);
}

// ---------------------------------------------------------------------------
// Save / settings
// ---------------------------------------------------------------------------

export function openSavePanel(app: GameApp): void {
  const state = app.state;
  const m = modal('Game Menu', { className: 'menu-modal' });
  const render = () => {
    clear(m.body);
    m.body.append(
      el('div', { className: 'save-info' },
        el('div', {}, el('div', { className: 'small muted', text: 'Civilization' }), el('strong', { text: civName(getCiv(state, state.humanCiv)!) })),
        el('div', {}, el('div', { className: 'small muted', text: 'Turn' }), el('strong', { text: `${state.turn} / ${state.turnLimit}` })),
        el('div', {}, el('div', { className: 'small muted', text: 'Difficulty' }), el('strong', { text: DIFFICULTY_BY_ID[state.difficulty]?.name ?? state.difficulty })),
        el('div', {}, el('div', { className: 'small muted', text: 'Seed' }), el('strong', { text: String(state.seed) })),
      ),
      section('Save & Load',
        el('div', { className: 'menu-buttons' },
          button('💾 Save Game', 'btn btn-primary', () => {
            if (saveGame(state)) toast('Game saved.', 'good');
            else toast('Could not save the game.', 'bad');
          }),
          button('⬇️ Export Save File', 'btn btn-ghost', () => { downloadSave(state); toast('Save file exported.', 'good'); }),
          button('⬆️ Import Save File', 'btn btn-ghost', () => {
            const input = el('input', { attrs: { type: 'file', accept: '.json,application/json' }, style: { display: 'none' } });
            input.addEventListener('change', async () => {
              const file = input.files?.[0];
              if (!file) return;
              try {
                const loaded = await uploadSave(file);
                m.close();
                app.replaceState(loaded);
                toast('Save loaded.', 'good');
              } catch {
                toast('Invalid save file.', 'bad');
              }
            });
            document.body.append(input);
            input.click();
            window.setTimeout(() => input.remove(), 5000);
          }),
          button('💾 Autosave Now', 'btn btn-ghost', () => { autosave(state); toast('Autosaved.', 'good'); }),
        ),
      ),
      section('Map Display',
        el('div', { className: 'toggle-list' },
          toggleRow('Show hex grid', app.showGrid, (v) => { app.showGrid = v; app.refresh(); }),
          toggleRow('Show tile yields', app.showYields, (v) => { app.showYields = v; app.refresh(); }),
          toggleRow('Show borders', app.showBorders, (v) => { app.showBorders = v; app.refresh(); }),
        ),
      ),
      section('Danger Zone',
        el('div', { className: 'menu-buttons' },
          button('🏠 Main Menu', 'btn btn-ghost', () => {
            confirmDialog('Return to the main menu? Unsaved progress will be lost.', () => {
              m.close();
              app.exitToMenu();
            }, 'Main Menu');
          }),
          button('✦ New Game', 'btn btn-ghost', () => {
            confirmDialog('Abandon this game and start a new one?', () => {
              m.close();
              app.exitToMenu();
            }, 'New Game');
          }),
        ),
      ),
      el('p', { className: 'muted small center', text: 'CivSau · GPL-3.0-or-later · Saves are stored locally in your browser.' }),
    );
  };
  render();
}

function toggleRow(label: string, value: boolean, onChange: (v: boolean) => void): HTMLElement {
  const input = el('input', {
    attrs: { type: 'checkbox' },
    onchange: (ev) => onChange((ev.target as HTMLInputElement).checked),
  });
  input.checked = value;
  return el('label', { className: 'toggle-row' }, span('', label), input);
}

// ---------------------------------------------------------------------------
// City list
// ---------------------------------------------------------------------------

export function openCityListPanel(app: GameApp): void {
  const state = app.state;
  const civ = getCiv(state, state.humanCiv);
  if (!civ) return;
  const m = modal('Your Cities');
  const render = () => {
    clear(m.body);
    const cities = state.cities.filter((c) => c.owner === civ.id);
    if (cities.length === 0) m.body.append(el('div', { className: 'empty-state', text: 'You have no cities. Select a Settler and found one.' }));
    const list = el('div', { className: 'city-list' });
    for (const city of cities) {
      const st = cityStats(state, city);
      list.append(el('button', {
        className: 'city-list-row',
        onclick: () => { m.close(); openCityPanel(app, city.id); },
      },
        el('span', { className: 'city-list-icon', text: '🏙️' }),
        el('div', { className: 'city-list-main' },
          el('strong', { text: city.name }),
          el('div', { className: 'small muted', text: `Pop ${city.pop} · ${city.production[0] ? itemName(city.production[0]) : 'No production'} · ${signed(st.foodSurplus, 1)} food · ${fmt(st.yields.production, 1)} production` }),
        ),
        city.production.length === 0 ? el('span', { className: 'pill pill-red', text: 'Needs orders' }) : null,
      ));
    }
    m.body.append(list);
  };
  render();
}

// Re-export a few helpers used by the app.
export { civName as civilizationName, civLeader as civilizationLeader };
