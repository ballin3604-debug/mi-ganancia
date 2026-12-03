import { useContext, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { formatBs } from '../utils/currency';
import { supabase, isSupabaseConfigured } from '../services/supabaseClient';
import { useBranches } from '../context/BranchContext';
import { useAuth } from '../context/AuthContext';
import { TerminalContext } from '../context/TerminalContext';
import CashierCashSessionPanel from './CashierCashSessionPanel';
import { AppIcon } from './icons';
import { SyncStatusBadge } from './SyncStatusBadge';
import OrderChangesCard from './OrderChangesCard';
import { describeShiftStatus, formatShiftDays, formatShiftRange, getShiftStatus } from '../utils/shifts';

const PAYMENT_META = {
  cash: {
    label: 'Efectivo',
    pillClass: 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]',
  },
  qr: {
    label: 'QR',
    pillClass: 'border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] text-[var(--mg-accent-text)]',
  },
  mixto: {
    label: 'Mixto',
    pillClass: 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]',
  },
  fiado: {
    label: 'Fiado',
    pillClass: 'border-[var(--mg-warning-border,var(--mg-gold-border))] bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]',
  },
};

function prettyName(raw) {
  const name = (raw || '').trim();
  if (!name) return 'Cajero';
  if (name.includes('@')) return name.split('@')[0];
  return name.split(' ')[0];
}

function formatUnits(value) {
  const num = Number(value || 0);
  return Number.isInteger(num) ? String(num) : num.toFixed(2);
}

function toSaleDate(value) {
  if (!value) return null;
  const parsed = value?.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatTimeShort(value) {
  const date = toSaleDate(value);
  return date ? date.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' }) : '';
}

function normalizeMethodKey(sale) {
  const raw = sale?.paymentMethod || sale?.payment_method || 'cash';
  return PAYMENT_META[raw] ? raw : 'cash';
}

function ReceiptRow({ sale, items, expanded, onToggle, onSelectSale, onReimprint, printingSaleId }) {
  const time = formatTimeShort(sale.createdAt || sale.created_at) || '—';
  const methodKey = normalizeMethodKey(sale);
  const methodMeta = PAYMENT_META[methodKey];
  const itemsCount = items.reduce((sum, it) => sum + Number(it?.quantity || 0), 0);

  return (
    <li className={`rounded-2xl border transition-colors overflow-hidden ${expanded ? 'bg-[var(--mg-accent-bg-soft)] border-[var(--mg-accent-border)]' : 'bg-[var(--mg-bg-surface)] border-[var(--mg-border)] hover:border-[var(--mg-border-hover)]'}`}>
      <div className="flex items-center gap-2 pr-2 sm:pr-3">
        <button
          type="button"
          onClick={onToggle}
          className="flex-1 min-w-0 flex items-center gap-3 px-4 py-3.5 text-left cursor-pointer min-h-[56px]"
        >
          <span className="font-mono text-xs font-extrabold text-[var(--mg-text-muted)] shrink-0">{time}</span>
          <div className="flex-1 min-w-0">
            <p className="truncate text-sm font-bold text-[var(--mg-text-primary)]">
              {sale.clientName || 'Cliente Ocasional'}
            </p>
            {items.length > 0 && (
              <p className="truncate text-[11px] font-medium text-[var(--mg-text-muted)]">
                {formatUnits(itemsCount)} {itemsCount === 1 ? 'unidad' : 'unidades'} · {items.slice(0, 2).map((it) => it.productName).join(', ')}
                {items.length > 2 ? ` +${items.length - 2}` : ''}
              </p>
            )}
          </div>
          <span className={`hidden sm:inline-flex rounded-md border px-2 py-0.5 text-[10px] font-black uppercase tracking-wide shrink-0 ${methodMeta.pillClass}`}>
            {methodMeta.label}
          </span>
          <SyncStatusBadge status={sale.sync_status} className="hidden md:inline-flex shrink-0" />
          <span className="text-sm sm:text-[15px] font-black text-[var(--mg-brand-text)] tabular-nums shrink-0">{formatBs(sale.total)}</span>
          <span className={`inline-flex w-7 h-7 items-center justify-center rounded-full border transition-all shrink-0 ${expanded ? 'bg-[var(--mg-accent)] text-white border-[var(--mg-accent)] rotate-180' : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)] border-[var(--mg-border)]'}`}>
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" />
            </svg>
          </span>
        </button>
        {onReimprint && (
          <button
            type="button"
            onClick={() => onReimprint(sale)}
            disabled={printingSaleId === sale.id}
            title="Reimprimir recibo"
            aria-label={`Reimprimir recibo de ${sale.clientName || 'Cliente Ocasional'}`}
            className="hidden sm:inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] hover:border-[var(--mg-accent-border)] hover:text-[var(--mg-accent-text)] transition-colors disabled:opacity-50"
          >
            <AppIcon name="recibo" size={14} />
          </button>
        )}
      </div>
      {expanded && (
        <div className="px-4 pb-3.5">
          <div className="flex items-start justify-between gap-3 flex-wrap border-t border-[var(--mg-accent-border)] pt-3">
            <div className="flex flex-wrap gap-1.5 flex-1 min-w-0">
              {items.length > 0 ? (
                items.map((it, idx) => (
                  <span key={idx} className="bg-[var(--mg-bg-surface)] border border-[var(--mg-border)] px-2.5 py-1 rounded-lg font-semibold text-[11px] text-[var(--mg-text-secondary)] tabular-nums">
                    {it.quantity}x {it.productName} ({formatBs(it.subtotal)})
                  </span>
                ))
              ) : (
                <span className="text-[var(--mg-text-muted)] font-medium text-xs">Cargando productos…</span>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {onSelectSale && (
                <button
                  type="button"
                  onClick={() => onSelectSale(sale)}
                  className="px-3 py-1.5 bg-[var(--mg-bg-surface)] hover:bg-[var(--mg-bg-elevated)] border border-[var(--mg-border)] text-[var(--mg-text-secondary)] text-[11px] font-bold rounded-xl transition-colors cursor-pointer flex items-center gap-1 min-h-[34px]"
                >
                  <AppIcon name="detalle" size={13} /> Detalle
                </button>
              )}
              {onReimprint && (
                <button
                  type="button"
                  onClick={() => onReimprint(sale)}
                  disabled={printingSaleId === sale.id}
                  className="px-3 py-1.5 bg-[var(--mg-accent)] hover:bg-[var(--mg-accent-hover)] text-white text-[11px] font-bold rounded-xl transition-colors cursor-pointer flex items-center gap-1 min-h-[34px] disabled:opacity-50"
                >
                  <AppIcon name="recibo" size={13} color="#fff" /> {printingSaleId === sale.id ? 'Imprimiendo…' : 'Recibo'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </li>
  );
}

function DayRhythmCard({ sales }) {
  const buckets = useMemo(() => {
    const slots = [
      { key: 'morning', label: 'Mañana', range: '06:00 – 11:59', icon: 'amanecer', count: 0, total: 0 },
      { key: 'afternoon', label: 'Tarde', range: '12:00 – 18:59', icon: 'sol', count: 0, total: 0 },
      { key: 'night', label: 'Noche', range: '19:00 – 05:59', icon: 'luna', count: 0, total: 0 },
    ];
    sales.forEach((sale) => {
      const date = toSaleDate(sale.createdAt || sale.created_at);
      if (!date) return;
      const hour = date.getHours();
      const target = hour >= 6 && hour < 12 ? slots[0] : hour >= 12 && hour < 19 ? slots[1] : slots[2];
      target.count += 1;
      target.total += Number(sale.total || 0);
    });
    return slots;
  }, [sales]);

  const peakTotal = Math.max(...buckets.map((b) => b.total), 1);

  return (
    <section className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 sm:p-5 shadow-[var(--mg-shadow-sm)] space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-black uppercase tracking-[0.12em] text-[var(--mg-text-secondary)]">
          Tu ritmo de hoy
        </h3>
        <span className="text-[11px] font-bold text-[var(--mg-text-muted)]">Por franja horaria</span>
      </div>
      <div className="space-y-2.5">
        {buckets.map((bucket) => {
          const widthPct = bucket.total > 0 ? Math.max(10, Math.round((bucket.total / peakTotal) * 100)) : 0;
          return (
            <div key={bucket.key} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 font-bold text-[var(--mg-text-primary)]">
                  <AppIcon name={bucket.icon} size={13} className="text-[var(--mg-brand-text)]" />
                  {bucket.label}
                  <span className="text-[10px] font-semibold text-[var(--mg-text-faint)]">{bucket.range}</span>
                </span>
                <span className="font-black text-[var(--mg-text-primary)] tabular-nums">
                  {formatBs(bucket.total)}{' '}
                  <span className="text-[10px] font-semibold text-[var(--mg-text-muted)]">({bucket.count})</span>
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--mg-bg-elevated)]">
                {widthPct > 0 ? (
                  <div className="h-full rounded-full bg-[var(--mg-accent)]" style={{ width: `${widthPct}%` }} />
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function CashierHome({
  user,
  businessName,
  todayStr,
  sales = [],
  salesItemsMap = {},
  lowStock = [],
  totalCobrado = 0,
  totalCash = 0,
  totalQr = 0,
  onNavigate,
  onSelectSale,
  onReimprint,
  printingSaleId,
  orderChanges = [],
  orderSales = [],
  showOrderChanges = false,
}) {
  const [expandedId, setExpandedId] = useState(null);
  const [receiptQuery, setReceiptQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState('all');
  const [showAllReceipts, setShowAllReceipts] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [displayName, setDisplayName] = useState(
    () => user?.displayName || user?.email || ''
  );
  const { branches, activeBranch, selectBranch } = useBranches();
  const { memberShift, sellerName, isLocalCashier } = useAuth();
  const terminalCtx = useContext(TerminalContext);
  const terminalSession = terminalCtx?.terminalSession || null;
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const shiftStatus = !isLocalCashier && memberShift ? getShiftStatus(memberShift, now) : null;
  const inWarehouse = activeBranch?.type === 'almacen';
  const sellBranches = branches.filter((b) => b.type !== 'almacen');
  const firstName = prettyName(isLocalCashier ? (sellerName || 'Cajero') : displayName);
  const looksLikeEmail = !isLocalCashier && (displayName || '').includes('@');
  const liveClock = now.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' });

  const sortedSales = useMemo(() => (
    [...sales].sort((a, b) => {
      const da = toSaleDate(a.createdAt || a.created_at) || new Date(0);
      const db = toSaleDate(b.createdAt || b.created_at) || new Date(0);
      return db - da;
    })
  ), [sales]);

  const availableMethodFilters = useMemo(() => {
    const present = new Set(sales.map(normalizeMethodKey));
    const list = [{ key: 'all', label: 'Todos' }];
    ['cash', 'qr', 'mixto', 'fiado'].forEach((key) => {
      if (present.has(key) || key === 'cash' || key === 'qr') {
        list.push({ key, label: PAYMENT_META[key].label });
      }
    });
    return list;
  }, [sales]);

  const filteredSales = useMemo(() => {
    const q = receiptQuery.trim().toLowerCase();
    return sortedSales.filter((sale) => {
      if (methodFilter !== 'all' && normalizeMethodKey(sale) !== methodFilter) return false;
      if (!q) return true;
      const client = (sale.clientName || 'Cliente Ocasional').toLowerCase();
      const totalStr = String(sale.total ?? '');
      const itemsText = (salesItemsMap[sale.id] || [])
        .map((it) => `${it.productName || ''} ${it.presentation || ''}`)
        .join(' ')
        .toLowerCase();
      return client.includes(q) || totalStr.includes(q) || itemsText.includes(q);
    });
  }, [sortedSales, methodFilter, receiptQuery, salesItemsMap]);

  const isFilteringReceipts = methodFilter !== 'all' || receiptQuery.trim().length > 0;
  const visibleReceipts = showAllReceipts || isFilteringReceipts
    ? filteredSales
    : filteredSales.slice(0, 10);

  const totalFiado = useMemo(() => sales.reduce((sum, s) => (
    (s?.paymentMethod || s?.payment_method) === 'fiado' ? sum + Number(s.total || 0) : sum
  ), 0), [sales]);

  const { totalUnitsSold, topSoldItems, distinctItems } = useMemo(() => {
    const byKey = {};
    let units = 0;
    Object.values(salesItemsMap || {}).flat().forEach((item) => {
      const qty = Number(item?.quantity || 0);
      if (!Number.isFinite(qty) || qty <= 0) return;
      const baseName = item?.productName || item?.product_name || 'Producto';
      const pres = item?.presentation ? ` · ${item.presentation}` : '';
      const label = `${baseName}${pres}`;
      units += qty;
      byKey[label] = (byKey[label] || 0) + qty;
    });
    const ranked = Object.entries(byKey)
      .map(([name, qty]) => ({ name, qty }))
      .sort((a, b) => b.qty - a.qty);
    return {
      totalUnitsSold: units,
      topSoldItems: ranked.slice(0, 5),
      distinctItems: ranked.length,
    };
  }, [salesItemsMap]);

  const avgTicket = sales.length > 0 ? totalCobrado / sales.length : 0;
  const lastSaleTime = sortedSales.length > 0 ? formatTimeShort(sortedSales[0].createdAt || sortedSales[0].created_at) : '';
  const totalMethods = totalCash + totalQr + totalFiado;
  const cashPct = totalMethods > 0 ? Math.round((totalCash / totalMethods) * 100) : 0;
  const qrPct = totalMethods > 0 ? Math.round((totalQr / totalMethods) * 100) : 0;
  const fiadoPct = totalMethods > 0 ? Math.max(0, 100 - cashPct - qrPct) : 0;
  const topMaxQty = topSoldItems[0]?.qty || 1;

  async function handleSaveName() {
    const clean = nameDraft.trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!clean || savingName) return;
    if (!supabase || !isSupabaseConfigured) {
      alert('Falta VITE_SUPABASE_URL. Configura tu archivo .env para guardar el nombre.');
      return;
    }
    setSavingName(true);
    try {
      const uid = user?.id || user?.uid;
      await supabase.auth.updateUser({ data: { displayName: clean } });
      if (uid) {
        try {
          await supabase.from('profiles').update({ name: clean }).eq('id', uid);
        } catch {
        }
      }
      setDisplayName(clean);
      setEditingName(false);
    } catch {
      alert('No se pudo guardar el nombre. Intenta de nuevo.');
    } finally {
      setSavingName(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25 }}
      className="w-[96%] max-w-[1480px] mx-auto px-2 sm:px-4 py-4 sm:py-6 space-y-5 sm:space-y-6 pb-16"
    >
      <header className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          {editingName ? (
            <div className="flex items-center gap-2">
              <input
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                placeholder="Tu nombre (ej: Alan)"
                autoFocus
                maxLength={40}
                className="mg-input text-sm font-bold py-2 min-w-0"
              />
              <button
                type="button"
                onClick={handleSaveName}
                disabled={!nameDraft.trim() || savingName}
                className="px-3 py-2 rounded-xl bg-[var(--mg-accent)] hover:bg-[var(--mg-accent-hover)] text-white text-xs font-black shrink-0 disabled:opacity-50 min-h-[40px] transition-colors"
              >
                {savingName ? '…' : 'Listo'}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-[var(--mg-brand-text)] truncate">
                Hola, {firstName}
              </h1>
              <button
                type="button"
                onClick={() => { setNameDraft(looksLikeEmail ? '' : firstName); setEditingName(true); }}
                title={looksLikeEmail ? 'Pon tu nombre' : 'Cambiar nombre'}
                className={`w-8 h-8 rounded-full bg-[var(--mg-bg-elevated)] border border-[var(--mg-border)] ${isLocalCashier ? 'hidden' : 'flex items-center justify-center'} text-[var(--mg-text-muted)] hover:text-[var(--mg-brand-text)] hover:border-[var(--mg-brand-border)] shrink-0 transition-colors`}
              >
                <AppIcon name="editar" size={13} />
              </button>
            </div>
          )}
          <p className="text-xs sm:text-sm text-[var(--mg-text-muted)] font-medium mt-1">
            {businessName} · {todayStr}
          </p>
          {isLocalCashier ? (
            <p className="text-xs text-[var(--mg-text-faint)] font-semibold mt-0.5 truncate">
              {activeBranch?.name || 'Sucursal'} · PC autorizada{terminalSession?.roleLabel ? ` · ${terminalSession.roleLabel}` : ''}
            </p>
          ) : user?.email && (
            <p className="text-xs text-[var(--mg-text-faint)] font-medium mt-0.5 truncate">
              Cuenta vinculada: {user.email}
            </p>
          )}
          {looksLikeEmail && !editingName && (
            <p className="text-xs font-bold text-[var(--mg-gold-text)] mt-1">
              Toca el lápiz y pon tu nombre para que salga en las ventas.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!inWarehouse && showOrderChanges && (
            <button
              type="button"
              onClick={() => onNavigate('/ventas?tab=pedidos')}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3 py-2 text-xs font-bold text-[var(--mg-text-secondary)] hover:border-[var(--mg-brand-border)] hover:text-[var(--mg-brand-text)] transition-colors min-h-[36px]"
            >
              <AppIcon name="restaurante" size={14} /> Pedidos
            </button>
          )}
          {!inWarehouse && (
            <button
              type="button"
              onClick={() => onNavigate('/compras?tab=proformas')}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3 py-2 text-xs font-bold text-[var(--mg-text-secondary)] hover:border-[var(--mg-brand-border)] hover:text-[var(--mg-brand-text)] transition-colors min-h-[36px]"
            >
              <AppIcon name="paquete" size={14} /> Compras
            </button>
          )}
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--mg-text-secondary)] bg-[var(--mg-bg-surface)] border border-[var(--mg-border)] px-3 py-1.5 rounded-full tabular-nums">
            <AppIcon name="reloj" size={13} className="text-[var(--mg-text-muted)]" />
            {liveClock}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[var(--mg-success-text)] bg-[var(--mg-success-bg)] border border-[var(--mg-success-border)] px-3 py-1.5 rounded-full shrink-0">
            <span className="h-2 w-2 rounded-full bg-[var(--mg-success)]" aria-hidden="true" />
            {isLocalCashier ? 'PC autorizada' : (memberShift ? 'Mi turno' : 'Cajero móvil')}
          </span>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] xl:grid-cols-[1.25fr_1fr] gap-4 items-stretch">
        {inWarehouse ? (
          <div className="w-full h-full bg-[var(--mg-gold-bg)] border border-[var(--mg-gold-border)] rounded-3xl p-5 flex flex-col justify-between gap-3">
            <div>
              <p className="text-sm font-black text-[var(--mg-gold-text)]">
                Estás en {activeBranch?.name || 'un almacén'}: aquí no se vende
              </p>
              <p className="text-xs text-[var(--mg-text-secondary)] mt-1">
                Cambia a una sucursal de venta para cobrar.
              </p>
            </div>
            <div className="flex gap-2 flex-wrap">
              {sellBranches.map((b) => (
                <button
                  key={b.id} type="button" onClick={() => { selectBranch(b.id); onNavigate('/ventas'); }}
                  className="px-3.5 py-2 rounded-xl text-xs font-black bg-[var(--mg-accent)] hover:bg-[var(--mg-accent-hover)] text-white active:scale-95 transition-colors min-h-[40px]"
                >
                  Vender en {b.name}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onNavigate('/ventas')}
            className="relative overflow-hidden w-full h-full text-[var(--mg-brand-contrast)] rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-4 text-left group active:scale-[0.99] transition-all"
            style={{
              backgroundColor: 'var(--mg-brand)',
              backgroundImage:
                'radial-gradient(circle at 86% 68%, rgba(255, 255, 255, 0.14) 0%, transparent 45%), linear-gradient(135deg, var(--mg-accent-mid) -10%, var(--mg-brand) 48%, var(--mg-brand-deep) 120%)',
              boxShadow: 'var(--mg-shadow-md)',
            }}
          >
            <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-white/10" />
            <div aria-hidden="true" className="pointer-events-none absolute bottom-2 right-14 h-20 w-20 rounded-full bg-white/10" />

            <div className="relative z-10 flex items-center gap-4">
              <span className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
                <AppIcon name="carrito" size={26} />
              </span>
              <div className="flex-1 min-w-0">
                <span className="block text-xl sm:text-2xl font-black tracking-tight">Nueva venta</span>
                <span className="block text-xs sm:text-sm opacity-85 font-medium mt-0.5">
                  Toca, cobra y registra tu venta al instante
                </span>
              </div>
              <span className="w-10 h-10 rounded-full bg-[var(--mg-gold)] flex items-center justify-center shrink-0 transition-transform group-hover:translate-x-0.5 shadow-sm">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="#fff" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                </svg>
              </span>
            </div>

            <div className="relative z-10 pt-3 border-t border-white/15 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold opacity-90">
                {activeBranch?.name || 'Sucursal'} · {sales.length} {sales.length === 1 ? 'venta hoy' : 'ventas hoy'}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-[11px] font-black">
                Ir a cobrar →
              </span>
            </div>
          </button>
        )}

        <CashierCashSessionPanel className="h-full" />
      </div>

      {!isLocalCashier ? (
        <div className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 ${
          !memberShift
            ? 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)]'
            : shiftStatus?.active
              ? 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)]'
              : 'border-[var(--mg-border)] bg-[var(--mg-bg-surface)]'
        }`}>
          <div className="flex min-w-0 items-center gap-2.5">
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white ${
              !memberShift ? 'bg-[var(--mg-gold)]' : shiftStatus?.active ? 'bg-[var(--mg-success)]' : 'bg-[var(--mg-text-faint)]'
            }`}>
              <AppIcon name={memberShift ? 'reloj' : 'alerta'} size={16} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-black text-[var(--mg-text-primary)]">
                {memberShift ? `${memberShift.label} · ${formatShiftRange(memberShift)}` : 'Sin turno asignado'}
              </p>
              <p className="text-[11px] font-semibold text-[var(--mg-text-muted)]">
                {memberShift ? `${formatShiftDays(memberShift.days)} · ${describeShiftStatus(shiftStatus, now)}` : 'El dueño debe asignarte un horario en Equipo.'}
              </p>
            </div>
          </div>
          <span className={`shrink-0 rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-wide ${
            !memberShift ? 'bg-[var(--mg-gold)] text-white' : shiftStatus?.active ? 'bg-[var(--mg-success)] text-white' : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]'
          }`}>
            {!memberShift ? 'Sin turno' : shiftStatus?.active ? 'En turno' : 'Fuera de turno'}
          </span>
        </div>
      ) : null}

      <section>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--mg-text-secondary)] flex items-center gap-2">
            <span className="w-1 h-3.5 rounded-full bg-[var(--mg-brand)]" />
            Mi resumen de hoy
          </h2>
          <span className="text-[11px] font-semibold text-[var(--mg-text-muted)]">
            {isLocalCashier ? 'Registro automático por entrada y salida' : 'Solo tus ventas del día'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          <div className="rounded-2xl border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] p-4 sm:p-5 shadow-[var(--mg-shadow-sm)] flex flex-col justify-between">
            <div>
              <p className="text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-secondary)]">Total cobrado</p>
              <p className="mt-1.5 text-2xl sm:text-[28px] font-black text-[var(--mg-brand-text)] tabular-nums leading-tight">{formatBs(totalCobrado)}</p>
            </div>
            <p className="mt-3 text-[11px] font-semibold text-[var(--mg-text-secondary)] truncate">
              Efectivo + QR del turno
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 sm:p-5 shadow-[var(--mg-shadow-sm)] flex flex-col justify-between">
            <div>
              <p className="text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Mis ventas hoy</p>
              <p className="mt-1.5 text-2xl sm:text-[28px] font-black text-[var(--mg-text-primary)] tabular-nums leading-tight">{sales.length}</p>
            </div>
            <p className="mt-3 text-[11px] font-semibold text-[var(--mg-text-muted)] truncate">
              {sales.length > 0 ? `Prom. ${formatBs(avgTicket)}${lastSaleTime ? ` · Última ${lastSaleTime}` : ''}` : 'Listo para cobrar'}
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 sm:p-5 shadow-[var(--mg-shadow-sm)] flex flex-col justify-between">
            <div>
              <p className="text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Efectivo / QR</p>
              <p className="mt-2 text-base sm:text-lg font-black text-[var(--mg-text-primary)] tabular-nums">
                {formatBs(totalCash)} <span className="text-[var(--mg-text-faint)] font-bold">/</span> {formatBs(totalQr)}
              </p>
            </div>
            <p className="mt-3 text-[11px] font-semibold text-[var(--mg-text-muted)] truncate">
              {totalFiado > 0 ? `Fiado: ${formatBs(totalFiado)}` : 'Desglose para tu arqueo'}
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 sm:p-5 shadow-[var(--mg-shadow-sm)] flex flex-col justify-between">
            <div>
              <p className="text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Artículos vendidos</p>
              <p className="mt-1.5 text-2xl sm:text-[28px] font-black text-[var(--mg-text-primary)] tabular-nums leading-tight">{formatUnits(totalUnitsSold)}</p>
            </div>
            <p className="mt-3 text-[11px] font-semibold text-[var(--mg-text-muted)] truncate">
              {distinctItems > 0 ? `${distinctItems} producto${distinctItems === 1 ? '' : 's'} distintos` : 'Unidades de hoy'}
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(340px,1fr)] xl:grid-cols-[minmax(0,1.6fr)_minmax(380px,1fr)] items-start">
        <div className="space-y-5 min-w-0">
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--mg-text-secondary)] flex items-center gap-2">
                <span className="w-1 h-3.5 rounded-full bg-[var(--mg-gold)]" />
                Mis recibos de hoy ({sales.length})
              </h2>
              {isFilteringReceipts && (
                <span className="text-[11px] font-bold text-[var(--mg-text-muted)]">
                  Mostrando {filteredSales.length} de {sales.length}
                </span>
              )}
            </div>

            {sales.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <AppIcon name="search" size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--mg-text-faint)]" />
                  <input
                    type="search"
                    value={receiptQuery}
                    onChange={(e) => setReceiptQuery(e.target.value)}
                    placeholder="Buscar recibo por cliente, producto o monto..."
                    aria-label="Buscar recibo"
                    className="mg-input w-full pl-8 pr-3 py-2 text-xs min-h-[38px]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-1">
                  {availableMethodFilters.map((f) => {
                    const active = methodFilter === f.key;
                    return (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setMethodFilter(f.key)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-colors min-h-[30px] ${
                          active
                            ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)]'
                            : 'text-[var(--mg-text-muted)] hover:text-[var(--mg-text-primary)]'
                        }`}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {visibleReceipts.length > 0 ? (
              <div className="space-y-2.5">
                <ul className="space-y-2">
                  {visibleReceipts.map((sale) => (
                    <ReceiptRow
                      key={sale.id}
                      sale={sale}
                      items={salesItemsMap[sale.id] || []}
                      expanded={expandedId === sale.id}
                      onToggle={() => setExpandedId(expandedId === sale.id ? null : sale.id)}
                      onSelectSale={onSelectSale}
                      onReimprint={onReimprint}
                      printingSaleId={printingSaleId}
                    />
                  ))}
                </ul>
                {!isFilteringReceipts && filteredSales.length > 10 && (
                  <button
                    type="button"
                    onClick={() => setShowAllReceipts((prev) => !prev)}
                    className="w-full py-2.5 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-xs font-black text-[var(--mg-text-secondary)] hover:border-[var(--mg-brand-border)] hover:text-[var(--mg-brand-text)] transition-colors"
                  >
                    {showAllReceipts ? 'Mostrar los últimos 10 recibos' : `Ver todos los recibos (${filteredSales.length})`}
                  </button>
                )}
              </div>
            ) : sales.length > 0 ? (
              <div className="bg-[var(--mg-bg-surface)] rounded-2xl border border-[var(--mg-border)] px-6 py-8 text-center shadow-[var(--mg-shadow-sm)]">
                <p className="text-sm font-black text-[var(--mg-text-primary)]">Sin recibos con ese filtro</p>
                <p className="text-xs text-[var(--mg-text-muted)] mt-1">Prueba limpiando la búsqueda o eligiendo otro método de pago.</p>
                <button
                  type="button"
                  onClick={() => { setReceiptQuery(''); setMethodFilter('all'); }}
                  className="mt-3 inline-flex min-h-[36px] items-center rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-3 text-xs font-bold text-[var(--mg-text-secondary)]"
                >
                  Limpiar filtros
                </button>
              </div>
            ) : (
              <div className="bg-[var(--mg-bg-surface)] rounded-2xl border border-[var(--mg-border)] px-6 py-10 flex flex-col items-center justify-center text-center shadow-[var(--mg-shadow-sm)]">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]">
                  <AppIcon name="carrito" size={28} />
                </span>
                <p className="text-sm font-black text-[var(--mg-text-primary)] mt-3">Sin ventas todavía</p>
                <p className="text-xs text-[var(--mg-text-muted)] mt-1 max-w-sm">
                  Tu primera venta del día aparecerá aquí para ver el detalle o reimprimir el recibo.
                </p>
                {!inWarehouse && (
                  <button
                    type="button"
                    onClick={() => onNavigate('/ventas')}
                    className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--mg-brand)] px-4 text-xs font-black text-[var(--mg-brand-contrast)] transition hover:bg-[var(--mg-brand-hover)] active:scale-95"
                  >
                    <AppIcon name="carrito" size={14} /> Registrar primera venta
                  </button>
                )}
              </div>
            )}
          </section>

          {showOrderChanges ? (
            <OrderChangesCard
              changes={orderChanges}
              orders={orderSales}
              onOpen={() => onNavigate('/ventas?tab=bitacora')}
              onFilter={(filter) => onNavigate(filter === 'cancelled' ? '/ventas?tab=pedidos&estado=cancelados' : '/ventas?tab=pedidos&estado=todos')}
            />
          ) : null}
        </div>

        <aside className="space-y-4">
          <section className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 sm:p-5 shadow-[var(--mg-shadow-sm)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-black uppercase tracking-[0.12em] text-[var(--mg-text-secondary)]">
                Tus cobros por método
              </h3>
              <span className="text-xs font-black text-[var(--mg-brand-text)] tabular-nums">
                {formatBs(totalMethods)}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--mg-bg-elevated)] flex">
              {totalMethods > 0 ? (
                <>
                  {cashPct > 0 ? <span style={{ width: `${cashPct}%` }} className="bg-[var(--mg-success)]" /> : null}
                  {qrPct > 0 ? <span style={{ width: `${qrPct}%` }} className="bg-[var(--mg-accent)]" /> : null}
                  {fiadoPct > 0 ? <span style={{ width: `${fiadoPct}%` }} className="bg-[var(--mg-gold)]" /> : null}
                </>
              ) : null}
            </div>
            <div className="space-y-2 text-xs font-semibold">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-[var(--mg-text-secondary)]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[var(--mg-success)]" /> Efectivo
                </span>
                <span className="font-black text-[var(--mg-text-primary)] tabular-nums">
                  {formatBs(totalCash)} <span className="text-[var(--mg-text-muted)] font-semibold">({cashPct}%)</span>
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-[var(--mg-text-secondary)]">
                  <span className="h-2.5 w-2.5 rounded-full bg-[var(--mg-accent)]" /> QR / Transferencia
                </span>
                <span className="font-black text-[var(--mg-text-primary)] tabular-nums">
                  {formatBs(totalQr)} <span className="text-[var(--mg-text-muted)] font-semibold">({qrPct}%)</span>
                </span>
              </div>
              {totalFiado > 0 ? (
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-[var(--mg-text-secondary)]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[var(--mg-gold)]" /> Fiado
                  </span>
                  <span className="font-black text-[var(--mg-text-primary)] tabular-nums">
                    {formatBs(totalFiado)} <span className="text-[var(--mg-text-muted)] font-semibold">({fiadoPct}%)</span>
                  </span>
                </div>
              ) : null}
            </div>
          </section>

          {sales.length > 0 && <DayRhythmCard sales={sales} />}

          <section className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 sm:p-5 shadow-[var(--mg-shadow-sm)] space-y-3">
            <h3 className="text-xs font-black uppercase tracking-[0.12em] text-[var(--mg-text-secondary)]">
              Lo que más vendiste hoy
            </h3>
            {topSoldItems.length > 0 ? (
              <ul className="space-y-2.5">
                {topSoldItems.map((item, idx) => (
                  <li key={item.name} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[var(--mg-text-primary)] truncate">
                        {idx + 1}. {item.name}
                      </span>
                      <span className="shrink-0 font-black text-[var(--mg-brand-text)] tabular-nums">
                        {formatUnits(item.qty)} uds
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--mg-bg-elevated)]">
                      <div
                        className="h-full rounded-full bg-[var(--mg-brand)]"
                        style={{ width: `${Math.max(12, Math.round((item.qty / topMaxQty) * 100))}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs font-medium text-[var(--mg-text-muted)]">
                Aquí verás el ranking por cantidad de los productos que vendas hoy.
              </p>
            )}
          </section>

          {lowStock.length > 0 && (
            <section className="bg-[var(--mg-gold-bg)] border border-[var(--mg-gold-border)] rounded-2xl p-4 sm:p-5 space-y-2.5">
              <p className="text-xs font-black text-[var(--mg-gold-text)] uppercase tracking-wider flex items-center gap-1.5">
                <AppIcon name="reloj" size={14} /> Por acabarse ({lowStock.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {lowStock.slice(0, 6).map((p) => (
                  <span
                    key={p.id || p.name}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--mg-gold-border)] bg-[var(--mg-bg-surface)] px-2.5 py-1 text-[11px] font-bold text-[var(--mg-text-primary)]"
                  >
                    <span>{p.name}</span>
                    {Number.isFinite(Number(p.stock)) && (
                      <span className="font-black text-[var(--mg-gold-text)] tabular-nums">{p.stock} uds</span>
                    )}
                  </span>
                ))}
                {lowStock.length > 6 && (
                  <span className="inline-flex items-center rounded-lg px-2 py-1 text-[11px] font-bold text-[var(--mg-gold-text)]">
                    +{lowStock.length - 6} más
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[var(--mg-text-secondary)] font-medium">
                Avisa al dueño para reponer a tiempo.
              </p>
            </section>
          )}
        </aside>
      </div>
    </motion.div>
  );
}
