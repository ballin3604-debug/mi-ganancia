import { useEffect, useRef, useState } from 'react';
import { AppIcon } from '../icons';
import { exportRestaurantExcelReport } from '../../services/excelReports';

export const RANGES = [
  { key: 'today', label: 'Hoy' },
  { key: 'week', label: 'Últimos 7 días' },
  { key: 'month', label: 'Este mes' },
  { key: 'all', label: 'Todo' },
];

export const BOOKS = [
  { key: 'full', label: 'Libro completo', hint: 'Todas las hojas juntas', icon: 'csv' },
  { key: 'sales', label: 'Ventas', hint: 'Resumen y detalle', icon: 'reportes' },
  { key: 'products', label: 'Platos y margen', hint: 'Rentabilidad y unidades', icon: 'ranking' },
  { key: 'inventory', label: 'Inventario', hint: 'Stock y alertas', icon: 'paquete' },
  { key: 'purchases', label: 'Compras', hint: 'Reposiciones e insumos', icon: 'nuevoProducto' },
  { key: 'expenses', label: 'Egresos', hint: 'Gastos operativos', icon: 'gastos' },
  { key: 'cash', label: 'Caja', hint: 'Sesiones y arqueos', icon: 'caja' },
  { key: 'debts', label: 'Fiados', hint: 'Saldo por cobrar', icon: 'fiado' },
];

function useExcelExporter({ businessId, businessName, branches, branchId, onSuccess }) {
  const [range, setRange] = useState('today');
  const [book, setBook] = useState('full');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const branchName = branchId
    ? branches.find((b) => b.id === branchId)?.name || 'Sucursal'
    : 'Todas las sucursales';

  async function handleExport() {
    if (!businessId || busy) return;
    setBusy(true);
    setError('');
    try {
      await exportRestaurantExcelReport({
        businessId,
        businessName,
        branchId,
        branchName,
        range,
        book,
      });
      if (onSuccess) onSuccess();
    } catch (err) {
      console.error('Error exportando Excel:', err);
      setError('No se pudo generar el Excel. Intenta nuevamente.');
    } finally {
      setBusy(false);
    }
  }

  return {
    range,
    setRange,
    book,
    setBook,
    busy,
    error,
    setError,
    branchName,
    selectedBook: BOOKS.find((b) => b.key === book) || BOOKS[0],
    selectedRange: RANGES.find((r) => r.key === range) || RANGES[0],
    handleExport,
  };
}

export function ExcelExportButton({ businessId, businessName, branches = [], branchId = null }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const {
    range,
    setRange,
    book,
    setBook,
    busy,
    error,
    setError,
    selectedBook,
    handleExport,
  } = useExcelExporter({
    businessId,
    businessName,
    branches,
    branchId,
    onSuccess: () => setOpen(false),
  });

  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setError('');
          setOpen((prev) => !prev);
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="inline-flex h-10 items-center gap-2 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3.5 text-xs font-bold text-[var(--mg-text-primary)] shadow-[var(--mg-shadow-sm)] transition-colors hover:border-[var(--mg-border-hover)] hover:bg-[var(--mg-bg-elevated)] active:scale-[0.98]"
      >
        <AppIcon name="csv" size={15} className="shrink-0 text-[var(--mg-success-text)]" />
        <span>Exportar Excel</span>
        <span className="rounded-md border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-1.5 py-0.5 text-[10px] font-extrabold text-[var(--mg-success-text)]">
          .xlsx
        </span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 sm:contents"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-label="Exportar reportes en Excel"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[350px] rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-lg)] sm:absolute sm:right-0 sm:top-full sm:z-40 sm:mt-2 sm:w-[350px]"
          >
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]">
                <AppIcon name="csv" size={14} />
              </span>
              <div>
                <p className="text-xs font-black text-[var(--mg-text-primary)]">Reportes Excel (.xlsx)</p>
                <p className="text-[10px] text-[var(--mg-text-muted)]">Elige período y libro contable</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cerrar menú de Excel"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--mg-text-muted)] transition-colors hover:bg-[var(--mg-bg-elevated)] hover:text-[var(--mg-text-primary)]"
            >
              <AppIcon name="cerrar" size={14} />
            </button>
          </div>

          <div className="mb-3 flex flex-wrap gap-1.5 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-1">
            {RANGES.map((r) => {
              const active = range === r.key;
              return (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => setRange(r.key)}
                  className={`flex-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition-colors ${
                    active
                      ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast,#FFFFFF)]'
                      : 'text-[var(--mg-text-secondary)] hover:text-[var(--mg-text-primary)]'
                  }`}
                >
                  {r.label}
                </button>
              );
            })}
          </div>

          <div className="mb-3 grid grid-cols-2 gap-1.5">
            {BOOKS.map((b) => {
              const active = book === b.key;
              return (
                <button
                  key={b.key}
                  type="button"
                  onClick={() => setBook(b.key)}
                  className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-[11px] font-bold transition-colors ${
                    active
                      ? 'border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]'
                      : 'border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] hover:border-[var(--mg-border-hover)]'
                  }`}
                >
                  <AppIcon name={b.icon} size={13} className="shrink-0" />
                  <span className="truncate">{b.label}</span>
                </button>
              );
            })}
          </div>

          {error && (
            <p className="mb-2.5 rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-3 py-2 text-[11px] font-semibold text-[var(--mg-danger)]">
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={handleExport}
            disabled={busy || !businessId}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--mg-brand)] px-4 text-xs font-black text-[var(--mg-brand-contrast,#FFFFFF)] transition-colors hover:bg-[var(--mg-brand-hover)] disabled:opacity-50"
          >
            <AppIcon name="respaldo" size={14} />
            {busy ? 'Generando Excel…' : `Descargar ${selectedBook.label}`}
          </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ExcelReportsCard({ businessId, businessName, branches = [], branchId = null }) {
  const {
    range,
    setRange,
    book,
    setBook,
    busy,
    error,
    branchName,
    selectedBook,
    selectedRange,
    handleExport,
  } = useExcelExporter({ businessId, businessName, branches, branchId });

  return (
    <section className="bg-[var(--mg-bg-surface)] rounded-3xl border border-[var(--mg-border)] p-4 sm:p-5 shadow-[var(--mg-shadow-sm)] space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.14em] text-[var(--mg-accent-text)] bg-[var(--mg-accent-bg)] border border-[var(--mg-accent-border)] px-2.5 py-0.5 rounded-full">
            <AppIcon name="csv" size={12} /> Reportes Excel
          </span>
          <h3 className="mt-1.5 text-base font-black text-[var(--mg-brand-text)]">
            Contabilidad y rendimiento (.xlsx)
          </h3>
          <p className="text-xs text-[var(--mg-text-muted)]">
            Hojas separadas con tablas, subtotales y formulas contables reales.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 bg-[var(--mg-bg-elevated)] p-1 rounded-2xl border border-[var(--mg-border)]">
          {RANGES.map((r) => {
            const active = range === r.key;
            return (
              <button
                key={r.key}
                type="button"
                onClick={() => setRange(r.key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all min-h-[34px] ${
                  active
                    ? 'bg-[var(--mg-brand)] text-white shadow-sm'
                    : 'text-[var(--mg-text-secondary)] hover:text-[var(--mg-text-primary)]'
                }`}
              >
                {r.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {BOOKS.map((b) => {
          const active = book === b.key;
          return (
            <button
              key={b.key}
              type="button"
              onClick={() => setBook(b.key)}
              className={`text-left p-3 rounded-2xl border transition-all active:scale-[0.98] ${
                active
                  ? 'border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] shadow-sm'
                  : 'border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] hover:border-[var(--mg-border-hover)]'
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                    active ? 'bg-[var(--mg-brand)] text-white' : 'bg-[var(--mg-bg-surface)] text-[var(--mg-text-muted)] border border-[var(--mg-border)]'
                  }`}
                >
                  <AppIcon name={b.icon} size={14} />
                </span>
                <p className={`text-xs font-black leading-tight ${active ? 'text-[var(--mg-brand-text)]' : 'text-[var(--mg-text-primary)]'}`}>
                  {b.label}
                </p>
              </div>
              <p className="mt-1.5 text-[10px] text-[var(--mg-text-muted)] leading-snug">{b.hint}</p>
            </button>
          );
        })}
      </div>

      {error && (
        <p className="rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-3 py-2 text-xs font-semibold text-[var(--mg-danger)]">
          {error}
        </p>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-1 border-t border-[var(--mg-separator)]">
        <p className="text-[11px] text-[var(--mg-text-muted)]">
          Sede: <strong className="text-[var(--mg-text-secondary)]">{branchName}</strong> · Rango:{' '}
          <strong className="text-[var(--mg-text-secondary)]">{selectedRange.label}</strong>
        </p>
        <button
          type="button"
          onClick={handleExport}
          disabled={busy || !businessId}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-[var(--mg-brand)] hover:bg-[var(--mg-brand-hover)] text-white text-xs font-black shadow-sm transition-colors disabled:opacity-50 min-h-[42px]"
        >
          <AppIcon name="respaldo" size={15} />
          {busy ? 'Generando Excel...' : `Descargar ${selectedBook.label} (.xlsx)`}
        </button>
      </div>
    </section>
  );
}
