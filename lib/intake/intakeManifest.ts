import type { IntakeDraft } from './intakeQueue';

/** Protect text fields from spreadsheet formula execution, while preserving CSV quoting. */
function csvCell(value: string | number | undefined): string {
  let text = String(value ?? '');
  if (typeof value === 'string' && /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(text)) {
    text = "'" + text;
  }
  return '"' + text.replace(/"/g, '""') + '"';
}

/** A read-only handoff for reconciliation or physical box sorting, not a sales listing. */
export function buildIntakeManifest(rows: readonly IntakeDraft[]): string {
  const header = [
    'Queue ID', 'Player', 'Year', 'Manufacturer', 'Set', 'Parallel', 'Card number',
    'Sport', 'League', 'Grading company', 'Grade', 'Cert number', 'Box / slot',
    'Purchase price USD', 'Purchase date', 'Demo / mock', 'Match disclosure', 'Queued at',
  ];
  const data = rows.map(row => [
    row.id, row.player, row.year, row.manufacturer, row.set, row.parallel ?? 'Unknown',
    row.cardNumber, row.sport, row.league, row.gradingCompany ?? undefined, row.grade,
    row.gradingCompany && row.grade.toLowerCase() !== 'raw' ? row.certNumber : undefined,
    row.storageLocation, row.purchasePrice, row.purchaseDate, row.mock ? 'Yes' : 'No',
    row.honestyLabel, row.queuedAt,
  ]);
  return [header, ...data].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
