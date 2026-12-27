import { describe, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import type { CardIdentity } from '../../lib/intake/cardIdentity';
import type { DealerRecord } from '../../lib/intake/dealerOperations';
import { makeDugoutManifest, reconcileDugout } from '../../lib/intake/dealerOperations';
import { makeWatchTarget, upsertWatchTarget, parseWatchTargets, watchTargetsFile, watchReview, parseRecognitionCheckpoint, manifestFingerprint, reconcileBoundReceipt } from '../../lib/intake/dealerContinuation';

const date = new Date('2026-12-26T12:00:00Z');
const now = date.getTime();
const identity: CardIdentity = { player: 'Test Athlete', year: 2024, manufacturer: 'Topps', set: 'Chrome', parallel: 'Base', cardNumber: '#99', sport: 'Baseball', league: 'MLB', gradingCompany: null, grade: 'Raw' };
const record: DealerRecord = { recordId: 'copy1', origin: 'holding', player: identity.player, year: identity.year, manufacturer: identity.manufacturer, set: identity.set, parallel: identity.parallel, cardNumber: '99', sport: identity.sport, league: identity.league, grader: null, grade: 'Raw', cert: null, location: 'A1', cost: 10, status: 'active', disclosure: 'Fixture' };

describe('resumable dealer workflows', () => {
  it('indexes watch targets by exact grade, updates rather than duplicates, and rejects incomplete variants', () => {
    const raw = makeWatchTarget(identity, '30')!;
    const slab = makeWatchTarget({ ...identity, gradingCompany: 'PSA', grade: '10' }, '40')!;
    expect(raw.key).not.toBe(slab.key);
    const targets = upsertWatchTarget([raw], slab)!;
    expect(targets).toHaveLength(2);
    expect(upsertWatchTarget(targets, makeWatchTarget(identity, '35')!)?.[0]?.targetUsd).toBe(35);
    expect(makeWatchTarget({ ...identity, parallel: 'Unknown' }, 10)).toBeNull();
    expect(makeWatchTarget(identity, 0)).toBeNull();
    expect(upsertWatchTarget(targets, { ...raw, key: slab.key })).toBeNull();
  });
  it('strictly round-trips only user-defined thresholds and enforces the demo boundary', () => {
    const target = makeWatchTarget(identity, 30)!;
    const file = watchTargetsFile([target], false);
    expect(parseWatchTargets(JSON.stringify(file), false)).toEqual([target]);
    expect(parseWatchTargets(JSON.stringify(file), true)).toBeNull();
    expect(parseWatchTargets(JSON.stringify({ ...file, targets: [...file.targets, ...file.targets] }), false)).toBeNull();
    expect(parseWatchTargets(JSON.stringify({ ...file, targets: [{ ...file.targets[0], median: 5 }] }), false)).toBeNull();
    expect(watchReview(target, undefined, now)).toBe('not_checked');
    expect(watchReview(target, { median: 29, coverageComplete: true, checkedAt: now }, now)).toBe('at_or_below');
    expect(watchReview(target, { median: 29, coverageComplete: false, checkedAt: now }, now)).toBe('insufficient');
    expect(watchReview(target, { median: 29, coverageComplete: true, checkedAt: now - 86400001 }, now)).toBe('insufficient');
  });
  it('validates recognition checkpoints, recalculates totals, rejects duplicate, contradictory, future, or cross-mode sessions', () => {
    const sample = { sample: 1, outcome: 'exact', matchingFields: 8, missingFields: [], conflictingFields: [], analysisSeconds: 1, reviewSeconds: 2, manualSeconds: 9, finalOutcome: 'corrected_or_confirmed' };
    const report = { format: 'msi-recognition-pilot-v1', demo: false, measurements: [sample], summary: { total: 500, expansionGateMet: true }, exportedAt: date.toISOString() };
    const resumed = parseRecognitionCheckpoint(JSON.stringify(report), false, now);
    expect(resumed?.summary).toMatchObject({ total: 1, exact: 1, expansionGateMet: false });
    expect(parseRecognitionCheckpoint(JSON.stringify(report), true, now)).toBeNull();
    expect(parseRecognitionCheckpoint(JSON.stringify({ ...report, measurements: [sample, sample] }), false, now)).toBeNull();
    expect(parseRecognitionCheckpoint(JSON.stringify({ ...report, measurements: [{ ...sample, outcome: 'partial' }] }), false, now)).toBeNull();
    expect(parseRecognitionCheckpoint(JSON.stringify({ ...report, measurements: [{ ...sample, manualSeconds: 0 }] }), false, now)).toBeNull();
    expect(parseRecognitionCheckpoint(JSON.stringify({ ...report, exportedAt: '2026-12-27T00:00:00Z' }), false, now)).toBeNull();
    const partial = { ...sample, outcome: 'partial', matchingFields: 6, missingFields: ['player', 'player'] };
    expect(parseRecognitionCheckpoint(JSON.stringify({ ...report, measurements: [partial] }), false, now)).toBeNull();
  });
  it('binds every expected snapshot field, distinguishes V1 legacy receipts, and rejects altered snapshots', async () => {
    vi.stubGlobal('crypto', webcrypto);
    try {
      const expected = makeDugoutManifest([record], date);
      const fingerprint = await manifestFingerprint(expected);
      expect(fingerprint).toMatch(/^[0-9a-f]{64}$/);
      const receipt = { format: 'msi-carddugout-receipt-v2', device: 'fixture', runId: 'run', expectedExportedAt: expected.exportedAt, expectedFingerprint: fingerprint, observations: [{ ...expected.records[0], sequence: 1 }] };
      expect(await reconcileBoundReceipt(expected, JSON.stringify(receipt), date)).toMatchObject({ matched: 1, complete: true, snapshotBound: true });
      const changed = { ...expected, records: [{ ...expected.records[0]!, label: 'changed label' }] };
      expect(await manifestFingerprint(changed)).not.toBe(fingerprint);
      expect(await reconcileBoundReceipt(changed, JSON.stringify(receipt), date)).toBeNull();
      const { expectedFingerprint: _digest, ...legacy } = receipt;
      expect(await reconcileBoundReceipt(expected, JSON.stringify({ ...legacy, format: 'msi-carddugout-receipt-v1' }), date)).toMatchObject({ complete: true, snapshotBound: false });
    } finally { vi.unstubAllGlobals(); }
  });
  it('does not confirm malformed identity tuples or mismatched grader certificates even if both imports agree', () => {
    const expected = makeDugoutManifest([record], date);
    const rawWithCert = { ...expected, records: [{ ...expected.records[0]!, slabKey: 'psa:cert' }] };
    expect(reconcileDugout(rawWithCert, rawWithCert).matched).toBe(0);
    const graded = makeDugoutManifest([{ ...record, grader: 'PSA', grade: '10', cert: '123' }], date);
    const wrong = { ...graded, records: [{ ...graded.records[0]!, slabKey: 'bgs:123' }] };
    expect(reconcileDugout(wrong, wrong).matched).toBe(0);
  });
});
