export const LAST_BUSINESS_KEY = 'mg_last_business_id';

function canUseStorage() {
  return typeof window !== 'undefined' && !!window.localStorage;
}

export function rememberLastBusinessId(businessId) {
  if (!canUseStorage() || !businessId) return;
  try { window.localStorage.setItem(LAST_BUSINESS_KEY, String(businessId)); } catch {}
}

export function readLastBusinessId() {
  if (!canUseStorage()) return null;
  try { return window.localStorage.getItem(LAST_BUSINESS_KEY) || null; } catch { return null; }
}

export function scopedStorageKey(baseKey, businessId) {
  const id = businessId ? String(businessId) : '__nobusiness__';
  return `${baseKey}:${id}`;
}

export function readScopedStorage(baseKey, businessId) {
  if (!canUseStorage()) return null;
  const key = scopedStorageKey(baseKey, businessId);
  try {
    const scoped = window.localStorage.getItem(key);
    if (scoped !== null) return scoped;
    // Migración única: la preferencia global vieja se asigna solo al último/actual negocio.
    const legacy = window.localStorage.getItem(baseKey);
    if (legacy === null) return null;
    const last = readLastBusinessId();
    const hasRealBusiness = !!businessId;
    if (!hasRealBusiness) {
      // Sin negocio: usa/migra a scope nobusiness para no contaminar negocios reales.
      window.localStorage.setItem(key, legacy);
      window.localStorage.removeItem(baseKey);
      return legacy;
    }
    if (!last || last === String(businessId)) {
      window.localStorage.setItem(key, legacy);
      window.localStorage.removeItem(baseKey);
      rememberLastBusinessId(businessId);
      return legacy;
    }
    return null;
  } catch {
    return null;
  }
}

export function writeScopedStorage(baseKey, businessId, value) {
  if (!canUseStorage()) return;
  const key = scopedStorageKey(baseKey, businessId);
  try {
    window.localStorage.setItem(key, String(value));
    if (businessId) rememberLastBusinessId(businessId);
  } catch {}
}

export function removeScopedStorage(baseKey, businessId) {
  if (!canUseStorage()) return;
  const key = scopedStorageKey(baseKey, businessId);
  try { window.localStorage.removeItem(key); } catch {}
}
