import { useEffect, useState } from 'react';
import { AppIcon } from '../icons';
import { formatBs } from '../../utils/currency';
import {
  exportRestaurantExcelReport,
  getExcelReportSummary,
} from '../../services/excelReports';

const RANGES = [
  { id: 'today', label: 'Hoy' },
  { id: 'week', label: '7 días' },
  { id: 'month', label: 'Este mes' },
  { id: 'all', label: 'Todo' },
];

const REPORTS = [
  {
    id: 'sales',
    icon: 'recibo',
    title: 'Ventas y pedidos',
    desc: 'Cada venta con cliente, método de pago y detalle de productos.',
    tag: '2 hojas',
    tile: 'bg-[var(--mg-accent-bg)] text-[var(--mg-accent-text)]',
  },
  {
    id: 'products',
    icon: 'ranking',
    title: 'Ranking y rentabilidad',
    desc: 'Platos más vendidos, ganancia, margen y participación.',
    tag: '2 hojas',
    tile: 'bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]',
  },
  {
    id: 'inventory',
    icon: 'almacen',
    title: 'Inventario y stock',
    desc: 'Existencias, mínimos, costos y productos para reponer.',
    tag: '2 hojas',
    tile: 'bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]',
  },
  {
    id: 'purchases',
    icon: 'carrito',
    title: 'Compras y proveedores',
    desc: 'Reposiciones, costos extra y resumen por proveedor.',
    tag: '2 hojas',
    tile: 'bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]',
  },
  {
    id: 'expenses',
    icon: 'gastos',
    title: 'Gastos y egresos',
    desc: 'Gastos diarios y fijos, por categoría y método de pago.',
    tag: '2 hojas',
    tile: 'bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]',
  },
  {
    id: 'cash',
    icon: 'caja',
    title: 'Cierres de caja',
    desc: 'Arqueos, diferencias y sesiones que siguen abiertas.',
    tag: '2 hojas',
    tile: 'bg-[var(--mg-warning-bg)] text-[var(--mg-warning-text)]',
  },
  {
    id: 'debts',
    icon: 'fiado',
    title: 'Fiados por cobrar',
    desc: 'Deudas pendientes, vencidas y cobros del período.',
    tag: '1 hoja',
    tile: 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)]',
  },
];

const FULL_SHEETS = ['Resumen', 'Ventas', 'Productos', 'Inventario', 'Compras', 'Egresos', 'Caja', 'Fiados'];

function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="inline-block h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"
    />
  );
}

function MiniStat({ label, value, hint, tone = 'brand' }) {
  const toneClass = {
    brand: 'text-[var(--mg-brand-text)]',
    accent: 'text-[var(--mg-accent-text)]',
    success: 'text-[var(--mg-success-text)]',
    warning: 'text-[var(--mg-warning-text)]',
    danger: 'text-[var(--mg-danger)]',
  }[tone] || 'text-[var(--mg-brand-text)]';

  return (
    <div className="min-w-0 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 py-2">
      <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">{label}</p>
      <p className={`mt-0.5 truncate text-sm font-black tabular-nums ${toneClass}`}>{value}</p>
      {hint && <p className="mt-0.5 truncate text-[9px] font-semibold text-[var(--mg-text-muted)]">{hint}</p>}
    </div>
  );
}

export function ExcelReportsCard({
  businessId,
  businessName = 'Mi restaurante',
  branches = [],
  branchId = null,
  branchName = 'Todas las sucursales',
}) {
  const [range, setRange] = useState('month');
  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const [lastDone, setLastDone] = useState('');

  useEffect(() => {
    if (!businessId) return undefined;
    let alive = true;
    setSummaryLoading(true);
    getExcelReportSummary(businessId, { range, branchId })
      .then((data) => {
        if (alive) setSummary(data);
      })
      .catch((err) => {
        console.error(err);
        if (alive) setSummary(null);
      })
      .finally(() => {
        if (alive) setSummaryLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [businessId, range, branchId]);

  function changeRange(nextRange) {
    setRange(nextRange);
    setLastDone('');
    setError('');
  }

  async function handleDownload(kind) {
    if (!businessId || busy) return;
    setBusy(kind);
    setError('');
    setLastDone('');
    try {
      await exportRestaurantExcelReport(businessId, {
        kind,
        range,
        branchId,
        businessName,
        branches,
      });
      setLastDone(kind);
    } catch (err) {
      console.error(err);
      setError(err?.message || 'No se pudo generar el Excel. Intentá de nuevo.');
    } finally {
      setBusy(null);
    }
  }

  const netProfit = Number(summary?.netProfit || 0);
  const netTone = netProfit >= 0 ? 'success' : 'danger';

  return (
    <section className="space-y-3.5 rounded-3xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-sm)] sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)]">
            <AppIcon name="csv" size={20} />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-black text-[var(--mg-brand-text)]">Reportes Excel</h3>
              <span className="rounded-full border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-[var(--mg-success-text)]">
                .xlsx
              </span>
            </div>
            <p className="mt-0.5 text-xs font-medium leading-snug text-[var(--mg-text-secondary)]">
              Documentos listos para tu restaurante: títulos con color, encabezados fijos, bordes, totales y columnas ajustadas.
            </p>
            <p className="mt-1 text-[10px] font-bold text-[var(--mg-text-muted)]">
              {branchName} · Se generan desde tus datos guardados, incluso sin internet.
            </p>
          </div>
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

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <MiniStat
          label="Ventas del período"
          value={summaryLoading ? '...' : formatBs(summary?.revenue)}
          hint={`${summary?.salesCount ?? 0} pedidos`}
          tone="brand"
        />
        <MiniStat
          label="Ticket promedio"
          value={summaryLoading ? '...' : formatBs(summary?.avgTicket)}
          hint={`${Number(summary?.itemsSold || 0).toLocaleString('es-BO')} unidades`}
          tone="accent"
        />
        <MiniStat
          label="Ganancia neta"
          value={summaryLoading ? '...' : formatBs(summary?.netProfit)}
          hint={summaryLoading ? 'Calculando...' : `Margen ${(Number(summary?.margin || 0) * 100).toFixed(1)}%`}
          tone={netTone}
        />
        <MiniStat
          label="Fiados pendientes"
          value={summaryLoading ? '...' : formatBs(summary?.pendingDebt)}
          hint="Por cobrar"
          tone={Number(summary?.pendingDebt || 0) > 0 ? 'warning' : 'success'}
        />
      </div>

      <div className="relative overflow-hidden rounded-2xl border border-[var(--mg-brand-border)] bg-[#0B2D20] p-4 text-white sm:p-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full border-[18px] border-white/5"
        />
        <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-white ring-1 ring-white/15">
            <AppIcon name="csv" size={22} color="#FFFFFF" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[9px] font-black uppercase tracking-[0.18em] text-white/60">Documento principal</p>
            <h4 className="mt-0.5 text-base font-black leading-tight text-white">Libro gerencial completo</h4>
            <p className="mt-1 max-w-2xl text-[11px] font-medium leading-snug text-white/75">
              Todo el restaurante en un solo Excel: resumen ejecutivo, ventas, productos, inventario, compras, egresos, caja y fiados.
            </p>
            <div className="mt-2 flex flex-wrap gap-1">
              {FULL_SHEETS.map((sheet) => (
                <span key={sheet} className="rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[9px] font-bold text-white/85">
                  {sheet}
                </span>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleDownload('full')}
            disabled={!!busy}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-4 text-xs font-black text-[#0B2D20] shadow-[var(--mg-shadow-sm)] transition-transform hover:bg-[#F3F9F6] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy === 'full' ? (
              <>
                <Spinner /> Generando...
              </>
            ) : (
              <>
                <AppIcon name="csv" size={15} /> Descargar libro
              </>
            )}
          </button>
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {REPORTS.map((report) => (
          <article
            key={report.id}
            className="group flex min-w-0 flex-col rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-3 transition-colors hover:border-[var(--mg-accent-border)] hover:bg-[var(--mg-bg-surface)]"
          >
            <div className="flex items-start gap-2.5">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${report.tile}`}>
                <AppIcon name={report.icon} size={17} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h4 className="text-xs font-black text-[var(--mg-text-primary)]">{report.title}</h4>
                  <span className="rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wide text-[var(--mg-text-muted)]">
                    {report.tag}
                  </span>
                </div>
                <p className="mt-1 text-[10.5px] font-medium leading-snug text-[var(--mg-text-secondary)]">{report.desc}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleDownload(report.id)}
              disabled={!!busy}
              className="mt-2.5 inline-flex min-h-[32px] w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-2.5 text-[10px] font-black text-[var(--mg-accent-text)] transition-colors hover:border-[var(--mg-accent-border)] hover:bg-[var(--mg-accent-bg)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy === report.id ? (
                <>
                  <Spinner /> Generando...
                </>
              ) : (
                <>
                  <AppIcon name="csv" size={13} /> Descargar Excel
                </>
              )}
            </button>
          </article>
        ))}
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-3 py-2 text-[11px] font-bold text-[var(--mg-danger)]">
          {error}
        </p>
      )}

      {lastDone && !error && (
        <p role="status" className="rounded-xl border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-3 py-2 text-[11px] font-bold text-[var(--mg-success-text)]">
          Excel generado correctamente. Revisá la carpeta de descargas de tu dispositivo.
        </p>
      )}

      <p className="flex items-start gap-1.5 text-[9.5px] font-medium leading-snug text-[var(--mg-text-muted)]">
        <AppIcon name="seguro" size={12} className="mt-0.5" />
        Los montos están en bolivianos (Bs). Cada archivo incluye filtros, paneles congelados, formato de moneda y está listo para imprimir o compartir.
      </p>
    </section>
  );
}
