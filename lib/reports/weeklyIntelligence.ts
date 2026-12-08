/**
 * Weekly intelligence recap from the local book, the demo deals feed, and
 * reach-alert history. Marks use Price Truth (`getCardValue`) and show its
 * confidence. Sold rows contribute realized P/L. This file does not send mail.
 */
import type { CardInventory } from '../../types';
import type { ReachAlertRecord } from '../alerts/reachAlerts';
import type { DigestSection } from '../alerts/weeklyDigest';
import type { BelowCompDeal } from '../deals/belowCompsFeed';
import { getCardValue } from '../pricing/getCardValue';
import type { Grader } from '../pricing/soldTape/schema';

export const WEEKLY_INTELLIGENCE_DISCLOSURE =
  'Demo recap of this book, seeded deals, and alerts recorded on this device. Not a live week and not Market Movers or Sports Card Investor parity.';

export interface PortfolioMove {
  id: string;
  player: string;
  detail: string;
  costUsd: number;
  markUsd: number;
  deltaUsd: number;
  pct: number;
  confidence: 1 | 2 | 3 | 4 | 5;
}

export interface RealizedMove {
  id: string;
  player: string;
  detail: string;
  costUsd: number;
  saleUsd: number | null;
  realizedUsd: number;
}

export interface WeeklyIntelligenceReport {
  disclosure: string;
  heldCount: number;
  costUsd: number;
  markUsd: number;
  unrealizedUsd: number;
  realizedUsd: number;
  movers: PortfolioMove[];
  realized: RealizedMove[];
  deals: BelowCompDeal[];
  alerts: ReachAlertRecord[];
}

function positive(value: number | null | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  return value;
}

function nonnegative(value: number | null | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return value;
}

function roundPct(value: number): number {
  return Math.round(value * 10) / 10;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function detailOf(card: CardInventory): string {
  return `${card.year} ${card.manufacturer} ${card.set} #${card.cardNumber}`;
}

function graderFor(card: CardInventory): Grader | null {
  if (card.gradingCompany && card.gradingCompany !== 'Other') return card.gradingCompany;
  if (card.isGraded) return null;
  return 'RAW';
}

function priceHeld(card: CardInventory, nowMs: number) {
  const lastKnown = positive(card.currentValue);
  return getCardValue(card.id, {
    player: card.player,
    grader: graderFor(card),
    grade: card.grade ?? null,
    ...(lastKnown != null ? { lastKnown } : {}),
    nowMs,
  });
}

function realizedOf(card: CardInventory): number | null {
  if (card.status !== 'sold') return null;
  if (typeof card.realizedGainLoss === 'number' && Number.isFinite(card.realizedGainLoss)) {
    return roundMoney(card.realizedGainLoss);
  }
  const sale = nonnegative(card.salePrice);
  const cost = nonnegative(card.purchasePrice);
  if (sale == null || cost == null) return null;
  return roundMoney(sale - cost);
}

function csvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

export function buildWeeklyIntelligence(input: {
  inventory: readonly CardInventory[];
  deals: readonly BelowCompDeal[];
  alerts: readonly ReachAlertRecord[];
  nowMs?: number;
}): WeeklyIntelligenceReport {
  const nowMs = input.nowMs ?? Date.now();
  const movers: PortfolioMove[] = [];
  const realized: RealizedMove[] = [];
  let costUsd = 0;
  let markUsd = 0;
  let heldCount = 0;
  let realizedUsd = 0;

  for (const card of input.inventory) {
    const booked = realizedOf(card);
    if (booked != null) {
      const cost = nonnegative(card.purchasePrice) ?? 0;
      realizedUsd += booked;
      realized.push({
        id: card.id,
        player: card.player,
        detail: detailOf(card),
        costUsd: cost,
        saleUsd: nonnegative(card.salePrice),
        realizedUsd: booked,
      });
    }
    if (card.status === 'sold') continue;
    heldCount += 1;
    const cost = positive(card.purchasePrice);
    const priced = priceHeld(card, nowMs);
    const mark = positive(priced.value);
    if (cost == null || mark == null) continue;
    costUsd += cost;
    markUsd += mark;
    movers.push({
      id: card.id,
      player: card.player,
      detail: detailOf(card),
      costUsd: cost,
      markUsd: mark,
      deltaUsd: roundMoney(mark - cost),
      pct: roundPct(((mark - cost) / cost) * 100),
      confidence: priced.confidence,
    });
  }

  movers.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct) || a.player.localeCompare(b.player));
  realized.sort((a, b) => Math.abs(b.realizedUsd) - Math.abs(a.realizedUsd) || a.player.localeCompare(b.player));

  return {
    disclosure: WEEKLY_INTELLIGENCE_DISCLOSURE,
    heldCount,
    costUsd: roundMoney(costUsd),
    markUsd: roundMoney(markUsd),
    unrealizedUsd: roundMoney(markUsd - costUsd),
    realizedUsd: roundMoney(realizedUsd),
    movers: movers.slice(0, 5),
    realized: realized.slice(0, 8),
    deals: [...input.deals].sort((a, b) => b.pctBelow - a.pctBelow).slice(0, 5),
    alerts: [...input.alerts].slice(0, 8),
  };
}

export function exportWeeklyCsv(report: WeeklyIntelligenceReport): string {
  const lines = ['section,player,detail,costUsd,markUsd,saleUsd,resultUsd,confidence'];
  for (const row of report.movers) {
    lines.push(
      [
        'unrealized',
        row.player,
        row.detail,
        String(row.costUsd),
        String(row.markUsd),
        '',
        String(row.deltaUsd),
        String(row.confidence),
      ]
        .map(csvCell)
        .join(',')
    );
  }
  for (const row of report.realized) {
    lines.push(
      [
        'realized',
        row.player,
        row.detail,
        String(row.costUsd),
        '',
        row.saleUsd == null ? '' : String(row.saleUsd),
        String(row.realizedUsd),
        '',
      ]
        .map(csvCell)
        .join(',')
    );
  }
  if (report.movers.length + report.realized.length === 0) {
    lines.push('realized,,,,,,,');
  }
  return lines.join('\n');
}

export function reportDigestSections(report: WeeklyIntelligenceReport): DigestSection[] {
  return [
    {
      heading: 'Portfolio',
      lines: [
        `${report.heldCount} cards still held.`,
        `Cost $${Math.round(report.costUsd).toLocaleString()} · mark $${Math.round(report.markUsd).toLocaleString()} · unrealized $${Math.round(report.unrealizedUsd).toLocaleString()} · realized $${Math.round(report.realizedUsd).toLocaleString()}.`,
      ],
    },
    {
      heading: 'Top movers',
      lines: report.movers.length
        ? report.movers.map(
            row =>
              `${row.player} ${row.pct > 0 ? '+' : ''}${row.pct.toFixed(1)}% · confidence ${row.confidence} of 5 (${row.detail})`
          )
        : ['No held card has both a cost and a mark.'],
    },
    {
      heading: 'Realized P/L',
      lines: report.realized.length
        ? report.realized.map(
            row =>
              `${row.player} realized $${Math.round(row.realizedUsd).toLocaleString()} (${row.detail})`
          )
        : ['No sold card has a realized result.'],
    },
    {
      heading: 'Deals under comps',
      lines: report.deals.length
        ? report.deals.map(
            deal =>
              `${deal.player} ${deal.pctBelow.toFixed(1)}% under · ask $${Math.round(deal.askUsd).toLocaleString()} · confidence ${deal.confidence} of 5`
          )
        : ['No demo listing is under its seeded comp.'],
    },
    {
      heading: 'Alerts recorded',
      lines: report.alerts.length
        ? report.alerts.map(alert => `${alert.title} (${alert.delivery})`)
        : ['No reach alerts recorded on this device yet.'],
    },
  ];
}
