const STORAGE_KEY = 'mg_terminal_session';

export function isDesktopTerminalDevice() {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  const small = window.innerWidth < 900;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  return !(coarse && small) && !uaMobile;
}

export function getTerminalSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.businessId || !parsed.cashierId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function setTerminalSession(session) {
  try {
    if (!session) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch { /* ignore */ }
}

export function clearTerminalSession() {
  setTerminalSession(null);
}
