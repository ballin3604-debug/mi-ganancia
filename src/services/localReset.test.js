import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './localDb';
import { applyLocalDataReset } from './localReset';

const BUSINESS = 'biz-reset';
const OTHER = 'biz-otro';

async function seed() {
  await db.products.bulkPut([
    { id: 'p1', business_id: BUSINESS, name: 'Plato viejo', stock: 3 },
    { id: 'p2', business_id: OTHER, name: 'Producto otro', stock: 5 },
  ]);
  await db.sales.put({ id: 's1', business_id: BUSINESS, total: 10, created_at: new Date().toISOString() });
  await db.sale_items.put({ id: 'si1', business_id: BUSINESS, sale_id: 's1', product_id: 'p1' });
  await db.pending_operations.put({
    id: 'op1',
    business_id: BUSINESS,
    operation_type: 'REGISTER_SALE',
    status: 'pending',
    created_at: new Date().toISOString(),
  });
  await db.sync_state.put({ business_id: BUSINESS, sales: '2026-11-30T00:00:00Z' });
}

describe('applyLocalDataReset', () => {
  beforeEach(async () => {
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
});
