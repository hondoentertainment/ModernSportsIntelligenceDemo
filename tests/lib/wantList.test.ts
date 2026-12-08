import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IN_APP_ALERTS_KEY, setAlertPreferences } from '../../lib/utils/alertPreferences';
import { store } from '../../lib/dal/syncStore';
import {
  WANT_LIST_KEY,
  addWant,
  enableWantNotifications,
  evaluateWantList,
  readWantNotifyOptIn,
  recordWantHits,
  removeWant,
} from '../../lib/alerts/wantList';
import type { Alert } from '../../types';

const NOW = Date.parse('2026-12-01T00:00:00.000Z');

describe('want list alerts', () => {
  beforeEach(() => {
    store.set(IN_APP_ALERTS_KEY, []);
    store.set(WANT_LIST_KEY, []);
    setAlertPreferences({
      quietHoursEnabled: false,
      browserNotificationsEnabled: true,
    });
  });

  it('records an in-app alert when a demo deal or comp is at or under the max', () => {
    const want = addWant({
      player: 'Victor Wembanyama',
      year: null,
      setName: '',
      grade: 'PSA 10',
      maxPrice: 1200,
    });
    const hits = evaluateWantList([want], NOW);
    expect(hits.some((hit) => hit.source === 'deal' && hit.price <= 1200)).toBe(true);
    expect(hits.some((hit) => hit.source === 'comp' && hit.sourceId === 'idx-wemby')).toBe(true);
    recordWantHits(hits, new Date(NOW));
    const inbox = store.get<Alert[]>(IN_APP_ALERTS_KEY, []);
    expect(inbox.some((row) => row.type === 'price_target' && row.description.includes('Demo deal'))).toBe(true);
    expect(inbox.some((row) => row.description.includes('Demo comp'))).toBe(true);
    recordWantHits(hits, new Date(NOW));
    expect(store.get<Alert[]>(IN_APP_ALERTS_KEY, [])).toHaveLength(inbox.length);
  });

  it('skips a grade or a max the demo tape does not cross', () => {
    const grade = addWant({ player: 'Wemby', year: 2023, setName: 'Prizm', grade: 'PSA 8', maxPrice: 5000 });
    const pricey = addWant({ player: 'Shohei Ohtani', year: null, setName: '', grade: 'PSA 10', maxPrice: 10 });
    expect(evaluateWantList([grade, pricey], NOW)).toHaveLength(0);
    removeWant(grade.id);
    expect(store.get<unknown[]>(WANT_LIST_KEY, [])).toHaveLength(1);
  });

  it('asks for notification permission only from the explicit opt-in', async () => {
    const requestPermission = vi.fn(async () => 'granted' as NotificationPermission);
    const constructed: string[] = [];
    vi.stubGlobal('Notification', function Notification(this: { title: string }, title: string) {
      constructed.push(title);
    });
    Object.assign(Notification, { permission: 'granted', requestPermission });

    const want = addWant({ player: 'Victor Wembanyama', year: null, setName: '', grade: 'PSA 10', maxPrice: 1200 });
    recordWantHits(evaluateWantList([want], NOW), new Date(NOW));
    expect(requestPermission).not.toHaveBeenCalled();
    expect(constructed).toHaveLength(0);

    await expect(enableWantNotifications()).resolves.toBe('granted');
    expect(requestPermission).toHaveBeenCalledOnce();
    expect(readWantNotifyOptIn()).toBe(true);

    store.set(IN_APP_ALERTS_KEY, []);
    recordWantHits(evaluateWantList([want], NOW), new Date(NOW));
    expect(constructed.length).toBeGreaterThan(0);
    vi.unstubAllGlobals();
  });

  it('keeps quiet hours on the in-app row and skips the device notification', () => {
    const constructed: string[] = [];
    vi.stubGlobal('Notification', function Notification(this: unknown, title: string) {
      constructed.push(title);
    });
    Object.assign(Notification, { permission: 'granted', requestPermission: vi.fn() });
    store.set('msi_want_notify_opt_in_v1', true);
    setAlertPreferences({
      quietHoursEnabled: true,
      quietHoursStart: '00:00',
      quietHoursEnd: '23:59',
      browserNotificationsEnabled: true,
    });
    const want = addWant({ player: 'Victor Wembanyama', year: null, setName: '', grade: '', maxPrice: 2000 });
    recordWantHits(evaluateWantList([want], NOW), new Date(NOW));
    expect(store.get<Alert[]>(IN_APP_ALERTS_KEY, []).length).toBeGreaterThan(0);
    expect(constructed).toHaveLength(0);
    vi.unstubAllGlobals();
  });
});
