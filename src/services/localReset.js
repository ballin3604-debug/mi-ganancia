import { db } from './localDb';

const RESET_KEY_PREFIX = 'mg-data-reset-';

const BUSINESS_TABLES = [
  'products',
  'sales',
  'sale_items',
  'sale_changes',
  'expenses',
  'replenishments',
  'debts',
  'branch_stock',
  'transfers',
  'purchase_price_alerts',
  'cash_arqueos',
  'cash_sessions',
  'cart_drafts',
  'purchase_drafts',
];

function readMarker(businessId) {
  try {
    return localStorage.getItem(`${RESET_KEY_PREFIX}${businessId}`);
  } catch {
    return null;
  }
}

// El servidor avisa con sector_config.dataResetAt que el negocio se reinició.
// Se limpia la caché local de ese negocio una sola vez para que no sigan
// apareciendo productos, ventas o compras viejas que el servidor ya borró.
export async function applyLocalDataReset(businessId, token) {
  if (!businessId || !token) return false;
  if (readMarker(businessId) === String(token)) return false;

  const tables = BUSINESS_TABLES.map((name) => db[name]).filter(Boolean);
  await db.transaction('rw', [...tables, db.pending_operations, db.sync_state], async () => {
    for (const table of tables) {
      await table.where('business_id').equals(businessId).delete();
    }
    const operations = await db.pending_operations.toArray();
    const stale = operations.filter((op) => (
      op.business_id === businessId
      || (!op.business_id && (op.payload?.business_id === businessId || op.payload?.businessId === businessId))
    ));
    if (stale.length > 0) {
      await db.pending_operations.bulkDelete(stale.map((op) => op.id));
    }
    await db.sync_state.delete(businessId);
  });

  try {
    localStorage.setItem(`${RESET_KEY_PREFIX}${businessId}`, String(token));
    localStorage.removeItem('mg-product-form-draft');
  } catch {
    return false;
  }
  return true;
}
