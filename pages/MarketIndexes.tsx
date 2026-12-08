import { lazy, Suspense, useMemo, useState } from 'react';
import IndexChart from '../components/pricing/IndexChart';
import {
  indexSeries,
  listCategoryIndexes,
  listPlayerIndexes,
  readCustomBasket,
  tapeCards,
  writeCustomBasket,
} from '../lib/pricing/soldTape/indexes';
import { DEMO_COMPS_DISCLOSURE } from '../lib/pricing/soldTape/schema';
import { DEMO_SOLD_COMPS } from '../lib/pricing/soldTape/universe';

const RatioDesk = lazy(() => import('../components/pricing/RatioDesk'));

const AS_OF = Date.now();

export default function MarketIndexes() {
  const categories = useMemo(() => listCategoryIndexes(AS_OF), []);
  const players = useMemo(() => listPlayerIndexes(AS_OF), []);
  const cards = useMemo(() => tapeCards(), []);
  const [tab, setTab] = useState<'tape' | 'ratios'>('tape');
  const [player, setPlayer] = useState(players[0]?.player ?? '');
  const [basket, setBasket] = useState<string[]>(() => readCustomBasket());
  const selected = players.find((row) => row.player === player) ?? players[0];
  const basketSeries = useMemo(() => indexSeries(DEMO_SOLD_COMPS, basket, AS_OF), [basket]);

  return (
    <article className="mx-auto max-w-5xl space-y-8">
      <header className="space-y-3">
        <p className="text-[10px] font-black uppercase tracking-widest text-rose-300">Demo tape</p>
        <h1 className="font-bebas text-5xl tracking-wider text-white">Indexes</h1>
        <p className="max-w-3xl text-sm leading-relaxed text-slate-300">{DEMO_COMPS_DISCLOSURE}</p>
        <p className="text-sm text-slate-400">
          Levels start at 100 on each card&apos;s first kept sale. The line is the equal-weight average of those paths.
          Methodology is on <a className="text-brand-lime" href="#/how-we-price">How we price</a>.
        </p>
      </header>

      <div role="tablist" aria-label="Index desk" className="flex gap-2">
        {(
          [
            ['tape', 'Tape indexes'],
            ['ratios', 'Ratio desk'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`inline-flex min-h-[44px] items-center rounded-xl border px-4 text-sm font-bold ${
              tab === id ? 'border-brand-lime bg-brand-lime/10 text-brand-lime' : 'border-slate-800 text-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'ratios' ? (
        <Suspense fallback={<p className="text-sm text-slate-400">Loading the ratio desk…</p>}>
          <RatioDesk nowMs={AS_OF} />
        </Suspense>
      ) : null}

      {tab === 'tape' ? (
      <>
      <section className="grid gap-4 md:grid-cols-2">
        {categories.map((category) => (
          <section key={category.id} className="space-y-3 rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5">
            <h2 className="text-lg font-semibold text-white">{category.name}</h2>
            {category.supported ? (
              <>
                <p className="text-[11px] uppercase tracking-widest text-slate-500">
                  {category.cardIds.length} cards
                  {category.changePct != null ? ` · ${category.changePct > 0 ? '+' : ''}${category.changePct.toFixed(1)}%` : ''}
                </p>
                <IndexChart points={category.series} label={category.name} />
              </>
            ) : (
              <p className="text-sm leading-relaxed text-slate-300">{category.reason}</p>
            )}
          </section>
        ))}
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5">
        <h2 className="text-lg font-semibold text-white">Player index</h2>
        <label className="block text-[10px] font-black uppercase tracking-widest text-slate-500" htmlFor="player-index">
          Player
        </label>
        <select
          id="player-index"
          value={selected?.player ?? ''}
          onChange={(event) => setPlayer(event.target.value)}
          className="w-full max-w-sm rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
        >
          {players.map((row) => (
            <option key={row.player} value={row.player}>
              {row.player}
            </option>
          ))}
        </select>
        {selected ? <IndexChart points={selected.series} label={selected.player} /> : null}
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5">
        <h2 className="text-lg font-semibold text-white">Custom basket</h2>
        <p className="text-sm text-slate-400">Pick demo-tape cards. The basket stays in this browser.</p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {cards.map((card) => {
            const checked = basket.includes(card.cardId);
            return (
              <li key={card.cardId}>
                <label className="flex items-center gap-2 text-sm text-slate-200">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => {
                      const next = checked ? basket.filter((id) => id !== card.cardId) : [...basket, card.cardId];
                      setBasket(writeCustomBasket(next));
                    }}
                  />
                  <span>
                    {card.player} <span className="text-slate-500">{card.year}</span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
        <IndexChart points={basketSeries} label="Custom basket" />
      </section>
      </>
      ) : null}
    </article>
  );
}
