import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { persistDemoMode, readStoredDemoMode } from '../config/demoMode';
import { useAuthOptional } from './AuthContext';

const DemoModeContext = createContext(null);

export function DemoModeProvider({ children }) {
  const businessId = useAuthOptional()?.businessId || null;
  const [demoMode, setDemoModeState] = useState(() => readStoredDemoMode(businessId));

  useEffect(() => {
    setDemoModeState(readStoredDemoMode(businessId));
  }, [businessId]);

  const setDemoMode = useCallback((enabled) => {
    setDemoModeState(persistDemoMode(enabled, businessId));
  }, [businessId]);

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
