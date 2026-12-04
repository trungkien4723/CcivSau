import type { AllianceAgreement, AllianceType, City, Civ, GameState, GovernorId, Mods, PeaceDealTerms, ProductionItem, TradeResourceOffer, TradeTableOffer } from '../game/types';
import type { GameApp, PanelKind } from './app';
import { GREAT_PERSON_CLASSES, YIELD_KEYS, tileKey } from '../game/types';
import { hexDistance, hexSpiral } from '../game/hex';
import { TECHS, TECH_BY_ID } from '../game/data/techs';
import { CIVICS, CIVIC_BY_ID } from '../game/data/civics';
import { UNITS, UNIT_BY_ID, PROMOTION_BY_ID } from '../game/data/units';
import { BUILDING_BY_ID } from '../game/data/buildings';
import { DISTRICT_BY_ID } from '../game/data/districts';
import { WONDER_BY_ID, WONDERS } from '../game/data/wonders';
import { PROJECT_BY_ID } from '../game/data/projects';
import { GOVERNMENTS, GOVERNMENT_BY_ID, POLICIES, POLICY_BY_ID } from '../game/data/governments';
import { BELIEFS, BELIEF_BY_ID, RELIGION_NAMES } from '../game/data/religions';
import { CITY_STATE_BY_ID, DIFFICULTY_BY_ID } from '../game/data/cityStates';
import { effectiveEnvoyCount, hasGovernorPromotion } from '../game/governors';
import { CIV_BY_ID } from '../game/data/civs';
import { civAbilityForRuleset } from '../game/data/civs';
import { GREAT_PERSON_BY_ID } from '../game/data/greatPeople';
import { IMPROVEMENT_BY_ID, NATURAL_WONDER_BY_ID, RESOURCE_BY_ID } from '../game/data/terrain';
import { tradeableResourceOptions } from '../game/tradeTable';
import { aircraftBaseCapacity, aircraftAtBase } from '../game/aircraft';
import {
  availableBuildingsForCity, availableDistrictsForCity, availableProjectsForCity, availableUnitsForCiv,
  districtCountForCity, districtPlacementValid, faithDistrictPurchaseAvailable, goldDistrictPurchaseAvailable, maxDistricts, productionCost, productionPerTurn, queueItem, purchaseCostGold,
  purchaseCostFaith, itemName, productionBlockerReason, productionQueueBlockerReason, cityIsBesieged, unitBuildBlocker, cityTileSwapBlocker,
  faithBuildingPurchaseAvailable, faithUnitPurchaseAvailable, apostlePromotionOptions,
} from '../game/cities';
import { cityStats, cityBuildings, cityDistricts, civYields, cityDefenseStrength, tileCanBeWorkedByCiv } from '../game/yields';
import { loyaltyPerTurn, loyaltyTurnsToRevolt } from '../game/loyalty';
import { findUnitSpawnTile } from '../game/spawn';
import { formationProductionBlocker } from '../game/formations';
import {
  availablePantheons, beliefDescription, canFoundPantheon, pantheonFaithCost,
  religionById, cityPressureSummary, cityFollowers,
} from '../game/religion';
import { allGreatPersonProgress, canActivateGreatPerson, canRecruit, greatPersonPatronageCost, greatPersonRestriction } from '../game/greatPeople';
import { currentGreatPersonOffer } from '../game/greatPersonOffers';
import { canMoveGreatWorkToCity, moveGreatWorkToCity } from '../game/greatWorks';
import { currentGovernment, assignedPolicySlots, availableGovernments, unlockedPolicies, policyReconfigurationCost } from '../game/politics';
import { governmentInherentText } from '../game/government';
import { attitudeLabel, canDeclareFormalWar, canDeclareGoldenAgeWar, canDeclareHolyWar, canDeclareLiberationWar, canDeclareProtectorateWar, canDeclareTerritorialExpansionWar, canDeclareWar, canMakePeace, canLevyCityState, cityStateLevyCost, diplomaticVisibilityLevel, diplomaticVisibilityName, relationshipSummary, suzerainOf, previewEnvoyAssignment } from '../game/diplomacy';
import { allianceAgreements, hasActiveAlliance } from '../game/alliances';
import { scoreCiv, victoryProgress, victoryName } from '../game/victory';
import { tradeRouteCapacity, tradeRouteTargets, tradeSummary, routeYields } from '../game/trade';
import { sendSpyToCity, selectSpyPromotion, spyCapacity, spyMissionBlocker, spyMissionDuration, spyOperationalLevel, spyRankName, startCounterspy, startSpyMission } from '../game/espionage';
import { SPY_PROMOTION_BY_ID } from '../game/data/spyPromotions';
import { nobelCompetitionName } from '../game/swedenCompetitions';
import { civMods, getSuzerain } from '../game/mods';
import { getCiv, getTile, getCity, tileDistance } from '../game/map';
import { gameHasExpansion, rulesetIncludes } from '../game/ruleset';
import { DistrictType, eraIndex } from '../game/types';
import { citySpecialistYields } from '../game/yields';
import { availableGovernorPromotions, GOVERNORS } from '../game/governors';
import {
  buyGoldAction, buyFaithAction, buyFaithDistrictAction, buyGoldDistrictAction, denounceAction, declareFriendshipAction, declareWarAction,
  acceptTradeOfferAction, formAllianceAction, greetAction, levyCityStateAction, makePeaceAction, proposePeaceDealAction, rejectPeaceOfferAction, rejectTradeOfferAction, confirmEnvoyAssignmentsAction,
  recruitGovernorAction, promoteGovernorAction, assignGovernorAction,
  signTradeTableAction,
  adoptGovernmentAction, togglePolicyAction, unlockPolicyReconfigurationAction, foundPantheonAction,
  recruitGreatPersonAction, setCityProductionAction, cancelProductionAction, moveProductionAction,
  passGreatPersonAction,
  setCityFocusAction, setCityTileLockAction, swapCityTileAction, setCitySpecialistsAction,
  castNobelCompetitionVoteAction,
} from '../game/actions';
import {
  DISTRICT_ICON, districtDisplayIcon, ERA_ICON, GREAT_PERSON_ICON, POLICY_SLOT_ICON, YIELD_COLOR, YIELD_ICON,
  buildingDisplayIcon, improvementIcon, projectIcon, resourceIcon, iconGlyph, unitDisplayIcon, wonderDisplayIcon, eraLabel,
  type IconGlyph,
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
  return civ.leader || CIV_BY_ID[civ.civ]?.leader || civ.civ;
}

export function civLeaderAbility(civ: Civ): { name: string; desc: string } | undefined {
  const definition = CIV_BY_ID[civ.civ];
  const variant = definition?.alternateLeaders?.find((entry) => entry.id === civ.leaderVariantId);
  if (variant) return { name: variant.abilityName, desc: variant.abilityDesc };
  return definition?.leaderAbilityName
    ? { name: definition.leaderAbilityName, desc: definition.leaderAbilityDesc ?? '' }
    : undefined;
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
    inspirationPct: 'Inspiration %', eraScore: 'Era Score',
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
  let showUnavailableUnits = false;

  const render = () => {
    const live = getCity(state, cityId);
    if (!live) { m.close(); return; }
    const civ = getCiv(state, live.owner);
    if (!civ) { m.close(); return; }
    const pageScroll = m.body.scrollTop;
    const detailsScroll = m.body.querySelector('.city-overview')?.scrollTop ?? 0;
    const productionScroll = m.body.querySelector(`[data-city-tab="${tab}"]`)?.scrollTop ?? 0;
    m.setTitle(`${live.name}${live.isCapital ? ' 👑' : ''}`);
    clear(m.body);

    const tabs = tabBar([
      { id: 'queue', label: `Queue (${live.production.length})`, iconText: '📋' },
      { id: 'units', label: 'Units', iconText: '⚔️' },
      { id: 'buildings', label: 'Buildings', iconText: '🏢' },
      { id: 'districts', label: 'Districts', iconText: '🏙️' },
      { id: 'wonders', label: 'Wonders', iconText: '🏛️' },
      { id: 'projects', label: 'Projects', iconText: '🛠️' },
    ], tab, (id) => { tab = id as typeof tab; render(); });

    const overview = el('aside', { className: 'city-overview', attrs: { 'aria-label': 'City details' } });
    const production = el('section', { className: 'city-production', attrs: { 'aria-label': 'City production' } }, tabs);
    if (tab !== 'queue') production.append(productionStatusCard(state, live));
    m.body.append(el('div', { className: 'city-layout' }, overview, production));

    const st = cityStats(state, live);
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
        el('div', { className: 'city-head-line small muted', text: `${live.focus} focus · ${Math.max(0, st.workedTiles.length - 1)} Citizens working tiles · ${st.districtCount} ${st.districtCount === 1 ? 'district' : 'districts'}` }),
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
      statBox('Amenities', `${st.amenities}`, `Needs ${st.amenitiesNeeded}${live.warWearinessAmenities ? ` · −${live.warWearinessAmenities} War Weariness` : ''}`, bar(st.amenities, Math.max(1, st.amenitiesNeeded), 'bar bar-sm', '#c98ce8')),
      ...(gameHasExpansion(state, 'riseAndFall') ? (() => {
        const rate = loyaltyPerTurn(state, live);
        const revoltTurns = loyaltyTurnsToRevolt(state, live);
        const outlook = revoltTurns ? `⚠ Revolt in about ${revoltTurns} turn${revoltTurns === 1 ? '' : 's'}` : rate < 0 ? 'Loyalty falling' : 'Stable';
        const detail = `${signed(rate, 1)}/turn · ${outlook}${live.occupiedBy !== undefined ? ' · Occupied' : ''}`;
        return [statBox(revoltTurns ? 'Loyalty · At risk' : 'Loyalty', `${Math.round(st.loyalty)}`, detail, bar(st.loyalty, 100, 'bar bar-sm', revoltTurns ? '#ed665f' : '#e6b450'))];
      })() : []),
    );
    if ((live.powerDemand ?? 0) > 0 || (live.powerSupplied ?? 0) > 0) {
      const demand = live.powerDemand ?? 0;
      const supply = live.powerSupplied ?? 0;
      const sources = live.powerSources ?? { renewable: 0, cardiff: 0, fuelPlant: 0, government: 0 };
      const burned = live.powerFuelUsed ?? { coal: 0, oil: 0, uranium: 0 };
      const fuelText = [`Coal ${fmt(burned.coal)}`, `Oil ${fmt(burned.oil)}`, `Uranium ${fmt(burned.uranium)}`].join(', ');
      const status = `${demand === 0 ? 'No demand' : live.powered ? 'Powered' : 'Unpowered'} · renewable ${fmt(sources.renewable)}, Cardiff ${fmt(sources.cardiff)}, government ${fmt(sources.government)}, plants ${fmt(sources.fuelPlant)} Power · burned this turn: ${fuelText}`;
      statsRow.append(statBox('Power', `${fmt(supply)} / ${fmt(demand)}`, status,
        bar(Math.min(supply, demand), Math.max(1, demand), 'bar bar-sm', live.powered ? '#f0d76d' : '#e58a72')));
    }

    const focusRow = el('div', { className: 'focus-row' },
      span('small muted', 'Focus'),
      ...(['balanced', 'food', 'production', 'gold', 'science', 'culture', 'faith'] as const).map((f) =>
        el('button', {
          className: `chip ${live.focus === f ? 'active' : ''}`,
          onclick: () => { setCityFocusAction(state, cityId, f); app.refresh(); render(); },
        }, f.charAt(0).toUpperCase() + f.slice(1)),
      ),
    );

    const workedSet = new Set(st.workedTiles);
    const lockSet = new Set(live.workedTileLocks ?? []);
    const citizenTiles = hexSpiral(live.q, live.r, 3).slice(1)
      .map(({ q, r }) => getTile(state, q, r))
      .filter((tile) => tile !== undefined)
      .filter((tile) => tile.owner === live.owner && tileCanBeWorkedByCiv(tile, civ))
      .sort((a, b) => hexDistance(a.q, a.r, live.q, live.r) - hexDistance(b.q, b.r, live.q, live.r) || a.q - b.q || a.r - b.r);
    const citizenBox = el('div', { className: 'city-queue' },
      el('strong', { text: 'Citizen tile assignments' }),
      el('div', { className: 'small muted', text: 'Click an eligible tile to lock or unlock its assignment. A locked tile takes priority over automatic selection.' }),
      el('div', { className: 'focus-row' }, ...citizenTiles.map((tile) => {
        const key = `${tile.q},${tile.r}`;
        const locked = lockSet.has(key);
        const worked = workedSet.has(key);
        const label = tile.resource ?? tile.feature ?? tile.improvement ?? tile.terrain;
        return el('button', {
          className: `chip ${locked ? 'active' : ''}`,
          title: `${label} at ${key}${worked ? ' · currently worked' : ''}${locked ? ' · locked' : ''}`,
          onclick: () => {
            const result = setCityTileLockAction(state, cityId, tile.q, tile.r, !locked);
            if (!result.ok) toast(result.reason ?? 'Cannot change this Citizen assignment.', 'bad');
            else { app.refresh(); render(); }
          },
        }, `${worked ? '👤 ' : ''}${label} ${key}${locked ? ' 🔒' : ''}`);
      })),
    );
    const swappableTiles = state.tiles.filter((tile) => tile.owner === live.owner && tile.cityId !== live.id &&
      tile.cityId !== undefined && hexDistance(live.q, live.r, tile.q, tile.r) <= 3 &&
      !cityTileSwapBlocker(state, live, tile))
      .sort((a, b) => hexDistance(live.q, live.r, a.q, a.r) - hexDistance(live.q, live.r, b.q, b.r) || a.q - b.q || a.r - b.r);
    const swapBox = el('div', { className: 'city-queue' },
      el('strong', { text: 'Swap tiles from nearby cities' }),
      el('div', { className: 'small muted', text: 'Transfer an eligible tile to this city. Tiles beside a City Center, Districts, Wonders, Golf Courses, Open-Air Museums, and Ice Hockey Rinks cannot be swapped.' }),
      swappableTiles.length ? el('div', { className: 'focus-row' }, ...swappableTiles.map((tile) => {
        const source = tile.cityId === undefined ? undefined : getCity(state, tile.cityId);
        const label = tile.resource ?? tile.feature ?? tile.improvement ?? tile.terrain;
        return el('button', {
          className: 'chip',
          title: `Transfer ${label} at ${tile.q},${tile.r} from ${source?.name ?? 'another city'} to ${live.name}`,
          onclick: () => {
            const result = swapCityTileAction(state, cityId, tile.q, tile.r);
            if (!result.ok) toast(result.reason ?? 'Cannot swap this tile.', 'bad');
            else { app.refresh(); render(); }
          },
        }, `↔ ${label} ${tile.q},${tile.r} · ${source?.name ?? 'City'}`);
      })) : el('div', { className: 'small muted', text: 'No eligible tiles from nearby cities.' }),
    );
    const specialistNames: Partial<Record<DistrictType, string>> = {
      campus: 'Scientists', holySite: 'Priests', encampment: 'Commanders', harbor: 'Captains',
      commercialHub: 'Merchants', theaterSquare: 'Artists', industrialZone: 'Engineers',
    };
    const assignedSpecialists = Object.values(st.specialists).reduce((sum, value) => sum + (value ?? 0), 0);
    const activeLockedTileCount = citizenTiles.filter((tile) => lockSet.has(`${tile.q},${tile.r}`)).length;
    const specialistBox = el('div', { className: 'city-queue' },
      el('strong', { text: 'District specialists' }),
      el('div', { className: 'small muted', text: 'Each assigned specialist replaces one tile-working Citizen and consumes 2 Food per turn like any other Citizen.' }),
      ...Object.entries(st.specialistSlots).filter(([, slots]) => (slots ?? 0) > 0).map(([district, slots]) => {
        const type = district as DistrictType;
        const count = st.specialists[type] ?? 0;
        const yieldText = Object.entries(citySpecialistYields(state, live, type, 1))
          .filter(([, value]) => value > 0)
          .map(([yieldType, value]) => `+${fmt(value, 1)} ${yieldType}`)
          .join(' · ');
        const row = el('div', { className: 'queue-row' },
          el('div', { className: 'queue-main' },
            el('strong', { text: `${specialistNames[type] ?? type}: ${count}/${slots}` }),
            el('div', { className: 'small muted', text: `Per specialist: ${yieldText}` }),
          ),
          el('div', { className: 'queue-actions' },
            el('button', {
              className: 'icon-btn small', text: '−', title: 'Remove specialist', disabled: count <= 0,
              onclick: () => { setCitySpecialistsAction(state, cityId, type, count - 1); app.refresh(); render(); },
            }),
            el('button', {
              className: 'icon-btn small', text: '+', title: 'Assign specialist',
              disabled: count >= (slots ?? 0) || assignedSpecialists + activeLockedTileCount >= live.pop,
              onclick: () => {
                const result = setCitySpecialistsAction(state, cityId, type, count + 1);
                if (!result.ok) toast(result.reason ?? 'Cannot assign specialist.', 'bad');
                else { app.refresh(); render(); }
              },
            }),
          ),
        );
        return row;
      }),
      Object.keys(st.specialistSlots).length === 0 ? el('div', { className: 'small muted', text: 'Build a building in a specialty district to unlock specialist slots.' }) : null,
    );
    const cityDistricts = state.tiles.filter((tile) => tile.cityId === live.id && tile.district);
    const aircraftBases = state.tiles.filter((tile) => tile.cityId === live.id ||
      tile.q === live.q && tile.r === live.r).filter((tile) => aircraftBaseCapacity(state, tile, live.owner) > 0);
    const aircraftCapacity = aircraftBases.reduce((sum, tile) => sum + aircraftBaseCapacity(state, tile, live.owner), 0);
    const aircraftBased = aircraftBases.reduce((sum, tile) => sum + aircraftAtBase(state, live.owner, tile), 0);
    const current = live.production[0];
    const buyTiles = button('Buy Tiles on Map', 'btn btn-gold btn-sm', () => { m.close(); app.enterTilePurchase(cityId); });
    overview.append(
      el('div', { className: 'city-overview-summary' }, head, yieldsRow, statsRow,
        current ? detailLine('Producing', itemName(current)) : null,
        buyTiles,
      ),
      el('div', { className: 'city-management' },
        el('div', { className: 'detail-list' },
          detailLine('Buildings', st.buildings.map((b) => BUILDING_BY_ID[b]?.name ?? b).join(', ') || 'None'),
          aircraftCapacity > 0 ? detailLine('Aircraft capacity', `${aircraftBased}/${aircraftCapacity} slots`) : null,
          detailLine('Districts', cityDistricts.map((tile) => DISTRICT_BY_ID[tile.district!.type]?.name ?? tile.district!.type).join(', ') || 'None'),
          detailLine('Religion', live.religion !== null ? religionById(state, live.religion)?.name ?? '—' : 'None'),
          detailLine('Maintenance', `${fmt(st.maintenance, 1)} Gold/turn`),
          detailLine('Tourism', `${fmt(st.tourism, 1)}/turn`),
        ),
        focusRow, citizenBox, swapBox, specialistBox,
      ),
    );

    if (tab === 'queue') {
      const queueBox = el('div', { className: 'city-queue', dataset: { cityTab: tab } });
      queueBox.append(el('div', { className: 'small muted queue-capacity', text: `Production queue: ${live.production.length}/8` }));
      if (live.production.length === 0) {
        queueBox.append(el('div', { className: 'empty-state' }, icon('🏗️'), span('', 'Nothing is being produced. Choose an item from a production tab.')));
      } else {
        live.production.forEach((item, idx) => {
          const cost = productionCost(state, live, item);
          const per = productionPerTurn(state, live, item);
          const row = el('div', { className: `queue-row ${idx === 0 ? 'current' : ''}` },
            el('div', { className: 'queue-icon' }, iconGlyph(productionIcon(item))),
            el('div', { className: 'queue-main' },
              el('div', { className: 'queue-title' },
                el('strong', { text: itemName(item) }),
                idx === 0
                  ? el('span', { className: 'pill pill-gold', text: 'PRODUCING' })
                  : el('span', { className: 'pill pill-blue', text: `QUEUED #${idx + 1}` }),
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
      production.append(queueBox);
      queueBox.scrollTop = productionScroll;
      overview.scrollTop = detailsScroll;
      m.body.scrollTop = pageScroll;
      return;
    }

    const optionsBox = el('div', { className: 'options-list', dataset: { cityTab: tab } });
    if (tab === 'units') {
      const unavailable = document.createDocumentFragment();
      const addUnitOption = (option: OptionRowOpts) => {
        const actionable = !option.disabled || option.buy?.disabled === false || option.buyExtra?.disabled === false;
        if (actionable) optionsBox.append(optionRow(option));
        else if (showUnavailableUnits) unavailable.append(optionRow(option));
      };
      const units = availableUnitsForCiv(state, civ);
      for (const u of units) {
        const item: ProductionItem = { kind: 'unit', id: u.id, progress: 0 };
        const cost = productionCost(state, live, item);
        const per = productionPerTurn(state, live, item);
        const blocker = unitBuildBlocker(state, civ, u, live);
        const spawnBlocked = u.class !== 'spy' && !findUnitSpawnTile(state, civ.id, u.id, live.q, live.r);
        const queueBlocker = productionQueueBlockerReason(state, live, item, true) ?? blocker;
        const goldCost = purchaseCostGold(state, live, item);
        const faithCost = purchaseCostFaith(state, live, item);
        const faithAvailable = !!u.faithCost || faithUnitPurchaseAvailable(state, live, u.id);
        const faithBuyBlocked = !!blocker || spawnBlocked;
        const faithPurchase = faithAvailable ? {
          label: `🕊️ ${fmt(faithCost)}`,
          title: blocker ?? (spawnBlocked ? 'No legal tile is available to place this unit.' : 'Buy with Faith'),
          disabled: faithBuyBlocked || civ.faith < faithCost,
          onClick: () => {
            const buy = (apostlePromotion?: string, bonusApostlePromotion?: string) => {
              const result = buyFaithAction(state, cityId, u.id, apostlePromotion, bonusApostlePromotion);
              if (!result.ok) toast(result.reason ?? 'Purchase failed.', 'bad');
              app.refresh(); render();
            };
            if (u.id === 'apostle') {
              const chooser = el('div', { className: 'queue-help' },
                el('strong', { text: hasGovernorPromotion(state, live.id, 'moksha', 'patronSaint')
                  ? 'Choose two Apostle promotions before purchasing:' : 'Choose an Apostle promotion before purchasing:' }));
              const options = apostlePromotionOptions(state, civ.id);
              for (const id of options) {
                const promotion = PROMOTION_BY_ID[id];
                if (!promotion) continue;
                chooser.append(el('div', { className: 'option-row' },
                  el('div', { className: 'option-icon', text: '✝️' }),
                  el('div', { className: 'option-main' }, el('strong', { text: promotion.name }), el('div', { className: 'small muted', text: promotion.desc })),
                  button(hasGovernorPromotion(state, live.id, 'moksha', 'patronSaint') ? 'Choose First' : 'Choose & Buy', 'btn btn-sm btn-primary', () => {
                    if (!hasGovernorPromotion(state, live.id, 'moksha', 'patronSaint')) { chooser.remove(); buy(id); return; }
                    chooser.replaceChildren(el('strong', { text: `Choose the second promotion (first: ${promotion.name}):` }));
                    for (const secondId of apostlePromotionOptions(state, civ.id, [id])) {
                      const second = PROMOTION_BY_ID[secondId];
                      if (!second) continue;
                      chooser.append(el('div', { className: 'option-row' },
                        el('div', { className: 'option-icon', text: '✝️' }),
                        el('div', { className: 'option-main' }, el('strong', { text: second.name }), el('div', { className: 'small muted', text: second.desc })),
                        button('Choose & Buy', 'btn btn-sm btn-primary', () => { chooser.remove(); buy(id, secondId); }),
                      ));
                    }
                  }),
                ));
              }
              optionsBox.append(chooser);
            } else buy();
          },
        } : undefined;
        const goldPurchase = !u.faithCost && u.class !== 'spy' ? {
          label: `🪙 ${fmt(goldCost)}`,
          title: blocker ?? (spawnBlocked ? 'No legal tile is available to place this unit.' : civ.gold < goldCost ? 'Not enough Gold.' : 'Buy with Gold'),
          disabled: !!blocker || spawnBlocked || civ.gold < goldCost,
          onClick: () => {
            const result = buyGoldAction(state, cityId, 'unit', u.id);
            if (!result.ok) toast(result.reason ?? 'Purchase failed.', 'bad');
            app.refresh(); render();
          },
        } : undefined;
        addUnitOption({
          iconText: unitDisplayIcon(u.id, u.class),
          title: u.name,
          subtitle: `${u.class === 'missionary' ? 'religious' : u.class} · ${u.era}${u.strength ? ` · ${u.strength} STR` : ''}${u.religiousStrength ? ` · ${u.religiousStrength} Religious Strength` : ''}${u.rangedStrength ? ` · ${u.rangedStrength} RNG` : ''}${u.bombardStrength ? ` · ${u.bombardStrength} BOMB` : ''}${u.movement ? ` · ${u.movement} MOV` : ''}`,
          desc: u.desc ?? '',
          cost,
          turns: per > 0 ? Math.ceil(cost / per) : 999,
          ...productionQueueStatus(live, item),
          disabled: !!queueBlocker,
          reason: queueBlocker ?? undefined,
          onQueue: () => { queueWithFeedback(app, state, cityId, item); app.refresh(); render(); },
          buy: u.faithCost ? faithPurchase : goldPurchase,
          buyExtra: u.faithCost ? undefined : faithPurchase,
        });
        if ((u.strength || u.rangedStrength || u.bombardStrength) && u.id !== 'giantDeathRobot') {
          for (const size of [2, 3] as const) {
            const formationItem: ProductionItem = { kind: 'unit', id: u.id, progress: 0, formationSize: size };
            const formationCost = productionCost(state, live, formationItem);
            const formationBlocker = productionQueueBlockerReason(state, live, formationItem, true);
            const formationPerTurn = productionPerTurn(state, live, formationItem);
            const formationBuyBlocker = formationProductionBlocker(state, live, u, size) ??
              unitBuildBlocker(state, civ, u, live, false, size);
            const formationGoldCost = purchaseCostGold(state, live, formationItem);
            const naval = u.domain === 'sea';
            const formationName = size === 2 ? (naval ? 'Fleet' : 'Corps') : (naval ? 'Armada' : 'Army');
            addUnitOption({
              iconText: unitDisplayIcon(u.id, u.class),
              title: `${formationName}: ${u.name}`,
              subtitle: `${size} units · ${u.era}${u.strength ? ` · ${u.strength + (size === 2 ? 10 : 17) + (civ.civ === 'zulu' && civ.leader === 'Shaka' ? 5 : 0)} STR` : ''}`,
              desc: `Train directly as a ${formationName}. Requires ${naval ? 'a Seaport' : civ.civ === 'zulu' && civ.leader === 'Shaka' ? 'an Ikanda or Military Academy' : 'a Military Academy'} and the matching Civic.`,
              cost: formationCost,
              turns: formationPerTurn > 0 ? Math.ceil(formationCost / formationPerTurn) : 999,
              ...productionQueueStatus(live, formationItem),
              disabled: !!formationBlocker,
              reason: formationBlocker ?? undefined,
              onQueue: () => { queueWithFeedback(app, state, cityId, formationItem); app.refresh(); render(); },
              buy: {
                label: `🪙 ${fmt(formationGoldCost)}`,
                title: formationBuyBlocker ?? (spawnBlocked ? 'No legal tile is available to place this formation.' : civ.gold < formationGoldCost ? 'Not enough Gold.' : 'Buy formation with Gold'),
                disabled: !!formationBuyBlocker || spawnBlocked || civ.gold < formationGoldCost,
                onClick: () => {
                  const result = buyGoldAction(state, cityId, 'unit', u.id, size);
                  if (!result.ok) toast(result.reason ?? 'Purchase failed.', 'bad');
                  app.refresh(); render();
                },
              },
            });
          }
        }
      }
      if (!optionsBox.childElementCount && !unavailable.childElementCount) {
        optionsBox.append(el('div', { className: 'empty-state', text: 'No units can be trained or purchased in this city right now.' }));
      }
      optionsBox.prepend(el('label', { className: 'checkbox-field small' },
        el('input', {
          attrs: { type: 'checkbox', checked: showUnavailableUnits },
          onchange: (event) => {
            showUnavailableUnits = (event.currentTarget as HTMLInputElement).checked;
            render();
            m.body.querySelector<HTMLInputElement>('.checkbox-field input')?.focus({ preventScroll: true });
          },
        }),
        span('', 'Show unavailable units'),
      ));
      optionsBox.append(unavailable);
    } else if (tab === 'buildings') {
      const buildings = availableBuildingsForCity(state, live);
      if (buildings.length === 0) optionsBox.append(el('div', { className: 'empty-state', text: 'No buildings are available yet. Research more technologies and build districts.' }));
      for (const b of buildings) {
        const item: ProductionItem = { kind: 'building', id: b.id, progress: 0 };
        const cost = productionCost(state, live, item);
        const per = productionPerTurn(state, live, item);
        const goldCost = purchaseCostGold(state, live, item);
        const faithCost = purchaseCostFaith(state, live, item);
        const queueBlocker = productionQueueBlockerReason(state, live, item, true);
        optionsBox.append(optionRow({
          iconText: buildingDisplayIcon(b.id),
          title: b.name,
          subtitle: `${b.district ?? 'city center'} · ${fmt(b.maintenance, 1)} maintenance${b.housing ? ` · +${b.housing} housing` : ''}${b.amenities ? ` · +${b.amenities} amenities` : ''}`,
          desc: [b.desc, b.yields ? Object.entries(b.yields).filter(([, v]) => v).map(([k, v]) => `${YIELD_ICON[k as keyof typeof YIELD_ICON] ?? k}${signed(v ?? 0)}`).join(' ') : ''].filter(Boolean).join(' · '),
          cost,
          turns: per > 0 ? Math.ceil(cost / per) : 999,
          ...productionQueueStatus(live, item),
          disabled: !!queueBlocker,
          reason: queueBlocker ?? undefined,
          onQueue: () => { queueWithFeedback(app, state, cityId, item); app.refresh(); render(); },
          buy: faithBuildingPurchaseAvailable(state, live, b.id) ? {
            label: `🕊️ ${fmt(faithCost)}`,
            title: 'Buy with Faith',
            disabled: civ.faith < faithCost,
            onClick: () => {
              const r = buyFaithAction(state, cityId, b.id);
              if (!r.ok) toast(r.reason ?? 'Purchase failed.', 'bad');
              app.refresh(); render();
            },
          } : !b.faithOnlyPurchase && b.id !== 'floodBarrier' && civ.gold >= goldCost ? {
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
      optionsBox.append(el('div', { className: 'small muted mb', text: `Specialty Districts: ${districtCountForCity(state, live)} / ${maxDistricts(state, live)} (limit grows with population).` }));
      for (const type of types) {
        const d = DISTRICT_BY_ID[type];
        const item: ProductionItem = { kind: 'district', id: type, progress: 0 };
        const cost = productionCost(state, live, item);
        const per = productionPerTurn(state, live, item);
        const queuedDistrict = live.production.find((order) => order.kind === 'district' && order.id === type);
        const queueBlocker = productionQueueBlockerReason(state, live, queuedDistrict ?? item, true);
        const blocked = !!queueBlocker;
        const canBuyFaith = faithDistrictPurchaseAvailable(state, live);
        const canBuyGold = goldDistrictPurchaseAvailable(state, live);
        const faithCost = purchaseCostFaith(state, live, queuedDistrict ?? item);
        const goldCost = purchaseCostGold(state, live, queuedDistrict ?? item);
        const legalSite = queuedDistrict ? undefined : state.tiles.find((tile) => districtPlacementValid(state, live, tile, type));
        const hasLegalSite = !!queuedDistrict || !!legalSite;
        const buyItem = queuedDistrict ?? { ...item, ...(legalSite ? { q: legalSite.q, r: legalSite.r } : {}) };
        const purchaseBlocker = hasLegalSite ? productionBlockerReason(state, live, buyItem) : null;
        optionsBox.append(optionRow({
          iconText: districtDisplayIcon(type),
          title: d.name,
          subtitle: `${d.desc ?? ''}`,
          desc: d.yields ? Object.entries(d.yields).filter(([, v]) => v).map(([k, v]) => `${YIELD_ICON[k as keyof typeof YIELD_ICON] ?? k}${signed(v ?? 0)}`).join(' ') : '',
          cost,
          turns: per > 0 ? Math.ceil(cost / per) : 999,
          ...productionQueueStatus(live, item),
          disabled: blocked,
          reason: queueBlocker ?? undefined,
          onQueue: () => {
            app.enterPlacement({ kind: 'district', id: type, cityId });
            m.close();
          },
          queueLabel: 'Place…',
          buy: canBuyGold ? {
            label: `🪙 ${fmt(goldCost)}`,
            title: 'Purchase this District with Gold (Contractor)',
            disabled: !hasLegalSite || !!purchaseBlocker || civ.gold < goldCost,
            onClick: () => {
              if (queuedDistrict) {
                const r = buyGoldDistrictAction(state, cityId, type);
                if (!r.ok) toast(r.reason ?? 'Purchase failed.', 'bad');
                app.refresh(); render();
              } else {
                app.enterPlacement({ kind: 'district', id: type, cityId, payWithGold: true });
                m.close();
              }
            },
          } : canBuyFaith ? {
            label: `🕊️ ${fmt(faithCost)}`,
            title: 'Purchase this District with Faith (Divine Architect)',
            disabled: !hasLegalSite || !!purchaseBlocker || civ.faith < faithCost,
            onClick: () => {
              if (queuedDistrict) {
                const r = buyFaithDistrictAction(state, cityId, type);
                if (!r.ok) toast(r.reason ?? 'Purchase failed.', 'bad');
                app.refresh(); render();
              } else {
                app.enterPlacement({ kind: 'district', id: type, cityId, payWithFaith: true });
                m.close();
              }
            },
          } : undefined,
          buyExtra: canBuyGold && canBuyFaith ? {
            label: `🕊️ ${fmt(faithCost)}`,
            title: 'Purchase this District with Faith (Divine Architect)',
            disabled: !hasLegalSite || !!purchaseBlocker || civ.faith < faithCost,
            onClick: () => {
              if (queuedDistrict) {
                const r = buyFaithDistrictAction(state, cityId, type);
                if (!r.ok) toast(r.reason ?? 'Purchase failed.', 'bad');
                app.refresh(); render();
              } else {
                app.enterPlacement({ kind: 'district', id: type, cityId, payWithFaith: true });
                m.close();
              }
            },
          } : undefined,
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
          iconText: wonderDisplayIcon(w.id),
          title: w.name,
          subtitle: `${eraLabel(w.era)} · ${w.desc}`,
          desc: [w.quote, w.mods ? modsText(w.mods) : ''].filter(Boolean).join(' · '),
          cost,
          turns: per > 0 ? Math.ceil(cost / per) : 999,
          ...productionQueueStatus(live, item),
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
          ...productionQueueStatus(live, item),
          disabled: !!queueBlocker,
          reason: queueBlocker ?? undefined,
          onQueue: () => { queueWithFeedback(app, state, cityId, item); app.refresh(); render(); },
        }));
      }
    }

    production.append(optionsBox);
    optionsBox.scrollTop = productionScroll;
    overview.scrollTop = detailsScroll;
    m.body.scrollTop = pageScroll;
  };

  render();
}

function productionIcon(item: ProductionItem): IconGlyph {
  if (item.kind === 'unit') return unitDisplayIcon(item.id, UNIT_BY_ID[item.id]?.class);
  if (item.kind === 'building') return buildingDisplayIcon(item.id);
  if (item.kind === 'district') return districtDisplayIcon(item.id as keyof typeof DISTRICT_ICON);
  if (item.kind === 'wonder') return wonderDisplayIcon(item.id);
  return projectIcon(item.id);
}

function productionStatusCard(state: GameState, city: City): HTMLElement {
  const current = city.production[0];
  if (!current) {
    return el('div', { className: 'production-status empty' },
      el('span', { className: 'production-status-icon', text: '🏗️' }),
      el('div', { className: 'production-status-copy' },
        el('strong', { text: 'No production queued' }),
        el('div', { className: 'small muted', text: 'Choose an item below to start production in this city.' }),
      ),
    );
  }
  const cost = productionCost(state, city, current);
  const perTurn = productionPerTurn(state, city, current);
  const remaining = perTurn > 0 ? `${Math.max(1, Math.ceil((cost - current.progress) / perTurn))} turns remaining` : 'Paused · no Production';
  const next = city.production[1];
  const nextText = next ? `Next: ${itemName(next)}${city.production.length > 2 ? ` · +${city.production.length - 2} more` : ''}` : 'No following item';
  return el('div', { className: 'production-status' },
    el('div', { className: 'production-status-line' },
      el('div', { className: 'production-status-icon' }, iconGlyph(productionIcon(current))),
      el('div', { className: 'production-status-copy' },
        el('div', { className: 'small muted' }, 'CURRENT PRODUCTION'),
        el('strong', { className: 'production-status-title', text: itemName(current) }),
        el('div', { className: 'small muted', text: `${remaining} · Queue ${city.production.length}/8 · ${nextText}` }),
      ),
      el('span', { className: 'pill pill-gold', text: 'PRODUCING' }),
    ),
    bar(current.progress, cost, 'bar bar-sm', '#e0a35c'),
  );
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
  iconText: IconGlyph;
  title: string;
  subtitle: string;
  desc: string;
  cost: number;
  turns: number;
  queuePosition?: number;
  queueCount?: number;
  disabled?: boolean;
  reason?: string;
  onQueue?: () => void;
  queueLabel?: string;
  buy?: { label: string; title: string; onClick: () => void; disabled?: boolean };
  buyExtra?: { label: string; title: string; onClick: () => void; disabled?: boolean };
}

function productionQueueStatus(city: City, item: ProductionItem): Pick<OptionRowOpts, 'queuePosition' | 'queueCount'> {
  const matches = city.production.flatMap((queued, index) => {
    if (queued.kind !== item.kind || queued.id !== item.id) return [];
    if (item.kind === 'unit' && queued.formationSize !== item.formationSize) return [];
    if (item.q !== undefined && (queued.q !== item.q || queued.r !== item.r)) return [];
    return [index + 1];
  });
  return matches.length ? { queuePosition: matches[0], queueCount: matches.length } : {};
}

function optionRow(o: OptionRowOpts): HTMLElement {
  const queued = o.queuePosition !== undefined;
  const queueLabel = queued ? (o.queueCount && o.queueCount > 1 ? `Queued ×${o.queueCount}` : 'Queued') : o.queueLabel ?? 'Queue';
  return el('div', { className: `option-row ${o.disabled ? 'disabled' : ''} ${queued ? 'queued' : ''}` },
    el('div', { className: 'option-icon' }, iconGlyph(o.iconText)),
    el('div', { className: 'option-main' },
      el('div', { className: 'option-title' },
        el('div', { className: 'option-name-group' },
          el('strong', { text: o.title }),
          queued ? el('span', { className: 'pill pill-green queue-option-pill', text: `QUEUE #${o.queuePosition}` }) : null,
        ),
        el('span', { className: 'option-cost', text: `⚙️ ${fmt(o.cost)} · ${o.turns >= 999 ? '—' : o.turns}t` }),
      ),
      el('div', { className: 'option-subtitle', text: o.subtitle }),
      o.desc ? el('div', { className: 'option-desc small muted', text: o.desc }) : null,
      o.reason ? el('div', { className: 'option-reason small', text: o.reason }) : null,
    ),
    el('div', { className: 'option-actions' },
      o.buy ? button(o.buy.label, 'btn btn-gold btn-sm', o.buy.onClick, { title: o.buy.title, disabled: o.buy.disabled }) : null,
      o.buyExtra ? button(o.buyExtra.label, 'btn btn-gold btn-sm', o.buyExtra.onClick, { title: o.buyExtra.title, disabled: o.buyExtra.disabled }) : null,
      o.onQueue ? button(queueLabel, queued ? 'btn btn-queued btn-sm' : 'btn btn-primary btn-sm', o.onQueue, {
        disabled: o.disabled || queued,
        title: queued ? `Already in this city's production queue at position ${o.queuePosition}.` : undefined,
      }) : null,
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

export { openResearchPanel, openCivicsPanel } from './researchTree';

// ---------------------------------------------------------------------------
// Government & policies
// ---------------------------------------------------------------------------

export function openGovernmentPanel(app: GameApp): void {
  const state = app.state;
  const civ = getCiv(state, state.humanCiv);
  if (!civ) return;
  const m = modal('Government', { wide: true, className: 'government-modal' });
  const render = () => {
    clear(m.body);
    const gov = currentGovernment(civ);
    const slots = assignedPolicySlots(state, civ);
    const used = slots.filter(({ policy }) => policy).length;
    const head = el('div', { className: 'gov-head' },
      el('div', { className: 'gov-current' },
        el('div', { className: 'gov-icon', text: '🏛️' }),
        el('div', {},
          el('h3', { text: gov?.name ?? 'No Government' }),
          el('p', { className: 'muted small', text: gov ? governmentInherentText(state, gov) : 'Develop the Political Philosophy civic to choose a government.' }),
          civ.freePolicyChangeAvailable ? el('p', { className: 'small', text: 'A free Government or policy change is available from a recent Civic unlock.' }) : null,
          el('p', { className: 'small muted', text: civ.policyReconfigurationTurn === state.turn
            ? 'Government and policy changes are unlocked for this turn; rearrange cards freely until turn end.'
            : `Unlock all Government and policy changes this turn for ${civ.freePolicyChangeAvailable ? 'Free' : `${policyReconfigurationCost(state, civ)} Gold`}. One unlock covers every change this turn.` }),
          civ.policyReconfigurationTurn !== state.turn ? button(
            civ.freePolicyChangeAvailable ? 'Unlock Free Changes' : `Unlock Changes (${policyReconfigurationCost(state, civ)} Gold)`,
            'btn btn-sm btn-primary', () => {
              const r = unlockPolicyReconfigurationAction(state);
              if (!r.ok) toast(r.reason ?? 'Cannot unlock policy changes.', 'bad');
              app.refresh(); render();
            }, { disabled: !civ.freePolicyChangeAvailable && civ.gold < policyReconfigurationCost(state, civ) },
          ) : null,
          el('div', { className: 'slot-row' },
            ...slots.map(({ slot, policy }) => el('span', {
              className: `policy-slot ${policy ? 'filled' : ''}`,
              title: `${slot} · ${policy?.name ?? 'Empty'}`,
            }, POLICY_SLOT_ICON[slot])),
          ),
        ),
      ),
      el('div', { className: 'gov-mods small muted', text: gov?.mods ? modsText(gov.mods) : '' }),
    );

    const govs = el('div', { className: 'gov-list' });
    for (const g of availableGovernments(state, civ)) {
      const active = civ.government === g.id;
      govs.append(el('div', { className: `gov-card ${active ? 'active' : ''}` },
        el('div', {},
          el('strong', { text: g.name }),
          el('div', { className: 'small muted', text: `${eraLabel(g.era)} · ${g.slots.length} slots · ${g.slots.map((s) => POLICY_SLOT_ICON[s]).join(' ')}` }),
          el('div', { className: 'small', text: governmentInherentText(state, g) }),
          g.mods ? el('div', { className: 'small muted', text: modsText(g.mods) }) : null,
        ),
        active ? el('span', { className: 'pill pill-green', text: 'Current' }) : button(`Adopt${civ.policyReconfigurationTurn === state.turn || civ.freePolicyChangeAvailable ? '' : ` · ${policyReconfigurationCost(state, civ)} Gold`}`, 'btn btn-sm btn-primary', () => {
          const r = adoptGovernmentAction(state, g.id);
          if (!r.ok) toast(r.reason ?? 'Cannot adopt.', 'bad');
          app.refresh(); render();
        }, { disabled: civ.policyReconfigurationTurn !== state.turn && !civ.freePolicyChangeAvailable && civ.gold < policyReconfigurationCost(state, civ) }),
      ));
    }

    const governorCards = el('div', { className: 'gov-list' });
    const governorCities = state.cities.filter((city) => city.owner === civ.id ||
      (getCiv(state, city.owner)?.isCityState && civ.diplomacy[city.owner]?.met) ||
      (gameHasExpansion(state, 'gatheringStorm') && civ.civ === 'ottomans' && civ.leader === 'Suleiman' && city.isCapital &&
        !getCiv(state, city.owner)?.isCityState && civ.diplomacy[city.owner]?.met && !civ.diplomacy[city.owner]?.war));
    for (const definition of GOVERNORS) {
      if (definition.id === 'ibrahim' && (!gameHasExpansion(state, 'gatheringStorm') || civ.civ !== 'ottomans' || civ.leader !== 'Suleiman')) continue;
      const governor = civ.governors?.find((entry) => entry.id === definition.id);
      if (!governor) {
        governorCards.append(el('div', { className: 'gov-card' },
          el('div', {}, el('strong', { text: definition.name }),
            el('div', { className: 'small muted', text: 'Base title: ' + definition.basePromotion + ' · establishes in ' + definition.establishmentTurns + ' turns' })),
          button('Recruit (1 Title)', 'btn btn-sm btn-primary', () => {
            const r = recruitGovernorAction(state, definition.id);
            if (!r.ok) toast(r.reason ?? 'Cannot recruit this Governor.', 'bad');
            app.refresh(); render();
          }, { disabled: civ.governorTitles < 1 }),
        ));
        continue;
      }
      const currentCity = state.cities.find((city) => city.id === governor.assignedCityId);
      const targetCities = governorCities.filter((city) =>
        city.owner === civ.id || (definition.id === 'amani' && getCiv(state, city.owner)?.isCityState) ||
        (definition.id === 'ibrahim' && city.isCapital && !getCiv(state, city.owner)?.isCityState));
      const citySelect = el('select', { className: 'input' });
      for (const city of targetCities) {
        const option = el('option', { text: city.name + (city.owner === civ.id ? '' : getCiv(state, city.owner)?.isCityState ? ' (City-State)' : ' (Foreign Capital)') });
        option.value = String(city.id);
        if (city.id === governor.assignedCityId) option.selected = true;
        citySelect.append(option);
      }
      const assignedStatus = (governor.neutralizedTurnsRemaining ?? 0) > 0
        ? 'Neutralized · ' + governor.neutralizedTurnsRemaining + ' turns remaining · must be re-established'
        : currentCity
          ? 'Assigned to ' + currentCity.name + ((governor.establishmentTurnsRemaining ?? 0) > 0
            ? ' · establishes in ' + governor.establishmentTurnsRemaining + ' turns' : ' · established')
          : 'Unassigned';
      const promotionButtons = availableGovernorPromotions(civ, definition.id).map((promotion) =>
        button(`Promote: ${promotion.name} (1 Title)`, 'btn btn-sm btn-primary', () => {
          const r = promoteGovernorAction(state, definition.id, promotion.id);
          if (!r.ok) toast(r.reason ?? 'Cannot promote this Governor.', 'bad');
          app.refresh(); render();
        }, { title: promotion.description }));
      governorCards.append(el('div', { className: 'gov-card' },
        el('div', {}, el('strong', { text: definition.name }),
          el('div', { className: 'small muted', text: assignedStatus + ' · Base title: ' + definition.basePromotion })),
        el('div', { className: 'menu-buttons' },
          citySelect,
          button('Assign', 'btn btn-sm btn-primary', () => {
            const r = assignGovernorAction(state, definition.id, Number(citySelect.value));
            if (!r.ok) toast(r.reason ?? 'Cannot assign this Governor.', 'bad');
            app.refresh(); render();
          }, { disabled: targetCities.length === 0 || Number(citySelect.value) === governor.assignedCityId || (governor.neutralizedTurnsRemaining ?? 0) > 0 }),
        ),
        ...promotionButtons,
      ));
    }

    const policyBox = el('div', { className: 'policy-tree' });
    const unlocked = unlockedPolicies(state, civ);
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
            el('div', { className: 'small muted', text: `${p.slot} · ${p.darkAgeOnly ? 'Dark Age policy' : p.civic ? civicNameOrId(p.civic) : 'Special policy'}` }),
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

    // Give policy assignment the wide column; Governments and Governors stay
    // in a separate scrollable column so the cards remain large and visible.
    const policySection = section('Policy Cards (' + used + '/' + slots.length + ' slots)', policyBox);
    policySection.classList.add('government-policy-section');
    const side = el('div', { className: 'government-side' }, section('Governments', govs));
    if (gameHasExpansion(state, 'riseAndFall')) {
      side.append(section('Governors (' + civ.governorTitles + ' Titles available)', governorCards));
    }
    m.body.append(head, el('div', { className: 'government-content' }, policySection, side));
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
        el('p', { className: 'muted small', text: religion ? `Founded in ${getCity(state, religion.holyCity)?.name ?? 'your holy city'}.` : civ.pantheon ? `Pantheon: ${BELIEF_BY_ID[civ.pantheon]?.name ?? civ.pantheon}. Recruit and activate a Great Prophet.` : 'Earn Faith, found a Pantheon, then activate it at a Holy Site or Stonehenge.' }),
      ),
    );

    const content: HTMLElement[] = [];
    if (!civ.pantheon && !civ.religion) {
      const pantheons = availablePantheons(state);
      const can = canFoundPantheon(state, civ);
      content.push(section(`Found a Pantheon (${pantheonFaithCost(state)} Faith)`, el('div', { className: 'belief-grid' },
        ...pantheons.map((id) => {
          const b = BELIEF_BY_ID[id];
          return el('div', { className: 'belief-card' },
            el('strong', { text: b.name }),
            el('div', { className: 'small muted', text: beliefDescription(state, id) }),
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
      const prophets = state.units.filter((unit) => unit.owner === civ.id && unit.type === 'greatProphet').length;
      content.push(section('Found a Religion', el('div', { className: 'locked-note' }, icon('🕊️'),
        span('', prophets ? `You have ${prophets} Great Prophet${prophets === 1 ? '' : 's'}. Move one onto a completed Holy Site or Stonehenge and use Found Religion.` :
          'Recruit a Great Prophet through Great People, then activate it on a completed Holy Site or Stonehenge.'))));
    }

    if (religion) {
      content.push(section('Your Religion', el('div', { className: 'belief-grid' },
        ...religion.beliefs.map((id) => {
          const b = BELIEF_BY_ID[id];
          return el('div', { className: 'belief-card' }, el('strong', { text: b?.name ?? id }), el('div', { className: 'small muted', text: beliefDescription(state, id) }));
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
      const followers = cityFollowers(state, city);
      cityList.append(el('div', { className: 'pressure-row' },
        el('strong', { text: city.name }),
        el('div', { className: 'small muted', text: city.religion !== null ? religionById(state, city.religion)?.name ?? '—' : 'No majority religion' }),
        el('div', { className: 'small', text: pressure.map((p) => {
          const count = followers.find((entry) => entry.religion?.id === p.religion?.id)?.followers ?? 0;
          return `${p.religion?.name ?? '—'}: ${Math.round(p.pressure)} pressure, ${count} followers`;
        }).concat((followers.find((entry) => entry.religion === null)?.followers ?? 0) > 0
          ? [`Atheism: ${followers.find((entry) => entry.religion === null)?.followers ?? 0} followers`]
          : []).join(' · ') || 'No pressure' }),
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
  const ownedCities = state.cities.filter((city) => city.owner === civ.id);
  let activationCityId = ownedCities.find((city) => city.isCapital)?.id ?? ownedCities[0]?.id;
  const render = () => {
    clear(m.body);
    const progress = allGreatPersonProgress(state, civ);
    const grid = el('div', { className: 'gp-grid' });
    for (const cls of GREAT_PERSON_CLASSES) {
      const p = progress[cls];
      const check = p.def ? canRecruit(state, civ, p.def) : null;
      const restriction = p.def ? greatPersonRestriction(civ, p.def) : undefined;
      const globalOffer = currentGreatPersonOffer(state, cls);
      const waitingOnPassedOffer = !!globalOffer && civ.greatPeoplePassed.includes(globalOffer.id);
      const activationEligible = !!p.def && canActivateGreatPerson(state, civ, p.def, activationCityId);
      const card = el('div', { className: `gp-card ${check?.ok ? 'ready' : ''}` },
        el('div', { className: 'gp-icon', text: GREAT_PERSON_ICON[cls] ?? '⭐' }),
        el('div', { className: 'gp-main' },
          el('div', { className: 'gp-title' },
            el('strong', { text: p.def?.name ?? `Next ${cls}` }),
            el('span', { className: 'small muted', text: cls }),
          ),
          p.def ? el('div', { className: 'small muted', text: `${p.def.era} · ${p.def.effect}` }) : null,
          p.def ? progressLine(p.points, p.cost, `${Math.floor(p.points)} / ${p.cost} points`, '#f0c94a') : null,
          !p.def ? el('div', { className: 'small muted', text: waitingOnPassedOffer
            ? `Passed on ${globalOffer!.name}; ${Math.floor(p.points)} points retained until another civilization recruits it.`
            : `${Math.floor(p.points)} points retained. No Great Person is currently available in this class.` }) : null,
          p.def?.desc ? el('div', { className: 'small', text: p.def.desc }) : null,
          restriction ? el('div', { className: 'small muted', text: restriction }) : null,
          el('div', { className: 'gp-actions' },
            p.def ? button(check?.ok ? `Recruit (${p.cost} GP)` : `${Math.floor(p.points)}/${p.cost}`, `btn btn-sm ${check?.ok ? 'btn-primary' : ''}`, () => {
              const r = recruitGreatPersonAction(state, p.def!.id, activationCityId);
              if (!r.ok) toast(r.reason ?? 'Cannot recruit yet.', 'bad');
              app.refresh(); render();
            }, { disabled: !check?.ok || !activationEligible, title: activationEligible ? undefined : p.def?.activationUnitType ? 'Select an owned city with a legal tile for this Great Person unit.' : `Select a city with a completed ${p.def?.activationDistrict ?? 'required'} district.` }) : null,
            p.def ? button('Pass', 'btn btn-sm', () => {
              const result = passGreatPersonAction(state, p.def!.id);
              if (!result.ok) toast(result.reason ?? 'Cannot pass this Great Person.', 'bad');
              app.refresh(); render();
            }, { disabled: !check?.ok, title: 'Pass on this Great Person: spend 20% of its current Great Person point cost; other civilizations can recruit it for 20% fewer points. Your remaining points carry forward after someone claims it.' }) : null,
            p.def ? button(`Patronage (${greatPersonPatronageCost(state, civ, p.def, 'gold')} Gold)`, 'btn btn-sm', () => {
              const r = recruitGreatPersonAction(state, p.def!.id, activationCityId, 'gold');
              if (!r.ok) toast(r.reason ?? 'Cannot patronize this Great Person.', 'bad');
              app.refresh(); render();
            }, { disabled: !p.def || !!restriction || !activationEligible || civ.gold < greatPersonPatronageCost(state, civ, p.def, 'gold'), title: restriction ?? (activationEligible ? undefined : p.def?.activationUnitType ? 'Select an owned city with a legal tile for this Great Person unit.' : `Select a city with a completed ${p.def?.activationDistrict ?? 'required'} district.`) }) : null,
            p.def ? button(`Patronage (${greatPersonPatronageCost(state, civ, p.def, 'faith')} Faith)`, 'btn btn-sm', () => {
              const r = recruitGreatPersonAction(state, p.def!.id, activationCityId, 'faith');
              if (!r.ok) toast(r.reason ?? 'Cannot patronize this Great Person.', 'bad');
              app.refresh(); render();
            }, { disabled: !p.def || !!restriction || !activationEligible || civ.faith < greatPersonPatronageCost(state, civ, p.def, 'faith'), title: restriction ?? (activationEligible ? undefined : p.def?.activationUnitType ? 'Select an owned city with a legal tile for this Great Person unit.' : `Select a city with a completed ${p.def?.activationDistrict ?? 'required'} district.`) }) : null,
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
    const worksPanel = el('div', { className: 'gp-recruited' });
    const works = (state.greatWorks ?? []).filter((work) => work.ownerId === civ.id);
    if (!works.length) worksPanel.append(el('div', { className: 'empty-state', text: 'No Great Works.' }));
    for (const work of works) {
      const creator = GREAT_PERSON_BY_ID[work.creatorId]?.name ?? work.creatorId;
      const location = state.cities.find((city) => city.id === work.cityId)?.name ?? 'Unplaced';
      const select = el('select', { className: 'input' });
      for (const city of ownedCities) {
        const option = el('option', { text: city.name });
        option.value = String(city.id);
        option.disabled = !canMoveGreatWorkToCity(state, civ, work.id, city.id);
        if (city.id === work.cityId) option.selected = true;
        select.append(option);
      }
      const row = el('div', { className: 'gp-recruited-row' },
        el('div', {}, el('strong', { text: `${work.title ? `${work.title} · ` : ''}${work.type[0].toUpperCase()}${work.type.slice(1)}${work.subtype ? ` (${work.subtype})` : ''} · ${creator}` }),
          el('div', { className: 'small muted', text: `Located in ${location}` })),
        select,
        button('Move', 'btn btn-sm', () => {
          if (!moveGreatWorkToCity(state, civ, work.id, Number(select.value))) toast('No compatible free Great Work slot in that city.', 'bad');
          app.refresh(); render();
        }, { disabled: !ownedCities.some((city) => canMoveGreatWorkToCity(state, civ, work.id, city.id)) }),
      );
      worksPanel.append(row);
    }
    const activation = el('label', { className: 'small muted' },
      document.createTextNode('Great Person activation city '),
    );
    const citySelect = el('select', { className: 'input' });
    for (const city of ownedCities) {
      const option = el('option', { text: city.name });
      option.value = String(city.id);
      if (city.id === activationCityId) option.selected = true;
      citySelect.append(option);
    }
    citySelect.onchange = () => { activationCityId = Number(citySelect.value); };
    activation.append(citySelect);
    m.body.append(
      el('p', { className: 'muted', text: 'Great People are earned with Great Person points from districts and buildings. Recruiting one grants a powerful one-time effect.' }),
      activation,
      grid,
      section('Recruited', recruited),
      section('Great Works', worksPanel),
    );
  };
  render();
}

// ---------------------------------------------------------------------------
// Diplomacy
// ---------------------------------------------------------------------------

function openTradeTableEditor(app: GameApp, targetId: number, initialOffer?: TradeTableOffer): void {
  const state = app.state;
  const human = getCiv(state, state.humanCiv);
  const other = getCiv(state, targetId);
  if (!human || !other) return;
  const deal = modal(`Make Deal · ${civLeader(other)}`, { wide: true });
  const resourceSelect = (sellerId: number): HTMLSelectElement => {
    const select = el('select', { className: 'select' });
    const none = el('option', { text: 'No resource' });
    none.value = '';
    select.append(none);
    for (const item of tradeableResourceOptions(state, sellerId)) {
      const option = el('option', { text: `${item.name} · ${item.available}${item.lumpSum ? ' stockpile' : ' tradable'}` });
      option.value = item.resourceId;
      select.append(option);
    }
    return select;
  };
  const savedHumanResources = initialOffer?.resourcesFromHuman ?? (initialOffer?.resourceFromHuman ? [initialOffer.resourceFromHuman] : []);
  const savedAiResources = initialOffer?.resourcesFromAI ?? (initialOffer?.resourceFromAI ? [initialOffer.resourceFromAI] : []);
  const numberInput = (max: number | undefined, value = 0) => el('input', { className: 'input', attrs: {
    type: 'number', min: '0', ...(max === undefined ? {} : { max: String(Math.floor(max)) }), value: String(value),
  } });
  const stepper = (input: HTMLInputElement) => {
    const wrap = el('div', { className: 'trade-number-control' });
    const adjust = (delta: number) => {
      const max = input.max === '' ? Number.MAX_SAFE_INTEGER : Number(input.max);
      input.value = String(Math.max(Number(input.min) || 0, Math.min(max, (Number(input.value) || 0) + delta)));
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    for (const delta of [-10, -1]) wrap.append(button(String(delta), 'btn btn-sm btn-ghost trade-step', () => adjust(delta), { attrs: { title: `Decrease by ${Math.abs(delta)}` } }));
    wrap.append(input);
    for (const delta of [1, 10]) wrap.append(button(`+${delta}`, 'btn btn-sm btn-ghost trade-step', () => adjust(delta)));
    return wrap;
  };
  type ResourceRow = { select: HTMLSelectElement; amount: HTMLInputElement; element: HTMLElement };
  const humanResources: ResourceRow[] = [];
  const aiResources: ResourceRow[] = [];
  const humanResourceList = el('div', { className: 'trade-resource-list' });
  const aiResourceList = el('div', { className: 'trade-resource-list' });
  const makeResourceRow = (sellerId: number, initial?: TradeResourceOffer): ResourceRow => {
    const select = resourceSelect(sellerId);
    const maxAvailable = (resourceId: string) => tradeableResourceOptions(state, sellerId)
      .find((item) => item.resourceId === resourceId)?.available ?? 0;
    const amount = numberInput(maxAvailable(initial?.resourceId ?? ''), initial?.amount);
    select.value = initial?.resourceId ?? '';
    select.addEventListener('change', () => {
      const available = maxAvailable(select.value);
      amount.max = String(available);
      const current = Math.floor(Number(amount.value) || 0);
      amount.value = available > 0 ? String(Math.max(1, Math.min(available, current || 1))) : '0';
    });
    return { select, amount, element: el('div', { className: 'trade-resource-row' }) };
  };
  const renderResourceRows = (sellerId: number, rows: ResourceRow[], list: HTMLElement) => {
    clear(list);
    rows.forEach((resourceRow, index) => {
      resourceRow.element.replaceChildren(
        el('span', { className: 'small muted', text: `Resource ${index + 1}` }),
        el('label', { className: 'field' }, el('span', { text: 'Type' }), resourceRow.select),
        el('label', { className: 'field' }, el('span', { text: 'Quantity' }), stepper(resourceRow.amount)),
        button('Remove', 'btn btn-sm btn-ghost', () => {
          rows.splice(index, 1);
          renderResourceRows(sellerId, rows, list);
        }),
      );
      list.append(resourceRow.element);
    });
  };
  const addResourceRow = (sellerId: number, rows: ResourceRow[], list: HTMLElement, initial?: TradeResourceOffer) => {
    rows.push(makeResourceRow(sellerId, initial));
    renderResourceRows(sellerId, rows, list);
  };
  for (const item of savedHumanResources) addResourceRow(human.id, humanResources, humanResourceList, item);
  for (const item of savedAiResources) addResourceRow(other.id, aiResources, aiResourceList, item);
  const humanAddResource = button('Add resource', 'btn btn-sm btn-ghost', () => addResourceRow(human.id, humanResources, humanResourceList));
  const aiAddResource = button('Add resource', 'btn btn-sm btn-ghost', () => addResourceRow(other.id, aiResources, aiResourceList));
  const humanGold = numberInput(human.gold, initialOffer?.goldFromHuman);
  const aiGold = numberInput(other.gold, initialOffer?.goldFromAI);
  const humanGpt = numberInput(undefined, initialOffer?.goldPerTurnFromHuman);
  const aiGpt = numberInput(undefined, initialOffer?.goldPerTurnFromAI);
  const priceForHumanLuxury = numberInput(undefined, initialOffer?.resourcePriceFromHuman);
  const priceForAiLuxury = numberInput(undefined, initialOffer?.resourcePriceFromAI);
  const humanBorders = el('input', { attrs: { type: 'checkbox' } });
  const aiBorders = el('input', { attrs: { type: 'checkbox' } });
  humanBorders.checked = !!initialOffer?.humanGrantsOpenBorders;
  aiBorders.checked = !!initialOffer?.aiGrantsOpenBorders;
  const row = (title: string, children: HTMLElement[]) => el('div', { className: 'peace-deal-side' },
    el('strong', { className: 'peace-deal-side-title', text: title }), ...children);
  deal.body.append(
    el('p', { className: 'muted', text: 'Trade Luxury or Strategic resources, immediate Gold, Gold per turn, and Open Borders. Gathering Storm trades Strategic resources as a stockpile lump sum; Base Game and Rise & Fall trade resource access for 30 turns. Bonus resources such as Cattle cannot be traded in Civ VI.' }),
    row('You offer', [
      el('label', { className: 'field' }, el('span', { text: 'Immediate Gold' }), stepper(humanGold)),
      el('label', { className: 'field' }, el('span', { text: 'Gold per turn paid by you' }), stepper(humanGpt)),
      humanResourceList,
      humanAddResource,
      el('label', { className: 'field' }, el('span', { text: 'GPT paid to you per offered copy' }), stepper(priceForHumanLuxury)),
      el('label', { className: 'checkbox-field' }, humanBorders, el('span', { text: 'Grant them Open Borders' })),
    ]),
    row(`${civLeader(other)} offers`, [
      el('label', { className: 'field' }, el('span', { text: 'Immediate Gold' }), stepper(aiGold)),
      el('label', { className: 'field' }, el('span', { text: 'Gold per turn paid to you' }), stepper(aiGpt)),
      aiResourceList,
      aiAddResource,
      el('label', { className: 'field' }, el('span', { text: 'GPT you pay per received copy' }), stepper(priceForAiLuxury)),
      el('label', { className: 'checkbox-field' }, aiBorders, el('span', { text: 'Request their Open Borders' })),
    ]),
    button('Propose Deal', 'btn btn-primary', () => {
      const offer: TradeTableOffer = {
        goldFromHuman: Math.max(0, Math.floor(Number(humanGold.value) || 0)),
        goldFromAI: Math.max(0, Math.floor(Number(aiGold.value) || 0)),
        goldPerTurnFromHuman: Math.max(0, Math.floor(Number(humanGpt.value) || 0)),
        goldPerTurnFromAI: Math.max(0, Math.floor(Number(aiGpt.value) || 0)),
        resourcesFromHuman: humanResources.flatMap(({ select, amount }) => select.value ? [{ resourceId: select.value, amount: Math.max(1, Math.floor(Number(amount.value) || 1)) }] : []),
        resourcesFromAI: aiResources.flatMap(({ select, amount }) => select.value ? [{ resourceId: select.value, amount: Math.max(1, Math.floor(Number(amount.value) || 1)) }] : []),
        resourcePriceFromHuman: Math.max(0, Math.floor(Number(priceForHumanLuxury.value) || 0)),
        resourcePriceFromAI: Math.max(0, Math.floor(Number(priceForAiLuxury.value) || 0)),
        humanGrantsOpenBorders: humanBorders.checked,
        aiGrantsOpenBorders: aiBorders.checked,
      };
      const result = signTradeTableAction(state, other.id, offer);
      if (!result.ok) { toast(result.reason ?? 'Trade proposal rejected.', 'bad'); return; }
      deal.close();
      toast(result.pendingTradeOffer ? `Trade proposal sent to ${civLeader(other)}.` : `Trade deal signed with ${civLeader(other)}.`, 'good');
      app.refresh();
      openDiplomacyPanel(app);
    }),
  );
}

function openPeaceDealEditor(app: GameApp, targetId: number, afterSubmit: () => void): void {
  const state = app.state;
  const human = getCiv(state, state.humanCiv);
  const other = getCiv(state, targetId);
  if (!human || !other || other.isCityState) return;
  const deal = modal(`Negotiate Peace · ${civLeader(other)}`, { wide: true });
  const citySelect = (ownerId: number): HTMLSelectElement => {
    const select = el('select', { className: 'select' });
    const none = el('option', { text: 'No city' });
    none.value = '';
    select.append(none);
    const cities = state.cities.filter((city) => city.owner === ownerId && !city.isCapital &&
      state.cities.filter((candidate) => candidate.owner === ownerId).length > 1);
    for (const city of cities) {
      const option = el('option', { text: `${city.name} · population ${city.pop}` });
      option.value = String(city.id);
      select.append(option);
    }
    return select;
  };
  const humanCity = citySelect(human.id);
  const otherCity = citySelect(other.id);
  const humanGold = el('input', { className: 'input', attrs: { type: 'number', min: '0', max: String(Math.floor(human.gold)), value: '0' } });
  const otherGold = el('input', { className: 'input', attrs: { type: 'number', min: '0', max: String(Math.floor(other.gold)), value: '0' } });
  const goldStepper = (input: HTMLInputElement) => {
    const wrap = el('div', { className: 'trade-number-control' });
    const adjust = (delta: number) => { input.value = String(Math.max(0, Math.min(Number(input.max), (Number(input.value) || 0) + delta))); };
    for (const delta of [-10, -1]) wrap.append(button(String(delta), 'btn btn-sm btn-ghost trade-step', () => adjust(delta)));
    wrap.append(input);
    for (const delta of [1, 10]) wrap.append(button(`+${delta}`, 'btn btn-sm btn-ghost trade-step', () => adjust(delta)));
    return wrap;
  };
  const row = (title: string, city: HTMLSelectElement, gold: HTMLInputElement) => el('div', { className: 'peace-deal-side' },
    el('strong', { className: 'peace-deal-side-title', text: title }),
    el('label', { className: 'field' }, el('span', { text: 'City' }), city),
    el('label', { className: 'field' }, el('span', { text: 'Immediate Gold' }), goldStepper(gold)),
  );
  deal.body.append(
    el('p', { className: 'muted', text: 'Choose one-time Gold and city transfers for both sides. Capitals and each civilization’s last city are excluded. The other leader evaluates the offer; peace is made only if accepted.' }),
    row(`You give to ${civLeader(other)}`, humanCity, humanGold),
    row(`${civLeader(other)} gives to you`, otherCity, otherGold),
    button('Propose Peace Deal', 'btn btn-primary', () => {
      const terms: PeaceDealTerms = {
        fromCivId: human.id,
        toCivId: other.id,
        goldFromOfferer: Math.max(0, Math.floor(Number(humanGold.value) || 0)),
        goldFromRecipient: Math.max(0, Math.floor(Number(otherGold.value) || 0)),
        cityFromOffererId: humanCity.value ? Number(humanCity.value) : undefined,
        cityFromRecipientId: otherCity.value ? Number(otherCity.value) : undefined,
      };
      const result = proposePeaceDealAction(state, other.id, terms);
      if (!result.ok) { toast(result.reason ?? 'Peace deal rejected.', 'bad'); return; }
      deal.close();
      toast(`Peace deal signed with ${civLeader(other)}.`, 'good');
      app.refresh();
      afterSubmit();
    }),
  );
}

export function openDiplomacyPanel(app: GameApp): void {
  const state = app.state;
  const civ = getCiv(state, state.humanCiv);
  if (!civ) return;
  const m = modal('Diplomacy', { wide: true });
  const assignments = new Map<number, number>();
  const render = () => {
    const scroll = m.body.scrollTop;
    const allocated = [...assignments.values()].reduce((sum, count) => sum + count, 0);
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
      const ourVisibility = diplomaticVisibilityLevel(state, civ, other.id);
      const theirVisibility = diplomaticVisibilityLevel(state, other, civ.id);
      const grievance = d.grievanceBalance ?? 0;
      const grievanceLabel = grievance > 0
        ? `You hold ${Math.round(grievance)} grievance${grievance === 1 ? '' : 's'}`
        : grievance < 0
          ? `${Math.round(-grievance)} grievance${grievance === -1 ? '' : 's'} against you`
          : 'No outstanding grievances';
      const war = d.war;
      const checkWar = canDeclareWar(state, civ.id, other.id);
      const checkFormalWar = canDeclareFormalWar(state, civ.id, other.id);
      const checkHolyWar = canDeclareHolyWar(state, civ.id, other.id);
      const checkGoldenAgeWar = canDeclareGoldenAgeWar(state, civ.id, other.id);
      const checkProtectorateWar = canDeclareProtectorateWar(state, civ.id, other.id);
      const checkLiberationWar = canDeclareLiberationWar(state, civ.id, other.id);
      const checkTerritorialExpansionWar = canDeclareTerritorialExpansionWar(state, civ.id, other.id);
      const canPeace = canMakePeace(state, civ.id, other.id);
      const actions = el('div', { className: 'diplo-actions' });
      const firstContact = !war && !d.greeted;
      if (war) {
        if (d.peaceOfferPending) {
          const terms = d.peaceOfferTerms;
          const offerSummary = terms
            ? `Offer: ${terms.goldFromOfferer ?? 0} Gold + ${terms.cityFromOffererId === undefined ? 'no city' : state.cities.find((city) => city.id === terms.cityFromOffererId)?.name ?? 'a city'} from them; you provide ${terms.goldFromRecipient ?? 0} Gold + ${terms.cityFromRecipientId === undefined ? 'no city' : state.cities.find((city) => city.id === terms.cityFromRecipientId)?.name ?? 'a city'}.`
            : 'They offer peace without listed concessions.';
          actions.append(el('span', { className: 'small muted', text: offerSummary }));
          actions.append(button('Accept Peace Deal', 'btn btn-sm btn-primary', () => {
            const r = makePeaceAction(state, other.id);
            if (!r.ok) toast(r.reason ?? 'Could not accept this peace deal.', 'bad');
            app.refresh(); render();
          }, { disabled: !canPeace }));
          actions.append(button('Counteroffer', 'btn btn-sm btn-ghost', () => openPeaceDealEditor(app, other.id, () => openDiplomacyPanel(app))));
          actions.append(button('Reject Offer', 'btn btn-sm btn-ghost', () => {
            const r = rejectPeaceOfferAction(state, other.id);
            if (!r.ok) toast(r.reason ?? 'Cannot reject this peace offer.', 'bad');
            app.refresh(); render();
          }));
        } else {
          actions.append(button('Negotiate Peace', 'btn btn-sm btn-primary', () => openPeaceDealEditor(app, other.id, () => openDiplomacyPanel(app)), { disabled: !canPeace }));
        }
      } else if (firstContact) {
        actions.append(button('👋 Greet', 'btn btn-sm btn-primary', () => {
          const r = greetAction(state, other.id);
          if (!r.ok) toast(r.reason ?? 'Cannot greet.', 'bad');
          else toast(`You greet ${civLeader(other)}.`, 'good');
          app.refresh(); render();
        }));
      } else {
        actions.append(
          button('Declare War', 'btn btn-sm btn-danger', () => {
            confirmDialog(`Declare war on ${civLeader(other)} of ${civName(other)}?`, () => {
              const r = declareWarAction(state, other.id);
              if (!r.ok) toast(r.reason ?? 'Cannot declare war.', 'bad');
              app.refresh(); render();
            }, 'Declare War');
          }, { disabled: !checkWar.ok, title: checkWar.reason ?? 'Declares a Surprise War.' }),
          button('Formal War', 'btn btn-sm btn-danger', () => {
            confirmDialog(`Declare a Formal War on ${civLeader(other)} of ${civName(other)}?`, () => {
              const r = declareWarAction(state, other.id, 'formal');
              if (!r.ok) toast(r.reason ?? 'Cannot declare Formal War.', 'bad');
              app.refresh(); render();
            }, 'Formal War');
          }, { disabled: !checkFormalWar.ok, title: checkFormalWar.reason ?? 'Uses the Formal War Casus Belli.' }),
          ...(civ.civics.includes('diplomaticService') ? [button('Holy War', 'btn btn-sm btn-danger', () => {
            confirmDialog(`Declare a Holy War on ${civLeader(other)} of ${civName(other)}?`, () => {
              const r = declareWarAction(state, other.id, 'holy');
              if (!r.ok) toast(r.reason ?? 'Cannot declare a Holy War.', 'bad');
              app.refresh(); render();
            }, 'Holy War');
          }, { disabled: !checkHolyWar.ok, title: checkHolyWar.reason ?? 'Uses the Holy War Casus Belli.' })] : []),
          button('Golden Age War', 'btn btn-sm btn-danger', () => {
            confirmDialog(`Declare a Golden Age War on ${civLeader(other)} of ${civName(other)}?`, () => {
              const r = declareWarAction(state, other.id, 'goldenAge');
              if (!r.ok) toast(r.reason ?? 'Cannot declare Golden Age War.', 'bad');
              app.refresh(); render();
            }, 'Golden Age War');
          }, { disabled: !checkGoldenAgeWar.ok, title: checkGoldenAgeWar.reason ?? 'Uses the To Arms! Casus Belli; 75% fewer grievances than Formal War.' }),
          button('Protectorate War', 'btn btn-sm btn-danger', () => {
            confirmDialog(`Declare a Protectorate War on ${civLeader(other)} of ${civName(other)} to defend your City-State?`, () => {
              const r = declareWarAction(state, other.id, 'protectorate');
              if (!r.ok) toast(r.reason ?? 'Cannot declare Protectorate War.', 'bad');
              app.refresh(); render();
            }, 'Protectorate War');
          }, { disabled: !checkProtectorateWar.ok, title: checkProtectorateWar.reason ?? 'Uses the Protectorate War Casus Belli.' }),
          ...(civ.civ === 'scotland' && civ.leader === 'Robert the Bruce' ? [button('Liberation War', 'btn btn-sm btn-danger', () => {
            confirmDialog(`Declare a Liberation War on ${civLeader(other)} of ${civName(other)}?`, () => {
              const r = declareWarAction(state, other.id, 'liberation');
              if (!r.ok) toast(r.reason ?? 'Cannot declare a Liberation War.', 'bad');
              app.refresh(); render();
            }, 'Liberation War');
          }, { disabled: !checkLiberationWar.ok, title: checkLiberationWar.reason ?? 'Uses Bannockburn: +100% Production and +2 Movement for 10 turns.' })] : []),
          ...(civ.civics.includes('mobilization') || (civ.civ === 'india' && civ.leaderVariantId === 'chandragupta') ? [button('Territorial Expansion War', 'btn btn-sm btn-danger', () => {
            confirmDialog(`Declare a Territorial Expansion War on ${civLeader(other)} of ${civName(other)}?`, () => {
              const r = declareWarAction(state, other.id, 'territorialExpansion');
              if (!r.ok) toast(r.reason ?? 'Cannot declare a Territorial Expansion War.', 'bad');
              app.refresh(); render();
            }, 'Territorial Expansion War');
          }, { disabled: !checkTerritorialExpansionWar.ok, title: checkTerritorialExpansionWar.reason ??
            (civ.civ === 'india' && civ.leaderVariantId === 'chandragupta'
              ? 'Uses Arthashastra: +2 Movement and +5 Combat Strength for 10 turns.'
              : 'Uses the Territorial Expansion Casus Belli.') })] : []),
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
      if (!war && !other.isCityState && !firstContact) {
        const allianceTypes: AllianceType[] = ['research', 'cultural', 'military', 'religious', 'economic'];
        for (const [type, alliance] of Object.entries(allianceAgreements(d)) as Array<[AllianceType, AllianceAgreement]>) {
          actions.append(el('span', {
            className: alliance.turns > 0 ? 'pill pill-green' : 'pill',
            text: alliance.turns > 0 ? `${type} Alliance · Level ${alliance.level} · ${alliance.turns} turns` : `${type} Alliance expired · Level ${alliance.level}`,
          }));
        }
        for (const type of allianceTypes) {
          const activeWithPartner = hasActiveAlliance(d, type);
          const typeInUse = Object.entries(civ.diplomacy).some(([allyId, agreement]) =>
            Number(allyId) !== other.id && hasActiveAlliance(agreement, type));
          actions.append(button(`${type[0].toUpperCase()}${type.slice(1)} Alliance`, 'btn btn-sm btn-ghost', () => {
            const r = formAllianceAction(state, other.id, type);
            if (!r.ok) toast(r.reason ?? 'Cannot form this Alliance.', 'bad');
            app.refresh(); render();
          }, {
            disabled: activeWithPartner || typeInUse || !d.friendship || !civ.civics.includes('civilService') || !other.civics.includes('civilService'),
            title: typeInUse ? `You already have a ${type} Alliance with another civilization.` : activeWithPartner
              ? `A ${type} Alliance is already active with this civilization.`
              : 'Requires mutual friendship and Civil Service for both civilizations.',
          }));
        }
      }
      if (!war && !firstContact && !other.isCityState) {
        if (d.tradeOfferPending) {
          const offer = d.tradeOfferPending;
          const aiResources = offer.resourcesFromAI ?? (offer.resourceFromAI ? [offer.resourceFromAI] : []);
          const humanResources = offer.resourcesFromHuman ?? (offer.resourceFromHuman ? [offer.resourceFromHuman] : []);
          const offeredResource = aiResources.map((item) => `${item.amount} ${RESOURCE_BY_ID[item.resourceId]?.name ?? item.resourceId}`).join(', ');
          const requestedResource = humanResources.map((item) => `${item.amount} ${RESOURCE_BY_ID[item.resourceId]?.name ?? item.resourceId}`).join(', ');
          actions.append(el('span', { className: 'small muted', text:
            `Trade offer: ${offer.goldFromAI ?? 0} Gold + ${offer.goldPerTurnFromAI ?? 0} GPT from them; ${offer.goldFromHuman ?? 0} Gold + ${offer.goldPerTurnFromHuman ?? 0} GPT from you${offeredResource ? `; ${offeredResource}` : ''}${requestedResource ? `; ${requestedResource}` : ''}${offer.aiGrantsOpenBorders ? '; they grant Open Borders' : ''}${offer.humanGrantsOpenBorders ? '; you grant Open Borders' : ''}.` }));
          actions.append(button('Accept Deal', 'btn btn-sm btn-primary', () => {
            const result = acceptTradeOfferAction(state, other.id);
            if (!result.ok) toast(result.reason ?? 'Could not accept the trade offer.', 'bad');
            app.refresh(); render();
          }));
          actions.append(button('Reject', 'btn btn-sm btn-ghost', () => {
            const result = rejectTradeOfferAction(state, other.id);
            if (!result.ok) toast(result.reason ?? 'Could not reject the trade offer.', 'bad');
            app.refresh(); render();
          }));
          actions.append(button('Counteroffer', 'btn btn-sm btn-ghost', () => openTradeTableEditor(app, other.id, offer)));
        } else {
          actions.append(button('Make Deal', 'btn btn-sm btn-primary', () => openTradeTableEditor(app, other.id)));
        }
      }
      majorList.append(el('div', { className: `diplo-card ${war ? 'at-war' : ''}` },
        el('div', { className: 'diplo-head' },
          civDot(other, 14),
          el('div', { className: 'diplo-name' },
            el('strong', { text: `${civLeader(other)} of ${civName(other)}` }),
            el('div', { className: 'small muted', text: `${civAbilityForRuleset(other.civ, state.ruleset ?? 'gatheringStorm').name} · ${status} · Visibility ${diplomaticVisibilityName(ourVisibility)} (${ourVisibility}) vs ${diplomaticVisibilityName(theirVisibility)} (${theirVisibility}) · attitude ${Math.round(d.attitude)} · ${grievanceLabel}` }),
          ),
          war ? el('span', { className: 'pill pill-red', text: 'AT WAR' }) : d.friendship ? el('span', { className: 'pill pill-green', text: 'FRIENDS' }) : el('span', { className: 'pill', text: attitudeLabel(d.attitude).toUpperCase() }),
        ),
        el('div', { className: 'small muted', text: civAbilityForRuleset(other.civ, state.ruleset ?? 'gatheringStorm').desc }),
        civLeaderAbility(other) ? el('div', { className: 'small muted', text: `${civLeaderAbility(other)!.name}: ${civLeaderAbility(other)!.desc}` }) : null,
        actions,
      ));
    }

    const csList = el('div', { className: 'diplo-list' });
    for (const cs of cityStates) {
      const d = civ.diplomacy[cs.id];
      const def = CITY_STATE_BY_ID[cs.civ];
      const envoys = civ.envoysSent[cs.id] ?? 0;
      const effectiveEnvoys = effectiveEnvoyCount(state, civ.id, cs.id);
      const staged = assignments.get(cs.id) ?? 0;
      const preview = staged ? previewEnvoyAssignment(state, civ.id, cs.id, staged) : undefined;
      const next = previewEnvoyAssignment(state, civ.id, cs.id, staged + 1);
      const projected = effectiveEnvoyCount(state, civ.id, cs.id, preview?.total);
      const rivalLead = state.civs.reduce((highest, other) => other.alive && !other.isCityState && other.id !== civ.id
        ? Math.max(highest, effectiveEnvoyCount(state, other.id, cs.id)) : highest, 0);
      const neededForSuzerain = Math.max(3, rivalLead + 1);
      const name = def?.name ?? cs.civ;
      const adjust = (count: number) => {
        if (count > 0) assignments.set(cs.id, count);
        else assignments.delete(cs.id);
        render();
        m.body.querySelector<HTMLButtonElement>(`[data-envoy-control="${cs.id}:${count > staged ? 'add' : 'remove'}"]`)?.focus({ preventScroll: true });
      };
      const quest = d?.cityStateQuest;
      const targetName = quest?.target
        ? quest.type === 'triggerTechBoost' ? TECH_BY_ID[quest.target]?.name ?? quest.target
          : quest.type === 'triggerCivicBoost' ? CIVIC_BY_ID[quest.target]?.name ?? quest.target
            : quest.type === 'trainUnit' ? UNIT_BY_ID[quest.target]?.name ?? quest.target
              : quest.type === 'constructDistrict' ? DISTRICT_BY_ID[quest.target as keyof typeof DISTRICT_BY_ID]?.name ?? quest.target
                : quest.type === 'recruitGreatPerson' ? quest.target.charAt(0).toUpperCase() + quest.target.slice(1)
                  : quest.type === 'clearBarbarianCamp' ? undefined
                    : quest.target
        : undefined;
      const questTitle = quest ? ({
        clearBarbarianCamp: 'Destroy a Barbarian Outpost within 5 tiles',
        sendTradeRoute: 'Send a Trade Route here',
        triggerTechBoost: `Trigger a Eureka${targetName ? ` for ${targetName}` : ''}`,
        triggerCivicBoost: `Trigger an Inspiration${targetName ? ` for ${targetName}` : ''}`,
        trainUnit: `Train ${targetName ?? 'the requested military unit'}`,
        constructDistrict: `Construct ${targetName ?? 'the requested district'}`,
        recruitGreatPerson: `Recruit a ${targetName ?? 'Great Person'}`,
        convertCityStateReligion: 'Convert this City-State to your Religion',
      }[quest.type]) : null;
      const suzerain = getSuzerain(state, cs.id);
      const isSuzerain = suzerain === civ.id;
      const levyCheck = canLevyCityState(state, civ.id, cs.id);
      const levyCost = cityStateLevyCost(state, cs.id, civ.id);
      csList.append(el('div', { className: 'diplo-card cs-card' },
        el('div', { className: 'diplo-head' },
          civDot(cs, 12),
          el('div', { className: 'diplo-name' },
            el('strong', { text: def?.name ?? cs.civ }),
            el('div', { className: 'small muted', text: `${def?.type ?? 'city-state'} · ${effectiveEnvoys} envoys${effectiveEnvoys !== envoys ? ` (${envoys} sent; Amani counts as 2)` : ''} · ${isSuzerain ? 'You are Suzerain' : suzerain !== null ? `Suzerain: ${civLeader(state.civs[suzerain])}` : 'No Suzerain'}` }),
          ),
          d?.war ? el('span', { className: 'pill pill-red', text: 'WAR' }) : null,
        ),
        el('div', { className: 'envoy-tiers' }, ...([1, 3, 6] as const).map((tier) =>
          el('div', { className: `envoy-tier ${effectiveEnvoys >= tier && !d?.war ? 'earned' : projected >= tier && staged && !d?.war ? 'projected' : ''}` },
            el('strong', { text: `${tier} Envoy${tier === 1 ? '' : 's'}` }),
            el('span', { text: def?.[`bonus${tier}`] ?? '' }),
          ),
        )),
        def?.suzerainBonus ? el('div', { className: 'small muted', text: `Suzerain · ${def.suzerainBonus}` }) : null,
        staged > 0 && preview?.ok ? el('div', { className: 'small', text: projected >= neededForSuzerain
          ? 'Projected Suzerain' : `${projected}/${neededForSuzerain} Envoys for Suzerain` }) : null,
        questTitle ? el('div', { className: `small ${quest?.completed ? 'text-success' : 'muted'}`, text: `Quest: ${questTitle}${quest?.completed ? ' — complete (+1 Envoy)' : quest?.failed ? ' — failed; refreshes next World Era' : ''}` }) : null,
        el('div', { className: 'diplo-actions' },
          civ.envoys > 0 ? el('div', { className: 'envoy-adjust' },
            button('−', 'btn btn-sm', () => adjust(staged - 1), {
              disabled: staged === 0, dataset: { envoyControl: `${cs.id}:remove` }, attrs: { 'aria-label': `Remove Envoy from ${name} allocation` },
            }),
            el('span', { className: 'small', text: staged ? `${effectiveEnvoys} → ${projected}` : String(effectiveEnvoys) }),
            button('+', 'btn btn-sm', () => adjust(staged + 1), {
              disabled: !next.ok || allocated >= civ.envoys, title: next.reason,
              dataset: { envoyControl: `${cs.id}:add` }, attrs: { 'aria-label': `Allocate Envoy to ${name}` },
            }),
          ) : el('span', { className: 'small muted', text: 'No unassigned Envoys' }),
          button(`Levy Army (${levyCost} 🪙)`, 'btn btn-sm btn-gold', () => {
            const r = levyCityStateAction(state, cs.id);
            if (!r.ok) toast(r.reason ?? 'Cannot levy this army.', 'bad');
            else toast(`Levy paid ${levyCost} Gold. The City-State army is under your control for 30 turns.`, 'good');
            app.refresh(); render();
          }, { disabled: !levyCheck.ok, title: levyCheck.reason ?? '' }),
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

    const spyList = el('div', { className: 'diplo-list' });
    const spies = civ.spies ?? [];
    if (spies.length === 0) {
      spyList.append(el('div', { className: 'empty-state', text: 'No Spies recruited. Spies unlock at Diplomatic Service.' }));
    }
    for (const spy of spies) {
      const stationedCity = spy.cityId === null ? undefined : state.cities.find((city) => city.id === spy.cityId);
      const destinationCities = state.cities.filter((city) => {
        if (city.id === spy.cityId) return false;
        if (!civ.explored[tileKey(city.q, city.r)]) return false;
        if (city.owner === civ.id) return true;
        const owner = state.civs.find((entry) => entry.id === city.owner);
        return !!owner?.alive && !civ.isCityState && !!civ.diplomacy[city.owner]?.met &&
          (!owner.isCityState || gameHasExpansion(state, 'riseAndFall') && suzerainOf(state, owner.id) !== civ.id) &&
          !Object.values(civ.diplomacy[city.owner]?.alliances ?? {}).some((alliance) => alliance.turns > 0) &&
          !(civ.diplomacy[city.owner]?.allianceTurns ?? 0);
      });
      const currentStatus = spy.status === 'traveling'
        ? `Traveling · ${spy.turnsRemaining ?? 0} turn${spy.turnsRemaining === 1 ? '' : 's'} left`
        : spy.status === 'operating'
          ? `${spy.mission === 'gainSources' ? 'Gain Sources' : spy.mission === 'listeningPost' ? 'Listening Post' : spy.mission === 'siphonFunds' ? 'Siphon Funds' : spy.mission === 'stealTechBoost' ? `Steal Tech Boost · ${TECH_BY_ID[spy.missionTechId ?? '']?.name ?? 'target selected'}` : spy.mission === 'greatWorkHeist' ? `Great Work Heist · ${state.greatWorks?.find((work) => work.id === spy.missionGreatWorkId)?.title ?? 'target selected'}` : spy.mission === 'recruitPartisans' ? 'Recruit Partisans' : spy.mission === 'disruptRocketry' ? 'Disrupt Rocketry' : spy.mission === 'fomentUnrest' ? 'Foment Unrest' : spy.mission === 'neutralizeGovernor' ? 'Neutralize Governor' : spy.mission === 'fabricateScandal' ? 'Fabricate Scandal' : spy.mission === 'breachDam' ? 'Breach Dam' : 'Sabotage Production'} · ${spy.turnsRemaining ?? 0} turn${spy.turnsRemaining === 1 ? '' : 's'} left`
          : spy.status === 'counterspy'
            ? `Counterspy · ${DISTRICT_BY_ID[spy.targetDistrict ?? 'cityCenter']?.name ?? 'District'} · ${spy.turnsRemaining ?? 0} turn${spy.turnsRemaining === 1 ? '' : 's'} left`
          : stationedCity ? `Established in ${stationedCity.name}` : 'Awaiting assignment';
      const actions = el('div', { className: 'diplo-actions' });
      if (spy.status === 'idle' || spy.status === 'counterspy') {
        const select = el('select', { className: 'select' });
        for (const city of destinationCities) {
          const owner = state.civs.find((entry) => entry.id === city.owner);
          const option = el('option', {
            text: `${city.name} — ${owner ? civName(owner) : 'Unknown'}`,
            attrs: { value: city.id },
          });
          select.append(option);
        }
        actions.append(select, button('Send Spy (3-turn base travel)', 'btn btn-sm btn-primary', () => {
          const selected = Number(select.value);
          const result = sendSpyToCity(state, civ.id, spy.id, selected);
          if (!result.ok) toast(result.reason ?? 'Cannot send Spy.', 'bad');
          app.refresh(); render();
        }, { disabled: destinationCities.length === 0 }));
        if (stationedCity && stationedCity.owner !== civ.id) {
          const gainSourcesBlocker = spyMissionBlocker(state, civ.id, spy.id, stationedCity.id, 'gainSources');
          const listeningPostBlocker = spyMissionBlocker(state, civ.id, spy.id, stationedCity.id, 'listeningPost');
          const siphonFundsBlocker = spyMissionBlocker(state, civ.id, spy.id, stationedCity.id, 'siphonFunds');
          const stealTechBoostBlocker = spyMissionBlocker(state, civ.id, spy.id, stationedCity.id, 'stealTechBoost');
          const greatWorkHeistBlocker = spyMissionBlocker(state, civ.id, spy.id, stationedCity.id, 'greatWorkHeist');
          const sabotageProductionBlocker = spyMissionBlocker(state, civ.id, spy.id, stationedCity.id, 'sabotageProduction');
          const recruitPartisansBlocker = spyMissionBlocker(state, civ.id, spy.id, stationedCity.id, 'recruitPartisans');
          const disruptRocketryBlocker = spyMissionBlocker(state, civ.id, spy.id, stationedCity.id, 'disruptRocketry');
          const fomentUnrestBlocker = spyMissionBlocker(state, civ.id, spy.id, stationedCity.id, 'fomentUnrest');
          const neutralizeGovernorBlocker = spyMissionBlocker(state, civ.id, spy.id, stationedCity.id, 'neutralizeGovernor');
          const fabricateScandalBlocker = spyMissionBlocker(state, civ.id, spy.id, stationedCity.id, 'fabricateScandal');
          const breachDamBlocker = spyMissionBlocker(state, civ.id, spy.id, stationedCity.id, 'breachDam');
          actions.append(
          button(`Gain Sources (${spyMissionDuration(state, spy)} turns)`, 'btn btn-sm btn-ghost', () => {
              const result = startSpyMission(state, civ.id, spy.id, 'gainSources');
              if (!result.ok) toast(result.reason ?? 'Cannot start mission.', 'bad');
              app.refresh(); render();
            }, { disabled: !!gainSourcesBlocker, title: gainSourcesBlocker ?? undefined }),
          button(`Listening Post (${spyMissionDuration(state, spy)} turns)`, 'btn btn-sm btn-ghost', () => {
              const result = startSpyMission(state, civ.id, spy.id, 'listeningPost');
              if (!result.ok) toast(result.reason ?? 'Cannot start mission.', 'bad');
              app.refresh(); render();
            }, { disabled: !!listeningPostBlocker, title: listeningPostBlocker ?? undefined }),
          button(`Siphon Funds (${spyMissionDuration(state, spy, true)} turns)`, 'btn btn-sm btn-ghost', () => {
              const result = startSpyMission(state, civ.id, spy.id, 'siphonFunds');
              if (!result.ok) toast(result.reason ?? 'Cannot start mission.', 'bad');
              app.refresh(); render();
            }, { disabled: !!siphonFundsBlocker, title: siphonFundsBlocker ?? undefined }),
          button(`Steal Tech Boost (${spyMissionDuration(state, spy, true)} turns)`, 'btn btn-sm btn-ghost', () => {
              const result = startSpyMission(state, civ.id, spy.id, 'stealTechBoost');
              if (!result.ok) toast(result.reason ?? 'Cannot start mission.', 'bad');
              app.refresh(); render();
            }, { disabled: !!stealTechBoostBlocker, title: stealTechBoostBlocker ?? undefined }),
          button(`Great Work Heist (${spyMissionDuration(state, spy, true)} turns)`, 'btn btn-sm btn-ghost', () => {
              const result = startSpyMission(state, civ.id, spy.id, 'greatWorkHeist');
              if (!result.ok) toast(result.reason ?? 'Cannot start mission.', 'bad');
              app.refresh(); render();
            }, { disabled: !!greatWorkHeistBlocker, title: greatWorkHeistBlocker ?? undefined }),
          button(`Sabotage Production (${spyMissionDuration(state, spy, true)} turns)`, 'btn btn-sm btn-ghost', () => {
              const result = startSpyMission(state, civ.id, spy.id, 'sabotageProduction');
              if (!result.ok) toast(result.reason ?? 'Cannot start mission.', 'bad');
              app.refresh(); render();
            }, { disabled: !!sabotageProductionBlocker, title: sabotageProductionBlocker ?? undefined }),
          button(`Recruit Partisans (${spyMissionDuration(state, spy, true)} turns)`, 'btn btn-sm btn-ghost', () => {
              const result = startSpyMission(state, civ.id, spy.id, 'recruitPartisans');
              if (!result.ok) toast(result.reason ?? 'Cannot start mission.', 'bad');
              app.refresh(); render();
            }, { disabled: !!recruitPartisansBlocker, title: recruitPartisansBlocker ?? undefined }),
          button(`Disrupt Rocketry (${spyMissionDuration(state, spy, true, 'disruptRocketry')} turns)`, 'btn btn-sm btn-ghost', () => {
              const result = startSpyMission(state, civ.id, spy.id, 'disruptRocketry');
              if (!result.ok) toast(result.reason ?? 'Cannot start mission.', 'bad');
              app.refresh(); render();
            }, { disabled: !!disruptRocketryBlocker, title: disruptRocketryBlocker ?? undefined }),
          ...(gameHasExpansion(state, 'riseAndFall') ? [button(`Foment Unrest (${spyMissionDuration(state, spy, true, 'fomentUnrest')} turns)`, 'btn btn-sm btn-ghost', () => {
              const result = startSpyMission(state, civ.id, spy.id, 'fomentUnrest');
              if (!result.ok) toast(result.reason ?? 'Cannot start mission.', 'bad');
              app.refresh(); render();
            }, { disabled: !!fomentUnrestBlocker, title: fomentUnrestBlocker ?? undefined })] : []),
          ...(gameHasExpansion(state, 'riseAndFall') ? [button(`Neutralize Governor (${spyMissionDuration(state, spy, true, 'neutralizeGovernor')} turns)`, 'btn btn-sm btn-ghost', () => {
              const result = startSpyMission(state, civ.id, spy.id, 'neutralizeGovernor');
              if (!result.ok) toast(result.reason ?? 'Cannot start mission.', 'bad');
              app.refresh(); render();
            }, { disabled: !!neutralizeGovernorBlocker, title: neutralizeGovernorBlocker ?? undefined })] : []),
          ...(gameHasExpansion(state, 'riseAndFall') && state.civs.find((entry) => entry.id === stationedCity.owner)?.isCityState ? [button(`Fabricate Scandal (${spyMissionDuration(state, spy, true, 'fabricateScandal')} turns)`, 'btn btn-sm btn-ghost', () => {
              const result = startSpyMission(state, civ.id, spy.id, 'fabricateScandal');
              if (!result.ok) toast(result.reason ?? 'Cannot start mission.', 'bad');
              app.refresh(); render();
            }, { disabled: !!fabricateScandalBlocker, title: fabricateScandalBlocker ?? undefined })] : []),
          ...(gameHasExpansion(state, 'gatheringStorm') && !!cityDistricts(state, stationedCity).some(({ type, tile }) => type === 'dam' && !tile.district?.pillaged) ? [button(`Breach Dam (${spyMissionDuration(state, spy, true, 'breachDam')} turns)`, 'btn btn-sm btn-ghost', () => {
              const result = startSpyMission(state, civ.id, spy.id, 'breachDam');
              if (!result.ok) toast(result.reason ?? 'Cannot start mission.', 'bad');
              app.refresh(); render();
            }, { disabled: !!breachDamBlocker, title: breachDamBlocker ?? undefined })] : []),
          );
        }
        if (stationedCity && stationedCity.owner === civ.id) {
          const center = getTile(state, stationedCity.q, stationedCity.r);
          const protectionTargets = [
            ...(center ? [{ type: 'cityCenter' as DistrictType, tile: center }] : []),
            ...cityDistricts(state, stationedCity),
          ];
          const targetSelect = el('select', { className: 'select' });
          for (const target of protectionTargets) {
            const name = DISTRICT_BY_ID[target.type]?.name ?? 'City Center';
            targetSelect.append(el('option', {
              text: `${name} (${target.tile.q}, ${target.tile.r})`,
              attrs: { value: `${target.tile.q},${target.tile.r}` },
            }));
          }
          actions.append(targetSelect, button(`Counterspy (${spyMissionDuration(state, spy, false, 'counterspy')} turns)`, 'btn btn-sm btn-ghost', () => {
            const [q, r] = targetSelect.value.split(',').map(Number);
            const result = startCounterspy(state, civ.id, spy.id, q, r);
            if (!result.ok) toast(result.reason ?? 'Cannot assign Counterspy.', 'bad');
            app.refresh(); render();
          }, { disabled: protectionTargets.length === 0 }));
        }
      }
      if (spy.status === 'idle' && spy.promotionChoices?.length) {
        actions.append(el('span', { className: 'small muted', text: 'Choose a free Spy promotion:' }));
        for (const promotionId of spy.promotionChoices) {
          const promotion = SPY_PROMOTION_BY_ID[promotionId];
          if (!promotion) continue;
          actions.append(button(`Promote: ${promotion.name}`, 'btn btn-sm btn-primary', () => {
            if (!selectSpyPromotion(state, civ, spy.id, promotionId)) toast('That Spy promotion is no longer available.', 'bad');
            app.refresh(); render();
          }, { title: promotion.desc }));
        }
      }
      spyList.append(el('div', { className: 'diplo-card' },
        el('div', { className: 'diplo-head' },
          el('div', { className: 'option-icon', text: '🕵️' }),
          el('div', { className: 'diplo-name' },
            el('strong', { text: `Spy ${spy.id} · ${spyRankName(spyOperationalLevel(civ, spy))}` }),
            el('div', { className: 'small muted', text: currentStatus }),
          ),
        ),
        actions,
      ));
    }

    const congressProposal = state.worldCongressNobelProposal;
    if (congressProposal && !congressProposal.votes[civ.id]) {
      const favorInput = el('input', { className: 'input' });
      favorInput.type = 'number';
      favorInput.min = '0';
      favorInput.max = String(Math.floor(civ.diplomaticFavor));
      favorInput.value = '0';
      const castVote = (approve: boolean) => {
        const favor = Number(favorInput.value);
        const result = castNobelCompetitionVoteAction(state, approve, favor);
        if (!result.ok) toast(result.reason ?? 'Could not cast the vote.', 'bad');
        else toast('World Congress vote recorded.', 'good');
        app.refresh(); render();
      };
      m.body.append(section('World Congress', el('div', { className: 'diplo-card' },
        el('div', { className: 'diplo-head' },
          el('div', { className: 'option-icon', text: '🏛️' }),
          el('div', { className: 'diplo-name' },
            el('strong', { text: `Proposal · ${nobelCompetitionName(congressProposal.type)}` }),
            el('div', { className: 'small muted', text: 'Vote to approve the 30-turn competition. Each Diplomatic Favor spent adds one vote.' }),
          ),
        ),
        el('div', { className: 'diplo-actions' },
          el('label', { className: 'small muted', text: `Favor to spend (available: ${Math.floor(civ.diplomaticFavor)})` }),
          favorInput,
          button('Approve', 'btn btn-sm btn-primary', () => castVote(true)),
          button('Reject', 'btn btn-sm btn-ghost', () => castVote(false)),
        ),
      )));
    } else if (state.activeNobelCompetition) {
      const active = state.activeNobelCompetition;
      const standings = state.civs.filter((other) => other.alive && !other.isCityState)
        .sort((a, b) => (active.scores[b.id] ?? 0) - (active.scores[a.id] ?? 0));
      const maxScore = Math.max(1, ...standings.map((other) => active.scores[other.id] ?? 0));
      m.body.append(section('World Congress', el('div', { className: 'diplo-card' },
        el('strong', { text: `Active · ${nobelCompetitionName(active.type)}` }),
        el('div', { className: 'small muted', text: `${Math.max(0, active.endsTurn - state.turn)} turns remaining · Your score: ${active.scores[civ.id] ?? 0}` }),
        ...standings.map((other, index) => progressLine(active.scores[other.id] ?? 0, maxScore,
          `${index + 1}. ${civName(other)} · ${active.scores[other.id] ?? 0}`, other.color)),
      )));
    }
    if (civ.envoys > 0) m.body.append(
      el('div', { className: 'envoy-confirm' },
        el('span', { text: `${civ.envoys - allocated} in reserve${allocated ? ` · ${allocated} allocated` : ''}` }),
        button(allocated ? `Confirm ${allocated} Envoy${allocated === 1 ? '' : 's'}` : 'Confirm Envoys', 'btn btn-sm btn-primary', () => {
          const result = confirmEnvoyAssignmentsAction(state, assignments);
          if (!result.ok) toast(result.reason ?? 'Cannot send Envoys.', 'bad');
          else { assignments.clear(); app.refresh(); }
          render();
        }, { disabled: allocated === 0 }),
      ),
    );
    m.body.append(
      section(`City-States (${cityStates.length})`, csList),
      section(`Known Civilizations (${known.length})`, majorList),
      section(`Espionage (${spies.length}/${spyCapacity(civ)} Spies)`, spyList),
    );
    m.body.scrollTop = scroll;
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
    const rowsData = ([
      { key: 'domination', label: 'Domination', iconText: '⚔️', desc: 'Capture every original capital.', color: '#e46b5f' },
      { key: 'science', label: 'Science', iconText: '🚀', desc: 'Launch a satellite, land on the Moon and colonize Mars.', color: '#63c6e8' },
      { key: 'culture', label: 'Culture', iconText: '🎭', desc: 'Attract enough tourists from every civilization.', color: '#c98ce8' },
      { key: 'religion', label: 'Religion', iconText: '🕊️', desc: 'Convert 60% of the world’s cities to your religion.', color: '#f0e6c8' },
      { key: 'diplomatic', label: 'Diplomatic', iconText: '🕊️', desc: `${civ.diplomaticVictoryPoints} / 20 Diplomatic Victory Points. Scored Competitions are partly modeled; World Congress resolutions and Emergencies are not yet implemented.`, color: '#76c7a3' },
    ] satisfies { key: keyof typeof p; label: string; iconText: string; desc: string; color: string }[])
      .filter((row) => row.key !== 'diplomatic' || gameHasExpansion(state, 'gatheringStorm'));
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
      el('p', { className: 'muted small center', text: 'CcivSau · GPL-3.0-or-later · Saves are stored locally in your browser.' }),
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
