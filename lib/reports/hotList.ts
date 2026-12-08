/**
 * Demo hot and cold list from the seeded sold-comp tape.
 * Each row is a Buy, Watch, or Sell call with the reasons that produced it.
 * This is not the Sports Card Investor Hot List.
 */
import { getCardValue, type CardValue } from '../pricing/getCardValue';
import { listPlayerIndexes } from '../pricing/soldTape/indexes';
import { listTapeCards } from '../pricing/soldTape/universe';

export const HOT_LIST_DISCLOSURE =
  'Demo hot and cold list from the seeded sold-comp tape. Each call is Buy, Watch, or Sell, with comps move, confidence, demo pop trend, player-index move, and ratio gap listed. This is not the Sports Card Investor Hot List and not a live Market Movers or Card Ladder list.';

export type HotCall = 'Buy' | 'Watch' | 'Sell';
export type HotSide = 'hot' | 'cold';

export interface HotListRow {
  cardId: string;
  player: string;
  year: number;
  set: string;
  side: HotSide;
  call: HotCall;
  reasons: string[];
  confidence: 1 | 2 | 3 | 4 | 5;
  compsMovePct: number | null;
  playerIndexMovePct: number | null;
  popTrendPct: number;
  ratioGapPct: number | null;
}

export interface HotListReport {
  disclosure: string;
  hot: HotListRow[];
  cold: HotListRow[];
}

function round1(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return rounded === 0 ? 0 : rounded;
}

function signed(value: number): string {
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}`;
}

/** Seeded pop path for the demo list. Not a PSA population report. */
export function demoPopTrendPct(cardId: string): number {
  let hash = 2166136261;
  for (let i = 0; i < cardId.length; i += 1) {
    hash ^= cardId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 21) - 10;
}

function compsMovePct(value: CardValue): number | null {
  if (value.comps.length < 2) return null;
  const newest = value.comps[0];
  const oldest = value.comps[value.comps.length - 1];
  if (newest == null || oldest == null || !(oldest.price > 0)) return null;
  return round1((newest.price / oldest.price - 1) * 100);
}

export function hotCallFor(move: number | null, confidence: number): HotCall {
  if (move != null && move <= -8) return 'Sell';
  if (move != null && move >= 8 && confidence >= 3) return 'Buy';
  return 'Watch';
}

export function hotSideFor(move: number | null, popTrendPct: number): HotSide {
  const basis = move != null && move !== 0 ? move : popTrendPct;
  return basis < 0 ? 'cold' : 'hot';
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function buildHotList(nowMs: number = Date.now()): HotListReport {
  const indexes = new Map(
    listPlayerIndexes(nowMs).map(row => [row.player.trim().toLowerCase(), row.changePct])
  );
  const priced = listTapeCards()
    .map(card => ({
      card,
      value: getCardValue(card.cardId, {
        player: card.player,
        grader: card.grader,
        grade: card.grade,
        nowMs,
      }),
    }))
    .filter(row => row.value.value != null && row.value.value > 0);
  const peer = median(priced.map(row => row.value.value as number));

  const rows: HotListRow[] = priced.map(({ card, value }) => {
    const mark = value.value as number;
    const compsMove = compsMovePct(value);
    const playerIndexMovePct = indexes.get(card.player.trim().toLowerCase()) ?? null;
    const popTrendPct = demoPopTrendPct(card.cardId);
    const ratioGapPct = peer != null && peer > 0 ? round1((mark / peer - 1) * 100) : null;
    const call = hotCallFor(compsMove, value.confidence);
    const reasons = [
      compsMove == null ? 'Comps move unavailable on this print.' : `Comps move ${signed(compsMove)}%.`,
      `Confidence ${value.confidence} of 5.`,
      `Demo pop trend ${signed(popTrendPct)}%.`,
      playerIndexMovePct == null
        ? 'Player-index move unavailable.'
        : `Player-index move ${signed(playerIndexMovePct)}%.`,
      ratioGapPct == null
        ? 'Ratio gap unavailable versus the tape median.'
        : `Ratio gap ${signed(ratioGapPct)}% versus the tape median.`,
    ];
    return {
      cardId: card.cardId,
      player: card.player,
      year: card.year,
      set: card.set,
      side: hotSideFor(compsMove, popTrendPct),
      call,
      reasons,
      confidence: value.confidence,
      compsMovePct: compsMove,
      playerIndexMovePct,
      popTrendPct,
      ratioGapPct,
    };
  });

  const byHot = (a: HotListRow, b: HotListRow) =>
    (b.compsMovePct ?? b.popTrendPct) - (a.compsMovePct ?? a.popTrendPct) || a.player.localeCompare(b.player);
  const byCold = (a: HotListRow, b: HotListRow) =>
    (a.compsMovePct ?? a.popTrendPct) - (b.compsMovePct ?? b.popTrendPct) || a.player.localeCompare(b.player);

  return {
    disclosure: HOT_LIST_DISCLOSURE,
    hot: rows.filter(row => row.side === 'hot').sort(byHot).slice(0, 4),
    cold: rows.filter(row => row.side === 'cold').sort(byCold).slice(0, 4),
  };
}
