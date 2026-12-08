import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_SYNTHETIC_SOURCE } from '../../lib/analytics/priceHistory';
import {
  readCardHedge,
  readCompsOrThrow,
  readDemoComps,
  readEbayMarketplaceInsights,
} from '../../lib/pricing/soldTape/adapters';
import {
  listCategoryIndexes,
  compsMarketPulse,
  compsPortfolioGap,
} from '../../lib/pricing/soldTape/indexes';
import {
  confidenceFromSignals,
  priceBadge,
  priceFromComps,
  recencyWeight,
  splitOutliers,
  weightedMedian,
} from '../../lib/pricing/soldTape/math';
import { DEMO_COMP_SOURCE, soldCompSchema, type SoldComp } from '../../lib/pricing/soldTape/schema';
import { store } from '../../lib/dal/syncStore';
import type { StorageAdapter } from '../../lib/dal/StorageAdapter';
import { getPopGrowthRate, tapeScarcity } from '../../lib/analytics/popGrowthService';
import { browseTape, filterTape } from '../../lib/pricing/soldTape/browse';
import { EXCLUSION_STORAGE_KEY, clearCompReviews, excludeSale, saleKey } from '../../lib/pricing/soldTape/exclusions';
import { gradingRoi } from '../../lib/pricing/soldTape/grades';
import { byGrade, popDemo } from '../../lib/pricing/soldTape/universe';
import type { CardInventory } from '../../types';
import { getCardValue } from '../../lib/pricing/getCardValue';

const NOW = Date.parse('2026-12-01T00:00:00.000Z');

beforeEach(() => {
  clearCompReviews();
});

function readSrc(relativePath: string): string {
  return readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');
}

function comp(price: number, overrides: Partial<SoldComp> = {}): SoldComp {
  return {
    cardId: 'fence',
    player: 'Fence',
    year: 2020,
    set: 'Demo',
    sport: 'Baseball',
    league: 'MLB',
    grader: 'PSA',
    grade: '10',
    rookie: false,
    price,
    soldAt: '2026-11-01T00:00:00.000Z',
    venue: 'Demo marketplace',
    saleType: 'auction',
    source: 'demo_synthetic',
    ...overrides,
  };
}

describe('sold comp schema and adapters', () => {
  it('accepts accepted best offer and rejects an unknown sale type', () => {
    expect(soldCompSchema.safeParse(comp(12, { saleType: 'accepted_best_offer' })).success).toBe(true);
    expect(soldCompSchema.safeParse(comp(12, { saleType: 'private_sale' })).success).toBe(true);
    expect(soldCompSchema.safeParse({ ...comp(12), saleType: 'best_offer' }).success).toBe(false);
    expect(soldCompSchema.safeParse({ ...comp(12), note: 'extra' }).success).toBe(false);
  });

  it('tags the demo tape with the same synthetic source as price history', () => {
    expect(DEMO_COMP_SOURCE).toBe(DEMO_SYNTHETIC_SOURCE);
    expect(readDemoComps('11').comps.some((row) => row.source === 'demo_synthetic')).toBe(true);
  });

  it('returns not configured for licensed sources and does not call the network', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(readEbayMarketplaceInsights().status).toBe('not_configured');
    expect(readCardHedge().message).toMatch(/not configured/i);
    expect(() => readCompsOrThrow('card_hedge')).toThrow(/not configured/i);
    expect(readCompsOrThrow('demo_synthetic', '15')).toHaveLength(6);
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('keeps key reads and network calls out of the client adapter', () => {
    const adapters = readSrc('../../lib/pricing/soldTape/adapters.ts');
    const value = readSrc('../../lib/pricing/getCardValue.ts');
    const api = readSrc('../../api/pricing/soldComps.ts');
    expect(adapters).not.toMatch(/process\.env/);
    expect(adapters).not.toMatch(/\bfetch\s*\(/);
    expect(value).not.toMatch(/process\.env/);
    expect(api).toMatch(/process\.env/);
    expect(api).not.toMatch(/\bfetch\s*\(/);
  });
});

describe('sold comp pricing math', () => {
  it('leaves a short tape untrimmed and drops a Tukey outlier', () => {
    const short = splitOutliers([comp(10), comp(11), comp(1000)], NOW);
    expect(short.outliers).toHaveLength(0);
    expect(short.kept).toHaveLength(3);

    const fenced = splitOutliers([comp(10), comp(11), comp(12), comp(100)], NOW);
    expect(fenced.kept.map((row) => row.price).sort((a, b) => a - b)).toEqual([10, 11, 12]);
    expect(fenced.outliers.map((row) => row.price)).toEqual([100]);
  });

  it('weights a newer sale above an older sale and takes the weighted median', () => {
    expect(recencyWeight('2026-11-15T00:00:00.000Z', NOW)).toBeGreaterThan(
      recencyWeight('2026-06-01T00:00:00.000Z', NOW),
    );
    expect(weightedMedian([{ price: 100, weight: 1 }, { price: 200, weight: 3 }])).toBe(200);
  });

  it('scores confidence from count, recency, dispersion, and grade match', () => {
    expect(confidenceFromSignals({
      compCount: 8,
      newestAgeDays: 5,
      dispersion: 0.05,
      gradeMatch: 1,
      fallback: false,
    })).toBe(5);
    expect(confidenceFromSignals({
      compCount: 0,
      newestAgeDays: 200,
      dispersion: 0.9,
      gradeMatch: 0,
      fallback: false,
    })).toBe(1);
    expect(confidenceFromSignals({
      compCount: 8,
      newestAgeDays: 5,
      dispersion: 0.05,
      gradeMatch: 1,
      fallback: true,
    })).toBe(2);
  });

  it('keeps the demo badge even when a non-demo source would be live', () => {
    expect(priceBadge('demo_synthetic', false)).toEqual({ badge: 'demo', badgeLabel: 'Demo' });
    expect(priceBadge('demo_synthetic', true).badge).toBe('demo');
    expect(priceBadge('card_hedge', false)).toEqual({ badge: 'live', badgeLabel: 'Live' });
    expect(priceBadge('ebay_marketplace_insights', true).badge).toBe('stale');
  });

  it('prices Riley from kept comps and scales the thin card by the player index', () => {
    const riley = getCardValue('11', { nowMs: NOW });
    expect(riley.method).toBe('weighted-comps');
    expect(riley.badge).toBe('demo');
    expect(riley.excludedOutliers.map((row) => row.price)).toContain(20000);
    expect(riley.comps.every((row) => row.price !== 20000)).toBe(true);
    expect(riley.comps.some((row) => row.saleType === 'accepted_best_offer')).toBe(true);
    expect(riley.value).toBe(weightedMedian(riley.comps.map((row) => ({
      price: row.price,
      weight: recencyWeight(row.soldAt, NOW),
    }))));
    expect(riley.confidence).toBeGreaterThanOrEqual(4);

    const thin = getCardValue('idx-thin', { nowMs: NOW });
    expect(thin.method).toBe('index-scaled-fallback');
    expect(thin.playerIndexMove).toBeCloseTo(0.5);
    expect(thin.value).toBe(120);
    expect(thin.confidence).toBeLessThanOrEqual(2);
    expect(thin.badgeLabel).toMatch(/demo/i);

    const hand = priceFromComps(
      [comp(80, { cardId: 'solo', player: 'Solo', soldAt: '2026-06-01T00:00:00.000Z' })],
      { cardId: 'solo', lastKnown: 80, nowMs: NOW },
    );
    expect(hand.method).toBe('index-scaled-fallback');
    expect(hand.value).toBe(80);
  });
});

describe('comps indexes and market pulse', () => {
  it('builds category indexes and leaves Pokemon off', () => {
    const categories = listCategoryIndexes(NOW);
    const nba = categories.find((row) => row.id === 'nba-rookies');
    const pokemon = categories.find((row) => row.id === 'pokemon');
    expect(nba?.cardIds).toHaveLength(3);
    expect(nba?.series[0]?.level).toBe(100);
    expect(nba?.series.length).toBeGreaterThanOrEqual(2);
    expect(pokemon?.supported).toBe(false);
    expect(pokemon?.cardIds).toHaveLength(0);
    expect(pokemon?.reason).toMatch(/not in the catalog/i);
  });

  it('reports movers, breadth, and volume from the tape', () => {
    const pulse = compsMarketPulse(NOW);
    expect(pulse.gainers[0]?.player).toBe('Riley Greene');
    expect(pulse.losers.some((row) => row.player === 'Julio Rodriguez')).toBe(true);
    expect(pulse.breadth.advancing + pulse.breadth.declining + pulse.breadth.unchanged).toBe(pulse.breadth.cards);
    expect(pulse.volume.dollars).toBeGreaterThanOrEqual(20000);
    expect(pulse.disclosure).toMatch(/not a live/i);
  });

  it('compares a held book with the equal-weighted comps index', () => {
    const gap = compsPortfolioGap([{ cardId: '11' }, { cardId: '5' }, { cardId: 'missing' }], NOW);
    expect(gap.call).toBe('beat');
    expect(gap.cards).toBe(2);
    expect(gap.off).toBe(1);
    expect(gap.overlap).toHaveLength(0);
    expect(gap.copy).toMatch(/demo tape/i);
    expect(gap.copy).toMatch(/not a live/i);
  });
});

describe('card detail truth', () => {
  it('explains a dropped outlier and prices Riley without a reviewed sale', () => {
    const riley = getCardValue('11', { nowMs: NOW });
    expect(riley.outlierNotes.some((row) => /why dropped/i.test(row.note) && /tukey/i.test(row.note))).toBe(true);
    expect(riley.liquidity.sales30).toBe(1);
    expect(riley.liquidity.sales90).toBe(2);
    expect(riley.confidenceBreakdown.confidence).toBe(riley.confidence);
    expect(riley.confidenceBreakdown.parts.map((part) => part.id)).toEqual(['count', 'recency', 'dispersion', 'grade']);
    expect(riley.userExcluded).toHaveLength(0);

    const newest = riley.comps[0];
    expect(newest).toBeTruthy();
    if (!newest) return;
    excludeSale({ key: saleKey(newest), cardId: '11', reason: 'wrong_parallel' });
    const without = getCardValue('11', { nowMs: NOW });
    expect(without.value).not.toBe(riley.value);
    expect(without.userExcluded[0]?.note).toMatch(/wrong parallel/i);
    expect(without.comps.some((row) => saleKey(row) === saleKey(newest))).toBe(false);

    const ignored = getCardValue('11', { nowMs: NOW, ignoreStoredExclusions: true });
    expect(ignored.value).toBe(riley.value);
    expect(getCardValue('11', { nowMs: NOW, excludeSaleKeys: [saleKey(newest)], ignoreStoredExclusions: true }).value).toBe(without.value);
  });

  it('keeps a one-argument getCardValue call and adds grade and pop demo data', () => {
    expect(getCardValue('11').value).not.toBeNull();
    const ladder = byGrade('11');
    expect(ladder.some((rung) => rung.grader === 'PSA' && rung.held)).toBe(true);
    expect(ladder.some((rung) => rung.grader === 'BGS')).toBe(true);
    expect(ladder.some((rung) => rung.grader === 'SGC')).toBe(true);
    expect(ladder.some((rung) => rung.grader === 'RAW')).toBe(true);
    const pop = popDemo('11');
    expect(pop).not.toBeNull();
    expect(pop && pop.popAtGrade).toBeGreaterThan(0);
    expect(pop && pop.popHigher).toBeGreaterThan(0);
    expect(pop && pop.popAtGrade + pop.popHigher).toBeLessThanOrEqual(pop.totalPop);
    expect(pop?.trend).toHaveLength(6);
    const roi = gradingRoi('11');
    expect(roi.fee).toBe(25);
    expect(roi.netToGem).not.toBeNull();
    expect(roi.disclosure).toMatch(/demo/i);
    expect(roi.disclosure).not.toMatch(/live market movers parity/i);
  });

  it('filters the card list by sport and counts the rows', () => {
    const rows = browseTape(NOW);
    const football = filterTape(rows, {
      sport: 'Football',
      grade: 'all',
      sales: 'any',
      pastMonth: 'all',
      price: 'any',
    });
    expect(football.length).toBeGreaterThan(0);
    expect(football.length).toBeLessThan(rows.length);
    expect(football.every((row) => row.card.sport === 'Football')).toBe(true);
    const past = filterTape(rows, {
      sport: 'all',
      grade: 'all',
      sales: 'any',
      pastMonth: 'past',
      price: 'any',
    });
    expect(past.some((row) => row.card.cardId === '11')).toBe(true);
    expect(past.some((row) => row.card.cardId === 'idx-thin')).toBe(false);
  });

  it('keeps recharts out of the card detail and sold-comp chart modules', () => {
    expect(readSrc('../../pages/CardPriceDetail.tsx')).toMatch(/PortfolioSeriesChart/);
    expect(readSrc('../../pages/CardPriceDetail.tsx')).not.toMatch(/from 'recharts'/);
    expect(readSrc('../../components/pricing/SoldCompChart.tsx')).not.toMatch(/from 'recharts'/);
    expect(readSrc('../../components/PortfolioSeriesChart.tsx')).toMatch(/SoldCompSeriesChart/);
    expect(readSrc('../../lib/pricing/soldTape/exclusions.ts')).not.toMatch(/localStorage/);
    expect(readSrc('../../lib/pricing/soldTape/exclusions.ts')).toMatch(/setLocalOnly/);
    expect(readSrc('../../lib/pricing/soldTape/exclusions.ts')).not.toMatch(/store\.set\(/);
  });

  it('does not upload a comp review to the account adapter', async () => {
    const written: string[] = [];
    const adapter: StorageAdapter = {
      async get() {
        return null;
      },
      async set(key: string) {
        written.push(key);
      },
      async remove() {},
      async keys() {
        return [];
      },
    };
    store.setAdapter(adapter);
    store.set(EXCLUSION_STORAGE_KEY, []);
    excludeSale({
      key: '11|2026-11-15T00:00:00.000Z|1|auction|Demo marketplace|PSA|9',
      cardId: '11',
      reason: 'wrong_card',
    });
    await store.forceFlush();
    expect(written).not.toContain(EXCLUSION_STORAGE_KEY);
  });

  it('keeps demo pop on the census months and annualizes that span', () => {
    const census = popDemo('11');
    expect(census).not.toBeNull();
    if (!census) return;
    const card = { id: '11', player: 'Riley Greene' } as CardInventory;
    tapeScarcity(card, census);
    const growth = getPopGrowthRate(card);
    const first = growth.snapshots[0];
    const last = growth.snapshots[growth.snapshots.length - 1];
    expect(first?.date.startsWith('2026-06')).toBe(true);
    expect(last?.date.startsWith('2026-11')).toBe(true);
    const days = (Date.parse(last?.date ?? '') - Date.parse(first?.date ?? '')) / 86_400_000;
    expect(days).toBeGreaterThan(120);
    expect(days).toBeLessThan(200);
    const raw = first && last && first.totalPop > 0 ? ((last.totalPop - first.totalPop) / first.totalPop) * 100 : 0;
    expect(growth.overallGrowthRate).toBeGreaterThan(raw);
  });
});
