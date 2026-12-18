import { db } from './localDb';
import { assertSupabase } from './supabaseClient';
import {
  clearOwnerTerminalUnlock,
  clearTerminalSession,
  getTerminalSession,
} from './terminalSession';

const RESET_KEY_PREFIX = 'mg-data-reset-';
const OPS_RESET_KEY_PREFIX = 'mg-ops-reset-';

const OPERATIONS_TABLES = [
  'sales',
  'sale_items',
  'sale_changes',
  'expenses',
  'replenishments',
  'supply_replenishments',
  'caja_chica',
  'debts',
  'clientes',
  'transfers',
  'purchase_price_alerts',
  'cash_arqueos',
  'cash_sessions',
  'local_cashiers',
  'team_members',
  'cart_drafts',
  'purchase_drafts',
];

const INVENTORY_TABLES = [
  'products',
  'branch_stock',
  'supplies',
];

const PRESERVE_INVENTORY_OPS = new Set([
  'ADD_PRODUCT',
  'UPDATE_PRODUCT',
  'DELETE_PRODUCT',
  'SET_BRANCH_STOCK',
  'ADD_SUPPLY',
  'UPDATE_SUPPLY',
  'DELETE_SUPPLY',
  'SAVE_BUSINESS_SETTINGS',
]);

function readMarker(prefix, businessId) {
  try {
    return localStorage.getItem(`${prefix}${businessId}`);
  } catch {
    return null;
  }
}

function belongsToBusiness(op, businessId) {
  return (
    op.business_id === businessId
    || (!op.business_id && (op.payload?.business_id === businessId || op.payload?.businessId === businessId))
  );
}

async function clearLocalTablesAndOutbox(businessId, tableNames, { keepInventory = false } = {}) {
  const tables = tableNames.map((name) => db[name]).filter(Boolean);
  const txTables = [
    ...tables,
    ...(keepInventory && db.profiles ? [db.profiles] : []),
    db.pending_operations,
    db.sync_state,
  ];

  await db.transaction('rw', txTables, async () => {
    for (const table of tables) {
      await table.where('business_id').equals(businessId).delete();
    }
    if (keepInventory && db.profiles) {
      await db.profiles.filter((p) => p.business_id === businessId && p.role !== 'owner').delete();
    }
    const operations = await db.pending_operations.toArray();
    const stale = operations.filter((op) => {
      if (!belongsToBusiness(op, businessId)) return false;
      return keepInventory ? !PRESERVE_INVENTORY_OPS.has(op.operation_type) : true;
    });
    if (stale.length > 0) {
      await db.pending_operations.bulkDelete(stale.map((op) => op.id));
    }
    await db.sync_state.delete(businessId);
  });
}

export async function applyLocalDataReset(businessId, token) {
  if (!businessId || !token) return false;
  if (readMarker(RESET_KEY_PREFIX, businessId) === String(token)) return false;

  await clearLocalTablesAndOutbox(businessId, [...INVENTORY_TABLES, ...OPERATIONS_TABLES]);

  try {
    localStorage.setItem(`${RESET_KEY_PREFIX}${businessId}`, String(token));
    localStorage.removeItem('mg-product-form-draft');
    localStorage.removeItem(`mg-product-form-draft:${businessId}`);
  } catch {
    return false;
  }
  return true;
}

export async function applyLocalOperationsReset(businessId, token) {
  if (!businessId || !token) return false;
  if (readMarker(OPS_RESET_KEY_PREFIX, businessId) === String(token)) return false;

  await clearLocalTablesAndOutbox(businessId, OPERATIONS_TABLES, { keepInventory: true });

  try {
    if (getTerminalSession()?.businessId === businessId) {
      clearTerminalSession();
      clearOwnerTerminalUnlock();
    }
    localStorage.setItem(`${OPS_RESET_KEY_PREFIX}${businessId}`, String(token));
  } catch {
    return false;
  }
  return true;
}

export async function resetBusinessOperations(businessId) {
  if (!businessId) throw new Error('Falta el ID del negocio.');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Necesitas conexión a internet para reiniciar el negocio.');
  }
  const { data, error } = await assertSupabase().rpc('reset_business_operations', {
    p_business_id: businessId,
  });
  if (error) throw error;

  const resetToken = data?.operationsResetAt || String(Date.now());
  await applyLocalOperationsReset(businessId, resetToken);

  try {
    const existingSettings = await db.business_settings.get(businessId);
    if (existingSettings) {
      await db.business_settings.put({
        ...existingSettings,
        sector_config: {
          ...(existingSettings.sector_config || {}),
          operationsResetAt: resetToken,
        },
      });
    }
    if (data?.joinCode) {
      const existingBiz = await db.businesses.get(businessId);
      if (existingBiz) {
        await db.businesses.put({
          ...existingBiz,
          join_code: data.joinCode,
          owner_code: null,
        });
      }
    }
  } catch {
  }

  return data;
}
