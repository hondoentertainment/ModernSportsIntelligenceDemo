import { memo, useId, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { getCardValue } from '../../lib/pricing/getCardValue';
import {
  COMP_REVIEW_REASONS,
  COMP_REVIEW_LABEL,
  excludeSale,
  restoreSale,
  saleKey,
  type CompReviewReason,
} from '../../lib/pricing/soldTape/exclusions';
import { formatUsd } from '../../lib/pricing/soldTape/format';
import { GRADERS, SALE_TYPE_LABEL, type Grader, type SoldComp } from '../../lib/pricing/soldTape/schema';

interface Props {
  cardId: string;
  player?: string;
  grader?: string | null;
  grade?: string | null;
  lastKnown?: number | null;
  compact?: boolean;
  defaultOpen?: boolean;
  /** Lets a collector mark a sale wrong. The exclusion stays on this device. */
  reviewable?: boolean;
  onReviewed?: () => void;
}

function asGrader(value: string): Grader | null {
  return (GRADERS as readonly string[]).includes(value) ? (value as Grader) : null;
}

function signalLine(value: ReturnType<typeof getCardValue>): string {
  const age =
    value.signals.newestAgeDays == null ? 'no dated comp' : `newest ${Math.round(value.signals.newestAgeDays)}d`;
  const dispersion =
    value.signals.dispersion == null ? 'dispersion n/a' : `dispersion ${value.signals.dispersion.toFixed(2)}`;
  const grade = `grade match ${Math.round(value.signals.gradeMatch * 100)}%`;
  return `${value.signals.compCount} comps · ${age} · ${dispersion} · ${grade}`;
}

const PriceTruthMark = memo(function PriceTruthMark({
  cardId,
  player,
  grader,
  grade,
  lastKnown,
  compact = false,
  defaultOpen = false,
  reviewable = false,
  onReviewed,
}: Props) {
  const panelId = useId();
  const [open, setOpen] = useState(defaultOpen);
  const [, setRevision] = useState(0);
  const priced = getCardValue(cardId, {
    ...(player ? { player } : {}),
    ...(grader !== undefined ? { grader: grader === null ? null : asGrader(grader) } : {}),
    ...(grade !== undefined ? { grade } : {}),
    ...(lastKnown != null && lastKnown > 0 ? { lastKnown } : {}),
  });

  function review(comp: SoldComp, reason: CompReviewReason) {
    excludeSale({ key: saleKey(comp), cardId: comp.cardId, reason });
    setRevision((prev) => prev + 1);
    onReviewed?.();
  }

  function restore(comp: SoldComp) {
    restoreSale(saleKey(comp));
    setRevision((prev) => prev + 1);
    onReviewed?.();
  }
  const mark = priced.value == null ? 'No comps mark' : `Comps mark ${formatUsd(priced.value)}`;
  const tone =
    priced.badge === 'live'
      ? 'border-brand-lime/30 bg-brand-lime/10 text-brand-lime'
      : priced.badge === 'stale'
        ? 'border-slate-500/30 bg-slate-500/10 text-slate-300'
        : 'border-rose-500/30 bg-rose-500/10 text-rose-300';

  return (
    <div className={compact ? 'mt-2' : 'mt-3'} data-testid="price-truth">
      <div className="flex flex-wrap items-center gap-2">
        <span
          role="status"
          aria-label={priced.badgeLabel}
          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest ${tone}`}
        >
          {priced.badgeLabel}
        </span>
        <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
          Confidence {priced.confidence} of 5
        </span>
      </div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((prev) => !prev)}
        className="mt-1 flex w-full items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/40 px-2 py-1.5 text-left hover:border-slate-700"
      >
        <span className="flex-1 text-[10px] font-black uppercase tracking-widest text-slate-300">Price comps</span>
        <span className="text-[9px] font-bold uppercase tracking-widest text-slate-500">{priced.signals.compCount}</span>
        <ChevronRight size={12} aria-hidden className={`text-slate-500 ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && (
        <div id={panelId} role="region" aria-label="Price truth comps" className="mt-2 space-y-2 rounded-xl border border-slate-800 bg-brand-charcoal/50 p-3">
          <p className="text-[11px] font-semibold text-slate-200">{mark}</p>
          <p className="text-[10px] uppercase tracking-widest text-slate-500">{signalLine(priced)}</p>
          {priced.comps.length === 0 ? (
            <p className="text-[11px] leading-relaxed text-slate-400">No demo-tape sales for this card.</p>
          ) : (
            <ul className="space-y-2">
              {priced.comps.map((comp) => (
                <li key={saleKey(comp)} className="space-y-1 text-[11px]">
                  <div className="flex items-start justify-between gap-3">
                    <span className="min-w-0 text-slate-300">
                      {comp.soldAt.slice(0, 10)} · {SALE_TYPE_LABEL[comp.saleType]} · {comp.venue}
                      {comp.grader === 'RAW' ? ' · Raw' : ` · ${comp.grader} ${comp.grade ?? ''}`}
                    </span>
                    <span className="shrink-0 font-mono text-slate-100">{formatUsd(comp.price)}</span>
                  </div>
                  {reviewable && <ReviewButtons comp={comp} onReview={review} />}
                </li>
              ))}
            </ul>
          )}
          {priced.excludedOutliers.length > 0 && (
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Outliers removed</p>
              <ul aria-label="Outliers removed" className="mt-1 space-y-2">
                {priced.excludedOutliers.map((comp) => {
                  const note = priced.outlierNotes.find((row) => saleKey(row.comp) === saleKey(comp))?.note;
                  return (
                    <li key={saleKey(comp)} className="space-y-1 text-[11px] text-slate-500">
                      <div className="flex justify-between gap-3">
                        <span>
                          {comp.soldAt.slice(0, 10)} · {SALE_TYPE_LABEL[comp.saleType]} · {comp.venue}
                        </span>
                        <span className="font-mono">{formatUsd(comp.price)}</span>
                      </div>
                      {note && <p className="leading-relaxed text-slate-400">{note}</p>}
                      {reviewable && <ReviewButtons comp={comp} onReview={review} />}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {priced.userExcluded.length > 0 && (
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Excluded on this device</p>
              <ul aria-label="Excluded on this device" className="mt-1 space-y-2">
                {priced.userExcluded.map((row) => (
                  <li key={saleKey(row.comp)} className="space-y-1 text-[11px] text-slate-400">
                    <div className="flex justify-between gap-3">
                      <span>
                        {row.comp.soldAt.slice(0, 10)} · {SALE_TYPE_LABEL[row.comp.saleType]} · {row.comp.venue}
                      </span>
                      <span className="font-mono">{formatUsd(row.comp.price)}</span>
                    </div>
                    <p>{row.note}</p>
                    {reviewable && (
                      <button
                        type="button"
                        onClick={() => restore(row.comp)}
                        className="text-[10px] font-black uppercase tracking-widest text-brand-lime"
                      >
                        Put back
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-[11px] leading-relaxed text-slate-500">{priced.disclosure}</p>
          {!compact && (
            <p className="flex flex-wrap gap-3 text-[10px] font-black uppercase tracking-widest">
              <a className="text-brand-lime" href={`#/cards/${encodeURIComponent(cardId)}`}>
                Price detail
              </a>
              <a className="text-brand-lime" href="#/how-we-price">
                How we price
              </a>
            </p>
          )}
        </div>
      )}
    </div>
  );
});

function ReviewButtons({
  comp,
  onReview,
}: {
  comp: SoldComp;
  onReview: (_comp: SoldComp, _reason: CompReviewReason) => void;
}) {
  const day = comp.soldAt.slice(0, 10);
  return (
    <div className="flex flex-wrap gap-2">
      {COMP_REVIEW_REASONS.map((reason) => (
        <button
          key={reason}
          type="button"
          aria-label={`${COMP_REVIEW_LABEL[reason]}, ${day}`}
          onClick={() => onReview(comp, reason)}
          className="rounded-full border border-slate-700 px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-slate-300 hover:border-slate-500"
        >
          {COMP_REVIEW_LABEL[reason]}
        </button>
      ))}
    </div>
  );
}

export default PriceTruthMark;
