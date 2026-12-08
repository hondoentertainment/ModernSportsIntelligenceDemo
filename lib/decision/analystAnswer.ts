/**
 * Deterministic analyst answers from the demo tape.
 * A configured server may rephrase through the existing Gemini proxy.
 * Demo sessions never call it. Citations stay on the seeded comps.
 */
import { z } from 'zod';
import { isActiveDemoSession } from '../demoSession';
import { getServerApiBaseUrl } from '../serverApi';
import { getCardValue } from '../pricing/getCardValue';
import { listCategoryIndexes, listPlayerIndexes } from '../pricing/soldTape/indexes';
import { SALE_TYPE_LABEL, type Grader } from '../pricing/soldTape/schema';
import { listTapeCards, popDemo, type TapeCard } from '../pricing/soldTape/universe';
import { NOT_FINANCIAL_ADVICE } from './sellSide';

export { NOT_FINANCIAL_ADVICE };

export const ANALYST_EXAMPLES = [
  'Should I sell my Wemby PSA 10?',
  'What is the Riley Greene tape saying?',
] as const;

const ALIASES: Readonly<Record<string, string>> = {
  wemby: 'Victor Wembanyama',
  wembanyama: 'Victor Wembanyama',
  greene: 'Riley Greene',
  abrams: 'CJ Abrams',
  julio: 'Julio Rodriguez',
  jrod: 'Julio Rodriguez',
};

const GRADE_RE = /\b(psa|bgs|sgc|csg|cgc|hga|raw)(?:\s+([0-9]+(?:\.[0-9])?))?/i;

const narrativeSchema = z
  .object({
    narrative: z.string().trim().min(1).max(500),
  })
  .strict();

export type AnalystStance = 'thin-tape' | 'weigh-a-sale' | 'weigh-holding' | 'mixed';
export type PopDirection = 'rising' | 'falling' | 'flat' | 'unavailable';

export interface AnalystComp {
  key: string;
  price: number;
  soldAt: string;
  venue: string;
  saleType: string;
  href: string;
}

export interface AnalystAnswer {
  matched: boolean;
  question: string;
  cardId: string | null;
  player: string | null;
  label: string | null;
  summary: string;
  stance: AnalystStance | null;
  gradeNote: string | null;
  confidence: 1 | 2 | 3 | 4 | 5 | null;
  comps: AnalystComp[];
  indexMovePct: number | null;
  indexLabel: string | null;
  indexHref: string;
  categoryName: string | null;
  categoryMovePct: number | null;
  popDirection: PopDirection;
  popDetail: string;
  sales30: number | null;
  sales90: number | null;
  liquidityLabel: string;
  cardHref: string | null;
  sellHref: string | null;
  demoLabel: 'Demo data';
  notAdvice: typeof NOT_FINANCIAL_ADVICE;
  source: 'canned' | 'model';
  modelNote: string | null;
}

export interface AnalystInput {
  question: string;
  cardId?: string | null;
  nowMs?: number;
}

export function popDirection(changePct: number): Exclude<PopDirection, 'unavailable'> {
  if (changePct > 0.01) return 'rising';
  if (changePct < -0.01) return 'falling';
  return 'flat';
}

export function stanceFor(input: {
  confidence: number;
  indexMovePct: number | null;
  popDirection: PopDirection;
  sales90: number;
}): AnalystStance {
  if (input.confidence <= 2) return 'thin-tape';
  if (input.popDirection === 'rising' && input.indexMovePct != null && input.indexMovePct < 0) return 'weigh-a-sale';
  if (input.indexMovePct != null && input.indexMovePct > 0 && input.sales90 >= 4) return 'weigh-holding';
  return 'mixed';
}

const STANCE_COPY: Record<AnalystStance, string> = {
  'thin-tape': 'The tape is thin, so this read stays a watch. It is not a recommendation to buy or sell.',
  'weigh-a-sale':
    'Population is rising while the player index is down. Weighing a sale is one reading of that. Holding is another. It is not a recommendation to buy or sell.',
  'weigh-holding':
    'The player index is up and several sales landed inside 90 days. Weighing a hold is one reading. A sale is another. It is not a recommendation to buy or sell.',
  mixed:
    'The demo comps, the index, the population trend, and liquidity do not line up into a single action. It is not a recommendation to buy or sell.',
};

function askedGrade(question: string): { grader: Grader; grade: string | null } | null {
  const match = question.match(GRADE_RE);
  if (!match?.[1]) return null;
  const grader = match[1].toUpperCase() as Grader;
  if (grader === 'RAW') return { grader: 'RAW', grade: null };
  return { grader, grade: match[2] ?? null };
}

export function matchPlayerName(question: string): string | null {
  const names = [...new Set(listTapeCards().map((card) => card.player))].sort((a, b) => b.length - a.length);
  const folded = question.toLowerCase();
  const full = names.find((name) => folded.includes(name.toLowerCase()));
  if (full) return full;
  for (const [alias, name] of Object.entries(ALIASES)) {
    if (names.includes(name) && new RegExp(`\\b${alias}\\b`, 'i').test(question)) return name;
  }
  const lasts = new Map<string, string[]>();
  for (const name of names) {
    const last = (name.split(' ').at(-1) ?? name).toLowerCase();
    const owners = lasts.get(last) ?? [];
    owners.push(name);
    lasts.set(last, owners);
  }
  for (const [last, owners] of lasts) {
    if (owners.length === 1 && owners[0] && new RegExp(`\\b${last}\\b`, 'i').test(question)) return owners[0];
  }
  return null;
}

export function selectTapeCard(
  player: string,
  asked: { grader: Grader; grade: string | null } | null,
): { card: TapeCard; gradeNote: string | null } | null {
  const pool = listTapeCards().filter((card) => card.player === player);
  const fallback = pool[0];
  if (!fallback) return null;
  if (!asked) return { card: fallback, gradeNote: null };
  const exact = pool.find((card) => card.grader === asked.grader && (asked.grade == null || card.grade === asked.grade));
  if (exact) return { card: exact, gradeNote: null };
  const sameGrader = pool.find((card) => card.grader === asked.grader);
  const card = sameGrader ?? fallback;
  const actual = card.grader === 'RAW' ? 'Raw' : `${card.grader} ${card.grade ?? ''}`.trim();
  const wanted = asked.grader === 'RAW' ? 'Raw' : `${asked.grader} ${asked.grade ?? ''}`.trim();
  return {
    card,
    gradeNote: `The question names ${wanted}. The demo tape print used here is ${actual}.`,
  };
}

export function liquidityLabel(sales90: number): string {
  if (sales90 >= 5) return 'Clears often on this tape';
  if (sales90 >= 2) return 'A few sales inside 90 days';
  return 'Thin: fewer than two sales inside 90 days';
}

function emptyAnswer(question: string): AnalystAnswer {
  return {
    matched: false,
    question,
    cardId: null,
    player: null,
    label: null,
    summary:
      'Demo data: that question does not name a card on the seeded tape. No price was invented. Pick a demo card or try “Should I sell my Wemby PSA 10?”',
    stance: null,
    gradeNote: null,
    confidence: null,
    comps: [],
    indexMovePct: null,
    indexLabel: null,
    indexHref: '#/indexes',
    categoryName: null,
    categoryMovePct: null,
    popDirection: 'unavailable',
    popDetail: 'No demo population trend until a tape card is named.',
    sales30: null,
    sales90: null,
    liquidityLabel: 'No liquidity read until a tape card is named.',
    cardHref: null,
    sellHref: null,
    demoLabel: 'Demo data',
    notAdvice: NOT_FINANCIAL_ADVICE,
    source: 'canned',
    modelNote: null,
  };
}

function formatPct(value: number | null): string {
  if (value == null) return 'unavailable';
  const normalized = value === 0 ? 0 : value;
  return `${normalized > 0 ? '+' : ''}${normalized}%`;
}

function isBareCall(text: string): boolean {
  return /^(buy|sell)([.!]|\s+now)?\s*$/i.test(text.trim());
}

export function buildCannedAnalystAnswer(input: AnalystInput): AnalystAnswer {
  const question = input.question.trim();
  const nowMs = input.nowMs ?? Date.now();
  const byId = input.cardId ? listTapeCards().find((card) => card.cardId === input.cardId) : undefined;
  const asked = askedGrade(question);
  const named = question ? matchPlayerName(question) : null;
  const namedSomeoneElse = Boolean(named && named !== byId?.player);
  const player = namedSomeoneElse ? named : (byId?.player ?? named);
  if (!player) return emptyAnswer(question);

  const picked =
    !namedSomeoneElse && byId
      ? { card: byId, gradeNote: null as string | null }
      : selectTapeCard(player, asked);
  if (!picked) return emptyAnswer(question);
  const card = picked.card;
  const priced = getCardValue(card.cardId, {
    player: card.player,
    grader: card.grader,
    grade: card.grade,
    nowMs,
  });
  const cardHref = `#/cards/${encodeURIComponent(card.cardId)}`;
  const sellHref = `#/sell?card=${encodeURIComponent(card.cardId)}`;
  const playerIndex = listPlayerIndexes(nowMs).find((row) => row.player === card.player) ?? null;
  const category =
    listCategoryIndexes(nowMs).find((row) => row.supported && row.cardIds.includes(card.cardId)) ?? null;
  const pop = popDemo(card.cardId);
  const firstPop = pop?.trend[0]?.totalPop ?? 0;
  const lastPop = pop?.trend[pop.trend.length - 1]?.totalPop ?? 0;
  const direction: PopDirection = pop && firstPop > 0 ? popDirection((lastPop - firstPop) / firstPop) : 'unavailable';
  const popDetail =
    direction === 'unavailable' || !pop
      ? 'No demo population trend for this card.'
      : `Demo population moved from ${firstPop} to ${lastPop} (${direction}). Pop at grade ${pop.popAtGrade}. Pop higher ${pop.popHigher}. Total pop ${pop.totalPop}. Gem rate ${pop.gemRate}%.`;
  const sales30 = priced.liquidity.sales30;
  const sales90 = priced.liquidity.sales90;
  const stance =
    priced.value == null
      ? null
      : stanceFor({
          confidence: priced.confidence,
          indexMovePct: playerIndex?.changePct ?? null,
          popDirection: direction,
          sales90,
        });
  const label = `${card.year} ${card.player} ${card.set} ${card.grader === 'RAW' ? 'Raw' : `${card.grader} ${card.grade ?? ''}`.trim()}`.replace(/\s+/g, ' ');
  const mark = priced.value == null ? 'unavailable' : `$${Math.round(priced.value).toLocaleString('en-US')}`;
  const summary = [
    `Demo data: ${label} marks at ${mark} from ${priced.comps.length} kept comps. Confidence ${priced.confidence} of 5 (${priced.badgeLabel}).`,
    `Player index ${playerIndex ? formatPct(playerIndex.changePct) : 'unavailable'}. ${category ? `${category.name} index ${formatPct(category.changePct)}.` : 'No category index contains this card.'}`,
    popDetail,
    `Liquidity: ${sales30} sales in 30 days and ${sales90} in 90. ${liquidityLabel(sales90)}.`,
    stance ? STANCE_COPY[stance] : 'Without a mark there is no action to weigh. It is not a recommendation to buy or sell.',
    NOT_FINANCIAL_ADVICE,
  ].join(' ');

  return {
    matched: true,
    question,
    cardId: card.cardId,
    player: card.player,
    label,
    summary,
    stance,
    gradeNote: picked.gradeNote,
    confidence: priced.confidence,
    comps: priced.comps.map((comp, index) => ({
      key: `${comp.soldAt}-${comp.price}-${index}`,
      price: comp.price,
      soldAt: comp.soldAt.slice(0, 10),
      venue: comp.venue,
      saleType: SALE_TYPE_LABEL[comp.saleType],
      href: cardHref,
    })),
    indexMovePct: playerIndex?.changePct ?? null,
    indexLabel: playerIndex ? `${card.player} index` : null,
    indexHref: '#/indexes',
    categoryName: category?.name ?? null,
    categoryMovePct: category?.changePct ?? null,
    popDirection: direction,
    popDetail,
    sales30,
    sales90,
    liquidityLabel: liquidityLabel(sales90),
    cardHref,
    sellHref,
    demoLabel: 'Demo data',
    notAdvice: NOT_FINANCIAL_ADVICE,
    source: 'canned',
    modelNote: null,
  };
}

function modelPrompt(answer: AnalystAnswer): string {
  return [
    'Return JSON {"narrative":"..."} of at most two sentences.',
    'Use only the facts below. Do not invent prices. Do not reply with only Buy or only Sell.',
    answer.summary,
    NOT_FINANCIAL_ADVICE,
  ].join('\n');
}

export async function resolveAnalystAnswer(
  input: AnalystInput,
  options: {
    demo?: boolean;
    serverConfigured?: boolean;
    generate?: (_prompt: string) => Promise<string>;
  } = {},
): Promise<AnalystAnswer> {
  const canned = buildCannedAnalystAnswer(input);
  const demo = options.demo ?? isActiveDemoSession();
  const serverConfigured = options.serverConfigured ?? getServerApiBaseUrl().length > 0;
  if (demo || !serverConfigured || !options.generate || !canned.matched) return canned;
  try {
    const raw = await options.generate(modelPrompt(canned));
    const parsed = narrativeSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || isBareCall(parsed.data.narrative)) return canned;
    return { ...canned, source: 'model', modelNote: parsed.data.narrative };
  } catch {
    return canned;
  }
}
