import { assertSupabase, isSupabaseConfigured } from './supabaseClient';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config/environment';
import { db, generateUUID } from './localDb';
import { applyLocalDataReset, applyLocalOperationsReset } from './localReset';
import { isDataImageUrl, uploadDataUrlToStorage } from './mediaStorage';

export function getDeviceId() {
  try {
    if (typeof localStorage === 'undefined') return null;
    let deviceId = localStorage.getItem('mg-device-id');
    if (!deviceId) {
      deviceId = generateUUID();
      localStorage.setItem('mg-device-id', deviceId);
    }
    return deviceId;
  } catch {
    return null;
  }
}

let online = navigator.onLine;
let pendingCount = 0;
let errorCount = 0;
let syncPromise = null;
let syncRequested = false;
let liveSalesPromise = null;
let liveSalesRequested = false;
let liveSalesTimer = null;
let syncBroadcast = null;
let realtimeSubscribed = false;
let lastLiveSyncAt = 0;
const listeners = new Set();

const POLL_INTERVAL_MS = 60000;
const LIVE_SALES_POLL_MS = 15000;
const LIVE_SALES_REALTIME_FALLBACK_MS = 90000;
const FULL_SYNC_INTERVAL_MS = 5 * 60 * 1000;
const PAGE_SIZE = 1000;

function getSyncBroadcast() {
  if (syncBroadcast !== null || typeof BroadcastChannel === 'undefined') return syncBroadcast;
  try {
    syncBroadcast = new BroadcastChannel('tuganancia-sync');
  } catch {
    syncBroadcast = undefined;
  }
  return syncBroadcast;
}

export function emitCacheSynced(businessId, broadcast = true) {
  if (!businessId) return;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('tuganancia-cache-synced', { detail: { businessId } }));
  }
  if (broadcast) broadcastSyncEvent(businessId);
}

export function broadcastSyncEvent(businessId) {
  if (!businessId) return;
  try {
    getSyncBroadcast()?.postMessage({ type: 'cache-synced', businessId });
  } catch {
  }
}

export async function checkOnlineStatus() {
  if (!navigator.onLine) return false;
  // Si el guard de entorno falló (por ejemplo, ref de staging distinto), no
  // se lee la URL ni se hace el ping: evita cualquier fuga hacia producción.
  if (!isSupabaseConfigured) return false;
  try {
    const url = SUPABASE_URL;
    const anonKey = SUPABASE_ANON_KEY;
    if (!url || !anonKey) return false;

    // Fast ping using HEAD method on a lightweight table (fully CORS enabled)
    const pingUrl = `${url}/rest/v1/products?select=id&limit=1`;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
    try {
      const response = await fetch(pingUrl, {
        method: 'HEAD',
        headers: {
          'apikey': anonKey,
          'Authorization': `Bearer ${anonKey}`
        },
        cache: 'no-store',
        signal: controller ? controller.signal : undefined,
      });
      return response.ok || response.status === 200 || response.status === 206;
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch (err) {
    console.error('checkOnlineStatus: Ping failed with exception:', err);
    return false;
  }
}

// Ops sin business_id son de antes de este fix (quedan huérfanas de otro modo);
// se cuentan/procesan igual para no perderlas, pero nunca se filtra la cola de
// UN negocio con datos de otro negocio conocido.
function belongsToBusiness(op, businessId) {
  return !op.business_id || op.business_id === businessId;
}

export function attachSaleItemBusinessIds(sales, saleItems) {
  const businessBySaleId = new Map(sales.map((sale) => [sale.id, sale.business_id]));
  return saleItems.map((item) => {
    const saleBusinessId = businessBySaleId.get(item.sale_id);
    if (!saleBusinessId) {
      throw new Error('Una línea de venta sincronizada no tiene una venta padre con negocio.');
    }
    if (item.business_id && item.business_id !== saleBusinessId) {
      throw new Error('El negocio de una línea no coincide con el negocio de su venta.');
    }
    return { ...item, business_id: saleBusinessId };
  });
}

async function updatePendingCount(businessId) {
  const allOps = await db.pending_operations.toArray();
  const scoped = businessId ? allOps.filter((op) => belongsToBusiness(op, businessId)) : allOps;
  const nextPending = scoped.filter((op) => op.status === 'pending').length;
  const nextError = scoped.filter((op) => op.status === 'error').length;
  const changed = nextPending !== pendingCount || nextError !== errorCount;
  pendingCount = nextPending;
  errorCount = nextError;
  if (changed) notifyListeners();
}

// Fuerza a releer la cola real de IndexedDB y actualiza el badge. Sirve para
// cuando otra pestaña/dispositivo ya procesó la cola y este contador quedó
// viejo en memoria (el panel mostraba "32 por sincronizar" con la cola vacía).
export async function refreshSyncStatus(businessId) {
  await updatePendingCount(businessId);
}

function notifyListeners() {
  listeners.forEach((callback) => callback({ online, pendingCount, errorCount }));
}

export function subscribeSyncStatus(callback) {
  listeners.add(callback);
  callback({ online, pendingCount, errorCount });
  return () => listeners.delete(callback);
}

// Periodically monitor connection with ping check
export async function initializeSyncEngine(businessId) {
  await updatePendingCount(businessId);

  const handleConnectivityChange = async () => {
    online = await checkOnlineStatus();
    notifyListeners();
    if (online) {
      triggerSync(businessId, { skipOnlineCheck: true });
    }
  };

  window.addEventListener('online', handleConnectivityChange);
  window.addEventListener('offline', handleConnectivityChange);

  // Periodic ping interval (fallback: el sync incremental ya es barato)
  const intervalId = setInterval(async () => {
    const prevOnline = online;
    online = await checkOnlineStatus();
    if (online !== prevOnline) {
      notifyListeners();
    }
    if (online) {
      triggerSync(businessId, { skipOnlineCheck: true });
    }
  }, POLL_INTERVAL_MS);

  const handleVisibility = () => {
    if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
    checkOnlineStatus().then((isOn) => {
      online = isOn;
      notifyListeners();
      if (isOn) {
        syncLiveSalesFromServer(businessId);
        triggerSync(businessId, { skipOnlineCheck: true });
      }
    });
  };
  const handleFocus = () => {
    if (!online && typeof navigator !== 'undefined' && navigator.onLine === false) return;
    syncLiveSalesFromServer(businessId);
  };
  const liveIntervalId = setInterval(() => {
    if (!online || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
    if (realtimeSubscribed && (Date.now() - lastLiveSyncAt) < LIVE_SALES_REALTIME_FALLBACK_MS) return;
    syncLiveSalesFromServer(businessId);
  }, LIVE_SALES_POLL_MS);

  const channel = getSyncBroadcast();
  const handleBroadcastMessage = (event) => {
    const data = event?.data;
    if (data?.type === 'cache-synced' && data?.businessId === businessId) {
      emitCacheSynced(businessId, false);
    }
  };
  channel?.addEventListener?.('message', handleBroadcastMessage);

  const unsubRealtime = subscribeBusinessRealtime(businessId);

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibility);
  }
  window.addEventListener('focus', handleFocus);

  handleConnectivityChange();

  return () => {
    window.removeEventListener('online', handleConnectivityChange);
    window.removeEventListener('offline', handleConnectivityChange);
    window.removeEventListener('focus', handleFocus);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibility);
    }
    channel?.removeEventListener?.('message', handleBroadcastMessage);
    clearInterval(intervalId);
    clearInterval(liveIntervalId);
    unsubRealtime?.();
  };
}

// Construye el registro del outbox sin escribirlo — para que un caller con
// múltiples escrituras relacionadas (p.ej. registrar una venta: venta + items
// + stock) pueda incluirlo en su propia transacción Dexie y así o se guarda
// todo junto, o no se guarda nada. Ver refreshOutboxState/enqueueOperation.
export function buildOutboxOp(operationType, payload, businessId, { userId = null, branchId = null, origin = 'offline' } = {}) {
  return {
    id: generateUUID(),
    operation_type: operationType,
    payload,
    business_id: businessId,
    status: 'pending',
    created_at: new Date().toISOString(),
    retry_count: 0,
    last_attempt_at: null,
    created_by: userId,
    branch_id: branchId,
    device_id: getDeviceId(),
    origin,
    server_confirmed_at: null,
  };
}

// Refresca el contador visible y dispara un intento de sync — para usar
// después de agregar una op al outbox por fuera de enqueueOperation (dentro
// de una transacción propia).
export async function refreshOutboxState(businessId) {
  await updatePendingCount(businessId);
  triggerSync(businessId);
}

export async function enqueueOperation(operationType, payload, businessId, meta = {}) {
  const op = buildOutboxOp(operationType, payload, businessId, meta);
  await db.pending_operations.add(op);
  requestBackgroundSync();
  await refreshOutboxState(businessId);
}

// Solicita Background Sync cuando el navegador lo soporte. Es un mejorador
// opcional: si no está disponible, el fallback de sincronización al abrir /
// recuperar conexión / volver a primer plano sigue funcionando.
function requestBackgroundSync() {
  if (typeof navigator === 'undefined' || !navigator.serviceWorker) return;
  try {
    navigator.serviceWorker.ready.then((registration) => {
      if (registration.sync) {
        registration.sync.register('tuganancia-sync').catch(() => {
          // Permission denied or unsupported: ignore, fallback will handle it.
        });
      }
    });
  } catch {
    // Ignore in environments without service worker support.
  }
}

function getErrorText(err) {
  if (typeof err === 'string') return err.toLowerCase();
  if (!err || typeof err !== 'object') return '';
  return [
    err.name, err.code, err.message, err.details, err.hint,
    err.cause?.name, err.cause?.code, err.cause?.message, err.cause?.details,
    err.error?.name, err.error?.code, err.error?.message, err.error?.details,
  ].filter((value) => value !== undefined && value !== null && value !== '').join(' ').toLowerCase();
}

function getErrorCodes(err) {
  if (!err || typeof err !== 'object') return [];
  return [
    err.code, err.status, err.statusCode,
    err.cause?.code, err.cause?.status, err.cause?.statusCode,
    err.error?.code, err.error?.status, err.error?.statusCode,
  ].filter((value) => value !== undefined && value !== null && value !== '')
    .map((value) => String(value).toUpperCase());
}

export function isNetworkError(err) {
  const codes = getErrorCodes(err);
  const networkCodes = [
    '0', '408', 'ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN',
    'ETIMEDOUT', 'ERR_NETWORK', 'ERR_INTERNET_DISCONNECTED',
    'ERR_CONNECTION_RESET', 'ERR_CONNECTION_REFUSED', 'ERR_NAME_NOT_RESOLVED',
    'NETWORK_ERROR',
  ];
  if (codes.some((code) => networkCodes.includes(code))) return true;
  return /failed to fetch|fetch failed|network\s*error|networkerror|network request failed|timeout|timed out|socket hang up|load failed|offline|sin conexi[oó]n|no connection|no internet|\bcors\b|cross[- ]origin/.test(getErrorText(err));
}

export function isAuthError(err) {
  const codes = getErrorCodes(err);
  if (codes.includes('PGRST301') || codes.includes('401')) return true;
  return /jwt expired|jwt expirado|expired jwt|invalid jwt|jwt inv[aá]lido|invalid session|sesi[oó]n inv[aá]lida|session expired|sesi[oó]n expirada|auth session missing|invalid refresh token|refresh token not found|unauthorized|no autorizado/.test(getErrorText(err));
}

export function isPermanentError(err) {
  if (isNetworkError(err) || isAuthError(err)) return false;
  const permanentCodes = [
    '23505', '23502', '23503', '23514', 'P0001', '22P02',
    '42883', 'PGRST202', '42P01', '42501',
  ];
  const codes = getErrorCodes(err);
  if (codes.includes('PGRST204')) return false;
  if (codes.some((code) => permanentCodes.includes(code))) return true;
  return /duplicate key value violates unique constraint|violates (?:not-null|foreign key|check) constraint|constraint violation|violates row-level security policy|permission denied|invalid input syntax|invalid text representation|datos inv[aá]lidos|could not find the function|function[\s\S]*does not exist|relation[\s\S]*does not exist|table[\s\S]*does not exist|no existe la funci[oó]n|no existe la tabla/.test(getErrorText(err));
}

export function isRetryableError(err) {
  return !isPermanentError(err);
}

function isLegacyNegativeStockError(op) {
  if (op.status !== 'error' || op.auto_recovered) return false;
  if (op.operation_type !== 'REGISTER_SALE' && op.operation_type !== 'REGISTER_PRESENTATION_SALE') return false;
  return /stock no puede ser negativo|dejar[ií]a stock negativo/i.test(op.error_details || '');
}

export async function getPendingOperations(businessId, status = null) {
  const allOps = await db.pending_operations.orderBy('created_at').toArray();
  const scoped = businessId ? allOps.filter((op) => belongsToBusiness(op, businessId)) : allOps;
  return status === null ? scoped : scoped.filter((op) => op.status === status);
}

// Estado resumido para el latido del Vigía: cola real de IndexedDB y último
// error, sin exponer los payloads de las operaciones.
export async function getSyncHealthSnapshot(businessId) {
  const allOps = await db.pending_operations.toArray();
  const scoped = businessId ? allOps.filter((op) => belongsToBusiness(op, businessId)) : allOps;
  const errors = scoped
    .filter((op) => op.status === 'error')
    .sort((a, b) => new Date(b.last_attempt_at || b.created_at || 0) - new Date(a.last_attempt_at || a.created_at || 0));
  const latestError = errors[0] || null;
  const state = businessId ? await db.sync_state.get(businessId) : null;

  return {
    pendingCount: scoped.filter((op) => op.status === 'pending' || op.status === 'syncing').length,
    errorCount: errors.length,
    lastError: latestError?.error_details || null,
    lastErrorAt: latestError?.last_attempt_at || latestError?.created_at || null,
    lastSyncAt: state?.last_sync_at || null,
  };
}

async function runSyncOnce(businessId, { skipOnlineCheck = false } = {}) {
  try {
    const isOnline = skipOnlineCheck ? true : await checkOnlineStatus();
    if (!isOnline) return;

    const allOps = await db.pending_operations.orderBy('created_at').toArray();
    const ops = allOps.filter((op) => belongsToBusiness(op, businessId));

    for (const op of ops) {
      if (op.status === 'error') {
        if (!isLegacyNegativeStockError(op)) continue; // Skip permanently failed operations
        // Este error lo producía el trigger viejo de stock. La migración ya
        // permite sincronizar la venta, así que se reintenta una sola vez.
        await db.pending_operations.update(op.id, {
          status: 'pending',
          retry_count: 0,
          last_attempt_at: null,
          error_details: null,
          auto_recovered: true,
        });
        op.status = 'pending';
        op.retry_count = 0;
        op.last_attempt_at = null;
      }

      // Simple exponential backoff check
      if (op.retry_count > 0 && op.last_attempt_at) {
        const backoffSeconds = Math.min(Math.pow(2, op.retry_count) * 10, 300); // max 5 min
        const msSinceAttempt = Date.now() - new Date(op.last_attempt_at).getTime();
        if (msSinceAttempt < backoffSeconds * 1000) {
          continue; // Skip this cycle for this operation
        }
      }

      try {
        await db.pending_operations.update(op.id, { status: 'syncing' });
        await processOperation(op, businessId);
        await db.pending_operations.update(op.id, {
          status: 'confirmed',
          server_confirmed_at: new Date().toISOString(),
        });
        await updatePendingCount(businessId);
        await new Promise((resolve) => setTimeout(resolve, 50));
        await db.pending_operations.delete(op.id);
      } catch (err) {
        const errorMessage = err?.message || err?.details || err?.hint || (typeof err === 'string' ? err : JSON.stringify(err)) || 'Error de sincronización.';
        console.error(`[SyncEngine Error] Operation ${op.id} (${op.operation_type}) - Attempt ${(op.retry_count || 0) + 1}:`, errorMessage, err);
        
        const currentRetry = op.retry_count || 0;
        const nextRetry = currentRetry + 1;
        const nowStr = new Date().toISOString();
        const shouldRetry = !isPermanentError(err) && currentRetry < 5;

        await db.pending_operations.update(op.id, {
          status: shouldRetry ? 'pending' : 'error',
          retry_count: nextRetry,
          last_attempt_at: nowStr,
          error_details: errorMessage
        });
      }
      await updatePendingCount(businessId);
    }

    // Antes esto solo corría si processedAny era true, es decir, solo si
    // ESTE dispositivo tenía algo propio para enviar. Eso significa que un
    // dispositivo sin cambios pendientes (el caso normal) nunca volvía a
    // bajar cambios hechos en OTRO dispositivo hasta recargar la página.
    // Ahora se sincroniza siempre que haya conexión, haya o no ops propias.
    await syncCacheFromServer(businessId, { skipOnlineCheck: true });
  } catch (err) {
    console.error('Error during synchronization run:', err);
  } finally {
    // Cada pase (incluso el periódico, que antes no lo hacía) deja el badge
    // al día con la cola real. Si otra pestaña vació la cola, este contador
    // en memoria se corregía recién al agregar otra operación.
    try {
      await updatePendingCount(businessId);
    } catch (countErr) {
      console.warn('syncEngine: no se pudo refrescar el contador de pendientes:', countErr);
    }
  }
}

async function runSyncLoop(businessId, options = {}) {
  try {
    let firstPass = true;
    do {
      syncRequested = false;
      await runSyncOnce(businessId, firstPass ? options : {});
      firstPass = false;
      // Si otro evento (online, reintento manual, venta nueva) pidió sync
      // mientras este pase corría, se hace otro pase en vez de perderlo.
    } while (syncRequested);
  } finally {
    syncPromise = null;
  }
}

export function triggerSync(businessId, options = {}) {
  if (syncPromise) {
    syncRequested = true;
    return syncPromise;
  }
  syncPromise = runSyncLoop(businessId, options);
  return syncPromise;
}

// Espera a que terminen el pase actual y los que hayan quedado encolados.
export async function waitForSyncIdle() {
  while (syncPromise) {
    await syncPromise;
  }
}

export async function retryOperation(opId, businessId) {
  await db.pending_operations.update(opId, {
    status: 'pending',
    retry_count: 0,
    last_attempt_at: null,
    error_details: null
  });
  await updatePendingCount(businessId);
  triggerSync(businessId);
}

export async function discardOperation(opId, businessId) {
  await db.pending_operations.delete(opId);
  await updatePendingCount(businessId);
}

// ── Capacidades del servidor (migraciones SQL pendientes o no) ─────────
// Si el usuario aún no corrió una migración (barcode, presentaciones), las
// columnas no existen y el insert/update fallaría para SIEMPRE dejando la
// cola trabada. Probamos una vez por sesión y, si faltan, se recortan esas
// claves del payload: la app sigue sincronizando lo demás y gana fidelidad
// total en cuanto se corre el SQL.
let serverCaps = null;

async function getServerCaps() {
  if (serverCaps) return serverCaps;
  serverCaps = {
    productPres: true, productBarcode: true, productPresentations: true, productDish: true, productAvailable: true, productExpiry: true, itemPres: true, salesBranch: true,
    productPurchaseInfo: true,
    replenishmentPurchaseInfo: true,
    priceAlerts: true,
    branchTables: true,
    promotions: true,
    salesDiscount: true,
    supplyTables: true,
    cajaChicaTable: true,
    businessSettings: null, // null = aún no probado; objeto {col: true/false}
    expenseExtra: null,
    atomicTransfer: null, // null = no probado; true/false tras primer uso
    atomicStock: null,
    atomicSale: null,
  };
  try {
    const { error } = await assertSupabase().from('products').select('unit_label').limit(0);
    if (error) serverCaps.productPres = false;
  } catch {
    serverCaps.productPres = false;
  }
  try {
    const { error } = await assertSupabase().from('products').select('barcode').limit(0);
    if (error) serverCaps.productBarcode = false;
  } catch {
    serverCaps.productBarcode = false;
  }
  try {
    const { error } = await assertSupabase().from('products').select('presentations').limit(0);
    if (error) serverCaps.productPresentations = false;
  } catch {
    serverCaps.productPresentations = false;
  }
  try {
    const { error } = await assertSupabase().from('products').select('is_dish').limit(0);
    if (error) serverCaps.productDish = false;
  } catch {
    serverCaps.productDish = false;
  }
  try {
    const { error } = await assertSupabase().from('products').select('is_available').limit(0);
    if (error) serverCaps.productAvailable = false;
  } catch {
    serverCaps.productAvailable = false;
  }
  try {
    const { error } = await assertSupabase().from('products').select('expiry_date').limit(0);
    if (error) serverCaps.productExpiry = false;
  } catch {
    serverCaps.productExpiry = false;
  }
  try {
    const { error } = await assertSupabase().from('products').select('last_purchase_package_price').limit(0);
    if (error) serverCaps.productPurchaseInfo = false;
  } catch {
    serverCaps.productPurchaseInfo = false;
  }
  try {
    const { error } = await assertSupabase().from('replenishments').select('package_price').limit(0);
    if (error) serverCaps.replenishmentPurchaseInfo = false;
  } catch {
    serverCaps.replenishmentPurchaseInfo = false;
  }
  try {
    const { error } = await assertSupabase().from('purchase_price_alerts').select('id').limit(0);
    if (error) serverCaps.priceAlerts = false;
  } catch {
    serverCaps.priceAlerts = false;
  }
  try {
    const { error } = await assertSupabase().from('supplies').select('id').limit(0);
    if (error) serverCaps.supplyTables = false;
  } catch {
    serverCaps.supplyTables = false;
  }
  if (serverCaps.supplyTables) {
    try {
      const { error } = await assertSupabase().from('supply_replenishments').select('id').limit(0);
      if (error) serverCaps.supplyTables = false;
    } catch {
      serverCaps.supplyTables = false;
    }
  }
  try {
    const { error } = await assertSupabase().from('caja_chica').select('id').limit(0);
    if (error) serverCaps.cajaChicaTable = false;
  } catch {
    serverCaps.cajaChicaTable = false;
  }
  try {
    const { error } = await assertSupabase().from('sale_items').select('presentation').limit(0);
    if (error) serverCaps.itemPres = false;
  } catch {
    serverCaps.itemPres = false;
  }
  try {
    const { error } = await assertSupabase().from('sales').select('branch_id').limit(0);
    if (error) serverCaps.salesBranch = false;
  } catch {
    serverCaps.salesBranch = false;
  }
  try {
    const { error } = await assertSupabase().from('sales').select('discount_total').limit(0);
    if (error) serverCaps.salesDiscount = false;
  } catch {
    serverCaps.salesDiscount = false;
  }
  try {
    const { error } = await assertSupabase().from('promotions').select('id').limit(0);
    if (error) serverCaps.promotions = false;
  } catch {
    serverCaps.promotions = false;
  }
  // Tablas Fase 2: si no existen, todo lo de sedes se omite (local sigue válido).
  try {
    const { error } = await assertSupabase().from('branch_stock').select('branch_id').limit(0);
    if (error) serverCaps.branchTables = false;
  } catch {
    serverCaps.branchTables = false;
  }
  if (serverCaps.branchTables) {
    try {
      const { error } = await assertSupabase().from('transfers').select('id').limit(0);
      if (error) serverCaps.branchTables = false;
    } catch {
      serverCaps.branchTables = false;
    }
  }
  // Columnas opcionales de business_settings: se prueban una vez para poder
  // recortar ANTES del upsert en vez de reintentar a ciegas.
  try {
    serverCaps.businessSettings = await probeOptionalColumns('business_settings',
      ['legal_name', 'nit', 'city', 'address', 'footer_message', 'show_qr', 'sector_config']);
  } catch {
    serverCaps.businessSettings = null;
  }
  try {
    const cols = await probeOptionalColumns('expenses',
      ['payment_method', 'invoice_number', 'notes', 'alert_enabled', 'alert_date', 'alert_days_before']);
    serverCaps.expenseExtra = cols;
  } catch {
    serverCaps.expenseExtra = null;
  }
  if (!serverCaps.productPres || !serverCaps.productBarcode || !serverCaps.productPresentations || !serverCaps.productDish || !serverCaps.productAvailable || !serverCaps.productExpiry || !serverCaps.itemPres || !serverCaps.salesBranch || !serverCaps.productPurchaseInfo || !serverCaps.replenishmentPurchaseInfo || !serverCaps.priceAlerts || serverCaps.branchTables === false) {
    console.warn('syncEngine: columnas/tablas nuevas ausentes en el servidor, se sincroniza sin ellas. Corre el SQL de migración para fidelidad total.', serverCaps);
  }
  return serverCaps;
}

// Prueba qué columnas opcionales existen (true) sin traer datos.
async function probeOptionalColumns(table, cols) {
  const out = {};
  for (const c of cols) {
    try {
      const { error } = await assertSupabase().from(table).select(c).limit(0);
      out[c] = !error;
    } catch {
      out[c] = false;
    }
  }
  return out;
}

const NEW_PRES_KEYS = ['unit_label', 'pack_label', 'pack_price', 'pack_price_hot'];
const PURCHASE_INFO_KEYS = [
  'last_purchase_package_price',
  'last_purchase_package_factor',
  'last_purchase_supplier',
  'last_purchase_proforma_number',
  'last_purchase_at',
];

async function stripUnknownProductKeys(obj) {
  const caps = await getServerCaps();
  if (!obj || typeof obj !== 'object') return obj;
  if (caps.productPres && caps.productBarcode && caps.productPresentations && caps.productDish && caps.productAvailable && caps.productExpiry && caps.productPurchaseInfo) return obj;
  const copy = { ...obj };
  if (!caps.productPres) NEW_PRES_KEYS.forEach((k) => { delete copy[k]; });
  if (!caps.productBarcode) delete copy.barcode;
  if (!caps.productPresentations) delete copy.presentations;
  if (!caps.productDish) delete copy.is_dish;
  if (!caps.productAvailable) delete copy.is_available;
  if (!caps.productExpiry) delete copy.expiry_date;
  if (!caps.productPurchaseInfo) PURCHASE_INFO_KEYS.forEach((k) => { delete copy[k]; });
  return copy;
}

const REPLENISHMENT_PURCHASE_KEYS = [
  'package_price',
  'proforma_received_by',
  'proforma_discount',
];

async function stripUnknownReplenishmentKeys(obj) {
  const caps = await getServerCaps();
  if (!obj || typeof obj !== 'object') return obj;
  if (caps.replenishmentPurchaseInfo) return obj;
  const copy = { ...obj };
  REPLENISHMENT_PURCHASE_KEYS.forEach((k) => { delete copy[k]; });
  return copy;
}

// Recorte previo para business_settings: quita las keys que el servidor aún
// no tiene (migración pendiente) para que el upsert entre al primer intento.
async function stripUnknownBusinessSettingsKeys(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const caps = await getServerCaps();
  const known = caps.businessSettings;
  if (!known) return { ...obj };
  if (Object.values(known).every(Boolean)) return { ...obj };
  const copy = { ...obj };
  for (const [col, ok] of Object.entries(known)) {
    if (!ok) delete copy[col];
  }
  return copy;
}

async function stripUnknownExpenseKeys(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const caps = await getServerCaps();
  const known = caps.expenseExtra;
  if (!known) return { ...obj };
  if (Object.values(known).every(Boolean)) return { ...obj };
  const copy = { ...obj };
  for (const [col, ok] of Object.entries(known)) {
    if (!ok) delete copy[col];
  }
  return copy;
}

function isMissingColumnError(err) {
  const msg = String(err?.message || '').toLowerCase();
  return err?.code === 'PGRST204' || msg.includes('column') || msg.includes('columna');
}

function isMissingFunctionError(err) {
  const msg = String((err?.message || '') + ' ' + (err?.hint || '')).toLowerCase();
  const code = String(err?.code || '');
  return code === 'PGRST202' || code === '42883'
    || msg.includes('function') || msg.includes('could not find the function')
    || msg.includes('no existe la función') || msg.includes('does not exist');
}

function isBranchTablesMissingError(err) {
  const msg = String((err?.message || '') + ' ' + (err?.details || '') + ' ' + (err?.hint || '')).toLowerCase();
  return isMissingColumnError(err)
    || msg.includes('branch_stock') || msg.includes('transfers')
    || String(err?.code || '') === '42P01'; // undefined_table
}

// Un maybeSingle/select con error (red, RLS, sesión expirada) NO significa
// "no existe": se propaga para reintentar, nunca se asume 0 ni se sobrescribe.
function throwIfReadError(res, context) {
  if (res?.error) {
    const e = new Error(`${context}: ${res.error.message || 'error de lectura'}`);
    e.cause = res.error;
    e.code = res.error.code;
    throw e;
  }
  return res?.data;
}

// Sella en la venta del servidor el ahorro por promociones. Es ciego e
// idempotente: el RPC no conoce estas columnas y se actualizan después.
async function stampSaleDiscount(payload) {
  const discount = Number(payload?.extraFields?.discountTotal || 0);
  const details = payload?.extraFields?.promotionDetails;
  if (!(discount > 0) && !Array.isArray(details)) return;
  if ((await getServerCaps()).salesDiscount === false) return;
  try {
    const { error } = await assertSupabase()
      .from('sales')
      .update({
        discount_total: discount,
        promotion_details: Array.isArray(details) ? details : [],
      })
      .eq('id', payload.client_generated_id);
    if (error) {
      if (isMissingColumnError(error)) (await getServerCaps()).salesDiscount = false;
      else throw error;
    }
  } catch (err) {
    if (isMissingColumnError(err)) {
      (await getServerCaps()).salesDiscount = false;
      return;
    }
    throw err;
  }
}

async function stampSaleCustomerDocument(payload) {
  const extra = payload?.extraFields;
  if (!extra) return;
  const updateData = {};
  if (extra.customerId) updateData.customer_id = extra.customerId;
  if (extra.documentType === 'proforma' || extra.documentType === 'ticket') {
    updateData.document_type = extra.documentType;
  }
  if (extra.proformaNumber) updateData.proforma_number = String(extra.proformaNumber);
  if (extra.clientPhone) updateData.client_phone = String(extra.clientPhone);
  if (extra.clientAddress) updateData.client_address = String(extra.clientAddress);
  if (extra.saleNotes) updateData.sale_notes = String(extra.saleNotes);
  if (Object.keys(updateData).length === 0) return;
  if ((await getServerCaps()).salesCustomerDoc === false) return;
  try {
    const { error } = await assertSupabase()
      .from('sales')
      .update(updateData)
      .eq('id', payload.client_generated_id);
    if (error) {
      if (isMissingColumnError(error)) (await getServerCaps()).salesCustomerDoc = false;
      else if (error.code === '23503' && updateData.customer_id) {
        const { customer_id: _ignored, ...withoutFk } = updateData;
        if (Object.keys(withoutFk).length > 0) {
          const { error: retryErr } = await assertSupabase()
            .from('sales')
            .update(withoutFk)
            .eq('id', payload.client_generated_id);
          if (retryErr && !isMissingColumnError(retryErr)) throw retryErr;
        }
      } else throw error;
    }
  } catch (err) {
    if (isMissingColumnError(err)) {
      (await getServerCaps()).salesCustomerDoc = false;
      return;
    }
    throw err;
  }
}

async function resolveProductMedia(businessId, productId, data) {
  if (!data || !isDataImageUrl(data.image_url) || !businessId || !productId) return data;
  const uploadedUrl = await uploadDataUrlToStorage(data.image_url, `products/${businessId}/${productId}`);
  if (!uploadedUrl) return data;
  try {
    await db.products.update(productId, { image_url: uploadedUrl });
  } catch {
  }
  return { ...data, image_url: uploadedUrl };
}

async function resolveSettingsMedia(businessId, data) {
  if (!data || !businessId) return data;
  let next = data;
  let changed = false;
  const localPatch = {};
  if (isDataImageUrl(data.logo_data)) {
    const logoUrl = await uploadDataUrlToStorage(data.logo_data, `business/${businessId}/logo`);
    if (logoUrl) {
      next = { ...next, logo_data: logoUrl };
      localPatch.logo_data = logoUrl;
      changed = true;
    }
  }
  if (isDataImageUrl(data.qr_data)) {
    const qrUrl = await uploadDataUrlToStorage(data.qr_data, `business/${businessId}/qr`);
    if (qrUrl) {
      next = { ...next, qr_data: qrUrl };
      localPatch.qr_data = qrUrl;
      changed = true;
    }
  }
  if (changed) {
    try {
      await db.business_settings.update(businessId, localPatch);
    } catch {
    }
  }
  return next;
}

async function processOperation(op, businessId) {
  const { operation_type, payload } = op;

  switch (operation_type) {
    case 'ADD_PRODUCT': {
      const caps = await getServerCaps();
      if (payload.presentations !== undefined && !caps.productPresentations) {
        throw new Error('El servidor aún no tiene la migración de presentaciones configurables.');
      }
      const mediaPayload = await resolveProductMedia(businessId, payload.id, payload);
      const body = await stripUnknownProductKeys(mediaPayload);
      const { error } = await assertSupabase().from('products').insert(body);
      if (error) throw error;
      break;
    }
    case 'UPDATE_PRODUCT': {
      const { id, ...updateData } = payload;
      const caps = await getServerCaps();
      if (updateData.presentations !== undefined && !caps.productPresentations) {
        throw new Error('El servidor aún no tiene la migración de presentaciones configurables.');
      }
      const mediaPayload = await resolveProductMedia(businessId, id, updateData);
      const body = await stripUnknownProductKeys(mediaPayload);
      const { error } = await assertSupabase().from('products').update(body).eq('id', id);
      if (error) throw error;
      break;
    }
    case 'DELETE_PRODUCT': {
      const { error } = await assertSupabase().from('products').delete().eq('id', payload.id);
      if (error) throw error;
      break;
    }
    case 'ADD_PROMOTION': {
      if ((await getServerCaps()).promotions === false) break;
      const body = { ...payload };
      const { error } = await assertSupabase().from('promotions').insert(body);
      if (error) throw error;
      break;
    }
    case 'UPDATE_PROMOTION': {
      if ((await getServerCaps()).promotions === false) break;
      const { id, ...updateData } = payload;
      const { error } = await assertSupabase().from('promotions').update(updateData).eq('id', id);
      if (error) throw error;
      break;
    }
    case 'DELETE_PROMOTION': {
      if ((await getServerCaps()).promotions === false) break;
      const { error } = await assertSupabase().from('promotions').delete().eq('id', payload.id);
      if (error) throw error;
      break;
    }
    case 'SET_BRANCH_STOCK': {
      // Upsert tolerante del stock de una sede (Fase 2)
      try {
        const { error } = await assertSupabase().from('branch_stock').upsert({
          branch_id: payload.branch_id,
          product_id: payload.product_id,
          business_id: businessId,
          stock: Number(payload.stock || 0),
          updated_at: new Date().toISOString(),
        }, { onConflict: 'branch_id,product_id' });
        if (error) throw error;
      } catch (err) {
        if (isMissingColumnError(err) || String(err?.message || '').includes('branch_stock')) {
          const caps = await getServerCaps();
          caps.branchTables = false;
        } else throw err;
      }
      break;
    }
    case 'TRANSFER_STOCK': {
      // Traspaso ATÓMICO: un solo RPC con SELECT ... FOR UPDATE + idempotencia
      // por transfer_id. Sin read-modify-write del lado cliente: dos traspasos
      // concurrentes no se pisan porque Postgres serializa por row lock.
      // Ante error de lectura/red/RLS se lanza (reintenta), nunca se asume 0.
      const capsT = await getServerCaps();
      if (capsT.branchTables === false) break;
      try {
        const { error: rpcErr } = await assertSupabase().rpc('transfer_stock_atomico', {
          p_transfer_id: payload.transfer_id,
          p_business_id: businessId,
          p_product_id: payload.product_id,
          p_from_branch_id: payload.from_branch_id,
          p_to_branch_id: payload.to_branch_id,
          p_quantity: Number(payload.quantity || 0),
          p_created_by: payload.created_by || null,
        });
        if (!rpcErr) {
          capsT.atomicTransfer = true;
          break;
        }
        if (isBranchTablesMissingError(rpcErr)) {
          capsT.branchTables = false;
          break; // Fase 2 sin migrar: local sigue válido, nada que sincronizar.
        }
        if (isMissingFunctionError(rpcErr)) {
          capsT.atomicTransfer = false;
          // Sin RPC atómico NO se hace read-modify-write (perdería stock bajo
          // concurrencia y asumiría 0 ante errores de lectura). Se deja la op
          // pendiente hasta que corra la migración SQL.
          throw new Error('Falta RPC transfer_stock_atomico en el servidor (corre la migración SQL).');
        }
        throw rpcErr;
      } catch (err) {
        if (isBranchTablesMissingError(err)) {
          (await getServerCaps()).branchTables = false;
          break;
        }
        throw err;
      }
    }
    case 'REGISTER_PRESENTATION_SALE': {
      const { error } = await assertSupabase().rpc('registrar_venta_presentaciones', {
        p_client_generated_id: payload.client_generated_id,
        p_business_id: payload.business_id,
        p_client_name: payload.client_name,
        p_client_nit: payload.client_nit,
        p_payment_method: payload.payment_method,
        p_total: Number(payload.total),
        p_item_count: Number(payload.item_count || 0),
        p_seller_name: payload.seller_name || '',
        p_created_by: payload.created_by || null,
        p_items: payload.p_items,
        p_branch_id: payload.extraFields?.branchId || null,
      });
      if (error) {
        if (isMissingFunctionError(error)) {
          throw Object.assign(
            new Error('La venta configurable queda pendiente hasta que el servidor tenga la migración de presentaciones.'),
            { code: 'PRESENTATION_RPC_MISSING' },
          );
        }
        throw error;
      }
      if (payload.extraFields && (payload.extraFields.montoEfectivo !== undefined || payload.extraFields.montoQR !== undefined)) {
        const updateData = {};
        if (payload.extraFields.montoEfectivo !== undefined) updateData.monto_efectivo = Number(payload.extraFields.montoEfectivo);
        if (payload.extraFields.montoQR !== undefined) updateData.monto_qr = Number(payload.extraFields.montoQR);
        if (Object.keys(updateData).length > 0) {
          const { error: updateError } = await assertSupabase()
            .from('sales')
            .update(updateData)
            .eq('id', payload.client_generated_id);
          if (updateError && !isMissingColumnError(updateError)) throw updateError;
        }
      }
      try {
        await db.sales.update(payload.client_generated_id, { sync_status: 'confirmed' });
      } catch (confirmErr) {
        console.warn('syncEngine: no se pudo marcar venta configurable como confirmada:', confirmErr);
      }
      await stampSaleDiscount(payload);
      await stampSaleCustomerDocument(payload);
      break;
    }
    case 'REGISTER_SALE': {
      // 1. Idempotencia: un error de lectura (red/RLS/sesión) NO es "no existe".
      // Se propaga para reintentar; nunca se crea duplicado ni se asume stock.
      const existRes = await assertSupabase()
        .from('sales')
        .select('id')
        .eq('id', payload.client_generated_id)
        .maybeSingle();
      const existing = throwIfReadError(existRes, 'idempotencia de venta');

      // Solo se descuenta stock si el RPC realmente creó la venta ahora.
      // En reintentos (ya sincronizada) se omite para no descontar doble.
      let didCreate = false;
      // true si el RPC nuevo ya descontó TODO (base + sede) en una transacción.
      let stockYaDescontado = false;

      if (!existing) {
        const factors = Array.isArray(payload.p_factors) ? payload.p_factors : [];
        const branchId = payload.extraFields?.branchId || null;
        const baseArgs = {
          p_client_generated_id: payload.client_generated_id,
          p_business_id: payload.business_id,
          p_client_name: payload.client_name,
          p_client_nit: payload.client_nit,
          p_payment_method: payload.payment_method,
          p_total: Number(payload.total),
          p_item_count: Number(payload.item_count || 0),
          p_seller_name: payload.seller_name || '',
          p_created_by: payload.created_by || null,
          p_items: payload.p_items,
        };
        // 2a. Intento atómico total: venta + ítems + stock base + stock sede
        // en UNA transacción del servidor (row locks, sin lost update).
        const { error: atomicErr } = await assertSupabase().rpc('registrar_venta', {
          ...baseArgs,
          p_factors: factors,
          p_branch_id: branchId,
        });
        if (!atomicErr) {
          didCreate = true;
          stockYaDescontado = true;
          (await getServerCaps()).atomicSale = true;
        } else if (isMissingFunctionError(atomicErr)) {
          // Servidor con RPC viejo (sin p_factors/p_branch_id): venta vieja +
          // decrementos atómicos por helper (nunca read-modify-write).
          (await getServerCaps()).atomicSale = false;
          const { error: oldErr } = await assertSupabase().rpc('registrar_venta', baseArgs);
          if (oldErr) throw oldErr;
          didCreate = true;
          stockYaDescontado = false;
        } else if (isBranchTablesMissingError(atomicErr) && branchId) {
          // La parte de sede falló por tablas ausentes: reintentar sin sede.
          // La venta global igual debe crearse (local ya la tiene por sede).
          const { error: noBranchErr } = await assertSupabase().rpc('registrar_venta', {
            ...baseArgs,
            p_factors: factors,
            p_branch_id: null,
          });
          if (noBranchErr) {
            if (isMissingFunctionError(noBranchErr)) {
              const { error: oldErr2 } = await assertSupabase().rpc('registrar_venta', baseArgs);
              if (oldErr2) throw oldErr2;
            } else throw noBranchErr;
          }
          didCreate = true;
          stockYaDescontado = false;
          (await getServerCaps()).branchTables = false;
        } else {
          throw atomicErr;
        }

        // 2b. Servidor viejo: compensar paquetes + sede con RPCs atómicos
        // (UPDATE ... SET stock = stock - X). Sin lecturas previas: dos ventas
        // concurrentes se serializan por row lock y ninguna se pierde.
        if (didCreate && !stockYaDescontado) {
          const capsA = await getServerCaps();
          // Paquetes: el RPC viejo descontó `quantity` (paquetes); falta
          // qty×(factor−1) en unidades base.
          for (const f of factors) {
            const factor = Number(f.factor || 1);
            const qty = Number(f.quantity || 0);
            if (!(factor > 1 && qty > 0)) continue;
            const extra = qty * (factor - 1);
            try {
              const { error: decErr } = await assertSupabase().rpc('descontar_stock_atomico', {
                p_product_id: f.product_id,
                p_qty: extra,
              });
              if (!decErr) {
                capsA.atomicStock = true;
                continue;
              }
              if (isMissingFunctionError(decErr)) {
                capsA.atomicStock = false;
                // Sin helper atómico NO se hace read-modify-write: asumiría 0
                // ante errores de lectura y perdería ventas concurrentes.
                console.warn('syncEngine: falta RPC descontar_stock_atomico (corre la migración); se omite compensación de paquete para no corromper stock.', f.product_id);
                continue;
              }
              throw decErr;
            } catch (decErr) {
              if (isMissingFunctionError(decErr)) continue;
              throw decErr;
            }
          }
          // Sede: descuenta unidades base por producto (agregado).
          if (branchId && capsA.branchTables !== false) {
            const byProduct = {};
            for (const f of factors) {
              const pid = f.product_id;
              if (!pid) continue;
              byProduct[pid] = (byProduct[pid] || 0) + Number(f.quantity || 0) * Number(f.factor || 1);
            }
            // Sin p_factors (ventas viejas) se cae a p_items en unidades.
            if (Object.keys(byProduct).length === 0 && Array.isArray(payload.p_items)) {
              for (const it of payload.p_items) {
                if (!it.product_id) continue;
                byProduct[it.product_id] = (byProduct[it.product_id] || 0) + Number(it.quantity || 0);
              }
            }
            for (const [pid, baseQty] of Object.entries(byProduct)) {
              if (!(Number(baseQty) > 0)) continue;
              try {
                const { error: bsErr } = await assertSupabase().rpc('descontar_branch_stock_atomico', {
                  p_branch_id: branchId,
                  p_product_id: pid,
                  p_business_id: payload.business_id,
                  p_qty: Number(baseQty),
                });
                if (!bsErr) continue;
                if (isBranchTablesMissingError(bsErr)) {
                  (await getServerCaps()).branchTables = false;
                  break;
                }
                if (isMissingFunctionError(bsErr)) {
                  (await getServerCaps()).atomicStock = false;
                  console.warn('syncEngine: falta RPC descontar_branch_stock_atomico (corre la migración); se omite descuento por sede para no corromper stock.', pid);
                  break;
                }
                throw bsErr;
              } catch (bsErr) {
                if (isBranchTablesMissingError(bsErr)) {
                  (await getServerCaps()).branchTables = false;
                  break;
                }
                if (isMissingFunctionError(bsErr)) break;
                throw bsErr;
              }
            }
          }
        }
      } else {
        console.log(`Sale ${payload.client_generated_id} already synced.`);
      }

      // 3. Campos extra de pago mixto (idempotente, ciego: sin lecturas).
      if (payload.extraFields && (payload.extraFields.montoEfectivo !== undefined || payload.extraFields.montoQR !== undefined)) {
        const updateData = {};
        if (payload.extraFields.montoEfectivo !== undefined) updateData.monto_efectivo = Number(payload.extraFields.montoEfectivo);
        if (payload.extraFields.montoQR !== undefined) updateData.monto_qr = Number(payload.extraFields.montoQR);
        if (Object.keys(updateData).length > 0) {
          try {
            const { error: updErr } = await assertSupabase()
              .from('sales')
              .update(updateData)
              .eq('id', payload.client_generated_id);
            if (updErr) {
              if (isMissingColumnError(updErr)) {
                console.warn('syncEngine: sales sin columnas monto_*; se omite pago mixto.', updErr.message);
              } else throw updErr;
            }
          } catch (updErr) {
            if (!isMissingColumnError(updErr)) throw updErr;
            console.warn('syncEngine: sales sin columnas monto_*; se omite pago mixto.');
          }
        }
      }

      // 3b. Presentación en ítems (ciego, idempotente; solo metadata).
      // Si el RPC nuevo ya la estampó, este update es no-op.
      if (didCreate && Array.isArray(payload.p_factors) && (await getServerCaps()).itemPres) {
        for (const f of payload.p_factors || []) {
          const factor = Number(f?.factor || 1);
          if (factor <= 1) continue;
          try {
            const { error: presErr } = await assertSupabase()
              .from('sale_items')
              .update({
                presentation: f.presentation || '',
                presentation_factor: factor,
                variant: f.variant || '',
              })
              .eq('sale_id', payload.client_generated_id)
              .eq('product_id', f.product_id)
              .eq('quantity', Number(f.quantity))
              .eq('price', Number(f.price));
            if (presErr) {
              if (isMissingColumnError(presErr)) {
                (await getServerCaps()).itemPres = false;
                break;
              }
              throw presErr;
            }
          } catch (presErr) {
            if (isMissingColumnError(presErr)) {
              (await getServerCaps()).itemPres = false;
              break;
            }
            throw presErr;
          }
        }
      }

      // 3d. Sello de sucursal en la venta del servidor (ciego, tolerante).
      if (didCreate && payload.extraFields?.branchId && (await getServerCaps()).salesBranch) {
        try {
          const { error: brErr } = await assertSupabase()
            .from('sales')
            .update({ branch_id: payload.extraFields.branchId })
            .eq('id', payload.client_generated_id);
          if (brErr) {
            if (isMissingColumnError(brErr)) (await getServerCaps()).salesBranch = false;
            else throw brErr;
          }
        } catch (brErr) {
          if (isMissingColumnError(brErr)) (await getServerCaps()).salesBranch = false;
          else throw brErr;
        }
      }

      // 3e. Ahorro por promociones en la venta (ciego, idempotente).
      await stampSaleDiscount(payload);
      await stampSaleCustomerDocument(payload);

      // 4. Alertas de stock negativo (solo lectura; nunca bloquea la venta).
      if (didCreate) {
        for (const item of payload.p_items || []) {
          try {
            const res = await assertSupabase()
              .from('products')
              .select('name, stock')
              .eq('id', item.product_id)
              .maybeSingle();
            if (res?.error) {
              console.warn('syncEngine: no se pudo verificar stock para alerta:', res.error.message);
              continue;
            }
            const prod = res?.data;
            if (prod && Number(prod.stock) < 0) {
              try {
                await assertSupabase().from('stock_alerts').insert({
                  business_id: payload.business_id,
                  product_id: item.product_id,
                  product_name: prod.name,
                  current_stock: prod.stock,
                  sale_id: payload.client_generated_id,
                  message: `Stock negativo detected para ${prod.name} (Cantidad: ${prod.stock}) tras sincronización offline.`
                });
              } catch (alertErr) {
                console.warn('syncEngine: no se pudo registrar alerta de stock:', alertErr?.message || alertErr);
              }
            }
          } catch (alertErr) {
            console.warn('syncEngine: verificación de stock omitida:', alertErr?.message || alertErr);
          }
        }
      }

      // 5. Marcar la venta local como confirmada por el servidor. Esto es
      // best-effort: si la venta no existe localmente (p.ej. se borró la caché),
      // no debe fallar el sync.
      try {
        await db.sales.update(payload.client_generated_id, { sync_status: 'confirmed' });
      } catch (confirmErr) {
        console.warn('syncEngine: no se pudo marcar venta como confirmada:', confirmErr);
      }
      break;
    }
    case 'UPDATE_SALE': {
      const { error } = await assertSupabase().rpc('editar_venta', {
        p_sale_id: payload.sale_id,
        p_business_id: businessId,
        p_items: payload.items || [],
        p_events: payload.events || [],
        p_reason: payload.reason || null,
        p_actor: payload.actor || null,
      });
      if (error) throw error;
      if (payload.client_name) {
        const { error: serviceError } = await assertSupabase().rpc('actualizar_consumo_venta', {
          p_sale_id: payload.sale_id,
          p_business_id: businessId,
          p_client_name: payload.client_name,
        });
        if (serviceError) throw serviceError;
      }
      try {
        await db.sales.update(payload.sale_id, { sync_status: 'confirmed' });
        const eventIds = (payload.events || []).map((event) => event.id).filter(Boolean);
        if (eventIds.length > 0) {
          await db.sale_changes.where('id').anyOf(eventIds).modify({ sync_status: 'confirmed' });
        }
      } catch (confirmErr) {
        console.warn('syncEngine: no se pudo marcar el pedido editado como confirmado:', confirmErr);
      }
      break;
    }
    case 'CANCEL_SALE': {
      const { error } = await assertSupabase().rpc('cancelar_venta', {
        p_sale_id: payload.sale_id,
        p_business_id: businessId,
        p_event: payload.event || null,
        p_reason: payload.reason || null,
        p_restock: payload.restock !== false,
      });
      if (error) throw error;
      try {
        await db.sales.update(payload.sale_id, { sync_status: 'confirmed' });
        if (payload.event?.id) {
          await db.sale_changes.update(payload.event.id, { sync_status: 'confirmed' });
        }
      } catch (confirmErr) {
        console.warn('syncEngine: no se pudo marcar el pedido cancelado como confirmado:', confirmErr);
      }
      break;
    }
    case 'UPDATE_SALE_PAYMENT': {
      const { error } = await assertSupabase().rpc('actualizar_pago_venta', {
        p_sale_id: payload.sale_id,
        p_business_id: businessId,
        p_payment_method: payload.payment_method,
        p_monto_efectivo: payload.monto_efectivo ?? null,
        p_monto_qr: payload.monto_qr ?? null,
      });
      if (error) throw error;
      try {
        await db.sales.update(payload.sale_id, { sync_status: 'confirmed' });
      } catch (confirmErr) {
        console.warn('syncEngine: no se pudo marcar el cambio de pago como confirmado:', confirmErr);
      }
      break;
    }
    case 'ADD_EXPENSE': {
      // Recorte previo por capacidades (un intento); si el schema cambió a
      // mitad de sesión se refresca caps y se reintenta una vez.
      let insertPayload = await stripUnknownExpenseKeys(payload);
      {
        const { error } = await assertSupabase().from('expenses').insert(insertPayload);
        if (error) {
          if (isMissingColumnError(error)) {
            serverCaps = null;
            insertPayload = await stripUnknownExpenseKeys(payload);
            const { error: e2 } = await assertSupabase().from('expenses').insert(insertPayload);
            if (e2) throw e2;
          } else throw error;
        }
      }
      break;
    }
    case 'ADD_CASH_ARQUEO': {
      const { error } = await assertSupabase()
        .from('cash_arqueos')
        .upsert(payload, { onConflict: 'id', ignoreDuplicates: true });
      if (error) throw error;
      try {
        await db.cash_arqueos.update(payload.id, { sync_status: 'confirmed' });
      } catch (confirmErr) {
        console.warn('syncEngine: no se pudo marcar el arqueo como confirmado:', confirmErr);
      }
      break;
    }
    case 'OPEN_CASH_SESSION': {
      const { error } = await assertSupabase()
        .from('cash_sessions')
        .upsert(payload, { onConflict: 'id', ignoreDuplicates: true });
      if (error) throw error;
      try {
        await db.cash_sessions.update(payload.id, { sync_status: 'confirmed' });
      } catch (confirmErr) {
        console.warn('syncEngine: no se pudo marcar la apertura de caja como confirmada:', confirmErr);
      }
      break;
    }
    case 'CLOSE_CASH_SESSION': {
      const { id, business_id, ...updateData } = payload;
      const client = assertSupabase();
      const { data: arqueo, error: arqueoError } = await client
        .from('cash_arqueos')
        .select('id')
        .eq('id', payload.closed_arqueo_id)
        .eq('business_id', business_id)
        .maybeSingle();
      if (arqueoError) throw arqueoError;
      if (!arqueo) throw new Error('El arqueo asociado todavía no está sincronizado.');
      const { data: session, error: readError } = await client
        .from('cash_sessions')
        .select('status, closed_arqueo_id')
        .eq('id', id)
        .eq('business_id', business_id)
        .maybeSingle();
      if (readError) throw readError;
      if (session?.status === 'closed' && session.closed_arqueo_id === payload.closed_arqueo_id) {
        await db.cash_sessions.update(id, { sync_status: 'confirmed' });
        break;
      }
      if (!session || session.status !== 'open') {
        throw new Error('La apertura de caja todavía no está sincronizada.');
      }
      const { error } = await client
        .from('cash_sessions')
        .update(updateData)
        .eq('id', id)
        .eq('business_id', business_id)
        .eq('status', 'open');
      if (error) throw error;
      try {
        await db.cash_sessions.update(id, { sync_status: 'confirmed' });
      } catch (confirmErr) {
        console.warn('syncEngine: no se pudo marcar el cierre de caja como confirmado:', confirmErr);
      }
      break;
    }
    case 'UPSERT_LOCAL_CASHIER': {
      const { error } = await assertSupabase()
        .from('local_cashiers')
        .upsert(payload, { onConflict: 'id' });
      if (error) throw error;
      try {
        await db.local_cashiers.update(payload.id, { sync_status: 'confirmed' });
      } catch (confirmErr) {
        console.warn('syncEngine: no se pudo marcar el cajero local como confirmado:', confirmErr);
      }
      break;
    }
    case 'UPDATE_EXPENSE': {
      const { id, ...updateData } = payload;
      let upd = await stripUnknownExpenseKeys(updateData);
      {
        const { error } = await assertSupabase().from('expenses').update(upd).eq('id', id);
        if (error) {
          if (isMissingColumnError(error)) {
            serverCaps = null;
            upd = await stripUnknownExpenseKeys(updateData);
            const { error: e2 } = await assertSupabase().from('expenses').update(upd).eq('id', id);
            if (e2) throw e2;
          } else throw error;
        }
      }
      break;
    }
    case 'DELETE_EXPENSE': {
      const { error } = await assertSupabase().from('expenses').delete().eq('id', payload.id);
      if (error) throw error;
      break;
    }
    case 'ADD_CAJA_CHICA': {
      if ((await getServerCaps()).cajaChicaTable === false) break;
      try {
        const { error } = await assertSupabase().from('caja_chica').insert(payload);
        if (error) throw error;
      } catch (err) {
        if (isBranchTablesMissingError(err) || String(err?.code || '') === '42P01') {
          (await getServerCaps()).cajaChicaTable = false;
          break;
        }
        throw err;
      }
      break;
    }
    case 'DELETE_CAJA_CHICA': {
      if ((await getServerCaps()).cajaChicaTable === false) break;
      try {
        const { error } = await assertSupabase().from('caja_chica').delete().eq('id', payload.id);
        if (error) throw error;
      } catch (err) {
        if (isBranchTablesMissingError(err) || String(err?.code || '') === '42P01') {
          (await getServerCaps()).cajaChicaTable = false;
          break;
        }
        throw err;
      }
      break;
    }
    case 'ADD_REPLENISHMENT': {
      const body = await stripUnknownReplenishmentKeys(payload);
      const { error } = await assertSupabase().from('replenishments').insert(body);
      if (error) {
        if (isMissingColumnError(error)) {
          (await getServerCaps()).replenishmentPurchaseInfo = false;
          const fallback = await stripUnknownReplenishmentKeys(payload);
          const { error: retryError } = await assertSupabase().from('replenishments').insert(fallback);
          if (retryError) throw retryError;
        } else throw error;
      }
      break;
    }
    case 'UPDATE_REPLENISHMENT': {
      const { id, ...updateData } = payload;
      const body = await stripUnknownReplenishmentKeys(updateData);
      const { error } = await assertSupabase().from('replenishments').update(body).eq('id', id);
      if (error) throw error;
      break;
    }
    case 'ADD_SUPPLY': {
      if ((await getServerCaps()).supplyTables === false) break;
      try {
        const { error } = await assertSupabase().from('supplies').insert(payload);
        if (error) throw error;
      } catch (err) {
        if (isBranchTablesMissingError(err) || String(err?.code || '') === '42P01') {
          (await getServerCaps()).supplyTables = false;
          break;
        }
        throw err;
      }
      break;
    }
    case 'UPDATE_SUPPLY': {
      if ((await getServerCaps()).supplyTables === false) break;
      const { id, ...updateData } = payload;
      try {
        const { error } = await assertSupabase().from('supplies').update(updateData).eq('id', id);
        if (error) throw error;
      } catch (err) {
        if (isBranchTablesMissingError(err) || String(err?.code || '') === '42P01') {
          (await getServerCaps()).supplyTables = false;
          break;
        }
        throw err;
      }
      break;
    }
    case 'DELETE_SUPPLY': {
      if ((await getServerCaps()).supplyTables === false) break;
      try {
        const { error } = await assertSupabase().from('supplies').delete().eq('id', payload.id);
        if (error) throw error;
      } catch (err) {
        if (isBranchTablesMissingError(err) || String(err?.code || '') === '42P01') {
          (await getServerCaps()).supplyTables = false;
          break;
        }
        throw err;
      }
      break;
    }
    case 'ADD_SUPPLY_REPLENISHMENT': {
      if ((await getServerCaps()).supplyTables === false) break;
      try {
        const { error } = await assertSupabase().from('supply_replenishments').insert(payload);
        if (error) throw error;
      } catch (err) {
        if (isBranchTablesMissingError(err) || String(err?.code || '') === '42P01') {
          (await getServerCaps()).supplyTables = false;
          break;
        }
        throw err;
      }
      break;
    }
    case 'UPDATE_SUPPLY_REPLENISHMENT': {
      if ((await getServerCaps()).supplyTables === false) break;
      const { id, ...updateData } = payload;
      try {
        const { error } = await assertSupabase().from('supply_replenishments').update(updateData).eq('id', id);
        if (error) throw error;
      } catch (err) {
        if (isBranchTablesMissingError(err) || String(err?.code || '') === '42P01') {
          (await getServerCaps()).supplyTables = false;
          break;
        }
        throw err;
      }
      break;
    }
    case 'ADD_PURCHASE_PRICE_ALERT': {
      const capsA = await getServerCaps();
      if (!capsA.priceAlerts) break;
      try {
        const { error } = await assertSupabase()
          .from('purchase_price_alerts')
          .upsert(payload, { onConflict: 'id', ignoreDuplicates: true });
        if (error) {
          if (isMissingColumnError(error) || String(error?.code || '') === '42P01') {
            capsA.priceAlerts = false;
            break;
          }
          throw error;
        }
      } catch (alertErr) {
        if (isMissingColumnError(alertErr) || String(alertErr?.code || '') === '42P01') {
          capsA.priceAlerts = false;
          break;
        }
        throw alertErr;
      }
      break;
    }
    case 'REVIEW_PURCHASE_PRICE_ALERTS': {
      const capsA = await getServerCaps();
      if (!capsA.priceAlerts) break;
      const { ids, business_id, ...updateData } = payload;
      if (!Array.isArray(ids) || ids.length === 0) break;
      try {
        const { error } = await assertSupabase()
          .from('purchase_price_alerts')
          .update(updateData)
          .in('id', ids)
          .eq('business_id', businessId);
        if (error) {
          if (isMissingColumnError(error) || String(error?.code || '') === '42P01') {
            capsA.priceAlerts = false;
            break;
          }
          throw error;
        }
      } catch (alertErr) {
        if (isMissingColumnError(alertErr) || String(alertErr?.code || '') === '42P01') {
          capsA.priceAlerts = false;
          break;
        }
        throw alertErr;
      }
      break;
    }
    case 'ADD_DEBT': {
      const { error } = await assertSupabase().from('debts').insert(payload);
      if (error) throw error;
      break;
    }
    case 'PAY_DEBT': {
      const { error: dErr } = await assertSupabase()
        .from('debts')
        .update({
          status: 'paid',
          paid_at: payload.paid_at,
          payment_method_received: payload.payment_method_received,
        })
        .eq('id', payload.debtId);
      if (dErr) throw dErr;
      // La venta original no se toca — ver nota en debts.js/payDebt.
      break;
    }
    case 'DELETE_DEBT': {
      const { error } = await assertSupabase().from('debts').delete().eq('id', payload.id);
      if (error) throw error;
      break;
    }
    case 'ADD_CUSTOMER': {
      const { error } = await assertSupabase().from('clientes').insert(payload);
      if (error) {
        if (isMissingColumnError(error)) {
          const { client_type: _ct, company_name: _cn, updated_at: _ua, ...legacy } = payload;
          const { error: retryErr } = await assertSupabase().from('clientes').insert(legacy);
          if (retryErr) throw retryErr;
        } else {
          throw error;
        }
      }
      break;
    }
    case 'UPDATE_CUSTOMER': {
      const { id, ...updateData } = payload;
      const { error } = await assertSupabase().from('clientes').update(updateData).eq('id', id);
      if (error) {
        if (isMissingColumnError(error)) {
          const { client_type: _ct, company_name: _cn, updated_at: _ua, ...legacy } = updateData;
          const { error: retryErr } = await assertSupabase().from('clientes').update(legacy).eq('id', id);
          if (retryErr) throw retryErr;
        } else {
          throw error;
        }
      }
      break;
    }
    case 'DELETE_CUSTOMER': {
      const { error } = await assertSupabase().from('clientes').delete().eq('id', payload.id);
      if (error) throw error;
      break;
    }
    case 'SAVE_BUSINESS_SETTINGS': {
      // Recorte PREVIO por capacidades: un solo upsert con las columnas que el
      // servidor realmente tiene (getServerCaps), en vez de reintentar N veces
      // parseando mensajes de error. Si el schema cambió a mitad de sesión se
      // refresca caps una vez y se reintenta.
      const { business_id, ...rawData } = payload;
      const data = await resolveSettingsMedia(business_id || businessId, rawData);
      let body = await stripUnknownBusinessSettingsKeys(data);
      {
        const { error } = await assertSupabase()
          .from('business_settings')
          .upsert({ business_id, ...body });
        if (error) {
          if (isMissingColumnError(error)) {
            serverCaps = null; // caps obsoletas: reprobar y recortar de nuevo
            body = await stripUnknownBusinessSettingsKeys(data);
            const { error: e2 } = await assertSupabase()
              .from('business_settings')
              .upsert({ business_id, ...body });
            if (e2) throw e2;
          } else throw error;
        }
      }
      break;
    }
    default:
      console.warn(`Unhandled operation type: ${operation_type}`);
  }
}

// isEligibleFn decides which LOCAL records are even candidates for deletion.
// This matters because some server fetches below are partial (e.g. sales are
// only fetched from today onward, to keep the sync payload small) — without
// restricting deletion to that same window, every local record outside it
// looks "missing from the server" and gets wiped, silently collapsing local
// history down to whatever the last fetch window covered. It also guards
// against deleting another business's cached rows on a shared device.
export async function safeSyncTable(table, serverData, isPendingFn, isEligibleFn = () => true) {
  // Snapshot en vivo: el pendingIds armado al inicio del sync puede quedar
  // viejo si el usuario agregó datos mientras el sync estaba en curso.
  const livePendingIds = await getLivePendingRecordIds();
  const isPending = (item) => isPendingFn(item) || livePendingIds.has(item.id);

  await db.transaction('rw', table, async () => {
    const localRecords = await table.toArray();
    const serverKeys = new Set(serverData.map((item) => item.id));
    const eligibleLocalCount = localRecords.filter(isEligibleFn).length;

    // Red de seguridad: si el servidor "no devolvió nada" pero localmente sí
    // había registros elegibles, NO se borra nada. Con RLS, una consulta que
    // debería traer filas puede devolver 0 filas sin ningún error (sesión a
    // punto de expirar, una policy mal aplicada, etc. — ya pasó en este
    // proyecto). Sin esta protección, ese 0 silencioso se interpretaba como
    // "el servidor los borró todos" y se vaciaba la caché local completa
    // (clientes, deudas, productos...) aunque los datos siguieran intactos
    // en la base de datos real. El único costo es que, si alguna vez borrás
    // TODOS los registros de una tabla hasta dejarla en cero, la caché local
    // tarda hasta el próximo registro nuevo en reflejarlo — un precio bajo
    // comparado con perder de vista datos de clientes por un glitch.
    if (serverData.length === 0 && eligibleLocalCount > 0) {
      console.warn('[SyncEngine] Sincronización de caché omitida: el servidor devolvió 0 registros pero había datos locales. Se preservó la caché local por seguridad.');
      return;
    }

    // Delete local records that are not on the server and are not pending sync
    const recordsToDelete = localRecords.filter(
      (item) => isEligibleFn(item) && !serverKeys.has(item.id) && !isPending(item)
    );
    if (recordsToDelete.length > 0) {
      await table.bulkDelete(recordsToDelete.map((r) => r.id));
    }

    // Upsert server records that are not pending sync
    const recordsToPut = serverData.filter((item) => !isPending(item));
    if (recordsToPut.length > 0) {
      await table.bulkPut(recordsToPut);
    }
  });
}

// ── Helpers del sync incremental ────────────────────────────────────
// Pagina con .range() hasta agotar (ver PAGE_SIZE). buildQuery(from,to)
// debe devolver una query ya ordenada (orden estable = paginación correcta).
async function fetchAll(buildQuery) {
  const rows = [];
  let from = 0;
  for (;;) {
    const { data, error } = await buildQuery(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
    if (from > 500000) break;
  }
  return rows;
}

// Upsert SIN borrado (modo incremental: lo que no vino, NO se toca).
async function upsertRows(table, rows, isPendingFn = () => false) {
  if (!rows || rows.length === 0) return;
  const livePendingIds = await getLivePendingRecordIds();
  const toPut = rows.filter((r) => !isPendingFn(r) && !livePendingIds.has(r.id));
  if (toPut.length > 0) await table.bulkPut(toPut);
}

export async function getLivePendingRecordIds() {
  const ops = await db.pending_operations.toArray();
  const ids = new Set();
  for (const op of ops) {
    const p = op?.payload;
    if (!p) continue;
    if (p.id) ids.add(p.id);
    if (p.client_generated_id) ids.add(p.client_generated_id);
    // Protege productos referenciados por ops que aún no llegaron al servidor.
    if (p.product_id) ids.add(p.product_id);
    if (p.supply_id) ids.add(p.supply_id);
    if (Array.isArray(p.p_items)) p.p_items.forEach((it) => it?.product_id && ids.add(it.product_id));
    if (Array.isArray(p.items)) p.items.forEach((it) => it?.product_id && ids.add(it.product_id));
    if (Array.isArray(p.affected_product_ids)) p.affected_product_ids.forEach((id) => id && ids.add(id));
  }
  return ids;
}

// Reconciliación de borrados: recibe SOLO ids del servidor y elimina locales
// que ya no existen. Red de seguridad: si el servidor devolvió 0 filas pero
// hay datos locales, no borra nada (posible error de red/RLS transitorio).
export async function reconcileDeletes(table, businessId, serverRows, isPendingFn = () => false) {
  if (!serverRows) return;
  const local = await table.where('business_id').equals(businessId).toArray();
  if (serverRows.length === 0 && local.length > 0) {
    console.warn('[SyncEngine] Reconciliación omitida: el servidor devolvió 0 registros pero había datos locales. Se preservó la caché.');
    return;
  }
  // Snapshot en vivo: entre el inicio del sync y este punto el usuario pudo
  // agregar productos/registros (tienen pending op pero el pendingIds inicial
  // no los incluye). Sin esto, la reconciliación los borra como "no en servidor".
  const livePendingIds = await getLivePendingRecordIds();
  const serverIds = new Set(serverRows.map((r) => r.id));
  const toDelete = local.filter((r) => (
    !serverIds.has(r.id) && !isPendingFn(r) && !livePendingIds.has(r.id)
  ));
  if (toDelete.length > 0) await table.bulkDelete(toDelete.map((r) => r.id));
}

// Mayor timestamp (ISO) de un lote — el watermark para el próximo gt().
// Las cadenas ISO UTC se comparan lexicográficamente de forma correcta.
function maxStamp(rows, field) {
  let max = null;
  for (const r of rows || []) {
    const v = r && r[field];
    if (v && (max === null || v > max)) max = v;
  }
  return max;
}

async function saveSyncState(businessId, patch) {
  if (!patch || Object.keys(patch).length === 0) return;
  const cur = (await db.sync_state.get(businessId)) || { business_id: businessId };
  await db.sync_state.put({ ...cur, ...patch });
}

async function syncTodaySalesAndCash(
  businessId,
  pendingIds,
  { fullChangesHistory = false, fullCashHistory = false, syncState = null } = {}
) {
  lastLiveSyncAt = Date.now();
  const belongsToBiz = (item) => item.business_id === businessId;
  const state = syncState || (await db.sync_state.get(businessId)) || { business_id: businessId };
  const cashPatch = {};
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  try {
    const sales = await fetchAll((from, to) => assertSupabase()
      .from('sales')
      .select('*')
      .eq('business_id', businessId)
      .gte('created_at', today.toISOString())
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to));

    const isTodaysSale = (item) => {
      if (item.business_id !== businessId) return false;
      const d = item.created_at ? new Date(item.created_at) : null;
      return !!d && d >= today;
    };
    await safeSyncTable(db.sales, sales, (item) => pendingIds.has(item.id), isTodaysSale);

    const saleIds = sales.map((s) => s.id);
    if (saleIds.length > 0) {
      const items = await fetchAll((from, to) => assertSupabase()
        .from('sale_items').select('*').in('sale_id', saleIds)
        .order('id', { ascending: true }).range(from, to));
      const scopedItems = attachSaleItemBusinessIds(sales, items);
      const todaySaleIdSet = new Set(saleIds);
      await safeSyncTable(db.sale_items, scopedItems, (item) => pendingIds.has(item.sale_id), (item) => todaySaleIdSet.has(item.sale_id));
    }
  } catch (err) {
    console.warn('syncEngine: no se pudo sincronizar sales:', err);
  }

  try {
    const deletedWm = state.deleted_sales || null;
    const deletedSales = await fetchAll((from, to) => {
      let q = assertSupabase()
        .from('deleted_sales')
        .select('id,deleted_at')
        .eq('business_id', businessId);
      if (deletedWm && typeof q.gt === 'function') q = q.gt('deleted_at', deletedWm);
      return q.order('deleted_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to);
    });
    const maxDel = maxStamp(deletedSales, 'deleted_at');
    if (maxDel) cashPatch.deleted_sales = maxDel;
    if (deletedSales.length > 0) {
      const deletedIds = new Set(
        deletedSales.map((row) => row.id).filter((id) => id && !pendingIds.has(id))
      );
      if (deletedIds.size > 0) {
        const localSales = await db.sales.where('business_id').equals(businessId).toArray();
        const saleIds = localSales.filter((sale) => deletedIds.has(sale.id)).map((sale) => sale.id);
        const localItems = await db.sale_items.where('business_id').equals(businessId).toArray();
        const itemIds = localItems.filter((item) => deletedIds.has(item.sale_id)).map((item) => item.id);
        if (saleIds.length > 0 || itemIds.length > 0) {
          await db.transaction('rw', db.sales, db.sale_items, async () => {
            if (saleIds.length > 0) await db.sales.bulkDelete(saleIds);
            if (itemIds.length > 0) await db.sale_items.bulkDelete(itemIds);
          });
        }
      }
    }
  } catch (err) {
    console.warn('syncEngine: no se pudieron aplicar ventas eliminadas:', err?.message || err);
  }

  if (db.cash_arqueos) {
    try {
      const wm = !fullCashHistory ? (state.cash_arqueos || null) : null;
      let usedIncremental = false;
      const rows = await fetchAll((from, to) => {
        let q = assertSupabase()
          .from('cash_arqueos')
          .select('*')
          .eq('business_id', businessId);
        if (wm && typeof q.gt === 'function') {
          q = q.gt('closed_at', wm);
          usedIncremental = true;
        }
        return q.order('closed_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to);
      });
      if (usedIncremental) {
        await upsertRows(db.cash_arqueos, rows, (item) => pendingIds.has(item.id));
      } else {
        await safeSyncTable(db.cash_arqueos, rows, (item) => pendingIds.has(item.id), belongsToBiz);
      }
      const m = maxStamp(rows, 'closed_at');
      if (m) cashPatch.cash_arqueos = m;
    } catch (err) {
      console.warn('syncEngine: no se pudieron sincronizar los arqueos de caja:', err);
    }
  }

  if (db.cash_sessions) {
    try {
      const wm = !fullCashHistory ? (state.cash_sessions || null) : null;
      let usedIncremental = false;
      const rows = await fetchAll((from, to) => {
        let q = assertSupabase()
          .from('cash_sessions')
          .select('*')
          .eq('business_id', businessId);
        if (wm && typeof q.gt === 'function') {
          q = q.gt('updated_at', wm);
          usedIncremental = true;
        }
        return q.order('opened_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to);
      });
      if (usedIncremental) {
        await upsertRows(db.cash_sessions, rows, (item) => pendingIds.has(item.id));
      } else {
        await safeSyncTable(db.cash_sessions, rows, (item) => pendingIds.has(item.id), belongsToBiz);
      }
      const m = maxStamp(rows, 'updated_at');
      if (m) cashPatch.cash_sessions = m;
    } catch (err) {
      console.warn('syncEngine: no se pudieron sincronizar las sesiones de caja:', err);
    }
  }

  try {
    const wm = !fullChangesHistory ? (state.sale_changes || null) : null;
    const since = new Date();
    if (fullChangesHistory) {
      since.setDate(since.getDate() - 365);
    } else {
      since.setHours(0, 0, 0, 0);
    }
    const changes = await fetchAll((from, to) => {
      let q = assertSupabase()
        .from('sale_changes').select('*').eq('business_id', businessId);
      if (wm && typeof q.gt === 'function') {
        q = q.gt('created_at', wm);
      } else {
        q = q.gte('created_at', since.toISOString());
      }
      return q.order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to);
    });
    const normalized = changes.map((change) => ({ ...change, sync_status: 'confirmed' }));
    await upsertRows(db.sale_changes, normalized);
    const m = maxStamp(changes, 'created_at');
    if (m) cashPatch.sale_changes = m;
  } catch (err) {
    console.warn('syncEngine: no se pudo sincronizar la bitácora de pedidos:', err);
  }

  if (!syncState && Object.keys(cashPatch).length > 0) {
    await saveSyncState(businessId, cashPatch);
  }
  return cashPatch;
}

async function runLiveSalesSync(businessId) {
  if (!businessId || !isSupabaseConfigured) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    lastLiveSyncAt = Date.now();
    const pendingIds = await getLivePendingRecordIds();
    await syncTodaySalesAndCash(businessId, pendingIds, { fullChangesHistory: false, fullCashHistory: false });
    emitCacheSynced(businessId, false);
  } catch (err) {
    console.warn('syncEngine: fallo en sincronización en vivo de ventas:', err?.message || err);
  }
}

export function syncLiveSalesFromServer(businessId) {
  if (!businessId) return Promise.resolve();
  if (liveSalesPromise) {
    liveSalesRequested = true;
    return liveSalesPromise;
  }
  liveSalesPromise = (async () => {
    try {
      do {
        liveSalesRequested = false;
        await runLiveSalesSync(businessId);
      } while (liveSalesRequested);
    } finally {
      liveSalesPromise = null;
    }
  })();
  return liveSalesPromise;
}

function scheduleLiveSalesSync(businessId, delayMs = 180) {
  if (!businessId) return;
  if (liveSalesTimer) clearTimeout(liveSalesTimer);
  liveSalesTimer = setTimeout(() => {
    liveSalesTimer = null;
    syncLiveSalesFromServer(businessId);
  }, delayMs);
}

export function subscribeBusinessRealtime(businessId) {
  if (!businessId || !isSupabaseConfigured) return () => {};
  let client;
  try {
    client = assertSupabase();
  } catch {
    return () => {};
  }
  if (!client || typeof client.channel !== 'function') return () => {};

  const filter = `business_id=eq.${businessId}`;
  const onChange = () => scheduleLiveSalesSync(businessId, 180);
  realtimeSubscribed = false;
  const channel = client
    .channel(`business-live-${businessId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'sales', filter }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'sale_changes', filter }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cash_sessions', filter }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cash_arqueos', filter }, onChange)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'deleted_sales', filter }, onChange)
    .subscribe((status) => {
      realtimeSubscribed = status === 'SUBSCRIBED';
    });

  return () => {
    realtimeSubscribed = false;
    if (liveSalesTimer) {
      clearTimeout(liveSalesTimer);
      liveSalesTimer = null;
    }
    try {
      client.removeChannel?.(channel);
    } catch {
    }
  };
}

async function migrateLegacyMediaBatch(businessId, pendingIds, pendingOps) {
  try {
    if (db.products) {
      const localProducts = await db.products.where('business_id').equals(businessId).toArray();
      const candidates = localProducts
        .filter((p) => p?.id && !pendingIds.has(p.id) && isDataImageUrl(p.image_url))
        .slice(0, 3);
      for (const product of candidates) {
        const url = await uploadDataUrlToStorage(product.image_url, `products/${businessId}/${product.id}`);
        if (!url) continue;
        const { error } = await assertSupabase()
          .from('products')
          .update({ image_url: url })
          .eq('id', product.id);
        if (!error) {
          await db.products.update(product.id, { image_url: url });
        }
      }
    }

    const isSettingsPending = pendingOps.some((op) => op.operation_type === 'SAVE_BUSINESS_SETTINGS');
    if (db.business_settings && !isSettingsPending) {
      const currentSettings = await db.business_settings.get(businessId);
      if (currentSettings && (isDataImageUrl(currentSettings.logo_data) || isDataImageUrl(currentSettings.qr_data))) {
        const patch = {};
        if (isDataImageUrl(currentSettings.logo_data)) {
          const logoUrl = await uploadDataUrlToStorage(currentSettings.logo_data, `business/${businessId}/logo`);
          if (logoUrl) patch.logo_data = logoUrl;
        }
        if (isDataImageUrl(currentSettings.qr_data)) {
          const qrUrl = await uploadDataUrlToStorage(currentSettings.qr_data, `business/${businessId}/qr`);
          if (qrUrl) patch.qr_data = qrUrl;
        }
        if (Object.keys(patch).length > 0) {
          const { error } = await assertSupabase()
            .from('business_settings')
            .update(patch)
            .eq('business_id', businessId);
          if (!error) {
            await db.business_settings.update(businessId, patch);
          }
        }
      }
    }
  } catch {
  }
}

export async function syncCacheFromServer(businessId, { skipOnlineCheck = false } = {}) {
  if (!businessId) return;
  const isOnline = skipOnlineCheck ? true : await checkOnlineStatus();
  if (!isOnline) return;

  try {
    const pendingOps = await db.pending_operations.toArray();
    const pendingIds = new Set();
    pendingOps.forEach((op) => {
      if (!op.payload) return;
      
      // Protect primary ID if present
      if (op.payload.id) pendingIds.add(op.payload.id);

      // Handle rules based on operation type
      switch (op.operation_type) {
        case 'ADD_PRODUCT':
        case 'UPDATE_PRODUCT':
        case 'DELETE_PRODUCT':
          if (op.payload.id) pendingIds.add(op.payload.id);
          break;
        case 'REGISTER_SALE':
        case 'REGISTER_PRESENTATION_SALE':
          if (op.payload.client_generated_id) pendingIds.add(op.payload.client_generated_id);
          if (Array.isArray(op.payload.p_items)) {
            op.payload.p_items.forEach(item => {
              if (item.product_id) pendingIds.add(item.product_id);
            });
          }
          // Proteger también las filas de stock por sede tocadas por la venta
          if (op.payload.extraFields?.branchId && Array.isArray(op.payload.p_factors)) {
            op.payload.p_factors.forEach(f => {
              if (f.product_id) pendingIds.add(`${op.payload.extraFields.branchId}:${f.product_id}`);
            });
          }
          break;
        case 'UPDATE_SALE':
        case 'CANCEL_SALE':
          if (op.payload.sale_id) pendingIds.add(op.payload.sale_id);
          if (Array.isArray(op.payload.items)) {
            op.payload.items.forEach(item => {
              if (item.product_id) pendingIds.add(item.product_id);
            });
          }
          // Los productos retirados del pedido ya no están en `items`, pero su
          // stock local también cambió y no debe pisarse con la caché vieja.
          if (Array.isArray(op.payload.affected_product_ids)) {
            op.payload.affected_product_ids.forEach(productId => {
              if (productId) pendingIds.add(productId);
            });
          }
          if (op.payload.branch_id) {
            const branchProductIds = [
              ...(Array.isArray(op.payload.items) ? op.payload.items.map(item => item.product_id) : []),
              ...(Array.isArray(op.payload.affected_product_ids) ? op.payload.affected_product_ids : []),
            ];
            branchProductIds.forEach(productId => {
              if (productId) pendingIds.add(`${op.payload.branch_id}:${productId}`);
            });
          }
          break;
        case 'UPDATE_SALE_PAYMENT':
          if (op.payload.sale_id) pendingIds.add(op.payload.sale_id);
          break;
        case 'ADD_REPLENISHMENT':
        case 'UPDATE_REPLENISHMENT':
          if (op.payload.id) pendingIds.add(op.payload.id);
          if (op.payload.product_id) pendingIds.add(op.payload.product_id);
          break;
        case 'ADD_SUPPLY':
        case 'UPDATE_SUPPLY':
        case 'DELETE_SUPPLY':
          if (op.payload.id) pendingIds.add(op.payload.id);
          break;
        case 'ADD_SUPPLY_REPLENISHMENT':
        case 'UPDATE_SUPPLY_REPLENISHMENT':
          if (op.payload.id) pendingIds.add(op.payload.id);
          if (op.payload.supply_id) pendingIds.add(op.payload.supply_id);
          break;
        case 'ADD_PURCHASE_PRICE_ALERT':
          if (op.payload.id) pendingIds.add(op.payload.id);
          if (op.payload.product_id) pendingIds.add(op.payload.product_id);
          break;
        case 'REVIEW_PURCHASE_PRICE_ALERTS':
          (op.payload.ids || []).forEach((id) => {
            if (id) pendingIds.add(id);
          });
          break;
        case 'ADD_DEBT':
        case 'DELETE_DEBT':
          if (op.payload.id) pendingIds.add(op.payload.id);
          if (op.payload.sale_id) pendingIds.add(op.payload.sale_id);
          if (op.payload.saleId) pendingIds.add(op.payload.saleId);
          break;
        case 'SET_BRANCH_STOCK':
          if (op.payload.branch_id && op.payload.product_id) {
            pendingIds.add(`${op.payload.branch_id}:${op.payload.product_id}`);
          }
          break;
        case 'TRANSFER_STOCK':
          if (op.payload.from_branch_id && op.payload.product_id) {
            pendingIds.add(`${op.payload.from_branch_id}:${op.payload.product_id}`);
          }
          if (op.payload.to_branch_id && op.payload.product_id) {
            pendingIds.add(`${op.payload.to_branch_id}:${op.payload.product_id}`);
          }
          if (op.payload.transfer_id) pendingIds.add(op.payload.transfer_id);
          break;
        case 'PAY_DEBT':
          if (op.payload.debtId) pendingIds.add(op.payload.debtId);
          if (op.payload.saleId) pendingIds.add(op.payload.saleId);
          break;
        case 'ADD_CUSTOMER':
        case 'UPDATE_CUSTOMER':
        case 'DELETE_CUSTOMER':
          if (op.payload.id) pendingIds.add(op.payload.id);
          break;
        case 'ADD_PROMOTION':
        case 'UPDATE_PROMOTION':
        case 'DELETE_PROMOTION':
          if (op.payload.id) pendingIds.add(op.payload.id);
          break;
        case 'ADD_EXPENSE':
        case 'UPDATE_EXPENSE':
        case 'DELETE_EXPENSE':
          if (op.payload.id) pendingIds.add(op.payload.id);
          break;
        case 'ADD_CAJA_CHICA':
        case 'DELETE_CAJA_CHICA':
          if (op.payload.id) pendingIds.add(op.payload.id);
          break;
        case 'ADD_CASH_ARQUEO':
        case 'OPEN_CASH_SESSION':
        case 'CLOSE_CASH_SESSION':
        case 'UPSERT_LOCAL_CASHIER':
          if (op.payload.id) pendingIds.add(op.payload.id);
          break;
      }
    });

    // Elegibilidad para borrado: siempre restringida al negocio activo, para
    // no tocar la caché de otro negocio en un dispositivo compartido.
    const belongsToBiz = (item) => item.business_id === businessId;

    const state = (await db.sync_state.get(businessId)) || { business_id: businessId };
    const fullDue = !state.full_at
      || (Date.now() - new Date(state.full_at).getTime()) >= FULL_SYNC_INTERVAL_MS;
    if (fullDue) serverCaps = null;
    const caps = await getServerCaps();
    const stampPatch = {};

    // ── BRANCHES: tabla chica; se cachea completa para que BranchContext y
    // las ventas por sede funcionen sin internet desde el arranque. ──
    if (db.branches) {
      try {
        const rows = await fetchAll((from, to) => assertSupabase()
          .from('branches')
          .select('*')
          .eq('business_id', businessId)
          .order('is_main', { ascending: false })
          .order('name', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to));
        await safeSyncTable(db.branches, rows, () => false, belongsToBiz);
      } catch (err) {
        console.warn('syncEngine: no se pudo sincronizar branches:', err);
      }
    }

    // El nombre del negocio sale en recibos y en la barra lateral; se cachea
    // junto con las sedes para no mostrar "Mi negocio" cuando no hay red.
    if (db.businesses) {
      try {
        const { data: bizRow, error: bizErr } = await assertSupabase()
          .from('businesses')
          .select('*')
          .eq('id', businessId)
          .maybeSingle();
        if (bizErr) {
          console.warn('syncEngine: no se pudo sincronizar businesses:', bizErr);
        } else if (bizRow) {
          await db.businesses.put(bizRow);
        }
      } catch (err) {
        console.warn('syncEngine: no se pudo sincronizar businesses:', err);
      }
    }

    // ── PRODUCTS: incremental por updated_at. El catálogo ya NO se baja
    // entero cada ciclo: solo las filas que cambiaron desde el watermark. ──
    try {
      const wm = state.products || null;
      const rows = await fetchAll((from, to) => {
        let q = assertSupabase().from('products').select('*').eq('business_id', businessId);
        if (wm) q = q.gt('updated_at', wm);
        return q.order('updated_at', { ascending: true }).order('id', { ascending: true }).range(from, to);
      });
      const rowsForCache = caps.productPresentations
        ? rows
        : await Promise.all(rows.map(async (row) => {
          const local = await db.products.get(row.id);
          return local && Array.isArray(local.presentations) && local.presentations.length > 0
            ? { ...row, presentations: local.presentations }
            : row;
        }));
      await upsertRows(db.products, rowsForCache, (item) => pendingIds.has(item.id));
      const m = maxStamp(rows, 'updated_at');
      if (m) stampPatch.products = m;
    } catch (err) {
      console.warn('syncEngine: no se pudo sincronizar products:', err);
    }

    // ── SUPPLIES: incremental por updated_at (insumos no vendibles). ──
    if (db.supplies && caps.supplyTables !== false) {
      try {
        const wm = state.supplies || null;
        const rows = await fetchAll((from, to) => {
          let q = assertSupabase().from('supplies').select('*').eq('business_id', businessId);
          if (wm) q = q.gt('updated_at', wm);
          return q.order('updated_at', { ascending: true }).order('id', { ascending: true }).range(from, to);
        });
        await upsertRows(db.supplies, rows, (item) => pendingIds.has(item.id));
        const m = maxStamp(rows, 'updated_at');
        if (m) stampPatch.supplies = m;
      } catch (err) {
        caps.supplyTables = false;
        console.warn('syncEngine: no se pudieron sincronizar los insumos:', err);
      }
    }

    // ── PROMOTIONS: tabla chica, se baja completa y reconcilia borrados. ──
    if (db.promotions && caps.promotions !== false) {
      try {
        const rows = await fetchAll((from, to) => assertSupabase()
          .from('promotions')
          .select('*')
          .eq('business_id', businessId)
          .order('updated_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to));
        await safeSyncTable(db.promotions, rows, (item) => pendingIds.has(item.id), belongsToBiz);
      } catch (err) {
        caps.promotions = false;
        console.warn('syncEngine: no se pudieron sincronizar las promociones:', err);
      }
    }

    // ── BRANCH_STOCK: incremental por updated_at (tolerante si falta la tabla). ──
    if (caps.branchTables !== false) {
      try {
        const wm = state.branch_stock || null;
        const rows = await fetchAll((from, to) => {
          let q = assertSupabase().from('branch_stock').select('*').eq('business_id', businessId);
          if (wm) q = q.gt('updated_at', wm);
          return q.order('updated_at', { ascending: true })
            .order('branch_id', { ascending: true })
            .order('product_id', { ascending: true })
            .range(from, to);
        });
        const norm = rows.map((r) => ({ ...r, id: `${r.branch_id}:${r.product_id}` }));
        await upsertRows(db.branch_stock, norm, (item) => pendingIds.has(item.id));
        const m = maxStamp(rows, 'updated_at');
        if (m) stampPatch.branch_stock = m;
      } catch (e) {
        console.warn('syncEngine: sin tablas de Fase 2 (branch_stock):', e?.message || e);
      }
    }

    // ── ALERTAS DE PRECIOS DE COMPRA: incrementales por updated_at. ──
    if (db.purchase_price_alerts && caps.priceAlerts) {
      try {
        const wm = state.purchase_price_alerts || null;
        const rows = await fetchAll((from, to) => {
          let q = assertSupabase().from('purchase_price_alerts').select('*').eq('business_id', businessId);
          if (wm) q = q.gt('updated_at', wm);
          return q.order('updated_at', { ascending: true }).order('id', { ascending: true }).range(from, to);
        });
        await upsertRows(db.purchase_price_alerts, rows, (item) => pendingIds.has(item.id));
        const m = maxStamp(rows, 'updated_at');
        if (m) stampPatch.purchase_price_alerts = m;
      } catch (err) {
        caps.priceAlerts = false;
        console.warn('syncEngine: no se pudieron sincronizar las alertas de precios:', err);
      }
    }

    if (caps.branchTables !== false) {
      try {
        const wm = !fullDue ? (state.transfers || null) : null;
        if (wm) {
          let q = assertSupabase()
            .from('transfers').select('*').eq('business_id', businessId);
          if (typeof q.gt === 'function') {
            q = q.gt('created_at', wm);
            const { data: trs, error: trsErr } = await q.order('created_at', { ascending: true }).limit(200);
            if (trsErr) {
              console.warn('syncEngine: no se pudo sincronizar transfers:', trsErr);
            } else if (trs) {
              await upsertRows(db.transfers, trs, (item) => pendingIds.has(item.id));
              const m = maxStamp(trs, 'created_at');
              if (m) stampPatch.transfers = m;
            }
          }
        } else {
          const { data: trs, error: trsErr } = await assertSupabase()
            .from('transfers').select('*').eq('business_id', businessId)
            .order('created_at', { ascending: false }).limit(200);
          if (trsErr) {
            console.warn('syncEngine: no se pudo sincronizar transfers:', trsErr);
          } else if (trs) {
            await safeSyncTable(db.transfers, trs, (item) => pendingIds.has(item.id), belongsToBiz);
            const m = maxStamp(trs, 'created_at');
            if (m) stampPatch.transfers = m;
          }
        }
      } catch (e) {
        console.warn('syncEngine: sin tablas de Fase 2 (transfers):', e?.message || e);
      }
    }

    const cashStampPatch = await syncTodaySalesAndCash(businessId, pendingIds, {
      fullChangesHistory: fullDue,
      fullCashHistory: fullDue,
      syncState: state,
    });
    Object.assign(stampPatch, cashStampPatch);

    if (db.local_cashiers) {
      try {
        const wm = !fullDue ? (state.local_cashiers || null) : null;
        let usedIncremental = false;
        const rows = await fetchAll((from, to) => {
          let q = assertSupabase()
            .from('local_cashiers')
            .select('*')
            .eq('business_id', businessId);
          if (wm && typeof q.gt === 'function') {
            q = q.gt('updated_at', wm);
            usedIncremental = true;
          }
          return q.order('updated_at', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to);
        });
        if (usedIncremental) {
          await upsertRows(db.local_cashiers, rows, (item) => pendingIds.has(item.id));
        } else {
          await safeSyncTable(db.local_cashiers, rows, (item) => pendingIds.has(item.id), belongsToBiz);
        }
        const m = maxStamp(rows, 'updated_at');
        if (m) stampPatch.local_cashiers = m;
      } catch (err) {
        console.warn('syncEngine: no se pudieron sincronizar los cajeros locales:', err);
      }
    }

    const localSettings = db.business_settings ? await db.business_settings.get(businessId) : null;
    const settingsWm = state.business_settings || localSettings?.updated_at || null;
    const canIncrementalSettings = !!(localSettings?._fullySynced && settingsWm);
    let settingsData = null;
    let settingsErr = null;

    if (canIncrementalSettings) {
      let sq = assertSupabase()
        .from('business_settings')
        .select('*')
        .eq('business_id', businessId);
      if (typeof sq.gt === 'function') sq = sq.gt('updated_at', settingsWm);
      ({ data: settingsData, error: settingsErr } = await sq.maybeSingle());

      if (!settingsErr && !settingsData && fullDue) {
        const { data: metaRow, error: metaErr } = await assertSupabase()
          .from('business_settings')
          .select('updated_at,sector_config')
          .eq('business_id', businessId)
          .maybeSingle();
        if (!metaErr && metaRow) {
          const localSector = JSON.stringify(localSettings.sector_config || {});
          const remoteSector = JSON.stringify(metaRow.sector_config || {});
          if (metaRow.updated_at !== localSettings.updated_at || localSector !== remoteSector) {
            ({ data: settingsData, error: settingsErr } = await assertSupabase()
              .from('business_settings')
              .select('*')
              .eq('business_id', businessId)
              .maybeSingle());
          }
        }
      }
    } else {
      ({ data: settingsData, error: settingsErr } = await assertSupabase()
        .from('business_settings')
        .select('*')
        .eq('business_id', businessId)
        .maybeSingle());
    }

    if (settingsErr) {
      console.warn('syncEngine: no se pudo sincronizar business_settings:', settingsErr);
    } else if (settingsData) {
      if (settingsData.updated_at) {
        stampPatch.business_settings = settingsData.updated_at;
      }
      const resetToken = settingsData.sector_config?.dataResetAt || settingsData.sector_config?.data_reset_at;
      if (resetToken && await applyLocalDataReset(businessId, resetToken)) {
        if (typeof window !== 'undefined') window.location.reload();
        return;
      }
      const opsResetToken = settingsData.sector_config?.operationsResetAt || settingsData.sector_config?.operations_reset_at;
      if (opsResetToken && await applyLocalOperationsReset(businessId, opsResetToken)) {
        if (typeof window !== 'undefined') window.location.reload();
        return;
      }
      const isSettingsPending = pendingOps.some(op => op.operation_type === 'SAVE_BUSINESS_SETTINGS');
      if (!isSettingsPending) {
        await db.business_settings.put({
          ...settingsData,
          _fullySynced: true
        });
      }
    }

    // ── PASE COMPLETO (cada FULL_SYNC_INTERVAL_MS): tablas chicas + borrados ──
    // clientes/egresos/deudas/reposiciones no tienen updated_at: se bajan
    // enteras pero con baja frecuencia (el incremental no vería sus ediciones
    // ni sus borrados). Acá también se reconcilian los borrados de products,
    // pidiendo SOLO los ids (no el catálogo entero).
    if (fullDue) {
      const smallTables = [
        { table: db.clientes, name: 'clientes' },
        { table: db.expenses, name: 'expenses' },
        { table: db.debts, name: 'debts' },
        { table: db.replenishments, name: 'replenishments' },
        ...(db.supply_replenishments && caps.supplyTables !== false
          ? [{ table: db.supply_replenishments, name: 'supply_replenishments' }]
          : []),
        ...(db.caja_chica && caps.cajaChicaTable !== false
          ? [{ table: db.caja_chica, name: 'caja_chica' }]
          : []),
        ...(db.purchase_price_alerts && caps.priceAlerts
          ? [{ table: db.purchase_price_alerts, name: 'purchase_price_alerts' }]
          : []),
      ];
      for (const t of smallTables) {
        try {
          const rows = await fetchAll((from, to) => assertSupabase()
            .from(t.name).select('*').eq('business_id', businessId)
            .order('id', { ascending: true }).range(from, to));
          await safeSyncTable(t.table, rows, (item) => pendingIds.has(item.id), belongsToBiz);
        } catch (err) {
          console.warn(`syncEngine: no se pudo sincronizar ${t.name}:`, err);
        }
      }
      try {
        const ids = await fetchAll((from, to) => assertSupabase()
          .from('products').select('id').eq('business_id', businessId)
          .order('id', { ascending: true }).range(from, to));
        await reconcileDeletes(db.products, businessId, ids, (item) => pendingIds.has(item.id));
      } catch (err) {
        console.warn('syncEngine: reconciliación de products falló:', err);
      }
      if (db.supplies && caps.supplyTables !== false) {
        try {
          const ids = await fetchAll((from, to) => assertSupabase()
            .from('supplies').select('id').eq('business_id', businessId)
            .order('id', { ascending: true }).range(from, to));
          await reconcileDeletes(db.supplies, businessId, ids, (item) => pendingIds.has(item.id));
        } catch (err) {
          console.warn('syncEngine: reconciliación de insumos falló:', err);
        }
      }
      await migrateLegacyMediaBatch(businessId, pendingIds, pendingOps);
      stampPatch.full_at = new Date().toISOString();
    }

    await saveSyncState(businessId, { ...stampPatch, last_sync_at: new Date().toISOString() });

    emitCacheSynced(businessId);
  } catch (err) {
    console.error('Error synchronizing local cache from server:', err);
  }
}
