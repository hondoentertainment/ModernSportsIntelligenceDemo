import { describe, expect, it } from 'vitest';
import {
  buildWeeklyIntelligence,
  exportWeeklyCsv,
  reportDigestSections,
} from '../../lib/reports/weeklyIntelligence';
import type { CardInventory } from '../../types';

const NOW = Date.parse('2026-12-08T15:00:00.000Z');

const held: CardInventory = {
  id: 'held-1',
  player: 'Elly De La Cruz',
  year: 2024,
  manufacturer: 'Topps',
  set: 'Chrome',
  cardNumber: '15',
  sport: 'Baseball',
  league: 'MLB',
  isAutographed: false,
  condition: 'Gem Mint',
  isGraded: true,
  purchasePrice: 100,
  purchaseDate: '2026-01-01',
  currentValue: 180,
  status: 'active',
};

describe('weekly intelligence', () => {
  it('recaps cost, a mover, and an empty alert list from demo inputs', () => {
    const report = buildWeeklyIntelligence({
      inventory: [held, { ...held, id: 'sold', status: 'sold', player: 'Sold Player' }],
      deals: [],
      alerts: [],
      nowMs: NOW,
    });
    expect(report.disclosure).toMatch(/not Market Movers/i);
    expect(report.heldCount).toBe(1);
    expect(report.movers[0]?.player).toBe('Elly De La Cruz');
    expect(report.movers[0]?.pct).toBeGreaterThan(0);
    expect(report.movers[0]?.confidence).toBeGreaterThanOrEqual(1);
    expect(report.unrealizedUsd).toBeGreaterThan(0);
    expect(report.realizedUsd).toBe(0);
    const sections = reportDigestSections(report);
    expect(sections.find(section => section.heading === 'Alerts recorded')?.lines[0]).toMatch(
      /no reach alerts/i
    );
    expect(sections.find(section => section.heading === 'Top movers')?.lines[0]).toMatch(/confidence/i);
  });

  it('includes realized P/L in the report and the CSV', () => {
    const sold: CardInventory = {
      ...held,
      id: 'sold-pl',
      player: 'Sold Player',
      status: 'sold',
      purchasePrice: 80,
      salePrice: 50,
      realizedGainLoss: -30,
    };
    const report = buildWeeklyIntelligence({
      inventory: [held, sold],
      deals: [],
      alerts: [],
      nowMs: NOW,
    });
    expect(report.realizedUsd).toBe(-30);
    expect(report.realized[0]?.player).toBe('Sold Player');
    expect(report.heldCount).toBe(1);
    const csv = exportWeeklyCsv(report);
    expect(csv).toMatch(/realized/);
    expect(csv).toContain('Sold Player');
    expect(csv).toContain('-30');
    expect(reportDigestSections(report).find(section => section.heading === 'Realized P/L')?.lines[0]).toMatch(
      /realized/i
    );
  });

  it('keeps a zero cost or a zero sale in realized P/L', () => {
    const gifted: CardInventory = {
      ...held,
      id: 'gift',
      player: 'Gift',
      status: 'sold',
      purchasePrice: 0,
      salePrice: 50,
      realizedGainLoss: undefined,
    };
    const giveaway: CardInventory = {
      ...held,
      id: 'give',
      player: 'Giveaway',
      status: 'sold',
      purchasePrice: 50,
      salePrice: 0,
      realizedGainLoss: undefined,
    };
    const report = buildWeeklyIntelligence({
      inventory: [gifted, giveaway],
      deals: [],
      alerts: [],
      nowMs: NOW,
    });
    expect(report.realized.map(row => [row.player, row.realizedUsd, row.saleUsd])).toEqual([
      ['Gift', 50, 50],
      ['Giveaway', -50, 0],
    ]);
    expect(report.realizedUsd).toBe(0);
    expect(exportWeeklyCsv(report)).toContain('50');
  });
});
