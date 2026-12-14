import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useBranches } from '../context/BranchContext';
import { useTerminal } from '../context/TerminalContext';
import { getAllExpenses, subscribeToExpenses } from '../services/expenses';
import { getSales, subscribeToSales } from '../services/sales';
import {
  calculateCashMovements,
  ensureMobileCashierSession,
  getCashSessions,
  isSessionOwnedByActor,
  openCashSession,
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

function getGreetingForHour(date = new Date()) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'Que tengas un buen día';
  if (hour >= 12 && hour < 19) return 'Que tengas buenas tardes';
  return 'Que tengas buenas noches';
}

export default function CashierCashSessionPanel({ compact = false, className = '' }) {
  const { businessId, user, sellerName, memberShift, localCashierId, isLocalCashier } = useAuth();
  const { activeBranch, activeBranchId } = useBranches();
  const { terminalSession, clearTerminalMode, activateTerminalSession } = useTerminal() || {};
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
  const [postArqueoModal, setPostArqueoModal] = useState(null);
  const [reopeningCash, setReopeningCash] = useState(false);
  const [reopenError, setReopenError] = useState('');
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
    openingCash: 0,
  }), [sales, expenses, activeBranchId, isMainBranch, periodStart, now]);

  async function handleOpenNewPcCashSession() {
    if (reopeningCash || !businessId || !activeBranchId || !localCashierId) return;
    setReopeningCash(true);
    setReopenError('');
    try {
      const cashierLabel = sellerName || terminalSession?.cashierName || user?.displayName || 'Cajero';
      const session = await openCashSession(businessId, user?.uid, sellerName || user?.displayName || user?.email, {
        branchId: activeBranchId,
        localCashierId,
        cashierName: cashierLabel,
        openingCash: 0,
        checkInAt: new Date().toISOString(),
      });
      if (session?.id) {
        activateTerminalSession?.({
          ...(terminalSession || {}),
          businessId,
          branchId: activeBranchId,
          cashierId: localCashierId,
          cashierName: cashierLabel,
          cashSessionId: session.id,
          openingCash: 0,
          checkInAt: session.check_in_at || session.opened_at,
          openedAt: session.opened_at,
        });
      }
      const refreshed = await getCashSessions(businessId);
      setSessions(refreshed);
      setPostArqueoModal(null);
      setSavedMessage('Nueva caja abierta.');
      navigate('/ventas', { replace: true });
    } catch (err) {
      setReopenError(err?.message || 'No se pudo abrir la nueva caja.');
    } finally {
      setReopeningCash(false);
    }
  }

  function handleExitAfterArqueo() {
    setPostArqueoModal(null);
    setReopenError('');
    clearTerminalMode?.();
    navigate('/terminal', { replace: true });
  }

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
        openingCash: 0,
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
    return compact ? null : <div className={`mg-skeleton min-h-[120px] rounded-3xl ${className}`} />;
  }

  const checkInLabel = formatTime(assignedSession?.check_in_at || assignedSession?.opened_at);
  const shiftEndedPendingClose = !!(assignedSession && !isLocalCashier && memberShift && !shiftStatus?.active);

  return (
    <div className={compact ? undefined : `flex flex-col gap-2 ${className}`}>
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
                Efectivo {formatBs(movements.expectedCash)}
              </span>
              <span className="font-bold tabular-nums text-[var(--mg-gold-text)]">
                QR {formatBs(movements.qrSales)}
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
        <section className={`flex-1 flex flex-col justify-between rounded-3xl border bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-sm)] sm:p-5 ${
          shiftEndedPendingClose ? 'border-[var(--mg-gold-border)]' : 'border-[var(--mg-success-border)]'
        }`}>
          {shiftEndedPendingClose ? (
            <div className="mb-3 rounded-xl border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-3 py-2 text-[11px] font-bold text-[var(--mg-gold-text)]">
              Tu horario terminó ({memberShift.end}). Realiza el arqueo para cerrar caja y registrar tu salida.
            </div>
          ) : null}
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]">
              <AppIcon name="caja" size={20} />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[var(--mg-success-text)]">
                Mi caja abierta · {isLocalCashier ? 'PC (Terminal)' : 'Celular'}
              </p>
              <p className="mt-0.5 truncate text-sm font-black text-[var(--mg-text-primary)]">
                {activeBranch?.name || 'Sucursal'} · Entrada registrada: {checkInLabel}
              </p>
              <p className="mt-0.5 text-[11px] font-semibold text-[var(--mg-text-muted)]">
                Caja compartida · QR separado · Caja chica aparte
              </p>
              {memberShift ? (
                <p className="mt-1 flex items-center gap-1 text-[11px] font-bold text-[var(--mg-text-secondary)]">
                  <AppIcon name="reloj" size={12} /> {memberShift.label} · {formatShiftRange(memberShift)} · {shiftStatus?.active ? 'en turno' : 'fuera de turno'}
                </p>
              ) : null}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-[var(--mg-separator)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 min-w-0">
              <div>
                <p className="text-[9px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">Efectivo esperado</p>
                <p className="text-xl font-black tabular-nums text-[var(--mg-brand-text)]">{formatBs(movements.expectedCash)}</p>
              </div>
              <div>
                <p className="text-[9px] font-black uppercase tracking-[0.12em] text-[var(--mg-gold-text)]">QR esperado</p>
                <p className="text-xl font-black tabular-nums text-[var(--mg-gold-text)]">{formatBs(movements.qrSales)}</p>
              </div>
            </div>
            <button type="button" onClick={() => setModalOpen(true)} className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl bg-[var(--mg-brand)] px-4 text-xs font-black text-[var(--mg-brand-contrast)] shadow-sm transition-all hover:bg-[var(--mg-brand-hover)] active:scale-95">
              <AppIcon name="cash" size={15} /> Cerrar caja / Arqueo
            </button>
          </div>
        </section>
      ) : completedShiftSession ? (
        <section className="flex-1 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] p-4 sm:p-5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--mg-success)] text-white"><AppIcon name="check" size={17} /></span>
            <div className="min-w-0">
              <p className="text-sm font-black text-[var(--mg-success-text)]">Turno cerrado · Salida registrada</p>
              <p className="mt-0.5 text-xs font-semibold text-[var(--mg-text-secondary)]">
                Entrada {formatTime(completedShiftSession.check_in_at || completedShiftSession.opened_at)} · Salida {formatTime(completedShiftSession.check_out_at || completedShiftSession.closed_at)}
              </p>
            </div>
          </div>
          {!isWarehouse && !branchSession ? (
            <button
              type="button"
              disabled={openingShift}
              onClick={() => handleManualMobileCheckIn(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--mg-success-border)] bg-[var(--mg-bg-surface)] px-3.5 text-xs font-black text-[var(--mg-success-text)] disabled:opacity-60"
            >
              {openingShift ? 'Abriendo…' : 'Abrir nueva caja'}
            </button>
          ) : null}
        </section>
      ) : (
        <section className="flex-1 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] p-4 sm:p-5">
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
            {isLocalCashier && !branchSession && !isWarehouse ? (
              <button
                type="button"
                disabled={reopeningCash}
                onClick={handleOpenNewPcCashSession}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[var(--mg-brand)] px-3 text-[10px] font-black text-[var(--mg-brand-contrast)] disabled:opacity-60"
              >
                {reopeningCash ? 'Abriendo…' : 'Abrir caja'}
              </button>
            ) : !isLocalCashier ? (
              <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--mg-gold-border)] bg-[var(--mg-bg-surface)] px-2 py-1 text-[10px] font-black text-[var(--mg-text-secondary)]">
                <AppIcon name="reloj" size={11} />
                {memberShift ? `${memberShift.label} · ${describeShiftStatus(shiftStatus, now)}` : 'Sin turno asignado'}
              </span>
            ) : null}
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
          onSaved={(arqueo) => {
            setModalOpen(false);
            if (isLocalCashier) {
              const closedDate = toDate(arqueo?.closed_at) || new Date();
              setReopenError('');
              setPostArqueoModal({
                arqueo,
                greeting: getGreetingForHour(closedDate),
                closedAt: closedDate.toISOString(),
              });
              return;
            }
            setSavedMessage(`Arqueo guardado y caja cerrada. Salida registrada a las ${formatTime(arqueo?.closed_at || new Date())}.`);
          }}
        />
      ) : null}

      {postArqueoModal ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Arqueo realizado"
        >
          <div className="w-full max-w-md rounded-3xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-6 shadow-2xl space-y-5">
            <div className="flex items-start gap-3.5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]">
                <AppIcon name="check" size={24} />
              </span>
              <div className="min-w-0">
                <h3 className="text-lg font-black text-[var(--mg-text-primary)]">Arqueo realizado</h3>
                <p className="mt-1 text-sm font-bold text-[var(--mg-text-secondary)]">
                  {postArqueoModal.greeting}.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-4 space-y-2">
              <p className="text-xs font-black uppercase tracking-wider text-[var(--mg-text-muted)]">
                Resumen del cierre
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="block text-[10px] font-bold text-[var(--mg-text-muted)]">Efectivo contado</span>
                  <span className="font-black tabular-nums text-[var(--mg-text-primary)]">{formatBs(postArqueoModal.arqueo?.counted_cash ?? 0)}</span>
                </div>
                <div>
                  <span className="block text-[10px] font-bold text-[var(--mg-gold-text)]">QR esperado</span>
                  <span className="font-black tabular-nums text-[var(--mg-gold-text)]">{formatBs(postArqueoModal.arqueo?.qr_sales ?? 0)}</span>
                </div>
              </div>
              <p className="text-[11px] font-semibold text-[var(--mg-text-secondary)]">
                Tu turno quedó cerrado. El cambio y gastos menores se gestionan desde Caja chica.
              </p>
            </div>

            {reopenError ? (
              <p role="alert" className="rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-3 py-2 text-xs font-bold text-[var(--mg-danger)]">
                {reopenError}
              </p>
            ) : null}

            <div className="flex flex-col-reverse gap-2.5 sm:flex-row">
              <button
                type="button"
                disabled={reopeningCash}
                onClick={handleExitAfterArqueo}
                className="min-h-[46px] flex-1 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-4 text-sm font-black text-[var(--mg-text-secondary)] transition hover:opacity-90 disabled:opacity-50"
              >
                Salir
              </button>
              <button
                type="button"
                disabled={reopeningCash}
                onClick={handleOpenNewPcCashSession}
                className="min-h-[46px] flex-1 rounded-2xl bg-[var(--mg-brand)] px-4 text-sm font-black text-[var(--mg-brand-contrast)] transition hover:bg-[var(--mg-brand-hover)] disabled:opacity-50"
              >
                {reopeningCash ? 'Abriendo caja…' : 'Abrir nueva caja'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
