import type { Civ, GameState, Governor, GovernorId } from './types';
import { getCiv, getCity } from './map';
import { gameHasExpansion } from './ruleset';

type GovernorDefinition = { id: GovernorId; name: string; basePromotion: string; establishmentTurns: number };
type GovernorPromotionDefinition = { id: string; governorId: GovernorId; name: string; description: string; requires: string[]; anyOf?: string[] };

/** Explicitly verified Gathering Storm promotion nodes; extend only with checked prerequisites/effects. */
export const GOVERNOR_PROMOTIONS: GovernorPromotionDefinition[] = [
  { id: 'headFalconer', governorId: 'ibrahim', name: 'Head Falconer', description: 'Friendly military and religious units fighting within this city’s territory gain +5 Combat Strength.', requires: ['pasha'] },
  { id: 'serasker', governorId: 'ibrahim', name: 'Serasker', description: 'Friendly units within 10 tiles gain +10 Combat Strength when attacking defensible Districts.', requires: ['pasha'] },
  { id: 'khassOdaBashi', governorId: 'ibrahim', name: 'Khass-Oda-Bashi', description: 'When established in an allied foreign Capital, Alliance points with its owner accumulate faster.', requires: ['headFalconer'] },
  { id: 'capouAgha', governorId: 'ibrahim', name: 'Capou Agha', description: 'When established in a foreign Capital, its owner’s Grievances against you decay 1 faster per turn.', requires: ['serasker'] },
  { id: 'grandVizier', governorId: 'ibrahim', name: 'Grand Vizier', description: 'When established in a foreign Capital, its owner’s cities exert no Loyalty pressure on your cities.', requires: [], anyOf: ['khassOdaBashi', 'capouAgha'] },
  { id: 'emissary', governorId: 'amani', name: 'Emissary', description: 'Other cities within 9 tiles that you do not own lose 2 Loyalty per turn.', requires: ['messenger'] },
  { id: 'affluence', governorId: 'amani', name: 'Affluence', description: 'While established in a City-State, gain a copy of its Luxury resources.', requires: ['messenger'] },
  { id: 'localInformants', governorId: 'amani', name: 'Local Informants', description: 'Enemy Spies operate 3 levels below normal in this city.', requires: ['emissary'] },
  { id: 'foreignInvestor', governorId: 'amani', name: 'Foreign Investor', description: 'While established in a City-State, accumulate its Strategic resources; gain double while its Suzerain.', requires: ['affluence'] },
  { id: 'puppeteer', governorId: 'amani', name: 'Puppeteer', description: 'While established in a City-State, double your Envoys there.', requires: [], anyOf: ['localInformants', 'foreignInvestor'] },
  { id: 'zoningCommissioner', governorId: 'liang', name: 'Zoning Commissioner', description: '+20% Production toward Districts in this city.', requires: ['guildmaster'] },
  { id: 'aquaculture', governorId: 'liang', name: 'Aquaculture', description: 'Unlocks Fisheries in this city and gives them +1 Production.', requires: ['guildmaster'] },
  { id: 'reinforcedMaterials', governorId: 'liang', name: 'Reinforced Materials', description: 'This city’s improvements, buildings, and Districts cannot be damaged by environmental effects.', requires: ['zoningCommissioner'] },
  { id: 'waterWorks', governorId: 'liang', name: 'Water Works', description: '+2 Housing per Neighborhood and Aqueduct; +1 Amenity per Canal and Dam in this city.', requires: ['aquaculture'] },
  { id: 'parksAndRecreation', governorId: 'liang', name: 'Parks and Recreation', description: 'Unlocks City Parks; they provide +3 Culture while Liang is established here.', requires: [], anyOf: ['reinforcedMaterials', 'waterWorks'] },
  { id: 'harbormaster', governorId: 'reyna', name: 'Harbormaster', description: 'Double Commercial Hub and Harbor adjacency bonuses in this city.', requires: ['landAcquisition'] },
  { id: 'forestryManagement', governorId: 'reyna', name: 'Forestry Management', description: '+2 Gold per unimproved feature in this city; nearby tiles gain +1 Appeal.', requires: ['landAcquisition'] },
  { id: 'taxCollector', governorId: 'reyna', name: 'Tax Collector', description: '+2 Gold per citizen in this city.', requires: [], anyOf: ['harbormaster', 'forestryManagement'] },
  { id: 'contractor', governorId: 'reyna', name: 'Contractor', description: 'Allows this city to purchase Districts with Gold.', requires: ['taxCollector'] },
  { id: 'renewableSubsidizer', governorId: 'reyna', name: 'Renewable Subsidizer', description: 'Renewable improvements and Hydroelectric Dams provide +2 Power and +2 Gold.', requires: ['taxCollector'] },
  { id: 'connoisseur', governorId: 'pingala', name: 'Connoisseur', description: '+1 Culture per citizen in this city.', requires: ['librarian'] },
  { id: 'researcher', governorId: 'pingala', name: 'Researcher', description: '+1 Science per citizen in this city.', requires: ['librarian'] },
  { id: 'grants', governorId: 'pingala', name: 'Grants', description: 'Double Great Person Points earned in this city.', requires: [], anyOf: ['connoisseur', 'researcher'] },
  { id: 'curator', governorId: 'pingala', name: 'Curator', description: 'Double Tourism from Great Works in this city.', requires: ['grants'] },
  { id: 'spaceInitiative', governorId: 'pingala', name: 'Space Initiative', description: '+30% Production toward Space Race projects in this city.', requires: ['grants'] },
  { id: 'embrasure', governorId: 'victor', name: 'Embrasure', description: 'This city and defensible Districts gain one additional ranged strike per turn; military units trained here gain a free promotion.', requires: [], anyOf: ['garrisonCommander', 'defenseLogistics'] },
  { id: 'airDefenseInitiative', governorId: 'victor', name: 'Air Defense Initiative', description: '+25 Combat Strength to Anti-Air units in this city’s territory against aircraft and ICBMs.', requires: ['embrasure'] },
  { id: 'armsRaceProponent', governorId: 'victor', name: 'Arms Race Proponent', description: '+30% Production toward nuclear armament projects in this city.', requires: ['embrasure'] },
  { id: 'provision', governorId: 'magnus', name: 'Provision', description: '+20% Production toward Industrial Zone buildings; Settlers trained here do not consume Population.', requires: ['groundbreaker'] },
  { id: 'blackMarketeer', governorId: 'magnus', name: 'Black Marketeer', description: 'Strategic resource costs for units trained here are reduced by 80%.', requires: ['provision'] },
  { id: 'surplusLogistics', governorId: 'magnus', name: 'Surplus Logistics', description: '+20% Growth in this city. Domestic Trade Routes ending here provide +2 Food to their starting city.', requires: ['groundbreaker'] },
  { id: 'industrialist', governorId: 'magnus', name: 'Industrialist', description: 'Power Plants in this city provide +1 Power per resource consumed and +2 Production.', requires: ['surplusLogistics'] },
  { id: 'verticalIntegration', governorId: 'magnus', name: 'Vertical Integration', description: 'This city receives Production bonuses from all Industrial Zones within 6 tiles.', requires: [], anyOf: ['industrialist', 'blackMarketeer'] },
  { id: 'grandInquisitor', governorId: 'moksha', name: 'Grand Inquisitor', description: '+10 Religious Strength in theological combat within this city’s territory.', requires: ['bishop'] },
  { id: 'layingOnOfHands', governorId: 'moksha', name: 'Laying On Of Hands', description: 'Your units heal fully in one turn within this city’s territory.', requires: ['bishop'] },
  { id: 'citadelOfGod', governorId: 'moksha', name: 'Citadel of God', description: 'Requires Grand Inquisitor or Laying On Of Hands; unlocks Patron Saint and Divine Architect.', requires: [], anyOf: ['grandInquisitor', 'layingOnOfHands'] },
  { id: 'divineArchitect', governorId: 'moksha', name: 'Divine Architect', description: 'Allows this city to purchase Districts with Faith.', requires: ['citadelOfGod'] },
  { id: 'patronSaint', governorId: 'moksha', name: 'Patron Saint', description: 'Apostles and Warrior Monks trained here gain an extra promotion when receiving their first promotion.', requires: ['citadelOfGod'] },
  { id: 'garrisonCommander', governorId: 'victor', name: 'Garrison Commander', description: 'Units defending within this city’s territory get +5 Combat Strength; other cities within 9 tiles gain +4 Loyalty per turn.', requires: ['redoubt'] },
  { id: 'defenseLogistics', governorId: 'victor', name: 'Defense Logistics', description: 'This city cannot be put under siege.', requires: ['redoubt'] },
];

/** The seven standard Governors plus Suleiman's Gathering Storm unique Governor. */
export const GOVERNORS: GovernorDefinition[] = [
  { id: 'amani', name: 'Amani (Diplomat)', basePromotion: 'messenger', establishmentTurns: 5 },
  { id: 'ibrahim', name: 'Ibrahim (Grand Vizier)', basePromotion: 'pasha', establishmentTurns: 3 },
  { id: 'liang', name: 'Liang (Surveyor)', basePromotion: 'guildmaster', establishmentTurns: 5 },
  { id: 'magnus', name: 'Magnus (Steward)', basePromotion: 'groundbreaker', establishmentTurns: 5 },
  { id: 'moksha', name: 'Moksha (Cardinal)', basePromotion: 'bishop', establishmentTurns: 5 },
  { id: 'pingala', name: 'Pingala (Educator)', basePromotion: 'librarian', establishmentTurns: 5 },
  { id: 'reyna', name: 'Reyna (Financier)', basePromotion: 'landAcquisition', establishmentTurns: 5 },
  { id: 'victor', name: 'Victor (Castellan)', basePromotion: 'redoubt', establishmentTurns: 3 },
];

export function governorDefinition(id: GovernorId): GovernorDefinition | undefined {
  return GOVERNORS.find((governor) => governor.id === id);
}

export function canRecruitGovernor(civ: Civ, id: GovernorId): boolean {
  return civ.alive && !civ.isCityState && civ.governorTitles > 0 &&
    (id !== 'ibrahim' || civ.civ === 'ottomans' && civ.leader === 'Suleiman') &&
    !(civ.governors ?? []).some((governor) => governor.id === id);
}

export function availableGovernorPromotions(civ: Civ, governorId: GovernorId): GovernorPromotionDefinition[] {
  if (governorId === 'ibrahim' && (civ.civ !== 'ottomans' || civ.leader !== 'Suleiman')) return [];
  const governor = civ.governors?.find((entry) => entry.id === governorId);
  if (!governor || civ.governorTitles < 1) return [];
  return GOVERNOR_PROMOTIONS.filter((promotion) => promotion.governorId === governorId &&
    !governor.promotions.includes(promotion.id) && promotion.requires.every((required) => governor.promotions.includes(required)) &&
    (!promotion.anyOf || promotion.anyOf.some((required) => governor.promotions.includes(required))));
}

export function promoteGovernor(civ: Civ, governorId: GovernorId, promotionId: string): { ok: boolean; reason?: string } {
  const promotion = availableGovernorPromotions(civ, governorId).find((entry) => entry.id === promotionId);
  if (!promotion) return { ok: false, reason: 'This Governor promotion is unavailable.' };
  civ.governorTitles -= 1;
  civ.governors!.find((entry) => entry.id === governorId)!.promotions.push(promotion.id);
  return { ok: true };
}

export function recruitGovernor(civ: Civ, id: GovernorId): { ok: boolean; reason?: string } {
  const def = governorDefinition(id);
  if (!def) return { ok: false, reason: 'Unknown Governor.' };
  if (id === 'ibrahim' && (civ.civ !== 'ottomans' || civ.leader !== 'Suleiman')) return { ok: false, reason: 'Only Suleiman’s Ottomans can recruit Ibrahim.' };
  if (!civ.alive || civ.isCityState) return { ok: false, reason: 'Only a living major civilization can recruit a Governor.' };
  if ((civ.governors ?? []).some((governor) => governor.id === id)) return { ok: false, reason: 'This Governor has already been recruited.' };
  if (civ.governorTitles < 1) return { ok: false, reason: 'You need an available Governor Title.' };
  civ.governorTitles -= 1;
  civ.governors ??= [];
  civ.governors.push({ id, promotions: [def.basePromotion] });
  return { ok: true };
}

/** Check an established Ibrahim promotion in a living foreign major Capital. */
export function hasIbrahimForeignCapitalPromotion(state: GameState, ottomanId: number, capitalOwnerId: number, promotionId: string): boolean {
  const city = state.cities.find((entry) => entry.owner === capitalOwnerId && entry.isCapital);
  const ottomans = getCiv(state, ottomanId);
  if (!city || !ottomans || !ottomans.alive || ottomans.civ !== 'ottomans' || ottomans.leader !== 'Suleiman' ||
      !gameHasExpansion(state, 'gatheringStorm') || ottomans.diplomacy[capitalOwnerId]?.war) return false;
  const entry = governorForCity(state, city.id);
  return !!entry && entry.civ.id === ottomanId && entry.governor.id === 'ibrahim' &&
    establishmentRemaining(entry.governor, city.id) <= 0 && entry.governor.promotions.includes(promotionId);
}

export function canAssignGovernor(state: GameState, civId: number, governorId: GovernorId, cityId: number): { ok: boolean; reason?: string } {
  const civ = getCiv(state, civId);
  const city = getCity(state, cityId);
  const governor = civ?.governors?.find((entry) => entry.id === governorId);
  if (!civ?.alive || civ.isCityState || !governor) return { ok: false, reason: 'Recruit this Governor before assigning them.' };
  if (governorId === 'ibrahim' && (civ.civ !== 'ottomans' || civ.leader !== 'Suleiman' || !gameHasExpansion(state, 'gatheringStorm'))) {
    return { ok: false, reason: 'Ibrahim is exclusive to Suleiman’s Ottomans in Gathering Storm.' };
  }
  if (!city) return { ok: false, reason: 'Unknown city.' };
  if (city.owner !== civId) {
    const target = getCiv(state, city.owner);
    if (governorId === 'amani') {
      if (!target?.isCityState) return { ok: false, reason: 'Amani may only be assigned abroad to a City-State.' };
      if (!target.alive || !civ.diplomacy[target.id]?.met) return { ok: false, reason: 'Amani can only be assigned to a living City-State you have met.' };
      if (civ.diplomacy[target.id]?.war) return { ok: false, reason: 'Amani cannot be assigned to a City-State you are at war with.' };
    } else if (governorId === 'ibrahim') {
      if (civ.civ !== 'ottomans' || civ.leader !== 'Suleiman' || !gameHasExpansion(state, 'gatheringStorm') ||
          !target?.alive || target.isCityState || !city.isCapital || !civ.diplomacy[target.id]?.met) {
        return { ok: false, reason: 'Ibrahim may only be assigned to a met, living major civilization’s Capital in Gathering Storm.' };
      }
      if (civ.diplomacy[target.id]?.war) return { ok: false, reason: 'Ibrahim cannot be assigned to a civilization you are at war with.' };
    } else return { ok: false, reason: 'Governors can only be assigned to your cities.' };
  }
  if (governor.assignedCityId === cityId) return { ok: false, reason: 'This Governor is already assigned there.' };
  return { ok: true };
}

export function assignGovernor(state: GameState, civId: number, governorId: GovernorId, cityId: number): { ok: boolean; reason?: string } {
  const check = canAssignGovernor(state, civId, governorId, cityId);
  if (!check.ok) return check;
  const civ = getCiv(state, civId)!;
  const governor = civ.governors!.find((entry) => entry.id === governorId)!;
  const duration = governorDefinition(governorId)!.establishmentTurns;
  if (governor.assignedCityId !== undefined) {
    governor.establishmentDecayByCity ??= {};
    governor.establishmentDecayByCity[governor.assignedCityId] = governor.establishmentTurnsRemaining ?? 0;
  }
  // Assigning a Governor to an occupied city returns its current Governor to the pool.
  for (const otherCiv of state.civs) {
    for (const otherGovernor of otherCiv.governors ?? []) {
      if (otherGovernor.assignedCityId !== cityId) continue;
      otherGovernor.establishmentDecayByCity ??= {};
      otherGovernor.establishmentDecayByCity[cityId] = otherGovernor.establishmentTurnsRemaining ?? 0;
      delete otherGovernor.assignedCityId;
      delete otherGovernor.establishmentTurnsRemaining;
    }
  }
  governor.assignedCityId = cityId;
  const priorProgress = governor.establishmentDecayByCity?.[cityId];
  governor.establishmentTurnsRemaining = priorProgress === undefined ? duration : Math.min(duration, Math.max(0, priorProgress));
  if (governor.establishmentDecayByCity) delete governor.establishmentDecayByCity[cityId];
  return { ok: true };
}

export function governorForCity(state: GameState, cityId: number): { civ: Civ; governor: Governor } | undefined {
  for (const civ of state.civs) {
    const governor = civ.governors?.find((entry) => entry.assignedCityId === cityId);
    if (governor) return { civ, governor };
  }
  for (const civ of state.civs) {
    const governor = civ.governors?.find((entry) => entry.establishmentDecayByCity?.[cityId] !== undefined &&
      entry.establishmentDecayByCity[cityId] < (governorDefinition(entry.id)?.establishmentTurns ?? 0));
    if (governor) return { civ, governor };
  }
  return undefined;
}

function establishmentRemaining(entry: Governor, cityId: number): number {
  return entry.assignedCityId === cityId
    ? entry.establishmentTurnsRemaining ?? 0
    : entry.establishmentDecayByCity?.[cityId] ?? Infinity;
}

export function hasEstablishedGovernor(state: GameState, cityId: number): boolean {
  const entry = governorForCity(state, cityId);
  return !!entry && establishmentRemaining(entry.governor, cityId) <= 0;
}

export function hasGovernorPromotion(state: GameState, cityId: number, governorId: GovernorId, promotionId: string): boolean {
  const entry = governorForCity(state, cityId);
  return !!entry && entry.governor.id === governorId && entry.civ.id === getCity(state, cityId)?.owner &&
    establishmentRemaining(entry.governor, cityId) <= 0 && entry.governor.promotions.includes(promotionId);
}

/** Amani's City-State promotions remain active while she is established abroad. */
export function hasAmaniCityStatePromotion(state: GameState, civId: number, cityStateId: number, promotionId: string): boolean {
  const civ = getCiv(state, civId);
  const cityState = getCiv(state, cityStateId);
  if (!civ || !cityState?.alive || !cityState.isCityState || civ.diplomacy[cityStateId]?.war) return false;
  const city = state.cities.find((entry) => entry.owner === cityStateId);
  if (!city) return false;
  const entry = governorForCity(state, city.id);
  return !!entry && entry.civ.id === civId && entry.governor.id === 'amani' &&
    establishmentRemaining(entry.governor, city.id) <= 0 && entry.governor.promotions.includes(promotionId);
}

/** Roosevelt Corollary: an Envoy assigned while America has an active route to that City-State counts twice. */
export function envoyAssignmentMultiplier(state: GameState, civId: number, cityStateId: number): number {
  const civ = getCiv(state, civId);
  const cityState = getCiv(state, cityStateId);
  if (!civ || civ.civ !== 'america' || civ.leader !== 'Teddy Roosevelt' ||
      civ.leaderVariantId === 'teddyBullMoose' || !cityState?.isCityState) return 1;
  const hasRoute = civ.tradeRoutes.some((route) => state.cities.some((city) =>
    city.id === route.toCity && city.owner === cityStateId));
  return hasRoute ? 2 : 1;
}

/** Envoys contributed by an established Amani assigned to this City-State. */
export function effectiveEnvoyCount(state: GameState, civId: number, cityStateId: number, assigned?: number): number {
  const civ = getCiv(state, civId);
  const cityState = getCiv(state, cityStateId);
  const sent = assigned ?? civ?.envoysSent[cityStateId] ?? 0;
  if (!civ || !cityState?.alive || !cityState.isCityState || civ.diplomacy[cityStateId]?.war) {
    return sent;
  }
  const city = state.cities.find((entry) => entry.owner === cityStateId);
  const amani = civ.governors?.find((entry) => entry.id === 'amani' &&
    (entry.assignedCityId === city?.id || entry.establishmentDecayByCity?.[city?.id ?? -1] !== undefined));
  const remaining = amani && city
    ? amani.assignedCityId === city.id ? amani.establishmentTurnsRemaining ?? 0 : amani.establishmentDecayByCity?.[city.id] ?? Infinity
    : Infinity;
  const established = !!amani && remaining <= 0;
  const count = sent + (established ? 2 : 0);
  return established && amani?.promotions.includes('puppeteer') ? count * 2 : count;
}

export function processGovernors(state: GameState): void {
  for (const civ of state.civs) {
    for (const governor of civ.governors ?? []) {
      if (governor.assignedCityId === undefined) continue;
      const city = getCity(state, governor.assignedCityId);
      const targetOwner = city && getCiv(state, city.owner);
      const validOwner = city?.owner === civ.id || governor.id === 'amani' && !!targetOwner?.alive &&
        !!targetOwner.isCityState && !!civ.diplomacy[targetOwner.id]?.met && !civ.diplomacy[targetOwner.id]?.war ||
      governor.id === 'ibrahim' && civ.civ === 'ottomans' && civ.leader === 'Suleiman' && gameHasExpansion(state, 'gatheringStorm') &&
        !!targetOwner?.alive && !targetOwner.isCityState && !!city?.isCapital &&
        !!civ.diplomacy[targetOwner.id]?.met && !civ.diplomacy[targetOwner.id]?.war;
      if (!city || !validOwner) {
        if (governor.establishmentDecayByCity) delete governor.establishmentDecayByCity[governor.assignedCityId];
        delete governor.assignedCityId;
        delete governor.establishmentTurnsRemaining;
        continue;
      }
      if ((governor.establishmentTurnsRemaining ?? 0) > 0) {
        governor.establishmentTurnsRemaining = Math.max(0, (governor.establishmentTurnsRemaining ?? 0) - 1);
      }
      if (governor.establishmentDecayByCity) delete governor.establishmentDecayByCity[city.id];
    }
    for (const governor of civ.governors ?? []) {
      if (!governor.establishmentDecayByCity) continue;
      for (const [rawCityId, remaining] of Object.entries(governor.establishmentDecayByCity)) {
        const cityId = Number(rawCityId);
        const duration = governorDefinition(governor.id)?.establishmentTurns ?? 0;
        const next = Math.min(duration, remaining + 1);
        if (next >= duration || !getCity(state, cityId)) delete governor.establishmentDecayByCity[cityId];
        else governor.establishmentDecayByCity[cityId] = next;
      }
      if (Object.keys(governor.establishmentDecayByCity).length === 0) delete governor.establishmentDecayByCity;
    }
  }
}

export function governorDisplayName(id: GovernorId): string {
  return governorDefinition(id)?.name ?? id;
}
