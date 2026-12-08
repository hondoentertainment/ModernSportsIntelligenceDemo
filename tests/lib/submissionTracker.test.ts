import { describe, expect, it } from 'vitest';
import { store } from '../../lib/dal/syncStore';
import {
  GRADING_TRACKER_DISCLOSURE,
  addIsoDays,
  buildSubmission,
  collectionGradePatch,
  demoGradingSeed,
  gradingStorageKey,
  markReturned,
  outcomeLadder,
  readGradingSubmissions,
  serviceQuote,
  totalFees,
  writeGradingSubmissions,
} from '../../lib/grading/submissionTracker';

const TODAY = '2026-11-01';

describe('grading submission tracker', () => {
  it('prices demo fees, turnaround, and ROI by grade', () => {
    const regular = serviceQuote('PSA', 'regular');
    expect(regular?.days).toBe(30);
    expect(totalFees(regular!, 40)).toBe(68.4);
    expect(addIsoDays(TODAY, 30)).toBe('2026-12-01');
    expect(serviceQuote('PSA', 'regular')?.company).toBe('PSA');

    const row = buildSubmission({
      id: 'row-1',
      cardId: '5',
      player: 'Julio Rodriguez',
      detail: '2019 Bowman',
      company: 'PSA',
      serviceLevel: 'regular',
      declaredValue: 40,
      submittedOn: TODAY,
    });
    expect(row?.expectedReturnOn).toBe('2026-12-01');
    expect(row?.feesUsd).toBe(68.4);
    expect(buildSubmission({ ...row!, player: ' ', declaredValue: 0 })).toBeNull();

    const ladder = outcomeLadder({
      cardId: '5',
      player: 'Julio Rodriguez',
      company: 'PSA',
      declaredValue: 40,
      feesUsd: row!.feesUsd,
      nowMs: Date.parse('2026-12-01T00:00:00.000Z'),
    });
    expect(ladder.confidence).toBeGreaterThanOrEqual(1);
    expect(ladder.confidence).toBeLessThanOrEqual(5);
    expect(ladder.rows.map((item) => item.grade)).toEqual(['8', '9', '9.5', '10']);
    expect(ladder.rows[3]?.expectedUsd).toBeGreaterThan(ladder.rows[0]?.expectedUsd ?? 0);
    expect(ladder.rows.every((item) => item.roi != null)).toBe(true);
    expect(GRADING_TRACKER_DISCLOSURE).toMatch(/not a live psa/i);

    const unlinked = outcomeLadder({
      cardId: null,
      player: 'Victor Wembanyama',
      company: 'CGC',
      declaredValue: 220,
      feesUsd: 100,
    });
    expect(unlinked.confidence).toBeNull();
    expect(unlinked.anchorUsd).toBe(220);
  });

  it('seeds per user, marks a return, and patches the book grade', () => {
    expect(gradingStorageKey('one')).not.toBe(gradingStorageKey('two'));
    const first = readGradingSubmissions('one', TODAY);
    expect(first.map((row) => row.player)).toEqual(['Julio Rodriguez', 'Victor Wembanyama']);
    expect(demoGradingSeed(TODAY)[1]?.company).toBe('CGC');
    readGradingSubmissions('one', '2026-01-01');
    expect(readGradingSubmissions('one', TODAY)[0]?.submittedOn).toBe(TODAY);

    const returned = markReturned(first, 'seed-julio-psa', '10', '99887766', '2026-12-08');
    expect(returned?.[0]?.status).toBe('returned');
    expect(returned?.[0]?.returnedGrade).toBe('10');
    expect(returned?.[0]?.certNumber).toBe('99887766');
    expect(markReturned(first, 'missing', '10', '', TODAY)).toBeNull();
    expect(markReturned(first, 'seed-julio-psa', '7', '', TODAY)).toBeNull();
    writeGradingSubmissions('one', returned!);
    expect(readGradingSubmissions('one')[0]?.status).toBe('returned');
    expect(readGradingSubmissions('two', TODAY)[0]?.status).toBe('in_transit');

    const patch = collectionGradePatch('CGC', '9.5', ' 445566 ');
    expect(patch.gradingCompany).toBe('CGC');
    expect(patch.grade).toBe('9.5');
    expect(patch.isGraded).toBe(true);
    expect(patch.certNumber).toBe('445566');
    expect(collectionGradePatch('PSA', '10', ' ').certNumber).toBeUndefined();

    store.set(gradingStorageKey('one'), { bad: true });
    expect(readGradingSubmissions('one')).toEqual([]);
    writeGradingSubmissions('one', []);
    expect(readGradingSubmissions('one')).toEqual([]);
  });
});
