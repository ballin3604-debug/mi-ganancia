import { useId, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ChevronDown } from 'lucide-react';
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

function getOperationalSlice(data = []) {
  if (data.length === 0) return [];
  const activeIndices = [];
  for (let i = 0; i < data.length; i++) {
    if (Number(data[i]?.total || 0) > 0) activeIndices.push(i);
  }
  if (activeIndices.length === 0) return data;

  const firstActive = activeIndices[0];
  const lastActive = activeIndices[activeIndices.length - 1];
  let start = Math.max(0, firstActive - 2);
  let end = Math.min(data.length - 1, lastActive + 2);

  const minSlots = Math.min(data.length, 13);
  while (end - start + 1 < minSlots && (start > 0 || end < data.length - 1)) {
    if (start > 0) start -= 1;
    if (end - start + 1 < minSlots && end < data.length - 1) end += 1;
  }

  return data.slice(start, end + 1);
}

export function DonutChart({ data = [], size = 148, isToday = true, showCategoryHint = false }) {
  const [collapsed, setCollapsed] = useState({});
  const total = data.reduce((sum, item) => sum + Number(item.value || 0), 0);

  if (total === 0) {
    return (
      <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] py-8 text-center">
        <p className="text-xs font-medium text-[var(--mg-text-muted)]">
          {isToday ? 'Sin datos de categorías hoy.' : 'Sin datos de categorías en esta fecha.'}
        </p>
      </div>
    );
  }

  const strokeWidth = 20;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-1 flex-col items-center justify-between gap-4 pt-1">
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
                key={`${item.category || ''}-${item.label || idx}`}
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

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
          <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[var(--mg-text-muted)]">
            Total
          </span>
          <span className="mt-0.5 text-xl font-black tracking-tight tabular-nums text-[var(--mg-text-primary)]">
            Bs {formatBsShort(total)}
          </span>
        </div>
      </div>

      <div className="w-full space-y-2">
        {data.map((item, idx) => {
          const val = Number(item.value || 0);
          const pct = ((val / total) * 100).toFixed(1);
          const subs = Array.isArray(item.subcategories) ? item.subcategories : [];
          const hasSubs = subs.length > 0;
          const rowKey = `${item.category || ''}-${item.label || idx}`;
          const isExpanded = !collapsed[rowKey];
          const showParent = showCategoryHint && item.category && item.category !== item.label;

          return (
            <div
              key={rowKey}
              className="rounded-xl border border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] px-3.5 py-2 text-xs"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="truncate font-bold text-[var(--mg-text-primary)]">
                    {item.label}
                  </span>
                  {showParent && (
                    <span className="shrink-0 rounded-md bg-[var(--mg-bg-section)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--mg-text-muted)]">
                      {item.category}
                    </span>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2 tabular-nums">
                  <span className="rounded-md bg-[var(--mg-bg-section)] px-2 py-0.5 text-[10px] font-bold text-[var(--mg-text-muted)]">
                    {pct}%
                  </span>
                  <span className="font-black text-[var(--mg-text-primary)]">
                    {formatBs(val)}
                  </span>
                  {hasSubs && (
                    <button
                      type="button"
                      onClick={() => setCollapsed((prev) => ({ ...prev, [rowKey]: !prev[rowKey] }))}
                      aria-label={isExpanded ? `Ocultar subcategorías de ${item.label}` : `Ver subcategorías de ${item.label}`}
                      className="flex h-5 w-5 items-center justify-center rounded-md text-[var(--mg-text-muted)] transition-colors hover:bg-[var(--mg-bg-section)] hover:text-[var(--mg-text-primary)]"
                    >
                      <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                    </button>
                  )}
                </div>
              </div>

              {hasSubs && isExpanded && (
                <div className="mt-2 space-y-1.5 border-t border-[var(--mg-separator)] pt-2 pl-3">
                  {subs.map((sub, subIdx) => {
                    const subVal = Number(sub.value || 0);
                    const subPct = ((subVal / total) * 100).toFixed(1);
                    return (
                      <div
                        key={`${rowKey}-sub-${sub.label || subIdx}`}
                        className="flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: sub.color || item.color }}
                          />
                          <span className="truncate font-semibold text-[var(--mg-text-secondary)]">
                            {sub.label}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2 tabular-nums">
                          <span className="rounded bg-[var(--mg-bg-section)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--mg-text-muted)]">
                            {subPct}%
                          </span>
                          <span className="font-bold text-[var(--mg-text-primary)]">
                            {formatBs(subVal)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function LineChart({ data = [], isToday = true }) {
  const hasData = data.some((d) => Number(d.total || 0) > 0);
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const svgRef = useRef(null);
  const gradId = useId();

  const width = 460;
  const height = 204;
  const padX = 20;
  const padTop = 34;
  const padBottom = 28;
  const chartW = width - padX * 2;
  const chartH = height - padTop - padBottom;
  const baselineY = padTop + chartH;

  const visibleData = useMemo(() => getOperationalSlice(data), [data]);
  const maxVal = Math.max(...visibleData.map((d) => Number(d.total || 0)), 10);

  const pts = useMemo(
    () =>
      visibleData.map((d, i) => {
        const val = Number(d.total || 0);
        const ratio = maxVal > 0 ? val / maxVal : 0;
        const x = padX + (i / Math.max(visibleData.length - 1, 1)) * chartW;
        const y = baselineY - ratio * chartH;
        return { ...d, idx: i, total: val, x, y };
      }),
    [visibleData, maxVal, chartW, chartH, baselineY]
  );

  const peakPoint = useMemo(() => {
    if (pts.length === 0) return null;
    return pts.reduce((best, p) => (p.total > best.total ? p : best), pts[0]);
  }, [pts]);

  if (!hasData || pts.length === 0 || !peakPoint) {
    return (
      <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] py-8 text-center">
        <p className="text-xs font-medium text-[var(--mg-text-muted)]">
          {isToday ? 'Aún no hay ventas hoy para mostrar la curva.' : 'No hay ventas en esta fecha para mostrar la curva.'}
        </p>
      </div>
    );
  }

  const linePath = buildMonotonePath(pts, baselineY, padTop);
  const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(2)} ${baselineY.toFixed(2)} L ${pts[0].x.toFixed(2)} ${baselineY.toFixed(2)} Z`;

  const tickStep = Math.max(1, Math.ceil(pts.length / 6));
  const hoveredPoint = hoveredIdx !== null ? pts[hoveredIdx] || null : null;
  const tooltipPoint = hoveredPoint || peakPoint;
  const tooltipX = Math.max(padX + 54, Math.min(width - padX - 54, tooltipPoint.x));
  const tooltipY = Math.max(18, tooltipPoint.y - 16);

  function handlePointerMove(event) {
    if (!svgRef.current || pts.length <= 1) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (!rect.width) return;
    const svgX = ((event.clientX - rect.left) / rect.width) * width;
    let nearest = 0;
    let bestDist = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const dist = Math.abs(pts[i].x - svgX);
      if (dist < bestDist) {
        bestDist = dist;
        nearest = i;
      }
    }
    setHoveredIdx(nearest);
  }

  return (
    <div className="flex flex-1 flex-col justify-between">
      <div className="w-full">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full select-none overflow-visible"
          onMouseMove={handlePointerMove}
          onMouseLeave={() => setHoveredIdx(null)}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--mg-accent-mid)" stopOpacity="0.42" />
              <stop offset="55%" stopColor="var(--mg-brand)" stopOpacity="0.16" />
              <stop offset="100%" stopColor="var(--mg-brand)" stopOpacity="0" />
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

          <path d={areaPath} fill={`url(#${gradId})`} />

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

          <line
            x1={tooltipPoint.x}
            y1={tooltipPoint.y}
            x2={tooltipPoint.x}
            y2={baselineY}
            stroke="var(--mg-accent-mid)"
            strokeWidth="1"
            strokeDasharray="3 3"
            opacity="0.45"
          />

          {pts.map((p) => {
            if (p.total <= 0) return null;
            const isHighlighted = tooltipPoint.slot === p.slot;
            return (
              <circle
                key={p.slot}
                cx={p.x}
                cy={p.y}
                r={isHighlighted ? '4.5' : '3'}
                fill="var(--mg-accent-mid)"
                stroke="var(--mg-bg-surface)"
                strokeWidth="1.5"
              />
            );
          })}

          {hoveredPoint ? (
            <g className="pointer-events-none">
              <rect
                x={tooltipX - 54}
                y={tooltipY - 12}
                width="108"
                height="22"
                rx="6"
                fill="var(--mg-bg-elevated)"
                stroke="var(--mg-border)"
                strokeWidth="1"
              />
              <text
                x={tooltipX}
                y={tooltipY + 2}
                textAnchor="middle"
                fill="var(--mg-text-primary)"
                className="text-[10px] font-black tabular-nums"
              >
                {hoveredPoint.label} · Bs {formatBsShort(hoveredPoint.total)}
              </text>
            </g>
          ) : (
            <text
              x={tooltipX}
              y={Math.max(14, peakPoint.y - 12)}
              textAnchor="middle"
              fill="var(--mg-text-primary)"
              className="pointer-events-none text-[11px] font-black tabular-nums"
            >
              Bs {formatBsShort(peakPoint.total)}
            </text>
          )}

          {pts.map((p, idx) => {
            const isLast = idx === pts.length - 1;
            if (idx % tickStep !== 0 && !isLast) return null;
            if (!isLast && pts.length - 1 - idx < tickStep / 2) return null;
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

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--mg-separator)] pt-2.5 text-[11px]">
        <span className="font-medium text-[var(--mg-text-muted)]">
          Franja operativa:{' '}
          <strong className="font-bold tabular-nums text-[var(--mg-text-secondary)]">
            {visibleData[0].label}–{visibleData[visibleData.length - 1].label}
          </strong>
        </span>
        <span className="font-medium text-[var(--mg-text-muted)]">
          Pico del día:{' '}
          <strong className="font-black tabular-nums text-[var(--mg-text-primary)]">
            {peakPoint.label}
          </strong>{' '}
          ·{' '}
          <strong className="font-black tabular-nums text-[var(--mg-accent-text)]">
            Bs {formatBsShort(peakPoint.total)}
          </strong>
        </span>
      </div>
    </div>
  );
}

export function DashboardCharts({
  categorySalesChartData = [],
  subcategorySalesChartData = [],
  hourlyTrendData = [],
  isToday = true,
}) {
  const [categoryView, setCategoryView] = useState('categories');

  const resolvedSubcategoryData = useMemo(() => {
    if (subcategorySalesChartData.length > 0) return subcategorySalesChartData;
    const hasNested = categorySalesChartData.some(
      (cat) => Array.isArray(cat.subcategories) && cat.subcategories.length > 0
    );
    if (!hasNested) return [];
    const flattened = [];
    categorySalesChartData.forEach((cat) => {
      if (Array.isArray(cat.subcategories) && cat.subcategories.length > 0) {
        cat.subcategories.forEach((sub) => {
          flattened.push({
            label: sub.label,
            category: sub.category || cat.label,
            value: sub.value,
            color: sub.color || cat.color,
          });
        });
      } else {
        flattened.push({
          label: cat.label,
          category: cat.label,
          value: cat.value,
          color: cat.color,
        });
      }
    });
    return flattened.sort((a, b) => Number(b.value || 0) - Number(a.value || 0));
  }, [categorySalesChartData, subcategorySalesChartData]);

  const hasSubcategories = resolvedSubcategoryData.length > 0;
  const activeView = hasSubcategories ? categoryView : 'categories';
  const activeDonutData = activeView === 'subcategories' ? resolvedSubcategoryData : categorySalesChartData;

  return (
    <div className="grid grid-cols-1 gap-4 lg:col-span-2 lg:grid-cols-2">
      <div className="flex h-full flex-col rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-5 shadow-[var(--mg-shadow-sm)]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="h-3.5 w-1 rounded-full bg-[var(--mg-brand)]" aria-hidden="true" />
            <h4 className="flex items-center gap-1.5 text-sm font-black tracking-tight text-[var(--mg-text-primary)]">
              <span>Ventas por categoría</span>
            </h4>
          </div>
          {hasSubcategories && (
            <div className="inline-flex rounded-lg border border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setCategoryView('categories')}
                className={`rounded-md px-2 py-1 transition-colors ${
                  activeView === 'categories'
                    ? 'bg-[var(--mg-brand)] text-white'
                    : 'text-[var(--mg-text-muted)] hover:text-[var(--mg-text-primary)]'
                }`}
              >
                Categorías
              </button>
              <button
                type="button"
                onClick={() => setCategoryView('subcategories')}
                className={`rounded-md px-2 py-1 transition-colors ${
                  activeView === 'subcategories'
                    ? 'bg-[var(--mg-brand)] text-white'
                    : 'text-[var(--mg-text-muted)] hover:text-[var(--mg-text-primary)]'
                }`}
              >
                Subcategorías
              </button>
            </div>
          )}
        </div>
        <DonutChart
          data={activeDonutData}
          isToday={isToday}
          showCategoryHint={activeView === 'subcategories'}
        />
      </div>

      <div className="flex h-full flex-col rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-5 shadow-[var(--mg-shadow-sm)]">
        <div className="mb-3 flex items-center gap-2">
          <span className="h-3.5 w-1 rounded-full bg-[var(--mg-brand)]" aria-hidden="true" />
          <h4 className="flex items-center gap-1.5 text-sm font-black tracking-tight text-[var(--mg-text-primary)]">
            <span>Tendencia de ingresos por media hora</span>
          </h4>
        </div>
        <LineChart data={hourlyTrendData} isToday={isToday} />
      </div>
    </div>
  );
}
