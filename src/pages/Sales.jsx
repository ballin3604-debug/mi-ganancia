import { useState, useEffect, useRef, useMemo, Fragment } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useBusiness } from '../context/BusinessContext';
import { getProducts, subscribeToProducts } from '../services/products';
import { subscribeToPromotions } from '../services/promotions';
import { computeCartPromotions } from '../utils/promotionEngine';
import ProductCatalogCard, { StockLabel } from '../components/ProductCatalogCard';
import ProductAvailabilityMeta from '../components/ProductAvailabilityMeta';
import ProductListRow, { RowAddButton } from '../components/ProductListRow';
import CartItemRow from '../components/CartItemRow';
import CheckoutSuccessModal from '../components/CheckoutSuccessModal';
import NoticeModal from '../components/NoticeModal';
import OrderTicketCard from '../components/OrderTicketCard';

import { AuditSalesList } from '../components/AuditSalesList';
import {
  registerSale, subscribeToSales, subscribeToSaleItems,
  subscribeToSaleChanges, getSaleItems, getSaleNumber, updateSale, cancelSale,
  updateSalePaymentMethod, syncSalesForDateRange,
} from '../services/sales';
import { subscribeCashArqueos } from '../services/cashRegister';
import { buildSaleNumberMap, getLatestCashCloseMsForBranch } from '../utils/saleNumbers';
import { getBusinessMembers } from '../services/cashier';
import { getCustomers, addCustomer } from '../services/customers';
import { addDebt } from '../services/debts';
import { subscribeToCategories } from '../services/categories';
import { printReceipt } from '../components/Receipt';
import { printSaleProforma } from '../components/SaleProformaPrint';
import { getPrintAgentConfig, printSaleTickets } from '../services/printAgent';
import DataTable from '../components/DataTable';
import ReportHeader from '../components/ReportHeader';
import SalesReportSection from '../components/SalesReportSection';
import { toLocalISODate } from '../utils/dateRanges';
import { exportReportToPDF } from '../utils/pdfExport';
import { getCartDraft, saveCartDraft, clearCartDraft } from '../services/cartDraft';
import { clampNumberInput, blockInvalidNumberKeys } from '../utils/numberInput';
import { formatBsFlexible } from '../utils/currency';
import { getBranchStocks, toStockMap } from '../services/branchStock';
import { useBranchStocks } from '../hooks/useBranchStocks';
import BarcodeScanner from '../components/BarcodeScanner';
import PresentationPicker from '../components/PresentationPicker';
import { useBranches } from '../context/BranchContext';
import { getSellOptions, defaultSellOption, presShortLabel, getAvailablePackages } from '../utils/presentations';
import { readCategoryFilter, saveCategoryFilter } from '../utils/categoryPreference';
import { MESA_AREA_OPTIONS, ORDER_SERVICE_OPTIONS, formatOrderServiceLabel, isOrderServiceLabel, parseOrderService } from '../utils/orderService';
import { AppIcon, getCategoryIconName } from '../components/icons';
import EmptyState from '../components/ui/EmptyState';
import OrderEditModal from '../components/OrderEditModal';
import { isSaleOwnedByActor } from '../utils/saleWindow';
import { OrderChangeBadge, getOrderChangeMeta } from '../components/OrderChangeBadge';
import { ConfirmModal } from '../components/settings/ConfirmModal';
import PaymentChangeModal from '../components/PaymentChangeModal';
import { canModifySaleByRole } from '../utils/saleWindow';
import { canAccessSalesReport } from '../utils/salesReportAccess';
import {
  SALES_CATALOG_VIEWS,
  SALES_CATALOG_LAYOUTS,
  SALES_CATALOG_SORTS,
  getSalesCatalogViewFromSettings,
  getSalesCatalogLayoutFromSettings,
  getSalesCatalogSortFromSettings,
  saveSalesCatalogSortLocal,
  sortSalesCatalogProducts,
  groupProductsByCategoryRows,
} from '../utils/salesCatalogView';
import CategoryCarouselRow from '../components/sales/CategoryCarouselRow';
import { isLicorSector } from '../config/sectorConfig';
import CustomerFormModal from '../components/customers/CustomerFormModal';
import {
  ChristmasEmptyCartSanta,
  ChristmasHollyBell,
  ChristmasSantaHat,
  ChristmasSnowCap,
} from '../components/christmas/ChristmasDecorations';
import {
  computeNextProformaNumber,
  doesSaleMatchCustomer,
  getBirthdayStatus,
  summarizeSalePackages,
} from '../utils/customerSales';

function formatBs(amount, flexible = false) {
  if (flexible) return formatBsFlexible(amount);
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
  return min === max ? formatBs(min) : `${formatBs(min)} â€“ ${formatBs(max)}`;
}

const REPORT_FILTERS_PREFIX = 'mg-sales-report-filters';
const REPORT_SORT_KEYS = new Set([
  'fecha', 'hora', 'numeroVenta', 'producto', 'consumo', 'categoria', 'cantidad',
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

const CUSTOM_CLIENT_VALUE = '__custom__';
const RECENT_CATEGORY = 'Recientes';

export default function Sales() {
  const { businessId, user, sellerName, role, hasPermission, isLocalCashier } = useAuth();
  const isOwner = role !== 'cashier';
  const canSeeCosts = isOwner || hasPermission('ver_costos');
  const canExport = hasPermission('exportar');
  const { business, settings, sectorConfig, tipoNegocio } = useBusiness();
  // Restaurante: tickets sin cliente ni cÃ³digo de barras.
  const isRestaurantMode = !!sectorConfig?.features?.dishes;
  const showStock = sectorConfig?.features?.stock !== false;
  const scannerEnabled = sectorConfig?.features?.scanner !== false;
  const salesCatalogView = getSalesCatalogViewFromSettings(settings, sectorConfig);
  const isCompactCatalog = salesCatalogView === SALES_CATALOG_VIEWS.COMPACT;
  const salesCatalogLayout = getSalesCatalogLayoutFromSettings(settings, sectorConfig, businessId);
  const isCategoryCarousel = salesCatalogLayout === SALES_CATALOG_LAYOUTS.CAROUSEL;
  const settingsCatalogSort = getSalesCatalogSortFromSettings(settings, sectorConfig, businessId);
  const [catalogSort, setCatalogSort] = useState(settingsCatalogSort);
  useEffect(() => {
    setCatalogSort(settingsCatalogSort);
  }, [settingsCatalogSort]);
  const isWholesaleSector = !!sectorConfig?.features?.wholesale;
  const isLicorBusiness = isLicorSector(tipoNegocio);
  const hasReceivables = !!sectorConfig?.features?.receivables;
  const receiptDefaults = {
    defaultFormat: sectorConfig?.defaultReceiptFormat,
    formatCategory: tipoNegocio,
    restaurantMode: isRestaurantMode,
  };
  const { branches, activeBranchId, activeBranch, selectBranch } = useBranches();
  // Un almacÃ©n custodia y distribuye: no vende al pÃºblico en ningÃºn caso.
  const sellingBlocked = activeBranch?.type === 'almacen';
  const [searchParams] = useSearchParams();
  const savedReportFilters = useMemo(
    () => readSavedReportFilters(businessId, user?.uid),
    [businessId, user?.uid]
  );
  const requestedTab = searchParams.get('tab') === 'reporte' ? 'reporte'
    : searchParams.get('tab') === 'cajeros' ? 'reporte'
    : searchParams.get('tab') === 'bitacora' ? 'reporte'
    : searchParams.get('tab') === 'auditoria' ? 'auditoria'
    : searchParams.get('tab') === 'pedidos' ? 'pedidos' : 'venta';
  const reportAllowed = canAccessSalesReport({ isRestaurantMode, isOwner });
  const activeTab = (requestedTab === 'pedidos' && !isRestaurantMode) ? 'venta'
    : (requestedTab === 'reporte' && !reportAllowed) ? 'venta'
    : requestedTab;
  const [salesList, setSalesList] = useState([]);
  const [cashArqueos, setCashArqueos] = useState([]);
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
  // Si se llega acÃ¡ desde otro reporte (p.ej. "Total Vendido" en Ganancias
  // Diarias) con ?start=&end=, se respeta ese rango en vez del default de
  // mes-a-la-fecha â€” asÃ­ el usuario no tiene que volver a fijarse si las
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
  const [promotions, setPromotions] = useState([]);
  const [cart, setCart] = useState({});
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [registering, setRegistering] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(null);
  const [printNotice, setPrintNotice] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('');
  const [orderServiceMode, setOrderServiceMode] = useState('');
  const [tableArea, setTableArea] = useState('');
  const [customers, setCustomers] = useState([]);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [typedClientName, setTypedClientName] = useState('');
  const [typedClientNit, setTypedClientNit] = useState('');
  const [isCustomClient, setIsCustomClient] = useState(false);
  const [cashReceived, setCashReceived] = useState('');
  const [mixedCash, setMixedCash] = useState('');
  const [mixedQr, setMixedQr] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [saleDocType, setSaleDocType] = useState(() => (isWholesaleSector ? 'proforma' : 'ticket'));
  const [proformaNotes, setProformaNotes] = useState('');
  const [kitchenNote, setKitchenNote] = useState('');
  const [showQuickCustomerModal, setShowQuickCustomerModal] = useState(false);
  const [showCartModal, setShowCartModal] = useState(false);
  const [showQrConfirmModal, setShowQrConfirmModal] = useState(false);
  const [showClearCartConfirm, setShowClearCartConfirm] = useState(false);
  const [noticeModal, setNoticeModal] = useState(null);
  const [paymentChangeSale, setPaymentChangeSale] = useState(null);
  const [savingPaymentChange, setSavingPaymentChange] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [paymentRequiredHint, setPaymentRequiredHint] = useState(false);
  const [serviceModeRequiredHint, setServiceModeRequiredHint] = useState(false);
  const [tableAreaRequiredHint, setTableAreaRequiredHint] = useState(false);
  const [cartOpen, setCartOpen] = useState(true);
  // En escritorio el panel del carrito vive a la derecha; en mÃ³vil se abre
  // como modal. El botÃ³n flotante solo se oculta en escritorio con el panel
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
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const categoryDropdownRef = useRef(null);
  useEffect(() => {
    saveCategoryFilter('sales', businessId, user?.uid, filterCategory);
  }, [businessId, user?.uid, filterCategory]);
  useEffect(() => {
    if (!categoryDropdownOpen) return undefined;
    const handleClick = (event) => {
      if (categoryDropdownRef.current && !categoryDropdownRef.current.contains(event.target)) {
        setCategoryDropdownOpen(false);
      }
    };
    const handleKey = (event) => {
      if (event.key === 'Escape') setCategoryDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [categoryDropdownOpen]);
  // Si la categorÃ­a guardada ya no existe (renombrada o eliminada),
  // se vuelve a "Todas" en cuanto termina de cargar el catÃ¡logo.
  useEffect(() => {
    if (filterCategory === 'Todas' || filterCategory === RECENT_CATEGORY) return;
    if (filterCategory === 'Platos') { setFilterCategory('Todas'); return; }
    if (!categories.length) return;
    const isDishSubcategory = products.some((p) => p.isDish && p.subcategory === filterCategory);
    if (!categories.includes(filterCategory) && !isDishSubcategory) setFilterCategory('Todas');
  }, [categories, filterCategory, products]);
  // â”€â”€ EscÃ¡ner de cÃ³digos de barras â”€â”€
  const [showScanner, setShowScanner] = useState(false);
  const [scanMsg, setScanMsg] = useState(null); // { ok, text }
  const [recentScans, setRecentScans] = useState([]); // [{ id, at }]
  // â”€â”€ Picker de presentaciÃ³n (unidad / paquete frÃ­o-caliente) â”€â”€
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
    cart, paymentMethod, orderServiceMode, tableArea, selectedCustomer, typedClientName, typedClientNit, isCustomClient,
    cashReceived, mixedCash, mixedQr, clientPhone, dueDate, kitchenNote,
  };

  function buildDraftPayload(s) {
    return {
      cart: s.cart,
      paymentMethod: s.paymentMethod,
      orderServiceMode: s.orderServiceMode,
      tableArea: s.tableArea,
      selectedCustomerId: s.selectedCustomer?.id || null,
      typedClientName: s.typedClientName,
      typedClientNit: s.typedClientNit,
      isCustomClient: s.isCustomClient,
      cashReceived: s.cashReceived,
      mixedCash: s.mixedCash,
      mixedQr: s.mixedQr,
      clientPhone: s.clientPhone,
      dueDate: s.dueDate,
      kitchenNote: s.kitchenNote || '',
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

        const urlClientId = searchParams.get('cliente');
        const urlDoc = searchParams.get('doc');
        const linkedCustomer = urlClientId ? clis.find((c) => c.id === urlClientId) : null;

        const draft = await getCartDraft(businessId, user.uid);
        if (draft) {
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
            const freshOpts = getSellOptions(prod);
            const freshMatch = line.presentationId
              ? freshOpts.find((o) => o.presentationId === line.presentationId)
              : freshOpts.find((o) => o.presId === (line.presId || 'unit') && o.variant === (line.variant || 'unico'));
            const selected = freshMatch || freshOpts[0];
            if (!selected) return;
            pushLine(selected.key, prod, selected.presId, selected.variant, line.qty, selected.price, selected.factor, presShortLabel(prod, selected.presId, selected.variant, selected.presentationId), selected.presentationId);
          });

          setCart(restoredCart);
          setPaymentMethod(draft.paymentMethod || '');
          setOrderServiceMode(draft.orderServiceMode || '');
          setTableArea(draft.tableArea || '');
          setTypedClientName(draft.typedClientName || '');
          setTypedClientNit(draft.typedClientNit || '');
          setIsCustomClient(!!draft.isCustomClient);
          if (draft.selectedCustomerId) {
            setSelectedCustomer(clis.find((c) => c.id === draft.selectedCustomerId) || null);
          }
          setCashReceived(draft.cashReceived || '');
          setMixedCash(draft.mixedCash || '');
          setMixedQr(draft.mixedQr || '');
          setClientPhone(draft.clientPhone || '');
          setDueDate(draft.dueDate || '');
          setKitchenNote(draft.kitchenNote || '');
        }

        if (linkedCustomer) {
          setSelectedCustomer(linkedCustomer);
          setIsCustomClient(false);
          setTypedClientName(linkedCustomer.name || '');
          setTypedClientNit(linkedCustomer.nit || '');
          setClientPhone(linkedCustomer.phone || '');
          if (!isRestaurantMode) {
            if (urlDoc === 'proforma' || isWholesaleSector || linkedCustomer.client_type === 'mayorista') {
              setSaleDocType('proforma');
            } else if (urlDoc === 'ticket') {
              setSaleDocType('ticket');
            }
          }
        } else if (!isRestaurantMode && urlDoc === 'proforma') {
          setSaleDocType('proforma');
        }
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
  }, [businessId, user?.uid, cart, paymentMethod, orderServiceMode, tableArea, selectedCustomer, typedClientName, typedClientNit, isCustomClient, cashReceived, mixedCash, mixedQr, clientPhone, dueDate, kitchenNote]);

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
    if (activeTab !== 'pedidos' && activeTab !== 'auditoria' && !editingOrder && !paymentChangeSale) {
      return undefined;
    }
    setNowTick(Date.now());
    const timer = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, [activeTab, editingOrder, paymentChangeSale]);

  useEffect(() => {
    if (!businessId) return undefined;
    const unsub = subscribeToSales(businessId, setSalesList);
    const unsubArqueos = typeof subscribeCashArqueos === 'function'
      ? subscribeCashArqueos(businessId, (rows) => setCashArqueos(Array.isArray(rows) ? rows : []))
      : () => {};
    return () => {
      unsub?.();
      unsubArqueos?.();
    };
  }, [businessId]);

  // Los reportes de fechas pasadas no pueden depender solo de la cachÃ© local:
  // una venta hecha en otro dispositivo (o antes de reinstalar la app) nunca
  // se descargaba y el reporte aparecÃ­a vacÃ­o aunque la venta sÃ­ existiera en
  // el servidor. Al abrir el reporte se sincroniza el rango elegido.
  useEffect(() => {
    if (activeTab !== 'reporte' || !businessId) return undefined;
    if (!isValidISODate(reportStartDate) || !isValidISODate(reportEndDate)) return undefined;
    if (reportStartDate > reportEndDate) return undefined;
    const timer = window.setTimeout(() => {
      syncSalesForDateRange(businessId, reportStartDate, reportEndDate)
        .catch((err) => console.error('Error al sincronizar ventas del reporte:', err));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [activeTab, businessId, reportStartDate, reportEndDate]);

  // Promociones vigentes: se recargan solas cuando el dueÃ±o las edita en
  // otro dispositivo (o al volver la conexiÃ³n) sin refrescar la caja.
  useEffect(() => {
    if (!businessId) return undefined;
    const unsub = subscribeToPromotions(businessId, setPromotions);
    return unsub;
  }, [businessId]);

  // Precios vivos: si el inventario cambia (editar precio, presentaciÃ³n o
  // eliminar producto) mientras hay una venta armÃ¡ndose, el carrito refleja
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

  // Miembros (para saber quÃ© cajeros pertenecen a cada sede)
  const [teamMembers, setTeamMembers] = useState([]);
  useEffect(() => {
    if (!businessId || !isOwner) return;
    getBusinessMembers(businessId).then(setTeamMembers).catch(() => setTeamMembers([]));
  }, [businessId, isOwner]);

  // Memoizado: salesList/saleItemsList pueden tener miles de registros
  // histÃ³ricos, y sin memoizar este bloque se re-ordenaba/re-agrupaba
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

  const mainBranchId = branches.find((b) => b.isMain)?.id || branches[0]?.id || null;

  const saleNumberById = useMemo(
    () => buildSaleNumberMap(salesList, cashArqueos, { mainBranchId }),
    [salesList, cashArqueos, mainBranchId]
  );

  const itemsBySaleId = useMemo(() => {
    const map = {};
    saleItemsList.forEach((item) => {
      if (!map[item.saleId]) map[item.saleId] = [];
      map[item.saleId].push(item);
    });
    return map;
  }, [saleItemsList]);

  const [reportBranch, setReportBranch] = useState(() => savedReportFilters.branch || 'all');
  const saleBranchId = (s) => s.branchId || s.branch_id || mainBranchId;
  const scopedSalesReport = useMemo(() => {
    const own = !isOwner
      ? filteredSalesReport.filter((s) => isSaleOwnedByActor(s, { userId: user?.uid, sellerName, isLocalCashier }))
      : filteredSalesReport;
    const inBranch = reportBranch === 'all'
      ? own
      : own.filter((s) => saleBranchId(s) === reportBranch);
    // Con sede filtrada: solo cajeros asignados a esa sede. Sin createdBy
    // (ventas viejas) o miembro sin restricciÃ³n: se conservan.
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
  }, [filteredSalesReport, reportBranch, mainBranchId, isOwner, user?.uid, sellerName, isLocalCashier, teamMembers]);

  const cancelledOrderIds = useMemo(() => new Set(orderChanges
    .filter((change) => change.eventType === 'sale_cancelled')
    .map((change) => change.saleId || change.sale_id)), [orderChanges]);
  const editedOrderIds = useMemo(() => new Set(orderChanges
    .filter((change) => ['item_added', 'item_removed', 'qty_increased', 'qty_decreased', 'service_changed'].includes(change.eventType))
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
    const todayStartMs = start.getTime();
    return salesList
      .filter((s) => {
        if (!isOwner && !isSaleOwnedByActor(s, { userId: user?.uid, sellerName, isLocalCashier })) return false;
        const d = s.createdAt?.toDate ? s.createdAt.toDate() : new Date(s.createdAt);
        const saleMs = d.getTime();
        if (Number.isNaN(saleMs)) return false;
        const branchCloseMs = getLatestCashCloseMsForBranch(cashArqueos, s.branchId || s.branch_id, mainBranchId);
        if (branchCloseMs !== null && branchCloseMs >= todayStartMs) {
          return saleMs > branchCloseMs;
        }
        return saleMs >= todayStartMs;
      })
      .sort((a, b) => {
        const da = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt);
        const db = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt);
        return db - da;
      });
  }, [salesList, cashArqueos, mainBranchId, isOwner, user?.uid, sellerName, isLocalCashier]);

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
  // se estÃ¡n viendo todas para no confundir con la sede operativa.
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
      if (!isOwner && !isSaleOwnedByActor(sale, { userId: user?.uid, sellerName, isLocalCashier })) return false;
      if (reportBranch !== 'all') {
        const branch = change.branchId || sale?.branchId || sale?.branch_id || mainBranchId;
        if (branch !== reportBranch) return false;
      }
      return true;
    });
  }, [orderChanges, reportStart, reportEnd, reportBranch, salesById, mainBranchId, isOwner, user?.uid, sellerName, isLocalCashier]);

  const ordersInReportRange = useMemo(() => {
    const inRange = salesList.filter((sale) => {
      const date = sale.createdAt?.toDate ? sale.createdAt.toDate() : new Date(sale.createdAt || sale.created_at);
      if (!(date >= reportStart && date <= reportEnd)) return false;
      if (!isOwner && !isSaleOwnedByActor(sale, { userId: user?.uid, sellerName, isLocalCashier })) return false;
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
  }, [salesList, reportStart, reportEnd, reportBranch, isOwner, user?.uid, sellerName, isLocalCashier, teamMembers, mainBranchId]);

  const bitacoraOrderStats = useMemo(() => {
    const cancelledIds = new Set(orderChanges
      .filter((change) => change.eventType === 'sale_cancelled')
      .map((change) => change.saleId));
    const editedIds = new Set(orderChanges
      .filter((change) => ['item_added', 'item_removed', 'qty_increased', 'qty_decreased', 'service_changed'].includes(change.eventType))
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
    if (user?.uid) map[user.uid] = user.displayName || user.email || sellerName || 'TÃº';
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
    let detail = 'â€”';
    if (change.eventType === 'sale_cancelled') {
      detail = sale?.stockReturned === false
        ? 'Se anulÃ³ el pedido completo Â· stock no devuelto'
        : 'Se anulÃ³ el pedido completo Â· productos devueltos al stock';
    }
    else if (change.eventType === 'item_added') detail = `Se agregÃ³ ${after ?? 1}`;
    else if (change.eventType === 'item_removed') detail = `Se retirÃ³ ${before ?? 1}`;
    else if (change.eventType === 'qty_increased' || change.eventType === 'qty_decreased') {
      detail = `${before ?? 0} â†’ ${after ?? 0}`;
    }
    else if (change.eventType === 'service_changed') {
      detail = `Ahora: ${change.productName || 'sin definir'}`;
    }
    return {
      rowKey: change.id,
      createdAt: change.createdAt,
      saleNumber: number ? `#${String(number).padStart(4, '0')}` : 'â€”',
      saleId: change.saleId,
      eventType: change.eventType,
      eventLabel: meta.label,
      productName: change.productName || (change.eventType === 'sale_cancelled' ? 'Pedido completo' : 'â€”'),
      detail,
      amountDelta: Number(change.amountDelta || 0),
      reason: change.reason || '',
      actorName: sale?.sellerName || sale?.seller_name || memberNameById[change.createdBy] || 'â€”',
      branchName: branchNameById[change.branchId || sale?.branchId || sale?.branch_id || mainBranchId] || 'â€”',
    };
  }), [bitacoraChanges, salesById, saleNumberById, memberNameById, branchNameById, mainBranchId]);

  const changeActorsInRange = useMemo(() => {
    const set = new Set();
    bitacoraRows.forEach((row) => {
      if (row.actorName && row.actorName !== 'â€”') set.add(row.actorName);
    });
    return [...set].sort((a, b) => a.localeCompare(b, 'es'));
  }, [bitacoraRows]);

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
        productName: presLabel ? `${item.productName} Â· ${presLabel}` : item.productName,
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
        consumo: s.clientName || s.client_name || '',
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
  const [reportServiceFilter, setReportServiceFilter] = useState(() => (
    isRestaurantMode && ['mesa', 'sala_comedor', 'patio_bar', 'para_llevar'].includes(savedReportFilters.serviceFilter)
      ? savedReportFilters.serviceFilter
      : 'Todos'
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
  const [reportView, setReportView] = useState(() => {
    const urlTab = searchParams.get('tab');
    const urlVista = searchParams.get('vista');
    if (isRestaurantMode && (urlTab === 'bitacora' || urlVista === 'cambios')) return 'cambios';
    if (urlVista === 'ticket') return 'ticket';
    if (urlVista === 'producto') return 'producto';
    if (isRestaurantMode && savedReportFilters.view === 'cambios') return 'cambios';
    return savedReportFilters.view === 'ticket' ? 'ticket' : 'producto';
  });
  const [reportTicketSort, setReportTicketSort] = useState(() => {
    const saved = savedReportFilters.ticketSort;
    if (saved && REPORT_TICKET_SORT_KEYS.has(saved.key) && (saved.dir === 'asc' || saved.dir === 'desc')) {
      return { key: saved.key, dir: saved.dir };
    }
    return { key: 'fecha', dir: 'desc' };
  });

  useEffect(() => {
    const urlTab = searchParams.get('tab');
    const urlVista = searchParams.get('vista');
    const urlStart = searchParams.get('start');
    const urlEnd = searchParams.get('end');
    const urlPedido = searchParams.get('pedido');
    if (isValidISODate(urlStart)) setReportStartDate(urlStart);
    if (isValidISODate(urlEnd)) setReportEndDate(urlEnd);
    if (isRestaurantMode && (urlTab === 'bitacora' || urlVista === 'cambios')) {
      setReportView('cambios');
      return;
    }
    if (['all', 'regular', 'edited', 'cancelled'].includes(urlPedido)) {
      setReportOrderFilter(urlPedido);
      setReportView((prev) => (prev === 'cambios' ? 'ticket' : prev));
    }
  }, [searchParams, isRestaurantMode]);

  useEffect(() => {
    if (!isRestaurantMode && reportView === 'cambios') {
      setReportView('producto');
    }
  }, [isRestaurantMode, reportView]);

  const filteredBitacoraRows = useMemo(() => {
    const query = reportProductSearch.trim().toLowerCase();
    return bitacoraRows.filter((row) => {
      if (isOwner && reportCashier !== 'Todos' && row.actorName !== reportCashier) return false;
      if (!query) return true;
      return [
        row.productName,
        row.saleNumber,
        row.eventLabel,
        row.detail,
        row.reason,
        row.actorName,
      ].some((value) => String(value || '').toLowerCase().includes(query));
    });
  }, [bitacoraRows, isOwner, reportCashier, reportProductSearch]);

  const filteredBitacoraStats = useMemo(() => ({
    cancelled: filteredBitacoraRows.filter((row) => row.eventType === 'sale_cancelled').length,
    added: filteredBitacoraRows.filter((row) => row.eventType === 'item_added').length,
    removed: filteredBitacoraRows.filter((row) => row.eventType === 'item_removed').length,
    adjusted: filteredBitacoraRows.filter((row) => row.eventType === 'qty_increased' || row.eventType === 'qty_decreased').length,
    net: filteredBitacoraRows.reduce((sum, row) => sum + Number(row.amountDelta || 0), 0),
  }), [filteredBitacoraRows]);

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
        serviceFilter: isRestaurantMode ? reportServiceFilter : 'Todos',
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
    reportCashier, reportPaymentFilter, reportCategoryFilter, reportServiceFilter, reportProductSearch, reportSort,
    reportView, reportTicketSort,
  ]);

  useEffect(() => {
    if (reportBranch === 'all' || branches.length === 0) return;
    if (!branches.some((branch) => branch.id === reportBranch)) setReportBranch('all');
  }, [branches, reportBranch]);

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

  const matchesServiceFilter = (clientValue) => {
    if (!isRestaurantMode || reportServiceFilter === 'Todos') return true;
    const parsed = parseOrderService(clientValue);
    if (!parsed) return false;
    if (reportServiceFilter === 'mesa') return parsed.mode === 'mesa';
    if (reportServiceFilter === 'sala_comedor') return parsed.area === 'sala_comedor';
    if (reportServiceFilter === 'patio_bar') return parsed.area === 'patio_bar';
    if (reportServiceFilter === 'para_llevar') return parsed.mode === 'para_llevar';
    return true;
  };

  const isCancelledOrderReport = reportOrderFilter === 'cancelled';
  const reportProductQuery = reportProductSearch.trim().toLowerCase();
  const cashierRows = useMemo(() => (
    salesReportRows.filter((row) => {
      if (reportCashier !== 'Todos' && (row.sellerName || 'Sin nombre') !== reportCashier) return false;
      if (reportPaymentFilter !== 'Todos' && row.paymentMethod !== reportPaymentFilter) return false;
      if (reportCategoryFilter !== 'Todas' && (row.category || 'Otros') !== reportCategoryFilter) return false;
      if (!matchesServiceFilter(row.consumo)) return false;
      if (reportProductQuery && !String(row.productName || '').toLowerCase().includes(reportProductQuery)) return false;
      return true;
    })
  ), [salesReportRows, reportCashier, reportPaymentFilter, reportCategoryFilter, reportServiceFilter, isRestaurantMode, reportProductQuery]);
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
    if (!matchesServiceFilter(sale.clientName || sale.client_name)) return false;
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
    orderFilteredSalesReport, reportCashier, reportPaymentFilter, reportCategoryFilter, reportServiceFilter, isRestaurantMode, reportProductQuery,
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

  // AuditorÃ­a: tickets por perÃ­odo (el cajero solo ve los suyos).
  const auditTickets = useMemo(() => {
    const list = (!isOwner
      ? salesList.filter((s) => isSaleOwnedByActor(s, { userId: user?.uid, sellerName, isLocalCashier }))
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
      const day = valid ? d.getDate() : 'â€”';
      const month = valid ? d.toLocaleDateString('es-BO', { month: 'short' }).replace('.', '') : '';
      const year = valid ? d.getFullYear() : '';
      const time = valid ? d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' }) : '';
      const num = saleNumberById[s.id] || 0;
      return {
        id: s.id,
        raw: s,
        number: `#${String(num).padStart(4, '0')}`,
        seller: s.seller_name || 'Sin nombre',
        dateLabel: `${day} ${month} ${year} Â· ${time}`.trim(),
        total: Number(s.total || 0),
        sync_status: s.sync_status || 'confirmed',
        paymentMethod: s.paymentMethod || 'cash',
      };
    });
  }, [salesList, saleNumberById, isOwner, user?.uid, sellerName, isLocalCashier, reportStart, reportEnd]);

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

  function serviceBadge(value, emptyFallback = 'â€”') {
    const parsed = parseOrderService(value);
    if (!parsed) {
      return <span className="text-[var(--mg-text-faint)]">{emptyFallback}</span>;
    }
    const isTakeaway = parsed.mode === 'para_llevar';
    return (
      <div className="inline-flex flex-col items-center gap-0.5">
        <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${
          isTakeaway
            ? 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]'
            : 'border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]'
        }`}>
          <AppIcon name={isTakeaway ? 'paquete' : 'restaurante'} size={12} />
          {parsed.serviceLabel}
        </span>
        {parsed.customerName && (
          <span className="max-w-[140px] truncate text-[10px] font-semibold text-[var(--mg-text-secondary)]">
            {parsed.customerName}
          </span>
        )}
      </div>
    );
  }

  // Tabla de detalle del reporte de ventas.
  const rowDate = (r) => (r.createdAt?.toDate ? r.createdAt.toDate() : new Date(r.createdAt));
  const detailColumns = [
    {
      key: 'fecha', label: 'Fecha', align: 'center', width: 'w-28', sortable: true, defaultSortDir: 'desc',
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
        if (!(d instanceof Date) || Number.isNaN(d.getTime())) return <span className="text-[var(--mg-text-faint)]">â€”</span>;
        return <span className="font-mono text-xs whitespace-nowrap">{d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}</span>;
      },
    },
    {
      key: 'numeroVenta', label: 'NÂ° Venta', align: 'center', width: 'w-24', sortable: true,
      sortValue: (r) => Number(r.saleNumber || 0),
      render: (r) => <span className="font-mono text-xs font-bold whitespace-nowrap">{`#${String(r.saleNumber).padStart(4, '0')}`}</span>,
    },
    {
      key: 'producto', label: 'Producto', align: 'left', sortable: true,
      sortValue: (r) => String(r.productName || '').toLowerCase(),
      render: (r) => <span className="block max-w-[190px] font-semibold leading-snug">{r.productName}</span>,
    },
    {
      key: 'consumo', label: 'Consumo', align: 'center', width: 'w-28', sortable: true,
      sortValue: (r) => (isOrderServiceLabel(r.consumo) ? String(r.consumo).toLowerCase() : 'zzz'),
      render: (r) => serviceBadge(r.consumo),
    },
    {
      key: 'categoria', label: 'CategorÃ­a', align: 'left', width: 'w-32', sortable: true,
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
      key: 'metodoPago', label: 'MÃ©todo de pago', align: 'center', width: 'w-36', sortable: true,
      sortValue: (r) => (METHOD_META[r.paymentMethod] || METHOD_META.cash).label,
      render: (r) => methodBadge(r.paymentMethod),
    },
    {
      key: 'vendedor', label: 'Vendedor', align: 'left', width: 'w-32', sortable: true,
      sortValue: (r) => String(r.sellerName || '').toLowerCase(),
      render: (r) => r.sellerName || <span className="text-[var(--mg-text-faint)]">â€”</span>,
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
      key: 'fecha', label: 'Fecha', align: 'left', width: 'w-24', sortable: true, defaultSortDir: 'desc',
      sortValue: (r) => { const d = rowDate(r); return d instanceof Date && !Number.isNaN(d.getTime()) ? d.getTime() : 0; },
      render: (r) => {
        const d = rowDate(r);
        return <span className="font-mono text-xs whitespace-nowrap">{d.toLocaleDateString('es-BO')}</span>;
      },
    },
    {
      key: 'hora', label: 'Hora', align: 'left', width: 'w-20', sortable: true,
      sortValue: (r) => { const d = rowDate(r); return d instanceof Date && !Number.isNaN(d.getTime()) ? d.getTime() : 0; },
      render: (r) => {
        const d = rowDate(r);
        if (!(d instanceof Date) || Number.isNaN(d.getTime())) return <span className="text-[var(--mg-text-faint)]">â€”</span>;
        return <span className="font-mono text-xs whitespace-nowrap">{d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}</span>;
      },
    },
    {
      key: 'numeroVenta', label: 'Ticket', align: 'left', width: 'w-24', sortable: true,
      sortValue: (r) => Number(r.saleNumber || 0),
      render: (r) => <span className="font-mono text-xs font-bold whitespace-nowrap">{`#${String(r.saleNumber).padStart(4, '0')}`}</span>,
    },
    {
      key: 'cliente', label: isRestaurantMode ? 'Consumo' : 'Cliente', align: isRestaurantMode ? 'center' : 'left', sortable: true,
      sortValue: (r) => String(r.clientName || '').toLowerCase(),
      render: (r) => (isRestaurantMode
        ? serviceBadge(r.clientName)
        : <span className="block max-w-[180px] truncate">{r.clientName}</span>),
    },
    {
      key: 'vendedor', label: 'Vendedor', align: 'left', width: 'w-32', sortable: true,
      sortValue: (r) => String(r.sellerName || '').toLowerCase(),
      render: (r) => r.sellerName || <span className="text-[var(--mg-text-faint)]">â€”</span>,
    },
    {
      key: 'metodoPago', label: 'MÃ©todo de pago', align: 'center', width: 'w-36', sortable: true,
      sortValue: (r) => (METHOD_META[r.paymentMethod] || METHOD_META.cash).label,
      render: (r) => methodBadge(r.paymentMethod),
    },
    {
      key: 'items', label: 'Ãtems', align: 'center', width: 'w-24', sortable: true,
      sortValue: (r) => Number(r.units || 0),
      render: (r) => (
        <div className="whitespace-nowrap">
          <span className="font-bold tabular-nums">{r.itemCount} {r.itemCount === 1 ? 'Ã­tem' : 'Ã­tems'}</span>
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
    const baseColumns = detailColumns.filter((c) => {
      if (!isRestaurantMode && c.key === 'consumo') return false;
      if (!showCosts && (c.key === 'pCompra' || c.key === 'ganancia')) return false;
      return true;
    });
    const visibleColumns = baseColumns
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
        variant="clean"
        defaultPageSize={25}
        storageKey="mg-reporte-ventas-items-columns-v2" businessId={businessId}
        getRowKey={(r) => r.rowKey}
        emptyMessage={emptyMessage}
        rows={rows}
        footer={visibleFooter}
        columns={visibleColumns}
        sort={reportSort}
        onSortChange={setReportSort}
        renderMobileCard={(r) => {
          const d = rowDate(r);
          return (
            <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-3.5 shadow-[var(--mg-shadow-sm)]">
              <div className="flex items-start justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-[var(--mg-bg-elevated)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--mg-text-secondary)]">
                      #{String(r.saleNumber).padStart(4, '0')}
                    </span>
                    <span className="text-[11px] font-semibold text-[var(--mg-text-muted)]">
                      {d.toLocaleDateString('es-BO', { day: '2-digit', month: 'short' })} Â· {d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-sm font-black text-[var(--mg-text-primary)]">{r.productName}</p>
                  <p className="mt-0.5 text-[11px] font-semibold text-[var(--mg-text-muted)]">
                    {r.quantityLabel ?? r.quantity} uds. Â· {r.category || 'Otros'}
                    {r.sellerName ? ` Â· ${r.sellerName}` : ''}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className={`text-sm font-black tabular-nums ${isCancelledOrderReport ? 'text-[var(--mg-danger)]' : 'text-[var(--mg-brand-text)]'}`}>
                    {formatBs(r.subtotal)}
                  </p>
                  {showCosts && (
                    <p className="mt-0.5 text-[10px] font-bold tabular-nums text-[var(--mg-success-text)]">
                      Gan. {formatBs(r.ganancia)}
                    </p>
                  )}
                </div>
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[var(--mg-separator)] pt-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {methodBadge(r.paymentMethod)}
                  {isRestaurantMode && isOrderServiceLabel(r.consumo) && serviceBadge(r.consumo)}
                </div>
                <button
                  type="button"
                  onClick={() => handleReprintTicket(r.raw)}
                  className="inline-flex h-8 items-center gap-1 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 text-[11px] font-bold text-[var(--mg-text-secondary)] active:scale-95"
                >
                  <AppIcon name="recibo" size={13} /> Recibo
                </button>
              </div>
            </div>
          );
        }}
      />
    );
  }

  function renderTicketTable() {
    const emptyMessage = isCancelledOrderReport
      ? 'No se encontraron pedidos cancelados en el rango seleccionado.'
      : reportCashier === 'Todos'
        ? 'No se encontraron ventas en el rango seleccionado.'
        : `Sin ventas de ${reportCashier} en este perÃ­odo.`;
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
        variant="clean"
        defaultPageSize={25}
        storageKey="mg-reporte-ventas-tickets-columns-v1" businessId={businessId}
        getRowKey={(r) => r.id}
        emptyMessage={emptyMessage}
        rows={reportTickets}
        footer={footer}
        columns={ticketColumns}
        sort={reportTicketSort}
        onSortChange={setReportTicketSort}
        renderMobileCard={(r) => {
          const d = rowDate(r);
          return (
            <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-3.5 shadow-[var(--mg-shadow-sm)]">
              <div className="flex items-start justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-[var(--mg-brand-bg)] px-2 py-0.5 font-mono text-[11px] font-black text-[var(--mg-brand-text)]">
                      #{String(r.saleNumber).padStart(4, '0')}
                    </span>
                    <span className="text-[11px] font-semibold text-[var(--mg-text-muted)]">
                      {d.toLocaleDateString('es-BO', { day: '2-digit', month: 'short' })} Â· {d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-sm font-bold text-[var(--mg-text-primary)]">{r.clientName || 'Cliente'}</p>
                  <p className="mt-0.5 text-[11px] font-semibold text-[var(--mg-text-muted)]">
                    {r.itemCount} {r.itemCount === 1 ? 'Ã­tem' : 'Ã­tems'} ({r.units} uds.){r.sellerName ? ` Â· ${r.sellerName}` : ''}
                  </p>
                </div>
                <span className={`shrink-0 text-sm font-black tabular-nums ${isCancelledOrderReport ? 'text-[var(--mg-danger)]' : 'text-[var(--mg-brand-text)]'}`}>
                  {formatBs(r.total)}
                </span>
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[var(--mg-separator)] pt-2">
                <div>{methodBadge(r.paymentMethod)}</div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => navigate(`/recibo/${r.id}`, { state: { saleNumber: r.saleNumber } })}
                    className="inline-flex h-8 items-center gap-1 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 text-[11px] font-bold text-[var(--mg-text-secondary)] active:scale-95"
                  >
                    <AppIcon name="detalle" size={13} /> Ver
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReprintTicket(r.raw)}
                    className="inline-flex h-8 items-center gap-1 rounded-xl bg-[var(--mg-brand)] px-2.5 text-[11px] font-bold text-[var(--mg-brand-contrast)] active:scale-95"
                  >
                    <AppIcon name="recibo" size={13} /> Recibo
                  </button>
                </div>
              </div>
            </div>
          );
        }}
      />
    );
  }

  function renderChangesTable() {
    const emptyMessage = reportProductSearch.trim()
      ? 'No se encontraron cambios con esa bÃºsqueda.'
      : 'No hay cambios de pedidos en el rango de fechas seleccionado.';
    const footer = filteredBitacoraRows.length > 0
      ? [
          {
            key: 'detalle',
            label: `${filteredBitacoraRows.length} ${filteredBitacoraRows.length === 1 ? 'movimiento' : 'movimientos'}`,
            value: 'Impacto neto',
          },
          { key: 'monto', value: formatBs(filteredBitacoraStats.net) },
        ]
      : undefined;
    const columns = [
      {
        key: 'fecha',
        label: 'Fecha y hora',
        width: 'w-32',
        render: (row) => {
          const d = row.createdAt?.toDate ? row.createdAt.toDate() : new Date(row.createdAt);
          return (
            <span className="whitespace-nowrap font-mono text-[11px]">
              {d.toLocaleDateString('es-BO')} Â· {d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}
            </span>
          );
        },
      },
      {
        key: 'pedido',
        label: 'Pedido',
        align: 'center',
        width: 'w-24',
        render: (row) => <span className="whitespace-nowrap font-mono text-xs font-bold">{row.saleNumber}</span>,
      },
      {
        key: 'cambio',
        label: 'Cambio',
        width: 'w-40',
        render: (row) => <OrderChangeBadge type={row.eventType} />,
      },
      {
        key: 'detalle',
        label: 'Producto y detalle',
        render: (row) => (
          <div className="min-w-[160px] max-w-[360px]">
            <p className="truncate font-semibold text-[var(--mg-text-primary)]">{row.productName}</p>
            <p className="mt-0.5 text-[11px] font-semibold tabular-nums text-[var(--mg-text-muted)]">{row.detail}</p>
            {row.reason ? (
              <p className="mt-0.5 text-[10px] text-[var(--mg-text-secondary)]">
                <b>Motivo:</b> {row.reason}
              </p>
            ) : null}
          </div>
        ),
      },
      {
        key: 'responsable',
        label: 'Vendedor',
        width: 'w-36',
        render: (row) => (
          <div className="min-w-[100px]">
            <p className="truncate text-xs font-semibold text-[var(--mg-text-primary)]">{row.actorName}</p>
            {branches.length > 1 ? (
              <p className="truncate text-[10px] text-[var(--mg-text-muted)]">{row.branchName}</p>
            ) : null}
          </div>
        ),
      },
      {
        key: 'monto',
        label: 'Monto',
        align: 'right',
        width: 'w-28',
        render: (row) => (
          <span className={`whitespace-nowrap font-black tabular-nums ${
            row.amountDelta > 0
              ? 'text-[var(--mg-success-text)]'
              : row.amountDelta < 0
                ? 'text-[var(--mg-danger)]'
                : 'text-[var(--mg-text-muted)]'
          }`}>
            {row.amountDelta === 0 ? 'â€”' : `${row.amountDelta > 0 ? '+' : 'âˆ’'}${formatBs(Math.abs(row.amountDelta))}`}
          </span>
        ),
      },
    ];
    return (
      <DataTable
        variant="clean"
        defaultPageSize={25}
        storageKey="mg-registro-cambios-columns-v1" businessId={businessId}
        getRowKey={(row) => row.rowKey}
        emptyMessage={emptyMessage}
        rows={filteredBitacoraRows}
        footer={footer}
        columns={columns}
        renderMobileCard={(row) => {
          const d = row.createdAt?.toDate ? row.createdAt.toDate() : new Date(row.createdAt);
          return (
            <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-3.5 shadow-[var(--mg-shadow-sm)]">
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-xs font-black text-[var(--mg-text-primary)]">{row.saleNumber}</span>
                  <OrderChangeBadge type={row.eventType} />
                </div>
                <span className={`shrink-0 text-sm font-black tabular-nums ${
                  row.amountDelta > 0
                    ? 'text-[var(--mg-success-text)]'
                    : row.amountDelta < 0
                      ? 'text-[var(--mg-danger)]'
                      : 'text-[var(--mg-text-muted)]'
                }`}>
                  {row.amountDelta === 0 ? 'â€”' : `${row.amountDelta > 0 ? '+' : 'âˆ’'}${formatBs(Math.abs(row.amountDelta))}`}
                </span>
              </div>
              <p className="mt-1.5 text-sm font-bold text-[var(--mg-text-primary)]">{row.productName}</p>
              <p className="mt-0.5 text-[11px] font-semibold text-[var(--mg-text-muted)]">{row.detail}</p>
              {row.reason && (
                <p className="mt-1 text-[11px] text-[var(--mg-text-secondary)]">
                  <b>Motivo:</b> {row.reason}
                </p>
              )}
              <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--mg-separator)] pt-2 text-[10px] font-semibold text-[var(--mg-text-muted)]">
                <span>{row.actorName}{branches.length > 1 ? ` Â· ${row.branchName}` : ''}</span>
                <span className="font-mono">{d.toLocaleDateString('es-BO')} Â· {d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}</span>
              </div>
            </div>
          );
        }}
      />
    );
  }

  function handleExportSales() {
    const labels = { cash: 'Efectivo', qr: 'QR', mixto: 'Mixto' };
    const cancelledReport = isCancelledOrderReport;
    const columnDefs = [
      { key: 'fecha', label: 'Fecha' },
      { key: 'numeroVenta', label: 'NÂ° Venta' },
      { key: 'producto', label: 'Producto' },
      { key: 'consumo', label: 'Consumo' },
      { key: 'categoria', label: 'CategorÃ­a' },
      { key: 'cantidad', label: 'Cantidad', align: 'right' },
      { key: 'pCompra', label: 'P. Compra', align: 'right' },
      { key: 'pVenta', label: 'P. Venta', align: 'right' },
      { key: 'metodoPago', label: 'MÃ©todo de pago', align: 'center' },
      { key: 'vendedor', label: 'Vendedor' },
      { key: 'totalVenta', label: cancelledReport ? 'Monto cancelado' : 'Total Venta', align: 'right' },
      { key: 'ganancia', label: 'Ganancia', align: 'right' },
    ];
    const visibleDefs = columnDefs.filter((col) => {
      if (!isRestaurantMode && col.key === 'consumo') return false;
      if ((!canSeeCosts || cancelledReport) && (col.key === 'pCompra' || col.key === 'ganancia')) return false;
      return true;
    });
    const rows = cashierRows.map((r) => {
      const d = r.createdAt?.toDate ? r.createdAt.toDate() : new Date(r.createdAt);
      const cellByKey = {
        fecha: d.toLocaleDateString('es-BO'),
        numeroVenta: `#${String(r.saleNumber).padStart(4, '0')}`,
        producto: r.productName,
        consumo: isOrderServiceLabel(r.consumo) ? r.consumo : 'â€”',
        categoria: r.category,
        cantidad: r.quantityLabel ?? r.quantity,
        pCompra: formatBs(r.supplierPrice),
        pVenta: formatBs(r.price),
        metodoPago: labels[r.paymentMethod] || r.paymentMethod,
        vendedor: r.sellerName || '',
        totalVenta: formatBs(r.subtotal),
        ganancia: formatBs(r.ganancia),
      };
      return visibleDefs.map((col) => cellByKey[col.key]);
    });
    const formattedStart = reportStart.toLocaleDateString('es-BO', { day: '2-digit', month: 'long', year: 'numeric' });
    const formattedEnd = reportEnd.toLocaleDateString('es-BO', { day: '2-digit', month: 'long', year: 'numeric' });
    const sumValues = {
      cantidad: cashierRows.reduce((sum, r) => sum + Number(r.baseQty ?? r.quantity ?? 0), 0),
      totalVenta: formatBs(cashierRows.reduce((sum, r) => sum + Number(r.subtotal || 0), 0)),
      ganancia: formatBs(cashierRows.reduce((sum, r) => sum + Number(r.ganancia || 0), 0)),
    };
    const totalPositions = {};
    visibleDefs.forEach((col, idx) => {
      if (sumValues[col.key] !== undefined) totalPositions[idx] = sumValues[col.key];
    });
    exportReportToPDF({
      businessName: settings?.businessName,
      title: cancelledReport ? 'Pedidos Cancelados' : reportCashier === 'Todos' ? 'Reporte de Ventas' : `Ventas de ${reportCashier}`,
      subtitle: cancelledReport ? 'Detalle e importe de los pedidos anulados; no se incluyen como ventas netas.' : 'Historial detallado de ventas por producto.',
      periodLabel: `Periodo: ${formattedStart} hasta ${formattedEnd}`,
      columns: visibleDefs.map(({ label, align }) => (align ? { label, align } : { label })),
      rows,
      totals: {
        label: cancelledReport ? 'Importe cancelado' : 'Total del perÃ­odo',
        values: totalPositions,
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
      { label: 'Vendedor' },
      { label: 'Sede' },
    ];
    const rows = filteredBitacoraRows.map((row) => {
      const d = row.createdAt?.toDate ? row.createdAt.toDate() : new Date(row.createdAt);
      const amount = Number(row.amountDelta || 0);
      return [
        `${d.toLocaleDateString('es-BO')} ${d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}`,
        row.saleNumber,
        row.eventLabel,
        row.productName,
        row.detail,
        amount === 0 ? 'â€”' : `${amount > 0 ? '+' : 'âˆ’'}${formatBs(Math.abs(amount))}`,
        row.reason || 'â€”',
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
      title: 'Registro de Cambios',
      subtitle: 'Pedidos editados, cancelaciones y ajustes de cantidades.',
      periodLabel: `Periodo: ${formattedStart} hasta ${formattedEnd} Â· ${branchLabel}`,
      columns,
      rows,
      summary: [
        { label: 'Pedidos cancelados', value: String(filteredBitacoraStats.cancelled) },
        { label: 'Productos aÃ±adidos', value: String(filteredBitacoraStats.added) },
        { label: 'Productos retirados', value: String(filteredBitacoraStats.removed) },
        { label: 'Cantidades ajustadas', value: String(filteredBitacoraStats.adjusted) },
        { label: 'Cambios registrados', value: String(filteredBitacoraRows.length), emphasis: true },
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
    if (!canModifySaleByRole(sale, role)) {
      setOrderFlash({
        tone: 'danger',
        text: 'Pasaron mÃ¡s de 30 minutos desde el pedido. Solo el dueÃ±o puede modificarlo o cancelarlo.',
      });
      return;
    }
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

  async function handleSaveOrder(lines, reason, service) {
    if (!editingOrder) return;
    if (!canModifySaleByRole(editingOrder, role)) {
      setEditError('Pasaron mÃ¡s de 30 minutos desde el pedido. Solo el dueÃ±o puede modificarlo.');
      return;
    }
    setEditSaving(true);
    setEditError('');
    try {
      const result = await updateSale(businessId, user?.uid, editingOrder.id, lines, { reason, userRole: role, service });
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
    if (!canModifySaleByRole(editingOrder, role)) {
      setEditError('Pasaron mÃ¡s de 30 minutos desde el pedido. Solo el dueÃ±o puede cancelarlo.');
      return;
    }
    setEditSaving(true);
    setEditError('');
    try {
      await cancelSale(businessId, user?.uid, editingOrder.id, { reason, restock, userRole: role });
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

  function handleChangeAuditPayment(ticket) {
    const sale = ticket?.raw;
    if (!sale || !businessId) return;
    if (!canModifySaleByRole(sale, role)) {
      setNoticeModal({
        title: 'Plazo vencido',
        message: 'Pasaron mÃ¡s de 30 minutos desde la venta. Solo el dueÃ±o puede cambiar el mÃ©todo de pago.',
        tone: 'warning',
        icon: 'reloj',
      });
      return;
    }
    setPaymentChangeSale(sale);
  }

  async function handleConfirmPaymentChange(method, amounts) {
    if (!paymentChangeSale || !businessId || savingPaymentChange) return;
    if (!canModifySaleByRole(paymentChangeSale, role)) {
      setPaymentChangeSale(null);
      setNoticeModal({
        title: 'Plazo vencido',
        message: 'Pasaron mÃ¡s de 30 minutos desde la venta. Solo el dueÃ±o puede cambiar el mÃ©todo de pago.',
        tone: 'warning',
        icon: 'reloj',
      });
      return;
    }
    const current = paymentChangeSale.paymentMethod || 'cash';
    if (method === current && method !== 'mixto') {
      setPaymentChangeSale(null);
      return;
    }
    setSavingPaymentChange(true);
    try {
      await updateSalePaymentMethod(businessId, user?.uid, paymentChangeSale.id, method, amounts, { userRole: role });
      setPaymentChangeSale(null);
    } catch (err) {
      console.error(err);
      setNoticeModal({ title: 'No se pudo cambiar el pago', message: err?.message || 'Intenta nuevamente.', tone: 'danger' });
    } finally {
      setSavingPaymentChange(false);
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
      productName: it.presentation ? `${it.productName} Â· ${it.presentation}` : it.productName,
    }));
    const agentConfig = getPrintAgentConfig(businessId);
    let skipKitchenInBrowser = false;
    if (agentConfig.enabled) {
      const result = await printSaleTickets({
        business,
        settings,
        sale: {
          id: sale.id,
          total: Number(sale.total || 0),
          discountTotal: Number(sale.discountTotal ?? sale.discount_total ?? 0),
          date,
          clientName: sale.clientName || sale.client_name || 'Consumidor Final',
          clientNit: sale.clientNit || sale.client_nit || '0',
          sellerName: sale.sellerName || sale.seller_name || '',
          paymentMethod: sale.paymentMethod || sale.payment_method || 'cash',
          montoRecibido: sale.montoRecibido ?? sale.monto_recibido,
          cambio: sale.cambio,
          montoEfectivo: sale.montoEfectivo,
          montoQR: sale.montoQR,
          saleNotes: sale.saleNotes || sale.sale_notes || '',
          restaurantMode: isRestaurantMode,
          isReprint: true,
        },
        items: printItems,
        saleNumber,
      });
      if (result.ok && !result.printCustomerInBrowser) return;
      if (result.printCustomerInBrowser) skipKitchenInBrowser = true;
    }
    printReceipt({
      business: { name: business?.name || settings?.businessName || 'Mi Negocio' },
      settings: {
        slogan: settings?.slogan || '',
        phone: settings?.phone || '',
        address: [settings?.address, settings?.city].filter(Boolean).join(' Â· '),
        logoData: settings?.logoData || settings?.logo_data || '',
        qrData: settings?.qrData,
        show_qr: settings?.show_qr,
        showQrOnTicket: settings?.showQrOnTicket,
        showQr: settings?.showQr,
      },
      type: 'sale',
      saleId: sale.id,
      saleNumber,
      items: receiptItems,
      total: Number(sale.total || 0),
      discount: Number(sale.discountTotal ?? sale.discount_total ?? 0),
      date,
      clientName: sale.clientName || sale.client_name || 'Consumidor Final',
      clientNit: sale.clientNit || sale.client_nit || '0',
      sellerName: sale.sellerName || sale.seller_name || '',
      paymentMethod: sale.paymentMethod || sale.payment_method || 'cash',
      montoRecibido: sale.montoRecibido ?? sale.monto_recibido,
      cambio: sale.cambio,
      montoEfectivo: sale.montoEfectivo,
      montoQR: sale.montoQR,
      saleNotes: sale.saleNotes || sale.sale_notes || '',
      restaurantMode: isRestaurantMode,
      isReprint: true,
      includeKitchen: !skipKitchenInBrowser,
      defaultFormat: sectorConfig?.defaultReceiptFormat,
      formatCategory: tipoNegocio,
    });
  }

  // Productos vendidos recientemente (Ãºltimos 20, mÃ¡s reciente primero) â€”
  // para encontrar rÃ¡pido lo que mÃ¡s se repite sin buscar por categorÃ­a.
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
    const base = ['Todas', RECENT_CATEGORY, ...categories.filter((cat) => cat !== 'Platos')];
    dishSubcategories.forEach((sub) => {
      if (!base.includes(sub)) base.push(sub);
    });
    return base;
  }, [categories, dishSubcategories, productsWithStock]);

  // Unidades vendidas por producto (ventas vigentes) para ordenar por "MÃ¡s vendidos".
  const salesCountByProductId = useMemo(() => {
    const validSaleIds = new Set(
      salesList
        .filter((s) => s.status !== 'cancelled' && s.status !== 'voided')
        .map((s) => s.id)
    );
    const counts = {};
    saleItemsList.forEach((item) => {
      if (!item?.productId || !validSaleIds.has(item.saleId)) return;
      const factor = Number(item.presentation_factor ?? item.presentationFactor ?? 1);
      const qty = Number(item.quantity || 0) * factor;
      counts[item.productId] = (counts[item.productId] || 0) + qty;
    });
    return counts;
  }, [salesList, saleItemsList]);

  const filtered = useMemo(() => {
    const base = availableProducts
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
      return [...base].sort((a, b) => recentProductIds.indexOf(a.id) - recentProductIds.indexOf(b.id));
    }
    return sortSalesCatalogProducts(base, {
      sortMode: catalogSort,
      salesCountByProductId,
    });
  }, [availableProducts, search, filterCategory, recentProductIds, catalogSort, salesCountByProductId]);

  const categoryRows = useMemo(() => {
    if (!isCategoryCarousel) return [];
    return groupProductsByCategoryRows(filtered, {
      sortMode: catalogSort,
      salesCountByProductId,
    });
  }, [isCategoryCarousel, filtered, catalogSort, salesCountByProductId]);

  // Carrito por LÃNEAS: cada clave es productId|presentaciÃ³n|variante.
  // Ej: "abc|pack|frio" (chipa frÃ­a) y "abc|unit|unico" (lata) conviven.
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

  // Promociones automÃ¡ticas: se calculan sobre el carrito en cada cambio.
  // Devuelve el ahorro por lÃ­nea y el precio neto que se registra en la venta.
  const promoResult = computeCartPromotions({
    items: cartItems.map((item) => ({
      key: item.key,
      productId: item.product.id,
      category: item.product.category || '',
      subcategory: item.product.subcategory || '',
      unitPrice: item.unitPrice,
      quantity: item.quantity,
    })),
    promotions,
  });
  const promoLineByKey = new Map(promoResult.lines.map((line) => [line.key, line]));
  const cartLines = cartItems.map((item) => {
    const promoLine = promoLineByKey.get(item.key);
    const netUnitPrice = promoLine ? promoLine.netUnitPrice : item.unitPrice;
    const netSubtotal = promoLine ? promoLine.netSubtotal : item.unitPrice * item.quantity;
    return {
      ...item,
      netUnitPrice,
      netSubtotal,
      lineDiscount: promoLine ? promoLine.discount : 0,
    };
  });
  const grossTotal = promoResult.grossTotal;
  const discountTotal = promoResult.discountTotal;
  const total = promoResult.total;
  // Unidades base (paquetes Ã— su factor) para mostrar y validar stock
  const totalBaseUnits = cartItems.reduce((sum, item) => sum + item.quantity * item.factor, 0);
  const totalItems = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  // Unidades base ya comprometidas de un producto (todas sus lÃ­neas)
  function productUsedBase(productId) {
    return cartItems
      .filter((i) => i.product.id === productId)
      .reduce((sum, i) => sum + i.quantity * i.factor, 0);
  }

  function addToCart(product, option) {
    if (sellingBlocked) {
      setNoticeModal({ title: 'Sucursal requerida', message: `EstÃ¡s operando en ${activeBranch?.name || 'un almacÃ©n'}: los almacenes no venden. Cambia a una sucursal para cobrar.`, tone: 'warning', icon: 'almacen' });
      return;
    }
    const opt = option || defaultSellOption(product);
    if (!opt) return;
    setCart((prev) => {
      const rest = { ...prev };
      // 1. Migrar borrador legacy {productId: cantidad} a lÃ­nea de unidad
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
      // 2. Sumar a la lÃ­nea pedida respetando el stock en unidades base.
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
      setScanMsg({ ok: false, text: 'AlmacÃ©n: cambia a una sucursal para vender.' });
      return;
    }
    const product = findByBarcode(code);
    if (!product) {
      setScanMsg({ ok: false, text: `CÃ³digo ${code} no registrado. Ve a Inventario para crearlo.` });
      return;
    }
    if (product.stock <= 0) {
      setScanMsg({ ok: false, text: `"${product.name}" sin stock.` });
      return;
    }
    if (productUsedBase(product.id) >= product.stock) {
      setScanMsg({ ok: false, text: `"${product.name}" ya estÃ¡ al mÃ¡ximo del stock (${product.stock}).` });
      return;
    }
    addToCart(product);
    // Agrupar por producto: si ya estaba en la lista, subirlo al frente
    // en vez de crear una fila duplicada.
    setRecentScans((prev) => [{ id: product.id, at: Date.now() }, ...prev.filter((r) => r.id !== product.id)].slice(0, 20));
    setScanMsg({ ok: true, text: `"${product.name}" agregado âœ“` });
  }

  function removeFromCart(productId) {
    // Stepper rÃ¡pido de la tarjeta: opera sobre la lÃ­nea de UNIDAD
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

  useEffect(() => {
    if (isRestaurantMode) {
      setSaleDocType('ticket');
    } else if (isWholesaleSector) {
      setSaleDocType('proforma');
    }
  }, [isRestaurantMode, isWholesaleSector]);

  function handleClientSelect(value) {
    if (value === CUSTOM_CLIENT_VALUE) {
      setSelectedCustomer(null);
      setIsCustomClient(true);
      setTypedClientName('');
      setTypedClientNit('');
      setClientPhone('');
    } else if (value === '') {
      setSelectedCustomer(null);
      setIsCustomClient(false);
      setTypedClientName('');
      setTypedClientNit('');
      setClientPhone('');
    } else {
      const c = customers.find((cust) => cust.id === value);
      setSelectedCustomer(c || null);
      setIsCustomClient(false);
      setTypedClientName(c?.name || '');
      setTypedClientNit(c?.nit || '');
      setClientPhone(c?.phone || '');
      if (!isRestaurantMode && c) {
        if (isWholesaleSector || c.client_type === 'mayorista') {
          setSaleDocType('proforma');
        } else if (!isWholesaleSector) {
          setSaleDocType('ticket');
        }
      }
    }
  }

  async function handleQuickCreateCustomer(payload) {
    const created = await addCustomer(businessId, payload);
    const updatedList = await getCustomers(businessId);
    setCustomers(updatedList);
    const matched = updatedList.find((c) => c.id === created.id) || created;
    setSelectedCustomer(matched);
    setIsCustomClient(false);
    setTypedClientName(matched.name || '');
    setTypedClientNit(matched.nit || '');
    setClientPhone(matched.phone || '');
    if (!isRestaurantMode) {
      if (isWholesaleSector || matched.client_type === 'mayorista') {
        setSaleDocType('proforma');
      } else {
        setSaleDocType('ticket');
      }
    }
    setShowQuickCustomerModal(false);
  }

  function handlePreviewCartProforma() {
    if (cartLines.length === 0) return;
    const rawCustomerName = (selectedCustomer?.name || typedClientName || '').trim() || 'Cliente Mayorista';
    const rawNit = (typedClientNit || selectedCustomer?.nit || '').trim();
    printSaleProforma({
      business,
      settings,
      proformaNumber: computeNextProformaNumber(salesList),
      date: new Date(),
      clientName: rawCustomerName,
      companyName: selectedCustomer?.company_name || '',
      clientNit: rawNit,
      clientPhone: clientPhone || selectedCustomer?.phone || '',
      clientAddress: selectedCustomer?.address || '',
      sellerName: sellerName || user?.displayName || '',
      paymentMethod: paymentMethod || 'cash',
      dueDate,
      notes: proformaNotes.trim(),
      items: cartLines,
      total,
      discount: discountTotal,
      montoEfectivo: paymentMethod === 'mixto' ? Number(mixedCash || 0) : null,
      montoQR: paymentMethod === 'mixto' ? Number(mixedQr || 0) : null,
      isQuote: true,
    });
  }

  async function handleRegister(isQrConfirmed = false) {
    if (cartItems.length === 0) return;
    if (sellingBlocked) {
      setNoticeModal({ title: 'Sucursal requerida', message: 'Los almacenes no venden. Cambia a una sucursal para cobrar.', tone: 'warning', icon: 'almacen' });
      return;
    }

    const effectiveDocType = isRestaurantMode
      ? 'ticket'
      : (isWholesaleSector || saleDocType === 'proforma' ? 'proforma' : 'ticket');
    const typedClean = typedClientName.trim();
    const resolvedCustomer = selectedCustomer || (typedClean
      ? customers.find((c) => (c.name || '').trim().toLowerCase() === typedClean.toLowerCase())
      : null);

    const serviceLabel = isRestaurantMode ? formatOrderServiceLabel(orderServiceMode, tableArea, typedClientName) : '';
    const finalClientName = isRestaurantMode
      ? (serviceLabel || typedClean || 'S/N')
      : ((resolvedCustomer?.name || typedClean) || 'S/N');
    const finalClientNit = typedClientNit.trim() || resolvedCustomer?.nit || '0';

    setRegistering(true);
    try {
      let customerRecord = resolvedCustomer;
      const candidateCustomerName = isRestaurantMode ? typedClean : finalClientName;
      if (
        !customerRecord
        && candidateCustomerName
        && candidateCustomerName !== 'S/N'
        && (isCustomClient || effectiveDocType === 'proforma')
      ) {
        customerRecord = await addCustomer(businessId, {
          name: candidateCustomerName,
          first_name: candidateCustomerName,
          nit: finalClientNit !== '0' ? finalClientNit : '',
          phone: clientPhone,
          client_type: effectiveDocType === 'proforma' ? 'mayorista' : 'minorista',
        });
      }

      const proformaNumber = effectiveDocType === 'proforma'
        ? computeNextProformaNumber(salesList)
        : null;
      const pkgSummary = summarizeSalePackages(cartLines);

      const extraFields = {
        customerId: customerRecord?.id || null,
        documentType: effectiveDocType,
        proformaNumber,
        clientPhone: (clientPhone || customerRecord?.phone || '').trim(),
        clientAddress: (customerRecord?.address || '').trim(),
        saleNotes: isRestaurantMode ? kitchenNote.trim() : proformaNotes.trim(),
      };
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
      if (activeBranchId) extraFields.branchId = activeBranchId;
      if (discountTotal > 0) {
        extraFields.discountTotal = discountTotal;
        extraFields.promotionDetails = promoResult.applied;
      }

      const saleId = await registerSale(
        businessId,
        user.uid,
        cartLines,
        finalClientName,
        finalClientNit,
        paymentMethod,
        sellerName || user.displayName || '',
        extraFields
      );

      const saleNumber = await getSaleNumber(businessId, saleId).catch(() => null);
      const printItems = cartLines.map((it) => {
        const unitPrice = Number(it.netUnitPrice ?? it.unitPrice ?? it.product.price ?? 0);
        const quantity = Number(it.quantity || 0);
        return {
          quantity,
          productName: it.product.name,
          presentation: it.presLabel || '',
          presentationFactor: Number(it.factor || 1),
          productBrand: it.product.brand || '',
          price: unitPrice,
          subtotal: Number(it.netSubtotal ?? unitPrice * quantity),
        };
      });

      const saleDetails = {
        saleId,
        saleNumber,
        documentType: effectiveDocType,
        proformaNumber,
        packagesCount: pkgSummary.totalPackages,
        total,
        grossTotal,
        discountTotal,
        promotionDetails: promoResult.applied,
        clientName: finalClientName,
        companyName: customerRecord?.company_name || '',
        clientNit: finalClientNit,
        clientPhone: extraFields.clientPhone,
        clientAddress: extraFields.clientAddress,
        saleNotes: extraFields.saleNotes,
        dueDate,
        paymentMethod,
        itemCount: totalBaseUnits,
        time: new Date().toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' }),
        items: [...cartLines],
        printItems,
        montoRecibido: paymentMethod === 'cash' && cashReceived !== '' ? Number(cashReceived) : null,
        montoEfectivo: paymentMethod === 'mixto' ? Number(mixedCash || 0) : null,
        montoQR: paymentMethod === 'mixto' ? Number(mixedQr || 0) : null,
        cambio: paymentMethod === 'cash' && cashReceived !== '' 
          ? (Number(cashReceived) - total) 
          : (paymentMethod === 'mixto' ? Math.max(0, (Number(mixedCash || 0) + Number(mixedQr || 0)) - total) : null),
      };

      // Venta al fiado: la venta ya descontÃ³ stock; acÃ¡ nace la cuenta por
      // cobrar con el saldo completo. Si falla, la venta queda registrada y se
      // avisa para no perder el cobro.
      if (paymentMethod === 'fiado') {
        const description = cartItems
          .map((it) => `${it.quantity} Ã— ${it.product.name}${it.factor > 1 ? ` (${it.presLabel})` : ''}`)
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
          setNoticeModal({ title: 'Venta registrada con aviso', message: 'La venta se guardÃ³, pero no se pudo crear la cuenta por cobrar. RegÃ­strala desde CxC.', tone: 'warning' });
        }
      }

      setShowSuccessModal(saleDetails);

      // ImpresiÃ³n automÃ¡tica en las dos tÃ©rmicas (si el agente local estÃ¡
      // configurado). No bloquea el cierre de la venta: si falla, el cajero
      // siempre puede usar el botÃ³n "Imprimir recibo".
      const agentConfig = getPrintAgentConfig();
      if (agentConfig.enabled && agentConfig.autoPrint) {
        setPrintNotice({ tone: 'info', text: 'Enviando tickets a caja y cocinaâ€¦' });
        printSaleTickets({
          business,
          settings,
          sale: {
            id: saleId,
            total,
            discountTotal,
            date: new Date(),
            clientName: finalClientName,
            clientNit: finalClientNit,
            sellerName: sellerName || user.displayName || '',
            paymentMethod,
            montoRecibido: saleDetails.montoRecibido,
            cambio: saleDetails.cambio,
            montoEfectivo: saleDetails.montoEfectivo,
            montoQR: saleDetails.montoQR,
            saleNotes: extraFields.saleNotes,
            restaurantMode: isRestaurantMode,
          },
          items: printItems,
          saleNumber,
        }).then((result) => {
          if (result.printCustomerInBrowser) {
            setPrintNotice({
              tone: result.ok ? 'success' : 'error',
              text: result.ok
                ? 'Cocina enviada por agente. Abriendo recibo de cajaâ€¦'
                : (result.error || 'No se pudo enviar a cocina. Abriendo recibo de cajaâ€¦'),
            });
            printReceipt({
              business,
              settings,
              saleId,
              saleNumber,
              items: printItems.map((it) => ({
                ...it,
                productName: it.presentation ? `${it.productName} Â· ${it.presentation}` : it.productName,
              })),
              total,
              discount: discountTotal,
              date: new Date(),
              clientName: finalClientName,
              clientNit: finalClientNit,
              sellerName: sellerName || user.displayName || '',
              paymentMethod,
              montoRecibido: saleDetails.montoRecibido,
              cambio: saleDetails.cambio,
              montoEfectivo: saleDetails.montoEfectivo,
              montoQR: saleDetails.montoQR,
              saleNotes: extraFields.saleNotes,
              includeKitchen: false,
              ...receiptDefaults,
              ...(!isWholesaleSector ? { format: 'thermal' } : {}),
            });
            return;
          }
          if (result.ok) {
            setPrintNotice({ tone: 'success', text: 'Tickets enviados a caja y cocina.' });
          } else {
            setPrintNotice({
              tone: 'error',
              text: result.error || 'No se pudo imprimir automÃ¡ticamente. UsÃ¡ el botÃ³n Imprimir recibo.',
            });
          }
        }).catch((printErr) => {
          console.error('Error al imprimir automÃ¡ticamente:', printErr);
          setPrintNotice({ tone: 'error', text: 'No se pudo imprimir automÃ¡ticamente. UsÃ¡ el botÃ³n Imprimir recibo.' });
        });
      }

      const updated = await getProducts(businessId);
      setProducts(updated);
      if (isCustomClient || effectiveDocType === 'proforma') {
        setCustomers(await getCustomers(businessId));
      }
    } catch (err) {
      console.error('Error al registrar la venta:', err);
      setNoticeModal({ title: 'Error al registrar la venta', message: err?.message || 'Intenta de nuevo en unos segundos.', tone: 'danger' });
    } finally {
      setRegistering(false);
      setShowQrConfirmModal(false);
    }
  }

  function handleCheckoutClick() {
    if (cartItems.length === 0) return;
    if (isRestaurantMode && !orderServiceMode) {
      setServiceModeRequiredHint(true);
      setNoticeModal({
        title: 'Elige tipo de pedido',
        message: 'Selecciona Mesa o Para llevar antes de continuar con el cobro.',
        tone: 'warning',
        icon: 'restaurante',
      });
      return;
    }
    if (isRestaurantMode && orderServiceMode === 'mesa' && !tableArea) {
      setTableAreaRequiredHint(true);
      setNoticeModal({
        title: 'Elige la zona de mesa',
        message: 'Selecciona si va a comer en Sala Comedor o Patio Bar antes de cobrar.',
        tone: 'warning',
        icon: 'restaurante',
      });
      return;
    }
    if (!paymentMethod) {
      setPaymentRequiredHint(true);
      setNoticeModal({
        title: 'Elige un mÃ©todo de pago',
        message: hasReceivables
          ? 'Selecciona Efectivo, QR, Mixto o Fiado antes de continuar con el cobro.'
          : 'Selecciona Efectivo, QR o Mixto antes de continuar con el cobro.',
        tone: 'warning',
        icon: 'tarjeta',
      });
      return;
    }
    // GuardiÃ¡n final: ninguna lÃ­nea puede superar el stock real (fresco).
    // Si el stock bajÃ³ (otra venta sincronizada), se avisa y no se cobra.
    const exceeded = cartItems.find((item) => {
      const fresh = productsWithStock.find((p) => p.id === item.product.id);
      const stock = fresh ? fresh.stock : item.product.stock;
      return item.quantity * item.factor > (stock || 0);
    });
    if (exceeded) {
      const fresh = productsWithStock.find((p) => p.id === exceeded.product.id);
      const stock = fresh ? fresh.stock : exceeded.product.stock;
      setNoticeModal({ title: 'Stock insuficiente', message: `"${exceeded.product.name}" solo tiene ${stock || 0} und. disponibles. Ajusta la cantidad.`, tone: 'warning' });
      return;
    }
    if (!isRestaurantMode && (isWholesaleSector || saleDocType === 'proforma')) {
      const proformaClient = (selectedCustomer?.name || typedClientName).trim();
      if (!proformaClient) {
        setNoticeModal({
          title: 'Selecciona o registra al cliente',
          message: 'Para emitir una Proforma Mayorista indica quÃ© cliente estÃ¡ comprando (o crÃ©alo con "+ Nuevo").',
          tone: 'warning',
          icon: 'equipo',
        });
        return;
      }
    }
    if (paymentMethod === 'fiado') {
      if (!hasReceivables) {
        setNoticeModal({ title: 'Fiado no disponible', message: 'El fiado solo estÃ¡ disponible para agencias de licorerÃ­a.', tone: 'warning' });
        setPaymentMethod('');
        return;
      }
      const fiadoClient = (selectedCustomer?.name || typedClientName).trim();
      if (!fiadoClient) {
        setNoticeModal({ title: 'Falta el cliente', message: 'Selecciona o escribe el nombre del cliente para registrar el fiado.', tone: 'warning' });
        return;
      }
      handleRegister(false);
      return;
    }
    if (paymentMethod === 'cash' && cashReceived !== '' && Number(cashReceived) < total) {
      setNoticeModal({ title: 'Monto insuficiente', message: 'El monto recibido es menor al total a cobrar.', tone: 'warning' });
      return;
    }
    if (paymentMethod === 'mixto') {
      const mixedSum = Number(mixedCash || 0) + Number(mixedQr || 0);
      if (mixedSum < total) {
        setNoticeModal({ title: 'Monto insuficiente', message: 'La suma de Efectivo y QR es menor al total a cobrar.', tone: 'warning' });
        return;
      }
      const qrAmount = Number(mixedQr || 0);
      if (qrAmount > 0) {
        if (!settings?.qrData) {
          setNoticeModal({ title: 'QR no configurado', message: 'Primero debes subir tu QR de cobro en Ajustes.', tone: 'warning', icon: 'qr' });
          return;
        }
        setShowQrConfirmModal(true);
        return;
      }
    }
    if (paymentMethod === 'qr') {
      if (!settings?.qrData) {
        setNoticeModal({ title: 'QR no configurado', message: 'Primero debes subir tu QR de cobro en Ajustes.', tone: 'warning', icon: 'qr' });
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
    setTypedClientNit('');
    setSelectedCustomer(null);
    setIsCustomClient(false);
    setPaymentMethod('');
    setOrderServiceMode('');
    setTableArea('');
    setPaymentRequiredHint(false);
    setServiceModeRequiredHint(false);
    setTableAreaRequiredHint(false);
    setCashReceived('');
    setMixedCash('');
    setMixedQr('');
    setClientPhone('');
    setDueDate('');
    setProformaNotes('');
    setKitchenNote('');
    setSaleDocType(isWholesaleSector ? 'proforma' : 'ticket');
    setShowCartModal(false);
    clearCartDraft(businessId, user.uid);
  }

  async function handlePrintSuccessSale() {
    if (!showSuccessModal) return;
    if (showSuccessModal.documentType === 'proforma') {
      printSaleProforma({
        business,
        settings,
        proformaNumber: showSuccessModal.proformaNumber,
        saleNumber: showSuccessModal.saleNumber,
        date: new Date(),
        clientName: showSuccessModal.clientName,
        companyName: showSuccessModal.companyName || '',
        clientNit: showSuccessModal.clientNit,
        clientPhone: showSuccessModal.clientPhone || '',
        clientAddress: showSuccessModal.clientAddress || '',
        sellerName: sellerName || user.displayName || '',
        paymentMethod: showSuccessModal.paymentMethod,
        dueDate: showSuccessModal.dueDate || '',
        notes: showSuccessModal.saleNotes || '',
        items: showSuccessModal.printItems || showSuccessModal.items,
        total: showSuccessModal.total,
        discount: showSuccessModal.discountTotal || 0,
        montoEfectivo: showSuccessModal.montoEfectivo,
        montoQR: showSuccessModal.montoQR,
      });
      return;
    }
    const printItems = showSuccessModal.printItems || showSuccessModal.items.map((it) => ({
      quantity: it.quantity,
      productName: it.product.name,
      presentation: it.presLabel || '',
      productBrand: it.product.brand || '',
      price: Number(it.netUnitPrice ?? it.unitPrice ?? 0),
      subtotal: Number(it.netSubtotal ?? it.unitPrice * it.quantity),
    }));
    const agentConfig = getPrintAgentConfig();
    let skipKitchenInBrowser = false;
    if (agentConfig.enabled) {
      setPrintNotice({ tone: 'info', text: 'Enviando tickets a caja y cocinaâ€¦' });
      const result = await printSaleTickets({
        business,
        settings,
        sale: {
          id: showSuccessModal.saleId,
          total: showSuccessModal.total,
          discountTotal: showSuccessModal.discountTotal || 0,
          date: new Date(),
          clientName: showSuccessModal.clientName,
          clientNit: showSuccessModal.clientNit,
          sellerName: sellerName || user.displayName || '',
          paymentMethod: showSuccessModal.paymentMethod,
          montoRecibido: showSuccessModal.paymentMethod === 'cash' ? showSuccessModal.montoRecibido : showSuccessModal.montoEfectivo,
          cambio: showSuccessModal.cambio,
          montoEfectivo: showSuccessModal.montoEfectivo,
          montoQR: showSuccessModal.montoQR,
          saleNotes: showSuccessModal.saleNotes || '',
          restaurantMode: isRestaurantMode,
        },
        items: printItems,
        saleNumber: showSuccessModal.saleNumber,
      });
      if (result.ok && !result.printCustomerInBrowser) {
        setPrintNotice({ tone: 'success', text: 'Tickets enviados a caja y cocina.' });
        return;
      }
      if (result.printCustomerInBrowser) {
        skipKitchenInBrowser = true;
        setPrintNotice({
          tone: result.ok ? 'success' : 'error',
          text: result.ok
            ? 'Cocina enviada por agente. Abriendo recibo de cajaâ€¦'
            : (result.error || 'No se pudo enviar a cocina. Abriendo recibo de cajaâ€¦'),
        });
      } else {
        setPrintNotice({
          tone: 'error',
          text: result.error || 'No se pudo imprimir con el agente. Abriendo la impresiÃ³n del navegadorâ€¦',
        });
      }
    }
    printReceipt({
      business,
      settings,
      saleId: showSuccessModal.saleId,
      saleNumber: showSuccessModal.saleNumber,
      items: printItems.map((it) => ({
        ...it,
        productName: it.presentation ? `${it.productName} Â· ${it.presentation}` : it.productName,
      })),
      total: showSuccessModal.total,
      discount: showSuccessModal.discountTotal || 0,
      date: new Date(),
      clientName: showSuccessModal.clientName,
      clientNit: showSuccessModal.clientNit,
      sellerName: sellerName || user.displayName || '',
      paymentMethod: showSuccessModal.paymentMethod,
      montoRecibido: showSuccessModal.paymentMethod === 'cash' ? showSuccessModal.montoRecibido : showSuccessModal.montoEfectivo,
      cambio: showSuccessModal.cambio,
      montoEfectivo: showSuccessModal.montoEfectivo,
      montoQR: showSuccessModal.montoQR,
      saleNotes: showSuccessModal.saleNotes || '',
      includeKitchen: !skipKitchenInBrowser,
      ...receiptDefaults,
      ...(!isWholesaleSector ? { format: 'thermal' } : {}),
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
    const normalizedTypedName = (typedClientName || '').trim().toLowerCase();
    const matchedClientRecord = selectedCustomer || (normalizedTypedName
      ? customers.find((c) => (c.name || '').trim().toLowerCase() === normalizedTypedName)
      : null);
    const matchedClientOrders = matchedClientRecord
      ? salesList.filter((s) => s.status !== 'cancelled' && doesSaleMatchCustomer(s, matchedClientRecord)).length
      : 0;
    const clientBirthday = matchedClientRecord ? getBirthdayStatus(matchedClientRecord.birthday) : null;
    const cartPkgSummary = summarizeSalePackages(cartLines);
    const isProformaCart = !isRestaurantMode && (isWholesaleSector || saleDocType === 'proforma');
    return (
      <div className="flex flex-col h-full overflow-hidden">
        {/* Header del Cart */}
        <div className={`shrink-0 border-b border-[var(--mg-separator)] px-4 py-3.5 ${isMobile ? '' : 'pr-14'}`}>
          {isMobile && <div className="mx-auto mb-3 h-1 w-12 rounded-full bg-[var(--mg-border-hover)]" />}
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-accent-text)]">
                <AppIcon name="carrito" size={18} />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-black tracking-tight text-[var(--mg-accent-text)]">Tu carrito</h3>
                  {cartPkgSummary.hasPackages && (
                    <span className="rounded-full border border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] px-2 py-0.5 text-[10px] font-black text-[var(--mg-accent-text)]">
                      ðŸ“¦ {cartPkgSummary.totalPackages} {cartPkgSummary.totalPackages === 1 ? 'empaque' : 'empaques'}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs font-medium text-[var(--mg-text-muted)]">
                  {totalBaseUnits} {totalBaseUnits === 1 ? 'unidad' : 'unidades'} Â· {cartItems.length} {cartItems.length === 1 ? 'lÃ­nea' : 'lÃ­neas'}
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
              siblingBaseUsed={siblingBaseUsed}
              discount={item.lineDiscount}
              flexiblePrice={isProformaCart}
              onUpdate={(newQty) => {
                setCart((prev) => {
                  if (newQty <= 0) {
                    const { [item.key]: _, ...rest } = prev;
                    return rest;
                  }
                  const line = prev[item.key];
                  if (!line || typeof line.qty !== 'number') return prev;
                  // Revalidar tope con las lÃ­neas hermanas al momento de guardar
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

        {/* SecciÃ³n de Pago */}
        <div className="border-t border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] p-3 space-y-2.5 shrink-0">
          {isRestaurantMode && (
            <div className="space-y-2">
              <div>
                {serviceModeRequiredHint && !orderServiceMode ? (
                  <p className="mb-1 text-[10px] font-bold text-[var(--mg-warning-text)]">ElegÃ­ tipo de pedido</p>
                ) : null}
                <div
                  role="radiogroup"
                  aria-label="Tipo de pedido"
                  className={`grid grid-cols-2 gap-1 rounded-xl border bg-[var(--mg-bg-surface)] p-1 transition-all ${
                    serviceModeRequiredHint && !orderServiceMode
                      ? 'border-[var(--mg-warning-border)] ring-2 ring-[var(--mg-warning-bg)]'
                      : 'border-[var(--mg-border)]'
                  }`}
                >
                  {ORDER_SERVICE_OPTIONS.map((opt) => {
                    const selected = orderServiceMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => {
                          setOrderServiceMode(opt.id);
                          setServiceModeRequiredHint(false);
                          if (opt.id !== 'mesa') {
                            setTableArea('');
                            setTableAreaRequiredHint(false);
                          }
                        }}
                        className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition-all ${
                          selected
                            ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] shadow-sm'
                            : 'text-[var(--mg-text-secondary)] hover:bg-[var(--mg-bg-surface)]'
                        }`}
                      >
                        <AppIcon name={opt.icon} size={14} color={selected ? 'var(--mg-brand-contrast)' : undefined} />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {orderServiceMode === 'mesa' && (
                <div>
                  {tableAreaRequiredHint && !tableArea ? (
                    <p className="mb-1 text-[10px] font-bold text-[var(--mg-warning-text)]">ElegÃ­ zona de mesa</p>
                  ) : null}
                  <div
                    role="radiogroup"
                    aria-label="Zona de mesa"
                    className={`grid grid-cols-2 gap-1 rounded-xl border bg-[var(--mg-bg-surface)] p-1 transition-all ${
                      tableAreaRequiredHint && !tableArea
                        ? 'border-[var(--mg-warning-border)] ring-2 ring-[var(--mg-warning-bg)]'
                        : 'border-[var(--mg-border)]'
                    }`}
                  >
                    {MESA_AREA_OPTIONS.map((area) => {
                      const selected = tableArea === area.id;
                      return (
                        <button
                          key={area.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => {
                            setTableArea(area.id);
                            setTableAreaRequiredHint(false);
                          }}
                          className={`flex min-h-[34px] items-center justify-center rounded-lg px-2 text-xs font-bold transition-all ${
                            selected
                              ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] shadow-sm'
                              : 'text-[var(--mg-text-secondary)] hover:bg-[var(--mg-bg-surface)]'
                          }`}
                        >
                          {area.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* MÃ©todo de pago */}
          <div>
            {paymentRequiredHint && !paymentMethod ? (
              <p className="mb-1 text-[10px] font-bold text-[var(--mg-warning-text)]">ElegÃ­ mÃ©todo de pago</p>
            ) : null}
            <div className={`grid gap-1 rounded-xl border bg-[var(--mg-bg-surface)] p-1 transition-all ${
              paymentRequiredHint && !paymentMethod
                ? 'border-[var(--mg-warning-border)] ring-2 ring-[var(--mg-warning-bg)]'
                : 'border-[var(--mg-border)]'
            } ${hasReceivables ? 'grid-cols-2' : 'grid-cols-3'}`}>
              {[
                { id: 'cash', label: 'Efectivo', icon: 'cash' },
                { id: 'qr', label: 'QR', icon: 'qr' },
                { id: 'mixto', label: 'Mixto', icon: 'mixto' },
                ...(hasReceivables ? [{ id: 'fiado', label: 'Fiado', icon: 'fiado' }] : []),
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setPaymentMethod(m.id);
                    setPaymentRequiredHint(false);
                  }}
                  className={`flex min-h-[36px] items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-bold transition-all ${
                    paymentMethod === m.id
                      ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] shadow-sm'
                      : 'text-[var(--mg-text-secondary)] hover:bg-[var(--mg-bg-surface)]'
                  }`}
                >
                  <AppIcon name={m.icon} size={13} color={paymentMethod === m.id ? 'var(--mg-brand-contrast)' : undefined} />
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {!isRestaurantMode && (isWholesaleSector || isLicorBusiness) && (
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-1">
              {[
                { id: 'ticket', label: 'Menor Â· Recibo', icon: 'recibo' },
                { id: 'proforma', label: 'Mayor Â· Proforma', icon: 'paquete' },
              ].map((docOpt) => {
                const active = (isWholesaleSector && saleDocType !== 'ticket' ? 'proforma' : saleDocType) === docOpt.id;
                return (
                  <button
                    key={docOpt.id}
                    type="button"
                    onClick={() => setSaleDocType(docOpt.id)}
                    className={`flex min-h-[32px] items-center justify-center gap-1.5 rounded-lg px-2 text-[11px] font-bold transition-all ${
                      active
                        ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] shadow-sm'
                        : 'text-[var(--mg-text-secondary)] hover:bg-[var(--mg-bg-elevated)]'
                    }`}
                  >
                    <AppIcon name={docOpt.icon} size={13} color={active ? 'var(--mg-brand-contrast)' : undefined} />
                    {docOpt.label}
                  </button>
                );
              })}
            </div>
          )}

          {isRestaurantMode ? (
            <div className="space-y-1.5">
              <div className="grid grid-cols-[1.35fr_1fr_auto] gap-1.5">
                <input
                  type="text"
                  list={`customer-names-${isMobile ? 'm' : 'd'}`}
                  value={typedClientName}
                  onChange={(e) => {
                    const v = e.target.value;
                    setTypedClientName(v);
                    const match = customers.find((c) => (c.name || '').trim().toLowerCase() === v.trim().toLowerCase());
                    if (match) {
                      setSelectedCustomer(match);
                      setTypedClientNit(match.nit || '');
                      setClientPhone(match.phone || '');
                    } else {
                      setSelectedCustomer(null);
                    }
                  }}
                  placeholder="Nombre (opcional)"
                  aria-label="Nombre del cliente"
                  maxLength={60}
                  className="mg-input py-2 text-xs font-medium min-w-0"
                />
                <datalist id={`customer-names-${isMobile ? 'm' : 'd'}`}>
                  {customers.map((c) => (
                    <option key={c.id} value={c.name} />
                  ))}
                </datalist>
                <input
                  type="text"
                  inputMode="numeric"
                  value={typedClientNit}
                  onChange={(e) => setTypedClientNit(e.target.value)}
                  placeholder="NIT / CI"
                  aria-label="NIT o CI"
                  maxLength={20}
                  className="mg-input py-2 text-xs font-medium min-w-0"
                />
                <button
                  type="button"
                  onClick={() => setShowQuickCustomerModal(true)}
                  title="Registrar cliente nuevo"
                  aria-label="Registrar cliente nuevo"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] text-[var(--mg-accent-text)] transition-all hover:brightness-95 active:scale-95"
                >
                  <AppIcon name="agregar" size={14} />
                </button>
              </div>
              <div className="relative">
                <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--mg-text-muted)]">
                  <AppIcon name="texto" size={13} />
                </span>
                <input
                  type="text"
                  value={kitchenNote}
                  onChange={(e) => setKitchenNote(e.target.value)}
                  placeholder="Nota para cocina (opcional, ej: sin ensalada, sin arroz)"
                  aria-label="Nota adicional para cocina"
                  maxLength={160}
                  className="mg-input w-full py-2 pl-8 pr-8 text-xs font-medium min-w-0"
                />
                {kitchenNote ? (
                  <button
                    type="button"
                    onClick={() => setKitchenNote('')}
                    aria-label="Limpiar nota para cocina"
                    className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]"
                  >
                    <AppIcon name="cerrar" size={11} />
                  </button>
                ) : null}
              </div>
              {matchedClientRecord && (
                <div className="flex flex-wrap items-center gap-1.5 px-1">
                  <span className="inline-flex items-center rounded-full border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--mg-success-text)]">
                    {matchedClientOrders > 0 ? `Cliente fiel Â· ${matchedClientOrders} ${matchedClientOrders === 1 ? 'pedido' : 'pedidos'}` : 'Cliente registrado'}
                  </span>
                  {clientBirthday?.isToday && (
                    <span className="inline-flex items-center rounded-full border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-2 py-0.5 text-[10px] font-black text-[var(--mg-gold-text)]">
                      ðŸŽ‚ Â¡CumpleaÃ±os hoy!
                    </span>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              {isCustomClient ? (
                <div className="grid grid-cols-[1.35fr_1fr_auto] gap-1.5">
                  <input
                    type="text"
                    value={typedClientName}
                    onChange={(e) => setTypedClientName(e.target.value)}
                    placeholder="Nombre del cliente"
                    autoFocus
                    className="mg-input py-2 text-xs font-medium min-w-0"
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    value={typedClientNit}
                    onChange={(e) => setTypedClientNit(e.target.value)}
                    placeholder="NIT / CI"
                    aria-label="NIT o CI"
                    maxLength={20}
                    className="mg-input py-2 text-xs font-medium min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() => setIsCustomClient(false)}
                    title="Elegir de la lista"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-xs font-bold text-[var(--mg-text-muted)]"
                  >
                    âœ•
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <select
                    value={selectedCustomer?.id || ''}
                    onChange={(e) => handleClientSelect(e.target.value)}
                    aria-label="Seleccionar cliente"
                    className="mg-input flex-1 min-w-0 py-2 text-xs font-semibold"
                  >
                    <option value="">{isProformaCart ? 'Seleccionar cliente para proformaâ€¦' : 'Sin cliente (consumidor final)'}</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}{c.company_name ? ` Â· ${c.company_name}` : ''}{c.client_type === 'mayorista' ? ' [Mayorista]' : ''}
                      </option>
                    ))}
                    <option value={CUSTOM_CLIENT_VALUE}>+ Escribir nombre rÃ¡pidoâ€¦</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowQuickCustomerModal(true)}
                    title="Registrar cliente completo"
                    aria-label="Registrar cliente nuevo"
                    className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] px-2.5 text-[11px] font-black text-[var(--mg-accent-text)] transition-all hover:brightness-95 active:scale-95"
                  >
                    <AppIcon name="agregar" size={13} /> Nuevo
                  </button>
                </div>
              )}
              {matchedClientRecord && (
                <div className="flex flex-wrap items-center gap-1.5 px-1">
                  <span className="inline-flex items-center rounded-full border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--mg-success-text)]">
                    {matchedClientOrders > 0 ? `Cliente fiel Â· ${matchedClientOrders} ${matchedClientOrders === 1 ? 'compra' : 'compras'}` : 'Cliente registrado'}
                  </span>
                  {matchedClientRecord.nit && (
                    <span className="text-[10px] font-semibold text-[var(--mg-text-muted)]">
                      CI/NIT: {matchedClientRecord.nit}
                    </span>
                  )}
                  {clientBirthday?.isToday && (
                    <span className="inline-flex items-center rounded-full border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-2 py-0.5 text-[10px] font-black text-[var(--mg-gold-text)]">
                      ðŸŽ‚ Â¡CumpleaÃ±os hoy!
                    </span>
                  )}
                </div>
              )}
              {isProformaCart && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={proformaNotes}
                    onChange={(e) => setProformaNotes(e.target.value)}
                    placeholder="Nota / observaciÃ³n en proforma (opcional)"
                    maxLength={140}
                    className="mg-input flex-1 min-w-0 py-1.5 text-xs font-medium"
                  />
                  <button
                    type="button"
                    onClick={handlePreviewCartProforma}
                    title="Imprimir o ver cotizaciÃ³n previa"
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-2.5 text-[11px] font-bold text-[var(--mg-text-secondary)] transition-colors hover:border-[var(--mg-accent-border)] hover:text-[var(--mg-accent-text)]"
                  >
                    <AppIcon name="recibo" size={13} /> Vista previa
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Datos del fiado: contacto y fecha lÃ­mite de pago */}
          {paymentMethod === 'fiado' && (
            <div className="space-y-3 rounded-2xl border border-[var(--mg-warning-border)] bg-[var(--mg-warning-bg)] p-3.5">
              <div className="flex items-start gap-2">
                <AppIcon name="fiado" size={16} color="var(--mg-warning-text)" />
                <p className="text-[11px] font-semibold text-[var(--mg-text-secondary)]">
                  Se registrarÃ¡ una cuenta por cobrar de {formatBs(total, isProformaCart)} a nombre del cliente.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--mg-text-muted)]">
                    TelÃ©fono / WhatsApp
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
                    Fecha lÃ­mite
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

          {/* Promociones aplicadas automÃ¡ticamente */}
          {promoResult.applied.length > 0 && (
            <div className="rounded-2xl border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.12em] text-[var(--mg-success-text)]">
                  <AppIcon name="etiqueta" size={13} color="var(--mg-success-text)" />
                  Promociones aplicadas
                </p>
                <span className="text-sm font-black tabular-nums text-[var(--mg-success-text)]">âˆ’ {formatBs(discountTotal, isProformaCart)}</span>
              </div>
              <ul className="mt-1.5 space-y-1">
                {promoResult.applied.map((entry, idx) => (
                  <li
                    key={`${entry.id}-${idx}`}
                    className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[var(--mg-text-secondary)]"
                  >
                    <span className="truncate">{entry.name}{entry.detail ? ` Â· ${entry.detail}` : ''}</span>
                    <span className="shrink-0 tabular-nums text-[var(--mg-success-text)]">âˆ’ {formatBs(entry.amount, isProformaCart)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Acciones principales */}
          <div className="pt-2">
            <div className="mg-checkout-panel relative overflow-visible rounded-2xl p-4 shadow-[var(--mg-shadow-md)]">
              <ChristmasSnowCap />
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] opacity-60">Total a cobrar</p>
                  <p className="mt-1 text-3xl font-black tracking-tight tabular-nums">{formatBs(total, isProformaCart)}</p>
                  {discountTotal > 0 && (
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold opacity-60 line-through">{formatBs(grossTotal, isProformaCart)}</span>
                      <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-black">
                        Ahorro {formatBs(discountTotal, isProformaCart)}
                      </span>
                    </div>
                  )}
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
                      {isProformaCart ? 'Cobrar Â· Proforma' : 'Cobrar'}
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
    <div className="flex flex-col lg:flex-row lg:h-full overflow-x-clip lg:overflow-hidden relative">
      {/* Columna Izquierda: Listado y BÃºsqueda de Productos */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-x-clip lg:pl-0 lg:pr-4">

        <div className={`p-4 flex-1 flex flex-col min-h-0 ${activeTab === 'venta' ? 'space-y-2' : 'space-y-3'}`}>
          {activeTab === 'venta' && (
            <div className="shrink-0 flex flex-col gap-2.5 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3.5 py-2.5 sm:px-4 shadow-[var(--mg-shadow-sm)] xl:flex-row xl:items-end xl:gap-4">
              <div className="flex min-w-0 items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="xmas-logo-wrap logo-container relative overflow-visible flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)]">
                    <AppIcon name="carrito" size={19} />
                    <ChristmasSantaHat size="sm" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-black tracking-tight text-[var(--mg-brand-text)] sm:text-lg">
                      Nueva venta
                    </h2>
                    <p className="truncate text-[11px] font-medium text-[var(--mg-text-secondary)]">
                      {activeBranch?.name ? `${activeBranch.name} Â· ` : ''}{isRestaurantMode ? 'Busca o toca un plato' : 'Busca, escanea o toca un producto'}
                    </p>
                  </div>
                </div>
                {totalBaseUnits > 0 && (
                  <span className="shrink-0 rounded-full border border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] px-2.5 py-1 text-[11px] font-black text-[var(--mg-accent-text)] lg:hidden">
                    {totalBaseUnits} en carrito
                  </span>
                )}
              </div>
              <div className="flex min-w-0 items-center gap-2 xl:flex-1 xl:justify-center">
                <div className="relative min-w-0 w-full flex-1 xl:max-w-lg">
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={isRestaurantMode ? 'Buscar plato o producto...' : 'Buscar producto, marca o cÃ³digo...'}
                    aria-label={isRestaurantMode ? 'Buscar plato o producto' : 'Buscar producto, marca o cÃ³digo'}
                    className="h-10 w-full rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] pl-3.5 pr-10 text-sm text-[var(--mg-text-primary)] placeholder:text-[var(--mg-text-muted)] transition-colors focus:border-[var(--mg-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--mg-accent-bg)]"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--mg-text-muted)]">
                    <AppIcon name="search" size={17} />
                  </span>
                </div>
                {!isRestaurantMode && scannerEnabled && (
                  <button
                    type="button"
                    onClick={openScanner}
                    title="Escanear cÃ³digo de barras"
                    aria-label="Escanear cÃ³digo de barras"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] shadow-sm transition-all hover:bg-[var(--mg-brand-hover)] active:scale-90"
                  >
                    <AppIcon name="scan" size={20} />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:flex sm:flex-row sm:items-end min-w-0 shrink-0">
                <div ref={categoryDropdownRef} className="relative min-w-0 w-full sm:w-56 xl:w-56">
                  <span className="mb-1 block px-0.5 text-[10px] font-black uppercase tracking-[0.14em] text-[var(--mg-text-muted)]">
                    CategorÃ­a
                  </span>
                  <button
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={categoryDropdownOpen}
                    onClick={() => setCategoryDropdownOpen((open) => !open)}
                    className="flex h-10 sm:h-11 w-full items-center justify-between gap-2 sm:gap-3 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-2.5 sm:px-3.5 text-left shadow-[var(--mg-shadow-sm)] transition-all hover:border-[var(--mg-border-hover)] focus:border-[var(--mg-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--mg-accent-bg)]"
                  >
                    <span className="flex min-w-0 items-center gap-2 sm:gap-2.5">
                      <span className="flex h-6 w-6 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]">
                        <AppIcon
                          name={getCategoryIconName(filterCategory, { isRestaurantMode })}
                          size={15}
                          strokeWidth={1.9}
                        />
                      </span>
                      <span className="truncate text-xs sm:text-[15px] font-bold text-[var(--mg-text-primary)]">
                        {filterCategory === RECENT_CATEGORY
                          ? (isRestaurantMode ? 'MÃ¡s pedidos' : filterCategory)
                          : filterCategory}
                      </span>
                    </span>
                    <span className={`shrink-0 text-[var(--mg-text-muted)] transition-transform ${categoryDropdownOpen ? 'rotate-180' : ''}`}>
                      <AppIcon name="chevronDown" size={16} />
                    </span>
                  </button>

                  {categoryDropdownOpen && (
                    <div
                      role="listbox"
                      aria-label="CategorÃ­as"
                      className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-[55dvh] sm:max-h-72 overflow-y-auto rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-1.5 shadow-[var(--mg-shadow-lg)]"
                    >
                      {filterCategories.map((cat) => {
                        const selected = filterCategory === cat;
                        const label = cat === RECENT_CATEGORY
                          ? (isRestaurantMode ? 'MÃ¡s pedidos' : cat)
                          : cat;
                        return (
                          <button
                            key={cat}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            onClick={() => {
                              setFilterCategory(cat);
                              setCategoryDropdownOpen(false);
                            }}
                            className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${
                              selected
                                ? 'bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]'
                                : 'text-[var(--mg-text-primary)] hover:bg-[var(--mg-bg-elevated)]'
                            }`}
                          >
                            <AppIcon
                              name={getCategoryIconName(cat, { isRestaurantMode })}
                              size={18}
                              strokeWidth={1.9}
                              color={selected ? 'var(--mg-brand-text)' : 'var(--mg-text-secondary)'}
                            />
                            <span className="min-w-0 flex-1 truncate text-[15px] font-semibold sm:text-base">{label}</span>
                            {selected && (
                              <AppIcon name="check" size={16} color="var(--mg-brand-text)" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="shrink-0">
                  <span className="mb-1 block px-0.5 text-[10px] font-black uppercase tracking-[0.14em] text-[var(--mg-text-muted)]">
                    Orden
                  </span>
                  <div
                    role="group"
                    aria-label="Ordenar productos"
                    className="inline-flex h-10 sm:h-11 items-center rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-1"
                  >
                    {[
                      { id: SALES_CATALOG_SORTS.ALPHABETICAL, label: 'Aâ€“Z' },
                      { id: SALES_CATALOG_SORTS.BEST_SELLING, label: 'Top', fullLabel: 'MÃ¡s vendidos' },
                    ].map((opt) => {
                      const active = catalogSort === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          aria-label={opt.fullLabel || opt.label}
                          onClick={() => {
                            setCatalogSort(opt.id);
                            saveSalesCatalogSortLocal(opt.id, businessId);
                          }}
                          className={`h-full rounded-lg px-2 sm:px-2.5 text-[11px] sm:text-xs font-bold whitespace-nowrap transition-all ${
                            active
                              ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] shadow-xs'
                              : 'text-[var(--mg-text-secondary)] hover:text-[var(--mg-text-primary)]'
                          }`}
                        >
                          {opt.fullLabel ? (
                            <>
                              <span className="sm:hidden">{opt.label}</span>
                              <span className="hidden sm:inline">{opt.fullLabel}</span>
                            </>
                          ) : opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'venta' && sellingBlocked && (
            <div className="shrink-0 space-y-2.5 rounded-2xl border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] p-4">
              <p className="text-sm font-black text-[var(--mg-gold-text)]">
                EstÃ¡s en {activeBranch?.name || 'un almacÃ©n'}: aquÃ­ no se vende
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
                        {ordersBranchLabel ? ` Â· ${ordersBranchLabel}` : ''}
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
                      placeholder="Buscar rÃ¡pido..."
                      className="mg-input min-h-[42px] !rounded-xl pl-9 pr-9 text-sm"
                    />
                    {orderSearch ? (
                      <button
                        type="button"
                        onClick={() => setOrderSearch('')}
                        aria-label="Limpiar bÃºsqueda"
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
                    {reportAllowed && (
                      <button
                        type="button"
                        onClick={() => navigate('/ventas?tab=reporte&vista=cambios')}
                        className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3 text-[11px] font-black text-[var(--mg-text-secondary)] transition-colors hover:border-[var(--mg-accent-border)] hover:bg-[var(--mg-accent-bg)] hover:text-[var(--mg-accent-text)] active:scale-95"
                      >
                        <AppIcon name="reportes" size={13} /> Registro de Cambios
                      </button>
                    )}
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
                      <h3 className="text-xs font-black text-[var(--mg-text-primary)]">Pedidos del dÃ­a</h3>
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

                <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
                  {filteredTodayOrders.length === 0 ? (
                    <div className="flex min-h-[320px] flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--mg-border-hover)] bg-[var(--mg-bg-elevated)] px-4 py-8 text-center">
                      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]">
                        <AppIcon name="restaurante" size={24} />
                      </span>
                      <p className="mt-3 text-sm font-black text-[var(--mg-text-primary)]">
                        {todayOrders.length === 0 ? 'AÃºn no hay pedidos hoy' : 'Sin pedidos con ese filtro'}
                      </p>
                      <p className="mt-1 text-[11px] font-semibold leading-relaxed text-[var(--mg-text-muted)]">
                        {todayOrders.length === 0
                          ? 'Cuando cobres el primer pedido aparecerÃ¡ acÃ¡.'
                          : 'ProbÃ¡ con otra bÃºsqueda o cambiÃ¡ el estado.'}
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
                  ) : (
                    <div className="grid grid-cols-1 items-start gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                      {filteredTodayOrders.map((sale) => (
                        <OrderTicketCard
                          key={sale.id}
                          sale={sale}
                          number={saleNumberById[sale.id]}
                          items={itemsBySaleId[sale.id] || []}
                          changesCount={changesBySaleId[sale.id] || 0}
                          selected={selectedOrderId === sale.id}
                          modificationLocked={!canModifySaleByRole(sale, role, nowTick)}
                          paymentMeta={METHOD_META[sale.paymentMethod] || METHOD_META.cash}
                          onSelect={() => setSelectedOrderId((current) => current === sale.id ? null : sale.id)}
                          onCancel={() => openOrderEditor(sale, { cancel: true })}
                          onModify={() => openOrderEditor(sale)}
                          onReceipt={() => navigate(`/recibo/${sale.id}`, { state: { saleNumber: saleNumberById[sale.id] } })}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : activeTab === 'reporte' ? (
            <SalesReportSection
              isCancelledOrderReport={isCancelledOrderReport}
              reportView={reportView}
              onReportViewChange={setReportView}
              canExport={canExport}
              onExport={reportView === 'cambios' ? handleExportBitacora : handleExportSales}
              exportDisabled={
                reportView === 'cambios'
                  ? filteredBitacoraRows.length === 0
                  : reportView === 'ticket'
                    ? reportTickets.length === 0
                    : cashierRows.length === 0
              }
              search={reportProductSearch}
              onSearchChange={setReportProductSearch}
              branches={branches}
              branch={reportBranch}
              onBranchChange={(id) => { setReportBranch(id); setReportCashier('Todos'); }}
              payment={reportPaymentFilter}
              onPaymentChange={setReportPaymentFilter}
              category={reportCategoryFilter}
              onCategoryChange={setReportCategoryFilter}
              categories={categoriesInReportRange}
              isRestaurantMode={isRestaurantMode}
              serviceFilter={reportServiceFilter}
              onServiceFilterChange={setReportServiceFilter}
              orderFilter={reportOrderFilter}
              onOrderFilterChange={setReportOrderFilter}
              isOwner={isOwner}
              cashier={reportCashier}
              onCashierChange={setReportCashier}
              sellers={reportView === 'cambios' ? changeActorsInRange : sellersInRange}
              startDate={reportStartDate}
              endDate={reportEndDate}
              onStartDateChange={setReportStartDate}
              onEndDateChange={setReportEndDate}
              canSeeCosts={canSeeCosts}
              netSales={formatBs(filteredCashierAmount)}
              netSalesHint={filteredCashierCountHint}
              unitsSold={filteredCashierUnits}
              averageTicket={formatBs(filteredCashierSales.length ? filteredCashierAmount / filteredCashierSales.length : 0)}
              profit={formatBs(filteredCashierProfit)}
              changesCount={bitacoraRows.length}
              changesMetrics={{
                edited: bitacoraOrderStats.edited,
                cancelled: bitacoraOrderStats.cancelled,
                totalChanges: filteredBitacoraRows.length,
                netImpact: formatBs(filteredBitacoraStats.net),
              }}
              table={
                reportView === 'cambios'
                  ? renderChangesTable()
                  : reportView === 'ticket'
                    ? renderTicketTable()
                    : renderDetailTable(
                      cashierRows,
                      isCancelledOrderReport
                        ? 'No se encontraron pedidos cancelados en el rango seleccionado.'
                        : reportCashier === 'Todos'
                          ? 'No se encontraron ventas vigentes en el rango seleccionado.'
                          : `Sin ventas vigentes de ${reportCashier} en este perÃ­odo.`,
                      isCancelledOrderReport
                        ? 'Monto cancelado'
                        : reportCashier === 'Todos' ? 'Total del perÃ­odo' : `Total de ${reportCashier}`,
                    )
              }
            />
          ) : activeTab === 'auditoria' ? (
            <div className="flex-1 min-h-0 overflow-y-auto pb-24 lg:pb-6 space-y-4">
              <ReportHeader
                icon={<AppIcon name="recibo" size={21} />}
                title="AuditorÃ­a de ventas"
                subtitle={`${auditTickets.length} ${auditTickets.length === 1 ? 'ticket' : 'tickets'} Â· Total ${formatBs(auditTickets.reduce((sum, t) => sum + t.total, 0))}`}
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
                canChangePayment={(t) => canModifySaleByRole(t.raw || t, role, nowTick)}
                onReprint={handleReprintTicket}
              />
            </div>
          ) : (
          <>
          <div className="flex-1 min-w-0 min-h-0 overflow-y-auto overflow-x-clip pb-36 lg:pb-6">
            {filtered.length > 0 ? (() => {
              const renderProductCardItem = (product, { compactCard = isCompactCatalog, mobileAsListRow = true } = {}) => {
                const options = getSellOptions(product);
                const packOpt = options.find((option) => option.factor > 1);
                const unitOpt = options.find((option) => option.factor === 1);
                const hasPack = !!packOpt;
                const availablePackages = hasPack ? getAvailablePackages(product.stock, packOpt.factor) : 0;
                const usedBase = productUsedBase(product.id);
                const maxed = usedBase >= product.stock;
                const isPortionDish = isPortionMenu(product, options);
                const portionCount = isPortionDish
                  ? cartItems
                    .filter((item) => item.product.id === product.id)
                    .reduce((sum, item) => sum + item.quantity, 0)
                  : 0;
                const unitKey = options[0]?.key;
                const inCart = (unitKey && cart[unitKey] && typeof cart[unitKey].qty === 'number')
                  ? cart[unitKey].qty
                  : (typeof cart[product.id] === 'number' ? cart[product.id] : 0);
                const priceLabel = isPortionDish
                  ? formatPortionRange(options)
                  : hasPack && packOpt
                    ? unitOpt
                      ? `${formatBs(unitOpt.price)} Â· ${formatBs(packOpt.price)}`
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
                    title="Elegir porciÃ³n"
                    aria-label="Elegir porciÃ³n"
                    className="relative flex h-10 sm:h-9 items-center justify-center rounded-xl bg-[var(--mg-brand)] px-3.5 text-xs font-bold text-[var(--mg-brand-contrast)] shadow-sm transition-all hover:bg-[var(--mg-brand-hover)] active:scale-90 disabled:opacity-40"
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
                      âˆ’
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
                const compactDesktopAction = isPortionDish ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPickerProduct(product);
                    }}
                    disabled={maxed}
                    title="Elegir porciÃ³n"
                    aria-label="Elegir porciÃ³n"
                    className="relative flex h-7 items-center justify-center rounded-lg bg-[var(--mg-brand)] px-2.5 text-[11px] font-bold text-[var(--mg-brand-contrast)] shadow-sm transition-all hover:bg-[var(--mg-brand-hover)] active:scale-90 disabled:opacity-40"
                  >
                    Elegir
                    {portionCount > 0 && (
                      <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full border border-[var(--mg-brand-border)] bg-[var(--mg-bg-surface)] px-1 text-[9px] font-black text-[var(--mg-brand-text)] shadow-sm">
                        {portionCount}
                      </span>
                    )}
                  </button>
                ) : inCart > 0 ? (
                  <div
                    className="flex items-center gap-0.5 rounded-full bg-[var(--mg-brand)] p-0.5 shadow-sm"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => removeFromCart(product.id)}
                      className="flex h-6 w-6 items-center justify-center rounded-full bg-white/20 text-sm font-black text-[var(--mg-brand-contrast)] active:scale-90"
                    >
                      âˆ’
                    </button>
                    <span className="min-w-[1.25rem] px-0.5 text-center text-xs font-black tabular-nums text-[var(--mg-brand-contrast)]">{inCart}</span>
                    <button
                      type="button"
                      onClick={() => addToCart(product)}
                      disabled={maxed}
                      className="flex h-6 w-6 items-center justify-center rounded-full bg-white/20 text-sm font-black text-[var(--mg-brand-contrast)] active:scale-90 disabled:opacity-40"
                    >
                      +
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleProductTap(product)}
                    disabled={maxed}
                    aria-label={`Agregar ${product.name}`}
                    className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--mg-brand)] text-base font-black leading-none text-[var(--mg-brand-contrast)] shadow-sm active:scale-90 disabled:opacity-40"
                  >
                    +
                  </button>
                );
                const desktopActionArea = compactCard
                  ? compactDesktopAction
                  : (isPortionDish || inCart > 0 ? actionArea : (
                    <button
                      type="button"
                      onClick={() => handleProductTap(product)}
                      disabled={maxed}
                      aria-label={`Agregar ${product.name}`}
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--mg-brand)] text-xl font-black leading-none text-[var(--mg-brand-contrast)] shadow-sm active:scale-90 disabled:opacity-40"
                    >
                      +
                    </button>
                  ));

                const cardElement = (
                  <ProductCatalogCard
                    product={product}
                    priceLabel={priceLabel}
                    titleMeta={!compactCard && showStock ? (
                      <StockLabel
                        stock={product.stock}
                        minStock={product.minStock}
                        isDish={product.isDish}
                        isAvailable={product.isAvailable}
                        size="inline"
                      />
                    ) : null}
                    metaLabel={compactCard && showStock ? (
                      <StockLabel
                        stock={product.stock}
                        minStock={product.minStock}
                        isDish={product.isDish}
                        isAvailable={product.isAvailable}
                        size="compact"
                      />
                    ) : null}
                    topRightBadge={showStock && hasPack ? (
                      <span className="inline-flex rounded-full bg-[var(--mg-bg-surface)]/80">
                        <span
                          title={`${packOpt.label || 'Paquete'} x${packOpt.factor} Â· ${availablePackages} disponibles`}
                          aria-label={`${availablePackages} ${packOpt.label || 'Paquete'} de ${packOpt.factor} disponibles`}
                          className={`inline-flex items-center rounded-full border border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] font-semibold tabular-nums text-[var(--mg-accent-text)] backdrop-blur-md shadow-sm ${
                            compactCard ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs'
                          }`}
                        >
                          ðŸ“¦ {availablePackages}
                        </span>
                      </span>
                    ) : null}
                    selected={usedBase > 0}
                    disabled={maxed}
                    onSelect={() => handleProductTap(product)}
                    size={compactCard ? 'compact' : 'large'}
                    inlineAction
                    animateLayout={!isCategoryCarousel}
                    actionArea={desktopActionArea}
                  />
                );

                if (!mobileAsListRow) {
                  return cardElement;
                }

                return (
                  <Fragment key={product.id}>
                    {/* Lista para celular */}
                    <div className="sm:hidden">
                      <ProductListRow
                        product={product}
                        subtitle={isPortionDish ? 'ElegÃ­ tu porciÃ³n' : product.unitLabel || 'Unidad'}
                        priceLabel={priceLabel}
                        meta={<ProductAvailabilityMeta product={product} packageOption={packOpt} showStock={showStock} />}
                        selected={usedBase > 0}
                        disabled={maxed}
                        onSelect={() => handleProductTap(product)}
                        actionArea={actionArea}
                      />
                    </div>
                    {/* Tarjetas para desktop */}
                    <div className="hidden sm:block h-full">
                      {cardElement}
                    </div>
                  </Fragment>
                );
              };

              if (isCategoryCarousel) {
                return (
                  <div
                    data-sales-catalog-layout={salesCatalogLayout}
                    data-sales-catalog-view={salesCatalogView}
                    data-sales-catalog-sort={catalogSort}
                    className="min-w-0 space-y-4 py-1"
                  >
                    {categoryRows.map((row) => (
                      <CategoryCarouselRow
                        key={row.key}
                        title={row.title}
                        items={row.items}
                        cartOpen={cartOpen}
                        renderItem={(product) => renderProductCardItem(product, { compactCard: true, mobileAsListRow: false })}
                      />
                    ))}
                  </div>
                );
              }

              return (
                <div
                  data-sales-catalog-layout={salesCatalogLayout}
                  data-sales-catalog-view={salesCatalogView}
                  data-sales-catalog-sort={catalogSort}
                  className={
                    isCompactCatalog
                      ? 'grid grid-cols-1 gap-2 p-1 mg-stagger sm:grid-cols-[repeat(auto-fill,minmax(165px,1fr))] sm:gap-3'
                      : `grid grid-cols-1 gap-2 p-1 mg-stagger sm:grid-cols-2 sm:gap-5 md:grid-cols-3 ${
                        cartOpen ? 'lg:grid-cols-3' : 'lg:grid-cols-4'
                      }`
                  }
                >
                  {filtered.map((product) => renderProductCardItem(product, { compactCard: isCompactCatalog, mobileAsListRow: true }))}
                </div>
              );
            })() : (
              <EmptyState
                icon="paquete"
                title={search
                  ? 'No encontramos ese producto'
                  : filterCategory === RECENT_CATEGORY
                    ? 'TodavÃ­a no hay ventas recientes'
                    : 'Sin productos disponibles'}
                description={!search && filterCategory !== RECENT_CATEGORY ? 'Ve a Inventario para agregar tu primer producto.' : 'Prueba con otra bÃºsqueda o cambia de categorÃ­a.'}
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
            className="absolute right-4 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] shadow-sm transition-colors hover:border-[var(--mg-border-hover)] hover:text-[var(--mg-brand-text)]"
          >
            <AppIcon name="siguiente" size={16} />
          </button>
          {cartItems.length > 0 ? (
            renderCartContent(false)
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-6">
              <ChristmasEmptyCartSanta />
              <EmptyState
                icon="carrito"
                title="Tu carrito estÃ¡ vacÃ­o"
                description={isRestaurantMode ? 'Toca un plato para agregarlo o busca por nombre.' : 'Toca un producto para agregarlo. Puedes escanear su cÃ³digo o buscar por nombre.'}
                className="w-full border-0 bg-transparent px-2 py-0"
              />
            </div>
          )}
        </aside>
      )}

      {/* BotÃ³n flotante del carrito (desktop y mÃ³vil) */}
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
          className={`fixed z-40 bottom-[74px] right-3.5 lg:bottom-6 lg:right-6 flex h-12 w-12 lg:h-14 lg:w-14 items-center justify-center rounded-full bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] shadow-lg transition-all duration-200 hover:bg-[var(--mg-brand-hover)] hover:scale-105 active:scale-95 ${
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

      {/* Modal / Drawer del Carrito (SÃ³lo Mobile) */}
      {showCartModal && (
        <div className="lg:hidden fixed inset-0 bg-black/60 backdrop-blur-[2px] z-50 flex items-end justify-center" onClick={() => setShowCartModal(false)}>
          <div
            className="bg-[var(--mg-bg-surface)] rounded-t-3xl w-full max-w-md shadow-2xl flex flex-col mg-slide-up"
            style={{ maxHeight: '88dvh', paddingBottom: 'env(safe-area-inset-bottom)' }}
            onClick={(e) => e.stopPropagation()}
          >
            {renderCartContent(true)}
          </div>
        </div>
      )}
      </>
      )}

      {/* MODAL DE EDICIÃ“N / CANCELACIÃ“N DE PEDIDO */}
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
          modificationLocked={!canModifySaleByRole(editingOrder, role, nowTick)}
          restaurantMode={isRestaurantMode}
          onClose={closeOrderEditor}
          onSave={handleSaveOrder}
          onCancelOrder={handleCancelOrder}
        />
      )}

      <CheckoutSuccessModal
        sale={showSuccessModal}
        printNotice={printNotice}
        onPrint={handlePrintSuccessSale}
        onClose={closeSuccessModal}
      />

      <PaymentChangeModal
        sale={paymentChangeSale}
        saving={savingPaymentChange}
        onClose={() => setPaymentChangeSale(null)}
        onConfirm={handleConfirmPaymentChange}
      />

      <NoticeModal
        notice={noticeModal}
        onClose={() => setNoticeModal(null)}
      />

      <ConfirmModal
        isOpen={showClearCartConfirm}
        onClose={() => setShowClearCartConfirm(false)}
        onConfirm={() => {
          setCart({});
          setTypedClientName('');
          setTypedClientNit('');
          setSelectedCustomer(null);
          setIsCustomClient(false);
          setPaymentMethod('');
          setOrderServiceMode('');
          setTableArea('');
          setKitchenNote('');
          setPaymentRequiredHint(false);
          setServiceModeRequiredHint(false);
          setTableAreaRequiredHint(false);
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
            <ChristmasHollyBell size={30} className="absolute -top-3 -left-2 z-10" />
            <button
              type="button"
              onClick={() => setShowQrConfirmModal(false)}
              aria-label="Cerrar confirmaciÃ³n de pago"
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

      {/* MODAL SELECTOR DE PRESENTACIÃ“N (unidad / paquete frÃ­o-caliente) */}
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

      {/* MODAL ESCÃNER DE CÃ“DIGOS */}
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
                  <h3 className="font-black text-[var(--mg-text-primary)]">BÃºsqueda por escÃ¡ner</h3>
                  <p className="text-[11px] font-semibold text-[var(--mg-text-muted)]">Apunta al cÃ³digo de barras del producto</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowScanner(false)}
                aria-label="Cerrar escÃ¡ner"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]"
              >
                <AppIcon name="cerrar" size={15} />
              </button>
            </div>

            <div className="flex flex-1 min-h-0 flex-col overflow-hidden p-4">
              <BarcodeScanner fullScreen onScan={handleBarcodeScan} message={scanMsg}>
                <div className="max-h-[18vh] shrink-0 overflow-y-auto rounded-xl bg-[var(--mg-bg-surface)] p-3">
                  <p className="mb-2 text-sm font-black text-[var(--mg-text-primary)]">Ãšltimos escaneados</p>
                  {recentScans.length === 0 ? (
                    <p className="rounded-xl bg-[var(--mg-bg-elevated)] px-3 py-3 text-center text-xs text-[var(--mg-text-muted)]">
                      AÃºn no escaneaste nada. Los productos que agregues saldrÃ¡n aquÃ­.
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

      <CustomerFormModal
        open={showQuickCustomerModal}
        defaultClientType={isWholesaleSector || saleDocType === 'proforma' ? 'mayorista' : 'minorista'}
        allowTypeSwitch={!isRestaurantMode && (isWholesaleSector || isLicorBusiness)}
        isRestaurantMode={isRestaurantMode}
        hasReceivables={hasReceivables}
        onClose={() => setShowQuickCustomerModal(false)}
        onSave={handleQuickCreateCustomer}
      />

    </div>
  );
}

