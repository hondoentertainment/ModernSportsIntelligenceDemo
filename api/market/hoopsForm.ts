import { parseHoopsForm } from '../../lib/intake/hoopsForm.js';
import { setApiCorsHeaders } from '../lib/httpProduction.js';
import { checkRateLimit } from '../lib/rateLimit.js';
import { getAuthenticatedSupabaseUserId, isServerApiAuthConfigured, respondApiAuthMisconfigured, verifyServerApiAuth } from '../lib/verifyServerApiAuth.js';

type Request = { method?: string; body?: unknown; headers?: Record<string, string | string[] | undefined> };
type Response = { setHeader: (name: string, value: string) => void; status: (code: number) => { json: (body: object) => unknown; end?: () => void } };
/** Only the owner-authorized public Hoops Intel recent-form contract.
 * No fan information, session tokens or card identity are forwarded. */
export default async function handler(req: Request, res: Response) {
  setApiCorsHeaders(res);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end?.();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!isServerApiAuthConfigured()) return respondApiAuthMisconfigured(res);
  if (!(await verifyServerApiAuth(req))) return res.status(401).json({ error: 'Unauthorized' });
  const userId = await getAuthenticatedSupabaseUserId(req);
  if (!userId) return res.status(403).json({ error: 'A signed-in collector account is required.' });
  if (process.env.VERCEL_ENV !== 'preview' || process.env.MSI_HOOPS_INTEL_PILOT_ENABLED !== 'true' ||
      !process.env.MSI_HOOPS_INTEL_PILOT_BRANCH || process.env.VERCEL_GIT_COMMIT_REF !== process.env.MSI_HOOPS_INTEL_PILOT_BRANCH) {
    return res.status(200).json({ status: 'not_configured', message: 'Hoops Intel connector is not enabled for this preview.' });
  }
  const approved = (process.env.MSI_HOOPS_INTEL_PILOT_USER_IDS ?? '').split(',').map(value => value.trim()).filter(Boolean);
  if (!approved.includes(userId)) return res.status(403).json({ error: 'This account is not in the sports connector preview allowlist.' });
  const id = (req.body as { espnId?: unknown } | null)?.espnId;
  if (typeof id !== 'number' || !Number.isInteger(id) || id < 1 || id > 99_999_999) return res.status(400).json({ error: 'Provide a valid numeric ESPN athlete ID.' });
  const rate = checkRateLimit('hoops-form:' + userId, 6, 60_000);
  if (rate.limited) { res.setHeader('Retry-After', String(rate.retryAfterSec)); return res.status(429).json({ error: 'Request limit reached.' }); }
  try {
    const response = await fetch('https://hoopsintel.net/api/player-form?id=' + id, {
      headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return res.status(200).json({ status: 'unavailable', message: 'Hoops Intel recent form unavailable.' });
    const form = parseHoopsForm(await response.json(), id);
    if (!form) return res.status(200).json({ status: 'unavailable', message: 'Hoops Intel response failed validation.' });
    return res.status(200).json({ status: 'ok', source: 'hoops-intel', form });
  } catch { return res.status(200).json({ status: 'unavailable', message: 'Hoops Intel recent form request failed.' }); }
}
