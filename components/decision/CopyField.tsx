import React, { useState } from 'react';

interface Props {
  label: string;
  value: string;
}

const CopyField: React.FC<Props> = ({ label, value }) => {
  const [status, setStatus] = useState('');

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus('Copied');
    } catch {
      setStatus('Copy failed. Select the text below.');
    }
  }

  return (
    <div className="space-y-2">
      <label className="text-[10px] font-black uppercase tracking-widest text-slate-400" htmlFor={`copy-${label}`}>
        {label}
      </label>
      <textarea
        id={`copy-${label}`}
        readOnly
        value={value}
        aria-label={label}
        rows={label.toLowerCase().includes('description') ? 6 : 2}
        className="w-full rounded-xl border border-slate-800 bg-brand-charcoal px-3 py-2 text-sm text-slate-100"
      />
      <button
        type="button"
        onClick={() => {
          void onCopy();
        }}
        className="inline-flex min-h-11 items-center rounded-xl border border-slate-700 px-4 text-[10px] font-black uppercase tracking-widest text-white"
      >
        Copy {label}
      </button>
      {status ? (
        <p role="status" className="text-[11px] text-slate-400">
          {status}
        </p>
      ) : null}
    </div>
  );
};

export default CopyField;
