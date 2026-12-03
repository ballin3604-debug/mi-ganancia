import { db, generateUUID } from './localDb';
import { buildOutboxOp, refreshOutboxState } from './syncEngine';

export const DEFAULT_SUPPLY_CATEGORIES = ['Insumos', 'Limpieza', 'Empaques', 'Bebidas', 'Otros'];

function mapSupply(s) {
  if (!s) return s;
  return {
    ...s,
    unitLabel: s.unit_label || s.unit || 'Unidad',
    minStock: s.min_stock,
    packageSize: s.package_size !== undefined && s.package_size !== null ? Number(s.package_size) : null,
    packageLabel: s.package_label || '',
    imageData: s.image_url || '',
    lastPurchasePackagePrice: s.last_purchase_package_price !== undefined && s.last_purchase_package_price !== null
      ? Number(s.last_purchase_package_price)
      : null,
    lastPurchasePackageFactor: s.last_purchase_package_factor !== undefined && s.last_purchase_package_factor !== null
      ? Number(s.last_purchase_package_factor)
      : null,
    lastPurchaseSupplier: s.last_purchase_supplier || '',
    lastPurchaseProformaNumber: s.last_purchase_proforma_number || '',
    lastPurchaseAt: s.last_purchase_at || null,
    createdAt: s.created_at ? { toDate: () => new Date(s.created_at) } : null,
    updatedAt: s.updated_at ? { toDate: () => new Date(s.updated_at) } : null,
  };
}

function mapSupplyReplenishment(r) {
  if (!r) return r;
  return {
    ...r,
    supplyId: r.supply_id,
    supplyName: r.supply_name,
    supplierPrice: r.supplier_price,
    additionalExpenses: r.additional_expenses,
    extraCosts: Array.isArray(r.extra_costs) ? r.extra_costs : [],
    totalCost: r.total_cost,
    expiryDate: r.expiry_date,
    purchaseUnitType: r.purchase_unit_type,
    packageSize: r.package_size,
    packageCount: r.package_count,
    packagePrice: r.package_price !== undefined && r.package_price !== null ? Number(r.package_price) : null,
    proformaReceivedBy: r.proforma_received_by || '',
    proformaDiscount: Number(r.proforma_discount || 0),
    proformaId: r.proforma_id || null,
    proformaNumber: r.proforma_number || '',
    proformaDate: r.proforma_date || '',
    proformaDocType: r.proforma_doc_type || '',
    proformaNotes: r.proforma_notes || '',
    proformaExtraCosts: Array.isArray(r.proforma_extra_costs) ? r.proforma_extra_costs : [],
    proformaExtraTotal: Number(r.proforma_extra_total || 0),
    lotCode: r.lot_code || '',
    lineNumber: r.line_number !== undefined && r.line_number !== null ? Number(r.line_number) : null,
    presentationName: r.presentation_name || '',
    branchId: r.branch_id || null,
    branchName: r.branch_name || '',
    isSupply: true,
    createdAt: r.created_at ? { toDate: () => new Date(r.created_at) } : null,
  };
}

const supplyListeners = new Set();
const supplyReplenishmentListeners = new Set();

export function notifySupplyChanges(businessId) {
  getSupplies(businessId).then((items) => {
    supplyListeners.forEach((callback) => callback(items));
  }).catch(console.error);
}

function notifySupplyReplenishmentChanges(businessId) {
  getSupplyReplenishments(businessId).then((items) => {
    supplyReplenishmentListeners.forEach((callback) => callback(items));
  }).catch(console.error);
}

export async function getSupplies(businessId) {
  const rows = await db.supplies.where('business_id').equals(businessId).toArray();
  return rows.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))).map(mapSupply);
}

export function subscribeToSupplies(businessId, callback) {
  getSupplies(businessId).then(callback).catch(console.error);
  supplyListeners.add(callback);
  return () => { supplyListeners.delete(callback); };
}

export async function getSupplyReplenishments(businessId) {
  const rows = await db.supply_replenishments.where('business_id').equals(businessId).toArray();
  return rows
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .map(mapSupplyReplenishment);
}

export function subscribeToSupplyReplenishments(businessId, callback) {
  getSupplyReplenishments(businessId).then(callback).catch(console.error);
  supplyReplenishmentListeners.add(callback);
  return () => { supplyReplenishmentListeners.delete(callback); };
}

export async function addSupply(businessId, data) {
  const id = generateUUID();
  const now = new Date().toISOString();
  const localObj = {
    id,
    business_id: businessId,
    name: String(data.name || '').trim(),
    category: data.category || 'Insumos',
    description: String(data.description || '').trim(),
    stock: Number(data.stock || 0),
    min_stock: Number(data.minStock ?? data.min_stock ?? 5),
    unit: data.unit || 'Unidad',
    unit_label: String(data.unitLabel || data.unit_label || data.unit || 'Unidad').trim() || 'Unidad',
    package_size: data.packageSize !== undefined && data.packageSize !== null && data.packageSize !== ''
      ? Number(data.packageSize)
      : null,
    package_label: String(data.packageLabel || data.package_label || '').trim() || null,
    image_url: data.imageData || data.image_url || '',
    last_purchase_package_price: data.lastPurchasePackagePrice !== undefined && data.lastPurchasePackagePrice !== null
      ? Number(data.lastPurchasePackagePrice)
      : null,
    last_purchase_package_factor: data.lastPurchasePackageFactor !== undefined && data.lastPurchasePackageFactor !== null
      ? Number(data.lastPurchasePackageFactor)
      : null,
    last_purchase_supplier: String(data.lastPurchaseSupplier || '').trim() || null,
    last_purchase_proforma_number: String(data.lastPurchaseProformaNumber || '').trim() || null,
    last_purchase_at: data.lastPurchaseAt || null,
    created_at: now,
    updated_at: now,
  };

  const outboxOp = buildOutboxOp('ADD_SUPPLY', localObj, businessId);
  await db.transaction('rw', db.supplies, db.pending_operations, async () => {
    await db.supplies.put(localObj);
    await db.pending_operations.add(outboxOp);
  });
  notifySupplyChanges(businessId);
  await refreshOutboxState(businessId);
  return mapSupply(localObj);
}

export async function updateSupply(supplyId, data) {
  const existing = await db.supplies.get(supplyId);
  if (!existing) throw new Error('Insumo no encontrado en la caché local.');
  const now = new Date().toISOString();
  const updateData = {
    name: data.name !== undefined ? String(data.name).trim() : existing.name,
    category: data.category !== undefined ? (data.category || 'Insumos') : existing.category,
    description: data.description !== undefined ? String(data.description || '').trim() : existing.description,
    stock: data.stock !== undefined ? Number(data.stock) : existing.stock,
    min_stock: data.minStock !== undefined ? Number(data.minStock || 5) : existing.min_stock,
    unit: data.unit !== undefined ? (data.unit || 'Unidad') : existing.unit,
    unit_label: data.unitLabel !== undefined ? (String(data.unitLabel || '').trim() || 'Unidad') : existing.unit_label,
    package_size: data.packageSize !== undefined
      ? (data.packageSize !== '' && data.packageSize !== null ? Number(data.packageSize) : null)
      : existing.package_size,
    package_label: data.packageLabel !== undefined
      ? (String(data.packageLabel || '').trim() || null)
      : existing.package_label,
    image_url: data.imageData !== undefined ? (data.imageData || '') : existing.image_url,
    updated_at: now,
  };

  if (data.lastPurchasePackagePrice !== undefined) {
    updateData.last_purchase_package_price = data.lastPurchasePackagePrice !== null && data.lastPurchasePackagePrice !== ''
      ? Number(data.lastPurchasePackagePrice)
      : null;
  }
  if (data.lastPurchasePackageFactor !== undefined) {
    updateData.last_purchase_package_factor = data.lastPurchasePackageFactor !== null && data.lastPurchasePackageFactor !== ''
      ? Number(data.lastPurchasePackageFactor)
      : null;
  }
  if (data.lastPurchaseSupplier !== undefined) {
    updateData.last_purchase_supplier = String(data.lastPurchaseSupplier || '').trim() || null;
  }
  if (data.lastPurchaseProformaNumber !== undefined) {
    updateData.last_purchase_proforma_number = String(data.lastPurchaseProformaNumber || '').trim() || null;
  }
  if (data.lastPurchaseAt !== undefined) {
    updateData.last_purchase_at = data.lastPurchaseAt || null;
  }

  const outboxOp = buildOutboxOp('UPDATE_SUPPLY', { id: supplyId, ...updateData }, existing.business_id);
  await db.transaction('rw', db.supplies, db.pending_operations, async () => {
    await db.supplies.update(supplyId, updateData);
    await db.pending_operations.add(outboxOp);
  });
  notifySupplyChanges(existing.business_id);
  await refreshOutboxState(existing.business_id);
  return mapSupply({ ...existing, ...updateData });
}

export async function deleteSupply(supplyId) {
  const existing = await db.supplies.get(supplyId);
  if (!existing) return;
  const outboxOp = buildOutboxOp('DELETE_SUPPLY', { id: supplyId }, existing.business_id);
  await db.transaction('rw', db.supplies, db.pending_operations, async () => {
    await db.supplies.delete(supplyId);
    await db.pending_operations.add(outboxOp);
  });
  notifySupplyChanges(existing.business_id);
  await refreshOutboxState(existing.business_id);
}

export async function addSupplyReplenishment(businessId, data) {
  const id = generateUUID();
  const now = new Date().toISOString();
  const qty = Number(data.quantity || 0);
  const baseSupplierPrice = Number(data.supplierPrice || 0);

  let rawExtraCosts = Array.isArray(data.extraCosts) ? data.extraCosts : [];
  const extraCosts = rawExtraCosts
    .map((item) => ({ concept: String(item.concept || 'Otros').trim(), amount: Number(item.amount || 0) }))
    .filter((item) => item.concept && item.amount > 0);
  const totalExtra = extraCosts.reduce((sum, item) => sum + item.amount, 0);
  const totalCost = Math.max(0, (baseSupplierPrice * qty) + totalExtra - Math.max(0, Number(data.discountAmount || 0)));

  const row = {
    id,
    business_id: businessId,
    supply_id: data.supplyId,
    supply_name: data.supplyName,
    supplier: String(data.supplier || '').trim(),
    quantity: qty,
    supplier_price: baseSupplierPrice,
    package_price: data.packagePrice !== undefined && data.packagePrice !== null && data.packagePrice !== ''
      ? Number(data.packagePrice)
      : null,
    extra_costs: extraCosts,
    additional_expenses: totalExtra,
    total_cost: totalCost,
    expiry_date: data.expiryDate || null,
    purchase_unit_type: data.purchaseUnitType || 'unit',
    package_size: data.purchaseUnitType === 'package' && data.packageSize ? Number(data.packageSize) : null,
    package_count: data.purchaseUnitType === 'package' && data.packageQty !== undefined && data.packageQty !== null
      ? Number(data.packageQty)
      : (data.purchaseUnitType === 'package' && data.packageCount ? Number(data.packageCount) : null),
    proforma_id: data.proformaId || null,
    proforma_number: data.proformaNumber || null,
    proforma_date: data.proformaDate || null,
    proforma_doc_type: data.proformaDocType || null,
    proforma_notes: data.proformaNotes || null,
    proforma_received_by: data.proformaReceivedBy || null,
    proforma_discount: data.proformaDiscount !== undefined ? Number(data.proformaDiscount) : 0,
    proforma_extra_costs: data.proformaExtraCosts || [],
    proforma_extra_total: data.proformaExtraTotal !== undefined ? Number(data.proformaExtraTotal) : 0,
    lot_code: data.lotCode || null,
    line_number: data.lineNumber !== undefined ? Number(data.lineNumber) : null,
    presentation_name: data.presentationName || null,
    branch_id: data.branchId || null,
    branch_name: data.branchName || null,
    created_at: now,
  };

  const outboxOp = buildOutboxOp('ADD_SUPPLY_REPLENISHMENT', row, businessId);
  await db.transaction('rw', db.supply_replenishments, db.pending_operations, async () => {
    await db.supply_replenishments.put(row);
    await db.pending_operations.add(outboxOp);
  });
  notifySupplyReplenishmentChanges(businessId);
  await refreshOutboxState(businessId);
  return mapSupplyReplenishment(row);
}

export async function updateSupplyReplenishment(replenishmentId, data) {
  const existing = await db.supply_replenishments.get(replenishmentId);
  if (!existing) throw new Error('No encontramos esa compra de insumo.');
  const updateData = { ...data };
  delete updateData.id;
  delete updateData.business_id;

  const outboxOp = buildOutboxOp('UPDATE_SUPPLY_REPLENISHMENT', { id: replenishmentId, ...updateData }, existing.business_id);
  await db.transaction('rw', db.supply_replenishments, db.pending_operations, async () => {
    await db.supply_replenishments.update(replenishmentId, updateData);
    await db.pending_operations.add(outboxOp);
  });
  notifySupplyReplenishmentChanges(existing.business_id);
  await refreshOutboxState(existing.business_id);
  return mapSupplyReplenishment({ ...existing, ...updateData });
}

export function forceSupplyRefresh(businessId) {
  notifySupplyChanges(businessId);
  notifySupplyReplenishmentChanges(businessId);
}

if (typeof window !== 'undefined') {
  window.addEventListener('tuganancia-cache-synced', (e) => {
    if (e.detail && e.detail.businessId) {
      forceSupplyRefresh(e.detail.businessId);
    }
  });
}
