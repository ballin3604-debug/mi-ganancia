import { readScopedStorage, writeScopedStorage } from '../utils/businessScopedStorage';

export const DEMO_MODE_STORAGE_KEY = 'mg_demo_mode';

export function readStoredDemoMode(businessId) {
  try {
    const raw = readScopedStorage(DEMO_MODE_STORAGE_KEY, businessId);
    return raw === '1' || raw === 'true';
  } catch {
    return false;
  }
}

export function persistDemoMode(enabled, businessId) {
  const next = Boolean(enabled);
  try {
    writeScopedStorage(DEMO_MODE_STORAGE_KEY, businessId, next ? '1' : '0');
  } catch {
  }
  return next;
}
