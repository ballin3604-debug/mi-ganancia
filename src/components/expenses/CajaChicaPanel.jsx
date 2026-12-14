import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { AppIcon } from '../icons';
import MetricCard from '../ui/MetricCard';
import SectionCard from '../ui/SectionCard';
import { ConfirmModal } from '../settings/ConfirmModal';
import NoticeModal from '../NoticeModal';
import { formatBs } from '../../utils/currency';
import { clampNumberInput, blockInvalidNumberKeys } from '../../utils/numberInput';
import {
  CAJA_CHICA_TYPES,
  addCajaChica,
  deleteCajaChica,
  subscribeCajaChica,
} from '../../services/cajaChica';

function toDate(value) {
  const date = value?.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDateTime(value) {
  const date = toDate(value);
  if (!date) return '—';
  return date.toLocaleString('es-BO', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isSameLocalDay(date, ref) {
  return date.getFullYear() === ref.getFullYear()
    && date.getMonth() === ref.getMonth()
    && date.getDate() === ref.getDate();
}

const EMPTY_FORM = {
  concept: '',
  amount: '',
  type: 'varios',
  reference: '',
};

const PERIOD_FILTERS = [
  { id: 'today', label: 'Hoy' },
  { id: '7d', label: '7 días' },
  { id: 'all', label: 'Todo' },
];

const TYPE_FILTERS = [
  { id: 'all', label: 'Todos' },
  { id: 'varios', label: 'Gasto vario' },
  { id: 'proforma', label: 'Proforma' },
];

export default function CajaChicaPanel() {
  const { businessId, sellerName, user } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [search, setSearch] = useState('');
  const [periodFilter, setPeriodFilter] = useState('today');
  const [typeFilter, setTypeFilter] = useState('all');

  useEffect(() => {
    if (!businessId) return undefined;
    setLoading(true);
    return subscribeCajaChica(businessId, (rows) => {
      setItems(Array.isArray(rows) ? rows : []);
      setLoading(false);
    });
  }, [businessId]);

  const periodItems = useMemo(() => {
    if (periodFilter === 'all') return items;
    const now = new Date();
    const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime();
    return items.filter((item) => {
      const date = toDate(item.createdAt || item.created_at);
      if (!date) return false;
      if (periodFilter === 'today') return isSameLocalDay(date, now);
      return date.getTime() >= cutoff;
    });
  }, [items, periodFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return periodItems.filter((item) => {
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (!q) return true;
      return (
        String(item.concept || '').toLowerCase().includes(q)
        || String(item.reference || '').toLowerCase().includes(q)
        || (item.type === 'proforma' ? 'proforma compra' : 'varios gasto').includes(q)
      );
    });
  }, [periodItems, typeFilter, search]);

  const total = useMemo(
    () => periodItems.reduce((sum, item) => sum + Number(item.amount || 0), 0),
    [periodItems],
  );
  const proformaItems = useMemo(
    () => periodItems.filter((i) => i.type === 'proforma'),
    [periodItems],
  );
  const totalProforma = useMemo(
    () => proformaItems.reduce((sum, i) => sum + Number(i.amount || 0), 0),
    [proformaItems],
  );
  const variosCount = periodItems.length - proformaItems.length;
  const totalVarios = total - totalProforma;

  async function handleSubmit(event) {
    event.preventDefault();
    const concept = String(form.concept || '').trim();
    const amount = Number(form.amount || 0);
    if (!concept) {
      setNotice({ tone: 'danger', icon: 'alerta', title: 'Falta el concepto', message: 'Escribe el concepto.' });
      return;
    }
    if (!(amount > 0)) {
      setNotice({ tone: 'danger', icon: 'alerta', title: 'Monto inválido', message: 'El monto debe ser mayor a 0.' });
      return;
    }

    setSaving(true);
    try {
      await addCajaChica(businessId, {
        concept,
        amount,
        type: form.type,
        reference: form.reference,
        createdBy: sellerName || user?.displayName || user?.email || '',
      });
      setForm((prev) => ({ ...EMPTY_FORM, type: prev.type }));
    } catch (err) {
      console.error(err);
      setNotice({ tone: 'danger', icon: 'alerta', title: 'Error', message: err.message || 'No se pudo guardar.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    setDeletingBusy(true);
    try {
      await deleteCajaChica(deleting.id);
      setDeleting(null);
    } catch (err) {
      console.error(err);
      setNotice({ tone: 'danger', icon: 'alerta', title: 'Error', message: err.message || 'No se pudo eliminar.' });
    } finally {
      setDeletingBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <MetricCard
          label="Total caja chica"
          value={formatBs(total)}
          hint={`${periodItems.length} ${periodItems.length === 1 ? 'registro' : 'registros'}`}
          icon="cash"
          tone="action"
        />
        <MetricCard
          label="Compras proforma"
          value={formatBs(totalProforma)}
          hint={`${proformaItems.length} ${proformaItems.length === 1 ? 'registro' : 'registros'}`}
          icon="paquete"
          tone="brand"
        />
        <MetricCard
          label="Gastos varios"
          value={formatBs(totalVarios)}
          hint={`${variosCount} ${variosCount === 1 ? 'registro' : 'registros'}`}
          icon="gastos"
          tone="warning"
        />
      </div>

      <SectionCard title="Nuevo gasto" bodyClassName="p-4">
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {CAJA_CHICA_TYPES.map((type) => {
              const active = form.type === type.value;
              return (
                <button
                  key={type.value}
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, type: type.value }))}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-black transition-colors ${
                    active
                      ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)]'
                      : 'border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] hover:text-[var(--mg-text-primary)]'
                  }`}
                >
                  <AppIcon name={type.value === 'proforma' ? 'paquete' : 'gastos'} size={14} />
                  {type.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
            <div className="sm:col-span-2 lg:col-span-5">
              <label className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">Concepto *</label>
              <input
                type="text"
                value={form.concept}
                onChange={(e) => setForm((prev) => ({ ...prev, concept: e.target.value }))}
                className="mg-input text-sm font-semibold"
                placeholder="Pasaje, hielo, bolsa, compra..."
                maxLength={120}
                required
              />
            </div>

            <div className="lg:col-span-2">
              <label className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">Monto (Bs) *</label>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                max="999999"
                step="any"
                value={form.amount}
                onChange={(e) => setForm((prev) => ({ ...prev, amount: clampNumberInput(e.target.value, { min: 0, max: 999999 }) }))}
                onKeyDown={blockInvalidNumberKeys}
                className="mg-input text-sm font-black tabular-nums"
                placeholder="0.00"
                required
              />
            </div>

            <div className="lg:col-span-3">
              <label className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">N° Recibo / Proforma</label>
              <input
                type="text"
                value={form.reference}
                onChange={(e) => setForm((prev) => ({ ...prev, reference: e.target.value }))}
                className="mg-input text-sm font-semibold"
                placeholder="Opcional"
                maxLength={60}
              />
            </div>

            <div className="flex items-end sm:col-span-2 lg:col-span-2">
              <button
                type="submit"
                disabled={saving}
                className="mg-btn-primary flex min-h-[42px] w-full items-center justify-center gap-1.5 text-xs disabled:opacity-60"
              >
                <AppIcon name="agregar" size={15} color="#fff" />
                {saving ? 'Guardando...' : 'Registrar'}
              </button>
            </div>
          </div>
        </form>
      </SectionCard>

      <SectionCard
        title={`Movimientos (${filtered.length})`}
        action={(
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="inline-flex rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-0.5">
              {PERIOD_FILTERS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPeriodFilter(opt.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-black transition-colors ${
                    periodFilter === opt.id
                      ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)]'
                      : 'text-[var(--mg-text-muted)] hover:text-[var(--mg-text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="inline-flex rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-0.5">
              {TYPE_FILTERS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTypeFilter(opt.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-black transition-colors ${
                    typeFilter === opt.id
                      ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)]'
                      : 'text-[var(--mg-text-muted)] hover:text-[var(--mg-text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-48">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--mg-text-muted)]">
                <AppIcon name="search" size={14} />
              </span>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar..."
                className="mg-input min-h-[34px] pl-8 text-xs"
              />
            </div>
          </div>
        )}
        bodyClassName="divide-y divide-[var(--mg-separator)]"
      >
        {loading ? (
          <div className="flex h-32 items-center justify-center">
            <div className="h-7 w-7 animate-spin rounded-full border-4 border-[var(--mg-brand-border)] border-t-transparent" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]">
              <AppIcon name="cash" size={20} />
            </span>
            <p className="text-sm font-black text-[var(--mg-text-primary)]">Sin movimientos</p>
          </div>
        ) : (
          filtered.map((item) => {
            const isProforma = item.type === 'proforma';
            return (
              <div key={item.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                  isProforma
                    ? 'border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]'
                    : 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]'
                }`}>
                  <AppIcon name={isProforma ? 'paquete' : 'gastos'} size={17} />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-xs font-extrabold text-[var(--mg-text-primary)] sm:text-sm">{item.concept}</p>
                    <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider ${
                      isProforma
                        ? 'border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]'
                        : 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]'
                    }`}>
                      {isProforma ? 'Proforma' : 'Vario'}
                    </span>
                  </div>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] font-medium text-[var(--mg-text-muted)]">
                    <span>{formatDateTime(item.createdAt || item.created_at)}</span>
                    {item.reference ? <><span>·</span><span className="truncate">{item.reference}</span></> : null}
                    {item.createdBy ? <><span>·</span><span className="truncate">{item.createdBy}</span></> : null}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <p className="mr-1 text-sm font-black tabular-nums text-[var(--mg-danger)] sm:text-base">
                    − {formatBs(item.amount)}
                  </p>
                  <button
                    type="button"
                    onClick={() => setDeleting(item)}
                    aria-label={`Eliminar ${item.concept}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] text-[var(--mg-danger)] transition-all hover:brightness-95 active:scale-95"
                    title="Eliminar"
                  >
                    <AppIcon name="eliminar" size={13} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </SectionCard>

      <ConfirmModal
        isOpen={!!deleting}
        onClose={() => { if (!deletingBusy) setDeleting(null); }}
        onConfirm={handleDelete}
        title="Eliminar registro"
        message={deleting ? `"${deleting.concept}" · ${formatBs(deleting.amount)}` : ''}
        danger={true}
        loading={deletingBusy}
        confirmText="Eliminar"
      />
      <NoticeModal notice={notice} onClose={() => setNotice(null)} />
    </div>
  );
}
