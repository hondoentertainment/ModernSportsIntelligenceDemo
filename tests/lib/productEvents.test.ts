import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { store } from '../../lib/dal/syncStore';
import { PRODUCT_EVENT_KEY, readProductEvents, recordProductEvent } from '../../lib/growth/productEvents';

describe('product events', () => {
  beforeEach(() => {
    store.removeLocalOnly(PRODUCT_EVENT_KEY);
  });

  it('records signup, first scan, and first card once per device', () => {
    expect(recordProductEvent('signup')).toBe(true);
    expect(recordProductEvent('signup')).toBe(false);
    expect(recordProductEvent('first_scan')).toBe(true);
    expect(recordProductEvent('first_scan')).toBe(false);
    expect(recordProductEvent('first_card_added')).toBe(true);
    expect(readProductEvents().counts).toEqual({
      signup: 1,
      first_scan: 1,
      first_card_added: 1,
    });
    expect(localStorage.getItem(PRODUCT_EVENT_KEY)).toContain('signup');
  });

  it('does not call a third-party tracker', () => {
    const source = readFileSync('lib/growth/productEvents.ts', 'utf8');
    expect(source).not.toMatch(/fetch\s*\(/);
    expect(source).not.toMatch(/gtag|plausible|segment|posthog|mixpanel/i);
  });
});
