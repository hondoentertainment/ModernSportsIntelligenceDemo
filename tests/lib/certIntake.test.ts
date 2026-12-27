import { describe, expect, it } from 'vitest';
import { detectIntakeCompany, lookupSlabCert } from '../../lib/intake/certIntake';
import { intakeDraftToCard } from '../../lib/intake/intakeQueue';

describe('cert intake', () => {
  it('detects BGS and SGC prefixes and otherwise keeps the requested company', () => {
    expect(detectIntakeCompany('BGS 0012345678').company).toBe('BGS');
    expect(detectIntakeCompany('sgc:99887766').company).toBe('SGC');
    expect(detectIntakeCompany('12345678', 'PSA').company).toBe('PSA');
  });

  it('resolves a seeded PSA cert and says it is not a live check', async () => {
    const result = await lookupSlabCert('12345678', 'PSA');
    expect(result.card?.player).toBe('Shohei Ohtani');
    expect(result.card?.parallel).toBe('Unknown');
    expect(result.mock).toBe(true);
    expect(result.honestyLabel).toMatch(/not a live PSA/i);
  });

  it('labels a BGS adapter miss as a simulated result', async () => {
    const result = await lookupSlabCert('BGS 5551212', 'PSA');
    expect(result.company).toBe('BGS');
    expect(result.mock).toBe(true);
    expect(result.honestyLabel).toMatch(/simulated BGS adapter \(demo\)/i);
    expect(result.honestyLabel).toMatch(/not a live BGS/i);
    if (result.card) expect(result.card.gradingCompany).toBe('BGS');
  });

  it('keeps a demo UPC ungraded and does not store the barcode as a cert', async () => {
    const result = await lookupSlabCert('887521123456', 'PSA');
    expect(result.card?.gradingCompany).toBeNull();
    expect(result.card?.grade).toBe('Raw');
    expect(result.certNumber).toBeUndefined();
    expect(result.honestyLabel).toMatch(/not a live product/i);
    if (!result.card || result.certNumber) return;
    const card = intakeDraftToCard({
      id: 'upc-1',
      player: result.card.player,
      year: result.card.year,
      manufacturer: result.card.manufacturer,
      set: result.card.set,
      cardNumber: result.card.cardNumber,
      sport: result.card.sport,
      league: result.card.league,
      grade: result.card.grade,
      gradingCompany: result.card.gradingCompany,
      purchasePrice: 20,
      purchaseDate: '2026-12-01',
      compUsd: result.card.compUsd,
      honestyLabel: result.honestyLabel,
      mock: true,
    });
    expect(card.isGraded).toBe(false);
    expect(card.certNumber).toBeUndefined();
    expect(card.gradingCompany).toBeUndefined();
  });

  it('rejects a short SGC number without calling it live', async () => {
    const result = await lookupSlabCert('SGC 12', 'SGC');
    expect(result.card).toBeNull();
    expect(result.honestyLabel).toMatch(/not a live cert check/i);
  });
});
