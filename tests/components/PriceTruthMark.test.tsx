import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import PriceTruthMark from '../../components/pricing/PriceTruthMark';
import HowWePrice from '../../pages/HowWePrice';
import MarketIndexes from '../../pages/MarketIndexes';
import CardPriceDetail from '../../pages/CardPriceDetail';
import { clearCompReviews } from '../../lib/pricing/soldTape/exclusions';
import { FEATURE_CATALOG } from '../../lib/utils/featureCatalog';

beforeEach(() => {
  clearCompReviews();
});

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
    expect(screen.getByText(/why dropped/i)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /price truth comps/i })).not.toHaveTextContent(/live market movers/i);
  });

  it('recalculates the mark after a sale is marked wrong', async () => {
    const user = userEvent.setup();
    render(<PriceTruthMark cardId="11" player="Riley Greene" grader="PSA" grade="9" defaultOpen reviewable />);
    const before = screen.getByText(/comps mark/i).textContent;
    await user.click(screen.getByRole('button', { name: /wrong card, 2026-11-15/i }));
    expect(screen.getByText(/excluded on this device: wrong card/i)).toBeInTheDocument();
    expect(screen.getByText(/comps mark/i).textContent).not.toBe(before);
  });
});

describe('pricing pages', () => {
  it('explains the demo methodology without a live badge', () => {
    render(
      <MemoryRouter>
        <HowWePrice />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: /how we price/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /comp review/i })).toBeInTheDocument();
    expect(screen.getByText(/wrong parallel/i)).toBeInTheDocument();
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

  it('opens the card list, then Riley Greene, and does not publish a route template', async () => {
    const feature = FEATURE_CATALOG.find((row) => row.id === 'card-price-detail');
    expect(feature?.path).toBe('/cards');
    expect(feature?.path).not.toContain(':');

    const { unmount } = render(
      <MemoryRouter initialEntries={['/cards']}>
        <Routes>
          <Route path="/cards" element={<CardPriceDetail />} />
          <Route path="/cards/:cardId" element={<CardPriceDetail />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: /card prices/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /riley greene 2019/i })).toHaveAttribute('href', '/cards/11');
    unmount();

    render(
      <MemoryRouter initialEntries={['/cards/11']}>
        <Routes>
          <Route path="/cards" element={<CardPriceDetail />} />
          <Route path="/cards/:cardId" element={<CardPriceDetail />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: /riley greene/i })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: /demo/i })).toBeInTheDocument();
    expect(screen.getAllByText(/accepted best offer/i).length).toBeGreaterThan(0);
    expect(await screen.findByRole('region', { name: /sold-comp chart/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /other grades/i })).toBeInTheDocument();
    expect(await screen.findByText(/pop count/i)).toBeInTheDocument();
    expect(screen.getByText(/pop higher/i)).toBeInTheDocument();
    expect(screen.getByText(/total pop/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /liquidity/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /grading roi/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /confidence/i })).toBeInTheDocument();
    expect(screen.getByText(/why dropped/i)).toBeInTheDocument();
  });

  it('filters the card list and reports how many cards match', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/cards']}>
        <Routes>
          <Route path="/cards" element={<CardPriceDetail />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('status', { name: /showing 21 of 21 demo cards/i })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Sport'), 'Football');
    expect(screen.getByRole('status', { name: /showing 3 of 21 demo cards/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /riley greene/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /jayden daniels/i })).toBeInTheDocument();
  });
});
