import { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react';
import { supabase, isSupabaseConfigured, supabaseConfigError } from '../services/supabaseClient';
import { getUserData } from '../services/auth';
import { isAdmin } from '../services/admin';
import { findInviteForEmail, joinBusinessWithCode } from '../services/cashier';
import { initializeSyncEngine, syncCacheFromServer, triggerSync, isNetworkError } from '../services/syncEngine';
import { startClientHealthReporter } from '../services/healthWatchdog';
import { saveLastAuthUser, getOfflineAuthUser, clearLastAuthUser, isOfflineNow } from '../services/offlineSession';
import { withTimeout } from '../utils/withTimeout';
import { isShiftConfigured, normalizeShift } from '../utils/shifts';
import { TerminalContext } from './TerminalContext';
import { registerAuthorizedTerminalDevice } from '../services/businessSettings';
import {
  clearAuthorizedTerminalBusiness,
  clearTerminalSession,
  getOrCreateTerminalDeviceId,
  getPendingTerminalAuthorize,
  setPendingTerminalAuthorize,
} from '../services/terminalSession';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const terminalCtx = useContext(TerminalContext);
  const [user, setUser] = useState(null);
  const [businessId, setBusinessId] = useState(null);
  const [userStatus, setUserStatus] = useState(null); // 'pending' | 'active' | 'rejected' | 'suspended'
  const [loading, setLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [role, setRole] = useState(null); // 'owner' | 'cashier' | null
  const [sellerName, setSellerName] = useState(''); // nombre que aparece en ventas
  const [memberPermissions, setMemberPermissions] = useState(null); // null = defecto por rol
  const [memberBranches, setMemberBranches] = useState(null); // null = todas las sedes
  const [memberShift, setMemberShift] = useState(null);
  const [authError, setAuthError] = useState(null);

  const activeSessionIdRef = useRef(0);
  const unauthorizeDeviceRef = useRef(terminalCtx?.unauthorizeDevice);
  unauthorizeDeviceRef.current = terminalCtx?.unauthorizeDevice;

  const handleUserSession = useCallback(async (supabaseUser) => {
    const thisSessionId = ++activeSessionIdRef.current;
    setLoading(true);

    if (supabaseUser) {
      const userObj = {
        ...supabaseUser,
        uid: supabaseUser.id,
        displayName: supabaseUser.user_metadata?.displayName || supabaseUser.email || supabaseUser.phone,
      };
      try {
        const userData = await getUserData(supabaseUser.id);

        // Guard check right after the await
        if (thisSessionId !== activeSessionIdRef.current) return;

        let resolvedUserData = userData;
        if (!resolvedUserData?.business_id && supabaseUser.email) {
          try {
            const invite = await findInviteForEmail(supabaseUser.email);
            if (invite) {
              if (thisSessionId !== activeSessionIdRef.current) return;
              const displayName = resolvedUserData?.name
                || supabaseUser.user_metadata?.displayName
                || supabaseUser.email
                || supabaseUser.phone;
              await joinBusinessWithCode(supabaseUser, invite.code, displayName, {});
              resolvedUserData = await getUserData(supabaseUser.id);
            }
          } catch {
            resolvedUserData = userData;
          }
        }

        if (resolvedUserData) saveLastAuthUser(supabaseUser);

        if (!resolvedUserData) {
          setNeedsSetup(true);
          setUserStatus(null);
          setBusinessId(null);
          setSellerName(userObj.displayName || '');
          setMemberPermissions(null);
          setMemberBranches(null);
          setMemberShift(null);
        } else {
          setUserStatus(resolvedUserData.status || 'active');
          setRole(resolvedUserData.role === 'cashier' ? 'cashier' : 'owner');
          setSellerName(resolvedUserData.name || userObj.displayName || '');
          setMemberPermissions(Array.isArray(resolvedUserData.custom_permissions) ? resolvedUserData.custom_permissions : null);
          setMemberBranches(Array.isArray(resolvedUserData.branch_ids) ? resolvedUserData.branch_ids : null);
          const shift = normalizeShift({
            label: resolvedUserData.shift_label,
            start: resolvedUserData.shift_start,
            end: resolvedUserData.shift_end,
            days: resolvedUserData.shift_days,
          });
          setMemberShift(isShiftConfigured(shift) ? shift : null);
          if (resolvedUserData.business_id) {
            setBusinessId(resolvedUserData.business_id);
            setNeedsSetup(false);
          } else {
            setBusinessId(null);
            setNeedsSetup(true);
          }
        }
        setUser(userObj);
        setAuthError(null);
      } catch (err) {
        // Guard check inside catch as well
        if (thisSessionId !== activeSessionIdRef.current) return;
        console.error('Error loading user data:', err);
        // Do NOT set needsSetup to true on network/RLS errors
        setNeedsSetup(false);
        setAuthError(err.message || 'Error de conexión con el servidor.');
      }
    } else {
      if (thisSessionId !== activeSessionIdRef.current) return;
      setUser(null);
      setBusinessId(null);
      setUserStatus(null);
      setNeedsSetup(false);
      setRole(null);
      setSellerName('');
      setMemberPermissions(null);
      setMemberBranches(null);
      setMemberShift(null);
      setAuthError(null);
    }

    if (thisSessionId === activeSessionIdRef.current) {
      setLoading(false);
    }
  }, []);

  // Releer la sesión (perfil) bajo demanda — p.ej. botón "Ya me aprobaron"
  const refreshSession = useCallback(async () => {
    if (!supabase) {
      setAuthError(supabaseConfigError || 'Falta VITE_SUPABASE_URL. Configura tu .env.');
      return;
    }
    const { data: { session } } = await supabase.auth.getSession();
    await handleUserSession(session?.user || null);
  }, [handleUserSession]);

  useEffect(() => {
    if (!supabase || !isSupabaseConfigured) {
      setLoading(false);
      setAuthError(supabaseConfigError || 'Falta VITE_SUPABASE_URL. Configura tu .env.');
      return;
    }
    // Check initial session. Si el dispositivo ya se autenticó antes y ahora
    // está sin internet (o el refresh token no pudo renovarse por red), se
    // usa la última sesión + perfil cacheados para que la app abra igual.
    (async () => {
      try {
        const { data: { session }, error } = await withTimeout(
          supabase.auth.getSession(),
          5000,
          'auth session timeout',
        );
        if (session?.user) {
          await handleUserSession(session.user);
          return;
        }

        if (isOfflineNow() || (error && isNetworkError(error))) {
          const cachedUser = await getOfflineAuthUser();
          if (cachedUser) {
            await handleUserSession(cachedUser);
            return;
          }
        }

        await handleUserSession(null);
      } catch (err) {
        console.error('Error loading session:', err);
        if (isOfflineNow() || isNetworkError(err)) {
          const cachedUser = await getOfflineAuthUser();
          if (cachedUser) {
            await handleUserSession(cachedUser);
            return;
          }
        }
        setLoading(false);
      }
    })();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_OUT') {
        // Un fallo de red al renovar el token no debe expulsar al usuario que
        // está trabajando sin internet. El logout explícito limpia el marcador
        // antes de llegar acá, así que este caso sí cierra la sesión.
        if (isOfflineNow()) {
          const cachedUser = await getOfflineAuthUser();
          if (cachedUser) return;
        }
        clearLastAuthUser();
        clearTerminalSession();
        clearAuthorizedTerminalBusiness();
        setPendingTerminalAuthorize(false);
        unauthorizeDeviceRef.current?.();
        await handleUserSession(null);
        return;
      }
      if (session?.user) {
        await handleUserSession(session.user);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [handleUserSession]);

  // Realtime: si el admin aprueba/suspende/reactiva, la app se entera sola
  // sin recargar ni cerrar sesión. Requiere que `profiles` esté en la
  // publicación supabase_realtime (migración realtime_profiles).
  useEffect(() => {
    if (!supabase || !user?.id) return;
    const channel = supabase
      .channel(`profile-${user.id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${user.id}` },
        () => refreshSession()
      )
      .subscribe();
    return () => {
      if (supabase) supabase.removeChannel(channel);
    };
  }, [user?.id, refreshSession]);

  // Respaldo por polling mientras está pendiente (por si el realtime no llega)
  useEffect(() => {
    if (!supabase || !user?.id || userStatus !== 'pending') return;
    const t = setInterval(async () => {
      try {
        const { data } = await supabase
          .from('profiles')
          .select('status,business_id')
          .eq('id', user.id)
          .single();
        if (data && (data.status !== 'pending' || data.business_id)) {
          refreshSession();
        }
      } catch { /* sigue esperando */ }
    }, 8000);
    return () => clearInterval(t);
  }, [user?.id, userStatus, refreshSession]);

  function completeSetup(bid, userRole = 'owner', displayName = '') {
    setBusinessId(bid);
    setNeedsSetup(false);
    setUserStatus('active');
    setRole(userRole);
    setMemberPermissions(null);
    setMemberBranches(null);
    if (displayName) setSellerName(displayName);
  }

  function setRequestSent() {
    setNeedsSetup(false);
    setUserStatus('pending');
  }

  useEffect(() => {
    if (!businessId) return;

    // initializeSyncEngine is async — it resolves to the cleanup function,
    // it does not return one synchronously. Awaiting it here means the
    // 'online'/'offline'/visibility listeners and the poll interval it sets
    // up were never removed on businessId change, leaking one set per switch.
    let cleanup = null;
    let cancelled = false;

    initializeSyncEngine(businessId).then((unsub) => {
      if (cancelled) {
        if (typeof unsub === 'function') unsub();
      } else {
        cleanup = unsub;
      }
    });

    // Sync initial cache from server
    syncCacheFromServer(businessId);

    // Background Sync can wake the service worker and ask the app to sync.
    const handleBackgroundSync = () => {
      if (!cancelled) {
        syncCacheFromServer(businessId);
        triggerSync(businessId);
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('tuganancia-trigger-sync', handleBackgroundSync);
    }

    return () => {
      cancelled = true;
      if (typeof cleanup === 'function') {
        cleanup();
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('tuganancia-trigger-sync', handleBackgroundSync);
      }
    };
  }, [businessId]);

  // Latido del Vigía: cada equipo reporta su cola de sincronización y las
  // latencias reales hacia Supabase y Firebase Hosting. Es silencioso: si la
  // migración no está aplicada o no hay red, la app sigue funcionando igual.
  useEffect(() => {
    if (!businessId || !user?.id) return undefined;
    return startClientHealthReporter({ businessId });
  }, [businessId, user?.id]);

  useEffect(() => {
    if (loading || !businessId || !user?.id) return;
    if (role !== 'owner' || !terminalCtx?.desktopAllowed) return;
    if (!getPendingTerminalAuthorize()) return;
    setPendingTerminalAuthorize(false);
    terminalCtx.authorizeDevice?.(businessId);
    const deviceId = getOrCreateTerminalDeviceId();
    registerAuthorizedTerminalDevice(businessId, {
      deviceId,
      label: navigator?.platform || 'PC del negocio',
      authorizedBy: user.id,
    }).catch(() => {});
  }, [loading, businessId, user?.id, role, terminalCtx]);

  const admin = user ? isAdmin(user.id) : false;

  const activeTerminalSession = terminalCtx?.terminalSession && terminalCtx.terminalSession.businessId === businessId
    ? terminalCtx.terminalSession
    : null;
  const effectiveRole = activeTerminalSession ? 'cashier' : role;
  const effectiveSellerName = activeTerminalSession ? activeTerminalSession.cashierName : sellerName;
  const effectiveBranches = activeTerminalSession
    ? (Array.isArray(activeTerminalSession.branchIds) && activeTerminalSession.branchIds.length > 0 ? activeTerminalSession.branchIds : null)
    : memberBranches;
  const effectivePermissions = activeTerminalSession
    ? ['cobrar', 'scanner', 'exportar']
    : memberPermissions;
  const localCashierId = activeTerminalSession ? activeTerminalSession.cashierId : null;
  const isLocalCashier = !!activeTerminalSession;

  function hasPermission(permId) {
    if (effectiveRole !== 'cashier') return true;
    const list = Array.isArray(effectivePermissions)
      ? effectivePermissions
      : ['cobrar', 'scanner', 'exportar'];
    return list.includes(permId);
  }

  return (
    <AuthContext.Provider value={{
      user, businessId, loading, needsSetup,
      userStatus, admin, role: effectiveRole, accountRole: role,
      sellerName: effectiveSellerName, authError,
      memberPermissions: effectivePermissions, hasPermission,
      memberBranches: effectiveBranches, memberShift,
      localCashierId, isLocalCashier,
      completeSetup, setRequestSent, refreshSession,
      updateOwnRole: setRole,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
