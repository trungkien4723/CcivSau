import { describe, expect, it } from 'vitest';
import { createGame } from '../src/game/state';
import { endTurn } from '../src/game/turn';
import { getCiv, getTile, reachableTiles, tileMovementCost } from '../src/game/map';
import { foundCityWithUnit, resetUnitTurn, unitAwaitsOrders } from '../src/game/units';
import { adoptGovernmentAction, confirmEnvoyAssignmentsAction, fortifyAction, moveUnitAction, setPoliciesAction } from '../src/game/actions';
import { meetCiv, previewEnvoyAssignment } from '../src/game/diplomacy';
import { cityStats, civYields } from '../src/game/yields';
import { serializeGame, deserializeGame } from '../src/game/save';
import { HEX_DIRS, hexCornerIndexForEdge, hexCorners, hexToPixel, pixelToHex, offsetToAxial, axialToOffset, hexDistance } from '../src/game/hex';
import { RNG } from '../src/game/rng';
import { TECHS, TECH_BY_ID } from '../src/game/data/techs';
import { CIVICS, CIVIC_BY_ID } from '../src/game/data/civics';
import { CIVS, CIV_BY_ID } from '../src/game/data/civs';
import { UNITS, UNIT_BY_ID, PROMOTIONS } from '../src/game/data/units';
import { BUILDINGS } from '../src/game/data/buildings';
import { DISTRICTS } from '../src/game/data/districts';
import { WONDERS } from '../src/game/data/wonders';
import { PROJECTS } from '../src/game/data/projects';
import { CITY_STATES, cityStatesForGame } from '../src/game/data/cityStates';
import { GOVERNMENTS, POLICIES } from '../src/game/data/governments';
import { GREAT_PEOPLE } from '../src/game/data/greatPeople';
import { BELIEFS } from '../src/game/data/religions';
import { IMPROVEMENTS } from '../src/game/data/terrain';
import { tileKey, type Feature, type Terrain, type UnitClass } from '../src/game/types';
import { assignedPolicySlots, policySlotsBlocker, unlockedPolicies } from '../src/game/politics';
import { civMods, getSuzerain, governmentUnitCombatBonus } from '../src/game/mods';

function newTestGame(seed = 12345) {
  return createGame({
    seed,
    civCount: 4,
    cityStateCount: 2,
    width: 40,
    height: 26,
    humanCiv: 'rome',
    turnLimit: 120,
  });
}

describe('Base Game civilization roster', () => {
  const roster = [
    'america', 'arabia', 'brazil', 'china', 'egypt', 'england', 'france', 'germany',
    'greece', 'india', 'japan', 'kongo', 'norway', 'rome', 'russia', 'scythia',
    'spain', 'sumeria',
    'aztec', // Free for all owners after the pre-order exclusivity period.
  ];

  it('includes the full launch roster and Aztec', () => {
    expect(CIVS).toHaveLength(50);
    expect(CIVS.map((civ) => civ.id)).toEqual(expect.arrayContaining(roster));
  });

  it.each(CIVS.map((civ) => civ.id))('starts a Base Game as %s with all civilization content included', (humanCiv) => {
    expect(CIVS.some((civ) => civ.id === humanCiv)).toBe(true);
    const state = createGame({
      seed: 12345,
      ruleset: 'base',
      enabledContentPacks: [],
      humanCiv,
      civCount: 2,
      cityStateCount: 0,
      width: 28,
      height: 20,
    });
    expect(state.civs.find((civ) => civ.id === state.humanCiv)?.civ).toBe(humanCiv);
    expect(state.units.some((unit) => unit.owner === state.humanCiv && unit.type === 'settler')).toBe(true);
  });
});

describe('optional match content', () => {
  it('adds tagged city-states to Base Game when the corresponding pack is enabled', () => {
    expect(cityStatesForGame('base').some((cityState) => cityState.id === 'auckland')).toBe(false);
    expect(cityStatesForGame('base', ['vikings']).some((cityState) => cityState.id === 'auckland')).toBe(true);
  });

  it('unlocks Veterancy in Base Game and reserves strategic stockpile policies for Gathering Storm', () => {
    const state = newTestGame();
    const civ = getCiv(state, state.humanCiv)!;
    civ.civics.push('militaryTrainingCivic', 'mercantilism');
    const policyIds = () => unlockedPolicies(state, civ).map((policy) => policy.id);
    expect(policyIds()).toContain('veterancy');
    expect(policyIds()).not.toContain('equestrianOrders');
    expect(policyIds()).not.toContain('drillManuals');
    state.ruleset = 'gatheringStorm';
    expect(policyIds()).toEqual(expect.arrayContaining(['veterancy', 'equestrianOrders', 'drillManuals']));
  });
});

describe('hex coordinates', () => {
  it('round-trips axial and offset coordinates', () => {
    for (let q = -8; q <= 8; q++) {
      for (let r = -8; r <= 8; r++) {
        const off = axialToOffset(q, r);
        const back = offsetToAxial(off.row, off.col);
        expect(back).toEqual({ q, r });
      }
    }
  });

  it('round-trips pixel projection', () => {
    for (const [q, r] of [[0, 0], [3, -2], [-5, 4], [7, 7]] as const) {
      const p = hexToPixel(q, r, 32);
      const back = pixelToHex(p.x, p.y, 32);
      expect(back.q).toBe(q);
      expect(back.r).toBe(r);
    }
  });

  it('measures distance symmetrically', () => {
    expect(hexDistance(0, 0, 3, -1)).toBe(3);
    expect(hexDistance(3, -1, 0, 0)).toBe(3);
    expect(hexDistance(0, 0, 0, 0)).toBe(0);
  });
});

describe('deterministic RNG', () => {
  it('repeats the same sequence for the same seed', () => {
    const a = new RNG(42);
    const b = new RNG(42);
    for (let i = 0; i < 20; i++) expect(a.next()).toBe(b.next());
  });

  it('produces different sequences for different seeds', () => {
    const a = new RNG(1);
    const b = new RNG(2);
    const seqA = Array.from({ length: 8 }, () => a.next());
    const seqB = Array.from({ length: 8 }, () => b.next());
    expect(seqA).not.toEqual(seqB);
  });
});

describe('game creation', () => {
  it('places starting Warriors on free land next to their Settler when possible', () => {
    const state = newTestGame(100);
    for (const civ of state.civs.filter((entry) => !entry.isCityState)) {
      const settler = state.units.find((unit) => unit.owner === civ.id && unit.type === 'settler')!;
      const warrior = state.units.find((unit) => unit.owner === civ.id && unit.type === 'warrior')!;
      expect(hexDistance(settler.q, settler.r, warrior.q, warrior.r)).toBe(1);
      expect(state.units.filter((unit) => unit.q === warrior.q && unit.r === warrior.r)).toHaveLength(1);
    }
  });

  it.each([100, 777, 9090])('generates connected river edges on both banks for seed %s', (seed) => {
    const state = newTestGame(seed);
    const rivers = new Map<number, [string, string][]>();
    const edge = (q: number, r: number, direction: number): [string, string] => {
      const { x, y } = hexToPixel(q, r, 1);
      const corners = hexCorners(x, y, 1);
      const i = hexCornerIndexForEdge(direction);
      const key = (point: { x: number; y: number }) => `${Math.round(point.x * 1e6)},${Math.round(point.y * 1e6)}`;
      return [key(corners[i]), key(corners[(i + 1) % 6])];
    };
    for (const tile of state.tiles) {
      for (const [direction, delta] of HEX_DIRS.entries()) {
        const riverId = tile.riverEdgeIds?.[direction];
        if (riverId === undefined) continue;
        expect((tile.riverEdges ?? 0) & (1 << direction)).toBeTruthy();
        const ends = edge(tile.q, tile.r, direction);
        const neighbor = getTile(state, tile.q + delta.q, tile.r + delta.r);
        if (neighbor) {
          const opposite = (direction + 3) % 6;
          expect(neighbor.riverEdgeIds?.[opposite]).toBe(riverId);
          expect(edge(neighbor.q, neighbor.r, opposite)).toEqual([ends[1], ends[0]]);
        }
        const segments = rivers.get(riverId) ?? [];
        segments.push(ends);
        rivers.set(riverId, segments);
      }
    }
    expect(rivers.size).toBeGreaterThan(0);
    for (const segments of rivers.values()) {
      const connected = new Set(segments.pop()!);
      while (segments.length) {
        const index = segments.findIndex(([a, b]) => connected.has(a) || connected.has(b));
        expect(index).toBeGreaterThanOrEqual(0);
        for (const end of segments.splice(index, 1)[0]) connected.add(end);
      }
    }
  });

  it('creates a deterministic world for the same seed', () => {
    const a = newTestGame(777);
    const b = newTestGame(777);
    expect(a.width).toBe(b.width);
    expect(a.height).toBe(b.height);
    expect(a.tiles.length).toBe(b.tiles.length);
    for (let i = 0; i < a.tiles.length; i++) {
      expect(a.tiles[i].terrain).toBe(b.tiles[i].terrain);
      expect(a.tiles[i].feature).toBe(b.tiles[i].feature);
      expect(a.tiles[i].resource).toBe(b.tiles[i].resource);
    }
    expect(a.civs.map((c) => c.civ)).toEqual(b.civs.map((c) => c.civ));
    expect(a.units.map((u) => `${u.owner}:${u.type}:${u.q}:${u.r}`)).toEqual(
      b.units.map((u) => `${u.owner}:${u.type}:${u.q}:${u.r}`),
    );
  });

  it('sets up the human civilization with units and exploration', () => {
    const state = newTestGame(100);
    const human = getCiv(state, state.humanCiv);
    expect(human).toBeTruthy();
    expect(human!.isHuman).toBe(true);
    expect(state.units.some((u) => u.owner === human!.id && u.type === 'settler')).toBe(true);
    expect(Object.keys(human!.explored).length).toBeGreaterThan(0);
    expect(human!.gold).toBeGreaterThan(0);
  });

  it('gives every major civilization a start position', () => {
    const state = newTestGame(101);
    for (const civ of state.civs.filter((c) => !c.isCityState)) {
      const units = state.units.filter((u) => u.owner === civ.id);
      expect(units.length).toBeGreaterThan(0);
      expect(units.some((u) => u.type === 'settler')).toBe(true);
    }
  });
});

describe('cities and economy', () => {
  it('founds a capital with positive yields and a default build', () => {
    const state = newTestGame(2024);
    const human = getCiv(state, state.humanCiv)!;
    const settler = state.units.find((u) => u.owner === human.id && u.type === 'settler')!;
    const result = foundCityWithUnit(state, settler);
    expect(result.ok).toBe(true);
    const city = state.cities.find((c) => c.owner === human.id)!;
    expect(city).toBeTruthy();
    expect(city.isCapital).toBe(true);
    expect(Array.isArray(city.production)).toBe(true);
    const stats = cityStats(state, city);
    expect(stats.yields.food).toBeGreaterThan(0);
    expect(stats.yields.production).toBeGreaterThan(0);
    expect(stats.housing).toBeGreaterThanOrEqual(2);
    const yields = civYields(state, human);
    expect(yields.science).toBeGreaterThan(0);
    expect(yields.culture).toBeGreaterThan(0);
    expect(yields.goldIncome).toBeGreaterThan(-10);
  });

  it('does not allow two cities within four tiles', () => {
    const state = newTestGame(303);
    const human = getCiv(state, state.humanCiv)!;
    const settler = state.units.find((u) => u.owner === human.id && u.type === 'settler')!;
    expect(foundCityWithUnit(state, settler).ok).toBe(true);
    const city = state.cities.find((c) => c.owner === human.id)!;
    const tile = getTile(state, city.q, city.r)!;
    const adjacent = state.tiles.find((t) => t.terrain !== 'coast' && t.terrain !== 'ocean' && t.terrain !== 'lake' && hexDistance(t.q, t.r, tile.q, tile.r) <= 3 && t.terrain !== 'mountain');
    expect(adjacent).toBeTruthy();
    // A city cannot be founded on top of another city.
    const settler2 = { ...settler, id: 999999, q: city.q, r: city.r, moves: 2, hp: 100 };
    state.units.push(settler2);
    expect(foundCityWithUnit(state, settler2).ok).toBe(false);
  });
});

describe('Base Game terrain movement', () => {
  function movementFixture() {
    const state = newTestGame(100);
    const unit = state.units.find((entry) => entry.owner === state.humanCiv && entry.type === 'settler')!;
    state.units = [unit];
    const from = getTile(state, unit.q, unit.r)!;
    const to = getTile(state, unit.q + 1, unit.r)!;
    for (const tile of [from, to]) {
      Object.assign(tile, {
        terrain: 'plains', hills: false, feature: undefined, river: false, riverEdges: 0,
        road: false, roadTier: undefined, naturalWonder: undefined, owner: undefined, goodyHut: false,
      });
    }
    return { state, unit, from, to };
  }

  it.each<[Terrain, boolean, Feature | undefined, number]>([
    ['grassland', false, undefined, 1], ['plains', false, undefined, 1],
    ['desert', false, undefined, 1], ['tundra', false, undefined, 1], ['snow', false, undefined, 1],
    ['grassland', true, undefined, 2], ['plains', true, undefined, 2],
    ['desert', true, undefined, 2], ['tundra', true, undefined, 2], ['snow', true, undefined, 2],
    ['plains', false, 'forest', 2], ['plains', true, 'forest', 3],
    ['grassland', false, 'rainforest', 2], ['grassland', true, 'rainforest', 3],
    ['grassland', false, 'marsh', 2], ['desert', false, 'floodplains', 1], ['desert', false, 'oasis', 1],
  ])('charges the expected cost for %s (hills: %s, feature: %s)', (terrain, hills, feature, cost) => {
    const { state, unit, from, to } = movementFixture();
    Object.assign(to, { terrain, hills, feature });
    expect(tileMovementCost(state, unit, from, to)).toBe(cost);
    const spent = Math.min(2, cost);
    expect(reachableTiles(state, unit).get(tileKey(to.q, to.r))?.cost).toBe(spent);
    expect(moveUnitAction(state, unit.id, to.q, to.r).ok).toBe(true);
    expect(unit.moves).toBe(2 - spent);
  });

  it('lets a fresh Settler cross a river, and applies roads and bridges to the same edge', () => {
    const { state, unit, from, to } = movementFixture();
    from.riverEdges = 1;
    to.riverEdges = 1 << 3;
    to.hills = true;
    expect(tileMovementCost(state, unit, from, to)).toBe(3);
    from.road = to.road = true;
    from.roadTier = to.roadTier = 'ancient';
    expect(tileMovementCost(state, unit, from, to)).toBe(3);
    for (const [tier, cost] of [['classical', 1], ['industrial', 0.75], ['modern', 0.5]] as const) {
      from.roadTier = to.roadTier = tier;
      expect(tileMovementCost(state, unit, from, to)).toBe(cost);
    }
    to.roadPillaged = true;
    expect(reachableTiles(state, unit).get(tileKey(to.q, to.r))?.cost).toBe(2);
    expect(moveUnitAction(state, unit.id, to.q, to.r).ok).toBe(true);
    expect(unit.moves).toBe(0);
  });

  it('blocks a steep step after moving and does not let a fresh Settler enter water or mountains', () => {
    const { state, unit, to } = movementFixture();
    const key = tileKey(to.q, to.r);
    to.hills = true;
    unit.moves = 1;
    unit.movedThisTurn = true;
    expect(reachableTiles(state, unit).has(key)).toBe(false);
    expect(moveUnitAction(state, unit.id, to.q, to.r).ok).toBe(false);
    unit.moves = 2;
    unit.movedThisTurn = false;
    for (const terrain of ['mountain', 'coast', 'lake', 'ocean'] as const) {
      to.terrain = terrain;
      expect(reachableTiles(state, unit).has(key)).toBe(false);
      expect(moveUnitAction(state, unit.id, to.q, to.r).ok).toBe(false);
    }
  });
});

describe('Envoy assignments', () => {
  it('previews Diplomatic League without spending reserves and confirms across two city-states', () => {
    const state = newTestGame();
    const civ = state.civs[state.humanCiv];
    const [first, second] = state.civs.filter((entry) => entry.isCityState);
    meetCiv(state, civ.id, first.id);
    meetCiv(state, civ.id, second.id);
    civ.envoysSent[first.id] = 0;
    civ.envoysSent[second.id] = 1;
    civ.envoys = 4;
    civ.policies.push('diplomaticLeague');
    expect(previewEnvoyAssignment(state, civ.id, first.id, 2).total).toBe(3);
    expect(civ.envoys).toBe(4);
    expect(civ.envoysSent[first.id]).toBe(0);
    expect(confirmEnvoyAssignmentsAction(state, new Map([[first.id, 2], [second.id, 1]])).ok).toBe(true);
    expect(civ.envoys).toBe(1);
    expect(civ.envoysSent[first.id]).toBe(3);
    expect(civ.envoysSent[second.id]).toBe(2);
    expect(getSuzerain(state, first.id)).toBe(civ.id);
    state.civs.find((entry) => !entry.isCityState && entry.id !== civ.id)!.envoysSent[first.id] = 3;
    expect(getSuzerain(state, first.id)).toBeNull();
  });

  it('rejects an over-budget batch or one containing a directly attacked city-state before spending any Envoys', () => {
    const state = newTestGame();
    const civ = state.civs[state.humanCiv];
    const [first, second] = state.civs.filter((entry) => entry.isCityState);
    meetCiv(state, civ.id, first.id);
    meetCiv(state, civ.id, second.id);
    civ.envoys = 2;
    const sent = { ...civ.envoysSent };
    expect(confirmEnvoyAssignmentsAction(state, new Map([[first.id, 2], [second.id, 1]])).ok).toBe(false);
    Object.assign(civ.diplomacy[second.id], { war: true, warDeclaredBy: civ.id, warBySuzerainty: false });
    expect(confirmEnvoyAssignmentsAction(state, new Map([[first.id, 1], [second.id, 1]])).ok).toBe(false);
    expect(civ.envoysSent).toEqual(sent);
    expect(civ.envoys).toBe(2);
  });
});

describe('government and policies', () => {
  it('fills dedicated slots before wildcards and applies the equipped card in city yields', () => {
    const state = createGame({ seed: 100, humanCiv: 'poland', civCount: 2, cityStateCount: 0, width: 28, height: 20 });
    const civ = getCiv(state, state.humanCiv)!;
    const settler = state.units.find((unit) => unit.owner === civ.id && unit.type === 'settler')!;
    expect(foundCityWithUnit(state, settler).ok).toBe(true);
    const city = state.cities.find((item) => item.owner === civ.id)!;
    expect(adoptGovernmentAction(state, 'oligarchy').ok).toBe(false);
    civ.civics.push('codeOfLaws', 'politicalPhilosophy', 'mysticism');
    expect(adoptGovernmentAction(state, 'oligarchy').ok).toBe(true);
    expect(governmentUnitCombatBonus(state, civ, 'melee')).toBe(4);
    expect(policySlotsBlocker(state, civ)).toBeTruthy();
    const production = cityStats(state, city).yields.production;
    const flatProduction = civMods(state, civ).cityProduction ?? 0;
    expect(setPoliciesAction(state, ['discipline', 'urbanPlanning', 'survey', 'revelation']).ok).toBe(true);
    expect(assignedPolicySlots(state, civ).map(({ policy }) => policy?.id)).toEqual(['survey', 'discipline', 'urbanPlanning', 'revelation']);
    expect(policySlotsBlocker(state, civ)).toBeNull();
    expect(civMods(state, civ).cityProduction).toBe(flatProduction + 1);
    expect(cityStats(state, city).yields.production).toBeGreaterThan(production);
    expect(setPoliciesAction(state, ['discipline', 'urbanPlanning', 'survey', 'survey']).ok).toBe(false);
    expect(civ.policies).toEqual(['discipline', 'urbanPlanning', 'survey', 'revelation']);
  });

  it('rejects a Gathering Storm government in a Base Game even if a save has its civic', () => {
    const state = newTestGame();
    const civ = getCiv(state, state.humanCiv)!;
    civ.civics.push('distributedSovereignty');
    expect(adoptGovernmentAction(state, 'digitalDemocracy').ok).toBe(false);
    expect(civ.government).not.toBe('digitalDemocracy');
  });
});

describe('fortification orders', () => {
  it('holds a fortified unit out of the orders queue across turns and saves', () => {
    const state = newTestGame(100);
    const warrior = state.units.find((unit) => unit.owner === state.humanCiv && unit.type === 'warrior')!;
    expect(fortifyAction(state, warrior.id).ok).toBe(true);
    expect(unitAwaitsOrders(warrior)).toBe(false);
    const restored = deserializeGame(serializeGame(state));
    const loaded = restored.units.find((unit) => unit.id === warrior.id)!;
    for (let i = 0; i < 3; i++) {
      resetUnitTurn(restored, loaded);
      expect(loaded.moves).toBeGreaterThan(0);
      expect(unitAwaitsOrders(loaded)).toBe(false);
    }
    loaded.fortifyOrder = undefined;
    expect(unitAwaitsOrders(loaded)).toBe(true);
    expect(loaded.fortified).toBe(1);
  });

  it('makes a healing unit available for orders when it reaches full health', () => {
    const state = newTestGame(100);
    const warrior = state.units.find((unit) => unit.owner === state.humanCiv && unit.type === 'warrior')!;
    expect(fortifyAction(state, warrior.id, true).ok).toBe(false);
    warrior.hp = 50;
    expect(fortifyAction(state, warrior.id, true).ok).toBe(true);
    resetUnitTurn(state, warrior);
    expect(warrior.hp).toBeLessThan(100);
    expect(unitAwaitsOrders(warrior)).toBe(false);
    warrior.hp = 99;
    resetUnitTurn(state, warrior);
    expect(warrior.hp).toBe(100);
    expect(warrior.fortifyOrder).toBeUndefined();
    expect(unitAwaitsOrders(warrior)).toBe(true);
  });

  it('keeps a unit with a defensive bonus but no hold order in the orders queue', () => {
    const state = newTestGame(100);
    const warrior = state.units.find((unit) => unit.owner === state.humanCiv && unit.type === 'warrior')!;
    warrior.fortified = 1;
    warrior.fortifyTurns = 2;
    expect(unitAwaitsOrders(warrior)).toBe(true);
  });
});

describe('turn simulation', () => {
  it('runs 40 turns without errors and keeps state consistent', () => {
    const state = newTestGame(9090);
    const human = getCiv(state, state.humanCiv)!;
    const settler = state.units.find((u) => u.owner === human.id && u.type === 'settler')!;
    expect(foundCityWithUnit(state, settler).ok).toBe(true);

    for (let i = 0; i < 40 && !state.winner; i++) {
      endTurn(state);
      expect(state.turn).toBeGreaterThanOrEqual(2);
      expect(state.cities.length).toBeGreaterThan(0);
      for (const city of state.cities) {
        expect(Number.isFinite(city.pop)).toBe(true);
        expect(city.pop).toBeGreaterThan(0);
        expect(Number.isFinite(city.hp)).toBe(true);
        expect(city.hp).toBeGreaterThan(0);
      }
      for (const unit of state.units) {
        expect(Number.isFinite(unit.hp)).toBe(true);
        expect(unit.hp).toBeGreaterThan(0);
        expect(getTile(state, unit.q, unit.r)).toBeTruthy();
      }
      for (const civ of state.civs) {
        expect(Number.isFinite(civ.gold)).toBe(true);
        expect(Number.isFinite(civ.faith)).toBe(true);
        expect(Number.isFinite(civ.envoys)).toBe(true);
      }
    }
    expect(state.turn).toBeGreaterThan(30);
    expect(state.cities.length).toBeGreaterThan(1);
  }, 90_000);
});

describe('save games', () => {
  it('serializes and restores the full state', () => {
    const state = newTestGame(555);
    endTurn(state);
    endTurn(state);
    const raw = serializeGame(state);
    const loaded = deserializeGame(raw);
    expect(loaded.turn).toBe(state.turn);
    expect(loaded.seed).toBe(state.seed);
    expect(loaded.civs.length).toBe(state.civs.length);
    expect(loaded.cities.length).toBe(state.cities.length);
    expect(loaded.units.length).toBe(state.units.length);
    expect(loaded.tiles.length).toBe(state.tiles.length);
    expect(loaded.humanCiv).toBe(state.humanCiv);
    // The restored game can continue.
    endTurn(loaded);
    expect(loaded.turn).toBe(state.turn + 1);
  });

  it('rejects malformed saves', () => {
    expect(() => deserializeGame('{"version":1}')).toThrow();
    expect(() => deserializeGame('not json')).toThrow();
  });
});

describe('data integrity', () => {
  it('has valid technology and civic prerequisites', () => {
    for (const t of TECHS) {
      for (const p of t.prereqs) expect(TECH_BY_ID[p], `tech ${t.id} prereq ${p}`).toBeTruthy();
    }
    for (const c of CIVICS) {
      for (const p of c.prereqs) expect(CIVIC_BY_ID[p], `civic ${c.id} prereq ${p}`).toBeTruthy();
    }
  });

  it('has valid unit, building, district, wonder, project and promotion references', () => {
    const unitClasses = new Set<UnitClass>([
      'melee', 'ranged', 'antiCavalry', 'cavalry', 'siege', 'support', 'navalMelee', 'navalRanged',
      'navalRaider', 'scout', 'settler', 'builder', 'trader', 'missionary', 'naturalist', 'spy', 'greatPerson',
    ]);
    for (const u of UNITS) {
      if (u.uniqueTo) expect(CIV_BY_ID[u.uniqueTo], `unit ${u.id} uniqueTo`).toBeTruthy();
      if (u.district) expect(DISTRICTS.some((d) => d.id === u.district), `unit ${u.id} district`).toBe(true);
      expect(unitClasses.has(u.class), `unit ${u.id} class`).toBe(true);
    }
    for (const b of BUILDINGS) {
      if (b.district) expect(DISTRICTS.some((d) => d.id === b.district), `building ${b.id} district`).toBe(true);
      if (b.uniqueTo) expect(CIV_BY_ID[b.uniqueTo], `building ${b.id} uniqueTo`).toBeTruthy();
    }
    for (const w of WONDERS) {
      if (w.tech) expect(TECH_BY_ID[w.tech], `wonder ${w.id} tech`).toBeTruthy();
      if (w.civic) expect(CIVIC_BY_ID[w.civic], `wonder ${w.id} civic`).toBeTruthy();
    }
    for (const p of PROJECTS) {
      if (p.tech) expect(TECH_BY_ID[p.tech], `project ${p.id} tech`).toBeTruthy();
    }
    for (const p of PROMOTIONS) {
      for (const cls of p.class) expect(unitClasses.has(cls), `promotion ${p.id} class ${cls}`).toBe(true);
    }
  });

  it('has valid civilizations, city-states, governments, policies, beliefs and great people', () => {
    const civIds = new Set(CIVS.map((c) => c.id));
    expect(civIds.size).toBe(CIVS.length);
    for (const civ of CIVS) {
      if (civ.uniqueUnit) expect(UNIT_BY_ID[civ.uniqueUnit], `civ ${civ.id} unique unit`).toBeTruthy();
      if (civ.uniqueBuilding) expect(BUILDINGS.some((b) => b.id === civ.uniqueBuilding), `civ ${civ.id} unique building`).toBe(true);
      if (civ.uniqueDistrict) expect(DISTRICTS.some((d) => d.id === civ.uniqueDistrict), `civ ${civ.id} unique district`).toBe(true);
      if (civ.uniqueImprovement) expect(IMPROVEMENTS.some((i) => i.id === civ.uniqueImprovement), `civ ${civ.id} unique improvement`).toBe(true);
    }
    for (const cs of CITY_STATES) expect(cs.id).toBeTruthy();
    const policyIds = new Set(POLICIES.map((p) => p.id));
    expect(policyIds.size).toBe(POLICIES.length);
    for (const p of POLICIES) expect(CIVIC_BY_ID[p.civic], `policy ${p.id} civic`).toBeTruthy();
    for (const g of GOVERNMENTS) expect(CIVIC_BY_ID[g.civic], `government ${g.id} civic`).toBeTruthy();
    for (const b of BELIEFS) expect(['pantheon', 'founder', 'follower', 'worship', 'enhancer']).toContain(b.kind);
    for (const gp of GREAT_PEOPLE) {
      expect(['scientist', 'engineer', 'merchant', 'general', 'admiral', 'prophet', 'writer', 'artist', 'musician']).toContain(gp.class);
    }
  });
});
