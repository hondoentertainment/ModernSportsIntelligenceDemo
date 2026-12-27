import React, { useEffect, useRef, useState } from 'react';
import { gradeLabel } from '../../lib/intake/cardIdentity';
import { parseWatchTargets, WATCH_LIMIT, watchReview, watchTargetsFile, type WatchEvidence, type WatchTarget } from '../../lib/intake/dealerContinuation';
import { action, downloadJson, panel, usd } from './shared';

type Props = {
  rows: readonly WatchTarget[]; evidence: Readonly<Record<string, WatchEvidence>>;
  copyByVariant: ReadonlyMap<string, string>; demo: boolean;
  onChoose: (id: string) => void; onRemove: (key: string) => void; onReplace: (rows: WatchTarget[]) => void;
};
const labels = { not_checked: 'Not checked', insufficient: 'No fresh complete comparison', at_or_below: 'Observed median at/below target', above: 'Observed median above target' };
export default function WatchBoard({ rows, evidence, copyByVariant, demo, onChoose, onRemove, onReplace }: Props) {
  const [replace, setReplace] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const epoch = useRef(0);
  const currentRows = useRef(rows);
  currentRows.current = rows;
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => { window.clearInterval(timer); epoch.current++; };
  }, []);
  async function load(file: File | undefined) {
    if (!file || busy || (rows.length && !replace)) return;
    const token = ++epoch.current;
    setBusy(true);
    try {
      const targets = file.size <= 250_000 ? parseWatchTargets(await file.text(), demo) : null;
      if (token !== epoch.current) return;
      if (currentRows.current !== rows) { setNotice('Watch targets changed during import. Review and choose the file again.'); return; }
      if (!targets) { setNotice('Invalid, duplicate, oversized or wrong-mode watch file. Existing targets unchanged.'); return; }
      onReplace(targets);
      setReplace(false);
      setNotice('Restored ' + targets.length + ' exact-grade targets. All market checks reset; no prices or remote calls imported.');
    } catch { if (token === epoch.current) setNotice('Watch file could not be read. Existing targets unchanged.'); }
    finally { if (token === epoch.current) setBusy(false); }
  }
  const clock = Math.max(now, Date.now());
  const checked = rows.filter(row => watchReview(row, evidence[row.key], clock) === 'at_or_below').length;
  return <section className={panel} aria-label="Exact grade watch board">
    <div><h2 className="text-xl font-bold text-white">Opportunity watch board</h2><p className="text-sm text-slate-300">Track up to {WATCH_LIMIT} reviewed exact-grade targets across copies. A match is a manual, recent, complete provider comparison—not a buy recommendation. No automated paid calls or notifications.</p></div>
    <div className="grid grid-cols-2 gap-2"><div className="rounded-xl border border-slate-700 p-3"><p className="text-xs text-slate-400">Saved targets</p><p className="text-2xl font-bold text-white">{rows.length}</p></div><div className="rounded-xl border border-slate-700 p-3"><p className="text-xs text-slate-400">Fresh at/below target</p><p className="text-2xl font-bold text-white">{checked}</p></div></div>
    {!rows.length && <p className="text-sm text-slate-400">Set a target on a selected exact card to add it here, or load a previous target file.</p>}
    <div className="space-y-2">{rows.map(row => {
      const recordId = copyByVariant.get(row.key);
      const review = evidence[row.key];
      const status = watchReview(row, review, clock);
      return <article key={row.key} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-700 p-3">
        <div className="min-w-0 flex-1 text-sm text-slate-200"><p className="font-bold text-white">{row.identity.year} {row.identity.player} · {row.identity.set} · {row.identity.parallel} #{row.identity.cardNumber} · {gradeLabel(row.identity)}</p><p>Target {usd(row.targetUsd)} · {labels[status]}</p>{review && <p className="text-xs text-slate-400">Checked {new Date(review.checkedAt).toLocaleString()} · {status === 'insufficient' ? 'Do not use as a fresh signal' : 'Observed median ' + usd(review.median)}</p>}</div>
        <div className="flex flex-wrap gap-2"><button type="button" className={action} disabled={!recordId || busy} onClick={() => { if (recordId) onChoose(recordId); }}>Review {row.identity.player}</button><button type="button" className={action} disabled={busy} onClick={() => onRemove(row.key)}>Remove {row.identity.player}</button></div>
        {!recordId && <p className="w-full text-xs text-slate-400">No matching recorded copy in the book. Target remains available for export.</p>}
      </article>;
    })}</div>
    <button type="button" className={action} disabled={!rows.length || busy} onClick={() => downloadJson('msi-watch-targets-v1.json', watchTargetsFile(rows, demo))}>Export watch targets only</button>
    {rows.length > 0 && <label className="flex items-start gap-2 text-sm text-slate-200"><input type="checkbox" checked={replace} disabled={busy} onChange={e => setReplace(e.target.checked)} />Replace my current watch board with the selected file.</label>}
    <label className="block text-xs text-slate-300">Import watch targets<input type="file" accept=".json,application/json" disabled={busy || (rows.length > 0 && !replace)} className="block w-full py-3 text-sm" onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; void load(file); }} /></label>
    {notice && <p role="status" className="text-sm text-slate-300">{notice}</p>}
    <p className="text-xs text-slate-400">Session-only board; export your targets to resume later. The file contains printed identifiers and target amounts, not market observations, certificates, photos or account data.</p>
  </section>;
}
