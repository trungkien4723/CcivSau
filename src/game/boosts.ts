import type { Civ, GameState } from './types';
import { TECHS, TECH_BY_ID } from './data/techs';
import { CIVICS, CIVIC_BY_ID } from './data/civics';
import { UNIT_BY_ID } from './data/units';
import { CIV_BY_ID } from './data/civs';
import { getCiv, getTile, hasTech, tileDistance, tileNeighbors } from './map';
import { civicCost, completeCivic, completeTech, isRepeatableCivic, isRepeatableTech, techCost } from './research';
import { DIFFICULTY_BY_ID } from './data/cityStates';
import { GOVERNMENT_BY_ID } from './data/governments';
import { BUILDING_BY_ID } from './data/buildings';
import { DISTRICT_BY_ID, SPECIALTY_DISTRICT_TYPES, specialtyDistrictBaseType } from './data/districts';
import { WONDER_BY_ID } from './data/wonders';
import { RNG } from './rng';
import { eraIndex } from './types';
import { progressCityStateQuests } from './cityStateQuests';
import { activeAllianceAgreements } from './alliances';
import { tileAppeal } from './appeal';
import { addEraScore } from './moments';
import { normalAgeDedicationApplies, goldenAgeDedicationApplies } from './dedications';
import { gameHasExpansion, rulesetIncludes } from './ruleset';

function notify(state: GameState, civ: Civ, text: string, type: 'good' | 'science' | 'culture'): void {
  if (!civ.isHuman) return;
  state.notifications.push({
    id: state.nextNotificationId++, turn: state.turn, civ: civ.id, text, type,
  });
}

/** Fires a named trigger for a civilization. Called by gameplay events. */
export function triggerBoost(state: GameState, civId: number, trigger: string): void {
  const civ = getCiv(state, civId);
  if (!civ) return;
  for (const tech of TECHS) {
    if (!rulesetIncludes(state, tech.requiresRuleset) || tech.boost?.trigger !== trigger || civ.boosts[tech.id] || hasTech(civ, tech.id)) continue;
    grantTechBoost(state, civ, tech.id, `Eureka! ${tech.name}: ${tech.boost.text}.`);
  }
  for (const civic of CIVICS) {
    if (!rulesetIncludes(state, civic.requiresRuleset) || civic.inspiration?.trigger !== trigger || civ.inspirations[civic.id] || civ.civics.includes(civic.id)) continue;
    grantCivicBoost(state, civ, civic.id, `Inspiration! ${civic.name}: ${civic.inspiration.text}.`);
  }
}

/** Checks the foreign-continent Aerodrome/Airstrip condition for construction and ownership scans. */
export function triggerForeignContinentAerodromeBoost(state: GameState, civId: number, tile: GameState['tiles'][number]): void {
  const civ = getCiv(state, civId);
  if (!civ || tile.owner !== civId) return;
  const isAerodrome = !!tile.district && tile.district.complete && tile.district.type === 'aerodrome';
  if (!isAerodrome && tile.improvement !== 'airstrip') return;
  const capital = state.cities.find((city) => city.owner === civId && city.isCapital);
  const capitalContinent = capital ? getTile(state, capital.q, capital.r)?.continent : undefined;
  if (capitalContinent !== undefined && tile.continent !== undefined && tile.continent !== capitalContinent) {
    triggerBoost(state, civId, 'aerodromeForeignContinent');
  }
}

export function grantVillageBoost(state: GameState, civ: Civ, kind: 'tech' | 'civic', count = 1, rng = new RNG(state.rngState)): number {
  let granted = 0;
  while (granted < count) {
    const pool = kind === 'tech'
      ? TECHS.filter((node) => rulesetIncludes(state, node.requiresRuleset) && node.boost && !civ.boosts[node.id] && !hasTech(civ, node.id))
      : CIVICS.filter((node) => rulesetIncludes(state, node.requiresRuleset) && node.inspiration && !civ.inspirations[node.id] && !civ.civics.includes(node.id));
    if (pool.length === 0) break;
    const node = pool[rng.int(0, pool.length - 1)];
    if (kind === 'tech') grantTechBoost(state, civ, node.id, `A tribal village shares a Eureka: ${node.name}.`);
    else grantCivicBoost(state, civ, node.id, `A tribal village shares an Inspiration: ${node.name}.`);
    granted++;
  }
  state.rngState = rng.state;
  return granted;
}

export function grantRandomTechBoost(state: GameState, civ: Civ, source: string, era?: string): string | undefined {
  const pool = TECHS.filter((tech) => rulesetIncludes(state, tech.requiresRuleset) && (!era || tech.era === era) &&
    tech.boost && !civ.boosts[tech.id] && !hasTech(civ, tech.id));
  if (!pool.length) return undefined;
  const rng = new RNG(state.rngState);
  const tech = rng.pick(pool);
  grantTechBoost(state, civ, tech.id, `${source}: Eureka for ${tech.name}.`);
  state.rngState = rng.state;
  return tech.id;
}

/** Grants one random available Inspiration, used by leader abilities such as Gerege. */
export function grantRandomCivicBoost(state: GameState, civ: Civ, source: string): string | undefined {
  const pool = CIVICS.filter((civic) => rulesetIncludes(state, civic.requiresRuleset) && civic.inspiration &&
    !civ.inspirations[civic.id] && !civ.civics.includes(civic.id));
  if (!pool.length) return undefined;
  const rng = new RNG(state.rngState);
  const civic = rng.pick(pool);
  grantCivicBoost(state, civ, civic.id, `${source}: Inspiration for ${civic.name}.`);
  state.rngState = rng.state;
  return civic.id;
}

export function grantRandomTechBoosts(state: GameState, civ: Civ, source: string, eras: readonly string[], count: number): string[] {
  const rng = new RNG(state.rngState);
  const pool = TECHS.filter((tech) => rulesetIncludes(state, tech.requiresRuleset) && eras.includes(tech.era) &&
    tech.boost && !civ.boosts[tech.id] && !hasTech(civ, tech.id));
  const granted: string[] = [];
  while (granted.length < count && pool.length) {
    const tech = rng.pick(pool);
    pool.splice(pool.indexOf(tech), 1);
    grantTechBoost(state, civ, tech.id, `${source}: Eureka for ${tech.name}.`);
    granted.push(tech.id);
  }
  state.rngState = rng.state;
  return granted;
}

export function grantEraTechBoosts(state: GameState, civ: Civ, eras: readonly string[]): void {
  for (const tech of TECHS) {
    if (rulesetIncludes(state, tech.requiresRuleset) && eras.includes(tech.era) && tech.boost && !civ.boosts[tech.id] && !hasTech(civ, tech.id)) {
      grantTechBoost(state, civ, tech.id, `Great Library: Eureka for ${tech.name}.`);
    }
  }
}

export function grantEraCivicBoost(state: GameState, civ: Civ, era: string, source: string): string | undefined {
  const pool = CIVICS.filter((civic) => rulesetIncludes(state, civic.requiresRuleset) && civic.era === era && civic.inspiration &&
    !civ.inspirations[civic.id] && !civ.civics.includes(civic.id));
  if (!pool.length) return undefined;
  const rng = new RNG(state.rngState);
  const civic = rng.pick(pool);
  grantCivicBoost(state, civ, civic.id, `${source}: Inspiration for ${civic.name}.`);
  state.rngState = rng.state;
  return civic.id;
}

export function grantRandomFreeTechs(state: GameState, civ: Civ, count: number, source: string): string[] {
  const pool = TECHS.filter((tech) => rulesetIncludes(state, tech.requiresRuleset) && !isRepeatableTech(tech.id) && !hasTech(civ, tech.id));
  const rng = new RNG(state.rngState);
  const granted: string[] = [];
  while (granted.length < count && pool.length) {
    const tech = rng.pick(pool);
    pool.splice(pool.indexOf(tech), 1);
    state.rngState = rng.state;
    granted.push(tech.id);
    completeTech(state, civ, tech.id, 0);
  }
  state.rngState = rng.state;
  if (granted.length && civ.isHuman) {
    notify(state, civ, `${source} grants free technologies: ${granted.map((id) => TECH_BY_ID[id]?.name ?? id).join(', ')}.`, 'science');
  }
  return granted;
}

/** Grants distinct, randomly selected unresearched civics, as the Bolshoi Theatre does. */
export function grantRandomFreeCivics(state: GameState, civ: Civ, count: number, source: string): string[] {
  const pool = CIVICS.filter((civic) => rulesetIncludes(state, civic.requiresRuleset) && !isRepeatableCivic(civic.id) && !civ.civics.includes(civic.id));
  const rng = new RNG(state.rngState);
  const granted: string[] = [];
  while (granted.length < count && pool.length) {
    const civic = rng.pick(pool);
    pool.splice(pool.indexOf(civic), 1);
    state.rngState = rng.state;
    granted.push(civic.id);
    completeCivic(state, civ, civic.id, 0);
  }
  state.rngState = rng.state;
  if (granted.length && civ.isHuman) {
    notify(state, civ, `${source} grants free civics: ${granted.map((id) => CIVIC_BY_ID[id]?.name ?? id).join(', ')}.`, 'culture');
  }
  return granted;
}

/** China's Dynastic Cycle grants one unused era-matched boost for each tree when it completes a Wonder. */
export function grantChinaWonderBoosts(state: GameState, civ: Civ, era: string): void {
  if (civ.civ !== 'china') return;
  const techPool = TECHS.filter((tech) => rulesetIncludes(state, tech.requiresRuleset) && tech.era === era && tech.boost && !civ.boosts[tech.id] && !hasTech(civ, tech.id));
  const civicPool = CIVICS.filter((civic) => rulesetIncludes(state, civic.requiresRuleset) && civic.era === era && civic.inspiration
    && !civ.inspirations[civic.id] && !civ.civics.includes(civic.id));
  const rng = new RNG(state.rngState);
  const tech = techPool.length ? rng.pick(techPool) : undefined;
  const civic = civicPool.length ? rng.pick(civicPool) : undefined;
  if (tech) grantTechBoost(state, civ, tech.id, `Dynastic Cycle: Eureka for ${tech.name}.`);
  if (civic) grantCivicBoost(state, civ, civic.id, `Dynastic Cycle: Inspiration for ${civic.name}.`);
  state.rngState = rng.state;
}

export function grantTechBoost(state: GameState, civ: Civ, techId: string, message: string): void {
  const tech = TECH_BY_ID[techId];
  if (!tech || !rulesetIncludes(state, tech.requiresRuleset) || civ.boosts[techId] || hasTech(civ, techId)) return;
  civ.boosts[techId] = true;
  if (normalAgeDedicationApplies(civ, 'freeInquiry')) {
    addEraScore(state, civ, 1, `Earned a Eureka for Free Inquiry (${tech.name})`);
  }
  progressCityStateQuests(state, civ.id, 'triggerTechBoost', techId);
  const freeInquiryBonus = goldenAgeDedicationApplies(civ, 'freeInquiry') ? 10 : 0;
  // Base Game Eurekas grant 50% of current research cost. Rise & Fall
  // reduced the standard boost to 40%; later expansions retain that value.
  const baseBoostPct = gameHasExpansion(state, 'riseAndFall') ? 40 : 50;
  const pct = (baseBoostPct + (CIV_BY_ID[civ.civ]?.mods?.eurekaPct ?? 0) +
    (civ.bonusMods.eurekaPct ?? 0) + freeInquiryBonus) / 100;
  const amount = civ.civ === 'babylon'
    ? techCost(state, techId)
    : Math.round(techCost(state, techId) * pct);
  civ.techProgress[techId] = (civ.techProgress[techId] ?? 0) + amount;
  if (civ.researching === techId) civ.researchProgress += amount;
  notify(state, civ, message, 'science');
  const progress = civ.techProgress[techId];
  const cost = techCost(state, techId);
  if (progress >= cost) {
    const overflow = progress - cost;
    if (civ.researching === techId) {
      civ.researching = null;
      civ.researchProgress = 0;
    }
    completeTech(state, civ, techId, overflow);
  }
}

/** Research Alliances share a Eureka for a technology the partner already knows or has boosted. */
export function grantAllianceTechBoost(state: GameState, civ: Civ, ally: Civ): string | undefined {
  const pool = TECHS.filter((tech) => rulesetIncludes(state, tech.requiresRuleset) && (ally.techs.includes(tech.id) || ally.boosts[tech.id]) &&
    tech.boost && !civ.boosts[tech.id] && !hasTech(civ, tech.id));
  if (!pool.length) return undefined;
  const rng = new RNG(state.rngState);
  const tech = rng.pick(pool);
  grantTechBoost(state, civ, tech.id, `Research Alliance: shared Eureka for ${tech.name}.`);
  state.rngState = rng.state;
  return tech.id;
}

function grantCivicBoost(state: GameState, civ: Civ, civicId: string, message: string): void {
  const civic = CIVIC_BY_ID[civicId];
  if (!civic || !rulesetIncludes(state, civic.requiresRuleset) || civ.inspirations[civicId] || civ.civics.includes(civicId)) return;
  civ.inspirations[civicId] = true;
  if (normalAgeDedicationApplies(civ, 'penBrushVoice')) {
    addEraScore(state, civ, 1, `Earned an Inspiration for Pen, Brush, and Voice (${civic.name})`);
  }
  progressCityStateQuests(state, civ.id, 'triggerCivicBoost', civicId);
  const dedicationProgressBonusPct = goldenAgeDedicationApplies(civ, 'penBrushVoice') ? 10 : 0;
  // Before Rise & Fall, Inspirations also granted 50% of current Civic cost.
  const baseBoostPct = gameHasExpansion(state, 'riseAndFall') ? 40 : 50;
  const pct = ((civic.inspirationProgressPct ?? baseBoostPct)
    + (CIV_BY_ID[civ.civ]?.mods?.inspirationPct ?? 0)
    + (civ.bonusMods.inspirationPct ?? 0) + dedicationProgressBonusPct) / 100;
  // Inspiration progress uses the active ruleset's full Civic cost, including
  // the World Era discount/surcharge. This also keeps its Culture contribution
  // to Domestic Tourists aligned with the progress actually granted.
  const amount = Math.round(civicCost(state, civicId) * pct);
  civ.civicBoostCultureLifetime += amount;
  civ.civicProgressMap[civicId] = (civ.civicProgressMap[civicId] ?? 0) + amount;
  if (civ.civic === civicId) civ.civicProgress += amount;
  notify(state, civ, message, 'culture');
  const progress = civ.civicProgressMap[civicId];
  const cost = civicCost(state, civicId);
  if (progress >= cost) {
    const overflow = progress - cost;
    if (civ.civic === civicId) {
      civ.civic = null;
      civ.civicProgress = 0;
    }
    completeCivic(state, civ, civicId, overflow);
  }
}

/** Grants the high-difficulty AI's random Eureka and Inspiration at a new era. */
export function grantDifficultyEraBoosts(state: GameState, civ: Civ): void {
  if (civ.isHuman || civ.isCityState) return;
  const difficulty = DIFFICULTY_BY_ID[state.difficulty];
  if (!difficulty) return;
  // The GS difficulty modifiers grant boosts from the era just entered, not
  // from arbitrary future or already-passed eras.
  const techPool = TECHS.filter((tech) => rulesetIncludes(state, tech.requiresRuleset) && tech.era === civ.era && tech.boost && !civ.boosts[tech.id] && !hasTech(civ, tech.id));
  const civicPool = CIVICS.filter((civic) => rulesetIncludes(state, civic.requiresRuleset) && civic.era === civ.era && civic.inspiration && !civ.inspirations[civic.id] && !civ.civics.includes(civic.id));
  const eraSeed = (state.seed ^ Math.imul(civ.id + 1, 0x9e3779b1) ^ Math.imul(eraIndex(civ.era) + 1, 0x85ebca6b)) >>> 0;
  const rng = new RNG(eraSeed);
  for (let i = 0; i < difficulty.aiFreeTechBoostsPerEra && techPool.length; i++) {
    const [tech] = techPool.splice(rng.int(0, techPool.length - 1), 1);
    grantTechBoost(state, civ, tech.id, `Free Eureka: ${tech.name}.`);
  }
  for (let i = 0; i < difficulty.aiFreeCivicBoostsPerEra && civicPool.length; i++) {
    const [civic] = civicPool.splice(rng.int(0, civicPool.length - 1), 1);
    grantCivicBoost(state, civ, civic.id, `Free Inspiration: ${civic.name}.`);
  }
}

/** Checks state-based boost conditions that don't have a single discrete event. */
export function scanBoosts(state: GameState, civId?: number): void {
  for (const civ of state.civs) {
    if (civId !== undefined && civ.id !== civId) continue;
    if (!civ.alive) continue;
    const allianceLevels = Object.values(civ.diplomacy).flatMap((relation) => activeAllianceAgreements(relation).map(([, agreement]) => agreement.level));
    if (allianceLevels.length) triggerBoost(state, civ.id, 'alliance');
    if (allianceLevels.some((level) => level >= 2)) triggerBoost(state, civ.id, 'allianceLevel:2');
    const cities = state.cities.filter((c) => c.owner === civ.id);
    if (state.tiles.some((tile) => tile.owner === civ.id && tile.district?.complete &&
        (tile.district.type === 'neighborhood' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'neighborhood') &&
        tile.district.complete && tileAppeal(state, tile) >= 4)) {
      triggerBoost(state, civ.id, 'neighborhoodAppeal:4');
    }
    const ownedBuildings = new Map<string, number>();
    for (const city of cities) {
      for (const buildingId of city.buildings) {
        const baseBuildingId = BUILDING_BY_ID[buildingId]?.replaces ?? buildingId;
        ownedBuildings.set(baseBuildingId, (ownedBuildings.get(baseBuildingId) ?? 0) + 1);
      }
    }
    for (const tile of state.tiles) {
      if (tile.owner !== civ.id || !tile.district) continue;
      for (const buildingId of tile.district.buildings) {
        const baseBuildingId = BUILDING_BY_ID[buildingId]?.replaces ?? buildingId;
        ownedBuildings.set(baseBuildingId, (ownedBuildings.get(baseBuildingId) ?? 0) + 1);
      }
    }
    const ownedDistricts = new Map<string, number>();
    for (const tile of state.tiles) {
      if (tile.owner !== civ.id || !tile.district?.complete) continue;
      const type = DISTRICT_BY_ID[tile.district.type]?.replaces ?? tile.district.type;
      ownedDistricts.set(type, (ownedDistricts.get(type) ?? 0) + 1);
    }
    const ownedImprovements = new Map<string, number>();
    for (const tile of state.tiles) {
      if (tile.owner === civ.id && tile.improvement) {
        ownedImprovements.set(tile.improvement, (ownedImprovements.get(tile.improvement) ?? 0) + 1);
      }
    }
    // Civ VI's HAVE_X_BUILDINGS/DISTRICTS/IMPROVEMENTS predicates check the
    // current empire, even when their localized description says “Build X”.
    // Replacements count as their base item, and captured assets qualify.
    const ownedConditions = [
      ...TECHS.flatMap((tech) => tech.boost ? [tech.boost] : []),
      ...CIVICS.flatMap((civic) => civic.inspiration ? [civic.inspiration] : []),
    ];
    for (const condition of ownedConditions) {
      const match = /^(building|district|improvement):([^:]+)(?::(\d+))?$/.exec(condition.trigger);
      if (!match) continue;
      const [, category, id, thresholdText] = match;
      const threshold = Number(thresholdText ?? 1);
      const count = category === 'building' ? ownedBuildings.get(id) ?? 0
        : category === 'district' ? ownedDistricts.get(id) ?? 0
          : ownedImprovements.get(id) ?? 0;
      if (count >= threshold) triggerBoost(state, civ.id, condition.trigger);
    }
    const government = civ.government ? GOVERNMENT_BY_ID[civ.government] : undefined;
    const governmentTier = government
      ? ({ merchantRepublic: 2, monarchy: 2, theocracy: 2, democracy: 3, communism: 3, fascism: 3,
          digitalDemocracy: 4, corporateLibertarianism: 4, syntheticTechnocracy: 4 } as Record<string, number>)[government.id]
      : undefined;
    if (governmentTier !== undefined) triggerBoost(state, civ.id, `governmentTier:${governmentTier}`);
    if (civ.religion && state.cities.filter((city) => city.religion === civ.religion).length >= 6) {
      triggerBoost(state, civ.id, 'religionCities:6');
    }
    for (const civic of CIVICS) {
      const trigger = civic.inspiration?.trigger;
      if (trigger?.startsWith('tech:') && hasTech(civ, trigger.slice('tech:'.length))) {
        triggerBoost(state, civ.id, trigger);
      }
    }
    for (const civicId of civ.civics) triggerBoost(state, civ.id, `civic:${civicId}`);
    const ownedWonderTiles = state.tiles.filter((tile) => tile.owner === civ.id && tile.wonder);
    // Wonder ownership predicates are separate from Drama and Poetry's
    // completion event; only the era-based Eureka scans current ownership.
    const ownedWonderEras = ownedWonderTiles
      .map((tile) => WONDER_BY_ID[tile.wonder!]?.era)
      .filter((era): era is NonNullable<typeof era> => era !== undefined)
      .map(eraIndex);
    if (ownedWonderEras.some((era) => era >= eraIndex('classical'))) {
      triggerBoost(state, civ.id, 'wonderEra:classical');
    }
    if (ownedWonderEras.some((era) => era >= eraIndex('industrial'))) {
      triggerBoost(state, civ.id, 'wonderEra:industrial');
    }
    const empirePopulation = cities.reduce((total, city) => total + city.pop, 0);
    if (empirePopulation >= 6) triggerBoost(state, civ.id, 'empirePopulation:6');
    if (cities.some((city) => city.pop >= 10)) triggerBoost(state, civ.id, 'cityPopulation:10');
    if (cities.some((city) => city.pop >= 15)) triggerBoost(state, civ.id, 'cityPopulation:15');
    const units = state.units.filter((u) => u.owner === civ.id);
    for (const tile of state.tiles) {
      if (tile.owner === civ.id) triggerForeignContinentAerodromeBoost(state, civ.id, tile);
    }
    if (cities.length >= 2) triggerBoost(state, civ.id, 'cities:2');
    if (cities.length >= 4) triggerBoost(state, civ.id, 'cities:4');
    if (cities.some((c) => c.pop >= 6)) triggerBoost(state, civ.id, 'cityPop:6');
    const ownedSpecialtyTypes = new Set(state.tiles
      .filter((tile) => tile.owner === civ.id && tile.district?.complete)
      .map((tile) => specialtyDistrictBaseType(tile.district!.type))
      .filter((type): type is NonNullable<typeof type> => !!type));
    if (ownedSpecialtyTypes.size >= 7) triggerBoost(state, civ.id, 'specialtyDistrictTypes:7');
    const builtSpecialtyTypes = new Set([...SPECIALTY_DISTRICT_TYPES]
      .map(specialtyDistrictBaseType)
      .filter((type): type is NonNullable<typeof type> => !!type)
      .filter((type) => (civ.flags[`district:${type}`] ?? 0) > 0));
    if (builtSpecialtyTypes.size >= 3) triggerBoost(state, civ.id, 'builtSpecialtyDistrictTypes:3');
    if (ownedSpecialtyTypes.size > 0) {
      triggerBoost(state, civ.id, 'district:specialty');
    }
    const improvedSeaResources = state.tiles.filter((tile) => tile.owner === civ.id &&
      tile.improvement === 'fishingBoats' && !!tile.resource).length;
    if (improvedSeaResources >= 2) triggerBoost(state, civ.id, 'seaResourceBoats:2');
    if (state.tiles.some((tile) => tile.owner === civ.id && tile.district?.complete &&
      (tile.district.type === 'campus' || DISTRICT_BY_ID[tile.district.type]?.replaces === 'campus') &&
      tile.district.buildings.includes('university') &&
      !tile.district.pillagedBuildings?.includes('university') &&
      tileNeighbors(state, tile).some((neighbor) => neighbor.terrain === 'mountain'))) {
      triggerBoost(state, civ.id, 'universityMountain');
    }
    const landCombat = units.filter((u) => {
      const def = UNIT_BY_ID[u.type];
      return def?.domain === 'land' && ['scout', 'melee', 'antiCavalry', 'ranged', 'siege', 'cavalry'].includes(def.class);
    }).length;
    if (landCombat >= 8) triggerBoost(state, civ.id, 'landCombatUnits:8');
    if (units.some((unit) => unit.type === 'ironclad') && state.tiles.some((tile) =>
      tile.owner === civ.id && tile.resource === 'coal' && tile.improvement === 'mine' && !tile.improvementPillaged)) {
      triggerBoost(state, civ.id, 'ironcladCoalMine');
    }
    if (civ.tradeRoutes.length >= 3) triggerBoost(state, civ.id, 'tradeRoutes:3');
    if (civ.tradeRoutes.length >= 4) triggerBoost(state, civ.id, 'tradeRoutes:4');
    if (civ.religion) triggerBoost(state, civ.id, 'religion');
    if (civ.spaceship.satellite) triggerBoost(state, civ.id, 'spaceship:satellite');
    if (civ.spaceship.moon) triggerBoost(state, civ.id, 'spaceship:moon');
    if (civ.spaceship.mars) triggerBoost(state, civ.id, 'spaceship:mars');
    const unitCounts = new Map<string, number>();
    for (const u of units) {
      unitCounts.set(u.type, (unitCounts.get(u.type) ?? 0) + 1);
    }
    const landCorps = units.filter((unit) => unit.formationSize === 2 && UNIT_BY_ID[unit.type]?.domain === 'land').length;
    const landArmies = units.filter((unit) => unit.formationSize === 3 && UNIT_BY_ID[unit.type]?.domain === 'land').length;
    if (landCorps >= 3) triggerBoost(state, civ.id, 'corps:3');
    if (landArmies >= 3) triggerBoost(state, civ.id, 'armies:3');
    // "Own N" checks the current live army, while "Build N" checks the
    // persisted production count. They must not share a trigger based on the
    // exact live count: that misses multi-unit grants and can incorrectly
    // award a Build Eureka merely for possessing units.
    const unitConditions = [
      ...TECHS.flatMap((tech) => tech.boost ? [tech.boost] : []),
      ...CIVICS.flatMap((civic) => civic.inspiration ? [civic.inspiration] : []),
    ];
    for (const condition of unitConditions) {
      const match = /^units:([^:]+):(\d+)$/.exec(condition.trigger);
      if (!match) continue;
      const [, unitType, thresholdText] = match;
      const owned = unitCounts.get(unitType) ?? 0;
      const built = civ.flags[`builtUnit:${unitType}`] ?? 0;
      const meetsRequirement = (condition.text.startsWith('Own ') && owned >= Number(thresholdText)) ||
        (condition.text.startsWith('Build ') && built >= Number(thresholdText));
      if (meetsRequirement) {
        triggerBoost(state, civ.id, condition.trigger);
      }
    }
    // Continents discovered
    const continents = new Set<number>();
    for (const key of Object.keys(civ.explored)) {
      const [q, r] = key.split(',').map(Number);
      const t = getTile(state, q, r);
      if (t) continents.add(t.continent);
    }
    if (continents.size >= 2) triggerBoost(state, civ.id, 'continents:2');
    // Improvements / districts counters stored in flags
    const imp = civ.flags['improvementsAny'] ?? 0;
    if (imp >= 3) triggerBoost(state, civ.id, 'improvements:any:3');
    if (imp >= 6) triggerBoost(state, civ.id, 'improvements:any:6');
    const districts = civ.flags['districtsAny'] ?? 0;
    if (districts >= 3) triggerBoost(state, civ.id, 'districts:any:3');
    if (civ.flags['religionFounded']) triggerBoost(state, civ.id, 'religion');
    if (civ.flags['declaredWar']) triggerBoost(state, civ.id, 'declareWar');
    if (civ.flags['clearedBarbCamp']) triggerBoost(state, civ.id, 'barbCamp');
    for (const gp of civ.greatPeopleRecruited) {
      const cls = gp.split(':')[0];
      if (cls) triggerBoost(state, civ.id, `greatPerson:${cls}`);
    }
    if (civ.greatPeopleRecruited.length >= 3) triggerBoost(state, civ.id, 'greatPeople:3');
  }
}

export function boostPercent(techId: string, civ: Civ): boolean {
  return !!civ.boosts[techId];
}

export function civicBoostPercent(civicId: string, civ: Civ): boolean {
  return !!civ.inspirations[civicId];
}

export { TECH_BY_ID, CIVIC_BY_ID };
