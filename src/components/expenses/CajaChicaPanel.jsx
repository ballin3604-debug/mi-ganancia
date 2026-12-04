import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { AppIcon } from '../icons';
import MetricCard from '../ui/MetricCard';
import EmptyState from '../ui/EmptyState';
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

function formatDate(value) {
  const date = value?.toDate ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('es-BO', { day: '2-digit', month: 'short', year: 'numeric' });
}

const EMPTY_FORM = {
  concept: '',
  amount: '',
  type: 'varios',
  reference: '',
  notes: '',
};

export default function CajaChicaPanel() {
  const { businessId } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!businessId) return undefined;
    setLoading(true);
    return subscribeCajaChica(businessId, (rows) => {
      setItems(Array.isArray(rows) ? rows : []);
      setLoading(false);
    });
  }, [businessId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => (
      String(item.concept || '').toLowerCase().includes(q)
      || String(item.reference || '').toLowerCase().includes(q)
      || String(item.notes || '').toLowerCase().includes(q)
      || (item.type === 'proforma' ? 'proforma compra' : 'varios gasto').includes(q)
    ));
  }, [items, search]);

  const total = useMemo(() => items.reduce((sum, item) => sum + Number(item.amount || 0), 0), [items]);
  const totalProforma = useMemo(
    () => items.filter((i) => i.type === 'proforma').reduce((sum, i) => sum + Number(i.amount || 0), 0),
    [items],
  );
  const totalVarios = total - totalProforma;

  async function handleSubmit(event) {
    event.preventDefault();
    const concept = String(form.concept || '').trim();
    const amount = Number(form.amount || 0);
    if (!concept) {
      setNotice({ tone: 'danger', icon: 'alerta', title: 'Falta el concepto', message: 'Escribí para qué se usó la caja chica.' });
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
        notes: form.notes,
      });
      setForm(EMPTY_FORM);
      setNotice({ tone: 'success', icon: 'ok', title: 'Gasto registrado', message: `${concept} se registró en caja chica.` });
    } catch (err) {
      console.error(err);
      setNotice({ tone: 'danger', icon: 'alerta', title: 'No se pudo registrar', message: err.message || 'Intentá de nuevo.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    setDeletingBusy(true);
    try {
      await deleteCajaChica(deleting.id);
      setNotice({ tone: 'success', icon: 'ok', title: 'Registro eliminado', message: 'El gasto de caja chica fue eliminado.' });
      setDeleting(null);
    } catch (err) {
      console.error(err);
      setNotice({ tone: 'danger', icon: 'alerta', title: 'No se pudo eliminar', message: err.message || 'Intentá de nuevo.' });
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
          hint={`${items.length} ${items.length === 1 ? 'movimiento' : 'movimientos'}`}
          icon="cash"
          tone="action"
        />
        <MetricCard
          label="Compras proforma"
          value={formatBs(totalProforma)}
          hint="Gastos para compras/proformas"
          icon="paquete"
          tone="brand"
        />
        <MetricCard
          label="Gastos varios"
          value={formatBs(totalVarios)}
          hint="Gastos menores y varios"
          icon="gastos"
          tone="warning"
        />
      </div>

      <SectionCard
        title="Registrar gasto de caja chica"
        subtitle="Registra gastos menores con concepto y monto. Puedes marcar si fue para una compra de proforma o un gasto vario."
        bodyClassName="p-4"
      >
        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-6">
          <div className="sm:col-span-2 xl:col-span-2">
            <label className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">Concepto *</label>
            <input
              type="text"
              value={form.concept}
              onChange={(e) => setForm((prev) => ({ ...prev, concept: e.target.value }))}
              className="mg-input text-sm font-semibold"
              placeholder="Ej: Pasaje para recoger mercadería"
              maxLength={120}
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">Monto (Bs) *</label>
            <input
              type="number"
              inputMode="decimal"
              min="0.01"
              max="999999"
              step="0.01"
              value={form.amount}
              onChange={(e) => setForm((prev) => ({ ...prev, amount: clampNumberInput(e.target.value, { min: 0, max: 999999 }) }))}
              onKeyDown={blockInvalidNumberKeys}
              className="mg-input text-sm font-black"
              placeholder="0.00"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">Tipo</label>
            <select
              value={form.type}
              onChange={(e) => setForm((prev) => ({ ...prev, type: e.target.value }))}
              className="mg-input text-sm font-bold"
            >
              {CAJA_CHICA_TYPES.map((type) => (
                <option key={type.value} value={type.value}>{type.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">Referencia</label>
            <input
              type="text"
              value={form.reference}
              onChange={(e) => setForm((prev) => ({ ...prev, reference: e.target.value }))}
              className="mg-input text-sm font-semibold"
              placeholder="Proforma, recibo..."
              maxLength={60}
            />
          </div>

          <div className="sm:col-span-2 xl:col-span-1 flex items-end">
            <button
              type="submit"
              disabled={saving}
              className="mg-btn-primary w-full min-h-[42px] text-xs disabled:opacity-60"
            >
              {saving ? 'Guardando...' : 'Agregar gasto'}
            </button>
          </div>

          <div className="sm:col-span-2 xl:col-span-6">
            <label className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">Nota (opcional)</label>
            <input
              type="text"
              value={form.notes}
              onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
              className="mg-input text-sm font-semibold"
              placeholder="Detalle adicional"
              maxLength={140}
            />
          </div>
        </form>
      </SectionCard>

      <SectionCard
        title={`Movimientos de caja chica (${filtered.length})`}
        subtitle="Gastos menores registrados desde esta caja."
        action={(
          <div className="relative w-full sm:w-64">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--mg-text-muted)]">
              <AppIcon name="search" size={14} />
            </span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar concepto..."
              className="mg-input min-h-[36px] pl-8 text-xs"
            />
          </div>
        )}
        bodyClassName="divide-y divide-[var(--mg-separator)]"
      >
        {loading ? (
          <div className="flex h-32 items-center justify-center">
            <div className="h-7 w-7 animate-spin rounded-full border-4 border-[var(--mg-brand-border)] border-t-transparent" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon="cash"
              title={items.length === 0 ? 'Sin gastos de caja chica' : 'Sin resultados'}
              description={items.length === 0
                ? 'Registra gastos menores, compras pequeñas de proforma o gastos varios de caja chica.'
                : 'Prueba con otro concepto o referencia.'}
            />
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
                    <span>{formatDate(item.createdAt)}</span>
                    {item.reference ? <><span>·</span><span className="truncate">{item.reference}</span></> : null}
                    {item.notes ? <><span>·</span><span className="truncate">{item.notes}</span></> : null}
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
        title="Eliminar gasto de caja chica"
        message={deleting ? `"${deleting.concept}" · ${formatBs(deleting.amount)}` : ''}
        danger={true}
        loading={deletingBusy}
        confirmText="Eliminar"
      />
      <NoticeModal notice={notice} onClose={() => setNotice(null)} />
    </div>
  );
}
