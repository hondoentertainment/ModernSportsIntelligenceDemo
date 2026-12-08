import { Link } from 'react-router-dom';
import PublicMeta from '../components/PublicMeta';
import PublicReachLayout from '../components/PublicReachLayout';
import { renderBriefEmail } from '../lib/reach/briefEmail';
import { buildMarketBrief, formatSignedPct } from '../lib/reach/marketBrief';
import { marketBriefMeta } from '../lib/reach/publicMeta';
import { formatUsd } from '../lib/pricing/soldTape/format';

function MoverList({ rows }: { rows: { cardId: string; player: string; changePct: number; slug: string | null }[] }) {
  if (rows.length === 0) return <p className="text-sm text-slate-400">None on this demo tape.</p>;
  return (
    <ul className="space-y-2">
      {rows.map((row) => (
        <li key={row.cardId} className="text-sm text-slate-200">
          {row.slug ? (
            <Link to={`/c/${row.slug}`} className="text-brand-lime">
              {row.player}
            </Link>
          ) : (
            row.player
          )}{' '}
          {formatSignedPct(row.changePct)}
        </li>
      ))}
    </ul>
  );
}

export default function MarketBriefPage() {
  const brief = buildMarketBrief();
  const email = renderBriefEmail(brief);
  const meta = marketBriefMeta();
  return (
    <PublicReachLayout>
      <PublicMeta meta={meta} />
      <article>
        <p role="status" className="text-[10px] font-black uppercase tracking-widest text-rose-300">
          Demo
        </p>
        <h1 className="mt-2 font-bebas text-5xl tracking-wide text-white">Weekly market brief</h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-300">
          {brief.weekLabel}. Indexes and movers from the seeded tape. This email preview is not sent.
        </p>
        <p className="mt-4 text-sm text-slate-300">
          Breadth {brief.breadth.advancing} advancing, {brief.breadth.declining} declining, {brief.breadth.unchanged}{' '}
          unchanged. Volume {brief.volume.sales} sales, {formatUsd(brief.volume.dollars)}, over {brief.volume.windowDays}{' '}
          demo-clock days.
        </p>

        <section className="mt-8">
          <h2 className="text-lg font-semibold text-white">Indexes</h2>
          <ul className="mt-3 space-y-2">
            {brief.indexes.map((row) => (
              <li key={row.id} className="text-sm text-slate-300">
                <span className="text-white">{row.name}</span>
                {row.supported ? (
                  <>
                    {' '}
                    {formatSignedPct(row.changePct)} · {row.cards} cards
                  </>
                ) : (
                  <> — {row.reason}</>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-slate-400">
            {brief.playerIndexCount} player indexes. Largest moves:{' '}
            {brief.topPlayerIndexes.map((row) => `${row.player} ${formatSignedPct(row.changePct)}`).join(', ') || 'n/a'}.
          </p>
        </section>

        <section className="mt-8 grid gap-6 md:grid-cols-2">
          <div>
            <h2 className="text-lg font-semibold text-white">Movers up</h2>
            <div className="mt-3">
              <MoverList rows={brief.gainers} />
            </div>
          </div>
          <div>
            <h2 className="text-lg font-semibold text-white">Movers down</h2>
            <div className="mt-3">
              <MoverList rows={brief.losers} />
            </div>
          </div>
        </section>

        <section className="mt-8">
          <h2 className="text-lg font-semibold text-white">Hot list</h2>
          <p className="mt-3 text-sm text-slate-300">{brief.hotListNote}</p>
          {brief.hotList.length === 0 ? null : (
            <ul className="mt-3 space-y-2">
              {brief.hotList.map((row) => (
                <li key={`${row.stance}-${row.name}`} className="text-sm text-slate-300">
                  {row.name} · {row.stance} · {row.note}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="mt-8">
          <h2 className="text-lg font-semibold text-white">Email preview</h2>
          <p className="mt-2 text-sm text-slate-400">HTML only. No message is sent from this page.</p>
          <pre className="mt-4 max-h-96 overflow-auto rounded-2xl border border-slate-800 bg-slate-950 p-4 text-xs leading-relaxed text-slate-300">
            {email}
          </pre>
        </section>

        <p className="mt-8 text-xs leading-relaxed text-slate-500">{brief.disclosure}</p>
        <p className="mt-4 text-sm">
          <Link to="/c" className="text-brand-lime">
            Demo cards
          </Link>
        </p>
      </article>
    </PublicReachLayout>
  );
}
