import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useBusiness } from '../context/BusinessContext';
import { useBranches } from '../context/BranchContext';
import { useTerminal } from '../context/TerminalContext';
import { usePlan } from '../hooks/usePlan';
import PageHeader from '../components/ui/PageHeader';
import { AppIcon } from '../components/icons';
import PasswordInput from '../components/PasswordInput';
import { TeamSection } from '../components/settings/TeamSection';
import CashSessionPanel from '../components/CashSessionPanel';
import {
  createLocalCashier,
  getLocalCashiers,
  hashLocalSecret,
  setLocalCashierActive,
  subscribeLocalCashiers,
  updateLocalCashier,
} from '../services/localCashiers';
import {
  clearMemberShift,
  createInviteCode,
  createOwnerCode,
  getBusinessMembers,
  listInvites,
  regenerateJoinCode,
  regenerateOwnerCode,
  removeMember,
  revokeInvite,
  setMemberStatus,
  updateMemberBranches,
  updateMemberName,
  updateMemberPermissions,
  updateMemberRole,
  updateMemberShift,
} from '../services/cashier';
import {
  registerAuthorizedTerminalDevice,
  revokeAuthorizedTerminalDevice,
  updateBusinessSectorConfig,
} from '../services/businessSettings';
import {
  DEFAULT_TERMINAL_OPENING_CASH,
  getOrCreateTerminalDeviceId,
  verifyOwnerAccessPassword,
} from '../services/terminalSession';
import { MOBILE_ACCESS_MODES, normalizeMobileAccessMode } from '../utils/mobileAccess';
import { getCashSessions, subscribeCashSessions } from '../services/cashRegister';
import { formatBs } from '../utils/currency';
import { noRememberPasswordProps } from '../utils/noRememberPassword';

function formatSessionStamp(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString('es-BO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function emptyForm() {
  return { displayName: '', roleLabel: '', username: '', password: '', branchId: '', isOwner: false };
}

export default function Team() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { businessId, user, updateOwnRole, accountRole, role, admin, isLocalCashier } = useAuth();
  const isAccountOwner = !isLocalCashier && ((accountRole ? accountRole === 'owner' : role !== 'cashier') || !!admin);
  const { business, settings, refreshSettings, refreshBusiness } = useBusiness();
  const { branches } = useBranches();
  const { isDeviceAuthorizedFor, authorizeDevice, unauthorizeDevice } = useTerminal();
  const { planId, plan } = usePlan();

  const initialTab = searchParams.get('tab') === 'movil' ? 'mobile' : 'pc';
  const [activeTab, setActiveTab] = useState(initialTab);

  const [cashiers, setCashiers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [showCashierPassword, setShowCashierPassword] = useState(false);
  const [showOwnerPin, setShowOwnerPin] = useState(false);
  const [showRevokePassword, setShowRevokePassword] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [ownerPinInput, setOwnerPinInput] = useState('');
  const [pinSaving, setPinSaving] = useState(false);
  const [pinMessage, setPinMessage] = useState('');
  const [pinError, setPinError] = useState('');
  const [revokeModalOpen, setRevokeModalOpen] = useState(false);
  const [revokePassword, setRevokePassword] = useState('');
  const [revokeError, setRevokeError] = useState('');
  const [revokeChecking, setRevokeChecking] = useState(false);

  const [members, setMembers] = useState([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [invites, setInvites] = useState([]);
  const [joinCode, setJoinCode] = useState(() => business?.join_code || business?.joinCode || '');
  const [ownerCode, setOwnerCode] = useState(() => business?.owner_code || business?.ownerCode || '');
  const [codeLoading, setCodeLoading] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
  const [ownerCopied, setOwnerCopied] = useState(false);
  const [memberBusy, setMemberBusy] = useState(null);
  const [roleUpdating, setRoleUpdating] = useState(null);
  const [mobilePolicySaving, setMobilePolicySaving] = useState(false);
  const [mobilePolicyMessage, setMobilePolicyMessage] = useState('');
  const [mobilePolicyError, setMobilePolicyError] = useState('');
  const [cashSessions, setCashSessions] = useState([]);
  const [openingPresetSaving, setOpeningPresetSaving] = useState(false);

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab === 'movil') setActiveTab('mobile');
    else if (paramTab === 'pc') setActiveTab('pc');
  }, [searchParams]);

  useEffect(() => {
    if (!businessId) return undefined;
    setLoading(true);
    getLocalCashiers(businessId, { fresh: true }).then(setCashiers).catch(console.error).finally(() => setLoading(false));
    return subscribeLocalCashiers(businessId, (rows) => { setCashiers(rows); setLoading(false); });
  }, [businessId]);

  useEffect(() => {
    if (business?.join_code || business?.joinCode) {
      setJoinCode(business.join_code || business.joinCode);
    }
    if (business?.owner_code || business?.ownerCode) {
      setOwnerCode(business.owner_code || business.ownerCode);
    }
  }, [business]);

  useEffect(() => {
    if (!businessId) return undefined;
    let alive = true;
    setMembersLoading(true);
    getBusinessMembers(businessId)
      .then((rows) => { if (alive) setMembers(rows); })
      .catch(console.error)
      .finally(() => { if (alive) setMembersLoading(false); });
    listInvites(businessId)
      .then((rows) => { if (alive) setInvites(rows); })
      .catch(() => { if (alive) setInvites([]); });
    return () => { alive = false; };
  }, [businessId]);

  useEffect(() => {
    if (!businessId) {
      setCashSessions([]);
      return undefined;
    }
    let alive = true;
    const unsub = subscribeCashSessions(businessId, (rows) => {
      if (alive) setCashSessions(Array.isArray(rows) ? rows : []);
    });
    getCashSessions(businessId, { fresh: true })
      .then((rows) => { if (alive) setCashSessions(Array.isArray(rows) ? rows : []); })
      .catch(() => {});
    return () => {
      alive = false;
      unsub();
    };
  }, [businessId]);

  function switchTab(next) {
    setActiveTab(next);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', next === 'mobile' ? 'movil' : 'pc');
    setSearchParams(nextParams, { replace: true });
  }

  function startCreate() {
    setEditingId(null);
    setForm(emptyForm());
    setShowCashierPassword(false);
    setError('');
    setMessage('');
  }

  function startCreateOwner() {
    const existingOwner = cashiers.find((cashier) => cashier.isOwner);
    if (existingOwner) {
      startEdit(existingOwner);
      return;
    }
    const accountName = String(user?.displayName || '').trim();
    setEditingId(null);
    setForm({
      ...emptyForm(),
      isOwner: true,
      displayName: accountName && !accountName.includes('@') ? accountName : 'Dueño',
      roleLabel: 'Dueño',
      username: 'dueno',
    });
    setShowCashierPassword(false);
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
      isOwner: cashier.isOwner === true,
    });
    setShowCashierPassword(false);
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
        roleLabel: form.isOwner ? 'Dueño' : form.roleLabel,
        isOwner: !!form.isOwner,
        username: form.username,
        branchIds: form.branchId ? [form.branchId] : null,
      };
      if (editingId) {
        if (form.password) payload.password = form.password;
        await updateLocalCashier(businessId, editingId, payload, user?.uid);
        setMessage(form.isOwner ? 'Perfil del dueño actualizado.' : 'Cajero actualizado.');
      } else {
        payload.password = form.password;
        await createLocalCashier(businessId, payload, user?.uid);
        setMessage(form.isOwner
          ? 'Perfil del dueño creado. Ya puede entrar con acceso completo desde Acceso de Cajeros.'
          : 'Cajero creado. Ya puede entrar en Modo Terminal desde una PC.');
        setForm(emptyForm());
      }
      setEditingId(null);
      setShowCashierPassword(false);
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
  const mobileAccessMode = normalizeMobileAccessMode(sectorCfg?.mobileCashierAccess);
  const mobileAccessLabel = MOBILE_ACCESS_MODES.find((m) => m.id === mobileAccessMode)?.title || 'Permitido siempre';
  const googleCashiersCount = members.filter((m) => m.role === 'cashier').length;
  const terminalOpeningCash = Number.isFinite(Number(sectorCfg?.terminalOpeningCash)) && Number(sectorCfg?.terminalOpeningCash) >= 0
    ? Number(sectorCfg.terminalOpeningCash)
    : DEFAULT_TERMINAL_OPENING_CASH;
  const mobileOpeningCash = Number.isFinite(Number(sectorCfg?.mobileOpeningCash)) && Number(sectorCfg?.mobileOpeningCash) >= 0
    ? Number(sectorCfg.mobileOpeningCash)
    : 0;
  const ownerProfile = cashiers.find((cashier) => cashier.isOwner) || null;

  async function handleOpeningCashPreset(key, amount) {
    if (openingPresetSaving || !Number.isFinite(amount) || amount < 0) return;
    setOpeningPresetSaving(true);
    try {
      const nextSector = await updateBusinessSectorConfig(businessId, (sector) => ({
        ...sector,
        [key]: amount,
      }));
      refreshSettings({ sector_config: nextSector, sectorConfig: nextSector });
    } catch (err) {
      setMobilePolicyError(err?.message || 'No se pudo guardar el fondo inicial.');
    } finally {
      setOpeningPresetSaving(false);
    }
  }

  async function handleMobilePolicyChange(nextMode) {
    if (mobilePolicySaving || nextMode === mobileAccessMode) return;
    setMobilePolicySaving(true);
    setMobilePolicyError('');
    setMobilePolicyMessage('');
    try {
      const nextSector = await updateBusinessSectorConfig(businessId, (sector) => ({
        ...sector,
        mobileCashierAccess: nextMode,
      }));
      refreshSettings({ sector_config: nextSector, sectorConfig: nextSector });
      const chosen = MOBILE_ACCESS_MODES.find((m) => m.id === nextMode);
      setMobilePolicyMessage(`Acceso móvil actualizado: ${chosen?.title || nextMode}.`);
    } catch (err) {
      setMobilePolicyError(err?.message || 'No se pudo guardar la configuración de acceso móvil.');
    } finally {
      setMobilePolicySaving(false);
    }
  }

  async function handleSaveOwnerPin(e) {
    e.preventDefault();
    if (pinSaving) return;
    const cleaned = String(ownerPinInput || '').trim();
    if (cleaned.length < 4) {
      setPinError('La contraseña de dueño debe tener al menos 4 caracteres.');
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
      setShowOwnerPin(false);
      setPinMessage('Contraseña de dueño guardada. Protege el acceso al panel y la desautorización de esta PC.');
    } catch (err) {
      setPinError(err?.message || 'No se pudo guardar la contraseña.');
    } finally {
      setPinSaving(false);
    }
  }

  async function handleClearOwnerPin() {
    if (pinSaving) return;
    if (deviceAuthorized) {
      setPinMessage('');
      setPinError('Desautoriza primero esta PC antes de quitar la contraseña de dueño.');
      return;
    }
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
      setPinMessage('Contraseña de dueño eliminada.');
    } catch (err) {
      setPinError(err?.message || 'No se pudo eliminar la contraseña.');
    } finally {
      setPinSaving(false);
    }
  }

  function handleAuthorizePcAndOpenTerminal() {
    if (!isAccountOwner) return;
    if (!hasOwnerPin) {
      setPinMessage('');
      setPinError('Guarda primero tu contraseña de dueño para autorizar esta PC.');
      return;
    }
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
    if (!isAccountOwner) return;
    if (deviceAuthorized) {
      setRevokePassword('');
      setShowRevokePassword(false);
      setRevokeError('');
      setRevokeModalOpen(true);
      return;
    }
    executeRevokePc();
  }

  function executeRevokePc() {
    if (!isAccountOwner) return;
    const deviceId = getOrCreateTerminalDeviceId();
    const prev = Array.isArray(sectorCfg?.authorizedTerminals) ? sectorCfg.authorizedTerminals : [];
    const optimisticTerminals = prev.map((item) => (
      item?.deviceId === deviceId ? { ...item, revokedAt: new Date().toISOString() } : item
    ));
    refreshSettings({
      sector_config: { ...sectorCfg, authorizedTerminals: optimisticTerminals },
      sectorConfig: { ...sectorCfg, authorizedTerminals: optimisticTerminals },
    });
    unauthorizeDevice();
    revokeAuthorizedTerminalDevice(businessId, deviceId).then((authorizedTerminals) => {
      refreshSettings({
        sector_config: { ...sectorCfg, authorizedTerminals },
        sectorConfig: { ...sectorCfg, authorizedTerminals },
      });
    }).catch(() => {});
  }

  async function handleConfirmRevokePc(e) {
    e.preventDefault();
    if (revokeChecking || !isAccountOwner) return;
    setRevokeError('');
    setRevokeChecking(true);
    try {
      const ok = await verifyOwnerAccessPassword(revokePassword, sectorCfg?.terminalOwnerPin);
      if (!ok) {
        setRevokeError('Contraseña incorrecta.');
        return;
      }
      setRevokeModalOpen(false);
      setRevokePassword('');
      executeRevokePc();
      setPinMessage('Autorización de esta PC quitada.');
    } catch {
      setRevokeError('No se pudo verificar la contraseña.');
    } finally {
      setRevokeChecking(false);
    }
  }

  async function handleCopyCode() {
    try {
      await navigator.clipboard.writeText(joinCode);
      setCodeCopied(true);
      window.setTimeout(() => setCodeCopied(false), 2000);
    } catch {
      alert(`Código: ${joinCode}`);
    }
  }

  async function handleCopyOwnerCode() {
    try {
      await navigator.clipboard.writeText(ownerCode);
      setOwnerCopied(true);
      window.setTimeout(() => setOwnerCopied(false), 2000);
    } catch {
      alert(`Código dueño: ${ownerCode}`);
    }
  }

  async function handleRegenerateCode() {
    setCodeLoading(true);
    try {
      const newCode = await regenerateJoinCode(businessId, business?.name || '', joinCode);
      setJoinCode(newCode);
      refreshBusiness?.();
    } catch (err) {
      console.error(err);
      alert('Error al generar código. Intentá de nuevo.');
    } finally {
      setCodeLoading(false);
    }
  }

  async function handleOwnerCode() {
    setCodeLoading(true);
    try {
      const newCode = ownerCode
        ? await regenerateOwnerCode(businessId, business?.name || '', ownerCode)
        : await createOwnerCode(businessId, business?.name || '');
      setOwnerCode(newCode);
      refreshBusiness?.();
    } catch (err) {
      console.error(err);
      alert('Error al generar código. Intentá de nuevo.');
    } finally {
      setCodeLoading(false);
    }
  }

  async function handleToggleRole(member) {
    const newRole = member.role === 'owner' ? 'cashier' : 'owner';
    setRoleUpdating(member.id);
    try {
      await updateMemberRole(members, member.id, newRole);
      setMembers((prev) => prev.map((m) => (m.id === member.id ? { ...m, role: newRole } : m)));
      if (member.id === user?.uid) {
        updateOwnRole(newRole);
      }
    } catch (err) {
      alert(err.message || 'Error al actualizar rol.');
    } finally {
      setRoleUpdating(null);
    }
  }

  async function handleInvite(email, role) {
    setMemberBusy('invite');
    try {
      const invite = await createInviteCode(businessId, business?.name || '', email, role || 'cashier');
      setInvites((prev) => [
        ...prev.filter((i) => i.code !== invite.code),
        { code: invite.code, email: invite.email, role: invite.role, expiresAt: invite.expiresAt },
      ]);
      return invite;
    } catch (err) {
      alert(err.message || 'No se pudo crear la invitación.');
      return null;
    } finally {
      setMemberBusy(null);
    }
  }

  async function handleResendInvite(invite) {
    setMemberBusy('invite');
    try {
      try { await revokeInvite(invite.code); } catch {
      }
      const fresh = await createInviteCode(businessId, business?.name || '', invite.email, invite.role || 'cashier');
      setInvites((prev) => [
        ...prev.filter((i) => i.code !== invite.code),
        { code: fresh.code, email: fresh.email, role: fresh.role, expiresAt: fresh.expiresAt },
      ]);
    } catch (err) {
      alert(err.message || 'No se pudo reenviar.');
    } finally {
      setMemberBusy(null);
    }
  }

  async function handleRevokeInvite(code) {
    try {
      await revokeInvite(code);
      setInvites((prev) => prev.filter((i) => i.code !== code));
    } catch (err) {
      alert(err.message || 'No se pudo revocar la invitación.');
    }
  }

  async function handleToggleStatus(member) {
    const next = member.status === 'suspended' ? 'active' : 'suspended';
    setMemberBusy(member.id);
    try {
      await setMemberStatus(member.id, next);
      setMembers((prev) => prev.map((m) => (m.id === member.id ? { ...m, status: next } : m)));
    } catch (err) {
      alert(err.message || 'No se pudo cambiar el estado.');
    } finally {
      setMemberBusy(null);
    }
  }

  async function handleRemoveMember(member) {
    setMemberBusy(member.id);
    try {
      await removeMember(member.id);
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
    } catch (err) {
      alert(err.message || 'No se pudo eliminar. Prueba suspendiéndolo.');
    } finally {
      setMemberBusy(null);
    }
  }

  async function handleSavePermissions(member, perms, branchIds) {
    setMemberBusy(member.id);
    try {
      const saved = await updateMemberPermissions(member.id, perms);
      let savedBranches = member.branchIds ?? null;
      if (member.role === 'cashier' && branchIds !== undefined) {
        savedBranches = await updateMemberBranches(member.id, branchIds);
      }
      setMembers((prev) => prev.map((m) => (m.id === member.id ? { ...m, customPermissions: saved, branchIds: savedBranches } : m)));
    } catch (err) {
      alert(err.message || 'No se pudo guardar.');
      throw err;
    } finally {
      setMemberBusy(null);
    }
  }

  async function handleRenameMember(member, name) {
    setMemberBusy(member.id);
    try {
      const clean = await updateMemberName(member.id, name);
      setMembers((prev) => prev.map((m) => (m.id === member.id ? { ...m, displayName: clean } : m)));
    } catch (err) {
      alert(err.message || 'No se pudo guardar.');
      throw err;
    } finally {
      setMemberBusy(null);
    }
  }

  async function handleSaveShift(member, shift) {
    setMemberBusy(member.id);
    try {
      const saved = await updateMemberShift(member.id, shift);
      setMembers((prev) => prev.map((m) => (m.id === member.id ? { ...m, shift: saved } : m)));
    } finally {
      setMemberBusy(null);
    }
  }

  async function handleClearShift(member) {
    setMemberBusy(member.id);
    try {
      await clearMemberShift(member.id);
      setMembers((prev) => prev.map((m) => (m.id === member.id ? { ...m, shift: null } : m)));
    } finally {
      setMemberBusy(null);
    }
  }

  return (
    <div className="p-4 sm:p-6 w-full max-w-[1480px] mx-auto space-y-4 pb-28">
      <PageHeader
        icon="equipo"
        eyebrow="Administración"
        title="Equipo y Acceso de Cajeros"
        subtitle={`Escoge cómo trabajan tus cajeros en ${business?.name || 'tu negocio'}: solo desde la PC autorizada o con su cuenta Google en móvil.`}
      />

      <div role="tablist" aria-label="Modo de cajeros" className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'pc'}
          onClick={() => switchTab('pc')}
          className={`flex items-center justify-between gap-3 rounded-2xl border p-4 text-left transition ${
            activeTab === 'pc'
              ? 'border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] shadow-[var(--mg-shadow-sm)]'
              : 'border-[var(--mg-border)] bg-[var(--mg-bg-surface)] hover:border-[var(--mg-border-hover)]'
          }`}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-black text-[var(--mg-text-primary)]">Cajeros solo para PC</span>
              <span className="rounded-full bg-[var(--mg-bg-surface)] px-2 py-0.5 text-[10px] font-black text-[var(--mg-brand-text)]">
                {cashiers.length}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] font-semibold text-[var(--mg-text-muted)]">
              Perfiles locales en la computadora del negocio con caja de {formatBs(terminalOpeningCash)}.
            </p>
          </div>
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-black ${
            deviceAuthorized
              ? 'bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]'
              : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]'
          }`}>
            {deviceAuthorized ? 'PC autorizada' : 'Terminal PC'}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'mobile'}
          onClick={() => switchTab('mobile')}
          className={`flex items-center justify-between gap-3 rounded-2xl border p-4 text-left transition ${
            activeTab === 'mobile'
              ? 'border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] shadow-[var(--mg-shadow-sm)]'
              : 'border-[var(--mg-border)] bg-[var(--mg-bg-surface)] hover:border-[var(--mg-border-hover)]'
          }`}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-black text-[var(--mg-text-primary)]">Cajeros en Móvil (Google)</span>
              <span className="rounded-full bg-[var(--mg-bg-surface)] px-2 py-0.5 text-[10px] font-black text-[var(--mg-brand-text)]">
                {googleCashiersCount}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] font-semibold text-[var(--mg-text-muted)]">
              Cuentas Google propias con turnos, permisos, sucursales y control de acceso móvil.
            </p>
          </div>
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-black ${
            mobileAccessMode === 'disabled'
              ? 'bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]'
              : mobileAccessMode === 'shift_only'
                ? 'bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]'
                : 'bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]'
          }`}>
            {mobileAccessLabel}
          </span>
        </button>
      </div>

      {activeTab === 'pc' ? (
        <>
          <section className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 sm:p-5 shadow-[var(--mg-shadow-sm)] space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[var(--mg-accent-text)]">PC y perfiles</p>
                  {deviceAuthorized ? (
                    <span className="rounded-full bg-[var(--mg-success-bg)] px-2.5 py-0.5 text-[10px] font-black text-[var(--mg-success-text)]">
                      PC autorizada
                    </span>
                  ) : null}
                </div>
                <h2 className="mt-1 text-base font-black text-[var(--mg-text-primary)]">Acceso de Cajeros en PC del negocio</h2>
                <p className="mt-1 text-xs font-semibold text-[var(--mg-text-muted)] max-w-2xl">
                  Autoriza esta computadora para que quede en la pantalla de perfiles de cajeros. Al entrar con su contraseña se registra su entrada, va directo a Ventas y abre caja con {formatBs(terminalOpeningCash)}. Su salida se registra al hacer el arqueo. También podés autorizarla desde Ajustes → Acceso de Cajeros.
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Fondo inicial al entrar en PC:</span>
                  {[0, 100, 200].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={openingPresetSaving}
                      onClick={() => handleOpeningCashPreset('terminalOpeningCash', preset)}
                      className={`rounded-lg px-2.5 py-1 text-[10px] font-black transition ${
                        terminalOpeningCash === preset
                          ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)]'
                          : 'border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)]'
                      }`}
                    >
                      {formatBs(preset)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {deviceAuthorized && isAccountOwner ? (
                  <button type="button" onClick={handleRevokePc} className="min-h-[44px] rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-4 text-xs font-black text-[var(--mg-text-secondary)]">
                    Quitar autorización de esta PC
                  </button>
                ) : null}
                {isAccountOwner ? (
                  <button type="button" onClick={handleAuthorizePcAndOpenTerminal} className="min-h-[44px] rounded-xl bg-[var(--mg-brand)] px-4 text-sm font-black text-[var(--mg-brand-contrast)]">
                    Autorizar PC y abrir Acceso de Cajeros
                  </button>
                ) : null}
              </div>
            </div>

            <form onSubmit={handleSaveOwnerPin} autoComplete="off" className="flex flex-wrap items-end gap-3 border-t border-[var(--mg-separator)] pt-3.5">
              <div className="min-w-[220px] flex-1 max-w-sm">
                <div className="block">
                  <label htmlFor="team-owner-pin-input" className="mb-1 flex items-center gap-2 text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">
                    Contraseña de dueño (PC autorizada)
                    <span className={`rounded-full px-2 py-0.5 text-[9px] font-black ${hasOwnerPin ? 'bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]' : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]'}`}>
                      {hasOwnerPin ? 'Configurada' : 'Sin configurar'}
                    </span>
                  </label>
                  <PasswordInput
                    id="team-owner-pin-input"
                    visible={showOwnerPin}
                    onVisibleChange={setShowOwnerPin}
                    value={ownerPinInput}
                    onChange={(e) => setOwnerPinInput(e.target.value)}
                    placeholder={hasOwnerPin ? 'Nueva contraseña (4+ caracteres)' : 'Crea tu contraseña (4+ caracteres)'}
                    className="mg-input min-h-[40px] !rounded-xl text-xs font-bold"
                    iconSize={16}
                    {...noRememberPasswordProps('team-owner-entry')}
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={pinSaving} className="min-h-[40px] rounded-xl border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] px-3.5 text-xs font-black text-[var(--mg-brand-text)] disabled:opacity-50">
                  {pinSaving ? 'Guardando…' : hasOwnerPin ? 'Cambiar contraseña' : 'Guardar contraseña'}
                </button>
                {hasOwnerPin ? (
                  <button type="button" onClick={handleClearOwnerPin} disabled={pinSaving} className="min-h-[40px] rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-3 text-xs font-bold text-[var(--mg-text-muted)]">
                    Quitar contraseña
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
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button type="button" onClick={startCreateOwner} className="min-h-[36px] rounded-xl border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] px-3 text-[11px] font-black text-[var(--mg-brand-text)]">
                    {ownerProfile ? 'Editar perfil del dueño' : 'Crear perfil del dueño'}
                  </button>
                  <button type="button" onClick={startCreate} className="min-h-[36px] rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-3 text-[11px] font-black text-[var(--mg-text-secondary)]">Nuevo cajero</button>
                </div>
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
                  {cashiers.map((c) => {
                    const cashierSessions = cashSessions.filter((s) => s.local_cashier_id === c.id);
                    const openSession = cashierSessions.find((s) => s.status === 'open') || null;
                    const latestSession = cashierSessions[0] || null;
                    return (
                    <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-black text-[var(--mg-text-primary)] truncate">
                            {c.displayName}{!c.isOwner && c.roleLabel ? ` (${c.roleLabel})` : ''}
                          </p>
                          {c.isOwner ? (
                            <span className="rounded-full bg-[var(--mg-gold-bg)] px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-[var(--mg-gold-text)]">
                              Dueño
                            </span>
                          ) : null}
                          <span className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wide ${c.active ? 'bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]' : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]'}`}>
                            {c.active ? 'Activo' : 'Inactivo'}
                          </span>
                          {openSession ? (
                            <span className="rounded-full bg-[var(--mg-brand-bg)] px-2 py-0.5 text-[9px] font-black text-[var(--mg-brand-text)]">
                              En caja desde {formatSessionStamp(openSession.check_in_at || openSession.opened_at)}
                            </span>
                          ) : null}
                        </div>
                        <p className="text-[11px] font-semibold text-[var(--mg-text-muted)]">
                          @{c.username}
                          {latestSession
                            ? ` · Entrada: ${formatSessionStamp(latestSession.check_in_at || latestSession.opened_at)}${latestSession.status === 'closed' ? ` · Salida: ${formatSessionStamp(latestSession.check_out_at || latestSession.closed_at)}` : ' · En turno'}`
                            : c.lastLoginAt
                              ? ` · Última entrada: ${formatSessionStamp(c.lastLoginAt)}`
                              : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button type="button" onClick={() => startEdit(c)} className="min-h-[34px] rounded-lg border border-[var(--mg-border)] px-3 text-[10px] font-black text-[var(--mg-text-secondary)]">Editar</button>
                        <button type="button" onClick={() => handleToggleActive(c)} className={`min-h-[34px] rounded-lg px-3 text-[10px] font-black ${c.active ? 'bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]' : 'bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]'}`}>
                          {c.active ? 'Desactivar' : 'Activar'}
                        </button>
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 sm:p-5 shadow-[var(--mg-shadow-sm)]">
              <h2 className="text-sm font-black text-[var(--mg-text-primary)]">
                {editingId
                  ? (form.isOwner ? 'Editar perfil del dueño' : 'Editar cajero')
                  : (form.isOwner ? 'Nuevo perfil del dueño' : 'Nuevo cajero local')}
              </h2>
              <p className="mt-1 text-[11px] font-semibold text-[var(--mg-text-muted)]">
                {form.isOwner
                  ? 'Este perfil aparecerá en el Acceso de Cajeros para entrar al panel completo como dueño (productos, inventario, reportes y ventas) sin interrumpir la caja abierta.'
                  : editingId
                    ? 'Deja la contraseña vacía si no quieres cambiarla.'
                    : 'El cajero usará este usuario y contraseña en la PC.'}
              </p>
              <form onSubmit={handleSubmit} autoComplete="off" className="mt-4 space-y-3">
                <label className="block">
                  <span className="mb-1 block text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Nombre</span>
                  <input value={form.displayName} onChange={(e) => setForm((p) => ({ ...p, displayName: e.target.value }))} className="mg-input min-h-[42px] !rounded-xl text-sm font-bold" placeholder={form.isOwner ? 'Ej. Germán Yuco' : 'Ej. Carlos Pérez'} />
                </label>
                {form.isOwner ? (
                  <div className="rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-3 py-2">
                    <span className="block text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Cargo / Turno</span>
                    <span className="text-sm font-bold text-[var(--mg-text-primary)]">Dueño</span>
                  </div>
                ) : (
                  <label className="block">
                    <span className="mb-1 block text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Cargo / Turno (opcional)</span>
                    <input value={form.roleLabel} onChange={(e) => setForm((p) => ({ ...p, roleLabel: e.target.value }))} className="mg-input min-h-[42px] !rounded-xl text-sm font-bold" placeholder="Ej. Cajero Principal, Turno Tarde" />
                  </label>
                )}
                <label className="block">
                  <span className="mb-1 block text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Usuario</span>
                  <input value={form.username} onChange={(e) => setForm((p) => ({ ...p, username: e.target.value }))} className="mg-input min-h-[42px] !rounded-xl text-sm font-bold" placeholder="ej. ana.caja" autoComplete="off" />
                </label>
                <div className="block">
                  <label htmlFor="team-cashier-password-input" className="mb-1 block text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">{editingId ? 'Nueva contraseña (opcional)' : 'Contraseña'}</label>
                  <PasswordInput
                    id="team-cashier-password-input"
                    visible={showCashierPassword}
                    onVisibleChange={setShowCashierPassword}
                    value={form.password}
                    onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                    className="mg-input min-h-[42px] !rounded-xl text-sm font-bold"
                    placeholder={editingId ? 'Dejar vacío para no cambiar' : 'Mínimo 4 caracteres'}
                    iconSize={17}
                    {...noRememberPasswordProps('team-cashier-entry')}
                  />
                </div>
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
                    {saving ? 'Guardando…' : editingId ? 'Guardar cambios' : form.isOwner ? 'Guardar perfil del dueño' : 'Crear cajero'}
                  </button>
                </div>
              </form>
            </section>
          </div>
        </>
      ) : (
        <div className="space-y-4">
          <section className="rounded-3xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 sm:p-5 shadow-[var(--mg-shadow-sm)] space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[var(--mg-accent-text)]">Control de acceso por Google</p>
                <h2 className="mt-0.5 text-base font-black text-[var(--mg-text-primary)]">¿Cuándo pueden entrar tus cajeros desde su móvil?</h2>
                <p className="mt-0.5 text-xs font-semibold text-[var(--mg-text-muted)]">
                  Tu acceso de dueño siempre funciona desde cualquier dispositivo. Al entrar dentro de su horario en celular, se registra su entrada y se abre su caja; al cerrar caja se registra su salida.
                </p>
              </div>
              {mobilePolicySaving ? (
                <span className="text-[11px] font-bold text-[var(--mg-text-muted)]">Guardando…</span>
              ) : null}
            </div>

            <div className="grid gap-2.5 md:grid-cols-3">
              {MOBILE_ACCESS_MODES.map((option) => {
                const selected = mobileAccessMode === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    disabled={mobilePolicySaving}
                    onClick={() => handleMobilePolicyChange(option.id)}
                    aria-pressed={selected}
                    className={`rounded-2xl border p-3.5 text-left transition ${
                      selected
                        ? 'border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)]'
                        : 'border-[var(--mg-border)] bg-[var(--mg-bg-elevated)]/60 hover:border-[var(--mg-border-hover)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-[var(--mg-text-primary)]">{option.title}</span>
                      <span className={`h-2.5 w-2.5 rounded-full ${selected ? 'bg-[var(--mg-brand)]' : 'bg-[var(--mg-border-hover)]'}`} />
                    </div>
                    <p className="mt-1.5 text-[11px] font-medium leading-snug text-[var(--mg-text-muted)]">
                      {option.description}
                    </p>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-[var(--mg-separator)] pt-3">
              <span className="text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Fondo inicial automático al entrar en horario (móvil):</span>
              {[0, 100, 200].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={openingPresetSaving}
                  onClick={() => handleOpeningCashPreset('mobileOpeningCash', preset)}
                  className={`rounded-lg px-2.5 py-1 text-[10px] font-black transition ${
                    mobileOpeningCash === preset
                      ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)]'
                      : 'border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)]'
                  }`}
                >
                  {formatBs(preset)}
                </button>
              ))}
            </div>
            {mobilePolicyError ? <p role="alert" className="text-xs font-bold text-[var(--mg-danger)]">{mobilePolicyError}</p> : null}
            {mobilePolicyMessage ? <p role="status" className="text-xs font-bold text-[var(--mg-success-text)]">{mobilePolicyMessage}</p> : null}
          </section>

          <CashSessionPanel members={members} />

          <TeamSection
            members={members}
            cashSessions={cashSessions}
            membersLoading={membersLoading}
            roleUpdating={roleUpdating}
            memberBusy={memberBusy}
            user={user}
            joinCode={joinCode}
            ownerCode={ownerCode}
            codeLoading={codeLoading}
            codeCopied={codeCopied}
            ownerCopied={ownerCopied}
            onCopyCode={handleCopyCode}
            onCopyOwnerCode={handleCopyOwnerCode}
            onRegenerateCode={handleRegenerateCode}
            onRegenerateOwnerCode={handleOwnerCode}
            onToggleRole={handleToggleRole}
            invites={invites}
            onInvite={handleInvite}
            onRevokeInvite={handleRevokeInvite}
            onResendInvite={handleResendInvite}
            onToggleStatus={handleToggleStatus}
            onRemoveMember={handleRemoveMember}
            onSavePermissions={handleSavePermissions}
            onRenameMember={handleRenameMember}
            onSaveShift={handleSaveShift}
            onClearShift={handleClearShift}
            businessName={business?.name || ''}
            planId={planId}
            planName={plan.name}
            maxMembers={plan.maxUsers}
          />
        </div>
      )}

      {revokeModalOpen && isAccountOwner ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Desautorizar esta PC">
          <form onSubmit={handleConfirmRevokePc} autoComplete="off" className="w-full max-w-sm rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-[var(--mg-text-primary)]">Desautorizar esta PC</h3>
                <p className="mt-1 text-xs text-[var(--mg-text-muted)]">Ingresa tu contraseña de dueño para quitar la autorización.</p>
              </div>
              <button
                type="button"
                onClick={() => { setRevokePassword(''); setRevokeModalOpen(false); }}
                className="rounded-lg p-1 text-[var(--mg-text-muted)] hover:bg-[var(--mg-bg-elevated)]"
                aria-label="Cerrar"
              >
                ✕
              </button>
            </div>
            <PasswordInput
              visible={showRevokePassword}
              onVisibleChange={setShowRevokePassword}
              value={revokePassword}
              onChange={(e) => setRevokePassword(e.target.value)}
              placeholder="Contraseña de dueño"
              {...noRememberPasswordProps('team-revoke-entry')}
              autoFocus
              className="mg-input min-h-[42px] !rounded-xl text-sm font-bold"
              iconSize={17}
            />
            {revokeError ? <p role="alert" className="text-xs font-bold text-[var(--mg-danger)]">{revokeError}</p> : null}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => { setRevokePassword(''); setRevokeModalOpen(false); }}
                className="min-h-[40px] flex-1 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-xs font-bold text-[var(--mg-text-secondary)]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={revokeChecking}
                className="min-h-[40px] flex-1 rounded-xl bg-[var(--mg-brand)] text-xs font-bold text-[var(--mg-brand-contrast)] disabled:opacity-50"
              >
                {revokeChecking ? 'Verificando…' : 'Desautorizar PC'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
