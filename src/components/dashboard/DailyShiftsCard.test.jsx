import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DailyShiftsCard, buildDailyShiftRows } from './DailyShiftsCard';

describe('DailyShiftsCard', () => {
  it('toma solo turnos cuya entrada fue ese día y excluye turnos sin ventas', () => {
    const branchId = 'br-1';
    const selectedDate = '2026-12-14';
    const rows = buildDailyShiftRows({
      selectedDate,
      mainBranchId: branchId,
      cashSessions: [
        {
          id: 'sess-closed-after-midnight',
          branch_id: branchId,
          local_cashier_id: 'lc-1',
          cashier_name: 'Adriana yarigua angulo',
          status: 'closed',
          opened_at: '2026-12-14T16:16:00.000Z',
          check_in_at: '2026-12-14T16:16:00.000Z',
          closed_at: '2026-12-15T04:15:00.000Z', // 00:15 local del 15-dic
          check_out_at: '2026-12-15T04:15:00.000Z',
          closed_arqueo_id: 'arq-1',
        },
        {
          id: 'sess-empty',
          branch_id: branchId,
          local_cashier_id: 'lc-3',
          cashier_name: 'Sin Ventas',
          status: 'closed',
          opened_at: '2026-12-14T18:00:00.000Z',
          closed_at: '2026-12-14T18:20:00.000Z',
        },
        {
          id: 'sess-next-day',
          branch_id: branchId,
          local_cashier_id: 'lc-2',
          cashier_name: 'Jannet Cadima',
          status: 'open',
          opened_at: '2026-12-15T04:30:00.000Z', // 00:30 local del 15-dic
        },
      ],
      cashArqueos: [
        {
          id: 'arq-1',
          cash_sales: 1589,
          qr_sales: 1019,
          counted_cash: 1539,
          difference: -50,
        },
      ],
      sales: [
        { branch_id: branchId, created_at: '2026-12-14T17:00:00.000Z', payment_method: 'cash', total: 1589 },
        { branch_id: branchId, created_at: '2026-12-15T04:05:00.000Z', payment_method: 'qr', total: 1019 },
        { branch_id: branchId, created_at: '2026-12-15T04:45:00.000Z', payment_method: 'cash', total: 200 },
      ],
      cajaChica: [
        { branch_id: branchId, created_at: '2026-12-14T18:00:00.000Z', amount: 45 },
      ],
      now: new Date('2026-12-15T05:00:00.000Z'),
    });

    // Solo debe aparecer sess-closed-after-midnight; sess-empty (0 ventas) y sess-next-day (entró el 15-dic) no aparecen.
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: 'sess-closed-after-midnight',
      isOpen: false,
      cashierName: 'Adriana yarigua angulo',
      salesCount: 2,
      qrTotal: 1019,
      cashTotal: 1589,
      totalSales: 2608,
      cajaChicaTotal: 45,
      countedCash: 1539,
      difference: -50,
      hasArqueo: true,
    });

    // En 2026-12-15 debe aparecer sess-next-day (que entró a las 00:30 local y tuvo 1 venta) y NO el turno del 14-dic que cerró a las 00:15.
    const nextDayRows = buildDailyShiftRows({
      selectedDate: '2026-12-15',
      mainBranchId: branchId,
      cashSessions: [
        {
          id: 'sess-closed-after-midnight',
          branch_id: branchId,
          local_cashier_id: 'lc-1',
          cashier_name: 'Adriana yarigua angulo',
          status: 'closed',
          opened_at: '2026-12-14T16:16:00.000Z',
          closed_at: '2026-12-15T04:15:00.000Z',
        },
        {
          id: 'sess-next-day',
          branch_id: branchId,
          local_cashier_id: 'lc-2',
          cashier_name: 'Jannet Cadima',
          status: 'open',
          opened_at: '2026-12-15T04:30:00.000Z',
        },
      ],
      sales: [
        { branch_id: branchId, created_at: '2026-12-15T04:45:00.000Z', payment_method: 'cash', total: 200 },
      ],
      now: new Date('2026-12-15T05:00:00.000Z'),
    });

    expect(nextDayRows).toHaveLength(1);
    expect(nextDayRows[0].id).toBe('sess-next-day');

    render(
      <DailyShiftsCard
        cashSessions={[
          {
            id: 'sess-closed-after-midnight',
            branch_id: branchId,
            local_cashier_id: 'lc-1',
            cashier_name: 'Adriana yarigua angulo',
            status: 'closed',
            opened_at: '2026-12-14T16:16:00.000Z',
            check_in_at: '2026-12-14T16:16:00.000Z',
            closed_at: '2026-12-15T04:15:00.000Z',
            check_out_at: '2026-12-15T04:15:00.000Z',
            closed_arqueo_id: 'arq-1',
          },
        ]}
        cashArqueos={[{ id: 'arq-1', cash_sales: 1589, qr_sales: 1019, difference: 0 }]}
        sales={[{ branch_id: branchId, created_at: '2026-12-14T17:00:00.000Z', payment_method: 'cash', total: 1589 }]}
        selectedDate={selectedDate}
        mainBranchId={branchId}
      />,
    );

    expect(screen.getAllByText('Adriana yarigua angulo').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Cuadró').length).toBeGreaterThan(0);
  });

  it('oculta el bloque cuando no hay turnos con ventas en ese día', () => {
    const { container } = render(
      <DailyShiftsCard
        cashSessions={[]}
        cashArqueos={[]}
        sales={[]}
        selectedDate="2026-12-13"
        mainBranchId="br-1"
      />,
    );
    expect(container.firstChild).toBeNull();
  });
});
