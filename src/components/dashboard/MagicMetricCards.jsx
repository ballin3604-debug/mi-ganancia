import { motion } from 'motion/react';
import { formatBs, formatBsShort } from '../../utils/currency';
import { AppIcon } from '../icons';
import { ChristmasSantaPeek, ChristmasSnowCap } from '../christmas/ChristmasDecorations';

const containerVariants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.05 },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.25, ease: [0.22, 1, 0.36, 1] } },
};

function handleCardKeyDown(event, action) {
  if (!action) return;
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    action();
  }
}

export function MagicMetricCards({
  totalHoy = 0,
  paidSalesCount = 0,
  totalCash = 0,
  totalQr = 0,
  comprasTotal = 0,
  comprasCount = 0,
  egresosTotal = 0,
  gananciaNeta = 0,
  margen = 0,
  showCompras = true,
  showEgresos = false,
  isToday = true,
  selectedDate = '',
  onNavigate,
}) {
  const positiveProfit = gananciaNeta >= 0;
  const gridColsClass =
    showCompras && showEgresos
      ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-[1.35fr_1.1fr_0.9fr_0.9fr]'
      : showCompras || showEgresos
        ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.35fr_1.1fr_0.95fr]'
        : 'grid-cols-1 sm:grid-cols-2';

  const openSalesReport = () => {
    if (!onNavigate) return;
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    const tab = isMobile ? 'auditoria' : 'reporte';
    const dateQuery = !isToday && selectedDate ? `&start=${selectedDate}&end=${selectedDate}` : '';
    onNavigate(`/ventas?tab=${tab}${dateQuery}`);
  };

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="show"
      className={`grid gap-3.5 ${gridColsClass}`}
    >
      <motion.div
        variants={itemVariants}
        role="button"
        tabIndex={0}
        onClick={openSalesReport}
        onKeyDown={(e) => handleCardKeyDown(e, openSalesReport)}
        style={{
          backgroundColor: 'var(--mg-brand)',
          backgroundImage:
            'radial-gradient(circle at 86% 68%, rgba(255, 255, 255, 0.12) 0%, transparent 42%), linear-gradient(135deg, var(--mg-accent-mid) -15%, var(--mg-brand) 48%, var(--mg-brand-deep) 120%)',
        }}
        className="group relative flex cursor-pointer flex-col justify-between overflow-visible rounded-2xl p-5 text-[var(--mg-brand-contrast,#FFFFFF)] shadow-[var(--mg-shadow-md)] transition-transform hover:-translate-y-0.5 active:scale-[0.99]"
      >
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl" aria-hidden="true">
          <div className="absolute -right-8 -top-10 h-32 w-32 rounded-full bg-white/10" />
          <div className="absolute bottom-3 right-10 h-20 w-20 rounded-full bg-white/10" />
        </div>
        <ChristmasSnowCap />
        <ChristmasSantaPeek />

        <div className="relative z-10">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] opacity-80">
            {isToday ? 'Ventas de hoy' : 'Ventas del día'}
          </p>
          <p className="mt-1.5 text-3xl font-black tracking-tight tabular-nums leading-tight sm:text-[32px]">
            {formatBs(totalHoy)}
          </p>
        </div>

        <div className="relative z-10 mt-5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold opacity-90 tabular-nums">
            {paidSalesCount} {paidSalesCount === 1 ? 'venta' : 'ventas'}
          </span>
          <span className="inline-flex flex-wrap items-center gap-1.5 font-medium opacity-85 tabular-nums">
            <AppIcon name="cash" size={13} className="opacity-85" />
            <span>
              Efectivo <strong className="font-bold opacity-100">{formatBsShort(totalCash)}</strong>
            </span>
            <span className="opacity-55">·</span>
            <AppIcon name="qr" size={13} className="opacity-85" />
            <span>
              QR <strong className="font-bold opacity-100">{formatBsShort(totalQr)}</strong>
            </span>
          </span>
        </div>
      </motion.div>

      <motion.div
        variants={itemVariants}
        className="relative flex flex-col justify-between rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-5 shadow-[var(--mg-shadow-sm)]"
      >
        <ChristmasSnowCap />
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--mg-text-muted)]">
            {isToday ? 'Ganancia de hoy' : 'Ganancia del día'}
          </p>
          <p
            className={`mt-1.5 text-2xl font-black tracking-tight tabular-nums leading-tight sm:text-[30px] ${
              positiveProfit ? 'text-[var(--mg-success-text)]' : 'text-[var(--mg-danger)]'
            }`}
          >
            {formatBs(gananciaNeta)}
          </p>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2 text-[11px]">
          <span
            className={`inline-flex items-center rounded-md border px-2 py-0.5 font-extrabold tabular-nums ${
              positiveProfit
                ? 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]'
                : 'border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]'
            }`}
          >
            Margen {Number(margen || 0).toFixed(1)}%
          </span>
          <span className="font-medium text-[var(--mg-text-muted)]">
            · Ventas - costo - gastos
          </span>
        </div>
      </motion.div>

      {showCompras && (
        <motion.div
          variants={itemVariants}
          role="button"
          tabIndex={0}
          onClick={() => onNavigate && onNavigate('/compras?tab=historial')}
          onKeyDown={(e) => handleCardKeyDown(e, () => onNavigate && onNavigate('/compras?tab=historial'))}
          className="relative flex cursor-pointer flex-col justify-between rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-5 shadow-[var(--mg-shadow-sm)] transition-all hover:-translate-y-0.5 hover:border-[var(--mg-border-hover)]"
        >
          <ChristmasSnowCap />
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--mg-text-muted)]">
              {isToday ? 'Compras de hoy' : 'Compras del día'}
            </p>
            <p className="mt-1.5 text-2xl font-black tracking-tight tabular-nums leading-tight text-[var(--mg-gold-text)] sm:text-[30px]">
              {formatBs(comprasTotal)}
            </p>
          </div>

          <div className="mt-5 flex items-center gap-1.5 text-[11px] text-[var(--mg-text-muted)]">
            <strong className="font-extrabold text-[var(--mg-text-primary)] tabular-nums">
              {comprasCount} {comprasCount === 1 ? 'compra' : 'compras'}
            </strong>
            <span>· Reposición del día</span>
          </div>
        </motion.div>
      )}

      {showEgresos && (
        <motion.div
          variants={itemVariants}
          role="button"
          tabIndex={0}
          onClick={() => onNavigate && onNavigate('/egresos')}
          onKeyDown={(e) => handleCardKeyDown(e, () => onNavigate && onNavigate('/egresos'))}
          className="relative flex cursor-pointer flex-col justify-between rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-5 shadow-[var(--mg-shadow-sm)] transition-all hover:-translate-y-0.5 hover:border-[var(--mg-border-hover)]"
        >
          <ChristmasSnowCap />
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--mg-text-muted)]">
              {isToday ? 'Egresos de hoy' : 'Egresos del día'}
            </p>
            <p className="mt-1.5 text-2xl font-black tracking-tight tabular-nums leading-tight text-[var(--mg-danger)] sm:text-[30px]">
              {formatBs(egresosTotal)}
            </p>
          </div>

          <div className="mt-5 flex items-center gap-1 text-[11px] font-bold text-[var(--mg-danger)]">
            <span>Ver egresos</span>
            <span aria-hidden="true">→</span>
          </div>
        </motion.div>
      )}
    </motion.div>
  );
}
