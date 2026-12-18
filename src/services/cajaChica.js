import { db, generateUUID } from './localDb';
import { buildOutboxOp, refreshOutboxState } from './syncEngine';

export const CAJA_CHICA_TYPES = [
  { value: 'varios', label: 'Gasto vario' },
  { value: 'proforma', label: 'Compra de proforma' },
];

export const CAJA_CHICA_ABONO_TYPE = 'abono';

function roundMoney(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function toDate(value) {
  if (!value) return null;
  const d = typeof value?.toDate === 'function' ? value.toDate() : new Date(value);
  return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
}

export function isCajaChicaAbono(item) {
  return item?.type === CAJA_CHICA_ABONO_TYPE;
}

export function isCajaChicaExpense(item) {
  return !isCajaChicaAbono(item);
}

/**
 * Saldo cronológico real de Caja Chica.
 * Cuando un gasto supera el fondo disponible en caja chica, el excedente
 * se cubre desde las ventas en efectivo de ese turno, por lo que el fondo
 * nunca queda en negativo.
 */
export function calculateCajaChicaBalance(items = []) {
  const sorted = [...(Array.isArray(items) ? items : [])]
    .filter((item) => Number(item?.amount || 0) > 0)
    .sort((a, b) => (toDate(a?.createdAt ?? a?.created_at)?.getTime() || 0) - (toDate(b?.createdAt ?? b?.created_at)?.getTime() || 0));

  let balance = 0;
  let totalAbonos = 0;
  let totalExpenses = 0;

  for (const item of sorted) {
    const amount = Number(item.amount || 0);
    if (isCajaChicaAbono(item)) {
      balance = roundMoney(balance + amount);
      totalAbonos = roundMoney(totalAbonos + amount);
    } else {
      balance = roundMoney(Math.max(0, balance - amount));
      totalExpenses = roundMoney(totalExpenses + amount);
    }
  }

  return {
    balance,
    totalAbonos,
    totalExpenses,
  };
}

/**
 * Calcula para un turno [periodStart, periodEnd]:
 * - openingBalance: saldo que traía Caja Chica antes de abrir el turno
 * - turnAbonos: abonos cargados durante el turno
 * - availableFunds: openingBalance + turnAbonos (fondo disponible para cubrir gastos del turno)
 * - turnExpenses: gastos registrados durante el turno
 * - excessFromSales: max(0, turnExpenses - availableFunds), monto que debe descontarse del efectivo de ventas
 * - closingBalance: max(0, availableFunds - turnExpenses), saldo restante en Caja Chica
 */
export function calculateTurnCajaChicaSummary({ cajaChica = [], periodStart, periodEnd = new Date() }) {
  const start = toDate(periodStart);
  const end = toDate(periodEnd) || new Date();
  if (!start) {
    return {
      openingBalance: 0,
      turnAbonos: 0,
      availableFunds: 0,
      turnExpenses: 0,
      excessFromSales: 0,
      closingBalance: 0,
    };
  }

  const sorted = [...(Array.isArray(cajaChica) ? cajaChica : [])]
    .filter((item) => Number(item?.amount || 0) > 0)
    .sort((a, b) => (toDate(a?.createdAt ?? a?.created_at)?.getTime() || 0) - (toDate(b?.createdAt ?? b?.created_at)?.getTime() || 0));

  let openingBalance = 0;
  let turnAbonos = 0;
  let turnExpenses = 0;

  for (const item of sorted) {
    const d = toDate(item?.createdAt ?? item?.created_at);
    if (!d || d > end) continue;
    const amount = Number(item.amount || 0);
    if (d < start) {
      if (isCajaChicaAbono(item)) {
        openingBalance = roundMoney(openingBalance + amount);
      } else {
        openingBalance = roundMoney(Math.max(0, openingBalance - amount));
      }
    } else if (isCajaChicaAbono(item)) {
      turnAbonos = roundMoney(turnAbonos + amount);
    } else {
      turnExpenses = roundMoney(turnExpenses + amount);
    }
  }

  const availableFunds = roundMoney(openingBalance + turnAbonos);
  const excessFromSales = roundMoney(Math.max(0, turnExpenses - availableFunds));
  const closingBalance = roundMoney(Math.max(0, availableFunds - turnExpenses));

  return {
    openingBalance,
    turnAbonos,
    availableFunds,
    turnExpenses,
    excessFromSales,
    closingBalance,
  };
}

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
  const isAbono = data.type === CAJA_CHICA_ABONO_TYPE;
  const concept = String(data.concept || data.description || (isAbono ? 'Abono a caja chica' : '')).trim();
  const amount = Number(data.amount || 0);
  if (!concept) throw new Error(isAbono ? 'Escribe el detalle del abono.' : 'Escribí el concepto del gasto de caja chica.');
  if (!(amount > 0)) throw new Error('El monto debe ser mayor a 0.');

  const row = {
    id,
    business_id: businessId,
    concept,
    amount,
    type: isAbono ? CAJA_CHICA_ABONO_TYPE : (data.type === 'proforma' ? 'proforma' : 'varios'),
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
