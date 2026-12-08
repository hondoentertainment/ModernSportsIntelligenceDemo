import React, { useMemo, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { Camera, QrCode, ShieldCheck } from 'lucide-react';
import { MOCK_CARDS } from '../constants';
import { isPublicDemoSession } from '../lib/demoSession';
import { recordProductEvent } from '../lib/growth/productEvents';
import { store } from '../lib/dal/syncStore';
import { lookupSlabCert, type IntakeCompany } from '../lib/intake/certIntake';
import {
  INTAKE_QUEUE_DISCLOSURE,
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
  const { addCard } = useSupabaseInventory();
  const [mode, setMode] = useState<Mode>('photo');
  const [CameraFeed, setCameraFeed] = useState<React.ComponentType<CameraProps> | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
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
  const [price, setPrice] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayIsoDate());
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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

  const onPhoto = (dataUrl: string) => {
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

  const confirmCandidate = (candidate: PhotoCandidate, note: string) => {
    applySelection(selectionFromCard(candidate.card, note, true));
  };

  const onBarcode = (value: string) => {
    setIdentifier(value);
    setCameraOn(false);
    void runLookup(value, company);
  };

  const runLookup = async (raw: string, requested: IntakeCompany) => {
    setBusy(true);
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
    } finally {
      setBusy(false);
    }
  };

  const buildInput = (id: string): { draft: IntakeDraftInput | null; error: string | null } => {
    if (!selection) return { draft: null, error: 'Pick a card first.' };
    const purchasePrice = Number(price);
    return parseIntakeDraft({
      id,
      player: selection.player,
      year: selection.year,
      manufacturer: selection.manufacturer,
      set: selection.set,
      cardNumber: selection.cardNumber,
      sport: selection.sport,
      league: selection.league,
      grade: grade.trim() || selection.grade,
      gradingCompany: selection.gradingCompany,
      certNumber: selection.certNumber,
      purchasePrice,
      purchaseDate,
      compUsd: selection.compUsd,
      honestyLabel: selection.honestyLabel,
      mock: selection.mock,
    });
  };

  const fileOne = async (draft: IntakeDraftInput) => {
    if (isPublicDemoSession()) {
      setMessage(
        `${draft.player} stays in the queue. The public demo book is read-only until you sign up.`
      );
      return;
    }
    const card = intakeDraftToCard(draft);
    const saved = await addCard(card);
    if (!saved) {
      setMessage(`${draft.player} was not saved. It stays in the queue so you can retry.`);
      return;
    }
    recordProductEvent('first_card_added');
    await new Promise(resolve => {
      setTimeout(resolve, 0);
    });
    persistFiledCard(card, MOCK_CARDS);
    removeIntake(draft.id);
    setMessage(`Added ${draft.player} to the collection.`);
  };

  const addToCollection = async () => {
    const built = buildInput(newIntakeId());
    if (!built.draft) {
      setMessage(built.error);
      return;
    }
    enqueueIntake(built.draft);
    await fileOne(built.draft);
  };

  const addToQueue = () => {
    const built = buildInput(newIntakeId());
    if (!built.draft) {
      setMessage(built.error);
      return;
    }
    enqueueIntake(built.draft);
    setMessage(`Queued ${built.draft.player}.`);
  };

  const fileQueue = async () => {
    const rows = readIntakeQueue();
    if (rows.length === 0) return;
    if (isPublicDemoSession()) {
      setMessage(
        'Queue stays on this device. The public demo book is read-only until you sign up.'
      );
      return;
    }
    let filed = 0;
    for (const row of rows) {
      const card = intakeDraftToCard(row);
      const saved = await addCard(card);
      if (!saved) {
        setMessage(`${row.player} was not saved. It stays in the queue so you can retry.`);
        return;
      }
      recordProductEvent('first_card_added');
      await new Promise(resolve => {
        setTimeout(resolve, 0);
      });
      persistFiledCard(card, MOCK_CARDS);
      removeIntake(row.id);
      filed += 1;
    }
    setMessage(`Added ${filed} queued card${filed === 1 ? '' : 's'} to the collection.`);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-1 pb-24">
      <header className="space-y-2">
        <h1 className="font-bebas text-5xl leading-none tracking-tight text-white sm:text-6xl">
          Scan <span className="text-brand-lime">& cert</span>
        </h1>
        <p className="text-sm text-slate-300">
          Photograph a card, scan a slab barcode, or look up a PSA, BGS, or SGC cert. Matches and
          certs on this page are seeded demo data.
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
            onClick={() => {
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
            onClick={() => onPhoto(DEMO_FRAME)}
            className="ml-2 inline-flex min-h-[44px] items-center rounded-xl border border-slate-700 px-4 text-sm font-bold text-white"
          >
            Match a demo frame
          </button>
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
            onChange={event => setIdentifier(event.target.value)}
            placeholder="12345678 or a PSA cert URL"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white"
          />
          <button
            type="button"
            disabled={busy}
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
            onChange={event => setCompany(event.target.value as IntakeCompany)}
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
            onChange={event => setIdentifier(event.target.value)}
            placeholder="12345678"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-sm text-white"
          />
          <button
            type="button"
            disabled={busy}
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
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="submit"
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-brand-lime px-4 text-sm font-bold text-brand-charcoal"
            >
              Add to collection
            </button>
            <button
              type="button"
              onClick={addToQueue}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-slate-700 px-4 text-sm font-bold text-white"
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
            Queue · {queue.length}
          </h2>
          <button
            type="button"
            onClick={() => {
              void fileQueue();
            }}
            disabled={queue.length === 0}
            className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-700 px-3 text-xs font-bold text-white disabled:opacity-40"
          >
            Add queued to collection
          </button>
        </div>
        <p className="text-xs text-slate-400">{INTAKE_QUEUE_DISCLOSURE}</p>
        {queue.length === 0 ? (
          <p className="text-sm text-slate-400">Nothing queued.</p>
        ) : (
          <ul className="space-y-2">
            {queue.map(row => (
              <li
                key={row.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 px-3 py-2"
              >
                <span className="text-sm text-white">
                  {row.player} · {row.grade} · ${row.purchasePrice.toLocaleString()}
                </span>
                <button
                  type="button"
                  onClick={() => removeIntake(row.id)}
                  className="inline-flex min-h-[44px] items-center text-xs font-bold text-slate-300"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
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
