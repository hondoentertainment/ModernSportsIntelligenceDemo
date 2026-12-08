/**
 * Seeded photo-match catalog for scan intake.
 * Ranking is a stable hash of the captured frame against this list.
 * It is not a vision model and does not call a paid API.
 */
import type { League, Sport } from '../../types';

export const PHOTO_MATCH_DISCLOSURE =
  'Demo catalog match from a seeded card list. Not a live vision model, and not Market Movers or Sports Card Investor parity.';

export interface ScanCatalogCard {
  id: string;
  player: string;
  year: number;
  manufacturer: string;
  set: string;
  parallel: string;
  cardNumber: string;
  sport: Sport;
  league: League;
  grade: string;
  gradingCompany: 'PSA' | 'BGS' | 'SGC' | null;
  compUsd: number;
}

export interface PhotoCandidate {
  card: ScanCatalogCard;
  score: number;
  confidenceLabel: string;
  /** 1–99 demo match strength. Not a vision-model probability. */
  matchConfidence: number;
}

export const SCAN_CATALOG: readonly ScanCatalogCard[] = [
  {
    id: 'ohtani-2018-update-psa10',
    player: 'Shohei Ohtani',
    year: 2018,
    manufacturer: 'Topps',
    set: 'Update',
    cardNumber: '150',
    parallel: 'Base',
    sport: 'Baseball',
    league: 'MLB',
    grade: '10',
    gradingCompany: 'PSA',
    compUsd: 1850,
  },
  {
    id: 'trout-2011-update-psa9',
    player: 'Mike Trout',
    year: 2011,
    manufacturer: 'Topps',
    set: 'Update',
    cardNumber: 'US175',
    parallel: 'Base',
    sport: 'Baseball',
    league: 'MLB',
    grade: '9',
    gradingCompany: 'PSA',
    compUsd: 920,
  },
  {
    id: 'judge-2022-chrome-psa10',
    player: 'Aaron Judge',
    year: 2022,
    manufacturer: 'Topps',
    set: 'Chrome',
    cardNumber: '99',
    parallel: 'Refractor',
    sport: 'Baseball',
    league: 'MLB',
    grade: '10',
    gradingCompany: 'PSA',
    compUsd: 640,
  },
  {
    id: 'tatum-2024-prizm-bgs95',
    player: 'Jayson Tatum',
    year: 2024,
    manufacturer: 'Panini',
    set: 'Prizm',
    cardNumber: '281',
    parallel: 'Silver',
    sport: 'Basketball',
    league: 'NBA',
    grade: '9.5',
    gradingCompany: 'BGS',
    compUsd: 220,
  },
  {
    id: 'wembanyama-2023-prizm-psa10',
    player: 'Victor Wembanyama',
    year: 2023,
    manufacturer: 'Panini',
    set: 'Prizm',
    cardNumber: '136',
    parallel: 'Base',
    sport: 'Basketball',
    league: 'NBA',
    grade: '10',
    gradingCompany: 'PSA',
    compUsd: 1480,
  },
  {
    id: 'mahomes-2017-prizm-sgc10',
    player: 'Patrick Mahomes',
    year: 2017,
    manufacturer: 'Panini',
    set: 'Prizm',
    cardNumber: '269',
    parallel: 'Silver',
    sport: 'Football',
    league: 'NFL',
    grade: '10',
    gradingCompany: 'SGC',
    compUsd: 3100,
  },
  {
    id: 'stroud-2023-optic-raw',
    player: 'CJ Stroud',
    year: 2023,
    manufacturer: 'Panini',
    set: 'Optic',
    cardNumber: '201',
    parallel: 'Base',
    sport: 'Football',
    league: 'NFL',
    grade: 'Raw',
    gradingCompany: null,
    compUsd: 42,
  },
  {
    id: 'elly-2024-chrome-psa10',
    player: 'Elly De La Cruz',
    year: 2024,
    manufacturer: 'Topps',
    set: 'Chrome',
    cardNumber: '15',
    parallel: 'Refractor',
    sport: 'Baseball',
    league: 'MLB',
    grade: '10',
    gradingCompany: 'PSA',
    compUsd: 450,
  },
];

function hashToken(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Rank seeded cards for a captured frame. The same frame always returns the same order. */
export function rankPhotoCandidates(imageToken: string, limit = 4): PhotoCandidate[] {
  const token = imageToken.trim();
  if (token.length < 16) return [];
  const sample =
    token.length > 4000 ? `${token.slice(0, 2000)}|${token.slice(-2000)}|${token.length}` : token;
  const ranked = SCAN_CATALOG.map(card => ({
    card,
    score: hashToken(`${sample}|${card.id}`) % 1000,
    confidenceLabel: 'Demo catalog match',
    matchConfidence: 0,
  })).sort((a, b) => b.score - a.score || a.card.player.localeCompare(b.card.player));
  const top = ranked[0]?.score ?? 0;
  return ranked.slice(0, Math.max(1, Math.min(limit, SCAN_CATALOG.length))).map((row, index) => {
    const relative = top > 0 ? row.score / top : 0;
    const matchConfidence = Math.max(1, Math.min(99, Math.round(relative * 100 - index * 4)));
    return { ...row, matchConfidence };
  });
}

/** Manual catalog search when the frame match is the wrong parallel. */
export function searchCatalog(query: string, limit = 6): PhotoCandidate[] {
  const trimmed = query.trim();
  const tokens = trimmed.toLowerCase().split(/\s+/).filter(Boolean);
  if (trimmed.length < 2) return [];
  const ranked: PhotoCandidate[] = [];
  for (const card of SCAN_CATALOG) {
    const hay =
      `${card.player} ${card.year} ${card.manufacturer} ${card.set} ${card.parallel} ${card.cardNumber}`.toLowerCase();
    const hits = tokens.filter(token => hay.includes(token)).length;
    if (hits === 0) continue;
    const matchConfidence = Math.max(1, Math.min(99, Math.round((hits / tokens.length) * 100)));
    ranked.push({
      card,
      score: matchConfidence,
      confidenceLabel: 'Manual catalog search',
      matchConfidence,
    });
  }
  ranked.sort(
    (a, b) => b.matchConfidence - a.matchConfidence || a.card.player.localeCompare(b.card.player)
  );
  return ranked.slice(0, Math.max(1, Math.min(limit, ranked.length || 1)));
}
