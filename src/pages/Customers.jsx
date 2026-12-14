import { useState, useEffect, useMemo } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useBusiness } from '../context/BusinessContext';
import {
  getCustomers,
  subscribeToCustomers,
  addCustomer,
  updateCustomer,
  deleteCustomer,
} from '../services/customers';
import { getDebts } from '../services/debts';
import {
  subscribeToSales,
  subscribeToSaleItems,
  isSaleCancelled,
} from '../services/sales';
import { subscribeCashArqueos } from '../services/cashRegister';
import { buildSaleNumberMap } from '../utils/saleNumbers';
import { formatBs, formatBsFlexible } from '../utils/currency';
import { isLicorSector } from '../config/sectorConfig';
import { parseOrderService } from '../utils/orderService';
import {
  buildCustomerFullName,
  doesSaleMatchCustomer,
  extractSaleCustomerName,
  formatProformaCode,
  formatTicketCode,
  getBirthdayStatus,
  isSaleProforma,
  normalizeCustomerText,
  resolveSaleCustomer,
  summarizeSalePackages,
} from '../utils/customerSales';
import { printReceipt } from '../components/Receipt';
import { printSaleProforma } from '../components/SaleProformaPrint';
import CustomerFormModal from '../components/customers/CustomerFormModal';
import SwipeableCard from '../components/SwipeableCard';
import LoadingSpinner from '../components/LoadingSpinner';
import { ConfirmModal } from '../components/settings/ConfirmModal';
import { AppIcon } from '../components/icons';
import { ChristmasSantaHat, ChristmasSnowCap } from '../components/christmas/ChristmasDecorations';

const PAYMENT_LABELS = {
  cash: 'Efectivo',
  qr: 'QR',
  mixto: 'Mixto',
  fiado: 'Crédito / Fiado',
};

function getSaleDate(sale) {
  if (sale?.createdAt?.toDate) return sale.createdAt.toDate();
  const raw = sale?.created_at || sale?.createdAt;
  const d = raw ? new Date(raw) : new Date(NaN);
  return d;
}

function formatDateTime(sale) {
  const d = getSaleDate(sale);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.toLocaleDateString('es-BO', { day: '2-digit', month: 'short', year: 'numeric' })} · ${d.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}`;
}

export default function Customers() {
  const { businessId } = useAuth();
  const { business, settings, sectorConfig, tipoNegocio } = useBusiness();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const hasCustomers = sectorConfig?.features?.customers !== false;
  const isRestaurantMode = !!sectorConfig?.features?.dishes;
  const isWholesaleSector = !!sectorConfig?.features?.wholesale;
  const isLicorBusiness = isLicorSector(tipoNegocio);
  const hasReceivables = !!sectorConfig?.features?.receivables;
  const showProformasFeature = isWholesaleSector || isLicorBusiness;

  const [customers, setCustomers] = useState([]);
  const [debts, setDebts] = useState([]);
  const [sales, setSales] = useState([]);
  const [cashArqueos, setCashArqueos] = useState([]);
  const [saleItems, setSaleItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState(() => {
    const requested = searchParams.get('tab');
    if (requested === 'proformas' && showProformasFeature) return 'proformas';
    if (requested === 'tickets' && !isWholesaleSector) return 'tickets';
    if (requested === 'directorio') return 'directorio';
    return isWholesaleSector ? 'proformas' : 'directorio';
  });
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('todos');
  const [periodFilter, setPeriodFilter] = useState('month');
  const [isSmallScreen, setIsSmallScreen] = useState(() => (
    typeof window !== 'undefined' && window.innerWidth > 0 && window.innerWidth < 640
  ));

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onResize = () => setIsSmallScreen(window.innerWidth > 0 && window.innerWidth < 640);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const [selectedCustomerFilterId, setSelectedCustomerFilterId] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [deletingCustomer, setDeletingCustomer] = useState(null);
  const [previewDoc, setPreviewDoc] = useState(null);

  useEffect(() => {
    const requested = searchParams.get('tab');
    if (requested === 'proformas' && showProformasFeature) {
      setActiveTab('proformas');
      return;
    }
    if (requested === 'tickets' && !isWholesaleSector) {
      setActiveTab('tickets');
      return;
    }
    if (requested === 'directorio') {
      setActiveTab('directorio');
    }
  }, [searchParams, showProformasFeature, isWholesaleSector]);

  useEffect(() => {
    setActiveTab((prev) => {
      if (isWholesaleSector && prev === 'tickets') return 'proformas';
      if (!showProformasFeature && prev === 'proformas') return 'tickets';
      return prev;
    });
  }, [isWholesaleSector, showProformasFeature]);

  useEffect(() => {
    if (!businessId) return undefined;
    let mounted = true;
    setLoading(true);

    Promise.all([
      getCustomers(businessId),
      hasReceivables ? getDebts(businessId).catch(() => []) : Promise.resolve([]),
    ])
      .then(([clis, debtRows]) => {
        if (!mounted) return;
        setCustomers(clis);
        setDebts(Array.isArray(debtRows) ? debtRows : []);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    const unsubCustomers = typeof subscribeToCustomers === 'function'
      ? subscribeToCustomers(businessId, (list) => {
          if (mounted) setCustomers(list);
        })
      : () => {};
    const unsubSales = subscribeToSales(businessId, (list) => {
      if (mounted) setSales(Array.isArray(list) ? list : []);
    });
    const unsubItems = subscribeToSaleItems(businessId, (items) => {
      if (mounted) setSaleItems(Array.isArray(items) ? items : []);
    });
    const unsubArqueos = typeof subscribeCashArqueos === 'function'
      ? subscribeCashArqueos(businessId, (rows) => {
          if (mounted) setCashArqueos(Array.isArray(rows) ? rows : []);
        })
      : () => {};

    return () => {
      mounted = false;
      unsubCustomers?.();
      unsubSales?.();
      unsubItems?.();
      unsubArqueos?.();
    };
  }, [businessId, hasReceivables]);

  const saleNumberById = useMemo(
    () => buildSaleNumberMap(sales, cashArqueos),
    [sales, cashArqueos]
  );

  const itemsBySaleId = useMemo(() => {
    const map = {};
    saleItems.forEach((item) => {
      const sid = item.saleId || item.sale_id;
      if (!sid) return;
      if (!map[sid]) map[sid] = [];
      map[sid].push(item);
    });
    return map;
  }, [saleItems]);

  const pendingByName = useMemo(() => {
    const map = new Map();
    debts
      .filter((d) => d.status === 'pending')
      .forEach((d) => {
        const key = normalizeCustomerText(d.clientName);
        if (!key) return;
        map.set(key, (map.get(key) || 0) + (Number(d.amount) || 0));
      });
    return map;
  }, [debts]);

  const totalPending = useMemo(
    () => Array.from(pendingByName.values()).reduce((sum, v) => sum + v, 0),
    [pendingByName],
  );

  const enrichedSales = useMemo(() => {
    return sales
      .map((sale) => {
        const items = itemsBySaleId[sale.id] || [];
        const pkgSummary = summarizeSalePackages(items);
        const matchedCustomer = resolveSaleCustomer(sale, customers);
        const extractedName = extractSaleCustomerName(sale);
        const displayClientName = matchedCustomer
          ? buildCustomerFullName(matchedCustomer)
          : extractedName;
        const isProforma = isSaleProforma(sale, { isWholesaleSector });
        const saleNum = saleNumberById[sale.id] || null;
        const parsedService = parseOrderService(sale.clientName ?? sale.client_name);
        return {
          sale,
          items,
          pkgSummary,
          matchedCustomer,
          displayClientName,
          hasNamedClient: Boolean(matchedCustomer || extractedName),
          isProforma,
          saleNumber: saleNum,
          ticketCode: formatTicketCode(saleNum, sale.id),
          proformaCode: formatProformaCode(sale.proformaNumber ?? sale.proforma_number, saleNum),
          serviceLabel: parsedService?.serviceLabel || '',
          cancelled: isSaleCancelled(sale),
        };
      })
      .sort((a, b) => getSaleDate(b.sale) - getSaleDate(a.sale));
  }, [sales, itemsBySaleId, customers, isWholesaleSector, saleNumberById]);

  const statsByCustomerId = useMemo(() => {
    const map = new Map();
    customers.forEach((c) => {
      map.set(c.id, { orders: 0, proformas: 0, packages: 0, totalSpent: 0 });
    });
    enrichedSales.forEach((entry) => {
      if (entry.cancelled || !entry.matchedCustomer) return;
      const cur = map.get(entry.matchedCustomer.id);
      if (!cur) return;
      cur.orders += 1;
      if (entry.isProforma) cur.proformas += 1;
      cur.packages += entry.pkgSummary.totalPackages;
      cur.totalSpent += Number(entry.sale.total || 0);
    });
    return map;
  }, [customers, enrichedSales]);

  const inSelectedPeriod = (sale) => {
    if (periodFilter === 'all') return true;
    const d = getSaleDate(sale);
    if (Number.isNaN(d.getTime())) return false;
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (periodFilter === 'day') return d >= startOfToday;
    if (periodFilter === 'week') {
      const startOfWeek = new Date(startOfToday);
      const diff = (startOfWeek.getDay() + 6) % 7;
      startOfWeek.setDate(startOfWeek.getDate() - diff);
      return d >= startOfWeek;
    }
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    return d >= startOfMonth;
  };

  const ticketEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedSales.filter((entry) => {
      if (entry.isProforma) return false;
      if (!entry.hasNamedClient) return false;
      if (!inSelectedPeriod(entry.sale)) return false;
      if (selectedCustomerFilterId) {
        const target = customers.find((c) => c.id === selectedCustomerFilterId);
        if (!target || !doesSaleMatchCustomer(entry.sale, target)) return false;
      }
      if (!q) return true;
      return [
        entry.ticketCode,
        entry.displayClientName,
        entry.matchedCustomer?.nit,
        entry.matchedCustomer?.phone,
        entry.sale.clientNit,
        entry.serviceLabel,
        ...entry.items.map((it) => it.productName || it.product_name),
      ].some((val) => String(val || '').toLowerCase().includes(q));
    });
  }, [enrichedSales, periodFilter, selectedCustomerFilterId, customers, search]);

  const proformaEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedSales.filter((entry) => {
      if (!entry.isProforma) return false;
      if (!inSelectedPeriod(entry.sale)) return false;
      if (selectedCustomerFilterId) {
        const target = customers.find((c) => c.id === selectedCustomerFilterId);
        if (!target || !doesSaleMatchCustomer(entry.sale, target)) return false;
      }
      if (!q) return true;
      return [
        entry.proformaCode,
        entry.displayClientName,
        entry.matchedCustomer?.company_name,
        entry.matchedCustomer?.nit,
        entry.matchedCustomer?.phone,
        entry.sale.clientNit,
        ...entry.pkgSummary.lines.map((l) => `${l.presentationLabel} ${l.productName}`),
      ].some((val) => String(val || '').toLowerCase().includes(q));
    });
  }, [enrichedSales, periodFilter, selectedCustomerFilterId, customers, search]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      const cType = c.client_type === 'mayorista' ? 'mayorista' : 'minorista';
      if (typeFilter !== 'todos' && cType !== typeFilter) return false;
      if (!q) return true;
      return [
        c.name,
        c.first_name,
        c.last_name,
        c.company_name,
        c.nit,
        c.phone,
        c.address,
      ].some((val) => String(val || '').toLowerCase().includes(q));
    });
  }, [customers, typeFilter, search]);

  const kpis = useMemo(() => {
    const activeEntries = enrichedSales.filter((e) => !e.cancelled);
    const proformaActive = activeEntries.filter((e) => e.isProforma);
    const ticketActive = activeEntries.filter((e) => !e.isProforma && e.hasNamedClient);
    const birthdaysThisMonth = customers.filter((c) => getBirthdayStatus(c.birthday)?.isThisMonth).length;
    const birthdaysToday = customers.filter((c) => getBirthdayStatus(c.birthday)?.isToday).length;
    const totalPackagesSold = proformaActive.reduce((sum, e) => sum + e.pkgSummary.totalPackages, 0);
    const proformaRevenue = proformaActive.reduce((sum, e) => sum + Number(e.sale.total || 0), 0);
    const ticketRevenue = ticketActive.reduce((sum, e) => sum + Number(e.sale.total || 0), 0);
    return {
      totalCustomers: customers.length,
      birthdaysThisMonth,
      birthdaysToday,
      proformaCount: proformaActive.length,
      totalPackagesSold,
      proformaRevenue,
      ticketCount: ticketActive.length,
      ticketRevenue,
    };
  }, [customers, enrichedSales]);

  async function handleSaveCustomer(payload) {
    if (editingCustomer) {
      await updateCustomer(editingCustomer.id, payload);
    } else {
      await addCustomer(businessId, payload);
    }
    setCustomers(await getCustomers(businessId));
    setIsModalOpen(false);
    setEditingCustomer(null);
  }

  async function handleConfirmDelete() {
    if (!deletingCustomer) return;
    await deleteCustomer(deletingCustomer.id);
    if (selectedCustomerFilterId === deletingCustomer.id) {
      setSelectedCustomerFilterId('');
    }
    setCustomers(await getCustomers(businessId));
    setDeletingCustomer(null);
  }

  function handlePrintEntry(entry) {
    const { sale, items, matchedCustomer, displayClientName, saleNumber, proformaCode, isProforma } = entry;
    const date = getSaleDate(sale);
    if (isProforma) {
      printSaleProforma({
        business,
        settings,
        proformaNumber: proformaCode,
        saleNumber,
        date,
        clientName: displayClientName || 'Cliente Mayorista',
        companyName: matchedCustomer?.company_name || '',
        clientNit: sale.clientNit || sale.client_nit || matchedCustomer?.nit || '',
        clientPhone: sale.clientPhone || sale.client_phone || matchedCustomer?.phone || '',
        clientAddress: sale.clientAddress || sale.client_address || matchedCustomer?.address || '',
        sellerName: sale.sellerName || sale.seller_name || '',
        paymentMethod: sale.paymentMethod || sale.payment_method || 'cash',
        notes: sale.saleNotes || sale.sale_notes || '',
        items,
        total: Number(sale.total || 0),
        discount: Number(sale.discount_total ?? sale.discountTotal ?? 0),
        montoEfectivo: sale.montoEfectivo ?? sale.monto_efectivo ?? null,
        montoQR: sale.montoQR ?? sale.monto_qr ?? null,
      });
      return;
    }

    printReceipt({
      business,
      settings,
      saleId: sale.id,
      saleNumber,
      items: items.map((it) => ({
        quantity: Number(it.quantity || 0),
        productName: it.presentation ? `${it.productName} · ${it.presentation}` : (it.productName || 'Producto'),
        productBrand: it.productBrand || '',
        price: Number(it.price || 0),
        subtotal: Number(it.subtotal || 0),
      })),
      total: Number(sale.total || 0),
      discount: Number(sale.discount_total ?? sale.discountTotal ?? 0),
      date,
      clientName: sale.clientName || sale.client_name || displayClientName || 'S/N',
      clientNit: sale.clientNit || sale.client_nit || matchedCustomer?.nit || '0',
      sellerName: sale.sellerName || sale.seller_name || '',
      paymentMethod: sale.paymentMethod || sale.payment_method || 'cash',
      montoEfectivo: sale.montoEfectivo ?? sale.monto_efectivo ?? null,
      montoQR: sale.montoQR ?? sale.monto_qr ?? null,
      restaurantMode: isRestaurantMode,
      format: 'thermal',
      isReprint: true,
    });
  }

  function handleSellToCustomer(customer, forceProforma = false) {
    const doc = forceProforma || isWholesaleSector || customer?.client_type === 'mayorista'
      ? 'proforma'
      : 'ticket';
    navigate(`/ventas?tab=venta&cliente=${encodeURIComponent(customer.id)}&doc=${doc}`);
  }

  function openCustomerHistory(customer) {
    setSelectedCustomerFilterId(customer.id);
    if (showProformasFeature && (isWholesaleSector || customer.client_type === 'mayorista')) {
      setActiveTab('proformas');
    } else {
      setActiveTab('tickets');
    }
  }

  if (!hasCustomers) return <Navigate to="/" replace />;
  if (loading) return <LoadingSpinner />;

  const selectedFilterCustomer = selectedCustomerFilterId
    ? customers.find((c) => c.id === selectedCustomerFilterId)
    : null;

  const tabs = isWholesaleSector
    ? [
        { id: 'proformas', label: 'Proformas por Paquetes', badge: kpis.proformaCount, icon: 'paquete' },
        { id: 'directorio', label: 'Directorio de Clientes', badge: kpis.totalCustomers, icon: 'equipo' },
        ...(kpis.ticketCount > 0 ? [{ id: 'tickets', label: 'Ventas por Ticket', badge: kpis.ticketCount, icon: 'recibo' }] : []),
      ]
    : showProformasFeature
      ? [
          { id: 'directorio', label: 'Directorio de Clientes', badge: kpis.totalCustomers, icon: 'equipo' },
          { id: 'tickets', label: 'Pedidos por Ticket', badge: kpis.ticketCount, icon: 'recibo' },
          { id: 'proformas', label: 'Proformas Mayoristas', badge: kpis.proformaCount, icon: 'paquete' },
        ]
      : [
          { id: 'directorio', label: 'Directorio de Clientes', badge: kpis.totalCustomers, icon: 'equipo' },
          { id: 'tickets', label: 'Pedidos por Ticket', badge: kpis.ticketCount, icon: 'recibo' },
        ];

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 p-4 pb-28 mg-fade-in sm:p-5 lg:p-6">
      {/* Encabezado */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5 min-w-0">
          <span className="logo-container relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-accent-text)]">
            <AppIcon name="equipo" size={22} />
            <ChristmasSantaHat size="sm" />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[var(--mg-text-muted)]">
              {isWholesaleSector
                ? 'Agencia Mayorista · Proformas'
                : isRestaurantMode
                  ? 'Restaurante · Clientes y Tickets'
                  : 'Clientes · Minorista y Mayorista'}
            </p>
            <h1 className="truncate text-xl font-black tracking-tight text-[var(--mg-text-primary)] sm:text-2xl">
              {isWholesaleSector ? 'Clientes y Proformas de Venta' : 'Clientes y Pedidos'}
            </h1>
            <p className="mt-0.5 truncate text-xs font-medium text-[var(--mg-text-secondary)]">
              {isWholesaleSector
                ? 'Controla quién compra con el carrito, empaques vendidos e imprime proformas Carta/A4.'
                : 'Registra nombre, apellido, teléfono, carnet y cumpleaños con historial de tickets.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {showProformasFeature && (
            <button
              type="button"
              onClick={() => navigate('/ventas?tab=venta&doc=proforma')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-2xl border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] px-3.5 py-2 text-xs font-extrabold text-[var(--mg-brand-text)] transition-all hover:brightness-95 active:scale-95"
            >
              <AppIcon name="carrito" size={15} />
              Vender con Proforma
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEditingCustomer(null);
              setIsModalOpen(true);
            }}
            className="relative inline-flex min-h-[40px] items-center gap-1.5 rounded-2xl bg-[var(--mg-accent)] px-4 py-2 text-xs font-extrabold text-white shadow-md transition-all hover:bg-[var(--mg-accent-hover)] active:scale-95"
          >
            <ChristmasSnowCap variant="button" />
            <AppIcon name="agregar" size={15} color="#fff" />
            Nuevo cliente
          </button>
        </div>
      </header>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-sm)]">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">
            Clientes registrados
          </p>
          <p className="mt-1 text-2xl font-black tabular-nums text-[var(--mg-text-primary)]">
            {kpis.totalCustomers}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-[var(--mg-text-muted)]">
            Sincronizados con el carrito
          </p>
        </div>

        {isWholesaleSector ? (
          <>
            <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-sm)]">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">
                Proformas emitidas
              </p>
              <p className="mt-1 text-2xl font-black tabular-nums text-[var(--mg-accent-text)]">
                {kpis.proformaCount}
              </p>
              <p className="mt-0.5 text-[11px] font-medium text-[var(--mg-text-muted)]">
                {kpis.totalPackagesSold} cajas / paquetes vendidos
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-sm)]">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">
                Volumen en proformas
              </p>
              <p className="mt-1 text-2xl font-black tabular-nums text-[var(--mg-brand-text)]">
                {formatBsFlexible(kpis.proformaRevenue)}
              </p>
              <p className="mt-0.5 text-[11px] font-medium text-[var(--mg-text-muted)]">
                Ventas por mayor registradas
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-sm)]">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">
                Pedidos por ticket
              </p>
              <p className="mt-1 text-2xl font-black tabular-nums text-[var(--mg-accent-text)]">
                {kpis.ticketCount}
              </p>
              <p className="mt-0.5 text-[11px] font-medium text-[var(--mg-text-muted)]">
                Con recibo térmico 80mm
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-sm)]">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">
                Consumo de clientes
              </p>
              <p className="mt-1 text-2xl font-black tabular-nums text-[var(--mg-brand-text)]">
                {formatBs(kpis.ticketRevenue)}
              </p>
              <p className="mt-0.5 text-[11px] font-medium text-[var(--mg-text-muted)]">
                Acumulado en tickets
              </p>
            </div>
          </>
        )}

        {hasReceivables ? (
          <Link
            to="/cxc"
            className="rounded-2xl border border-[var(--mg-danger-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-sm)] transition-all hover:shadow-md"
          >
            <div className="flex items-center justify-between">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-danger)]">
                Cuentas por cobrar
              </p>
              <AppIcon name="siguiente" size={13} color="var(--mg-danger)" />
            </div>
            <p className="mt-1 text-2xl font-black tabular-nums text-[var(--mg-danger)]">
              {formatBs(totalPending)}
            </p>
            <p className="mt-0.5 text-[11px] font-semibold text-[var(--mg-text-muted)]">
              Ver cobros y fiados
            </p>
          </Link>
        ) : (
          <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-sm)]">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">
              Cumpleaños del mes
            </p>
            <p className="mt-1 text-2xl font-black tabular-nums text-[var(--mg-gold-text)]">
              🎂 {kpis.birthdaysThisMonth}
            </p>
            <p className="mt-0.5 text-[11px] font-medium text-[var(--mg-text-muted)]">
              {kpis.birthdaysToday > 0 ? `¡${kpis.birthdaysToday} cumple años hoy!` : 'Registrados en directorio'}
            </p>
          </div>
        )}
      </div>

      {/* Pestañas y filtros */}
      <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-3 shadow-[var(--mg-shadow-sm)] space-y-3">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label="Secciones de clientes"
            className="inline-flex flex-wrap items-center gap-1 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-1"
          >
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-all ${
                    active
                      ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] shadow-sm'
                      : 'text-[var(--mg-text-secondary)] hover:text-[var(--mg-text-primary)]'
                  }`}
                >
                  <AppIcon name={tab.icon} size={14} color={active ? 'var(--mg-brand-contrast)' : undefined} />
                  <span>{tab.label}</span>
                  <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-black tabular-nums leading-none ${
                    active
                      ? 'bg-white/20 text-[var(--mg-brand-contrast)]'
                      : 'bg-[var(--mg-bg-surface)] text-[var(--mg-text-muted)]'
                  }`}>
                    {tab.badge}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeTab === 'directorio' && showProformasFeature && !isRestaurantMode && (
              <div className="inline-flex items-center rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-0.5">
                {[
                  { id: 'todos', label: 'Todos' },
                  { id: 'minorista', label: 'Menor' },
                  { id: 'mayorista', label: 'Mayor' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTypeFilter(opt.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-all ${
                      typeFilter === opt.id
                        ? 'bg-[var(--mg-bg-surface)] text-[var(--mg-text-primary)] shadow-xs'
                        : 'text-[var(--mg-text-muted)] hover:text-[var(--mg-text-primary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {activeTab !== 'directorio' && (
              <div className="inline-flex items-center rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-0.5">
                {[
                  { id: 'day', label: 'Hoy' },
                  { id: 'week', label: 'Semana' },
                  { id: 'month', label: 'Mes' },
                  { id: 'all', label: 'Todo' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPeriodFilter(opt.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-all ${
                      periodFilter === opt.id
                        ? 'bg-[var(--mg-bg-surface)] text-[var(--mg-text-primary)] shadow-xs'
                        : 'text-[var(--mg-text-muted)] hover:text-[var(--mg-text-primary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            <div className="relative min-w-0 w-full flex-1 sm:w-64 sm:min-w-[220px]">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--mg-text-muted)]">
                <AppIcon name="search" size={15} />
              </span>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  activeTab === 'proformas'
                    ? 'Buscar proforma, cliente o empaque…'
                    : activeTab === 'tickets'
                      ? 'Buscar ticket, cliente o plato…'
                      : 'Buscar por nombre, apellido, carnet o teléfono…'
                }
                className="h-9 w-full rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] pl-9 pr-8 text-xs font-semibold text-[var(--mg-text-primary)] placeholder:text-[var(--mg-text-muted)] focus:border-[var(--mg-accent)] focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[var(--mg-text-muted)] hover:text-[var(--mg-text-primary)]"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        </div>

        {selectedFilterCustomer && activeTab !== 'directorio' && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] px-3 py-2 text-xs">
            <span className="font-bold text-[var(--mg-accent-text)]">
              Mostrando historial de: <b>{buildCustomerFullName(selectedFilterCustomer)}</b>
              {selectedFilterCustomer.nit ? ` · CI/NIT ${selectedFilterCustomer.nit}` : ''}
            </span>
            <button
              type="button"
              onClick={() => setSelectedCustomerFilterId('')}
              className="rounded-lg bg-[var(--mg-bg-surface)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--mg-text-primary)] shadow-xs"
            >
              Ver todos ✕
            </button>
          </div>
        )}
      </div>

      {/* VISTA 1: DIRECTORIO DE CLIENTES */}
      {activeTab === 'directorio' && (
        <div className="space-y-3">
          {filteredCustomers.length === 0 ? (
            <div className="rounded-3xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-10 text-center shadow-[var(--mg-shadow-sm)]">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]">
                <AppIcon name="equipo" size={26} />
              </div>
              <p className="mt-3 text-base font-black text-[var(--mg-text-primary)]">
                {customers.length === 0 ? 'Aún no registraste clientes' : 'Sin resultados para tu búsqueda'}
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs font-medium text-[var(--mg-text-muted)]">
                {customers.length === 0
                  ? (isWholesaleSector
                    ? 'Registra a tus clientes mayoristas para venderles por paquetes en el carrito y emitirles su proforma.'
                    : 'Registra nombre, apellido, teléfono, carnet y cumpleaños para vincular cada pedido por ticket.')
                  : 'Prueba buscando con otro nombre, carnet o número de teléfono.'}
              </p>
              {customers.length === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCustomer(null);
                    setIsModalOpen(true);
                  }}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-2xl bg-[var(--mg-accent)] px-4 py-2.5 text-xs font-extrabold text-white shadow-md"
                >
                  <AppIcon name="agregar" size={14} color="#fff" /> Registrar primer cliente
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {filteredCustomers.map((c) => {
                const fullName = buildCustomerFullName(c);
                const stats = statsByCustomerId.get(c.id) || { orders: 0, proformas: 0, packages: 0, totalSpent: 0 };
                const pending = pendingByName.get(normalizeCustomerText(c.name)) || 0;
                const creditLimit = Number(c.credit_limit ?? c.creditLimit ?? 0);
                const overLimit = creditLimit > 0 && pending > creditLimit;
                const bday = getBirthdayStatus(c.birthday);
                const isMayorista = !isRestaurantMode && (isWholesaleSector || c.client_type === 'mayorista');

                return (
                  <SwipeableCard
                    key={c.id}
                    onEdit={() => {
                      setEditingCustomer(c);
                      setIsModalOpen(true);
                    }}
                    onDelete={() => setDeletingCustomer(c)}
                  >
                    <div className="flex h-full flex-col justify-between gap-3 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-sm)] transition-all hover:border-[var(--mg-border-hover)] hover:shadow-md">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-3">
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] text-base font-black text-[var(--mg-accent-text)]">
                            {(fullName || '?').charAt(0).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h3 className="truncate text-base font-extrabold text-[var(--mg-text-primary)]">
                                {fullName}
                              </h3>
                              {showProformasFeature && !isRestaurantMode && (
                                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-black ${
                                  isMayorista
                                    ? 'border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]'
                                    : 'border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)]'
                                }`}>
                                  {isMayorista ? 'Mayorista · Proforma' : 'Minorista · Ticket'}
                                </span>
                              )}
                              {bday?.isToday && (
                                <span className="rounded-full border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-2 py-0.5 text-[10px] font-black text-[var(--mg-gold-text)]">
                                  🎂 ¡Cumple hoy!
                                </span>
                              )}
                              {bday?.isUpcoming && (
                                <span className="rounded-full border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)]/60 px-2 py-0.5 text-[10px] font-bold text-[var(--mg-gold-text)]">
                                  🎂 En {bday.daysUntil}d
                                </span>
                              )}
                            </div>

                            {c.company_name && (
                              <p className="mt-0.5 truncate text-xs font-bold text-[var(--mg-accent-text)]">
                                {c.company_name}
                              </p>
                            )}

                            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium text-[var(--mg-text-muted)]">
                              {c.nit && <span>🪪 Carnet/NIT: <b className="text-[var(--mg-text-secondary)]">{c.nit}</b></span>}
                              {c.phone && <span>📞 {c.phone}</span>}
                              {bday && <span>🎂 {bday.formatted}</span>}
                              {c.address && <span>📍 {c.address}</span>}
                            </div>

                            {c.notes && (
                              <p className="mt-1.5 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--mg-text-secondary)]">
                                {c.notes}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCustomer(c);
                              setIsModalOpen(true);
                            }}
                            title="Editar cliente"
                            aria-label={`Editar ${fullName}`}
                            className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--mg-text-muted)] transition-colors hover:bg-[var(--mg-bg-elevated)] hover:text-[var(--mg-text-primary)]"
                          >
                            <AppIcon name="editar" size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingCustomer(c)}
                            title="Eliminar cliente"
                            aria-label={`Eliminar ${fullName}`}
                            className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--mg-text-muted)] transition-colors hover:bg-[var(--mg-danger-bg)] hover:text-[var(--mg-danger)]"
                          >
                            <AppIcon name="eliminar" size={15} />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--mg-separator)] pt-2.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="rounded-lg bg-[var(--mg-bg-elevated)] px-2 py-1 font-bold text-[var(--mg-text-secondary)] tabular-nums">
                            {isMayorista
                              ? `${stats.proformas} ${stats.proformas === 1 ? 'proforma' : 'proformas'}${stats.packages > 0 ? ` · ${stats.packages} paq.` : ''}`
                              : `${stats.orders} ${stats.orders === 1 ? 'ticket' : 'tickets'}`}
                          </span>
                          {stats.totalSpent > 0 && (
                            <span className="rounded-lg border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-2 py-1 font-black text-[var(--mg-success-text)] tabular-nums">
                              {formatBs(stats.totalSpent)}
                            </span>
                          )}
                          {pending > 0 && (
                            <span className={`rounded-lg border px-2 py-1 font-black tabular-nums ${
                              overLimit
                                ? 'border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]'
                                : 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]'
                            }`}>
                              Debe {formatBs(pending)}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openCustomerHistory(c)}
                            className="inline-flex items-center gap-1 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--mg-text-primary)] transition-colors hover:border-[var(--mg-accent-border)]"
                          >
                            <AppIcon name="recibo" size={13} />
                            {isMayorista ? 'Proformas' : 'Tickets'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSellToCustomer(c, isMayorista)}
                            className="inline-flex items-center gap-1 rounded-xl bg-[var(--mg-brand)] px-3 py-1.5 text-[11px] font-extrabold text-[var(--mg-brand-contrast)] shadow-xs transition-all hover:bg-[var(--mg-brand-hover)] active:scale-95"
                          >
                            <AppIcon name="carrito" size={13} color="var(--mg-brand-contrast)" />
                            {isMayorista ? 'Armar proforma' : 'Vender'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </SwipeableCard>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VISTA 2: PEDIDOS POR TICKET (AL POR MENOR: RESTAURANTE Y LICORERÍA MINORISTA) */}
      {activeTab === 'tickets' && (
        <div className="overflow-hidden rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] shadow-[var(--mg-shadow-sm)]">
          {ticketEntries.length === 0 ? (
            <div className="p-10 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]">
                <AppIcon name="recibo" size={22} />
              </div>
              <p className="mt-3 text-sm font-black text-[var(--mg-text-primary)]">
                No hay pedidos con cliente en este período
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs font-medium text-[var(--mg-text-muted)]">
                Cuando cobres en el carrito seleccionando o escribiendo el nombre del cliente, cada ticket quedará registrado aquí listo para consultar o reimprimir su recibo.
              </p>
            </div>
          ) : isSmallScreen ? (
            <div className="divide-y divide-[var(--mg-separator)]">
              {ticketEntries.map((entry) => {
                const { sale, items, matchedCustomer, displayClientName, ticketCode, serviceLabel, cancelled } = entry;
                const payKey = sale.paymentMethod || sale.payment_method || 'cash';
                return (
                  <div key={sale.id} className={`p-3.5 space-y-2 ${cancelled ? 'opacity-60' : ''}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-lg border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2 py-0.5 font-mono text-[11px] font-black text-[var(--mg-text-primary)]">
                            {ticketCode}
                          </span>
                          <span className="font-mono text-[10px] text-[var(--mg-text-muted)]">
                            {formatDateTime(sale)}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-sm font-extrabold text-[var(--mg-text-primary)]">{displayClientName || 'Cliente'}</p>
                        {(matchedCustomer?.nit || matchedCustomer?.phone) && (
                          <p className="text-[11px] text-[var(--mg-text-muted)]">
                            {[matchedCustomer?.nit && `CI: ${matchedCustomer.nit}`, matchedCustomer?.phone && `Tel: ${matchedCustomer.phone}`].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 text-sm font-black tabular-nums text-[var(--mg-text-primary)]">
                        {formatBs(sale.total)}
                      </span>
                    </div>
                    {serviceLabel && (
                      <span className="inline-block rounded-md bg-[var(--mg-brand-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--mg-brand-text)]">
                        {serviceLabel}
                      </span>
                    )}
                    <p className="line-clamp-2 text-xs font-medium text-[var(--mg-text-secondary)]">
                      {items.length > 0
                        ? items.map((it) => `${it.quantity}× ${it.productName}${it.presentation ? ` (${it.presentation})` : ''}`).join(', ')
                        : 'Ver recibo'}
                    </p>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        cancelled
                          ? 'bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]'
                          : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)]'
                      }`}>
                        {cancelled ? 'Cancelado' : (PAYMENT_LABELS[payKey] || payKey)}
                      </span>
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc(entry)}
                          className="inline-flex h-8 items-center gap-1 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 text-[11px] font-bold text-[var(--mg-text-secondary)]"
                        >
                          Ver
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePrintEntry(entry)}
                          className="inline-flex h-8 items-center gap-1 rounded-xl bg-[var(--mg-brand)] px-2.5 text-[11px] font-extrabold text-[var(--mg-brand-contrast)] shadow-xs"
                        >
                          <AppIcon name="recibo" size={13} color="var(--mg-brand-contrast)" />
                          Recibo
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead className="border-b border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">
                  <tr>
                    <th className="px-4 py-3">Ticket</th>
                    <th className="px-4 py-3">Fecha y hora</th>
                    <th className="px-4 py-3">Cliente</th>
                    <th className="px-4 py-3">Detalle del pedido</th>
                    <th className="px-4 py-3">Pago</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3 text-right">Recibo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--mg-separator)]">
                  {ticketEntries.map((entry) => {
                    const { sale, items, matchedCustomer, displayClientName, ticketCode, serviceLabel, cancelled } = entry;
                    const payKey = sale.paymentMethod || sale.payment_method || 'cash';
                    return (
                      <tr key={sale.id} className={`transition-colors hover:bg-[var(--mg-bg-elevated)]/40 ${cancelled ? 'opacity-60' : ''}`}>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="rounded-lg border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2 py-1 font-mono text-xs font-black text-[var(--mg-text-primary)]">
                            {ticketCode}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap font-mono text-[11px] text-[var(--mg-text-secondary)]">
                          {formatDateTime(sale)}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-extrabold text-[var(--mg-text-primary)]">{displayClientName || 'Cliente'}</p>
                          <p className="text-[11px] text-[var(--mg-text-muted)]">
                            {[
                              (matchedCustomer?.nit || (sale.clientNit && sale.clientNit !== '0' ? sale.clientNit : '')) && `CI: ${matchedCustomer?.nit || sale.clientNit}`,
                              matchedCustomer?.phone && `Tel: ${matchedCustomer.phone}`,
                            ].filter(Boolean).join(' · ') || 'Al por menor'}
                          </p>
                        </td>
                        <td className="px-4 py-3 max-w-[300px]">
                          {serviceLabel && (
                            <span className="mb-1 inline-block rounded-md bg-[var(--mg-brand-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--mg-brand-text)]">
                              {serviceLabel}
                            </span>
                          )}
                          <p className="line-clamp-2 font-medium text-[var(--mg-text-secondary)]">
                            {items.length > 0
                              ? items.map((it) => `${it.quantity}× ${it.productName}${it.presentation ? ` (${it.presentation})` : ''}`).join(', ')
                              : 'Ver recibo'}
                          </p>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            cancelled
                              ? 'bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]'
                              : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)]'
                          }`}>
                            {cancelled ? 'Cancelado' : (PAYMENT_LABELS[payKey] || payKey)}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-right font-black tabular-nums text-[var(--mg-text-primary)]">
                          {formatBs(sale.total)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPreviewDoc(entry)}
                              title="Ver detalle del ticket"
                              className="inline-flex h-8 items-center gap-1 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 text-[11px] font-bold text-[var(--mg-text-secondary)] hover:text-[var(--mg-text-primary)]"
                            >
                              Ver
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePrintEntry(entry)}
                              title="Imprimir recibo térmico 80mm"
                              className="inline-flex h-8 items-center gap-1 rounded-xl bg-[var(--mg-brand)] px-2.5 text-[11px] font-extrabold text-[var(--mg-brand-contrast)] shadow-xs hover:bg-[var(--mg-brand-hover)]"
                            >
                              <AppIcon name="recibo" size={13} color="var(--mg-brand-contrast)" />
                              Recibo
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* VISTA 3: PROFORMAS POR PAQUETES (MAYORISTAS / AGENCIA DE LICORERÍA) */}
      {activeTab === 'proformas' && (
        <div className="overflow-hidden rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] shadow-[var(--mg-shadow-sm)]">
          {proformaEntries.length === 0 ? (
            <div className="p-10 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]">
                <AppIcon name="paquete" size={22} />
              </div>
              <p className="mt-3 text-sm font-black text-[var(--mg-text-primary)]">
                Todavía no hay proformas emitidas en este período
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs font-medium text-[var(--mg-text-muted)]">
                Arma la venta por paquetes o cajas en el carrito eligiendo al cliente mayorista: aquí quedará registrada quién compró y podrás imprimir su Proforma Carta/A4 cuando quieras.
              </p>
              <button
                type="button"
                onClick={() => navigate('/ventas?tab=venta&doc=proforma')}
                className="mt-4 inline-flex items-center gap-1.5 rounded-2xl bg-[var(--mg-brand)] px-4 py-2.5 text-xs font-extrabold text-[var(--mg-brand-contrast)] shadow-md"
              >
                <AppIcon name="carrito" size={14} color="var(--mg-brand-contrast)" />
                Ir al carrito a vender por proforma
              </button>
            </div>
          ) : isSmallScreen ? (
            <div className="divide-y divide-[var(--mg-separator)]">
              {proformaEntries.map((entry) => {
                const { sale, pkgSummary, matchedCustomer, displayClientName, proformaCode, cancelled } = entry;
                const payKey = sale.paymentMethod || sale.payment_method || 'cash';
                const isFiado = payKey === 'fiado';
                return (
                  <div key={sale.id} className={`p-3.5 space-y-2 ${cancelled ? 'opacity-60' : ''}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] px-2 py-0.5 font-mono text-[11px] font-black text-[var(--mg-accent-text)]">
                            {proformaCode}
                          </span>
                          <span className="font-mono text-[10px] text-[var(--mg-text-muted)]">
                            {formatDateTime(sale)}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-sm font-extrabold text-[var(--mg-text-primary)]">
                          {displayClientName || 'Cliente Mayorista'}
                        </p>
                        {matchedCustomer?.company_name && (
                          <p className="truncate text-[11px] font-bold text-[var(--mg-accent-text)]">
                            {matchedCustomer.company_name}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 text-sm font-black tabular-nums text-[var(--mg-brand-text)]">
                        {formatBsFlexible(sale.total)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {pkgSummary.lines.slice(0, 3).map((line, i) => (
                        <span
                          key={`${sale.id}-m-pkg-${i}`}
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                            line.isPackage
                              ? 'border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]'
                              : 'border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)]'
                          }`}
                        >
                          {line.shortBadge}
                        </span>
                      ))}
                      {pkgSummary.lines.length > 3 && (
                        <span className="rounded-md bg-[var(--mg-bg-elevated)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--mg-text-muted)]">
                          +{pkgSummary.lines.length - 3} más
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-black ${
                        cancelled
                          ? 'border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]'
                          : isFiado
                            ? 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]'
                            : 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]'
                      }`}>
                        {cancelled ? 'Anulada' : (PAYMENT_LABELS[payKey] || 'Contado')}
                      </span>
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc(entry)}
                          className="inline-flex h-8 items-center gap-1 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 text-[11px] font-bold text-[var(--mg-text-secondary)]"
                        >
                          Ver
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePrintEntry(entry)}
                          className="inline-flex h-8 items-center gap-1 rounded-xl bg-[var(--mg-brand)] px-2.5 text-[11px] font-extrabold text-[var(--mg-brand-contrast)] shadow-xs"
                        >
                          <AppIcon name="recibo" size={13} color="var(--mg-brand-contrast)" />
                          Imprimir Proforma
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[840px] text-left text-xs">
                <thead className="border-b border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">
                  <tr>
                    <th className="px-4 py-3">N° Proforma</th>
                    <th className="px-4 py-3">Fecha y hora</th>
                    <th className="px-4 py-3">Cliente comprador</th>
                    <th className="px-4 py-3">Paquetes / Cajas vendidas</th>
                    <th className="px-4 py-3">Condición</th>
                    <th className="px-4 py-3 text-right">Total Bs</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--mg-separator)]">
                  {proformaEntries.map((entry) => {
                    const { sale, pkgSummary, matchedCustomer, displayClientName, proformaCode, cancelled } = entry;
                    const payKey = sale.paymentMethod || sale.payment_method || 'cash';
                    const isFiado = payKey === 'fiado';
                    return (
                      <tr key={sale.id} className={`transition-colors hover:bg-[var(--mg-bg-elevated)]/40 ${cancelled ? 'opacity-60' : ''}`}>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] px-2.5 py-1 font-mono text-xs font-black text-[var(--mg-accent-text)]">
                            {proformaCode}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap font-mono text-[11px] text-[var(--mg-text-secondary)]">
                          {formatDateTime(sale)}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-extrabold text-[var(--mg-text-primary)]">
                            {displayClientName || 'Cliente Mayorista'}
                          </p>
                          <p className="text-[11px] text-[var(--mg-text-muted)]">
                            {[
                              matchedCustomer?.company_name,
                              (matchedCustomer?.nit || (sale.clientNit && sale.clientNit !== '0' ? sale.clientNit : '')) && `NIT/CI: ${matchedCustomer?.nit || sale.clientNit}`,
                              (sale.clientPhone || matchedCustomer?.phone) && `Tel: ${sale.clientPhone || matchedCustomer?.phone}`,
                            ].filter(Boolean).join(' · ') || 'Venta mayorista'}
                          </p>
                        </td>
                        <td className="px-4 py-3 max-w-[320px]">
                          <div className="flex flex-wrap gap-1">
                            {pkgSummary.lines.slice(0, 3).map((line, i) => (
                              <span
                                key={`${sale.id}-pkg-${i}`}
                                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                                  line.isPackage
                                    ? 'border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]'
                                    : 'border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)]'
                                }`}
                              >
                                {line.shortBadge}
                              </span>
                            ))}
                            {pkgSummary.lines.length > 3 && (
                              <span className="rounded-md bg-[var(--mg-bg-elevated)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--mg-text-muted)]">
                                +{pkgSummary.lines.length - 3} más
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-[10px] font-bold text-[var(--mg-text-muted)] tabular-nums">
                            {pkgSummary.totalPackages} {pkgSummary.totalPackages === 1 ? 'empaque' : 'empaques'}
                            {pkgSummary.looseUnits > 0 ? ` + ${pkgSummary.looseUnits} sueltas` : ''}
                            {` · ${pkgSummary.totalBaseUnits} und. físicas`}
                          </p>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-black ${
                            cancelled
                              ? 'border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]'
                              : isFiado
                                ? 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]'
                                : 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]'
                          }`}>
                            {cancelled ? 'Anulada' : (PAYMENT_LABELS[payKey] || 'Contado')}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-right font-black tabular-nums text-sm text-[var(--mg-brand-text)]">
                          {formatBsFlexible(sale.total)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPreviewDoc(entry)}
                              title="Ver detalle de proforma"
                              className="inline-flex h-8 items-center gap-1 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 text-[11px] font-bold text-[var(--mg-text-secondary)] hover:text-[var(--mg-text-primary)]"
                            >
                              Ver
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePrintEntry(entry)}
                              title="Imprimir Proforma en Hoja Carta / A4"
                              className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-[var(--mg-brand)] px-3 text-[11px] font-extrabold text-[var(--mg-brand-contrast)] shadow-xs hover:bg-[var(--mg-brand-hover)] active:scale-95"
                            >
                              <AppIcon name="recibo" size={13} color="var(--mg-brand-contrast)" />
                              Imprimir Proforma
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal Vista Previa de Proforma / Ticket */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Detalle del comprobante"
          onClick={() => setPreviewDoc(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="mg-slide-up flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] shadow-2xl sm:rounded-3xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] px-5 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-lg border border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] px-2 py-0.5 font-mono text-xs font-black text-[var(--mg-accent-text)]">
                    {previewDoc.isProforma ? previewDoc.proformaCode : previewDoc.ticketCode}
                  </span>
                  <h3 className="text-base font-black text-[var(--mg-text-primary)]">
                    {previewDoc.isProforma ? 'Proforma de Venta' : 'Ticket de Venta'}
                  </h3>
                </div>
                <p className="mt-0.5 text-xs font-medium text-[var(--mg-text-muted)]">
                  {previewDoc.displayClientName || 'Cliente'} · {formatDateTime(previewDoc.sale)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-sm font-bold text-[var(--mg-text-muted)]"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto p-5">
              <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-3.5 text-xs sm:grid-cols-4">
                <div>
                  <span className="block text-[10px] font-extrabold uppercase text-[var(--mg-text-muted)]">Cliente</span>
                  <span className="font-bold text-[var(--mg-text-primary)]">{previewDoc.displayClientName || '—'}</span>
                </div>
                <div>
                  <span className="block text-[10px] font-extrabold uppercase text-[var(--mg-text-muted)]">Carnet / NIT</span>
                  <span className="font-bold text-[var(--mg-text-primary)]">
                    {previewDoc.matchedCustomer?.nit || (previewDoc.sale.clientNit !== '0' ? previewDoc.sale.clientNit : '') || '—'}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-extrabold uppercase text-[var(--mg-text-muted)]">Pago</span>
                  <span className="font-bold text-[var(--mg-text-primary)]">
                    {PAYMENT_LABELS[previewDoc.sale.paymentMethod || previewDoc.sale.payment_method] || 'Efectivo'}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-extrabold uppercase text-[var(--mg-text-muted)]">Carga física</span>
                  <span className="font-bold text-[var(--mg-accent-text)]">
                    {previewDoc.pkgSummary.totalPackages > 0
                      ? `${previewDoc.pkgSummary.totalPackages} paq. (${previewDoc.pkgSummary.totalBaseUnits} und.)`
                      : `${previewDoc.pkgSummary.totalBaseUnits} und.`}
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-[var(--mg-border)]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--mg-bg-elevated)] text-[10px] font-extrabold uppercase text-[var(--mg-text-muted)]">
                    <tr>
                      <th className="px-3 py-2.5">Cant.</th>
                      <th className="px-3 py-2.5">Presentación</th>
                      <th className="px-3 py-2.5">Producto</th>
                      <th className="px-3 py-2.5 text-center">Und. totales</th>
                      <th className="px-3 py-2.5 text-right">P. Unit.</th>
                      <th className="px-3 py-2.5 text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--mg-separator)]">
                    {previewDoc.pkgSummary.lines.map((line, i) => (
                      <tr key={i}>
                        <td className="px-3 py-2.5 font-black tabular-nums">{line.quantity}</td>
                        <td className="px-3 py-2.5">
                          <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                            line.isPackage
                              ? 'bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]'
                              : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)]'
                          }`}>
                            {line.presentationLabel}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-bold text-[var(--mg-text-primary)]">{line.productName}</td>
                        <td className="px-3 py-2.5 text-center font-semibold tabular-nums">{line.baseUnits}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          {previewDoc.isProforma ? formatBsFlexible(line.unitPrice) : formatBs(line.unitPrice)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-black tabular-nums">
                          {previewDoc.isProforma ? formatBsFlexible(line.subtotal) : formatBs(line.subtotal)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between rounded-2xl bg-[var(--mg-brand)] px-4 py-3 text-[var(--mg-brand-contrast)]">
                <span className="text-xs font-extrabold uppercase tracking-wider">Total del documento</span>
                <span className="text-xl font-black tabular-nums">
                  {previewDoc.isProforma ? formatBsFlexible(previewDoc.sale.total) : formatBs(previewDoc.sale.total)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] px-5 py-3.5">
              {previewDoc.matchedCustomer && (
                <button
                  type="button"
                  onClick={() => {
                    const c = previewDoc.matchedCustomer;
                    const prof = previewDoc.isProforma;
                    setPreviewDoc(null);
                    handleSellToCustomer(c, prof);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3.5 py-2 text-xs font-bold text-[var(--mg-text-primary)]"
                >
                  <AppIcon name="carrito" size={14} /> Nueva venta a este cliente
                </button>
              )}
              <button
                type="button"
                onClick={() => handlePrintEntry(previewDoc)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--mg-accent)] px-4 py-2 text-xs font-extrabold text-white shadow-md"
              >
                <AppIcon name="recibo" size={14} color="#fff" />
                {previewDoc.isProforma ? 'Imprimir Proforma (Carta/A4)' : 'Imprimir Recibo (80mm)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Crear / Editar Cliente */}
      <CustomerFormModal
        open={isModalOpen}
        customer={editingCustomer}
        defaultClientType={isWholesaleSector ? 'mayorista' : 'minorista'}
        allowTypeSwitch={showProformasFeature && !isRestaurantMode}
        isRestaurantMode={isRestaurantMode}
        hasReceivables={hasReceivables}
        onClose={() => {
          setIsModalOpen(false);
          setEditingCustomer(null);
        }}
        onSave={handleSaveCustomer}
      />

      <ConfirmModal
        isOpen={Boolean(deletingCustomer)}
        title="Eliminar cliente"
        message={deletingCustomer ? `¿Seguro que deseas eliminar a "${buildCustomerFullName(deletingCustomer)}"? Sus ventas históricas conservarán el registro.` : ''}
        confirmText="Sí, eliminar"
        danger
        onConfirm={handleConfirmDelete}
        onClose={() => setDeletingCustomer(null)}
      />
    </div>
  );
}
