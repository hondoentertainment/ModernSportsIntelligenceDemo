import { Link } from 'react-router-dom';
import PublicMeta from '../components/PublicMeta';
import PublicReachLayout from '../components/PublicReachLayout';
import { listPublicCards } from '../lib/reach/publicCards';
import { cardIndexMeta } from '../lib/reach/publicMeta';

export default function PublicCardIndex() {
  const cards = listPublicCards();
  const meta = cardIndexMeta(cards.length);
  return (
    <PublicReachLayout>
      <PublicMeta meta={meta} />
      <article>
        <p role="status" className="text-[10px] font-black uppercase tracking-widest text-rose-300">
          Demo
        </p>
        <h1 className="mt-2 font-bebas text-5xl tracking-wide text-white">Demo card estimates</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300">
          {cards.length} cards from the seeded tape. Each page shows a demo estimate, confidence from 1 to 5, and the
          comps count. Not a live sale price.
        </p>
        <ul className="mt-8 divide-y divide-slate-800">
          {cards.map((card) => (
            <li key={card.cardId} className="py-4">
              <Link to={`/c/${card.slug}`} className="text-base font-semibold text-white hover:text-brand-lime">
                {card.year} {card.player} {card.set}
              </Link>
              <p className="mt-1 text-sm text-slate-400">
                {card.gradeLabel} · demo estimate {card.priceLabel} · confidence {card.confidence} of 5 · {card.compsCount}{' '}
                comps · {card.badgeLabel}
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-8 text-sm">
          <Link to="/market-brief" className="text-brand-lime">
            Weekly market brief
          </Link>
        </p>
      </article>
    </PublicReachLayout>
  );
}
