/**
 * Collection CSV round-trip. Demo book only. No cloud import.
 */
import type { CardInventory, League, Sport } from '../../types';

export const CSV_DISCLOSURE =
  'CSV of this browser’s book, including realized P/L on sold rows. A file can use Collectr or Market Movers-style column names. This does not connect to Collectr, Market Movers, Card Ladder, or Sports Card Investor.';

export const DEMO_COLLECTR_CSV = [
  'Portfolio Name,Category,Set Name,Product Name,Card Number,Card Name,Variance,Grade,Purchase Price,Purchase Date,Quantity',
  'Main,Baseball,2018 Topps Update,Topps,150,Shohei Ohtani,Base,PSA 10,900,2024-03-01,1',
  'Main,Baseball,2018 Topps Update,Topps,150,Shohei Ohtani,Base,PSA 10,900,2024-03-01,1',
].join('\n');

export type CsvImportSource = 'msi' | 'market-movers' | 'collectr';

export const CSV_SOURCE_LABEL: Record<CsvImportSource, string> = {
  msi: 'MSI collection export',
  'market-movers': 'Market Movers-style export',
  collectr: 'Collectr export',
};

export const CSV_MAP_FIELDS = ['player', 'year', 'set', 'cardNumber', 'purchasePrice', 'purchaseDate'] as const;

export type CsvMapField = (typeof CSV_MAP_FIELDS)[number];

export type CsvColumnMapping = Record<CsvMapField, string | null>;

export const DEMO_MOVERS_CSV = [
  'Player,Year,Brand,Set,Card #,Parallel,Grade,Purchase Price,Purchase Date,Market Value,Sale Price,Sale Date,Realized P/L',
  'Shohei Ohtani,2018,Topps,Update,150,Base,PSA 10,900,2024-03-01,1400,,,',
  'Mike Trout,2011,Topps,Update,US175,Base,PSA 9,400,2020-06-01,700,900,2026-01-15,500',
].join('\n');

const COLUMNS = [
  'id',
  'player',
  'year',
  'manufacturer',
  'cardNumber',
  'set',
  'sport',
  'league',
  'purchasePrice',
  'purchaseDate',
  'currentValue',
  'status',
  'salePrice',
  'saleDate',
  'realizedGainLoss',
] as const;

const HEADER_ALIAS: Record<string, string> = {
  id: 'id',
  player: 'player',
  'player name': 'player',
  'card name': 'player',
  year: 'year',
  'card year': 'year',
  manufacturer: 'manufacturer',
  brand: 'manufacturer',
  'product name': 'manufacturer',
  cardnumber: 'cardNumber',
  'card number': 'cardNumber',
  'card #': 'cardNumber',
  number: 'cardNumber',
  set: 'set',
  'card set': 'set',
  'set name': 'set',
  parallel: 'parallel',
  variation: 'parallel',
  variance: 'parallel',
  variant: 'parallel',
  sport: 'sport',
  category: 'sport',
  league: 'league',
  grade: 'grade',
  grader: 'grader',
  purchaseprice: 'purchasePrice',
  'purchase price': 'purchasePrice',
  cost: 'purchasePrice',
  'cost basis': 'purchasePrice',
  'price paid': 'purchasePrice',
  purchasedate: 'purchaseDate',
  'purchase date': 'purchaseDate',
  acquired: 'purchaseDate',
  'date acquired': 'purchaseDate',
  'date added': 'purchaseDate',
  currentvalue: 'currentValue',
  'current value': 'currentValue',
  'market value': 'currentValue',
  'market price': 'currentValue',
  value: 'currentValue',
  status: 'status',
  saleprice: 'salePrice',
  'sale price': 'salePrice',
  saledate: 'saleDate',
  'sale date': 'saleDate',
  realizedgainloss: 'realizedGainLoss',
  'realized p/l': 'realizedGainLoss',
  'realized pl': 'realizedGainLoss',
  realized: 'realizedGainLoss',
};

const SPORTS = new Set<Sport>(['Baseball', 'Basketball', 'Football', 'Hockey', 'Soccer']);
const LEAGUES = new Set<League>(['MLB', 'MiLB', 'NBA', 'NFL', 'Other']);
const STATUSES = new Set(['active', 'sold', 'consignment']);

const LEAGUE_FOR: Record<Sport, League> = {
  Baseball: 'MLB',
  Basketball: 'NBA',
  Football: 'NFL',
  Hockey: 'Other',
  Soccer: 'Other',
};

export interface CsvApplyResult {
  inventory: CardInventory[];
  applied: number;
  added: number;
  updated: number;
  skipped: number;
  error: string | null;
}

function csvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

function unescapeCell(value: string): string {
  if (value.startsWith("'") && /^[=+\-@]/.test(value.slice(1))) return value.slice(1);
  return value;
}

export function exportCollectionCsv(cards: CardInventory[]): string {
  const lines = [COLUMNS.join(',')];
  for (const card of cards) {
    const cells = COLUMNS.map((column) => csvCell(String(card[column] ?? '')));
    lines.push(cells.join(','));
  }
  return lines.join('\n');
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') {
      quoted = true;
      continue;
    }
    if (ch === ',') {
      row.push(cell);
      cell = '';
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(cell);
      cell = '';
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      continue;
    }
    cell += ch;
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((value) => value.length > 0)) rows.push(row);
  }
  return rows;
}

function money(value: string): number | null {
  const n = Number(value.replace(/[$,]/g, '').trim());
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000_000) return null;
  return Math.round(n * 100) / 100;
}

const IMPORTED_GRADERS = ['PSA', 'BGS', 'SGC', 'CSG', 'HGA'] as const;

function splitImportedGrade(
  raw: string,
): { grade: string; graded: boolean; company?: CardInventory['gradingCompany'] } | null {
  const trimmed = raw.trim().slice(0, 24);
  if (!trimmed) return null;
  if (/^raw$/i.test(trimmed)) return { grade: 'Raw', graded: false };
  const combined = trimmed.match(/^(PSA|BGS|SGC|CSG|HGA|CGC)\s*([0-9]+(?:\.[0-9]+)?)$/i);
  if (combined) {
    const company = combined[1]?.toUpperCase() ?? '';
    const grade = combined[2] ?? trimmed;
    const known = IMPORTED_GRADERS.find((name) => name === company);
    return { grade, graded: true, ...(known ? { company: known } : { company: 'Other' as const }) };
  }
  return { grade: trimmed.slice(0, 12), graded: /\d/.test(trimmed) };
}

function signedMoney(value: string): number | null {
  const n = Number(value.replace(/[$,]/g, '').trim());
  if (!Number.isFinite(n) || Math.abs(n) > 1_000_000_000) return null;
  return Math.round(n * 100) / 100;
}

function aliasKey(name: string): string | undefined {
  return HEADER_ALIAS[name.toLowerCase().replace(/\s+/g, ' ')];
}

export function detectCsvSource(headers: string[]): CsvImportSource {
  const names = headers.map((name) => name.trim().toLowerCase());
  if (names.includes('card name') || names.includes('portfolio name') || names.includes('set name') || names.includes('variance')) {
    return 'collectr';
  }
  if (names.includes('id') && names.includes('manufacturer') && names.includes('player')) return 'msi';
  return 'market-movers';
}

export function suggestColumnMapping(headers: string[]): CsvColumnMapping {
  const mapping = Object.fromEntries(CSV_MAP_FIELDS.map((field) => [field, null])) as CsvColumnMapping;
  headers.forEach((name) => {
    const key = aliasKey(name);
    if (key && (CSV_MAP_FIELDS as readonly string[]).includes(key) && mapping[key as CsvMapField] == null) {
      mapping[key as CsvMapField] = name.trim();
    }
  });
  return mapping;
}

function headerIndex(header: string[], mapping?: CsvColumnMapping): Record<string, number> | null {
  const names = header.map((cell) => cell.trim());
  if (!mapping && COLUMNS.every((column) => names.includes(column))) {
    return Object.fromEntries(names.map((name, i) => [name, i]));
  }
  const index: Record<string, number> = {};
  names.forEach((name, i) => {
    const key = aliasKey(name);
    if (key && index[key] == null) index[key] = i;
  });
  if (mapping) {
    for (const field of CSV_MAP_FIELDS) {
      const headerName = mapping[field];
      if (!headerName) {
        delete index[field];
        continue;
      }
      const at = names.findIndex((name) => name === headerName);
      if (at >= 0) index[field] = at;
      else delete index[field];
    }
  }
  if (index.player == null || index.purchasePrice == null) return null;
  if (index.year == null && index.set == null) return null;
  return index;
}

function normToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function inferredYear(explicit: string, setName: string, player: string): number | null {
  const direct = Number(explicit.trim());
  if (Number.isInteger(direct) && direct >= 1900 && direct <= 2100) return direct;
  const match = `${setName} ${player}`.match(/\b(?:19|20)\d{2}\b/);
  if (!match) return null;
  const year = Number(match[0]);
  return year >= 1900 && year <= 2100 ? year : null;
}

/** A fuzzy update needs this score. A shared player, year, and number is not enough. */
export const DUPLICATE_MATCH_AT = 96;

function gradeKey(value: string | undefined): { company: string; number: string } {
  const text = normToken(value ?? '');
  return {
    company: text.replace(/\d+(?:\.\d+)?/g, '').trim(),
    number: text.match(/\d+(?:\.\d+)?/)?.[0] ?? '',
  };
}

function gradesCompatible(left: string | undefined, right: string | undefined): boolean {
  const a = gradeKey(left);
  const b = gradeKey(right);
  if (!a.number || !b.number) return true;
  if (a.number !== b.number) return false;
  if (a.company && b.company && a.company !== b.company) return false;
  return true;
}

function setsCompatible(left: string, right: string): boolean {
  const a = normToken(left);
  const b = normToken(right);
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

export function matchConfidence(
  candidate: { player: string; year: number | null; cardNumber: string; set: string; grade?: string },
  card: { player: string; year: number; cardNumber: string; set: string; grade?: string },
): number {
  if (!candidate.player || normToken(candidate.player) !== normToken(card.player)) return 0;
  const yearOk = candidate.year != null && candidate.year === card.year;
  const numberOk = Boolean(candidate.cardNumber) && normToken(candidate.cardNumber) === normToken(card.cardNumber);
  if (!yearOk || !numberOk) return 0;
  if (!setsCompatible(candidate.set, card.set)) return 0;
  if (!gradesCompatible(candidate.grade, card.grade)) return 0;
  return DUPLICATE_MATCH_AT;
}

function uniqueId(used: Set<string>, player: string, year: number): string {
  const slug = player.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'card';
  let id = `csv-${year}-${slug}`;
  let n = 2;
  while (used.has(id)) {
    id = `csv-${year}-${slug}-${n}`;
    n += 1;
  }
  used.add(id);
  return id;
}

export interface CsvPreviewRow {
  line: number;
  player: string;
  year: number | null;
  set: string;
  cardNumber: string;
  confidence: number;
  duplicate: boolean;
  action: 'add' | 'update' | 'skip';
  note: string;
}

export interface CsvImportPreview {
  source: CsvImportSource;
  headers: string[];
  mapping: CsvColumnMapping;
  rows: CsvPreviewRow[];
  ready: number;
  duplicates: number;
  skipped: number;
  error: string | null;
}

function parseConfidence(player: string, year: number | null, setName: string, cardNumber: string): number {
  return (player ? 40 : 0) + (year ? 25 : 0) + (setName ? 20 : 0) + (cardNumber ? 15 : 0);
}

export function previewCollectionCsv(
  existing: CardInventory[],
  text: string,
  mapping?: CsvColumnMapping,
): CsvImportPreview {
  const emptyMapping = suggestColumnMapping([]);
  const fail = (error: string): CsvImportPreview => ({
    source: 'market-movers',
    headers: [],
    mapping: mapping ?? emptyMapping,
    rows: [],
    ready: 0,
    duplicates: 0,
    skipped: 0,
    error,
  });
  if (text.length > 80_000) return fail('CSV is too large for this demo.');
  const rows = parseCsv(text);
  if (rows.length < 2) return fail('CSV needs a header and one row.');
  const headers = rows[0].map((cell) => cell.trim());
  const resolved = mapping ?? suggestColumnMapping(headers);
  const index = headerIndex(headers, mapping ? resolved : undefined);
  if (!index) return { ...fail('Missing collection columns.'), headers, mapping: resolved, source: detectCsvSource(headers) };
  const seen = existing.map((card) => ({ ...card }));
  const previewRows: CsvPreviewRow[] = [];
  rows.slice(1).forEach((raw, offset) => {
    const cell = (name: string) => {
      const at = index[name];
      if (at == null) return '';
      return unescapeCell((raw[at] ?? '').trim());
    };
    const player = cell('player').slice(0, 80);
    const setName = cell('set').slice(0, 80);
    const parallel = cell('parallel').slice(0, 40);
    const set = parallel && setName && !setName.toLowerCase().includes(parallel.toLowerCase())
      ? `${setName} ${parallel}`.trim().slice(0, 80)
      : setName;
    const year = inferredYear(cell('year'), set, player);
    const cardNumber = cell('cardNumber').slice(0, 20);
    const grade = cell('grade').slice(0, 24);
    const rowId = cell('id').slice(0, 80);
    const purchasePrice = money(cell('purchasePrice'));
    const purchaseDate = cell('purchaseDate');
    const valid = Boolean(player) && year != null && purchasePrice != null && /^\d{4}-\d{2}-\d{2}$/.test(purchaseDate);
    const knownId = rowId ? seen.find((card) => card.id === rowId) : undefined;
    const identity = valid && !rowId
      ? seen
          .map((card) => ({ card, confidence: matchConfidence({ player, year, cardNumber, set, grade }, card) }))
          .filter((row) => row.confidence >= DUPLICATE_MATCH_AT)
          .sort((a, b) => b.confidence - a.confidence)[0]
      : undefined;
    if (!valid) {
      previewRows.push({
        line: offset + 2,
        player,
        year,
        set,
        cardNumber,
        confidence: parseConfidence(player, year, set, cardNumber),
        duplicate: false,
        action: 'skip',
        note: 'Needs a player, year, purchase price, and YYYY-MM-DD date.',
      });
      return;
    }
    if (knownId || identity) {
      previewRows.push({
        line: offset + 2,
        player,
        year,
        set,
        cardNumber,
        confidence: knownId ? 100 : (identity?.confidence ?? 0),
        duplicate: true,
        action: 'update',
        note: knownId
          ? 'Matches the same id already in this book.'
          : 'Matches a card already in this book or earlier in the file.',
      });
      return;
    }
    const confidence = parseConfidence(player, year, set, cardNumber);
    previewRows.push({
      line: offset + 2,
      player,
      year,
      set,
      cardNumber,
      confidence,
      duplicate: false,
      action: 'add',
      note: 'New row.',
    });
    seen.push({
      id: rowId || `preview-${offset}`,
      player,
      year,
      manufacturer: 'Unknown',
      cardNumber,
      set,
      grade: grade || undefined,
      sport: 'Baseball',
      league: 'MLB',
      isAutographed: false,
      condition: 'Near Mint',
      isGraded: false,
      purchasePrice,
      purchaseDate,
      status: 'active',
    });
  });
  return {
    source: detectCsvSource(headers),
    headers,
    mapping: resolved,
    rows: previewRows,
    ready: previewRows.filter((row) => row.action !== 'skip').length,
    duplicates: previewRows.filter((row) => row.duplicate).length,
    skipped: previewRows.filter((row) => row.action === 'skip').length,
    error: null,
  };
}

export function applyCollectionCsv(existing: CardInventory[], text: string, mapping?: CsvColumnMapping): CsvApplyResult {
  const fail = (error: string): CsvApplyResult => ({
    inventory: existing,
    applied: 0,
    added: 0,
    updated: 0,
    skipped: 0,
    error,
  });
  if (text.length > 80_000) return fail('CSV is too large for this demo.');
  const rows = parseCsv(text);
  if (rows.length < 2) return fail('CSV needs a header and one row.');
  const header = rows[0].map((cell) => cell.trim());
  const index = headerIndex(header, mapping);
  if (!index) return fail('Missing collection columns.');
  const byId = new Map(existing.map((card) => [card.id, { ...card }]));
  const used = new Set(byId.keys());
  let added = 0;
  let updated = 0;
  let skipped = 0;
  for (const raw of rows.slice(1)) {
    const cell = (name: string) => {
      const at = index[name];
      if (at == null) return '';
      return unescapeCell((raw[at] ?? '').trim());
    };
    const player = cell('player').slice(0, 80);
    const parallelEarly = cell('parallel').slice(0, 40);
    const setEarly = cell('set').slice(0, 80);
    const year = inferredYear(cell('year'), `${setEarly} ${parallelEarly}`, player);
    const purchasePrice = money(cell('purchasePrice'));
    const purchaseDate = cell('purchaseDate');
    const sportRaw = cell('sport') as Sport;
    const sport = SPORTS.has(sportRaw) ? sportRaw : 'Baseball';
    const leagueRaw = cell('league') as League;
    const league = LEAGUES.has(leagueRaw) ? leagueRaw : LEAGUE_FOR[sport];
    const statusRaw = cell('status');
    const status = STATUSES.has(statusRaw) ? (statusRaw as CardInventory['status']) : 'active';
    if (!player || year == null || purchasePrice == null || !/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)) {
      skipped += 1;
      continue;
    }
    const currentRaw = cell('currentValue');
    const parsedCurrent = currentRaw === '' ? undefined : money(currentRaw);
    if (parsedCurrent === null) {
      skipped += 1;
      continue;
    }
    const currentValue = parsedCurrent;
    const saleRaw = cell('salePrice');
    const salePrice = saleRaw === '' ? undefined : money(saleRaw);
    if (saleRaw !== '' && salePrice == null) {
      skipped += 1;
      continue;
    }
    const saleDateRaw = cell('saleDate');
    if (saleDateRaw && !/^\d{4}-\d{2}-\d{2}$/.test(saleDateRaw)) {
      skipped += 1;
      continue;
    }
    const realizedRaw = cell('realizedGainLoss');
    const realizedParsed = realizedRaw === '' ? undefined : signedMoney(realizedRaw);
    if (realizedRaw !== '' && realizedParsed == null) {
      skipped += 1;
      continue;
    }
    const parallel = parallelEarly;
    const setName = setEarly;
    const set = parallel && !setName.toLowerCase().includes(parallel.toLowerCase())
      ? `${setName} ${parallel}`.trim().slice(0, 80)
      : setName;
    const gradeRaw = cell('grade');
    const graderRaw = cell('grader');
    const combinedGrade = graderRaw && gradeRaw && !gradeRaw.toLowerCase().includes(graderRaw.toLowerCase())
      ? `${graderRaw} ${gradeRaw}`
      : gradeRaw;
    const importedGrade = splitImportedGrade(combinedGrade);
    const statusCell = cell('status');
    const resolvedStatus = statusCell
      ? status
      : salePrice != null
        ? 'sold'
        : status;
    const realizedGainLoss =
      realizedParsed != null
        ? realizedParsed
        : salePrice != null
          ? Math.round((salePrice - purchasePrice) * 100) / 100
          : undefined;
    const patch: Partial<CardInventory> = {
      player,
      year,
      manufacturer: cell('manufacturer').slice(0, 80) || 'Unknown',
      cardNumber: cell('cardNumber').slice(0, 20),
      set,
      sport,
      league,
      purchasePrice,
      purchaseDate,
      currentValue,
      status: resolvedStatus,
    };
    if (salePrice != null) patch.salePrice = salePrice;
    if (saleDateRaw) patch.saleDate = saleDateRaw;
    if (realizedGainLoss != null) patch.realizedGainLoss = realizedGainLoss;
    if (importedGrade) {
      patch.grade = importedGrade.grade;
      patch.isGraded = importedGrade.graded;
      if (importedGrade.company) patch.gradingCompany = importedGrade.company;
    }
    const id = cell('id').slice(0, 80);
    const found = id ? byId.get(id) : undefined;
    const identity = found || id
      ? undefined
      : [...byId.values()]
          .map((card) => ({
            card,
            confidence: matchConfidence(
              { player, year, cardNumber: patch.cardNumber || '', set, grade: patch.grade },
              card,
            ),
          }))
          .filter((row) => row.confidence >= DUPLICATE_MATCH_AT)
          .sort((a, b) => b.confidence - a.confidence)[0];
    if (found) {
      byId.set(id, { ...found, ...patch });
      updated += 1;
    } else if (identity) {
      byId.set(identity.card.id, { ...identity.card, ...patch, id: identity.card.id });
      updated += 1;
    } else {
      const nextId = id && !used.has(id) ? id : uniqueId(used, player, year);
      used.add(nextId);
      const created: CardInventory = {
        id: nextId,
        player,
        year,
        manufacturer: patch.manufacturer || 'Unknown',
        cardNumber: patch.cardNumber || '',
        set,
        sport,
        league,
        isAutographed: false,
        condition: 'Near Mint',
        isGraded: patch.isGraded === true,
        purchasePrice,
        purchaseDate,
        currentValue,
        status: resolvedStatus,
      };
      if (patch.salePrice != null) created.salePrice = patch.salePrice;
      if (patch.saleDate) created.saleDate = patch.saleDate;
      if (patch.realizedGainLoss != null) created.realizedGainLoss = patch.realizedGainLoss;
      if (patch.grade) created.grade = patch.grade;
      if (patch.gradingCompany) created.gradingCompany = patch.gradingCompany;
      byId.set(nextId, created);
      added += 1;
    }
  }
  if (added + updated === 0) return fail('No rows imported.');
  return {
    inventory: [...byId.values()],
    applied: added + updated,
    added,
    updated,
    skipped,
    error: null,
  };
}
