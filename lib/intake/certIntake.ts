/**
 * Slab cert intake. PSA uses the existing adapter path (demo catalog first,
 * then psaAdapter). BGS and SGC use the existing grading adapters.
 * Mock results are always labeled. This module does not flip VITE_FF_REAL_*.
 */
import { bgsAdapter, sgcAdapter, type BGSCertResult } from '../integrations/bgsAdapter';
import { resolveScanIdentifier, type ResolvedScanCard } from '../utils/certScanResolver';
import type { ScanCatalogCard } from './scanCatalog';

export type IntakeCompany = 'PSA' | 'BGS' | 'SGC';

export interface CertIntakeHit {
  company: IntakeCompany;
  identifier: string;
  card: ScanCatalogCard;
  certNumber: string;
  mock: boolean;
  honestyLabel: string;
}

export interface CertIntakeMiss {
  company: IntakeCompany;
  identifier: string;
  card: null;
  mock: boolean;
  honestyLabel: string;
  error: string;
}

export type CertIntakeResult = CertIntakeHit | CertIntakeMiss;

const BGS_PREFIX = /^(?:bgs|beckett)[:\s#-]*(\d{5,12})$/i;
const SGC_PREFIX = /^sgc[:\s#-]*(\d{5,12})$/i;

export function detectIntakeCompany(
  raw: string,
  fallback: IntakeCompany = 'PSA'
): {
  company: IntakeCompany;
  identifier: string;
} {
  const trimmed = String(raw ?? '').trim();
  const bgs = trimmed.match(BGS_PREFIX);
  if (bgs?.[1]) return { company: 'BGS', identifier: bgs[1] };
  const sgc = trimmed.match(SGC_PREFIX);
  if (sgc?.[1]) return { company: 'SGC', identifier: sgc[1] };
  return { company: fallback, identifier: trimmed };
}

function cardFromPartial(
  partial: NonNullable<ResolvedScanCard['card']>,
  company: IntakeCompany,
  certNumber: string
): ScanCatalogCard {
  return {
    id: `${company.toLowerCase()}-${certNumber}`,
    player: partial.player || 'Unknown player',
    year: partial.year || new Date().getFullYear(),
    manufacturer: partial.manufacturer || 'Unknown',
    set: partial.set || 'Unknown set',
    cardNumber: partial.cardNumber || 'N/A',
    sport: partial.sport || 'Baseball',
    league: partial.league || 'MLB',
    grade: partial.grade || '10',
    gradingCompany: company,
    compUsd: typeof partial.currentValue === 'number' ? partial.currentValue : 0,
  };
}

function cardFromBgs(result: BGSCertResult, company: 'BGS' | 'SGC'): ScanCatalogCard {
  const year = result.year ? Number.parseInt(result.year, 10) : new Date().getFullYear();
  const player = result.player || 'Unknown player';
  const sport = /mahomes|stroud|allen|burrow/i.test(player)
    ? 'Football'
    : /lebron|luka|tatum|wembanyama|edwards/i.test(player)
      ? 'Basketball'
      : 'Baseball';
  const league = sport === 'Football' ? 'NFL' : sport === 'Basketball' ? 'NBA' : 'MLB';
  return {
    id: `${company.toLowerCase()}-${result.certNumber}`,
    player,
    year: Number.isFinite(year) ? year : new Date().getFullYear(),
    manufacturer: result.brand || 'Panini',
    set: result.set || 'Unknown set',
    cardNumber: result.cardNumber || 'N/A',
    sport,
    league,
    grade: result.grade || '9.5',
    gradingCompany: company,
    compUsd: 0,
  };
}

function mockLabel(company: IntakeCompany, live: boolean): string {
  if (live) return `Live ${company} adapter result. Confirm the slab before you buy.`;
  return `Simulated ${company} adapter (demo). Not a live cert check.`;
}

export async function lookupSlabCert(
  raw: string,
  requested: IntakeCompany = 'PSA'
): Promise<CertIntakeResult> {
  const detected = detectIntakeCompany(raw, requested);
  const company = detected.company;
  if (company === 'PSA') {
    const resolved = await resolveScanIdentifier(detected.identifier);
    if (!resolved.card) {
      return {
        company,
        identifier: resolved.identifier || detected.identifier,
        card: null,
        mock: true,
        honestyLabel: resolved.honestyLabel,
        error: resolved.error || 'No cert match.',
      };
    }
    const liveAdapter =
      resolved.source === 'psa_adapter' && /live PSA/i.test(resolved.honestyLabel);
    return {
      company,
      identifier: resolved.identifier,
      card: cardFromPartial(resolved.card, 'PSA', resolved.card.certNumber || resolved.identifier),
      certNumber: resolved.card.certNumber || resolved.identifier,
      mock: !liveAdapter,
      honestyLabel: resolved.honestyLabel,
    };
  }

  const adapter = company === 'BGS' ? bgsAdapter : sgcAdapter;
  const digits = detected.identifier.replace(/\D/g, '');
  if (digits.length < 5) {
    return {
      company,
      identifier: digits,
      card: null,
      mock: !adapter.isLive(),
      honestyLabel: mockLabel(company, adapter.isLive()),
      error: `Enter a ${company} cert number (at least 5 digits).`,
    };
  }
  try {
    const result = await adapter.verifyCert(digits);
    const live = adapter.isLive();
    return {
      company,
      identifier: digits,
      card: cardFromBgs(result, company),
      certNumber: result.certNumber || digits,
      mock: !live,
      honestyLabel: live
        ? mockLabel(company, true)
        : `Simulated ${company} adapter (demo). Mock result — not a live ${company} cert check.`,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      company,
      identifier: digits,
      card: null,
      mock: true,
      honestyLabel: `Simulated ${company} adapter (demo). Lookup failed.`,
      error: message,
    };
  }
}
