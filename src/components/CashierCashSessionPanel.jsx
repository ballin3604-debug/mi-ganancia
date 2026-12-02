import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useBusiness } from '../context/BusinessContext';
import { useBranches } from '../context/BranchContext';
import { useTerminal } from '../context/TerminalContext';
import { getAllExpenses, subscribeToExpenses } from '../services/expenses';
import { getSales, subscribeToSales } from '../services/sales';
import {
  DEFAULT_MOBILE_OPENING_CASH,
  calculateCashMovements,
  ensureMobileCashierSession,
  getCashSessions,
  isSessionOwnedByActor,
  subscribeCashSessions,
} from '../services/cashRegister';
import CashArqueoModal from './CashArqueoModal';
import { AppIcon } from './icons';
import { formatBs } from '../utils/currency';
import { describeShiftStatus, formatShiftRange, getShiftStatus } from '../utils/shifts';

function toDate(value) {
  if (!value) return null;
  const date = value?.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatTime(value) {
  const date = toDate(value);
  return date ? date.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' }) : '—';
}

export default function CashierCashSessionPanel({ compact = false }) {
  const { businessId, user, sellerName, memberShift, localCashierId, isLocalCashier } = useAuth();
  const { sectorConfig } = useBusiness();
  const { activeBranch, activeBranchId } = useBranches();
  const { clearTerminalMode } = useTerminal();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [sessions, setSessions] = useState([]);
  const [sales, setSales] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [openingShift, setOpeningShift] = useState(false);
  const [openError, setOpenError] = useState('');
  const [savedMessage, setSavedMessage] = useState('');
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!businessId) return undefined;
    let alive = true;
    const unSessions = subscribeCashSessions(businessId, (rows) => { if (alive) setSessions(rows); });
    const unSales = subscribeToSales(businessId, (rows) => { if (alive) setSales(rows); });
    const unExpenses = subscribeToExpenses(businessId, (rows) => { if (alive) setExpenses(rows); });
    Promise.all([getCashSessions(businessId, { fresh: true }), getSales(businessId), getAllExpenses(businessId)])
      .then(([sessionRows, saleRows, expenseRows]) => {
        if (!alive) return;
        setSessions(sessionRows);
        setSales(saleRows);
        setExpenses(expenseRows);
      })
      .catch(console.error)
      .finally(() => { if (alive) setLoaded(true); });
    return () => {
      alive = false;
      unSessions();
      unSales();
      unExpenses();
    };
  }, [businessId]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const branchSession = sessions.find((session) => (
    session.branch_id === activeBranchId && session.status === 'open'
  )) || null;
  const assignedSession = branchSession && isSessionOwnedByActor(branchSession, {
    userId: user?.uid,
    localCashierId,
    isLocalCashier,
  }) ? branchSession : null;

  useEffect(() => {
    if (!loaded || !assignedSession) return;
    if (searchParams.get('arqueo') === '1') {
      setModalOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('arqueo');
      setSearchParams(next, { replace: true });
    }
  }, [loaded, assignedSession, searchParams, setSearchParams]);

  const shiftStatus = memberShift ? getShiftStatus(memberShift, now) : null;
  const completedShiftSession = !isLocalCashier && !assignedSession && shiftStatus?.active && shiftStatus.windowStart && shiftStatus.windowEnd
    ? sessions.find((session) => {
      if (session.branch_id !== activeBranchId || session.status !== 'closed') return false;
      if (!isSessionOwnedByActor(session, { userId: user?.uid, isLocalCashier: false })) return false;
      const checkIn = toDate(session.check_in_at || session.opened_at);
      return !!checkIn && checkIn >= shiftStatus.windowStart && checkIn < shiftStatus.windowEnd;
    }) || null
    : null;

  const periodStart = toDate(assignedSession?.opened_at) || now;
  const isMainBranch = !!(activeBranch?.isMain || activeBranch?.is_main);
  const isWarehouse = activeBranch?.type === 'almacen';
  const movements = useMemo(() => calculateCashMovements({
    sales,
    expenses,
    branchId: activeBranchId,
    isMainBranch,
    periodStart,
    periodEnd: now,
    openingCash: Number(assignedSession?.opening_cash || 0),
  }), [sales, expenses, activeBranchId, isMainBranch, periodStart, now, assignedSession?.opening_cash]);

  async function handleManualMobileCheckIn(allowReentry = false) {
    if (openingShift || isLocalCashier || !businessId || !activeBranchId || !user?.uid || isWarehouse) return;
    setOpeningShift(true);
    setOpenError('');
    try {
      const result = await ensureMobileCashierSession({
        businessId,
        branchId: activeBranchId,
        cashierId: user.uid,
        cashierName: sellerName || user?.displayName || user?.email || 'Cajero',
        memberShift,
        openingCash: Number(sectorConfig?.mobileOpeningCash ?? DEFAULT_MOBILE_OPENING_CASH),
        now: new Date(),
        allowReentry,
      });
      if (result.status === 'conflict' && result.session) {
        setOpenError(`La caja de esta sucursal ya está abierta por ${result.session.cashier_name || 'otro cajero'}.`);
      } else if (result.status === 'outside_shift') {
        setOpenError('Solo puedes registrar tu entrada dentro de tu horario asignado.');
      } else if (result.status === 'no_shift') {
        setOpenError('El dueño debe asignarte un horario en Equipo.');
      }
      const refreshed = await getCashSessions(businessId);
      setSessions(refreshed);
    } catch (err) {
      setOpenError(err?.message || 'No se pudo registrar la entrada.');
    } finally {
      setOpeningShift(false);
    }
  }

  if (!loaded) {
    return compact ? null : <div className="mg-skeleton h-24 rounded-2xl" />;
  }

  const checkInLabel = formatTime(assignedSession?.check_in_at || assignedSession?.opened_at);
  const shiftEndedPendingClose = !!(assignedSession && !isLocalCashier && memberShift && !shiftStatus?.active);

  return (
    <>
      {savedMessage ? (
        <div role="status" className="rounded-xl border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-3 py-2 text-[11px] font-bold text-[var(--mg-success-text)]">
          {savedMessage}
        </div>
      ) : null}

      {openError ? (
        <div role="alert" className="rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-3 py-2 text-[11px] font-bold text-[var(--mg-danger)]">
          {openError}
        </div>
      ) : null}

      {compact ? (
        assignedSession ? (
          <div className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
            shiftEndedPendingClose
              ? 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)]'
              : 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)]'
          }`}>
            <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px]">
              <span className={`inline-flex items-center gap-1.5 font-black ${shiftEndedPendingClose ? 'text-[var(--mg-gold-text)]' : 'text-[var(--mg-success-text)]'}`}>
                <span className={`h-2 w-2 rounded-full ${shiftEndedPendingClose ? 'bg-[var(--mg-gold)]' : 'bg-[var(--mg-success)]'}`} />
                {shiftEndedPendingClose ? 'Turno finalizado · Cierra tu caja' : 'Caja abierta'}
              </span>
              <span className="font-semibold text-[var(--mg-text-secondary)]">
                Entrada {checkInLabel}
              </span>
              <span className="font-bold tabular-nums text-[var(--mg-text-primary)]">
                Esperado {formatBs(movements.expectedCash)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg bg-[var(--mg-brand)] px-3 text-[11px] font-black text-[var(--mg-brand-contrast)] transition hover:bg-[var(--mg-brand-hover)] active:scale-95"
            >
              <AppIcon name="cash" size={13} /> Cerrar caja / Arqueo
            </button>
          </div>
        ) : branchSession ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-3 py-2 text-[11px] font-bold text-[var(--mg-gold-text)]">
            <span>Caja de {activeBranch?.name || 'esta sucursal'} abierta por {branchSession.cashier_name || 'otro cajero'}.</span>
          </div>
        ) : completedShiftSession ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3 py-2 text-[11px]">
            <span className="font-bold text-[var(--mg-success-text)]">
              Turno cerrado · Entrada {formatTime(completedShiftSession.check_in_at || completedShiftSession.opened_at)} · Salida {formatTime(completedShiftSession.check_out_at || completedShiftSession.closed_at)}
            </span>
          </div>
        ) : !isLocalCashier && memberShift && shiftStatus?.active && !isWarehouse ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-3 py-2 text-[11px]">
            <span className="font-bold text-[var(--mg-gold-text)]">Sin caja abierta en este turno.</span>
            <button
              type="button"
              disabled={openingShift}
              onClick={() => handleManualMobileCheckIn(false)}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[var(--mg-gold)] px-3 text-[10px] font-black text-white disabled:opacity-60"
            >
              {openingShift ? 'Registrando…' : 'Registrar entrada y abrir caja'}
            </button>
          </div>
        ) : null
      ) : assignedSession ? (
        <section className={`rounded-2xl border bg-[var(--mg-bg-surface)] p-3.5 shadow-[var(--mg-shadow-sm)] sm:p-4 ${
          shiftEndedPendingClose ? 'border-[var(--mg-gold-border)]' : 'border-[var(--mg-success-border)]'
        }`}>
          {shiftEndedPendingClose ? (
            <div className="mb-3 rounded-xl border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-3 py-2 text-[11px] font-bold text-[var(--mg-gold-text)]">
              Tu horario terminó ({memberShift.end}). Realiza el arqueo para cerrar caja y registrar tu salida.
            </div>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]">
                <AppIcon name="caja" size={19} />
              </span>
              <div className="min-w-0">
                <p className="text-[9px] font-black uppercase tracking-[0.14em] text-[var(--mg-success-text)]">
                  Mi caja abierta · {isLocalCashier ? 'PC (Terminal)' : 'Celular'}
                </p>
                <p className="truncate text-xs font-black text-[var(--mg-text-primary)]">
                  {activeBranch?.name || 'Sucursal'} · Entrada registrada: {checkInLabel}
                </p>
                <p className="mt-0.5 text-[10px] font-semibold text-[var(--mg-text-muted)]">
                  Fondo {formatBs(assignedSession.opening_cash)} · caja compartida · QR separado
                </p>
                {memberShift ? (
                  <p className="mt-0.5 flex items-center gap-1 text-[10px] font-bold text-[var(--mg-text-secondary)]">
                    <AppIcon name="reloj" size={11} /> {memberShift.label} · {formatShiftRange(memberShift)} · {shiftStatus?.active ? 'en turno' : 'fuera de turno'}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-end">
              <div className="text-left sm:text-right">
                <p className="text-[9px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">Efectivo esperado de la sucursal</p>
                <p className="text-lg font-black tabular-nums text-[var(--mg-brand-text)]">{formatBs(movements.expectedCash)}</p>
              </div>
              <button type="button" onClick={() => setModalOpen(true)} className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-[var(--mg-brand)] px-3.5 text-[11px] font-black text-[var(--mg-brand-contrast)] transition-all hover:bg-[var(--mg-brand-hover)] active:scale-95">
                <AppIcon name="cash" size={14} /> Cerrar caja / Arqueo
              </button>
            </div>
          </div>
        </section>
      ) : completedShiftSession ? (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--mg-success)] text-white"><AppIcon name="check" size={15} /></span>
            <div className="min-w-0">
              <p className="text-xs font-black text-[var(--mg-success-text)]">Turno cerrado · Salida registrada</p>
              <p className="mt-0.5 text-[10px] font-semibold text-[var(--mg-text-secondary)]">
                Entrada {formatTime(completedShiftSession.check_in_at || completedShiftSession.opened_at)} · Salida {formatTime(completedShiftSession.check_out_at || completedShiftSession.closed_at)}
              </p>
            </div>
          </div>
          {!isWarehouse && !branchSession ? (
            <button
              type="button"
              disabled={openingShift}
              onClick={() => handleManualMobileCheckIn(true)}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[var(--mg-success-border)] bg-[var(--mg-bg-surface)] px-3 text-[10px] font-black text-[var(--mg-success-text)] disabled:opacity-60"
            >
              {openingShift ? 'Abriendo…' : 'Abrir nueva caja'}
            </button>
          ) : null}
        </section>
      ) : (
        <section className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-3.5 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--mg-gold)] text-white"><AppIcon name="caja" size={15} /></span>
            <p className="text-[11px] font-bold leading-relaxed text-[var(--mg-gold-text)]">
              {branchSession
                ? `La caja de esta sucursal está abierta por ${branchSession.cashier_name || 'otro cajero'}.`
                : isLocalCashier
                  ? 'No tienes una caja abierta en esta sucursal.'
                  : memberShift && shiftStatus?.active
                    ? 'Aún no se abrió tu caja en este turno.'
                    : memberShift
                      ? `Fuera de horario (${memberShift.start} a ${memberShift.end}). Tu entrada se registra automáticamente al entrar en tu turno.`
                      : 'Sin turno asignado. Pídele al dueño que asigne tu horario en Equipo para registrar tu entrada al entrar.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!isLocalCashier && memberShift && shiftStatus?.active && !branchSession && !isWarehouse ? (
              <button
                type="button"
                disabled={openingShift}
                onClick={() => handleManualMobileCheckIn(false)}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[var(--mg-gold)] px-3 text-[10px] font-black text-white disabled:opacity-60"
              >
                {openingShift ? 'Registrando…' : 'Registrar entrada y abrir caja'}
              </button>
            ) : null}
            <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--mg-gold-border)] bg-[var(--mg-bg-surface)] px-2 py-1 text-[10px] font-black text-[var(--mg-text-secondary)]">
              <AppIcon name="reloj" size={11} />
              {memberShift ? `${memberShift.label} · ${describeShiftStatus(shiftStatus, now)}` : 'Sin turno asignado'}
            </span>
          </div>
        </section>
      )}

      {assignedSession ? (
        <CashArqueoModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          businessId={businessId}
          userId={user?.uid}
          userName={sellerName || user?.displayName || user?.email}
          branch={activeBranch}
          isMainBranch={isMainBranch}
          cashSessionId={assignedSession.id}
          cashierId={isLocalCashier ? null : assignedSession.cashier_id}
          localCashierId={isLocalCashier ? localCashierId : assignedSession.local_cashier_id}
          cashierName={assignedSession.cashier_name}
          sales={sales}
          expenses={expenses}
          periodStart={periodStart}
          suggestedOpening={Number(assignedSession.opening_cash || 0)}
          onSaved={(arqueo) => {
            setModalOpen(false);
            if (isLocalCashier) {
              clearTerminalMode();
              navigate('/terminal', { replace: true });
              return;
            }
            setSavedMessage(`Arqueo guardado y caja cerrada. Salida registrada a las ${formatTime(arqueo?.closed_at || new Date())}.`);
          }}
        />
      ) : null}
    </>
  );
}
