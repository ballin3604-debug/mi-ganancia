import { AppIcon } from '../icons';
import { ChristmasHollyBell, ChristmasSantaHat } from '../christmas/ChristmasDecorations';

export default function PageHeader({ icon = 'tienda', eyebrow, title, subtitle, actions, children }) {
  return (
    <header className="relative rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 sm:p-5 shadow-[var(--mg-shadow-sm)]">
      <ChristmasHollyBell size={24} className="absolute -top-2.5 -right-2 z-10" />
      <div className="flex items-start gap-3 sm:gap-4">
        <span className="logo-container relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] shadow-[var(--mg-shadow-sm)]">
          <AppIcon name={icon} size={21} />
          <ChristmasSantaHat size="sm" />
        </span>
        <div className="min-w-0 flex-1">
          {eyebrow ? (
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--mg-text-muted)]">{eyebrow}</p>
          ) : null}
          <h1 className="text-xl font-black tracking-tight text-[var(--mg-text-primary)] sm:text-2xl">{title}</h1>
          {subtitle ? (
            <p className="mt-0.5 text-xs font-medium leading-snug text-[var(--mg-text-muted)] sm:text-sm">{subtitle}</p>
          ) : null}
        </div>
        {actions ? <div className="shrink-0">{actions}</div> : null}
      </div>
      {children ? <div className="mt-4">{children}</div> : null}
    </header>
  );
}
