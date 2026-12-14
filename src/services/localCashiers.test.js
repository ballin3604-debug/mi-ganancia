import { describe, it, expect, beforeEach, vi } from 'vitest';
import { db, generateUUID } from './localDb';
import {
  authenticateLocalCashierById,
  createLocalCashier,
  hashLocalSecret,
  updateLocalCashier,
  verifyLocalSecret,
} from './localCashiers';

vi.mock('./supabaseClient', () => ({
  supabase: null,
  isSupabaseConfigured: false,
  supabaseConfigError: '',
  assertSupabase: () => { throw new Error('Supabase not configured in tests'); },
}));

describe('localCashiers', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('crea y actualiza cajeros con cargo/turno y los autentica por id', async () => {
    const businessId = generateUUID();
    const userId = generateUUID();

    const created = await createLocalCashier(businessId, {
      displayName: 'Carlos',
      roleLabel: 'Cajero Principal',
      username: 'carlos.caja',
      password: '1234',
      branchIds: ['br-1'],
    }, userId);

    expect(created.displayName).toBe('Carlos');
    expect(created.roleLabel).toBe('Cajero Principal');
    expect(created.branchIds).toEqual(['br-1']);

    const authed = await authenticateLocalCashierById(businessId, created.id, '1234');
    expect(authed.id).toBe(created.id);
    expect(authed.roleLabel).toBe('Cajero Principal');

    await expect(authenticateLocalCashierById(businessId, created.id, '9999')).rejects.toThrow(/Contraseña incorrecta/);

    const updated = await updateLocalCashier(businessId, created.id, { roleLabel: 'Turno Tarde', active: false }, userId);
    expect(updated.roleLabel).toBe('Turno Tarde');
    expect(updated.active).toBe(false);

    await expect(authenticateLocalCashierById(businessId, created.id, '1234')).rejects.toThrow(/desactivado/);
  });

  it('crea el perfil del dueño como cajero local para vender sin privilegios extra', async () => {
    const businessId = generateUUID();
    const userId = generateUUID();

    const created = await createLocalCashier(businessId, {
      displayName: 'Germán Yuco',
      username: 'dueno',
      password: '1234',
      isOwner: true,
    }, userId);

    expect(created.isOwner).toBe(true);
    expect(created.roleLabel).toBe('Dueño');

    const authed = await authenticateLocalCashierById(businessId, created.id, '1234');
    expect(authed.isOwner).toBe(true);
  });

  it('cifra y verifica secretos locales para el PIN del dueño', async () => {
    const { password_hash, password_salt } = await hashLocalSecret('4321');
    expect(await verifyLocalSecret('4321', password_hash, password_salt)).toBe(true);
    expect(await verifyLocalSecret('0000', password_hash, password_salt)).toBe(false);
  });

  it('tolera espacios accidentales al inicio o final de la contraseña del cajero', async () => {
    const businessId = generateUUID();
    const userId = generateUUID();

    const created = await createLocalCashier(businessId, {
      displayName: 'Jannet Cadima',
      username: 'jannet',
      password: ' 5678 ',
    }, userId);

    const authedExact = await authenticateLocalCashierById(businessId, created.id, '5678');
    expect(authedExact.id).toBe(created.id);

    const authedPadded = await authenticateLocalCashierById(businessId, created.id, ' 5678 ');
    expect(authedPadded.id).toBe(created.id);
  });
});
