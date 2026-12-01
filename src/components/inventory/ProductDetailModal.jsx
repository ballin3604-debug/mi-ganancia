import { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { formatBs, formatBsInteger } from '../../utils/currency';
import { TransferModal } from './TransferModal';
import { AppIcon } from '../icons';
import { useBusiness } from '../../context/BusinessContext';
import { getAvailablePackages, getSellOptions } from '../../utils/presentations';
import { getExpiryWarningDays } from '../../utils/expiry';

function formatDate(dateVal) {
  if (!dateVal) return '—';
  const d = dateVal.toDate ? dateVal.toDate() : new Date(dateVal);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-BO', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function ProductDetailModal({
  product,
  nearestExpiry,
  isOpen,
  onClose,
  onEdit,
  onDelete,
  onQuickUpdateStock,
  onToggleAvailability,
  categoryColor,
  branches = [],
  stockRows = [],
  businessId,
}) {
  const { sectorConfig } = useBusiness();
  const expiryWarningDays = getExpiryWarningDays(sectorConfig);
  const isRestaurantMode = !!sectorConfig?.features?.dishes;
  const showStock = sectorConfig?.features?.stock !== false;
  const [updatingStock, setUpdatingStock] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);

  // Mapa sede → stock para este producto
  const branchStocks = useMemo(() => {
    const map = {};
    (stockRows || []).forEach((r) => {
      if (r.product_id === product?.id) map[r.branch_id] = Number(r.stock || 0);
    });
    return map;
  }, [stockRows, product?.id]);

  if (!isOpen || !product) return null;

  const currentStock = Number(product.stock || 0);
  const minStock = Number(product.minStock || 5);
  const isOut = currentStock === 0;
  const isLow = !isOut && currentStock <= minStock;

  // Health Stock Ratio Bar (Percentage relative to healthy stock of 2x minStock)
  const targetHealthyStock = Math.max(minStock * 2, 10);
  const stockPercentage = Math.min(100, Math.round((currentStock / targetHealthyStock) * 100));

  // Financial calculations
  const sellOptions = getSellOptions(product);
  const primaryOption = sellOptions[0];
  const packageOption = sellOptions.find((option) => option.factor > 1);
  const price = Number(primaryOption?.price ?? product.price ?? 0);
  const supplierPrice = Number(product.supplierPrice || 0);
  const packageCost = supplierPrice * Number(primaryOption?.factor || 1);
  const profit = packageCost > 0 ? price - packageCost : 0;
  const marginPct = packageCost > 0 ? Math.round((profit / packageCost) * 100) : null;
  const unitOption = sellOptions.find((option) => option.factor === 1);
  const totalSaleValue = unitOption
    ? currentStock * unitOption.price
    : packageOption
      ? Math.floor(currentStock / packageOption.factor) * packageOption.price
      : 0;

  // Expiry calculation
  let expiryInfo = null;
  if (nearestExpiry?.date) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const daysLeft = Math.ceil((nearestExpiry.date - today) / (1000 * 60 * 60 * 24));
    expiryInfo = {
      dateFormatted: formatDate(nearestExpiry.date),
      daysLeft,
      isOverdue: daysLeft < 0,
      isWarning: daysLeft >= 0 && daysLeft <= expiryWarningDays,
    };
  }

  async function handleStockAdjust(delta) {
    if (!onQuickUpdateStock || updatingStock) return;
    const newStock = Math.max(0, currentStock + delta);
    if (newStock === currentStock) return;

    setUpdatingStock(true);
    try {
      await onQuickUpdateStock(product, newStock);
    } catch (err) {
      console.error(err);
    } finally {
      setUpdatingStock(false);
    }
  }

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs mg-backdrop-in"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, y: 40, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 40, scale: 0.95 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="bg-[var(--mg-bg-surface)] w-full max-w-lg rounded-t-[28px] sm:rounded-[28px] border border-[var(--mg-border)] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        >
          {/* Header Bar */}
          <div className="p-4 border-b border-[var(--mg-separator)] flex items-center justify-between bg-[var(--mg-bg-elevated)]">
            <span className="text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">
              {product.isDish ? 'Ficha del Plato' : 'Ficha de Producto'}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-[var(--mg-bg-surface)] border border-[var(--mg-border)] flex items-center justify-center font-bold text-base text-[var(--mg-text-muted)] hover:text-[var(--mg-text-primary)] transition-all active:scale-95"
            >
              ✕
            </button>
          </div>

          {/* Scrollable Content */}
          <div className="p-5 overflow-y-auto space-y-5">
            {/* Top Section: Photo + Title */}
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="w-36 h-36 sm:w-40 sm:h-40 rounded-2xl bg-[var(--mg-bg-elevated)] border border-[var(--mg-border)] overflow-hidden flex items-center justify-center p-2 shrink-0 shadow-xs">
                {product.imageData ? (
                  <img src={product.imageData} alt={product.name} className="w-full h-full object-contain" />
                ) : (
                  <AppIcon name={product.isDish ? 'restaurante' : 'paquete'} size={52} className="text-[var(--mg-text-faint)]" />
                )}
              </div>

              <div className="flex-1 text-center sm:text-left space-y-2 min-w-0">
                <span className={`inline-block text-[10px] px-2.5 py-0.5 rounded-full font-black uppercase tracking-wider ${categoryColor || 'border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]'}`}>
                  {product.category || 'Sin categoría'}
                </span>

                <h3 className="font-black text-[var(--mg-text-primary)] text-lg sm:text-xl leading-tight">
                  {product.name}
                </h3>

                {product.brand && (
                  <p className="text-xs font-extrabold text-[var(--mg-text-muted)] uppercase tracking-wider">
                    Marca: {product.brand}
                  </p>
                )}

                {!isRestaurantMode && product.barcode && (
                  <p className="text-[11px] font-mono font-bold text-[var(--mg-text-muted)] bg-[var(--mg-bg-elevated)] inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--mg-border)]">
                    <AppIcon name="etiqueta" size={12} /> {product.barcode}
                  </p>
                )}

                {packageOption && (
                  <p
                    title={`${getAvailablePackages(currentStock, packageOption.factor)} paquetes de ${packageOption.factor} disponibles`}
                    className="text-[11px] font-bold text-[var(--mg-accent-text)] bg-[var(--mg-accent-bg)] inline-block px-2.5 py-1 rounded-lg border border-[var(--mg-accent-border)] ml-1.5"
                  >
                    <AppIcon name="paquete" size={12} className="inline mr-1" /> {packageOption.label} x{getAvailablePackages(currentStock, packageOption.factor)} disp.: Bs {packageOption.price.toFixed(2)}
                  </p>
                )}

                {product.description && (
                  <p className="text-xs text-[var(--mg-text-secondary)] bg-[var(--mg-bg-elevated)] p-2.5 rounded-xl border border-[var(--mg-border)] font-medium">
                    {product.description}
                  </p>
                )}
              </div>
            </div>

            {/* Stock por sede + traspasos (Fase 2, solo si hay varias sedes) */}
            {showStock && branches.length > 1 && (
              <div className="bg-[var(--mg-bg-elevated)] p-4 rounded-[22px] border border-[var(--mg-border)] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold text-[var(--mg-text-muted)] uppercase tracking-wider">
                    <AppIcon name="sucursales" size={12} /> Stock por sede
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowTransfer(true)}
                    className="text-[11px] font-black px-3 py-1.5 rounded-xl bg-[var(--mg-brand)] hover:bg-[var(--mg-brand-hover)] text-[var(--mg-brand-contrast)] shadow-[var(--mg-shadow-sm)] active:scale-95"
                  >
                    <AppIcon name="traspaso" size={12} className="inline mr-1" /> Traspasar
                  </button>
                </div>
                <div className="space-y-1.5">
                  {branches.map((b) => (
                    <div key={b.id} className="flex items-center justify-between bg-[var(--mg-bg-surface)] border border-[var(--mg-border)] rounded-xl px-3 py-2">
                      <span className="text-xs font-bold text-[var(--mg-text-secondary)] truncate">
                        <AppIcon name={b.type === 'almacen' ? 'almacen' : 'tienda'} size={12} className="inline mr-1.5 text-[var(--mg-text-muted)]" />{b.name}
                        {b.isMain ? ' · Principal' : ''}
                      </span>
                      <span className="text-sm font-black text-[var(--mg-text-primary)] shrink-0">
                        {branchStocks[b.id] ?? 0} <span className="text-[10px] font-bold text-[var(--mg-text-muted)]">und</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Financial Metrics Cards */}            <div className="bg-[var(--mg-bg-elevated)] p-4 rounded-[22px] border border-[var(--mg-border)] space-y-3">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold text-[var(--mg-text-muted)] uppercase tracking-wider">
                <AppIcon name="reportes" size={12} /> Análisis Económico
              </span>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="bg-[var(--mg-bg-surface)] p-3 rounded-xl border border-[var(--mg-border)]">
                  <span className="text-[10px] font-bold text-[var(--mg-text-muted)] block">Precio Venta · {primaryOption?.label || 'unidad'}</span>
                  <p className="text-base font-black text-[var(--mg-accent-text)] mt-0.5">{formatBs(price)}</p>
                </div>

                <div className="bg-[var(--mg-bg-surface)] p-3 rounded-xl border border-[var(--mg-border)]">
                  <span className="text-[10px] font-bold text-[var(--mg-text-muted)] block">{primaryOption?.factor > 1 ? 'Costo por paquete' : 'Precio Compra'}</span>
                  <p className="text-base font-black text-[var(--mg-text-primary)] mt-0.5">
                    {supplierPrice > 0 ? formatBsInteger(packageCost) : '—'}
                  </p>
                </div>

                <div className="col-span-2 sm:col-span-1 bg-[var(--mg-bg-surface)] p-3 rounded-xl border border-[var(--mg-border)]">
                  <span className="text-[10px] font-bold text-[var(--mg-text-muted)] block">Ganancia Est.</span>
                  <p className="text-base font-black text-[var(--mg-success-text)] mt-0.5">
                    {marginPct !== null ? `+${marginPct}%` : '—'}
                  </p>
                  {profit > 0 && (
                    <span className="text-[10px] font-bold text-[var(--mg-success-text)] block">({formatBs(profit)} / {primaryOption?.label || 'und'})</span>
                  )}
                </div>
              </div>

              {/* Plato: disponibilidad y porciones */}
              {product.isDish ? (
                <div className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                  product.isAvailable === false || currentStock <= 0
                    ? 'bg-[var(--mg-danger-bg)] border-[var(--mg-danger-border)]'
                    : 'bg-[var(--mg-success-bg)] border-[var(--mg-success-border)]'
                }`}>
                  <div className="min-w-0">
                    <span className={`font-extrabold block text-xs ${product.isAvailable === false || currentStock <= 0 ? 'text-[var(--mg-danger)]' : 'text-[var(--mg-success-text)]'}`}>
                      <AppIcon name={product.isAvailable === false || currentStock <= 0 ? 'suspender' : 'check'} size={13} className="inline mr-1" />
                      {product.isAvailable === false || currentStock <= 0 ? 'Agotado' : 'Disponible'}
                    </span>
                    <span className="text-[10px] text-[var(--mg-text-muted)] font-semibold">
                      {showStock
                        ? `${currentStock} porciones en stock${product.isAvailable === false ? ' · pausado en Ventas' : currentStock <= 0 ? ' · carga stock para venderlo' : ''}`
                        : (product.isAvailable === false || currentStock <= 0 ? 'No aparece en Ventas hasta cargar stock o reactivarlo' : 'Se puede vender en el POS')}
                    </span>
                  </div>
                  {onToggleAvailability && (
                    <button
                      type="button"
                      onClick={() => onToggleAvailability(product)}
                      className="shrink-0 text-[11px] font-extrabold px-3 py-2 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-[var(--mg-text-primary)] active:scale-95 transition-all min-h-[36px]"
                    >
                      {product.isAvailable === false ? 'Marcar disponible' : 'Marcar agotado'}
                    </button>
                  )}
                </div>
              ) : showStock ? (
                <div className="bg-[var(--mg-accent-bg)] p-3 rounded-xl border border-[var(--mg-accent-border)] flex items-center justify-between text-xs">
                  <div>
                    <span className="font-extrabold text-[var(--mg-accent-text)] block">Valor Total en Ventas:</span>
                    <span className="text-[10px] text-[var(--mg-text-muted)] font-semibold">
                      {packageOption && !unitOption
                        ? `${Math.floor(currentStock / packageOption.factor)} paquetes × ${formatBs(packageOption.price)}`
                        : `${currentStock} unidades × ${formatBs(price)}`}
                    </span>
                  </div>
                  <p className="text-base font-black text-[var(--mg-accent-text)]">{formatBs(totalSaleValue)}</p>
                </div>
              ) : null}
            </div>

            {/* Dates & Expiry Section */}
            <div className="bg-[var(--mg-bg-elevated)] p-4 rounded-[22px] border border-[var(--mg-border)] space-y-2 text-xs">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold text-[var(--mg-text-muted)] uppercase tracking-wider">
                <AppIcon name="calendario" size={12} /> Fechas y registro
              </span>

              {expiryInfo && (
                <div className={`p-3 rounded-xl border flex items-center justify-between font-bold ${
                  expiryInfo.isOverdue
                    ? 'bg-[var(--mg-danger-bg)] text-[var(--mg-danger)] border-[var(--mg-danger-border)]'
                    : expiryInfo.isWarning
                      ? 'bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)] border-[var(--mg-gold-border)]'
                      : 'bg-[var(--mg-bg-surface)] text-[var(--mg-text-primary)] border-[var(--mg-border)]'
                }`}>
                  <span>Próximo Vencimiento:</span>
                  <span className="font-black">
                    {expiryInfo.dateFormatted} {expiryInfo.isOverdue ? '(VENCIDO)' : `(${expiryInfo.daysLeft}d restantes)`}
                  </span>
                </div>
              )}

              <div className="flex justify-between text-[11px] text-[var(--mg-text-muted)] pt-1">
                <span>Registrado: {formatDate(product.createdAt)}</span>
                {product.updatedAt && <span>Modificado: {formatDate(product.updatedAt)}</span>}
              </div>
            </div>
          </div>

          {/* Action Buttons Footer */}
          <div className="p-4 border-t border-[var(--mg-separator)] bg-[var(--mg-bg-surface)] flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onDelete(product);
              }}
              className="flex-1 py-3 px-4 bg-[var(--mg-danger-bg)] hover:bg-[var(--mg-danger-border)] text-[var(--mg-danger)] font-extrabold rounded-2xl text-xs border border-[var(--mg-danger-border)] transition-all active:scale-95 flex items-center justify-center gap-1.5 min-h-[44px]"
            >
              <AppIcon name="eliminar" size={14} />
              <span>Eliminar</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(product);
              }}
              className="flex-1 py-3 px-4 bg-[var(--mg-brand)] hover:bg-[var(--mg-brand-hover)] text-[var(--mg-brand-contrast)] font-extrabold rounded-2xl text-xs shadow-[var(--mg-shadow-md)] transition-all active:scale-95 flex items-center justify-center gap-1.5 min-h-[44px]"
            >
              <AppIcon name="editar" size={14} />
              <span>{product.isDish ? 'Editar Plato' : 'Editar Producto'}</span>
            </button>
          </div>
        </motion.div>
      </div>

      {showTransfer && (
        <TransferModal
          businessId={businessId}
          product={product}
          branches={branches}
          fromBranchId={null}
          branchStocks={branchStocks}
          isOpen={showTransfer}
          onClose={() => setShowTransfer(false)}
          onDone={() => setShowTransfer(false)}
        />
      )}
    </AnimatePresence>
  );
}
