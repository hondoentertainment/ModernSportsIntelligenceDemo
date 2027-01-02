import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Newspaper } from 'lucide-react';
import type { CardInventory, TargetWatchlist } from '../../types';
import { usePlayerWire } from '../../hooks/usePlayerWire';
import { EVENT_LABEL, latestNews } from '../../lib/players/playerWire';
import { EVENT_TONE, longDay } from './wireText';

interface Props {
  inventory: CardInventory[];
  targets?: TargetWatchlist[];
}

/** The newest real news about the collector's players. Stays out of the way when MLB can't be read. */
const PlayerWireRail: React.FC<Props> = ({ inventory, targets }) => {
  const { rows } = usePlayerWire(inventory, targets);
  const news = useMemo(() => latestNews(rows).slice(0, 4), [rows]);
  if (!news.length) return null;

  return (
    <section
      aria-label="Player news"
      className="rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5 md:p-6"
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Newspaper size={16} className="text-brand-lime" aria-hidden />
          <div>
            <h3 className="text-sm font-semibold text-white">Player news</h3>
            <p className="text-xs text-brand-muted">Real moves, from the MLB Stats API</p>
          </div>
        </div>
        <Link to="/mlb-stats" className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-brand-lime hover:underline">
          All player news <ChevronRight size={12} aria-hidden />
        </Link>
      </div>
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {news.map(({ row, event, comps }) => (
          <li key={row.player.key} className="rounded-xl border border-slate-800/80 bg-brand-slate/30 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-white">{row.player.name}</span>
              <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${EVENT_TONE[event.kind]}`}>
                {EVENT_LABEL[event.kind]}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-300">{event.text}</p>
            <p className="mt-1 text-xs text-brand-muted">
              {longDay(event.date)}
              {comps === 'before_news' ? ' · your sold comps are older than this' : ''}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default PlayerWireRail;
