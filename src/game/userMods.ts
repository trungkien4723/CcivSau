import type { Mods } from './types';

export interface UserModDefinition {
  id: string;
  name: string;
  version: string;
  description?: string;
  modifiers?: Partial<Mods>;
  civilizations?: Record<string, Partial<Mods>>;
}

const MODIFIER_KEYS = new Set<keyof Mods>([
  'cityFood', 'cityProduction', 'cityGold', 'cityScience', 'cityCulture', 'cityFaith',
  'foodPct', 'productionPct', 'goldPct', 'sciencePct', 'culturePct', 'faithPct',
  'empireGold', 'empireScience', 'empireCulture', 'empireFaith', 'housing', 'amenities',
  'amenityYieldBonusPct', 'combat', 'vsDifferentReligion', 'pillageYieldPct', 'tradeRoutePlunderPct',
  'seaTradeRoutePlunderPct', 'landFlankingBonusPct', 'navalFlankingBonusPct', 'supportBonusPct',
  'navalOceanAccess', 'tradeRouteYieldPct', 'productionPerCommercialHubEncampmentPct',
  'culturePerSpecialtyDistrict', 'rangedCombat', 'cityDefense', 'loyaltyIfGarrisoned', 'cityRangedCombat',
  'unitProductionPct', 'militaryUnitProductionPct', 'siegeUnitProductionPct', 'rangedUnitProductionPct',
  'navalRangedProductionPct', 'navalRaiderProductionPct', 'antiCavalryProductionPct', 'supportUnitProductionPct',
  'settlerProductionPct', 'builderProductionPct', 'districtProductionPct', 'wonderProductionPct',
  'buildingProductionPct', 'projectProductionPct', 'districtProjectYieldPct', 'tradeRoutes', 'tradeGold',
  'tradeScience', 'tradeCulture', 'tradeFaith', 'greatPeoplePct', 'greatScientistPoints', 'greatProphetPoints',
  'greatGeneralPoints', 'greatEngineerPoints', 'greatEngineerPerWorkshop', 'greatScientistPerUniversity',
  'greatScientistPerResearchLab', 'greatEngineerPerFactory', 'greatEngineerPerPowerPlant', 'tourismPct',
  'tradeRouteTourismPct', 'workshopCulture', 'relicFaithPct', 'movement', 'navalMovement', 'sight',
  'builderCharges', 'militaryEngineerCharges', 'militaryEngineerProductionPct', 'borderGrowthPct', 'growthPct',
  'maintenance', 'unitCostPct', 'eurekaPct', 'inspirationPct', 'eraScore', 'influencePoints',
  'goldPurchaseDiscount', 'tilePurchaseDiscount', 'faithPurchaseDiscount', 'warWearinessReductionPct',
  'unitUpgradeDiscount', 'unitUpgradeResourceDiscount', 'vsCity', 'vsBarbarians', 'heal', 'extraWildcard',
  'extraMilitary', 'extraEconomic', 'extraDiplomatic', 'firstStrikeDamage', 'greatGeneralPct', 'greatScientistPct',
]);

function cleanModifiers(value: unknown): Partial<Mods> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const clean: Record<string, number> = {};
  for (const [key, amount] of Object.entries(value)) {
    if (MODIFIER_KEYS.has(key as keyof Mods) && typeof amount === 'number' && Number.isFinite(amount)) {
      clean[key as keyof Mods] = amount;
    }
  }
  return clean as Partial<Mods>;
}

function parseDefinition(value: unknown): UserModDefinition | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(raw.id) ||
      typeof raw.name !== 'string' || typeof raw.version !== 'string') return undefined;
  const civilizations: Record<string, Partial<Mods>> = {};
  if (raw.civilizations && typeof raw.civilizations === 'object' && !Array.isArray(raw.civilizations)) {
    for (const [civId, modifiers] of Object.entries(raw.civilizations)) {
      const clean = cleanModifiers(modifiers);
      if (clean) civilizations[civId] = clean;
    }
  }
  return {
    id: raw.id,
    name: raw.name.slice(0, 80),
    version: raw.version.slice(0, 32),
    description: typeof raw.description === 'string' ? raw.description.slice(0, 240) : undefined,
    modifiers: cleanModifiers(raw.modifiers),
    civilizations,
  };
}

const discovered = import.meta.glob('../../mods/*/mod.json', { eager: true, import: 'default' });
const byId = new Map<string, UserModDefinition>();
for (const raw of Object.values(discovered)) {
  const definition = parseDefinition(raw);
  if (definition && !byId.has(definition.id)) byId.set(definition.id, definition);
}

export const USER_MODS = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
export const USER_MOD_IDS = USER_MODS.map((mod) => mod.id);

export function addUserModModifiers(target: Mods, enabledIds: string[] | undefined, civId: string): Mods {
  if (!enabledIds?.length) return target;
  for (const id of enabledIds) {
    const mod = byId.get(id);
    if (!mod) continue;
    for (const source of [mod.modifiers, mod.civilizations?.[civId]]) {
      if (!source) continue;
      for (const [key, amount] of Object.entries(source)) {
        if (typeof amount === 'number') {
          const modKey = key as keyof Mods;
          const targetRecord = target as Record<string, number | undefined>;
          targetRecord[modKey] = (targetRecord[modKey] ?? 0) + amount;
        }
      }
    }
  }
  return target;
}
