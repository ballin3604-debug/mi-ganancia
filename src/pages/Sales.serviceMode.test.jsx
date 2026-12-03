import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({
  registerSale: vi.fn(async () => 'sale-test-1'),
  saveCartDraft: vi.fn(async () => {}),
  clearCartDraft: vi.fn(async () => {}),
  getCartDraft: vi.fn(async () => null),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    businessId: 'biz-rest-1',
    user: { uid: 'cashier-1', displayName: 'Ana' },
    sellerName: 'Ana',
    role: 'cashier',
    hasPermission: () => false,
    isLocalCashier: true,
  }),
}));

vi.mock('../context/BusinessContext', () => ({
  useBusiness: () => ({
    business: { id: 'biz-rest-1', name: 'FOO BAR' },
    settings: { businessName: 'FOO BAR' },
    sectorConfig: {
      unitLabels: ['Plato', 'Unidad'],
      features: { dishes: true, stock: true, scanner: false, receivables: false },
    },
    tipoNegocio: 'restaurante',
  }),
}));

vi.mock('../context/BranchContext', () => ({
  useBranches: () => ({
    branches: [{ id: 'br-1', name: 'Casa matriz', type: 'sucursal', isMain: true }],
    activeBranchId: 'br-1',
    activeBranch: { id: 'br-1', name: 'Casa matriz', type: 'sucursal', isMain: true },
    selectBranch: vi.fn(),
  }),
}));

vi.mock('../hooks/useBranchStocks', () => ({
  useBranchStocks: () => [],
}));

vi.mock('../services/products', () => ({
  getProducts: vi.fn(async () => [
    {
      id: 'prod-alitas',
      business_id: 'biz-rest-1',
      name: 'ALITAS CRSPY',
      category: 'Platos',
      isDish: true,
      price: 37,
      stock: 20,
      unitLabel: '8 PIEZAS',
      isAvailable: true,
    },
  ]),
  subscribeToProducts: vi.fn(() => () => {}),
}));

vi.mock('../services/sales', () => ({
  registerSale: mocks.registerSale,
  subscribeToSales: vi.fn((_, cb) => { cb([]); return () => {}; }),
  subscribeToSaleItems: vi.fn((_, cb) => { cb([]); return () => {}; }),
  subscribeToSaleChanges: vi.fn((_, cb) => { cb([]); return () => {}; }),
  getSaleItems: vi.fn(async () => []),
  getSaleNumber: vi.fn(async () => 1),
  updateSale: vi.fn(),
  cancelSale: vi.fn(),
  updateSalePaymentMethod: vi.fn(),
}));

vi.mock('../services/customers', () => ({
  getCustomers: vi.fn(async () => []),
  addCustomer: vi.fn(),
}));

vi.mock('../services/categories', () => ({
  subscribeToCategories: vi.fn((_, cb) => { cb(['Platos']); return () => {}; }),
}));

vi.mock('../services/cartDraft', () => ({
  getCartDraft: mocks.getCartDraft,
  saveCartDraft: mocks.saveCartDraft,
  clearCartDraft: mocks.clearCartDraft,
}));

vi.mock('../services/printAgent', () => ({
  getPrintAgentConfig: () => ({ enabled: false }),
  printSaleTickets: vi.fn(),
}));

const { default: Sales } = await import('./Sales');

describe('Sales carrito Mesa y Para llevar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: true,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
  });

  it('muestra Mesa y Para llevar en el carrito, exige seleccionarlo y lo envía en la venta', async () => {
    render(
      <MemoryRouter>
        <Sales />
      </MemoryRouter>
    );

    const [productButton] = await screen.findAllByText('ALITAS CRSPY');
    fireEvent.click(productButton);

    expect(screen.getByText('Tipo de pedido')).toBeInTheDocument();
    const mesaRadio = screen.getByRole('radio', { name: 'Mesa' });
    const llevarRadio = screen.getByRole('radio', { name: 'Para llevar' });
    expect(mesaRadio).toBeInTheDocument();
    expect(llevarRadio).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cobrar' }));
    expect(await screen.findByText('Elige tipo de pedido')).toBeInTheDocument();
    expect(mocks.registerSale).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Entendido' }));
    fireEvent.click(llevarRadio);
    expect(llevarRadio).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Efectivo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cobrar' }));

    await waitFor(() => {
      expect(mocks.registerSale).toHaveBeenCalledTimes(1);
    });
    expect(mocks.registerSale.mock.calls[0][3]).toBe('Para llevar');

    const modal = await screen.findByRole('dialog');
    expect(within(modal).getByText('Consumo:')).toBeInTheDocument();
    expect(within(modal).getByText('Para llevar')).toBeInTheDocument();
  });
});
