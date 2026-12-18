import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Layout from './Layout';

const authState = vi.hoisted(() => ({
  role: 'owner',
  isLocalCashier: false,
}));

const businessState = vi.hoisted(() => ({
  features: { dishes: false, customers: true, receivables: false, veterinary: false },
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
    sectorConfig: { features: businessState.features },
  }),
}));

vi.mock('../context/ThemeContext', () => ({
  useChristmasMode: () => ({ christmasMode: false }),
}));

vi.mock('../services/cashRegister', () => ({
  getCashSessions: vi.fn(() => new Promise(() => {})),
  subscribeCashSessions: vi.fn(() => () => {}),
  isSessionOwnedByActor: () => false,
}));

vi.mock('../hooks/useSyncStatus', () => ({
  useSyncStatus: () => ({ online: true, pendingCount: 0, errorCount: 0 }),
}));

vi.mock('../hooks/usePlan', () => ({
  usePlan: () => ({ can: () => true }),
}));

function renderLayout(initialEntry = '/') {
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

function getSidebar() {
  return screen.getByRole('navigation', { name: 'Navegación principal' });
}

describe('Navegación de escritorio en Layout', () => {
  beforeEach(() => {
    authState.role = 'owner';
    authState.isLocalCashier = false;
    businessState.features = { dishes: false, customers: true, receivables: false, veterinary: false };
    localStorage.removeItem('mg-sidebar-open');
  });

  it('muestra Inicio, Promociones, Clientes, Sucursales y Ajustes como enlaces directos', () => {
    renderLayout('/');
    const sidebar = getSidebar();

    expect(within(sidebar).getByRole('link', { name: 'Inicio' })).toHaveAttribute('href', '/');
    expect(within(sidebar).getByRole('link', { name: 'Promociones' })).toHaveAttribute('href', '/promociones');
    expect(within(sidebar).getByRole('link', { name: 'Clientes' })).toHaveAttribute('href', '/clientes?tab=directorio');
    expect(within(sidebar).getByRole('link', { name: 'Sucursales' })).toHaveAttribute('href', '/sucursales');
    expect(within(sidebar).getByRole('link', { name: 'Ajustes' })).toHaveAttribute('href', '/configuracion');

    expect(within(sidebar).queryByRole('button', { name: /Inicio/ })).not.toBeInTheDocument();
    expect(within(sidebar).queryByRole('button', { name: /Promociones/ })).not.toBeInTheDocument();
    expect(within(sidebar).queryByRole('button', { name: /Clientes/ })).not.toBeInTheDocument();
    expect(within(sidebar).queryByRole('button', { name: /Ajustes/ })).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Resumen')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Descuentos y combos')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Directorio')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Sedes y almacenes')).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('General')).not.toBeInTheDocument();
  });

  it('marca el enlace directo activo según la ruta actual', () => {
    renderLayout('/promociones');
    const sidebar = getSidebar();

    expect(within(sidebar).getByRole('link', { name: 'Promociones' })).toHaveAttribute('aria-current', 'page');
    expect(within(sidebar).getByRole('link', { name: 'Inicio' })).not.toHaveAttribute('aria-current');
  });

  it('mantiene el grupo de Clientes cuando tiene varios submódulos', () => {
    businessState.features = { dishes: false, customers: true, receivables: true, veterinary: false };
    renderLayout('/');
    const sidebar = getSidebar();

    const clientesButton = within(sidebar).getByRole('button', { name: 'Clientes' });
    expect(clientesButton).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(clientesButton);
    expect(clientesButton).toHaveAttribute('aria-expanded', 'true');
    expect(within(sidebar).getByRole('link', { name: 'Directorio' })).toHaveAttribute('href', '/clientes?tab=directorio');
    expect(within(sidebar).getByRole('link', { name: 'Proformas de venta' })).toHaveAttribute('href', '/clientes?tab=proformas');
    expect(within(sidebar).getByRole('link', { name: 'Por cobrar' })).toHaveAttribute('href', '/cxc?tab=pending');
    expect(within(sidebar).getByRole('link', { name: 'Cobros realizados' })).toHaveAttribute('href', '/cxc?tab=paid');
  });

  it('mantiene desplegables los módulos con varios submódulos', () => {
    renderLayout('/');
    const sidebar = getSidebar();

    const reportsButton = within(sidebar).getByRole('button', { name: 'Reportes' });
    expect(reportsButton).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(reportsButton);
    expect(reportsButton).toHaveAttribute('aria-expanded', 'true');
    expect(within(sidebar).getByRole('link', { name: 'Análisis de Productos' })).toHaveAttribute('href', '/reportes?type=ranking');
    expect(within(sidebar).getByRole('link', { name: 'Reporte de Inventario' })).toHaveAttribute('href', '/reportes?type=inventory');
  });

  it('para el cajero también muestra como directos los módulos con un solo submódulo visible', () => {
    authState.role = 'cashier';
    renderLayout('/egresos?tab=caja-chica');
    const sidebar = getSidebar();

    expect(within(sidebar).getByRole('link', { name: 'Inicio' })).toHaveAttribute('href', '/');
    expect(within(sidebar).getByRole('link', { name: 'Egresos' })).toHaveAttribute('href', '/egresos?tab=caja-chica');
    expect(within(sidebar).queryByRole('button', { name: /Egresos/ })).not.toBeInTheDocument();
    expect(within(sidebar).queryByText('Caja chica')).not.toBeInTheDocument();
    expect(within(sidebar).queryByRole('link', { name: 'Promociones' })).not.toBeInTheDocument();
  });
});
