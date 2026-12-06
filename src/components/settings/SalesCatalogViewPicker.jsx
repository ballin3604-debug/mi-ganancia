import { SALES_CATALOG_VIEWS } from '../../utils/salesCatalogView';

function LargeViewPreview() {
  return (
    <span className="block h-24 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-2">
      <span className="grid h-full grid-cols-2 gap-2">
        {[0, 1].map((item) => (
          <span
            key={item}
            className="flex flex-col overflow-hidden rounded-lg border border-[var(--mg-border)] bg-[var(--mg-bg-surface)]"
          >
            <span className="h-10 w-full border-b border-[var(--mg-separator)] bg-[var(--mg-brand-bg)]" />
            <span className="flex flex-1 flex-col justify-between p-1.5">
              <span className="flex items-center justify-between gap-1">
                <span className="h-1.5 w-10 rounded-full bg-[var(--mg-text-primary)]/70" />
                <span className="h-1.5 w-4 rounded-full bg-[var(--mg-success-bg)] border border-[var(--mg-success-border)]" />
              </span>
              <span className="flex items-center justify-between gap-1">
                <span className="h-1.5 w-7 rounded-full bg-[var(--mg-text-muted)]/60" />
                <span className="h-3 w-3 rounded-full bg-[var(--mg-brand)]" />
              </span>
            </span>
          </span>
        ))}
      </span>
    </span>
  );
}

function CompactViewPreview() {
  return (
    <span className="block h-24 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-2">
      <span className="grid h-full grid-cols-4 grid-rows-2 gap-1.5">
        {Array.from({ length: 8 }).map((_, item) => (
          <span
            key={item}
            className="flex flex-col overflow-hidden rounded-md border border-[var(--mg-border)] bg-[var(--mg-bg-surface)]"
          >
            <span className="h-4 w-full border-b border-[var(--mg-separator)] bg-[var(--mg-brand-bg)]" />
            <span className="flex flex-1 flex-col justify-center gap-0.5 px-1">
              <span className="h-1 w-4/5 rounded-full bg-[var(--mg-text-primary)]/70" />
              <span className="flex items-center justify-between">
                <span className="h-1 w-1/2 rounded-full bg-[var(--mg-text-muted)]/60" />
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--mg-brand)]" />
              </span>
            </span>
          </span>
        ))}
      </span>
    </span>
  );
}

const OPTIONS = [
  {
    id: SALES_CATALOG_VIEWS.LARGE,
    title: 'Grande (como Ventas)',
    description: 'Imágenes grandes y amplias, 3 tarjetas por fila.',
    Preview: LargeViewPreview,
  },
  {
    id: SALES_CATALOG_VIEWS.COMPACT,
    title: 'Compacta (como Inventario)',
    description: 'Imágenes tamaño inventario para ver más productos a la vez.',
    Preview: CompactViewPreview,
  },
];

export function SalesCatalogViewPicker({ value, onChange, disabled = false, saved = false }) {
  return (
    <div className="px-4 sm:px-5 py-3.5 space-y-3">
      <div>
        <span className="block text-sm font-bold leading-tight text-[var(--mg-text-primary)]">
          Tamaño de productos en Ventas
        </span>
        <span className="block text-xs font-medium text-[var(--mg-text-muted)] mt-0.5">
          Elegí si preferís ver las imágenes grandes como en Ventas o compactas como en Inventario.
        </span>
      </div>

      <div
        role="radiogroup"
        aria-label="Tamaño de productos en Ventas"
        className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
      >
        {OPTIONS.map(({ id, title, description, Preview }) => {
          const active = value === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => onChange(id)}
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

      <p className={`text-[11px] font-medium ${saved ? 'text-[var(--mg-success-text)] font-bold' : 'text-[var(--mg-text-muted)]'}`}>
        {saved
          ? '✓ Guardado · Se aplica en Ventas para todo tu negocio.'
          : 'Se guarda al instante y se aplica en Ventas para todo tu negocio.'}
      </p>
    </div>
  );
}
