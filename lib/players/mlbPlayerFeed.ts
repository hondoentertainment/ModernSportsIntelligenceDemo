/** Reads the public MLB Stats API for Player Wire. No key and no server needed. */
import { z } from 'zod';
import type { PlayerProfile, PlayerStats, RawTransaction, SeasonDates, StatLine } from './playerWire';

const BASE_URL = 'https://statsapi.mlb.com/api/v1';
/** Majors, every minor league level, and the winter leagues. */
const LEVELS = '1,11,12,13,14,16,23,31,32';
const BATCH = 25;
const TIMEOUT_MS = 20_000;
const CACHE_MS = 30 * 60_000;

const personSchema = z.object({
  id: z.number(),
  fullName: z.string(),
  active: z.boolean().optional(),
  currentAge: z.number().optional(),
  birthDate: z.string().optional(),
  mlbDebutDate: z.string().optional(),
  currentTeam: z.object({ name: z.string().optional() }).optional(),
  primaryPosition: z.object({ abbreviation: z.string().optional() }).optional(),
});

const detailSchema = z.object({
  id: z.number(),
  stats: z
    .array(
      z.object({
        type: z.object({ displayName: z.string() }),
        group: z.object({ displayName: z.string() }),
        splits: z
          .array(
            z.object({
              season: z.string().optional(),
              team: z.unknown().optional(),
              stat: z.record(z.string(), z.unknown()),
            }),
          )
          .default([]),
      }),
    )
    .default([]),
  transactions: z
    .array(
      z.object({
        date: z.string().optional(),
        effectiveDate: z.string().optional(),
        typeCode: z.string().optional(),
        description: z.string().optional(),
      }),
    )
    .default([]),
});

const seasonSchema = z.object({
  seasonId: z.string(),
  regularSeasonStartDate: z.string(),
  regularSeasonEndDate: z.string(),
});

const cache = new Map<string, { at: number; value: Promise<unknown> }>();

export function clearPlayerFeedCache(): void {
  cache.clear();
}

async function getJson(path: string, params: Record<string, string>): Promise<unknown> {
  const url = `${BASE_URL}${path}?${new URLSearchParams(params)}`;
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const value = (async () => {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`MLB Stats API answered ${response.status}`);
    return response.json() as Promise<unknown>;
  })();
  cache.set(url, { at: Date.now(), value });
  value.catch(() => cache.delete(url));
  return value;
}

function batches<T>(rows: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += BATCH) out.push(rows.slice(i, i + BATCH));
  return out;
}

export function parsePeople(payload: unknown): PlayerProfile[] {
  const { people } = z.object({ people: z.array(z.unknown()).default([]) }).parse(payload);
  return people.flatMap((raw) => {
    const parsed = personSchema.safeParse(raw);
    if (!parsed.success) return [];
    const row = parsed.data;
    return [
      {
        id: row.id,
        fullName: row.fullName,
        active: row.active ?? false,
        age: row.currentAge ?? null,
        birthDate: row.birthDate ?? null,
        team: row.currentTeam?.name ?? null,
        position: row.primaryPosition?.abbreviation ?? null,
        debut: row.mlbDebutDate ?? null,
      },
    ];
  });
}

const PERSON_FIELDS =
  'people,id,fullName,active,currentAge,birthDate,mlbDebutDate,currentTeam,name,primaryPosition,abbreviation';

export async function searchPlayers(names: readonly string[]): Promise<PlayerProfile[]> {
  const clean = names.map((name) => name.replace(/,/g, ' ').trim()).filter(Boolean);
  const pages = await Promise.all(
    batches(clean).map((batch) =>
      getJson('/people/search', {
        names: batch.join(','),
        sportIds: LEVELS,
        hydrate: 'currentTeam',
        fields: PERSON_FIELDS,
      }),
    ),
  );
  const byId = new Map(pages.flatMap(parsePeople).map((row) => [row.id, row]));
  return [...byId.values()];
}

/** Players the collector picked by hand, whose real name differs from the card's. */
export async function playersById(ids: readonly number[]): Promise<PlayerProfile[]> {
  const pages = await Promise.all(
    batches(ids).map((batch) =>
      getJson('/people', { personIds: batch.join(','), hydrate: 'currentTeam', fields: PERSON_FIELDS }),
    ),
  );
  return pages.flatMap(parsePeople);
}

const COUNTING = ['gamesPlayed', 'homeRuns', 'hits', 'stolenBases', 'strikeOuts', 'wins', 'saves'] as const;

function statLine(stat: Record<string, unknown>): StatLine {
  const line: StatLine = {};
  for (const key of COUNTING) {
    const value = stat[key];
    if (typeof value === 'number' && Number.isFinite(value)) line[key] = value;
  }
  return line;
}

export interface PlayerDetail {
  stats: PlayerStats;
  transactions: RawTransaction[];
}

export function parseDetails(payload: unknown): Map<number, PlayerDetail> {
  const { people } = z.object({ people: z.array(z.unknown()).default([]) }).parse(payload);
  const out = new Map<number, PlayerDetail>();
  for (const raw of people) {
    const parsed = detailSchema.safeParse(raw);
    if (!parsed.success) continue;
    const stats: PlayerStats = {
      hitting: { career: {}, seasons: {} },
      pitching: { career: {}, seasons: {} },
    };
    for (const block of parsed.data.stats) {
      const group = block.group.displayName;
      if (group !== 'hitting' && group !== 'pitching') continue;
      for (const split of block.splits) {
        const line = statLine(split.stat);
        if (block.type.displayName === 'career') stats[group].career = line;
        else if (split.season) {
          // A traded player has one row per club and then a total, so keep the biggest.
          const before = stats[group].seasons[split.season];
          if (!before || (line.gamesPlayed ?? 0) >= (before.gamesPlayed ?? 0)) stats[group].seasons[split.season] = line;
        }
      }
    }
    out.set(parsed.data.id, { stats, transactions: parsed.data.transactions });
  }
  return out;
}

export async function playerDetails(ids: readonly number[]): Promise<Map<number, PlayerDetail>> {
  const pages = await Promise.all(
    batches(ids).map((batch) =>
      getJson('/people', {
        personIds: batch.join(','),
        hydrate: 'stats(group=[hitting,pitching],type=[career,yearByYear]),transactions',
        fields: `people,id,stats,type,group,displayName,splits,season,stat,${COUNTING.join(',')},transactions,date,effectiveDate,typeCode,description`,
      }),
    ),
  );
  return new Map(pages.flatMap((page) => [...parseDetails(page)]));
}

export async function seasonCalendar(year: number): Promise<SeasonDates[]> {
  const pages = await Promise.all(
    [year - 2, year - 1, year, year + 1].map((season) =>
      getJson(`/seasons/${season}`, { sportId: '1' }).catch(() => ({ seasons: [] })),
    ),
  );
  return pages.flatMap((page) => {
    const parsed = z.object({ seasons: z.array(z.unknown()).default([]) }).safeParse(page);
    if (!parsed.success) return [];
    return parsed.data.seasons.flatMap((raw) => {
      const row = seasonSchema.safeParse(raw);
      return row.success
        ? [{ season: row.data.seasonId, start: row.data.regularSeasonStartDate, end: row.data.regularSeasonEndDate }]
        : [];
    });
  });
}
