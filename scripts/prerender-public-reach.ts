/**
 * Writes crawlable HTML for /c, /c/:slug, /market-brief, and /sitemap.xml.
 * Runs after `vite build` as a Vite SSR bundle (`node dist-ssr/prerender/prerender-public-reach.js`)
 * so `import.meta.env` exists. Uses the demo tape only. No network and no paid service.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PUBLIC_REACH_AS_OF_MS } from '../lib/reach/constants.ts';
import { listPublicCards } from '../lib/reach/publicCards.ts';
import { publicOrigin } from '../lib/reach/publicMeta.ts';
import { renderSitemap } from '../lib/reach/sitemap.ts';
import { renderCardHtml, renderCardIndexHtml, renderMarketBriefHtml } from '../lib/reach/staticHtml.ts';

const dist = path.join(process.cwd(), 'dist');
const origin = publicOrigin(process.env.PUBLIC_SITE_ORIGIN);
const cards = listPublicCards(PUBLIC_REACH_AS_OF_MS);
const cardRoot = path.join(dist, 'c');

rmSync(cardRoot, { recursive: true, force: true });
rmSync(path.join(dist, 'market-brief'), { recursive: true, force: true });
mkdirSync(cardRoot, { recursive: true });

writeFileSync(path.join(cardRoot, 'index.html'), renderCardIndexHtml(origin, PUBLIC_REACH_AS_OF_MS));
for (const card of cards) {
  const dir = path.join(cardRoot, card.slug);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'index.html'), renderCardHtml(card, origin));
}

const briefDir = path.join(dist, 'market-brief');
mkdirSync(briefDir, { recursive: true });
writeFileSync(path.join(briefDir, 'index.html'), renderMarketBriefHtml(origin, PUBLIC_REACH_AS_OF_MS));
writeFileSync(path.join(dist, 'sitemap.xml'), renderSitemap(origin, PUBLIC_REACH_AS_OF_MS));

console.log(`prerender-public-reach: ${cards.length} cards, brief, sitemap -> ${dist}`);
