import { z } from 'zod';
import { cardIdentitySchema, type CardIdentity } from './cardIdentity';
import { gradedVariant, readAmount, targetReview, reconcileDeviceReceipt } from './dealerIntelligence';
import { parseDugoutManifest, type DugoutManifest } from './dealerOperations';
import { recognitionPilotSummary, type RecognitionMeasurement } from './pilotAcceptance';

export const WATCH_LIMIT = 200;
const watchSchema = z.object({
  identity: cardIdentitySchema,
  targetUsd: z.number().finite().positive().max(10_000_000),
}).strict();
export type WatchTarget = { key: string; identity: CardIdentity; targetUsd: number };
export type WatchEvidence = { median: number | null; coverageComplete: boolean; checkedAt: number };
export function makeWatchTarget(identity: CardIdentity, value: string | number): WatchTarget | null {
  const targetUsd = typeof value === 'string' ? readAmount(value) : value;
  const parsed = watchSchema.safeParse({ identity, targetUsd });
  const key = parsed.success ? gradedVariant(parsed.data.identity) : null;
  return parsed.success && key ? { ...parsed.data, key } : null;
}
export function upsertWatchTarget(rows: readonly WatchTarget[], target: WatchTarget): WatchTarget[] | null {
  const checked = makeWatchTarget(target.identity, target.targetUsd);
  if (!checked || target.key !== checked.key) return null;
  const index = rows.findIndex(row => row.key === checked.key);
  if (index < 0 && rows.length >= WATCH_LIMIT) return null;
  return index < 0 ? [...rows, checked] : rows.map((row, i) => i === index ? checked : row);
}
const watchFile = z.object({
  format: z.literal('msi-watch-targets-v1'), demo: z.boolean(),
  targets: z.array(watchSchema).max(WATCH_LIMIT),
}).strict();
export function parseWatchTargets(raw: string, demo: boolean): WatchTarget[] | null {
  if (raw.length > 250_000) return null;
  try {
    const parsed = watchFile.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.demo !== demo) return null;
    const result: WatchTarget[] = [];
    const keys = new Set<string>();
    for (const row of parsed.data.targets) {
      const target = makeWatchTarget(row.identity, row.targetUsd);
      if (!target || keys.has(target.key)) return null;
      keys.add(target.key); result.push(target);
    }
    return result;
  } catch { return null; }
}
export function watchTargetsFile(rows: readonly WatchTarget[], demo: boolean) {
  return { format: 'msi-watch-targets-v1', demo, targets: rows.map(({ identity, targetUsd }) => ({ identity, targetUsd })) };
}
export function watchReview(target: WatchTarget, evidence: WatchEvidence | undefined, now = Date.now()) {
  if (!evidence) return 'not_checked' as const;
  return targetReview(evidence, target.targetUsd, evidence.checkedAt, now);
}

const fields = ['player', 'year', 'manufacturer', 'set', 'parallel', 'cardNumber', 'gradingCompany', 'grade'] as const;
const duration = z.number().finite().positive().max(3600);
const measurementSchema = z.object({
  sample: z.number().int().min(1).max(500),
  outcome: z.enum(['exact', 'partial', 'conflict', 'unavailable']),
  matchingFields: z.number().int().min(0).max(8),
  missingFields: z.array(z.enum(fields)).max(8),
  conflictingFields: z.array(z.enum(fields)).max(8),
  analysisSeconds: duration, reviewSeconds: duration, manualSeconds: duration,
  finalOutcome: z.enum(['corrected_or_confirmed', 'rejected']),
}).strict();
const checkpointSchema = z.object({
  format: z.literal('msi-recognition-pilot-v1'), demo: z.boolean(),
  measurements: z.array(measurementSchema).min(1).max(500), summary: z.unknown().optional(),
  exportedAt: z.string().min(10).max(40),
}).strict();
export function validRecognitionMeasurement(row: RecognitionMeasurement, index: number) {
  if (row.sample !== index + 1) return false;
  const partitions = [...row.missingFields, ...row.conflictingFields];
  if (new Set(partitions).size !== partitions.length || row.matchingFields + partitions.length !== 8) return false;
  if (row.outcome === 'unavailable') return row.matchingFields === 0 && row.missingFields.length === 8 && !row.conflictingFields.length;
  if (row.outcome === 'exact') return row.matchingFields === 8 && partitions.length === 0;
  if (row.outcome === 'conflict') return row.conflictingFields.length > 0;
  return row.missingFields.length > 0 && !row.conflictingFields.length;
}
/** Restores one self-reported session, not external proof; never merges files or trusts a supplied summary. */
export function parseRecognitionCheckpoint(raw: string, demo: boolean, now = Date.now()) {
  if (raw.length > 1_000_000) return null;
  try {
    const parsed = checkpointSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.demo !== demo) return null;
    const at = Date.parse(parsed.data.exportedAt);
    if (!Number.isFinite(at) || at > now || !parsed.data.measurements.every(validRecognitionMeasurement)) return null;
    const rows: RecognitionMeasurement[] = parsed.data.measurements;
    return { rows, summary: recognitionPilotSummary(rows), exportedAt: parsed.data.exportedAt };
  } catch { return null; }
}

/** Canonical UTF-8 JSON: order and each field are bound, including expected labels/certificates.
 * This is a snapshot integrity check, not a signature or device attestation. */
export function manifestFingerprintInput(manifest: DugoutManifest): string {
  return JSON.stringify(['msi-carddugout-snapshot-v2', manifest.format, manifest.exportedAt,
    manifest.records.map(row => [row.recordId, row.label, row.variantKey, row.slabKey, row.location])]);
}
export async function manifestFingerprint(manifest: DugoutManifest): Promise<string> {
  const bytes = new TextEncoder().encode(manifestFingerprintInput(manifest));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}
/** V1 remains readable, but only v2 binds every record to the frozen snapshot. */
export async function reconcileBoundReceipt(expected: DugoutManifest, raw: string, now = new Date()) {
  if (raw.length > 2_000_000 || !parseDugoutManifest(JSON.stringify(expected))) return null;
  try {
    const payload: unknown = JSON.parse(raw);
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    const item = payload as Record<string, unknown>;
    if (item.format === 'msi-carddugout-receipt-v1') {
      const result = reconcileDeviceReceipt(expected, raw, now);
      return result ? { ...result, snapshotBound: false, fingerprint: null } : null;
    }
    if (item.format !== 'msi-carddugout-receipt-v2' || typeof item.expectedFingerprint !== 'string' ||
        !/^[a-f0-9]{64}$/.test(item.expectedFingerprint)) return null;
    const fingerprint = await manifestFingerprint(expected);
    if (fingerprint !== item.expectedFingerprint) return null;
    const { expectedFingerprint: _fingerprint, ...legacy } = item;
    const result = reconcileDeviceReceipt(expected, JSON.stringify({ ...legacy, format: 'msi-carddugout-receipt-v1' }), now);
    return result ? { ...result, snapshotBound: true, fingerprint } : null;
  } catch { return null; }
}
