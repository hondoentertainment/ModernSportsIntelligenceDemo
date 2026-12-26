import {
  cardIdentitySchema, exactVariantKey, knownIdentityField, normalizeIdentity, normalizedNumber, VARIANT_FIELDS,
  type CardIdentity, type IdentityEvidence,
} from './cardIdentity';
import { makeDugoutManifest, parseDugoutManifest, type Placement, type DealerRecord } from './dealerOperations';

const fields = [...VARIANT_FIELDS, 'gradingCompany', 'grade'] as const;
type Field = typeof fields[number];
type Outcome = 'exact' | 'partial' | 'conflict' | 'unavailable';

export interface RecognitionMeasurement {
  sample: number;
  outcome: Outcome;
  matchingFields: number;
  missingFields: Field[];
  conflictingFields: Field[];
  analysisSeconds: number;
  reviewSeconds: number;
  manualSeconds: number;
  finalOutcome: 'corrected_or_confirmed' | 'rejected';
}

export function compareRecognition(truth: CardIdentity, evidence: IdentityEvidence | null) {
  const result: { outcome: Outcome; matchingFields: number; missingFields: Field[]; conflictingFields: Field[] } =
    { outcome: 'unavailable', matchingFields: 0, missingFields: [], conflictingFields: [] };
  if (!exactVariantKey(truth)) throw new Error('Ground truth must include complete printed variant identity.');
  if (!evidence) return { ...result, missingFields: [...fields] };
  for (const field of fields) {
    // Raw is explicit only when the model identified Raw, not simply when a grader was omitted.
    const actual = field === 'gradingCompany' && evidence.gradingCompany === null &&
      normalizeIdentity(evidence.grade) === 'raw' ? 'Raw' : evidence[field];
    const expected = field === 'gradingCompany' && truth.gradingCompany === null ? 'Raw' : truth[field];
    if (!knownIdentityField(actual)) result.missingFields.push(field);
    else if ((field === 'cardNumber' ? normalizedNumber(actual) : normalizeIdentity(actual)) ===
      (field === 'cardNumber' ? normalizedNumber(expected) : normalizeIdentity(expected))) result.matchingFields++;
    else result.conflictingFields.push(field);
  }
  result.outcome = result.conflictingFields.length ? 'conflict' : result.missingFields.length ? 'partial' : 'exact';
  return result;
}

function positive(value: number): boolean {
  return Number.isFinite(value) && value > 0 && value <= 3600;
}

export function createRecognitionMeasurement(
  sample: number, truth: CardIdentity, evidence: IdentityEvidence | null,
  timing: { analysisSeconds: number; reviewSeconds: number; manualSeconds: number },
  finalOutcome: RecognitionMeasurement['finalOutcome'],
): RecognitionMeasurement {
  if (!Number.isSafeInteger(sample) || sample < 1 || sample > 500 ||
      !Object.values(timing).every(positive)) throw new Error('Provide actual positive timings (seconds, at most one hour).');
  return { sample, ...compareRecognition(truth, evidence), ...timing, finalOutcome };
}

export function recognitionPilotSummary(rows: readonly RecognitionMeasurement[]) {
  const distinct = new Set(rows.map(row => row.sample));
  const count = rows.length;
  const exact = rows.filter(row => row.outcome === 'exact').length;
  const unresolved = rows.filter(row => row.finalOutcome === 'rejected').length;
  const failed = rows.filter(row => row.outcome === 'unavailable').length;
  const assistedSeconds = rows.reduce((sum, row) => sum + row.analysisSeconds + row.reviewSeconds, 0);
  const manualSeconds = rows.reduce((sum, row) => sum + row.manualSeconds, 0);
  const exactRate = count ? exact / count : null;
  return {
    total: count, exact, exactRate, partial: rows.filter(row => row.outcome === 'partial').length,
    conflicts: rows.filter(row => row.outcome === 'conflict').length, failed, unresolved,
    assistedSeconds, manualSeconds,
    secondsSaved: count ? manualSeconds - assistedSeconds : null,
    reductionRate: manualSeconds > 0 ? (manualSeconds - assistedSeconds) / manualSeconds : null,
    expansionGateMet: count >= 500 && distinct.size === count && exactRate != null && exactRate >= 0.95 &&
      unresolved === 0 && failed === 0 && manualSeconds > 0 && assistedSeconds / manualSeconds <= 0.3,
    // This is an engineering gate, not proof of general accuracy or license approval.
    engineeringGateMet: count >= 50 && distinct.size === count && exactRate != null &&
      exactRate >= 0.95 && unresolved === 0 && failed === 0 && assistedSeconds < manualSeconds,
  };
}

/** Convert independently observed printed fields to a CardDugout placement.
 * Do not copy any identity, certificate, or location from the expected book. */
export function observedPlacement(
  recordId: string, identity: CardIdentity, physicalLocation: string, certNumber: string, now = new Date(),
): Placement | null {
  if (!cardIdentitySchema.safeParse(identity).success) return null;
  const id = recordId.trim();
  const slot = physicalLocation.trim();
  const cert = certNumber.trim();
  if (!id || id.length > 150 || !slot || slot.length > 100 || cert.length > 80) return null;
  if (identity.gradingCompany && !cert) return null;
  if (!identity.gradingCompany && cert) return null;
  const row: DealerRecord = {
    recordId: id, origin: 'holding', player: identity.player, year: identity.year,
    manufacturer: identity.manufacturer, set: identity.set, parallel: identity.parallel,
    cardNumber: identity.cardNumber, sport: identity.sport, league: identity.league,
    grader: identity.gradingCompany, grade: identity.grade, cert: cert || null,
    location: slot, cost: null, status: 'active', disclosure: 'Independent manual observation',
  };
  const manifest = makeDugoutManifest([row], now);
  return parseDugoutManifest(JSON.stringify(manifest))?.records[0] ?? null;
}
