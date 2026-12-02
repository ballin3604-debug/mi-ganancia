import { describe, expect, it } from 'vitest';
import { buildProductAnalysis, buildProductTrend } from './productAnalysis';

function localDate(year, month, day, hour = 12) {
  return new Date(year, month - 1, day, hour, 0, 0);
}

const products = [
  { id: 'p1', name: 'BLACK', category: 'Energizantes', price: 8, supplierPrice: 5, stock: 14, imageData: 'black.png' },
  { id: 'p2', name: 'PACEÑA GORDITA', category: 'Galletas', price: 10, supplierPrice: 7, stock: 20 },
  { id: 'p3', name: 'AGUA 3LTS', category: 'Bebidas', price: 10, supplierPrice: null, stock: 5 },
];

const sales = [
  {
    id: 's1',
    total: 64,
    paymentMethod: 'cash',
    createdAt: { toDate: () => localDate(2026, 12, 1, 10) },
  },
  {
    id: 's2',
    total: 30,
    paymentMethod: 'mixto',
    montoEfectivo: 10,
    montoQR: 20,
    createdAt: { toDate: () => localDate(2026, 12, 2, 15) },
  },
  {
    id: 'cancelled',
    total: 8,
    paymentMethod: 'cash',
    status: 'cancelled',
    createdAt: { toDate: () => localDate(2026, 12, 3, 10) },
  },
  {
    id: 'outside',
    total: 8,
    paymentMethod: 'qr',
    createdAt: { toDate: () => localDate(2026, 11, 30, 10) },
  },
];

const saleItems = [
  { saleId: 's1', productId: 'p1', productName: 'BLACK', category: 'Energizantes', quantity: 3, price: 8, subtotal: 24, supplierPrice: 5 },
  { saleId: 's2', productId: 'p1', productName: 'BLACK', category: 'Energizantes', quantity: 3, price: 8, subtotal: 24, supplierPrice: 5 },
  { saleId: 's1', productId: 'p2', productName: 'PACEÑA GORDITA', category: 'Galletas', quantity: 4, price: 10, subtotal: 40, supplierPrice: 7 },
  { saleId: 's1', productId: 'p3', productName: 'AGUA 3LTS', category: 'Bebidas', quantity: 1, price: 10, subtotal: 10, supplierPrice: null },
  { saleId: 'cancelled', productId: 'p1', productName: 'BLACK', category: 'Energizantes', quantity: 1, price: 8, subtotal: 8, supplierPrice: 5 },
  { saleId: 'outside', productId: 'p1', productName: 'BLACK', category: 'Energizantes', quantity: 1, price: 8, subtotal: 8, supplierPrice: 5 },
];

const baseArgs = {
  sales,
  saleItems,
  products,
  startDate: '2026-12-01',
  endDate: '2026-12-31',
  saleNumberById: { s1: 68, s2: 72 },
};

describe('análisis de productos', () => {
  it('agrupa por producto y calcula unidades, ingresos, costo y ganancia', () => {
    const { products: result } = buildProductAnalysis(baseArgs);
    const black = result.find((product) => product.productId === 'p1');

    expect(black.productName).toBe('BLACK');
    expect(black.quantity).toBe(6);
    expect(black.revenue).toBe(48);
    expect(black.cost).toBe(30);
    expect(black.profit).toBe(18);
    expect(black.margin).toBe(37.5);
    expect(black.stock).toBe(14);
    expect(black.supplierPrice).toBe(5);
    expect(black.salePrice).toBe(8);
    expect(black.rank).toBe(1);
  });

  it('separa el cobro en efectivo y QR, incluso en pagos mixtos', () => {
    const { products: result } = buildProductAnalysis(baseArgs);
    const black = result.find((product) => product.productId === 'p1');

    expect(black.cashRevenue).toBe(32);
    expect(black.qrRevenue).toBe(16);
    expect(black.otherRevenue).toBe(0);
  });

  it('arma el histórico por venta y las fechas únicas', () => {
    const { products: result } = buildProductAnalysis(baseArgs);
    const black = result.find((product) => product.productId === 'p1');

    expect(black.saleDates).toEqual(['2026-12-01', '2026-12-02']);
    expect(black.salesCount).toBe(2);
    expect(black.history[0].saleId).toBe('s2');
    expect(black.history[0].saleNumber).toBe(72);
    expect(black.history[0].quantity).toBe(3);
    expect(black.history[0].revenue).toBe(24);
    expect(black.history[1].saleNumber).toBe(68);
  });

  it('ignora ventas canceladas y ventas fuera del periodo', () => {
    const { products: result } = buildProductAnalysis(baseArgs);
    const black = result.find((product) => product.productId === 'p1');

    expect(black.quantity).toBe(6);
    expect(black.history.map((entry) => entry.saleId)).toEqual(['s2', 's1']);
    expect(result.some((product) => product.quantity === 7)).toBe(false);
  });

  it('marca el producto cuando le falta el precio de compra', () => {
    const { products: result } = buildProductAnalysis(baseArgs);
    const water = result.find((product) => product.productId === 'p3');

    expect(water.hasCompleteCost).toBe(false);
    expect(water.margin).toBeNull();
    expect(water.missingCostUnits).toBe(1);
  });

  it('calcula los totales del periodo', () => {
    const { totals } = buildProductAnalysis(baseArgs);

    expect(totals.quantity).toBe(11);
    expect(totals.revenue).toBe(98);
    expect(totals.profit).toBe(40);
    expect(totals.cash).toBe(82);
    expect(totals.qr).toBe(16);
  });

  it('genera la tendencia diaria con días sin ventas en cero', () => {
    const { products: result } = buildProductAnalysis(baseArgs);
    const black = result.find((product) => product.productId === 'p1');
    const trend = buildProductTrend(black, '2026-12-01', '2026-12-03');

    expect(trend).toEqual([
      { date: '2026-12-01', value: 24 },
      { date: '2026-12-02', value: 24 },
      { date: '2026-12-03', value: 0 },
    ]);
  });
});
