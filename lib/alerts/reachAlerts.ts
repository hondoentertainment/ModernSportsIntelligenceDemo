/**
 * Alerts that can reach this device: price targets, percent moves, deals,
 * and graded watchlist marks. History always records. Browser delivery uses
 * the existing web-push quiet-hours gate and never sends a server push.
 */
import type { Alert, AlertType, CardInventory, TargetWatchlist } from '../../types';
import { watchlistAlertMark } from '../collector/gradeAlert';
import { store } from '../dal/syncStore';
import { preferredValueForCard, preferredValueForTarget } from '../pricing/compConsensus';
import {
  IN_APP_ALERTS_KEY,
  IN_APP_ALERTS_UPDATED_EVENT,
  getAlertPreferences,
  isWithinQuietHours,
  shouldFireBrowserNotification,
  type AlertPreferences,
} from '../utils/alertPreferences';
import { shouldDeliverWebPush } from '../utils/webPushSubscription';
import type { BelowCompDeal } from '../deals/belowCompsFeed';

export const REACH_HISTORY_KEY = 'msi_reach_alert_history_v1';
export const REACH_ALERT_DISCLOSURE =
  'In-app history always records. Browser delivery follows quiet hours and notification prefs on this device. Server Web Push still needs owner-held VAPID keys. Not a live Market Movers alert.';

export type ReachAlertKind =
  'price_target_below' | 'price_target_above' | 'percent_move' | 'deal_found' | 'graded_watchlist';

export type ReachDelivery = 'push' | 'inbox_only' | 'quiet_hours' | 'notifications_off';

export interface ReachAlertDraft {
  id: string;
  kind: ReachAlertKind;
  title: string;
  description: string;
  priority: Alert['priority'];
  relatedId: string;
}

export interface ReachAlertRecord extends ReachAlertDraft {
  recordedAt: string;
  delivery: ReachDelivery;
}

const HISTORY_LIMIT = 80;
const INBOX_LIMIT = 50;
const MOVE_THRESHOLD_PCT = 5;

function roundPct(value: number): number {
  return Math.round(value * 10) / 10;
}

function positive(value: number | null | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  return value;
}

export function buildReachDrafts(input: {
  inventory: readonly CardInventory[];
  targets: readonly TargetWatchlist[];
  deals: readonly BelowCompDeal[];
  nowMs?: number;
}): ReachAlertDraft[] {
  const nowMs = input.nowMs ?? Date.now();
  const drafts: ReachAlertDraft[] = [];

  for (const target of input.targets) {
    if (target.status !== 'active') continue;
    const current =
      positive(preferredValueForTarget(target, nowMs)) ?? positive(target.currentMarketPrice);
    const ceiling = positive(target.targetPrice);
    if (current == null || ceiling == null) continue;
    const below = current <= ceiling;
    drafts.push({
      id: `price-${below ? 'below' : 'above'}:${target.id}`,
      kind: below ? 'price_target_below' : 'price_target_above',
      title: below
        ? `${target.player} is at or under your target`
        : `${target.player} is above your target`,
      description: below
        ? `${target.cardDescription} is $${Math.round(current).toLocaleString()} versus a $${Math.round(ceiling).toLocaleString()} target. Demo tape.`
        : `${target.cardDescription} is $${Math.round(current).toLocaleString()}, above the $${Math.round(ceiling).toLocaleString()} target. Demo tape.`,
      priority: below ? 'high' : 'medium',
      relatedId: target.id,
    });

    const graded = watchlistAlertMark({
      id: target.id,
      cardDescription: target.cardDescription,
      currentMarketPrice: target.currentMarketPrice,
      salesData: target.salesData,
    });
    if (graded && graded.kind === 'band' && graded.usd <= ceiling) {
      drafts.push({
        id: `graded:${target.id}`,
        kind: 'graded_watchlist',
        title: `${target.player} graded watch is under target`,
        description: `${graded.label} is $${Math.round(graded.usd).toLocaleString()} versus $${Math.round(ceiling).toLocaleString()}. ${graded.label}. Demo tape.`,
        priority: 'high',
        relatedId: target.id,
      });
    }
  }

  for (const card of input.inventory) {
    if (card.status === 'sold') continue;
    const basis = positive(card.purchasePrice);
    const mark = positive(preferredValueForCard(card, nowMs));
    if (basis == null || mark == null) continue;
    const pct = roundPct(((mark - basis) / basis) * 100);
    if (Math.abs(pct) < MOVE_THRESHOLD_PCT) continue;
    drafts.push({
      id: `move:${card.id}`,
      kind: 'percent_move',
      title: `${card.player} moved ${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`,
      description: `${card.year} ${card.set} #${card.cardNumber} is $${Math.round(mark).toLocaleString()} versus a $${Math.round(basis).toLocaleString()} cost. Demo tape, not a live week.`,
      priority: Math.abs(pct) >= 20 ? 'high' : 'medium',
      relatedId: card.id,
    });
  }

  for (const deal of input.deals) {
    drafts.push({
      id: `deal:${deal.id}`,
      kind: 'deal_found',
      title: `${deal.player} listed ${deal.pctBelow.toFixed(1)}% under comps`,
      description: `${deal.detail} ask $${Math.round(deal.askUsd).toLocaleString()} versus $${Math.round(deal.compUsd).toLocaleString()} (${deal.valuationLabel}). Demo feed.`,
      priority: deal.pctBelow >= 15 ? 'high' : 'medium',
      relatedId: deal.id,
    });
  }

  return drafts;
}

function isRecord(value: unknown): value is ReachAlertRecord {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<ReachAlertRecord>;
  return (
    typeof row.id === 'string' &&
    typeof row.kind === 'string' &&
    typeof row.title === 'string' &&
    typeof row.description === 'string' &&
    typeof row.recordedAt === 'string' &&
    typeof row.delivery === 'string'
  );
}

export function readReachHistory(): ReachAlertRecord[] {
  const raw = store.get<unknown>(REACH_HISTORY_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRecord);
}

function readInbox(): Alert[] {
  const raw = store.get<unknown>(IN_APP_ALERTS_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter((row): row is Alert => {
    if (!row || typeof row !== 'object') return false;
    return typeof (row as Alert).id === 'string' && typeof (row as Alert).title === 'string';
  });
}

function publishInbox(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(IN_APP_ALERTS_UPDATED_EVENT));
}

function alertType(kind: ReachAlertKind): AlertType {
  if (kind === 'percent_move') return 'momentum';
  if (kind === 'deal_found') return 'trend';
  if (
    kind === 'price_target_below' ||
    kind === 'price_target_above' ||
    kind === 'graded_watchlist'
  ) {
    return 'price_target';
  }
  return 'system';
}

export function defaultReachNotify(title: string, body: string, tag: string): boolean {
  if (!shouldDeliverWebPush()) return false;
  if (typeof Notification === 'undefined') return false;
  if (Notification.permission !== 'granted') return false;
  try {
    new Notification(title, { body, tag });
    return true;
  } catch {
    return false;
  }
}

function deliveryFor(prefs: AlertPreferences, now: Date, pushed: boolean): ReachDelivery {
  if (pushed) return 'push';
  if (!prefs.browserNotificationsEnabled) return 'notifications_off';
  if (isWithinQuietHours(now, prefs)) return 'quiet_hours';
  return 'inbox_only';
}

export function recordReachAlerts(
  drafts: readonly ReachAlertDraft[],
  options?: {
    deliver?: boolean;
    notify?: (title: string, body: string, tag: string) => boolean;
    now?: Date;
  }
): ReachAlertRecord[] {
  const now = options?.now ?? new Date();
  const deliver = options?.deliver === true;
  const notify = options?.notify ?? defaultReachNotify;
  const prefs = getAlertPreferences();
  const pushAllowed =
    deliver && shouldFireBrowserNotification(now, prefs) && shouldDeliverWebPush(now, prefs);
  const history = readReachHistory();
  const byId = new Map(history.map(row => [row.id, row]));
  const inbox = readInbox();
  const inboxIds = new Set(inbox.map(row => row.id));
  const freshInbox: Alert[] = [];
  let changed = false;

  for (const draft of drafts) {
    const prior = byId.get(draft.id);
    const alreadyPushed = prior?.delivery === 'push';
    const pushed =
      pushAllowed &&
      !alreadyPushed &&
      notify(draft.title, draft.description, `msi-reach:${draft.id}`);
    const attempted = deliveryFor(prefs, now, Boolean(pushed || alreadyPushed));
    const delivery: ReachDelivery = !deliver
      ? alreadyPushed
        ? 'push'
        : 'inbox_only'
      : pushed
        ? 'push'
        : attempted;
    const next: ReachAlertRecord = {
      ...draft,
      recordedAt: prior?.recordedAt ?? now.toISOString(),
      delivery,
    };
    if (!prior || prior.delivery !== next.delivery || prior.title !== next.title) {
      byId.set(draft.id, next);
      changed = true;
    }
    const inboxId = `reach:${draft.id}`;
    if (!inboxIds.has(inboxId)) {
      inboxIds.add(inboxId);
      freshInbox.push({
        id: inboxId,
        type: alertType(draft.kind),
        title: draft.title,
        description: draft.description,
        timestamp: now.toISOString(),
        isRead: false,
        priority: draft.priority,
        actionUrl: draft.kind === 'deal_found' ? '/deals' : '/alerts',
        relatedId: draft.relatedId,
        metadata: { kind: draft.kind, reachId: draft.id },
      });
    }
  }

  if (changed) {
    const ordered = [...byId.values()].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
    store.set(REACH_HISTORY_KEY, ordered.slice(0, HISTORY_LIMIT));
  }
  if (freshInbox.length > 0) {
    store.set(IN_APP_ALERTS_KEY, [...freshInbox, ...inbox].slice(0, INBOX_LIMIT));
    publishInbox();
  }
  return readReachHistory();
}
