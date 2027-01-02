import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CardInventory, TargetWatchlist } from '../types';
import { usePersistedState } from './usePersistedState';
import { logger } from '../lib/logger';
import { localDay } from '../lib/pricing/collectorComps';
import {
  clearPlayerFeedCache,
  playerDetails,
  playersById,
  searchPlayers,
  seasonCalendar,
  type PlayerDetail,
} from '../lib/players/mlbPlayerFeed';
import {
  matchPlayer,
  playerEvents,
  playerMilestones,
  wirePlayers,
  type PlayerProfile,
  type SeasonDates,
  type WireRow,
} from '../lib/players/playerWire';

interface Feed {
  /** The players this feed was read for. */
  key: string;
  directory: PlayerProfile[];
  details: Map<number, PlayerDetail>;
  calendar: SeasonDates[];
  checkedAt: number;
}

export type PlayerChoices = Record<string, number>;

/** `limit` keeps a small widget from reading the whole collection. */
export function usePlayerWire(
  inventory: readonly CardInventory[],
  targets: readonly TargetWatchlist[] = [],
  limit?: number,
) {
  const [choices, setChoices] = usePersistedState<PlayerChoices>('player_wire_matches', {});
  const [feed, setFeed] = useState<Feed | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const players = useMemo(() => {
    const all = wirePlayers(inventory, targets);
    return limit ? all.slice(0, limit) : all;
  }, [inventory, targets, limit]);
  // Price edits make a new inventory array. Only a change of players needs a new read.
  const key = useMemo(
    () => JSON.stringify([players.map((row) => [row.key, row.name, row.earliestYear, choices[row.key] ?? 0]), attempt]),
    [players, choices, attempt],
  );

  useEffect(() => {
    const [rows] = JSON.parse(key) as [Array<[string, string, number | null, number]>, number];
    if (!rows.length) return;
    let cancelled = false;
    (async () => {
      const picked = rows.map((row) => row[3]).filter((id) => id > 0);
      const [found, chosen, calendar] = await Promise.all([
        searchPlayers(rows.map((row) => row[1])),
        playersById(picked),
        seasonCalendar(new Date().getFullYear()),
      ]);
      const directory = [...new Map([...found, ...chosen].map((row) => [row.id, row])).values()];
      const ids = rows.flatMap(([rowKey, , earliestYear, choice]) => {
        const match = matchPlayer({ key: rowKey, earliestYear }, directory, choice || undefined);
        return match.status === 'matched' ? [match.profile.id] : [];
      });
      const details = await playerDetails([...new Set(ids)]);
      if (!cancelled) setFeed({ key, directory, details, calendar, checkedAt: Date.now() });
    })().catch((error: unknown) => {
      logger.warn('[PlayerWire] MLB Stats API read failed', error);
      if (!cancelled) setFailedKey(key);
    });
    return () => {
      cancelled = true;
    };
  }, [key]);

  const rows = useMemo<WireRow[]>(() => {
    if (!feed) return [];
    const today = localDay();
    return players.map((player) => {
      const match = matchPlayer(player, feed.directory, choices[player.key]);
      if (match.status !== 'matched') return { player, match, events: [], milestones: [] };
      const detail = feed.details.get(match.profile.id);
      return {
        player,
        match,
        events: playerEvents(match.profile, detail?.transactions ?? [], today),
        milestones: playerMilestones(detail?.stats, feed.calendar, today),
      };
    });
  }, [feed, players, choices]);

  const choose = useCallback(
    (playerKey: string, id: number) => setChoices((previous) => ({ ...previous, [playerKey]: id })),
    [setChoices],
  );

  const retry = useCallback(() => {
    clearPlayerFeedCache();
    setAttempt((value) => value + 1);
  }, []);

  const failed = failedKey === key;
  return {
    players,
    rows,
    choose,
    retry,
    failed,
    loading: players.length > 0 && feed?.key !== key && !failed,
    checkedAt: feed?.checkedAt ?? null,
  };
}
