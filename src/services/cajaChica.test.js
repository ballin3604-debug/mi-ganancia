import { describe, expect, it } from 'vitest';
import {
  calculateCajaChicaBalance,
  calculateTurnCajaChicaSummary,
  isCajaChicaAbono,
  isCajaChicaExpense,
} from './cajaChica';

describe('cajaChica balance and turn excess calculation', () => {
  it('identifies abonos vs expenses', () => {
    expect(isCajaChicaAbono({ type: 'abono' })).toBe(true);
    expect(isCajaChicaExpense({ type: 'abono' })).toBe(false);
    expect(isCajaChicaExpense({ type: 'varios' })).toBe(true);
    expect(isCajaChicaExpense({ type: 'proforma' })).toBe(true);
  });

  it('Ejemplo 1: gastos NO sobrepasan caja chica (abono 150, gasto 120 -> excedente 0, saldo 30)', () => {
    const start = '2026-12-15T12:00:00Z';
    const end = '2026-12-15T22:00:00Z';
    const rows = [
      { id: '1', type: 'abono', amount: 150, created_at: '2026-12-15T12:10:00Z' },
      { id: '2', type: 'varios', amount: 120, created_at: '2026-12-15T15:00:00Z' },
    ];
    const summary = calculateTurnCajaChicaSummary({ cajaChica: rows, periodStart: start, periodEnd: end });
    expect(summary.availableFunds).toBe(150);
    expect(summary.turnExpenses).toBe(120);
    expect(summary.excessFromSales).toBe(0);
    expect(summary.closingBalance).toBe(30);
  });

  it('Ejemplo 2: gastos SÍ sobrepasan caja chica (abono 150, gasto 200 -> excedente 50, saldo 0)', () => {
    const start = '2026-12-15T12:00:00Z';
    const end = '2026-12-15T22:00:00Z';
    const rows = [
      { id: '1', type: 'abono', amount: 150, created_at: '2026-12-15T10:00:00Z' },
      { id: '2', type: 'proforma', amount: 200, created_at: '2026-12-15T16:00:00Z' },
    ];
    const summary = calculateTurnCajaChicaSummary({ cajaChica: rows, periodStart: start, periodEnd: end });
    expect(summary.openingBalance).toBe(150);
    expect(summary.availableFunds).toBe(150);
    expect(summary.turnExpenses).toBe(200);
    expect(summary.excessFromSales).toBe(50);
    expect(summary.closingBalance).toBe(0);
  });

  it('Ejemplo 3: saldo previo con exceso cubierto por ventas de ayer no come el abono de hoy', () => {
    const start = '2026-12-15T12:00:00Z';
    const end = '2026-12-15T22:00:00Z';
    const rows = [
      // Ayer: sin abono, gasto de 80 (ya se cubrió de ventas de ayer -> caja chica cerró en 0)
      { id: '1', type: 'varios', amount: 80, created_at: '2026-12-14T18:00:00Z' },
      // Hoy: abono de 150 y gasto de 120 -> saldo debe quedar en 30 y excedente 0
      { id: '2', type: 'abono', amount: 150, created_at: '2026-12-15T12:30:00Z' },
      { id: '3', type: 'varios', amount: 120, created_at: '2026-12-15T16:00:00Z' },
    ];
    const summary = calculateTurnCajaChicaSummary({ cajaChica: rows, periodStart: start, periodEnd: end });
    expect(summary.openingBalance).toBe(0);
    expect(summary.availableFunds).toBe(150);
    expect(summary.turnExpenses).toBe(120);
    expect(summary.excessFromSales).toBe(0);
    expect(summary.closingBalance).toBe(30);

    const live = calculateCajaChicaBalance(rows);
    expect(live.balance).toBe(30);
    expect(live.totalAbonos).toBe(150);
    expect(live.totalExpenses).toBe(200);
  });
});
