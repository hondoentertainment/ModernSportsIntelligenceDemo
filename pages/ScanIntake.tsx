import React, { lazy, Suspense, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { Camera, QrCode, ShieldCheck } from 'lucide-react';
import { MOCK_CARDS } from '../constants';
import { isBuildDemoMode, isPublicDemoSession } from '../lib/demoSession';
import { recordProductEvent } from '../lib/growth/productEvents';
import { store } from '../lib/dal/syncStore';
import { lookupSlabCert, type IntakeCompany } from '../lib/intake/certIntake';
import {
  INTAKE_QUEUE_DISCLOSURE,
  INTAKE_QUEUE_LIMIT,
  intakeQueueIssue,
  slabIdentity,
  enqueueIntake,
  intakeDraftToCard,
  newIntakeId,
  persistFiledCard,
  parseIntakeDraft,
  readIntakeQueue,
  removeIntake,
  todayIsoDate,
  type IntakeDraftInput,
} from '../lib/intake/intakeQueue';
import { buildIntakeManifest } from '../lib/intake/intakeManifest';
import type { CardIdentity } from '../lib/intake/cardIdentity';
import {
  PHOTO_MATCH_DISCLOSURE,
  rankPhotoCandidates,
  searchCatalog,
  type PhotoCandidate,
  type ScanCatalogCard,
} from '../lib/intake/scanCatalog';
import { isBarcodeDetectionSupported } from '../lib/utils/barcodeDetection';
import { useSupabaseInventory } from '../lib/utils/useSupabaseInventory';

type CameraProps = {
  onCapture: (base64: string) => void;
  isActive: boolean;
  onBarcodeDetected?: (value: string, format: string) => void;
};

type Mode = 'photo' | 'barcode' | 'cert';

interface Selection {
  player: string;
  year: number;
  manufacturer: string;
  set: string;
  parallel: string;
  cardNumber: string;
  sport: ScanCatalogCard['sport'];
  league: ScanCatalogCard['league'];
  grade: string;
  gradingCompany: ScanCatalogCard['gradingCompany'];
  certNumber?: string;
  compUsd: number;
  honestyLabel: string;
  mock: boolean;
}

const IdentityReviewPanel = lazy(() => import('../components/intake/IdentityReviewPanel'));
const DEMO_FRAME = 'demo-frame-msi-scan-intake-seed-v1-catalog';

function selectionFromCard(
  card: ScanCatalogCard,
  honestyLabel: string,
  mock: boolean,
  certNumber?: string
): Selection {
  return {
    player: card.player,
    year: card.year,
    manufacturer: card.manufacturer,
    set: card.set,
    parallel: card.parallel,
    cardNumber: card.cardNumber,
    sport: card.sport,
    league: card.league,
    grade: card.grade,
    gradingCompany: card.gradingCompany,
    certNumber,
    compUsd: card.compUsd,
    honestyLabel,
    mock,
  };
}

const ScanIntake: React.FC = () => {
  const { addCard, inventory, loading } = useSupabaseInventory();
  const [mode, setMode] = useState<Mode>('photo');
  const [CameraFeed, setCameraFeed] = useState<React.ComponentType<CameraProps> | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [reviewPhoto, setReviewPhoto] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewVersion, setReviewVersion] = useState(0);
  const allowVision = !isBuildDemoMode() && !isPublicDemoSession();
  const [cameraNote, setCameraNote] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<PhotoCandidate[]>([]);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [catalogQuery, setCatalogQuery] = useState('');
  const [matchNote, setMatchNote] = useState(PHOTO_MATCH_DISCLOSURE);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [company, setCompany] = useState<IntakeCompany>('PSA');
  const [identifier, setIdentifier] = useState('');
  const [lookupNote, setLookupNote] = useState<string | null>(null);
  const [grade, setGrade] = useState('10');
  const [parallel, setParallel] = useState('');
  const [price, setPrice] = useState('');
  const [storageLocation, setStorageLocation] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayIsoDate());
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [filing, setFiling] = useState(false);
  const lookupLock = useRef(false);
  const fileLock = useRef(false);
  const barcodeReady = isBarcodeDetectionSupported();

  const queueStamp = useSyncExternalStore(
    listener => store.onWrite(listener),
    () =>
      readIntakeQueue()
        .map(row => `${row.id}:${row.queuedAt}`)
        .join('|'),
    () => ''
  );
  const queue = useMemo(() => {
    void queueStamp;
    return readIntakeQueue();
  }, [queueStamp]);
  const searchHits = useMemo(() => searchCatalog(catalogQuery), [catalogQuery]);
  const comparePair = useMemo(() => {
    const pool = [...candidates, ...searchHits];
    return compareIds
      .map(id => pool.find(row => row.card.id === id))
      .filter((row): row is PhotoCandidate => row != null)
      .slice(0, 2);
  }, [candidates, searchHits, compareIds]);

  const applySelection = (next: Selection) => {
    setSelection(next);
    setGrade(next.grade);
    setParallel(next.parallel);
    setPrice('');
    setStorageLocation('');
    setMessage(null);
  };

  const openCamera = async () => {
    setCameraNote(null);
    try {
      const mod = await import('../components/CameraFeed');
      setCameraFeed(() => mod.default);
      setCameraOn(true);
    } catch {
      setCameraNote('Camera failed to load. Match a demo frame or type the cert.');
    }
  };

  const onPhoto = (dataUrl: string, demoFrame = false) => {
    if (fileLock.current || lookupLock.current) return;
    setSelection(null);
    setMessage(null);
    setReviewOpen(false);
    setReviewPhoto(null);
    if (allowVision && !demoFrame) {
      setCandidates([]);
      setCompareIds([]);
      setReviewPhoto(dataUrl);
      setReviewVersion(v => v + 1);
      setReviewOpen(true);
      setCameraOn(false);
      return;
    }
    let ranked = rankPhotoCandidates(dataUrl);
    let label = PHOTO_MATCH_DISCLOSURE;
    if (ranked.length === 0) {
      ranked = rankPhotoCandidates(DEMO_FRAME);
      label = `${PHOTO_MATCH_DISCLOSURE} The frame was empty, so this uses a demo token.`;
    }
    setCandidates(ranked);
    recordProductEvent('first_scan');
    setMatchNote(label);
    setCompareIds([]);
    setCameraOn(false);
  };

  const toggleCompare = (id: string) => {
    setCompareIds(prev => {
      if (prev.includes(id)) return prev.filter(row => row !== id);
      if (prev.length >= 2) return [prev[1] ?? prev[0], id].filter((row): row is string => Boolean(row));
      return [...prev, id];
    });
  };

  const confirmReview = (identity: CardIdentity, analyzed: boolean) => {
    if (fileLock.current || lookupLock.current) return;
    recordProductEvent('first_scan');
    applySelection({ ...identity, compUsd: 0, mock: false, honestyLabel: analyzed
      ? 'AI-extracted and collector-reviewed printed identity. Not catalog, grade or cert verification.'
      : 'Collector-entered and reviewed printed identity. Not catalog, grade or cert verification.' });
  };

  const confirmCandidate = (candidate: PhotoCandidate, note: string) => {
    if (fileLock.current || lookupLock.current) return;
    setReviewOpen(false);
    setReviewPhoto(null);
    applySelection(selectionFromCard(candidate.card, note, true));
  };

  const onBarcode = (value: string) => {
    if (fileLock.current || lookupLock.current) return;
    setIdentifier(value);
    setCameraOn(false);
    void runLookup(value, company);
  };

  const runLookup = async (raw: string, requested: IntakeCompany) => {
    if (lookupLock.current || fileLock.current) return;
    lookupLock.current = true;
    setBusy(true);
    setSelection(null);
    setMessage(null);
    setLookupNote(null);
    try {
      const result = await lookupSlabCert(raw, requested);
      setLookupNote(result.honestyLabel);
      if (!result.card) {
        setMessage(result.error);
        return;
      }
      recordProductEvent('first_scan');
      applySelection(
        selectionFromCard(result.card, result.honestyLabel, result.mock, result.certNumber)
      );
    } catch {
      setMessage('Lookup failed. Try again or use manual catalog search.');
    } finally {
      lookupLock.current = false;
      setBusy(false);
    }
  };

  const buildInput = (id: string): { draft: IntakeDraftInput | null; error: string | null } => {
    if (!selection) return { draft: null, error: 'Pick a card first.' };
    const purchasePrice = price.trim() ? Number(price) : Number.NaN;
    const reviewedGrade = grade.trim() || selection.grade;
    const reviewedParallel = parallel.trim() || 'Unknown';
    return parseIntakeDraft({
      id,
      player: selection.player,
      year: selection.year,
      manufacturer: selection.manufacturer,
      set: selection.set,
      parallel: reviewedParallel,
      storageLocation: storageLocation.trim() || undefined,
      cardNumber: selection.cardNumber,
      sport: selection.sport,
      league: selection.league,
      grade: reviewedGrade,
      gradingCompany: selection.gradingCompany,
      certNumber: selection.certNumber,
      purchasePrice,
      purchaseDate,
      compUsd: reviewedGrade === selection.grade && reviewedParallel === selection.parallel ? selection.compUsd : 0,
      honestyLabel: selection.honestyLabel,
      mock: selection.mock,
    });
  };

  const duplicateHolding = (draft: IntakeDraftInput) => {
    const identity = slabIdentity(draft);
    return Boolean(identity && inventory.some(card =>
      card.id !== draft.id && card.status !== 'sold' && slabIdentity(card) === identity
    ));
  };

  const queueDraft = (draft: IntakeDraftInput): boolean => {
    if (duplicateHolding(draft) && !isPublicDemoSession()) {
      setMessage('That grading company and cert are already in your collection.');
      return false;
    }
    const issue = intakeQueueIssue(draft, readIntakeQueue());
    if (issue) {
      setMessage(issue);
      return false;
    }
    const rows = enqueueIntake(draft);
    if (!rows.some(row => row.id === draft.id)) {
      setMessage('Card was not queued. Review the fields and try again.');
      return false;
    }
    setPrice('');
    setStorageLocation('');
    return true;
  };

  const fileOne = async (draft: IntakeDraftInput): Promise<boolean> => {
    // An interrupted prior save may have completed before the queue row was removed.
    if (inventory.some(card => card.id === draft.id)) {
      removeIntake(draft.id);
      return true;
    }
    if (duplicateHolding(draft)) {
      setMessage(`${draft.player} has a cert already in your collection. The row stays queued for review.`);
      return false;
    }
    const localDemo = isBuildDemoMode();
    const card = intakeDraftToCard(draft, { includeDemoComp: localDemo });
    try {
      const saved = await addCard(card);
      if (!saved) {
        setMessage(`${draft.player} was not saved. It stays in the queue so you can retry.`);
        return false;
      }
      recordProductEvent('first_card_added');
      // Only the offline demo needs the seeded fallback book. Never mix it
      // into the cache of a signed-in collector.
      if (localDemo) {
        await new Promise(resolve => {
          setTimeout(resolve, 0);
        });
        persistFiledCard(card, MOCK_CARDS);
      }
      removeIntake(draft.id);
      return true;
    } catch {
      setMessage(`${draft.player} could not be confirmed as saved. It stays queued for review.`);
      return false;
    }
  };

  const withFileLock = async (action: () => Promise<void>) => {
    if (lookupLock.current || fileLock.current || loading) return;
    fileLock.current = true;
    setFiling(true);
    try {
      await action();
    } finally {
      fileLock.current = false;
      setFiling(false);
    }
  };

  const addToCollection = async () => {
    await withFileLock(async () => {
      const built = buildInput(newIntakeId());
      if (!built.draft) {
        setMessage(built.error);
        return;
      }
      if (!queueDraft(built.draft)) return;
      if (isPublicDemoSession()) {
        setMessage(`${built.draft.player} stays in the separate demo queue. The public demo book is read-only.`);
        return;
      }
      if (await fileOne(built.draft)) {
        setMessage(`Added ${built.draft.player} to the collection.`);
      }
    });
  };

  const addToQueue = () => {
    if (lookupLock.current || fileLock.current || loading) return;
    const built = buildInput(newIntakeId());
    if (!built.draft) {
      setMessage(built.error);
      return;
    }
    if (queueDraft(built.draft)) setMessage(`Queued ${built.draft.player}.`);
  };

  const fileQueue = async () => {
    await withFileLock(async () => {
      const rows = readIntakeQueue();
      if (rows.length === 0) return;
      if (isPublicDemoSession()) {
        setMessage('Demo queue stays separate on this device. The public demo book is read-only.');
        return;
      }
      let filed = 0;
      const filedCerts = new Set<string>();
      for (const row of rows) {
        const { queuedAt: _queuedAt, ...draft } = row;
        const reviewed = parseIntakeDraft(draft);
        if (!reviewed.draft) {
          setMessage(`${row.player}: ${reviewed.error} The row stays queued for review.`);
          return;
        }
        const identity = slabIdentity(reviewed.draft);
        if (identity && filedCerts.has(identity)) {
          setMessage(`${row.player} has a duplicate queued cert. The row stays queued for review.`);
          return;
        }
        if (!(await fileOne(reviewed.draft))) return;
        if (identity) filedCerts.add(identity);
        filed += 1;
      }
      setMessage(`Added ${filed} queued card${filed === 1 ? '' : 's'} to the collection.`);
    });
  };

  const exportQueue = () => {
    const csv = buildIntakeManifest(readIntakeQueue());
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `msi-intake-manifest-${todayIsoDate()}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-1 pb-24">
      <header className="space-y-2">
        <h1 className="font-bebas text-5xl leading-none tracking-tight text-white sm:text-6xl">
          Scan <span className="text-brand-lime">& cert</span>
        </h1>
        <p className="text-sm text-slate-300">
          Photograph a card, review printed identity, scan a slab barcode, or look up a PSA, BGS, or SGC cert. Seed catalog results remain labeled as demo.
        </p>
        <p className="text-xs leading-relaxed text-slate-400">{PHOTO_MATCH_DISCLOSURE}</p>
      </header>

      <div role="tablist" aria-label="Intake method" className="grid grid-cols-3 gap-2">
        {(
          [
            ['photo', 'Photo', Camera],
            ['barcode', 'Barcode', QrCode],
            ['cert', 'Cert', ShieldCheck],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={mode === id}
            disabled={busy || filing}
            onClick={() => {
              if (mode !== id) { setSelection(null); setReviewOpen(false); setReviewPhoto(null); }
              setMode(id);
              setCameraOn(false);
            }}
            className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-2 text-xs font-bold ${
              mode === id
                ? 'border-brand-lime bg-brand-lime/10 text-brand-lime'
                : 'border-slate-800 text-slate-300'
            }`}
          >
            <Icon size={16} aria-hidden /> {label}
          </button>
        ))}
      </div>

      {mode === 'photo' && (
        <section
          aria-label="Photo match"
          className="space-y-3 rounded-2xl border border-slate-800 bg-brand-slate p-4"
        >
          <button
            type="button"
            onClick={() => {
              void openCamera();
            }}
            className="inline-flex min-h-[44px] items-center rounded-xl bg-brand-lime px-4 text-sm font-bold text-brand-charcoal"
          >
            Open camera
          </button>
          <button
            type="button"
            onClick={() => onPhoto(DEMO_FRAME, true)}
            className="ml-2 inline-flex min-h-[44px] items-center rounded-xl border border-slate-700 px-4 text-sm font-bold text-white"
          >
            Match a demo frame
          </button>
          <button type="button" onClick={() => { setReviewPhoto(null); setCandidates([]); setCompareIds([]); setSelection(null); setReviewVersion(v => v + 1); setReviewOpen(true); }}
            className="min-h-11 rounded-xl border border-slate-700 px-4 text-sm font-bold text-white">
            Enter printed identity
          </button>
          {allowVision && <label className="block text-xs text-slate-300">
            Choose card photo (JPEG, PNG or WebP)
            <input type="file" accept="image/jpeg,image/png,image/webp" className="block w-full py-2 text-sm" onChange={event => {
              const file = event.target.files?.[0];
              if (!file) return;
              if (file.size > 2_000_000) { setCameraNote('Choose a photo under 2 MB.'); return; }
              const reader = new FileReader();
              reader.onload = () => { if (typeof reader.result === 'string') onPhoto(reader.result); };
              reader.onerror = () => setCameraNote('Could not read the photo.');
              reader.readAsDataURL(file);
            }} />
          </label>}
          {cameraNote && <p className="text-sm text-amber-200">{cameraNote}</p>}
          {cameraOn && CameraFeed && <CameraFeed isActive onCapture={onPhoto} />}
          {candidates.length > 0 && (
            <ul aria-label="Catalog candidates" className="space-y-2">
              {candidates.map(candidate => (
                <li key={candidate.card.id} className="flex flex-col gap-2 rounded-xl border border-slate-800 px-3 py-2 sm:flex-row sm:items-center">
                  <button
                    type="button"
                    onClick={() => confirmCandidate(candidate, matchNote)}
                    className="flex min-h-[44px] flex-1 items-center justify-between text-left"
                  >
                    <span className="text-sm text-white">
                      Confirm {candidate.card.player} · {candidate.card.year} {candidate.card.set}{' '}
                      {candidate.card.parallel} #{candidate.card.cardNumber}
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                      {candidate.matchConfidence}% {candidate.confidenceLabel}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={compareIds.includes(candidate.card.id)}
                    onClick={() => toggleCompare(candidate.card.id)}
                    className="inline-flex min-h-[44px] items-center text-xs font-bold text-slate-300"
                  >
                    Compare
                  </button>
                </li>
              ))}
            </ul>
          )}
          {comparePair.length === 2 && (
            <div role="region" aria-label="Candidate compare" className="grid gap-3 sm:grid-cols-2">
              {comparePair.map(candidate => (
                <div key={candidate.card.id} className="space-y-1 rounded-xl border border-slate-700 p-3">
                  <p className="text-sm font-bold text-white">{candidate.card.player}</p>
                  <p className="text-xs text-slate-300">
                    {candidate.card.year} · {candidate.card.set} · {candidate.card.parallel} · #
                    {candidate.card.cardNumber}
                  </p>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    Match confidence {candidate.matchConfidence}%
                  </p>
                  <button
                    type="button"
                    onClick={() => confirmCandidate(candidate, matchNote)}
                    className="inline-flex min-h-[44px] items-center text-xs font-bold text-brand-lime"
                  >
                    Confirm this candidate
                  </button>
                </div>
              ))}
            </div>
          )}
          <label className="block text-xs font-bold uppercase tracking-widest text-slate-400" htmlFor="catalog-search">
            Manual catalog search
          </label>
          <input
            id="catalog-search"
            value={catalogQuery}
            onChange={event => setCatalogQuery(event.target.value)}
            placeholder="Player, year, set, parallel, or number"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white"
          />
          {catalogQuery.trim().length >= 2 && searchHits.length === 0 && (
            <p className="text-sm text-slate-400">No demo catalog card matches that search.</p>
          )}
          {searchHits.length > 0 && (
            <ul aria-label="Manual search results" className="space-y-2">
              {searchHits.map(candidate => (
                <li key={`search-${candidate.card.id}`}>
                  <button
                    type="button"
                    onClick={() => confirmCandidate(candidate, 'Manual catalog search. Demo data only.')}
                    className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-slate-800 px-3 py-2 text-left"
                  >
                    <span className="text-sm text-white">
                      {candidate.card.player} · {candidate.card.year} {candidate.card.set}{' '}
                      {candidate.card.parallel} #{candidate.card.cardNumber}
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                      {candidate.matchConfidence}% search
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {mode === 'barcode' && (
        <section
          aria-label="Barcode scan"
          className="space-y-3 rounded-2xl border border-slate-800 bg-brand-slate p-4"
        >
          <p className="text-sm text-slate-300">
            {barcodeReady
              ? 'Point the camera at a slab QR or barcode. You can also type the number.'
              : 'Barcode Detector is not available in this browser. Type the slab cert or UPC.'}
          </p>
          {barcodeReady && (
            <button
              type="button"
              onClick={() => {
                void openCamera();
              }}
              className="inline-flex min-h-[44px] items-center rounded-xl bg-brand-lime px-4 text-sm font-bold text-brand-charcoal"
            >
              Scan with camera
            </button>
          )}
          {cameraOn && CameraFeed && (
            <CameraFeed isActive onCapture={() => undefined} onBarcodeDetected={onBarcode} />
          )}
          <label
            className="block text-xs font-bold uppercase tracking-widest text-slate-400"
            htmlFor="barcode-entry"
          >
            Cert or UPC
          </label>
          <input
            id="barcode-entry"
            value={identifier}
            disabled={busy || filing}
            onChange={event => {
              setIdentifier(event.target.value);
              setSelection(null);
            }}
            placeholder="12345678 or a PSA cert URL"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white"
          />
          <button
            type="button"
            disabled={busy || filing}
            onClick={() => {
              void runLookup(identifier, company);
            }}
            className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-700 px-4 text-sm font-bold text-white"
          >
            Look up typed code
          </button>
        </section>
      )}

      {mode === 'cert' && (
        <section
          aria-label="Cert lookup"
          className="space-y-3 rounded-2xl border border-slate-800 bg-brand-slate p-4"
        >
          <label
            className="block text-xs font-bold uppercase tracking-widest text-slate-400"
            htmlFor="cert-company"
          >
            Grading company
          </label>
          <select
            id="cert-company"
            value={company}
            disabled={busy || filing}
            onChange={event => {
              setCompany(event.target.value as IntakeCompany);
              setSelection(null);
            }}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white"
          >
            <option value="PSA">PSA</option>
            <option value="BGS">BGS</option>
            <option value="SGC">SGC</option>
          </select>
          <label
            className="block text-xs font-bold uppercase tracking-widest text-slate-400"
            htmlFor="cert-number"
          >
            Cert number
          </label>
          <input
            id="cert-number"
            value={identifier}
            disabled={busy || filing}
            onChange={event => {
              setIdentifier(event.target.value);
              setSelection(null);
            }}
            placeholder="12345678"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white"
          />
          <button
            type="button"
            disabled={busy || filing}
            onClick={() => {
              void runLookup(identifier, company);
            }}
            className="inline-flex min-h-[44px] items-center rounded-xl bg-brand-lime px-4 text-sm font-bold text-brand-charcoal"
          >
            {busy ? 'Looking up…' : 'Look up cert'}
          </button>
          {lookupNote && <p className="text-sm text-amber-200">{lookupNote}</p>}
        </section>
      )}

      {mode === 'photo' && reviewOpen && (
        <Suspense fallback={<p className="text-sm text-slate-300">Opening identity review…</p>}>
          <IdentityReviewPanel key={reviewVersion} photo={reviewPhoto} allowVision={allowVision} onConfirm={confirmReview} onInvalidate={() => setSelection(null)} />
        </Suspense>
      )}
      {selection && (
        <form
          aria-label="Add scanned card"
          className="space-y-3 rounded-2xl border border-slate-800 bg-brand-slate p-4"
          onSubmit={event => {
            event.preventDefault();
            void addToCollection();
          }}
        >
          <h2 className="text-lg font-bold text-white">{selection.player}</h2>
          <p className="text-sm text-slate-300">
            {selection.year} {selection.manufacturer} {selection.set} {selection.parallel} #
            {selection.cardNumber}
            {selection.certNumber ? ` · cert ${selection.certNumber}` : ''}
          </p>
          <p className="text-xs leading-relaxed text-amber-200">{selection.honestyLabel}</p>
          <label
            className="block text-xs font-bold uppercase tracking-widest text-slate-400"
            htmlFor="intake-parallel"
          >
            Parallel (review against the card)
          </label>
          <input
            id="intake-parallel"
            value={parallel}
            onChange={event => setParallel(event.target.value)}
            maxLength={80}
            placeholder="Base, Silver, Refractor, or Unknown"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white"
          />
          <label
            className="block text-xs font-bold uppercase tracking-widest text-slate-400"
            htmlFor="intake-grade"
          >
            Grade
          </label>
          <input
            id="intake-grade"
            value={grade}
            onChange={event => setGrade(event.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white"
          />
          <label
            className="block text-xs font-bold uppercase tracking-widest text-slate-400"
            htmlFor="intake-price"
          >
            Purchase price
          </label>
          <input
            id="intake-price"
            inputMode="decimal"
            value={price}
            onChange={event => setPrice(event.target.value)}
            placeholder="0.00"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white"
          />
          <label
            className="block text-xs font-bold uppercase tracking-widest text-slate-400"
            htmlFor="intake-date"
          >
            Purchase date
          </label>
          <input
            id="intake-date"
            type="date"
            value={purchaseDate}
            onChange={event => setPurchaseDate(event.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white"
          />
          <label
            className="block text-xs font-bold uppercase tracking-widest text-slate-400"
            htmlFor="intake-location"
          >
            Box / slot (optional)
          </label>
          <input
            id="intake-location"
            value={storageLocation}
            onChange={event => setStorageLocation(event.target.value)}
            maxLength={80}
            placeholder="e.g. Box 3 · Row B · Slot 12"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white"
          />
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="submit"
              disabled={busy || filing || loading}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-brand-lime px-4 text-sm font-bold text-brand-charcoal disabled:opacity-40"
            >
              Add to collection
            </button>
            <button
              type="button"
              onClick={addToQueue}
              disabled={busy || filing || loading}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-slate-700 px-4 text-sm font-bold text-white disabled:opacity-40"
            >
              Add to queue
            </button>
          </div>
        </form>
      )}

      {message && (
        <p role="status" className="text-sm text-slate-200">
          {message}
        </p>
      )}

      <section aria-label="Bulk add queue" className="space-y-3">
        <div className="flex items-end justify-between gap-3">
          <h2 className="text-sm font-black uppercase tracking-widest text-brand-lime">
            Queue · {queue.length} / {INTAKE_QUEUE_LIMIT}
          </h2>
          <button
            type="button"
            onClick={() => {
              void fileQueue();
            }}
            disabled={queue.length === 0 || filing || busy || loading}
            className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-700 px-3 text-xs font-bold text-white disabled:opacity-40"
          >
            Add queued to collection
          </button>
        </div>
        <p className="text-xs text-slate-400">{INTAKE_QUEUE_DISCLOSURE}</p>
        <button
          type="button"
          disabled={queue.length === 0 || filing}
          onClick={exportQueue}
          className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-700 px-3 text-xs font-bold text-white disabled:opacity-40"
        >
          Export queued cards CSV
        </button>
        <p className="text-xs text-slate-400">
          The manifest includes the reviewed variant, slab cert, box / slot, purchase price and match disclosure.
        </p>
        {queue.length === 0 ? (
          <p className="text-sm text-slate-400">Nothing queued.</p>
        ) : (
          <ul className="space-y-2">
            {queue.map(row => (
              <li
                key={row.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 px-3 py-2"
              >
                <div className="min-w-0 space-y-1">
                  <p className="text-sm text-white">
                    {row.player} · {row.grade} · ${row.purchasePrice.toLocaleString()} · {row.purchaseDate}
                  </p>
                  <p className="break-words text-xs text-slate-300">
                    {row.year} {row.manufacturer} {row.set} · {row.parallel ?? 'Unknown parallel'} #{row.cardNumber}
                    {row.gradingCompany && row.grade.toLowerCase() !== 'raw' && row.certNumber ? ` · ${row.gradingCompany} cert ${row.certNumber}` : ''}
                  </p>
                  {row.storageLocation && <p className="break-words text-xs text-slate-300">Box / slot: {row.storageLocation}</p>}
                  <p className="text-xs text-amber-200">{row.honestyLabel}</p>
                </div>
                <button
                  type="button"
                  onClick={() => removeIntake(row.id)}
                  disabled={filing}
                  className="inline-flex min-h-[44px] items-center text-xs font-bold text-slate-300"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        <Link to="/dealer-workbench" className="mr-4 inline-flex min-h-[44px] items-center text-sm font-bold text-brand-lime">Open dealer workbench</Link>
        <Link
          to="/deals"
          className="inline-flex min-h-[44px] items-center text-sm font-bold text-brand-lime"
        >
          Open deals feed
        </Link>
      </section>
    </div>
  );
};

export default ScanIntake;
