import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { store } from '../../lib/dal/syncStore';
import { gradingStorageKey } from '../../lib/grading/submissionTracker';
import GradingTrackerPage from '../../pages/GradingTrackerPage';
import { makeCard } from '../helpers';

const updateCard = vi.hoisted(() => vi.fn(async () => true));
const initializeFullInventory = vi.hoisted(() => vi.fn(async () => {}));

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'demo-user' }, isDemoMode: true, loading: false }),
}));

vi.mock('../../lib/utils/useSupabaseInventory', () => ({
  useSupabaseInventory: () => ({
    inventory: [makeCard({ id: '5', player: 'Julio Rodriguez', year: 2019, set: 'Paper', isGraded: false })],
    targets: [],
    loading: false,
    updateCard,
    initializeFullInventory,
  }),
}));

beforeEach(() => {
  store.remove(gradingStorageKey('demo-user'));
});

describe('GradingTrackerPage', () => {
  it('shows the demo seed and writes a returned grade onto the book', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <GradingTrackerPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: /grading tracker/i })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/demo/i);
    expect(screen.getByRole('heading', { name: 'Julio Rodriguez' })).toBeInTheDocument();
    expect(screen.getByText(/confidence [1-5] of 5/i)).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader', { name: 'ROI' }).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: /mark julio rodriguez returned/i }));
    await user.selectOptions(screen.getByLabelText(/returned grade/i), '10');
    await user.type(screen.getByLabelText(/^cert number$/i), '99887766');
    await user.click(screen.getByRole('button', { name: /save return/i }));

    expect(updateCard).toHaveBeenCalledWith(
      '5',
      expect.objectContaining({ isGraded: true, gradingCompany: 'PSA', grade: '10', certNumber: '99887766' }),
    );
    expect(await screen.findByText(/returned 10/i)).toBeInTheDocument();
    expect(initializeFullInventory).not.toHaveBeenCalled();
  });

  it('leaves the return open when the book rejects the grade', async () => {
    updateCard.mockResolvedValueOnce(false);
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <GradingTrackerPage />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: /mark julio rodriguez returned/i }));
    await user.click(screen.getByRole('button', { name: /save return/i }));

    expect(await screen.findByText(/return is still open/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /mark julio rodriguez returned/i })).toBeInTheDocument();
  });
});
