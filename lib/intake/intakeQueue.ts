/**
 * Bulk scan-intake queue. Rows stay on this device until they are filed
 * through the collection hook. Does not write Supabase by itself.
 */
import { z } from 'zod';
import type { CardInventory, League, Sport } from '../../types';
import { store } from '../dal/syncStore';

export const INTAKE_QUEUE_KEY = 'msi_scan_intake_queue_v1';

export const INTAKE_QUEUE_DISCLOSURE =
  'Queued on this device. Filing uses the collection book when writes are allowed. The public demo book stays read-only. Not a live marketplace fill.';

const companySchema = z.enum(['PSA', 'BGS', 'SGC']);

export const intakeDraftSchema = z
  .object({
    id: z.string().trim().min(1).max(96),
    player: z.string().trim().min(1).max(80),
    year: z.number().int().min(1900).max(2100),
    manufacturer: z.string().trim().min(1).max(48),
    set: z.string().trim().min(1).max(80),
    cardNumber: z.string().trim().min(1).max(24),
    sport: z.enum(['Baseball', 'Basketball', 'Football', 'Hockey', 'Soccer']),
    league: z.enum(['MLB', 'MiLB', 'NBA', 'NFL', 'Other']),
    grade: z.string().trim().min(1).max(12),
    gradingCompany: companySchema.nullable(),
    certNumber: z.string().trim().max(24).optional(),
    purchasePrice: z.number().finite().min(0).max(10_000_000),
    purchaseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    compUsd: z.number().finite().min(0).max(10_000_000),
    honestyLabel: z.string().trim().min(1).max(280),
    mock: z.boolean(),
  })
  .strict();

export type IntakeDraftInput = z.infer<typeof intakeDraftSchema>;

export interface IntakeDraft extends IntakeDraftInput {
  queuedAt: string;
}

export function todayIsoDate(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function newIntakeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `intake-${crypto.randomUUID()}`;
  }
  return `intake-${Date.now().toString(36)}`;
}

function isDraft(value: unknown): value is IntakeDraft {
  if (!value || typeof value !== 'object') return false;
  const row = { ...(value as Record<string, unknown>) };
  const queuedAt = row.queuedAt;
  delete row.queuedAt;
  const parsed = intakeDraftSchema.safeParse(row);
  return parsed.success && typeof queuedAt === 'string';
}

export function readIntakeQueue(): IntakeDraft[] {
  const raw = store.get<unknown>(INTAKE_QUEUE_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(isDraft);
}

export function writeIntakeQueue(rows: IntakeDraft[]): IntakeDraft[] {
  const next = rows.slice(0, 40);
  store.set(INTAKE_QUEUE_KEY, next);
  return next;
}

export function parseIntakeDraft(input: unknown): {
  draft: IntakeDraftInput | null;
  error: string | null;
} {
  const parsed = intakeDraftSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path?.[0] ? String(issue.path[0]) : 'card';
    return { draft: null, error: `Check ${field} before adding this card.` };
  }
  return { draft: parsed.data, error: null };
}

export function enqueueIntake(input: IntakeDraftInput, now: Date = new Date()): IntakeDraft[] {
  const parsed = parseIntakeDraft(input);
  if (!parsed.draft) return readIntakeQueue();
  const row: IntakeDraft = { ...parsed.draft, queuedAt: now.toISOString() };
  const rest = readIntakeQueue().filter(existing => existing.id !== row.id);
  return writeIntakeQueue([row, ...rest]);
}

export function removeIntake(id: string): IntakeDraft[] {
  return writeIntakeQueue(readIntakeQueue().filter(row => row.id !== id));
}

export function clearIntakeQueue(): void {
  store.remove(INTAKE_QUEUE_KEY);
}

/** Keep a filed card on the shared local book without dropping the seeded rows. */
export function mergeFiledCard(
  existing: readonly CardInventory[],
  card: CardInventory,
  fallback: readonly CardInventory[] = [],
): CardInventory[] {
  const base = existing.length >= fallback.length && existing.length > 0
    ? [...existing]
    : [
      ...existing,
      ...fallback.filter((row) => !existing.some((item) => item.id === row.id)),
    ];
  return [card, ...base.filter((row) => row.id !== card.id)];
}

export function persistFiledCard(card: CardInventory, fallback: readonly CardInventory[] = []): CardInventory[] {
  const current = store.get<CardInventory[]>('cardx_inventory', []);
  const existing = Array.isArray(current) ? current : [];
  const next = mergeFiledCard(existing, card, fallback);
  store.set('cardx_inventory', next);
  return next;
}

export function intakeDraftToCard(draft: IntakeDraftInput): CardInventory {
  const graded = draft.gradingCompany != null && draft.grade.toLowerCase() !== 'raw';
  const mark = draft.compUsd > 0 ? draft.compUsd : undefined;
  return {
    id: draft.id,
    player: draft.player,
    year: draft.year,
    manufacturer: draft.manufacturer,
    set: draft.set,
    cardNumber: draft.cardNumber,
    sport: draft.sport as Sport,
    league: draft.league as League,
    isAutographed: false,
    condition: graded ? draft.grade : 'Raw',
    isGraded: graded,
    gradingCompany: graded ? (draft.gradingCompany ?? undefined) : undefined,
    grade: graded ? draft.grade : undefined,
    certNumber: draft.certNumber,
    purchasePrice: draft.purchasePrice,
    purchaseDate: draft.purchaseDate,
    currentValue: mark,
    lastValuationDate: mark == null ? undefined : draft.purchaseDate,
    taxBasis: draft.purchasePrice,
    status: 'active',
    pricingRationale: draft.mock
      ? 'Purchase price is what you typed. The comp is seeded demo data.'
      : 'Purchase price is what you typed.',
    notes: draft.honestyLabel,
  };
}
