/**
 * Player and set indexes priced through getCardValue(cardId, { nowMs }).
 * The 90-day gap compares held tape cards with the equal-weight index.
 * Demo comps only. Not a live Market Movers, Card Ladder, or Sports Card Investor index.
 */
import { getCardValue } from '../getCardValue';
import { MOVER_STABLE_BAND_PCT } from '../../analytics/portfolioMovers';
import { listTapeCards, type TapeCard } from './universe';

export const INDEX_WINDOW_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export const FEATURED_PLAYERS = ['Victor Wembanyama', 'Shohei Ohtani', 'Caitlin Clark'] as const;

const SHORT_NAMES: Record<string, string> = {
  'victor wembanyama': 'Wemby',
  'shohei ohtani': 'Ohtani',
  'caitlin clark': 'Caitlin Clark',
};

export type SetFamily = 'prizm' | 'chrome' | 'topps-update';

export interface IndexPoint {
  date: string;
  level: number;
}

export interface PricedIndex {
  id: string;
  kind: 'player' | 'set';
  name: string;
  shortName: string;
  cardIds: string[];
  series: IndexPoint[];
  changePct: number | null;
  confidence: 1 | 2 | 3 | 4 | 5 | null;
  windowDays: number;
}

export interface HoldingIndexGap {
  id: string;
  kind: 'player' | 'set';
  name: string;
  shortName: string;
  held: number;
  priced: number;
  bookPct: number;
  indexPct: number;
  gapPct: number;
  confidence: 1 | 2 | 3 | 4 | 5;
  call: 'beat' | 'match' | 'lag';
  copy: string;
}

export interface HeldIndexCard {
  cardId: string;
  player: string;
  year: number;
  set: string;
  manufacturer?: string;
  status?: string;
}

interface Mark {
  value: number;
  confidence: 1 | 2 | 3 | 4 | 5;
}

function round1(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return rounded === 0 ? 0 : rounded;
}

function average(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function clampConfidence(value: number): 1 | 2 | 3 | 4 | 5 {
  const rounded = Math.round(value);
  if (rounded <= 1) return 1;
  if (rounded >= 5) return 5;
  return rounded as 1 | 2 | 3 | 4 | 5;
}

export function playerShortName(player: string): string {
  return SHORT_NAMES[player.trim().toLowerCase()] ?? player;
}

/** Prizm, Topps Chrome, and Topps Update. Bowman Chrome stays out. */
export function setFamily(setName: string, manufacturer = ''): SetFamily | null {
  const set = setName.trim().toLowerCase();
  const maker = manufacturer.trim().toLowerCase();
  const text = `${maker} ${set}`.trim();
  if (!text) return null;
  if (text.includes('bowman') && !text.includes('prizm')) return null;
  if (text.includes('prizm')) return 'prizm';
  if (text.includes('topps update') || (text.includes('topps') && /\bupdate\b/.test(text))) return 'topps-update';
  if (text.includes('topps chrome') || (text.includes('topps') && text.includes('chrome'))) return 'chrome';
  if (set === 'chrome') return 'chrome';
  return null;
}

function familyLabel(family: SetFamily): string {
  if (family === 'prizm') return 'Prizm';
  if (family === 'chrome') return 'Topps Chrome';
  return 'Topps Update';
}

function markAt(cardId: string, atMs: number): Mark | null {
  const priced = getCardValue(cardId, { nowMs: atMs });
  if (priced.value == null || !(priced.value > 0)) return null;
  return { value: priced.value, confidence: priced.confidence };
}

function sampleInstants(nowMs: number): number[] {
  const start = Date.UTC(2026, 5, 1);
  const points: number[] = [];
  for (let at = start; at <= nowMs; at += 30 * DAY_MS) points.push(at);
  if (points.length === 0 || points[points.length - 1] !== nowMs) points.push(nowMs);
  return points;
}

function seriesFor(cardIds: readonly string[], nowMs: number, read: (cardId: string, atMs: number) => Mark | null): IndexPoint[] {
  const instants = sampleInstants(nowMs);
  const bases = new Map<string, number>();
  const points: IndexPoint[] = [];
  for (const at of instants) {
    const ratios: number[] = [];
    for (const cardId of cardIds) {
      const mark = read(cardId, at);
      if (!mark) continue;
      const base = bases.get(cardId);
      if (base == null) {
        bases.set(cardId, mark.value);
        ratios.push(1);
      } else if (base > 0) {
        ratios.push(mark.value / base);
      }
    }
    if (ratios.length === 0) continue;
    const level = (ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length) * 100;
    points.push({ date: new Date(at).toISOString().slice(0, 10), level: round1(level) });
  }
  return points;
}

function summarize(
  cardIds: readonly string[],
  nowMs: number,
  read: (cardId: string, atMs: number) => Mark | null,
): { changePct: number | null; confidence: 1 | 2 | 3 | 4 | 5 | null } {
  const then = nowMs - INDEX_WINDOW_DAYS * DAY_MS;
  const pcts: number[] = [];
  const confidences: number[] = [];
  for (const cardId of cardIds) {
    const end = read(cardId, nowMs);
    const start = read(cardId, then);
    if (!end || !start || !(start.value > 0)) continue;
    pcts.push(((end.value - start.value) / start.value) * 100);
    confidences.push(end.confidence);
  }
  const change = average(pcts);
  const confidence = average(confidences);
  return {
    changePct: change == null ? null : round1(change),
    confidence: confidence == null ? null : clampConfidence(confidence),
  };
}

function reader(): (cardId: string, atMs: number) => Mark | null {
  const cache = new Map<string, Mark | null>();
  return (cardId, atMs) => {
    const key = `${cardId}:${atMs}`;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const mark = markAt(cardId, atMs);
    cache.set(key, mark);
    return mark;
  };
}

function cards(): TapeCard[] {
  return listTapeCards();
}

export function listPricedPlayerIndexes(nowMs: number = Date.now(), withSeries = true): PricedIndex[] {
  const read = reader();
  const byPlayer = new Map<string, string[]>();
  for (const card of cards()) {
    const list = byPlayer.get(card.player);
    if (list) list.push(card.cardId);
    else byPlayer.set(card.player, [card.cardId]);
  }
  const featured = new Set<string>(FEATURED_PLAYERS);
  return [...byPlayer.entries()]
    .sort((a, b) => {
      const aFeatured = featured.has(a[0]) ? 0 : 1;
      const bFeatured = featured.has(b[0]) ? 0 : 1;
      return aFeatured - bFeatured || a[0].localeCompare(b[0]);
    })
    .map(([player, cardIds]) => {
      const summary = summarize(cardIds, nowMs, read);
      return {
        id: `player:${player}`,
        kind: 'player' as const,
        name: player,
        shortName: playerShortName(player),
        cardIds,
        series: withSeries ? seriesFor(cardIds, nowMs, read) : [],
        changePct: summary.changePct,
        confidence: summary.confidence,
        windowDays: INDEX_WINDOW_DAYS,
      };
    });
}

export function listSetIndexes(nowMs: number = Date.now(), withSeries = true): PricedIndex[] {
  const read = reader();
  const groups = new Map<string, { year: number; family: SetFamily; cardIds: string[] }>();
  for (const card of cards()) {
    const family = setFamily(card.set);
    if (!family) continue;
    const id = `${card.year}:${family}`;
    const group = groups.get(id);
    if (group) group.cardIds.push(card.cardId);
    else groups.set(id, { year: card.year, family, cardIds: [card.cardId] });
  }
  return [...groups.entries()]
    .sort((a, b) => b[1].year - a[1].year || a[1].family.localeCompare(b[1].family))
    .map(([id, group]) => {
      const name = `${group.year} ${familyLabel(group.family)}`;
      const summary = summarize(group.cardIds, nowMs, read);
      return {
        id: `set:${id}`,
        kind: 'set' as const,
        name,
        shortName: name,
        cardIds: group.cardIds,
        series: withSeries ? seriesFor(group.cardIds, nowMs, read) : [],
        changePct: summary.changePct,
        confidence: summary.confidence,
        windowDays: INDEX_WINDOW_DAYS,
      };
    });
}

function gapCopy(shortName: string, call: HoldingIndexGap['call'], gapPct: number, confidence: number): string {
  const move =
    call === 'beat'
      ? `beat the ${shortName} index by ${Math.abs(gapPct).toFixed(1)}%`
      : call === 'lag'
        ? `lagged the ${shortName} index by ${Math.abs(gapPct).toFixed(1)}%`
        : `matched the ${shortName} index`;
  return `Your ${shortName} cards ${move} over ${INDEX_WINDOW_DAYS} days. Confidence ${confidence} of 5. Demo tape. Not a live Market Movers, Card Ladder, or Sports Card Investor index.`;
}

function gapsFor(indexes: readonly PricedIndex[], heldIds: ReadonlyMap<string, number>, nowMs: number, read: (cardId: string, atMs: number) => Mark | null): HoldingIndexGap[] {
  const then = nowMs - INDEX_WINDOW_DAYS * DAY_MS;
  const lines: HoldingIndexGap[] = [];
  for (const index of indexes) {
    if (index.changePct == null || index.confidence == null) continue;
    const matched = index.cardIds.filter((cardId) => heldIds.has(cardId));
    if (matched.length === 0) continue;
    const pcts: number[] = [];
    const confidences: number[] = [];
    for (const cardId of matched) {
      const end = read(cardId, nowMs);
      const start = read(cardId, then);
      if (!end || !start || !(start.value > 0)) continue;
      pcts.push(((end.value - start.value) / start.value) * 100);
      confidences.push(end.confidence);
    }
    if (pcts.length === 0) continue;
    const bookPct = round1(average(pcts) ?? 0);
    const gapPct = round1(bookPct - index.changePct);
    const call: HoldingIndexGap['call'] =
      gapPct > MOVER_STABLE_BAND_PCT ? 'beat' : gapPct < -MOVER_STABLE_BAND_PCT ? 'lag' : 'match';
    const confidence = clampConfidence(average(confidences) ?? index.confidence);
    lines.push({
      id: index.id,
      kind: index.kind,
      name: index.name,
      shortName: index.shortName,
      held: matched.length,
      priced: pcts.length,
      bookPct,
      indexPct: index.changePct,
      gapPct,
      confidence,
      call,
      copy: gapCopy(index.shortName, call, gapPct, confidence),
    });
  }
  return lines;
}

/** Held tape cards versus the matching player and set indexes over 90 days. */
export function collectionIndexGaps(held: readonly HeldIndexCard[], nowMs: number = Date.now()): HoldingIndexGap[] {
  const active = held.filter((card) => card.status !== 'sold');
  const heldIds = new Map<string, number>();
  for (const card of active) heldIds.set(card.cardId, (heldIds.get(card.cardId) ?? 0) + 1);
  const read = reader();
  const players = listPricedPlayerIndexes(nowMs, false);
  const sets = listSetIndexes(nowMs, false);
  return [...gapsFor(players, heldIds, nowMs, read), ...gapsFor(sets, heldIds, nowMs, read)].sort(
    (a, b) => Math.abs(b.gapPct) - Math.abs(a.gapPct) || a.name.localeCompare(b.name),
  );
}
