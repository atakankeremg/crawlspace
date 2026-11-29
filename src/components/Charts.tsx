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
  color?: string;
}

export function HBars({ bars, label }: { bars: Bar[]; label: string }) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <ul className="hbars" aria-label={label}>
      {bars.map((b) => (
        <li key={b.key}>
          <span className="hbar-label">{b.label}</span>
          <span className="hbar-track" aria-hidden="true">
            <span className="hbar-fill" style={{ width: `${Math.max(2, (b.value / max) * 100)}%`, background: b.color ?? 'var(--accent)' }} />
          </span>
          <span className="hbar-value num">{b.display}</span>
        </li>
      ))}
    </ul>
  );
}

export interface ColumnSeries {
  key: string;
  label: string;
  color: string;
}

/**
 * Grouped columns per period (e.g. revenue and costs per month), with a
 * visually hidden table carrying the same figures for screen readers.
 */
export function Columns({ points, series, label, format }: { points: { key: string; label: string; values: number[] }[]; series: ColumnSeries[]; label: string; format: (v: number) => string }) {
  const max = Math.max(1, ...points.flatMap((p) => p.values));
  return (
    <figure className="columns">
      <div className="columns-plot" aria-hidden="true">
        {points.map((p) => (
          <div key={p.key} className="columns-group">
            <div className="columns-bars">
              {p.values.map((v, i) => (
                <span key={series[i].key} className="columns-bar" style={{ height: `${Math.max(1, (v / max) * 100)}%`, background: series[i].color }} title={`${series[i].label} ${p.label}: ${format(v)}`} />
              ))}
            </div>
            <span className="columns-label">{p.label}</span>
          </div>
        ))}
      </div>
      <figcaption className="legend">
        {series.map((s) => (
          <span key={s.key}>
            <i style={{ background: s.color }} aria-hidden="true" />
            {s.label}
          </span>
        ))}
      </figcaption>
      <table className="sr-only">
        <caption>{label}</caption>
        <thead>
          <tr>
            <th scope="col">Period</th>
            {series.map((s) => (
              <th key={s.key} scope="col">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.key}>
              <th scope="row">{p.label}</th>
              {p.values.map((v, i) => (
                <td key={series[i].key}>{format(v)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

