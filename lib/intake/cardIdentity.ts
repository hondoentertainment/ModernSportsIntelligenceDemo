import { z } from 'zod';
import type { ScanCatalogCard } from './scanCatalog';

export const identitySports = ['Baseball', 'Basketball', 'Football', 'Hockey', 'Soccer'] as const;
export const identityLeagues = ['MLB', 'MiLB', 'NBA', 'NFL', 'Other'] as const;
export const identityGraders = ['PSA', 'BGS', 'SGC'] as const;

export const cardIdentitySchema = z.object({
  player: z.string().trim().min(1).max(80),
  year: z.number().int().min(1900).max(2100),
  manufacturer: z.string().trim().min(1).max(48),
  set: z.string().trim().min(1).max(80),
  parallel: z.string().trim().min(1).max(80),
  cardNumber: z.string().trim().min(1).max(24),
  sport: z.enum(identitySports),
  league: z.enum(identityLeagues),
  gradingCompany: z.enum(identityGraders).nullable(),
  grade: z.string().trim().min(1).max(12),
}).strict().refine(row => row.gradingCompany ? !/^raw$/i.test(row.grade) : /^raw$/i.test(row.grade), {
  message: 'Select a grader and grade, or Raw without a grader.',
}).refine(row => [row.player, row.manufacturer, row.set, row.cardNumber, row.grade].every(knownIdentityField), {
  message: 'Printed player, manufacturer, set, card number and grade must be known.',
});

export type CardIdentity = z.infer<typeof cardIdentitySchema>;
export type IdentityEvidence = Partial<Record<keyof CardIdentity, string | number | null>>;

export function normalizeIdentity(value: unknown): string {
  return String(value ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function normalizedNumber(value: unknown): string {
  return normalizeIdentity(value).replace(/^#\s*/, '');
}

export function knownIdentityField(value: unknown): boolean {
  const normalized = normalizeIdentity(value);
  return Boolean(normalized && !['unknown', 'unknown (not recorded)', 'not recorded', 'n/a', 'na', 'unreadable', 'unknown player', 'unknown set'].includes(normalized));
}

export const VARIANT_FIELDS = ['player', 'year', 'manufacturer', 'set', 'parallel', 'cardNumber'] as const;

export function exactVariantKey(identity: CardIdentity): string | null {
  if (!VARIANT_FIELDS.every(field => knownIdentityField(identity[field]))) return null;
  return JSON.stringify(VARIANT_FIELDS.map(field => field === 'cardNumber' ? normalizedNumber(identity[field]) : normalizeIdentity(identity[field])));
}

export function gradeLabel(identity: Pick<CardIdentity, 'grade' | 'gradingCompany'>): string {
  return identity.gradingCompany ? `${identity.gradingCompany} ${identity.grade.trim()}` : 'Raw';
}

/** Strict corroboration: partial evidence ranks for review, conflicting fields never match. */
export function rankVariantEvidence(evidence: IdentityEvidence, catalog: readonly ScanCatalogCard[]) {
  return catalog.flatMap(card => {
    const supplied = VARIANT_FIELDS.filter(field => knownIdentityField(evidence[field]));
    const matched = supplied.filter(field => field === 'cardNumber'
      ? normalizedNumber(evidence[field]) === normalizedNumber(card[field])
      : normalizeIdentity(evidence[field]) === normalizeIdentity(card[field]));
    const conflicts = supplied.filter(field => !matched.includes(field));
    if (conflicts.length || matched.length < 2 || !matched.includes('player')) return [];
    const exact = matched.length === VARIANT_FIELDS.length;
    return [{ card, matched, missing: VARIANT_FIELDS.filter(field => !supplied.includes(field)), exact }];
  }).sort((a, b) => Number(b.exact) - Number(a.exact) || b.matched.length - a.matched.length || a.card.id.localeCompare(b.card.id));
}

const visionText = (limit: number) => z.string().trim().min(1).max(limit).nullable().optional();
const visionSchema = z.object({
  player: visionText(80), year: z.number().int().min(1900).max(2100).nullable().optional(),
  manufacturer: visionText(48), set: visionText(80), parallel: visionText(80), cardNumber: visionText(24),
  sport: z.enum(identitySports).nullable().optional(), league: z.enum(identityLeagues).nullable().optional(),
  gradingCompany: z.enum(identityGraders).nullable().optional(), grade: visionText(12),
}).strict();

export function parseVisionEvidence(text: string): IdentityEvidence | null {
  if (text.length > 12000) return null;
  try {
    const cleaned = text.trim().replace(/^\x60\x60\x60(?:json)?\s*/i, '').replace(/\s*\x60\x60\x60$/, '');
    const parsed = visionSchema.safeParse(JSON.parse(cleaned));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function cardPhotoParts(dataUrl: string): { mimeType: string; data: string } | null {
  // Stay well below the serverless request-size limit, and never accept URLs or SVG.
  if (dataUrl.length > 3_000_000) return null;
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  return match?.[1] && match[2] && match[2].length >= 16 ? { mimeType: match[1], data: match[2] } : null;
}
