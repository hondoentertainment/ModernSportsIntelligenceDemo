import React from 'react';

export const panel = 'space-y-4 rounded-2xl border border-slate-800 bg-brand-slate p-4';
export const field = 'mt-1 w-full min-h-11 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-50';
export const action = 'min-h-11 rounded-xl border border-slate-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-40';
export const primary = 'min-h-11 rounded-xl bg-brand-lime px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-40';
export const usd = (value: number | null | undefined) => value == null ? '—' : value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });

export function Numeric({ label, value, setValue, max = 10_000_000 }: { label: string; value: string; setValue: (v: string) => void; max?: number }) {
  return <label className="block text-xs text-slate-300">{label}<input type="number" min="0" max={max} step="any" className={field} value={value} onChange={e => setValue(e.target.value)} /></label>;
}

export function Stat({ label, value }: { label: string; value: string | number }) {
  return <div className="min-w-0 rounded-xl border border-slate-700 p-3"><p className="text-xs text-slate-400">{label}</p><p className="break-words text-xl font-bold text-white">{value}</p></div>;
}
export function downloadJson(name: string, value: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url; link.download = name;
  document.body.appendChild(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
