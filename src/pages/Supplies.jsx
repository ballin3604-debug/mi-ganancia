import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { AppIcon } from '../components/icons';
import EmptyState from '../components/ui/EmptyState';
import MetricCard from '../components/ui/MetricCard';
import PageHeader from '../components/ui/PageHeader';
import { ConfirmModal } from '../components/settings/ConfirmModal';
import NoticeModal from '../components/NoticeModal';
import {
  DEFAULT_SUPPLY_CATEGORIES,
  addSupply,
  deleteSupply,
  subscribeToSupplies,
  updateSupply,
} from '../services/supplies';
import { clampIntegerInput, clampNumberInput, blockInvalidNumberKeys } from '../utils/numberInput';

function formatQty(value) {
  const number = Number(value || 0);
  if (!Number.isFinite(number)) return '0';
  if (Number.isInteger(number)) return String(number);
  return number.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function emptyForm() {
  return {
    name: '',
    category: 'Insumos',
    unitLabel: 'Unidad',
    stock: '0',
    minStock: '5',
    packageSize: '',
    packageLabel: 'Paquete',
    description: '',
  };
}

function SupplyFormModal({ open, saving, form, onChange, onClose, onSubmit, isEdit }) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={isEdit ? 'Editar insumo' : 'Nuevo insumo'}
      onClick={onClose}
    >
      <form
        onSubmit={onSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg space-y-4 rounded-[24px] border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--mg-text-muted)]">Insumos</p>
            <h2 className="text-lg font-black text-[var(--mg-text-primary)]">
              {isEdit ? 'Editar insumo' : 'Nuevo insumo'}
            </h2>
            <p className="text-xs font-semibold text-[var(--mg-text-muted)]">
              Los insumos se compran y se registran como egreso, no como productos de venta.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--mg-border)] text-[var(--mg-text-muted)]"
          >
            <AppIcon name="cerrar" size={16} />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">Nombre *</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => onChange({ ...form, name: e.target.value })}
              className="mg-input text-sm font-bold"
              placeholder="Ej: Alitas de pollo"
              required
              maxLength={80}
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">Categoría</label>
            <input
              type="text"
              list="supply-categories"
              value={form.category}
              onChange={(e) => onChange({ ...form, category: e.target.value })}
              className="mg-input text-sm font-bold"
              placeholder="Insumos"
              maxLength={40}
            />
            <datalist id="supply-categories">
              {DEFAULT_SUPPLY_CATEGORIES.map((cat) => <option key={cat} value={cat} />)}
            </datalist>
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">Unidad</label>
            <input
              type="text"
              value={form.unitLabel}
              onChange={(e) => onChange({ ...form, unitLabel: e.target.value })}
              className="mg-input text-sm font-bold"
              placeholder="Unidad, kg, litro..."
              maxLength={20}
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">Stock actual</label>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              max="999999"
              step="0.01"
              value={form.stock}
              onChange={(e) => onChange({ ...form, stock: clampNumberInput(e.target.value, { min: 0, max: 999999 }) })}
              onKeyDown={blockInvalidNumberKeys}
              className="mg-input text-sm font-black"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">Stock mínimo</label>
            <input
              type="number"
              inputMode="numeric"
              min="0"
              max="99999"
              step="1"
              value={form.minStock}
              onChange={(e) => onChange({ ...form, minStock: clampIntegerInput(e.target.value, { min: 0, max: 99999 }) })}
              onKeyDown={(e) => blockInvalidNumberKeys(e, { allowDecimal: false })}
              className="mg-input text-sm font-black"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">Unidades por paquete/caja</label>
            <input
              type="number"
              inputMode="numeric"
              min="1"
              max="9999"
              step="1"
              value={form.packageSize}
              onChange={(e) => onChange({ ...form, packageSize: clampIntegerInput(e.target.value, { min: 1, max: 9999 }) })}
              onKeyDown={(e) => blockInvalidNumberKeys(e, { allowDecimal: false })}
              className="mg-input text-sm font-black"
              placeholder="Ej: 12"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">Nombre del paquete</label>
            <input
              type="text"
              value={form.packageLabel}
              onChange={(e) => onChange({ ...form, packageLabel: e.target.value })}
              className="mg-input text-sm font-bold"
              placeholder="Paquete, caja, docena..."
              maxLength={30}
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">Descripción / nota</label>
            <input
              type="text"
              value={form.description}
              onChange={(e) => onChange({ ...form, description: e.target.value })}
              className="mg-input text-sm font-semibold"
              placeholder="Opcional"
              maxLength={120}
            />
          </div>
        </div>

        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="mg-btn-tertiary flex-1 text-sm">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="mg-btn-primary flex-1 text-sm disabled:opacity-60">
            {saving ? 'Guardando...' : isEdit ? 'Guardar cambios' : 'Crear insumo'}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function Supplies() {
  const { businessId } = useAuth();
  const [supplies, setSupplies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (!businessId) return undefined;
    setLoading(true);
    return subscribeToSupplies(businessId, (rows) => {
      setSupplies(Array.isArray(rows) ? rows : []);
      setLoading(false);
    });
  }, [businessId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return supplies;
    return supplies.filter((s) => (
      String(s.name || '').toLowerCase().includes(q)
      || String(s.category || '').toLowerCase().includes(q)
      || String(s.description || '').toLowerCase().includes(q)
    ));
  }, [supplies, search]);

  const summary = useMemo(() => {
    const total = supplies.length;
    const low = supplies.filter((s) => Number(s.stock || 0) <= Number(s.minStock ?? 5)).length;
    const withPackage = supplies.filter((s) => Number(s.packageSize || 0) > 1).length;
    return { total, low, withPackage };
  }, [supplies]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm());
    setShowForm(true);
  }

  function openEdit(supply) {
    setEditing(supply);
    setForm({
      name: supply.name || '',
      category: supply.category || 'Insumos',
      unitLabel: supply.unitLabel || supply.unit || 'Unidad',
      stock: String(Number(supply.stock || 0)),
      minStock: String(Number(supply.minStock ?? 5)),
      packageSize: supply.packageSize ? String(supply.packageSize) : '',
      packageLabel: supply.packageLabel || 'Paquete',
      description: supply.description || '',
    });
    setShowForm(true);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const name = String(form.name || '').trim();
    if (!name) {
      setNotice({ tone: 'danger', icon: 'alerta', title: 'Falta el nombre', message: 'Escribí el nombre del insumo.' });
      return;
    }

    setSaving(true);
    try {
      const data = {
        name,
        category: String(form.category || 'Insumos').trim() || 'Insumos',
        unitLabel: String(form.unitLabel || 'Unidad').trim() || 'Unidad',
        unit: String(form.unitLabel || 'Unidad').trim() || 'Unidad',
        stock: Number(form.stock || 0),
        minStock: Number(form.minStock || 0),
        packageSize: form.packageSize ? Number(form.packageSize) : null,
        packageLabel: String(form.packageLabel || '').trim() || null,
        description: String(form.description || '').trim(),
      };
      if (editing) {
        await updateSupply(editing.id, data);
        setNotice({ tone: 'success', icon: 'ok', title: 'Insumo actualizado', message: `${name} se actualizó correctamente.` });
      } else {
        await addSupply(businessId, data);
        setNotice({ tone: 'success', icon: 'ok', title: 'Insumo creado', message: `${name} se agregó a la base de insumos.` });
      }
      setShowForm(false);
      setEditing(null);
    } catch (err) {
      console.error(err);
      setNotice({ tone: 'danger', icon: 'alerta', title: 'No se pudo guardar', message: err.message || 'Intentá de nuevo.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    setDeletingBusy(true);
    try {
      await deleteSupply(deleting.id);
      setNotice({ tone: 'success', icon: 'ok', title: 'Insumo eliminado', message: `${deleting.name} fue eliminado.` });
      setDeleting(null);
    } catch (err) {
      console.error(err);
      setNotice({ tone: 'danger', icon: 'alerta', title: 'No se pudo eliminar', message: err.message || 'Intentá de nuevo.' });
    } finally {
      setDeletingBusy(false);
    }
  }

  return (
    <div className="space-y-4 p-4">
      <PageHeader
        icon="cocina"
        eyebrow="Inventario"
        title="Insumos"
        subtitle="Base de insumos del negocio. Sus compras se registran como egresos y no aparecen como productos de venta."
        actions={(
          <button type="button" onClick={openCreate} className="mg-btn-primary inline-flex min-h-[40px] items-center gap-1.5 px-3.5 text-xs">
            <AppIcon name="agregar" size={15} />
            Nuevo insumo
          </button>
        )}
      />

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-3">
        <MetricCard label="Insumos" value={summary.total} hint="En la base" icon="cocina" tone="brand" />
        <MetricCard label="Stock bajo" value={summary.low} hint="En o bajo el mínimo" icon="alerta" tone={summary.low > 0 ? 'warning' : 'success'} />
        <MetricCard label="Con paquete" value={summary.withPackage} hint="Tienen unidades por caja/paquete" icon="paquete" tone="action" />
      </div>

      <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-3">
        <div className="relative">
          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--mg-text-muted)]">
            <AppIcon name="search" size={17} />
          </span>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar insumo por nombre, categoría o nota..."
            className="mg-input min-h-[44px] pl-10 text-sm"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex h-40 items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-[var(--mg-brand-border)] border-t-transparent" />
        </div>
      ) : filtered.length > 0 ? (
        <div className="space-y-2.5">
          {filtered.map((supply) => {
            const stock = Number(supply.stock || 0);
            const minStock = Number(supply.minStock ?? 5);
            const low = stock <= minStock;
            const pkgSize = Number(supply.packageSize || 0);
            return (
              <article key={supply.id} className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-3.5 shadow-[var(--mg-shadow-sm)]">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]">
                    <AppIcon name="cocina" size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-black text-[var(--mg-text-primary)]">{supply.name}</p>
                      <span className="rounded-full bg-[var(--mg-bg-elevated)] px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-[var(--mg-text-muted)]">
                        {supply.category || 'Insumos'}
                      </span>
                      {pkgSize > 1 && (
                        <span className="rounded-full bg-[var(--mg-accent-bg)] px-2 py-0.5 text-[9px] font-black text-[var(--mg-accent-text)]">
                          {supply.packageLabel || 'Paquete'} x{pkgSize} {supply.unitLabel || 'und.'}
                        </span>
                      )}
                      {low && (
                        <span className="rounded-full bg-[var(--mg-gold-bg)] px-2 py-0.5 text-[9px] font-black text-[var(--mg-gold-text)]">
                          Stock bajo
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] font-semibold text-[var(--mg-text-muted)]">
                      Stock: <strong className={low ? 'text-[var(--mg-gold-text)]' : 'text-[var(--mg-text-primary)]'}>{formatQty(stock)}</strong> {supply.unitLabel || 'und.'}
                      {supply.description ? ` · ${supply.description}` : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEdit(supply)}
                      aria-label={`Editar ${supply.name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--mg-border)] text-[var(--mg-text-muted)] hover:text-[var(--mg-brand-text)]"
                    >
                      <AppIcon name="editar" size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleting(supply)}
                      aria-label={`Eliminar ${supply.name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]"
                    >
                      <AppIcon name="eliminar" size={14} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon="cocina"
          title={search ? 'No encontramos ese insumo' : 'Todavía no hay insumos'}
          description={search
            ? 'Probá con otro nombre o categoría.'
            : 'Creá tu base de insumos para comprarlos en proformas sin mezclarlos con los productos de venta.'}
          action={!search ? (
            <button type="button" onClick={openCreate} className="mg-btn-primary inline-flex items-center gap-1.5 px-4 text-xs">
              <AppIcon name="agregar" size={14} />
              Crear insumo
            </button>
          ) : null}
        />
      )}

      <SupplyFormModal
        open={showForm}
        saving={saving}
        form={form}
        onChange={setForm}
        onClose={() => { if (!saving) { setShowForm(false); setEditing(null); } }}
        onSubmit={handleSubmit}
        isEdit={!!editing}
      />

      <ConfirmModal
        isOpen={!!deleting}
        onClose={() => { if (!deletingBusy) setDeleting(null); }}
        onConfirm={handleDelete}
        title="Eliminar insumo"
        message={deleting ? `"${deleting.name}" se eliminará de la base de insumos.` : ''}
        danger
        loading={deletingBusy}
        confirmText="Eliminar"
      />

      <NoticeModal notice={notice} onClose={() => setNotice(null)} />
    </div>
  );
}
