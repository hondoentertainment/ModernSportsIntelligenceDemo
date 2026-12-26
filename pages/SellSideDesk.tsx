import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import CopyField from '../components/decision/CopyField';
import OutlookBands from '../components/decision/OutlookBands';
import { NOT_FINANCIAL_ADVICE, sellQuote } from '../lib/decision/sellSide';
import { formatUsd } from '../lib/pricing/soldTape/format';
import { DEMO_COMPS_DISCLOSURE } from '../lib/pricing/soldTape/schema';
import { listTapeCards } from '../lib/pricing/soldTape/universe';

const SellSideDesk: React.FC = () => {
  const [params] = useSearchParams();
  const cards = useMemo(() => listTapeCards(), []);
  const requested = params.get('card');
  const initial = cards.some((card) => card.cardId === requested) ? requested : 'idx-wemby';
  const [cardId, setCardId] = useState(initial ?? 'idx-wemby');
  const quote = useMemo(() => sellQuote(cardId), [cardId]);

  return (
    <article className="mx-auto max-w-3xl space-y-8">
      <header className="space-y-3">
        <p role="status" aria-label="Demo" className="text-[10px] font-black uppercase tracking-widest text-rose-300">
          Demo data
        </p>
        <h1 className="font-bebas text-5xl tracking-wider text-white">Sell desk</h1>
        <p className="text-sm leading-relaxed text-slate-300">{DEMO_COMPS_DISCLOSURE}</p>
        <p className="text-sm font-semibold text-amber-200">{NOT_FINANCIAL_ADVICE}</p>
        <Link to="/dealer-workbench" className="text-sm font-bold text-brand-lime">Prepare a listing from your actual inventory</Link>
      </header>

      <label className="block space-y-2" htmlFor="sell-card">
        <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Card</span>
        <select
          id="sell-card"
          value={cardId}
          onChange={(event) => setCardId(event.target.value)}
          className="w-full rounded-xl border border-slate-800 bg-brand-charcoal px-3 py-3 text-sm text-white"
        >
          {cards.map((card) => (
            <option key={card.cardId} value={card.cardId}>
              {card.year} {card.player} {card.set}
            </option>
          ))}
        </select>
      </label>

      <section className="space-y-3 rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5" aria-label="List price">
        <p role="status" className="text-[10px] font-black uppercase tracking-widest text-rose-300">
          {quote.badgeLabel}
        </p>
        <h2 className="text-lg font-semibold text-white">{quote.label}</h2>
        {quote.unavailable ? <p className="text-sm text-slate-300">{quote.unavailable}</p> : null}
        <p className="text-sm text-slate-200">
          Suggested list {quote.listPrice == null ? 'unavailable' : formatUsd(quote.listPrice)} from the recency-weighted comps.
        </p>
        <p className="text-sm text-slate-200">
          Floor {quote.floor == null ? 'unavailable' : formatUsd(quote.floor)} is the lowest kept sale.
        </p>
        <p className="text-sm text-slate-300">
          Confidence {quote.confidence == null ? 'unavailable' : `${quote.confidence} of 5`} · {quote.compCount} comps used
        </p>
      </section>

      <section className="space-y-3" aria-label="Fee-aware net">
        <h2 className="text-lg font-semibold text-white">Net by venue</h2>
        {quote.venues.length === 0 ? (
          <p className="text-sm text-slate-400">No net until the tape has a mark.</p>
        ) : (
          <table className="w-full text-left text-sm text-slate-200">
            <thead className="text-[10px] font-black uppercase tracking-widest text-slate-500">
              <tr>
                <th className="py-2">Venue</th>
                <th className="py-2">Fee</th>
                <th className="py-2">Net</th>
              </tr>
            </thead>
            <tbody>
              {quote.venues.map((venue) => (
                <tr key={venue.id} className="border-t border-slate-800">
                  <td className="py-2">{venue.label}</td>
                  <td className="py-2 font-mono">{formatUsd(venue.fee)}</td>
                  <td className="py-2 font-mono">{formatUsd(venue.net)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="text-[11px] leading-relaxed text-slate-400">{quote.disclosure}</p>
      </section>

      <section className="space-y-4" aria-label="Listing copy">
        <h2 className="text-lg font-semibold text-white">Listing text</h2>
        <p className="text-sm text-slate-300">Copy only. Nothing is posted to eBay or anywhere else.</p>
        <CopyField label="Listing title" value={quote.title} />
        <CopyField label="Listing description" value={quote.description} />
      </section>

      <OutlookBands cardId={cardId} />
      <p className="text-sm font-semibold text-amber-200">{NOT_FINANCIAL_ADVICE}</p>
    </article>
  );
};

export default SellSideDesk;
