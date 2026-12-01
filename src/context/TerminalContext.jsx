import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  clearAuthorizedTerminalBusiness,
  clearTerminalSession,
  getAuthorizedTerminalBusiness,
  getTerminalSession,
  isDesktopTerminalDevice,
  setAuthorizedTerminalBusiness,
  setPendingTerminalAuthorize,
  setTerminalSession,
} from '../services/terminalSession';

export const TerminalContext = createContext(null);

export function TerminalProvider({ children }) {
  const [session, setSession] = useState(() => getTerminalSession());
  const [authorizedBusinessId, setAuthorizedBusinessId] = useState(() => getAuthorizedTerminalBusiness());
  const [desktopAllowed] = useState(() => isDesktopTerminalDevice());

  useEffect(() => {
    const sync = () => {
      setSession(getTerminalSession());
      setAuthorizedBusinessId(getAuthorizedTerminalBusiness());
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
    setSession(next);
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
    setAuthorizedTerminalBusiness(businessId);
    setPendingTerminalAuthorize(false);
    setAuthorizedBusinessId(businessId);
    window.dispatchEvent(new Event('tuganancia-terminal-session'));
  }, []);

  const unauthorizeDevice = useCallback(() => {
    clearTerminalSession();
    clearAuthorizedTerminalBusiness();
    setPendingTerminalAuthorize(false);
    setSession(null);
    setAuthorizedBusinessId(null);
    window.dispatchEvent(new Event('tuganancia-terminal-session'));
  }, []);

  const value = useMemo(() => ({
    terminalSession: session,
    isTerminalMode: !!session,
    desktopAllowed,
    authorizedBusinessId,
    isDeviceAuthorizedFor: (businessId) => !!businessId && authorizedBusinessId === businessId,
    activateTerminalSession,
    clearTerminalMode,
    authorizeDevice,
    unauthorizeDevice,
  }), [session, desktopAllowed, authorizedBusinessId, activateTerminalSession, clearTerminalMode, authorizeDevice, unauthorizeDevice]);

  return <TerminalContext.Provider value={value}>{children}</TerminalContext.Provider>;
}

export function useTerminal() {
  const ctx = useContext(TerminalContext);
  if (!ctx) throw new Error('useTerminal must be used within TerminalProvider');
  return ctx;
}
