import { describe, it, expect } from 'vitest';
import {
  SALE_EDIT_WINDOW_MINUTES,
  SALE_EDIT_WINDOW_MS,
  getSaleCreatedDate,
  isSaleModificationExpired,
  canModifySaleByRole,
  isSaleOwnedByActor,
} from './saleWindow';

describe('saleWindow', () => {
  it('usa una ventana de 30 minutos', () => {
    expect(SALE_EDIT_WINDOW_MINUTES).toBe(30);
    expect(SALE_EDIT_WINDOW_MS).toBe(30 * 60 * 1000);
  });

  it('extrae la fecha desde createdAt, created_at, toDate() o ticket.raw', () => {
    const iso = '2026-12-01T12:00:00.000Z';
    expect(getSaleCreatedDate({ created_at: iso })?.toISOString()).toBe(iso);
    expect(getSaleCreatedDate({ createdAt: { toDate: () => new Date(iso) } })?.toISOString()).toBe(iso);
    expect(getSaleCreatedDate({ raw: { createdAt: iso } })?.toISOString()).toBe(iso);
    expect(getSaleCreatedDate({})).toBeNull();
  });

  it('expira al cumplirse 30 minutos y permite antes de 30 minutos', () => {
    const now = new Date('2026-12-01T12:30:00.000Z').getTime();
    const sale29 = { created_at: '2026-12-01T12:00:01.000Z' };
    const sale30 = { created_at: '2026-12-01T12:00:00.000Z' };
    const sale45 = { created_at: '2026-12-01T11:45:00.000Z' };

    expect(isSaleModificationExpired(sale29, now)).toBe(false);
    expect(isSaleModificationExpired(sale30, now)).toBe(true);
    expect(isSaleModificationExpired(sale45, now)).toBe(true);
    expect(isSaleModificationExpired({}, now)).toBe(true);
  });

  it('bloquea solo a cajeros pasados 30 minutos y permite siempre al dueño', () => {
    const now = new Date('2026-12-01T13:00:00.000Z').getTime();
    const recentSale = { created_at: '2026-12-01T12:40:00.000Z' };
    const oldSale = { created_at: '2026-12-01T12:00:00.000Z' };

    expect(canModifySaleByRole(recentSale, 'cashier', now)).toBe(true);
    expect(canModifySaleByRole(oldSale, 'cashier', now)).toBe(false);
    expect(canModifySaleByRole(oldSale, 'owner', now)).toBe(true);
    expect(canModifySaleByRole(oldSale, null, now)).toBe(true);
  });

  it('filtra ventas propias por vendedor cuando es cajero local y por createdBy si es cuenta regular', () => {
    const saleCarlos = { createdBy: 'owner-1', seller_name: 'Carlos' };
    const saleMaria = { created_by: 'owner-1', sellerName: 'María' };

    expect(isSaleOwnedByActor(saleCarlos, { userId: 'owner-1', sellerName: 'Carlos', isLocalCashier: true })).toBe(true);
    expect(isSaleOwnedByActor(saleMaria, { userId: 'owner-1', sellerName: 'Carlos', isLocalCashier: true })).toBe(false);
    expect(isSaleOwnedByActor(saleMaria, { userId: 'owner-1', sellerName: 'maría', isLocalCashier: true })).toBe(true);
    expect(isSaleOwnedByActor(saleCarlos, { userId: 'cashier-2', sellerName: 'Carlos', isLocalCashier: false })).toBe(false);
    expect(isSaleOwnedByActor({ created_by: 'cashier-2', seller_name: 'Ana' }, { userId: 'cashier-2', sellerName: 'Ana', isLocalCashier: false })).toBe(true);
  });
});
