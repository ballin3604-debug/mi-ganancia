export const DEMO_MODE_STORAGE_KEY = 'mg_demo_mode';

export function readStoredDemoMode() {
  try {
    const raw = window.localStorage.getItem(DEMO_MODE_STORAGE_KEY);
    return raw === '1' || raw === 'true';
  } catch {
    return false;
  }
}

export function persistDemoMode(enabled) {
  const next = Boolean(enabled);
  try {
    window.localStorage.setItem(DEMO_MODE_STORAGE_KEY, next ? '1' : '0');
  } catch {
  }
  return next;
}
