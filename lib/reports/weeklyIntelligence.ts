/**
 * Weekly intelligence recap from the local book, the demo deals feed, and
 * reach-alert history. Marks use the existing preferred-valuation helper.
 */
import type { CardInventory } from '../../types';
import type { ReachAlertRecord } from '../alerts/reachAlerts';
import type { DigestSection } from '../alerts/weeklyDigest';
import type { BelowCompDeal } from '../deals/belowCompsFeed';
import { preferredValueForCard } from '../pricing/compConsensus';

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
}

export interface WeeklyIntelligenceReport {
  disclosure: string;
  heldCount: number;
  costUsd: number;
  markUsd: number;
  unrealizedUsd: number;
  movers: PortfolioMove[];
  deals: BelowCompDeal[];
  alerts: ReachAlertRecord[];
}

function positive(value: number | null | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  return value;
}

function roundPct(value: number): number {
  return Math.round(value * 10) / 10;
}

export function buildWeeklyIntelligence(input: {
  inventory: readonly CardInventory[];
  deals: readonly BelowCompDeal[];
  alerts: readonly ReachAlertRecord[];
  nowMs?: number;
}): WeeklyIntelligenceReport {
  const nowMs = input.nowMs ?? Date.now();
  const movers: PortfolioMove[] = [];
  let costUsd = 0;
  let markUsd = 0;
  let heldCount = 0;

  for (const card of input.inventory) {
    if (card.status === 'sold') continue;
    heldCount += 1;
    const cost = positive(card.purchasePrice);
    const mark = positive(preferredValueForCard(card, nowMs));
    if (cost == null || mark == null) continue;
    costUsd += cost;
    markUsd += mark;
    movers.push({
      id: card.id,
      player: card.player,
      detail: `${card.year} ${card.manufacturer} ${card.set} #${card.cardNumber}`,
      costUsd: cost,
      markUsd: mark,
      deltaUsd: Math.round((mark - cost) * 100) / 100,
      pct: roundPct(((mark - cost) / cost) * 100),
    });
  }

  movers.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct) || a.player.localeCompare(b.player));

  return {
    disclosure: WEEKLY_INTELLIGENCE_DISCLOSURE,
    heldCount,
    costUsd: Math.round(costUsd * 100) / 100,
    markUsd: Math.round(markUsd * 100) / 100,
    unrealizedUsd: Math.round((markUsd - costUsd) * 100) / 100,
    movers: movers.slice(0, 5),
    deals: [...input.deals].sort((a, b) => b.pctBelow - a.pctBelow).slice(0, 5),
    alerts: [...input.alerts].slice(0, 8),
  };
}

export function reportDigestSections(report: WeeklyIntelligenceReport): DigestSection[] {
  return [
    {
      heading: 'Portfolio',
      lines: [
        `${report.heldCount} cards still held.`,
        `Cost $${Math.round(report.costUsd).toLocaleString()} · mark $${Math.round(report.markUsd).toLocaleString()} · unrealized $${Math.round(report.unrealizedUsd).toLocaleString()}.`,
      ],
    },
    {
      heading: 'Top movers',
      lines: report.movers.length
        ? report.movers.map(
            row => `${row.player} ${row.pct > 0 ? '+' : ''}${row.pct.toFixed(1)}% (${row.detail})`
          )
        : ['No held card has both a cost and a mark.'],
    },
    {
      heading: 'Deals under comps',
      lines: report.deals.length
        ? report.deals.map(
            deal =>
              `${deal.player} ${deal.pctBelow.toFixed(1)}% under · ask $${Math.round(deal.askUsd).toLocaleString()}`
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
