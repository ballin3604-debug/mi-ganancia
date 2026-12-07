import { describe, expect, it } from 'vitest';
import {
  MESA_AREA_OPTIONS,
  ORDER_SERVICE_OPTIONS,
  formatOrderServiceLabel,
  isOrderServiceLabel,
  parseOrderService,
} from './orderService';
import { buildCustomerTicket, buildKitchenTicket, buildSalePrintJobs } from './printTickets';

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

  it('muestra Consumo en Caja, omite QR en reimpresión y quita Cocina y Usuario en cocina', () => {
    const restaurantSettings = {
      sector_config: { features: { dishes: true } },
      qrData: 'data:image/png;base64,QR_COBRO',
      show_qr: true,
    };
    const sale = {
      id: 'sale-1',
      total: 37,
      clientName: 'Mesa · Patio Bar — Carlos Eduardo Rodriguez Quispe',
      clientNit: '7894561',
      sellerName: 'Ana María Mendoza',
      paymentMethod: 'cash',
      isReprint: true,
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
    expect(customerLines.some((l) => l.left === '1 x ALITAS CRSPY' && l.right === '37.00')).toBe(true);
    expect(customerLines.some((l) => l.data === 'data:image/png;base64,QR_COBRO')).toBe(false);

    const kitchenLines = buildKitchenTicket({
      business: { name: 'FOO BAR' },
      sale,
      items,
      saleNumber: 12,
    });
    const texts = kitchenLines.map((l) => l.text || `${l.left || ''}${l.right || ''}`);
    expect(texts.some((t) => /TOTAL:|Pago:|COCINA|Usuario:|Ana María|Ticket de cocina|Respaldo de caja/i.test(t))).toBe(false);
    expect(kitchenLines[0]).toMatchObject({ type: 'feed', lines: 1 });
    expect(kitchenLines[1]).toMatchObject({ type: 'text', text: 'MESA', align: 'center', bold: true, big: true });
    expect(kitchenLines[2]).toMatchObject({ type: 'text', text: 'PATIO BAR', align: 'center', bold: true, big: true });
    expect(kitchenLines[3]).toMatchObject({ type: 'text', text: 'Carlos Eduardo Rodriguez Quispe', align: 'center', bold: true, big: true });
    expect(kitchenLines[4]).toMatchObject({ type: 'feed', lines: 1 });
    expect(kitchenLines[5]).toMatchObject({ type: 'text', align: 'center' });
    expect(String(kitchenLines[5].text)).toContain('Pedido #0012');
    expect(texts.some((t) => t.includes('1 x ALITAS CRSPY'))).toBe(true);
    expect(texts.some((t) => t.includes('· Plato') || t.includes('Plato'))).toBe(false);
  });

  it('separa Caja y Cocina en dos trabajos cuando comparten impresora para cortar entre ambos', () => {
    const jobs = buildSalePrintJobs({
      business: { name: 'FOO BAR' },
      settings: {},
      sale: {
        id: 'sale-2',
        total: 52,
        clientName: 'Mesa · Sala Comedor — Lucía',
        clientNit: '0',
        sellerName: 'Alan',
        paymentMethod: 'cash',
        restaurantMode: true,
        date: new Date('2026-12-02T23:22:00.000Z'),
      },
      items: [{ quantity: 1, productName: 'AMERICANA', price: 52, subtotal: 52 }],
      saleNumber: 20,
      config: {
        printCustomer: true,
        printKitchen: true,
        customerPrinter: 'POS-80',
        kitchenPrinter: 'POS-80',
        paperWidth: 80,
      },
    });

    expect(jobs).toHaveLength(2);
    expect(jobs[0].printer).toBe('POS-80');
    expect(jobs[1].printer).toBe('POS-80');
    const customerTexts = jobs[0].lines.map((l) => l.text || `${l.left || ''}${l.right || ''}`);
    const kitchenTexts = jobs[1].lines.map((l) => l.text || `${l.left || ''}${l.right || ''}`);
    expect(customerTexts.some((t) => t.includes('Consumo:Mesa · Sala Comedor'))).toBe(true);
    expect(customerTexts.some((t) => t.includes('Cliente:Lucía'))).toBe(true);
    expect(kitchenTexts.some((t) => t.includes('1 x AMERICANA'))).toBe(true);
    expect(jobs[1].lines.some((l) => l.text === 'MESA' && l.align === 'center' && l.big === true)).toBe(true);
    expect(jobs[1].lines.some((l) => l.text === 'SALA COMEDOR' && l.align === 'center' && l.big === true)).toBe(true);
    expect(jobs[1].lines.some((l) => l.text === 'Lucía' && l.align === 'center' && l.big === true)).toBe(true);
    expect(customerTexts.some((t) => t.includes('CI/NIT:'))).toBe(false);
  });
});
