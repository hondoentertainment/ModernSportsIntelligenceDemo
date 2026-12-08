import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import PriceTruthMark from '../components/pricing/PriceTruthMark';
import { formatUsd } from '../lib/pricing/soldTape/format';
import { getCardValue } from '../lib/pricing/getCardValue';
import { listTapeCards, tapeCard } from '../lib/pricing/soldTape/universe';

export default function CardPriceDetail() {
  const params = useParams();
  const rawId = params.cardId ? decodeURIComponent(params.cardId) : '';
  const cardId = rawId.includes(':') ? '' : rawId;
  const cards = useMemo(() => listTapeCards(), []);
  const card = useMemo(() => (cardId ? tapeCard(cardId) : null), [cardId]);
  const priced = useMemo(() => (cardId ? getCardValue(cardId) : null), [cardId]);

  if (!cardId) {
    return (
      <article className="mx-auto max-w-3xl space-y-6">
        <header className="space-y-2">
          <p className="text-[10px] font-black uppercase tracking-widest text-rose-300">Demo tape</p>
          <h1 className="font-bebas text-5xl tracking-wider text-white">Card prices</h1>
          <p className="text-sm leading-relaxed text-slate-300">
            Pick a card on the seeded tape. Each price is a demo sold-comp mark, not a live feed.
          </p>
        </header>
        <ul className="divide-y divide-slate-800 rounded-2xl border border-slate-800 bg-brand-charcoal/60">
          {cards.map((row) => (
            <li key={row.cardId}>
              <Link
                to={`/cards/${encodeURIComponent(row.cardId)}`}
                className="flex items-center justify-between gap-3 px-4 py-3 text-sm text-white hover:bg-slate-900/60"
              >
                <span>
                  {row.player} <span className="text-slate-500">{row.year} {row.set}</span>
                </span>
                <span className="text-[10px] font-black uppercase tracking-widest text-brand-lime">Price</span>
              </Link>
            </li>
          ))}
        </ul>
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
            ? `${card.year} ${card.set} · ${card.grader === 'RAW' ? 'Raw' : `${card.grader} ${card.grade ?? ''}`}`
            : 'This id is not on the seeded tape.'}
        </p>
        {priced?.value != null && <p className="font-mono text-2xl text-brand-lime">{formatUsd(priced.value)}</p>}
      </header>
      <PriceTruthMark
        cardId={cardId}
        player={card?.player}
        grader={card?.grader}
        grade={card?.grade ?? null}
        defaultOpen
      />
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
