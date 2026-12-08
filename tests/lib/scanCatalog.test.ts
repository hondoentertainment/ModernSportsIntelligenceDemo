import { describe, expect, it } from 'vitest';
import { PHOTO_MATCH_DISCLOSURE, rankPhotoCandidates, searchCatalog } from '../../lib/intake/scanCatalog';

describe('scan catalog photo match', () => {
  it('returns no candidates for a short token', () => {
    expect(rankPhotoCandidates('short')).toEqual([]);
  });

  it('ranks a stable demo set and labels every row as a catalog match', () => {
    const token = 'demo-frame-msi-scan-intake-seed-v1-catalog';
    const first = rankPhotoCandidates(token, 4);
    const second = rankPhotoCandidates(token, 4);
    expect(first.map(row => row.card.id)).toEqual(second.map(row => row.card.id));
    expect(first).toHaveLength(4);
    expect(first.every(row => row.confidenceLabel === 'Demo catalog match')).toBe(true);
    expect(first.every(row => row.matchConfidence >= 1 && row.matchConfidence <= 99)).toBe(true);
    expect(first.every(row => row.card.parallel.length > 0)).toBe(true);
    expect(first[0]?.matchConfidence).toBeGreaterThanOrEqual(first[1]?.matchConfidence ?? 0);
    expect(PHOTO_MATCH_DISCLOSURE).toMatch(/not a live vision model/i);
    expect(PHOTO_MATCH_DISCLOSURE).toMatch(/not Market Movers/i);
  });

  it('searches the catalog by player, parallel, and number', () => {
    expect(searchCatalog('a')).toEqual([]);
    expect(searchCatalog('zzzz-no-card')).toEqual([]);
    const hits = searchCatalog('ohtani 2018 base');
    expect(hits[0]?.card.id).toBe('ohtani-2018-update-psa10');
    expect(hits[0]?.confidenceLabel).toBe('Manual catalog search');
    expect(hits[0]?.card.parallel).toBe('Base');
    expect(hits[0]?.matchConfidence).toBe(99);
    expect(hits[1]?.matchConfidence ?? 0).toBeLessThan(hits[0]?.matchConfidence ?? 0);
    const bases = searchCatalog('base');
    expect(bases.length).toBeGreaterThan(1);
    expect(bases[0]?.card.player.localeCompare(bases[1]?.card.player ?? '')).toBeLessThanOrEqual(0);
    const mixed = searchCatalog('base 2018');
    expect(mixed[0]?.card.player).toBe('Shohei Ohtani');
    expect(mixed[1]?.matchConfidence ?? 0).toBeLessThan(mixed[0]?.matchConfidence ?? 0);
  });
});
