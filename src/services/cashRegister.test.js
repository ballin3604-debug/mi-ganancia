import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, generateUUID } from './localDb';
import {
  calculateCashMovements,
  closeCashSessionWithoutArqueo,
  createCashArqueo,
  ensureMobileCashierSession,
  getArqueoSalesBreakdown,
  getCashArqueos,
  getSalePaymentBreakdown,
  openCashSession,
} from './cashRegister';
import { getPendingOperations } from './syncEngine';

vi.mock('./supabaseClient', () => ({
  supabase: null,
  isSupabaseConfigured: false,
  supabaseConfigError: '',
  assertSupabase: () => { throw new Error('Supabase no configurado en pruebas'); },
}));

describe('cash register arqueos', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('calcula el esperado solo con ventas en efectivo y QR de la sucursal sin restar egresos', () => {
    const branchId = generateUUID();
    const otherBranchId = generateUUID();
    const periodStart = new Date('2026-11-01T10:00:00.000Z');
    const periodEnd = new Date('2026-11-01T12:00:00.000Z');
    const sales = [
      { branch_id: branchId, created_at: '2026-11-01T10:30:00.000Z', payment_method: 'cash', total: 100 },
      { branch_id: branchId, created_at: '2026-11-01T10:45:00.000Z', payment_method: 'qr', total: 60 },
      { branch_id: branchId, created_at: '2026-11-01T11:00:00.000Z', payment_method: 'mixto', total: 50, monto_efectivo: 20, monto_qr: 30 },
      { branch_id: branchId, created_at: '2026-11-01T11:10:00.000Z', payment_method: 'cash', total: 40, status: 'cancelled' },
      { branch_id: otherBranchId, created_at: '2026-11-01T11:15:00.000Z', payment_method: 'cash', total: 500 },
      { branch_id: branchId, created_at: '2026-11-01T09:59:00.000Z', payment_method: 'cash', total: 900 },
    ];
    const expenses = [
      { branch_id: branchId, created_at: '2026-11-01T11:30:00.000Z', payment_method: 'efectivo', amount: 15 },
      { branch_id: branchId, created_at: '2026-11-01T11:35:00.000Z', payment_method: 'qr', amount: 70 },
      { branch_id: otherBranchId, created_at: '2026-11-01T11:40:00.000Z', payment_method: 'efectivo', amount: 20 },
    ];

    expect(calculateCashMovements({
      sales, expenses, branchId, periodStart, periodEnd, openingCash: 0,
    })).toEqual({ cashSales: 120, qrSales: 90, cashExpenses: 0, expectedCash: 120 });
  });

  it('incluye ventas antiguas sin sede en la sucursal principal sin restar egresos', () => {
    const branchId = generateUUID();
    const periodStart = new Date('2026-11-01T10:00:00.000Z');
    const periodEnd = new Date('2026-11-01T12:00:00.000Z');
    const result = calculateCashMovements({
      branchId,
      isMainBranch: true,
      periodStart,
      periodEnd,
      openingCash: 0,
      sales: [{ created_at: '2026-11-01T11:00:00.000Z', payment_method: 'cash', total: 30 }],
      expenses: [{ created_at: '2026-11-01T11:15:00.000Z', payment_method: 'efectivo', amount: 5 }],
    });
    expect(result.expectedCash).toBe(30);
  });

  it('guarda el arqueo localmente y encola su sincronización offline', async () => {
    const businessId = generateUUID();
    const userId = generateUUID();
    const branchId = generateUUID();
    const arqueo = await createCashArqueo(businessId, userId, 'Cajera Test', {
      branchId,
      periodStart: '2026-11-01T10:00:00.000Z',
      openingCash: 20,
      cashSales: 30,
      qrSales: 5,
      cashExpenses: 5,
      expectedCash: 45,
      countedCash: 45,
      denominations: { 20: 2, 5: 1 },
      notes: '',
    });

    expect(arqueo.difference).toBe(0);
    expect((await db.cash_arqueos.get(arqueo.id)).sync_status).toBe('local');
    const operations = await getPendingOperations(businessId, 'pending');
    expect(operations).toHaveLength(1);
    expect(operations[0].operation_type).toBe('ADD_CASH_ARQUEO');
    expect(operations[0].payload.closed_by).toBe(userId);
  });

  it('abre una caja para un cajero y evita dos cajas abiertas en la misma sucursal', async () => {
    const businessId = generateUUID();
    const ownerId = generateUUID();
    const branchId = generateUUID();
    const cashierId = generateUUID();
    const session = await openCashSession(businessId, ownerId, 'Dueño Test', {
      branchId,
      cashierId,
      cashierName: 'Cajera Test',
      openingCash: 75,
    });

    expect(session.status).toBe('open');
    expect(session.opening_cash).toBe(75);
    expect(session.cashier_id).toBe(cashierId);
    expect((await db.cash_sessions.get(session.id)).sync_status).toBe('local');
    await expect(openCashSession(businessId, ownerId, 'Dueño Test', {
      branchId,
      cashierId: generateUUID(),
      cashierName: 'Otro Cajero',
      openingCash: 20,
    })).rejects.toThrow('Ya hay una caja abierta');
  });

  it('solo abre la caja dentro del turno asignado al cajero', async () => {
    const businessId = generateUUID();
    const ownerId = generateUUID();
    const branchId = generateUUID();
    const cashierId = generateUUID();
    const shift = { label: 'Mañana', start: '08:00', end: '14:00', days: [1] };

    await expect(openCashSession(businessId, ownerId, 'Dueño Test', {
      branchId,
      cashierId,
      cashierName: 'Mayorly',
      openingCash: 50,
      shift,
      now: new Date(2026, 10, 9, 15, 0),
    })).rejects.toThrow('fuera de su turno');

    const session = await openCashSession(businessId, ownerId, 'Dueño Test', {
      branchId,
      cashierId,
      cashierName: 'Mayorly',
      openingCash: 50,
      shift,
      now: new Date(2026, 10, 9, 10, 0),
    });

    expect(session.shift_label).toBe('Mañana');
    expect(session.shift_start).toBe('08:00');
    expect(session.shift_end).toBe('14:00');
  });

  it('no permite abrir la caja si el cajero tiene un turno incompleto', async () => {
    await expect(openCashSession(generateUUID(), generateUUID(), 'Dueño Test', {
      branchId: generateUUID(),
      cashierId: generateUUID(),
      cashierName: 'Mayorly',
      openingCash: 10,
      shift: { start: '08:00', end: '', days: [1] },
    })).rejects.toThrow('turno válido');
  });

  it('cierra la sesión asignada junto con el arqueo', async () => {
    const businessId = generateUUID();
    const ownerId = generateUUID();
    const branchId = generateUUID();
    const cashierId = generateUUID();
    const session = await openCashSession(businessId, ownerId, 'Dueño Test', {
      branchId,
      cashierId,
      cashierName: 'Cajera Test',
      openingCash: 20,
    });

    const arqueo = await createCashArqueo(businessId, ownerId, 'Dueño Test', {
      branchId,
      cashSessionId: session.id,
      periodStart: session.opened_at,
      openingCash: 20,
      cashSales: 30,
      qrSales: 0,
      cashExpenses: 5,
      expectedCash: 45,
      countedCash: 45,
      notes: '',
    });

    const closedSession = await db.cash_sessions.get(session.id);
    expect(closedSession.status).toBe('closed');
    expect(closedSession.check_out_at).toBe(arqueo.closed_at);
    expect(closedSession.closed_arqueo_id).toBe(arqueo.id);
    expect(arqueo.cashier_id).toBe(cashierId);
    expect(arqueo.cashier_name).toBe('Cajera Test');
    const operations = await getPendingOperations(businessId, 'pending');
    expect(operations.map((operation) => operation.operation_type)).toEqual([
      'OPEN_CASH_SESSION',
      'ADD_CASH_ARQUEO',
      'CLOSE_CASH_SESSION',
    ]);
  });

  it('registra entrada automática del cajero móvil dentro de su horario, reanuda y no reabre tras cierre en el mismo turno', async () => {
    const businessId = generateUUID();
    const branchId = generateUUID();
    const cashierId = generateUUID();
    const shift = { label: 'Mañana', start: '08:00', end: '14:00', days: [1, 2] };

    const outside = await ensureMobileCashierSession({
      businessId,
      branchId,
      cashierId,
      cashierName: 'María Móvil',
      memberShift: shift,
      now: new Date(2026, 10, 9, 15, 0),
    });
    expect(outside.status).toBe('outside_shift');
    expect(outside.session).toBeNull();

    const checkInTime = new Date(2026, 10, 9, 8, 5);
    const opened = await ensureMobileCashierSession({
      businessId,
      branchId,
      cashierId,
      cashierName: 'María Móvil',
      memberShift: shift,
      openingCash: 100,
      now: checkInTime,
    });
    expect(opened.status).toBe('opened');
    expect(opened.created).toBe(true);
    expect(opened.session.cashier_id).toBe(cashierId);
    expect(opened.session.local_cashier_id).toBeNull();
    expect(opened.session.check_in_at).toBe(checkInTime.toISOString());
    expect(opened.session.opening_cash).toBe(100);

    const resumed = await ensureMobileCashierSession({
      businessId,
      branchId,
      cashierId,
      cashierName: 'María Móvil',
      memberShift: shift,
      now: new Date(2026, 10, 9, 10, 0),
    });
    expect(resumed.status).toBe('active');
    expect(resumed.created).toBe(false);
    expect(resumed.session.id).toBe(opened.session.id);

    await createCashArqueo(businessId, cashierId, 'María Móvil', {
      branchId,
      cashSessionId: opened.session.id,
      periodStart: opened.session.opened_at,
      openingCash: 100,
      cashSales: 50,
      qrSales: 0,
      cashExpenses: 0,
      expectedCash: 150,
      countedCash: 150,
      notes: '',
    });

    const closed = await db.cash_sessions.get(opened.session.id);
    expect(closed.status).toBe('closed');
    expect(closed.check_in_at).toBe(checkInTime.toISOString());
    expect(closed.check_out_at).toBeTruthy();

    const sameShiftAfterClose = await ensureMobileCashierSession({
      businessId,
      branchId,
      cashierId,
      cashierName: 'María Móvil',
      memberShift: shift,
      now: new Date(2026, 10, 9, 13, 30),
    });
    expect(sameShiftAfterClose.status).toBe('completed_shift');
    expect(sameShiftAfterClose.created).toBe(false);

    const nextDay = await ensureMobileCashierSession({
      businessId,
      branchId,
      cashierId,
      cashierName: 'María Móvil',
      memberShift: shift,
      now: new Date(2026, 10, 10, 8, 2),
    });
    expect(nextDay.status).toBe('opened');
    expect(nextDay.created).toBe(true);
    expect(nextDay.session.id).not.toBe(opened.session.id);
  });

  it('impide abrir sesión móvil si otro cajero ya tiene la caja abierta en la sucursal', async () => {
    const businessId = generateUUID();
    const ownerId = generateUUID();
    const branchId = generateUUID();
    const localCashierId = generateUUID();
    const mobileCashierId = generateUUID();
    const shift = { label: 'Mañana', start: '08:00', end: '14:00', days: [1] };

    await openCashSession(businessId, ownerId, 'Dueño', {
      branchId,
      localCashierId,
      cashierName: 'Carlos PC',
      openingCash: 200,
      now: new Date(2026, 10, 9, 8, 0),
    });

    const result = await ensureMobileCashierSession({
      businessId,
      branchId,
      cashierId: mobileCashierId,
      cashierName: 'María Móvil',
      memberShift: shift,
      now: new Date(2026, 10, 9, 9, 0),
    });
    expect(result.status).toBe('conflict');
    expect(result.session.cashier_name).toBe('Carlos PC');
  });

  it('exige observación cuando hay diferencia', async () => {
    await expect(createCashArqueo(generateUUID(), generateUUID(), 'Dueño', {
      branchId: generateUUID(),
      periodStart: '2026-11-01T10:00:00.000Z',
      openingCash: 0,
      expectedCash: 100,
      countedCash: 90,
      cashSales: 100,
      qrSales: 0,
      cashExpenses: 0,
      notes: '',
    })).rejects.toThrow('Explica la diferencia');
  });

  it('desglosa ventas por ticket con montos exactos de efectivo y QR del turno', () => {
    const branchId = generateUUID();
    const otherBranchId = generateUUID();
    const periodStart = new Date('2026-11-01T10:00:00.000Z');
    const periodEnd = new Date('2026-11-01T12:00:00.000Z');
    const sales = [
      { id: 's-1', branch_id: branchId, created_at: '2026-11-01T10:30:00.000Z', payment_method: 'cash', total: 100, seller_name: 'Ana' },
      { id: 's-2', branch_id: branchId, created_at: '2026-11-01T10:45:00.000Z', payment_method: 'qr', total: 60, seller_name: 'Ana' },
      { id: 's-3', branch_id: branchId, created_at: '2026-11-01T11:00:00.000Z', payment_method: 'mixto', total: 50, monto_efectivo: 17.5, monto_qr: 32.5, seller_name: 'Ana' },
      { id: 's-4', branch_id: branchId, created_at: '2026-11-01T11:10:00.000Z', payment_method: 'cash', total: 40, status: 'cancelled' },
      { id: 's-5', branch_id: otherBranchId, created_at: '2026-11-01T11:15:00.000Z', payment_method: 'cash', total: 500 },
      { id: 's-6', branch_id: branchId, created_at: '2026-11-01T09:59:00.000Z', payment_method: 'qr', total: 900 },
    ];

    expect(getSalePaymentBreakdown(sales[2])).toEqual({
      method: 'mixto',
      cashAmount: 17.5,
      qrAmount: 32.5,
      total: 50,
    });

    const result = getArqueoSalesBreakdown({
      sales,
      saleItemsBySaleId: {
        's-3': [{ id: 'i-1', productName: 'Pollo', quantity: 2, price: 25, subtotal: 50 }],
      },
      saleNumberById: { 's-1': 1, 's-2': 2, 's-3': 3 },
      branchId,
      periodStart,
      periodEnd,
    });

    expect(result.rows.map((row) => row.ticketLabel)).toEqual(['#0003', '#0002', '#0001']);
    expect(result.rows[0]).toMatchObject({
      id: 's-3',
      method: 'mixto',
      cashAmount: 17.5,
      qrAmount: 32.5,
      total: 50,
    });
    expect(result.rows[0].items).toHaveLength(1);
    expect(result.totalCash).toBe(117.5);
    expect(result.totalQr).toBe(92.5);
    expect(result.totalAmount).toBe(210);
    expect(result.counts).toEqual({ all: 3, cash: 2, qr: 2, mixto: 1, other: 0 });
  });

  it('rechaza crear un arqueo sin ventas en el turno y permite cerrar la sesión sin arqueo', async () => {
    const businessId = generateUUID();
    const userId = generateUUID();
    const branchId = generateUUID();
    const cashierId = generateUUID();

    await expect(createCashArqueo(businessId, userId, 'Dueño', {
      branchId,
      periodStart: '2026-12-15T00:00:00.000Z',
      openingCash: 0,
      cashSales: 0,
      qrSales: 0,
      expectedCash: 0,
      countedCash: 0,
      salesCount: 0,
    })).rejects.toThrow('debe haber al menos una venta');

    const session = await openCashSession(businessId, userId, 'Dueño', {
      branchId,
      cashierId,
      cashierName: 'Cajera Sin Ventas',
      openingCash: 0,
    });

    const closed = await closeCashSessionWithoutArqueo(businessId, userId, 'Dueño', session.id);
    expect(closed.closedWithoutArqueo).toBe(true);
    const updatedSession = await db.cash_sessions.get(session.id);
    expect(updatedSession.status).toBe('closed');
    expect(updatedSession.closed_arqueo_id).toBeNull();
    expect(await db.cash_arqueos.where('business_id').equals(businessId).count()).toBe(0);
  });

  it('filtra arqueos 0/0 en getCashArqueos aunque existan en caché local', async () => {
    const businessId = generateUUID();
    const branchId = generateUUID();
    await db.cash_arqueos.bulkAdd([
      {
        id: generateUUID(),
        business_id: businessId,
        branch_id: branchId,
        closed_at: '2026-12-15T01:00:00.000Z',
        cash_sales: 0,
        qr_sales: 0,
        expected_cash: 0,
        counted_cash: 0,
      },
      {
        id: generateUUID(),
        business_id: businessId,
        branch_id: branchId,
        closed_at: '2026-12-15T02:00:00.000Z',
        cash_sales: 150,
        qr_sales: 50,
        expected_cash: 150,
        counted_cash: 150,
      },
    ]);

    const arqueos = await getCashArqueos(businessId);
    expect(arqueos).toHaveLength(1);
    expect(arqueos[0].expected_cash).toBe(150);
  });
});
