import { z } from 'zod';
import type { CardInventory } from '../../types';
import { cardIdentitySchema, exactVariantKey, gradeLabel, knownIdentityField, normalizeIdentity, type CardIdentity, type IdentityEvidence, VARIANT_FIELDS } from './cardIdentity';
import { CARDDUGOUT_FORMAT, parseDugoutManifest, reconcileDugout, recordIdentity, type DealerRecord, type DugoutManifest } from './dealerOperations';
import { median, type ReviewedSalesResult } from '../pricing/reviewedSales';

export const PHOTO_BATCH_LIMIT = 8;
export const PHOTO_BYTE_LIMIT = 2_000_000;
export const PHOTO_WORKERS = 2;
const money = z.number().finite().min(0).max(10_000_000);
const text = (max: number) => z.string().trim().min(1).max(max);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => {
  const d = new Date(v + 'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
}, 'Invalid calendar date');
const finiteMoney = (value: unknown): value is number => money.safeParse(value).success;
export function readAmount(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = money.safeParse(Number(value));
  return parsed.success ? parsed.data : null;
}

/** A format/version and sport are included; grade and physical copy are separate.
 * The original six-field key remains unchanged for the licensed pricing API. */
export function universalVariant(identity: CardIdentity): string | null {
  const parsed = cardIdentitySchema.safeParse(identity);
  if (!parsed.success) return null;
  const key = exactVariantKey(parsed.data);
  return key ? JSON.stringify(['msi-variant-v1', normalizeIdentity(parsed.data.sport), ...JSON.parse(key) as string[]]) : null;
}
export function gradedVariant(identity: CardIdentity): string | null {
  const variant = universalVariant(identity);
  return variant ? JSON.stringify([variant, normalizeIdentity(gradeLabel(identity))]) : null;
}
export function identityCompleteness(evidence: IdentityEvidence | null): number {
  return evidence ? VARIANT_FIELDS.filter(field => knownIdentityField(evidence[field])).length : 0;
}

/** One entry per exact variant, many copies and grades. No fuzzy/name-only merging. */
export function catalogVariants(rows: readonly DealerRecord[]) {
  const variants = new Map<string, { key: string; identity: CardIdentity; copies: number; grades: string[] }>();
  let unresolved = 0;
  for (const row of rows) {
    const identity = recordIdentity(row);
    const key = identity ? universalVariant(identity) : null;
    if (!key || !identity) { unresolved++; continue; }
    const grade = gradeLabel(identity);
    const existing = variants.get(key);
    if (!existing) variants.set(key, { key, identity, copies: 1, grades: [grade] });
    else {
      existing.copies++;
      if (!existing.grades.includes(grade)) existing.grades.push(grade);
    }
  }
  return { entries: [...variants.values()].sort((a, b) => a.key.localeCompare(b.key)), unresolved };
}

/** Bounded parallelism; exactly one attempt per selected item in a run.
 * Caller can cancel future work, but cannot retract an in-flight provider request. */
export async function processPhotoBatch<T, R>(
  items: readonly T[], run: (item: T) => Promise<R>, onResult: (item: T, result: R | null) => void,
  stopped: () => boolean,
) {
  if (items.length > PHOTO_BATCH_LIMIT) throw new Error('Photo batch limit exceeded.');
  let index = 0;
  await Promise.all(Array.from({ length: Math.min(PHOTO_WORKERS, items.length) }, async () => {
    while (!stopped() && index < items.length) {
      const item = items[index++]!;
      let result: R | null = null;
      try { result = await run(item); } catch { /* retain item for manual review */ }
      if (!stopped()) onResult(item, result);
    }
  }));
}

/** Reviewed endpoint results only. Coverage and volume are separate from a price;
 * no inferred liquidity, promises, automatic mark, or valuation write. */
export function marketObservation(result: ReviewedSalesResult, now = Date.now()) {
  const anomalyIds = new Set(result.anomalies);
  const rows = result.sales.filter(sale => !anomalyIds.has(sale.id) && finiteMoney(sale.priceUsd) && sale.priceUsd > 0 &&
    Number.isFinite(Date.parse(sale.soldAt)) && Date.parse(sale.soldAt) <= now && now - Date.parse(sale.soldAt) <= 90 * 86400000);
  const seen = new Set<string>(), urls = new Set<string>();
  const distinct = rows.filter(row => {
    if (seen.has(row.id) || urls.has(row.evidenceUrl)) return false;
    seen.add(row.id); urls.add(row.evidenceUrl); return true;
  });
  const accepted = result.status === 'ok' || result.status === 'insufficient' ? distinct : [];
  const prices = accepted.map(sale => sale.priceUsd);
  const center = result.status === 'ok' && prices.length >= 3 ? median(prices) : null;
  const recent30 = accepted.filter(sale => now - Date.parse(sale.soldAt) <= 30 * 86400000).length;
  const buckets = new Map<string, number[]>();
  for (const sale of accepted) {
    const month = new Date(sale.soldAt).toISOString().slice(0, 7);
    const bucket = buckets.get(month) ?? [];
    bucket.push(sale.priceUsd); buckets.set(month, bucket);
  }
  return {
    median: center, count: accepted.length, recent30,
    // Dispersion among distinct observed transactions, not future return volatility.
    low: prices.length ? Math.min(...prices) : null, high: prices.length ? Math.max(...prices) : null,
    coverageComplete: result.coverageComplete === true,
    months: [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, values]) => ({ month, sales: values.length, median: median(values) })),
  };
}

export function targetReview(observation: Pick<ReturnType<typeof marketObservation>, 'median' | 'coverageComplete'>, target: number | null, checkedAt: number, now = Date.now()) {
  if (target == null || target <= 0 || observation.median == null || !observation.coverageComplete ||
    !Number.isFinite(checkedAt) || checkedAt > now || now - checkedAt > 24 * 3600000) return 'insufficient' as const;
  return observation.median <= target ? 'at_or_below' as const : 'above' as const;
}

/** Profitability counts only explicit recorded outcomes, preserving missing evidence. */
export function dealerProfitability(inventory: readonly CardInventory[]) {
  const held = inventory.filter(row => row.status !== 'sold');
  const sold = inventory.filter(row => row.status === 'sold');
  const knownBasis = held.filter(row => finiteMoney(row.taxBasis ?? row.purchasePrice));
  const soldWithGain = sold.filter(row => typeof row.realizedGainLoss === 'number' && Number.isFinite(row.realizedGainLoss));
  const soldWithPrice = sold.filter(row => finiteMoney(row.salePrice));
  const revenue = soldWithPrice.reduce((total, row) => total + row.salePrice!, 0);
  const realized = soldWithGain.reduce((total, row) => total + row.realizedGainLoss!, 0);
  const completeSales = sold.filter(row => finiteMoney(row.salePrice) && typeof row.realizedGainLoss === 'number' && Number.isFinite(row.realizedGainLoss));
  const matchedRevenue = completeSales.reduce((total, row) => total + row.salePrice!, 0);
  const matchedGain = completeSales.reduce((total, row) => total + row.realizedGainLoss!, 0);
  return {
    held: held.length, basisKnown: knownBasis.length,
    basisUsd: knownBasis.length ? knownBasis.reduce((total, row) => total + (row.taxBasis ?? row.purchasePrice), 0) : null,
    sold: sold.length, revenueKnown: soldWithPrice.length, revenueUsd: soldWithPrice.length ? revenue : null,
    gainKnown: soldWithGain.length, realizedUsd: soldWithGain.length ? realized : null,
    marginCoverage: completeSales.length, realizedMargin: matchedRevenue > 0 ? matchedGain / matchedRevenue : null,
  };
}

export function dealEconomics(cost: number | null, sale: number | null, fees: number | null, other: number | null) {
  if (cost == null || sale == null || fees == null || other == null ||
      ![cost, sale, fees, other].every(finiteMoney) || fees > 100) return null;
  const net = sale * (1 - fees / 100) - other;
  return { net, contribution: net - cost, breakEven: fees < 100 ? (cost + other) / (1 - fees / 100) : null };
}
export function gradingEconomics(rawSale: number | null, gradingCost: number | null, shipping: number | null, fees: number | null, outcomes: readonly { probability: number; sale: number }[]) {
  if (rawSale == null || gradingCost == null || shipping == null || fees == null ||
      ![rawSale, gradingCost, shipping, fees].every(finiteMoney) || fees >= 100 ||
      !outcomes.length || outcomes.some(row => !finiteMoney(row.sale) || !Number.isFinite(row.probability) || row.probability < 0 || row.probability > 100) ||
      Math.abs(outcomes.reduce((sum, row) => sum + row.probability, 0) - 100) > 0.001) return null;
  const rawNet = rawSale * (1 - fees / 100);
  const scenarioNet = outcomes.reduce((sum, row) => sum + row.sale * row.probability / 100, 0) * (1 - fees / 100) - gradingCost - shipping;
  return { rawNet, scenarioNet, incremental: scenarioNet - rawNet, gradedBreakEven: rawSale + (gradingCost + shipping) / (1 - fees / 100) };
}

/** Read-only event export contract for a future CardDugout adapter.
 * Device serial is a user-supplied label, not cryptographic attestation.
 * A sequence gap, duplicated observation or mismatch is a review flag. */
const receiptSchema = z.object({
  format: z.literal('msi-carddugout-receipt-v1'),
  device: text(80), runId: text(100), expectedExportedAt: text(40),
  observations: z.array(z.object({
    sequence: z.number().int().min(1).max(5000),
    recordId: text(150), label: text(400),
    variantKey: z.string().max(600).nullable(), slabKey: z.string().max(150).nullable(), location: z.string().max(100).nullable(),
  }).strict()).min(1).max(5000),
}).strict();
export function reconcileDeviceReceipt(expected: DugoutManifest, raw: string, now = new Date()) {
  if (raw.length > 2_000_000) return null;
  try {
    const parsed = receiptSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.expectedExportedAt !== expected.exportedAt) return null;
    const { observations, device, runId } = parsed.data;
    const sequenceValid = observations.every((row, i) => row.sequence === i + 1);
    const manifest = parseDugoutManifest(JSON.stringify({
      format: CARDDUGOUT_FORMAT, exportedAt: now.toISOString(),
      records: observations.map(({ sequence: _sequence, ...record }) => record),
    }));
    if (!manifest) return null;
    const result = reconcileDugout(expected, manifest);
    return { device, runId, sequenceValid, ...result, complete: sequenceValid && result.expected > 0 && result.matched === result.expected && result.issues.length === 0 };
  } catch { return null; }
}

/** Portable cross-product paired observations; no personal fan records or private
 * account IDs. Stable source athlete IDs must be explicitly mapped by reviewer. */
const observationSchema = z.object({
  date: day, metricValue: z.number().finite().min(-1_000_000).max(1_000_000),
  soldMedianUsd: z.number().positive().finite().max(10_000_000),
  salesCount: z.number().int().min(3).max(1_000_000),
}).strict();
const performanceSchema = z.object({
  format: z.literal('msi-performance-pairs-v1'), variantGradeKey: text(1000),
  athleteSource: z.enum(['hoops-intel', 'deep-seats']), athleteSourceId: text(150),
  athleteName: text(80), metric: text(100), unit: text(50), marketSource: text(120),
  rows: z.array(observationSchema).min(6).max(500),
}).strict();
export type PerformancePairs = z.infer<typeof performanceSchema>;
export function parsePerformancePairs(raw: string, identity: CardIdentity, now = new Date()) {
  if (raw.length > 500_000) return null;
  try {
    const result = performanceSchema.safeParse(JSON.parse(raw));
    if (!result.success || result.data.variantGradeKey !== gradedVariant(identity) ||
        normalizeIdentity(result.data.athleteName) !== normalizeIdentity(identity.player)) return null;
    const rows = [...result.data.rows].sort((a, b) => a.date.localeCompare(b.date));
    if (rows.some((row, i) => row.date > now.toISOString().slice(0, 10) || (i > 0 && rows[i - 1]!.date === row.date))) return null;
    return { ...result.data, rows };
  } catch { return null; }
}
export function pairedCorrelation(pairs: PerformancePairs) {
  const n = pairs.rows.length;
  if (n < 6) return null;
  const x = pairs.rows.map(row => row.metricValue), y = pairs.rows.map(row => row.soldMedianUsd);
  const mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n;
  let covariance = 0, xv = 0, yv = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i]! - mx, dy = y[i]! - my;
    covariance += dx * dy; xv += dx * dx; yv += dy * dy;
  }
  return xv > 0 && yv > 0 ? Math.max(-1, Math.min(1, covariance / Math.sqrt(xv * yv))) : null;
}

export const PILOT_CHECKS = ['consent', 'license', 'quota', 'recognition', 'physical', 'dealer', 'privacy', 'billing', 'support'] as const;
export type PilotCheck = typeof PILOT_CHECKS[number];
export function pilotChecklist(checked: readonly PilotCheck[]) {
  const passed = PILOT_CHECKS.filter(key => checked.includes(key));
  // A local checklist is not a grant of authorization, payment or deployment.
  return { complete: passed.length, total: PILOT_CHECKS.length, remaining: PILOT_CHECKS.filter(key => !passed.includes(key)) };
}
