import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Layout from './Layout';
import { DemoModeProvider } from '../context/DemoModeContext';

vi.mock('../context/AuthContext', () => {
  const value = ({
    user: { uid: 'owner-1', displayName: 'Alan', email: 'alan@test.com' },
    businessId: 'biz-1',
    role: 'owner',
    sellerName: 'Alan',
    isLocalCashier: false,
    localCashierId: null,
  });
  return { AuthContext: { Provider: ({children}) => children }, useAuth: () => value, useAuthOptional: () => value };
});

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
    business: { id: 'biz-1', name: 'Food Bar' },
    settings: {},
    sectorConfig: { features: { dishes: true, customers: true, receivables: false, veterinary: false } },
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

function renderDemoLayout(initialEntry = '/modulos') {
  return render(
    <DemoModeProvider>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/*" element={<Layout />}>
            <Route path="*" element={<div>Contenido</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </DemoModeProvider>,
  );
}

describe('Layout en modo demo', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem('mg_demo_mode:biz-1', '1');
    window.localStorage.removeItem('mg-sidebar-open');
  });

  it('simplifica la navegación de escritorio a los módulos esenciales', () => {
    renderDemoLayout();

    const sidebar = screen.getByRole('navigation', { name: 'Navegación principal' });
    expect(within(sidebar).getByRole('link', { name: 'Módulos' })).toHaveAttribute('href', '/modulos');
    expect(within(sidebar).getByRole('link', { name: 'Inicio' })).toHaveAttribute('href', '/inicio');
    expect(within(sidebar).getByRole('button', { name: 'Ventas' })).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: 'Caja' })).toHaveAttribute('href', '/egresos?tab=caja-chica');
    expect(within(sidebar).getByRole('link', { name: 'Menú' })).toHaveAttribute('href', '/inventario');

    expect(within(sidebar).queryByRole('link', { name: 'Promociones' })).toBeNull();
    expect(within(sidebar).queryByRole('link', { name: 'Clientes' })).toBeNull();
    expect(within(sidebar).queryByRole('button', { name: 'Reportes' })).toBeNull();
  });

  it('muestra el aviso de modo demo y la salida rápida', () => {
    renderDemoLayout();

    expect(screen.getByText('Modo demo · vista simplificada')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salir de demo' })).toBeInTheDocument();
  });
});
