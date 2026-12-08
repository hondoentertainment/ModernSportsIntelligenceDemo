/**
 * On-device comp review. A collector can set a sale aside as the wrong card,
 * the wrong parallel, or the wrong grade. The choice stays in the local store.
 * `getCardValue` leaves that sale out and prices the rest.
 */
import { store } from '../../dal/syncStore';
import type { NotedSale } from './math';
import type { SoldComp } from './schema';

export const EXCLUSION_STORAGE_KEY = 'msi_comp_review_exclusions';

export const COMP_REVIEW_REASONS = ['wrong_card', 'wrong_parallel', 'wrong_grade'] as const;
export type CompReviewReason = (typeof COMP_REVIEW_REASONS)[number];

export const COMP_REVIEW_LABEL: Record<CompReviewReason, string> = {
  wrong_card: 'Wrong card',
  wrong_parallel: 'Wrong parallel',
  wrong_grade: 'Wrong grade',
};

export interface StoredExclusion {
  key: string;
  cardId: string;
  reason: CompReviewReason;
}

export interface ExclusionQuery {
  excludeSaleKeys?: readonly string[];
  ignoreStoredExclusions?: boolean;
}

export function saleKey(comp: Pick<SoldComp, 'cardId' | 'soldAt' | 'price' | 'saleType' | 'venue' | 'grader' | 'grade'>): string {
  return [comp.cardId, comp.soldAt, String(comp.price), comp.saleType, comp.venue, comp.grader, comp.grade ?? ''].join('|');
}

export function exclusionNote(reason: CompReviewReason): string {
  return `Excluded on this device: ${COMP_REVIEW_LABEL[reason].toLowerCase()}. The mark leaves this sale out.`;
}

function isReason(value: unknown): value is CompReviewReason {
  return typeof value === 'string' && (COMP_REVIEW_REASONS as readonly string[]).includes(value);
}

function isRow(value: unknown): value is StoredExclusion {
  if (!value || typeof value !== 'object') return false;
  const row = value as StoredExclusion;
  return typeof row.key === 'string' && row.key.length > 0 && typeof row.cardId === 'string' && isReason(row.reason);
}

/** Review rows only. Not a credential, a cert, or a payment card. */
export function readExclusions(): StoredExclusion[] {
  const raw = store.get<unknown>(EXCLUSION_STORAGE_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRow);
}

function writeExclusions(rows: readonly StoredExclusion[]): void {
  // Device-only. A synced write would queue a copy onto the signed-in account.
  store.setLocalOnly(EXCLUSION_STORAGE_KEY, rows);
}

export function excludeSale(entry: StoredExclusion): void {
  const rows = readExclusions().filter((row) => row.key !== entry.key);
  rows.push({ key: entry.key, cardId: entry.cardId, reason: entry.reason });
  writeExclusions(rows);
}

export function restoreSale(key: string): void {
  writeExclusions(readExclusions().filter((row) => row.key !== key));
}

export function clearCompReviews(): void {
  store.removeLocalOnly(EXCLUSION_STORAGE_KEY);
}

function reasonsFor(cardId: string, query?: ExclusionQuery): Map<string, CompReviewReason> {
  const reasons = new Map<string, CompReviewReason>();
  if (!query?.ignoreStoredExclusions) {
    for (const row of readExclusions()) {
      if (row.cardId === cardId) reasons.set(row.key, row.reason);
    }
  }
  for (const key of query?.excludeSaleKeys ?? []) {
    if (!reasons.has(key)) reasons.set(key, 'wrong_card');
  }
  return reasons;
}

/** Drop reviewed sales for this card. Other cards stay so a thin-card index can still scale. */
export function filterExcluded(
  comps: readonly SoldComp[],
  cardId: string,
  query?: ExclusionQuery,
): { comps: SoldComp[]; notes: NotedSale[] } {
  const reasons = reasonsFor(cardId, query);
  if (reasons.size === 0) return { comps: [...comps], notes: [] };
  const kept: SoldComp[] = [];
  const notes: NotedSale[] = [];
  for (const comp of comps) {
    const reason = comp.cardId === cardId ? reasons.get(saleKey(comp)) : undefined;
    if (!reason) {
      kept.push(comp);
      continue;
    }
    notes.push({ comp, note: exclusionNote(reason) });
  }
  return { comps: kept, notes };
}
