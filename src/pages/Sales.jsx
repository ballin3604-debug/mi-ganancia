import { useState, useEffect, useRef, useMemo, Fragment } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useBusiness } from '../context/BusinessContext';
import { getProducts, subscribeToProducts } from '../services/products';
import ProductCatalogCard from '../components/ProductCatalogCard';
import ProductAvailabilityMeta from '../components/ProductAvailabilityMeta';
import ProductListRow, { RowAddButton } from '../components/ProductListRow';
import PillScroller from '../components/PillScroller';
import { AuditSalesList } from '../components/AuditSalesList';
import {
  registerSale, subscribeToSales, subscribeToSaleItems,
  subscribeToSaleChanges, getSaleItems, getSaleNumber, updateSale, cancelSale,
  updateSalePaymentMethod,
} from '../services/sales';
import { getBusinessMembers } from '../services/cashier';
import { getCustomers, addCustomer } from '../services/customers';
import { addDebt } from '../services/debts';
import { subscribeToCategories } from '../services/categories';
import { printReceipt } from '../components/Receipt';
import { getPrintAgentConfig, printSaleTickets } from '../services/printAgent';
import DataTable from '../components/DataTable';
import ReportHeader from '../components/ReportHeader';
import { toLocalISODate } from '../utils/dateRanges';
import { exportReportToPDF } from '../utils/pdfExport';
import { getCartDraft, saveCartDraft, clearCartDraft } from '../services/cartDraft';
import { clampNumberInput, blockInvalidNumberKeys } from '../utils/numberInput';
import { getBranchStocks, toStockMap } from '../services/branchStock';
import { useBranchStocks } from '../hooks/useBranchStocks';
import BarcodeScanner from '../components/BarcodeScanner';
import PresentationPicker from '../components/PresentationPicker';
import { useBranches } from '../context/BranchContext';
import { getSellOptions, defaultSellOption, presShortLabel } from '../utils/presentations';
import { readCategoryFilter, saveCategoryFilter } from '../utils/categoryPreference';
import { AppIcon } from '../components/icons';
import { BranchSelect } from '../components/BranchSelect';
import MetricCard from '../components/ui/MetricCard';
import EmptyState from '../components/ui/EmptyState';
import SectionCard from '../components/ui/SectionCard';
import OrderEditModal from '../components/OrderEditModal';
import { OrderChangeBadge, getOrderChangeMeta } from '../components/OrderChangeBadge';
import { ConfirmModal } from '../components/settings/ConfirmModal';

function formatBs(amount) {
  return `Bs ${Number(amount || 0).toFixed(2)}`;
}

function isPortionMenu(product, options) {
  return !!product?.isDish
    && options.length > 1
    && options.every((option) => Number(option.factor) === 1 && !!option.presentationId);
}

function formatPortionRange(options) {
  const prices = options
    .map((option) => Number(option.price))
    .filter((price) => Number.isFinite(price) && price > 0);
  if (prices.length === 0) return formatBs(0);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  return min === max ? formatBs(min) : `${formatBs(min)} – ${formatBs(max)}`;
}

const REPORT_FILTERS_PREFIX = 'mg-sales-report-filters';
const REPORT_SORT_KEYS = new Set([
  'fecha', 'hora', 'numeroVenta', 'producto', 'categoria', 'cantidad',
  'pCompra', 'pVenta', 'metodoPago', 'vendedor', 'totalVenta', 'ganancia',
]);
const REPORT_TICKET_SORT_KEYS = new Set([
  'fecha', 'hora', 'numeroVenta', 'cliente', 'vendedor', 'metodoPago', 'items', 'total',
]);

function reportFiltersStorageKey(businessId, userId) {
  if (!businessId) return null;
  return `${REPORT_FILTERS_PREFIX}:${businessId}:${userId || 'anon'}`;
}

function readSavedReportFilters(businessId, userId) {
  const key = reportFiltersStorageKey(businessId, userId);
  if (!key) return {};
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function isValidISODate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function relativeOrderTime(value) {
  const date = value?.toDate ? value.toDate() : new Date(value);
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000));
  if (minutes < 1) return 'Ahora';
  if (minutes < 60) return `Hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Hace ${hours} h`;
  return date.toLocaleDateString('es-BO', { day: 'numeric', month: 'short' });
}

function ProductImage({ imageData, name, className }) {
  if (!imageData) {
    return (
      <div className={`${className} flex items-center justify-center bg-[var(--mg-bg-elevated)] text-[var(--mg-text-faint)]`}>
        <AppIcon name="paquete" size={18} />
      </div>
    );
  }
  return <img src={imageData} alt={name} className={`${className} object-cover`} />;
}

function CartItemRow({ line, product, onUpdate, stacked = false, siblingBaseUsed = 0 }) {
  const quantity = line.quantity ?? 0;
  const unitPrice = line.unitPrice;
  const factor = line.factor || 1;
  const presDetail = product.isDish && line.presentationId
    ? `${line.presLabel} · ${formatBs(unitPrice)} por porción`
    : `${line.presentationId || factor > 1 ? `${line.presLabel} · ` : ''}${formatBs(unitPrice)} ${factor > 1 ? 'por presentación' : 'c/u'}`;
  // Tope real: lo que queda del stock descontando las OTRAS líneas del mismo producto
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
    
    if (isNaN(num) || num <= 0) {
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

  const handleChange = (e) => {
    setVal(e.target.value);
  };

  const handleKeyDown = (e) => {
    // Block keys that are not digits or control/editing keys
    // Specifically block '.', ',', 'e', 'E', '-', '+' which are allowed by default in type="number"
    if (e.key === '.' || e.key === ',' || e.key === 'e' || e.key === 'E' || e.key === '-' || e.key === '+') {
      e.preventDefault();
      return;
    }
    if (e.key === 'Enter') {
      handleApply(e.target.value);
      e.target.blur();
    }
  };

  const stepper = (
    <>
      <button
        type="button"
        onClick={() => handleApply(quantity - 1)}
        aria-label="Quitar uno"
        className="w-8 h-8 rounded-full bg-[var(--mg-bg-elevated)] border border-[var(--mg-border)] text-[var(--mg-text-primary)] font-black text-base flex items-center justify-center active:scale-90 shrink-0 hover:border-[var(--mg-border-hover)]"
      >
        −
      </button>
          <input
            type="number"
            min="1"
            max={maxQty}
            value={val}
        onChange={handleChange}
        onBlur={(e) => handleApply(e.target.value)}
        onKeyDown={handleKeyDown}
        aria-label="Cantidad"
        className="w-12 text-center font-bold text-sm bg-[var(--mg-bg-surface)] border border-[var(--mg-border)] rounded-xl py-1.5 px-1 focus:outline-none focus:border-[var(--mg-accent)] focus:ring-2 focus:ring-[var(--mg-accent-bg)] text-[var(--mg-text-primary)] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
      />
          <button
            type="button"
            onClick={() => handleApply(quantity + 1)}
            disabled={quantity >= maxQty}
            aria-label="Agregar uno"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--mg-brand)] text-base font-black text-[var(--mg-brand-contrast)] active:scale-90 disabled:opacity-40"
      >
        +
      </button>
    </>
  );

  const trashBtn = (
    <button
      type="button"
      onClick={() => onUpdate(0)}
      className="text-[var(--mg-text-muted)] hover:text-[var(--mg-danger)] hover:bg-[var(--mg-danger-bg)] transition-colors p-1.5 rounded-xl shrink-0"
      title="Eliminar producto"
    >
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
      </svg>
    </button>
  );

  // PC (barra angosta de 380px): nombre completo arriba y controles abajo.
  if (stacked) {
    return (
      <div className="px-4 py-3">
        <div className="flex items-center gap-3">
          <ProductImage
            imageData={product.imageData}
            name={product.name}
            className="w-10 h-10 rounded-xl shrink-0"
          />
          <div className="flex-1 min-w-0">
            <p className="text-sm text-[var(--mg-text-primary)] font-semibold leading-snug line-clamp-2">{product.name}</p>
            <p className="mt-0.5 text-[11px] font-semibold text-[var(--mg-text-muted)]">
              {presDetail}
            </p>
          </div>
          {trashBtn}
        </div>
        <div className="mt-2 flex items-center justify-between pl-[52px]">
          <div className="flex items-center gap-1.5">
            {stepper}
          </div>
          <span className="text-sm font-black tabular-nums text-[var(--mg-brand-text)]">
            {formatBs(unitPrice * quantity)}
          </span>
        </div>
        {errorMsg && (
          <span className="text-[var(--mg-danger)] text-[10px] font-bold mt-1 block pl-[52px]">
            {errorMsg}
          </span>
        )}
      </div>
    );
  }

  // Celular (drawer ancho): todo en una fila como siempre.
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <ProductImage
        imageData={product.imageData}
        name={product.name}
        className="w-10 h-10 rounded-xl shrink-0"
      />
      <div className="flex-1 min-w-0">
        <p className="text-sm text-[var(--mg-text-primary)] font-semibold truncate leading-tight">{product.name}</p>
        <p className="mt-0.5 text-[11px] font-semibold text-[var(--mg-text-muted)]">
          {presDetail}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end">
        <div className="flex items-center gap-1.5">
          {stepper}
          <span className="w-20 text-right text-sm font-black tabular-nums text-[var(--mg-brand-text)]">
            {formatBs(unitPrice * quantity)}
          </span>
          {trashBtn}
        </div>
        {errorMsg && (
          <span className="text-[var(--mg-danger)] text-[10px] font-bold mt-1">
            {errorMsg}
          </span>
        )}
      </div>
    </div>
  );
}

const CUSTOM_CLIENT_VALUE = '__custom__';
const RECENT_CATEGORY = 'Recientes';

function OrderTicketCard({ sale, number, items = [], changesCount = 0, selected = false, paymentMeta, onSelect, onCancel, onModify, onReceipt }) {
  const cancelled = sale.status === 'cancelled' || sale.status === 'voided';
  const units = sale.item_count ?? items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const displayNumber = number ? `#${String(number).padStart(4, '0')}` : '#----';
  const clientName = sale.clientName || sale.client_name || 'Sin cliente';

  return (
    <article className={`overflow-hidden rounded-2xl border bg-[var(--mg-bg-surface)] transition-all ${selected ? 'border-[var(--mg-accent-border)] shadow-[var(--mg-shadow-md)]' : 'border-[var(--mg-border)] shadow-[var(--mg-shadow-sm)] hover:border-[var(--mg-border-hover)]'}`}>
      <div className="grid grid-cols-[76px_minmax(0,1fr)] sm:grid-cols-[104px_minmax(0,1fr)]">
        <div className="mg-orders-tile relative flex min-h-[112px] flex-col items-center justify-center gap-1 px-1 text-center text-[var(--mg-brand-contrast)] sm:min-h-[132px]">
          <span className={`absolute inset-y-0 left-0 w-1.5 ${cancelled ? 'bg-[var(--mg-danger)]' : 'bg-[var(--mg-success)]'}`} />
          <span className="text-[20px] font-black leading-none tracking-tight tabular-nums sm:text-2xl">{displayNumber}</span>
          <span className="text-[8px] font-black uppercase tracking-[0.16em] opacity-70 sm:text-[9px]">Pedido</span>
        </div>

        <button
          type="button"
          onClick={onSelect}
          aria-expanded={selected}
          className="min-w-0 p-3 text-left transition-colors hover:bg-[var(--mg-bg-elevated)] sm:p-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-[13px] font-black text-[var(--mg-text-primary)] sm:text-sm">{clientName}</p>
              <p className="mt-0.5 text-[10px] font-semibold text-[var(--mg-text-muted)]">
                {paymentMeta.label}{sale.seller_name || sale.sellerName ? ` · ${sale.seller_name || sale.sellerName}` : ''}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span className="text-[10px] font-bold text-[var(--mg-text-muted)]">{relativeOrderTime(sale.createdAt || sale.created_at)}</span>
              <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[8px] font-black uppercase tracking-wide ${cancelled ? 'border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]' : 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]'}`}>
                <span className="h-1.5 w-1.5 rounded-full bg-current" /> {cancelled ? 'Cancelado' : 'En curso'}
              </span>
            </div>
          </div>

          <div className="mt-2 space-y-0.5 text-[11px] font-semibold text-[var(--mg-text-secondary)]">
            {items.length === 0 ? (
              <p className="text-[10px] text-[var(--mg-text-muted)]">Cargando productos…</p>
            ) : items.slice(0, 3).map((item, index) => (
              <p key={item.id || `${sale.id}-${index}`} className="truncate">
                <span className="font-black text-[var(--mg-accent-text)]">{item.quantity}×</span> {item.productName}
              </p>
            ))}
            {items.length > 3 ? <p className="text-[10px] text-[var(--mg-text-muted)]">+{items.length - 3} productos más</p> : null}
          </div>

          <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--mg-separator)] pt-2">
            <span className="text-[10px] font-bold text-[var(--mg-text-muted)]">
              {units} {Number(units) === 1 ? 'unidad' : 'unidades'}{changesCount > 0 ? ` · ${changesCount} ${changesCount === 1 ? 'ajuste' : 'ajustes'}` : ''}
            </span>
            <span className={`text-sm font-black tabular-nums ${cancelled ? 'text-[var(--mg-text-muted)] line-through' : 'text-[var(--mg-accent-text)]'}`}>
              {formatBs(sale.total)}
            </span>
          </div>
        </button>
      </div>

      {selected ? (
        <div id={`order-details-${sale.id}`} className="border-t border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] p-3 sm:p-4">
          {cancelled ? (
            <div className="mb-3 rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-3 py-2.5">
              <p className="text-[11px] font-black text-[var(--mg-danger)]">Este pedido fue cancelado</p>
              <p className="mt-0.5 text-[10px] font-semibold text-[var(--mg-text-secondary)]">
                {sale.stockReturned === false ? 'El stock no se devolvió.' : 'Los productos volvieron al inventario.'}
                {sale.cancellationReason ? ` Motivo: ${sale.cancellationReason}` : ''}
              </p>
            </div>
          ) : null}

          {items.length === 0 ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-4 py-6 text-xs font-bold text-[var(--mg-text-muted)]">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--mg-brand)] border-t-transparent" />
              Cargando el detalle…
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)]">
              {items.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 border-b border-[var(--mg-separator)] px-3 py-2.5 last:border-b-0">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-7 min-w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-1 text-[10px] font-black text-[var(--mg-success-text)] tabular-nums">{item.quantity}×</span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[var(--mg-text-primary)]">{item.productName}</p>
                      <p className="mt-0.5 truncate text-[10px] font-semibold text-[var(--mg-text-muted)]">
                        {item.presentation ? `${item.presentation} · ` : ''}{formatBs(item.price)} c/u
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 text-xs font-black tabular-nums text-[var(--mg-text-primary)]">
                    {formatBs(item.subtotal ?? Number(item.quantity || 0) * Number(item.price || 0))}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {changesCount > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-2 py-1 text-[10px] font-black text-[var(--mg-gold-text)]">
                <AppIcon name="editar" size={10} /> {changesCount} {changesCount === 1 ? 'ajuste' : 'ajustes'}
              </span>
            ) : null}
            {sale.stockReturned === false ? (
              <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-2 py-1 text-[10px] font-black text-[var(--mg-gold-text)]">
                <AppIcon name="alerta" size={10} /> Stock no devuelto
              </span>
            ) : null}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {!cancelled ? (
                <>
                  <button type="button" onClick={onCancel} className="mg-orders-btn-danger inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 text-[10px] font-black text-white transition-all hover:brightness-110">
                    <AppIcon name="cancelar" size={13} /> Cancelar pedido
                  </button>
                  <button type="button" onClick={onModify} className="mg-orders-btn-gold inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 text-[10px] font-black text-white transition-all hover:brightness-110">
                    <AppIcon name="editar" size={13} /> Modificar / quitar
                  </button>
                </>
              ) : null}
              <button type="button" onClick={onReceipt} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] px-3 text-[10px] font-black text-[var(--mg-accent-text)] transition-colors hover:bg-[var(--mg-accent)] hover:text-white">
                <AppIcon name="recibo" size={13} /> Ver recibo
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </article>
  );
}

export default function Sales() {
  const { businessId, user, sellerName, role, hasPermission } = useAuth();
  const isOwner = role !== 'cashier';
  const canSeeCosts = isOwner || hasPermission('ver_costos');
  const canExport = hasPermission('exportar');
  const { business, settings, sectorConfig, tipoNegocio } = useBusiness();
  // Restaurante: tickets sin cliente ni código de barras.
  const isRestaurantMode = !!sectorConfig?.features?.dishes;
  const showStock = sectorConfig?.features?.stock !== false;
  const scannerEnabled = sectorConfig?.features?.scanner !== false;
  // Agencia de licorería: venta al fiado y recibo A4 por defecto.
  const hasReceivables = !!sectorConfig?.features?.receivables;
  const receiptDefaults = {
    defaultFormat: sectorConfig?.defaultReceiptFormat,
    formatCategory: tipoNegocio,
  };
  const { branches, activeBranchId, activeBranch, selectBranch } = useBranches();
  // Un almacén custodia y distribuye: no vende al público en ningún caso.
  const sellingBlocked = activeBranch?.type === 'almacen';
  const [searchParams] = useSearchParams();
  const savedReportFilters = useMemo(
    () => readSavedReportFilters(businessId, user?.uid),
    [businessId, user?.uid]
  );
  const requestedTab = searchParams.get('tab') === 'reporte' ? 'reporte'
    : searchParams.get('tab') === 'cajeros' ? 'reporte'
    : searchParams.get('tab') === 'auditoria' ? 'auditoria'
    : searchParams.get('tab') === 'pedidos' ? 'pedidos'
    : searchParams.get('tab') === 'bitacora' ? 'bitacora' : 'venta';
  // Pedidos y bitácora son exclusivos del modo restaurante.
  const activeTab = ((requestedTab === 'pedidos' || requestedTab === 'bitacora') && !isRestaurantMode) ? 'venta'
    : requestedTab;
  const [salesList, setSalesList] = useState([]);
  const [saleItemsList, setSaleItemsList] = useState([]);
  const [orderChanges, setOrderChanges] = useState([]);
  const [ordersFilter, setOrdersFilter] = useState(() => (
    ['todos', 'cancelados'].includes(searchParams.get('estado')) ? searchParams.get('estado') : 'activos'
  ));
  const [orderSearch, setOrderSearch] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [editingOrder, setEditingOrder] = useState(null);
  const [editingItems, setEditingItems] = useState([]);
  const [editLoading, setEditLoading] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');
  const [editCancelMode, setEditCancelMode] = useState(false);
  const [orderFlash, setOrderFlash] = useState(null);
  const navigate = useNavigate();
  // Si se llega acá desde otro reporte (p.ej. "Total Vendido" en Ganancias
  // Diarias) con ?start=&end=, se respeta ese rango en vez del default de
  // mes-a-la-fecha — así el usuario no tiene que volver a fijarse si las
  // fechas coinciden con el reporte del que vino.
  const [reportStartDate, setReportStartDate] = useState(() => {
    const fromUrl = searchParams.get('start');
    if (fromUrl) return fromUrl;
    if (isValidISODate(savedReportFilters.startDate)) return savedReportFilters.startDate;
    return toLocalISODate(new Date());
  });
  const [reportEndDate, setReportEndDate] = useState(() => {
    const fromUrl = searchParams.get('end');
    if (fromUrl) return fromUrl;
    if (isValidISODate(savedReportFilters.endDate)) return savedReportFilters.endDate;
    return toLocalISODate(new Date());
  });
  const [reportOrderFilter, setReportOrderFilter] = useState(() => {
    const value = searchParams.get('pedido');
    if (['all', 'regular', 'edited', 'cancelled'].includes(value)) return value;
    if (isRestaurantMode && ['all', 'regular', 'edited', 'cancelled'].includes(savedReportFilters.orderFilter)) {
      return savedReportFilters.orderFilter;
    }
    return 'all';
  });
  const [products, setProducts] = useState([]);
  const [cart, setCart] = useState({});
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [registering, setRegistering] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(null);
  const [printNotice, setPrintNotice] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [customers, setCustomers] = useState([]);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [typedClientName, setTypedClientName] = useState('');
  const [isCustomClient, setIsCustomClient] = useState(false);
  const [cashReceived, setCashReceived] = useState('');
  const [mixedCash, setMixedCash] = useState('');
  const [mixedQr, setMixedQr] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [showCartModal, setShowCartModal] = useState(false);
  const [showQrConfirmModal, setShowQrConfirmModal] = useState(false);
  const [showClearCartConfirm, setShowClearCartConfirm] = useState(false);
  const [cartOpen, setCartOpen] = useState(true);
  // En escritorio el panel del carrito vive a la derecha; en móvil se abre
  // como modal. El botón flotante solo se oculta en escritorio con el panel
  // abierto, para no tapar el carrito ni las tarjetas.
  const [isDesktopViewport, setIsDesktopViewport] = useState(() => (
    typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches
  ));
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const handleChange = (event) => setIsDesktopViewport(event.matches);
    mq.addEventListener?.('change', handleChange);
    return () => mq.removeEventListener?.('change', handleChange);
  }, []);
  const [categories, setCategories] = useState([]);
  const [filterCategory, setFilterCategory] = useState(() => (
    readCategoryFilter('sales', businessId, user?.uid)
  ));
  useEffect(() => {
    saveCategoryFilter('sales', businessId, user?.uid, filterCategory);
  }, [businessId, user?.uid, filterCategory]);
  // Si la categoría guardada ya no existe (renombrada o eliminada),
  // se vuelve a "Todas" en cuanto termina de cargar el catálogo.
  useEffect(() => {
    if (filterCategory === 'Todas' || filterCategory === RECENT_CATEGORY) return;
    if (!categories.length) return;
    const isDishSubcategory = products.some((p) => p.isDish && p.subcategory === filterCategory);
    if (!categories.includes(filterCategory) && !isDishSubcategory) setFilterCategory('Todas');
  }, [categories, filterCategory, products]);
  // ── Escáner de códigos de barras ──
  const [showScanner, setShowScanner] = useState(false);
  const [scanMsg, setScanMsg] = useState(null); // { ok, text }
  const [recentScans, setRecentScans] = useState([]); // [{ id, at }]
  // ── Picker de presentación (unidad / paquete frío-caliente) ──
  const [pickerProduct, setPickerProduct] = useState(null);
  function openScanner() {
    if (!scannerEnabled || !hasPermission('scanner')) return;
    setScanMsg(null);
    setShowScanner(true);
  }
  useEffect(() => {
    if (!scannerEnabled) setShowScanner(false);
  }, [scannerEnabled]);

  const hasRestoredRef = useRef(false);
  const draftStateRef = useRef(null);
  draftStateRef.current = {
    cart, paymentMethod, selectedCustomer, typedClientName, isCustomClient,
    cashReceived, mixedCash, mixedQr, clientPhone, dueDate,
  };

  function buildDraftPayload(s) {
    return {
      cart: s.cart,
      paymentMethod: s.paymentMethod,
      selectedCustomerId: s.selectedCustomer?.id || null,
      typedClientName: s.typedClientName,
      isCustomClient: s.isCustomClient,
      cashReceived: s.cashReceived,
      mixedCash: s.mixedCash,
      mixedQr: s.mixedQr,
      clientPhone: s.clientPhone,
      dueDate: s.dueDate,
    };
  }

  useEffect(() => {
    if (!showQrConfirmModal) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setShowQrConfirmModal(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showQrConfirmModal]);

  useEffect(() => {
    if (!businessId || !user?.uid) return;
    setLoading(true);
    Promise.all([
      getProducts(businessId),
      getCustomers(businessId),
    ])
      .then(async ([prods, clis]) => {
        setProducts(prods);
        setCustomers(clis);

        const draft = await getCartDraft(businessId, user.uid);
        if (!draft) return;

        // Restauración silenciosa: el carrito vuelve intacto sin mostrar avisos.
        // Valida stock en unidades base de la SEDE operativa (paquetes × factor)
        // y convierte borradores viejos { productId: cantidad } a línea de unidad.
        const bRows = await getBranchStocks(businessId).catch(() => []);
        const bMap = toStockMap(bRows);
        const hasB = bRows.length > 0;
        const restoredCart = {};
        const usedBase = {};
        const pushLine = (key, prod, presId, variant, qty, unitPrice, factor, presLabel, presentationId = null) => {
          const already = usedBase[prod.id] || 0;
          const cap = Math.floor(((hasB && activeBranchId ? Number(bMap.get(`${activeBranchId}:${prod.id}`) ?? 0) : prod.stock) - already) / factor);
          const q = Math.max(0, Math.min(qty, cap));
          if (q <= 0) return;
          usedBase[prod.id] = already + q * factor;
          restoredCart[key] = { productId: prod.id, presId, variant, qty: q, unitPrice, factor, presLabel, presentationId };
        };
        Object.entries(draft.cart || {}).forEach(([key, line]) => {
          if (typeof line === 'number') {
            const prod = prods.find((p) => p.id === key);
            if (!prod || prod.stock <= 0) return;
            const opt = defaultSellOption(prod);
            if (!opt) return;
            pushLine(opt.key, prod, opt.presId, opt.variant, line, opt.price, opt.factor, presShortLabel(prod, opt.presId, opt.variant, opt.presentationId), opt.presentationId);
            return;
          }
          if (!line || typeof line.qty !== 'number') return;
          const prod = prods.find((p) => p.id === line.productId);
          if (!prod || prod.stock <= 0) return;
          // Precio vigente del inventario (no el guardado en el borrador):
          // si el precio cambió mientras el borrador esperaba, el carrito nace actualizado.
          const freshOpts = getSellOptions(prod);
          const freshMatch = line.presentationId
            ? freshOpts.find((o) => o.presentationId === line.presentationId)
            : freshOpts.find((o) => o.presId === (line.presId || 'unit') && o.variant === (line.variant || 'unico'));
          const selected = freshMatch || freshOpts[0];
          if (!selected) return;
          pushLine(selected.key, prod, selected.presId, selected.variant, line.qty, selected.price, selected.factor, presShortLabel(prod, selected.presId, selected.variant, selected.presentationId), selected.presentationId);
        });

        setCart(restoredCart);
        setPaymentMethod(draft.paymentMethod || 'cash');
        setTypedClientName(draft.typedClientName || '');
        setIsCustomClient(!!draft.isCustomClient);
        if (draft.selectedCustomerId) {
          setSelectedCustomer(clis.find((c) => c.id === draft.selectedCustomerId) || null);
        }
        setCashReceived(draft.cashReceived || '');
        setMixedCash(draft.mixedCash || '');
        setMixedQr(draft.mixedQr || '');
        setClientPhone(draft.clientPhone || '');
        setDueDate(draft.dueDate || '');
      })
      .catch((err) => console.error(err))
      .finally(() => {
        setLoading(false);
        hasRestoredRef.current = true;
      });
  }, [businessId, user?.uid]);

  useEffect(() => {
    if (!businessId || !user?.uid || !hasRestoredRef.current) return;
    const timer = setTimeout(() => {
      saveCartDraft(businessId, user.uid, buildDraftPayload(draftStateRef.current));
    }, 500);
    return () => clearTimeout(timer);
  }, [businessId, user?.uid, cart, paymentMethod, selectedCustomer, typedClientName, isCustomClient, cashReceived, mixedCash, mixedQr, clientPhone, dueDate]);

  useEffect(() => {
    if (!businessId || !user?.uid) return;
    function flush() {
      if (!hasRestoredRef.current || !draftStateRef.current) return;
      saveCartDraft(businessId, user.uid, buildDraftPayload(draftStateRef.current));
    }
    function handleVisibilityChange() {
      if (document.visibilityState === 'hidden') flush();
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', flush);
    };
  }, [businessId, user?.uid]);

  useEffect(() => {
    if (!businessId) return;
    const unsub = subscribeToSales(businessId, setSalesList);
    return unsub;
  }, [businessId]);

  // Precios vivos: si el inventario cambia (editar precio, presentación o
  // eliminar producto) mientras hay una venta armándose, el carrito refleja
  // el precio vigente sin tener que quitar y volver a agregar el producto.
  useEffect(() => {
    if (!businessId) return;
    const unsub = subscribeToProducts(businessId, (prods) => {
      setProducts(prods);
      setCart((prev) => {
        let changed = false;
        const next = { ...prev };
        Object.entries(next).forEach(([key, line]) => {
          if (!line || typeof line.qty !== 'number') return;
          const prod = prods.find((p) => p.id === line.productId);
          if (!prod) return;
          const opts = getSellOptions(prod);
          const match = line.presentationId
            ? opts.find((o) => o.presentationId === line.presentationId)
            : opts.find((o) => o.presId === (line.presId || 'unit') && o.variant === (line.variant || 'unico'));
          if (!match) return;
          if (Number(line.unitPrice) !== Number(match.price)
            || Number(line.factor) !== Number(match.factor)
            || line.presentationId !== match.presentationId) {
            next[key] = {
              ...line,
              presId: match.presId,
              variant: match.variant,
              presentationId: match.presentationId,
              unitPrice: match.price,
              factor: match.factor,
              presLabel: presShortLabel(prod, match.presId, match.variant, match.presentationId),
            };
            changed = true;
          }
        });
        return changed ? next : prev;
      });
    });
    return unsub;
  }, [businessId]);

  useEffect(() => {
    if (!businessId) return;
    const unsub = subscribeToCategories(businessId, setCategories);
    return unsub;
  }, [businessId]);

  useEffect(() => {
    if (!businessId) return;
    const unsub = subscribeToSaleItems(businessId, setSaleItemsList);
    return unsub;
  }, [businessId]);

  useEffect(() => {
    if (!businessId || !isRestaurantMode) return;
    const unsub = subscribeToSaleChanges(businessId, setOrderChanges);
    return unsub;
  }, [businessId, isRestaurantMode]);

  // Miembros (para saber qué cajeros pertenecen a cada sede)
  const [teamMembers, setTeamMembers] = useState([]);
  useEffect(() => {
    if (!businessId || !isOwner) return;
    getBusinessMembers(businessId).then(setTeamMembers).catch(() => setTeamMembers([]));
  }, [businessId, isOwner]);

  // Memoizado: salesList/saleItemsList pueden tener miles de registros
  // históricos, y sin memoizar este bloque se re-ordenaba/re-agrupaba
  // completo en cada render (incluido cada tecla escrita en el buscador
  // o cada cambio de cantidad en el carrito, que no tienen nada que ver).
  const reportStart = useMemo(() => new Date(`${reportStartDate}T00:00:00`), [reportStartDate]);
  const reportEnd = useMemo(() => new Date(`${reportEndDate}T23:59:59.999`), [reportEndDate]);

  const filteredSalesReport = useMemo(() => salesList
    .filter((s) => {
      const d = s.createdAt?.toDate ? s.createdAt.toDate() : new Date(s.createdAt);
      return d >= reportStart && d <= reportEnd;
    })
    .sort((a, b) => {
      const da = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt);
      const db = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt);
      return db - da;
    }), [salesList, reportStart, reportEnd]);

  // N° Venta: número correlativo estable, asignado por orden cronológico
  // de TODO el historial del negocio (no cambia si se mueve el filtro de fechas).
  const saleNumberById = useMemo(() => {
    const map = {};
    salesList
      .slice()
      .sort((a, b) => {
        const da = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt);
        const db = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt);
        return da - db;
      })
      .forEach((s, i) => { map[s.id] = i + 1; });
    return map;
  }, [salesList]);

  const itemsBySaleId = useMemo(() => {
    const map = {};
    saleItemsList.forEach((item) => {
      if (!map[item.saleId]) map[item.saleId] = [];
      map[item.saleId].push(item);
    });
    return map;
  }, [saleItemsList]);

  // ── Filtro por sucursal (reportes) ───────────────────────────────
  // Ventas viejas sin sede se cuentan en la principal.
  const [reportBranch, setReportBranch] = useState(() => savedReportFilters.branch || 'all');
  const mainBranchId = branches.find((b) => b.isMain)?.id || branches[0]?.id || null;
  const saleBranchId = (s) => s.branchId || s.branch_id || mainBranchId;
  const scopedSalesReport = useMemo(() => {
    // El cajero solo ve sus propias ventas en reportes.
    const own = !isOwner && user?.uid
      ? filteredSalesReport.filter((s) => (s.createdBy || s.created_by) === user.uid)
      : filteredSalesReport;
    const inBranch = reportBranch === 'all'
      ? own
      : own.filter((s) => saleBranchId(s) === reportBranch);
    // Con sede filtrada: solo cajeros asignados a esa sede. Sin createdBy
    // (ventas viejas) o miembro sin restricción: se conservan.
    if (!isOwner || reportBranch === 'all' || teamMembers.length === 0) return inBranch;
    const byId = Object.fromEntries(teamMembers.map((m) => [m.id, m]));
    return inBranch.filter((s) => {
      const uid = s.createdBy || s.created_by;
      if (!uid) return true;
      const m = byId[uid];
      if (!m || !Array.isArray(m.branchIds) || m.branchIds.length === 0) return true;
      return m.branchIds.includes(reportBranch);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredSalesReport, reportBranch, mainBranchId, isOwner, user?.uid, teamMembers]);

  const cancelledOrderIds = useMemo(() => new Set(orderChanges
    .filter((change) => change.eventType === 'sale_cancelled')
    .map((change) => change.saleId || change.sale_id)), [orderChanges]);
  const editedOrderIds = useMemo(() => new Set(orderChanges
    .filter((change) => ['item_added', 'item_removed', 'qty_increased', 'qty_decreased'].includes(change.eventType))
    .map((change) => change.saleId || change.sale_id)), [orderChanges]);
  const orderFilteredSalesReport = useMemo(() => scopedSalesReport.filter((sale) => {
    const cancelled = sale.status === 'cancelled' || sale.status === 'voided' || cancelledOrderIds.has(sale.id);
    const edited = editedOrderIds.has(sale.id);
    if (reportOrderFilter === 'cancelled') return cancelled;
    if (reportOrderFilter === 'edited') return !cancelled && edited;
    if (reportOrderFilter === 'regular') return !cancelled && !edited;
    return !cancelled;
  }), [scopedSalesReport, cancelledOrderIds, editedOrderIds, reportOrderFilter]);

  const salesById = useMemo(
    () => Object.fromEntries(salesList.map((s) => [s.id, s])),
    [salesList]
  );

  const todayOrders = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return salesList
      .filter((s) => {
        if (!isOwner && user?.uid && (s.createdBy || s.created_by) !== user.uid) return false;
        const d = s.createdAt?.toDate ? s.createdAt.toDate() : new Date(s.createdAt);
        return d >= start;
      })
      .sort((a, b) => {
        const da = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt);
        const db = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt);
        return db - da;
      });
  }, [salesList, isOwner, user?.uid]);

  const todayOrderStats = useMemo(() => ({
    total: todayOrders.length,
    active: todayOrders.filter((s) => s.status !== 'cancelled').length,
    cancelled: todayOrders.filter((s) => s.status === 'cancelled').length,
  }), [todayOrders]);

  const todayOrderRevenue = useMemo(
    () => todayOrders.reduce(
      (sum, sale) => (sale.status === 'cancelled' ? sum : sum + Number(sale.total || 0)),
      0
    ),
    [todayOrders]
  );

  // La lista de pedidos no se filtra por sede: si hay varias, se avisa que
  // se están viendo todas para no confundir con la sede operativa.
  const ordersBranchLabel = branches.length > 1 ? 'Todas las sedes' : (activeBranch?.name || '');

  const filteredTodayOrders = useMemo(() => {
    const query = orderSearch.trim().toLowerCase();
    return todayOrders.filter((sale) => {
      if (ordersFilter === 'activos' && sale.status === 'cancelled') return false;
      if (ordersFilter === 'cancelados' && sale.status !== 'cancelled') return false;
      if (!query) return true;
      const number = `#${String(saleNumberById[sale.id] || 0).padStart(4, '0')}`;
      const items = itemsBySaleId[sale.id] || [];
      const haystack = [
        number,
        sale.seller_name,
        sale.client_name,
        ...items.map((item) => item.productName),
      ].filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(query);
    });
  }, [todayOrders, ordersFilter, orderSearch, saleNumberById, itemsBySaleId]);

  const todayOrderIds = useMemo(() => new Set(todayOrders.map((s) => s.id)), [todayOrders]);

  const todayOrderChanges = useMemo(
    () => orderChanges.filter((change) => todayOrderIds.has(change.saleId)),
    [orderChanges, todayOrderIds]
  );

  const changesBySaleId = useMemo(() => {
    const map = {};
    for (const change of todayOrderChanges) {
      map[change.saleId] = (map[change.saleId] || 0) + 1;
    }
    return map;
  }, [todayOrderChanges]);

  const bitacoraChanges = useMemo(() => {
    return orderChanges.filter((change) => {
      const d = change.createdAt?.toDate ? change.createdAt.toDate() : new Date(change.createdAt);
      if (!(d >= reportStart && d <= reportEnd)) return false;
      const sale = salesById[change.saleId];
      if (!isOwner && user?.uid) {
        const creator = sale?.createdBy || sale?.created_by;
        if (creator !== user.uid) return false;
      }
      if (reportBranch !== 'all') {
        const branch = change.branchId || sale?.branchId || sale?.branch_id || mainBranchId;
        if (branch !== reportBranch) return false;
      }
      return true;
    });
  }, [orderChanges, reportStart, reportEnd, reportBranch, salesById, mainBranchId, isOwner, user?.uid]);

  const ordersInReportRange = useMemo(() => {
    const inRange = salesList.filter((sale) => {
      const date = sale.createdAt?.toDate ? sale.createdAt.toDate() : new Date(sale.createdAt || sale.created_at);
      if (!(date >= reportStart && date <= reportEnd)) return false;
      if (!isOwner && user?.uid && (sale.createdBy || sale.created_by) !== user.uid) return false;
      return true;
    });
    const inBranch = reportBranch === 'all'
      ? inRange
      : inRange.filter((sale) => saleBranchId(sale) === reportBranch);
    if (!isOwner || reportBranch === 'all' || teamMembers.length === 0) return inBranch;
    const membersById = Object.fromEntries(teamMembers.map((member) => [member.id, member]));
    return inBranch.filter((sale) => {
      const uid = sale.createdBy || sale.created_by;
      if (!uid) return true;
      const member = membersById[uid];
      if (!member || !Array.isArray(member.branchIds) || member.branchIds.length === 0) return true;
      return member.branchIds.includes(reportBranch);
    });
  }, [salesList, reportStart, reportEnd, reportBranch, isOwner, user?.uid, teamMembers, mainBranchId]);

  const bitacoraOrderStats = useMemo(() => {
    const cancelledIds = new Set(orderChanges
      .filter((change) => change.eventType === 'sale_cancelled')
      .map((change) => change.saleId));
    const editedIds = new Set(orderChanges
      .filter((change) => ['item_added', 'item_removed', 'qty_increased', 'qty_decreased'].includes(change.eventType))
      .map((change) => change.saleId));
    const cancelled = ordersInReportRange.filter((sale) => (
      sale.status === 'cancelled' || sale.status === 'voided' || cancelledIds.has(sale.id)
    ));
    const cancelledSet = new Set(cancelled.map((sale) => sale.id));
    const edited = ordersInReportRange.filter((sale) => (
      !cancelledSet.has(sale.id) && editedIds.has(sale.id)
    ));
    return {
      regular: ordersInReportRange.length - cancelled.length - edited.length,
      edited: edited.length,
      cancelled: cancelled.length,
      total: ordersInReportRange.length,
    };
  }, [ordersInReportRange, orderChanges]);

  const memberNameById = useMemo(() => {
    const map = Object.fromEntries(teamMembers.map((m) => [m.id, m.displayName || m.email || '']));
    if (user?.uid) map[user.uid] = user.displayName || user.email || sellerName || 'Tú';
    return map;
  }, [teamMembers, user?.uid, user?.displayName, user?.email, sellerName]);

  const branchNameById = useMemo(
    () => Object.fromEntries(branches.map((b) => [b.id, b.name])),
    [branches]
  );

  const bitacoraRows = useMemo(() => bitacoraChanges.map((change) => {
    const sale = salesById[change.saleId];
    const number = saleNumberById[change.saleId];
    const meta = getOrderChangeMeta(change.eventType);
    const before = change.quantityBefore;
    const after = change.quantityAfter;
    let detail = '—';
    if (change.eventType === 'sale_cancelled') {
      detail = sale?.stockReturned === false
        ? 'Se anuló el pedido completo · stock no devuelto'
        : 'Se anuló el pedido completo · productos devueltos al stock';
    }
    else if (change.eventType === 'item_added') detail = `Se agregó ${after ?? 1}`;
    else if (change.eventType === 'item_removed') detail = `Se retiró ${before ?? 1}`;
    else if (change.eventType === 'qty_increased' || change.eventType === 'qty_decreased') {
      detail = `${before ?? 0} → ${after ?? 0}`;
    }
    return {
      rowKey: change.id,
      createdAt: change.createdAt,
      saleNumber: number ? `#${String(number).padStart(4, '0')}` : '—',
      saleId: change.saleId,
      eventType: change.eventType,
      eventLabel: meta.label,
      productName: change.productName || (change.eventType === 'sale_cancelled' ? 'Pedido completo' : '—'),
      detail,
      amountDelta: Number(change.amountDelta || 0),
      reason: change.reason || '',
      actorName: memberNameById[change.createdBy] || sale?.sellerName || sale?.seller_name || '—',
      branchName: branchNameById[change.branchId || sale?.branchId || sale?.branch_id || mainBranchId] || '—',
    };
  }), [bitacoraChanges, salesById, saleNumberById, memberNameById, branchNameById, mainBranchId]);

  const bitacoraStats = useMemo(() => ({
    cancelled: bitacoraChanges.filter((c) => c.eventType === 'sale_cancelled').length,
    added: bitacoraChanges.filter((c) => c.eventType === 'item_added').length,
    removed: bitacoraChanges.filter((c) => c.eventType === 'item_removed').length,
    adjusted: bitacoraChanges.filter((c) => c.eventType === 'qty_increased' || c.eventType === 'qty_decreased').length,
    net: bitacoraChanges.reduce((sum, c) => sum + Number(c.amountDelta || 0), 0),
  }), [bitacoraChanges]);

  const salesReportRows = useMemo(() => orderFilteredSalesReport.flatMap((s) =>
    (itemsBySaleId[s.id] || []).map((item) => {
      const unitCost = Number(item.supplier_price || 0);
      const factor = Number(item.presentation_factor ?? item.presentationFactor ?? 1);
      const baseQty = Number(item.quantity || 0) * factor;
      const ganancia = Number(item.subtotal || 0) - unitCost * baseQty;
      const presLabel = item.presentation || '';
      return {
        rowKey: item.id,
        saleId: s.id,
        raw: s,
        createdAt: s.createdAt,
        saleNumber: saleNumberById[s.id],
        productName: presLabel ? `${item.productName} · ${presLabel}` : item.productName,
        category: item.category || 'Otros',
        quantity: item.quantity,
        quantityLabel: factor > 1 ? `${item.quantity} (${presLabel} x${factor})` : String(item.quantity ?? ''),
        baseQty,
        supplierPrice: unitCost,
        price: Number(item.price || 0),
        subtotal: Number(item.subtotal || 0),
        ganancia,
        paymentMethod: s.paymentMethod,
        sellerName: s.seller_name,
      };
    })
  ), [orderFilteredSalesReport, itemsBySaleId, saleNumberById]);

  const [reportCashier, setReportCashier] = useState(() => (
    isOwner && typeof savedReportFilters.cashier === 'string' ? savedReportFilters.cashier : 'Todos'
  ));
  const [reportPaymentFilter, setReportPaymentFilter] = useState(() => (
    ['cash', 'qr', 'mixto', 'fiado'].includes(savedReportFilters.payment) ? savedReportFilters.payment : 'Todos'
  ));
  const [reportCategoryFilter, setReportCategoryFilter] = useState(() => (
    typeof savedReportFilters.category === 'string' && savedReportFilters.category
      ? savedReportFilters.category
      : 'Todas'
  ));
  const [reportProductSearch, setReportProductSearch] = useState(() => (
    typeof savedReportFilters.product === 'string' ? savedReportFilters.product : ''
  ));
  const [reportSort, setReportSort] = useState(() => {
    const saved = savedReportFilters.sort;
    if (saved && REPORT_SORT_KEYS.has(saved.key) && (saved.dir === 'asc' || saved.dir === 'desc')) {
      return { key: saved.key, dir: saved.dir };
    }
    return { key: 'fecha', dir: 'desc' };
  });
  const [reportView, setReportView] = useState(() => (
    savedReportFilters.view === 'ticket' ? 'ticket' : 'producto'
  ));
  const [reportTicketSort, setReportTicketSort] = useState(() => {
    const saved = savedReportFilters.ticketSort;
    if (saved && REPORT_TICKET_SORT_KEYS.has(saved.key) && (saved.dir === 'asc' || saved.dir === 'desc')) {
      return { key: saved.key, dir: saved.dir };
    }
    return { key: 'fecha', dir: 'desc' };
  });

  useEffect(() => {
    const key = reportFiltersStorageKey(businessId, user?.uid);
    if (!key) return;
    try {
      localStorage.setItem(key, JSON.stringify({
        startDate: reportStartDate,
        endDate: reportEndDate,
        orderFilter: isRestaurantMode ? reportOrderFilter : 'all',
        branch: reportBranch,
        cashier: isOwner ? reportCashier : 'Todos',
        payment: reportPaymentFilter,
        category: reportCategoryFilter,
        product: reportProductSearch,
        sort: reportSort,
        view: reportView,
        ticketSort: reportTicketSort,
      }));
    } catch {
      // localStorage no disponible: se mantiene el filtro solo en memoria.
    }
  }, [
    businessId, user?.uid, isRestaurantMode, isOwner,
    reportStartDate, reportEndDate, reportOrderFilter, reportBranch,
    reportCashier, reportPaymentFilter, reportCategoryFilter, reportProductSearch, reportSort,
    reportView, reportTicketSort,
  ]);

  useEffect(() => {
    if (reportBranch === 'all' || branches.length === 0) return;
    if (!branches.some((branch) => branch.id === reportBranch)) setReportBranch('all');
  }, [branches, reportBranch]);

  function renderBranchPills() {
    if (branches.length <= 1) return null;
    const pick = (id) => { setReportBranch(id); setReportCashier('Todos'); };
    return (
      <BranchSelect
        branches={branches}
        value={reportBranch}
        onChange={pick}
        label="Sede"
        allLabel="Todas"
      />
    );
  }

  const sellersInRange = useMemo(() => {
    const set = new Set();
    orderFilteredSalesReport.forEach((s) => set.add(s.seller_name || 'Sin nombre'));
    return [...set].sort((a, b) => a.localeCompare(b, 'es'));
  }, [orderFilteredSalesReport]);

  const categoriesInReportRange = useMemo(() => {
    const set = new Set();
    salesReportRows.forEach((row) => set.add(row.category || 'Otros'));
    return [...set].sort((a, b) => a.localeCompare(b, 'es'));
  }, [salesReportRows]);

  function renderSalesReportFilters() {
    const branchSelector = renderBranchPills();
    return (
      <div className="flex flex-wrap items-center justify-end gap-2">
        {branchSelector}
        <label className="inline-flex min-h-[38px] max-w-full items-center gap-2 rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] py-1.5 pl-3.5 pr-2 shadow-[var(--mg-shadow-sm)]">
          <AppIcon name="qr" size={14} color="var(--mg-accent-text)" />
          <span className="shrink-0 text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Pago</span>
          <select
            value={reportPaymentFilter}
            onChange={(event) => setReportPaymentFilter(event.target.value)}
            aria-label="Filtrar reporte por método de pago"
            className="max-w-[160px] cursor-pointer truncate bg-transparent text-xs font-black text-[var(--mg-text-primary)] focus:outline-none"
          >
            <option value="Todos">Todos</option>
            <option value="cash">Efectivo</option>
            <option value="qr">QR</option>
            <option value="mixto">Mixto</option>
            <option value="fiado">Fiado</option>
          </select>
        </label>
        <label className="inline-flex min-h-[38px] max-w-full items-center gap-2 rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] py-1.5 pl-3.5 pr-2 shadow-[var(--mg-shadow-sm)]">
          <AppIcon name="etiqueta" size={14} color="var(--mg-accent-text)" />
          <span className="shrink-0 text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Categoría</span>
          <select
            value={reportCategoryFilter}
            onChange={(event) => setReportCategoryFilter(event.target.value)}
            aria-label="Filtrar reporte por categoría"
            className="max-w-[180px] cursor-pointer truncate bg-transparent text-xs font-black text-[var(--mg-text-primary)] focus:outline-none"
          >
            <option value="Todas">Todas</option>
            {reportCategoryFilter !== 'Todas' && !categoriesInReportRange.includes(reportCategoryFilter) ? (
              <option value={reportCategoryFilter}>{reportCategoryFilter}</option>
            ) : null}
            {categoriesInReportRange.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <label className="inline-flex min-h-[38px] max-w-full items-center gap-2 rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] py-1.5 pl-3.5 pr-3 shadow-[var(--mg-shadow-sm)]">
          <AppIcon name="search" size={14} color="var(--mg-accent-text)" />
          <span className="shrink-0 text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Producto</span>
          <input
            type="search"
            value={reportProductSearch}
            onChange={(event) => setReportProductSearch(event.target.value)}
            placeholder="Buscar producto..."
            aria-label="Filtrar reporte por producto"
            className="w-36 max-w-[180px] bg-transparent text-xs font-black text-[var(--mg-text-primary)] placeholder:text-[var(--mg-text-faint)] focus:outline-none sm:w-44"
          />
        </label>
        {isRestaurantMode ? (
          <label className="inline-flex min-h-[38px] max-w-full items-center gap-2 rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] py-1.5 pl-3.5 pr-2 shadow-[var(--mg-shadow-sm)]">
            <AppIcon name="restaurante" size={14} color="var(--mg-accent-text)" />
            <span className="shrink-0 text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Pedido</span>
            <select
              value={reportOrderFilter}
              onChange={(event) => setReportOrderFilter(event.target.value)}
              aria-label="Filtrar reporte por tipo de pedido"
              className="max-w-[180px] cursor-pointer truncate bg-transparent text-xs font-black text-[var(--mg-text-primary)] focus:outline-none"
            >
              <option value="all">Ventas vigentes</option>
              <option value="regular">Regulares</option>
              <option value="edited">Editados</option>
              <option value="cancelled">Cancelados</option>
            </select>
          </label>
        ) : null}
        {isOwner ? (
          <label className="inline-flex min-h-[38px] max-w-full items-center gap-2 rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] py-1.5 pl-3.5 pr-2 shadow-[var(--mg-shadow-sm)]">
            <AppIcon name="equipo" size={14} color="var(--mg-accent-text)" />
            <span className="shrink-0 text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Cajero</span>
            <select
              value={reportCashier}
              onChange={(event) => setReportCashier(event.target.value)}
              aria-label="Filtrar reporte por cajero"
              className="max-w-[180px] cursor-pointer truncate bg-transparent text-xs font-black text-[var(--mg-text-primary)] focus:outline-none"
            >
              <option value="Todos">Todos los cajeros</option>
              {reportCashier !== 'Todos' && !sellersInRange.includes(reportCashier) ? (
                <option value={reportCashier}>{reportCashier}</option>
              ) : null}
              {sellersInRange.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
        ) : null}
      </div>
    );
  }

  const isCancelledOrderReport = reportOrderFilter === 'cancelled';
  const reportProductQuery = reportProductSearch.trim().toLowerCase();
  const cashierRows = useMemo(() => (
    salesReportRows.filter((row) => {
      if (reportCashier !== 'Todos' && (row.sellerName || 'Sin nombre') !== reportCashier) return false;
      if (reportPaymentFilter !== 'Todos' && row.paymentMethod !== reportPaymentFilter) return false;
      if (reportCategoryFilter !== 'Todas' && (row.category || 'Otros') !== reportCategoryFilter) return false;
      if (reportProductQuery && !String(row.productName || '').toLowerCase().includes(reportProductQuery)) return false;
      return true;
    })
  ), [salesReportRows, reportCashier, reportPaymentFilter, reportCategoryFilter, reportProductQuery]);
  const filteredCashierSales = useMemo(() => {
    const ids = new Set(cashierRows.map((row) => row.saleId).filter(Boolean));
    return orderFilteredSalesReport.filter((sale) => ids.has(sale.id));
  }, [cashierRows, orderFilteredSalesReport]);
  const filteredCashierCountHint = isCancelledOrderReport
    ? `${filteredCashierSales.length} ${filteredCashierSales.length === 1 ? 'pedido cancelado' : 'pedidos cancelados'}`
    : `${filteredCashierSales.length} ${filteredCashierSales.length === 1 ? 'ticket' : 'tickets'}`;
  const filteredCashierAmount = useMemo(
    () => cashierRows.reduce((sum, row) => sum + Number(row.subtotal || 0), 0),
    [cashierRows],
  );
  const filteredCashierUnits = useMemo(
    () => cashierRows.reduce((sum, row) => sum + Number(row.baseQty ?? row.quantity ?? 0), 0),
    [cashierRows],
  );
  const filteredCashierProfit = useMemo(
    () => cashierRows.reduce((sum, row) => sum + Number(row.ganancia || 0), 0),
    [cashierRows],
  );

  // Vista "Por ticket": una fila por venta (no por producto), con el total
  // completo del ticket y acciones para ver o reimprimir el recibo.
  const reportTickets = useMemo(() => orderFilteredSalesReport.filter((sale) => {
    const seller = sale.seller_name || sale.sellerName || 'Sin nombre';
    if (reportCashier !== 'Todos' && seller !== reportCashier) return false;
    const method = sale.paymentMethod || sale.payment_method || 'cash';
    if (reportPaymentFilter !== 'Todos' && method !== reportPaymentFilter) return false;
    if (reportCategoryFilter !== 'Todas') {
      const saleItems = itemsBySaleId[sale.id] || [];
      if (!saleItems.some((item) => (item.category || 'Otros') === reportCategoryFilter)) return false;
    }
    if (reportProductQuery) {
      const saleItems = itemsBySaleId[sale.id] || [];
      if (!saleItems.some((item) => String(item.productName || '').toLowerCase().includes(reportProductQuery))) return false;
    }
    return true;
  }).map((sale) => {
    const items = itemsBySaleId[sale.id] || [];
    const units = items.length > 0
      ? items.reduce((sum, item) => (
        sum + Number(item.quantity || 0) * Number(item.presentation_factor ?? item.presentationFactor ?? 1)
      ), 0)
      : Number(sale.itemCount || 0);
    return {
      id: sale.id,
      raw: sale,
      saleNumber: saleNumberById[sale.id] || 0,
      createdAt: sale.createdAt,
      sellerName: sale.seller_name || sale.sellerName || 'Sin nombre',
      clientName: sale.clientName || sale.client_name || 'Consumidor Final',
      paymentMethod: sale.paymentMethod || sale.payment_method || 'cash',
      itemCount: items.length,
      units,
      total: Number(sale.total || 0),
      branchId: sale.branchId || sale.branch_id || mainBranchId,
    };
  }), [
    orderFilteredSalesReport, reportCashier, reportPaymentFilter, reportCategoryFilter, reportProductQuery,
    itemsBySaleId, saleNumberById, mainBranchId,
  ]);
  const reportTicketsTotal = useMemo(
    () => reportTickets.reduce((sum, ticket) => sum + ticket.total, 0),
    [reportTickets],
  );
  const reportTicketsUnits = useMemo(
    () => reportTickets.reduce((sum, ticket) => sum + ticket.units, 0),
    [reportTickets],
  );

  // Auditoría: tickets por período (el cajero solo ve los suyos).
  const auditTickets = useMemo(() => {
    const list = (!isOwner && user?.uid
      ? salesList.filter((s) => (s.createdBy || s.created_by) === user.uid)
      : salesList.slice()
    ).filter((s) => {
      if (s.status === 'cancelled') return false;
      const d = s.createdAt?.toDate ? s.createdAt.toDate() : new Date(s.createdAt);
      if (!d || Number.isNaN(d.getTime())) return false;
      return d >= reportStart && d <= reportEnd;
    }).sort((a, b) => {
      const da = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt);
      const db = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt);
      return db - da;
    });
    return list.map((s) => {
      const d = s.createdAt?.toDate ? s.createdAt.toDate() : new Date(s.createdAt);
      const valid = d instanceof Date && !Number.isNaN(d.getTime());
      const day = valid ? d.getDate() : '—';
      const month = valid ? d.toLocaleDateString('es-BO', { month: 'short' }).replace('.', '') : '';
      const year = valid ? d.getFullYear() : '';
      const time = valid ? d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' }) : '';
      const num = saleNumberById[s.id] || 0;
      return {
        id: s.id,
        raw: s,
        number: `#${String(num).padStart(4, '0')}`,
        seller: s.seller_name || 'Sin nombre',
        dateLabel: `${day} ${month} ${year} · ${time}`.trim(),
        total: Number(s.total || 0),
        sync_status: s.sync_status || 'confirmed',
        paymentMethod: s.paymentMethod || 'cash',
      };
    });
  }, [salesList, saleNumberById, isOwner, user?.uid, reportStart, reportEnd]);

  const METHOD_META = {
    cash: { label: 'Efectivo', icon: 'cash', pill: 'bg-[var(--mg-success-bg)] text-[var(--mg-success-text)] border-[var(--mg-success-border)]' },
    qr: { label: 'QR', icon: 'qr', pill: 'bg-[var(--mg-accent-bg)] text-[var(--mg-accent-text)] border-[var(--mg-accent-border)]' },
    mixto: { label: 'Mixto', icon: 'mixto', pill: 'bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)] border-[var(--mg-brand-border)]' },
    fiado: { label: 'Fiado', icon: 'fiado', pill: 'bg-[var(--mg-warning-bg)] text-[var(--mg-warning-text)] border-[var(--mg-warning-border)]' },
  };
  function methodBadge(method) {
    const m = METHOD_META[method] || METHOD_META.cash;
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-[var(--mg-text-primary)]">
        <AppIcon name={m.icon} size={13} /> {m.label}
      </span>
    );
  }

  // Tabla de detalle del reporte de ventas.
  const rowDate = (r) => (r.createdAt?.toDate ? r.createdAt.toDate() : new Date(r.createdAt));
  const detailColumns = [
    {
      key: 'fecha', label: 'Fecha', align: 'center', width: 'w-28', sortable: true,
      sortValue: (r) => { const d = rowDate(r); return d instanceof Date && !Number.isNaN(d.getTime()) ? d.getTime() : 0; },
      render: (r) => {
        const d = rowDate(r);
        return <span className="font-mono text-xs whitespace-nowrap">{d.toLocaleDateString('es-BO')}</span>;
      },
    },
    {
      key: 'hora', label: 'Hora', align: 'center', width: 'w-20', sortable: true,
      sortValue: (r) => { const d = rowDate(r); return d instanceof Date && !Number.isNaN(d.getTime()) ? d.getTime() : 0; },
      render: (r) => {
        const d = rowDate(r);
        if (!(d instanceof Date) || Number.isNaN(d.getTime())) return <span className="text-[var(--mg-text-faint)]">—</span>;
        return <span className="font-mono text-xs whitespace-nowrap">{d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}</span>;
      },
    },
    {
      key: 'numeroVenta', label: 'N° Venta', align: 'center', width: 'w-24', sortable: true,
      sortValue: (r) => Number(r.saleNumber || 0),
      render: (r) => <span className="font-mono text-xs font-bold whitespace-nowrap">{`#${String(r.saleNumber).padStart(4, '0')}`}</span>,
    },
    {
      key: 'producto', label: 'Producto', align: 'left', sortable: true,
      sortValue: (r) => String(r.productName || '').toLowerCase(),
      render: (r) => <span className="block max-w-[190px] font-semibold leading-snug">{r.productName}</span>,
    },
    {
      key: 'categoria', label: 'Categoría', align: 'left', width: 'w-32', sortable: true,
      sortValue: (r) => String(r.category || '').toLowerCase(),
      render: (r) => <span className="whitespace-nowrap">{r.category}</span>,
    },
    {
      key: 'cantidad', label: 'Cantidad', align: 'center', width: 'w-20', sortable: true,
      sortValue: (r) => Number(r.baseQty ?? r.quantity ?? 0),
      render: (r) => <span className="tabular-nums" title={`${r.baseQty ?? r.quantity} und. base`}>{r.quantityLabel ?? r.quantity}</span>,
    },
    {
      key: 'pCompra', label: 'P. Compra', align: 'right', width: 'w-28', sortable: true,
      sortValue: (r) => Number(r.supplierPrice || 0),
      render: (r) => <span className="tabular-nums whitespace-nowrap">{formatBs(r.supplierPrice)}</span>,
    },
    {
      key: 'pVenta', label: 'P. Venta', align: 'right', width: 'w-28', sortable: true,
      sortValue: (r) => Number(r.price || 0),
      render: (r) => <span className="tabular-nums whitespace-nowrap">{formatBs(r.price)}</span>,
    },
    {
      key: 'metodoPago', label: 'Método de pago', align: 'center', width: 'w-36', sortable: true,
      sortValue: (r) => (METHOD_META[r.paymentMethod] || METHOD_META.cash).label,
      render: (r) => methodBadge(r.paymentMethod),
    },
    {
      key: 'vendedor', label: 'Vendedor', align: 'left', width: 'w-32', sortable: true,
      sortValue: (r) => String(r.sellerName || '').toLowerCase(),
      render: (r) => r.sellerName || <span className="text-[var(--mg-text-faint)]">—</span>,
    },
    {
      key: 'totalVenta', label: 'Total Venta', align: 'right', width: 'w-32', sortable: true,
      sortValue: (r) => Number(r.subtotal || 0),
      render: (r) => <span className={`font-black tabular-nums whitespace-nowrap ${isCancelledOrderReport ? 'text-[var(--mg-danger)]' : 'text-[var(--mg-brand-text)]'}`}>{formatBs(r.subtotal)}</span>,
    },
    {
      key: 'ganancia', label: 'Ganancia', align: 'right', width: 'w-28', sortable: true,
      sortValue: (r) => Number(r.ganancia || 0),
      render: (r) => <span className="font-bold text-[var(--mg-success-text)] tabular-nums whitespace-nowrap">{formatBs(r.ganancia)}</span>,
    },
    {
      key: 'imprimir', label: 'Imprimir', align: 'center', width: 'w-24',
      render: (r) => (
        <button
          type="button"
          onClick={() => handleReprintTicket(r.raw)}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] hover:border-[var(--mg-accent-border)] hover:text-[var(--mg-accent-text)]"
          title="Reimprimir recibo"
          aria-label={`Reimprimir recibo #${String(r.saleNumber || 0).padStart(4, '0')}`}
        >
          <AppIcon name="recibo" size={15} />
        </button>
      ),
    },
  ];

  // Columnas de la vista "Por ticket": una fila por venta completa.
  const ticketColumns = [
    {
      key: 'fecha', label: 'Fecha', align: 'center', width: 'w-28', sortable: true,
      sortValue: (r) => { const d = rowDate(r); return d instanceof Date && !Number.isNaN(d.getTime()) ? d.getTime() : 0; },
      render: (r) => {
        const d = rowDate(r);
        return <span className="font-mono text-xs whitespace-nowrap">{d.toLocaleDateString('es-BO')}</span>;
      },
    },
    {
      key: 'hora', label: 'Hora', align: 'center', width: 'w-20', sortable: true,
      sortValue: (r) => { const d = rowDate(r); return d instanceof Date && !Number.isNaN(d.getTime()) ? d.getTime() : 0; },
      render: (r) => {
        const d = rowDate(r);
        if (!(d instanceof Date) || Number.isNaN(d.getTime())) return <span className="text-[var(--mg-text-faint)]">—</span>;
        return <span className="font-mono text-xs whitespace-nowrap">{d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}</span>;
      },
    },
    {
      key: 'numeroVenta', label: 'Ticket', align: 'center', width: 'w-24', sortable: true,
      sortValue: (r) => Number(r.saleNumber || 0),
      render: (r) => <span className="font-mono text-xs font-bold whitespace-nowrap">{`#${String(r.saleNumber).padStart(4, '0')}`}</span>,
    },
    {
      key: 'cliente', label: 'Cliente', align: 'left', sortable: true,
      sortValue: (r) => String(r.clientName || '').toLowerCase(),
      render: (r) => <span className="block max-w-[180px] truncate">{r.clientName}</span>,
    },
    {
      key: 'vendedor', label: 'Vendedor', align: 'left', width: 'w-32', sortable: true,
      sortValue: (r) => String(r.sellerName || '').toLowerCase(),
      render: (r) => r.sellerName || <span className="text-[var(--mg-text-faint)]">—</span>,
    },
    {
      key: 'metodoPago', label: 'Método de pago', align: 'center', width: 'w-36', sortable: true,
      sortValue: (r) => (METHOD_META[r.paymentMethod] || METHOD_META.cash).label,
      render: (r) => methodBadge(r.paymentMethod),
    },
    {
      key: 'items', label: 'Ítems', align: 'center', width: 'w-24', sortable: true,
      sortValue: (r) => Number(r.units || 0),
      render: (r) => (
        <div className="whitespace-nowrap">
          <span className="font-bold tabular-nums">{r.itemCount} {r.itemCount === 1 ? 'ítem' : 'ítems'}</span>
          <span className="block text-[10px] font-semibold text-[var(--mg-text-muted)] tabular-nums">{r.units} uds.</span>
        </div>
      ),
    },
    {
      key: 'total', label: 'Total venta', align: 'right', width: 'w-32', sortable: true,
      sortValue: (r) => Number(r.total || 0),
      render: (r) => <span className={`font-black tabular-nums whitespace-nowrap ${isCancelledOrderReport ? 'text-[var(--mg-danger)]' : 'text-[var(--mg-brand-text)]'}`}>{formatBs(r.total)}</span>,
    },
    {
      key: 'acciones', label: 'Ver', align: 'center', width: 'w-20',
      render: (r) => (
        <button
          type="button"
          onClick={() => navigate(`/recibo/${r.id}`, { state: { saleNumber: r.saleNumber } })}
          className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2 text-[10px] font-extrabold text-[var(--mg-text-secondary)] hover:border-[var(--mg-accent-border)] hover:text-[var(--mg-accent-text)]"
          title="Ver recibo"
        >
          <AppIcon name="detalle" size={13} /> Ver
        </button>
      ),
    },
    {
      key: 'imprimir', label: 'Imprimir', align: 'center', width: 'w-24',
      render: (r) => (
        <button
          type="button"
          onClick={() => handleReprintTicket(r.raw)}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] hover:border-[var(--mg-accent-border)] hover:text-[var(--mg-accent-text)]"
          title="Reimprimir recibo"
          aria-label={`Reimprimir recibo #${String(r.saleNumber || 0).padStart(4, '0')}`}
        >
          <AppIcon name="recibo" size={15} />
        </button>
      ),
    },
  ];

  function renderDetailTable(rows, emptyMessage, footerLabel) {
    const showCosts = canSeeCosts && reportOrderFilter !== 'cancelled';
    const visibleColumns = (showCosts ? detailColumns : detailColumns.filter((c) => c.key !== 'pCompra' && c.key !== 'ganancia'))
      .map((column) => column.key === 'totalVenta' && reportOrderFilter === 'cancelled'
        ? { ...column, label: 'Monto cancelado' }
        : column);
    const visibleFooter = showCosts
      ? [
          { key: 'cantidad', label: footerLabel, value: rows.reduce((sum, r) => sum + Number(r.baseQty ?? r.quantity ?? 0), 0) },
          { key: 'totalVenta', value: formatBs(rows.reduce((sum, r) => sum + Number(r.subtotal || 0), 0)) },
          { key: 'ganancia', value: formatBs(rows.reduce((sum, r) => sum + Number(r.ganancia || 0), 0)) },
        ]
      : [
          { key: 'cantidad', label: footerLabel, value: rows.reduce((sum, r) => sum + Number(r.baseQty ?? r.quantity ?? 0), 0) },
          { key: 'totalVenta', value: formatBs(rows.reduce((sum, r) => sum + Number(r.subtotal || 0), 0)) },
        ];
    return (
      <DataTable
        storageKey="mg-reporte-ventas-items-columns-v2"
        getRowKey={(r) => r.rowKey}
        emptyMessage={emptyMessage}
        rows={rows}
        footer={visibleFooter}
        columns={visibleColumns}
        sort={reportSort}
        onSortChange={setReportSort}
      />
    );
  }

  function renderTicketTable() {
    const emptyMessage = isCancelledOrderReport
      ? 'No se encontraron pedidos cancelados en el rango seleccionado.'
      : reportCashier === 'Todos'
        ? 'No se encontraron ventas en el rango seleccionado.'
        : `Sin ventas de ${reportCashier} en este período.`;
    const footer = [
      {
        key: 'items',
        label: `${reportTickets.length} ${reportTickets.length === 1 ? 'ticket' : 'tickets'}`,
        value: `${reportTicketsUnits} uds.`,
      },
      { key: 'total', value: formatBs(reportTicketsTotal) },
    ];
    return (
      <DataTable
        storageKey="mg-reporte-ventas-tickets-columns-v1"
        getRowKey={(r) => r.id}
        emptyMessage={emptyMessage}
        rows={reportTickets}
        footer={footer}
        columns={ticketColumns}
        sort={reportTicketSort}
        onSortChange={setReportTicketSort}
      />
    );
  }

  function handleExportSales() {
    const labels = { cash: 'Efectivo', qr: 'QR', mixto: 'Mixto' };
    const cancelledReport = isCancelledOrderReport;
    const columns = [
      { label: 'Fecha' },
      { label: 'N° Venta' },
      { label: 'Producto' },
      { label: 'Categoría' },
      { label: 'Cantidad', align: 'right' },
      { label: 'P. Compra', align: 'right' },
      { label: 'P. Venta', align: 'right' },
      { label: 'Método de pago', align: 'center' },
      { label: 'Vendedor' },
      { label: cancelledReport ? 'Monto cancelado' : 'Total Venta', align: 'right' },
      { label: 'Ganancia', align: 'right' },
    ];
    const rows = cashierRows.map((r) => {
      const d = r.createdAt?.toDate ? r.createdAt.toDate() : new Date(r.createdAt);
      return [
        d.toLocaleDateString('es-BO'),
        `#${String(r.saleNumber).padStart(4, '0')}`,
        r.productName,
        r.category,
        r.quantityLabel ?? r.quantity,
        formatBs(r.supplierPrice),
        formatBs(r.price),
        labels[r.paymentMethod] || r.paymentMethod,
        r.sellerName || '',
        formatBs(r.subtotal),
        formatBs(r.ganancia),
      ];
    });
    const formattedStart = reportStart.toLocaleDateString('es-BO', { day: '2-digit', month: 'long', year: 'numeric' });
    const formattedEnd = reportEnd.toLocaleDateString('es-BO', { day: '2-digit', month: 'long', year: 'numeric' });
    // El cajero exporta sin costos ni ganancias (mismas columnas que ve).
    const visibleIdx = columns.map((_, i) => i).filter((i) => (canSeeCosts && !cancelledReport) || (i !== 5 && i !== 10));
    exportReportToPDF({
      businessName: settings?.businessName,
      title: cancelledReport ? 'Pedidos Cancelados' : reportCashier === 'Todos' ? 'Reporte de Ventas' : `Ventas de ${reportCashier}`,
      subtitle: cancelledReport ? 'Detalle e importe de los pedidos anulados; no se incluyen como ventas netas.' : 'Historial detallado de ventas por producto.',
      periodLabel: `Periodo: ${formattedStart} hasta ${formattedEnd}`,
      columns: visibleIdx.map((i) => columns[i]),
      rows: rows.map((r) => visibleIdx.map((i) => r[i])),
      totals: {
        label: cancelledReport ? 'Importe cancelado' : 'Total del período',
        values: Object.fromEntries(
          Object.entries({
            4: cashierRows.reduce((sum, r) => sum + Number(r.baseQty ?? r.quantity ?? 0), 0),
            9: formatBs(cashierRows.reduce((sum, r) => sum + Number(r.subtotal || 0), 0)),
            10: formatBs(cashierRows.reduce((sum, r) => sum + Number(r.ganancia || 0), 0)),
          }).filter(([k]) => visibleIdx.includes(Number(k))).map(([k, v]) => [visibleIdx.indexOf(Number(k)), v])
        ),
      },
    });
  }

  function handleExportBitacora() {
    const columns = [
      { label: 'Fecha y hora' },
      { label: 'Pedido', align: 'center' },
      { label: 'Cambio' },
      { label: 'Producto' },
      { label: 'Detalle' },
      { label: 'Monto', align: 'right' },
      { label: 'Motivo' },
      { label: 'Responsable' },
      { label: 'Sede' },
    ];
    const rows = bitacoraRows.map((row) => {
      const d = row.createdAt?.toDate ? row.createdAt.toDate() : new Date(row.createdAt);
      const amount = Number(row.amountDelta || 0);
      return [
        `${d.toLocaleDateString('es-BO')} ${d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}`,
        row.saleNumber,
        row.eventLabel,
        row.productName,
        row.detail,
        amount === 0 ? '—' : `${amount > 0 ? '+' : '−'}${formatBs(Math.abs(amount))}`,
        row.reason || '—',
        row.actorName,
        row.branchName,
      ];
    });
    const formattedStart = reportStart.toLocaleDateString('es-BO', { day: '2-digit', month: 'long', year: 'numeric' });
    const formattedEnd = reportEnd.toLocaleDateString('es-BO', { day: '2-digit', month: 'long', year: 'numeric' });
    const branchLabel = reportBranch === 'all'
      ? 'Todas las sedes'
      : (branchNameById[reportBranch] || 'Sede seleccionada');
    exportReportToPDF({
      businessName: settings?.businessName,
      title: 'Bitácora de pedidos',
      subtitle: 'Cancelaciones, productos añadidos, retirados y cantidades ajustadas.',
      periodLabel: `Periodo: ${formattedStart} hasta ${formattedEnd} · ${branchLabel}`,
      columns,
      rows,
      summary: [
        { label: 'Pedidos cancelados', value: String(bitacoraStats.cancelled) },
        { label: 'Productos añadidos', value: String(bitacoraStats.added) },
        { label: 'Productos retirados', value: String(bitacoraStats.removed) },
        { label: 'Cantidades ajustadas', value: String(bitacoraStats.adjusted) },
        { label: 'Cambios registrados', value: String(bitacoraRows.length), emphasis: true },
      ],
    });
  }

  // Fase 2: stock por sede operativa (con backfill local una vez)
  const stockRows = useBranchStocks(businessId, mainBranchId);
  const stockMap = useMemo(() => toStockMap(stockRows), [stockRows]);
  const hasBranchRows = stockRows.length > 0;
  const productsWithStock = useMemo(() => {
    const base = activeBranchId && hasBranchRows
      ? products.map((p) => ({ ...p, stock: Number(stockMap.get(`${activeBranchId}:${p.id}`) ?? 0) }))
      : products;
    return base;
  }, [products, stockMap, activeBranchId, hasBranchRows]);

  const availableProducts = useMemo(() => {
    return productsWithStock.filter((p) => p.stock > 0 && p.isAvailable !== false);
  }, [productsWithStock]);

  const editingBranchId = editingOrder
    ? (editingOrder.branchId || editingOrder.branch_id || null)
    : activeBranchId;
  const editProducts = useMemo(() => {
    const base = editingBranchId && hasBranchRows
      ? products.map((p) => ({ ...p, stock: Number(stockMap.get(`${editingBranchId}:${p.id}`) ?? 0) }))
      : products;
    return base;
  }, [products, stockMap, editingBranchId, hasBranchRows]);

  async function openOrderEditor(sale, { cancel = false } = {}) {
    setOrderFlash(null);
    setEditError('');
    setEditCancelMode(!!cancel);
    setEditingOrder(sale);
    setEditingItems([]);
    setEditLoading(true);
    try {
      const items = await getSaleItems(businessId, sale.id);
      setEditingItems(items);
    } catch (err) {
      console.error(err);
      setEditError('No se pudieron cargar los productos del pedido. Intenta de nuevo.');
    } finally {
      setEditLoading(false);
    }
  }

  function closeOrderEditor() {
    if (editSaving) return;
    setEditingOrder(null);
    setEditingItems([]);
    setEditError('');
    setEditCancelMode(false);
  }

  async function handleSaveOrder(lines, reason) {
    if (!editingOrder) return;
    setEditSaving(true);
    setEditError('');
    try {
      const result = await updateSale(businessId, user?.uid, editingOrder.id, lines, { reason });
      const number = saleNumberById[editingOrder.id];
      setOrderFlash({
        tone: 'success',
        text: `Pedido ${number ? `#${String(number).padStart(4, '0')}` : ''} actualizado. Nuevo total: ${formatBs(result.totalAfter)}.`,
      });
      setEditingOrder(null);
      setEditingItems([]);
    } catch (err) {
      console.error(err);
      setEditError(err.message || 'No se pudo guardar el cambio del pedido.');
    } finally {
      setEditSaving(false);
    }
  }

  async function handleCancelOrder(reason, restock = true) {
    if (!editingOrder) return;
    setEditSaving(true);
    setEditError('');
    try {
      await cancelSale(businessId, user?.uid, editingOrder.id, { reason, restock });
      const number = saleNumberById[editingOrder.id];
      setOrderFlash({
        tone: 'danger',
        text: `Pedido ${number ? `#${String(number).padStart(4, '0')}` : ''} cancelado. ${
          restock
            ? 'Los productos volvieron al inventario'
            : 'Los productos no volvieron al inventario'
        } y ya no cuenta como venta.`,
      });
      setEditingOrder(null);
      setEditingItems([]);
    } catch (err) {
      console.error(err);
      setEditError(err.message || 'No se pudo cancelar el pedido.');
    } finally {
      setEditSaving(false);
    }
  }

  async function handleChangeAuditPayment(ticket) {
    const sale = ticket?.raw;
    if (!sale || !businessId) return;
    const current = sale.paymentMethod || 'cash';
    const next = window.prompt('Nuevo método de pago: cash, qr o mixto', current);
    if (next === null) return;
    const method = String(next).trim().toLowerCase();
    if (!['cash', 'qr', 'mixto'].includes(method)) {
      alert('Método inválido. Usa: cash, qr o mixto.');
      return;
    }
    if (method === current) return;

    let amounts = {};
    if (method === 'mixto') {
      const total = Number(sale.total || 0);
      const efectivoInput = window.prompt('Monto en efectivo (Bs):', String(sale.montoEfectivo ?? Math.max(0, total - Number(sale.montoQR || 0))));
      if (efectivoInput === null) return;
      const qrInput = window.prompt('Monto en QR (Bs):', String(sale.montoQR ?? Math.max(0, total - Number(efectivoInput || 0))));
      if (qrInput === null) return;
      amounts = { montoEfectivo: Number(efectivoInput || 0), montoQR: Number(qrInput || 0) };
    }

    try {
      await updateSalePaymentMethod(businessId, user?.uid, sale.id, method, amounts);
    } catch (err) {
      console.error(err);
      alert(err?.message || 'No se pudo cambiar el método de pago.');
    }
  }

  async function handleReprintTicket(sale) {
    if (!sale?.id) return;
    const items = itemsBySaleId[sale.id] || [];
    const date = sale.createdAt?.toDate ? sale.createdAt.toDate() : new Date(sale.createdAt);
    const saleNumber = saleNumberById[sale.id];
    const printItems = items.map((it) => ({
      productName: it.productName || 'Producto',
      productBrand: it.productBrand || '',
      presentation: it.presentation || '',
      quantity: Number(it.quantity || 0),
      price: Number(it.price || 0),
      subtotal: Number(it.subtotal || 0),
    }));
    const receiptItems = printItems.map((it) => ({
      ...it,
      productName: it.presentation ? `${it.productName} · ${it.presentation}` : it.productName,
    }));
    const agentConfig = getPrintAgentConfig();
    if (agentConfig.enabled) {
      const result = await printSaleTickets({
        business,
        settings,
        sale: {
          id: sale.id,
          total: Number(sale.total || 0),
          date,
          clientName: sale.clientName || sale.client_name || 'Consumidor Final',
          clientNit: sale.clientNit || sale.client_nit || '0',
          sellerName: sale.sellerName || sale.seller_name || '',
          paymentMethod: sale.paymentMethod || sale.payment_method || 'cash',
          montoRecibido: sale.montoRecibido ?? sale.monto_recibido,
          cambio: sale.cambio,
          montoEfectivo: sale.montoEfectivo,
          montoQR: sale.montoQR,
        },
        items: printItems,
        saleNumber,
      });
      if (result.ok) return;
    }
    printReceipt({
      business: { name: business?.name || settings?.businessName || 'Mi Negocio' },
      settings: {
        slogan: settings?.slogan || '',
        phone: settings?.phone || '',
        address: [settings?.address, settings?.city].filter(Boolean).join(' · '),
        logoData: settings?.logoData || settings?.logo_data || '',
        qrData: settings?.qrData,
      },
      type: 'sale',
      saleId: sale.id,
      saleNumber,
      items: receiptItems,
      total: Number(sale.total || 0),
      date,
      clientName: sale.clientName || sale.client_name || 'Consumidor Final',
      clientNit: sale.clientNit || sale.client_nit || '0',
      sellerName: sale.sellerName || sale.seller_name || '',
      paymentMethod: sale.paymentMethod || sale.payment_method || 'cash',
      montoRecibido: sale.montoRecibido ?? sale.monto_recibido,
      cambio: sale.cambio,
      defaultFormat: sectorConfig?.defaultReceiptFormat,
      formatCategory: tipoNegocio,
    });
  }

  // Productos vendidos recientemente (últimos 20, más reciente primero) —
  // para encontrar rápido lo que más se repite sin buscar por categoría.
  const recentProductIds = useMemo(() => {
    const saleDateById = {};
    salesList.filter((s) => s.status !== 'cancelled').forEach((s) => {
      saleDateById[s.id] = s.createdAt?.toDate ? s.createdAt.toDate() : new Date(s.createdAt);
    });
    const seen = new Set();
    const ordered = [];
    saleItemsList
      .map((item) => ({ productId: item.productId, date: saleDateById[item.saleId] }))
      .filter((x) => x.date)
      .sort((a, b) => b.date - a.date)
      .forEach((x) => {
        if (!seen.has(x.productId)) {
          seen.add(x.productId);
          ordered.push(x.productId);
        }
      });
    return ordered.slice(0, 20);
  }, [salesList, saleItemsList]);

  const dishSubcategories = useMemo(() => {
    const set = new Set();
    productsWithStock.forEach((p) => {
      if (p.isDish && p.subcategory) set.add(p.subcategory.trim());
    });
    return Array.from(set).filter(Boolean).sort((a, b) => a.localeCompare(b, 'es'));
  }, [productsWithStock]);

  const filterCategories = useMemo(() => {
    const base = ['Todas', RECENT_CATEGORY, ...categories];
    const hasDishes = productsWithStock.some((p) => p.isDish);
    if (hasDishes && !base.includes('Platos')) base.push('Platos');
    dishSubcategories.forEach((sub) => {
      if (!base.includes(sub)) base.push(sub);
    });
    return base;
  }, [categories, dishSubcategories, productsWithStock]);

  const filtered = availableProducts
    .filter((p) => {
      const q = search.toLowerCase().trim();
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q)
      );
    })
    .filter((p) => {
      if (filterCategory === RECENT_CATEGORY) return recentProductIds.includes(p.id);
      return filterCategory === 'Todas' || p.category === filterCategory || p.subcategory === filterCategory;
    });
  if (filterCategory === RECENT_CATEGORY) {
    filtered.sort((a, b) => recentProductIds.indexOf(a.id) - recentProductIds.indexOf(b.id));
  }

  // Carrito por LÍNEAS: cada clave es productId|presentación|variante.
  // Ej: "abc|pack|frio" (chipa fría) y "abc|unit|unico" (lata) conviven.
  const cartItems = Object.entries(cart)
    .map(([key, line]) => {
      // Compat con borradores viejos { productId: cantidad }
      if (typeof line === 'number') {
        const product = productsWithStock.find((p) => p.id === key);
        if (!product) return null;
        const opt = defaultSellOption(product);
        if (!opt) return null;
        return {
          key: opt.key, product,
          presId: opt.presId, variant: opt.variant, presentationId: opt.presentationId,
          quantity: line, unitPrice: opt.price, factor: opt.factor,
          presLabel: presShortLabel(product, opt.presId, opt.variant, opt.presentationId),
        };
      }
      if (!line || typeof line.qty !== 'number') return null;
      const product = productsWithStock.find((p) => p.id === line.productId);
      if (!product) return null;
      const factor = Number(line.factor || 1);
      return {
        key, product,
        presId: line.presId || 'unit', variant: line.variant || 'unico',
        presentationId: line.presentationId || null,
        quantity: line.qty,
        unitPrice: Number(line.unitPrice ?? product.price),
        factor,
        presLabel: line.presLabel || presShortLabel(product, line.presId, line.variant, line.presentationId),
      };
    })
    .filter((item) => item.product);

  const total = cartItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  // Unidades base (paquetes × su factor) para mostrar y validar stock
  const totalBaseUnits = cartItems.reduce((sum, item) => sum + item.quantity * item.factor, 0);
  const totalItems = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  // Unidades base ya comprometidas de un producto (todas sus líneas)
  function productUsedBase(productId) {
    return cartItems
      .filter((i) => i.product.id === productId)
      .reduce((sum, i) => sum + i.quantity * i.factor, 0);
  }

  function addToCart(product, option) {
    if (sellingBlocked) {
      alert(`Estás operando en ${activeBranch?.name || 'un almacén'}: los almacenes no venden. Cambia a una sucursal para cobrar.`);
      return;
    }
    const opt = option || defaultSellOption(product);
    if (!opt) return;
    setCart((prev) => {
      const rest = { ...prev };
      // 1. Migrar borrador legacy {productId: cantidad} a línea de unidad
      // (capada a stock) para no duplicar ni perder unidades.
      if (typeof rest[product.id] === 'number') {
        const unitOpt = defaultSellOption(product);
        const legacyQty = rest[product.id];
        delete rest[product.id];
        if (unitOpt) {
          const maxU = Math.floor((product.stock || 0) / unitOpt.factor);
          const q = Math.min(legacyQty, Math.max(0, maxU));
          if (q > 0) {
            rest[unitOpt.key] = {
              productId: product.id,
              presId: unitOpt.presId,
              variant: unitOpt.variant,
              presentationId: unitOpt.presentationId,
              qty: q,
              unitPrice: unitOpt.price,
              factor: unitOpt.factor,
              presLabel: presShortLabel(product, unitOpt.presId, unitOpt.variant, unitOpt.presentationId),
            };
          }
        }
      }
      // 2. Sumar a la línea pedida respetando el stock en unidades base.
      const line = rest[opt.key];
      const current = line && typeof line.qty === 'number' ? line.qty : 0;
      const usedOthers = Object.entries(rest)
        .filter(([k]) => k !== opt.key)
        .reduce((sum, [, l]) => {
          const pid = (l && typeof l === 'object') ? l.productId : null;
          if (pid !== product.id) return sum;
          return sum + (Number(l.qty || 0) * Number(l.factor || 1));
        }, 0);
      const maxForLine = Math.floor(((product.stock || 0) - usedOthers) / opt.factor);
      if (current >= maxForLine) return prev;
      return {
        ...rest,
        [opt.key]: {
          productId: product.id,
          presId: opt.presId,
          variant: opt.variant,
          presentationId: opt.presentationId,
          qty: current + 1,
          unitPrice: opt.price,
          factor: opt.factor,
          presLabel: presShortLabel(product, opt.presId, opt.variant, opt.presentationId),
        },
      };
    });
  }

  function findByBarcode(code) {
    const c = String(code || '').trim().toLowerCase();
    if (!c) return null;
    return productsWithStock.find((p) => String(p.barcode || '').trim().toLowerCase() === c) || null;
  }

  function handleBarcodeScan(code) {
    if (sellingBlocked) {
      setScanMsg({ ok: false, text: 'Almacén: cambia a una sucursal para vender.' });
      return;
    }
    const product = findByBarcode(code);
    if (!product) {
      setScanMsg({ ok: false, text: `Código ${code} no registrado. Ve a Inventario para crearlo.` });
      return;
    }
    if (product.stock <= 0) {
      setScanMsg({ ok: false, text: `"${product.name}" sin stock.` });
      return;
    }
    if (productUsedBase(product.id) >= product.stock) {
      setScanMsg({ ok: false, text: `"${product.name}" ya está al máximo del stock (${product.stock}).` });
      return;
    }
    addToCart(product);
    // Agrupar por producto: si ya estaba en la lista, subirlo al frente
    // en vez de crear una fila duplicada.
    setRecentScans((prev) => [{ id: product.id, at: Date.now() }, ...prev.filter((r) => r.id !== product.id)].slice(0, 20));
    setScanMsg({ ok: true, text: `"${product.name}" agregado ✓` });
  }

  function removeFromCart(productId) {
    // Stepper rápido de la tarjeta: opera sobre la línea de UNIDAD
    const product = productsWithStock.find((p) => p.id === productId);
    const opt = product ? defaultSellOption(product) : null;
    const key = opt ? opt.key : productId;
    setCart((prev) => {
      const rest = { ...prev };
      // Migrar legacy igual que en addToCart
      if (typeof rest[productId] === 'number' && opt) {
        const legacyQty = rest[productId];
        delete rest[productId];
        const maxU = Math.floor((product.stock || 0) / opt.factor);
        const q = Math.min(legacyQty, Math.max(0, maxU));
        if (q > 0) {
          rest[key] = {
            productId,
            presId: opt.presId,
            variant: opt.variant,
            presentationId: opt.presentationId,
            qty: q,
            unitPrice: opt.price,
            factor: opt.factor,
            presLabel: presShortLabel(product, opt.presId, opt.variant, opt.presentationId),
          };
        }
      }
      const line = rest[key];
      const current = line && typeof line.qty === 'number' ? line.qty : 0;
      if (current <= 1) {
        const { [key]: _, ...remaining } = rest;
        return remaining;
      }
      return { ...rest, [key]: { ...line, qty: current - 1 } };
    });
  }

  // Tocar la tarjeta: si hay varias presentaciones abre el picker, si no suma directo
  function handleProductTap(product) {
    const options = getSellOptions(product);
    if (options.length > 1) {
      setPickerProduct(product);
    } else {
      addToCart(product, options[0]);
    }
  }

  function handleClientSelect(value) {
    if (value === CUSTOM_CLIENT_VALUE) {
      setSelectedCustomer(null);
      setIsCustomClient(true);
      setTypedClientName('');
    } else if (value === '') {
      setSelectedCustomer(null);
      setIsCustomClient(false);
      setTypedClientName('');
    } else {
      const c = customers.find((cust) => cust.id === value);
      setSelectedCustomer(c || null);
      setIsCustomClient(false);
      setTypedClientName(c?.name || '');
    }
  }

  async function handleRegister(isQrConfirmed = false) {
    if (cartItems.length === 0) return;
    if (sellingBlocked) {
      alert('Los almacenes no venden. Cambia a una sucursal para cobrar.');
      return;
    }

    const finalClientName = (selectedCustomer?.name || typedClientName).trim() || 'S/N';
    const finalClientNit = selectedCustomer?.nit || '0';

    setRegistering(true);
    try {
      if (isCustomClient && finalClientName !== 'S/N' &&
        !customers.some((c) => c.name.toLowerCase() === finalClientName.toLowerCase())) {
        await addCustomer(businessId, { name: finalClientName, phone: clientPhone });
      }

      const extraFields = {};
      if (paymentMethod === 'qr' && isQrConfirmed) {
        extraFields.confirmadoPor = user?.displayName || user?.email || 'Vendedor';
        extraFields.metodoConfirmacion = 'manual';
      } else if (paymentMethod === 'cash' && cashReceived !== '') {
        extraFields.montoRecibido = Number(cashReceived);
        extraFields.cambio = Number(cashReceived) - total;
      } else if (paymentMethod === 'mixto') {
        extraFields.montoEfectivo = Number(mixedCash || 0);
        extraFields.montoQR = Number(mixedQr || 0);
        extraFields.cambio = Math.max(0, (Number(mixedCash || 0) + Number(mixedQr || 0)) - total);
        if (Number(mixedQr || 0) > 0 && isQrConfirmed) {
          extraFields.confirmadoPor = user?.displayName || user?.email || 'Vendedor';
        }
      }
      // Sede operativa de esta venta (para reportes por sucursal)
      if (activeBranchId) extraFields.branchId = activeBranchId;

      const saleId = await registerSale(
        businessId,
        user.uid,
        cartItems,
        finalClientName,
        finalClientNit,
        paymentMethod,
        sellerName || user.displayName || '',
        extraFields
      );

      const saleNumber = await getSaleNumber(businessId, saleId).catch(() => null);
      const printItems = cartItems.map((it) => {
        const unitPrice = Number(it.unitPrice ?? it.product.price ?? 0);
        const quantity = Number(it.quantity || 0);
        return {
          quantity,
          productName: it.product.name,
          presentation: it.presLabel || '',
          productBrand: it.product.brand || '',
          price: unitPrice,
          subtotal: unitPrice * quantity,
        };
      });

      const saleDetails = {
        saleId,
        saleNumber,
        total,
        clientName: finalClientName,
        clientNit: finalClientNit,
        paymentMethod,
        itemCount: totalBaseUnits,
        time: new Date().toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' }),
        items: [...cartItems],
        printItems,
        montoRecibido: paymentMethod === 'cash' && cashReceived !== '' ? Number(cashReceived) : null,
        montoEfectivo: paymentMethod === 'mixto' ? Number(mixedCash || 0) : null,
        montoQR: paymentMethod === 'mixto' ? Number(mixedQr || 0) : null,
        cambio: paymentMethod === 'cash' && cashReceived !== '' 
          ? (Number(cashReceived) - total) 
          : (paymentMethod === 'mixto' ? Math.max(0, (Number(mixedCash || 0) + Number(mixedQr || 0)) - total) : null),
      };

      // Venta al fiado: la venta ya descontó stock; acá nace la cuenta por
      // cobrar con el saldo completo. Si falla, la venta queda registrada y se
      // avisa para no perder el cobro.
      if (paymentMethod === 'fiado') {
        const description = cartItems
          .map((it) => `${it.quantity} × ${it.product.name}${it.factor > 1 ? ` (${it.presLabel})` : ''}`)
          .join(', ');
        try {
          await addDebt(businessId, {
            clientName: finalClientName,
            clientNit: finalClientNit === '0' ? '' : finalClientNit,
            clientPhone,
            dueDate,
            amount: total,
            description,
            saleId,
          });
        } catch (debtErr) {
          console.error('Error al registrar el fiado:', debtErr);
          alert('La venta se registró, pero no se pudo crear la cuenta por cobrar. Regístrala desde CxC.');
        }
      }

      setShowSuccessModal(saleDetails);

      // Impresión automática en las dos térmicas (si el agente local está
      // configurado). No bloquea el cierre de la venta: si falla, el cajero
      // siempre puede usar el botón "Imprimir recibo".
      const agentConfig = getPrintAgentConfig();
      if (agentConfig.enabled && agentConfig.autoPrint) {
        setPrintNotice({ tone: 'info', text: 'Enviando tickets a caja y cocina…' });
        printSaleTickets({
          business,
          settings,
          sale: {
            id: saleId,
            total,
            date: new Date(),
            clientName: finalClientName,
            clientNit: finalClientNit,
            sellerName: sellerName || user.displayName || '',
            paymentMethod,
            montoRecibido: saleDetails.montoRecibido,
            cambio: saleDetails.cambio,
            montoEfectivo: saleDetails.montoEfectivo,
            montoQR: saleDetails.montoQR,
          },
          items: printItems,
          saleNumber,
        }).then((result) => {
          if (result.ok) {
            setPrintNotice({ tone: 'success', text: 'Tickets enviados a caja y cocina.' });
          } else {
            setPrintNotice({
              tone: 'error',
              text: result.error || 'No se pudo imprimir automáticamente. Usá el botón Imprimir recibo.',
            });
          }
        }).catch((printErr) => {
          console.error('Error al imprimir automáticamente:', printErr);
          setPrintNotice({ tone: 'error', text: 'No se pudo imprimir automáticamente. Usá el botón Imprimir recibo.' });
        });
      }

      const updated = await getProducts(businessId);
      setProducts(updated);
      if (isCustomClient) {
        setCustomers(await getCustomers(businessId));
      }
    } catch (err) {
      console.error('Error al registrar la venta:', err);
      alert(err?.message || 'Error al registrar la venta. Intenta de nuevo.');
    } finally {
      setRegistering(false);
      setShowQrConfirmModal(false);
    }
  }

  function handleCheckoutClick() {
    if (cartItems.length === 0) return;
    // Guardián final: ninguna línea puede superar el stock real (fresco).
    // Si el stock bajó (otra venta sincronizada), se avisa y no se cobra.
    const exceeded = cartItems.find((item) => {
      const fresh = productsWithStock.find((p) => p.id === item.product.id);
      const stock = fresh ? fresh.stock : item.product.stock;
      return item.quantity * item.factor > (stock || 0);
    });
    if (exceeded) {
      const fresh = productsWithStock.find((p) => p.id === exceeded.product.id);
      const stock = fresh ? fresh.stock : exceeded.product.stock;
      alert(`"${exceeded.product.name}" ya no tiene stock suficiente (quedan ${stock || 0} und.). Ajusta la cantidad.`);
      return;
    }
    if (paymentMethod === 'fiado') {
      if (!hasReceivables) {
        alert('El fiado solo está disponible para agencias de licorería.');
        setPaymentMethod('cash');
        return;
      }
      const fiadoClient = (selectedCustomer?.name || typedClientName).trim();
      if (!fiadoClient) {
        alert('Selecciona o escribe el cliente para registrar el fiado.');
        return;
      }
      handleRegister(false);
      return;
    }
    if (paymentMethod === 'cash' && cashReceived !== '' && Number(cashReceived) < total) {
      alert('El monto recibido es insuficiente.');
      return;
    }
    if (paymentMethod === 'mixto') {
      const mixedSum = Number(mixedCash || 0) + Number(mixedQr || 0);
      if (mixedSum < total) {
        alert('El monto total ingresado es insuficiente.');
        return;
      }
      const qrAmount = Number(mixedQr || 0);
      if (qrAmount > 0) {
        if (!settings?.qrData) {
          alert('Primero debes subir tu QR de cobro en Ajustes.');
          return;
        }
        setShowQrConfirmModal(true);
        return;
      }
    }
    if (paymentMethod === 'qr') {
      if (!settings?.qrData) {
        alert('Primero debes subir tu QR de cobro en Ajustes.');
        return;
      }
      setShowQrConfirmModal(true);
    } else {
      handleRegister(false);
    }
  }

  function closeSuccessModal() {
    setShowSuccessModal(null);
    setPrintNotice(null);
    setCart({});
    setSearch('');
    setTypedClientName('');
    setSelectedCustomer(null);
    setIsCustomClient(false);
    setPaymentMethod('cash');
    setCashReceived('');
    setMixedCash('');
    setMixedQr('');
    setClientPhone('');
    setDueDate('');
    setShowCartModal(false);
    clearCartDraft(businessId, user.uid);
  }

  async function handlePrintSuccessSale() {
    if (!showSuccessModal) return;
    const printItems = showSuccessModal.printItems || showSuccessModal.items.map((it) => ({
      quantity: it.quantity,
      productName: it.factor > 1 ? `${it.product.name} · ${it.presLabel}` : it.product.name,
      presentation: it.factor > 1 ? it.presLabel : '',
      productBrand: it.product.brand || '',
      price: it.unitPrice,
      subtotal: it.unitPrice * it.quantity,
    }));
    const agentConfig = getPrintAgentConfig();
    if (agentConfig.enabled) {
      setPrintNotice({ tone: 'info', text: 'Enviando tickets a caja y cocina…' });
      const result = await printSaleTickets({
        business,
        settings,
        sale: {
          id: showSuccessModal.saleId,
          total: showSuccessModal.total,
          date: new Date(),
          clientName: showSuccessModal.clientName,
          clientNit: showSuccessModal.clientNit,
          sellerName: sellerName || user.displayName || '',
          paymentMethod: showSuccessModal.paymentMethod,
          montoRecibido: showSuccessModal.paymentMethod === 'cash' ? showSuccessModal.montoRecibido : showSuccessModal.montoEfectivo,
          cambio: showSuccessModal.cambio,
          montoEfectivo: showSuccessModal.montoEfectivo,
          montoQR: showSuccessModal.montoQR,
        },
        items: printItems,
        saleNumber: showSuccessModal.saleNumber,
      });
      if (result.ok) {
        setPrintNotice({ tone: 'success', text: 'Tickets enviados a caja y cocina.' });
        return;
      }
      setPrintNotice({
        tone: 'error',
        text: result.error || 'No se pudo imprimir con el agente. Abriendo la impresión del navegador…',
      });
    }
    printReceipt({
      business,
      settings,
      saleId: showSuccessModal.saleId,
      saleNumber: showSuccessModal.saleNumber,
      items: printItems.map((it) => ({
        ...it,
        productName: it.presentation ? `${it.productName} · ${it.presentation}` : it.productName,
      })),
      total: showSuccessModal.total,
      date: new Date(),
      clientName: showSuccessModal.clientName,
      clientNit: showSuccessModal.clientNit,
      sellerName: sellerName || user.displayName || '',
      paymentMethod: showSuccessModal.paymentMethod,
      montoRecibido: showSuccessModal.paymentMethod === 'cash' ? showSuccessModal.montoRecibido : showSuccessModal.montoEfectivo,
      cambio: showSuccessModal.cambio,
      ...receiptDefaults,
    });
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-[var(--mg-brand-border)] border-t-transparent" />
      </div>
    );
  }

  const renderCartContent = (isMobile = false) => {
    return (
      <div className="flex flex-col h-full overflow-hidden">
        {/* Header del Cart */}
        <div className="shrink-0 border-b border-[var(--mg-separator)] p-4">
          {isMobile && <div className="mx-auto mb-3 h-1 w-12 rounded-full bg-[var(--mg-border-hover)]" />}
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]">
                <AppIcon name="carrito" size={17} />
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-black tracking-tight text-[var(--mg-brand-text)]">Tu carrito</h3>
                <p className="mt-0.5 text-[11px] font-semibold text-[var(--mg-text-muted)]">
                  {totalBaseUnits} {totalBaseUnits === 1 ? 'unidad' : 'unidades'} · {cartItems.length} {cartItems.length === 1 ? 'línea' : 'líneas'}
                </p>
                {branches.length > 1 && (
                  <p className="mt-0.5 truncate text-[11px] font-semibold text-[var(--mg-text-secondary)]">
                    {branches.find((b) => b.id === activeBranchId)?.name || 'Sede'}
                  </p>
                )}
              </div>
            </div>
            {isMobile && (
              <button
                onClick={() => setShowCartModal(false)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)]"
                aria-label="Cerrar carrito"
              >
                <AppIcon name="cerrar" size={16} />
              </button>
            )}
          </div>
        </div>

        {/* Listado de Productos */}
        <div className="flex-1 overflow-y-auto divide-y divide-[var(--mg-separator)]">
          {cartItems.map((item) => {
            const siblingBaseUsed = cartItems
              .filter((i) => i.key !== item.key && i.product.id === item.product.id)
              .reduce((sum, i) => sum + i.quantity * i.factor, 0);
            return (
            <CartItemRow
              key={item.key}
              line={item}
              product={item.product}
              stacked={!isMobile}
              siblingBaseUsed={siblingBaseUsed}
              onUpdate={(newQty) => {
                setCart((prev) => {
                  if (newQty <= 0) {
                    const { [item.key]: _, ...rest } = prev;
                    return rest;
                  }
                  const line = prev[item.key];
                  if (!line || typeof line.qty !== 'number') return prev;
                  // Revalidar tope con las líneas hermanas al momento de guardar
                  const sib = Object.entries(prev)
                    .filter(([k, l]) => k !== item.key && l && typeof l === 'object' && l.productId === item.product.id)
                    .reduce((sum, [, l]) => sum + Number(l.qty || 0) * Number(l.factor || 1), 0);
                  const max = Math.max(0, Math.floor(((item.product.stock || 0) - sib) / (item.factor || 1)));
                  if (max <= 0) {
                    const { [item.key]: _, ...rest } = prev;
                    return rest;
                  }
                  return { ...prev, [item.key]: { ...line, qty: Math.min(newQty, max) } };
                });
              }}
            />
            );
          })}
        </div>

        {/* Sección de Pago */}
        <div className="border-t border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] p-4 space-y-4 shrink-0">
          {/* Método de pago */}
          <div>
            <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--mg-text-muted)]">Método de pago</p>
            <div className={`grid gap-1.5 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-1 ${hasReceivables ? 'grid-cols-2' : 'grid-cols-3'}`}>
              {[
                { id: 'cash', label: 'Efectivo', icon: 'cash' },
                { id: 'qr', label: 'QR', icon: 'qr' },
                { id: 'mixto', label: 'Mixto', icon: 'mixto' },
                ...(hasReceivables ? [{ id: 'fiado', label: 'Fiado', icon: 'fiado' }] : []),
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPaymentMethod(m.id)}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold transition-all ${
                    paymentMethod === m.id
                      ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] shadow-sm'
                      : 'text-[var(--mg-text-secondary)] hover:bg-[var(--mg-bg-surface)]'
                  }`}
                >
                  <AppIcon name={m.icon} size={14} color={paymentMethod === m.id ? 'var(--mg-brand-contrast)' : undefined} />
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Cliente (fuera en restaurante: el ticket va sin cliente) */}
          {!isRestaurantMode && (
          <div>
            <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--mg-text-muted)]">
              Cliente
            </p>
            {isCustomClient ? (
              <input
                type="text"
                value={typedClientName}
                onChange={(e) => setTypedClientName(e.target.value)}
                placeholder="Nombre del cliente"
                autoFocus
                className="mg-input py-2.5 text-sm font-medium"
              />
            ) : (
              <select
                value={selectedCustomer?.id || ''}
                onChange={(e) => handleClientSelect(e.target.value)}
                className="mg-input py-2.5 text-sm font-medium"
              >
                <option value="">Sin cliente</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
                <option value={CUSTOM_CLIENT_VALUE}>+ Escribir otro...</option>
              </select>
            )}
          </div>
          )}

          {/* Datos del fiado: contacto y fecha límite de pago */}
          {paymentMethod === 'fiado' && (
            <div className="space-y-3 rounded-2xl border border-[var(--mg-warning-border)] bg-[var(--mg-warning-bg)] p-3.5">
              <div className="flex items-start gap-2">
                <AppIcon name="fiado" size={16} color="var(--mg-warning-text)" />
                <p className="text-[11px] font-semibold text-[var(--mg-text-secondary)]">
                  Se registrará una cuenta por cobrar de {formatBs(total)} a nombre del cliente.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--mg-text-muted)]">
                    Teléfono / WhatsApp
                  </label>
                  <input
                    type="tel"
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    placeholder="Ej: 71234567"
                    className="mg-input py-2 text-sm font-medium"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--mg-text-muted)]">
                    Fecha límite
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="mg-input py-2 text-sm font-medium"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Calculadora de cambio para Efectivo */}
          {paymentMethod === 'cash' && (
            <div className="space-y-2 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-3.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-[var(--mg-text-muted)] font-semibold">Paga con / Recibido</p>
                  <p className="text-[10px] text-[var(--mg-text-faint)] font-medium">Monto entregado por cliente</p>
                </div>
                <div className="relative max-w-[140px]">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-[var(--mg-text-muted)]">Bs</span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    max="999999"
                    value={cashReceived}
                    onChange={(e) => setCashReceived(clampNumberInput(e.target.value, { max: 999999 }))}
                    onKeyDown={blockInvalidNumberKeys}
                    placeholder="Ej: 100"
                    className="w-full rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] py-2 pl-9 pr-3 text-right text-sm font-bold text-[var(--mg-text-primary)] focus:border-[var(--mg-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--mg-accent-bg)] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                </div>
              </div>
              {cashReceived !== '' && (
                <div className="flex items-center justify-between pt-2 border-t border-[var(--mg-separator)] text-xs">
                  {Number(cashReceived) < total ? (
                    <span className="flex items-center gap-1 font-bold text-[var(--mg-danger)]">
                      Monto insuficiente
                    </span>
                  ) : (
                    <>
                      <span className="text-[var(--mg-text-muted)] font-medium">Cambio a entregar:</span>
                      <span className="text-sm font-black text-[var(--mg-success-text)]">
                        {formatBs(Number(cashReceived) - total)}
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Calculadora de cambio para Pago Mixto */}
          {paymentMethod === 'mixto' && (
            <div className="space-y-2.5 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-3.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-[var(--mg-text-muted)] font-semibold">Monto Efectivo</p>
                </div>
                <div className="relative max-w-[140px]">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-[var(--mg-text-muted)]">Bs</span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    max="999999"
                    value={mixedCash}
                    onChange={(e) => setMixedCash(clampNumberInput(e.target.value, { max: 999999 }))}
                    onKeyDown={blockInvalidNumberKeys}
                    placeholder="Ej: 50"
                    className="w-full rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] py-2 pl-9 pr-3 text-right text-sm font-bold text-[var(--mg-text-primary)] focus:border-[var(--mg-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--mg-accent-bg)] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-[var(--mg-text-muted)] font-semibold">Monto QR</p>
                </div>
                <div className="relative max-w-[140px]">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-[var(--mg-text-muted)]">Bs</span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    max="999999"
                    value={mixedQr}
                    onChange={(e) => setMixedQr(clampNumberInput(e.target.value, { max: 999999 }))}
                    onKeyDown={blockInvalidNumberKeys}
                    placeholder="Ej: 50"
                    className="w-full rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] py-2 pl-9 pr-3 text-right text-sm font-bold text-[var(--mg-text-primary)] focus:border-[var(--mg-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--mg-accent-bg)] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                </div>
              </div>
              
              <div className="pt-2 border-t border-[var(--mg-separator)] text-xs">
                {Number(mixedCash || 0) + Number(mixedQr || 0) < total ? (
                  <span className="flex items-center gap-1 font-bold text-[var(--mg-danger)]">
                    Falta cubrir {formatBs(total - (Number(mixedCash || 0) + Number(mixedQr || 0)))}
                  </span>
                ) : (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--mg-text-muted)] font-medium">Cambio (en efectivo):</span>
                    <span className="text-sm font-black text-[var(--mg-success-text)]">
                      {formatBs((Number(mixedCash || 0) + Number(mixedQr || 0)) - total)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Acciones principales */}
          <div className="pt-2">
            <div className="mg-checkout-panel rounded-2xl p-4 shadow-[var(--mg-shadow-md)]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] opacity-60">Total a cobrar</p>
                  <p className="mt-1 text-3xl font-black tracking-tight tabular-nums">{formatBs(total)}</p>
                </div>
                <span className="mg-checkout-ghost flex h-10 w-10 items-center justify-center rounded-xl">
                  <AppIcon name="caja" size={19} />
                </span>
              </div>
              <div className="mt-4 flex gap-2">
                <button
                  onClick={() => setShowClearCartConfirm(true)}
                  className="mg-checkout-ghost shrink-0 rounded-xl border px-4 py-3 text-sm font-bold transition-all active:scale-95"
                >
                  Vaciar
                </button>
                <button
                  onClick={handleCheckoutClick}
                  disabled={registering ||
                    (paymentMethod === 'cash' && cashReceived !== '' && Number(cashReceived) < total) ||
                    (paymentMethod === 'mixto' && (Number(mixedCash || 0) + Number(mixedQr || 0)) < total)
                  }
                  className="mg-checkout-cta flex flex-1 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-black transition-all active:scale-95 disabled:opacity-60"
                >
                  {registering ? (
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                  ) : (
                    <>
                      <AppIcon name="check" size={16} />
                      Cobrar
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col lg:flex-row lg:h-full lg:overflow-hidden relative">
      {/* Columna Izquierda: Listado y Búsqueda de Productos */}
      <div className="flex-1 flex flex-col min-h-0 lg:pl-0 lg:pr-4">

        <div className="p-4 space-y-3 flex-1 flex flex-col min-h-0">
          {activeTab === 'venta' && (
            <div className="shrink-0 flex items-center justify-between gap-3 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-3.5 shadow-[var(--mg-shadow-sm)]">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)]">
                  <AppIcon name="carrito" size={19} />
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--mg-text-muted)]">Punto de venta</p>
                  <h2 className="truncate text-lg font-black tracking-tight text-[var(--mg-brand-text)]">Nueva venta</h2>
                  <p className="truncate text-[11px] font-semibold text-[var(--mg-text-secondary)]">
                    {activeBranch?.name ? `${activeBranch.name} · ` : ''}{isRestaurantMode ? 'Busca o toca un plato' : 'Busca, escanea o toca un producto'}
                  </p>
                </div>
              </div>
              {totalBaseUnits > 0 && (
                <span className="shrink-0 rounded-full border border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] px-3 py-1.5 text-xs font-black text-[var(--mg-accent-text)] lg:hidden">
                  {totalBaseUnits} en carrito
                </span>
              )}
            </div>
          )}

          {activeTab === 'venta' && sellingBlocked && (
            <div className="shrink-0 space-y-2.5 rounded-2xl border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] p-4">
              <p className="text-sm font-black text-[var(--mg-gold-text)]">
                Estás en {activeBranch?.name || 'un almacén'}: aquí no se vende
              </p>
              <p className="text-xs text-[var(--mg-text-secondary)]">
                Los almacenes custodian y distribuyen. Elige una sucursal para cobrar.
              </p>
              <div className="flex gap-2 flex-wrap">
                {branches.filter((b) => b.type !== 'almacen').map((b) => (
                  <button
                    key={b.id} type="button" onClick={() => selectBranch(b.id)}
                    className="px-3 py-1.5 rounded-xl text-xs font-black bg-[var(--mg-accent)] text-white active:scale-95"
                  >
                    Vender en {b.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'pedidos' ? (
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pb-24 xl:overflow-hidden xl:pb-0">
              <div className="mg-orders-panel-edge shrink-0 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-3.5 shadow-[var(--mg-shadow-sm)] sm:p-4">
                <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="mg-orders-tile flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-[var(--mg-brand-contrast)]">
                      <AppIcon name="restaurante" size={20} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[9px] font-black uppercase tracking-[0.18em] text-[var(--mg-accent-text)]">
                        Servicio de hoy
                      </p>
                      <h2 className="truncate text-xl font-black tracking-tight text-[var(--mg-brand-text)] sm:text-2xl">
                        Pedidos en curso
                      </h2>
                      <p className="mt-0.5 truncate text-[10px] font-semibold text-[var(--mg-text-muted)]">
                        {new Date().toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long' })}
                        {ordersBranchLabel ? ` · ${ordersBranchLabel}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="relative min-w-0 flex-1">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--mg-text-muted)]">
                      <AppIcon name="search" size={16} />
                    </span>
                    <input
                      type="text"
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="Buscar rápido..."
                      className="mg-input min-h-[42px] !rounded-xl pl-9 pr-9 text-sm"
                    />
                    {orderSearch ? (
                      <button
                        type="button"
                        onClick={() => setOrderSearch('')}
                        aria-label="Limpiar búsqueda"
                        className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)] transition-colors hover:text-[var(--mg-text-primary)]"
                      >
                        <AppIcon name="cerrar" size={12} />
                      </button>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex min-h-[36px] items-center gap-2 rounded-xl border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-3 text-[11px] font-bold text-[var(--mg-success-text)]">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--mg-success)]" />
                      Total pedidos activos:
                      <b className="text-[var(--mg-success-text)] tabular-nums">{todayOrderStats.active}</b>
                    </span>
                    <span className="hidden min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-3 text-[11px] font-bold text-[var(--mg-gold-text)] sm:inline-flex">
                      <AppIcon name="caja" size={13} />
                      Vendido hoy <b className="text-[var(--mg-gold-text)] tabular-nums">{formatBs(todayOrderRevenue)}</b>
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate('/ventas?tab=bitacora')}
                      className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3 text-[11px] font-black text-[var(--mg-text-secondary)] transition-colors hover:border-[var(--mg-accent-border)] hover:bg-[var(--mg-accent-bg)] hover:text-[var(--mg-accent-text)] active:scale-95"
                    >
                      <AppIcon name="reportes" size={13} /> Bitácora
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/ventas?tab=venta')}
                      className="mg-orders-tile inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl px-3 text-[11px] font-black text-[var(--mg-brand-contrast)] transition-all hover:brightness-110 active:scale-95"
                    >
                      <AppIcon name="agregar" size={13} /> Nueva venta
                    </button>
                  </div>
                </div>
              </div>

              {orderFlash ? (
                <div className={`flex shrink-0 items-start justify-between gap-3 rounded-2xl border px-3.5 py-3 ${
                  orderFlash.tone === 'danger'
                    ? 'border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]'
                    : 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]'
                }`}>
                  <p className="text-xs font-bold leading-relaxed">{orderFlash.text}</p>
                  <button type="button" onClick={() => setOrderFlash(null)} aria-label="Cerrar aviso" className="shrink-0 opacity-70 hover:opacity-100">
                    <AppIcon name="cerrar" size={14} />
                  </button>
                </div>
              ) : null}

              <div className="mg-orders-panel-edge flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] shadow-[var(--mg-shadow-sm)]">
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--mg-separator)] px-4 py-3.5 sm:px-5">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]">
                      <AppIcon name="recibo" size={16} />
                    </span>
                    <div>
                      <h3 className="text-xs font-black text-[var(--mg-text-primary)]">Pedidos del día</h3>
                      <p className="text-[10px] font-semibold text-[var(--mg-text-muted)]">{filteredTodayOrders.length} en esta vista</p>
                    </div>
                  </div>
                  <div className="flex max-w-full gap-1 overflow-x-auto rounded-xl bg-[var(--mg-bg-elevated)] p-1 scrollbar-none">
                    {[
                      { id: 'activos', label: 'En curso', count: todayOrderStats.active },
                      { id: 'todos', label: 'Todos', count: todayOrderStats.total },
                      { id: 'cancelados', label: 'Cancelados', count: todayOrderStats.cancelled },
                    ].map((option) => {
                      const active = ordersFilter === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => setOrdersFilter(option.id)}
                          className={`flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[10px] font-black transition-all ${active ? 'mg-orders-filter-active text-[var(--mg-brand-contrast)]' : 'text-[var(--mg-text-secondary)] hover:bg-[var(--mg-bg-surface)]'}`}
                        >
                          {option.label}
                          <span className={`rounded-full px-1.5 py-0.5 text-[9px] tabular-nums ${active ? 'bg-white/20' : 'bg-[var(--mg-bg-surface)] text-[var(--mg-text-muted)]'}`}>
                            {option.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 sm:p-4">
                  {filteredTodayOrders.length === 0 ? (
                    <div className="flex min-h-[320px] flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--mg-border-hover)] bg-[var(--mg-bg-elevated)] px-4 py-8 text-center">
                      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]">
                        <AppIcon name="restaurante" size={24} />
                      </span>
                      <p className="mt-3 text-sm font-black text-[var(--mg-text-primary)]">
                        {todayOrders.length === 0 ? 'Aún no hay pedidos hoy' : 'Sin pedidos con ese filtro'}
                      </p>
                      <p className="mt-1 text-[11px] font-semibold leading-relaxed text-[var(--mg-text-muted)]">
                        {todayOrders.length === 0
                          ? 'Cuando cobres el primer pedido aparecerá acá.'
                          : 'Probá con otra búsqueda o cambiá el estado.'}
                      </p>
                      {todayOrders.length === 0 ? (
                        <button
                          type="button"
                          onClick={() => navigate('/ventas?tab=venta')}
                          className="mg-orders-tile mt-3 inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-3 text-[10px] font-black text-[var(--mg-brand-contrast)] active:scale-95"
                        >
                          <AppIcon name="agregar" size={12} /> Crear primera venta
                        </button>
                      ) : null}
                    </div>
                  ) : filteredTodayOrders.map((sale) => (
                    <OrderTicketCard
                      key={sale.id}
                      sale={sale}
                      number={saleNumberById[sale.id]}
                      items={itemsBySaleId[sale.id] || []}
                      changesCount={changesBySaleId[sale.id] || 0}
                      selected={selectedOrderId === sale.id}
                      paymentMeta={METHOD_META[sale.paymentMethod] || METHOD_META.cash}
                      onSelect={() => setSelectedOrderId((current) => current === sale.id ? null : sale.id)}
                      onCancel={() => openOrderEditor(sale, { cancel: true })}
                      onModify={() => openOrderEditor(sale)}
                      onReceipt={() => navigate(`/recibo/${sale.id}`, { state: { saleNumber: saleNumberById[sale.id] } })}
                    />
                  ))}
                </div>
              </div>
            </div>
          ) : activeTab === 'bitacora' ? (
            <div className="flex-1 min-h-0 overflow-y-auto pb-24 lg:pb-6 space-y-4">
              <ReportHeader
                icon={<AppIcon name="historial" size={21} />}
                title="Bitácora de pedidos"
                subtitle="Cancelaciones, productos añadidos, retirados y cantidades ajustadas."
                startDate={reportStartDate}
                endDate={reportEndDate}
                onStartDateChange={setReportStartDate}
                onEndDateChange={setReportEndDate}
                onExport={canExport ? handleExportBitacora : undefined}
                exportDisabled={bitacoraRows.length === 0}
                branchSelector={renderBranchPills()}
              />

              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <MetricCard label="Pedidos regulares" value={bitacoraOrderStats.regular} hint="Sin cambios ni cancelaciones" icon="check" tone="success" />
                <MetricCard label="Pedidos editados" value={bitacoraOrderStats.edited} hint="Con productos o cantidades modificados" icon="editar" tone="warning" />
                <MetricCard label="Pedidos cancelados" value={bitacoraOrderStats.cancelled} hint="Anulados en el período" icon="cancelar" tone="danger" />
                <MetricCard label="Pedidos totales" value={bitacoraOrderStats.total} hint="Incluye regulares, editados y cancelados" icon="recibo" tone="brand" />
              </div>

              <SectionCard
                title="Movimientos de pedidos"
                subtitle={`${bitacoraRows.length} ${bitacoraRows.length === 1 ? 'movimiento' : 'movimientos'} en el período`}
                action={(
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] px-2.5 py-1.5 text-[10px] font-black text-[var(--mg-accent-text)]">
                    Impacto neto <b className="tabular-nums">{formatBs(bitacoraStats.net)}</b>
                  </span>
                )}
                bodyClassName="p-2 sm:p-4"
              >
                <DataTable
                  storageKey="mg-bitacora-pedidos-columns-v2"
                  getRowKey={(row) => row.rowKey}
                  emptyMessage="No hay cambios de pedidos en el rango de fechas seleccionado."
                  rows={bitacoraRows}
                  columns={[
                    {
                      key: 'fecha', label: 'Fecha y hora', width: 'w-32',
                      render: (row) => {
                        const d = row.createdAt?.toDate ? row.createdAt.toDate() : new Date(row.createdAt);
                        return (
                          <span className="whitespace-nowrap font-mono text-[11px]">
                            {d.toLocaleDateString('es-BO')} · {d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        );
                      },
                    },
                    {
                      key: 'pedido', label: 'Pedido', align: 'center', width: 'w-24',
                      render: (row) => <span className="whitespace-nowrap font-mono text-xs font-bold">{row.saleNumber}</span>,
                    },
                    {
                      key: 'cambio', label: 'Cambio', width: 'w-40',
                      render: (row) => <OrderChangeBadge type={row.eventType} />,
                    },
                    {
                      key: 'detalle', label: 'Producto y detalle',
                      render: (row) => (
                        <div className="min-w-[150px] max-w-[360px]">
                          <p className="truncate font-semibold text-[var(--mg-text-primary)]">{row.productName}</p>
                          <p className="mt-0.5 text-[10px] font-semibold tabular-nums text-[var(--mg-text-muted)]">{row.detail}</p>
                          <details className="mt-1 text-[10px]">
                            <summary className="w-fit cursor-pointer font-bold text-[var(--mg-accent-text)]">Ver datos adicionales</summary>
                            <div className="mt-1 space-y-0.5 text-[var(--mg-text-secondary)]">
                              {row.reason ? <p><b>Motivo:</b> {row.reason}</p> : null}
                              <p><b>Responsable:</b> {row.actorName}</p>
                              <p><b>Sede:</b> {row.branchName}</p>
                            </div>
                          </details>
                        </div>
                      ),
                    },
                    {
                      key: 'monto', label: 'Monto', align: 'right', width: 'w-28',
                      render: (row) => (
                        <span className={`whitespace-nowrap font-black tabular-nums ${
                          row.amountDelta > 0
                            ? 'text-[var(--mg-success-text)]'
                            : row.amountDelta < 0
                              ? 'text-[var(--mg-danger)]'
                              : 'text-[var(--mg-text-muted)]'
                        }`}>
                          {row.amountDelta === 0 ? '—' : `${row.amountDelta > 0 ? '+' : '−'}${formatBs(Math.abs(row.amountDelta))}`}
                        </span>
                      ),
                    },
                  ]}
                />
              </SectionCard>
            </div>
          ) : activeTab === 'reporte' ? (
            <div className="flex-1 min-h-0 overflow-y-auto pb-24 lg:pb-6 space-y-4">
              <ReportHeader
                icon={<AppIcon name="carrito" size={21} />}
                title={isCancelledOrderReport ? 'Pedidos Cancelados' : 'Reporte de Ventas'}
                subtitle={isCancelledOrderReport
                  ? 'Importes de pedidos anulados; no se contabilizan como ventas netas.'
                  : 'Historial detallado de ventas vigentes por producto o por ticket.'}
                startDate={reportStartDate}
                endDate={reportEndDate}
                onStartDateChange={setReportStartDate}
                onEndDateChange={setReportEndDate}
                onExport={canExport ? handleExportSales : undefined}
                exportDisabled={cashierRows.length === 0}
                branchSelector={renderSalesReportFilters()}
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  className="inline-flex rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-1 shadow-[var(--mg-shadow-sm)]"
                  role="tablist"
                  aria-label="Vista del reporte de ventas"
                >
                  {[
                    { id: 'producto', label: 'Por producto', icon: 'paquete' },
                    { id: 'ticket', label: 'Por ticket', icon: 'recibo' },
                  ].map((option) => {
                    const active = reportView === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setReportView(option.id)}
                        className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 text-[11px] font-black transition-all ${
                          active
                            ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] shadow-sm'
                            : 'text-[var(--mg-text-secondary)] hover:text-[var(--mg-text-primary)]'
                        }`}
                      >
                        <AppIcon name={option.icon} size={13} />
                        {option.label}
                      </button>
                    );
                  })}
                </div>
                {reportView === 'ticket' ? (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--mg-success-text)]">
                    {reportTickets.length} {reportTickets.length === 1 ? 'ticket' : 'tickets'}
                    <b className="tabular-nums">· {formatBs(reportTicketsTotal)}</b>
                  </span>
                ) : null}
              </div>

              <div className={`grid grid-cols-2 gap-3 ${isCancelledOrderReport || !canSeeCosts ? 'lg:grid-cols-3' : 'lg:grid-cols-4'}`}>
                <MetricCard
                  label={isCancelledOrderReport ? 'Monto cancelado' : 'Ventas netas'}
                  value={formatBs(filteredCashierAmount)}
                  hint={filteredCashierCountHint}
                  icon="caja"
                  tone={isCancelledOrderReport ? 'danger' : 'brand'}
                />
                <MetricCard
                  label={isCancelledOrderReport ? 'Unidades canceladas' : 'Unidades vendidas'}
                  value={filteredCashierUnits}
                  hint={isCancelledOrderReport ? 'En pedidos anulados' : 'En el período'}
                  icon="paquete"
                  tone="action"
                />
                <MetricCard
                  label={isCancelledOrderReport ? 'Promedio cancelado' : 'Ticket promedio'}
                  value={formatBs(filteredCashierSales.length ? filteredCashierAmount / filteredCashierSales.length : 0)}
                  hint={isCancelledOrderReport ? 'Por pedido anulado' : 'Por venta'}
                  icon="recibo"
                  tone="neutral"
                />
                {canSeeCosts && !isCancelledOrderReport ? (
                  <MetricCard
                    label="Ganancia"
                    value={formatBs(filteredCashierProfit)}
                    hint="Ventas menos costo"
                    icon="ranking"
                    tone="success"
                  />
                ) : null}
              </div>

              {reportView === 'ticket' ? renderTicketTable() : renderDetailTable(
                cashierRows,
                isCancelledOrderReport
                  ? 'No se encontraron pedidos cancelados en el rango seleccionado.'
                  : reportCashier === 'Todos'
                    ? 'No se encontraron ventas vigentes en el rango seleccionado.'
                    : `Sin ventas vigentes de ${reportCashier} en este período.`,
                isCancelledOrderReport
                  ? 'Monto cancelado'
                  : reportCashier === 'Todos' ? 'Total del período' : `Total de ${reportCashier}`,
              )}
            </div>
          ) : activeTab === 'auditoria' ? (
            <div className="flex-1 min-h-0 overflow-y-auto pb-24 lg:pb-6 space-y-4">
              <ReportHeader
                icon={<AppIcon name="recibo" size={21} />}
                title="Auditoría de ventas"
                subtitle={`${auditTickets.length} ${auditTickets.length === 1 ? 'ticket' : 'tickets'} · Total ${formatBs(auditTickets.reduce((sum, t) => sum + t.total, 0))}`}
                startDate={reportStartDate}
                endDate={reportEndDate}
                onStartDateChange={setReportStartDate}
                onEndDateChange={setReportEndDate}
              />
              <AuditSalesList
                sales={auditTickets}
                businessName={business?.name || ''}
                showHeader={false}
                onSelectSale={(t) => navigate(`/recibo/${t.raw.id}`, {
                  state: { saleNumber: saleNumberById[t.raw.id] },
                })}
                onChangePayment={handleChangeAuditPayment}
                onReprint={handleReprintTicket}
              />
            </div>
          ) : (
          <>
          <div className="flex shrink-0 gap-2">
            <div className="relative min-w-0 flex-1">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--mg-text-muted)]">
                <AppIcon name="search" size={18} />
              </span>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isRestaurantMode ? 'Buscar plato o producto...' : 'Buscar producto, marca o código...'}
                className="mg-input min-h-[52px] pl-11 text-base"
              />
            </div>
            {!isRestaurantMode && scannerEnabled && (
              <button
                type="button"
                onClick={openScanner}
                title="Escanear código de barras"
                aria-label="Escanear código de barras"
                className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] shadow-[var(--mg-shadow-md)] transition-all hover:bg-[var(--mg-brand-hover)] active:scale-90"
              >
                <AppIcon name="scan" size={23} />
              </button>
            )}
          </div>

          <PillScroller activeKey={filterCategory} ariaLabel="categorías" className="flex gap-2 pb-1">
            {filterCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                aria-pressed={filterCategory === cat}
                onClick={() => setFilterCategory(cat)}
                className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-all ${
                  filterCategory === cat
                    ? 'border-[var(--mg-brand)] bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] shadow-sm'
                    : 'border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-[var(--mg-text-secondary)] hover:border-[var(--mg-border-hover)]'
                }`}
              >
                {cat === 'Todas'
                  ? (isRestaurantMode ? 'Todo el menú' : 'Todas')
                  : cat === RECENT_CATEGORY
                    ? (isRestaurantMode ? 'Más pedidos' : cat)
                    : cat}
              </button>
            ))}
          </PillScroller>

          <div className="flex-1 min-h-0 overflow-y-auto pb-24">
            {filtered.length > 0 ? (
              <div className={`grid grid-cols-1 gap-2 p-1 mg-stagger sm:grid-cols-2 sm:gap-5 md:grid-cols-3 ${
                cartOpen ? 'lg:grid-cols-3' : 'lg:grid-cols-4'
              }`}>
                {filtered.map((product) => {
                  const options = getSellOptions(product);
                  const packOpt = options.find((option) => option.factor > 1);
                  const unitOpt = options.find((option) => option.factor === 1);
                  const hasPack = !!packOpt;
                  const usedBase = productUsedBase(product.id);
                  const maxed = usedBase >= product.stock;
                  const isPortionDish = isPortionMenu(product, options);
                  const portionCount = isPortionDish
                    ? cartItems
                      .filter((item) => item.product.id === product.id)
                      .reduce((sum, item) => sum + item.quantity, 0)
                    : 0;
                  // Stepper de la tarjeta: línea de UNIDAD (rápido); el paquete se elige con tap
                  const unitKey = options[0]?.key;
                  const inCart = (unitKey && cart[unitKey] && typeof cart[unitKey].qty === 'number')
                    ? cart[unitKey].qty
                    : (typeof cart[product.id] === 'number' ? cart[product.id] : 0);
                  const priceLabel = isPortionDish
                    ? formatPortionRange(options)
                    : hasPack && packOpt
                      ? unitOpt
                        ? `${formatBs(unitOpt.price)} · ${formatBs(packOpt.price)}`
                        : `${formatBs(packOpt.price)} / ${packOpt.label}`
                      : formatBs(options[0]?.price ?? product.price);
                  const portionAction = (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPickerProduct(product);
                      }}
                      disabled={maxed}
                      title="Elegir porción"
                      aria-label="Elegir porción"
                      className="relative flex h-11 items-center justify-center rounded-xl bg-[var(--mg-brand)] px-3 text-[11px] font-black text-[var(--mg-brand-contrast)] shadow-sm transition-all hover:bg-[var(--mg-brand-hover)] active:scale-90 disabled:opacity-40"
                    >
                      Elegir
                      {portionCount > 0 && (
                        <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full border border-[var(--mg-brand-border)] bg-[var(--mg-bg-surface)] px-1 text-[10px] font-black text-[var(--mg-brand-text)] shadow-sm">
                          {portionCount}
                        </span>
                      )}
                    </button>
                  );
                  const actionArea = isPortionDish ? portionAction : inCart > 0 ? (
                    <div
                      className="flex items-center gap-1.5 rounded-full bg-[var(--mg-brand)] px-1.5 py-1 shadow-md"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => removeFromCart(product.id)}
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-base font-black text-[var(--mg-brand-contrast)] active:scale-90"
                      >
                        −
                      </button>
                      <span className="w-5 text-center text-sm font-black text-[var(--mg-brand-contrast)]">{inCart}</span>
                      <button
                        type="button"
                        onClick={() => addToCart(product)}
                        disabled={maxed}
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-base font-black text-[var(--mg-brand-contrast)] active:scale-90 disabled:opacity-40"
                      >
                        +
                      </button>
                    </div>
                  ) : (
                    <RowAddButton onAdd={() => handleProductTap(product)} disabled={maxed} />
                  );
                  return (
                    <Fragment key={product.id}>
                      {/* Lista para celular */}
                      <div className="sm:hidden">
                        <ProductListRow
                          product={product}
                          subtitle={isPortionDish ? 'Elegí tu porción' : product.unitLabel || 'Unidad'}
                          priceLabel={priceLabel}
                          meta={<ProductAvailabilityMeta product={product} packageOption={packOpt} showStock={showStock} />}
                          selected={usedBase > 0}
                          disabled={maxed}
                          onSelect={() => handleProductTap(product)}
                          actionArea={actionArea}
                        />
                      </div>
                      {/* Tarjetas para desktop */}
                      <div className="hidden sm:block">
                        <ProductCatalogCard
                          product={product}
                          priceLabel={priceLabel}
                          metaLabel={<ProductAvailabilityMeta product={product} packageOption={packOpt} showStock={showStock} size="md" />}
                          selected={usedBase > 0}
                          disabled={maxed}
                          onSelect={() => handleProductTap(product)}
                          size="large"
                          animateLayout
                          actionArea={
                            isPortionDish || inCart > 0 ? actionArea : (
                              <button
                                type="button"
                                onClick={() => handleProductTap(product)}
                                className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--mg-brand)] text-xl font-black leading-none text-[var(--mg-brand-contrast)] shadow-sm active:scale-90"
                              >
                                +
                              </button>
                            )
                          }
                        />
                      </div>
                    </Fragment>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                icon="paquete"
                title={search
                  ? 'No encontramos ese producto'
                  : filterCategory === RECENT_CATEGORY
                    ? 'Todavía no hay ventas recientes'
                    : 'Sin productos disponibles'}
                description={!search && filterCategory !== RECENT_CATEGORY ? 'Ve a Inventario para agregar tu primer producto.' : 'Prueba con otra búsqueda o cambia de categoría.'}
              />
            )}
          </div>
          </>
          )}
        </div>
      </div>

      {activeTab === 'venta' && (
      <>
      {/* Columna Derecha (Desktop Sidebar): Carrito */}
      {cartOpen && (
        <aside className="relative hidden lg:flex flex-col w-[380px] border-l border-[var(--mg-border)] bg-[var(--mg-bg-surface)] shrink-0 h-full overflow-hidden">
          <button
            type="button"
            onClick={() => setCartOpen(false)}
            title="Contraer carrito"
            aria-label="Contraer carrito"
            className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] shadow-sm transition-colors hover:border-[var(--mg-border-hover)] hover:text-[var(--mg-brand-text)]"
          >
            <AppIcon name="siguiente" size={16} />
          </button>
          {cartItems.length > 0 ? (
            renderCartContent(false)
          ) : (
            <div className="flex flex-1 items-center justify-center p-6">
              <EmptyState
                icon="carrito"
                title="Tu carrito está vacío"
                description={isRestaurantMode ? 'Toca un plato para agregarlo o busca por nombre.' : 'Toca un producto para agregarlo. Puedes escanear su código o buscar por nombre.'}
                className="w-full border-0 bg-transparent px-2 py-0"
              />
            </div>
          )}
        </aside>
      )}

      {/* Botón flotante del carrito (desktop y móvil) */}
      {!showCartModal && (
        <button
          type="button"
          onClick={() => {
            if (window.matchMedia('(min-width: 1024px)').matches) {
              setCartOpen((v) => !v);
            } else {
              setShowCartModal(true);
            }
          }}
          title="Carrito"
          aria-label="Abrir carrito"
          aria-hidden={isDesktopViewport && cartOpen ? true : undefined}
          tabIndex={isDesktopViewport && cartOpen ? -1 : undefined}
          className={`fixed z-40 bottom-24 right-4 lg:bottom-6 lg:right-6 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] shadow-[0_1px_4px_rgba(0,0,0,0.14)] transition-all duration-200 hover:bg-[var(--mg-brand-hover)] hover:scale-105 active:scale-95 ${
            isDesktopViewport && cartOpen ? 'pointer-events-none scale-90 opacity-0' : 'scale-100 opacity-100'
          }`}
        >
          <AppIcon name="carrito" size={24} strokeWidth={2.2} />
          {totalBaseUnits > 0 && (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-[var(--mg-bg-surface)] bg-[var(--mg-accent)] px-1 text-[10px] font-black leading-none text-white shadow-sm">
              {totalBaseUnits > 99 ? '99+' : totalBaseUnits}
            </span>
          )}
        </button>
      )}

      {/* Modal / Drawer del Carrito (Sólo Mobile) */}
      {showCartModal && (
        <div className="lg:hidden fixed inset-0 bg-black/60 z-50 flex items-end justify-center" onClick={() => setShowCartModal(false)}>
          <div
            className="bg-[var(--mg-bg-surface)] rounded-t-3xl w-full max-w-md shadow-2xl flex flex-col mg-slide-up"
            style={{ maxHeight: '85vh' }}
            onClick={(e) => e.stopPropagation()}
          >
            {renderCartContent(true)}
          </div>
        </div>
      )}
      </>
      )}

      {/* MODAL DE EDICIÓN / CANCELACIÓN DE PEDIDO */}
      {editingOrder && (
        <OrderEditModal
          sale={editingOrder}
          saleNumber={saleNumberById[editingOrder.id]}
          items={editingItems}
          products={editProducts}
          loading={editLoading}
          saving={editSaving}
          error={editError}
          initialCancel={editCancelMode}
          onClose={closeOrderEditor}
          onSave={handleSaveOrder}
          onCancelOrder={handleCancelOrder}
        />
      )}

      {/* MODAL DE CONFIRMACIÓN DE ÉXITO */}
      {showSuccessModal && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4 cursor-pointer mg-backdrop-in"
          onClick={closeSuccessModal}
        >
          <div
            className="bg-[var(--mg-bg-surface)] rounded-3xl p-6 w-full max-w-xs text-center shadow-2xl relative cursor-default mg-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Check Icon animado */}
            <div className="flex justify-center mb-4">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)]">
                <svg className="h-9 w-9 text-[var(--mg-success)]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" className="mg-draw-check" />
                </svg>
              </div>
            </div>

            <h3 className="text-lg font-black text-[var(--mg-text-primary)]">
              {showSuccessModal.paymentMethod === 'fiado' ? '¡Fiado registrado!' : '¡Cobro Exitoso!'}
            </h3>
            <p className={`my-2 text-3xl font-black ${showSuccessModal.paymentMethod === 'fiado' ? 'text-[var(--mg-warning-text)]' : 'text-[var(--mg-success-text)]'}`}>
              {formatBs(showSuccessModal.total)}
            </p>

            {/* Datos Detallados */}
            <div className="bg-[var(--mg-bg-elevated)] rounded-2xl p-3 text-left text-xs space-y-1.5 border border-[var(--mg-border)] my-4 text-[var(--mg-text-secondary)]">
              <div className="flex justify-between">
                <span className="text-[var(--mg-text-muted)] font-medium">Cliente:</span>
                <span className="font-bold text-[var(--mg-text-primary)] truncate max-w-[140px]">{showSuccessModal.clientName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--mg-text-muted)] font-medium">NIT/CI:</span>
                <span className="font-semibold">{showSuccessModal.clientNit}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--mg-text-muted)] font-medium">Método de Pago:</span>
                <span className="font-bold text-[var(--mg-text-primary)]">
                  {showSuccessModal.paymentMethod === 'qr' ? 'QR' :
                   showSuccessModal.paymentMethod === 'cash' ? 'Efectivo' :
                   showSuccessModal.paymentMethod === 'fiado' ? 'Fiado (a cuenta)' : 'Mixto'}
                </span>
              </div>
              {showSuccessModal.paymentMethod === 'fiado' && (
                <div className="flex justify-between">
                  <span className="text-[var(--mg-text-muted)] font-medium">Saldo pendiente:</span>
                  <span className="font-black text-[var(--mg-warning-text)]">{formatBs(showSuccessModal.total)}</span>
                </div>
              )}
              {showSuccessModal.paymentMethod === 'cash' && showSuccessModal.montoRecibido !== null && showSuccessModal.montoRecibido !== undefined && (
                <>
                  <div className="flex justify-between">
                    <span className="text-[var(--mg-text-muted)] font-medium">Recibido:</span>
                    <span className="font-semibold text-[var(--mg-text-primary)]">{formatBs(showSuccessModal.montoRecibido)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--mg-text-muted)] font-medium">Cambio:</span>
                    <span className="font-bold text-[var(--mg-success-text)]">{formatBs(showSuccessModal.cambio)}</span>
                  </div>
                </>
              )}
              {showSuccessModal.paymentMethod === 'mixto' && (
                <>
                  <div className="flex justify-between">
                    <span className="text-[var(--mg-text-muted)] font-medium">Monto Efectivo:</span>
                    <span className="font-semibold text-[var(--mg-text-primary)]">{formatBs(showSuccessModal.montoEfectivo)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--mg-text-muted)] font-medium">Monto QR:</span>
                    <span className="font-semibold text-[var(--mg-text-primary)]">{formatBs(showSuccessModal.montoQR)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--mg-text-muted)] font-medium">Cambio:</span>
                    <span className="font-bold text-[var(--mg-success-text)]">{formatBs(showSuccessModal.cambio)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between">
                <span className="text-[var(--mg-text-muted)] font-medium">Productos:</span>
                <span className="font-semibold">{showSuccessModal.itemCount} {showSuccessModal.itemCount === 1 ? 'unidad' : 'unidades'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--mg-text-muted)] font-medium">Hora:</span>
                <span className="font-semibold">{showSuccessModal.time}</span>
              </div>
            </div>

            {/* Botones de Interacción */}
            {printNotice && (
              <p className={`mb-2 text-[11px] font-semibold leading-snug ${
                printNotice.tone === 'success'
                  ? 'text-[var(--mg-success-text)]'
                  : printNotice.tone === 'error'
                    ? 'text-[var(--mg-danger)]'
                    : 'text-[var(--mg-text-muted)]'
              }`}>
                {printNotice.text}
              </p>
            )}
            <div className="space-y-2">
              <button
                type="button"
                onClick={handlePrintSuccessSale}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] py-2.5 text-xs font-bold text-[var(--mg-brand-text)] shadow-sm transition-all hover:bg-[var(--mg-border-hover)] active:scale-95"
              >
                <AppIcon name="recibo" size={14} /> Imprimir recibo
              </button>
              <button
                type="button"
                onClick={closeSuccessModal}
                className="w-full rounded-xl bg-[var(--mg-brand)] py-3 text-xs font-bold text-[var(--mg-brand-contrast)] shadow-md transition-all hover:bg-[var(--mg-brand-hover)] active:scale-95"
              >
                Continuar
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={showClearCartConfirm}
        onClose={() => setShowClearCartConfirm(false)}
        onConfirm={() => {
          setCart({});
          setTypedClientName('');
          setSelectedCustomer(null);
          setIsCustomClient(false);
          setPaymentMethod('cash');
          setCashReceived('');
          setMixedCash('');
          setMixedQr('');
          setClientPhone('');
          setDueDate('');
          setShowCartModal(false);
          clearCartDraft(businessId, user.uid);
          setShowClearCartConfirm(false);
        }}
        title="Vaciar carrito"
        message=""
        confirmText="Vaciar"
        danger
      />

      {showQrConfirmModal && (
        <div 
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 cursor-pointer"
          onClick={() => setShowQrConfirmModal(false)}
        >
          <div 
            className="bg-[var(--mg-bg-surface)] rounded-3xl p-6 w-full max-w-sm text-center shadow-2xl relative cursor-default animate-fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowQrConfirmModal(false)}
              aria-label="Cerrar confirmación de pago"
              className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)] transition-colors hover:text-[var(--mg-text-primary)]"
            >
              <AppIcon name="cerrar" size={15} />
            </button>

            <h3 className="text-lg font-black text-[var(--mg-text-primary)] mb-1">Confirmar Pago QR</h3>
            <p className="text-sm font-semibold text-[var(--mg-text-muted)] mb-4">
              {paymentMethod === 'mixto' ? `Monto QR a cobrar: ${formatBs(Number(mixedQr || 0))}` : `Total: ${formatBs(total)}`}
            </p>

            {paymentMethod === 'mixto' && (
              <div className="bg-[var(--mg-bg-elevated)] rounded-2xl p-3.5 text-left text-xs space-y-1.5 border border-[var(--mg-border)] mb-4 text-[var(--mg-text-secondary)]">
                <div className="flex justify-between">
                  <span className="text-[var(--mg-text-muted)] font-medium">Monto Efectivo:</span>
                  <span className="font-bold text-[var(--mg-text-primary)]">{formatBs(Number(mixedCash || 0))}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--mg-text-muted)] font-medium">Monto QR a cobrar:</span>
                  <span className="font-bold text-[var(--mg-text-primary)]">{formatBs(Number(mixedQr || 0))}</span>
                </div>
                <div className="flex justify-between border-t border-[var(--mg-separator)] pt-1.5 mt-1.5">
                  <span className="text-[var(--mg-text-muted)] font-medium">Cambio (en efectivo):</span>
                  <span className="font-black text-[var(--mg-success-text)]">
                    {formatBs(Math.max(0, (Number(mixedCash || 0) + Number(mixedQr || 0)) - total))}
                  </span>
                </div>
              </div>
            )}

            <div className="bg-[var(--mg-bg-elevated)] p-2 rounded-2xl border border-[var(--mg-border)] inline-block mb-4">
              <img 
                src={settings?.qrData} 
                alt="QR de Cobro" 
                className="w-56 h-56 object-contain bg-white rounded-xl"
              />
            </div>

            <div className="mb-5 flex items-start gap-2 rounded-2xl border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] p-3.5 text-left text-xs font-semibold leading-relaxed text-[var(--mg-gold-text)]">
              <span className="shrink-0"><AppIcon name="reloj" size={15} /></span>
              <span>Verifica que el cliente haya realizado el pago antes de confirmar.</span>
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setShowQrConfirmModal(false)}
                className="flex-1 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] py-3.5 text-xs font-bold text-[var(--mg-text-secondary)] transition-all hover:bg-[var(--mg-bg-section)] active:scale-95"
              >
                Cancelar pago
              </button>
              <button
                type="button"
                onClick={() => handleRegister(true)}
                disabled={registering}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[var(--mg-brand)] py-3.5 text-xs font-bold text-[var(--mg-brand-contrast)] shadow-md transition-all hover:bg-[var(--mg-brand-hover)] active:scale-95"
              >
                {registering ? (
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  'Confirmar pago'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL SELECTOR DE PRESENTACIÓN (unidad / paquete frío-caliente) */}
      {pickerProduct && (
        <PresentationPicker
          product={pickerProduct}
          cartCounts={Object.fromEntries(
            Object.entries(cart)
              .filter(([, l]) => l && typeof l === 'object' && l.productId === pickerProduct.id)
              .map(([k, l]) => [k, l.qty])
          )}
          cartBaseUsed={productUsedBase(pickerProduct.id)}
          onPick={(opt) => addToCart(pickerProduct, opt)}
          onClose={() => setPickerProduct(null)}
          onGoCart={() => { setPickerProduct(null); setShowCartModal(true); }}
          cartTotalItems={totalBaseUnits}
        />
      )}

      {/* MODAL ESCÁNER DE CÓDIGOS */}
      {showScanner && (
        <div
          className="fixed inset-0 z-[90] flex flex-col bg-black"
          style={{ height: '100dvh', paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-black">
            <div className="flex shrink-0 items-center justify-between border-b border-[var(--mg-separator)] p-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]">
                  <AppIcon name="scan" size={17} />
                </span>
                <div>
                  <h3 className="font-black text-[var(--mg-text-primary)]">Búsqueda por escáner</h3>
                  <p className="text-[11px] font-semibold text-[var(--mg-text-muted)]">Apunta al código de barras del producto</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowScanner(false)}
                aria-label="Cerrar escáner"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]"
              >
                <AppIcon name="cerrar" size={15} />
              </button>
            </div>

            <div className="flex flex-1 min-h-0 flex-col overflow-hidden p-4">
              <BarcodeScanner fullScreen onScan={handleBarcodeScan} message={scanMsg}>
                <div className="max-h-[18vh] shrink-0 overflow-y-auto rounded-xl bg-[var(--mg-bg-surface)] p-3">
                  <p className="mb-2 text-sm font-black text-[var(--mg-text-primary)]">Últimos escaneados</p>
                  {recentScans.length === 0 ? (
                    <p className="rounded-xl bg-[var(--mg-bg-elevated)] px-3 py-3 text-center text-xs text-[var(--mg-text-muted)]">
                      Aún no escaneaste nada. Los productos que agregues saldrán aquí.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {recentScans.map(({ id }) => {
                        const p = productsWithStock.find((x) => x.id === id);
                        if (!p) return null;
                        const qty = cartItems
                          .filter((i) => i.product.id === id)
                          .reduce((sum, i) => sum + i.quantity * i.factor, 0);
                        return (
                          <div key={`${id}`} className="flex items-center gap-3 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-2.5">
                            {p.imageData ? (
                              <img src={p.imageData} alt={p.name} className="h-12 w-12 shrink-0 rounded-xl object-cover" />
                            ) : (
                              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--mg-bg-elevated)]">
                                <AppIcon name="paquete" size={20} />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-bold text-[var(--mg-text-primary)]">{p.name}</p>
                              <p className="text-[11px] text-[var(--mg-text-muted)]">{formatBs(p.price)} c/u</p>
                            </div>
                            <span className="shrink-0 rounded-full border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-2.5 py-1 text-xs font-black text-[var(--mg-gold-text)]">
                              x {qty}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </BarcodeScanner>
            </div>

            <div className="flex shrink-0 gap-2 border-t border-[var(--mg-separator)] p-4">
              <button
                type="button"
                onClick={() => setShowScanner(false)}
                className="flex-1 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] py-3 text-sm font-bold text-[var(--mg-text-secondary)] transition-all hover:bg-[var(--mg-bg-section)] active:scale-95"
              >
                Seguir buscando
              </button>
              <button
                type="button"
                onClick={() => { setShowScanner(false); setShowCartModal(true); }}
                disabled={totalBaseUnits === 0}
                className="flex-1 rounded-2xl bg-[var(--mg-brand)] py-3 text-sm font-bold text-[var(--mg-brand-contrast)] shadow-sm transition-all hover:bg-[var(--mg-brand-hover)] active:scale-95 disabled:opacity-50"
              >
                Ver carrito ({totalBaseUnits})
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
