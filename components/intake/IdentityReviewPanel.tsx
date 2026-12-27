import React, { useRef, useState } from 'react';
import { cardIdentitySchema, identitySports, identityLeagues, identityGraders, rankVariantEvidence, type CardIdentity, type IdentityEvidence } from '../../lib/intake/cardIdentity';
import { SCAN_CATALOG } from '../../lib/intake/scanCatalog';

const fieldClass = 'w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white';
const actionClass = 'min-h-11 rounded-xl border border-slate-700 px-4 text-sm font-bold text-white disabled:opacity-40';
const fields = [
  ['player', 'Player'], ['year', 'Release year'], ['manufacturer', 'Manufacturer'],
  ['set', 'Set / product'], ['parallel', 'Parallel / variation'], ['cardNumber', 'Card number'],
] as const;

interface Props {
  photo: string | null;
  initialEvidence?: IdentityEvidence;
  allowVision: boolean;
  onConfirm: (identity: CardIdentity, analyzed: boolean) => void;
  onInvalidate: () => void;
}

export default function IdentityReviewPanel({ photo, initialEvidence, allowVision, onConfirm, onInvalidate }: Props) {
  const [evidence, setEvidence] = useState<IdentityEvidence>(initialEvidence ?? {});
  const [analyzed, setAnalyzed] = useState(false);
  const [isBusy, setBusy] = useState(false);
  const lock = useRef(false);
  const [notice, setNotice] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const update = (field: keyof CardIdentity, value: string | number | null) => {
    setEvidence(prev => ({ ...prev, [field]: value }));
    setConfirmed(false);
    onInvalidate();
  };
  const matches = rankVariantEvidence(evidence, SCAN_CATALOG);
  const run = async () => {
    if (!photo || !allowVision || lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice('Analyzing card image…');
    setConfirmed(false);
    onInvalidate();
    try {
      const { recognizeCardPhoto } = await import('../../lib/intake/photoRecognition');
      const result = await recognizeCardPhoto(photo);
      setEvidence(result);
      setAnalyzed(true);
      setNotice('AI extraction is a suggestion. Inspect every field before confirming.');
    } catch {
      setNotice('Image analysis unavailable. No demo result was substituted. Enter the printed fields manually.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const confirm = () => {
    if (!confirmed) return;
    const parsed = cardIdentitySchema.safeParse({ ...evidence, year: Number(evidence.year) });
    if (!parsed.success) {
      setNotice('Complete player, year, manufacturer, set, parallel, number, sport, league and grade. Use Unknown only for an unreadable variant.');
      return;
    }
    onConfirm(parsed.data, analyzed);
    setNotice('Reviewed identity selected. Enter cost and placement below to queue it.');
  };

  return <section aria-label="Review card identity" className="space-y-4 rounded-2xl border border-slate-800 bg-brand-slate p-4">
    <h2 className="text-lg font-bold text-white">Review printed identity</h2>
    {photo && allowVision && <>
      <img src={photo} alt="Captured card for printed identity review" className="max-h-64 w-full rounded-xl object-contain" />
      <p className="text-xs text-slate-300">Only when you choose Analyze, the card image is sent through the configured AI service. It is not an official grade or authentication.</p>
      <button type="button" className={actionClass} disabled={isBusy} onClick={() => { void run(); }}>{isBusy ? 'Analyzing…' : 'Analyze captured photo with AI'}</button>
    </>}
    <p className="text-xs text-slate-400">Use the printed details. Unknown fields are not treated as exact matches.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map(([field, label]) => <label className="space-y-1 text-xs text-slate-300" key={field}>
        <span>{label}</span>
        <input className={fieldClass} disabled={isBusy} type={field === 'year' ? 'number' : 'text'} value={String(evidence[field] ?? '')} onChange={event => update(field, field === 'year' ? Number(event.target.value) : event.target.value)} />
      </label>)}
      <label className="space-y-1 text-xs text-slate-300">Sport
        <select aria-label="Sport" className={fieldClass} disabled={isBusy} value={String(evidence.sport ?? '')} onChange={e => update('sport', e.target.value)}>
          <option value="">Choose sport</option>{identitySports.map(s => <option key={s}>{s}</option>)}
        </select>
      </label>
      <label className="space-y-1 text-xs text-slate-300">League
        <select aria-label="League" className={fieldClass} disabled={isBusy} value={String(evidence.league ?? '')} onChange={e => update('league', e.target.value)}>
          <option value="">Choose league</option>{identityLeagues.map(s => <option key={s}>{s}</option>)}
        </select>
      </label>
      <label className="space-y-1 text-xs text-slate-300">Grader
        <select aria-label="Grader" className={fieldClass} disabled={isBusy} value={evidence.gradingCompany === null && evidence.grade === 'Raw' ? 'Raw' : String(evidence.gradingCompany ?? '')} onChange={e => {
          setEvidence(prev => ({ ...prev, gradingCompany: e.target.value === 'Raw' ? null : e.target.value, grade: e.target.value === 'Raw' ? 'Raw' : '' }));
          setConfirmed(false);
          onInvalidate();
        }}>
          <option value="">Choose</option><option>Raw</option>{identityGraders.map(s => <option key={s}>{s}</option>)}
        </select>
      </label>
      <label className="space-y-1 text-xs text-slate-300">Printed grade
        <input className={fieldClass} disabled={isBusy} value={String(evidence.grade ?? '')} onChange={e => update('grade', e.target.value)} />
      </label>
    </div>
    {matches.length > 0 && <div className="space-y-2">
      <h3 className="text-sm font-bold text-white">Seed catalog evidence (not live verification)</h3>
      {matches.slice(0, 4).map(match => <p key={match.card.id} className="rounded-lg border border-slate-700 p-2 text-xs text-slate-300">
        {match.card.player} · {match.card.year} {match.card.set} {match.card.parallel} #{match.card.cardNumber} — {match.exact ? 'All six printed identity fields match' : `Partial: ${match.matched.length}/6 fields; missing ${match.missing.join(', ')}`}
      </p>)}
    </div>}
    <label className="flex items-start gap-2 text-sm text-slate-200">
      <input type="checkbox" checked={confirmed} disabled={isBusy} onChange={e => { setConfirmed(e.target.checked); if (!e.target.checked) onInvalidate(); }} />
      I checked the printed identity and grade against the physical card.
    </label>
    <button type="button" disabled={!confirmed || isBusy} className={actionClass} onClick={confirm}>Use reviewed identity</button>
    {notice && <p role="status" className="text-sm text-slate-200">{notice}</p>}
  </section>;
}
