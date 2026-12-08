/**
 * Pricing math for the sold-comp tape.
 * Tukey fences drop outliers, recency weights the rest, and a thin card
 * falls back to its last known price scaled by that player's index move.
 */
import { formatUsd } from './format';
import type { Grader, SoldComp, SoldCompSource } from './schema';
import { DEMO_COMP_SOURCE, DEMO_COMPS_DISCLOSURE } from './schema';

export const RECENCY_HALF_LIFE_DAYS = 30;
export const STALE_AFTER_DAYS = 90;
export const TUKEY_MULTIPLIER = 1.5;
export const MIN_COMPS_TO_TRIM = 4;
export const COUNT_FULL_AT = 5;
export const COUNT_HALF_AT = 2;
export const DISPERSION_FULL_AT = 0.15;
export const DISPERSION_HALF_AT = 0.35;
export const GRADE_HALF_AT = 0.5;
export const FALLBACK_CONFIDENCE_CAP = 2;
const DAY_MS = 24 * 60 * 60 * 1000;
const FUTURE_SLACK_MS = 12 * 60 * 60 * 1000;

export type PriceBadge = 'live' | 'stale' | 'demo';
export type PriceMethod = 'weighted-comps' | 'index-scaled-fallback' | 'unavailable';

export interface PriceSignals {
  compCount: number;
  newestAgeDays: number | null;
  dispersion: number | null;
  gradeMatch: number;
}

export interface CardValueQuery {
  cardId: string;
  player?: string;
  grader?: Grader | null;
  grade?: string | null;
  lastKnown?: number | null;
  nowMs?: number;
  /** Sale keys left out of the mark, combined with on-device review exclusions. */
  excludeSaleKeys?: readonly string[];
  /** Skip on-device review exclusions. Explicit `excludeSaleKeys` still apply. */
  ignoreStoredExclusions?: boolean;
}

export interface NotedSale {
  comp: SoldComp;
  note: string;
}

export interface LiquidityRead {
  sales30: number;
  sales90: number;
}

export interface ConfidencePart {
  id: 'count' | 'recency' | 'dispersion' | 'grade';
  label: string;
  score: 0 | 0.5 | 1;
  detail: string;
}

export interface ConfidenceBreakdown {
  parts: readonly ConfidencePart[];
  raw: number;
  confidence: 1 | 2 | 3 | 4 | 5;
  fallbackCapped: boolean;
  summary: string;
}

export interface CardValue {
  cardId: string;
  value: number | null;
  confidence: 1 | 2 | 3 | 4 | 5;
  signals: PriceSignals;
  badge: PriceBadge;
  badgeLabel: string;
  method: PriceMethod;
  comps: SoldComp[];
  excludedOutliers: SoldComp[];
  outlierNotes: NotedSale[];
  /** Sales removed by an on-device comp review. Empty until `getCardValue` applies one. */
  userExcluded: NotedSale[];
  confidenceBreakdown: ConfidenceBreakdown;
  liquidity: LiquidityRead;
  source: SoldCompSource;
  playerIndexMove: number | null;
  asOf: string;
  disclosure: string;
}

export function soldAtMs(soldAt: string): number | null {
  const ts = Date.parse(soldAt);
  return Number.isNaN(ts) ? null : ts;
}

export function ageDays(soldAt: string, nowMs: number): number | null {
  const ts = soldAtMs(soldAt);
  if (ts == null) return null;
  return Math.max(0, (nowMs - ts) / DAY_MS);
}

/** Newer sales weigh more. Weight is 1 on the as-of instant and halves every 30 days. */
export function recencyWeight(soldAt: string, nowMs: number): number {
  const age = ageDays(soldAt, nowMs);
  if (age == null) return 0;
  return 2 ** (-age / RECENCY_HALF_LIFE_DAYS);
}

function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const low = sorted[lo] ?? sorted[0] ?? 0;
  const high = sorted[hi] ?? low;
  if (lo === hi) return low;
  return low * (hi - pos) + high * (pos - lo);
}

export function tukeyFences(prices: readonly number[]): { lower: number; upper: number } {
  if (prices.length < MIN_COMPS_TO_TRIM) return { lower: Number.NEGATIVE_INFINITY, upper: Number.POSITIVE_INFINITY };
  const sorted = [...prices].sort((a, b) => a - b);
  const q1 = quantile(sorted, 0.25);
  const q3 = quantile(sorted, 0.75);
  const iqr = q3 - q1;
  return { lower: q1 - TUKEY_MULTIPLIER * iqr, upper: q3 + TUKEY_MULTIPLIER * iqr };
}

function isDated(comp: SoldComp, nowMs: number): boolean {
  const ts = soldAtMs(comp.soldAt);
  if (ts == null || !Number.isFinite(comp.price) || comp.price <= 0) return false;
  return ts <= nowMs + FUTURE_SLACK_MS;
}

const OPEN_FENCE = { lower: Number.NEGATIVE_INFINITY, upper: Number.POSITIVE_INFINITY };

export function splitOutliers(
  comps: readonly SoldComp[],
  nowMs: number,
): { kept: SoldComp[]; outliers: SoldComp[]; fences: { lower: number; upper: number } } {
  const usable = comps.filter((comp) => isDated(comp, nowMs));
  if (usable.length < MIN_COMPS_TO_TRIM) return { kept: usable, outliers: [], fences: OPEN_FENCE };
  const fences = tukeyFences(usable.map((comp) => comp.price));
  const kept: SoldComp[] = [];
  const outliers: SoldComp[] = [];
  for (const comp of usable) {
    if (comp.price < fences.lower || comp.price > fences.upper) outliers.push(comp);
    else kept.push(comp);
  }
  if (kept.length === 0) return { kept: usable, outliers: [], fences };
  return { kept, outliers, fences };
}

/** Plain-language reason a Tukey fence removed a sale. */
export function whyDropped(price: number, fences: { lower: number; upper: number }): string {
  if (price > fences.upper && Number.isFinite(fences.upper)) {
    return `Why dropped: ${formatUsd(price)} is above the Tukey fence at ${formatUsd(fences.upper)} (${TUKEY_MULTIPLIER}× the interquartile range).`;
  }
  if (price < fences.lower && Number.isFinite(fences.lower)) {
    return `Why dropped: ${formatUsd(price)} is below the Tukey fence at ${formatUsd(fences.lower)} (${TUKEY_MULTIPLIER}× the interquartile range).`;
  }
  return 'Why dropped: the sale sits outside the Tukey fence.';
}

export function liquidityFromComps(comps: readonly SoldComp[], nowMs: number): LiquidityRead {
  let sales30 = 0;
  let sales90 = 0;
  for (const comp of comps) {
    const age = ageDays(comp.soldAt, nowMs);
    if (age == null) continue;
    if (age <= STALE_AFTER_DAYS) sales90 += 1;
    if (age <= RECENCY_HALF_LIFE_DAYS) sales30 += 1;
  }
  return { sales30, sales90 };
}

export function explainConfidence(input: PriceSignals & { fallback: boolean }): ConfidenceBreakdown {
  const count = halfOrFull(input.compCount >= COUNT_FULL_AT, input.compCount >= COUNT_HALF_AT);
  const age = input.newestAgeDays;
  const recency = halfOrFull(age != null && age <= RECENCY_HALF_LIFE_DAYS, age != null && age <= STALE_AFTER_DAYS);
  const dispersion = halfOrFull(
    input.dispersion != null && input.dispersion <= DISPERSION_FULL_AT,
    input.dispersion != null && input.dispersion <= DISPERSION_HALF_AT,
  );
  const grade = halfOrFull(input.gradeMatch >= 0.999, input.gradeMatch >= GRADE_HALF_AT);
  const raw = 1 + count + recency + dispersion + grade;
  const rounded = Math.round(raw);
  const clamped = Math.min(5, Math.max(1, rounded)) as 1 | 2 | 3 | 4 | 5;
  const fallbackCapped = input.fallback && clamped > FALLBACK_CONFIDENCE_CAP;
  const confidence = (input.fallback ? Math.min(clamped, FALLBACK_CONFIDENCE_CAP) : clamped) as 1 | 2 | 3 | 4 | 5;
  const parts: ConfidencePart[] = [
    {
      id: 'count',
      label: 'Comp count',
      score: count,
      detail: `${input.compCount} kept sales. Full credit at ${COUNT_FULL_AT} or more, half credit at ${COUNT_HALF_AT} or more.`,
    },
    {
      id: 'recency',
      label: 'Recency',
      score: recency,
      detail:
        age == null
          ? 'No dated kept sale.'
          : `Newest kept sale is ${Math.round(age)} days old. Full credit within ${RECENCY_HALF_LIFE_DAYS} days, half credit within ${STALE_AFTER_DAYS} days.`,
    },
    {
      id: 'dispersion',
      label: 'Dispersion',
      score: dispersion,
      detail:
        input.dispersion == null
          ? 'Not enough kept sales to measure dispersion.'
          : `Coefficient of variation is ${input.dispersion.toFixed(2)}. Full credit at or under ${DISPERSION_FULL_AT}, half credit at or under ${DISPERSION_HALF_AT}.`,
    },
    {
      id: 'grade',
      label: 'Grade match',
      score: grade,
      detail: `Grade match is ${Math.round(input.gradeMatch * 100)}%. Full credit when every kept sale matches, half credit at ${Math.round(GRADE_HALF_AT * 100)}% or more.`,
    },
  ];
  const formula = `1 + ${count} + ${recency} + ${dispersion} + ${grade} = ${raw}, rounded to ${rounded}.`;
  const summary = fallbackCapped
    ? `${formula} A fallback mark is capped at ${FALLBACK_CONFIDENCE_CAP}, so the score is ${confidence}.`
    : `${formula} The score is ${confidence} of 5.`;
  return { parts, raw, confidence, fallbackCapped, summary };
}

export function weightedMedian(points: readonly { price: number; weight: number }[]): number | null {
  const usable = points.filter((point) => point.price > 0 && point.weight > 0 && Number.isFinite(point.price));
  if (usable.length === 0) return null;
  const sorted = [...usable].sort((a, b) => a.price - b.price || b.weight - a.weight);
  const total = sorted.reduce((sum, point) => sum + point.weight, 0);
  let acc = 0;
  for (const point of sorted) {
    acc += point.weight;
    if (acc >= total / 2) return point.price;
  }
  return sorted[sorted.length - 1]?.price ?? null;
}

export function coefficientOfVariation(prices: readonly number[]): number | null {
  if (prices.length < 2) return null;
  const mean = prices.reduce((sum, price) => sum + price, 0) / prices.length;
  if (!(mean > 0)) return null;
  const variance = prices.reduce((sum, price) => sum + (price - mean) ** 2, 0) / prices.length;
  return Math.sqrt(variance) / mean;
}

function halfOrFull(full: boolean, half: boolean): 0 | 0.5 | 1 {
  if (full) return 1;
  if (half) return 0.5;
  return 0;
}

export function confidenceFromSignals(input: PriceSignals & { fallback: boolean }): 1 | 2 | 3 | 4 | 5 {
  return explainConfidence(input).confidence;
}

/**
 * Live is only for a non-demo source. The demo tape stays Demo, including when
 * its newest sale is outside the freshness window.
 */
export function priceBadge(source: SoldCompSource, stale: boolean): { badge: PriceBadge; badgeLabel: string } {
  if (source === DEMO_COMP_SOURCE) {
    return { badge: 'demo', badgeLabel: stale ? 'Demo · stale' : 'Demo' };
  }
  if (stale) return { badge: 'stale', badgeLabel: 'Stale' };
  return { badge: 'live', badgeLabel: 'Live' };
}

function byDate(a: SoldComp, b: SoldComp): number {
  return a.soldAt.localeCompare(b.soldAt) || a.cardId.localeCompare(b.cardId);
}

function gradesMatch(comp: SoldComp, grader: Grader | null, grade: string | null): boolean {
  if (!grader || comp.grader !== grader) return false;
  return (comp.grade ?? '') === (grade ?? '');
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function groupCards(comps: readonly SoldComp[]): Map<string, SoldComp[]> {
  const grouped = new Map<string, SoldComp[]>();
  for (const comp of comps) {
    const list = grouped.get(comp.cardId);
    if (list) list.push(comp);
    else grouped.set(comp.cardId, [comp]);
  }
  return grouped;
}

export function printMove(comps: readonly SoldComp[], nowMs: number): { from: number; to: number; move: number } | null {
  const { kept } = splitOutliers(comps, nowMs);
  if (kept.length < 2) return null;
  const sorted = [...kept].sort(byDate);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (!first || !last || !(first.price > 0)) return null;
  return { from: first.price, to: last.price, move: last.price / first.price - 1 };
}

function playerIndexMove(
  comps: readonly SoldComp[],
  player: string,
  excludeCardId: string,
  nowMs: number,
): number | null {
  const name = player.trim().toLowerCase();
  if (!name) return null;
  const grouped = groupCards(comps);
  const moves: number[] = [];
  for (const [cardId, rows] of grouped) {
    if (cardId === excludeCardId) continue;
    const sample = rows[0];
    if (!sample || sample.player.trim().toLowerCase() !== name) continue;
    const printed = printMove(rows, nowMs);
    if (printed) moves.push(printed.move);
  }
  if (moves.length === 0) return null;
  return moves.reduce((sum, move) => sum + move, 0) / moves.length;
}

function tapeNote(source: SoldCompSource): string {
  if (source === DEMO_COMP_SOURCE) return DEMO_COMPS_DISCLOSURE;
  return 'Sold comps from a connected source. This is not a Market Movers or Card Ladder feed.';
}

function methodDisclosure(method: PriceMethod, scaled: boolean, source: SoldCompSource): string {
  const note = tapeNote(source);
  if (method === 'weighted-comps') return `Recency-weighted median after Tukey fences. ${note}`;
  if (method === 'index-scaled-fallback' && scaled) {
    return `Thin tape: last known price scaled by the player-index move. ${note}`;
  }
  if (method === 'index-scaled-fallback') {
    return `No sold comps to weight, and no player index to scale. Last known price is unscaled. ${note}`;
  }
  return `No sold comps and no last known price. ${note}`;
}

export function priceFromComps(comps: readonly SoldComp[], query: CardValueQuery): CardValue {
  const nowMs = query.nowMs ?? Date.now();
  const mine = comps.filter((comp) => comp.cardId === query.cardId);
  const identity = mine[0];
  const player = query.player ?? identity?.player ?? '';
  const grader = query.grader === undefined ? (identity?.grader ?? null) : query.grader;
  const grade = query.grade === undefined ? (identity?.grade ?? null) : query.grade;
  const gradeRequested = query.grader !== undefined || identity != null;
  const { kept, outliers, fences } = splitOutliers(mine, nowMs);
  const sortedKept = [...kept].sort(byDate);
  const newest = sortedKept[sortedKept.length - 1];
  const newestAgeDays = newest ? ageDays(newest.soldAt, nowMs) : null;
  const dispersion = coefficientOfVariation(sortedKept.map((comp) => comp.price));
  const gradeMatch =
    !gradeRequested ? 1 : sortedKept.length === 0 ? 0 : sortedKept.filter((comp) => gradesMatch(comp, grader, grade)).length / sortedKept.length;
  const source = sortedKept[0]?.source ?? identity?.source ?? DEMO_COMP_SOURCE;
  const stale = newestAgeDays != null && newestAgeDays > STALE_AFTER_DAYS;
  const badge = priceBadge(source, stale);
  const signals: PriceSignals = {
    compCount: sortedKept.length,
    newestAgeDays,
    dispersion,
    gradeMatch,
  };

  const sortedOutliers = [...outliers].sort(byDate);
  const base = {
    cardId: query.cardId,
    signals,
    ...badge,
    comps: [...sortedKept].reverse(),
    excludedOutliers: sortedOutliers,
    outlierNotes: sortedOutliers.map((comp) => ({ comp, note: whyDropped(comp.price, fences) })),
    userExcluded: [] as NotedSale[],
    liquidity: liquidityFromComps(sortedKept, nowMs),
    source,
    asOf: new Date(nowMs).toISOString(),
  };

  if (sortedKept.length >= 2) {
    const value = weightedMedian(sortedKept.map((comp) => ({ price: comp.price, weight: recencyWeight(comp.soldAt, nowMs) })));
    const confidenceBreakdown = explainConfidence({ ...signals, fallback: false });
    return {
      ...base,
      value: value == null ? null : roundMoney(value),
      confidence: confidenceBreakdown.confidence,
      confidenceBreakdown,
      method: value == null ? 'unavailable' : 'weighted-comps',
      playerIndexMove: null,
      disclosure: methodDisclosure(value == null ? 'unavailable' : 'weighted-comps', false, source),
    };
  }

  const printed = sortedKept[0]?.price ?? null;
  const lastKnown = query.lastKnown != null && query.lastKnown > 0 ? query.lastKnown : printed;
  const move = playerIndexMove(comps, player, query.cardId, nowMs);
  if (lastKnown == null) {
    const confidenceBreakdown = explainConfidence({ ...signals, fallback: true });
    return {
      ...base,
      value: null,
      confidence: confidenceBreakdown.confidence,
      confidenceBreakdown,
      method: 'unavailable',
      playerIndexMove: move,
      disclosure: methodDisclosure('unavailable', false, source),
    };
  }
  const scaled = move != null;
  const value = roundMoney(lastKnown * (1 + (move ?? 0)));
  const confidenceBreakdown = explainConfidence({ ...signals, fallback: true });
  return {
    ...base,
    value,
    confidence: confidenceBreakdown.confidence,
    confidenceBreakdown,
    method: 'index-scaled-fallback',
    playerIndexMove: move,
    disclosure: methodDisclosure('index-scaled-fallback', scaled, source),
  };
}
