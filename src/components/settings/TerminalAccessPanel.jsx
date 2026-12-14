import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useBusiness } from '../../context/BusinessContext';
import { useTerminal } from '../../context/TerminalContext';
import {
  registerAuthorizedTerminalDevice,
  revokeAuthorizedTerminalDevice,
  updateBusinessSectorConfig,
} from '../../services/businessSettings';
import { hashLocalSecret } from '../../services/localCashiers';
import {
  getOrCreateTerminalDeviceId,
  isRegisteredTerminalDeviceAuthorized,
  verifyOwnerAccessPassword,
} from '../../services/terminalSession';
import { noRememberPasswordProps } from '../../utils/noRememberPassword';
import { AppIcon } from '../icons';
import PasswordInput from '../PasswordInput';

export function TerminalAccessPanel() {
  const navigate = useNavigate();
  const { businessId, role, admin, user } = useAuth();
  const { settings, refreshSettings } = useBusiness();
  const { desktopAllowed, isDeviceAuthorizedFor, authorizeDevice, unauthorizeDevice } = useTerminal();

  const sectorCfg = settings?.sector_config || settings?.sectorConfig || {};
  const ownerPinConfig = sectorCfg?.terminalOwnerPin;
  const hasOwnerPin = !!(ownerPinConfig?.hash && ownerPinConfig?.salt);
  const deviceId = getOrCreateTerminalDeviceId();
  const serverAuthorized = isRegisteredTerminalDeviceAuthorized(sectorCfg, businessId, deviceId);
  const deviceAuthorized = !!businessId && (isDeviceAuthorizedFor(businessId) || serverAuthorized);
  const isAccountOwner = !!businessId && !!(admin || role === 'owner');

  const [modal, setModal] = useState(null);
  const [secret, setSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  if (!desktopAllowed || !isAccountOwner) return null;

  function openModal(kind) {
    setSecret('');
    setShowSecret(false);
    setError('');
    setModal(kind);
  }

  function closeModal() {
    if (busy) return;
    setModal(null);
    setSecret('');
    setShowSecret(false);
    setError('');
  }

  async function authorizeDeviceOnServer(pinnedSector = null) {
    const authorizedTerminals = await registerAuthorizedTerminalDevice(businessId, {
      deviceId,
      label: navigator?.platform || 'PC del negocio',
      authorizedBy: user?.uid || null,
    });
    authorizeDevice(businessId);
    const nextSector = { ...(pinnedSector || sectorCfg), authorizedTerminals };
    refreshSettings({ sector_config: nextSector, sectorConfig: nextSector });
    setMessage('Computadora autorizada. Abriendo Acceso de Cajeros…');
    setModal(null);
    navigate('/terminal');
  }

  async function revokeDeviceOnServer() {
    unauthorizeDevice();
    const authorizedTerminals = await revokeAuthorizedTerminalDevice(businessId, deviceId);
    const nextSector = { ...sectorCfg, authorizedTerminals };
    refreshSettings({ sector_config: nextSector, sectorConfig: nextSector });
    setMessage('Autorización de esta computadora quitada.');
    setModal(null);
  }

  async function handleConfirm(e) {
    e.preventDefault();
    if (busy) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const clean = secret.trim();
      if (!clean) {
        setError('Escribe tu contraseña de dueño.');
        return;
      }

      if (modal === 'authorize' && !hasOwnerPin) {
        if (clean.length < 4) {
          setError('La contraseña de dueño debe tener al menos 4 caracteres.');
          return;
        }
        const { password_hash, password_salt } = await hashLocalSecret(clean);
        const pinnedSector = await updateBusinessSectorConfig(businessId, (sector) => ({
          ...sector,
          terminalOwnerPin: {
            hash: password_hash,
            salt: password_salt,
            updatedAt: new Date().toISOString(),
          },
        }));
        await authorizeDeviceOnServer(pinnedSector);
        return;
      }

      const ok = await verifyOwnerAccessPassword(clean, ownerPinConfig);
      if (!ok) {
        setError('Contraseña incorrecta.');
        return;
      }

      if (modal === 'authorize') await authorizeDeviceOnServer();
      else if (modal === 'revoke') await revokeDeviceOnServer();
    } catch (err) {
      setError(err?.message || 'No se pudo completar la operación.');
    } finally {
      setBusy(false);
    }
  }

  const modalTitle = modal === 'revoke'
    ? 'Quitar autorización de esta PC'
    : hasOwnerPin
      ? 'Autorizar esta computadora'
      : 'Crea tu contraseña de dueño';

  return (
    <>
      <div className="p-4 sm:p-5 space-y-3">
        <div className="flex items-start gap-3">
          <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${deviceAuthorized ? 'bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]' : 'bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]'}`}>
            <AppIcon name={deviceAuthorized ? 'ok' : 'seguro'} size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-black text-[var(--mg-text-primary)]">Esta computadora</p>
              <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${deviceAuthorized ? 'bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]' : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]'}`}>
                {deviceAuthorized ? 'Autorizada' : 'Sin autorizar'}
              </span>
            </div>
            <p className="mt-1 text-xs font-medium leading-relaxed text-[var(--mg-text-muted)]">
              {deviceAuthorized
                ? 'Al iniciar sesión como dueño se abre la pantalla de perfiles de cajeros. Para volver al panel se usa la contraseña de dueño.'
                : 'Autorizala para que tus cajeros puedan entrar desde esta PC y abrir caja.'}
            </p>
          </div>
        </div>

        {message ? (
          <p role="status" className="rounded-xl border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-3 py-2 text-[11px] font-bold text-[var(--mg-success-text)]">
            {message}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          {deviceAuthorized ? (
            <button
              type="button"
              onClick={() => openModal('revoke')}
              className="min-h-[42px] rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-4 text-xs font-black text-[var(--mg-text-secondary)]"
            >
              Quitar autorización de esta PC
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openModal('authorize')}
              className="min-h-[42px] rounded-xl bg-[var(--mg-brand)] px-4 text-sm font-black text-[var(--mg-brand-contrast)]"
            >
              Autorizar esta computadora
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('/equipo?tab=pc')}
            className="min-h-[42px] rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-4 text-xs font-black text-[var(--mg-text-secondary)]"
          >
            Gestionar cajeros en Equipo
          </button>
        </div>

        {!hasOwnerPin && !deviceAuthorized ? (
          <p className="text-[11px] font-medium leading-snug text-[var(--mg-text-muted)]">
            Al autorizar también vas a crear tu contraseña de dueño, que protege el acceso al panel desde el modo cajeros.
          </p>
        ) : null}
      </div>

      {modal ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={modalTitle}
          onClick={closeModal}
        >
          <form
            onSubmit={handleConfirm}
            onClick={(e) => e.stopPropagation()}
            autoComplete="off"
            className="w-full max-w-sm rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-[var(--mg-text-primary)]">{modalTitle}</h3>
                <p className="mt-1 text-xs leading-relaxed text-[var(--mg-text-muted)]">
                  {modal === 'revoke'
                    ? hasOwnerPin
                      ? 'Ingresá tu contraseña de dueño para quitar la autorización.'
                      : 'Ingresá la clave maestra o la contraseña de dueño para quitar la autorización.'
                    : hasOwnerPin
                      ? 'Ingresá tu contraseña de dueño para confirmar.'
                      : 'La usarás para autorizar esta PC y volver al panel desde el modo cajeros.'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="rounded-lg p-1 text-[var(--mg-text-muted)] hover:bg-[var(--mg-bg-elevated)]"
                aria-label="Cerrar"
              >
                ✕
              </button>
            </div>

            <PasswordInput
              visible={showSecret}
              onVisibleChange={setShowSecret}
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder={hasOwnerPin ? 'Contraseña de dueño' : modal === 'revoke' ? 'Clave maestra o contraseña de dueño' : 'Contraseña de dueño (4+ caracteres)'}
              {...noRememberPasswordProps('settings-terminal-access')}
              autoFocus
              className="mg-input min-h-[44px] !rounded-xl text-sm font-bold"
              iconSize={17}
            />

            {error ? <p role="alert" className="text-xs font-bold text-[var(--mg-danger)]">{error}</p> : null}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={closeModal}
                className="min-h-[40px] flex-1 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-xs font-bold text-[var(--mg-text-secondary)]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] flex-1 rounded-xl bg-[var(--mg-brand)] text-xs font-bold text-[var(--mg-brand-contrast)] disabled:opacity-50"
              >
                {busy ? 'Guardando…' : modal === 'revoke' ? 'Quitar autorización' : hasOwnerPin ? 'Autorizar PC' : 'Guardar y autorizar'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </>
  );
}
