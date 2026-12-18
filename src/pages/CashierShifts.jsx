import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useBranches } from '../context/BranchContext';
import {
  calculateCashMovements,
  countSalesInPeriod,
  formatSessionDuration,
  getCashArqueos,
  getCashSessionAccessMode,
  getCashSessions,
  subscribeCashArqueos,
  subscribeCashSessions,
} from '../services/cashRegister';
import { calculateCajaChicaBalance, calculateTurnCajaChicaSummary, getCajaChica, isCajaChicaAbono, subscribeCajaChica } from '../services/cajaChica';
import { isFoodBarArqueoEnabled } from '../services/payrollStaff';
import { getSales, subscribeToSales, syncSalesForDateRange } from '../services/sales';
import { AppIcon } from '../components/icons';
import { BranchSelect } from '../components/BranchSelect';
import { formatBs } from '../utils/currency';
import { toLocalISODate } from '../utils/dateRanges';

function toDate(value) {
  if (!value) return null;
  const date = typeof value?.toDate === 'function' ? value.toDate() : new Date(value);
  return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null;
}

function formatShiftDate(value) {
  const d = toDate(value);
  if (!d) return '—';
  return d.toLocaleDateString('es-BO', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatTime(value) {
  const d = toDate(value);
  if (!d) return '—';
  return d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' });
}

function roundMoney(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function addDaysISO(isoDate, days) {
  if (!isoDate) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + days);
  return toLocalISODate(date);
}

function defaultStartISO() {
  return addDaysISO(toLocalISODate(new Date()), -30);
}

function sumCajaChicaInPeriod({ cajaChica = [], branchId, isMainBranch = false, periodStart, periodEnd }) {
  if (!periodStart || !periodEnd) return 0;
  let total = 0;
  for (const item of cajaChica) {
    if (isCajaChicaAbono(item)) continue;
    const amount = Number(item?.amount || 0);
    if (!(amount > 0)) continue;
    const itemBranch = item?.branch_id || item?.branchId || null;
    if (branchId && itemBranch && itemBranch !== branchId) continue;
    if (branchId && !itemBranch && !isMainBranch) continue;
    const d = toDate(item?.createdAt ?? item?.created_at);
    if (!d || d < periodStart || d > periodEnd) continue;
    total += amount;
  }
  return roundMoney(total);
}

export function buildCashierShiftRows({
  cashSessions = [],
  cashArqueos = [],
  sales = [],
  cajaChica = [],
  startDate = '',
  endDate = '',
  branchId = 'all',
  mainBranchId = null,
  cashierFilter = 'all',
  now = new Date(),
}) {
  const arqueosById = new Map(cashArqueos.map((a) => [a.id, a]));

  return cashSessions
    .filter((session) => {
      if (!session) return false;
      if (branchId !== 'all' && session.branch_id !== branchId) return false;
      const entryDate = toDate(session.opened_at || session.check_in_at);
      if (!entryDate) return false;
      const entryISO = toLocalISODate(entryDate);
      if (startDate && entryISO < startDate) return false;
      if (endDate && entryISO > endDate) return false;
      const name = String(session.cashier_name || 'Cajero').trim();
      if (cashierFilter !== 'all' && name !== cashierFilter) return false;
      return true;
    })
    .sort((a, b) => {
      if (a.status === 'open' && b.status !== 'open') return -1;
      if (b.status === 'open' && a.status !== 'open') return 1;
      return (toDate(b.opened_at || b.check_in_at)?.getTime() || 0) - (toDate(a.opened_at || a.check_in_at)?.getTime() || 0);
    })
    .map((session) => {
      const start = toDate(session.opened_at || session.check_in_at) || new Date(now);
      const isOpen = session.status === 'open';
      const end = isOpen ? new Date(now) : (toDate(session.closed_at || session.check_out_at) || new Date(now));
      const isMainBranch = !mainBranchId || session.branch_id === mainBranchId;

      const salesCount = countSalesInPeriod({
        sales,
        branchId: session.branch_id,
        isMainBranch,
        periodStart: start,
        periodEnd: end,
      });

      const movements = calculateCashMovements({
        sales,
        branchId: session.branch_id,
        isMainBranch,
        periodStart: start,
        periodEnd: end,
        openingCash: 0,
      });

      const cajaChicaTotal = sumCajaChicaInPeriod({
        cajaChica,
        branchId: session.branch_id,
        isMainBranch,
        periodStart: start,
        periodEnd: end,
      });
      const turnCajaSummary = calculateTurnCajaChicaSummary({
        cajaChica,
        periodStart: start,
        periodEnd: end,
      });

      const linkedArqueo = session.closed_arqueo_id ? arqueosById.get(session.closed_arqueo_id) || null : null;
      const qrTotal = linkedArqueo ? roundMoney(linkedArqueo.qr_sales ?? movements.qrSales) : movements.qrSales;
      const cashTotal = linkedArqueo ? roundMoney(linkedArqueo.cash_sales ?? movements.cashSales) : movements.cashSales;
      const totalSales = roundMoney(qrTotal + cashTotal);
      const countedCash = linkedArqueo ? roundMoney(linkedArqueo.counted_cash ?? 0) : null;
      const salaryTotal = linkedArqueo ? roundMoney(linkedArqueo.salary_total || 0) : 0;
      const pettyAvailable = linkedArqueo?.petty_cash_available !== undefined
        ? roundMoney(linkedArqueo.petty_cash_available)
        : turnCajaSummary.availableFunds;
      const pettyExcess = linkedArqueo?.petty_cash_excess !== undefined
        ? roundMoney(linkedArqueo.petty_cash_excess)
        : turnCajaSummary.excessFromSales;
      const expectedCash = linkedArqueo
        ? roundMoney(linkedArqueo.expected_cash ?? (cashTotal - salaryTotal - pettyExcess))
        : roundMoney(cashTotal - salaryTotal - pettyExcess);
      const difference = linkedArqueo ? roundMoney(linkedArqueo.difference || 0) : null;
      const entryAt = session.check_in_at || session.opened_at;
      const exitAt = isOpen ? null : (session.check_out_at || session.closed_at);
      const hasArqueoSales = !!linkedArqueo && (qrTotal > 0 || cashTotal > 0);

      return {
        id: session.id,
        isOpen,
        mode: getCashSessionAccessMode(session),
        cashierName: String(session.cashier_name || 'Cajero').trim(),
        entryAt,
        exitAt,
        entryDateISO: toLocalISODate(start),
        durationLabel: formatSessionDuration(entryAt, exitAt || now),
        salesCount,
        qrTotal,
        cashTotal,
        totalSales,
        cajaChicaTotal,
        pettyAvailable,
        pettyExcess,
        salaryTotal,
        expectedCash,
        countedCash,
        difference,
        hasArqueo: !!linkedArqueo,
        hasValidSales: salesCount > 0 || hasArqueoSales,
      };
    })
    .filter((row) => row.hasValidSales);
}

function DifferencePill({ isOpen, hasArqueo, difference }) {
  if (isOpen) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-2 py-0.5 text-[10px] font-black text-[var(--mg-success-text)]">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
        En turno
      </span>
    );
  }
  if (!hasArqueo || difference === null) {
    return (
      <span className="inline-flex items-center rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2 py-0.5 text-[10px] font-bold text-[var(--mg-text-muted)]">
        —
      </span>
    );
  }
  if (Math.abs(difference) < 0.01) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-2 py-0.5 text-[10px] font-black text-[var(--mg-success-text)]">
        <AppIcon name="check" size={10} /> Cuadró
      </span>
    );
  }
  const surplus = difference > 0;
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-black tabular-nums ${
      surplus
        ? 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]'
        : 'border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]'
    }`}>
      {surplus ? '+' : '−'}{formatBs(Math.abs(difference))}
    </span>
  );
}

export default function CashierShifts() {
  const { businessId } = useAuth();
  const { branches } = useBranches();
  const mainBranchId = branches.find((b) => b.isMain || b.is_main)?.id || branches[0]?.id || null;

  const [sales, setSales] = useState([]);
  const [cashSessions, setCashSessions] = useState([]);
  const [cashArqueos, setCashArqueos] = useState([]);
  const [cajaChica, setCajaChica] = useState([]);
  const [startDate, setStartDate] = useState(() => defaultStartISO());
  const [endDate, setEndDate] = useState(() => toLocalISODate(new Date()));
  const [branchFilter, setBranchFilter] = useState('all');
  const [cashierFilter, setCashierFilter] = useState('all');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!businessId) return undefined;
    let active = true;
    setLoaded(false);

    const unsubSales = subscribeToSales(businessId, setSales);
    const unsubSessions = subscribeCashSessions(businessId, setCashSessions);
    const unsubArqueos = subscribeCashArqueos(businessId, setCashArqueos);
    const unsubCajaChica = subscribeCajaChica(businessId, setCajaChica);

    Promise.all([
      getSales(businessId),
      getCashSessions(businessId, { fresh: true }),
      getCashArqueos(businessId),
      getCajaChica(businessId),
    ])
      .then(([salesRows, sessionRows, arqueoRows, cajaChicaRows]) => {
        if (!active) return;
        setSales(salesRows);
        setCashSessions(sessionRows);
        setCashArqueos(arqueoRows);
        setCajaChica(cajaChicaRows);
      })
      .catch(console.error)
      .finally(() => {
        if (active) setLoaded(true);
      });

    return () => {
      active = false;
      unsubSales();
      unsubSessions();
      unsubArqueos();
      unsubCajaChica();
    };
  }, [businessId]);

  useEffect(() => {
    if (!businessId || !startDate || !endDate) return;
    syncSalesForDateRange(businessId, startDate, addDaysISO(endDate, 1)).catch(() => {});
  }, [businessId, startDate, endDate]);

  const allInRangeRows = useMemo(() => buildCashierShiftRows({
    cashSessions,
    cashArqueos,
    sales,
    cajaChica,
    startDate,
    endDate,
    branchId: branchFilter,
    mainBranchId,
    cashierFilter: 'all',
  }), [cashSessions, cashArqueos, sales, cajaChica, startDate, endDate, branchFilter, mainBranchId]);

  const cashierCounts = useMemo(() => {
    const counts = new Map();
    for (const row of allInRangeRows) {
      counts.set(row.cashierName, (counts.get(row.cashierName) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es'));
  }, [allInRangeRows]);

  const activeCashier = cashierFilter !== 'all' && cashierCounts.some(([name]) => name === cashierFilter)
    ? cashierFilter
    : 'all';

  const rows = useMemo(() => (
    activeCashier === 'all'
      ? allInRangeRows
      : allInRangeRows.filter((row) => row.cashierName === activeCashier)
  ), [allInRangeRows, activeCashier]);

  const isFoodBar = isFoodBarArqueoEnabled(businessId);
  const livePettyCash = useMemo(() => calculateCajaChicaBalance(cajaChica), [cajaChica]);
  const totals = useMemo(() => rows.reduce((acc, row) => ({
    tickets: acc.tickets + row.salesCount,
    qr: roundMoney(acc.qr + row.qrTotal),
    cash: roundMoney(acc.cash + row.cashTotal),
    totalSales: roundMoney(acc.totalSales + row.totalSales),
    cajaChica: roundMoney(acc.cajaChica + row.cajaChicaTotal),
    salaries: roundMoney(acc.salaries + row.salaryTotal),
    expected: roundMoney(acc.expected + row.expectedCash),
    counted: acc.counted + (row.countedCash !== null ? row.countedCash : 0),
    hasCounted: acc.hasCounted || row.countedCash !== null,
  }), { tickets: 0, qr: 0, cash: 0, totalSales: 0, cajaChica: 0, salaries: 0, expected: 0, counted: 0, hasCounted: false }), [rows]);
  const showSalariesCol = isFoodBar || totals.salaries > 0;

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-4 pb-28 pt-4 lg:pb-8">
      <section className="overflow-hidden rounded-3xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] shadow-[var(--mg-shadow-sm)]">
        {/* Cabecera limpia y controles de fecha */}
        <div className="flex flex-col gap-3 border-b border-[var(--mg-separator)] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]">
              <AppIcon name="reloj" size={18} />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-lg font-black tracking-tight text-[var(--mg-text-primary)]">
                  Turnos de cajeros
                </h1>
                <span className="shrink-0 rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 py-0.5 text-[10px] font-black text-[var(--mg-text-secondary)]">
                  {rows.length} {rows.length === 1 ? 'turno' : 'turnos'}
                </span>
                {isFoodBar ? (
                  <span className="shrink-0 rounded-full border border-[var(--mg-info-border,var(--mg-border))] bg-[var(--mg-info-bg,var(--mg-bg-elevated))] px-2.5 py-0.5 text-[10px] font-black tabular-nums text-[var(--mg-info)]">
                    Caja chica: {formatBs(livePettyCash.balance)}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {branches.length > 1 ? (
              <BranchSelect
                branches={branches}
                value={branchFilter}
                onChange={setBranchFilter}
                includeAll
                label="Sede"
              />
            ) : null}
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 py-1.5 text-xs">
              <input
                type="date"
                value={startDate}
                max={endDate || undefined}
                onChange={(e) => setStartDate(e.target.value)}
                aria-label="Fecha desde"
                className="bg-transparent font-bold text-[var(--mg-text-primary)] focus:outline-none"
              />
              <span className="text-[var(--mg-text-faint)]">—</span>
              <input
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => setEndDate(e.target.value)}
                aria-label="Fecha hasta"
                className="bg-transparent font-bold text-[var(--mg-text-primary)] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Filtro rápido por cajero */}
        {cashierCounts.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)]/45 px-4 py-2.5 sm:px-6">
            <button
              type="button"
              onClick={() => setCashierFilter('all')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-black transition-all ${
                activeCashier === 'all'
                  ? 'border-[var(--mg-brand)] bg-[var(--mg-brand)] text-white shadow-xs'
                  : 'border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-[var(--mg-text-secondary)] hover:border-[var(--mg-border-hover)]'
              }`}
            >
              <span>Todos</span>
              <span className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                activeCashier === 'all' ? 'bg-white/20 text-white' : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]'
              }`}>
                {allInRangeRows.length}
              </span>
            </button>
            {cashierCounts.map(([name, count]) => {
              const selected = activeCashier === name;
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => setCashierFilter(selected ? 'all' : name)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-black transition-all ${
                    selected
                      ? 'border-[var(--mg-brand)] bg-[var(--mg-brand)] text-white shadow-xs'
                      : 'border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-[var(--mg-text-secondary)] hover:border-[var(--mg-border-hover)]'
                  }`}
                >
                  <span className="max-w-[180px] truncate">{name}</span>
                  <span className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                    selected ? 'bg-white/20 text-white' : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]'
                  }`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}

        {!loaded && rows.length === 0 ? (
          <div className="px-6 py-12 text-center text-xs font-semibold text-[var(--mg-text-muted)]">
            Cargando turnos…
          </div>
        ) : rows.length === 0 ? (
          <div className="px-6 py-12 text-center text-xs font-semibold text-[var(--mg-text-muted)]">
            Sin turnos registrados en este rango.
          </div>
        ) : (
          <>
            {/* Escritorio */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-3 py-3">Entrada / Salida</th>
                    <th className="px-3 py-3">Vendedor</th>
                    <th className="px-3 py-3 text-right">Tickets</th>
                    <th className="px-3 py-3 text-right">T. V. QR</th>
                    <th className="px-3 py-3 text-right">T. V. Ef.</th>
                    <th className="px-3 py-3 text-right">Total Ventas</th>
                    <th className="px-3 py-3 text-right">{showSalariesCol ? 'Gastos / C. Chica' : 'C. Chica'}</th>
                    {showSalariesCol ? <th className="px-3 py-3 text-right">Sueldos</th> : null}
                    {showSalariesCol ? <th className="px-3 py-3 text-right">Ef. Esperado</th> : null}
                    <th className="px-3 py-3 text-right">Ef. Contado</th>
                    <th className="px-4 py-3 text-right">Diferencia</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--mg-separator)]">
                  {rows.map((row) => (
                    <tr key={row.id} className="transition-colors hover:bg-[var(--mg-bg-elevated)]/60">
                      <td className="whitespace-nowrap px-4 py-3 font-bold tabular-nums text-[var(--mg-text-primary)]">
                        {formatShiftDate(row.entryAt)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <p className="font-mono text-[11px] font-semibold text-[var(--mg-text-secondary)]">
                          {formatTime(row.entryAt)} <span className="text-[var(--mg-text-faint)]">→</span>{' '}
                          {row.isOpen ? <span className="font-bold text-[var(--mg-success-text)]">Activo</span> : formatTime(row.exitAt)}
                        </p>
                        <p className="text-[10px] font-semibold text-[var(--mg-text-muted)]">
                          Duración: {row.durationLabel}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-bold text-[var(--mg-text-primary)]">{row.cashierName}</span>
                          <span className="rounded border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-1.5 py-0.5 text-[9px] font-black uppercase text-[var(--mg-text-muted)]">
                            {row.mode === 'pc' ? 'PC' : 'Cel'}
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-bold tabular-nums text-[var(--mg-text-secondary)]">
                        {row.salesCount}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-bold tabular-nums text-[var(--mg-gold-text)]">
                        {formatBs(row.qrTotal)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-bold tabular-nums text-[var(--mg-success-text)]">
                        {formatBs(row.cashTotal)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-black tabular-nums text-[var(--mg-text-primary)]">
                        {formatBs(row.totalSales)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-bold tabular-nums text-[var(--mg-danger)]">
                        <div>{row.cajaChicaTotal > 0 ? `−${formatBs(row.cajaChicaTotal)}` : formatBs(0)}</div>
                        {row.pettyAvailable > 0 || row.pettyExcess > 0 ? (
                          <div className="text-[10px] font-semibold text-[var(--mg-text-muted)]">
                            Fondo {formatBs(row.pettyAvailable)}
                            {row.pettyExcess > 0 ? <span className="text-[var(--mg-danger)]"> · Exc −{formatBs(row.pettyExcess)}</span> : null}
                          </div>
                        ) : null}
                      </td>
                      {showSalariesCol ? (
                        <td className={`whitespace-nowrap px-3 py-3 text-right font-bold tabular-nums ${row.salaryTotal > 0 ? 'text-[var(--mg-danger)]' : 'text-[var(--mg-text-muted)]'}`}>
                          {row.salaryTotal > 0 ? `−${formatBs(row.salaryTotal)}` : formatBs(0)}
                        </td>
                      ) : null}
                      {showSalariesCol ? (
                        <td className="whitespace-nowrap px-3 py-3 text-right font-black tabular-nums text-[var(--mg-brand-text)]">
                          {formatBs(row.expectedCash)}
                        </td>
                      ) : null}
                      <td className="whitespace-nowrap px-3 py-3 text-right font-bold tabular-nums text-[var(--mg-text-secondary)]">
                        {row.countedCash !== null ? formatBs(row.countedCash) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <DifferencePill isOpen={row.isOpen} hasArqueo={row.hasArqueo} difference={row.difference} />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-[var(--mg-border)] bg-[var(--mg-bg-elevated)]/75 text-[11px] font-black">
                    <td colSpan={3} className="px-4 py-2.5 text-[var(--mg-text-secondary)]">
                      Totales ({rows.length} {rows.length === 1 ? 'turno' : 'turnos'})
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-[var(--mg-text-secondary)]">{totals.tickets}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-[var(--mg-gold-text)]">{formatBs(totals.qr)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-[var(--mg-success-text)]">{formatBs(totals.cash)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-[var(--mg-text-primary)]">{formatBs(totals.totalSales)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-[var(--mg-danger)]">
                      {totals.cajaChica > 0 ? `−${formatBs(totals.cajaChica)}` : formatBs(0)}
                    </td>
                    {showSalariesCol ? (
                      <td className="px-3 py-2.5 text-right tabular-nums text-[var(--mg-danger)]">
                        {totals.salaries > 0 ? `−${formatBs(totals.salaries)}` : formatBs(0)}
                      </td>
                    ) : null}
                    {showSalariesCol ? (
                      <td className="px-3 py-2.5 text-right tabular-nums text-[var(--mg-brand-text)]">
                        {formatBs(totals.expected)}
                      </td>
                    ) : null}
                    <td className="px-3 py-2.5 text-right tabular-nums text-[var(--mg-text-secondary)]">
                      {totals.hasCounted ? formatBs(roundMoney(totals.counted)) : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right text-[var(--mg-text-muted)]">—</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Móvil */}
            <ul className="divide-y divide-[var(--mg-separator)] md:hidden">
              {rows.map((row) => (
                <li key={row.id} className="space-y-2 px-4 py-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-xs font-black text-[var(--mg-text-primary)]">{row.cashierName}</p>
                        <span className="rounded border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-1.5 py-0.5 text-[9px] font-black uppercase text-[var(--mg-text-muted)]">
                          {row.mode === 'pc' ? 'PC' : 'Cel'}
                        </span>
                      </div>
                      <p className="mt-0.5 font-mono text-[10px] font-semibold text-[var(--mg-text-muted)]">
                        {formatShiftDate(row.entryAt)} · {formatTime(row.entryAt)} → {row.isOpen ? 'Activo' : formatTime(row.exitAt)} · {row.durationLabel}
                      </p>
                    </div>
                    <DifferencePill isOpen={row.isOpen} hasArqueo={row.hasArqueo} difference={row.difference} />
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 py-2 text-center">
                    <div>
                      <p className="text-[9px] font-bold uppercase text-[var(--mg-text-muted)]">Total Ventas</p>
                      <p className="text-[11px] font-black tabular-nums text-[var(--mg-text-primary)]">{formatBs(row.totalSales)}</p>
                    </div>
                    <div>
                      <p className="text-[9px] font-bold uppercase text-[var(--mg-text-muted)]">T. V. QR</p>
                      <p className="text-[11px] font-black tabular-nums text-[var(--mg-gold-text)]">{formatBs(row.qrTotal)}</p>
                    </div>
                    <div>
                      <p className="text-[9px] font-bold uppercase text-[var(--mg-text-muted)]">T. V. Ef.</p>
                      <p className="text-[11px] font-black tabular-nums text-[var(--mg-success-text)]">{formatBs(row.cashTotal)}</p>
                    </div>
                    <div>
                      <p className="text-[9px] font-bold uppercase text-[var(--mg-text-muted)]">Tickets</p>
                      <p className="text-[11px] font-black tabular-nums text-[var(--mg-text-secondary)]">{row.salesCount}</p>
                    </div>
                    <div>
                      <p className="text-[9px] font-bold uppercase text-[var(--mg-text-muted)]">C. Chica</p>
                      <p className="text-[11px] font-black tabular-nums text-[var(--mg-danger)]">
                        {row.cajaChicaTotal > 0 ? `−${formatBs(row.cajaChicaTotal)}` : formatBs(0)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[9px] font-bold uppercase text-[var(--mg-text-muted)]">Ef. Contado</p>
                      <p className="text-[11px] font-black tabular-nums text-[var(--mg-text-secondary)]">
                        {row.countedCash !== null ? formatBs(row.countedCash) : '—'}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
