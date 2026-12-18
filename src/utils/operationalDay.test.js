import { describe, expect, it } from 'vitest';
import {
  belongsToOperationalDay,
  getExtraSyncDatesForOperationalDay,
  getOperationalDateForTimestamp,
} from './operationalDay';

describe('operationalDay', () => {
  const branchId = 'br-1';
  const sessions = [
    {
      id: 'sess-night',
      branch_id: branchId,
      status: 'closed',
      opened_at: '2026-12-14T22:22:00.000Z', // 18:22 local (UTC-4)
      closed_at: '2026-12-15T05:30:00.000Z', // 01:30 local del día siguiente
    },
    {
      id: 'sess-next',
      branch_id: branchId,
      status: 'open',
      opened_at: '2026-12-15T05:45:00.000Z', // 01:45 local del 15-dic
    },
  ];

  it('asigna ventas post-medianoche al día en que entró el turno', () => {
    const afterMidnight = new Date('2026-12-15T04:45:00.000Z'); // 00:45 local del 15-dic, dentro de sess-night
    expect(belongsToOperationalDay({
      timestamp: afterMidnight,
      branchId,
      selectedDate: '2026-12-14',
      cashSessions: sessions,
      mainBranchId: branchId,
    })).toBe(true);
    expect(belongsToOperationalDay({
      timestamp: afterMidnight,
      branchId,
      selectedDate: '2026-12-15',
      cashSessions: sessions,
      mainBranchId: branchId,
    })).toBe(false);
  });

  it('asigna ventas de un turno que empezó pasada la medianoche a ese nuevo día', () => {
    const newShiftSale = new Date('2026-12-15T06:00:00.000Z'); // 02:00 local del 15-dic, dentro de sess-next
    expect(getOperationalDateForTimestamp({
      timestamp: newShiftSale,
      branchId,
      cashSessions: sessions,
      mainBranchId: branchId,
      now: new Date('2026-12-15T06:10:00.000Z'),
    })).toBe('2026-12-15');
  });

  it('detecta fechas adicionales cuando un turno que abrió ayer cerró hoy en la madrugada', () => {
    const extra = getExtraSyncDatesForOperationalDay({
      selectedDate: '2026-12-14',
      cashSessions: sessions,
    });
    expect(extra).toEqual(['2026-12-15']);
  });

  it('no deja que una caja olvidada abierta por más de 24h absorba ventas de días posteriores', () => {
    const staleOpenSession = [
      {
        id: 'sess-forgotten',
        branch_id: branchId,
        status: 'open',
        opened_at: '2026-12-01T14:00:00.000Z',
      },
    ];
    const saleToday = new Date('2026-12-16T18:00:00.000Z');
    expect(getOperationalDateForTimestamp({
      timestamp: saleToday,
      branchId,
      cashSessions: staleOpenSession,
      mainBranchId: branchId,
      now: new Date('2026-12-16T19:00:00.000Z'),
    })).toBe('2026-12-16');
  });
});
