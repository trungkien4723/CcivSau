import type { ProjectDef } from '../types';

export const PROJECTS: ProjectDef[] = [
  {
    id: 'campusResearchGrants', name: 'Campus Research Grants', cost: 120, tech: 'writing', district: 'campus',
    effect: 'science', amount: 80, repeatable: true,
    desc: 'Convert production into Science for your empire. Repeatable.',
  },
  {
    id: 'breadAndCircuses', name: 'Bread and Circuses', cost: 120, civic: 'gamesRecreation', district: 'theaterSquare',
    effect: 'culture', amount: 80, repeatable: true,
    desc: 'Convert production into Culture. Repeatable.',
  },
  {
    id: 'townCharters', name: 'Town Charters', cost: 120, tech: 'currency', district: 'commercialHub',
    effect: 'gold', amount: 100, repeatable: true,
    desc: 'Convert production into Gold. Repeatable.',
  },
  {
    id: 'prayer', name: 'Prayer', cost: 120, tech: 'astrology', district: 'holySite',
    effect: 'faith', amount: 80, repeatable: true,
    desc: 'Convert production into Faith. Repeatable.',
  },
  {
    id: 'spaceSatellite', name: 'Launch Earth Satellite', cost: 1000, tech: 'rocketry', district: 'spaceport',
    effect: 'spaceSatellite', space: true,
    desc: 'Launch a satellite into orbit. The first step of the Science Victory.',
  },
  {
    id: 'spaceMoon', name: 'Launch Moon Landing', cost: 1500, tech: 'satellites', district: 'spaceport',
    effect: 'spaceMoon', space: true,
    desc: 'Land humans on the Moon. The second step of the Science Victory.',
  },
  {
    id: 'spaceMars', name: 'Launch Mars Colony', cost: 2200, tech: 'nuclearFusion', district: 'spaceport',
    effect: 'spaceMars', space: true,
    desc: 'Establish a colony on Mars. Completing all three space projects wins a Science Victory.',
  },
];

export const PROJECT_BY_ID: Record<string, ProjectDef> = Object.fromEntries(PROJECTS.map((p) => [p.id, p]));
