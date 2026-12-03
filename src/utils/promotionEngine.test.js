import { describe, expect, it } from 'vitest';
import { computeCartPromotions, isPromotionWithinSchedule } from './promotionEngine';

const NOW = new Date('2026-12-03T12:00:00');

function promo(overrides = {}) {
  return {
    id: 'promo-1',
    name: 'Promo',
    type: 'percent',
    scope: 'product',
    targetIds: ['p1'],
    value: 10,
    active: true,
    priority: 0,
    stackable: false,
    ...overrides,
  };
}

function line(overrides = {}) {
  return {
    key: 'line-1',
    productId: 'p1',
    category: 'Bebidas',
    unitPrice: 10,
    quantity: 1,
    ...overrides,
  };
}

describe('computeCartPromotions', () => {
  it('sin promociones devuelve el total bruto', () => {
    const result = computeCartPromotions({
      items: [line({ quantity: 3 })],
      promotions: [],
      now: NOW,
    });
    expect(result.grossTotal).toBe(30);
    expect(result.discountTotal).toBe(0);
    expect(result.total).toBe(30);
    expect(result.lines[0].netUnitPrice).toBe(10);
    expect(result.lines[0].netSubtotal).toBe(30);
  });

  it('aplica porcentaje por producto y deja precio neto por línea', () => {
    const result = computeCartPromotions({
      items: [line({ quantity: 3 })],
      promotions: [promo({ value: 10 })],
      now: NOW,
    });
    expect(result.discountTotal).toBe(3);
    expect(result.total).toBe(27);
    expect(result.lineDiscounts['line-1']).toBe(3);
    expect(result.lines[0].netUnitPrice).toBe(9);
    expect(result.lines[0].netSubtotal).toBe(27);
    expect(result.applied[0]).toMatchObject({ id: 'promo-1', type: 'percent', amount: 3 });
  });

  it('aplica monto fijo por unidad', () => {
    const result = computeCartPromotions({
      items: [line({ quantity: 2 })],
      promotions: [promo({ type: 'amount', value: 2 })],
      now: NOW,
    });
    expect(result.discountTotal).toBe(4);
    expect(result.total).toBe(16);
  });

  it('aplica lleva N paga M por grupos completos', () => {
    const result = computeCartPromotions({
      items: [line({ quantity: 5 })],
      promotions: [promo({ type: 'bxgy', buyQty: 2, payQty: 1, value: 0 })],
      now: NOW,
    });
    expect(result.discountTotal).toBe(20);
    expect(result.total).toBe(30);
  });

  it('aplica descuentos de categoría', () => {
    const result = computeCartPromotions({
      items: [line({ productId: 'p9', unitPrice: 20, quantity: 2 })],
      promotions: [promo({ scope: 'category', targetIds: ['Bebidas'], value: 25 })],
      now: NOW,
    });
    expect(result.discountTotal).toBe(10);
    expect(result.total).toBe(30);
  });

  it('aplica descuentos a subcategorías cuando el alcance es categoría', () => {
    const result = computeCartPromotions({
      items: [line({ productId: 'p9', category: 'Comida', subcategory: 'Hamburguesas', unitPrice: 20, quantity: 2 })],
      promotions: [promo({ scope: 'category', targetIds: ['Hamburguesas'], value: 10 })],
      now: NOW,
    });
    expect(result.discountTotal).toBe(4);
    expect(result.total).toBe(36);
  });

  it('respeta el mínimo de compra para descuentos de venta', () => {
    const result = computeCartPromotions({
      items: [line({ unitPrice: 20, quantity: 2 })],
      promotions: [promo({ scope: 'sale', targetIds: [], value: 10, minSubtotal: 100 })],
      now: NOW,
    });
    expect(result.discountTotal).toBe(0);
    expect(result.total).toBe(40);
  });

  it('elige el mayor ahorro y suma las acumulables', () => {
    const best = computeCartPromotions({
      items: [line({ quantity: 1 })],
      promotions: [
        promo({ id: 'a', value: 10 }),
        promo({ id: 'b', value: 20 }),
      ],
      now: NOW,
    });
    expect(best.discountTotal).toBe(2);
    expect(best.applied[0].id).toBe('b');

    const stackable = computeCartPromotions({
      items: [line({ quantity: 1 })],
      promotions: [
        promo({ id: 'a', value: 10, stackable: true }),
        promo({ id: 'b', value: 5, stackable: true }),
        promo({ id: 'c', value: 12, stackable: false }),
      ],
      now: NOW,
    });
    expect(stackable.discountTotal).toBe(1.5);
    expect(stackable.applied.map((entry) => entry.id)).toEqual(['a', 'b']);
  });

  it('desempata por prioridad cuando el ahorro es igual', () => {
    const result = computeCartPromotions({
      items: [line({ quantity: 1 })],
      promotions: [
        promo({ id: 'baja', value: 10, priority: 1 }),
        promo({ id: 'alta', value: 10, priority: 5 }),
      ],
      now: NOW,
    });
    expect(result.applied[0].id).toBe('alta');
  });

  it('detecta combos y consume unidades de sus componentes', () => {
    const result = computeCartPromotions({
      items: [
        line({ key: 'a', productId: 'p1', unitPrice: 20, quantity: 1 }),
        line({ key: 'b', productId: 'p2', unitPrice: 15, quantity: 1 }),
      ],
      promotions: [promo({
        id: 'combo',
        name: 'Combo',
        type: 'combo',
        scope: 'combo',
        targetIds: [],
        value: 0,
        comboPrice: 30,
        components: [
          { productId: 'p1', qty: 1 },
          { productId: 'p2', qty: 1 },
        ],
      })],
      now: NOW,
    });
    expect(result.grossTotal).toBe(35);
    expect(result.discountTotal).toBe(5);
    expect(result.total).toBe(30);
    expect(result.applied[0]).toMatchObject({ id: 'combo', type: 'combo', amount: 5 });
    expect(result.lineDiscounts.a + result.lineDiscounts.b).toBe(5);
  });

  it('un combo excluye sus productos de otros descuentos por línea', () => {
    const result = computeCartPromotions({
      items: [
        line({ key: 'a', productId: 'p1', unitPrice: 20, quantity: 1 }),
        line({ key: 'b', productId: 'p2', unitPrice: 15, quantity: 1 }),
      ],
      promotions: [
        promo({
          id: 'combo',
          type: 'combo',
          scope: 'combo',
          targetIds: [],
          comboPrice: 30,
          components: [
            { productId: 'p1', qty: 1 },
            { productId: 'p2', qty: 1 },
          ],
        }),
        promo({ id: 'mitad', type: 'percent', scope: 'product', targetIds: ['p1'], value: 50 }),
      ],
      now: NOW,
    });
    expect(result.discountTotal).toBe(5);
    expect(result.applied.map((entry) => entry.id)).toEqual(['combo']);
  });

  it('aplica varios combos sobre el mismo carrito', () => {
    const result = computeCartPromotions({
      items: [
        line({ key: 'a', productId: 'p1', unitPrice: 20, quantity: 2 }),
        line({ key: 'b', productId: 'p2', unitPrice: 15, quantity: 2 }),
      ],
      promotions: [promo({
        id: 'combo',
        type: 'combo',
        scope: 'combo',
        targetIds: [],
        comboPrice: 30,
        components: [
          { productId: 'p1', qty: 1 },
          { productId: 'p2', qty: 1 },
        ],
      })],
      now: NOW,
    });
    expect(result.discountTotal).toBe(10);
    expect(result.total).toBe(60);
    expect(result.applied[0].detail).toBe('2 combos');
  });

  it('aplica descuento de venta sobre lo que queda después de líneas y combos', () => {
    const result = computeCartPromotions({
      items: [line({ unitPrice: 100, quantity: 1 })],
      promotions: [
        promo({ id: 'linea', value: 10 }),
        promo({ id: 'venta', scope: 'sale', targetIds: [], value: 50 }),
      ],
      now: NOW,
    });
    expect(result.discountTotal).toBe(55);
    expect(result.total).toBe(45);
  });
});

describe('isPromotionWithinSchedule', () => {
  it('respeta días, horario y vigencia', () => {
    expect(isPromotionWithinSchedule(promo({ daysOfWeek: [4] }), NOW)).toBe(true);
    expect(isPromotionWithinSchedule(promo({ daysOfWeek: [1] }), NOW)).toBe(false);
    expect(isPromotionWithinSchedule(promo({ startTime: '09:00', endTime: '13:00' }), NOW)).toBe(true);
    expect(isPromotionWithinSchedule(promo({ startTime: '13:00', endTime: '14:00' }), NOW)).toBe(false);
    expect(isPromotionWithinSchedule(promo({ startsAt: '2026-12-04T00:00:00' }), NOW)).toBe(false);
    expect(isPromotionWithinSchedule(promo({ endsAt: '2026-12-01T00:00:00' }), NOW)).toBe(false);
  });

  it('admite horarios que cruzan la medianoche', () => {
    const night = new Date('2026-12-03T23:30:00');
    expect(isPromotionWithinSchedule(promo({ startTime: '22:00', endTime: '02:00' }), night)).toBe(true);
  });

  it('una promoción pausada nunca aplica', () => {
    expect(isPromotionWithinSchedule(promo({ active: false }), NOW)).toBe(false);
  });
});
