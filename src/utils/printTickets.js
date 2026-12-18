import { amountToWords } from './numberToWords';
import { isRestaurantSettings, restaurantTotalLine } from './receiptTotals';
import { parseOrderService } from './orderService';
import { resolveReceiptHeaderBrand } from './receiptBranding';

const PAY_LABELS = {
  qr: 'QR / Transferencia',
  mixto: 'Mixto',
  cash: 'Efectivo',
  fiado: 'Fiado (a cuenta)',
};

function pad2(value) {
  return String(value).padStart(2, '0');
}

function money(value) {
  return Number(value || 0).toFixed(2);
}

function normalizeDate(value) {
  if (value instanceof Date) return value;
  const date = value ? new Date(value) : new Date();
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

function isGenericPresentation(value) {
  const normalized = String(value || '').trim().toLowerCase();
  return normalized === 'plato' || normalized === 'unidad';
}

function cleanProductName(rawName, presentation) {
  let name = String(rawName || 'Producto').trim();
  const pres = String(presentation || '').trim();
  if (pres && !isGenericPresentation(pres)) {
    const lowerName = name.toLowerCase();
    [` · ${pres}`, ` - ${pres}`].forEach((suffix) => {
      if (lowerName.endsWith(suffix.toLowerCase())) {
        name = name.slice(0, -suffix.length).trim();
      }
    });
  } else {
    name = name.replace(/\s*·\s*(plato|unidad)$/i, '').trim();
  }
  return name;
}

function normalizeItems(items) {
  return (Array.isArray(items) ? items : []).map((item) => {
    const quantity = Number(item.quantity ?? 0);
    const price = Number(item.price ?? 0);
    const rawPres = String(item.presentation || item.presLabel || '').trim();
    const presentation = isGenericPresentation(rawPres) ? '' : rawPres;
    return {
      quantity,
      name: cleanProductName(item.productName || item.name || 'Producto', rawPres),
      brand: item.productBrand || item.brand || '',
      presentation,
      price,
      subtotal: Number(item.subtotal ?? (price * quantity)),
    };
  });
}

export function orderLabel(saleNumber, saleId) {
  if (saleNumber) return `#${String(saleNumber).padStart(4, '0')}`;
  if (saleId) return `#${String(saleId).replace(/-/g, '').slice(-6).toUpperCase()}`;
  return '#—';
}

export function buildCustomerTicket({
  business,
  settings,
  sale,
  items,
  saleNumber,
}) {
  const date = normalizeDate(sale?.date);
  const cleanItems = normalizeItems(items);
  const total = Number(sale?.total || 0);
  const discount = Math.max(0, Number(sale?.discountTotal ?? sale?.discount_total ?? 0));
  const bizName = business?.name || settings?.businessName || 'Mi Negocio';
  const slogan = settings?.slogan || '';
  const legalName = settings?.legal_name || settings?.legalName || '';
  const nit = settings?.nit || '';
  const city = settings?.city || '';
  const address = settings?.address || '';
  const addressLine = [address, city].filter(Boolean).join(' · ');
  const phone = settings?.phone || '';
  const logo = settings?.logoData || settings?.logo_data || '';
  const qrData = settings?.qrData || settings?.qr_data || '';
  const showQr = !sale?.isReprint
    && (settings?.show_qr ?? settings?.showQrOnTicket ?? settings?.showQr ?? true)
    && !!qrData;
  const footer = (settings?.footer_message || settings?.footerMessage || '').trim()
    || '¡Gracias por su compra!';
  const payLabel = PAY_LABELS[sale?.paymentMethod] || PAY_LABELS.cash;
  const clientName = sale?.clientName || 'S/N';
  const clientNit = sale?.clientNit || '0';
  const sellerName = sale?.sellerName || '';
  const isRestaurant = !!sale?.restaurantMode || isRestaurantSettings(settings);

  const brand = resolveReceiptHeaderBrand({ businessName: bizName, logoData: logo });

  const lines = [];
  if (brand.bannerData) {
    lines.push({ type: 'image', data: brand.bannerData, width: 320 });
  } else {
    if (brand.logoData) {
      lines.push({ type: 'image', data: brand.logoData, width: 120 });
    }
    if (!brand.hideBusinessName) {
      lines.push({ type: 'text', text: bizName, align: 'center', bold: true, big: true });
    }
  }
  if (slogan) lines.push({ type: 'text', text: `"${slogan}"`, align: 'center' });
  if (legalName) lines.push({ type: 'text', text: legalName, align: 'center' });
  if (nit) lines.push({ type: 'text', text: `NIT: ${nit}`, align: 'center' });
  if (addressLine) lines.push({ type: 'text', text: addressLine, align: 'center' });
  if (phone) lines.push({ type: 'text', text: `Tel: ${phone}`, align: 'center' });

  lines.push({ type: 'divider' });
  lines.push({
    type: 'text',
    text: `Pedido ${orderLabel(saleNumber, sale?.id)}`,
    align: 'center',
    bold: true,
    big: true,
  });
  lines.push({
    type: 'row',
    left: 'Fecha:',
    right: `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()} ${date.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}`,
  });
  const parsedService = parseOrderService(clientName);
  if (isRestaurant && parsedService) {
    lines.push({ type: 'row', left: 'Consumo:', right: parsedService.serviceLabel, bold: true });
  }
  if (sellerName) lines.push({ type: 'row', left: 'Cajero:', right: sellerName });
  if (isRestaurant && parsedService) {
    if (parsedService.customerName) {
      lines.push({ type: 'row', left: 'Cliente:', right: parsedService.customerName });
    }
    if (clientNit && String(clientNit).trim() !== '' && String(clientNit).trim() !== '0') {
      lines.push({ type: 'row', left: 'CI/NIT:', right: clientNit });
    }
  } else {
    lines.push({ type: 'row', left: 'Cliente:', right: clientName });
    lines.push({ type: 'row', left: 'CI/NIT:', right: clientNit });
  }
  lines.push({ type: 'divider' });

  cleanItems.forEach((item) => {
    const suffix = item.presentation && !item.name.endsWith(item.presentation) ? ` - ${item.presentation}` : '';
    const name = `${item.name}${suffix}`;
    if (Number(item.quantity) > 1) {
      lines.push({ type: 'text', text: `${item.quantity} x ${name}`, bold: true });
      lines.push({
        type: 'row',
        left: `  ${money(item.price)} c/u`,
        right: money(item.subtotal),
      });
    } else {
      lines.push({ type: 'row', left: `${item.quantity} x ${name}`, right: money(item.subtotal), bold: true });
    }
  });

  lines.push({ type: 'divider' });
  const received = sale?.montoRecibido !== undefined && sale?.montoRecibido !== null
    ? Number(sale.montoRecibido)
    : (sale?.paymentMethod === 'mixto' ? Number(sale?.montoEfectivo || 0) : null);
  const change = sale?.cambio !== undefined && sale?.cambio !== null ? Number(sale.cambio) : null;

  if (isRestaurant) {
    if (discount > 0) {
      lines.push({ type: 'row', left: 'Descuento:', right: `- Bs ${money(discount)}` });
    }
    lines.push({
      type: 'text',
      text: restaurantTotalLine({
        total,
        paymentMethod: sale?.paymentMethod,
        montoEfectivo: sale?.montoEfectivo,
        montoQR: sale?.montoQR,
      }),
      align: 'center',
      bold: true,
      big: true,
    });
    if (sale?.paymentMethod === 'cash' && change !== null && change > 0) {
      lines.push({ type: 'row', left: 'Cambio:', right: `Bs ${money(change)}` });
    }
  } else {
    lines.push({ type: 'row', left: 'Subtotal:', right: `Bs ${money(total + discount)}` });
    lines.push({ type: 'row', left: 'Descuento:', right: discount > 0 ? `- Bs ${money(discount)}` : 'Bs 0.00' });
    lines.push({ type: 'row', left: 'Pago:', right: payLabel });
    lines.push({ type: 'text', text: `TOTAL  Bs ${money(total)}`, align: 'center', bold: true, big: true });

    if (received !== null) {
      lines.push({ type: 'row', left: 'Recibido:', right: `Bs ${money(received)}` });
    }
    if (change !== null) {
      lines.push({ type: 'row', left: 'Cambio:', right: `Bs ${money(change)}` });
    }
    if (sale?.paymentMethod === 'mixto') {
      lines.push({ type: 'row', left: '  Efectivo:', right: `Bs ${money(sale?.montoEfectivo)}` });
      lines.push({ type: 'row', left: '  QR:', right: `Bs ${money(sale?.montoQR)}` });
    }
    if (sale?.paymentMethod === 'fiado') {
      lines.push({ type: 'row', left: 'Saldo pendiente:', right: `Bs ${money(total)}`, bold: true });
    }
  }

  lines.push({ type: 'text', text: `SON: ${amountToWords(total)}` });

  if (showQr) {
    lines.push({ type: 'image', data: qrData, width: 140 });
    lines.push({ type: 'text', text: 'ESCANEA PARA PAGAR', align: 'center', bold: true });
  }

  lines.push({ type: 'text', text: footer, align: 'center', bold: true });
  lines.push({ type: 'text', text: 'Desarrollado por Mi Ganancia', align: 'center' });
  lines.push({ type: 'feed', lines: 2 });
  return lines;
}

export function buildKitchenTicket({
  sale,
  items,
  saleNumber,
}) {
  const date = normalizeDate(sale?.date);
  const cleanItems = normalizeItems(items);
  const clientName = sale?.clientName || 'S/N';
  const order = orderLabel(saleNumber, sale?.id);
  const parsedService = parseOrderService(clientName);
  const customerName = parsedService
    ? parsedService.customerName
    : (clientName && clientName !== 'S/N' ? String(clientName).trim() : '');

  const isMesa = parsedService?.mode === 'mesa';
  const zoneText = parsedService
    ? String(parsedService.areaLabel || parsedService.serviceLabel || '').toUpperCase()
    : '';
  const topLeft = customerName || '';

  const lines = [];
  lines.push({ type: 'feed', lines: 1 });

  if (parsedService) {
    if (isMesa && parsedService.areaLabel) {
      lines.push({ type: 'text', text: 'MESA', align: 'center', bold: true, big: true });
      lines.push({ type: 'text', text: zoneText, align: 'center', bold: true, big: true });
      lines.push({ type: 'text', text: topLeft || '—', align: 'center', bold: true, big: true });
    } else {
      lines.push({ type: 'text', text: zoneText || 'PEDIDO', align: 'center', bold: true, big: true });
      lines.push({ type: 'text', text: topLeft || '—', align: 'center', bold: true, big: true });
      lines.push({ type: 'text', text: ' ', align: 'center' });
    }
  } else {
    lines.push({ type: 'text', text: topLeft || `Pedido ${order}`, align: 'center', bold: true, big: true });
    lines.push({ type: 'text', text: ' ', align: 'center' });
    lines.push({ type: 'text', text: ' ', align: 'center' });
  }

  lines.push({ type: 'feed', lines: 1 });
  lines.push({
    type: 'text',
    text: `Pedido ${order} - ${date.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}`,
    align: 'center',
  });

  lines.push({ type: 'divider' });

  cleanItems.forEach((item) => {
    lines.push({
      type: 'row',
      left: `${item.quantity} x ${item.name}`,
      right: `Bs ${money(item.subtotal)}`,
      bold: true,
    });
    if (item.presentation) {
      lines.push({ type: 'text', text: item.presentation.toUpperCase(), align: 'left', bold: true });
    }
    lines.push({ type: 'feed', lines: 1 });
  });

  const kitchenTotal = Number(
    sale?.total ?? cleanItems.reduce((sum, item) => sum + Number(item.subtotal || 0), 0)
  );
  lines.push({ type: 'divider' });
  lines.push({
    type: 'row',
    left: 'TOTAL',
    right: `Bs ${money(kitchenTotal)}`,
    bold: true,
  });

  const kitchenNote = String(sale?.saleNotes || sale?.sale_notes || sale?.kitchenNote || '').trim();
  if (kitchenNote) {
    lines.push({ type: 'divider' });
    lines.push({ type: 'text', text: 'NOTA COCINA:', align: 'left', bold: true, big: true });
    lines.push({ type: 'text', text: kitchenNote, align: 'left', bold: true, big: true });
  }

  lines.push({ type: 'feed', lines: 2 });
  return lines;
}

export function buildTestTicket({ role, businessName }) {
  const date = new Date();
  const lines = [];
  lines.push({ type: 'text', text: businessName || 'Mi Ganancia', align: 'center', bold: true, big: true });
  lines.push({ type: 'text', text: 'PRUEBA DE IMPRESIÓN', align: 'center', bold: true });
  lines.push({ type: 'divider' });
  lines.push({ type: 'text', text: role === 'kitchen' ? 'IMPRESORA DE COCINA' : 'IMPRESORA DE CAJA', align: 'center', bold: true, big: true });
  lines.push({
    type: 'text',
    text: `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()} ${date.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}`,
    align: 'center',
  });
  lines.push({ type: 'divider' });
  lines.push({ type: 'text', text: 'Si ves este ticket, la impresora funciona.', align: 'center' });
  lines.push({ type: 'text', text: 'Acentos: á é í ó ú ñ ¿ ¡', align: 'center' });
  lines.push({ type: 'text', text: 'Pedido de prueba #0001', align: 'center', bold: true });
  lines.push({ type: 'feed', lines: 2 });
  return lines;
}

function resolveJobMode(config, role) {
  const roleMode = role === 'kitchen'
    ? (config?.kitchenMode || config?.mode)
    : (config?.customerMode || config?.mode);
  return roleMode === 'driver' ? 'driver' : 'raw';
}

function jobFor({ printer, lines, config, role = 'customer' }) {
  const mode = resolveJobMode(config, role);
  const wide = config?.paperWidth === 80;
  return {
    printer,
    mode,
    paperWidth: wide ? 80 : 58,
    chars: mode === 'driver' ? (wide ? 42 : 28) : (wide ? 48 : 32),
    lines,
  };
}

export function buildSalePrintJobs({
  business,
  settings,
  sale,
  items,
  saleNumber,
  config,
  customerLinesOverride,
}) {
  const customerViaBrowser = config?.customerStyle === 'browser';
  const customerPrinter = String(config?.customerPrinter || '').trim();
  const kitchenPrinter = String(config?.kitchenPrinter || customerPrinter || '').trim();
  const customerEnabled = !customerViaBrowser && !!(config?.printCustomer && customerPrinter);
  const kitchenEnabled = !!(config?.printKitchen && kitchenPrinter);
  const customerLines = customerEnabled
    ? (Array.isArray(customerLinesOverride) && customerLinesOverride.length > 0
      ? customerLinesOverride
      : buildCustomerTicket({ business, settings, sale, items, saleNumber }))
    : [];
  const kitchenLines = kitchenEnabled
    ? buildKitchenTicket({ business, sale, items, saleNumber, paperWidth: config?.paperWidth })
    : [];

  const jobs = [];
  if (customerEnabled) {
    jobs.push(jobFor({ printer: customerPrinter, lines: customerLines, config, role: 'customer' }));
  }
  if (kitchenEnabled) {
    jobs.push(jobFor({ printer: kitchenPrinter, lines: kitchenLines, config, role: 'kitchen' }));
  }
  return jobs;
}

export function buildTestPrintJobs({ businessName, config, customerLinesOverride }) {
  const jobs = [];
  const customerViaBrowser = config?.customerStyle === 'browser';
  const customerPrinter = String(config?.customerPrinter || '').trim();
  const kitchenPrinter = String(config?.kitchenPrinter || customerPrinter || '').trim();
  if (!customerViaBrowser && customerPrinter) {
    const lines = Array.isArray(customerLinesOverride) && customerLinesOverride.length > 0
      ? customerLinesOverride
      : buildTestTicket({ role: 'customer', businessName });
    jobs.push(jobFor({
      printer: customerPrinter,
      lines,
      config,
      role: 'customer',
    }));
  }
  if (config?.printKitchen && kitchenPrinter) {
    jobs.push(jobFor({
      printer: kitchenPrinter,
      lines: buildTestTicket({ role: 'kitchen', businessName }),
      config,
      role: 'kitchen',
    }));
  }
  return jobs;
}
