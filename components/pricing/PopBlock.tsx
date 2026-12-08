import { useMemo } from 'react';
import PopGrowthWidget from '../PopGrowthWidget';
import { tapeScarcity } from '../../lib/analytics/popGrowthService';
import { popDemo, type TapeCard } from '../../lib/pricing/soldTape/universe';
import type { CardInventory } from '../../types';

interface Props {
  card: TapeCard;
  value: number | null;
}

function gradingCompany(grader: TapeCard['grader']): CardInventory['gradingCompany'] {
  if (grader === 'PSA' || grader === 'BGS' || grader === 'SGC' || grader === 'CSG' || grader === 'HGA') return grader;
  return 'Other';
}

function asInventory(card: TapeCard, value: number | null): CardInventory {
  const graded = card.grader !== 'RAW';
  return {
    id: card.cardId,
    player: card.player,
    year: card.year,
    manufacturer: 'Demo',
    cardNumber: card.cardId,
    set: card.set,
    sport: card.sport,
    league: card.league,
    isAutographed: false,
    condition: graded ? `${card.grader} ${card.grade ?? ''}`.trim() : 'Raw',
    isGraded: graded,
    ...(graded ? { gradingCompany: gradingCompany(card.grader), grade: card.grade ?? undefined } : {}),
    purchasePrice: value ?? 0,
    purchaseDate: '2026-06-01',
    ...(value != null ? { currentValue: value } : {}),
  };
}

export default function PopBlock({ card, value }: Props) {
  const inventory = useMemo(() => asInventory(card, value), [card, value]);
  const scarcity = useMemo(() => {
    const census = popDemo(card.cardId);
    return census ? tapeScarcity(inventory, census) : null;
  }, [card.cardId, inventory]);
  const trend = scarcity?.popTrend ?? [];
  const first = trend[0];
  const last = trend[trend.length - 1];

  return (
    <section aria-label="Scarcity" className="space-y-4">
      <div className="space-y-3 rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-lg font-semibold text-white">Scarcity</h2>
          <p className="text-[10px] font-black uppercase tracking-widest text-rose-300">Demo pop</p>
        </div>
        {scarcity ? (
          <>
            <dl className="grid grid-cols-3 gap-3 text-sm">
              <div>
                <dt className="text-[10px] font-black uppercase tracking-widest text-slate-500">Pop count</dt>
                <dd className="font-mono text-white">{scarcity.popAtGrade.toLocaleString('en-US')}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-black uppercase tracking-widest text-slate-500">Pop higher</dt>
                <dd className="font-mono text-white">{scarcity.popHigher.toLocaleString('en-US')}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-black uppercase tracking-widest text-slate-500">Total pop</dt>
                <dd className="font-mono text-white">{scarcity.totalPop.toLocaleString('en-US')}</dd>
              </div>
            </dl>
            <p className="text-sm text-slate-200">
              Gem rate {scarcity.gemRate.toFixed(1)}% · {scarcity.gemRateTrend}
            </p>
            {first && last && (
              <p className="text-sm text-slate-300">
                Demo pop trend: {first.month} {first.totalPop.toLocaleString('en-US')} → {last.month}{' '}
                {last.totalPop.toLocaleString('en-US')}
              </p>
            )}
            <p className="text-sm leading-relaxed text-slate-500">{scarcity.disclosure}</p>
          </>
        ) : (
          <p className="text-sm text-slate-400">No demo population for this id.</p>
        )}
      </div>
      <PopGrowthWidget cards={[inventory]} demo />
    </section>
  );
}
