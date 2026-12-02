import { describe, expect, it } from 'vitest';
import { canAccessSalesReport } from './salesReportAccess';

describe('acceso al reporte de ventas', () => {
  it('el cajero de un restaurante no ve el reporte de ventas', () => {
    expect(canAccessSalesReport({ isRestaurantMode: true, isOwner: false })).toBe(false);
  });

  it('el dueño del restaurante sí ve el reporte de ventas', () => {
    expect(canAccessSalesReport({ isRestaurantMode: true, isOwner: true })).toBe(true);
  });

  it('en otros rubros el cajero conserva su reporte', () => {
    expect(canAccessSalesReport({ isRestaurantMode: false, isOwner: false })).toBe(true);
  });
});
