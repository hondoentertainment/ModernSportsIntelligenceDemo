/**
 * Sold comps a collector looked up and typed in. They are stored on the card in
 * `salesData`, so the sold-comp consensus prices the book from them. Nothing
 * here calls a marketplace, and the app does not check the sales it is given.
 */
import type { CardInventory, MarketComp } from '../../types';
import { parseCsv } from '../collection/collectionCsv';
import { selectPreferredValuation } from './compConsensus';

export const COLLECTOR_ENTERED = 'collector';

export const MAX_COLLECTOR_COMPS = 100;
const MAX_PRICE = 100_000_000;
const EARLIEST_SALE = '1980-01-01';

export interface CollectorCompDraft {
  price: string;
  soldAt: string;
  venue: string;
  condition: string;
}

export type CollectorCompResult = { ok: true; comp: MarketComp } | { ok: false; error: string };

export interface CollectorCompImport {
  comps: MarketComp[];
  errors: string[];
  duplicates: number;
}

type CompCard = Pick<CardInventory, 'player' | 'year' | 'set'>;

export function isCollectorComp(comp: { metadata?: Record<string, unknown> }): boolean {
  return comp.metadata?.enteredBy === COLLECTOR_ENTERED;
}

export function collectorCompsFor(card: Pick<CardInventory, 'salesData'>): MarketComp[] {
  return (card.salesData ?? []).filter(isCollectorComp);
}

export function compVenue(comp: MarketComp): string {
  return typeof comp.metadata?.venue === 'string' ? comp.metadata.venue : '';
}

export function localDay(nowMs: number = Date.now()): string {
  const now = new Date(nowMs);
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function parsePrice(raw: string): number | null {
  const text = raw.trim().replace(/^\$\s*/, '');
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(text)) return null;
  const price = Number(text.replace(/,/g, ''));
  return price > 0 && price <= MAX_PRICE ? price : null;
}

/** Accepts 2026-12-01 or 12/1/2026. Returns null for a day that does not exist. */
function parseDay(raw: string): string | null {
  const text = raw.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  const parts = iso ? [iso[1], iso[2], iso[3]] : us ? [us[3], us[1], us[2]] : null;
  if (!parts) return null;
  const [year, month, day] = parts.map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

export function compKey(comp: MarketComp): string {
  return [comp.soldAt, comp.price.toFixed(2), compVenue(comp).toLowerCase(), comp.condition.toLowerCase()].join('|');
}

export function buildCollectorComp(
  card: CompCard,
  draft: CollectorCompDraft,
  nowMs: number = Date.now(),
): CollectorCompResult {
  const price = parsePrice(draft.price);
  if (price === null) return { ok: false, error: 'Enter the sale price as a dollar amount above zero.' };
  const soldAt = parseDay(draft.soldAt);
  if (!soldAt) return { ok: false, error: 'Enter the sale date as YYYY-MM-DD or MM/DD/YYYY.' };
  if (soldAt > localDay(nowMs)) return { ok: false, error: 'The sale date is in the future.' };
  if (soldAt < EARLIEST_SALE) return { ok: false, error: 'The sale date is too old to use.' };
  return {
    ok: true,
    comp: {
      title: `${card.year} ${card.set} ${card.player}`.trim(),
      price,
      currency: 'USD',
      condition: draft.condition.trim().slice(0, 40),
      soldAt,
      metadata: { enteredBy: COLLECTOR_ENTERED, venue: draft.venue.trim().slice(0, 60) },
    },
  };
}

const HEADER: Record<string, keyof CollectorCompDraft> = {
  date: 'soldAt',
  'sale date': 'soldAt',
  'sold date': 'soldAt',
  'date sold': 'soldAt',
  sold: 'soldAt',
  price: 'price',
  'sale price': 'price',
  'sold price': 'price',
  amount: 'price',
  venue: 'venue',
  source: 'venue',
  marketplace: 'venue',
  platform: 'venue',
  condition: 'condition',
  grade: 'condition',
};

const DEFAULT_ORDER: (keyof CollectorCompDraft)[] = ['soldAt', 'price', 'venue', 'condition'];

/** Pasted rows: date, price, venue, grade. A header row may put them in any order. */
export function parseCollectorComps(
  card: CompCard,
  text: string,
  options: { existing?: readonly MarketComp[]; defaultCondition?: string; nowMs?: number } = {},
): CollectorCompImport {
  // Rows copied out of a spreadsheet are separated by tabs.
  const rows = text.includes('\t')
    ? text.split(/\r?\n/).filter((line) => line.trim()).map((line) => line.split('\t'))
    : parseCsv(text);
  const result: CollectorCompImport = { comps: [], errors: [], duplicates: 0 };
  const headerKeys = (rows[0] ?? []).map((cell) => HEADER[cell.trim().toLowerCase()]);
  const hasHeader = headerKeys.includes('soldAt') && headerKeys.includes('price');
  const order = hasHeader ? headerKeys : DEFAULT_ORDER;
  const seen = new Set((options.existing ?? []).map(compKey));

  rows.forEach((cells, index) => {
    if (hasHeader && index === 0) return;
    if (cells.every((cell) => !cell.trim())) return;
    const draft: CollectorCompDraft = { price: '', soldAt: '', venue: '', condition: '' };
    order.forEach((key, column) => {
      if (key) draft[key] = cells[column] ?? '';
    });
    if (!draft.condition.trim()) draft.condition = options.defaultCondition ?? '';
    const built = buildCollectorComp(card, draft, options.nowMs);
    if (!built.ok) {
      result.errors.push(`Row ${index + 1}: ${built.error}`);
      return;
    }
    const key = compKey(built.comp);
    if (seen.has(key)) {
      result.duplicates += 1;
      return;
    }
    seen.add(key);
    result.comps.push(built.comp);
  });
  return result;
}

/**
 * The card update that stores these sales. Entered sales replace sample or AI
 * sales on the card, so one mark never mixes the two.
 */
export function collectorCompsPatch(comps: readonly MarketComp[], nowMs: number = Date.now()): Partial<CardInventory> {
  const salesData = [...comps].sort((a, b) => b.soldAt.localeCompare(a.soldAt));
  const stamp = new Date(nowMs).toISOString();
  if (salesData.length === 0) {
    // The last mark stays as a stored number, no longer backed by sales.
    return { salesData: [], valuationSource: 'fallback', valuationConfidence: 0, pricingRationale: '' };
  }
  const preferred = selectPreferredValuation({ salesData, nowMs });
  return {
    salesData,
    currentValue: preferred.value,
    valuationSource: 'historical-comps',
    valuationTimestamp: stamp,
    lastValuationDate: stamp,
    valuationConfidence: preferred.confidence,
    pricingRationale: preferred.rationale,
  };
}
