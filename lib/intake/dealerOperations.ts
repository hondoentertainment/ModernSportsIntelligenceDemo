import { z } from 'zod';
import type { CardInventory } from '../../types';
import type { IntakeDraft } from './intakeQueue';
import { knownIdentityField, normalizeIdentity, normalizedNumber, gradeLabel, cardIdentitySchema, type CardIdentity } from './cardIdentity';

export interface DealerRecord {
  recordId: string;
  origin: 'queue' | 'holding';
  player: string;
  year: number;
  manufacturer: string;
  set: string;
  parallel: string;
  cardNumber: string;
  sport: string;
  league: string;
  grader: string | null;
  grade: string;
  cert: string | null;
  location: string | null;
  cost: number | null;
  status: string;
  disclosure: string;
}

function noteField(notes: string | undefined, label: string): string | null {
  const field = notes?.split(/\r?\n/).map(line => line.trim()).find(line => line.startsWith(label + ':'));
  return field?.slice(label.length + 1).trim() || null;
}

function finiteCost(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

export function dealerRecords(inventory: readonly CardInventory[], queue: readonly IntakeDraft[]): DealerRecord[] {
  const holdings = inventory.filter(card => card.status !== 'sold').map((card): DealerRecord => ({
    recordId: card.id, origin: 'holding', player: card.player, year: card.year, manufacturer: card.manufacturer,
    set: card.set, parallel: noteField(card.notes, 'Parallel') ?? 'Unknown', cardNumber: card.cardNumber,
    sport: card.sport, league: card.league, grader: card.isGraded ? card.gradingCompany ?? null : null,
    grade: card.isGraded ? card.grade ?? 'Unknown' : 'Raw', cert: card.isGraded ? card.certNumber ?? null : null,
    location: noteField(card.notes, 'Box / slot'), cost: finiteCost(card.taxBasis ?? card.purchasePrice),
    status: card.status ?? 'active', disclosure: 'Recorded holding; review identity and condition before listing.',
  }));
  const heldIds = new Set(holdings.map(card => card.recordId));
  return [...holdings, ...queue.filter(card => !heldIds.has(card.id)).map((row): DealerRecord => ({
    recordId: row.id, origin: 'queue', player: row.player, year: row.year, manufacturer: row.manufacturer,
    set: row.set, parallel: row.parallel ?? 'Unknown', cardNumber: row.cardNumber, sport: row.sport, league: row.league,
    grader: row.grade.toLowerCase() === 'raw' ? null : row.gradingCompany,
    grade: row.grade, cert: row.gradingCompany && row.grade.toLowerCase() !== 'raw' ? row.certNumber ?? null : null,
    location: row.storageLocation ?? null, cost: finiteCost(row.purchasePrice), status: 'queued', disclosure: row.honestyLabel,
  }))];
}

export function recordIdentity(row: DealerRecord): CardIdentity | null {
  const parsed = cardIdentitySchema.safeParse({
    player: row.player, year: row.year, manufacturer: row.manufacturer, set: row.set, parallel: row.parallel,
    cardNumber: row.cardNumber, sport: row.sport, league: row.league, gradingCompany: row.grader, grade: row.grade,
  });
  return parsed.success ? parsed.data : null;
}

function variantIdentity(row: DealerRecord): string | null {
  const identity = [row.player, row.year, row.manufacturer, row.set, row.parallel, row.cardNumber, row.grader ?? 'Raw', row.grade];
  if (!identity.every(knownIdentityField)) return null;
  return JSON.stringify(identity.map((v, index) => index === 5 ? normalizedNumber(v) : normalizeIdentity(v)));
}

export const CARDDUGOUT_FORMAT = 'msi-carddugout-v1';
const placementSchema = z.object({
  recordId: z.string().min(1).max(150),
  label: z.string().min(1).max(400),
  variantKey: z.string().max(600).nullable(),
  slabKey: z.string().max(150).nullable(),
  location: z.string().max(100).nullable(),
}).strict();
const manifestSchema = z.object({
  format: z.literal(CARDDUGOUT_FORMAT),
  exportedAt: z.string().min(10).max(40),
  records: z.array(placementSchema).max(5000),
}).strict();

export type Placement = z.infer<typeof placementSchema>;
export type DugoutManifest = z.infer<typeof manifestSchema>;
export interface ReconciliationIssue { recordId: string; label: string; issue: string }

export function makeDugoutManifest(rows: readonly DealerRecord[], now = new Date()): DugoutManifest {
  // Consigned cards are not assumed to be in the dealer's physical box.
  return {
    format: CARDDUGOUT_FORMAT, exportedAt: now.toISOString(),
    records: rows.filter(row => row.status !== 'consignment').map(row => ({
      recordId: row.recordId, label: `${row.year} ${row.player} ${row.set} ${row.parallel} #${row.cardNumber}`,
      variantKey: variantIdentity(row),
      slabKey: row.grader && row.cert ? `${normalizeIdentity(row.grader)}:${normalizeIdentity(row.cert)}` : null,
      location: row.location,
    })),
  };
}

export function parseDugoutManifest(raw: string): DugoutManifest | null {
  if (raw.length > 2_000_000) return null;
  try {
    const parsed = manifestSchema.safeParse(JSON.parse(raw));
    return parsed.success && Number.isFinite(Date.parse(parsed.data.exportedAt)) ? parsed.data : null;
  } catch {
    return null;
  }
}

export function placementIssues(manifest: DugoutManifest): ReconciliationIssue[] {
  const ids = new Map<string, Placement>();
  const slabs = new Map<string, Placement>();
  const slots = new Map<string, Placement>();
  const issues: ReconciliationIssue[] = [];
  for (const row of manifest.records) {
    const add = (issue: string) => issues.push({ recordId: row.recordId, label: row.label, issue });
    const duplicate = (map: Map<string, Placement>, key: string, issue: string) => {
      const first = map.get(key);
      if (first) {
        add(issue);
        issues.push({ recordId: first.recordId, label: first.label, issue });
      } else map.set(key, row);
    };
    duplicate(ids, row.recordId, 'Duplicate record ID');
    if (!row.variantKey) add('Exact variant not established');
    else {
      // The v1 variant key includes grader as its seventh part. A graded copy
      // without a recorded certificate cannot establish physical identity.
      try {
        const key: unknown = JSON.parse(row.variantKey);
        if (!Array.isArray(key) || key.length !== 8 || !key.every(value => typeof value === 'string' && knownIdentityField(value) && value === normalizeIdentity(value)) ||
            (key[6] === 'raw') !== (key[7] === 'raw')) add('Unrecognized variant key');
        else if (key[6] !== 'raw' && !row.slabKey) add('Graded copy has no recorded certificate');
        else if (key[6] === 'raw' && row.slabKey) add('Raw copy has an unexpected slab certificate');
        else if (key[6] !== 'raw' && row.slabKey) {
          const slab = normalizeIdentity(row.slabKey);
          const prefix = key[6] + ':';
          if (!slab.startsWith(prefix) || !knownIdentityField(slab.slice(prefix.length))) add('Certificate does not match the recorded grader');
        }
      } catch {
        add('Unrecognized variant key');
      }
    }
    const slab = row.slabKey ? normalizeIdentity(row.slabKey) : null;
    if (slab) duplicate(slabs, slab, 'Duplicate slab certificate');
    const slot = row.location ? normalizeIdentity(row.location) : null;
    if (!slot) add('No physical location');
    else {
      duplicate(slots, slot, 'Shared physical slot; verify whether intentional');
    }
  }
  return issues;
}

export function reconcileDugout(expected: DugoutManifest, observed: DugoutManifest) {
  const issues = [...placementIssues(expected).map(issue => ({ ...issue, issue: 'Expected: ' + issue.issue })), ...placementIssues(observed)];
  const flagged = new Set(issues.map(issue => issue.recordId));
  const expectedById = new Map(expected.records.map(row => [row.recordId, row]));
  const observedById = new Map(observed.records.map(row => [row.recordId, row]));
  let matched = 0;
  const visited = new Set<string>();
  for (const row of expected.records) {
    if (visited.has(row.recordId)) continue;
    visited.add(row.recordId);
    const seen = observedById.get(row.recordId);
    const add = (issue: string) => issues.push({ recordId: row.recordId, label: row.label, issue });
    if (!seen) { add('Missing from observed scan'); continue; }
    if (!row.variantKey || row.variantKey !== seen.variantKey || row.slabKey !== seen.slabKey) {
      add('Card identity / slab mismatch or unresolved'); continue;
    }
    if (!row.location || normalizeIdentity(row.location) !== normalizeIdentity(seen.location)) {
      add('Location mismatch or unresolved'); continue;
    }
    if (flagged.has(row.recordId)) continue;
    matched += 1;
  }
  for (const row of observed.records) {
    if (!expectedById.has(row.recordId)) issues.push({ recordId: row.recordId, label: row.label, issue: 'Unexpected physical card' });
  }
  return { expected: expected.records.length, observed: observed.records.length, matched, issues };
}

export function listingDraft(row: DealerRecord) {
  const identity = recordIdentity(row);
  const grade = identity ? gradeLabel(identity) : [row.grader, row.grade].filter(Boolean).join(' ');
  const complete = Boolean(variantIdentity(row) && identity);
  const fullTitle = [row.year, row.manufacturer, row.set, row.player, '#'+row.cardNumber.replace(/^#/, ''), knownIdentityField(row.parallel) ? row.parallel : '', grade].filter(Boolean).join(' ');
  return {
    title: fullTitle.length <= 80 ? fullTitle : fullTitle.slice(0, 80).replace(/\s+\S*$/, ''),
    fullTitle, complete,
    description: [
      fullTitle,
      row.cert ? 'Recorded slab certificate: ' + row.cert + ' (not independently verified).' : '',
      'Review the actual card and photos for condition and identity. Confirm the variant, grade, and listing price before publishing.',
      !complete ? 'Incomplete identity — do not publish until corrected.' : '',
    ].filter(Boolean).join('\n\n'),
  };
}

export function portfolioAttribution(inventory: readonly CardInventory[], nowMs = Date.now()) {
  const totals = new Map<string, { sport: string; held: number; basis: number; markedBasis: number; markedValue: number; marked: number; unmarked: number; realized: number; realizedCount: number }>();
  for (const card of inventory) {
    const group = totals.get(card.sport) ?? { sport: card.sport, held: 0, basis: 0, markedBasis: 0, markedValue: 0, marked: 0, unmarked: 0, realized: 0, realizedCount: 0 };
    totals.set(card.sport, group);
    const basis = finiteCost(card.taxBasis ?? card.purchasePrice);
    if (card.status === 'sold') {
      if (typeof card.realizedGainLoss === 'number' && Number.isFinite(card.realizedGainLoss)) {
        group.realized += card.realizedGainLoss; group.realizedCount += 1;
      }
      continue;
    }
    group.held += 1;
    if (basis != null) group.basis += basis;
    const value = finiteCost(card.currentValue);
    const date = Date.parse(card.valuationTimestamp ?? card.lastValuationDate ?? '');
    const source = card.valuationSource;
    const demo = /demo|synthetic|simulat/i.test(`${card.notes ?? ''} ${card.pricingRationale ?? ''}`);
    const namedRecentMark = (source === 'ebay-api' || source === 'historical-comps') && !demo &&
      Number.isFinite(date) && date <= nowMs && nowMs - date <= 90 * 86400000;
    if (basis != null && value != null && namedRecentMark) {
      group.marked += 1; group.markedBasis += basis; group.markedValue += value;
    } else group.unmarked += 1;
  }
  return [...totals.values()].sort((a, b) => a.sport.localeCompare(b.sport)).map(group => ({
    ...group, markedContribution: group.markedValue - group.markedBasis,
  }));
}
