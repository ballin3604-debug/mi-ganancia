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
    expect(texts.some((t) => /Pago:|COCINA|Usuario:|Ana María|Ticket de cocina|Respaldo de caja/i.test(t))).toBe(false);
    expect(kitchenLines.some((l) => l.type === 'row' && l.left === '1 x ALITAS CRSPY' && l.right === 'Bs 37.00')).toBe(true);
    expect(kitchenLines.some((l) => l.type === 'row' && l.left === 'TOTAL' && l.right === 'Bs 37.00')).toBe(true);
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

  it('usa imagen gráfica en caja cuando se provee override y mantiene cocina en RAW ESC/POS', () => {
    const graphicLines = [{ type: 'image', data: 'data:image/png;base64,TICKET_CAJA', width: 576 }];
    const jobs = buildSalePrintJobs({
      business: { name: 'FOO BAR' },
      settings: {},
      sale: {
        id: 'sale-40',
        total: 155,
        clientName: 'Mesa · Sala Comedor — german yuco chuviru',
        clientNit: '8086606-1s',
        sellerName: 'Alan Rodriguez',
        paymentMethod: 'cash',
        restaurantMode: true,
        date: new Date('2026-12-07T19:45:00'),
      },
      items: [{ quantity: 1, productName: 'ALITAS CRSPY', presentation: '12 PIEZAS', price: 60, subtotal: 60 }],
      saleNumber: 40,
      config: {
        printCustomer: true,
        printKitchen: true,
        customerPrinter: 'POS-80',
        kitchenPrinter: 'COCINA-80',
        paperWidth: 80,
        customerStyle: 'graphic',
        customerMode: 'driver',
        kitchenMode: 'raw',
      },
      customerLinesOverride: graphicLines,
    });

    expect(jobs).toHaveLength(2);
    expect(jobs[0]).toMatchObject({
      printer: 'POS-80',
      mode: 'driver',
      paperWidth: 80,
      lines: graphicLines,
    });
    expect(jobs[1]).toMatchObject({
      printer: 'COCINA-80',
      mode: 'raw',
      paperWidth: 80,
    });
    expect(jobs[1].lines.some((l) => l.type === 'row' && l.left === '1 x ALITAS CRSPY' && l.right === 'Bs 60.00' && l.bold === true)).toBe(true);
  });

  it('en modo navegador para caja envía solo cocina al agente en RAW', () => {
    const jobs = buildSalePrintJobs({
      business: { name: 'FOO BAR' },
      settings: {},
      sale: {
        id: 'sale-41',
        total: 40,
        clientName: 'Mesa · Sala Comedor — Ana',
        clientNit: '0',
        sellerName: 'Alan',
        paymentMethod: 'cash',
        restaurantMode: true,
        date: new Date('2026-12-07T19:50:00'),
      },
      items: [{ quantity: 1, productName: 'AMERICANA', price: 40, subtotal: 40 }],
      saleNumber: 41,
      config: {
        printCustomer: true,
        printKitchen: true,
        customerPrinter: 'POS-80',
        kitchenPrinter: 'COCINA-80',
        paperWidth: 80,
        customerStyle: 'browser',
        kitchenMode: 'raw',
      },
    });

    expect(jobs).toHaveLength(1);
    expect(jobs[0].printer).toBe('COCINA-80');
    expect(jobs[0].mode).toBe('raw');
  });

  it('omite Plato y Unidad en el ticket de caja y usa guion ASCII en la hora del ticket de cocina', () => {
    const sale = {
      id: 'sale-55',
      total: 47,
      clientName: 'Mesa · Sala Comedor — Luis',
      clientNit: '0',
      sellerName: 'Alan',
      paymentMethod: 'cash',
      restaurantMode: true,
      date: new Date('2026-12-07T20:15:00'),
    };
    const items = [
      { quantity: 1, productName: 'AMERICANA', presentation: 'Plato', price: 37, subtotal: 37 },
      { quantity: 1, productName: 'COCA COLA MINI', presentation: 'Unidad', price: 10, subtotal: 10 },
      { quantity: 1, productName: 'ALITAS', presentation: '12 PIEZAS', price: 70, subtotal: 70 },
      { quantity: 1, productName: 'DURAZNO', presentation: 'Jarra', price: 28, subtotal: 28 },
    ];

    const customerLines = buildCustomerTicket({
      business: { name: 'FOO BAR' },
      settings: {},
      sale,
      items,
      saleNumber: 55,
    });
    const customerTexts = customerLines.map((l) => l.text || `${l.left || ''}${l.right || ''}`);
    expect(customerTexts.some((t) => t.includes('1 x AMERICANA') && !t.includes('Plato'))).toBe(true);
    expect(customerTexts.some((t) => t.includes('1 x COCA COLA MINI') && !t.includes('Unidad'))).toBe(true);
    expect(customerTexts.some((t) => t.includes('ALITAS - 12 PIEZAS'))).toBe(true);

    const kitchenLines = buildKitchenTicket({
      business: { name: 'FOO BAR' },
      sale,
      items,
      saleNumber: 55,
    });
    const kitchenTexts = kitchenLines.map((l) => l.text || `${l.left || ''}${l.right || ''}`);
    expect(kitchenTexts.some((t) => t.includes('1 x ALITAS'))).toBe(true);
    expect(kitchenTexts.some((t) => t.includes('12 PIEZAS'))).toBe(true);
    expect(kitchenTexts.some((t) => t.includes('1 x DURAZNO'))).toBe(true);
    expect(kitchenTexts.some((t) => t.includes('JARRA'))).toBe(true);
    expect(kitchenTexts.some((t) => /plato|unidad/i.test(t))).toBe(false);
    const orderMetaLine = kitchenLines.find((l) => String(l.text || '').includes('Pedido #0055'));
    expect(orderMetaLine).toBeTruthy();
    expect(orderMetaLine.text).toContain('Pedido #0055 - ');
    expect(orderMetaLine.text).not.toContain('·');
    expect(kitchenTexts.some((t) => t.includes('NOTA COCINA'))).toBe(false);
  });

  it('imprime la nota adicional para cocina solo en el ticket de cocina cuando existe', () => {
    const sale = {
      id: 'sale-note-1',
      total: 37,
      clientName: 'Mesa · Sala Comedor — Ana',
      clientNit: '0',
      sellerName: 'Alan',
      paymentMethod: 'cash',
      restaurantMode: true,
      saleNotes: 'Sin ensalada, sin arroz',
      date: new Date('2026-12-14T13:30:00'),
    };
    const items = [
      { quantity: 1, productName: 'PIQUE MACHO', presentation: 'Plato', price: 37, subtotal: 37 },
    ];

    const kitchenLines = buildKitchenTicket({
      business: { name: 'FOO BAR' },
      sale,
      items,
      saleNumber: 1,
    });
    const kitchenTexts = kitchenLines.map((l) => l.text || '');
    expect(kitchenTexts).toContain('NOTA COCINA:');
    expect(kitchenTexts).toContain('Sin ensalada, sin arroz');

    const customerLines = buildCustomerTicket({
      business: { name: 'FOO BAR' },
      settings: {},
      sale,
      items,
      saleNumber: 1,
    });
    const customerTexts = customerLines.map((l) => l.text || `${l.left || ''}${l.right || ''}`);
    expect(customerTexts.some((t) => t.includes('Sin ensalada, sin arroz'))).toBe(false);
  });

  it('usa la impresora de caja para el segundo corte de cocina si kitchenPrinter está vacío', () => {
    const jobs = buildSalePrintJobs({
      business: { name: 'FOO BAR' },
      settings: {},
      sale: {
        id: 'sale-2cuts',
        total: 30,
        clientName: 'Mesa · Sala Comedor — Luis',
        paymentMethod: 'cash',
        restaurantMode: true,
        date: new Date('2026-12-16T14:00:00'),
      },
      items: [{ quantity: 1, productName: 'LOMITO', price: 30, subtotal: 30 }],
      saleNumber: 88,
      config: {
        printCustomer: true,
        printKitchen: true,
        customerPrinter: 'POS-80',
        kitchenPrinter: '',
        paperWidth: 80,
      },
    });
    expect(jobs).toHaveLength(2);
    expect(jobs[0].printer).toBe('POS-80');
    expect(jobs[1].printer).toBe('POS-80');
  });
});
