import { lazy, Suspense, useMemo, useState } from 'react';
import IndexChart from '../components/pricing/IndexChart';
import {
  indexSeries,
  listCategoryIndexes,
  readCustomBasket,
  tapeCards,
  writeCustomBasket,
} from '../lib/pricing/soldTape/indexes';
import {
  FEATURED_PLAYERS,
  INDEX_WINDOW_DAYS,
  listPricedPlayerIndexes,
  listSetIndexes,
} from '../lib/pricing/soldTape/pricedIndexes';
import { DEMO_COMPS_DISCLOSURE } from '../lib/pricing/soldTape/schema';
import { DEMO_SOLD_COMPS } from '../lib/pricing/soldTape/universe';

const RatioDesk = lazy(() => import('../components/pricing/RatioDesk'));

const AS_OF = Date.now();

export default function MarketIndexes() {
  const categories = useMemo(() => listCategoryIndexes(AS_OF), []);
  const players = useMemo(() => listPricedPlayerIndexes(AS_OF), []);
  const sets = useMemo(() => listSetIndexes(AS_OF), []);
  const featured = players.filter((row) => (FEATURED_PLAYERS as readonly string[]).includes(row.name));
  const cards = useMemo(() => tapeCards(), []);
  const [tab, setTab] = useState<'tape' | 'ratios'>('tape');
  const [player, setPlayer] = useState(players[0]?.name ?? '');
  const [basket, setBasket] = useState<string[]>(() => readCustomBasket());
  const selected = players.find((row) => row.name === player) ?? players[0];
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
          value={selected?.name ?? ''}
          onChange={(event) => setPlayer(event.target.value)}
          className="w-full max-w-sm rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
        >
          {players.map((row) => (
            <option key={row.id} value={row.name}>
              {row.name}
            </option>
          ))}
        </select>
        {selected ? (
          <>
            <p className="text-[11px] uppercase tracking-widest text-slate-500">
              {selected.cardIds.length} cards
              {selected.changePct != null ? ` · ${selected.changePct > 0 ? '+' : ''}${selected.changePct.toFixed(1)}% over ${INDEX_WINDOW_DAYS} days` : ''}
              {selected.confidence != null ? ` · confidence ${selected.confidence} of 5` : ''}
            </p>
            <IndexChart points={selected.series} label={selected.name} />
          </>
        ) : null}
      </section>

      <section className="space-y-3" data-testid="featured-player-indexes">
        <h2 className="text-lg font-semibold text-white">Featured player indexes</h2>
        <p className="text-sm text-slate-400">
          Wemby, Ohtani, and Caitlin Clark, priced with getCardValue on the demo tape. Demo tape.
        </p>
        <div className="grid gap-4 md:grid-cols-3">
          {featured.map((row) => (
            <section key={row.id} className="space-y-2 rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-4">
              <p className="text-[10px] font-black uppercase tracking-widest text-rose-300">Demo tape</p>
              <h3 className="text-base font-semibold text-white">{row.shortName}</h3>
              <p className="text-[11px] uppercase tracking-widest text-slate-500">
                {row.changePct != null ? `${row.changePct > 0 ? '+' : ''}${row.changePct.toFixed(1)}% / ${INDEX_WINDOW_DAYS}d` : 'No 90-day move'}
                {row.confidence != null ? ` · confidence ${row.confidence} of 5` : ''}
              </p>
            </section>
          ))}
        </div>
      </section>

      <section className="space-y-3" data-testid="set-indexes">
        <h2 className="text-lg font-semibold text-white">Set indexes</h2>
        <p className="text-sm text-slate-400">
          Prizm, Topps Chrome, and Topps Update, one line per year. Built from demo comps through getCardValue. Not a live Market Movers, Card Ladder, or Sports Card Investor index.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          {sets.map((row) => (
            <section key={row.id} className="space-y-2 rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-4">
              <p className="text-[10px] font-black uppercase tracking-widest text-rose-300">Demo tape</p>
              <h3 className="text-base font-semibold text-white">{row.name}</h3>
              <p className="text-[11px] uppercase tracking-widest text-slate-500">
                {row.cardIds.length} cards
                {row.changePct != null ? ` · ${row.changePct > 0 ? '+' : ''}${row.changePct.toFixed(1)}% over ${INDEX_WINDOW_DAYS} days` : ''}
                {row.confidence != null ? ` · confidence ${row.confidence} of 5` : ''}
              </p>
              <IndexChart points={row.series} label={row.name} />
            </section>
          ))}
        </div>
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
