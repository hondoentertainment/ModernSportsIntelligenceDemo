import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { DEMO_USER_ID } from '../lib/demoSession';
import {
  GRADING_COMPANIES,
  GRADING_TRACKER_DISCLOSURE,
  GRADE_OUTCOMES,
  SERVICE_LEVELS,
  buildSubmission,
  collectionGradePatch,
  markReturned,
  newGradingId,
  outcomeLadder,
  readGradingSubmissions,
  todayIso,
  writeGradingSubmissions,
  type GradingCompany,
  type GradingSubmission,
  type ServiceLevel,
} from '../lib/grading/submissionTracker';
import { useSupabaseInventory } from '../lib/utils/useSupabaseInventory';

function money(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

function roiLabel(roi: number | null): string {
  if (roi == null) return '—';
  const pct = Math.round(roi * 1000) / 10;
  return `${pct > 0 ? '+' : ''}${pct}%`;
}

const GradingTrackerPage: React.FC = () => {
  const { user, isDemoMode } = useAuth();
  const userId = user?.id || DEMO_USER_ID;
  const { inventory, updateCard, initializeFullInventory, loading } = useSupabaseInventory();
  const demoBook = !user || user.id === DEMO_USER_ID || isDemoMode;
  const logFormRef = useRef<HTMLFormElement>(null);
  const [rows, setRows] = useState<GradingSubmission[]>(() => readGradingSubmissions(userId));
  const [openId, setOpenId] = useState<string | null>(null);
  const [grade, setGrade] = useState<(typeof GRADE_OUTCOMES)[number]>('10');
  const [cert, setCert] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [player, setPlayer] = useState('');
  const [detail, setDetail] = useState('');
  const [company, setCompany] = useState<GradingCompany>('PSA');
  const [level, setLevel] = useState<ServiceLevel>('economy');
  const [declared, setDeclared] = useState('25');
  const [cardId, setCardId] = useState('');

  useEffect(() => {
    setRows(readGradingSubmissions(userId));
  }, [userId]);

  useEffect(() => {
    if (loading || inventory.length > 0 || !demoBook) return;
    void initializeFullInventory({ auto: true });
  }, [loading, inventory.length, demoBook, initializeFullInventory]);

  const ladders = useMemo(
    () =>
      new Map(
        rows.map((row) => [
          row.id,
          outcomeLadder({
            cardId: row.cardId,
            player: row.player,
            company: row.company,
            declaredValue: row.declaredValue,
            feesUsd: row.feesUsd,
          }),
        ]),
      ),
    [rows],
  );

  function persist(next: GradingSubmission[]) {
    setRows(writeGradingSubmissions(userId, next));
  }

  function onLog(event: React.FormEvent) {
    event.preventDefault();
    const declaredValue = Number(declared);
    const linked = inventory.find((card) => card.id === cardId) ?? null;
    const row = buildSubmission({
      id: newGradingId(),
      cardId: linked?.id ?? null,
      player: player || linked?.player || '',
      detail: detail || (linked ? `${linked.year} ${linked.set}` : ''),
      company,
      serviceLevel: level,
      declaredValue,
      submittedOn: todayIso(),
    });
    if (!row) {
      setNote('Enter a player and a declared value above zero.');
      return;
    }
    persist([row, ...rows]);
    setPlayer('');
    setDetail('');
    setDeclared('25');
    setCardId('');
    setNote(`Logged ${row.player} to ${row.company} ${row.serviceLevel}.`);
  }

  async function onReturn(event: React.FormEvent, row: GradingSubmission) {
    event.preventDefault();
    const next = markReturned(rows, row.id, grade, cert, todayIso());
    if (!next) {
      setNote('Pick a demo grade outcome.');
      return;
    }
    const match = row.cardId ? inventory.find((card) => card.id === row.cardId) : undefined;
    if (match) {
      const saved = await updateCard(match.id, collectionGradePatch(row.company, grade, cert));
      if (!saved) {
        setNote(`The book did not take the ${grade} for ${row.player}. The return is still open.`);
        return;
      }
    }
    persist(next);
    setNote(
      match
        ? `Returned ${row.player} at ${grade}. The book grade is updated on this device.`
        : `Returned ${row.player} at ${grade}. This copy is not in the on-device book.`,
    );
    setOpenId(null);
    setCert('');
  }

  return (
    <div className="space-y-6 pb-28 md:pb-0">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">Grading tracker</h1>
          <p className="text-sm text-slate-400">Submissions, fees, turnaround, and a demo ROI ladder.</p>
        </div>
        <p role="status" className="rounded-full bg-amber-500/15 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-amber-200">
          Demo
        </p>
      </div>
      <p className="text-xs text-slate-500">{GRADING_TRACKER_DISCLOSURE}</p>

      <ul className="space-y-4">
        {rows.map((row) => {
          const ladder = ladders.get(row.id);
          const inBook = row.cardId != null && inventory.some((card) => card.id === row.cardId);
          return (
            <li key={row.id} className="rounded-2xl border border-slate-700 bg-slate-900/70 p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-white">{row.player}</h2>
                  <p className="text-xs text-slate-400">{row.detail}</p>
                </div>
                <p className="text-[10px] font-bold uppercase text-emerald-300">{row.status.replace('_', ' ')}</p>
              </div>
              <dl className="grid grid-cols-2 gap-2 text-xs text-slate-300 sm:grid-cols-4">
                <div>
                  <dt className="text-slate-500">Company</dt>
                  <dd>{row.company} {row.serviceLevel}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Declared</dt>
                  <dd>{money(row.declaredValue)}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Fees</dt>
                  <dd>{money(row.feesUsd)}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Expected back</dt>
                  <dd>{row.expectedReturnOn} · {row.expectedDays} days</dd>
                </div>
              </dl>
              {ladder && (
                <div>
                  <p className="text-xs text-slate-400">
                    Anchor {money(ladder.anchorUsd)}
                    {ladder.confidence != null ? ` · confidence ${ladder.confidence} of 5` : ' · declared value, no tape id'}
                  </p>
                  <table className="mt-2 w-full text-left text-xs">
                    <caption className="sr-only">Expected value and ROI by grade outcome for {row.player}</caption>
                    <thead>
                      <tr className="text-slate-500">
                        <th scope="col" className="py-1 font-medium">Grade</th>
                        <th scope="col" className="py-1 font-medium">Expected</th>
                        <th scope="col" className="py-1 font-medium">ROI</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ladder.rows.map((outcome) => (
                        <tr key={outcome.grade} className="border-t border-slate-800">
                          <th scope="row" className="py-1 font-medium text-slate-200">{outcome.grade}</th>
                          <td>{money(outcome.expectedUsd)}</td>
                          <td>{roiLabel(outcome.roi)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {row.status === 'returned' ? (
                <p className="text-sm text-emerald-300">
                  Returned {row.returnedGrade}
                  {row.certNumber ? ` · slab ${row.certNumber}` : ''}
                  {inBook ? ' · book updated when you saved the return.' : ' · not in this book.'}
                </p>
              ) : (
                <div>
                  <button
                    type="button"
                    className="min-h-[44px] rounded-lg border border-slate-600 px-3 text-sm font-bold text-slate-100"
                    aria-expanded={openId === row.id}
                    onClick={() => setOpenId(openId === row.id ? null : row.id)}
                  >
                    Mark {row.player} returned
                  </button>
                  {openId === row.id && (
                    <form aria-label={`Return ${row.player}`} className="mt-3 space-y-2" onSubmit={(event) => void onReturn(event, row)}>
                      <label className="block text-xs font-bold text-slate-300">
                        Returned grade
                        <select
                          value={grade}
                          onChange={(event) => setGrade(event.target.value as (typeof GRADE_OUTCOMES)[number])}
                          className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm"
                        >
                          {GRADE_OUTCOMES.map((outcome) => (
                            <option key={outcome} value={outcome}>{outcome}</option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-xs font-bold text-slate-300">
                        Cert number
                        <input
                          value={cert}
                          onChange={(event) => setCert(event.target.value)}
                          className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm"
                        />
                      </label>
                      <button type="submit" className="min-h-[44px] rounded-lg bg-brand-lime px-4 text-sm font-bold text-slate-950">
                        Save return
                      </button>
                    </form>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <form ref={logFormRef} onSubmit={onLog} aria-label="Log a submission" className="space-y-3 rounded-2xl border border-slate-700 p-4">
        <h2 className="text-sm font-bold text-slate-100">Log a submission</h2>
        <label className="block text-xs font-bold text-slate-300">
          Card in the book
          <select
            value={cardId}
            onChange={(event) => {
              setCardId(event.target.value);
              const card = inventory.find((row) => row.id === event.target.value);
              if (card) {
                setPlayer(card.player);
                setDetail(`${card.year} ${card.set} #${card.cardNumber}`);
              }
            }}
            className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm"
          >
            <option value="">Not linked</option>
            {inventory.slice(0, 40).map((card) => (
              <option key={card.id} value={card.id}>{card.player} · {card.year} {card.set}</option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-bold text-slate-300">
          Player
          <input value={player} onChange={(event) => setPlayer(event.target.value)} className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm" />
        </label>
        <label className="block text-xs font-bold text-slate-300">
          Detail
          <input value={detail} onChange={(event) => setDetail(event.target.value)} className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm" />
        </label>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <label className="text-xs font-bold text-slate-300">
            Company
            <select value={company} onChange={(event) => setCompany(event.target.value as GradingCompany)} className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm">
              {GRADING_COMPANIES.map((name) => <option key={name}>{name}</option>)}
            </select>
          </label>
          <label className="text-xs font-bold text-slate-300">
            Service level
            <select value={level} onChange={(event) => setLevel(event.target.value as ServiceLevel)} className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm">
              {SERVICE_LEVELS.map((name) => <option key={name}>{name}</option>)}
            </select>
          </label>
          <label className="text-xs font-bold text-slate-300">
            Declared value
            <input value={declared} onChange={(event) => setDeclared(event.target.value)} inputMode="decimal" className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm" />
          </label>
        </div>
        <button type="submit" className="min-h-[44px] rounded-lg bg-slate-100 px-4 text-sm font-bold text-slate-950">
          Log submission
        </button>
      </form>
      {note && <p role="status" className="text-sm text-emerald-300">{note}</p>}

      <nav aria-label="Grading actions" className="fixed bottom-16 inset-x-0 z-30 flex border-t border-slate-800 bg-slate-950/95 md:hidden">
        <button
          type="button"
          className="min-h-[44px] flex-1 text-[10px] font-bold uppercase text-slate-300"
          onClick={() => document.getElementById('main-content')?.scrollIntoView({ behavior: 'smooth' })}
        >
          Top
        </button>
        <button type="button" className="min-h-[44px] flex-1 text-[10px] font-bold uppercase text-brand-lime" onClick={() => logFormRef.current?.scrollIntoView({ behavior: 'smooth' })}>
          Log
        </button>
      </nav>
    </div>
  );
};

export default GradingTrackerPage;
