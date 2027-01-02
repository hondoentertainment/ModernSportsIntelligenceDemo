import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCard } from '../helpers';

const db = vi.hoisted(() => ({ cards: [] as unknown[], bulkUpsertCards: vi.fn(async () => true) }));

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'collector-1' } }) }));
vi.mock('../../lib/supabase', async (original) => ({
  ...(await original<typeof import('../../lib/supabase')>()),
  isDemoMode: false,
}));
vi.mock('../../lib/supabaseData', async (original) => ({
  ...(await original<typeof import('../../lib/supabaseData')>()),
  fetchCards: vi.fn(async () => db.cards),
  fetchTargets: vi.fn(async () => []),
  bulkUpsertCards: db.bulkUpsertCards,
}));
vi.mock('../../lib/utils/migration', () => ({ needsMigration: () => false, migrateToSupabase: vi.fn() }));

import { useSupabaseInventory } from '../../lib/utils/useSupabaseInventory';

describe('a signed-in collection', () => {
  beforeEach(() => db.bulkUpsertCards.mockClear());

  it('keeps its own cards when a page opens', async () => {
    db.cards = [makeCard({ id: 'mine' })];
    const { result } = renderHook(() => useSupabaseInventory());
    await waitFor(() => expect(result.current.inventory.map((card) => card.id)).toEqual(['mine']));
    await act(() => result.current.initializeFullInventory({ auto: true }));
    await act(() => result.current.initializeFullInventory());
    expect(result.current.inventory.map((card) => card.id)).toEqual(['mine']);
    expect(db.bulkUpsertCards).not.toHaveBeenCalled();
  });

  it('stays empty until the collector asks for demo cards', async () => {
    db.cards = [];
    const { result } = renderHook(() => useSupabaseInventory());
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(() => result.current.initializeFullInventory({ auto: true }));
    expect(result.current.inventory).toEqual([]);
    expect(db.bulkUpsertCards).not.toHaveBeenCalled();
  });
});
