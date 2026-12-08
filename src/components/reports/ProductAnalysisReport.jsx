import { useEffect, useId, useMemo, useState } from 'react';
import { AppIcon } from '../icons';
import { BranchSelect } from '../BranchSelect';
import EmptyState from '../ui/EmptyState';
import { formatBs } from '../../utils/currency';
import { exportReportToPDF } from '../../utils/pdfExport';
import { getDayRange, getMonthRange, getWeekRange } from '../../utils/dateRanges';
import { buildProductAnalysis, buildProductTrend } from '../../utils/productAnalysis';

const PAYMENT_LABELS = {
  cash: 'Efectivo',
  qr: 'QR',
  mixto: 'Mixto',
  fiado: 'Fiado',
};

const PAYMENT_ICONS = {
  cash: 'cash',
  qr: 'qr',
  mixto: 'mixto',
  fiado: 'fiado',
};

function formatUnits(value) {
  const number = Number(value || 0);
  const safe = Number.isFinite(number) ? number : 0;
  const text = Number.isInteger(safe)
    ? safe.toLocaleString('en-US')
    : safe.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${text} und.`;
}

function formatMoneyCompact(value) {
  const number = Number(value || 0);
  if (!Number.isFinite(number)) return 'Bs 0';
  return Number.isInteger(number)
    ? `Bs ${number.toLocaleString('en-US')}`
    : formatBs(number);
}

function formatShortDate(isoDate) {
  if (!isoDate) return '—';
  const [, month, day] = isoDate.split('-');
  return `${day}/${month}`;
}

function formatDateRange(startDate, endDate) {
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return '—';
  const format = (date) => date.toLocaleDateString('es-BO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  return `${format(start)} — ${format(end)}`;
}

function formatDateTime(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return `${date.toLocaleDateString('es-BO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })} · ${date.toLocaleTimeString('es-BO', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })}`;
}

function formatSaleDates(dates) {
  if (!dates || dates.length === 0) return '—';
  const short = dates.map(formatShortDate);
  if (short.length === 1) return short[0];
  if (short.length === 2) return `${short[0]} y ${short[1]}`;
  return `${short.slice(0, 2).join(', ')} +${short.length - 2}`;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function smoothPath(points) {
  if (points.length === 0) return '';
  if (points.length === 1) {
    return `M ${points[0].x} ${points[0].y} L ${points[0].x + 1} ${points[0].y}`;
  }

  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const previous = points[index - 1] || points[index];
    const current = points[index];
    const next = points[index + 1];
    const afterNext = points[index + 2] || next;
    const controlOneX = current.x + (next.x - previous.x) / 6;
    const controlOneY = current.y + (next.y - previous.y) / 6;
    const controlTwoX = next.x - (afterNext.x - current.x) / 6;
    const controlTwoY = next.y - (afterNext.y - current.y) / 6;
    path += ` C ${controlOneX} ${controlOneY}, ${controlTwoX} ${controlTwoY}, ${next.x} ${next.y}`;
  }
  return path;
}

function buildChartTicks(days, maxTicks = 7) {
  if (days.length === 0) return [];
  if (days.length <= maxTicks) return days.map((day, index) => ({ day, index }));

  const ticks = [];
  const seen = new Set();
  for (let step = 0; step < maxTicks; step += 1) {
    const index = Math.round((step * (days.length - 1)) / (maxTicks - 1));
    if (!seen.has(index)) {
      seen.add(index);
      ticks.push({ day: days[index], index });
    }
  }
  return ticks;
}

function ProductThumb({ product, large = false }) {
  const className = large
    ? 'h-14 w-14 rounded-2xl'
    : 'h-10 w-10 rounded-xl';

  if (product?.image) {
    return (
      <img
        src={product.image}
        alt={product.productName || 'Producto'}
        loading="lazy"
        className={`${className} shrink-0 border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] object-cover`}
      />
    );
  }

  return (
    <span className={`${className} flex shrink-0 items-center justify-center border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]`}>
      <AppIcon name="paquete" size={large ? 24 : 18} />
    </span>
  );
}

function SectionHeading({ children }) {
  return (
    <h2 className="flex items-center gap-2 text-sm font-black tracking-tight text-[var(--mg-text-primary)] sm:text-base">
      <span className="h-5 w-1 rounded-full bg-[var(--mg-brand)]" />
      {children}
    </h2>
  );
}

function RankBadge({ rank }) {
  return (
    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-black ${
      rank === 1
        ? 'bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]'
        : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]'
    }`}>
      {rank}
    </span>
  );
}

function RevenueChart({ days }) {
  const rawId = useId();
  const gradientId = `product-revenue-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const width = 720;
  const height = 250;
  const plotLeft = 12;
  const plotRight = width - 12;
  const plotTop = 42;
  const plotBottom = 202;
  const maxValue = Math.max(1, ...days.map((day) => Number(day.value || 0)));
  const points = days.map((day, index) => {
    const x = days.length === 1
      ? width / 2
      : plotLeft + (index / (days.length - 1)) * (plotRight - plotLeft);
    const y = plotBottom - (Number(day.value || 0) / maxValue) * (plotBottom - plotTop);
    return { x, y, day };
  });
  const peakIndex = days.reduce((best, day, index) => (
    Number(day.value || 0) > Number(days[best]?.value || 0) ? index : best
  ), 0);
  const peak = points[peakIndex] || null;
  const linePath = smoothPath(points);
  const areaPath = points.length > 0
    ? `${linePath} L ${points[points.length - 1].x} ${plotBottom} L ${points[0].x} ${plotBottom} Z`
    : '';
  const ticks = buildChartTicks(days);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full overflow-visible"
      role="img"
      aria-label="Tendencia de ingresos por día"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1d8468" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#1d8468" stopOpacity="0.02" />
        </linearGradient>
      </defs>

      {[0.25, 0.5, 0.75].map((fraction) => {
        const y = plotBottom - fraction * (plotBottom - plotTop);
        return (
          <line
            key={fraction}
            x1={plotLeft}
            x2={plotRight}
            y1={y}
            y2={y}
            stroke="var(--mg-border)"
            strokeWidth="1"
            strokeDasharray="4 5"
            opacity="0.8"
          />
        );
      })}

      {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}
      {linePath && (
        <path
          d={linePath}
          fill="none"
          stroke="var(--mg-brand)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {peak && Number(peak.day.value || 0) > 0 && (
        <>
          <line
            x1={peak.x}
            x2={peak.x}
            y1={peak.y}
            y2={plotBottom}
            stroke="var(--mg-brand)"
            strokeWidth="1"
            strokeDasharray="4 5"
            opacity="0.55"
          />
          <circle cx={peak.x} cy={peak.y} r="5.5" fill="var(--mg-bg-surface)" />
          <circle cx={peak.x} cy={peak.y} r="3.6" fill="var(--mg-brand)" />
          <text
            x={clamp(peak.x, plotLeft + 32, plotRight - 32)}
            y={Math.max(16, peak.y - 13)}
            textAnchor="middle"
            fontSize="13"
            fontWeight="800"
            fill="var(--mg-text-primary)"
          >
            {formatMoneyCompact(peak.day.value)}
          </text>
        </>
      )}

      {ticks.map(({ day, index }, tickIndex) => {
        const point = points[index];
        if (!point) return null;
        const textAnchor = tickIndex === 0 ? 'start' : tickIndex === ticks.length - 1 ? 'end' : 'middle';
        return (
          <text
            key={`${day.date}-${tickIndex}`}
            x={point.x}
            y={height - 12}
            textAnchor={textAnchor}
            fontSize="12"
            fontWeight="600"
            fill="var(--mg-text-muted)"
          >
            {formatShortDate(day.date)}
          </text>
        );
      })}
    </svg>
  );
}

function ProductSalesDrawer({ product, onClose }) {
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[100] flex justify-end bg-black/55 backdrop-blur-sm mg-backdrop-in"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="flex h-full w-full max-w-[560px] flex-col border-l border-[var(--mg-border)] bg-[var(--mg-bg-surface)] shadow-2xl mg-modal-in"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Historial de salidas"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--mg-border)] px-5 py-4">
          <h2 className="text-2xl font-black tracking-tight text-[var(--mg-text-primary)]">Historial de salidas</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)] transition hover:text-[var(--mg-text-primary)]"
            aria-label="Cerrar historial"
          >
            <AppIcon name="cerrar" size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          <div className="flex items-center gap-3 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-sm)]">
            <ProductThumb product={product} large />
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-black text-[var(--mg-text-primary)]">{product.productName}</p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                <span className="rounded-lg bg-[var(--mg-bg-elevated)] px-2 py-1 text-[var(--mg-text-secondary)]">
                  {formatUnits(product.quantity)}
                </span>
                <span className="rounded-lg bg-[var(--mg-bg-elevated)] px-2 py-1 text-[var(--mg-text-secondary)]">
                  {formatBs(product.revenue)}
                </span>
                <span className="rounded-lg bg-[var(--mg-success-bg)] px-2 py-1 text-[var(--mg-success-text)]">
                  {product.hasCompleteCost ? `Ganancia ${formatBs(product.profit)}` : 'Sin costo registrado'}
                </span>
              </div>
            </div>
          </div>

          <div className="relative mt-7 ml-2 border-l border-[var(--mg-border)] pl-5">
            {product.history.map((entry) => (
              <div key={entry.saleId} className="relative pb-6 last:pb-0">
                <span className="absolute -left-[27px] top-1.5 h-3 w-3 rounded-full bg-[var(--mg-border)] ring-4 ring-[var(--mg-bg-surface)]" />
                <p className="text-sm font-semibold leading-snug text-[var(--mg-text-secondary)]">
                  {formatDateTime(entry.date)}
                  {entry.saleNumber ? ` — #${String(entry.saleNumber).padStart(4, '0')}` : ''}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm font-bold text-[var(--mg-text-primary)]">
                  <span>{formatUnits(entry.quantity)} · {formatBs(entry.revenue)}</span>
                  <span className="inline-flex items-center gap-1 text-[var(--mg-text-secondary)]">
                    ({PAYMENT_LABELS[entry.paymentMethod] || 'Efectivo'})
                    <AppIcon
                      name={PAYMENT_ICONS[entry.paymentMethod] || 'cash'}
                      size={14}
                      color="var(--mg-brand-text)"
                    />
                  </span>
                </p>
              </div>
            ))}

            {product.history.length === 0 && (
              <p className="py-6 text-sm font-medium text-[var(--mg-text-muted)]">
                No hay ventas de este producto en el periodo seleccionado.
              </p>
            )}
          </div>
        </div>

        <div className="border-t border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-5 py-4 text-center text-xs font-semibold text-[var(--mg-text-secondary)]">
          Mostrando {product.history.length} {product.history.length === 1 ? 'venta' : 'ventas'} en el periodo seleccionado
        </div>
      </div>
    </div>
  );
}

export default function ProductAnalysisReport({
  sales = [],
  saleItems = [],
  products = [],
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  saleNumberById = {},
  businessName = '',
  branches = [],
  reportBranch = 'all',
  onReportBranchChange,
  canSelectBranch = false,
}) {
  const [selectedKey, setSelectedKey] = useState(null);
  const [productMenuOpen, setProductMenuOpen] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [drawerProductKey, setDrawerProductKey] = useState(null);

  const analysis = useMemo(() => buildProductAnalysis({
    sales,
    saleItems,
    products,
    startDate,
    endDate,
    saleNumberById,
  }), [sales, saleItems, products, startDate, endDate, saleNumberById]);

  const selectedProduct = analysis.products.find((product) => product.key === selectedKey)
    || analysis.products[0]
    || null;
  const drawerProduct = analysis.products.find((product) => product.key === drawerProductKey) || null;
  const trend = useMemo(
    () => (selectedProduct ? buildProductTrend(selectedProduct, startDate, endDate) : []),
    [selectedProduct, startDate, endDate]
  );
  const peak = useMemo(() => (
    trend.reduce((best, day) => (Number(day.value || 0) > Number(best.value || 0) ? day : best), { date: null, value: 0 })
  ), [trend]);

  const ranges = useMemo(() => [
    { key: 'day', label: 'Día', range: getDayRange() },
    { key: 'week', label: 'Semana', range: getWeekRange() },
    { key: 'month', label: 'Mes', range: getMonthRange() },
  ], []);

  function selectProduct(key) {
    setSelectedKey(key);
    setProductMenuOpen(false);
  }

  function openDrawer(key) {
    setSelectedKey(key);
    setDrawerProductKey(key);
  }

  function handleExport() {
    if (!analysis.products.length) return;

    const rows = analysis.products.map((product) => [
      product.rank,
      product.productName,
      formatUnits(product.quantity),
      formatBs(product.revenue),
      product.hasCompleteCost ? formatBs(product.profit) : 'Sin costo',
      product.margin === null ? '—' : `${product.margin.toFixed(1)}%`,
      product.stock === null ? '—' : formatUnits(product.stock),
      formatSaleDates(product.saleDates),
    ]);

    const summary = selectedProduct ? [
      { label: 'Producto analizado:', value: selectedProduct.productName },
      { label: 'Unidades vendidas:', value: formatUnits(selectedProduct.quantity) },
      { label: 'Ingresos:', value: formatBs(selectedProduct.revenue) },
      { label: 'Ganancia:', value: selectedProduct.hasCompleteCost ? formatBs(selectedProduct.profit) : 'Sin costo registrado' },
      { label: 'Margen:', value: selectedProduct.margin === null ? '—' : `${selectedProduct.margin.toFixed(1)}%` },
      { label: 'Stock actual:', value: selectedProduct.stock === null ? '—' : formatUnits(selectedProduct.stock) },
      { label: 'Cobrado en efectivo:', value: formatBs(selectedProduct.cashRevenue) },
      { label: 'Cobrado por QR:', value: formatBs(selectedProduct.qrRevenue) },
    ] : undefined;

    exportReportToPDF({
      businessName,
      title: 'Análisis de Productos',
      subtitle: selectedProduct ? `Producto analizado: ${selectedProduct.productName}` : 'Rendimiento detallado por producto.',
      periodLabel: `Periodo: ${formatDateRange(startDate, endDate)}`,
      columns: [
        { label: 'Posición', align: 'center' },
        { label: 'Producto' },
        { label: 'Unidades', align: 'right' },
        { label: 'Ingresos', align: 'right' },
        { label: 'Ganancia', align: 'right' },
        { label: 'Margen', align: 'right' },
        { label: 'Stock', align: 'right' },
        { label: 'Fechas de venta' },
      ],
      rows,
      summary,
    });
  }

  const dateButtonLabel = formatDateRange(startDate, endDate);
  const selectedPeak = peak.value > 0 ? peak : null;

  return (
    <div className="w-full space-y-4">
      <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-sm)] sm:p-5">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]">
              <AppIcon name="reportes" size={24} />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--mg-text-muted)]">Reportes</p>
              <h1 className="truncate text-xl font-black tracking-tight text-[var(--mg-text-primary)] sm:text-2xl">Análisis de Productos</h1>
              <p className="mt-0.5 text-[11px] font-medium leading-snug text-[var(--mg-text-muted)] sm:text-xs">
                Rendimiento detallado, ganancia e histórico por producto.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center xl:justify-end">
            <div className="flex items-center gap-1 rounded-xl bg-[var(--mg-bg-elevated)] p-1">
              {ranges.map((option) => {
                const active = startDate === option.range.start && endDate === option.range.end;
                return (
                  <button
                    key={option.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      onStartDateChange(option.range.start);
                      onEndDateChange(option.range.end);
                    }}
                    className={`min-w-[54px] rounded-lg px-2.5 py-1.5 text-xs font-bold transition-all ${
                      active
                        ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] shadow-sm'
                        : 'text-[var(--mg-text-muted)] hover:bg-[var(--mg-bg-surface)]'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            <div className="relative">
              <button
                type="button"
                aria-expanded={showDatePicker}
                onClick={() => setShowDatePicker((open) => !open)}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3 text-xs font-bold text-[var(--mg-text-secondary)] transition hover:border-[var(--mg-border-hover)] sm:w-auto"
              >
                <AppIcon name="calendario" size={15} />
                <span className="whitespace-nowrap tabular-nums">{dateButtonLabel}</span>
              </button>

              {showDatePicker && (
                <>
                  <button
                    type="button"
                    aria-label="Cerrar selector de fechas"
                    className="fixed inset-0 z-30 cursor-default bg-black/35 sm:bg-transparent"
                    onClick={() => setShowDatePicker(false)}
                  />
                  <div className="fixed inset-x-4 top-1/2 -translate-y-1/2 z-40 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-lg)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:translate-y-0 sm:mt-2 sm:w-[290px]">
                    <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[var(--mg-text-muted)]">Rango de fechas</p>
                    <div className="mt-3 space-y-3">
                      <label className="block">
                        <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-[var(--mg-text-muted)]">Desde</span>
                        <input
                          type="date"
                          value={startDate}
                          max={endDate}
                          onChange={(event) => onStartDateChange(event.target.value)}
                          className="w-full rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-3 py-2 text-xs font-semibold tabular-nums text-[var(--mg-text-primary)] focus:border-[var(--mg-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--mg-accent-bg)]"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-[var(--mg-text-muted)]">Hasta</span>
                        <input
                          type="date"
                          value={endDate}
                          min={startDate}
                          onChange={(event) => onEndDateChange(event.target.value)}
                          className="w-full rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-3 py-2 text-xs font-semibold tabular-nums text-[var(--mg-text-primary)] focus:border-[var(--mg-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--mg-accent-bg)]"
                        />
                      </label>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowDatePicker(false)}
                      className="mt-4 min-h-[38px] w-full rounded-xl bg-[var(--mg-brand)] px-4 text-xs font-black text-[var(--mg-brand-contrast)] transition hover:bg-[var(--mg-brand-hover)]"
                    >
                      Listo
                    </button>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={handleExport}
              disabled={analysis.products.length === 0}
              className="flex h-10 items-center justify-center gap-2 rounded-xl bg-[var(--mg-brand)] px-4 text-xs font-black text-[var(--mg-brand-contrast)] shadow-sm transition hover:bg-[var(--mg-brand-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <AppIcon name="pdf" size={15} />
              Exportar PDF
            </button>

            {canSelectBranch && (
              <BranchSelect
                branches={branches}
                value={reportBranch}
                onChange={onReportBranchChange}
                label="Sede"
                allLabel="Todas"
              />
            )}
          </div>
        </div>
      </div>

      {analysis.products.length === 0 || !selectedProduct ? (
        <EmptyState
          icon="reportes"
          title="Sin ventas en el periodo"
          description="Cambia el rango de fechas para ver el rendimiento y el histórico de tus productos."
        />
      ) : (
        <>
          <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-3.5 shadow-[var(--mg-shadow-sm)] sm:p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="flex min-w-0 items-center gap-3">
                <ProductThumb product={selectedProduct} large />
                <div className="min-w-0 flex-1">
                  <div className="relative flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      aria-expanded={productMenuOpen}
                      onClick={() => setProductMenuOpen((open) => !open)}
                      className="inline-flex min-w-0 items-center gap-1.5 text-left text-lg font-black tracking-tight text-[var(--mg-text-primary)]"
                    >
                      <span className="truncate">{selectedProduct.productName}</span>
                      <AppIcon name="siguiente" size={16} className="rotate-90 text-[var(--mg-text-muted)]" />
                    </button>
                    <span className="rounded-full bg-[var(--mg-bg-elevated)] px-2.5 py-1 text-[10px] font-bold text-[var(--mg-text-secondary)]">
                      {selectedProduct.category}
                    </span>

                    {productMenuOpen && (
                      <>
                        <button
                          type="button"
                          aria-label="Cerrar lista de productos"
                          className="fixed inset-0 z-30 cursor-default"
                          onClick={() => setProductMenuOpen(false)}
                        />
                        <div className="absolute left-0 top-full z-40 mt-2 max-h-80 w-[min(430px,86vw)] overflow-y-auto rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-2 shadow-[var(--mg-shadow-lg)]">
                          {analysis.products.map((product) => (
                            <button
                              key={product.key}
                              type="button"
                              onClick={() => selectProduct(product.key)}
                              className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition ${
                                product.key === selectedProduct.key
                                  ? 'bg-[var(--mg-brand-bg)]'
                                  : 'hover:bg-[var(--mg-bg-elevated)]'
                              }`}
                            >
                              <ProductThumb product={product} />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-bold text-[var(--mg-text-primary)]">{product.productName}</span>
                                <span className="block text-[10px] font-semibold text-[var(--mg-text-muted)]">
                                  {product.category} · {formatUnits(product.quantity)} · {formatBs(product.revenue)}
                                </span>
                              </span>
                              {product.key === selectedProduct.key && (
                                <AppIcon name="check" size={16} color="var(--mg-brand-text)" />
                              )}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>

                  <p className="mt-1 text-xs font-semibold text-[var(--mg-text-secondary)]">
                    P. Compra: {selectedProduct.supplierPrice === null ? '—' : formatBs(selectedProduct.supplierPrice)}
                    <span className="px-1.5 text-[var(--mg-text-muted)]">·</span>
                    P. Venta: {selectedProduct.salePrice === null ? '—' : formatBs(selectedProduct.salePrice)}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => openDrawer(selectedProduct.key)}
                className="inline-flex min-h-[38px] items-center justify-center gap-2 self-start rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3 text-xs font-bold text-[var(--mg-text-secondary)] transition hover:border-[var(--mg-border-hover)] sm:ml-auto sm:self-auto"
              >
                <AppIcon name="detalle" size={16} />
                Ver fechas de venta
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="flex flex-col rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-sm)] sm:p-5">
              <SectionHeading>Tendencia de ingresos por día</SectionHeading>
              <div className="mt-3 flex-1">
                <RevenueChart days={trend} />
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--mg-border)] pt-3 text-xs font-semibold text-[var(--mg-text-secondary)]">
                <span>Periodo: {formatShortDate(startDate)}–{formatShortDate(endDate)}</span>
                <span>
                  Pico: {selectedPeak ? `${formatShortDate(selectedPeak.date)} · ` : '—'}
                  <span className="font-black text-[var(--mg-success-text)]">
                    {selectedPeak ? formatMoneyCompact(selectedPeak.value) : ''}
                  </span>
                </span>
              </div>
            </div>

            <div className="flex flex-col rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-sm)] sm:p-5">
              <SectionHeading>Desglose</SectionHeading>

              <div className="mt-4 grid grid-cols-2 overflow-hidden rounded-xl border border-[var(--mg-border)]">
                <div className="border-b border-r border-[var(--mg-border)] px-3 py-4 text-center">
                  <p className="text-[10px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">Unidades</p>
                  <p className="mt-1 text-2xl font-black tracking-tight text-[var(--mg-text-primary)] tabular-nums sm:text-3xl">{formatUnits(selectedProduct.quantity)}</p>
                </div>
                <div className="border-b border-[var(--mg-border)] px-3 py-4 text-center">
                  <p className="text-[10px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">Ingresos</p>
                  <p className="mt-1 text-2xl font-black tracking-tight text-[var(--mg-text-primary)] tabular-nums sm:text-3xl">{formatBs(selectedProduct.revenue)}</p>
                </div>
                <div className="border-r border-[var(--mg-border)] px-3 py-4 text-center">
                  <p className="text-[10px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">Ganancia</p>
                  <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5">
                    <p className={`text-2xl font-black tracking-tight tabular-nums sm:text-3xl ${selectedProduct.hasCompleteCost ? 'text-[var(--mg-success-text)]' : 'text-[var(--mg-text-muted)]'}`}>
                      {selectedProduct.hasCompleteCost ? formatBs(selectedProduct.profit) : '—'}
                    </p>
                    {selectedProduct.margin !== null && (
                      <span className="rounded-full bg-[var(--mg-success-bg)] px-2 py-0.5 text-[10px] font-black text-[var(--mg-success-text)]">
                        {selectedProduct.margin.toFixed(1)}%
                      </span>
                    )}
                  </div>
                </div>
                <div className="px-3 py-4 text-center">
                  <p className="text-[10px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">Stock</p>
                  <p className="mt-1 text-2xl font-black tracking-tight text-[var(--mg-text-primary)] tabular-nums sm:text-3xl">
                    {selectedProduct.stock === null ? '—' : formatUnits(selectedProduct.stock)}
                  </p>
                </div>
              </div>

              <div className="mt-auto border-t border-[var(--mg-border)] pt-4 text-center">
                <p className="flex flex-wrap items-center justify-center gap-x-2 text-lg font-black tracking-tight text-[var(--mg-text-primary)] sm:text-2xl">
                  <span>Efectivo {formatMoneyCompact(selectedProduct.cashRevenue)}</span>
                  <span className="text-[var(--mg-text-muted)]">·</span>
                  <span>QR {formatMoneyCompact(selectedProduct.qrRevenue)}</span>
                  {selectedProduct.otherRevenue > 0 && (
                    <>
                      <span className="text-[var(--mg-text-muted)]">·</span>
                      <span>Otros {formatMoneyCompact(selectedProduct.otherRevenue)}</span>
                    </>
                  )}
                </p>
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] shadow-[var(--mg-shadow-sm)]">
            <div className="border-b border-[var(--mg-border)] px-4 py-3 sm:px-5">
              <h2 className="text-sm font-black tracking-tight text-[var(--mg-text-primary)] sm:text-base">Productos del periodo</h2>
            </div>

            <div className="divide-y divide-[var(--mg-separator)] lg:hidden">
              {analysis.products.map((product) => (
                <div
                  key={`m-${product.key}`}
                  onClick={() => setSelectedKey(product.key)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setSelectedKey(product.key);
                    }
                  }}
                  className={`flex items-center gap-3 px-3.5 py-3 transition-colors active:bg-[var(--mg-bg-elevated)] ${
                    product.key === selectedProduct.key ? 'bg-[var(--mg-brand-bg)]' : ''
                  }`}
                >
                  <RankBadge rank={product.rank} />
                  <ProductThumb product={product} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-[var(--mg-text-primary)]">{product.productName}</p>
                    <p className="mt-0.5 text-[11px] font-semibold tabular-nums text-[var(--mg-text-muted)]">
                      {formatUnits(product.quantity)} · {formatBs(product.revenue)}
                      {product.hasCompleteCost ? ` · Gan. ${formatBs(product.profit)}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      openDrawer(product.key);
                    }}
                    aria-label={`Historial de ${product.productName}`}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-[var(--mg-text-secondary)] active:scale-95"
                  >
                    <AppIcon name="detalle" size={16} />
                  </button>
                </div>
              ))}
            </div>

            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full min-w-[820px] border-collapse text-sm" aria-label="Productos del periodo">
                <thead className="sr-only">
                  <tr>
                    <th>Posición</th>
                    <th>Producto</th>
                    <th>Unidades vendidas</th>
                    <th>Ingresos</th>
                    <th>Ganancia</th>
                    <th>Margen</th>
                    <th>Fechas de venta</th>
                    <th>Historial</th>
                  </tr>
                </thead>
                <tbody>
                  {analysis.products.map((product) => (
                    <tr
                      key={product.key}
                      onClick={() => setSelectedKey(product.key)}
                      className={`cursor-pointer border-b border-[var(--mg-border)] last:border-b-0 transition ${
                        product.key === selectedProduct.key
                          ? 'bg-[var(--mg-brand-bg)]'
                          : 'hover:bg-[var(--mg-bg-elevated)]'
                      }`}
                    >
                      <td className="w-14 py-2.5 pl-4 pr-1">
                        <RankBadge rank={product.rank} />
                      </td>
                      <td className="min-w-[220px] py-2.5 pr-4">
                        <div className="flex items-center gap-3">
                          <ProductThumb product={product} />
                          <span className="truncate font-bold text-[var(--mg-text-primary)]">{product.productName}</span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-center font-semibold tabular-nums text-[var(--mg-text-secondary)]">{formatUnits(product.quantity)}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums text-[var(--mg-text-secondary)]">{formatBs(product.revenue)}</td>
                      <td className={`whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums ${product.hasCompleteCost ? 'text-[var(--mg-text-secondary)]' : 'text-[var(--mg-text-muted)]'}`}>
                        {product.hasCompleteCost ? formatBs(product.profit) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums text-[var(--mg-text-secondary)]">
                        {product.margin === null ? '—' : `${product.margin.toFixed(1)}%`}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-center text-xs font-semibold text-[var(--mg-text-secondary)]">{formatSaleDates(product.saleDates)}</td>
                      <td className="py-2.5 pl-2 pr-4 text-right">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            openDrawer(product.key);
                          }}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-[var(--mg-text-secondary)] transition hover:border-[var(--mg-border-hover)] hover:text-[var(--mg-brand-text)]"
                          aria-label={`Ver fechas de venta de ${product.productName}`}
                        >
                          <AppIcon name="detalle" size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {drawerProduct && (
        <ProductSalesDrawer
          product={drawerProduct}
          onClose={() => setDrawerProductKey(null)}
        />
      )}
    </div>
  );
}
