/**
 * HTML email preview for the weekly brief. Nothing in this module sends mail.
 */
import { escapeHtml } from '../htmlEscape';
import { formatUsd } from '../pricing/soldTape/format';
import { PUBLIC_SITE_ORIGIN } from './constants';
import { formatSignedPct, type MarketBrief } from './marketBrief';
import { canonicalUrl } from './publicMeta';

function cell(text: string): string {
  return `<td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-family:Georgia,serif;font-size:14px;color:#0f172a;">${escapeHtml(text)}</td>`;
}

function slugHref(slug: string | null, origin: string): string | null {
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  return canonicalUrl(`/c/${slug}`, origin);
}

function moverRows(rows: MarketBrief['gainers'], origin: string): string {
  if (rows.length === 0) return `<tr>${cell('None on this demo tape')}</tr>`;
  return rows
    .map((row) => {
      const href = slugHref(row.slug, origin);
      const name = href
        ? `<a href="${escapeHtml(href)}" style="color:#1d4ed8;">${escapeHtml(row.player)}</a>`
        : escapeHtml(row.player);
      return `<tr><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-family:Georgia,serif;font-size:14px;color:#0f172a;">${name}</td>${cell(formatSignedPct(row.changePct))}</tr>`;
    })
    .join('');
}

export function renderBriefEmail(brief: MarketBrief, origin: string = PUBLIC_SITE_ORIGIN): string {
  const indexRows = brief.indexes
    .map((row) => {
      const change = row.supported ? formatSignedPct(row.changePct) : 'Off';
      const detail = row.supported ? `${row.cards} cards` : (row.reason ?? 'Not on this tape');
      return `<tr>${cell(row.name)}${cell(change)}${cell(detail)}</tr>`;
    })
    .join('');
  const players = brief.topPlayerIndexes
    .map((row) => `${escapeHtml(row.player)} ${escapeHtml(formatSignedPct(row.changePct))}`)
    .join(', ');
  const hotRows =
    brief.hotList.length === 0
      ? `<p style="font-family:Georgia,serif;font-size:14px;color:#334155;">${escapeHtml(brief.hotListNote)}</p>`
      : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${brief.hotList
          .map((row) => `<tr>${cell(row.name)}${cell(row.stance)}${cell(row.note)}</tr>`)
          .join('')}</table>`;
  const briefUrl = escapeHtml(canonicalUrl('/market-brief', origin));
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MSI weekly market brief (demo)</title>
</head>
<body style="margin:0;padding:24px;background:#f8fafc;color:#0f172a;">
  <p style="display:inline-block;margin:0 0 12px;padding:4px 8px;background:#ffe4e6;color:#9f1239;font-family:Georgia,serif;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;">Demo</p>
  <h1 style="font-family:Georgia,serif;font-size:28px;margin:0 0 8px;">Weekly market brief</h1>
  <p style="font-family:Georgia,serif;font-size:14px;color:#334155;margin:0 0 16px;">${escapeHtml(brief.weekLabel)}. This preview is not sent.</p>
  <p style="font-family:Georgia,serif;font-size:14px;color:#334155;">Breadth ${escapeHtml(String(brief.breadth.advancing))} advancing, ${escapeHtml(String(brief.breadth.declining))} declining, ${escapeHtml(String(brief.breadth.unchanged))} unchanged. Volume ${escapeHtml(String(brief.volume.sales))} sales, ${escapeHtml(formatUsd(brief.volume.dollars))}, over ${escapeHtml(String(brief.volume.windowDays))} demo-clock days.</p>
  <h2 style="font-family:Georgia,serif;font-size:18px;">Indexes</h2>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${indexRows}</table>
  <p style="font-family:Georgia,serif;font-size:14px;color:#334155;">Player indexes on the tape: ${escapeHtml(String(brief.playerIndexCount))}. Largest moves: ${players || 'n/a'}.</p>
  <h2 style="font-family:Georgia,serif;font-size:18px;">Movers up</h2>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${moverRows(brief.gainers, origin)}</table>
  <h2 style="font-family:Georgia,serif;font-size:18px;">Movers down</h2>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${moverRows(brief.losers, origin)}</table>
  <h2 style="font-family:Georgia,serif;font-size:18px;">Hot list</h2>
  ${hotRows}
  <p style="font-family:Georgia,serif;font-size:13px;color:#475569;">${escapeHtml(brief.disclosure)}</p>
  <p style="font-family:Georgia,serif;font-size:13px;"><a href="${briefUrl}" style="color:#1d4ed8;">Open the demo brief</a></p>
</body>
</html>`;
}
