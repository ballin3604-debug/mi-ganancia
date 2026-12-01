import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { AppIcon } from './icons';
import { formatBs } from '../utils/currency';

const METHODS = [
  { id: 'cash', label: 'Efectivo', icon: 'cash' },
  { id: 'qr', label: 'QR Simple', icon: 'qr' },
  { id: 'mixto', label: 'Mixto', icon: 'mixto' },
];

export default function PaymentChangeModal({
  sale,
  saving = false,
  onClose,
  onConfirm,
}) {
  const total = Number(sale?.total || 0);
  const initialMethod = ['cash', 'qr', 'mixto'].includes(sale?.paymentMethod) ? sale.paymentMethod : 'cash';
  const [method, setMethod] = useState(initialMethod);
  const [cashAmount, setCashAmount] = useState(() => String(sale?.montoEfectivo ?? Math.max(0, total - Number(sale?.montoQR || 0))));
  const [qrAmount, setQrAmount] = useState(() => String(sale?.montoQR ?? Math.max(0, total - Number(sale?.montoEfectivo || 0))));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!sale) return;
    const m = ['cash', 'qr', 'mixto'].includes(sale.paymentMethod) ? sale.paymentMethod : 'cash';
    const nextTotal = Number(sale.total || 0);
    const nextCash = sale.montoEfectivo ?? (m === 'qr' ? 0 : m === 'cash' ? nextTotal : Math.max(0, nextTotal - Number(sale.montoQR || 0)));
    const nextQr = sale.montoQR ?? (m === 'cash' ? 0 : m === 'qr' ? nextTotal : Math.max(0, nextTotal - Number(nextCash || 0)));
    setMethod(m);
    setCashAmount(String(Number(nextCash || 0)));
    setQrAmount(String(Number(nextQr || 0)));
    setError('');
  }, [sale]);

  useEffect(() => {
    if (!sale) return undefined;
    function onKeyDown(e) {
      if (e.key === 'Escape' && !saving) onClose?.();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sale, saving, onClose]);

  if (!sale) return null;

  function handleSelectMethod(nextMethod) {
    setMethod(nextMethod);
    setError('');
    if (nextMethod === 'mixto') {
      const cash = Number(cashAmount || 0);
      const qr = Number(qrAmount || 0);
      if (Math.abs(cash + qr - total) > 0.01) {
        const half = Math.round((total / 2) * 100) / 100;
        setCashAmount(String(half));
        setQrAmount(String(Math.round((total - half) * 100) / 100));
      }
    }
  }

  function handleCashChange(val) {
    setCashAmount(val);
    setError('');
    const num = Number(val);
    if (Number.isFinite(num) && num >= 0 && num <= total) {
      setQrAmount(String(Math.round((total - num) * 100) / 100));
    }
  }

  function handleQrChange(val) {
    setQrAmount(val);
    setError('');
    const num = Number(val);
    if (Number.isFinite(num) && num >= 0 && num <= total) {
      setCashAmount(String(Math.round((total - num) * 100) / 100));
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (saving) return;
    setError('');
    if (method === 'mixto') {
      const cash = Number(cashAmount || 0);
      const qr = Number(qrAmount || 0);
      if (!Number.isFinite(cash) || !Number.isFinite(qr) || cash < 0 || qr < 0) {
        setError('Ingresa montos válidos para Efectivo y QR.');
        return;
      }
      if (cash + qr + 0.005 < total) {
        setError(`La suma (${formatBs(cash + qr)}) debe cubrir el total de ${formatBs(total)}.`);
        return;
      }
      onConfirm?.(method, { montoEfectivo: cash, montoQR: qr });
      return;
    }
    onConfirm?.(method, {});
  }

  return (
    <div
      className="fixed inset-0 z-[120] flex items-end justify-center bg-black/65 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={saving ? undefined : onClose}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="payment-change-title"
        initial={{ opacity: 0, scale: 0.94, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm overflow-hidden rounded-t-3xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] shadow-2xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] px-5 py-4">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[var(--mg-text-muted)]">
              Auditoría de pago
            </p>
            <h3 id="payment-change-title" className="truncate text-base font-black text-[var(--mg-text-primary)]">
              Cambiar método de pago
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Cerrar"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-[var(--mg-text-muted)] hover:text-[var(--mg-text-primary)] disabled:opacity-40"
          >
            <AppIcon name="cerrar" size={14} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <div className="flex items-center justify-between rounded-2xl border border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] px-4 py-3">
            <span className="text-xs font-bold text-[var(--mg-text-muted)]">Total cobrado</span>
            <span className="text-lg font-black tabular-nums text-[var(--mg-accent-text)]">{formatBs(total)}</span>
          </div>

          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Método de pago">
            {METHODS.map((opt) => {
              const active = method === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => handleSelectMethod(opt.id)}
                  className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border py-3 px-2 text-xs font-black transition-all active:scale-95 ${
                    active
                      ? 'border-[var(--mg-brand)] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]'
                      : 'border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] hover:border-[var(--mg-border)]'
                  }`}
                >
                  <AppIcon name={opt.icon} size={18} />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {method === 'mixto' && (
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">
                  Efectivo (Bs)
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={cashAmount}
                  onChange={(e) => handleCashChange(e.target.value)}
                  className="mg-input mt-1 w-full text-sm font-black tabular-nums"
                />
              </label>
              <label className="block">
                <span className="text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">
                  QR (Bs)
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={qrAmount}
                  onChange={(e) => handleQrChange(e.target.value)}
                  className="mg-input mt-1 w-full text-sm font-black tabular-nums"
                />
              </label>
            </div>
          )}

          {error && (
            <p className="rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-3 py-2 text-xs font-bold text-[var(--mg-danger)]">
              {error}
            </p>
          )}

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="flex-1 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] py-3 text-xs font-black text-[var(--mg-text-secondary)] transition-colors hover:bg-[var(--mg-bg-section)] disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-[1.3] rounded-2xl bg-[var(--mg-brand)] py-3 text-xs font-black text-[var(--mg-brand-contrast,#FFFFFF)] transition-colors hover:bg-[var(--mg-brand-hover)] disabled:opacity-50"
            >
              {saving ? 'Guardando…' : 'Guardar cambio'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
