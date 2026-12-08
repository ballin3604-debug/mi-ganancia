import { amountToWords } from './numberToWords';
import { isOrderServiceLabel, parseOrderService } from './orderService';
import { resolveReceiptHeaderBrand } from './receiptBranding';
import { isRestaurantSettings, restaurantTotalLine } from './receiptTotals';
import { resolveImageDataUrlForPrint } from '../services/mediaStorage';

const FONT_FAMILY = "'Courier New', Courier, monospace";
const MAX_SLICE_HEIGHT = 1400;
const MAX_SINGLE_HEIGHT = 1500;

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

function orderCode(saleNumber, saleId) {
  if (saleNumber) return `#${String(saleNumber).padStart(4, '0')}`;
  if (saleId) return `#${String(saleId).replace(/-/g, '').slice(-6).toUpperCase()}`;
  return '#—';
}

function isGenericPresentation(value) {
  const normalized = String(value || '').trim().toLowerCase();
  return normalized === 'plato' || normalized === 'unidad';
}

function itemDisplayName(item) {
  let rawName = String(item.productName || item.name || 'Producto').trim();
  const rawPres = String(item.presentation || item.presLabel || '').trim();
  if (!rawPres || isGenericPresentation(rawPres)) {
    return rawName.replace(/\s*·\s*(plato|unidad)$/i, '').trim();
  }
  const suffix = ` · ${rawPres}`;
  return rawName.endsWith(suffix) ? rawName : `${rawName}${suffix}`;
}

function normalizeItems(items) {
  return (Array.isArray(items) ? items : []).map((item) => {
    const quantity = Number(item.quantity ?? 0);
    const price = Number(item.price ?? 0);
    return {
      quantity,
      displayName: itemDisplayName(item),
      price,
      subtotal: Number(item.subtotal ?? (price * quantity)),
    };
  });
}

function loadImageElement(src) {
  if (!src || typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapText(ctx, text, maxWidth) {
  const raw = String(text ?? '');
  if (!raw) return [''];
  const paragraphs = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const lines = [];

  for (const paragraph of paragraphs) {
    if (!paragraph) {
      lines.push('');
      continue;
    }
    const words = paragraph.split(/\s+/);
    let current = '';
    for (const word of words) {
      if (!word) continue;
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else if (!current) {
        let chunk = '';
        for (const ch of word) {
          if (chunk && ctx.measureText(chunk + ch).width > maxWidth) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      } else {
        lines.push(current);
        if (ctx.measureText(word).width <= maxWidth) {
          current = word;
        } else {
          let chunk = '';
          for (const ch of word) {
            if (chunk && ctx.measureText(chunk + ch).width > maxWidth) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines.length > 0 ? lines : [''];
}

function drawRoundedImage(ctx, img, x, y, w, h, radius) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(img, x, y, w, h);
  ctx.restore();
}

function findWhiteRowNear(ctx, width, targetY, minY) {
  const start = Math.max(minY, targetY - 120);
  const scanHeight = targetY - start + 1;
  if (scanHeight <= 0) return targetY;
  const data = ctx.getImageData(0, start, width, scanHeight).data;
  for (let row = scanHeight - 1; row >= 0; row -= 1) {
    const offset = row * width * 4;
    let allWhite = true;
    for (let x = 0; x < width; x += 2) {
      const idx = offset + x * 4;
      if (data[idx] < 245 || data[idx + 1] < 245 || data[idx + 2] < 245) {
        allWhite = false;
        break;
      }
    }
    if (allWhite) return start + row;
  }
  return targetY;
}

function sliceCanvasToImageLines(canvas, width) {
  if (canvas.height <= MAX_SINGLE_HEIGHT) {
    return [{ type: 'image', data: canvas.toDataURL('image/png'), width }];
  }
  const ctx = canvas.getContext('2d');
  const lines = [];
  let y = 0;
  while (y < canvas.height) {
    const remaining = canvas.height - y;
    let sliceHeight = remaining;
    if (remaining > MAX_SLICE_HEIGHT) {
      const splitY = findWhiteRowNear(ctx, width, y + MAX_SLICE_HEIGHT, y + Math.floor(MAX_SLICE_HEIGHT * 0.5));
      sliceHeight = Math.max(200, splitY - y);
    }
    const part = document.createElement('canvas');
    part.width = width;
    part.height = sliceHeight;
    const partCtx = part.getContext('2d');
    partCtx.fillStyle = '#ffffff';
    partCtx.fillRect(0, 0, width, sliceHeight);
    partCtx.drawImage(canvas, 0, y, width, sliceHeight, 0, 0, width, sliceHeight);
    lines.push({ type: 'image', data: part.toDataURL('image/png'), width });
    y += sliceHeight;
  }
  return lines;
}

export async function renderCustomerTicketImageLines({
  business,
  settings,
  sale,
  items,
  saleNumber,
  paperWidth = 80,
}) {
  if (typeof document === 'undefined') return null;

  const probe = document.createElement('canvas');
  const probeCtx = probe.getContext ? probe.getContext('2d') : null;
  if (!probeCtx) return null;

  const isWide = paperWidth === 80;
  const width = isWide ? 576 : 384;
  const scale = isWide ? 1 : (384 / 576);
  const padX = isWide ? 16 : 10;
  const padTop = isWide ? 14 : 10;
  const padBottom = isWide ? 16 : 12;
  const contentWidth = width - padX * 2;

  const bodySize = isWide ? 24 : 17;
  const subSize = isWide ? 22 : 16;
  const smallSize = isWide ? 20 : 15;
  const bizNameSize = isWide ? 34 : 24;
  const retailTotalSize = isWide ? 30 : 21;

  const bodyLH = Math.round(bodySize * 1.38);
  const subLH = Math.round(subSize * 1.35);
  const smallLH = Math.round(smallSize * 1.32);
  const bizNameLH = Math.round(bizNameSize * 1.25);
  const retailTotalLH = Math.round(retailTotalSize * 1.3);

  const fontBody = `700 ${bodySize}px ${FONT_FAMILY}`;
  const fontBodyBold = `900 ${bodySize}px ${FONT_FAMILY}`;
  const fontSub = `700 ${subSize}px ${FONT_FAMILY}`;
  const fontSubBold = `900 ${subSize}px ${FONT_FAMILY}`;
  const fontSubItalic = `italic 700 ${subSize}px ${FONT_FAMILY}`;
  const fontSmall = `700 ${smallSize}px ${FONT_FAMILY}`;
  const fontSmallBold = `900 ${smallSize}px ${FONT_FAMILY}`;
  const fontBizName = `900 ${bizNameSize}px ${FONT_FAMILY}`;
  const fontRetailTotal = `900 ${retailTotalSize}px ${FONT_FAMILY}`;

  const date = normalizeDate(sale?.date);
  const cleanItems = normalizeItems(items);
  const total = Number(sale?.total || 0);
  const discount = Math.max(0, Number(sale?.discountTotal ?? sale?.discount_total ?? 0));
  const bizName = business?.name || settings?.businessName || 'MI NEGOCIO';
  const slogan = settings?.slogan || '';
  const legalName = settings?.legal_name || settings?.legalName || '';
  const nit = settings?.nit || '';
  const city = settings?.city || '';
  const address = settings?.address || '';
  const addressLine = [address, city].filter(Boolean).join(' · ');
  const phone = settings?.phone || '';
  const rawLogo = settings?.logoData || settings?.logo_data || '';
  const rawQr = settings?.qrData || settings?.qr_data || '';
  const showQr = !sale?.isReprint
    && (settings?.show_qr ?? settings?.showQrOnTicket ?? settings?.showQr ?? true)
    && !!rawQr;
  const footer = (settings?.footer_message || settings?.footerMessage || '').trim()
    || '¡Gracias por su compra!';
  const payLabel = PAY_LABELS[sale?.paymentMethod] || PAY_LABELS.cash;
  const clientName = sale?.clientName || 'S/N';
  const clientNit = sale?.clientNit || '0';
  const sellerName = sale?.sellerName || '';
  const isRestaurant = !!sale?.restaurantMode || isRestaurantSettings(settings);
  const receiptNum = orderCode(saleNumber, sale?.id);
  const dateStr = `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()} ${date.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}`;

  const brand = resolveReceiptHeaderBrand({
    businessName: bizName,
    logoData: rawLogo,
  });

  const [resolvedBanner, resolvedLogo, resolvedQr] = await Promise.all([
    brand.bannerData ? resolveImageDataUrlForPrint(brand.bannerData) : Promise.resolve(''),
    !brand.bannerData && brand.logoData ? resolveImageDataUrlForPrint(brand.logoData) : Promise.resolve(''),
    showQr ? resolveImageDataUrlForPrint(rawQr) : Promise.resolve(''),
  ]);

  const [bannerImg, logoImg, qrImg] = await Promise.all([
    loadImageElement(resolvedBanner),
    loadImageElement(resolvedLogo),
    loadImageElement(resolvedQr),
  ]);

  const ops = [];
  let y = padTop;

  const addSpace = (px) => {
    y += Math.round(px * scale);
  };

  const addDivider = (topGap = 18, bottomGap = 18) => {
    addSpace(topGap);
    const lineY = y;
    ops.push((ctx) => {
      ctx.save();
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = Math.max(2, Math.round(2.5 * scale));
      ctx.setLineDash([Math.round(7 * scale), Math.round(5 * scale)]);
      ctx.beginPath();
      ctx.moveTo(padX, lineY);
      ctx.lineTo(width - padX, lineY);
      ctx.stroke();
      ctx.restore();
    });
    addSpace(bottomGap);
  };

  const addCenteredText = (text, font, lh, gapAfter = 4) => {
    probeCtx.font = font;
    const wrapped = wrapText(probeCtx, text, contentWidth);
    for (const line of wrapped) {
      const drawY = y;
      ops.push((ctx) => {
        ctx.font = font;
        ctx.fillStyle = '#000000';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(line, width / 2, drawY);
      });
      y += lh;
    }
    if (gapAfter) addSpace(gapAfter);
  };

  const addLeftText = (text, font, lh, gapAfter = 4) => {
    probeCtx.font = font;
    const wrapped = wrapText(probeCtx, text, contentWidth);
    for (const line of wrapped) {
      const drawY = y;
      ops.push((ctx) => {
        ctx.font = font;
        ctx.fillStyle = '#000000';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(line, padX, drawY);
      });
      y += lh;
    }
    if (gapAfter) addSpace(gapAfter);
  };

  const addInfoRow = (leftText, rightText, {
    leftFont = fontBody,
    rightFont = fontBodyBold,
    lh = bodyLH,
    gapAfter = 6,
  } = {}) => {
    const left = String(leftText ?? '');
    const right = String(rightText ?? '');
    probeCtx.font = leftFont;
    const leftW = probeCtx.measureText(left).width;
    const minGap = Math.round(12 * scale);
    const rightMaxW = Math.max(Math.round(contentWidth * 0.48), contentWidth - leftW - minGap);
    probeCtx.font = rightFont;
    const rightLines = wrapText(probeCtx, right, rightMaxW);

    const firstY = y;
    ops.push((ctx) => {
      ctx.font = leftFont;
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(left, padX, firstY);
    });

    rightLines.forEach((line, idx) => {
      const drawY = firstY + idx * lh;
      ops.push((ctx) => {
        ctx.font = rightFont;
        ctx.fillStyle = '#000000';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.fillText(line, width - padX, drawY);
      });
    });

    y += Math.max(1, rightLines.length) * lh;
    if (gapAfter) addSpace(gapAfter);
  };

  if (bannerImg && bannerImg.width > 0 && bannerImg.height > 0) {
    const maxBannerW = Math.round(contentWidth * 0.66);
    const maxBannerH = Math.round(152 * scale);
    const ratio = Math.min(maxBannerW / bannerImg.width, maxBannerH / bannerImg.height);
    const drawW = Math.max(1, Math.round(bannerImg.width * ratio));
    const drawH = Math.max(1, Math.round(bannerImg.height * ratio));
    const drawX = Math.round((width - drawW) / 2);
    const drawY = y;
    const radius = Math.round(13 * scale);
    ops.push((ctx) => {
      drawRoundedImage(ctx, bannerImg, drawX, drawY, drawW, drawH, radius);
    });
    y += drawH;
    addSpace(16);
  } else {
    if (logoImg && logoImg.width > 0 && logoImg.height > 0) {
      const box = Math.round(102 * scale);
      const ratio = Math.min(box / logoImg.width, box / logoImg.height);
      const drawW = Math.max(1, Math.round(logoImg.width * ratio));
      const drawH = Math.max(1, Math.round(logoImg.height * ratio));
      const drawX = Math.round((width - drawW) / 2);
      const drawY = y;
      const radius = Math.round(14 * scale);
      ops.push((ctx) => {
        drawRoundedImage(ctx, logoImg, drawX, drawY, drawW, drawH, radius);
      });
      y += drawH;
      addSpace(12);
    }
    if (!brand.hideBusinessName) {
      addCenteredText(String(bizName).toUpperCase(), fontBizName, bizNameLH, 8);
    }
  }

  if (slogan) addCenteredText(`"${slogan}"`, fontSubItalic, subLH, 2);
  if (legalName) addCenteredText(legalName, fontSub, subLH, 2);
  if (nit) addCenteredText(`NIT: ${nit}`, fontSub, subLH, 2);
  if (addressLine) addCenteredText(addressLine, fontSub, subLH, 2);
  if (phone) addCenteredText(`Tel: ${phone}`, fontSub, subLH, 2);

  addDivider(14, 18);

  addInfoRow(saleNumber ? 'Pedido:' : 'Nº Venta:', receiptNum);
  addInfoRow('Fecha:', dateStr);
  addInfoRow('Cajero:', sellerName || '—');

  addDivider(14, 18);

  if (isRestaurant && isOrderServiceLabel(clientName)) {
    const parsedService = parseOrderService(clientName);
    const hasNit = clientNit && String(clientNit).trim() !== '' && String(clientNit).trim() !== '0';
    addInfoRow('Consumo:', parsedService?.serviceLabel || '');
    if (parsedService?.customerName) {
      addInfoRow('Cliente:', parsedService.customerName);
    }
    if (hasNit) {
      addInfoRow('CI / NIT:', clientNit);
    }
  } else {
    addInfoRow('Cliente:', clientName || 'S/N');
    addInfoRow('CI / NIT:', clientNit || '0');
  }

  addDivider(14, 18);

  probeCtx.font = fontBodyBold;
  const qtyW = Math.max(
    Math.round(contentWidth * 0.12),
    Math.ceil(probeCtx.measureText('Cant ').width),
  );
  const subtW = Math.round(contentWidth * 0.22);
  const descX = padX + qtyW;
  const descW = contentWidth - qtyW - subtW - Math.round(8 * scale);

  const headerY = y;
  ops.push((ctx) => {
    ctx.font = fontBodyBold;
    ctx.fillStyle = '#000000';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText('Cant', padX, headerY);
    ctx.fillText('Producto', descX, headerY);
    ctx.textAlign = 'right';
    ctx.fillText('Subt', width - padX, headerY);
  });
  y += bodyLH;
  addDivider(8, 14);

  cleanItems.forEach((item) => {
    probeCtx.font = fontBody;
    const nameLines = wrapText(probeCtx, item.displayName, descW);
    const rowY = y;
    const qtyText = String(item.quantity);
    const subtText = money(item.subtotal);

    ops.push((ctx) => {
      ctx.fillStyle = '#000000';
      ctx.textBaseline = 'top';
      ctx.font = fontBody;
      ctx.textAlign = 'left';
      ctx.fillText(qtyText, padX, rowY);
      nameLines.forEach((line, idx) => {
        ctx.fillText(line, descX, rowY + idx * bodyLH);
      });
      ctx.font = fontBodyBold;
      ctx.textAlign = 'right';
      ctx.fillText(subtText, width - padX, rowY);
    });

    y += Math.max(1, nameLines.length) * bodyLH;
    if (item.quantity > 1) {
      const unitY = y - Math.round(2 * scale);
      const unitText = `${item.quantity} x ${money(item.price)} (P.U.)`;
      ops.push((ctx) => {
        ctx.font = fontSmall;
        ctx.fillStyle = '#000000';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(unitText, descX, unitY);
      });
      y += smallLH;
    }
    addSpace(10);
  });

  addDivider(10, 14);

  const received = sale?.montoRecibido !== undefined && sale?.montoRecibido !== null
    ? Number(sale.montoRecibido)
    : (sale?.paymentMethod === 'mixto' ? Number(sale?.montoEfectivo || 0) : null);
  const change = sale?.cambio !== undefined && sale?.cambio !== null ? Number(sale.cambio) : null;

  if (isRestaurant) {
    if (discount > 0) {
      addInfoRow('Descuento:', `- Bs ${money(discount)}`, { rightFont: fontBody });
    }
    addDivider(4, 16);
    const totalLine = restaurantTotalLine({
      total,
      paymentMethod: sale?.paymentMethod,
      montoEfectivo: sale?.montoEfectivo,
      montoQR: sale?.montoQR,
    });
    addLeftText(totalLine, fontBodyBold, bodyLH, 8);
    if (sale?.paymentMethod === 'cash' && change !== null && change > 0) {
      addInfoRow('Cambio / Vuelto:', `Bs ${money(change)}`);
    }
  } else {
    addInfoRow('Subtotal:', `Bs ${money(total + discount)}`, { rightFont: fontBody });
    addInfoRow('Descuento:', discount > 0 ? `- Bs ${money(discount)}` : 'Bs 0.00', { rightFont: fontBody });
    addInfoRow('Pago con:', payLabel);
    addDivider(6, 14);
    addInfoRow('TOTAL A PAGAR:', `Bs ${money(total)}`, {
      leftFont: fontRetailTotal,
      rightFont: fontRetailTotal,
      lh: retailTotalLH,
      gapAfter: 10,
    });
    if (received !== null) {
      addInfoRow('Efectivo Recibido:', `Bs ${money(received)}`, { rightFont: fontBody });
    }
    if (change !== null) {
      addInfoRow('Cambio / Vuelto:', `Bs ${money(change)}`);
    }
    if (sale?.paymentMethod === 'fiado') {
      addInfoRow('Saldo pendiente:', `Bs ${money(total)}`);
    }
  }

  addSpace(8);
  addLeftText(`SON: ${amountToWords(total)}`, fontBody, bodyLH, 8);

  if (qrImg && qrImg.width > 0 && qrImg.height > 0) {
    addSpace(14);
    const qrBox = Math.round(230 * scale);
    const qrPad = Math.round(14 * scale);
    const inner = qrBox - qrPad * 2;
    const boxX = Math.round((width - qrBox) / 2);
    const boxY = y;
    ops.push((ctx) => {
      ctx.save();
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = Math.max(2, Math.round(2 * scale));
      ctx.strokeRect(boxX, boxY, qrBox, qrBox);
      ctx.drawImage(qrImg, boxX + qrPad, boxY + qrPad, inner, inner);
      ctx.restore();
    });
    y += qrBox;
    addSpace(10);
    addCenteredText('ESCANEA PARA PAGAR', fontSmallBold, smallLH, 6);
  }

  addSpace(28);
  addCenteredText(footer.toUpperCase(), fontSubBold, subLH, 6);
  addCenteredText('Desarrollado por Mi Ganancia', fontSub, subLH, 4);

  y += padBottom;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.max(120, Math.ceil(y));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (const op of ops) {
    op(ctx);
  }

  return sliceCanvasToImageLines(canvas, width);
}
