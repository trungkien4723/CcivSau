import type { SelectableVictoryType } from '../types';
import type { CIV_BY_ID } from './civs';

export type AIVictoryBias = Partial<Record<Exclude<SelectableVictoryType, 'score'>, number>>;
export interface AIVictoryProfile {
  /** Strategic strengths from the civilization's shared ability and unique kit. */
  civilization: AIVictoryBias;
  /** Additional strengths from the selected leader's distinct ability. */
  leaders?: Record<string, AIVictoryBias>;
}

/**
 * Soft strategic priors inferred from implemented abilities and unique content.
 * These are starting weights, not forced victory choices: game state, yields,
 * military position, research routes, and victory progress still decide the plan.
 * Values are deliberately small relative to a live war or actual victory progress.
 */
export const AI_VICTORY_PROFILES: Record<string, AIVictoryProfile> = {
  rome: { civilization: { domination: 1.0, culture: 0.25 }, leaders: { juliusCaesar: { domination: 1.0 } } },
  egypt: { civilization: { culture: 1.0, domination: 0.5 }, leaders: { ramsesII: { culture: 1.25 }, cleopatraPtolemaic: { culture: 0.5 } } },
  greece: { civilization: { culture: 1.0 }, leaders: { gorgo: { domination: 0.8, culture: 0.6 } } },
  china: { civilization: { science: 0.75, culture: 0.5 }, leaders: {
    qinUnifier: { domination: 0.8 }, kublaiKhan: { science: 0.4, diplomatic: 0.5 },
    wuZetian: { science: 0.6, culture: 0.4, religion: 0.3 }, yongle: { science: 0.8, culture: 0.6 },
  } },
  japan: { civilization: { culture: 0.8, domination: 0.5 }, leaders: { tokugawa: { science: 0.8, culture: 0.8, diplomatic: 0.4 } } },
  america: { civilization: { culture: 1.0, diplomatic: 0.6 }, leaders: {
    teddyBullMoose: { science: 0.8, culture: 1.0 }, abrahamLincoln: { domination: 0.9 },
  } },
  england: { civilization: { culture: 1.0, domination: 0.5, diplomatic: 0.5 }, leaders: {
    eleanorAquitaine: { culture: 1.0 }, elizabethI: { domination: 0.5, diplomatic: 0.6 },
    victoriaAgeOfSteam: { science: 0.6, domination: 0.4 },
  } },
  france: { civilization: { culture: 2.0 }, leaders: {
    catherineMagnificence: { culture: 1.0 }, eleanorAquitaine: { culture: 1.0 },
  } },
  germany: { civilization: { science: 0.5, domination: 0.5 }, leaders: { ludwigII: { culture: 1.25 } } },
  hungary: { civilization: { domination: 1.0, diplomatic: 0.5 } },
  russia: { civilization: { religion: 2.5, culture: 0.5 } },
  india: { civilization: { religion: 1.0 }, leaders: { chandragupta: { domination: 1.25 } } },
  aztec: { civilization: { domination: 1.25 } },
  mongolia: { civilization: { domination: 2.0, diplomatic: 0.5 }, leaders: { kublaiKhan: { domination: 0.5, science: 0.3 } } },
  brazil: { civilization: { culture: 2.0 } },
  arabia: { civilization: { religion: 1.25, science: 0.75 }, leaders: { saladinSultan: { religion: 0.5, science: 0.4 } } },
  norway: { civilization: { domination: 0.8 }, leaders: { haraldVarangian: { domination: 0.9, diplomatic: 0.4 } } },
  scythia: { civilization: { domination: 2.0 } },
  babylon: { civilization: { science: 2.25 } },
  spain: { civilization: { religion: 1.25, domination: 0.5 } },
  sumeria: { civilization: { domination: 1.5, diplomatic: 0.5 } },
  kongo: { civilization: { culture: 1.75 }, leaders: { nzingaMbande: { culture: 0.8 } } },
  persia: { civilization: { domination: 0.8, culture: 0.5, diplomatic: 0.5 }, leaders: { naderShah: { domination: 1.0 } } },
  vietnam: { civilization: { culture: 1.25, domination: 0.5 } },
  inca: { civilization: { science: 0.5, domination: 0.25 } },
  korea: { civilization: { science: 2.25 }, leaders: { sejong: { science: 1.0 } } },
  australia: { civilization: { science: 0.8, culture: 0.5 } },
  canada: { civilization: { diplomatic: 2.25, culture: 0.5 } },
  zulu: { civilization: { domination: 2.25 } },
  poland: { civilization: { religion: 0.8, culture: 0.5 } },
  cree: { civilization: { diplomatic: 1.25, culture: 0.25 } },
  netherlands: { civilization: { culture: 0.8, diplomatic: 0.6 } },
  georgia: { civilization: { religion: 2.0, diplomatic: 0.5 } },
  scotland: { civilization: { science: 1.5 } },
  mapuche: { civilization: { domination: 1.5, culture: 0.5 } },
  macedon: { civilization: { domination: 2.25 } },
  nubia: { civilization: { domination: 0.8, science: 0.5 } },
  khmer: { civilization: { religion: 2.0, culture: 0.5 } },
  indonesia: { civilization: { religion: 1.0, culture: 0.5, diplomatic: 0.4 } },
  maori: { civilization: { culture: 1.25, science: 0.4 } },
  mali: { civilization: { religion: 1.0, diplomatic: 1.0 }, leaders: { sundiataKeita: { culture: 0.8, diplomatic: 0.4 } } },
  sweden: { civilization: { culture: 2.0, diplomatic: 1.0 } },
  ottomans: { civilization: { domination: 2.0 }, leaders: { suleimanMagnificent: { domination: 0.5, science: 0.5 } } },
  phoenicia: { civilization: { diplomatic: 1.0, culture: 0.25 } },
  portugal: { civilization: { diplomatic: 1.75, science: 0.5 } },
  ethiopia: { civilization: { religion: 1.75, science: 0.5 } },
  maya: { civilization: { science: 1.0, culture: 0.25 } },
  granColombia: { civilization: { domination: 1.75 } },
  byzantium: { civilization: { domination: 1.5, religion: 1.25 }, leaders: { theodora: { religion: 1.0, culture: 0.8 } } },
  gaul: { civilization: { culture: 0.8, domination: 0.5 } },
} satisfies Record<keyof typeof CIV_BY_ID, AIVictoryProfile>;

