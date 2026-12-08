import { describe, expect, it } from 'vitest';
import type { CardInventory } from '../../types';
import {
  DEMO_COLLECTR_CSV,
  DEMO_MOVERS_CSV,
  applyCollectionCsv,
  exportCollectionCsv,
  previewCollectionCsv,
} from '../../lib/collection/collectionCsv';

function card(overrides: Partial<CardInventory> = {}): CardInventory {
  return {
    id: 'judge',
    player: 'Aaron Judge',
    year: 2024,
    manufacturer: 'Topps',
    cardNumber: '1',
    set: 'Series 1',
    sport: 'Baseball',
    league: 'MLB',
    isAutographed: false,
    condition: 'Near Mint',
    isGraded: false,
    purchasePrice: 40,
    purchaseDate: '2024-06-01',
    currentValue: 80,
    status: 'active',
    notes: 'keep',
    ...overrides,
  };
}

describe('collectionCsv', () => {
  it('round-trips commas, quotes, and spreadsheet formulas', () => {
    const book = [card({ player: 'Trout, Mike', notes: 'keep' }), card({ id: 'eq', player: '=1+1', currentValue: 5 })];
    const parsed = applyCollectionCsv(book, exportCollectionCsv(book));
    expect(parsed.error).toBeNull();
    expect(parsed.updated).toBe(2);
    const trout = parsed.inventory.find((row) => row.id === 'judge');
    expect(trout).toMatchObject({ player: 'Trout, Mike', currentValue: 80, notes: 'keep' });
    expect(parsed.inventory.find((row) => row.id === 'eq')?.player).toBe('=1+1');
  });

  it('updates a match, appends a new row, and keeps cards missing from the file', () => {
    const book = [card(), card({ id: 'other', player: 'Other' })];
    const exported = exportCollectionCsv([card({ currentValue: 99 })]);
    const parsed = applyCollectionCsv(book, `${exported}\n,Paul Skenes,2024,Topps,250,Series 1,Baseball,MLB,18,2024-06-01,30,active`);
    expect(parsed.error).toBeNull();
    expect(parsed.updated).toBe(1);
    expect(parsed.added).toBe(1);
    expect(parsed.inventory.find((row) => row.id === 'judge')?.currentValue).toBe(99);
    expect(parsed.inventory.find((row) => row.id === 'other')?.player).toBe('Other');
    expect(parsed.inventory.find((row) => row.player === 'Paul Skenes')).toMatchObject({ purchasePrice: 18, isGraded: false });
    expect(exported).toContain('99');
  });

  it('imports every data row inside the file size limit', () => {
    const header = exportCollectionCsv([]).split('\n')[0];
    const lines = [header];
    for (let i = 0; i < 201; i += 1) {
      lines.push(`n${i},Player ${i},2020,Topps,${i},Set,Baseball,MLB,1,2020-01-01,2,active`);
    }
    const parsed = applyCollectionCsv([], lines.join('\n'));
    expect(parsed.error).toBeNull();
    expect(parsed.added).toBe(201);
    expect(parsed.skipped).toBe(0);
  });

  it('round-trips realized P/L and imports a Market Movers-style demo file', () => {
    const sold = card({
      id: 'sold-trout',
      player: 'Mike Trout',
      status: 'sold',
      purchasePrice: 40,
      salePrice: 25,
      saleDate: '2026-02-01',
      realizedGainLoss: -15,
    });
    const parsed = applyCollectionCsv([sold], exportCollectionCsv([sold]));
    expect(parsed.error).toBeNull();
    expect(parsed.inventory.find((row) => row.id === 'sold-trout')).toMatchObject({
      salePrice: 25,
      saleDate: '2026-02-01',
      realizedGainLoss: -15,
      status: 'sold',
    });

    const imported = applyCollectionCsv([], DEMO_MOVERS_CSV);
    expect(imported.error).toBeNull();
    expect(imported.added).toBe(2);
    const ohtani = imported.inventory.find((row) => row.player === 'Shohei Ohtani');
    expect(ohtani).toMatchObject({
      year: 2018,
      manufacturer: 'Topps',
      cardNumber: '150',
      set: 'Update Base',
      grade: '10',
      isGraded: true,
      gradingCompany: 'PSA',
      purchasePrice: 900,
      currentValue: 1400,
      status: 'active',
    });
    const trout = imported.inventory.find((row) => row.player === 'Mike Trout');
    expect(trout).toMatchObject({
      grade: '9',
      gradingCompany: 'PSA',
      salePrice: 900,
      saleDate: '2026-01-15',
      realizedGainLoss: 500,
      status: 'sold',
    });
  });

  it('skips a movers row with a bad sale date and keeps a computed realized loss', () => {
    const text = [
      'Player,Year,Purchase Price,Purchase Date,Sale Price,Sale Date',
      'Bad Date,2020,10,2020-01-01,12,not-a-date',
      'Loss,2021,40,2021-01-01,25,2026-03-01',
    ].join('\n');
    const parsed = applyCollectionCsv([], text);
    expect(parsed.added).toBe(1);
    expect(parsed.skipped).toBe(1);
    expect(parsed.inventory[0]).toMatchObject({ player: 'Loss', realizedGainLoss: -15, status: 'sold' });
  });

  it('previews a Collectr export, flags the duplicate, and updates instead of adding a second copy', () => {
    const preview = previewCollectionCsv([], DEMO_COLLECTR_CSV);
    expect(preview.error).toBeNull();
    expect(preview.source).toBe('collectr');
    expect(preview.mapping.player).toBe('Card Name');
    expect(preview.rows[0]).toMatchObject({ player: 'Shohei Ohtani', year: 2018, action: 'add', duplicate: false });
    expect(preview.rows[1]?.duplicate).toBe(true);
    expect(preview.rows[1]?.confidence).toBeGreaterThanOrEqual(80);
    const imported = applyCollectionCsv([], DEMO_COLLECTR_CSV);
    expect(imported.added).toBe(1);
    expect(imported.updated).toBe(1);
    expect(imported.inventory.filter((row) => row.player === 'Shohei Ohtani')).toHaveLength(1);
  });

  it('marks a Market Movers row as a duplicate of a card already in the book', () => {
    const book = [card({ id: 'ohtani', player: 'Shohei Ohtani', year: 2018, cardNumber: '150', set: 'Update Base' })];
    const preview = previewCollectionCsv(book, DEMO_MOVERS_CSV);
    const ohtani = preview.rows.find((row) => row.player === 'Shohei Ohtani');
    expect(preview.source).toBe('market-movers');
    expect(ohtani?.duplicate).toBe(true);
    expect(ohtani?.confidence).toBeGreaterThanOrEqual(80);
    const imported = applyCollectionCsv(book, DEMO_MOVERS_CSV);
    expect(imported.updated).toBeGreaterThanOrEqual(1);
    expect(imported.inventory.filter((row) => row.player === 'Shohei Ohtani')).toHaveLength(1);
  });

  it('keeps distinct ids and sets that share a player, year, and number', () => {
    const text = [
      'id,player,year,manufacturer,cardNumber,set,sport,league,purchasePrice,purchaseDate,currentValue,status',
      'a,Aaron Judge,2024,Topps,1,Series 1,Baseball,MLB,40,2024-06-01,80,active',
      'b,Aaron Judge,2024,Topps,1,Chrome Refractor,Baseball,MLB,90,2024-06-01,120,active',
    ].join('\n');
    const imported = applyCollectionCsv([], text);
    expect(imported.error).toBeNull();
    expect(imported.added).toBe(2);
    expect(imported.inventory.map((row) => row.id).sort()).toEqual(['a', 'b']);
    expect(imported.inventory.map((row) => row.set).sort()).toEqual(['Chrome Refractor', 'Series 1']);

    const noIds = [
      'Player,Year,Set,Card #,Purchase Price,Purchase Date',
      'Aaron Judge,2024,Series 1,1,40,2024-06-01',
      'Aaron Judge,2024,Chrome Refractor,1,90,2024-06-01',
    ].join('\n');
    const separated = applyCollectionCsv([], noIds);
    expect(separated.added).toBe(2);
    expect(separated.inventory.map((row) => row.set).sort()).toEqual(['Chrome Refractor', 'Series 1']);
  });

  it('returns headers so an unrecognized player column can still be mapped', () => {
    const text = 'Athlete,Year,Cost,Bought\nAaron Judge,2024,40,2024-06-01';
    const preview = previewCollectionCsv([], text);
    expect(preview.error).toMatch(/columns/i);
    expect(preview.headers).toContain('Athlete');
    const mapped = previewCollectionCsv([], text, {
      ...preview.mapping,
      player: 'Athlete',
      year: 'Year',
      purchasePrice: 'Cost',
      purchaseDate: 'Bought',
    });
    expect(mapped.error).toBeNull();
    expect(mapped.rows[0]).toMatchObject({ player: 'Aaron Judge', year: 2024, action: 'add' });
    const applied = applyCollectionCsv([], text, mapped.mapping);
    expect(applied.added).toBe(1);
    expect(applied.inventory[0]?.player).toBe('Aaron Judge');
  });

  it('leaves the book alone when the file is not a collection export', () => {
    const book = [card()];
    const parsed = applyCollectionCsv(book, 'player,year\nA,2024');
    expect(parsed.error).toMatch(/columns/i);
    expect(parsed.inventory).toBe(book);
  });
});
