import { describe, expect, it } from 'vitest';
import { buildReceiptHtml } from './Receipt';

describe('Receipt HTML single-sheet y cabecera Foo Bar', () => {
  it('imprime banner de Foo Bar sin título repetido y combina Caja + Cocina en una sola hoja', () => {
    const { html, isSheet } = buildReceiptHtml({
      business: { name: 'FOO 🔥 BAR' },
      settings: {
        logoData: 'data:image/png;base64,OLD_SQUARE_LOGO',
      },
      saleId: 'sale-20',
      saleNumber: 20,
      items: [
        { quantity: 1, productName: 'AMERICANA · Plato', price: 40, subtotal: 40 },
        { quantity: 1, productName: 'ALITAS CRSPY · 12 PIEZAS', price: 12, subtotal: 12 },
      ],
      total: 52,
      date: new Date('2026-12-02T23:22:00'),
      clientName: 'Mesa · Patio Bar — Fabricio Alexander Mendoza',
      clientNit: '0',
      sellerName: 'Alan Rodriguez',
      paymentMethod: 'cash',
      restaurantMode: true,
    });

    expect(isSheet).toBe(false);
    expect(html).toContain('class="biz-banner"');
    expect(html).toContain('data:image/jpeg;base64,');
    expect(html).not.toContain('OLD_SQUARE_LOGO');
    expect(html).not.toContain('class="biz-name"');

    const [cajaHtml, cocinaHtml] = html.split('<div class="cut-separator">');
    expect(cajaHtml).toBeTruthy();
    expect(cocinaHtml).toBeTruthy();

    expect(cajaHtml).toContain('Mesa · Patio Bar');
    expect(cajaHtml).toContain('Fabricio Alexander Mendoza');
    expect(cajaHtml).not.toContain('CI / NIT:');
    expect(cajaHtml).toContain('Total: Bs 52.00 · Efectivo');
    expect(cajaHtml).not.toContain('Descuento:');
    expect(cajaHtml).not.toContain('TOTAL A PAGAR:');

    expect(cocinaHtml).toContain('COCINA');
    expect(cocinaHtml).toContain('PEDIDO #0020');
    expect(cocinaHtml).toContain('Alan Rodriguez');
    expect(cocinaHtml).toContain('Fabricio Alexander Mendoza');
    expect(cocinaHtml).toContain('MESA');
    expect(cocinaHtml).toContain('PATIO BAR');
    expect(cocinaHtml).toContain('1 x AMERICANA · Plato');
    expect(cocinaHtml).toContain('1 x ALITAS CRSPY · 12 PIEZAS');

    const sellerPos = cocinaHtml.indexOf('Usuario:');
    const clientPos = cocinaHtml.indexOf('Cliente:');
    const tablePos = cocinaHtml.indexOf('>MESA<');
    const areaPos = cocinaHtml.indexOf('>PATIO BAR<');
    expect(sellerPos).toBeGreaterThan(-1);
    expect(clientPos).toBeGreaterThan(sellerPos);
    expect(tablePos).toBeGreaterThan(clientPos);
    expect(areaPos).toBeGreaterThan(tablePos);

    expect(cocinaHtml).not.toMatch(/Total:|Subtotal|Descuento|Efectivo|GRACIAS|Mi Ganancia|40\.00|12\.00/i);
  });

  it('muestra CI/NIT cuando se ingresa y mantiene modo estándar para otros negocios', () => {
    const restWithNit = buildReceiptHtml({
      business: { name: 'FOO BAR' },
      settings: {},
      saleId: 'sale-21',
      saleNumber: 21,
      items: [{ quantity: 1, productName: 'PIZZA', price: 60, subtotal: 60 }],
      total: 60,
      date: new Date('2026-12-02T23:25:00'),
      clientName: 'Para llevar — Sofía',
      clientNit: '7894561',
      sellerName: 'Ana',
      paymentMethod: 'qr',
      restaurantMode: true,
    }).html;

    expect(restWithNit).toContain('CI / NIT:');
    expect(restWithNit).toContain('7894561');
    expect(restWithNit).toContain('PARA LLEVAR');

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
});
