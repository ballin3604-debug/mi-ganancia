import { useEffect, useMemo, useState } from 'react';
import { Check, Plus, Settings2, Trash2, UserPlus, Users, Wallet, X } from 'lucide-react';
import { AppIcon } from './icons';
import { formatBs } from '../utils/currency';
import { calculateTurnCajaChicaSummary, subscribeCajaChica } from '../services/cajaChica';
import {
  addPayrollStaff,
  getCachedPayrollStaff,
  getPayrollStaff,
  removePayrollStaff,
} from '../services/payrollStaff';

function roundMoney(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('es-BO', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function FoodBarArqueoView({
  inline = false,
  onClose,
  businessId,
  branch,
  cashierName = '',
  periodStart,
  cashSessionId = null,
  hasSalesInTurn = false,
  movements,
  cajaChicaProp = null,
  saving = false,
  error = '',
  onSubmitFoodBar,
  onCloseWithoutArqueo,
}) {
  const [staff, setStaff] = useState(() => getCachedPayrollStaff(businessId));
  const [salaryInputs, setSalaryInputs] = useState({});
  const [countedInput, setCountedInput] = useState('');
  const [liveCajaChica, setLiveCajaChica] = useState(() => (Array.isArray(cajaChicaProp) ? cajaChicaProp : []));

  const [addingStaff, setAddingStaff] = useState(false);
  const [managingStaff, setManagingStaff] = useState(false);
  const [newStaffName, setNewStaffName] = useState('');
  const [staffBusy, setStaffBusy] = useState(false);
  const [staffError, setStaffError] = useState('');

  useEffect(() => {
    setSalaryInputs({});
    setCountedInput('');
    setStaffError('');
    setAddingStaff(false);
    setManagingStaff(false);
  }, [cashSessionId]);

  useEffect(() => {
    if (!businessId) return undefined;
    let alive = true;
    setStaff(getCachedPayrollStaff(businessId));
    getPayrollStaff(businessId)
      .then((rows) => {
        if (alive) setStaff(rows);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [businessId]);

  useEffect(() => {
    if (Array.isArray(cajaChicaProp)) {
      setLiveCajaChica(cajaChicaProp);
      return undefined;
    }
    if (!businessId) return undefined;
    return subscribeCajaChica(businessId, (rows) => {
      setLiveCajaChica(Array.isArray(rows) ? rows : []);
    });
  }, [businessId, cajaChicaProp]);

  const periodStartMs = periodStart ? new Date(periodStart).getTime() : 0;
  const turnCajaChica = useMemo(
    () => calculateTurnCajaChicaSummary({
      cajaChica: liveCajaChica,
      periodStart: periodStartMs ? new Date(periodStartMs) : null,
      periodEnd: new Date(),
    }),
    [liveCajaChica, periodStartMs]
  );

  const salaryPayments = useMemo(() => {
    const rows = [];
    for (const member of staff) {
      const raw = salaryInputs[member.id];
      const amount = roundMoney(Number(String(raw ?? '').replace(',', '.')) || 0);
      if (amount > 0) {
        rows.push({ id: member.id, name: member.name, amount });
      }
    }
    return rows;
  }, [staff, salaryInputs]);

  const salaryTotal = useMemo(
    () => roundMoney(salaryPayments.reduce((sum, row) => sum + row.amount, 0)),
    [salaryPayments]
  );

  const cashSales = roundMoney(movements?.cashSales || 0);
  const qrSales = roundMoney(movements?.qrSales || 0);
  const totalSales = roundMoney(cashSales + qrSales);
  const expectedCash = roundMoney(cashSales - salaryTotal - turnCajaChica.excessFromSales);
  const countedCash = roundMoney(Number(String(countedInput).replace(',', '.')) || 0);
  const difference = roundMoney(countedCash - expectedCash);
  const hasDifference = Math.abs(difference) > 0.009;
  const hasCountedEntered = countedInput.trim() !== '';

  async function handleAddStaff(event) {
    event?.preventDefault?.();
    if (staffBusy) return;
    const clean = newStaffName.trim();
    if (clean.length < 2) {
      setStaffError('Escribe un nombre válido.');
      return;
    }
    setStaffError('');
    setStaffBusy(true);
    try {
      const created = await addPayrollStaff(businessId, clean);
      setStaff((prev) => {
        const exists = prev.some((item) => item.id === created.id);
        const next = exists ? prev : [...prev, created];
        return next.sort((a, b) => String(a.name).localeCompare(String(b.name), 'es', { sensitivity: 'base' }));
      });
      setNewStaffName('');
      setAddingStaff(false);
    } catch (err) {
      setStaffError(err?.message || 'No se pudo agregar el personal.');
    } finally {
      setStaffBusy(false);
    }
  }

  async function handleRemoveStaff(member) {
    if (staffBusy) return;
    setStaffError('');
    setStaffBusy(true);
    try {
      await removePayrollStaff(businessId, member.id);
      setStaff((prev) => prev.filter((item) => item.id !== member.id));
      setSalaryInputs((prev) => {
        const next = { ...prev };
        delete next[member.id];
        return next;
      });
    } catch (err) {
      setStaffError(err?.message || 'No se pudo quitar el nombre.');
    } finally {
      setStaffBusy(false);
    }
  }

  function handleFormSubmit(event) {
    event.preventDefault();
    if (!hasSalesInTurn) {
      onCloseWithoutArqueo?.();
      return;
    }
    onSubmitFoodBar?.({
      countedCash,
      expectedCash,
      difference,
      salaryPayments,
      salaryTotal,
      pettyCashExpenses: turnCajaChica.turnExpenses,
      pettyCashAvailable: turnCajaChica.availableFunds,
      pettyCashExcess: turnCajaChica.excessFromSales,
    });
  }

  return (
    <form
      onSubmit={handleFormSubmit}
      className={inline
        ? 'flex w-full flex-col overflow-hidden rounded-3xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] shadow-[var(--mg-shadow-sm)]'
        : 'flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-[28px] border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] shadow-2xl sm:rounded-[28px]'
      }
      onClick={(event) => event.stopPropagation()}
    >
      <header className="relative shrink-0 border-b border-[var(--mg-separator)] bg-[var(--mg-bg-surface)] px-5 py-4 sm:px-7">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] shadow-sm">
              <AppIcon name="caja" size={20} color="currentColor" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-lg font-black tracking-tight text-[var(--mg-text-primary)] sm:text-xl">
                  Arqueo de Caja
                </h2>
                <span className="rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--mg-text-secondary)]">
                  {branch?.name || 'Casa matriz'}
                </span>
              </div>
              <p className="truncate text-xs font-semibold text-[var(--mg-text-muted)]">
                {cashierName ? `Turno de ${cashierName}` : 'Turno actual'} · Entrada {formatDate(periodStart)}
              </p>
            </div>
          </div>
          {!inline ? (
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              aria-label="Cerrar arqueo"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--mg-text-muted)] transition-colors hover:bg-[var(--mg-bg-elevated)] hover:text-[var(--mg-text-primary)] disabled:opacity-40"
            >
              <X className="h-5 w-5" />
            </button>
          ) : null}
        </div>
      </header>

      <div className={`space-y-5 p-5 sm:p-7 ${inline ? '' : 'min-h-0 flex-1 overflow-y-auto'}`}>
        {/* 5 cuadros principales de totales */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-2xl border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] p-4">
            <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[var(--mg-brand-text)]">
              Total Ventas
            </p>
            <p className="mt-1.5 text-xl font-black tabular-nums text-[var(--mg-brand-text)] sm:text-2xl">
              {formatBs(totalSales)}
            </p>
            <p className="mt-1 text-[11px] font-semibold text-[var(--mg-text-muted)]">
              QR + Efectivo
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] p-4">
            <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.14em] text-[var(--mg-gold-text)]">
              <AppIcon name="qr" size={12} /> Total QR
            </p>
            <p className="mt-1.5 text-xl font-black tabular-nums text-[var(--mg-gold-text)] sm:text-2xl">
              {formatBs(qrSales)}
            </p>
            <p className="mt-1 text-[11px] font-semibold text-[var(--mg-text-muted)]">
              Pagos digitales
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] p-4">
            <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[var(--mg-success-text)]">
              Total Efectivo
            </p>
            <p className="mt-1.5 text-xl font-black tabular-nums text-[var(--mg-success-text)] sm:text-2xl">
              {formatBs(cashSales)}
            </p>
            <p className="mt-1 text-[11px] font-semibold text-[var(--mg-text-muted)]">
              Ventas en efectivo
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--mg-info-border,var(--mg-border))] bg-[var(--mg-info-bg,var(--mg-bg-elevated))] p-4">
            <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[var(--mg-info)]">
              Caja Chica
            </p>
            <p className="mt-1.5 text-xl font-black tabular-nums text-[var(--mg-info)] sm:text-2xl">
              {formatBs(turnCajaChica.availableFunds)}
            </p>
            <p className="mt-1 text-[11px] font-semibold tabular-nums text-[var(--mg-text-muted)]">
              {turnCajaChica.turnAbonos > 0 && turnCajaChica.openingBalance > 0
                ? `Saldo ${formatBs(turnCajaChica.openingBalance)} + Abono ${formatBs(turnCajaChica.turnAbonos)}`
                : turnCajaChica.turnAbonos > 0
                  ? `Abonado hoy · Queda ${formatBs(turnCajaChica.closingBalance)}`
                  : turnCajaChica.availableFunds > 0
                    ? `Fondo disponible · Queda ${formatBs(turnCajaChica.closingBalance)}`
                    : 'Sin abono registrado'}
            </p>
          </div>

          <div className={`col-span-2 rounded-2xl border p-4 sm:col-span-1 ${
            turnCajaChica.excessFromSales > 0
              ? 'border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)]'
              : 'border-[var(--mg-border)] bg-[var(--mg-bg-elevated)]'
          }`}>
            <p className={`text-[10px] font-black uppercase tracking-[0.14em] ${
              turnCajaChica.excessFromSales > 0 ? 'text-[var(--mg-danger)]' : 'text-[var(--mg-text-secondary)]'
            }`}>
              Gastos
            </p>
            <p className={`mt-1.5 text-xl font-black tabular-nums sm:text-2xl ${
              turnCajaChica.excessFromSales > 0 ? 'text-[var(--mg-danger)]' : 'text-[var(--mg-text-primary)]'
            }`}>
              {formatBs(turnCajaChica.turnExpenses)}
            </p>
            <p className="mt-1 text-[11px] font-semibold tabular-nums text-[var(--mg-text-muted)]">
              {turnCajaChica.excessFromSales > 0 ? (
                <span className="font-black text-[var(--mg-danger)]">
                  Excedió por {formatBs(turnCajaChica.excessFromSales)}
                </span>
              ) : turnCajaChica.turnExpenses > 0 ? (
                <span className="font-bold text-[var(--mg-success-text)]">
                  Cubierto por caja chica
                </span>
              ) : (
                'Sin gastos en el turno'
              )}
            </p>
          </div>
        </div>

        {!hasSalesInTurn ? (
          <div className="rounded-2xl border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] p-5">
            <p className="text-sm font-black text-[var(--mg-gold-text)]">Sin ventas registradas en este turno</p>
            <p className="mt-1 text-xs font-semibold text-[var(--mg-text-secondary)]">
              {cashSessionId
                ? 'Puedes cerrar la caja para registrar la salida sin generar un arqueo en Bs 0.00.'
                : 'Debe haber al menos una venta en el turno para registrar un arqueo.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.2fr_0.95fr]">
            {/* Columna izquierda: Sueldos del personal */}
            <section className="flex flex-col rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--mg-separator)]">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]">
                    <Users className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-black text-[var(--mg-text-primary)]">Sueldos</h3>
                    <p className="text-[11px] font-semibold text-[var(--mg-text-muted)]">
                      {salaryPayments.length > 0
                        ? `${salaryPayments.length} ${salaryPayments.length === 1 ? 'pago registrado' : 'pagos registrados'}`
                        : 'Ingresa el monto pagado a cada persona'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setAddingStaff((prev) => !prev);
                      setStaffError('');
                    }}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-[var(--mg-brand)] px-3 text-xs font-black text-white transition-opacity hover:opacity-95"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Agregar
                  </button>
                  {staff.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setManagingStaff((prev) => !prev)}
                      aria-pressed={managingStaff}
                      title="Administrar lista de personal"
                      className={`inline-flex h-[34px] w-[34px] items-center justify-center rounded-xl border transition-colors ${
                        managingStaff
                          ? 'border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]'
                          : 'border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-[var(--mg-text-secondary)] hover:text-[var(--mg-text-primary)]'
                      }`}
                    >
                      <Settings2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              </div>

              {(addingStaff || staff.length === 0) ? (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--mg-brand-border)] bg-[var(--mg-bg-surface)] p-2.5">
                  <input
                    type="text"
                    value={newStaffName}
                    onChange={(e) => setNewStaffName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddStaff();
                      }
                    }}
                    placeholder="Nombre del personal..."
                    maxLength={60}
                    className="mg-input min-h-[38px] flex-1 min-w-[160px] py-1.5 text-sm font-semibold"
                    autoFocus={addingStaff}
                  />
                  <button
                    type="button"
                    disabled={staffBusy}
                    onClick={handleAddStaff}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-[var(--mg-brand)] px-3.5 text-xs font-black text-white disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Guardar nombre
                  </button>
                </div>
              ) : null}

              {staffError ? (
                <p role="alert" className="mt-2 rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-3 py-2 text-xs font-bold text-[var(--mg-danger)]">
                  {staffError}
                </p>
              ) : null}

              {staff.length > 0 ? (
                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {staff.map((member) => {
                    const val = salaryInputs[member.id] ?? '';
                    const numeric = Number(String(val).replace(',', '.')) || 0;
                    const active = numeric > 0;
                    return (
                      <div
                        key={member.id}
                        className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 transition-colors ${
                          active
                            ? 'border-[var(--mg-brand-border)] bg-[var(--mg-bg-surface)] shadow-xs'
                            : 'border-[var(--mg-border)] bg-[var(--mg-bg-surface)]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-[var(--mg-text-primary)]">
                            {member.name}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="relative w-28">
                            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-[var(--mg-text-muted)]">
                              Bs
                            </span>
                            <input
                              type="text"
                              inputMode="decimal"
                              aria-label={`Pago para ${member.name}`}
                              value={val}
                              onChange={(event) => {
                                const v = event.target.value;
                                if (/^\d*[.,]?\d{0,2}$/.test(v)) {
                                  setSalaryInputs((prev) => ({ ...prev, [member.id]: v }));
                                }
                              }}
                              placeholder="0"
                              className="mg-input min-h-[38px] w-full py-1.5 pl-8 pr-2.5 text-right text-sm font-black tabular-nums"
                            />
                          </div>
                          {managingStaff ? (
                            <button
                              type="button"
                              disabled={staffBusy}
                              onClick={() => handleRemoveStaff(member)}
                              aria-label={`Quitar a ${member.name}`}
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="mt-3 text-xs font-medium text-[var(--mg-text-muted)]">
                  Agrega los nombres del personal una sola vez; quedarán guardados para todos los cierres.
                </p>
              )}

              <div className="mt-auto pt-4">
                <div className="flex items-center justify-between rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3.5 py-2.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--mg-text-secondary)]">
                    Total Sueldos
                  </span>
                  <span className="text-lg font-black tabular-nums text-[var(--mg-text-primary)]">
                    {formatBs(salaryTotal)}
                  </span>
                </div>
              </div>
            </section>

            {/* Columna derecha: Efectivo esperado + Conteo directo */}
            <section className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-4 sm:p-5">
              <div className="space-y-3">
                <div className="flex items-center gap-2.5 border-b border-[var(--mg-separator)] pb-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]">
                    <Wallet className="h-4 w-4" />
                  </span>
                  <h3 className="text-sm font-black text-[var(--mg-text-primary)]">Efectivo Esperado</h3>
                </div>

                <div className="space-y-2 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--mg-text-secondary)]">Total Efectivo</span>
                    <span className="font-black tabular-nums text-[var(--mg-success-text)]">
                      {formatBs(cashSales)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--mg-text-secondary)]">Sueldos</span>
                    <span className={`font-black tabular-nums ${salaryTotal > 0 ? 'text-[var(--mg-danger)]' : 'text-[var(--mg-text-muted)]'}`}>
                      {salaryTotal > 0 ? `− ${formatBs(salaryTotal)}` : formatBs(0)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[var(--mg-text-secondary)]">
                      Excedente de gastos
                    </span>
                    <span className={`font-black tabular-nums ${turnCajaChica.excessFromSales > 0 ? 'text-[var(--mg-danger)]' : 'text-[var(--mg-text-muted)]'}`}>
                      {turnCajaChica.excessFromSales > 0 ? `− ${formatBs(turnCajaChica.excessFromSales)}` : formatBs(0)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-[var(--mg-separator)] pt-2.5">
                    <span className="text-xs font-black uppercase tracking-wider text-[var(--mg-text-primary)]">
                      Efectivo Esperado
                    </span>
                    <span className="text-2xl font-black tabular-nums text-[var(--mg-brand-text)]">
                      {formatBs(expectedCash)}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-[11px] font-black uppercase tracking-wider text-[var(--mg-text-secondary)]">
                    Total Efectivo Contado
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-black text-[var(--mg-text-muted)]">
                      Bs
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label="Total efectivo contado"
                      value={countedInput}
                      onChange={(event) => {
                        const value = event.target.value;
                        if (/^\d*[.,]?\d{0,2}$/.test(value)) setCountedInput(value);
                      }}
                      placeholder="0.00"
                      className="mg-input min-h-[54px] w-full pl-11 pr-4 text-right text-2xl font-black tabular-nums"
                      required
                    />
                  </div>
                </div>

                <div className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${
                  !hasCountedEntered
                    ? 'border-[var(--mg-border)] bg-[var(--mg-bg-surface)]'
                    : !hasDifference
                      ? 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)]'
                      : difference > 0
                        ? 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)]'
                        : 'border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)]'
                }`}>
                  <span className="text-xs font-black uppercase tracking-wider text-[var(--mg-text-secondary)]">
                    Diferencia
                  </span>
                  <span className={`text-lg font-black tabular-nums ${
                    !hasCountedEntered
                      ? 'text-[var(--mg-text-muted)]'
                      : !hasDifference
                        ? 'text-[var(--mg-success-text)]'
                        : difference > 0
                          ? 'text-[var(--mg-gold-text)]'
                          : 'text-[var(--mg-danger)]'
                  }`}>
                    {!hasCountedEntered
                      ? '—'
                      : !hasDifference
                        ? 'Cuadró'
                        : `${difference > 0 ? '+ Sobrante ' : '− Faltante '}${formatBs(Math.abs(difference))}`}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                {!inline ? (
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={saving}
                    className="min-h-[38px] rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3.5 text-xs font-bold text-[var(--mg-text-secondary)] hover:text-[var(--mg-text-primary)] disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                ) : null}
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--mg-brand)] px-4 text-xs font-black text-white shadow-xs transition-opacity hover:opacity-95 disabled:opacity-50"
                >
                  {saving ? (
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  {saving ? 'Guardando…' : 'Guardar arqueo'}
                </button>
              </div>
            </section>
          </div>
        )}

        {!hasSalesInTurn && cashSessionId ? (
          <div className="flex justify-end gap-2">
            {!inline ? (
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="min-h-[38px] rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-3.5 text-xs font-bold text-[var(--mg-text-secondary)]"
              >
                Cancelar
              </button>
            ) : null}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--mg-gold)] px-4 text-xs font-black text-white"
            >
              {saving ? 'Cerrando…' : 'Cerrar caja sin arqueo'}
            </button>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-3.5 py-2.5 text-xs font-bold text-[var(--mg-danger)]">
            {error}
          </p>
        ) : null}
      </div>
    </form>
  );
}
