import type { Civ, CivicDef, Era, GameState, TechDef } from '../game/types';
import { ERAS } from '../game/types';
import { TECHS } from '../game/data/techs';
import { CIVICS } from '../game/data/civics';
import { UNITS } from '../game/data/units';
import { BUILDINGS } from '../game/data/buildings';
import { DISTRICTS } from '../game/data/districts';
import { WONDERS } from '../game/data/wonders';
import { PROJECTS } from '../game/data/projects';
import { IMPROVEMENTS, RESOURCES } from '../game/data/terrain';
import { GOVERNMENTS, POLICIES } from '../game/data/governments';
import {
  availableCivics, availableTechs, civicCost, CIVIC_ENVOY_REWARDS, selectableCivics, selectableTechs,
  STANDARD_FUTURE_TECH_PREREQUISITES, civicRoute, techCost, techRoute,
} from '../game/research';
import { contentPackIncludes, gameHasExpansion, improvementRequiredCivic, improvementRequiredTech, resourceRevealTech, rulesetIncludes } from '../game/ruleset';
import { setCivicAction, setResearchAction } from '../game/actions';
import { civYields } from '../game/yields';
import { allianceAgreement } from '../game/alliances';
import { getCiv } from '../game/map';
import type { GameApp } from './app';
import { button, el, fmt, modal, progressLine, toast } from './dom';
import { ERA_ICON, eraLabel } from './icons';

type Track = 'tech' | 'civic';
type ResearchNode = (TechDef | CivicDef) & { boostText?: string };
type Position = { x: number; y: number; lane: number };
const CARD_WIDTH = 158;
const CARD_HEIGHT = 52;
const COLUMN_STEP = 210;
const ROW_STEP = 68;
const TOP = 39;
const MAX_TREE_LANES = 4;
const NS = 'http://www.w3.org/2000/svg';

function layoutTree(nodes: ResearchNode[]) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const depths = new Map<string, number>();
  const depth = (node: ResearchNode, visiting = new Set<string>()): number => {
    const cached = depths.get(node.id);
    if (cached !== undefined) return cached;
    if (visiting.has(node.id)) return 0;
    visiting.add(node.id);
    let result = 0;
    for (const id of node.prereqs) {
      const parent = byId.get(id);
      if (parent?.era === node.era) result = Math.max(result, depth(parent, visiting) + 1);
    }
    visiting.delete(node.id);
    depths.set(node.id, result);
    return result;
  };
  const groups = ERAS.flatMap((era) => {
    const columns: ResearchNode[][] = [];
    for (const node of nodes.filter((entry) => entry.era === era)) {
      (columns[depth(node)] ??= []).push(node);
    }
    return columns.length ? [{ era, columns }] : [];
  });
  const positions = new Map<string, Position>();
  const headings: { era: Era; x: number; y: number; width: number }[] = [];
  let y = TOP;
  const width = (MAX_TREE_LANES - 1) * COLUMN_STEP + CARD_WIDTH + 16;
  for (const { era, columns } of groups) {
    const groupTop = y;
    headings.push({ era, x: 8, y: groupTop, width: width - 8 });
    // Each prerequisite level runs downward. Parallel branches use up to four
    // lanes and overflow into additional rows to keep the graph scrollable.
    const localPositions = new Map<string, Position>();
    const getParentLane = (id: string) => localPositions.get(id)?.lane ?? positions.get(id)?.lane;
    let row = 0;
    for (const column of columns) {
      const preferred = column.map((node, index) => {
        const parents = node.prereqs.flatMap((id) => getParentLane(id) ?? []);
        return { node, lane: parents.length ? parents.reduce((sum, lane) => sum + lane, 0) / parents.length : index };
      }).sort((a, b) => a.lane - b.lane);
      for (let offset = 0; offset < preferred.length; offset += MAX_TREE_LANES) {
        const rowNodes = preferred.slice(offset, offset + MAX_TREE_LANES);
        const available = new Set(Array.from({ length: MAX_TREE_LANES }, (_, lane) => lane));
        for (const { node, lane: preferredLane } of rowNodes) {
          const lane = [...available].reduce((best, current) =>
            Math.abs(current - preferredLane) < Math.abs(best - preferredLane) ? current : best);
          available.delete(lane);
          const position = { x: 8 + lane * COLUMN_STEP, y: groupTop + 24 + row * ROW_STEP, lane };
          positions.set(node.id, position);
          localPositions.set(node.id, position);
        }
        row += 1;
      }
    }
    y += Math.max(ROW_STEP * 2, row * ROW_STEP + 18);
  }
  return { positions, headings, width, height: y + 8 };
}

function unlockList(state: GameState, civ: Civ, track: Track, id: string): HTMLElement[] {
  const rows: HTMLElement[] = [];
  const add = (label: string, names: string[]) => {
    if (names.length) rows.push(el('div', { className: 'research-unlock-row' },
      el('strong', { text: label }), el('div', { text: names.join(' · ') }),
    ));
  };
  const content = <T extends {
    id: string; name: string; tech?: string; civic?: string; uniqueTo?: string; replaces?: string;
    requiresRuleset?: Parameters<typeof rulesetIncludes>[1]; requiresContentPack?: Parameters<typeof contentPackIncludes>[1];
  }>(definitions: T[], matches: (entry: T) => boolean = (entry) => entry[track] === id): string[] => {
    const eligible = definitions.filter((entry) =>
      (!entry.uniqueTo || entry.uniqueTo === civ.civ) && rulesetIncludes(state, entry.requiresRuleset) &&
      contentPackIncludes(state, entry.requiresContentPack));
    const replacements = new Set(eligible.flatMap((entry) => entry.uniqueTo && entry.replaces ? [entry.replaces] : []));
    return eligible.filter((entry) => !replacements.has(entry.id) && matches(entry)).map((entry) => entry.name);
  };
  add('Units', content(UNITS));
  add('Districts', content(DISTRICTS));
  add('Buildings', content(BUILDINGS));
  add('Wonders', content(WONDERS));
  add('Improvements', content(IMPROVEMENTS, (entry) =>
    (track === 'tech' ? improvementRequiredTech(state, entry) : improvementRequiredCivic(state, entry)) === id));
  add('Projects', content(PROJECTS));
  if (track === 'tech') {
    add('Reveals resources', content(RESOURCES, (entry) => resourceRevealTech(state, entry) === id));
    add('Allows harvesting', content(RESOURCES, (entry) => entry.harvestTech === id));
  } else {
    add('Governments', GOVERNMENTS.filter((entry) => entry.civic === id && rulesetIncludes(state, entry.requiresRuleset)).map((entry) => entry.name));
    add('Policies', POLICIES.filter((entry) => entry.civic === id && rulesetIncludes(state, entry.requiresRuleset) &&
      !entry.darkAgeOnly && !entry.legacyGovernment).map((entry) => entry.name));
  }

  const storm = gameHasExpansion(state, 'gatheringStorm');
  const effects: Record<string, string[]> = track === 'tech' ? {
    pottery: civ.civ === 'cree' ? ['The Cree receive a Trader and +1 trade route capacity.'] : [],
    mining: ['Builders can clear Woods.'],
    irrigation: ['Builders can clear Marsh.'],
    bronzeWorking: ['Builders can clear Rainforest.'],
    sailing: ['Builders can embark to enter coastal water.'],
    celestialNavigation: ['Traders can embark.'],
    shipbuilding: ['Land units can embark.', ...(civ.civ === 'norway' ? ['Norwegian units can enter ocean tiles.'] : [])],
    cartography: ['Units can enter ocean tiles.'],
    castles: civ.civ === 'france' && civ.leader === 'Catherine de Medici' && civ.leaderVariantId !== 'catherineMagnificence'
      ? ['Catherine receives a free Spy and +1 Spy capacity.'] : [],
    apprenticeship: ['Mines gain +1 Production.'],
    printing: ['Great Works of Writing gain +2 Tourism.', '+1 Diplomatic Visibility with civilizations you have met.'],
    industrialization: ['Mines gain +1 Production.'],
    replaceableParts: ['Farms gain +1 Food per adjacent Farm.'],
    steel: ['Cities and Encampments gain Urban Defenses.', 'Lumber Mills gain +1 Production.'],
    computers: ['+1 Spy capacity.', `+${storm ? 25 : 100}% Tourism pressure.`],
    smartMaterials: ['Mines gain +1 Production.'],
  } : {
    foreignTrade: ['+1 trade route capacity.'],
    earlyEmpire: ['Enables Open Borders agreements and closes your borders by default.'],
    defensiveTactics: ['Enables Protectorate War when a rival attacks a city-state you lead.'],
    civilService: ['Declared friends who both know this civic can form an alliance.'],
    feudalism: ['Farms gain +1 Food for every two adjacent Farms.'],
    civilEngineering: ['Allows Farms on eligible hill tiles.'],
    diplomaticService: ['+1 Spy capacity.'],
    mercenaries: civ.civ === 'zulu' && civ.leader === 'Shaka' ? ['Shaka can form Corps with eligible land units.'] : [],
    mercantilism: [civ.civ === 'spain' ? 'Spain can form Fleets and Armadas.' : 'Enables Fleets for eligible naval units.'],
    nationalism: [civ.civ === 'zulu' && civ.leader === 'Shaka' ? 'Shaka can form Armies with eligible land units.' : 'Enables Corps for eligible land units.', '+1 Spy capacity.'],
    mobilization: ['Enables Armies and Armadas for eligible units that have not unlocked them earlier.'],
    ideology: ['+1 Spy capacity.'],
    coldWar: ['+1 Spy capacity.'],
    conservation: ['Allows planting Woods and designating National Parks.'],
    environmentalism: storm ? ['+25% Tourism pressure.'] : [],
  };
  const bonuses = effects[id] ?? [];
  if (track === 'civic') {
    const envoys = CIVIC_ENVOY_REWARDS[id] ?? 0;
    if (envoys) bonuses.push(`+${envoys} Envoy${envoys === 1 ? '' : 's'}`);
    if (storm) {
      if (id === 'futureCivic') bonuses.push('+1 Governor Title and +50 Diplomatic Favor');
      if (id === 'nearFutureGovernance') bonuses.push('+1 Governor Title');
      if (id === 'globalWarmingMitigation') bonuses.push('+1 Diplomatic Victory point');
    }
  }
  add('Abilities and rewards', bonuses);
  return rows;
}

function openTree(app: GameApp, track: Track): void {
  const state = app.state;
  const civ = app.human;
  const tech = track === 'tech';
  const title = tech ? 'Technology' : 'Civics';
  const currency = tech ? 'Science' : 'Culture';
  const m = modal(title, { wide: true, className: 'research-modal' });
  const nodes: ResearchNode[] = tech
    ? TECHS.filter((node) => rulesetIncludes(state, node.requiresRuleset)).map((node) => ({
      ...node,
      boostText: node.boost?.text,
      ...(node.id === 'futureTech' && !gameHasExpansion(state, 'gatheringStorm')
        ? { era: 'information', prereqs: [...STANDARD_FUTURE_TECH_PREREQUISITES] } : {}),
    }))
    : CIVICS.filter((node) => rulesetIncludes(state, node.requiresRuleset)).map((node) => ({
      ...node, boostText: node.inspiration?.text,
      ...(node.id === 'futureCivic' && !gameHasExpansion(state, 'gatheringStorm') ? { era: 'information' } : {}),
    }));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const { positions, headings, width, height } = layoutTree(nodes);
  const cards = new Map<string, HTMLButtonElement>();
  const links: { from: string; to: string; path: SVGPathElement }[] = [];
  const chart = el('div', { className: 'research-chart', style: { width: `${width}px`, height: `${height}px` } });
  const diagram = el('div', { className: 'research-scroll', attrs: { tabindex: 0, 'aria-label': `${title} tree` } }, chart);
  const detail = el('aside', { className: 'research-detail', attrs: { 'aria-label': 'Unlocks' } });
  const status = el('div', { className: 'research-status' });
  const eras = el('nav', { className: 'research-era-menu', attrs: { 'aria-label': 'Jump to era' } },
    ...headings.map(({ era, y }) => button(eraLabel(era), 'chip', () => diagram.scrollTo({ left: 0, top: y - TOP }))),
  );
  m.body.append(status, eras, el('div', { className: 'research-layout' }, diagram, detail));

  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'research-links');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.setAttribute('aria-hidden', 'true');
  chart.append(svg);
  for (const { era, x, y, width: span } of headings) {
    chart.append(el('div', { className: 'research-era', style: { left: `${x}px`, top: `${y}px`, width: `${span}px` }, text: `${ERA_ICON[era] ?? ''} ${eraLabel(era)}` }));
  }
  const childrenByParent = new Map<string, ResearchNode[]>();
  for (const child of nodes) for (const parentId of child.prereqs) {
    const children = childrenByParent.get(parentId) ?? [];
    children.push(child);
    childrenByParent.set(parentId, children);
  }
  for (const node of nodes) {
    const position = positions.get(node.id)!;
    for (const id of node.prereqs) {
      const parent = positions.get(id);
      if (!parent) continue;
      const path = document.createElementNS(NS, 'path');
      const siblings = (childrenByParent.get(id) ?? []).slice().sort((a, b) => positions.get(a.id)!.x - positions.get(b.id)!.x);
      const childFan = siblings.length > 1 ? (siblings.indexOf(node) - (siblings.length - 1) / 2) * 8 : 0;
      const parentOrder = node.prereqs.filter((parentId) => positions.has(parentId))
        .sort((a, b) => positions.get(a)!.x - positions.get(b)!.x);
      const parentFan = parentOrder.length > 1 ? (parentOrder.indexOf(id) - (parentOrder.length - 1) / 2) * 8 : 0;
      const startX = parent.x + CARD_WIDTH / 2 + childFan;
      const endX = position.x + CARD_WIDTH / 2 + parentFan;
      const startY = parent.y + CARD_HEIGHT;
      const endY = position.y;
      // Civ VI's tree reads more clearly with square, orthogonal connectors.
      // Route through a shared horizontal bus between the parent and child;
      // fan offsets keep sibling links distinguishable when they share a node.
      const busY = Math.round((startY + endY) / 2 + childFan + parentFan);
      path.setAttribute('d', `M ${startX} ${startY} V ${busY} H ${endX} V ${endY}`);
      svg.append(path);
      links.push({ from: id, to: node.id, path });
    }
    const card = button(el('span', { className: 'tech-name', text: node.name }), 'tech-card research-node', () => select(node.id), {
      attrs: { type: 'button', 'aria-pressed': false, 'data-research-id': node.id },
      style: { left: `${position.x}px`, top: `${position.y}px`, width: `${CARD_WIDTH}px`, height: `${CARD_HEIGHT}px` },
    });
    cards.set(node.id, card);
    chart.append(card);
  }
  const owned = () => tech ? civ.techs : civ.civics;
  const current = () => tech ? civ.researching : civ.civic;
  const goalId = () => tech ? civ.researchGoal : civ.civicGoal;
  const cost = (id: string) => tech ? techCost(state, id) : civicCost(state, id);
  const ready = () => new Set(tech ? availableTechs(state, civ) : availableCivics(state, civ));
  const selectedId = current() ?? ready().values().next().value ?? nodes[0]?.id;

  function renderStatus(): void {
    const currentId = current();
    const node = currentId ? byId.get(currentId) : undefined;
    const yields = civYields(state, civ);
    const progress = tech ? civ.researchProgress : civ.civicProgress;
    let researchScience = yields.science;
    if (tech && civ.researching && gameHasExpansion(state, 'riseAndFall')) {
      for (const [allyId, relation] of Object.entries(civ.diplomacy)) {
        const ally = getCiv(state, Number(allyId));
        const agreement = allianceAgreement(relation, 'research');
        if (!ally?.alive || !agreement || agreement.turns <= 0 || agreement.level < 3) continue;
        if (ally.techs.includes(civ.researching) || ally.researching === civ.researching) {
          researchScience += civYields(state, ally).science * 0.1;
        }
      }
    }
    const researchTurnsLeft = tech && node && currentId === civ.researching && researchScience > 0
      ? Math.ceil(Math.max(0, techCost(state, node.id) - progress - civ.scienceOverflow) / researchScience)
      : undefined;
    const researchEstimate = tech && node && currentId === civ.researching
      ? researchTurnsLeft !== undefined
        ? `About ${researchTurnsLeft} ${researchTurnsLeft === 1 ? 'turn' : 'turns'} remaining at current Science output`
        : 'Paused · no Science output'
      : undefined;
    const queuedId = goalId();
    const goal = queuedId && queuedId !== currentId ? byId.get(queuedId) : undefined;
    status.replaceChildren(
      el('div', {},
        el('strong', { text: node ? `${tech ? 'Researching' : 'Developing'} ${node.name}` : `Choose a ${tech ? 'technology' : 'civic'}` }),
        goal ? el('div', { className: 'small muted', text: `Queued goal: ${goal.name}` }) : null,
        node ? progressLine(progress, cost(node.id), `${fmt(progress)} / ${fmt(cost(node.id))}`, tech ? '#63c6e8' : '#c98ce8') : null,
        researchEstimate ? el('div', {
          className: 'small research-turn-estimate',
          text: researchEstimate,
          title: 'Estimate assumes Science output stays constant; future boosts, one-time effects, and yield changes can alter it.',
        }) : null,
      ),
      el('span', { className: 'small muted', text: `${fmt(tech ? yields.science : yields.culture, 1)} ${currency}/turn` }),
    );
  }

  function select(id: string, reveal = false): void {
    const node = byId.get(id);
    if (!node) return;
    const done = owned().includes(id) && !node.repeatable;
    const queued = goalId() === id && current() !== id && !done;
    const immediatelyAvailable = ready();
    const canStart = (tech ? selectableTechs(state, civ) : selectableCivics(state, civ)).includes(id);
    const ancestors = new Set<string>();
    const visit = (parent: string) => {
      if (ancestors.has(parent)) return;
      ancestors.add(parent);
      byId.get(parent)?.prereqs.forEach(visit);
    };
    node.prereqs.forEach(visit);
    for (const [key, card] of cards) {
      const completed = owned().includes(key) && !byId.get(key)?.repeatable;
      card.classList.toggle('researched', completed);
      card.classList.toggle('available', immediatelyAvailable.has(key));
      card.classList.toggle('locked', !completed && current() !== key && !immediatelyAvailable.has(key));
      card.classList.toggle('current', current() === key);
      card.classList.toggle('on-route', ancestors.has(key));
      card.classList.toggle('inspected', key === id);
      card.setAttribute('aria-pressed', String(key === id));
      card.dataset.state = completed ? '✓' : current() === key ? '●' : goalId() === key ? '↦' : '';
      card.title = completed ? 'Completed' : current() === key ? 'In progress' :
        goalId() === key ? 'Queued goal' : immediatelyAvailable.has(key) ? 'Available' : 'Requires prerequisites';
    }
    for (const { from, to, path } of links) {
      path.classList.toggle('on-route', (to === id || ancestors.has(to)) && ancestors.has(from));
      path.classList.toggle('next-link', from === id);
    }
    const unlocked = unlockList(state, civ, track, id);
    const route = done ? [] : (tech ? techRoute(state, civ, id) : civicRoute(state, civ, id)) ?? [];
    const remainingRoute = route.filter((step) => step !== id);
    const boosted = !!(tech ? civ.boosts[id] : civ.inspirations[id]);
    const leadsTo = nodes.filter((entry) => entry.prereqs.includes(id));
    const action = button(done ? 'Completed' : current() === id ? 'In progress' : queued ? 'Queued' :
      immediatelyAvailable.has(id) ? (tech ? 'Research' : 'Develop') : 'Queue prerequisites', 'btn btn-primary btn-sm', () => {
      const result = tech ? setResearchAction(state, id) : setCivicAction(state, id);
      if (!result.ok) { toast(result.reason ?? 'Could not start research.', 'bad'); return; }
      app.refresh();
      renderStatus();
      select(id);
    }, { disabled: done || current() === id || queued || !canStart });
    detail.replaceChildren(el('div', { className: 'research-detail-content' },
      el('div', { className: 'research-detail-head' },
        el('div', {}, el('h3', { text: node.name }), el('div', { className: 'small muted', text: `${fmt(cost(id))} ${currency}` })),
        action,
      ),
      el('h4', { className: 'research-unlocks-title', text: 'Unlocks' }),
      ...(unlocked.length ? unlocked : [el('div', { className: 'small muted', text: 'No direct unlocks listed.' })]),
      node.prereqs.length ? el('div', { className: 'research-unlock-row' },
        el('strong', { text: 'Prerequisites' }),
        el('div', { className: 'research-jump' }, ...node.prereqs.map((parent) =>
          button(`${owned().includes(parent) ? '✓ ' : ''}${byId.get(parent)?.name ?? parent}`, 'chip', () => select(parent, true)))),
      ) : null,
      remainingRoute.length ? el('div', { className: 'research-unlock-row' },
        el('strong', { text: `Research order · ${remainingRoute.length} before ${node.name}` }),
        el('ol', { className: 'research-route-list' }, ...remainingRoute.map((step) =>
          el('li', {}, button(byId.get(step)?.name ?? step, 'chip', () => select(step, true))))),
      ) : null,
      node.boostText ? el('div', { className: 'research-unlock-row' },
        el('strong', { text: `${tech ? 'Eureka' : 'Inspiration'}${boosted ? ' · Triggered' : ''}` }), el('div', { text: node.boostText }),
      ) : null,
      leadsTo.length ? el('div', { className: 'research-unlock-row' },
        el('strong', { text: 'Leads to' }),
        el('div', { className: 'research-jump' }, ...leadsTo.map((next) => button(next.name, 'chip', () => select(next.id, true)))),
      ) : null,
    ));
    detail.scrollTop = 0;
    if (reveal) {
      const location = positions.get(id)!;
      diagram.scrollTo({ left: Math.max(0, location.x - 10), top: Math.max(0, location.y - TOP) });
      cards.get(id)?.focus({ preventScroll: true });
    }
  }
  renderStatus();
  if (selectedId) select(selectedId, !!current());
}

export function openResearchPanel(app: GameApp): void { openTree(app, 'tech'); }
export function openCivicsPanel(app: GameApp): void { openTree(app, 'civic'); }
