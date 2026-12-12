import { useEffect } from 'react';
import { motion, MotionConfig } from 'motion/react';
import { AppIcon } from './icons';
import { isOrderServiceLabel, parseOrderService } from '../utils/orderService';
import { formatBsFlexible } from '../utils/currency';
import { ChristmasHollyBell } from './christmas/ChristmasDecorations';

function formatBs(amount, flexible = false) {
  if (flexible) return formatBsFlexible(amount);
  return `Bs ${Number(amount || 0).toFixed(2)}`;
}

const PAYMENT_LABELS = {
  qr: 'QR',
  cash: 'Efectivo',
  fiado: 'Fiado (a cuenta)',
  mixto: 'Mixto',
};

export default function CheckoutSuccessModal({
  sale,
  printNotice,
  onPrint,
  onClose,
}) {
  useEffect(() => {
    if (!sale) return;
    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose?.();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [sale, onClose]);

  if (!sale) return null;

  const isFiado = sale.paymentMethod === 'fiado';
  const isProforma = sale.documentType === 'proforma';
  const hasCashChange = sale.paymentMethod === 'cash'
    && sale.montoRecibido !== null
    && sale.montoRecibido !== undefined;
  const hasNit = sale.clientNit && String(sale.clientNit).trim() !== '' && String(sale.clientNit).trim() !== '0';

  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.2 }}
        className="fixed inset-0 z-[100] flex cursor-pointer items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
        onClick={onClose}
      >
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="checkout-success-title"
          initial={{ opacity: 0, scale: 0.92, y: 14 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 360, damping: 28 }}
          className="relative w-full max-w-[360px] cursor-default rounded-3xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-6 text-center shadow-2xl sm:p-7"
          onClick={(e) => e.stopPropagation()}
        >
          <ChristmasHollyBell size={30} className="absolute -top-3 -right-2 z-20" />
          <div className="relative mb-5 flex items-center justify-center">
            <motion.span
              aria-hidden="true"
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: [0.4, 1.18, 1], opacity: [0, 0.75, 0.5] }}
              transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
              className={`pointer-events-none absolute h-24 w-24 rounded-full blur-xl ${
                isFiado ? 'bg-[var(--mg-warning)]/35' : 'bg-[var(--mg-success)]/35'
              }`}
            />
            <motion.span
              aria-hidden="true"
              initial={{ scale: 0.6, opacity: 0.65 }}
              animate={{ scale: 1.75, opacity: 0 }}
              transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1], delay: 0.08 }}
              className={`pointer-events-none absolute h-[68px] w-[68px] rounded-full border-2 ${
                isFiado ? 'border-[var(--mg-warning)]' : 'border-[var(--mg-success)]'
              }`}
            />
            <motion.span
              aria-hidden="true"
              initial={{ scale: 0.7, opacity: 0.4 }}
              animate={{ scale: 2.05, opacity: 0 }}
              transition={{ duration: 1.05, ease: [0.16, 1, 0.3, 1], delay: 0.2 }}
              className={`pointer-events-none absolute h-[68px] w-[68px] rounded-full border ${
                isFiado ? 'border-[var(--mg-warning)]/70' : 'border-[var(--mg-success)]/70'
              }`}
            />

            <motion.div
              initial={{ scale: 0, rotate: -18 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 420, damping: 18, mass: 0.75 }}
              className={`relative flex h-[68px] w-[68px] items-center justify-center rounded-full ${
                isFiado
                  ? 'bg-[var(--mg-warning)] text-[#261602] shadow-[0_0_28px_rgba(255,152,0,0.4)]'
                  : 'bg-[var(--mg-success)] text-[#092218] shadow-[0_0_28px_rgba(16,185,129,0.45)]'
              }`}
            >
              <svg className="h-9 w-9" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3.2}>
                <motion.path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M5.5 12.5l4.2 4.2L18.5 7.5"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{
                    pathLength: { duration: 0.42, delay: 0.16, ease: [0.22, 1, 0.36, 1] },
                    opacity: { duration: 0.08, delay: 0.16 },
                  }}
                />
              </svg>
            </motion.div>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
          >
            <h3 id="checkout-success-title" className="text-xl font-black tracking-tight text-[var(--mg-text-primary)]">
              {isProforma
                ? (isFiado ? '¡Proforma a Crédito!' : '¡Proforma Emitida!')
                : (isFiado ? '¡Fiado registrado!' : '¡Cobro Exitoso!')}
            </h3>
            {isProforma && sale.proformaNumber && (
              <p className="mt-1 inline-flex items-center gap-1 rounded-full border border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] px-2.5 py-0.5 text-[11px] font-black text-[var(--mg-accent-text)]">
                N° {sale.proformaNumber}
              </p>
            )}
            <p className={`mt-1.5 text-3xl sm:text-[34px] font-black tracking-tight tabular-nums ${
              isFiado ? 'text-[var(--mg-warning-text)]' : 'text-[var(--mg-success-text)]'
            }`}>
              {formatBs(sale.total, isProforma)}
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="my-5 space-y-2.5 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-4 text-left text-xs text-[var(--mg-text-secondary)]"
          >
            {(() => {
              const parsed = parseOrderService(sale.clientName);
              if (parsed) {
                return (
                  <>
                    <div className="flex justify-between gap-3">
                      <span className="font-medium text-[var(--mg-text-muted)]">Consumo:</span>
                      <span className="max-w-[180px] truncate font-bold text-[var(--mg-text-primary)]">{parsed.serviceLabel}</span>
                    </div>
                    {parsed.customerName && (
                      <div className="flex justify-between gap-3">
                        <span className="font-medium text-[var(--mg-text-muted)]">Cliente:</span>
                        <span className="max-w-[160px] truncate font-bold text-[var(--mg-text-primary)]">{parsed.customerName}</span>
                      </div>
                    )}
                  </>
                );
              }
              return (
                <div className="flex justify-between gap-3">
                  <span className="font-medium text-[var(--mg-text-muted)]">
                    {isOrderServiceLabel(sale.clientName) ? 'Consumo:' : 'Cliente:'}
                  </span>
                  <span className="max-w-[160px] truncate font-bold text-[var(--mg-text-primary)]">{sale.clientName}</span>
                </div>
              );
            })()}
            {hasNit && (
              <div className="flex justify-between gap-3">
                <span className="font-medium text-[var(--mg-text-muted)]">NIT/CI:</span>
                <span className="font-semibold text-[var(--mg-text-primary)]">{sale.clientNit}</span>
              </div>
            )}
            <div className="flex justify-between gap-3">
              <span className="font-medium text-[var(--mg-text-muted)]">Método de Pago:</span>
              <span className="font-bold text-[var(--mg-text-primary)]">
                {PAYMENT_LABELS[sale.paymentMethod] || PAYMENT_LABELS.mixto}
              </span>
            </div>
            {isFiado && (
              <div className="flex justify-between gap-3">
                <span className="font-medium text-[var(--mg-text-muted)]">Saldo pendiente:</span>
                <span className="font-black tabular-nums text-[var(--mg-warning-text)]">{formatBs(sale.total, isProforma)}</span>
              </div>
            )}
            {hasCashChange && (
              <>
                <div className="flex justify-between gap-3">
                  <span className="font-medium text-[var(--mg-text-muted)]">Recibido:</span>
                  <span className="font-semibold tabular-nums text-[var(--mg-text-primary)]">{formatBs(sale.montoRecibido, isProforma)}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="font-medium text-[var(--mg-text-muted)]">Cambio:</span>
                  <span className="font-bold tabular-nums text-[var(--mg-success-text)]">{formatBs(sale.cambio, isProforma)}</span>
                </div>
              </>
            )}
            {sale.paymentMethod === 'mixto' && (
              <>
                <div className="flex justify-between gap-3">
                  <span className="font-medium text-[var(--mg-text-muted)]">Monto Efectivo:</span>
                  <span className="font-semibold tabular-nums text-[var(--mg-text-primary)]">{formatBs(sale.montoEfectivo, isProforma)}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="font-medium text-[var(--mg-text-muted)]">Monto QR:</span>
                  <span className="font-semibold tabular-nums text-[var(--mg-text-primary)]">{formatBs(sale.montoQR, isProforma)}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="font-medium text-[var(--mg-text-muted)]">Cambio:</span>
                  <span className="font-bold tabular-nums text-[var(--mg-success-text)]">{formatBs(sale.cambio, isProforma)}</span>
                </div>
              </>
            )}
            <div className="flex justify-between gap-3">
              <span className="font-medium text-[var(--mg-text-muted)]">Productos:</span>
              <span className="font-bold text-[var(--mg-text-primary)]">
                {sale.packagesCount > 0
                  ? `${sale.packagesCount} ${sale.packagesCount === 1 ? 'paquete' : 'paquetes'} (${sale.itemCount} und.)`
                  : `${sale.itemCount} ${sale.itemCount === 1 ? 'unidad' : 'unidades'}`}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="font-medium text-[var(--mg-text-muted)]">Hora:</span>
              <span className="font-bold tabular-nums text-[var(--mg-text-primary)]">{sale.time}</span>
            </div>
          </motion.div>

          {printNotice && (
            <p className={`mb-2.5 text-[11px] font-semibold leading-snug ${
              printNotice.tone === 'success'
                ? 'text-[var(--mg-success-text)]'
                : printNotice.tone === 'error'
                  ? 'text-[var(--mg-danger)]'
                  : 'text-[var(--mg-text-muted)]'
            }`}>
              {printNotice.text}
            </p>
          )}

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-2.5"
          >
            <button
              type="button"
              onClick={onPrint}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--mg-border-hover)] bg-[var(--mg-bg-elevated)] py-3 text-xs font-bold text-[var(--mg-text-primary)] transition-all hover:bg-[var(--mg-bg-section)] active:scale-95 sm:text-sm"
            >
              <AppIcon name="recibo" size={15} /> {isProforma ? 'Imprimir proforma (Carta/A4)' : 'Imprimir recibo'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl bg-[var(--mg-brand)] py-3 text-xs font-bold text-[var(--mg-brand-contrast)] shadow-md transition-all hover:bg-[var(--mg-brand-hover)] active:scale-95 sm:text-sm"
            >
              Continuar
            </button>
          </motion.div>
        </motion.div>
      </motion.div>
    </MotionConfig>
  );
}
