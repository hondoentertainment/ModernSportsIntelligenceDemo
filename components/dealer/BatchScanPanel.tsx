import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import IdentityReviewPanel from '../intake/IdentityReviewPanel';
import { cardPhotoParts, type CardIdentity, type IdentityEvidence } from '../../lib/intake/cardIdentity';
import { identityCompleteness, PHOTO_BATCH_LIMIT, PHOTO_BYTE_LIMIT, processPhotoBatch, readAmount } from '../../lib/intake/dealerIntelligence';
import { enqueueIntake, intakeQueueIssue, newIntakeId, parseIntakeDraft, readIntakeQueue, slabIdentity, todayIsoDate } from '../../lib/intake/intakeQueue';
import { isActiveDemoSession, isBuildDemoMode } from '../../lib/demoSession';
import type { CardInventory } from '../../types';
import { action, field, Numeric, panel, primary, Stat } from './shared';

type BatchRow = { id: string; photo: string; status: 'ready' | 'review' | 'unavailable' | 'queued'; evidence: IdentityEvidence | null; reviewed?: CardIdentity };
function readDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Invalid photo'));
    reader.onerror = () => reject(new Error('Photo could not be read'));
    reader.readAsDataURL(file);
  });
}
function validPhoto(bytes: Uint8Array, mime: string) {
  if (mime === 'image/jpeg') return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (mime === 'image/png') return [137,80,78,71,13,10,26,10].every((v, i) => bytes[i] === v);
  return mime === 'image/webp' && String.fromCharCode(...bytes.subarray(0,4)) === 'RIFF' && String.fromCharCode(...bytes.subarray(8,12)) === 'WEBP';
}

export default function BatchScanPanel({ inventory, demo, loading }: { inventory: readonly CardInventory[]; demo: boolean; loading: boolean }) {
  const [rows, setRows] = useState<BatchRow[]>([]);
  const [selected, setSelected] = useState('');
  const [consent, setConsent] = useState(false);
  const [distinct, setDistinct] = useState(false);
  const [price, setPrice] = useState('');
  const [date, setDate] = useState(todayIsoDate());
  const [slot, setSlot] = useState('');
  const [cert, setCert] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const epoch = useRef(0);
  const lock = useRef(false);
  const stopRequested = useRef(false);
  useEffect(() => () => { epoch.current += 1; }, []);
  const selectedRow = rows.find(row => row.id === selected);
  function resetCopy() { setPrice(''); setSlot(''); setCert(''); setDate(todayIsoDate()); setDistinct(false); }
  function choose(id: string) { setSelected(id); resetCopy(); }
  async function importPhotos(files: FileList | null) {
    if (!files || lock.current) return;
    const remaining = PHOTO_BATCH_LIMIT - rows.length;
    if (files.length > remaining) { setNotice('Choose up to ' + remaining + ' more images in this batch.'); return; }
    lock.current = true; stopRequested.current = false; setBusy(true);
    const token = ++epoch.current;
    try {
      const known = new Set(rows.map(row => row.id));
      const added: BatchRow[] = [];
      let rejected = 0;
      for (const file of Array.from(files)) {
        if (epoch.current !== token || stopRequested.current) break;
        if (file.size > PHOTO_BYTE_LIMIT || file.size === 0) { rejected++; continue; }
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          if (!validPhoto(bytes, file.type)) throw new Error('Invalid image');
          const id = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte => byte.toString(16).padStart(2, '0')).join('');
          const photo = await readDataUrl(file);
          if (known.has(id) || !cardPhotoParts(photo)) throw new Error('Duplicate or invalid image');
          known.add(id); added.push({ id, photo, status: 'ready', evidence: null });
        } catch { rejected++; }
      }
      if (epoch.current !== token || stopRequested.current) return;
      setRows(prev => [...prev, ...added]);
      if (!selected && added.length) choose(added[0]!.id);
      setNotice(added.length + ' images loaded; ' + rejected + ' duplicate, invalid or oversized files skipped. No images sent.');
    } finally {
      if (epoch.current === token) { lock.current = false; setBusy(false); }
    }
  }
  async function analyze() {
    if (demo || !consent || lock.current || isBuildDemoMode() || isActiveDemoSession()) return;
    const pending = rows.filter(row => row.status === 'ready' && !row.reviewed);
    if (!pending.length) return;
    lock.current = true; stopRequested.current = false; setBusy(true); setNotice('Analyzing a maximum of two photos at a time.');
    const token = ++epoch.current;
    try {
      const { recognizeCardPhoto } = await import('../../lib/intake/photoRecognition');
      await processPhotoBatch(pending, row => recognizeCardPhoto(row.photo), (row, evidence) => {
        setRows(prev => prev.map(item => item.id === row.id ? { ...item, evidence, status: evidence ? 'review' : 'unavailable' } : item));
      }, () => epoch.current !== token || stopRequested.current || isActiveDemoSession());
      if (epoch.current === token) setNotice('Analysis finished or stopped. Inspect each card; failed items can be reviewed manually.');
    } catch {
      if (epoch.current === token) setNotice('Analysis unavailable. Review the prints manually.');
    } finally {
      if (epoch.current === token) { lock.current = false; setBusy(false); }
    }
  }
  function stop() {
    // Cancel future requests; nothing can retract an already transmitted image.
    stopRequested.current = true; setConsent(false);
    setNotice('Stopped scheduling requests; already-sent requests may complete. Review remaining images manually.');
  }
  function queueCard() {
    const card = selectedRow?.reviewed;
    if (!selectedRow || selectedRow.status === 'queued' || !card || !distinct || loading || busy) return;
    const cost = readAmount(price);
    if (cost == null || date > todayIsoDate() || !slot.trim() || (card.gradingCompany && !cert.trim())) { setNotice('Enter actual cost, physical slot, and slab cert when graded.'); return; }
    const parsed = parseIntakeDraft({
      ...card, id: newIntakeId(), purchasePrice: cost, purchaseDate: date, storageLocation: slot,
      certNumber: card.gradingCompany ? cert : undefined, compUsd: 0, mock: demo,
      honestyLabel: (demo ? 'Demo draft. ' : '') + 'Physical identity reviewed by operator; no market valuation or independent slab authentication.',
    });
    if (!parsed.draft) { setNotice(parsed.error ?? 'Invalid draft.'); return; }
    const draft = parsed.draft;
    const existing = readIntakeQueue();
    const slab = slabIdentity(draft);
    const issue = intakeQueueIssue(draft, existing);
    if (issue || (slab && inventory.some(x => x.status !== 'sold' && slabIdentity(x) === slab))) {
      setNotice(issue ?? 'This slab certificate is already held.'); return;
    }
    const queued = enqueueIntake(draft);
    if (!queued.some(row => row.id === draft.id)) { setNotice('Queue changed; review and try again.'); return; }
    setRows(prev => prev.map(row => row.id === selectedRow.id ? { ...row, photo: '', status: 'queued' } : row));
    setNotice('Reviewed draft queued. File it through Scan intake. No price or holding was written.'); resetCopy();
  }
  return <section className={panel} aria-label="Bulk card scan">
    <div><h2 className="text-xl font-bold text-white">Batch recognition</h2><p className="text-sm text-slate-300">One photo per physical copy. Review the printed fields, then explicitly queue each draft. Photos and results remain in this tab until queued or cleared.</p></div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4"><Stat label="Photos" value={rows.length + ' / ' + PHOTO_BATCH_LIMIT} /><Stat label="AI extracted" value={rows.filter(row => row.evidence).length} /><Stat label="Reviewed" value={rows.filter(row => row.reviewed).length} /><Stat label="Queued" value={rows.filter(row => row.status === 'queued').length} /></div>
    <label className="block text-xs text-slate-300">Batch card photos (JPEG, PNG, WebP, max 2 MB each)<input type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={busy || rows.length >= PHOTO_BATCH_LIMIT} className="block w-full py-3 text-sm" onChange={e => { const files = e.currentTarget.files; void importPhotos(files); e.currentTarget.value = ''; }} /></label>
    {demo ? <p className="text-sm text-amber-200">Live batch AI is disabled in demo mode. You may review the photos manually.</p> : <label className="flex items-start gap-2 text-sm text-slate-200"><input type="checkbox" checked={consent} disabled={busy} onChange={e => setConsent(e.target.checked)} />I own or am authorized to use these images and consent to sending the selected batch to the configured AI service.</label>}
    <div className="flex flex-wrap gap-2"><button type="button" className={primary} disabled={demo || !consent || busy || !rows.some(row => row.status === 'ready' && !row.reviewed)} onClick={() => { void analyze(); }}>Analyze pending photos</button>{busy && <button type="button" className={action} onClick={stop}>Stop batch</button>}<button type="button" className={action} disabled={busy || !rows.length} onClick={() => { setRows([]); setSelected(''); setConsent(false); resetCopy(); setNotice('Local batch cleared. Previously queued drafts remain in Scan intake.'); }}>Clear batch</button></div>
    {!!rows.length && <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{rows.map((row, i) => <button type="button" key={row.id} disabled={busy} aria-pressed={selected === row.id} onClick={() => choose(row.id)} className={'min-w-0 rounded-xl border p-2 text-left text-sm ' + (selected === row.id ? 'border-brand-lime' : 'border-slate-700')}><p className="font-bold text-white">Card {i + 1}</p>{row.photo && <img alt={'Card ' + (i + 1) + ' thumbnail'} src={row.photo} className="h-20 w-full object-contain" />}<p className="text-xs text-slate-300">{row.status === 'queued' ? 'Queued' : row.reviewed ? 'Reviewed' : row.status === 'unavailable' ? 'Manual review' : identityCompleteness(row.evidence) + '/6 extracted fields'}</p></button>)}</div>}
    {selectedRow && selectedRow.status !== 'queued' && !busy && <div className="space-y-3" key={selectedRow.id}>
      <img src={selectedRow.photo} alt="Selected physical card for batch review" className="max-h-52 w-full rounded-xl object-contain" />
      <IdentityReviewPanel key={selectedRow.id + selectedRow.status} photo={null} allowVision={false} initialEvidence={selectedRow.reviewed ?? selectedRow.evidence ?? {}} onConfirm={identity => setRows(prev => prev.map(row => row.id === selectedRow.id ? { ...row, reviewed: identity } : row))} onInvalidate={() => setRows(prev => prev.map(row => row.id === selectedRow.id ? { ...row, reviewed: undefined } : row))} />
      {selectedRow.reviewed && <div className="space-y-3 rounded-xl border border-slate-700 p-3">
        <div className="grid gap-3 sm:grid-cols-2"><Numeric label="Actual purchase cost (USD)" value={price} setValue={setPrice} /><label className="text-xs text-slate-300">Purchase date<input type="date" className={field} value={date} onChange={e => setDate(e.target.value)} /></label><label className="text-xs text-slate-300">Physical tray / slot<input className={field} value={slot} onChange={e => setSlot(e.target.value)} /></label>{selectedRow.reviewed.gradingCompany && <label className="text-xs text-slate-300">Printed slab certificate<input className={field} value={cert} onChange={e => setCert(e.target.value)} /></label>}</div>
        <label className="flex items-start gap-2 text-sm text-slate-200"><input type="checkbox" checked={distinct} onChange={e => setDistinct(e.target.checked)} />I inspected this distinct physical copy and checked the acquisition details.</label>
        <button type="button" className={primary} disabled={!distinct || loading} onClick={queueCard}>Queue reviewed copy</button>
      </div>}
    </div>}
    {notice && <p role="status" className="text-sm text-slate-300">{notice}</p>}
    <div className="flex flex-wrap gap-4 text-sm font-bold text-brand-lime"><Link to="/scan-intake">Open intake queue</Link><Link to="/dealer-pilot">Run the measured photo benchmark</Link></div>
  </section>;
}
