/**
 * Seeded sold-comp tape. Every print is synthetic (`demo_synthetic`).
 * Book card ids match `data/prepopulatedCards.json` and `lib/analytics/demoTape.ts`.
 */
import { DEMO_COMP_SOURCE, soldCompSchema, type Grader, type SoldComp } from './schema.js';

const MONTHS = [
  '2026-06-01T00:00:00.000Z',
  '2026-07-01T00:00:00.000Z',
  '2026-08-01T00:00:00.000Z',
  '2026-09-01T00:00:00.000Z',
  '2026-10-01T00:00:00.000Z',
  '2026-11-15T00:00:00.000Z',
] as const;

const SALE_CYCLE = ['auction', 'buy_it_now', 'accepted_best_offer'] as const;

interface CardSpec {
  cardId: string;
  player: string;
  year: number;
  set: string;
  sport: SoldComp['sport'];
  league: SoldComp['league'];
  grader: Grader;
  grade: string | null;
  position?: string;
  rookie?: boolean;
  monthly: readonly number[];
  outlier?: { price: number; soldAt: string };
}

const SPECS: readonly CardSpec[] = [
  {
    cardId: '11',
    player: 'Riley Greene',
    year: 2019,
    set: 'Silver /499',
    sport: 'Baseball',
    league: 'MiLB',
    grader: 'PSA',
    grade: '9',
    monthly: [900, 1100, 1400, 1600, 1800, 2000],
    outlier: { price: 20000, soldAt: '2026-11-20T00:00:00.000Z' },
  },
  {
    cardId: '15',
    player: 'CJ Abrams',
    year: 2019,
    set: 'Silver /499',
    sport: 'Baseball',
    league: 'MiLB',
    grader: 'RAW',
    grade: null,
    monthly: [100, 100, 100, 100, 100, 100],
  },
  {
    cardId: '5',
    player: 'Julio Rodriguez',
    year: 2019,
    set: 'Paper',
    sport: 'Baseball',
    league: 'MiLB',
    grader: 'RAW',
    grade: null,
    monthly: [400, 380, 360, 330, 300, 280],
  },
  {
    cardId: '48',
    player: 'Jairo Pomares',
    year: 2021,
    set: 'Speckle /299',
    sport: 'Baseball',
    league: 'MiLB',
    grader: 'RAW',
    grade: null,
    monthly: [100, 108, 116, 124, 132, 140],
  },
  {
    cardId: 'idx-wemby',
    player: 'Victor Wembanyama',
    year: 2023,
    set: 'Demo Prizm',
    sport: 'Basketball',
    league: 'NBA',
    grader: 'PSA',
    grade: '10',
    rookie: true,
    monthly: [400, 420, 440, 460, 490, 520],
  },
  {
    cardId: 'idx-miller',
    player: 'Brandon Miller',
    year: 2023,
    set: 'Demo Prizm',
    sport: 'Basketball',
    league: 'NBA',
    grader: 'PSA',
    grade: '10',
    rookie: true,
    monthly: [80, 78, 76, 74, 72, 70],
  },
  {
    cardId: 'idx-scoot',
    player: 'Scoot Henderson',
    year: 2023,
    set: 'Demo Prizm',
    sport: 'Basketball',
    league: 'NBA',
    grader: 'PSA',
    grade: '10',
    rookie: true,
    monthly: [60, 62, 63, 65, 67, 70],
  },
  {
    cardId: 'idx-cwilliams',
    player: 'Caleb Williams',
    year: 2024,
    set: 'Demo Prizm',
    sport: 'Football',
    league: 'NFL',
    grader: 'PSA',
    grade: '10',
    position: 'QB',
    rookie: true,
    monthly: [200, 210, 220, 230, 240, 250],
  },
  {
    cardId: 'idx-maye',
    player: 'Drake Maye',
    year: 2024,
    set: 'Demo Prizm',
    sport: 'Football',
    league: 'NFL',
    grader: 'PSA',
    grade: '10',
    position: 'QB',
    rookie: true,
    monthly: [90, 92, 94, 96, 98, 100],
  },
  {
    cardId: 'idx-daniels',
    player: 'Jayden Daniels',
    year: 2024,
    set: 'Demo Prizm',
    sport: 'Football',
    league: 'NFL',
    grader: 'PSA',
    grade: '10',
    position: 'QB',
    rookie: true,
    monthly: [150, 155, 165, 175, 185, 200],
  },
  {
    cardId: 'idx-mantle',
    player: 'Mickey Mantle',
    year: 1952,
    set: 'Demo Topps',
    sport: 'Baseball',
    league: 'MLB',
    grader: 'PSA',
    grade: '5',
    monthly: [1000, 1010, 1030, 1050, 1070, 1100],
  },
  {
    cardId: 'idx-mays',
    player: 'Willie Mays',
    year: 1951,
    set: 'Demo Bowman',
    sport: 'Baseball',
    league: 'MLB',
    grader: 'PSA',
    grade: '5',
    monthly: [400, 410, 420, 430, 440, 450],
  },
  {
    cardId: 'idx-aaron',
    player: 'Hank Aaron',
    year: 1954,
    set: 'Demo Topps',
    sport: 'Baseball',
    league: 'MLB',
    grader: 'PSA',
    grade: '6',
    monthly: [300, 304, 308, 312, 320, 330],
  },
  {
    cardId: 'idx-thin-anchor',
    player: 'Index Thin',
    year: 2023,
    set: 'Demo Paper',
    sport: 'Baseball',
    league: 'MLB',
    grader: 'PSA',
    grade: '10',
    monthly: [100, 110, 120, 130, 140, 150],
  },
  {
    cardId: 'idx-thin',
    player: 'Index Thin',
    year: 2024,
    set: 'Demo Paper',
    sport: 'Baseball',
    league: 'MLB',
    grader: 'PSA',
    grade: '9',
    monthly: [80],
  },
  {
    cardId: 'wemby-silver',
    player: 'Victor Wembanyama',
    year: 2023,
    set: 'Prizm',
    sport: 'Basketball',
    league: 'NBA',
    grader: 'PSA',
    grade: '10',
    monthly: [300, 300, 300, 300, 300, 300],
  },
  {
    cardId: 'ohtani-update',
    player: 'Shohei Ohtani',
    year: 2018,
    set: 'Topps Update',
    sport: 'Baseball',
    league: 'MLB',
    grader: 'PSA',
    grade: '10',
    monthly: [800, 820, 840, 860, 900, 940],
  },
  {
    cardId: 'ohtani-chrome',
    player: 'Shohei Ohtani',
    year: 2024,
    set: 'Topps Chrome',
    sport: 'Baseball',
    league: 'MLB',
    grader: 'PSA',
    grade: '10',
    monthly: [500, 510, 520, 530, 540, 560],
  },
  {
    cardId: 'clark-prizm',
    player: 'Caitlin Clark',
    year: 2024,
    set: 'Prizm',
    sport: 'Basketball',
    league: 'Other',
    grader: 'PSA',
    grade: '10',
    rookie: true,
    monthly: [200, 210, 220, 230, 240, 250],
  },
  {
    cardId: 'riley-chrome',
    player: 'Riley Greene',
    year: 2024,
    set: 'Topps Chrome',
    sport: 'Baseball',
    league: 'MLB',
    grader: 'PSA',
    grade: '9',
    monthly: [1500, 1500, 1500, 1500, 1500, 1500],
  },
  {
    cardId: 'trout-update',
    player: 'Mike Trout',
    year: 2011,
    set: 'Topps Update',
    sport: 'Baseball',
    league: 'MLB',
    grader: 'PSA',
    grade: '9',
    monthly: [4000, 4020, 4040, 4060, 4080, 4100],
  },
];

const VENUES = ['Demo marketplace', 'Demo auction', 'Demo show table'] as const;

function buildSale(
  spec: CardSpec,
  price: number,
  soldAt: string,
  saleType: SoldComp['saleType'],
  index: number,
): SoldComp {
  return soldCompSchema.parse({
    cardId: spec.cardId,
    player: spec.player,
    year: spec.year,
    set: spec.set,
    sport: spec.sport,
    league: spec.league,
    grader: spec.grader,
    grade: spec.grade,
    ...(spec.position ? { position: spec.position } : {}),
    rookie: spec.rookie ?? false,
    price,
    soldAt,
    venue: VENUES[index % VENUES.length] ?? VENUES[0],
    saleType,
    source: DEMO_COMP_SOURCE,
  });
}

function buildCard(spec: CardSpec): SoldComp[] {
  const sales = spec.monthly.map((price, index) =>
    buildSale(spec, price, MONTHS[index] ?? MONTHS[MONTHS.length - 1], SALE_CYCLE[index % SALE_CYCLE.length], index),
  );
  if (spec.outlier) sales.push(buildSale(spec, spec.outlier.price, spec.outlier.soldAt, 'auction', sales.length));
  return sales;
}

export const DEMO_SOLD_COMPS: readonly SoldComp[] = SPECS.flatMap(buildCard);

export interface TapeCard {
  cardId: string;
  player: string;
  year: number;
  set: string;
  sport: SoldComp['sport'];
  league: SoldComp['league'];
  grader: Grader;
  grade: string | null;
  position?: string;
  rookie: boolean;
}

export function listTapeCards(comps: readonly SoldComp[] = DEMO_SOLD_COMPS): TapeCard[] {
  const seen = new Map<string, TapeCard>();
  for (const comp of comps) {
    if (seen.has(comp.cardId)) continue;
    seen.set(comp.cardId, {
      cardId: comp.cardId,
      player: comp.player,
      year: comp.year,
      set: comp.set,
      sport: comp.sport,
      league: comp.league,
      grader: comp.grader,
      grade: comp.grade,
      ...(comp.position ? { position: comp.position } : {}),
      rookie: comp.rookie,
    });
  }
  return [...seen.values()].sort((a, b) => a.player.localeCompare(b.player) || a.cardId.localeCompare(b.cardId));
}

export function tapeCard(cardId: string, comps: readonly SoldComp[] = DEMO_SOLD_COMPS): TapeCard | null {
  return listTapeCards(comps).find((card) => card.cardId === cardId) ?? null;
}

/**
 * Demo grade ladder. Multiples are relative to PSA 9.
 * `share` is that grade's slice of the graded population. Raw is priced and has no pop.
 */
const GRADE_LADDER = [
  { grader: 'RAW', grade: null, multiple: 0.28, share: 0, rank: 0 },
  { grader: 'PSA', grade: '5', multiple: 0.4, share: 0.08, rank: 1 },
  { grader: 'PSA', grade: '6', multiple: 0.48, share: 0.1, rank: 2 },
  { grader: 'SGC', grade: '9', multiple: 0.55, share: 0.07, rank: 3 },
  { grader: 'PSA', grade: '8', multiple: 0.62, share: 0.22, rank: 4 },
  { grader: 'SGC', grade: '10', multiple: 0.85, share: 0.06, rank: 5 },
  { grader: 'PSA', grade: '9', multiple: 1, share: 0.2, rank: 6 },
  { grader: 'BGS', grade: '9.5', multiple: 1.7, share: 0.09, rank: 7 },
  { grader: 'PSA', grade: '10', multiple: 2.15, share: 0.18, rank: 8 },
] as const satisfies readonly { grader: Grader; grade: string | null; multiple: number; share: number; rank: number }[];

const POP_MONTHS = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'] as const;

export interface GradeRung {
  grader: Grader;
  grade: string | null;
  label: string;
  value: number;
  pop: number;
  rank: number;
  held: boolean;
}

export interface PopTrendPoint {
  month: string;
  totalPop: number;
  gemRate: number;
}

export interface PopDemo {
  popAtGrade: number;
  popHigher: number;
  totalPop: number;
  gemRate: number;
  trend: readonly PopTrendPoint[];
}

function hashId(id: string): number {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function rungKey(grader: Grader, grade: string | null): string {
  return `${grader}|${grade ?? ''}`;
}

function ladderLabel(grader: Grader, grade: string | null): string {
  return grader === 'RAW' ? 'Raw' : `${grader} ${grade ?? ''}`.trim();
}

function censusFor(spec: CardSpec): { rungs: GradeRung[]; pop: PopDemo } {
  const anchor = spec.monthly[spec.monthly.length - 1] ?? 1;
  const own =
    GRADE_LADDER.find((rung) => rung.grader === spec.grader && (rung.grade ?? '') === (spec.grade ?? '')) ??
    GRADE_LADDER[0];
  const ownMultiple = own.multiple || 1;
  const totalPop = 480 + (hashId(spec.cardId) % 2400);
  const graded = GRADE_LADDER.filter((rung) => rung.share > 0);
  const popByKey = new Map<string, number>();
  let used = 0;
  graded.forEach((rung, index) => {
    const pop = index === graded.length - 1 ? totalPop - used : Math.round(totalPop * rung.share);
    used += pop;
    popByKey.set(rungKey(rung.grader, rung.grade), pop);
  });
  const heldKey = rungKey(spec.grader, spec.grade);
  const rungs: GradeRung[] = GRADE_LADDER.map((rung) => ({
    grader: rung.grader,
    grade: rung.grade,
    label: ladderLabel(rung.grader, rung.grade),
    value: Math.max(1, Math.round(anchor * (rung.multiple / ownMultiple))),
    pop: popByKey.get(rungKey(rung.grader, rung.grade)) ?? 0,
    rank: rung.rank,
    held: rungKey(rung.grader, rung.grade) === heldKey,
  }));
  const popAtGrade = popByKey.get(heldKey) ?? 0;
  const popHigher = GRADE_LADDER.filter((rung) => rung.rank > own.rank).reduce(
    (sum, rung) => sum + (popByKey.get(rungKey(rung.grader, rung.grade)) ?? 0),
    0,
  );
  const gemPop = popByKey.get('PSA|10') ?? 0;
  const gemRate = totalPop > 0 ? Math.round((gemPop / totalPop) * 1000) / 10 : 0;
  const trend: PopTrendPoint[] = POP_MONTHS.map((month, index) => {
    const t = index / (POP_MONTHS.length - 1);
    const last = index === POP_MONTHS.length - 1;
    return {
      month,
      totalPop: last ? totalPop : Math.round(totalPop * (0.9 + 0.1 * t)),
      gemRate: last ? gemRate : Math.round(gemRate * (0.92 + 0.08 * t) * 10) / 10,
    };
  });
  return { rungs, pop: { popAtGrade, popHigher, totalPop, gemRate, trend } };
}

const CENSUS = new Map(SPECS.map((spec) => [spec.cardId, censusFor(spec)]));

/** Demo marks and population for every grader and grade on this card. */
export function byGrade(cardId: string): GradeRung[] {
  return (CENSUS.get(cardId)?.rungs ?? []).map((rung) => ({ ...rung }));
}

/** Demo pop count, pop higher, total pop, gem rate, and a six-month pop trend. */
export function popDemo(cardId: string): PopDemo | null {
  const pop = CENSUS.get(cardId)?.pop;
  if (!pop) return null;
  return { ...pop, trend: pop.trend.map((point) => ({ ...point })) };
}
