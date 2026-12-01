import { formatBs } from '../../utils/currency';
import { AppIcon } from '../icons';

export function TopProductsCard({ data = [], maxBars = 5 }) {
  const items = data.slice(0, maxBars);
  const maxVal = Math.max(...items.map((d) => d.value), 1);

  return (
    <div className="flex h-full flex-col rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-5 shadow-[var(--mg-shadow-sm)]">
      <div className="mb-4 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="flex items-center gap-2 text-sm font-black tracking-tight text-[var(--mg-text-primary)]">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]">
              <AppIcon name="reportes" size={13} />
            </span>
            <span className="truncate">Productos más vendidos</span>
          </h4>
          <p className="mt-1 text-[11px] font-medium text-[var(--mg-text-muted)]">
            Unidades y dinero de hoy
          </p>
        </div>

        <span className="shrink-0 rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--mg-text-muted)]">
          Top {maxBars}
        </span>
      </div>

      {items.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--mg-border)] bg-[var(--mg-bg-elevated)]/40 py-8 text-center">
          <p className="text-xs font-medium text-[var(--mg-text-muted)]">
            Aún no hay productos vendidos hoy.
          </p>
        </div>
      ) : (
        <div className="flex-1 space-y-2">
          {items.map((d, i) => {
            const pct = Math.max(8, Math.round((d.value / maxVal) * 100));
            return (
              <div
                key={d.label || i}
                className="group relative flex items-center justify-between gap-2.5 overflow-hidden rounded-xl border border-[var(--mg-border)]/80 bg-[var(--mg-bg-elevated)]/70 px-3 py-2.5 transition-colors hover:border-[var(--mg-border-hover)]"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 bg-[var(--mg-success-bg)] transition-all duration-300"
                  style={{ width: `${pct}%`, opacity: 0.45 }}
                />

                <div className="relative z-10 flex min-w-0 flex-1 items-center gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-[11px] font-extrabold tabular-nums text-[var(--mg-text-muted)]">
                    {i + 1}
                  </span>

                  <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--mg-border)] bg-[var(--mg-bg-surface)]">
                    {d.image ? (
                      <img
                        src={d.image}
                        alt={d.label}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <AppIcon name="paquete" size={13} className="text-[var(--mg-text-muted)]" />
                    )}
                  </div>

                  <p className="truncate text-xs font-black uppercase tracking-tight text-[var(--mg-text-primary)]">
                    {d.label}
                  </p>
                </div>

                <div className="relative z-10 shrink-0 text-right tabular-nums">
                  <p className="text-xs font-black leading-tight text-[var(--mg-text-primary)]">
                    {d.value} ud.
                  </p>
                  <p className="mt-0.5 text-[10px] font-medium leading-tight text-[var(--mg-text-muted)]">
                    {d.value} ud. ·{' '}
                    <span className="font-bold text-[var(--mg-gold-text)]">
                      {formatBs(d.revenue)}
                    </span>
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
