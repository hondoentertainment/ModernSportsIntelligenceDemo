/**
 * Listings priced under Price Truth. The mark is `getCardValue` on the seeded
 * tape, with the seed median as last-known when that print is not on the tape.
 * Live eBay Browse results are merged only when the caller says the existing
 * flag is already on. This module does not flip it.
 */
import type { MarketComp, Sport, TargetWatchlist } from '../../types';
import { store } from '../dal/syncStore';
import { getCardValue } from '../pricing/getCardValue';
import type { Grader } from '../pricing/soldTape/schema';
import type { ResolvedLocalCardShow } from '../shows/localCardShowCatalog';
import type { ShopLine, ShowShoppingList } from '../shows/showShoppingList';

export const BELOW_COMPS_DISCLOSURE =
  'Demo listings compared with Price Truth on the seeded tape. Confidence is shown, and a low score is flagged. Not a live marketplace and not Market Movers, Card Ladder, or Sports Card Investor parity. Live asks stay behind the existing eBay Browse flag, which this screen does not turn on.';

/** Fallback Price Truth scores are 1 or 2. Those deals stay visible and flagged. */
export const LOW_CONFIDENCE_AT = 2;

/** A Great Deal is this far under the Price Truth mark. The desk can raise it. */
export const GREAT_DEAL_PCT = 20;

const KNOWN_GRADERS = new Set<Grader>(['PSA', 'BGS', 'SGC', 'CSG', 'CGC', 'HGA', 'RAW']);

export const DEAL_PIN_KEY = 'msi_deal_shopping_pins_v1';

export interface DealSeed {
  id: string;
  player: string;
  detail: string;
  year: number;
  setName: string;
  cardNumber: string;
  sport: Sport;
  grade: string;
  askUsd: number;
  compPrices: number[];
}

export interface BrowseSearchQuery {
  player: string;
  year: string;
  setName: string;
  cardNumber: string;
  grade: string;
}

export interface BelowCompDeal {
  id: string;
  player: string;
  detail: string;
  sport: Sport;
  grade: string;
  askUsd: number;
  compUsd: number;
  pctBelow: number;
  source: 'demo' | 'ebay-browse';
  salesData: MarketComp[];
  valuationLabel: string;
  confidence: 1 | 2 | 3 | 4 | 5;
  lowConfidence: boolean;
}

export interface DealFilters {
  player?: string;
  grade?: string;
  sport?: Sport | 'all';
  maxPrice?: number | null;
  minPrice?: number | null;
  /** `low` keeps flagged deals. `supported` hides them. */
  confidence?: 'all' | 'low' | 'supported';
  greatDealOnly?: boolean;
  greatDealPct?: number;
}

export interface BrowseSummary {
  itemId?: string;
  title?: string;
  price?: { value?: string };
}

export interface DealsFeedResult {
  deals: BelowCompDeal[];
  sourceLabel: string;
}

export interface DealPin {
  id: string;
  player: string;
  detail: string;
  sport: Sport;
  grade: string;
  askUsd: number;
  compUsd: number;
  pctBelow: number;
  savedAt: string;
}

export const DEMO_DEAL_SEEDS: readonly DealSeed[] = [
  {
    id: 'deal-ohtani',
    player: 'Shohei Ohtani',
    detail: '2018 Topps Update #150',
    year: 2018,
    setName: 'Update',
    cardNumber: '150',
    sport: 'Baseball',
    grade: 'PSA 10',
    askUsd: 1400,
    compPrices: [1800, 1850, 1920],
  },
  {
    id: 'deal-trout',
    player: 'Mike Trout',
    detail: '2011 Topps Update #US175',
    year: 2011,
    setName: 'Update',
    cardNumber: 'US175',
    sport: 'Baseball',
    grade: 'PSA 9',
    askUsd: 710,
    compPrices: [880, 920, 960],
  },
  {
    id: 'deal-tatum',
    player: 'Jayson Tatum',
    detail: '2024 Prizm #281',
    year: 2024,
    setName: 'Prizm',
    cardNumber: '281',
    sport: 'Basketball',
    grade: 'BGS 9.5',
    askUsd: 150,
    compPrices: [200, 220, 240],
  },
  {
    id: 'deal-wemby',
    player: 'Victor Wembanyama',
    detail: '2023 Prizm #136',
    year: 2023,
    setName: 'Prizm',
    cardNumber: '136',
    sport: 'Basketball',
    grade: 'PSA 10',
    askUsd: 1100,
    compPrices: [1400, 1480, 1560],
  },
  {
    id: 'deal-mahomes',
    player: 'Patrick Mahomes',
    detail: '2017 Prizm #269',
    year: 2017,
    setName: 'Prizm',
    cardNumber: '269',
    sport: 'Football',
    grade: 'SGC 10',
    askUsd: 2400,
    compPrices: [3000, 3100, 3280],
  },
  {
    id: 'deal-stroud',
    player: 'CJ Stroud',
    detail: '2023 Optic #201',
    year: 2023,
    setName: 'Optic',
    cardNumber: '201',
    sport: 'Football',
    grade: 'Raw',
    askUsd: 28,
    compPrices: [38, 42, 46],
  },
  {
    id: 'deal-judge-fair',
    player: 'Aaron Judge',
    detail: '2022 Topps Chrome #99',
    year: 2022,
    setName: 'Chrome',
    cardNumber: '99',
    sport: 'Baseball',
    grade: 'PSA 10',
    askUsd: 700,
    compPrices: [600, 640, 680],
  },
];

function roundPct(value: number): number {
  return Math.round(value * 10) / 10;
}

function medianPrice(prices: readonly number[]): number | null {
  const usable = prices.filter(price => Number.isFinite(price) && price > 0);
  if (usable.length === 0) return null;
  const sorted = [...usable].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function graderOf(grade: string): Grader | null {
  const head = grade.trim().split(/\s+/)[0]?.toUpperCase() ?? '';
  if (KNOWN_GRADERS.has(head as Grader)) return head as Grader;
  if (/raw/i.test(grade)) return 'RAW';
  return null;
}

function gradeOf(grade: string): string | null {
  if (/raw/i.test(grade)) return null;
  const match = grade.match(/(\d+(?:\.\d+)?)/);
  return match?.[1] ?? null;
}

export function isGreatDeal(deal: BelowCompDeal, threshold = GREAT_DEAL_PCT): boolean {
  return deal.pctBelow + 1e-9 >= threshold;
}

function salesFor(seed: Pick<DealSeed, 'detail' | 'compPrices'>, nowMs: number): MarketComp[] {
  const soldAt = new Date(nowMs - 10 * 24 * 60 * 60 * 1000).toISOString();
  return seed.compPrices.map((price, index) => ({
    title: `${seed.detail} comp ${index + 1}`,
    price,
    condition: 'Graded',
    soldAt,
  }));
}

export function scoreDealSeed(
  seed: DealSeed,
  nowMs: number = Date.now(),
  source: BelowCompDeal['source'] = 'demo'
): BelowCompDeal | null {
  const salesData = salesFor(seed, nowMs);
  const lastKnown = medianPrice(seed.compPrices);
  const priced = getCardValue(seed.id, {
    player: seed.player,
    grader: graderOf(seed.grade),
    grade: gradeOf(seed.grade),
    ...(lastKnown != null ? { lastKnown } : {}),
    nowMs,
  });
  if (priced.value == null || priced.value <= 0 || seed.askUsd >= priced.value) return null;
  const pctBelow = roundPct(((priced.value - seed.askUsd) / priced.value) * 100);
  if (pctBelow <= 0) return null;
  return {
    id: seed.id,
    player: seed.player,
    detail: seed.detail,
    sport: seed.sport,
    grade: seed.grade,
    askUsd: seed.askUsd,
    compUsd: priced.value,
    pctBelow,
    source,
    salesData,
    valuationLabel: `Price Truth · confidence ${priced.confidence} of 5`,
    confidence: priced.confidence,
    lowConfidence: priced.confidence <= LOW_CONFIDENCE_AT,
  };
}

export function demoDeals(nowMs: number = Date.now()): BelowCompDeal[] {
  return DEMO_DEAL_SEEDS.map(seed => scoreDealSeed(seed, nowMs)).filter(
    (row): row is BelowCompDeal => row != null
  );
}

export function filterDeals(
  deals: readonly BelowCompDeal[],
  filters: DealFilters
): BelowCompDeal[] {
  const player = filters.player?.trim().toLowerCase() ?? '';
  const grade = filters.grade?.trim().toLowerCase() ?? '';
  const max = filters.maxPrice;
  const min = filters.minPrice;
  const greatAt = filters.greatDealPct ?? GREAT_DEAL_PCT;
  return deals.filter(deal => {
    if (
      player &&
      !deal.player.toLowerCase().includes(player) &&
      !deal.detail.toLowerCase().includes(player)
    ) {
      return false;
    }
    if (grade && grade !== 'all' && !deal.grade.toLowerCase().includes(grade)) return false;
    if (filters.sport && filters.sport !== 'all' && deal.sport !== filters.sport) return false;
    if (typeof max === 'number' && Number.isFinite(max) && deal.askUsd > max) return false;
    if (typeof min === 'number' && Number.isFinite(min) && deal.askUsd < min) return false;
    if (filters.confidence === 'low' && !deal.lowConfidence) return false;
    if (filters.confidence === 'supported' && deal.lowConfidence) return false;
    if (filters.greatDealOnly && !isGreatDeal(deal, greatAt)) return false;
    return true;
  });
}

function leagueFor(sport: Sport): TargetWatchlist['league'] {
  if (sport === 'Baseball') return 'MLB';
  if (sport === 'Basketball') return 'NBA';
  if (sport === 'Football') return 'NFL';
  return 'Other';
}

export function dealToTargetDraft(
  deal: BelowCompDeal
): Omit<TargetWatchlist, 'id' | 'createdAt' | 'status'> {
  return {
    player: deal.player,
    cardDescription: `${deal.detail} · ${deal.grade}`,
    priority: 'High',
    targetPrice: deal.askUsd,
    currentMarketPrice: deal.compUsd,
    notes: 'Saved from the demo deals feed for the card-show shopping list.',
    sport: deal.sport,
    league: leagueFor(deal.sport),
    salesData: deal.salesData,
    pricingRationale: `${deal.pctBelow.toFixed(1)}% under ${deal.valuationLabel}. ${BELOW_COMPS_DISCLOSURE}`,
  };
}

function isPin(value: unknown): value is DealPin {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<DealPin>;
  return (
    typeof row.id === 'string' &&
    typeof row.player === 'string' &&
    typeof row.detail === 'string' &&
    typeof row.sport === 'string' &&
    typeof row.grade === 'string' &&
    typeof row.askUsd === 'number' &&
    typeof row.compUsd === 'number' &&
    typeof row.pctBelow === 'number' &&
    typeof row.savedAt === 'string'
  );
}

export function readDealPins(): DealPin[] {
  const raw = store.get<unknown>(DEAL_PIN_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(isPin);
}

export function readDealPinStamp(): string {
  return readDealPins()
    .map(pin => pin.id)
    .join('|');
}

export function saveDealPin(deal: BelowCompDeal, now: Date = new Date()): DealPin[] {
  const pin: DealPin = {
    id: deal.id,
    player: deal.player,
    detail: deal.detail,
    sport: deal.sport,
    grade: deal.grade,
    askUsd: deal.askUsd,
    compUsd: deal.compUsd,
    pctBelow: deal.pctBelow,
    savedAt: now.toISOString(),
  };
  const rest = readDealPins().filter(row => row.id !== pin.id);
  const next = [pin, ...rest].slice(0, 40);
  store.set(DEAL_PIN_KEY, next);
  return next;
}

function norm(value: string): string {
  return value.trim().toLowerCase();
}

export function appendSavedDealPins(
  list: ShowShoppingList,
  show: ResolvedLocalCardShow
): ShowShoppingList {
  const pins = readDealPins().filter(pin => show.sports.includes(pin.sport));
  if (pins.length === 0) return list;
  const buys: ShopLine[] = [...list.buys];
  for (const pin of pins) {
    const duplicate = buys.some(
      row =>
        row.side === 'buy' &&
        norm(row.player) === norm(pin.player) &&
        norm(row.detail).includes(norm(pin.detail))
    );
    if (duplicate) continue;
    buys.push({
      id: `${show.id}:deal:${pin.id}`,
      showId: show.id,
      kind: 'deal-feed',
      side: 'buy',
      player: pin.player,
      detail: `${pin.detail} · ${pin.grade}`,
      sport: pin.sport,
      targetBuyUsd: pin.askUsd,
      marketMarkUsd: pin.compUsd,
      collectorCeilingUsd: pin.askUsd,
      priceSource: 'Demo deals feed',
      tapeLabel: list.tapeLabel,
      why: `Saved from the deals feed at ${pin.pctBelow.toFixed(1)}% under the seeded comp. Not a live listing.`,
      cardId: null,
      targetId: null,
      copies: null,
      extraCopies: null,
    });
  }
  if (buys.length === list.buys.length) return list;
  return {
    ...list,
    buys,
    emptyReason: null,
  };
}

/** A browse title has to name this player, year, set, number, and grade. */
export function browseTitleMatchesSeed(
  title: string,
  seed: Pick<DealSeed, 'player' | 'year' | 'setName' | 'cardNumber' | 'grade'>
): boolean {
  const hay = title.toLowerCase();
  const playerOk = seed.player
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every(token => hay.includes(token));
  if (!playerOk) return false;
  if (!hay.includes(String(seed.year))) return false;
  if (!hay.includes(seed.setName.toLowerCase())) return false;
  if (!hay.includes(seed.cardNumber.toLowerCase())) return false;
  if (seed.grade.toLowerCase() === 'raw') return !/\b(psa|bgs|sgc|csg)\b/.test(hay);
  return hay.includes(seed.grade.toLowerCase());
}

export function dealsFromBrowseSummaries(input: {
  summaries: BrowseSummary[];
  seed: DealSeed;
  nowMs?: number;
}): BelowCompDeal[] {
  const nowMs = input.nowMs ?? Date.now();
  const rows: BelowCompDeal[] = [];
  input.summaries.forEach((summary, index) => {
    const title = summary.title?.trim() || '';
    if (!browseTitleMatchesSeed(title, input.seed)) return;
    const ask = Number(summary.price?.value);
    if (!Number.isFinite(ask) || ask <= 0) return;
    const scored = scoreDealSeed(
      {
        ...input.seed,
        id: `ebay-${summary.itemId || index}-${input.seed.id}`,
        detail: title,
        askUsd: ask,
      },
      nowMs,
      'ebay-browse'
    );
    if (scored) rows.push(scored);
  });
  return rows;
}

export async function loadDealsFeed(options?: {
  ebayLive?: boolean;
  search?: (query: BrowseSearchQuery) => Promise<BrowseSummary[]>;
  nowMs?: number;
}): Promise<DealsFeedResult> {
  const nowMs = options?.nowMs ?? Date.now();
  const demo = demoDeals(nowMs);
  if (!options?.ebayLive || !options.search) {
    return {
      deals: demo,
      sourceLabel: 'Demo listings. The eBay Browse flag is off, so nothing here is a live ask.',
    };
  }
  try {
    const extra: BelowCompDeal[] = [];
    for (const seed of DEMO_DEAL_SEEDS) {
      const summaries = await options.search({
        player: seed.player,
        year: String(seed.year),
        setName: seed.setName,
        cardNumber: seed.cardNumber,
        grade: seed.grade,
      });
      extra.push(...dealsFromBrowseSummaries({ summaries, seed, nowMs }));
    }
    const seen = new Set(demo.map(row => row.id));
    const merged = [...demo];
    for (const row of extra) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      merged.push(row);
    }
    return {
      deals: merged,
      sourceLabel:
        'eBay Browse flag is already on. Those asks are merged with the demo feed and still are not Market Movers parity.',
    };
  } catch {
    return {
      deals: demo,
      sourceLabel: 'eBay Browse was requested and failed. Showing the demo feed only.',
    };
  }
}
