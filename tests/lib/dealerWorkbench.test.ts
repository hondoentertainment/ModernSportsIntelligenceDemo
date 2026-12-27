import { describe, expect, it } from 'vitest';
import { cardIdentitySchema, cardPhotoParts, exactVariantKey, parseVisionEvidence, rankVariantEvidence, type CardIdentity } from '../../lib/intake/cardIdentity';
import { SCAN_CATALOG } from '../../lib/intake/scanCatalog';
import { dealerRecords, listingDraft, makeDugoutManifest, parseDugoutManifest, portfolioAttribution, reconcileDugout } from '../../lib/intake/dealerOperations';
import { reviewProviderSales } from '../../lib/pricing/reviewedSales';
import type { CardInventory } from '../../types';

const card: CardIdentity = {
  player: 'Aaron Judge',
  year: 2022,
  manufacturer: 'Topps',
  set: 'Chrome',
  parallel: 'Refractor',
  cardNumber: '#99',
  sport: 'Baseball',
  league: 'MLB',
  gradingCompany: 'PSA',
  grade: '10',
};
const now = new Date('2026-12-26T12:00:00Z');
const holding: CardInventory = {
  ...card,
  id: 'record-a',
  gradingCompany: 'PSA',
  certNumber: '12345678',
  isAutographed: false,
  condition: 'Graded',
  isGraded: true,
  purchasePrice: 100,
  purchaseDate: '2026-12-01',
  notes: 'Parallel: Refractor\nBox / slot: A-1',
  currentValue: 150,
  valuationSource: 'historical-comps',
  valuationTimestamp: '2026-12-25T12:00:00Z',
};
const header = {
  source: 'curated_card',
  card_match_status: 'matched',
  card: {
    card_id: 'c1', player: card.player, set: '2022 Topps Chrome Baseball',
    number: '99', variant: card.parallel, category: 'Baseball',
  },
};
function sale(id: string, price: number) {
  return {
    id, title: '2022 Topps Chrome Judge Refractor PSA 10', sale_date: '2026-12-20',
    price, grade: 'PSA 10', price_source: 'Recorded marketplace', sale_url: 'https://example.com/sale/' + id,
    card_id: 'c1', match_method: 'curated_id',
  };
}

describe('reviewed printed identity', () => {
  it('distinguishes a sibling variant and does not promote partial evidence', () => {
    expect(exactVariantKey(card)).toBeTruthy();
    expect(exactVariantKey({ ...card, parallel: 'Unknown' })).toBeNull();
    expect(exactVariantKey({ ...card, parallel: 'Base' })).not.toEqual(exactVariantKey(card));
    expect(rankVariantEvidence(card, SCAN_CATALOG)[0]?.exact).toBe(true);
    expect(rankVariantEvidence({ ...card, parallel: 'Base' }, SCAN_CATALOG)).toEqual([]);
    expect(rankVariantEvidence({ player: card.player, year: card.year }, SCAN_CATALOG)[0]?.exact).toBe(false);
  });

  it('validates grade and AI evidence without accepting prices or arbitrary URLs', () => {
    expect(cardIdentitySchema.safeParse({ ...card, gradingCompany: null }).success).toBe(false);
    expect(cardIdentitySchema.safeParse({ ...card, player: 'Unknown' }).success).toBe(false);
    expect(parseVisionEvidence('{"player":"Aaron Judge","parallel":null}')).toEqual({ player: 'Aaron Judge', parallel: null });
    expect(parseVisionEvidence('{"player":"Aaron Judge","price":500}')).toBeNull();
    expect(parseVisionEvidence('not JSON')).toBeNull();
    expect(cardPhotoParts('https://example.com/card.jpg')).toBeNull();
    expect(cardPhotoParts('data:image/svg+xml;base64,abcdefghijklmnop')).toBeNull();
    expect(cardPhotoParts('data:image/jpeg;base64,abcdefghijklmnop')).not.toBeNull();
  });
});

describe('reviewed sold sales', () => {
  it('rejects ambiguous provider identity even with plausible sales', () => {
    const results = reviewProviderSales(card, { header: { ...header, card: { ...header.card, variant: 'Base' } }, sales: [sale('1', 100)] }, +now);
    expect(results.status).toBe('identity_unconfirmed');
    expect(results.sales).toEqual([]);
    expect(results.medianUsd).toBeNull();
  });

  it('excludes duplicates, incorrect grade, missing links and old or future sales; flags outliers', () => {
    const sales = [
      sale('1', 100), sale('2', 101), sale('3', 99), sale('4', 102), sale('5', 1000),
      sale('1', 100),
      { ...sale('6', 100), grade: 'PSA 9' },
      { ...sale('7', 100), card_id: 'another' },
      { ...sale('8', 100), sale_url: 'javascript:bad' },
      { ...sale('9', 100), sale_date: '2026-01-01' },
      { ...sale('10', 100), sale_date: '2027-01-01' },
      { ...sale('11', 100), sale_url: 'https://example.com/sale/1' },
    ];
    const result = reviewProviderSales(card, { header, results: { coverage_complete: false }, sales }, +now);
    expect(result.sales).toHaveLength(5);
    expect(result.excluded).toBe(7);
    expect(result.anomalies).toEqual(['5']);
    expect(result.coverageComplete).toBe(false);
    expect(result.medianUsd).toBe(100.5);
  });

  it('withholds a value when fewer than three distinct recent sales remain', () => {
    const result = reviewProviderSales(card, { header, sales: [sale('1', 100), sale('2', 110)] }, +now);
    expect(result.status).toBe('insufficient');
    expect(result.medianUsd).toBeNull();
  });
});

describe('physical and dealer operations', () => {
  const rows = dealerRecords([holding], []);
  const expected = makeDugoutManifest(rows, now);

  it('round-trips a reviewed manifest and identifies missing or unexpected records', () => {
    expect(parseDugoutManifest(JSON.stringify(expected))).toEqual(expected);
    expect(parseDugoutManifest('{"format":"wrong"}')).toBeNull();
    expect(reconcileDugout(expected, expected).matched).toBe(1);
    const observed = { ...expected, records: [{ ...expected.records[0]!, recordId: 'another' }] };
    const result = reconcileDugout(expected, observed);
    expect(result.matched).toBe(0);
    expect(result.issues.map(issue => issue.issue)).toEqual(expect.arrayContaining(['Unexpected physical card', 'Missing from observed scan']));
  });

  it('does not count duplicate records, duplicate certificates or wrong locations as confirmed', () => {
    const duplicate = { ...expected, records: [...expected.records, { ...expected.records[0]!, recordId: 'record-b' }] };
    expect(reconcileDugout(expected, duplicate).matched).toBe(0);
    expect(reconcileDugout(duplicate, duplicate).matched).toBe(0);
    expect(reconcileDugout(expected, { ...expected, records: [{ ...expected.records[0]!, location: 'B-1' }] }).matched).toBe(0);
    expect(reconcileDugout(expected, { ...expected, records: [{ ...expected.records[0]!, variantKey: 'wrong' }] }).matched).toBe(0);
  });

  it('prepares a review-only listing, excluding consigned cards from physical count', () => {
    expect(listingDraft(rows[0]!).complete).toBe(true);
    expect(listingDraft(rows[0]!).title.length).toBeLessThanOrEqual(80);
    expect(listingDraft({ ...rows[0]!, parallel: 'Unknown' }).complete).toBe(false);
    expect(makeDugoutManifest(dealerRecords([{ ...holding, status: 'consignment' }], []), now).records).toEqual([]);
  });

  it('separates basis and realized results from covered, recent non-demo marks', () => {
    const inventory: CardInventory[] = [
      holding,
      { ...holding, id: 'stale', valuationTimestamp: '2026-01-01' },
      { ...holding, id: 'simulated', notes: 'Synthetic demo comp' },
      { ...holding, id: 'sold', status: 'sold', realizedGainLoss: -10 },
    ];
    expect(portfolioAttribution(inventory, +now)[0]).toMatchObject({
      held: 3, basis: 300, marked: 1, unmarked: 2, markedContribution: 50, realized: -10, realizedCount: 1,
    });
  });
});
