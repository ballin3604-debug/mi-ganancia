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

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [themeId, setThemeIdState] = useState(() => readStoredThemeId());
  const [christmasMode, setChristmasModeState] = useState(() => readStoredChristmasMode());

  useEffect(() => {
    applyThemeToDocument(themeId);
  }, [themeId]);

  useEffect(() => {
    applyChristmasModeToDocument(christmasMode);
  }, [christmasMode]);

  const setThemeId = useCallback((id) => {
    setThemeIdState(persistThemeId(id));
  }, []);

  const setChristmasMode = useCallback((enabled) => {
    setChristmasModeState(persistChristmasMode(enabled));
  }, []);

  const toggleChristmasMode = useCallback(() => {
    setChristmasModeState((prev) => persistChristmasMode(!prev));
  }, []);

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
