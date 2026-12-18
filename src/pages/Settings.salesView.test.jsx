import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const state = vi.hoisted(() => ({
  settings: { sector_config: {} },
  refreshSettings: vi.fn(),
  refreshBusiness: vi.fn(),
  updateBusinessSectorConfig: vi.fn(async (_businessId, updater) => updater({})),
}));

vi.mock('../context/AuthContext', () => {
  const value = ({
    businessId: 'biz-1',
    admin: false,
    user: { uid: 'owner-1', email: 'dueno@test.com', displayName: 'Dueño' },
    role: 'owner',
  });
  return { AuthContext: { Provider: ({children}) => children }, useAuth: () => value, useAuthOptional: () => value };
});

vi.mock('../context/BusinessContext', () => ({
  useBusiness: () => ({
    business: { id: 'biz-1', name: 'Mi Negocio' },
    settings: state.settings,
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

vi.mock('../services/businessSettings', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    updateBusinessSectorConfig: state.updateBusinessSectorConfig,
  };
});

vi.mock('../hooks/useImageUpload', () => ({
  useImageUpload: () => ({ pickImage: vi.fn(), pickLogo: vi.fn(), pickQR: vi.fn() }),
}));

vi.mock('../hooks/usePlan', () => ({
  usePlan: () => ({ plan: { id: 'pro', name: 'Pro' }, planId: 'pro', loading: false }),
}));

vi.mock('../services/localReset', () => ({
  resetBusinessOperations: vi.fn(),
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

describe('Settings - Tamaño de productos en Ventas', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.settings = { sector_config: {} };
  });

  it('permite cambiar entre vista Grande (Ventas) y Compacta (Inventario) guardando al instante', async () => {
    render(
      <MemoryRouter>
        <Settings />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Abrir Diseño/i }));

    const grandeRadio = screen.getByRole('radio', { name: /Grande \(como Ventas\)/i });
    const compactaRadio = screen.getByRole('radio', { name: /Compacta \(como Inventario\)/i });

    expect(grandeRadio.getAttribute('aria-checked')).toBe('true');
    expect(compactaRadio.getAttribute('aria-checked')).toBe('false');

    fireEvent.click(compactaRadio);

    await waitFor(() => {
      expect(state.updateBusinessSectorConfig).toHaveBeenCalledTimes(1);
    });
    expect(state.refreshSettings).toHaveBeenCalledWith({
      sector_config: { salesCatalogView: 'compact' },
    });
    expect(compactaRadio.getAttribute('aria-checked')).toBe('true');
  });

  it('permite cambiar entre Cuadrícula clásica y Filas por categoría (carrusel), y entre Alfabético y Más vendidos', async () => {
    window.localStorage.clear();
    render(
      <MemoryRouter>
        <Settings />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Abrir Diseño/i }));

    const clasicaRadio = screen.getByRole('radio', { name: /Cuadrícula clásica/i });
    const carruselRadio = screen.getByRole('radio', { name: /Filas por categoría \(carrusel\)/i });
    const alphaRadio = screen.getByRole('radio', { name: /Orden alfabético \(A–Z\)/i });
    const bestRadio = screen.getByRole('radio', { name: /Más vendidos/i });

    expect(clasicaRadio.getAttribute('aria-checked')).toBe('true');
    expect(carruselRadio.getAttribute('aria-checked')).toBe('false');
    expect(alphaRadio.getAttribute('aria-checked')).toBe('true');
    expect(bestRadio.getAttribute('aria-checked')).toBe('false');

    fireEvent.click(carruselRadio);
    await waitFor(() => {
      expect(state.updateBusinessSectorConfig).toHaveBeenCalledTimes(1);
    });
    expect(state.refreshSettings).toHaveBeenCalledWith({
      sector_config: { salesCatalogLayout: 'carousel' },
    });
    expect(carruselRadio.getAttribute('aria-checked')).toBe('true');

    fireEvent.click(bestRadio);
    await waitFor(() => {
      expect(state.updateBusinessSectorConfig).toHaveBeenCalledTimes(2);
    });
    expect(state.refreshSettings).toHaveBeenCalledWith({
      sector_config: { salesCatalogSort: 'best_selling' },
    });
    expect(bestRadio.getAttribute('aria-checked')).toBe('true');
  });
});
