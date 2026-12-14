import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { updateBusinessSectorConfig } from '../services/businessSettings';
import { createLocalCashier } from '../services/localCashiers';

const state = vi.hoisted(() => ({
  sectorConfig: {},
  authorized: false,
  accountRole: 'owner',
  isLocalCashier: false,
  unauthorizeDevice: vi.fn(),
  authorizeDevice: vi.fn(),
  refreshSettings: vi.fn((next) => {
    state.sectorConfig = next?.sector_config || next?.sectorConfig || state.sectorConfig;
  }),
  localCashiers: [
    { id: 'lc-1', displayName: 'Carlos', roleLabel: 'Cajero Principal', username: 'carlos', active: true },
  ],
  members: [
    { id: 'u-owner', businessId: 'b1', displayName: 'Dueño', email: 'dueno@test.com', role: 'owner', status: 'active' },
    { id: 'u-mob', businessId: 'b1', displayName: 'María Móvil', email: 'maria@gmail.com', role: 'cashier', status: 'active' },
  ],
  invites: [
    { code: 'INV999', email: 'pedro@gmail.com', role: 'cashier', expiresAt: '2026-12-10T00:00:00.000Z' },
  ],
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    businessId: 'b1',
    user: { uid: 'u-owner' },
    sellerName: 'Dueño',
    accountRole: state.accountRole,
    role: state.accountRole,
    isLocalCashier: state.isLocalCashier,
    updateOwnRole: vi.fn(),
  }),
}));

vi.mock('../context/BusinessContext', () => ({
  useBusiness: () => ({
    business: { id: 'b1', name: 'Mi Negocio', join_code: 'TIE123' },
    settings: { sector_config: state.sectorConfig, sectorConfig: state.sectorConfig },
    refreshSettings: state.refreshSettings,
    refreshBusiness: vi.fn(),
  }),
}));

vi.mock('../context/BranchContext', () => ({
  useBranches: () => ({
    branches: [{ id: 'br-1', name: 'Sucursal 1', isMain: true }],
    activeBranch: { id: 'br-1', name: 'Sucursal 1', isMain: true },
    activeBranchId: 'br-1',
    selectBranch: vi.fn(),
  }),
}));

vi.mock('../context/TerminalContext', () => ({
  useTerminal: () => ({
    isDeviceAuthorizedFor: () => state.authorized,
    authorizeDevice: state.authorizeDevice,
    unauthorizeDevice: state.unauthorizeDevice,
  }),
}));

vi.mock('../hooks/usePlan', () => ({
  usePlan: () => ({ planId: 'pro', plan: { name: 'Pro', maxUsers: 5 } }),
}));

vi.mock('../services/localCashiers', () => ({
  getLocalCashiers: vi.fn(async () => state.localCashiers),
  subscribeLocalCashiers: vi.fn((_, cb) => {
    cb(state.localCashiers);
    return () => {};
  }),
  createLocalCashier: vi.fn(),
  updateLocalCashier: vi.fn(),
  setLocalCashierActive: vi.fn(),
  hashLocalSecret: vi.fn(),
}));

vi.mock('../services/cashier', () => ({
  MEMBER_PERMISSIONS: [{ id: 'cobrar', name: 'Cobrar', description: '', locked: true }],
  DEFAULT_CASHIER_PERMISSIONS: ['cobrar'],
  maxMembersForPlan: () => 5,
  getBusinessMembers: vi.fn(async () => state.members),
  listInvites: vi.fn(async () => state.invites),
  regenerateJoinCode: vi.fn(async () => 'NEW999'),
  regenerateOwnerCode: vi.fn(async () => 'OWN999'),
  createOwnerCode: vi.fn(async () => 'OWN999'),
  updateMemberRole: vi.fn(),
  createInviteCode: vi.fn(),
  revokeInvite: vi.fn(),
  setMemberStatus: vi.fn(),
  removeMember: vi.fn(),
  updateMemberPermissions: vi.fn(),
  updateMemberBranches: vi.fn(),
  updateMemberName: vi.fn(),
  updateMemberShift: vi.fn(),
  clearMemberShift: vi.fn(),
}));

vi.mock('../services/businessSettings', () => ({
  registerAuthorizedTerminalDevice: vi.fn(async () => []),
  revokeAuthorizedTerminalDevice: vi.fn(async () => []),
  updateBusinessSectorConfig: vi.fn(async (_, updater) => {
    const next = typeof updater === 'function' ? updater(state.sectorConfig) : { ...state.sectorConfig, ...updater };
    state.sectorConfig = next;
    return next;
  }),
}));

vi.mock('../services/cashRegister', () => ({
  getCashSessions: vi.fn(async () => []),
  subscribeCashSessions: vi.fn((_, cb) => {
    cb([]);
    return () => {};
  }),
  openCashSession: vi.fn(),
}));

const { default: Team } = await import('./Team');

function renderTeam(route = '/equipo') {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <Team />
    </MemoryRouter>
  );
}

describe('Team (Cajeros solo PC y Cajeros en Móvil Google)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.sectorConfig = {};
    state.authorized = false;
    state.accountRole = 'owner';
    state.isLocalCashier = false;
  });

  it('mantiene cajeros solo PC y permite alternar a cajeros por móvil Google para controlar cuándo entran', async () => {
    renderTeam();

    await waitFor(() => {
      expect(screen.getByText('Carlos (Cajero Principal)')).toBeTruthy();
    });
    expect(screen.getByText('Autorizar PC y abrir Acceso de Cajeros')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /Cajeros en Móvil \(Google\)/i }));

    expect(screen.getByText('¿Cuándo pueden entrar tus cajeros desde su móvil?')).toBeTruthy();
    expect(screen.getByText('María Móvil')).toBeTruthy();
    expect(screen.getByText('Turno ilimitado')).toBeTruthy();
    expect(screen.getByText('Todos los días · 24/7')).toBeTruthy();
    expect(screen.queryByText('Horario no asignado')).toBeNull();
    expect(screen.getByText('pedro@gmail.com')).toBeTruthy();
    expect(screen.getByText('TIE123')).toBeTruthy();

    fireEvent.click(screen.getByText('Solo en su turno'));

    await waitFor(() => {
      expect(updateBusinessSectorConfig).toHaveBeenCalledTimes(1);
    });
    expect(state.sectorConfig.mobileCashierAccess).toBe('shift_only');
  });

  it('permite crear el perfil del dueño desde Cajeros locales', async () => {
    renderTeam();

    await waitFor(() => {
      expect(screen.getByText('Carlos (Cajero Principal)')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Crear perfil del dueño' }));

    const title = screen.getByText('Nuevo perfil del dueño');
    const section = title.closest('section');
    expect(section).toBeTruthy();
    expect(within(section).getByText('Este perfil aparecerá en el Acceso de Cajeros para entrar al panel completo como dueño (productos, inventario, reportes y ventas) sin interrumpir la caja abierta.')).toBeTruthy();

    fireEvent.change(within(section).getByDisplayValue('Dueño'), { target: { value: 'Germán Yuco' } });
    fireEvent.change(section.querySelector('input[type="password"]'), { target: { value: '1234' } });
    fireEvent.click(within(section).getByRole('button', { name: 'Guardar perfil del dueño' }));

    await waitFor(() => {
      expect(createLocalCashier).toHaveBeenCalledWith(
        'b1',
        expect.objectContaining({
          displayName: 'Germán Yuco',
          username: 'dueno',
          roleLabel: 'Dueño',
          isOwner: true,
          password: '1234',
        }),
        'u-owner'
      );
    });
  });

  it('solo el dueño puede desautorizar PC desde Equipo confirmando su contraseña (sin recordar contraseñas)', async () => {
    state.authorized = true;
    renderTeam();

    fireEvent.click(screen.getByRole('button', { name: 'Quitar autorización de esta PC' }));
    const dialog = screen.getByRole('dialog', { name: 'Desautorizar esta PC' });
    const input = within(dialog).getByPlaceholderText('Contraseña de dueño');
    expect(input.getAttribute('autocomplete')).toBe('one-time-code');
    expect(input.getAttribute('data-lpignore')).toBe('true');

    fireEvent.change(input, { target: { value: '7266005800' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Desautorizar PC' }));

    await waitFor(() => {
      expect(state.unauthorizeDevice).toHaveBeenCalledTimes(1);
    });
  });

  it('impide desautorizar PC si la cuenta es de cajero', () => {
    state.authorized = true;
    state.accountRole = 'cashier';
    renderTeam();

    expect(screen.queryByRole('button', { name: 'Quitar autorización de esta PC' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Autorizar PC y abrir Acceso de Cajeros' })).toBeNull();
  });

  it('permite mostrar y ocultar contraseñas con el ojito en dueño y nuevo cajero', () => {
    renderTeam();

    const ownerInput = screen.getByPlaceholderText('Crea tu contraseña (4+ caracteres)');
    const cashierInput = screen.getByPlaceholderText('Mínimo 4 caracteres');
    expect(ownerInput.type).toBe('password');
    expect(cashierInput.type).toBe('password');

    const toggles = screen.getAllByRole('button', { name: 'Mostrar contraseña' });
    expect(toggles.length).toBeGreaterThanOrEqual(2);

    fireEvent.click(toggles[0]);
    expect(ownerInput.type).toBe('text');
    expect(cashierInput.type).toBe('password');

    fireEvent.click(toggles[1]);
    expect(cashierInput.type).toBe('text');
  });
});
