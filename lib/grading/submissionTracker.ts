/**
 * Grading submissions for the on-device book.
 * Fees, turnaround, and grade-outcome ROI are a disclosed demo schedule.
 * Rows are stored per user through the same sync store as the collection.
 * This module does not read or flip VITE_FF_REAL_* flags and does not call a grader.
 */
import { z } from 'zod';
import type { CardInventory } from '../../types';
import { store } from '../dal/syncStore';
import { getCardValue } from '../pricing/getCardValue';

export const GRADING_TRACKER_DISCLOSURE =
  'Demo fee schedule and a demo grade ladder on the demo-tape mark. Not a live PSA, BGS, SGC, or CGC quote, and not a live Market Movers, Card Ladder, or Sports Card Investor feed.';

export const GRADING_STORAGE_KEY_BASE = 'msi_grading_submissions_v1';

export const GRADING_COMPANIES = ['PSA', 'BGS', 'SGC', 'CGC'] as const;
export const SERVICE_LEVELS = ['economy', 'regular', 'express'] as const;
export const GRADE_OUTCOMES = ['8', '9', '9.5', '10'] as const;

export type GradingCompany = (typeof GRADING_COMPANIES)[number];
export type ServiceLevel = (typeof SERVICE_LEVELS)[number];
export type GradeOutcome = (typeof GRADE_OUTCOMES)[number];
export type SubmissionStatus = 'in_transit' | 'at_grader' | 'returned';

/** Demo multiples on the current mark. A sketch, not a pop-adjusted price. */
export const GRADE_MULTIPLE: Record<GradeOutcome, number> = {
  '8': 1.4,
  '9': 2.2,
  '9.5': 3,
  '10': 4.5,
};

export interface ServiceQuote {
  company: GradingCompany;
  level: ServiceLevel;
  feeUsd: number;
  shippingUsd: number;
  insuranceRate: number;
  days: number;
}

export interface GradingSubmission {
  id: string;
  cardId: string | null;
  player: string;
  detail: string;
  company: GradingCompany;
  serviceLevel: ServiceLevel;
  declaredValue: number;
  feesUsd: number;
  expectedDays: number;
  submittedOn: string;
  expectedReturnOn: string;
  status: SubmissionStatus;
  returnedGrade: GradeOutcome | null;
  certNumber: string | null;
  returnedOn: string | null;
}

export interface OutcomeRow {
  grade: GradeOutcome;
  expectedUsd: number;
  roi: number | null;
}

export interface OutcomeLadder {
  anchorUsd: number;
  confidence: 1 | 2 | 3 | 4 | 5 | null;
  feesUsd: number;
  costUsd: number;
  rows: OutcomeRow[];
  disclosure: string;
}

const SERVICE_TABLE: readonly ServiceQuote[] = [
  { company: 'PSA', level: 'economy', feeUsd: 25, shippingUsd: 15, insuranceRate: 0.01, days: 65 },
  { company: 'PSA', level: 'regular', feeUsd: 50, shippingUsd: 18, insuranceRate: 0.01, days: 30 },
  { company: 'PSA', level: 'express', feeUsd: 150, shippingUsd: 25, insuranceRate: 0.01, days: 12 },
  { company: 'BGS', level: 'economy', feeUsd: 22, shippingUsd: 15, insuranceRate: 0.01, days: 50 },
  { company: 'BGS', level: 'regular', feeUsd: 40, shippingUsd: 18, insuranceRate: 0.01, days: 25 },
  { company: 'BGS', level: 'express', feeUsd: 125, shippingUsd: 25, insuranceRate: 0.01, days: 10 },
  { company: 'SGC', level: 'economy', feeUsd: 18, shippingUsd: 12, insuranceRate: 0.01, days: 40 },
  { company: 'SGC', level: 'regular', feeUsd: 30, shippingUsd: 15, insuranceRate: 0.01, days: 20 },
  { company: 'SGC', level: 'express', feeUsd: 100, shippingUsd: 22, insuranceRate: 0.01, days: 8 },
  { company: 'CGC', level: 'economy', feeUsd: 20, shippingUsd: 14, insuranceRate: 0.01, days: 45 },
  { company: 'CGC', level: 'regular', feeUsd: 35, shippingUsd: 16, insuranceRate: 0.01, days: 22 },
  { company: 'CGC', level: 'express', feeUsd: 110, shippingUsd: 24, insuranceRate: 0.01, days: 9 },
];

const submissionSchema = z
  .object({
    id: z.string().min(1).max(80),
    cardId: z.string().min(1).max(80).nullable(),
    player: z.string().min(1).max(120),
    detail: z.string().min(1).max(180),
    company: z.enum(GRADING_COMPANIES),
    serviceLevel: z.enum(SERVICE_LEVELS),
    declaredValue: z.number().positive().finite().max(1_000_000),
    feesUsd: z.number().nonnegative().finite(),
    expectedDays: z.number().int().positive().max(365),
    submittedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    expectedReturnOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    status: z.enum(['in_transit', 'at_grader', 'returned']),
    returnedGrade: z.enum(GRADE_OUTCOMES).nullable(),
    certNumber: z.string().min(1).max(20).nullable(),
    returnedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  })
  .strict();

let idSeq = 0;

export function gradingStorageKey(userId: string | null | undefined): string {
  const id = (userId ?? '').trim() || 'guest';
  return `${GRADING_STORAGE_KEY_BASE}__${id}`;
}

export function newGradingId(nowMs = Date.now()): string {
  idSeq += 1;
  return `grd-${nowMs}-${idSeq}`;
}

export function cents(value: number): number {
  return Math.round(value * 100) / 100;
}

export function todayIso(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function addIsoDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(year || 2026, (month || 1) - 1, day || 1));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function serviceQuote(company: GradingCompany, level: ServiceLevel): ServiceQuote | null {
  return SERVICE_TABLE.find((row) => row.company === company && row.level === level) ?? null;
}

export function totalFees(quote: ServiceQuote, declaredValue: number): number {
  const declared = Number.isFinite(declaredValue) && declaredValue > 0 ? declaredValue : 0;
  return cents(quote.feeUsd + quote.shippingUsd + declared * quote.insuranceRate);
}

export function outcomeLadder(input: {
  cardId: string | null;
  player: string;
  company: GradingCompany;
  declaredValue: number;
  feesUsd: number;
  nowMs?: number;
}): OutcomeLadder {
  const quoted = input.cardId
    ? getCardValue(input.cardId, {
        player: input.player,
        grader: input.company,
        lastKnown: input.declaredValue,
        nowMs: input.nowMs,
      })
    : null;
  const anchor = quoted?.value != null && quoted.value > 0 ? quoted.value : input.declaredValue;
  const costUsd = cents(input.declaredValue + input.feesUsd);
  const rows = GRADE_OUTCOMES.map((grade) => {
    const expectedUsd = cents(anchor * GRADE_MULTIPLE[grade]);
    const roi = costUsd > 0 ? cents((expectedUsd - costUsd) / costUsd) : null;
    return { grade, expectedUsd, roi };
  });
  return {
    anchorUsd: cents(anchor),
    confidence: quoted?.confidence ?? null,
    feesUsd: input.feesUsd,
    costUsd,
    rows,
    disclosure: GRADING_TRACKER_DISCLOSURE,
  };
}

export function buildSubmission(input: {
  id?: string;
  cardId: string | null;
  player: string;
  detail: string;
  company: GradingCompany;
  serviceLevel: ServiceLevel;
  declaredValue: number;
  submittedOn: string;
  status?: SubmissionStatus;
  nowMs?: number;
}): GradingSubmission | null {
  const player = input.player.trim();
  const detail = input.detail.trim() || 'Demo submission';
  if (!player || !Number.isFinite(input.declaredValue) || input.declaredValue <= 0 || input.declaredValue > 1_000_000) {
    return null;
  }
  const quote = serviceQuote(input.company, input.serviceLevel);
  if (!quote) return null;
  const row: GradingSubmission = {
    id: input.id ?? newGradingId(input.nowMs),
    cardId: input.cardId,
    player,
    detail,
    company: input.company,
    serviceLevel: input.serviceLevel,
    declaredValue: cents(input.declaredValue),
    feesUsd: totalFees(quote, input.declaredValue),
    expectedDays: quote.days,
    submittedOn: input.submittedOn,
    expectedReturnOn: addIsoDays(input.submittedOn, quote.days),
    status: input.status ?? 'in_transit',
    returnedGrade: null,
    certNumber: null,
    returnedOn: null,
  };
  const parsed = submissionSchema.safeParse(row);
  return parsed.success ? parsed.data : null;
}

export function demoGradingSeed(today = '2026-11-01'): GradingSubmission[] {
  const julio = buildSubmission({
    id: 'seed-julio-psa',
    cardId: '5',
    player: 'Julio Rodriguez',
    detail: '2019 Bowman Paper #BCP-33',
    company: 'PSA',
    serviceLevel: 'regular',
    declaredValue: 40,
    submittedOn: today,
    status: 'in_transit',
  });
  const wemby = buildSubmission({
    id: 'seed-wemby-cgc',
    cardId: null,
    player: 'Victor Wembanyama',
    detail: '2023 Prizm #275',
    company: 'CGC',
    serviceLevel: 'express',
    declaredValue: 220,
    submittedOn: today,
    status: 'at_grader',
  });
  return [julio, wemby].filter((row): row is GradingSubmission => row != null);
}

export function readGradingSubmissions(userId: string | null | undefined, today = todayIso()): GradingSubmission[] {
  const key = gradingStorageKey(userId);
  const raw = store.get<unknown>(key, null);
  if (raw == null) {
    const seed = demoGradingSeed(today);
    store.set(key, seed);
    return seed;
  }
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((row) => {
    const parsed = submissionSchema.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
}

export function writeGradingSubmissions(
  userId: string | null | undefined,
  rows: readonly GradingSubmission[],
): GradingSubmission[] {
  const next = rows.flatMap((row) => {
    const parsed = submissionSchema.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
  store.set(gradingStorageKey(userId), next);
  return next;
}

export function markReturned(
  rows: readonly GradingSubmission[],
  id: string,
  grade: string,
  cert: string,
  returnedOn: string,
): GradingSubmission[] | null {
  if (!GRADE_OUTCOMES.includes(grade as GradeOutcome)) return null;
  if (!rows.some((row) => row.id === id)) return null;
  const slab = cert.trim();
  return rows.map((row) =>
    row.id === id
      ? {
          ...row,
          status: 'returned',
          returnedGrade: grade as GradeOutcome,
          certNumber: slab ? slab.slice(0, 20) : null,
          returnedOn,
        }
      : row,
  );
}

/** Grade write-back for the collection item. CGC is a book company on this wave. */
export function collectionGradePatch(
  company: GradingCompany,
  grade: string,
  cert: string,
): Partial<CardInventory> {
  const patch: Partial<CardInventory> = {
    isGraded: true,
    gradingCompany: company,
    grade,
    condition: `${company} ${grade}`,
  };
  const slab = cert.trim();
  if (slab) patch.certNumber = slab.slice(0, 32);
  return patch;
}
