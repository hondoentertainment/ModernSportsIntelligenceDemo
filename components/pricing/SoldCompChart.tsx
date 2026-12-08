import type { SoldComp } from '../../lib/pricing/soldTape/schema';

interface Props {
  label: string;
  kept: readonly SoldComp[];
  dropped: readonly SoldComp[];
  leftOut?: readonly SoldComp[];
}

type Kind = 'kept' | 'dropped' | 'left';

interface PlotPoint {
  soldAt: string;
  price: number;
  kind: Kind;
}

const WIDTH = 320;
const HEIGHT = 128;
const PAD = 16;

function stamp(soldAt: string): number | null {
  const ts = Date.parse(soldAt);
  return Number.isNaN(ts) ? null : ts;
}

/**
 * Kept sales, Tukey outliers, and sales the collector set aside.
 * SVG only. This module is loaded with PortfolioSeriesChart so recharts stays
 * out of the main bundle.
 */
export default function SoldCompChart({ label, kept, dropped, leftOut = [] }: Props) {
  const points: PlotPoint[] = [
    ...kept.map((comp) => ({ soldAt: comp.soldAt, price: comp.price, kind: 'kept' as const })),
    ...dropped.map((comp) => ({ soldAt: comp.soldAt, price: comp.price, kind: 'dropped' as const })),
    ...leftOut.map((comp) => ({ soldAt: comp.soldAt, price: comp.price, kind: 'left' as const })),
  ].filter((point) => stamp(point.soldAt) != null && point.price > 0);

  return (
    <section aria-label="Sold-comp chart" className="space-y-3 rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="text-lg font-semibold text-white">Sold comps</h2>
        <p className="text-[10px] font-black uppercase tracking-widest text-rose-300">Demo tape</p>
      </div>
      <p className="text-sm leading-relaxed text-slate-400">
        Kept sales stay in the mark. Dropped sales are outliers. A sale you mark wrong is left out of the next mark.
      </p>
      {points.length === 0 ? (
        <p className="text-sm text-slate-400">No demo sales to chart.</p>
      ) : (
        <ChartSvg label={label} points={points} />
      )}
      <ul className="flex flex-wrap gap-4 text-[11px] text-slate-300">
        <li className="text-brand-lime">Kept {kept.length}</li>
        <li className="text-rose-300">Dropped {dropped.length}</li>
        <li className="text-slate-400">Left out {leftOut.length}</li>
      </ul>
    </section>
  );
}

function ChartSvg({ label, points }: { label: string; points: PlotPoint[] }) {
  const times = points.map((point) => stamp(point.soldAt) ?? 0);
  const prices = points.map((point) => point.price);
  const minT = Math.min(...times);
  const maxT = Math.max(...times);
  const minP = Math.min(...prices);
  const maxP = Math.max(...prices);
  const spanT = maxT - minT || 1;
  const spanP = maxP - minP || 1;
  const xy = (point: PlotPoint) => {
    const t = stamp(point.soldAt) ?? minT;
    const x = PAD + ((t - minT) / spanT) * (WIDTH - PAD * 2);
    const y = PAD + (1 - (point.price - minP) / spanP) * (HEIGHT - PAD * 2);
    return { x, y };
  };
  const keptLine = points
    .filter((point) => point.kind === 'kept')
    .sort((a, b) => a.soldAt.localeCompare(b.soldAt))
    .map((point) => {
      const { x, y } = xy(point);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      role="img"
      aria-label={`${label} demo sold comps. ${points.filter((point) => point.kind === 'kept').length} kept, ${points.filter((point) => point.kind === 'dropped').length} dropped.`}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="h-36 w-full"
    >
      {keptLine && <polyline fill="none" stroke="currentColor" strokeWidth="1.5" points={keptLine} className="text-brand-lime" />}
      {points.map((point, index) => {
        const { x, y } = xy(point);
        if (point.kind === 'dropped') {
          return (
            <g key={`${point.kind}-${point.soldAt}-${index}`} className="text-rose-400">
              <line x1={x - 4} y1={y - 4} x2={x + 4} y2={y + 4} stroke="currentColor" strokeWidth="1.5" />
              <line x1={x - 4} y1={y + 4} x2={x + 4} y2={y - 4} stroke="currentColor" strokeWidth="1.5" />
            </g>
          );
        }
        if (point.kind === 'left') {
          return <circle key={`${point.kind}-${point.soldAt}-${index}`} cx={x} cy={y} r="4" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-slate-400" />;
        }
        return <circle key={`${point.kind}-${point.soldAt}-${index}`} cx={x} cy={y} r="3.5" fill="currentColor" className="text-brand-lime" />;
      })}
    </svg>
  );
}
