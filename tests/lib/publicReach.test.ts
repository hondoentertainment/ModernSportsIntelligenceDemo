import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readPopulation } from '../../lib/population/psaPopulation';
import { renderBriefEmail } from '../../lib/reach/briefEmail';
import { PUBLIC_REACH_AS_OF_MS } from '../../lib/reach/constants';
import { buildMarketBrief } from '../../lib/reach/marketBrief';
import { listPublicCards, listPublicSmokePaths, publicCardBySlug } from '../../lib/reach/publicCards';
import { cardMeta, jsonLdScriptBody, marketBriefMeta } from '../../lib/reach/publicMeta';
import { renderSitemap, sitemapEntries } from '../../lib/reach/sitemap';
import { renderCardHtml, renderHowWePriceHtml, renderLandingHtml, renderMarketBriefHtml } from '../../lib/reach/staticHtml';
import { trackQuerySlug } from '../../lib/reach/trackSlug';

const popSource = readFileSync('lib/population/psaPopulation.ts', 'utf8');
const apiSource = readFileSync('api/population/psa.ts', 'utf8');
const cardsSource = readFileSync('lib/reach/publicCards.ts', 'utf8');

describe('public demo cards', () => {
  const cards = listPublicCards(PUBLIC_REACH_AS_OF_MS);

  it('builds one stable slug per demo-tape card and prices through getCardValue', () => {
    expect(cards.length).toBeGreaterThan(10);
    expect(new Set(cards.map((card) => card.slug)).size).toBe(cards.length);
    expect(cardsSource).toContain('getCardValue(card.cardId, { nowMs })');
    const riley = cards.find((card) => card.cardId === '11');
    expect(riley?.slug).toBe('riley-greene-2019-silver-499-psa-9');
    expect(riley?.value).toBeGreaterThan(0);
    expect(riley?.confidence).toBeGreaterThanOrEqual(1);
    expect(riley?.confidence).toBeLessThanOrEqual(5);
    expect(riley?.compsCount).toBeGreaterThan(0);
    expect(riley?.badge).toBe('demo');
    expect(riley?.badgeLabel.toLowerCase()).toContain('demo');
    expect(riley?.summary.toLowerCase()).not.toContain('chart');
    expect(cards.every((card) => card.badge !== 'live')).toBe(true);
  });

  it('labels JSON-LD as a demo estimate and does not publish an offer price', () => {
    const riley = publicCardBySlug('riley-greene-2019-silver-499-psa-9', PUBLIC_REACH_AS_OF_MS);
    expect(riley).not.toBeNull();
    const meta = cardMeta(riley!);
    const body = jsonLdScriptBody(meta.jsonLd!);
    expect(body.toLowerCase()).toContain('demo estimate');
    expect(body).not.toMatch(/"@type":"Offer"/);
    expect(body).not.toContain('priceCurrency');
    expect(body.toLowerCase()).not.toContain('parity');
    expect(meta.title).toContain('Riley Greene');
    expect(meta.description.toLowerCase()).toContain('not a live sale price');
    expect(meta.canonicalPath).toBe('/c/riley-greene-2019-silver-499-psa-9');
  });

  it('wires demo population through the population interface without a network call', () => {
    expect(popSource).not.toMatch(/fetch\s*\(/);
    expect(popSource).not.toContain('process.env');
    expect(apiSource).not.toMatch(/fetch\s*\(/);
    const riley = cards.find((card) => card.cardId === '11');
    expect(riley?.population.status).toBe('ok');
    expect(riley?.population.source).toBe('demo_synthetic');
    expect(riley?.population.popAtGrade).toBeGreaterThan(0);
    expect(riley?.population.message.toLowerCase()).toContain('not a psa');
    expect(riley?.population.message.toLowerCase()).toContain('no request was sent');
    expect(readPopulation({ cardId: '11', source: 'psa' }).status).toBe('not_configured');
  });
});

describe('weekly market brief', () => {
  it('builds indexes and movers and leaves the hot list empty on this build', () => {
    const brief = buildMarketBrief(PUBLIC_REACH_AS_OF_MS);
    expect(brief.indexes.some((row) => row.name === 'NBA rookies' && row.supported)).toBe(true);
    expect(brief.indexes.some((row) => row.id === 'pokemon' && !row.supported)).toBe(true);
    expect(brief.gainers.length).toBeGreaterThan(0);
    expect(brief.losers.length).toBeGreaterThan(0);
    expect(brief.hotList.length).toBeGreaterThan(0);
    expect(brief.hotList.some((row) => row.stance === 'Buy' || row.stance === 'Watch' || row.stance === 'Sell')).toBe(true);
    expect(brief.hotListNote.toLowerCase()).toContain('demo hot');
    expect(brief.disclosure.toLowerCase()).not.toContain('parity');
    const withRow = buildMarketBrief(PUBLIC_REACH_AS_OF_MS, [{ name: 'Sample', stance: 'Watch', note: 'Demo row' }]);
    expect(withRow.hotList).toEqual([{ name: 'Sample', stance: 'Watch', note: 'Demo row' }]);
  });

  it('renders an HTML preview that is not a send', () => {
    const brief = buildMarketBrief(PUBLIC_REACH_AS_OF_MS);
    const html = renderBriefEmail(brief);
    expect(html).toContain('This preview is not sent');
    expect(html).toContain('>Demo<');
    expect(html.toLowerCase()).not.toContain('mailto:');
    expect(html).not.toMatch(/fetch\s*\(/);
    expect(html.toLowerCase()).not.toContain('parity');
    expect(marketBriefMeta().description.toLowerCase()).toContain('not sent');
  });
});

describe('sitemap and prerender html', () => {
  it('lists the index, the brief, and every card', () => {
    const entries = sitemapEntries();
    const paths = entries.map((entry) => entry.path);
    expect(paths[0]).toBe('/');
    expect(paths).toContain('/how-we-price');
    expect(paths).toContain('/c');
    expect(paths).toContain('/market-brief');
    expect(paths).toContain('/c/riley-greene-2019-silver-499-psa-9');
    expect(paths.some((path) => path.includes('#'))).toBe(false);
    const xml = renderSitemap();
    expect(xml).toContain('https://modern-sports-intelligence-demo.vercel.app/c/riley-greene-2019-silver-499-psa-9');
    expect(xml).not.toContain('<script');
  });

  it('puts canonical, open graph, and demo JSON-LD on the card document', () => {
    const card = publicCardBySlug('riley-greene-2019-silver-499-psa-9')!;
    const html = renderCardHtml(card);
    expect(html).toContain('rel="canonical"');
    expect(html).toContain('property="og:title"');
    expect(html).toContain('property="og:description"');
    expect(html).toContain('name="description"');
    expect(html.toLowerCase()).toContain('demo estimate');
    expect(html).toContain('Track this card');
    expect(html).not.toContain('/#/');
    expect(html).not.toMatch(/"@type":"Offer"/);
    const landing = renderLandingHtml();
    expect(landing).toContain('rel="canonical"');
    expect(landing).toContain('property="og:title"');
    expect(landing.toLowerCase()).toContain('demo estimate');
    expect(landing.toLowerCase()).not.toContain('parity');
    expect(landing).not.toContain('/#/');
    const method = renderHowWePriceHtml();
    expect(method).toContain('How we price');
    expect(method.toLowerCase()).toContain('demo estimate');
    expect(method).toContain('application/ld+json');
    const brief = renderMarketBriefHtml();
    expect(brief).toContain('This preview is not sent');
    expect(brief).toContain('NBA rookies');
  });

  it('publishes the same paths the all-routes smoke will visit', () => {
    const paths = listPublicSmokePaths().map((route) => route.path);
    expect(paths).toContain('/how-we-price');
    expect(paths).toContain('/c');
    expect(paths).toContain('/market-brief');
    expect(paths).toContain('/c/riley-greene-2019-silver-499-psa-9');
  });
});

describe('track slug', () => {
  it('accepts a card slug and rejects anything else', () => {
    expect(trackQuerySlug('riley-greene-2019-silver-499-psa-9')).toBe('riley-greene-2019-silver-499-psa-9');
    expect(trackQuerySlug('../etc/passwd')).toBeNull();
    expect(trackQuerySlug('Has Space')).toBeNull();
    expect(trackQuerySlug('')).toBeNull();
  });
});
