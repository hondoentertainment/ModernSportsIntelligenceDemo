import React, { useCallback, useEffect, useState } from 'react';
import PlayerLookup from '../components/players/PlayerLookup';
import PlayerWirePanel from '../components/players/PlayerWirePanel';
import { useSupabaseInventory } from '../lib/utils/useSupabaseInventory';
import { logger } from '../lib/logger';
import {
  getProbablePitchers,
  getStandings,
  lastPlayedSeason,
  type MLBGame,
  type MLBStandingRecord,
} from '../lib/utils/mlbApi.ts';

type Loaded<T> = T | 'loading' | 'failed';
const REFRESH_MS = 60_000;

function gameLine(game: MLBGame): string {
  if (game.status.abstractGameState !== 'Preview') return game.status.detailedState;
  return new Date(game.gameDate).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

const MLBStats: React.FC = () => {
  const { inventory, targets, updateCard, initializeFullInventory, loading } = useSupabaseInventory();
  const [games, setGames] = useState<Loaded<MLBGame[]>>('loading');
  const [standings, setStandings] = useState<Loaded<MLBStandingRecord[]>>('loading');

  useEffect(() => {
    if (!loading) void initializeFullInventory({ auto: true });
  }, [loading, initializeFullInventory]);

  const readGames = useCallback(async () => {
    try {
      setGames(await getProbablePitchers());
    } catch (error) {
      logger.warn('[PlayerNews] scores failed', error);
      // Scores already on the page stay there through one missed refresh.
      setGames((previous) => (Array.isArray(previous) ? previous : 'failed'));
    }
  }, []);

  useEffect(() => {
    void readGames();
    getStandings()
      .then(setStandings)
      .catch((error: unknown) => {
        logger.warn('[PlayerNews] standings failed', error);
        setStandings('failed');
      });
    const timer = setInterval(() => {
      if (!document.hidden) void readGames();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [readGames]);

  return (
    <div className="space-y-8 pb-20">
      <header>
        <h1 className="font-bebas text-5xl leading-none tracking-tight text-white md:text-6xl">Player News</h1>
        <p className="mt-2 max-w-2xl text-sm text-brand-muted">
          Call-ups, trades, injuries, debuts and milestones for the baseball players on your cards, in the majors and minors.
        </p>
      </header>

      <PlayerWirePanel inventory={inventory} targets={targets} onSaveCard={updateCard} />
      <PlayerLookup />

      <section aria-labelledby="todays-games">
        <h2 id="todays-games" className="text-lg font-semibold text-white">Today's games</h2>
        {Array.isArray(games) && games.length > 0 ? (
          <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {games.map((game) => (
              <li key={game.gamePk} className="rounded-xl border border-slate-800 bg-brand-slate/30 p-4">
                <p className="text-xs text-brand-muted">
                  {gameLine(game)}
                  {game.venue ? ` · ${game.venue.name}` : ''}
                </p>
                {[game.teams.away, game.teams.home].map((side) => (
                  <div key={side.team.id} className="mt-2 flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-white">{side.team.name}</p>
                      {side.probablePitcher && (
                        <p className="text-xs text-brand-muted">Starter: {side.probablePitcher.fullName}</p>
                      )}
                    </div>
                    <span className="font-mono text-lg text-white">{side.score ?? ''}</span>
                  </div>
                ))}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-slate-300">
            {games === 'loading' ? 'Loading games…' : games === 'failed' ? "Scores couldn't be loaded." : 'No major league games today.'}
          </p>
        )}
      </section>

      <section aria-labelledby="standings">
        <h2 id="standings" className="text-lg font-semibold text-white">{lastPlayedSeason()} standings</h2>
        {Array.isArray(standings) && standings.length > 0 ? (
          <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {standings.map((record) => (
              <table key={record.division.id} className="w-full rounded-xl border border-slate-800 bg-brand-slate/30 text-sm">
                <caption className="pb-2 text-left text-xs font-semibold text-brand-lime">{record.division.name}</caption>
                <thead className="sr-only">
                  <tr>
                    <th scope="col">Team</th>
                    <th scope="col">Wins and losses</th>
                    <th scope="col">Games back</th>
                  </tr>
                </thead>
                <tbody>
                  {record.teamRecords.map((team) => (
                    <tr key={team.team.id}>
                      <th scope="row" className="px-3 py-1.5 text-left font-medium text-slate-200">{team.team.name}</th>
                      <td className="px-3 py-1.5 text-right font-mono text-xs text-slate-300">{team.wins}-{team.losses}</td>
                      <td className="px-3 py-1.5 text-right font-mono text-xs text-brand-muted">{team.gamesBack}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-slate-300">
            {standings === 'loading' ? 'Loading standings…' : "Standings couldn't be loaded."}
          </p>
        )}
      </section>
    </div>
  );
};

export default MLBStats;
