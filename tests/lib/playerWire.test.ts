import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeCard } from '../helpers';
import {
  ASK_WHICH_PLAYER,
  compsVersusNews,
  latestNews,
  matchPlayer,
  normalizeName,
  playerEvents,
  playerMilestones,
  wirePlayers,
  type PlayerProfile,
  type PlayerStats,
} from '../../lib/players/playerWire';
import { clearPlayerFeedCache, parseDetails, searchPlayers } from '../../lib/players/mlbPlayerFeed';
import { buildCollectorComp, collectorCompsPatch } from '../../lib/pricing/collectorComps';
import { getAthleteHeadshotUrl, lastPlayedSeason } from '../../lib/utils/mlbApi';

const TODAY = '2027-01-02';
const SEASONS = [
  { season: '2025', start: '2025-03-18', end: '2025-09-28' },
  { season: '2026', start: '2026-03-25', end: '2026-09-27' },
  { season: '2027', start: '2027-03-24', end: '2027-09-26' },
];

function profile(overrides: Partial<PlayerProfile>): PlayerProfile {
  return {
    id: 1, fullName: 'Jose Ramos', active: true, age: 25, birthDate: '2001-01-01',
    team: 'Tulsa', position: 'OF', debut: null, ...overrides,
  };
}

function hitter(career: number, seasons: Record<string, number>): PlayerStats {
  return {
    hitting: {
      career: { homeRuns: career },
      seasons: Object.fromEntries(Object.entries(seasons).map(([year, homeRuns]) => [year, { homeRuns, gamesPlayed: 150 }])),
    },
    pitching: { career: {}, seasons: {} },
  };
}

describe('names', () => {
  it('ignores accents, case, punctuation and Jr.', () => {
    expect(normalizeName('Julio Rodríguez')).toBe('julio rodriguez');
    expect(normalizeName("Ke'Bryan Hayes")).toBe('kebryan hayes');
    expect(normalizeName('Bobby Witt Jr.')).toBe('bobby witt');
  });

  it('groups held baseball cards by player and leaves out sold and other sports', () => {
    const card = (id: string, player: string, extra = {}) =>
      makeCard({ id, player, sport: 'Baseball', league: 'MLB', status: 'active', ...extra } as never);
    const rows = wirePlayers([
      card('a', 'Bobby Witt Jr.'),
      card('b', 'Bobby Witt'),
      card('c', 'Gone Player', { status: 'sold' }),
      card('d', 'Patrick Mahomes', { sport: 'Football', league: 'NFL' }),
    ]);
    expect(rows.map((row) => [row.name, row.cards.length])).toEqual([['Bobby Witt Jr.', 2]]);
  });
});

describe('matchPlayer', () => {
  const player = { key: 'jose ramos', earliestYear: 2022 };

  it('takes the only one in the majors when a name is shared', () => {
    const match = matchPlayer(player, [profile({ id: 1 }), profile({ id: 2, debut: '2024-05-01' })]);
    expect(match).toMatchObject({ status: 'matched', profile: { id: 2 }, chosen: false });
  });

  it('asks when it cannot tell, and then keeps the answer', () => {
    const directory = [profile({ id: 1 }), profile({ id: 2 })];
    expect(matchPlayer(player, directory)).toMatchObject({ status: 'choose' });
    expect(matchPlayer(player, directory, 2)).toMatchObject({ status: 'matched', profile: { id: 2 }, chosen: true });
  });

  it('asks again when the collector says the match is wrong', () => {
    expect(matchPlayer(player, [profile({ debut: '2024-05-01' })], ASK_WHICH_PLAYER).status).toBe('choose');
  });

  it('does not match someone too young to be on the card', () => {
    expect(matchPlayer(player, [profile({ birthDate: '2010-01-01' })]).status).toBe('missing');
  });
});

describe('playerEvents', () => {
  const who = { fullName: 'Lazaro Montes', debut: '2026-09-01' };

  it('reads real move codes and skips the rest', () => {
    const events = playerEvents(who, [
      { date: '2026-12-01', typeCode: 'TR', description: 'Traded.' },
      { date: '2026-08-31', typeCode: 'SE', description: 'Selected the contract.' },
      { date: '2026-07-01', typeCode: 'SC', description: 'Placed OF X on the 10-day injured list.'.replace('Placed', 'placed') },
      { date: '2026-07-20', typeCode: 'SC', description: 'activated OF X from the 10-day injured list.' },
      { date: '2026-06-01', typeCode: 'SC', description: 'Roster status changed.' },
      { date: '2026-05-01', typeCode: 'NUM', description: 'Number change.' },
      { date: '2024-05-01', typeCode: 'TR', description: 'Too old.' },
    ], TODAY);
    expect(events.map((row) => row.kind)).toEqual(['traded', 'debut', 'called_up', 'returned', 'injured']);
  });
});

describe('playerMilestones', () => {
  it('dates a milestone inside the next season, not the winter', () => {
    const [row] = playerMilestones(hitter(90, { '2025': 20, '2026': 20 }), SEASONS, TODAY);
    expect(row).toMatchObject({ label: '100 home runs', need: 10, pacePerSeason: 20 });
    expect(row.expected).toEqual({ date: '2027-06-25' });
  });

  it('names only the season when it is further out', () => {
    const [row] = playerMilestones(hitter(70, { '2025': 20, '2026': 20 }), SEASONS, TODAY);
    expect(row.expected).toEqual({ season: '2028' });
  });

  it('says nothing for a player who missed the last season or is far away', () => {
    expect(playerMilestones(hitter(95, { '2025': 20 }), SEASONS, TODAY)).toEqual([]);
    expect(playerMilestones(hitter(10, { '2025': 5, '2026': 10 }), SEASONS, TODAY)).toEqual([]);
  });
});

describe('comps against news', () => {
  const card = makeCard({ id: 'x', player: 'Lazaro Montes', sport: 'Baseball', league: 'MiLB', status: 'active' } as never);
  const withSale = (day: string) => {
    const built = buildCollectorComp(card, { price: '40', soldAt: day, venue: 'eBay', condition: 'Raw' }, Date.parse('2027-01-02T12:00:00'));
    if (!built.ok) throw new Error(built.error);
    return { ...card, ...collectorCompsPatch([built.comp]) };
  };

  it('tells an old sale from one after the news', () => {
    expect(compsVersusNews([card], '2026-09-01')).toBe('none');
    expect(compsVersusNews([withSale('2026-08-01')], '2026-09-01')).toBe('before_news');
    expect(compsVersusNews([withSale('2026-10-01')], '2026-09-01')).toBe('after_news');
  });

  it('puts the newest player first', () => {
    const row = (name: string, date: string) => ({
      player: wirePlayers([{ ...card, player: name }])[0],
      match: { status: 'missing' as const },
      events: [{ kind: 'traded' as const, date, text: '' }],
      milestones: [],
    });
    expect(latestNews([row('A', '2026-05-01'), row('B', '2026-06-01')]).map((item) => item.row.player.name)).toEqual(['B', 'A']);
  });
});

describe('the feed', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    clearPlayerFeedCache();
  });

  it('keeps the season total for a traded player, not one club', () => {
    const split = (homeRuns: number, gamesPlayed: number) => ({ season: '2026', stat: { homeRuns, gamesPlayed } });
    const details = parseDetails({
      people: [{
        id: 7,
        stats: [{ type: { displayName: 'yearByYear' }, group: { displayName: 'hitting' }, splits: [split(5, 40), split(12, 100), split(7, 60)] }],
      }],
    });
    expect(details.get(7)?.stats.hitting.seasons['2026'].homeRuns).toBe(12);
  });

  it('reads in batches and does not remember a failure', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValue({ ok: true, json: async () => ({ people: [{ id: 1, fullName: 'A B' }] }) });
    vi.stubGlobal('fetch', fetcher);
    await expect(searchPlayers(['A B'])).rejects.toThrow('503');
    expect(await searchPlayers(['A B'])).toHaveLength(1);
    await searchPlayers(Array.from({ length: 30 }, (_, i) => `Player ${i}`));
    expect(fetcher).toHaveBeenCalledTimes(4);
  });
});

describe('mlbApi', () => {
  it('uses the last season that was played', () => {
    expect(lastPlayedSeason(new Date(2027, 0, 2))).toBe(2026);
    expect(lastPlayedSeason(new Date(2027, 5, 2))).toBe(2027);
  });
  it('builds a headshot address without crashing', () => {
    expect(getAthleteHeadshotUrl(5, 'small')).toContain('/people/5/');
  });
});
