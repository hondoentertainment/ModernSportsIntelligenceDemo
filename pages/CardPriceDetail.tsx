import { lazy, Suspense, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import PriceTruthMark from '../components/pricing/PriceTruthMark';
import {
  browseTape,
  filterTape,
  gradeLabel,
  OPEN_FILTERS,
  tapeFacets,
  type PriceFilter,
  type SalesFilter,
  type TapeFilters,
} from '../lib/pricing/soldTape/browse';
import { formatUsd } from '../lib/pricing/soldTape/format';
import { gradingRoi } from '../lib/pricing/soldTape/grades';
import { getCardValue } from '../lib/pricing/getCardValue';
import { byGrade, tapeCard } from '../lib/pricing/soldTape/universe';

const SoldCompChart = lazy(() =>
  import('../components/PortfolioSeriesChart').then((mod) => ({ default: mod.SoldCompSeriesChart })),
);
const PopBlock = lazy(() => import('../components/pricing/PopBlock'));

function money(value: number | null): string {
  return value == null ? 'No comps mark' : formatUsd(value);
}

function roiPercent(roi: number | null): string {
  if (roi == null) return 'n/a';
  return `${Math.round(roi * 100)}%`;
}

export default function CardPriceDetail() {
  const params = useParams();
  const rawId = params.cardId ? decodeURIComponent(params.cardId) : '';
  const cardId = rawId.includes(':') ? '' : rawId;
  const [filters, setFilters] = useState<TapeFilters>(OPEN_FILTERS);
  const [, setRevision] = useState(0);
  const rows = browseTape();
  const facets = tapeFacets(rows);
  const shown = filterTape(rows, filters);
  const card = cardId ? tapeCard(cardId) : null;
  const priced = cardId ? getCardValue(cardId) : null;
  const ladder = cardId ? byGrade(cardId) : [];
  const roi = card ? gradingRoi(card.cardId, { grader: card.grader, grade: card.grade }) : null;

  if (!cardId) {
    return (
      <article className="mx-auto max-w-3xl space-y-6">
        <header className="space-y-2">
          <p className="text-[10px] font-black uppercase tracking-widest text-rose-300">Demo tape</p>
          <h1 className="font-bebas text-5xl tracking-wider text-white">Card prices</h1>
          <p className="text-sm leading-relaxed text-slate-300">
            Pick a card on the seeded tape. Each price is a demo sold-comp mark, with filters for grade, sales, the past month, sport, and price.
          </p>
        </header>
        <p role="status" aria-label={`Showing ${shown.length} of ${rows.length} demo cards`} className="text-sm text-slate-200">
          Showing {shown.length} of {rows.length} demo cards
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <FilterSelect
            id="tape-sport"
            label="Sport"
            value={filters.sport}
            onChange={(sport) => setFilters((prev) => ({ ...prev, sport }))}
          >
            <option value="all">All sports ({rows.length})</option>
            {facets.sport.map((facet) => (
              <option key={facet.value} value={facet.value}>
                {facet.value} ({facet.count})
              </option>
            ))}
          </FilterSelect>
          <FilterSelect
            id="tape-grade"
            label="Grade"
            value={filters.grade}
            onChange={(grade) => setFilters((prev) => ({ ...prev, grade }))}
          >
            <option value="all">All grades ({rows.length})</option>
            {facets.grade.map((facet) => (
              <option key={facet.value} value={facet.value}>
                {facet.value} ({facet.count})
              </option>
            ))}
          </FilterSelect>
          <FilterSelect
            id="tape-sales"
            label="Sales"
            value={filters.sales}
            onChange={(sales) => setFilters((prev) => ({ ...prev, sales: sales as SalesFilter }))}
          >
            <option value="any">Any sales ({facets.sales.any})</option>
            <option value="2">At least 2 ({facets.sales.atLeast2})</option>
            <option value="4">At least 4 ({facets.sales.atLeast4})</option>
          </FilterSelect>
          <FilterSelect
            id="tape-month"
            label="Past month"
            value={filters.pastMonth}
            onChange={(pastMonth) => setFilters((prev) => ({ ...prev, pastMonth: pastMonth === 'past' ? 'past' : 'all' }))}
          >
            <option value="all">Any month ({rows.length})</option>
            <option value="past">Past month ({facets.pastMonth})</option>
          </FilterSelect>
          <FilterSelect
            id="tape-price"
            label="Price"
            value={filters.price}
            onChange={(price) => setFilters((prev) => ({ ...prev, price: price as PriceFilter }))}
          >
            <option value="any">Any price ({rows.length})</option>
            <option value="under-200">Under $200 ({facets.price.under200})</option>
            <option value="200-1000">$200 to $1,000 ({facets.price.mid})</option>
            <option value="over-1000">Over $1,000 ({facets.price.over1000})</option>
          </FilterSelect>
        </div>
        {shown.length === 0 ? (
          <p className="text-sm text-slate-400">No demo cards match these filters.</p>
        ) : (
          <ul className="divide-y divide-slate-800 rounded-2xl border border-slate-800 bg-brand-charcoal/60">
            {shown.map((row) => (
              <li key={row.card.cardId}>
                <Link
                  to={`/cards/${encodeURIComponent(row.card.cardId)}`}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-sm text-white hover:bg-slate-900/60"
                >
                  <span>
                    {row.card.player}{' '}
                    <span className="text-slate-500">
                      {row.card.year} {row.card.set} · {row.card.sport} · {row.gradeLabel}
                    </span>
                  </span>
                  <span className="text-right text-[10px] font-black uppercase tracking-widest text-brand-lime">
                    {money(row.value)}
                    <span className="mt-1 block font-normal normal-case tracking-normal text-slate-400">
                      {row.sales} sales{row.sales30 > 0 ? ' · past month' : ''}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </article>
    );
  }

  return (
    <article className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-2">
        <p className="text-[10px] font-black uppercase tracking-widest text-rose-300">Demo tape</p>
        <h1 className="font-bebas text-5xl tracking-wider text-white">{card?.player ?? 'Card price'}</h1>
        <p className="text-sm text-slate-400">
          {card
            ? `${card.year} ${card.set} · ${gradeLabel(card.grader, card.grade)} · ${card.sport}`
            : 'This id is not on the seeded tape.'}
        </p>
        {priced?.value != null && (
          <p data-testid="card-mark" className="font-mono text-2xl text-brand-lime">
            {formatUsd(priced.value)}
          </p>
        )}
      </header>
      {priced && (
        <Suspense fallback={<p className="text-sm text-slate-400">Loading sold-comp chart…</p>}>
          <SoldCompChart
            label={card?.player ?? 'Card'}
            kept={priced.comps}
            dropped={priced.excludedOutliers}
            leftOut={priced.userExcluded.map((row) => row.comp)}
          />
        </Suspense>
      )}
      <PriceTruthMark
        cardId={cardId}
        player={card?.player}
        grader={card?.grader}
        grade={card?.grade ?? null}
        defaultOpen
        reviewable
        onReviewed={() => setRevision((prev) => prev + 1)}
      />
      {priced && (
        <section aria-label="Confidence" className="space-y-3 rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5">
          <h2 className="text-lg font-semibold text-white">Confidence</h2>
          <p className="text-sm text-slate-200">{priced.confidence} of 5</p>
          <ul className="space-y-2">
            {priced.confidenceBreakdown.parts.map((part) => (
              <li key={part.id} className="text-sm text-slate-300">
                <span className="font-semibold text-white">{part.label}</span>
                <span className="ml-2 font-mono text-brand-lime">{part.score}</span>
                <span className="mt-0.5 block text-slate-400">{part.detail}</span>
              </li>
            ))}
          </ul>
          <p className="text-sm leading-relaxed text-slate-400">{priced.confidenceBreakdown.summary}</p>
        </section>
      )}
      {priced && (
        <section aria-label="Liquidity" className="space-y-2 rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5">
          <h2 className="text-lg font-semibold text-white">Liquidity</h2>
          <p className="text-sm text-slate-200">
            {priced.liquidity.sales30} sales in 30 days · {priced.liquidity.sales90} sales in 90 days
          </p>
          <p className="text-sm leading-relaxed text-slate-400">
            Kept sales on the demo tape. A dropped outlier is not counted. This is not a live market-depth feed.
          </p>
        </section>
      )}
      {ladder.length > 0 && (
        <section aria-label="Other grades" className="space-y-3 rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 className="text-lg font-semibold text-white">Other grades</h2>
            <p className="text-[10px] font-black uppercase tracking-widest text-rose-300">Demo ladder</p>
          </div>
          <p className="text-sm leading-relaxed text-slate-400">
            Demo marks across grader and grade, scaled from this card&apos;s last seeded sale. The row marked This grade is the one this page prices.
          </p>
          <ul className="divide-y divide-slate-800">
            {ladder.map((rung) => (
              <li key={rung.label} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="text-slate-200">
                  {rung.label}
                  {rung.held ? <span className="ml-2 text-[10px] font-black uppercase tracking-widest text-brand-lime">This grade</span> : null}
                </span>
                <span className="text-right font-mono text-slate-100">
                  {formatUsd(rung.value)}
                  <span className="ml-2 text-[10px] font-normal text-slate-500">pop {rung.pop.toLocaleString('en-US')}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {card && (
        <Suspense fallback={<p className="text-sm text-slate-400">Loading demo pop…</p>}>
          <PopBlock card={card} value={priced?.value ?? null} />
        </Suspense>
      )}
      {roi && (
        <section aria-label="Grading ROI" className="space-y-2 rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 className="text-lg font-semibold text-white">Grading ROI</h2>
            <p className="text-[10px] font-black uppercase tracking-widest text-rose-300">Demo fee</p>
          </div>
          <p className="text-sm text-slate-200">
            {roi.rawLabel} {money(roi.rawValue)} → {roi.gemLabel} {money(roi.gemValue)}
          </p>
          <p className="text-sm text-slate-300">
            Held grade {roi.heldLabel} {money(roi.heldValue)}. Net {money(roi.netToGem)} after a {formatUsd(roi.fee)} demo fee. ROI {roiPercent(roi.roiToGem)}.
          </p>
          <p className="text-sm leading-relaxed text-slate-400">{roi.disclosure}</p>
        </section>
      )}
      <p className="text-sm text-slate-400">
        <Link className="text-brand-lime" to="/cards">All demo cards</Link>
        {' · '}
        <Link className="text-brand-lime" to="/how-we-price">How we price</Link>
        {' · '}
        <Link className="text-brand-lime" to="/market-pulse">Market Pulse</Link>
      </p>
    </article>
  );
}

function FilterSelect({
  id,
  label,
  value,
  onChange,
  children,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (_value: string) => void;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-[10px] font-black uppercase tracking-widest text-slate-400">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-white"
      >
        {children}
      </select>
    </div>
  );
}
