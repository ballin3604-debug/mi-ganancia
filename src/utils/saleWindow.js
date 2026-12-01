export const SALE_EDIT_WINDOW_MINUTES = 30;
export const SALE_EDIT_WINDOW_MS = SALE_EDIT_WINDOW_MINUTES * 60 * 1000;

export function getSaleCreatedDate(sale) {
  const raw = sale?.raw || sale;
  const value = raw?.createdAt ?? raw?.created_at ?? null;
  if (!value) return null;
  const date = typeof value?.toDate === 'function' ? value.toDate() : new Date(value);
  return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null;
}

export function isSaleModificationExpired(sale, now = Date.now()) {
  const created = getSaleCreatedDate(sale);
  if (!created) return true;
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  return (nowMs - created.getTime()) >= SALE_EDIT_WINDOW_MS;
}

export function canModifySaleByRole(sale, role, now = Date.now()) {
  if (role !== 'cashier') return true;
  return !isSaleModificationExpired(sale, now);
}

export function isSaleOwnedByActor(sale, { userId, sellerName, isLocalCashier } = {}) {
  if (!sale) return false;
  if (isLocalCashier) {
    const target = String(sellerName || '').trim().toLowerCase();
    if (!target) return false;
    const rawSeller = sale.seller_name ?? sale.sellerName ?? sale.raw?.seller_name ?? '';
    return String(rawSeller).trim().toLowerCase() === target;
  }
  if (!userId) return true;
  return (sale.createdBy ?? sale.created_by) === userId;
}
