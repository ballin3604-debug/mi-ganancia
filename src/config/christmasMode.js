export const CHRISTMAS_STORAGE_KEY = 'mg_christmas_mode';
export const DEFAULT_CHRISTMAS_MODE = true;

export function readStoredChristmasMode() {
  try {
    const raw = window.localStorage.getItem(CHRISTMAS_STORAGE_KEY);
    if (raw === null) return DEFAULT_CHRISTMAS_MODE;
    return raw === '1' || raw === 'true';
  } catch {
    return DEFAULT_CHRISTMAS_MODE;
  }
}

export function persistChristmasMode(enabled) {
  const next = Boolean(enabled);
  try {
    window.localStorage.setItem(CHRISTMAS_STORAGE_KEY, next ? '1' : '0');
  } catch {
  }
  return next;
}

export function applyChristmasModeToDocument(enabled) {
  if (typeof document === 'undefined') return;
  const active = Boolean(enabled);
  document.documentElement.classList.toggle('modo-navidad', active);
  if (document.body) {
    document.body.classList.toggle('modo-navidad', active);
  }
}
