import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const state = vi.hoisted(() => ({
  isLocalCashier: false,
  localCashierId: null,
  memberShift: { label: 'Mañana', start: '08:00', end: '14:00', days: [1, 2, 3, 4, 5, 6, 7] },
  sessions: [],
  sales: [],
  expenses: [],
  terminalSession: null,
  clearTerminalMode: vi.fn(),
  activateTerminalSession: vi.fn(),
  sessionListener: null,
  createCashArqueo: vi.fn(async (businessId, userId, userName, data) => {
    state.sessions = [];
    state.sessionListener?.([]);
    return {
      id: 'arq-1',
      cash_session_id: data.cashSessionId,
      counted_cash: data.countedCash,
      qr_sales: data.qrSales,
      difference: 0,
      closed_at: '2026-12-02T14:02:00.000Z',
    };
  }),
  openCashSession: vi.fn(async (businessId, userId, userName, data) => {
    const row = {
      id: 'cs-pc-reopened',
      business_id: businessId,
      branch_id: data.branchId,
      local_cashier_id: data.localCashierId,
      cashier_id: null,
      cashier_name: data.cashierName,
      opening_cash: data.openingCash,
      status: 'open',
      opened_at: '2026-12-02T14:05:00.000Z',
      check_in_at: data.checkInAt || '2026-12-02T14:05:00.000Z',
    };
    state.sessions = [row];
    state.sessionListener?.([row]);
    return row;
  }),
  ensureMobileCashierSession: vi.fn(async () => ({ status: 'opened', session: { id: 'cs-mob' }, created: true })),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    businessId: 'b1',
    user: { uid: state.isLocalCashier ? 'owner-1' : 'cashier-mob', email: 'cajero@test.com' },
    sellerName: state.isLocalCashier ? 'Carlos PC' : 'María Móvil',
    memberShift: state.memberShift,
    localCashierId: state.localCashierId,
    isLocalCashier: state.isLocalCashier,
  }),
}));

vi.mock('../context/BusinessContext', () => ({
  useBusiness: () => ({ sectorConfig: { mobileOpeningCash: 0 } }),
}));

vi.mock('../context/BranchContext', () => ({
  useBranches: () => ({
    activeBranch: { id: 'br-1', name: 'Casa matriz', isMain: true },
    activeBranchId: 'br-1',
  }),
}));

vi.mock('../context/TerminalContext', () => ({
  useTerminal: () => ({
    terminalSession: state.terminalSession,
    clearTerminalMode: state.clearTerminalMode,
    activateTerminalSession: state.activateTerminalSession,
  }),
}));

vi.mock('../services/expenses', () => ({
  getAllExpenses: vi.fn(async () => state.expenses),
  subscribeToExpenses: vi.fn((_, cb) => {
    cb(state.expenses);
    return () => {};
  }),
}));

vi.mock('../services/sales', () => ({
  getSales: vi.fn(async () => state.sales),
  subscribeToSales: vi.fn((_, cb) => {
    cb(state.sales);
    return () => {};
  }),
}));

vi.mock('../services/cashRegister', () => ({
  CASH_DENOMINATIONS: [200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1],
  DEFAULT_MOBILE_OPENING_CASH: 0,
  calculateCashMovements: vi.fn(() => ({ cashSales: 50, qrSales: 80, cashExpenses: 0, expectedCash: 50 })),
  countSalesInPeriod: vi.fn(() => 1),
  closeCashSessionWithoutArqueo: vi.fn(async (businessId, userId, userName, cashSessionId) => ({
    cash_session_id: cashSessionId,
    closed_at: new Date().toISOString(),
    difference: 0,
    closedWithoutArqueo: true,
  })),
  getCashSessions: vi.fn(async () => state.sessions),
  subscribeCashSessions: vi.fn((_, cb) => {
    state.sessionListener = cb;
    cb(state.sessions);
    return () => { state.sessionListener = null; };
  }),
  isSessionOwnedByActor: (session, { userId, localCashierId, isLocalCashier }) => (
    isLocalCashier ? session?.local_cashier_id === localCashierId : !session?.local_cashier_id && session?.cashier_id === userId
  ),
  ensureMobileCashierSession: state.ensureMobileCashierSession,
  createCashArqueo: state.createCashArqueo,
  openCashSession: state.openCashSession,
}));

const { default: CashierCashSessionPanel } = await import('./CashierCashSessionPanel');

describe('CashierCashSessionPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.isLocalCashier = false;
    state.localCashierId = null;
    state.sessions = [];
  });

  it('muestra QR esperado en el arqueo, sin fondo inicial, y ventana post-arqueo con opción Salir', async () => {
    state.isLocalCashier = true;
    state.localCashierId = 'lc-1';
    state.memberShift = null;
    state.terminalSession = { businessId: 'b1', cashierId: 'lc-1', cashierName: 'Carlos PC' };
    state.sessions = [{
      id: 'cs-pc-1',
      business_id: 'b1',
      branch_id: 'br-1',
      local_cashier_id: 'lc-1',
      cashier_id: null,
      cashier_name: 'Carlos PC',
      opening_cash: 0,
      status: 'open',
      opened_at: '2026-12-02T12:00:00.000Z',
      check_in_at: '2026-12-02T12:00:00.000Z',
    }];

    render(
      <MemoryRouter>
        <CashierCashSessionPanel />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Mi caja abierta · PC \(Terminal\)/i)).toBeTruthy();
    });
    expect(screen.getByText(/Entrada registrada:/i)).toBeTruthy();
    expect(screen.getByText('QR esperado')).toBeTruthy();
    expect(screen.getByText('Bs 80.00')).toBeTruthy();

    fireEvent.click(screen.getByText('Cerrar caja / Arqueo'));
    expect(screen.queryByLabelText('Fondo inicial de caja')).toBeNull();
    expect(screen.getAllByText('Bs 80.00').length).toBeGreaterThanOrEqual(2);
    fireEvent.click(screen.getByText('Ingresar total directamente'));
    fireEvent.change(screen.getByPlaceholderText('Escribe el total contado'), { target: { value: '50' } });
    fireEvent.click(screen.getByText('Guardar arqueo'));

    await waitFor(() => {
      expect(state.createCashArqueo).toHaveBeenCalledTimes(1);
    });
    expect(state.createCashArqueo).toHaveBeenCalledWith(
      'b1',
      'owner-1',
      'Carlos PC',
      expect.objectContaining({
        openingCash: 0,
        qrSales: 80,
        expectedCash: 50,
        countedCash: 50,
      })
    );
    expect(state.clearTerminalMode).not.toHaveBeenCalled();

    const modal = await screen.findByRole('dialog', { name: 'Arqueo realizado' });
    expect(modal.textContent).toContain('Arqueo realizado');
    expect(modal.textContent).toMatch(/Que tengas (un buen día|buenas tardes|buenas noches)/);
    expect(modal.textContent).toContain('Bs 80.00');
    expect(modal.textContent).toContain('Caja chica');
    expect(modal.textContent).not.toContain('Fondo para la siguiente caja');

    fireEvent.click(screen.getByRole('button', { name: 'Salir' }));
    expect(state.clearTerminalMode).toHaveBeenCalledTimes(1);
  });

  it('permite abrir nueva caja sin fondo inicial desde la ventana flotante post-arqueo en PC', async () => {
    state.isLocalCashier = true;
    state.localCashierId = 'lc-1';
    state.memberShift = null;
    state.terminalSession = { businessId: 'b1', cashierId: 'lc-1', cashierName: 'Carlos PC' };
    state.sessions = [{
      id: 'cs-pc-1',
      business_id: 'b1',
      branch_id: 'br-1',
      local_cashier_id: 'lc-1',
      cashier_id: null,
      cashier_name: 'Carlos PC',
      opening_cash: 0,
      status: 'open',
      opened_at: '2026-12-02T12:00:00.000Z',
      check_in_at: '2026-12-02T12:00:00.000Z',
    }];

    render(
      <MemoryRouter>
        <CashierCashSessionPanel />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Cerrar caja / Arqueo')).toBeTruthy();
    });

    fireEvent.click(screen.getByText('Cerrar caja / Arqueo'));
    fireEvent.click(screen.getByText('Ingresar total directamente'));
    fireEvent.change(screen.getByPlaceholderText('Escribe el total contado'), { target: { value: '50' } });
    fireEvent.click(screen.getByText('Guardar arqueo'));

    await screen.findByRole('dialog', { name: 'Arqueo realizado' });
    fireEvent.click(screen.getByRole('button', { name: 'Abrir nueva caja' }));

    await waitFor(() => {
      expect(state.openCashSession).toHaveBeenCalledWith(
        'b1',
        'owner-1',
        'Carlos PC',
        expect.objectContaining({
          branchId: 'br-1',
          localCashierId: 'lc-1',
          openingCash: 0,
        })
      );
    });
    expect(state.activateTerminalSession).toHaveBeenCalledWith(
      expect.objectContaining({
        cashSessionId: 'cs-pc-reopened',
        openingCash: 0,
      })
    );
    expect(state.clearTerminalMode).not.toHaveBeenCalled();
  });

  it('muestra hora de salida registrada al cerrar caja de cajero móvil', async () => {
    state.isLocalCashier = false;
    state.sessions = [{
      id: 'cs-mob-1',
      business_id: 'b1',
      branch_id: 'br-1',
      local_cashier_id: null,
      cashier_id: 'cashier-mob',
      cashier_name: 'María Móvil',
      opening_cash: 0,
      status: 'open',
      opened_at: '2026-12-02T12:00:00.000Z',
      check_in_at: '2026-12-02T12:00:00.000Z',
    }];

    render(
      <MemoryRouter>
        <CashierCashSessionPanel />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Mi caja abierta · Celular/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByText('Cerrar caja / Arqueo'));
    fireEvent.click(screen.getByText('Ingresar total directamente'));
    fireEvent.change(screen.getByPlaceholderText('Escribe el total contado'), { target: { value: '50' } });
    fireEvent.click(screen.getByText('Guardar arqueo'));

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('Salida registrada');
    });
    expect(state.clearTerminalMode).not.toHaveBeenCalled();
  });
});
