import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import FieldCompanionPanel from '../../components/shows/FieldCompanionPanel';
import type { TargetWatchlist } from '../../types';

const target: TargetWatchlist = {
  id: 't-ohtani',
  player: 'Shohei Ohtani',
  cardDescription: '2018 Topps Update',
  priority: 'High',
  targetPrice: 1500,
  sport: 'Baseball',
  league: 'MLB',
  status: 'active',
  createdAt: '2026-01-01',
};

const cache = {
  kind: 'msi-field-cache',
  disclosure: 'Demo snapshot saved on this device for offline read.',
  collection: [{ id: '11', player: 'Riley Greene', year: 2019, set: 'Silver /499', grade: 'PSA 9' }],
  shows: [{ id: 'nyc-monthly', name: 'NYC Monthly Card Meetup', city: 'New York', state: 'NY' }],
};

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, json: async () => cache })),
  );
});

describe('FieldCompanionPanel', () => {
  it('prices a demo cert, lists deals, and saves a recap', async () => {
    const user = userEvent.setup();
    render(<FieldCompanionPanel inventory={[]} targets={[target]} userId="panel-user" />);

    expect(screen.getByRole('heading', { name: /floor companion/i })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/demo/i);
    expect(screen.getByLabelText(/photograph the card/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/cert number/i), '12345678');
    await user.click(screen.getByRole('button', { name: /look up cert/i }));

    expect(await screen.findByText('Shohei Ohtani')).toBeInTheDocument();
    expect(screen.getByText(/confidence [1-5] of 5/i)).toBeInTheDocument();
    expect(screen.getByText('Open')).toBeInTheDocument();
    expect(screen.getByText('Target')).toBeInTheDocument();
    expect(screen.getByText('Walk-away')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/table ask/i), '1000');
    await user.click(screen.getByRole('button', { name: /save to recap/i }));
    expect(await screen.findByRole('heading', { name: /end of show/i })).toBeInTheDocument();
    expect(screen.getByText('Shohei Ohtani')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'List' }));
    expect(screen.getByRole('heading', { name: /deals shopping list/i })).toBeInTheDocument();
    expect(await screen.findByText(/NYC Monthly Card Meetup/)).toBeInTheDocument();
    expect(screen.getByText(/Riley Greene/)).toBeInTheDocument();
  });
});
