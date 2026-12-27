import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { CardInventory } from '../../types';
import { portfolioAttribution, type DealerRecord } from '../../lib/intake/dealerOperations';
import { catalogVariants, dealEconomics, dealerProfitability, readAmount } from '../../lib/intake/dealerIntelligence';
import { action, downloadJson, field, Numeric, panel, primary, Stat, usd } from './shared';

type ShowDraft = { copyId: string; label: string; recordedCost: number; offer: number; feePercent: number; other: number; contribution: number; net: number };

export default function OperationsPanel({ rows, inventory, selected, demo, loading }: { rows: readonly DealerRecord[]; inventory: readonly CardInventory[]; selected?: DealerRecord; demo: boolean; loading: boolean }) {
  const catalog = useMemo(() => catalogVariants(rows), [rows]);
  const profitability = useMemo(() => dealerProfitability(inventory), [inventory]);
  const attribution = useMemo(() => portfolioAttribution(inventory), [inventory]);
  const [query, setQuery] = useState('');
  const [offer, setOffer] = useState('');
  const [fees, setFees] = useState('');
  const [other, setOther] = useState('');
  const [drafts, setDrafts] = useState<ShowDraft[]>([]);
  const [notice, setNotice] = useState('');
  const cost = selected?.cost ?? null;
  const economics = dealEconomics(cost, readAmount(offer), readAmount(fees), readAmount(other));
  const hits = catalog.entries.filter(row => [row.identity.player, row.identity.year, row.identity.set, row.identity.parallel, row.identity.sport, row.identity.cardNumber].join(' ').toLowerCase().includes(query.toLowerCase()));
  const candidate = selected && selected.origin === 'holding' && selected.status === 'active' ? selected : undefined;
  function saveOffer() {
    if (!candidate || !economics || cost == null || loading) return;
    const d: ShowDraft = { copyId: candidate.recordId, label: candidate.year + ' ' + candidate.player + ' ' + candidate.set + ' ' + candidate.parallel + ' #' + candidate.cardNumber, recordedCost: cost,
      offer: readAmount(offer)!, feePercent: readAmount(fees)!, other: readAmount(other)!, contribution: economics.contribution, net: economics.net };
    setDrafts(prev => [...prev.filter(row => row.copyId !== d.copyId), d]); setNotice('Offer recorded as a planning draft. No sale, posting or inventory change.');
  }
  return <div className="space-y-4">
    <section className={panel} aria-label="Exact identity catalog">
      <h2 className="text-xl font-bold text-white">Universal variant index</h2>
      <p className="text-sm text-slate-300">Exact sport, six printed variant fields, grades and physical-copy counts from your recorded book and intake queue. Unresolved variants stay separate.</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3"><Stat label="Exact variants" value={catalog.entries.length} /><Stat label="Unresolved rows" value={catalog.unresolved} /><Stat label="Sports represented" value={new Set(catalog.entries.map(row => row.identity.sport)).size} /></div>
      <label className="block text-xs text-slate-300">Search variant index<input className={field} value={query} onChange={e => setQuery(e.target.value)} placeholder="Player, year, set, parallel, sport" /></label>
      <div className="max-h-72 overflow-auto"><table className="w-full text-left text-sm text-slate-200"><thead><tr><th className="p-2">Variant</th><th>Copies</th><th>Recorded grades</th></tr></thead><tbody>{hits.slice(0, 100).map(entry => <tr key={entry.key} className="border-t border-slate-700"><th className="p-2 font-medium">{entry.identity.year} {entry.identity.player} · {entry.identity.set} · {entry.identity.parallel} #{entry.identity.cardNumber}</th><td>{entry.copies}</td><td>{entry.grades.join(', ')}</td></tr>)}</tbody></table>{!hits.length && <p className="p-2 text-sm text-slate-400">No complete matching variants.</p>}{hits.length > 100 && <p className="p-2 text-xs text-slate-400">First 100 of {hits.length}; narrow the search or export all.</p>}</div>
      <button type="button" className={action} disabled={loading || !hits.length} onClick={() => downloadJson('msi-variant-index-v1.json', { format: 'msi-variant-index-v1', demo, entries: hits.map(entry => ({ key: entry.key, identity: entry.identity, grades: entry.grades })) })}>Export filtered portable identities</button>
      <Link className="block text-sm font-bold text-brand-lime" to="/dealer-workbench">Manage recorded inventory and physical placement</Link>
    </section>
    <section className={panel} aria-label="Dealer profitability">
      <h2 className="text-xl font-bold text-white">Recorded profitability &amp; portfolio</h2>
      <p className="text-sm text-slate-300">{demo ? 'Demo/local example book. ' : ''}Recorded values only. Sold revenue, realized contribution and margin can have different coverage; missing rows are not counted as zero.</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4"><Stat label={'Held basis · ' + profitability.basisKnown + '/' + profitability.held} value={usd(profitability.basisUsd)} /><Stat label={'Revenue · ' + profitability.revenueKnown + '/' + profitability.sold} value={usd(profitability.revenueUsd)} /><Stat label={'Realized P&L · ' + profitability.gainKnown + '/' + profitability.sold} value={usd(profitability.realizedUsd)} /><Stat label={'Margin · ' + profitability.marginCoverage + '/' + profitability.sold} value={profitability.realizedMargin == null ? '—' : (profitability.realizedMargin * 100).toFixed(1) + '%'} /></div>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm text-slate-200"><thead><tr><th className="p-2">Sport</th><th>Named recent mark coverage</th><th>Recorded contribution</th></tr></thead><tbody>{attribution.map(group => <tr className="border-t border-slate-700" key={group.sport}><th className="p-2">{group.sport}</th><td>{group.marked}/{group.held}</td><td>{group.marked ? usd(group.markedContribution) : '—'}</td></tr>)}</tbody></table></div>
      <p className="text-xs text-slate-400">Named-source recent marks are not independently verified. No values are updated here.</p>
    </section>
    <section className={panel} aria-label="Card show offers">
      <h2 className="text-xl font-bold text-white">Card show offer board</h2>
      <p className="text-sm text-slate-300">Model proposed sales of an available held copy against recorded basis, percentage fees and additional expenses. Offer drafts do not mark cards sold or constitute a market valuation.</p>
      <p className="text-sm text-white">Selected basis: {usd(cost)} {candidate ? '' : ' · Choose an active held copy to save a draft.'}</p>
      <div className="grid gap-3 sm:grid-cols-3"><Numeric label="Proposed sale price (USD)" value={offer} setValue={setOffer} /><Numeric label="Selling fees (%)" value={fees} setValue={setFees} max={100} /><Numeric label="Additional expenses (USD)" value={other} setValue={setOther} /></div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3"><Stat label="Net proceeds" value={usd(economics?.net)} /><Stat label="Scenario contribution" value={usd(economics?.contribution)} /><Stat label="Break-even sale" value={usd(economics?.breakEven)} /></div>
      <button type="button" className={primary} disabled={!candidate || !economics || loading} onClick={saveOffer}>Save offer draft</button>
      {drafts.length > 0 && <div className="space-y-2">{drafts.map(d => <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700 p-3 text-sm text-slate-200" key={d.copyId}><div><p className="font-bold">{d.label}</p><p>{usd(d.offer)} offer · {usd(d.contribution)} scenario contribution</p></div><button type="button" className={action} onClick={() => setDrafts(prev => prev.filter(x => x.copyId !== d.copyId))}>Remove offer</button></div>)}</div>}
      <button type="button" className={action} disabled={!drafts.length} onClick={() => downloadJson('msi-show-offer-drafts-v1.json', { format: 'msi-show-offer-drafts-v1', demo, drafts })}>Export show offer drafts</button>
      <p className="text-xs text-slate-400">Session-only board; export before leaving. Recheck inventory availability, costs and fees before negotiating.</p>
      {notice && <p role="status" className="text-sm text-slate-300">{notice}</p>}
      <Link className="block text-sm font-bold text-brand-lime" to="/card-show-mode">Open existing card show mode</Link>
    </section>
  </div>;
}
