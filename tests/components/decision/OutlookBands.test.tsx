import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import OutlookBands from '../../../components/decision/OutlookBands';

const NOW = Date.parse('2026-12-08T00:00:00.000Z');

describe('OutlookBands', () => {
  it('shows a 30- and 90-day range with confidence and no buy button', () => {
    render(<OutlookBands cardId="idx-wemby" nowMs={NOW} />);
    expect(screen.getByRole('region', { name: /outlook bands/i })).toBeInTheDocument();
    expect(screen.getByText(/30-day outlook/i)).toBeInTheDocument();
    expect(screen.getByText(/90-day outlook/i)).toBeInTheDocument();
    expect(screen.getAllByText(/confidence/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/not a recommendation to buy or sell/i).length).toBeGreaterThan(0);
    expect(screen.getByRole('status', { name: 'Demo' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^buy$/i })).not.toBeInTheDocument();
  });

  it('explains a missing card and an index that stays off', () => {
    render(<OutlookBands cardId="not-a-card" nowMs={NOW} compact />);
    expect(screen.getByText(/no demo-tape mark/i)).toBeInTheDocument();

    render(<OutlookBands mode="index" indexId="pokemon" nowMs={NOW} />);
    expect(screen.getByText(/catalog|off/i)).toBeInTheDocument();
  });
});
