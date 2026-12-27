/**
 * Bulk scan-intake queue. Rows stay on this device until they are filed
 * through the collection hook. Does not write Supabase by itself.
 */
import { z } from 'zod';
import type { CardInventory, League, Sport } from '../../types';
import { store } from '../dal/syncStore';
import { isPublicDemoSession } from '../demoSession';

export const INTAKE_QUEUE_KEY = 'msi_scan_intake_queue_v1';
export const PUBLIC_DEMO_INTAKE_QUEUE_KEY = 'msi_public_demo_scan_intake_queue_v1';
export const INTAKE_QUEUE_LIMIT = 40;

function queueKey(): string {
  if (isPublicDemoSession()) {
    store.retainLocal(PUBLIC_DEMO_INTAKE_QUEUE_KEY);
    return PUBLIC_DEMO_INTAKE_QUEUE_KEY;
  }
  return INTAKE_QUEUE_KEY;
}

export const INTAKE_QUEUE_DISCLOSURE =
  'Review queued cards before filing them into the collection. The public demo queue is separate; its collection is read-only. Not a live marketplace fill.';

const companySchema = z.enum(['PSA', 'BGS', 'SGC']);

export const intakeDraftSchema = z
  .object({
    id: z.string().trim().min(1).max(96),
    player: z.string().trim().min(1).max(80),
    year: z.number().int().min(1900).max(2100),
    manufacturer: z.string().trim().min(1).max(48),
    set: z.string().trim().min(1).max(80),
    parallel: z.string().trim().min(1).max(80).optional(),
    storageLocation: z.string().trim().min(1).max(80).optional(),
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
  const raw = store.get<unknown>(queueKey(), []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(isDraft);
}

export function writeIntakeQueue(rows: IntakeDraft[]): IntakeDraft[] {
  const key = queueKey();
  if (key === PUBLIC_DEMO_INTAKE_QUEUE_KEY) store.setLocalOnly(key, rows);
  else store.set(key, rows);
  return rows;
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
  const date = new Date(parsed.data.purchaseDate + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== parsed.data.purchaseDate) {
    return { draft: null, error: 'Check purchaseDate before adding this card.' };
  }
  return { draft: parsed.data, error: null };
}

/** A slab cert identifies a physical copy, not a player or a raw card variant. */
export function slabIdentity(input: {
  gradingCompany?: string | null;
  grade?: string;
  certNumber?: string;
}): string | null {
  const cert = input.certNumber?.trim();
  const company = input.gradingCompany;
  if (!company || !cert || input.grade?.trim().toLowerCase() === 'raw') return null;
  return `${company.toUpperCase()}:${cert.toUpperCase()}`;
}

export function intakeQueueIssue(
  input: IntakeDraftInput,
  rows: readonly IntakeDraft[]
): string | null {
  const rest = rows.filter(row => row.id !== input.id);
  const identity = slabIdentity(input);
  if (identity && rest.some(row => slabIdentity(row) === identity)) {
    return 'That grading company and cert are already queued.';
  }
  if (rest.length >= INTAKE_QUEUE_LIMIT) {
    return `Queue is full (${INTAKE_QUEUE_LIMIT} cards). File or remove cards before adding more. Export first if needed.`;
  }
  return null;
}

export function enqueueIntake(input: IntakeDraftInput, now: Date = new Date()): IntakeDraft[] {
  const parsed = parseIntakeDraft(input);
  const existing = readIntakeQueue();
  if (!parsed.draft || intakeQueueIssue(parsed.draft, existing)) return existing;
  const row: IntakeDraft = { ...parsed.draft, queuedAt: now.toISOString() };
  const rest = existing.filter(item => item.id !== row.id);
  return writeIntakeQueue([row, ...rest]);
}

export function removeIntake(id: string): IntakeDraft[] {
  return writeIntakeQueue(readIntakeQueue().filter(row => row.id !== id));
}

export function clearIntakeQueue(): void {
  const key = queueKey();
  if (key === PUBLIC_DEMO_INTAKE_QUEUE_KEY) store.removeLocalOnly(key);
  else store.remove(key);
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

export function intakeDraftToCard(
  draft: IntakeDraftInput,
  { includeDemoComp = false }: { includeDemoComp?: boolean } = {}
): CardInventory {
  const graded = draft.gradingCompany != null && draft.grade.toLowerCase() !== 'raw';
  // A demo price must never silently become a real holding's market value.
  const mark = draft.compUsd > 0 && (!draft.mock || includeDemoComp) ? draft.compUsd : undefined;
  const notes = [
    draft.honestyLabel,
    `Parallel: ${draft.parallel ?? 'Unknown (not recorded)'}`,
    draft.storageLocation ? `Box / slot: ${draft.storageLocation}` : null,
  ].filter(Boolean).join('\n');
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
    certNumber: graded ? draft.certNumber : undefined,
    purchasePrice: draft.purchasePrice,
    purchaseDate: draft.purchaseDate,
    currentValue: mark,
    lastValuationDate: mark == null ? undefined : draft.purchaseDate,
    taxBasis: draft.purchasePrice,
    status: 'active',
    pricingRationale: draft.mock
      ? (mark == null ? 'Purchase price is what you typed. Seeded demo comp was not saved as a market value.' : 'Purchase price is what you typed. The comp is seeded demo data.')
      : 'Purchase price is what you typed.',
    notes,
  };
}
