import { formatBs } from '../../utils/currency';
import { AppIcon } from '../icons';
import ProductCatalogCard, { StockLabel } from '../ProductCatalogCard';
import { useBusiness } from '../../context/BusinessContext';
import { getAvailablePackages, getSellOptions } from '../../utils/presentations';
import { getExpiryWarningDays } from '../../utils/expiry';

function expiryInfo(nearestExpiry, warningDays) {
  if (!nearestExpiry?.date) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const daysLeft = Math.ceil((nearestExpiry.date - today) / (1000 * 60 * 60 * 24));
  if (daysLeft < 0) return { label: 'Vencido', cls: 'bg-[var(--mg-danger)] text-white' };
  if (daysLeft <= warningDays) return { label: `${daysLeft}d para vencer`, cls: 'bg-[var(--mg-gold)] text-white' };
  return null;
}

// Tarjeta de inventario con el mismo look & feel que Ventas
// (ProductCatalogCard) + ficha ampliada al pasar el puntero (solo desktop,
// 100% CSS sin animaciones JS para que el scroll se sienta firme).
export function InventoryCatalogItem({ product, nearestExpiry, categoryColor, onSelect }) {
  const { sectorConfig } = useBusiness();
  const expiryWarningDays = getExpiryWarningDays(sectorConfig);
  const isRestaurantMode = !!sectorConfig?.features?.dishes;
  const showStock = sectorConfig?.features?.stock !== false;
  const sellOptions = getSellOptions(product);
  const primaryOption = sellOptions[0];
  const price = Number(primaryOption?.price ?? product.price ?? 0);
  const supplierPrice = Number(product.supplierPrice || 0);
  const packageCost = supplierPrice * Number(primaryOption?.factor || 1);
  const profit = packageCost > 0 ? price - packageCost : null;
  const marginPct = packageCost > 0 ? Math.round((profit / packageCost) * 100) : null;
  const exp = expiryInfo(nearestExpiry, expiryWarningDays);
  const stockNum = Number(product.stock || 0);
  const isOut = stockNum <= 0;
  const isLow = !isOut && stockNum <= (Number(product.minStock) || 5);
  const packageOption = sellOptions.find((option) => option.factor > 1);
  const packSize = Number(packageOption?.factor || product.packageSize || 0);
  const packLabel = packageOption?.label || (product.packLabel || 'Paquete').trim() || 'Paquete';
  const hasPack = packSize > 1;
  const hasSellPack = !!packageOption;
  const availablePackages = getAvailablePackages(stockNum, packSize);

  return (
    // hover:z-30 → la tarjeta (y su ficha) suben por encima del encabezado,
    // las pills de categorías y la tarjeta de valorización al pasar el puntero.
    <div className="relative group/inv hover:z-30">
      <ProductCatalogCard
        product={product}
        priceLabel={formatBs(price)}
        metaLabel={
          <span className="flex items-center gap-1.5 flex-wrap">
            {showStock && (
              <StockLabel stock={product.stock} minStock={product.minStock} isDish={product.isDish} isAvailable={product.isAvailable} />
            )}
            {hasPack && (
              <span
                title={hasSellPack
                  ? `${availablePackages} paquetes de ${packSize} disponibles`
                  : `${packLabel} de ${packSize} unidades`}
                className="inline-flex items-center mt-1.5 px-2 py-0.5 rounded-full border text-[10px] font-black bg-[var(--mg-accent-bg)] text-[var(--mg-accent-text)] border-[var(--mg-accent-border)]"
              >
                <AppIcon name="paquete" size={11} className="mr-1" /> {packLabel} x{packSize}{hasSellPack ? ` · ${availablePackages} disp.` : ' und.'}
              </span>
            )}
            {exp && (
              <span className={`inline-flex items-center mt-1.5 px-2 py-0.5 rounded-full text-[10px] font-black ${exp.cls}`}>
                <AppIcon name="reloj" size={11} className="mr-1" /> {exp.label}
              </span>
            )}
          </span>
        }
        onSelect={() => onSelect(product)}
      />

      {/* Ficha ampliada: solo en dispositivos CON puntero (hover real).
          En celular táctil nunca aparece para no tapar los productos. */}
      <div className="hidden [@media(hover:hover)]:group-hover/inv:block absolute left-1/2 -translate-x-1/2 bottom-full mb-3 z-40 w-72 bg-[var(--mg-bg-surface)] rounded-[26px] p-4 border border-[var(--mg-border)] shadow-2xl pointer-events-none">
        <div className="relative w-full h-44 rounded-2xl bg-[var(--mg-bg-elevated)] overflow-hidden flex items-center justify-center p-2 mb-3 border border-[var(--mg-separator)]">
          {product.imageData ? (
            <img src={product.imageData} alt={product.name} loading="lazy" decoding="async" className="w-full h-full object-contain" />
          ) : (
            <AppIcon name={product.isDish ? 'restaurante' : 'paquete'} size={42} className="text-[var(--mg-text-faint)]" />
          )}
        </div>

        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h4 className="font-extrabold text-[var(--mg-text-primary)] text-sm truncate">{product.name}</h4>
              {product.brand && (
                <p className="text-[10px] font-bold text-[var(--mg-text-muted)] uppercase tracking-wider">
                  {product.brand}
                </p>
              )}
              {!isRestaurantMode && product.barcode && (
                <p className="text-[10px] font-mono font-bold text-[var(--mg-text-muted)] mt-0.5 flex items-center gap-1">
                  <AppIcon name="etiqueta" size={11} /> {product.barcode}
                </p>
              )}
            </div>
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold shrink-0 ${categoryColor || 'border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]'}`}>
              {product.category || 'Otros'}
            </span>
          </div>

          <div className="pt-2 border-t border-[var(--mg-separator)] flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold text-[var(--mg-text-muted)] uppercase tracking-wider block">
                Precio Venta
              </span>
              <p className="text-base font-black text-[var(--mg-accent-text)]">{formatBs(price)}</p>
            </div>
            <div className="text-right">
              {showStock && (
                <>
                  <span className="text-[10px] font-bold text-[var(--mg-text-muted)] uppercase tracking-wider block">
                    Stock Disponible
                  </span>
                  <p className={`text-sm font-black ${isOut ? 'text-[var(--mg-danger)]' : isLow ? 'text-[var(--mg-gold-text)]' : 'text-[var(--mg-success-text)]'}`}>
                    {isOut && product.isDish
                      ? 'Agotado'
                      : `${stockNum} ${product.isDish ? 'porciones' : (product.unitLabel || 'und')}`}
                  </p>
                </>
              )}
            </div>
          </div>

          {marginPct !== null && (
            <div className="bg-[var(--mg-accent-bg)] p-2 rounded-xl text-[11px] font-bold text-[var(--mg-accent-text)] flex items-center justify-between border border-[var(--mg-accent-border)]">
              <span>Margen est. ganancia:</span>
              <span className="font-black">+{marginPct}% ({formatBs(profit)})</span>
            </div>
          )}

          {exp && (
            <p className={`text-[11px] font-black text-center rounded-xl py-1.5 flex items-center justify-center gap-1 ${exp.cls}`}>
              <AppIcon name="reloj" size={12} /> {exp.label}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
