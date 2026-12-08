import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PREPOPULATED_CARDS } from '../../prepopulatedCards';
import { listCategoryIndexes } from '../../lib/pricing/soldTape/indexes';
import {
  collectionIndexGaps,
  listPricedPlayerIndexes,
  listSetIndexes,
  setFamily,
} from '../../lib/pricing/soldTape/pricedIndexes';

const NOW = Date.parse('2026-12-01T00:00:00.000Z');

describe('priced player and set indexes', () => {
  it('prices player indexes through getCardValue and keeps the existing signature', () => {
    const source = readFileSync('lib/pricing/soldTape/pricedIndexes.ts', 'utf8');
    expect(source).toContain('getCardValue(cardId, { nowMs: atMs })');
    const players = listPricedPlayerIndexes(NOW);
    const wemby = players.find((row) => row.name === 'Victor Wembanyama');
    const ohtani = players.find((row) => row.name === 'Shohei Ohtani');
    const clark = players.find((row) => row.name === 'Caitlin Clark');
    expect(wemby?.shortName).toBe('Wemby');
    expect(ohtani?.cardIds).toEqual(expect.arrayContaining(['ohtani-update', 'ohtani-chrome']));
    expect(clark?.cardIds).toEqual(['clark-prizm']);
    expect(wemby?.changePct).not.toBeNull();
    expect(wemby?.confidence).toBeGreaterThanOrEqual(1);
    expect(wemby?.confidence).toBeLessThanOrEqual(5);
    expect(wemby?.series[0]?.level).toBe(100);
    expect(listCategoryIndexes(NOW).find((row) => row.id === 'nba-rookies')?.cardIds).toHaveLength(3);
  });

  it('builds Prizm, Topps Chrome, and Topps Update indexes by year', () => {
    expect(setFamily('Demo Prizm')).toBe('prizm');
    expect(setFamily('Silver /499', 'Bowman Chrome')).toBeNull();
    expect(setFamily('Topps Chrome')).toBe('chrome');
    expect(setFamily('Topps Update')).toBe('topps-update');
    const sets = listSetIndexes(NOW);
    const prizm = sets.find((row) => row.name === '2023 Prizm');
    const chrome = sets.find((row) => row.name === '2024 Topps Chrome');
    const update = sets.find((row) => row.name === '2018 Topps Update');
    const trout = sets.find((row) => row.name === '2011 Topps Update');
    expect(prizm?.cardIds).toEqual(expect.arrayContaining(['idx-wemby', 'wemby-silver']));
    expect(chrome?.cardIds).toEqual(expect.arrayContaining(['ohtani-chrome', 'riley-chrome']));
    expect(update?.cardIds).toEqual(['ohtani-update']);
    expect(trout?.cardIds).toEqual(['trout-update']);
    expect(sets.every((row) => row.windowDays === 90)).toBe(true);
  });

  it('says when held Wemby cards beat the Wemby index over 90 days', () => {
    const gaps = collectionIndexGaps(
      [{ cardId: 'idx-wemby', player: 'Victor Wembanyama', year: 2023, set: 'Demo Prizm' }],
      NOW,
    );
    const wemby = gaps.find((row) => row.shortName === 'Wemby');
    expect(wemby?.call).toBe('beat');
    expect(wemby?.copy).toMatch(/Your Wemby cards beat the Wemby index by \d+\.\d% over 90 days/);
    expect(wemby?.copy).toMatch(/Confidence [1-5] of 5/);
    expect(wemby?.copy).toMatch(/Demo tape/);
    expect(wemby?.copy.toLowerCase()).not.toContain('parity');
    expect(gaps.find((row) => row.id === 'player:Riley Greene')?.call).toBeUndefined();
  });

  it('compares the seeded book with the matching player index', () => {
    const gaps = collectionIndexGaps(
      PREPOPULATED_CARDS.map((card) => ({
        cardId: card.id,
        player: card.player,
        year: card.year,
        set: card.set,
        manufacturer: card.manufacturer,
        status: card.status,
      })),
      NOW,
    );
    expect(gaps.some((row) => /90 days/.test(row.copy) && /Demo tape/.test(row.copy))).toBe(true);
    expect(gaps.some((row) => row.name === 'Riley Greene')).toBe(true);
  });

  it('leaves sold cards out of the book', () => {
    const gaps = collectionIndexGaps(
      [{ cardId: 'idx-wemby', player: 'Victor Wembanyama', year: 2023, set: 'Demo Prizm', status: 'sold' }],
      NOW,
    );
    expect(gaps.find((row) => row.shortName === 'Wemby')).toBeUndefined();
  });
});
