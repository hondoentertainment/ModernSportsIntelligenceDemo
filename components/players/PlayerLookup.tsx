import React, { useState } from 'react';
import { Search } from 'lucide-react';
import { localDay } from '../../lib/pricing/collectorComps';
import { playerDetails, searchPlayers, seasonCalendar } from '../../lib/players/mlbPlayerFeed';
import {
  EVENT_LABEL,
  playerEvents,
  playerMilestones,
  type Milestone,
  type PlayerEvent,
  type PlayerProfile,
} from '../../lib/players/playerWire';
import { longDay, milestoneWhen, profileLine } from './wireText';

interface Result {
  profile: PlayerProfile;
  events: PlayerEvent[];
  milestones: Milestone[];
}

/** The same news and milestones for any player, before buying a card. */
const PlayerLookup: React.FC = () => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Result[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const search = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!query.trim() || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const found = (await searchPlayers([query]))
        .sort((a, b) => Number(b.active) - Number(a.active) || Number(!!b.debut) - Number(!!a.debut))
        .slice(0, 5);
      const [details, calendar] = await Promise.all([
        playerDetails(found.map((row) => row.id)),
        seasonCalendar(new Date().getFullYear()),
      ]);
      const today = localDay();
      setResults(
        found.map((profile) => ({
          profile,
          events: playerEvents(profile, details.get(profile.id)?.transactions ?? [], today).slice(0, 3),
          milestones: playerMilestones(details.get(profile.id)?.stats, calendar, today),
        })),
      );
    } catch {
      setResults(null);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="player-lookup" className="rounded-2xl border border-slate-800 bg-brand-charcoal/60 p-5 md:p-6">
      <h2 id="player-lookup" className="text-lg font-semibold text-white">Look up any player</h2>
      <p className="mt-1 text-xs text-brand-muted">Check what happened lately before you buy.</p>
      <form onSubmit={search} className="mt-4 flex gap-2">
        <input
          aria-label="Player name"
          placeholder="Player name"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-700 bg-brand-charcoal px-3 text-sm text-white"
        />
        <button
          type="submit"
          disabled={busy}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand-lime px-4 text-xs font-semibold text-brand-charcoal disabled:opacity-60"
        >
          <Search size={14} aria-hidden /> {busy ? 'Searching…' : 'Search'}
        </button>
      </form>
      <p role="status" className="mt-3 text-sm text-slate-300 empty:hidden">
        {failed ? "MLB didn't answer. Try again." : results?.length === 0 ? 'No player found with that name.' : ''}
      </p>
      {!!results?.length && (
        <ul className="mt-3 space-y-3">
          {results.map(({ profile, events, milestones }) => (
            <li key={profile.id} className="rounded-xl border border-slate-800 bg-brand-slate/30 p-4">
              <h3 className="text-sm font-semibold text-white">{profile.fullName}</h3>
              <p className="text-xs text-brand-muted">{profileLine(profile)}</p>
              <ul className="mt-2 space-y-1 text-xs text-slate-300">
                {events.map((item) => (
                  <li key={`${item.date}-${item.kind}`}>
                    <span className="font-semibold text-white">{EVENT_LABEL[item.kind]}</span>, {longDay(item.date)}: {item.text}
                  </li>
                ))}
                {milestones.map((item) => (
                  <li key={item.label}>
                    <span className="font-semibold text-white">{item.label}</span>: {item.need} to go, likely {milestoneWhen(item)}
                  </li>
                ))}
                {!events.length && !milestones.length && <li>No news in the last year and no round number close.</li>}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default PlayerLookup;
