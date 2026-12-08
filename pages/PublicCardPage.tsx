import { Link, useParams } from 'react-router-dom';
import PublicMeta from '../components/PublicMeta';
import PublicReachLayout from '../components/PublicReachLayout';
import { publicCardBySlug } from '../lib/reach/publicCards';
import { cardMeta, missingCardMeta } from '../lib/reach/publicMeta';

export default function PublicCardPage() {
  const { slug = '' } = useParams();
  const card = publicCardBySlug(slug);
  if (!card) {
    const meta = missingCardMeta();
    return (
      <PublicReachLayout>
        <PublicMeta meta={meta} />
        <article>
          <p className="text-[10px] font-black uppercase tracking-widest text-rose-300">Demo</p>
          <h1 className="mt-2 font-bebas text-5xl tracking-wide text-white">Card not on the demo tape</h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-300">{meta.description}</p>
          <p className="mt-6">
            <Link to="/c" className="text-brand-lime">
              All demo cards
            </Link>
          </p>
        </article>
      </PublicReachLayout>
    );
  }

  const meta = cardMeta(card);
  const pop = card.population;
  const gem = pop.gemRate == null ? 'n/a' : `${(pop.gemRate * 100).toFixed(1)}%`;
  return (
    <PublicReachLayout>
      <PublicMeta meta={meta} />
      <article>
        <p role="status" className="text-[10px] font-black uppercase tracking-widest text-rose-300">
          {card.badgeLabel}
        </p>
        <h1 className="mt-2 font-bebas text-5xl tracking-wide text-white">{card.player}</h1>
        <p className="mt-2 text-sm text-slate-400">
          {card.year} {card.set} · {card.gradeLabel} · {card.sport}
        </p>
        <p className="mt-6 text-[10px] font-black uppercase tracking-widest text-slate-500">Demo estimate</p>
        <p className="font-bebas text-6xl tracking-wide text-white">{card.priceLabel}</p>
        <p className="mt-3 text-sm text-slate-200">
          Confidence <span className="font-semibold text-white">{card.confidence} of 5</span>
          {' · '}
          <span className="font-semibold text-white">{card.compsCount}</span> comps
        </p>
        <p className="mt-4 text-sm leading-relaxed text-slate-300">{card.summary}</p>

        <section className="mt-8 space-y-2 rounded-2xl border border-slate-800 bg-slate-900/50 p-5">
          <h2 className="text-lg font-semibold text-white">Demo population</h2>
          {pop.popAtGrade == null ? (
            <p className="text-sm text-slate-300">No demo count at this grade.</p>
          ) : (
            <p className="text-sm text-slate-300">
              Pop at {card.gradeLabel}: {pop.popAtGrade.toLocaleString()}. Higher: {(pop.popHigher ?? 0).toLocaleString()}.
            </p>
          )}
          <p className="text-sm text-slate-300">
            Total demo pop {(pop.totalPop ?? 0).toLocaleString()}. Demo gem rate {gem}.
          </p>
          <p className="text-sm leading-relaxed text-slate-400">{pop.message}</p>
        </section>

        <p className="mt-8">
          <Link
            to={`/signup?track=${card.slug}`}
            className="inline-flex rounded-xl bg-brand-lime px-4 py-3 text-sm font-black uppercase tracking-widest text-brand-charcoal"
          >
            Track this card
          </Link>
        </p>
        <p className="mt-4 text-sm text-slate-400">
          <Link to="/login" className="text-brand-lime">
            Try the demo
          </Link>
          {' · '}
          <Link to="/c" className="text-brand-lime">
            All demo cards
          </Link>
        </p>
        <p className="mt-6 text-xs leading-relaxed text-slate-500">{card.disclosure}</p>
      </article>
    </PublicReachLayout>
  );
}
