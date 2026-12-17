/**
 * On-device product events. No network and no third-party tracker.
 * Each name is recorded once per browser.
 */
import { store } from '../dal/syncStore';

export const PRODUCT_EVENT_KEY = 'msi-product-events-v1';

export const PRODUCT_EVENT_NAMES = ['signup', 'first_scan', 'first_card_added'] as const;

export type ProductEventName = (typeof PRODUCT_EVENT_NAMES)[number];

interface ProductEventLog {
  counts: Partial<Record<ProductEventName, number>>;
}

function emptyLog(): ProductEventLog {
  return { counts: {} };
}

export function readProductEvents(): ProductEventLog {
  const raw = store.get<ProductEventLog>(PRODUCT_EVENT_KEY, emptyLog());
  if (!raw || typeof raw !== 'object' || !raw.counts || typeof raw.counts !== 'object') return emptyLog();
  return { counts: { ...raw.counts } };
}

/** Returns true the first time this device records the event. */
export function recordProductEvent(name: ProductEventName): boolean {
  const current = readProductEvents();
  if ((current.counts[name] ?? 0) > 0) return false;
  store.setLocalOnly(PRODUCT_EVENT_KEY, {
    counts: { ...current.counts, [name]: 1 },
  });
  return true;
}
