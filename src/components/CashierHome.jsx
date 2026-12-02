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

function ReceiptRow({ sale, items, expanded, onToggle, onSelectSale, onReimprint, printingSaleId }) {
  const date = sale.createdAt?.toDate ? sale.createdAt.toDate() : new Date(sale.createdAt || Date.now());
  const time = date.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' });
  const method = sale.paymentMethod || sale.payment_method || 'cash';
  const methodLabel = method === 'qr' ? 'QR' : method === 'mixto' ? 'Mixto' : method === 'fiado' ? 'Fiado' : 'Efectivo';

  return (
    <li className={`rounded-2xl border transition-colors overflow-hidden ${expanded ? 'bg-[var(--mg-accent-bg-soft)] border-[var(--mg-accent-border)]' : 'bg-[var(--mg-bg-surface)] border-[var(--mg-border)]'}`}>
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center gap-3 px-4 py-3.5 text-left cursor-pointer min-h-[54px]"
      >
        <span className="font-mono text-xs font-extrabold text-[var(--mg-text-muted)] shrink-0">{time}</span>
        <span className="flex-1 min-w-0 truncate text-sm font-bold text-[var(--mg-text-primary)]">
          {sale.clientName || 'Cliente Ocasional'}
        </span>
        <span className="hidden sm:inline-flex rounded-md border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-[var(--mg-text-muted)]">
          {methodLabel}
        </span>
        <SyncStatusBadge status={sale.sync_status} className="hidden sm:inline-flex" />
        <span className="text-sm font-black text-[var(--mg-brand-text)] tabular-nums shrink-0">{formatBs(sale.total)}</span>
        <span className={`inline-flex w-7 h-7 items-center justify-center rounded-full border transition-all shrink-0 ${expanded ? 'bg-[var(--mg-accent)] text-white border-[var(--mg-accent)] rotate-180' : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)] border-[var(--mg-border)]'}`}>
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" />
          </svg>
        </span>
      </button>
      {expanded && (
        <div className="px-4 pb-3.5">
          <div className="flex items-start justify-between gap-3 flex-wrap border-t border-[var(--mg-accent-border)] pt-3">
            <div className="flex flex-wrap gap-1.5 flex-1 min-w-0">
              {items.length > 0 ? (
                items.map((it, idx) => (
                  <span key={idx} className="bg-[var(--mg-bg-surface)] border border-[var(--mg-border)] px-2 py-1 rounded-md font-semibold text-[11px] text-[var(--mg-text-secondary)] tabular-nums">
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
                  className="px-2.5 py-1.5 bg-[var(--mg-bg-surface)] hover:bg-[var(--mg-bg-elevated)] border border-[var(--mg-border)] text-[var(--mg-text-secondary)] text-[11px] font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1 min-h-[32px]"
                >
                  <AppIcon name="detalle" size={13} /> Detalle
                </button>
              )}
              {onReimprint && (
                <button
                  type="button"
                  onClick={() => onReimprint(sale)}
                  disabled={printingSaleId === sale.id}
                  className="px-2.5 py-1.5 bg-[var(--mg-accent)] hover:bg-[var(--mg-accent-hover)] text-white text-[11px] font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1 min-h-[32px] disabled:opacity-50"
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

  const sortedSales = useMemo(() => (
    [...sales].sort((a, b) => {
      const da = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt || 0);
      const db = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt || 0);
      return db - da;
    })
  ), [sales]);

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
      className="w-full max-w-5xl mx-auto p-4 sm:p-6 space-y-5 pb-16"
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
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
            <div className="flex items-center gap-2">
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
          <p className="text-xs text-[var(--mg-text-muted)] font-medium mt-1">
            {businessName} · {todayStr}
          </p>
          {isLocalCashier ? (
            <p className="text-[11px] text-[var(--mg-text-faint)] font-semibold mt-0.5 truncate">
              {activeBranch?.name || 'Sucursal'} · PC autorizada{terminalSession?.roleLabel ? ` · ${terminalSession.roleLabel}` : ''}
            </p>
          ) : user?.email && (
            <p className="text-[11px] text-[var(--mg-text-faint)] font-medium mt-0.5 truncate">
              Cuenta vinculada: {user.email}
            </p>
          )}
          {looksLikeEmail && !editingName && (
            <p className="text-[11px] font-bold text-[var(--mg-gold-text)] mt-1">
              Toca el lápiz y pon tu nombre para que salga en las ventas.
            </p>
          )}
        </div>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[var(--mg-success-text)] bg-[var(--mg-success-bg)] border border-[var(--mg-success-border)] px-3 py-1.5 rounded-full shrink-0">
          <span className="h-2 w-2 rounded-full bg-[var(--mg-success)]" aria-hidden="true" />
          {isLocalCashier ? 'PC autorizada' : (memberShift ? 'Mi turno' : 'Cajero móvil')}
        </span>
      </div>

      {inWarehouse ? (
        <div className="w-full bg-[var(--mg-gold-bg)] border border-[var(--mg-gold-border)] rounded-3xl p-5 space-y-3">
          <p className="text-sm font-black text-[var(--mg-gold-text)]">
            Estás en {activeBranch?.name || 'un almacén'}: aquí no se vende
          </p>
          <div className="flex gap-2 flex-wrap">
            {sellBranches.map((b) => (
              <button
                key={b.id} type="button" onClick={() => { selectBranch(b.id); onNavigate('/ventas'); }}
                className="px-3 py-2 rounded-xl text-xs font-black bg-[var(--mg-accent)] hover:bg-[var(--mg-accent-hover)] text-white active:scale-95 transition-colors min-h-[40px]"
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
          className="w-full text-[var(--mg-brand-contrast)] rounded-3xl p-5 sm:p-6 flex items-center gap-4 text-left group active:scale-[0.99] transition-all"
          style={{ background: 'linear-gradient(135deg, var(--mg-brand) 0%, var(--mg-brand-hover) 100%)', boxShadow: 'var(--mg-shadow-md)' }}
        >
          <span className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
            <AppIcon name="carrito" size={24} />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-lg font-black">Nueva venta</span>
            <span className="block text-xs opacity-85 font-medium mt-0.5">Toca, cobra y registra tu venta al instante</span>
          </span>
          <span className="w-9 h-9 rounded-full bg-[var(--mg-gold)] flex items-center justify-center shrink-0 transition-transform group-hover:translate-x-0.5">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="#fff" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </span>
        </button>
      )}

      <CashierCashSessionPanel />

      {!isLocalCashier ? (
        <div className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-3 ${
          !memberShift
            ? 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)]'
            : shiftStatus?.active
              ? 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)]'
              : 'border-[var(--mg-border)] bg-[var(--mg-bg-surface)]'
        }`}>
          <div className="flex min-w-0 items-center gap-2.5">
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white ${
              !memberShift ? 'bg-[var(--mg-gold)]' : shiftStatus?.active ? 'bg-[var(--mg-success)]' : 'bg-[var(--mg-text-faint)]'
            }`}>
              <AppIcon name={memberShift ? 'reloj' : 'alerta'} size={15} />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-black text-[var(--mg-text-primary)]">
                {memberShift ? `${memberShift.label} · ${formatShiftRange(memberShift)}` : 'Sin turno asignado'}
              </p>
              <p className="text-[10px] font-semibold text-[var(--mg-text-muted)]">
                {memberShift ? `${formatShiftDays(memberShift.days)} · ${describeShiftStatus(shiftStatus, now)}` : 'El dueño debe asignarte un horario en Equipo.'}
              </p>
            </div>
          </div>
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-[9px] font-black uppercase tracking-wide ${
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

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-sm)]">
            <p className="text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Mis ventas hoy</p>
            <p className="mt-1 text-2xl font-black text-[var(--mg-text-primary)] tabular-nums">{sales.length}</p>
            <p className="mt-0.5 text-[11px] font-semibold text-[var(--mg-text-muted)] truncate">
              {sales.length > 0 ? `Prom. ${formatBs(avgTicket)}` : 'Listo para cobrar'}
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] p-4 shadow-[var(--mg-shadow-sm)]">
            <p className="text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-secondary)]">Total cobrado</p>
            <p className="mt-1 text-2xl font-black text-[var(--mg-brand-text)] tabular-nums">{formatBs(totalCobrado)}</p>
            <p className="mt-0.5 text-[11px] font-semibold text-[var(--mg-text-secondary)] truncate">
              Efectivo + QR del turno
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-sm)]">
            <p className="text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Efectivo / QR</p>
            <p className="mt-1.5 text-sm font-black text-[var(--mg-text-primary)] tabular-nums">
              {formatBs(totalCash)} <span className="text-[var(--mg-text-faint)] font-bold">/</span> {formatBs(totalQr)}
            </p>
            <p className="mt-1 text-[11px] font-semibold text-[var(--mg-text-muted)] truncate">
              {totalFiado > 0 ? `Fiado: ${formatBs(totalFiado)}` : 'Desglose para tu arqueo'}
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-sm)]">
            <p className="text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Artículos vendidos</p>
            <p className="mt-1 text-2xl font-black text-[var(--mg-text-primary)] tabular-nums">{formatUnits(totalUnitsSold)}</p>
            <p className="mt-0.5 text-[11px] font-semibold text-[var(--mg-text-muted)] truncate">
              {distinctItems > 0 ? `${distinctItems} producto${distinctItems === 1 ? '' : 's'} distintos` : 'Unidades de hoy'}
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
        <div className="space-y-5 min-w-0">
          <section>
            <h2 className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--mg-text-secondary)] mb-3 flex items-center gap-2">
              <span className="w-1 h-3.5 rounded-full bg-[var(--mg-gold)]" />
              Mis recibos de hoy ({sales.length})
            </h2>
            {sortedSales.length > 0 ? (
              <ul className="space-y-2">
                {sortedSales.map((sale) => (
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
            ) : (
              <div className="bg-[var(--mg-bg-surface)] rounded-2xl border border-[var(--mg-border)] px-6 py-8 flex flex-col items-center justify-center text-center shadow-[var(--mg-shadow-sm)]">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]">
                  <AppIcon name="carrito" size={28} />
                </span>
                <p className="text-sm font-black text-[var(--mg-text-primary)] mt-3">Sin ventas todavía</p>
                <p className="text-xs text-[var(--mg-text-muted)] mt-1 max-w-xs">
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
          <section className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-sm)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-black uppercase tracking-[0.12em] text-[var(--mg-text-secondary)]">
                Tus cobros por método
              </h3>
              <span className="text-[11px] font-bold text-[var(--mg-text-muted)] tabular-nums">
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
            <div className="space-y-1.5 text-xs font-semibold">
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

          <section className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-sm)] space-y-3">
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
            <section className="bg-[var(--mg-gold-bg)] border border-[var(--mg-gold-border)] rounded-2xl p-4">
              <p className="text-xs font-black text-[var(--mg-gold-text)] uppercase tracking-wider flex items-center gap-1.5">
                <AppIcon name="reloj" size={14} /> Por acabarse ({lowStock.length})
              </p>
              <p className="text-xs text-[var(--mg-text-secondary)] mt-1.5 font-medium leading-relaxed">
                {lowStock.slice(0, 5).map((p) => p.name).join(' · ')}
                {lowStock.length > 5 ? ` y ${lowStock.length - 5} más` : ''}. Avisa al dueño para reponer.
              </p>
            </section>
          )}
        </aside>
      </div>
    </motion.div>
  );
}
