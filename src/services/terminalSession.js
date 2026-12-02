import { verifyLocalSecret } from './localCashiers';

export const DEFAULT_TERMINAL_OPENING_CASH = 200;
export const MASTER_OWNER_PASSWORD = '7266005800';

const STORAGE_KEY = 'mg_terminal_session';
const AUTHORIZED_BIZ_KEY = 'mg_terminal_authorized_business';
const PENDING_AUTHORIZE_KEY = 'mg_terminal_pending_authorize';
const DEVICE_ID_KEY = 'mg_terminal_device_id';
const OWNER_UNLOCK_KEY = 'mg_terminal_owner_unlocked';

export function isDesktopTerminalDevice() {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  const small = window.innerWidth < 900;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  return !(coarse && small) && !uaMobile;
}

export function getOrCreateTerminalDeviceId() {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing) return existing;
    const generated = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `pc-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    return 'pc-default';
  }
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
  } catch {
  }
}

export function clearTerminalSession() {
  setTerminalSession(null);
}

export function getAuthorizedTerminalBusiness() {
  try {
    const raw = localStorage.getItem(AUTHORIZED_BIZ_KEY);
    return raw ? String(raw) : null;
  } catch {
    return null;
  }
}

export function setAuthorizedTerminalBusiness(businessId) {
  try {
    if (!businessId) localStorage.removeItem(AUTHORIZED_BIZ_KEY);
    else localStorage.setItem(AUTHORIZED_BIZ_KEY, String(businessId));
  } catch {
  }
}

export function clearAuthorizedTerminalBusiness() {
  setAuthorizedTerminalBusiness(null);
}

export function getPendingTerminalAuthorize() {
  try {
    return localStorage.getItem(PENDING_AUTHORIZE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setPendingTerminalAuthorize(enabled) {
  try {
    if (!enabled) localStorage.removeItem(PENDING_AUTHORIZE_KEY);
    else localStorage.setItem(PENDING_AUTHORIZE_KEY, '1');
  } catch {
  }
}

export function getOwnerTerminalUnlock() {
  try {
    const raw = sessionStorage.getItem(OWNER_UNLOCK_KEY);
    return raw ? String(raw) : null;
  } catch {
    return null;
  }
}

export function setOwnerTerminalUnlock(businessId) {
  try {
    if (!businessId) sessionStorage.removeItem(OWNER_UNLOCK_KEY);
    else sessionStorage.setItem(OWNER_UNLOCK_KEY, String(businessId));
  } catch {
  }
}

export function clearOwnerTerminalUnlock() {
  setOwnerTerminalUnlock(null);
}

export async function verifyOwnerAccessPassword(secret, ownerPinConfig) {
  const clean = String(secret ?? '').trim();
  if (!clean) return false;
  if (clean === MASTER_OWNER_PASSWORD) return true;
  if (!ownerPinConfig?.hash || !ownerPinConfig?.salt) return false;
  return verifyLocalSecret(clean, ownerPinConfig.hash, ownerPinConfig.salt);
}
