import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CalendarClock,
  Check,
  Clock,
  ExternalLink,
  MessageCircle,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useBusiness } from '../context/BusinessContext';
import {
  VET_REMINDER_TYPES,
  deleteReminder,
  getDueStatus,
  getOwners,
  getPets,
  getReminders,
  ownerWhatsApp,
  reminderMessage,
  setReminderStatus,
} from '../services/vet';
import { ReminderFormModal } from '../components/vet/VetModals';

function formatDateShort(iso) {
  if (!iso) return '—';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('es-BO', { day: '2-digit', month: 'short', year: 'numeric' });
}

function getTypeLabel(typeId) {
  return VET_REMINDER_TYPES.find((t) => t.id === typeId)?.label || 'Control';
}

function dueBadgeMeta(reminder) {
  if (reminder.status === 'done') {
    return {
      label: 'Completado',
      cls: 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success)]',
    };
  }
  const status = getDueStatus(reminder.dueDate);
  if (status === 'overdue') {
    return {
      label: 'Vencido',
      cls: 'border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]',
    };
  }
  if (status === 'today') {
    return {
      label: 'Hoy',
      cls: 'border-[var(--mg-warning-border)] bg-[var(--mg-warning-bg)] text-[var(--mg-warning)]',
    };
  }
  if (status === 'soon') {
    return {
      label: 'Próximo',
      cls: 'border-[var(--mg-info-border)] bg-[var(--mg-info-bg)] text-[var(--mg-info)]',
    };
  }
  return {
    label: 'Programado',
    cls: 'border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)]',
  };
}

const STATUS_FILTERS = [
  { id: 'pending', label: 'Pendientes' },
  { id: 'overdue', label: 'Vencidos' },
  { id: 'today', label: 'Hoy' },
  { id: 'soon', label: 'Próximos 7 días' },
  { id: 'done', label: 'Completados' },
];

export default function VetReminders() {
  const { businessId, user } = useAuth();
  const { business, settings } = useBusiness();
  const businessName = business?.name || settings?.businessName || user?.businessName || '';

  const [reminders, setReminders] = useState([]);
  const [pets, setPets] = useState([]);
  const [owners, setOwners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const [statusFilter, setStatusFilter] = useState('pending');
  const [typeFilter, setTypeFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const loadData = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    setError('');
    try {
      const [remList, petList, ownerList] = await Promise.all([
        getReminders(businessId),
        getPets(businessId),
        getOwners(businessId),
      ]);
      setReminders(remList);
      setPets(petList);
      setOwners(ownerList);
    } catch (err) {
      setError(err?.message || 'No se pudo cargar la agenda clínica.');
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const petsById = useMemo(() => new Map(pets.map((p) => [p.id, p])), [pets]);
  const ownersById = useMemo(() => new Map(owners.map((o) => [o.id, o])), [owners]);

  const enriched = useMemo(() => {
    return reminders.map((r) => {
      const pet = petsById.get(r.petId) || null;
      const owner = pet?.ownerId ? ownersById.get(pet.ownerId) || null : null;
      return {
        ...r,
        pet,
        owner,
        dueStatus: getDueStatus(r.dueDate),
      };
    });
  }, [reminders, petsById, ownersById]);

  const counts = useMemo(() => {
    let pending = 0;
    let overdue = 0;
    let today = 0;
    let soon = 0;
    let done = 0;
    for (const r of enriched) {
      if (r.status === 'done') {
        done += 1;
      } else {
        pending += 1;
        if (r.dueStatus === 'overdue') overdue += 1;
        else if (r.dueStatus === 'today') today += 1;
        else if (r.dueStatus === 'soon') soon += 1;
      }
    }
    return { pending, overdue, today, soon, done };
  }, [enriched]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter((r) => {
      if (statusFilter === 'done') {
        if (r.status !== 'done') return false;
      } else {
        if (r.status === 'done') return false;
        if (statusFilter === 'overdue' && r.dueStatus !== 'overdue') return false;
        if (statusFilter === 'today' && r.dueStatus !== 'today') return false;
        if (statusFilter === 'soon' && r.dueStatus !== 'today' && r.dueStatus !== 'soon') return false;
      }
      if (typeFilter !== 'all' && r.type !== typeFilter) return false;
      if (q) {
        const hay = [
          r.title,
          r.notes,
          r.pet?.name,
          r.owner?.name,
          r.owner?.phone,
          getTypeLabel(r.type),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enriched, statusFilter, typeFilter, search]);

  async function handleSendWhatsApp(item) {
    if (!item.owner?.phone) return;
    const msg = reminderMessage(
      item.pet?.name || 'su mascota',
      item.title,
      item.dueDate,
      businessName
    );
    window.open(ownerWhatsApp(item.owner.phone, msg), '_blank', 'noopener,noreferrer');
    if (item.status === 'pending') {
      setBusyId(item.id);
      try {
        await setReminderStatus(item.id, 'sent');
        setReminders((prev) =>
          prev.map((r) => (r.id === item.id ? { ...r, status: 'sent', sentAt: new Date().toISOString() } : r))
        );
      } catch {
        // El mensaje ya se abrió en WhatsApp; no interrumpir la interacción.
      } finally {
        setBusyId(null);
      }
    }
  }

  async function handleToggleDone(item) {
    const nextStatus = item.status === 'done' ? 'pending' : 'done';
    setBusyId(item.id);
    setError('');
    try {
      await setReminderStatus(item.id, nextStatus);
      setReminders((prev) => prev.map((r) => (r.id === item.id ? { ...r, status: nextStatus } : r)));
    } catch (err) {
      setError(err?.message || 'No se pudo actualizar el estado del recordatorio.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(item) {
    if (!window.confirm(`¿Eliminar el recordatorio "${item.title}"?`)) return;
    setBusyId(item.id);
    setError('');
    try {
      await deleteReminder(item.id);
      setReminders((prev) => prev.filter((r) => r.id !== item.id));
    } catch (err) {
      setError(err?.message || 'No se pudo eliminar el recordatorio.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto max-w-[1380px] space-y-5 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-black tracking-tight text-[var(--mg-text-primary)]">
              Agenda y Recordatorios
            </h1>
            <span className="rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-[var(--mg-text-secondary)]">
              {counts.pending} pendientes
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[var(--mg-text-tertiary)]">
            Seguimiento de vacunas, controles clínicos, desparasitaciones y avisos por WhatsApp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/veterinaria/pacientes"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3.5 text-xs font-bold text-[var(--mg-text-secondary)] transition-colors hover:border-[var(--mg-brand)] hover:text-[var(--mg-brand)]"
          >
            <Users className="h-3.5 w-3.5" />
            Pacientes
          </Link>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            disabled={pets.length === 0}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--mg-brand)] px-4 text-xs font-black text-white shadow-sm transition-opacity hover:opacity-95 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Nuevo recordatorio
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => setStatusFilter('overdue')}
          className={`rounded-2xl border p-4 text-left transition-all ${
            statusFilter === 'overdue'
              ? 'border-[var(--mg-danger)] bg-[var(--mg-danger-bg)]'
              : 'border-[var(--mg-border)] bg-[var(--mg-bg-surface)] hover:border-[var(--mg-danger-border)]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--mg-text-tertiary)]">
              Vencidos
            </span>
            <AlertCircle className="h-4 w-4 text-[var(--mg-danger)]" />
          </div>
          <p className="mt-1.5 text-2xl font-black tabular-nums text-[var(--mg-danger)]">
            {counts.overdue}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('today')}
          className={`rounded-2xl border p-4 text-left transition-all ${
            statusFilter === 'today'
              ? 'border-[var(--mg-warning)] bg-[var(--mg-warning-bg)]'
              : 'border-[var(--mg-border)] bg-[var(--mg-bg-surface)] hover:border-[var(--mg-warning-border)]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--mg-text-tertiary)]">
              Para hoy
            </span>
            <Clock className="h-4 w-4 text-[var(--mg-warning)]" />
          </div>
          <p className="mt-1.5 text-2xl font-black tabular-nums text-[var(--mg-warning)]">
            {counts.today}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('soon')}
          className={`rounded-2xl border p-4 text-left transition-all ${
            statusFilter === 'soon'
              ? 'border-[var(--mg-info)] bg-[var(--mg-info-bg)]'
              : 'border-[var(--mg-border)] bg-[var(--mg-bg-surface)] hover:border-[var(--mg-info-border)]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--mg-text-tertiary)]">
              Próximos 7 días
            </span>
            <CalendarClock className="h-4 w-4 text-[var(--mg-info)]" />
          </div>
          <p className="mt-1.5 text-2xl font-black tabular-nums text-[var(--mg-text-primary)]">
            {counts.today + counts.soon}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('done')}
          className={`rounded-2xl border p-4 text-left transition-all ${
            statusFilter === 'done'
              ? 'border-[var(--mg-success)] bg-[var(--mg-success-bg)]'
              : 'border-[var(--mg-border)] bg-[var(--mg-bg-surface)] hover:border-[var(--mg-success-border)]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--mg-text-tertiary)]">
              Completados
            </span>
            <Check className="h-4 w-4 text-[var(--mg-success)]" />
          </div>
          <p className="mt-1.5 text-2xl font-black tabular-nums text-[var(--mg-success)]">
            {counts.done}
          </p>
        </button>
      </div>

      {/* Filters bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_FILTERS.map((f) => {
            const active = statusFilter === f.id;
            const count =
              f.id === 'pending'
                ? counts.pending
                : f.id === 'overdue'
                  ? counts.overdue
                  : f.id === 'today'
                    ? counts.today
                    : f.id === 'soon'
                      ? counts.today + counts.soon
                      : counts.done;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-colors ${
                  active
                    ? 'bg-[var(--mg-brand)] text-white'
                    : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] hover:text-[var(--mg-text-primary)]'
                }`}
              >
                <span>{f.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-black tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-[var(--mg-bg-surface)] text-[var(--mg-text-tertiary)]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filtrar por tipo"
            className="mg-input min-h-[36px] py-1.5 text-xs"
          >
            <option value="all">Todos los tipos</option>
            {VET_REMINDER_TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>

          <div className="relative min-w-[210px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--mg-text-tertiary)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar paciente, tutor o concepto…"
              className="mg-input min-h-[36px] w-full py-1.5 pl-8 pr-3 text-xs"
            />
          </div>
        </div>
      </div>

      {error ? (
        <div role="alert" className="rounded-2xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-4 py-3 text-xs font-bold text-[var(--mg-danger)]">
          {error}
        </div>
      ) : null}

      {/* Main Content */}
      <div className="overflow-hidden rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)]">
        {loading ? (
          <div className="p-10 text-center text-xs font-semibold text-[var(--mg-text-tertiary)]">
            Cargando agenda clínica…
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-tertiary)]">
              <CalendarClock className="h-5 w-5" />
            </div>
            <p className="mt-3 text-sm font-bold text-[var(--mg-text-primary)]">
              Sin recordatorios en esta vista
            </p>
            <p className="mt-1 max-w-sm text-xs text-[var(--mg-text-tertiary)]">
              {pets.length === 0
                ? 'Registra primero un paciente en el historial clínico para programar controles y vacunas.'
                : 'Los próximos controles y refuerzos de vacunas registrados en consultas aparecerán automáticamente aquí.'}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-tertiary)]">
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-4 py-3">Paciente</th>
                    <th className="px-4 py-3">Propietario</th>
                    <th className="px-4 py-3">Tipo</th>
                    <th className="px-4 py-3">Concepto</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--mg-separator)]">
                  {filtered.map((item) => {
                    const badge = dueBadgeMeta(item);
                    const isBusy = busyId === item.id;
                    return (
                      <tr key={item.id} className="transition-colors hover:bg-[var(--mg-bg-elevated)]/60">
                        <td className="whitespace-nowrap px-4 py-3.5 align-middle">
                          <div className="font-bold tabular-nums text-[var(--mg-text-primary)]">
                            {formatDateShort(item.dueDate)}
                          </div>
                          <div className="mt-1 flex items-center gap-1.5">
                            <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                              {badge.label}
                            </span>
                            {item.status === 'sent' ? (
                              <span className="rounded-full border border-[var(--mg-info-border)] bg-[var(--mg-info-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--mg-info)]">
                                Avisado
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-middle">
                          {item.pet ? (
                            <Link
                              to={`/veterinaria/pacientes/${item.pet.id}`}
                              className="inline-flex items-center gap-1 font-bold text-[var(--mg-text-primary)] hover:text-[var(--mg-brand)]"
                            >
                              <span>{item.pet.name}</span>
                              <ExternalLink className="h-3 w-3 opacity-60" />
                            </Link>
                          ) : (
                            <span className="text-[var(--mg-text-tertiary)]">Paciente eliminado</span>
                          )}
                          {item.pet?.breed ? (
                            <div className="text-[11px] text-[var(--mg-text-tertiary)]">{item.pet.breed}</div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3.5 align-middle">
                          <div className="font-semibold text-[var(--mg-text-primary)]">
                            {item.owner?.name || '—'}
                          </div>
                          {item.owner?.phone ? (
                            <div className="font-mono text-[11px] text-[var(--mg-text-tertiary)]">
                              {item.owner.phone}
                            </div>
                          ) : null}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 align-middle">
                          <span className="rounded-lg border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2 py-1 text-[11px] font-semibold text-[var(--mg-text-secondary)]">
                            {getTypeLabel(item.type)}
                          </span>
                        </td>
                        <td className="max-w-[320px] px-4 py-3.5 align-middle">
                          <div className="font-bold text-[var(--mg-text-primary)]">{item.title}</div>
                          {item.notes ? (
                            <p className="mt-0.5 line-clamp-2 text-[11px] text-[var(--mg-text-tertiary)]">
                              {item.notes}
                            </p>
                          ) : null}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 align-middle text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {item.owner?.phone && item.status !== 'done' ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleSendWhatsApp(item)}
                                title="Enviar recordatorio por WhatsApp"
                                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-2.5 text-[11px] font-bold text-[var(--mg-success)] transition-opacity hover:opacity-90 disabled:opacity-50"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                WhatsApp
                              </button>
                            ) : null}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleDone(item)}
                              title={item.status === 'done' ? 'Reabrir como pendiente' : 'Marcar como completado'}
                              className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold transition-colors disabled:opacity-50 ${
                                item.status === 'done'
                                  ? 'border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] hover:text-[var(--mg-text-primary)]'
                                  : 'border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-[var(--mg-text-primary)] hover:border-[var(--mg-brand)] hover:text-[var(--mg-brand)]'
                              }`}
                            >
                              {item.status === 'done' ? (
                                <>
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  Reabrir
                                </>
                              ) : (
                                <>
                                  <Check className="h-3.5 w-3.5" />
                                  Completar
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDelete(item)}
                              title="Eliminar recordatorio"
                              aria-label="Eliminar recordatorio"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--mg-border)] text-[var(--mg-text-tertiary)] transition-colors hover:border-[var(--mg-danger-border)] hover:bg-[var(--mg-danger-bg)] hover:text-[var(--mg-danger)] disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile list */}
            <div className="divide-y divide-[var(--mg-separator)] md:hidden">
              {filtered.map((item) => {
                const badge = dueBadgeMeta(item);
                const isBusy = busyId === item.id;
                return (
                  <div key={item.id} className="space-y-2.5 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                            {badge.label}
                          </span>
                          <span className="text-[11px] font-bold tabular-nums text-[var(--mg-text-secondary)]">
                            {formatDateShort(item.dueDate)}
                          </span>
                          <span className="text-[11px] text-[var(--mg-text-tertiary)]">
                            · {getTypeLabel(item.type)}
                          </span>
                        </div>
                        <p className="mt-1 text-sm font-bold text-[var(--mg-text-primary)]">{item.title}</p>
                        {item.notes ? (
                          <p className="mt-0.5 text-xs text-[var(--mg-text-tertiary)]">{item.notes}</p>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mg-text-secondary)]">
                      <div>
                        {item.pet ? (
                          <Link
                            to={`/veterinaria/pacientes/${item.pet.id}`}
                            className="font-bold text-[var(--mg-brand)] hover:underline"
                          >
                            {item.pet.name}
                          </Link>
                        ) : (
                          <span>Sin paciente</span>
                        )}
                        {item.owner?.name ? <span> · {item.owner.name}</span> : null}
                      </div>
                      {item.owner?.phone ? (
                        <span className="font-mono text-[11px] text-[var(--mg-text-tertiary)]">{item.owner.phone}</span>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {item.owner?.phone && item.status !== 'done' ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSendWhatsApp(item)}
                          className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-3 text-xs font-bold text-[var(--mg-success)]"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          WhatsApp
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleDone(item)}
                        className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-3 text-xs font-bold text-[var(--mg-text-primary)]"
                      >
                        {item.status === 'done' ? (
                          <>
                            <RotateCcw className="h-3.5 w-3.5" />
                            Reabrir
                          </>
                        ) : (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Completar
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDelete(item)}
                        aria-label="Eliminar recordatorio"
                        className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-xl border border-[var(--mg-border)] text-[var(--mg-text-tertiary)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      <ReminderFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        businessId={businessId}
        pets={pets}
        ownersById={ownersById}
        onSaved={(saved) => {
          setReminders((prev) =>
            [...prev, saved].sort((a, b) => String(a.dueDate || '').localeCompare(String(b.dueDate || '')))
          );
        }}
      />
    </div>
  );
}
