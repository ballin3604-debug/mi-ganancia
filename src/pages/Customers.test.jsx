import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';

const state = vi.hoisted(() => ({
  sectorConfig: {
    features: { dishes: true, customers: true, wholesale: false, receivables: false },
  },
  tipoNegocio: 'restaurante',
  customers: [],
  sales: [],
  saleItems: [],
  addCustomer: vi.fn(async (_bizId, data) => ({ id: 'cust-new', ...data })),
  printSaleProforma: vi.fn(),
  printReceipt: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ businessId: 'biz-1' }),
}));

vi.mock('../context/BusinessContext', () => ({
  useBusiness: () => ({
    business: { id: 'biz-1', name: 'Mi Negocio' },
    settings: {},
    sectorConfig: state.sectorConfig,
    tipoNegocio: state.tipoNegocio,
  }),
}));

vi.mock('../services/customers', () => ({
  getCustomers: vi.fn(async () => state.customers),
  subscribeToCustomers: vi.fn((_, cb) => {
    cb(state.customers);
    return () => {};
  }),
  addCustomer: state.addCustomer,
  updateCustomer: vi.fn(),
  deleteCustomer: vi.fn(),
}));

vi.mock('../services/debts', () => ({
  getDebts: vi.fn(async () => []),
}));

vi.mock('../services/sales', () => ({
  subscribeToSales: vi.fn((_, cb) => {
    cb(state.sales);
    return () => {};
  }),
  subscribeToSaleItems: vi.fn((_, cb) => {
    cb(state.saleItems);
    return () => {};
  }),
  isSaleCancelled: (s) => s?.status === 'cancelled',
}));

vi.mock('../components/SaleProformaPrint', () => ({
  printSaleProforma: state.printSaleProforma,
}));

vi.mock('../components/Receipt', () => ({
  printReceipt: state.printReceipt,
}));

const { default: Customers } = await import('./Customers');

describe('Módulo de Clientes (Restaurante / Minorista vs Agencia / Mayorista)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('en Restaurante registra nombre, apellido, teléfono, carnet y cumpleaños y muestra tabla de Pedidos por Ticket', async () => {
    state.tipoNegocio = 'restaurante';
    state.sectorConfig = {
      features: { dishes: true, customers: true, wholesale: false, receivables: false },
    };
    state.customers = [
      {
        id: 'c1',
        name: 'Mayorly Orosco',
        first_name: 'Mayorly',
        last_name: 'Orosco',
        phone: '77712345',
        nit: '7844640',
        birthday: '1999-05-14',
      },
    ];
    state.sales = [
      {
        id: 's1',
        clientName: 'Mesa · Patio Bar — Mayorly Orosco',
        clientNit: '7844640',
        paymentMethod: 'cash',
        total: 45,
        status: 'completed',
        created_at: new Date().toISOString(),
      },
    ];
    state.saleItems = [
      { saleId: 's1', productName: 'Lomazo Doble', quantity: 1, price: 45, subtotal: 45 },
    ];

    render(
      <MemoryRouter initialEntries={['/clientes']}>
        <Customers />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Mayorly Orosco')).toBeInTheDocument();
    });
    expect(screen.getByText(/14 de may/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Nuevo cliente/i }));
    expect(screen.getByPlaceholderText('Ej. Juan')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Ej. Pérez')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Ej. 77712345')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Ej. 4938201')).toBeInTheDocument();
    expect(screen.getByText('Cumpleaños')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    fireEvent.click(screen.getByRole('tab', { name: /Pedidos por Ticket/i }));
    expect(screen.getByText('#0001')).toBeInTheDocument();
    expect(screen.getByText(/Lomazo Doble/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Recibo/i }));
    expect(state.printReceipt).toHaveBeenCalledTimes(1);
  });

  it('en Agencia muestra Proformas por Paquetes con cliente comprador y botón Imprimir Proforma', async () => {
    state.tipoNegocio = 'agencia_licoreria';
    state.sectorConfig = {
      features: { dishes: false, customers: true, wholesale: true, receivables: true },
    };
    state.customers = [
      {
        id: 'c2',
        name: 'Roberto Suárez',
        first_name: 'Roberto',
        last_name: 'Suárez',
        company_name: 'Licorería Central',
        client_type: 'mayorista',
        phone: '70099887',
        nit: '5829104',
      },
    ];
    state.sales = [
      {
        id: 's2',
        customerId: 'c2',
        clientName: 'Roberto Suárez',
        clientNit: '5829104',
        documentType: 'proforma',
        proformaNumber: 'PF-0001',
        paymentMethod: 'cash',
        total: 750,
        status: 'completed',
        created_at: new Date().toISOString(),
      },
    ];
    state.saleItems = [
      {
        saleId: 's2',
        productName: 'Paceña 620ml',
        presentation: 'Caja Fría',
        presentationFactor: 12,
        quantity: 5,
        price: 150,
        subtotal: 750,
      },
    ];

    render(
      <MemoryRouter initialEntries={['/clientes']}>
        <Customers />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('PF-0001')).toBeInTheDocument();
    });
    expect(screen.getByText('Roberto Suárez')).toBeInTheDocument();
    expect(screen.getByText(/5 Caja Fría x12 · Paceña 620ml/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Imprimir Proforma/i }));
    expect(state.printSaleProforma).toHaveBeenCalledTimes(1);
  });
});
