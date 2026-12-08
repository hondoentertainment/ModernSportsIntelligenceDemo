import React, { useState } from 'react';
import type { CardInventory } from '../types';
import { recordProductEvent } from '../lib/growth/productEvents';
import {
  CSV_DISCLOSURE,
  CSV_MAP_FIELDS,
  CSV_SOURCE_LABEL,
  DEMO_MOVERS_CSV,
  applyCollectionCsv,
  exportCollectionCsv,
  previewCollectionCsv,
  type CsvColumnMapping,
  type CsvImportPreview,
  type CsvMapField,
} from '../lib/collection/collectionCsv';

interface Props {
  inventory: CardInventory[];
  onApply?: (cards: CardInventory[]) => void;
}

const FIELD_LABEL: Record<CsvMapField, string> = {
  player: 'Player',
  year: 'Year',
  set: 'Set',
  cardNumber: 'Card number',
  purchasePrice: 'Purchase price',
  purchaseDate: 'Purchase date',
};

const CollectionCsvPanel: React.FC<Props> = ({ inventory, onApply }) => {
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [preview, setPreview] = useState<CsvImportPreview | null>(null);

  const download = () => {
    const blob = new Blob([exportCollectionCsv(inventory)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'msi-collection.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const showApplied = (added: number, updated: number, skipped: number) => {
    if (added > 0) recordProductEvent('first_card_added');
    const skippedNote = skipped ? `, ${skipped} skipped` : '';
    setMessage(`Applied ${added + updated} rows (${added} new, ${updated} updated${skippedNote}).`);
  };

  const applyText = (text: string, mapping?: CsvColumnMapping) => {
    const result = applyCollectionCsv(inventory, text, mapping);
    if (result.error) {
      setError(result.error);
      setMessage(null);
      return;
    }
    onApply?.(result.inventory);
    setError(null);
    setDraft(null);
    setPreview(null);
    showApplied(result.added, result.updated, result.skipped);
  };

  const onFile = async (file: File | undefined) => {
    setMessage(null);
    setError(null);
    setPreview(null);
    setDraft(null);
    if (!file) return;
    if (file.size > 80_000) {
      setError('CSV is too large for this demo.');
      return;
    }
    const text = await file.text();
    const next = previewCollectionCsv(inventory, text);
    setDraft(text);
    setPreview(next);
    if (next.error) setError(next.error);
  };

  const changeMapping = (field: CsvMapField, header: string) => {
    if (!draft || !preview) return;
    const mapping: CsvColumnMapping = { ...preview.mapping, [field]: header || null };
    const next = previewCollectionCsv(inventory, draft, mapping);
    setPreview(next);
    setError(next.error);
  };

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-950/40 p-4" aria-label="Collection CSV">
      <h2 className="text-sm font-black uppercase tracking-widest text-white">Collection CSV</h2>
      <p className="mt-2 text-xs leading-relaxed text-slate-400">{CSV_DISCLOSURE}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={download} className="min-h-[44px] rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold text-slate-100">
          Export collection CSV
        </button>
        {onApply ? (
          <button
            type="button"
            onClick={() => {
              const result = applyCollectionCsv(inventory, DEMO_MOVERS_CSV);
              if (result.error) {
                setError(result.error);
                setMessage(null);
                return;
              }
              onApply(result.inventory);
              setError(null);
              setDraft(null);
              setPreview(null);
              setMessage(`Imported the demo CSV (${result.added} new, ${result.updated} updated). Realized P/L is included when a sale is present.`);
              if (result.added > 0) recordProductEvent('first_card_added');
            }}
            className="min-h-[44px] rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold text-slate-100"
          >
            Import demo CSV
          </button>
        ) : null}
        {onApply ? (
          <label className="inline-flex min-h-[44px] cursor-pointer items-center rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold text-slate-100">
            Import collection CSV
            <input
              type="file"
              accept=".csv,text/csv"
              aria-label="Import collection CSV"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                void onFile(file);
              }}
            />
          </label>
        ) : (
          <p className="text-xs text-slate-500">Import stays on the demo book in this browser.</p>
        )}
      </div>
      {preview && preview.headers.length > 0 && (
        <div className="mt-4 space-y-3">
          <p className="text-xs font-bold uppercase tracking-widest text-brand-lime">{CSV_SOURCE_LABEL[preview.source]}</p>
          <fieldset className="grid gap-2 sm:grid-cols-2">
            <legend className="text-xs font-bold text-slate-200">Column mapping</legend>
            {CSV_MAP_FIELDS.map((field) => (
              <label key={field} className="flex flex-col gap-1 text-[11px] text-slate-400">
                {FIELD_LABEL[field]}
                <select
                  aria-label={`${FIELD_LABEL[field]} column`}
                  className="min-h-[44px] rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100"
                  value={preview.mapping[field] ?? ''}
                  onChange={(event) => changeMapping(field, event.target.value)}
                >
                  <option value="">Not mapped</option>
                  {preview.headers.map((header) => (
                    <option key={header} value={header}>{header}</option>
                  ))}
                </select>
              </label>
            ))}
          </fieldset>
          {preview.error ? null : (
          <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <caption className="sr-only">Import preview with duplicate detection and match confidence</caption>
              <thead>
                <tr className="text-[10px] uppercase tracking-widest text-slate-500">
                  <th className="py-1 pr-2">Player</th>
                  <th className="py-1 pr-2">Year</th>
                  <th className="py-1 pr-2">Confidence</th>
                  <th className="py-1">Match</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.slice(0, 8).map((row) => (
                  <tr key={row.line} className="border-t border-slate-800">
                    <td className="py-1 pr-2">{row.player || '—'}</td>
                    <td className="py-1 pr-2">{row.year ?? '—'}</td>
                    <td className="py-1 pr-2">{row.confidence}%</td>
                    <td className="py-1">{row.duplicate ? 'Duplicate' : row.action === 'skip' ? 'Skip' : 'New'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-400">
            {preview.ready} ready, {preview.duplicates} duplicate{preview.duplicates === 1 ? '' : 's'}, {preview.skipped} skipped.
            Duplicate rows update the card already in this browser.
          </p>
          <button
            type="button"
            className="min-h-[44px] rounded-lg bg-brand-lime px-3 py-2 text-xs font-black uppercase tracking-widest text-brand-charcoal"
            onClick={() => draft && applyText(draft, preview.mapping)}
          >
            Import {preview.ready} rows
          </button>
          </>
          )}
        </div>
      )}
      {message && <p className="mt-2 text-xs text-emerald-300" role="status">{message}</p>}
      {error && <p className="mt-2 text-xs text-rose-300" role="alert">{error}</p>}
    </section>
  );
};

export default CollectionCsvPanel;
