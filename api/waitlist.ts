/**
 * Public waitlist capture. Inserts through the service role when the table
 * exists. Does not send email. The migration is file-only until an owner applies it.
 */
import { z } from 'zod';
import { createServiceClient } from './auth/supabaseServer.js';
import { setApiCorsHeaders } from './lib/httpProduction.js';
import { apiLogger } from './lib/logger.js';
import { checkRateLimit, clientKeyFromRequest, rateLimitDisabled } from './lib/rateLimit.js';

const WaitlistSchema = z
  .object({
    email: z.string().trim().email().max(254),
    source: z.literal('landing').optional(),
  })
  .strict();

type ApiRequest = {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string | null };
};

type ApiResponse = {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => { json: (body: object) => unknown; end?: () => void };
};

function readBody(body: unknown): unknown {
  if (typeof body === 'string') {
    try {
      return JSON.parse(body) as unknown;
    } catch {
      return {};
    }
  }
  return body ?? {};
}

function device(res: ApiResponse) {
  return res.status(200).json({ ok: true, stored: 'device', emailed: false });
}

function missingTable(code: string | undefined, message: string): boolean {
  const text = message.toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    text.includes('does not exist') ||
    text.includes('schema cache') ||
    text.includes('could not find the table')
  );
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  setApiCorsHeaders(res, { allowMethods: 'POST, OPTIONS' });

  if (req.method === 'OPTIONS') {
    const done = res.status(204);
    done.end?.();
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' });
  }

  if (!rateLimitDisabled()) {
    const key = `waitlist:${clientKeyFromRequest(req)}`;
    const limit = checkRateLimit(key, 10, 60_000);
    if (limit.limited) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      return res.status(429).json({
        error: 'Too many requests',
        code: 'RATE_LIMITED',
        retryAfterSec: limit.retryAfterSec,
      });
    }
  }

  const parsed = WaitlistSchema.safeParse(readBody(req.body));
  if (!parsed.success) {
    return res.status(400).json({ error: 'Enter a valid email address.', code: 'VALIDATION' });
  }

  const email = parsed.data.email.toLowerCase();
  const supabase = createServiceClient();
  if (!supabase) return device(res);

  const { error } = await supabase.from('waitlist_signups').insert({ email, source: 'landing' });
  if (!error || error.code === '23505') {
    return res.status(200).json({ ok: true, stored: 'server', emailed: false });
  }

  if (!missingTable(error.code, error.message)) {
    apiLogger.warn('waitlist insert failed', { code: error.code ?? 'unknown' });
  }
  return device(res);
}
