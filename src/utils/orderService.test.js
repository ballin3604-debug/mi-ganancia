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
  it('expone las opciones Mesa, Sala Comedor, Patio Bar, Para llevar y nombre opcional', () => {
    expect(ORDER_SERVICE_OPTIONS.map((o) => o.label)).toEqual(['Mesa', 'Para llevar']);
    expect(MESA_AREA_OPTIONS.map((a) => a.label)).toEqual(['Sala Comedor', 'Patio Bar']);
    expect(formatOrderServiceLabel('mesa', 'sala_comedor')).toBe('Mesa · Sala Comedor');
    expect(formatOrderServiceLabel('mesa', 'patio_bar', 'Juan Pérez')).toBe('Mesa · Patio Bar — Juan Pérez');
    expect(formatOrderServiceLabel('para_llevar', '', 'María')).toBe('Para llevar — María');
    expect(formatOrderServiceLabel('para_llevar', '', 'S/N')).toBe('Para llevar');
    expect(parseOrderService('Mesa · Sala Comedor — Juan Pérez')).toMatchObject({
      mode: 'mesa',
      area: 'sala_comedor',
      serviceLabel: 'Mesa · Sala Comedor',
      customerName: 'Juan Pérez',
      kitchenLines: ['MESA', 'SALA COMEDOR'],
    });
    expect(isOrderServiceLabel('Mesa · Patio Bar — Carlos')).toBe(true);
    expect(isOrderServiceLabel('Cliente Ocasional')).toBe(false);
  });

  it('imprime nombre arriba, tipo de mesa abajo y sin pagos ni despedida en cocina', () => {
    const restaurantSettings = { sector_config: { features: { dishes: true } } };
    const sale = {
      id: 'sale-1',
      total: 37,
      clientName: 'Mesa · Patio Bar — Carlos Eduardo Rodriguez Quispe',
      clientNit: '7894561',
      sellerName: 'Ana María Mendoza',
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
    expect(customerLines.some((l) => l.left === 'Consumo:' && l.right === 'Mesa · Patio Bar')).toBe(true);
    expect(customerLines.some((l) => l.left === 'Cliente:' && l.right === 'Carlos Eduardo Rodriguez Quispe')).toBe(true);
    expect(customerLines.some((l) => l.left === 'CI/NIT:' && l.right === '7894561')).toBe(true);

    const kitchenLines = buildKitchenTicket({
      business: { name: 'FOO BAR' },
      sale,
      items,
      saleNumber: 12,
      paperWidth: 58,
    });
    const texts = kitchenLines.map((l) => l.text || `${l.left || ''}${l.right || ''}`);
    expect(texts.some((t) => /TOTAL:|Pago:|Ticket de cocina|Respaldo de caja/i.test(t))).toBe(false);

    const userIndex = kitchenLines.findIndex((l) => (l.text || '').startsWith('Usuario: Ana'));
    const customerIndex = kitchenLines.findIndex((l) => (l.text || '').startsWith('Cliente: Carlos'));
    const tableIndex = kitchenLines.findIndex((l) => l.text === 'MESA' && l.big === true);
    const zoneIndex = kitchenLines.findIndex((l) => l.text === 'PATIO BAR' && l.big === true);

    expect(userIndex).toBeGreaterThan(-1);
    expect(customerIndex).toBeGreaterThan(userIndex);
    expect(tableIndex).toBeGreaterThan(customerIndex);
    expect(zoneIndex).toBeGreaterThan(tableIndex);
    expect(kitchenLines[customerIndex].text).toContain('\n');
  });
});
