const STATUS_STYLES = {
  regular: {
    pill: 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]',
    count: 'bg-[var(--mg-success)]/20 text-[var(--mg-success-text)]',
  },
  edited: {
    pill: 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]',
    count: 'bg-[var(--mg-gold)]/20 text-[var(--mg-gold-text)]',
  },
  cancelled: {
    pill: 'border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]',
    count: 'bg-[var(--mg-danger)]/20 text-[var(--mg-danger)]',
  },
  all: {
    pill: 'border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]',
    count: 'bg-[var(--mg-brand)]/25 text-[var(--mg-brand-text)]',
  },
};

export default function OrderChangesCard({
  changes = [],
  orders = [],
  onOpen,
  onFilter,
  className = '',
}) {
  const cancelledOrders = orders.filter((order) => String(order?.status || '').toLowerCase() === 'cancelled').length;
  const activeOrders = orders.filter((order) => String(order?.status || '').toLowerCase() !== 'cancelled');
  const editedIds = new Set(
    changes
      .filter((change) => ['edited', 'edit', 'cancelled_after_edit'].includes(change?.changeType))
      .map((change) => change.saleId)
  );
  const edited = activeOrders.filter((order) => editedIds.has(order.id) || Number(order.editCount || 0) > 0).length;
  const regular = Math.max(0, activeOrders.length - edited);

  const items = [
    { key: 'regular', label: 'Regulares', count: regular },
    { key: 'edited', label: 'Editados', count: edited },
    { key: 'cancelled', label: 'Cancelados', count: cancelledOrders },
    { key: 'all', label: 'Totales', count: orders.length },
  ];

  return (
    <section
      className={`rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-4 py-3.5 shadow-[var(--mg-shadow-sm)] sm:px-5 ${className}`}
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="h-3.5 w-1 rounded-full bg-[var(--mg-brand)]" aria-hidden="true" />
            <h2 className="text-sm font-black tracking-tight text-[var(--mg-text-primary)]">
              Pedidos de hoy
            </h2>
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--mg-accent-text)]" aria-hidden="true" />
          </div>
          <p className="mt-0.5 text-[11px] font-medium text-[var(--mg-text-muted)]">
            Selecciona un cuadro para ver sus ventas y totales.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {items.map((item) => {
            const style = STATUS_STYLES[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onFilter && onFilter(item.key)}
                aria-label={`Ver ${item.label.toLowerCase()} en el reporte de ventas`}
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition-transform hover:brightness-110 active:scale-95 ${style.pill}`}
              >
                <span>{item.label}</span>
                <span
                  className={`inline-flex min-w-[20px] items-center justify-center rounded-md px-1.5 py-0.5 text-[11px] font-black tabular-nums ${style.count}`}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>

        {onOpen && (
          <button
            type="button"
            onClick={onOpen}
            className="inline-flex shrink-0 items-center gap-1 self-start text-xs font-bold text-[var(--mg-brand-text)] transition-colors hover:text-[var(--mg-accent-text)] lg:self-center"
          >
            <span>Ver bitácora</span>
            <span aria-hidden="true">→</span>
          </button>
        )}
      </div>
    </section>
  );
}
