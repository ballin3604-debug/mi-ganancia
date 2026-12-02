import ExcelJS from 'exceljs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from './localDb';

vi.mock('./supabaseClient', () => ({
  supabase: null,
  isSupabaseConfigured: false,
  supabaseConfigError: '',
  assertSupabase: () => {
    throw new Error('Supabase no configurado en pruebas');
  },
}));

const {
  exportExpensesExcel,
  exportRestaurantExcelReport,
  getExcelReportSummary,
} = await import('./excelReports');

const BUSINESS_ID = 'biz-excel-1';
const BRANCH_MAIN = 'branch-main-1';
const BRANCH_TWO = 'branch-two-2';
const NOW = new Date('2026-12-02T15:30:00.000Z');

async function seedExcelFixtures() {
  await db.branches.bulkPut([
    { id: BRANCH_MAIN, business_id: BUSINESS_ID, name: 'Casa matriz', is_main: true },
    { id: BRANCH_TWO, business_id: BUSINESS_ID, name: 'Sucursal Norte', is_main: false },
  ]);

  await db.products.bulkPut([
    {
      id: 'prod-1',
      business_id: BUSINESS_ID,
      name: 'Singani Casa Real',
      category: 'Licores',
      barcode: '7770001',
      price: 120,
      supplier_price: 80,
      stock: 15,
      min_stock: 5,
      unit_label: 'Botella',
    },
    {
      id: 'prod-2',
      business_id: BUSINESS_ID,
      name: 'Paceña Lata',
      category: 'Cervezas',
      barcode: '7770002',
      price: 18,
      supplier_price: 11,
      stock: 3,
      min_stock: 6,
      unit_label: 'Lata',
    },
  ]);

  await db.branch_stock.bulkPut([
    { id: 'bs-1', business_id: BUSINESS_ID, branch_id: BRANCH_MAIN, product_id: 'prod-1', stock: 10 },
    { id: 'bs-2', business_id: BUSINESS_ID, branch_id: BRANCH_MAIN, product_id: 'prod-2', stock: 3 },
  ]);

  await db.sales.bulkPut([
    {
      id: 'sale-1',
      business_id: BUSINESS_ID,
      branch_id: BRANCH_MAIN,
      order_number: 101,
      total: 156,
      payment_method: 'cash',
      status: 'completed',
      cashier_name: 'Ana',
      customer_name: 'Carlos',
      created_at: '2026-12-02T14:00:00.000Z',
    },
    {
      id: 'sale-2',
      business_id: BUSINESS_ID,
      branch_id: BRANCH_MAIN,
      order_number: 102,
      total: 120,
      payment_method: 'qr',
      status: 'completed',
      cashier_name: 'Ana',
      created_at: '2026-12-01T18:00:00.000Z',
    },
  ]);

  await db.sale_items.bulkPut([
    {
      id: 'si-1',
      business_id: BUSINESS_ID,
      sale_id: 'sale-1',
      product_id: 'prod-1',
      product_name: 'Singani Casa Real',
      quantity: 1,
      unit_price: 120,
      subtotal: 120,
    },
    {
      id: 'si-2',
      business_id: BUSINESS_ID,
      sale_id: 'sale-1',
      product_id: 'prod-2',
      product_name: 'Paceña Lata',
      quantity: 2,
      unit_price: 18,
      subtotal: 36,
    },
    {
      id: 'si-3',
      business_id: BUSINESS_ID,
      sale_id: 'sale-2',
      product_id: 'prod-1',
      product_name: 'Singani Casa Real',
      quantity: 1,
      unit_price: 120,
      subtotal: 120,
    },
  ]);

  await db.replenishments.put({
    id: 'rep-1',
    business_id: BUSINESS_ID,
    branch_id: BRANCH_MAIN,
    product_id: 'prod-1',
    product_name: 'Singani Casa Real',
    quantity: 12,
    total_cost: 960,
    additional_expenses: 40,
    supplier: 'Distribuidora Sur',
    created_at: '2026-12-01T10:00:00.000Z',
  });

  await db.expenses.put({
    id: 'exp-1',
    business_id: BUSINESS_ID,
    branch_id: BRANCH_MAIN,
    description: 'Hielo y vasos',
    category: 'Insumos',
    expense_type: 'daily',
    payment_method: 'efectivo',
    amount: 45,
    created_at: '2026-12-02T11:00:00.000Z',
  });

  await db.cash_sessions.put({
    id: 'cs-1',
    business_id: BUSINESS_ID,
    branch_id: BRANCH_MAIN,
    opened_by_name: 'Ana',
    opening_amount: 200,
    status: 'open',
    opened_at: '2026-12-02T12:00:00.000Z',
  });

  await db.cash_arqueos.put({
    id: 'arq-1',
    business_id: BUSINESS_ID,
    branch_id: BRANCH_MAIN,
    closed_by_name: 'Luis',
    opening_amount: 200,
    expected_cash: 320,
    counted_cash: 320,
    difference: 0,
    closed_at: '2026-12-01T23:00:00.000Z',
  });

  await db.debts.put({
    id: 'debt-1',
    business_id: BUSINESS_ID,
    branch_id: BRANCH_MAIN,
    client_name: 'Pedro',
    amount: 80,
    status: 'pending',
    due_date: '2026-12-10',
    created_at: '2026-12-01T15:00:00.000Z',
  });
}

describe('excelReports service', () => {
  let capturedBlobs;
  let clickedLinks;

  beforeEach(async () => {
    await db.delete();
    await db.open();
    await seedExcelFixtures();

    capturedBlobs = [];
    clickedLinks = [];

    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn((blob) => {
        capturedBlobs.push(blob);
        return `blob:mock-${capturedBlobs.length}`;
      }),
      revokeObjectURL: vi.fn(),
    });

    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function mockClick() {
      clickedLinks.push({ download: this.download, href: this.href, rel: this.rel });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    { book: 'full', expectedSheets: ['Resumen', 'Ventas', 'Ranking productos', 'Inventario'] },
    { book: 'sales', expectedSheets: ['Ventas', 'Detalle productos'] },
    { book: 'products', expectedSheets: ['Ranking productos', 'Ventas por categoría'] },
    { book: 'inventory', expectedSheets: ['Inventario', 'Stock bajo'] },
    { book: 'purchases', expectedSheets: ['Compras', 'Compras por proveedor'] },
    { book: 'expenses', expectedSheets: ['Egresos', 'Egresos por categoría'] },
    { book: 'cash', expectedSheets: ['Cierres de caja', 'Sesiones abiertas'] },
    { book: 'debts', expectedSheets: ['Fiados'] },
  ])('genera y descarga un .xlsx válido para book="$book" usando llamada de objeto único', async ({ book, expectedSheets }) => {
    const result = await exportRestaurantExcelReport({
      businessId: BUSINESS_ID,
      businessName: 'FOO BAR',
      branchId: null,
      branchName: 'Todas las sucursales',
      range: 'week',
      book,
      now: NOW,
    });

    expect(result.fileName).toMatch(/FOO_BAR_.*\.xlsx$/);
    expect(capturedBlobs).toHaveLength(1);
    expect(clickedLinks).toHaveLength(1);
    expect(clickedLinks[0].download).toBe(result.fileName);

    const buffer = await capturedBlobs[0].arrayBuffer();
    const bytes = new Uint8Array(buffer);
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);

    const parsed = new ExcelJS.Workbook();
    await parsed.xlsx.load(buffer);
    const sheetNames = parsed.worksheets.map((ws) => ws.name);
    for (const name of expectedSheets) {
      expect(sheetNames).toContain(name);
    }
  });

  it('mantiene compatibilidad con la firma de 2 argumentos (businessId, options)', async () => {
    const result = await exportRestaurantExcelReport(BUSINESS_ID, {
      businessName: 'FOO BAR',
      kind: 'sales',
      range: 'month',
      now: NOW,
    });

    expect(result.salesCount).toBe(2);
    expect(result.revenue).toBe(276);
    expect(capturedBlobs).toHaveLength(1);
    expect(clickedLinks[0].download).toContain('Ventas');
  });

  it('calcula el resumen gerencial con ambas firmas de llamada', async () => {
    const fromString = await getExcelReportSummary(BUSINESS_ID, { range: 'month', now: NOW });
    const fromObject = await getExcelReportSummary({ businessId: BUSINESS_ID, range: 'month', now: NOW });

    expect(fromString).toEqual(fromObject);
    expect(fromObject.salesCount).toBe(2);
    expect(fromObject.revenue).toBe(276);
    expect(fromObject.expensesTotal).toBe(45);
    expect(fromObject.pendingDebt).toBe(80);
  });

  it('exporta correctamente el libro de egresos con filtros en pantalla y cuando está vacío', async () => {
    const withData = await exportExpensesExcel({
      businessName: 'FOO BAR',
      expenses: [
        {
          description: 'Pago luz',
          category: 'Servicios',
          expense_type: 'fixed',
          payment_method: 'qr',
          amount: 150,
          created_at: '2026-12-02T10:00:00.000Z',
        },
      ],
      now: NOW,
    });
    expect(withData.count).toBe(1);
    expect(withData.total).toBe(150);

    const empty = await exportExpensesExcel({ businessName: 'FOO BAR', expenses: [], now: NOW });
    expect(empty.count).toBe(0);
    expect(capturedBlobs).toHaveLength(2);
    expect(clickedLinks).toHaveLength(2);
  });

  it('lanza un error claro si falta el businessId', async () => {
    await expect(exportRestaurantExcelReport({})).rejects.toThrow(/No se encontró el negocio/);
    await expect(exportRestaurantExcelReport('')).rejects.toThrow(/No se encontró el negocio/);
  });
});
