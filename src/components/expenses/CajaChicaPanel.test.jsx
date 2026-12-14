import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import CajaChicaPanel from './CajaChicaPanel';

const state = vi.hoisted(() => ({
  items: [],
  addCajaChica: vi.fn(async (_, data) => ({ id: 'cc-new', ...data })),
  deleteCajaChica: vi.fn(async () => {}),
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    businessId: 'b1',
    sellerName: 'Alan',
    user: { uid: 'u1', email: 'alan@test.com' },
  }),
}));

vi.mock('../../services/cajaChica', () => ({
  CAJA_CHICA_TYPES: [
    { value: 'varios', label: 'Gasto vario' },
    { value: 'proforma', label: 'Compra de proforma' },
  ],
  addCajaChica: state.addCajaChica,
  deleteCajaChica: state.deleteCajaChica,
  subscribeCajaChica: vi.fn((_, cb) => {
    cb(state.items);
    return () => {};
  }),
}));

describe('CajaChicaPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.items = [
      {
        id: 'cc-1',
        concept: 'Hielo',
        amount: 25,
        type: 'varios',
        reference: 'R-01',
        createdBy: 'Alan',
        created_at: new Date().toISOString(),
      },
      {
        id: 'cc-2',
        concept: 'Pollo proforma',
        amount: 120,
        type: 'proforma',
        reference: 'PF-04',
        createdBy: 'Alan',
        created_at: new Date().toISOString(),
      },
    ];
  });

  it('muestra interfaz práctica sin comentarios ni notas y permite registrar y filtrar por tipo', async () => {
    render(<CajaChicaPanel />);

    expect(screen.getByText('Total caja chica')).toBeTruthy();
    expect(screen.getByText('Bs 145.00')).toBeTruthy();
    expect(screen.queryByPlaceholderText('Detalle adicional')).toBeNull();
    expect(screen.queryByText(/Registra gastos menores con concepto y monto/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Compra de proforma' }));
    fireEvent.change(screen.getByPlaceholderText('Pasaje, hielo, bolsa, compra...'), {
      target: { value: 'Verduras' },
    });
    fireEvent.change(screen.getByPlaceholderText('0.00'), {
      target: { value: '45' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar' }));

    await waitFor(() => {
      expect(state.addCajaChica).toHaveBeenCalledWith(
        'b1',
        expect.objectContaining({
          concept: 'Verduras',
          amount: 45,
          type: 'proforma',
          createdBy: 'Alan',
        })
      );
    });

    fireEvent.click(screen.getByRole('button', { name: 'Proforma' }));
    expect(screen.getByText('Pollo proforma')).toBeTruthy();
    expect(screen.queryByText('Hielo')).toBeNull();
  });
});
