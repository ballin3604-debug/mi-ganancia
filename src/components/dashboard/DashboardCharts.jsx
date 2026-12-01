import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { formatBs, formatBsShort } from '../../utils/currency';

function buildMonotonePath(points, baselineY, minY) {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  const clampY = (y) => Math.max(minY, Math.min(baselineY, y));
  const n = points.length;
  const slopes = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    const dx = points[i + 1].x - points[i].x || 1;
    slopes[i] = (points[i + 1].y - points[i].y) / dx;
  }

  const tangents = new Array(n).fill(0);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (slopes[i - 1] + slopes[i]) / 2;
    }
  }

  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const dx = (p1.x - p0.x) / 3;
    const cp1x = p0.x + dx;
    const cp1y = clampY(p0.y + tangents[i] * dx);
    const cp2x = p1.x - dx;
    const cp2y = clampY(p1.y - tangents[i + 1] * dx);
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
  }
  return d;
}

export function DonutChart({ data = [], size = 160 }) {
  const total = data.reduce((sum, item) => sum + Number(item.value || 0), 0);

  if (total === 0) {
    return (
      <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--mg-border)] bg-[var(--mg-bg-elevated)]/40 py-8 text-center">
        <p className="text-xs font-medium text-[var(--mg-text-muted)]">
          Sin datos de categorías hoy.
        </p>
      </div>
    );
  }

  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-5 py-1 sm:flex-row">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--mg-bg-section)"
            strokeWidth={strokeWidth}
          />
          {data.map((item, idx) => {
            const val = Number(item.value || 0);
            const segLen = (val / total) * circumference;
            const currentOffset = offset;
            offset += segLen;
            return (
              <motion.circle
                key={item.label || idx}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={item.color}
                strokeWidth={strokeWidth}
                strokeDasharray={`${segLen} ${circumference}`}
                strokeDashoffset={-currentOffset}
                strokeLinecap="butt"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.45, delay: idx * 0.08 }}
              />
            );
          })}
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
          <span className="text-[9px] font-extrabold uppercase tracking-[0.16em] text-[var(--mg-text-muted)]">
            Total
          </span>
          <span className="mt-0.5 text-lg font-black tracking-tight tabular-nums text-[var(--mg-text-primary)]">
            Bs {formatBsShort(total)}
          </span>
          <span className="mt-1 rounded-md border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--mg-brand-text)]">
            100% Total
          </span>
        </div>
      </div>

      <div className="w-full min-w-[140px] flex-1 space-y-2">
        {data.map((item, idx) => {
          const val = Number(item.value || 0);
          const pct = ((val / total) * 100).toFixed(1);
          return (
            <div
              key={item.label || idx}
              className="flex items-center justify-between gap-2 rounded-xl border border-[var(--mg-border)]/80 bg-[var(--mg-bg-elevated)]/70 px-3 py-2 text-xs"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                <span className="truncate font-bold text-[var(--mg-text-primary)]">
                  {item.label}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-2 tabular-nums">
                <span className="rounded bg-[var(--mg-bg-section)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--mg-text-muted)]">
                  {pct}%
                </span>
                <span className="font-black text-[var(--mg-text-primary)]">
                  {formatBs(val)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function LineChart({ data = [] }) {
  const hasData = data.some((d) => Number(d.total || 0) > 0);
  const [selectedSlot, setSelectedSlot] = useState(null);

  const width = 460;
  const height = 188;
  const padX = 16;
  const padTop = 26;
  const padBottom = 26;
  const chartW = width - padX * 2;
  const chartH = height - padTop - padBottom;
  const baselineY = padTop + chartH;

  const maxVal = Math.max(...data.map((d) => Number(d.total || 0)), 10);

  const pts = useMemo(
    () =>
      data.map((d, i) => {
        const val = Number(d.total || 0);
        const ratio = maxVal > 0 ? val / maxVal : 0;
        const x = padX + (i / Math.max(data.length - 1, 1)) * chartW;
        const y = baselineY - ratio * chartH;
        return { ...d, total: val, x, y };
      }),
    [data, maxVal, chartW, chartH, baselineY]
  );

  const peakSlots = useMemo(
    () =>
      pts
        .filter((p) => p.total > 0)
        .sort((a, b) => b.total - a.total || b.slot - a.slot)
        .slice(0, 4),
    [pts]
  );

  const activeSlot =
    selectedSlot !== null && peakSlots.some((p) => p.slot === selectedSlot)
      ? selectedSlot
      : peakSlots[0]?.slot ?? null;

  if (!hasData) {
    return (
      <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--mg-border)] bg-[var(--mg-bg-elevated)]/40 py-8 text-center">
        <p className="text-xs font-medium text-[var(--mg-text-muted)]">
          Aún no hay ventas hoy para mostrar la curva.
        </p>
      </div>
    );
  }

  const linePath = buildMonotonePath(pts, baselineY, padTop);
  const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(2)} ${baselineY.toFixed(2)} L ${pts[0].x.toFixed(2)} ${baselineY.toFixed(2)} Z`;

  return (
    <div className="flex flex-1 flex-col justify-between">
      <div className="w-full">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full overflow-visible">
          <defs>
            <linearGradient id="mgDashboardTrendGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--mg-accent-mid)" stopOpacity="0.45" />
              <stop offset="55%" stopColor="var(--mg-brand)" stopOpacity="0.16" />
              <stop offset="100%" stopColor="var(--mg-brand)" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {[0, 0.5, 1].map((frac) => {
            const gy = padTop + chartH * (1 - frac);
            return (
              <line
                key={frac}
                x1={padX}
                y1={gy}
                x2={width - padX}
                y2={gy}
                stroke="var(--mg-separator)"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
            );
          })}

          <path d={areaPath} fill="url(#mgDashboardTrendGrad)" />

          <motion.path
            d={linePath}
            fill="none"
            stroke="var(--mg-accent-mid)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0, opacity: 0.4 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.75, ease: 'easeOut' }}
          />

          {pts.map((p) => {
            if (p.total <= 0) return null;
            const isActive = activeSlot === p.slot;
            return (
              <g key={p.slot}>
                {isActive && (
                  <line
                    x1={p.x}
                    y1={p.y}
                    x2={p.x}
                    y2={baselineY}
                    stroke="var(--mg-accent-mid)"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                    opacity="0.45"
                  />
                )}
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={isActive ? '4.2' : '3.2'}
                  fill="var(--mg-accent-mid)"
                  stroke="var(--mg-bg-surface)"
                  strokeWidth="1.5"
                />
                <text
                  x={p.x}
                  y={Math.max(12, p.y - 9)}
                  textAnchor="middle"
                  fill="var(--mg-text-primary)"
                  className="text-[10px] font-extrabold tabular-nums"
                >
                  Bs {formatBsShort(p.total)}
                </text>
              </g>
            );
          })}

          {pts.map((p) => {
            if (p.slot % 4 !== 0) return null;
            return (
              <text
                key={`t-${p.slot}`}
                x={p.x}
                y={height - 6}
                textAnchor="middle"
                fill="var(--mg-text-muted)"
                className="text-[9px] font-semibold tabular-nums"
              >
                {p.label}
              </text>
            );
          })}
        </svg>
      </div>

      {peakSlots.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
          {peakSlots.map((p) => {
            const isActive = activeSlot === p.slot;
            return (
              <button
                key={p.slot}
                type="button"
                onClick={() => setSelectedSlot(p.slot)}
                className={`rounded-lg px-2.5 py-0.5 text-[10px] font-black tabular-nums transition-colors ${
                  isActive
                    ? 'bg-[var(--mg-text-primary)] text-[var(--mg-bg-base)]'
                    : 'border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] hover:border-[var(--mg-border-hover)]'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function DashboardCharts({
  categorySalesChartData = [],
  hourlyTrendData = [],
}) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:col-span-2 lg:grid-cols-2">
      <div className="flex h-full flex-col rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-5 shadow-[var(--mg-shadow-sm)]">
        <div className="mb-3 flex items-center gap-2">
          <span className="h-3.5 w-1 rounded-full bg-[var(--mg-brand)]" aria-hidden="true" />
          <h4 className="flex items-center gap-1.5 text-sm font-black tracking-tight text-[var(--mg-text-primary)]">
            <span>Ventas por categoría</span>
          </h4>
        </div>
        <DonutChart data={categorySalesChartData} />
      </div>

      <div className="flex h-full flex-col rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-5 shadow-[var(--mg-shadow-sm)]">
        <div className="mb-3 flex items-center gap-2">
          <span className="h-3.5 w-1 rounded-full bg-[var(--mg-brand)]" aria-hidden="true" />
          <h4 className="flex items-center gap-1.5 text-sm font-black tracking-tight text-[var(--mg-text-primary)]">
            <span>Tendencia de ingresos por media hora</span>
          </h4>
        </div>
        <LineChart data={hourlyTrendData} />
      </div>
    </div>
  );
}
