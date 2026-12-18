import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const state = vi.hoisted(() => ({
  role: 'owner',
  admin: false,
  resetBusinessOperations: vi.fn(async () => ({ ok: true, joinCode: 'ABC123', operationsResetAt: '1796242000000' })),
  refreshSettings: vi.fn(),
  refreshBusiness: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    businessId: 'biz-1',
    admin: state.admin,
    user: { uid: 'owner-1', email: 'dueno@test.com', displayName: 'Dueño' },
    role: state.role,
  }),
}));

vi.mock('../context/BusinessContext', () => ({
  useBusiness: () => ({
    business: { id: 'biz-1', name: 'Mi Negocio' },
    settings: { sector_config: {} },
    refreshSettings: state.refreshSettings,
    refreshBusiness: state.refreshBusiness,
  }),
}));

vi.mock('../context/TerminalContext', () => ({
  useTerminal: () => ({
    desktopAllowed: true,
    isDeviceAuthorizedFor: () => false,
    authorizeDevice: vi.fn(),
    unauthorizeDevice: vi.fn(),
  }),
}));

vi.mock('../hooks/useImageUpload', () => ({
  useImageUpload: () => ({ pickImage: vi.fn(), pickLogo: vi.fn(), pickQR: vi.fn() }),
}));

vi.mock('../hooks/usePlan', () => ({
  usePlan: () => ({ plan: { id: 'pro', name: 'Pro' }, planId: 'pro', loading: false }),
}));

vi.mock('../services/localReset', () => ({
  resetBusinessOperations: state.resetBusinessOperations,
}));

vi.mock('../services/backup', () => ({
  exportFullBackup: vi.fn(),
}));

vi.mock('../components/settings/ThemePicker', () => ({
  ThemePicker: () => <div>Tema</div>,
}));

vi.mock('../components/settings/PrintAgentCard', () => ({
  PrintAgentCard: () => <div>Impresora</div>,
}));

vi.mock('../components/UpgradeScreen', () => ({
  UpgradeModal: () => null,
}));

const { default: Settings } = await import('./Settings');

describe('Settings - Reinicio conservando inventario', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.role = 'owner';
    state.admin = false;
  });

  it('pide contraseña de dueño o clave maestra (7266005800) antes de reiniciar', async () => {
    render(
      <MemoryRouter>
        <Settings />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Abrir Información/i }));
    fireEvent.click(screen.getByText('Reiniciar todo (conservar inventario)'));
    const dialog = screen.getByRole('dialog', { name: 'Reiniciar todo menos inventario' });
    const input = within(dialog).getByPlaceholderText('Contraseña de dueño o clave maestra');

    fireEvent.change(input, { target: { value: 'clave-mala' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sí, reiniciar datos' }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('incorrecta');
    });
    expect(state.resetBusinessOperations).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: '7266005800' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sí, reiniciar datos' }));

    await waitFor(() => {
      expect(state.resetBusinessOperations).toHaveBeenCalledWith('biz-1');
    });
    expect(state.refreshBusiness).toHaveBeenCalledTimes(1);
    expect(state.refreshSettings).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status').textContent).toContain('ABC123');
  });

  it('oculta la opción a cajeros sin rol de dueño ni admin', () => {
    state.role = 'cashier';
    state.admin = false;

    render(
      <MemoryRouter>
        <Settings />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Abrir Información/i }));
    expect(screen.queryByText('Reiniciar todo (conservar inventario)')).toBeNull();
  });
});
