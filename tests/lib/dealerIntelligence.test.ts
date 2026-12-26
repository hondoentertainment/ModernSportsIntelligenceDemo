import { describe, expect, it } from 'vitest';
import type { CardIdentity } from '../../lib/intake/cardIdentity';
import type { DealerRecord } from '../../lib/intake/dealerOperations';
import { makeDugoutManifest } from '../../lib/intake/dealerOperations';
import { catalogVariants, dealEconomics, dealerProfitability, gradedVariant, gradingEconomics, marketObservation, pairedCorrelation, parsePerformancePairs, pilotChecklist, processPhotoBatch, readAmount, reconcileDeviceReceipt, targetReview, universalVariant } from '../../lib/intake/dealerIntelligence';
import { emptySales, type ReviewedSalesResult } from '../../lib/pricing/reviewedSales';
import { parseHoopsForm } from '../../lib/intake/hoopsForm';
import { recognitionPilotSummary, type RecognitionMeasurement } from '../../lib/intake/pilotAcceptance';
import type { CardInventory } from '../../types';

const identity: CardIdentity = { player: 'Test Athlete', year: 2024, manufacturer: 'Topps', set: 'Chrome', parallel: 'Base', cardNumber: '#99', sport: 'Baseball', league: 'MLB', gradingCompany: null, grade: 'Raw' };
const record: DealerRecord = { recordId: 'copy1', origin: 'holding', player: identity.player, year: identity.year, manufacturer: identity.manufacturer, set: identity.set, parallel: identity.parallel, cardNumber: identity.cardNumber, sport: identity.sport, league: identity.league, grader: null, grade: 'Raw', cert: null, location: 'A1', cost: 10, status: 'active', disclosure: 'Test only' };
const date = new Date('2026-12-26T12:00:00Z');
const now = date.getTime();

describe('dealer intelligence algorithms', () => {
  it('keeps exact variant, grade and physical copy distinct; missing variants do not merge', () => {
    const graded = { ...identity, gradingCompany: 'PSA' as const, grade: '10' };
    expect(universalVariant(graded)).toBe(universalVariant(identity));
    expect(gradedVariant(graded)).not.toBe(gradedVariant(identity));
    expect(universalVariant({ ...identity, sport: 'Basketball', league: 'NBA' })).not.toBe(universalVariant(identity));
    expect(universalVariant({ ...identity, parallel: 'Unknown' })).toBeNull();
    expect(catalogVariants([record, { ...record, recordId: 'copy2', grader: 'PSA', grade: '10' }, { ...record, recordId: 'copy3', parallel: 'Unknown' }])).toMatchObject({ unresolved: 1, entries: [{ copies: 2, grades: ['Raw', 'PSA 10'] }] });
  });
  it('bounds batch parallelism and exposes provider failures; stops scheduling new requests', async () => {
    let active = 0, peak = 0;
    const results: [number, number | null][] = [];
    await processPhotoBatch([1,2,3,4,5], async item => {
      active++; peak = Math.max(peak, active);
      await Promise.resolve(); active--;
      if (item === 3) throw new Error('test');
      return item * 2;
    }, (i, result) => results.push([i, result]), () => false);
    expect(peak).toBe(2);
    expect(results.sort((a,b) => a[0] - b[0])).toEqual([[1,2],[2,4],[3,null],[4,8],[5,10]]);
    let stopped = false, calls = 0;
    await processPhotoBatch([1,2,3,4], async () => { calls++; stopped = true; return true; }, () => { throw new Error('Cancelled'); }, () => stopped);
    expect(calls).toBe(1);
  });
  it('does not use unconfigured, outlying, duplicate, future or incomplete sales for alerts', () => {
    expect(marketObservation(emptySales('not_configured', 'disabled'), now).median).toBeNull();
    const rows = [20,30,40,500].map((priceUsd,i) => ({ id: String(i), title: 'Test', soldAt: '2026-12-20', priceUsd, venue: 'Test', evidenceUrl: 'https://example.invalid/' + i }));
    const result: ReviewedSalesResult = { ...emptySales('ok', 'test'), sales: [...rows, rows[0]!], anomalies: ['3'], coverageComplete: true };
    const obs = marketObservation(result, now);
    expect(obs).toMatchObject({ count: 3, median: 30, recent30: 3, low: 20, high: 40 });
    expect(targetReview(obs, 30, now, now)).toBe('at_or_below');
    expect(targetReview(obs, 20, now, now)).toBe('above');
    expect(targetReview({ ...obs, coverageComplete: false }, 30, now, now)).toBe('insufficient');
    expect(targetReview(obs, 30, now - 86400001, now)).toBe('insufficient');
  });
  it('requires explicit amounts, preserves missing profitability and computes scenario break-even', () => {
    expect(readAmount('')).toBeNull(); expect(readAmount('0')).toBe(0); expect(readAmount('-1')).toBeNull();
    expect(dealEconomics(10, 20, 10, 2)).toMatchObject({ net: 16, contribution: 6 });
    expect(dealEconomics(10, null, 10, 2)).toBeNull();
    const book: CardInventory[] = [{ id: 'empty', status: 'sold' } as CardInventory, { id: 'known', status: 'sold', salePrice: 200, realizedGainLoss: 50 } as CardInventory];
    expect(dealerProfitability(book)).toMatchObject({ sold: 2, revenueKnown: 1, revenueUsd: 200, gainKnown: 1, realizedUsd: 50, realizedMargin: 0.25 });
    expect(gradingEconomics(100, 20, 10, 10, [{ probability: 50, sale: 100 }, { probability: 50, sale: 200 }])).toMatchObject({ rawNet: 90, scenarioNet: 105, incremental: 15 });
    expect(gradingEconomics(100, 20, 10, 10, [{ probability: 90, sale: 200 }])).toBeNull();
  });
  it('binds read-only device receipt to a frozen manifest and flags sequence gaps and mismatches', () => {
    const expected = makeDugoutManifest([record], date);
    const receipt = { format: 'msi-carddugout-receipt-v1', device: 'fixture', runId: 'run', expectedExportedAt: expected.exportedAt, observations: [{ ...expected.records[0], sequence: 1 }] };
    expect(reconcileDeviceReceipt(expected, JSON.stringify(receipt), date)).toMatchObject({ matched: 1, sequenceValid: true, complete: true });
    expect(reconcileDeviceReceipt(expected, JSON.stringify({ ...receipt, expectedExportedAt: 'other' }), date)).toBeNull();
    expect(reconcileDeviceReceipt(expected, JSON.stringify({ ...receipt, observations: [{ ...receipt.observations[0], sequence: 2 }] }), date)).toMatchObject({ sequenceValid: false, complete: false });
    expect(reconcileDeviceReceipt(expected, JSON.stringify({ ...receipt, observations: [{ ...receipt.observations[0], location: 'wrong' }] }), date)).toMatchObject({ matched: 0, complete: false });
  });
  it('pairs only the selected variant and grade, rejects duplicate and future dates, and computes descriptive correlation', () => {
    const rows = [1,2,3,4,5,6].map(i => ({ date: '2026-12-0' + i, metricValue: i, soldMedianUsd: i * 10, salesCount: 3 }));
    const raw = { format: 'msi-performance-pairs-v1', variantGradeKey: gradedVariant(identity), athleteSource: 'hoops-intel', athleteSourceId: 'fixture', athleteName: identity.player, metric: 'points', unit: 'pts', marketSource: 'fixture', rows };
    const pairs = parsePerformancePairs(JSON.stringify(raw), identity, date);
    expect(pairs && pairedCorrelation(pairs)).toBeCloseTo(1);
    expect(parsePerformancePairs(JSON.stringify({ ...raw, rows: [...rows, rows[0]] }), identity, date)).toBeNull();
    expect(parsePerformancePairs(JSON.stringify(raw), { ...identity, parallel: 'Refractor' }, date)).toBeNull();
    expect(parsePerformancePairs(JSON.stringify({ ...raw, rows: rows.slice(0,5) }), identity, date)).toBeNull();
  });
  it('accepts only bounded, correctly identified recent Hoops form rows', () => {
    const form = { espnId: 13, seasonLabel: '2026-27', games: [{ date: '2026-12-20', opponent: 'SEA', home: true, result: 'W', pts: 30, reb: 5, ast: 7 }] };
    expect(parseHoopsForm(form, 13, date)).toEqual(form);
    expect(parseHoopsForm(form, 12, date)).toBeNull();
    expect(parseHoopsForm({ ...form, games: [{ ...form.games[0], date: '2026-12-30' }] }, 13, date)).toBeNull();
  });
  it('keeps commercial readiness a checklist and expansion target measured rather than assumed', () => {
    expect(pilotChecklist(['consent', 'consent'])).toMatchObject({ complete: 1, total: 9 });
    expect(recognitionPilotSummary([]).expansionGateMet).toBe(false);
    const rows: RecognitionMeasurement[] = Array.from({ length: 500 }, (_, i) => ({ sample: i + 1, outcome: 'exact', matchingFields: 8, missingFields: [], conflictingFields: [], analysisSeconds: 1, reviewSeconds: 2, manualSeconds: 12, finalOutcome: 'corrected_or_confirmed' }));
    expect(recognitionPilotSummary(rows)).toMatchObject({ expansionGateMet: true, reductionRate: 0.75 });
    expect(recognitionPilotSummary([...rows.slice(0,499), rows[0]!]).expansionGateMet).toBe(false);
  });
});
