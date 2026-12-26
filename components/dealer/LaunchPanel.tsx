import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { PILOT_CHECKS, pilotChecklist, readAmount, type PilotCheck } from '../../lib/intake/dealerIntelligence';
import { action, downloadJson, field, Numeric, panel, primary, Stat, usd } from './shared';

const checks: Record<PilotCheck, string> = {
  consent: 'Participant consent and data-handling terms recorded',
  license: 'Commercial market-data entitlement confirmed',
  quota: 'Provider hard quota and spending ceiling approved',
  recognition: 'Real-card recognition benchmark independently reviewed',
  physical: 'Physical reconciliation and actual device acceptance reviewed',
  dealer: 'Dealer time savings and workflow acceptance reviewed',
  privacy: 'Account isolation, exports and deletion reviewed',
  billing: 'Approved Stripe test-mode checkout and entitlement checks passed',
  support: 'Support contact, refund terms and escalation plan approved',
};
type PilotParticipant = { label: string; role: 'dealer' | 'collector'; consent: true };

export default function LaunchPanel({ demo }: { demo: boolean }) {
  const [selected, setSelected] = useState<PilotCheck[]>([]);
  const [participants, setParticipants] = useState<PilotParticipant[]>([]);
  const [alias, setAlias] = useState('');
  const [role, setRole] = useState<'dealer' | 'collector'>('dealer');
  const [consent, setConsent] = useState(false);
  const [notice, setNotice] = useState('');
  const [price, setPrice] = useState('');
  const [count, setCount] = useState('');
  const [cost, setCost] = useState('');
  const status = pilotChecklist(selected);
  const dealerCount = participants.filter(p => p.role === 'dealer').length;
  const p = readAmount(price), n = readAmount(count), c = readAmount(cost);
  const scenario = p != null && n != null && c != null && Number.isSafeInteger(n) ? { revenue: p * n, contribution: (p - c) * n } : null;
  function addParticipant() {
    const label = alias.trim();
    if (!consent || !/^[A-Za-z0-9_-]{1,32}$/.test(label) || participants.length >= 25 || participants.some(item => item.label.toLowerCase() === label.toLowerCase())) {
      setNotice('Provide a unique anonymized label, consent, and fewer than 25 local participants. Do not enter a name or email.'); return;
    }
    setParticipants(prev => [...prev, { label, role, consent: true }]);
    setAlias(''); setConsent(false); setNotice('Local pilot roster draft updated. No customer account or invitation was created.');
  }
  return <div className="space-y-4">
    <section className={panel} aria-label="Dealer onboarding readiness">
      <h2 className="text-xl font-bold text-white">Dealer onboarding &amp; launch readiness</h2>
      <p className="text-sm text-slate-300">A local, consented pilot roster and self-attested launch checklist. It never grants an entitlement, provisions a tenant, starts a paid plan, or sends a message.</p>
      <div className="grid grid-cols-2 gap-2"><Stat label="Consenting dealer drafts" value={dealerCount + ' / 5'} /><Stat label="Checklist self-attestations" value={status.complete + ' / ' + status.total} /></div>
      <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs text-slate-300">Anonymized pilot label<input className={field} value={alias} maxLength={32} placeholder="dealer-01" onChange={e => setAlias(e.target.value)} /></label><label className="text-xs text-slate-300">Pilot role<select className={field} value={role} onChange={e => setRole(e.target.value === 'dealer' ? 'dealer' : 'collector')}><option value="dealer">Dealer</option><option value="collector">Collector</option></select></label></div>
      <label className="flex items-start gap-2 text-sm text-slate-200"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />This distinct participant consented to the pilot; record an anonymous label only.</label>
      <button type="button" className={primary} disabled={!consent || !alias.trim()} onClick={addParticipant}>Add local participant draft</button>
      {!!participants.length && <ul className="space-y-2 text-sm text-slate-200">{participants.map(p => <li className="flex items-center justify-between gap-2 rounded-xl border border-slate-700 p-2" key={p.label}>{p.label} · {p.role}<button className={action} type="button" onClick={() => setParticipants(prev => prev.filter(item => item.label !== p.label))}>Remove participant</button></li>)}</ul>}
      <fieldset className="space-y-2"><legend className="mb-2 text-sm font-bold text-white">Evidence and commercial gates (self-attestation only)</legend>{PILOT_CHECKS.map(key => <label className="flex items-start gap-2 text-sm text-slate-200" key={key}><input type="checkbox" checked={selected.includes(key)} onChange={e => setSelected(prev => e.target.checked ? [...prev, key] : prev.filter(item => item !== key))} />{checks[key]}</label>)}</fieldset>
      <p role="status" className="text-sm text-amber-200">{status.remaining.length || dealerCount < 5 ? 'Commercial rollout prerequisites remain.' : 'All local checklist items marked; independent approval and operational validation still required.'} No live billing or enrollment.</p>
      {notice && <p role="status" className="text-sm text-slate-300">{notice}</p>}
      <button className={action} type="button" onClick={() => downloadJson('msi-commercial-pilot-readiness.json', { format: 'msi-commercial-readiness-v1', demo, dealerDrafts: dealerCount, collectorDrafts: participants.length - dealerCount, selfAttestedChecks: selected, remaining: status.remaining, liveActivated: false })}>Export anonymous readiness totals</button>
      <p className="text-xs text-slate-400">Anonymous counts only in export; session drafts clear on navigation. Review measured pilot reports before ticking gates.</p>
      <div className="flex flex-wrap gap-4 text-sm font-bold text-brand-lime"><Link to="/dealer-pilot">Measured trial</Link><Link to="/billing">Existing subscription workspace</Link></div>
    </section>
    <section className={panel} aria-label="Subscription scenario">
      <h2 className="text-xl font-bold text-white">Subscription unit economics</h2>
      <p className="text-sm text-slate-300">Scenario planning only: these inputs do not change current Stripe prices or create a subscription.</p>
      <div className="grid gap-3 sm:grid-cols-3"><Numeric label="Proposed monthly price (USD)" value={price} setValue={setPrice} /><Numeric label="Projected paying accounts" value={count} setValue={setCount} /><Numeric label="Monthly variable cost per account (USD)" value={cost} setValue={setCost} /></div>
      <div className="grid grid-cols-2 gap-2"><Stat label="Scenario monthly revenue" value={usd(scenario?.revenue)} /><Stat label="Scenario contribution before fixed costs" value={usd(scenario?.contribution)} /></div>
    </section>
  </div>;
}
