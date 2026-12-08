import { afterEach, describe, expect, it, vi } from 'vitest';
import handler from '../../api/pricing/soldComps';

function makeRes() {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    setHeader(_name: string, _value: string) {},
    status(code: number) {
      res.statusCode = code;
      return {
        json(body: object) {
          res.body = body;
        },
      };
    },
  };
  return res;
}

afterEach(() => {
  delete process.env.CARD_HEDGE_API_KEY;
  delete process.env.EBAY_MARKETPLACE_INSIGHTS_KEY;
  vi.unstubAllGlobals();
});

describe('GET /api/pricing/soldComps', () => {
  it('returns the demo tape and refuses other methods', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const ok = makeRes();
    handler({ method: 'GET', query: { cardId: '11', source: 'demo' } }, ok);
    expect(ok.statusCode).toBe(200);
    const body = ok.body as { status: string; comps: { price: number }[]; source: string };
    expect(body.status).toBe('ok');
    expect(body.source).toBe('demo_synthetic');
    expect(body.comps.length).toBeGreaterThan(0);
    expect(fetchMock).not.toHaveBeenCalled();

    const denied = makeRes();
    handler({ method: 'POST' }, denied);
    expect(denied.statusCode).toBe(405);
  });

  it('returns not configured for Card Hedge without leaking the key', () => {
    process.env.CARD_HEDGE_API_KEY = 'super-secret-value';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const res = makeRes();
    handler({ method: 'GET', query: { source: 'card_hedge' } }, res);
    expect(res.statusCode).toBe(200);
    const body = res.body as { status: string; configured: boolean; comps: unknown[]; message: string };
    expect(body.status).toBe('not_configured');
    expect(body.configured).toBe(true);
    expect(body.comps).toEqual([]);
    expect(JSON.stringify(body)).not.toContain('super-secret-value');
    expect(body.message).toMatch(/no request was sent/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a query that is not in the schema', () => {
    const res = makeRes();
    handler({ method: 'GET', query: { source: 'ebay' } }, res);
    expect(res.statusCode).toBe(400);
  });
});
