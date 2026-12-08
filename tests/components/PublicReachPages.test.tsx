import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import MarketBriefPage from '../../pages/MarketBriefPage';
import PublicCardPage from '../../pages/PublicCardPage';

function renderCard(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/c/:slug" element={<PublicCardPage />} />
        <Route path="/signup" element={<p>Signup</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('public card page', () => {
  it('shows the demo estimate, confidence, comps, and a track link', () => {
    renderCard('/c/riley-greene-2019-silver-499-psa-9');
    expect(screen.getByRole('heading', { name: /riley greene/i })).toBeInTheDocument();
    expect(screen.getByRole('status').textContent?.toLowerCase()).toContain('demo');
    expect(screen.getAllByText(/of 5/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/comps/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/demo estimate/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/not a psa population report/i)).toBeInTheDocument();
    const track = screen.getByRole('link', { name: /track this card/i });
    expect(track).toHaveAttribute('href', expect.stringContaining('signup?track=riley-greene-2019-silver-499-psa-9'));
    expect(document.title).toContain('Riley Greene');
    const description = document.head.querySelector('meta[name="description"]');
    expect(description?.getAttribute('content')?.toLowerCase()).toContain('demo estimate');
    const canonical = document.head.querySelector('link[rel="canonical"]');
    expect(canonical?.getAttribute('href')).toContain('/c/riley-greene-2019-silver-499-psa-9');
    const og = document.head.querySelector('meta[property="og:title"]');
    expect(og?.getAttribute('content')).toContain('Riley Greene');
    const ld = document.getElementById('msi-public-jsonld')?.textContent ?? '';
    expect(ld.toLowerCase()).toContain('demo estimate');
    expect(ld).not.toMatch(/"@type":"Offer"/);
    expect(document.body.querySelector('svg')).toBeNull();
  });

  it('does not invent a price for an unknown slug', () => {
    renderCard('/c/not-a-card');
    expect(screen.getByRole('heading', { name: /not on the demo tape/i })).toBeInTheDocument();
    expect(screen.queryByText(/\$/)).not.toBeInTheDocument();
    expect(document.getElementById('msi-public-jsonld')).toBeNull();
  });
});

describe('market brief page', () => {
  it('shows demo indexes, movers, an empty hot list, and an unsent email preview', () => {
    render(
      <MemoryRouter>
        <MarketBriefPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: /weekly market brief/i })).toBeInTheDocument();
    expect(screen.getByRole('status').textContent?.toLowerCase()).toContain('demo');
    expect(screen.getAllByText(/nba rookies/i).length).toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: /movers up/i })).toBeInTheDocument();
    expect(screen.getAllByText(/demo hot and cold calls/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Buy|Watch|Sell/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/this preview is not sent/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/no message is sent/i)).toBeInTheDocument();
    expect(document.title.toLowerCase()).toContain('demo');
  });
});
