import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Sport } from '../types';
import {
  BELOW_COMPS_DISCLOSURE,
  dealToTargetDraft,
  filterDeals,
  loadDealsFeed,
  saveDealPin,
  type BelowCompDeal,
} from '../lib/deals/belowCompsFeed';
import { isFeatureEnabled } from '../lib/featureFlags';
import { ebayAdapter } from '../lib/integrations/ebayAdapter';
import { useSupabaseInventory } from '../lib/utils/useSupabaseInventory';

const SPORTS: Array<Sport | 'all'> = [
  'all',
  'Baseball',
  'Basketball',
  'Football',
  'Hockey',
  'Soccer',
];

const DealsFeed: React.FC = () => {
  const { addTarget } = useSupabaseInventory();
  const [deals, setDeals] = useState<BelowCompDeal[]>([]);
  const [sourceLabel, setSourceLabel] = useState(BELOW_COMPS_DISCLOSURE);
  const [player, setPlayer] = useState('');
  const [grade, setGrade] = useState('all');
  const [sport, setSport] = useState<Sport | 'all'>('all');
  const [maxPrice, setMaxPrice] = useState('');
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const ebayLive = isFeatureEnabled('USE_REAL_EBAY');
    void loadDealsFeed({
      ebayLive,
      search: ebayLive
        ? async query => {
            const response = await ebayAdapter.searchListings({
              playerName: query.player,
              cardYear: query.year,
              cardSet: query.setName,
              cardNumber: query.cardNumber,
              grade: query.grade,
              limit: 5,
            });
            return response.itemSummaries ?? [];
          }
        : undefined,
    }).then(result => {
      if (cancelled) return;
      setDeals(result.deals);
      setSourceLabel(result.sourceLabel);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const visible = useMemo(() => {
    const cap = maxPrice.trim() === '' ? null : Number(maxPrice);
    return filterDeals(deals, {
      player,
      grade,
      sport,
      maxPrice: cap != null && Number.isFinite(cap) ? cap : null,
    });
  }, [deals, player, grade, sport, maxPrice]);

  const save = (deal: BelowCompDeal) => {
    saveDealPin(deal);
    void addTarget({
      ...dealToTargetDraft(deal),
      id: `deal-target-${deal.id}`,
      createdAt: new Date().toISOString(),
      status: 'active',
    });
    setNote(`${deal.player} is on the watchlist and the card-show shopping list.`);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-1 pb-24">
      <header className="space-y-2">
        <h1 className="font-bebas text-5xl leading-none tracking-tight text-white sm:text-6xl">
          Deals <span className="text-brand-lime">under comps</span>
        </h1>
        <p className="text-sm text-slate-300">{BELOW_COMPS_DISCLOSURE}</p>
        <p className="text-xs text-slate-400">{sourceLabel}</p>
      </header>

      <form
        aria-label="Deal filters"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2"
        onSubmit={event => event.preventDefault()}
      >
        <label className="space-y-1 text-xs font-bold uppercase tracking-widest text-slate-400">
          Player
          <input
            value={player}
            onChange={event => setPlayer(event.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm font-medium normal-case tracking-normal text-white"
          />
        </label>
        <label className="space-y-1 text-xs font-bold uppercase tracking-widest text-slate-400">
          Grade
          <select
            value={grade}
            onChange={event => setGrade(event.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm font-medium normal-case tracking-normal text-white"
          >
            <option value="all">All grades</option>
            <option value="PSA 10">PSA 10</option>
            <option value="PSA 9">PSA 9</option>
            <option value="BGS 9.5">BGS 9.5</option>
            <option value="SGC 10">SGC 10</option>
            <option value="Raw">Raw</option>
          </select>
        </label>
        <label className="space-y-1 text-xs font-bold uppercase tracking-widest text-slate-400">
          Sport
          <select
            value={sport}
            onChange={event => setSport(event.target.value as Sport | 'all')}
            className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm font-medium normal-case tracking-normal text-white"
          >
            {SPORTS.map(option => (
              <option key={option} value={option}>
                {option === 'all' ? 'All sports' : option}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs font-bold uppercase tracking-widest text-slate-400">
          Max price
          <input
            inputMode="decimal"
            value={maxPrice}
            onChange={event => setMaxPrice(event.target.value)}
            placeholder="Any"
            className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm font-medium normal-case tracking-normal text-white"
          />
        </label>
      </form>

      {note && (
        <p role="status" className="text-sm text-emerald-300">
          {note}
        </p>
      )}

      {visible.length === 0 ? (
        <p className="text-sm text-slate-400">No demo listing matches those filters.</p>
      ) : (
        <ul aria-label="Listings under comps" className="space-y-3">
          {visible.map(deal => (
            <li
              key={deal.id}
              className="space-y-2 rounded-2xl border border-slate-800 bg-brand-slate p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-white">{deal.player}</h2>
                  <p className="text-sm text-slate-300">
                    {deal.detail} · {deal.grade} · {deal.sport}
                  </p>
                </div>
                <p className="font-mono text-lg text-brand-lime">{deal.pctBelow.toFixed(1)}%</p>
              </div>
              <p className="text-sm text-slate-300">
                Ask ${Math.round(deal.askUsd).toLocaleString()} · comp $
                {Math.round(deal.compUsd).toLocaleString()} · {deal.valuationLabel}
              </p>
              <p className="text-[11px] uppercase tracking-widest text-slate-500">
                {deal.source === 'demo' ? 'Demo listing' : 'eBay Browse'}
              </p>
              <button
                type="button"
                onClick={() => save(deal)}
                className="inline-flex min-h-[44px] items-center rounded-xl bg-brand-lime px-4 text-sm font-bold text-brand-charcoal"
              >
                Save to watchlist
              </button>
            </li>
          ))}
        </ul>
      )}

      <Link
        to="/local-card-shows"
        className="inline-flex min-h-[44px] items-center text-sm font-bold text-brand-lime"
      >
        Open the card-show buying desk
      </Link>
    </div>
  );
};

export default DealsFeed;
