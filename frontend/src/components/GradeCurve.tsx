import { useMemo, useState } from "react";

export function GradeCurve({
  rows,
  xLabel,
  yLabel,
}: {
  rows: Array<{ cutoff: number; tonnage: number }>;
  xLabel: string;
  yLabel: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const width = 276;
  const height = 128;
  const pad = { l: 36, r: 8, t: 8, b: 26 };
  const maxT = Math.max(1, ...rows.map((row) => row.tonnage));
  const minC = rows[0]?.cutoff ?? 0;
  const maxC = rows[rows.length - 1]?.cutoff ?? 1;

  const points = useMemo(() => rows.map((row, i) => {
    const x = pad.l + (rows.length <= 1 ? 0 : (i / (rows.length - 1)) * (width - pad.l - pad.r));
    const y = pad.t + (1 - row.tonnage / maxT) * (height - pad.t - pad.b);
    return { ...row, x, y };
  }), [rows, maxT]);

  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const area = points.length
    ? `${line} L${points[points.length - 1].x.toFixed(1)},${(height - pad.b).toFixed(1)} L${points[0].x.toFixed(1)},${(height - pad.b).toFixed(1)} Z`
    : "";
  const active = hover != null ? points[hover] : null;

  return (
    <div className="relative rounded-lg border border-[var(--line)] bg-[var(--card)] px-2 pb-1 pt-2">
      <div className="mb-1 flex justify-between text-[10px] text-[var(--muted)]">
        <span>{yLabel}</span>
        <span>{xLabel}</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const x = ((event.clientX - rect.left) / rect.width) * width;
          let best = 0;
          let dist = Infinity;
          points.forEach((point, i) => {
            const d = Math.abs(point.x - x);
            if (d < dist) {
              dist = d;
              best = i;
            }
          });
          setHover(best);
        }}
      >
        <defs>
          <linearGradient id="gt-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((tick) => {
          const y = pad.t + (1 - tick) * (height - pad.t - pad.b);
          return (
            <g key={tick}>
              <line x1={pad.l} x2={width - pad.r} y1={y} y2={y} stroke="currentColor" strokeOpacity="0.14" strokeDasharray="3 3" />
              <text x={pad.l - 4} y={y + 3} textAnchor="end" fontSize="7" fill="currentColor" opacity="0.7">
                {((maxT * tick) / 1_000_000).toFixed(1)}
              </text>
            </g>
          );
        })}
        <path d={area} fill="url(#gt-fill)" />
        <path d={line} fill="none" stroke="#f59e0b" strokeWidth="2" />
        {active && <circle cx={active.x} cy={active.y} r="3.2" fill="#f59e0b" />}
        <text x={pad.l} y={height - 8} fontSize="8" fill="currentColor" opacity="0.7">{minC.toFixed(2)}</text>
        <text x={width - pad.r} y={height - 8} textAnchor="end" fontSize="8" fill="currentColor" opacity="0.7">{maxC.toFixed(2)}</text>
      </svg>
      {active && (
        <div className="pointer-events-none absolute right-2 top-7 rounded border border-[var(--line)] bg-[var(--panel)] px-2 py-1 text-[10px] tabular">
          {active.cutoff.toFixed(2)} · {(active.tonnage / 1_000_000).toFixed(2)} Mt
        </div>
      )}
    </div>
  );
}
