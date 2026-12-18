import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, ChevronRight, MessageCircle, Stethoscope } from 'lucide-react';
import {
  VET_REMINDER_TYPES,
  getDueStatus,
  ownerWhatsApp,
  reminderMessage,
} from '../../services/vet';

function formatShortDate(iso) {
  if (!iso) return '—';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('es-BO', { day: '2-digit', month: 'short' });
}

function getTypeLabel(typeId) {
  return VET_REMINDER_TYPES.find((t) => t.id === typeId)?.label || 'Control';
}

function badgeStyle(dueStatus) {
  if (dueStatus === 'overdue') {
    return {
      label: 'Vencido',
      cls: 'border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]',
    };
  }
  if (dueStatus === 'today') {
    return {
      label: 'Hoy',
      cls: 'border-[var(--mg-warning-border)] bg-[var(--mg-warning-bg)] text-[var(--mg-warning)]',
    };
  }
  return {
    label: 'Próximo',
    cls: 'border-[var(--mg-info-border)] bg-[var(--mg-info-bg)] text-[var(--mg-info)]',
  };
}

export function VetRemindersCard({
  reminders = [],
  pets = [],
  owners = [],
  businessName = '',
  onMarkSent,
}) {
  const { items, overdueCount, todayCount } = useMemo(() => {
    const petsById = new Map(pets.map((p) => [p.id, p]));
    const ownersById = new Map(owners.map((o) => [o.id, o]));
    let overdue = 0;
    let today = 0;
    const active = [];

    for (const r of reminders) {
      if (r.status === 'done') continue;
      const dueStatus = getDueStatus(r.dueDate);
      if (dueStatus === 'overdue') overdue += 1;
      else if (dueStatus === 'today') today += 1;
      if (dueStatus === 'overdue' || dueStatus === 'today' || dueStatus === 'soon') {
        const pet = petsById.get(r.petId) || null;
        const owner = pet?.ownerId ? ownersById.get(pet.ownerId) || null : null;
        active.push({ ...r, pet, owner, dueStatus });
      }
    }

    active.sort((a, b) => String(a.dueDate || '').localeCompare(String(b.dueDate || '')));
    return {
      items: active.slice(0, 5),
      overdueCount: overdue,
      todayCount: today,
    };
  }, [reminders, pets, owners]);

  function handleWhatsApp(item) {
    if (!item.owner?.phone) return;
    const msg = reminderMessage(
      item.pet?.name || 'su mascota',
      item.title,
      item.dueDate,
      businessName
    );
    window.open(ownerWhatsApp(item.owner.phone, msg), '_blank', 'noopener,noreferrer');
    if (item.status === 'pending' && onMarkSent) {
      onMarkSent(item.id);
    }
  }

  return (
    <section className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--mg-separator)] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-brand)]">
            <Stethoscope className="h-4 w-4" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-black text-[var(--mg-text-primary)]">Agenda clínica</h3>
              {overdueCount > 0 ? (
                <span className="rounded-full border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-2 py-0.5 text-[10px] font-bold tabular-nums text-[var(--mg-danger)]">
                  {overdueCount} {overdueCount === 1 ? 'vencido' : 'vencidos'}
                </span>
              ) : null}
              {todayCount > 0 ? (
                <span className="rounded-full border border-[var(--mg-warning-border)] bg-[var(--mg-warning-bg)] px-2 py-0.5 text-[10px] font-bold tabular-nums text-[var(--mg-warning)]">
                  {todayCount} hoy
                </span>
              ) : null}
            </div>
            <p className="text-[11px] text-[var(--mg-text-tertiary)]">
              Vacunas, controles y recordatorios próximos de tus pacientes.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs font-bold">
          <Link
            to="/veterinaria/pacientes"
            className="text-[var(--mg-text-secondary)] hover:text-[var(--mg-brand)]"
          >
            Pacientes ({pets.length})
          </Link>
          <Link
            to="/veterinaria/recordatorios"
            className="inline-flex items-center gap-0.5 text-[var(--mg-brand)] hover:underline"
          >
            <span>Ver agenda</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-xs text-[var(--mg-text-secondary)]">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-[var(--mg-text-tertiary)]" />
            <span>Sin controles ni refuerzos pendientes para los próximos 7 días.</span>
          </div>
          <Link
            to="/veterinaria/pacientes"
            className="rounded-lg border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-3 py-1.5 text-[11px] font-bold text-[var(--mg-text-primary)] hover:border-[var(--mg-brand)] hover:text-[var(--mg-brand)]"
          >
            Abrir historial clínico
          </Link>
        </div>
      ) : (
        <div className="divide-y divide-[var(--mg-separator)]">
          {items.map((item) => {
            const badge = badgeStyle(item.dueStatus);
            return (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs transition-colors hover:bg-[var(--mg-bg-elevated)]/60"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                    {badge.label}
                  </span>
                  <span className="shrink-0 font-bold tabular-nums text-[var(--mg-text-secondary)]">
                    {formatShortDate(item.dueDate)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 truncate">
                      {item.pet ? (
                        <Link
                          to={`/veterinaria/pacientes/${item.pet.id}`}
                          className="font-bold text-[var(--mg-text-primary)] hover:text-[var(--mg-brand)]"
                        >
                          {item.pet.name}
                        </Link>
                      ) : (
                        <span className="font-bold text-[var(--mg-text-secondary)]">Paciente</span>
                      )}
                      <span className="text-[var(--mg-text-tertiary)]">·</span>
                      <span className="truncate font-semibold text-[var(--mg-text-secondary)]">
                        {item.title}
                      </span>
                      <span className="hidden rounded border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--mg-text-tertiary)] sm:inline">
                        {getTypeLabel(item.type)}
                      </span>
                    </div>
                    {item.owner?.name ? (
                      <p className="truncate text-[11px] text-[var(--mg-text-tertiary)]">
                        Tutor: {item.owner.name}{item.owner.phone ? ` · ${item.owner.phone}` : ''}
                      </p>
                    ) : null}
                  </div>
                </div>

                {item.owner?.phone ? (
                  <button
                    type="button"
                    onClick={() => handleWhatsApp(item)}
                    className="inline-flex min-h-[30px] shrink-0 items-center gap-1.5 rounded-lg border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-2.5 text-[11px] font-bold text-[var(--mg-success)] transition-opacity hover:opacity-90"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    WhatsApp
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
