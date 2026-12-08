import { describe, expect, it } from 'vitest';
import { HOT_LIST_DISCLOSURE, buildHotList, demoPopTrendPct, hotCallFor, hotSideFor } from '../../lib/reports/hotList';

const NOW = Date.parse('2026-12-08T15:00:00.000Z');

describe('demo hot list', () => {
  it('names Buy, Watch, and Sell from the seeded tape without calling it the SCI list', () => {
    const report = buildHotList(NOW);
    expect(HOT_LIST_DISCLOSURE).toMatch(/not the Sports Card Investor Hot List/i);
    expect(HOT_LIST_DISCLOSURE).not.toMatch(/SCI Hot List/);
    expect(report.disclosure).toBe(HOT_LIST_DISCLOSURE);
    const rows = [...report.hot, ...report.cold];
    expect(report.hot.length).toBeGreaterThan(0);
    expect(report.cold.length).toBeGreaterThan(0);
    expect(rows.some(row => row.call === 'Buy')).toBe(true);
    expect(rows.some(row => row.call === 'Sell')).toBe(true);
    for (const row of rows) {
      expect(row.reasons).toHaveLength(5);
      expect(row.reasons.join(' ')).toMatch(/Comps move/);
      expect(row.reasons.join(' ')).toMatch(/Confidence/);
      expect(row.reasons.join(' ')).toMatch(/pop trend/i);
      expect(row.reasons.join(' ')).toMatch(/Player-index/);
      expect(row.reasons.join(' ')).toMatch(/Ratio gap/);
      expect(row.confidence).toBeGreaterThanOrEqual(1);
      expect(row.confidence).toBeLessThanOrEqual(5);
    }
    expect(hotCallFor(12, 4)).toBe('Buy');
    expect(hotCallFor(12, 2)).toBe('Watch');
    expect(hotCallFor(-9, 5)).toBe('Sell');
    expect(hotCallFor(null, 5)).toBe('Watch');
    expect(hotSideFor(3, -4)).toBe('hot');
    expect(hotSideFor(-3, 4)).toBe('cold');
    expect(hotSideFor(0, -1)).toBe('cold');
    expect(hotSideFor(null, 0)).toBe('hot');
    expect(demoPopTrendPct('11')).toBe(demoPopTrendPct('11'));
    expect(demoPopTrendPct('11')).toBeGreaterThanOrEqual(-10);
    expect(demoPopTrendPct('11')).toBeLessThanOrEqual(10);
  });
});
