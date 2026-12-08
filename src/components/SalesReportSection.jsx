import { useState, useEffect } from 'react';
import { AppIcon } from './icons';
import MetricCard from './ui/MetricCard';
import { getDayRange, getWeekRange, getMonthRange } from '../utils/dateRanges';
import { ChristmasSantaHat } from './christmas/ChristmasDecorations';

function formatDisplayDate(iso) {
  const parts = String(iso || '').split('-');
  if (parts.length !== 3) return iso || '';
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function ChevronDown({ className = '' }) {
  return (
    <svg
      className={`h-3.5 w-3.5 shrink-0 ${className}`}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2.2}
      aria-hidden="true"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
    </svg>
  );
}

function FilterSelectPill({ icon, label, value, onChange, ariaLabel, children }) {
  return (
    <label className="relative inline-flex h-9 max-w-full cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] pl-2.5 pr-7 text-xs transition-colors hover:border-[var(--mg-border-hover)]">
      <AppIcon name={icon} size={13} color="var(--mg-accent-text)" />
      <span className="shrink-0 font-medium text-[var(--mg-text-muted)]">{label}:</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={ariaLabel}
        className="max-w-[140px] cursor-pointer appearance-none truncate bg-transparent font-bold text-[var(--mg-text-primary)] focus:outline-none"
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2 text-[var(--mg-text-muted)]" />
    </label>
  );
}

export default function SalesReportSection({
  isCancelledOrderReport,
  reportView,
  onReportViewChange,
  canExport,
  onExport,
  exportDisabled,
  search,
  onSearchChange,
  branches,
  branch,
  onBranchChange,
  payment,
  onPaymentChange,
  category,
  onCategoryChange,
  categories,
  isRestaurantMode,
  serviceFilter = 'Todos',
  onServiceFilterChange,
  orderFilter,
  onOrderFilterChange,
  isOwner,
  cashier,
  onCashierChange,
  sellers,
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  canSeeCosts,
  netSales,
  netSalesHint,
  unitsSold,
  averageTicket,
  profit,
  changesCount = 0,
  changesMetrics = null,
  table,
}) {
  const [datePopoverOpen, setDatePopoverOpen] = useState(false);
  const isChangesView = isRestaurantMode && reportView === 'cambios';

  useEffect(() => {
    if (!datePopoverOpen) return;
    function handleKeyDown(event) {
      if (event.key === 'Escape') setDatePopoverOpen(false);
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [datePopoverOpen]);

  const quickRanges = [
    { key: 'day', label: 'Día', range: getDayRange() },
    { key: 'week', label: 'Semana', range: getWeekRange() },
    { key: 'month', label: 'Mes', range: getMonthRange() },
  ];

  const optionClass = 'bg-[var(--mg-bg-surface)] text-[var(--mg-text-primary)]';

  return (
    <div className="flex-1 min-h-0 overflow-y-auto pb-24 lg:pb-6 space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3.5">
          <span
            className={`logo-container relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
              !isChangesView && isCancelledOrderReport
                ? 'border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]'
                : 'border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-accent-text)]'
            }`}
          >
            <AppIcon name={isChangesView ? 'historial' : 'carrito'} size={20} />
            <ChristmasSantaHat size="sm" />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--mg-text-muted)]">
              Reportes
            </p>
            <h1 className="truncate text-xl font-black tracking-tight text-[var(--mg-accent-text)] sm:text-2xl">
              {isChangesView
                ? 'Registro de Cambios'
                : isCancelledOrderReport
                  ? 'Pedidos Cancelados'
                  : 'Reporte de Ventas'}
            </h1>
            <p className="mt-0.5 truncate text-xs font-medium text-[var(--mg-text-secondary)]">
              {isChangesView
                ? 'Pedidos editados, cancelaciones y ajustes de cantidades.'
                : isCancelledOrderReport
                  ? 'Importes de pedidos anulados; no se contabilizan como ventas netas.'
                  : 'Historial detallado de ventas por producto o ticket.'}
            </p>
          </div>
        </div>

        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center shrink-0">
          <div
            className="flex max-w-full items-center gap-1 overflow-x-auto scrollbar-none rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-1 shadow-[var(--mg-shadow-sm)] sm:rounded-full"
            role="tablist"
            aria-label="Vista del reporte de ventas"
          >
            {[
              { id: 'producto', label: 'Por producto' },
              { id: 'ticket', label: 'Por ticket' },
              ...(isRestaurantMode ? [{ id: 'cambios', label: 'Registro de Cambios', badge: changesCount }] : []),
            ].map((option) => {
              const active = reportView === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onReportViewChange(option.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-all sm:rounded-full sm:px-3.5 ${
                    active
                      ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] shadow-sm'
                      : 'text-[var(--mg-text-secondary)] hover:text-[var(--mg-text-primary)]'
                  }`}
                >
                  <span>{option.label}</span>
                  {option.badge > 0 && (
                    <span
                      className={`inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-black tabular-nums leading-none ${
                        active
                          ? 'bg-white/20 text-[var(--mg-brand-contrast)]'
                          : 'bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)] border border-[var(--mg-gold-border)]'
                      }`}
                    >
                      {option.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {canExport && (
            <button
              type="button"
              onClick={onExport}
              disabled={exportDisabled}
              title={exportDisabled ? 'No hay datos en el período seleccionado' : undefined}
              className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-xl bg-[var(--mg-brand)] px-4 py-2 text-xs font-bold text-[var(--mg-brand-contrast)] shadow-sm transition-all hover:bg-[var(--mg-brand-hover)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100 sm:w-auto"
            >
              <AppIcon name="pdf" size={14} />
              Exportar PDF
            </button>
          )}
        </div>
      </header>

      <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-2.5 shadow-[var(--mg-shadow-sm)]">
        <div className="flex flex-col gap-2 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
            <div className="relative w-full sm:w-44 min-w-[140px]">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--mg-text-muted)]">
                <AppIcon name="search" size={14} />
              </span>
              <input
                type="search"
                value={search}
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder="Buscar..."
                aria-label="Filtrar reporte por producto"
                className="h-9 w-full rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] pl-8 pr-3 text-xs font-medium text-[var(--mg-text-primary)] placeholder:text-[var(--mg-text-muted)] transition-colors focus:border-[var(--mg-accent)] focus:outline-none"
              />
            </div>

            {branches.length > 1 && (
              <FilterSelectPill
                icon="tienda"
                label="Sede"
                value={branch}
                onChange={onBranchChange}
                ariaLabel="Elegir sede"
              >
                <option value="all" className={optionClass}>Todas</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id} className={optionClass}>{b.name}</option>
                ))}
              </FilterSelectPill>
            )}

            {!isChangesView && (
              <>
                <FilterSelectPill
                  icon="qr"
                  label="Pago"
                  value={payment}
                  onChange={onPaymentChange}
                  ariaLabel="Filtrar reporte por método de pago"
                >
                  <option value="Todos" className={optionClass}>Todos</option>
                  <option value="cash" className={optionClass}>Efectivo</option>
                  <option value="qr" className={optionClass}>QR</option>
                  <option value="mixto" className={optionClass}>Mixto</option>
                  <option value="fiado" className={optionClass}>Fiado</option>
                </FilterSelectPill>

                <FilterSelectPill
                  icon="etiqueta"
                  label="Categoría"
                  value={category}
                  onChange={onCategoryChange}
                  ariaLabel="Filtrar reporte por categoría"
                >
                  <option value="Todas" className={optionClass}>Todas</option>
                  {category !== 'Todas' && !categories.includes(category) ? (
                    <option value={category} className={optionClass}>{category}</option>
                  ) : null}
                  {categories.map((name) => (
                    <option key={name} value={name} className={optionClass}>{name}</option>
                  ))}
                </FilterSelectPill>

                {isRestaurantMode && typeof onServiceFilterChange === 'function' && (
                  <FilterSelectPill
                    icon="paquete"
                    label="Consumo"
                    value={serviceFilter}
                    onChange={onServiceFilterChange}
                    ariaLabel="Filtrar reporte por consumo"
                  >
                    <option value="Todos" className={optionClass}>Todos</option>
                    <option value="mesa" className={optionClass}>Mesa (Todas)</option>
                    <option value="sala_comedor" className={optionClass}>Mesa · Sala Comedor</option>
                    <option value="patio_bar" className={optionClass}>Mesa · Patio Bar</option>
                    <option value="para_llevar" className={optionClass}>Para llevar</option>
                  </FilterSelectPill>
                )}

                {isRestaurantMode && (
                  <FilterSelectPill
                    icon="restaurante"
                    label="Pedido"
                    value={orderFilter}
                    onChange={onOrderFilterChange}
                    ariaLabel="Filtrar reporte por tipo de pedido"
                  >
                    <option value="all" className={optionClass}>Vigentes</option>
                    <option value="regular" className={optionClass}>Regulares</option>
                    <option value="edited" className={optionClass}>Editados</option>
                    <option value="cancelled" className={optionClass}>Cancelados</option>
                  </FilterSelectPill>
                )}
              </>
            )}

            {isOwner && (
              <FilterSelectPill
                icon="equipo"
                label="Cajero"
                value={cashier}
                onChange={onCashierChange}
                ariaLabel="Filtrar reporte por cajero"
              >
                <option value="Todos" className={optionClass}>Todos</option>
                {cashier !== 'Todos' && !sellers.includes(cashier) ? (
                  <option value={cashier} className={optionClass}>{cashier}</option>
                ) : null}
                {sellers.map((name) => (
                  <option key={name} value={name} className={optionClass}>{name}</option>
                ))}
              </FilterSelectPill>
            )}
          </div>

          <div className="hidden xl:block h-6 w-px shrink-0 bg-[var(--mg-border)]" />

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex h-9 items-center rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-0.5">
              {quickRanges.map(({ key, label, range }) => {
                const active = startDate === range.start && endDate === range.end;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      onStartDateChange(range.start);
                      onEndDateChange(range.end);
                      setDatePopoverOpen(false);
                    }}
                    className={`h-full rounded-[10px] px-3 text-xs transition-all whitespace-nowrap ${
                      active
                        ? 'bg-[var(--mg-bg-section)] font-bold text-[var(--mg-text-primary)] shadow-sm'
                        : 'font-medium text-[var(--mg-text-muted)] hover:text-[var(--mg-text-primary)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setDatePopoverOpen((v) => !v)}
                aria-expanded={datePopoverOpen}
                aria-label="Seleccionar rango de fechas"
                className="inline-flex h-9 items-center gap-2 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-3 text-xs font-semibold text-[var(--mg-text-primary)] tabular-nums transition-colors hover:border-[var(--mg-border-hover)]"
              >
                <AppIcon name="calendario" size={14} className="text-[var(--mg-text-muted)]" />
                <span>{formatDisplayDate(startDate)} — {formatDisplayDate(endDate)}</span>
                <ChevronDown className="text-[var(--mg-text-muted)]" />
              </button>

              {datePopoverOpen && (
                <>
                  <div className="fixed inset-0 z-20 bg-black/25 sm:bg-transparent" onClick={() => setDatePopoverOpen(false)} />
                  <div
                    role="dialog"
                    aria-label="Rango de fechas"
                    className="fixed inset-x-4 top-1/2 -translate-y-1/2 z-30 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-lg)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:translate-y-0 sm:mt-2 sm:w-72 sm:p-3.5"
                  >
                    <div className="grid grid-cols-1 gap-2.5">
                      <label className="flex flex-col gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--mg-text-muted)]">
                          Desde
                        </span>
                        <input
                          type="date"
                          value={startDate}
                          aria-label="Fecha desde"
                          onChange={(event) => onStartDateChange(event.target.value)}
                          className="w-full cursor-pointer rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-3 py-2 text-xs font-semibold tabular-nums text-[var(--mg-text-primary)] focus:border-[var(--mg-accent)] focus:outline-none"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--mg-text-muted)]">
                          Hasta
                        </span>
                        <input
                          type="date"
                          value={endDate}
                          aria-label="Fecha hasta"
                          onChange={(event) => onEndDateChange(event.target.value)}
                          className="w-full cursor-pointer rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-3 py-2 text-xs font-semibold tabular-nums text-[var(--mg-text-primary)] focus:border-[var(--mg-accent)] focus:outline-none"
                        />
                      </label>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {isChangesView && changesMetrics ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="Pedidos editados"
            value={changesMetrics.edited}
            hint="Con productos o cantidades modificados"
            icon="editar"
            tone="warning"
          />
          <MetricCard
            label="Pedidos cancelados"
            value={changesMetrics.cancelled}
            hint="Anulados en el período"
            icon="cancelar"
            tone="danger"
          />
          <MetricCard
            label="Movimientos"
            value={changesMetrics.totalChanges}
            hint="Cambios registrados"
            icon="historial"
            tone="brand"
          />
          <MetricCard
            label="Impacto neto"
            value={changesMetrics.netImpact}
            hint="Diferencia en monto"
            icon="caja"
            tone="neutral"
          />
        </div>
      ) : (
        <div className={`grid grid-cols-2 gap-3 ${isCancelledOrderReport || !canSeeCosts ? 'lg:grid-cols-3' : 'lg:grid-cols-4'}`}>
          <MetricCard
            label={isCancelledOrderReport ? 'Monto cancelado' : 'Ventas netas'}
            value={netSales}
            hint={netSalesHint}
            icon="caja"
            tone={isCancelledOrderReport ? 'danger' : 'brand'}
          />
          <MetricCard
            label={isCancelledOrderReport ? 'Unidades canceladas' : 'Unidades vendidas'}
            value={unitsSold}
            hint={isCancelledOrderReport ? 'En pedidos anulados' : 'En el período'}
            icon="paquete"
            tone="action"
          />
          <MetricCard
            label={isCancelledOrderReport ? 'Promedio cancelado' : 'Ticket promedio'}
            value={averageTicket}
            hint={isCancelledOrderReport ? 'Por pedido anulado' : 'Por venta'}
            icon="recibo"
            tone="neutral"
          />
          {canSeeCosts && !isCancelledOrderReport ? (
            <MetricCard
              label="Ganancia"
              value={profit}
              hint="Ventas menos costo"
              icon="ranking"
              tone="success"
            />
          ) : null}
        </div>
      )}

      {table}
    </div>
  );
}
