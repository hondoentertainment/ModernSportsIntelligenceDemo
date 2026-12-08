/**
 * Collection CSV round-trip. Demo book only. No cloud import.
 */
import type { CardInventory, League, Sport } from '../../types';

export const CSV_DISCLOSURE =
  'CSV of this browser’s book, including realized P/L on sold rows. A demo file can use Market Movers-style column names. This does not connect to Market Movers, Card Ladder, or Sports Card Investor.';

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
  year: 'year',
  'card year': 'year',
  manufacturer: 'manufacturer',
  brand: 'manufacturer',
  cardnumber: 'cardNumber',
  'card number': 'cardNumber',
  'card #': 'cardNumber',
  number: 'cardNumber',
  set: 'set',
  'card set': 'set',
  parallel: 'parallel',
  variation: 'parallel',
  sport: 'sport',
  league: 'league',
  grade: 'grade',
  purchaseprice: 'purchasePrice',
  'purchase price': 'purchasePrice',
  cost: 'purchasePrice',
  'cost basis': 'purchasePrice',
  purchasedate: 'purchaseDate',
  'purchase date': 'purchaseDate',
  acquired: 'purchaseDate',
  'date acquired': 'purchaseDate',
  currentvalue: 'currentValue',
  'current value': 'currentValue',
  'market value': 'currentValue',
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

function headerIndex(header: string[]): Record<string, number> | null {
  const names = header.map(cell => cell.trim());
  if (COLUMNS.every(column => names.includes(column))) {
    return Object.fromEntries(names.map((name, i) => [name, i]));
  }
  const index: Record<string, number> = {};
  names.forEach((name, i) => {
    const key = HEADER_ALIAS[name.toLowerCase().replace(/\s+/g, ' ')];
    if (key && index[key] == null) index[key] = i;
  });
  if (index.player == null || index.year == null || index.purchasePrice == null) return null;
  return index;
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

export function applyCollectionCsv(existing: CardInventory[], text: string): CsvApplyResult {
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
  const index = headerIndex(header);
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
    const year = Number(cell('year'));
    const purchasePrice = money(cell('purchasePrice'));
    const purchaseDate = cell('purchaseDate');
    const sportRaw = cell('sport') as Sport;
    const sport = SPORTS.has(sportRaw) ? sportRaw : 'Baseball';
    const leagueRaw = cell('league') as League;
    const league = LEAGUES.has(leagueRaw) ? leagueRaw : LEAGUE_FOR[sport];
    const statusRaw = cell('status');
    const status = STATUSES.has(statusRaw) ? (statusRaw as CardInventory['status']) : 'active';
    if (!player || !Number.isInteger(year) || year < 1900 || year > 2100 || purchasePrice == null || !/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)) {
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
    const parallel = cell('parallel').slice(0, 40);
    const setName = cell('set').slice(0, 80);
    const set = parallel && !setName.toLowerCase().includes(parallel.toLowerCase())
      ? `${setName} ${parallel}`.trim().slice(0, 80)
      : setName;
    const importedGrade = splitImportedGrade(cell('grade'));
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
    const id = cell('id');
    const found = id ? byId.get(id) : undefined;
    if (found) {
      byId.set(id, { ...found, ...patch });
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
