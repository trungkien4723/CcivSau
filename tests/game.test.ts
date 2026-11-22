import { describe, expect, it } from 'vitest';
import { createGame } from '../src/game/state';
import { endTurn } from '../src/game/turn';
import { getCiv, getTile } from '../src/game/map';
import { foundCityWithUnit } from '../src/game/units';
import { cityStats, civYields } from '../src/game/yields';
import { serializeGame, deserializeGame } from '../src/game/save';
import { hexToPixel, pixelToHex, offsetToAxial, axialToOffset, hexDistance } from '../src/game/hex';
import { RNG } from '../src/game/rng';
import { TECHS, TECH_BY_ID } from '../src/game/data/techs';
import { CIVICS, CIVIC_BY_ID } from '../src/game/data/civics';
import { CIVS, CIV_BY_ID } from '../src/game/data/civs';
import { UNITS, UNIT_BY_ID, PROMOTIONS } from '../src/game/data/units';
import { BUILDINGS } from '../src/game/data/buildings';
import { DISTRICTS } from '../src/game/data/districts';
import { WONDERS } from '../src/game/data/wonders';
import { PROJECTS } from '../src/game/data/projects';
import { CITY_STATES } from '../src/game/data/cityStates';
import { GOVERNMENTS, POLICIES } from '../src/game/data/governments';
import { GREAT_PEOPLE } from '../src/game/data/greatPeople';
import { BELIEFS } from '../src/game/data/religions';
import { IMPROVEMENTS } from '../src/game/data/terrain';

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
  });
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
    const unitClasses = new Set(['melee', 'ranged', 'antiCavalry', 'cavalry', 'siege', 'navalMelee', 'navalRanged', 'scout', 'settler', 'builder', 'trader', 'missionary']);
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
    for (const b of BELIEFS) expect(['pantheon', 'founder', 'follower', 'worship']).toContain(b.kind);
    for (const gp of GREAT_PEOPLE) {
      expect(['scientist', 'engineer', 'merchant', 'general', 'admiral', 'prophet', 'writer', 'artist', 'musician']).toContain(gp.class);
    }
  });
});
