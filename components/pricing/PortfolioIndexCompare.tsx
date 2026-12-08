import { useMemo } from 'react';
import type { CardInventory } from '../../types';
import { equalShare } from '../../lib/analytics/equalShare';
import { INDEX_BEAT_NOTE, indexBeat } from '../../lib/analytics/indexBeat';
import { compsPortfolioGap } from '../../lib/pricing/soldTape/indexes';
import { collectionIndexGaps } from '../../lib/pricing/soldTape/pricedIndexes';

interface Props {
  inventory: readonly CardInventory[];
}

export default function PortfolioIndexCompare({ inventory }: Props) {
  const beat = useMemo(() => indexBeat(inventory), [inventory]);
  const share = useMemo(() => equalShare(inventory), [inventory]);
  const comps = useMemo(
    () => compsPortfolioGap(inventory.map((card) => ({ cardId: card.id, status: card.status }))),
    [inventory],
  );
  const gaps = useMemo(
    () =>
      collectionIndexGaps(
        inventory.map((card) => ({
          cardId: card.id,
          player: card.player,
          year: card.year,
          set: card.set,
          manufacturer: card.manufacturer,
          status: card.status,
        })),
      ),
    [inventory],
  );

  return (
    <section
      aria-label="Portfolio versus index"
      data-testid="portfolio-index-compare"
      className="rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5 md:p-6"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-white">Portfolio vs index</h3>
        <a href="#/indexes" className="text-[10px] font-black uppercase tracking-widest text-brand-lime">
          Indexes
        </a>
      </div>
      <p className="text-xs leading-relaxed text-slate-200">{beat.copy}</p>
      <p className="mt-2 text-xs leading-relaxed text-slate-200">{share.copy}</p>
      <p className="mt-2 text-xs leading-relaxed text-slate-200">{comps.copy}</p>
      <div className="mt-3 space-y-2" data-testid="index-gap-lines">
        <p className="text-[10px] font-black uppercase tracking-widest text-rose-300">Demo tape</p>
        {gaps.length === 0 ? (
          <p className="text-xs leading-relaxed text-slate-300">
            None of the priced cards in this book sit on a player or set index yet. Demo tape.
          </p>
        ) : (
          <ul className="space-y-2">
            {gaps.map((gap) => (
              <li key={gap.id} className="text-xs leading-relaxed text-slate-200">
                {gap.copy}
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-slate-500">{INDEX_BEAT_NOTE}</p>
    </section>
  );
}
