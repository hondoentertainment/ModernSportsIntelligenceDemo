import { beforeEach, describe, expect, it, vi } from 'vitest';
import { store } from '../../lib/dal/syncStore';
import { WAITLIST_DEVICE_KEY, joinWaitlist, readDeviceWaitlist } from '../../lib/growth/waitlist';

describe('joinWaitlist', () => {
  beforeEach(() => {
    store.removeLocalOnly(WAITLIST_DEVICE_KEY);
  });

  it('rejects a bad address without calling the server', async () => {
    const fetchImpl = vi.fn();
    const result = await joinWaitlist('not-an-email', fetchImpl as unknown as typeof fetch);
    expect(result.ok).toBe(false);
    expect(result.emailed).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('keeps the address on the device when the API is missing', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('offline');
    });
    const result = await joinWaitlist('Fan@Example.com', fetchImpl as unknown as typeof fetch);
    expect(result).toMatchObject({ ok: true, stored: 'device', emailed: false });
    expect(result.message.toLowerCase()).toContain('does not send email');
    expect(readDeviceWaitlist().map((row) => row.email)).toEqual(['fan@example.com']);
  });

  it('does not keep a second copy when the server stored it', async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => ({ ok: true, stored: 'server', emailed: false }),
    }));
    const result = await joinWaitlist('fan@example.com', fetchImpl as unknown as typeof fetch);
    expect(result.stored).toBe('server');
    expect(result.emailed).toBe(false);
    expect(readDeviceWaitlist()).toEqual([]);
  });
});
