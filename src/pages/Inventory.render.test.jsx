import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { addProduct, updateProduct } from '../services/products';

const state = vi.hoisted(() => ({
  tipoNegocio: 'tienda',
  products: [],
  categories: [],
  replenishments: [],
  sectorConfig: {
    defaultUnit: 'Unidad',
    unitLabels: ['Unidad', 'Paquete', 'Caja'],
    features: { dishes: false, stock: true, configurablePresentations: false },
  },
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ businessId: 'b1', user: { uid: 'u1' }, role: 'owner', hasPermission: () => true }),
}));

vi.mock('../context/BusinessContext', () => ({
  useBusiness: () => ({ sectorConfig: state.sectorConfig, tipoNegocio: state.tipoNegocio }),
}));

vi.mock('../context/BranchContext', () => ({
  useBranches: () => ({ branches: [{ id: 'br1', isMain: true }], activeBranchId: 'br1' }),
}));

vi.mock('../hooks/useBranchStocks', () => ({
  useBranchStocks: () => [],
}));

vi.mock('../hooks/useImageUpload', () => ({
  useImageUpload: () => ({ pickImage: vi.fn() }),
}));

vi.mock('../services/products', () => ({
  getProducts: async () => state.products,
  addProduct: vi.fn(),
  updateProduct: vi.fn(),
  deleteProduct: vi.fn(),
  subscribeToProducts: () => () => {},
  subscribeToReplenishments: (businessId, callback) => {
    callback(state.replenishments);
    return () => {};
  },
  updateReplenishmentExpiry: vi.fn(),
}));

vi.mock('../services/categories', () => ({
  getCategories: async () => state.categories,
  getDefaultCategories: () => [],
  subscribeToCategories: () => () => {},
  addCategory: vi.fn(),
  removeCategory: vi.fn(),
  renameCategory: vi.fn(),
}));

vi.mock('../services/branchStock', () => ({
  toStockMap: () => new Map(),
  setBranchStock: vi.fn(),
  getBranchStocks: async () => [],
}));

const { default: Inventory } = await import('./Inventory');

function dateInDays(days) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/inventario']}>
      <Inventory />
    </MemoryRouter>
  );
}

describe('Inventario', () => {
  beforeEach(() => {
    localStorage.removeItem('mg-product-form-draft');
    vi.mocked(addProduct).mockClear();
    vi.mocked(updateProduct).mockClear();
    state.products = [];
    state.categories = [];
    state.replenishments = [];
    state.tipoNegocio = 'tienda';
    state.sectorConfig = {
      defaultUnit: 'Unidad',
      unitLabels: ['Unidad', 'Paquete', 'Caja'],
      features: { dishes: false, stock: true, configurablePresentations: false },
    };
  });

  it('renderiza sin errores con stock visible', async () => {
    renderPage();
    expect((await screen.findAllByText(/Inventario/i)).length).toBeGreaterThan(0);
    expect(screen.getByText('Por reponer')).toBeTruthy();
  });

  it('oculta el filtro de stock cuando el dueño lo desactiva', async () => {
    state.sectorConfig = {
      defaultUnit: 'Unidad',
      unitLabels: ['Unidad', 'Paquete', 'Caja'],
      features: { dishes: false, stock: false, configurablePresentations: false },
    };
    renderPage();
    expect((await screen.findAllByText(/Inventario/i)).length).toBeGreaterThan(0);
    expect(screen.queryByText('Por reponer')).toBeNull();
  });

  it('restaurante: guarda el primer producto suelto del catálogo', async () => {
    state.tipoNegocio = 'restaurante';
    state.sectorConfig = {
      defaultUnit: 'Plato',
      unitLabels: ['Plato', 'Porción', 'Unidad'],
      features: { dishes: true, stock: true, configurablePresentations: false },
    };

    renderPage();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Nuevo Producto' }))[0]);

    fireEvent.change(screen.getByPlaceholderText('Ej: Coca-Cola 2L'), { target: { value: 'Jugo natural' } });
    fireEvent.change(screen.getByText('Precio Venta (Bs) *').parentElement.querySelector('input'), { target: { value: '12' } });
    fireEvent.change(screen.getByText('¿Cuántas unidades tienes? *').parentElement.querySelector('input'), { target: { value: '6' } });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar producto' }));
    await waitFor(() => expect(addProduct).toHaveBeenCalled());
    expect(addProduct).toHaveBeenCalledWith('b1', expect.objectContaining({
      name: 'Jugo natural',
      price: 12,
      stock: 6,
      unitLabel: 'Unidad',
    }));
  });

  it('restaurante: guarda la categoría real cuando "Otros" no está en la lista', async () => {
    state.tipoNegocio = 'restaurante';
    state.sectorConfig = {
      defaultUnit: 'Plato',
      unitLabels: ['Plato', 'Porción', 'Unidad'],
      features: { dishes: true, stock: true, configurablePresentations: false },
    };
    state.categories = ['Bebidas', 'DRINKS'];
    state.products = [{
      id: 'p-existente',
      name: 'Producto existente',
      category: 'Bebidas',
      price: 10,
      stock: 5,
      minStock: 1,
      brand: '',
      barcode: null,
      isDish: false,
      unit: 'Unidad',
      unitLabel: 'Unidad',
      presentations: [],
    }];

    renderPage();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Nuevo Producto' }))[0]);

    // Lo que muestra el desplegable debe ser lo que se guarda.
    expect(screen.getByDisplayValue('Bebidas')).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('Ej: Coca-Cola 2L'), { target: { value: 'Agua Vital 2L' } });
    fireEvent.change(screen.getByText('Precio Venta (Bs) *').parentElement.querySelector('input'), { target: { value: '10' } });
    fireEvent.change(screen.getByText('Stock Actual *').parentElement.querySelector('input'), { target: { value: '8' } });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar producto' }));
    await waitFor(() => expect(addProduct).toHaveBeenCalled());
    expect(addProduct).toHaveBeenCalledWith('b1', expect.objectContaining({
      name: 'Agua Vital 2L',
      category: 'Bebidas',
      stock: 8,
    }));
  });

  it('restaurante: al editar muestra la categoría guardada aunque no esté en la lista', async () => {
    state.tipoNegocio = 'restaurante';
    state.sectorConfig = {
      defaultUnit: 'Plato',
      unitLabels: ['Plato', 'Porción', 'Unidad'],
      features: { dishes: true, stock: true, configurablePresentations: false },
    };
    state.categories = ['Bebidas', 'DRINKS'];
    state.products = [{
      id: 'p-agua',
      name: 'Agua Vital 2L',
      category: 'Otros',
      price: 10,
      stock: 8,
      minStock: 1,
      brand: '',
      barcode: null,
      isDish: false,
      unit: 'Unidad',
      unitLabel: 'Unidad',
      presentations: [],
    }];

    renderPage();
    await waitFor(() => expect(screen.getAllByText('Agua Vital 2L').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText('Agua Vital 2L')[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar Producto' }));

    expect(screen.getByDisplayValue('Otros')).toBeTruthy();
  });

  it('restaurante: guarda un plato con precios por porción', async () => {
    state.tipoNegocio = 'restaurante';
    state.sectorConfig = {
      defaultUnit: 'Plato',
      unitLabels: ['Plato', 'Porción', 'Unidad'],
      features: { dishes: true, stock: true, configurablePresentations: false },
    };

    renderPage();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Nuevo Producto' }))[0]);
    fireEvent.click(await screen.findByRole('button', { name: /Platos/ }));
    fireEvent.change(screen.getByPlaceholderText('Ej: Milanesa napolitana'), { target: { value: 'Alitas Crispy' } });

    fireEvent.change(screen.getByLabelText('Precio de venta del plato'), { target: { value: '32' } });
    fireEvent.click(screen.getByRole('button', { name: '+ Agregar porción o tamaño' }));
    fireEvent.change(screen.getByLabelText('Nombre de la porción extra 1'), { target: { value: '8 piezas' } });
    fireEvent.change(screen.getByLabelText('Precio de la porción extra 1'), { target: { value: '37' } });
    fireEvent.change(screen.getByText('Stock actual (porciones) *').parentElement.querySelector('input'), { target: { value: '10' } });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar producto' }));
    await waitFor(() => expect(addProduct).toHaveBeenCalled());
    const saved = vi.mocked(addProduct).mock.calls[0][1];
    expect(saved).toEqual(expect.objectContaining({
      name: 'Alitas Crispy',
      isDish: true,
      price: 32,
      unitLabel: 'Plato',
      stock: 10,
    }));
    expect(saved.presentations).toHaveLength(2);
    expect(saved.presentations).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'Plato', factor: 1, price: 32, isBase: true }),
      expect.objectContaining({ name: '8 piezas', factor: 1, price: 37, isBase: false }),
    ]));
  });

  it('restaurante: guarda un plato usando solo precios de porciones', async () => {
    state.tipoNegocio = 'restaurante';
    state.sectorConfig = {
      defaultUnit: 'Plato',
      unitLabels: ['Plato', 'Porción', 'Unidad'],
      features: { dishes: true, stock: true, configurablePresentations: false },
    };

    renderPage();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Nuevo Producto' }))[0]);
    fireEvent.click(await screen.findByRole('button', { name: /Platos/ }));
    fireEvent.change(screen.getByPlaceholderText('Ej: Milanesa napolitana'), { target: { value: 'Alitas' } });

    fireEvent.click(screen.getByRole('button', { name: '+ Agregar porción o tamaño' }));
    fireEvent.change(screen.getByLabelText('Nombre de la porción extra 1'), { target: { value: '6 piezas' } });
    fireEvent.change(screen.getByLabelText('Precio de la porción extra 1'), { target: { value: '32' } });
    fireEvent.click(screen.getByRole('button', { name: '+ Agregar porción o tamaño' }));
    fireEvent.change(screen.getByLabelText('Nombre de la porción extra 2'), { target: { value: '8 piezas' } });
    fireEvent.change(screen.getByLabelText('Precio de la porción extra 2'), { target: { value: '37' } });
    fireEvent.change(screen.getByText('Stock actual (porciones) *').parentElement.querySelector('input'), { target: { value: '10' } });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar producto' }));
    await waitFor(() => expect(addProduct).toHaveBeenCalled());
    const saved = vi.mocked(addProduct).mock.calls[0][1];
    expect(saved.price).toBe(32);
    expect(saved.presentations).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: '6 piezas', factor: 1, price: 32, isBase: true }),
      expect.objectContaining({ name: '8 piezas', factor: 1, price: 37, isBase: false }),
    ]));
  });

  it('restaurante: restaura porciones extras desde borrador sin perder la primera', async () => {
    state.tipoNegocio = 'restaurante';
    state.sectorConfig = {
      defaultUnit: 'Plato',
      unitLabels: ['Plato', 'Porción', 'Unidad'],
      features: { dishes: true, stock: true, configurablePresentations: false },
    };
    localStorage.setItem('mg-product-form-draft', JSON.stringify({
      open: true,
      businessId: 'b1',
      form: {
        name: 'Alitas',
        barcode: '',
        unitLabel: 'Plato',
        sellPack: false,
        packLabel: '',
        packPrice: '',
        packPriceHot: '',
        price: '32',
        stock: '10',
        minStock: '5',
        brand: '',
        category: 'Platos',
        subcategory: 'Pikeos',
        description: '',
        imageData: '',
        supplierPrice: '',
        unit: 'Unidad',
        packageSize: '',
        isDish: true,
        isAvailable: true,
        presentations: [
          { id: '', name: 'Plato', factor: 1, price: '32', isBase: false },
          { id: '', name: '6 piezas', factor: 1, price: '32', isBase: false },
          { id: '', name: '8 piezas', factor: 1, price: '37', isBase: false },
        ],
      },
      editingId: null,
      expiryDate: '',
    }));

    renderPage();
    expect((await screen.findByLabelText('Nombre de la porción extra 1')).value).toBe('6 piezas');
    expect(screen.getByLabelText('Precio de la porción extra 1').value).toBe('32');
    expect(screen.getByLabelText('Nombre de la porción extra 2').value).toBe('8 piezas');
    expect(screen.getByLabelText('Precio de la porción extra 2').value).toBe('37');
  });

  it('tienda: permite crear un producto suelto si se elige', async () => {
    state.products = [{
      id: 'p-existente',
      name: 'Producto existente',
      category: 'Otros',
      price: 10,
      stock: 5,
      minStock: 1,
      brand: '',
      barcode: null,
      isDish: false,
      unit: 'Unidad',
      unitLabel: 'Unidad',
      presentations: [],
    }];

    renderPage();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Nuevo Producto' }))[0]);
    fireEvent.click(screen.getByRole('button', { name: /Suelto/ }));

    fireEvent.change(screen.getByPlaceholderText('Ej: Coca-Cola 2L'), { target: { value: 'Caramelo' } });
    fireEvent.change(screen.getByText('Precio Venta (Bs) *').parentElement.querySelector('input'), { target: { value: '1' } });
    fireEvent.change(screen.getByText('Stock Actual *').parentElement.querySelector('input'), { target: { value: '50' } });

    fireEvent.click(document.querySelector('form button[type="submit"]'));
    await waitFor(() => expect(addProduct).toHaveBeenCalled());
    expect(addProduct).toHaveBeenCalledWith('b1', expect.objectContaining({
      name: 'Caramelo',
      price: 1,
      stock: 50,
    }));
  });

  it('tienda: guarda un producto por paquete aunque ya existan productos', async () => {
    state.products = [{
      id: 'p-existente',
      name: 'Producto existente',
      category: 'Otros',
      price: 10,
      stock: 5,
      minStock: 1,
      brand: '',
      barcode: null,
      isDish: false,
      unit: 'Unidad',
      unitLabel: 'Unidad',
      presentations: [],
    }];

    renderPage();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Nuevo Producto' }))[0]);

    fireEvent.change(screen.getByPlaceholderText('Ej: Coca-Cola 2L'), { target: { value: 'Agua pack' } });
    fireEvent.change(screen.getByText('Precio venta por paquete (Bs) *').parentElement.querySelector('input'), { target: { value: '48' } });
    fireEvent.change(screen.getByText('Unidades por paquete *').parentElement.querySelector('input'), { target: { value: '12' } });
    fireEvent.change(screen.getByText('Paquetes actuales *').parentElement.querySelector('input'), { target: { value: '2' } });

    fireEvent.click(document.querySelector('form button[type="submit"]'));
    await waitFor(() => expect(addProduct).toHaveBeenCalled());
    expect(addProduct).toHaveBeenCalledWith('b1', expect.objectContaining({
      name: 'Agua pack',
      packPrice: '48',
      packageSize: '12',
      stock: 24,
    }));
  });

  it('restaurante: guarda un plato aunque ya existan productos', async () => {
    state.tipoNegocio = 'restaurante';
    state.sectorConfig = {
      defaultUnit: 'Plato',
      unitLabels: ['Plato', 'Porción', 'Unidad'],
      features: { dishes: true, stock: true, configurablePresentations: false },
    };
    state.products = [{
      id: 'p-existente',
      name: 'Producto existente',
      category: 'Otros',
      price: 10,
      stock: 5,
      minStock: 1,
      brand: '',
      barcode: null,
      isDish: false,
      unit: 'Unidad',
      unitLabel: 'Unidad',
      presentations: [],
    }];

    renderPage();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Nuevo Producto' }))[0]);
    fireEvent.click(await screen.findByRole('button', { name: /Platos/ }));
    fireEvent.change(screen.getByPlaceholderText('Ej: Milanesa napolitana'), { target: { value: 'Milanesa simple' } });
    fireEvent.change(screen.getByLabelText('Precio de venta del plato'), { target: { value: '25' } });
    fireEvent.change(screen.getByText('Stock actual (porciones) *').parentElement.querySelector('input'), { target: { value: '8' } });

    fireEvent.click(document.querySelector('form button[type="submit"]'));
    await waitFor(() => expect(addProduct).toHaveBeenCalled());
    expect(addProduct).toHaveBeenCalledWith('b1', expect.objectContaining({
      name: 'Milanesa simple',
      isDish: true,
      price: 25,
      stock: 8,
    }));
  });

  it('restaurante: muestra categoría y subcategoría en una fila sin campo libre', async () => {
    state.tipoNegocio = 'restaurante';
    state.sectorConfig = {
      defaultUnit: 'Plato',
      unitLabels: ['Plato', 'Porción', 'Unidad'],
      features: { dishes: true, stock: true, configurablePresentations: false },
    };

    renderPage();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Nuevo Producto' }))[0]);
    fireEvent.click(await screen.findByRole('button', { name: /Platos/ }));

    const select = screen.getByLabelText('Subcategoría del plato');
    expect(screen.queryByLabelText('Otro tipo de plato o bebida')).toBeNull();
    expect(screen.queryByPlaceholderText('O escribe otro tipo (ej: Postres)')).toBeNull();

    const category = screen.getByText('Categoría').parentElement;
    const subcategory = screen.getByText('Subcategoría').parentElement;
    expect(category.parentElement).toBe(subcategory.parentElement);
    expect(category.parentElement.className).toContain('grid-cols-2');

    fireEvent.change(select, { target: { value: 'Hamburguesas' } });
    expect(select.value).toBe('Hamburguesas');
  });

  it('restaurante: muestra porciones solo si está disponible para vender', async () => {
    state.tipoNegocio = 'restaurante';
    state.sectorConfig = {
      defaultUnit: 'Plato',
      unitLabels: ['Plato', 'Porción', 'Unidad'],
      features: { dishes: true, stock: true, configurablePresentations: false },
    };

    renderPage();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Nuevo Producto' }))[0]);
    fireEvent.click(await screen.findByRole('button', { name: /Platos/ }));

    expect(screen.getByText('Porciones o tamaños (opcional)')).toBeTruthy();

    const available = screen.getByRole('switch', { name: 'Disponible para vender' });
    fireEvent.click(available);

    expect(screen.queryByText('Porciones o tamaños (opcional)')).toBeNull();
    const price = screen.getByLabelText('Precio de venta del plato');
    fireEvent.change(price, { target: { value: '35' } });

    fireEvent.click(available);
    expect(screen.getByText('Porciones o tamaños (opcional)')).toBeTruthy();
    expect(screen.getByLabelText('Precio de venta del plato').value).toBe('35');

    fireEvent.click(available);
    fireEvent.change(screen.getByPlaceholderText('Ej: Milanesa napolitana'), { target: { value: 'Hamburpizza' } });
    fireEvent.change(screen.getByText('Stock actual (porciones) *').parentElement.querySelector('input'), { target: { value: '10' } });

    fireEvent.click(document.querySelector('form button[type="submit"]'));
    await waitFor(() => expect(addProduct).toHaveBeenCalled());
    expect(addProduct).toHaveBeenCalledWith('b1', expect.objectContaining({
      name: 'Hamburpizza',
      isDish: true,
      isAvailable: false,
      price: 35,
      stock: 10,
      presentations: expect.arrayContaining([
        expect.objectContaining({ name: 'Plato', factor: 1, price: 35, isBase: true }),
      ]),
    }));
  });

  it('restaurante: guarda un producto suelto sin exigir paquete', async () => {
    state.tipoNegocio = 'restaurante';
    state.sectorConfig = {
      defaultUnit: 'Plato',
      unitLabels: ['Plato', 'Porción', 'Unidad'],
      features: { dishes: true, stock: true, configurablePresentations: false },
    };
    state.products = [{
      id: 'p-existente',
      name: 'Producto existente',
      category: 'Otros',
      price: 10,
      stock: 5,
      minStock: 1,
      brand: '',
      barcode: null,
      isDish: false,
      unit: 'Unidad',
      unitLabel: 'Unidad',
      presentations: [],
    }];

    renderPage();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Nuevo Producto' }))[0]);

    fireEvent.change(screen.getByPlaceholderText('Ej: Coca-Cola 2L'), { target: { value: 'Gaseosa 500ml' } });
    fireEvent.change(screen.getByText('Precio Venta (Bs) *').parentElement.querySelector('input'), { target: { value: '5' } });
    fireEvent.change(screen.getByText('Stock Actual *').parentElement.querySelector('input'), { target: { value: '10' } });

    fireEvent.click(document.querySelector('form button[type="submit"]'));
    await waitFor(() => expect(addProduct).toHaveBeenCalled());
    expect(addProduct).toHaveBeenCalledWith('b1', expect.objectContaining({
      name: 'Gaseosa 500ml',
      price: 5,
      stock: 10,
    }));
  });

  it('restaurante: no muestra la opción por paquete y guarda productos sueltos', async () => {
    state.tipoNegocio = 'restaurante';
    state.sectorConfig = {
      defaultUnit: 'Plato',
      unitLabels: ['Plato', 'Porción', 'Unidad'],
      features: { dishes: true, stock: true, configurablePresentations: false },
    };
    state.products = [{
      id: 'p-existente',
      name: 'Producto existente',
      category: 'Otros',
      price: 10,
      stock: 5,
      minStock: 1,
      brand: '',
      barcode: null,
      isDish: false,
      unit: 'Unidad',
      unitLabel: 'Unidad',
      presentations: [],
    }];

    renderPage();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Nuevo Producto' }))[0]);

    expect(screen.queryByText('¿Cómo lo vendes?')).toBeNull();
    expect(screen.queryByRole('button', { name: /Por paquete/ })).toBeNull();

    fireEvent.change(screen.getByPlaceholderText('Ej: Coca-Cola 2L'), { target: { value: 'Gaseosa lata' } });
    fireEvent.change(screen.getByText('Precio Venta (Bs) *').parentElement.querySelector('input'), { target: { value: '8' } });
    fireEvent.change(screen.getByText('Stock Actual *').parentElement.querySelector('input'), { target: { value: '24' } });

    fireEvent.click(document.querySelector('form button[type="submit"]'));
    await waitFor(() => expect(addProduct).toHaveBeenCalled());
    expect(addProduct).toHaveBeenCalledWith('b1', expect.objectContaining({
      name: 'Gaseosa lata',
      price: 8,
      stock: 24,
    }));
  });

  it('restaurante: al editar un producto no muestra la venta por paquete', async () => {
    state.tipoNegocio = 'restaurante';
    state.sectorConfig = {
      defaultUnit: 'Plato',
      unitLabels: ['Plato', 'Porción', 'Unidad'],
      features: { dishes: true, stock: true, configurablePresentations: false },
    };
    state.products = [{
      id: 'p-pack',
      name: 'Gaseosa con paquete viejo',
      category: 'Bebidas',
      price: 5,
      stock: 12,
      minStock: 5,
      brand: '',
      barcode: null,
      isDish: false,
      unit: 'Unidad',
      unitLabel: 'Unidad',
      packageSize: 6,
      packPrice: 30,
      presentations: [],
    }];

    renderPage();
    await waitFor(() => expect(screen.getAllByText('Gaseosa con paquete viejo').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText('Gaseosa con paquete viejo')[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar Producto' }));

    expect(screen.queryByText('📦 También se vende por paquete')).toBeNull();
    expect(screen.queryByText('Paquete se llama')).toBeNull();
    expect(screen.queryByText('¿Cuántas unidades trae el paquete? *')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Guardar Cambios' }));
    await waitFor(() => expect(updateProduct).toHaveBeenCalled());
    expect(updateProduct).toHaveBeenCalledWith('p-pack', expect.objectContaining({
      name: 'Gaseosa con paquete viejo',
      packPrice: '',
      packageSize: '',
    }));
  });

  it('permite escribir 1 y no salta al máximo en unidades por paquete', async () => {
    renderPage();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Nuevo Producto' }))[0]);

    const input = screen.getByText('Unidades por paquete *').parentElement.querySelector('input');
    fireEvent.change(input, { target: { value: '1' } });
    expect(input.value).toBe('1');
    fireEvent.change(input, { target: { value: '111' } });
    expect(input.value).toBe('111');
    fireEvent.change(input, { target: { value: '11111' } });
    expect(input.value).toBe('1111');
  });

  it('editar producto: permite escribir 1 y no salta al máximo en unidades del paquete', async () => {
    state.products = [{
      id: 'p-pack',
      name: 'Agua Pack',
      category: 'Bebidas',
      price: 2,
      stock: 12,
      minStock: 5,
      brand: '',
      barcode: null,
      isDish: false,
      unit: 'Unidad',
      unitLabel: 'Unidad',
      packageSize: 6,
      packPrice: 10,
    }];

    renderPage();
    await waitFor(() => expect(screen.getAllByText('Agua Pack').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText('Agua Pack')[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar Producto' }));

    const input = screen.getByText('¿Cuántas unidades trae el paquete? *').parentElement.querySelector('input');
    fireEvent.change(input, { target: { value: '1' } });
    expect(input.value).toBe('1');
    fireEvent.change(input, { target: { value: '111' } });
    expect(input.value).toBe('111');
    fireEvent.change(input, { target: { value: '11111' } });
    expect(input.value).toBe('1111');
  });

  it('permite crear con cero paquetes y lo convierte a unidades al guardar', async () => {
    renderPage();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Nuevo Producto' }))[0]);

    fireEvent.change(screen.getByPlaceholderText('Ej: Coca-Cola 2L'), { target: { value: 'Agua' } });
    fireEvent.change(screen.getByText('Precio venta por paquete (Bs) *').parentElement.querySelector('input'), { target: { value: '48' } });
    fireEvent.change(screen.getByText('Unidades por paquete *').parentElement.querySelector('input'), { target: { value: '12' } });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar producto' }));
    await waitFor(() => expect(addProduct).toHaveBeenCalled());
    expect(addProduct).toHaveBeenCalledWith('b1', expect.objectContaining({
      name: 'Agua',
      price: 0,
      packPrice: '48',
      packageSize: '12',
      stock: 0,
    }));
  });

  it('convierte paquetes iniciales y su costo a unidades de inventario', async () => {
    renderPage();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Nuevo Producto' }))[0]);

    fireEvent.change(screen.getByPlaceholderText('Ej: Coca-Cola 2L'), { target: { value: 'Gaseosa' } });
    fireEvent.change(screen.getByText('Precio venta por paquete (Bs) *').parentElement.querySelector('input'), { target: { value: '60' } });
    fireEvent.change(screen.getByText('Unidades por paquete *').parentElement.querySelector('input'), { target: { value: '6' } });
    fireEvent.change(screen.getByText('¿Cuántos paquetes tienes? *').parentElement.querySelector('input'), { target: { value: '2' } });
    fireEvent.change(screen.getByText('Costo por paquete (opcional)').parentElement.querySelector('input'), { target: { value: '30' } });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar producto' }));
    await waitFor(() => expect(addProduct).toHaveBeenCalled());
    expect(addProduct).toHaveBeenCalledWith('b1', expect.objectContaining({
      stock: 12,
      supplierPrice: 5,
      packPrice: '60',
      packageSize: '6',
    }));
  });

  it('guarda el paquete como única opción de venta si el precio unitario se deja vacío', async () => {
    state.sectorConfig = {
      defaultUnit: 'Botella',
      unitLabels: ['Botella', 'Six-pack', 'Caja'],
      features: { dishes: false, stock: true, configurablePresentations: true },
    };
    renderPage();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Nuevo Producto' }))[0]);

    fireEvent.change(screen.getByPlaceholderText('Ej: Coca-Cola 2L'), { target: { value: 'Bebida' } });
    fireEvent.change(screen.getByText('Precio venta por paquete (Bs) *').parentElement.querySelector('input'), { target: { value: '60' } });
    fireEvent.change(screen.getByText('Unidades por paquete *').parentElement.querySelector('input'), { target: { value: '6' } });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar producto' }));
    await waitFor(() => expect(addProduct).toHaveBeenCalled());
    expect(addProduct).toHaveBeenCalledWith('b1', expect.objectContaining({
      price: 0,
      presentations: [
        { id: 'base-unit', name: 'Botella', factor: 1, price: 0, isBase: true },
        { id: 'new-package', name: 'Paquete', factor: 6, price: 60, isBase: false },
      ],
    }));
  });

  it('licorería: guarda precios por presentación y costo por caja', async () => {
    state.tipoNegocio = 'licorera';
    state.sectorConfig = {
      defaultUnit: 'Unidad',
      unitLabels: ['Unidad', 'Chipa', 'Caja'],
      features: { dishes: false, stock: true, configurablePresentations: true },
    };
    renderPage();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Nuevo Producto' }))[0]);

    expect(screen.getByText('+ Gestionar categorías')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Vinos y tragos/ })).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('Ej: Coca-Cola 2L'), { target: { value: 'Amstel' } });
    fireEvent.change(screen.getByLabelText('Precio de venta por unidad'), { target: { value: '8' } });
    fireEvent.change(screen.getByLabelText('Precio por chipa fría'), { target: { value: '90' } });
    fireEvent.change(screen.getByLabelText('Precio por chipa caliente'), { target: { value: '85' } });
    fireEvent.change(screen.getByLabelText('Costo por caja'), { target: { value: '144' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Unidades por caja' }), { target: { value: '24' } });
    fireEvent.change(screen.getByText('Stock Actual *').parentElement.querySelector('input'), { target: { value: '24' } });

    expect(screen.getByRole('spinbutton', { name: 'Unidades por chipa de venta' }).value).toBe('12');

    fireEvent.click(screen.getByRole('button', { name: 'Guardar producto' }));
    await waitFor(() => expect(addProduct).toHaveBeenCalled());
    expect(addProduct).toHaveBeenCalledWith('b1', expect.objectContaining({
      name: 'Amstel',
      category: 'Cervezas',
      price: 8,
      stock: 24,
      supplierPrice: 6,
      packageSize: '24',
      unit: 'Unidad',
      presentations: expect.arrayContaining([
        { id: 'licor-unidad', name: 'Unidad', factor: 1, price: 8, isBase: true },
        { id: 'licor-chipaFria', name: 'Chipa fría', factor: 12, price: 90, isBase: false },
        { id: 'licor-chipaCaliente', name: 'Chipa caliente', factor: 12, price: 85, isBase: false },
      ]),
    }));
  });

  it('licorería: guarda las unidades cargadas en el subcampo de chipa', async () => {
    state.tipoNegocio = 'licorera';
    state.sectorConfig = {
      defaultUnit: 'Unidad',
      unitLabels: ['Unidad', 'Chipa', 'Caja'],
      features: { dishes: false, stock: true, configurablePresentations: true },
    };
    renderPage();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Nuevo Producto' }))[0]);

    fireEvent.change(screen.getByPlaceholderText('Ej: Coca-Cola 2L'), { target: { value: 'Paceña' } });
    fireEvent.change(screen.getByLabelText('Precio de venta por unidad'), { target: { value: '8' } });
    fireEvent.change(screen.getByLabelText('Precio por chipa fría'), { target: { value: '42' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Unidades por chipa de venta' }), { target: { value: '6' } });
    fireEvent.change(screen.getByText('Stock Actual *').parentElement.querySelector('input'), { target: { value: '12' } });

    fireEvent.click(screen.getByRole('button', { name: 'Guardar producto' }));
    await waitFor(() => expect(addProduct).toHaveBeenCalled());
    expect(addProduct).toHaveBeenCalledWith('b1', expect.objectContaining({
      name: 'Paceña',
      price: 8,
      presentations: [
        { id: 'licor-unidad', name: 'Unidad', factor: 1, price: 8, isBase: true },
        { id: 'licor-chipaFria', name: 'Chipa fría', factor: 6, price: 42, isBase: false },
      ],
    }));
  });

  it('tienda: edita una cerveza con precios por chipa fría y caliente', async () => {
    state.categories = ['Cervezas', 'Bebidas'];
    state.products = [{
      id: 'p-amstel',
      name: 'AMSTEL GRANDE 310ml',
      category: 'Cervezas',
      price: 7,
      stock: 192,
      minStock: 5,
      brand: '',
      barcode: null,
      isDish: false,
      unit: 'Unidad',
      unitLabel: 'Unidad',
      supplierPrice: 5,
      presentations: [],
    }];

    renderPage();
    await waitFor(() => expect(screen.getAllByText('AMSTEL GRANDE 310ml').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText('AMSTEL GRANDE 310ml')[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar Producto' }));

    expect(screen.getByLabelText('Precio de venta por unidad').value).toBe('7');
    expect(screen.getByLabelText('Costo por caja').value).toBe('120');
    expect(screen.getByRole('spinbutton', { name: 'Unidades por caja' }).value).toBe('24');
    expect(screen.getByLabelText('Precio por chipa fría')).toBeTruthy();
    expect(screen.getByLabelText('Precio por chipa caliente')).toBeTruthy();
    expect(screen.getByLabelText('Precio por caja caliente')).toBeTruthy();
    expect(screen.getByLabelText('Precio por caja fría')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Precio por chipa fría'), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText('Precio por chipa caliente'), { target: { value: '58' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar Cambios' }));

    await waitFor(() => expect(updateProduct).toHaveBeenCalled());
    expect(updateProduct).toHaveBeenCalledWith('p-amstel', expect.objectContaining({
      category: 'Cervezas',
      price: 7,
      supplierPrice: 5,
      packageSize: '24',
      presentations: expect.arrayContaining([
        { id: 'licor-unidad', name: 'Unidad', factor: 1, price: 7, isBase: true },
        { id: 'licor-chipaFria', name: 'Chipa fría', factor: 12, price: 60, isBase: false },
        { id: 'licor-chipaCaliente', name: 'Chipa caliente', factor: 12, price: 58, isBase: false },
      ]),
    }));
  });

  it('tienda: al elegir Cervezas muestra los precios por presentación', async () => {
    state.categories = ['Otros', 'Bebidas', 'Cervezas'];
    state.products = [{
      id: 'p-agua',
      name: 'Agua',
      category: 'Bebidas',
      price: 2,
      stock: 10,
      minStock: 5,
      brand: '',
      barcode: null,
      isDish: false,
      unit: 'Unidad',
      unitLabel: 'Unidad',
      presentations: [],
    }];

    renderPage();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Nuevo Producto' }))[0]);

    fireEvent.change(screen.getByDisplayValue('Otros'), { target: { value: 'Cervezas' } });

    expect(screen.getByLabelText('Precio de venta por unidad')).toBeTruthy();
    expect(screen.queryByText('Precio venta por paquete (Bs) *')).toBeNull();

    fireEvent.change(screen.getByPlaceholderText('Ej: Coca-Cola 2L'), { target: { value: 'Paceña' } });
    fireEvent.change(screen.getByLabelText('Precio de venta por unidad'), { target: { value: '8' } });
    fireEvent.change(screen.getByLabelText('Precio por chipa fría'), { target: { value: '42' } });
    fireEvent.change(screen.getByText('Stock Actual *').parentElement.querySelector('input'), { target: { value: '12' } });

    fireEvent.click(document.querySelector('form button[type="submit"]'));
    await waitFor(() => expect(addProduct).toHaveBeenCalled());
    expect(addProduct).toHaveBeenCalledWith('b1', expect.objectContaining({
      name: 'Paceña',
      category: 'Cervezas',
      price: 8,
      stock: 12,
      presentations: [
        { id: 'licor-unidad', name: 'Unidad', factor: 1, price: 8, isBase: true },
        { id: 'licor-chipaFria', name: 'Chipa fría', factor: 12, price: 42, isBase: false },
      ],
    }));
  });

  it('muestra los paquetes disponibles calculados desde el stock', async () => {
    state.products = [{
      id: 'p-cuadro',
      name: 'Cuadro',
      category: 'Cervezas',
      price: 8,
      stock: 192,
      minStock: 5,
      brand: '',
      barcode: null,
      isDish: false,
      unit: 'Unidad',
      unitLabel: 'Unidad',
      presentations: [
        { id: 'licor-unidad', name: 'Unidad', factor: 1, price: 8, isBase: true },
        { id: 'licor-chipa', name: 'Chipa', factor: 12, price: 90, isBase: false },
      ],
    }];
    renderPage();

    const badges = await screen.findAllByText(/Chipa x16 disp\./);
    expect(badges.length).toBeGreaterThan(0);
    expect(screen.queryByText(/192 und/)).toBeNull();
  });

  it('licorería: permite elegir una categoría nueva con la plantilla de cajas', async () => {
    state.tipoNegocio = 'licorera';
    state.sectorConfig = {
      defaultUnit: 'Unidad',
      unitLabels: ['Unidad', 'Chipa', 'Caja'],
      features: { dishes: false, stock: true, configurablePresentations: true },
    };
    state.categories = ['Micheladas'];
    renderPage();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Nuevo Producto' }))[0]);

    const customButton = (await screen.findAllByRole('button', { name: /Micheladas/ }))
      .find((button) => button.hasAttribute('aria-pressed') && !button.closest('[role="group"]'));
    fireEvent.click(customButton);

    expect(screen.getByLabelText('Precio de venta por unidad')).toBeTruthy();
    expect(screen.getByLabelText('Precio por caja caliente')).toBeTruthy();
    expect(screen.getByLabelText('Precio por caja fría')).toBeTruthy();
    expect(screen.queryByLabelText('Precio por chipa')).toBeNull();
    expect(screen.getByLabelText('Costo por caja')).toBeTruthy();
    expect(screen.getByRole('spinbutton', { name: 'Unidades por caja' })).toBeTruthy();
  });

  it('licorería: prellena el costo por caja en bolivianos enteros', async () => {
    state.tipoNegocio = 'licorera';
    state.sectorConfig = {
      defaultUnit: 'Unidad',
      unitLabels: ['Unidad', 'Chipa', 'Caja'],
      features: { dishes: false, stock: true, configurablePresentations: true },
    };
    // Costo por unidad con basura de coma flotante (típico tras comprar:
    // Bs 145,92 ÷ 24 unidades = 6,080000000000001).
    state.products = [{
      id: 'p1',
      name: 'Pilsener',
      category: 'Cervezas',
      price: 8,
      stock: 24,
      minStock: 5,
      brand: '',
      barcode: null,
      isDish: false,
      unit: 'Unidad',
      unitLabel: 'Unidad',
      supplierPrice: 6.0800000000000009,
      packageSize: '24',
      presentations: [
        { id: 'licor-unidad', name: 'Unidad', factor: 1, price: 8, isBase: true },
        { id: 'licor-cajaFria', name: 'Caja fría', factor: 24, price: 170, isBase: false },
      ],
    }];
    renderPage();
    await waitFor(() => expect(screen.getAllByText('Pilsener').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText('Pilsener')[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar Producto' }));

    const costField = await screen.findByLabelText('Costo por caja');
    expect(costField.value).toBe('146');
    fireEvent.change(costField, { target: { value: '145.92' } });
    expect(costField.value).toBe('146');
    expect(screen.getByRole('spinbutton', { name: 'Unidades por caja' })).toBeTruthy();
  });

  it('licorería: avisa vencimientos dentro de 3 meses', async () => {
    state.tipoNegocio = 'licorera';
    state.sectorConfig = {
      defaultUnit: 'Unidad',
      unitLabels: ['Unidad', 'Chipa', 'Caja'],
      expiryWarningDays: 90,
      features: { dishes: false, stock: true, configurablePresentations: true },
    };
    state.products = [
      {
        id: 'p-cerveza',
        name: 'Pilsener',
        category: 'Cervezas',
        price: 8,
        stock: 24,
        minStock: 5,
        brand: '',
        barcode: null,
        isDish: false,
        unit: 'Unidad',
        unitLabel: 'Unidad',
        presentations: [],
      },
      {
        id: 'p-whisky',
        name: 'Whisky',
        category: 'Destilados',
        price: 120,
        stock: 3,
        minStock: 1,
        brand: '',
        barcode: null,
        isDish: false,
        unit: 'Unidad',
        unitLabel: 'Unidad',
        presentations: [],
      },
    ];
    state.replenishments = [
      { id: 'r-cerveza', productId: 'p-cerveza', expiryDate: dateInDays(60), quantity: 24 },
      { id: 'r-whisky', productId: 'p-whisky', expiryDate: dateInDays(120), quantity: 3 },
    ];

    renderPage();
    await waitFor(() => expect(screen.getAllByText('Pilsener').length).toBeGreaterThan(0));

    expect((await screen.findAllByText(/\d+d para vencer/)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/120d para vencer/)).toBeNull();
    expect(screen.getByRole('button', { name: /Por vencer/ }).textContent).toContain('1');
  });

  it('otros rubros: sigue avisando recién a 30 días', async () => {
    state.products = [{
      id: 'p-gaseosa',
      name: 'Gaseosa',
      category: 'Bebidas',
      price: 6,
      stock: 24,
      minStock: 5,
      brand: '',
      barcode: null,
      isDish: false,
      unit: 'Unidad',
      unitLabel: 'Unidad',
      presentations: [],
    }];
    state.replenishments = [
      { id: 'r-gaseosa', productId: 'p-gaseosa', expiryDate: dateInDays(60), quantity: 24 },
    ];

    renderPage();
    await waitFor(() => expect(screen.getAllByText('Gaseosa').length).toBeGreaterThan(0));

    expect(screen.queryByText(/\d+d para vencer/)).toBeNull();
    expect(screen.getByRole('button', { name: /Por vencer/ }).textContent).not.toContain('1');
  });

  it('licorería: usa el vencimiento cargado en el producto aunque no tenga compras', async () => {
    state.tipoNegocio = 'licorera';
    state.sectorConfig = {
      defaultUnit: 'Unidad',
      unitLabels: ['Unidad', 'Chipa', 'Caja'],
      expiryWarningDays: 90,
      features: { dishes: false, stock: true, configurablePresentations: true },
    };
    state.products = [{
      id: 'p-cerveza',
      name: 'Pilsener',
      category: 'Cervezas',
      price: 8,
      stock: 24,
      minStock: 5,
      brand: '',
      barcode: null,
      isDish: false,
      unit: 'Unidad',
      unitLabel: 'Unidad',
      presentations: [],
      expiryDate: dateInDays(60),
    }];
    state.replenishments = [];

    renderPage();
    await waitFor(() => expect(screen.getAllByText('Pilsener').length).toBeGreaterThan(0));

    expect((await screen.findAllByText(/\d+d para vencer/)).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Por vencer/ }).textContent).toContain('1');
  });

  it('permite cargar el vencimiento desde la ficha sin registrar una compra', async () => {
    state.products = [{
      id: 'p-casino',
      name: 'CASINO CHICO',
      category: 'Cigarros',
      price: 6,
      stock: 10,
      minStock: 5,
      brand: '',
      barcode: null,
      isDish: false,
      unit: 'Unidad',
      unitLabel: 'Unidad',
      presentations: [],
    }];

    renderPage();
    await waitFor(() => expect(screen.getAllByText('CASINO CHICO').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText('CASINO CHICO')[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar Producto' }));

    const expiryField = screen.getByText('Fecha de Vencimiento (opcional)').parentElement.querySelector('input');
    const expiry = dateInDays(60);
    fireEvent.change(expiryField, { target: { value: expiry } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar Cambios' }));

    await waitFor(() => expect(updateProduct).toHaveBeenCalled());
    expect(updateProduct).toHaveBeenCalledWith('p-casino', expect.objectContaining({
      expiryDate: expiry,
    }));
  });

  it('al recargar mientras se edita, actualiza el producto y no crea un duplicado', async () => {
    state.products = [{
      id: 'p-casino',
      name: 'CASINO CHICO',
      category: 'Cigarros',
      price: 6,
      stock: 10,
      minStock: 5,
      brand: '',
      barcode: null,
      isDish: false,
      unit: 'Unidad',
      unitLabel: 'Unidad',
      imageData: '',
      presentations: [],
    }];

    const first = renderPage();
    await waitFor(() => expect(screen.getAllByText('CASINO CHICO').length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByText('CASINO CHICO')[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Editar Producto' }));

    await waitFor(() => {
      const draft = JSON.parse(localStorage.getItem('mg-product-form-draft'));
      expect(draft.editingId).toBe('p-casino');
    });

    // Simula que el sistema cerró la app mientras buscaba la foto.
    first.unmount();
    renderPage();

    expect(await screen.findByText('Editar Producto')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar Cambios' }));

    await waitFor(() => expect(updateProduct).toHaveBeenCalled());
    expect(updateProduct).toHaveBeenCalledWith('p-casino', expect.objectContaining({
      name: 'CASINO CHICO',
    }));
    expect(addProduct).not.toHaveBeenCalled();
  });
});
