import { toLocalISODate } from './dateRanges';

function toDate(value) {
  if (!value) return null;
  if (typeof value.toDate === 'function') return value.toDate();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function itemFactor(item) {
  const factor = toNumber(item?.presentation_factor ?? item?.presentationFactor ?? 1, 1);
  return factor > 0 ? factor : 1;
}

function itemSupplierPrice(item) {
  const raw = item?.supplier_price ?? item?.supplierPrice;
  if (raw === undefined || raw === null || raw === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function productSupplierPrice(product) {
  const raw = product?.supplierPrice ?? product?.supplier_price;
  if (raw === undefined || raw === null || raw === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function paymentSplit(revenue, sale) {
  const method = sale?.paymentMethod || sale?.payment_method || 'cash';
  if (method === 'mixto') {
    const cash = toNumber(sale?.montoEfectivo ?? sale?.monto_efectivo);
    const qr = toNumber(sale?.montoQR ?? sale?.monto_qr);
    const splitTotal = cash + qr;
    if (splitTotal > 0) {
      return { method, cash: revenue * (cash / splitTotal), qr: revenue * (qr / splitTotal), other: 0 };
    }
    return { method, cash: 0, qr: 0, other: revenue };
  }
  if (method === 'qr') return { method, cash: 0, qr: revenue, other: 0 };
  if (method === 'fiado') return { method, cash: 0, qr: 0, other: revenue };
  if (method === 'cash' || method === 'efectivo') return { method: 'cash', cash: revenue, qr: 0, other: 0 };
  return { method, cash: 0, qr: 0, other: revenue };
}

export function buildProductAnalysis({
  sales = [],
  saleItems = [],
  products = [],
  startDate,
  endDate,
  saleNumberById = {},
}) {
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T23:59:59.999`);

  const productsById = new Map();
  products.forEach((product) => {
    if (product?.id) productsById.set(product.id, product);
  });

  const salesInPeriod = new Map();
  sales.forEach((sale) => {
    if (!sale?.id || sale.status === 'cancelled' || sale.status === 'voided') return;
    const date = toDate(sale.createdAt);
    if (!date || date < start || date > end) return;
    salesInPeriod.set(sale.id, { sale, date });
  });

  const groups = new Map();

  saleItems.forEach((item) => {
    const saleInfo = salesInPeriod.get(item?.saleId);
    if (!saleInfo) return;

    const catalogProduct = productsById.get(item.productId);
    const key = item.productId
      ? `id:${item.productId}`
      : `name:${String(item.productName || 'sin-nombre').trim().toLowerCase()}`;
    let group = groups.get(key);

    if (!group) {
      group = {
        key,
        productId: item.productId || null,
        productName: item.productName || catalogProduct?.name || 'Producto',
        category: item.category || catalogProduct?.category || 'Otros',
        image: item.image_url || item.imageUrl || catalogProduct?.imageData || '',
        quantity: 0,
        revenue: 0,
        knownCost: 0,
        knownCostUnits: 0,
        missingCostUnits: 0,
        cashRevenue: 0,
        qrRevenue: 0,
        otherRevenue: 0,
        saleDates: new Set(),
        dailyRevenue: {},
        historyBySale: new Map(),
        itemSupplierPriceHint: null,
        itemSalePriceHint: null,
        catalogProduct,
      };
      groups.set(key, group);
    }

    const factor = itemFactor(item);
    const quantity = toNumber(item.quantity) * factor;
    const revenue = toNumber(item.subtotal, toNumber(item.price) * toNumber(item.quantity));
    const unitCost = itemSupplierPrice(item) ?? productSupplierPrice(catalogProduct);

    group.quantity += quantity;
    group.revenue += revenue;
    if (unitCost === null) {
      group.missingCostUnits += quantity;
    } else {
      group.knownCost += unitCost * quantity;
      group.knownCostUnits += quantity;
      if (group.itemSupplierPriceHint === null) group.itemSupplierPriceHint = unitCost;
    }

    const unitSalePrice = quantity > 0 ? revenue / quantity : toNumber(item.price);
    if (group.itemSalePriceHint === null && unitSalePrice > 0) group.itemSalePriceHint = unitSalePrice;

    const split = paymentSplit(revenue, saleInfo.sale);
    group.cashRevenue += split.cash;
    group.qrRevenue += split.qr;
    group.otherRevenue += split.other;

    const isoDate = toLocalISODate(saleInfo.date);
    group.saleDates.add(isoDate);
    group.dailyRevenue[isoDate] = (group.dailyRevenue[isoDate] || 0) + revenue;

    let history = group.historyBySale.get(item.saleId);
    if (!history) {
      history = {
        saleId: item.saleId,
        saleNumber: saleNumberById[item.saleId] ?? null,
        date: saleInfo.date,
        quantity: 0,
        revenue: 0,
        paymentMethod: split.method,
        cash: 0,
        qr: 0,
        other: 0,
      };
      group.historyBySale.set(item.saleId, history);
    }
    history.quantity += quantity;
    history.revenue += revenue;
    history.cash += split.cash;
    history.qr += split.qr;
    history.other += split.other;
  });

  const analyzedProducts = [];
  groups.forEach((group) => {
    const catalogCost = productSupplierPrice(group.catalogProduct);
    const catalogPrice = group.catalogProduct ? toNumber(group.catalogProduct.price) : null;
    const averageCost = group.knownCostUnits > 0 ? group.knownCost / group.knownCostUnits : null;
    const averageSalePrice = group.quantity > 0 ? group.revenue / group.quantity : null;
    const profit = group.revenue - group.knownCost;
    const hasCompleteCost = group.quantity > 0 && group.missingCostUnits === 0;
    const margin = hasCompleteCost && group.revenue > 0 ? (profit / group.revenue) * 100 : null;
    const history = [...group.historyBySale.values()].sort((a, b) => b.date - a.date);
    const saleDates = [...group.saleDates].sort();

    analyzedProducts.push({
      key: group.key,
      productId: group.productId,
      productName: group.productName,
      category: group.category,
      image: group.image,
      quantity: group.quantity,
      revenue: group.revenue,
      cost: group.knownCost,
      profit,
      margin,
      hasCompleteCost,
      missingCostUnits: group.missingCostUnits,
      cashRevenue: group.cashRevenue,
      qrRevenue: group.qrRevenue,
      otherRevenue: group.otherRevenue,
      supplierPrice: catalogCost ?? group.itemSupplierPriceHint ?? averageCost,
      salePrice: catalogPrice && catalogPrice > 0 ? catalogPrice : (averageSalePrice ?? group.itemSalePriceHint),
      stock: group.catalogProduct ? toNumber(group.catalogProduct.stock) : null,
      saleDates,
      dailyRevenue: group.dailyRevenue,
      history,
      salesCount: history.length,
      lastSaleDate: history[0]?.date ?? null,
    });
  });

  analyzedProducts.sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue);
  analyzedProducts.forEach((product, index) => {
    product.rank = index + 1;
  });

  const totals = analyzedProducts.reduce((accumulator, product) => ({
    quantity: accumulator.quantity + product.quantity,
    revenue: accumulator.revenue + product.revenue,
    profit: accumulator.profit + product.profit,
    cash: accumulator.cash + product.cashRevenue,
    qr: accumulator.qr + product.qrRevenue,
  }), { quantity: 0, revenue: 0, profit: 0, cash: 0, qr: 0 });

  return { products: analyzedProducts, totals };
}

export function buildProductTrend(product, startDate, endDate) {
  const days = [];
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T23:59:59.999`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return days;

  const cursor = new Date(start);
  while (cursor <= end) {
    const isoDate = toLocalISODate(cursor);
    days.push({
      date: isoDate,
      value: toNumber(product?.dailyRevenue?.[isoDate]),
    });
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}
