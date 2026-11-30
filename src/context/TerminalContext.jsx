import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { clearTerminalSession, getTerminalSession, isDesktopTerminalDevice, setTerminalSession } from '../services/terminalSession';

const TerminalContext = createContext(null);

export function TerminalProvider({ children }) {
  const [session, setSession] = useState(() => getTerminalSession());
  const [desktopAllowed] = useState(() => isDesktopTerminalDevice());

  useEffect(() => {
    const sync = () => setSession(getTerminalSession());
    window.addEventListener('storage', sync);
    window.addEventListener('tuganancia-terminal-session', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('tuganancia-terminal-session', sync);
    };
  }, []);

  const value = useMemo(() => ({
    terminalSession: session,
    isTerminalMode: !!session,
    desktopAllowed,
    activateTerminalSession: (next) => {
      setTerminalSession(next);
      setSession(next);
      window.dispatchEvent(new Event('tuganancia-terminal-session'));
    },
    clearTerminalMode: () => {
      clearTerminalSession();
      setSession(null);
      window.dispatchEvent(new Event('tuganancia-terminal-session'));
    },
  }), [session, desktopAllowed]);

  return <TerminalContext.Provider value={value}>{children}</TerminalContext.Provider>;
}

export function useTerminal() {
  const ctx = useContext(TerminalContext);
  if (!ctx) throw new Error('useTerminal must be used within TerminalProvider');
  return ctx;
}
