/**
 * Player Wire: what really happened to the players on a collector's cards.
 *
 * Facts come from the public MLB Stats API (majors and minors). Nothing here is
 * seeded and nothing here predicts a price. The only judgement is whether the
 * collector's own sold comps are older than the news.
 */
import type { CardInventory, TargetWatchlist } from '../../types';
import { collectorCompsFor } from '../pricing/collectorComps';
import { preferredValueForCard } from '../pricing/compConsensus';

export const PLAYER_WIRE_DISCLOSURE =
  'Moves, stats and dates come from the public MLB Stats API. Card values are your own book, not a live market feed.';

const DAY_MS = 86_400_000;
export const NEWS_WINDOW_DAYS = 365;

export type PlayerEventKind =
  | 'debut'
  | 'called_up'
  | 'sent_down'
  | 'injured'
  | 'returned'
  | 'traded'
  | 'signed'
  | 'free_agent';

export const EVENT_LABEL: Record<PlayerEventKind, string> = {
  debut: 'MLB debut',
  called_up: 'Called up',
  sent_down: 'Sent down',
  injured: 'Injured list',
  returned: 'Back from injury',
  traded: 'New club',
  signed: 'Signed',
  free_agent: 'Free agent',
};

export interface PlayerProfile {
  id: number;
  fullName: string;
  active: boolean;
  age: number | null;
  birthDate: string | null;
  team: string | null;
  position: string | null;
  debut: string | null;
}

export interface RawTransaction {
  date?: string;
  effectiveDate?: string;
  typeCode?: string;
  description?: string;
}

export type CountingStat = 'homeRuns' | 'hits' | 'stolenBases' | 'strikeOuts' | 'wins' | 'saves';
export type StatLine = Partial<Record<CountingStat | 'gamesPlayed', number>>;

export interface PlayerStats {
  hitting: { career: StatLine; seasons: Record<string, StatLine> };
  pitching: { career: StatLine; seasons: Record<string, StatLine> };
}

export interface SeasonDates {
  season: string;
  start: string;
  end: string;
}

export interface PlayerEvent {
  kind: PlayerEventKind;
  date: string;
  text: string;
}

export interface Milestone {
  label: string;
  have: number;
  need: number;
  /** A day, or only a season when it is further out. */
  expected: { date: string } | { season: string } | null;
  pacePerSeason: number;
}

/** Lower case, no accents, no punctuation, no Jr./II. */
export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z ]/g, '')
    .replace(/\b(jr|sr|ii|iii|iv)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface WirePlayer {
  key: string;
  name: string;
  cards: CardInventory[];
  watching: boolean;
  bookValue: number;
  earliestYear: number | null;
}

function isBaseball(row: { sport?: string; league?: string }): boolean {
  return row.sport === 'Baseball' || row.league === 'MLB' || row.league === 'MiLB';
}

/** One row per baseball player the collector holds or is watching, most valuable first. */
export function wirePlayers(
  inventory: readonly CardInventory[],
  targets: readonly TargetWatchlist[] = [],
): WirePlayer[] {
  const rows = new Map<string, WirePlayer>();
  const rowFor = (name: string) => {
    const key = normalizeName(name);
    if (!key) return null;
    const found = rows.get(key) ?? { key, name: name.trim(), cards: [], watching: false, bookValue: 0, earliestYear: null };
    rows.set(key, found);
    return found;
  };
  for (const card of inventory) {
    if (card.status === 'sold' || !isBaseball(card)) continue;
    const row = rowFor(card.player);
    if (!row) continue;
    row.cards.push(card);
    row.bookValue += preferredValueForCard(card) || 0;
    if (card.year) row.earliestYear = Math.min(row.earliestYear ?? card.year, card.year);
  }
  for (const target of targets) {
    if (target.status !== 'active' || !isBaseball(target)) continue;
    const row = rowFor(target.player);
    if (row) row.watching = true;
  }
  return [...rows.values()].sort((a, b) => b.bookValue - a.bookValue || a.name.localeCompare(b.name));
}

export type PlayerMatch =
  | { status: 'matched'; profile: PlayerProfile; chosen: boolean; others: PlayerProfile[] }
  | { status: 'choose'; options: PlayerProfile[] }
  | { status: 'missing' };

/** Stored instead of a player id when the collector says the match is wrong. */
export const ASK_WHICH_PLAYER = -1;

/**
 * Ties a name on a card to one real player. When several active players share a
 * name and only one has reached the majors, that one wins. Otherwise we ask.
 */
export function matchPlayer(
  player: Pick<WirePlayer, 'key' | 'earliestYear'>,
  directory: readonly PlayerProfile[],
  choice?: number,
): PlayerMatch {
  const ask = choice === ASK_WHICH_PLAYER;
  const chosen = choice && !ask ? directory.find((row) => row.id === choice) : undefined;
  const named = directory.filter((row) => normalizeName(row.fullName) === player.key);
  if (chosen) return { status: 'matched', profile: chosen, chosen: true, others: named.filter((row) => row !== chosen) };
  if (ask) return named.length ? { status: 'choose', options: named } : { status: 'missing' };
  const oldEnough = named.filter((row) => {
    if (!player.earliestYear || !row.birthDate) return true;
    return player.earliestYear - Number(row.birthDate.slice(0, 4)) >= 15;
  });
  const active = oldEnough.filter((row) => row.active);
  const pool = active.length ? active : oldEnough;
  if (!pool.length) return { status: 'missing' };
  const reached = pool.filter((row) => row.debut);
  const pick = pool.length === 1 ? pool[0] : reached.length === 1 ? reached[0] : undefined;
  if (!pick) return { status: 'choose', options: pool };
  return { status: 'matched', profile: pick, chosen: false, others: named.filter((row) => row !== pick) };
}

function eventKind(row: RawTransaction): PlayerEventKind | null {
  const text = row.description ?? '';
  switch (row.typeCode) {
    case 'CU':
    case 'SE':
      return 'called_up';
    case 'OPT':
    case 'OUT':
    case 'DES':
      return 'sent_down';
    case 'TR':
    case 'CLW':
    case 'ACQ':
      return 'traded';
    case 'SFA':
    case 'SGN':
      return 'signed';
    case 'DFA':
    case 'REL':
      return 'free_agent';
    case 'SC':
      if (!/injured list/i.test(text)) return null;
      if (/\bactivated\b/i.test(text)) return 'returned';
      return /\bplaced\b/i.test(text) ? 'injured' : null;
    default:
      return null;
  }
}

/** News in the last year, newest first. Number changes and winter assignments are left out. */
export function playerEvents(
  profile: Pick<PlayerProfile, 'debut' | 'fullName'>,
  transactions: readonly RawTransaction[],
  today: string,
): PlayerEvent[] {
  const oldest = new Date(Date.parse(`${today}T12:00:00Z`) - NEWS_WINDOW_DAYS * DAY_MS).toISOString().slice(0, 10);
  const recent = (date: string | null | undefined): date is string => !!date && date >= oldest && date <= today;
  const events: PlayerEvent[] = [];
  const seen = new Set<string>();
  for (const row of transactions) {
    const date = row.date ?? row.effectiveDate;
    const kind = eventKind(row);
    if (!kind || !recent(date) || !row.description) continue;
    const key = `${date}|${kind}`;
    if (seen.has(key)) continue;
    seen.add(key);
    events.push({ kind, date, text: row.description });
  }
  if (recent(profile.debut)) {
    events.push({ kind: 'debut', date: profile.debut, text: `${profile.fullName} played his first major league game.` });
  }
  return events.sort((a, b) => b.date.localeCompare(a.date) || Number(b.kind === 'debut') - Number(a.kind === 'debut'));
}

interface Ladder {
  group: 'hitting' | 'pitching';
  stat: CountingStat;
  noun: string;
  steps: number[];
}

const LADDERS: Ladder[] = [
  { group: 'hitting', stat: 'homeRuns', noun: 'home runs', steps: [100, 200, 300, 400, 500, 600, 700] },
  { group: 'hitting', stat: 'hits', noun: 'hits', steps: [500, 1000, 1500, 2000, 2500, 3000] },
  { group: 'hitting', stat: 'stolenBases', noun: 'stolen bases', steps: [100, 200, 300, 400, 500] },
  { group: 'pitching', stat: 'strikeOuts', noun: 'strikeouts', steps: [500, 1000, 1500, 2000, 2500, 3000, 3500] },
  { group: 'pitching', stat: 'wins', noun: 'wins', steps: [50, 100, 150, 200, 250, 300] },
  { group: 'pitching', stat: 'saves', noun: 'saves', steps: [100, 200, 300, 400, 500] },
];

const MIN_PACE: Record<CountingStat, number> = {
  homeRuns: 5,
  hits: 40,
  stolenBases: 5,
  strikeOuts: 40,
  wins: 3,
  saves: 8,
};

function played(season: SeasonDates, today: string): number {
  if (today < season.start) return 0;
  if (today >= season.end) return 1;
  return (Date.parse(today) - Date.parse(season.start)) / (Date.parse(season.end) - Date.parse(season.start));
}

/** When `seasonsNeeded` more seasons of play at this pace would be used up. */
function expectedWhen(
  seasonsNeeded: number,
  calendar: readonly SeasonDates[],
  today: string,
): { date: string } | { season: string } | null {
  let left = seasonsNeeded;
  const ahead = calendar.filter((row) => row.end > today).sort((a, b) => a.start.localeCompare(b.start));
  for (const season of ahead) {
    const done = played(season, today);
    if (left <= 1 - done) {
      const span = Date.parse(season.end) - Date.parse(season.start);
      return { date: new Date(Date.parse(season.start) + (done + left) * span).toISOString().slice(0, 10) };
    }
    left -= 1 - done;
  }
  if (!ahead.length) return null;
  const last = Number(ahead[ahead.length - 1].season);
  return { season: String(last + Math.ceil(left)) };
}

/**
 * Round-number milestones a player would reach within about two seasons, at the
 * pace of his last two seasons. Small samples are left out.
 */
export function playerMilestones(
  stats: PlayerStats | undefined,
  calendar: readonly SeasonDates[],
  today: string,
): Milestone[] {
  if (!stats) return [];
  const started = calendar.filter((row) => row.start <= today).sort((a, b) => b.start.localeCompare(a.start));
  const window = started.slice(0, 2);
  const weight = window.reduce((sum, season) => sum + played(season, today), 0);
  if (weight < 0.5) return [];
  const rows: Array<Milestone & { seasons: number }> = [];
  for (const ladder of LADDERS) {
    const line = stats[ladder.group];
    const have = line.career[ladder.stat] ?? 0;
    const step = ladder.steps.find((value) => value > have);
    if (!step) continue;
    const total = window.reduce((sum, season) => sum + (line.seasons[season.season]?.[ladder.stat] ?? 0), 0);
    // Out of the latest season altogether: no pace to go on.
    if (!line.seasons[window[0].season]?.gamesPlayed) continue;
    const pace = total / weight;
    if (pace < MIN_PACE[ladder.stat]) continue;
    const seasons = (step - have) / pace;
    if (seasons > 2) continue;
    rows.push({
      label: `${step.toLocaleString('en-US')} ${ladder.noun}`,
      have,
      need: step - have,
      pacePerSeason: Math.round(pace),
      expected: expectedWhen(seasons, calendar, today),
      seasons,
    });
  }
  return rows.sort((a, b) => a.seasons - b.seasons).map(({ seasons: _seasons, ...row }) => row);
}

export type CompFreshness = 'none' | 'before_news' | 'after_news';

/** Whether any sale the collector entered for these cards is newer than the news. */
export function compsVersusNews(cards: readonly CardInventory[], newsDate: string): CompFreshness {
  const sales = cards.flatMap((card) => collectorCompsFor(card)).map((comp) => comp.soldAt.slice(0, 10));
  if (!sales.length) return 'none';
  return sales.some((day) => day >= newsDate) ? 'after_news' : 'before_news';
}

export interface WireRow {
  player: WirePlayer;
  match: PlayerMatch;
  events: PlayerEvent[];
  milestones: Milestone[];
}

export interface WireNews {
  row: WireRow;
  event: PlayerEvent;
  comps: CompFreshness;
}

/** The newest event per player, newest first. */
export function latestNews(rows: readonly WireRow[]): WireNews[] {
  return rows
    .filter((row) => row.events.length > 0)
    .map((row) => ({ row, event: row.events[0], comps: compsVersusNews(row.player.cards, row.events[0].date) }))
    .sort((a, b) => b.event.date.localeCompare(a.event.date) || b.row.player.bookValue - a.row.player.bookValue);
}
