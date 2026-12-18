import { useState, useMemo, useCallback, useEffect, memo, useRef, useSyncExternalStore } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Outlet, NavLink, Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useBranches } from '../context/BranchContext';
import { useTerminal } from '../context/TerminalContext';
import { useBusiness } from '../context/BusinessContext';
import { useDemoMode } from '../context/DemoModeContext';
import { getCashSessions, isSessionOwnedByActor, subscribeCashSessions } from '../services/cashRegister';
import { useSyncStatus } from '../hooks/useSyncStatus';
import { usePlan } from '../hooks/usePlan';
import { usePrintAgentStatus } from '../hooks/usePrintAgentStatus';
import { SyncErrorPanel } from './SyncErrorPanel';
import { LogoutModal } from './LogoutModal';
import { AppIcon } from './icons';
import Ayuda from './Ayuda';
import {
  ChristmasHollyBell,
  ChristmasLightsBar,
  ChristmasSantaHat,
  ChristmasSnowfall,
} from './christmas/ChristmasDecorations';

// â”€â”€ Icons (estilo iOS — outline, stroke 1.8) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function HomeIcon() {
  return (
    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
    </svg>
  );
}
function CartIcon() {
  return (
    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
    </svg>
  );
}
function BoxIcon() {
  return (
    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
    </svg>
  );
}
function TagIcon() {
  return (
    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M7 7h.01M7 3h5a2 2 0 011.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A2 2 0 013 12V7a4 4 0 014-4z" />
    </svg>
  );
}
function WalletIcon() {
  return (
    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
    </svg>
  );
}
function GearIcon() {
  return (
    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  );
}
function ChartIcon() {
  return (
    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
    </svg>
  );
}
function BagIcon() {
  return (
    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 7V6a6 6 0 1112 0v1m-15 0h18l-1.5 13.5a2 2 0 01-2 1.5H8.5a2 2 0 01-2-1.5L5 7z" />
    </svg>
  );
}
function StoreIcon() {
  return (
    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 10l1.2-5A2 2 0 017.17 3.5h9.66a2 2 0 011.97 1.5L20 10m-16 0h16m-16 0v9a2 2 0 002 2h12a2 2 0 002-2v-9m-16 0l1.5 2.5a2.5 2.5 0 004.4 0L12 10m0 0l1.1 2.5a2.5 2.5 0 004.4 0L19 10m-7 0v11" />
    </svg>
  );
}
function UsersIcon() {
  return (
    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2m18 0v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
    </svg>
  );
}
function VetIcon() {
  return (
    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 3.75v5.25a5.25 5.25 0 0010.5 0V3.75M6.75 3.75h-3m12 0h-3M9.75 14.25v2.25a4.5 4.5 0 009 0v-3.75m0 0a2.25 2.25 0 100-4.5 2.25 2.25 0 000 4.5z" />
    </svg>
  );
}
function ModulesIcon() {
  return (
    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
    </svg>
  );
}

const NAV_ITEMS = [
  {
    label: 'Inicio', Icon: HomeIcon, ownerOnly: false, key: 'dashboard', basePath: '/', section: 'Operación',
    children: [
      { to: '/', label: 'Resumen', key: 'dashboard-home' },
    ],
  },
  {
    label: 'Clínica', Icon: VetIcon, ownerOnly: false, vetOnly: true, key: 'vet', basePath: '/veterinaria', section: 'Operación',
    children: [
      { to: '/veterinaria/pacientes', label: 'Pacientes e Historial', key: 'vet-patients' },
      { to: '/veterinaria/recordatorios', label: 'Agenda y Recordatorios', key: 'vet-reminders' },
    ],
  },
  {
    label: 'Ventas', Icon: CartIcon, ownerOnly: false, key: 'sales', basePath: '/ventas',
    children: [
      { to: '/ventas?tab=venta', label: 'Nueva Venta', key: 'sales-new' },
      { to: '/ventas?tab=pedidos', label: 'Pedidos', key: 'sales-orders', restaurantOnly: true },
      { to: '/ventas?tab=reporte', label: 'Reporte de Ventas', key: 'sales-report', restaurantOwnerOnly: true },
    ],
  },
  {
    label: 'Compras', Icon: BagIcon, ownerOnly: false, key: 'purchases', basePath: '/compras',
    children: [
      { to: '/compras?tab=proformas', label: 'Proformas', key: 'purchases-proformas' },
      { to: '/compras?tab=historial', label: 'Reporte de Compras', key: 'purchases-report' },
    ],
  },
  {
    label: 'Inventario', Icon: BoxIcon, ownerOnly: true, key: 'inventory', basePath: '/inventario', matchPaths: ['/inventario', '/insumos'], section: 'Gestión',
    children: [
      { to: '/inventario', label: 'Productos', key: 'inventory-products' },
      { to: '/insumos', label: 'Insumos', key: 'inventory-supplies' },
      { to: '/reportes?type=inventory', label: 'Reporte de Inventario', key: 'inventory-report' },
    ],
  },
  {
    label: 'Promociones', Icon: TagIcon, ownerOnly: true, key: 'promotions', basePath: '/promociones', section: 'Gestión',
    children: [
      { to: '/promociones', label: 'Descuentos y combos', key: 'promotions-list' },
    ],
  },
  {
    label: 'Egresos', Icon: WalletIcon, ownerOnly: false, key: 'expenses', basePath: '/egresos',
    children: [
      { to: '/egresos', label: 'Egresos', key: 'expenses-list', ownerOnly: true },
      { to: '/egresos?tab=caja-chica', label: 'Caja chica', key: 'expenses-petty-cash' },
      { to: '/reportes?type=expenses', label: 'Reporte de Egresos', key: 'expenses-report', ownerOnly: true },
    ],
  },
  {
    label: 'Clientes', Icon: UsersIcon, ownerOnly: true, key: 'customers', basePath: '/clientes', section: 'Gestión',
    matchPaths: ['/clientes', '/cxc'],
    children: [
      { to: '/clientes?tab=directorio', label: 'Directorio', key: 'customers-list' },
      { to: '/clientes?tab=proformas', label: 'Proformas de venta', key: 'customers-proformas', agencyOnly: true },
      { to: '/cxc?tab=pending', label: 'Por cobrar', key: 'cxc-pending', agencyOnly: true },
      { to: '/cxc?tab=paid', label: 'Cobros realizados', key: 'cxc-paid', agencyOnly: true },
    ],
  },
  {
    label: 'Sucursales', Icon: StoreIcon, ownerOnly: true, key: 'branches', basePath: '/sucursales', section: 'Administración',
    children: [
      { to: '/sucursales', label: 'Sedes y almacenes', key: 'branches-list' },
    ],
  },
  {
    label: 'Equipo', Icon: UsersIcon, ownerOnly: true, key: 'team', basePath: '/equipo',
    children: [
      { to: '/equipo', label: 'Cajeros y accesos', key: 'team-list' },
      { to: '/equipo/turnos', label: 'Turnos de cajeros', key: 'team-shifts' },
      { to: '/terminal', label: 'Modo Terminal (PC)', key: 'team-terminal' },
      { to: '/equipo/arqueo', label: 'Arqueo de caja', key: 'team-cash-register' },
      { to: '/equipo/arqueo/historial', label: 'Historial de cierres', key: 'team-cash-history' },
    ],
  },
  {
    label: 'Reportes', Icon: ChartIcon, ownerOnly: true, key: 'reports', basePath: '/reportes',
    children: [
      { to: '/ventas?tab=reporte', label: 'Reporte de Ventas', key: 'reports-sales' },
      { to: '/compras?tab=historial', label: 'Reporte de Compras', key: 'reports-purchases' },
      { to: '/reportes?type=ranking', label: 'Análisis de Productos', key: 'reports-ranking' },
      { to: '/reportes?type=expenses', label: 'Reporte de Egresos', key: 'reports-expenses' },
      { to: '/reportes?type=inventory', label: 'Reporte de Inventario', key: 'reports-inventory' },
    ],
  },
  {
    label: 'Ajustes', Icon: GearIcon, ownerOnly: true, key: 'settings', basePath: '/configuracion',
    children: [
      { to: '/configuracion', label: 'General', key: 'settings-general' },
    ],
  },
];

function isItemActive(item, pathname) {
  const paths = item.matchPaths || [item.basePath];
  return paths.some((base) => (
    base === '/' ? pathname === '/' : pathname === base || pathname.startsWith(`${base}/`)
  ));
}

function buildDemoNavItems(items, { isRestaurantMode }) {
  const byKey = Object.fromEntries(items.map((item) => [item.key, item]));
  const demoItems = [
    { label: 'Módulos', Icon: ModulesIcon, ownerOnly: false, key: 'demo-modules', basePath: '/modulos', matchPaths: ['/modulos'] },
  ];
  if (byKey.dashboard) {
    demoItems.push({
      ...byKey.dashboard,
      label: 'Inicio',
      basePath: '/inicio',
      matchPaths: ['/inicio'],
      section: undefined,
      children: [{ to: '/inicio', label: 'Resumen', key: 'dashboard-home' }],
    });
  }
  if (byKey.sales) {
    const children = (byKey.sales.children || []).filter((child) => (
      child.key === 'sales-new' || (isRestaurantMode && child.key === 'sales-orders')
    ));
    demoItems.push({
      ...byKey.sales,
      label: 'Ventas',
      basePath: '/ventas',
      matchPaths: ['/ventas'],
      section: undefined,
      children,
    });
  }
  if (byKey.expenses) {
    const children = (byKey.expenses.children || []).filter((child) => child.key === 'expenses-petty-cash');
    if (children.length) {
      demoItems.push({
        ...byKey.expenses,
        label: 'Caja',
        basePath: '/egresos',
        matchPaths: ['/egresos'],
        section: undefined,
        children,
      });
    }
  }
  if (byKey.inventory) {
    const children = (byKey.inventory.children || []).filter((child) => child.key === 'inventory-products');
    if (children.length) {
      demoItems.push({
        ...byKey.inventory,
        label: isRestaurantMode ? 'Menú' : 'Inventario',
        basePath: '/inventario',
        matchPaths: ['/inventario'],
        section: undefined,
        children,
      });
    }
  }
  return demoItems;
}

function isChildActive(location, childTo) {
  const [childPath, childQuery] = childTo.split('?');
  if (location.pathname !== childPath) return false;
  if (!childQuery) return true;
  const currentParams = new URLSearchParams(location.search);
  const childParams = new URLSearchParams(childQuery);
  for (const [k, v] of childParams) {
    if (currentParams.get(k) !== v) return false;
  }
  return true;
}

export default function Layout() {
  const { user, businessId, role, sellerName, isLocalCashier, localCashierId } = useAuth();
  const { activeBranchId } = useBranches();
  const { clearTerminalMode, desktopAllowed, isDeviceAuthorizedFor, lockToTerminalMode } = useTerminal();
  const navigate = useNavigate();
  const { business, settings, sectorConfig } = useBusiness();
  const { demoMode, setDemoMode } = useDemoMode();
  const [cashSessions, setCashSessions] = useState([]);
  const [showTerminalExitPrompt, setShowTerminalExitPrompt] = useState(false);
  const businessLogo = settings?.logoData || '/logo-icon.png?v=2';
  const businessLogoAlt = business?.name ? `Logo de ${business.name}` : 'Logo Mi Ganancia';
  const isRestaurantMode = !!sectorConfig?.features?.dishes;
  const isVetMode = !!sectorConfig?.features?.veterinary;
  const hasReceivables = !!sectorConfig?.features?.receivables;
  const hasCustomers = !!sectorConfig?.features?.customers;
  const { online, pendingCount, errorCount } = useSyncStatus();
  const printAgent = usePrintAgentStatus({ isDesktop: desktopAllowed, autoStart: desktopAllowed });
  const { can } = usePlan();
  const location = useLocation();
  const [showMenuDrawer, setShowMenuDrawer] = useState(false);
  const [showLogout, setShowLogout] = useState(false);
  const [isErrorPanelOpen, setIsErrorPanelOpen] = useState(false);
  const sidebarHydratedBizRef = useRef(businessId || null);
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    try {
      const key = businessId ? 'mg-sidebar-open:' + businessId : 'mg-sidebar-open';
      const saved = localStorage.getItem(key);
      if (saved !== null) return saved === 'true';
      if (businessId) {
        const legacy = localStorage.getItem('mg-sidebar-open');
        if (legacy !== null) {
          localStorage.setItem(key, legacy);
          localStorage.removeItem('mg-sidebar-open');
          return legacy === 'true';
        }
      }
      return true;
    } catch { return true; }
  });

  useEffect(() => {
    if (!businessId) return;
    sidebarHydratedBizRef.current = null;
    try {
      const key = 'mg-sidebar-open:' + businessId;
      const saved = localStorage.getItem(key);
      setSidebarOpen(saved !== null ? saved === 'true' : true);
    } catch {
      setSidebarOpen(true);
    } finally {
      sidebarHydratedBizRef.current = businessId;
    }
  }, [businessId]);

  useEffect(() => {
    if (!businessId) return;
    if (sidebarHydratedBizRef.current !== businessId) return;
    try {
      localStorage.setItem('mg-sidebar-open:' + businessId, String(sidebarOpen));
    } catch { /* localStorage no disponible, ignorar */ }
  }, [sidebarOpen, businessId]);
  const [expandedGroups, setExpandedGroups] = useState(() => {
    const initial = {};
    NAV_ITEMS.forEach((item) => {
      if (item.children) initial[item.key] = isItemActive(item, location.pathname);
    });
    return initial;
  });

  const isCashier = role === 'cashier';

  useEffect(() => {
    if (!isCashier || !businessId) {
      setCashSessions([]);
      return undefined;
    }
    let alive = true;
    const unsub = subscribeCashSessions(businessId, (rows) => {
      if (alive) setCashSessions(Array.isArray(rows) ? rows : []);
    });
    getCashSessions(businessId)
      .then((rows) => { if (alive) setCashSessions(Array.isArray(rows) ? rows : []); })
      .catch(() => {});
    return () => {
      alive = false;
      unsub();
    };
  }, [isCashier, businessId]);

  const activeCashierSession = isCashier
    ? (cashSessions.find((session) => (
      session.status === 'open'
      && (!activeBranchId || session.branch_id === activeBranchId)
      && isSessionOwnedByActor(session, { userId: user?.uid, localCashierId, isLocalCashier })
    )) || cashSessions.find((session) => (
      session.status === 'open'
      && isSessionOwnedByActor(session, { userId: user?.uid, localCashierId, isLocalCashier })
    )) || null)
    : null;

  useEffect(() => {
    if (!showMenuDrawer) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setShowMenuDrawer(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showMenuDrawer]);

  useEffect(() => {
    if (!showMenuDrawer) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [showMenuDrawer]);

  useEffect(() => {
    const activeGroup = NAV_ITEMS.find((item) => item.children && isItemActive(item, location.pathname));
    if (activeGroup) {
      setExpandedGroups((prev) => (prev[activeGroup.key] ? prev : { ...prev, [activeGroup.key]: true }));
    }
  }, [location.pathname]);

  function toggleGroup(key) {
    const item = NAV_ITEMS.find((navItem) => navItem.key === key);
    if (!item?.children) return;
    setExpandedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  const OWNER_ONLY_PATHS = ['/configuracion', '/inventario', '/insumos', '/promociones', '/reportes', '/sucursales', '/equipo', '/equipo/turnos', '/terminal', '/arqueo', '/arqueo/historial', '/equipo/arqueo', '/equipo/arqueo/historial', '/clientes', '/cxc'];
  if (isCashier && OWNER_ONLY_PATHS.includes(location.pathname)) {
    return <Navigate to="/" replace />;
  }
  if (isCashier && location.pathname === '/egresos' && new URLSearchParams(location.search).get('tab') !== 'caja-chica') {
    return <Navigate to="/egresos?tab=caja-chica" replace />;
  }
  if (isRestaurantMode && location.pathname.startsWith('/sucursales')) {
    return <Navigate to="/" replace />;
  }
  if (!hasCustomers && location.pathname.startsWith('/clientes')) {
    return <Navigate to="/" replace />;
  }
  if (!hasReceivables && location.pathname.startsWith('/cxc')) {
    return <Navigate to="/" replace />;
  }
  if (!isVetMode && location.pathname.startsWith('/veterinaria')) {
    return <Navigate to="/" replace />;
  }
  if (isVetMode && location.pathname.startsWith('/insumos')) {
    return <Navigate to="/inventario" replace />;
  }

  const baseVisibleItems = NAV_ITEMS.filter((item) => !item.ownerOnly || !isCashier)
    .filter((item) => !item.vetOnly || isVetMode)
    .filter((item) => !(isRestaurantMode && item.key === 'branches'))
    .filter((item) => !item.agencyOnly || hasReceivables)
    .filter((item) => item.key !== 'customers' || hasCustomers)
    .filter((item) => item.key !== 'branches' || can('branches'))
    .map((item) => (
      item.children
        ? {
          ...item,
          children: item.children.filter((child) => {
            if (child.restaurantOnly && !isRestaurantMode) return false;
            if (child.restaurantOwnerOnly && isRestaurantMode && isCashier) return false;
            if (child.agencyOnly && !hasReceivables) return false;
            if (isVetMode && child.key === 'inventory-supplies') return false;
            if (isRestaurantMode && (
              child.key === 'inventory-report'
              || child.key === 'reports-inventory'
            )) return false;
            return true;
          }),
        }
        : item
    ));
  const visibleItems = demoMode
    ? buildDemoNavItems(baseVisibleItems, { isRestaurantMode })
    : baseVisibleItems;
  const [expandedMobileGroups, setExpandedMobileGroups] = useState(() => {
    const initial = {};
    NAV_ITEMS.forEach((item) => {
      if (item.children) initial[item.key] = isItemActive(item, location.pathname);
    });
    return initial;
  });

  useEffect(() => {
    const activeGroup = NAV_ITEMS.find((item) => item.children && isItemActive(item, location.pathname));
    if (activeGroup) {
      setExpandedMobileGroups((prev) => (prev[activeGroup.key] ? prev : { ...prev, [activeGroup.key]: true }));
    }
  }, [location.pathname]);

  const mobileNavItems = visibleItems.map((item) => (
    item.children
      ? {
          ...item,
          children: item.children.filter((child) => !child.ownerOnly || !isCashier),
        }
      : item
  ));

  const activeMobileGroup = mobileNavItems.find((item) => {
    if (!item.children || item.children.length <= 1) return false;
    return isItemActive(item, location.pathname);
  }) || null;

  const bottomNavTabs = demoMode
    ? [
        { to: '/modulos', label: 'Módulos', Icon: ModulesIcon, end: true, match: (loc) => loc.pathname === '/modulos' },
        { to: '/inicio', label: 'Inicio', Icon: HomeIcon, end: true, match: (loc) => loc.pathname === '/inicio' || loc.pathname === '/' },
        { to: '/ventas?tab=venta', label: 'Ventas', Icon: CartIcon, end: false, match: (loc) => loc.pathname.startsWith('/ventas') },
        { to: '/egresos?tab=caja-chica', label: 'Caja', Icon: WalletIcon, end: false, match: (loc) => loc.pathname.startsWith('/egresos') },
      ]
    : isCashier
    ? [
        { to: '/', label: 'Inicio', Icon: HomeIcon, end: true, match: (loc) => loc.pathname === '/' },
        { to: '/ventas?tab=venta', label: 'Ventas', Icon: CartIcon, end: false, match: (loc) => loc.pathname.startsWith('/ventas') && new URLSearchParams(loc.search).get('tab') !== 'pedidos' },
        isRestaurantMode
          ? { to: '/ventas?tab=pedidos', label: 'Pedidos', Icon: TagIcon, end: false, match: (loc) => loc.pathname.startsWith('/ventas') && new URLSearchParams(loc.search).get('tab') === 'pedidos' }
          : { to: '/compras', label: 'Compras', Icon: BagIcon, end: false, match: (loc) => loc.pathname.startsWith('/compras') },
        { to: '/egresos?tab=caja-chica', label: 'Caja', Icon: WalletIcon, end: false, match: (loc) => loc.pathname.startsWith('/egresos') },
      ]
    : [
        { to: '/', label: 'Inicio', Icon: HomeIcon, end: true, match: (loc) => loc.pathname === '/' },
        { to: '/ventas?tab=venta', label: 'Ventas', Icon: CartIcon, end: false, match: (loc) => loc.pathname.startsWith('/ventas') },
        isRestaurantMode
          ? { to: '/ventas?tab=pedidos', label: 'Pedidos', Icon: TagIcon, end: false, match: (loc) => loc.pathname.startsWith('/ventas') && new URLSearchParams(loc.search).get('tab') === 'pedidos' }
          : { to: '/inventario', label: 'Inventario', Icon: BoxIcon, end: false, match: (loc) => loc.pathname.startsWith('/inventario') || loc.pathname.startsWith('/insumos') },
        { to: '/reportes?type=ranking', label: 'Reportes', Icon: ChartIcon, end: false, match: (loc) => loc.pathname.startsWith('/reportes') },
      ];

  const shownUserName = isLocalCashier
    ? (sellerName || 'Cajero')
    : (user?.displayName || user?.email || 'U');

  function handleExitClick() {
    if (isLocalCashier) {
      setShowMenuDrawer(false);
      if (activeCashierSession) {
        setShowTerminalExitPrompt(true);
        return;
      }
      clearTerminalMode();
      navigate('/terminal', { replace: true });
      return;
    }
    setShowMenuDrawer(false);
    setShowLogout(true);
  }

  function handleGoToCloseCash() {
    setShowMenuDrawer(false);
    setShowTerminalExitPrompt(false);
    setShowLogout(false);
    navigate('/?arqueo=1');
  }

  return (
    <div className="min-h-screen bg-[var(--mg-bg-base)] flex flex-col lg:flex-row">
      <ChristmasSnowfall />

      {/* â”€â”€ DESKTOP SIDEBAR â”€â”€ */}
      <aside className={`hidden lg:flex flex-col relative bg-[var(--mg-bg-surface)] border-r border-[var(--mg-border)] shrink-0 sticky top-0 h-screen transition-[width] duration-300 ${sidebarOpen ? 'w-60' : 'w-[76px]'}`}>
        <button
          type="button"
          onClick={() => setSidebarOpen((v) => !v)}
          title={sidebarOpen ? 'Contraer menú' : 'Expandir menú'}
          aria-label={sidebarOpen ? 'Contraer menú' : 'Expandir menú'}
          aria-expanded={sidebarOpen}
          className="absolute -right-3.5 top-7 mg-shell-toggle w-7 h-7 rounded-full bg-[var(--mg-bg-surface)] border border-[var(--mg-border)] text-[var(--mg-text-muted)] hover:text-[var(--mg-text-primary)] hover:border-[var(--mg-border-hover)] shadow-md flex items-center justify-center z-30 active:scale-90 transition-all"
        >
          <svg
            className={`w-4 h-4 transition-transform duration-300 ${sidebarOpen ? '' : 'rotate-180'}`}
            fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
        </button>

        <div className="mg-shell-brand px-3 py-4 border-b border-[var(--mg-separator)]">
          <div className={`flex items-center gap-2.5 ${sidebarOpen ? '' : 'justify-center'}`}>
            <div className="xmas-logo-wrap logo-container relative overflow-visible shrink-0">
              <img
                src={businessLogo}
                alt={businessLogoAlt}
                className="w-10 h-10 rounded-full object-cover shrink-0 border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)]"
              />
              <ChristmasSantaHat size="sm" />
            </div>
            {sidebarOpen && (
              <div className="min-w-0">
                <p className="text-[var(--mg-text-primary)] font-black text-[15px] leading-tight tracking-tight truncate">
                  {business?.name || 'Mi Ganancia'}
                </p>
                <p className="text-[var(--mg-text-muted)] text-[11px] leading-tight mt-0.5 flex items-center gap-1.5">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${online ? 'bg-[var(--mg-success)] mg-pulse-dot' : 'bg-[var(--mg-warning)] animate-pulse'}`} />
                  <span className="truncate">{online ? (business?.name ? 'Mi Ganancia · Activo' : 'Activo') : 'Sin conexión'}</span>
                </p>
                {pendingCount > 0 && (
                  <button
                    onClick={() => setIsErrorPanelOpen(true)}
                    className="mt-1.5 bg-[var(--mg-gold-bg)] hover:brightness-95 text-[var(--mg-gold-text)] text-[9px] font-bold px-2 py-0.5 rounded-full border border-[var(--mg-gold-border)] w-max flex items-center gap-1 shrink-0 cursor-pointer transition-all"
                  >
                    <span>â³ {pendingCount} por sincronizar</span>
                  </button>
                )}
                {errorCount > 0 && (
                  <button
                    onClick={() => setIsErrorPanelOpen(true)}
                    className="mt-1.5 bg-[var(--mg-danger-bg)] hover:brightness-95 text-[var(--mg-danger)] text-[9px] font-bold px-2 py-0.5 rounded-full border border-[var(--mg-danger-border)] w-max flex items-center gap-1 shrink-0 cursor-pointer transition-all"
                  >
                    <span>âš ï¸ {errorCount} con error</span>
                  </button>
                )}
              </div>
            )}
          </div>
          {desktopAllowed && printAgent.config.enabled && (
            sidebarOpen ? (
              printAgent.status === 'error' ? (
                <div className="mt-3 rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-2.5 py-2">
                  <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wide text-[var(--mg-danger)]">
                    <span className="h-1.5 w-1.5 rounded-full bg-current shrink-0" />
                    Agente sin conexión
                  </p>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => printAgent.wake()}
                      className="flex-1 rounded-lg bg-[var(--mg-danger)] px-2 py-1 text-[10px] font-black text-white transition hover:brightness-95 active:scale-95"
                    >
                      Abrir agente
                    </button>
                    <button
                      type="button"
                      onClick={() => printAgent.refresh()}
                      className="rounded-lg border border-[var(--mg-danger-border)] bg-[var(--mg-bg-surface)] px-2 py-1 text-[10px] font-bold text-[var(--mg-danger)] transition hover:brightness-95 active:scale-95"
                    >
                      Reintentar
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => printAgent.refresh()}
                  title="Estado del agente de impresión (clic para verificar)"
                  className={`mt-2.5 w-full flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-[10px] font-bold transition hover:brightness-95 ${
                    printAgent.status === 'ok'
                      ? 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]'
                      : 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]'
                  }`}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <span className={`h-1.5 w-1.5 rounded-full bg-current shrink-0 ${printAgent.status !== 'ok' ? 'animate-pulse' : ''}`} />
                    <span className="truncate">
                      {printAgent.waking
                        ? 'Abriendo agente…'
                        : (printAgent.status === 'ok' ? 'Impresión lista' : 'Buscando agente…')}
                    </span>
                  </span>
                  <AppIcon name="recibo" size={12} className="shrink-0 opacity-80" />
                </button>
              )
            ) : (
              <div className="mt-2.5 flex justify-center">
                <button
                  type="button"
                  onClick={() => (printAgent.status === 'error' ? printAgent.wake() : printAgent.refresh())}
                  title={
                    printAgent.status === 'ok'
                      ? 'Agente de impresión conectado (clic para verificar)'
                      : (printAgent.status === 'error'
                        ? 'Agente de impresión sin conexión (clic para abrir)'
                        : 'Buscando agente de impresión…')
                  }
                  aria-label="Estado del agente de impresión"
                  className={`relative flex h-8 w-8 items-center justify-center rounded-xl border transition active:scale-95 ${
                    printAgent.status === 'ok'
                      ? 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]'
                      : (printAgent.status === 'error'
                        ? 'border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]'
                        : 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]')
                  }`}
                >
                  <AppIcon name="recibo" size={14} />
                  <span className={`absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-current ${printAgent.status !== 'ok' ? 'animate-pulse' : ''}`} />
                </button>
              </div>
            )
          )}
        </div>

        <nav aria-label="Navegación principal" className="flex-1 px-2.5 py-3 space-y-0.5 overflow-y-auto overflow-x-hidden">
          {visibleItems.map((item, index) => {
            const children = item.children
              ? item.children.filter((child) => !child.ownerOnly || !isCashier)
              : [];
            const hasMultipleChildren = children.length > 1;
            const directTarget = children.length === 1 ? children[0].to : item.basePath;
            const isOpen = hasMultipleChildren && !!expandedGroups[item.key];
            const isGroupActive = isItemActive(item, location.pathname);
            const GroupIcon = item.Icon;
            const prevItem = visibleItems[index - 1];
            const showSection = sidebarOpen && item.section && item.section !== prevItem?.section;

            if (!sidebarOpen) {
              return (
                <Link
                  key={item.key}
                  to={directTarget}
                  title={item.label}
                  aria-label={item.label}
                  data-tutorial={item.key}
                  className="flex items-center justify-center py-1 rounded-xl"
                >
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors shrink-0 ${
                    isGroupActive ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] shadow-sm' : 'text-[var(--mg-text-muted)] hover:bg-[var(--mg-bg-elevated)] hover:text-[var(--mg-text-secondary)]'
                  }`}>
                    <span className="scale-[0.85] flex items-center justify-center">
                      <GroupIcon />
                    </span>
                  </div>
                </Link>
              );
            }

            return (
              <div key={item.key}>
                {showSection && (
                  <p className={`px-3 pb-1.5 text-[10px] font-black uppercase tracking-[0.14em] text-[var(--mg-text-secondary)] ${index === 0 ? 'pt-1' : 'pt-4'}`}>
                    {item.section}
                  </p>
                )}
                {!hasMultipleChildren ? (
                  <Link
                    to={directTarget}
                    data-tutorial={item.key}
                    aria-current={isGroupActive ? 'page' : undefined}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13px] font-semibold transition-colors ${
                      isGroupActive ? 'text-[var(--mg-brand-text)] bg-[var(--mg-brand-bg)]' : 'text-[var(--mg-text-secondary)] hover:bg-[var(--mg-bg-elevated)]'
                    }`}
                  >
                    <div className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
                      isGroupActive ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)]' : 'text-[var(--mg-text-muted)]'
                    }`}>
                      <span className="scale-[0.85] flex items-center justify-center">
                        <GroupIcon />
                      </span>
                    </div>
                    <span className="flex-1 text-left">{item.label}</span>
                  </Link>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => toggleGroup(item.key)}
                      data-tutorial={item.key}
                      aria-expanded={isOpen}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13px] font-semibold transition-colors ${
                        isGroupActive ? 'text-[var(--mg-brand-text)] bg-[var(--mg-brand-bg)]' : 'text-[var(--mg-text-secondary)] hover:bg-[var(--mg-bg-elevated)]'
                      }`}
                    >
                      <div className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
                        isGroupActive ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)]' : 'text-[var(--mg-text-muted)]'
                      }`}>
                        <span className="scale-[0.85] flex items-center justify-center">
                          <GroupIcon />
                        </span>
                      </div>
                      <span className="flex-1 text-left">{item.label}</span>
                      <svg
                        className={`w-3.5 h-3.5 shrink-0 text-[var(--mg-text-faint)] transition-transform duration-200 ${isOpen ? 'rotate-90' : ''}`}
                        fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                      </svg>
                    </button>
                    {isOpen && (
                      <div className="ml-[22px] mt-0.5 mb-1 space-y-0.5 border-l border-[var(--mg-border)] pl-3">
                        {children.map((child) => {
                          const childActive = isChildActive(location, child.to);
                          return (
                            <Link
                              key={child.key}
                              to={child.to}
                              className={`block px-2.5 py-1.5 rounded-lg text-[12px] transition-colors ${
                                childActive ? 'text-[var(--mg-brand-text)] bg-[var(--mg-brand-bg)] font-bold' : 'text-[var(--mg-text-muted)] font-semibold hover:bg-[var(--mg-bg-elevated)] hover:text-[var(--mg-text-secondary)]'
                              }`}
                            >
                              {child.label}
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </nav>

        {isCashier && activeCashierSession ? (
          <div className={`px-3 pb-2 ${sidebarOpen ? '' : 'flex justify-center px-0'}`}>
            <button
              type="button"
              onClick={handleGoToCloseCash}
              title="Cerrar caja / Arqueo"
              aria-label="Cerrar caja / Arqueo"
              className={`flex items-center justify-center gap-2 rounded-xl border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)] font-black transition hover:brightness-95 active:scale-95 ${
                sidebarOpen ? 'w-full min-h-[38px] px-3 text-xs' : 'w-10 h-10'
              }`}
            >
              <AppIcon name="caja" size={16} />
              {sidebarOpen ? <span>Cerrar caja / Arqueo</span> : null}
            </button>
          </div>
        ) : null}

        <div className={`px-3 py-3 border-t border-[var(--mg-separator)] overflow-hidden ${sidebarOpen ? '' : 'flex flex-col items-center px-0'}`}>
          {!isLocalCashier && role === 'owner' && desktopAllowed && isDeviceAuthorizedFor?.(businessId) ? (
            <button
              type="button"
              onClick={() => {
                lockToTerminalMode?.();
                navigate('/terminal', { replace: true });
              }}
              title="Volver a Acceso de Cajeros"
              className={`mb-2 flex items-center gap-2 rounded-xl border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] font-black text-[var(--mg-brand-text)] transition hover:opacity-90 ${
                sidebarOpen ? 'w-full min-h-[36px] px-3 text-xs' : 'w-10 h-10 justify-center'
              }`}
            >
              <AppIcon name="seguro" size={15} />
              {sidebarOpen ? <span className="truncate">Volver a Cajeros</span> : null}
            </button>
          ) : null}
          <div className={`relative overflow-visible flex items-center gap-2.5 ${sidebarOpen ? '' : 'flex-col justify-center px-0'}`}>
            <ChristmasHollyBell size={28} className="absolute -top-4 -right-1 z-10" />
            {!isLocalCashier && user?.photoURL ? (
              <img
                src={user.photoURL}
                alt="Avatar"
                title={sidebarOpen ? undefined : shownUserName}
                className="w-9 h-9 rounded-full shrink-0 object-cover ring-1 ring-[var(--mg-border)]"
                onError={(e) => { e.target.style.display = 'none'; }}
              />
            ) : (
              <span
                title={sidebarOpen ? undefined : shownUserName}
                className="w-9 h-9 rounded-full shrink-0 bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] flex items-center justify-center text-sm font-black"
              >
                {shownUserName.charAt(0).toUpperCase()}
              </span>
            )}
            {sidebarOpen && (
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-[var(--mg-text-primary)] truncate">
                  {shownUserName.split(' ')[0]}
                </p>
                <p className="text-[11px] text-[var(--mg-text-muted)] truncate">
                  {role === 'cashier'
                    ? (isRestaurantMode ? 'Cajero del restaurante' : isVetMode ? 'Personal de clínica' : 'Cajero de la tienda')
                    : (isRestaurantMode ? 'Dueño del restaurante' : isVetMode ? 'Dueño de la clínica' : 'Dueño de la tienda')}
                </p>
              </div>
            )}

          <button
            type="button"
            onClick={handleExitClick}
            title={isLocalCashier ? 'Cambiar de cajero / salir' : 'Cerrar sesión'}
            aria-label={isLocalCashier ? 'Cambiar de cajero' : 'Cerrar sesión'}
            className="w-9 h-9 shrink-0 rounded-xl flex items-center justify-center text-[var(--mg-text-muted)] hover:text-[var(--mg-danger)] hover:bg-[var(--mg-danger-bg)] active:scale-90 transition-all"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
          </button>
          </div>
        </div>
      </aside>

      <div className="relative flex-1 min-w-0 overflow-x-clip flex flex-col min-h-screen lg:min-h-0 lg:h-screen lg:overflow-hidden">

        {/* Mobile header — compacto, con marca, estado y acceso al menú */}
        <header
          className="lg:hidden bg-[var(--mg-topbar)]/95 backdrop-blur-xl px-3 pb-2 sticky top-0 z-30 border-b border-[var(--mg-separator)]"
          style={{ paddingTop: 'max(0.65rem, env(safe-area-inset-top))' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setShowMenuDrawer(true)}
                aria-label="Abrir menú"
                aria-expanded={showMenuDrawer}
                className="w-10 h-10 shrink-0 rounded-xl text-[var(--mg-text-primary)] hover:bg-[var(--mg-bg-elevated)] active:scale-90 transition-all flex items-center justify-center -ml-0.5"
              >
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h10" />
                </svg>
              </button>
              <div className="xmas-logo-wrap logo-container relative overflow-visible shrink-0">
                <img
                  src={businessLogo}
                  alt={businessLogoAlt}
                  className="w-9 h-9 rounded-full object-cover shrink-0 border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)]"
                />
                <ChristmasSantaHat size="sm" />
              </div>
              <div className="min-w-0">
                <h1 className="text-[var(--mg-text-primary)] text-[15px] font-black leading-tight truncate flex items-center gap-1.5 tracking-tight">
                  {business?.name || 'Mi Ganancia'}
                  <span className={`w-1.5 h-1.5 rounded-full inline-block shrink-0 ${online ? 'bg-[var(--mg-success)]' : 'bg-[var(--mg-warning)] animate-pulse'}`} />
                </h1>
                <p className="text-[var(--mg-text-muted)] text-[11px] leading-tight truncate max-w-[170px]">
                  {online ? (isLocalCashier ? `${shownUserName} · Cajero` : 'Mi Ganancia') : 'Sin conexión'}
                </p>
                {(pendingCount > 0 || errorCount > 0) && (
                  <div className="flex items-center gap-1 mt-0.5">
                    {pendingCount > 0 && (
                      <button
                        onClick={() => setIsErrorPanelOpen(true)}
                        className="inline-block bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)] text-[9px] font-extrabold px-1.5 py-0.5 rounded-md border border-[var(--mg-gold-border)] cursor-pointer hover:brightness-95 transition-all"
                      >
                        â³ {pendingCount} pend.
                      </button>
                    )}
                    {errorCount > 0 && (
                      <button
                        onClick={() => setIsErrorPanelOpen(true)}
                        className="inline-block bg-[var(--mg-danger-bg)] text-[var(--mg-danger)] text-[9px] font-extrabold px-1.5 py-0.5 rounded-md border border-[var(--mg-danger-border)] transition-all cursor-pointer hover:brightness-95"
                      >
                        âš ï¸ {errorCount} con error
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event('mg-open-ayuda'))}
                aria-label="Ayuda de esta pantalla"
                title="Ayuda"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-sm font-black text-[var(--mg-accent-text)] active:scale-90 transition-all"
              >
                ?
              </button>
              <button
                type="button"
                onClick={() => setShowMenuDrawer(true)}
                aria-label="Perfil y opciones"
                className="shrink-0 rounded-full active:scale-95 transition-transform"
              >
                {!isLocalCashier && user?.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt="Avatar"
                    className="w-9 h-9 rounded-full shrink-0 object-cover ring-1 ring-[var(--mg-border)]"
                    onError={(e) => { e.target.style.display = 'none'; }}
                  />
                ) : (
                  <span className="w-9 h-9 rounded-full shrink-0 bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] flex items-center justify-center text-sm font-black">
                    {shownUserName.charAt(0).toUpperCase()}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Barra contextual de submódulos en móvil */}
          {activeMobileGroup && (
            <nav
              aria-label={`Submódulos de ${activeMobileGroup.label}`}
              className="mt-2 -mx-3 px-3 flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5"
            >
              {activeMobileGroup.children.map((child) => {
                const active = isChildActive(location, child.to);
                return (
                  <Link
                    key={child.key}
                    to={child.to}
                    className={`relative shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold transition-colors whitespace-nowrap ${
                      active
                        ? 'text-[var(--mg-brand-contrast)]'
                        : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] border border-[var(--mg-border)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="mg-mobile-subtab-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-full bg-[var(--mg-brand)] shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{child.label}</span>
                  </Link>
                );
              })}
            </nav>
          )}
        </header>

        <ChristmasLightsBar />

        {demoMode && (
          <div className="flex items-center justify-between gap-2 border-b border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-4 py-1.5 lg:px-6">
            <p className="min-w-0 truncate text-[11px] font-bold text-[var(--mg-gold-text)]">
              Modo demo · vista simplificada
            </p>
            <button
              type="button"
              onClick={() => {
                setDemoMode(false);
                navigate('/configuracion');
              }}
              className="shrink-0 rounded-full border border-[var(--mg-gold-border)] bg-[var(--mg-bg-surface)] px-2.5 py-1 text-[10px] font-black text-[var(--mg-gold-text)] active:scale-95"
            >
              Salir de demo
            </button>
          </div>
        )}

        <main className={`mg-main flex-1 overflow-y-auto pb-28 lg:pb-0 lg:w-full lg:mx-auto lg:px-6 ${location.pathname === '/ventas' || location.pathname === '/compras' || location.pathname === '/' ? 'lg:max-w-[1800px]' : 'lg:max-w-[1600px]'}`}>
          {/* key por ruta: reproduce el fade de entrada en cada navegación */}
          <div key={location.pathname} className="mg-fade-in h-full">
            <Outlet />
          </div>
        </main>

        {/* Bottom tab bar estilo app nativa (Android / iOS) */}
        <nav
          aria-label="Accesos rápidos"
          className="lg:hidden fixed bottom-0 left-0 right-0 bg-[var(--mg-bg-surface)]/95 backdrop-blur-xl border-t border-[var(--mg-separator)] flex items-stretch justify-around z-30 pt-1 shadow-[var(--mg-shadow-md)]"
          style={{ paddingBottom: 'max(0.35rem, env(safe-area-inset-bottom))' }}
        >
          {bottomNavTabs.map((tab) => {
            const TabIcon = tab.Icon;
            const active = tab.match(location);
            return (
              <NavLink
                key={tab.label}
                to={tab.to}
                end={tab.end}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-1 px-1 min-h-[50px] flex-1 transition-colors active:scale-95 ${
                  active ? 'text-[var(--mg-brand-text)]' : 'text-[var(--mg-text-muted)] hover:text-[var(--mg-text-secondary)]'
                }`}
              >
                <div className="relative flex h-7 w-12 items-center justify-center">
                  {active && (
                    <motion.span
                      layoutId="mg-bottom-nav-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-[var(--mg-brand)] shadow-xs"
                    />
                  )}
                  <span className={`relative z-10 scale-[0.82] flex items-center justify-center ${active ? 'text-[var(--mg-brand-contrast)]' : 'text-[var(--mg-text-muted)]'}`}>
                    <TabIcon />
                  </span>
                </div>
                <span className={`text-[10px] leading-tight truncate max-w-[68px] ${active ? 'font-black' : 'font-semibold'}`}>
                  {tab.label}
                </span>
              </NavLink>
            );
          })}

          <button
            type="button"
            onClick={() => setShowMenuDrawer(true)}
            aria-label="Más módulos"
            className={`relative flex flex-col items-center justify-center gap-0.5 py-1 px-1 min-h-[50px] flex-1 transition-colors active:scale-95 ${
              showMenuDrawer ? 'text-[var(--mg-brand-text)]' : 'text-[var(--mg-text-muted)] hover:text-[var(--mg-text-secondary)]'
            }`}
          >
            <div className="relative flex h-7 w-12 items-center justify-center">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
              </svg>
            </div>
            <span className="text-[10px] font-semibold leading-tight">{demoMode ? 'Más' : 'Menú'}</span>
          </button>
        </nav>
      </div>

      {/* Panel lateral móvil (drawer izquierdo estilo app) */}
      <AnimatePresence>
        {showMenuDrawer && (
          <div className="lg:hidden fixed inset-0 z-40">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-0 bg-black/60 backdrop-blur-xs"
              onClick={() => setShowMenuDrawer(false)}
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              role="dialog"
              aria-modal="true"
              aria-label="Menú de navegación"
              className="absolute top-0 bottom-0 left-0 w-[84%] max-w-xs bg-[var(--mg-bg-surface)] border-r border-[var(--mg-border)] shadow-2xl flex flex-col"
              style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
            >
              {/* Marca */}
              <div className="flex items-center gap-2.5 px-4 pt-4 pb-3.5 border-b border-[var(--mg-separator)]">
                <img
                  src={businessLogo}
                  alt={businessLogoAlt}
                  className="w-9 h-9 rounded-full object-cover shrink-0 border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)]"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[var(--mg-text-primary)] font-black text-base leading-tight truncate tracking-tight">
                    {business?.name || 'Mi Ganancia'}
                  </p>
                  <p className="text-[var(--mg-text-muted)] text-[11px] leading-tight truncate">
                    Mi Ganancia
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMenuDrawer(false)}
                  aria-label="Cerrar menú"
                  className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center text-[var(--mg-text-muted)] hover:bg-[var(--mg-bg-elevated)] hover:text-[var(--mg-text-primary)] active:scale-90 transition-all -mr-2"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              {/* Navegación completa con submódulos */}
              <nav aria-label="Secciones" className="flex-1 overflow-y-auto px-2.5 py-2 space-y-0.5">
                {mobileNavItems.map((item, index) => {
                  const GroupIcon = item.Icon;
                  const prevItem = mobileNavItems[index - 1];
                  const showSection = item.section && item.section !== prevItem?.section;
                  const isActive = isItemActive(item, location.pathname);
                  const hasMultipleChildren = (item.children?.length || 0) > 1;
                  const isExpanded = !!expandedMobileGroups[item.key];

                  return (
                    <div key={item.key}>
                      {showSection && (
                        <p className={`px-3 pb-1 text-[10px] font-black uppercase tracking-[0.14em] text-[var(--mg-text-muted)] ${index === 0 ? 'pt-1' : 'pt-3.5'}`}>
                          {item.section}
                        </p>
                      )}
                      {hasMultipleChildren ? (
                        <>
                          <button
                            type="button"
                            data-tutorial={item.key}
                            aria-expanded={isExpanded}
                            onClick={() => setExpandedMobileGroups((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                            className={`w-full flex items-center gap-3 px-3 py-2.5 min-h-[46px] rounded-xl transition-colors active:scale-[0.99] ${
                              isActive
                                ? 'text-[var(--mg-brand-text)] font-bold bg-[var(--mg-brand-bg)]'
                                : 'text-[var(--mg-text-secondary)] font-semibold hover:bg-[var(--mg-bg-elevated)]'
                            }`}
                          >
                            <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                              isActive ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)]' : 'text-[var(--mg-text-muted)]'
                            }`}>
                              <span className="scale-[0.82] flex items-center justify-center">
                                <GroupIcon />
                              </span>
                            </span>
                            <span className="flex-1 text-left text-[14px]">{item.label}</span>
                            <svg
                              className={`w-4 h-4 shrink-0 text-[var(--mg-text-faint)] transition-transform duration-200 ${isExpanded ? 'rotate-90' : ''}`}
                              fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.3}
                            >
                              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                            </svg>
                          </button>
                          <AnimatePresence initial={false}>
                            {isExpanded && (
                              <motion.div
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0 }}
                                transition={{ duration: 0.18 }}
                                className="overflow-hidden"
                              >
                                <div className="ml-6 mt-0.5 mb-1.5 space-y-0.5 border-l border-[var(--mg-border)] pl-3">
                                  {item.children.map((child) => {
                                    const childActive = isChildActive(location, child.to);
                                    return (
                                      <NavLink
                                        key={child.key}
                                        to={child.to}
                                        onClick={() => setShowMenuDrawer(false)}
                                        className={`flex items-center min-h-[38px] px-3 py-1.5 rounded-xl text-[13px] transition-colors ${
                                          childActive
                                            ? 'text-[var(--mg-brand-text)] bg-[var(--mg-brand-bg)] font-bold'
                                            : 'text-[var(--mg-text-muted)] font-semibold hover:bg-[var(--mg-bg-elevated)] hover:text-[var(--mg-text-primary)]'
                                        }`}
                                      >
                                        {child.label}
                                      </NavLink>
                                    );
                                  })}
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </>
                      ) : (
                        <NavLink
                          to={item.children?.[0]?.to || item.basePath}
                          end={item.basePath === '/'}
                          data-tutorial={item.key}
                          onClick={() => setShowMenuDrawer(false)}
                          className={`flex items-center gap-3 px-3 py-2.5 min-h-[46px] rounded-xl transition-colors active:scale-[0.99] ${
                            isActive
                              ? 'text-[var(--mg-brand-text)] font-bold bg-[var(--mg-brand-bg)]'
                              : 'text-[var(--mg-text-secondary)] font-semibold hover:bg-[var(--mg-bg-elevated)]'
                          }`}
                        >
                          <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isActive ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)]' : 'text-[var(--mg-text-muted)]'
                          }`}>
                            <span className="scale-[0.82] flex items-center justify-center">
                              <GroupIcon />
                            </span>
                          </span>
                          <span className="text-[14px]">{item.label}</span>
                        </NavLink>
                      )}
                    </div>
                  );
                })}
              </nav>

              {isCashier && activeCashierSession ? (
                <div className="px-4 pb-3">
                  <button
                    type="button"
                    onClick={handleGoToCloseCash}
                    className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-3 text-xs font-black text-[var(--mg-gold-text)]"
                  >
                    <AppIcon name="caja" size={15} /> Cerrar caja / Arqueo
                  </button>
                </div>
              ) : null}

              {/* Usuario */}
              <div className="border-t border-[var(--mg-separator)] px-4 py-3 flex items-center gap-2.5">
                {!isLocalCashier && user?.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt="Avatar"
                    className="w-10 h-10 rounded-full object-cover shrink-0"
                    onError={(e) => { e.target.style.display = 'none'; }}
                  />
                ) : (
                  <span className="w-10 h-10 rounded-full bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] flex items-center justify-center font-black text-lg shrink-0">
                    {shownUserName.charAt(0).toUpperCase()}
                  </span>
                )}
                <p className="flex-1 min-w-0 text-[13px] text-[var(--mg-text-muted)] font-medium truncate">
                  {isLocalCashier ? `${shownUserName} · Modo Cajero` : (user?.email || user?.phone || '')}
                </p>
                <button
                  type="button"
                  onClick={handleExitClick}
                  title={isLocalCashier ? 'Cambiar de cajero / salir' : 'Cerrar sesión'}
                  aria-label={isLocalCashier ? 'Cambiar de cajero' : 'Cerrar sesión'}
                  className="w-9 h-9 shrink-0 rounded-xl flex items-center justify-center text-[var(--mg-text-muted)] hover:text-[var(--mg-danger)] hover:bg-[var(--mg-danger-bg)] active:scale-90 transition-all"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                  </svg>
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <SyncErrorPanel
        businessId={business?.id}
        isOpen={isErrorPanelOpen}
        onClose={() => setIsErrorPanelOpen(false)}
      />

      <LogoutModal
        isOpen={showLogout}
        onClose={() => setShowLogout(false)}
        user={user}
        business={business}
        openSession={activeCashierSession}
        onGoCloseCash={handleGoToCloseCash}
      />

      {showTerminalExitPrompt && activeCashierSession ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Cerrar caja antes de salir"
          onClick={() => setShowTerminalExitPrompt(false)}
        >
          <div
            className="w-full max-w-sm rounded-[24px] border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]">
                <AppIcon name="caja" size={19} />
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-black text-[var(--mg-text-primary)]">Tu caja sigue abierta</h3>
                <p className="mt-1 text-xs font-medium leading-relaxed text-[var(--mg-text-muted)]">
                  Entraste a las{' '}
                  <strong className="text-[var(--mg-text-primary)]">
                    {new Date(activeCashierSession.check_in_at || activeCashierSession.opened_at).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}
                  </strong>
                  . Haz el arqueo para cerrar caja y registrar tu salida.
                </p>
              </div>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                onClick={handleGoToCloseCash}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--mg-brand)] px-4 text-xs font-black text-[var(--mg-brand-contrast)]"
              >
                <AppIcon name="cash" size={15} /> Hacer arqueo y registrar salida
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowTerminalExitPrompt(false);
                  clearTerminalMode();
                  navigate('/terminal', { replace: true });
                }}
                className="flex min-h-[40px] w-full items-center justify-center rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-4 text-xs font-bold text-[var(--mg-text-secondary)]"
              >
                Solo cambiar de pantalla (caja sigue abierta)
              </button>
              <button
                type="button"
                onClick={() => setShowTerminalExitPrompt(false)}
                className="flex min-h-[36px] w-full items-center justify-center text-xs font-semibold text-[var(--mg-text-muted)]"
              >
                Seguir trabajando
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Ayuda contextual "?" — una sola vez aquí, sirve para todas las pantallas */}
      <Ayuda />
    </div>
  );
}


