import Dexie from 'dexie';

export const db = new Dexie('MiGananciaDB');

// Version 1 schema
db.version(1).stores({
  products: 'id, name, category, stock, business_id',
  sales: 'id, payment_method, total, created_at, business_id, client_generated_id',
  sale_items: 'id, sale_id, product_id, business_id',
  debts: 'id, client_name, status, created_at, business_id',
  expenses: 'id, category, amount, created_at, business_id',
  replenishments: 'id, product_id, created_at, business_id',
  clientes: 'id, name, nit, business_id',
  pending_operations: 'id, operation_type, status, created_at, retry_count, last_attempt_at'
});

// Version 2 schema: adds business_settings table
db.version(2).stores({
  products: 'id, name, category, stock, business_id',
  sales: 'id, payment_method, total, created_at, business_id, client_generated_id',
  sale_items: 'id, sale_id, product_id, business_id',
  debts: 'id, client_name, status, created_at, business_id',
  expenses: 'id, category, amount, created_at, business_id',
  replenishments: 'id, product_id, created_at, business_id',
  clientes: 'id, name, nit, business_id',
  pending_operations: 'id, operation_type, status, created_at, retry_count, last_attempt_at',
  business_settings: 'business_id'
});

// Version 3 schema: adds profiles table for offline profile caching
db.version(3).stores({
  products: 'id, name, category, stock, business_id',
  sales: 'id, payment_method, total, created_at, business_id, client_generated_id',
  sale_items: 'id, sale_id, product_id, business_id',
  debts: 'id, client_name, status, created_at, business_id',
  expenses: 'id, category, amount, created_at, business_id',
  replenishments: 'id, product_id, created_at, business_id',
  clientes: 'id, name, nit, business_id',
  pending_operations: 'id, operation_type, status, created_at, retry_count, last_attempt_at',
  business_settings: 'business_id',
  profiles: 'id'
});

// Version 4 schema: adds cart_drafts table for in-progress sale recovery
db.version(4).stores({
  products: 'id, name, category, stock, business_id',
  sales: 'id, payment_method, total, created_at, business_id, client_generated_id',
  sale_items: 'id, sale_id, product_id, business_id',
  debts: 'id, client_name, status, created_at, business_id',
  expenses: 'id, category, amount, created_at, business_id',
  replenishments: 'id, product_id, created_at, business_id',
  clientes: 'id, name, nit, business_id',
  pending_operations: 'id, operation_type, status, created_at, retry_count, last_attempt_at',
  business_settings: 'business_id',
  profiles: 'id',
  cart_drafts: 'id, business_id, user_id'
});

// Version 5 schema: scopes pending_operations by business_id (was unscoped —
// on a shared device with more than one business, queued writes/errors from
// one business could be processed or shown under another business's session)
db.version(5).stores({
  products: 'id, name, category, stock, business_id',
  sales: 'id, payment_method, total, created_at, business_id, client_generated_id',
  sale_items: 'id, sale_id, product_id, business_id',
  debts: 'id, client_name, status, created_at, business_id',
  expenses: 'id, category, amount, created_at, business_id',
  replenishments: 'id, product_id, created_at, business_id',
  clientes: 'id, name, nit, business_id',
  pending_operations: 'id, operation_type, status, created_at, retry_count, last_attempt_at, business_id',
  business_settings: 'business_id',
  profiles: 'id',
  cart_drafts: 'id, business_id, user_id'
});

// Version 6 schema: adds purchase_drafts table, análogo a cart_drafts pero
// para una compra en curso (Compras) — antes, salir de la app a mitad de
// registrar una compra (p.ej. abrir la calculadora del celular) perdía todo
// lo tipeado porque nada se persistía hasta el submit final.
db.version(6).stores({
  products: 'id, name, category, stock, business_id',
  sales: 'id, payment_method, total, created_at, business_id, client_generated_id',
  sale_items: 'id, sale_id, product_id, business_id',
  debts: 'id, client_name, status, created_at, business_id',
  expenses: 'id, category, amount, created_at, business_id',
  replenishments: 'id, product_id, created_at, business_id',
  clientes: 'id, name, nit, business_id',
  pending_operations: 'id, operation_type, status, created_at, retry_count, last_attempt_at, business_id',
  business_settings: 'business_id',
  profiles: 'id',
  cart_drafts: 'id, business_id, user_id',
  purchase_drafts: 'id, business_id, user_id'
});

// Version 8 schema: branch_stock + transfers (Fase 2: stock por sede).
// products.stock queda como TOTAL (caché mantenido por deltas).
db.version(8).stores({
  products: 'id, name, category, stock, business_id',
  sales: 'id, payment_method, total, created_at, business_id, client_generated_id',
  sale_items: 'id, sale_id, product_id, business_id',
  debts: 'id, client_name, status, created_at, business_id',
  expenses: 'id, category, amount, created_at, business_id',
  replenishments: 'id, product_id, created_at, business_id',
  clientes: 'id, name, nit, business_id',
  pending_operations: 'id, operation_type, status, created_at, retry_count, last_attempt_at, business_id',
  business_settings: 'business_id',
  profiles: 'id',
  cart_drafts: 'id, business_id, user_id',
  purchase_drafts: 'id, business_id, user_id',
  branch_stock: 'id, business_id, branch_id, product_id',
  transfers: 'id, business_id, product_id, created_at'
});

// Version 9 schema: adds sync_state, donde el sync incremental guarda sus
// watermarks por tabla (máximo updated_at/created_at ya visto del servidor).
// Sin esto no hay memoria de "hasta dónde bajé" y se volvería a bajar todo.
db.version(9).stores({
  products: 'id, name, category, stock, business_id',
  sales: 'id, payment_method, total, created_at, business_id, client_generated_id',
  sale_items: 'id, sale_id, product_id, business_id',
  debts: 'id, client_name, status, created_at, business_id',
  expenses: 'id, category, amount, created_at, business_id',
  replenishments: 'id, product_id, created_at, business_id',
  clientes: 'id, name, nit, business_id',
  pending_operations: 'id, operation_type, status, created_at, retry_count, last_attempt_at, business_id',
  business_settings: 'business_id',
  profiles: 'id',
  cart_drafts: 'id, business_id, user_id',
  purchase_drafts: 'id, business_id, user_id',
  branch_stock: 'id, business_id, branch_id, product_id',
  transfers: 'id, business_id, product_id, created_at',
  sync_state: 'business_id'
});

// Version 10 schema: enriches pending_operations with audit metadata
// (created_by, branch_id, device_id, origin, server_confirmed_at) and
// adds an index on status so the UI can quickly query pending/error/confirmed
// operations without scanning the whole table.
db.version(10).stores({
  products: 'id, name, category, stock, business_id',
  sales: 'id, payment_method, total, created_at, business_id, client_generated_id',
  sale_items: 'id, sale_id, product_id, business_id',
  debts: 'id, client_name, status, created_at, business_id',
  expenses: 'id, category, amount, created_at, business_id',
  replenishments: 'id, product_id, created_at, business_id',
  clientes: 'id, name, nit, business_id',
  pending_operations: 'id, operation_type, status, created_at, retry_count, last_attempt_at, business_id, created_by, branch_id, device_id, [status+business_id]',
  business_settings: 'business_id',
  profiles: 'id',
  cart_drafts: 'id, business_id, user_id',
  purchase_drafts: 'id, business_id, user_id',
  branch_stock: 'id, business_id, branch_id, product_id',
  transfers: 'id, business_id, product_id, created_at',
  sync_state: 'business_id'
}).upgrade(async (tx) => {
  // Backfill missing metadata for older pending_operations rows.
  await tx.table('pending_operations').toCollection().modify((op) => {
    if (op.status === undefined || op.status === null) op.status = 'pending';
    if (op.created_by === undefined) op.created_by = null;
    if (op.branch_id === undefined) op.branch_id = null;
    if (op.device_id === undefined) op.device_id = null;
    if (op.origin === undefined) op.origin = 'offline';
    if (op.server_confirmed_at === undefined) op.server_confirmed_at = null;
  });
});

// Version 11 schema: adds sync_status to sales so the UI can distinguish
// sales that are still local-only from those confirmed by the server.
db.version(11).stores({
  products: 'id, name, category, stock, business_id',
  sales: 'id, payment_method, total, created_at, business_id, client_generated_id, sync_status',
  sale_items: 'id, sale_id, product_id, business_id',
  debts: 'id, client_name, status, created_at, business_id',
  expenses: 'id, category, amount, created_at, business_id',
  replenishments: 'id, product_id, created_at, business_id',
  clientes: 'id, name, nit, business_id',
  pending_operations: 'id, operation_type, status, created_at, retry_count, last_attempt_at, business_id, created_by, branch_id, device_id, [status+business_id]',
  business_settings: 'business_id',
  profiles: 'id',
  cart_drafts: 'id, business_id, user_id',
  purchase_drafts: 'id, business_id, user_id',
  branch_stock: 'id, business_id, branch_id, product_id',
  transfers: 'id, business_id, product_id, created_at',
  sync_state: 'business_id'
}).upgrade(async (tx) => {
  // Existing sales created before this schema are assumed confirmed because
  // they were written by an older app version that deleted the outbox op
  // immediately after the server call. New sales will start as 'local'.
  await tx.table('sales').toCollection().modify((sale) => {
    if (sale.sync_status === undefined) sale.sync_status = 'confirmed';
  });
});

// Version 12 schema: cachea sedes y el negocio para que la app pueda arrancar
// y vender sin internet desde el primer uso posterior a la sincronización.
// Antes, BranchContext fallaba al no poder leer `branches` y los recibos
// perdían el nombre real del negocio.
db.version(12).stores({
  products: 'id, name, category, stock, business_id',
  sales: 'id, payment_method, total, created_at, business_id, client_generated_id, sync_status',
  sale_items: 'id, sale_id, product_id, business_id',
  debts: 'id, client_name, status, created_at, business_id',
  expenses: 'id, category, amount, created_at, business_id',
  replenishments: 'id, product_id, created_at, business_id',
  clientes: 'id, name, nit, business_id',
  pending_operations: 'id, operation_type, status, created_at, retry_count, last_attempt_at, business_id, created_by, branch_id, device_id, [status+business_id]',
  business_settings: 'business_id',
  profiles: 'id',
  cart_drafts: 'id, business_id, user_id',
  purchase_drafts: 'id, business_id, user_id',
  branch_stock: 'id, business_id, branch_id, product_id',
  transfers: 'id, business_id, product_id, created_at',
  sync_state: 'business_id',
  branches: 'id, business_id, is_main, name',
  businesses: 'id, name'
});

// Version 13: edición y cancelación de pedidos. `sales.status` distingue los
// pedidos vigentes de los cancelados y `sale_changes` guarda la bitácora de
// cada producto añadido, retirado o con cantidad ajustada.
db.version(13).stores({
  products: 'id, name, category, stock, business_id',
  sales: 'id, payment_method, total, created_at, business_id, client_generated_id, sync_status, status',
  sale_items: 'id, sale_id, product_id, business_id',
  debts: 'id, client_name, status, created_at, business_id',
  expenses: 'id, category, amount, created_at, business_id',
  replenishments: 'id, product_id, created_at, business_id',
  clientes: 'id, name, nit, business_id',
  pending_operations: 'id, operation_type, status, created_at, retry_count, last_attempt_at, business_id, created_by, branch_id, device_id, [status+business_id]',
  business_settings: 'business_id',
  profiles: 'id',
  cart_drafts: 'id, business_id, user_id',
  purchase_drafts: 'id, business_id, user_id',
  branch_stock: 'id, business_id, branch_id, product_id',
  transfers: 'id, business_id, product_id, created_at',
  sync_state: 'business_id',
  branches: 'id, business_id, is_main, name',
  businesses: 'id, name',
  sale_changes: 'id, business_id, sale_id, event_type, created_at, [business_id+created_at]'
}).upgrade(async (tx) => {
  await tx.table('sales').toCollection().modify((sale) => {
    if (!sale.status) sale.status = 'completed';
    if (!sale.updated_at) sale.updated_at = sale.created_at || new Date().toISOString();
  });
});

db.version(14).stores({
  products: 'id, name, category, stock, business_id',
  sales: 'id, payment_method, total, created_at, business_id, client_generated_id, sync_status, status',
  sale_items: 'id, sale_id, product_id, business_id',
  debts: 'id, client_name, status, created_at, business_id',
  expenses: 'id, category, amount, created_at, business_id',
  replenishments: 'id, product_id, created_at, business_id',
  clientes: 'id, name, nit, business_id',
  pending_operations: 'id, operation_type, status, created_at, retry_count, last_attempt_at, business_id, created_by, branch_id, device_id, [status+business_id]',
  business_settings: 'business_id',
  profiles: 'id',
  cart_drafts: 'id, business_id, user_id',
  purchase_drafts: 'id, business_id, user_id',
  branch_stock: 'id, business_id, branch_id, product_id',
  transfers: 'id, business_id, product_id, created_at',
  sync_state: 'business_id',
  branches: 'id, business_id, is_main, name',
  businesses: 'id, name',
  sale_changes: 'id, business_id, sale_id, event_type, created_at, [business_id+created_at]',
  cash_arqueos: 'id, business_id, branch_id, closed_at, [business_id+branch_id+closed_at]'
});

db.version(15).stores({
  products: 'id, name, category, stock, business_id',
  sales: 'id, payment_method, total, created_at, business_id, client_generated_id, sync_status, status',
  sale_items: 'id, sale_id, product_id, business_id',
  debts: 'id, client_name, status, created_at, business_id',
  expenses: 'id, category, amount, created_at, business_id',
  replenishments: 'id, product_id, created_at, business_id',
  clientes: 'id, name, nit, business_id',
  pending_operations: 'id, operation_type, status, created_at, retry_count, last_attempt_at, business_id, created_by, branch_id, device_id, [status+business_id]',
  business_settings: 'business_id',
  profiles: 'id',
  cart_drafts: 'id, business_id, user_id',
  purchase_drafts: 'id, business_id, user_id',
  branch_stock: 'id, business_id, branch_id, product_id',
  transfers: 'id, business_id, product_id, created_at',
  sync_state: 'business_id',
  branches: 'id, business_id, is_main, name',
  businesses: 'id, name',
  sale_changes: 'id, business_id, sale_id, event_type, created_at, [business_id+created_at]',
  cash_arqueos: 'id, business_id, branch_id, closed_at, [business_id+branch_id+closed_at]',
  cash_sessions: 'id, business_id, branch_id, cashier_id, status, opened_at, [business_id+branch_id+status]'
});

// Version 16: cachea a todo el equipo (no solo al usuario logueado) para que
// Equipo y Arqueo puedan verificar turnos aunque el dueño esté sin internet.
db.version(16).stores({
  products: 'id, name, category, stock, business_id',
  sales: 'id, payment_method, total, created_at, business_id, client_generated_id, sync_status, status',
  sale_items: 'id, sale_id, product_id, business_id',
  debts: 'id, client_name, status, created_at, business_id',
  expenses: 'id, category, amount, created_at, business_id',
  replenishments: 'id, product_id, created_at, business_id',
  clientes: 'id, name, nit, business_id',
  pending_operations: 'id, operation_type, status, created_at, retry_count, last_attempt_at, business_id, created_by, branch_id, device_id, [status+business_id]',
  business_settings: 'business_id',
  profiles: 'id',
  cart_drafts: 'id, business_id, user_id',
  purchase_drafts: 'id, business_id, user_id',
  branch_stock: 'id, business_id, branch_id, product_id',
  transfers: 'id, business_id, product_id, created_at',
  sync_state: 'business_id',
  branches: 'id, business_id, is_main, name',
  businesses: 'id, name',
  sale_changes: 'id, business_id, sale_id, event_type, created_at, [business_id+created_at]',
  cash_arqueos: 'id, business_id, branch_id, closed_at, [business_id+branch_id+closed_at]',
  cash_sessions: 'id, business_id, branch_id, cashier_id, status, opened_at, [business_id+branch_id+status]',
  team_members: 'id, business_id, role, status'
});

// Version 17: limpieza local tras reiniciar cajas, arqueos y turnos.
db.version(17).stores({
  products: 'id, name, category, stock, business_id',
  sales: 'id, payment_method, total, created_at, business_id, client_generated_id, sync_status, status',
  sale_items: 'id, sale_id, product_id, business_id',
  debts: 'id, client_name, status, created_at, business_id',
  expenses: 'id, category, amount, created_at, business_id',
  replenishments: 'id, product_id, created_at, business_id',
  clientes: 'id, name, nit, business_id',
  pending_operations: 'id, operation_type, status, created_at, retry_count, last_attempt_at, business_id, created_by, branch_id, device_id, [status+business_id]',
  business_settings: 'business_id',
  profiles: 'id',
  cart_drafts: 'id, business_id, user_id',
  purchase_drafts: 'id, business_id, user_id',
  branch_stock: 'id, business_id, branch_id, product_id',
  transfers: 'id, business_id, product_id, created_at',
  sync_state: 'business_id',
  branches: 'id, business_id, is_main, name',
  businesses: 'id, name',
  sale_changes: 'id, business_id, sale_id, event_type, created_at, [business_id+created_at]',
  cash_arqueos: 'id, business_id, branch_id, closed_at, [business_id+branch_id+closed_at]',
  cash_sessions: 'id, business_id, branch_id, cashier_id, status, opened_at, [business_id+branch_id+status]',
  team_members: 'id, business_id, role, status'
}).upgrade(async (tx) => {
  await tx.table('cash_sessions').clear();
  await tx.table('cash_arqueos').clear();
  await tx.table('team_members').clear();
  await tx.table('profiles').toCollection().modify({
    shift_label: null,
    shift_start: null,
    shift_end: null,
    shift_days: null,
  });
  const pending = await tx.table('pending_operations').toArray();
  const stale = pending.filter((op) => (
    op.operation_type === 'OPEN_CASH_SESSION'
    || op.operation_type === 'CLOSE_CASH_SESSION'
    || op.operation_type === 'ADD_CASH_ARQUEO'
  ));
  if (stale.length > 0) {
    await tx.table('pending_operations').bulkDelete(stale.map((op) => op.id));
  }
});

// Version 18: alertas de alteración del precio de compra por paquete/caja.
// Se guardan localmente para que el Inicio las muestre aun sin conexión y se
// sincronizan con la tabla purchase_price_alerts.
db.version(18).stores({
  purchase_price_alerts: 'id, business_id, product_id, status, created_at, updated_at, [business_id+status]'
});

// Version 19: cajeros locales para Terminal de PC (usuario/contraseña local,
// entrada/salida por sesión de caja). Se sincronizan bajo la sesión del dueño.
db.version(19).stores({
  local_cashiers: 'id, business_id, username_normalized, active, updated_at, [business_id+active], [business_id+username_normalized]'
});

// Version 20: promociones, descuentos y combos configurables por negocio.
db.version(20).stores({
  promotions: 'id, business_id, active, type, scope, updated_at, [business_id+active]'
});

// Version 21: insumos de restaurante y sus compras/reabastecimientos.
// Los insumos no son productos vendibles: se compran, suman stock interno
// y cada compra genera un egreso de categoría "Insumos".
db.version(21).stores({
  supplies: 'id, business_id, name, category, stock, updated_at, [business_id+name]',
  supply_replenishments: 'id, business_id, supply_id, proforma_id, created_at, [business_id+created_at], [supply_id+created_at]'
});

// Version 22: caja chica para gastos menores con concepto y monto.
db.version(22).stores({
  caja_chica: 'id, business_id, type, created_at, [business_id+created_at]'
});

db.version(23).stores({
  sales: 'id, payment_method, total, created_at, business_id, client_generated_id, sync_status, status, customer_id, document_type',
  clientes: 'id, name, nit, client_type, business_id',
});

export function generateUUID() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  // Fallback for older browsers or insecure contexts
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
