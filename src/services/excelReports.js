import { db } from './localDb';
import { getSales, getSaleItemsAll } from './sales';
import { getProducts, getReplenishments } from './products';
import { getAllExpenses, EXPENSE_PAYMENT_LABELS } from './expenses';
import { getCashArqueos, getCashSessions } from './cashRegister';
import { getDebts } from './debts';
import { getBranchStocks, toStockMap, stockIn } from './branchStock';

const COLORS = {
  brandDark: 'FF0B2D20',
  brand: 'FF0F9675',
  brandMid: 'FF1E523C',
  brandSoft: 'FFE9F6F0',
  brandSoft2: 'FFF3F9F6',
  headerText: 'FFFFFFFF',
  text: 'FF1D2939',
  textMuted: 'FF667085',
  border: 'FFD3DCE6',
  borderStrong: 'FFAECDBD',
  zebra: 'FFF8FAFC',
  goldSoft: 'FFFEF6E7',
  gold: 'FFD97706',
  dangerSoft: 'FFFEF2F2',
  danger: 'FFDC2626',
  warningSoft: 'FFFEF6E7',
  warning: 'FFB45309',
  successSoft: 'FFE8F6F3',
  success: 'FF087F70',
  white: 'FFFFFFFF',
};

const MONEY_FMT = '#,##0.00';
const INTEGER_FMT = '#,##0.##';
const PERCENT_FMT = '0.0%';
const DATE_FMT = 'dd/mm/yyyy';
const DATETIME_FMT = 'dd/mm/yyyy hh:mm';

const SALE_PAYMENT_LABELS = {
  cash: 'Efectivo',
  efectivo: 'Efectivo',
  qr: 'QR',
  mixto: 'Mixto',
  fiado: 'Fiado',
};

const REPORT_FILE_LABELS = {
  full: 'Reporte_Gerencial',
  sales: 'Ventas',
  products: 'Ranking_Productos',
  inventory: 'Inventario',
  purchases: 'Compras',
  expenses: 'Egresos',
  cash: 'Cierres_Caja',
  debts: 'Fiados',
};

let excelModulePromise = null;

function resolveExcelJSModule(mod) {
  const candidates = [
    mod?.default,
    mod?.default?.default,
    mod,
    typeof window !== 'undefined' ? window.ExcelJS : null,
    typeof globalThis !== 'undefined' ? globalThis.ExcelJS : null,
  ];
  return candidates.find((candidate) => candidate && typeof candidate.Workbook === 'function') || null;
}

function loadExcelJS() {
  if (!excelModulePromise) {
    excelModulePromise = import('exceljs')
      .then((mod) => {
        const lib = resolveExcelJSModule(mod);
        if (!lib) throw new Error('No se pudo cargar el generador de Excel.');
        return lib;
      })
      .catch((error) => {
        excelModulePromise = null;
        throw error;
      });
  }
  return excelModulePromise;
}

function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value?.toDate === 'function') {
    const d = value.toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function formatDateShort(value) {
  const d = toDate(value);
  if (!d) return '';
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function formatDateTimeShort(value) {
  const d = toDate(value);
  if (!d) return '';
  return `${formatDateShort(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function getRangeBounds(range, now = new Date()) {
  const end = new Date(now);
  let start = null;
  if (range === 'today') {
    start = new Date(end);
    start.setHours(0, 0, 0, 0);
  } else if (range === 'week') {
    start = new Date(end);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - 6);
  } else if (range === 'month') {
    start = new Date(end.getFullYear(), end.getMonth(), 1);
  }
  return { start, end };
}

function rangeLabel(range, start, end) {
  if (range === 'today') return `Hoy · ${formatDateShort(end)}`;
  if (range === 'week') return `Últimos 7 días · ${formatDateShort(start)} al ${formatDateShort(end)}`;
  if (range === 'month') {
    const month = end.toLocaleDateString('es-BO', { month: 'long', year: 'numeric' });
    return `Mes de ${month}`;
  }
  return 'Todo el historial';
}

function isWithin(value, start, end) {
  const d = toDate(value);
  if (!d) return false;
  if (start && d < start) return false;
  return d <= end;
}

function sumBy(list, getter) {
  return (list || []).reduce((sum, item) => sum + Number(getter(item) || 0), 0);
}

function saleBranchId(sale, mainBranchId) {
  return sale?.branchId || sale?.branch_id || mainBranchId || null;
}

function expenseBranchId(expense, mainBranchId) {
  return expense?.branch_id || expense?.branchId || mainBranchId || null;
}

function replenishmentBranchId(replenishment, mainBranchId) {
  return replenishment?.branchId || replenishment?.branch_id || mainBranchId || null;
}

function branchLabelOf(branchId, branches) {
  if (!branchId) return 'Todas las sucursales';
  const found = (branches || []).find((b) => b.id === branchId);
  return found?.name || 'Sucursal';
}

function paymentLabel(method) {
  return SALE_PAYMENT_LABELS[method] || method || 'Efectivo';
}

function getSalePaymentAmounts(sale) {
  const total = Number(sale?.total || 0);
  const method = sale?.paymentMethod || sale?.payment_method || 'cash';
  if (method === 'cash' || method === 'efectivo') return { cash: total, qr: 0, fiado: 0, other: 0 };
  if (method === 'qr') return { cash: 0, qr: total, fiado: 0, other: 0 };
  if (method === 'fiado') return { cash: 0, qr: 0, fiado: total, other: 0 };
  if (method === 'mixto') {
    const cash = Number(sale.montoEfectivo ?? sale.monto_efectivo ?? 0);
    const qr = Number(sale.montoQR ?? sale.monto_qr ?? 0);
    return { cash, qr, fiado: 0, other: Math.max(0, total - cash - qr) };
  }
  return { cash: 0, qr: 0, fiado: 0, other: total };
}

function paymentBreakdown(sales) {
  const result = { cash: 0, qr: 0, fiado: 0, other: 0, total: 0, count: (sales || []).length };
  (sales || []).forEach((sale) => {
    const amounts = getSalePaymentAmounts(sale);
    result.cash += amounts.cash;
    result.qr += amounts.qr;
    result.fiado += amounts.fiado;
    result.other += amounts.other;
    result.total += Number(sale.total || 0);
  });
  return result;
}

function itemBaseQty(item) {
  const qty = Number(item?.quantity || 0);
  const factor = Number(item?.presentationFactor ?? item?.presentation_factor ?? 1) || 1;
  return qty * factor;
}

function itemRevenue(item) {
  const subtotal = Number(item?.subtotal);
  if (Number.isFinite(subtotal)) return subtotal;
  return Number(item?.quantity || 0) * Number(item?.price || 0);
}

function itemUnitCost(item, product) {
  const raw = item?.supplierPrice ?? item?.supplier_price ?? product?.supplierPrice ?? product?.supplier_price;
  if (raw === null || raw === undefined || raw === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function saleItemsSummary(items) {
  if (!items || items.length === 0) return '';
  return items
    .map((item) => {
      const qty = Number(item.quantity || 0);
      const name = item.productName || item.product_name || 'Producto';
      return `${qty}× ${name}`;
    })
    .join(' · ');
}

function aggregateProducts(items, productsById) {
  const map = new Map();
  (items || []).forEach((item) => {
    const productId = item.productId || item.product_id || '';
    const key = productId || item.productName || item.product_name || 'sin-producto';
    const product = productsById?.get(productId) || null;
    const name = item.productName || item.product_name || product?.name || 'Producto';
    const category = item.category || product?.category || 'Otros';
    const baseQty = itemBaseQty(item);
    const qty = Number(item.quantity || 0);
    const revenue = itemRevenue(item);
    const unitCost = itemUnitCost(item, product);
    const cost = unitCost === null ? null : unitCost * baseQty;
    const current = map.get(key) || {
      name,
      category,
      isDish: !!product?.isDish,
      qty: 0,
      baseQty: 0,
      revenue: 0,
      cost: 0,
      hasCost: true,
    };
    current.qty += qty;
    current.baseQty += baseQty;
    current.revenue += revenue;
    if (cost === null) current.hasCost = false;
    else current.cost += cost;
    map.set(key, current);
  });

  const totalRevenue = [...map.values()].reduce((sum, row) => sum + row.revenue, 0);
  return [...map.values()]
    .map((row) => ({
      ...row,
      avgPrice: row.qty > 0 ? row.revenue / row.qty : 0,
      profit: row.hasCost ? row.revenue - row.cost : null,
      margin: row.hasCost && row.revenue > 0 ? (row.revenue - row.cost) / row.revenue : null,
      share: totalRevenue > 0 ? row.revenue / totalRevenue : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue);
}

function groupSalesByDay(sales) {
  const map = new Map();
  (sales || []).forEach((sale) => {
    const d = toDate(sale.createdAt || sale.created_at);
    if (!d) return;
    const key = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    const current = map.get(key) || {
      date: new Date(d.getFullYear(), d.getMonth(), d.getDate()),
      orders: 0,
      revenue: 0,
      cash: 0,
      qr: 0,
      fiado: 0,
      other: 0,
    };
    const amounts = getSalePaymentAmounts(sale);
    current.orders += 1;
    current.revenue += Number(sale.total || 0);
    current.cash += amounts.cash;
    current.qr += amounts.qr;
    current.fiado += amounts.fiado;
    current.other += amounts.other;
    map.set(key, current);
  });
  return [...map.values()]
    .sort((a, b) => a.date - b.date)
    .map((row) => ({ ...row, avgTicket: row.orders > 0 ? row.revenue / row.orders : 0 }));
}

function groupItemsByCategory(items) {
  const map = new Map();
  (items || []).forEach((item) => {
    const category = item.category || 'Otros';
    const current = map.get(category) || { category, units: 0, revenue: 0 };
    current.units += itemBaseQty(item);
    current.revenue += itemRevenue(item);
    map.set(category, current);
  });
  const total = [...map.values()].reduce((sum, row) => sum + row.revenue, 0);
  return [...map.values()]
    .map((row) => ({ ...row, share: total > 0 ? row.revenue / total : 0 }))
    .sort((a, b) => b.revenue - a.revenue);
}

function groupExpensesByCategory(expenses) {
  const map = new Map();
  (expenses || []).forEach((expense) => {
    const category = expense.category || 'Otros';
    const current = map.get(category) || { category, count: 0, amount: 0 };
    current.count += 1;
    current.amount += Number(expense.amount || 0);
    map.set(category, current);
  });
  const total = [...map.values()].reduce((sum, row) => sum + row.amount, 0);
  return [...map.values()]
    .map((row) => ({ ...row, share: total > 0 ? row.amount / total : 0 }))
    .sort((a, b) => b.amount - a.amount);
}

function groupPurchasesBySupplier(replenishments) {
  const map = new Map();
  (replenishments || []).forEach((row) => {
    const supplier = row.supplier || 'Sin proveedor';
    const current = map.get(supplier) || { supplier, count: 0, amount: 0, extra: 0 };
    current.count += 1;
    current.amount += Number(row.totalCost ?? row.total_cost ?? 0);
    current.extra += Number(row.additionalExpenses ?? row.additional_expenses ?? 0);
    map.set(supplier, current);
  });
  const total = [...map.values()].reduce((sum, row) => sum + row.amount, 0);
  return [...map.values()]
    .map((row) => ({ ...row, share: total > 0 ? row.amount / total : 0 }))
    .sort((a, b) => b.amount - a.amount);
}

function prepareInventoryRows(products, branchId, branchStocks) {
  const hasBranchRows = Array.isArray(branchStocks) && branchStocks.length > 0;
  const stockMap = toStockMap(branchStocks || []);
  return (products || [])
    .map((product) => {
      const stock = branchId && hasBranchRows
        ? stockIn(stockMap, branchId, product, true)
        : Number(product.stock || 0);
      const minStock = Number(product.minStock ?? product.min_stock ?? 0);
      const rawCost = product.supplierPrice ?? product.supplier_price;
      const cost = rawCost === null || rawCost === undefined || rawCost === '' ? null : Number(rawCost);
      const price = Number(product.price || 0);
      const status = stock <= 0 ? 'Agotado' : (stock <= minStock ? 'Stock bajo' : 'Disponible');
      return {
        name: product.name || 'Producto',
        category: product.category || 'Otros',
        type: product.isDish ? 'Plato' : 'Producto',
        barcode: product.barcode || '',
        unit: product.unitLabel || product.unit_label || 'Unidad',
        stock,
        minStock,
        status,
        cost,
        price,
        margin: cost !== null && price > 0 ? (price - cost) / price : null,
        stockValue: cost !== null ? stock * cost : null,
        saleValue: stock * price,
        available: product.isAvailable !== false ? 'Sí' : 'No',
      };
    })
    .sort((a, b) => {
      const order = { Agotado: 0, 'Stock bajo': 1, Disponible: 2 };
      if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
      return a.name.localeCompare(b.name, 'es');
    });
}

function prepareDebtRows(debts, start, end, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return (debts || [])
    .filter((debt) => {
      if (!start) return true;
      if (debt.status === 'pending') return true;
      return isWithin(debt.createdAt || debt.created_at, start, end)
        || isWithin(debt.paidAt || debt.paid_at, start, end);
    })
    .map((debt) => {
      const due = debt.due_date ? new Date(`${String(debt.due_date).slice(0, 10)}T00:00:00`) : null;
      const validDue = due && !Number.isNaN(due.getTime()) ? due : null;
      const days = validDue ? Math.floor((today - validDue) / (1000 * 60 * 60 * 24)) : null;
      const pending = debt.status === 'pending';
      const overdue = pending && days !== null && days > 0;
      return {
        date: toDate(debt.createdAt || debt.created_at),
        client: debt.clientName || debt.client_name || 'Cliente',
        phone: debt.clientPhone || debt.client_phone || '',
        nit: debt.clientNit || debt.client_nit || '',
        description: debt.description || '',
        amount: Number(debt.amount || 0),
        due: validDue,
        days,
        status: pending ? (overdue ? 'Vencido' : 'Pendiente') : 'Pagado',
        pending,
        overdue,
        paidAt: toDate(debt.paidAt || debt.paid_at),
        paymentMethod: debt.paymentMethodReceived || debt.payment_method_received || '',
      };
    })
    .sort((a, b) => {
      if (a.pending !== b.pending) return a.pending ? -1 : 1;
      if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
      return (a.due?.getTime() || 0) - (b.due?.getTime() || 0);
    });
}

function sanitizeFilePart(value) {
  return String(value || 'Mi_Restaurante')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9-_]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Mi_Restaurante';
}

function buildFileName(kind, businessName, now = new Date()) {
  const datePart = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  return `${sanitizeFilePart(businessName)}_${REPORT_FILE_LABELS[kind] || 'Reporte'}_${datePart}.xlsx`;
}

async function loadBranches(businessId, provided) {
  if (Array.isArray(provided) && provided.length > 0) return provided;
  try {
    return await db.branches.where('business_id').equals(businessId).toArray();
  } catch {
    return [];
  }
}

function resolveMainBranchId(branches) {
  const list = branches || [];
  return (list.find((b) => b.isMain || b.is_main) || list[0])?.id || null;
}

function filterSales(sales, start, end, branchId, mainBranchId) {
  return (sales || []).filter((sale) => {
    if (!isWithin(sale.createdAt || sale.created_at, start, end)) return false;
    if (!branchId) return true;
    return saleBranchId(sale, mainBranchId) === branchId;
  });
}

function filterExpenses(expenses, start, end, branchId, mainBranchId) {
  return (expenses || []).filter((expense) => {
    if (!isWithin(expense.createdAt || expense.created_at, start, end)) return false;
    if (!branchId) return true;
    return expenseBranchId(expense, mainBranchId) === branchId;
  });
}

function filterReplenishments(replenishments, start, end, branchId, mainBranchId) {
  return (replenishments || []).filter((row) => {
    if (!isWithin(row.createdAt || row.created_at, start, end)) return false;
    if (!branchId) return true;
    return replenishmentBranchId(row, mainBranchId) === branchId;
  });
}

function filterArqueos(arqueos, start, end, branchId, mainBranchId) {
  return (arqueos || []).filter((row) => {
    if (!isWithin(row.closed_at || row.closedAt, start, end)) return false;
    if (!branchId) return true;
    const rowBranchId = row.branch_id || row.branchId;
    return rowBranchId === branchId || (!rowBranchId && branchId === mainBranchId);
  });
}

function filterSessions(sessions, branchId, mainBranchId) {
  return (sessions || []).filter((row) => {
    if (!branchId) return true;
    const rowBranchId = row.branch_id || row.branchId;
    return rowBranchId === branchId || (!rowBranchId && branchId === mainBranchId);
  });
}

function fill(argb) {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb } };
}

function thinBorder(argb = COLORS.border) {
  return {
    top: { style: 'thin', color: { argb } },
    left: { style: 'thin', color: { argb } },
    bottom: { style: 'thin', color: { argb } },
    right: { style: 'thin', color: { argb } },
  };
}

function cellFont({ bold = false, size = 10, color = COLORS.text, italic = false } = {}) {
  return { name: 'Calibri', size, bold, italic, color: { argb: color } };
}

function numFmtFor(type) {
  if (type === 'money') return MONEY_FMT;
  if (type === 'integer') return INTEGER_FMT;
  if (type === 'percent') return PERCENT_FMT;
  if (type === 'date') return DATE_FMT;
  if (type === 'datetime') return DATETIME_FMT;
  return null;
}

function normalizeCellValue(value, type) {
  if (value === null || value === undefined || value === '') return null;
  if (type === 'money' || type === 'integer') {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }
  if (type === 'percent') {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }
  if (type === 'date' || type === 'datetime') return toDate(value);
  return value;
}

function writeCell(ws, row, column, value, options = {}) {
  const {
    type = 'text',
    bold = false,
    size = 10,
    color = COLORS.text,
    italic = false,
    align = null,
    fillColor = null,
    borderColor = COLORS.border,
    wrapText = false,
    indent = 0,
  } = options;
  const cell = ws.getCell(row, column);
  const normalized = normalizeCellValue(value, type);
  cell.value = normalized;
  const format = numFmtFor(type);
  if (format && normalized !== null) cell.numFmt = format;
  cell.font = cellFont({ bold, size, color, italic });
  cell.alignment = {
    vertical: 'middle',
    horizontal: align || (type === 'money' || type === 'integer' || type === 'percent' ? 'right' : (type === 'date' || type === 'datetime' ? 'center' : 'left')),
    wrapText,
    indent,
  };
  if (fillColor) cell.fill = fill(fillColor);
  cell.border = thinBorder(borderColor);
  return cell;
}

function applyTitle(ws, title, subtitle, columnCount) {
  ws.mergeCells(1, 1, 1, columnCount);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = title;
  titleCell.fill = fill(COLORS.brandDark);
  titleCell.font = cellFont({ bold: true, size: 16, color: COLORS.white });
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 34;

  ws.mergeCells(2, 1, 2, columnCount);
  const subtitleCell = ws.getCell(2, 1);
  subtitleCell.value = subtitle;
  subtitleCell.fill = fill(COLORS.brandSoft);
  subtitleCell.font = cellFont({ size: 9, color: COLORS.brandMid });
  subtitleCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true, indent: 1 };
  ws.getRow(2).height = 30;

  ws.getRow(3).height = 7;
}

function applyHeaderRow(ws, row, columns) {
  columns.forEach((column, index) => {
    const cell = ws.getCell(row, index + 1);
    cell.value = column.header;
    cell.fill = fill(COLORS.brand);
    cell.font = cellFont({ bold: true, size: 9, color: COLORS.white });
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = thinBorder(COLORS.brandMid);
  });
  ws.getRow(row).height = 30;
}

function autoColumnWidth(column, rows, index) {
  if (column.width) return column.width;
  let max = String(column.header || '').length;
  (rows || []).slice(0, 250).forEach((row) => {
    const value = row[index];
    if (value === null || value === undefined) return;
    if (value instanceof Date) {
      max = Math.max(max, 10);
      return;
    }
    max = Math.max(max, String(value).length);
  });
  return Math.min(column.maxWidth || 42, Math.max(column.minWidth || 9, max + 2));
}

function addTableSheet(workbook, {
  name,
  title,
  subtitle,
  columns,
  rows,
  totals = null,
  landscape = true,
  tabColor = COLORS.brand,
  emptyText = 'Sin registros en el período seleccionado.',
  notes = [],
  rowStyle = null,
  cellStyle = null,
  freezeFirstColumn = false,
}) {
  const columnCount = columns.length;
  const ws = workbook.addWorksheet(name, {
    views: [{ state: 'frozen', ySplit: 4, xSplit: freezeFirstColumn ? 1 : 0 }],
    pageSetup: {
      paperSize: 9,
      orientation: landscape ? 'landscape' : 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.6, header: 0.2, footer: 0.2 },
      printTitlesRow: '4:4',
    },
    properties: { tabColor: { argb: tabColor }, defaultRowHeight: 18 },
  });
  ws.columns = columns.map((column, index) => ({ width: autoColumnWidth(column, rows, index) }));

  applyTitle(ws, title, subtitle, columnCount);
  applyHeaderRow(ws, 4, columns);
  ws.headerFooter.oddFooter = `&L&8Mi Ganancia&C&8${title}&R&8Página &P de &N`;

  if (!rows || rows.length === 0) {
    ws.mergeCells(5, 1, 5, columnCount);
    const emptyCell = ws.getCell(5, 1);
    emptyCell.value = emptyText;
    emptyCell.font = cellFont({ italic: true, size: 10, color: COLORS.textMuted });
    emptyCell.alignment = { vertical: 'middle', horizontal: 'center' };
    emptyCell.fill = fill(COLORS.zebra);
    emptyCell.border = thinBorder();
    ws.getRow(5).height = 28;
    return ws;
  }

  rows.forEach((row, rowIndex) => {
    const excelRow = 5 + rowIndex;
    const baseStyle = rowStyle ? rowStyle(row, rowIndex) : null;
    columns.forEach((column, columnIndex) => {
      const value = row[columnIndex];
      const extra = cellStyle ? cellStyle(row, columnIndex, value) : null;
      writeCell(ws, excelRow, columnIndex + 1, value, {
        type: column.type || 'text',
        align: column.align || null,
        wrapText: column.wrapText || false,
        fillColor: extra?.fillColor || baseStyle?.fillColor || (rowIndex % 2 === 1 ? COLORS.zebra : null),
        color: extra?.color || baseStyle?.color || COLORS.text,
        bold: extra?.bold || baseStyle?.bold || false,
      });
    });
  });

  const lastDataRow = 4 + rows.length;
  if (rows.length > 0) {
    ws.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: lastDataRow, column: columnCount },
    };
  }

  if (totals) {
    const totalRow = lastDataRow + 1;
    columns.forEach((column, columnIndex) => {
      const rawValue = totals[columnIndex];
      const isLabel = columnIndex === 0;
      const value = isLabel ? (rawValue || 'TOTALES') : rawValue;
      writeCell(ws, totalRow, columnIndex + 1, value, {
        type: isLabel ? 'text' : (column.type || 'text'),
        bold: true,
        color: COLORS.brandDark,
        fillColor: COLORS.goldSoft,
        borderColor: COLORS.gold,
        align: isLabel ? 'left' : (column.align || null),
      });
      const cell = ws.getCell(totalRow, columnIndex + 1);
      cell.border = {
        ...thinBorder(COLORS.gold),
        top: { style: 'double', color: { argb: COLORS.gold } },
      };
    });
    ws.getRow(totalRow).height = 24;
  }

  const footerRow = (totals ? lastDataRow + 1 : lastDataRow) + 2;
  if (notes.length > 0) {
    notes.forEach((note, index) => {
      const row = footerRow + index;
      ws.mergeCells(row, 1, row, columnCount);
      const cell = ws.getCell(row, 1);
      cell.value = note;
      cell.font = cellFont({ italic: true, size: 8, color: COLORS.textMuted });
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true, indent: 1 };
      ws.getRow(row).height = 16;
    });
  }

  return ws;
}

function addSectionBar(ws, row, text, columnCount = 8) {
  ws.mergeCells(row, 1, row, columnCount);
  const cell = ws.getCell(row, 1);
  cell.value = text;
  cell.fill = fill(COLORS.brandMid);
  cell.font = cellFont({ bold: true, size: 10, color: COLORS.white });
  cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(row).height = 24;
}

function writeSummaryTable(ws, startRow, title, columns, rows, totals = null, options = {}) {
  const columnCount = columns.length;
  addSectionBar(ws, startRow, title, 8);
  const headerRow = startRow + 1;
  columns.forEach((column, index) => {
    const cell = ws.getCell(headerRow, index + 1);
    cell.value = column.header;
    cell.fill = fill(COLORS.brandSoft);
    cell.font = cellFont({ bold: true, size: 9, color: COLORS.brandMid });
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = thinBorder(COLORS.borderStrong);
  });
  ws.getRow(headerRow).height = 26;

  rows.forEach((row, rowIndex) => {
    const excelRow = headerRow + 1 + rowIndex;
    columns.forEach((column, columnIndex) => {
      const value = row[columnIndex];
      const extra = options.cellStyle ? options.cellStyle(row, columnIndex, value) : null;
      writeCell(ws, excelRow, columnIndex + 1, value, {
        type: column.type || 'text',
        align: column.align || null,
        wrapText: column.wrapText || false,
        fillColor: extra?.fillColor || (rowIndex % 2 === 1 ? COLORS.zebra : null),
        color: extra?.color || COLORS.text,
        bold: extra?.bold || false,
      });
    });
  });

  let lastRow = headerRow + rows.length;
  if (totals) {
    lastRow += 1;
    columns.forEach((column, columnIndex) => {
      const value = columnIndex === 0 ? (totals[0] || 'TOTALES') : totals[columnIndex];
      writeCell(ws, lastRow, columnIndex + 1, value, {
        type: columnIndex === 0 ? 'text' : (column.type || 'text'),
        bold: true,
        color: COLORS.brandDark,
        fillColor: COLORS.goldSoft,
        borderColor: COLORS.gold,
        align: columnIndex === 0 ? 'left' : (column.align || null),
      });
      const cell = ws.getCell(lastRow, columnIndex + 1);
      cell.border = {
        ...thinBorder(COLORS.gold),
        top: { style: 'double', color: { argb: COLORS.gold } },
      };
    });
  }

  return lastRow + 2;
}

function writeKpiPair(ws, row, left, right) {
  const items = [left, right];
  items.forEach((item, index) => {
    if (!item) return;
    const labelColumn = index === 0 ? 1 : 3;
    const valueColumn = index === 0 ? 2 : 4;
    const labelCell = writeCell(ws, row, labelColumn, item.label, {
      type: 'text',
      bold: true,
      size: 9,
      color: COLORS.brandMid,
      fillColor: COLORS.brandSoft2,
      wrapText: true,
    });
    labelCell.alignment = { ...labelCell.alignment, indent: 1 };
    writeCell(ws, row, valueColumn, item.value, {
      type: item.type || 'money',
      bold: true,
      size: 11,
      color: item.color || COLORS.brandDark,
      align: item.type === 'text' ? 'left' : 'right',
      wrapText: true,
    });
  });
  ws.getRow(row).height = 22;
}

function buildTotals(columns, rows) {
  return columns.map((column, index) => {
    if (index === 0) return 'TOTALES';
    if (column.total !== true) return null;
    const total = (rows || []).reduce((sum, row) => sum + Number(row[index] || 0), 0);
    return total;
  });
}

async function downloadWorkbook(workbook, fileName) {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  if (link.parentNode) link.parentNode.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return fileName;
}

function createWorkbook(ExcelJS, businessName, generatedAt) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Mi Ganancia';
  workbook.lastModifiedBy = 'Mi Ganancia';
  workbook.created = generatedAt;
  workbook.modified = generatedAt;
  workbook.company = businessName || 'Mi restaurante';
  workbook.subject = 'Reporte de restaurante';
  workbook.title = 'Reporte gerencial';
  return workbook;
}

function baseSubtitle({ businessName, period, branchName, generatedAt }) {
  return `${businessName} · ${period} · ${branchName} · Generado: ${formatDateTimeShort(generatedAt)}`;
}

function salesSheetData(ctx) {
  const { periodSales, itemsBySale, branches } = ctx;
  const rows = [...periodSales]
    .sort((a, b) => (toDate(a.createdAt || a.created_at)?.getTime() || 0) - (toDate(b.createdAt || b.created_at)?.getTime() || 0))
    .map((sale, index) => {
      const date = toDate(sale.createdAt || sale.created_at);
      const amounts = getSalePaymentAmounts(sale);
      const cancelled = sale.status === 'cancelled';
      return {
        values: [
          index + 1,
          date,
          date ? `${pad2(date.getHours())}:${pad2(date.getMinutes())}` : '',
          sale.clientName || sale.client_name || 'S/N',
          sale.clientNit || sale.client_nit || '',
          sale.sellerName || sale.seller_name || '',
          paymentLabel(sale.paymentMethod || sale.payment_method),
          cancelled ? 'Cancelada' : 'Completada',
          Number(sale.itemCount ?? sale.item_count ?? 0),
          Number(sale.total || 0),
          amounts.cash,
          amounts.qr,
          amounts.fiado,
          branchLabelOf(saleBranchId(sale, ctx.mainBranchId), branches),
          saleItemsSummary(itemsBySale.get(sale.id) || []),
        ],
        cancelled,
      };
    });
  return rows;
}

const SALES_COLUMNS = [
  { header: 'N°', type: 'integer', width: 7 },
  { header: 'Fecha', type: 'date', width: 12 },
  { header: 'Hora', type: 'text', width: 8, align: 'center' },
  { header: 'Consumo / Cliente', type: 'text', width: 22, wrapText: true },
  { header: 'NIT', type: 'text', width: 12 },
  { header: 'Vendedor', type: 'text', width: 18, wrapText: true },
  { header: 'Método', type: 'text', width: 12, align: 'center' },
  { header: 'Estado', type: 'text', width: 12, align: 'center' },
  { header: 'Ítems', type: 'integer', width: 8, total: true },
  { header: 'Total (Bs)', type: 'money', width: 13, total: true },
  { header: 'Efectivo (Bs)', type: 'money', width: 13, total: true },
  { header: 'QR (Bs)', type: 'money', width: 12, total: true },
  { header: 'Fiado (Bs)', type: 'money', width: 12, total: true },
  { header: 'Sede', type: 'text', width: 18, wrapText: true },
  { header: 'Pedido', type: 'text', width: 38, wrapText: true },
];

function addSalesSheet(workbook, ctx) {
  const rowsWithMeta = salesSheetData(ctx);
  const activeRows = rowsWithMeta.filter((row) => !row.cancelled).map((row) => row.values);
  const totals = buildTotals(SALES_COLUMNS, activeRows);
  return addTableSheet(workbook, {
    name: 'Ventas',
    title: 'VENTAS Y PEDIDOS',
    subtitle: baseSubtitle(ctx) + ` · ${ctx.activeSales.length} pedidos · Bs ${ctx.totals.revenue.toFixed(2)}`,
    columns: SALES_COLUMNS,
    rows: rowsWithMeta.map((row) => row.values),
    totals,
    tabColor: COLORS.brand,
    rowStyle: (row, index) => (rowsWithMeta[index]?.cancelled
      ? { fillColor: COLORS.dangerSoft, color: COLORS.danger }
      : null),
    cellStyle: (row, columnIndex) => {
      if (columnIndex === 7) {
        const cancelled = row[7] === 'Cancelada';
        return {
          fillColor: cancelled ? COLORS.dangerSoft : COLORS.successSoft,
          color: cancelled ? COLORS.danger : COLORS.success,
          bold: true,
        };
      }
      return null;
    },
    notes: [
      'Los totales no incluyen pedidos cancelados. Los pedidos cancelados se muestran en rojo para auditoría.',
      'Método “Mixto” reparte el monto entre efectivo y QR según lo registrado en la venta.',
    ],
    freezeFirstColumn: false,
  });
}

function addSaleItemsSheet(workbook, ctx) {
  const columns = [
    { header: 'Fecha', type: 'date', width: 12 },
    { header: 'Hora', type: 'text', width: 8, align: 'center' },
    { header: 'Pedido N°', type: 'integer', width: 9 },
    { header: 'Consumo / Cliente', type: 'text', width: 20, wrapText: true },
    { header: 'Producto', type: 'text', width: 30, wrapText: true },
    { header: 'Categoría', type: 'text', width: 16, wrapText: true },
    { header: 'Presentación', type: 'text', width: 14, wrapText: true },
    { header: 'Cantidad', type: 'integer', width: 9, total: true },
    { header: 'Unidades base', type: 'integer', width: 11, total: true },
    { header: 'Precio unit. (Bs)', type: 'money', width: 12 },
    { header: 'Subtotal (Bs)', type: 'money', width: 13, total: true },
    { header: 'Costo unit. (Bs)', type: 'money', width: 12 },
    { header: 'Costo total (Bs)', type: 'money', width: 13, total: true },
    { header: 'Ganancia (Bs)', type: 'money', width: 13, total: true },
    { header: 'Margen', type: 'percent', width: 9 },
    { header: 'Vendedor', type: 'text', width: 17, wrapText: true },
    { header: 'Método', type: 'text', width: 11, align: 'center' },
    { header: 'Sede', type: 'text', width: 17, wrapText: true },
  ];

  const salesSorted = [...ctx.activeSales].sort((a, b) => (toDate(a.createdAt || a.created_at)?.getTime() || 0) - (toDate(b.createdAt || b.created_at)?.getTime() || 0));
  const saleNumberById = new Map(salesSorted.map((sale, index) => [sale.id, index + 1]));
  const rows = [];
  salesSorted.forEach((sale) => {
    const date = toDate(sale.createdAt || sale.created_at);
    const items = ctx.itemsBySale.get(sale.id) || [];
    items.forEach((item) => {
      const baseQty = itemBaseQty(item);
      const unitCost = itemUnitCost(item, ctx.productsById.get(item.productId || item.product_id));
      const revenue = itemRevenue(item);
      const cost = unitCost === null ? null : unitCost * baseQty;
      rows.push([
        date,
        date ? `${pad2(date.getHours())}:${pad2(date.getMinutes())}` : '',
        saleNumberById.get(sale.id) || '',
        sale.clientName || sale.client_name || 'S/N',
        item.productName || item.product_name || 'Producto',
        item.category || 'Otros',
        item.presentation || '',
        Number(item.quantity || 0),
        baseQty,
        Number(item.price || 0),
        revenue,
        unitCost,
        cost,
        cost === null ? null : revenue - cost,
        cost !== null && revenue > 0 ? (revenue - cost) / revenue : null,
        sale.sellerName || sale.seller_name || '',
        paymentLabel(sale.paymentMethod || sale.payment_method),
        branchLabelOf(saleBranchId(sale, ctx.mainBranchId), ctx.branches),
      ]);
    });
  });

  return addTableSheet(workbook, {
    name: 'Detalle productos',
    title: 'DETALLE DE PRODUCTOS VENDIDOS',
    subtitle: baseSubtitle(ctx) + ` · ${rows.length} líneas de venta`,
    columns,
    rows,
    totals: buildTotals(columns, rows),
    tabColor: COLORS.brand,
    notes: [
      'Costo y ganancia se calculan con el costo de compra guardado en cada ítem.',
      '“Unidades base” convierte paquetes o presentaciones a unidades simples para comparar cantidades.',
    ],
  });
}

function addRankingSheet(workbook, ctx) {
  const columns = [
    { header: '#', type: 'integer', width: 7 },
    { header: 'Producto', type: 'text', width: 32, wrapText: true },
    { header: 'Categoría', type: 'text', width: 17, wrapText: true },
    { header: 'Tipo', type: 'text', width: 10, align: 'center' },
    { header: 'Cantidad vendida', type: 'integer', width: 11, total: true },
    { header: 'Unidades base', type: 'integer', width: 11, total: true },
    { header: 'Precio promedio (Bs)', type: 'money', width: 13 },
    { header: 'Ventas (Bs)', type: 'money', width: 14, total: true },
    { header: 'Costo (Bs)', type: 'money', width: 13, total: true },
    { header: 'Ganancia (Bs)', type: 'money', width: 14, total: true },
    { header: 'Margen', type: 'percent', width: 9 },
    { header: 'Participación', type: 'percent', width: 11 },
  ];

  const rows = ctx.productRanking.map((product, index) => [
    index + 1,
    product.name,
    product.category,
    product.isDish ? 'Plato' : 'Producto',
    product.qty,
    product.baseQty,
    product.avgPrice,
    product.revenue,
    product.hasCost ? product.cost : null,
    product.profit,
    product.margin,
    product.share,
  ]);

  return addTableSheet(workbook, {
    name: 'Ranking productos',
    title: 'RANKING Y RENTABILIDAD DE PRODUCTOS',
    subtitle: baseSubtitle(ctx) + ` · ${ctx.productRanking.length} productos · Bs ${ctx.totals.revenue.toFixed(2)} vendidos`,
    columns,
    rows,
    totals: buildTotals(columns, rows),
    tabColor: COLORS.gold,
    cellStyle: (row, columnIndex) => {
      if (columnIndex === 0 && Number(row[0]) <= 3) {
        return { fillColor: COLORS.goldSoft, color: COLORS.gold, bold: true };
      }
      if (columnIndex === 10 && row[10] !== null && row[10] !== undefined) {
        const margin = Number(row[10]);
        if (margin < 0.2) return { color: COLORS.danger, bold: true };
        if (margin >= 0.5) return { color: COLORS.success, bold: true };
      }
      return null;
    },
    notes: [
      'La participación se calcula sobre las ventas del período.',
      'Los productos sin costo de compra registrado muestran ganancia y margen vacíos.',
    ],
    freezeFirstColumn: false,
  });
}

function addCategorySheet(workbook, ctx) {
  const columns = [
    { header: 'Categoría', type: 'text', width: 24, wrapText: true },
    { header: 'Unidades vendidas', type: 'integer', width: 14, total: true },
    { header: 'Ventas (Bs)', type: 'money', width: 15, total: true },
    { header: 'Participación', type: 'percent', width: 13 },
  ];
  const rows = ctx.categorySales.map((row) => [row.category, row.units, row.revenue, row.share]);
  return addTableSheet(workbook, {
    name: 'Ventas por categoría',
    title: 'VENTAS POR CATEGORÍA',
    subtitle: baseSubtitle(ctx),
    columns,
    rows,
    totals: buildTotals(columns, rows),
    tabColor: COLORS.brand,
    landscape: false,
    notes: ['Las categorías se toman de cada producto vendido.'],
  });
}

function addInventorySheet(workbook, ctx) {
  const columns = [
    { header: 'Producto', type: 'text', width: 30, wrapText: true },
    { header: 'Categoría', type: 'text', width: 17, wrapText: true },
    { header: 'Tipo', type: 'text', width: 10, align: 'center' },
    { header: 'Código', type: 'text', width: 14 },
    { header: 'Unidad', type: 'text', width: 10, align: 'center' },
    { header: 'Stock actual', type: 'integer', width: 11 },
    { header: 'Stock mínimo', type: 'integer', width: 11 },
    { header: 'Estado', type: 'text', width: 12, align: 'center' },
    { header: 'Costo unit. (Bs)', type: 'money', width: 12 },
    { header: 'Precio venta (Bs)', type: 'money', width: 13 },
    { header: 'Margen unit.', type: 'percent', width: 11 },
    { header: 'Valor a costo (Bs)', type: 'money', width: 14, total: true },
    { header: 'Valor a venta (Bs)', type: 'money', width: 14, total: true },
    { header: 'Disponible', type: 'text', width: 10, align: 'center' },
  ];
  const rows = ctx.inventory.map((row) => [
    row.name,
    row.category,
    row.type,
    row.barcode,
    row.unit,
    row.stock,
    row.minStock,
    row.status,
    row.cost,
    row.price,
    row.margin,
    row.stockValue,
    row.saleValue,
    row.available,
  ]);

  return addTableSheet(workbook, {
    name: 'Inventario',
    title: 'INVENTARIO Y STOCK',
    subtitle: baseSubtitle(ctx) + ` · Valor a costo: Bs ${ctx.totals.inventoryValue.toFixed(2)} · Bajo stock: ${ctx.totals.lowStockCount}`,
    columns,
    rows,
    totals: buildTotals(columns, rows),
    tabColor: COLORS.success,
    cellStyle: (row, columnIndex) => {
      const status = row[7];
      if (columnIndex === 5 || columnIndex === 7) {
        if (status === 'Agotado') return { fillColor: COLORS.dangerSoft, color: COLORS.danger, bold: true };
        if (status === 'Stock bajo') return { fillColor: COLORS.warningSoft, color: COLORS.warning, bold: true };
        return { fillColor: COLORS.successSoft, color: COLORS.success, bold: true };
      }
      return null;
    },
    notes: [
      'El stock corresponde a la sede seleccionada. Si el negocio no usa stock por sede, se muestra el stock general.',
      '“Valor a costo” usa el último costo de compra registrado. Los productos sin costo muestran la columna vacía.',
    ],
    freezeFirstColumn: true,
  });
}

function addLowStockSheet(workbook, ctx) {
  const columns = [
    { header: 'Producto', type: 'text', width: 30, wrapText: true },
    { header: 'Categoría', type: 'text', width: 18, wrapText: true },
    { header: 'Stock actual', type: 'integer', width: 11 },
    { header: 'Stock mínimo', type: 'integer', width: 11 },
    { header: 'Faltante', type: 'integer', width: 10 },
    { header: 'Estado', type: 'text', width: 12, align: 'center' },
    { header: 'Costo unit. (Bs)', type: 'money', width: 12 },
    { header: 'Valor para reponer (Bs)', type: 'money', width: 16, total: true },
  ];
  const low = ctx.inventory.filter((row) => row.status !== 'Disponible');
  const rows = low.map((row) => {
    const missing = Math.max(0, row.minStock - row.stock);
    return [
      row.name,
      row.category,
      row.stock,
      row.minStock,
      missing,
      row.status,
      row.cost,
      row.cost === null ? null : missing * row.cost,
    ];
  });
  return addTableSheet(workbook, {
    name: 'Stock bajo',
    title: 'PRODUCTOS PARA REPONER',
    subtitle: baseSubtitle(ctx) + ` · ${low.length} productos requieren atención`,
    columns,
    rows,
    totals: buildTotals(columns, rows),
    tabColor: COLORS.warning,
    landscape: false,
    cellStyle: (row, columnIndex) => {
      if (columnIndex === 5) {
        return row[5] === 'Agotado'
          ? { fillColor: COLORS.dangerSoft, color: COLORS.danger, bold: true }
          : { fillColor: COLORS.warningSoft, color: COLORS.warning, bold: true };
      }
      return null;
    },
    notes: ['“Valor para reponer” estima el costo de volver al stock mínimo con el último costo de compra.'],
  });
}

function addPurchasesSheet(workbook, ctx) {
  const columns = [
    { header: 'Fecha', type: 'date', width: 12 },
    { header: 'Producto', type: 'text', width: 28, wrapText: true },
    { header: 'Proveedor', type: 'text', width: 20, wrapText: true },
    { header: 'Cantidad', type: 'integer', width: 9, total: true },
    { header: 'Presentación', type: 'text', width: 16, wrapText: true },
    { header: 'Costo unit. (Bs)', type: 'money', width: 12 },
    { header: 'Costos extra (Bs)', type: 'money', width: 13, total: true },
    { header: 'Total compra (Bs)', type: 'money', width: 14, total: true },
    { header: 'N° proforma', type: 'text', width: 15 },
    { header: 'Vence', type: 'date', width: 12 },
    { header: 'Sede', type: 'text', width: 17, wrapText: true },
    { header: 'Lote', type: 'text', width: 12 },
  ];
  const rows = [...ctx.purchases]
    .sort((a, b) => (toDate(a.createdAt || a.created_at)?.getTime() || 0) - (toDate(b.createdAt || b.created_at)?.getTime() || 0))
    .map((row) => [
      toDate(row.createdAt || row.created_at),
      row.productName || row.product_name || 'Producto',
      row.supplier || 'Sin proveedor',
      Number(row.quantity || 0),
      row.presentationName || row.presentation_name || (row.purchaseUnitType === 'package' ? 'Paquete' : 'Unidad'),
      Number(row.supplierPrice ?? row.supplier_price ?? 0),
      Number(row.additionalExpenses ?? row.additional_expenses ?? 0),
      Number(row.totalCost ?? row.total_cost ?? 0),
      row.proformaNumber || row.proforma_number || '',
      toDate(row.expiryDate || row.expiry_date),
      branchLabelOf(replenishmentBranchId(row, ctx.mainBranchId), ctx.branches),
      row.lotCode || row.lot_code || '',
    ]);

  return addTableSheet(workbook, {
    name: 'Compras',
    title: 'COMPRAS Y REPOSICIONES',
    subtitle: baseSubtitle(ctx) + ` · ${ctx.purchases.length} compras · Bs ${ctx.totals.purchasesTotal.toFixed(2)}`,
    columns,
    rows,
    totals: buildTotals(columns, rows),
    tabColor: COLORS.brandMid,
    notes: [
      'Los costos extra incluyen transporte, comisión y otros gastos de la compra.',
      'Las compras sin sede asignada se muestran en la sucursal principal.',
    ],
  });
}

function addPurchasesBySupplierSheet(workbook, ctx) {
  const columns = [
    { header: 'Proveedor', type: 'text', width: 26, wrapText: true },
    { header: 'Compras', type: 'integer', width: 10, total: true },
    { header: 'Costos extra (Bs)', type: 'money', width: 14, total: true },
    { header: 'Total comprado (Bs)', type: 'money', width: 16, total: true },
    { header: 'Participación', type: 'percent', width: 12 },
  ];
  const rows = ctx.purchasesBySupplier.map((row) => [row.supplier, row.count, row.extra, row.amount, row.share]);
  return addTableSheet(workbook, {
    name: 'Compras por proveedor',
    title: 'COMPRAS POR PROVEEDOR',
    subtitle: baseSubtitle(ctx),
    columns,
    rows,
    totals: buildTotals(columns, rows),
    tabColor: COLORS.brandMid,
    landscape: false,
    notes: ['Ordenado por monto comprado en el período.'],
  });
}

function addExpensesSheet(workbook, ctx) {
  const columns = [
    { header: 'Fecha', type: 'date', width: 12 },
    { header: 'Concepto', type: 'text', width: 30, wrapText: true },
    { header: 'Categoría', type: 'text', width: 18, wrapText: true },
    { header: 'Tipo', type: 'text', width: 10, align: 'center' },
    { header: 'Proveedor', type: 'text', width: 20, wrapText: true },
    { header: 'Comprobante', type: 'text', width: 14 },
    { header: 'Método', type: 'text', width: 16, wrapText: true },
    { header: 'Monto (Bs)', type: 'money', width: 14, total: true },
    { header: 'Sede', type: 'text', width: 17, wrapText: true },
    { header: 'Notas', type: 'text', width: 28, wrapText: true },
  ];
  const rows = [...ctx.expenses]
    .sort((a, b) => (toDate(a.createdAt || a.created_at)?.getTime() || 0) - (toDate(b.createdAt || b.created_at)?.getTime() || 0))
    .map((expense) => [
      toDate(expense.createdAt || expense.created_at),
      expense.description || 'Egreso',
      expense.category || 'Otros',
      (expense.expense_type || expense.expenseType) === 'fixed' ? 'Fijo' : 'Diario',
      expense.supplier || '',
      expense.invoice_number || '',
      EXPENSE_PAYMENT_LABELS[expense.payment_method] || expense.payment_method || 'Efectivo',
      Number(expense.amount || 0),
      branchLabelOf(expenseBranchId(expense, ctx.mainBranchId), ctx.branches),
      expense.notes || '',
    ]);

  return addTableSheet(workbook, {
    name: 'Egresos',
    title: 'GASTOS Y EGRESOS',
    subtitle: baseSubtitle(ctx) + ` · ${ctx.expenses.length} movimientos · Bs ${ctx.totals.expensesTotal.toFixed(2)}`,
    columns,
    rows,
    totals: buildTotals(columns, rows),
    tabColor: COLORS.danger,
    notes: ['Incluye gastos diarios y gastos fijos registrados en el período.'],
  });
}

function addExpensesByCategorySheet(workbook, ctx) {
  const columns = [
    { header: 'Categoría', type: 'text', width: 24, wrapText: true },
    { header: 'Movimientos', type: 'integer', width: 12, total: true },
    { header: 'Monto (Bs)', type: 'money', width: 15, total: true },
    { header: 'Participación', type: 'percent', width: 13 },
  ];
  const rows = ctx.expensesByCategory.map((row) => [row.category, row.count, row.amount, row.share]);
  return addTableSheet(workbook, {
    name: 'Egresos por categoría',
    title: 'EGRESOS POR CATEGORÍA',
    subtitle: baseSubtitle(ctx),
    columns,
    rows,
    totals: buildTotals(columns, rows),
    tabColor: COLORS.danger,
    landscape: false,
    notes: ['Ordenado por monto gastado en el período.'],
  });
}

function addCashSheets(workbook, ctx) {
  const sessionsById = new Map((ctx.sessions || []).map((session) => [session.id, session]));
  const columns = [
    { header: 'Fecha cierre', type: 'date', width: 12 },
    { header: 'Hora', type: 'text', width: 8, align: 'center' },
    { header: 'Sede', type: 'text', width: 18, wrapText: true },
    { header: 'Cajero', type: 'text', width: 20, wrapText: true },
    { header: 'Fondo inicial (Bs)', type: 'money', width: 13, total: true },
    { header: 'Ventas efectivo (Bs)', type: 'money', width: 14, total: true },
    { header: 'Ventas QR (Bs)', type: 'money', width: 13, total: true },
    { header: 'Gastos efectivo (Bs)', type: 'money', width: 14, total: true },
    { header: 'Esperado (Bs)', type: 'money', width: 13, total: true },
    { header: 'Contado (Bs)', type: 'money', width: 13, total: true },
    { header: 'Diferencia (Bs)', type: 'money', width: 13, total: true },
    { header: 'Observaciones', type: 'text', width: 30, wrapText: true },
    { header: 'Modalidad', type: 'text', width: 12, align: 'center' },
    { header: 'Entrada', type: 'datetime', width: 16 },
    { header: 'Salida', type: 'datetime', width: 16 },
  ];
  const rows = [...ctx.arqueos]
    .sort((a, b) => (toDate(a.closed_at || a.closedAt)?.getTime() || 0) - (toDate(b.closed_at || b.closedAt)?.getTime() || 0))
    .map((row) => {
      const date = toDate(row.closed_at || row.closedAt);
      const session = row.cash_session_id ? sessionsById.get(row.cash_session_id) : null;
      const mode = (row.local_cashier_id || session?.local_cashier_id) ? 'PC' : 'Celular';
      const checkIn = toDate(session?.check_in_at || session?.opened_at || row.period_start || row.periodStart);
      const checkOut = toDate(session?.check_out_at || row.closed_at || row.closedAt);
      return [
        date,
        date ? `${pad2(date.getHours())}:${pad2(date.getMinutes())}` : '',
        branchLabelOf(row.branch_id || row.branchId, ctx.branches),
        row.cashier_name || row.cashierName || '',
        Number(row.opening_cash ?? row.openingCash ?? 0),
        Number(row.cash_sales ?? row.cashSales ?? 0),
        Number(row.qr_sales ?? row.qrSales ?? 0),
        Number(row.cash_expenses ?? row.cashExpenses ?? 0),
        Number(row.expected_cash ?? row.expectedCash ?? 0),
        Number(row.counted_cash ?? row.countedCash ?? 0),
        Number(row.difference || 0),
        row.notes || '',
        mode,
        checkIn,
        checkOut,
      ];
    });

  const ws = addTableSheet(workbook, {
    name: 'Cierres de caja',
    title: 'CIERRES Y ARQUEOS DE CAJA',
    subtitle: baseSubtitle(ctx) + ` · ${rows.length} cierres · Diferencia: Bs ${ctx.totals.cashDifference.toFixed(2)}`,
    columns,
    rows,
    totals: buildTotals(columns, rows),
    tabColor: COLORS.gold,
    cellStyle: (row, columnIndex) => {
      if (columnIndex === 10 && Number(row[10] || 0) !== 0) {
        return { fillColor: COLORS.dangerSoft, color: COLORS.danger, bold: true };
      }
      if (columnIndex === 10) return { fillColor: COLORS.successSoft, color: COLORS.success, bold: true };
      return null;
    },
    notes: [
      'Diferencia = efectivo contado − efectivo esperado. Una diferencia distinta de cero requiere observación.',
      'Los cierres sin sede asignada se muestran en la sucursal principal.',
    ],
  });

  const sessionColumns = [
    { header: 'Sede', type: 'text', width: 20, wrapText: true },
    { header: 'Cajero', type: 'text', width: 22, wrapText: true },
    { header: 'Modalidad', type: 'text', width: 12, align: 'center' },
    { header: 'Turno', type: 'text', width: 18, wrapText: true },
    { header: 'Fondo inicial (Bs)', type: 'money', width: 14, total: true },
    { header: 'Entrada', type: 'datetime', width: 16 },
    { header: 'Estado', type: 'text', width: 12, align: 'center' },
  ];
  const sessionRows = ctx.sessions
    .filter((row) => (row.status || '') === 'open')
    .map((row) => [
      branchLabelOf(row.branch_id || row.branchId, ctx.branches),
      row.cashier_name || row.cashierName || '',
      row.local_cashier_id ? 'PC' : 'Celular',
      row.shift_label || 'Sin turno',
      Number(row.opening_cash ?? row.openingCash ?? 0),
      toDate(row.check_in_at || row.opened_at || row.openedAt),
      'Abierta',
    ]);
  addTableSheet(workbook, {
    name: 'Sesiones abiertas',
    title: 'SESIONES DE CAJA ABIERTAS',
    subtitle: baseSubtitle(ctx) + ` · ${sessionRows.length} cajas abiertas`,
    columns: sessionColumns,
    rows: sessionRows,
    totals: buildTotals(sessionColumns, sessionRows),
    tabColor: COLORS.gold,
    landscape: false,
    notes: ['Estas cajas todavía no tienen arqueo de cierre.'],
  });

  return ws;
}

function addDebtsSheet(workbook, ctx) {
  const columns = [
    { header: 'Fecha', type: 'date', width: 12 },
    { header: 'Cliente', type: 'text', width: 24, wrapText: true },
    { header: 'Teléfono', type: 'text', width: 14 },
    { header: 'NIT', type: 'text', width: 12 },
    { header: 'Concepto', type: 'text', width: 28, wrapText: true },
    { header: 'Monto (Bs)', type: 'money', width: 14, total: true },
    { header: 'Vence', type: 'date', width: 12 },
    { header: 'Días', type: 'integer', width: 8 },
    { header: 'Estado', type: 'text', width: 12, align: 'center' },
    { header: 'Fecha pago', type: 'date', width: 12 },
    { header: 'Método de cobro', type: 'text', width: 15, wrapText: true },
  ];
  const rows = ctx.debts.map((debt) => [
    debt.date,
    debt.client,
    debt.phone,
    debt.nit,
    debt.description,
    debt.amount,
    debt.due,
    debt.days,
    debt.status,
    debt.paidAt,
    debt.paymentMethod ? (EXPENSE_PAYMENT_LABELS[debt.paymentMethod] || debt.paymentMethod) : '',
  ]);

  return addTableSheet(workbook, {
    name: 'Fiados',
    title: 'FIADOS Y CUENTAS POR COBRAR',
    subtitle: baseSubtitle(ctx) + ` · Pendiente: Bs ${ctx.totals.pendingDebt.toFixed(2)} · Vencidos: ${ctx.totals.overdueDebtCount}`,
    columns,
    rows,
    totals: buildTotals(columns, rows),
    tabColor: COLORS.warning,
    cellStyle: (row, columnIndex) => {
      if (columnIndex === 8) {
        if (row[8] === 'Vencido') return { fillColor: COLORS.dangerSoft, color: COLORS.danger, bold: true };
        if (row[8] === 'Pendiente') return { fillColor: COLORS.warningSoft, color: COLORS.warning, bold: true };
        return { fillColor: COLORS.successSoft, color: COLORS.success, bold: true };
      }
      if (columnIndex === 7 && Number(row[7] || 0) > 0 && row[8] === 'Vencido') {
        return { color: COLORS.danger, bold: true };
      }
      return null;
    },
    notes: [
      'Los fiados vencidos se muestran en rojo. El total pendiente incluye todos los fiados abiertos.',
      'Los fiados pagados se incluyen si su fecha de pago cae dentro del período seleccionado.',
    ],
  });
}

function addSummarySheet(workbook, ctx) {
  const ws = workbook.addWorksheet('Resumen', {
    views: [{ state: 'frozen', ySplit: 0 }],
    pageSetup: {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: { left: 0.45, right: 0.45, top: 0.6, bottom: 0.6, header: 0.2, footer: 0.2 },
    },
    properties: { tabColor: { argb: COLORS.brandDark }, defaultRowHeight: 18 },
  });
  ws.columns = [
    { width: 33 },
    { width: 18 },
    { width: 30 },
    { width: 18 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
    { width: 18 },
  ];

  applyTitle(ws, 'REPORTE GERENCIAL DEL RESTAURANTE', baseSubtitle(ctx), 8);

  addSectionBar(ws, 4, 'RESUMEN DEL PERÍODO', 8);
  const kpis = [
    [
      { label: 'Ventas del período', value: ctx.totals.revenue, type: 'money' },
      { label: 'N° de pedidos', value: ctx.activeSales.length, type: 'integer' },
    ],
    [
      { label: 'Ticket promedio', value: ctx.totals.avgTicket, type: 'money' },
      { label: 'Unidades vendidas', value: ctx.totals.itemsSold, type: 'integer' },
    ],
    [
      { label: 'Cobrado en efectivo', value: ctx.totals.payment.cash, type: 'money' },
      { label: 'Cobrado por QR', value: ctx.totals.payment.qr, type: 'money' },
    ],
    [
      { label: 'Ventas fiadas', value: ctx.totals.payment.fiado, type: 'money' },
      { label: 'Costo de ventas', value: ctx.totals.cogs, type: 'money' },
    ],
    [
      { label: 'Ganancia bruta', value: ctx.totals.grossProfit, type: 'money', color: ctx.totals.grossProfit >= 0 ? COLORS.success : COLORS.danger },
      { label: 'Gastos del período', value: ctx.totals.expensesTotal, type: 'money', color: COLORS.danger },
    ],
    [
      { label: 'Ganancia neta', value: ctx.totals.netProfit, type: 'money', color: ctx.totals.netProfit >= 0 ? COLORS.success : COLORS.danger },
      { label: 'Margen neto', value: ctx.totals.margin, type: 'percent', color: ctx.totals.margin >= 0 ? COLORS.success : COLORS.danger },
    ],
    [
      { label: 'Compras / reposiciones', value: ctx.totals.purchasesTotal, type: 'money' },
      { label: 'Valor del inventario', value: ctx.totals.inventoryValue, type: 'money' },
    ],
    [
      { label: 'Productos con stock bajo', value: ctx.totals.lowStockCount, type: 'integer', color: ctx.totals.lowStockCount > 0 ? COLORS.warning : COLORS.success },
      { label: 'Fiados pendientes', value: ctx.totals.pendingDebt, type: 'money', color: ctx.totals.pendingDebt > 0 ? COLORS.warning : COLORS.success },
    ],
  ];
  kpis.forEach((pair, index) => writeKpiPair(ws, 5 + index, pair[0], pair[1]));

  let row = 14;
  const dayColumns = [
    { header: 'Fecha', type: 'date' },
    { header: 'Pedidos', type: 'integer' },
    { header: 'Ventas (Bs)', type: 'money' },
    { header: 'Efectivo (Bs)', type: 'money' },
    { header: 'QR (Bs)', type: 'money' },
    { header: 'Fiado (Bs)', type: 'money' },
    { header: 'Ticket prom. (Bs)', type: 'money' },
  ];
  const dayRows = ctx.salesByDay.map((day) => [
    day.date,
    day.orders,
    day.revenue,
    day.cash,
    day.qr,
    day.fiado,
    day.avgTicket,
  ]);
  const dayTotals = [
    'TOTALES',
    ctx.activeSales.length,
    ctx.totals.revenue,
    ctx.totals.payment.cash,
    ctx.totals.payment.qr,
    ctx.totals.payment.fiado,
    ctx.totals.avgTicket,
  ];
  row = writeSummaryTable(ws, row, 'VENTAS POR DÍA', dayColumns, dayRows, dayTotals);

  const paymentColumns = [
    { header: 'Método de pago', type: 'text' },
    { header: 'Movimientos', type: 'integer' },
    { header: 'Monto (Bs)', type: 'money' },
    { header: 'Participación', type: 'percent' },
  ];
  const paymentRows = [
    ['Efectivo', ctx.paymentRows.cash.count, ctx.paymentRows.cash.amount, ctx.totals.revenue ? ctx.paymentRows.cash.amount / ctx.totals.revenue : 0],
    ['QR', ctx.paymentRows.qr.count, ctx.paymentRows.qr.amount, ctx.totals.revenue ? ctx.paymentRows.qr.amount / ctx.totals.revenue : 0],
    ['Fiado', ctx.paymentRows.fiado.count, ctx.paymentRows.fiado.amount, ctx.totals.revenue ? ctx.paymentRows.fiado.amount / ctx.totals.revenue : 0],
  ];
  if (ctx.paymentRows.other.amount > 0) {
    paymentRows.push(['Otros', ctx.paymentRows.other.count, ctx.paymentRows.other.amount, ctx.totals.revenue ? ctx.paymentRows.other.amount / ctx.totals.revenue : 0]);
  }
  const paymentMovementCount = paymentRows.reduce((sum, paymentRow) => sum + Number(paymentRow[1] || 0), 0);
  row = writeSummaryTable(ws, row, 'MÉTODOS DE PAGO', paymentColumns, paymentRows, [
    'TOTALES',
    paymentMovementCount,
    ctx.totals.revenue,
    ctx.totals.revenue > 0 ? 1 : 0,
  ]);

  const categoryColumns = [
    { header: 'Categoría', type: 'text' },
    { header: 'Unidades', type: 'integer' },
    { header: 'Ventas (Bs)', type: 'money' },
    { header: 'Participación', type: 'percent' },
  ];
  const categoryRows = ctx.categorySales.map((category) => [category.category, category.units, category.revenue, category.share]);
  row = writeSummaryTable(ws, row, 'VENTAS POR CATEGORÍA', categoryColumns, categoryRows, [
    'TOTALES',
    ctx.totals.itemsSold,
    ctx.totals.revenue,
    ctx.totals.revenue > 0 ? 1 : 0,
  ]);

  const topColumns = [
    { header: 'Producto', type: 'text' },
    { header: 'Categoría', type: 'text' },
    { header: 'Unidades', type: 'integer' },
    { header: 'Ventas (Bs)', type: 'money' },
    { header: 'Ganancia (Bs)', type: 'money' },
    { header: 'Margen', type: 'percent' },
  ];
  const topRows = ctx.productRanking.slice(0, 10).map((product) => [
    product.name,
    product.category,
    product.baseQty,
    product.revenue,
    product.profit,
    product.margin,
  ]);
  row = writeSummaryTable(ws, row, 'TOP 10 PRODUCTOS', topColumns, topRows, null);

  const expenseColumns = [
    { header: 'Categoría', type: 'text' },
    { header: 'Movimientos', type: 'integer' },
    { header: 'Monto (Bs)', type: 'money' },
    { header: 'Participación', type: 'percent' },
  ];
  const expenseRows = ctx.expensesByCategory.map((category) => [category.category, category.count, category.amount, category.share]);
  row = writeSummaryTable(ws, row, 'GASTOS POR CATEGORÍA', expenseColumns, expenseRows, [
    'TOTALES',
    ctx.expenses.length,
    ctx.totals.expensesTotal,
    ctx.totals.expensesTotal > 0 ? 1 : 0,
  ]);

  const purchaseColumns = [
    { header: 'Proveedor', type: 'text' },
    { header: 'Compras', type: 'integer' },
    { header: 'Monto (Bs)', type: 'money' },
    { header: 'Participación', type: 'percent' },
  ];
  const purchaseRows = ctx.purchasesBySupplier.map((supplier) => [supplier.supplier, supplier.count, supplier.amount, supplier.share]);
  row = writeSummaryTable(ws, row, 'COMPRAS POR PROVEEDOR', purchaseColumns, purchaseRows, [
    'TOTALES',
    ctx.purchases.length,
    ctx.totals.purchasesTotal,
    ctx.totals.purchasesTotal > 0 ? 1 : 0,
  ]);

  const alertColumns = [
    { header: 'Producto', type: 'text' },
    { header: 'Categoría', type: 'text' },
    { header: 'Stock', type: 'integer' },
    { header: 'Mínimo', type: 'integer' },
    { header: 'Estado', type: 'text' },
    { header: 'Valor para reponer (Bs)', type: 'money' },
  ];
  const alertRows = ctx.inventory
    .filter((product) => product.status !== 'Disponible')
    .slice(0, 20)
    .map((product) => {
      const missing = Math.max(0, product.minStock - product.stock);
      return [
        product.name,
        product.category,
        product.stock,
        product.minStock,
        product.status,
        product.cost === null ? null : missing * product.cost,
      ];
    });
  row = writeSummaryTable(ws, row, 'ALERTAS DE INVENTARIO', alertColumns, alertRows, null, {
    cellStyle: (dataRow, columnIndex) => {
      if (columnIndex !== 4) return null;
      return dataRow[4] === 'Agotado'
        ? { fillColor: COLORS.dangerSoft, color: COLORS.danger, bold: true }
        : { fillColor: COLORS.warningSoft, color: COLORS.warning, bold: true };
    },
  });

  const debtColumns = [
    { header: 'Cliente', type: 'text' },
    { header: 'Teléfono', type: 'text' },
    { header: 'Monto (Bs)', type: 'money' },
    { header: 'Vence', type: 'date' },
    { header: 'Días', type: 'integer' },
    { header: 'Estado', type: 'text' },
  ];
  const debtRows = ctx.debts
    .filter((debt) => debt.pending)
    .slice(0, 15)
    .map((debt) => [debt.client, debt.phone, debt.amount, debt.due, debt.days, debt.status]);
  row = writeSummaryTable(ws, row, 'FIADOS PENDIENTES', debtColumns, debtRows, null, {
    cellStyle: (dataRow, columnIndex) => {
      if (columnIndex !== 5) return null;
      return dataRow[5] === 'Vencido'
        ? { fillColor: COLORS.dangerSoft, color: COLORS.danger, bold: true }
        : { fillColor: COLORS.warningSoft, color: COLORS.warning, bold: true };
    },
  });

  ws.mergeCells(row, 1, row, 8);
  const footer = ws.getCell(row, 1);
  footer.value = 'Generado por Mi Ganancia · Los montos están en bolivianos (Bs) · Documento listo para imprimir o compartir.';
  footer.font = cellFont({ italic: true, size: 8, color: COLORS.textMuted });
  footer.alignment = { vertical: 'middle', horizontal: 'center' };

  ws.headerFooter.oddFooter = `&L&8${ctx.businessName}&C&8${ctx.period}&R&8Página &P de &N`;
  return ws;
}

async function buildContext(businessId, options) {
  const kind = options.kind || 'full';
  const range = options.range || 'month';
  const now = options.now instanceof Date ? options.now : new Date();
  const { start, end } = getRangeBounds(range, now);
  const period = rangeLabel(range, start, end);
  const branches = await loadBranches(businessId, options.branches);
  const mainBranchId = resolveMainBranchId(branches);
  const branchId = options.branchId || null;
  const businessName = options.businessName || 'Mi restaurante';
  const branchName = branchLabelOf(branchId, branches);

  const needsSales = ['full', 'sales', 'products'].includes(kind);
  const needsProducts = ['full', 'inventory', 'products'].includes(kind);
  const needsExpenses = ['full', 'expenses'].includes(kind);
  const needsPurchases = ['full', 'purchases'].includes(kind);
  const needsCash = ['full', 'cash'].includes(kind);
  const needsDebts = ['full', 'debts'].includes(kind);
  const needsBranchStocks = ['full', 'inventory'].includes(kind) && !!branchId;

  const [
    allSales,
    allItems,
    products,
    allExpenses,
    allReplenishments,
    allArqueos,
    allSessions,
    allDebts,
    branchStocks,
  ] = await Promise.all([
    needsSales ? getSales(businessId) : Promise.resolve([]),
    needsSales ? getSaleItemsAll(businessId) : Promise.resolve([]),
    needsProducts ? getProducts(businessId) : Promise.resolve([]),
    needsExpenses ? getAllExpenses(businessId) : Promise.resolve([]),
    needsPurchases ? getReplenishments(businessId) : Promise.resolve([]),
    needsCash ? getCashArqueos(businessId) : Promise.resolve([]),
    needsCash ? getCashSessions(businessId) : Promise.resolve([]),
    needsDebts ? getDebts(businessId) : Promise.resolve([]),
    needsBranchStocks ? getBranchStocks(businessId) : Promise.resolve([]),
  ]);

  const periodSales = filterSales(allSales, start, end, branchId, mainBranchId);
  const activeSales = periodSales.filter((sale) => sale.status !== 'cancelled');
  const activeSaleIds = new Set(activeSales.map((sale) => sale.id));
  const items = (allItems || []).filter((item) => activeSaleIds.has(item.saleId || item.sale_id));
  const itemsBySale = new Map();
  items.forEach((item) => {
    const saleId = item.saleId || item.sale_id;
    if (!itemsBySale.has(saleId)) itemsBySale.set(saleId, []);
    itemsBySale.get(saleId).push(item);
  });
  const productsById = new Map((products || []).map((product) => [product.id, product]));

  const expenses = filterExpenses(allExpenses, start, end, branchId, mainBranchId);
  const purchases = filterReplenishments(allReplenishments, start, end, branchId, mainBranchId);
  const arqueos = filterArqueos(allArqueos, start, end, branchId, mainBranchId);
  const sessions = filterSessions(allSessions, branchId, mainBranchId);
  const debts = prepareDebtRows(allDebts, start, end, now);
  const inventory = prepareInventoryRows(products, branchId, branchStocks);
  const productRanking = aggregateProducts(items, productsById);
  const salesByDay = groupSalesByDay(activeSales);
  const categorySales = groupItemsByCategory(items);
  const expensesByCategory = groupExpensesByCategory(expenses);
  const purchasesBySupplier = groupPurchasesBySupplier(purchases);
  const payment = paymentBreakdown(activeSales);

  const paymentRows = {
    cash: { count: 0, amount: 0 },
    qr: { count: 0, amount: 0 },
    fiado: { count: 0, amount: 0 },
    other: { count: 0, amount: 0 },
  };
  activeSales.forEach((sale) => {
    const method = sale.paymentMethod || sale.payment_method || 'cash';
    const amounts = getSalePaymentAmounts(sale);
    if (method === 'mixto') {
      if (amounts.cash > 0) { paymentRows.cash.count += 1; paymentRows.cash.amount += amounts.cash; }
      if (amounts.qr > 0) { paymentRows.qr.count += 1; paymentRows.qr.amount += amounts.qr; }
      if (amounts.other > 0) { paymentRows.other.count += 1; paymentRows.other.amount += amounts.other; }
    } else if (method === 'fiado') {
      paymentRows.fiado.count += 1;
      paymentRows.fiado.amount += amounts.fiado;
    } else if (method === 'qr') {
      paymentRows.qr.count += 1;
      paymentRows.qr.amount += amounts.qr;
    } else if (method === 'cash' || method === 'efectivo') {
      paymentRows.cash.count += 1;
      paymentRows.cash.amount += amounts.cash;
    } else {
      paymentRows.other.count += 1;
      paymentRows.other.amount += amounts.other;
    }
  });

  const cogs = items.reduce((sum, item) => {
    const cost = itemUnitCost(item, productsById.get(item.productId || item.product_id));
    return sum + (cost === null ? 0 : cost * itemBaseQty(item));
  }, 0);
  const revenue = sumBy(activeSales, (sale) => sale.total);
  const expensesTotal = sumBy(expenses, (expense) => expense.amount);
  const purchasesTotal = sumBy(purchases, (row) => row.totalCost ?? row.total_cost);
  const inventoryValue = inventory.reduce((sum, row) => sum + (row.stockValue || 0), 0);
  const lowStockCount = inventory.filter((row) => row.status !== 'Disponible').length;
  const outOfStockCount = inventory.filter((row) => row.status === 'Agotado').length;
  const pendingDebt = debts.filter((debt) => debt.pending).reduce((sum, debt) => sum + debt.amount, 0);
  const overdueDebtCount = debts.filter((debt) => debt.overdue).length;
  const cashDifference = sumBy(arqueos, (row) => row.difference);
  const grossProfit = revenue - cogs;
  const netProfit = grossProfit - expensesTotal;
  const margin = revenue > 0 ? netProfit / revenue : 0;
  const avgTicket = activeSales.length > 0 ? revenue / activeSales.length : 0;
  const itemsSold = items.reduce((sum, item) => sum + itemBaseQty(item), 0);

  return {
    kind,
    businessName,
    branchId,
    branchName,
    branches,
    mainBranchId,
    period,
    range,
    start,
    end,
    generatedAt: now,
    periodSales,
    activeSales,
    items,
    itemsBySale,
    products,
    productsById,
    expenses,
    purchases,
    arqueos,
    sessions,
    debts,
    branchStocks,
    inventory,
    productRanking,
    salesByDay,
    categorySales,
    expensesByCategory,
    purchasesBySupplier,
    paymentRows,
    totals: {
      revenue,
      payment,
      cogs,
      grossProfit,
      expensesTotal,
      netProfit,
      margin,
      avgTicket,
      itemsSold,
      purchasesTotal,
      inventoryValue,
      lowStockCount,
      outOfStockCount,
      pendingDebt,
      overdueDebtCount,
      cashDifference,
    },
  };
}

function normalizeReportCall(businessIdOrOptions, options = {}) {
  if (businessIdOrOptions && typeof businessIdOrOptions === 'object' && !Array.isArray(businessIdOrOptions)) {
    const merged = { ...businessIdOrOptions, ...(options && typeof options === 'object' ? options : {}) };
    const resolvedId = typeof merged.businessId === 'string' ? merged.businessId.trim() : merged.businessId;
    return {
      businessId: resolvedId || '',
      options: {
        ...merged,
        kind: merged.kind || merged.book || 'full',
      },
    };
  }
  const safeOptions = options && typeof options === 'object' ? { ...options } : {};
  return {
    businessId: typeof businessIdOrOptions === 'string' ? businessIdOrOptions.trim() : (businessIdOrOptions || ''),
    options: {
      ...safeOptions,
      kind: safeOptions.kind || safeOptions.book || 'full',
    },
  };
}

export async function getExcelReportSummary(businessIdOrOptions, options = {}) {
  const { businessId, options: normalizedOptions } = normalizeReportCall(businessIdOrOptions, options);
  if (!businessId) {
    return {
      salesCount: 0,
      revenue: 0,
      cash: 0,
      qr: 0,
      fiado: 0,
      avgTicket: 0,
      itemsSold: 0,
      expensesTotal: 0,
      netProfit: 0,
      margin: 0,
      pendingDebt: 0,
    };
  }
  const range = normalizedOptions.range || 'month';
  const now = normalizedOptions.now instanceof Date ? normalizedOptions.now : new Date();
  const { start, end } = getRangeBounds(range, now);
  const branches = await loadBranches(businessId, normalizedOptions.branches);
  const mainBranchId = resolveMainBranchId(branches);
  const branchId = normalizedOptions.branchId || null;

  const [allSales, allItems, products, allExpenses, allDebts] = await Promise.all([
    getSales(businessId),
    getSaleItemsAll(businessId),
    getProducts(businessId),
    getAllExpenses(businessId),
    getDebts(businessId),
  ]);
  const activeSales = filterSales(allSales, start, end, branchId, mainBranchId)
    .filter((sale) => sale.status !== 'cancelled');
  const activeSaleIds = new Set(activeSales.map((sale) => sale.id));
  const items = allItems.filter((item) => activeSaleIds.has(item.saleId || item.sale_id));
  const productsById = new Map((products || []).map((product) => [product.id, product]));
  const expenses = filterExpenses(allExpenses, start, end, branchId, mainBranchId);
  const payment = paymentBreakdown(activeSales);
  const revenue = sumBy(activeSales, (sale) => sale.total);
  const cogs = items.reduce((sum, item) => {
    const cost = itemUnitCost(item, productsById.get(item.productId || item.product_id));
    return sum + (cost === null ? 0 : cost * itemBaseQty(item));
  }, 0);
  const expensesTotal = sumBy(expenses, (expense) => expense.amount);
  const netProfit = revenue - cogs - expensesTotal;
  const pendingDebt = (allDebts || [])
    .filter((debt) => debt.status === 'pending')
    .reduce((sum, debt) => sum + Number(debt.amount || 0), 0);

  return {
    salesCount: activeSales.length,
    revenue,
    cash: payment.cash,
    qr: payment.qr,
    fiado: payment.fiado,
    avgTicket: activeSales.length > 0 ? revenue / activeSales.length : 0,
    itemsSold: items.reduce((sum, item) => sum + itemBaseQty(item), 0),
    expensesTotal,
    netProfit,
    margin: revenue > 0 ? netProfit / revenue : 0,
    pendingDebt,
  };
}

export async function exportRestaurantExcelReport(businessIdOrOptions, options = {}) {
  const { businessId, options: normalizedOptions } = normalizeReportCall(businessIdOrOptions, options);
  if (!businessId) throw new Error('No se encontró el negocio para generar el reporte.');
  const kind = normalizedOptions.kind || 'full';
  const ExcelJS = await loadExcelJS();
  const ctx = await buildContext(businessId, { ...normalizedOptions, kind });
  const workbook = createWorkbook(ExcelJS, ctx.businessName, ctx.generatedAt);

  if (kind === 'full') {
    addSummarySheet(workbook, ctx);
    addSalesSheet(workbook, ctx);
    addSaleItemsSheet(workbook, ctx);
    addRankingSheet(workbook, ctx);
    addInventorySheet(workbook, ctx);
    addPurchasesSheet(workbook, ctx);
    addExpensesSheet(workbook, ctx);
    addCashSheets(workbook, ctx);
    addDebtsSheet(workbook, ctx);
  } else if (kind === 'sales') {
    addSalesSheet(workbook, ctx);
    addSaleItemsSheet(workbook, ctx);
  } else if (kind === 'products') {
    addRankingSheet(workbook, ctx);
    addCategorySheet(workbook, ctx);
  } else if (kind === 'inventory') {
    addInventorySheet(workbook, ctx);
    addLowStockSheet(workbook, ctx);
  } else if (kind === 'purchases') {
    addPurchasesSheet(workbook, ctx);
    addPurchasesBySupplierSheet(workbook, ctx);
  } else if (kind === 'expenses') {
    addExpensesSheet(workbook, ctx);
    addExpensesByCategorySheet(workbook, ctx);
  } else if (kind === 'cash') {
    addCashSheets(workbook, ctx);
  } else if (kind === 'debts') {
    addDebtsSheet(workbook, ctx);
  } else {
    throw new Error('Tipo de reporte no reconocido.');
  }

  const fileName = buildFileName(kind, ctx.businessName, ctx.generatedAt);
  await downloadWorkbook(workbook, fileName);
  return {
    fileName,
    salesCount: ctx.activeSales.length,
    revenue: ctx.totals.revenue,
  };
}

export async function exportExpensesExcel({ businessName = 'Mi restaurante', expenses = [], now = new Date() } = {}) {
  const ExcelJS = await loadExcelJS();
  const workbook = createWorkbook(ExcelJS, businessName, now);
  const columns = [
    { header: 'Fecha', type: 'date', width: 12 },
    { header: 'Concepto', type: 'text', width: 32, wrapText: true },
    { header: 'Categoría', type: 'text', width: 18, wrapText: true },
    { header: 'Tipo', type: 'text', width: 10, align: 'center' },
    { header: 'Proveedor', type: 'text', width: 20, wrapText: true },
    { header: 'Comprobante', type: 'text', width: 14 },
    { header: 'Método', type: 'text', width: 16, wrapText: true },
    { header: 'Monto (Bs)', type: 'money', width: 14, total: true },
    { header: 'Notas', type: 'text', width: 30, wrapText: true },
  ];
  const rows = [...(expenses || [])]
    .sort((a, b) => (toDate(a.createdAt || a.created_at)?.getTime() || 0) - (toDate(b.createdAt || b.created_at)?.getTime() || 0))
    .map((expense) => [
      toDate(expense.createdAt || expense.created_at),
      expense.description || 'Egreso',
      expense.category || 'Otros',
      (expense.expense_type || expense.expenseType) === 'fixed' ? 'Fijo' : 'Diario',
      expense.supplier || '',
      expense.invoice_number || '',
      EXPENSE_PAYMENT_LABELS[expense.payment_method] || expense.payment_method || 'Efectivo',
      Number(expense.amount || 0),
      expense.notes || '',
    ]);
  const total = rows.reduce((sum, row) => sum + Number(row[7] || 0), 0);
  addTableSheet(workbook, {
    name: 'Egresos',
    title: 'GASTOS Y EGRESOS',
    subtitle: `${businessName} · ${rows.length} movimientos · Total: Bs ${total.toFixed(2)} · Generado: ${formatDateTimeShort(now)}`,
    columns,
    rows,
    totals: buildTotals(columns, rows),
    tabColor: COLORS.danger,
    notes: ['Incluye los egresos filtrados en pantalla al momento de descargar.'],
  });
  const fileName = `${sanitizeFilePart(businessName)}_Egresos_${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}.xlsx`;
  await downloadWorkbook(workbook, fileName);
  return { fileName, count: rows.length, total };
}
