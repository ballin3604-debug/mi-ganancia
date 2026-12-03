import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, generateUUID } from './localDb';
import {
  addPromotion,
  deletePromotion,
  getPromotions,
  mapPromotion,
  updatePromotion,
} from './promotions';
import { getPendingOperations } from './syncEngine';

vi.mock('./supabaseClient', () => ({
  supabase: null,
  isSupabaseConfigured: false,
  supabaseConfigError: '',
  assertSupabase: () => { throw new Error('Supabase not configured in tests'); },
}));

const businessId = 'biz-promos';
const userId = 'user-promos';

describe('servicio de promociones offline-first', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('mapea filas snake_case a camelCase', () => {
    const mapped = mapPromotion({
      id: 'p1',
      business_id: businessId,
      name: 'Promo',
      type: 'percent',
      scope: 'product',
      target_ids: ['a', 'b'],
      value: '10',
      min_qty: '2',
      min_subtotal: '50',
      buy_qty: '2',
      pay_qty: '1',
      components: [{ product_id: 'a', qty: '2' }],
      combo_price: '35',
      days_of_week: [1, 2],
      active: true,
      stackable: true,
    });
    expect(mapped.targetIds).toEqual(['a', 'b']);
    expect(mapped.minQty).toBe(2);
    expect(mapped.minSubtotal).toBe(50);
    expect(mapped.buyQty).toBe(2);
    expect(mapped.payQty).toBe(1);
    expect(mapped.components).toEqual([{ productId: 'a', qty: 2 }]);
    expect(mapped.comboPrice).toBe(35);
    expect(mapped.daysOfWeek).toEqual([1, 2]);
    expect(mapped.stackable).toBe(true);
  });

  it('crea una promoción local y encola ADD_PROMOTION', async () => {
    const created = await addPromotion(businessId, userId, {
      name: 'Martes 2x1',
      description: 'Bebidas',
      type: 'bxgy',
      scope: 'product',
      targetIds: ['prod-1'],
      buyQty: 2,
      payQty: 1,
      daysOfWeek: [2],
      active: true,
    });

    const stored = await db.promotions.get(created.id);
    expect(stored).toBeTruthy();
    expect(stored.business_id).toBe(businessId);
    expect(stored.target_ids).toEqual(['prod-1']);
    expect(stored.buy_qty).toBe(2);

    const pending = await getPendingOperations();
    const op = pending.find((row) => row.operation_type === 'ADD_PROMOTION' && row.payload.id === created.id);
    expect(op).toBeTruthy();
    expect(op.payload.name).toBe('Martes 2x1');
  });

  it('lista las promociones por prioridad y nombre', async () => {
    const first = await addPromotion(businessId, userId, {
      name: 'Baja', type: 'percent', scope: 'product', targetIds: ['p'], value: 5, priority: 1,
    });
    const second = await addPromotion(businessId, userId, {
      name: 'Alta', type: 'percent', scope: 'product', targetIds: ['p'], value: 5, priority: 9,
    });

    const rows = await getPromotions(businessId);
    expect(rows.map((row) => row.id)).toEqual([second.id, first.id]);
  });

  it('actualiza y encola UPDATE_PROMOTION', async () => {
    const created = await addPromotion(businessId, userId, {
      name: 'Promo', type: 'percent', scope: 'product', targetIds: ['p'], value: 10,
    });
    await updatePromotion(businessId, userId, created.id, { name: 'Promo editada', active: false });

    const stored = await db.promotions.get(created.id);
    expect(stored.name).toBe('Promo editada');
    expect(stored.active).toBe(false);

    const pending = await getPendingOperations();
    const op = pending.find((row) => row.operation_type === 'UPDATE_PROMOTION' && row.payload.id === created.id);
    expect(op).toBeTruthy();
    expect(op.payload.name).toBe('Promo editada');
  });

  it('elimina y encola DELETE_PROMOTION', async () => {
    const created = await addPromotion(businessId, userId, {
      name: 'Promo', type: 'percent', scope: 'product', targetIds: ['p'], value: 10,
    });
    await deletePromotion(businessId, userId, created.id);

    expect(await db.promotions.get(created.id)).toBeUndefined();
    const pending = await getPendingOperations();
    const op = pending.find((row) => row.operation_type === 'DELETE_PROMOTION' && row.payload.id === created.id);
    expect(op).toBeTruthy();
  });

  it('normaliza combos con componentes y precio', async () => {
    const created = await addPromotion(businessId, userId, {
      name: 'Combo',
      type: 'combo',
      scope: 'combo',
      comboPrice: 30,
      components: [
        { productId: 'p1', qty: 1 },
        { productId: 'p2', qty: 2 },
      ],
      targetIds: ['ignorado'],
    });

    const stored = await db.promotions.get(created.id);
    expect(stored.scope).toBe('combo');
    expect(stored.target_ids).toEqual([]);
    expect(stored.components).toEqual([
      { productId: 'p1', qty: 1 },
      { productId: 'p2', qty: 2 },
    ]);
    expect(stored.combo_price).toBe(30);
  });

  it('ignora días de la semana inválidos', async () => {
    const created = await addPromotion(businessId, userId, {
      name: 'Promo', type: 'percent', scope: 'product', targetIds: [generateUUID()], value: 10,
      daysOfWeek: [0, 1, 6, 9, -1],
    });
    const stored = await db.promotions.get(created.id);
    expect(stored.days_of_week).toEqual([0, 1, 6]);
  });
});
