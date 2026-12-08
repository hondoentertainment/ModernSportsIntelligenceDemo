import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import type { CardInventory } from '../../types';
import {
  buildRatioDesk,
  RATIO_DESK_DISCLOSURE,
  type RatioStats,
} from '../../lib/analytics/ratioIntelligence';
import { useSupabaseInventory } from '../../lib/utils/useSupabaseInventory';

function formatStat(value: number | null): string {
  return value == null ? '—' : value.toFixed(2);
}

function StatBlock({ title, stats }: { title: string; stats: RatioStats }) {
  const cells: Array<[string, number | null]> = [
    ['Avg', stats.avg],
    ['Median', stats.median],
    ['Std dev', stats.stdDev],
    ['Min', stats.min],
    ['Max', stats.max],
  ];
  return (
    <section className="space-y-2 rounded-2xl border border-slate-800 bg-slate-950/40 p-4">
      <h3 className="text-sm font-semibold text-white">{title}</h3>
      <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">{stats.count} ratios</p>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {cells.map(([label, value]) => (
          <div key={label}>
            <dt className="text-[10px] font-black uppercase tracking-widest text-slate-500">{label}</dt>
            <dd className="font-mono text-sm text-slate-100">{formatStat(value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default function RatioDesk({
  inventory,
  nowMs,
}: {
  inventory?: readonly CardInventory[];
  nowMs?: number;
}) {
  const book = useSupabaseInventory();
  const cards = inventory ?? book.inventory;
  const desk = useMemo(() => buildRatioDesk(cards, nowMs), [cards, nowMs]);
  const outliers = desk.points.filter(point => point.outlierVsRatio).slice(0, 6);
  return (
    <section aria-label="Ratio desk" data-testid="ratio-desk" className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold text-white">Ratio desk</h2>
        <span className="rounded-full border border-rose-500/40 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-rose-300">
          Demo
        </span>
      </div>
      <p className="text-xs leading-relaxed text-slate-400">{RATIO_DESK_DISCLOSURE}</p>
      <StatBlock title="Grade ratios" stats={desk.grade} />
      <StatBlock title="Player ratios" stats={desk.player} />
      <StatBlock title="Variation ratios" stats={desk.variation} />
      <div className="space-y-2">
        <h3 className="text-[10px] font-black uppercase tracking-widest text-slate-500">Outlier vs ratio</h3>
        {outliers.length === 0 ? (
          <p className="text-sm text-slate-400">No outlier versus the ratio spread on this demo tape.</p>
        ) : (
          <ul className="space-y-2">
            {outliers.map(point => (
              <li key={`${point.kind}-${point.id}`} className="flex items-center justify-between gap-3 text-sm">
                <span className="text-slate-200">
                  {point.label} · {point.ratio.toFixed(2)}
                </span>
                <Link className="font-bold text-brand-lime" to={point.dealsHref}>
                  Outlier vs ratio
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
