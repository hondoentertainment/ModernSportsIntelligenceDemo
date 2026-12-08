/**
 * Weekly market brief from demo indexes and movers.
 * Indexes, movers, and the demo hot list from `lib/reports/hotList.ts`.
 */
import { compsMarketPulse, listCategoryIndexes, listPlayerIndexes } from '../pricing/soldTape/indexes';
import { DEMO_COMPS_DISCLOSURE } from '../pricing/soldTape/schema';
import { buildHotList } from '../reports/hotList';
import { PUBLIC_REACH_AS_OF_MS } from './constants';
import { publicCardById } from './publicCards';

export interface BriefHotRow {
  name: string;
  stance: string;
  note: string;
}

export interface BriefIndexRow {
  id: string;
  name: string;
  changePct: number | null;
  cards: number;
  supported: boolean;
  reason: string | null;
}

export interface BriefMover {
  cardId: string;
  player: string;
  changePct: number;
  slug: string | null;
}

export interface BriefPlayerIndex {
  player: string;
  changePct: number | null;
}

export interface MarketBrief {
  asOf: string;
  weekLabel: string;
  indexes: BriefIndexRow[];
  playerIndexCount: number;
  topPlayerIndexes: BriefPlayerIndex[];
  gainers: BriefMover[];
  losers: BriefMover[];
  breadth: {
    advancing: number;
    declining: number;
    unchanged: number;
    advancingPct: number;
    cards: number;
  };
  volume: { sales: number; dollars: number; windowDays: number };
  hotList: BriefHotRow[];
  hotListNote: string;
  disclosure: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export function formatDemoWeek(asOfMs: number): string {
  const date = new Date(asOfMs);
  const month = MONTHS[date.getUTCMonth()] ?? 'Jan';
  return `Demo week of ${date.getUTCDate()} ${month} ${date.getUTCFullYear()}`;
}

export function formatSignedPct(value: number | null): string {
  if (value == null || Number.isNaN(value)) return 'n/a';
  if (value > 0) return `+${value.toFixed(1)}%`;
  return `${value.toFixed(1)}%`;
}

function moverSlug(cardId: string, nowMs: number): string | null {
  return publicCardById(cardId, nowMs)?.slug ?? null;
}

const EMPTY_HOT_LIST_NOTE =
  'No hot list rows on this demo clock. This brief does not invent buy, watch, or sell calls.';

const DEMO_HOT_LIST_NOTE =
  'Demo hot and cold calls from the seeded tape. Not a live hot list.';

/** Rows from the demo hot list now on main. Pass an array to replace them in tests. */
export function demoHotListRows(nowMs: number = PUBLIC_REACH_AS_OF_MS): BriefHotRow[] {
  const report = buildHotList(nowMs);
  return [...report.hot, ...report.cold].map((row) => ({
    name: `${row.year} ${row.player}`,
    stance: row.call,
    note: row.reasons[0] ?? 'Demo tape call.',
  }));
}

export function buildMarketBrief(nowMs: number = PUBLIC_REACH_AS_OF_MS, hotList?: readonly BriefHotRow[]): MarketBrief {
  const rows = hotList ?? demoHotListRows(nowMs);
  const indexes = listCategoryIndexes(nowMs).map((row) => ({
    id: row.id,
    name: row.name,
    changePct: row.changePct,
    cards: row.cardIds.length,
    supported: row.supported,
    reason: row.reason,
  }));
  const players = listPlayerIndexes(nowMs);
  const topPlayerIndexes = [...players]
    .filter((row) => row.changePct != null)
    .sort((a, b) => Math.abs(b.changePct ?? 0) - Math.abs(a.changePct ?? 0) || a.player.localeCompare(b.player))
    .slice(0, 3)
    .map((row) => ({ player: row.player, changePct: row.changePct }));
  const pulse = compsMarketPulse(nowMs);
  const toMover = (row: { cardId: string; player: string; changePct: number }): BriefMover => ({
    cardId: row.cardId,
    player: row.player,
    changePct: row.changePct,
    slug: moverSlug(row.cardId, nowMs),
  });
  return {
    asOf: new Date(nowMs).toISOString(),
    weekLabel: formatDemoWeek(nowMs),
    indexes,
    playerIndexCount: players.length,
    topPlayerIndexes,
    gainers: pulse.gainers.map(toMover),
    losers: pulse.losers.map(toMover),
    breadth: pulse.breadth,
    volume: {
      sales: pulse.volume.sales,
      dollars: pulse.volume.dollars,
      windowDays: pulse.volume.windowDays,
    },
    hotList: rows.map((row) => ({ name: row.name, stance: row.stance, note: row.note })),
    hotListNote: rows.length > 0 ? DEMO_HOT_LIST_NOTE : EMPTY_HOT_LIST_NOTE,
    disclosure: `Indexes and movers are calculated from the seeded demo tape. This preview is not emailed. ${DEMO_COMPS_DISCLOSURE}`,
  };
}
