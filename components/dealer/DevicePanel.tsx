import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { parseDugoutManifest, type DugoutManifest } from '../../lib/intake/dealerOperations';
import { reconcileDeviceReceipt } from '../../lib/intake/dealerIntelligence';
import { action, downloadJson, panel, Stat } from './shared';

export default function DevicePanel({ demo }: { demo: boolean }) {
  const [expected, setExpected] = useState<DugoutManifest | null>(null);
  const [receipt, setReceipt] = useState<ReturnType<typeof reconcileDeviceReceipt>>(null);
  const [notice, setNotice] = useState('');
  const epochs = useRef({ manifest: 0, receipt: 0 });
  // Read-only, no browser serial permissions or commands to a motor or sorter.
  async function loadExpected(file: File | undefined) {
    const epoch = ++epochs.current.manifest;
    ++epochs.current.receipt;
    setExpected(null); setReceipt(null);
    if (!file) return;
    try {
      const parsed = file.size <= 2_000_000 ? parseDugoutManifest(await file.text()) : null;
      if (epoch !== epochs.current.manifest) return;
      if (!parsed?.records.length) throw new Error('Invalid expected manifest.');
      setExpected(parsed); setNotice('Expected snapshot loaded. Collect independent observations with your device or the manual lab.');
    } catch { if (epoch === epochs.current.manifest) setNotice('Invalid expected manifest.'); }
  }
  async function loadReceipt(file: File | undefined) {
    const epoch = ++epochs.current.receipt;
    setReceipt(null);
    if (!file || !expected) return;
    try {
      const parsed = file.size <= 2_000_000 ? reconcileDeviceReceipt(expected, await file.text()) : null;
      if (epoch !== epochs.current.receipt) return;
      if (!parsed) throw new Error('Invalid receipt');
      setReceipt(parsed); setNotice('Receipt parsed and compared. Device label and reported observations are not authenticated.');
    } catch { if (epoch === epochs.current.receipt) setNotice('Receipt invalid or not associated with the expected snapshot.'); }
  }
  return <section className={panel} aria-label="CardDugout adapter">
    <h2 className="text-xl font-bold text-white">CardDugout device handoff</h2>
    <p className="text-sm text-slate-300">Read-only adapter for a future scanner or sorter receipt. Import the frozen expected manifest, then import independently collected observations with sequential numbers. The system does not assume a live hardware connection.</p>
    <label className="block text-xs text-slate-300">Frozen expected manifest<input type="file" accept=".json,application/json" className="block w-full py-3 text-sm" onChange={e => { void loadExpected(e.target.files?.[0]); }} /></label>
    {expected && <>
      <p className="text-sm text-slate-200">{expected.records.length} expected copies · snapshot {expected.exportedAt}</p>
      <button type="button" className={action} onClick={() => downloadJson('msi-carddugout-receipt-template.json', { format: 'msi-carddugout-receipt-v1', device: '', runId: '', expectedExportedAt: expected.exportedAt, observations: [] })}>Export blank receipt template</button>
      <label className="block text-xs text-slate-300">Independent device receipt<input type="file" accept=".json,application/json" className="block w-full py-3 text-sm" onChange={e => { void loadReceipt(e.target.files?.[0]); }} /></label>
    </>}
    {receipt && <><div className="grid grid-cols-2 gap-2 sm:grid-cols-4"><Stat label="Matched" value={receipt.matched + '/' + receipt.expected} /><Stat label="Observations" value={receipt.observed} /><Stat label="Review flags" value={receipt.issues.length} /><Stat label="Sequence" value={receipt.sequenceValid ? 'Complete' : 'Gap / duplicate'} /></div><p className="text-sm text-white">{receipt.complete ? 'Receipt reconciles with expected records.' : 'Review required; reconciliation incomplete.'}</p><ul className="max-h-56 overflow-auto text-sm text-slate-300">{receipt.issues.map((issue, i) => <li key={issue.recordId + ':' + i}>{issue.issue} · {issue.label}</li>)}</ul><button type="button" className={action} onClick={() => downloadJson('msi-carddugout-receipt-scorecard.json', { format: 'msi-carddugout-receipt-scorecard-v1', demo, expected: receipt.expected, observed: receipt.observed, matched: receipt.matched, flags: receipt.issues.length, sequenceValid: receipt.sequenceValid, reconciles: receipt.complete, hardwareAttested: false })}>Export reconciliation totals</button></>}
    {notice && <p role="status" className="text-sm text-slate-200">{notice}</p>}
    <div className="flex flex-wrap gap-4 text-sm font-bold text-brand-lime"><Link to="/dealer-workbench">Export expected manifest</Link><Link to="/dealer-pilot">Independent keyboard-wedge / manual trial</Link></div>
  </section>;
}
