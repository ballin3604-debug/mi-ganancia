import { describe, it, expect, beforeEach } from 'vitest';
import {
  buildJoinLink,
  buildWhatsAppJoinUrl,
  capturePendingJoinCode,
  clearPendingJoinCode,
  evaluateMobileCashierAccess,
  getPendingJoinCode,
} from './mobileAccess';

describe('mobileAccess', () => {
  beforeEach(() => {
    clearPendingJoinCode();
    window.history.replaceState({}, '', '/');
  });

  it('permite siempre a dueños y cajeros locales de PC sin importar la política móvil', () => {
    expect(evaluateMobileCashierAccess({ role: 'owner', mobileAccessMode: 'disabled' })).toEqual({ allowed: true, reason: null });
    expect(evaluateMobileCashierAccess({ role: 'cashier', isLocalCashier: true, mobileAccessMode: 'disabled' })).toEqual({ allowed: true, reason: null });
    expect(evaluateMobileCashierAccess({ role: 'cashier', admin: true, mobileAccessMode: 'disabled' })).toEqual({ allowed: true, reason: null });
  });

  it('evalúa correctly las 3 políticas para cajeros por cuenta Google móvil', () => {
    const shift = { label: 'Tarde', start: '14:00', end: '22:00', days: [1, 2, 3, 4, 5] };

    expect(evaluateMobileCashierAccess({ role: 'cashier', mobileAccessMode: 'always' })).toEqual({ allowed: true, reason: null });
    expect(evaluateMobileCashierAccess({ role: 'cashier', mobileAccessMode: 'disabled' })).toEqual({ allowed: false, reason: 'disabled' });
    expect(evaluateMobileCashierAccess({ role: 'cashier', mobileAccessMode: 'shift_only', memberShift: null })).toEqual({ allowed: false, reason: 'no_shift' });
    expect(evaluateMobileCashierAccess({ role: 'cashier', mobileAccessMode: 'shift_only', memberShift: shift, isShiftActive: false })).toEqual({ allowed: false, reason: 'outside_shift' });
    expect(evaluateMobileCashierAccess({ role: 'cashier', mobileAccessMode: 'shift_only', memberShift: shift, isShiftActive: false, hasOpenSession: true })).toEqual({ allowed: true, reason: null, pendingClose: true });
    expect(evaluateMobileCashierAccess({ role: 'cashier', mobileAccessMode: 'shift_only', memberShift: shift, isShiftActive: true })).toEqual({ allowed: true, reason: null });
  });

  it('captura código ?join= de la URL y genera enlace directo y de WhatsApp', () => {
    window.history.replaceState({}, '', '/?join=ab3x9k');
    expect(capturePendingJoinCode()).toBe('AB3X9K');
    expect(getPendingJoinCode()).toBe('AB3X9K');
    expect(window.location.search).toBe('');

    const link = buildJoinLink('ab3x9k');
    expect(link).toContain('?join=AB3X9K');

    const wa = buildWhatsAppJoinUrl({ businessName: 'Mi Tienda', code: 'ab3x9k', role: 'cashier' });
    expect(wa).toContain('https://wa.me/?text=');
    expect(decodeURIComponent(wa)).toContain('Mi Tienda');
    expect(decodeURIComponent(wa)).toContain('AB3X9K');
  });
});
