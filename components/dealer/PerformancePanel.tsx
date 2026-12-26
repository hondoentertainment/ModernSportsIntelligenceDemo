import React, { useEffect, useRef, useState } from 'react';
import { gradedVariant, gradingEconomics, pairedCorrelation, parsePerformancePairs, readAmount } from '../../lib/intake/dealerIntelligence';
import { recordIdentity, type DealerRecord } from '../../lib/intake/dealerOperations';
import { parseHoopsForm, type HoopsForm } from '../../lib/intake/hoopsForm';
import { isActiveDemoSession, isBuildDemoMode } from '../../lib/demoSession';
import { serverApiRequestAuthenticated } from '../../lib/serverApi';
import { action, downloadJson, field, Numeric, panel, primary, Stat, usd } from './shared';

export default function PerformancePanel({ row, demo }: { row?: DealerRecord; demo: boolean }) {
  const identity = row ? recordIdentity(row) : null;
  const key = identity ? gradedVariant(identity) : null;
  const [rawSale, setRawSale] = useState('');
  const [grading, setGrading] = useState('');
  const [shipping, setShipping] = useState('');
  const [fee, setFee] = useState('');
  const [outcomes, setOutcomes] = useState([{ label: 'Downside', probability: '', sale: '' }, { label: 'Middle', probability: '', sale: '' }, { label: 'Upside', probability: '', sale: '' }]);
  const complete = outcomes.every(outcome => readAmount(outcome.probability) != null && readAmount(outcome.sale) != null);
  const model = complete ? gradingEconomics(readAmount(rawSale), readAmount(grading), readAmount(shipping), readAmount(fee),
    outcomes.map(outcome => ({ probability: Number(outcome.probability), sale: Number(outcome.sale) }))) : null;
  const [confirmed, setConfirmed] = useState(false);
  const [pairs, setPairs] = useState<ReturnType<typeof parsePerformancePairs>>(null);
  const [notice, setNotice] = useState('');
  const [espnId, setEspnId] = useState('');
  const [mapped, setMapped] = useState(false);
  const [form, setForm] = useState<HoopsForm | null>(null);
  const [formNotice, setFormNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const alive = useRef(true), requestLock = useRef(false), importEpoch = useRef(0);
  useEffect(() => { alive.current = true; return () => { alive.current = false; importEpoch.current++; }; }, []);
  function editOutcome(index: number, kind: 'probability' | 'sale', value: string) {
    setOutcomes(prev => prev.map((item, i) => i === index ? { ...item, [kind]: value } : item));
  }
  async function loadPairs(file: File | undefined) {
    const epoch = ++importEpoch.current;
    setPairs(null);
    if (!file || !identity || !key || !confirmed) return;
    try {
      const result = file.size <= 500_000 ? parsePerformancePairs(await file.text(), identity) : null;
      if (epoch !== importEpoch.current) return;
      setPairs(result); setNotice(result ? 'Paired observations loaded. This is user-supplied historical evidence, not an independently verified feed.' : 'Invalid, duplicate-date, insufficient or mismatched dataset.');
    } catch { if (epoch === importEpoch.current) setNotice('Could not read paired observations.'); }
  }
  async function readHoops() {
    if (demo || isBuildDemoMode() || isActiveDemoSession() || !mapped || requestLock.current || !key || identity?.sport !== 'Basketball') return;
    const numericId = Number(espnId);
    if (!/^[1-9]\d{0,7}$/.test(espnId)) { setFormNotice('Enter an ESPN athlete ID of 1 to 8 digits.'); return; }
    requestLock.current = true; setBusy(true); setForm(null); setFormNotice('');
    try {
      const result = await serverApiRequestAuthenticated<{ status: string; message?: string; form?: unknown }>('/api/market/hoopsForm', {
        method: 'POST', body: JSON.stringify({ espnId: numericId }),
      }, { maxAttempts: 1, baseDelayMs: 0, maxDelayMs: 0, timeoutMs: 20000 });
      if (!alive.current) return;
      const parsed = result.status === 'ok' ? parseHoopsForm(result.form, numericId) : null;
      setForm(parsed); setFormNotice(parsed ? 'Recent Hoops Intel / ESPN game log for the athlete ID you mapped.' : (result.message ?? 'Recent form unavailable.'));
    } catch { if (alive.current) setFormNotice('Hoops Intel connector unavailable. No sports statistics invented.'); }
    finally { requestLock.current = false; if (alive.current) setBusy(false); }
  }
  const correlation = pairs ? pairedCorrelation(pairs) : null;
  return <div className="space-y-4">
    <section className={panel} aria-label="Grading economics">
      <h2 className="text-xl font-bold text-white">Grading decision worksheet</h2>
      <p className="text-sm text-slate-300">Your hypothetical prices, probabilities and costs only. This is neither an automated grade prediction nor advice to submit a card. Include undesirable outcomes and all expected fees.</p>
      <div className="grid gap-3 sm:grid-cols-2"><Numeric label="Raw sale scenario (USD)" value={rawSale} setValue={setRawSale} /><Numeric label="Grading cost (USD)" value={grading} setValue={setGrading} /><Numeric label="Total extra shipping / insurance (USD)" value={shipping} setValue={setShipping} /><Numeric label="Selling fees (%)" value={fee} setValue={setFee} max={100} /></div>
      {outcomes.map((outcome, index) => <div key={outcome.label} className="grid gap-2 rounded-xl border border-slate-700 p-3 sm:grid-cols-2"><Numeric label={outcome.label + ' probability (%)'} value={outcome.probability} setValue={value => editOutcome(index, 'probability', value)} max={100} /><Numeric label={outcome.label + ' gross sale (USD)'} value={outcome.sale} setValue={value => editOutcome(index, 'sale', value)} /></div>)}
      <p className="text-xs text-slate-400">{model ? 'All scenario inputs complete.' : 'Enter every value; probabilities must sum to 100%.'}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4"><Stat label="Raw net" value={usd(model?.rawNet)} /><Stat label="Probability-weighted net" value={usd(model?.scenarioNet)} /><Stat label="Incremental scenario" value={usd(model?.incremental)} /><Stat label="Required graded sale" value={usd(model?.gradedBreakEven)} /></div>
    </section>
    <section className={panel} aria-label="Sports performance correlation">
      <h2 className="text-xl font-bold text-white">Athlete &amp; card performance</h2>
      <p className="text-sm text-slate-300">Match a stable athlete source ID to the selected exact card and grade. Import non-overlapping date-level observations from approved sports and market exports. At least six valid pairs are required; association does not establish causation or forecast prices.</p>
      <div className="flex flex-wrap gap-4 text-sm font-bold text-brand-lime"><a href="https://hoopsintel.net" target="_blank" rel="noreferrer">Hoops Intel</a><a href="https://deepseats.com" target="_blank" rel="noreferrer">Deep Seats</a></div>
      {key && identity ? <>
        <button type="button" className={action} onClick={() => downloadJson('msi-performance-pairs-template.json', { format: 'msi-performance-pairs-v1', variantGradeKey: key, athleteSource: 'hoops-intel', athleteSourceId: '', athleteName: identity.player, metric: '', unit: '', marketSource: '', rows: [] })}>Export selected identity pairing template</button>
        <label className="flex items-start gap-2 text-sm text-slate-200"><input type="checkbox" checked={confirmed} onChange={e => { setConfirmed(e.target.checked); if (!e.target.checked) { importEpoch.current++; setPairs(null); } }} />I reviewed the athlete ID mapping, exact grade, dates and provenance; I am authorized to use these observations.</label>
        <label className="block text-xs text-slate-300">Paired observations JSON from Hoops Intel or Deep Seats and authorized sale evidence<input type="file" accept=".json,application/json" disabled={!confirmed} className="block w-full py-3 text-sm" onChange={e => { void loadPairs(e.target.files?.[0]); }} /></label>
        {pairs && <><div className="grid grid-cols-2 gap-2"><Stat label="Matched observations" value={pairs.rows.length} /><Stat label="Descriptive correlation (r)" value={correlation?.toFixed(2) ?? 'Undefined'} /></div><p className="text-sm text-slate-200">{pairs.athleteSource} · {pairs.metric} ({pairs.unit}) · user-stated market source: {pairs.marketSource}</p><p className="text-xs text-slate-400">Sparse observed sales, shared time trends and selection effects may distort correlation. No forecasting or price write.</p></>}
        {identity.sport === 'Basketball' && <div className="space-y-3 rounded-xl border border-slate-700 p-3">
          <h3 className="font-bold text-white">Hoops Intel recent form connector</h3>
          <p className="text-xs text-slate-400">Public recent-form contract; the response establishes the ESPN ID, not the printed player's name. Verify the ID independently first. Data is requested only in an authorized preview.</p>
          {demo ? <p className="text-sm text-amber-200">Live sports connector disabled in demo mode.</p> : <><label className="block text-xs text-slate-300">Mapped ESPN athlete ID<input className={field} inputMode="numeric" value={espnId} disabled={busy} onChange={e => { setEspnId(e.target.value); setMapped(false); setForm(null); }} /></label><label className="flex items-start gap-2 text-sm text-slate-200"><input type="checkbox" checked={mapped} disabled={busy} onChange={e => setMapped(e.target.checked)} />I verified this ID represents {identity.player}.</label><button type="button" className={primary} disabled={!mapped || busy} onClick={() => { void readHoops(); }}>{busy ? 'Requesting recent form…' : 'Get recent games'}</button></>}
          {form && <div className="overflow-x-auto"><table className="w-full text-left text-sm text-slate-200"><thead><tr><th className="p-2">Date</th><th>Opponent</th><th>PTS</th><th>REB</th><th>AST</th></tr></thead><tbody>{form.games.map((game, i) => <tr className="border-t border-slate-700" key={game.date + ':' + i}><th className="p-2">{game.date}</th><td>{game.opponent || '—'}</td><td>{game.pts ?? '—'}</td><td>{game.reb ?? '—'}</td><td>{game.ast ?? '—'}</td></tr>)}</tbody></table></div>}
          {formNotice && <p role="status" className="text-sm text-slate-300">{formNotice}</p>}
        </div>}
      </> : <p className="text-sm text-amber-200">Select a card with a complete exact identity and grade.</p>}
      {notice && <p role="status" className="text-sm text-slate-300">{notice}</p>}
      <p className="text-xs text-slate-400">Deep Seats integration uses an authorized export, not a private fan-account pull. No personal fan records should be included.</p>
    </section>
  </div>;
}
