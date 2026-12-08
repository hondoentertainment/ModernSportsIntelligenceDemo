/**
 * Filterable card list for /cards. Counts and marks come from getCardValue.
 */
import { getCardValue } from './value';
import type { Grader } from './schema';
import { listTapeCards, type TapeCard } from './universe';

export type SalesFilter = 'any' | '2' | '4';
export type MonthFilter = 'all' | 'past';
export type PriceFilter = 'any' | 'under-200' | '200-1000' | 'over-1000';

export interface TapeBrowseRow {
  card: TapeCard;
  value: number | null;
  confidence: 1 | 2 | 3 | 4 | 5;
  sales: number;
  sales30: number;
  badgeLabel: string;
  gradeLabel: string;
}

export interface TapeFilters {
  sport: string;
  grade: string;
  sales: SalesFilter;
  pastMonth: MonthFilter;
  price: PriceFilter;
}

export const OPEN_FILTERS: TapeFilters = {
  sport: 'all',
  grade: 'all',
  sales: 'any',
  pastMonth: 'all',
  price: 'any',
};

export function gradeLabel(grader: Grader, grade: string | null): string {
  return grader === 'RAW' ? 'Raw' : `${grader} ${grade ?? ''}`.trim();
}

export function browseTape(nowMs = Date.now()): TapeBrowseRow[] {
  return listTapeCards().map((card) => {
    const priced = getCardValue(card.cardId, { nowMs });
    return {
      card,
      value: priced.value,
      confidence: priced.confidence,
      sales: priced.signals.compCount,
      sales30: priced.liquidity.sales30,
      badgeLabel: priced.badgeLabel,
      gradeLabel: gradeLabel(card.grader, card.grade),
    };
  });
}

export function priceBucket(value: number | null): PriceFilter | 'none' {
  if (value == null) return 'none';
  if (value < 200) return 'under-200';
  if (value <= 1000) return '200-1000';
  return 'over-1000';
}

export function filterTape(rows: readonly TapeBrowseRow[], filters: TapeFilters): TapeBrowseRow[] {
  return rows.filter((row) => {
    if (filters.sport !== 'all' && row.card.sport !== filters.sport) return false;
    if (filters.grade !== 'all' && row.gradeLabel !== filters.grade) return false;
    if (filters.sales === '2' && row.sales < 2) return false;
    if (filters.sales === '4' && row.sales < 4) return false;
    if (filters.pastMonth === 'past' && row.sales30 < 1) return false;
    if (filters.price !== 'any' && priceBucket(row.value) !== filters.price) return false;
    return true;
  });
}

export interface TapeFacets {
  sport: { value: string; count: number }[];
  grade: { value: string; count: number }[];
  sales: { any: number; atLeast2: number; atLeast4: number };
  pastMonth: number;
  price: { under200: number; mid: number; over1000: number };
}

function countBy(rows: readonly TapeBrowseRow[], pick: (_row: TapeBrowseRow) => string): { value: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = pick(row);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([value, count]) => ({ value, count }));
}

export function tapeFacets(rows: readonly TapeBrowseRow[]): TapeFacets {
  return {
    sport: countBy(rows, (row) => row.card.sport),
    grade: countBy(rows, (row) => row.gradeLabel),
    sales: {
      any: rows.length,
      atLeast2: rows.filter((row) => row.sales >= 2).length,
      atLeast4: rows.filter((row) => row.sales >= 4).length,
    },
    pastMonth: rows.filter((row) => row.sales30 > 0).length,
    price: {
      under200: rows.filter((row) => priceBucket(row.value) === 'under-200').length,
      mid: rows.filter((row) => priceBucket(row.value) === '200-1000').length,
      over1000: rows.filter((row) => priceBucket(row.value) === 'over-1000').length,
    },
  };
}
