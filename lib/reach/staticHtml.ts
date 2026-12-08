/**
 * Standalone HTML for crawlers. The hash app remains the interactive route.
 * Built during `npm run build`. No paid prerender service.
 */
import { escapeHtml } from '../htmlEscape';
import { formatUsd } from '../pricing/soldTape/format';
import { renderBriefEmail } from './briefEmail';
import { PUBLIC_SITE_ORIGIN } from './constants';
import { buildMarketBrief, formatSignedPct } from './marketBrief';
import { listPublicCards, type PublicCard } from './publicCards';
import {
  canonicalUrl,
  cardIndexMeta,
  cardMeta,
  howWePriceMeta,
  jsonLdScriptBody,
  landingMeta,
  marketBriefMeta,
  openGraph,
  type PublicMetaModel,
} from './publicMeta';

const PAGE_CSS = `
  body{margin:0;background:#12141a;color:#e2e8f0;font-family:Georgia,serif;}
  main{max-width:42rem;margin:0 auto;padding:2rem 1.25rem 4rem;}
  a{color:#d9f99d;}
  h1{font-size:2.4rem;letter-spacing:0.04em;margin:0.2rem 0 0.6rem;}
  .badge{display:inline-block;color:#fecdd3;letter-spacing:0.12em;text-transform:uppercase;font-size:0.72rem;}
  .card{border:1px solid #334155;border-radius:1rem;padding:1rem 1.1rem;margin:1rem 0;}
  .price{font-size:2rem;color:#fff;}
  .cta{display:inline-block;margin-top:0.5rem;background:#d9f99d;color:#12141a;text-decoration:none;font-weight:700;padding:0.7rem 1rem;border-radius:0.8rem;}
  ul{padding-left:1.1rem;}
  li{margin:0.35rem 0;}
`;

function head(meta: PublicMetaModel, origin: string): string {
  const canonical = escapeHtml(canonicalUrl(meta.canonicalPath, origin));
  const og = openGraph(meta, origin)
    .map((tag) => `<meta property="${escapeHtml(tag.property)}" content="${escapeHtml(tag.content)}">`)
    .join('\n');
  const ld =
    meta.jsonLd == null
      ? ''
      : `<script type="application/ld+json">${jsonLdScriptBody({ ...meta.jsonLd, url: canonicalUrl(meta.canonicalPath, origin) })}</script>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(meta.title)}</title>
<meta name="description" content="${escapeHtml(meta.description)}">
<link rel="canonical" href="${canonical}">
${og}
<style>${PAGE_CSS}</style>
${ld}
</head>`;
}

function shell(meta: PublicMetaModel, body: string, origin: string, boot = ''): string {
  return `${head(meta, origin)}
<body>
<div id="root">
<main>
${body}
</main>
</div>
${boot}
</body>
</html>
`;
}

function trackHref(slug: string): string {
  return `/signup?track=${encodeURIComponent(slug)}`;
}

export function renderCardHtml(card: PublicCard, origin: string = PUBLIC_SITE_ORIGIN, boot = ''): string {
  const meta = cardMeta(card);
  const pop = card.population;
  const popLine =
    pop.popAtGrade == null
      ? 'No demo count at this grade.'
      : `Demo pop at ${card.gradeLabel}: ${pop.popAtGrade}. Higher: ${pop.popHigher ?? 0}.`;
  const gem = pop.gemRate == null ? 'n/a' : `${(pop.gemRate * 100).toFixed(1)}%`;
  const body = `
<p class="badge">${escapeHtml(card.badgeLabel)}</p>
<h1>${escapeHtml(card.player)}</h1>
<p>${escapeHtml(String(card.year))} ${escapeHtml(card.set)} · ${escapeHtml(card.gradeLabel)} · ${escapeHtml(card.sport)}</p>
<p class="price">${escapeHtml(card.priceLabel)}</p>
<p>Demo estimate. Confidence ${escapeHtml(String(card.confidence))} of 5. ${escapeHtml(String(card.compsCount))} comps.</p>
<p>${escapeHtml(card.summary)}</p>
<section class="card">
  <h2>Demo population</h2>
  <p>${escapeHtml(popLine)} Total demo pop ${escapeHtml(String(pop.totalPop ?? 'n/a'))}. Demo gem rate ${escapeHtml(gem)}.</p>
  <p>${escapeHtml(pop.message)}</p>
</section>
<p><a class="cta" href="${escapeHtml(trackHref(card.slug))}">Track this card</a></p>
<p><a href="/c">All demo cards</a> · <a href="/market-brief">Weekly brief</a> · <a href="/login">Try the demo</a></p>
<p>${escapeHtml(card.disclosure)}</p>`;
  return shell(meta, body, origin, boot);
}

export function renderCardIndexHtml(origin: string = PUBLIC_SITE_ORIGIN, nowMs?: number, boot = ''): string {
  const cards = listPublicCards(nowMs);
  const meta = cardIndexMeta(cards.length);
  const items = cards
    .map(
      (card) =>
        `<li><a href="${escapeHtml(canonicalUrl(`/c/${card.slug}`, origin))}">${escapeHtml(`${card.year} ${card.player} ${card.set}`)}</a> — demo estimate ${escapeHtml(card.priceLabel)}, confidence ${card.confidence} of 5, ${card.compsCount} comps. <span class="badge">${escapeHtml(card.badgeLabel)}</span></li>`,
    )
    .join('\n');
  const body = `
<p class="badge">Demo</p>
<h1>Demo card estimates</h1>
<p>Each page is a demo estimate from the seeded tape. Not a live sale price.</p>
<ul>${items}</ul>
<p><a href="${escapeHtml(canonicalUrl('/market-brief', origin))}">Weekly market brief</a></p>`;
  return shell(meta, body, origin, boot);
}

export function renderMarketBriefHtml(origin: string = PUBLIC_SITE_ORIGIN, nowMs?: number, boot = ''): string {
  const brief = buildMarketBrief(nowMs);
  const meta = marketBriefMeta();
  const indexes = brief.indexes
    .map((row) => {
      const change = row.supported ? formatSignedPct(row.changePct) : 'Off';
      const extra = row.supported ? `${row.cards} cards` : (row.reason ?? '');
      return `<li>${escapeHtml(row.name)}: ${escapeHtml(change)}. ${escapeHtml(extra)}</li>`;
    })
    .join('\n');
  const movers = (rows: typeof brief.gainers) =>
    rows.length === 0
      ? '<li>None</li>'
      : rows
          .map((row) => {
            const href = row.slug ? canonicalUrl(`/c/${row.slug}`, origin) : '';
            const name = href
              ? `<a href="${escapeHtml(href)}">${escapeHtml(row.player)}</a>`
              : escapeHtml(row.player);
            return `<li>${name} ${escapeHtml(formatSignedPct(row.changePct))}</li>`;
          })
          .join('\n');
  const body = `
<p class="badge">Demo</p>
<h1>Weekly market brief</h1>
<p>${escapeHtml(brief.weekLabel)}. This page is a preview. Nothing is sent.</p>
<p>Breadth ${brief.breadth.advancing} advancing, ${brief.breadth.declining} declining, ${brief.breadth.unchanged} unchanged. Volume ${brief.volume.sales} sales, ${escapeHtml(formatUsd(brief.volume.dollars))}, over ${brief.volume.windowDays} demo-clock days.</p>
<h2>Indexes</h2>
<ul>${indexes}</ul>
<h2>Movers up</h2>
<ul>${movers(brief.gainers)}</ul>
<h2>Movers down</h2>
<ul>${movers(brief.losers)}</ul>
<h2>Hot list</h2>
<p>${escapeHtml(brief.hotListNote)}</p>
<h2>Email preview</h2>
<p>The HTML below is the message a weekly brief would contain. It is not sent.</p>
<pre>${escapeHtml(renderBriefEmail(brief, origin))}</pre>
<p>${escapeHtml(brief.disclosure)}</p>
<p><a href="${escapeHtml(canonicalUrl('/c', origin))}">Demo cards</a> · <a href="/signup">Sign up</a> · <a href="/login">Try the demo</a></p>`;
  return shell(meta, body, origin, boot);
}

export function renderHowWePriceHtml(origin: string = PUBLIC_SITE_ORIGIN, boot = ''): string {
  const meta = howWePriceMeta();
  const body = `
<p class="badge">Demo</p>
<h1>How we price</h1>
<p>Figures on this site are demo estimates from a seeded tape. Not a live sale price.</p>
<ul>
  <li>With enough dated sales, Tukey fences drop a price outside the quartiles.</li>
  <li>The mark is a recency-weighted median of the sales that remain.</li>
  <li>Confidence is 1 to 5 from count, recency, dispersion, and grade match.</li>
</ul>
<p>This page does not connect to Market Movers, Card Ladder, or Sports Card Investor.</p>
<p><a href="${escapeHtml(canonicalUrl('/', origin))}">Home</a> · <a href="${escapeHtml(canonicalUrl('/c', origin))}">Demo cards</a> · <a href="${escapeHtml(canonicalUrl('/market-brief', origin))}">Weekly brief</a></p>`;
  return shell(meta, body, origin, boot);
}

export function renderLandingHtml(origin: string = PUBLIC_SITE_ORIGIN, boot = ''): string {
  const meta = landingMeta();
  const body = `
<p class="badge">Demo</p>
<h1>Modern Sports Intelligence</h1>
<p>A free card desk with the pricing method in the open. Show tools run on a seeded tape. No account is required to read a demo estimate.</p>
<ul>
  <li>Transparent method. Confidence is 1 to 5 and every figure is a demo estimate.</li>
  <li>Show tools: scan, collection, deals, and the analyst, on the seeded tape.</li>
  <li>Free, and the public pages do not require an account.</li>
</ul>
<p>This demo does not connect to Market Movers, Card Ladder, or Sports Card Investor.</p>
<p><a class="cta" href="/login">Open the app</a></p>
<p><a href="${escapeHtml(canonicalUrl('/how-we-price', origin))}">How we price</a> · <a href="${escapeHtml(canonicalUrl('/market-brief', origin))}">Weekly brief</a> · <a href="${escapeHtml(canonicalUrl('/c', origin))}">Demo cards</a></p>`;
  return shell(meta, body, origin, boot);
}

export function injectLandingDocument(indexHtml: string, origin: string = PUBLIC_SITE_ORIGIN): string {
  const meta = landingMeta();
  const canonical = escapeHtml(canonicalUrl('/', origin));
  const og = openGraph(meta, origin)
    .map((tag) => `<meta property="${escapeHtml(tag.property)}" content="${escapeHtml(tag.content)}">`)
    .join('\n');
  const ld = `<script type="application/ld+json">${jsonLdScriptBody({ ...meta.jsonLd, url: canonicalUrl('/', origin) })}</script>`;
  const tags = `<meta name="description" content="${escapeHtml(meta.description)}">
<link rel="canonical" href="${canonical}">
${og}
${ld}
`;
  const titled = indexHtml.replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtml(meta.title)}</title>`);
  const withHead = titled.replace('</head>', `${tags}</head>`);
  return withHead.replace('<div id="root"></div>', `<div id="root">\n${landingRootInner(origin)}\n</div>`);
}

/** Crawlable markup that replaces the empty SPA root in dist/index.html. */
export function landingRootInner(origin: string = PUBLIC_SITE_ORIGIN): string {
  const html = renderLandingHtml(origin);
  const match = html.match(/<div id="root">([\s\S]*)<\/div>/);
  return match?.[1]?.trim() ?? '';
}
