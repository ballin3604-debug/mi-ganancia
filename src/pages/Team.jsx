import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useBusiness } from '../context/BusinessContext';
import { useBranches } from '../context/BranchContext';
import { useTerminal } from '../context/TerminalContext';
import PageHeader from '../components/ui/PageHeader';
import { AppIcon } from '../components/icons';
import {
  createLocalCashier,
  getLocalCashiers,
  hashLocalSecret,
  setLocalCashierActive,
  subscribeLocalCashiers,
  updateLocalCashier,
} from '../services/localCashiers';
import {
  registerAuthorizedTerminalDevice,
  revokeAuthorizedTerminalDevice,
  updateBusinessSectorConfig,
} from '../services/businessSettings';
import {
  DEFAULT_TERMINAL_OPENING_CASH,
  getOrCreateTerminalDeviceId,
} from '../services/terminalSession';
import { formatBs } from '../utils/currency';

function emptyForm() {
  return { displayName: '', roleLabel: '', username: '', password: '', branchId: '' };
}

export default function Team() {
  const navigate = useNavigate();
  const { businessId, user } = useAuth();
  const { business, settings, refreshSettings } = useBusiness();
  const { branches } = useBranches();
  const { isDeviceAuthorizedFor, authorizeDevice, unauthorizeDevice } = useTerminal();
  const [cashiers, setCashiers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [ownerPinInput, setOwnerPinInput] = useState('');
  const [pinSaving, setPinSaving] = useState(false);
  const [pinMessage, setPinMessage] = useState('');
  const [pinError, setPinError] = useState('');

  useEffect(() => {
    if (!businessId) return undefined;
    setLoading(true);
    getLocalCashiers(businessId).then(setCashiers).catch(console.error).finally(() => setLoading(false));
    return subscribeLocalCashiers(businessId, (rows) => { setCashiers(rows); setLoading(false); });
  }, [businessId]);

  function startCreate() {
    setEditingId(null);
    setForm(emptyForm());
    setError('');
    setMessage('');
  }

  function startEdit(cashier) {
    setEditingId(cashier.id);
    setForm({
      displayName: cashier.displayName || '',
      roleLabel: cashier.roleLabel || '',
      username: cashier.username || '',
      password: '',
      branchId: Array.isArray(cashier.branchIds) && cashier.branchIds[0] ? cashier.branchIds[0] : '',
    });
    setError('');
    setMessage('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (saving) return;
    setError('');
    setMessage('');
    setSaving(true);
    try {
      const payload = {
        displayName: form.displayName,
        roleLabel: form.roleLabel,
        username: form.username,
        branchIds: form.branchId ? [form.branchId] : null,
      };
      if (editingId) {
        if (form.password) payload.password = form.password;
        await updateLocalCashier(businessId, editingId, payload, user?.uid);
        setMessage('Cajero actualizado.');
      } else {
        payload.password = form.password;
        await createLocalCashier(businessId, payload, user?.uid);
        setMessage('Cajero creado. Ya puede entrar en Modo Terminal desde una PC.');
        setForm(emptyForm());
      }
      setEditingId(null);
      if (editingId) setForm(emptyForm());
    } catch (err) {
      setError(err?.message || 'No se pudo guardar el cajero.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(cashier) {
    setError('');
    try {
      await setLocalCashierActive(businessId, cashier.id, !cashier.active, user?.uid);
    } catch (err) {
      setError(err?.message || 'No se pudo cambiar el estado.');
    }
  }

  const sectorCfg = settings?.sector_config || settings?.sectorConfig || {};
  const hasOwnerPin = !!(sectorCfg?.terminalOwnerPin?.hash && sectorCfg?.terminalOwnerPin?.salt);
  const deviceAuthorized = isDeviceAuthorizedFor(businessId);

  async function handleSaveOwnerPin(e) {
    e.preventDefault();
    if (pinSaving) return;
    const cleaned = String(ownerPinInput || '').trim();
    if (cleaned.length < 4) {
      setPinError('El PIN de dueño debe tener al menos 4 dígitos o caracteres.');
      setPinMessage('');
      return;
    }
    setPinSaving(true);
    setPinError('');
    setPinMessage('');
    try {
      const { password_hash, password_salt } = await hashLocalSecret(cleaned);
      const nextSector = await updateBusinessSectorConfig(businessId, (sector) => ({
        ...sector,
        terminalOwnerPin: {
          hash: password_hash,
          salt: password_salt,
          updatedAt: new Date().toISOString(),
        },
      }));
      refreshSettings({ sector_config: nextSector, sectorConfig: nextSector });
      setOwnerPinInput('');
      setPinMessage('PIN de dueño guardado. Protege el regreso al panel desde Acceso de Cajeros.');
    } catch (err) {
      setPinError(err?.message || 'No se pudo guardar el PIN.');
    } finally {
      setPinSaving(false);
    }
  }

  async function handleClearOwnerPin() {
    if (pinSaving) return;
    setPinSaving(true);
    setPinError('');
    setPinMessage('');
    try {
      const nextSector = await updateBusinessSectorConfig(businessId, (sector) => {
        const copy = { ...sector };
        delete copy.terminalOwnerPin;
        return copy;
      });
      refreshSettings({ sector_config: nextSector, sectorConfig: nextSector });
      setPinMessage('PIN de dueño eliminado.');
    } catch (err) {
      setPinError(err?.message || 'No se pudo eliminar el PIN.');
    } finally {
      setPinSaving(false);
    }
  }

  function handleAuthorizePcAndOpenTerminal() {
    authorizeDevice(businessId);
    const deviceId = getOrCreateTerminalDeviceId();
    registerAuthorizedTerminalDevice(businessId, {
      deviceId,
      label: navigator?.platform || 'PC del negocio',
      authorizedBy: user?.uid || null,
    }).then((authorizedTerminals) => {
      refreshSettings({
        sector_config: { ...sectorCfg, authorizedTerminals },
        sectorConfig: { ...sectorCfg, authorizedTerminals },
      });
    }).catch(() => {});
    navigate('/terminal');
  }

  function handleRevokePc() {
    const deviceId = getOrCreateTerminalDeviceId();
    unauthorizeDevice();
    revokeAuthorizedTerminalDevice(businessId, deviceId).then((authorizedTerminals) => {
      refreshSettings({
        sector_config: { ...sectorCfg, authorizedTerminals },
        sectorConfig: { ...sectorCfg, authorizedTerminals },
      });
    }).catch(() => {});
  }

  return (
    <div className="p-4 sm:p-6 w-full max-w-[1480px] mx-auto space-y-4 pb-28">
      <PageHeader
        icon="equipo"
        eyebrow="Administración"
        title="Equipo y Acceso de Cajeros"
        subtitle={`Configura los cajeros locales de ${business?.name || 'tu negocio'} y autoriza la computadora de caja.`}
      />

      <section className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 sm:p-5 shadow-[var(--mg-shadow-sm)] space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[var(--mg-accent-text)]">Paso 1 y Paso 2</p>
              {deviceAuthorized ? (
                <span className="rounded-full bg-[var(--mg-success-bg)] px-2.5 py-0.5 text-[10px] font-black text-[var(--mg-success-text)]">
                  PC autorizada
                </span>
              ) : null}
            </div>
            <h2 className="mt-1 text-base font-black text-[var(--mg-text-primary)]">Acceso de Cajeros en PC del negocio</h2>
            <p className="mt-1 text-xs font-semibold text-[var(--mg-text-muted)] max-w-2xl">
              Autoriza esta computadora para que quede en la pantalla de perfiles de cajeros. Al entrar con su contraseña, el cajero va directo a Ventas y abre caja automáticamente con {formatBs(DEFAULT_TERMINAL_OPENING_CASH)}.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {deviceAuthorized ? (
              <button type="button" onClick={handleRevokePc} className="min-h-[44px] rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-4 text-xs font-black text-[var(--mg-text-secondary)]">
                Quitar autorización de esta PC
              </button>
            ) : null}
            <button type="button" onClick={handleAuthorizePcAndOpenTerminal} className="min-h-[44px] rounded-xl bg-[var(--mg-brand)] px-4 text-sm font-black text-[var(--mg-brand-contrast)]">
              Autorizar PC y abrir Acceso de Cajeros
            </button>
          </div>
        </div>

        <form onSubmit={handleSaveOwnerPin} className="flex flex-wrap items-end gap-3 border-t border-[var(--mg-separator)] pt-3.5">
          <div className="min-w-[220px] flex-1 max-w-sm">
            <label className="block">
              <span className="mb-1 flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">
                PIN de dueño para volver desde Cajeros
                <span className={`rounded-full px-2 py-0.5 text-[9px] font-black ${hasOwnerPin ? 'bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]' : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]'}`}>
                  {hasOwnerPin ? 'Configurado' : 'Sin configurar'}
                </span>
              </span>
              <input
                type="password"
                inputMode="numeric"
                value={ownerPinInput}
                onChange={(e) => setOwnerPinInput(e.target.value)}
                placeholder={hasOwnerPin ? 'Nuevo PIN (4+ caracteres)' : 'Crea un PIN de 4+ dígitos'}
                className="mg-input min-h-[40px] !rounded-xl text-xs font-bold"
                autoComplete="off"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={pinSaving} className="min-h-[40px] rounded-xl border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] px-3.5 text-xs font-black text-[var(--mg-brand-text)] disabled:opacity-50">
              {pinSaving ? 'Guardando…' : hasOwnerPin ? 'Cambiar PIN' : 'Guardar PIN'}
            </button>
            {hasOwnerPin ? (
              <button type="button" onClick={handleClearOwnerPin} disabled={pinSaving} className="min-h-[40px] rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-3 text-xs font-bold text-[var(--mg-text-muted)]">
                Quitar PIN
              </button>
            ) : null}
          </div>
          {pinError ? <p role="alert" className="w-full text-xs font-bold text-[var(--mg-danger)]">{pinError}</p> : null}
          {pinMessage ? <p role="status" className="w-full text-xs font-bold text-[var(--mg-success-text)]">{pinMessage}</p> : null}
        </form>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] shadow-[var(--mg-shadow-sm)] overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--mg-separator)] px-4 py-4 sm:px-5">
            <div>
              <h2 className="text-sm font-black text-[var(--mg-text-primary)]">Cajeros locales</h2>
              <p className="text-[11px] font-medium text-[var(--mg-text-muted)]">{cashiers.length} registrado{cashiers.length === 1 ? '' : 's'}</p>
            </div>
            <button type="button" onClick={startCreate} className="min-h-[36px] rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-3 text-[11px] font-black text-[var(--mg-text-secondary)]">Nuevo cajero</button>
          </div>

          {loading ? (
            <div className="p-5 text-sm font-semibold text-[var(--mg-text-muted)]">Cargando cajeros…</div>
          ) : cashiers.length === 0 ? (
            <div className="p-8 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]"><AppIcon name="equipo" size={22} /></span>
              <p className="mt-3 text-sm font-black text-[var(--mg-text-primary)]">Sin cajeros locales</p>
              <p className="mt-1 text-xs font-semibold text-[var(--mg-text-muted)]">Crea el primer cajero para usar el Modo Terminal en PC.</p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--mg-separator)]">
              {cashiers.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-black text-[var(--mg-text-primary)] truncate">
                        {c.displayName}{c.roleLabel ? ` (${c.roleLabel})` : ''}
                      </p>
                      <span className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wide ${c.active ? 'bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]' : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]'}`}>
                        {c.active ? 'Activo' : 'Inactivo'}
                      </span>
                    </div>
                    <p className="text-[11px] font-semibold text-[var(--mg-text-muted)]">@{c.username}{c.lastLoginAt ? ` · Última entrada: ${new Date(c.lastLoginAt).toLocaleString('es-BO')}` : ''}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => startEdit(c)} className="min-h-[34px] rounded-lg border border-[var(--mg-border)] px-3 text-[10px] font-black text-[var(--mg-text-secondary)]">Editar</button>
                    <button type="button" onClick={() => handleToggleActive(c)} className={`min-h-[34px] rounded-lg px-3 text-[10px] font-black ${c.active ? 'bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]' : 'bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]'}`}>
                      {c.active ? 'Desactivar' : 'Activar'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 sm:p-5 shadow-[var(--mg-shadow-sm)]">
          <h2 className="text-sm font-black text-[var(--mg-text-primary)]">{editingId ? 'Editar cajero' : 'Nuevo cajero local'}</h2>
          <p className="mt-1 text-[11px] font-semibold text-[var(--mg-text-muted)]">
            {editingId ? 'Deja la contraseña vacía si no quieres cambiarla.' : 'El cajero usará este usuario y contraseña en la PC.'}
          </p>
          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <label className="block">
              <span className="mb-1 block text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Nombre</span>
              <input value={form.displayName} onChange={(e) => setForm((p) => ({ ...p, displayName: e.target.value }))} className="mg-input min-h-[42px] !rounded-xl text-sm font-bold" placeholder="Ej. Carlos Pérez" />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Cargo / Turno (opcional)</span>
              <input value={form.roleLabel} onChange={(e) => setForm((p) => ({ ...p, roleLabel: e.target.value }))} className="mg-input min-h-[42px] !rounded-xl text-sm font-bold" placeholder="Ej. Cajero Principal, Turno Tarde" />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Usuario</span>
              <input value={form.username} onChange={(e) => setForm((p) => ({ ...p, username: e.target.value }))} className="mg-input min-h-[42px] !rounded-xl text-sm font-bold" placeholder="ej. ana.caja" autoComplete="off" />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">{editingId ? 'Nueva contraseña (opcional)' : 'Contraseña'}</span>
              <input type="password" value={form.password} onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))} className="mg-input min-h-[42px] !rounded-xl text-sm font-bold" placeholder={editingId ? 'Dejar vacío para no cambiar' : 'Mínimo 4 caracteres'} autoComplete="new-password" />
            </label>
            {branches.length > 0 ? (
              <label className="block">
                <span className="mb-1 block text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Sucursal (opcional)</span>
                <select value={form.branchId} onChange={(e) => setForm((p) => ({ ...p, branchId: e.target.value }))} className="mg-input min-h-[42px] !rounded-xl text-sm font-bold">
                  <option value="">Todas / no asignada</option>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </label>
            ) : null}

            {error ? <p role="alert" className="text-xs font-bold text-[var(--mg-danger)]">{error}</p> : null}
            {message ? <p role="status" className="text-xs font-bold text-[var(--mg-success-text)]">{message}</p> : null}

            <div className="flex gap-2">
              {editingId ? (
                <button type="button" onClick={startCreate} className="min-h-[42px] flex-1 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-xs font-black text-[var(--mg-text-secondary)]">Cancelar</button>
              ) : null}
              <button type="submit" disabled={saving} className="min-h-[42px] flex-1 rounded-xl bg-[var(--mg-brand)] text-xs font-black text-[var(--mg-brand-contrast)] disabled:opacity-50">
                {saving ? 'Guardando…' : editingId ? 'Guardar cambios' : 'Crear cajero'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
