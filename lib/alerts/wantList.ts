/**
 * On-device want list. A demo deal ask or a getCardValue mark at or under
 * the max price records an in-app alert. The Notification API runs only after
 * an explicit opt-in tap. No push server and no real push.
 */
import { z } from 'zod';
import type { Alert } from '../../types';
import { store } from '../dal/syncStore';
import { demoDeals, type BelowCompDeal } from '../deals/belowCompsFeed';
import { getCardValue } from '../pricing/getCardValue';
import { listTapeCards, type TapeCard } from '../pricing/soldTape/universe';
import {
  IN_APP_ALERTS_KEY,
  IN_APP_ALERTS_UPDATED_EVENT,
  shouldFireBrowserNotification,
} from '../utils/alertPreferences';
import { WANT_DELIVERED_KEY, WANT_NOTIFY_KEY } from './wantDevice';

export const WANT_LIST_KEY = 'msi_want_list_v1';
export { WANT_NOTIFY_KEY };
export const WANT_LIST_DISCLOSURE =
  'Local demo want list. A hit records an in-app alert. Device notifications stay off until you tap to allow them, and nothing is pushed from a server. Not a live Market Movers, Card Ladder, or Sports Card Investor alert.';

const INBOX_LIMIT = 50;
/** Survives inbox dismissal and the 50-row cap so a match is not notified again. */
const DELIVERED_LIMIT = 400;

export const wantDraftSchema = z
  .object({
    player: z.string().trim().min(1).max(80),
    year: z.number().int().min(1800).max(2100).nullable(),
    setName: z.string().trim().max(80),
    grade: z.string().trim().max(24),
    maxPrice: z.number().positive().finite().max(10_000_000),
  })
  .strict();

export type WantDraft = z.infer<typeof wantDraftSchema>;

export interface WantItem extends WantDraft {
  id: string;
  createdAt: string;
}

export interface WantHit {
  id: string;
  wantId: string;
  source: 'deal' | 'comp';
  sourceId: string;
  player: string;
  detail: string;
  price: number;
  maxPrice: number;
  title: string;
  description: string;
}

const ALIASES: Record<string, string> = {
  wemby: 'wembanyama',
  ohtani: 'ohtani',
  clark: 'caitlin clark',
};

function namesMatch(want: string, have: string): boolean {
  const left = want.trim().toLowerCase();
  const right = have.trim().toLowerCase();
  if (!left || !right) return false;
  if (left.includes(right) || right.includes(left)) return true;
  const alias = ALIASES[left];
  return alias != null && right.includes(alias);
}

function gradesMatch(wantGrade: string, have: string): boolean {
  const want = wantGrade.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!want || want === 'any') return true;
  const grade = have.trim().toLowerCase().replace(/\s+/g, ' ');
  return grade === want;
}

function setsMatch(wantSet: string, have: string): boolean {
  const want = wantSet.trim().toLowerCase();
  if (!want) return true;
  return have.toLowerCase().includes(want);
}

function money(value: number): string {
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

function isWantItem(value: unknown): value is WantItem {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<WantItem>;
  return wantDraftSchema.safeParse({
    player: row.player,
    year: row.year ?? null,
    setName: row.setName ?? '',
    grade: row.grade ?? '',
    maxPrice: row.maxPrice,
  }).success && typeof row.id === 'string';
}

export function readWantList(): WantItem[] {
  const raw = store.get<unknown>(WANT_LIST_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(isWantItem);
}

export function writeWantList(items: readonly WantItem[]): WantItem[] {
  const next = items.slice(0, 40);
  store.set(WANT_LIST_KEY, next);
  return next;
}

export function addWant(draft: WantDraft, now: Date = new Date()): WantItem {
  const parsed = wantDraftSchema.parse(draft);
  const item: WantItem = {
    ...parsed,
    id: typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `want-${now.getTime()}`,
    createdAt: now.toISOString(),
  };
  writeWantList([item, ...readWantList()]);
  return item;
}

export function removeWant(id: string): WantItem[] {
  return writeWantList(readWantList().filter((item) => item.id !== id));
}

export function readWantNotifyOptIn(): boolean {
  return store.get<unknown>(WANT_NOTIFY_KEY, false) === true;
}

function writeWantNotifyOptIn(enabled: boolean): void {
  store.setLocalOnly(WANT_NOTIFY_KEY, enabled);
}

/** Call only from a click handler. This is the only place that asks for permission. */
export async function enableWantNotifications(): Promise<'granted' | 'denied' | 'dismissed' | 'unsupported'> {
  if (typeof Notification === 'undefined' || typeof Notification.requestPermission !== 'function') {
    store.set(WANT_NOTIFY_KEY, false);
    return 'unsupported';
  }
  const permission = await Notification.requestPermission();
  const granted = permission === 'granted';
  writeWantNotifyOptIn(granted);
  if (granted) return 'granted';
  return permission === 'denied' ? 'denied' : 'dismissed';
}

export function disableWantNotifications(): void {
  writeWantNotifyOptIn(false);
}

function dealHit(want: WantItem, deal: BelowCompDeal): WantHit | null {
  if (!namesMatch(want.player, deal.player)) return null;
  if (want.year != null && !deal.detail.includes(String(want.year))) return null;
  if (!setsMatch(want.setName, `${deal.detail}`)) return null;
  if (!gradesMatch(want.grade, deal.grade)) return null;
  if (deal.askUsd > want.maxPrice) return null;
  return {
    id: `want:${want.id}:deal:${deal.id}`,
    wantId: want.id,
    source: 'deal',
    sourceId: deal.id,
    player: deal.player,
    detail: deal.detail,
    price: deal.askUsd,
    maxPrice: want.maxPrice,
    title: `${deal.player} is at or under your max`,
    description: `${deal.detail} is listed at ${money(deal.askUsd)}, at or under your ${money(want.maxPrice)} max (${deal.grade}). Demo deal.`,
  };
}

function compHit(want: WantItem, card: TapeCard, nowMs: number): WantHit | null {
  if (!namesMatch(want.player, card.player)) return null;
  if (want.year != null && card.year !== want.year) return null;
  if (!setsMatch(want.setName, card.set)) return null;
  const have = card.grade ? `${card.grader} ${card.grade}` : card.grader;
  if (!gradesMatch(want.grade, have)) return null;
  const priced = getCardValue(card.cardId, { nowMs });
  if (priced.value == null || priced.value > want.maxPrice) return null;
  return {
    id: `want:${want.id}:comp:${card.cardId}`,
    wantId: want.id,
    source: 'comp',
    sourceId: card.cardId,
    player: card.player,
    detail: `${card.year} ${card.set} ${have}`.trim(),
    price: priced.value,
    maxPrice: want.maxPrice,
    title: `${card.player} comp is at or under your max`,
    description: `${card.year} ${card.set} ${have} is ${money(priced.value)}, at or under your ${money(want.maxPrice)} max. Confidence ${priced.confidence} of 5. Demo comp.`,
  };
}

export function evaluateWantList(
  wants: readonly WantItem[],
  nowMs: number = Date.now(),
  deals: readonly BelowCompDeal[] = demoDeals(nowMs),
  tape: readonly TapeCard[] = listTapeCards(),
): WantHit[] {
  const hits: WantHit[] = [];
  for (const want of wants) {
    for (const deal of deals) {
      const hit = dealHit(want, deal);
      if (hit) hits.push(hit);
    }
    for (const card of tape) {
      const hit = compHit(want, card, nowMs);
      if (hit) hits.push(hit);
    }
  }
  return hits;
}

function readDelivered(): string[] {
  const raw = store.get<unknown>(WANT_DELIVERED_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter((id): id is string => typeof id === 'string' && id.length > 0);
}

function rememberDelivered(ids: readonly string[]): void {
  if (ids.length === 0) return;
  const seen = new Set(ids);
  const next = [...ids, ...readDelivered().filter((id) => !seen.has(id))].slice(0, DELIVERED_LIMIT);
  store.setLocalOnly(WANT_DELIVERED_KEY, next);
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

function notifyHit(hit: WantHit): boolean {
  if (!readWantNotifyOptIn()) return false;
  if (!shouldFireBrowserNotification()) return false;
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;
  try {
    new Notification(hit.title, { body: hit.description, tag: hit.id });
    return true;
  } catch {
    return false;
  }
}

/** Records inbox rows. Notifies only when the user already opted in. */
export function recordWantHits(hits: readonly WantHit[], now: Date = new Date()): WantHit[] {
  if (hits.length === 0) return [];
  const delivered = new Set(readDelivered());
  const inbox = readInbox();
  const seen = new Set(inbox.map((row) => row.id));
  const fresh: Alert[] = [];
  const newlyDelivered: string[] = [];
  for (const hit of hits) {
    if (delivered.has(hit.id)) continue;
    delivered.add(hit.id);
    newlyDelivered.push(hit.id);
    if (!seen.has(hit.id)) {
      seen.add(hit.id);
      fresh.push({
        id: hit.id,
        type: 'price_target',
        title: hit.title,
        description: hit.description,
        timestamp: now.toISOString(),
        isRead: false,
        priority: 'high',
        actionUrl: '/want-list',
        relatedId: hit.wantId,
        metadata: { kind: 'want_list', source: hit.source, sourceId: hit.sourceId },
      });
    }
    notifyHit(hit);
  }
  rememberDelivered(newlyDelivered);
  if (fresh.length > 0) {
    store.set(IN_APP_ALERTS_KEY, [...fresh, ...inbox].slice(0, INBOX_LIMIT));
    publishInbox();
  }
  return hits;
}
