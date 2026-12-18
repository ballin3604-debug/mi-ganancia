import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  APP_THEMES,
  DEFAULT_THEME_ID,
  applyThemeToDocument,
  getThemeMeta,
  persistThemeId,
  readStoredThemeId,
} from '../config/appThemes';
import {
  applyChristmasModeToDocument,
  persistChristmasMode,
  readStoredChristmasMode,
} from '../config/christmasMode';
import { readLastBusinessId, rememberLastBusinessId } from '../utils/businessScopedStorage';
import { useAuthOptional } from './AuthContext';

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const businessId = useAuthOptional()?.businessId || null;
  const scopeId = businessId || readLastBusinessId();
  const [themeId, setThemeIdState] = useState(() => readStoredThemeId(scopeId));
  const [christmasMode, setChristmasModeState] = useState(() => readStoredChristmasMode(scopeId));

  useEffect(() => {
    if (businessId) rememberLastBusinessId(businessId);
    const nextScope = businessId || readLastBusinessId();
    const nextTheme = readStoredThemeId(nextScope);
    const nextChristmas = readStoredChristmasMode(nextScope);
    setThemeIdState(nextTheme);
    setChristmasModeState(nextChristmas);
    applyThemeToDocument(nextTheme);
    applyChristmasModeToDocument(nextChristmas);
  }, [businessId]);

  useEffect(() => {
    applyThemeToDocument(themeId);
  }, [themeId]);

  useEffect(() => {
    applyChristmasModeToDocument(christmasMode);
  }, [christmasMode]);

  const setThemeId = useCallback((id) => {
    const target = businessId || readLastBusinessId();
    setThemeIdState(persistThemeId(id, target));
  }, [businessId]);

  const setChristmasMode = useCallback((enabled) => {
    const target = businessId || readLastBusinessId();
    setChristmasModeState(persistChristmasMode(enabled, target));
  }, [businessId]);

  const toggleChristmasMode = useCallback(() => {
    const target = businessId || readLastBusinessId();
    setChristmasModeState((prev) => persistChristmasMode(!prev, target));
  }, [businessId]);

  const value = useMemo(() => ({
    themeId,
    setThemeId,
    theme: getThemeMeta(themeId),
    themes: APP_THEMES,
    christmasMode,
    setChristmasMode,
    toggleChristmasMode,
  }), [themeId, setThemeId, christmasMode, setChristmasMode, toggleChristmasMode]);

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useAppTheme() {
  const ctx = useContext(ThemeContext);
  if (ctx) return ctx;
  return {
    themeId: DEFAULT_THEME_ID,
    setThemeId: () => {},
    theme: getThemeMeta(DEFAULT_THEME_ID),
    themes: APP_THEMES,
    christmasMode: false,
    setChristmasMode: () => {},
    toggleChristmasMode: () => {},
  };
}

export function useTheme() {
  return useAppTheme().theme;
}

export function useChristmasMode() {
  const { christmasMode, setChristmasMode, toggleChristmasMode } = useAppTheme();
  return { christmasMode, setChristmasMode, toggleChristmasMode };
}
