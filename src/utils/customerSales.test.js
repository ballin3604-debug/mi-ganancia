import { describe, expect, it } from 'vitest';
import {
  computeNextProformaNumber,
  doesSaleMatchCustomer,
  extractSaleCustomerName,
  getBirthdayStatus,
  summarizeSalePackages,
} from './customerSales';

describe('customerSales', () => {
  it('extrae el nombre real del cliente incluso en pedidos de restaurante con zona de mesa', () => {
    expect(extractSaleCustomerName({ clientName: 'Mesa · Patio Bar — Mayorly Orosco' }))
      .toBe('Mayorly Orosco');
    expect(extractSaleCustomerName({ clientName: 'Para llevar — Carlos Gómez' }))
      .toBe('Carlos Gómez');
    expect(extractSaleCustomerName({ clientName: 'Mesa · Sala Comedor' }))
      .toBe('');
    expect(extractSaleCustomerName({ clientName: 'S/N' }))
      .toBe('');
  });

  it('vincula ventas con clientes por customer_id, nombre completo o carnet', () => {
    const customer = {
      id: 'cust-1',
      name: 'Mayorly Orosco',
      first_name: 'Mayorly',
      last_name: 'Orosco',
      nit: '7844640',
    };

    expect(doesSaleMatchCustomer({ customerId: 'cust-1', clientName: 'S/N' }, customer)).toBe(true);
    expect(doesSaleMatchCustomer({ clientName: 'Mesa · Patio Bar — Mayorly Orosco' }, customer)).toBe(true);
    expect(doesSaleMatchCustomer({ clientName: 'Otro', clientNit: '7844640' }, customer)).toBe(true);
    expect(doesSaleMatchCustomer({ clientName: 'Mesa · Patio Bar', clientNit: '0' }, customer)).toBe(false);
  });

  it('resume paquetes, cajas y unidades físicas para proformas mayoristas', () => {
    const summary = summarizeSalePackages([
      { productName: 'Paceña 620ml', presentation: 'Caja Fría', presentationFactor: 12, quantity: 5, price: 150, subtotal: 750 },
      { productName: 'Coca Cola 2L', presentation: 'Paquete x6', presentationFactor: 6, quantity: 2, price: 58, subtotal: 116 },
      { productName: 'Hielo', presentation: 'Unidad', presentationFactor: 1, quantity: 3, price: 10, subtotal: 30 },
    ]);

    expect(summary.totalPackages).toBe(7);
    expect(summary.looseUnits).toBe(3);
    expect(summary.totalBaseUnits).toBe(75);
    expect(summary.lines[0].presentationLabel).toBe('Caja Fría x12');
    expect(summary.lines[0].baseUnits).toBe(60);
  });

  it('calcula numeración correlativa de proformas y cumpleaños exactos', () => {
    expect(computeNextProformaNumber([])).toBe('PF-0001');
    expect(computeNextProformaNumber([
      { documentType: 'proforma', proformaNumber: 'PF-0004' },
      { documentType: 'ticket' },
    ])).toBe('PF-0005');

    const bday = getBirthdayStatus('1998-12-06', new Date(2026, 11, 6));
    expect(bday?.isToday).toBe(true);
    expect(bday?.formatted).toBe('6 de dic');
  });
});
