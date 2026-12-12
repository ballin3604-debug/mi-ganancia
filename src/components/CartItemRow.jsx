import { useState, useEffect } from 'react';
import { formatBsFlexible } from '../utils/currency';
import { AppIcon } from './icons';

function formatBs(amount, flexible = false) {
  if (flexible) return formatBsFlexible(amount);
  return `Bs ${Number(amount || 0).toFixed(2)}`;
}

export default function CartItemRow({ line, product, onUpdate, siblingBaseUsed = 0, discount = 0, flexiblePrice = false }) {
  const quantity = line.quantity ?? 0;
  const unitPrice = line.unitPrice;
  const grossSubtotal = unitPrice * quantity;
  const netSubtotal = Number(line.netSubtotal ?? (grossSubtotal - Number(discount || 0)));
  const hasDiscount = Number(discount) > 0;
  const factor = line.factor || 1;
  const subLabel = (product.isDish && line.presentationId) || factor > 1
    ? (line.presLabel || '')
    : '';
  const maxQty = Math.max(0, Math.floor(((product.stock || 0) - siblingBaseUsed) / factor));
  const [val, setVal] = useState(quantity);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setVal(quantity);
  }, [quantity, line.key]);

  useEffect(() => {
    if (!errorMsg) return;
    const timer = setTimeout(() => {
      setErrorMsg('');
    }, 3000);
    return () => clearTimeout(timer);
  }, [errorMsg]);

  const handleApply = (inputVal) => {
    let num = parseInt(inputVal, 10);

    if (Number.isNaN(num) || num <= 0) {
      onUpdate(0);
      return;
    }

    num = Math.floor(num);

    if (num > maxQty) {
      setErrorMsg(maxQty <= 0 ? 'Sin stock disponible' : `Solo hay ${maxQty} disponibles`);
      num = maxQty;
    }

    setVal(num);
    onUpdate(num);
  };

  const handleKeyDown = (e) => {
    if (e.key === '.' || e.key === ',' || e.key === 'e' || e.key === 'E' || e.key === '-' || e.key === '+') {
      e.preventDefault();
      return;
    }
    if (e.key === 'Enter') {
      handleApply(e.target.value);
      e.target.blur();
    }
  };

  return (
    <div className="px-4 py-3.5">
      <div className="flex items-center gap-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-black leading-snug tracking-tight text-[var(--mg-text-primary)] line-clamp-2">
            {product.name}
          </p>
          {subLabel ? (
            <p className="mt-0.5 truncate text-[11px] font-semibold uppercase tracking-wide text-[var(--mg-text-muted)]">
              {subLabel}
            </p>
          ) : null}
        </div>

        <div className="inline-flex shrink-0 items-center rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-0.5">
          <button
            type="button"
            onClick={() => handleApply(quantity - 1)}
            aria-label="Quitar uno"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--mg-bg-section)] text-sm font-bold text-[var(--mg-text-secondary)] transition-colors hover:text-[var(--mg-text-primary)] active:scale-90"
          >
            −
          </button>
          <input
            type="number"
            min="1"
            max={maxQty}
            value={val}
            onChange={(e) => setVal(e.target.value)}
            onBlur={(e) => handleApply(e.target.value)}
            onKeyDown={handleKeyDown}
            aria-label="Cantidad"
            className="w-8 bg-transparent text-center text-xs font-black tabular-nums text-[var(--mg-text-primary)] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
          <button
            type="button"
            onClick={() => handleApply(quantity + 1)}
            disabled={quantity >= maxQty}
            aria-label="Agregar uno"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--mg-brand)] text-sm font-black text-[var(--mg-brand-contrast)] transition-all hover:bg-[var(--mg-brand-hover)] active:scale-90 disabled:opacity-40"
          >
            +
          </button>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-0.5">
          {hasDiscount && (
            <span className="whitespace-nowrap text-[10px] font-semibold text-[var(--mg-text-muted)] line-through">
              {formatBs(grossSubtotal, flexiblePrice)}
            </span>
          )}
          <div className="flex items-center gap-1.5">
            <span className={`whitespace-nowrap text-sm font-black tabular-nums ${hasDiscount ? 'text-[var(--mg-success-text)]' : 'text-[var(--mg-accent-text)]'}`}>
              {formatBs(netSubtotal, flexiblePrice)}
            </span>
            <button
              type="button"
              onClick={() => onUpdate(0)}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--mg-text-muted)] transition-colors hover:bg-[var(--mg-danger-bg)] hover:text-[var(--mg-danger)]"
              title="Eliminar producto"
              aria-label={`Eliminar ${product.name}`}
            >
              <AppIcon name="cerrar" size={14} />
            </button>
          </div>
          {hasDiscount && (
            <span className="whitespace-nowrap text-[10px] font-bold text-[var(--mg-success-text)]">
              Ahorro {formatBs(discount, flexiblePrice)}
            </span>
          )}
        </div>
      </div>

      {errorMsg && (
        <span className="mt-1 block text-[10px] font-bold text-[var(--mg-danger)]">
          {errorMsg}
        </span>
      )}
    </div>
  );
}
