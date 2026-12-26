import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as demoSession from '../../lib/demoSession';
import { buildIntakeManifest } from '../../lib/intake/intakeManifest';
import {
  clearIntakeQueue,
  INTAKE_QUEUE_LIMIT,
  intakeQueueIssue,
  slabIdentity,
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
  beforeEach(() => clearIntakeQueue());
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
    expect(card.certNumber).toBeUndefined();
  });

  it('preserves reviewed variant and box location, including older rows with no parallel', () => {
    const reviewed = { ...draft, parallel: 'Gold Refractor', storageLocation: 'Box 2 / A-12' };
    enqueueIntake(reviewed);
    expect(readIntakeQueue()[0]).toMatchObject(reviewed);
    expect(intakeDraftToCard(reviewed).notes).toContain('Parallel: Gold Refractor');
    expect(intakeDraftToCard(reviewed).notes).toContain('Box / slot: Box 2 / A-12');
    expect(intakeDraftToCard(draft).notes).toContain('Unknown (not recorded)');
  });

  it('does not persist mock comps as real market values', () => {
    expect(intakeDraftToCard(draft).currentValue).toBeUndefined();
    expect(intakeDraftToCard(draft).lastValuationDate).toBeUndefined();
    expect(intakeDraftToCard(draft, { includeDemoComp: true }).currentValue).toBe(1850);
    expect(intakeDraftToCard({ ...draft, mock: false }).currentValue).toBe(1850);
  });

  it('rejects impossible purchase dates while allowing an explicit zero purchase price', () => {
    expect(parseIntakeDraft({ ...draft, purchaseDate: '2026-02-30' }).error).toMatch(/purchaseDate/);
    expect(parseIntakeDraft({ ...draft, purchasePrice: 0 }).draft?.purchasePrice).toBe(0);
  });

  it('rejects a full queue without evicting its oldest row', () => {
    for (let index = 0; index < INTAKE_QUEUE_LIMIT; index += 1) {
      enqueueIntake({ ...draft, id: `raw-${index}`, grade: 'Raw', gradingCompany: null });
    }
    const before = readIntakeQueue();
    expect(before).toHaveLength(INTAKE_QUEUE_LIMIT);
    const extra = { ...draft, id: 'extra' };
    expect(intakeQueueIssue(extra, before)).toMatch(/full/);
    expect(enqueueIntake(extra)).toEqual(before);
    expect(readIntakeQueue().some(row => row.id === 'raw-0')).toBe(true);
  });

  it('rejects duplicate slab certs but keeps different graders and raw copies distinct', () => {
    enqueueIntake(draft);
    expect(slabIdentity(draft)).toBe('PSA:12345678');
    const duplicate = { ...draft, id: 'duplicate', player: 'Another title' };
    expect(intakeQueueIssue(duplicate, readIntakeQueue())).toMatch(/already queued/);
    expect(enqueueIntake(duplicate)).toHaveLength(1);
    expect(enqueueIntake({ ...duplicate, gradingCompany: 'BGS' })).toHaveLength(2);
    expect(enqueueIntake({ ...duplicate, id: 'raw-copy', gradingCompany: null, grade: 'Raw' })).toHaveLength(3);
  });

  it('keeps the public-demo queue separate from a collector queue', () => {
    const mode = vi.spyOn(demoSession, 'isPublicDemoSession').mockReturnValue(false);
    try {
      enqueueIntake(draft);
      mode.mockReturnValue(true);
      expect(readIntakeQueue()).toEqual([]);
      enqueueIntake({ ...draft, id: 'public-demo' });
      expect(readIntakeQueue()[0]?.id).toBe('public-demo');
      mode.mockReturnValue(false);
      expect(readIntakeQueue().map(row => row.id)).toEqual([draft.id]);
      mode.mockReturnValue(true);
      clearIntakeQueue();
      mode.mockReturnValue(false);
      expect(readIntakeQueue()).toHaveLength(1);
    } finally {
      mode.mockRestore();
    }
  });

  it('exports the reviewed identity, purchase and placement data without exporting a demo valuation', () => {
    const rows = enqueueIntake({
      ...draft,
      player: 'Player, "Nickname"',
      parallel: 'Silver',
      storageLocation: '=HYPERLINK("example")',
    });
    const csv = buildIntakeManifest(rows);
    expect(csv).toContain('"Parallel","Card number"');
    expect(csv).toContain('"Player, ""Nickname"""');
    expect(csv).toContain('"Silver","150"');
    expect(csv).toContain(`"12345678","'=HYPERLINK(""example"")"`);
    expect(csv).toContain('"400","2026-12-01","Yes"');
    expect(csv).not.toContain('1850');
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(readIntakeQueue()).toEqual(rows);
  });

});
