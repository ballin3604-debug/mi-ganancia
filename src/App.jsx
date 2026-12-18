import { useState, useEffect, useCallback } from 'react';
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { useBusiness } from './context/BusinessContext';
import { useBranches } from './context/BranchContext';
import { useTerminal } from './context/TerminalContext';
import {
  getOrCreateTerminalDeviceId,
  isRegisteredTerminalDeviceAuthorized,
} from './services/terminalSession';
import { signOut } from './services/auth';
import MobileCashierBlockedScreen from './components/MobileCashierBlockedScreen';
import { getShiftStatus } from './utils/shifts';
import {
  DEFAULT_MOBILE_OPENING_CASH,
  ensureMobileCashierSession,
  getCashSessions,
  isSessionOwnedByActor,
  subscribeCashSessions,
} from './services/cashRegister';
import { capturePendingJoinCode, evaluateMobileCashierAccess } from './utils/mobileAccess';
import { isSupabaseConfigured, supabaseConfigError } from './services/supabaseClient';
import { startPrintAgentMonitor } from './services/printAgent';
import Layout from './components/Layout';
import Login from './pages/Login';
import Setup from './pages/Setup';
import Dashboard from './pages/Dashboard';
import Sales from './pages/Sales';
import CashRegister from './pages/CashRegister';
import CashHistory from './pages/CashHistory';
import CashierShifts from './pages/CashierShifts';
import Compras from './pages/Compras';
import Inventory from './pages/Inventory';
import Supplies from './pages/Supplies';
import Promotions from './pages/Promotions';
import Expenses from './pages/Expenses';
import Settings from './pages/Settings';
import AdminPanel from './pages/AdminPanel';
import MatrixReport from './pages/MatrixReport';
import ReceiptView from './pages/ReceiptView';
import PendingApproval from './pages/PendingApproval';
import Branches from './pages/Branches';
import Team from './pages/Team';
import Terminal from './pages/Terminal';
import Customers from './pages/Customers';
import Debts from './pages/Debts';
import VetPatients from './pages/VetPatients';
import VetReminders from './pages/VetReminders';
import DemoModules from './pages/DemoModules';
import { useDemoMode } from './context/DemoModeContext';
import LoadingSpinner from './components/LoadingSpinner';
import { AppIcon } from './components/icons';
import SplashScreen from './components/SplashScreen';
import Onboarding from './components/Onboarding';
import WelcomeScreen from './components/WelcomeScreen';
import Tutorial from './components/Tutorial';

const splashShown = { done: false };

// ── Helpers para localStorage ────────────────────────────────────────────
function lsGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function lsSet(key, value) {
  try { localStorage.setItem(key, value); } catch { }
}

// ── PWA update banner ────────────────────────────────────────────────────
function UpdateBanner() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    navigator.serviceWorker.ready.then((reg) => {
      if (reg.waiting) { setShow(true); return; }
      reg.addEventListener('updatefound', () => {
        const newSW = reg.installing;
        if (!newSW) return;
        newSW.addEventListener('statechange', () => {
          if (newSW.state === 'installed' && navigator.serviceWorker.controller) {
            setShow(true);
          }
        });
      });
    });

    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!refreshing) { refreshing = true; window.location.reload(); }
    });
  }, []);

  if (!show) return null;

  function handleUpdate() {
    navigator.serviceWorker.ready.then((reg) => {
      if (reg.waiting) reg.waiting.postMessage('SKIP_WAITING');
    });
  }

  return (
    <div className="fixed top-0 inset-x-0 z-50 flex justify-center px-4 pt-2">
      <div className="bg-[var(--mg-accent)] text-white rounded-2xl px-4 py-3 flex items-center gap-3 shadow-lg max-w-md w-full">
        <AppIcon name="sincronizar" size={20} color="#fff" className="shrink-0" />
        <p className="flex-1 text-sm font-semibold">Nueva versión disponible</p>
        <button
          onClick={handleUpdate}
          className="min-h-[36px] rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-[var(--mg-accent-deep)] active:scale-95"
        >
          Actualizar
        </button>
      </div>
    </div>
  );
}

export default function App() {
  // Sin .env: mostrar error controlado en vez de pantalla blanca.
  // Esto salta ANTES de cualquier llamada a Supabase.
  if (!isSupabaseConfigured) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 py-8 bg-[var(--mg-bg-base)]">
        <div className="w-full max-w-[480px] rounded-[20px] border border-[var(--mg-danger-border)] bg-[var(--mg-bg-surface)] p-6 text-center sm:p-8" style={{ boxShadow: 'var(--mg-shadow-lg)' }}>
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)]">
            <AppIcon name="alerta" size={26} color="var(--mg-danger)" />
          </div>
          <h1 className="text-xl font-extrabold tracking-tight text-[var(--mg-text-primary)]">
            Falta configuración
          </h1>
          <p className="mt-2 text-sm font-semibold leading-relaxed text-[var(--mg-danger)]">
            {supabaseConfigError || 'Falta VITE_SUPABASE_URL. Configura tu archivo .env para continuar.'}
          </p>
          <p className="mt-3 text-xs leading-relaxed text-[var(--mg-text-muted)]">
            Copia <code className="rounded border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-1 font-mono text-[var(--mg-text-secondary)]">.env.example</code> como{' '}
            <code className="rounded border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-1 font-mono text-[var(--mg-text-secondary)]">.env</code>, completa{' '}
            <code className="rounded border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-1 font-mono text-[var(--mg-text-secondary)]">VITE_SUPABASE_URL</code> y{' '}
            <code className="rounded border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-1 font-mono text-[var(--mg-text-secondary)]">VITE_SUPABASE_ANON_KEY</code> con los
            valores de Supabase (Project Settings → API) y reinicia la app.
          </p>
        </div>
      </div>
    );
  }

  const { user, loading, needsSetup, userStatus, admin, businessId, role, sellerName, isLocalCashier, memberShift, refreshSession } = useAuth();
  const { business, sectorConfig, refreshBusiness } = useBusiness();
  const { branches, activeBranch, loading: branchesLoading } = useBranches();
  const { desktopAllowed, isDeviceAuthorizedFor, isOwnerUnlockedFor, authorizeDevice } = useTerminal();
  const { demoMode } = useDemoMode();
  const thisDeviceId = desktopAllowed ? getOrCreateTerminalDeviceId() : null;
  const serverRecognizesAuthorizedPc = !!(
    desktopAllowed
    && businessId
    && isRegisteredTerminalDeviceAuthorized(sectorConfig, businessId, thisDeviceId)
  );
  const effectiveDeviceAuthorized = !!(
    desktopAllowed
    && businessId
    && (isDeviceAuthorizedFor(businessId) || serverRecognizesAuthorizedPc)
  );
  const ownerUnlockedOnTerminal = !!isOwnerUnlockedFor?.(businessId);
  const terminalGateActive = !!(effectiveDeviceAuthorized && !isLocalCashier && !ownerUnlockedOnTerminal);

  useEffect(() => {
    if (!desktopAllowed) return undefined;
    return startPrintAgentMonitor({ isDesktop: true });
  }, [desktopAllowed]);

  useEffect(() => {
    if (!desktopAllowed || !businessId || isDeviceAuthorizedFor(businessId)) return;
    if (serverRecognizesAuthorizedPc) {
      authorizeDevice?.(businessId);
    }
  }, [desktopAllowed, businessId, serverRecognizesAuthorizedPc, isDeviceAuthorizedFor, authorizeDevice]);
  const [cashSessions, setCashSessions] = useState([]);
  const [now, setNow] = useState(() => new Date());
  const [refreshingAccess, setRefreshingAccess] = useState(false);
  const navigate = useNavigate();
  const [showSplash, setShowSplash] = useState(!splashShown.done);

  // ── Estado de flujos: Onboarding sin login y Tutorial posterior ─────────
  // Si no hay login activo (!user), se muestra el Onboarding.
  // Al pulsar "Comenzar" o "Saltar", avanza a la pantalla de Login en esta pestaña.
  const [preloginDismissed, setPreloginDismissed] = useState(() => {
    try {
      if (capturePendingJoinCode()) return true;
      return sessionStorage.getItem('mg_prelogin_dismissed') === '1';
    } catch {
      return false;
    }
  });

  const showPreloginOnboarding = !user && !preloginDismissed;

  // Tutorial: después del setup inicial, una sola vez por usuario
  const [showTutorial, setShowTutorial] = useState(false);

  // Onboarding de bienvenida al negocio: una sola vez por usuario, después
  // de que el admin aprueba el acceso. Se marca el paso por la pantalla de
  // espera para no mostrárselo a quien ya era miembro activo.
  useEffect(() => {
    const syncTime = () => setNow(new Date());
    const timer = window.setInterval(syncTime, 30000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') syncTime();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const isMobileGoogleCashier = !!(
    user
    && businessId
    && !loading
    && !needsSetup
    && userStatus === 'active'
    && role === 'cashier'
    && !isLocalCashier
    && !admin
    && !terminalGateActive
  );

  useEffect(() => {
    if (!isMobileGoogleCashier) {
      setCashSessions([]);
      return undefined;
    }
    let alive = true;
    const unsub = subscribeCashSessions(businessId, (rows) => {
      if (alive) setCashSessions(Array.isArray(rows) ? rows : []);
    });
    getCashSessions(businessId, { fresh: true })
      .then((rows) => { if (alive) setCashSessions(Array.isArray(rows) ? rows : []); })
      .catch(() => {});
    return () => {
      alive = false;
      unsub();
    };
  }, [isMobileGoogleCashier, businessId]);

  const currentShiftStatus = memberShift ? getShiftStatus(memberShift, now) : null;
  const hasOpenMobileSession = isMobileGoogleCashier && cashSessions.some((session) => (
    session.status === 'open'
    && isSessionOwnedByActor(session, { userId: user?.uid, isLocalCashier: false })
  ));
  const currentMobileAccess = evaluateMobileCashierAccess({
    role,
    isLocalCashier,
    admin,
    mobileAccessMode: sectorConfig?.mobileCashierAccess,
    memberShift,
    isShiftActive: !!currentShiftStatus?.active,
    hasOpenSession: hasOpenMobileSession,
  });
  const targetMobileBranchId = activeBranch && activeBranch.type !== 'almacen'
    ? activeBranch.id
    : (branches.find((b) => b.type !== 'almacen')?.id || null);
  const shiftWindowKey = currentShiftStatus?.windowStart ? currentShiftStatus.windowStart.getTime() : 0;

  useEffect(() => {
    if (!isMobileGoogleCashier || branchesLoading || !targetMobileBranchId) return;
    if (!currentMobileAccess.allowed || !currentShiftStatus?.active) return;
    ensureMobileCashierSession({
      businessId,
      branchId: targetMobileBranchId,
      cashierId: user?.uid,
      cashierName: sellerName || user?.displayName || user?.email || 'Cajero',
      memberShift,
      openingCash: Number(sectorConfig?.mobileOpeningCash ?? DEFAULT_MOBILE_OPENING_CASH),
      now: new Date(),
    }).catch((err) => {
      console.warn('No se pudo registrar automáticamente la entrada del cajero móvil:', err);
    });
  }, [
    isMobileGoogleCashier,
    branchesLoading,
    targetMobileBranchId,
    businessId,
    user?.uid,
    user?.displayName,
    user?.email,
    sellerName,
    memberShift,
    currentMobileAccess.allowed,
    currentShiftStatus?.active,
    shiftWindowKey,
    sectorConfig?.mobileOpeningCash,
  ]);

  const [businessWelcomeDoneFor, setBusinessWelcomeDoneFor] = useState(null);

  const handleSplashDone = useCallback(() => {
    splashShown.done = true;
    setShowSplash(false);
  }, []);

  useEffect(() => {
    if (user?.uid && userStatus === 'pending') {
      lsSet(`mg_pending_seen_${user.uid}`, '1');
    }
  }, [user?.uid, userStatus]);

  // Detectar setup recién completado para mostrar Tutorial
  useEffect(() => {
    if (user && !needsSetup && businessId && !isLocalCashier && !terminalGateActive) {
      const tutorialKey = `mg_tutorial_${user.uid}`;
      if (!lsGet(tutorialKey) && !lsGet('mg_tutorial_done')) {
        setShowTutorial(true);
      }
    }
  }, [user, needsSetup, businessId]);

  const businessWelcomePending =
    !!user &&
    !admin &&
    !needsSetup &&
    !!businessId &&
    userStatus === 'active' &&
    lsGet(`mg_pending_seen_${user.uid}`) === '1' &&
    lsGet(`mg_business_welcomed_${user.uid}`) !== '1' &&
    businessWelcomeDoneFor !== user.uid;

  function handleBusinessOnboardingFinish() {
    if (user) {
      lsSet(`mg_business_welcomed_${user.uid}`, '1');
      setBusinessWelcomeDoneFor(user.uid);
    }
  }

  function handlePreloginOnboardingFinish() {
    try {
      sessionStorage.setItem('mg_prelogin_dismissed', '1');
    } catch {}
    setPreloginDismissed(true);
  }

  function handleShowOnboarding() {
    try {
      sessionStorage.removeItem('mg_prelogin_dismissed');
    } catch {}
    setPreloginDismissed(false);
  }

  function handleTutorialFinish() {
    if (user) {
      lsSet(`mg_tutorial_${user.uid}`, '1');
    }
    lsSet('mg_tutorial_done', '1');
    setShowTutorial(false);
  }

  function handleTutorialMissionStart() {
    handleTutorialFinish();
    navigate('/inventario?action=nuevo&guia=1');
  }

  // ── ORQUESTACIÓN DE PANTALLAS ──────────────────────────────────────────

  function renderCurrentScreen() {
    // 1. Loading auth mientras se verifica sesión
    if (loading) return <LoadingSpinner />;

    // 2. Si no hay login registrado -> Onboarding al inicio
    if (!user) {
      if (!preloginDismissed) {
        return <Onboarding onFinish={handlePreloginOnboardingFinish} />;
      }
      return <Login onShowOnboarding={handleShowOnboarding} />;
    }

    // 3. Setup de admin sin negocio
    if (admin && needsSetup) return <Setup isAdmin />;

    if (terminalGateActive && businessId && (admin || (!needsSetup && userStatus === 'active'))) {
      return (
        <>
          <UpdateBanner />
          <Routes>
            {admin && <Route path="/admin" element={<AdminPanel />} />}
            <Route path="/terminal" element={isLocalCashier ? <Navigate to="/ventas" replace /> : <Terminal />} />
            <Route path="*" element={<Navigate to="/terminal" replace />} />
          </Routes>
        </>
      );
    }

    // 6. Admin con negocio
    if (admin && businessId) {
      return (
        <>
          <UpdateBanner />
          <Routes>
            <Route path="/terminal" element={isLocalCashier ? <Navigate to="/ventas" replace /> : <Terminal />} />
            <Route path="/admin" element={<AdminPanel />} />
            <Route path="/" element={<Layout />}>
              <Route index element={demoMode ? <Navigate to="/modulos" replace /> : <Dashboard />} />
              <Route path="inicio" element={<Dashboard />} />
              <Route path="modulos" element={demoMode ? <DemoModules /> : <Navigate to="/" replace />} />
              <Route path="ventas" element={<Sales />} />
              <Route path="arqueo" element={<Navigate to="/equipo/arqueo" replace />} />
              <Route path="arqueo/historial" element={<Navigate to="/equipo/arqueo/historial" replace />} />
              <Route path="compras" element={<Compras />} />
              <Route path="inventario" element={<Inventory />} />
              <Route path="insumos" element={<Supplies />} />
              <Route path="promociones" element={<Promotions />} />
              <Route path="egresos" element={<Expenses />} />
              <Route path="reportes" element={<MatrixReport />} />
              <Route path="configuracion" element={<Settings />} />
              <Route path="sucursales" element={<Branches />} />
              <Route path="equipo" element={<Team />} />
              <Route path="equipo/turnos" element={<CashierShifts />} />

              <Route path="equipo/arqueo" element={<CashRegister />} />
              <Route path="equipo/arqueo/historial" element={<CashHistory />} />
              <Route path="clientes" element={<Customers />} />
              <Route path="cxc" element={<Debts />} />
              <Route path="veterinaria/pacientes" element={<VetPatients />} />
              <Route path="veterinaria/pacientes/:petId" element={<VetPatients />} />
              <Route path="veterinaria/recordatorios" element={<VetReminders />} />
              <Route path="recibo/:saleId" element={<ReceiptView />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
          {showTutorial && <Tutorial onFinish={handleTutorialFinish} onStartMission={handleTutorialMissionStart} mission={!!admin} />}
        </>
      );
    }

    // 7. Setup usuario regular
    if (needsSetup) return <Setup />;

    // 8. Estados intermedios
    if (userStatus === 'pending' || userStatus === 'rejected' || userStatus === 'suspended') {
      return <PendingApproval status={userStatus} />;
    }

    // 8.1. Onboarding al primer ingreso tras la aprobación del admin
    if (businessWelcomePending) {
      return <Onboarding onFinish={handleBusinessOnboardingFinish} />;
    }

    if (!currentMobileAccess.allowed) {
      return (
        <MobileCashierBlockedScreen
          reason={currentMobileAccess.reason}
          businessName={business?.name}
          memberShift={memberShift}
          refreshing={refreshingAccess}
          onRefresh={async () => {
            setRefreshingAccess(true);
            try {
              setNow(new Date());
              await Promise.all([refreshSession(), refreshBusiness()]);
            } finally {
              setRefreshingAccess(false);
            }
          }}
          onSignOut={() => signOut()}
        />
      );
    }

    // 9. Usuario activo regular
    return (
      <>
        <UpdateBanner />
        <Routes>
          <Route path="/terminal" element={isLocalCashier ? <Navigate to="/ventas" replace /> : <Terminal />} />
          <Route path="/" element={<Layout />}>
            <Route index element={demoMode ? <Navigate to="/modulos" replace /> : <Dashboard />} />
            <Route path="inicio" element={<Dashboard />} />
            <Route path="modulos" element={demoMode ? <DemoModules /> : <Navigate to="/" replace />} />
            <Route path="ventas" element={<Sales />} />
            <Route path="arqueo" element={<Navigate to="/equipo/arqueo" replace />} />
            <Route path="arqueo/historial" element={<Navigate to="/equipo/arqueo/historial" replace />} />
            <Route path="compras" element={<Compras />} />
            <Route path="inventario" element={<Inventory />} />
            <Route path="insumos" element={<Supplies />} />
            <Route path="promociones" element={<Promotions />} />
            <Route path="egresos" element={<Expenses />} />
            <Route path="reportes" element={<MatrixReport />} />
            <Route path="configuracion" element={<Settings />} />
            <Route path="sucursales" element={<Branches />} />
            <Route path="equipo" element={<Team />} />
            <Route path="equipo/turnos" element={<CashierShifts />} />

            <Route path="equipo/arqueo" element={<CashRegister />} />
            <Route path="equipo/arqueo/historial" element={<CashHistory />} />
            <Route path="clientes" element={<Customers />} />
            <Route path="cxc" element={<Debts />} />
            <Route path="veterinaria/pacientes" element={<VetPatients />} />
            <Route path="veterinaria/pacientes/:petId" element={<VetPatients />} />
            <Route path="veterinaria/recordatorios" element={<VetReminders />} />
            <Route path="recibo/:saleId" element={<ReceiptView />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
        {showTutorial && <Tutorial onFinish={handleTutorialFinish} onStartMission={handleTutorialMissionStart} mission={!!admin} />}
      </>
    );
  }

  return (
    <>
      <div
        style={{ display: 'contents' }}
        aria-hidden={showSplash ? 'true' : undefined}
        inert={showSplash ? '' : undefined}
      >
        {renderCurrentScreen()}
      </div>
      {showSplash && <SplashScreen ready={!loading || showPreloginOnboarding} onDone={handleSplashDone} />}
    </>
  );
}
