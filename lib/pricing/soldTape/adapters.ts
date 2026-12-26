/**
 * Comps source adapters.
 * The demo adapter reads the seeded tape. Licensed stubs return
 * `not_configured` and do not read keys or call the network.
 * Key checks live in `api/pricing/soldComps.ts` only.
 */
import type { SoldComp, SoldCompSource } from './schema.js';
import { DEMO_SOLD_COMPS } from './universe.js';

export interface AdapterResult {
  status: 'ok' | 'not_configured';
  source: SoldCompSource;
  comps: SoldComp[];
  message: string;
}

const EBAY_MESSAGE =
  'eBay Marketplace Insights is not configured. No request was sent. Sold comps stay on the demo tape.';
const CARD_HEDGE_MESSAGE =
  'Card Hedge is not configured. No request was sent. Sold comps stay on the demo tape.';

export function readDemoComps(cardId?: string): AdapterResult {
  const comps = cardId ? DEMO_SOLD_COMPS.filter((comp) => comp.cardId === cardId) : [...DEMO_SOLD_COMPS];
  return {
    status: 'ok',
    source: 'demo_synthetic',
    comps,
    message: 'Seeded demo_synthetic sold-comp tape. Not a live marketplace.',
  };
}

export function readEbayMarketplaceInsights(): AdapterResult {
  return {
    status: 'not_configured',
    source: 'ebay_marketplace_insights',
    comps: [],
    message: EBAY_MESSAGE,
  };
}

export function readCardHedge(): AdapterResult {
  return {
    status: 'not_configured',
    source: 'card_hedge',
    comps: [],
    message: CARD_HEDGE_MESSAGE,
  };
}

export function readComps(source: SoldCompSource, cardId?: string): AdapterResult {
  if (source === 'demo_synthetic') return readDemoComps(cardId);
  if (source === 'ebay_marketplace_insights') return readEbayMarketplaceInsights();
  return readCardHedge();
}

export class CompsSourceNotConfiguredError extends Error {
  readonly status = 'not_configured' as const;
  readonly source: SoldCompSource;

  constructor(source: SoldCompSource, message: string) {
    super(message);
    this.name = 'CompsSourceNotConfiguredError';
    this.source = source;
  }
}

export function readCompsOrThrow(source: SoldCompSource, cardId?: string): SoldComp[] {
  const result = readComps(source, cardId);
  if (result.status === 'not_configured') {
    throw new CompsSourceNotConfiguredError(result.source, result.message);
  }
  return result.comps;
}
