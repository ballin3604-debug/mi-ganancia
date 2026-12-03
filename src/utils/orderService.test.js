import { describe, expect, it } from 'vitest';
import { ORDER_SERVICE_OPTIONS, formatOrderServiceLabel, isOrderServiceLabel } from './orderService';
import { buildCustomerTicket, buildKitchenTicket } from './printTickets';

describe('orderService y tickets Mesa / Para llevar', () => {
  it('expone las opciones Mesa y Para llevar y las formatea', () => {
    expect(ORDER_SERVICE_OPTIONS.map((o) => o.label)).toEqual(['Mesa', 'Para llevar']);
    expect(formatOrderServiceLabel('mesa')).toBe('Mesa');
    expect(formatOrderServiceLabel('para_llevar')).toBe('Para llevar');
    expect(formatOrderServiceLabel('')).toBe('');
    expect(isOrderServiceLabel('Mesa')).toBe(true);
    expect(isOrderServiceLabel('para llevar')).toBe(true);
    expect(isOrderServiceLabel('Cliente Ocasional')).toBe(false);
  });

  it('incluye Mesa / Para llevar en ticket de cliente restaurante y comanda de cocina', () => {
    const restaurantSettings = { sector_config: { features: { dishes: true } } };
    const sale = {
      id: 'sale-1',
      total: 37,
      clientName: 'Para llevar',
      clientNit: '0',
      sellerName: 'Ana',
      paymentMethod: 'cash',
      date: new Date('2026-12-02T21:10:00.000Z'),
    };
    const items = [{ quantity: 1, productName: 'ALITAS CRSPY', price: 37, subtotal: 37 }];

    const customerLines = buildCustomerTicket({
      business: { name: 'FOO BAR' },
      settings: restaurantSettings,
      sale,
      items,
      saleNumber: 12,
    });
    expect(customerLines.some((l) => l.left === 'Consumo:' && l.right === 'Para llevar')).toBe(true);
    expect(customerLines.some((l) => l.left === 'CI/NIT:')).toBe(false);

    const kitchenLines = buildKitchenTicket({
      business: { name: 'FOO BAR' },
      sale: { ...sale, clientName: 'Mesa' },
      items,
      saleNumber: 12,
    });
    expect(kitchenLines.some((l) => l.text === 'MESA' && l.big === true)).toBe(true);
    expect(kitchenLines.some((l) => l.left === 'Cliente:')).toBe(false);
  });
});
