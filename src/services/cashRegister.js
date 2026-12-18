import { db, generateUUID } from './localDb';
import { supabase, isSupabaseConfigured } from './supabaseClient';
import { buildOutboxOp, getLivePendingRecordIds, refreshOutboxState } from './syncEngine';
import { formatShiftMoment, getShiftStatus, isShiftConfigured, normalizeShift } from '../utils/shifts';
import { withTimeout } from '../utils/withTimeout';

export const CASH_DENOMINATIONS = [200, 100, 50, 20, 10, 5, 2, 1, 0.5];
export const DEFAULT_MOBILE_OPENING_CASH = 0;
export const FOOD_BAR_BUSINESS_ID = '8010be5d-fb51-4ff3-8d07-02374421e46c';

export function isFoodBarArqueoEnabled(businessId) {
  return businessId === FOOD_BAR_BUSINESS_ID;
}

const mobileCheckInLocks = new Map();

export function isSessionOwnedByActor(session, { userId, localCashierId, isLocalCashier } = {}) {
  if (!session) return false;
  if (isLocalCashier) {
    return !!localCashierId && session.local_cashier_id === localCashierId;
  }
  return !!userId && !session.local_cashier_id && session.cashier_id === userId;
}

export function getCashSessionAccessMode(session) {
  if (!session) return 'manual';
  if (session.local_cashier_id) return 'pc';
  if (session.cashier_id) return 'mobile';
  return 'manual';
}

export function formatSessionDuration(startValue, endValue = null) {
  const start = dateValue(startValue);
  if (!start) return '—';
  const end = endValue ? dateValue(endValue) : new Date();
  if (!end) return '—';
  const mins = Math.max(0, Math.round((end.getTime() - start.getTime()) / 60000));
  const hours = Math.floor(mins / 60);
  const rest = mins % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

function roundMoney(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function dateValue(value) {
  if (!value) return null;
  const date = value?.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function inPeriod(value, start, end) {
  const date = dateValue(value);
  return !!date && date >= start && date <= end;
}

function belongsToBranch(row, branchId, isMainBranch) {
  return row.branch_id === branchId || (isMainBranch && !row.branch_id);
}

export function getSalePaymentBreakdown(sale) {
  const total = roundMoney(sale?.total || 0);
  const rawMethod = String(sale?.payment_method || sale?.paymentMethod || '').toLowerCase();
  if (rawMethod === 'cash' || rawMethod === 'efectivo') {
    return { method: 'cash', cashAmount: total, qrAmount: 0, total };
  }
  if (rawMethod === 'qr') {
    return { method: 'qr', cashAmount: 0, qrAmount: total, total };
  }
  if (rawMethod === 'mixto') {
    const cashAmount = roundMoney(
      sale?.monto_efectivo ?? sale?.montoEfectivo ?? sale?.cash_amount ?? sale?.cashAmount ?? total
    );
    const qrAmount = roundMoney(
      sale?.monto_qr ?? sale?.montoQR ?? sale?.qr_amount ?? sale?.qrAmount ?? 0
    );
    return { method: 'mixto', cashAmount, qrAmount, total };
  }
  return { method: rawMethod || 'other', cashAmount: 0, qrAmount: 0, total };
}

export function getArqueoSalesBreakdown({
  sales = [],
  saleItemsBySaleId = {},
  saleNumberById = {},
  branchId,
  isMainBranch = false,
  periodStart,
  periodEnd = new Date(),
}) {
  const start = dateValue(periodStart);
  const end = dateValue(periodEnd) || new Date();
  if (!start || !branchId) {
    return {
      rows: [],
      totalCash: 0,
      totalQr: 0,
      totalAmount: 0,
      counts: { all: 0, cash: 0, qr: 0, mixto: 0, other: 0 },
    };
  }

  const rows = [];
  for (const sale of sales) {
    if (sale.status === 'cancelled' || sale.status === 'voided') continue;
    const createdAt = dateValue(sale.created_at || sale.createdAt);
    if (!belongsToBranch(sale, branchId, isMainBranch) || !createdAt || createdAt < start || createdAt > end) {
      continue;
    }
    const breakdown = getSalePaymentBreakdown(sale);
    const saleNumber = saleNumberById?.[sale.id] || null;
    const proformaNumber = sale.proforma_number || sale.proformaNumber || '';
    const ticketLabel = proformaNumber
      || (saleNumber
        ? `#${String(saleNumber).padStart(4, '0')}`
        : `#${String(sale.id || '').replace(/-/g, '').slice(-6).toUpperCase() || '----'}`);
    const items = Array.isArray(saleItemsBySaleId?.[sale.id]) ? saleItemsBySaleId[sale.id] : [];
    const itemCount = Number(
      sale.item_count ?? sale.itemCount ?? items.reduce((sum, item) => sum + Number(item.quantity || 0), 0)
    );
    rows.push({
      id: sale.id,
      sale,
      saleNumber,
      ticketLabel,
      createdAt,
      clientName: sale.client_name || sale.clientName || '',
      sellerName: sale.seller_name || sale.sellerName || '',
      method: breakdown.method,
      cashAmount: breakdown.cashAmount,
      qrAmount: breakdown.qrAmount,
      total: breakdown.total,
      items,
      itemCount,
    });
  }

  rows.sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));

  let totalCash = 0;
  let totalQr = 0;
  let totalAmount = 0;
  const counts = { all: rows.length, cash: 0, qr: 0, mixto: 0, other: 0 };

  for (const row of rows) {
    totalCash += row.cashAmount;
    totalQr += row.qrAmount;
    totalAmount += row.total;
    if (row.cashAmount > 0) counts.cash += 1;
    if (row.qrAmount > 0) counts.qr += 1;
    if (row.method === 'mixto' || (row.cashAmount > 0 && row.qrAmount > 0)) counts.mixto += 1;
    if (row.cashAmount === 0 && row.qrAmount === 0) counts.other += 1;
  }

  return {
    rows,
    totalCash: roundMoney(totalCash),
    totalQr: roundMoney(totalQr),
    totalAmount: roundMoney(totalAmount),
    counts,
  };
}

export function countSalesInPeriod({
  sales = [],
  branchId,
  isMainBranch = false,
  periodStart,
  periodEnd = new Date(),
}) {
  const start = dateValue(periodStart);
  const end = dateValue(periodEnd) || new Date();
  if (!start || !branchId) return 0;

  let count = 0;
  for (const sale of sales) {
    if (sale.status === 'cancelled' || sale.status === 'voided') continue;
    if (!belongsToBranch(sale, branchId, isMainBranch) || !inPeriod(sale.created_at || sale.createdAt, start, end)) continue;
    count += 1;
  }
  return count;
}

export function isValidCashArqueo(arqueo) {
  if (!arqueo) return false;
  const cashSales = roundMoney(arqueo.cash_sales ?? arqueo.cashSales ?? 0);
  const qrSales = roundMoney(arqueo.qr_sales ?? arqueo.qrSales ?? 0);
  const expectedCash = roundMoney(arqueo.expected_cash ?? arqueo.expectedCash ?? 0);
  const countedCash = roundMoney(arqueo.counted_cash ?? arqueo.countedCash ?? 0);
  return cashSales > 0 || qrSales > 0 || expectedCash > 0 || countedCash > 0;
}

export function calculateCashMovements({
  sales = [],
  branchId,
  isMainBranch = false,
  periodStart,
  periodEnd = new Date(),
  openingCash = 0,
}) {
  const start = dateValue(periodStart);
  const end = dateValue(periodEnd) || new Date();
  if (!start || !branchId) {
    return { cashSales: 0, qrSales: 0, cashExpenses: 0, expectedCash: roundMoney(openingCash) };
  }

  let cashSales = 0;
  let qrSales = 0;
  for (const sale of sales) {
    if (sale.status === 'cancelled' || sale.status === 'voided') continue;
    if (!belongsToBranch(sale, branchId, isMainBranch) || !inPeriod(sale.created_at || sale.createdAt, start, end)) continue;
    const { cashAmount, qrAmount } = getSalePaymentBreakdown(sale);
    cashSales += cashAmount;
    qrSales += qrAmount;
  }

  cashSales = roundMoney(cashSales);
  qrSales = roundMoney(qrSales);
  return {
    cashSales,
    qrSales,
    cashExpenses: 0,
    expectedCash: roundMoney(Number(openingCash || 0) + cashSales),
  };
}

const listeners = new Set();
const sessionListeners = new Set();

export async function getCashArqueos(businessId) {
  if (!businessId) return [];
  const rows = await db.cash_arqueos.where('business_id').equals(businessId).toArray();
  return rows
    .filter(isValidCashArqueo)
    .sort((a, b) => new Date(b.closed_at) - new Date(a.closed_at));
}

export function subscribeCashArqueos(businessId, callback) {
  getCashArqueos(businessId).then(callback).catch(console.error);
  const entry = { businessId, callback };
  listeners.add(entry);
  return () => listeners.delete(entry);
}

function notifyCashArqueos(businessId) {
  getCashArqueos(businessId).then((rows) => {
    listeners.forEach((entry) => {
      if (entry.businessId === businessId) entry.callback(rows);
    });
  }).catch(console.error);
}

export async function syncLatestCashSessions(businessId) {
  if (!businessId) return [];
  if (!isSupabaseConfigured || !supabase) return getCashSessions(businessId);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return getCashSessions(businessId);
  try {
    const { data, error } = await withTimeout(
      supabase
        .from('cash_sessions')
        .select('*')
        .eq('business_id', businessId)
        .order('opened_at', { ascending: false })
        .limit(200),
      4000,
      'cash sessions sync timeout',
    );
    if (error || !Array.isArray(data)) return getCashSessions(businessId);
    const livePendingIds = await getLivePendingRecordIds();
    await db.transaction('rw', db.cash_sessions, async () => {
      const serverById = new Map(data.map((row) => [row.id, row]));
      const localRows = await db.cash_sessions.where('business_id').equals(businessId).toArray();
      const staleOpenIds = localRows
        .filter((row) => row.status === 'open' && !livePendingIds.has(row.id) && !serverById.has(row.id))
        .map((row) => row.id);
      if (staleOpenIds.length > 0) {
        await db.cash_sessions.bulkDelete(staleOpenIds);
      }
      const toPut = data.filter((row) => !livePendingIds.has(row.id));
      if (toPut.length > 0) {
        await db.cash_sessions.bulkPut(toPut);
      }
    });
    notifyCashSessions(businessId);
  } catch {
    return getCashSessions(businessId);
  }
  return getCashSessions(businessId);
}

export async function getCashSessions(businessId, options = {}) {
  if (!businessId) return [];
  if (options?.fresh) {
    return syncLatestCashSessions(businessId);
  }
  const rows = await db.cash_sessions.where('business_id').equals(businessId).toArray();
  return rows.sort((a, b) => new Date(b.opened_at) - new Date(a.opened_at));
}

export function subscribeCashSessions(businessId, callback) {
  getCashSessions(businessId).then(callback).catch(console.error);
  const entry = { businessId, callback };
  sessionListeners.add(entry);
  return () => sessionListeners.delete(entry);
}

function notifyCashSessions(businessId) {
  getCashSessions(businessId).then((rows) => {
    sessionListeners.forEach((entry) => {
      if (entry.businessId === businessId) entry.callback(rows);
    });
  }).catch(console.error);
}

export async function openCashSession(businessId, userId, userName, data) {
  const localCashierId = data?.localCashierId || null;
  const cashierId = data?.cashierId || null;
  if (!businessId || !userId || !data?.branchId || (!cashierId && !localCashierId)) {
    throw new Error('Selecciona la sucursal y el cajero para abrir la caja.');
  }
  const openingCash = Number(data.openingCash ?? 0);
  if (!Number.isFinite(openingCash) || openingCash < 0) {
    throw new Error('El monto inicial debe ser un valor válido mayor o igual a cero.');
  }

  const baseNow = data.now instanceof Date ? data.now : new Date();
  const shift = data.shift ? normalizeShift(data.shift) : null;
  if (data.shift && !localCashierId) {
    if (!isShiftConfigured(shift)) {
      throw new Error('El cajero no tiene un turno válido asignado. Asigna su horario en Equipo.');
    }
    const shiftStatus = getShiftStatus(shift, baseNow);
    if (!shiftStatus.active) {
      const next = shiftStatus.nextStart
        ? ` Próximo turno: ${formatShiftMoment(shiftStatus.nextStart, baseNow)}.`
        : '';
      throw new Error(`${String(data.cashierName || 'El cajero')} está fuera de su turno (${shift.start} a ${shift.end}).${next}`);
    }
  }

  const openedAt = baseNow.toISOString();
  const resolvedUserName = userName || (cashierId && cashierId === userId ? data.cashierName : 'Dueño') || 'Dueño';
  const row = {
    id: generateUUID(),
    business_id: businessId,
    branch_id: data.branchId,
    cashier_id: cashierId,
    local_cashier_id: localCashierId,
    cashier_name: String(data.cashierName || 'Cajero').slice(0, 100),
    opening_cash: roundMoney(openingCash),
    status: 'open',
    opened_at: openedAt,
    check_in_at: data.checkInAt || openedAt,
    check_out_at: null,
    opened_by: userId,
    opened_by_name: String(resolvedUserName).slice(0, 100),
    shift_label: shift?.label || null,
    shift_start: shift?.start || null,
    shift_end: shift?.end || null,
    closed_at: null,
    closed_by: null,
    closed_by_name: '',
    closed_arqueo_id: null,
    created_at: openedAt,
    updated_at: openedAt,
    sync_status: 'local',
  };
  const { sync_status, ...payload } = row;
  const operation = buildOutboxOp('OPEN_CASH_SESSION', payload, businessId, {
    userId,
    branchId: data.branchId,
    origin: 'offline',
  });

  await db.transaction('rw', db.cash_sessions, db.pending_operations, async () => {
    const active = await db.cash_sessions
      .where('[business_id+branch_id+status]')
      .equals([businessId, data.branchId, 'open'])
      .first();
    if (active) throw new Error(`Ya hay una caja abierta para ${active.cashier_name || 'otro cajero'} en esta sucursal.`);
    await db.cash_sessions.add(row);
    await db.pending_operations.add(operation);
  });

  notifyCashSessions(businessId);
  try {
    await refreshOutboxState(businessId);
  } catch {
    return row;
  }
  return row;
}

export async function ensureMobileCashierSession({
  businessId,
  branchId,
  cashierId,
  cashierName,
  memberShift,
  openingCash = DEFAULT_MOBILE_OPENING_CASH,
  now = new Date(),
  allowReentry = false,
} = {}) {
  if (!businessId || !branchId || !cashierId) {
    return { status: 'missing_context', session: null };
  }
  const shift = memberShift ? normalizeShift(memberShift) : null;
  if (!shift || !isShiftConfigured(shift)) {
    return { status: 'no_shift', session: null };
  }
  const checkNow = now instanceof Date ? now : new Date(now);
  const shiftStatus = getShiftStatus(shift, checkNow);
  if (!shiftStatus.active) {
    return { status: 'outside_shift', session: null, shiftStatus };
  }

  const lockKey = `${businessId}:${branchId}:${cashierId}`;
  if (mobileCheckInLocks.has(lockKey)) {
    return mobileCheckInLocks.get(lockKey);
  }

  const task = (async () => {
    const sessions = await getCashSessions(businessId, { fresh: true });
    const openInBranch = sessions.find((s) => s.branch_id === branchId && s.status === 'open') || null;
    if (openInBranch) {
      if (!openInBranch.local_cashier_id && openInBranch.cashier_id === cashierId) {
        return { status: 'active', session: openInBranch, created: false, shiftStatus };
      }
      return { status: 'conflict', session: openInBranch, created: false, shiftStatus };
    }

    if (!allowReentry && shiftStatus.windowStart && shiftStatus.windowEnd) {
      const completedInShift = sessions.find((s) => {
        if (s.branch_id !== branchId || s.status !== 'closed') return false;
        if (s.local_cashier_id || s.cashier_id !== cashierId) return false;
        const checkIn = dateValue(s.check_in_at || s.opened_at);
        return !!checkIn && checkIn >= shiftStatus.windowStart && checkIn < shiftStatus.windowEnd;
      });
      if (completedInShift) {
        return { status: 'completed_shift', session: completedInShift, created: false, shiftStatus };
      }
    }

    try {
      const resolvedOpening = Number.isFinite(Number(openingCash)) && Number(openingCash) >= 0
        ? Number(openingCash)
        : DEFAULT_MOBILE_OPENING_CASH;
      const session = await openCashSession(businessId, cashierId, cashierName, {
        branchId,
        cashierId,
        cashierName: cashierName || 'Cajero',
        openingCash: resolvedOpening,
        shift,
        now: checkNow,
        checkInAt: checkNow.toISOString(),
      });
      return { status: 'opened', session, created: true, shiftStatus };
    } catch (err) {
      if (String(err?.message || '').includes('Ya hay una caja abierta')) {
        const latest = await getCashSessions(businessId);
        const currentOpen = latest.find((s) => s.branch_id === branchId && s.status === 'open') || null;
        if (currentOpen && !currentOpen.local_cashier_id && currentOpen.cashier_id === cashierId) {
          return { status: 'active', session: currentOpen, created: false, shiftStatus };
        }
        return { status: 'conflict', session: currentOpen, created: false, shiftStatus };
      }
      throw err;
    }
  })().finally(() => {
    mobileCheckInLocks.delete(lockKey);
  });

  mobileCheckInLocks.set(lockKey, task);
  return task;
}

export async function closeCashSessionWithoutArqueo(businessId, userId, userName, cashSessionId) {
  if (!businessId || !userId || !cashSessionId) {
    throw new Error('Falta el negocio, usuario o sesión de caja para cerrar el turno.');
  }
  const closedAt = new Date().toISOString();
  let closePayload = null;

  await db.transaction('rw', db.cash_sessions, db.pending_operations, async () => {
    const session = await db.cash_sessions.get(cashSessionId);
    if (!session || session.business_id !== businessId || session.status !== 'open') {
      throw new Error('La sesión de caja ya no está abierta. Actualiza la pantalla e inténtalo de nuevo.');
    }
    closePayload = {
      id: session.id,
      business_id: businessId,
      status: 'closed',
      closed_at: closedAt,
      check_out_at: closedAt,
      closed_by: userId || null,
      closed_by_name: String(userName || 'Usuario').slice(0, 100),
      closed_arqueo_id: null,
      updated_at: closedAt,
    };
    await db.cash_sessions.update(session.id, { ...closePayload, sync_status: 'local' });
    const closeSessionOperation = buildOutboxOp('CLOSE_CASH_SESSION', closePayload, businessId, {
      userId,
      branchId: session.branch_id,
      origin: 'offline',
    });
    await db.pending_operations.add(closeSessionOperation);
  });

  notifyCashSessions(businessId);
  try {
    await refreshOutboxState(businessId);
  } catch {
    // Offline: quedará en cola.
  }
  return {
    cash_session_id: cashSessionId,
    closed_at: closedAt,
    difference: 0,
    closedWithoutArqueo: true,
  };
}

export async function createCashArqueo(businessId, userId, userName, data) {
  if (!businessId || !userId || !data?.branchId) {
    throw new Error('Falta el negocio, usuario o sucursal para guardar el arqueo.');
  }
  const openingCash = Number(data.openingCash ?? 0);
  const countedCash = Number(data.countedCash);
  const expectedCash = Number(data.expectedCash);
  const cashSalesAmount = roundMoney(data.cashSales);
  const qrSalesAmount = roundMoney(data.qrSales);
  const salesCount = data.salesCount !== undefined && data.salesCount !== null
    ? Number(data.salesCount)
    : null;
  if (![openingCash, countedCash, expectedCash].every(Number.isFinite) || openingCash < 0 || countedCash < 0) {
    throw new Error('Revisa los montos del arqueo.');
  }
  if ((salesCount !== null && salesCount <= 0) || (salesCount === null && cashSalesAmount <= 0 && qrSalesAmount <= 0)) {
    throw new Error('Para registrar un arqueo válido debe haber al menos una venta en el turno.');
  }
  const difference = roundMoney(countedCash - expectedCash);
  const notes = String(data.notes || '').trim();
  const skipNotesValidation = Boolean(data.skipNotesValidation);
  if (!skipNotesValidation && Math.abs(difference) > 0.009 && notes.length < 3) {
    throw new Error('Explica la diferencia de caja en las observaciones antes de guardar.');
  }

  const salaryPayments = Array.isArray(data.salaryPayments)
    ? data.salaryPayments
      .map((item) => ({
        id: item?.id || null,
        name: String(item?.name || '').trim().slice(0, 80),
        amount: roundMoney(item?.amount || 0),
      }))
      .filter((item) => item.name && item.amount > 0)
    : [];
  const salaryTotal = roundMoney(
    data.salaryTotal !== undefined
      ? data.salaryTotal
      : salaryPayments.reduce((sum, item) => sum + item.amount, 0)
  );
  const pettyCashExpenses = roundMoney(data.pettyCashExpenses ?? 0);
  const pettyCashAvailable = roundMoney(data.pettyCashAvailable ?? 0);
  const pettyCashExcess = roundMoney(data.pettyCashExcess ?? 0);

  const closedAt = new Date().toISOString();
  const row = {
    id: generateUUID(),
    business_id: businessId,
    branch_id: data.branchId,
    cash_session_id: data.cashSessionId || null,
    cashier_id: data.cashierId || null,
    local_cashier_id: data.localCashierId || null,
    cashier_name: String(data.cashierName || '').slice(0, 100),
    period_start: new Date(data.periodStart).toISOString(),
    closed_at: closedAt,
    opening_cash: roundMoney(openingCash),
    cash_sales: roundMoney(data.cashSales),
    qr_sales: roundMoney(data.qrSales),
    cash_expenses: roundMoney(data.cashExpenses),
    expected_cash: roundMoney(expectedCash),
    counted_cash: roundMoney(countedCash),
    difference,
    denominations: data.denominations || {},
    salary_payments: salaryPayments,
    salary_total: salaryTotal,
    petty_cash_expenses: pettyCashExpenses,
    petty_cash_available: pettyCashAvailable,
    petty_cash_excess: pettyCashExcess,
    notes,
    shift_label: null,
    shift_start: null,
    shift_end: null,
    closed_by: userId,
    closed_by_name: String(userName || 'Usuario').slice(0, 100),
    created_at: closedAt,
    sync_status: 'local',
  };
  const { sync_status, ...payload } = row;
  const operation = buildOutboxOp('ADD_CASH_ARQUEO', payload, businessId, {
    userId,
    branchId: data.branchId,
    origin: 'offline',
  });

  let closeSessionOperation = null;
  await db.transaction('rw', db.cash_arqueos, db.cash_sessions, db.pending_operations, async () => {
    let session = null;
    if (data.cashSessionId) {
      session = await db.cash_sessions.get(data.cashSessionId);
      if (!session || session.business_id !== businessId || session.branch_id !== data.branchId || session.status !== 'open') {
        throw new Error('La sesión de caja ya no está abierta. Actualiza la pantalla e inténtalo de nuevo.');
      }
      row.cashier_id = session.cashier_id;
      row.local_cashier_id = session.local_cashier_id || row.local_cashier_id || null;
      row.cashier_name = session.cashier_name || '';
      row.period_start = new Date(session.opened_at).toISOString();
      row.shift_label = session.shift_label || null;
      row.shift_start = session.shift_start || null;
      row.shift_end = session.shift_end || null;
      payload.cashier_id = row.cashier_id;
      payload.local_cashier_id = row.local_cashier_id;
      payload.cashier_name = row.cashier_name;
      payload.period_start = row.period_start;
      payload.shift_label = row.shift_label;
      payload.shift_start = row.shift_start;
      payload.shift_end = row.shift_end;
    }
    await db.cash_arqueos.add(row);
    await db.pending_operations.add(operation);
    if (session) {
      const closePayload = {
        id: session.id,
        business_id: businessId,
        status: 'closed',
        closed_at: closedAt,
        check_out_at: closedAt,
        closed_by: userId || null,
        closed_by_name: String(userName || 'Usuario').slice(0, 100),
        closed_arqueo_id: row.id,
        updated_at: closedAt,
      };
      await db.cash_sessions.update(session.id, { ...closePayload, sync_status: 'local' });
      closeSessionOperation = buildOutboxOp('CLOSE_CASH_SESSION', closePayload, businessId, {
        userId,
        branchId: data.branchId,
        origin: 'offline',
      });
      closeSessionOperation.created_at = new Date(Math.max(Date.now(), new Date(operation.created_at).getTime() + 1)).toISOString();
      await db.pending_operations.add(closeSessionOperation);
    }
  });
  notifyCashArqueos(businessId);
  if (data.cashSessionId) notifyCashSessions(businessId);
  try {
    await refreshOutboxState(businessId);
  } catch {
    return row;
  }
  return row;
}

if (typeof window !== 'undefined') {
  window.addEventListener('tuganancia-cache-synced', (event) => {
    const businessId = event.detail?.businessId;
    if (businessId) {
      notifyCashArqueos(businessId);
      notifyCashSessions(businessId);
    }
  });
}
