import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

const authState = {
  businessId: 'biz-1',
  role: 'cashier',
  sellerName: 'Jannet',
  user: { uid: 'u-1', displayName: 'Jannet' },
};

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => authState,
}));

const todayIso = new Date().toISOString();

vi.mock('../../services/cajaChica', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    subscribeCajaChica: (_bizId, cb) => {
      cb([
        { id: 'a1', type: 'abono', concept: 'Abono a caja chica', amount: 200, created_at: todayIso, createdBy: 'Dueño' },
        { id: 'e1', type: 'varios', concept: 'Hielo para bebidas', amount: 20, created_at: todayIso, createdBy: 'Cajero' },
        { id: 'e2', type: 'varios', concept: 'Bolsas plásticas', amount: 15, created_at: todayIso, createdBy: 'Cajero' },
        { id: 'e3', type: 'varios', concept: 'Pasaje entrega', amount: 30, created_at: todayIso, createdBy: 'Cajero' },
      ]);
      return () => {};
    },
    addCajaChica: vi.fn().mockResolvedValue({}),
    deleteCajaChica: vi.fn().mockResolvedValue(undefined),
  };
});

import CajaChicaPanel from './CajaChicaPanel';

describe('CajaChicaPanel (Cashier vs Owner views)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders Cashier view locked to today without abono form or delete buttons', () => {
    authState.role = 'cashier';
    render(<CajaChicaPanel />);

    expect(screen.getByText('Saldo disponible')).toBeTruthy();
    expect(screen.getByText('Bs 135.00')).toBeTruthy();
    expect(screen.getByText('Fondo asignado hoy')).toBeTruthy();
    expect(screen.getByText('Gastado hoy')).toBeTruthy();
    expect(screen.getByText('Registrar gasto de hoy')).toBeTruthy();
    expect(screen.getByText('Compras de hoy (3)')).toBeTruthy();
    expect(screen.getByText('Solo el dueño puede abonar saldo a caja chica')).toBeTruthy();

    expect(screen.queryByText('Abonar a caja chica')).toBeNull();
    expect(screen.queryByText('7 días')).toBeNull();
    expect(screen.queryByLabelText('Eliminar Hielo para bebidas')).toBeNull();
  });

  it('renders Owner view with Abonar a caja chica, period filters, and delete buttons', () => {
    authState.role = 'owner';
    render(<CajaChicaPanel />);

    expect(screen.getByText('Saldo disponible')).toBeTruthy();
    expect(screen.getByText('Bs 135.00')).toBeTruthy();
    expect(screen.getByText('Abonado hoy')).toBeTruthy();
    expect(screen.getByText('Total gastos')).toBeTruthy();
    expect(screen.getByText('Abonar a caja chica')).toBeTruthy();
    expect(screen.getByText('Control de gastos (3)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hoy' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '7 días' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Todo' })).toBeTruthy();
    expect(screen.getByLabelText('Eliminar Hielo para bebidas')).toBeTruthy();
    expect(screen.queryByText('Solo el dueño puede abonar saldo a caja chica')).toBeNull();
  });
});
