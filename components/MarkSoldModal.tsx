import React, { useId, useState } from 'react';
import type { CardInventory } from '../types';
import { allInCost } from '../lib/collector/showExit';
import { localDay } from '../lib/pricing/collectorComps';
import { useFocusTrap } from '../lib/utils/useFocusTrap';

interface Props {
  cards: CardInventory[];
  onClose: () => void;
  /** Resolves false when a save was refused, for example in the read-only demo. */
  onSave: (cardId: string, patch: Partial<CardInventory>) => Promise<boolean>;
  onDone: (count: number) => void;
}

const FIELD = 'min-h-11 w-full rounded-lg border border-slate-700 bg-brand-charcoal px-3 text-sm text-white scheme-dark';

/** Records what each selected card really sold for, and moves it out of the active book. */
const MarkSoldModal: React.FC<Props> = ({ cards, onClose, onSave, onDone }) => {
  const id = useId();
  const trapRef = useFocusTrap<HTMLDivElement>(true);
  // The list is fixed when the dialog opens: a saved card leaves the selection below it.
  const [rows] = useState(cards);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [fees, setFees] = useState<Record<string, string>>({});
  const [day, setDay] = useState(localDay());
  const [saved, setSaved] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setSaving(true);
    const done = [...saved];
    for (const card of rows) {
      if (done.includes(card.id)) continue;
      const salePrice = Number(prices[card.id]);
      const cost = allInCost(card);
      const net = salePrice - Number(fees[card.id] || 0);
      const ok = await onSave(card.id, {
        status: 'sold',
        salePrice,
        saleDate: day,
        ...(cost == null ? {} : { realizedGainLoss: Math.round((net - cost) * 100) / 100 }),
      });
      if (!ok) {
        setSaved(done);
        setSaving(false);
        setError(`${card.player} was not saved.`);
        return;
      }
      done.push(card.id);
    }
    setSaving(false);
    onDone(done.length);
  };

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
      <div ref={trapRef} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-slate-800 bg-brand-slate p-6 shadow-2xl">
        <h2 id={`${id}-title`} className="text-xl font-semibold text-white">Mark as sold</h2>
        <p className="mt-1 text-xs text-brand-muted">Sold cards move to the Sold Vault tab, with your gain or loss worked out from what you paid.</p>
        <form onSubmit={submit} className="mt-5 space-y-4">
          <label className="block text-xs text-slate-300">
            Sale date
            <input type="date" required max={localDay()} value={day} onChange={(event) => setDay(event.target.value)} className={`mt-1 ${FIELD}`} />
          </label>
          {rows.map((card) => (
            <fieldset key={card.id} disabled={saved.includes(card.id)} className="rounded-xl border border-slate-800 p-4">
              <legend className="px-1 text-sm font-semibold text-white">{card.player}, {card.year} {card.set}</legend>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs text-slate-300">
                  Sale price ($)
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    step="0.01"
                    required
                    value={prices[card.id] ?? ''}
                    onChange={(event) => setPrices((previous) => ({ ...previous, [card.id]: event.target.value }))}
                    className={`mt-1 ${FIELD}`}
                  />
                </label>
                <label className="text-xs text-slate-300">
                  Fees and postage ($)
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={fees[card.id] ?? ''}
                    onChange={(event) => setFees((previous) => ({ ...previous, [card.id]: event.target.value }))}
                    className={`mt-1 ${FIELD}`}
                  />
                </label>
              </div>
            </fieldset>
          ))}
          <p role="alert" className="text-sm text-rose-300 empty:hidden">{error}</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="min-h-11 rounded-lg border border-slate-700 px-4 text-sm text-white">Cancel</button>
            <button type="submit" disabled={saving} className="min-h-11 rounded-lg bg-brand-lime px-4 text-sm font-semibold text-brand-charcoal disabled:opacity-60">
              {saving ? 'Saving…' : 'Save sale'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default MarkSoldModal;
