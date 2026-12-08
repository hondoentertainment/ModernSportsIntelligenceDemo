import { afterEach, describe, expect, it, vi } from 'vitest';
import handler from '../../api/population/psa';

function makeRes() {
  const res = {
    statusCode: 0,
    headers: {} as Record<string, string>,
    body: undefined as unknown,
    setHeader(name: string, value: string) {
      res.headers[name] = value;
    },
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
  delete process.env.PSA_API_KEY;
  delete process.env.RATE_LIMIT_DISABLED;
  vi.unstubAllGlobals();
});

describe('GET /api/population/psa', () => {
  it('returns demo population and does not call the network', () => {
    process.env.RATE_LIMIT_DISABLED = '1';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const res = makeRes();
    handler({ method: 'GET', query: { cardId: '11', grade: 'PSA 9', source: 'demo' } }, res);
    expect(res.statusCode).toBe(200);
    const body = res.body as { status: string; source: string; popAtGrade: number; message: string };
    expect(body.status).toBe('ok');
    expect(body.source).toBe('demo_synthetic');
    expect(body.popAtGrade).toBeGreaterThan(0);
    expect(body.message.toLowerCase()).toContain('no request was sent');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns not configured without a key and still does not call PSA when a key is set', () => {
    process.env.RATE_LIMIT_DISABLED = '1';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const missing = makeRes();
    handler({ method: 'GET', query: { cardId: '11', source: 'psa' } }, missing);
    expect(missing.statusCode).toBe(200);
    const missingBody = missing.body as { status: string; configured: boolean; message: string };
    expect(missingBody.status).toBe('not_configured');
    expect(missingBody.configured).toBe(false);
    expect(missingBody.message.toLowerCase()).toContain('not configured');

    process.env.PSA_API_KEY = 'super-secret-psa-key';
    const set = makeRes();
    handler({ method: 'GET', query: { cardId: '11', source: 'psa' } }, set);
    const setBody = set.body as { status: string; configured: boolean; message: string; totalPop: null };
    expect(setBody.status).toBe('not_configured');
    expect(setBody.configured).toBe(true);
    expect(setBody.totalPop).toBeNull();
    expect(setBody.message.toLowerCase()).toContain('no request was sent');
    expect(JSON.stringify(setBody)).not.toContain('super-secret-psa-key');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a bad query and a non-GET method', () => {
    process.env.RATE_LIMIT_DISABLED = '1';
    const bad = makeRes();
    handler({ method: 'GET', query: { cardId: '11', source: 'ebay' } }, bad);
    expect(bad.statusCode).toBe(400);

    const denied = makeRes();
    handler({ method: 'POST', query: { cardId: '11' } }, denied);
    expect(denied.statusCode).toBe(405);
  });
});
