import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import SoldCompsModal from '../../components/SoldCompsModal';
import CardGridItem from '../../components/collection/CardGridItem';
import { collectorCompsPatch, localDay, parseCollectorComps } from '../../lib/pricing/collectorComps';
import type { CardInventory } from '../../types';

const today = localDay();
const card = {
  id: '11',
  player: 'Riley Greene',
  year: 2022,
  manufacturer: 'Topps',
  cardNumber: '1',
  set: 'Topps Chrome',
  sport: 'Baseball',
  league: 'MLB',
  isAutographed: false,
  condition: 'PSA 10',
  grade: '10',
  gradingCompany: 'PSA',
  isGraded: true,
  purchasePrice: 50,
  purchaseDate: '2024-01-01',
  currentValue: 80,
  image: '',
  status: 'active',
} as CardInventory;

async function setup(onSave = vi.fn().mockResolvedValue(true)) {
  const onClose = vi.fn();
  render(<SoldCompsModal card={card} onClose={onClose} onSave={onSave} />);
  // The dialog takes focus one frame after it opens. Typing before that would lose keys.
  await waitFor(() => expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus());
  return { onClose, onSave };
}

describe('SoldCompsModal', () => {
  it('adds a typed sale and saves it as the card price', async () => {
    const user = userEvent.setup();
    const { onClose, onSave } = await setup();
    expect(screen.getByRole('button', { name: 'Save sales' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Sale date'), { target: { value: today } });
    await user.type(screen.getByLabelText('Price, USD'), '125');
    await user.click(screen.getByRole('button', { name: 'Add sale' }));
    expect(screen.getByText('Median $125 from 1 sale')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save sales' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ currentValue: 125, valuationSource: 'historical-comps' });
  });

  it('explains a missing price and adds nothing', async () => {
    const user = userEvent.setup();
    await setup();
    await user.click(screen.getByRole('button', { name: 'Add sale' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/dollar amount above zero/);
    expect(screen.queryByRole('list', { name: 'Sales on this card' })).not.toBeInTheDocument();
  });

  it('pastes several sales, flags another grade, and removes one', async () => {
    const user = userEvent.setup();
    await setup();
    fireEvent.change(screen.getByLabelText(/One sale per line/), {
      target: { value: `${today},100,eBay,PSA 10\n${today},120,eBay,PSA 9` },
    });
    fireEvent.click(screen.getByText('Add pasted sales'));
    expect(screen.getByText('Added 2 sales.')).toBeInTheDocument();
    expect(screen.getByText(/1 sale has a different grade/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: `Remove ${today} sale at $120` }));
    expect(screen.getByText('Median $100 from 1 sale')).toBeInTheDocument();
  });

  it('stays open with the sales when the save is refused', async () => {
    const user = userEvent.setup();
    const { onClose } = await setup(vi.fn().mockResolvedValue(false));
    fireEvent.change(screen.getByLabelText('Sale date'), { target: { value: today } });
    await user.type(screen.getByLabelText('Price, USD'), '125');
    await user.click(screen.getByRole('button', { name: 'Add sale' }));
    await user.click(screen.getByRole('button', { name: 'Save sales' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('These sales were not saved.');
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('a collection card with entered sales', () => {
  const props = {
    getRarityTier: () => 'Common',
    getTierStyles: () => ({ border: '', text: '', badge: '' }),
    isFavorite: () => false,
    toggleFavorite: vi.fn(),
    deleteCard: vi.fn(),
    setEditingAsset: vi.fn(),
    setIsAssetModalOpen: vi.fn(),
    handleAddToWatchlist: vi.fn(),
    handleUpdatePrice: vi.fn(),
    isPricing: null,
    getSparklineData: () => [1, 2, 3],
    getPriceTrend: () => 'up',
  };

  it('shows the demo-tape mark until the collector enters sales', () => {
    const onOpenSoldComps = vi.fn();
    const { rerender } = render(<CardGridItem {...props} card={card} onOpenSoldComps={onOpenSoldComps} />);
    expect(screen.getByTestId('price-truth')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Enter sold comps for Riley Greene' }));
    expect(onOpenSoldComps).toHaveBeenCalledWith(card);

    const { comps } = parseCollectorComps(card, `${today},100,eBay\n${today},120,eBay\n${today},140,eBay`);
    rerender(<CardGridItem {...props} card={{ ...card, ...collectorCompsPatch(comps) }} onOpenSoldComps={onOpenSoldComps} />);
    expect(screen.queryByTestId('price-truth')).not.toBeInTheDocument();
    expect(screen.getByText('Your comps')).toBeInTheDocument();
    expect(screen.queryByText('Live')).not.toBeInTheDocument();
    expect(screen.getAllByText('$120').length).toBeGreaterThan(0);
  });
});
