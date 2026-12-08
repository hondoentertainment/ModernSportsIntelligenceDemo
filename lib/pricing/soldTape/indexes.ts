/**
 * Player, category, and custom-basket indexes built from the sold-comp schema.
 * The portfolio gap uses the same 2-point band as the local index beat.
 */
import { store } from '../../dal/syncStore';
import { MOVER_STABLE_BAND_PCT } from '../../analytics/portfolioMovers';
import { DEMO_COMPS_DISCLOSURE } from './schema';
import type { SoldComp } from './schema';
import { printMove, splitOutliers } from './math';
import { DEMO_SOLD_COMPS, listTapeCards, type TapeCard } from './universe';

export const BASKET_KEY = 'msi_comps_index_basket';
export const DEFAULT_BASKET = ['11', '15', '5', '48'] as const;
export const VOLUME_WINDOW_DAYS = 30;

export interface IndexPoint {
  date: string;
  level: number;
}

export interface CategoryIndex {
  id: string;
  name: string;
  supported: boolean;
  reason: string | null;
  cardIds: string[];
  series: IndexPoint[];
  changePct: number | null;
}

export interface PlayerIndex {
  player: string;
  cardIds: string[];
  series: IndexPoint[];
  changePct: number | null;
}

export interface PulseMover {
  cardId: string;
  player: string;
  from: number;
  to: number;
  changePct: number;
}

export interface CompsMarketPulse {
  asOf: string;
  gainers: PulseMover[];
  losers: PulseMover[];
  breadth: { advancing: number; declining: number; unchanged: number; advancingPct: number; cards: number };
  volume: { sales: number; dollars: number; windowDays: number; includesOutliers: true };
  disclosure: string;
}

export interface CompsPortfolioGap {
  call: 'beat' | 'match' | 'lag' | 'off';
  held: number;
  cards: number;
  off: number;
  bookPct: number | null;
  indexPct: number | null;
  gapPct: number | null;
  overlap: { id: string; name: string; cards: number }[];
  copy: string;
}

const POKEMON_REASON =
  'The catalog sports are baseball, basketball, football, hockey, and soccer. Pokemon is not in the catalog, so this index stays off.';

function round1(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return rounded === 0 ? 0 : rounded;
}

function byDate(a: SoldComp, b: SoldComp): number {
  return a.soldAt.localeCompare(b.soldAt);
}

function inliersByCard(comps: readonly SoldComp[], cardIds: readonly string[], nowMs: number): Map<string, SoldComp[]> {
  const wanted = new Set(cardIds);
  const grouped = new Map<string, SoldComp[]>();
  for (const comp of comps) {
    if (!wanted.has(comp.cardId)) continue;
    const list = grouped.get(comp.cardId);
    if (list) list.push(comp);
    else grouped.set(comp.cardId, [comp]);
  }
  const kept = new Map<string, SoldComp[]>();
  for (const [cardId, rows] of grouped) {
    const split = splitOutliers(rows, nowMs);
    if (split.kept.length === 0) continue;
    kept.set(cardId, [...split.kept].sort(byDate));
  }
  return kept;
}

export function indexSeries(comps: readonly SoldComp[], cardIds: readonly string[], nowMs: number): IndexPoint[] {
  const cards = inliersByCard(comps, cardIds, nowMs);
  const dates = new Set<string>();
  for (const rows of cards.values()) {
    for (const row of rows) dates.add(row.soldAt);
  }
  const ordered = [...dates].sort();
  const points: IndexPoint[] = [];
  for (const date of ordered) {
    const ratios: number[] = [];
    for (const rows of cards.values()) {
      const base = rows[0];
      if (!base || !(base.price > 0) || base.soldAt > date) continue;
      let price = base.price;
      for (const row of rows) {
        if (row.soldAt <= date) price = row.price;
      }
      ratios.push(price / base.price);
    }
    if (ratios.length === 0) continue;
    const level = (ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length) * 100;
    points.push({ date, level: round1(level) });
  }
  return points;
}

function changeFromSeries(series: readonly IndexPoint[]): number | null {
  const first = series[0];
  const last = series[series.length - 1];
  if (!first || !last || series.length < 2 || !(first.level > 0)) return null;
  return round1(((last.level - first.level) / first.level) * 100);
}

function categoryMembers(comps: readonly SoldComp[], match: (card: SoldComp) => boolean): string[] {
  const ids = new Set<string>();
  for (const comp of comps) {
    if (match(comp)) ids.add(comp.cardId);
  }
  return [...ids].sort();
}

export function listCategoryIndexes(nowMs: number = Date.now(), comps: readonly SoldComp[] = DEMO_SOLD_COMPS): CategoryIndex[] {
  const defs: { id: string; name: string; supported: boolean; reason: string | null; match: (comp: SoldComp) => boolean }[] = [
    {
      id: 'nba-rookies',
      name: 'NBA rookies',
      supported: true,
      reason: null,
      match: (comp) => comp.league === 'NBA' && comp.rookie,
    },
    {
      id: 'nfl-qbs',
      name: 'NFL QBs',
      supported: true,
      reason: null,
      match: (comp) => comp.league === 'NFL' && comp.position === 'QB',
    },
    {
      id: 'vintage-baseball',
      name: 'Vintage baseball',
      supported: true,
      reason: null,
      match: (comp) => comp.sport === 'Baseball' && comp.year <= 1980,
    },
    {
      id: 'pokemon',
      name: 'Pokemon',
      supported: false,
      reason: POKEMON_REASON,
      match: () => false,
    },
  ];
  return defs.map((def) => {
    const cardIds = def.supported ? categoryMembers(comps, def.match) : [];
    const series = def.supported ? indexSeries(comps, cardIds, nowMs) : [];
    return {
      id: def.id,
      name: def.name,
      supported: def.supported,
      reason: def.reason,
      cardIds,
      series,
      changePct: changeFromSeries(series),
    };
  });
}

export function listPlayerIndexes(nowMs: number = Date.now(), comps: readonly SoldComp[] = DEMO_SOLD_COMPS): PlayerIndex[] {
  const byPlayer = new Map<string, string[]>();
  for (const card of listTapeCards(comps)) {
    const list = byPlayer.get(card.player);
    if (list) list.push(card.cardId);
    else byPlayer.set(card.player, [card.cardId]);
  }
  return [...byPlayer.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([player, cardIds]) => {
      const series = indexSeries(comps, cardIds, nowMs);
      return { player, cardIds, series, changePct: changeFromSeries(series) };
    });
}

function cardMoves(comps: readonly SoldComp[], nowMs: number): PulseMover[] {
  const grouped = new Map<string, SoldComp[]>();
  for (const comp of comps) {
    const list = grouped.get(comp.cardId);
    if (list) list.push(comp);
    else grouped.set(comp.cardId, [comp]);
  }
  const movers: PulseMover[] = [];
  for (const [cardId, rows] of grouped) {
    const printed = printMove(rows, nowMs);
    const player = rows[0]?.player ?? cardId;
    if (!printed) continue;
    movers.push({
      cardId,
      player,
      from: printed.from,
      to: printed.to,
      changePct: round1(printed.move * 100),
    });
  }
  return movers;
}

export function compsMarketPulse(nowMs: number = Date.now(), comps: readonly SoldComp[] = DEMO_SOLD_COMPS): CompsMarketPulse {
  const moves = cardMoves(comps, nowMs);
  const cards = listTapeCards(comps);
  let advancing = 0;
  let declining = 0;
  let unchanged = 0;
  const moved = new Set(moves.map((row) => row.cardId));
  for (const card of cards) {
    const row = moves.find((move) => move.cardId === card.cardId);
    if (!row || !moved.has(card.cardId)) {
      unchanged += 1;
      continue;
    }
    if (row.changePct > MOVER_STABLE_BAND_PCT) advancing += 1;
    else if (row.changePct < -MOVER_STABLE_BAND_PCT) declining += 1;
    else unchanged += 1;
  }
  const gainers = moves
    .filter((row) => row.changePct > MOVER_STABLE_BAND_PCT)
    .sort((a, b) => b.changePct - a.changePct || a.player.localeCompare(b.player))
    .slice(0, 5);
  const losers = moves
    .filter((row) => row.changePct < -MOVER_STABLE_BAND_PCT)
    .sort((a, b) => a.changePct - b.changePct || a.player.localeCompare(b.player))
    .slice(0, 5);
  const windowMs = VOLUME_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const sales = comps.filter((comp) => {
    const ts = Date.parse(comp.soldAt);
    return !Number.isNaN(ts) && ts <= nowMs && nowMs - ts <= windowMs;
  });
  const cardsTotal = cards.length;
  return {
    asOf: new Date(nowMs).toISOString(),
    gainers,
    losers,
    breadth: {
      advancing,
      declining,
      unchanged,
      advancingPct: cardsTotal === 0 ? 0 : round1((advancing / cardsTotal) * 100),
      cards: cardsTotal,
    },
    volume: {
      sales: sales.length,
      dollars: Math.round(sales.reduce((sum, comp) => sum + comp.price, 0) * 100) / 100,
      windowDays: VOLUME_WINDOW_DAYS,
      includesOutliers: true,
    },
    disclosure: `Top movers, breadth, and volume from the demo sold-comp tape. Volume counts every print in the last ${VOLUME_WINDOW_DAYS} days, including sales the price mark rejects as outliers. ${DEMO_COMPS_DISCLOSURE}`,
  };
}

function points(gapPct: number): string {
  const abs = Math.abs(gapPct).toFixed(1);
  return `${abs} ${abs === '1.0' ? 'point' : 'points'}`;
}

function signed(pct: number): string {
  if (pct > 0) return `up ${pct.toFixed(1)}%`;
  if (pct < 0) return `down ${Math.abs(pct).toFixed(1)}%`;
  return 'flat';
}

export function compsPortfolioGap(
  held: readonly { cardId: string; status?: string }[],
  nowMs: number = Date.now(),
  comps: readonly SoldComp[] = DEMO_SOLD_COMPS,
): CompsPortfolioGap {
  const active = held.filter((card) => card.status !== 'sold');
  const moves = cardMoves(comps, nowMs);
  const usable = moves.filter((row) => active.some((card) => card.cardId === row.cardId));
  const categories = listCategoryIndexes(nowMs, comps);
  const overlap = categories
    .filter((category) => category.supported)
    .map((category) => ({
      id: category.id,
      name: category.name,
      cards: usable.filter((row) => category.cardIds.includes(row.cardId)).length,
    }))
    .filter((category) => category.cards > 0);
  const off = active.length - usable.length;
  const tail = 'Not a live Sports Card Investor or Market Movers index.';
  if (usable.length < 2) {
    return {
      call: 'off',
      held: active.length,
      cards: usable.length,
      off,
      bookPct: null,
      indexPct: null,
      gapPct: null,
      overlap,
      copy: `Comps index: ${usable.length} held ${usable.length === 1 ? 'card has' : 'cards have'} enough demo sales. Two cards are required before the book can beat an index. ${tail}`,
    };
  }
  const start = usable.reduce((sum, row) => sum + row.from, 0);
  const end = usable.reduce((sum, row) => sum + row.to, 0);
  const bookPct = round1(((end - start) / start) * 100);
  const indexPct = round1(usable.reduce((sum, row) => sum + row.changePct, 0) / usable.length);
  const gapPct = round1(bookPct - indexPct);
  const call = gapPct > MOVER_STABLE_BAND_PCT ? 'beat' : gapPct < -MOVER_STABLE_BAND_PCT ? 'lag' : 'match';
  const who = `${usable.length} held cards`;
  let line = `Comps index: ${who} on the demo tape. The book is ${signed(bookPct)} and the equal-weighted comps index is ${signed(indexPct)}. `;
  if (call === 'beat') line += `The book beat that index by ${points(gapPct)}.`;
  else if (call === 'lag') line += `The book lagged that index by ${points(gapPct)}.`;
  else line += `That gap is within ${MOVER_STABLE_BAND_PCT} points, so the book matched the comps index.`;
  if (overlap.length === 0) {
    line += ' None of these held cards are in NBA rookies, NFL QBs, or vintage baseball.';
  } else {
    line += ` Overlap: ${overlap.map((category) => `${category.name} (${category.cards})`).join(', ')}.`;
  }
  if (off > 0) line += ` ${off} ${off === 1 ? 'card stays' : 'cards stay'} off.`;
  return {
    call,
    held: active.length,
    cards: usable.length,
    off,
    bookPct,
    indexPct,
    gapPct,
    overlap,
    copy: `${line} ${tail}`,
  };
}

export function readCustomBasket(): string[] {
  const known = new Set(listTapeCards().map((card) => card.cardId));
  const stored = store.get<unknown>(BASKET_KEY, null);
  if (!Array.isArray(stored)) return DEFAULT_BASKET.filter((id) => known.has(id));
  return stored.filter((id): id is string => typeof id === 'string' && known.has(id)).slice(0, 24);
}

export function writeCustomBasket(ids: readonly string[]): string[] {
  const known = new Set(listTapeCards().map((card) => card.cardId));
  const next: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (!known.has(id) || seen.has(id)) continue;
    seen.add(id);
    next.push(id);
    if (next.length >= 24) break;
  }
  store.set(BASKET_KEY, next);
  return next;
}

export function tapeCards(): TapeCard[] {
  return listTapeCards();
}
