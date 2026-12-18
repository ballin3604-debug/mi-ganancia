import { useMemo } from 'react';
import { AppIcon } from '../icons';
import {
  calculateCashMovements,
  countSalesInPeriod,
  formatSessionDuration,
  getCashSessionAccessMode,
} from '../../services/cashRegister';
import { calculateCajaChicaBalance, calculateTurnCajaChicaSummary, isCajaChicaAbono } from '../../services/cajaChica';
import { isFoodBarArqueoEnabled } from '../../services/payrollStaff';
import { formatBs } from '../../utils/currency';
import { toLocalISODate } from '../../utils/dateRanges';

function toDate(value) {
  if (!value) return null;
  const date = typeof value?.toDate === 'function' ? value.toDate() : new Date(value);
  return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null;
}

function formatTime(value) {
  const d = toDate(value);
  if (!d) return '—';
  return d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' });
}

function roundMoney(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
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

export function buildDailyShiftRows({
  cashSessions = [],
  cashArqueos = [],
  sales = [],
  cajaChica = [],
  selectedDate,
  branchFilter = 'all',
  mainBranchId = null,
  now = new Date(),
}) {
  const arqueosById = new Map(cashArqueos.map((a) => [a.id, a]));

  const matchingSessions = cashSessions.filter((session) => {
    if (!session) return false;
    if (branchFilter !== 'all' && session.branch_id !== branchFilter) return false;
    const entryDate = toDate(session.opened_at || session.check_in_at);
    const entryISO = entryDate ? toLocalISODate(entryDate) : null;
    return entryISO === selectedDate;
  });

  return matchingSessions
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

      return {
        id: session.id,
        isOpen,
        mode: getCashSessionAccessMode(session),
        cashierName: session.cashier_name || 'Cajero',
        entryAt,
        exitAt,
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
      };
    })
    .filter((row) => row.salesCount > 0);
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
        Pendiente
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

export function DailyShiftsCard({
  businessId = null,
  cashSessions = [],
  cashArqueos = [],
  sales = [],
  cajaChica = [],
  selectedDate,
  branchFilter = 'all',
  mainBranchId = null,
  title = 'Turnos del día',
  onOpenCashRegister,
}) {
  const isFoodBar = isFoodBarArqueoEnabled(businessId);
  const livePettyCash = useMemo(() => calculateCajaChicaBalance(cajaChica), [cajaChica]);
  const rows = useMemo(() => buildDailyShiftRows({
    cashSessions,
    cashArqueos,
    sales,
    cajaChica,
    selectedDate,
    branchFilter,
    mainBranchId,
  }), [cashSessions, cashArqueos, sales, cajaChica, selectedDate, branchFilter, mainBranchId]);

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
  const showFoodBarCols = isFoodBar || totals.salaries > 0;

  if (rows.length === 0) return null;

  return (
    <section className="overflow-hidden rounded-3xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] shadow-[var(--mg-shadow-sm)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--mg-separator)] px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]">
            <AppIcon name="caja" size={16} />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-black tracking-tight text-[var(--mg-text-primary)]">{title}</h3>
              <span className="rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2 py-0.5 text-[10px] font-black text-[var(--mg-text-secondary)]">
                {rows.length} {rows.length === 1 ? 'turno' : 'turnos'}
              </span>
              {isFoodBar ? (
                <span className="rounded-full border border-[var(--mg-info-border,var(--mg-border))] bg-[var(--mg-info-bg,var(--mg-bg-elevated))] px-2.5 py-0.5 text-[10px] font-black tabular-nums text-[var(--mg-info)]">
                  Caja chica disponible: {formatBs(livePettyCash.balance)}
                </span>
              ) : null}
            </div>
            <p className="text-[11px] font-medium text-[var(--mg-text-muted)]">
              {showFoodBarCols
                ? 'Horario, vendedor, ventas QR/efectivo, total, gastos/caja chica, sueldos, efectivo esperado, contado y diferencia.'
                : 'Horario, vendedor, tickets, ventas QR/efectivo, total, caja chica, efectivo contado y diferencia.'}
            </p>
          </div>
        </div>
        {onOpenCashRegister && (
          <button
            type="button"
            onClick={onOpenCashRegister}
            className="text-xs font-bold text-[var(--mg-brand-text)] transition-colors hover:underline"
          >
            Ver turnos →
          </button>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="px-4 py-5 text-center text-xs font-medium text-[var(--mg-text-muted)]">
          No hay turnos con ventas registradas en este día.
        </div>
      ) : (
        <>
          {/* Escritorio */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">
                  <th className="px-4 py-2.5">Entrada / Salida</th>
                  <th className="px-3 py-2.5">Vendedor</th>
                  {!showFoodBarCols ? <th className="px-3 py-2.5 text-right">Tickets</th> : null}
                  <th className="px-3 py-2.5 text-right">T. V. QR</th>
                  <th className="px-3 py-2.5 text-right">T. V. Ef.</th>
                  <th className="px-3 py-2.5 text-right">Total Ventas</th>
                  <th className="px-3 py-2.5 text-right">{showFoodBarCols ? 'Gastos / C. Chica' : 'C. Chica'}</th>
                  {showFoodBarCols ? <th className="px-3 py-2.5 text-right">Sueldos</th> : null}
                  {showFoodBarCols ? <th className="px-3 py-2.5 text-right">Ef. Esperado</th> : null}
                  <th className="px-3 py-2.5 text-right">Ef. Contado</th>
                  <th className="px-4 py-2.5 text-right">Diferencia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--mg-separator)]">
                {rows.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-[var(--mg-bg-elevated)]/60">
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <p className="font-mono text-[11px] font-semibold text-[var(--mg-text-secondary)]">
                        {formatTime(row.entryAt)} <span className="text-[var(--mg-text-faint)]">→</span>{' '}
                        {row.isOpen ? <span className="font-bold text-[var(--mg-success-text)]">Activo</span> : formatTime(row.exitAt)}
                      </p>
                      <p className="text-[10px] font-semibold text-[var(--mg-text-muted)]">Duración: {row.durationLabel}</p>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-bold text-[var(--mg-text-primary)]">{row.cashierName}</span>
                        <span className="rounded border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-1.5 py-0.5 text-[9px] font-black uppercase text-[var(--mg-text-muted)]">
                          {row.mode === 'pc' ? 'PC' : 'Cel'}
                        </span>
                      </div>
                    </td>
                    {!showFoodBarCols ? (
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-bold tabular-nums text-[var(--mg-text-secondary)]">
                        {row.salesCount}
                      </td>
                    ) : null}
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-bold tabular-nums text-[var(--mg-gold-text)]">
                      {formatBs(row.qrTotal)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-bold tabular-nums text-[var(--mg-success-text)]">
                      {formatBs(row.cashTotal)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                      <div className="font-black text-[var(--mg-text-primary)]">{formatBs(row.totalSales)}</div>
                      {showFoodBarCols ? (
                        <div className="text-[10px] font-semibold text-[var(--mg-text-muted)]">
                          {row.salesCount} {row.salesCount === 1 ? 'ticket' : 'tickets'}
                        </div>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-bold tabular-nums text-[var(--mg-danger)]">
                      <div className={row.cajaChicaTotal > 0 ? 'text-[var(--mg-danger)]' : 'text-[var(--mg-text-muted)]'}>
                        {row.cajaChicaTotal > 0 ? `−${formatBs(row.cajaChicaTotal)}` : formatBs(0)}
                      </div>
                      {row.pettyAvailable > 0 || row.pettyExcess > 0 ? (
                        <div className="text-[10px] font-semibold text-[var(--mg-text-muted)]">
                          Fondo {formatBs(row.pettyAvailable)}
                          {row.pettyExcess > 0 ? <span className="text-[var(--mg-danger)]"> · Exc −{formatBs(row.pettyExcess)}</span> : null}
                        </div>
                      ) : null}
                    </td>
                    {showFoodBarCols ? (
                      <td className={`whitespace-nowrap px-3 py-2.5 text-right font-bold tabular-nums ${row.salaryTotal > 0 ? 'text-[var(--mg-danger)]' : 'text-[var(--mg-text-muted)]'}`}>
                        {row.salaryTotal > 0 ? `−${formatBs(row.salaryTotal)}` : formatBs(0)}
                      </td>
                    ) : null}
                    {showFoodBarCols ? (
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-black tabular-nums text-[var(--mg-brand-text)]">
                        {formatBs(row.expectedCash)}
                      </td>
                    ) : null}
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-bold tabular-nums text-[var(--mg-text-secondary)]">
                      {row.countedCash !== null ? formatBs(row.countedCash) : '—'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right">
                      <DifferencePill isOpen={row.isOpen} hasArqueo={row.hasArqueo} difference={row.difference} />
                    </td>
                  </tr>
                ))}
              </tbody>
              {rows.length > 1 && (
                <tfoot>
                  <tr className="border-t border-[var(--mg-border)] bg-[var(--mg-bg-elevated)]/70 text-[11px] font-black">
                    <td colSpan={2} className="px-4 py-2 text-[var(--mg-text-secondary)]">Totales ({rows.length} turnos)</td>
                    {!showFoodBarCols ? <td className="px-3 py-2 text-right tabular-nums text-[var(--mg-text-secondary)]">{totals.tickets}</td> : null}
                    <td className="px-3 py-2 text-right tabular-nums text-[var(--mg-gold-text)]">{formatBs(totals.qr)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-[var(--mg-success-text)]">{formatBs(totals.cash)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-[var(--mg-text-primary)]">
                      <div>{formatBs(totals.totalSales)}</div>
                      {showFoodBarCols ? <div className="text-[10px] font-semibold text-[var(--mg-text-muted)]">{totals.tickets} tickets</div> : null}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-[var(--mg-danger)]">
                      {totals.cajaChica > 0 ? `−${formatBs(totals.cajaChica)}` : formatBs(0)}
                    </td>
                    {showFoodBarCols ? (
                      <td className="px-3 py-2 text-right tabular-nums text-[var(--mg-danger)]">
                        {totals.salaries > 0 ? `−${formatBs(totals.salaries)}` : formatBs(0)}
                      </td>
                    ) : null}
                    {showFoodBarCols ? (
                      <td className="px-3 py-2 text-right tabular-nums text-[var(--mg-brand-text)]">
                        {formatBs(totals.expected)}
                      </td>
                    ) : null}
                    <td className="px-3 py-2 text-right tabular-nums text-[var(--mg-text-secondary)]">
                      {totals.hasCounted ? formatBs(roundMoney(totals.counted)) : '—'}
                    </td>
                    <td className="px-4 py-2 text-right text-[var(--mg-text-muted)]">—</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {/* Móvil */}
          <ul className="divide-y divide-[var(--mg-separator)] md:hidden">
            {rows.map((row) => (
              <li key={row.id} className="space-y-2 px-4 py-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-black text-[var(--mg-text-primary)]">{row.cashierName}</p>
                    <p className="font-mono text-[10px] font-semibold text-[var(--mg-text-muted)]">
                      {formatTime(row.entryAt)} → {row.isOpen ? 'En turno' : formatTime(row.exitAt)} · {row.durationLabel} · {row.mode === 'pc' ? 'PC' : 'Cel'}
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
                    <p className="text-[9px] font-bold uppercase text-[var(--mg-text-muted)]">Gastos</p>
                    <p className="text-[11px] font-black tabular-nums text-[var(--mg-danger)]">
                      {row.cajaChicaTotal > 0 ? `−${formatBs(row.cajaChicaTotal)}` : formatBs(0)}
                    </p>
                  </div>
                  {showFoodBarCols ? (
                    <div>
                      <p className="text-[9px] font-bold uppercase text-[var(--mg-text-muted)]">Sueldos</p>
                      <p className="text-[11px] font-black tabular-nums text-[var(--mg-danger)]">
                        {row.salaryTotal > 0 ? `−${formatBs(row.salaryTotal)}` : formatBs(0)}
                      </p>
                    </div>
                  ) : (
                    <div>
                      <p className="text-[9px] font-bold uppercase text-[var(--mg-text-muted)]">Tickets</p>
                      <p className="text-[11px] font-black tabular-nums text-[var(--mg-text-secondary)]">{row.salesCount}</p>
                    </div>
                  )}
                  <div>
                    <p className="text-[9px] font-bold uppercase text-[var(--mg-text-muted)]">{showFoodBarCols ? 'Ef. Esperado' : 'Ef. Contado'}</p>
                    <p className="text-[11px] font-black tabular-nums text-[var(--mg-brand-text)]">
                      {showFoodBarCols
                        ? formatBs(row.expectedCash)
                        : (row.countedCash !== null ? formatBs(row.countedCash) : '—')}
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
