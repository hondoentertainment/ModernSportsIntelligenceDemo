import { useMemo } from 'react';
import { buildHotList, HOT_LIST_DISCLOSURE, type HotListRow } from '../../lib/reports/hotList';

function Row({ row }: { row: HotListRow }) {
  const tone =
    row.call === 'Buy' ? 'text-emerald-300' : row.call === 'Sell' ? 'text-rose-300' : 'text-amber-200';
  return (
    <li className="space-y-1 rounded-xl border border-slate-800 bg-slate-950/40 px-3 py-2">
      <div className="flex items-center justify-between gap-3 text-sm">
        <a className="text-white" href={`#/cards/${encodeURIComponent(row.cardId)}`}>
          {row.player}
        </a>
        <span className={`text-xs font-black uppercase tracking-widest ${tone}`}>{row.call}</span>
      </div>
      <p className="text-[11px] text-slate-400">
        {row.year} {row.set} · confidence {row.confidence} of 5
      </p>
      <ul className="space-y-0.5 text-[11px] leading-relaxed text-slate-300">
        {row.reasons.map(reason => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
    </li>
  );
}

export default function DemoHotList({ nowMs }: { nowMs?: number }) {
  const report = useMemo(() => buildHotList(nowMs), [nowMs]);
  return (
    <section aria-label="Demo hot list" data-testid="demo-hot-list" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold text-white">Demo hot list</h2>
        <span className="rounded-full border border-rose-500/40 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-rose-300">
          Demo
        </span>
      </div>
      <p className="text-xs leading-relaxed text-slate-400">{HOT_LIST_DISCLOSURE}</p>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <h3 className="mb-2 text-[10px] font-black uppercase tracking-widest text-emerald-300">Hot</h3>
          <ul className="space-y-2">
            {report.hot.length === 0 ? (
              <li className="text-sm text-slate-400">No hot prints on the demo tape.</li>
            ) : (
              report.hot.map(row => <Row key={row.cardId} row={row} />)
            )}
          </ul>
        </div>
        <div>
          <h3 className="mb-2 text-[10px] font-black uppercase tracking-widest text-rose-300">Cold</h3>
          <ul className="space-y-2">
            {report.cold.length === 0 ? (
              <li className="text-sm text-slate-400">No cold prints on the demo tape.</li>
            ) : (
              report.cold.map(row => <Row key={row.cardId} row={row} />)
            )}
          </ul>
        </div>
      </div>
    </section>
  );
}
