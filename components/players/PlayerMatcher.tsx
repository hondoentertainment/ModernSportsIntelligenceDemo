import React, { useState } from 'react';
import type { PlayerProfile, WireRow } from '../../lib/players/playerWire';
import { searchPlayers } from '../../lib/players/mlbPlayerFeed';
import { profileLine } from './wireText';

interface Props {
  row: WireRow;
  onChoose: (playerKey: string, id: number) => void;
}

/** Ties a card's name to the right real player when the name alone can't. */
const PlayerMatcher: React.FC<Props> = ({ row, onChoose }) => {
  const [query, setQuery] = useState(row.player.name);
  const [found, setFound] = useState<PlayerProfile[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const options = found ?? (row.match.status === 'choose' ? row.match.options : []);

  const search = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!query.trim()) return;
    setBusy(true);
    setFailed(false);
    try {
      setFound(await searchPlayers([query]));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="rounded-xl border border-slate-800 bg-brand-slate/30 p-4">
      <p className="text-sm font-semibold text-white">{row.player.name}</p>
      <p className="mt-0.5 text-xs text-brand-muted">
        {row.match.status === 'choose'
          ? 'Several players have this name. Which one is on your card?'
          : 'MLB has no player with this exact name. Check the spelling, or search.'}
      </p>
      {options.length > 0 && (
        <ul className="mt-3 space-y-2">
          {options.slice(0, 8).map((profile) => (
            <li key={profile.id}>
              <button
                type="button"
                onClick={() => onChoose(row.player.key, profile.id)}
                className="flex min-h-11 w-full flex-col justify-center rounded-lg border border-slate-700 px-3 py-2 text-left hover:border-brand-lime"
              >
                <span className="text-sm text-white">{profile.fullName}</span>
                <span className="text-xs text-brand-muted">{profileLine(profile)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={search} className="mt-3 flex gap-2">
        <input
          aria-label={`Search MLB for ${row.player.name}`}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-700 bg-brand-charcoal px-3 text-sm text-white"
        />
        <button
          type="submit"
          disabled={busy}
          className="min-h-11 rounded-lg border border-slate-700 px-3 text-xs font-semibold text-white hover:border-brand-lime disabled:opacity-60"
        >
          {busy ? 'Searching…' : 'Search'}
        </button>
      </form>
      <p role="status" className="mt-2 text-xs text-brand-muted empty:hidden">
        {failed ? 'The search failed. Try again.' : found?.length === 0 ? 'No player found with that name.' : ''}
      </p>
    </li>
  );
};

export default PlayerMatcher;
