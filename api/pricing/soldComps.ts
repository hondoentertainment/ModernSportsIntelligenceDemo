/**
 * GET /api/pricing/sold-comps
 * Demo tape is returned in-process. Licensed sources return `not_configured`.
 * This file is the only place that may read comps-source keys. It does not
 * send them anywhere and does not call the network.
 */
import { z } from 'zod';
import { readCardHedge, readDemoComps, readEbayMarketplaceInsights } from '../../lib/pricing/soldTape/adapters.js';
import { soldCompSchema } from '../../lib/pricing/soldTape/schema.js';

const SOURCE_ENV = {
  ebay_marketplace_insights: 'EBAY_MARKETPLACE_INSIGHTS_KEY',
  card_hedge: 'CARD_HEDGE_API_KEY',
} as const;

const querySchema = z
  .object({
    source: z.enum(['demo', 'demo_synthetic', 'ebay_marketplace_insights', 'card_hedge']).optional(),
    cardId: z.string().min(1).max(80).optional(),
  })
  .strict();

type QueryValue = string | string[] | undefined;

type ApiRequest = {
  method?: string;
  query?: Record<string, QueryValue>;
};

type ApiResponse = {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => { json: (body: object) => unknown };
};

function one(value: QueryValue): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

function envSet(name: string): boolean {
  const value = process.env[name];
  return typeof value === 'string' && value.trim().length > 0;
}

export default function handler(req: ApiRequest, res: ApiResponse): unknown {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', 'GET, OPTIONS');
    return res.status(204).json({ ok: true });
  }
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const parsed = querySchema.safeParse({
    ...(one(req.query?.source) !== undefined ? { source: one(req.query?.source) } : {}),
    ...(one(req.query?.cardId) !== undefined ? { cardId: one(req.query?.cardId) } : {}),
  });
  if (!parsed.success) return res.status(400).json({ error: 'Invalid query' });

  const source = parsed.data.source ?? 'demo';
  if (source === 'demo' || source === 'demo_synthetic') {
    const tape = readDemoComps(parsed.data.cardId);
    const comps = z.array(soldCompSchema).parse(tape.comps);
    return res.status(200).json({
      status: tape.status,
      source: tape.source,
      comps,
      message: tape.message,
      configured: true,
    });
  }

  const stub = source === 'ebay_marketplace_insights' ? readEbayMarketplaceInsights() : readCardHedge();
  const envName = SOURCE_ENV[source];
  const configured = envSet(envName);
  const message = configured
    ? `${envName} is set on the server, but this build does not call that source. No request was sent.`
    : stub.message;
  return res.status(200).json({
    status: 'not_configured',
    source: stub.source,
    comps: [],
    message,
    configured,
  });
}
