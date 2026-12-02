import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from './localDb';

const mockRpc = vi.hoisted(() => vi.fn());

vi.mock('./supabaseClient', () => ({
  supabase: {},
  assertSupabase: () => ({ rpc: mockRpc }),
  isSupabaseConfigured: true,
  supabaseConfigError: '',
}));

const {
  applyLocalDataReset,
  applyLocalOperationsReset,
  resetBusinessOperations,
} = await import('./localReset');

const BUSINESS = 'biz-reset';
const OTHER = 'biz-otro';

async function seed() {
  await db.products.bulkPut([
    { id: 'p1', business_id: BUSINESS, name: 'Coca Cola 2L', stock: 12 },
    { id: 'p2', business_id: OTHER, name: 'Producto otro', stock: 5 },
  ]);
  await db.branch_stock.put({ id: 'bs1', business_id: BUSINESS, branch_id: 'br1', product_id: 'p1', stock: 12 });
  await db.sales.put({ id: 's1', business_id: BUSINESS, total: 10, created_at: new Date().toISOString() });
  await db.sale_items.put({ id: 'si1', business_id: BUSINESS, sale_id: 's1', product_id: 'p1' });
  await db.replenishments.put({ id: 'rep1', business_id: BUSINESS, product_id: 'p1', created_at: new Date().toISOString() });
  await db.expenses.put({ id: 'exp1', business_id: BUSINESS, amount: 25, created_at: new Date().toISOString() });
  await db.debts.put({ id: 'deb1', business_id: BUSINESS, client_name: 'Luis', status: 'pending', created_at: new Date().toISOString() });
  await db.clientes.put({ id: 'cli1', business_id: BUSINESS, name: 'Juan' });
  await db.cash_arqueos.put({ id: 'arq1', business_id: BUSINESS, branch_id: 'br1', closed_at: new Date().toISOString() });
  await db.cash_sessions.put({ id: 'cs1', business_id: BUSINESS, branch_id: 'br1', status: 'open', opened_at: new Date().toISOString() });
  await db.local_cashiers.put({ id: 'lc1', business_id: BUSINESS, username: 'cajero1', display_name: 'Carlos', active: true });
  await db.team_members.put({ id: 'tm1', business_id: BUSINESS, role: 'cashier', status: 'active' });
  await db.profiles.bulkPut([
    { id: 'owner-1', business_id: BUSINESS, role: 'owner', status: 'active' },
    { id: 'cashier-1', business_id: BUSINESS, role: 'cashier', status: 'active' },
  ]);
  await db.business_settings.put({ business_id: BUSINESS, sector_config: { terminalOpeningCash: 200 } });
  await db.businesses.put({ id: BUSINESS, name: 'Mi Local', join_code: 'VIEJO1', owner_code: 'OWN123' });
  await db.pending_operations.bulkPut([
    {
      id: 'op1',
      business_id: BUSINESS,
      operation_type: 'REGISTER_SALE',
      status: 'pending',
      created_at: new Date().toISOString(),
    },
    {
      id: 'op-prod',
      business_id: BUSINESS,
      operation_type: 'ADD_PRODUCT',
      status: 'pending',
      created_at: new Date().toISOString(),
    },
  ]);
  await db.sync_state.put({ business_id: BUSINESS, sales: '2026-11-30T00:00:00Z' });
}

describe('localReset', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await db.delete();
    await db.open();
    localStorage.clear();
    await seed();
  });

  it('limpia solo los datos del negocio reiniciado y guarda la marca', async () => {
    expect(await applyLocalDataReset(BUSINESS, 'reset-1')).toBe(true);

    expect(await db.products.where('business_id').equals(BUSINESS).count()).toBe(0);
    expect(await db.products.where('business_id').equals(OTHER).count()).toBe(1);
    expect(await db.sales.where('business_id').equals(BUSINESS).count()).toBe(0);
    expect(await db.sale_items.where('business_id').equals(BUSINESS).count()).toBe(0);
    expect(await db.pending_operations.where('business_id').equals(BUSINESS).count()).toBe(0);
    expect(await db.sync_state.get(BUSINESS)).toBeUndefined();
    expect(localStorage.getItem(`mg-data-reset-${BUSINESS}`)).toBe('reset-1');
  });

  it('no vuelve a limpiar con la misma marca y sí con una nueva', async () => {
    expect(await applyLocalDataReset(BUSINESS, 'reset-1')).toBe(true);
    await db.products.put({ id: 'p3', business_id: BUSINESS, name: 'Producto nuevo', stock: 1 });

    expect(await applyLocalDataReset(BUSINESS, 'reset-1')).toBe(false);
    expect(await db.products.where('business_id').equals(BUSINESS).count()).toBe(1);

    expect(await applyLocalDataReset(BUSINESS, 'reset-2')).toBe(true);
    expect(await db.products.where('business_id').equals(BUSINESS).count()).toBe(0);
  });

  it('applyLocalOperationsReset limpia compras, ventas, usuarios y arqueos conservando inventario', async () => {
    localStorage.setItem('mg_terminal_session', JSON.stringify({ businessId: BUSINESS, cashierId: 'lc1' }));

    expect(await applyLocalOperationsReset(BUSINESS, 'ops-1')).toBe(true);

    expect(await db.products.where('business_id').equals(BUSINESS).count()).toBe(1);
    expect(await db.branch_stock.where('business_id').equals(BUSINESS).count()).toBe(1);
    expect(await db.profiles.get('owner-1')).toBeTruthy();
    expect(await db.profiles.get('cashier-1')).toBeUndefined();
    expect(await db.sales.where('business_id').equals(BUSINESS).count()).toBe(0);
    expect(await db.sale_items.where('business_id').equals(BUSINESS).count()).toBe(0);
    expect(await db.replenishments.where('business_id').equals(BUSINESS).count()).toBe(0);
    expect(await db.expenses.where('business_id').equals(BUSINESS).count()).toBe(0);
    expect(await db.debts.where('business_id').equals(BUSINESS).count()).toBe(0);
    expect(await db.clientes.where('business_id').equals(BUSINESS).count()).toBe(0);
    expect(await db.cash_arqueos.where('business_id').equals(BUSINESS).count()).toBe(0);
    expect(await db.cash_sessions.where('business_id').equals(BUSINESS).count()).toBe(0);
    expect(await db.local_cashiers.where('business_id').equals(BUSINESS).count()).toBe(0);
    expect(await db.team_members.where('business_id').equals(BUSINESS).count()).toBe(0);
    expect(await db.pending_operations.get('op1')).toBeUndefined();
    expect(await db.pending_operations.get('op-prod')).toBeTruthy();
    expect(localStorage.getItem('mg_terminal_session')).toBeNull();
    expect(localStorage.getItem(`mg-ops-reset-${BUSINESS}`)).toBe('ops-1');
    expect(await applyLocalOperationsReset(BUSINESS, 'ops-1')).toBe(false);
  });

  it('resetBusinessOperations invoca el RPC y actualiza código y token conservando inventario', async () => {
    mockRpc.mockResolvedValueOnce({
      data: { ok: true, businessId: BUSINESS, joinCode: 'NUEVO9', operationsResetAt: '1796242000000' },
      error: null,
    });

    const result = await resetBusinessOperations(BUSINESS);

    expect(mockRpc).toHaveBeenCalledWith('reset_business_operations', { p_business_id: BUSINESS });
    expect(result.joinCode).toBe('NUEVO9');
    expect(await db.products.where('business_id').equals(BUSINESS).count()).toBe(1);
    expect(await db.sales.where('business_id').equals(BUSINESS).count()).toBe(0);
    expect((await db.businesses.get(BUSINESS))?.join_code).toBe('NUEVO9');
    expect((await db.businesses.get(BUSINESS))?.owner_code).toBeNull();
    expect((await db.business_settings.get(BUSINESS))?.sector_config?.operationsResetAt).toBe('1796242000000');
  });
});
