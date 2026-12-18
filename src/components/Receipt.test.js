import { describe, expect, it } from 'vitest';
import { buildReceiptHtml } from './Receipt';

describe('Receipt HTML single-sheet y cabecera Foo Bar', () => {
  it('usa banner 1/3 más chico centrado, evita repetir precio y diseña Cocina sin título ni Usuario', () => {
    const { html, isSheet } = buildReceiptHtml({
      business: { name: 'FOO 🔥 BAR' },
      settings: {
        logoData: 'data:image/png;base64,OLD_SQUARE_LOGO',
        qrData: 'data:image/png;base64,QR_COBRO_TEST',
        show_qr: true,
      },
      saleId: 'sale-20',
      saleNumber: 20,
      items: [
        { quantity: 1, productName: 'AMERICANA · Plato', price: 40, subtotal: 40 },
        { quantity: 2, productName: 'ALITAS CRSPY · 12 PIEZAS', price: 12, subtotal: 24 },
      ],
      total: 64,
      date: new Date('2026-12-02T23:22:00'),
      clientName: 'Mesa · Patio Bar — Fabricio Alexander Mendoza',
      clientNit: '0',
      sellerName: 'Alan Rodriguez',
      paymentMethod: 'cash',
      restaurantMode: true,
      isReprint: true,
    });

    expect(isSheet).toBe(false);
    expect(html).toContain('width: 45mm; max-width: 66%;');
    expect(html).toContain('class="biz-banner"');
    expect(html).toContain('data:image/jpeg;base64,');
    expect(html).not.toContain('OLD_SQUARE_LOGO');
    expect(html).not.toContain('class="biz-name"');

    const [cajaHtml, cocinaHtml] = html.split('<div class="cut-separator">');
    expect(cajaHtml).toBeTruthy();
    expect(cocinaHtml).toBeTruthy();

    expect(cajaHtml).toContain('Consumo:');
    expect(cajaHtml).toContain('Mesa · Patio Bar');
    expect(cajaHtml).toContain('Cajero:');
    expect(cajaHtml).toContain('Alan Rodriguez');
    expect(cajaHtml).toContain('Fabricio Alexander Mendoza');
    expect(cajaHtml).not.toContain('CI / NIT:');
    expect(cajaHtml).not.toContain('class="col-price"');
    expect(cajaHtml.match(/40\.00/g)).toHaveLength(1);
    expect(cajaHtml).toContain('2 x 12.00 (P.U.)');
    expect(cajaHtml).toContain('24.00');
    expect(cajaHtml).toContain('Total: Bs 64.00 · Efectivo');
    expect(cajaHtml).not.toContain('Descuento:');
    expect(cajaHtml).not.toContain('TOTAL A PAGAR:');
    expect(cajaHtml).not.toContain('QR_COBRO_TEST');
    expect(cajaHtml).not.toContain('ESCANEA PARA PAGAR');

    expect(cocinaHtml).not.toMatch(/cocina|usuario|Alan Rodriguez/i);
    expect(cocinaHtml).toContain('class="kitchen-head"');
    expect(cocinaHtml).toContain('<p class="kitchen-head-line">MESA</p>');
    expect(cocinaHtml).toContain('<p class="kitchen-head-line">PATIO BAR</p>');
    expect(cocinaHtml).toContain('<p class="kitchen-head-line">Fabricio Alexander Mendoza</p>');
    expect(cocinaHtml).toContain('PEDIDO #0020');
    expect(cocinaHtml).toContain('1 x AMERICANA');
    expect(cocinaHtml).toContain('2 x ALITAS CRSPY');
    expect(cocinaHtml).not.toContain('· Plato');
    expect(cocinaHtml).toContain('12 PIEZAS');
    expect(cocinaHtml).toContain('class="kitchen-item-pres"');

    const mesaPos = cocinaHtml.indexOf('<p class="kitchen-head-line">MESA</p>');
    const zonePos = cocinaHtml.indexOf('<p class="kitchen-head-line">PATIO BAR</p>');
    const clientPos = cocinaHtml.indexOf('<p class="kitchen-head-line">Fabricio Alexander Mendoza</p>');
    const orderPos = cocinaHtml.indexOf('PEDIDO #0020');
    expect(mesaPos).toBeGreaterThan(-1);
    expect(zonePos).toBeGreaterThan(mesaPos);
    expect(clientPos).toBeGreaterThan(zonePos);
    expect(orderPos).toBeGreaterThan(clientPos);

    expect(cocinaHtml).toContain('Bs 40.00');
    expect(cocinaHtml).toContain('Bs 24.00');
    expect(cocinaHtml).toContain('TOTAL');
    expect(cocinaHtml).toContain('Bs 64.00');
    expect(cocinaHtml).not.toMatch(/Subtotal|Descuento|Efectivo|GRACIAS|Mi Ganancia|QR_COBRO_TEST/i);
  });

  it('muestra la presentación en cocina: vaso/jarra y piezas de alitas', () => {
    const { html } = buildReceiptHtml({
      business: { name: 'FOO BAR' },
      settings: {},
      saleId: 'sale-22',
      saleNumber: 22,
      items: [
        { quantity: 1, productName: 'DURAZNO', presentation: 'Vaso', price: 10, subtotal: 10 },
        { quantity: 2, productName: 'DURAZNO', presentation: 'Jarra', price: 28, subtotal: 56 },
        { quantity: 1, productName: 'ALITAS CRSPY', presentation: '8 PIEZAS', price: 37, subtotal: 37 },
      ],
      total: 103,
      date: new Date('2026-12-02T23:30:00'),
      clientName: 'Mesa · Patio Bar — Luis',
      clientNit: '0',
      sellerName: 'Ana',
      paymentMethod: 'cash',
      restaurantMode: true,
    });

    const [, cocina] = html.split('<div class="cut-separator">');
    expect(cocina).toContain('1 x DURAZNO');
    expect(cocina).toContain('Vaso');
    expect(cocina).toContain('2 x DURAZNO');
    expect(cocina).toContain('Jarra');
    expect(cocina).toContain('8 PIEZAS');
  });

  it('muestra QR solo en primera impresión si está activado y mantiene Sala Comedor / retail', () => {
    const firstPrintWithQr = buildReceiptHtml({
      business: { name: 'FOO BAR' },
      settings: { qrData: 'data:image/png;base64,QR_ACTIVO', show_qr: true },
      saleId: 'sale-21',
      saleNumber: 21,
      items: [{ quantity: 1, productName: 'PIZZA', price: 60, subtotal: 60 }],
      total: 60,
      date: new Date('2026-12-02T23:25:00'),
      clientName: 'Mesa · Sala Comedor — Sofía',
      clientNit: '7894561',
      sellerName: 'Ana',
      paymentMethod: 'qr',
      restaurantMode: true,
    }).html;

    const [cajaSala, cocinaSala] = firstPrintWithQr.split('<div class="cut-separator">');
    expect(cajaSala).toContain('QR_ACTIVO');
    expect(cajaSala).toContain('ESCANEA PARA PAGAR');
    expect(cajaSala).toContain('Consumo:');
    expect(cajaSala).toContain('Sala Comedor');
    expect(cajaSala).toContain('CI / NIT:');
    expect(cajaSala).toContain('7894561');
    expect(cocinaSala).toContain('<p class="kitchen-head-line">MESA</p>');
    expect(cocinaSala).toContain('<p class="kitchen-head-line">SALA COMEDOR</p>');
    expect(cocinaSala).toContain('<p class="kitchen-head-line">Sofía</p>');
    expect(cocinaSala).not.toMatch(/cocina|usuario|Ana/i);

    const retailHtml = buildReceiptHtml({
      business: { name: 'Bodega Central' },
      settings: { logoData: 'data:image/png;base64,BODEGA' },
      saleId: 'sale-99',
      saleNumber: 99,
      items: [{ quantity: 2, productName: 'Gaseosa', price: 10, subtotal: 20 }],
      total: 20,
      date: new Date('2026-12-02T23:30:00'),
      clientName: 'Consumidor Final',
      clientNit: '0',
      sellerName: 'Luis',
      paymentMethod: 'cash',
      restaurantMode: false,
    }).html;

    expect(retailHtml).toContain('Bodega Central');
    expect(retailHtml).toContain('data:image/png;base64,BODEGA');
    expect(retailHtml).not.toContain('class="kitchen-sheet"');
    expect(retailHtml).toContain('TOTAL A PAGAR:');
  });

  it('muestra el ahorro de promociones sin duplicar el total', () => {
    const base = {
      business: { name: 'Bodega Central' },
      settings: {},
      saleId: 'sale-100',
      saleNumber: 100,
      items: [{ quantity: 2, productName: 'Gaseosa', price: 9, subtotal: 18 }],
      total: 18,
      discount: 2,
      date: new Date('2026-12-03T12:00:00'),
      clientName: 'Consumidor Final',
      clientNit: '0',
      paymentMethod: 'cash',
    };

    const retailHtml = buildReceiptHtml({ ...base, restaurantMode: false }).html;
    expect(retailHtml).toContain('Subtotal:');
    expect(retailHtml).toContain('Bs 20.00');
    expect(retailHtml).toContain('- Bs 2.00');
    expect(retailHtml).toContain('TOTAL A PAGAR:');
    expect(retailHtml).toContain('Bs 18.00');

    const [restaurantCaja] = buildReceiptHtml({ ...base, restaurantMode: true }).html.split('<div class="cut-separator">');
    expect(restaurantCaja).toContain('Descuento:');
    expect(restaurantCaja).toContain('- Bs 2.00');
    expect(restaurantCaja).toContain('Total: Bs 18.00 · Efectivo');

    const onlyCashier = buildReceiptHtml({ ...base, restaurantMode: true, includeKitchen: false }).html;
    expect(onlyCashier).toContain('Total: Bs 18.00 · Efectivo');
    expect(onlyCashier).not.toContain('class="kitchen-sheet"');
    expect(onlyCashier).not.toContain('<div class="cut-separator">');
  });

  it('refleja la nota adicional para cocina únicamente en el ticket de cocina', () => {
    const html = buildReceiptHtml({
      business: { name: 'FOO BAR' },
      settings: {},
      saleId: 'sale-note-html',
      saleNumber: 2,
      items: [{ quantity: 1, productName: 'SILPANCHO', price: 35, subtotal: 35 }],
      total: 35,
      date: new Date('2026-12-14T13:30:00'),
      clientName: 'Para llevar — Pedro',
      clientNit: '0',
      paymentMethod: 'cash',
      restaurantMode: true,
      saleNotes: 'Sin ensalada ni arroz',
    }).html;

    const [cajaHtml, cocinaHtml] = html.split('<div class="cut-separator">');
    expect(cajaHtml).not.toContain('NOTA COCINA:');
    expect(cajaHtml).not.toContain('Sin ensalada ni arroz');
    expect(cocinaHtml).toContain('NOTA COCINA:');
    expect(cocinaHtml).toContain('Sin ensalada ni arroz');
  });
});
