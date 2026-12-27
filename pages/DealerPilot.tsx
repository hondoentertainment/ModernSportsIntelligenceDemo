import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { parseRecognitionCheckpoint } from '../lib/intake/dealerContinuation';
import { isActiveDemoSession, isBuildDemoMode } from '../lib/demoSession';
import {
  cardIdentitySchema, cardPhotoParts, exactVariantKey, identityGraders, identityLeagues, identitySports,
  type CardIdentity, type IdentityEvidence,
} from '../lib/intake/cardIdentity';
import {
  CARDDUGOUT_FORMAT, parseDugoutManifest, reconcileDugout, type DugoutManifest, type Placement,
} from '../lib/intake/dealerOperations';
import {
  compareRecognition, createRecognitionMeasurement, observedPlacement, recognitionPilotSummary,
  type RecognitionMeasurement,
} from '../lib/intake/pilotAcceptance';

type PrintedFields = { player: string; year: string; manufacturer: string; set: string; parallel: string; cardNumber: string; sport: string; league: string; grader: string; grade: string };
const empty: PrintedFields = { player: '', year: '', manufacturer: '', set: '', parallel: '', cardNumber: '', sport: '', league: '', grader: '', grade: '' };
const panel = 'space-y-4 rounded-2xl border border-slate-800 bg-brand-slate p-4';
const field = 'mt-1 w-full min-h-11 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-70';
const action = 'min-h-11 rounded-xl border border-slate-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-40';
const primary = 'min-h-11 rounded-xl bg-brand-lime px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-40';

function parsePrinted(value: PrintedFields): CardIdentity | null {
  const { grader, ...rest } = value;
  if (!grader) return null;
  const result = cardIdentitySchema.safeParse({ ...rest, year: Number(rest.year), gradingCompany: grader === 'Raw' ? null : grader });
  return result.success ? result.data : null;
}

function PrintedIdentityForm({ value, setValue, disabled = false, prefix }: { value: PrintedFields; setValue: (value: PrintedFields) => void; disabled?: boolean; prefix: string }) {
  const inputs = [['player', 'Player'], ['year', 'Release year'], ['manufacturer', 'Manufacturer'], ['set', 'Set / product'], ['parallel', 'Parallel / variation'], ['cardNumber', 'Card number']] as const;
  return <fieldset disabled={disabled} className="grid gap-3 sm:grid-cols-2">
    {inputs.map(([key, label]) => <label key={key} className="text-xs text-slate-300">{prefix} {label}<input className={field} value={value[key]} onChange={e => setValue({ ...value, [key]: e.target.value })} type={key === 'year' ? 'number' : 'text'} /></label>)}
    <label className="text-xs text-slate-300">{prefix} Sport<select aria-label={prefix + " Sport"} className={field} value={value.sport} onChange={e => setValue({ ...value, sport: e.target.value })}><option value="">Choose</option>{identitySports.map(v => <option key={v}>{v}</option>)}</select></label>
    <label className="text-xs text-slate-300">{prefix} League<select aria-label={prefix + " League"} className={field} value={value.league} onChange={e => setValue({ ...value, league: e.target.value })}><option value="">Choose</option>{identityLeagues.map(v => <option key={v}>{v}</option>)}</select></label>
    <label className="text-xs text-slate-300">{prefix} Grader<select aria-label={prefix + " Grader"} className={field} value={value.grader} onChange={e => setValue({ ...value, grader: e.target.value, grade: e.target.value === 'Raw' ? 'Raw' : '' })}><option value="">Choose</option><option>Raw</option>{identityGraders.map(v => <option key={v}>{v}</option>)}</select></label>
    <label className="text-xs text-slate-300">{prefix} Printed grade<input className={field} value={value.grade} disabled={value.grader === 'Raw'} onChange={e => setValue({ ...value, grade: e.target.value })} /></label>
  </fieldset>;
}

function saveJson(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = name;
  document.body.appendChild(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function RecognitionBench({ demo }: { demo: boolean }) {
  const [truth, setTruth] = useState<PrintedFields>(empty);
  const [photo, setPhoto] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [distinct, setDistinct] = useState(false);
  const [rows, setRows] = useState<RecognitionMeasurement[]>([]);
  const [prediction, setPrediction] = useState<{ truth: CardIdentity; evidence: IdentityEvidence | null; seconds: number } | null>(null);
  const [manual, setManual] = useState('');
  const [review, setReview] = useState('');
  const [final, setFinal] = useState<'corrected_or_confirmed' | 'rejected' | ''>('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [restoreConfirmed, setRestoreConfirmed] = useState(false);
  const [restored, setRestored] = useState(0);
  const checkpointEpoch = useRef(0);
  useEffect(() => () => { checkpointEpoch.current++; }, []);
  const lock = useRef(false);
  const readEpoch = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const summary = recognitionPilotSummary(rows);
  const outcome = prediction && compareRecognition(prediction.truth, prediction.evidence);

  async function restoreCheckpoint(file: File | undefined) {
    if (!file || !restoreConfirmed || rows.length || photo || prediction || lock.current) return;
    lock.current = true; setBusy(true);
    const epoch = ++checkpointEpoch.current;
    try {
      const checkpoint = file.size <= 1_000_000 ? parseRecognitionCheckpoint(await file.text(), demo) : null;
      if (epoch !== checkpointEpoch.current) return;
      if (!checkpoint) { setNotice('Invalid checkpoint: wrong mode, inconsistent rows, duplicate samples or invalid timing. Nothing restored.'); return; }
      setRows(checkpoint.rows); setRestored(checkpoint.rows.length);
      setRestoreConfirmed(false); setConsent(false); setDistinct(false);
      setNotice('Restored ' + checkpoint.rows.length + ' self-reported samples. Summary recalculated from rows. No images or identities imported.');
    } catch { if (epoch === checkpointEpoch.current) setNotice('Checkpoint could not be read. Nothing restored.'); }
    finally { if (epoch === checkpointEpoch.current) { lock.current = false; setBusy(false); } }
  }

  function loadPhoto(file: File | undefined) {
    const epoch = ++readEpoch.current;
    setPhoto(null);
    if (!file) return;
    if (file.size > 2_000_000) { setNotice('Choose a JPEG, PNG or WebP under 2 MB.'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      if (readEpoch.current !== epoch) return;
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (cardPhotoParts(result)) { setPhoto(result); setNotice('Photo prepared locally. It has not been sent.'); }
      else setNotice('Unsupported image.');
    };
    reader.onerror = () => { if (readEpoch.current === epoch) setNotice('Photo could not be read.'); };
    reader.readAsDataURL(file);
  }

  async function analyze() {
    const reviewed = parsePrinted(truth);
    if (!reviewed || !exactVariantKey(reviewed)) { setNotice('Enter the complete ground truth before recognition.'); return; }
    if (demo || !consent || !distinct || !photo || lock.current || prediction || rows.length >= 500) return;
    lock.current = true; setBusy(true); setNotice('Analyzing the selected sample…');
    const started = performance.now();
    let evidence: IdentityEvidence | null = null;
    try {
      const { recognizeCardPhoto } = await import('../lib/intake/photoRecognition');
      evidence = await recognizeCardPhoto(photo);
      setNotice('Compare the initial output with the frozen ground truth; measure review and correction time.');
    } catch {
      setNotice('AI unavailable. Record the failed attempt; no substitute result is generated.');
    } finally {
      setPrediction({ truth: reviewed, evidence, seconds: Math.max(0.001, (performance.now() - started) / 1000) });
      setBusy(false); lock.current = false;
    }
  }

  function record() {
    if (demo || !prediction || !final) return;
    try {
      const result = createRecognitionMeasurement(rows.length + 1, prediction.truth, prediction.evidence, {
        analysisSeconds: prediction.seconds, reviewSeconds: Number(review), manualSeconds: Number(manual),
      }, final);
      setRows(prev => prev.length + 1 === result.sample ? [...prev, result] : prev);
      setTruth(empty); setDistinct(false); setPhoto(null); setPrediction(null); setManual(''); setReview(''); setFinal('');
      ++readEpoch.current;
      if (fileRef.current) fileRef.current.value = '';
      setNotice('Sample recorded locally. Start with a different physical card.');
    } catch {
      setNotice('Enter actual positive manual and capture/review timings (seconds).');
    }
  }

  return <section className={panel} aria-label="Real photo benchmark">
    <h2 className="text-xl font-bold text-white">Recognition benchmark</h2>
    <p className="text-sm text-slate-300">Start with 50 distinct low-value sleeved cards, then expand the measured session to 500, including similar parallels and slab labels. Enter the verified printed identity before running AI. Benchmark total capture and review time against manual identification.</p>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {[
        ['Samples', summary.total + ' / 500'],
        ['Initial exact', summary.exactRate == null ? '—' : Math.round(summary.exactRate * 100) + '%'],
        ['Conflicts / failures', summary.conflicts + ' / ' + summary.failed],
        ['Time saved', summary.secondsSaved == null ? '—' : Math.round(summary.secondsSaved) + 's'],
      ].map(([title, value]) => <div key={title} className="rounded-xl border border-slate-700 p-3"><p className="text-xs text-slate-400">{title}</p><p className="text-xl font-bold text-white">{value}</p></div>)}
    </div>
    <p className="text-xs text-slate-300">Proposed engineering gate: 50 distinct specimens, at least 95% initial exact, no failed or rejected samples, and total assisted time below manual time. {demo ? 'Demo rehearsal is not an engineering acceptance result.' : summary.engineeringGateMet ? 'Self-reported gate met; independent participant review is still required.' : 'Not yet met.'}</p>
    <p className="text-xs text-slate-300">Expansion target: 500 distinct specimens, 95% initial exact, zero failed/rejected and 70% assisted time reduction. Measured reduction: {summary.reductionRate == null ? "—" : (summary.reductionRate * 100).toFixed(1) + "%"}. {demo ? "Demo rehearsal only—not an acceptance result." : summary.expansionGateMet ? "Expansion gate met in this self-reported session." : "Expansion gate not yet met."}</p>
    <div className="space-y-2 rounded-xl border border-slate-700 p-3">
      <h3 className="text-sm font-bold text-white">Resume a benchmark</h3>
      <p className="text-xs text-slate-300">Restore one earlier export into an empty session and continue from its next sample number. Imported measurements are operator-reported, not independently authenticated. Never merge checkpoints or measure the same physical card twice.</p>
      <label className="flex items-start gap-2 text-sm text-slate-200"><input type="checkbox" checked={restoreConfirmed} disabled={busy || !!rows.length || !!photo || !!prediction} onChange={e => setRestoreConfirmed(e.target.checked)} />I confirm this is my previous {demo ? 'demo rehearsal' : 'authorized real-card'} session, and I will use distinct physical cards for remaining samples.</label>
      <label className="block text-xs text-slate-300">Restore benchmark checkpoint<input type="file" accept=".json,application/json" disabled={!restoreConfirmed || busy || !!rows.length || !!photo || !!prediction} className="block w-full py-3 text-sm" onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; void restoreCheckpoint(file); }} /></label>
      {restored > 0 && <p className="text-xs text-slate-200">{restored} restored samples · next sample {rows.length < 500 ? rows.length + 1 : 'session complete'}.</p>}
    </div>
    {demo ? <p role="status" className="text-sm text-amber-200">Live photo benchmarking is unavailable in demo mode. Use the protected signed-in preview.</p> : <>
      <label className="flex gap-2 text-sm text-slate-200"><input type="checkbox" checked={consent} disabled={busy || !!prediction} onChange={e => setConsent(e.target.checked)} />I own or am authorized to use these card photos and consent to sending each selected image to the configured AI service. Images are not included in the benchmark export.</label>
      <label className="flex gap-2 text-sm text-slate-200"><input type="checkbox" checked={distinct} disabled={busy || !!prediction} onChange={e => setDistinct(e.target.checked)} />This is a different physical card, and I independently checked the printed identity.</label>
      <PrintedIdentityForm value={truth} setValue={setTruth} disabled={busy || !!prediction} prefix="Truth" />
      <label className="block text-xs text-slate-300">Benchmark card photo<input ref={fileRef} disabled={busy || !!prediction} className="block w-full py-3 text-sm" type="file" accept="image/jpeg,image/png,image/webp" onChange={e => loadPhoto(e.target.files?.[0])} /></label>
      {photo && <img src={photo} alt="Benchmark card specimen" className="max-h-56 w-full rounded-xl object-contain" />}
      <button type="button" className={primary} disabled={!photo || !consent || !distinct || busy || !!prediction || rows.length >= 500} onClick={() => { void analyze(); }}>{busy ? 'Analyzing…' : 'Run real photo recognition'}</button>
      {prediction && outcome && <div className="space-y-3 rounded-xl border border-slate-700 p-3">
        <p className="font-bold text-white">Initial result: {outcome.outcome} · {outcome.matchingFields}/8 fields · {prediction.seconds.toFixed(1)}s</p>
        <dl className="grid grid-cols-2 gap-2 text-sm text-slate-200">
          {Object.entries(prediction.evidence ?? {}).map(([k, v]) => <React.Fragment key={k}><dt>{k}</dt><dd>{String(v ?? 'Unreadable')}</dd></React.Fragment>)}
        </dl>
        <p className="text-xs text-slate-300">Missing: {outcome.missingFields.join(', ') || 'None'} · Conflicting: {outcome.conflictingFields.join(', ') || 'None'}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-slate-300">Manual baseline, seconds<input className={field} type="number" min="0.1" step="0.1" value={manual} onChange={e => setManual(e.target.value)} /></label>
          <label className="text-xs text-slate-300">Capture + review/correction, seconds (excluding AI wait)<input className={field} type="number" min="0.1" step="0.1" value={review} onChange={e => setReview(e.target.value)} /></label>
        </div>
        <label className="text-xs text-slate-300">Final physical review<select aria-label="Final physical review" className={field} value={final} onChange={e => setFinal(e.target.value as typeof final)}>
          <option value="">Choose measured outcome</option><option value="corrected_or_confirmed">Confirmed or corrected against printed card</option><option value="rejected">Unable to establish correct identity</option>
        </select></label>
        <button type="button" className={primary} disabled={!manual || !review || !final} onClick={record}>Record measured sample</button>
      </div>}
    </>}
    {notice && <p role="status" className="text-sm text-slate-200">{notice}</p>}
    <button type="button" className={action} disabled={!rows.length} onClick={() => saveJson('msi-recognition-pilot-v1.json', {
      format: 'msi-recognition-pilot-v1', demo, measurements: rows, summary, exportedAt: new Date().toISOString(),
    })}>Export benchmark evidence (no photographs or card identities)</button>
    <p className="text-xs text-slate-400">Session-only measurements. Export before leaving and restore that file later to resume. No customer is enrolled or billed.</p>
  </section>;
}

function PhysicalBench({ demo }: { demo: boolean }) {
  const [expected, setExpected] = useState<DugoutManifest | null>(null);
  const [observed, setObserved] = useState<Placement[]>([]);
  const [id, setId] = useState('');
  const [slot, setSlot] = useState('');
  const [cert, setCert] = useState('');
  const [printed, setPrinted] = useState<PrintedFields>(empty);
  const [minutes, setMinutes] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const readerEpoch = useRef(0);
  const idRef = useRef<HTMLInputElement>(null);
  const manifest: DugoutManifest = { format: CARDDUGOUT_FORMAT, exportedAt: new Date().toISOString(), records: observed };
  const rec = expected ? reconcileDugout(expected, manifest) : null;
  const elapsed = Number(minutes);
  const throughput = rec && elapsed > 0 && Number.isFinite(elapsed) ? Math.round(rec.matched / elapsed * 60) : null;
  async function importExpected(file: File | undefined) {
    if (!file || observed.length) return;
    const epoch = ++readerEpoch.current;
    try {
      const parsed = file.size <= 2_000_000 ? parseDugoutManifest(await file.text()) : null;
      if (epoch !== readerEpoch.current) return;
      if (!parsed || !parsed.records.length) throw new Error('Invalid or empty manifest');
      setExpected(parsed); setNotice('Expected snapshot loaded. Enter each physically observed card independently.');
    } catch {
      if (epoch === readerEpoch.current) { setExpected(null); setNotice('Choose a valid, non-empty CardDugout v1 expected manifest.'); }
    }
  }
  function addObservation() {
    if (!confirmed || !expected || observed.length >= 5000) return;
    const identity = parsePrinted(printed);
    const placement = identity ? observedPlacement(id, identity, slot, cert) : null;
    if (!placement) { setNotice('Enter an observed label, printed identity, grade, location, and slab cert for a graded card.'); return; }
    // Duplicates are retained deliberately so reconciliation can reveal them.
    setObserved(prev => [...prev, placement]); setId(''); setSlot(''); setCert(''); setPrinted(empty); setConfirmed(false);
    setNotice('Observation added. No inventory or hardware was changed.'); idRef.current?.focus();
  }
  return <section className={panel} aria-label="CardDugout physical trial">
    <h2 className="text-xl font-bold text-white">CardDugout hand-indexed trial</h2>
    <p className="text-sm text-slate-300">Use labeled trays or boxes today. Import the workbench's expected manifest, label each physical copy with its record ID and independently enter or scan each label. A keyboard-wedge scanner can type into the ID and certificate inputs; no firmware or motor is connected.</p>
    <label className="block text-xs text-slate-300">Expected physical manifest<input type="file" accept=".json,application/json" className="block w-full py-3 text-sm" disabled={observed.length > 0} onChange={e => { void importExpected(e.target.files?.[0]); }} /></label>
    {expected && <>
      <details className="rounded-xl border border-slate-700 p-3 text-sm text-slate-200">
        <summary className="cursor-pointer font-bold">Expected record labels ({expected.records.length})</summary>
        <p className="my-2 text-xs text-slate-400">Attach the IDs to the corresponding physical copies before the count. For unexpected cards use a separate unique observed ID. Do not copy expected variant or slot into an observation.</p>
        <ul className="max-h-60 space-y-2 overflow-auto">{expected.records.map((row, index) => <li key={row.recordId + index}><code className="break-all text-brand-lime">{row.recordId}</code> · {row.label}</li>)}</ul>
      </details>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-slate-300">Observed label / record ID<input ref={idRef} className={field} value={id} onChange={e => { setId(e.target.value); setConfirmed(false); }} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }} /></label>
        <label className="text-xs text-slate-300">Observed tray / slot<input className={field} value={slot} onChange={e => { setSlot(e.target.value); setConfirmed(false); }} /></label>
      </div>
      <PrintedIdentityForm value={printed} setValue={value => { setPrinted(value); setConfirmed(false); }} prefix="Observed" />
      <label className="block text-xs text-slate-300">Observed slab certificate (graded only)<input className={field} value={cert} onChange={e => { setCert(e.target.value); setConfirmed(false); }} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }} /></label>
      <label className="flex gap-2 text-sm text-slate-200"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />I inspected this physical copy, including its actual location and label.</label>
      <button type="button" className={primary} disabled={!confirmed || observed.length >= 5000} onClick={addObservation}>Record physical observation</button>
      <button type="button" className={action} disabled={!observed.length} onClick={() => { setObserved(prev => prev.slice(0, -1)); setNotice('Last observation removed from this local count.'); }}>Undo last observation</button>
      {rec && <div className="space-y-2 rounded-xl border border-slate-700 p-3 text-sm text-slate-200">
        <p className="font-bold">{rec.matched}/{rec.expected} confirmed · {rec.observed} observations · {rec.issues.length} review flags</p>
        <ul className="max-h-56 space-y-1 overflow-auto">{rec.issues.map((issue, i) => <li key={issue.recordId + i}>{issue.issue} — {issue.label}</li>)}</ul>
        <label className="block text-xs text-slate-300">Actual count duration (minutes)<input className={field} type="number" min="0.1" step="0.1" value={minutes} onChange={e => setMinutes(e.target.value)} /></label>
        <p>Confirmed throughput: {throughput == null ? '—' : throughput + ' cards/hour'}</p>
      </div>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={action} disabled={!observed.length} onClick={() => saveJson('msi-carddugout-observed-v1.json', manifest)}>Export independently observed manifest</button>
        <button type="button" className={action} disabled={!rec || throughput == null || !observed.length} onClick={() => saveJson('msi-physical-pilot-scorecard-v1.json', {
          format: 'msi-physical-pilot-scorecard-v1', demo, expected: rec?.expected, observed: rec?.observed,
          confirmed: rec?.matched, reviewFlags: rec?.issues.length, elapsedMinutes: elapsed, confirmedCardsPerHour: throughput,
          fullReconciliation: Boolean(rec && rec.expected > 0 && rec.matched === rec.expected && rec.issues.length === 0),
          exportedAt: new Date().toISOString(),
        })}>Export count scorecard (aggregate only)</button>
      </div>
    </>}
    {notice && <p role="status" className="text-sm text-slate-200">{notice}</p>}
    <p className="text-xs text-slate-400">The physical workflow is manual and stays in this session; export before leaving. It does not move cards, change inventory, or prove a hardware integration.</p>
  </section>;
}

function DealerPilotSession({ demo }: { demo: boolean }) {
  return <main className="mx-auto max-w-4xl space-y-6 pb-24">
    <header className="space-y-2">
      <Link to="/dealer-workbench" className="inline-flex min-h-11 items-center text-sm font-bold text-brand-lime">Back to dealer workbench</Link> <Link to="/dealer-intelligence" className="ml-4 inline-flex min-h-11 items-center text-sm font-bold text-brand-lime">Dealer intelligence</Link>
      <h1 className="font-bebas text-5xl text-white">Dealer pilot lab</h1>
      <p className="text-sm text-slate-300">{demo ? 'Demo / dry-run only. No live AI or pricing calls.' : 'Consent-driven, measured trials before commercial rollout. Reports are exported locally, never submitted to customers or billing.'}</p>
    </header>
    <RecognitionBench demo={demo} />
    <PhysicalBench demo={demo} />
  </main>;
}

export default function DealerPilot() {
  const { user } = useAuth();
  const demo = isBuildDemoMode() || isActiveDemoSession();
  if (!user && !demo) return <main className="space-y-3 p-4"><h1 className="text-xl font-bold text-white">Dealer pilot lab</h1><p className="text-slate-300">Sign in to open the private pilot workspace.</p><Link to="/login" className="text-brand-lime">Sign in</Link></main>;
  return <DealerPilotSession key={demo ? 'demo:' + (user?.id ?? 'local') : 'account:' + user?.id} demo={demo} />;
}
