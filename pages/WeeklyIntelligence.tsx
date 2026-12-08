import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { readReachHistory } from '../lib/alerts/reachAlerts';
import { demoDeals } from '../lib/deals/belowCompsFeed';
import { buildWeeklyIntelligence } from '../lib/reports/weeklyIntelligence';
import { useSupabaseInventory } from '../lib/utils/useSupabaseInventory';

const WeeklyIntelligence: React.FC = () => {
  const { inventory } = useSupabaseInventory();
  const report = useMemo(
    () =>
      buildWeeklyIntelligence({
        inventory,
        deals: demoDeals(),
        alerts: readReachHistory(),
      }),
    [inventory]
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-1 pb-24">
      <header className="space-y-2">
        <h1 className="font-bebas text-5xl leading-none tracking-tight text-white sm:text-6xl">
          Weekly <span className="text-brand-lime">intelligence</span>
        </h1>
        <p className="text-sm leading-relaxed text-slate-300">{report.disclosure}</p>
      </header>

      <section
        aria-label="Portfolio moves"
        className="space-y-2 rounded-2xl border border-slate-800 bg-brand-slate p-4"
      >
        <h2 className="text-xs font-black uppercase tracking-widest text-brand-lime">Portfolio</h2>
        <p className="text-sm text-white">{report.heldCount} cards still held.</p>
        <p className="font-mono text-sm text-slate-300">
          Cost ${Math.round(report.costUsd).toLocaleString()} · mark $
          {Math.round(report.markUsd).toLocaleString()} · unrealized $
          {Math.round(report.unrealizedUsd).toLocaleString()}
        </p>
        {report.movers.length === 0 ? (
          <p className="text-sm text-slate-400">No held card has both a cost and a mark.</p>
        ) : (
          <ul className="space-y-2">
            {report.movers.map(row => (
              <li key={row.id} className="text-sm text-slate-200">
                {row.player} {row.pct > 0 ? '+' : ''}
                {row.pct.toFixed(1)}% · {row.detail}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        aria-label="Top deals"
        className="space-y-2 rounded-2xl border border-slate-800 bg-brand-slate p-4"
      >
        <h2 className="text-xs font-black uppercase tracking-widest text-brand-lime">Deals</h2>
        <ul className="space-y-2">
          {report.deals.map(deal => (
            <li key={deal.id} className="text-sm text-slate-200">
              {deal.player} · {deal.pctBelow.toFixed(1)}% under comps · ask $
              {Math.round(deal.askUsd).toLocaleString()}
            </li>
          ))}
        </ul>
      </section>

      <section
        aria-label="Alerts fired"
        className="space-y-2 rounded-2xl border border-slate-800 bg-brand-slate p-4"
      >
        <h2 className="text-xs font-black uppercase tracking-widest text-brand-lime">
          Alerts fired
        </h2>
        {report.alerts.length === 0 ? (
          <p className="text-sm text-slate-400">
            No reach alerts recorded on this device yet. Open Alerts and deliver a check.
          </p>
        ) : (
          <ul className="space-y-2">
            {report.alerts.map(alert => (
              <li key={alert.id} className="text-sm text-slate-200">
                {alert.title} · {alert.delivery.replace('_', ' ')}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Link
          to="/alerts"
          className="inline-flex min-h-[44px] items-center text-sm font-bold text-brand-lime"
        >
          Alerts center
        </Link>
        <Link
          to="/deals"
          className="inline-flex min-h-[44px] items-center text-sm font-bold text-brand-lime"
        >
          Deals feed
        </Link>
      </div>
    </div>
  );
};

export default WeeklyIntelligence;
