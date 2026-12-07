import { parseOrderService } from './orderService';

const GENERIC_NAMES = new Set(['s/n', 'consumidor final', 'sin cliente', 'cliente ocasional', '']);

export function normalizeCustomerText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function normalizeCustomerNit(value) {
  const clean = String(value || '').replace(/\s+/g, '').trim().toLowerCase();
  if (!clean || clean === '0' || clean === 's/n') return '';
  return clean;
}

export function extractSaleCustomerName(sale) {
  if (!sale) return '';
  const raw = String(sale.clientName ?? sale.client_name ?? '').trim();
  if (!raw) return '';
  const parsed = parseOrderService(raw);
  const candidate = parsed ? parsed.customerName : raw;
  const cleaned = String(candidate || '').replace(/\s+/g, ' ').trim();
  if (GENERIC_NAMES.has(cleaned.toLowerCase())) return '';
  return cleaned;
}

export function buildCustomerFullName(customer) {
  if (!customer) return '';
  const joined = [customer.first_name ?? customer.firstName, customer.last_name ?? customer.lastName]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(' ')
    .trim();
  return joined || String(customer.name || '').trim();
}

export function doesSaleMatchCustomer(sale, customer) {
  if (!sale || !customer) return false;
  const saleCustomerId = sale.customerId ?? sale.customer_id ?? null;
  if (saleCustomerId && customer.id && saleCustomerId === customer.id) {
    return true;
  }

  const saleName = normalizeCustomerText(extractSaleCustomerName(sale));
  if (saleName) {
    const candidateNames = [
      normalizeCustomerText(customer.name),
      normalizeCustomerText(buildCustomerFullName(customer)),
      normalizeCustomerText(customer.company_name ?? customer.companyName),
    ].filter(Boolean);
    if (candidateNames.includes(saleName)) return true;
  }

  const saleNit = normalizeCustomerNit(sale.clientNit ?? sale.client_nit);
  const custNit = normalizeCustomerNit(customer.nit);
  if (saleNit && custNit && saleNit.length >= 5 && saleNit === custNit) {
    return true;
  }

  return false;
}

export function resolveSaleCustomer(sale, customers = []) {
  if (!sale || !Array.isArray(customers) || customers.length === 0) return null;
  const saleCustomerId = sale.customerId ?? sale.customer_id ?? null;
  if (saleCustomerId) {
    const byId = customers.find((c) => c.id === saleCustomerId);
    if (byId) return byId;
  }
  return customers.find((c) => doesSaleMatchCustomer(sale, c)) || null;
}

export function isSaleProforma(sale, { isWholesaleSector = false } = {}) {
  if (!sale) return false;
  const docType = String(sale.documentType ?? sale.document_type ?? '').toLowerCase();
  if (docType === 'proforma') return true;
  if (docType === 'ticket') return false;
  if (sale.proformaNumber || sale.proforma_number) return true;
  return !!isWholesaleSector;
}

export function formatProformaCode(rawCode, fallbackNumber = null) {
  const clean = String(rawCode || '').trim();
  if (clean) return clean.toUpperCase();
  if (fallbackNumber && Number.isFinite(Number(fallbackNumber))) {
    return `PF-${String(Math.max(1, Number(fallbackNumber))).padStart(4, '0')}`;
  }
  return 'PF-S/N';
}

export function computeNextProformaNumber(sales = []) {
  let maxNum = 0;
  let proformaCount = 0;
  for (const row of Array.isArray(sales) ? sales : []) {
    const docType = row?.documentType ?? row?.document_type;
    const rawCode = row?.proformaNumber ?? row?.proforma_number;
    if (docType === 'proforma' || rawCode) proformaCount += 1;
    const match = String(rawCode || '').match(/(\d+)/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  const next = Math.max(maxNum, proformaCount) + 1;
  return `PF-${String(next).padStart(4, '0')}`;
}

export function formatTicketCode(saleNumber, saleId = '') {
  if (saleNumber && Number.isFinite(Number(saleNumber))) {
    return `#${String(Number(saleNumber)).padStart(4, '0')}`;
  }
  const suffix = String(saleId || '').replace(/-/g, '').slice(-5).toUpperCase();
  return suffix ? `#${suffix}` : '#----';
}

export function summarizeSalePackages(items = []) {
  let totalPackages = 0;
  let looseUnits = 0;
  let totalBaseUnits = 0;

  const lines = (Array.isArray(items) ? items : []).map((item) => {
    const quantity = Number(item.quantity || 0);
    const factor = Math.max(1, Number(item.presentationFactor ?? item.presentation_factor ?? item.factor ?? 1));
    const isPackage = factor > 1;
    const baseUnits = quantity * factor;
    const rawPres = String(item.presentation ?? item.presLabel ?? '').trim();
    let presentationLabel = rawPres || (isPackage ? `Paquete x${factor}` : 'Unidad');
    if (isPackage && !/x\s*\d+/i.test(presentationLabel)) {
      presentationLabel = `${presentationLabel} x${factor}`;
    }
    const productName = String(item.productName ?? item.product_name ?? item.product?.name ?? 'Producto').trim();
    const productBrand = String(item.productBrand ?? item.product_brand ?? item.product?.brand ?? '').trim();
    const unitPrice = Number(item.netUnitPrice ?? item.unitPrice ?? item.price ?? 0);
    const subtotal = Number(item.netSubtotal ?? item.subtotal ?? unitPrice * quantity);

    if (isPackage) {
      totalPackages += quantity;
    } else {
      looseUnits += quantity;
    }
    totalBaseUnits += baseUnits;

    return {
      productName,
      productBrand,
      quantity,
      factor,
      isPackage,
      baseUnits,
      presentationLabel,
      unitPrice,
      subtotal,
      shortBadge: isPackage
        ? `${quantity} ${presentationLabel} · ${productName}`
        : `${quantity} und. · ${productName}`,
    };
  });

  return {
    lines,
    totalPackages,
    looseUnits,
    totalBaseUnits,
    hasPackages: totalPackages > 0,
  };
}

const MONTH_NAMES = [
  'ene', 'feb', 'mar', 'abr', 'may', 'jun',
  'jul', 'ago', 'sep', 'oct', 'nov', 'dic',
];

export function getBirthdayStatus(birthdayIso, referenceDate = new Date()) {
  const raw = String(birthdayIso || '').trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) return null;

  const formatted = `${day} de ${MONTH_NAMES[month - 1]}`;
  const today = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  let nextBirthday = new Date(today.getFullYear(), month - 1, day);
  if (nextBirthday < today) {
    nextBirthday = new Date(today.getFullYear() + 1, month - 1, day);
  }
  const daysUntil = Math.round((nextBirthday - today) / (1000 * 60 * 60 * 24));
  const isToday = today.getMonth() + 1 === month && today.getDate() === day;
  const isThisMonth = today.getMonth() + 1 === month;

  return {
    raw: `${match[1]}-${match[2]}-${match[3]}`,
    day,
    month,
    formatted,
    isToday,
    daysUntil,
    isUpcoming: !isToday && daysUntil <= 7,
    isThisMonth,
  };
}
