import { describe, expect, it } from 'vitest';
import {
  BELOW_COMPS_DISCLOSURE,
  appendSavedDealPins,
  dealToTargetDraft,
  dealsFromBrowseSummaries,
  demoDeals,
  filterDeals,
  loadDealsFeed,
  saveDealPin,
} from '../../lib/deals/belowCompsFeed';
import { listResolvedLocalCardShows } from '../../lib/shows/localCardShowCatalog';
import { buildShowShoppingList } from '../../lib/shows/showShoppingList';

const NOW = Date.parse('2026-12-08T15:00:00.000Z');

describe('below comps feed', () => {
  it('keeps asks under the preferred comp and drops the fair listing', () => {
    const deals = demoDeals(NOW);
    expect(deals.some(deal => deal.player === 'Shohei Ohtani')).toBe(true);
    expect(deals.some(deal => deal.player === 'Aaron Judge')).toBe(false);
    const ohtani = deals.find(deal => deal.id === 'deal-ohtani');
    expect(ohtani?.pctBelow).toBeGreaterThan(0);
    expect(ohtani?.valuationLabel).toMatch(/sold-comp consensus/i);
    expect(ohtani?.source).toBe('demo');
    expect(BELOW_COMPS_DISCLOSURE).toMatch(/not Market Movers/i);
  });

  it('filters by player, grade, sport, and max price', () => {
    const deals = demoDeals(NOW);
    expect(filterDeals(deals, { player: 'tatum' }).map(row => row.id)).toEqual(['deal-tatum']);
    expect(filterDeals(deals, { grade: 'Raw' }).every(row => row.grade === 'Raw')).toBe(true);
    expect(filterDeals(deals, { sport: 'Football' }).every(row => row.sport === 'Football')).toBe(
      true
    );
    expect(filterDeals(deals, { maxPrice: 50 }).every(row => row.askUsd <= 50)).toBe(true);
  });

  it('merges a browse ask only when it is under the seeded comp', () => {
    const rows = dealsFromBrowseSummaries({
      summaries: [
        { itemId: '1', title: 'Ohtani lot', price: { value: '900' } },
        { itemId: '2', title: 'Ohtani ask', price: { value: '5000' } },
      ],
      player: 'Shohei Ohtani',
      detail: '2018 Topps Update #150',
      sport: 'Baseball',
      grade: 'PSA 10',
      compPrices: [1800, 1850, 1920],
      nowMs: NOW,
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].source).toBe('ebay-browse');
    expect(rows[0].askUsd).toBe(900);
  });

  it('stays on the demo feed when the browse flag is off and falls back when search throws', async () => {
    const off = await loadDealsFeed({ ebayLive: false, nowMs: NOW });
    expect(off.sourceLabel).toMatch(/flag is off/i);
    const failed = await loadDealsFeed({
      ebayLive: true,
      nowMs: NOW,
      search: async () => {
        throw new Error('offline');
      },
    });
    expect(failed.sourceLabel).toMatch(/failed/i);
    expect(failed.deals.length).toBe(off.deals.length);
  });

  it('pins a deal onto a show shopping list that covers that sport', () => {
    const deal = demoDeals(NOW).find(row => row.id === 'deal-tatum');
    expect(deal).toBeTruthy();
    if (!deal) return;
    saveDealPin(deal);
    const draft = dealToTargetDraft(deal);
    expect(draft.targetPrice).toBe(deal.askUsd);
    expect(draft.notes).toMatch(/deals feed/i);
    const show = listResolvedLocalCardShows(new Date(NOW)).find(row => row.id === 'nyc-monthly');
    expect(show).toBeTruthy();
    if (!show) return;
    const list = appendSavedDealPins(
      buildShowShoppingList({ show, inventory: [], targets: [] }),
      show
    );
    expect(list.buys.some(row => row.kind === 'deal-feed' && row.player === 'Jayson Tatum')).toBe(
      true
    );
  });
});
