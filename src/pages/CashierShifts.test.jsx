import { describe, expect, it } from 'vitest';
import { buildCashierShiftRows } from './CashierShifts';

describe('buildCashierShiftRows', () => {
  const branchId = 'br-1';
  const sessions = [
    {
      id: 's1',
      branch_id: branchId,
      local_cashier_id: 'lc-1',
      cashier_name: 'Jannet Cadima',
      status: 'closed',
      opened_at: '2026-12-14T22:22:00.000Z',
      closed_at: '2026-12-15T04:01:00.000Z',
      closed_arqueo_id: 'a1',
    },
    {
      id: 's2',
      branch_id: branchId,
      local_cashier_id: 'lc-2',
      cashier_name: 'Adriana yarigua angulo',
      status: 'closed',
      opened_at: '2026-12-14T16:16:00.000Z',
      closed_at: '2026-12-14T22:04:00.000Z',
      closed_arqueo_id: 'a2',
    },
    {
      id: 's-empty',
      branch_id: branchId,
      local_cashier_id: 'lc-1',
      cashier_name: 'Jannet Cadima',
      status: 'closed',
      opened_at: '2026-12-15T04:18:00.000Z',
      closed_at: '2026-12-15T05:39:00.000Z',
      closed_arqueo_id: null,
    },
  ];
  const arqueos = [
    { id: 'a1', cash_sales: 4587, qr_sales: 1907, counted_cash: 3869, difference: -718 },
    { id: 'a2', cash_sales: 1589, qr_sales: 1019, counted_cash: 41212, difference: 39423 },
  ];
  const sales = [
    { branch_id: branchId, created_at: '2026-12-14T23:00:00.000Z', payment_method: 'cash', total: 4587 },
    { branch_id: branchId, created_at: '2026-12-14T17:00:00.000Z', payment_method: 'cash', total: 1589 },
  ];

  it('filtra por rango de fecha y cajero excluyendo turnos sin ventas', () => {
    const all = buildCashierShiftRows({
      cashSessions: sessions,
      cashArqueos: arqueos,
      sales,
      startDate: '2026-12-12',
      endDate: '2026-12-15',
      mainBranchId: branchId,
    });
    expect(all).toHaveLength(2);
    expect(all[0]).toMatchObject({
      id: 's1',
      entryDateISO: '2026-12-14',
      cashierName: 'Jannet Cadima',
      totalSales: 6494,
      countedCash: 3869,
      difference: -718,
    });

    const onlyAdriana = buildCashierShiftRows({
      cashSessions: sessions,
      cashArqueos: arqueos,
      sales,
      startDate: '2026-12-12',
      endDate: '2026-12-15',
      mainBranchId: branchId,
      cashierFilter: 'Adriana yarigua angulo',
    });
    expect(onlyAdriana).toHaveLength(1);
    expect(onlyAdriana[0].id).toBe('s2');
  });
});
