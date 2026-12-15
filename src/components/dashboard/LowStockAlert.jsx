import { AppIcon } from '../icons';

export function LowStockAlert({ items = [], onNavigate, reorderPath = '/compras?tab=proformas' }) {
  if (items.length === 0) return null;

  return (
    <section className="rounded-2xl border border-[var(--mg-danger-border)] bg-[var(--mg-bg-surface)] px-3.5 py-3 shadow-[var(--mg-shadow-sm)] sm:px-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]">
            <AppIcon name="reloj" size={13} />
          </span>
          <h3 className="text-xs font-black text-[var(--mg-brand-text)]">Alertas de bajo stock</h3>
          <span className="shrink-0 rounded-full border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-[var(--mg-danger)]">
            {items.length} urgente{items.length === 1 ? '' : 's'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onNavigate && onNavigate('/inventario')}
          className="text-[11px] font-bold text-[var(--mg-text-secondary)] transition-colors hover:text-[var(--mg-brand-text)]"
        >
          Ver inventario →
        </button>
      </div>

      <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
        {items.slice(0, 6).map((product) => (
          <li key={product.id} className="flex items-center gap-2 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 py-1.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-black text-[var(--mg-text-primary)]">{product.name}</p>
              <p className="text-[10px] font-bold text-[var(--mg-danger)] tabular-nums">
                Stock: {product.stock} · Mín: {product.minStock || 5}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate && onNavigate(reorderPath, { state: { reorderProductId: product.id } })}
              className="shrink-0 rounded-lg bg-[var(--mg-accent)] px-2 py-1 text-[10px] font-black text-white transition-colors hover:bg-[var(--mg-accent-hover)]"
            >
              + Reordenar
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
