// Motor de promociones: calcula descuentos y combos sobre el carrito.
// Todo es determinístico y sin efectos secundarios para poder usarlo tanto en
// la caja como en la vista previa del formulario.

export function roundMoney(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function parseTimeMinutes(value) {
  if (!value) return null;
  const match = String(value).match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  return (hours * 60) + minutes;
}

function parseDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function isPromotionWithinSchedule(promo, now = new Date()) {
  if (!promo || promo.active === false) return false;
  const current = parseDate(now);
  if (!current) return false;

  const startsAt = parseDate(promo.startsAt);
  if (startsAt && current < startsAt) return false;
  const endsAt = parseDate(promo.endsAt);
  if (endsAt && current > endsAt) return false;

  const days = Array.isArray(promo.daysOfWeek) ? promo.daysOfWeek.map(Number) : [];
  if (days.length > 0 && !days.includes(current.getDay())) return false;

  const from = parseTimeMinutes(promo.startTime);
  const to = parseTimeMinutes(promo.endTime);
  const minutes = (current.getHours() * 60) + current.getMinutes();
  if (from !== null && to !== null && from !== to) {
    const inside = from < to
      ? minutes >= from && minutes <= to
      : minutes >= from || minutes <= to;
    if (!inside) return false;
  } else if (from !== null && to === null && minutes < from) {
    return false;
  } else if (to !== null && from === null && minutes > to) {
    return false;
  }
  return true;
}

function roundUnit(value) {
  return Math.round((Number(value) || 0) * 10000) / 10000;
}

function lineCandidatesFor(promo, line) {
  const qty = Number(line.quantity || 0);
  const gross = Number(line.gross || 0);
  if (qty <= 0 || gross <= 0) return 0;
  if (Number(promo.minQty || 0) > 0 && qty < Number(promo.minQty)) return 0;

  if (promo.type === 'percent') {
    return Math.min(gross, roundMoney(gross * (Number(promo.value || 0) / 100)));
  }
  if (promo.type === 'amount') {
    return Math.min(gross, roundMoney(Number(promo.value || 0) * qty));
  }
  if (promo.type === 'bxgy') {
    const buyQty = Math.floor(Number(promo.buyQty || 0));
    const payQty = Math.floor(Number(promo.payQty || 0));
    if (buyQty <= 0 || payQty < 0 || payQty > buyQty) return 0;
    const freePerGroup = buyQty - payQty;
    if (freePerGroup <= 0) return 0;
    const groups = Math.floor(qty / buyQty);
    if (groups <= 0) return 0;
    return Math.min(gross, roundMoney(groups * freePerGroup * Number(line.unitPrice || 0)));
  }
  return 0;
}

function matchesLine(promo, line) {
  if (promo.scope === 'product') {
    return (promo.targetIds || []).map(String).includes(String(line.productId));
  }
  if (promo.scope === 'category') {
    const targets = (promo.targetIds || []).map(String);
    const category = String(line.category || '');
    const subcategory = String(line.subcategory || '');
    return targets.includes(category) || (subcategory && targets.includes(subcategory));
  }
  return false;
}

function pickBest(candidates) {
  const stackable = candidates.filter((c) => c.stackable);
  const single = candidates.filter((c) => !c.stackable);
  const stackableAmount = roundMoney(stackable.reduce((sum, c) => sum + c.amount, 0));
  const bestSingle = single.reduce((best, c) => {
    if (!best) return c;
    if (c.amount > best.amount) return c;
    if (c.amount === best.amount && Number(c.priority || 0) > Number(best.priority || 0)) return c;
    return best;
  }, null);
  if (stackableAmount > 0 && stackableAmount >= (bestSingle?.amount || 0)) {
    return { amount: stackableAmount, entries: stackable };
  }
  if (bestSingle && bestSingle.amount > 0) {
    return { amount: roundMoney(bestSingle.amount), entries: [bestSingle] };
  }
  return { amount: 0, entries: [] };
}

// Reparte un monto entre varias líneas de forma proporcional y exacta (centavos).
function distribute(amount, weights) {
  const total = roundMoney(amount);
  const entries = weights.filter((w) => Number(w.weight) > 0);
  const result = new Map();
  if (total <= 0 || entries.length === 0) return result;
  const weightSum = entries.reduce((sum, w) => sum + Number(w.weight), 0);
  if (weightSum <= 0) return result;

  let assigned = 0;
  entries.forEach((entry, index) => {
    const share = index === entries.length - 1
      ? roundMoney(total - assigned)
      : roundMoney((total * Number(entry.weight)) / weightSum);
    assigned = roundMoney(assigned + share);
    result.set(entry.key, share);
  });
  return result;
}

/**
 * Calcula promociones para un carrito.
 * items: [{ key, productId, name, category, unitPrice, quantity }]
 * Devuelve ahorro por línea, total y detalle de promociones aplicadas.
 */
export function computeCartPromotions({ items = [], promotions = [], now = new Date() } = {}) {
  const lines = items.map((item) => ({
    key: item.key,
    productId: String(item.productId || ''),
    category: String(item.category || ''),
    subcategory: String(item.subcategory || ''),
    unitPrice: Number(item.unitPrice || 0),
    quantity: Number(item.quantity || 0),
    gross: roundMoney(Number(item.unitPrice || 0) * Number(item.quantity || 0)),
  })).filter((line) => line.quantity > 0 && line.gross > 0);

  const empty = {
    grossTotal: 0,
    discountTotal: 0,
    total: 0,
    lineDiscounts: {},
    lines: [],
    applied: [],
  };
  if (lines.length === 0) return empty;

  const grossTotal = roundMoney(lines.reduce((sum, line) => sum + line.gross, 0));
  const active = (promotions || []).filter((promo) => isPromotionWithinSchedule(promo, now));

  const comboPromos = active
    .filter((p) => p.type === 'combo' && Array.isArray(p.components) && p.components.length > 0)
    .sort((a, b) => (Number(b.priority || 0) - Number(a.priority || 0)));
  const linePromos = active.filter((p) => ['percent', 'amount', 'bxgy'].includes(p.type) && ['product', 'category'].includes(p.scope));
  const salePromos = active.filter((p) => ['percent', 'amount'].includes(p.type) && p.scope === 'sale');

  const applied = [];
  const lineDiscounts = new Map();
  const inCombo = new Set();

  const qtyByProduct = new Map();
  const priceByProduct = new Map();
  lines.forEach((line) => {
    qtyByProduct.set(line.productId, (qtyByProduct.get(line.productId) || 0) + line.quantity);
    if (!priceByProduct.has(line.productId)) priceByProduct.set(line.productId, line.unitPrice);
  });

  // 1) Combos: se aplican primero y consumen unidades de sus componentes.
  let comboTotal = 0;
  comboPromos.forEach((promo) => {
    if (Number(promo.minSubtotal || 0) > 0 && grossTotal < Number(promo.minSubtotal)) return;
    const comboPrice = Number(promo.comboPrice);
    if (!Number.isFinite(comboPrice) || comboPrice < 0) return;

    let sets = Infinity;
    let componentValue = 0;
    promo.components.forEach((component) => {
      const pid = String(component.productId || '');
      const qty = Math.max(1, Math.floor(Number(component.qty || 1)));
      const available = qtyByProduct.get(pid) || 0;
      sets = Math.min(sets, Math.floor(available / qty));
      componentValue += (priceByProduct.get(pid) || 0) * qty;
    });
    if (!Number.isFinite(sets) || sets <= 0) return;

    const perSet = roundMoney(componentValue - comboPrice);
    if (perSet <= 0) return;
    const amount = roundMoney(perSet * sets);
    comboTotal = roundMoney(comboTotal + amount);
    promo.components.forEach((component) => {
      const pid = String(component.productId || '');
      const qty = Math.max(1, Math.floor(Number(component.qty || 1)));
      qtyByProduct.set(pid, (qtyByProduct.get(pid) || 0) - (sets * qty));
      inCombo.add(pid);
    });
    applied.push({
      id: promo.id,
      name: promo.name || 'Combo',
      type: 'combo',
      amount,
      detail: sets > 1 ? `${sets} combos` : 'Combo',
    });
  });

  // 2) Descuentos por producto o categoría.
  lines.forEach((line) => {
    if (inCombo.has(line.productId)) return;
    const candidates = [];
    linePromos.forEach((promo) => {
      if (!matchesLine(promo, line)) return;
      const amount = lineCandidatesFor(promo, line);
      if (amount <= 0) return;
      candidates.push({
        id: promo.id,
        name: promo.name || 'Descuento',
        type: promo.type,
        amount,
        stackable: !!promo.stackable,
        priority: Number(promo.priority || 0),
      });
    });
    const picked = pickBest(candidates);
    if (picked.amount <= 0) return;
    lineDiscounts.set(line.key, picked.amount);
    picked.entries.forEach((entry) => {
      applied.push({ id: entry.id, name: entry.name, type: entry.type, amount: entry.amount, detail: 'Producto' });
    });
  });

  // 3) Descuentos sobre toda la venta (se calculan sobre lo que queda).
  const lineDiscountTotal = roundMoney(Array.from(lineDiscounts.values()).reduce((sum, v) => sum + v, 0));
  const baseForSale = Math.max(0, roundMoney(grossTotal - comboTotal - lineDiscountTotal));
  const saleCandidates = [];
  if (baseForSale > 0) {
    salePromos.forEach((promo) => {
      if (Number(promo.minSubtotal || 0) > 0 && grossTotal < Number(promo.minSubtotal)) return;
      const minQty = Number(promo.minQty || 0);
      const totalQty = lines.reduce((sum, line) => sum + line.quantity, 0);
      if (minQty > 0 && totalQty < minQty) return;
      let amount = 0;
      if (promo.type === 'percent') {
        amount = roundMoney(baseForSale * (Number(promo.value || 0) / 100));
      } else if (promo.type === 'amount') {
        amount = Number(promo.value || 0);
      }
      amount = Math.min(baseForSale, Math.max(0, amount));
      if (amount <= 0) return;
      saleCandidates.push({
        id: promo.id,
        name: promo.name || 'Descuento',
        type: promo.type,
        amount,
        stackable: !!promo.stackable,
        priority: Number(promo.priority || 0),
      });
    });
  }
  const pickedSale = pickBest(saleCandidates);
  const saleDiscount = pickedSale.amount;
  pickedSale.entries.forEach((entry) => {
    applied.push({ id: entry.id, name: entry.name, type: entry.type, amount: entry.amount, detail: 'Venta' });
  });

  // 4) Distribución del ahorro para dejar precios netos por línea.
  const weights = lines.map((line) => ({ key: line.key, weight: line.gross }));
  const comboShare = distribute(comboTotal, weights);
  const saleShare = distribute(saleDiscount, weights);
  const resultLines = lines.map((line) => {
    const own = lineDiscounts.get(line.key) || 0;
    const share = (comboShare.get(line.key) || 0) + (saleShare.get(line.key) || 0);
    const discount = roundMoney(Math.min(line.gross, own + share));
    const netSubtotalRaw = roundMoney(line.gross - discount);
    const netUnitPrice = line.quantity > 0
      ? roundUnit(netSubtotalRaw / line.quantity)
      : line.unitPrice;
    return {
      key: line.key,
      gross: line.gross,
      discount: roundMoney(line.gross - netSubtotalRaw),
      netUnitPrice,
      netSubtotal: netSubtotalRaw,
    };
  });

  const lineDiscountsOut = {};
  let total = 0;
  resultLines.forEach((line) => {
    lineDiscountsOut[line.key] = line.discount;
    total = roundMoney(total + line.netSubtotal);
  });

  return {
    grossTotal,
    discountTotal: roundMoney(grossTotal - total),
    total,
    lineDiscounts: lineDiscountsOut,
    lines: resultLines,
    applied: applied.filter((entry) => entry.amount > 0),
  };
}

export function promotionSummary(promo) {
  if (!promo) return '';
  if (promo.type === 'percent') return `${Number(promo.value || 0)}%`;
  if (promo.type === 'amount') return `Bs ${Number(promo.value || 0).toFixed(2)}`;
  if (promo.type === 'bxgy') return `${Number(promo.buyQty || 0)}x${Number(promo.payQty || 0)}`;
  if (promo.type === 'combo') return `Combo Bs ${Number(promo.comboPrice || 0).toFixed(2)}`;
  return '';
}
