import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('../services/payrollStaff', () => ({
  FOOD_BAR_BUSINESS_ID: '8010be5d-fb51-4ff3-8d07-02374421e46c',
  isFoodBarArqueoEnabled: (id) => id === '8010be5d-fb51-4ff3-8d07-02374421e46c',
  getCachedPayrollStaff: () => [
    { id: 'st-1', name: 'Juan' },
    { id: 'st-2', name: 'María' },
  ],
  getPayrollStaff: vi.fn().mockResolvedValue([
    { id: 'st-1', name: 'Juan' },
    { id: 'st-2', name: 'María' },
  ]),
  addPayrollStaff: vi.fn().mockResolvedValue({ id: 'st-3', name: 'Pedro' }),
  removePayrollStaff: vi.fn().mockResolvedValue(undefined),
}));

import FoodBarArqueoView from './FoodBarArqueoView';

describe('FoodBarArqueoView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('computes Total Ventas, Sueldos, Caja Chica excess (Bs 200 gasto vs Bs 150 abono -> Bs 50) and Efectivo Esperado accurately without comments or denominations', async () => {
    const onSubmitFoodBar = vi.fn();

    render(
      <FoodBarArqueoView
        inline
        businessId="8010be5d-fb51-4ff3-8d07-02374421e46c"
        branch={{ id: 'br-1', name: 'Casa matriz' }}
        cashierName="Jannet"
        periodStart="2026-12-15T12:00:00Z"
        cashSessionId="sess-1"
        hasSalesInTurn
        movements={{ cashSales: 2000, qrSales: 1000, expectedCash: 2000 }}
        cajaChicaProp={[
          { id: 'c1', type: 'abono', amount: 150, created_at: '2026-12-15T12:05:00Z' },
          { id: 'c2', type: 'varios', amount: 200, created_at: '2026-12-15T14:00:00Z' },
        ]}
        onSubmitFoodBar={onSubmitFoodBar}
      />
    );

    // 5 cuadros de totales: Total Ventas (3,000), Total QR (1,000), Total Efectivo (2,000), Caja Chica (150), Gastos (200)
    expect(screen.getByText('Total Ventas')).toBeTruthy();
    expect(screen.getByText('Total QR')).toBeTruthy();
    expect(screen.getAllByText('Total Efectivo').length).toBeGreaterThan(0);
    expect(screen.getByText('Caja Chica')).toBeTruthy();
    expect(screen.getByText('Bs 150.00')).toBeTruthy();
    expect(screen.getByText('Gastos')).toBeTruthy();
    expect(screen.getByText(/Excedió por Bs 50\.00/)).toBeTruthy();
    expect(screen.getByText('Bs 3,000.00')).toBeTruthy();

    // Sin cortes ni observaciones
    expect(screen.queryByText(/billetes y monedas/i)).toBeNull();
    expect(screen.queryByText(/Observaciones/i)).toBeNull();

    // Ingresar sueldos: Juan 100, María 80 -> Total sueldos 180
    fireEvent.change(screen.getByLabelText('Pago para Juan'), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText('Pago para María'), { target: { value: '80' } });

    // Efectivo esperado = 2000 - 180 - 50 = 1770
    await waitFor(() => {
      expect(screen.getByText('Bs 1,770.00')).toBeTruthy();
    });

    // Ingresar efectivo contado directamente
    fireEvent.change(screen.getByLabelText('Total efectivo contado'), { target: { value: '1770' } });
    expect(screen.getByText('Cuadró')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Guardar arqueo/i }));

    expect(onSubmitFoodBar).toHaveBeenCalledTimes(1);
    expect(onSubmitFoodBar).toHaveBeenCalledWith({
      countedCash: 1770,
      expectedCash: 1770,
      difference: 0,
      salaryPayments: [
        { id: 'st-1', name: 'Juan', amount: 100 },
        { id: 'st-2', name: 'María', amount: 80 },
      ],
      salaryTotal: 180,
      pettyCashExpenses: 200,
      pettyCashAvailable: 150,
      pettyCashExcess: 50,
    });
  });

  it('preserves entered salaries and counted cash when parent re-renders with a new Date instance for periodStart', () => {
    const baseProps = {
      inline: true,
      businessId: '8010be5d-fb51-4ff3-8d07-02374421e46c',
      branch: { id: 'br-1', name: 'Casa matriz' },
      cashierName: 'Jannet',
      cashSessionId: 'sess-1',
      hasSalesInTurn: true,
      movements: { cashSales: 2000, qrSales: 1000, expectedCash: 2000 },
      cajaChicaProp: [],
    };

    const { rerender } = render(
      <FoodBarArqueoView
        {...baseProps}
        periodStart={new Date('2026-12-15T12:00:00Z')}
      />
    );

    const juanInput = screen.getByLabelText('Pago para Juan');
    const countedInput = screen.getByLabelText('Total efectivo contado');
    fireEvent.change(juanInput, { target: { value: '120' } });
    fireEvent.change(countedInput, { target: { value: '1880' } });

    // Simular tick del reloj / re-render del padre con nueva instancia Date para periodStart
    rerender(
      <FoodBarArqueoView
        {...baseProps}
        periodStart={new Date('2026-12-15T12:00:00Z')}
      />
    );

    expect(screen.getByLabelText('Pago para Juan').value).toBe('120');
    expect(screen.getByLabelText('Total efectivo contado').value).toBe('1880');
  });
});
