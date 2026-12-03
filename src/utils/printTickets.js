import { amountToWords } from './numberToWords';
import { isRestaurantSettings, restaurantTotalLine } from './receiptTotals';
import { parseOrderService } from './orderService';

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

function normalizeItems(items) {
  return (Array.isArray(items) ? items : []).map((item) => {
    const quantity = Number(item.quantity ?? 0);
    const price = Number(item.price ?? 0);
    return {
      quantity,
      name: item.productName || item.name || 'Producto',
      brand: item.productBrand || item.brand || '',
      presentation: item.presentation || item.presLabel || '',
      price,
      subtotal: Number(item.subtotal ?? (price * quantity)),
    };
  });
}

function wrapTicketText(text, maxChars = 28) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length === 0) return '';
  const lines = [];
  let current = '';
  words.forEach((word) => {
    if (!current) {
      if (word.length <= maxChars) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += maxChars) {
          lines.push(word.slice(i, i + maxChars));
        }
      }
      return;
    }
    if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      if (word.length <= maxChars) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += maxChars) {
          const chunk = word.slice(i, i + maxChars);
          if (i + maxChars >= word.length) current = chunk;
          else lines.push(chunk);
        }
        if (current === word.slice(0, maxChars)) current = '';
      }
    }
  });
  if (current) lines.push(current);
  return lines.join('\n');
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
  const showQr = (settings?.show_qr ?? settings?.showQrOnTicket ?? settings?.showQr ?? true) && !!qrData;
  const footer = (settings?.footer_message || settings?.footerMessage || '').trim()
    || '¡Gracias por su compra!';
  const payLabel = PAY_LABELS[sale?.paymentMethod] || PAY_LABELS.cash;
  const clientName = sale?.clientName || 'S/N';
  const clientNit = sale?.clientNit || '0';
  const sellerName = sale?.sellerName || '';
  const isRestaurant = !!sale?.restaurantMode || isRestaurantSettings(settings);

  const lines = [];
  if (logo) {
    lines.push({ type: 'image', data: logo, width: 120 });
  }
  lines.push({ type: 'text', text: bizName, align: 'center', bold: true, big: true });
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
  if (sellerName) lines.push({ type: 'row', left: 'Cajero:', right: sellerName });
  if (isRestaurant && parsedService) {
    lines.push({ type: 'row', left: 'Consumo:', right: parsedService.serviceLabel, bold: true });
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
    const name = `${item.name}${item.presentation ? ` · ${item.presentation}` : ''}`;
    lines.push({ type: 'text', text: `${item.quantity} x ${name}`, bold: true });
    if (item.brand) lines.push({ type: 'text', text: item.brand });
    lines.push({
      type: 'row',
      left: `  ${money(item.price)} c/u`,
      right: money(item.subtotal),
    });
  });

  lines.push({ type: 'divider' });
  const received = sale?.montoRecibido !== undefined && sale?.montoRecibido !== null
    ? Number(sale.montoRecibido)
    : (sale?.paymentMethod === 'mixto' ? Number(sale?.montoEfectivo || 0) : null);
  const change = sale?.cambio !== undefined && sale?.cambio !== null ? Number(sale.cambio) : null;

  if (isRestaurant) {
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
    lines.push({ type: 'row', left: 'Subtotal:', right: `Bs ${money(total)}` });
    lines.push({ type: 'row', left: 'Descuento:', right: 'Bs 0.00' });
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
  paperWidth = 58,
}) {
  const date = normalizeDate(sale?.date);
  const cleanItems = normalizeItems(items);
  const clientName = sale?.clientName || 'S/N';
  const sellerName = String(sale?.sellerName || '').trim();
  const order = orderLabel(saleNumber, sale?.id);
  const parsedService = parseOrderService(clientName);
  const customerName = parsedService
    ? parsedService.customerName
    : (clientName && clientName !== 'S/N' ? String(clientName).trim() : '');
  const maxNameChars = paperWidth === 80 ? 40 : 26;

  const lines = [];
  lines.push({ type: 'text', text: 'COCINA', align: 'center', bold: true, big: true });
  lines.push({ type: 'text', text: `PEDIDO ${order}`, align: 'center', bold: true, big: true });
  lines.push({
    type: 'text',
    text: `${date.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })} · ${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()}`,
    align: 'center',
  });

  if (sellerName || customerName) {
    lines.push({ type: 'divider' });
    if (sellerName) {
      lines.push({ type: 'text', text: wrapTicketText(`Usuario: ${sellerName}`, maxNameChars), align: 'left', bold: true });
    }
    if (customerName) {
      lines.push({ type: 'text', text: wrapTicketText(`Cliente: ${customerName}`, maxNameChars), align: 'left', bold: true });
    }
  }

  if (parsedService) {
    lines.push({ type: 'divider' });
    parsedService.kitchenLines.forEach((zoneLine) => {
      lines.push({ type: 'text', text: zoneLine, align: 'center', bold: true, big: true });
    });
  }

  lines.push({ type: 'divider' });

  cleanItems.forEach((item) => {
    const name = `${item.name}${item.presentation ? ` · ${item.presentation}` : ''}`;
    lines.push({ type: 'text', text: `${item.quantity} x ${name}`, bold: true });
    if (item.brand) lines.push({ type: 'text', text: item.brand });
  });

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

function jobFor({ printer, lines, config }) {
  const mode = config?.mode === 'driver' ? 'driver' : 'raw';
  const wide = config?.paperWidth === 80;
  return {
    printer,
    mode,
    paperWidth: wide ? 80 : 58,
    chars: mode === 'driver' ? (wide ? 42 : 28) : (wide ? 48 : 32),
    lines,
  };
}

export function buildSalePrintJobs({ business, settings, sale, items, saleNumber, config }) {
  const customerEnabled = !!(config?.printCustomer && config?.customerPrinter);
  const kitchenEnabled = !!(config?.printKitchen && config?.kitchenPrinter);
  const customerLines = customerEnabled
    ? buildCustomerTicket({ business, settings, sale, items, saleNumber })
    : [];
  const kitchenLines = kitchenEnabled
    ? buildKitchenTicket({ business, sale, items, saleNumber, paperWidth: config?.paperWidth })
    : [];

  if (customerEnabled && kitchenEnabled && config.customerPrinter === config.kitchenPrinter) {
    return [
      jobFor({
        printer: config.customerPrinter,
        lines: [
          ...customerLines,
          { type: 'feed', lines: 1 },
          { type: 'divider' },
          { type: 'text', text: '-- CORTE COCINA --', align: 'center', bold: true },
          { type: 'divider' },
          ...kitchenLines,
        ],
        config,
      }),
    ];
  }

  const jobs = [];
  if (customerEnabled) {
    jobs.push(jobFor({ printer: config.customerPrinter, lines: customerLines, config }));
  }
  if (kitchenEnabled) {
    jobs.push(jobFor({ printer: config.kitchenPrinter, lines: kitchenLines, config }));
  }
  return jobs;
}

export function buildTestPrintJobs({ businessName, config }) {
  const jobs = [];
  if (config?.customerPrinter) {
    jobs.push(jobFor({
      printer: config.customerPrinter,
      lines: buildTestTicket({ role: 'customer', businessName }),
      config,
    }));
  }
  if (config?.printKitchen && config?.kitchenPrinter) {
    jobs.push(jobFor({
      printer: config.kitchenPrinter,
      lines: buildTestTicket({ role: 'kitchen', businessName }),
      config,
    }));
  }
  return jobs;
}
