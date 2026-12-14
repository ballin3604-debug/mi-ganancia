import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useBusiness } from '../context/BusinessContext';
import { useBranches } from '../context/BranchContext';
import { useTerminal } from '../context/TerminalContext';
import { AppIcon } from '../components/icons';
import PasswordInput from '../components/PasswordInput';
import {
  authenticateLocalCashierById,
  getLocalCashiers,
  recordLocalCashierLogin,
  subscribeLocalCashiers,
} from '../services/localCashiers';
import { getCashSessions, openCashSession, subscribeCashSessions } from '../services/cashRegister';
import {
  DEFAULT_TERMINAL_OPENING_CASH,
  getOrCreateTerminalDeviceId,
  isRegisteredTerminalDeviceAuthorized,
  verifyOwnerAccessPassword,
} from '../services/terminalSession';
import { formatBs } from '../utils/currency';
import { noRememberPasswordProps } from '../utils/noRememberPassword';

const AVATAR_TONES = [
  'bg-[#cddbd3] text-[#174033]',
  'bg-[#e2dad1] text-[#453a2f]',
  'bg-[#d5ded9] text-[#273d34]',
];

function firstWord(name) {
  const cleaned = String(name || '').trim();
  return cleaned ? cleaned.split(' ')[0] : 'Cajero';
}

function ProfileAvatar({ name, index }) {
  const tone = AVATAR_TONES[index % AVATAR_TONES.length];
  return (
    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-black ${tone}`}>
      {firstWord(name).charAt(0).toUpperCase()}
    </span>
  );
}

export default function Terminal() {
  const navigate = useNavigate();
  const { businessId, user, sellerName, accountRole, role, admin, isLocalCashier } = useAuth();
  const isAccountOwner = !isLocalCashier && ((accountRole ? accountRole === 'owner' : role !== 'cashier') || !!admin);
  const { business, settings } = useBusiness();
  const { branches, activeBranchId, selectBranch, loading: branchesLoading } = useBranches();
  const {
    desktopAllowed,
    isDeviceAuthorizedFor,
    isOwnerUnlockedFor,
    activateTerminalSession,
    unauthorizeDevice,
    unlockOwnerMode,
    lockToTerminalMode,
  } = useTerminal();

  const [cashiers, setCashiers] = useState([]);
  const [cashSessions, setCashSessions] = useState([]);
  const [selectedCashierId, setSelectedCashierId] = useState(null);
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [logoError, setLogoError] = useState(false);

  const [ownerModalAction, setOwnerModalAction] = useState(null);
  const [ownerTargetPath, setOwnerTargetPath] = useState('/');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [showOwnerPassword, setShowOwnerPassword] = useState(false);
  const [ownerError, setOwnerError] = useState('');
  const [ownerChecking, setOwnerChecking] = useState(false);

  useEffect(() => {
    if (businessId && isDeviceAuthorizedFor?.(businessId) && isOwnerUnlockedFor?.(businessId)) {
      lockToTerminalMode?.();
    }
    return () => {
      setPassword('');
      setOwnerPassword('');
    };
  }, []);

  useEffect(() => {
    if (!businessId) return undefined;
    let alive = true;
    const unsubCashiers = subscribeLocalCashiers(businessId, (rows) => {
      if (alive) setCashiers(rows);
    });
    if (typeof getLocalCashiers === 'function') {
      getLocalCashiers(businessId, { fresh: true })
        .then((rows) => { if (alive && Array.isArray(rows)) setCashiers(rows); })
        .catch(() => {});
    }
    const unsubSessions = typeof subscribeCashSessions === 'function'
      ? subscribeCashSessions(businessId, (rows) => {
        if (alive) setCashSessions(Array.isArray(rows) ? rows : []);
      })
      : () => {};
    getCashSessions(businessId, { fresh: true })
      .then((rows) => { if (alive && Array.isArray(rows)) setCashSessions(rows); })
      .catch(() => {});
    return () => {
      alive = false;
      unsubCashiers();
      unsubSessions();
    };
  }, [businessId]);

  const activeCashiers = useMemo(() => cashiers.filter((c) => c.active), [cashiers]);

  useEffect(() => {
    if (activeCashiers.length === 0) {
      setSelectedCashierId(null);
      return;
    }
    setSelectedCashierId((prev) => {
      if (prev === '') return '';
      if (prev && activeCashiers.some((c) => c.id === prev)) return prev;
      return activeCashiers[0].id;
    });
  }, [activeCashiers]);

  const selectedCashier = useMemo(
    () => activeCashiers.find((c) => c.id === selectedCashierId) || null,
    [activeCashiers, selectedCashierId]
  );

  const availableBranchesForCashier = useMemo(() => {
    const nonWarehouse = branches.filter((b) => b.type !== 'almacen');
    const pool = nonWarehouse.length > 0 ? nonWarehouse : branches;
    if (!selectedCashier?.branchIds?.length) return pool;
    const assigned = pool.filter((b) => selectedCashier.branchIds.includes(b.id));
    return assigned.length > 0 ? assigned : pool;
  }, [branches, selectedCashier]);

  useEffect(() => {
    if (availableBranchesForCashier.length === 0) {
      setSelectedBranchId('');
      return;
    }
    if (selectedCashier?.branchIds?.length) {
      setSelectedBranchId(availableBranchesForCashier[0].id);
      return;
    }
    const preferred = availableBranchesForCashier.find((b) => b.id === activeBranchId)?.id;
    setSelectedBranchId(preferred || availableBranchesForCashier[0].id);
  }, [availableBranchesForCashier, selectedCashier, activeBranchId]);

  const sectorCfg = settings?.sector_config || settings?.sectorConfig || {};
  const ownerPinConfig = sectorCfg?.terminalOwnerPin;
  const deviceAuthorized = !!(
    isDeviceAuthorizedFor(businessId)
    || isRegisteredTerminalDeviceAuthorized(sectorCfg, businessId, getOrCreateTerminalDeviceId())
  );
  const businessName = business?.name || settings?.legalName || settings?.legal_name || 'Mi Negocio';
  const rawOpening = Number(sectorCfg?.terminalOpeningCash);
  const terminalOpeningCash = Number.isFinite(rawOpening) && rawOpening >= 0
    ? rawOpening
    : DEFAULT_TERMINAL_OPENING_CASH;

  const openSessionsByCashierId = useMemo(() => {
    const map = new Map();
    for (const session of cashSessions) {
      if (session?.status === 'open' && session.local_cashier_id) {
        map.set(session.local_cashier_id, session);
      }
    }
    return map;
  }, [cashSessions]);

  const effectiveTargetBranchId = selectedBranchId || availableBranchesForCashier[0]?.id || activeBranchId || branches[0]?.id || '';
  const openSessionInTargetBranch = useMemo(
    () => cashSessions.find((session) => session?.status === 'open' && session.branch_id === effectiveTargetBranchId) || null,
    [cashSessions, effectiveTargetBranchId]
  );
  const isSelectedOwnerProfile = !!(selectedCashier?.isOwner && isAccountOwner);
  const selectedCashierHasOpenSession = !!(
    !isSelectedOwnerProfile
    && selectedCashier
    && openSessionInTargetBranch
    && openSessionInTargetBranch.local_cashier_id === selectedCashier.id
  );
  const otherCashierOpenSession = !!(
    !isSelectedOwnerProfile
    && selectedCashier
    && openSessionInTargetBranch
    && openSessionInTargetBranch.local_cashier_id !== selectedCashier.id
  )
    ? openSessionInTargetBranch
    : null;

  function handleSelectCashier(cashierId) {
    setSelectedCashierId(cashierId);
    setPassword('');
    setShowPassword(false);
    setError('');
  }

  function handleBackToList() {
    setSelectedCashierId('');
    setPassword('');
    setShowPassword(false);
    setError('');
  }

  async function handleLogin(e) {
    e.preventDefault();
    if (loading || !selectedCashier) return;
    setError('');
    if (!desktopAllowed) {
      setError('El modo cajero solo está disponible en computadora.');
      return;
    }
    if (!password) {
      setError('Ingresa tu contraseña para continuar.');
      return;
    }
    const isOwnerProfile = !!(selectedCashier.isOwner && isAccountOwner);
    const targetBranchId = selectedBranchId || availableBranchesForCashier[0]?.id || activeBranchId || branches[0]?.id;
    if (!isOwnerProfile && !targetBranchId) {
      setError('No hay una sucursal disponible para abrir la caja.');
      return;
    }

    setLoading(true);
    try {
      const cashier = await authenticateLocalCashierById(businessId, selectedCashier.id, password);
      await recordLocalCashierLogin(businessId, cashier.id).catch(() => {});

      if (cashier.isOwner && isAccountOwner) {
        if (selectBranch && targetBranchId) selectBranch(targetBranchId);
        unlockOwnerMode?.(businessId);
        setPassword('');
        navigate('/', { replace: true });
        return;
      }

      const freshSessions = await getCashSessions(businessId, { fresh: true });
      const existingOpen = freshSessions.find(
        (s) => s.branch_id === targetBranchId && s.status === 'open' && s.local_cashier_id === cashier.id
      );
      let session = existingOpen;
      if (!session) {
        const branchHasOpen = freshSessions.find(
          (s) => s.branch_id === targetBranchId && s.status === 'open'
        );
        if (branchHasOpen) {
          throw new Error(`Ya hay una caja abierta en esta sucursal (${branchHasOpen.cashier_name || 'otro cajero'}). Debe cerrarse antes.`);
        }
        session = await openCashSession(businessId, user?.uid, sellerName || user?.displayName || user?.email, {
          branchId: targetBranchId,
          localCashierId: cashier.id,
          cashierName: cashier.displayName || cashier.username,
          openingCash: terminalOpeningCash,
          checkInAt: new Date().toISOString(),
        });
      }

      if (selectBranch) selectBranch(targetBranchId);
      activateTerminalSession({
        businessId,
        branchId: targetBranchId,
        branchIds: cashier.branchIds || null,
        cashierId: cashier.id,
        cashierName: cashier.displayName || cashier.username,
        roleLabel: cashier.roleLabel || '',
        username: cashier.username,
        cashSessionId: session.id,
        openingCash: Number(session.opening_cash ?? terminalOpeningCash),
        checkInAt: session.check_in_at || session.opened_at || new Date().toISOString(),
        openedAt: session.opened_at,
      });
      setPassword('');
      navigate('/ventas', { replace: true });
    } catch (err) {
      setError(err?.message || 'Contraseña incorrecta.');
    } finally {
      setLoading(false);
    }
  }

  function openOwnerPasswordModal(targetPath = '/') {
    if (!isAccountOwner) return;
    setOwnerModalAction('enterOwner');
    setOwnerTargetPath(targetPath);
    setOwnerPassword('');
    setShowOwnerPassword(false);
    setOwnerError('');
  }

  function handleGoToOwner(targetPath = '/') {
    if (!isAccountOwner) return;
    if (deviceAuthorized) {
      openOwnerPasswordModal(targetPath);
      return;
    }
    navigate(targetPath, { replace: true });
  }

  async function handleOwnerPasswordSubmit(e) {
    e.preventDefault();
    if (ownerChecking || !isAccountOwner) return;
    setOwnerError('');
    setOwnerChecking(true);
    try {
      const ok = await verifyOwnerAccessPassword(ownerPassword, ownerPinConfig);
      if (!ok) {
        setOwnerError('Contraseña incorrecta.');
        return;
      }
      const target = ownerTargetPath || '/';
      setOwnerModalAction(null);
      setOwnerPassword('');
      unlockOwnerMode?.(businessId);
      navigate(target, { replace: true });
    } catch {
      setOwnerError('No se pudo verificar la contraseña.');
    } finally {
      setOwnerChecking(false);
    }
  }

  if (!desktopAllowed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f3f6f4] p-4 sm:p-6">
        <div className="w-full max-w-md rounded-3xl border border-[var(--mg-gold-border)] bg-white p-6 text-center shadow-lg">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--mg-gold)] text-white">
            <AppIcon name="seguro" size={24} />
          </span>
          <h1 className="mt-4 text-xl font-black text-[#12261e]">Acceso de cajeros solo en PC</h1>
          <p className="mt-2 text-sm font-semibold text-[#5a6b63]">
            Los cajeros solo operan en la computadora autorizada del negocio. El dueño puede usar la app desde celular o PC.
          </p>
          <button
            type="button"
            onClick={() => navigate('/', { replace: true })}
            className="mt-5 min-h-[46px] w-full rounded-full bg-[#113f32] px-5 text-sm font-bold text-white"
          >
            Ir al inicio
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f3f6f4] text-[#12261e] flex flex-col items-center justify-center px-4 py-6 sm:px-8">
      <div className="w-full max-w-[920px] overflow-hidden rounded-[24px] border border-[#dbe4de] bg-white shadow-[0_24px_65px_rgba(17,63,50,0.10)]">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e6ece8] bg-white px-5 py-4 sm:px-7">
          <div className="flex items-center gap-2.5">
            {!logoError ? (
              <img
                src="/logo-horizontal.png"
                alt="Mi Ganancia"
                onError={() => setLogoError(true)}
                className="h-7 w-auto object-contain object-left"
              />
            ) : (
              <span className="text-base font-extrabold tracking-tight text-[#113f32]">Mi Ganancia</span>
            )}
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d6e4dc] bg-[#eef5f0] px-3 py-1 text-xs font-semibold text-[#184c3d]">
            <span className="h-2 w-2 rounded-full bg-[#1b7a58]" aria-hidden="true" />
            Negocio: {businessName} ({deviceAuthorized ? 'Autorizado' : 'PC vinculada'})
          </span>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-[340px_minmax(0,1fr)] min-h-[450px]">
          <section
            aria-label="Lista de cajeros"
            className="border-b md:border-b-0 md:border-r border-[#e6ece8] bg-[#f5f8f6] p-5 sm:p-7 flex flex-col"
          >
            <h1 className="text-xl sm:text-[23px] font-black tracking-tight text-[#12261e]">
              Acceso de Cajeros
            </h1>

            {activeCashiers.length === 0 ? (
              <div className="mt-6 rounded-2xl border border-dashed border-[#cdd8d1] bg-white/80 p-5 text-center">
                <p className="text-sm font-bold text-[#1f352c]">No hay cajeros activos</p>
                <p className="mt-1 text-xs font-medium text-[#66776f]">
                  Crea al menos un cajero local en Equipo para habilitar esta pantalla.
                </p>
              </div>
            ) : (
              <div className="mt-5 space-y-2.5">
                {activeCashiers.map((cashier, idx) => {
                  const selected = selectedCashier?.id === cashier.id;
                  const subtitle = cashier.roleLabel ? ` (${cashier.roleLabel})` : '';
                  const hasOpen = openSessionsByCashierId.has(cashier.id);
                  return (
                    <button
                      key={cashier.id}
                      type="button"
                      onClick={() => handleSelectCashier(cashier.id)}
                      aria-pressed={selected}
                      className={`flex w-full items-center gap-3.5 rounded-2xl border px-3.5 py-3 text-left transition ${
                        selected
                          ? 'border-[#184839] bg-[#dcebe2] text-[#0e3026] shadow-[0_2px_10px_rgba(17,63,50,0.08)]'
                          : 'border-transparent bg-transparent text-[#243830] hover:bg-[#e9f0ec]'
                      }`}
                    >
                      <ProfileAvatar name={cashier.displayName} index={idx} />
                      <span className="min-w-0 flex-1 truncate text-[15px] font-bold">
                        {cashier.displayName}{!cashier.isOwner ? subtitle : ''}
                      </span>
                      {cashier.isOwner ? (
                        <span className="shrink-0 rounded-full border border-[#d6b267]/50 bg-[#fdf3dc] px-2 py-0.5 text-[10px] font-black text-[#8a5a00]">
                          Dueño
                        </span>
                      ) : null}
                      {hasOpen ? (
                        <span className="shrink-0 rounded-full border border-[#1b7a58]/30 bg-[#e2f3ea] px-2 py-0.5 text-[10px] font-black text-[#125a41]">
                          En caja
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}

            {deviceAuthorized && isAccountOwner ? (
              <div className="mt-5 border-t border-[#dde7e1] pt-4">
                <p className="mb-2 text-[10px] font-black uppercase tracking-[0.14em] text-[#5e7369]">
                  Administración del negocio
                </p>
                <button
                  type="button"
                  onClick={() => handleGoToOwner('/')}
                  className="flex w-full items-center gap-3.5 rounded-2xl border border-[#d4e0d9] bg-white px-3.5 py-3 text-left transition hover:border-[#184839] hover:bg-[#eef5f0]"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#113f32] text-white">
                    <AppIcon name="seguro" size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-bold text-[#0e3026]">Panel del dueño</span>
                    <span className="block truncate text-[11px] font-semibold text-[#5f7268]">Administrar con contraseña de dueño</span>
                  </span>
                </button>
              </div>
            ) : null}
          </section>

          <section className="flex flex-col justify-center bg-white p-6 sm:p-10">
            {activeCashiers.length === 0 ? (
              <div className="mx-auto max-w-sm text-center">
                <p className="text-lg font-extrabold text-[#142a21]">Configura tus perfiles de cajero</p>
                <p className="mt-2 text-sm text-[#61736b]">
                  Antes de operar en modo cajero debes crear al menos un perfil activo en Equipo.
                </p>
                {isAccountOwner ? (
                  <button
                    type="button"
                    onClick={() => handleGoToOwner('/equipo')}
                    className="mt-5 min-h-[48px] w-full rounded-full bg-[#113f32] px-5 text-sm font-bold text-white transition hover:bg-[#0c352a]"
                  >
                    Ir a Equipo para crear cajeros
                  </button>
                ) : null}
              </div>
            ) : !selectedCashier ? (
              <div className="mx-auto max-w-sm text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#eef5f0] text-[#175542]">
                  <AppIcon name="equipo" size={22} />
                </span>
                <h2 className="mt-4 text-lg font-extrabold text-[#142a21]">Selecciona tu perfil de cajero</h2>
                <p className="mt-1.5 text-sm text-[#62746c]">
                  Haz clic sobre tu nombre en Acceso de Cajeros para ingresar tu contraseña y abrir caja con {formatBs(terminalOpeningCash)}.
                </p>
              </div>
            ) : (
              <form onSubmit={handleLogin} autoComplete="off" className="mx-auto w-full max-w-[400px] space-y-4">
                <h2 className="text-[19px] font-bold leading-snug text-[#162821]">
                  Hola, {firstWord(selectedCashier.displayName)}, ingresa tu contraseña para acceder:
                </h2>

                {availableBranchesForCashier.length > 1 && !(selectedCashier.branchIds?.length === 1) ? (
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold text-[#5a6c64]">Sucursal</span>
                    <select
                      value={selectedBranchId}
                      onChange={(e) => setSelectedBranchId(e.target.value)}
                      className="w-full rounded-xl border border-[#cfd9d3] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#162821] focus:border-[#113f32] focus:outline-none"
                    >
                      {availableBranchesForCashier.map((b) => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                      ))}
                    </select>
                  </label>
                ) : null}

                <PasswordInput
                  visible={showPassword}
                  onVisibleChange={setShowPassword}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Contraseña"
                  {...noRememberPasswordProps('terminal-cashier-entry')}
                  autoFocus
                  className="h-[52px] w-full rounded-xl border border-[#c8d3cc] bg-white pl-4 pr-12 text-[15px] font-medium text-[#14261f] placeholder:text-[#8fa097] focus:border-[#113f32] focus:outline-none focus:ring-2 focus:ring-[#113f32]/15"
                  buttonClassName="absolute right-3 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg border-0 bg-transparent text-[#6a7d74] hover:bg-[#f0f5f2] hover:text-[#113f32]"
                  iconSize={19}
                />

                {isSelectedOwnerProfile ? (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-[#587065]">
                    <AppIcon name="seguro" size={14} color="#17664f" />
                    Acceso completo de dueño (productos, inventario, reportes y ventas). La caja activa no se interrumpe.
                  </p>
                ) : otherCashierOpenSession ? (
                  <div className="rounded-xl border border-[#e7c589] bg-[#fff8eb] px-3.5 py-2.5 text-xs font-semibold text-[#7a4b00]">
                    <p className="font-bold">
                      Caja abierta por {otherCashierOpenSession.cashier_name || 'otro cajero'}.
                    </p>
                    <p className="mt-0.5 text-[11px]">
                      Debe cerrar su caja antes de iniciar otro turno en esta sucursal.
                    </p>
                  </div>
                ) : (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-[#587065]">
                    <AppIcon name="caja" size={14} color="#17664f" />
                    {selectedCashierHasOpenSession
                      ? 'Tienes una caja abierta en esta sucursal. Ingresa tu contraseña para continuar tu turno.'
                      : `Al ingresar se registra tu entrada y entras a Ventas con caja de ${formatBs(terminalOpeningCash)}. Tu salida se registra al cerrar caja.`}
                  </p>
                )}

                {error ? (
                  <p role="alert" className="rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-3.5 py-2.5 text-xs font-bold text-[var(--mg-danger)]">
                    {error}
                  </p>
                ) : null}

                <div className="space-y-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={loading || branchesLoading}
                    className="flex min-h-[50px] w-full items-center justify-center rounded-full bg-[#113f32] px-5 text-[15px] font-bold text-white transition hover:bg-[#0c352a] active:scale-[0.99] disabled:opacity-60"
                  >
                    {loading ? 'Ingresando…' : branchesLoading ? 'Cargando sucursales…' : 'Ingresar al sistema'}
                  </button>
                  <button
                    type="button"
                    onClick={handleBackToList}
                    disabled={loading}
                    className="flex min-h-[46px] w-full items-center justify-center rounded-full border border-[#a5b5ac] bg-white px-5 text-sm font-semibold text-[#1a342a] transition hover:bg-[#f5f8f6] active:scale-[0.99]"
                  >
                    ¿No eres tú? Volver a la lista
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      </div>

      {isAccountOwner ? (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-4 text-xs font-semibold text-[#5f7268]">
          {deviceAuthorized ? (
            <button
              type="button"
              onClick={() => handleGoToOwner('/')}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 hover:bg-white hover:text-[#113f32] transition"
            >
              <AppIcon name="seguro" size={13} />
              Entrar como dueño
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleGoToOwner('/equipo')}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 hover:bg-white hover:text-[#113f32] transition"
            >
              <AppIcon name="volver" size={13} />
              Volver a Equipo
            </button>
          )}
        </div>
      ) : null}

      {ownerModalAction && isAccountOwner ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="dialog" aria-modal="true" aria-label="Contraseña de dueño">
          <form onSubmit={handleOwnerPasswordSubmit} autoComplete="off" className="w-full max-w-sm rounded-2xl border border-[#dbe4de] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-[#12261e]">
                  Entrar como dueño
                </h3>
                <p className="mt-1 text-xs text-[#60726a]">
                  Ingresa tu contraseña para entrar al panel como dueño.
                </p>
              </div>
              <button
                type="button"
                onClick={() => { setOwnerPassword(''); setOwnerModalAction(null); }}
                className="rounded-lg p-1 text-[#6b7d75] hover:bg-[#f2f6f4]"
                aria-label="Cerrar"
              >
                ✕
              </button>
            </div>

            <PasswordInput
              visible={showOwnerPassword}
              onVisibleChange={setShowOwnerPassword}
              value={ownerPassword}
              onChange={(e) => setOwnerPassword(e.target.value)}
              placeholder="Contraseña de dueño"
              {...noRememberPasswordProps('terminal-owner-entry')}
              autoFocus
              className="h-11 w-full rounded-xl border border-[#c8d3cc] bg-white pl-3.5 text-sm font-bold text-[#14261f] focus:border-[#113f32] focus:outline-none"
              buttonClassName="absolute right-2 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg border-0 bg-transparent text-[#6a7d74] hover:bg-[#f0f5f2] hover:text-[#113f32]"
              iconSize={17}
            />

            {ownerError ? (
              <p role="alert" className="text-xs font-bold text-[var(--mg-danger)]">{ownerError}</p>
            ) : null}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => { setOwnerPassword(''); setOwnerModalAction(null); }}
                className="min-h-[42px] flex-1 rounded-xl border border-[#cfd9d3] bg-white text-xs font-bold text-[#2b3f36]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={ownerChecking}
                className="min-h-[42px] flex-1 rounded-xl bg-[#113f32] text-xs font-bold text-white disabled:opacity-50"
              >
                {ownerChecking ? 'Verificando…' : 'Entrar como dueño'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
