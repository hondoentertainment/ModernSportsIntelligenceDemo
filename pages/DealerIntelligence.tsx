import React, { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useSupabaseInventory } from '../lib/utils/useSupabaseInventory';
import { isActiveDemoSession, isBuildDemoMode } from '../lib/demoSession';
import { store } from '../lib/dal/syncStore';
import { readIntakeQueue } from '../lib/intake/intakeQueue';
import { dealerRecords, recordIdentity } from '../lib/intake/dealerOperations';
import { gradedVariant } from '../lib/intake/dealerIntelligence';
import { upsertWatchTarget, type WatchEvidence, type WatchTarget } from '../lib/intake/dealerContinuation';
import WatchBoard from '../components/dealer/WatchBoard';
import BatchScanPanel from '../components/dealer/BatchScanPanel';
import DevicePanel from '../components/dealer/DevicePanel';
import LaunchPanel from '../components/dealer/LaunchPanel';
import MarketDeskPanel from '../components/dealer/MarketDeskPanel';
import OperationsPanel from '../components/dealer/OperationsPanel';
import PerformancePanel from '../components/dealer/PerformancePanel';
import { field, panel } from '../components/dealer/shared';

const tabs = [
  ['recognition', 'Recognition'], ['market', 'Market & listings'], ['operations', 'Dealer operations'],
  ['device', 'CardDugout'], ['performance', 'Performance & grading'], ['launch', 'Commercial pilot'],
] as const;

function DealerIntelligenceSession({ demo }: { demo: boolean }) {
  const { inventory, loading } = useSupabaseInventory();
  const snapshot = useSyncExternalStore(listener => store.onWrite(listener), () => JSON.stringify(readIntakeQueue()), () => '[]');
  const queue = useMemo(() => { void snapshot; return readIntakeQueue(); }, [snapshot]);
  const rows = useMemo(() => loading ? [] : dealerRecords(inventory, queue), [inventory, queue, loading]);
  const [tab, setTab] = useState<typeof tabs[number][0]>('recognition');
  const [selection, setSelection] = useState('');
  const [search, setSearch] = useState('');
  const selectorRef = useRef<HTMLSelectElement>(null);
  const [watchRevision, setWatchRevision] = useState(0);
  const [watchTargets, setWatchTargets] = useState<WatchTarget[]>([]);
  const [watchEvidence, setWatchEvidence] = useState<Record<string, WatchEvidence>>({});
  const copyByVariant = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of rows) {
      const identity = recordIdentity(item);
      const key = identity ? gradedVariant(identity) : null;
      if (key && !map.has(key)) map.set(key, item.recordId);
    }
    return map;
  }, [rows]);
  const matches = rows.filter(row => [row.player, row.year, row.set, row.parallel, row.cardNumber, row.location ?? ''].join(' ').toLowerCase().includes(search.toLowerCase()));
  const row = matches.find(item => item.recordId === selection) ?? matches[0];
  const identity = row ? recordIdentity(row) : null;
  const variant = identity ? gradedVariant(identity) : null;
  const copyKey = row ? JSON.stringify([row.recordId, identity ? gradedVariant(identity) : null, row.cost, row.status]) : 'none';
  return <main className="mx-auto max-w-5xl space-y-5 pb-24">
    <header className="space-y-2"><p className="text-xs font-bold uppercase tracking-widest text-brand-lime">Collector operations</p><h1 className="font-bebas text-5xl text-white">Dealer intelligence</h1><p className="text-sm text-slate-300">{demo ? 'Demo / local sandbox. No paid AI, licensed sales, live sports calls or billing.' : 'Private workflow. External data requires explicit authorization. Local working drafts are not official valuations, device attestations or commercial enrollments.'}</p>
      <div className="flex flex-wrap gap-4 text-sm font-bold text-brand-lime"><Link to="/scan-intake">Scan intake</Link><Link to="/dealer-workbench">Dealer workbench</Link><Link to="/dealer-pilot">Pilot lab</Link></div></header>
    <nav aria-label="Dealer intelligence areas" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">{tabs.map(([key,label]) => <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)} className={'min-h-11 rounded-xl border p-2 text-sm font-bold ' + (tab === key ? 'border-brand-lime bg-brand-lime text-slate-950' : 'border-slate-700 text-white')}>{label}</button>)}</nav>
    <section className={panel} hidden={!['market','operations','performance'].includes(tab)} aria-label="Shared copy selector">
      <h2 className="text-lg font-bold text-white">Choose a recorded copy</h2>
      <label className="block text-xs text-slate-300">Filter copies<input className={field} value={search} onChange={e => setSearch(e.target.value)} /></label>
      <label className="block text-xs text-slate-300">Selected copy<select ref={selectorRef} className={field} value={row?.recordId ?? ''} onChange={e => setSelection(e.target.value)} disabled={loading || !matches.length}>{!matches.length && <option value="">No matching copies</option>}{matches.map(item => <option key={item.recordId} value={item.recordId}>{item.year} {item.player} · {item.parallel} #{item.cardNumber} · {item.grade} · {item.location ?? 'No slot'}</option>)}</select></label>
      {row && <p className="text-xs text-slate-300">{identity && gradedVariant(identity) ? 'Exact variant and grade recorded; verify independently.' : 'Unresolved exact identity.'} {row.disclosure}</p>}
    </section>
    {/* Keep panel state across tab navigation; the enclosing session key clears
        drafts/photos when the account or demo boundary changes. */}
    <div hidden={tab !== 'recognition'}><BatchScanPanel inventory={loading ? [] : inventory} demo={demo} loading={loading} /></div>
    <div hidden={tab !== 'market'} className="space-y-4">
      <MarketDeskPanel key={copyKey + ":" + watchRevision} row={row} demo={demo} savedTarget={watchTargets.find(target => target.key === variant)}
        onSaveTarget={target => { const next = upsertWatchTarget(watchTargets, target); if (!next) return false; setWatchTargets(next); return true; }}
        onReview={(key, evidence) => setWatchEvidence(prev => { const next = { ...prev }; if (evidence) next[key] = evidence; else delete next[key]; return next; })} />
      <WatchBoard rows={watchTargets} evidence={watchEvidence} copyByVariant={copyByVariant} demo={demo}
        onChoose={id => { setSearch(''); setSelection(id); setTab('market'); selectorRef.current?.scrollIntoView({ block: 'center' }); selectorRef.current?.focus({ preventScroll: true }); }}
        onRemove={key => { setWatchTargets(prev => prev.filter(target => target.key !== key)); setWatchEvidence(prev => { const next = { ...prev }; delete next[key]; return next; }); }}
        onReplace={targets => { setWatchTargets(targets); setWatchEvidence({}); setWatchRevision(prev => prev + 1); }} />
    </div>
    <div hidden={tab !== 'operations'}><OperationsPanel rows={rows} inventory={loading ? [] : inventory} selected={row} demo={demo} loading={loading} /></div>
    <div hidden={tab !== 'device'}><DevicePanel demo={demo} /></div>
    <div hidden={tab !== 'performance'}><PerformancePanel key={copyKey} row={row} demo={demo} /></div>
    <div hidden={tab !== 'launch'}><LaunchPanel demo={demo} /></div>
  </main>;
}
export default function DealerIntelligence() {
  const { user } = useAuth();
  const demo = isBuildDemoMode() || isActiveDemoSession();
  if (!user && !demo) return <main className="space-y-4 p-4"><h1 className="text-xl font-bold text-white">Dealer intelligence</h1><p className="text-slate-300">Please sign in before accessing the private workspace.</p><Link to="/login" className="text-brand-lime">Sign in</Link></main>;
  return <DealerIntelligenceSession key={demo ? 'demo:' + (user?.id ?? 'local') : 'account:' + user?.id} demo={demo} />;
}
