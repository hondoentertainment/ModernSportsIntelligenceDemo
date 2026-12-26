/**
 * Writes crawlable HTML for /, /how-we-price, /c, /c/:slug, /market-brief, and /sitemap.xml.
 * Runs after `vite build` as a Vite SSR bundle so `import.meta.env` exists.
 * Uses the demo tape only. No network and no paid service.
 * GitHub Pages has no rewrite rules, so dist/404.html is a copy of the SPA shell.
 */
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PUBLIC_REACH_AS_OF_MS } from '../lib/reach/constants.ts';
import { listPublicCards } from '../lib/reach/publicCards.ts';
import { publicOrigin } from '../lib/reach/publicMeta.ts';
import { renderSitemap } from '../lib/reach/sitemap.ts';
import {
  injectLandingDocument,
  renderCardHtml,
  renderCardIndexHtml,
  renderHowWePriceHtml,
  renderMarketBriefHtml,
} from '../lib/reach/staticHtml.ts';

const dist = path.join(process.cwd(), 'dist');
const origin = publicOrigin(process.env.PUBLIC_SITE_ORIGIN);
const cards = listPublicCards(PUBLIC_REACH_AS_OF_MS);
const cardRoot = path.join(dist, 'c');
const indexPath = path.join(dist, 'index.html');
const indexHtml = readFileSync(indexPath, 'utf8');

function spaBoot(html: string): string {
  const links = [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/gi)].map((match) => match[0]);
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="[^"]+"[^>]*>\s*<\/script>/gi)].map((match) => match[0]);
  return [...links, ...scripts].join('\n');
}

const boot = spaBoot(indexHtml);

rmSync(cardRoot, { recursive: true, force: true });
rmSync(path.join(dist, 'market-brief'), { recursive: true, force: true });
rmSync(path.join(dist, 'how-we-price'), { recursive: true, force: true });
mkdirSync(cardRoot, { recursive: true });

writeFileSync(path.join(cardRoot, 'index.html'), renderCardIndexHtml(origin, PUBLIC_REACH_AS_OF_MS, boot));
for (const card of cards) {
  const dir = path.join(cardRoot, card.slug);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'index.html'), renderCardHtml(card, origin, boot));
}

const briefDir = path.join(dist, 'market-brief');
mkdirSync(briefDir, { recursive: true });
writeFileSync(path.join(briefDir, 'index.html'), renderMarketBriefHtml(origin, PUBLIC_REACH_AS_OF_MS, boot));

const priceDir = path.join(dist, 'how-we-price');
mkdirSync(priceDir, { recursive: true });
writeFileSync(path.join(priceDir, 'index.html'), renderHowWePriceHtml(origin, boot));

// Private dealer workflow direct URLs must return a real 200 SPA document on
// cleanUrls hosts. These are empty client shells, never public card catalog
// content, and are intentionally excluded from the sitemap.
const privateShell = indexHtml.replace('</head>', '    <meta name="robots" content="noindex, nofollow">\n</head>');
for (const route of ['scan-intake', 'dealer-workbench', 'dealer-pilot', 'dealer-intelligence']) {
  writeFileSync(path.join(dist, route + '.html'), privateShell);
}

const landed = injectLandingDocument(indexHtml, origin);
writeFileSync(indexPath, landed);
copyFileSync(indexPath, path.join(dist, '404.html'));
writeFileSync(path.join(dist, 'sitemap.xml'), renderSitemap(origin, PUBLIC_REACH_AS_OF_MS));

console.log(`prerender-public-reach: landing, how-we-price, ${cards.length} cards, brief, sitemap, 404.html -> ${dist}`);
