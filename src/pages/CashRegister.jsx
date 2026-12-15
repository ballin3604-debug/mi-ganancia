import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useBranches } from '../context/BranchContext';
import { useTerminal } from '../context/TerminalContext';
import { getAllExpenses, subscribeToExpenses } from '../services/expenses';
import { getSales, subscribeToSales } from '../services/sales';
import {
  calculateCashMovements,
  getCashSessionAccessMode,
  getCashSessions,
  subscribeCashSessions,
} from '../services/cashRegister';
import { AppIcon } from '../components/icons';
import { BranchSelect } from '../components/BranchSelect';
import CashArqueoModal from '../components/CashArqueoModal';
import { formatBs } from '../utils/currency';
import { formatShiftRange } from '../utils/shifts';

function toDate(value) {
  if (!value) return null;
  const date = value?.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDateTime(value) {
  const date = toDate(value);
  if (!date) return '—';
  return date.toLocaleString('es-BO', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function CashRegister() {
  const { businessId, user, sellerName } = useAuth();
  const { branches, activeBranch, activeBranchId, selectBranch } = useBranches();
  const { terminalSession, clearTerminalMode } = useTerminal();
  const navigate = useNavigate();
  const [sales, setSales] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [cashSessions, setCashSessions] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [flash, setFlash] = useState(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!businessId) return undefined;
    let mounted = true;
    setLoaded(false);
    const unSales = subscribeToSales(businessId, setSales);
    const unExpenses = subscribeToExpenses(businessId, setExpenses);
    const unCashSessions = subscribeCashSessions(businessId, setCashSessions);
    Promise.all([
      getSales(businessId),
      getAllExpenses(businessId),
      getCashSessions(businessId, { fresh: true }),
    ])
      .then(([salesRows, expenseRows, sessionRows]) => {
        if (!mounted) return;
        setSales(salesRows);
        setExpenses(expenseRows);
        setCashSessions(sessionRows);
      })
      .catch(console.error)
      .finally(() => { if (mounted) setLoaded(true); });
    return () => {
      mounted = false;
      unSales();
      unExpenses();
      unCashSessions();
    };
  }, [businessId]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!flash) return undefined;
    const timer = window.setTimeout(() => setFlash(null), 5000);
    return () => window.clearTimeout(timer);
  }, [flash]);

  const activeCashSession = cashSessions.find((session) => (
    session.branch_id === activeBranchId && session.status === 'open'
  )) || null;
  const periodStart = toDate(activeCashSession?.opened_at || activeCashSession?.check_in_at) || now;
  const isMainBranch = !!(activeBranch?.isMain || activeBranch?.is_main);
  const movements = useMemo(() => calculateCashMovements({
    sales,
    expenses,
    branchId: activeBranchId,
    isMainBranch,
    periodStart,
    periodEnd: now,
    openingCash: 0,
  }), [sales, expenses, activeBranchId, isMainBranch, periodStart, now]);

  function handleSaved(arqueo) {
    if (arqueo?.closedWithoutArqueo) {
      if (terminalSession?.cashSessionId && arqueo?.cash_session_id === terminalSession.cashSessionId) {
        clearTerminalMode();
      }
      setFlash('Caja cerrada sin arqueo. Salida del cajero registrada.');
      return;
    }
    if (terminalSession?.cashSessionId && arqueo?.cash_session_id === terminalSession.cashSessionId) {
      clearTerminalMode();
    }
    const difference = Number(arqueo?.difference || 0);
    const status = Math.abs(difference) < 0.01
      ? 'La caja cuadró.'
      : difference > 0
        ? `Sobrante de ${formatBs(difference)}.`
        : `Faltante de ${formatBs(Math.abs(difference))}.`;
    setFlash(`Arqueo guardado. ${status}`);
  }

  const isWarehouse = activeBranch?.type === 'almacen';

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 pb-28 pt-4 lg:pb-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-[0.15em] text-[var(--mg-accent-text)]">Control de caja</p>
          <h1 className="text-xl font-black tracking-tight text-[var(--mg-text-primary)]">Cierre de caja</h1>
          <p className="mt-0.5 text-xs font-semibold text-[var(--mg-text-muted)]">{activeBranch?.name || 'Selecciona una sucursal'}</p>
        </div>
        {branches.length > 1 ? (
          <BranchSelect
            branches={branches}
            value={activeBranchId || ''}
            onChange={selectBranch}
            label="Sucursal"
          />
        ) : null}
      </div>

      {flash ? (
        <div role="status" className="flex items-start gap-2.5 rounded-2xl border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-4 py-3 text-[var(--mg-success-text)]">
          <AppIcon name="check" size={17} />
          <p className="text-xs font-black">{flash}</p>
        </div>
      ) : null}

      {!loaded ? (
        <div className="mg-skeleton h-40 rounded-3xl" />
      ) : activeCashSession ? (
        <section className="rounded-3xl border border-[var(--mg-success-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-sm)] sm:p-6">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]">
              <AppIcon name="caja" size={20} />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[var(--mg-success-text)]">
                Caja abierta · {getCashSessionAccessMode(activeCashSession) === 'pc' ? 'PC (Terminal)' : 'Celular'}
              </p>
              <p className="mt-0.5 truncate text-sm font-black text-[var(--mg-text-primary)]">
                {activeCashSession.cashier_name || 'Cajero'} · {activeBranch?.name || 'Sucursal'}
              </p>
              <p className="mt-0.5 text-[11px] font-semibold text-[var(--mg-text-muted)]">
                Entrada registrada: {formatDateTime(activeCashSession.check_in_at || activeCashSession.opened_at)}
              </p>
              <p className="mt-0.5 text-[11px] font-semibold text-[var(--mg-text-muted)]">
                Caja compartida · QR separado · Caja chica aparte
              </p>
              {activeCashSession.shift_label && activeCashSession.shift_start && activeCashSession.shift_end ? (
                <p className="mt-1 flex items-center gap-1 text-[11px] font-bold text-[var(--mg-text-secondary)]">
                  <AppIcon name="reloj" size={12} />
                  {activeCashSession.shift_label} · {formatShiftRange({ start: activeCashSession.shift_start, end: activeCashSession.shift_end })}
                </p>
              ) : null}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-t border-[var(--mg-separator)] pt-4">
            <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
              <div>
                <p className="text-[9px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">Efectivo esperado</p>
                <p className="text-2xl font-black tabular-nums text-[var(--mg-brand-text)]">{formatBs(movements.expectedCash)}</p>
              </div>
              <div>
                <p className="text-[9px] font-black uppercase tracking-[0.12em] text-[var(--mg-gold-text)]">QR esperado</p>
                <p className="text-2xl font-black tabular-nums text-[var(--mg-gold-text)]">{formatBs(movements.qrSales)}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[var(--mg-brand)] px-4 text-xs font-black text-[var(--mg-brand-contrast)] shadow-sm transition-all hover:bg-[var(--mg-brand-hover)] active:scale-95"
            >
              <AppIcon name="cash" size={15} /> Cerrar caja / Arqueo
            </button>
          </div>
        </section>
      ) : (
        <section className="rounded-3xl border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] p-5">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--mg-gold)] text-white">
              <AppIcon name="caja" size={16} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-black text-[var(--mg-gold-text)]">
                {isWarehouse ? 'El arqueo se realiza en una sucursal de venta.' : 'No hay caja abierta en esta sucursal.'}
              </p>
              {!isWarehouse ? (
                <p className="mt-1 text-xs font-semibold leading-relaxed text-[var(--mg-text-secondary)]">
                  Al entrar un cajero en PC o dentro de su horario desde su celular, se registra su entrada y se abre caja automáticamente.
                </p>
              ) : null}
              {!isWarehouse ? (
                <button
                  type="button"
                  onClick={() => navigate('/equipo')}
                  className="mt-3 inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[var(--mg-gold)] px-3 text-[10px] font-black text-white"
                >
                  <AppIcon name="equipo" size={13} /> Ir a Equipo
                </button>
              ) : null}
            </div>
          </div>
        </section>
      )}

      <CashArqueoModal
        open={modalOpen && !!activeCashSession}
        onClose={() => setModalOpen(false)}
        businessId={businessId}
        userId={user?.uid}
        userName={sellerName || user?.displayName || user?.email}
        branch={activeBranch}
        isMainBranch={isMainBranch}
        cashSessionId={activeCashSession?.id || null}
        cashierId={activeCashSession?.cashier_id || null}
        localCashierId={activeCashSession?.local_cashier_id || null}
        cashierName={activeCashSession?.cashier_name || ''}
        sales={sales}
        expenses={expenses}
        periodStart={periodStart}
        onSaved={handleSaved}
      />
    </div>
  );
}
