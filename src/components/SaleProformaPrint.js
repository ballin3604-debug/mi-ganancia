import { amountToWords } from '../utils/numberToWords';
import { resolveReceiptHeaderBrand } from '../utils/receiptBranding';
import { formatProformaCode, summarizeSalePackages } from '../utils/customerSales';
import { formatBsFlexible } from '../utils/currency';

function formatMoney(value) {
  return formatBsFlexible(value).replace(/^Bs /, '');
}

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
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

const PAYMENT_LABELS = {
  cash: 'Contado · Efectivo',
  qr: 'Contado · Pago QR',
  mixto: 'Contado · Pago Mixto',
  fiado: 'Crédito / Fiado',
};

export function buildSaleProformaHtml({
  business,
  settings,
  proformaNumber,
  saleNumber,
  date,
  clientName,
  companyName,
  clientNit,
  clientPhone,
  clientAddress,
  sellerName,
  paymentMethod = 'cash',
  dueDate = '',
  notes = '',
  items = [],
  total = 0,
  discount = 0,
  montoEfectivo = null,
  montoQR = null,
  isQuote = false,
  autoPrint = true,
}) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date(date || Date.now());
  const pad = (n) => String(n).padStart(2, '0');
  const dateStr = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  const timeStr = d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' });
  const code = isQuote && !proformaNumber
    ? 'COTIZACIÓN'
    : formatProformaCode(proformaNumber, saleNumber);

  const bizName = business?.name || settings?.businessName || 'Mi Agencia';
  const slogan = settings?.slogan || '';
  const legalName = settings?.legal_name || settings?.legalName || '';
  const bizNit = settings?.nit || '';
  const bizCity = settings?.city || '';
  const bizAddr = [settings?.address, bizCity].filter(Boolean).join(' · ');
  const bizPhone = settings?.phone || '';
  const footerMsg = (settings?.footer_message || settings?.footerMessage || '').trim()
    || '¡Gracias por su preferencia comercial!';
  const qrData = settings?.qrData || settings?.qr_data || '';
  const showQr = (settings?.show_qr ?? settings?.showQrOnTicket ?? settings?.showQr ?? true) && !!qrData;
  const brand = resolveReceiptHeaderBrand({
    businessName: bizName,
    logoData: settings?.logoData || settings?.logo_data || '',
  });

  const pkgSummary = summarizeSalePackages(items);
  const netTotal = Number(total || 0);
  const discountAmount = Math.max(0, Number(discount || 0));
  const grossSubtotal = netTotal + discountAmount;
  const isFiado = paymentMethod === 'fiado';
  const conditionLabel = isQuote
    ? 'COTIZACIÓN / PREVIA'
    : (PAYMENT_LABELS[paymentMethod] || 'Contado');

  const cleanClient = String(clientName || '').trim() || 'Cliente Mayorista';
  const cleanNit = String(clientNit || '').trim();
  const displayNit = cleanNit && cleanNit !== '0' ? cleanNit : '—';
  const displayPhone = String(clientPhone || '').trim() || '—';
  const displayAddress = String(clientAddress || '').trim() || '—';
  const displayCompany = String(companyName || '').trim();

  const minRows = Math.max(0, 7 - pkgSummary.lines.length);
  const fillerHtml = Array.from({ length: minRows })
    .map(() => '<tr class="empty-row"><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>')
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8"/>
  <title>Proforma ${escapeHtml(code)} - ${escapeHtml(cleanClient)}</title>
  <style>
    @page { size: letter portrait; margin: 10mm 12mm; }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    :root {
      --navy: #0F2942;
      --brand: #1D4ED8;
      --brand-soft: #EFF6FF;
      --brand-border: #BFDBFE;
      --amber: #B45309;
      --amber-soft: #FFFBEB;
      --amber-border: #FDE68A;
      --emerald: #047857;
      --emerald-soft: #ECFDF5;
      --emerald-border: #A7F3D0;
      --ink: #0F172A;
      --muted: #475569;
      --faint: #94A3B8;
      --line: #CBD5E1;
      --surface: #F8FAFC;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, Arial, sans-serif;
      color: var(--ink);
      background: #fff;
      font-size: 12px;
      line-height: 1.45;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet {
      max-width: 190mm;
      margin: 0 auto;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      padding-bottom: 12px;
      border-bottom: 3px solid var(--navy);
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
      flex: 1;
    }
    .logo {
      width: 62px;
      height: 62px;
      object-fit: contain;
      border-radius: 12px;
      border: 1.5px solid var(--line);
      padding: 4px;
      background: #fff;
      flex-shrink: 0;
    }
    .logo-banner {
      max-width: 140px;
      max-height: 54px;
      object-fit: contain;
      border-radius: 8px;
      flex-shrink: 0;
    }
    .logo-fallback {
      width: 58px;
      height: 58px;
      border-radius: 12px;
      background: var(--navy);
      color: #fff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 24px;
      font-weight: 900;
      flex-shrink: 0;
    }
    .biz-title {
      font-size: 20px;
      font-weight: 900;
      color: var(--navy);
      letter-spacing: -0.3px;
      line-height: 1.15;
    }
    .biz-meta {
      font-size: 11px;
      color: var(--muted);
      margin-top: 2px;
    }
    .doc-box {
      border: 2px solid var(--navy);
      border-radius: 14px;
      overflow: hidden;
      min-width: 215px;
      text-align: center;
      flex-shrink: 0;
    }
    .doc-box-head {
      background: var(--navy);
      color: #fff;
      font-size: 11px;
      font-weight: 900;
      letter-spacing: 1.8px;
      text-transform: uppercase;
      padding: 6px 12px;
    }
    .doc-box-num {
      font-size: 20px;
      font-weight: 900;
      color: var(--brand);
      padding: 6px 12px 2px;
      font-variant-numeric: tabular-nums;
    }
    .doc-box-date {
      font-size: 11px;
      font-weight: 700;
      color: var(--muted);
      padding: 0 12px 7px;
    }
    .client-card {
      margin-top: 12px;
      border: 1.5px solid var(--line);
      border-radius: 12px;
      background: var(--surface);
      padding: 10px 14px;
      display: grid;
      grid-template-columns: 1.4fr 1fr;
      gap: 8px 18px;
    }
    .field {
      display: flex;
      align-items: baseline;
      gap: 6px;
      min-width: 0;
    }
    .field-label {
      font-size: 10.5px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.7px;
      color: var(--muted);
      white-space: nowrap;
    }
    .field-value {
      font-size: 12.5px;
      font-weight: 700;
      color: var(--ink);
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .badge-cond {
      display: inline-block;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 10.5px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.6px;
    }
    .cond-paid {
      background: var(--emerald-soft);
      color: var(--emerald);
      border: 1px solid var(--emerald-border);
    }
    .cond-credit {
      background: var(--amber-soft);
      color: var(--amber);
      border: 1px solid var(--amber-border);
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 12px;
    }
    thead th {
      background: var(--navy);
      color: #fff;
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.9px;
      padding: 8px 8px;
      border: 1px solid var(--navy);
    }
    tbody td {
      border: 1px solid var(--line);
      padding: 7px 8px;
      font-size: 12px;
      vertical-align: middle;
    }
    tbody tr:nth-child(even) td {
      background: #F8FAFC;
    }
    tbody tr.empty-row td {
      height: 27px;
    }
    .c-center { text-align: center; font-variant-numeric: tabular-nums; }
    .c-right { text-align: right; font-variant-numeric: tabular-nums; }
    .pkg-pill {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 800;
      background: var(--brand-soft);
      color: var(--brand);
      border: 1px solid var(--brand-border);
      white-space: nowrap;
    }
    .unit-pill {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 6px;
      font-size: 10.5px;
      font-weight: 700;
      background: #F1F5F9;
      color: var(--muted);
      white-space: nowrap;
    }
    .prod-name { font-weight: 800; color: var(--ink); }
    .prod-brand { font-size: 10px; font-weight: 700; color: var(--muted); text-transform: uppercase; margin-left: 4px; }
    .load-strip {
      margin-top: 10px;
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }
    .load-box {
      border: 1.5px solid var(--brand-border);
      background: var(--brand-soft);
      border-radius: 10px;
      padding: 7px 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .load-box .lbl {
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.6px;
      color: var(--navy);
    }
    .load-box .val {
      font-size: 14px;
      font-weight: 900;
      color: var(--brand);
      font-variant-numeric: tabular-nums;
    }
    .summary-grid {
      margin-top: 12px;
      display: grid;
      grid-template-columns: 1.25fr 1fr;
      gap: 14px;
      align-items: start;
    }
    .literal-box {
      border: 1.5px solid var(--amber-border);
      background: var(--amber-soft);
      border-radius: 10px;
      padding: 9px 12px;
    }
    .literal-lbl {
      font-size: 9.5px;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.9px;
      color: var(--amber);
    }
    .literal-val {
      font-size: 12.5px;
      font-weight: 800;
      color: var(--ink);
      margin-top: 2px;
    }
    .notes-box {
      margin-top: 8px;
      border: 1px dashed var(--line);
      border-radius: 10px;
      padding: 7px 11px;
      font-size: 11px;
      color: var(--muted);
    }
    .totals-card {
      border: 2px solid var(--navy);
      border-radius: 12px;
      overflow: hidden;
    }
    .t-row {
      display: flex;
      justify-content: space-between;
      padding: 6px 12px;
      font-size: 12px;
      border-bottom: 1px solid var(--line);
    }
    .t-row strong { font-variant-numeric: tabular-nums; }
    .t-grand {
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: var(--navy);
      color: #fff;
      padding: 10px 14px;
    }
    .t-grand .lbl {
      font-size: 11px;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 1.2px;
    }
    .t-grand .val {
      font-size: 20px;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
    }
    .signatures {
      margin-top: 32px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 48px;
    }
    .sig {
      text-align: center;
    }
    .sig-line {
      border-top: 1.5px solid var(--ink);
      margin-bottom: 5px;
    }
    .sig-title {
      font-size: 10.5px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 1px;
      color: var(--navy);
    }
    .sig-sub {
      font-size: 10px;
      color: var(--muted);
    }
    .footer {
      margin-top: 16px;
      padding-top: 10px;
      border-top: 1px solid var(--line);
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 10.5px;
      color: var(--muted);
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div class="brand">
        ${brand.bannerData
          ? `<img class="logo-banner" src="${brand.bannerData}" alt="${escapeHtml(bizName)}"/>`
          : brand.logoData
            ? `<img class="logo" src="${brand.logoData}" alt="Logo"/>`
            : `<div class="logo-fallback">${escapeHtml(bizName.charAt(0).toUpperCase())}</div>`}
        <div>
          ${brand.hideBusinessName ? '' : `<div class="biz-title">${escapeHtml(bizName)}</div>`}
          ${slogan ? `<div class="biz-meta">"${escapeHtml(slogan)}"</div>` : ''}
          ${legalName ? `<div class="biz-meta">${escapeHtml(legalName)}${bizNit ? ` · NIT: ${escapeHtml(bizNit)}` : ''}</div>` : (bizNit ? `<div class="biz-meta">NIT: ${escapeHtml(bizNit)}</div>` : '')}
          ${(bizAddr || bizPhone) ? `<div class="biz-meta">${[bizAddr, bizPhone ? `Tel: ${bizPhone}` : ''].filter(Boolean).map(escapeHtml).join(' · ')}</div>` : ''}
        </div>
      </div>

      <div class="doc-box">
        <div class="doc-box-head">${isQuote ? 'Proforma · Cotización' : 'Proforma de Venta'}</div>
        <div class="doc-box-num">${escapeHtml(code)}</div>
        <div class="doc-box-date">${dateStr} · ${escapeHtml(timeStr)}</div>
      </div>
    </div>

    <div class="client-card">
      <div class="field">
        <span class="field-label">Cliente:</span>
        <span class="field-value">${escapeHtml(cleanClient)}${displayCompany && displayCompany.toLowerCase() !== cleanClient.toLowerCase() ? ` (${escapeHtml(displayCompany)})` : ''}</span>
      </div>
      <div class="field">
        <span class="field-label">Carnet / NIT:</span>
        <span class="field-value">${escapeHtml(displayNit)}</span>
      </div>
      <div class="field">
        <span class="field-label">Dirección:</span>
        <span class="field-value">${escapeHtml(displayAddress)}</span>
      </div>
      <div class="field">
        <span class="field-label">Teléfono:</span>
        <span class="field-value">${escapeHtml(displayPhone)}</span>
      </div>
      <div class="field">
        <span class="field-label">Vendedor:</span>
        <span class="field-value">${escapeHtml(sellerName || '—')}</span>
      </div>
      <div class="field">
        <span class="field-label">Condición:</span>
        <span class="badge-cond ${isFiado ? 'cond-credit' : 'cond-paid'}">${escapeHtml(conditionLabel)}</span>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:6%" class="c-center">#</th>
          <th style="width:9%" class="c-center">Cant.</th>
          <th style="width:21%">Empaque / Presentación</th>
          <th>Descripción del Producto</th>
          <th style="width:13%" class="c-center">Total Und.</th>
          <th style="width:14%" class="c-right">P. Empaque</th>
          <th style="width:15%" class="c-right">Subtotal (Bs)</th>
        </tr>
      </thead>
      <tbody>
        ${pkgSummary.lines.map((line, idx) => `
          <tr>
            <td class="c-center">${idx + 1}</td>
            <td class="c-center"><strong>${escapeHtml(line.quantity)}</strong></td>
            <td>
              <span class="${line.isPackage ? 'pkg-pill' : 'unit-pill'}">
                ${escapeHtml(line.presentationLabel)}
              </span>
            </td>
            <td>
              <span class="prod-name">${escapeHtml(line.productName)}</span>
              ${line.productBrand ? `<span class="prod-brand">· ${escapeHtml(line.productBrand)}</span>` : ''}
            </td>
            <td class="c-center"><strong>${escapeHtml(line.baseUnits)}</strong> und.</td>
            <td class="c-right">${formatMoney(line.unitPrice)}</td>
            <td class="c-right"><strong>${formatMoney(line.subtotal)}</strong></td>
          </tr>
        `).join('')}
        ${fillerHtml}
      </tbody>
    </table>

    <div class="load-strip">
      <div class="load-box">
        <span class="lbl">Cajas / Paquetes</span>
        <span class="val">${pkgSummary.totalPackages}</span>
      </div>
      <div class="load-box">
        <span class="lbl">Unidades Sueltas</span>
        <span class="val">${pkgSummary.looseUnits}</span>
      </div>
      <div class="load-box">
        <span class="lbl">Total Unidades Físicas</span>
        <span class="val">${pkgSummary.totalBaseUnits} und.</span>
      </div>
    </div>

    <div class="summary-grid">
      <div>
        <div class="literal-box">
          <div class="literal-lbl">Son:</div>
          <div class="literal-val">${escapeHtml(amountToWords(netTotal))}</div>
        </div>
        ${isFiado ? `
          <div class="notes-box" style="border-color:#F59E0B;background:#FFFBEB;color:#92400E;font-weight:700;">
            Venta al crédito (Fiado) · Saldo pendiente: ${formatBsFlexible(netTotal)}${dueDate ? ` · Vence: ${escapeHtml(dueDate)}` : ''}
          </div>
        ` : ''}
        ${paymentMethod === 'mixto' && (montoEfectivo !== null || montoQR !== null) ? `
          <div class="notes-box">
            Desglose pago mixto: Efectivo ${formatBsFlexible(montoEfectivo)} · QR ${formatBsFlexible(montoQR)}
          </div>
        ` : ''}
        ${notes ? `
          <div class="notes-box">
            <strong>Observaciones:</strong> ${escapeHtml(notes)}
          </div>
        ` : ''}
        ${showQr ? `
          <div style="margin-top:8px;display:flex;align-items:center;gap:10px;">
            <img src="${qrData}" alt="QR" style="width:68px;height:68px;object-fit:contain;border:1px solid #CBD5E1;border-radius:8px;padding:3px;"/>
            <span style="font-size:10.5px;color:#475569;font-weight:700;">Escanea el QR para transferencias o pagos digitales.</span>
          </div>
        ` : ''}
      </div>

      <div class="totals-card">
        ${discountAmount > 0 ? `
          <div class="t-row">
            <span>Subtotal</span>
            <strong>${formatBsFlexible(grossSubtotal)}</strong>
          </div>
          <div class="t-row" style="color:#047857;">
            <span>Descuento aplicado</span>
            <strong>− ${formatBsFlexible(discountAmount)}</strong>
          </div>
        ` : `
          <div class="t-row">
            <span>Subtotal productos</span>
            <strong>${formatBsFlexible(netTotal)}</strong>
          </div>
        `}
        <div class="t-grand">
          <span class="lbl">Total Bs</span>
          <span class="val">${formatBsFlexible(netTotal)}</span>
        </div>
      </div>
    </div>

    <div class="signatures">
      <div class="sig">
        <div class="sig-line"></div>
        <div class="sig-title">Entregado Conforme</div>
        <div class="sig-sub">${escapeHtml(bizName)} · Despacho</div>
      </div>
      <div class="sig">
        <div class="sig-line"></div>
        <div class="sig-title">Recibí Conforme</div>
        <div class="sig-sub">${escapeHtml(cleanClient)}${displayNit !== '—' ? ` · CI/NIT: ${escapeHtml(displayNit)}` : ''}</div>
      </div>
    </div>

    <div class="footer">
      <span>${escapeHtml(footerMsg)}</span>
      <span>Documento comercial · Hoja Carta / A4</span>
    </div>
  </div>
  ${autoPrint ? AUTO_PRINT_SCRIPT : ''}
</body>
</html>`;
}

export function printSaleProforma(options) {
  const html = buildSaleProformaHtml({ ...options, autoPrint: true });
  const win = window.open('', '_blank', 'width=900,height=920');
  if (win) {
    win.document.write(html);
    win.document.close();
  } else {
    alert('Activa las ventanas emergentes para imprimir la proforma.');
  }
}
