import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useBranches } from '../context/BranchContext';
import { useTerminal } from '../context/TerminalContext';
import { AppIcon } from '../components/icons';
import { authenticateLocalCashier, getLocalCashiers, recordLocalCashierLogin, subscribeLocalCashiers } from '../services/localCashiers';
import { getCashSessions, openCashSession, subscribeCashSessions } from '../services/cashRegister';
import { formatBs } from '../utils/currency';

function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('es-BO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function Terminal() {
  const navigate = useNavigate();
  const { businessId, user, sellerName } = useAuth();
  const { branches, activeBranchId, selectBranch } = useBranches();
  const { terminalSession, desktopAllowed, activateTerminalSession, clearTerminalMode } = useTerminal();
  const [cashiers, setCashiers] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [openingCash, setOpeningCash] = useState('0');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!businessId) return undefined;
    return subscribeLocalCashiers(businessId, setCashiers);
  }, [businessId]);

  useEffect(() => {
    if (!businessId) return undefined;
    return subscribeCashSessions(businessId, setSessions);
  }, [businessId]);

  const activeSession = useMemo(() => {
    if (terminalSession?.cashSessionId) {
      return sessions.find((s) => s.id === terminalSession.cashSessionId) || null;
    }
    return null;
  }, [sessions, terminalSession]);

  const activeCashiers = useMemo(() => cashiers.filter((c) => c.active), [cashiers]);
  const branch = branches.find((b) => b.id === (terminalSession?.branchId || activeBranchId)) || null;

  async function handleLogin(e) {
    e.preventDefault();
    if (loading) return;
    setError('');
    if (!desktopAllowed) {
      setError('El modo cajero solo está disponible en PC o computadora.');
      return;
    }
    if (!username.trim() || !password) {
      setError('Ingresa tu usuario y contraseña.');
      return;
    }
    const branchId = activeBranchId || branches[0]?.id;
    if (!branchId) {
      setError('No hay una sucursal disponible para abrir la caja.');
      return;
    }
    const amount = Number(String(openingCash).replace(',', '.'));
    if (!Number.isFinite(amount) || amount < 0) {
      setError('El fondo inicial debe ser un monto válido.');
      return;
    }
    setLoading(true);
    try {
      const cashier = await authenticateLocalCashier(businessId, username.trim(), password);
      await recordLocalCashierLogin(businessId, cashier.id).catch(() => {});

      const existingOpen = sessions.find((s) => s.branch_id === branchId && s.status === 'open' && s.local_cashier_id === cashier.id);
      let session = existingOpen;
      if (!session) {
        const branchHasOpen = sessions.find((s) => s.branch_id === branchId && s.status === 'open');
        if (branchHasOpen) {
          throw new Error(`Ya hay una caja abierta en esta sucursal (${branchHasOpen.cashier_name || 'otro cajero'}). Debe cerrarse antes.`);
        }
        session = await openCashSession(businessId, user?.uid, sellerName || user?.displayName || user?.email, {
          branchId,
          localCashierId: cashier.id,
          cashierName: cashier.displayName || cashier.username,
          openingCash: amount,
          checkInAt: new Date().toISOString(),
        });
      }

      activateTerminalSession({
        businessId,
        branchId,
        cashierId: cashier.id,
        cashierName: cashier.displayName || cashier.username,
        username: cashier.username,
        cashSessionId: session.id,
        checkInAt: session.check_in_at || session.opened_at || new Date().toISOString(),
        openedAt: session.opened_at,
      });
      setPassword('');
      setError('');
    } catch (err) {
      setError(err?.message || 'No se pudo iniciar la sesión del cajero.');
    } finally {
      setLoading(false);
    }
  }

  function handleExitTerminalMode() {
    clearTerminalMode();
    setUsername('');
    setPassword('');
    setError('');
  }

  if (!desktopAllowed) {
    return (
      <div className="mx-auto max-w-xl p-4 sm:p-6">
        <div className="rounded-3xl border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] p-6 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--mg-gold)] text-white"><AppIcon name="seguro" size={24} /></span>
          <h1 className="mt-4 text-xl font-black text-[var(--mg-text-primary)]">Modo cajero solo en PC</h1>
          <p className="mt-2 text-sm font-semibold text-[var(--mg-text-secondary)]">
            Los cajeros solo pueden ingresar desde una computadora. El dueño puede usar la app desde celular, tablet o PC.
          </p>
          <button type="button" onClick={() => navigate('/equipo')} className="mt-4 min-h-[44px] rounded-xl bg-[var(--mg-brand)] px-4 text-sm font-black text-[var(--mg-brand-contrast)]">Volver a Equipo</button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6 pb-28">
      <section className="overflow-hidden rounded-[28px] border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] shadow-[var(--mg-shadow-sm)]">
        <div className="border-b border-[var(--mg-separator)] bg-[linear-gradient(135deg,var(--mg-brand)_0%,var(--mg-brand-hover)_100%)] px-5 py-5 text-[var(--mg-brand-contrast)] sm:px-6">
          <p className="text-[10px] font-black uppercase tracking-[0.16em] text-white/75">Terminal de caja</p>
          <h1 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">Modo Cajero en PC</h1>
          <p className="mt-1 text-sm font-semibold text-white/80">
            Ingreso local con usuario y contraseña. Entrada al iniciar sesión, salida al realizar el arqueo.
          </p>
        </div>

        <div className="p-4 sm:p-6">
          {terminalSession ? (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="rounded-2xl border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] p-5">
                <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--mg-success)] text-white"><AppIcon name="check" size={20} /></span>
                  <div className="min-w-0">
                    <p className="text-xs font-black uppercase tracking-wider text-[var(--mg-success-text)]">Cajero activo</p>
                    <h2 className="mt-1 text-xl font-black text-[var(--mg-text-primary)]">{terminalSession.cashierName}</h2>
                    <p className="mt-1 text-xs font-semibold text-[var(--mg-text-secondary)]">
                      Usuario: {terminalSession.username} · Entrada: {formatDateTime(terminalSession.checkInAt)}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-[var(--mg-text-muted)]">
                      Sucursal: {branch?.name || '—'} · Fondo: {formatBs(activeSession?.opening_cash ?? 0)}
                    </p>
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap gap-2">
                  <button type="button" onClick={() => navigate('/ventas')} className="min-h-[44px] rounded-xl bg-[var(--mg-brand)] px-4 text-sm font-black text-[var(--mg-brand-contrast)]">Ir a Ventas</button>
                  <button type="button" onClick={() => navigate('/equipo/arqueo')} className="min-h-[44px] rounded-xl bg-[var(--mg-gold)] px-4 text-sm font-black text-white">Cerrar caja / Arqueo</button>
                  <button type="button" onClick={handleExitTerminalMode} className="min-h-[44px] rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-4 text-sm font-black text-[var(--mg-text-secondary)]">Salir de pantalla</button>
                </div>
                <p className="mt-3 text-[11px] font-semibold text-[var(--mg-text-muted)]">
                  La salida se registra cuando se realiza el arqueo y cierre de caja. "Salir de pantalla" solo oculta este modo en esta PC; la caja sigue abierta hasta el arqueo.
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-4">
                <p className="text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Estado</p>
                <div className="mt-3 space-y-2 text-xs">
                  <div className="flex justify-between gap-3"><span className="text-[var(--mg-text-muted)]">Sesión</span><span className="font-bold text-[var(--mg-success-text)]">{activeSession ? 'Caja abierta' : 'Activa localmente'}</span></div>
                  <div className="flex justify-between gap-3"><span className="text-[var(--mg-text-muted)]">Apertura</span><span className="font-bold text-[var(--mg-text-secondary)]">{formatDateTime(activeSession?.opened_at || terminalSession.openedAt)}</span></div>
                  <div className="flex justify-between gap-3"><span className="text-[var(--mg-text-muted)]">Cajero</span><span className="font-bold text-[var(--mg-text-secondary)]">{terminalSession.cashierName}</span></div>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
              <form onSubmit={handleLogin} className="space-y-4 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-5">
                <div>
                  <h2 className="text-lg font-black text-[var(--mg-text-primary)]">Entrar como cajero</h2>
                  <p className="mt-1 text-xs font-semibold text-[var(--mg-text-muted)]">Usa el usuario y contraseña creados por el dueño.</p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Usuario</span>
                    <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" className="mg-input min-h-[44px] !rounded-xl text-sm font-bold" placeholder="ej. cajero1" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Contraseña</span>
                    <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" className="mg-input min-h-[44px] !rounded-xl text-sm font-bold" placeholder="Tu contraseña" />
                  </label>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Sucursal</span>
                    <select value={activeBranchId || ''} onChange={(e) => selectBranch(e.target.value)} className="mg-input min-h-[44px] !rounded-xl text-sm font-bold">
                      {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Fondo inicial (Bs)</span>
                    <input type="number" min="0" step="0.01" value={openingCash} onChange={(e) => setOpeningCash(e.target.value)} className="mg-input min-h-[44px] !rounded-xl text-sm font-black tabular-nums" />
                  </label>
                </div>

                {error ? <p role="alert" className="rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-3 py-2 text-xs font-bold text-[var(--mg-danger)]">{error}</p> : null}

                <button type="submit" disabled={loading || activeCashiers.length === 0} className="min-h-[46px] w-full rounded-xl bg-[var(--mg-brand)] px-4 text-sm font-black text-[var(--mg-brand-contrast)] disabled:opacity-50">
                  {loading ? 'Entrando…' : 'Entrar y registrar entrada'}
                </button>
                {activeCashiers.length === 0 ? (
                  <p className="text-[11px] font-semibold text-[var(--mg-gold-text)]">No hay cajeros locales activos. Crea uno en Equipo.</p>
                ) : null}
              </form>

              <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4">
                <p className="text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Cajeros disponibles</p>
                <div className="mt-3 space-y-2">
                  {activeCashiers.length === 0 ? (
                    <p className="text-xs font-semibold text-[var(--mg-text-muted)]">Crea cajeros desde Equipo.</p>
                  ) : activeCashiers.map((c) => (
                    <div key={c.id} className="rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-3 py-2">
                      <p className="text-xs font-black text-[var(--mg-text-primary)]">{c.displayName}</p>
                      <p className="text-[10px] font-semibold text-[var(--mg-text-muted)]">@{c.username}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
