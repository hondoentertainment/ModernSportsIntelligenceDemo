import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CardInventory, TargetWatchlist } from '../../types';
import { DEMO_USER_ID } from '../../lib/demoSession';
import {
  FIELD_COMPANION_DISCLOSURE,
  buildFieldRecap,
  buildLook,
  dealsShoppingList,
  formatFloorUsd,
  parseAskInput,
  quoteCertNumber,
  quotePhotoToken,
  readFloorLooks,
  rememberFloorLook,
  type FloorQuote,
} from '../../lib/shows/fieldCompanion';
import { listResolvedLocalCardShows } from '../../lib/shows/localCardShowCatalog';
import { readOfflineFieldCache, type OfflineFieldCache } from '../../lib/shows/offlineFieldRead';
import { shopLineLabel } from '../../lib/shows/showShoppingList';

type Pane = 'scan' | 'list' | 'recap';

interface FieldCompanionPanelProps {
  inventory: readonly CardInventory[];
  targets: readonly TargetWatchlist[];
  cameraFirst?: boolean;
  userId?: string | null;
}

const FieldCompanionPanel: React.FC<FieldCompanionPanelProps> = ({
  inventory,
  targets,
  cameraFirst = false,
  userId = DEMO_USER_ID,
}) => {
  const cameraRef = useRef<HTMLInputElement>(null);
  const certId = useId();
  const askId = useId();
  const showIdField = useId();
  const shows = useMemo(() => listResolvedLocalCardShows(), []);
  const [showId, setShowId] = useState(shows[0]?.id ?? '');
  const [pane, setPane] = useState<Pane>('scan');
  const [cert, setCert] = useState('');
  const [ask, setAsk] = useState('');
  const [quote, setQuote] = useState<FloorQuote | null>(null);
  const [honesty, setHonesty] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const [looks, setLooks] = useState(() => readFloorLooks(userId));
  const [offline, setOffline] = useState<OfflineFieldCache | null>(null);
  const [offlineReady, setOfflineReady] = useState(false);

  useEffect(() => {
    if (cameraFirst) cameraRef.current?.focus();
  }, [cameraFirst]);

  useEffect(() => {
    let cancelled = false;
    void readOfflineFieldCache().then((cache) => {
      if (cancelled) return;
      setOffline(cache);
      setOfflineReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const show = shows.find((row) => row.id === showId) ?? shows[0] ?? null;
  const shopping = useMemo(
    () => (show ? dealsShoppingList({ show, inventory, targets }) : null),
    [show, inventory, targets],
  );
  const recap = useMemo(() => buildFieldRecap(show?.id ?? '', looks), [show, looks]);

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setError(null);
    setSavedNote(null);
    const raw = await file.text();
    const token = raw.length >= 16 ? raw : `${file.name}:${file.size}:${file.type}:demo-frame`;
    const next = quotePhotoToken(token);
    setQuote(next);
    setHonesty(next?.matchLabel ?? 'No demo catalog match for that frame.');
    if (!next) setError('No demo catalog match. Try the cert field.');
  }

  async function onCert(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setSavedNote(null);
    try {
      const { result, quote: next } = await quoteCertNumber(cert);
      setHonesty(result.honestyLabel);
      setQuote(next);
      if (!next) setError(result.card ? 'No demo mark.' : result.error || 'No demo cert match.');
    } finally {
      setBusy(false);
    }
  }

  function onSave() {
    if (!quote || !show) return;
    const look = buildLook({
      showId: show.id,
      quote,
      askingUsd: parseAskInput(ask),
      savedAt: new Date().toISOString(),
    });
    const next = rememberFloorLook(userId, look);
    setLooks(next);
    setSavedNote(`Saved ${quote.player} to the recap.`);
    setPane('recap');
  }

  const tabs: { id: Pane; label: string }[] = [
    { id: 'scan', label: 'Scan' },
    { id: 'list', label: 'List' },
    { id: 'recap', label: 'Recap' },
  ];

  return (
    <section className="rounded-2xl border border-emerald-500/40 bg-slate-900/80 p-4" aria-label="Floor companion">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-100">Floor companion</h2>
          <p className="text-xs text-slate-400">Scan or cert, then the offer ladder.</p>
        </div>
        <p role="status" className="rounded-full bg-amber-500/15 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-amber-200">
          Demo
        </p>
      </div>

      <div role="tablist" aria-label="Show floor" className="fixed bottom-16 inset-x-0 z-30 flex border-t border-slate-800 bg-slate-950/95 md:static md:mb-4 md:rounded-xl md:border">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={pane === tab.id}
            className={`min-h-[44px] flex-1 text-xs font-bold uppercase tracking-wide ${
              pane === tab.id ? 'text-brand-lime' : 'text-slate-400'
            }`}
            onClick={() => setPane(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {pane === 'scan' && (
        <div role="tabpanel" className="space-y-4">
          <label
            htmlFor="floor-camera"
            className="flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl bg-brand-lime px-4 text-sm font-bold text-slate-950"
          >
            Photograph the card
            <input
              ref={cameraRef}
              id="floor-camera"
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                void onPhoto(file);
                event.target.value = '';
              }}
            />
          </label>
          <p className="text-[11px] text-slate-500">On a phone this opens the camera. The frame stays on this device.</p>

          <form onSubmit={onCert} aria-label="Cert lookup" className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor={certId} className="flex-1 text-xs font-bold text-slate-300">
              Cert number
              <input
                id={certId}
                value={cert}
                onChange={(event) => setCert(event.target.value)}
                inputMode="numeric"
                autoComplete="off"
                placeholder="12345678"
                className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100"
              />
            </label>
            <button
              type="submit"
              disabled={busy || cert.trim().length === 0}
              className="min-h-[44px] rounded-lg border border-slate-600 px-4 text-sm font-bold text-slate-100 disabled:opacity-50 sm:self-end"
            >
              {busy ? 'Looking up…' : 'Look up cert'}
            </button>
          </form>

          {honesty && <p className="text-xs text-amber-200">{honesty}</p>}
          {error && <p role="alert" className="text-xs text-red-300">{error}</p>}

          {quote && (
            <div className="space-y-3 rounded-xl border border-slate-700 p-3">
              <div>
                <p className="text-base font-bold text-white">{quote.player}</p>
                <p className="text-xs text-slate-400">{quote.detail} · {quote.gradeLabel}</p>
              </div>
              <p className="text-sm text-slate-200">
                Mark {formatFloorUsd(quote.value)} · Confidence {quote.confidence} of 5
                <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-amber-200">{quote.badgeLabel}</span>
              </p>
              {quote.ladder ? (
                <dl className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-slate-950 p-2">
                    <dt className="text-[10px] uppercase text-slate-500">Open</dt>
                    <dd className="text-sm font-bold text-slate-100">{formatFloorUsd(quote.ladder.open)}</dd>
                  </div>
                  <div className="rounded-lg bg-slate-950 p-2">
                    <dt className="text-[10px] uppercase text-slate-500">Target</dt>
                    <dd className="text-sm font-bold text-brand-lime">{formatFloorUsd(quote.ladder.target)}</dd>
                  </div>
                  <div className="rounded-lg bg-slate-950 p-2">
                    <dt className="text-[10px] uppercase text-slate-500">Walk-away</dt>
                    <dd className="text-sm font-bold text-amber-200">{formatFloorUsd(quote.ladder.walkAway)}</dd>
                  </div>
                </dl>
              ) : (
                <p className="text-xs text-slate-400">No demo mark for this card.</p>
              )}
              <p className="text-[11px] text-slate-500">{quote.disclosure}</p>
              <label htmlFor={showIdField} className="block text-xs font-bold text-slate-300">
                Show
                <select
                  id={showIdField}
                  value={show?.id ?? ''}
                  onChange={(event) => setShowId(event.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100"
                >
                  {shows.map((row) => (
                    <option key={row.id} value={row.id}>{row.name}</option>
                  ))}
                </select>
              </label>
              <label htmlFor={askId} className="block text-xs font-bold text-slate-300">
                Table ask
                <input
                  id={askId}
                  value={ask}
                  onChange={(event) => setAsk(event.target.value)}
                  inputMode="decimal"
                  placeholder="Optional"
                  className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100"
                />
              </label>
              <button
                type="button"
                onClick={onSave}
                className="min-h-[44px] w-full rounded-lg bg-slate-100 text-sm font-bold text-slate-950"
              >
                Save to recap
              </button>
              {savedNote && <p role="status" className="text-xs text-emerald-300">{savedNote}</p>}
            </div>
          )}
          <p className="text-[11px] text-slate-500">{FIELD_COMPANION_DISCLOSURE}</p>
        </div>
      )}

      {pane === 'list' && (
        <div role="tabpanel" className="space-y-4">
          <h3 className="text-sm font-bold text-slate-100">Deals shopping list</h3>
          {shopping?.disclosure && <p className="text-[11px] text-slate-500">{shopping.disclosure}</p>}
          {shopping && shopping.buys.length > 0 ? (
            <ul className="space-y-2">
              {shopping.buys.slice(0, 8).map((line) => (
                <li key={line.id} className="rounded-lg border border-slate-700 px-3 py-2">
                  <p className="text-sm font-bold text-white">{line.player}</p>
                  <p className="text-xs text-slate-400">{shopLineLabel(line.kind)} · {line.detail}</p>
                  <p className="text-xs text-emerald-300">Target buy {formatFloorUsd(line.targetBuyUsd)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-400">{shopping?.emptyReason ?? 'Pick a show to build the list.'}</p>
          )}

          <h3 className="text-sm font-bold text-slate-100">Offline copy</h3>
          {!offlineReady && <p className="text-xs text-slate-500">Checking the saved copy…</p>}
          {offlineReady && !offline && (
            <p className="text-xs text-slate-400">
              Offline copy is not on this device yet. Open this page once online so the app can save the show list and collection snapshot.
            </p>
          )}
          {offline && (
            <div className="space-y-2">
              <p className="text-[11px] text-slate-500">{offline.disclosure}</p>
              <ul className="space-y-1">
                {offline.shows.map((row) => (
                  <li key={row.id} className="text-sm text-slate-200">{row.name} · {row.city}, {row.state}</li>
                ))}
              </ul>
              <ul className="space-y-1">
                {offline.collection.map((row) => (
                  <li key={row.id} className="text-xs text-slate-400">{row.player} · {row.grade}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {pane === 'recap' && (
        <div role="tabpanel" className="space-y-3">
          <h3 className="text-sm font-bold text-slate-100">End of show</h3>
          <p className="text-xs text-slate-400">{show?.name ?? 'No show selected'}</p>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-lg bg-slate-950 p-3">
              <dt className="text-[10px] uppercase text-slate-500">Cards priced</dt>
              <dd className="text-xl font-bold text-white">{recap.looks}</dd>
            </div>
            <div className="rounded-lg bg-slate-950 p-3">
              <dt className="text-[10px] uppercase text-slate-500">Asks logged</dt>
              <dd className="text-xl font-bold text-white">{recap.priced}</dd>
            </div>
            <div className="rounded-lg bg-slate-950 p-3">
              <dt className="text-[10px] uppercase text-slate-500">At or under target</dt>
              <dd className="text-xl font-bold text-emerald-300">{recap.underTarget}</dd>
            </div>
            <div className="rounded-lg bg-slate-950 p-3">
              <dt className="text-[10px] uppercase text-slate-500">Over walk-away</dt>
              <dd className="text-xl font-bold text-amber-200">{recap.overWalk}</dd>
            </div>
          </dl>
          <p className="text-xs text-slate-400">
            Asks {formatFloorUsd(recap.askTotalUsd)} · walk-aways {formatFloorUsd(recap.walkTotalUsd)}
          </p>
          {looks.filter((row) => row.showId === show?.id).length === 0 ? (
            <p className="text-sm text-slate-400">Nothing saved for this show yet.</p>
          ) : (
            <ul className="space-y-2">
              {looks.filter((row) => row.showId === show?.id).map((row) => (
                <li key={row.id} className="rounded-lg border border-slate-700 px-3 py-2">
                  <p className="text-sm font-bold text-white">{row.player}</p>
                  <p className="text-xs text-slate-400">
                    {row.detail} · confidence {row.confidence} of 5
                    {row.seat ? ` · ${row.seat}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[11px] text-slate-500">{recap.disclosure}</p>
        </div>
      )}
    </section>
  );
};

export default FieldCompanionPanel;
