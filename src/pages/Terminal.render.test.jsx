import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { authenticateLocalCashierById, recordLocalCashierLogin, subscribeLocalCashiers, verifyLocalSecret } from '../services/localCashiers';
import { getCashSessions, openCashSession } from '../services/cashRegister';
import { DEFAULT_TERMINAL_OPENING_CASH, getOrCreateTerminalDeviceId } from '../services/terminalSession';

const state = vi.hoisted(() => ({
  cashiers: [
    { id: 'c-1', businessId: 'b1', displayName: 'Carlos', roleLabel: 'Cajero Principal', username: 'carlos', active: true, branchIds: null },
    { id: 'c-2', businessId: 'b1', displayName: 'María', roleLabel: 'Turno Tarde', username: 'maria', active: true, branchIds: null },
  ],
  sessions: [],
  authorized: true,
  accountRole: 'owner',
  isLocalCashier: false,
  settings: {},
  activateTerminalSession: vi.fn(),
  unauthorizeDevice: vi.fn(),
  unlockOwnerMode: vi.fn(),
  lockToTerminalMode: vi.fn(),
  refreshSettings: vi.fn(),
  selectBranch: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    businessId: 'b1',
    user: { uid: 'owner-1', email: 'negocio@test.com' },
    sellerName: 'Dueño',
    accountRole: state.accountRole,
    role: state.accountRole,
    isLocalCashier: state.isLocalCashier,
  }),
}));

vi.mock('../context/BusinessContext', () => ({
  useBusiness: () => ({ business: { id: 'b1', name: 'La Esquina' }, settings: state.settings, refreshSettings: state.refreshSettings }),
}));

vi.mock('../context/BranchContext', () => ({
  useBranches: () => ({
    branches: [{ id: 'br-1', name: 'Sucursal Central', isMain: true }],
    activeBranchId: 'br-1',
    selectBranch: state.selectBranch,
  }),
}));

vi.mock('../context/TerminalContext', () => ({
  useTerminal: () => ({
    desktopAllowed: true,
    isDeviceAuthorizedFor: (id) => state.authorized && id === 'b1',
    isOwnerUnlockedFor: () => false,
    activateTerminalSession: state.activateTerminalSession,
    unauthorizeDevice: state.unauthorizeDevice,
    unlockOwnerMode: state.unlockOwnerMode,
    lockToTerminalMode: state.lockToTerminalMode,
  }),
}));

vi.mock('../services/auth', () => ({
  signOut: vi.fn(),
}));

vi.mock('../services/localCashiers', () => ({
  getLocalCashiers: vi.fn(async () => state.cashiers),
  subscribeLocalCashiers: vi.fn((businessId, cb) => {
    cb(state.cashiers);
    return () => {};
  }),
  authenticateLocalCashierById: vi.fn(),
  recordLocalCashierLogin: vi.fn(async () => null),
  verifyLocalSecret: vi.fn(async () => false),
}));

vi.mock('../services/cashRegister', () => ({
  getCashSessions: vi.fn(async () => state.sessions),
  subscribeCashSessions: vi.fn((businessId, cb) => {
    cb(state.sessions);
    return () => {};
  }),
  openCashSession: vi.fn(async (businessId, userId, userName, data) => ({
    id: 'cs-auto-200',
    branch_id: data.branchId,
    local_cashier_id: data.localCashierId,
    cashier_name: data.cashierName,
    opening_cash: data.openingCash,
    status: 'open',
    opened_at: '2026-12-01T14:00:00.000Z',
    check_in_at: data.checkInAt,
  })),
}));

vi.mock('../services/businessSettings', () => ({
  revokeAuthorizedTerminalDevice: vi.fn(async () => []),
}));

const { default: Terminal } = await import('./Terminal');

function renderTerminal() {
  return render(
    <MemoryRouter initialEntries={['/terminal']}>
      <Routes>
        <Route path="/" element={<div>Panel Dueño Home</div>} />
        <Route path="/equipo" element={<div>Panel Equipo</div>} />
        <Route path="/terminal" element={<Terminal />} />
        <Route path="/ventas" element={<div>POS Ventas Directo</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('Terminal (Paso 2: Acceso de Cajeros)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.sessions = [];
    state.authorized = true;
    state.accountRole = 'owner';
    state.isLocalCashier = false;
    state.settings = {};
    vi.mocked(getCashSessions).mockImplementation(async () => state.sessions);
    vi.mocked(subscribeLocalCashiers).mockImplementation((businessId, cb) => {
      cb(state.cashiers);
      return () => {};
    });
  });

  it('muestra la lista de perfiles, permite alternar ojo de contraseña y volver a la lista', () => {
    renderTerminal();

    expect(screen.getByText('Negocio: La Esquina (Autorizado)')).toBeTruthy();
    expect(screen.getByText('Acceso de Cajeros')).toBeTruthy();
    expect(screen.getByText('Carlos (Cajero Principal)')).toBeTruthy();
    expect(screen.getByText('María (Turno Tarde)')).toBeTruthy();
    expect(screen.getByText('Hola, Carlos, ingresa tu contraseña para acceder:')).toBeTruthy();

    fireEvent.click(screen.getByText('María (Turno Tarde)'));
    expect(screen.getByText('Hola, María, ingresa tu contraseña para acceder:')).toBeTruthy();

    const input = screen.getByPlaceholderText('Contraseña');
    expect(input.type).toBe('password');
    expect(input.getAttribute('autocomplete')).toBe('one-time-code');
    expect(input.getAttribute('data-lpignore')).toBe('true');
    fireEvent.click(screen.getByLabelText('Mostrar contraseña'));
    expect(input.type).toBe('text');

    fireEvent.click(screen.getByText('¿No eres tú? Volver a la lista'));
    expect(screen.getByText('Selecciona tu perfil de cajero')).toBeTruthy();
  });

  it('al ingresar abre caja automáticamente con 200 Bs constantes y redirige directo a /ventas', async () => {
    vi.mocked(authenticateLocalCashierById).mockResolvedValueOnce(state.cashiers[0]);
    renderTerminal();

    fireEvent.change(screen.getByPlaceholderText('Contraseña'), { target: { value: '1234' } });
    fireEvent.click(screen.getByText('Ingresar al sistema'));

    await waitFor(() => {
      expect(screen.getByText('POS Ventas Directo')).toBeTruthy();
    });

    expect(authenticateLocalCashierById).toHaveBeenCalledWith('b1', 'c-1', '1234');
    expect(recordLocalCashierLogin).toHaveBeenCalledWith('b1', 'c-1');
    expect(openCashSession).toHaveBeenCalledWith(
      'b1',
      'owner-1',
      'Dueño',
      expect.objectContaining({
        branchId: 'br-1',
        localCashierId: 'c-1',
        cashierName: 'Carlos',
        openingCash: DEFAULT_TERMINAL_OPENING_CASH,
      })
    );
    expect(DEFAULT_TERMINAL_OPENING_CASH).toBe(200);
    expect(state.activateTerminalSession).toHaveBeenCalledWith(
      expect.objectContaining({
        businessId: 'b1',
        cashierId: 'c-1',
        cashierName: 'Carlos',
        openingCash: 200,
        cashSessionId: 'cs-auto-200',
      })
    );
  });

  it('impide el ingreso si otro cajero aún tiene la caja abierta', async () => {
    state.sessions = [{ id: 'cs-other', branch_id: 'br-1', status: 'open', local_cashier_id: 'c-2', cashier_name: 'María' }];
    vi.mocked(authenticateLocalCashierById).mockResolvedValueOnce(state.cashiers[0]);

    renderTerminal();
    fireEvent.change(screen.getByPlaceholderText('Contraseña'), { target: { value: '1234' } });
    fireEvent.click(screen.getByText('Ingresar al sistema'));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('María');
    });
    expect(openCashSession).not.toHaveBeenCalled();
    expect(state.activateTerminalSession).not.toHaveBeenCalled();
  });

  it('permite entrar al perfil de dueño con acceso completo aunque otro cajero tenga caja abierta', async () => {
    const ownerProfile = {
      id: 'c-owner',
      businessId: 'b1',
      displayName: 'Vania',
      roleLabel: 'Dueño',
      username: 'vania',
      active: true,
      isOwner: true,
      branchIds: null,
    };
    const prevCashiers = state.cashiers;
    state.cashiers = [ownerProfile, ...prevCashiers];
    state.sessions = [{ id: 'cs-other', branch_id: 'br-1', status: 'open', local_cashier_id: 'c-2', cashier_name: 'Adriana' }];
    vi.mocked(authenticateLocalCashierById).mockResolvedValueOnce(ownerProfile);

    try {
      renderTerminal();
      expect(screen.queryByText(/Caja abierta por Adriana/i)).toBeNull();
      expect(screen.getByText(/Acceso completo de dueño/i)).toBeTruthy();

      fireEvent.change(screen.getByPlaceholderText('Contraseña'), { target: { value: '1234' } });
      fireEvent.click(screen.getByText('Ingresar al sistema'));

      await waitFor(() => {
        expect(screen.getByText('Panel Dueño Home')).toBeTruthy();
      });
      expect(state.unlockOwnerMode).toHaveBeenCalledWith('b1');
      expect(openCashSession).not.toHaveBeenCalled();
      expect(state.activateTerminalSession).not.toHaveBeenCalled();
    } finally {
      state.cashiers = prevCashiers;
    }
  });

  it('en PC autorizada obliga contraseña al dueño (y acepta la maestra 7266005800) sin mostrar Desautorizar PC al cajero', async () => {
    renderTerminal();
    expect(screen.queryByRole('button', { name: 'Desautorizar PC' })).toBeNull();
    fireEvent.click(screen.getByText('Entrar como dueño'));

    const dialog = screen.getByRole('dialog', { name: 'Contraseña de dueño' });
    const input = within(dialog).getByPlaceholderText('Contraseña de dueño');
    expect(input.type).toBe('password');
    fireEvent.click(within(dialog).getByLabelText('Mostrar contraseña'));
    expect(input.type).toBe('text');
    fireEvent.click(within(dialog).getByLabelText('Ocultar contraseña'));
    expect(input.type).toBe('password');
    expect(input.getAttribute('autocomplete')).toBe('one-time-code');
    expect(input.getAttribute('data-lpignore')).toBe('true');
    fireEvent.change(input, { target: { value: 'mala' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Entrar como dueño' }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Contraseña incorrecta');
    });

    fireEvent.change(input, { target: { value: '7266005800' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Entrar como dueño' }));

    await waitFor(() => {
      expect(screen.getByText('Panel Dueño Home')).toBeTruthy();
    });
    expect(state.unlockOwnerMode).toHaveBeenCalledWith('b1');
    expect(state.unauthorizeDevice).not.toHaveBeenCalled();
  });

  it('oculta el acceso de dueño y desautorización si la cuenta no es dueño', () => {
    state.accountRole = 'cashier';
    renderTerminal();
    expect(screen.queryByText('Entrar como dueño')).toBeNull();
    expect(screen.queryByText('Entrar con contraseña')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Desautorizar PC' })).toBeNull();
  });

  it('si la PC no está autorizada permite volver a Equipo sin contraseña', () => {
    state.authorized = false;
    state.settings = { sector_config: { authorizedTerminals: [{ deviceId: 'otra-pc', revokedAt: null }] } };
    renderTerminal();
    expect(screen.queryByText('Entrar con contraseña')).toBeNull();
    fireEvent.click(screen.getByText('Volver a Equipo'));
    expect(screen.getByText('Panel Equipo')).toBeTruthy();
  });

  it('reconoce la PC del negocio por deviceId registrado aunque no esté marcado localmente y muestra tarjeta de Dueño', async () => {
    state.authorized = false;
    const thisDeviceId = getOrCreateTerminalDeviceId();
    state.settings = {
      sector_config: {
        authorizedTerminals: [{ deviceId: thisDeviceId, authorizedAt: '2026-12-02T00:00:00Z', revokedAt: null }],
      },
    };
    renderTerminal();

    expect(screen.getByText('Negocio: La Esquina (Autorizado)')).toBeTruthy();
    fireEvent.click(screen.getByText('Panel del dueño'));

    const dialog = screen.getByRole('dialog', { name: 'Contraseña de dueño' });
    fireEvent.change(within(dialog).getByPlaceholderText('Contraseña de dueño'), { target: { value: '7266005800' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Entrar como dueño' }));

    await waitFor(() => {
      expect(screen.getByText('Panel Dueño Home')).toBeTruthy();
    });
    expect(state.unlockOwnerMode).toHaveBeenCalledWith('b1');
  });
});
