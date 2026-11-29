/**
 * Two small, dependency-free SVG charts, coloured from the design tokens so
 * they follow the theme. Each carries a text alternative for screen readers.
 * Adapted from the charts in the author's K-Note project.
 */

export interface Slice {
  key: string;
  label: string;
  value: number;
  color: string;
}

export function Donut({ slices, label, size = 132 }: { slices: Slice[]; label: string; size?: number }) {
  const total = slices.reduce((n, s) => n + s.value, 0);
  const stroke = Math.round(size * 0.16);
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const arcs = slices
    .filter((s) => s.value > 0)
    .map((s) => ({ s, len: total ? (s.value / total) * circ : 0 }))
    .map((a, i, all) => ({ ...a, start: all.slice(0, i).reduce((n, x) => n + x.len, 0) }));
  return (
    <div className="donut">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${label}: ${slices.map((s) => `${s.label} ${s.value}`).join(', ') || 'no data'}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={stroke} />
        {arcs.map(({ s, len, start }) => (
          <circle
            key={s.key}
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={s.color}
            strokeWidth={stroke}
            strokeDasharray={`${len} ${circ - len}`}
            strokeDashoffset={-start}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        ))}
        <text x="50%" y="48%" textAnchor="middle" className="donut-total">
          {total}
        </text>
        <text x="50%" y="63%" textAnchor="middle" className="donut-label">
          {label}
        </text>
      </svg>
      <ul className="legend" style={{ flexDirection: 'column', gap: 6, listStyle: 'none', margin: 0, padding: 0 }}>
        {slices.map((s) => (
          <li key={s.key}>
            <i style={{ background: s.color }} />
            {s.label} <strong className="num">{s.value}</strong>
            {total > 0 && <span className="faint"> · {Math.round((s.value / total) * 100)}%</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface Bar {
  key: string;
  label: string;
  value: number;
  display: string;
  color: string;
}

export function HBars({ bars, label }: { bars: Bar[]; label: string }) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <ul className="hbars" aria-label={label}>
      {bars.map((b) => (
        <li key={b.key}>
          <span className="hbar-label">{b.label}</span>
          <span className="hbar-track" aria-hidden="true">
            <span className="hbar-fill" style={{ width: `${Math.max(2, (b.value / max) * 100)}%`, background: b.color }} />
          </span>
          <span className="hbar-value num">{b.display}</span>
        </li>
      ))}
    </ul>
  );
}
