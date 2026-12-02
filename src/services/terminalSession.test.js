import { describe, it, expect, beforeEach } from 'vitest';
import { hashLocalSecret } from './localCashiers';
import {
  MASTER_OWNER_PASSWORD,
  clearDeviceRevokedLocally,
  clearOwnerTerminalUnlock,
  getOwnerTerminalUnlock,
  isRegisteredTerminalDeviceAuthorized,
  markDeviceRevokedLocally,
  setOwnerTerminalUnlock,
  verifyOwnerAccessPassword,
} from './terminalSession';

describe('terminalSession owner access & unlock', () => {
  beforeEach(() => {
    clearOwnerTerminalUnlock();
    clearDeviceRevokedLocally();
    localStorage.clear();
  });

  it('mantiene la contraseña maestra esperada y acepta acceso maestro incluso sin contraseña guardada', async () => {
    expect(MASTER_OWNER_PASSWORD).toBe('7266005800');
    expect(await verifyOwnerAccessPassword('7266005800', null)).toBe(true);
    expect(await verifyOwnerAccessPassword(' 7266005800 ', null)).toBe(true);
    expect(await verifyOwnerAccessPassword('otra-clave', null)).toBe(false);
    expect(await verifyOwnerAccessPassword('', null)).toBe(false);
  });

  it('verifica la contraseña personalizada del dueño y también permite la maestra', async () => {
    const { password_hash, password_salt } = await hashLocalSecret('dueno2026');
    const config = { hash: password_hash, salt: password_salt };

    expect(await verifyOwnerAccessPassword('dueno2026', config)).toBe(true);
    expect(await verifyOwnerAccessPassword('7266005800', config)).toBe(true);
    expect(await verifyOwnerAccessPassword('incorrecta', config)).toBe(false);
  });

  it('guarda y limpia el desbloqueo temporal de dueño por sesión', () => {
    expect(getOwnerTerminalUnlock()).toBeNull();
    setOwnerTerminalUnlock('biz-1');
    expect(getOwnerTerminalUnlock()).toBe('biz-1');
    clearOwnerTerminalUnlock();
    expect(getOwnerTerminalUnlock()).toBeNull();
  });

  it('reconoce solo la PC autorizada por deviceId y no laptops ni celulares ajenos', () => {
    const authorizedAt = new Date(Date.now() - 10000).toISOString();
    const sectorConfig = {
      authorizedTerminals: [
        { deviceId: 'pc-tienda', authorizedAt, revokedAt: null },
        { deviceId: 'pc-vieja', authorizedAt, revokedAt: '2026-12-01T00:00:00Z' },
      ],
    };

    expect(isRegisteredTerminalDeviceAuthorized(sectorConfig, 'biz-1', 'pc-tienda')).toBe(true);
    expect(isRegisteredTerminalDeviceAuthorized(sectorConfig, 'biz-1', 'laptop-casa')).toBe(false);
    expect(isRegisteredTerminalDeviceAuthorized(sectorConfig, 'biz-1', 'pc-vieja')).toBe(false);

    markDeviceRevokedLocally('biz-1');
    expect(isRegisteredTerminalDeviceAuthorized(sectorConfig, 'biz-1', 'pc-tienda')).toBe(false);

    clearDeviceRevokedLocally();
    expect(isRegisteredTerminalDeviceAuthorized(sectorConfig, 'biz-1', 'pc-tienda')).toBe(true);
  });
});
