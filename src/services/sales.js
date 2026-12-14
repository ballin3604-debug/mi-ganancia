import { db, generateUUID } from './localDb';
import { supabase, isSupabaseConfigured } from './supabaseClient';
import {
  attachSaleItemBusinessIds,
  broadcastSyncEvent,
  buildOutboxOp,
  getLivePendingRecordIds,
  refreshOutboxState,
  safeSyncTable,
} from './syncEngine';
import { forceProductRefresh } from './products';
import { notifyIncomeChanges } from './expenses';
import { notifyBranchStock } from './branchStock';
import { calculateBaseQuantity, validateSellSelection } from '../utils/presentations';
import { canModifySaleByRole } from '../utils/saleWindow';
import { formatOrderServiceLabel, parseOrderService } from '../utils/orderService';
import { buildSaleNumberMap } from '../utils/saleNumbers';

function mapSale(s) {
  if (!s) return s;
  return {
    ...s,
    paymentMethod: s.payment_method,
    sellerName: s.seller_name || s.sellerName || '',
    clientName: s.client_name || s.clientName || '',
    clientNit: s.client_nit || s.clientNit || '',
    createdBy: s.created_by || s.createdBy || null,
    itemCount: s.item_count,
    montoEfectivo: s.monto_efectivo,
    montoQR: s.monto_qr,
    branchId: s.branch_id || null,
    customerId: s.customer_id || s.customerId || null,
    documentType: s.document_type || s.documentType || 'ticket',
    proformaNumber: s.proforma_number || s.proformaNumber || null,
    clientPhone: s.client_phone || s.clientPhone || '',
    clientAddress: s.client_address || s.clientAddress || '',
    saleNotes: s.sale_notes || s.saleNotes || '',
    status: s.status || 'completed',
    cancelledAt: s.cancelled_at || null,
    cancelledBy: s.cancelled_by || null,
    cancellationReason: s.cancellation_reason || '',
    stockReturned: s.stock_returned !== false,
    updatedAt: s.updated_at || null,
    createdAt: s.created_at ? { toDate: () => new Date(s.created_at) } : null,
  };
}

export function isSaleCancelled(sale) {
  return sale?.status === 'cancelled';
}

function mapSaleItem(item) {
  if (!item) return item;
  return {
    ...item,
    saleId: item.sale_id,
    productId: item.product_id,
    productName: item.product_name,
    productBrand: item.product_brand,
    presentation: item.presentation || '',
    presentationId: item.presentation_id || item.presentationId || null,
    presentationFactor: Number(item.presentation_factor || 1),
    variant: item.variant || '',
    supplierPrice: item.supplier_price ?? item.supplierPrice ?? null,
    imageUrl: item.image_url || item.imageUrl || '',
  };
}

function mapSaleChange(change) {
  if (!change) return change;
  return {
    ...change,
    saleId: change.sale_id,
    eventType: change.event_type,
    productId: change.product_id,
    productName: change.product_name || '',
    quantityBefore: change.quantity_before === null || change.quantity_before === undefined
      ? null
      : Number(change.quantity_before),
    quantityAfter: change.quantity_after === null || change.quantity_after === undefined
      ? null
      : Number(change.quantity_after),
    amountDelta: Number(change.amount_delta || 0),
    totalBefore: Number(change.total_before || 0),
    totalAfter: Number(change.total_after || 0),
    createdBy: change.created_by || null,
    branchId: change.branch_id || null,
    createdAt: change.created_at ? { toDate: () => new Date(change.created_at) } : null,
  };
}

const todaySalesListeners = new Set();
const allSalesListeners = new Set();
const saleItemsListeners = new Set();
const saleChangesListeners = new Set();

function notifyTodaySales(businessId) {
  getTodaySales(businessId).then((sales) => {
    todaySalesListeners.forEach((callback) => callback(sales));
  });
}

function notifyAllSales(businessId) {
  getSales(businessId).then((sales) => {
    allSalesListeners.forEach((callback) => callback(sales));
  });
}

function notifySaleItems(businessId) {
  getSaleItemsAll(businessId).then((items) => {
    saleItemsListeners.forEach((callback) => callback(items));
  });
}

function notifyOrderChanges(businessId) {
  getSaleChangesAll(businessId).then((changes) => {
    saleChangesListeners.forEach((callback) => callback(changes));
  });
}

function notifyLocalSalesSubscribers(businessId) {
  notifyTodaySales(businessId);
  notifyAllSales(businessId);
  notifySaleItems(businessId);
  notifyOrderChanges(businessId);
}

export function notifySaleChanges(businessId) {
  notifyLocalSalesSubscribers(businessId);
  broadcastSyncEvent?.(businessId);
}

export async function registerSale(
  businessId,
  userId,
  cartItems,
  clientName = '',
  clientNit = '',
  paymentMethod = 'cash',
  sellerName = '',
  extraFields = {}
) {
  if (!businessId || !Array.isArray(cartItems) || cartItems.length === 0) {
    throw new Error('La venta necesita un negocio y al menos un producto.');
  }
  cartItems.forEach((item) => {
    if (!item?.product?.id || item.product.business_id !== businessId) {
      throw new Error('El producto no pertenece al negocio de esta venta.');
    }
    validateSellSelection(item.product, item);
  });

  const saleId = generateUUID();
  const now = new Date().toISOString();
  // Sede operativa (Fase 1 sucursales): viaja en extraFields para no cambiar
  // la firma. El RPC no la conoce: se estampa en el servidor post-RPC.
  const branchId = extraFields.branchId || null;
  // Totales por PRESENTACIÓN: precio de la presentación × cantidad.
  // factor = unidades base por presentación (1 en unidad, N en paquete).
  // Si el carrito trae promociones, `netSubtotal`/`netUnitPrice` ya vienen
  // calculados por el motor: se registra el precio neto y el ahorro aparte.
  const unitPriceOf = (item) => Number(
    item.netUnitPrice ?? item.unitPrice ?? item.product.price
  );
  const subtotalOf = (item) => {
    if (item.netSubtotal !== undefined && item.netSubtotal !== null) return Number(item.netSubtotal);
    return unitPriceOf(item) * Number(item.quantity || 0);
  };
  const total = cartItems.reduce((sum, item) => sum + subtotalOf(item), 0);
  const discountTotal = Math.max(0, Number(extraFields.discountTotal || 0));
  const promotionDetails = Array.isArray(extraFields.promotionDetails) ? extraFields.promotionDetails : [];

  const localSale = {
    id: saleId,
    business_id: businessId,
    created_by: userId,
    seller_name: sellerName || '',
    client_name: clientName || '',
    client_nit: clientNit || '',
    customer_id: extraFields.customerId || null,
    document_type: extraFields.documentType === 'proforma' ? 'proforma' : 'ticket',
    proforma_number: extraFields.proformaNumber || null,
    client_phone: extraFields.clientPhone || '',
    client_address: extraFields.clientAddress || '',
    sale_notes: extraFields.saleNotes || '',
    payment_method: paymentMethod || 'cash',
    total,
    discount_total: discountTotal,
    promotion_details: promotionDetails,
    branch_id: branchId,
    item_count: cartItems.reduce((sum, item) => sum + Number(item.quantity) * Number(item.factor || 1), 0),
    created_at: now,
    client_generated_id: saleId,
    monto_efectivo: extraFields.montoEfectivo !== undefined ? Number(extraFields.montoEfectivo) : null,
    monto_qr: extraFields.montoQR !== undefined ? Number(extraFields.montoQR) : null,
    status: 'completed',
    updated_at: now,
    sync_status: 'local',
  };

  const p_items = cartItems.map((item) => {
    const supplierPrice = item.product.supplierPrice !== undefined && item.product.supplierPrice !== null
      ? Number(item.product.supplierPrice)
      : (item.product.supplier_price !== undefined && item.product.supplier_price !== null
        ? Number(item.product.supplier_price)
        : null);
    const factor = Number(item.factor || 1);

    return {
      product_id: item.product.id,
      product_name: item.product.name,
      product_brand: item.product.brand || '',
      category: item.product.category || 'Otros',
      quantity: Number(item.quantity),
      price: unitPriceOf(item),
      subtotal: subtotalOf(item),
      supplier_price: supplierPrice,
      presentation_id: item.presentationId || null,
      presentation: item.presLabel || '',
      presentation_factor: Number(item.factor),
      variant: item.variant || '',
    };
  });

  // Factores para la compensación de stock en el servidor (no se envían al RPC).
  const p_factors = cartItems.map((item) => ({
    product_id: item.product.id,
    quantity: Number(item.quantity),
    factor: Number(item.factor || 1),
    price: unitPriceOf(item),
    presentation: item.presLabel || '',
    presentation_id: item.presentationId || null,
    variant: item.variant || '',
  }));

  const outboxPayload = {
    business_id: businessId,
    client_name: clientName || 'S/N',
    client_nit: clientNit || '0',
    payment_method: paymentMethod || 'cash',
    total,
    p_items,
    p_factors,
    extraFields,
    client_generated_id: saleId,
    item_count: cartItems.reduce((sum, item) => sum + Number(item.quantity) * Number(item.factor || 1), 0),
    seller_name: sellerName || '',
    created_by: userId,
  };
  const operationType = cartItems.some((item) => !!item.presentationId)
    ? 'REGISTER_PRESENTATION_SALE'
    : 'REGISTER_SALE';
  const outboxOp = buildOutboxOp(operationType, outboxPayload, businessId, {
    userId,
    branchId,
    origin: 'offline',
  });

  // Sale + items + stock decrements + outbox entry all commit atomically:
  // either the whole sale is saved together with its sync entry, or none of
  // it is. Previously these were separate awaits with no transaction — a
  // crash mid-loop left a partial sale (mismatched items/stock) with no
  // outbox entry, and a retry after an enqueue failure created a duplicate
  // sale with stock decremented twice for the same physical transaction.
  const saleBranchId = extraFields.branchId || null;

  await db.transaction('rw', db.sales, db.sale_items, db.products, db.branch_stock, db.pending_operations, async () => {
    const hasBranchRows = saleBranchId
      ? (await db.branch_stock.where('business_id').equals(businessId).count()) > 0
      : false;
    await db.sales.put(localSale);

    for (const item of cartItems) {
      const itemId = generateUUID();
      const supplierPrice = item.product.supplierPrice !== undefined && item.product.supplierPrice !== null
        ? Number(item.product.supplierPrice)
        : (item.product.supplier_price !== undefined && item.product.supplier_price !== null
          ? Number(item.product.supplier_price)
          : null);
      const factor = Number(item.factor || 1);
      const unitPrice = unitPriceOf(item);
      const qty = Number(item.quantity);

      const localItem = {
        id: itemId,
        business_id: businessId,
        sale_id: saleId,
        product_id: item.product.id,
        product_name: item.product.name,
        product_brand: item.product.brand || '',
        category: item.product.category || '',
        image_url: item.product.imageData || '',
        quantity: qty,
        price: unitPrice,
        subtotal: subtotalOf(item),
        supplier_price: supplierPrice,
        presentation: item.presLabel || '',
        presentation_id: item.presentationId || null,
        presentation_factor: factor,
        variant: item.variant || '',
      };
      await db.sale_items.put(localItem);

      const prod = await db.products.get(item.product.id);
      if (!prod || prod.business_id !== businessId) {
        throw new Error('El producto ya no está disponible en este negocio.');
      }
      validateSellSelection(prod, item);
      const baseQty = calculateBaseQuantity(qty, factor);
      const currentStock = Number(prod.stock || 0);
      const branchManaged = !!(saleBranchId && hasBranchRows);
      let branchRow = null;
      let branchQty = 0;
      if (branchManaged) {
        branchRow = await db.branch_stock.get(`${saleBranchId}:${item.product.id}`);
        if (!branchRow || branchRow.business_id !== businessId || branchRow.branch_id !== saleBranchId) {
          throw new Error('No hay stock registrado para el producto en esta sucursal.');
        }
        branchQty = Number(branchRow.stock || 0);
        if (branchQty < baseQty) {
          throw new Error(`Stock insuficiente en la sucursal: quedan ${branchQty} unidades base.`);
        }
      } else if (currentStock < baseQty) {
        throw new Error(`Stock insuficiente de ${prod.name}: quedan ${currentStock} unidades base.`);
      }
      await db.products.update(item.product.id, {
        stock: currentStock - baseQty,
        updated_at: now
      });
      if (branchManaged) {
        await db.branch_stock.put({
          ...branchRow,
          stock: branchQty - baseQty,
          updated_at: now,
        });
        await syncProductStockFromBranches(item.product.id, now);
      }
    }

    await db.pending_operations.add(outboxOp);
  });

  // Refresh lists (after commit — side effects, not part of the atomic unit)
  notifySaleChanges(businessId);
  forceProductRefresh(businessId);
  notifyBranchStock(businessId);
  try {
    notifyIncomeChanges(businessId);
  } catch (err) {
    console.error('Error refreshing income local views:', err);
  }
  await refreshOutboxState(businessId);

  return saleId;
}

function normalizeEditLine(line) {
  const quantity = Number(line?.quantity);
  const price = Number(line?.price);
  const factor = Math.max(1, Number(line?.presentationFactor || 1));
  if (!line?.id || !line?.productId || !Number.isFinite(quantity) || quantity <= 0
      || !Number.isFinite(price) || price < 0 || !Number.isFinite(factor)) {
    throw new Error('Hay una línea del pedido con cantidad o precio inválido.');
  }
  return {
    id: line.id,
    productId: line.productId,
    productName: line.productName || 'Producto',
    productBrand: line.productBrand || '',
    category: line.category || 'Otros',
    imageUrl: line.imageUrl || '',
    quantity,
    price,
    supplierPrice: line.supplierPrice ?? line.supplier_price ?? null,
    presentation: line.presentation || '',
    presentationId: line.presentationId || null,
    presentationFactor: factor,
    variant: line.variant || '',
  };
}

function lineBaseQty(line) {
  return Number(line.quantity || 0) * Math.max(1, Number(line.presentationFactor || 1));
}

async function syncProductStockFromBranches(productId, now) {
  const rows = await db.branch_stock.where('product_id').equals(productId).toArray();
  const total = rows.reduce((sum, row) => sum + Number(row.stock || 0), 0);
  await db.products.update(productId, { stock: total, updated_at: now });
  return total;
}

function toServerOrderItem(line) {
  return {
    id: line.id,
    product_id: line.productId,
    product_name: line.productName,
    product_brand: line.productBrand || '',
    category: line.category || 'Otros',
    quantity: line.quantity,
    price: line.price,
    supplier_price: line.supplierPrice,
    presentation: line.presentation || '',
    presentation_id: line.presentationId || null,
    presentation_factor: line.presentationFactor,
    variant: line.variant || '',
  };
}

function toServerChangeEvent(event) {
  const { sync_status, ...rest } = event;
  return rest;
}

function buildOrderChange({
  businessId, saleId, eventType, line = null, quantityBefore = null,
  quantityAfter = null, amountDelta = 0, totalBefore, totalAfter,
  reason = '', userId, branchId, now,
}) {
  return {
    id: generateUUID(),
    business_id: businessId,
    sale_id: saleId,
    event_type: eventType,
    product_id: line?.productId || null,
    product_name: line?.productName || null,
    quantity_before: quantityBefore,
    quantity_after: quantityAfter,
    amount_delta: Number(amountDelta || 0),
    total_before: Number(totalBefore || 0),
    total_after: Number(totalAfter || 0),
    reason: reason || null,
    created_by: userId || null,
    branch_id: branchId || null,
    created_at: now,
    sync_status: 'local',
  };
}

async function resolveActorRole(userId, businessId, fallbackRole) {
  if (fallbackRole === 'cashier') return 'cashier';
  if (userId) {
    const profile = await db.profiles.get(userId);
    if (profile && profile.business_id === businessId) {
      return profile.role === 'cashier' ? 'cashier' : 'owner';
    }
  }
  if (fallbackRole === 'owner') return 'owner';
  return 'cashier';
}

async function assertSaleEditWindow(sale, userId, businessId, options, message) {
  const actorRole = await resolveActorRole(userId, businessId, options?.userRole);
  if (!canModifySaleByRole(sale, actorRole)) {
    throw new Error(message);
  }
}

export async function updateSale(businessId, userId, saleId, lines, options = {}) {
  if (!businessId || !saleId || !Array.isArray(lines) || lines.length === 0) {
    throw new Error('El pedido necesita al menos un producto.');
  }
  const reason = (options.reason || '').trim();
  const now = new Date().toISOString();
  const normalized = lines.map(normalizeEditLine);
  const uniqueIds = new Set(normalized.map((line) => line.id));
  if (uniqueIds.size !== normalized.length) {
    throw new Error('Hay productos repetidos en el pedido.');
  }

  let result;
  await db.transaction('rw', db.sales, db.sale_items, db.products, db.branch_stock, db.pending_operations, db.sale_changes, db.profiles, async () => {
    const sale = await db.sales.get(saleId);
    if (!sale || sale.business_id !== businessId) {
      throw new Error('El pedido ya no está disponible en este negocio.');
    }
    if (sale.status === 'cancelled') {
      throw new Error('Este pedido ya fue cancelado.');
    }
    await assertSaleEditWindow(
      sale,
      userId,
      businessId,
      options,
      'Pasaron más de 30 minutos desde el pedido; solo el dueño puede modificarlo.'
    );

    const existing = await db.sale_items.where('sale_id').equals(saleId).toArray();
    const existingById = new Map(existing.map((item) => [item.id, item]));
    const oldBaseByProduct = new Map();
    existing.forEach((item) => {
      if (!item.product_id) return;
      oldBaseByProduct.set(
        item.product_id,
        (oldBaseByProduct.get(item.product_id) || 0) + lineBaseQty(item)
      );
    });
    const newBaseByProduct = new Map();
    normalized.forEach((line) => {
      newBaseByProduct.set(
        line.productId,
        (newBaseByProduct.get(line.productId) || 0) + lineBaseQty(line)
      );
    });

    const productIds = new Set([...oldBaseByProduct.keys(), ...newBaseByProduct.keys()]);
    const productsById = {};
    for (const productId of productIds) {
      productsById[productId] = await db.products.get(productId);
    }

    const saleBranchId = sale.branch_id || null;
    const hasBranchRows = saleBranchId
      ? (await db.branch_stock.where('business_id').equals(businessId).count()) > 0
      : false;
    const branchManaged = !!(saleBranchId && hasBranchRows);

    for (const [productId, newBase] of newBaseByProduct.entries()) {
      const product = productsById[productId];
      if (!product || product.business_id !== businessId) {
        throw new Error('El producto ya no está disponible en este negocio.');
      }
      const oldBase = oldBaseByProduct.get(productId) || 0;
      if (branchManaged) {
        const row = await db.branch_stock.get(`${saleBranchId}:${productId}`);
        if (!row || row.business_id !== businessId || row.branch_id !== saleBranchId) {
          throw new Error('No hay stock registrado para el producto en esta sucursal.');
        }
        const branchAvailable = Number(row.stock || 0) + oldBase;
        if (newBase > branchAvailable + 0.0001) {
          throw new Error(`Stock insuficiente en la sucursal: quedan ${Math.max(0, branchAvailable)} unidades base.`);
        }
      } else {
        const available = Number(product.stock || 0) + oldBase;
        if (newBase > available + 0.0001) {
          throw new Error(`Stock insuficiente de ${product.name}: quedan ${Math.max(0, available)} unidades base.`);
        }
      }
    }

    const allProductIds = new Set([...oldBaseByProduct.keys(), ...newBaseByProduct.keys()]);
    for (const productId of allProductIds) {
      const product = productsById[productId];
      if (!product) continue;
      const oldBase = oldBaseByProduct.get(productId) || 0;
      const newBase = newBaseByProduct.get(productId) || 0;
      const delta = newBase - oldBase;
      if (Math.abs(delta) < 0.0001) continue;
      await db.products.update(productId, {
        stock: Number(product.stock || 0) - delta,
        updated_at: now,
      });
      if (branchManaged) {
        const row = await db.branch_stock.get(`${saleBranchId}:${productId}`);
        if (row) {
          await db.branch_stock.put({
            ...row,
            stock: Number(row.stock || 0) - delta,
            updated_at: now,
          });
          await syncProductStockFromBranches(productId, now);
        }
      }
    }

    const keepIds = new Set(normalized.map((line) => line.id));
    for (const oldItem of existing) {
      if (!keepIds.has(oldItem.id)) {
        await db.sale_items.delete(oldItem.id);
      }
    }

    const totalBefore = Number(sale.total || 0);
    const totalAfter = normalized.reduce((sum, line) => sum + line.quantity * line.price, 0);
    const itemCount = normalized.reduce((sum, line) => sum + lineBaseQty(line), 0);
    const currentClientName = String(sale.client_name || sale.clientName || '').trim();
    let nextClientName = '';

    if (options.service && typeof options.service === 'object') {
      const mode = options.service.mode === 'mesa'
        ? 'mesa'
        : options.service.mode === 'para_llevar' ? 'para_llevar' : '';
      const area = mode === 'mesa' ? String(options.service.area || '') : '';
      if (!mode) {
        throw new Error('Elige si el pedido es para llevar o para mesa.');
      }
      if (mode === 'mesa' && !['sala_comedor', 'patio_bar'].includes(area)) {
        throw new Error('Elige la zona de mesa: Sala Comedor o Patio Bar.');
      }
      const parsedCurrent = parseOrderService(currentClientName);
      const customerName = parsedCurrent?.customerName
        || (currentClientName && currentClientName.toUpperCase() !== 'S/N' && currentClientName.toLowerCase() !== 'consumidor final'
          ? currentClientName
          : '');
      const label = formatOrderServiceLabel(mode, area, customerName);
      if (label && label !== currentClientName) {
        nextClientName = label;
      }
    }

    const changes = [];

    for (const oldItem of existing) {
      if (keepIds.has(oldItem.id)) continue;
      changes.push(buildOrderChange({
        businessId, saleId, eventType: 'item_removed',
        line: {
          productId: oldItem.product_id,
          productName: oldItem.product_name,
        },
        quantityBefore: Number(oldItem.quantity || 0),
        quantityAfter: 0,
        amountDelta: -Number(oldItem.subtotal || 0),
        totalBefore, totalAfter, reason, userId, branchId: saleBranchId, now,
      }));
    }

    for (const line of normalized) {
      const oldItem = existingById.get(line.id);
      const item = {
        id: line.id,
        business_id: businessId,
        sale_id: saleId,
        product_id: line.productId,
        product_name: line.productName,
        product_brand: line.productBrand,
        category: line.category,
        image_url: line.imageUrl || oldItem?.image_url || '',
        quantity: line.quantity,
        price: line.price,
        subtotal: line.quantity * line.price,
        supplier_price: line.supplierPrice,
        presentation: line.presentation,
        presentation_id: line.presentationId,
        presentation_factor: line.presentationFactor,
        variant: line.variant,
      };
      await db.sale_items.put(item);

      if (!oldItem) {
        changes.push(buildOrderChange({
          businessId, saleId, eventType: 'item_added', line,
          quantityBefore: 0,
          quantityAfter: line.quantity,
          amountDelta: item.subtotal,
          totalBefore, totalAfter, reason, userId, branchId: saleBranchId, now,
        }));
      } else if (Number(oldItem.quantity) !== line.quantity) {
        const increased = line.quantity > Number(oldItem.quantity);
        changes.push(buildOrderChange({
          businessId, saleId,
          eventType: increased ? 'qty_increased' : 'qty_decreased',
          line,
          quantityBefore: Number(oldItem.quantity),
          quantityAfter: line.quantity,
          amountDelta: item.subtotal - Number(oldItem.subtotal || 0),
          totalBefore, totalAfter, reason, userId, branchId: saleBranchId, now,
        }));
      }
    }

    if (nextClientName) {
      changes.push(buildOrderChange({
        businessId, saleId, eventType: 'service_changed',
        line: { productName: nextClientName },
        amountDelta: 0,
        totalBefore, totalAfter, reason, userId, branchId: saleBranchId, now,
      }));
    }

    if (changes.length === 0) {
      throw new Error('No hiciste ningún cambio en el pedido.');
    }

    await db.sales.update(saleId, {
      total: totalAfter,
      item_count: Math.round(itemCount),
      status: 'completed',
      updated_at: now,
      ...(nextClientName ? { client_name: nextClientName } : {}),
    });

    for (const change of changes) {
      await db.sale_changes.put(change);
    }

    const outboxOp = buildOutboxOp('UPDATE_SALE', {
      sale_id: saleId,
      business_id: businessId,
      items: normalized.map(toServerOrderItem),
      events: changes.map(toServerChangeEvent),
      total: totalAfter,
      item_count: Math.round(itemCount),
      reason,
      actor: userId || null,
      branch_id: saleBranchId,
      affected_product_ids: [...allProductIds],
      ...(nextClientName ? { client_name: nextClientName } : {}),
    }, businessId, { userId, branchId: saleBranchId, origin: 'offline' });
    await db.pending_operations.add(outboxOp);

    result = { totalBefore, totalAfter, changes, clientName: nextClientName || currentClientName };
  });

  notifySaleChanges(businessId);
  forceProductRefresh(businessId);
  notifyBranchStock(businessId);
  try {
    notifyIncomeChanges(businessId);
  } catch (err) {
    console.error('Error refreshing income local views:', err);
  }
  await refreshOutboxState(businessId);
  return result;
}

export async function cancelSale(businessId, userId, saleId, options = {}) {
  if (!businessId || !saleId) {
    throw new Error('No se indicó qué pedido cancelar.');
  }
  const reason = (options.reason || '').trim();
  const restock = options.restock !== false;
  const now = new Date().toISOString();
  let result;
  await db.transaction('rw', db.sales, db.sale_items, db.products, db.branch_stock, db.pending_operations, db.sale_changes, db.profiles, async () => {
    const sale = await db.sales.get(saleId);
    if (!sale || sale.business_id !== businessId) {
      throw new Error('El pedido ya no está disponible en este negocio.');
    }
    if (sale.status === 'cancelled') {
      throw new Error('Este pedido ya fue cancelado.');
    }
    await assertSaleEditWindow(
      sale,
      userId,
      businessId,
      options,
      'Pasaron más de 30 minutos desde el pedido; solo el dueño puede cancelarlo.'
    );

    const items = await db.sale_items.where('sale_id').equals(saleId).toArray();
    const baseByProduct = new Map();
    items.forEach((item) => {
      if (!item.product_id) return;
      baseByProduct.set(
        item.product_id,
        (baseByProduct.get(item.product_id) || 0) + lineBaseQty(item)
      );
    });

    const saleBranchId = sale.branch_id || null;
    const hasBranchRows = saleBranchId
      ? (await db.branch_stock.where('business_id').equals(businessId).count()) > 0
      : false;
    const branchManaged = !!(saleBranchId && hasBranchRows);

    // Solo devuelve stock si se decidió que el producto sirve para vender.
    if (restock) {
      for (const [productId, baseQty] of baseByProduct.entries()) {
        const product = await db.products.get(productId);
        if (!product || product.business_id !== businessId) continue;
        await db.products.update(productId, {
          stock: Number(product.stock || 0) + baseQty,
          updated_at: now,
        });
        if (branchManaged) {
          const row = await db.branch_stock.get(`${saleBranchId}:${productId}`);
          if (row) {
            await db.branch_stock.put({
              ...row,
              stock: Number(row.stock || 0) + baseQty,
              updated_at: now,
            });
            await syncProductStockFromBranches(productId, now);
          }
        }
      }
    }

    const totalBefore = Number(sale.total || 0);
    const change = buildOrderChange({
      businessId, saleId, eventType: 'sale_cancelled',
      amountDelta: -totalBefore,
      totalBefore, totalAfter: 0,
      reason, userId, branchId: saleBranchId, now,
    });

    await db.sales.update(saleId, {
      status: 'cancelled',
      cancelled_at: now,
      cancelled_by: userId || null,
      cancellation_reason: reason || null,
      stock_returned: restock,
      updated_at: now,
    });
    await db.sale_changes.put(change);

    const outboxOp = buildOutboxOp('CANCEL_SALE', {
      sale_id: saleId,
      business_id: businessId,
      event: toServerChangeEvent(change),
      items: items.map((item) => ({ product_id: item.product_id })),
      reason,
      restock,
      actor: userId || null,
      branch_id: saleBranchId,
    }, businessId, { userId, branchId: saleBranchId, origin: 'offline' });
    await db.pending_operations.add(outboxOp);

    result = { totalBefore, change };
  });

  notifySaleChanges(businessId);
  forceProductRefresh(businessId);
  notifyBranchStock(businessId);
  try {
    notifyIncomeChanges(businessId);
  } catch (err) {
    console.error('Error refreshing income local views:', err);
  }
  await refreshOutboxState(businessId);
  return result;
}

export async function updateSalePaymentMethod(businessId, userId, saleId, paymentMethod, amounts = {}, options = {}) {
  if (!businessId || !saleId) {
    throw new Error('No se indicó qué venta actualizar.');
  }
  const method = String(paymentMethod || '').toLowerCase();
  if (!['cash', 'qr', 'mixto'].includes(method)) {
    throw new Error('Método de pago inválido.');
  }

  const now = new Date().toISOString();
  let result;
  await db.transaction('rw', db.sales, db.pending_operations, db.profiles, async () => {
    const sale = await db.sales.get(saleId);
    if (!sale || sale.business_id !== businessId) {
      throw new Error('La venta no está disponible en este negocio.');
    }
    if (sale.status === 'cancelled') {
      throw new Error('No se puede cambiar el pago de una venta cancelada.');
    }
    await assertSaleEditWindow(
      sale,
      userId,
      businessId,
      options,
      'Pasaron más de 30 minutos desde la venta; solo el dueño puede cambiar el método de pago.'
    );

    const total = Number(sale.total || 0);
    const montoEfectivo = method === 'mixto'
      ? Math.max(0, Number(amounts.montoEfectivo ?? 0))
      : method === 'cash'
        ? total
        : null;
    const montoQR = method === 'mixto'
      ? Math.max(0, Number(amounts.montoQR ?? 0))
      : method === 'qr'
        ? total
        : null;

    if (method === 'mixto' && Math.abs((montoEfectivo + montoQR) - total) > 0.01) {
      throw new Error('En pago mixto, efectivo + QR debe ser igual al total.');
    }

    await db.sales.update(saleId, {
      payment_method: method,
      monto_efectivo: montoEfectivo,
      monto_qr: montoQR,
      updated_at: now,
      sync_status: 'local',
    });

    const outboxOp = buildOutboxOp('UPDATE_SALE_PAYMENT', {
      sale_id: saleId,
      business_id: businessId,
      payment_method: method,
      monto_efectivo: montoEfectivo,
      monto_qr: montoQR,
      actor: userId || null,
    }, businessId, { userId, branchId: sale.branch_id || null, origin: 'offline' });
    await db.pending_operations.add(outboxOp);

    result = { saleId, paymentMethod: method, montoEfectivo, montoQR };
  });

  notifySaleChanges(businessId);
  try { notifyIncomeChanges(businessId); } catch (err) { console.error('Error refreshing income local views:', err); }
  await refreshOutboxState(businessId);
  return result;
}

export async function getTodaySales(businessId) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const sales = await db.sales.where('business_id').equals(businessId).toArray();
  // Filter today and sort desc
  return sales
    .filter((s) => new Date(s.created_at) >= today)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .map(mapSale);
}

export function subscribeToTodaySales(businessId, callback) {
  getTodaySales(businessId).then(callback).catch(console.error);
  todaySalesListeners.add(callback);
  return () => {
    todaySalesListeners.delete(callback);
  };
}

export async function getSales(businessId) {
  const sales = await db.sales.where('business_id').equals(businessId).toArray();
  // Sort desc
  return sales.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).map(mapSale);
}

export function subscribeToSales(businessId, callback) {
  getSales(businessId).then(callback).catch(console.error);
  allSalesListeners.add(callback);
  return () => {
    allSalesListeners.delete(callback);
  };
}

async function fetchPaginated(buildQuery, pageSize = 1000) {
  const rows = [];
  let from = 0;
  for (;;) {
    const { data, error } = await buildQuery(from, from + pageSize - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
    if (from > 500000) break;
  }
  return rows;
}

export async function syncSalesForDateRange(businessId, startISO, endISO) {
  if (!businessId || !startISO || !endISO || !isSupabaseConfigured || !supabase) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const start = new Date(`${startISO}T00:00:00`);
  const end = new Date(`${endISO}T23:59:59.999`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) return false;

  const sales = await fetchPaginated((from, to) => supabase
    .from('sales')
    .select('*')
    .eq('business_id', businessId)
    .gte('created_at', start.toISOString())
    .lte('created_at', end.toISOString())
    .order('created_at', { ascending: true })
    .order('id', { ascending: true })
    .range(from, to));

  const livePendingIds = await getLivePendingRecordIds();
  const isRangeSale = (item) => {
    if (item.business_id !== businessId) return false;
    const d = item.created_at ? new Date(item.created_at) : null;
    return !!d && d >= start && d <= end;
  };
  await safeSyncTable(db.sales, sales, (item) => livePendingIds.has(item.id), isRangeSale);

  const saleIds = sales.map((s) => s.id).filter(Boolean);
  if (saleIds.length > 0) {
    const itemChunks = [];
    for (let i = 0; i < saleIds.length; i += 150) {
      const chunk = saleIds.slice(i, i + 150);
      const chunkItems = await fetchPaginated((from, to) => supabase
        .from('sale_items')
        .select('*')
        .in('sale_id', chunk)
        .order('id', { ascending: true })
        .range(from, to));
      itemChunks.push(...chunkItems);
    }
    const scopedItems = attachSaleItemBusinessIds(sales, itemChunks);
    const saleIdSet = new Set(saleIds);
    await safeSyncTable(
      db.sale_items,
      scopedItems,
      (item) => livePendingIds.has(item.sale_id),
      (item) => saleIdSet.has(item.sale_id)
    );
  }

  notifySaleChanges(businessId);
  return true;
}

export async function syncSalesForDate(businessId, isoDate) {
  if (!isoDate) return false;
  return syncSalesForDateRange(businessId, isoDate, isoDate);
}

export async function getSaleItemsAll(businessId) {
  const items = await db.sale_items.where('business_id').equals(businessId).toArray();
  return items.map(mapSaleItem);
}

export function subscribeToSaleItems(businessId, callback) {
  getSaleItemsAll(businessId).then(callback).catch(console.error);
  saleItemsListeners.add(callback);
  return () => {
    saleItemsListeners.delete(callback);
  };
}

export async function getSaleItems(businessId, saleId) {
  const items = await db.sale_items.where('sale_id').equals(saleId).toArray();
  // Filter by businessId as well
  return items.filter((i) => i.business_id === businessId).map(mapSaleItem);
}

export async function getSaleById(businessId, saleId) {
  const sale = await db.sales.get(saleId);
  if (!sale || sale.business_id !== businessId) return null;
  return mapSale(sale);
}

export async function getNextProformaNumber(businessId) {
  if (!businessId) return 'PF-0001';
  const rows = await db.sales.where('business_id').equals(businessId).toArray();
  let maxNum = 0;
  let proformaCount = 0;
  for (const row of rows) {
    const isProf = row.document_type === 'proforma' || !!row.proforma_number;
    if (isProf) proformaCount += 1;
    const match = String(row.proforma_number || '').match(/(\d+)/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  const next = Math.max(maxNum, proformaCount) + 1;
  return `PF-${String(next).padStart(4, '0')}`;
}

export async function getSaleNumber(businessId, saleId) {
  if (!businessId || !saleId) return null;
  const [sales, arqueos, branches] = await Promise.all([
    db.sales.where('business_id').equals(businessId).toArray(),
    db.cash_arqueos ? db.cash_arqueos.where('business_id').equals(businessId).toArray() : Promise.resolve([]),
    db.branches ? db.branches.where('business_id').equals(businessId).toArray() : Promise.resolve([]),
  ]);
  const mainBranch = branches.find((b) => b.is_main || b.isMain) || branches[0] || null;
  const numbers = buildSaleNumberMap(sales, arqueos, { mainBranchId: mainBranch?.id || null });
  return numbers[saleId] || null;
}

export async function getSaleChangesAll(businessId) {
  if (!businessId || !db.sale_changes) return [];
  const changes = await db.sale_changes.where('business_id').equals(businessId).toArray();
  return changes
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .map(mapSaleChange);
}

export async function getTodaySaleChanges(businessId) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const changes = await getSaleChangesAll(businessId);
  return changes.filter((change) => {
    const d = change.createdAt?.toDate ? change.createdAt.toDate() : new Date(change.created_at);
    return d >= today;
  });
}

export function subscribeToSaleChanges(businessId, callback) {
  getSaleChangesAll(businessId).then(callback).catch(console.error);
  saleChangesListeners.add(callback);
  return () => {
    saleChangesListeners.delete(callback);
  };
}

export async function exportDetailedCSV(businessId) {
  const sales = (await getSales(businessId)).filter((sale) => sale.status !== 'cancelled');
  const items = await getSaleItemsAll(businessId);

  const itemsBySale = {};
  items.forEach((item) => {
    if (!itemsBySale[item.saleId]) itemsBySale[item.saleId] = [];
    itemsBySale[item.saleId].push(item);
  });

  const rows = [];
  rows.push([
    'Fecha', 'Hora', 'Vendedor', 'Cliente', 'Método de pago',
    'Producto', 'Cantidad', 'Precio unitario', 'Subtotal', 'Total venta'
  ].join(','));

  sales.forEach((sale) => {
    const date = sale.createdAt?.toDate ? sale.createdAt.toDate() : new Date();
    const fechaStr = date.toLocaleDateString('es-BO');
    const horaStr = date.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' });
    const saleItems = itemsBySale[sale.id] || [];

    if (saleItems.length === 0) {
      rows.push([
        fechaStr, horaStr,
        `"${sale.sellerName || ''}"`,
        `"${sale.clientName || ''}"`,
        sale.paymentMethod || '',
        '', '', '', '',
        sale.total || 0
      ].join(','));
    } else {
      saleItems.forEach((item, idx) => {
        const pres = item.presentation ? ` [${item.presentation}]` : '';
        rows.push([
          fechaStr, horaStr,
          `"${sale.sellerName || ''}"`,
          `"${sale.clientName || ''}"`,
          sale.paymentMethod || '',
          `"${(item.productName || '') + pres}"`,
          item.quantity || 0,
          item.price || 0,
          item.subtotal || 0,
          idx === 0 ? (sale.total || 0) : ''
        ].join(','));
      });
    }
  });

  const csv = rows.join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ventas_${new Date().toISOString().split('T')[0]}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

if (typeof window !== 'undefined') {
  window.addEventListener('tuganancia-cache-synced', (e) => {
    if (e.detail && e.detail.businessId) {
      notifyLocalSalesSubscribers(e.detail.businessId);
    }
  });
}
