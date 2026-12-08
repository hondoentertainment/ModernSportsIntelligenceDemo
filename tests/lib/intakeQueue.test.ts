import { describe, expect, it } from 'vitest';
import {
  clearIntakeQueue,
  enqueueIntake,
  intakeDraftToCard,
  mergeFiledCard,
  parseIntakeDraft,
  readIntakeQueue,
  removeIntake,
} from '../../lib/intake/intakeQueue';

const draft = {
  id: 'intake-1',
  player: 'Shohei Ohtani',
  year: 2018,
  manufacturer: 'Topps',
  set: 'Update',
  cardNumber: '150',
  sport: 'Baseball' as const,
  league: 'MLB' as const,
  grade: '10',
  gradingCompany: 'PSA' as const,
  certNumber: '12345678',
  purchasePrice: 400,
  purchaseDate: '2026-12-01',
  compUsd: 1850,
  honestyLabel: 'Simulated PSA adapter (demo). Not a live cert check.',
  mock: true,
};

describe('intake queue', () => {
  it('rejects a missing price with a field message', () => {
    const parsed = parseIntakeDraft({ ...draft, purchasePrice: Number.NaN });
    expect(parsed.draft).toBeNull();
    expect(parsed.error).toMatch(/purchasePrice/i);
  });

  it('queues, files a graded card, and removes the row', () => {
    expect(enqueueIntake(draft)).toHaveLength(1);
    const card = intakeDraftToCard(readIntakeQueue()[0]);
    expect(card.player).toBe('Shohei Ohtani');
    expect(card.isGraded).toBe(true);
    expect(card.gradingCompany).toBe('PSA');
    expect(card.purchasePrice).toBe(400);
    expect(card.taxBasis).toBe(400);
    expect(card.notes).toMatch(/not a live cert check/i);
    expect(removeIntake('intake-1')).toEqual([]);
    clearIntakeQueue();
    expect(readIntakeQueue()).toEqual([]);
  });

  it('merges a filed card onto a short book without dropping the fallback rows', () => {
    const filed = intakeDraftToCard(draft);
    const fallback = [
      { ...filed, id: 'seed-a', player: 'Seed A' },
      { ...filed, id: 'seed-b', player: 'Seed B' },
    ];
    const merged = mergeFiledCard([], filed, fallback);
    expect(merged.map((row) => row.id)).toEqual(['intake-1', 'seed-a', 'seed-b']);
    expect(mergeFiledCard(merged, { ...filed, id: 'intake-2', player: 'Next' }, fallback).map((row) => row.player)[0]).toBe('Next');
  });

  it('keeps a raw grade ungraded', () => {
    const card = intakeDraftToCard({
      ...draft,
      grade: 'Raw',
      gradingCompany: null,
      id: 'intake-raw',
    });
    expect(card.isGraded).toBe(false);
    expect(card.gradingCompany).toBeUndefined();
  });
});
