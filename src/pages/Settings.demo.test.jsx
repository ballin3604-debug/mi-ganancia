import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { DemoModeProvider } from '../context/DemoModeContext';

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
    business: { id: 'biz-1', name: 'Food Bar' },
    settings: { sector_config: {} },
    refreshSettings: vi.fn(),
    refreshBusiness: vi.fn(),
  }),
}));

vi.mock('../context/TerminalContext', () => ({
  useTerminal: () => ({
    desktopAllowed: false,
    isDeviceAuthorizedFor: () => false,
    authorizeDevice: vi.fn(),
  }),
}));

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

describe('Settings - Modo demo', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('activa y desactiva el modo demo guardándolo en el dispositivo', () => {
    render(
      <DemoModeProvider>
        <MemoryRouter>
          <Settings />
        </MemoryRouter>
      </DemoModeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: /Abrir Diseño/i }));

    const toggle = screen.getByRole('switch', { name: 'Modo demo' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByRole('button', { name: /Abrir vista de módulos/ })).toBeNull();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(window.localStorage.getItem('mg_demo_mode:biz-1')).toBe('1');
    expect(screen.getByRole('button', { name: /Abrir vista de módulos/ })).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(window.localStorage.getItem('mg_demo_mode:biz-1')).toBe('0');
  });
});
