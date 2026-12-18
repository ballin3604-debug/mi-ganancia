/**
 * Formato de impresión del recibo.
 *
 * Se guarda por negocio en este dispositivo, porque la impresora puede variar,
 * pero la preferencia no debe contaminar otros negocios de la misma app.
 *
 * La categoría del negocio define el formato por defecto. Así una agencia de
 * licorería imprime A4 desde el primer día, sin afectar a la licorería
 * minorista que ya tenía configurado su ticket térmico.
 */

import { readLastBusinessId, rememberLastBusinessId, scopedStorageKey } from './businessScopedStorage';

const STORAGE_KEY = 'mg_receipt_format';
const CATEGORY_KEY = 'mg_receipt_format_category';

export const RECEIPT_FORMATS = {
  THERMAL: 'thermal',
  SHEET: 'sheet',
};

export const RECEIPT_FORMAT_LABELS = {
  [RECEIPT_FORMATS.THERMAL]: 'Ticket térmico (80mm)',
  [RECEIPT_FORMATS.SHEET]: 'Recibo en hoja (carta / A4)',
};

function normalizeFormat(format, fallback = RECEIPT_FORMATS.THERMAL) {
  if (format === RECEIPT_FORMATS.SHEET) return RECEIPT_FORMATS.SHEET;
  if (format === RECEIPT_FORMATS.THERMAL) return RECEIPT_FORMATS.THERMAL;
  return fallback === RECEIPT_FORMATS.SHEET ? RECEIPT_FORMATS.SHEET : RECEIPT_FORMATS.THERMAL;
}

function readLegacyReceipt(category, fallback) {
  const saved = localStorage.getItem(STORAGE_KEY);
  const savedCategory = localStorage.getItem(CATEGORY_KEY);
  if (category && savedCategory && savedCategory !== category) return fallback;
  if (category && !savedCategory && fallback === RECEIPT_FORMATS.SHEET) return fallback;
  if (saved === RECEIPT_FORMATS.SHEET || saved === RECEIPT_FORMATS.THERMAL) return saved;
  return fallback;
}

function migrateLegacyReceipt(businessId, category, fallback) {
  const legacy = localStorage.getItem(STORAGE_KEY);
  const legacyCategory = localStorage.getItem(CATEGORY_KEY);
  if (legacy === null && legacyCategory === null) return null;
  const last = readLastBusinessId();
  if (last && last !== String(businessId)) return null;
  const resolved = readLegacyReceipt(category, fallback);
  localStorage.setItem(scopedStorageKey(STORAGE_KEY, businessId), resolved);
  if (legacyCategory) localStorage.setItem(scopedStorageKey(CATEGORY_KEY, businessId), legacyCategory);
  else if (category) localStorage.setItem(scopedStorageKey(CATEGORY_KEY, businessId), category);
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(CATEGORY_KEY);
  rememberLastBusinessId(businessId);
  return resolved;
}

export function getReceiptFormat(defaultFormat = RECEIPT_FORMATS.THERMAL, category = '', businessId = null) {
  const fallback = normalizeFormat(defaultFormat);
  try {
    if (!businessId) {
      return readLegacyReceipt(category, fallback);
    }
    const key = scopedStorageKey(STORAGE_KEY, businessId);
    const catKey = scopedStorageKey(CATEGORY_KEY, businessId);
    const saved = localStorage.getItem(key);
    const savedCategory = localStorage.getItem(catKey);
    if (saved === null && savedCategory === null) {
      const migrated = migrateLegacyReceipt(businessId, category, fallback);
      if (migrated !== null) return migrated;
    }
    if (category && savedCategory && savedCategory !== category) return fallback;
    if (category && !savedCategory && fallback === RECEIPT_FORMATS.SHEET) return fallback;
    if (saved === RECEIPT_FORMATS.SHEET || saved === RECEIPT_FORMATS.THERMAL) {
      return saved;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function setReceiptFormat(format, category = '', businessId = null) {
  try {
    const value = normalizeFormat(format);
    if (!businessId) {
      localStorage.setItem(STORAGE_KEY, value);
      if (category) localStorage.setItem(CATEGORY_KEY, category);
      return;
    }
    localStorage.setItem(scopedStorageKey(STORAGE_KEY, businessId), value);
    if (category) localStorage.setItem(scopedStorageKey(CATEGORY_KEY, businessId), category);
    rememberLastBusinessId(businessId);
  } catch {
    // Modo privado o almacenamiento lleno: se sigue usando el formato por defecto.
  }
}
