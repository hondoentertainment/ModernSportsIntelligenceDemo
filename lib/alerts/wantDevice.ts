/**
 * Device-only want-list keys. Imported from the DAL startup path so hydration
 * cannot copy a notification opt-in or a delivered-hit id onto another browser.
 */
import { store } from '../dal/syncStore';

export const WANT_NOTIFY_KEY = 'msi_want_notify_opt_in_v1';
export const WANT_DELIVERED_KEY = 'msi_want_delivered_v1';

export function pinWantDeviceKeys(): void {
  store.retainLocal(WANT_NOTIFY_KEY);
  store.retainLocal(WANT_DELIVERED_KEY);
}

pinWantDeviceKeys();
