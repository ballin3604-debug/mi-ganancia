import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const state = vi.hoisted(() => ({
  arqueos: [],
  sessions: [],
  sales: [],
  saleItems: [],
  syncSalesForDateRange: vi.fn(async () => true),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ businessId: 'b1' }),
}));

vi.mock('../context/BranchContext', () => ({
  useBranches: () => ({
    branches: [{ id: 'br-1', name: 'Casa matriz', isMain: true }],
  }),
}));

vi.mock('../services/sales', () => ({
  getSales: vi.fn(async () => state.sales),
  subscribeToSales: vi.fn((_, cb) => { cb(state.sales); return () => {}; }),
  getSaleItemsAll: vi.fn(async () => state.saleItems),
  subscribeToSaleItems: vi.fn((_, cb) => { cb(state.saleItems); return () => {}; }),
  syncSalesForDateRange: state.syncSalesForDateRange,
}));

vi.mock('../services/cashRegister', async () => {
  const actual = await vi.importActual('../services/cashRegister');
  return {
    ...actual,
    getCashArqueos: vi.fn(async () => state.arqueos),
    subscribeCashArqueos: vi.fn((_, cb) => { cb(state.arqueos); return () => {}; }),
    getCashSessions: vi.fn(async () => state.sessions),
    subscribeCashSessions: vi.fn((_, cb) => { cb(state.sessions); return () => {}; }),
  };
});

const { default: CashHistory } = await import('./CashHistory');

describe('CashHistory', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.sessions = [{
      id: 'cs-1',
      business_id: 'b1',
      branch_id: 'br-1',
      local_cashier_id: 'lc-1',
      cashier_name: 'Jannet Cadima',
      opening_cash: 200,
      status: 'closed',
      opened_at: '2026-12-14T14:00:00.000Z',
      check_in_at: '2026-12-14T14:00:00.000Z',
      closed_at: '2026-12-14T18:00:00.000Z',
      check_out_at: '2026-12-14T18:00:00.000Z',
    }];
    state.arqueos = [{
      id: 'arq-1',
      business_id: 'b1',
      branch_id: 'br-1',
      cash_session_id: 'cs-1',
      local_cashier_id: 'lc-1',
      cashier_name: 'Jannet Cadima',
      closed_by_name: 'Jannet Cadima',
      period_start: '2026-12-14T14:00:00.000Z',
      closed_at: '2026-12-14T18:00:00.000Z',
      opening_cash: 200,
      cash_sales: 120,
      qr_sales: 85,
      cash_expenses: 0,
      expected_cash: 320,
      counted_cash: 320,
      difference: 0,
    }];
    state.sales = [
      {
        id: 'sale-1',
        branch_id: 'br-1',
        created_at: '2026-12-14T14:30:00.000Z',
        payment_method: 'cash',
        total: 100,
        seller_name: 'Jannet Cadima',
        client_name: 'Carlos',
        status: 'completed',
      },
      {
        id: 'sale-2',
        branch_id: 'br-1',
        created_at: '2026-12-14T15:15:00.000Z',
        payment_method: 'qr',
        total: 55,
        seller_name: 'Jannet Cadima',
        client_name: 'Lucia',
        status: 'completed',
      },
      {
        id: 'sale-3',
        branch_id: 'br-1',
        created_at: '2026-12-14T16:10:00.000Z',
        payment_method: 'mixto',
        total: 50,
        monto_efectivo: 20,
        monto_qr: 30,
        seller_name: 'Jannet Cadima',
        client_name: 'Marcos',
        status: 'completed',
      },
    ];
    state.saleItems = [
      { id: 'it-1', saleId: 'sale-1', productName: 'Pollo entero', quantity: 1, price: 100, subtotal: 100 },
      { id: 'it-2', saleId: 'sale-2', productName: 'Pipoca', quantity: 2, price: 27.5, subtotal: 55 },
      { id: 'it-3', saleId: 'sale-3', productName: 'Combo familiar', quantity: 1, price: 50, subtotal: 50 },
    ];
  });

  it('muestra desglose por ticket con montos exactos de QR y efectivo y permite filtrar', async () => {
    render(
      <MemoryRouter>
        <CashHistory />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Desglose de ventas por ticket')).toBeTruthy();
    });

    expect(screen.getByText('QR esperado')).toBeTruthy();
    expect(screen.queryByText('Fondo inicial')).toBeNull();
    expect(state.syncSalesForDateRange).toHaveBeenCalledTimes(1);

    const table = screen.getByRole('table');
    expect(within(table).getByText('#0001')).toBeTruthy();
    expect(within(table).getByText('#0002')).toBeTruthy();
    expect(within(table).getByText('#0003')).toBeTruthy();
    expect(within(table).getByText('Bs 20.00')).toBeTruthy();
    expect(within(table).getByText('Bs 30.00')).toBeTruthy();
    expect(within(table).getByText('Bs 120.00')).toBeTruthy();
    expect(within(table).getByText('Bs 85.00')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^QR\s*2$/ }));

    expect(within(table).queryByText('#0001')).toBeNull();
    expect(within(table).getByText('#0002')).toBeTruthy();
    expect(within(table).getByText('#0003')).toBeTruthy();
    expect(within(table).getByText('Total QR (2 tickets)')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Efectivo\s*2$/ }));

    expect(within(table).getByText('#0001')).toBeTruthy();
    expect(within(table).queryByText('#0002')).toBeNull();
    expect(within(table).getByText('#0003')).toBeTruthy();
    expect(within(table).getByText('Total Efectivo (2 tickets)')).toBeTruthy();
  });
});
