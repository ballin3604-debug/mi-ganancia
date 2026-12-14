import { describe, it, expect, beforeEach, vi } from 'vitest';
import { db, generateUUID } from './localDb';
import {
  registerSale, getSaleById, getSaleItems, getSaleNumber,
  updateSale, cancelSale, updateSalePaymentMethod, getSaleChangesAll, syncSalesForDate, syncSalesForDateRange,
} from './sales';
import { getPendingOperations } from './syncEngine';

vi.mock('./supabaseClient', () => ({
  supabase: null,
  isSupabaseConfigured: false,
  supabaseConfigError: '',
  assertSupabase: () => { throw new Error('Supabase not configured in tests'); },
}));

function makeProduct(overrides = {}) {
  return {
    id: generateUUID(),
    business_id: overrides.business_id,
    name: 'Producto de prueba',
    price: 10,
    stock: 100,
    category: 'Otros',
    supplier_price: 5,
    ...overrides,
  };
}

function makeCartItem(product, quantity = 1, factor = 1) {
  return {
    product,
    quantity,
    factor,
    unitPrice: product.price,
    presLabel: factor > 1 ? 'Caja' : 'Unidad',
    variant: '',
  };
}

describe('sales offline flow', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('registerSale saves sale locally with sync_status local and queues REGISTER_SALE', async () => {
    const businessId = generateUUID();
    const userId = generateUUID();
    const product = makeProduct({ business_id: businessId });
    await db.products.add(product);

    const saleId = await registerSale(
      businessId,
      userId,
      [makeCartItem(product, 2)],
      'Cliente Test',
      '123456',
      'cash',
      'Vendedor Test',
      { branchId: null }
    );

    const sale = await getSaleById(businessId, saleId);
    expect(sale).toBeDefined();
    expect(sale.client_name).toBe('Cliente Test');
    expect(sale.total).toBe(20);
    expect(sale.sync_status).toBe('local');

    const items = await getSaleItems(businessId, saleId);
    expect(items.length).toBe(1);
    expect(items[0].quantity).toBe(2);

    const pending = await getPendingOperations(businessId, 'pending');
    expect(pending.length).toBe(1);
    expect(pending[0].operation_type).toBe('REGISTER_SALE');
    expect(pending[0].payload.client_generated_id).toBe(saleId);
    expect(pending[0].created_by).toBe(userId);

    const storedProduct = await db.products.get(product.id);
    expect(storedProduct.stock).toBe(98);
  });

  it('registerSale descuenta el stock del plato como cualquier producto', async () => {
    const businessId = generateUUID();
    const userId = generateUUID();
    const product = makeProduct({ business_id: businessId, is_dish: true, stock: 10, min_stock: 2 });
    await db.products.add(product);

    const saleId = await registerSale(businessId, userId, [makeCartItem(product, 2)]);

    const sale = await getSaleById(businessId, saleId);
    expect(sale).toBeDefined();
    expect(sale.total).toBe(20);

    const storedProduct = await db.products.get(product.id);
    expect(storedProduct.stock).toBe(8);

    const pending = await getPendingOperations(businessId, 'pending');
    expect(pending.length).toBe(1);
    expect(pending[0].operation_type).toBe('REGISTER_SALE');
    expect(pending[0].payload.p_items[0].product_id).toBe(product.id);
  });

  it('registerSale no vende un plato agotado', async () => {
    const businessId = generateUUID();
    const product = makeProduct({ business_id: businessId, is_dish: true, stock: 0, min_stock: 0 });
    await db.products.add(product);

    await expect(
      registerSale(businessId, generateUUID(), [makeCartItem(product, 1)])
    ).rejects.toThrow(/Stock insuficiente/);
  });

  it('registerSale usa el stock de la sede si el global quedó desfasado', async () => {
    const businessId = generateUUID();
    const branchId = generateUUID();
    const product = makeProduct({ business_id: businessId, is_dish: true, stock: 0, min_stock: 0 });
    await db.products.add(product);
    await db.branch_stock.put({
      id: `${branchId}:${product.id}`,
      business_id: businessId,
      branch_id: branchId,
      product_id: product.id,
      stock: 20,
      updated_at: new Date().toISOString(),
    });

    await registerSale(
      businessId,
      generateUUID(),
      [makeCartItem(product, 1)],
      '', '', 'cash', '',
      { branchId }
    );

    expect((await db.branch_stock.get(`${branchId}:${product.id}`)).stock).toBe(19);
    expect((await db.products.get(product.id)).stock).toBe(19);
  });

  it('registerSale with packages discounts base stock correctly', async () => {
    const businessId = generateUUID();
    const product = makeProduct({ business_id: businessId, price: 20 });
    await db.products.add(product);

    await registerSale(
      businessId,
      generateUUID(),
      [makeCartItem(product, 1, 6)], // 1 box of 6 units
      '',
      '',
      'cash',
      '',
      {}
    );

    const storedProduct = await db.products.get(product.id);
    expect(storedProduct.stock).toBe(94);
  });

  it('updateSale ajusta cantidades, stock y registra la bitácora', async () => {
    const businessId = generateUUID();
    const userId = generateUUID();
    const product = makeProduct({ business_id: businessId });
    await db.products.add(product);

    const saleId = await registerSale(
      businessId, userId, [makeCartItem(product, 2)], '', '', 'cash', 'Cajera', {}
    );
    const [item] = await getSaleItems(businessId, saleId);

    const result = await updateSale(businessId, userId, saleId, [
      { ...item, quantity: 3 },
    ], { reason: 'El cliente pidió uno más' });

    expect(result.totalBefore).toBe(20);
    expect(result.totalAfter).toBe(30);

    const sale = await getSaleById(businessId, saleId);
    expect(sale.total).toBe(30);
    expect(sale.item_count).toBe(3);

    const storedProduct = await db.products.get(product.id);
    expect(storedProduct.stock).toBe(97);

    const changes = await getSaleChangesAll(businessId);
    expect(changes).toHaveLength(1);
    expect(changes[0].eventType).toBe('qty_increased');
    expect(changes[0].quantityBefore).toBe(2);
    expect(changes[0].quantityAfter).toBe(3);
    expect(changes[0].amountDelta).toBe(10);
    expect(changes[0].reason).toBe('El cliente pidió uno más');

    const pending = await getPendingOperations(businessId, 'pending');
    const op = pending.find((entry) => entry.operation_type === 'UPDATE_SALE');
    expect(op).toBeDefined();
    expect(op.payload.affected_product_ids).toContain(product.id);
    expect(op.payload.items[0].quantity).toBe(3);
  });

  it('updateSale cambia el consumo del pedido sin modificar los productos', async () => {
    const businessId = generateUUID();
    const userId = generateUUID();
    const product = makeProduct({ business_id: businessId });
    await db.products.add(product);

    const saleId = await registerSale(
      businessId, userId, [makeCartItem(product, 1)],
      'Mesa · Patio Bar — Juan Pérez', '', 'cash', 'Cajera', {}
    );
    const [item] = await getSaleItems(businessId, saleId);

    const result = await updateSale(businessId, userId, saleId, [item], {
      service: { mode: 'para_llevar' },
      reason: 'El cliente decidió llevar',
    });

    expect(result.totalAfter).toBe(10);

    const sale = await getSaleById(businessId, saleId);
    expect(sale.client_name).toBe('Para llevar — Juan Pérez');
    expect(sale.total).toBe(10);
    expect((await db.products.get(product.id)).stock).toBe(99);

    const changes = await getSaleChangesAll(businessId);
    expect(changes).toHaveLength(1);
    expect(changes[0].eventType).toBe('service_changed');
    expect(changes[0].productName).toBe('Para llevar — Juan Pérez');
    expect(changes[0].reason).toBe('El cliente decidió llevar');

    const pending = await getPendingOperations(businessId, 'pending');
    const op = pending.find((entry) => entry.operation_type === 'UPDATE_SALE');
    expect(op).toBeDefined();
    expect(op.payload.client_name).toBe('Para llevar — Juan Pérez');
  });

  it('updateSale agrega y retira productos con eventos separados', async () => {
    const businessId = generateUUID();
    const userId = generateUUID();
    const productA = makeProduct({ business_id: businessId, name: 'Plato A', price: 10, stock: 50 });
    const productB = makeProduct({ business_id: businessId, name: 'Bebida B', price: 5, stock: 20 });
    await db.products.bulkAdd([productA, productB]);

    const saleId = await registerSale(
      businessId, userId, [makeCartItem(productA, 1)], '', '', 'cash', 'Cajera', {}
    );
    const [itemA] = await getSaleItems(businessId, saleId);
    const lineB = {
      id: generateUUID(),
      productId: productB.id,
      productName: productB.name,
      quantity: 2,
      price: productB.price,
      presentationFactor: 1,
      supplierPrice: productB.supplier_price,
    };

    await updateSale(businessId, userId, saleId, [itemA, lineB]);
    expect((await db.products.get(productA.id)).stock).toBe(49);
    expect((await db.products.get(productB.id)).stock).toBe(18);

    let changes = await getSaleChangesAll(businessId);
    expect(changes).toHaveLength(1);
    expect(changes[0].eventType).toBe('item_added');
    expect(changes[0].productName).toBe('Bebida B');
    expect(changes[0].amountDelta).toBe(10);

    await updateSale(businessId, userId, saleId, [lineB]);
    expect((await db.products.get(productA.id)).stock).toBe(50);
    expect((await db.products.get(productB.id)).stock).toBe(18);

    const sale = await getSaleById(businessId, saleId);
    expect(sale.total).toBe(10);
    expect(sale.item_count).toBe(2);

    changes = await getSaleChangesAll(businessId);
    expect(changes).toHaveLength(2);
    const removed = changes.find((change) => change.eventType === 'item_removed');
    expect(removed).toBeDefined();
    expect(removed.productName).toBe('Plato A');
    expect(removed.amountDelta).toBe(-10);
  });

  it('cancelSale devuelve stock, marca el pedido y registra la cancelación', async () => {
    const businessId = generateUUID();
    const userId = generateUUID();
    const product = makeProduct({ business_id: businessId });
    await db.products.add(product);

    const saleId = await registerSale(
      businessId, userId, [makeCartItem(product, 2)], '', '', 'cash', 'Cajera', {}
    );
    expect((await db.products.get(product.id)).stock).toBe(98);

    const result = await cancelSale(businessId, userId, saleId, { reason: 'Cliente canceló' });
    expect(result.totalBefore).toBe(20);

    const sale = await getSaleById(businessId, saleId);
    expect(sale.status).toBe('cancelled');
    expect(sale.cancellationReason).toBe('Cliente canceló');
    expect(sale.stockReturned).toBe(true);

    expect((await db.products.get(product.id)).stock).toBe(100);

    const changes = await getSaleChangesAll(businessId);
    expect(changes).toHaveLength(1);
    expect(changes[0].eventType).toBe('sale_cancelled');
    expect(changes[0].amountDelta).toBe(-20);
    expect(changes[0].reason).toBe('Cliente canceló');

    const pending = await getPendingOperations(businessId, 'pending');
    expect(pending.some((entry) => entry.operation_type === 'CANCEL_SALE')).toBe(true);

    await expect(updateSale(businessId, userId, saleId, [
      { ...(await getSaleItems(businessId, saleId))[0], quantity: 3 },
    ])).rejects.toThrow('cancelado');
    await expect(cancelSale(businessId, userId, saleId)).rejects.toThrow('cancelado');
  });

  it('cancelSale puede dejar el stock descontado si no se devuelve', async () => {
    const businessId = generateUUID();
    const userId = generateUUID();
    const product = makeProduct({ business_id: businessId });
    await db.products.add(product);

    const saleId = await registerSale(
      businessId, userId, [makeCartItem(product, 2)], '', '', 'cash', 'Cajera', {}
    );
    expect((await db.products.get(product.id)).stock).toBe(98);

    await cancelSale(businessId, userId, saleId, { reason: 'Producto consumido', restock: false });

    const sale = await getSaleById(businessId, saleId);
    expect(sale.status).toBe('cancelled');
    expect(sale.cancellationReason).toBe('Producto consumido');
    expect(sale.stockReturned).toBe(false);

    // El stock queda descontado: no se repone lo vendido.
    expect((await db.products.get(product.id)).stock).toBe(98);

    const pending = await getPendingOperations(businessId, 'pending');
    const cancelOp = pending.find((entry) => entry.operation_type === 'CANCEL_SALE');
    expect(cancelOp).toBeDefined();
    expect(cancelOp.payload.restock).toBe(false);
  });

  it('bloquea al cajero editar, cancelar o cambiar pago pasados 30 minutos pero permite al dueño', async () => {
    const businessId = generateUUID();
    const cashierId = generateUUID();
    const ownerId = generateUUID();
    await db.profiles.bulkAdd([
      { id: cashierId, business_id: businessId, role: 'cashier' },
      { id: ownerId, business_id: businessId, role: 'owner' },
    ]);
    const product = makeProduct({ business_id: businessId });
    await db.products.add(product);

    const saleId = await registerSale(
      businessId, cashierId, [makeCartItem(product, 2)], '', '', 'cash', 'Cajera', {}
    );
    const [item] = await getSaleItems(businessId, saleId);

    const expiredAt = new Date(Date.now() - 31 * 60 * 1000).toISOString();
    await db.sales.update(saleId, { created_at: expiredAt });

    await expect(
      updateSale(businessId, cashierId, saleId, [{ ...item, quantity: 3 }], { userRole: 'cashier' })
    ).rejects.toThrow(/30 minutos/);

    await expect(
      cancelSale(businessId, cashierId, saleId, { userRole: 'cashier' })
    ).rejects.toThrow(/30 minutos/);

    await expect(
      updateSalePaymentMethod(businessId, cashierId, saleId, 'qr', {}, { userRole: 'cashier' })
    ).rejects.toThrow(/30 minutos/);

    await updateSalePaymentMethod(businessId, ownerId, saleId, 'qr', {}, { userRole: 'owner' });
    expect((await getSaleById(businessId, saleId)).paymentMethod).toBe('qr');

    await updateSale(businessId, ownerId, saleId, [{ ...item, quantity: 3 }], { userRole: 'owner' });
    expect((await getSaleById(businessId, saleId)).total).toBe(30);

    await cancelSale(businessId, ownerId, saleId, { userRole: 'owner' });
    expect((await getSaleById(businessId, saleId)).status).toBe('cancelled');
  });

  it('aplica límite de 30 minutos a cajero local aunque el userId pertenezca al dueño', async () => {
    const businessId = generateUUID();
    const ownerId = generateUUID();
    await db.profiles.put({ id: ownerId, business_id: businessId, role: 'owner' });
    const product = makeProduct({ business_id: businessId });
    await db.products.add(product);

    const saleId = await registerSale(
      businessId, ownerId, [makeCartItem(product, 1)], '', '', 'cash', 'Carlos', {}
    );
    const [item] = await getSaleItems(businessId, saleId);
    const expiredAt = new Date(Date.now() - 31 * 60 * 1000).toISOString();
    await db.sales.update(saleId, { created_at: expiredAt });

    await expect(
      updateSale(businessId, ownerId, saleId, [{ ...item, quantity: 2 }], { userRole: 'cashier' })
    ).rejects.toThrow(/30 minutos/);

    await expect(
      cancelSale(businessId, ownerId, saleId, { userRole: 'cashier' })
    ).rejects.toThrow(/30 minutos/);

    await expect(
      updateSalePaymentMethod(businessId, ownerId, saleId, 'qr', {}, { userRole: 'cashier' })
    ).rejects.toThrow(/30 minutos/);
  });

  it('syncSalesForDate retorna false de forma segura sin Supabase configurado', async () => {
    await expect(syncSalesForDate('biz-1', '2026-11-25')).resolves.toBe(false);
    await expect(syncSalesForDate('', '2026-11-25')).resolves.toBe(false);
  });

  it('syncSalesForDateRange valida el rango y falla de forma segura sin Supabase', async () => {
    await expect(syncSalesForDateRange('biz-1', '2026-11-01', '2026-11-25')).resolves.toBe(false);
    await expect(syncSalesForDateRange('', '2026-11-01', '2026-11-25')).resolves.toBe(false);
    await expect(syncSalesForDateRange('biz-1', '2026-11-25', '2026-11-01')).resolves.toBe(false);
    await expect(syncSalesForDateRange('biz-1', '', '2026-11-25')).resolves.toBe(false);
  });

  it('getSaleNumber reinicia los números de pedido a 1, 2, 3 tras cerrar caja', async () => {
    const businessId = generateUUID();
    const branchId = generateUUID();
    await db.branches.add({ id: branchId, business_id: businessId, name: 'Casa matriz', is_main: true });
    await db.sales.bulkAdd([
      { id: 's-1', business_id: businessId, branch_id: branchId, created_at: '2026-12-14T09:00:00.000Z', total: 20, payment_method: 'cash' },
      { id: 's-2', business_id: businessId, branch_id: branchId, created_at: '2026-12-14T10:00:00.000Z', total: 30, payment_method: 'cash' },
      { id: 's-3', business_id: businessId, branch_id: branchId, created_at: '2026-12-14T13:00:00.000Z', total: 40, payment_method: 'qr' },
      { id: 's-4', business_id: businessId, branch_id: branchId, created_at: '2026-12-14T13:30:00.000Z', total: 50, payment_method: 'cash' },
    ]);
    await db.cash_arqueos.add({
      id: 'arq-1',
      business_id: businessId,
      branch_id: branchId,
      closed_at: '2026-12-14T12:00:00.000Z',
    });

    expect(await getSaleNumber(businessId, 's-1')).toBe(1);
    expect(await getSaleNumber(businessId, 's-2')).toBe(2);
    expect(await getSaleNumber(businessId, 's-3')).toBe(1);
    expect(await getSaleNumber(businessId, 's-4')).toBe(2);
  });
});
