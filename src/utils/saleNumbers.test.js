import { describe, expect, it } from 'vitest';
import { buildSaleNumberMap, getLatestCashCloseMsForBranch } from './saleNumbers';

describe('saleNumbers (reinicio al cerrar caja)', () => {
  it('reinicia la numeración a 1, 2, 3 después de cada cierre de caja', () => {
    const sales = [
      { id: 's1', branch_id: 'br-1', created_at: '2026-12-14T10:00:00.000Z' },
      { id: 's2', branch_id: 'br-1', created_at: '2026-12-14T10:30:00.000Z' },
      { id: 's3', branch_id: 'br-1', created_at: '2026-12-14T11:00:00.000Z' },
      { id: 's4', branch_id: 'br-1', created_at: '2026-12-14T13:05:00.000Z' },
      { id: 's5', branch_id: 'br-1', created_at: '2026-12-14T13:20:00.000Z' },
      { id: 's6', branch_id: 'br-1', created_at: '2026-12-14T19:10:00.000Z' },
    ];
    const arqueos = [
      { id: 'a1', branch_id: 'br-1', closed_at: '2026-12-14T12:00:00.000Z' },
      { id: 'a2', branch_id: 'br-1', closed_at: '2026-12-14T18:00:00.000Z' },
    ];

    expect(buildSaleNumberMap(sales, arqueos, { mainBranchId: 'br-1' })).toEqual({
      s1: 1,
      s2: 2,
      s3: 3,
      s4: 1,
      s5: 2,
      s6: 1,
    });
  });

  it('mantiene numeración independiente por sucursal', () => {
    const sales = [
      { id: 'a1', branch_id: 'br-1', created_at: '2026-12-14T10:00:00.000Z' },
      { id: 'b1', branch_id: 'br-2', created_at: '2026-12-14T10:05:00.000Z' },
      { id: 'a2', branch_id: 'br-1', created_at: '2026-12-14T13:00:00.000Z' },
      { id: 'b2', branch_id: 'br-2', created_at: '2026-12-14T13:05:00.000Z' },
    ];
    const arqueos = [
      { id: 'arq-1', branch_id: 'br-1', closed_at: '2026-12-14T12:00:00.000Z' },
    ];

    expect(buildSaleNumberMap(sales, arqueos, { mainBranchId: 'br-1' })).toEqual({
      a1: 1,
      a2: 1,
      b1: 1,
      b2: 2,
    });
  });

  it('asocia ventas antiguas sin branch_id a la sucursal principal', () => {
    const sales = [
      { id: 's1', created_at: '2026-12-14T10:00:00.000Z' },
      { id: 's2', branch_id: 'br-1', created_at: '2026-12-14T13:00:00.000Z' },
    ];
    const arqueos = [
      { id: 'arq-1', branch_id: 'br-1', closed_at: '2026-12-14T12:00:00.000Z' },
    ];

    expect(buildSaleNumberMap(sales, arqueos)).toEqual({
      s1: 1,
      s2: 1,
    });
  });

  it('devuelve el último cierre de caja por sucursal', () => {
    const arqueos = [
      { id: 'a1', branch_id: 'br-1', closed_at: '2026-12-14T12:00:00.000Z' },
      { id: 'a2', branch_id: 'br-1', closed_at: '2026-12-14T18:00:00.000Z' },
      { id: 'a3', branch_id: 'br-2', closed_at: '2026-12-14T20:00:00.000Z' },
    ];

    expect(getLatestCashCloseMsForBranch(arqueos, 'br-1', 'br-1')).toBe(new Date('2026-12-14T18:00:00.000Z').getTime());
    expect(getLatestCashCloseMsForBranch(arqueos, 'br-2', 'br-1')).toBe(new Date('2026-12-14T20:00:00.000Z').getTime());
  });
});
