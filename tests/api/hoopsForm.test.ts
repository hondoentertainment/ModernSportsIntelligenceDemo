import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler from '../../api/market/hoopsForm';
vi.mock('../../api/lib/verifyServerApiAuth.js', () => ({
  isServerApiAuthConfigured: () => true, respondApiAuthMisconfigured: vi.fn(),
  verifyServerApiAuth: async (req: { headers?: Record<string, string> }) => !!req.headers?.authorization,
  getAuthenticatedSupabaseUserId: async (req: { headers?: Record<string, string> }) => req.headers?.authorization === 'pilot' ? 'pilot-id' : req.headers?.authorization === 'other' ? 'other-id' : null,
}));
vi.mock('../../api/lib/rateLimit.js', () => ({ checkRateLimit: () => ({ limited: false }) }));
function response() { const json = vi.fn(); return { json, status: vi.fn(() => ({ json })), setHeader: vi.fn() }; }
describe('Hoops Intel read-only preview connector', () => {
  beforeEach(() => {
    vi.stubEnv('MSI_HOOPS_INTEL_PILOT_ENABLED', 'true');
    vi.stubEnv('VERCEL_ENV', 'preview'); vi.stubEnv('VERCEL_GIT_COMMIT_REF', 'pilot');
    vi.stubEnv('MSI_HOOPS_INTEL_PILOT_BRANCH', 'pilot'); vi.stubEnv('MSI_HOOPS_INTEL_PILOT_USER_IDS', 'pilot-id');
    vi.stubGlobal('fetch', vi.fn());
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  it('fails closed in production, unapproved preview and unauthenticated / automation / unapproved sessions', async () => {
    for (const authorization of ['', 'automation', 'other']) {
      const res = response();
      await handler({ method: 'POST', body: { espnId: 12 }, headers: { authorization } }, res);
      expect(res.status).toHaveBeenCalledWith(authorization ? 403 : 401);
    }
    vi.stubEnv('VERCEL_ENV', 'production');
    const res = response(); await handler({ method: 'POST', headers: { authorization: 'pilot' }, body: { espnId: 12 } }, res);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'not_configured' }));
    expect(fetch).not.toHaveBeenCalled();
  });
  it('forwards only a validated numeric ID to the fixed source, without caller credentials', async () => {
    const fixture = { espnId: 12, seasonLabel: '2025-26', games: [] };
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify(fixture), { status: 200 }));
    const res = response();
    await handler({ method: 'POST', headers: { authorization: 'pilot' }, body: { espnId: 12 } }, res);
    expect(fetch).toHaveBeenCalledWith('https://hoopsintel.net/api/player-form?id=12', expect.objectContaining({ headers: { Accept: 'application/json' }, redirect: 'error' }));
    expect(res.json).toHaveBeenCalledWith({ status: 'ok', source: 'hoops-intel', form: fixture });
  });
  it('blocks malformed IDs and rejects mismatched upstream answers', async () => {
    const bad = response(); await handler({ method: 'POST', headers: { authorization: 'pilot' }, body: { espnId: 'https://example.invalid' } }, bad);
    expect(bad.status).toHaveBeenCalledWith(400); expect(fetch).not.toHaveBeenCalled();
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ espnId: 13, seasonLabel: null, games: [] }), { status: 200 }));
    const res = response(); await handler({ method: 'POST', headers: { authorization: 'pilot' }, body: { espnId: 12 } }, res);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'unavailable' }));
  });
});
