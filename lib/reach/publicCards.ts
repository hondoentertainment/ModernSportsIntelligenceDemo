/**
 * Public demo-tape cards for /c/:slug.
 * Prices come from getCardValue(cardId, { nowMs }) — the existing signature.
 */
import { getCardValue, type CardValue } from '../pricing/getCardValue';
import { formatUsd } from '../pricing/soldTape/format';
import { listTapeCards, tapeCard, type TapeCard } from '../pricing/soldTape/universe';
import { readPopulation, type PopulationReport } from '../population/psaPopulation';
import { PUBLIC_REACH_AS_OF_MS } from './constants';

export interface PublicCard {
  cardId: string;
  slug: string;
  player: string;
  year: number;
  set: string;
  sport: TapeCard['sport'];
  grader: TapeCard['grader'];
  grade: string | null;
  gradeLabel: string;
  value: number | null;
  priceLabel: string;
  confidence: CardValue['confidence'];
  compsCount: number;
  badge: CardValue['badge'];
  badgeLabel: string;
  summary: string;
  disclosure: string;
  population: PopulationReport;
}

export function slugPart(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function gradeLabel(grader: string, grade: string | null): string {
  if (!grade) return grader;
  return `${grader} ${grade}`;
}

export function cardSlugBase(card: Pick<TapeCard, 'cardId' | 'player' | 'year' | 'set' | 'grader' | 'grade'>): string {
  const parts = [
    slugPart(card.player),
    String(card.year),
    slugPart(card.set),
    slugPart(gradeLabel(card.grader, card.grade)),
  ].filter(Boolean);
  const base = parts.join('-');
  return base.length > 0 ? base.slice(0, 80) : slugPart(card.cardId);
}

export function chartFreeSummary(input: {
  player: string;
  year: number;
  set: string;
  priceLabel: string;
  confidence: number;
  compsCount: number;
  badgeLabel: string;
}): string {
  return `${input.year} ${input.player} ${input.set} has a demo estimate of ${input.priceLabel}. Confidence is ${input.confidence} of 5 from ${input.compsCount} kept comps. ${input.badgeLabel}. This is not a recorded sale.`;
}

function assignSlugs(cards: readonly TapeCard[]): Map<string, string> {
  const used = new Map<string, string>();
  const byId = new Map<string, string>();
  for (const card of cards) {
    let slug = cardSlugBase(card);
    const owner = used.get(slug);
    if (owner && owner !== card.cardId) {
      const suffix = slugPart(card.cardId);
      slug = `${slug}-${suffix}`.replace(/-+/g, '-').slice(0, 96);
    }
    used.set(slug, card.cardId);
    byId.set(card.cardId, slug);
  }
  return byId;
}

export function listPublicCards(nowMs: number = PUBLIC_REACH_AS_OF_MS): PublicCard[] {
  const tape = listTapeCards();
  const slugs = assignSlugs(tape);
  return tape.map((card) => {
    const priced = getCardValue(card.cardId, { nowMs });
    const label = gradeLabel(card.grader, card.grade);
    const priceLabel = priced.value == null ? 'unavailable' : formatUsd(priced.value);
    const population = readPopulation({ cardId: card.cardId, grade: label, source: 'demo' });
    return {
      cardId: card.cardId,
      slug: slugs.get(card.cardId) ?? slugPart(card.cardId),
      player: card.player,
      year: card.year,
      set: card.set,
      sport: card.sport,
      grader: card.grader,
      grade: card.grade,
      gradeLabel: label,
      value: priced.value,
      priceLabel,
      confidence: priced.confidence,
      compsCount: priced.signals.compCount,
      badge: priced.badge,
      badgeLabel: priced.badgeLabel,
      summary: chartFreeSummary({
        player: card.player,
        year: card.year,
        set: card.set,
        priceLabel,
        confidence: priced.confidence,
        compsCount: priced.signals.compCount,
        badgeLabel: priced.badgeLabel,
      }),
      disclosure: priced.disclosure,
      population,
    };
  });
}

export function publicCardBySlug(slug: string, nowMs: number = PUBLIC_REACH_AS_OF_MS): PublicCard | null {
  return listPublicCards(nowMs).find((card) => card.slug === slug) ?? null;
}

export function publicCardById(cardId: string, nowMs: number = PUBLIC_REACH_AS_OF_MS): PublicCard | null {
  return listPublicCards(nowMs).find((card) => card.cardId === cardId) ?? null;
}

export function tapeIdentity(cardId: string): TapeCard | null {
  return tapeCard(cardId);
}

export interface PublicSmokeRoute {
  id: string;
  label: string;
  path: string;
}

export function listPublicSmokePaths(nowMs: number = PUBLIC_REACH_AS_OF_MS): PublicSmokeRoute[] {
  const cards = listPublicCards(nowMs);
  return [
    { id: 'public-cards', label: 'Public cards', path: '/c' },
    { id: 'how-we-price', label: 'How we price', path: '/how-we-price' },
    { id: 'market-brief', label: 'Market Brief', path: '/market-brief' },
    ...cards.map((card) => ({
      id: `public-card-${card.cardId}`,
      label: card.player,
      path: `/c/${card.slug}`,
    })),
  ];
}
