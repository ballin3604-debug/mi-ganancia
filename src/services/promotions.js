import { db, generateUUID } from './localDb';
import { buildOutboxOp, refreshOutboxState } from './syncEngine';

const promotionListeners = new Set();

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

export function mapPromotion(p) {
  if (!p) return p;
  return {
    ...p,
    targetIds: asArray(p.target_ids ?? p.targetIds).map((v) => String(v)),
    components: asArray(p.components)
      .map((c) => ({
        productId: String(c.productId || c.product_id || ''),
        qty: Math.max(1, Math.floor(Number(c.qty || c.quantity || 1))),
      }))
      .filter((c) => c.productId),
    value: Number(p.value || 0),
    minQty: Number(p.min_qty ?? p.minQty ?? 0),
    minSubtotal: Number(p.min_subtotal ?? p.minSubtotal ?? 0),
    buyQty: Number(p.buy_qty ?? p.buyQty ?? 0),
    payQty: Number(p.pay_qty ?? p.payQty ?? 0),
    comboPrice: p.combo_price === null || p.combo_price === undefined
      ? (p.comboPrice === null || p.comboPrice === undefined ? null : Number(p.comboPrice))
      : Number(p.combo_price),
    startsAt: p.starts_at ?? p.startsAt ?? null,
    endsAt: p.ends_at ?? p.endsAt ?? null,
    daysOfWeek: asArray(p.days_of_week ?? p.daysOfWeek).map((d) => Number(d)),
    startTime: p.start_time ?? p.startTime ?? '',
    endTime: p.end_time ?? p.endTime ?? '',
    active: p.active !== false,
    priority: Number(p.priority || 0),
    stackable: !!p.stackable,
    createdAt: p.created_at ?? p.createdAt ?? null,
    updatedAt: p.updated_at ?? p.updatedAt ?? null,
  };
}

export async function getPromotions(businessId) {
  const rows = await db.promotions.where('business_id').equals(businessId).toArray();
  return rows
    .map(mapPromotion)
    .sort((a, b) => (b.priority - a.priority) || a.name.localeCompare(b.name, 'es'));
}

export function notifyPromotionChanges(businessId) {
  getPromotions(businessId).then((rows) => {
    promotionListeners.forEach((callback) => callback(rows));
  }).catch(() => {});
}

export function subscribeToPromotions(businessId, callback) {
  getPromotions(businessId).then(callback).catch(() => {});
  promotionListeners.add(callback);
  return () => {
    promotionListeners.delete(callback);
  };
}

function normalizeRow(businessId, data, userId) {
  const type = ['percent', 'amount', 'combo', 'bxgy'].includes(data.type) ? data.type : 'percent';
  const scope = ['product', 'category', 'sale', 'combo'].includes(data.scope) ? data.scope : 'product';
  return {
    business_id: businessId,
    name: String(data.name || '').trim(),
    description: String(data.description || '').trim(),
    type,
    scope: type === 'combo' ? 'combo' : scope,
    target_ids: type === 'combo' ? [] : asArray(data.targetIds).map((v) => String(v)),
    value: Number(data.value || 0),
    min_qty: Math.max(0, Math.floor(Number(data.minQty || 0))),
    min_subtotal: Math.max(0, Number(data.minSubtotal || 0)),
    buy_qty: Math.max(0, Math.floor(Number(data.buyQty || 0))),
    pay_qty: Math.max(0, Math.floor(Number(data.payQty || 0))),
    components: type === 'combo'
      ? asArray(data.components)
        .map((c) => ({ productId: String(c.productId || ''), qty: Math.max(1, Math.floor(Number(c.qty || 1))) }))
        .filter((c) => c.productId)
      : [],
    combo_price: type === 'combo' && data.comboPrice !== '' && data.comboPrice !== null && data.comboPrice !== undefined
      ? Number(data.comboPrice)
      : null,
    starts_at: data.startsAt || null,
    ends_at: data.endsAt || null,
    days_of_week: asArray(data.daysOfWeek)
      .map((d) => Number(d))
      .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6),
    start_time: data.startTime || null,
    end_time: data.endTime || null,
    active: data.active !== false,
    priority: Number(data.priority || 0),
    stackable: !!data.stackable,
    created_by: userId || null,
  };
}

export async function addPromotion(businessId, userId, data) {
  const id = generateUUID();
  const now = new Date().toISOString();
  const localObj = {
    id,
    ...normalizeRow(businessId, data, userId),
    created_at: now,
    updated_at: now,
  };

  const outboxOp = buildOutboxOp('ADD_PROMOTION', localObj, businessId, { userId });
  await db.transaction('rw', db.promotions, db.pending_operations, async () => {
    await db.promotions.put(localObj);
    await db.pending_operations.add(outboxOp);
  });
  notifyPromotionChanges(businessId);
  await refreshOutboxState(businessId);
  return mapPromotion(localObj);
}

export async function updatePromotion(businessId, userId, id, data) {
  const existing = await db.promotions.get(id);
  if (!existing) throw new Error('La promoción ya no existe.');
  const now = new Date().toISOString();
  const updateData = {
    ...normalizeRow(businessId, { ...mapPromotion(existing), ...data }, userId),
    updated_at: now,
  };
  updateData.created_by = existing.created_by || userId || null;

  const outboxOp = buildOutboxOp('UPDATE_PROMOTION', { id, ...updateData }, businessId, { userId });
  await db.transaction('rw', db.promotions, db.pending_operations, async () => {
    await db.promotions.update(id, updateData);
    await db.pending_operations.add(outboxOp);
  });
  notifyPromotionChanges(businessId);
  await refreshOutboxState(businessId);
  return mapPromotion({ ...existing, ...updateData });
}

export async function deletePromotion(businessId, userId, id) {
  const existing = await db.promotions.get(id);
  if (!existing) return;
  const outboxOp = buildOutboxOp('DELETE_PROMOTION', { id }, businessId, { userId });
  await db.transaction('rw', db.promotions, db.pending_operations, async () => {
    await db.promotions.delete(id);
    await db.pending_operations.add(outboxOp);
  });
  notifyPromotionChanges(businessId);
  await refreshOutboxState(businessId);
}
