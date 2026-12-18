import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { DemoModeProvider } from '../context/DemoModeContext';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ role: 'owner' }),
}));

vi.mock('../context/BusinessContext', () => ({
  useBusiness: () => ({
    business: { id: 'biz-1', name: 'Food Bar' },
    sectorConfig: { features: { dishes: true, customers: true, receivables: false, veterinary: false } },
  }),
}));

vi.mock('../hooks/usePlan', () => ({
  usePlan: () => ({ can: () => false }),
}));

const { default: DemoModules } = await import('./DemoModules');

describe('Vista de módulos demo', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem('mg_demo_mode', '1');
  });

  it('muestra los 4 accesos principales para un restaurante', () => {
    render(
      <DemoModeProvider>
        <MemoryRouter>
          <DemoModules />
        </MemoryRouter>
      </DemoModeProvider>
    );

    expect(screen.getByText(/Food Bar/)).toBeInTheDocument();
    expect(screen.getByText('Inicio').closest('a')).toHaveAttribute('href', '/inicio');
    expect(screen.getByText('Ventas').closest('a')).toHaveAttribute('href', '/ventas?tab=venta');
    expect(screen.getByRole('link', { name: 'Nueva Venta' })).toHaveAttribute('href', '/ventas?tab=venta');
    expect(screen.getByRole('link', { name: 'Pedidos' })).toHaveAttribute('href', '/ventas?tab=pedidos');
    expect(screen.getByText('Caja').closest('a')).toHaveAttribute('href', '/egresos?tab=caja-chica');
    expect(screen.getByRole('link', { name: 'Caja chica' })).toHaveAttribute('href', '/egresos?tab=caja-chica');
    expect(screen.getByRole('link', { name: 'Arqueo / cierre' })).toHaveAttribute('href', '/equipo/arqueo');
    expect(screen.getByText('Menú').closest('a')).toHaveAttribute('href', '/inventario');
  });

  it('deja el resto de módulos detrás de Más módulos', () => {
    render(
      <DemoModeProvider>
        <MemoryRouter>
          <DemoModules />
        </MemoryRouter>
      </DemoModeProvider>
    );

    const moreButton = screen.getByRole('button', { name: /Más módulos/ });
    expect(moreButton).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: /Compras/ })).toBeNull();

    fireEvent.click(moreButton);

    expect(moreButton).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: /Compras/ })).toHaveAttribute('href', '/compras?tab=proformas');
    expect(screen.getByRole('link', { name: /Promociones/ })).toHaveAttribute('href', '/promociones');
    expect(screen.getByRole('link', { name: /Clientes/ })).toHaveAttribute('href', '/clientes?tab=directorio');
    expect(screen.getByRole('link', { name: /Ajustes/ })).toHaveAttribute('href', '/configuracion');
  });
});
