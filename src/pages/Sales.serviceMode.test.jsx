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
    role: mocks.role || 'cashier',
    hasPermission: () => mocks.role === 'owner',
    isLocalCashier: mocks.role !== 'owner',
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
  subscribeToSales: vi.fn((_, cb) => { cb(mocks.sales || []); return () => {}; }),
  subscribeToSaleItems: vi.fn((_, cb) => { cb(mocks.saleItems || []); return () => {}; }),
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
    mocks.role = 'cashier';
    mocks.sales = [];
    mocks.saleItems = [];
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

    expect(screen.getByRole('radiogroup', { name: 'Tipo de pedido' })).toBeInTheDocument();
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

  it('al elegir Mesa exige seleccionar Sala Comedor o Patio Bar y guarda la zona', async () => {
    render(
      <MemoryRouter>
        <Sales />
      </MemoryRouter>
    );

    const [productButton] = await screen.findAllByText('ALITAS CRSPY');
    fireEvent.click(productButton);

    expect(screen.queryByRole('radiogroup', { name: 'Zona de mesa' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: 'Mesa' }));
    expect(screen.getByRole('radiogroup', { name: 'Zona de mesa' })).toBeInTheDocument();
    const comedor = screen.getByRole('radio', { name: 'Sala Comedor' });
    const patio = screen.getByRole('radio', { name: 'Patio Bar' });

    fireEvent.click(screen.getByRole('button', { name: 'Efectivo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cobrar' }));
    expect(await screen.findByText('Elige la zona de mesa')).toBeInTheDocument();
    expect(mocks.registerSale).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Entendido' }));
    fireEvent.click(patio);
    expect(patio).toHaveAttribute('aria-checked', 'true');
    expect(comedor).toHaveAttribute('aria-checked', 'false');

    fireEvent.change(screen.getByLabelText('Nombre del cliente'), { target: { value: 'Carlos Mendoza' } });
    fireEvent.change(screen.getByLabelText('NIT o CI'), { target: { value: '7894561' } });

    fireEvent.click(screen.getByRole('button', { name: 'Cobrar' }));
    await waitFor(() => {
      expect(mocks.registerSale).toHaveBeenCalledTimes(1);
    });
    expect(mocks.registerSale.mock.calls[0][3]).toBe('Mesa · Patio Bar — Carlos Mendoza');
    expect(mocks.registerSale.mock.calls[0][4]).toBe('7894561');

    const modal = await screen.findByRole('dialog');
    expect(within(modal).getByText('Consumo:')).toBeInTheDocument();
    expect(within(modal).getByText('Mesa · Patio Bar')).toBeInTheDocument();
    expect(within(modal).getByText('Carlos Mendoza')).toBeInTheDocument();
    expect(within(modal).getByText('7894561')).toBeInTheDocument();
  });

  it('muestra y filtra Mesa · Sala Comedor, Mesa · Patio Bar y Para llevar en el Reporte de Ventas', async () => {
    mocks.role = 'owner';
    const nowIso = new Date().toISOString();
    mocks.sales = [
      {
        id: 's-comedor',
        total: 37,
        paymentMethod: 'cash',
        clientName: 'Mesa · Sala Comedor',
        seller_name: 'Ana',
        status: 'completed',
        created_at: nowIso,
        createdAt: { toDate: () => new Date(nowIso) },
      },
      {
        id: 's-patio',
        total: 45,
        paymentMethod: 'cash',
        clientName: 'Mesa · Patio Bar',
        seller_name: 'Ana',
        status: 'completed',
        created_at: nowIso,
        createdAt: { toDate: () => new Date(nowIso) },
      },
      {
        id: 's-llevar',
        total: 40,
        paymentMethod: 'qr',
        clientName: 'Para llevar',
        seller_name: 'Ana',
        status: 'completed',
        created_at: nowIso,
        createdAt: { toDate: () => new Date(nowIso) },
      },
    ];
    mocks.saleItems = [
      { id: 'si-1', saleId: 's-comedor', sale_id: 's-comedor', productId: 'prod-alitas', productName: 'ALITAS CRSPY', category: 'Platos', quantity: 1, price: 37, subtotal: 37 },
      { id: 'si-2', saleId: 's-patio', sale_id: 's-patio', productId: 'prod-alitas', productName: 'ALITAS CRSPY', category: 'Platos', quantity: 1, price: 45, subtotal: 45 },
      { id: 'si-3', saleId: 's-llevar', sale_id: 's-llevar', productId: 'prod-alitas', productName: 'ALITAS CRSPY', category: 'Platos', quantity: 1, price: 40, subtotal: 40 },
    ];

    render(
      <MemoryRouter initialEntries={['/ventas?tab=reporte']}>
        <Sales />
      </MemoryRouter>
    );

    expect(await screen.findByText('Reporte de Ventas')).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByText('Consumo')).toBeInTheDocument();
    expect(within(table).getByText('Mesa · Sala Comedor')).toBeInTheDocument();
    expect(within(table).getByText('Mesa · Patio Bar')).toBeInTheDocument();
    expect(within(table).getByText('Para llevar')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Filtrar reporte por consumo'), { target: { value: 'sala_comedor' } });
    expect(within(table).getByText('Mesa · Sala Comedor')).toBeInTheDocument();
    expect(within(table).queryByText('Mesa · Patio Bar')).not.toBeInTheDocument();
    expect(within(table).queryByText('Para llevar')).not.toBeInTheDocument();
  });

  it('permite escribir una nota adicional opcional para cocina y la guarda en la venta', async () => {
    render(
      <MemoryRouter initialEntries={['/ventas']}>
        <Sales />
      </MemoryRouter>
    );

    const [productBtn] = await screen.findAllByText('ALITAS CRSPY');
    fireEvent.click(productBtn);

    fireEvent.click(screen.getByRole('radio', { name: 'Para llevar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Efectivo' }));

    const noteInput = screen.getByLabelText('Nota adicional para cocina');
    fireEvent.change(noteInput, { target: { value: 'Sin ensalada, sin arroz' } });

    fireEvent.click(screen.getByRole('button', { name: 'Cobrar' }));

    await waitFor(() => {
      expect(mocks.registerSale).toHaveBeenCalledTimes(1);
    });
    const extraFields = mocks.registerSale.mock.calls[0][7];
    expect(extraFields.saleNotes).toBe('Sin ensalada, sin arroz');
  });
});
