import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Layout from './Layout';

const authState = vi.hoisted(() => ({
  role: 'owner',
  isLocalCashier: false,
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'owner-1', displayName: 'Alan', email: 'alan@test.com' },
    businessId: 'biz-1',
    role: authState.role,
    sellerName: 'Alan',
    isLocalCashier: authState.isLocalCashier,
    localCashierId: null,
  }),
}));

vi.mock('../context/BranchContext', () => ({
  useBranches: () => ({ activeBranchId: 'b1' }),
}));

vi.mock('../context/TerminalContext', () => ({
  useTerminal: () => ({
    clearTerminalMode: vi.fn(),
    desktopAllowed: false,
    isDeviceAuthorizedFor: () => false,
    lockToTerminalMode: vi.fn(),
  }),
}));

vi.mock('../context/BusinessContext', () => ({
  useBusiness: () => ({
    business: { id: 'biz-1', name: 'Mi Tienda' },
    settings: {},
    sectorConfig: { features: { dishes: false, customers: true, receivables: true } },
  }),
}));

vi.mock('../context/ThemeContext', () => ({
  useChristmasMode: () => ({ christmasMode: false }),
}));

vi.mock('../services/cashRegister', () => ({
  getCashSessions: vi.fn(async () => []),
  subscribeCashSessions: vi.fn(() => () => {}),
  isSessionOwnedByActor: () => false,
}));

vi.mock('../hooks/useSyncStatus', () => ({
  useSyncStatus: () => ({ online: true, pendingCount: 0, errorCount: 0 }),
}));

vi.mock('../hooks/usePlan', () => ({
  usePlan: () => ({ can: () => true }),
}));

function renderLayout(initialEntry = '/reportes?type=ranking') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/*" element={<Layout />}>
          <Route path="*" element={<div>Contenido</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('Navegación móvil en Layout', () => {
  beforeEach(() => {
    authState.role = 'owner';
    authState.isLocalCashier = false;
  });

  it('muestra la barra inferior de 5 accesos y la barra contextual de submódulos en Reportes', () => {
    renderLayout('/reportes?type=ranking');

    const bottomNav = screen.getByRole('navigation', { name: 'Accesos rápidos' });
    expect(bottomNav).toHaveTextContent('Inicio');
    expect(bottomNav).toHaveTextContent('Ventas');
    expect(bottomNav).toHaveTextContent('Inventario');
    expect(bottomNav).toHaveTextContent('Reportes');
    expect(bottomNav).toHaveTextContent('Menú');

    const subNav = screen.getByRole('navigation', { name: 'Submódulos de Reportes' });
    expect(subNav).toHaveTextContent('Reporte de Ventas');
    expect(subNav).toHaveTextContent('Reporte de Compras');
    expect(subNav).toHaveTextContent('Análisis de Productos');
    expect(subNav).toHaveTextContent('Reporte de Egresos');
    expect(subNav).toHaveTextContent('Reporte de Inventario');
  });

  it('el menú móvil incluye Reportes y todos sus submódulos', () => {
    renderLayout('/');

    fireEvent.click(screen.getByRole('button', { name: 'Más módulos' }));
    const dialog = screen.getByRole('dialog', { name: 'Menú de navegación' });
    expect(dialog).toHaveTextContent('Reportes');
    expect(dialog).toHaveTextContent('Compras');
    expect(dialog).toHaveTextContent('Inventario');
    expect(dialog).toHaveTextContent('Egresos');
    expect(dialog).toHaveTextContent('Clientes');
    expect(dialog).toHaveTextContent('Equipo');

    fireEvent.click(dialog.querySelector('button[data-tutorial="reports"]'));
    expect(dialog).toHaveTextContent('Análisis de Productos');
    expect(dialog).toHaveTextContent('Reporte de Inventario');
  });
});
