import { describe, expect, it } from 'vitest';
import {
  MESA_AREA_OPTIONS,
  ORDER_SERVICE_OPTIONS,
  formatOrderServiceLabel,
  isOrderServiceLabel,
  parseOrderService,
} from './orderService';
import { buildCustomerTicket, buildKitchenTicket } from './printTickets';

describe('orderService y tickets Mesa / Zona / Para llevar', () => {
  it('expone las opciones Mesa, Sala Comedor, Patio Bar y Para llevar', () => {
    expect(ORDER_SERVICE_OPTIONS.map((o) => o.label)).toEqual(['Mesa', 'Para llevar']);
    expect(MESA_AREA_OPTIONS.map((a) => a.label)).toEqual(['Sala Comedor', 'Patio Bar']);
    expect(formatOrderServiceLabel('mesa', 'sala_comedor')).toBe('Mesa · Sala Comedor');
    expect(formatOrderServiceLabel('mesa', 'patio_bar')).toBe('Mesa · Patio Bar');
    expect(formatOrderServiceLabel('mesa')).toBe('Mesa');
    expect(formatOrderServiceLabel('para_llevar')).toBe('Para llevar');
    expect(formatOrderServiceLabel('')).toBe('');
    expect(parseOrderService('Mesa · Sala Comedor')?.area).toBe('sala_comedor');
    expect(parseOrderService('Mesa · Patio Bar')?.kitchenText).toBe('MESA · PATIO BAR');
    expect(isOrderServiceLabel('Mesa · Patio Bar')).toBe(true);
    expect(isOrderServiceLabel('para llevar')).toBe(true);
    expect(isOrderServiceLabel('Cliente Ocasional')).toBe(false);
  });

  it('incluye zona de mesa en ticket de cliente restaurante y comanda de cocina', () => {
    const restaurantSettings = { sector_config: { features: { dishes: true } } };
    const sale = {
      id: 'sale-1',
      total: 37,
      clientName: 'Mesa · Sala Comedor',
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
    expect(customerLines.some((l) => l.left === 'Consumo:' && l.right === 'Mesa · Sala Comedor')).toBe(true);
    expect(customerLines.some((l) => l.left === 'CI/NIT:')).toBe(false);

    const kitchenLines = buildKitchenTicket({
      business: { name: 'FOO BAR' },
      sale: { ...sale, clientName: 'Mesa · Patio Bar' },
      items,
      saleNumber: 12,
    });
    expect(kitchenLines.some((l) => l.text === 'MESA · PATIO BAR' && l.big === true)).toBe(true);
    expect(kitchenLines.some((l) => l.left === 'Cliente:')).toBe(false);
  });
});
