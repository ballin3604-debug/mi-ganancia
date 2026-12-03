import { db, generateUUID } from './localDb';
import { addProduct, addReplenishment, updateReplenishment } from './products';
import { addPurchasePriceAlert } from './purchasePriceAlerts';
import { adjustPurchaseStock, applyPurchaseStock, setBranchStock } from './branchStock';
import { addSupplyReplenishment, updateSupply } from './supplies';
import { addExpense } from './expenses';

export const PROFORMA_DOC_TYPES = ['Proforma', 'Factura', 'Recibo', 'Nota de entrega'];

const DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function roundMoney(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function roundUnitCost(value) {
  return Math.round((Number(value) || 0) * 1e6) / 1e6;
}

function normalizeText(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export function cleanProformaExtraCosts(extraCosts) {
  return (Array.isArray(extraCosts) ? extraCosts : [])
    .map((row) => ({
      concept: String(row?.concept || '').trim(),
      amount: roundMoney(row?.amount),
    }))
    .filter((row) => row.concept && row.amount > 0);
}

export function getProformaItemFactor(item) {
  const factor = Number(item?.packageFactor ?? item?.factor ?? 0);
  return Number.isFinite(factor) && factor >= 1 ? factor : 1;
}

function hasPackageQuantity(item) {
  return item?.packageQty !== undefined && item?.packageQty !== null && item?.packageQty !== '';
}

export function getProformaItemPackageQty(item) {
  if (hasPackageQuantity(item)) {
    const quantity = Number(item.packageQty);
    return Number.isFinite(quantity) ? Math.max(0, quantity) : 0;
  }
  return Math.max(0, Math.floor(Number(item?.packCount || 0)));
}

export function getProformaItemLooseUnits(item) {
  const loose = Number(item?.looseUnits || 0);
  return Number.isFinite(loose) ? Math.max(0, loose) : 0;
}

export function getProformaItemQuantity(item) {
  const factor = getProformaItemFactor(item);
  return getProformaItemPackageQty(item) * factor + getProformaItemLooseUnits(item);
}

export function getProformaItemPackagePrice(item) {
  if (item?.packagePrice !== undefined && item?.packagePrice !== null && item?.packagePrice !== '') {
    const price = Number(item.packagePrice);
    return Number.isFinite(price) ? Math.max(0, price) : 0;
  }
  const factor = getProformaItemFactor(item);
  const input = Number(item?.costInput || 0);
  if (!Number.isFinite(input) || input <= 0) return 0;
  return item?.costMode === 'package' ? input : input * factor;
}

export function getProformaItemUnitCost(item) {
  const factor = getProformaItemFactor(item);
  const packagePrice = getProformaItemPackagePrice(item);
  if (factor > 0) return packagePrice / factor;
  return packagePrice;
}

export function getProductCurrentPackagePrice(product, factor = 1) {
  const safeFactor = Number(factor) > 0 ? Number(factor) : 1;
  const unitCost = Number(product?.supplier_price ?? product?.supplierPrice ?? 0);
  if (unitCost > 0) return Math.round(unitCost * safeFactor);

  const lastPrice = Number(product?.last_purchase_package_price ?? product?.lastPurchasePackagePrice ?? 0);
  if (lastPrice > 0) {
    const lastFactor = Number(product?.last_purchase_package_factor ?? product?.lastPurchasePackageFactor ?? 0);
    const normalized = lastFactor > 0 && lastFactor !== safeFactor
      ? (lastPrice / lastFactor) * safeFactor
      : lastPrice;
    return Math.round(normalized);
  }
  return 0;
}

export function computeProformaItem(item, extraShare = 0, discountShare = 0) {
  const factor = getProformaItemFactor(item);
  const packageQty = getProformaItemPackageQty(item);
  const looseUnits = getProformaItemLooseUnits(item);
  const quantity = packageQty * factor + looseUnits;
  const packagePrice = getProformaItemPackagePrice(item);
  const unitCost = factor > 0 ? packagePrice / factor : packagePrice;
  const baseCost = roundMoney(packageQty * packagePrice + looseUnits * unitCost);
  const extra = roundMoney(extraShare);
  const discount = roundMoney(discountShare);
  const totalCost = Math.max(0, roundMoney(baseCost + extra - discount));
  const unitRealCost = quantity > 0 ? totalCost / quantity : 0;
  const salePrice = Number(item?.salePrice || 0);
  const marginAmount = salePrice - unitRealCost;
  const marginPct = salePrice > 0 ? (marginAmount / salePrice) * 100 : 0;
  return {
    factor,
    packCount: packageQty,
    packageQty,
    looseUnits,
    quantity,
    unitCost,
    packagePrice,
    baseCost,
    extra,
    discount,
    totalCost,
    unitRealCost,
    salePrice,
    marginAmount,
    marginPct,
  };
}

export function allocateAmountByWeights(total, weights = []) {
  const amount = roundMoney(total);
  const count = weights.length;
  if (count === 0) return [];
  if (!(amount > 0)) return weights.map(() => 0);

  const safeWeights = weights.map((weight) => Math.max(0, Number(weight) || 0));
  const weightTotal = safeWeights.reduce((sum, weight) => sum + weight, 0);

  if (!(weightTotal > 0)) {
    const base = Math.floor((amount / count) * 100) / 100;
    const result = weights.map(() => base);
    result[result.length - 1] = roundMoney(amount - base * (count - 1));
    return result;
  }

  let assigned = 0;
  return safeWeights.map((weight, index) => {
    if (index === count - 1) return roundMoney(amount - assigned);
    const share = Math.floor(((amount * weight) / weightTotal) * 100) / 100;
    assigned = roundMoney(assigned + share);
    return share;
  });
}

export function buildProformaExtraShares(extraCosts, baseCosts) {
  const clean = cleanProformaExtraCosts(extraCosts);
  const rowsByItem = baseCosts.map(() => []);

  clean.forEach((extra) => {
    const shares = allocateAmountByWeights(extra.amount, baseCosts);
    shares.forEach((amount, index) => {
      if (amount > 0) rowsByItem[index].push({ concept: extra.concept, amount });
    });
  });

  return rowsByItem.map((rows) => ({
    costs: rows,
    total: roundMoney(rows.reduce((sum, row) => sum + row.amount, 0)),
  }));
}

export function buildProformaDiscountShares(discount, baseCosts = []) {
  const amount = roundMoney(discount);
  if (!(amount > 0)) return baseCosts.map(() => 0);
  return allocateAmountByWeights(amount, baseCosts);
}

export function getProformaMerchandiseTotal(items = []) {
  return roundMoney((items || []).reduce((sum, item) => sum + computeProformaItem(item).baseCost, 0));
}

export function getProformaDiscountAmount(items = [], discount = 0) {
  const merchandiseTotal = getProformaMerchandiseTotal(items);
  return roundMoney(Math.min(Math.max(0, Number(discount) || 0), merchandiseTotal));
}

export function validateProformaDraft({ header, items, requireExpiry = false }) {
  const errors = [];
  if (!String(header?.number || '').trim()) errors.push('Escribí el número de la proforma.');
  if (!header?.date) errors.push('Elegí la fecha de la proforma.');
  if (!Array.isArray(items) || items.length === 0) errors.push('Agregá al menos un producto o insumo a la proforma.');

  (items || []).forEach((item, index) => {
    const isSupply = !!item?.isSupply;
    const label = String(item?.productName || item?.supplyName || item?.newProduct?.name || `${isSupply ? 'Insumo' : 'Producto'} ${index + 1}`).trim();
    if (isSupply) {
      if (!item?.supplyId) errors.push(`${label}: elegí un insumo.`);
    } else if (!item?.productId && !item?.isNewProduct) {
      errors.push(`${label}: elegí un producto.`);
    }
    if (item?.presentationKey === 'custom' && getProformaItemFactor(item) <= 1) {
      errors.push(`${label}: indicá cuántas unidades trae la presentación.`);
    }
    if (getProformaItemFactor(item) <= 0) errors.push(`${label}: las unidades por caja deben ser mayores a 0.`);
    if (getProformaItemPackageQty(item) <= 0) errors.push(`${label}: la cantidad de paquetes/cajas debe ser mayor a 0.`);
    if (!(getProformaItemPackagePrice(item) > 0)) errors.push(`${label}: el precio de compra por caja debe ser mayor a 0.`);
    if (!isSupply && !(Number(item?.salePrice) > 0)) errors.push(`${label}: el precio de venta debe ser mayor a 0.`);
    const noExpiry = !!item?.noExpiry || !!item?.withoutExpiry;
    if (!isSupply && requireExpiry && !noExpiry && !item?.expiryDate) errors.push(`${label}: cargá la fecha de vencimiento del lote.`);
  });

  return errors;
}

export function suggestProformaNumber(replenishments = [], date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const period = `${year}${month}`;
  let max = 0;
  (replenishments || []).forEach((row) => {
    const match = /^PRF-(\d{4})(\d{2})-(\d+)$/i.exec(String(row?.proformaNumber || '').trim());
    if (match && `${match[1]}${match[2]}` === period) {
      max = Math.max(max, Number(match[3]));
    }
  });
  return `PRF-${period}-${String(max + 1).padStart(4, '0')}`;
}

export function groupReplenishmentsByProforma(replenishments = [], supplyReplenishments = []) {
  const groups = new Map();

  const ingest = (row, { isSupply = false } = {}) => {
    if (!row?.proformaId) return;
    let group = groups.get(row.proformaId);
    if (!group) {
      group = {
        id: row.proformaId,
        number: '',
        date: '',
        supplier: '',
        docType: '',
        notes: '',
        branchId: null,
        branchName: '',
        extraCosts: [],
        extraTotal: 0,
        discount: 0,
        receivedBy: '',
        createdAt: null,
        items: [],
      };
      groups.set(row.proformaId, group);
    }

    if (!group.number && row.proformaNumber) group.number = row.proformaNumber;
    if (!group.date && row.proformaDate) group.date = row.proformaDate;
    if (!group.supplier && row.supplier) group.supplier = row.supplier;
    if (!group.docType && row.proformaDocType) group.docType = row.proformaDocType;
    if (!group.notes && row.proformaNotes) group.notes = row.proformaNotes;
    if (!group.branchId && row.branchId) group.branchId = row.branchId;
    if (!group.branchName && row.branchName) group.branchName = row.branchName;
    if (group.extraCosts.length === 0 && Array.isArray(row.proformaExtraCosts) && row.proformaExtraCosts.length > 0) {
      group.extraCosts = row.proformaExtraCosts;
    }
    if (!group.extraTotal && Number(row.proformaExtraTotal || 0) > 0) {
      group.extraTotal = Number(row.proformaExtraTotal || 0);
    }
    if (!group.discount && Number(row.proformaDiscount || 0) > 0) {
      group.discount = Number(row.proformaDiscount || 0);
    }
    if (!group.receivedBy && row.proformaReceivedBy) {
      group.receivedBy = row.proformaReceivedBy;
    }
    if (!group.createdAt && row.createdAt) {
      group.createdAt = row.createdAt?.toDate ? row.createdAt.toDate() : new Date(row.createdAt);
    }

    const normalized = isSupply
      ? {
        ...row,
        isSupply: true,
        supplyId: row.supplyId || row.supply_id || null,
        productId: null,
        productName: row.supplyName || row.supply_name || row.productName || 'Insumo',
        salePrice: Number(row.salePrice || 0),
      }
      : { ...row, isSupply: false };

    group.items.push(normalized);
  };

  (replenishments || []).forEach((row) => ingest(row, { isSupply: !!row?.isSupply }));
  (supplyReplenishments || []).forEach((row) => ingest(row, { isSupply: true }));

  return [...groups.values()].map((group) => {
    const items = group.items
      .slice()
      .sort((a, b) => {
        const lineA = Number(a.lineNumber || 0);
        const lineB = Number(b.lineNumber || 0);
        if (lineA !== lineB) return lineA - lineB;
        const dateA = a.createdAt?.toDate ? a.createdAt.toDate().getTime() : new Date(a.createdAt || 0).getTime();
        const dateB = b.createdAt?.toDate ? b.createdAt.toDate().getTime() : new Date(b.createdAt || 0).getTime();
        return dateA - dateB;
      });

    const units = items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
    const packages = items.reduce((sum, item) => sum + Number(item.packageCount || 0), 0);
    const baseTotal = items.reduce((sum, item) => sum + Number(item.supplierPrice || 0) * Number(item.quantity || 0), 0);
    const total = items.reduce((sum, item) => sum + Number(item.totalCost || 0), 0);
    const extraTotal = group.extraTotal > 0
      ? group.extraTotal
      : items.reduce((sum, item) => sum + Number(item.additionalExpenses || 0), 0);
    const supplyItemCount = items.filter((item) => item.isSupply).length;

    return {
      ...group,
      number: group.number || 'Sin número',
      docType: group.docType || 'Proforma',
      extraCosts: group.extraCosts,
      extraTotal: roundMoney(extraTotal),
      baseTotal: roundMoney(baseTotal),
      total: roundMoney(total),
      beforeDiscount: roundMoney(total + Number(group.discount || 0)),
      units,
      packages: roundMoney(packages),
      itemCount: items.length,
      productItemCount: items.length - supplyItemCount,
      supplyItemCount,
      items,
    };
  }).sort((a, b) => {
    const dateA = a.date ? new Date(`${a.date}T00:00:00`).getTime() : 0;
    const dateB = b.date ? new Date(`${b.date}T00:00:00`).getTime() : 0;
    if (dateA !== dateB) return dateB - dateA;
    return (b.createdAt?.getTime?.() || 0) - (a.createdAt?.getTime?.() || 0);
  });
}

function buildNewProductPayload(item, computed, purchaseMeta = null) {
  const draft = item.newProduct || {};
  const basePrice = Number(computed.salePrice || 0);
  const presentations = Array.isArray(draft.presentations) && draft.presentations.length > 0
    ? draft.presentations.map((presentation) => (
      presentation.isBase ? { ...presentation, price: basePrice } : presentation
    ))
    : [{
      id: 'base-unit',
      name: 'Unidad',
      factor: 1,
      price: basePrice,
      isBase: true,
    }];
  const base = presentations.find((presentation) => presentation.isBase);

  return {
    name: String(draft.name || item.productName || '').trim(),
    barcode: String(draft.barcode || '').trim(),
    brand: String(draft.brand || '').trim(),
    category: draft.category || 'Otros',
    description: '',
    price: basePrice,
    stock: computed.quantity,
    minStock: 5,
    supplierPrice: roundUnitCost(computed.unitRealCost),
    unit: 'Unidad',
    unitLabel: base?.name || 'Unidad',
    isDish: false,
    isAvailable: true,
    packageSize: computed.factor > 1 ? computed.factor : null,
    expiryDate: null,
    presentations,
    imageData: '',
    lastPurchasePackagePrice: purchaseMeta?.packagePrice ?? null,
    lastPurchasePackageFactor: purchaseMeta?.packagePrice ? computed.factor : null,
    lastPurchaseSupplier: purchaseMeta?.supplier || '',
    lastPurchaseProformaNumber: purchaseMeta?.proformaNumber || '',
    lastPurchaseAt: purchaseMeta?.purchasedAt || null,
  };
}

function buildExistingProductFields(product, computed, purchaseMeta = null) {
  const presentations = Array.isArray(product.presentations) ? product.presentations : [];

  const fields = {
    name: product.name,
    price: computed.salePrice,
    minStock: product.min_stock ?? 5,
    brand: product.brand || '',
    category: product.category || 'Otros',
    description: product.description || '',
    imageData: product.image_url || '',
    supplierPrice: roundUnitCost(computed.unitRealCost),
    unit: product.unit || 'Unidad',
    unitLabel: product.unit_label || 'Unidad',
    presentations: presentations.length > 0
      ? presentations.map((presentation) => (
        presentation.isBase ? { ...presentation, price: computed.salePrice } : presentation
      ))
      : undefined,
    packageSize: computed.factor > 1 ? computed.factor : (product.package_size || null),
  };

  if (purchaseMeta?.packagePrice) {
    fields.lastPurchasePackagePrice = purchaseMeta.packagePrice;
    fields.lastPurchasePackageFactor = computed.factor;
    fields.lastPurchaseSupplier = purchaseMeta.supplier || '';
    fields.lastPurchaseProformaNumber = purchaseMeta.proformaNumber || '';
    fields.lastPurchaseAt = purchaseMeta.purchasedAt || null;
  }

  return fields;
}

export async function savePurchaseProforma(businessId, payload) {
  const header = {
    number: String(payload?.header?.number || '').trim(),
    date: payload?.header?.date || '',
    supplier: String(payload?.header?.supplier || '').trim(),
    receivedBy: String(payload?.header?.receivedBy || '').trim(),
    docType: payload?.header?.docType || 'Proforma',
    notes: String(payload?.header?.notes || '').trim(),
  };
  const items = Array.isArray(payload?.items) ? payload.items : [];
  const extraCosts = cleanProformaExtraCosts(payload?.extraCosts);
  const branchId = payload?.branchId || null;
  const branchName = String(payload?.branchName || '').trim();
  const mainBranchId = payload?.mainBranchId || null;

  const errors = validateProformaDraft({
    header,
    items,
    requireExpiry: !!payload?.requireExpiry,
  });
  if (errors.length > 0) {
    const error = new Error(errors[0]);
    error.details = errors;
    throw error;
  }

  const localProducts = await db.products.where('business_id').equals(businessId).toArray();
  const productByName = new Map();
  const productByBarcode = new Map();
  localProducts.forEach((product) => {
    productByName.set(normalizeText(product.name), product);
    if (String(product.barcode || '').trim()) {
      productByBarcode.set(normalizeText(product.barcode), product);
    }
  });

  items.forEach((item) => {
    if (!item?.isNewProduct) return;
    const draft = item.newProduct || {};
    const nameKey = normalizeText(draft.name || item.productName);
    const barcodeKey = normalizeText(draft.barcode);
    const nameMatch = productByName.get(nameKey);
    if (nameMatch) {
      const error = new Error(`Ya existe el producto "${nameMatch.name}". Buscalo en la lista y agregalo desde ahí.`);
      error.details = [`Ya existe el producto "${nameMatch.name}".`];
      throw error;
    }
    const barcodeMatch = barcodeKey ? productByBarcode.get(barcodeKey) : null;
    if (barcodeMatch) {
      const error = new Error(`El código de barras ya pertenece a "${barcodeMatch.name}".`);
      error.details = [`El código de barras ya pertenece a "${barcodeMatch.name}".`];
      throw error;
    }
  });

  const prepared = items.map((item) => ({
    item,
    computed: computeProformaItem(item, 0),
  }));
  const baseCosts = prepared.map(({ computed }) => computed.baseCost);
  const extraShares = buildProformaExtraShares(extraCosts, baseCosts);
  const totalExtra = roundMoney(extraCosts.reduce((sum, extra) => sum + extra.amount, 0));
  const discount = getProformaDiscountAmount(items, payload?.discount);
  const discountShares = buildProformaDiscountShares(discount, baseCosts);
  const proformaId = generateUUID();
  const newProductCache = new Map();
  const previousPurchaseByProduct = new Map();
  const alertedProductIds = new Set();
  const pendingAlerts = [];
  const savedItems = [];
  const savedSupplyItems = [];
  const purchasedAt = new Date().toISOString();
  let total = 0;
  let units = 0;
  let packages = 0;

  for (let index = 0; index < prepared.length; index += 1) {
    const { item } = prepared[index];
    const share = extraShares[index] || { costs: [], total: 0 };
    const computed = computeProformaItem(item, share.total, discountShares[index] || 0);
    const usePackage = computed.factor > 1 && computed.packageQty > 0;

    if (item.isSupply) {
      const supply = await db.supplies.get(item.supplyId);
      if (!supply || supply.business_id !== businessId) {
        throw new Error(`No encontramos "${item.supplyName || item.productName || 'el insumo'}". Actualizá la lista y volvé a intentar.`);
      }

      const nextStock = roundMoney(Number(supply.stock || 0) + computed.quantity);
      const supplyUpdate = {
        stock: nextStock,
      };
      if (usePackage) {
        supplyUpdate.lastPurchasePackagePrice = roundMoney(computed.packagePrice);
        supplyUpdate.lastPurchasePackageFactor = computed.factor;
        supplyUpdate.lastPurchaseSupplier = header.supplier;
        supplyUpdate.lastPurchaseProformaNumber = header.number;
        supplyUpdate.lastPurchaseAt = purchasedAt;
      }
      await updateSupply(supply.id, supplyUpdate);

      const supplyReplenishment = await addSupplyReplenishment(businessId, {
        supplyId: supply.id,
        supplyName: supply.name,
        supplier: header.supplier,
        quantity: computed.quantity,
        supplierPrice: roundUnitCost(computed.baseCost / computed.quantity),
        discountAmount: computed.discount,
        packagePrice: usePackage ? roundMoney(computed.packagePrice) : null,
        extraCosts: share.costs,
        expiryDate: item.noExpiry || item.withoutExpiry ? null : (item.expiryDate || null),
        purchaseUnitType: usePackage ? 'package' : 'unit',
        packageSize: usePackage ? computed.factor : null,
        packageQty: usePackage ? computed.packageQty : null,
        packageCount: usePackage ? computed.packageQty : null,
        proformaId,
        proformaNumber: header.number,
        proformaDate: header.date,
        proformaDocType: header.docType,
        proformaNotes: header.notes,
        proformaReceivedBy: header.receivedBy,
        proformaDiscount: discount,
        proformaExtraCosts: extraCosts,
        proformaExtraTotal: totalExtra,
        lotCode: String(item.lotCode || '').trim() || `${header.number}-${String(index + 1).padStart(2, '0')}`,
        lineNumber: index + 1,
        presentationName: usePackage
          ? String(item.presentationName || 'Paquete').trim() || 'Paquete'
          : 'Unidad',
        branchId,
        branchName,
      });

      if (Number(supplyReplenishment.totalCost || 0) > 0) {
        await addExpense(businessId, {
          description: `Compra de insumo: ${supply.name} (${header.number})`,
          amount: Number(supplyReplenishment.totalCost || 0),
          category: 'Insumos',
          expenseType: 'daily',
          paymentMethod: 'efectivo',
          supplier: header.supplier,
          notes: header.notes || `Proforma ${header.number}`,
          branchId,
        });
      }

      total = roundMoney(total + Number(supplyReplenishment.totalCost || 0));
      units += computed.quantity;
      packages += computed.packageQty;
      savedSupplyItems.push(supplyReplenishment);
      continue;
    }

    const purchaseMeta = usePackage
      ? {
        packagePrice: roundMoney(computed.packagePrice),
        supplier: header.supplier,
        proformaNumber: header.number,
        purchasedAt,
      }
      : null;
    let product = null;

    if (item.isNewProduct) {
      const draft = item.newProduct || {};
      const cacheKey = normalizeText(draft.name || item.productName);
      const cached = newProductCache.get(cacheKey);

      if (cached) {
        product = await db.products.get(cached.id);
        if (!product) throw new Error(`No pudimos recuperar el producto "${draft.name}".`);
        await applyPurchaseStock({
          businessId,
          product,
          branchId,
          mainBranchId,
          qty: computed.quantity,
          fields: buildExistingProductFields(product, computed, purchaseMeta),
        });
        product = await db.products.get(product.id);
      } else {
        product = await addProduct(businessId, buildNewProductPayload(item, computed, purchaseMeta));
        if (branchId) {
          await setBranchStock(businessId, product, branchId, computed.quantity);
        }
        newProductCache.set(cacheKey, product);
        previousPurchaseByProduct.set(product.id, { price: 0, factor: 0 });
      }
    } else {
      const current = await db.products.get(item.productId);
      if (!current || current.business_id !== businessId) {
        throw new Error(`No encontramos "${item.productName || 'el producto'}". Actualizá la lista y volvé a intentar.`);
      }

      if (!previousPurchaseByProduct.has(current.id)) {
        previousPurchaseByProduct.set(current.id, {
          price: getProductCurrentPackagePrice(current, computed.factor),
          factor: computed.factor,
          salePrice: Number(current.price || 0),
        });
      }

      await applyPurchaseStock({
        businessId,
        product: current,
        branchId,
        mainBranchId,
        qty: computed.quantity,
        fields: buildExistingProductFields(current, computed, purchaseMeta),
      });
      product = await db.products.get(current.id);
    }

    if (!product) throw new Error('No pudimos guardar uno de los productos de la proforma.');

    if (usePackage && !alertedProductIds.has(product.id)) {
      const previous = previousPurchaseByProduct.get(product.id);
      if (previous && previous.price > 0) {
        const previousFactor = previous.factor > 0 ? previous.factor : computed.factor;
        const oldComparable = previousFactor !== computed.factor
          ? roundMoney((previous.price / previousFactor) * computed.factor)
          : roundMoney(previous.price);
        const newPackagePrice = roundMoney(computed.packagePrice);
        const differenceAmount = roundMoney(newPackagePrice - oldComparable);
        if (Math.abs(differenceAmount) >= 0.01) {
          alertedProductIds.add(product.id);
          pendingAlerts.push({
            productId: product.id,
            productCode: product.barcode || '',
            productName: product.name,
            supplier: header.supplier,
            oldPackagePrice: oldComparable,
            newPackagePrice,
            differenceAmount,
            packageFactor: computed.factor,
            previousSalePrice: previous.salePrice || Number(product.price || 0),
            proformaId,
            proformaNumber: header.number,
            proformaDate: header.date,
          });
        }
      }
    }

    const replenishment = await addReplenishment(businessId, {
      productId: product.id,
      productName: product.name,
      supplier: header.supplier,
      quantity: computed.quantity,
      salePrice: computed.salePrice,
      supplierPrice: roundUnitCost(computed.baseCost / computed.quantity),
      discountAmount: computed.discount,
      packagePrice: usePackage ? roundMoney(computed.packagePrice) : null,
      extraCosts: share.costs,
      expiryDate: item.noExpiry || item.withoutExpiry ? null : (item.expiryDate || null),
      purchaseUnitType: usePackage ? 'package' : 'unit',
      packageSize: usePackage ? computed.factor : null,
      packageQty: usePackage ? computed.packageQty : null,
      packageCount: usePackage ? computed.packageQty : null,
      proformaId,
      proformaNumber: header.number,
      proformaDate: header.date,
      proformaDocType: header.docType,
      proformaNotes: header.notes,
      proformaReceivedBy: header.receivedBy,
      proformaDiscount: discount,
      proformaExtraCosts: extraCosts,
      proformaExtraTotal: totalExtra,
      lotCode: String(item.lotCode || '').trim() || `${header.number}-${String(index + 1).padStart(2, '0')}`,
      lineNumber: index + 1,
      presentationName: usePackage
        ? String(item.presentationName || 'Paquete').trim() || 'Paquete'
        : 'Unidad',
      branchId,
      branchName,
    });

    total = roundMoney(total + Number(replenishment.totalCost || 0));
    units += computed.quantity;
    packages += computed.packageQty;
    savedItems.push(replenishment);
  }

  for (const alert of pendingAlerts) {
    try {
      await addPurchasePriceAlert(businessId, alert);
    } catch (alertError) {
      console.warn('No se pudo registrar la alerta de cambio de precio:', alertError);
    }
  }

  return {
    proformaId,
    number: header.number,
    date: header.date,
    supplier: header.supplier,
    receivedBy: header.receivedBy,
    itemCount: savedItems.length + savedSupplyItems.length,
    productItemCount: savedItems.length,
    supplyItemCount: savedSupplyItems.length,
    units: roundMoney(units),
    packages: roundMoney(packages),
    total,
    totalExtra,
    discount,
    beforeDiscount: roundMoney(total + discount),
    alerts: pendingAlerts.length,
    items: savedItems,
    supplyItems: savedSupplyItems,
  };
}

// Corrige una línea ya guardada (por ejemplo, se cargó "2 unidades" cuando
// eran "2 chipas"). Ajusta el stock por la diferencia de unidades, actualiza
// el costo del producto y deja la proforma y el inventario cuadrados.
export async function updatePurchaseProformaLine(businessId, lineId, changes = {}) {
  const line = await db.replenishments.get(lineId);
  if (!line || line.business_id !== businessId) {
    throw new Error('No encontramos esa línea de la proforma.');
  }
  const product = await db.products.get(line.product_id);
  if (!product || product.business_id !== businessId) {
    throw new Error('No encontramos el producto de esa línea.');
  }

  const factor = Math.max(1, Math.round(Number(changes.factor || 1)));
  const packageQty = Number(changes.packageQty || 0);
  const packagePrice = Number(changes.packagePrice || 0);
  if (!(packageQty > 0)) throw new Error('La cantidad debe ser mayor a 0.');
  if (!(packagePrice > 0)) throw new Error('El precio de compra debe ser mayor a 0.');
  const newQty = packageQty * factor;
  if (!(newQty > 0)) throw new Error('La cantidad de unidades debe ser mayor a 0.');

  const oldQty = Number(line.quantity || 0);
  const oldBase = line.package_price && line.package_count
    ? roundMoney(Number(line.package_price) * Number(line.package_count))
    : roundMoney(Number(line.supplier_price || 0) * oldQty);
  const extraCosts = Array.isArray(line.extra_costs) ? line.extra_costs : [];
  const extraTotal = Number.isFinite(Number(line.additional_expenses))
    ? roundMoney(line.additional_expenses)
    : roundMoney(extraCosts.reduce((sum, row) => sum + Number(row.amount || 0), 0));
  const oldDiscount = Math.max(0, roundMoney(oldBase + extraTotal - Number(line.total_cost || 0)));
  const newBase = roundMoney(packageQty * packagePrice);
  const newTotal = Math.max(0, roundMoney(newBase + extraTotal - oldDiscount));
  const usePackage = factor > 1;
  const presentationName = usePackage
    ? String(changes.presentationName || '').trim() || 'Paquete'
    : 'Unidad';

  const lineUpdate = {
    quantity: newQty,
    supplier_price: roundUnitCost(newBase / newQty),
    package_price: usePackage ? roundMoney(packagePrice) : null,
    package_size: usePackage ? factor : null,
    package_count: usePackage ? packageQty : null,
    purchase_unit_type: usePackage ? 'package' : 'unit',
    presentation_name: presentationName,
    total_cost: newTotal,
    lot_code: changes.lotCode !== undefined
      ? (String(changes.lotCode || '').trim() || null)
      : line.lot_code,
    expiry_date: changes.expiryDate !== undefined
      ? (changes.expiryDate || null)
      : line.expiry_date,
  };

  const productPresentations = Array.isArray(product.presentations) ? product.presentations : [];
  const basePresentation = productPresentations.find((presentation) => presentation?.isBase);
  const canAddPresentation = !!basePresentation
    && Number(basePresentation.price) === Number(product.price);
  let presentations = productPresentations;
  let presentationsChanged = false;
  if (usePackage
    && canAddPresentation
    && !productPresentations.some((presentation) => Number(presentation.factor) === factor)) {
    presentations = [...productPresentations, {
      id: `purchase-${factor}`,
      name: presentationName,
      factor,
      price: 0,
      isBase: false,
      purchaseOnly: true,
    }];
    presentationsChanged = true;
  }

  const fields = {
    name: product.name,
    price: Number(product.price || 0),
    minStock: product.min_stock ?? 5,
    brand: product.brand || '',
    category: product.category || 'Otros',
    description: product.description || '',
    imageData: product.image_url || '',
    supplierPrice: lineUpdate.supplier_price,
    unit: product.unit || 'Unidad',
    unitLabel: product.unit_label || 'Unidad',
  };
  if (presentationsChanged) fields.presentations = presentations;
  if (usePackage) {
    fields.packageSize = factor;
    fields.lastPurchasePackagePrice = roundMoney(packagePrice);
    fields.lastPurchasePackageFactor = factor;
    fields.lastPurchaseSupplier = line.supplier || '';
    fields.lastPurchaseProformaNumber = line.proforma_number || '';
    fields.lastPurchaseAt = line.created_at || null;
  }

  await adjustPurchaseStock({
    businessId,
    product,
    branchId: line.branch_id || null,
    delta: newQty - oldQty,
    fields,
  });
  await updateReplenishment(line.id, lineUpdate);

  return {
    line: { ...line, ...lineUpdate },
    previousQuantity: oldQty,
    quantity: newQty,
    delta: newQty - oldQty,
    totalCost: newTotal,
  };
}

function proformaDraftId(businessId, userId) {
  return `${businessId}_${userId}_proforma`;
}

export async function getProformaDraft(businessId, userId) {
  if (!businessId || !userId) return null;
  const draft = await db.purchase_drafts.get(proformaDraftId(businessId, userId));
  if (!draft) return null;
  const ageMs = Date.now() - new Date(draft.updated_at).getTime();
  if (ageMs > DRAFT_MAX_AGE_MS) {
    await db.purchase_drafts.delete(proformaDraftId(businessId, userId));
    return null;
  }
  return draft;
}

export async function saveProformaDraft(businessId, userId, data) {
  if (!businessId || !userId) return;
  await db.purchase_drafts.put({
    id: proformaDraftId(businessId, userId),
    business_id: businessId,
    user_id: userId,
    kind: 'proforma',
    ...data,
    updated_at: new Date().toISOString(),
  });
}

export async function clearProformaDraft(businessId, userId) {
  if (!businessId || !userId) return;
  await db.purchase_drafts.delete(proformaDraftId(businessId, userId));
}
