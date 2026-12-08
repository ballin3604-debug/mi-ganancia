import { SALES_CATALOG_LAYOUTS, SALES_CATALOG_SORTS } from '../../utils/salesCatalogView';

function ClassicGridPreview() {
  return (
    <span className="block h-24 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-2">
      <span className="grid h-full grid-cols-3 grid-rows-2 gap-1.5">
        {Array.from({ length: 6 }).map((_, item) => (
          <span
            key={item}
            className="flex flex-col overflow-hidden rounded-md border border-[var(--mg-border)] bg-[var(--mg-bg-surface)]"
          >
            <span className="h-4 w-full border-b border-[var(--mg-separator)] bg-[var(--mg-brand-bg)]" />
            <span className="flex flex-1 items-center justify-between px-1">
              <span className="h-1 w-2/3 rounded-full bg-[var(--mg-text-primary)]/60" />
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--mg-brand)]" />
            </span>
          </span>
        ))}
      </span>
    </span>
  );
}

function CategoryCarouselPreview() {
  return (
    <span className="flex h-24 flex-col justify-between rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-2">
      {[0, 1].map((row) => (
        <span key={row} className="block space-y-1">
          <span className="flex items-center justify-between">
            <span className="flex items-center gap-1">
              <span className="h-1.5 w-12 rounded-full bg-[var(--mg-text-primary)]/75" />
              <span className="h-2 w-2.5 rounded-full bg-[var(--mg-brand-bg)]" />
            </span>
            <span className="flex items-center gap-0.5">
              <span className="h-2 w-2 rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-surface)]" />
              <span className="h-2 w-2 rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-surface)]" />
            </span>
          </span>
          <span className="grid grid-cols-4 gap-1">
            {[0, 1, 2, 3].map((card) => (
              <span
                key={card}
                className="flex h-6 flex-col overflow-hidden rounded border border-[var(--mg-border)] bg-[var(--mg-bg-surface)]"
              >
                <span className="h-3 w-full bg-[var(--mg-brand-bg)]" />
                <span className="flex flex-1 items-center justify-between px-0.5">
                  <span className="h-0.5 w-3 rounded-full bg-[var(--mg-text-muted)]/70" />
                  <span className="h-1 w-1 rounded-full bg-[var(--mg-brand)]" />
                </span>
              </span>
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}

const LAYOUT_OPTIONS = [
  {
    id: SALES_CATALOG_LAYOUTS.GRID,
    title: 'Cuadrícula clásica',
    description: 'Todos los productos en una cuadrícula continua.',
    Preview: ClassicGridPreview,
  },
  {
    id: SALES_CATALOG_LAYOUTS.CAROUSEL,
    title: 'Filas por categoría (carrusel)',
    description: 'Una fila deslizable por cada categoría y subcategoría con flechas < y >.',
    Preview: CategoryCarouselPreview,
  },
];

const SORT_OPTIONS = [
  {
    id: SALES_CATALOG_SORTS.ALPHABETICAL,
    title: 'Orden alfabético (A–Z)',
    description: 'Categorías y productos ordenados por nombre.',
  },
  {
    id: SALES_CATALOG_SORTS.BEST_SELLING,
    title: 'Más vendidos',
    description: 'Prioriza primero lo que más se vende en tu negocio.',
  },
];

export function SalesCatalogLayoutPicker({
  layout,
  onLayoutChange,
  sortMode,
  onSortChange,
  disabled = false,
  saved = false,
}) {
  return (
    <div className="px-4 sm:px-5 py-3.5 space-y-4">
      <div className="space-y-3">
        <div>
          <span className="block text-sm font-bold leading-tight text-[var(--mg-text-primary)]">
            Vista del catálogo en Nueva Venta
          </span>
          <span className="block text-xs font-medium text-[var(--mg-text-muted)] mt-0.5">
            Elegí entre la cuadrícula clásica o filas horizontales agrupadas por categoría.
          </span>
        </div>

        <div
          role="radiogroup"
          aria-label="Vista del catálogo en Nueva Venta"
          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
        >
          {LAYOUT_OPTIONS.map(({ id, title, description, Preview }) => {
            const active = layout === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={disabled}
                onClick={() => onLayoutChange(id)}
                className={`relative rounded-2xl border-2 p-2.5 text-left transition-all active:scale-[0.99] disabled:opacity-60 ${
                  active
                    ? 'border-[var(--mg-accent)] bg-[var(--mg-accent-bg)]'
                    : 'border-[var(--mg-border)] bg-[var(--mg-bg-surface)] hover:border-[var(--mg-border-hover)]'
                }`}
              >
                <Preview />
                <span className="mt-2 flex items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block text-[13px] font-extrabold leading-tight text-[var(--mg-text-primary)]">
                      {title}
                    </span>
                    <span className="mt-0.5 block text-[11px] font-medium leading-snug text-[var(--mg-text-muted)]">
                      {description}
                    </span>
                  </span>
                  <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-black ${
                    active
                      ? 'border-[var(--mg-accent)] bg-[var(--mg-accent)] text-white'
                      : 'border-[var(--mg-border-hover)] text-transparent'
                  }`}>
                    ✓
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2 border-t border-[var(--mg-separator)] pt-3.5">
        <div>
          <span className="block text-sm font-bold leading-tight text-[var(--mg-text-primary)]">
            Orden de productos en Nueva Venta
          </span>
          <span className="block text-xs font-medium text-[var(--mg-text-muted)] mt-0.5">
            Define si querés ver los productos en orden alfabético o los más vendidos primero.
          </span>
        </div>

        <div
          role="radiogroup"
          aria-label="Orden de productos en Nueva Venta"
          className="grid grid-cols-1 sm:grid-cols-2 gap-2"
        >
          {SORT_OPTIONS.map(({ id, title, description }) => {
            const active = sortMode === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={disabled}
                onClick={() => onSortChange(id)}
                className={`flex items-start justify-between gap-2 rounded-xl border-2 px-3 py-2.5 text-left transition-all active:scale-[0.99] disabled:opacity-60 ${
                  active
                    ? 'border-[var(--mg-accent)] bg-[var(--mg-accent-bg)]'
                    : 'border-[var(--mg-border)] bg-[var(--mg-bg-surface)] hover:border-[var(--mg-border-hover)]'
                }`}
              >
                <span className="min-w-0">
                  <span className="block text-xs font-extrabold leading-tight text-[var(--mg-text-primary)]">
                    {title}
                  </span>
                  <span className="mt-0.5 block text-[11px] font-medium leading-snug text-[var(--mg-text-muted)]">
                    {description}
                  </span>
                </span>
                <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-black ${
                  active
                    ? 'border-[var(--mg-accent)] bg-[var(--mg-accent)] text-white'
                    : 'border-[var(--mg-border-hover)] text-transparent'
                }`}>
                  ✓
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <p className={`text-[11px] font-medium ${saved ? 'text-[var(--mg-success-text)] font-bold' : 'text-[var(--mg-text-muted)]'}`}>
        {saved
          ? '✓ Guardado · Se aplica en Nueva Venta para todo tu negocio.'
          : 'Se guarda al instante y se aplica en Nueva Venta sin afectar tu carrito.'}
      </p>
    </div>
  );
}
