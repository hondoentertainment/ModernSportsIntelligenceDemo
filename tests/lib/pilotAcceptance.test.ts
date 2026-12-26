import { describe, expect, it } from 'vitest';
import type { CardIdentity } from '../../lib/intake/cardIdentity';
import {
  compareRecognition, createRecognitionMeasurement, observedPlacement, recognitionPilotSummary,
} from '../../lib/intake/pilotAcceptance';
import { CARDDUGOUT_FORMAT, reconcileDugout } from '../../lib/intake/dealerOperations';

const truth: CardIdentity = {
  player: 'Aaron Judge', year: 2022, manufacturer: 'Topps', set: 'Chrome', parallel: 'Refractor',
  cardNumber: '99', sport: 'Baseball', league: 'MLB', gradingCompany: 'PSA', grade: '10',
};
const timing = { analysisSeconds: 2, reviewSeconds: 3, manualSeconds: 15 };
describe('recognition pilot acceptance', () => {
  it('requires all exact printed fields and grade; rejects lookalike parallels and missing details', () => {
    expect(compareRecognition(truth, { ...truth, cardNumber: '#99' })).toMatchObject({ outcome: 'exact', matchingFields: 8 });
    expect(compareRecognition(truth, { ...truth, parallel: 'Base' })).toMatchObject({ outcome: 'conflict', conflictingFields: ['parallel'] });
    expect(compareRecognition(truth, { ...truth, cardNumber: null })).toMatchObject({ outcome: 'partial', missingFields: ['cardNumber'] });
    expect(compareRecognition(truth, null)).toMatchObject({ outcome: 'unavailable', matchingFields: 0 });
    expect(() => compareRecognition({ ...truth, parallel: 'Unknown' }, truth)).toThrow();
  });
  it('requires explicit evidence of Raw rather than inferring from missing grader', () => {
    const raw = { ...truth, gradingCompany: null, grade: 'Raw' };
    expect(compareRecognition(raw, raw).outcome).toBe('exact');
    expect(compareRecognition(raw, { ...raw, grade: null }).outcome).toBe('partial');
  });
  it('records actual duration and no card identity or photograph in measurements', () => {
    const measured = createRecognitionMeasurement(1, truth, truth, timing, 'corrected_or_confirmed');
    expect(measured.outcome).toBe('exact');
    expect(JSON.stringify(measured)).not.toContain(truth.player);
    expect(() => createRecognitionMeasurement(1, truth, truth, { ...timing, reviewSeconds: 0 }, 'corrected_or_confirmed')).toThrow();
    expect(() => createRecognitionMeasurement(1, truth, truth, { ...timing, manualSeconds: Number.NaN }, 'corrected_or_confirmed')).toThrow();
  });
  it('requires fifty distinct trial rows and complete operational gates', () => {
    const rows = Array.from({ length: 50 }, (_, i) => createRecognitionMeasurement(i + 1, truth, truth, timing, 'corrected_or_confirmed'));
    expect(recognitionPilotSummary(rows.slice(0, 49)).engineeringGateMet).toBe(false);
    expect(recognitionPilotSummary(rows)).toMatchObject({ total: 50, exact: 50, engineeringGateMet: true, secondsSaved: 500 });
    expect(recognitionPilotSummary([...rows.slice(0, 49), rows[0]!]).engineeringGateMet).toBe(false);
    expect(recognitionPilotSummary([...rows.slice(0, 49), { ...rows[49]!, finalOutcome: 'rejected' }]).engineeringGateMet).toBe(false);
    expect(recognitionPilotSummary(rows.map(row => ({ ...row, manualSeconds: 1 }))).engineeringGateMet).toBe(false);
  });
});
describe('independent physical observation', () => {
  const now = new Date('2026-12-26T12:00:00Z');
  it('requires a physical label, location and slab certificate; rejects raw with cert', () => {
    expect(observedPlacement('', truth, 'A-1', '123', now)).toBeNull();
    expect(observedPlacement('record-a', truth, 'A-1', '', now)).toBeNull();
    expect(observedPlacement('record-a', truth, '', '123', now)).toBeNull();
    expect(observedPlacement('record-a', { ...truth, gradingCompany: null, grade: 'Raw' }, 'A-1', '123', now)).toBeNull();
  });
  it('reconciles independent evidence but rejects wrong printed variants, locations, and certs', () => {
    const original = observedPlacement('record-a', truth, 'A-1', '12345678', now)!;
    const manifest = { format: CARDDUGOUT_FORMAT, exportedAt: now.toISOString(), records: [original] };
    expect(reconcileDugout(manifest, manifest).matched).toBe(1);
    for (const row of [
      observedPlacement('record-a', { ...truth, parallel: 'Base' }, 'A-1', '12345678', now)!,
      observedPlacement('record-a', truth, 'B-1', '12345678', now)!,
      observedPlacement('record-a', truth, 'A-1', '87654321', now)!,
      { ...original, slabKey: null },
    ]) {
      expect(reconcileDugout(manifest, { ...manifest, records: [row] }).matched).toBe(0);
    }
    expect(reconcileDugout({ ...manifest, records: [{ ...original, slabKey: null }] }, { ...manifest, records: [{ ...original, slabKey: null }] }).matched).toBe(0);
  });
});
