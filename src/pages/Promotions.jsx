import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useBusiness } from '../context/BusinessContext';
import {
  addPromotion,
  deletePromotion,
  subscribeToPromotions,
  updatePromotion,
} from '../services/promotions';
import { getProducts, subscribeToProducts } from '../services/products';
import { getCategories, subscribeToCategories } from '../services/categories';
import { isPromotionWithinSchedule, promotionSummary } from '../utils/promotionEngine';
import { formatBs } from '../utils/currency';
import { AppIcon } from '../components/icons';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import MetricCard from '../components/ui/MetricCard';
import NoticeModal from '../components/NoticeModal';
import { ConfirmModal } from '../components/settings/ConfirmModal';

const DAY_OPTIONS = [
  { value: 1, label: 'Lun' },
  { value: 2, label: 'Mar' },
  { value: 3, label: 'Mié' },
  { value: 4, label: 'Jue' },
  { value: 5, label: 'Vie' },
  { value: 6, label: 'Sáb' },
  { value: 0, label: 'Dom' },
];

const TYPE_LABELS = {
  percent: 'Descuento %',
  amount: 'Monto fijo',
  bxgy: 'Lleva N paga M',
  combo: 'Combo',
};

const SCOPE_LABELS = {
  product: 'Productos',
  category: 'Categorías',
  sale: 'Toda la venta',
  combo: 'Combo',
};

const STATUS_TONES = {
  success: 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]',
  warning: 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]',
  danger: 'border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]',
  neutral: 'border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)]',
};

function toLocalInput(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fromLocalInput(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function promotionStatus(promo, now = new Date()) {
  if (!promo.active) return { label: 'Pausada', tone: 'neutral' };
  const endsAt = promo.endsAt ? new Date(promo.endsAt) : null;
  if (endsAt && !Number.isNaN(endsAt.getTime()) && now > endsAt) {
    return { label: 'Vencida', tone: 'danger' };
  }
  const startsAt = promo.startsAt ? new Date(promo.startsAt) : null;
  if (startsAt && !Number.isNaN(startsAt.getTime()) && now < startsAt) {
    return { label: 'Programada', tone: 'warning' };
  }
  if (isPromotionWithinSchedule(promo, now)) return { label: 'En curso', tone: 'success' };
  return { label: 'Fuera de horario', tone: 'neutral' };
}

function describeSchedule(promo) {
  const parts = [];
  if (promo.daysOfWeek?.length) {
    parts.push(promo.daysOfWeek
      .slice()
      .sort((a, b) => ((a || 7) - (b || 7)))
      .map((d) => DAY_OPTIONS.find((opt) => opt.value === Number(d))?.label)
      .filter(Boolean)
      .join(' · '));
  }
  if (promo.startTime || promo.endTime) {
    parts.push(`${promo.startTime || '00:00'} a ${promo.endTime || '23:59'}`);
  }
  if (promo.startsAt) {
    parts.push(`desde ${new Date(promo.startsAt).toLocaleDateString('es-BO')}`);
  }
  if (promo.endsAt) {
    parts.push(`hasta ${new Date(promo.endsAt).toLocaleDateString('es-BO')}`);
  }
  return parts.join(' · ');
}

function describeConditions(promo) {
  const parts = [];
  if (Number(promo.minQty) > 0) parts.push(`mín. ${promo.minQty} unidades`);
  if (Number(promo.minSubtotal) > 0) parts.push(`compra mín. ${formatBs(promo.minSubtotal)}`);
  if (Number(promo.priority) !== 0) parts.push(`prioridad ${promo.priority}`);
  if (promo.stackable) parts.push('acumulable');
  return parts.join(' · ');
}

function targetLabel(promo, products) {
  if (promo.type === 'combo') {
    const names = (promo.components || [])
      .map((component) => {
        const product = products.find((p) => p.id === component.productId);
        return product ? `${component.qty}× ${product.name}` : null;
      })
      .filter(Boolean);
    return names.join(' + ');
  }
  if (promo.scope === 'sale') return 'Toda la venta';
  if (promo.scope === 'category') return (promo.targetIds || []).join(' · ');
  const names = (promo.targetIds || [])
    .map((id) => products.find((p) => p.id === id)?.name)
    .filter(Boolean);
  return names.slice(0, 3).join(' · ') + (names.length > 3 ? ` +${names.length - 3}` : '');
}

function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${checked ? 'bg-[var(--mg-success-text)]' : 'bg-[var(--mg-border-hover)]'}`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : 'translate-x-0.5'}`}
      />
    </button>
  );
}

function PromotionCard({ promo, products, onEdit, onDelete, onToggle, toggling }) {
  const status = promotionStatus(promo);
  const schedule = describeSchedule(promo);
  const conditions = describeConditions(promo);
  const target = targetLabel(promo, products);
  return (
    <article className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-sm)]">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]">
          <AppIcon name={promo.type === 'combo' ? 'paquete' : 'etiqueta'} size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="truncate text-sm font-black text-[var(--mg-text-primary)]">{promo.name}</h3>
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-black ${STATUS_TONES[status.tone]}`}>
              {status.label}
            </span>
          </div>
          {promo.description ? (
            <p className="mt-0.5 line-clamp-2 text-[11px] font-medium text-[var(--mg-text-muted)]">{promo.description}</p>
          ) : null}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-[var(--mg-accent-bg)] px-2 py-0.5 text-[10px] font-black text-[var(--mg-accent-text)]">
              {TYPE_LABELS[promo.type] || promo.type} · {promotionSummary(promo)}
            </span>
            <span className="rounded-full bg-[var(--mg-bg-elevated)] px-2 py-0.5 text-[10px] font-bold text-[var(--mg-text-secondary)]">
              {SCOPE_LABELS[promo.scope] || promo.scope}
            </span>
          </div>
        </div>
        <Toggle
          checked={promo.active}
          onChange={() => onToggle(promo)}
          label={promo.active ? 'Pausar promoción' : 'Activar promoción'}
        />
      </div>

      <div className="mt-3 space-y-1.5 rounded-xl bg-[var(--mg-bg-elevated)] p-2.5 text-[11px] font-semibold text-[var(--mg-text-secondary)]">
        {target ? (
          <p className="flex items-start gap-1.5">
            <AppIcon name="etiqueta" size={12} color="var(--mg-text-muted)" />
            <span className="min-w-0 flex-1">{target}</span>
          </p>
        ) : null}
        {schedule ? (
          <p className="flex items-start gap-1.5">
            <AppIcon name="reloj" size={12} color="var(--mg-text-muted)" />
            <span className="min-w-0 flex-1">{schedule}</span>
          </p>
        ) : null}
        {conditions ? (
          <p className="flex items-start gap-1.5">
            <AppIcon name="check" size={12} color="var(--mg-text-muted)" />
            <span className="min-w-0 flex-1">{conditions}</span>
          </p>
        ) : null}
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--mg-separator)] pt-3">
        <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">
          {promo.active ? 'Se aplica sola en la caja' : 'No se aplica'}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onEdit(promo)}
            className="flex min-h-[34px] items-center gap-1.5 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 text-[11px] font-bold text-[var(--mg-text-primary)] transition-all active:scale-95"
          >
            <AppIcon name="editar" size={13} />
            Editar
          </button>
          <button
            type="button"
            onClick={() => onDelete(promo)}
            disabled={toggling}
            className="flex min-h-[34px] items-center gap-1.5 rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-2.5 text-[11px] font-bold text-[var(--mg-danger)] transition-all active:scale-95 disabled:opacity-50"
          >
            <AppIcon name="eliminar" size={13} />
            Eliminar
          </button>
        </div>
      </div>
    </article>
  );
}

function ProductPicker({ products, selected, onToggle, query, setQuery, emptyLabel }) {
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return products
      .filter((p) => !term || p.name.toLowerCase().includes(term) || (p.brand || '').toLowerCase().includes(term))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'))
      .slice(0, 60);
  }, [products, query]);

  return (
    <div className="space-y-2">
      <div className="relative">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar producto…"
          className="mg-input py-2 pr-9 text-xs font-medium"
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--mg-text-muted)]">
          <AppIcon name="search" size={14} />
        </span>
      </div>
      <div className="max-h-44 overflow-y-auto rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-1.5">
        {filtered.length === 0 ? (
          <p className="px-2 py-3 text-center text-[11px] font-semibold text-[var(--mg-text-muted)]">
            {emptyLabel || 'Sin productos para mostrar.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {filtered.map((product) => {
              const isSelected = selected.includes(product.id);
              return (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => onToggle(product.id)}
                  className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] font-semibold transition-colors ${
                    isSelected
                      ? 'bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]'
                      : 'text-[var(--mg-text-secondary)] hover:bg-[var(--mg-bg-surface)]'
                  }`}
                >
                  <span className="min-w-0 flex-1 truncate">{product.name}</span>
                  <span className="shrink-0 tabular-nums text-[10px] opacity-70">{formatBs(product.price)}</span>
                  {isSelected ? <AppIcon name="check" size={12} /> : null}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function PromotionForm({ promotion, kind, products, categories, onClose, onSave, saving }) {
  const isEdit = !!promotion;
  const isCombo = (promotion?.type || kind) === 'combo';
  const [form, setForm] = useState(() => ({
    name: promotion?.name || '',
    description: promotion?.description || '',
    type: promotion?.type || (isCombo ? 'combo' : 'percent'),
    scope: promotion?.scope || (isCombo ? 'combo' : 'product'),
    targetIds: promotion?.targetIds || [],
    value: promotion?.value !== undefined && promotion?.value !== null ? String(promotion.value) : '',
    minQty: promotion?.minQty ? String(promotion.minQty) : '',
    minSubtotal: promotion?.minSubtotal ? String(promotion.minSubtotal) : '',
    buyQty: promotion?.buyQty ? String(promotion.buyQty) : '',
    payQty: promotion?.payQty !== undefined && promotion?.payQty !== null ? String(promotion.payQty) : '',
    components: promotion?.components || [],
    comboPrice: promotion?.comboPrice !== undefined && promotion?.comboPrice !== null ? String(promotion.comboPrice) : '',
    startsAt: toLocalInput(promotion?.startsAt),
    endsAt: toLocalInput(promotion?.endsAt),
    daysOfWeek: promotion?.daysOfWeek || [],
    startTime: promotion?.startTime || '',
    endTime: promotion?.endTime || '',
    active: promotion ? promotion.active !== false : true,
    priority: promotion?.priority ? String(promotion.priority) : '0',
    stackable: !!promotion?.stackable,
  }));
  const [error, setError] = useState('');
  const [productQuery, setProductQuery] = useState('');
  const [componentQuery, setComponentQuery] = useState('');

  const comboType = form.type === 'combo';
  const categoryOptions = useMemo(() => {
    const set = new Set([...(categories || [])]);
    products.forEach((p) => {
      if (p.category) set.add(p.category);
      if (p.subcategory) set.add(String(p.subcategory).trim());
    });
    return Array.from(set).filter(Boolean).sort((a, b) => a.localeCompare(b, 'es'));
  }, [categories, products]);

  function setField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setError('');
  }

  function toggleTarget(id) {
    setForm((prev) => ({
      ...prev,
      targetIds: prev.targetIds.includes(id)
        ? prev.targetIds.filter((value) => value !== id)
        : [...prev.targetIds, id],
    }));
    setError('');
  }

  function toggleDay(day) {
    setForm((prev) => ({
      ...prev,
      daysOfWeek: prev.daysOfWeek.includes(day)
        ? prev.daysOfWeek.filter((value) => value !== day)
        : [...prev.daysOfWeek, day].sort((a, b) => a - b),
    }));
  }

  function addComponent(productId) {
    setForm((prev) => {
      const exists = prev.components.find((component) => component.productId === productId);
      if (exists) {
        return {
          ...prev,
          components: prev.components.map((component) => (
            component.productId === productId
              ? { ...component, qty: Math.max(1, Math.floor(Number(component.qty) || 0)) + 1 }
              : component
          )),
        };
      }
      return { ...prev, components: [...prev.components, { productId, qty: 1 }] };
    });
    setError('');
  }

  function updateComponentQty(productId, qty) {
    setForm((prev) => ({
      ...prev,
      components: prev.components.map((component) => (
        component.productId === productId ? { ...component, qty } : component
      )),
    }));
    setError('');
  }

  function normalizeComponentQty(productId) {
    setForm((prev) => ({
      ...prev,
      components: prev.components.map((component) => (
        component.productId === productId
          ? { ...component, qty: Math.max(1, Math.floor(Number(component.qty) || 1)) }
          : component
      )),
    }));
  }

  function removeComponent(productId) {
    setForm((prev) => ({
      ...prev,
      components: prev.components.filter((component) => component.productId !== productId),
    }));
  }

  const comboRegular = useMemo(() => form.components.reduce((sum, component) => {
    const product = products.find((p) => p.id === component.productId);
    return sum + Number(product?.price || 0) * Number(component.qty || 0);
  }, 0), [form.components, products]);

  const comboPriceNumber = Number(form.comboPrice || 0);

  function validate() {
    if (!form.name.trim()) return 'Poné un nombre para reconocer la promoción.';
    if (comboType) {
      if (form.components.length === 0) return 'Agregá al menos un producto al combo.';
      if (!(comboPriceNumber > 0)) return 'El precio del combo debe ser mayor a cero.';
      if (comboRegular > 0 && comboPriceNumber >= comboRegular) {
        return 'El precio del combo debe ser menor al precio normal de sus productos.';
      }
    } else {
      if (form.scope !== 'sale' && form.targetIds.length === 0) {
        return form.scope === 'product'
          ? 'Elegí al menos un producto para el descuento.'
          : 'Elegí al menos una categoría para el descuento.';
      }
      if (form.type === 'percent') {
        const value = Number(form.value);
        if (!(value > 0) || value > 100) return 'El porcentaje debe estar entre 1 y 100.';
      }
      if (form.type === 'amount') {
        if (!(Number(form.value) > 0)) return 'El monto del descuento debe ser mayor a cero.';
      }
      if (form.type === 'bxgy') {
        const buy = Number(form.buyQty);
        const pay = Number(form.payQty);
        if (!(buy >= 2)) return 'La cantidad a llevar debe ser 2 o más.';
        if (!(pay >= 0) || pay >= buy) return 'La cantidad a pagar debe ser menor a la cantidad a llevar.';
      }
    }
    if (form.startsAt && form.endsAt) {
      const start = new Date(form.startsAt);
      const end = new Date(form.endsAt);
      if (start.getTime() > end.getTime()) return 'La fecha de fin no puede ser anterior al inicio.';
    }
    if (form.startTime && form.endTime && form.startTime === form.endTime) {
      return 'La hora de inicio y fin no pueden ser iguales.';
    }
    return '';
  }

  function handleSubmit(event) {
    event.preventDefault();
    const message = validate();
    if (message) {
      setError(message);
      return;
    }
    const discountType = comboType ? 'combo' : form.type;
    onSave({
      name: form.name.trim(),
      description: form.description.trim(),
      type: discountType,
      scope: comboType ? 'combo' : form.scope,
      targetIds: comboType || form.scope === 'sale' ? [] : form.targetIds,
      value: discountType === 'percent' || discountType === 'amount' ? Number(form.value || 0) : 0,
      minQty: Number(form.minQty || 0),
      minSubtotal: Number(form.minSubtotal || 0),
      buyQty: discountType === 'bxgy' ? Number(form.buyQty || 0) : 0,
      payQty: discountType === 'bxgy' ? Number(form.payQty || 0) : 0,
      components: comboType
        ? form.components.map((component) => ({
          productId: component.productId,
          qty: Math.max(1, Math.floor(Number(component.qty) || 1)),
        }))
        : [],
      comboPrice: comboType ? comboPriceNumber : null,
      startsAt: fromLocalInput(form.startsAt),
      endsAt: fromLocalInput(form.endsAt),
      daysOfWeek: form.daysOfWeek,
      startTime: form.startTime || '',
      endTime: form.endTime || '',
      active: form.active,
      priority: Number(form.priority || 0),
      stackable: !comboType && !!form.stackable,
    });
  }

  const filteredComponents = useMemo(() => {
    const term = componentQuery.trim().toLowerCase();
    return products
      .filter((p) => !term || p.name.toLowerCase().includes(term) || (p.brand || '').toLowerCase().includes(term))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'))
      .slice(0, 12);
  }, [products, componentQuery]);

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/45 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] shadow-xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--mg-separator)] px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[var(--mg-text-muted)]">
              {isCombo ? 'Combo' : 'Descuento'}
            </p>
            <h2 className="truncate text-lg font-black tracking-tight text-[var(--mg-text-primary)]">
              {isEdit ? 'Editar promoción' : (isCombo ? 'Nuevo combo' : 'Nuevo descuento')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)]"
          >
            <AppIcon name="cerrar" size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          <div className="space-y-2.5">
            <label className="block">
              <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">Nombre</span>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setField('name', e.target.value)}
                placeholder={isCombo ? 'Ej: Combo desayuno' : 'Ej: Martes 2x1 en gaseosas'}
                maxLength={80}
                className="mg-input py-2.5 text-sm font-semibold"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">Descripción (opcional)</span>
              <textarea
                value={form.description}
                onChange={(e) => setField('description', e.target.value)}
                rows={2}
                maxLength={200}
                placeholder="Contale al equipo cuándo aplica."
                className="mg-input resize-none py-2 text-xs font-medium"
              />
            </label>
          </div>

          {!comboType ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">Tipo de descuento</span>
                <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-1">
                  {[
                    { id: 'percent', label: '%' },
                    { id: 'amount', label: 'Bs' },
                    { id: 'bxgy', label: 'NxM' },
                  ].map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setField('type', option.id)}
                      className={`min-h-[34px] rounded-lg text-xs font-black transition-all ${
                        form.type === option.id
                          ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)]'
                          : 'text-[var(--mg-text-secondary)]'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">Alcance</span>
                <select
                  value={form.scope}
                  onChange={(e) => setField('scope', e.target.value)}
                  className="mg-input py-2.5 text-sm font-semibold"
                >
                  <option value="product">Productos específicos</option>
                  <option value="category">Categorías</option>
                  <option value="sale">Toda la venta</option>
                </select>
              </div>
            </div>
          ) : null}

          {!comboType && form.scope === 'product' ? (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">
                  Productos ({form.targetIds.length})
                </span>
                {form.targetIds.length > 0 ? (
                  <button type="button" onClick={() => setField('targetIds', [])} className="text-[10px] font-bold text-[var(--mg-danger)]">
                    Limpiar
                  </button>
                ) : null}
              </div>
              <ProductPicker
                products={products}
                selected={form.targetIds}
                onToggle={toggleTarget}
                query={productQuery}
                setQuery={setProductQuery}
              />
            </div>
          ) : null}

          {!comboType && form.scope === 'category' ? (
            <div>
              <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">
                Categorías ({form.targetIds.length})
              </span>
              <div className="flex flex-wrap gap-1.5">
                {categoryOptions.map((category) => {
                  const selected = form.targetIds.includes(category);
                  return (
                    <button
                      key={category}
                      type="button"
                      onClick={() => toggleTarget(category)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition-all ${
                        selected
                          ? 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]'
                          : 'border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)]'
                      }`}
                    >
                      {category}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {!comboType && form.type === 'percent' ? (
            <label className="block">
              <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">Porcentaje de descuento</span>
              <div className="relative">
                <input
                  type="number"
                  min="1"
                  max="100"
                  step="any"
                  inputMode="decimal"
                  value={form.value}
                  onChange={(e) => setField('value', e.target.value)}
                  placeholder="Ej: 15"
                  className="mg-input py-2.5 pr-9 text-right text-sm font-black"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-black text-[var(--mg-text-muted)]">%</span>
              </div>
            </label>
          ) : null}

          {!comboType && form.type === 'amount' ? (
            <label className="block">
              <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">
                Monto fijo por unidad
              </span>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-black text-[var(--mg-text-muted)]">Bs</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  inputMode="decimal"
                  value={form.value}
                  onChange={(e) => setField('value', e.target.value)}
                  placeholder="Ej: 5"
                  className="mg-input py-2.5 pl-9 text-right text-sm font-black"
                />
              </div>
            </label>
          ) : null}

          {!comboType && form.type === 'bxgy' ? (
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">Lleva</span>
                <input
                  type="number"
                  min="2"
                  step="1"
                  value={form.buyQty}
                  onChange={(e) => setField('buyQty', e.target.value)}
                  placeholder="2"
                  className="mg-input py-2.5 text-right text-sm font-black"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">Paga</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={form.payQty}
                  onChange={(e) => setField('payQty', e.target.value)}
                  placeholder="1"
                  className="mg-input py-2.5 text-right text-sm font-black"
                />
              </label>
              <p className="col-span-2 text-[11px] font-medium text-[var(--mg-text-muted)]">
                Ejemplo: lleva 2 paga 1 = el segundo sale gratis. Se repite por cada grupo completo.
              </p>
            </div>
          ) : null}

          {comboType ? (
            <div className="space-y-3">
              <div>
                <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">
                  Productos del combo
                </span>
                <div className="rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-2.5">
                  {form.components.length === 0 ? (
                    <p className="py-2 text-center text-[11px] font-semibold text-[var(--mg-text-muted)]">
                      Todavía no agregaste productos.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {form.components.map((component) => {
                        const product = products.find((p) => p.id === component.productId);
                        return (
                          <li key={component.productId} className="flex items-center gap-2">
                            <span className="min-w-0 flex-1 truncate text-[11px] font-bold text-[var(--mg-text-primary)]">
                              {product?.name || 'Producto eliminado'}
                            </span>
                            <input
                              type="number"
                              min="1"
                              step="1"
                              inputMode="numeric"
                              value={component.qty}
                              onChange={(e) => updateComponentQty(component.productId, e.target.value)}
                              onBlur={() => normalizeComponentQty(component.productId)}
                              className="w-14 rounded-lg border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-1 py-1 text-center text-[11px] font-black"
                              aria-label={`Cantidad de ${product?.name || 'producto'}`}
                            />
                            <span className="w-16 shrink-0 text-right text-[10px] font-semibold tabular-nums text-[var(--mg-text-muted)]">
                              {formatBs((product?.price || 0) * (Number(component.qty) || 0))}
                            </span>
                            <button
                              type="button"
                              onClick={() => removeComponent(component.productId)}
                              aria-label={`Quitar ${product?.name || 'producto'}`}
                              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--mg-text-muted)] hover:bg-[var(--mg-danger-bg)] hover:text-[var(--mg-danger)]"
                            >
                              <AppIcon name="cerrar" size={12} />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <div className="mt-2 border-t border-[var(--mg-separator)] pt-2">
                    <input
                      type="text"
                      value={componentQuery}
                      onChange={(e) => setComponentQuery(e.target.value)}
                      placeholder="Buscar producto para agregar…"
                      className="mg-input mb-1.5 py-1.5 text-xs font-medium"
                    />
                    <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">
                      {filteredComponents.map((product) => (
                        <button
                          key={product.id}
                          type="button"
                          onClick={() => addComponent(product.id)}
                          className="rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-2 py-1 text-[10px] font-bold text-[var(--mg-text-secondary)] transition-colors hover:border-[var(--mg-accent-border)] hover:text-[var(--mg-accent-text)]"
                        >
                          + {product.name}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">
                    Precio del combo
                  </span>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-black text-[var(--mg-text-muted)]">Bs</span>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      value={form.comboPrice}
                      onChange={(e) => setField('comboPrice', e.target.value)}
                      placeholder="Ej: 35"
                      className="mg-input py-2.5 pl-9 text-right text-sm font-black"
                    />
                  </div>
                </label>
                <div className="rounded-xl border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] p-3">
                  <p className="text-[10px] font-black uppercase tracking-[0.12em] text-[var(--mg-success-text)]">
                    Precio normal {formatBs(comboRegular)}
                  </p>
                  <p className="mt-0.5 text-sm font-black text-[var(--mg-success-text)]">
                    Ahorro {formatBs(Math.max(0, comboRegular - comboPriceNumber))} por combo
                  </p>
                </div>
              </div>
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">
                Compra mínima (Bs)
              </span>
              <input
                type="number"
                min="0"
                step="1"
                value={form.minSubtotal}
                onChange={(e) => setField('minSubtotal', e.target.value)}
                placeholder="Sin mínimo"
                className="mg-input py-2.5 text-right text-sm font-semibold"
              />
            </label>
            {!comboType ? (
              <label className="block">
                <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">
                  Cantidad mínima
                </span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={form.minQty}
                  onChange={(e) => setField('minQty', e.target.value)}
                  placeholder="Sin mínimo por línea"
                  className="mg-input py-2.5 text-right text-sm font-semibold"
                />
              </label>
            ) : (
              <div className="rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-2.5">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">
                  Detección automática
                </p>
                <p className="mt-0.5 text-[11px] font-medium text-[var(--mg-text-muted)]">
                  El combo se aplica cuando el carrito tiene todos sus productos.
                </p>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-3">
            <p className="mb-2 flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">
              <AppIcon name="calendario" size={13} />
              Vigencia y horario
            </p>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-[var(--mg-text-secondary)]">Desde</span>
                <input
                  type="datetime-local"
                  value={form.startsAt}
                  onChange={(e) => setField('startsAt', e.target.value)}
                  className="mg-input py-2 text-xs font-medium"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-[var(--mg-text-secondary)]">Hasta</span>
                <input
                  type="datetime-local"
                  value={form.endsAt}
                  onChange={(e) => setField('endsAt', e.target.value)}
                  className="mg-input py-2 text-xs font-medium"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-[var(--mg-text-secondary)]">Desde hora</span>
                <input
                  type="time"
                  value={form.startTime}
                  onChange={(e) => setField('startTime', e.target.value)}
                  className="mg-input py-2 text-xs font-medium"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-[var(--mg-text-secondary)]">Hasta hora</span>
                <input
                  type="time"
                  value={form.endTime}
                  onChange={(e) => setField('endTime', e.target.value)}
                  className="mg-input py-2 text-xs font-medium"
                />
              </label>
            </div>
            <div className="mt-2.5">
              <span className="mb-1 block text-[10px] font-bold text-[var(--mg-text-secondary)]">Días (vacío = todos)</span>
              <div className="flex flex-wrap gap-1">
                {DAY_OPTIONS.map((day) => {
                  const selected = form.daysOfWeek.includes(day.value);
                  return (
                    <button
                      key={day.value}
                      type="button"
                      onClick={() => toggleDay(day.value)}
                      className={`rounded-lg border px-2 py-1 text-[10px] font-black transition-all ${
                        selected
                          ? 'border-[var(--mg-brand-border)] bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)]'
                          : 'border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-[var(--mg-text-secondary)]'
                      }`}
                    >
                      {day.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {!comboType ? (
            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">
                  Prioridad
                </span>
                <input
                  type="number"
                  step="1"
                  value={form.priority}
                  onChange={(e) => setField('priority', e.target.value)}
                  className="mg-input py-2 text-sm font-semibold"
                />
                <span className="mt-0.5 block text-[10px] font-medium text-[var(--mg-text-muted)]">
                  Desempata cuando dos promociones dan el mismo ahorro.
                </span>
              </label>
              <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-3 py-2">
                <span>
                  <span className="block text-xs font-black text-[var(--mg-text-primary)]">Acumulable</span>
                  <span className="block text-[10px] font-medium text-[var(--mg-text-muted)]">Se suma a otras acumulables.</span>
                </span>
                <Toggle
                  checked={form.stackable}
                  onChange={(value) => setField('stackable', value)}
                  label="Promoción acumulable"
                />
              </label>
            </div>
          ) : null}

          <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-3 py-2">
            <span>
              <span className="block text-xs font-black text-[var(--mg-text-primary)]">Activa</span>
              <span className="block text-[10px] font-medium text-[var(--mg-text-muted)]">
                Si está apagada no se aplica en la caja.
              </span>
            </span>
            <Toggle checked={form.active} onChange={(value) => setField('active', value)} label="Promoción activa" />
          </label>

          {error ? (
            <p className="flex items-start gap-1.5 rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] p-2.5 text-[11px] font-bold text-[var(--mg-danger)]">
              <AppIcon name="alerta" size={14} color="var(--mg-danger)" />
              <span>{error}</span>
            </p>
          ) : null}

          <div className="sticky bottom-0 -mx-4 flex items-center gap-2 border-t border-[var(--mg-separator)] bg-[var(--mg-bg-surface)] px-4 py-3 sm:-mx-5 sm:px-5">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-[44px] rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-4 text-xs font-bold text-[var(--mg-text-primary)] active:scale-95 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--mg-brand)] px-4 text-xs font-black text-[var(--mg-brand-contrast)] active:scale-95 disabled:opacity-60"
            >
              {saving ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              ) : (
                <>
                  <AppIcon name="guardar" size={14} />
                  {isEdit ? 'Guardar cambios' : 'Crear promoción'}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function Promotions() {
  const { businessId, user } = useAuth();
  const { business } = useBusiness();
  const [promotions, setPromotions] = useState([]);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('discount');
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [togglingId, setTogglingId] = useState(null);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (!businessId) return undefined;
    let active = true;
    Promise.all([getProducts(businessId), getCategories(businessId)])
      .then(([productRows, categoryRows]) => {
        if (!active) return;
        setProducts(productRows);
        setCategories(categoryRows || []);
      })
      .catch((err) => console.error(err));
    const unsubProducts = subscribeToProducts(businessId, setProducts);
    const unsubCategories = subscribeToCategories(businessId, setCategories);
    const unsubPromotions = subscribeToPromotions(businessId, (rows) => {
      setPromotions(rows);
      setLoading(false);
    });
    return () => {
      active = false;
      unsubProducts?.();
      unsubCategories?.();
      unsubPromotions?.();
    };
  }, [businessId]);

  const discountPromotions = useMemo(
    () => promotions.filter((promo) => promo.type !== 'combo'),
    [promotions]
  );
  const comboPromotions = useMemo(
    () => promotions.filter((promo) => promo.type === 'combo'),
    [promotions]
  );
  const liveCount = promotions.filter((promo) => isPromotionWithinSchedule(promo)).length;

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const source = tab === 'combo' ? comboPromotions : discountPromotions;
    if (!term) return source;
    return source.filter((promo) => (
      promo.name.toLowerCase().includes(term)
      || (promo.description || '').toLowerCase().includes(term)
    ));
  }, [tab, discountPromotions, comboPromotions, search]);

  function openNew() {
    setEditing(null);
    setShowForm(true);
  }

  function openEdit(promo) {
    setEditing(promo);
    setShowForm(true);
  }

  function closeForm() {
    if (saving) return;
    setShowForm(false);
    setEditing(null);
  }

  async function handleSave(payload) {
    if (!businessId || !user?.uid) return;
    setSaving(true);
    try {
      if (editing) {
        await updatePromotion(businessId, user.uid, editing.id, payload);
      } else {
        await addPromotion(businessId, user.uid, payload);
      }
      setShowForm(false);
      setEditing(null);
      setNotice({
        tone: 'success',
        icon: 'check',
        title: editing ? 'Promoción actualizada' : 'Promoción creada',
        message: 'Se aplica automáticamente en la caja cuando corresponde.',
      });
    } catch (err) {
      console.error(err);
      setNotice({
        tone: 'danger',
        icon: 'alerta',
        title: 'No se pudo guardar',
        message: err?.message || 'Intentá nuevamente en unos segundos.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(promo) {
    if (!businessId || !user?.uid || togglingId) return;
    setTogglingId(promo.id);
    try {
      await updatePromotion(businessId, user.uid, promo.id, { ...promo, active: !promo.active });
    } catch (err) {
      console.error(err);
      setNotice({
        tone: 'danger',
        icon: 'alerta',
        title: 'No se pudo cambiar el estado',
        message: err?.message || 'Intentá nuevamente.',
      });
    } finally {
      setTogglingId(null);
    }
  }

  async function handleDelete() {
    if (!deleting || !businessId || !user?.uid) return;
    setDeletingBusy(true);
    try {
      await deletePromotion(businessId, user.uid, deleting.id);
      setDeleting(null);
      setNotice({ tone: 'success', icon: 'check', title: 'Promoción eliminada', message: 'Ya no se aplicará en la caja.' });
    } catch (err) {
      console.error(err);
      setNotice({
        tone: 'danger',
        icon: 'alerta',
        title: 'No se pudo eliminar',
        message: err?.message || 'Intentá nuevamente.',
      });
    } finally {
      setDeletingBusy(false);
    }
  }

  const businessName = business?.name || 'tu negocio';

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 pb-28 sm:p-6">
      <PageHeader
        icon="etiqueta"
        eyebrow="Gestión"
        title="Promociones y combos"
        subtitle={`Descuentos automáticos para ${businessName}. Se aplican solos al agregar productos al carrito.`}
        actions={(
          <button
            type="button"
            onClick={openNew}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--mg-brand)] px-3 text-xs font-black text-[var(--mg-brand-contrast)] active:scale-95"
          >
            <AppIcon name="agregar" size={15} />
            Nueva
          </button>
        )}
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <MetricCard label="En curso" value={liveCount} hint="Aplicándose ahora" icon="rayo" tone="success" />
        <MetricCard label="Descuentos" value={discountPromotions.length} hint="Producto, categoría o venta" icon="etiqueta" tone="action" />
        <MetricCard label="Combos" value={comboPromotions.length} hint="Paquetes a precio especial" icon="paquete" tone="brand" />
        <MetricCard label="Total" value={promotions.length} hint="Configuradas" icon="reportes" tone="neutral" />
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-1 sm:w-80">
          <button
            type="button"
            onClick={() => setTab('discount')}
            className={`min-h-[36px] rounded-lg text-xs font-black transition-all ${
              tab === 'discount'
                ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)]'
                : 'text-[var(--mg-text-secondary)]'
            }`}
          >
            Descuentos ({discountPromotions.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('combo')}
            className={`min-h-[36px] rounded-lg text-xs font-black transition-all ${
              tab === 'combo'
                ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)]'
                : 'text-[var(--mg-text-secondary)]'
            }`}
          >
            Combos ({comboPromotions.length})
          </button>
        </div>
        <div className="relative sm:w-72">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar promoción…"
            className="mg-input py-2 pr-9 text-xs font-medium"
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--mg-text-muted)]">
            <AppIcon name="search" size={14} />
          </span>
        </div>
      </div>

      {loading ? (
        <div className="grid gap-3 md:grid-cols-2">
          {[0, 1].map((index) => (
            <div key={index} className="h-44 animate-pulse rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)]" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={tab === 'combo' ? 'paquete' : 'etiqueta'}
          title={tab === 'combo' ? 'Todavía no hay combos' : 'Todavía no hay descuentos'}
          description={tab === 'combo'
            ? 'Armá un paquete de productos a precio especial y se detecta solo en el carrito.'
            : 'Creá un descuento por producto, categoría o sobre toda la venta. Se aplica automáticamente.'}
          action={(
            <button
              type="button"
              onClick={openNew}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--mg-brand)] px-4 text-xs font-black text-[var(--mg-brand-contrast)] active:scale-95"
            >
              <AppIcon name="agregar" size={15} />
              {tab === 'combo' ? 'Crear combo' : 'Crear descuento'}
            </button>
          )}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filtered.map((promo) => (
            <PromotionCard
              key={promo.id}
              promo={promo}
              products={products}
              onEdit={openEdit}
              onDelete={setDeleting}
              onToggle={handleToggle}
              toggling={togglingId === promo.id}
            />
          ))}
        </div>
      )}

      <div className="rounded-2xl border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] p-4">
        <p className="flex items-start gap-2 text-[11px] font-semibold leading-relaxed text-[var(--mg-text-secondary)]">
          <AppIcon name="ayuda" size={15} color="var(--mg-accent-text)" />
          <span>
            Las promociones se aplican automáticamente al agregar productos al carrito.
            Si dos descuentos no son acumulables, la caja elige el que más ahorra.
            Los combos consumen unidades de sus productos y el ahorro queda registrado en la venta y en el ticket.
          </span>
        </p>
      </div>

      {showForm ? (
        <PromotionForm
          key={editing?.id || `new-${tab}`}
          promotion={editing}
          kind={tab === 'combo' ? 'combo' : 'discount'}
          products={products}
          categories={categories}
          onClose={closeForm}
          onSave={handleSave}
          saving={saving}
        />
      ) : null}

      <ConfirmModal
        isOpen={!!deleting}
        onClose={() => { if (!deletingBusy) setDeleting(null); }}
        onConfirm={handleDelete}
        title="Eliminar promoción"
        message={deleting ? `¿Eliminar "${deleting.name}"? Dejará de aplicarse en la caja.` : ''}
        confirmText="Eliminar"
        danger
        loading={deletingBusy}
      />

      <NoticeModal notice={notice} onClose={() => setNotice(null)} />
    </div>
  );
}
