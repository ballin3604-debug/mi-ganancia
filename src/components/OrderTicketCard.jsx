import { AppIcon } from './icons';
import { parseOrderService } from '../utils/orderService';

function formatBs(amount) {
  return `Bs ${Number(amount || 0).toFixed(2)}`;
}

function relativeOrderTime(value) {
  const date = value?.toDate ? value.toDate() : new Date(value);
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000));
  if (minutes < 1) return 'Ahora';
  if (minutes < 60) return `Hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Hace ${hours} h`;
  return date.toLocaleDateString('es-BO', { day: 'numeric', month: 'short' });
}

export default function OrderTicketCard({
  sale,
  number,
  items = [],
  changesCount = 0,
  selected = false,
  modificationLocked = false,
  paymentMeta,
  onSelect,
  onCancel,
  onModify,
  onReceipt,
}) {
  const cancelled = sale.status === 'cancelled' || sale.status === 'voided';
  const units = sale.item_count ?? items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const displayNumber = number ? `#${String(number).padStart(4, '0')}` : '#----';
  const clientName = sale.clientName || sale.client_name || 'Sin cliente';
  const seller = sale.seller_name || sale.sellerName || '';

  return (
    <article
      className={`relative flex flex-col overflow-hidden rounded-2xl border bg-[var(--mg-bg-surface)] transition-all ${
        selected
          ? 'border-[var(--mg-accent-border)] shadow-[var(--mg-shadow-md)]'
          : 'border-[var(--mg-border)] shadow-[var(--mg-shadow-sm)] hover:border-[var(--mg-border-hover)]'
      }`}
    >
      <span
        aria-hidden="true"
        className={`absolute inset-y-0 left-0 w-1 ${cancelled ? 'bg-[var(--mg-danger)]' : 'bg-[var(--mg-brand)]'}`}
      />

      <button
        type="button"
        onClick={onSelect}
        aria-expanded={selected}
        className="flex w-full flex-1 flex-col p-4 pl-5 text-left transition-colors hover:bg-[var(--mg-bg-elevated)]"
      >
        <div className="flex w-full items-start justify-between gap-2">
          <span
            className={`text-2xl font-black leading-none tracking-tight tabular-nums ${
              cancelled ? 'text-[var(--mg-text-muted)] line-through' : 'text-[var(--mg-accent-text)]'
            }`}
          >
            {displayNumber}
          </span>
          <span className="shrink-0 text-[11px] font-medium text-[var(--mg-text-muted)]">
            {relativeOrderTime(sale.createdAt || sale.created_at)}
          </span>
        </div>

        {(() => {
          const parsedService = parseOrderService(clientName);
          if (parsedService) {
            return (
              <div className="mt-2.5 space-y-0.5">
                <p className="flex items-center gap-1.5 text-sm font-black text-[var(--mg-text-primary)]">
                  <AppIcon
                    name={parsedService.mode === 'para_llevar' ? 'paquete' : 'restaurante'}
                    size={14}
                    className="text-[var(--mg-brand-text)] shrink-0"
                  />
                  <span className="truncate">{parsedService.serviceLabel}</span>
                </p>
                {parsedService.customerName && (
                  <p className="truncate text-xs font-bold text-[var(--mg-text-secondary)]">
                    {parsedService.customerName}
                  </p>
                )}
              </div>
            );
          }
          return <p className="mt-2.5 truncate text-sm font-black text-[var(--mg-text-primary)]">{clientName}</p>;
        })()}
        <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] font-medium text-[var(--mg-text-muted)]">
          {paymentMeta?.icon ? (
            <AppIcon
              name={paymentMeta.icon}
              size={12}
              className={sale.paymentMethod === 'cash' ? 'text-[var(--mg-success-text)]' : 'text-[var(--mg-text-muted)]'}
            />
          ) : null}
          <span className="truncate">
            {paymentMeta?.label || 'Efectivo'}{seller ? ` · ${seller}` : ''}
          </span>
        </p>

        <div className="mt-3 min-h-[60px] flex-1 space-y-1 text-xs font-semibold text-[var(--mg-text-secondary)]">
          {items.length === 0 ? (
            <p className="text-[11px] text-[var(--mg-text-muted)]">Cargando productos…</p>
          ) : items.slice(0, 3).map((item, index) => (
            <p key={item.id || `${sale.id}-${index}`} className="truncate">
              <span className="font-black text-[var(--mg-accent-text)]">{item.quantity}x</span>{' '}
              <span className="text-[var(--mg-text-primary)]">{item.productName}</span>
            </p>
          ))}
          {items.length > 3 ? (
            <p className="text-[10px] font-medium text-[var(--mg-text-muted)]">+{items.length - 3} productos más</p>
          ) : null}
          {String(sale.saleNotes || sale.sale_notes || '').trim() ? (
            <p className="mt-1.5 flex items-start gap-1 rounded-lg border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-2 py-1 text-[10px] font-bold text-[var(--mg-gold-text)]">
              <AppIcon name="texto" size={11} className="mt-0.5 shrink-0" />
              <span className="line-clamp-2">Cocina: {String(sale.saleNotes || sale.sale_notes).trim()}</span>
            </p>
          ) : null}
        </div>

        <div className="mt-2.5 flex w-full justify-end">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-wide ${
              cancelled
                ? 'border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]'
                : 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]'
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" /> {cancelled ? 'Cancelado' : 'En curso'}
          </span>
        </div>

        <div className="mt-2.5 flex w-full items-center justify-between gap-2 border-t border-[var(--mg-separator)] pt-2.5">
          <span className="text-[11px] font-medium text-[var(--mg-text-muted)]">
            {units} {Number(units) === 1 ? 'unidad' : 'unidades'}{changesCount > 0 ? ` · ${changesCount} ${changesCount === 1 ? 'ajuste' : 'ajustes'}` : ''}
          </span>
          <span
            className={`text-base font-black tabular-nums ${
              cancelled ? 'text-[var(--mg-text-muted)] line-through' : 'text-[var(--mg-accent-text)]'
            }`}
          >
            {formatBs(sale.total)}
          </span>
        </div>
      </button>

      {selected ? (
        <div id={`order-details-${sale.id}`} className="border-t border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] p-3.5 pl-4">
          {cancelled ? (
            <div className="mb-3 rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-3 py-2.5">
              <p className="text-[11px] font-black text-[var(--mg-danger)]">Este pedido fue cancelado</p>
              <p className="mt-0.5 text-[10px] font-semibold text-[var(--mg-text-secondary)]">
                {sale.stockReturned === false ? 'El stock no se devolvió.' : 'Los productos volvieron al inventario.'}
                {sale.cancellationReason ? ` Motivo: ${sale.cancellationReason}` : ''}
              </p>
            </div>
          ) : null}

          {items.length === 0 ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-4 py-6 text-xs font-bold text-[var(--mg-text-muted)]">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--mg-brand)] border-t-transparent" />
              Cargando el detalle…
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)]">
              {items.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 border-b border-[var(--mg-separator)] px-3 py-2.5 last:border-b-0">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-7 min-w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-1 text-[10px] font-black tabular-nums text-[var(--mg-success-text)]">
                      {item.quantity}×
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[var(--mg-text-primary)]">{item.productName}</p>
                      <p className="mt-0.5 truncate text-[10px] font-semibold text-[var(--mg-text-muted)]">
                        {item.presentation ? `${item.presentation} · ` : ''}{formatBs(item.price)} c/u
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 text-xs font-black tabular-nums text-[var(--mg-text-primary)]">
                    {formatBs(item.subtotal ?? Number(item.quantity || 0) * Number(item.price || 0))}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {changesCount > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-2 py-1 text-[10px] font-black text-[var(--mg-gold-text)]">
                <AppIcon name="editar" size={10} /> {changesCount} {changesCount === 1 ? 'ajuste' : 'ajustes'}
              </span>
            ) : null}
            {sale.stockReturned === false ? (
              <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-2 py-1 text-[10px] font-black text-[var(--mg-gold-text)]">
                <AppIcon name="alerta" size={10} /> Stock no devuelto
              </span>
            ) : null}
            {!cancelled && modificationLocked ? (
              <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-2 py-1 text-[10px] font-bold text-[var(--mg-text-muted)]">
                <AppIcon name="reloj" size={11} /> Plazo de 30 min vencido · Solo dueño
              </span>
            ) : null}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {!cancelled && !modificationLocked ? (
                <>
                  <button
                    type="button"
                    onClick={onCancel}
                    className="mg-orders-btn-danger inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-3 text-[10px] font-black text-white transition-all hover:brightness-110"
                  >
                    <AppIcon name="cancelar" size={13} /> Cancelar pedido
                  </button>
                  <button
                    type="button"
                    onClick={onModify}
                    className="mg-orders-btn-gold inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-3 text-[10px] font-black text-white transition-all hover:brightness-110"
                  >
                    <AppIcon name="editar" size={13} /> Modificar / quitar
                  </button>
                </>
              ) : null}
              <button
                type="button"
                onClick={onReceipt}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] px-3 text-[10px] font-black text-[var(--mg-accent-text)] transition-colors hover:bg-[var(--mg-accent)] hover:text-white"
              >
                <AppIcon name="recibo" size={13} /> Ver recibo
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </article>
  );
}
