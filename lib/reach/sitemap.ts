import { escapeHtml } from '../htmlEscape';
import { PUBLIC_REACH_AS_OF_MS, PUBLIC_SITE_ORIGIN } from './constants';
import { listPublicCards } from './publicCards';
import { canonicalUrl } from './publicMeta';

export interface SitemapEntry {
  path: string;
  loc: string;
}

export function sitemapEntries(origin: string = PUBLIC_SITE_ORIGIN, nowMs: number = PUBLIC_REACH_AS_OF_MS): SitemapEntry[] {
  const paths = ['/', '/how-we-price', '/c', '/market-brief', ...listPublicCards(nowMs).map((card) => `/c/${card.slug}`)];
  return paths.map((path) => ({ path, loc: canonicalUrl(path, origin) }));
}

export function renderSitemap(origin: string = PUBLIC_SITE_ORIGIN, nowMs: number = PUBLIC_REACH_AS_OF_MS): string {
  const lastmod = new Date(nowMs).toISOString().slice(0, 10);
  const urls = sitemapEntries(origin, nowMs)
    .map(
      (entry) =>
        `  <url><loc>${escapeHtml(entry.loc)}</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq></url>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}
