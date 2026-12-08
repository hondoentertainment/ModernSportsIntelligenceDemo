/**
 * Landing waitlist. The server stores the address when the table exists.
 * Until then the same address stays on this device. Nothing is emailed.
 */
import { store } from '../dal/syncStore';

export const WAITLIST_DEVICE_KEY = 'msi-waitlist-device-v1';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface DeviceWaitlistEntry {
  email: string;
  at: string;
}

export interface WaitlistResult {
  ok: boolean;
  stored: 'server' | 'device' | 'none';
  emailed: false;
  message: string;
}

interface WaitlistResponse {
  ok?: boolean;
  stored?: string;
  emailed?: boolean;
  error?: string;
}

export function normalizeWaitlistEmail(value: string): string | null {
  const email = value.trim().toLowerCase();
  if (email.length < 3 || email.length > 254 || !EMAIL_RE.test(email)) return null;
  return email;
}

export function readDeviceWaitlist(): DeviceWaitlistEntry[] {
  const raw = store.get<DeviceWaitlistEntry[]>(WAITLIST_DEVICE_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter((row) => row && typeof row.email === 'string' && typeof row.at === 'string');
}

export function rememberWaitlistOnDevice(email: string, at: string = new Date().toISOString()): void {
  const rows = readDeviceWaitlist().filter((row) => row.email !== email);
  rows.push({ email, at });
  store.setLocalOnly(WAITLIST_DEVICE_KEY, rows.slice(-20));
}

export async function joinWaitlist(rawEmail: string, fetchImpl: typeof fetch = fetch): Promise<WaitlistResult> {
  const email = normalizeWaitlistEmail(rawEmail);
  if (!email) {
    return {
      ok: false,
      stored: 'none',
      emailed: false,
      message: 'Enter a valid email address.',
    };
  }

  try {
    const response = await fetchImpl('/api/waitlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, source: 'landing' }),
    });
    const body = (await response.json().catch(() => ({}))) as WaitlistResponse;
    if (response.ok && body.emailed !== true && (body.stored === 'server' || body.stored === 'device')) {
      if (body.stored === 'device') rememberWaitlistOnDevice(email);
      const message =
        body.stored === 'server'
          ? 'You are on the list. This demo does not send email.'
          : 'Saved on this device. This demo does not send email.';
      return { ok: true, stored: body.stored, emailed: false, message };
    }
  } catch {
    // Preview and offline builds have no API. The address stays on the device.
  }

  rememberWaitlistOnDevice(email);
  return {
    ok: true,
    stored: 'device',
    emailed: false,
    message: 'Saved on this device. This demo does not send email.',
  };
}
