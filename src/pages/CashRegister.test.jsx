import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const state = vi.hoisted(() => ({
  sessions: [],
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

vi.mock('../services/cashRegister', async () => {
  const actual = await vi.importActual('../services/cashRegister');
  return {
    ...actual,
    calculateCashMovements: vi.fn(() => ({ cashSales: 100, qrSales: 20, cashExpenses: 0, expectedCash: 300 })),
    getCashSessions: vi.fn(async () => state.sessions),
    subscribeCashSessions: vi.fn((_, cb) => { cb(state.sessions); return () => {}; }),
  };
});

const { default: CashRegister } = await import('./CashRegister');

describe('CashRegister', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.sessions = [];
    state.sales = [];
    state.expenses = [];
  });

  it('muestra solo la caja abierta con efectivo y QR esperados, igual que el cajero', async () => {
    state.sessions = [{
      id: 'cs-1',
      business_id: 'b1',
      branch_id: 'br-1',
      cashier_id: null,
      local_cashier_id: 'lc-1',
      cashier_name: 'Carlos PC',
      opening_cash: 0,
      status: 'open',
      opened_at: '2026-12-02T12:00:00.000Z',
      check_in_at: '2026-12-02T12:00:00.000Z',
      shift_label: 'Tarde',
      shift_start: '14:00',
      shift_end: '22:00',
    }];

    render(
      <MemoryRouter>
        <CashRegister />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Caja abierta · PC (Terminal)')).toBeTruthy();
    });
    expect(screen.getByText('Carlos PC · Casa matriz')).toBeTruthy();
    expect(screen.getByText('Efectivo esperado')).toBeTruthy();
    expect(screen.getByText('QR esperado')).toBeTruthy();
    expect(screen.getByText('Bs 300.00')).toBeTruthy();
    expect(screen.getByText('Bs 20.00')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Cerrar caja \/ Arqueo/i })).toBeTruthy();
    expect(screen.queryByText('Entradas y salidas de cajeros')).toBeNull();
    expect(screen.queryByText('Arqueos recientes')).toBeNull();
    expect(screen.queryByText('Desglose del período')).toBeNull();
  });

  it('avisa cuando no hay una caja abierta', async () => {
    render(
      <MemoryRouter>
        <CashRegister />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('No hay caja abierta en esta sucursal.')).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: /Cerrar caja \/ Arqueo/i })).toBeNull();
  });
});
