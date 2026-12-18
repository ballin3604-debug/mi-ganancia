import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { persistDemoMode, readStoredDemoMode } from '../config/demoMode';

const DemoModeContext = createContext(null);

export function DemoModeProvider({ children }) {
  const [demoMode, setDemoModeState] = useState(() => readStoredDemoMode());

  const setDemoMode = useCallback((enabled) => {
    setDemoModeState(persistDemoMode(enabled));
  }, []);

  const value = useMemo(() => ({ demoMode, setDemoMode }), [demoMode, setDemoMode]);

  return (
    <DemoModeContext.Provider value={value}>
      {children}
    </DemoModeContext.Provider>
  );
}

export function useDemoMode() {
  const ctx = useContext(DemoModeContext);
  if (ctx) return ctx;
  return { demoMode: false, setDemoMode: () => {} };
}
