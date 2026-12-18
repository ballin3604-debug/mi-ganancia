import { AnimatePresence, motion } from 'motion/react';
import { formatBs } from '../../utils/currency';
import { AppIcon } from '../icons';

function formatUnits(value) {
  const num = Number(value || 0);
  return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.?0+$/, '');
}

export function TopProductsCard({
  data = [],
  selectedSubcategory = null,
  onClearSubcategory,
  isToday = true,
  groupLabel = 'subcategoría',
}) {
  const items = data;
  const maxVal = Math.max(...items.map((d) => Number(d.value || 0)), 1);
  const totalUnits = items.reduce((sum, d) => sum + Number(d.value || 0), 0);
  const totalRevenue = items.reduce((sum, d) => sum + Number(d.revenue || 0), 0);
  const accentColor = selectedSubcategory?.color || null;

  return (
    <div className="flex h-full flex-col rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-5 shadow-[var(--mg-shadow-sm)]">
      <div className="mb-3.5 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="flex items-center gap-2 text-sm font-black tracking-tight text-[var(--mg-text-primary)]">
            <span
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]"
              style={accentColor ? {
                borderColor: `${accentColor}55`,
                backgroundColor: `${accentColor}18`,
                color: accentColor,
              } : undefined}
            >
              <AppIcon name="reportes" size={13} />
            </span>
            <span className="truncate">Desglose de productos</span>
          </h4>
          {selectedSubcategory ? (
            <p className="mt-1 flex items-center gap-1.5 text-[11px] font-bold text-[var(--mg-text-secondary)]">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: selectedSubcategory.color }}
              />
              <span className="truncate">{selectedSubcategory.label}</span>
            </p>
          ) : (
            <p className="mt-1 text-[11px] font-medium text-[var(--mg-text-muted)]">
              {isToday
                ? `Todos los rubros · toca una ${groupLabel} para filtrar`
                : `Unidades y dinero del día · toca una ${groupLabel}`}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {selectedSubcategory && onClearSubcategory ? (
            <button
              type="button"
              onClick={onClearSubcategory}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 py-0.5 text-[10px] font-black text-[var(--mg-text-secondary)] transition-colors hover:border-[var(--mg-brand-border)] hover:text-[var(--mg-brand-text)]"
            >
              Todos ✕
            </button>
          ) : (
            <span className="shrink-0 rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--mg-text-muted)]">
              {items.length} {items.length === 1 ? 'producto' : 'productos'}
            </span>
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] px-4 py-8 text-center">
          <p className="text-xs font-medium text-[var(--mg-text-muted)]">
            {selectedSubcategory
              ? `No hay productos vendidos en ${selectedSubcategory.label}.`
              : isToday
                ? 'Aún no hay productos vendidos hoy.'
                : 'No hay productos vendidos en esta fecha.'}
          </p>
        </div>
      ) : (
        <>
          <AnimatePresence mode="wait">
            <motion.div
              key={selectedSubcategory?.key || 'all'}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5"
            >
              {items.map((d, i) => {
                const pct = Math.max(8, Math.round((Number(d.value || 0) / maxVal) * 100));
                return (
                  <div
                    key={d.label || i}
                    className="group relative flex items-center justify-between gap-3 overflow-hidden rounded-xl border border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] px-3.5 py-2.5 transition-colors hover:border-[var(--mg-border)]"
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-0 transition-all duration-300"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: accentColor || 'var(--mg-success-bg)',
                        opacity: accentColor ? 0.14 : 0.36,
                      }}
                    />

                    <div className="relative z-10 flex min-w-0 flex-1 items-center gap-2.5">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--mg-separator)] bg-[var(--mg-bg-surface)] text-[11px] font-extrabold tabular-nums text-[var(--mg-text-muted)]">
                        {i + 1}
                      </span>

                      <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--mg-separator)] bg-[var(--mg-bg-surface)]">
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

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-black uppercase tracking-tight text-[var(--mg-text-primary)]">
                          {d.label}
                        </p>
                        {!selectedSubcategory && d.subcategory ? (
                          <p className="truncate text-[10px] font-semibold text-[var(--mg-text-muted)]">
                            {d.subcategory}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="relative z-10 shrink-0 text-right tabular-nums">
                      <p className="text-xs font-black leading-tight text-[var(--mg-text-primary)]">
                        {formatUnits(d.value)} ud.
                      </p>
                      <p
                        className="mt-0.5 text-[11px] font-bold leading-tight text-[var(--mg-accent-text)]"
                        style={accentColor ? { color: accentColor } : undefined}
                      >
                        {formatBs(d.revenue)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </motion.div>
          </AnimatePresence>

          <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--mg-separator)] pt-2.5 text-xs">
            <span className="truncate font-bold text-[var(--mg-text-muted)]">
              {selectedSubcategory ? `Total ${selectedSubcategory.label}` : 'Total vendido'}
            </span>
            <div className="flex shrink-0 items-center gap-2 tabular-nums">
              <span className="rounded-md bg-[var(--mg-bg-elevated)] px-2 py-0.5 text-[11px] font-extrabold text-[var(--mg-text-secondary)]">
                {formatUnits(totalUnits)} ud.
              </span>
              <span className="font-black text-[var(--mg-text-primary)]">
                {formatBs(totalRevenue)}
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
