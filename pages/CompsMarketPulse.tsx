import { lazy, Suspense, useMemo } from 'react';
import PriceTruthMark from '../components/pricing/PriceTruthMark';
import { formatUsd } from '../lib/pricing/soldTape/format';
import { compsMarketPulse } from '../lib/pricing/soldTape/indexes';

const DemoHotList = lazy(() => import('../components/reports/DemoHotList'));

export default function CompsMarketPulse() {
  const pulse = useMemo(() => compsMarketPulse(), []);

  return (
    <article className="mx-auto max-w-5xl space-y-8">
      <header className="space-y-3">
        <p className="text-[10px] font-black uppercase tracking-widest text-rose-300">Demo tape</p>
        <h1 className="font-bebas text-5xl tracking-wider text-white">Market Pulse</h1>
        <p className="max-w-3xl text-sm leading-relaxed text-slate-300">{pulse.disclosure}</p>
        <p className="text-sm text-slate-400">
          <a className="text-brand-lime" href="#/indexes">Indexes</a>
          {' · '}
          <a className="text-brand-lime" href="#/how-we-price">How we price</a>
        </p>
      </header>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5">
          <h2 className="text-[10px] font-black uppercase tracking-widest text-slate-500">Breadth</h2>
          <p className="mt-2 text-3xl font-semibold text-white">{pulse.breadth.advancingPct.toFixed(1)}%</p>
          <p className="mt-2 text-sm text-slate-300">
            {pulse.breadth.advancing} advancing · {pulse.breadth.declining} declining · {pulse.breadth.unchanged} unchanged
          </p>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5">
          <h2 className="text-[10px] font-black uppercase tracking-widest text-slate-500">Volume</h2>
          <p className="mt-2 text-3xl font-semibold text-white">{formatUsd(pulse.volume.dollars)}</p>
          <p className="mt-2 text-sm text-slate-300">
            {pulse.volume.sales} sales in {pulse.volume.windowDays} days, outliers included
          </p>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5">
          <h2 className="text-[10px] font-black uppercase tracking-widest text-slate-500">Cards</h2>
          <p className="mt-2 text-3xl font-semibold text-white">{pulse.breadth.cards}</p>
          <p className="mt-2 text-sm text-slate-300">Names on the demo tape</p>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5">
          <h2 className="mb-3 text-lg font-semibold text-emerald-300">Top movers</h2>
          <ul className="space-y-3">
            {pulse.gainers.map((row) => (
              <li key={row.cardId}>
                <div className="flex items-center justify-between gap-3 text-sm">
                  <a className="text-white" href={`#/cards/${encodeURIComponent(row.cardId)}`}>{row.player}</a>
                  <span className="font-mono text-emerald-300">+{row.changePct.toFixed(1)}%</span>
                </div>
                <PriceTruthMark cardId={row.cardId} player={row.player} lastKnown={row.to} compact />
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5">
          <h2 className="mb-3 text-lg font-semibold text-rose-300">Lagging</h2>
          <ul className="space-y-3">
            {pulse.losers.map((row) => (
              <li key={row.cardId}>
                <div className="flex items-center justify-between gap-3 text-sm">
                  <a className="text-white" href={`#/cards/${encodeURIComponent(row.cardId)}`}>{row.player}</a>
                  <span className="font-mono text-rose-300">{row.changePct.toFixed(1)}%</span>
                </div>
                <PriceTruthMark cardId={row.cardId} player={row.player} lastKnown={row.to} compact />
              </li>
            ))}
          </ul>
        </div>
      </section>

      <Suspense fallback={<p className="text-sm text-slate-400">Loading the demo hot list…</p>}>
        <DemoHotList />
      </Suspense>
    </article>
  );
}
