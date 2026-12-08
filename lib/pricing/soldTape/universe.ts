/**
 * Seeded sold-comp tape. Every print is synthetic (`demo_synthetic`).
 * Book card ids match `data/prepopulatedCards.json` and `lib/analytics/demoTape.ts`.
 */
import { DEMO_COMP_SOURCE, soldCompSchema, type Grader, type SoldComp } from './schema';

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
];

function buildSale(spec: CardSpec, price: number, soldAt: string, saleType: SoldComp['saleType']): SoldComp {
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
    venue: 'Demo marketplace',
    saleType,
    source: DEMO_COMP_SOURCE,
  });
}

function buildCard(spec: CardSpec): SoldComp[] {
  const sales = spec.monthly.map((price, index) =>
    buildSale(spec, price, MONTHS[index] ?? MONTHS[MONTHS.length - 1], SALE_CYCLE[index % SALE_CYCLE.length]),
  );
  if (spec.outlier) sales.push(buildSale(spec, spec.outlier.price, spec.outlier.soldAt, 'auction'));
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
