import { describe, expect, it } from 'vitest';
import { PHOTO_MATCH_DISCLOSURE, rankPhotoCandidates } from '../../lib/intake/scanCatalog';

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
    expect(PHOTO_MATCH_DISCLOSURE).toMatch(/not a live vision model/i);
    expect(PHOTO_MATCH_DISCLOSURE).toMatch(/not Market Movers/i);
  });
});
