import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const state = vi.hoisted(() => ({
  sessions: [],
  arqueos: [],
  sales: [],
  expenses: [],
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ businessId: 'b1', user: { uid: 'owner-1', email: 'dueno@test.com' }, sellerName: 'Dueño' }),
}));

vi.mock('../context/BranchContext', () => ({
  useBranches: () => ({
    branches: [{ id: 'br-1', name: 'Casa matriz', isMain: true }],
    activeBranch: { id: 'br-1', name: 'Casa matriz', isMain: true },
    activeBranchId: 'br-1',
    selectBranch: vi.fn(),
  }),
}));

vi.mock('../context/TerminalContext', () => ({
  useTerminal: () => ({ terminalSession: null, clearTerminalMode: vi.fn() }),
}));

vi.mock('../services/sales', () => ({
  getSales: vi.fn(async () => state.sales),
  subscribeToSales: vi.fn((_, cb) => { cb(state.sales); return () => {}; }),
}));

vi.mock('../services/expenses', () => ({
  getAllExpenses: vi.fn(async () => state.expenses),
  subscribeToExpenses: vi.fn((_, cb) => { cb(state.expenses); return () => {}; }),
}));

vi.mock('../services/cashRegister', () => ({
  CASH_DENOMINATIONS: [200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1],
  calculateCashMovements: vi.fn(() => ({ cashSales: 100, qrSales: 20, cashExpenses: 0, expectedCash: 300 })),
  getCashArqueos: vi.fn(async () => state.arqueos),
  subscribeCashArqueos: vi.fn((_, cb) => { cb(state.arqueos); return () => {}; }),
  getCashSessions: vi.fn(async () => state.sessions),
  subscribeCashSessions: vi.fn((_, cb) => { cb(state.sessions); return () => {}; }),
  getCashSessionAccessMode: (session) => (session?.local_cashier_id ? 'pc' : 'mobile'),
  formatSessionDuration: () => '2h 15m',
}));

const { default: CashRegister } = await import('./CashRegister');

describe('CashRegister', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.sessions = [];
    state.arqueos = [];
  });

  it('muestra historial de entradas y salidas de cajeros en PC y celular', async () => {
    state.sessions = [{
      id: 'cs-1',
      business_id: 'b1',
      branch_id: 'br-1',
      cashier_id: 'mob-1',
      local_cashier_id: null,
      cashier_name: 'María Móvil',
      opening_cash: 0,
      status: 'open',
      opened_at: '2026-12-02T12:00:00.000Z',
      check_in_at: '2026-12-02T12:00:00.000Z',
    }, {
      id: 'cs-2',
      business_id: 'b1',
      branch_id: 'br-1',
      cashier_id: null,
      local_cashier_id: 'lc-1',
      cashier_name: 'Carlos PC',
      opening_cash: 200,
      status: 'closed',
      opened_at: '2026-12-01T12:00:00.000Z',
      check_in_at: '2026-12-01T12:00:00.000Z',
      closed_at: '2026-12-01T14:15:00.000Z',
      check_out_at: '2026-12-01T14:15:00.000Z',
      closed_arqueo_id: 'arq-2',
    }];
    state.arqueos = [{
      id: 'arq-2',
      business_id: 'b1',
      branch_id: 'br-1',
      cash_session_id: 'cs-2',
      local_cashier_id: 'lc-1',
      cashier_name: 'Carlos PC',
      period_start: '2026-12-01T12:00:00.000Z',
      closed_at: '2026-12-01T14:15:00.000Z',
      opening_cash: 200,
      cash_sales: 100,
      qr_sales: 0,
      cash_expenses: 0,
      expected_cash: 300,
      counted_cash: 300,
      difference: 0,
      closed_by_name: 'Carlos PC',
    }];

    render(
      <MemoryRouter>
        <CashRegister />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Entradas y salidas de cajeros')).toBeTruthy();
    });
    expect(screen.getByText('Celular (Google)')).toBeTruthy();
    expect(screen.getByText('Carlos PC')).toBeTruthy();
    expect(screen.getByText('En turno / Abierta')).toBeTruthy();
    expect(screen.getAllByText('2h 15m').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('QR esperado').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Total QR esperado')).toBeTruthy();
    expect(screen.queryByText('Fondo inicial')).toBeNull();
  });
});
