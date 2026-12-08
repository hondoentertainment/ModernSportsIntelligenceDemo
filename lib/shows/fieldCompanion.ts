/**
 * Phone floor loop for a seeded card show.
 * Scan and cert lookup stay on the intake exports. The mark is getCardValue
 * on its existing signature. The ladder, shopping list, and recap are local.
 * This module does not read or flip VITE_FF_REAL_* flags.
 */
import { z } from 'zod';
import type { CardInventory, TargetWatchlist } from '../../types';
import { store } from '../dal/syncStore';
import { lookupSlabCert, type CertIntakeResult } from '../intake/certIntake';
import { rankPhotoCandidates, type ScanCatalogCard } from '../intake/scanCatalog';
import { getCardValue } from '../pricing/getCardValue';
import type { ResolvedLocalCardShow } from './localCardShowCatalog';
import { buildShowShoppingList, type ShowShoppingList } from './showShoppingList';

export const FIELD_COMPANION_DISCLOSURE =
  'Demo tape mark with a 1–5 confidence score. Open, target, and walk-away are a sketch on that mark. Not a live Market Movers, Card Ladder, or Sports Card Investor feed.';

export const FIELD_SESSION_KEY_BASE = 'msi_field_companion_v1';

const LOOK_LIMIT = 40;

export interface OfferLadder {
  open: number;
  target: number;
  walkAway: number;
}

export type AskSeat = 'at or under open' | 'at or under target' | 'at or under walk' | 'over walk';

export interface FloorQuote {
  cardId: string;
  player: string;
  detail: string;
  gradeLabel: string;
  value: number | null;
  confidence: 1 | 2 | 3 | 4 | 5;
  badgeLabel: string;
  method: string;
  disclosure: string;
  ladder: OfferLadder | null;
  matchLabel: string | null;
}

export interface FloorLook {
  id: string;
  showId: string;
  player: string;
  detail: string;
  valueUsd: number | null;
  confidence: 1 | 2 | 3 | 4 | 5;
  openUsd: number | null;
  targetUsd: number | null;
  walkAwayUsd: number | null;
  askingUsd: number | null;
  seat: AskSeat | null;
  savedAt: string;
}

export interface FieldRecap {
  showId: string;
  looks: number;
  priced: number;
  underTarget: number;
  overWalk: number;
  askTotalUsd: number;
  walkTotalUsd: number;
  disclosure: string;
}

const confidenceSchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]);

const floorLookSchema = z
  .object({
    id: z.string().min(1).max(80),
    showId: z.string().min(1).max(80),
    player: z.string().min(1).max(120),
    detail: z.string().min(1).max(180),
    valueUsd: z.number().finite().nullable(),
    confidence: confidenceSchema,
    openUsd: z.number().finite().nullable(),
    targetUsd: z.number().finite().nullable(),
    walkAwayUsd: z.number().finite().nullable(),
    askingUsd: z.number().finite().nonnegative().nullable(),
    seat: z.enum(['at or under open', 'at or under target', 'at or under walk', 'over walk']).nullable(),
    savedAt: z.string().min(10).max(40),
  })
  .strict();

export function fieldSessionKey(userId: string | null | undefined): string {
  const id = (userId ?? '').trim() || 'guest';
  return `${FIELD_SESSION_KEY_BASE}__${id}`;
}

export function cents(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatFloorUsd(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const digits = Number.isInteger(value) ? 0 : 2;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

/** Open at 85% of the mark, target at 92%, walk away at the mark. */
export function ladderFromValue(value: number | null): OfferLadder | null {
  if (value == null || !Number.isFinite(value) || value <= 0) return null;
  const walkAway = cents(value);
  if (walkAway <= 0) return null;
  const target = Math.min(walkAway, cents(value * 0.92));
  const open = Math.min(target, cents(value * 0.85));
  if (open <= 0) return null;
  return { open, target, walkAway };
}

export function placeAsk(ask: number | null, ladder: OfferLadder | null): AskSeat | null {
  if (ask == null || ladder == null || !Number.isFinite(ask) || ask < 0) return null;
  if (ask <= ladder.open) return 'at or under open';
  if (ask <= ladder.target) return 'at or under target';
  if (ask <= ladder.walkAway) return 'at or under walk';
  return 'over walk';
}

export function parseAskInput(raw: string): number | null {
  const cleaned = raw.trim().replace(/[$,]/g, '');
  if (!cleaned) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0) return null;
  return cents(value);
}

export function quoteCatalogCard(card: ScanCatalogCard, nowMs?: number): FloorQuote {
  const priced = getCardValue(card.id, {
    player: card.player,
    grader: card.gradingCompany ?? 'RAW',
    grade: card.grade,
    lastKnown: card.compUsd > 0 ? card.compUsd : null,
    nowMs,
  });
  const gradeLabel = card.gradingCompany ? `${card.gradingCompany} ${card.grade}` : card.grade;
  return {
    cardId: card.id,
    player: card.player,
    detail: `${card.year} ${card.manufacturer} ${card.set} #${card.cardNumber}`,
    gradeLabel,
    value: priced.value,
    confidence: priced.confidence,
    badgeLabel: priced.badgeLabel,
    method: priced.method,
    disclosure: priced.disclosure,
    ladder: ladderFromValue(priced.value),
    matchLabel: null,
  };
}

export function quotePhotoToken(imageToken: string, nowMs?: number): FloorQuote | null {
  const [top] = rankPhotoCandidates(imageToken, 1);
  if (!top) return null;
  return {
    ...quoteCatalogCard(top.card, nowMs),
    matchLabel: top.confidenceLabel,
  };
}

export async function quoteCertNumber(raw: string, nowMs?: number): Promise<{
  result: CertIntakeResult;
  quote: FloorQuote | null;
}> {
  const result = await lookupSlabCert(raw);
  if (!result.card) return { result, quote: null };
  return { result, quote: quoteCatalogCard(result.card, nowMs) };
}

export function dealsShoppingList(input: {
  show: ResolvedLocalCardShow;
  inventory: readonly CardInventory[];
  targets?: readonly TargetWatchlist[];
  nowMs?: number;
}): ShowShoppingList {
  return buildShowShoppingList({
    show: input.show,
    inventory: input.inventory,
    targets: input.targets,
    liveTape: false,
    nowMs: input.nowMs,
  });
}

export function readFloorLooks(userId: string | null | undefined): FloorLook[] {
  const raw = store.get<unknown>(fieldSessionKey(userId), null);
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((row) => {
    const parsed = floorLookSchema.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
}

export function rememberFloorLook(userId: string | null | undefined, look: FloorLook): FloorLook[] {
  const parsed = floorLookSchema.safeParse(look);
  if (!parsed.success) return readFloorLooks(userId);
  const next = [parsed.data, ...readFloorLooks(userId).filter((row) => row.id !== parsed.data.id)].slice(0, LOOK_LIMIT);
  store.set(fieldSessionKey(userId), next);
  return next;
}

export function buildLook(input: {
  showId: string;
  quote: FloorQuote;
  askingUsd: number | null;
  savedAt: string;
}): FloorLook {
  const ladder = input.quote.ladder;
  return {
    id: `${input.showId}:${input.quote.cardId}`.slice(0, 80),
    showId: input.showId,
    player: input.quote.player,
    detail: input.quote.detail,
    valueUsd: input.quote.value,
    confidence: input.quote.confidence,
    openUsd: ladder?.open ?? null,
    targetUsd: ladder?.target ?? null,
    walkAwayUsd: ladder?.walkAway ?? null,
    askingUsd: input.askingUsd,
    seat: placeAsk(input.askingUsd, ladder),
    savedAt: input.savedAt,
  };
}

export function buildFieldRecap(showId: string, looks: readonly FloorLook[]): FieldRecap {
  const mine = looks.filter((row) => row.showId === showId);
  const priced = mine.filter((row) => row.askingUsd != null);
  const underTarget = priced.filter(
    (row) => row.askingUsd != null && row.targetUsd != null && row.askingUsd <= row.targetUsd,
  );
  const overWalk = priced.filter(
    (row) => row.askingUsd != null && row.walkAwayUsd != null && row.askingUsd > row.walkAwayUsd,
  );
  const askTotalUsd = cents(priced.reduce((sum, row) => sum + (row.askingUsd ?? 0), 0));
  const walkTotalUsd = cents(
    priced.reduce((sum, row) => sum + (row.walkAwayUsd ?? 0), 0),
  );
  return {
    showId,
    looks: mine.length,
    priced: priced.length,
    underTarget: underTarget.length,
    overWalk: overWalk.length,
    askTotalUsd,
    walkTotalUsd,
    disclosure: FIELD_COMPANION_DISCLOSURE,
  };
}
