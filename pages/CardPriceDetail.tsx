import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import PriceTruthMark from '../components/pricing/PriceTruthMark';
import { formatUsd } from '../lib/pricing/soldTape/format';
import { getCardValue } from '../lib/pricing/getCardValue';
import { tapeCard } from '../lib/pricing/soldTape/universe';

export default function CardPriceDetail() {
  const params = useParams();
  const cardId = params.cardId ? decodeURIComponent(params.cardId) : '';
  const card = useMemo(() => (cardId ? tapeCard(cardId) : null), [cardId]);
  const priced = useMemo(() => (cardId ? getCardValue(cardId) : null), [cardId]);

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
      {cardId ? (
        <PriceTruthMark
          cardId={cardId}
          player={card?.player}
          grader={card?.grader}
          grade={card?.grade ?? null}
          defaultOpen
        />
      ) : (
        <p className="text-sm text-slate-400">Open a card from the collection or from Market Pulse.</p>
      )}
      <p className="text-sm text-slate-400">
        <a className="text-brand-lime" href="#/how-we-price">How we price</a>
        {' · '}
        <a className="text-brand-lime" href="#/market-pulse">Market Pulse</a>
      </p>
    </article>
  );
}
