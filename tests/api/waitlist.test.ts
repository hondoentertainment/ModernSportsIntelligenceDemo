import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const { createServiceClient } = vi.hoisted(() => ({
  createServiceClient: vi.fn(),
}));

vi.mock('../../api/auth/supabaseServer', () => ({
  createServiceClient,
}));

vi.mock('../../api/lib/httpProduction', () => ({
  setApiCorsHeaders: vi.fn(),
}));

vi.mock('../../api/lib/logger', () => ({
  apiLogger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import handler from '../../api/waitlist';

function makeRes() {
  return {
    statusCode: 0,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    setHeader(name: string, value: string) {
      this.headers[name] = value;
    },
    status(code: number) {
      this.statusCode = code;
      return {
        json: (body: object) => {
          this.body = body;
        },
        end: () => undefined,
      };
    },
  };
}

describe('POST /api/waitlist', () => {
  beforeEach(() => {
    createServiceClient.mockReset();
    vi.stubEnv('RATE_LIMIT_DISABLED', '1');
  });

  it('stores a valid address when the table accepts the insert and never emails', async () => {
    const insert = vi.fn(async () => ({ error: null }));
    createServiceClient.mockReturnValue({ from: () => ({ insert }) });
    const res = makeRes();
    await handler({ method: 'POST', body: { email: 'Fan@Example.com', source: 'landing' } }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, stored: 'server', emailed: false });
    expect(insert).toHaveBeenCalledWith({ email: 'fan@example.com', source: 'landing' });
  });

  it('falls back when the table does not exist yet', async () => {
    const insert = vi.fn(async () => ({
      error: { code: 'PGRST205', message: 'Could not find the table waitlist_signups in the schema cache' },
    }));
    createServiceClient.mockReturnValue({ from: () => ({ insert }) });
    const res = makeRes();
    await handler({ method: 'POST', body: { email: 'fan@example.com' } }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, stored: 'device', emailed: false });
  });

  it('falls back when Supabase is not configured', async () => {
    createServiceClient.mockReturnValue(null);
    const res = makeRes();
    await handler({ method: 'POST', body: { email: 'fan@example.com' } }, res);
    expect(res.body).toEqual({ ok: true, stored: 'device', emailed: false });
  });

  it('rejects a bad address', async () => {
    const res = makeRes();
    await handler({ method: 'POST', body: { email: 'nope' } }, res);
    expect(res.statusCode).toBe(400);
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it('does not send mail from this route', () => {
    const source = readFileSync('api/waitlist.ts', 'utf8');
    expect(source).not.toMatch(/sendMail|nodemailer|resend|mailto:/i);
    const migration = readFileSync('supabase/migrations/00015_waitlist_signups.sql', 'utf8');
    expect(migration.toLowerCase()).toContain('enable row level security');
    expect(migration.toLowerCase()).toContain('file only');
  });
});
