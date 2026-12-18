import { amountToWords } from '../utils/numberToWords';
import { getReceiptFormat, RECEIPT_FORMATS } from '../utils/receiptFormat';
import { isRestaurantSettings, restaurantPaymentSummary, restaurantTotalLine } from '../utils/receiptTotals';
import { isOrderServiceLabel, parseOrderService } from '../utils/orderService';
import { resolveReceiptHeaderBrand } from '../utils/receiptBranding';

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

const AUTO_PRINT_SCRIPT = `
  <script>
    window.onload = function() {
      var imgs = Array.prototype.slice.call(document.images || []);
      var waitImgs = imgs.map(function(img) {
        if (img.complete) {
          return img.decode ? img.decode().catch(function() {}) : Promise.resolve();
        }
        return new Promise(function(resolve) {
          img.addEventListener('load', function() {
            if (img.decode) img.decode().then(resolve, resolve);
            else resolve();
          }, { once: true });
          img.addEventListener('error', resolve, { once: true });
        });
      });
      Promise.all(waitImgs).then(function() {
        window.print();
        setTimeout(function() { window.close(); }, 500);
      });
    };
  <\/script>`;

function formatKitchenZoneLabel(parsedService) {
  if (!parsedService) return '';
  if (parsedService.areaLabel) return parsedService.areaLabel.toUpperCase();
  return String(parsedService.serviceLabel || '').toUpperCase();
}

function isGenericPresentation(value) {
  const normalized = String(value || '').trim().toLowerCase();
  return normalized === 'plato' || normalized === 'unidad';
}

function splitKitchenItemName(item) {
  let name = String(item.productName || 'Producto').trim();
  let presentation = String(item.presentation || '').trim();
  if (isGenericPresentation(presentation)) presentation = '';
  if (presentation) {
    const suffix = ` Â· ${presentation}`;
    if (name.toLowerCase().endsWith(suffix.toLowerCase())) {
      name = name.slice(0, -suffix.length).trim();
    }
    return { name, presentation };
  }
  const separator = Math.max(name.lastIndexOf(' Â· '), name.lastIndexOf(' - '));
  if (separator > 0) {
    const suffix = name.slice(separator + 3).trim();
    if (suffix && !isGenericPresentation(suffix)) presentation = suffix;
    name = name.slice(0, separator).trim();
  }
  return { name, presentation };
}

function buildKitchenHtmlSection({
  items, total, receiptNum, orderNumber, day, month, year, time,
  clientName, kitchenNote = '',
}) {
  const parsedService = parseOrderService(clientName);
  const cleanClient = String(clientName || '').trim();
  const cleanNote = String(kitchenNote || '').trim();
  const kitchenCustomer = parsedService
    ? parsedService.customerName
    : (cleanClient && cleanClient !== 'S/N' && cleanClient !== 'Consumidor Final' ? cleanClient : '');
  const zoneLabel = formatKitchenZoneLabel(parsedService);
  const isMesa = parsedService?.mode === 'mesa' && !!parsedService?.areaLabel;
  const orderLabelText = orderNumber ? `PEDIDO ${orderNumber}` : `TICKET #${receiptNum}`;
  const customerLine = kitchenCustomer || 'â€”';

  const headerLines = [];
  if (parsedService) {
    if (isMesa) {
      headerLines.push('<p class="kitchen-head-line">MESA</p>');
      headerLines.push(`<p class="kitchen-head-line">${escapeHtml(zoneLabel)}</p>`);
      headerLines.push(`<p class="kitchen-head-line">${escapeHtml(customerLine)}</p>`);
    } else {
      headerLines.push(`<p class="kitchen-head-line">${escapeHtml(zoneLabel || 'PEDIDO')}</p>`);
      headerLines.push(`<p class="kitchen-head-line">${escapeHtml(customerLine)}</p>`);
      headerLines.push('<p class="kitchen-head-line kitchen-head-line--empty">&nbsp;</p>');
    }
  } else {
    headerLines.push(`<p class="kitchen-head-line">${escapeHtml(customerLine)}</p>`);
    headerLines.push('<p class="kitchen-head-line kitchen-head-line--empty">&nbsp;</p>');
    headerLines.push('<p class="kitchen-head-line kitchen-head-line--empty">&nbsp;</p>');
  }

  return `
  <div class="cut-separator"><span>âœ‚ - - - - - - - - - - - - - -</span></div>
  <div class="kitchen-sheet">
    <div class="kitchen-top-spacer"></div>
    <div class="kitchen-head">
      ${headerLines.join('\n      ')}
    </div>

    <div class="kitchen-meta kitchen-meta--center">
      <p>${escapeHtml(orderLabelText)} Â· ${escapeHtml(time)}</p>
    </div>

    <div class="separator"></div>
    <div class="kitchen-items">
      ${items.map((item) => {
        const { name, presentation } = splitKitchenItemName(item);
        const itemSubtotal = Number(item.subtotal ?? (Number(item.price || 0) * Number(item.quantity || 0))).toFixed(2);
        return `
      <div class="kitchen-item">
        <div class="kitchen-item-row">
          <p class="kitchen-item-main">${escapeHtml(item.quantity)} x ${escapeHtml(name)}</p>
          <span class="kitchen-item-price">Bs ${itemSubtotal}</span>
        </div>
        ${presentation ? `<p class="kitchen-item-pres">${escapeHtml(presentation)}</p>` : ''}
      </div>`;
      }).join('')}
    </div>
    <div class="separator"></div>
    <div class="kitchen-total-row">
      <span>TOTAL</span>
      <span>Bs ${Number(total ?? items.reduce((sum, i) => sum + Number(i.subtotal ?? (Number(i.price || 0) * Number(i.quantity || 0))), 0)).toFixed(2)}</span>
    </div>
    ${cleanNote ? `
    <div class="separator"></div>
    <div class="kitchen-note">
      <p class="kitchen-note-label">NOTA COCINA:</p>
      <p class="kitchen-note-text">${escapeHtml(cleanNote)}</p>
    </div>` : ''}
  </div>`;
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// FORMATO 1 â€” TICKET TÃ‰RMICO 80mm (el de siempre)
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function buildThermalHtml(ctx) {
  const {
    business, settings, isPurchase, items, total, receiptNum, day, month, year, time,
    clientName, clientNit, sellerName, supplier, payLabel,
    montoRecibido, cambio, cleanExtraRows, productsSubtotal, orderNumber,
    isRestaurant, montoEfectivo, montoQR, paymentMethod, isReprint, discount = 0, includeKitchen = true, kitchenNote = '',
  } = ctx;
  const legalName = settings?.legal_name || settings?.legalName || '';
  const bizNit = settings?.nit || '';
  const bizCity = settings?.city || '';
  const bizAddress = settings?.address
    ? (bizCity ? `${settings.address} Â· ${bizCity}` : settings.address)
    : (bizCity || '');
  const footerMsg = (settings?.footer_message || settings?.footerMessage || '').trim()
    || (isPurchase ? 'Compra registrada' : 'Â¡Gracias por su compra!');
  const showQr = !isReprint
    && (settings?.show_qr ?? settings?.showQrOnTicket ?? settings?.showQr ?? true)
    && !!(settings?.qrData || settings?.qr_data);
  const logo = settings?.logoData || settings?.logo_data || '';
  const brand = resolveReceiptHeaderBrand({
    businessName: business?.name || settings?.businessName || '',
    logoData: logo,
  });

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8"/>
  <title>${isPurchase ? 'Comprobante de Compra' : 'Recibo'} NÂ° ${receiptNum}</title>
  <style>
    @page { size: 80mm auto; margin: 0; }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: 'Courier New', Courier, monospace, Arial, sans-serif;
      font-size: 12.5px; line-height: 1.35; color: #000; background: #fff;
      font-weight: 700;
      padding: 4mm 3mm; width: 100%; max-width: 74mm; margin: 0 auto;
    }
    .text-center { text-align: center; }
    .bold { font-weight: 900; }
    .header { margin-bottom: 4mm; text-align: center; }
    .biz-banner {
      display: block; width: 45mm; max-width: 66%; max-height: 19mm; height: auto;
      margin: 0 auto 2.5mm; border-radius: 6px; object-fit: contain;
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }
    .biz-name { font-size: 17px; font-weight: 900; text-transform: uppercase; margin-bottom: 1.5mm; }
    .sub-info { font-size: 11px; }
    .separator { border-top: 1px dashed #000; margin: 3mm 0; }
    .info-row { display: flex; justify-content: space-between; gap: 6px; margin-bottom: 0.8mm; font-size: 11.5px; }
    .info-val { font-weight: 900; text-align: right; word-break: break-word; }
    .table-header { display: flex; font-weight: 900; margin-bottom: 1.5mm; font-size: 11.5px; border-bottom: 1px dashed #000; padding-bottom: 1mm; }
    .table-row { display: flex; align-items: baseline; margin-bottom: 1.5mm; font-size: 11.5px; }
    .col-qty { width: 11%; text-align: left; }
    .col-desc { width: 67%; text-align: left; word-break: break-word; padding-right: 4px; }
    .col-subtotal { width: 22%; text-align: right; font-weight: 900; white-space: nowrap; }
    .totals { margin-top: 2mm; }
    .total-row { display: flex; justify-content: space-between; margin-bottom: 0.8mm; font-size: 11.5px; }
    .main-total { font-size: 15px; font-weight: 900; border-top: 1px dashed #000; padding-top: 2mm; margin-top: 1.5mm; }
    .footer { margin-top: 5mm; text-align: center; font-size: 11px; }
    .thanks { font-weight: 900; text-transform: uppercase; margin-bottom: 1mm; }
    .cut-separator {
      margin: 5mm 0 4mm; text-align: center; font-size: 10.5px;
      letter-spacing: 1px; border-top: 1px dashed #000; padding-top: 2mm;
    }
    .kitchen-sheet { page-break-inside: avoid; break-inside: avoid; padding-top: 4mm; padding-bottom: 3mm; }
    .kitchen-top-spacer { height: 3mm; }
    .kitchen-head { text-align: center; margin-bottom: 2mm; }
    .kitchen-head-line {
      font-size: 18px;
      font-weight: 900;
      line-height: 1.25;
      text-transform: uppercase;
      word-break: break-word;
      overflow-wrap: anywhere;
      margin: 0 0 1.2mm 0;
    }
    .kitchen-head-line--empty { min-height: 4mm; margin: 0; }
    .kitchen-meta {
      font-family: 'Courier New', Courier, monospace;
      font-size: 10.5px;
      font-weight: 700;
      margin-top: 3mm;
      text-align: left;
      line-height: 1.3;
    }
    .kitchen-meta--center { text-align: center; }
    .kitchen-items { text-align: left; margin-top: 1mm; }
    .kitchen-item { margin-bottom: 3mm; }
    .kitchen-item-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 6px;
    }
    .kitchen-item-main {
      font-size: 16px;
      font-weight: 900;
      line-height: 1.3;
      word-break: break-word;
      overflow-wrap: anywhere;
      letter-spacing: 0.2px;
      flex: 1;
      min-width: 0;
    }
    .kitchen-item-price {
      font-size: 15px;
      font-weight: 900;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .kitchen-total-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      font-size: 17px;
      font-weight: 900;
      margin: 2mm 0;
    }
    .kitchen-item-pres {
      font-size: 15px;
      font-weight: 900;
      line-height: 1.3;
      text-transform: uppercase;
      word-break: break-word;
      overflow-wrap: anywhere;
      letter-spacing: 0.2px;
    }
    .kitchen-note {
      margin-top: 2mm;
      padding: 2mm;
      border: 1.5px dashed #000;
      text-align: left;
    }
    .kitchen-note-label {
      font-size: 13px;
      font-weight: 900;
      letter-spacing: 0.4px;
      margin-bottom: 1mm;
    }
    .kitchen-note-text {
      font-size: 15px;
      font-weight: 900;
      line-height: 1.35;
      word-break: break-word;
      overflow-wrap: anywhere;
    }
    @media print {
      body {
        width: 100%; max-width: 74mm; margin: 0 auto; padding: 2mm 1mm;
        -webkit-print-color-adjust: exact; print-color-adjust: exact;
      }
    }
  </style>
</head>
<body>
  <div class="header">
    ${brand.bannerData
      ? `<img src="${brand.bannerData}" alt="${escapeHtml(business?.name || 'FOO BAR')}" class="biz-banner"/>`
      : `${brand.logoData ? `<img src="${brand.logoData}" alt="Logo" style="width:48px;height:48px;object-fit:contain;margin:0 auto 2mm;border-radius:8px;"/>` : ''}<p class="biz-name">${escapeHtml(business?.name || 'MI NEGOCIO')}</p>`}
    ${settings?.slogan ? `<p class="sub-info italic">"${escapeHtml(settings.slogan)}"</p>` : ''}
    ${legalName ? `<p class="sub-info">${escapeHtml(legalName)}</p>` : ''}
    ${bizNit ? `<p class="sub-info">NIT: ${escapeHtml(bizNit)}</p>` : ''}
    ${bizAddress ? `<p class="sub-info">${escapeHtml(bizAddress)}</p>` : ''}
    ${settings?.phone ? `<p class="sub-info">Tel: ${escapeHtml(settings.phone)}</p>` : ''}
  </div>

  <div class="separator"></div>

  <div class="info-row">
    <span>${isPurchase ? 'NÂº Compra:' : (orderNumber ? 'Pedido:' : 'NÂº Venta:')}</span>
    <span class="info-val">${receiptNum}</span>
  </div>
  <div class="info-row">
    <span>Fecha:</span>
    <span class="info-val">${day}/${month}/${year} ${time}</span>
  </div>
  <div class="info-row">
    <span>${isPurchase ? 'Registrado por:' : 'Cajero:'}</span>
    <span class="info-val">${escapeHtml(sellerName || 'â€”')}</span>
  </div>

  ${isPurchase ? `
  <div class="separator"></div>
  <div class="info-row">
    <span>Proveedor:</span>
    <span class="info-val">${escapeHtml(supplier || 'Sin proveedor')}</span>
  </div>
  ` : isRestaurant && isOrderServiceLabel(clientName) ? (() => {
    const parsedService = parseOrderService(clientName);
    const hasNit = clientNit && String(clientNit).trim() !== '' && String(clientNit).trim() !== '0';
    return `
  <div class="separator"></div>
  <div class="info-row">
    <span>Consumo:</span>
    <span class="info-val">${escapeHtml(parsedService?.serviceLabel || '')}</span>
  </div>
  ${parsedService?.customerName ? `
  <div class="info-row">
    <span>Cliente:</span>
    <span class="info-val">${escapeHtml(parsedService.customerName)}</span>
  </div>` : ''}
  ${hasNit ? `
  <div class="info-row">
    <span>CI / NIT:</span>
    <span class="info-val">${escapeHtml(clientNit)}</span>
  </div>` : ''}
  `;
  })() : `
  <div class="separator"></div>
  <div class="info-row">
    <span>Cliente:</span>
    <span class="info-val">${escapeHtml(clientName || 'S/N')}</span>
  </div>
  <div class="info-row">
    <span>CI / NIT:</span>
    <span class="info-val">${escapeHtml(clientNit || '0')}</span>
  </div>
  `}

  <div class="separator"></div>

  <div class="table-header">
    <span class="col-qty">Cant</span>
    <span class="col-desc">Producto</span>
    <span class="col-subtotal">Subt</span>
  </div>

  ${items.map((item) => {
    const qty = Number(item.quantity || 0);
    const unitLabel = isPurchase ? 'C.U.' : 'P.U.';
    const displayName = String(item.productName || 'Producto').replace(/\s*Â·\s*(plato|unidad)$/i, '').trim();
    return `
    <div class="table-row">
      <span class="col-qty">${escapeHtml(item.quantity)}</span>
      <span class="col-desc">
        ${escapeHtml(displayName)}
        ${qty > 1 ? `<br/><span style="font-size:10px;color:#000;font-weight:600;">${escapeHtml(qty)} x ${Number(item.price).toFixed(2)} (${unitLabel})</span>` : ''}
      </span>
      <span class="col-subtotal">${Number(item.subtotal).toFixed(2)}</span>
    </div>`;
  }).join('')}

  <div class="separator"></div>

  <div class="totals">
    ${isPurchase ? `
    <div class="total-row">
      <span>Subtotal productos:</span>
      <span>Bs ${productsSubtotal.toFixed(2)}</span>
    </div>
    ${cleanExtraRows.map((r) => `
    <div class="total-row">
      <span>${escapeHtml(r.concept)}:</span>
      <span>Bs ${Number(r.amount).toFixed(2)}</span>
    </div>
    `).join('')}
    <div class="total-row main-total">
      <span>TOTAL COMPRA:</span>
      <span>Bs ${Number(total).toFixed(2)}</span>
    </div>
    ` : isRestaurant ? `
    ${Number(discount) > 0 ? `
    <div class="total-row">
      <span>Descuento:</span>
      <span>- Bs ${Number(discount).toFixed(2)}</span>
    </div>
    ` : ''}
    <div class="total-row main-total">
      <span style="font-size:11.5px;">${escapeHtml(restaurantTotalLine({ total, paymentMethod, montoEfectivo, montoQR }))}</span>
    </div>
    ` : `
    <div class="total-row">
      <span>Subtotal:</span>
      <span>Bs ${(Number(total) + Number(discount || 0)).toFixed(2)}</span>
    </div>
    <div class="total-row">
      <span>Descuento:</span>
      <span>${Number(discount) > 0 ? `- Bs ${Number(discount).toFixed(2)}` : 'Bs 0.00'}</span>
    </div>
    <div class="total-row">
      <span>Pago con:</span>
      <span class="bold">${payLabel}</span>
    </div>
    <div class="total-row main-total">
      <span>TOTAL A PAGAR:</span>
      <span>Bs ${Number(total).toFixed(2)}</span>
    </div>
    `}
    ${!isPurchase && !isRestaurant && montoRecibido !== undefined && montoRecibido !== null ? `
    <div class="total-row" style="margin-top: 1.5mm;">
      <span>Efectivo Recibido:</span>
      <span>Bs ${Number(montoRecibido).toFixed(2)}</span>
    </div>
    <div class="total-row">
      <span>Cambio / Vuelto:</span>
      <span class="bold">Bs ${Number(cambio).toFixed(2)}</span>
    </div>
    ` : ''}
    ${!isPurchase && isRestaurant && paymentMethod === 'cash' && Number(cambio) > 0 ? `
    <div class="total-row" style="margin-top: 1.5mm;">
      <span>Cambio / Vuelto:</span>
      <span class="bold">Bs ${Number(cambio).toFixed(2)}</span>
    </div>
    ` : ''}
  </div>

  ${!isPurchase ? `
  <div class="totals-words" style="margin-top:2mm;font-size:11.5px;">
    <span>SON: ${escapeHtml(amountToWords(Number(total) || 0))}</span>
  </div>` : ''}
  ${showQr ? `
  <div class="qr-block" style="text-align:center;margin-top:3mm;">
    <img src="${settings.qrData || settings.qr_data}" alt="QR" style="width:110px;height:110px;object-fit:contain;margin:0 auto;border:1px solid #000;padding:2mm;"/>
    <p style="font-size:10px;font-weight:900;letter-spacing:1px;">ESCANEA PARA PAGAR</p>
  </div>` : ''}
  <div class="footer">
    <p class="thanks">${escapeHtml(footerMsg)}</p>
    <p>Desarrollado por Mi Ganancia</p>
  </div>
  ${!isPurchase && isRestaurant && includeKitchen ? buildKitchenHtmlSection({
    items, total, receiptNum, orderNumber, day, month, year, time,
    clientName, kitchenNote,
  }) : ''}
${AUTO_PRINT_SCRIPT}
</body>
</html>`;
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// FORMATO 2 â€” RECIBO EN HOJA (carta / A4), estilo Mi Ganancia
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const MIN_TABLE_ROWS = 8;

function buildSheetHtml(ctx) {
  const {
    business, settings, isPurchase, items, total, receiptNum, day, month, year, time,
    clientName, clientNit, sellerName, supplier, payLabel, isFiado,
    montoRecibido, cambio, cleanExtraRows, orderNumber,
    isRestaurant, montoEfectivo, montoQR, paymentMethod, discount = 0,
  } = ctx;

  const totalNum = Number(total) || 0;
  const aCuenta = isFiado ? 0 : totalNum;
  const saldo = isFiado ? totalNum : 0;

  // Filas vacÃ­as para que la tabla mantenga altura, como un talonario impreso
  const fillerCount = Math.max(0, MIN_TABLE_ROWS - items.length);

  const itemRows = items.map((item) => `
    <tr>
      <td class="c-detalle">
        <span class="i-nombre">${escapeHtml(item.productName)}</span>
      </td>
      <td class="c-centro">${escapeHtml(item.quantity)}</td>
      <td class="c-der">${Number(item.price).toFixed(2)}</td>
      <td class="c-der c-fuerte">${Number(item.subtotal).toFixed(2)}</td>
    </tr>`).join('');

  const extraRows = isPurchase ? cleanExtraRows.map((r) => `
    <tr>
      <td class="c-detalle"><span class="i-nombre">${escapeHtml(r.concept)}</span></td>
      <td class="c-centro">â€”</td>
      <td class="c-der">â€”</td>
      <td class="c-der c-fuerte">${Number(r.amount).toFixed(2)}</td>
    </tr>`).join('') : '';

  const fillerRows = Array.from({ length: fillerCount }).map(() => `
    <tr class="vacia"><td>&nbsp;</td><td></td><td></td><td></td></tr>`).join('');

  const bizCity2 = settings?.city || '';
  const bizAddr2 = settings?.address || '';
  const ubicacion = [bizAddr2, bizCity2].filter(Boolean).map((s) => escapeHtml(s)).join(' Â· ');
  const telefono = settings?.phone ? escapeHtml(settings.phone) : '';
  const legal2 = settings?.legal_name || settings?.legalName || '';
  const nit2 = settings?.nit || '';
  const footer2 = (settings?.footer_message || settings?.footerMessage || '').trim()
    || (isPurchase ? 'Â¡Compra registrada!' : 'Â¡Gracias por su compra!');
  const sheetBrand = resolveReceiptHeaderBrand({
    businessName: business?.name || settings?.businessName || '',
    logoData: settings?.logoData || settings?.logo_data || '',
  });

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8"/>
  <title>${isPurchase ? 'Comprobante de Compra' : 'Recibo'} NÂ° ${receiptNum}</title>
  <style>
    @page { size: A4 portrait; margin: 11mm; }
    * { margin: 0; padding: 0; box-sizing: border-box; }

    :root {
      --azul: #2563EB;
      --azul-hondo: #153449;
      --azul-suave: #EFF4FF;
      --oro: #D97706;
      --oro-suave: #FEF6E7;
      --verde: #087F70;
      --verde-suave: #E8F6F3;
      --rojo: #DC2626;
      --rojo-suave: #FEF2F2;
      --texto: #111827;
      --tenue: #667085;
      --linea: #D3DCE6;
    }

    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, system-ui, sans-serif;
      color: var(--texto);
      background: #fff;
      font-size: 13px;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }

    .hoja { max-width: 190mm; margin: 0 auto; }

    /* â”€â”€ CABECERA: marca Â· RECIBO centrado Â· NÂ° â”€â”€ */
    .cabecera {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
      gap: 14px;
      padding-bottom: 14px;
    }
    .marca { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .logo {
      width: 60px; height: 60px; object-fit: contain; border-radius: 14px;
      border: 2px solid var(--azul-suave); padding: 4px; flex-shrink: 0;
    }
    .logo-banner {
      max-width: 126px; max-height: 46px; width: auto; height: auto;
      object-fit: contain; border-radius: 8px; flex-shrink: 0;
    }
    .logo-vacio {
      width: 60px; height: 60px; border-radius: 14px; flex-shrink: 0;
      background: var(--azul); color: #fff; display: flex; align-items: center;
      justify-content: center; font-size: 26px; font-weight: 800;
    }
    .negocio { font-size: 20px; font-weight: 800; letter-spacing: -0.3px; color: var(--azul-hondo); line-height: 1.2; }
    .slogan { font-size: 12px; color: var(--tenue); font-style: italic; }

    .titulo-doc {
      font-size: 34px; font-weight: 800; letter-spacing: 6px;
      color: var(--azul); text-transform: uppercase; line-height: 1;
      text-align: center; white-space: nowrap;
    }
    .titulo-sub {
      text-align: center; font-size: 10px; font-weight: 700; color: var(--oro);
      letter-spacing: 2.5px; text-transform: uppercase; margin-top: 5px;
    }

    .caja-numero {
      justify-self: end;
      border: 2px solid var(--azul); border-radius: 14px;
      background: var(--azul-suave); padding: 9px 18px; text-align: center;
    }
    .caja-numero .rot { font-size: 9.5px; font-weight: 800; color: var(--azul); text-transform: uppercase; letter-spacing: 1.5px; }
    .caja-numero .val { font-size: 20px; font-weight: 800; color: var(--azul-hondo); letter-spacing: 1px; font-variant-numeric: tabular-nums; }

    .barra-marca { height: 4px; border-radius: 4px; background: linear-gradient(90deg, var(--azul) 0%, var(--azul) 62%, var(--oro) 62%, var(--oro) 100%); }

    /* â”€â”€ DATOS DE LA OPERACIÃ“N â”€â”€ */
    .bloque-datos { display: flex; gap: 14px; margin-top: 16px; align-items: stretch; }
    .datos { flex: 1; min-width: 0; }

    .linea-dato { display: flex; align-items: baseline; gap: 9px; margin-bottom: 10px; }
    .linea-dato .rotulo { font-size: 12px; font-weight: 800; color: var(--azul); white-space: nowrap; }
    .linea-dato .relleno {
      flex: 1; border-bottom: 1.5px solid var(--linea); padding: 0 5px 3px;
      font-size: 14px; font-weight: 700; color: var(--texto); min-height: 20px;
    }

    .fecha { display: flex; border: 2px solid var(--azul-suave); border-radius: 14px; overflow: hidden; flex-shrink: 0; align-self: flex-start; }
    .fecha div { text-align: center; padding: 7px 16px; border-right: 1px solid var(--azul-suave); }
    .fecha div:last-child { border-right: none; }
    .fecha .f-tit { font-size: 9px; font-weight: 800; color: var(--azul); text-transform: uppercase; letter-spacing: 1.2px; }
    .fecha .f-val { font-size: 19px; font-weight: 800; color: var(--azul-hondo); line-height: 1.2; }

    /* â”€â”€ LA SUMA DE â”€â”€ */
    .suma {
      margin-top: 4px; background: var(--oro-suave); border: 2px solid #FBD08C;
      border-radius: 14px; padding: 10px 15px; display: flex; align-items: baseline; gap: 10px;
    }
    .suma .rotulo { font-size: 11.5px; font-weight: 800; color: var(--oro); text-transform: uppercase; letter-spacing: 1px; white-space: nowrap; }
    .suma .valor { font-size: 14.5px; font-weight: 700; color: var(--texto); }

    /* â”€â”€ TABLA â”€â”€ */
    table { width: 100%; border-collapse: collapse; margin-top: 16px; }
    thead th {
      background: var(--azul); color: #fff; font-size: 11px; font-weight: 800;
      text-transform: uppercase; letter-spacing: 1.4px; padding: 10px 12px;
      border: 1px solid var(--azul);
    }
    thead th:first-child { text-align: left; }
    thead th:last-child { background: var(--azul-hondo); border-color: var(--azul-hondo); }
    tbody td { border: 1px solid var(--linea); padding: 8px 12px; font-size: 13px; height: 30px; }
    tbody tr:nth-child(even) td { background: var(--azul-suave); }
    tbody tr.vacia td { height: 30px; }
    .c-centro { text-align: center; font-weight: 700; font-variant-numeric: tabular-nums; }
    .c-der { text-align: right; font-variant-numeric: tabular-nums; }
    .c-fuerte { font-weight: 800; color: var(--azul-hondo); }
    .i-nombre { font-weight: 700; }
    .i-marca { display: block; font-size: 10.5px; color: var(--tenue); text-transform: uppercase; letter-spacing: 0.6px; font-weight: 600; }

    /* â”€â”€ CIERRE DE CUENTAS â”€â”€ */
    .cierre { display: flex; gap: 12px; margin-top: 16px; align-items: stretch; }
    .caja {
      flex: 1; border: 2px solid var(--linea); border-radius: 14px;
      padding: 10px 15px; display: flex; align-items: center; justify-content: space-between; gap: 10px;
    }
    .caja .rot { font-size: 10.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 1px; color: var(--tenue); }
    .caja .val { font-size: 16px; font-weight: 800; font-variant-numeric: tabular-nums; }
    .caja-verde { border-color: #96D3C8; background: var(--verde-suave); }
    .caja-verde .rot, .caja-verde .val { color: var(--verde); }
    .caja-roja { border-color: #fecaca; background: var(--rojo-suave); }
    .caja-roja .rot, .caja-roja .val { color: var(--rojo); }
    .caja-total {
      flex: 1.3; border: none; border-radius: 14px; background: var(--azul);
      padding: 12px 18px; display: flex; align-items: center; justify-content: space-between; gap: 10px;
    }
    .caja-total .rot { font-size: 12px; font-weight: 800; color: #fff; text-transform: uppercase; letter-spacing: 1.8px; }
    .caja-total .val { font-size: 24px; font-weight: 800; color: #fff; letter-spacing: -0.5px; font-variant-numeric: tabular-nums; }

    /* â”€â”€ FORMA DE PAGO â”€â”€ */
    .pago { margin-top: 12px; display: flex; flex-wrap: wrap; gap: 8px; }
    .chip {
      font-size: 11.5px; font-weight: 700; color: var(--tenue);
      background: #f1f5f9; border: 1px solid var(--linea); border-radius: 999px; padding: 4px 12px;
    }
    .chip strong { color: var(--texto); font-weight: 800; }
    .chip-azul { background: var(--azul-suave); border-color: #BFD3FE; color: var(--azul-hondo); }

    /* â”€â”€ FIRMAS â”€â”€ */
    .firmas { display: flex; gap: 56px; margin-top: 38px; }
    .firma { flex: 1; text-align: center; }
    .firma .linea { border-top: 2px solid var(--texto); margin-bottom: 6px; }
    .firma .rot { font-size: 10.5px; font-weight: 800; color: var(--tenue); text-transform: uppercase; letter-spacing: 1.4px; }

    /* â”€â”€ PIE â”€â”€ */
    .pie {
      margin-top: 26px; border-top: 2px solid var(--azul-suave); padding-top: 14px;
      display: flex; justify-content: space-between; align-items: center; gap: 16px;
    }
    .contactos { display: flex; flex-wrap: wrap; gap: 8px; }
    .contacto {
      display: inline-flex; align-items: center; gap: 6px;
      font-size: 12px; font-weight: 700; color: var(--azul-hondo);
      background: var(--azul-suave); border: 1px solid #BFD3FE;
      border-radius: 999px; padding: 5px 13px;
    }
    .gracias { font-size: 15px; font-weight: 800; color: var(--oro); font-style: italic; white-space: nowrap; }
    .sello { text-align: center; font-size: 10.5px; color: var(--tenue); margin-top: 12px; font-weight: 600; }

    @media print {
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <div class="hoja">

    <!-- CABECERA -->
    <div class="cabecera">
      <div class="marca">
        ${sheetBrand.bannerData
          ? `<img class="logo-banner" src="${sheetBrand.bannerData}" alt="${escapeHtml(business?.name || 'FOO BAR')}"/>`
          : sheetBrand.logoData
            ? `<img class="logo" src="${sheetBrand.logoData}" alt="Logo"/>`
            : `<div class="logo-vacio">${escapeHtml((business?.name || 'M').charAt(0).toUpperCase())}</div>`}
        <div>
          ${sheetBrand.hideBusinessName ? '' : `<div class="negocio">${escapeHtml(business?.name || 'Mi Negocio')}</div>`}
          ${settings?.slogan ? `<div class="slogan">"${escapeHtml(settings.slogan)}"</div>` : ''}
          ${legal2 ? `<div class="slogan">${escapeHtml(legal2)}</div>` : ''}
          ${nit2 ? `<div class="slogan">NIT: ${escapeHtml(nit2)}</div>` : ''}
        </div>
      </div>

      <div>
        <div class="titulo-doc">${isPurchase ? 'Compra' : 'Recibo'}</div>
        <div class="titulo-sub">${day}/${month}/${year} Â· ${time}</div>
      </div>

      <div class="caja-numero">
        <div class="rot">${orderNumber ? 'NÂ° de pedido' : 'NÂ° de recibo'}</div>
        <div class="val">${receiptNum}</div>
      </div>
    </div>

    <div class="barra-marca"></div>

    <!-- DATOS -->
    <div class="bloque-datos">
      <div class="datos">
        <div class="linea-dato">
          <span class="rotulo">${isPurchase ? 'Pagado a:' : 'RecibÃ­ de:'}</span>
          <span class="relleno">${escapeHtml(isPurchase
            ? (supplier || 'Sin proveedor')
            : (isRestaurant && isOrderServiceLabel(clientName)
              ? (parseOrderService(clientName)?.customerName || 'Consumidor Final')
              : (clientName || 'S/N')))}</span>
        </div>
        ${!isPurchase && isRestaurant && isOrderServiceLabel(clientName) ? (() => {
          const parsedService = parseOrderService(clientName);
          return `
        <div class="linea-dato">
          <span class="rotulo">Consumo:</span>
          <span class="relleno">${escapeHtml(parsedService?.serviceLabel || '')}</span>
        </div>`;
        })() : ''}
        <div class="linea-dato">
          <span class="rotulo">${isPurchase ? 'RegistrÃ³:' : 'CI / NIT:'}</span>
          <span class="relleno">${escapeHtml(isPurchase ? (sellerName || 'â€”') : (clientNit || 'â€”'))}</span>
        </div>
      </div>

      <div class="fecha">
        <div><div class="f-tit">DÃ­a</div><div class="f-val">${day}</div></div>
        <div><div class="f-tit">Mes</div><div class="f-val">${month}</div></div>
        <div><div class="f-tit">AÃ±o</div><div class="f-val">${String(year).slice(-2)}</div></div>
      </div>
    </div>

    <div class="suma">
      <span class="rotulo">La suma de:</span>
      <span class="valor">${escapeHtml(amountToWords(totalNum))}</span>
    </div>
    ${Number(discount) > 0 ? `
    <div class="suma">
      <span class="rotulo">Descuento aplicado:</span>
      <span class="valor">- Bs ${Number(discount).toFixed(2)}</span>
    </div>` : ''}

    <!-- DETALLE -->
    <table>
      <thead>
        <tr>
          <th>Detalle</th>
          <th style="width:95px;">Cantidad</th>
          <th style="width:115px;">P. Unitario</th>
          <th style="width:115px;">Importe</th>
        </tr>
      </thead>
      <tbody>
        ${itemRows}
        ${extraRows}
        ${fillerRows}
      </tbody>
    </table>

    <!-- CIERRE -->
    ${isRestaurant && !isPurchase ? `
    <div class="cierre">
      <div class="caja-total" style="flex:1;justify-content:center;gap:18px;">
        <span class="rot">Total</span>
        <span class="val" style="font-size:18px;">${escapeHtml(restaurantPaymentSummary({ total, paymentMethod, montoEfectivo, montoQR }))}</span>
      </div>
    </div>
    ` : `
    <div class="cierre">
      <div class="caja ${aCuenta > 0 ? 'caja-verde' : ''}">
        <span class="rot">A Cuenta</span>
        <span class="val">${aCuenta.toFixed(2)}</span>
      </div>
      <div class="caja ${saldo > 0 ? 'caja-roja' : ''}">
        <span class="rot">Saldo</span>
        <span class="val">${saldo.toFixed(2)}</span>
      </div>
      <div class="caja-total">
        <span class="rot">Total</span>
        <span class="val">Bs ${totalNum.toFixed(2)}</span>
      </div>
    </div>
    `}

    <!-- FORMA DE PAGO -->
    <div class="pago">
      ${isRestaurant && !isPurchase ? '' : `<span class="chip chip-azul">Pago: <strong>${escapeHtml(payLabel.replace(/[^\p{L}\s/]/gu, '').trim())}</strong></span>`}
      ${!isPurchase && !isRestaurant && montoRecibido !== undefined && montoRecibido !== null
        ? `<span class="chip">Recibido: <strong>Bs ${Number(montoRecibido).toFixed(2)}</strong></span>
           <span class="chip">Cambio: <strong>Bs ${Number(cambio).toFixed(2)}</strong></span>`
        : ''}
      ${!isPurchase && isRestaurant && paymentMethod === 'cash' && Number(cambio) > 0
        ? `<span class="chip">Cambio: <strong>Bs ${Number(cambio).toFixed(2)}</strong></span>`
        : ''}
      <span class="chip">${isPurchase ? 'Registrado por' : 'Atendido por'}: <strong>${escapeHtml(sellerName || 'â€”')}</strong></span>
    </div>

    <!-- FIRMAS -->
    <div class="firmas">
      <div class="firma">
        <div class="linea"></div>
        <div class="rot">EntreguÃ© conforme</div>
      </div>
      <div class="firma">
        <div class="linea"></div>
        <div class="rot">RecibÃ­ conforme</div>
      </div>
    </div>

    <!-- PIE -->
    <div class="pie">
      <div class="contactos">
        ${ubicacion ? `<span class="contacto"><strong>DirecciÃ³n:</strong> ${ubicacion}</span>` : ''}
        ${telefono ? `<span class="contacto"><strong>Tel:</strong> ${telefono}</span>` : ''}
      </div>
      <span class="gracias">${escapeHtml(footer2)}</span>
    </div>
    <div class="sello">${escapeHtml(business?.name || 'Mi Negocio')} Â· Documento generado con Mi Ganancia</div>

  </div>
${AUTO_PRINT_SCRIPT}
</body>
</html>`;
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export function buildReceiptHtml({
  business,
  settings,
  type = 'sale',
  format,
  defaultFormat,
  formatCategory,
  saleId,
  saleNumber,
  items,
  total,
  date,
  clientName,
  clientNit,
  sellerName,
  paymentMethod,
  montoRecibido,
  cambio,
  montoEfectivo,
  montoQR,
  restaurantMode,
  isReprint = false,
  includeKitchen = true,
  saleNotes = '',
  kitchenNote = '',
  supplier,
  extraCostRows,
  discount = 0,
}) {
  const isPurchase = type === 'purchase';
  const isRestaurant = !isPurchase && (!!restaurantMode || isRestaurantSettings(settings));
  const d = date instanceof Date ? date : new Date();

  const pad = (n) => String(n).padStart(2, '0');
  const day = pad(d.getDate());
  const month = pad(d.getMonth() + 1);
  const year = d.getFullYear();
  const time = d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' });

  const orderNumber = !isPurchase && saleNumber
    ? `#${String(saleNumber).padStart(4, '0')}`
    : '';
  const receiptNum = orderNumber || (saleId
    ? saleId.replace(/-/g, '').slice(-8).toUpperCase()
    : String(d.getTime()).slice(-6));

  const payLabels = { qr: 'QR / Transferencia', mixto: 'Mixto', cash: 'Efectivo', fiado: 'Fiado (a cuenta)' };
  const payLabel = payLabels[paymentMethod] || 'Efectivo';

  const cleanExtraRows = Array.isArray(extraCostRows) ? extraCostRows.filter((r) => Number(r.amount) > 0) : [];
  const extraTotal = cleanExtraRows.reduce((sum, r) => sum + Number(r.amount || 0), 0);
  const productsSubtotal = Number(total) - extraTotal;

  const ctx = {
    business, settings, isPurchase, items, total, receiptNum,
    day, month, year, time, clientName, clientNit, sellerName, supplier,
    payLabel, isFiado: paymentMethod === 'fiado', orderNumber,
    montoRecibido, cambio, cleanExtraRows, productsSubtotal,
    isRestaurant, montoEfectivo, montoQR, paymentMethod, isReprint: !!isReprint,
    includeKitchen: includeKitchen !== false,
    kitchenNote: String(kitchenNote || saleNotes || '').trim(),
    discount: Math.max(0, Number(discount) || 0),
  };

  const chosen = format || getReceiptFormat(defaultFormat, formatCategory, businessId);
  const isSheet = chosen === RECEIPT_FORMATS.SHEET;

  return {
    html: isSheet ? buildSheetHtml(ctx) : buildThermalHtml(ctx),
    isSheet,
  };
}

export function printReceipt(options) {
  const { html, isSheet } = buildReceiptHtml(options);
  const winFeatures = isSheet ? 'width=860,height=900' : 'width=380,height=600';

  const win = window.open('', '_blank', winFeatures);
  if (win) {
    win.document.write(html);
    win.document.close();
  } else {
    alert('Activa las ventanas emergentes para imprimir el recibo.');
  }
}

