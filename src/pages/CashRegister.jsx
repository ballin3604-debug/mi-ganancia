import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useBranches } from '../context/BranchContext';
import { useTerminal } from '../context/TerminalContext';
import { getAllExpenses, subscribeToExpenses } from '../services/expenses';
import { getSales, subscribeToSales } from '../services/sales';
import {
  getCashSessions,
  subscribeCashSessions,
} from '../services/cashRegister';
import { AppIcon } from '../components/icons';
import { BranchSelect } from '../components/BranchSelect';
import CashArqueoModal from '../components/CashArqueoModal';
import { formatBs } from '../utils/currency';

function toDate(value) {
  if (!value) return null;
  const date = value?.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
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
    <div className="mx-auto max-w-6xl space-y-4 px-4 pb-28 pt-4 lg:pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-[0.15em] text-[var(--mg-accent-text)]">Control de caja</p>
          <h1 className="text-xl font-black tracking-tight text-[var(--mg-text-primary)]">Arqueo de caja</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {branches.length > 1 ? (
            <BranchSelect
              branches={branches}
              value={activeBranchId || ''}
              onChange={selectBranch}
              label="Sucursal"
            />
          ) : null}
          <button
            type="button"
            onClick={() => navigate('/equipo/arqueo/historial')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3.5 text-xs font-black text-[var(--mg-text-secondary)] shadow-xs transition-colors hover:border-[var(--mg-brand-border)] hover:text-[var(--mg-brand-text)]"
          >
            <AppIcon name="historial" size={14} /> Historial de arqueo
          </button>
        </div>
      </div>

      {flash ? (
        <div role="status" className="flex items-start gap-2.5 rounded-2xl border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-4 py-3 text-[var(--mg-success-text)]">
          <AppIcon name="check" size={17} />
          <p className="text-xs font-black">{flash}</p>
        </div>
      ) : null}

      {!loaded ? (
        <div className="mg-skeleton h-64 rounded-3xl" />
      ) : activeCashSession && !isWarehouse ? (
        <CashArqueoModal
          inline
          open
          businessId={businessId}
          userId={user?.uid}
          userName={sellerName || user?.displayName || user?.email}
          branch={activeBranch}
          isMainBranch={isMainBranch}
          cashSessionId={activeCashSession.id}
          cashierId={activeCashSession.cashier_id || null}
          localCashierId={activeCashSession.local_cashier_id || null}
          cashierName={activeCashSession.cashier_name || ''}
          sales={sales}
          expenses={expenses}
          periodStart={periodStart}
          onSaved={handleSaved}
        />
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
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => navigate('/equipo')}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[var(--mg-gold)] px-3 text-[10px] font-black text-white"
                  >
                    <AppIcon name="equipo" size={13} /> Ir a Equipo
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/equipo/arqueo/historial')}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--mg-gold-border)] bg-[var(--mg-bg-surface)] px-3 text-[10px] font-black text-[var(--mg-gold-text)]"
                  >
                    <AppIcon name="historial" size={13} /> Ver historial de arqueo
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
