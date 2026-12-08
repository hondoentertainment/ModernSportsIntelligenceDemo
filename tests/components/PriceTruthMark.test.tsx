import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import PriceTruthMark from '../../components/pricing/PriceTruthMark';
import HowWePrice from '../../pages/HowWePrice';
import MarketIndexes from '../../pages/MarketIndexes';
import CardPriceDetail from '../../pages/CardPriceDetail';

describe('PriceTruthMark', () => {
  it('shows a demo badge, confidence, and the comps behind the mark', async () => {
    const user = userEvent.setup();
    render(<PriceTruthMark cardId="11" player="Riley Greene" grader="PSA" grade="9" />);

    expect(screen.getByRole('status', { name: /demo/i })).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: /^live$/i })).not.toBeInTheDocument();
    expect(screen.getByText(/confidence [1-5] of 5/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /price comps/i }));
    expect(screen.getAllByText(/accepted best offer/i).length).toBeGreaterThan(0);
    expect(screen.getByRole('list', { name: /outliers removed/i })).toHaveTextContent('$20,000');
    expect(screen.getByRole('region', { name: /price truth comps/i })).not.toHaveTextContent(/live market movers/i);
  });
});

describe('pricing pages', () => {
  it('explains the demo methodology without a live badge', () => {
    render(<HowWePrice />);
    expect(screen.getByRole('heading', { name: /how we price/i })).toBeInTheDocument();
    expect(screen.getAllByText(/demo_synthetic/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/not configured/i).length).toBeGreaterThan(0);
    expect(screen.queryByRole('status', { name: /^live$/i })).not.toBeInTheDocument();
  });

  it('charts category indexes and says Pokemon is off the catalog', () => {
    render(<MarketIndexes />);
    expect(screen.getByRole('heading', { name: /^indexes$/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /nba rookies/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /nfl qbs/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /vintage baseball/i })).toBeInTheDocument();
    expect(screen.getByText(/not in the catalog/i)).toBeInTheDocument();
  });

  it('opens the Riley Greene price detail', () => {
    render(
      <MemoryRouter initialEntries={['/cards/11']}>
        <Routes>
          <Route path="/cards/:cardId" element={<CardPriceDetail />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: /riley greene/i })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: /demo/i })).toBeInTheDocument();
    expect(screen.getAllByText(/accepted best offer/i).length).toBeGreaterThan(0);
  });
});
