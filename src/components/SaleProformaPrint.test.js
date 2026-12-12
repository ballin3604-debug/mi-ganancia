import { describe, expect, it } from 'vitest';
import { buildSaleProformaHtml } from './SaleProformaPrint';

describe('SaleProformaPrint', () => {
  it('genera la proforma mayorista en hoja Carta/A4 con desglose de paquetes y firmas', () => {
    const html = buildSaleProformaHtml({
      business: { name: 'Agencia El Cóndor' },
      settings: { nit: '1020304050', phone: '70011223', city: 'Santa Cruz' },
      proformaNumber: 'PF-0012',
      date: new Date('2026-12-06T15:30:00'),
      clientName: 'Roberto Suárez',
      companyName: 'Licorería La Esquina',
      clientNit: '5829104',
      clientPhone: '77788899',
      clientAddress: 'Av. Cristo Redentor 4to anillo',
      sellerName: 'Ana',
      paymentMethod: 'fiado',
      dueDate: '2026-12-20',
      notes: 'Entregar en puerta lateral',
      items: [
        {
          productName: 'Paceña Centenario',
          productBrand: 'CBN',
          presentation: 'Caja Fría',
          presentationFactor: 12,
          quantity: 10,
          price: 145,
          subtotal: 1450,
        },
      ],
      total: 1450,
      autoPrint: false,
    });

    expect(html).toContain('Proforma de Venta');
    expect(html).toContain('PF-0012');
    expect(html).toContain('Roberto Suárez');
    expect(html).toContain('Licorería La Esquina');
    expect(html).toContain('Caja Fría x12');
    expect(html).toContain('120');
    expect(html).toContain('Crédito / Fiado');
    expect(html).toContain('Entregado Conforme');
    expect(html).toContain('Recibí Conforme');
    expect(html).toContain('<td class="c-right">145</td>');
    expect(html).toContain('<strong>1450</strong>');
    expect(html).not.toContain('145.00');
    expect(html).not.toContain('1450.00');
  });

  it('mantiene dos decimales solo cuando el precio no es entero', () => {
    const html = buildSaleProformaHtml({
      business: { name: 'Agencia El Cóndor' },
      proformaNumber: 'PF-0013',
      clientName: 'Roberto Suárez',
      items: [
        {
          productName: 'Paceña Centenario',
          presentation: 'Unidad',
          presentationFactor: 1,
          quantity: 2,
          price: 35.5,
          subtotal: 71,
        },
      ],
      total: 71,
      autoPrint: false,
    });

    expect(html).toContain('<td class="c-right">35.50</td>');
    expect(html).toContain('<strong>71</strong>');
    expect(html).not.toContain('71.00');
  });
});
