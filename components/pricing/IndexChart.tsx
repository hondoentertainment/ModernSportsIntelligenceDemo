interface Point {
  date: string;
  level: number;
}

interface Props {
  points: readonly Point[];
  label: string;
}

export default function IndexChart({ points, label }: Props) {
  if (points.length < 2) {
    return <p className="text-[11px] text-slate-500">Not enough demo sales to chart {label}.</p>;
  }
  const width = 320;
  const height = 96;
  const pad = 8;
  const levels = points.map((point) => point.level);
  const min = Math.min(...levels);
  const max = Math.max(...levels);
  const span = max - min || 1;
  const coords = points
    .map((point, index) => {
      const x = pad + (index / (points.length - 1)) * (width - pad * 2);
      const y = pad + (1 - (point.level - min) / span) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const last = points[points.length - 1];
  const first = points[0];
  return (
    <div>
      <svg
        role="img"
        aria-label={`${label} demo index from ${first?.level.toFixed(1)} to ${last?.level.toFixed(1)}`}
        viewBox={`0 0 ${width} ${height}`}
        className="h-24 w-full text-brand-lime"
      >
        <polyline fill="none" stroke="currentColor" strokeWidth="2" points={coords} />
      </svg>
      <p className="text-[10px] uppercase tracking-widest text-slate-500">
        {first?.date.slice(0, 10)} {first?.level.toFixed(1)} → {last?.date.slice(0, 10)} {last?.level.toFixed(1)}
      </p>
    </div>
  );
}
