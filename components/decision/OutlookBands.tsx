import React, { useMemo } from 'react';
import type { Grader } from '../../lib/pricing/soldTape/schema';
import { formatUsd } from '../../lib/pricing/soldTape/format';
import {
  NOT_A_CALL,
  cardOutlook,
  indexOutlook,
  type OutlookBand,
} from '../../lib/decision/outlookBands';

interface CardProps {
  mode?: 'card';
  cardId: string;
  player?: string;
  grader?: Grader | null;
  grade?: string | null;
  lastKnown?: number | null;
  nowMs?: number;
  compact?: boolean;
}

interface IndexProps {
  mode: 'index';
  indexId: string;
  nowMs?: number;
  compact?: boolean;
}

type Props = CardProps | IndexProps;

function money(value: number): string {
  return formatUsd(value);
}

function BandRows({ bands, compact }: { bands: OutlookBand[]; compact: boolean }) {
  return (
    <div className="space-y-3">
      {bands.map((band) => (
        <div key={band.horizonDays} className="rounded-xl border border-slate-800 bg-brand-slate/40 p-3">
          <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">{band.horizonDays}-day outlook</p>
          <p className="mt-1 font-mono text-sm text-white">
            Low {money(band.low)} · Mid {money(band.mid)} · High {money(band.high)}
          </p>
          <p className="mt-1 text-xs text-slate-300">Confidence {band.confidence} of 5</p>
          {compact ? (
            <details className="mt-2">
              <summary className="cursor-pointer text-[11px] text-slate-400">Why this range</summary>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{band.explanation}</p>
            </details>
          ) : (
            <p className="mt-2 text-[11px] leading-relaxed text-slate-400">{band.explanation}</p>
          )}
        </div>
      ))}
    </div>
  );
}

const OutlookBands: React.FC<Props> = (props) => {
  const outlook = useMemo(() => {
    if (props.mode === 'index') return indexOutlook(props.indexId, props.nowMs);
    return cardOutlook(props.cardId, {
      player: props.player,
      grader: props.grader,
      grade: props.grade,
      lastKnown: props.lastKnown,
      nowMs: props.nowMs,
    });
  }, [props]);

  const compact = props.compact ?? false;

  return (
    <section className="space-y-3" aria-label="Outlook bands" data-testid="outlook-bands">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold text-white">{outlook.label}</h2>
        <span role="status" aria-label="Demo" className="rounded-full border border-rose-400/40 px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-rose-300">
          Demo
        </span>
      </div>
      {outlook.unavailable ? (
        <p className="text-[11px] leading-relaxed text-slate-400">{outlook.unavailable}</p>
      ) : (
        <BandRows bands={outlook.bands} compact={compact} />
      )}
      <p className="text-[11px] leading-relaxed text-slate-500">{NOT_A_CALL}</p>
    </section>
  );
};

export default OutlookBands;
