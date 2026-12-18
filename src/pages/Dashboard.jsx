import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { useBusiness } from '../context/BusinessContext';
import { subscribeToSales, subscribeToSaleChanges, getSaleItems, getSaleNumber, syncSalesForDate } from '../services/sales';
import { toLocalISODate } from '../utils/dateRanges';
import { belongsToOperationalDay, getExtraSyncDatesForOperationalDay } from '../utils/operationalDay';
import { isSaleOwnedByActor } from '../utils/saleWindow';
import { getProducts, subscribeToProducts, subscribeToReplenishments } from '../services/products';
import { subscribeToExpenses, snoozeExpenseAlert, dismissExpenseAlert } from '../services/expenses';
import { getCashSessions, subscribeCashArqueos, subscribeCashSessions } from '../services/cashRegister';
import { subscribeCajaChica } from '../services/cajaChica';
import { buildFixedExpenseAlerts } from '../services/expenseAlerts';
import { DailyShiftsCard } from '../components/dashboard/DailyShiftsCard';
import { VetRemindersCard } from '../components/dashboard/VetRemindersCard';
import { ExpiryAlert } from '../components/dashboard/ExpiryAlert';
import { getOwners as getVetOwners, getPets as getVetPets, getReminders as getVetReminders, setReminderStatus as setVetReminderStatus } from '../services/vet';
import { FixedExpenseAlerts } from '../components/dashboard/FixedExpenseAlerts';
import { LowStockAlert } from '../components/dashboard/LowStockAlert';
import { PurchasePriceAlerts } from '../components/dashboard/PurchasePriceAlerts';
import { printReceipt } from '../components/Receipt';
import { getPrintAgentConfig, printSaleTickets } from '../services/printAgent';

// Subcomponentes del Dashboard
import { DashboardSkeleton } from '../components/dashboard/DashboardSkeleton';
import { DashboardHeader } from '../components/dashboard/DashboardHeader';
import { MagicMetricCards } from '../components/dashboard/MagicMetricCards';

import { DashboardCharts } from '../components/dashboard/DashboardCharts';

import { QrModal } from '../components/dashboard/QrModal';
import OrderChangesCard from '../components/OrderChangesCard';
import NoticeModal from '../components/NoticeModal';
import { CashierHome } from '../components/CashierHome';
import { OwnerPulse } from '../components/OwnerPulse';
import { useBranches } from '../context/BranchContext';
import { usePlan } from '../hooks/usePlan';
import { useBranchStocks } from '../hooks/useBranchStocks';
import { toStockMap } from '../services/branchStock';
import { palette } from '../design/tokens.js';
import { getExpiryWarningDays } from '../utils/expiry';

function SectionHeader({ title }) {
  return (
    <h2 className="text-[11px] font-black uppercase tracking-[0.14em] text-[var(--mg-text-secondary)] mb-3 flex items-center gap-2">
      <span className="w-1 h-3.5 rounded-full bg-[var(--mg-brand)]" />
      {title}
    </h2>
  );
}

function toSaleDate(value) {
  if (!value) return null;
  const date = typeof value?.toDate === 'function' ? value.toDate() : new Date(value);
  return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null;
}

export default function Dashboard() {
  const { businessId, user, role, sellerName, isLocalCashier } = useAuth();
  const isOwner = role === 'owner';
  const { business, settings, sectorConfig, tipoNegocio } = useBusiness();
  // Restaurante: sin compras ni vencimientos en el inicio.
  const isRestaurantMode = !!sectorConfig?.features?.dishes;
  const isVetMode = !!sectorConfig?.features?.veterinary;
  // El dueÃ±o puede ocultar existencias y alertas de stock desde Ajustes.
  const showStock = sectorConfig?.features?.stock !== false;
  const expiryWarningDays = getExpiryWarningDays(sectorConfig);
  const navigate = useNavigate();
  // Todo el contenido del inicio siempre visible: sin anuncios de planes.

  // Estados
  const [todayISO, setTodayISO] = useState(() => toLocalISODate(new Date()));
  const [selectedDate, setSelectedDate] = useState(() => toLocalISODate(new Date()));
  const [loadingSelectedDay, setLoadingSelectedDay] = useState(false);
  const [daySyncVersion, setDaySyncVersion] = useState(0);
  const [allSales, setAllSales] = useState([]);
  const [orderChanges, setOrderChanges] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);

  const [showQr, setShowQr] = useState(false);
  const [salesItemsMap, setSalesItemsMap] = useState({});
  const [printingSaleId, setPrintingSaleId] = useState(null);
  const [replenishments, setReplenishments] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [cashSessions, setCashSessions] = useState([]);
  const [cashArqueos, setCashArqueos] = useState([]);
  const [cajaChica, setCajaChica] = useState([]);
  const [alertBusyId, setAlertBusyId] = useState(null);
  const [vetReminders, setVetReminders] = useState([]);
  const [vetPets, setVetPets] = useState([]);
  const [vetOwners, setVetOwners] = useState([]);

  const effectiveSelectedDate = isOwner ? selectedDate : todayISO;
  const isSelectedToday = effectiveSelectedDate === todayISO;

  useEffect(() => {
    const syncToday = () => {
      const nextToday = toLocalISODate(new Date());
      setTodayISO((prevToday) => {
        if (prevToday !== nextToday) {
          setSelectedDate((prevSel) => (prevSel === prevToday ? nextToday : prevSel));
        }
        return nextToday;
      });
    };
    const timer = window.setInterval(syncToday, 60000);
    document.addEventListener('visibilitychange', syncToday);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', syncToday);
    };
  }, []);

  // Carga de datos iniciales y suscripciones en tiempo real
  useEffect(() => {
    if (!businessId) return;

    const unsubSales = subscribeToSales(businessId, (sales) => {
      setAllSales(sales);
    });
    const unsubOrderChanges = subscribeToSaleChanges(businessId, setOrderChanges);

    Promise.allSettled([
      getProducts(businessId),
    ])
      .then(([prods]) => {
        if (prods.status === 'fulfilled') setProducts(prods.value);
      })
      .finally(() => setLoading(false));

    const handleSynced = (event) => {
      if (event?.detail?.businessId && event.detail.businessId !== businessId) return;
      setDaySyncVersion((v) => v + 1);
      getProducts(businessId).then(setProducts).catch(() => {});
    };
    window.addEventListener('tuganancia-cache-synced', handleSynced);

    return () => {
      unsubSales();
      unsubOrderChanges();
      window.removeEventListener('tuganancia-cache-synced', handleSynced);
    };
  }, [businessId]);

  useEffect(() => {
    if (!businessId || !isVetMode) {
      setVetReminders([]);
      setVetPets([]);
      setVetOwners([]);
      return undefined;
    }
    let alive = true;
    Promise.allSettled([
      getVetReminders(businessId),
      getVetPets(businessId),
      getVetOwners(businessId),
    ]).then(([remRes, petRes, ownerRes]) => {
      if (!alive) return;
      if (remRes.status === 'fulfilled') setVetReminders(remRes.value);
      if (petRes.status === 'fulfilled') setVetPets(petRes.value);
      if (ownerRes.status === 'fulfilled') setVetOwners(ownerRes.value);
    });
    return () => { alive = false; };
  }, [businessId, isVetMode]);

  useEffect(() => {
    if (!businessId || !isOwner) {
      setLoadingSelectedDay(false);
      return undefined;
    }
    let active = true;
    if (!isSelectedToday) setLoadingSelectedDay(true);
    const extraDates = getExtraSyncDatesForOperationalDay({
      selectedDate: effectiveSelectedDate,
      cashSessions,
    });
    const datesToSync = [effectiveSelectedDate, ...extraDates];
    Promise.all(datesToSync.map((dateStr) => syncSalesForDate(businessId, dateStr)))
      .then((results) => {
        if (active && results.some(Boolean)) setDaySyncVersion((v) => v + 1);
      })
      .catch((err) => {
        console.warn('No se pudieron cargar ventas del dÃ­a:', err);
      })
      .finally(() => {
        if (active) setLoadingSelectedDay(false);
      });
    return () => { active = false; };
  }, [businessId, isOwner, isSelectedToday, effectiveSelectedDate, cashSessions]);

  // Productos en vivo: el resumen y las alertas de stock reaccionan
  // a ventas y ediciones sin recargar la pantalla.
  useEffect(() => {
    if (!businessId) return;
    const unsubProducts = subscribeToProducts(businessId, (prods) => {
      setProducts(prods);
    });
    const unsubReps = subscribeToReplenishments(businessId, (reps) => {
      setReplenishments(reps);
    });
    const unsubExpenses = subscribeToExpenses(businessId, (list) => {
      setExpenses(list);
    });
    const unsubCashSessions = subscribeCashSessions(businessId, setCashSessions);
    const unsubCashArqueos = subscribeCashArqueos(businessId, setCashArqueos);
    const unsubCajaChica = subscribeCajaChica(businessId, setCajaChica);
    getCashSessions(businessId, { fresh: true }).then(setCashSessions).catch(() => {});
    return () => {
      unsubProducts();
      unsubReps();
      unsubExpenses();
      unsubCashSessions();
      unsubCashArqueos();
      unsubCajaChica();
    };
  }, [businessId]);

  // Sede del Inicio: filtra todo el dÃ­a (resumen, anÃ¡lisis, en vivo).
  const { branches } = useBranches();
  const { can } = usePlan();
  const canBranches = can('branches');
  const [homeBranch, setHomeBranch] = useState('all');
  const mainBranchId = branches.find((b) => b.isMain)?.id || branches[0]?.id || null;
  const saleBranchId = (s) => s.branchId || s.branch_id || mainBranchId;

  const selectedDaySales = useMemo(
    () => allSales.filter((s) => belongsToOperationalDay({
      timestamp: s.createdAt ?? s.created_at,
      branchId: s.branchId || s.branch_id || mainBranchId,
      selectedDate: effectiveSelectedDate,
      cashSessions,
      mainBranchId,
    })),
    [allSales, effectiveSelectedDate, cashSessions, mainBranchId]
  );

  // Ventas vigentes: las canceladas no cuentan en totales, grÃ¡ficos ni reportes.
  const activeTodaySales = useMemo(
    () => selectedDaySales.filter((s) => s.status !== 'cancelled'),
    [selectedDaySales]
  );

  // Ventas visibles segÃºn rol (dueÃ±o ve todas, cajero solo las suyas)
  const visibleSales = useMemo(() => (
    isOwner
      ? activeTodaySales
      : activeTodaySales.filter((s) => isSaleOwnedByActor(s, { userId: user?.uid, sellerName, isLocalCashier }))
  ), [isOwner, activeTodaySales, user?.uid, sellerName, isLocalCashier]);

  const todayOrderChanges = useMemo(() => (
    orderChanges.filter((change) => belongsToOperationalDay({
      timestamp: change.createdAt ?? change.created_at,
      branchId: change.branchId || change.branch_id || mainBranchId,
      selectedDate: effectiveSelectedDate,
      cashSessions,
      mainBranchId,
    }))
  ), [orderChanges, effectiveSelectedDate, cashSessions, mainBranchId]);

  const daySales = useMemo(() => {
    if (!isOwner || homeBranch === 'all') return visibleSales;
    return visibleSales.filter((s) => saleBranchId(s) === homeBranch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleSales, homeBranch, mainBranchId, isOwner]);

  // Pedidos visibles en Inicio: mismas ventas y sede que el resto del resumen.
  const homeOrderSales = useMemo(() => {
    if (!isRestaurantMode) return [];
    return (isOwner
      ? selectedDaySales
      : selectedDaySales.filter((s) => isSaleOwnedByActor(s, { userId: user?.uid, sellerName, isLocalCashier })))
      .filter((s) => !isOwner || homeBranch === 'all' || saleBranchId(s) === homeBranch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRestaurantMode, isOwner, selectedDaySales, user?.uid, sellerName, isLocalCashier, homeBranch, mainBranchId]);

  const homeOrderChanges = useMemo(() => {
    const ids = new Set(homeOrderSales.map((sale) => sale.id));
    return todayOrderChanges.filter((change) => ids.has(change.saleId || change.sale_id));
  }, [homeOrderSales, todayOrderChanges]);

  // Ãtems solo de las ventas del dÃ­a/sede visible
  const scopedItemsMap = useMemo(() => {
    const ids = new Set(daySales.map((s) => s.id));
    const out = {};
    Object.entries(salesItemsMap).forEach(([sid, items]) => {
      if (ids.has(sid)) out[sid] = items;
    });
    return out;
  }, [salesItemsMap, daySales]);

  // Stock bajo: por sede si hay filtro, si no el global
  const branchStockRows = useBranchStocks(businessId, mainBranchId);
  const branchStockMap = useMemo(() => toStockMap(branchStockRows), [branchStockRows]);



  // Cargar los Ã­tems de cada venta visible (grÃ¡ficos)
  useEffect(() => {
    if (!businessId || daySales.length === 0) return;
    let alive = true;
    daySales.forEach((sale) => {
      if (daySyncVersion === 0 && Array.isArray(salesItemsMap[sale.id]) && salesItemsMap[sale.id].length > 0) return;
      getSaleItems(businessId, sale.id)
        .then((items) => {
          if (!alive) return;
          setSalesItemsMap((prev) => {
            const existing = prev[sale.id];
            if (existing && existing.length === items.length && (items.length === 0 || existing[0]?.id === items[0]?.id)) {
              return prev;
            }
            return { ...prev, [sale.id]: items };
          });
        })
        .catch(console.error);
    });
    return () => { alive = false; };
  }, [daySales, businessId, daySyncVersion]);

  const {
    categorySalesChartData,
    subcategorySalesChartData,
    allSoldProducts,
    productsBySubcategory,
  } = useMemo(() => {
    const productsById = new Map();
    const productsByName = new Map();
    products.forEach((p) => {
      if (p?.id) productsById.set(p.id, p);
      const normName = String(p?.name || '').trim().toLowerCase();
      if (normName && !productsByName.has(normName)) productsByName.set(normName, p);
    });

    const colors = [
      palette.action[600],
      palette.amber[500] || palette.amber[400],
      '#0ea5e9',
      palette.red[600],
      '#8b5cf6',
      palette.brand[600],
      '#14b8a6',
      '#f97316',
      palette.emerald[400],
      palette.neutral[400],
    ];

    const categoryMap = {};
    const resolvedItems = [];

    Object.values(scopedItemsMap).flat().forEach((item) => {
      const product =
        productsById.get(item.productId || item.product_id)
        || productsByName.get(String(item.productName || item.product_name || '').trim().toLowerCase())
        || null;
      const cat = String(item.category || product?.category || 'Otros').trim() || 'Otros';
      const rawSub = String(item.subcategory || product?.subcategory || '').trim();
      const val = Number(item.subtotal || 0);
      const factor = Number(item.presentation_factor ?? item.presentationFactor ?? 1);
      const units = Number(item.quantity || 0) * factor;
      const prodName = String(item.productName || item.product_name || product?.name || 'Desconocido').trim() || 'Desconocido';
      const image = item.image_url || product?.image_url || product?.imageUrl || '';

      if (!categoryMap[cat]) {
        categoryMap[cat] = { value: 0, subs: {} };
      }
      categoryMap[cat].value += val;
      categoryMap[cat].subs[rawSub] = (categoryMap[cat].subs[rawSub] || 0) + val;

      resolvedItems.push({ cat, rawSub, prodName, units, val, image });
    });

    const catHasNamedSub = {};
    const sortedCategories = Object.entries(categoryMap)
      .map(([label, data]) => {
        const subEntries = Object.entries(data.subs);
        const hasNamedSub = subEntries.some(([k]) => k !== '');
        catHasNamedSub[label] = hasNamedSub;
        const subcategories = hasNamedSub
          ? subEntries
            .map(([subKey, subVal]) => ({
              label: subKey || 'Sin subcategorÃ­a',
              value: subVal,
              category: label,
            }))
            .sort((a, b) => b.value - a.value)
          : [];
        return { label, value: data.value, subcategories };
      })
      .sort((a, b) => b.value - a.value);

    const subRows = [];
    sortedCategories.forEach((catEntry) => {
      if (catEntry.subcategories.length > 0) {
        catEntry.subcategories.forEach((sub) => {
          subRows.push({
            key: `${catEntry.label}::${sub.label}`,
            label: sub.label,
            category: catEntry.label,
            value: sub.value,
          });
        });
      } else {
        subRows.push({
          key: `${catEntry.label}::${catEntry.label}`,
          label: catEntry.label,
          category: catEntry.label,
          value: catEntry.value,
        });
      }
    });
    subRows.sort((a, b) => b.value - a.value);

    const subColorByKey = new Map();
    const subcategoryData = subRows.map((row, idx) => {
      const color = colors[idx % colors.length];
      subColorByKey.set(row.key, color);
      return {
        key: row.key,
        label: row.label,
        category: row.category,
        value: row.value,
        color,
      };
    });

    const categoryData = sortedCategories.map((catEntry, idx) => ({
      label: catEntry.label,
      value: catEntry.value,
      color: colors[idx % colors.length],
      subcategories: catEntry.subcategories.map((sub, subIdx) => ({
        ...sub,
        color: subColorByKey.get(`${catEntry.label}::${sub.label}`) || colors[subIdx % colors.length],
      })),
    }));

    const globalProductsMap = {};
    const subProductsMap = {};

    resolvedItems.forEach(({ cat, rawSub, prodName, units, val, image }) => {
      const subLabel = catHasNamedSub[cat] ? (rawSub || 'Sin subcategorÃ­a') : cat;
      const subKey = `${cat}::${subLabel}`;

      if (!globalProductsMap[prodName]) {
        globalProductsMap[prodName] = { label: prodName, value: 0, revenue: 0, image: '', subcategory: subLabel };
      }
      globalProductsMap[prodName].value += units;
      globalProductsMap[prodName].revenue += val;
      if (!globalProductsMap[prodName].image && image) globalProductsMap[prodName].image = image;

      if (!subProductsMap[subKey]) subProductsMap[subKey] = {};
      if (!subProductsMap[subKey][prodName]) {
        subProductsMap[subKey][prodName] = { label: prodName, value: 0, revenue: 0, image: '', subcategory: subLabel };
      }
      subProductsMap[subKey][prodName].value += units;
      subProductsMap[subKey][prodName].revenue += val;
      if (!subProductsMap[subKey][prodName].image && image) subProductsMap[subKey][prodName].image = image;
    });

    const sortProducts = (list) => list.sort((a, b) => (b.value - a.value) || (b.revenue - a.revenue));
    const allProductsList = sortProducts(Object.values(globalProductsMap));
    const productsBySubKey = Object.fromEntries(
      Object.entries(subProductsMap).map(([k, prodMap]) => [k, sortProducts(Object.values(prodMap))])
    );

    return {
      categorySalesChartData: categoryData,
      subcategorySalesChartData: subcategoryData,
      allSoldProducts: allProductsList,
      productsBySubcategory: productsBySubKey,
    };
  }, [scopedItemsMap, products]);

  // Tendencia por media hora (48 franjas)
  const hourlyTrendData = useMemo(() => {
    const trend = Array.from({ length: 48 }, (_, i) => ({
      slot: i,
      label: `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 === 0 ? '00' : '30'}`,
      total: 0,
    }));

    daySales.forEach((s) => {
      if (!s.createdAt) return;
      const d = s.createdAt.toDate ? s.createdAt.toDate() : new Date(s.createdAt);
      const slot = d.getHours() * 2 + (d.getMinutes() >= 30 ? 1 : 0);
      if (trend[slot]) {
        trend[slot].total += s.total || 0;
      }
    });

    return trend;
  }, [daySales]);

  // Productos que necesitan reposiciÃ³n (de la sede elegida si hay filtro)
  const lowStock = useMemo(() => {
    if (isOwner && homeBranch !== 'all' && branchStockRows.length > 0) {
      const byId = Object.fromEntries(products.map((p) => [p.id, p]));
      return branchStockRows
        .filter((r) => r.branch_id === homeBranch)
        .map((r) => {
          const p = byId[r.product_id];
          if (!p) return null;
          return { ...p, stock: Number(r.stock || 0) };
        })
        .filter((p) => p && p.stock <= (p.minStock || 5));
    }
    return products.filter((p) => p.stock <= (p.minStock || 5));
  }, [products, homeBranch, branchStockRows, isOwner]);

  // Pagos fijos con aviso activo, segÃºn la sede elegida en Inicio.
  const fixedAlerts = useMemo(() => {
    const scoped = !isOwner || homeBranch === 'all'
      ? expenses
      : expenses.filter((e) => (e.branch_id || mainBranchId) === homeBranch);
    return buildFixedExpenseAlerts(scoped);
  }, [expenses, isOwner, homeBranch, mainBranchId]);

  // Totales por mÃ©todo de pago (con soporte para mixtos)
  const totalQr = daySales.reduce((sum, s) => {
    if (s.paymentMethod === 'qr') return sum + (s.total || 0);
    if (s.paymentMethod === 'mixto') return sum + (s.montoQR || 0);
    return sum;
  }, 0);

  const totalCash = daySales.reduce((sum, s) => {
    if (s.paymentMethod === 'cash') return sum + (s.total || 0);
    if (s.paymentMethod === 'mixto') return sum + (s.montoEfectivo || 0);
    if (s.paymentMethod !== 'qr' && s.paymentMethod !== 'mixto' && s.paymentMethod !== 'fiado') {
      return sum + (s.total || 0);
    }
    return sum;
  }, 0);

  const totalHoy = totalCash + totalQr;
  const paidSalesCount = daySales.filter((s) => s.paymentMethod !== 'fiado').length;

  const isSelectedDay = (d, itemBranchId = null) => {
    if (!(d instanceof Date) || Number.isNaN(d.getTime())) return false;
    return belongsToOperationalDay({
      timestamp: d,
      branchId: itemBranchId || mainBranchId,
      selectedDate: effectiveSelectedDate,
      cashSessions,
      mainBranchId,
    });
  };

  // Compras de hoy (reposiciones del dÃ­a)
  const comprasHoy = useMemo(() => {
    const list = replenishments.filter((r) => {
      const d = toSaleDate(r.createdAt ?? r.created_at);
      return isSelectedDay(d, r.branchId || r.branch_id);
    });
    return {
      count: list.length,
      total: list.reduce((s, r) => s + Number(r.totalCost ?? r.total_cost ?? 0), 0),
    };
  }, [replenishments, effectiveSelectedDate, cashSessions, mainBranchId]);

  // Costo de lo vendido hoy (para la ganancia del dÃ­a)
  const cogsHoy = useMemo(() => (
    Object.values(scopedItemsMap).flat().reduce((sum, it) => {
      const cost = it.supplier_price ?? it.supplierPrice ?? null;
      if (cost === null || cost === undefined) return sum;
      const factor = Number(it.presentation_factor ?? it.presentationFactor ?? 1);
      return sum + Number(cost) * Number(it.quantity || 0) * factor;
    }, 0)
  ), [scopedItemsMap]);

  // Gastos de hoy (de la sede elegida; viejos sin sede van a la principal)
  const gastosHoy = useMemo(() => (
    expenses
      .filter((e) => {
        const d = toSaleDate(e.createdAt ?? e.created_at);
        if (!isSelectedDay(d, e.branch_id || e.branchId)) return false;
        if (!isOwner || homeBranch === 'all') return true;
        return (e.branch_id || mainBranchId) === homeBranch;
      })
      .reduce((s, e) => s + Number(e.amount || 0), 0)
  ), [expenses, isOwner, homeBranch, mainBranchId, effectiveSelectedDate, cashSessions]);

  // Ganancia del dÃ­a = ventas âˆ’ costo âˆ’ gastos
  const gananciaHoy = totalHoy - cogsHoy - gastosHoy;
  const margenHoy = totalHoy > 0 ? (gananciaHoy / totalHoy) * 100 : 0;

  // Control de vencimientos: lo vencido y lo que vence dentro del plazo del rubro.
  const expirySummary = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const nearest = {};
    replenishments.forEach((r) => {
      if (!r.productId || !r.expiryDate) return;
      const d = new Date(`${r.expiryDate}T00:00:00`);
      if (!nearest[r.productId] || d < nearest[r.productId]) nearest[r.productId] = d;
    });
    products.forEach((p) => {
      if (!p.expiryDate) return;
      const d = new Date(`${p.expiryDate}T00:00:00`);
      if (Number.isNaN(d.getTime())) return;
      if (!nearest[p.id] || d < nearest[p.id]) nearest[p.id] = d;
    });
    const byId = Object.fromEntries(products.map((p) => [p.id, p]));
    const rows = Object.entries(nearest)
      .map(([pid, date]) => {
        const p = byId[pid];
        if (!p) return null;
        const daysLeft = Math.ceil((date - today) / (1000 * 60 * 60 * 24));
        // Stock de la sede filtrada; global si se ve consolidado.
        const stock = (isOwner && homeBranch !== 'all' && branchStockRows.length > 0)
          ? Number(branchStockMap.get(`${homeBranch}:${pid}`) ?? 0)
          : Number(p.stock || 0);
        return { productId: pid, name: p.name, stock, date, daysLeft };
      })
      .filter(Boolean)
      .filter((r) => r.daysLeft <= expiryWarningDays)
      // Con sede filtrada: solo lo que realmente hay en esa sede.
      .filter((r) => homeBranch === 'all' || !isOwner || r.stock > 0)
      .sort((a, b) => a.date - b.date);
    return {
      expired: rows.filter((r) => r.daysLeft < 0).length,
      soon: rows.filter((r) => r.daysLeft >= 0).length,
      items: rows,
    };
  }, [replenishments, products, homeBranch, branchStockRows, branchStockMap, isOwner, expiryWarningDays]);

  // Handlers
  async function handleReimprint(sale) {
    setPrintingSaleId(sale.id);
    try {
      const [items, saleNumber] = await Promise.all([
        getSaleItems(businessId, sale.id),
        getSaleNumber(businessId, sale.id).catch(() => null),
      ]);
      const date = sale.createdAt?.toDate ? sale.createdAt.toDate() : new Date();
      const printItems = items.map((it) => ({
        ...it,
        presentation: it.presentation || '',
        productName: it.productName || 'Producto',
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
            total: sale.total,
            discountTotal: Number(sale.discountTotal ?? sale.discount_total ?? 0),
            date,
            clientName: sale.clientName || 'S/N',
            clientNit: sale.clientNit || '0',
            sellerName: sale.sellerName || '',
            paymentMethod: sale.paymentMethod || 'cash',
            montoRecibido: sale.montoRecibido,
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
        business,
        settings,
        saleId: sale.id,
        saleNumber,
        items: receiptItems,
        total: sale.total,
        discount: Number(sale.discountTotal ?? sale.discount_total ?? 0),
        date,
        clientName: sale.clientName || 'S/N',
        clientNit: sale.clientNit || '0',
        sellerName: sale.sellerName || '',
        paymentMethod: sale.paymentMethod || 'cash',
        montoRecibido: sale.montoRecibido,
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
    } catch (err) {
      console.error(err);
      setNotice({ tone: 'danger', icon: 'alerta', title: 'No se pudo imprimir', message: 'Error al generar el recibo. Intenta nuevamente.' });
    } finally {
      setPrintingSaleId(null);
    }
  }

  async function handleSnoozeAlert(item) {
    setAlertBusyId(item.id);
    try {
      await snoozeExpenseAlert(item.id, 7);
    } catch {
      setNotice({ tone: 'danger', icon: 'alerta', title: 'No se pudo posponer', message: 'Intenta posponer el aviso nuevamente.' });
    } finally {
      setAlertBusyId(null);
    }
  }

  async function handleDismissAlert(item) {
    setAlertBusyId(item.id);
    try {
      await dismissExpenseAlert(item.id);
    } catch {
      setNotice({ tone: 'danger', icon: 'alerta', title: 'No se pudo actualizar', message: 'No se pudo marcar el pago como listo. Intenta nuevamente.' });
    } finally {
      setAlertBusyId(null);
    }
  }

  const selectedDateObj = useMemo(() => {
    const parts = String(effectiveSelectedDate || '').split('-').map(Number);
    if (parts.length === 3 && parts.every(Number.isFinite)) {
      return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
    }
    return new Date();
  }, [effectiveSelectedDate]);

  const todayStr = selectedDateObj.toLocaleDateString('es-BO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(selectedDateObj.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
  });
  const shortSelectedLabel = selectedDateObj.toLocaleDateString('es-BO', {
    day: 'numeric',
    month: 'short',
  }).replace('.', '');
  const selectedBranchName = (branches.find((b) => b.id === homeBranch)?.name) || 'Sucursal';
  const summaryTitle = isSelectedToday
    ? (homeBranch !== 'all' ? `Resumen del dÃ­a Â· ${selectedBranchName}` : 'Resumen del dÃ­a')
    : (homeBranch !== 'all' ? `Resumen del ${shortSelectedLabel} Â· ${selectedBranchName}` : `Resumen del ${shortSelectedLabel}`);
  const analysisTitle = isSelectedToday ? 'AnÃ¡lisis del dÃ­a' : `AnÃ¡lisis del ${shortSelectedLabel}`;

  if (loading) {
    return <DashboardSkeleton />;
  }

  // Cajero: inicio propio de trabajo (sin totales del negocio ni ajustes).
  if (!isOwner) {
    return (
      <>
        <CashierHome
          user={user}
          businessName={business?.name || settings?.businessName || 'Mi negocio'}
          todayStr={todayStr}
          sales={visibleSales}
          salesItemsMap={scopedItemsMap}
          lowStock={showStock ? lowStock : []}
          totalCobrado={totalHoy}
          totalCash={totalCash}
          totalQr={totalQr}
          onNavigate={(path, opts) => navigate(path, opts)}
          onSelectSale={(sale) => navigate(`/recibo/${sale.id}`)}
          onReimprint={handleReimprint}
           printingSaleId={printingSaleId}
           orderChanges={homeOrderChanges}
           orderSales={homeOrderSales}
           showOrderChanges={isRestaurantMode}
        />
      </>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
      className="w-[96%] max-w-[1480px] mx-auto px-2 sm:px-4 py-4 sm:py-6 space-y-5 sm:space-y-6 pb-16"
    >
      {/* CABECERA: SEDE, SALUDO Y ACCIONES PRINCIPALES */}
      <DashboardHeader
        today={todayStr}
        businessName={business?.name || settings?.businessName || 'Mi negocio'}
        businessId={businessId}
        settings={settings}
        onShowQr={() => setShowQr(true)}
        onNavigate={(path, opts) => navigate(path, opts)}
        branches={branches}
        homeBranch={homeBranch}
        onBranchChange={setHomeBranch}
        selectedDate={effectiveSelectedDate}
        maxDate={todayISO}
        onDateChange={setSelectedDate}
        isToday={isSelectedToday}
        loadingDay={loadingSelectedDay}
      />

      <section>
        <SectionHeader title={summaryTitle} />
        <MagicMetricCards
          totalHoy={totalHoy}
          paidSalesCount={paidSalesCount}
          totalCash={totalCash}
          totalQr={totalQr}
          comprasTotal={comprasHoy.total}
          comprasCount={comprasHoy.count}
          egresosTotal={gastosHoy}
          gananciaNeta={gananciaHoy}
          margen={margenHoy}
          showCompras
          showEgresos={isRestaurantMode}
          isToday={isSelectedToday}
          selectedDate={effectiveSelectedDate}
          onNavigate={(path) => navigate(path)}
        />
      </section>

      {/* 3 â€” ALTERACIONES DE PRECIOS DE COMPRA */}
      <PurchasePriceAlerts products={products} onNavigate={navigate} />

      {/* 3 â€” PAGOS FIJOS */}
      <FixedExpenseAlerts
        alerts={fixedAlerts}
        onOpen={() => navigate('/egresos?tipo=fixed')}
        onSnooze={handleSnoozeAlert}
        onDismiss={handleDismissAlert}
        busyId={alertBusyId}
      />

      {/* 4 â€” PEDIDOS CON CAMBIOS (solo restaurante) */}
      {isRestaurantMode && (
        <OrderChangesCard
          changes={homeOrderChanges}
          orders={homeOrderSales}
          title={isSelectedToday ? 'Pedidos de hoy' : `Pedidos del ${shortSelectedLabel}`}
          onOpen={() => navigate(isSelectedToday ? '/ventas?tab=reporte&vista=cambios' : `/ventas?tab=reporte&vista=cambios&start=${effectiveSelectedDate}&end=${effectiveSelectedDate}`)}
          onFilter={(filter) => navigate(
            filter === 'all'
              ? (isSelectedToday ? '/ventas?tab=pedidos&estado=todos' : `/ventas?tab=reporte&start=${effectiveSelectedDate}&end=${effectiveSelectedDate}`)
              : `/ventas?tab=reporte&pedido=${filter}&start=${effectiveSelectedDate}&end=${effectiveSelectedDate}`
          )}
        />
      )}

      {/* 4A â€” AGENDA CLÃNICA (solo veterinaria) */}
      {isVetMode && (
        <VetRemindersCard
          reminders={vetReminders}
          pets={vetPets}
          owners={vetOwners}
          businessName={business?.name || settings?.businessName || ''}
          onMarkSent={(reminderId) => {
            setVetReminderStatus(reminderId, 'sent')
              .then(() => {
                setVetReminders((prev) =>
                  prev.map((r) => (r.id === reminderId ? { ...r, status: 'sent', sentAt: new Date().toISOString() } : r))
                );
              })
              .catch(() => {});
          }}
        />
      )}

      {/* 4B â€” TURNOS DEL DÃA (desglose de caja por turno) */}
      <DailyShiftsCard
        businessId={businessId}
        cashSessions={cashSessions}
        cashArqueos={cashArqueos}
        sales={allSales}
        cajaChica={cajaChica}
        selectedDate={effectiveSelectedDate}
        isSelectedToday={isSelectedToday}
        branchFilter={homeBranch}
        mainBranchId={mainBranchId}
        title={isSelectedToday ? 'Turnos de hoy' : `Turnos del ${shortSelectedLabel}`}
        onOpenCashRegister={() => navigate('/equipo/turnos')}
      />

      {/* 5 â€” ALERTAS OPERATIVAS: stock y vencimientos */}
      {((showStock && lowStock.length > 0) || !isRestaurantMode) && (
        <div className="mg-grid-auto">
          {showStock && (
            <LowStockAlert
              items={lowStock}
              onNavigate={(path, opts) => navigate(path, opts)}
              reorderPath="/compras?tab=proformas"
            />
          )}
          {!isRestaurantMode && (
            <ExpiryAlert
              expiredCount={expirySummary.expired}
              soonCount={expirySummary.soon}
              items={expirySummary.items}
              onNavigate={(path) => navigate(path)}
            />
          )}
        </div>
      )}

      {/* 6 â€” DESEMPEÃ‘O POR SUCURSAL */}
      {!isRestaurantMode && canBranches ? <OwnerPulse businessId={businessId} /> : null}

      {/* 6 â€” ANÃLISIS DETALLADO (siempre visible) */}
      <section>
        <SectionHeader title={analysisTitle} />
        <DashboardCharts
          categorySalesChartData={categorySalesChartData}
          subcategorySalesChartData={subcategorySalesChartData}
          hourlyTrendData={hourlyTrendData}
          allSoldProducts={allSoldProducts}
          productsBySubcategory={productsBySubcategory}
          isToday={isSelectedToday}
          isRestaurantMode={isRestaurantMode}
        />
      </section>
      {/* MODALES */}

      {showQr && (
        <QrModal
          showQr={showQr}
          settings={settings}
          onClose={() => setShowQr(false)}
          onNavigateSettings={() => navigate('/configuracion')}
        />
      )}
      <NoticeModal notice={notice} onClose={() => setNotice(null)} />
    </motion.div>
  );
}


