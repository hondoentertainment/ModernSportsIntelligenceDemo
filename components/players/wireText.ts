import type { Milestone, PlayerEventKind, PlayerProfile } from '../../lib/players/playerWire';

export function longDay(iso: string): string {
  return new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function money(value: number): string {
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: value < 10 ? 2 : 0 });
}

export const EVENT_TONE: Record<PlayerEventKind, string> = {
  debut: 'border-brand-lime/40 bg-brand-lime/10 text-brand-lime',
  called_up: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300',
  returned: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300',
  sent_down: 'border-amber-300/40 bg-amber-300/10 text-amber-200',
  injured: 'border-rose-300/40 bg-rose-300/10 text-rose-200',
  traded: 'border-sky-300/40 bg-sky-300/10 text-sky-200',
  signed: 'border-sky-300/40 bg-sky-300/10 text-sky-200',
  free_agent: 'border-slate-400/40 bg-slate-400/10 text-slate-200',
};

export function milestoneWhen(row: Milestone): string {
  if (!row.expected) return '';
  if ('season' in row.expected) return `during the ${row.expected.season} season`;
  const date = new Date(`${row.expected.date}T12:00:00Z`);
  const part = date.getUTCDate() <= 10 ? 'early' : date.getUTCDate() <= 20 ? 'mid' : 'late';
  const month = date.toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });
  return `around ${part} ${month} ${date.getUTCFullYear()}`;
}

export function profileLine(profile: PlayerProfile): string {
  return [
    profile.position,
    profile.team,
    profile.age ? `age ${profile.age}` : null,
    profile.debut ? `in the majors since ${profile.debut.slice(0, 4)}` : 'not in the majors yet',
  ]
    .filter(Boolean)
    .join(' · ');
}
