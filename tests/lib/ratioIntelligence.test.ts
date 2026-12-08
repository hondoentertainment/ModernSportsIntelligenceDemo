import { describe, expect, it } from 'vitest';
import {
  RATIO_DESK_DISCLOSURE,
  RATIO_INTELLIGENCE_DISCLOSURE,
  analyzeGradeRatios,
  analyzePlayerRatios,
  analyzeVariationRatios,
  assembleRatioDesk,
  compareRatioDeskPoints,
  buildRatioDesk,
  buildRatioIntelligenceReport,
  gradeRatioForCard,
  outlierKeys,
  parseGradeNumber,
  ratioSamplesFromMarks,
  ratioStats,
  samplesFromReport,
  variationFamilySet,
  variationKind,
  type RatioIntelligenceReport,
  type RatioSample,
} from '../../lib/analytics/ratioIntelligence';
import { makeCard } from '../helpers';
import type { MarketComp } from '../../types';

function comp(title: string, price: number): MarketComp {
  return {
    title,
    price,
    condition: 'PSA',
    soldAt: '2026-08-01',
  };
}

describe('ratioIntelligence', () => {
  it('parses grades and classifies variation kinds', () => {
    expect(parseGradeNumber('PSA 10')).toBe(10);
    expect(parseGradeNumber('9.5')).toBe(9.5);
    expect(parseGradeNumber('raw')).toBeNull();
    expect(variationKind(makeCard({ set: 'Chrome', isAutographed: false }))).toBe('base');
    expect(variationKind(makeCard({ set: 'Chrome Refractor', isAutographed: false }))).toBe('parallel');
    expect(variationKind(makeCard({ isAutographed: true }))).toBe('auto');
    expect(variationKind(makeCard({ cardNumber: '12/99' }))).toBe('numbered');
    expect(variationFamilySet('Chrome Gold Refractor')).toBe('chrome');
  });

  it('returns null for sold cards and empty marks', () => {
    expect(gradeRatioForCard(makeCard({ status: 'sold', currentValue: 500 }))).toBeNull();
    expect(
      gradeRatioForCard(
        makeCard({ currentValue: 0, purchasePrice: 0, salesData: [] }),
      ),
    ).toBeNull();
  });

  it('flags missing grades and thin comps without inventing a deep book', () => {
    const row = gradeRatioForCard(
      makeCard({
        id: 'thin',
        isGraded: true,
        grade: '10',
        currentValue: 400,
        salesData: [comp('PSA 10 sale', 400)],
      }),
    );
    expect(row).not.toBeNull();
    expect(row?.psa10).toBe(400);
    expect(row?.missingGrades).toContain('raw');
    expect(row?.thinTape).toBe(true);
    expect(row?.rationale).toMatch(/missing|thin/i);
  });

  it('builds a comps-backed 10/9/raw ladder when titles exist', () => {
    const row = gradeRatioForCard(
      makeCard({
        id: 'ladder',
        currentValue: 100,
        salesData: [
          comp('2023 Chrome raw NM', 100),
          comp('2023 Chrome PSA 9', 180),
          comp('2023 Chrome PSA 10', 400),
          comp('2023 Chrome PSA 10 gem', 420),
        ],
      }),
    );
    expect(row?.source).toBe('comps');
    expect(row?.psa10Over9).toBeGreaterThan(1);
    expect(row?.psa9OverRaw).toBeGreaterThan(1);
    expect(row?.missingGrades).toEqual([]);
  });

  it('uses disclosed heuristic multipliers when comps omit grades', () => {
    const row = gradeRatioForCard(makeCard({ id: 'raw', isGraded: false, currentValue: 50, salesData: [] }));
    expect(row?.source).toBe('heuristic');
    expect(row?.psa9).toBeCloseTo(80);
    expect(row?.psa10).toBeCloseTo(175);
    expect(row?.thinTape).toBe(true);
  });

  it('fills raw from a PSA 9 comp when the card itself is graded 9', () => {
    const row = gradeRatioForCard(
      makeCard({
        id: 'psa9',
        isGraded: true,
        grade: '9',
        currentValue: 160,
        salesData: [comp('PSA 9 sold', 160), comp('another PSA 9', 170)],
      }),
    );
    expect(row?.psa9).toBeGreaterThan(0);
    expect(row?.source).toBe('mixed');
  });

  it('skips single-card players and ranks high/low when siblings exist', () => {
    expect(analyzePlayerRatios([makeCard({ player: 'Solo' })])).toEqual([]);
    const rows = analyzePlayerRatios([
      makeCard({ id: 'a', player: 'Shohei Ohtani', year: 2018, set: 'Update', currentValue: 800 }),
      makeCard({ id: 'b', player: 'Shohei Ohtani', year: 2023, set: 'Chrome', currentValue: 200 }),
      makeCard({ id: 'c', player: 'Other', currentValue: 50 }),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].player).toBe('Shohei Ohtani');
    expect(rows[0].highOverLow).toBe(4);
    expect(rows[0].thinTape).toBe(true);
  });

  it('compares parallel variation to a base sibling', () => {
    const rows = analyzeVariationRatios([
      makeCard({ id: 'base', player: 'Trout', year: 2011, set: 'Update', currentValue: 100 }),
      makeCard({
        id: 'ref',
        player: 'Trout',
        year: 2011,
        set: 'Update Refractor',
        currentValue: 250,
      }),
    ]);
    expect(rows[0].variationKind).toBe('parallel');
    expect(rows[0].ratioVsBase).toBe(2.5);
    expect(rows[0].rationale).toMatch(/vs base/i);
  });

  it('falls back to cheapest family mark when no base variation exists', () => {
    const rows = analyzeVariationRatios([
      makeCard({ id: 'gold', player: 'Judge', year: 2017, set: 'Chrome Gold', currentValue: 300 }),
      makeCard({ id: 'silver', player: 'Judge', year: 2017, set: 'Chrome Silver', currentValue: 150 }),
    ]);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0].baseMark).toBeNull();
    expect(rows[0].rationale).toMatch(/cheapest/i);
  });

  it('does not invent a heuristic fill when a graded 10 has no raw/9 comps', () => {
    const row = gradeRatioForCard(
      makeCard({
        id: 'only10',
        isGraded: true,
        grade: '10',
        currentValue: 400,
        salesData: [],
      }),
    );
    expect(row?.psa10).toBe(400);
    expect(row?.missingGrades).toEqual(expect.arrayContaining(['raw', 'psa9']));
    expect(row?.rationale).toMatch(/no heuristic fill/i);
  });

  it('uses raw sold-comp totalPrice and skips empty player keys', () => {
    const row = gradeRatioForCard(
      makeCard({
        id: 'raw-total',
        currentValue: 90,
        salesData: [
          { title: 'raw NM-MT', price: 0, totalPrice: 95, condition: 'raw', soldAt: '2026-08-01' },
          { title: 'PSA 9', price: 160, condition: 'PSA 9', soldAt: '2026-08-02' },
          { title: 'PSA 10', price: 350, condition: 'PSA 10', soldAt: '2026-08-03' },
          { title: 'PSA 10 gem', price: 360, condition: 'PSA 10', soldAt: '2026-08-04' },
        ],
      }),
    );
    expect(row?.rawMark).toBe(95);
    expect(row?.source).toBe('comps');
    expect(analyzePlayerRatios([makeCard({ player: '   ', currentValue: 50 }), makeCard({ id: '2', player: '   ', currentValue: 80 })])).toEqual([]);
  });

  it('skips all-base families after comparing against the cheapest sibling', () => {
    expect(
      analyzeVariationRatios([
        makeCard({ id: 'b1', player: 'Soto', year: 2020, set: 'Chrome', currentValue: 80 }),
        makeCard({ id: 'b2', player: 'Soto', year: 2020, set: 'Chrome', cardNumber: '2', currentValue: 120 }),
      ]),
    ).toEqual([]);
  });

  it('ranks three sibling holdings without a thin-pair disclaimer', () => {
    const rows = analyzePlayerRatios([
      makeCard({ id: '1', player: 'Acuña', year: 2018, set: 'Update', currentValue: 100 }),
      makeCard({ id: '2', player: 'Acuña', year: 2019, set: 'Chrome', currentValue: 200 }),
      makeCard({
        id: '3',
        player: 'Acuña',
        year: 2020,
        set: 'Prizm',
        currentValue: 300,
        salesData: [
          { title: 'a', price: 290, condition: 'raw', soldAt: '2026-08-01' },
          { title: 'b', price: 300, condition: 'raw', soldAt: '2026-08-02' },
          { title: 'c', price: 310, condition: 'raw', soldAt: '2026-08-03' },
        ],
      }),
    ]);
    expect(rows[0].cards).toHaveLength(3);
    expect(rows[0].rationale).toMatch(/across 3 holdings/i);
  });

  it('sorts grade ladders and multi-player spreads', () => {
    const grades = analyzeGradeRatios([
      makeCard({
        id: 'g1',
        player: 'One',
        currentValue: 100,
        salesData: [
          { title: 'raw', price: 100, condition: 'raw', soldAt: '2026-08-01' },
          { title: 'PSA 9', price: 150, condition: 'PSA 9', soldAt: '2026-08-02' },
          { title: 'PSA 10', price: 200, condition: 'PSA 10', soldAt: '2026-08-03' },
        ],
      }),
      makeCard({
        id: 'g2',
        player: 'Two',
        currentValue: 80,
        salesData: [
          { title: 'raw', price: 80, condition: 'raw', soldAt: '2026-08-01' },
          { title: 'PSA 9', price: 120, condition: 'PSA 9', soldAt: '2026-08-02' },
          { title: 'PSA 10', price: 360, condition: 'PSA 10', soldAt: '2026-08-03' },
        ],
      }),
    ]);
    expect(grades).toHaveLength(2);
    expect(grades[0].psa10Over9 ?? 0).toBeGreaterThanOrEqual(grades[1].psa10Over9 ?? 0);

    const players = analyzePlayerRatios([
      makeCard({ id: 'p1', player: 'Alpha', currentValue: 400 }),
      makeCard({ id: 'p2', player: 'Alpha', year: 2019, currentValue: 100 }),
      makeCard({ id: 'p3', player: 'Beta', currentValue: 300 }),
      makeCard({ id: 'p4', player: 'Beta', year: 2018, currentValue: 200 }),
    ]);
    expect(players).toHaveLength(2);
    expect(players[0].highOverLow ?? 0).toBeGreaterThanOrEqual(players[1].highOverLow ?? 0);
  });

  it('builds a report with disclosure and ignores sold lots', () => {
    const report = buildRatioIntelligenceReport([
      makeCard({
        id: 'hold',
        player: 'A',
        currentValue: 100,
        salesData: [comp('raw', 90), comp('PSA 9', 160), comp('PSA 10', 350)],
      }),
      makeCard({ id: 'sold', status: 'sold', player: 'A', currentValue: 9000 }),
    ]);
    expect(report.disclosure).toBe(RATIO_INTELLIGENCE_DISCLOSURE);
    expect(report.grades.length).toBeGreaterThan(0);
    expect(analyzeGradeRatios([makeCard({ status: 'sold' })])).toEqual([]);
  });
});

function sample(partial: Partial<RatioSample> & Pick<RatioSample, 'id' | 'kind' | 'ratio'>): RatioSample {
  return {
    label: partial.label ?? partial.id,
    player: partial.player ?? 'Ada',
    ...partial,
  };
}

describe('ratio desk', () => {
  it('summarizes avg, median, std dev, min, and max', () => {
    expect(ratioStats([])).toEqual({ count: 0, avg: null, median: null, stdDev: null, min: null, max: null });
    expect(ratioStats([0, Number.NaN, -2])).toEqual({
      count: 0,
      avg: null,
      median: null,
      stdDev: null,
      min: null,
      max: null,
    });
    expect(ratioStats([4])).toEqual({ count: 1, avg: 4, median: 4, stdDev: 0, min: 4, max: 4 });
    const even = ratioStats([1, 3]);
    expect(even.median).toBe(2);
    expect(even.stdDev).toBeGreaterThan(0);
    expect(ratioStats([2, 2, 2]).stdDev).toBe(0);
  });

  it('flags a ratio outside the spread and stays quiet when the spread is flat', () => {
    const tight = [1, 2, 3, 4, 5].map((ratio, index) => sample({ id: `g${index}`, kind: 'grade', ratio }));
    expect(outlierKeys([...tight, sample({ id: 'spike', kind: 'grade', ratio: 100 })]).has('grade:spike')).toBe(true);
    const low = [1, 100, 101, 102, 103, 104].map((ratio, index) =>
      sample({ id: `p${index}`, kind: 'player', ratio }),
    );
    expect([...outlierKeys(low)]).toContain('player:p0');
    const flat = [2, 2, 2, 2, 2].map((ratio, index) => sample({ id: `f${index}`, kind: 'variation', ratio }));
    expect(outlierKeys(flat).size).toBe(0);
    const plateau = [2, 2, 2, 2, 2, 100].map((ratio, index) =>
      sample({ id: `q${index}`, kind: 'grade', ratio }),
    );
    expect(outlierKeys(plateau).has('grade:q5')).toBe(true);
    expect([...outlierKeys(plateau)].filter((key) => key.startsWith('grade:q') && !key.endsWith('q5'))).toEqual([]);
    expect(outlierKeys([sample({ id: 'only', kind: 'grade', ratio: 9 })]).size).toBe(0);
  });

  it('builds desk points from marks, book ratios, and the demo tape', () => {
    expect(
      ratioSamplesFromMarks([
        { cardId: 'blank', player: '  ', year: 2020, set: 'A', grade: '10', mark: 10 },
        { cardId: 'zero', player: 'Solo', year: 2020, set: 'A', grade: '10', mark: 0 },
        { cardId: 'none', player: 'Solo', year: 2020, set: 'A', grade: '10', mark: null },
        { cardId: 'one', player: 'Solo', year: 2020, set: 'A', grade: '10', mark: 20 },
      ]),
    ).toEqual([]);

    const paired = ratioSamplesFromMarks([
      { cardId: 'b', player: 'Ann', year: 2020, set: 'Chrome', grade: '10', mark: 100 },
      { cardId: 'a', player: 'Ann', year: 2020, set: 'Paper', grade: '10', mark: 100 },
      { cardId: 'raw', player: 'Bea', year: 2021, set: 'Paper', grade: null, mark: 40 },
      { cardId: 'gem', player: 'Bea', year: 2021, set: 'Refractor', grade: '10', mark: 120 },
      { cardId: 'old', player: 'Bea', year: 2019, set: 'Paper', grade: '9', mark: 30 },
    ]);
    expect(paired.some((row) => row.kind === 'player' && row.player === 'Ann')).toBe(true);
    expect(paired.some((row) => row.kind === 'grade' && row.player === 'Ann')).toBe(false);
    expect(paired.some((row) => row.kind === 'variation' && row.ratio === 1)).toBe(true);
    expect(paired.some((row) => row.kind === 'grade' && row.label.includes('raw'))).toBe(true);

    const emptyReport: RatioIntelligenceReport = {
      grades: [
        {
          cardId: 'x',
          player: 'X',
          year: 2020,
          set: 'S',
          rawMark: null,
          psa9: null,
          psa10: 10,
          psa10Over9: null,
          psa9OverRaw: null,
          psa10OverRaw: null,
          source: 'heuristic',
          thinTape: true,
          missingGrades: ['raw', 'psa9'],
          rationale: '',
        },
      ],
      players: [
        { player: 'Y', cards: [], highOverLow: null, medianMark: 1, thinTape: true, rationale: '' },
      ],
      variations: [
        {
          familyKey: 'k',
          player: 'Z',
          year: 2020,
          set: 'S',
          baseMark: null,
          variationKind: 'parallel',
          variationMark: 1,
          variationCardId: 'z',
          variationLabel: 'z',
          ratioVsBase: null,
          thinTape: true,
          rationale: '',
        },
      ],
      thinCount: 0,
      heuristicCount: 1,
      disclosure: RATIO_INTELLIGENCE_DISCLOSURE,
    };
    expect(samplesFromReport(emptyReport)).toEqual([]);

    const desk = assembleRatioDesk([
      sample({ id: 'g-spike', kind: 'grade', ratio: 100, player: 'Shohei Ohtani', label: 'Spike' }),
      ...[1, 2, 3, 4, 5].map((ratio, index) => sample({ id: `g${index}`, kind: 'grade', ratio, label: `G${index}` })),
      sample({ id: 'p-a', kind: 'player', ratio: 2, label: 'Beta', player: 'Beta' }),
      sample({ id: 'p-b', kind: 'player', ratio: 2, label: 'Alpha', player: 'Alpha' }),
      sample({ id: 'v1', kind: 'variation', ratio: 1.5, player: 'Ada' }),
    ]);
    expect(desk.disclosure).toBe(RATIO_DESK_DISCLOSURE);
    expect(desk.disclosure).toMatch(/not live/i);
    expect(desk.grade.max).toBe(100);
    expect(desk.grade.median).not.toBeNull();
    expect(desk.player.count).toBe(2);
    expect(desk.variation.stdDev).toBe(0);
    expect(desk.points.some((point) => point.outlierVsRatio && point.dealsHref.includes('Shohei%20Ohtani'))).toBe(true);
    expect(desk.points.find((point) => point.id === 'p-a')?.outlierVsRatio).toBe(false);
    const spike = desk.points.find((point) => point.id === 'g-spike');
    const quiet = desk.points.find((point) => point.id === 'g0');
    if (!spike || !quiet) throw new Error('expected grade points');
    expect(compareRatioDeskPoints(spike, quiet)).toBe(-1);
    expect(compareRatioDeskPoints(quiet, spike)).toBe(1);
    expect(compareRatioDeskPoints(spike, { ...spike, kind: 'player' })).not.toBe(0);

    const fromTape = buildRatioDesk(
      [
        makeCard({
          id: 'ladder',
          player: 'Trout',
          year: 2011,
          set: 'Update',
          currentValue: 100,
          salesData: [
            comp('raw NM', 100),
            comp('PSA 9', 180),
            comp('PSA 10', 400),
          ],
        }),
        makeCard({ id: 'sib', player: 'Trout', year: 2018, set: 'Chrome', currentValue: 40 }),
        makeCard({
          id: 'ref',
          player: 'Trout',
          year: 2011,
          set: 'Update Refractor',
          currentValue: 250,
        }),
      ],
      Date.parse('2026-12-08T15:00:00.000Z'),
    );
    expect(fromTape.grade.count).toBeGreaterThan(0);
    expect(fromTape.player.count).toBeGreaterThan(0);
    expect(fromTape.variation.count).toBeGreaterThan(0);
    expect(buildRatioDesk([], Date.parse('2026-12-08T15:00:00.000Z')).player.count).toBeGreaterThan(0);
  });
});
