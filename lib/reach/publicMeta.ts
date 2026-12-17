/**
 * Per-page title, description, canonical, Open Graph, and JSON-LD.
 * JSON-LD labels figures as demo estimates and does not use an Offer price.
 */
import type { PublicCard } from './publicCards';
import { PUBLIC_SITE_NAME, PUBLIC_SITE_ORIGIN } from './constants';

export interface PublicMetaModel {
  title: string;
  description: string;
  canonicalPath: string;
  jsonLd: Record<string, unknown> | null;
}

export function publicOrigin(browserOrigin?: string | null): string {
  const value = (browserOrigin ?? '').trim().replace(/\/$/, '');
  if (/^https?:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(value)) return value;
  return PUBLIC_SITE_ORIGIN;
}

export function canonicalUrl(path: string, origin: string = PUBLIC_SITE_ORIGIN): string {
  const safe = path.startsWith('/') ? path : `/${path}`;
  return `${origin}${safe}`;
}

function property(name: string, value: string, description: string): Record<string, unknown> {
  return {
    '@type': 'PropertyValue',
    name,
    value,
    description,
  };
}

export function cardMeta(card: PublicCard): PublicMetaModel {
  const title = `${card.year} ${card.player} ${card.set} demo estimate | MSI`;
  const description = `${card.summary} Not a live sale price.`;
  const estimate =
    card.value == null
      ? []
      : [
          property(
            'demoEstimateUsd',
            String(card.value),
            'Demo estimate from the seeded tape. Not a live or recorded sale price.',
          ),
        ];
  return {
    title,
    description,
    canonicalPath: `/c/${card.slug}`,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: title,
      description,
      url: canonicalUrl(`/c/${card.slug}`),
      isAccessibleForFree: true,
      about: {
        '@type': 'Thing',
        name: `${card.year} ${card.player} ${card.set}`,
        additionalProperty: [
          property('estimateKind', 'demo estimate', 'Seeded demo tape estimate. Not a live or recorded sale price.'),
          ...estimate,
          property('confidence', String(card.confidence), 'Confidence from 1 to 5 on the demo tape.'),
          property('compsCount', String(card.compsCount), 'Kept demo comps used for the estimate.'),
        ],
      },
    },
  };
}

export function cardIndexMeta(count: number): PublicMetaModel {
  const title = 'Demo card estimates | MSI';
  const description = `${count} demo-tape cards with a demo estimate, confidence, and comps count. Not live sale prices.`;
  return {
    title,
    description,
    canonicalPath: '/c',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: title,
      description,
      url: canonicalUrl('/c'),
    },
  };
}

export function missingCardMeta(): PublicMetaModel {
  const title = 'Card not on the demo tape | MSI';
  const description = 'This public page has no demo estimate because the card is not on the seeded tape.';
  return {
    title,
    description,
    canonicalPath: '/c',
    jsonLd: null,
  };
}

export function landingMeta(): PublicMetaModel {
  const title = 'Modern Sports Intelligence — demo card desk';
  const description =
    'Free demo card desk. The pricing method is public, show tools run on a seeded tape, and no account is required to read a demo estimate. Not a live Market Movers, Card Ladder, or Sports Card Investor feed.';
  return {
    title,
    description,
    canonicalPath: '/',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: title,
      description,
      url: canonicalUrl('/'),
      isAccessibleForFree: true,
      about: {
        '@type': 'Thing',
        name: 'Demo card estimates',
        additionalProperty: [
          property('estimateKind', 'demo estimate', 'Seeded demo tape. Not a live or recorded sale price.'),
        ],
      },
    },
  };
}

export function howWePriceMeta(): PublicMetaModel {
  const title = 'How we price (demo estimates) | MSI';
  const description =
    'Demo-tape method: Tukey fences, recency weights, and confidence from 1 to 5. Figures are demo estimates, not live sale prices.';
  return {
    title,
    description,
    canonicalPath: '/how-we-price',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: title,
      description,
      url: canonicalUrl('/how-we-price'),
      isAccessibleForFree: true,
      about: {
        '@type': 'Thing',
        name: 'Demo pricing method',
        additionalProperty: [
          property('estimateKind', 'demo estimate', 'Seeded demo tape. Not a live or recorded sale price.'),
        ],
      },
    },
  };
}

export function marketBriefMeta(): PublicMetaModel {
  const title = 'Weekly market brief (demo) | MSI';
  const description =
    'Demo indexes and movers for the seeded tape. HTML email preview only. Not sent. Not a live market report.';
  return {
    title,
    description,
    canonicalPath: '/market-brief',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: title,
      description,
      url: canonicalUrl('/market-brief'),
    },
  };
}

export function jsonLdScriptBody(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function openGraph(meta: PublicMetaModel, origin: string = PUBLIC_SITE_ORIGIN): { property: string; content: string }[] {
  return [
    { property: 'og:title', content: meta.title },
    { property: 'og:description', content: meta.description },
    { property: 'og:url', content: canonicalUrl(meta.canonicalPath, origin) },
    { property: 'og:type', content: 'website' },
    { property: 'og:site_name', content: PUBLIC_SITE_NAME },
  ];
}
