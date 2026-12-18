import { useId, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { formatBs, formatBsShort } from '../../utils/currency';
import { TopProductsCard } from './TopProductsCard';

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

export function DonutRing({
  data = [],
  size = 196,
  isToday = true,
  activeIdx = null,
  onHoverIndex,
  onSelectIndex,
  groupPluralLabel = 'subcategorías',
}) {
  const total = data.reduce((sum, item) => sum + Number(item.value || 0), 0);

  if (total === 0) {
    return (
      <div className="flex min-h-[180px] flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] px-4 py-10 text-center">
        <p className="text-xs font-medium text-[var(--mg-text-muted)]">
          {isToday ? `Sin datos de ${groupPluralLabel} hoy.` : `Sin datos de ${groupPluralLabel} en esta fecha.`}
        </p>
      </div>
    );
  }

  const strokeWidth = 24;
  const activeStrokeWidth = 30;
  const pad = 10;
  const viewSize = size + pad * 2;
  const center = viewSize / 2;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const gapPx = data.length > 1 ? 3 : 0;

  const activeItem = activeIdx !== null ? data[activeIdx] || null : null;
  const activePct = activeItem ? ((Number(activeItem.value || 0) / total) * 100).toFixed(1) : null;

  let offset = 0;

  return (
    <div className="flex flex-1 items-center justify-center py-2">
      <div className="relative shrink-0" style={{ width: viewSize, height: viewSize }}>
        <svg
          width={viewSize}
          height={viewSize}
          viewBox={`0 0 ${viewSize} ${viewSize}`}
          className="-rotate-90 overflow-visible"
        >
          <circle
            cx={center}
            cy={center}
            r={radius + strokeWidth / 2 + 4}
            fill="none"
            stroke="var(--mg-separator)"
            strokeWidth="1"
            strokeDasharray="2 4"
            opacity="0.7"
          />
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="var(--mg-bg-section)"
            strokeWidth={strokeWidth}
          />
          {data.map((item, idx) => {
            const val = Number(item.value || 0);
            const rawLen = (val / total) * circumference;
            const segLen = Math.max(0, rawLen - gapPx);
            const currentOffset = offset + gapPx / 2;
            offset += rawLen;
            const isHighlighted = activeIdx === idx;
            const isDimmed = activeIdx !== null && !isHighlighted;

            return (
              <motion.circle
                key={`${item.category || ''}-${item.label || idx}`}
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                stroke={item.color}
                strokeLinecap="round"
                strokeDashoffset={-currentOffset}
                className="cursor-pointer"
                style={{
                  filter: isHighlighted ? `drop-shadow(0 0 8px ${item.color}66)` : 'none',
                }}
                initial={{
                  strokeDasharray: `0 ${circumference}`,
                  strokeWidth,
                  opacity: 0.25,
                }}
                animate={{
                  strokeDasharray: `${segLen} ${circumference}`,
                  strokeWidth: isHighlighted ? activeStrokeWidth : strokeWidth,
                  opacity: isDimmed ? 0.35 : 1,
                }}
                transition={{
                  strokeDasharray: { duration: 0.7, delay: idx * 0.06, ease: [0.22, 1, 0.36, 1] },
                  strokeWidth: { duration: 0.2, ease: 'easeOut' },
                  opacity: { duration: 0.2 },
                }}
                onMouseEnter={() => onHoverIndex && onHoverIndex(idx)}
                onMouseLeave={() => onHoverIndex && onHoverIndex(null)}
                onClick={() => onSelectIndex && onSelectIndex(idx)}
              />
            );
          })}
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          <AnimatePresence mode="wait">
            {activeItem ? (
              <motion.div
                key={`active-${activeItem.label}`}
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.92 }}
                transition={{ duration: 0.16 }}
                className="flex flex-col items-center"
              >
                <span
                  className="max-w-[116px] truncate text-[10px] font-black uppercase tracking-wider"
                  style={{ color: activeItem.color }}
                >
                  {activeItem.label}
                </span>
                <span className="mt-0.5 text-2xl font-black tracking-tight tabular-nums text-[var(--mg-text-primary)]">
                  Bs {formatBsShort(activeItem.value)}
                </span>
                <span className="text-[11px] font-bold tabular-nums text-[var(--mg-text-secondary)]">
                  {activePct}% del total
                </span>
              </motion.div>
            ) : (
              <motion.div
                key="total"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.16 }}
                className="flex flex-col items-center"
              >
                <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[var(--mg-text-muted)]">
                  Total
                </span>
                <span className="mt-0.5 text-2xl font-black tracking-tight tabular-nums text-[var(--mg-text-primary)]">
                  Bs {formatBsShort(total)}
                </span>
                <span className="mt-0.5 text-[10px] font-semibold text-[var(--mg-text-faint)]">
                  Toca un segmento
                </span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

export function SubcategoryDetailList({
  data = [],
  isToday = true,
  activeIdx = null,
  selectedIdx = null,
  onHoverIndex,
  onSelectIndex,
  showCategoryHint = true,
}) {
  const total = data.reduce((sum, item) => sum + Number(item.value || 0), 0);

  if (total === 0) {
    return (
      <div className="flex min-h-[180px] flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] px-4 py-10 text-center">
        <p className="text-xs font-medium text-[var(--mg-text-muted)]">
          {isToday ? 'Aún no hay ventas registradas hoy.' : 'No hay ventas registradas en esta fecha.'}
        </p>
      </div>
    );
  }

  return (
    <div className="w-full space-y-1.5">
      {data.map((item, idx) => {
        const val = Number(item.value || 0);
        const pctNum = (val / total) * 100;
        const pct = pctNum.toFixed(1);
        const rowKey = item.key || `${item.category || ''}-${item.label || idx}`;
        const showParent = showCategoryHint && item.category && item.category !== item.label;
        const isSelected = selectedIdx === idx;
        const isHighlighted = activeIdx === idx;
        const isDimmed = activeIdx !== null && !isHighlighted;

        return (
          <motion.button
            type="button"
            key={rowKey}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: isDimmed ? 0.55 : 1, y: 0 }}
            transition={{ duration: 0.25, delay: idx * 0.03 }}
            onMouseEnter={() => onHoverIndex && onHoverIndex(idx)}
            onMouseLeave={() => onHoverIndex && onHoverIndex(null)}
            onClick={() => onSelectIndex && onSelectIndex(idx)}
            aria-pressed={isSelected}
            className={`w-full rounded-xl border px-3 py-2 text-left text-xs transition-all ${
              isSelected
                ? 'border-[var(--mg-brand-border)] bg-[var(--mg-bg-surface)] ring-1 ring-[var(--mg-brand-border)] shadow-[var(--mg-shadow-sm)]'
                : isHighlighted
                  ? 'border-[var(--mg-border-hover)] bg-[var(--mg-bg-surface)] shadow-[var(--mg-shadow-sm)]'
                  : 'border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] hover:border-[var(--mg-border)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={`h-2.5 w-2.5 shrink-0 rounded-full transition-transform ${isHighlighted ? 'scale-125' : ''}`}
                  style={{ backgroundColor: item.color }}
                />
                <span className="truncate font-bold text-[var(--mg-text-primary)]">
                  {item.label}
                </span>
                {showParent && (
                  <span className="hidden shrink-0 rounded-md bg-[var(--mg-bg-section)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--mg-text-muted)] sm:inline">
                    {item.category}
                  </span>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2 tabular-nums">
                <span className="rounded-md bg-[var(--mg-bg-section)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--mg-text-muted)]">
                  {pct}%
                </span>
                <span className="font-black text-[var(--mg-text-primary)]">
                  {formatBs(val)}
                </span>
              </div>
            </div>

            <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[var(--mg-bg-section)]">
              <motion.div
                className="h-full rounded-full"
                style={{ backgroundColor: item.color }}
                initial={{ width: 0 }}
                animate={{ width: `${Math.max(2, pctNum)}%` }}
                transition={{ duration: 0.6, delay: idx * 0.04, ease: [0.22, 1, 0.36, 1] }}
              />
            </div>
          </motion.button>
        );
      })}
    </div>
  );
}

export function LineChart({ data = [], isToday = true, wide = false }) {
  const hasData = data.some((d) => Number(d.total || 0) > 0);
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const svgRef = useRef(null);
  const gradId = useId();

  const width = wide ? 720 : 460;
  const height = wide ? 194 : 204;
  const padX = 22;
  const padTop = 32;
  const padBottom = 26;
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
      <div className="flex min-h-[170px] flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] py-8 text-center">
        <p className="text-xs font-medium text-[var(--mg-text-muted)]">
          {isToday ? 'Aún no hay ventas hoy para mostrar la curva.' : 'No hay ventas en esta fecha para mostrar la curva.'}
        </p>
      </div>
    );
  }

  const linePath = buildMonotonePath(pts, baselineY, padTop);
  const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(2)} ${baselineY.toFixed(2)} L ${pts[0].x.toFixed(2)} ${baselineY.toFixed(2)} Z`;

  const tickStep = Math.max(1, Math.ceil(pts.length / (wide ? 7 : 6)));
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
  allSoldProducts = [],
  productsBySubcategory = {},
  isToday = true,
  isRestaurantMode = true,
}) {
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const [selectedSubKey, setSelectedSubKey] = useState(null);
  const groupSingular = isRestaurantMode ? 'subcategoría' : 'categoría';
  const groupPlural = isRestaurantMode ? 'subcategorías' : 'categorías';

  const resolvedSubcategoryData = useMemo(() => {
    if (subcategorySalesChartData.length > 0) return subcategorySalesChartData;
    const hasNested = categorySalesChartData.some(
      (cat) => Array.isArray(cat.subcategories) && cat.subcategories.length > 0
    );
    if (!hasNested) {
      return categorySalesChartData.map((cat) => ({
        ...cat,
        key: cat.key || `${cat.label}::${cat.label}`,
      }));
    }
    const flattened = [];
    categorySalesChartData.forEach((cat) => {
      if (Array.isArray(cat.subcategories) && cat.subcategories.length > 0) {
        cat.subcategories.forEach((sub) => {
          const parent = sub.category || cat.label;
          flattened.push({
            key: sub.key || `${parent}::${sub.label}`,
            label: sub.label,
            category: parent,
            value: sub.value,
            color: sub.color || cat.color,
          });
        });
      } else {
        flattened.push({
          key: cat.key || `${cat.label}::${cat.label}`,
          label: cat.label,
          category: cat.label,
          value: cat.value,
          color: cat.color,
        });
      }
    });
    return flattened.sort((a, b) => Number(b.value || 0) - Number(a.value || 0));
  }, [categorySalesChartData, subcategorySalesChartData]);

  const selectedIdx = useMemo(() => {
    if (!selectedSubKey) return null;
    const found = resolvedSubcategoryData.findIndex(
      (item) => (item.key || `${item.category || ''}::${item.label}`) === selectedSubKey
    );
    return found >= 0 ? found : null;
  }, [resolvedSubcategoryData, selectedSubKey]);

  const activeIdx = hoveredIdx !== null ? hoveredIdx : selectedIdx;
  const selectedSubcategory = selectedIdx !== null ? resolvedSubcategoryData[selectedIdx] || null : null;

  const displayedProducts = useMemo(() => {
    if (!selectedSubcategory) return allSoldProducts;
    const key = selectedSubcategory.key || `${selectedSubcategory.category || ''}::${selectedSubcategory.label}`;
    return productsBySubcategory[key] || productsBySubcategory[selectedSubcategory.label] || [];
  }, [selectedSubcategory, productsBySubcategory, allSoldProducts]);

  function handleSelectIndex(idx) {
    const target = resolvedSubcategoryData[idx];
    if (!target) return;
    const key = target.key || `${target.category || ''}::${target.label}`;
    setSelectedSubKey((prev) => (prev === key ? null : key));
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      {/* Izquierda (2 columnas): Tendencia arriba + Dona y Detalle de subcategorías abajo */}
      <div className="flex flex-col gap-4 lg:col-span-2">
        <div className="flex flex-col rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-5 shadow-[var(--mg-shadow-sm)]">
          <div className="mb-3 flex items-center gap-2">
            <span className="h-3.5 w-1 rounded-full bg-[var(--mg-brand)]" aria-hidden="true" />
            <h4 className="flex items-center gap-1.5 text-sm font-black tracking-tight text-[var(--mg-text-primary)]">
              <span>Tendencia de ingresos por media hora</span>
            </h4>
          </div>
          <LineChart data={hourlyTrendData} isToday={isToday} wide />
        </div>

        <div className="grid flex-1 grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex h-full flex-col rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-5 shadow-[var(--mg-shadow-sm)]">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-3.5 w-1 rounded-full bg-[var(--mg-brand)]" aria-hidden="true" />
                <h4 className="text-sm font-black tracking-tight text-[var(--mg-text-primary)]">
                  Ventas por {groupSingular}
                </h4>
              </div>
              {resolvedSubcategoryData.length > 0 && (
                <span className="rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 py-0.5 text-[10px] font-black text-[var(--mg-text-secondary)]">
                  {resolvedSubcategoryData.length} {resolvedSubcategoryData.length === 1 ? 'rubro' : 'rubros'}
                </span>
              )}
            </div>
            <DonutRing
              data={resolvedSubcategoryData}
              isToday={isToday}
              activeIdx={activeIdx}
              onHoverIndex={setHoveredIdx}
              onSelectIndex={handleSelectIndex}
              groupPluralLabel={groupPlural}
            />
          </div>

          <div className="flex h-full flex-col rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-5 shadow-[var(--mg-shadow-sm)]">
            <div className="mb-3">
              <div className="flex items-center gap-2">
                <span className="h-3.5 w-1 rounded-full bg-[var(--mg-brand)]" aria-hidden="true" />
                <h4 className="text-sm font-black tracking-tight text-[var(--mg-text-primary)]">
                  Ventas por {groupSingular}
                </h4>
              </div>
              <p className="mt-1 pl-3 text-[11px] font-medium text-[var(--mg-text-muted)]">
                Detalle de ventas por {groupSingular}
              </p>
            </div>
            <SubcategoryDetailList
              data={resolvedSubcategoryData}
              isToday={isToday}
              activeIdx={activeIdx}
              selectedIdx={selectedIdx}
              onHoverIndex={setHoveredIdx}
              onSelectIndex={handleSelectIndex}
              showCategoryHint={isRestaurantMode}
            />
          </div>
        </div>
      </div>

      {/* Derecha (1 columna, alto completo de las 2 filas): Desglose de productos vendidos */}
      <div className="min-h-[420px] lg:relative">
        <div className="h-full lg:absolute lg:inset-0">
          <TopProductsCard
            data={displayedProducts}
            selectedSubcategory={selectedSubcategory}
            onClearSubcategory={() => setSelectedSubKey(null)}
            isToday={isToday}
            groupLabel={groupSingular}
          />
        </div>
      </div>
    </div>
  );
}
