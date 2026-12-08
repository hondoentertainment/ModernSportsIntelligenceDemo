import { describe, expect, it } from 'vitest';
import { SCAN_CATALOG } from '../../lib/intake/scanCatalog';
import { store } from '../../lib/dal/syncStore';
import {
  FIELD_COMPANION_DISCLOSURE,
  buildFieldRecap,
  buildLook,
  cents,
  dealsShoppingList,
  fieldSessionKey,
  formatFloorUsd,
  ladderFromValue,
  parseAskInput,
  placeAsk,
  quoteCatalogCard,
  quoteCertNumber,
  quotePhotoToken,
  readFloorLooks,
  rememberFloorLook,
} from '../../lib/shows/fieldCompanion';
import { listResolvedLocalCardShows } from '../../lib/shows/localCardShowCatalog';
import { makeCard } from '../helpers';
import type { TargetWatchlist } from '../../types';

const NOW = Date.parse('2026-12-01T00:00:00.000Z');

describe('field companion', () => {
  it('builds an offer ladder under the demo mark', () => {
    expect(ladderFromValue(null)).toBeNull();
    expect(ladderFromValue(0)).toBeNull();
    expect(ladderFromValue(-5)).toBeNull();
    const ladder = ladderFromValue(100);
    expect(ladder).toEqual({ open: 85, target: 92, walkAway: 100 });
    expect(placeAsk(80, ladder)).toBe('at or under open');
    expect(placeAsk(90, ladder)).toBe('at or under target');
    expect(placeAsk(96, ladder)).toBe('at or under walk');
    expect(placeAsk(140, ladder)).toBe('over walk');
    expect(placeAsk(null, ladder)).toBeNull();
    expect(placeAsk(10, null)).toBeNull();
    expect(parseAskInput(' $1,250.5 ')).toBe(1250.5);
    expect(parseAskInput('')).toBeNull();
    expect(parseAskInput('nope')).toBeNull();
    expect(formatFloorUsd(null)).toBe('—');
    expect(formatFloorUsd(85)).toBe('$85');
    expect(cents(1.005)).toBe(1);
  });

  it('prices a catalog card through getCardValue and keeps confidence on 1–5', () => {
    const card = SCAN_CATALOG[0];
    expect(card).toBeDefined();
    const quote = quoteCatalogCard(card!, NOW);
    expect(quote.player).toBe(card!.player);
    expect(quote.confidence).toBeGreaterThanOrEqual(1);
    expect(quote.confidence).toBeLessThanOrEqual(5);
    expect(quote.value).not.toBeNull();
    expect(quote.ladder?.walkAway).toBeGreaterThan(0);
    expect(quote.ladder && quote.ladder.open <= quote.ladder.target).toBe(true);
    expect(quote.ladder && quote.ladder.target <= quote.ladder.walkAway).toBe(true);
    expect(quote.disclosure.length).toBeGreaterThan(0);
    expect(FIELD_COMPANION_DISCLOSURE).toMatch(/not a live market movers/i);
    expect(FIELD_COMPANION_DISCLOSURE).not.toMatch(/we match market movers/i);
  });

  it('ranks a photo token and rejects a short frame', () => {
    expect(quotePhotoToken('short', NOW)).toBeNull();
    const quote = quotePhotoToken('demo-frame-token-that-is-long-enough', NOW);
    expect(quote?.matchLabel).toMatch(/demo catalog/i);
    expect(quote?.player.length).toBeGreaterThan(0);
  });

  it('looks up a demo cert without calling a live grader', async () => {
    const { result, quote } = await quoteCertNumber('12345678', NOW);
    expect(result.card?.player).toBe('Shohei Ohtani');
    expect(result.mock).toBe(true);
    expect(result.honestyLabel).toMatch(/demo/i);
    expect(quote?.gradeLabel).toMatch(/PSA 10/);
    const miss = await quoteCertNumber('not-a-cert', NOW);
    expect(miss.quote).toBeNull();
  });

  it('builds the deals shopping list for a seeded show', () => {
    const show = listResolvedLocalCardShows(new Date(NOW))[0];
    expect(show).toBeDefined();
    const target: TargetWatchlist = {
      id: 't-ohtani',
      player: 'Shohei Ohtani',
      cardDescription: '2018 Topps Update',
      priority: 'High',
      targetPrice: 1500,
      sport: 'Baseball',
      league: 'MLB',
      status: 'active',
      createdAt: '2026-01-01',
    };
    const list = dealsShoppingList({
      show: show!,
      inventory: [makeCard({ player: 'Other', sport: 'Hockey' })],
      targets: [target],
      nowMs: NOW,
    });
    expect(list.disclosure).toMatch(/not live market movers/i);
    expect(list.buys.some((row) => row.player === 'Shohei Ohtani') || list.emptyReason).toBeTruthy();
  });

  it('keeps recap rows per user', () => {
    expect(fieldSessionKey('')).toBe('msi_field_companion_v1__guest');
    expect(fieldSessionKey('alpha')).not.toBe(fieldSessionKey('beta'));
    const quote = quoteCatalogCard(SCAN_CATALOG[0]!, NOW);
    const look = buildLook({
      showId: 'nyc-monthly',
      quote,
      askingUsd: 50,
      savedAt: '2026-12-01T00:00:00.000Z',
    });
    rememberFloorLook('alpha', look);
    expect(readFloorLooks('beta')).toEqual([]);
    expect(readFloorLooks('alpha')).toHaveLength(1);
    const recap = buildFieldRecap('nyc-monthly', readFloorLooks('alpha'));
    expect(recap.looks).toBe(1);
    expect(recap.priced).toBe(1);
    expect(buildFieldRecap('other-show', readFloorLooks('alpha')).looks).toBe(0);
    expect(rememberFloorLook('alpha', { ...look, player: '' }).length).toBe(1);
    store.set(fieldSessionKey('alpha'), { nope: true });
    expect(readFloorLooks('alpha')).toEqual([]);
  });
});
