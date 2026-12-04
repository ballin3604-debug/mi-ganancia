import { db, generateUUID } from './localDb';
import { buildOutboxOp, refreshOutboxState } from './syncEngine';

export const CAJA_CHICA_TYPES = [
  { value: 'varios', label: 'Gasto vario' },
  { value: 'proforma', label: 'Compra de proforma' },
];

function mapCajaChica(row) {
  if (!row) return row;
  return {
    ...row,
    concept: row.concept || row.description || '',
    reference: row.reference || '',
    notes: row.notes || '',
    type: row.type || 'varios',
    createdBy: row.created_by || '',
    createdAt: row.created_at ? { toDate: () => new Date(row.created_at) } : null,
  };
}

const listeners = new Set();

async function getAll(businessId) {
  const rows = await db.caja_chica.where('business_id').equals(businessId).toArray();
  return rows.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).map(mapCajaChica);
}

function notify(businessId) {
  getAll(businessId).then((rows) => {
    listeners.forEach((cb) => cb(rows));
  }).catch(console.error);
}

export function subscribeCajaChica(businessId, callback) {
  getAll(businessId).then(callback).catch(console.error);
  listeners.add(callback);
  return () => { listeners.delete(callback); };
}

export async function getCajaChica(businessId) {
  return getAll(businessId);
}

export async function addCajaChica(businessId, data) {
  const id = generateUUID();
  const now = new Date().toISOString();
  const concept = String(data.concept || data.description || '').trim();
  const amount = Number(data.amount || 0);
  if (!concept) throw new Error('Escribí el concepto del gasto de caja chica.');
  if (!(amount > 0)) throw new Error('El monto debe ser mayor a 0.');

  const row = {
    id,
    business_id: businessId,
    concept,
    amount,
    type: data.type === 'proforma' ? 'proforma' : 'varios',
    reference: String(data.reference || '').trim(),
    notes: String(data.notes || '').trim(),
    created_by: data.createdBy || data.created_by || '',
    created_at: now,
  };

  const outboxOp = buildOutboxOp('ADD_CAJA_CHICA', row, businessId);
  await db.transaction('rw', db.caja_chica, db.pending_operations, async () => {
    await db.caja_chica.put(row);
    await db.pending_operations.add(outboxOp);
  });
  notify(businessId);
  await refreshOutboxState(businessId);
  return mapCajaChica(row);
}

export async function deleteCajaChica(id) {
  const existing = await db.caja_chica.get(id);
  if (!existing) return;
  const outboxOp = buildOutboxOp('DELETE_CAJA_CHICA', { id }, existing.business_id);
  await db.transaction('rw', db.caja_chica, db.pending_operations, async () => {
    await db.caja_chica.delete(id);
    await db.pending_operations.add(outboxOp);
  });
  notify(existing.business_id);
  await refreshOutboxState(existing.business_id);
}

export function forceCajaChicaRefresh(businessId) {
  notify(businessId);
}

if (typeof window !== 'undefined') {
  window.addEventListener('tuganancia-cache-synced', (e) => {
    if (e.detail && e.detail.businessId) {
      forceCajaChicaRefresh(e.detail.businessId);
    }
  });
}
