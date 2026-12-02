import { describe, expect, it } from 'vitest';
import {
  isRestaurantSettings,
  restaurantPaymentSummary,
  restaurantTotalLine,
  shortPaymentLabel,
} from './receiptTotals';

describe('totales del recibo de restaurante', () => {
  it('detecta restaurante por las funciones del rubro', () => {
    expect(isRestaurantSettings({ sector_config: { features: { dishes: true } } })).toBe(true);
    expect(isRestaurantSettings({ sectorConfig: { features: { dishes: true } } })).toBe(true);
    expect(isRestaurantSettings({ sector_config: { features: {} } })).toBe(false);
    expect(isRestaurantSettings({})).toBe(false);
  });

  it('muestra la forma de pago corta', () => {
    expect(shortPaymentLabel('cash')).toBe('Efectivo');
    expect(shortPaymentLabel('qr')).toBe('QR');
    expect(shortPaymentLabel('fiado')).toBe('Fiado');
    expect(shortPaymentLabel(undefined)).toBe('Efectivo');
  });

  it('pone total y efectivo en una sola línea', () => {
    expect(restaurantTotalLine({ total: 45, paymentMethod: 'cash' }))
      .toBe('Total: Bs 45.00 · Efectivo');
  });

  it('pone total y QR en una sola línea', () => {
    expect(restaurantTotalLine({ total: 45.5, paymentMethod: 'qr' }))
      .toBe('Total: Bs 45.50 · QR');
  });

  it('usa separador de miles como el resto de la app', () => {
    expect(restaurantTotalLine({ total: 1234.5, paymentMethod: 'qr' }))
      .toBe('Total: Bs 1,234.50 · QR');
  });

  it('detalla efectivo y QR cuando el pago es mixto', () => {
    expect(restaurantTotalLine({
      total: 100,
      paymentMethod: 'mixto',
      montoEfectivo: 60,
      montoQR: 40,
    })).toBe('Total: Bs 100.00 · Efectivo: Bs 60.00 · QR: Bs 40.00');
  });

  it('no repite el total en el resumen del pago', () => {
    expect(restaurantPaymentSummary({ total: 100, paymentMethod: 'cash' }))
      .toBe('Bs 100.00 · Efectivo');
  });
});
