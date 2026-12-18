import { useState, useEffect, useMemo } from 'react';
import {
  Banknote,
  Lock,
  Plus,
  Receipt,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ConfirmModal } from '../settings/ConfirmModal';
import NoticeModal from '../NoticeModal';
import { formatBs } from '../../utils/currency';
import { clampNumberInput, blockInvalidNumberKeys } from '../../utils/numberInput';
import {
  CAJA_CHICA_ABONO_TYPE,
  addCajaChica,
  calculateCajaChicaBalance,
  deleteCajaChica,
  isCajaChicaAbono,
  isCajaChicaExpense,
  subscribeCajaChica,
} from '../../services/cajaChica';

function toDate(value) {
  const date = value?.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatTime(value, includeDate = false) {
  const date = toDate(value);
  if (!date) return '—';
  if (includeDate) {
    return date.toLocaleString('es-BO', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return date.toLocaleTimeString('es-BO', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isSameLocalDay(date, ref) {
  return date.getFullYear() === ref.getFullYear()
    && date.getMonth() === ref.getMonth()
    && date.getDate() === ref.getDate();
}

const PERIOD_FILTERS = [
  { id: 'today', label: 'Hoy' },
  { id: '7d', label: '7 días' },
  { id: 'all', label: 'Todo' },
];

function KpiCard({ label, value, subtitle, Icon, iconClass }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-5 shadow-[var(--mg-shadow-sm)]">
      <div className="min-w-0">
        <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--mg-text-muted)]">
          {label}
        </p>
        <p className="mt-2 truncate text-2xl font-black tracking-tight tabular-nums text-[var(--mg-text-primary)] sm:text-[26px]">
          {value}
        </p>
        <p className="mt-1 truncate text-xs font-medium text-[var(--mg-text-muted)]">
          {subtitle}
        </p>
      </div>
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconClass}`}>
        <Icon className="h-5 w-5" />
      </span>
    </div>
  );
}

export default function CajaChicaPanel() {
  const { businessId, role, sellerName, user } = useAuth();
  const isOwner = role !== 'cashier';

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const [expenseConcept, setExpenseConcept] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [savingExpense, setSavingExpense] = useState(false);

  const [abonoAmount, setAbonoAmount] = useState('');
  const [savingAbono, setSavingAbono] = useState(false);

  const [deleting, setDeleting] = useState(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const [search, setSearch] = useState('');
  const [periodFilter, setPeriodFilter] = useState('today');
  const [showAbonosList, setShowAbonosList] = useState(false);

  const effectivePeriod = isOwner ? periodFilter : 'today';

  useEffect(() => {
    if (!businessId) return undefined;
    setLoading(true);
    return subscribeCajaChica(businessId, (rows) => {
      setItems(Array.isArray(rows) ? rows : []);
      setLoading(false);
    });
  }, [businessId]);

  const periodItems = useMemo(() => {
    if (effectivePeriod === 'all') return items;
    const now = new Date();
    const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime();
    return items.filter((item) => {
      const date = toDate(item.createdAt || item.created_at);
      if (!date) return false;
      if (effectivePeriod === 'today') return isSameLocalDay(date, now);
      return date.getTime() >= cutoff;
    });
  }, [items, effectivePeriod]);

  const liveBalance = useMemo(() => calculateCajaChicaBalance(items), [items]);

  const periodAbonos = useMemo(
    () => periodItems.filter(isCajaChicaAbono),
    [periodItems],
  );
  const totalAbonos = useMemo(
    () => periodAbonos.reduce((sum, item) => sum + Number(item.amount || 0), 0),
    [periodAbonos],
  );

  const periodExpenses = useMemo(
    () => periodItems.filter(isCajaChicaExpense),
    [periodItems],
  );
  const totalExpenses = useMemo(
    () => periodExpenses.reduce((sum, item) => sum + Number(item.amount || 0), 0),
    [periodExpenses],
  );

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return periodExpenses;
    return periodExpenses.filter((item) => (
      String(item.concept || '').toLowerCase().includes(q)
      || String(item.createdBy || '').toLowerCase().includes(q)
      || String(item.reference || '').toLowerCase().includes(q)
    ));
  }, [periodExpenses, search]);

  async function handleExpenseSubmit(event) {
    event.preventDefault();
    const concept = String(expenseConcept || '').trim();
    const amount = Number(expenseAmount || 0);
    if (!concept) {
      setNotice({ tone: 'danger', icon: 'alerta', title: 'Falta el concepto', message: 'Escribe el concepto del gasto.' });
      return;
    }
    if (!(amount > 0)) {
      setNotice({ tone: 'danger', icon: 'alerta', title: 'Monto inválido', message: 'El monto debe ser mayor a 0.' });
      return;
    }

    setSavingExpense(true);
    try {
      await addCajaChica(businessId, {
        concept,
        amount,
        type: 'varios',
        createdBy: sellerName || user?.displayName || user?.email || (isOwner ? 'Dueño' : 'Cajero'),
      });
      setExpenseConcept('');
      setExpenseAmount('');
    } catch (err) {
      console.error(err);
      setNotice({ tone: 'danger', icon: 'alerta', title: 'Error', message: err.message || 'No se pudo registrar el gasto.' });
    } finally {
      setSavingExpense(false);
    }
  }

  async function handleAbonoSubmit(event) {
    event.preventDefault();
    if (!isOwner) return;
    const amount = Number(abonoAmount || 0);
    if (!(amount > 0)) {
      setNotice({ tone: 'danger', icon: 'alerta', title: 'Monto inválido', message: 'Ingresa el monto a abonar.' });
      return;
    }

    setSavingAbono(true);
    try {
      await addCajaChica(businessId, {
        concept: 'Abono a caja chica',
        amount,
        type: CAJA_CHICA_ABONO_TYPE,
        createdBy: sellerName || user?.displayName || user?.email || 'Dueño',
      });
      setAbonoAmount('');
    } catch (err) {
      console.error(err);
      setNotice({ tone: 'danger', icon: 'alerta', title: 'Error', message: err.message || 'No se pudo registrar el abono.' });
    } finally {
      setSavingAbono(false);
    }
  }

  async function handleDelete() {
    if (!deleting || !isOwner) return;
    setDeletingBusy(true);
    try {
      await deleteCajaChica(deleting.id);
      setDeleting(null);
    } catch (err) {
      console.error(err);
      setNotice({ tone: 'danger', icon: 'alerta', title: 'Error', message: err.message || 'No se pudo eliminar el movimiento.' });
    } finally {
      setDeletingBusy(false);
    }
  }

  const periodSuffix = effectivePeriod === 'today' ? 'hoy' : effectivePeriod === '7d' ? 'en 7 días' : 'registrados';
  const abonoLabel = effectivePeriod === 'today' ? 'Abonado hoy' : effectivePeriod === '7d' ? 'Abonado (7d)' : 'Total abonado';

  return (
    <div className="space-y-4">
      {/* 3 tarjetas superiores de métricas */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <KpiCard
          label="Saldo disponible"
          value={formatBs(liveBalance.balance)}
          subtitle="Fondo actual en caja chica"
          Icon={Banknote}
          iconClass="bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]"
        />

        {isOwner ? (
          <KpiCard
            label={abonoLabel}
            value={formatBs(totalAbonos)}
            subtitle={`${periodAbonos.length} ${periodAbonos.length === 1 ? 'abono al cajero' : 'abonos al cajero'}`}
            Icon={Plus}
            iconClass="bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]"
          />
        ) : (
          <KpiCard
            label="Fondo asignado hoy"
            value={formatBs(totalAbonos)}
            subtitle="Dejado por el dueño"
            Icon={ShieldCheck}
            iconClass="bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] border border-[var(--mg-border)]"
          />
        )}

        <KpiCard
          label={isOwner ? 'Total gastos' : 'Gastado hoy'}
          value={formatBs(totalExpenses)}
          subtitle={
            isOwner
              ? `${periodExpenses.length} ${periodExpenses.length === 1 ? 'gasto' : 'gastos'} ${periodSuffix}`
              : `${periodExpenses.length} ${periodExpenses.length === 1 ? 'compra' : 'compras'} hoy`
          }
          Icon={Receipt}
          iconClass="bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]"
        />
      </div>

      {/* Área principal de 2 columnas */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[340px_1fr] xl:grid-cols-[360px_1fr]">
        {/* Columna izquierda: formularios */}
        <div className="space-y-4">
          <section className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-5 shadow-[var(--mg-shadow-sm)]">
            <h2 className="text-base font-black tracking-tight text-[var(--mg-text-primary)]">
              {isOwner ? 'Registrar gasto' : 'Registrar gasto de hoy'}
            </h2>

            <form onSubmit={handleExpenseSubmit} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1.5 block text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--mg-text-muted)]">
                  Concepto *
                </label>
                <input
                  type="text"
                  value={expenseConcept}
                  onChange={(e) => setExpenseConcept(e.target.value)}
                  className="mg-input text-sm font-medium"
                  placeholder="Pasaje, hielo, bolsa, compra..."
                  maxLength={120}
                  required
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--mg-text-muted)]">
                  Monto (Bs) *
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="999999"
                  step="any"
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(clampNumberInput(e.target.value, { min: 0, max: 999999 }))}
                  onKeyDown={blockInvalidNumberKeys}
                  className="mg-input text-sm font-bold tabular-nums"
                  placeholder="0.00"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={savingExpense}
                className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--mg-accent)] px-4 text-xs font-black text-white shadow-[var(--mg-shadow-sm)] transition-all hover:bg-[var(--mg-accent-hover)] active:scale-[0.99] disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                {savingExpense ? 'Guardando...' : 'Registrar gasto'}
              </button>
            </form>

            {!isOwner && (
              <div className="mt-4 flex items-center gap-2 border-t border-[var(--mg-separator)] pt-3.5 text-[11px] font-medium text-[var(--mg-text-muted)]">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                <span>Solo el dueño puede abonar saldo a caja chica</span>
              </div>
            )}
          </section>

          {isOwner && (
            <section className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-5 shadow-[var(--mg-shadow-sm)]">
              <h2 className="text-base font-black tracking-tight text-[var(--mg-text-primary)]">
                Abonar a caja chica
              </h2>
              <p className="mt-0.5 text-xs font-medium text-[var(--mg-text-muted)]">
                Monto dejado al cajero
              </p>

              <form onSubmit={handleAbonoSubmit} className="mt-4">
                <label className="mb-1.5 block text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--mg-text-muted)]">
                  Monto (Bs)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max="999999"
                    step="any"
                    value={abonoAmount}
                    onChange={(e) => setAbonoAmount(clampNumberInput(e.target.value, { min: 0, max: 999999 }))}
                    onKeyDown={blockInvalidNumberKeys}
                    className="mg-input min-w-0 flex-1 text-sm font-bold tabular-nums"
                    placeholder="0.00"
                    required
                  />
                  <button
                    type="submit"
                    disabled={savingAbono}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--mg-brand)] px-4 text-xs font-black text-[var(--mg-brand-contrast)] shadow-[var(--mg-shadow-sm)] transition-all hover:bg-[var(--mg-brand-hover)] active:scale-[0.99] disabled:opacity-60"
                  >
                    <Plus className="h-4 w-4" />
                    {savingAbono ? '...' : 'Abonar'}
                  </button>
                </div>
              </form>
            </section>
          )}
        </div>

        {/* Columna derecha: listado de gastos */}
        <section className="flex min-h-[380px] flex-col overflow-hidden rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] shadow-[var(--mg-shadow-sm)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--mg-separator)] px-5 py-4">
            <h2 className="text-base font-black tracking-tight text-[var(--mg-text-primary)]">
              {isOwner
                ? `Control de gastos (${filteredExpenses.length})`
                : `Compras de hoy (${filteredExpenses.length})`}
            </h2>

            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              {isOwner && (
                <div className="inline-flex rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-0.5">
                  {PERIOD_FILTERS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPeriodFilter(opt.id)}
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] font-black transition-colors ${
                        periodFilter === opt.id
                          ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)]'
                          : 'text-[var(--mg-text-muted)] hover:text-[var(--mg-text-primary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="relative flex-1 sm:w-48 sm:flex-none">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--mg-text-muted)]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar..."
                  className="mg-input min-h-[36px] py-1.5 pl-8 pr-3 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="flex-1 divide-y divide-[var(--mg-separator)]">
            {loading ? (
              <div className="flex h-48 items-center justify-center">
                <div className="h-7 w-7 animate-spin rounded-full border-4 border-[var(--mg-brand-border)] border-t-transparent" />
              </div>
            ) : filteredExpenses.length === 0 ? (
              <div className="flex h-48 flex-col items-center justify-center gap-1.5 px-4 text-center">
                <p className="text-sm font-bold text-[var(--mg-text-primary)]">
                  {isOwner ? 'Sin gastos en este período' : 'Sin compras registradas hoy'}
                </p>
                <p className="text-xs font-medium text-[var(--mg-text-muted)]">
                  Los gastos registrados en caja chica aparecerán aquí.
                </p>
              </div>
            ) : (
              filteredExpenses.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[var(--mg-bg-elevated)]/50"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-[var(--mg-text-primary)]">
                      {item.concept}
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-[var(--mg-text-muted)]">
                      <span>{formatTime(item.createdAt || item.created_at, effectivePeriod !== 'today')}</span>
                      {isOwner && item.createdBy ? <span> · {item.createdBy}</span> : null}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    <p className="text-sm font-black tabular-nums text-[var(--mg-danger)]">
                      − {formatBs(item.amount)}
                    </p>
                    {isOwner && (
                      <button
                        type="button"
                        onClick={() => setDeleting(item)}
                        aria-label={`Eliminar ${item.concept}`}
                        title="Eliminar"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--mg-text-muted)] transition-colors hover:bg-[var(--mg-danger-bg)] hover:text-[var(--mg-danger)]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Lista opcional de abonos para control/eliminación del dueño */}
          {isOwner && showAbonosList && periodAbonos.length > 0 && (
            <div className="border-t border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)]/60 px-5 py-3">
              <p className="mb-2 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--mg-text-muted)]">
                Abonos registrados ({periodAbonos.length})
              </p>
              <div className="space-y-1.5">
                {periodAbonos.map((abono) => (
                  <div
                    key={abono.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-[var(--mg-text-primary)]">{abono.concept}</span>
                      <span className="ml-2 text-[11px] text-[var(--mg-text-muted)]">
                        {formatTime(abono.createdAt || abono.created_at, effectivePeriod !== 'today')}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-black tabular-nums text-[var(--mg-success-text)]">
                        + {formatBs(abono.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setDeleting(abono)}
                        aria-label={`Eliminar abono ${formatBs(abono.amount)}`}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--mg-text-muted)] hover:bg-[var(--mg-danger-bg)] hover:text-[var(--mg-danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Pie de resumen */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)]/45 px-5 py-3 text-xs">
            <div className="flex items-center gap-2 text-[var(--mg-text-muted)]">
              <span>
                {isOwner ? 'Abono inicial:' : 'Fondo asignado hoy:'}{' '}
                <strong className="font-black tabular-nums text-[var(--mg-text-primary)]">
                  {formatBs(totalAbonos)}
                </strong>
              </span>
              {isOwner && periodAbonos.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAbonosList((prev) => !prev)}
                  className="font-bold text-[var(--mg-brand-text)] hover:underline"
                >
                  {showAbonosList ? 'Ocultar abonos' : `Ver abonos (${periodAbonos.length})`}
                </button>
              )}
            </div>
            <span className="text-[var(--mg-text-muted)]">
              {isOwner ? 'Total gastado:' : 'Total gastado hoy:'}{' '}
              <strong className="font-black tabular-nums text-[var(--mg-text-primary)]">
                {formatBs(totalExpenses)}
              </strong>
            </span>
          </div>
        </section>
      </div>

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
