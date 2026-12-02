import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  clearAuthorizedTerminalBusiness,
  clearDeviceRevokedLocally,
  clearOwnerTerminalUnlock,
  clearOwnerUnlockOnFreshRootLaunch,
  clearTerminalSession,
  getAuthorizedTerminalBusiness,
  getOwnerTerminalUnlock,
  getTerminalSession,
  isDesktopTerminalDevice,
  markDeviceRevokedLocally,
  setAuthorizedTerminalBusiness,
  setOwnerTerminalUnlock,
  setPendingTerminalAuthorize,
  setTerminalSession,
} from '../services/terminalSession';

export const TerminalContext = createContext(null);

export function TerminalProvider({ children }) {
  const [session, setSession] = useState(() => getTerminalSession());
  const [authorizedBusinessId, setAuthorizedBusinessId] = useState(() => getAuthorizedTerminalBusiness());
  const [ownerUnlockedBusinessId, setOwnerUnlockedBusinessId] = useState(() => {
    clearOwnerUnlockOnFreshRootLaunch();
    return getOwnerTerminalUnlock();
  });
  const [desktopAllowed] = useState(() => isDesktopTerminalDevice());

  useEffect(() => {
    const sync = () => {
      setSession(getTerminalSession());
      setAuthorizedBusinessId(getAuthorizedTerminalBusiness());
      setOwnerUnlockedBusinessId(getOwnerTerminalUnlock());
    };
    window.addEventListener('storage', sync);
    window.addEventListener('tuganancia-terminal-session', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('tuganancia-terminal-session', sync);
    };
  }, []);

  const activateTerminalSession = useCallback((next) => {
    setTerminalSession(next);
    clearOwnerTerminalUnlock();
    setSession(next);
    setOwnerUnlockedBusinessId(null);
    if (next?.businessId) {
      setAuthorizedTerminalBusiness(next.businessId);
      setAuthorizedBusinessId(next.businessId);
    }
    window.dispatchEvent(new Event('tuganancia-terminal-session'));
  }, []);

  const clearTerminalMode = useCallback(() => {
    clearTerminalSession();
    setSession(null);
    window.dispatchEvent(new Event('tuganancia-terminal-session'));
  }, []);

  const authorizeDevice = useCallback((businessId) => {
    if (!businessId) return;
    clearDeviceRevokedLocally();
    setAuthorizedTerminalBusiness(businessId);
    clearOwnerTerminalUnlock();
    setPendingTerminalAuthorize(false);
    setAuthorizedBusinessId(businessId);
    setOwnerUnlockedBusinessId(null);
    window.dispatchEvent(new Event('tuganancia-terminal-session'));
  }, []);

  const unauthorizeDevice = useCallback(() => {
    const prevBiz = getAuthorizedTerminalBusiness();
    if (prevBiz) markDeviceRevokedLocally(prevBiz);
    clearTerminalSession();
    clearAuthorizedTerminalBusiness();
    clearOwnerTerminalUnlock();
    setPendingTerminalAuthorize(false);
    setSession(null);
    setAuthorizedBusinessId(null);
    setOwnerUnlockedBusinessId(null);
    window.dispatchEvent(new Event('tuganancia-terminal-session'));
  }, []);

  const clearTerminalOnSignOut = useCallback(() => {
    clearTerminalSession();
    clearAuthorizedTerminalBusiness();
    clearOwnerTerminalUnlock();
    setPendingTerminalAuthorize(false);
    setSession(null);
    setAuthorizedBusinessId(null);
    setOwnerUnlockedBusinessId(null);
    window.dispatchEvent(new Event('tuganancia-terminal-session'));
  }, []);

  const unlockOwnerMode = useCallback((businessId) => {
    if (!businessId) return;
    clearTerminalSession();
    setOwnerTerminalUnlock(businessId);
    setSession(null);
    setOwnerUnlockedBusinessId(String(businessId));
    window.dispatchEvent(new Event('tuganancia-terminal-session'));
  }, []);

  const lockToTerminalMode = useCallback(() => {
    clearTerminalSession();
    clearOwnerTerminalUnlock();
    setSession(null);
    setOwnerUnlockedBusinessId(null);
    window.dispatchEvent(new Event('tuganancia-terminal-session'));
  }, []);

  const value = useMemo(() => ({
    terminalSession: session,
    isTerminalMode: !!session,
    desktopAllowed,
    authorizedBusinessId,
    ownerUnlockedBusinessId,
    isDeviceAuthorizedFor: (businessId) => !!businessId && authorizedBusinessId === businessId,
    isOwnerUnlockedFor: (businessId) => !!businessId && ownerUnlockedBusinessId === String(businessId),
    activateTerminalSession,
    clearTerminalMode,
    authorizeDevice,
    unauthorizeDevice,
    clearTerminalOnSignOut,
    unlockOwnerMode,
    lockToTerminalMode,
  }), [session, desktopAllowed, authorizedBusinessId, ownerUnlockedBusinessId, activateTerminalSession, clearTerminalMode, authorizeDevice, unauthorizeDevice, clearTerminalOnSignOut, unlockOwnerMode, lockToTerminalMode]);

  return <TerminalContext.Provider value={value}>{children}</TerminalContext.Provider>;
}

export function useTerminal() {
  const ctx = useContext(TerminalContext);
  if (!ctx) throw new Error('useTerminal must be used within TerminalProvider');
  return ctx;
}
