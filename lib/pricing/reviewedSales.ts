import { z } from 'zod';
import { exactVariantKey, gradeLabel, normalizeIdentity, normalizedNumber, type CardIdentity } from '../intake/cardIdentity.js';

export interface ReviewedSale {
  id: string;
  title: string;
  soldAt: string;
  priceUsd: number;
  venue: string;
  evidenceUrl: string;
}

export interface ReviewedSalesResult {
  status: 'ok' | 'insufficient' | 'identity_unconfirmed' | 'not_configured' | 'unavailable';
  source: 'card_hedge';
  cardId?: string;
  message: string;
  sales: ReviewedSale[];
  excluded: number;
  coverageComplete: boolean;
  medianUsd: number | null;
  anomalies: string[];
}

export function emptySales(status: ReviewedSalesResult['status'], message: string): ReviewedSalesResult {
  return { status, source: 'card_hedge', message, sales: [], excluded: 0, coverageComplete: false, medianUsd: null, anomalies: [] };
}

const providerSchema = z.object({
  header: z.object({
    source: z.string().optional(),
    card_match_status: z.string().optional(),
    card: z.object({
      card_id: z.string().min(1).max(100),
      player: z.string().nullable().optional(),
      set: z.string().nullable().optional(),
      number: z.string().nullable().optional(),
      variant: z.string().nullable().optional(),
      category: z.string().nullable().optional(),
    }).nullable().optional(),
  }).optional(),
  results: z.object({ complete: z.boolean().optional(), coverage_complete: z.boolean().optional() }).optional(),
  sales: z.array(z.unknown()).max(100),
});

const saleSchema = z.object({
  id: z.string().min(1).max(150),
  title: z.string().min(1).max(500),
  sale_date: z.string().max(50),
  price: z.number().positive().finite().max(10_000_000),
  currency: z.string().max(8).nullable().optional(),
  grade: z.string().max(40),
  price_source: z.string().min(1).max(80),
  sale_url: z.string().max(1500),
  card_id: z.string().max(100),
  match_method: z.string().max(40),
});

function httpsEvidence(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

function splitSet(identity: CardIdentity, value: string): string {
  const tokens = normalizeIdentity(value).split(' ');
  const prefix = [String(identity.year), ...normalizeIdentity(identity.manufacturer).split(' ')];
  if (prefix.every((token, index) => tokens[index] === token)) tokens.splice(0, prefix.length);
  if (tokens[tokens.length - 1] === normalizeIdentity(identity.sport)) tokens.pop();
  return tokens.join(' ');
}

export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/** Flag unusual prints, never silently substitute a different card or grade. */
export function saleAnomalies(sales: readonly ReviewedSale[]): string[] {
  if (sales.length < 5) return [];
  const center = median(sales.map(sale => sale.priceUsd))!;
  const mad = median(sales.map(sale => Math.abs(sale.priceUsd - center)))!;
  // A zero MAD can occur in a stable market; require an economically large gap.
  const threshold = Math.max(3 * 1.4826 * mad, center * 0.5);
  return sales.filter(sale => Math.abs(sale.priceUsd - center) > threshold).map(sale => sale.id);
}

export function reviewedCardQuery(identity: CardIdentity): string {
  return `${identity.year} ${identity.manufacturer} ${identity.set} ${identity.player} #${identity.cardNumber.replace(/^#/, '')} ${identity.parallel}`;
}

export function reviewProviderSales(identity: CardIdentity, payload: unknown, nowMs = Date.now()): ReviewedSalesResult {
  if (!exactVariantKey(identity)) return emptySales('identity_unconfirmed', 'Review all exact variant fields before requesting sales.');
  const parsed = providerSchema.safeParse(payload);
  if (!parsed.success) return emptySales('unavailable', 'The provider response could not be validated.');
  const { header, sales, results } = parsed.data;
  const card = header?.card;
  const providerSet = card?.set ?? '';
  const prefix = normalizeIdentity(`${identity.year} ${identity.manufacturer}`) + ' ';
  if (header?.source !== 'curated_card' || header.card_match_status !== 'matched' || !card ||
      normalizeIdentity(card.player) !== normalizeIdentity(identity.player) ||
      normalizedNumber(card.number) !== normalizedNumber(identity.cardNumber) ||
      normalizeIdentity(card.variant) !== normalizeIdentity(identity.parallel) ||
      normalizeIdentity(card.category) !== normalizeIdentity(identity.sport) ||
      !normalizeIdentity(providerSet).startsWith(prefix) ||
      splitSet(identity, providerSet) !== splitSet(identity, identity.set)) {
    return emptySales('identity_unconfirmed', 'Provider identity was not an exact match. No sales or estimate shown.');
  }
  const seenIds = new Set<string>();
  const seenUrls = new Set<string>();
  const accepted: ReviewedSale[] = [];
  // Collect recent distinct sold records with source links and exact grade/card-ID.
  for (const raw of sales) {
    const sale = saleSchema.safeParse(raw);
    if (!sale.success) continue;
    const row = sale.data;
    const date = Date.parse(row.sale_date);
    if (row.card_id !== card.card_id || row.match_method !== 'curated_id' ||
        (row.currency != null && normalizeIdentity(row.currency) !== 'usd') ||
        normalizeIdentity(row.grade) !== normalizeIdentity(gradeLabel(identity)) ||
        !Number.isFinite(date) || date > nowMs || nowMs - date > 90 * 86400000 ||
        !httpsEvidence(row.sale_url) || seenIds.has(row.id) || seenUrls.has(row.sale_url)) continue;
    seenIds.add(row.id);
    seenUrls.add(row.sale_url);
    accepted.push({ id: row.id, title: row.title, soldAt: row.sale_date, priceUsd: row.price, venue: row.price_source, evidenceUrl: row.sale_url });
  }
  accepted.sort((a, b) => Date.parse(b.soldAt) - Date.parse(a.soldAt));
  const anomalies = saleAnomalies(accepted);
  const used = accepted.filter(sale => !anomalies.includes(sale.id));
  const coverageComplete = results?.coverage_complete === true || (results?.coverage_complete == null && results?.complete === true);
  const mark = used.length >= 3 ? median(used.map(sale => sale.priceUsd)) : null;
  return {
    status: mark == null ? 'insufficient' : 'ok',
    source: 'card_hedge', cardId: card.card_id, sales: accepted, excluded: sales.length - accepted.length,
    coverageComplete, medianUsd: mark, anomalies,
    message: mark == null ? 'Fewer than three distinct recent exact-grade sales after review. No estimate.'
      : 'Median of recent provider-matched sales, excluding flagged price outliers. Review sale links; not an independently verified valuation.',
  };
}
