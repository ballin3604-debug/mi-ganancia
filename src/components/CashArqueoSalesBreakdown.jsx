import { Fragment, useEffect, useMemo, useState } from 'react';
import { AppIcon } from './icons';
import { formatBs } from '../utils/currency';
import { parseOrderService } from '../utils/orderService';

function roundMoney(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function formatClock(date) {
  if (!date || Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' });
}

function formatShortDateTime(date) {
  if (!date || Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('es-BO', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function PaymentBadge({ method }) {
  const styles = {
    cash: 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]',
    qr: 'border-[var(--mg-info-bg)] bg-[var(--mg-info-bg)] text-[var(--mg-info)]',
    mixto: 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]',
    fiado: 'border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]',
  };
  const labels = {
    cash: 'Efectivo',
    qr: 'QR',
    mixto: 'Mixto',
    fiado: 'Fiado',
  };
  const icons = {
    cash: 'cash',
    qr: 'qr',
    mixto: 'mixto',
    fiado: 'fiado',
  };
  const key = labels[method] ? method : 'cash';
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-black whitespace-nowrap ${styles[key] || styles.cash}`}>
      <AppIcon name={icons[key] || 'cash'} size={11} />
      {labels[key] || 'Otro'}
    </span>
  );
}

function summarizeItems(items, itemCount) {
  if (Array.isArray(items) && items.length > 0) {
    return items
      .map((item) => {
        const qty = Number(item.quantity || 0);
        const name = item.productName || item.product_name || 'Producto';
        const pres = item.presentation ? ` (${item.presentation})` : '';
        return `${qty}× ${name}${pres}`;
      })
      .join(', ');
  }
  if (itemCount > 0) {
    return `${itemCount} ${itemCount === 1 ? 'unidad' : 'unidades'}`;
  }
  return 'Venta sin detalle de productos';
}

function formatClientDisplay(clientName) {
  const raw = String(clientName || '').trim();
  if (!raw || raw.toUpperCase() === 'S/N' || raw.toLowerCase() === 'consumidor final') return '';
  const parsed = parseOrderService(raw);
  if (parsed) {
    return parsed.customerName
      ? `${parsed.serviceLabel} · ${parsed.customerName}`
      : parsed.serviceLabel;
  }
  return raw;
}

export default function CashArqueoSalesBreakdown({
  arqueoId,
  breakdown,
  arqueoCashSales = 0,
  arqueoQrSales = 0,
  methodFilter = 'all',
  onMethodFilterChange,
  syncing = false,
  onRetrySync,
  onOpenReceipt,
}) {
  const [query, setQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState(() => new Set());

  useEffect(() => {
    setQuery('');
    setExpandedIds(new Set());
  }, [arqueoId]);

  const rows = breakdown?.rows || [];
  const counts = breakdown?.counts || { all: 0, cash: 0, qr: 0, mixto: 0, other: 0 };

  const spansMultipleDays = useMemo(() => {
    if (rows.length < 2) return false;
    const first = rows[0]?.createdAt;
    const last = rows[rows.length - 1]?.createdAt;
    if (!first || !last) return false;
    return first.toDateString() !== last.toDateString();
  }, [rows]);

  const filteredRows = useMemo(() => {
    const term = query.trim().toLocaleLowerCase('es-BO');
    return rows.filter((row) => {
      if (methodFilter === 'cash' && row.cashAmount <= 0) return false;
      if (methodFilter === 'qr' && row.qrAmount <= 0) return false;
      if (methodFilter === 'mixto' && !(row.method === 'mixto' || (row.cashAmount > 0 && row.qrAmount > 0))) {
        return false;
      }
      if (!term) return true;
      const itemsText = row.items
        .map((item) => `${item.productName || item.product_name || ''} ${item.presentation || ''}`)
        .join(' ');
      const searchable = [
        row.ticketLabel,
        row.clientName,
        row.sellerName,
        itemsText,
        row.method === 'cash' ? 'efectivo' : row.method,
        formatBs(row.total),
        formatBs(row.cashAmount),
        formatBs(row.qrAmount),
      ]
        .join(' ')
        .toLocaleLowerCase('es-BO');
      return searchable.includes(term);
    });
  }, [rows, methodFilter, query]);

  const filteredTotals = useMemo(() => {
    let cash = 0;
    let qr = 0;
    let total = 0;
    for (const row of filteredRows) {
      cash += row.cashAmount;
      qr += row.qrAmount;
      total += row.total;
    }
    return {
      cash: roundMoney(cash),
      qr: roundMoney(qr),
      total: roundMoney(total),
    };
  }, [filteredRows]);

  const cashDiff = Math.abs(roundMoney(breakdown?.totalCash || 0) - roundMoney(arqueoCashSales));
  const qrDiff = Math.abs(roundMoney(breakdown?.totalQr || 0) - roundMoney(arqueoQrSales));
  const hasSnapshotMismatch = !syncing && (cashDiff > 0.01 || qrDiff > 0.01);

  const filterChips = [
    { id: 'all', label: 'Todos', count: counts.all },
    { id: 'cash', label: 'Efectivo', count: counts.cash },
    { id: 'qr', label: 'QR', count: counts.qr },
    { id: 'mixto', label: 'Mixto', count: counts.mixto },
  ];

  const filterFooterLabel = methodFilter === 'cash'
    ? 'Total Efectivo'
    : methodFilter === 'qr'
      ? 'Total QR'
      : methodFilter === 'mixto'
        ? 'Total Mixto'
        : 'Total del turno';

  function toggleExpand(id) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)]">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]">
            <AppIcon name="recibo" size={15} />
          </span>
          <div className="min-w-0">
            <h3 className="text-xs font-black text-[var(--mg-text-primary)]">
              Desglose de ventas por ticket
            </h3>
            <p className="text-[10px] font-semibold text-[var(--mg-text-muted)]">
              {syncing
                ? 'Sincronizando tickets del turno...'
                : `${counts.all} ${counts.all === 1 ? 'ticket' : 'tickets'} · ${counts.cash} con efectivo · ${counts.qr} con QR${counts.mixto > 0 ? ` · ${counts.mixto} mixto${counts.mixto === 1 ? '' : 's'}` : ''}`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-2.5 py-1 text-[10px] font-black tabular-nums text-[var(--mg-success-text)]">
            <AppIcon name="cash" size={11} />
            Efectivo: {formatBs(breakdown?.totalCash || 0)}
          </span>
          <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--mg-info-bg)] bg-[var(--mg-info-bg)] px-2.5 py-1 text-[10px] font-black tabular-nums text-[var(--mg-info)]">
            <AppIcon name="qr" size={11} />
            QR: {formatBs(breakdown?.totalQr || 0)}
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-2.5 border-b border-[var(--mg-separator)] px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex max-w-full gap-1 overflow-x-auto rounded-xl bg-[var(--mg-bg-elevated)] p-1 scrollbar-none">
          {filterChips.map((chip) => {
            const active = methodFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => onMethodFilterChange?.(chip.id)}
                className={`inline-flex min-h-[30px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[10px] font-black transition-all ${
                  active
                    ? 'mg-orders-filter-active text-[var(--mg-brand-contrast)]'
                    : 'text-[var(--mg-text-secondary)] hover:bg-[var(--mg-bg-surface)]'
                }`}
              >
                {chip.label}
                <span className={`rounded-full px-1.5 py-0.5 text-[9px] tabular-nums ${
                  active ? 'bg-white/20' : 'bg-[var(--mg-bg-surface)] text-[var(--mg-text-muted)]'
                }`}>
                  {chip.count}
                </span>
              </button>
            );
          })}
        </div>

        <label className="relative block w-full sm:w-64">
          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--mg-text-muted)]">
            <AppIcon name="search" size={14} />
          </span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar ticket, producto o cliente..."
            aria-label="Buscar ventas del turno"
            className="mg-input min-h-[34px] !rounded-xl pl-8 pr-8 text-xs"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpiar búsqueda de ventas"
              className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]"
            >
              <AppIcon name="cerrar" size={11} />
            </button>
          ) : null}
        </label>
      </div>

      {hasSnapshotMismatch ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-3.5 py-2 text-[10px] font-semibold text-[var(--mg-gold-text)]">
          <span className="flex items-center gap-1.5">
            <AppIcon name="alerta" size={12} />
            {rows.length === 0
              ? 'Los tickets de este cierre aún no están descargados en este equipo o fueron modificados.'
              : 'La suma actual de tickets difiere del cierre guardado (algún ticket pudo editarse o anularse después).'}
          </span>
          {onRetrySync ? (
            <button
              type="button"
              onClick={onRetrySync}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--mg-gold-border)] bg-[var(--mg-bg-surface)] px-2 py-1 text-[10px] font-black text-[var(--mg-gold-text)] hover:brightness-105"
            >
              <AppIcon name="sincronizar" size={11} />
              Actualizar tickets
            </button>
          ) : null}
        </div>
      ) : null}

      {rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]">
            <AppIcon name={syncing ? 'sincronizar' : 'recibo'} size={18} className={syncing ? 'animate-spin' : ''} />
          </span>
          <p className="mt-2.5 text-xs font-black text-[var(--mg-text-primary)]">
            {syncing ? 'Cargando tickets del turno...' : 'Sin ventas registradas en este turno'}
          </p>
          <p className="mt-1 max-w-sm text-[11px] font-semibold text-[var(--mg-text-muted)]">
            {syncing
              ? 'Buscando el detalle de cada ticket cobrado en efectivo y QR.'
              : 'No se encontraron tickets cobrados entre la entrada y salida de este cierre.'}
          </p>
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-4 py-7 text-center">
          <p className="text-xs font-black text-[var(--mg-text-primary)]">Sin tickets que coincidan</p>
          <p className="mt-1 text-[11px] font-semibold text-[var(--mg-text-muted)]">
            Cambia el filtro de método de pago o limpia el texto de búsqueda.
          </p>
        </div>
      ) : (
        <>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-[11px]">
              <thead>
                <tr className="border-b border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] text-[9px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">
                  <th className="px-3.5 py-2.5">Ticket</th>
                  <th className="px-2.5 py-2.5">Detalle / Cliente</th>
                  <th className="px-2.5 py-2.5">Pago</th>
                  <th className="px-2.5 py-2.5 text-right text-[var(--mg-success-text)]">Efectivo</th>
                  <th className="px-2.5 py-2.5 text-right text-[var(--mg-info)]">QR</th>
                  <th className="px-2.5 py-2.5 text-right">Total</th>
                  <th className="w-12 px-3 py-2.5 text-right">Recibo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--mg-separator)]">
                {filteredRows.map((row) => {
                  const expanded = expandedIds.has(row.id);
                  const clientLabel = formatClientDisplay(row.clientName);
                  const itemsSummary = summarizeItems(row.items, row.itemCount);
                  return (
                    <Fragment key={row.id}>
                      <tr
                        onClick={() => toggleExpand(row.id)}
                        className="cursor-pointer transition-colors hover:bg-[var(--mg-bg-elevated)]"
                      >
                        <td className="whitespace-nowrap px-3.5 py-2.5 align-top">
                          <div className="flex items-center gap-1.5">
                            <AppIcon
                              name={expanded ? 'chevronDown' : 'siguiente'}
                              size={12}
                              className="text-[var(--mg-text-muted)]"
                            />
                            <span className="font-black tabular-nums text-[var(--mg-brand-text)]">
                              {row.ticketLabel}
                            </span>
                          </div>
                          <p className="mt-0.5 pl-4 text-[10px] font-semibold tabular-nums text-[var(--mg-text-muted)]">
                            {spansMultipleDays ? formatShortDateTime(row.createdAt) : formatClock(row.createdAt)}
                          </p>
                        </td>
                        <td className="max-w-[280px] px-2.5 py-2.5 align-top">
                          <p className="truncate font-bold text-[var(--mg-text-primary)]" title={itemsSummary}>
                            {itemsSummary}
                          </p>
                          {(clientLabel || row.sellerName) ? (
                            <p className="mt-0.5 truncate text-[10px] font-semibold text-[var(--mg-text-muted)]">
                              {[clientLabel, row.sellerName ? `Cajero: ${row.sellerName}` : ''].filter(Boolean).join(' · ')}
                            </p>
                          ) : null}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2.5 align-top">
                          <PaymentBadge method={row.method} />
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2.5 text-right align-top font-black tabular-nums text-[var(--mg-success-text)]">
                          {row.cashAmount > 0 ? formatBs(row.cashAmount) : <span className="font-semibold text-[var(--mg-text-faint)]">—</span>}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2.5 text-right align-top font-black tabular-nums text-[var(--mg-info)]">
                          {row.qrAmount > 0 ? formatBs(row.qrAmount) : <span className="font-semibold text-[var(--mg-text-faint)]">—</span>}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2.5 text-right align-top font-black tabular-nums text-[var(--mg-text-primary)]">
                          {formatBs(row.total)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right align-top">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              onOpenReceipt?.(row);
                            }}
                            title={`Ver recibo ${row.ticketLabel}`}
                            aria-label={`Ver recibo ${row.ticketLabel}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-[var(--mg-text-secondary)] transition-colors hover:border-[var(--mg-brand-border)] hover:bg-[var(--mg-brand-bg)] hover:text-[var(--mg-brand-text)]"
                          >
                            <AppIcon name="detalle" size={13} />
                          </button>
                        </td>
                      </tr>
                      {expanded ? (
                        <tr className="bg-[var(--mg-bg-elevated)]/70">
                          <td colSpan={7} className="px-4 py-2.5">
                            {row.items.length === 0 ? (
                              <p className="text-[10px] font-semibold text-[var(--mg-text-muted)]">
                                Sin líneas de productos descargadas para este ticket.
                              </p>
                            ) : (
                              <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-[9px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">
                                    Productos del ticket {row.ticketLabel}
                                  </span>
                                  {row.method === 'mixto' ? (
                                    <span className="text-[10px] font-bold text-[var(--mg-text-secondary)]">
                                      Pago mixto: <strong className="text-[var(--mg-success-text)]">{formatBs(row.cashAmount)} efectivo</strong> + <strong className="text-[var(--mg-info)]">{formatBs(row.qrAmount)} QR</strong>
                                    </span>
                                  ) : null}
                                </div>
                                <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                                  {row.items.map((item, index) => {
                                    const name = item.productName || item.product_name || 'Producto';
                                    const pres = item.presentation ? ` · ${item.presentation}` : '';
                                    const variant = item.variant ? ` (${item.variant})` : '';
                                    const subtotal = Number(item.subtotal ?? (Number(item.quantity || 0) * Number(item.price || 0)));
                                    return (
                                      <div
                                        key={item.id || `${row.id}-item-${index}`}
                                        className="flex items-center justify-between gap-2 rounded-lg border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-2.5 py-1.5 text-[10px]"
                                      >
                                        <span className="min-w-0 truncate font-semibold text-[var(--mg-text-primary)]">
                                          <strong className="text-[var(--mg-brand-text)]">{Number(item.quantity || 0)}×</strong> {name}{pres}{variant}
                                        </span>
                                        <span className="shrink-0 font-black tabular-nums text-[var(--mg-text-secondary)]">
                                          {formatBs(subtotal)}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] font-black">
                  <td colSpan={3} className="px-3.5 py-2.5 text-[11px] text-[var(--mg-text-primary)]">
                    {filterFooterLabel} ({filteredRows.length} {filteredRows.length === 1 ? 'ticket' : 'tickets'})
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-2.5 text-right text-xs tabular-nums text-[var(--mg-success-text)]">
                    {formatBs(filteredTotals.cash)}
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-2.5 text-right text-xs tabular-nums text-[var(--mg-info)]">
                    {formatBs(filteredTotals.qr)}
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-2.5 text-right text-xs tabular-nums text-[var(--mg-text-primary)]">
                    {formatBs(filteredTotals.total)}
                  </td>
                  <td className="px-3 py-2.5" />
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="divide-y divide-[var(--mg-separator)] md:hidden">
            {filteredRows.map((row) => {
              const expanded = expandedIds.has(row.id);
              const clientLabel = formatClientDisplay(row.clientName);
              const itemsSummary = summarizeItems(row.items, row.itemCount);
              return (
                <div key={row.id} className="p-3">
                  <button
                    type="button"
                    onClick={() => toggleExpand(row.id)}
                    className="w-full text-left"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-black tabular-nums text-[var(--mg-brand-text)]">
                          {row.ticketLabel}
                        </span>
                        <span className="text-[10px] font-semibold tabular-nums text-[var(--mg-text-muted)]">
                          {spansMultipleDays ? formatShortDateTime(row.createdAt) : formatClock(row.createdAt)}
                        </span>
                        <PaymentBadge method={row.method} />
                      </div>
                      <span className="shrink-0 text-xs font-black tabular-nums text-[var(--mg-text-primary)]">
                        {formatBs(row.total)}
                      </span>
                    </div>
                    <p className="mt-1.5 truncate text-[11px] font-bold text-[var(--mg-text-primary)]">
                      {itemsSummary}
                    </p>
                    {(clientLabel || row.sellerName) ? (
                      <p className="mt-0.5 truncate text-[10px] font-semibold text-[var(--mg-text-muted)]">
                        {[clientLabel, row.sellerName ? `Cajero: ${row.sellerName}` : ''].filter(Boolean).join(' · ')}
                      </p>
                    ) : null}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-black tabular-nums ${
                        row.cashAmount > 0
                          ? 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]'
                          : 'border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-faint)]'
                      }`}>
                        Efectivo: {formatBs(row.cashAmount)}
                      </span>
                      <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-black tabular-nums ${
                        row.qrAmount > 0
                          ? 'border-[var(--mg-info-bg)] bg-[var(--mg-info-bg)] text-[var(--mg-info)]'
                          : 'border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-faint)]'
                      }`}>
                        QR: {formatBs(row.qrAmount)}
                      </span>
                    </div>
                  </button>
                  {expanded ? (
                    <div className="mt-2.5 space-y-1.5 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-2.5">
                      {row.items.length > 0 ? (
                        row.items.map((item, index) => (
                          <div key={item.id || `${row.id}-m-${index}`} className="flex items-center justify-between gap-2 text-[10px]">
                            <span className="min-w-0 truncate font-semibold text-[var(--mg-text-primary)]">
                              <strong className="text-[var(--mg-brand-text)]">{Number(item.quantity || 0)}×</strong> {item.productName || item.product_name || 'Producto'}
                            </span>
                            <span className="shrink-0 font-black tabular-nums text-[var(--mg-text-secondary)]">
                              {formatBs(Number(item.subtotal ?? (Number(item.quantity || 0) * Number(item.price || 0))))}
                            </span>
                          </div>
                        ))
                      ) : (
                        <p className="text-[10px] font-semibold text-[var(--mg-text-muted)]">Sin productos descargados.</p>
                      )}
                      {onOpenReceipt ? (
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(row)}
                          className="mt-1 inline-flex items-center gap-1 text-[10px] font-black text-[var(--mg-brand-text)]"
                        >
                          <AppIcon name="detalle" size={12} /> Ver recibo completo
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}

            <div className="bg-[var(--mg-bg-elevated)] p-3">
              <div className="flex items-center justify-between text-[11px] font-black text-[var(--mg-text-primary)]">
                <span>{filterFooterLabel} ({filteredRows.length})</span>
                <span className="tabular-nums">{formatBs(filteredTotals.total)}</span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] font-black tabular-nums">
                <span className="text-[var(--mg-success-text)]">Efectivo: {formatBs(filteredTotals.cash)}</span>
                <span className="text-[var(--mg-text-faint)]">·</span>
                <span className="text-[var(--mg-info)]">QR: {formatBs(filteredTotals.qr)}</span>
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
