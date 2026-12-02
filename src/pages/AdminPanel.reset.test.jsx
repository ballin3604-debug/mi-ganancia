import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const state = vi.hoisted(() => ({
  businesses: [
    { id: 'biz-a', name: 'Licorería Central', status: 'active', owner_id: 'owner-1', isOwnerBusiness: true },
  ],
  resetBusinessOperations: vi.fn(async () => ({ ok: true, joinCode: 'ZZ99AA', operationsResetAt: '1796242000000' })),
}));

vi.mock('../services/admin', () => ({
  getAllRequests: vi.fn(async () => []),
  getAllBusinesses: vi.fn(async () => state.businesses),
  approveRequest: vi.fn(),
  rejectRequest: vi.fn(),
  suspendBusiness: vi.fn(),
  reactivateBusiness: vi.fn(),
  deleteBusiness: vi.fn(),
  resetBusinessOperations: state.resetBusinessOperations,
  getBusinessPlans: vi.fn(async () => ({ 'biz-a': 'pro' })),
  setBusinessPlan: vi.fn(),
  findDuplicateBusinessIds: vi.fn(() => new Set()),
}));

vi.mock('../services/auth', () => ({
  signOut: vi.fn(),
}));

vi.mock('../services/masterProducts', () => ({
  getMasterProducts: vi.fn(async () => []),
  addMasterProduct: vi.fn(),
  deleteMasterProduct: vi.fn(),
  importCatalogToBusiness: vi.fn(),
  masterImagePath: vi.fn(() => 'path'),
}));

vi.mock('../hooks/useImageUpload', () => ({
  useImageUpload: () => ({ uploadProductImage: vi.fn() }),
}));

vi.mock('../components/admin/PaymentsTab', () => ({ default: () => <div>Pagos</div> }));
vi.mock('../components/admin/HealthTab', () => ({ default: () => <div>Salud</div> }));

const { default: AdminPanel } = await import('./AdminPanel');

describe('AdminPanel - Reiniciar negocio sin borrar inventario', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.alert = vi.fn();
  });

  it('permite confirmar con nombre del negocio o clave maestra y llama resetBusinessOperations', async () => {
    render(
      <MemoryRouter>
        <AdminPanel />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Negocios \(1\)/)).toBeTruthy();
    });

    fireEvent.click(screen.getByText(/Negocios \(1\)/));
    fireEvent.click(screen.getByRole('button', { name: 'Reiniciar todo (menos inventario)' }));

    const dialog = screen.getByRole('dialog', { name: 'Reiniciar negocio sin borrar inventario' });
    const confirmBtn = within(dialog).getByRole('button', { name: 'Sí, reiniciar' });
    expect(confirmBtn.disabled).toBe(true);

    const input = within(dialog).getByPlaceholderText('Licorería Central');
    fireEvent.change(input, { target: { value: '7266005800' } });
    expect(confirmBtn.disabled).toBe(false);

    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(state.resetBusinessOperations).toHaveBeenCalledWith('biz-a');
    });
    expect(window.alert).toHaveBeenCalledWith(expect.stringContaining('ZZ99AA'));
  });
});
