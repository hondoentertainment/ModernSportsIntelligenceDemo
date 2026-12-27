import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler from '../../api/pricing/cardHedgeReview';

vi.mock('../../api/lib/verifyServerApiAuth.js', () => ({
  isServerApiAuthConfigured: () => true,
  respondApiAuthMisconfigured: vi.fn(),
  verifyServerApiAuth: async (req: { headers?: Record<string, string> }) => ['Bearer test-pilot', 'Bearer other-account', 'Bearer automation'].includes(req.headers?.authorization ?? ''),
  getAuthenticatedSupabaseUserId: async (req: { headers?: Record<string, string> }) => req.headers?.authorization === 'Bearer test-pilot' ? '12da70d1-3a12-4e21-8bc2-1e1234567890' : req.headers?.authorization === 'Bearer other-account' ? '24da70d1-3a12-4e21-8bc2-1e1234567890' : null,
}));
vi.mock('../../api/lib/rateLimit.js', () => ({
  checkRateLimit: () => ({ limited: false }),
  clientKeyFromRequest: () => 'test',
}));
const body = {
  player: 'Aaron Judge', year: 2022, manufacturer: 'Topps', set: 'Chrome', parallel: 'Refractor',
  cardNumber: '99', sport: 'Baseball', league: 'MLB', gradingCompany: 'PSA', grade: '10',
};
function response() {
  const json = vi.fn();
  const status = vi.fn(() => ({ json }));
  return { setHeader: vi.fn(), status, json };
}
describe('licensed sales pilot', () => {
  beforeEach(() => {
    vi.stubEnv('MSI_CARD_HEDGE_LICENSED_PILOT', 'false');
    vi.stubEnv('VERCEL_ENV', 'preview');
    vi.stubEnv('VERCEL_GIT_COMMIT_REF', 'pilot-preview');
    vi.stubEnv('MSI_CARD_HEDGE_PILOT_BRANCH', 'pilot-preview');
    vi.stubEnv('MSI_CARD_HEDGE_PILOT_USER_IDS', '12da70d1-3a12-4e21-8bc2-1e1234567890');
    vi.stubEnv('CARD_HEDGE_API_KEY', 'test-only');
    vi.stubGlobal('fetch', vi.fn());
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  it('does not call a provider without authentication or enabled pilot', async () => {
    const unauthenticated = response();
    await handler({ method: 'POST', body }, unauthenticated);
    expect(unauthenticated.status).toHaveBeenCalledWith(401);
    const disabled = response();
    await handler({ method: 'POST', body, headers: { authorization: 'Bearer test-pilot' } }, disabled);
    expect(disabled.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'not_configured', sales: [], medianUsd: null }));
    expect(fetch).not.toHaveBeenCalled();
  });
  it('blocks the provider even with a key and pilot flag in Vercel production', async () => {
    vi.stubEnv('MSI_CARD_HEDGE_LICENSED_PILOT', 'true');
    vi.stubEnv('VERCEL_ENV', 'production');
    const res = response();
    await handler({ method: 'POST', body, headers: { authorization: 'Bearer test-pilot' } }, res);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'not_configured' }));
    expect(fetch).not.toHaveBeenCalled();
  });
  it('blocks commercial requests from unapproved preview branches', async () => {
    vi.stubEnv('MSI_CARD_HEDGE_LICENSED_PILOT', 'true');
    vi.stubEnv('VERCEL_GIT_COMMIT_REF', 'different-preview');
    const res = response();
    await handler({ method: 'POST', body, headers: { authorization: 'Bearer test-pilot' } }, res);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'not_configured' }));
    expect(fetch).not.toHaveBeenCalled();
  });
  it('blocks accounts outside the explicit pilot allowlist and shared automation credentials', async () => {
    vi.stubEnv('MSI_CARD_HEDGE_LICENSED_PILOT', 'true');
    for (const authorization of ['Bearer other-account', 'Bearer automation']) {
      const res = response();
      await handler({ method: 'POST', body, headers: { authorization } }, res);
      expect(res.status).toHaveBeenCalledWith(403);
    }
    expect(fetch).not.toHaveBeenCalled();
  });
  it('fails closed when the allowlist is absent', async () => {
    vi.stubEnv('MSI_CARD_HEDGE_LICENSED_PILOT', 'true');
    vi.stubEnv('MSI_CARD_HEDGE_PILOT_USER_IDS', '');
    const res = response();
    await handler({ method: 'POST', body, headers: { authorization: 'Bearer test-pilot' } }, res);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('rejects incomplete identity before provider lookup', async () => {
    vi.stubEnv('MSI_CARD_HEDGE_LICENSED_PILOT', 'true');
    const res = response();
    await handler({ method: 'POST', body: { ...body, parallel: 'Unknown' }, headers: { authorization: 'Bearer test-pilot' } }, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('never substitutes a demo mark when the enabled provider fails', async () => {
    vi.stubEnv('MSI_CARD_HEDGE_LICENSED_PILOT', 'true');
    vi.mocked(fetch).mockResolvedValue(new Response('', { status: 503 }));
    const res = response();
    await handler({ method: 'POST', body, headers: { authorization: 'Bearer test-pilot' } }, res);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'unavailable', medianUsd: null, sales: [] }));
  });
});
