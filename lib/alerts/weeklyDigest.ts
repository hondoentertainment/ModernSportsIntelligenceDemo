/**
 * Weekly email digest rendered as HTML. The send path is a no-op unless a
 * server webhook is present AND a transport is injected. This module never
 * calls fetch and never sends mail on its own.
 */
import { store } from '../dal/syncStore';
import {
  getAlertPreferences,
  isWithinQuietHours,
  type AlertPreferences,
} from '../utils/alertPreferences';

export const DIGEST_OPT_IN_KEY = 'msi_weekly_digest_opt_in_v1';
export const DIGEST_WEBHOOK_ENV = 'MSI_WEEKLY_DIGEST_WEBHOOK';

export const WEEKLY_DIGEST_DISCLOSURE =
  'HTML preview of a weekly digest. Nothing is emailed unless a server webhook is configured outside this repo. This build does not send mail. Not a live Market Movers recap.';

export interface DigestSection {
  heading: string;
  lines: string[];
}

export type DigestSendStatus =
  'opted_out' | 'quiet_hours' | 'noop_no_keys' | 'noop_no_transport' | 'sent';

export interface DigestSendResult {
  status: DigestSendStatus;
  html: string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function readDigestOptIn(): boolean {
  return store.get<unknown>(DIGEST_OPT_IN_KEY, false) === true;
}

export function setDigestOptIn(optedIn: boolean): boolean {
  store.set(DIGEST_OPT_IN_KEY, optedIn);
  return optedIn;
}

export function renderWeeklyDigestHtml(input: {
  title: string;
  disclosure: string;
  sections: readonly DigestSection[];
}): string {
  const sections = input.sections
    .map(section => {
      const items = section.lines.map(line => `<li>${escapeHtml(line)}</li>`).join('');
      return `<h2>${escapeHtml(section.heading)}</h2><ul>${items}</ul>`;
    })
    .join('');
  return `<!DOCTYPE html><html><body style="font-family:sans-serif"><h1>${escapeHtml(input.title)}</h1><p>${escapeHtml(input.disclosure)}</p>${sections}</body></html>`;
}

export function readDigestWebhook(
  env: Record<string, string | undefined> = typeof process !== 'undefined' && process.env
    ? (process.env as Record<string, string | undefined>)
    : {}
): string | null {
  const raw = env[DIGEST_WEBHOOK_ENV];
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Gates a digest send. Default transport is absent, so a configured webhook
 * still does not leave the process. Tests must pass a fake transport — this
 * function does not open a network connection.
 */
export async function sendWeeklyDigest(input: {
  html: string;
  optedIn?: boolean;
  now?: Date;
  prefs?: AlertPreferences;
  env?: Record<string, string | undefined>;
  transport?: (payload: { url: string; html: string }) => Promise<void>;
}): Promise<DigestSendResult> {
  const html = input.html;
  const optedIn = input.optedIn ?? readDigestOptIn();
  if (!optedIn) return { status: 'opted_out', html };
  const now = input.now ?? new Date();
  const prefs = input.prefs ?? getAlertPreferences();
  if (isWithinQuietHours(now, prefs)) return { status: 'quiet_hours', html };
  const url = readDigestWebhook(input.env);
  if (!url) return { status: 'noop_no_keys', html };
  if (!input.transport) return { status: 'noop_no_transport', html };
  await input.transport({ url, html });
  return { status: 'sent', html };
}
