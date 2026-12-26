import React, { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import CopyField from '../components/decision/CopyField';
import { useSupabaseInventory } from '../lib/utils/useSupabaseInventory';
import { store } from '../lib/dal/syncStore';
import { isBuildDemoMode, isPublicDemoSession } from '../lib/demoSession';
import { readIntakeQueue } from '../lib/intake/intakeQueue';
import { exactVariantKey, gradeLabel } from '../lib/intake/cardIdentity';
import { dealerRecords, listingDraft, makeDugoutManifest, parseDugoutManifest, placementIssues, portfolioAttribution, reconcileDugout, recordIdentity, type DugoutManifest } from '../lib/intake/dealerOperations';
import type { ReviewedSalesResult } from '../lib/pricing/reviewedSales';
import { serverApiRequestAuthenticated } from '../lib/serverApi';

const box = 'space-y-3 rounded-2xl border border-slate-800 bg-brand-slate p-4';
const input = 'w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white';
const button = 'min-h-11 rounded-xl border border-slate-700 px-4 text-sm font-bold text-white disabled:opacity-40';
const usd = (value: number | null) => value == null ? '—' : value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });

function downloadJson(name: string, value: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url; link.download = name;
  document.body.appendChild(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function DealerWorkbench() {
  const { inventory, loading } = useSupabaseInventory();
  const queueSnapshot = useSyncExternalStore(
    listener => store.onWrite(listener),
    () => JSON.stringify(readIntakeQueue()),
    () => '[]'
  );
  const queue = useMemo(() => { void queueSnapshot; return readIntakeQueue(); }, [queueSnapshot]);
  const rows = useMemo(() => dealerRecords(inventory, queue), [inventory, queue]);
  const demo = isBuildDemoMode() || isPublicDemoSession();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [selectionId, setSelectionId] = useState('');
  const [expectedFile, setExpectedFile] = useState<DugoutManifest | null>(null);
  const [observed, setObserved] = useState<DugoutManifest | null>(null);
  const [reconcileNote, setReconcileNote] = useState('');
  const [minutes, setMinutes] = useState('');
  const [reviewedId, setReviewedId] = useState('');
  const [lookup, setLookup] = useState<{ key: string; result: ReviewedSalesResult } | null>(null);
  const [lookupError, setLookupError] = useState('');
  const [busy, setBusy] = useState(false);
  const lookupLock = useRef(false);

  const filtered = rows.filter(row => (status === 'all' || row.status === status) &&
    `${row.player} ${row.year} ${row.manufacturer} ${row.set} ${row.parallel} ${row.cardNumber} ${row.location ?? ''} ${row.cert ?? ''}`.toLowerCase().includes(search.toLowerCase()));
  const selected = filtered.find(row => row.recordId === selectionId) ?? filtered[0];
  const identity = selected ? recordIdentity(selected) : null;
  const variantKey = identity ? exactVariantKey(identity) : null;
  const key = selected && identity && variantKey ? JSON.stringify([selected.recordId, variantKey, gradeLabel(identity)]) : '';
  const sales = lookup?.key === key ? lookup.result : null;
  const draft = selected ? listingDraft(selected) : null;
  const expectedCurrent = makeDugoutManifest(rows);
  const expected = expectedFile ?? expectedCurrent;
  const reconciled = observed ? reconcileDugout(expected, observed) : null;
  const issues = placementIssues(expectedCurrent);
  const groups = portfolioAttribution(inventory);
  const elapsedMinutes = Number(minutes);
  const cardsPerHour = reconciled && Number.isFinite(elapsedMinutes) && elapsedMinutes > 0 ? Math.round(reconciled.matched / elapsedMinutes * 60) : null;

  const readManifest = async (file: File | undefined, kind: 'expected' | 'observed') => {
    if (!file) return;
    try {
      if (file.size > 2_000_000) throw new Error('too large');
      const manifest = parseDugoutManifest(await file.text());
      if (!manifest) throw new Error('invalid manifest');
      if (kind === 'expected') setExpectedFile(manifest);
      else setObserved(manifest);
      setReconcileNote(`Loaded ${manifest.records.length} ${kind} records. No inventory changed.`);
    } catch {
      setReconcileNote('Invalid or oversized CardDugout v1 manifest. Existing inventory was not changed.');
    }
  };

  const exportManifest = () => {
    if (!parseDugoutManifest(JSON.stringify(expectedCurrent))) {
      setReconcileNote('Manifest exceeds the v1 limits; split the physical inventory into smaller reviewed batches.');
      return;
    }
    downloadJson('msi-carddugout-expected-v1.json', expectedCurrent);
    setExpectedFile(expectedCurrent);
    setReconcileNote('Expected snapshot saved for this reconciliation. Hand this file to the physical sorting workflow.');
  };

  const loadSales = async () => {
    if (!identity || !key || demo || reviewedId !== key || lookupLock.current) return;
    lookupLock.current = true;
    setBusy(true); setLookupError(''); setLookup(null);
    try {
      const result = await serverApiRequestAuthenticated<ReviewedSalesResult>('/api/pricing/cardHedgeReview', {
        method: 'POST', body: JSON.stringify(identity),
      }, { maxAttempts: 1, baseDelayMs: 0, maxDelayMs: 0, timeoutMs: 20000 });
      setLookup({ key, result });
    } catch {
      setLookupError('Provider lookup failed or is unavailable. No demo price substituted.');
    } finally {
      lookupLock.current = false; setBusy(false);
    }
  };

  return <main className="mx-auto max-w-5xl space-y-6 pb-24">
    <header className="space-y-2">
      <p className="text-xs font-bold uppercase tracking-widest text-brand-lime">Collector operations</p>
      <h1 className="font-bebas text-5xl text-white">Dealer workbench</h1>
      <p className="text-sm text-slate-300">{demo ? 'Demo / local book. Live sales requests are disabled.' : 'Your recorded collection and reviewed intake queue. No automatic listing or portfolio valuation writes.'}</p>
      <div className="flex flex-wrap gap-4 text-sm font-bold text-brand-lime"><Link to="/scan-intake">Scan intake</Link><Link to="/collection">Collection</Link><Link to="/sell">Demo sell desk</Link><Link to="/dealer-pilot">Dealer pilot lab</Link><Link to="/dealer-intelligence">Dealer intelligence</Link></div>
    </header>
    <section className={box} aria-label="Dealer inventory">
      <h2 className="text-lg font-bold text-white">Inventory &amp; placement</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[['Held / consigned', rows.filter(row => row.origin === 'holding').length], ['Queued', queue.length], ['Physical records', expectedCurrent.records.length], ['Review flags', issues.length]].map(([label, number]) => <div key={label} className="rounded-xl border border-slate-700 p-3">
          <p className="text-xs text-slate-400">{label}</p><p className="text-xl font-bold text-white">{number}</p>
        </div>)}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs text-slate-300">Find a card or slot<input className={input} value={search} onChange={e => setSearch(e.target.value)} placeholder="Player, set, cert, location" /></label>
        <label className="text-xs text-slate-300">Inventory status<select className={input} value={status} onChange={e => setStatus(e.target.value)}><option value="all">All</option><option value="active">Held</option><option value="consignment">Consigned</option><option value="queued">Queued</option></select></label>
      </div>
      {loading ? <p className="text-slate-300">Loading book…</p> : filtered.length ? <>
        <label className="text-xs text-slate-300">Select a physical copy<select className={input} value={selected?.recordId ?? ''} onChange={e => { setSelectionId(e.target.value); setReviewedId(''); setLookupError(''); }}>
          {filtered.map(row => <option key={row.recordId} value={row.recordId}>{row.year} {row.player} · {row.parallel} #{row.cardNumber} · {row.location ?? 'No slot'} · {row.status}</option>)}
        </select></label>
        {selected && <div className="space-y-1 rounded-xl border border-slate-700 p-3 text-sm text-slate-200">
          <p className="font-bold text-white">{selected.year} {selected.manufacturer} {selected.set} {selected.player} {selected.parallel} #{selected.cardNumber}</p>
          <p>{selected.grader ?? ''} {selected.grade} · {selected.cert ? 'Cert ' + selected.cert : 'No recorded cert'} · {selected.location ?? 'No physical location'}</p><p>Recorded cost: {usd(selected.cost)}</p><p className="text-xs text-slate-400">{selected.disclosure}</p>
        </div>}
      </> : <p className="text-sm text-slate-400">No matching records. Add a reviewed card in Scan intake.</p>}
    </section>
    <section className={box} aria-label="Reconcile physical inventory">
      <h2 className="text-lg font-bold text-white">CardDugout handoff &amp; reconciliation</h2>
      <p className="text-sm text-slate-300">Export the expected v1 manifest; import the observed manifest after a physical count or sorting pass. No hardware connection or automated movement is assumed.</p>
      <button className={button} type="button" disabled={loading || !expectedCurrent.records.length} onClick={exportManifest}>Export CardDugout expected manifest</button>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-slate-300">Expected snapshot (optional)<input className="block w-full py-3 text-sm" type="file" accept=".json,application/json" onChange={e => { void readManifest(e.target.files?.[0], 'expected'); }} /></label>
        <label className="text-xs text-slate-300">Observed physical manifest<input className="block w-full py-3 text-sm" type="file" accept=".json,application/json" onChange={e => { void readManifest(e.target.files?.[0], 'observed'); }} /></label>
      </div>
      <p className="text-xs text-slate-400">Comparing against {expectedFile ? 'the selected or exported snapshot' : 'the current book'} ({expected.records.length} records).</p>
      {reconcileNote && <p role="status" className="text-sm text-slate-200">{reconcileNote}</p>}
      {reconciled && <p className="font-bold text-white">{reconciled.matched} confirmed matches · {reconciled.issues.length} review flags</p>}
      {(reconciled?.issues ?? issues).length > 0 && <ul className="max-h-64 space-y-2 overflow-auto" aria-label="Reconciliation exceptions">{(reconciled?.issues ?? issues).map((issue, i) => <li key={issue.recordId + ':' + i} className="rounded-lg border border-slate-700 p-2 text-sm text-slate-300"><strong>{issue.issue}</strong> — {issue.label}</li>)}</ul>}
    </section>
    <section className={box} aria-label="Reviewed sold comps">
      <h2 className="text-lg font-bold text-white">Exact-variant sold comparables</h2>
      <p className="text-sm text-slate-300">Provider-matched recent sales only. Requires a licensed Card Hedge pilot and the exact printed identity. Nothing is automatically written to your valuation.</p>
      {demo ? <p className="text-sm text-amber-200">Live pricing is disabled in the demo.</p> : !key ? <p className="text-sm text-amber-200">Select a record with a complete year, variant, number and grade.</p> : <><label className="flex gap-2 text-sm text-slate-300"><input type="checkbox" checked={reviewedId === key} onChange={e => setReviewedId(e.target.checked ? key : '')} />I reviewed the selected card's exact identity and grade.</label>
      <button className={button} type="button" disabled={reviewedId !== key || busy} onClick={() => { void loadSales(); }}>{busy ? 'Fetching sales…' : 'Request licensed sold comps'}</button></>}
      {lookupError && <p role="status" className="text-sm text-amber-200">{lookupError}</p>}
      {sales && <div className="space-y-2 border-t border-slate-700 pt-3 text-sm text-slate-200">
        <p role="status">{sales.message}</p>
        <p>Recent median: <strong>{usd(sales.medianUsd)}</strong> · {sales.sales.length} accepted · {sales.excluded} excluded · {sales.anomalies.length} price anomalies · {sales.coverageComplete ? 'Provider coverage complete' : 'Coverage incomplete or unknown'}</p>
        <ul className="space-y-2">{sales.sales.map(sale => <li key={sale.id} className="rounded-lg border border-slate-700 p-2"><p>{usd(sale.priceUsd)} · {sale.venue} · {sale.soldAt.slice(0, 10)} {sales.anomalies.includes(sale.id) ? '· Outlier — excluded from median' : ''}</p><a className="text-brand-lime underline" href={sale.evidenceUrl} target="_blank" rel="noreferrer">{sale.title}</a></li>)}</ul>
      </div>}
    </section>
    {draft && <section className={box} aria-label="Listing preparation">
      <h2 className="text-lg font-bold text-white">Listing preparation</h2>
      <p className="text-sm text-slate-300">Copy a draft based on the selected physical copy. No price is invented and nothing is posted. {draft.complete ? 'Review photos and condition.' : 'Incomplete identity; do not publish.'}</p>
      {draft.title !== draft.fullTitle && <p className="text-xs text-amber-200">Title shortened to the marketplace limit; full identity is in the description.</p>}
      <CopyField label="Dealer listing title" value={draft.title} /><CopyField label="Dealer listing description" value={draft.description} />
    </section>}
    <section className={box} aria-label="Portfolio attribution">
      <h2 className="text-lg font-bold text-white">Portfolio contribution by sport</h2>
      <p className="text-xs text-slate-300">Recorded basis and realized P&amp;L; only recent, named-source, non-demo marks enter marked contribution. These recorded marks are not independently verified. Missing marks are excluded rather than valued at zero.</p>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm text-slate-200"><thead><tr><th className="p-2">Sport</th><th>Held basis</th><th>Marked contribution</th><th>Mark coverage</th><th>Recorded realized</th></tr></thead>
      <tbody>{groups.map(group => <tr key={group.sport} className="border-t border-slate-700"><th className="p-2">{group.sport}</th><td>{usd(group.basis)}</td><td>{group.marked ? usd(group.markedContribution) : '—'}</td><td>{group.marked}/{group.held}</td><td>{group.realizedCount ? usd(group.realized) : '—'}</td></tr>)}</tbody></table></div>
    </section>
    <section className={box} aria-label="Dealer pilot scorecard">
      <h2 className="text-lg font-bold text-white">Dealer pilot scorecard</h2>
      <p className="text-sm text-slate-300">Measure accuracy and throughput before onboarding subscribers. This is a local scorecard, not billing or customer tracking.</p>
      <label className="block text-xs text-slate-300">Minutes spent on physical count<input type="number" min="0" step="0.1" className={input} value={minutes} onChange={e => setMinutes(e.target.value)} /></label>
      <p className="text-sm text-white">Confirmed matches: {reconciled ? `${reconciled.matched}/${reconciled.expected}` : 'Awaiting observed manifest'} · throughput: {cardsPerHour == null ? '—' : cardsPerHour + ' cards/hour'}</p>
      <button type="button" className={button} disabled={!reconciled} onClick={() => downloadJson('msi-dealer-pilot-scorecard.json', {
        demo, expected: reconciled?.expected, observed: reconciled?.observed, confirmed: reconciled?.matched, reviewFlags: reconciled?.issues.length,
        minutes: elapsedMinutes > 0 && Number.isFinite(elapsedMinutes) ? elapsedMinutes : null, cardsPerHour,
        providerStatus: sales?.status ?? 'not_requested', exportedAt: new Date().toISOString(),
      })}>Export pilot metrics JSON</button>
    </section>
  </main>;
}
