import type { Age, Civ, Era } from './types';
import { eraIndex } from './types';

export interface DedicationDef {
  id: string;
  name: string;
  firstEra: Era;
  lastEra: Era;
  normalEffect: string;
  goldenEffect: string;
}

/** Standard Gathering Storm Age Dedications; Dramatic Ages cards are separate rules. */
export const DEDICATIONS: DedicationDef[] = [
  { id: 'monumentality', name: 'Monumentality', firstEra: 'classical', lastEra: 'renaissance',
    normalEffect: '+1 Era Score for each new Specialty District.',
    goldenEffect: '+2 Builder Movement; Faith purchases for civilian units; Settlers and Builders cost 30% less Gold and Faith.' },
  { id: 'penBrushVoice', name: 'Pen, Brush, and Voice', firstEra: 'classical', lastEra: 'medieval',
    normalEffect: '+1 Era Score per Inspiration and per building with a Great Work slot.',
    goldenEffect: 'Inspirations provide an additional 10% of Civic costs; +1 Culture per Specialty District in each city.' },
  { id: 'freeInquiry', name: 'Free Inquiry', firstEra: 'classical', lastEra: 'medieval',
    normalEffect: '+1 Era Score per Eureka and per building with a base Science yield.',
    goldenEffect: 'Eurekas provide an additional 10% of Technology costs; Commercial Hub and Harbor Gold adjacency also provides Science.' },
  { id: 'exodusEvangelists', name: 'Exodus of the Evangelists', firstEra: 'classical', lastEra: 'renaissance',
    normalEffect: '+2 Era Score the first time each city is converted to your founded Religion.',
    goldenEffect: '+2 Movement to Missionaries, Apostles, and Inquisitors; newly trained units gain +2 charges; +4 Great Prophet points per turn.' },
  { id: 'reformCoinage', name: 'Reform the Coinage', firstEra: 'renaissance', lastEra: 'modern',
    normalEffect: '+1 Era Score per completed Trade Route.',
    goldenEffect: 'Traders cannot be plundered; international routes provide +3 Gold per Specialty District in the foreign city.' },
  { id: 'hicSuntDracones', name: 'Hic Sunt Dracones', firstEra: 'renaissance', lastEra: 'modern',
    normalEffect: '+3 Era Score per newly discovered Continent or Natural Wonder; +1 per non-Barbarian naval unit killed.',
    goldenEffect: '+3 starting Population for cities settled on another continent; +2 Movement for naval and embarked units; +2 Loyalty per turn to cities off the original Capital continent.' },
  { id: 'heartbeatSteam', name: 'Heartbeat of Steam', firstEra: 'industrial', lastEra: 'modern',
    normalEffect: '+2 Era Score per Industrial-or-later building constructed.',
    goldenEffect: '+10% Production toward Industrial-or-later Wonders; Campus Science adjacency also provides Production.' },
  { id: 'toArms', name: 'To Arms!', firstEra: 'industrial', lastEra: 'atomic',
    normalEffect: '+1 Era Score per non-Barbarian Corps killed and +2 per non-Barbarian Army killed.',
    goldenEffect: 'Unlocks a special Casus Belli with 75% less warmongering penalties than Formal War; +15% Production toward military units.' },
  { id: 'bodyguardLies', name: 'Bodyguard of Lies', firstEra: 'atomic', lastEra: 'future',
    normalEffect: '+1 Era Score per successful offensive Spy operation.',
    goldenEffect: 'Spies establish presence instantly in enemy cities; offensive missions take 25% less time.' },
  { id: 'skyStars', name: 'Sky and Stars', firstEra: 'atomic', lastEra: 'future',
    normalEffect: '+1 Era Score per Aerodrome building and per Great Person earned or purchased.',
    goldenEffect: 'Atomic: Eurekas for Advanced Flight, Nuclear Fission and Rocketry. Information: Eurekas for Satellites, Robotics, Nuclear Fusion and Nanotechnology. Future: Eurekas for Smart Materials, Predictive Systems and Offworld Mission. Air units gain +100% XP.' },
  { id: 'wishYouWereHere', name: 'Wish You Were Here', firstEra: 'atomic', lastEra: 'future',
    normalEffect: '+1 Era Score per Artifact extracted.',
    goldenEffect: 'Cities with Governors receive +50% Tourism from World Wonders; National Park Tourism is doubled.' },
  { id: 'automatonWarfare', name: 'Automaton Warfare', firstEra: 'information', lastEra: 'future',
    normalEffect: '+1 Era Score per non-Barbarian unit killed by a Giant Death Robot.',
    goldenEffect: 'Grants a Giant Death Robot in the Capital, +3 Uranium per turn, and +1 Uranium per turn from Uranium mines.' },
];

export const DEDICATION_BY_ID = Object.fromEntries(DEDICATIONS.map((entry) => [entry.id, entry])) as Record<string, DedicationDef>;

export function dedicationsAvailableInEra(era: Era): DedicationDef[] {
  const index = eraIndex(era);
  return DEDICATIONS.filter((entry) => index >= eraIndex(entry.firstEra) && index <= eraIndex(entry.lastEra));
}

export function requiredDedicationCount(age: Age): number {
  return age === 'heroic' ? 3 : 1;
}

export function hasAgeDedication(civ: Civ, id: string): boolean {
  return civ.ageDedications?.includes(id) ?? false;
}

/** Georgia retains the Normal-Age Era Score rider on its Golden/Heroic Dedications. */
export function normalAgeDedicationApplies(civ: Civ, id: string): boolean {
  return hasAgeDedication(civ, id) && (civ.age === 'normal' || civ.age === 'dark' ||
    civ.civ === 'georgia' && (civ.age === 'golden' || civ.age === 'heroic'));
}

export function goldenAgeDedicationApplies(civ: Civ, id: string): boolean {
  return (civ.age === 'golden' || civ.age === 'heroic') && hasAgeDedication(civ, id);
}

/** Eurekas granted by Sky and Stars in the selected World Era. */
export function skyAndStarsEurekas(era: Era): string[] {
  if (era === 'atomic') return ['advancedFlight', 'nuclearFission', 'rocketry'];
  if (era === 'information') return ['satellites', 'robotics', 'nuclearFusion', 'nanotechnology'];
  if (era === 'future') return ['smartMaterials', 'predictiveSystems', 'offworldMission'];
  return [];
}
