import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export default function CategoryCarouselRow({
  title,
  items,
  cartOpen = true,
  renderItem,
}) {
  const scrollerRef = useRef(null);
  const [scrollState, setScrollState] = useState({
    hasOverflow: false,
    canLeft: false,
    canRight: false,
  });

  const updateScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    const hasOverflow = maxScroll > 1;
    const canLeft = hasOverflow && el.scrollLeft > 1;
    const canRight = hasOverflow && el.scrollLeft < maxScroll - 1;
    setScrollState((prev) => (
      prev.hasOverflow === hasOverflow && prev.canLeft === canLeft && prev.canRight === canRight
        ? prev
        : { hasOverflow, canLeft, canRight }
    ));
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return undefined;

    updateScrollState();
    const rafId = typeof window !== 'undefined' && window.requestAnimationFrame
      ? window.requestAnimationFrame(updateScrollState)
      : null;

    const handleScroll = () => updateScrollState();
    const handleResize = () => updateScrollState();

    el.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleResize);

    let observer = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => updateScrollState());
      observer.observe(el);
    }

    return () => {
      if (rafId !== null && window.cancelAnimationFrame) window.cancelAnimationFrame(rafId);
      el.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleResize);
      if (observer) observer.disconnect();
    };
  }, [updateScrollState, items.length, cartOpen]);

  function scrollByDirection(direction) {
    const el = scrollerRef.current;
    if (!el) return;
    const step = Math.max(200, Math.round(el.clientWidth * 0.8));
    if (typeof el.scrollBy === 'function') {
      el.scrollBy({ left: direction * step, behavior: 'smooth' });
    } else {
      el.scrollLeft += direction * step;
    }
    updateScrollState();
  }

  const cardWidthClass = cartOpen
    ? 'w-[162px] sm:w-[calc((100%-24px)/3)] md:w-[calc((100%-36px)/4)] lg:w-[calc((100%-48px)/5)] xl:w-[calc((100%-60px)/6)]'
    : 'w-[162px] sm:w-[calc((100%-24px)/3)] md:w-[calc((100%-36px)/4)] lg:w-[calc((100%-60px)/6)]';

  return (
    <section
      aria-label={`Categoría ${title}`}
      className="min-w-0 space-y-2"
    >
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="truncate text-xs sm:text-[13px] font-black uppercase tracking-[0.06em] text-[var(--mg-text-primary)]">
            {title}
          </h3>
          <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] px-1.5 text-[10px] font-black tabular-nums text-[var(--mg-brand-text)]">
            {items.length}
          </span>
        </div>

        {scrollState.hasOverflow && (
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollByDirection(-1)}
              disabled={!scrollState.canLeft}
              aria-label={`Desplazar ${title} a la izquierda`}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-[var(--mg-text-secondary)] shadow-xs transition-all hover:border-[var(--mg-brand-border)] hover:text-[var(--mg-brand-text)] active:scale-90 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronLeft size={15} strokeWidth={2.4} />
            </button>
            <button
              type="button"
              onClick={() => scrollByDirection(1)}
              disabled={!scrollState.canRight}
              aria-label={`Desplazar ${title} a la derecha`}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-[var(--mg-text-secondary)] shadow-xs transition-all hover:border-[var(--mg-brand-border)] hover:text-[var(--mg-brand-text)] active:scale-90 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronRight size={15} strokeWidth={2.4} />
            </button>
          </div>
        )}
      </div>

      <div
        ref={scrollerRef}
        className="flex flex-nowrap gap-3 overflow-x-auto scrollbar-none scroll-smooth px-1 pt-1 pb-2"
      >
        {items.map((product) => (
          <div key={product.id} className={`shrink-0 ${cardWidthClass}`}>
            {renderItem(product)}
          </div>
        ))}
      </div>
    </section>
  );
}
