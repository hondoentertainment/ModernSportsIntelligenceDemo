/**
 * Grade / player / variation price-ratio intelligence.
 * Uses local marks + sold-comp titles when present. Missing grades and thin
 * tape stay labeled — heuristic only, not live PSA or Market Movers parity.
 */
import type { CardInventory, MarketComp } from '../../types';
import { extractGradeCompMedian, PSA9_MULTIPLIER, PSA10_MULTIPLIER } from './gradingRoiLite';
import { preferredValueForCard, isThinCompSet } from '../pricing/compConsensus';
import { getCardValue } from '../pricing/getCardValue';
import { listTapeCards } from '../pricing/soldTape/universe';

export const RATIO_INTELLIGENCE_DISCLOSURE =
  'Grade / player / variation price ratios from local marks plus sold-comp titles when present. Missing grades and thin tape stay labeled — heuristic only, not live PSA or Sports Card Investor / Market Movers parity.';

export const THIN_RATIO_COMPS = 2;

export type RatioSource = 'comps' | 'heuristic' | 'mixed';
export type VariationKind = 'base' | 'parallel' | 'auto' | 'numbered';
export type MissingGrade = 'raw' | 'psa9' | 'psa10';

export interface GradeRatioRow {
  cardId: string;
  player: string;
  year: number;
  set: string;
  rawMark: number | null;
  psa9: number | null;
  psa10: number | null;
  psa10Over9: number | null;
  psa9OverRaw: number | null;
  psa10OverRaw: number | null;
  source: RatioSource;
  thinTape: boolean;
  missingGrades: MissingGrade[];
  rationale: string;
}

export interface PlayerRatioCard {
  cardId: string;
  label: string;
  mark: number;
}

export interface PlayerRatioRow {
  player: string;
  cards: PlayerRatioCard[];
  highOverLow: number | null;
  medianMark: number;
  thinTape: boolean;
  rationale: string;
}

export interface VariationRatioRow {
  familyKey: string;
  player: string;
  year: number;
  set: string;
  baseMark: number | null;
  variationKind: VariationKind;
  variationMark: number;
  variationCardId: string;
  variationLabel: string;
  ratioVsBase: number | null;
  thinTape: boolean;
  rationale: string;
}

export interface RatioIntelligenceReport {
  grades: GradeRatioRow[];
  players: PlayerRatioRow[];
  variations: VariationRatioRow[];
  thinCount: number;
  heuristicCount: number;
  disclosure: string;
}

function usableMark(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function ratio(numerator: number | null, denominator: number | null): number | null {
  if (numerator == null || denominator == null || denominator <= 0) return null;
  return Math.round((numerator / denominator) * 100) / 100;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function activeCards(inventory: CardInventory[]): CardInventory[] {
  return inventory.filter((card) => card.status !== 'sold');
}

function rawFromComps(sales: MarketComp[] | undefined): number | null {
  if (!sales || sales.length === 0) return null;
  const prices = sales
    .filter((row) => {
      const title = row.title ?? '';
      return /raw|ungraded|nm-mt|near mint/i.test(title) && !/psa\s*(9|10)\b/i.test(title);
    })
    .map((row) => {
      const total = typeof row.totalPrice === 'number' ? row.totalPrice : NaN;
      if (Number.isFinite(total) && total > 0) return total;
      return Number.isFinite(row.price) && row.price > 0 ? row.price : 0;
    })
    .filter((price) => price > 0);
  if (prices.length === 0) return null;
  return median(prices);
}

export function parseGradeNumber(grade?: string): number | null {
  if (!grade) return null;
  const match = String(grade).match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

export function variationKind(card: Pick<CardInventory, 'set' | 'manufacturer' | 'cardNumber' | 'notes' | 'condition' | 'isAutographed'>): VariationKind {
  const hay = `${card.set} ${card.manufacturer} ${card.cardNumber} ${card.notes ?? ''} ${card.condition}`;
  if (card.isAutographed || /auto|autograph/i.test(hay)) return 'auto';
  if (/#\/\d+|numbered|\/\d{1,4}\b/i.test(hay)) return 'numbered';
  if (/refractor|prizm|parallel|silver|gold|wave|shimmer|rainbow|speckle/i.test(hay)) return 'parallel';
  return 'base';
}

export function gradeRatioForCard(card: CardInventory): GradeRatioRow | null {
  if (card.status === 'sold') return null;

  const preferred = usableMark(preferredValueForCard(card) || card.currentValue || card.purchasePrice);
  const psa9Comp = extractGradeCompMedian(card.salesData, 9);
  const psa10Comp = extractGradeCompMedian(card.salesData, 10);
  const rawComp = rawFromComps(card.salesData);
  const gradeNum = parseGradeNumber(card.grade);
  const thinTape = isThinCompSet(card.salesData);

  let rawMark = rawComp;
  let psa9 = psa9Comp;
  let psa10 = psa10Comp;
  let usedHeuristic = false;
  let usedComps = psa9Comp != null || psa10Comp != null || rawComp != null;

  if (card.isGraded && gradeNum != null && preferred != null) {
    if (gradeNum >= 10 && psa10 == null) psa10 = preferred;
    else if (gradeNum >= 9 && gradeNum < 10 && psa9 == null) psa9 = preferred;
  }

  if (!card.isGraded && rawMark == null && preferred != null) {
    rawMark = preferred;
  }

  if (psa9 == null && rawMark != null) {
    psa9 = Math.round(rawMark * PSA9_MULTIPLIER * 100) / 100;
    usedHeuristic = true;
  }
  if (psa10 == null && rawMark != null) {
    psa10 = Math.round(rawMark * PSA10_MULTIPLIER * 100) / 100;
    usedHeuristic = true;
  }
  if (rawMark == null && psa9 != null && !usedHeuristic) {
    rawMark = Math.round((psa9 / PSA9_MULTIPLIER) * 100) / 100;
    usedHeuristic = true;
  }

  const missingGrades: MissingGrade[] = [];
  if (rawMark == null) missingGrades.push('raw');
  if (psa9 == null) missingGrades.push('psa9');
  if (psa10 == null) missingGrades.push('psa10');

  if (preferred == null && psa9 == null && psa10 == null && rawMark == null) return null;

  const source: RatioSource = usedHeuristic && usedComps ? 'mixed' : usedHeuristic ? 'heuristic' : usedComps ? 'comps' : 'heuristic';
  const psa10Over9 = ratio(psa10, psa9);
  const psa9OverRaw = ratio(psa9, rawMark);
  const psa10OverRaw = ratio(psa10, rawMark);

  const rationale = missingGrades.length
    ? `Missing ${missingGrades.join(', ')} marks — ratio incomplete. ${thinTape ? 'Thin sold-comp tape. ' : ''}${usedHeuristic ? `Heuristic ${PSA9_MULTIPLIER}x / ${PSA10_MULTIPLIER}x used where comps are absent.` : 'No heuristic fill applied.'}`
    : usedHeuristic
      ? `Heuristic ${PSA9_MULTIPLIER}x / ${PSA10_MULTIPLIER}x fill where sold-comp titles omit a grade.${thinTape ? ' Thin tape.' : ''}`
      : `Sold-comp titles underpin the grade ladder.${thinTape ? ' Thin tape — treat ratios as directional.' : ''}`;

  return {
    cardId: card.id,
    player: card.player,
    year: card.year,
    set: card.set,
    rawMark,
    psa9,
    psa10,
    psa10Over9,
    psa9OverRaw,
    psa10OverRaw,
    source,
    thinTape: thinTape || usedHeuristic || missingGrades.length > 0,
    missingGrades,
    rationale,
  };
}

export function analyzeGradeRatios(inventory: CardInventory[], limit = 8): GradeRatioRow[] {
  return activeCards(inventory)
    .map((card) => gradeRatioForCard(card))
    .filter((row): row is GradeRatioRow => row != null)
    .sort((a, b) => (b.psa10Over9 ?? 0) - (a.psa10Over9 ?? 0))
    .slice(0, limit);
}

export function analyzePlayerRatios(inventory: CardInventory[], limit = 6): PlayerRatioRow[] {
  const groups = new Map<string, CardInventory[]>();
  for (const card of activeCards(inventory)) {
    const key = card.player.trim().toLowerCase();
    if (!key) continue;
    const list = groups.get(key) ?? [];
    list.push(card);
    groups.set(key, list);
  }

  const rows: PlayerRatioRow[] = [];
  for (const cards of groups.values()) {
    if (cards.length < 2) continue;
    const priced = cards
      .map((card) => {
        const mark = usableMark(preferredValueForCard(card) || card.currentValue || card.purchasePrice);
        if (mark == null) return null;
        return {
          cardId: card.id,
          label: `${card.year} ${card.set}`.trim(),
          mark,
          thin: isThinCompSet(card.salesData),
        };
      })
      .filter((row): row is NonNullable<typeof row> => row != null);
    if (priced.length < 2) continue;
    const marks = priced.map((row) => row.mark);
    const high = Math.max(...marks);
    const low = Math.min(...marks);
    rows.push({
      player: cards[0].player,
      cards: priced.map(({ cardId, label, mark }) => ({ cardId, label, mark })),
      highOverLow: ratio(high, low),
      medianMark: Math.round(median(marks) * 100) / 100,
      thinTape: priced.some((row) => row.thin) || priced.length < 3,
      rationale:
        priced.length < 3
          ? 'Only two priced siblings — player ratio is directional, not a deep book.'
          : `High/low mark across ${priced.length} holdings of ${cards[0].player}.`,
    });
  }

  return rows.sort((a, b) => (b.highOverLow ?? 0) - (a.highOverLow ?? 0)).slice(0, limit);
}

const VARIATION_SET_TOKENS =
  /\b(refractor|prizm|parallel|silver|gold|wave|shimmer|rainbow|speckle|auto|autograph|numbered)\b/gi;

export function variationFamilySet(set: string): string {
  return set
    .replace(VARIATION_SET_TOKENS, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function familyKey(card: CardInventory): string {
  return [card.player.trim().toLowerCase(), String(card.year), variationFamilySet(card.set)].join('|');
}

export function analyzeVariationRatios(inventory: CardInventory[], limit = 6): VariationRatioRow[] {
  const groups = new Map<string, CardInventory[]>();
  for (const card of activeCards(inventory)) {
    const key = familyKey(card);
    const list = groups.get(key) ?? [];
    list.push(card);
    groups.set(key, list);
  }

  const rows: VariationRatioRow[] = [];
  for (const [key, cards] of groups) {
    if (cards.length < 2) continue;
    const priced = cards
      .map((card) => {
        const mark = usableMark(preferredValueForCard(card) || card.currentValue || card.purchasePrice);
        if (mark == null) return null;
        return { card, mark, kind: variationKind(card), thin: isThinCompSet(card.salesData) };
      })
      .filter((row): row is NonNullable<typeof row> => row != null);
    if (priced.length < 2) continue;

    const bases = priced.filter((row) => row.kind === 'base');
    const variants = priced.filter((row) => row.kind !== 'base');
    const baseMark = bases.length > 0 ? median(bases.map((row) => row.mark)) : null;
    const compareAgainst = variants.length > 0 ? variants : priced.filter((row) => row !== priced.reduce((min, row) => (row.mark < min.mark ? row : min)));

    for (const variant of compareAgainst) {
      if (baseMark != null && variant.kind === 'base') continue;
      const vsBase = baseMark != null ? ratio(variant.mark, baseMark) : ratio(variant.mark, Math.min(...priced.map((row) => row.mark)));
      rows.push({
        familyKey: key,
        player: variant.card.player,
        year: variant.card.year,
        set: variant.card.set,
        baseMark,
        variationKind: variant.kind,
        variationMark: variant.mark,
        variationCardId: variant.card.id,
        variationLabel: `${variant.card.year} ${variant.card.set} ${variant.kind}`,
        ratioVsBase: vsBase,
        thinTape: variant.thin || baseMark == null,
        rationale:
          baseMark == null
            ? 'No base-variation sibling with a mark — comparing to the cheapest card in the family.'
            : `${variant.kind} vs base mark on the same player/year/set.`,
      });
    }
  }

  return rows.sort((a, b) => (b.ratioVsBase ?? 0) - (a.ratioVsBase ?? 0)).slice(0, limit);
}

export function buildRatioIntelligenceReport(inventory: CardInventory[]): RatioIntelligenceReport {
  const grades = analyzeGradeRatios(inventory);
  const players = analyzePlayerRatios(inventory);
  const variations = analyzeVariationRatios(inventory);
  return {
    grades,
    players,
    variations,
    thinCount: [...grades, ...players, ...variations].filter((row) => row.thinTape).length,
    heuristicCount: grades.filter((row) => row.source !== 'comps').length,
    disclosure: RATIO_INTELLIGENCE_DISCLOSURE,
  };
}

export const RATIO_DESK_DISCLOSURE =
  'Grade, player, and variation ratios on this book plus the seeded demo tape. Avg, median, std dev, min, and max describe that spread. An outlier versus the ratio links to the demo deals feed. Not live PSA, Market Movers, Card Ladder, or Sports Card Investor parity.';

export interface RatioStats {
  count: number;
  avg: number | null;
  median: number | null;
  stdDev: number | null;
  min: number | null;
  max: number | null;
}

export type RatioKind = 'grade' | 'player' | 'variation';

export interface RatioSample {
  id: string;
  label: string;
  player: string;
  kind: RatioKind;
  ratio: number;
}

export interface RatioDeskPoint {
  id: string;
  label: string;
  kind: RatioKind;
  ratio: number;
  outlierVsRatio: boolean;
  dealsHref: string;
}

export interface RatioDeskModel {
  disclosure: string;
  grade: RatioStats;
  player: RatioStats;
  variation: RatioStats;
  points: RatioDeskPoint[];
}

export interface PricedPrint {
  cardId: string;
  player: string;
  year: number;
  set: string;
  grade: string | null;
  mark: number | null;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function quantile(sorted: readonly number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const low = sorted[lo] as number;
  const high = sorted[hi] as number;
  if (lo === hi) return low;
  return low * (hi - pos) + high * (pos - lo);
}

export function ratioStats(values: readonly number[]): RatioStats {
  const clean = values.filter((value) => Number.isFinite(value) && value > 0);
  if (clean.length === 0) {
    return { count: 0, avg: null, median: null, stdDev: null, min: null, max: null };
  }
  const avg = clean.reduce((sum, value) => sum + value, 0) / clean.length;
  const variance = clean.reduce((sum, value) => sum + (value - avg) ** 2, 0) / clean.length;
  const sorted = [...clean].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const med = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  return {
    count: clean.length,
    avg: round2(avg),
    median: round2(med),
    stdDev: round2(Math.sqrt(variance)),
    min: round2(sorted[0] as number),
    max: round2(sorted[sorted.length - 1] as number),
  };
}

export function outlierKeys(samples: readonly RatioSample[]): Set<string> {
  const flagged = new Set<string>();
  const kinds: RatioKind[] = ['grade', 'player', 'variation'];
  for (const kind of kinds) {
    const rows = samples.filter((sample) => sample.kind === kind);
    if (rows.length < 4) continue;
    const sorted = rows.map((row) => row.ratio).sort((a, b) => a - b);
    const q1 = quantile(sorted, 0.25);
    const q3 = quantile(sorted, 0.75);
    const iqr = q3 - q1;
    if (iqr === 0) continue;
    const low = q1 - 1.5 * iqr;
    const high = q3 + 1.5 * iqr;
    for (const row of rows) {
      if (row.ratio < low || row.ratio > high) flagged.add(`${kind}:${row.id}`);
    }
  }
  return flagged;
}

export function samplesFromReport(report: RatioIntelligenceReport): RatioSample[] {
  const samples: RatioSample[] = [];
  for (const row of report.grades) {
    const pairs: Array<[string, string, number | null]> = [
      [`${row.cardId}-10-9`, `${row.player} 10/9`, row.psa10Over9],
      [`${row.cardId}-9-raw`, `${row.player} 9/raw`, row.psa9OverRaw],
      [`${row.cardId}-10-raw`, `${row.player} 10/raw`, row.psa10OverRaw],
    ];
    for (const [id, label, ratio] of pairs) {
      if (ratio == null) continue;
      samples.push({ id, label, player: row.player, kind: 'grade', ratio });
    }
  }
  for (const row of report.players) {
    if (row.highOverLow == null) continue;
    samples.push({
      id: `${row.player}-book`,
      label: `${row.player} holdings`,
      player: row.player,
      kind: 'player',
      ratio: row.highOverLow,
    });
  }
  for (const row of report.variations) {
    if (row.ratioVsBase == null) continue;
    samples.push({
      id: row.variationCardId,
      label: row.variationLabel,
      player: row.player,
      kind: 'variation',
      ratio: row.ratioVsBase,
    });
  }
  return samples;
}

function gradeRank(grade: string | null): number {
  return parseGradeNumber(grade ?? undefined) ?? 0;
}

function gradeLabel(grade: string | null): string {
  return grade == null ? 'raw' : grade;
}

export function ratioSamplesFromMarks(cards: readonly PricedPrint[]): RatioSample[] {
  const samples: RatioSample[] = [];
  const byPlayer = new Map<string, PricedPrint[]>();
  for (const card of cards) {
    const player = card.player.trim();
    if (!player) continue;
    if (card.mark == null || !(card.mark > 0)) continue;
    const key = player.toLowerCase();
    const list = byPlayer.get(key) ?? [];
    list.push({ ...card, player });
    byPlayer.set(key, list);
  }
  for (const group of byPlayer.values()) {
    if (group.length < 2) continue;
    const playerName = (group[0] as PricedPrint).player;
    const marks = group.map((card) => card.mark as number);
    const high = Math.max(...marks);
    const low = Math.min(...marks);
    samples.push({
      id: `${playerName.toLowerCase()}-spread`,
      label: `${playerName} high/low`,
      player: playerName,
      kind: 'player',
      ratio: round2(high / low),
    });
    const ranked = [...group].sort(
      (a, b) => gradeRank(a.grade) - gradeRank(b.grade) || a.cardId.localeCompare(b.cardId),
    );
    const floor = ranked[0] as PricedPrint;
    const ceiling = ranked[ranked.length - 1] as PricedPrint;
    if (gradeRank(ceiling.grade) !== gradeRank(floor.grade)) {
      samples.push({
        id: `${playerName.toLowerCase()}-grade`,
        label: `${playerName} grade ${gradeLabel(ceiling.grade)} / ${gradeLabel(floor.grade)}`,
        player: playerName,
        kind: 'grade',
        ratio: round2((ceiling.mark as number) / (floor.mark as number)),
      });
    }
    const byYear = new Map<number, PricedPrint[]>();
    for (const card of group) {
      const list = byYear.get(card.year) ?? [];
      list.push(card);
      byYear.set(card.year, list);
    }
    for (const yearGroup of byYear.values()) {
      const sets = new Set(yearGroup.map((card) => card.set.trim().toLowerCase()));
      if (sets.size < 2) continue;
      const sorted = [...yearGroup].sort(
        (a, b) => (a.mark as number) - (b.mark as number) || a.cardId.localeCompare(b.cardId),
      );
      const cheap = sorted[0] as PricedPrint;
      const rich = sorted[sorted.length - 1] as PricedPrint;
      samples.push({
        id: `${playerName.toLowerCase()}-${cheap.year}-variation`,
        label: `${playerName} ${rich.set} vs ${cheap.set}`,
        player: playerName,
        kind: 'variation',
        ratio: round2((rich.mark as number) / (cheap.mark as number)),
      });
    }
  }
  return samples;
}

export function compareRatioDeskPoints(a: RatioDeskPoint, b: RatioDeskPoint): number {
  if (a.kind !== b.kind) return a.kind.localeCompare(b.kind);
  if (a.outlierVsRatio !== b.outlierVsRatio) return a.outlierVsRatio ? -1 : 1;
  return b.ratio - a.ratio || a.label.localeCompare(b.label);
}

export function assembleRatioDesk(samples: readonly RatioSample[]): RatioDeskModel {
  const flagged = outlierKeys(samples);
  const points: RatioDeskPoint[] = samples.map((sample) => ({
    id: sample.id,
    label: sample.label,
    kind: sample.kind,
    ratio: sample.ratio,
    outlierVsRatio: flagged.has(`${sample.kind}:${sample.id}`),
    dealsHref: `/deals?player=${encodeURIComponent(sample.player)}`,
  }));
  points.sort(compareRatioDeskPoints);
  const ofKind = (kind: RatioKind) => samples.filter((sample) => sample.kind === kind).map((sample) => sample.ratio);
  return {
    disclosure: RATIO_DESK_DISCLOSURE,
    grade: ratioStats(ofKind('grade')),
    player: ratioStats(ofKind('player')),
    variation: ratioStats(ofKind('variation')),
    points,
  };
}

function tapePrints(nowMs: number): PricedPrint[] {
  return listTapeCards().map((card) => {
    const priced = getCardValue(card.cardId, {
      player: card.player,
      grader: card.grader,
      grade: card.grade,
      nowMs,
    });
    return {
      cardId: card.cardId,
      player: card.player,
      year: card.year,
      set: card.set,
      grade: card.grade,
      mark: priced.value,
    };
  });
}

export function buildRatioDesk(inventory: readonly CardInventory[], nowMs: number = Date.now()): RatioDeskModel {
  const fromBook = samplesFromReport(buildRatioIntelligenceReport([...inventory]));
  const fromTape = ratioSamplesFromMarks(tapePrints(nowMs));
  return assembleRatioDesk([...fromBook, ...fromTape]);
}
