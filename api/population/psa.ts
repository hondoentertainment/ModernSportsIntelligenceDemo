/**
 * GET /api/population/psa
 * Demo population is returned in-process. PSA returns not configured.
 * This file is the only population route that may read PSA_API_KEY.
 * It does not send the key anywhere and does not call the network.
 */
import { z } from 'zod';
import { clientKeyFromRequest, checkRateLimit, rateLimitDisabled } from '../lib/rateLimit.js';
import { readPopulation } from '../../lib/population/psaPopulation.js';

const PSA_ENV = 'PSA_API_KEY';

const querySchema = z
  .object({
    cardId: z.string().min(1).max(80),
    grade: z.string().min(1).max(24).optional(),
    source: z.enum(['demo', 'demo_synthetic', 'psa']).optional(),
  })
  .strict();

const reportSchema = z
  .object({
    status: z.enum(['ok', 'not_configured']),
    source: z.enum(['demo_synthetic', 'psa']),
    cardId: z.string(),
    configured: z.boolean(),
    popAtGrade: z.number().int().nonnegative().nullable(),
    popHigher: z.number().int().nonnegative().nullable(),
    totalPop: z.number().int().nonnegative().nullable(),
    gemRate: z.number().nonnegative().nullable(),
    gradeLabel: z.string().nullable(),
    message: z.string(),
  })
  .strict();

type QueryValue = string | string[] | undefined;

type ApiRequest = {
  method?: string;
  query?: Record<string, QueryValue>;
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string | null };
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

  if (!rateLimitDisabled()) {
    const limit = checkRateLimit(`psa-pop:${clientKeyFromRequest(req)}`, 60, 60_000);
    if (limit.limited) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      return res.status(429).json({ error: 'Too many requests' });
    }
  }

  const parsed = querySchema.safeParse({
    cardId: one(req.query?.cardId),
    ...(one(req.query?.grade) !== undefined ? { grade: one(req.query?.grade) } : {}),
    ...(one(req.query?.source) !== undefined ? { source: one(req.query?.source) } : {}),
  });
  if (!parsed.success) return res.status(400).json({ error: 'Invalid query' });

  const source = parsed.data.source ?? 'demo';
  if (source === 'psa') {
    const configured = envSet(PSA_ENV);
    const stub = readPopulation({ cardId: parsed.data.cardId, source: 'psa' });
    const message = configured
      ? `${PSA_ENV} is set on the server, but this build does not call PSA. No request was sent.`
      : stub.message;
    const body = reportSchema.parse({ ...stub, configured, message });
    return res.status(200).json(body);
  }

  const report = readPopulation({
    cardId: parsed.data.cardId,
    grade: parsed.data.grade,
    source: 'demo',
  });
  return res.status(200).json(reportSchema.parse(report));
}
