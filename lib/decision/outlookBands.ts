/**
 * 30- and 90-day outlook ranges from the demo sold-comp tape.
 * The mid point carries the observed move forward. The width is the
 * volatility of those comps. This is an illustrative range, not a call.
 */
import { getCardValue, type CardValueQuery } from '../pricing/getCardValue';
import { formatUsd } from '../pricing/soldTape/format';
import { listCategoryIndexes, listPlayerIndexes } from '../pricing/soldTape/indexes';
import { DEMO_COMPS_DISCLOSURE } from '../pricing/soldTape/schema';
import { listTapeCards } from '../pricing/soldTape/universe';

export const OUTLOOK_HORIZONS = [30, 90] as const;
export type OutlookHorizon = (typeof OUTLOOK_HORIZONS)[number];

export const NOT_A_CALL =
  'Illustrative range on demo data. Not a recommendation to buy or sell. Not financial advice.';

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_SPAN_DAYS = 30;
const DEFAULT_SPAN_DAYS = 180;
const MIN_HALF = 0.02;
const STAND_IN_VOL = 0.12;
const DISPERSION_WIDE = 0.35;

export interface OutlookBand {
  horizonDays: OutlookHorizon;
  low: number;
  mid: number;
  high: number;
  confidence: 1 | 2 | 3 | 4 | 5;
  explanation: string;
}

export interface CardOutlook {
  kind: 'card';
  cardId: string;
  label: string;
  mark: number | null;
  badgeLabel: string;
  bands: OutlookBand[];
  unavailable: string | null;
  disclosure: string;
}

export interface IndexOutlook {
  kind: 'index';
  id: string;
  label: string;
  level: number | null;
  changePct: number | null;
  bands: OutlookBand[];
  unavailable: string | null;
  disclosure: string;
}

export function tapeSpanDays(firstIso: string, lastIso: string): number {
  const start = Date.parse(firstIso);
  const end = Date.parse(lastIso);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return DEFAULT_SPAN_DAYS;
  return Math.max(MIN_SPAN_DAYS, (end - start) / DAY_MS);
}

export function horizonConfidence(
  base: 1 | 2 | 3 | 4 | 5,
  horizon: OutlookHorizon,
  dispersion: number | null,
): 1 | 2 | 3 | 4 | 5 {
  if (horizon === 90 && dispersion != null && dispersion > DISPERSION_WIDE) {
    return Math.max(1, base - 1) as 1 | 2 | 3 | 4 | 5;
  }
  return base;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatSignedPct(value: number): string {
  const points = Math.round(value * 1000) / 10;
  const normalized = points === 0 ? 0 : points;
  return `${normalized > 0 ? '+' : ''}${normalized}%`;
}

export function projectBand(input: {
  level: number;
  trend: number;
  spanDays: number;
  vol: number;
  horizon: OutlookHorizon;
  confidence: 1 | 2 | 3 | 4 | 5;
  subject: string;
}): OutlookBand {
  const span = input.spanDays > 0 ? input.spanDays : DEFAULT_SPAN_DAYS;
  const fraction = input.horizon / span;
  const move = input.trend * fraction;
  const half = Math.max(MIN_HALF, input.vol * Math.sqrt(fraction));
  const mid = input.level * (1 + move);
  const low = Math.max(0.01, mid * (1 - half));
  const high = Math.max(low, mid * (1 + half));
  const explanation = `${input.subject} The ${input.horizon}-day mid carries that move forward (${formatSignedPct(move)} across a ${Math.round(span)}-day window). Low ${formatUsd(low)} and high ${formatUsd(high)} sit ${formatSignedPct(half)} off the mid ${formatUsd(mid)}, using demo-comp volatility. Confidence is ${input.confidence} of 5. ${NOT_A_CALL}`;
  return {
    horizonDays: input.horizon,
    low: round2(low),
    mid: round2(mid),
    high: round2(high),
    confidence: input.confidence,
    explanation,
  };
}

export function indexPointConfidence(points: number): 1 | 2 | 3 | 4 | 5 {
  if (points >= 6) return 4;
  if (points >= 4) return 3;
  if (points >= 2) return 2;
  return 1;
}

export function bandsFromSeries(
  level: number,
  series: readonly { date: string; level: number }[],
  subject: string,
): OutlookBand[] {
  if (!(level > 0) || series.length < 2) return [];
  const first = series[0];
  const last = series[series.length - 1];
  if (!first || !last || !(first.level > 0)) return [];
  const trend = last.level / first.level - 1;
  const span = tapeSpanDays(first.date, last.date);
  const returns: number[] = [];
  for (let i = 1; i < series.length; i += 1) {
    const prev = series[i - 1]?.level ?? 0;
    const next = series[i]?.level ?? 0;
    if (prev > 0) returns.push(next / prev - 1);
  }
  const mean = returns.reduce((sum, value) => sum + value, 0) / Math.max(1, returns.length);
  const variance =
    returns.length > 1
      ? returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / returns.length
      : STAND_IN_VOL ** 2;
  const vol = Math.sqrt(variance);
  const base = indexPointConfidence(series.length);
  return OUTLOOK_HORIZONS.map((horizon) =>
    projectBand({
      level,
      trend,
      spanDays: span,
      vol: Number.isFinite(vol) && vol > 0 ? vol : STAND_IN_VOL,
      horizon,
      confidence: base,
      subject,
    }),
  );
}

export function cardOutlook(
  cardId: string,
  query?: Omit<CardValueQuery, 'cardId'>,
): CardOutlook {
  const priced = getCardValue(cardId, query);
  const tape = listTapeCards().find((card) => card.cardId === cardId);
  const label = tape ? `${tape.year} ${tape.player} ${tape.set}` : query?.player || cardId;
  const base = {
    kind: 'card' as const,
    cardId,
    label,
    badgeLabel: priced.badgeLabel,
    disclosure: priced.disclosure || DEMO_COMPS_DISCLOSURE,
  };
  if (priced.value == null || !(priced.value > 0)) {
    return {
      ...base,
      mark: null,
      bands: [],
      unavailable: 'No demo-tape mark for this card, so there is no outlook range.',
    };
  }
  const comps = [...priced.comps].sort((a, b) => a.soldAt.localeCompare(b.soldAt));
  const oldest = comps[0];
  const newest = comps[comps.length - 1];
  const span =
    oldest && newest ? tapeSpanDays(oldest.soldAt, newest.soldAt) : DEFAULT_SPAN_DAYS;
  const trend =
    oldest && newest && oldest !== newest && oldest.price > 0
      ? newest.price / oldest.price - 1
      : (priced.playerIndexMove ?? 0);
  const dispersion = priced.signals.dispersion;
  const vol = dispersion != null && dispersion > 0 ? dispersion : STAND_IN_VOL;
  const volNote =
    dispersion != null && dispersion > 0
      ? `Kept-comp volatility is ${formatSignedPct(dispersion)}.`
      : 'Dispersion was not available, so the width uses a 12% stand-in.';
  const subject = `${label} marks at ${formatUsd(priced.value)}. ${volNote}`;
  const bands = OUTLOOK_HORIZONS.map((horizon) =>
    projectBand({
      level: priced.value as number,
      trend,
      spanDays: span,
      vol,
      horizon,
      confidence: horizonConfidence(priced.confidence, horizon, dispersion),
      subject,
    }),
  );
  return { ...base, mark: priced.value, bands, unavailable: null };
}

function emptyIndex(id: string, label: string, reason: string): IndexOutlook {
  return {
    kind: 'index',
    id,
    label,
    level: null,
    changePct: null,
    bands: [],
    unavailable: reason,
    disclosure: DEMO_COMPS_DISCLOSURE,
  };
}

export function indexOutlook(indexId: string, nowMs: number = Date.now()): IndexOutlook {
  if (indexId.startsWith('player:')) {
    const name = indexId.slice('player:'.length);
    const row = listPlayerIndexes(nowMs).find((item) => item.player === name);
    if (!row) return emptyIndex(indexId, name || 'Player index', 'That player is not on the demo tape.');
    const level = row.series[row.series.length - 1]?.level ?? null;
    if (level == null) {
      return emptyIndex(indexId, `${row.player} index`, 'That player index does not have a level yet.');
    }
    const bands = bandsFromSeries(level, row.series, `${row.player} index moved ${formatSignedPct((row.changePct ?? 0) / 100)} on the demo tape.`);
    if (bands.length === 0) {
      return emptyIndex(indexId, `${row.player} index`, 'That player index needs two points before an outlook range.');
    }
    return {
      kind: 'index',
      id: indexId,
      label: `${row.player} index`,
      level,
      changePct: row.changePct,
      bands,
      unavailable: null,
      disclosure: DEMO_COMPS_DISCLOSURE,
    };
  }

  const row = listCategoryIndexes(nowMs).find((item) => item.id === indexId);
  if (!row) return emptyIndex(indexId, indexId, 'That index is not on the demo tape.');
  if (!row.supported) {
    return emptyIndex(indexId, row.name, row.reason ?? 'This index stays off.');
  }
  const level = row.series[row.series.length - 1]?.level ?? null;
  if (level == null) return emptyIndex(indexId, row.name, `${row.name} does not have a level yet.`);
  const bands = bandsFromSeries(
    level,
    row.series,
    `${row.name} moved ${formatSignedPct((row.changePct ?? 0) / 100)} on the demo tape.`,
  );
  if (bands.length === 0) {
    return emptyIndex(indexId, row.name, `${row.name} needs two points before an outlook range.`);
  }
  return {
    kind: 'index',
    id: row.id,
    label: row.name,
    level,
    changePct: row.changePct,
    bands,
    unavailable: null,
    disclosure: DEMO_COMPS_DISCLOSURE,
  };
}

export const CATEGORY_INDEX_IDS = ['nba-rookies', 'nfl-qbs', 'vintage-baseball', 'pokemon'] as const;
