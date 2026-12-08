import React, { Suspense, lazy, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { readReachHistory } from '../lib/alerts/reachAlerts';
import { demoDeals } from '../lib/deals/belowCompsFeed';
import { buildWeeklyIntelligence, exportWeeklyCsv } from '../lib/reports/weeklyIntelligence';
import { useSupabaseInventory } from '../lib/utils/useSupabaseInventory';

const DemoHotList = lazy(() => import('../components/reports/DemoHotList'));

const PRINT_CSS = `
@media print {
  body * { visibility: hidden; }
  #weekly-print, #weekly-print * { visibility: visible; }
  #weekly-print { position: absolute; left: 0; top: 0; width: 100%; background: #fff; }
  #weekly-print .no-print { display: none !important; }
}
`;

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

  const downloadCsv = () => {
    const blob = new Blob([exportWeeklyCsv(report)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'msi-weekly-intelligence.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-1 pb-24">
      <div id="weekly-print" className="space-y-6">
      <style>{PRINT_CSS}</style>
      <header className="space-y-2">
        <p className="text-[10px] font-black uppercase tracking-widest text-rose-300">Demo tape</p>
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
          {Math.round(report.unrealizedUsd).toLocaleString()} · realized $
          {Math.round(report.realizedUsd).toLocaleString()}
        </p>
        {report.movers.length === 0 ? (
          <p className="text-sm text-slate-400">No held card has both a cost and a mark.</p>
        ) : (
          <ul className="space-y-2">
            {report.movers.map(row => (
              <li key={row.id} className="text-sm text-slate-200">
                {row.player} {row.pct > 0 ? '+' : ''}
                {row.pct.toFixed(1)}% · confidence {row.confidence} of 5 · {row.detail}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        aria-label="Realized P/L"
        className="space-y-2 rounded-2xl border border-slate-800 bg-brand-slate p-4"
      >
        <h2 className="text-xs font-black uppercase tracking-widest text-brand-lime">Realized P/L</h2>
        {report.realized.length === 0 ? (
          <p className="text-sm text-slate-400">No sold card has a realized result.</p>
        ) : (
          <ul className="space-y-2">
            {report.realized.map(row => (
              <li key={row.id} className="text-sm text-slate-200">
                {row.player} · realized ${Math.round(row.realizedUsd).toLocaleString()} · {row.detail}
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
              {Math.round(deal.askUsd).toLocaleString()} · confidence {deal.confidence} of 5
              {deal.lowConfidence ? ' · low confidence' : ''}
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

      <Suspense fallback={<p className="text-sm text-slate-400">Loading the demo hot list…</p>}>
        <DemoHotList />
      </Suspense>
      </div>

      <div className="no-print flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex min-h-[44px] items-center text-sm font-bold text-brand-lime"
        >
          Print weekly report
        </button>
        <button
          type="button"
          onClick={downloadCsv}
          className="inline-flex min-h-[44px] items-center text-sm font-bold text-brand-lime"
        >
          Export weekly CSV
        </button>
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
