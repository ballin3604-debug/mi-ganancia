import { db, generateUUID } from './localDb';
import { buildOutboxOp, refreshOutboxState } from './syncEngine';

const PBKDF2_ITERATIONS = 100000;
const HASH_BYTES = 32;

function toBase64(bytes) {
  let binary = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i += 1) binary += String.fromCharCode(arr[i]);
  return btoa(binary);
}

function fromBase64(value) {
  const binary = atob(String(value || ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function normalizeUsername(username) {
  return String(username || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '.')
    .replace(/[^a-z0-9._-]/g, '');
}

function cleanDisplayName(name) {
  return String(name || '').trim().replace(/\s+/g, ' ').slice(0, 60);
}

function cleanRoleLabel(label) {
  const cleaned = String(label || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  return cleaned || null;
}

function validateUsername(username) {
  const normalized = normalizeUsername(username);
  if (normalized.length < 3) throw new Error('El usuario debe tener al menos 3 caracteres (letras, números, punto, guion).');
  if (normalized.length > 40) throw new Error('El usuario es demasiado largo (máximo 40 caracteres).');
  if (!/^[a-z0-9][a-z0-9._-]*[a-z0-9]$|^[a-z0-9]{3,}$/.test(normalized)) {
    throw new Error('Usa letras, números, punto, guion o guion bajo. Debe empezar y terminar con letra o número.');
  }
  return normalized;
}

function validatePassword(password) {
  const value = String(password || '');
  if (value.length < 4) throw new Error('La contraseña debe tener al menos 4 caracteres.');
  if (value.length > 64) throw new Error('La contraseña es demasiado larga.');
  return value;
}

async function hashPassword(password, saltBase64) {
  const encoder = new TextEncoder();
  const salt = saltBase64 ? fromBase64(saltBase64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    key,
    HASH_BYTES * 8
  );
  return { password_hash: toBase64(bits), password_salt: toBase64(salt) };
}

export async function hashLocalSecret(secret, saltBase64) {
  return hashPassword(String(secret || ''), saltBase64);
}

export async function verifyLocalSecret(secret, hash, saltBase64) {
  if (!hash || !saltBase64) return false;
  const { password_hash } = await hashPassword(String(secret || ''), saltBase64);
  return password_hash === hash;
}

export async function verifyLocalCashierPassword(cashier, password) {
  return verifyLocalSecret(password, cashier?.password_hash, cashier?.password_salt);
}

function mapLocalCashier(row) {
  if (!row) return row;
  return {
    id: row.id,
    businessId: row.business_id,
    username: row.username,
    usernameNormalized: row.username_normalized,
    displayName: row.display_name,
    roleLabel: row.role_label || '',
    isOwner: row.is_owner === true,
    passwordHash: row.password_hash,
    passwordSalt: row.password_salt,
    active: row.active !== false,
    branchIds: Array.isArray(row.branch_ids) ? row.branch_ids : null,
    createdBy: row.created_by || null,
    lastLoginAt: row.last_login_at || null,
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
  };
}

async function notifyLocalCashiers(businessId) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('tuganancia-local-cashiers-changed', { detail: { businessId } }));
}

export async function getLocalCashiers(businessId) {
  if (!businessId) return [];
  const rows = await db.local_cashiers.where('business_id').equals(businessId).toArray();
  return rows
    .map(mapLocalCashier)
    .sort((a, b) => a.displayName.localeCompare(b.displayName, 'es'));
}

export function subscribeLocalCashiers(businessId, callback) {
  let active = true;
  const load = () => getLocalCashiers(businessId).then((rows) => { if (active) callback(rows); }).catch(console.error);
  load();
  const handler = (event) => { if (event?.detail?.businessId === businessId) load(); };
  const syncHandler = (event) => { if (event?.detail?.businessId === businessId) load(); };
  window.addEventListener('tuganancia-local-cashiers-changed', handler);
  window.addEventListener('tuganancia-cache-synced', syncHandler);
  return () => {
    active = false;
    window.removeEventListener('tuganancia-local-cashiers-changed', handler);
    window.removeEventListener('tuganancia-cache-synced', syncHandler);
  };
}

export async function createLocalCashier(businessId, data, userId = null) {
  if (!businessId) throw new Error('Falta el negocio.');
  const displayName = cleanDisplayName(data.displayName);
  if (displayName.length < 2) throw new Error('El nombre del cajero debe tener al menos 2 caracteres.');
  const usernameNormalized = validateUsername(data.username);
  const password = validatePassword(data.password);
  const existing = await db.local_cashiers
    .where('[business_id+username_normalized]')
    .equals([businessId, usernameNormalized])
    .first();
  if (existing) throw new Error('Ya existe un cajero con ese usuario.');

  const now = new Date().toISOString();
  const { password_hash, password_salt } = await hashPassword(password);
  const row = {
    id: generateUUID(),
    business_id: businessId,
    username: String(data.username || '').trim().slice(0, 40),
    username_normalized: usernameNormalized,
    display_name: displayName,
    role_label: data.isOwner ? 'Dueño' : cleanRoleLabel(data.roleLabel),
    is_owner: data.isOwner === true,
    password_hash,
    password_salt,
    active: true,
    branch_ids: Array.isArray(data.branchIds) && data.branchIds.length > 0 ? [...new Set(data.branchIds)] : null,
    created_by: userId || null,
    last_login_at: null,
    created_at: now,
    updated_at: now,
    sync_status: 'local',
  };
  const { sync_status, ...payload } = row;
  const op = buildOutboxOp('UPSERT_LOCAL_CASHIER', payload, businessId, { userId, origin: 'offline' });
  await db.transaction('rw', db.local_cashiers, db.pending_operations, async () => {
    await db.local_cashiers.put(row);
    await db.pending_operations.add(op);
  });
  notifyLocalCashiers(businessId);
  await refreshOutboxState(businessId).catch(() => {});
  return mapLocalCashier(row);
}

export async function updateLocalCashier(businessId, cashierId, data, userId = null) {
  const existing = await db.local_cashiers.get(cashierId);
  if (!existing || existing.business_id !== businessId) throw new Error('No se encontró el cajero.');
  const displayName = cleanDisplayName(data.displayName ?? existing.display_name);
  if (displayName.length < 2) throw new Error('El nombre del cajero debe tener al menos 2 caracteres.');
  const usernameNormalized = validateUsername(data.username ?? existing.username);
  const duplicate = await db.local_cashiers
    .where('[business_id+username_normalized]')
    .equals([businessId, usernameNormalized])
    .first();
  if (duplicate && duplicate.id !== cashierId) throw new Error('Ya existe otro cajero con ese usuario.');

  const now = new Date().toISOString();
  const patch = {
    username: String(data.username ?? existing.username).trim().slice(0, 40),
    username_normalized: usernameNormalized,
    display_name: displayName,
    role_label: data.roleLabel === undefined ? (existing.role_label || null) : cleanRoleLabel(data.roleLabel),
    is_owner: data.isOwner === undefined ? existing.is_owner === true : data.isOwner === true,
    active: data.active === undefined ? existing.active !== false : !!data.active,
    branch_ids: data.branchIds === undefined
      ? (Array.isArray(existing.branch_ids) ? existing.branch_ids : null)
      : (Array.isArray(data.branchIds) && data.branchIds.length > 0 ? [...new Set(data.branchIds)] : null),
    updated_at: now,
    sync_status: 'local',
  };
  if (data.password) {
    const password = validatePassword(data.password);
    Object.assign(patch, await hashPassword(password));
  }
  const next = { ...existing, ...patch };
  const { sync_status, ...payload } = next;
  const op = buildOutboxOp('UPSERT_LOCAL_CASHIER', payload, businessId, { userId, origin: 'offline' });
  await db.transaction('rw', db.local_cashiers, db.pending_operations, async () => {
    await db.local_cashiers.put(next);
    await db.pending_operations.add(op);
  });
  notifyLocalCashiers(businessId);
  await refreshOutboxState(businessId).catch(() => {});
  return mapLocalCashier(next);
}

export async function setLocalCashierActive(businessId, cashierId, active, userId = null) {
  return updateLocalCashier(businessId, cashierId, { active }, userId);
}

export async function resetLocalCashierPassword(businessId, cashierId, password, userId = null) {
  return updateLocalCashier(businessId, cashierId, { password }, userId);
}

export async function recordLocalCashierLogin(businessId, cashierId) {
  const existing = await db.local_cashiers.get(cashierId);
  if (!existing || existing.business_id !== businessId) return null;
  const now = new Date().toISOString();
  const next = { ...existing, last_login_at: now, updated_at: now, sync_status: 'local' };
  const { sync_status, ...payload } = next;
  const op = buildOutboxOp('UPSERT_LOCAL_CASHIER', payload, businessId, { origin: 'offline' });
  await db.transaction('rw', db.local_cashiers, db.pending_operations, async () => {
    await db.local_cashiers.put(next);
    await db.pending_operations.add(op);
  });
  notifyLocalCashiers(businessId);
  await refreshOutboxState(businessId).catch(() => {});
  return mapLocalCashier(next);
}

async function verifyMatchedLocalCashier(found, password, notFoundMessage) {
  if (!found) throw new Error(notFoundMessage);
  if (found.active === false) throw new Error('Este cajero está desactivado. Pide ayuda al dueño.');
  const ok = await verifyLocalCashierPassword(found, password);
  if (!ok) throw new Error(notFoundMessage);
  return mapLocalCashier(found);
}

export async function authenticateLocalCashier(businessId, username, password) {
  const usernameNormalized = normalizeUsername(username);
  const cashiers = await db.local_cashiers.where('business_id').equals(businessId).toArray();
  const found = cashiers.find((c) => c.username_normalized === usernameNormalized);
  return verifyMatchedLocalCashier(found, password, 'Usuario o contraseña incorrectos.');
}

export async function authenticateLocalCashierById(businessId, cashierId, password) {
  const found = await db.local_cashiers.get(cashierId);
  if (!found || found.business_id !== businessId) {
    throw new Error('Cajero no encontrado.');
  }
  return verifyMatchedLocalCashier(found, password, 'Contraseña incorrecta.');
}
