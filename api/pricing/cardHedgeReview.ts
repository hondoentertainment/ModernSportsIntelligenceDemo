import { cardIdentitySchema, exactVariantKey, gradeLabel } from '../../lib/intake/cardIdentity.js';
import { emptySales, reviewedCardQuery, reviewProviderSales } from '../../lib/pricing/reviewedSales.js';
import { isLicensedCardHedgePilotUser, licensedCardHedgeKey } from './soldComps.js';
import { setApiCorsHeaders } from '../lib/httpProduction.js';
import { checkRateLimit } from '../lib/rateLimit.js';
import { getAuthenticatedSupabaseUserId, isServerApiAuthConfigured, respondApiAuthMisconfigured, verifyServerApiAuth } from '../lib/verifyServerApiAuth.js';

type Request = { method?: string; body?: unknown; headers?: Record<string, string | string[] | undefined>; socket?: { remoteAddress?: string | null } };
type Response = { setHeader: (name: string, value: string) => void; status: (code: number) => { json: (body: object) => unknown; end?: () => void } };

/** Licensed provider pilot. No public, demo, or background requests; no secret in the client. */
export default async function handler(req: Request, res: Response) {
  setApiCorsHeaders(res);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end?.();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!isServerApiAuthConfigured()) return respondApiAuthMisconfigured(res);
  if (!(await verifyServerApiAuth(req))) return res.status(401).json({ error: 'Unauthorized' });
  const parsed = cardIdentitySchema.safeParse(req.body);
  if (!parsed.success || !exactVariantKey(parsed.data)) {
    return res.status(400).json({ error: 'Provide a complete reviewed card identity, including exact variant and grade.' });
  }
  const key = licensedCardHedgeKey();
  if (!key) {
    return res.status(200).json(emptySales('not_configured', 'Card Hedge commercial pilot is not enabled in this preview environment. No request was sent.'));
  }
  const userId = await getAuthenticatedSupabaseUserId(req);
  if (!userId || !isLicensedCardHedgePilotUser(userId)) {
    return res.status(403).json({ error: 'This account is not enrolled in the licensed preview pilot.' });
  }
  // Per verified account (not a caller-controlled IP header). Provider quota
  // must also enforce a hard spending limit before the flag is enabled.
  const rate = checkRateLimit(`card-hedge-review:${userId}`, 6, 60_000);
  if (rate.limited) {
    res.setHeader('Retry-After', String(rate.retryAfterSec));
    return res.status(429).json({ error: 'Sales lookup rate limit; try again later.' });
  }
  try {
    // Official Card Hedge keyed API: sales-by-search requires commercial access.
    // https://api.cardhedger.com/openapi.json
    const response = await fetch('https://api.cardhedger.com/v1/cards/sales-by-search', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
      headers: { 'Content-Type': 'application/json', 'X-API-Key': key },
      body: JSON.stringify({ query: reviewedCardQuery(parsed.data), grade: gradeLabel(parsed.data), category: parsed.data.sport, last_n: 20 }),
    });
    if (!response.ok) return res.status(200).json(emptySales('unavailable', 'Licensed source is unavailable or access was refused. No demo substitute.'));
    return res.status(200).json(reviewProviderSales(parsed.data, await response.json()));
  } catch {
    // Do not echo provider response bodies, URLs, headers, or credentials.
    return res.status(200).json(emptySales('unavailable', 'Provider lookup timed out or failed. No demo substitute.'));
  }
}
