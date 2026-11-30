import { useState } from 'react';
import { AppIcon } from '../icons';
import { exportRestaurantExcelReport } from '../../services/excelReports';

const RANGES = [
  { id: 'today', label: 'Hoy' },
  { id: 'week', label: '7 días' },
  { id: 'month', label: 'Este mes' },
  { id: 'all', label: 'Todo' },
];

const BOOKS = [
  { id: 'full', label: 'Libro gerencial completo' },
  { id: 'sales', label: 'Ventas y pedidos' },
  { id: 'products', label: 'Ranking y rentabilidad' },
  { id: 'inventory', label: 'Inventario y stock' },
  { id: 'purchases', label: 'Compras y proveedores' },
  { id: 'expenses', label: 'Gastos y egresos' },
  { id: 'cash', label: 'Cierres de caja' },
  { id: 'debts', label: 'Fiados por cobrar' },
];

function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="inline-block h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"
    />
  );
}

export function ExcelReportsCard({
  businessId,
  businessName = 'Mi restaurante',
  branches = [],
  branchId = null,
}) {
  const [range, setRange] = useState('month');
  const [book, setBook] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [lastDone, setLastDone] = useState(false);

  function changeRange(nextRange) {
    setRange(nextRange);
    setLastDone(false);
    setError('');
  }

  function changeBook(nextBook) {
    setBook(nextBook);
    setLastDone(false);
    setError('');
  }

  async function handleDownload() {
    if (!businessId || !book || busy) return;
    setBusy(true);
    setError('');
    setLastDone(false);
    try {
      await exportRestaurantExcelReport(businessId, {
        kind: book,
        range,
        branchId,
        businessName,
        branches,
      });
      setLastDone(true);
    } catch (err) {
      console.error(err);
      setError(err?.message || 'No se pudo generar el Excel. Intentá de nuevo.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-3xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-sm)] sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)]">
            <AppIcon name="csv" size={18} />
          </span>
          <h3 className="text-sm font-black text-[var(--mg-brand-text)]">Reportes Excel</h3>
          <span className="rounded-full border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-[var(--mg-success-text)]">
            .xlsx
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Período de los reportes">
          {RANGES.map((item) => {
            const active = range === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => changeRange(item.id)}
                aria-pressed={active}
                className={`min-h-[30px] rounded-lg border px-2.5 text-[10px] font-black transition-colors ${
                  active
                    ? 'border-[var(--mg-brand)] bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)]'
                    : 'border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] hover:border-[var(--mg-accent-border)] hover:text-[var(--mg-accent-text)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <select
          value={book}
          onChange={(event) => changeBook(event.target.value)}
          aria-label="Libro de Excel"
          className="mg-input min-h-[44px] flex-1 py-2.5 text-xs font-bold"
        >
          <option value="" disabled>Seleccionar libro...</option>
          {BOOKS.map((item) => (
            <option key={item.id} value={item.id}>{item.label}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={handleDownload}
          disabled={!book || busy}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-4 text-xs font-black text-[#0B2D20] shadow-[var(--mg-shadow-sm)] transition-transform hover:bg-[#F3F9F6] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? (
            <>
              <Spinner /> Generando...
            </>
          ) : (
            <>
              <AppIcon name="csv" size={15} /> {book === '' || book === 'full' ? 'Descargar libro' : 'Descargar Excel'}
            </>
          )}
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-3 py-2 text-[11px] font-bold text-[var(--mg-danger)]">
          {error}
        </p>
      )}

      {lastDone && !error && (
        <p role="status" className="mt-3 rounded-xl border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-3 py-2 text-[11px] font-bold text-[var(--mg-success-text)]">
          Excel generado correctamente. Revisá la carpeta de descargas de tu dispositivo.
        </p>
      )}
    </section>
  );
}
