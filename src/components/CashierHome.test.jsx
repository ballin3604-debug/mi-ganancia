import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TerminalContext } from '../context/TerminalContext';

const state = vi.hoisted(() => ({
  isLocalCashier: true,
  memberShift: null,
  sellerName: 'Ana',
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    isLocalCashier: state.isLocalCashier,
    memberShift: state.memberShift,
    sellerName: state.sellerName,
  }),
}));

vi.mock('../context/BranchContext', () => ({
  useBranches: () => ({
    branches: [{ id: 'br-1', name: 'Casa matriz', type: 'sucursal' }],
    activeBranch: { id: 'br-1', name: 'Casa matriz', type: 'sucursal' },
    selectBranch: vi.fn(),
  }),
}));

vi.mock('./CashierCashSessionPanel', () => ({
  default: () => <div data-testid="cashier-session-panel">Panel de caja</div>,
}));

const { CashierHome } = await import('./CashierHome');

function renderHome(props = {}) {
  return render(
    <MemoryRouter>
      <TerminalContext.Provider value={{ terminalSession: { roleLabel: 'Turno Caja', cashierName: 'Ana' } }}>
        <CashierHome
          user={{ uid: 'u1', displayName: 'Ana' }}
          businessName="FOO BAR"
          todayStr="miércoles, 2 de diciembre"
          sales={[]}
          salesItemsMap={{}}
          lowStock={[]}
          totalCobrado={0}
          totalCash={0}
          totalQr={0}
          onNavigate={vi.fn()}
          {...props}
        />
      </TerminalContext.Provider>
    </MemoryRouter>
  );
}

describe('CashierHome', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.isLocalCashier = true;
    state.memberShift = null;
    state.sellerName = 'Ana';
  });

  it('oculta avisos de turno en PC autorizada y muestra resumen seguro del cajero sin datos del dueño', () => {
    renderHome({
      sales: [
        { id: 's1', total: 65, paymentMethod: 'cash', clientName: 'Luis', createdAt: new Date().toISOString() },
        { id: 's2', total: 35, paymentMethod: 'qr', clientName: 'Cliente Ocasional', createdAt: new Date().toISOString() },
      ],
      salesItemsMap: {
        s1: [{ productName: 'Coca Cola 2L', quantity: 2, subtotal: 30 }, { productName: 'Hielo', quantity: 5, subtotal: 35 }],
        s2: [{ productName: 'Hielo', quantity: 2, subtotal: 35 }],
      },
      totalCobrado: 100,
      totalCash: 65,
      totalQr: 35,
      lowStock: [{ id: 'p1', name: 'Fernet Branca 750ml' }],
    });

    expect(screen.queryByText(/Sin turno asignado/i)).toBeNull();
    expect(screen.queryByText(/horario en Equipo/i)).toBeNull();
    expect(screen.queryByText(/Ganancia/i)).toBeNull();
    expect(screen.queryByText(/Margen/i)).toBeNull();

    expect(screen.getByText('Hola, Ana')).toBeTruthy();
    expect(screen.getByText('PC autorizada')).toBeTruthy();
    expect(screen.getByText('Mi resumen de hoy')).toBeTruthy();
    expect(screen.getAllByText('Bs 100.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Artículos vendidos')).toBeTruthy();
    expect(screen.getByText('9')).toBeTruthy();
    expect(screen.getByText('Lo que más vendiste hoy')).toBeTruthy();
    expect(screen.getByText('1. Hielo')).toBeTruthy();
    expect(screen.getByText('7 uds')).toBeTruthy();
    expect(screen.getByText('Tu ritmo de hoy')).toBeTruthy();
    expect(screen.getByText(/Por acabarse \(1\)/)).toBeTruthy();
  });

  it('usa contenedor amplio de escritorio y permite buscar y filtrar recibos por método', () => {
    const onNavigate = vi.fn();
    const { container } = renderHome({
      onNavigate,
      showOrderChanges: true,
      sales: [
        { id: 's1', total: 65, paymentMethod: 'cash', clientName: 'Luis Pérez', createdAt: '2026-12-02T10:30:00.000Z' },
        { id: 's2', total: 42, paymentMethod: 'qr', clientName: 'María Gómez', createdAt: '2026-12-02T15:15:00.000Z' },
      ],
      salesItemsMap: {
        s1: [{ productName: 'Coca Cola 2L', quantity: 2, subtotal: 65 }],
        s2: [{ productName: 'Pizza Familiar', quantity: 1, subtotal: 42 }],
      },
      totalCobrado: 107,
      totalCash: 65,
      totalQr: 42,
    });

    expect(container.firstChild?.className).toContain('max-w-[1480px]');

    fireEvent.click(screen.getByRole('button', { name: 'Pedidos' }));
    expect(onNavigate).toHaveBeenCalledWith('/ventas?tab=pedidos');

    fireEvent.click(screen.getByRole('button', { name: 'QR' }));
    expect(screen.queryByText('Luis Pérez')).toBeNull();
    expect(screen.getByText('María Gómez')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Todos' }));
    fireEvent.change(screen.getByLabelText('Buscar recibo'), { target: { value: 'Coca' } });
    expect(screen.getByText('Luis Pérez')).toBeTruthy();
    expect(screen.queryByText('María Gómez')).toBeNull();
  });

  it('mantiene el estado de turno para cajero móvil sin turno asignado', () => {
    state.isLocalCashier = false;
    state.memberShift = null;

    renderHome();

    expect(screen.getByText('Sin turno asignado')).toBeTruthy();
    expect(screen.getByText('Sin ventas todavía')).toBeTruthy();
  });
});
