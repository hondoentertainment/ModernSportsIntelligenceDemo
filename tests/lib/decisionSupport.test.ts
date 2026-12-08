import { describe, expect, it, vi } from 'vitest';
import { CARD_SHOW_FEE_RATE } from '../../lib/collector/showExit';
import {
  ANALYST_EXAMPLES,
  buildCannedAnalystAnswer,
  liquidityLabel,
  matchPlayerName,
  popDirection,
  resolveAnalystAnswer,
  selectTapeCard,
  stanceFor,
} from '../../lib/decision/analystAnswer';
import {
  bandsFromSeries,
  cardOutlook,
  formatSignedPct,
  horizonConfidence,
  indexOutlook,
  indexPointConfidence,
  projectBand,
  tapeSpanDays,
} from '../../lib/decision/outlookBands';
import { DEMO_VENUE_FEES, netAfterFee, roundMoney, sellQuote } from '../../lib/decision/sellSide';
import { FEATURE_CATALOG } from '../../lib/utils/featureCatalog';

const NOW = Date.parse('2026-12-08T00:00:00.000Z');

describe('outlook bands', () => {
  it('measures a tape span and falls back when the dates are unusable', () => {
    expect(tapeSpanDays('2026-06-01T00:00:00.000Z', '2026-11-15T00:00:00.000Z')).toBeGreaterThan(30);
    expect(tapeSpanDays('nope', '2026-11-15T00:00:00.000Z')).toBe(180);
    expect(tapeSpanDays('2026-11-15T00:00:00.000Z', '2026-06-01T00:00:00.000Z')).toBe(180);
    expect(tapeSpanDays('2026-11-01T00:00:00.000Z', '2026-11-10T00:00:00.000Z')).toBe(30);
  });

  it('lowers 90-day confidence only when dispersion is wide', () => {
    expect(horizonConfidence(4, 30, 0.5)).toBe(4);
    expect(horizonConfidence(4, 90, 0.5)).toBe(3);
    expect(horizonConfidence(1, 90, 0.5)).toBe(1);
    expect(horizonConfidence(4, 90, null)).toBe(4);
    expect(horizonConfidence(4, 90, 0.1)).toBe(4);
  });

  it('keeps low, mid, and high ordered and explains the range', () => {
    const band = projectBand({
      level: 500,
      trend: 0.2,
      spanDays: 0,
      vol: 0,
      horizon: 30,
      confidence: 3,
      subject: 'Demo card.',
    });
    expect(band.low).toBeLessThanOrEqual(band.mid);
    expect(band.mid).toBeLessThanOrEqual(band.high);
    expect(band.explanation).toMatch(/confidence is 3 of 5/i);
    expect(band.explanation).toMatch(/not a recommendation to buy or sell/i);
    expect(band.explanation).not.toMatch(/^\s*buy\s*$/i);
    expect(formatSignedPct(0)).toBe('0%');
    expect(formatSignedPct(0.1)).toBe('+10%');
    expect(formatSignedPct(-0.1)).toBe('-10%');
  });

  it('builds card and index ranges from the demo tape', () => {
    const wemby = cardOutlook('idx-wemby', { nowMs: NOW });
    expect(wemby.unavailable).toBeNull();
    expect(wemby.bands).toHaveLength(2);
    expect(wemby.bands.map((band) => band.horizonDays)).toEqual([30, 90]);
    expect(wemby.badgeLabel).toMatch(/demo/i);
    expect(wemby.disclosure).toMatch(/demo_synthetic/i);

    const missing = cardOutlook('not-a-card', { nowMs: NOW });
    expect(missing.bands).toHaveLength(0);
    expect(missing.unavailable).toMatch(/no demo-tape mark/i);

    const rookies = indexOutlook('nba-rookies', NOW);
    expect(rookies.bands).toHaveLength(2);
    expect(rookies.changePct).not.toBeNull();

    const player = indexOutlook('player:Victor Wembanyama', NOW);
    expect(player.label).toMatch(/wembanyama/i);
    expect(player.bands).toHaveLength(2);

    expect(indexOutlook('player:Nobody', NOW).unavailable).toMatch(/not on the demo tape/i);
    expect(indexOutlook('player:', NOW).unavailable).toBeTruthy();
    expect(indexOutlook('nope', NOW).unavailable).toMatch(/not on the demo tape/i);
    expect(indexOutlook('pokemon', NOW).unavailable).toMatch(/catalog|off/i);
    expect(indexPointConfidence(6)).toBe(4);
    expect(indexPointConfidence(4)).toBe(3);
    expect(indexPointConfidence(2)).toBe(2);
    expect(indexPointConfidence(1)).toBe(1);
    expect(bandsFromSeries(0, [{ date: '2026-06-01', level: 1 }, { date: '2026-07-01', level: 2 }], 'x')).toEqual([]);
    expect(bandsFromSeries(10, [{ date: '2026-06-01', level: 1 }], 'x')).toEqual([]);
    expect(
      bandsFromSeries(10, [
        { date: '2026-06-01', level: 0 },
        { date: '2026-07-01', level: 2 },
      ], 'x'),
    ).toEqual([]);
    expect(
      bandsFromSeries(10, [
        { date: '2026-06-01', level: 10 },
        { date: '2026-07-01', level: 0 },
        { date: '2026-08-01', level: 11 },
      ], 'Gap.').length,
    ).toBe(2);
    const oneStep = bandsFromSeries(
      10,
      [
        { date: '2026-06-01', level: 10 },
        { date: '2026-07-01', level: 12 },
      ],
      'Two prints.',
    );
    expect(oneStep).toHaveLength(2);
    expect(oneStep[0]?.low).toBeLessThanOrEqual(oneStep[0]?.mid ?? 0);
    const flat = bandsFromSeries(
      10,
      [
        { date: 'not-a-date', level: 10 },
        { date: 'also-bad', level: 10 },
      ],
      'Flat.',
    );
    expect(flat[0]?.mid).toBeGreaterThan(0);
    const thin = cardOutlook('idx-thin', { nowMs: NOW });
    expect(thin.mark).toBeGreaterThan(0);
    expect(thin.bands[0]?.mid).toBeGreaterThan(thin.mark ?? 0);
    expect(cardOutlook('not-a-card', { player: 'Ghost', nowMs: NOW }).label).toBe('Ghost');
  });
});

describe('sell side', () => {
  it('prices a list and a floor and nets the disclosed venue fees', () => {
    const quote = sellQuote('idx-wemby', { nowMs: NOW });
    expect(quote.listPrice).toBeGreaterThan(0);
    expect(quote.floor).not.toBeNull();
    expect(quote.confidence).toBeGreaterThanOrEqual(1);
    expect(quote.venues.map((venue) => venue.id)).toEqual(['ebay', 'consignment', 'show']);
    expect(DEMO_VENUE_FEES.find((venue) => venue.id === 'show')?.rate).toBe(CARD_SHOW_FEE_RATE);
    expect(DEMO_VENUE_FEES.find((venue) => venue.id === 'ebay')?.rate).toBe(0.13);
    const show = quote.venues.find((venue) => venue.id === 'show');
    const ebay = quote.venues.find((venue) => venue.id === 'ebay');
    expect(ebay && show && ebay.net < show.net).toBe(true);
    expect(quote.title).toMatch(/wembanyama/i);
    expect(quote.description).toMatch(/not financial advice/i);
    expect(quote.description).toMatch(/nothing is posted/i);
    expect(quote.disclosure).toMatch(/not a live sports card investor, market movers, or card ladder/i);
  });

  it('stays quiet when the card is not on the tape and still nets a small gross', () => {
    const missing = sellQuote('not-a-card', { nowMs: NOW });
    expect(missing.unavailable).toMatch(/no list price/i);
    expect(missing.venues).toHaveLength(0);
    expect(netAfterFee(1, 0.08, 5).net).toBeLessThan(0);
    expect(roundMoney(1.005)).toBe(1);
    const raw = sellQuote('15', { nowMs: NOW });
    expect(raw.label).toMatch(/raw/i);
    expect(raw.description).toMatch(/unavailable|\$/i);
  });
});

describe('ask the analyst', () => {
  it('answers a Wemby question from the demo comps', () => {
    const answer = buildCannedAnalystAnswer({ question: ANALYST_EXAMPLES[0], nowMs: NOW });
    expect(answer.matched).toBe(true);
    expect(answer.player).toBe('Victor Wembanyama');
    expect(answer.confidence).toBeGreaterThanOrEqual(1);
    expect(answer.comps.length).toBeGreaterThan(0);
    expect(answer.cardHref).toBe('#/cards/idx-wemby');
    expect(answer.sellHref).toBe('#/sell?card=idx-wemby');
    expect(answer.indexHref).toBe('#/indexes');
    expect(answer.indexMovePct).not.toBeNull();
    expect(answer.popDirection).toBe('rising');
    expect(answer.popDetail).toMatch(/pop at grade/i);
    expect(answer.sales90).not.toBeNull();
    expect(answer.summary).toMatch(/not financial advice/i);
    expect(answer.summary).toMatch(/not a recommendation to buy or sell/i);
    expect(answer.summary).not.toMatch(/^\s*buy\s*$/i);
    expect(answer.source).toBe('canned');
    expect(answer.demoLabel).toBe('Demo data');
  });

  it('matches names, aliases, card ids, and a grade the tape does not hold', () => {
    expect(matchPlayerName('What is the Riley Greene tape saying?')).toBe('Riley Greene');
    expect(matchPlayerName('How is Mantle?')).toBe('Mickey Mantle');
    expect(matchPlayerName('jrod lately')).toBe('Julio Rodriguez');
    expect(matchPlayerName('hello 10')).toBeNull();
    expect(buildCannedAnalystAnswer({ question: '', cardId: '11', nowMs: NOW }).player).toBe('Riley Greene');
    expect(buildCannedAnalystAnswer({ question: 'Should I sell this card?', cardId: '11', nowMs: NOW }).player).toBe(
      'Riley Greene',
    );
    expect(
      buildCannedAnalystAnswer({ question: 'Should I sell my Wemby PSA 10?', cardId: '11', nowMs: NOW }).player,
    ).toBe('Victor Wembanyama');
    const mismatch = buildCannedAnalystAnswer({
      question: 'Should I sell my Wemby PSA 9?',
      nowMs: NOW,
    });
    expect(mismatch.gradeNote).toMatch(/psa 9/i);
    expect(mismatch.gradeNote).toMatch(/psa 10/i);
    expect(buildCannedAnalystAnswer({ question: 'What about a random coin?', nowMs: NOW }).matched).toBe(false);
    expect(selectTapeCard('Nobody', null)).toBeNull();
    expect(selectTapeCard('Victor Wembanyama', { grader: 'PSA', grade: '10' })?.gradeNote).toBeNull();
    expect(selectTapeCard('Victor Wembanyama', null)?.card.cardId).toBe('idx-wemby');
    expect(selectTapeCard('Victor Wembanyama', { grader: 'RAW', grade: null })?.gradeNote).toMatch(/raw/i);
    expect(selectTapeCard('Victor Wembanyama', { grader: 'PSA', grade: null })?.gradeNote).toBeNull();
    expect(buildCannedAnalystAnswer({ question: 'Should I sell Abrams raw?', nowMs: NOW }).label).toMatch(/raw/i);
    expect(buildCannedAnalystAnswer({ question: 'Should I sell my Wemby PSA?', nowMs: NOW }).gradeNote).toBeNull();
    const abrams = buildCannedAnalystAnswer({ question: '', cardId: '15', nowMs: NOW });
    expect(abrams.label).toMatch(/raw/i);
    expect(abrams.summary).toMatch(/index/i);
    expect(abrams.categoryName).toBeNull();
  });

  it('classifies population, stance, and liquidity without a bare call', () => {
    expect(popDirection(0.2)).toBe('rising');
    expect(popDirection(-0.2)).toBe('falling');
    expect(popDirection(0)).toBe('flat');
    expect(stanceFor({ confidence: 1, indexMovePct: 10, popDirection: 'rising', sales90: 6 })).toBe('thin-tape');
    expect(stanceFor({ confidence: 4, indexMovePct: -3, popDirection: 'rising', sales90: 2 })).toBe('weigh-a-sale');
    expect(stanceFor({ confidence: 4, indexMovePct: 3, popDirection: 'flat', sales90: 4 })).toBe('weigh-holding');
    expect(stanceFor({ confidence: 4, indexMovePct: 0, popDirection: 'flat', sales90: 1 })).toBe('mixed');
    expect(stanceFor({ confidence: 4, indexMovePct: null, popDirection: 'rising', sales90: 9 })).toBe('mixed');
    expect(liquidityLabel(6)).toMatch(/clears often/i);
    expect(liquidityLabel(2)).toMatch(/few sales/i);
    expect(liquidityLabel(0)).toMatch(/thin/i);
  });

  it('keeps the canned note unless a configured server returns a usable narrative', async () => {
    const generate = vi.fn(async () => JSON.stringify({ narrative: 'The tape is mixed on this print.' }));
    await expect(resolveAnalystAnswer({ question: ANALYST_EXAMPLES[0], nowMs: NOW })).resolves.toMatchObject({
      source: 'canned',
      modelNote: null,
    });
    await expect(
      resolveAnalystAnswer({ question: ANALYST_EXAMPLES[0], nowMs: NOW }, { demo: true, serverConfigured: true, generate }),
    ).resolves.toMatchObject({ source: 'canned' });
    expect(generate).not.toHaveBeenCalled();
    await expect(
      resolveAnalystAnswer(
        { question: ANALYST_EXAMPLES[0], nowMs: NOW },
        { demo: false, serverConfigured: false, generate },
      ),
    ).resolves.toMatchObject({ source: 'canned' });

    const live = await resolveAnalystAnswer(
      { question: ANALYST_EXAMPLES[0], nowMs: NOW },
      { demo: false, serverConfigured: true, generate },
    );
    expect(live.source).toBe('model');
    expect(live.modelNote).toMatch(/mixed/i);
    expect(live.comps.length).toBeGreaterThan(0);
    expect(generate).toHaveBeenCalledWith(expect.stringMatching(/not financial advice/i));

    const cannedComps = buildCannedAnalystAnswer({ question: ANALYST_EXAMPLES[0], nowMs: NOW }).comps;
    expect(live.comps).toEqual(cannedComps);

    await expect(
      resolveAnalystAnswer(
        { question: ANALYST_EXAMPLES[0], nowMs: NOW },
        { demo: false, serverConfigured: true, generate: async () => '{not json' },
      ),
    ).resolves.toMatchObject({ source: 'canned', modelNote: null });
    await expect(
      resolveAnalystAnswer(
        { question: ANALYST_EXAMPLES[0], nowMs: NOW },
        { demo: false, serverConfigured: true, generate: async () => JSON.stringify({ narrative: 'Buy' }) },
      ),
    ).resolves.toMatchObject({ source: 'canned' });
    await expect(
      resolveAnalystAnswer(
        { question: ANALYST_EXAMPLES[0], nowMs: NOW },
        { demo: false, serverConfigured: true, generate: async () => JSON.stringify({ narrative: 'Sell now' }) },
      ),
    ).resolves.toMatchObject({ source: 'canned' });
    await expect(
      resolveAnalystAnswer(
        { question: ANALYST_EXAMPLES[0], nowMs: NOW },
        {
          demo: false,
          serverConfigured: true,
          generate: async () => JSON.stringify({ narrative: 'Fine.', extra: true }),
        },
      ),
    ).resolves.toMatchObject({ source: 'canned' });
    await expect(
      resolveAnalystAnswer(
        { question: ANALYST_EXAMPLES[0], nowMs: NOW },
        { demo: false, serverConfigured: true, generate: async () => { throw new Error('offline'); } },
      ),
    ).resolves.toMatchObject({ source: 'canned' });
    await expect(
      resolveAnalystAnswer(
        { question: 'not a card', nowMs: NOW },
        { demo: false, serverConfigured: true, generate: async () => JSON.stringify({ narrative: 'Hello there.' }) },
      ),
    ).resolves.toMatchObject({ matched: false, source: 'canned' });
  });

  it('registers the new routes in the catalog', () => {
    expect(FEATURE_CATALOG.some((feature) => feature.path === '/analyst' && feature.status === 'live')).toBe(true);
    expect(FEATURE_CATALOG.some((feature) => feature.path === '/sell' && feature.name === 'Sell Side Desk')).toBe(true);
  });
});
