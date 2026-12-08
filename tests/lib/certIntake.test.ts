import { describe, expect, it } from 'vitest';
import { detectIntakeCompany, lookupSlabCert } from '../../lib/intake/certIntake';

describe('cert intake', () => {
  it('detects BGS and SGC prefixes and otherwise keeps the requested company', () => {
    expect(detectIntakeCompany('BGS 0012345678').company).toBe('BGS');
    expect(detectIntakeCompany('sgc:99887766').company).toBe('SGC');
    expect(detectIntakeCompany('12345678', 'PSA').company).toBe('PSA');
  });

  it('resolves a seeded PSA cert and says it is not a live check', async () => {
    const result = await lookupSlabCert('12345678', 'PSA');
    expect(result.card?.player).toBe('Shohei Ohtani');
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

  it('rejects a short SGC number without calling it live', async () => {
    const result = await lookupSlabCert('SGC 12', 'SGC');
    expect(result.card).toBeNull();
    expect(result.honestyLabel).toMatch(/simulated SGC/i);
  });
});
