import { describe, expect, it } from 'vitest';
import {
  buildWeeklyIntelligence,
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
    expect(report.unrealizedUsd).toBeGreaterThan(0);
    const sections = reportDigestSections(report);
    expect(sections.find(section => section.heading === 'Alerts recorded')?.lines[0]).toMatch(
      /no reach alerts/i
    );
  });
});
