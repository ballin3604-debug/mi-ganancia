import { motion } from 'motion/react';

function CardImage({ imageData, name, large = false }) {
  if (!imageData) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[var(--mg-bg-elevated)] text-[var(--mg-text-faint)]">
        <svg
          className={large ? 'h-12 w-12' : 'h-8 w-8'}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.6}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
        </svg>
      </div>
    );
  }
  return (
    <img
      src={imageData}
      alt={name}
      className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-105"
    />
  );
}

export function StockLabel({ stock, minStock, isDish, isAvailable = true, size = 'sm', overlay = false }) {
  const pill = overlay
    ? 'px-2.5 py-1 text-xs backdrop-blur-md shadow-sm'
    : size === 'compact'
      ? 'px-1.5 py-0.5 text-[10px] whitespace-nowrap'
      : size === 'inline'
        ? 'px-2 py-0.5 text-[11px]'
        : size === 'md'
          ? 'mt-2 px-2.5 py-1 text-xs'
          : 'mt-1.5 px-2 py-0.5 text-[10px]';
  const isOut = Number(stock || 0) <= 0;
  const isLow = !isOut && Number(stock) <= (minStock || 5);

  let styles = 'bg-[var(--mg-success-bg)] text-[var(--mg-success-text)] border-[var(--mg-success-border)]';
  if (isAvailable === false || isOut) {
    styles = 'bg-[var(--mg-danger-bg)] text-[var(--mg-danger)] border-[var(--mg-danger-border)]';
  } else if (isLow) {
    styles = 'bg-[var(--mg-warning-bg)] text-[var(--mg-warning)] border-[var(--mg-gold-border)]';
  }

  const text = isAvailable === false || isOut
    ? (isDish ? (overlay || size === 'compact' ? 'Agotado' : '🍽️ Agotado') : 'Sin stock')
    : `Stock ${stock}`;

  const badge = (
    <span className={`inline-flex max-w-full items-center gap-1.5 truncate rounded-full border ${overlay ? 'font-semibold' : 'font-black'} ${pill} ${styles}`}>
      {overlay && <span className="h-2 w-2 shrink-0 rounded-full bg-current opacity-85" aria-hidden="true" />}
      {text}
    </span>
  );

  if (!overlay) return badge;

  return (
    <span className="inline-flex rounded-full bg-[var(--mg-bg-surface)]/80">
      {badge}
    </span>
  );
}

export default function ProductCatalogCard({
  product,
  priceLabel,
  metaLabel,
  titleMeta = null,
  topLeftBadge = null,
  topRightBadge = null,
  selected,
  disabled,
  onSelect,
  actionArea,
  size = 'compact',
  inlineAction = false,
  animateLayout = false,
}) {
  const large = size === 'large';
  const compactInline = inlineAction && !large;
  return (
    <motion.div
      layout={animateLayout ? true : undefined}
      whileHover={disabled ? undefined : { y: -4, scale: 1.02 }}
      whileTap={disabled ? undefined : { scale: 0.96 }}
      transition={{ type: 'spring', stiffness: 400, damping: 28, layout: { duration: 0.28, ease: 'easeOut' } }}
      className={`group relative flex h-full flex-col overflow-hidden rounded-2xl border bg-[var(--mg-bg-surface)] shadow-sm transition-all duration-300 hover:shadow-md ${
        selected
          ? 'border-transparent ring-2 ring-[var(--mg-brand)]'
          : 'border-[var(--mg-border)] hover:border-[var(--mg-border-hover)]'
      } ${disabled ? 'opacity-50' : ''}`}
    >
      <button
        type="button"
        onClick={onSelect}
        disabled={disabled}
        className="w-full text-left flex flex-col disabled:cursor-not-allowed"
      >
        <div className={`relative aspect-[4/3] w-full overflow-hidden bg-[var(--mg-bg-elevated)] border-b border-[var(--mg-separator)] flex items-center justify-center ${compactInline ? 'p-1.5' : 'p-2'}`}>
          <CardImage imageData={product.imageData} name={product.name} large={large} />
          {topLeftBadge && (
            <div className={`pointer-events-none absolute z-10 ${compactInline ? 'left-2 top-2' : 'left-2.5 top-2.5'}`}>
              {topLeftBadge}
            </div>
          )}
          {topRightBadge && (
            <div className={`pointer-events-none absolute z-10 ${compactInline ? 'right-2 top-2' : 'right-2.5 top-2.5'}`}>
              {topRightBadge}
            </div>
          )}
        </div>

        <div className={compactInline ? 'px-2.5 pt-2 pb-1' : inlineAction ? 'px-4 pt-3.5 pb-1' : large ? 'p-4 pr-16' : 'p-3 pr-11'}>
          <div className={inlineAction && !compactInline ? 'flex items-center justify-between gap-2' : undefined}>
            <p className={
              compactInline
                ? 'min-h-[2.25rem] text-[13px] font-extrabold leading-snug tracking-tight text-[var(--mg-text-primary)] line-clamp-2 transition-colors group-hover:text-[var(--mg-brand-text)]'
                : inlineAction
                  ? 'min-w-0 flex-1 text-base sm:text-[17px] font-black leading-snug tracking-tight text-[var(--mg-text-primary)] line-clamp-2 transition-colors group-hover:text-[var(--mg-brand-text)]'
                  : large
                    ? 'min-h-[3.25rem] text-lg font-semibold leading-snug tracking-tight text-[var(--mg-text-primary)] line-clamp-2 transition-colors group-hover:text-[var(--mg-brand-text)]'
                    : 'min-h-[2.5rem] font-extrabold text-sm leading-snug tracking-tight text-[var(--mg-text-primary)] line-clamp-2 transition-colors group-hover:text-[var(--mg-brand-text)]'
            }>
              {product.name}
            </p>
            {inlineAction && !compactInline && titleMeta && (
              <div className="shrink-0">{titleMeta}</div>
            )}
          </div>

          {product.brand && (
            <p className={`font-bold text-[var(--mg-text-muted)] uppercase tracking-wider truncate ${
              large ? 'mt-1 text-[11px]' : 'mt-0.5 text-[10px]'
            }`}>
              {product.brand}
            </p>
          )}

          {compactInline && (
            <p
              title={typeof priceLabel === 'string' ? priceLabel : undefined}
              className="mt-1 truncate text-[13px] font-black tracking-tight tabular-nums text-[var(--mg-text-primary)]"
            >
              {priceLabel}
            </p>
          )}

          {!inlineAction && (
            <>
              <p className={`mt-1.5 tracking-tight text-[var(--mg-text-primary)] ${
                large ? 'text-lg font-bold' : 'text-sm font-black'
              }`}>{priceLabel}</p>
              {metaLabel}
            </>
          )}
        </div>
      </button>

      {compactInline ? (
        <div className="mt-auto flex items-center justify-between gap-1.5 px-2.5 pb-2.5 pt-1.5">
          <button
            type="button"
            onClick={onSelect}
            disabled={disabled}
            className="min-w-0 flex-1 text-left disabled:cursor-not-allowed"
          >
            {metaLabel}
          </button>
          {actionArea && <div className="shrink-0">{actionArea}</div>}
        </div>
      ) : inlineAction ? (
        <div className="mt-auto flex items-center justify-between gap-2 px-4 pb-3.5 pt-1.5">
          <button
            type="button"
            onClick={onSelect}
            disabled={disabled}
            className="min-w-0 flex-1 text-left disabled:cursor-not-allowed"
          >
            <p className="truncate text-base sm:text-[17px] font-black tracking-tight tabular-nums text-[var(--mg-text-primary)]">
              {priceLabel}
            </p>
            {metaLabel}
          </button>
          {actionArea && <div className="shrink-0">{actionArea}</div>}
        </div>
      ) : (
        actionArea && (
          <div className={large ? 'absolute bottom-3.5 right-3.5' : 'absolute bottom-2.5 right-2.5'}>{actionArea}</div>
        )
      )}
    </motion.div>
  );
}
