import { describe, expect, it } from 'vitest';
import {
  buildCollectorComp,
  collectorCompsFor,
  collectorCompsPatch,
  parseCollectorComps,
} from '../../lib/pricing/collectorComps';
import {
  COMPS_USED_COLLECTOR,
  compsUsedForCard,
  preferredValuationForCard,
} from '../../lib/pricing/compConsensus';
import { buildPricingTruthForCard } from '../../lib/pricing/pricingTruth';
import {
  applyPricingAnalysisToCard,
  hasFreshVerifiableValuation,
  valuationBadgeVariantForEntity,
} from '../../lib/utils/valuationProvenance';
import type { CardInventory, MarketComp, PricingAnalysis } from '../../types';

const NOW = new Date(2026, 11, 28, 12).getTime();
const CARD = {
  id: 'c1',
  player: 'Julio Rodríguez',
  year: 2022,
  set: 'Topps Update',
  currentValue: 500,
  valuationSource: 'gemini',
} as CardInventory;

function comp(price: string, soldAt: string): MarketComp {
  const built = buildCollectorComp(CARD, { price, soldAt, venue: 'eBay', condition: 'PSA 10' }, NOW);
  if (!built.ok) throw new Error(built.error);
  return built.comp;
}

describe('buildCollectorComp', () => {
  it('stores a price with a dollar sign and commas, and a US-style date', () => {
    expect(comp('$1,234.50', '12/1/2026')).toMatchObject({
      price: 1234.5,
      soldAt: '2026-12-01',
      condition: 'PSA 10',
      metadata: { enteredBy: 'collector', venue: 'eBay' },
    });
  });

  it.each(['', '0', '-5', 'abc', '1,2', '12.345', '1e5', 'Infinity'])('rejects the price %j', (price) => {
    expect(buildCollectorComp(CARD, { price, soldAt: '2026-12-01', venue: '', condition: '' }, NOW).ok).toBe(false);
  });

  it.each(['', '2026-02-30', '13/1/2026', 'last week', '1970-01-01'])('rejects the date %j', (soldAt) => {
    expect(buildCollectorComp(CARD, { price: '10', soldAt, venue: '', condition: '' }, NOW).ok).toBe(false);
  });

  it('takes a sale from today and rejects one from tomorrow', () => {
    expect(comp('10', '2026-12-28').soldAt).toBe('2026-12-28');
    expect(buildCollectorComp(CARD, { price: '10', soldAt: '2026-12-29', venue: '', condition: '' }, NOW)).toEqual({
      ok: false,
      error: 'The sale date is in the future.',
    });
  });
});

describe('parseCollectorComps', () => {
  it('reads rows without a header, fills in the grade, and names a bad row', () => {
    const result = parseCollectorComps(
      CARD,
      '2026-12-01, 125.00, eBay, PSA 9\n12/02/2026,"$1,300",Goldin\nsoon,5,eBay',
      { defaultCondition: 'PSA 10', nowMs: NOW },
    );
    expect(result.comps.map((row) => [row.soldAt, row.price, row.condition])).toEqual([
      ['2026-12-01', 125, 'PSA 9'],
      ['2026-12-02', 1300, 'PSA 10'],
    ]);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatch(/^Row 3:/);
  });

  it('follows a header in another order', () => {
    const result = parseCollectorComps(CARD, 'Price,Platform,Sold Date\n90,eBay,2026-11-05', { nowMs: NOW });
    expect(result.comps[0]).toMatchObject({ price: 90, soldAt: '2026-11-05', metadata: { venue: 'eBay' } });
  });

  it('reads tab-separated spreadsheet rows, including a price with a comma', () => {
    const result = parseCollectorComps(CARD, '2026-12-01\t$1,250.00\teBay\tRaw', { nowMs: NOW });
    expect(result.comps[0]).toMatchObject({ price: 1250, condition: 'Raw' });
  });

  it('skips sales already on the card and repeats inside the paste', () => {
    const line = '2026-12-01,125,eBay,PSA 10';
    const result = parseCollectorComps(CARD, `${line}\n2026-12-03,130,eBay,PSA 10\n2026-12-03,130,eBay,PSA 10`, {
      existing: [comp('125', '2026-12-01')],
      nowMs: NOW,
    });
    expect(result.comps).toHaveLength(1);
    expect(result.duplicates).toBe(2);
  });
});

describe('pricing from entered sales', () => {
  const three = [comp('100', '2026-12-01'), comp('140', '2026-12-10'), comp('120', '2026-11-20')];
  const priced = { ...CARD, ...collectorCompsPatch(three, NOW) } as CardInventory;

  it('prices the card at the median and says whose sales they are', () => {
    expect(priced.currentValue).toBe(120);
    expect(preferredValuationForCard(priced, NOW)).toMatchObject({ value: 120, collectorEntered: true });
    expect(buildPricingTruthForCard(priced, NOW).sourceChip.label).toBe('Your comps');
    expect(compsUsedForCard(priced, NOW).disclosure).toBe(COMPS_USED_COLLECTOR);
  });

  it('never badges entered sales as live or counts them as verified', () => {
    expect(valuationBadgeVariantForEntity(priced, NOW)).toBeUndefined();
    expect(hasFreshVerifiableValuation(priced, NOW)).toBe(false);
  });

  it('calls one or two sales thin', () => {
    const thin = { ...CARD, ...collectorCompsPatch(three.slice(0, 1), NOW) } as CardInventory;
    expect(buildPricingTruthForCard(thin, NOW).sourceChip.label).toBe('Your comps · thin');
  });

  it('does not call a mixed or sample list the collector’s own', () => {
    const sample = { title: 'sample', price: 90, condition: 'Raw', soldAt: '2026-12-01' };
    const mixed = { ...priced, salesData: [...three, sample] };
    expect(preferredValuationForCard(mixed, NOW).collectorEntered).toBeUndefined();
  });

  it('keeps entered sales when a price refresh returns other numbers', () => {
    const analysis = {
      estimatedValue: 999,
      low: 900,
      high: 1100,
      avg: 999,
      confidence: 1,
      salesCount: 3,
      lastUpdated: new Date(NOW + 1000).toISOString(),
      searchUrl: 'https://www.ebay.com/sch/i.html',
      salesData: [{ title: 'other', price: 999, condition: 'Raw', soldAt: '2026-12-20' }],
      valuationSource: 'ebay-api',
    } as PricingAnalysis;
    const refreshed = applyPricingAnalysisToCard(priced, analysis, NOW + 1000);
    expect(refreshed.currentValue).toBe(120);
    expect(collectorCompsFor(refreshed)).toHaveLength(3);
    expect(refreshed.searchUrl).toBe(analysis.searchUrl);
  });

  it('keeps the last mark as a stored number once every sale is removed', () => {
    const cleared = { ...priced, ...collectorCompsPatch([], NOW) } as CardInventory;
    expect(preferredValuationForCard(cleared, NOW)).toMatchObject({ value: 120, method: 'stored', source: 'fallback' });
  });
});
