/**
 * PSA population adapter.
 * The demo path returns a seeded ladder and does not read env or call the network.
 * The PSA path returns not configured. Key checks live in `api/population/psa.ts` only.
 */

export const PSA_POPULATION_ENV = 'PSA_API_KEY';

export type PopulationSource = 'demo_synthetic' | 'psa';
export type PopulationStatus = 'ok' | 'not_configured';

export interface PopulationQuery {
  cardId: string;
  grade?: string | null;
  source?: 'demo' | 'demo_synthetic' | 'psa';
}

export interface PopulationReport {
  status: PopulationStatus;
  source: PopulationSource;
  cardId: string;
  configured: boolean;
  popAtGrade: number | null;
  popHigher: number | null;
  totalPop: number | null;
  gemRate: number | null;
  gradeLabel: string | null;
  message: string;
}

const LADDER = ['PSA 10', 'PSA 9', 'PSA 8', 'PSA 7'] as const;

const DEMO_MESSAGE =
  'Demo population estimate for this card. Not a PSA population report. No request was sent.';

const PSA_NOT_CONFIGURED_MESSAGE =
  'PSA population is not configured. No request was sent.';

function fnv32(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function demoLadder(cardId: string): Record<(typeof LADDER)[number], number> {
  const hash = fnv32(cardId);
  return {
    'PSA 10': 12 + (hash % 220),
    'PSA 9': 80 + ((hash >>> 8) % 900),
    'PSA 8': 140 + ((hash >>> 16) % 1200),
    'PSA 7': 90 + ((hash >>> 24) % 700),
  };
}

function matchGrade(grade: string | null | undefined, ladder: readonly string[]): string | null {
  const wanted = (grade ?? '').trim().toLowerCase();
  if (!wanted) return null;
  return ladder.find((label) => label.toLowerCase() === wanted) ?? null;
}

export function readDemoPopulation(cardId: string, grade?: string | null): PopulationReport {
  const ladder = demoLadder(cardId);
  const matched = matchGrade(grade, LADDER);
  const totalPop = LADDER.reduce((sum, label) => sum + ladder[label], 0);
  const gemRate = totalPop === 0 ? null : Math.round((ladder['PSA 10'] / totalPop) * 1000) / 1000;
  let popAtGrade: number | null = null;
  let popHigher: number | null = null;
  if (matched) {
    const index = LADDER.indexOf(matched as (typeof LADDER)[number]);
    popAtGrade = ladder[matched as (typeof LADDER)[number]];
    popHigher = LADDER.slice(0, index).reduce((sum, label) => sum + ladder[label], 0);
  }
  return {
    status: 'ok',
    source: 'demo_synthetic',
    cardId,
    configured: true,
    popAtGrade,
    popHigher,
    totalPop,
    gemRate,
    gradeLabel: matched,
    message: DEMO_MESSAGE,
  };
}

/** PSA stub. Does not read `PSA_API_KEY` and does not call the network. */
export function readPsaPopulation(cardId: string): PopulationReport {
  return {
    status: 'not_configured',
    source: 'psa',
    cardId,
    configured: false,
    popAtGrade: null,
    popHigher: null,
    totalPop: null,
    gemRate: null,
    gradeLabel: null,
    message: PSA_NOT_CONFIGURED_MESSAGE,
  };
}

export function readPopulation(query: PopulationQuery): PopulationReport {
  if (query.source === 'psa') return readPsaPopulation(query.cardId);
  return readDemoPopulation(query.cardId, query.grade);
}
