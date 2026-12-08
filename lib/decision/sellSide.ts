/**
 * Suggested list, floor, and fee-aware net for a demo-tape card.
 * Rates are the ones this app already discloses. Nothing is posted.
 */
import { CARD_SHOW_FEE_RATE } from '../collector/showExit';
import { getCardValue, type CardValueQuery } from '../pricing/getCardValue';
import { formatUsd } from '../pricing/soldTape/format';
import { DEMO_COMPS_DISCLOSURE } from '../pricing/soldTape/schema';
import { listTapeCards, type TapeCard } from '../pricing/soldTape/universe';

export const NOT_FINANCIAL_ADVICE = 'Not financial advice.';

export const DEMO_VENUE_FEES = [
  {
    id: 'ebay',
    label: 'eBay',
    rate: 0.13,
    fixed: 0.3,
    disclosure:
      'eBay uses the existing ~13% marketplace heuristic from the exit simulator, plus the $0.30 fixed fee on the eBay direct listing channel.',
  },
  {
    id: 'consignment',
    label: 'Consignment',
    rate: 0.08,
    fixed: 5,
    disclosure:
      'Consignment uses the PWCC standard schedule already in the house table: 8% plus a $5 fixed fee.',
  },
  {
    id: 'show',
    label: 'Card show',
    rate: CARD_SHOW_FEE_RATE,
    fixed: 0,
    disclosure: 'Card show uses the existing ~4% card-show heuristic.',
  },
] as const;

export type DemoVenueId = (typeof DEMO_VENUE_FEES)[number]['id'];

export interface VenueNet {
  id: DemoVenueId;
  label: string;
  rate: number;
  fixed: number;
  fee: number;
  net: number;
  disclosure: string;
}

export interface SellQuote {
  cardId: string;
  label: string;
  listPrice: number | null;
  floor: number | null;
  confidence: 1 | 2 | 3 | 4 | 5 | null;
  compCount: number;
  badgeLabel: string;
  venues: VenueNet[];
  title: string;
  description: string;
  disclosure: string;
  unavailable: string | null;
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function netAfterFee(gross: number, rate: number, fixed: number): { fee: number; net: number } {
  const fee = roundMoney(gross * rate + fixed);
  return { fee, net: roundMoney(gross - fee) };
}

function gradeLabel(card: TapeCard): string {
  if (card.grader === 'RAW') return 'Raw';
  return `${card.grader} ${card.grade ?? ''}`.replace(/\s+$/, '');
}

function listingText(label: string, listPrice: number | null, floor: number | null, confidence: number | null, compCount: number): { title: string; description: string } {
  const title = label;
  const list = listPrice == null ? 'unavailable' : formatUsd(listPrice);
  const floorText = floor == null ? 'unavailable' : formatUsd(floor);
  const confidenceText = confidence == null ? 'unavailable' : `${confidence} of 5`;
  const description = [
    `Demo listing draft for ${title}.`,
    `Suggested list ${list}. Floor ${floorText}. Confidence ${confidenceText} from ${compCount} kept demo comps.`,
    `${NOT_FINANCIAL_ADVICE} Demo data. Copy this text yourself. Nothing is posted to eBay or any other venue.`,
  ].join('\n\n');
  return { title, description };
}

export function sellQuote(cardId: string, query?: Omit<CardValueQuery, 'cardId'>): SellQuote {
  const tape = listTapeCards().find((card) => card.cardId === cardId);
  const label = tape ? [tape.year, tape.player, tape.set, gradeLabel(tape)].filter(Boolean).join(' ') : cardId;
  const priced = getCardValue(cardId, query);
  const disclosure = [
    DEMO_COMPS_DISCLOSURE,
    ...DEMO_VENUE_FEES.map((venue) => venue.disclosure),
    'These rates are demo heuristics, not an invoice. Nothing is posted to eBay or any other venue.',
    NOT_FINANCIAL_ADVICE,
  ].join(' ');

  if (priced.value == null || !(priced.value > 0)) {
    const copy = listingText(label, null, null, null, priced.comps.length);
    return {
      cardId,
      label,
      listPrice: null,
      floor: null,
      confidence: null,
      compCount: priced.comps.length,
      badgeLabel: priced.badgeLabel,
      venues: [],
      title: copy.title,
      description: copy.description,
      disclosure,
      unavailable: 'No demo-tape mark for this card, so there is no list price.',
    };
  }

  const floor = roundMoney(Math.min(priced.value, ...priced.comps.map((comp) => comp.price)));
  const venues = DEMO_VENUE_FEES.map((venue) => {
    const money = netAfterFee(priced.value as number, venue.rate, venue.fixed);
    return {
      id: venue.id,
      label: venue.label,
      rate: venue.rate,
      fixed: venue.fixed,
      fee: money.fee,
      net: money.net,
      disclosure: venue.disclosure,
    };
  });
  const copy = listingText(label, priced.value, floor, priced.confidence, priced.comps.length);
  return {
    cardId,
    label,
    listPrice: priced.value,
    floor,
    confidence: priced.confidence,
    compCount: priced.comps.length,
    badgeLabel: priced.badgeLabel,
    venues,
    title: copy.title,
    description: copy.description,
    disclosure,
    unavailable: null,
  };
}
