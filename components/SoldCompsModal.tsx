import React, { useId, useMemo, useState } from 'react';
import { Receipt, Trash2, X } from 'lucide-react';
import type { CardInventory, MarketComp } from '../types';
import { useFocusTrap } from '../lib/utils/useFocusTrap';
import { COMPS_USED_COLLECTOR, selectPreferredValuation } from '../lib/pricing/compConsensus';
import {
  MAX_COLLECTOR_COMPS,
  buildCollectorComp,
  collectorCompsFor,
  collectorCompsPatch,
  compKey,
  compVenue,
  localDay,
  parseCollectorComps,
  type CollectorCompDraft,
} from '../lib/pricing/collectorComps';

interface SoldCompsModalProps {
  card: CardInventory;
  onClose: () => void;
  /** Resolves false when the save was refused, for example in the read-only demo. */
  onSave: (_patch: Partial<CardInventory>) => Promise<boolean>;
}

const FIELD =
  'w-full rounded-xl border border-slate-800 bg-brand-charcoal/50 px-3 py-2 text-sm text-white placeholder:text-slate-600 scheme-dark focus:border-cyan-300 focus:outline-hidden';
const LABEL = 'mb-1 block text-[10px] font-black uppercase tracking-widest text-brand-muted';

function money(value: number): string {
  const digits = Number.isInteger(value) ? 0 : 2;
  return `$${value.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

function gradeOf(card: CardInventory): string {
  return card.isGraded ? `${card.gradingCompany ?? ''} ${card.grade ?? ''}`.trim() : 'Raw';
}

const SoldCompsModal: React.FC<SoldCompsModalProps> = ({ card, onClose, onSave }) => {
  const trapRef = useFocusTrap<HTMLDivElement>(true);
  const id = useId();
  const [saved] = useState(() => collectorCompsFor(card));
  const [comps, setComps] = useState<MarketComp[]>(saved);
  const grade = gradeOf(card);
  const [draft, setDraft] = useState<CollectorCompDraft>({ price: '', soldAt: '', venue: 'eBay', condition: grade });
  const [pasted, setPasted] = useState('');
  const [error, setError] = useState('');
  const [notes, setNotes] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const preferred = useMemo(() => selectPreferredValuation({ salesData: comps }), [comps]);
  const sorted = useMemo(() => [...comps].sort((a, b) => b.soldAt.localeCompare(a.soldAt)), [comps]);
  const otherGrade = comps.filter(
    (comp) => comp.condition && comp.condition.toLowerCase() !== grade.toLowerCase(),
  ).length;
  const changed = comps !== saved;
  const replacesOther = saved.length === 0 && (card.salesData?.length ?? 0) > 0;

  function setField(key: keyof CollectorCompDraft, value: string) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  function addOne(event: React.FormEvent) {
    event.preventDefault();
    setNotes([]);
    const built = buildCollectorComp(card, draft);
    if (!built.ok) {
      setError(built.error);
      return;
    }
    if (comps.some((comp) => compKey(comp) === compKey(built.comp))) {
      setError('That sale is already on the list.');
      return;
    }
    if (comps.length >= MAX_COLLECTOR_COMPS) {
      setError(`A card holds up to ${MAX_COLLECTOR_COMPS} sales.`);
      return;
    }
    setError('');
    setComps([...comps, built.comp]);
    setDraft((prev) => ({ ...prev, price: '', soldAt: '' }));
  }

  function addPasted() {
    setError('');
    const result = parseCollectorComps(card, pasted, { existing: comps, defaultCondition: grade });
    const room = MAX_COLLECTOR_COMPS - comps.length;
    const added = result.comps.slice(0, room);
    const next = [`Added ${added.length} ${added.length === 1 ? 'sale' : 'sales'}.`];
    if (result.duplicates > 0) next.push(`Skipped ${result.duplicates} already on the list.`);
    if (result.comps.length > room) next.push(`A card holds up to ${MAX_COLLECTOR_COMPS} sales, so the rest were left out.`);
    setNotes([...next, ...result.errors.slice(0, 5)]);
    if (result.errors.length > 5) setNotes((prev) => [...prev, `${result.errors.length - 5} more rows had errors.`]);
    if (added.length > 0) setComps([...comps, ...added]);
    if (result.errors.length === 0) setPasted('');
  }

  async function save() {
    setSaving(true);
    const ok = await onSave(collectorCompsPatch(comps));
    setSaving(false);
    if (ok) onClose();
    else setError('These sales were not saved.');
  }

  return (
    <div
      className="fixed inset-0 z-100 flex items-center justify-center bg-brand-charcoal/80 p-4 backdrop-blur-xl"
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-title`}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
    >
      <div
        ref={trapRef}
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-800 bg-brand-slate shadow-2xl"
      >
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 bg-brand-charcoal/30 p-6">
          <div className="flex items-center gap-4">
            <div className="rounded-2xl bg-cyan-500/10 p-3 text-cyan-300">
              <Receipt size={22} aria-hidden />
            </div>
            <div>
              <h2 id={`${id}-title`} className="font-bebas text-3xl leading-tight tracking-widest text-white">
                Your sold comps
              </h2>
              <p className="text-xs text-brand-muted">
                {card.player}, {card.year} {card.set}, {grade}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-xl p-2 text-brand-muted transition-colors hover:bg-slate-800 hover:text-white"
          >
            <X size={22} />
          </button>
        </div>

        <div className="space-y-6 overflow-y-auto p-6">
          <div role="status" className="rounded-2xl border border-slate-800 bg-brand-charcoal/30 p-4">
            {comps.length === 0 ? (
              <p className="text-sm text-slate-300">
                Add sales you looked up, such as eBay sold listings. Three or more, with one in the last 90 days, set a
                firm mark.
              </p>
            ) : (
              <>
                <p className="text-sm font-semibold text-white">
                  Median {money(preferred.value)} from {comps.length} {comps.length === 1 ? 'sale' : 'sales'}
                </p>
                <p className="mt-1 text-xs text-slate-400">{preferred.rationale}</p>
                {otherGrade > 0 && (
                  <p className="mt-1 text-xs text-amber-300">
                    {otherGrade} {otherGrade === 1 ? 'sale has' : 'sales have'} a different grade from this card ({grade})
                    and still {otherGrade === 1 ? 'counts' : 'count'} toward the median.
                  </p>
                )}
              </>
            )}
          </div>

          <form onSubmit={addOne} noValidate className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label htmlFor={`${id}-date`} className={LABEL}>Sale date</label>
              <input
                id={`${id}-date`}
                type="date"
                max={localDay()}
                value={draft.soldAt}
                onChange={(event) => setField('soldAt', event.target.value)}
                className={FIELD}
              />
            </div>
            <div>
              <label htmlFor={`${id}-price`} className={LABEL}>Price, USD</label>
              <input
                id={`${id}-price`}
                inputMode="decimal"
                placeholder="125.00"
                value={draft.price}
                onChange={(event) => setField('price', event.target.value)}
                className={FIELD}
              />
            </div>
            <div>
              <label htmlFor={`${id}-venue`} className={LABEL}>Sold on</label>
              <input
                id={`${id}-venue`}
                value={draft.venue}
                onChange={(event) => setField('venue', event.target.value)}
                className={FIELD}
              />
            </div>
            <div>
              <label htmlFor={`${id}-grade`} className={LABEL}>Grade</label>
              <input
                id={`${id}-grade`}
                value={draft.condition}
                onChange={(event) => setField('condition', event.target.value)}
                className={FIELD}
              />
            </div>
            <button
              type="submit"
              className="col-span-2 rounded-xl border border-cyan-400/40 px-4 py-2 text-xs font-black uppercase tracking-widest text-cyan-300 hover:border-cyan-300 sm:col-span-4"
            >
              Add sale
            </button>
          </form>

          {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}

          <details className="rounded-2xl border border-slate-800 p-4">
            <summary className="cursor-pointer text-sm font-semibold text-slate-200">Paste several sales</summary>
            <label htmlFor={`${id}-paste`} className="mt-3 block text-xs text-slate-400">
              One sale per line: date, price, sold on, grade. Rows copied from a spreadsheet work too.
            </label>
            <textarea
              id={`${id}-paste`}
              rows={4}
              value={pasted}
              onChange={(event) => setPasted(event.target.value)}
              placeholder={'2026-12-01, 125.00, eBay, PSA 10'}
              className={`${FIELD} mt-2 font-mono`}
            />
            {notes.length > 0 && (
              <ul role="status" className="mt-2 space-y-1 text-sm text-slate-300">
                {notes.map((note) => <li key={note}>{note}</li>)}
              </ul>
            )}
            <button
              type="button"
              onClick={addPasted}
              disabled={!pasted.trim()}
              className="mt-2 rounded-xl border border-slate-700 px-4 py-2 text-xs font-black uppercase tracking-widest text-slate-200 hover:border-slate-500 disabled:opacity-40"
            >
              Add pasted sales
            </button>
          </details>

          {sorted.length > 0 && (
            <ul aria-label="Sales on this card" className="divide-y divide-slate-800 rounded-2xl border border-slate-800">
              {sorted.map((comp) => (
                <li key={compKey(comp)} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <span className="min-w-0 text-slate-300">
                    {[comp.soldAt, compVenue(comp), comp.condition].filter(Boolean).join(' · ')}
                  </span>
                  <span className="flex shrink-0 items-center gap-3">
                    <span className="font-mono font-bold text-white">{money(comp.price)}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${comp.soldAt} sale at ${money(comp.price)}`}
                      onClick={() => setComps(comps.filter((row) => row !== comp))}
                      className="rounded-lg p-1.5 text-brand-muted hover:bg-slate-800 hover:text-rose-300"
                    >
                      <Trash2 size={14} />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}

          <p className="text-xs leading-relaxed text-slate-500">
            {COMPS_USED_COLLECTOR}
            {replacesOther ? ' Saving replaces the sample or AI sales now on this card.' : ''}
          </p>
        </div>

        <div className="flex justify-end gap-3 border-t border-slate-800 p-6">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-5 py-2.5 text-xs font-black uppercase tracking-widest text-brand-muted hover:text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={!changed || saving}
            className="rounded-xl bg-brand-lime px-5 py-2.5 text-xs font-black uppercase tracking-widest text-brand-charcoal disabled:opacity-40"
          >
            {saving ? 'Saving' : 'Save sales'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default SoldCompsModal;
