import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  REACH_HISTORY_KEY,
  buildReachDrafts,
  readReachHistory,
  recordReachAlerts,
} from '../../lib/alerts/reachAlerts';
import type { BelowCompDeal } from '../../lib/deals/belowCompsFeed';
import { store } from '../../lib/dal/syncStore';
import {
  ALERT_PREFERENCES_KEY,
  IN_APP_ALERTS_KEY,
  setAlertPreferences,
} from '../../lib/utils/alertPreferences';
import type { CardInventory, TargetWatchlist } from '../../types';

const NOW = new Date('2026-12-08T15:00:00.000Z');

function card(): CardInventory {
  return {
    id: 'card-1',
    player: 'Mike Trout',
    year: 2011,
    manufacturer: 'Topps',
    set: 'Update',
    cardNumber: 'US175',
    sport: 'Baseball',
    league: 'MLB',
    isAutographed: false,
    condition: 'Mint',
    isGraded: true,
    gradingCompany: 'PSA',
    grade: '9',
    purchasePrice: 400,
    purchaseDate: '2024-01-01',
    currentValue: 900,
    status: 'active',
  };
}

function target(current: number): TargetWatchlist {
  return {
    id: 'tgt-1',
    player: 'Jayson Tatum',
    cardDescription: '2024 Prizm PSA 10',
    priority: 'High',
    targetPrice: 200,
    currentMarketPrice: current,
    sport: 'Basketball',
    league: 'NBA',
    status: 'active',
    createdAt: '2026-01-01T00:00:00.000Z',
    salesData: [
      { title: 'a', price: 80, condition: 'PSA 10', soldAt: '2026-11-01T00:00:00.000Z' },
      { title: 'b', price: 90, condition: 'PSA 10', soldAt: '2026-11-02T00:00:00.000Z' },
      { title: 'c', price: 100, condition: 'PSA 10', soldAt: '2026-11-03T00:00:00.000Z' },
    ],
  };
}

const deal: BelowCompDeal = {
  id: 'deal-1',
  player: 'CJ Stroud',
  detail: '2023 Optic #201',
  sport: 'Football',
  grade: 'Raw',
  askUsd: 28,
  compUsd: 42,
  pctBelow: 33.3,
  source: 'demo',
  salesData: [],
  valuationLabel: 'Sold-comp consensus',
};

describe('reach alerts', () => {
  beforeEach(() => {
    store.remove(REACH_HISTORY_KEY);
    store.remove(IN_APP_ALERTS_KEY);
    store.remove(ALERT_PREFERENCES_KEY);
  });

  it('builds below, above, move, deal, and graded drafts', () => {
    const below = buildReachDrafts({
      inventory: [card()],
      targets: [target(80)],
      deals: [deal],
      nowMs: NOW.getTime(),
    });
    expect(below.some(row => row.kind === 'price_target_below')).toBe(true);
    expect(below.some(row => row.kind === 'percent_move')).toBe(true);
    expect(below.some(row => row.kind === 'deal_found')).toBe(true);
    expect(below.some(row => row.kind === 'graded_watchlist')).toBe(true);

    const above = buildReachDrafts({
      inventory: [],
      targets: [
        { ...target(500), salesData: undefined, targetPrice: 200, currentMarketPrice: 500 },
      ],
      deals: [],
      nowMs: NOW.getTime(),
    });
    expect(above.some(row => row.kind === 'price_target_above')).toBe(true);
  });

  it('records history and skips browser delivery during quiet hours', () => {
    setAlertPreferences({
      quietHoursEnabled: true,
      quietHoursStart: '00:00',
      quietHoursEnd: '23:59',
      browserNotificationsEnabled: true,
    });
    const notify = vi.fn(() => true);
    const drafts = buildReachDrafts({
      inventory: [card()],
      targets: [target(80)],
      deals: [deal],
      nowMs: NOW.getTime(),
    });
    recordReachAlerts(drafts, { deliver: true, notify, now: NOW });
    expect(notify).not.toHaveBeenCalled();
    const history = readReachHistory();
    expect(history.length).toBeGreaterThan(0);
    expect(history.every(row => row.delivery === 'quiet_hours')).toBe(true);
  });

  it('pushes once when delivery is allowed', () => {
    setAlertPreferences({
      quietHoursEnabled: false,
      browserNotificationsEnabled: true,
    });
    const notify = vi.fn(() => true);
    const drafts = buildReachDrafts({
      inventory: [],
      targets: [],
      deals: [deal],
      nowMs: NOW.getTime(),
    });
    recordReachAlerts(drafts, { deliver: true, notify, now: NOW });
    expect(notify).toHaveBeenCalledTimes(1);
    recordReachAlerts(drafts, { deliver: true, notify, now: NOW });
    expect(notify).toHaveBeenCalledTimes(1);
    expect(readReachHistory().find(row => row.id === 'deal:deal-1')?.delivery).toBe('push');
  });
});
