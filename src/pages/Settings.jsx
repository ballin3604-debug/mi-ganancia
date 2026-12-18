import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { useBusiness } from '../context/BusinessContext';
import { useTerminal } from '../context/TerminalContext';
import { saveBusinessSettings, renameBusiness, getBusinessSectorConfig, updateBusinessSectorConfig } from '../services/businessSettings';
import { useImageUpload } from '../hooks/useImageUpload';
import { exportFullBackup } from '../services/backup';
import { resetBusinessOperations } from '../services/localReset';
import { verifyOwnerAccessPassword } from '../services/terminalSession';
import { noRememberPasswordProps } from '../utils/noRememberPassword';
import { DEFAULT_CATEGORY_ID, BUSINESS_CATEGORIES, getCategoryById } from '../config/businessCategories';
import { getReceiptFormat, setReceiptFormat, RECEIPT_FORMATS } from '../utils/receiptFormat';
import {
  SALES_CATALOG_VIEWS,
  SALES_CATALOG_LAYOUTS,
  SALES_CATALOG_SORTS,
  getSalesCatalogViewFromSettings,
  normalizeSalesCatalogView,
  getSalesCatalogLayoutFromSettings,
  normalizeSalesCatalogLayout,
  saveSalesCatalogLayoutLocal,
  getSalesCatalogSortFromSettings,
  normalizeSalesCatalogSort,
  saveSalesCatalogSortLocal,
} from '../utils/salesCatalogView';
import { AppIcon } from '../components/icons';
import PasswordInput from '../components/PasswordInput';
import { TicketPreview } from '../components/settings/TicketPreview';
import { ThemePicker } from '../components/settings/ThemePicker';
import { SalesCatalogViewPicker } from '../components/settings/SalesCatalogViewPicker';
import { SalesCatalogLayoutPicker } from '../components/settings/SalesCatalogLayoutPicker';
import { PrintAgentCard } from '../components/settings/PrintAgentCard';
import { TerminalAccessPanel } from '../components/settings/TerminalAccessPanel';
import { UpgradeModal } from '../components/UpgradeScreen';
import { usePlan } from '../hooks/usePlan';
import { useChristmasMode } from '../context/ThemeContext';
import { useDemoMode } from '../context/DemoModeContext';
import { useBranchesOptional } from '../context/BranchContext';
import { WHATSAPP } from '../config/billing';
import { CHRISTMAS_ASSETS, ChristmasSantaHat } from '../components/christmas/ChristmasDecorations';

/* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
   Ajustes · formato lista (liviano, estilo iOS)
   Una sola columna, filas de 56px, editores
   colapsables. Nada de tarjetas pesadas.
   â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

function Chevron() {
  return (
    <svg className="w-[18px] h-[18px] text-[var(--mg-text-faint)] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg className="w-[18px] h-[18px] text-[var(--mg-text-faint)] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
    </svg>
  );
}

function IconBox({ icon, tint }) {
  return (
    <span className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${tint}`}>
      <AppIcon name={icon} size={20} color="currentColor" />
    </span>
  );
}

function Toggle({ on, onChange, ariaLabel }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={ariaLabel}
      onClick={(e) => { e.stopPropagation(); onChange(!on); }}
      className={`h-7 w-[52px] shrink-0 rounded-full p-0.5 transition-colors ${on ? 'bg-[var(--mg-success)]' : 'bg-[var(--mg-border-hover)]'}`}
    >
      <span className={`block h-6 w-6 rounded-full bg-[var(--mg-bg-surface)] shadow transition-transform ${on ? 'translate-x-[24px]' : 'translate-x-0'}`} />
    </button>
  );
}

const BACKUP_LS_PREFIX = 'mg_last_backup_';
const SUPPORT_TIPS = [
  'Hacé una copia de seguridad cada semana y guardala en un lugar seguro.',
  'Mantené tu sistema actualizado para mayor seguridad y nuevas funciones.',
  'Revisá los permisos de tus cajeros antes de dar acceso a un equipo nuevo.',
  'Subí tu QR de cobro para que aparezca al final de cada ticket.',
];

function readLastBackup(businessId) {
  try {
    const raw = localStorage.getItem(`${BACKUP_LS_PREFIX}${businessId || 'default'}`);
    const value = raw ? Number(raw) : null;
    return value && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

function formatBackupLabel(value) {
  if (!value) return 'Sin copias aún';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Sin copias aún';
  const now = new Date();
  const sameYear = date.getFullYear() === now.getFullYear();
  const sameDay = sameYear && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
  const dayMonth = date.toLocaleDateString('es-BO', { day: 'numeric', month: 'short' }).replace('.', '').trim();
  if (sameDay) return `Hoy, ${dayMonth}`;
  return sameYear ? dayMonth : `${dayMonth} ${date.getFullYear()}`;
}

function HubBadge({ children, tone = 'success' }) {
  const tones = {
    success: 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]',
    gold: 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]',
    accent: 'border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] text-[var(--mg-accent-text)]',
    brand: 'border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]',
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${tones[tone] || tones.success}`}>
      {children}
    </span>
  );
}

function HubAction({ children, onClick, disabled = false, ariaLabel }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-4 py-2.5 text-xs font-bold text-[var(--mg-text-primary)] shadow-[var(--mg-shadow-sm)] transition-all hover:border-[var(--mg-border-hover)] hover:bg-[var(--mg-bg-elevated)] active:scale-95 disabled:opacity-50"
    >
      {children}
    </button>
  );
}

function HubCard({ id, icon, tint, title, description, onOpen, children }) {
  return (
    <section
      aria-labelledby={`hub-${id}-title`}
      className="flex flex-col rounded-[26px] border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] shadow-[var(--mg-shadow-sm)] transition-colors hover:border-[var(--mg-border-hover)]"
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Abrir ${title}`}
        className="flex w-full items-start gap-4 px-5 pb-4 pt-5 text-left"
      >
        <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-[20px] ${tint}`}>
          <AppIcon name={icon} size={26} strokeWidth={1.9} />
        </span>
        <span className="min-w-0 flex-1 pt-0.5">
          <span id={`hub-${id}-title`} className="block text-[17px] font-extrabold leading-tight tracking-tight text-[var(--mg-text-primary)]">
            {title}
          </span>
          <span className="mt-1 block text-xs font-medium leading-snug text-[var(--mg-text-muted)]">
            {description}
          </span>
        </span>
        <span className="mt-1 text-[var(--mg-text-muted)]">
          <Chevron />
        </span>
      </button>
      <div className="mt-auto flex min-h-[78px] flex-wrap items-center gap-x-3 gap-y-2 border-t border-[var(--mg-separator)] px-5 py-4">
        {children}
      </div>
    </section>
  );
}

function DetailHeader({ icon, tint, title, description, onBack }) {
  return (
    <div className="flex items-start gap-3 sm:gap-4">
      <button
        type="button"
        onClick={onBack}
        aria-label="Volver a Ajustes"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-[var(--mg-text-secondary)] shadow-[var(--mg-shadow-sm)] transition-all hover:bg-[var(--mg-bg-elevated)] active:scale-95"
      >
        <AppIcon name="volver" size={19} />
      </button>
      <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-[18px] ${tint}`}>
        <AppIcon name={icon} size={23} strokeWidth={1.9} />
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <h1 className="text-xl font-black leading-tight tracking-tight text-[var(--mg-text-primary)] sm:text-2xl">
          {title}
        </h1>
        <p className="mt-0.5 text-xs font-medium leading-snug text-[var(--mg-text-muted)] sm:text-sm">
          {description}
        </p>
      </div>
    </div>
  );
}

function ShortcutRow({ icon, tint, title, description, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3.5 px-4 py-3 text-left transition-colors active:bg-[var(--mg-bg-elevated)] sm:px-5"
    >
      <IconBox icon={icon} tint={tint} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold leading-tight text-[var(--mg-text-primary)]">{title}</span>
        {description && (
          <span className="mt-0.5 block text-xs font-medium text-[var(--mg-text-muted)]">{description}</span>
        )}
      </span>
      <Chevron />
    </button>
  );
}

function SectionCard({ icon, title, description, badge, children }) {
  return (
    <section className="bg-[var(--mg-bg-surface)] rounded-[26px] border border-[var(--mg-border)] shadow-[var(--mg-shadow-sm)] overflow-hidden">
      <div className="flex items-start gap-3 px-4 sm:px-5 py-4 border-b border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)]/35">
        <span className="w-10 h-10 rounded-2xl bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)] flex items-center justify-center shrink-0">
          <AppIcon name={icon} size={19} color="currentColor" />
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm font-black tracking-tight text-[var(--mg-text-primary)]">{title}</h2>
            {badge}
          </div>
          {description && (
            <p className="text-[11px] font-medium leading-snug text-[var(--mg-text-muted)] mt-0.5">{description}</p>
          )}
        </div>
      </div>
      <div className="divide-y divide-[var(--mg-separator)]">{children}</div>
    </section>
  );
}

export default function Settings() {
  const { businessId, admin, user, role } = useAuth();
  const navigate = useNavigate();
  const { business, settings, refreshSettings, refreshBusiness } = useBusiness();
  const { desktopAllowed } = useTerminal();
  const { pickImage, pickLogo, pickQR } = useImageUpload();
  const { plan, planId, loading: planLoading } = usePlan();
  const { christmasMode, setChristmasMode } = useChristmasMode();
  const { demoMode, setDemoMode } = useDemoMode();
  const branchCtx = useBranchesOptional();
  const branches = branchCtx?.branches || [];
  const activeBranch = branchCtx?.activeBranch || null;

  // â”€â”€ Valores guardados â”€â”€
  const savedSlogan = settings?.slogan || '';
  const savedPhone = settings?.phone || '';
  const savedLogo = settings?.logoData || '';
  const savedQr = settings?.qrData || '';
  const savedCategory = settings?.businessCategory || DEFAULT_CATEGORY_ID;
  const savedLegalName = settings?.legalName || '';
  const savedNit = settings?.nit || '';
  const savedCity = settings?.city || '';
  const savedAddress = settings?.address || '';
  const savedFooter = settings?.footerMessage || '';
  const savedShowQr = settings?.showQrOnTicket ?? true;
  const savedShowStock = settings?.sector_config?.features?.stock !== false;
  const savedScanner = settings?.sector_config?.features?.scanner !== false;
  const savedSalesCatalogView = getSalesCatalogViewFromSettings(settings);
  const savedSalesCatalogLayout = getSalesCatalogLayoutFromSettings(settings, undefined, businessId);
  const savedSalesCatalogSort = getSalesCatalogSortFromSettings(settings, undefined, businessId);

  // â”€â”€ Estados editables â”€â”€
  const [slogan, setSlogan] = useState(savedSlogan);
  const [phone, setPhone] = useState(savedPhone);
  const [logoData, setLogoData] = useState(savedLogo);
  const [qrData, setQrData] = useState(savedQr);
  const [businessCategory, setBusinessCategory] = useState(savedCategory);
  const [legalName, setLegalName] = useState(savedLegalName);
  const [nit, setNit] = useState(savedNit);
  const [city, setCity] = useState(savedCity);
  const [address, setAddress] = useState(savedAddress);
  const [footerMessage, setFooterMessage] = useState(savedFooter);
  const [showQrOnTicket, setShowQrOnTicket] = useState(savedShowQr);
  const [showStock, setShowStock] = useState(savedShowStock);
  const [scannerEnabled, setScannerEnabled] = useState(savedScanner);
  const [salesCatalogView, setSalesCatalogView] = useState(savedSalesCatalogView);
  const [salesViewSaving, setSalesViewSaving] = useState(false);
  const [salesViewSaved, setSalesViewSaved] = useState(false);
  const [salesCatalogLayout, setSalesCatalogLayout] = useState(savedSalesCatalogLayout);
  const [salesCatalogSort, setSalesCatalogSort] = useState(savedSalesCatalogSort);
  const [salesLayoutSaving, setSalesLayoutSaving] = useState(false);
  const [salesLayoutSaved, setSalesLayoutSaved] = useState(false);

  // â”€â”€ UI de lista â”€â”€
  const [section, setSection] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [showRubroModal, setShowRubroModal] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [showPlans, setShowPlans] = useState(false);
  const [showTips, setShowTips] = useState(false);

  // Nombre (guardado inmediato, no va al bulk-save)
  const [nameDraft, setNameDraft] = useState('');
  const [nameSaving, setNameSaving] = useState(false);

  // Formato recibo (por dispositivo, inmediato). El rubro define el default:
  // la agencia de licorería arranca en hoja A4.
  const [receiptFormat, setReceiptFormatState] = useState(() => getReceiptFormat(
    getBusinessSectorConfig(settings)?.defaultReceiptFormat,
    savedCategory,
    businessId
  ));

  // Guardado / respaldo
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [backupLoading, setBackupLoading] = useState(false);
  const [backupMsg, setBackupMsg] = useState('');
  const [lastBackupAt, setLastBackupAt] = useState(() => readLastBackup(businessId));
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetPassword, setResetPassword] = useState('');
  const [resetError, setResetError] = useState('');
  const [resettingOps, setResettingOps] = useState(false);
  const [resetSuccessMsg, setResetSuccessMsg] = useState('');

  const logoRef = useRef(null);
  const qrRef = useRef(null);
  const salesViewTimerRef = useRef(null);
  const salesLayoutTimerRef = useRef(null);

  useEffect(() => () => {
    if (salesViewTimerRef.current) clearTimeout(salesViewTimerRef.current);
    if (salesLayoutTimerRef.current) clearTimeout(salesLayoutTimerRef.current);
  }, []);

  useEffect(() => {
    setLastBackupAt(readLastBackup(businessId));
  }, [businessId]);

  useEffect(() => {
    setSlogan(savedSlogan);
    setPhone(savedPhone);
    setLogoData(savedLogo);
    setQrData(savedQr);
    setBusinessCategory(savedCategory);
    setLegalName(savedLegalName);
    setNit(savedNit);
    setCity(savedCity);
    setAddress(savedAddress);
    setFooterMessage(savedFooter);
    setShowQrOnTicket(savedShowQr);
    setShowStock(savedShowStock);
    setScannerEnabled(savedScanner);
    setSalesCatalogView(savedSalesCatalogView);
    setSalesCatalogLayout(savedSalesCatalogLayout);
    setSalesCatalogSort(savedSalesCatalogSort);
    setReceiptFormatState(getReceiptFormat(getBusinessSectorConfig(settings)?.defaultReceiptFormat, savedCategory, businessId));
  }, [savedSlogan, savedPhone, savedLogo, savedQr, savedCategory, savedLegalName, savedNit, savedCity, savedAddress, savedFooter, savedShowQr, savedShowStock, savedScanner, savedSalesCatalogView, savedSalesCatalogLayout, savedSalesCatalogSort, businessId, settings]);

  const changedFields = useMemo(() => {
    const d = [];
    if (slogan !== savedSlogan) d.push('slogan');
    if (phone !== savedPhone) d.push('teléfono');
    if (logoData !== savedLogo) d.push('logo');
    if (qrData !== savedQr) d.push('qr');
    if (businessCategory !== savedCategory) d.push('rubro');
    if (legalName !== savedLegalName) d.push('razón social');
    if (nit !== savedNit) d.push('nit');
    if (city !== savedCity) d.push('ciudad');
    if (address !== savedAddress) d.push('dirección');
    if (footerMessage !== savedFooter) d.push('mensaje');
    if (showQrOnTicket !== savedShowQr) d.push('qr visible');
    if (showStock !== savedShowStock) d.push('stock');
    if (scannerEnabled !== savedScanner) d.push('escáner');
    return d;
  }, [slogan, phone, logoData, qrData, businessCategory, legalName, nit, city, address, footerMessage, showQrOnTicket, showStock, scannerEnabled,
    savedSlogan, savedPhone, savedLogo, savedQr, savedCategory, savedLegalName, savedNit, savedCity, savedAddress, savedFooter, savedShowQr, savedShowStock, savedScanner]);

  const hasChanges = changedFields.length > 0;
  const isSearching = query.trim().length > 0;

  useEffect(() => {
    if (!hasChanges) return;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasChanges]);

  const currentCat = getCategoryById(businessCategory);
  const sectorConfig = getBusinessSectorConfig({ ...settings, businessCategory });
  const isRestaurantMode = !!sectorConfig?.features?.dishes;

  function toggle(id) {
    setOpenId((prev) => (prev === id ? null : id));
    if (id === 'nombre') setNameDraft(business?.name || '');
  }

  // â”€â”€ Búsqueda â”€â”€
  const INDEX = {
    nombre: 'nombre tienda negocio titulo',
    rubro: 'rubro categoria categoria giro tipo comercio',
    logo: 'logo imagen foto marca',
    slogan: 'slogan frase lema',
    telefono: 'telefono whatsapp celular contacto numero llamar',
    qr: 'qr cobro pago tigo bcp qr simple imagen',
    legal: 'razon social legal fiscal factura nombre',
    nit: 'nit tributario impuestos factura',
    ciudad: 'ciudad departamento ubicacion sede',
    direccion: 'direccion domicilio casa matriz ubicacion',
    pie: 'pie mensaje gracias footer ticket',
    formato: 'formato recibo termico hoja a4 impresion impresora',
    impresora: 'impresora impresion automatica agente cocina caja dos termicas ticket',
    verqr: 'mostrar qr ticket imprimir visible',
    stock: 'stock inventario existencias mostrar ocultar restaurante platos',
    scanner: 'escaner escáner scanner codigo barras camara lector activar desactivar',
    vistaVentas: 'vista ventas catalogo catálogo productos tarjetas imagenes imágenes tamaño inventario compacto grande cuadrícula grilla',
    vistaCatalogo: 'vista catalogo catálogo nueva venta cuadrícula clásica filas categoria categoría carrusel horizontal orden alfabetico alfabético mas más vendidos',
    vista: 'vista previa ejemplo probar imprimir test',
    respaldo: 'respaldo copia seguridad exportar descargar json backup',
    reiniciar: 'reiniciar resetear limpiar compras ventas usuarios arqueos cajas egresos deudas clientes inventario',
    admin: 'admin panel administracion',
    accesoPc: 'acceso cajeros computadora pc terminal autorizar equipo perfiles',
    tema: 'tema apariencia colores oscuro claro gourmet clasico yuzen pastel rosa azul diseno diseño estilo veterinaria clinica violeta morado purpura',
    navidad: 'navidad navideño modo fiestas papa noel santa luces nieve gorro decoracion decoración',
    demo: 'demo demostracion demostración presentacion presentación prueba restaurantes vista modulos módulos lanzador',
    sucursales: 'sucursales sucursal sede sedes almacen almacenes',
    soporte: 'soporte ayuda contactar contactar soporte preguntas frecuentes consejos',
  };
  const q = query.trim().toLowerCase();
  function visible(id) {
    if (!isSearching) return true;
    const hay = `${id} ${INDEX[id] || ''} ${rowValue(id)}`.toLowerCase();
    return q.split(/\s+/).every((w) => hay.includes(w));
  }
  function rowValue(id) {
    switch (id) {
      case 'nombre': return business?.name || '';
      case 'rubro': return currentCat.name;
      case 'logo': return logoData ? 'agregado' : 'sin logo';
      case 'slogan': return slogan || '';
      case 'telefono': return phone || '';
      case 'qr': return qrData ? 'agregado' : 'sin qr';
      case 'legal': return legalName || '';
      case 'nit': return nit || '';
      case 'ciudad': return city || '';
      case 'direccion': return address || '';
      case 'pie': return footerMessage || 'gracias por su compra';
      case 'formato': return receiptFormat === 'sheet' ? 'hoja a4' : 'ticket termico 80mm';
      case 'impresora': return 'agente local cocina caja';
      case 'verqr': return showQrOnTicket ? 'sí' : 'no';
      case 'stock': return showStock ? 'visible' : 'oculto';
      case 'scanner': return scannerEnabled ? 'activo' : 'desactivado';
      case 'vistaVentas': return salesCatalogView === SALES_CATALOG_VIEWS.COMPACT ? 'compacta inventario' : 'grande ventas';
      case 'vistaCatalogo': return `${salesCatalogLayout === SALES_CATALOG_LAYOUTS.CAROUSEL ? 'filas categoria carrusel' : 'cuadricula clasica'} ${salesCatalogSort === SALES_CATALOG_SORTS.BEST_SELLING ? 'mas vendidos' : 'alfabetico'}`;
      case 'navidad': return christmasMode ? 'activado navidad' : 'desactivado';
      case 'demo': return demoMode ? 'activado demo' : 'desactivado';
      case 'sucursales': return `${branches.length || 1} sucursal`;
      case 'soporte': return 'abrir ayuda contactar soporte';
      default: return '';
    }
  }
  const expanded = (id) => isSearching || openId === id;

  // â”€â”€ Navegación interna entre el panel y cada sección â”€â”€
  function openSection(next) {
    setSection(next);
    setQuery('');
    setOpenId(null);
    setSearchOpen(false);
    try { window.scrollTo({ top: 0, behavior: 'auto' }); } catch { /* ignore */ }
  }
  function goBackToHub() {
    setSection(null);
    try { window.scrollTo({ top: 0, behavior: 'auto' }); } catch { /* ignore */ }
  }
  function openSupportContact() {
    if (WHATSAPP) {
      window.open(`https://wa.me/${WHATSAPP}?text=${encodeURIComponent('Hola, necesito ayuda con Mi Ganancia.')}`, '_blank', 'noopener,noreferrer');
      return;
    }
    window.dispatchEvent(new Event('mg-open-ayuda'));
  }

  // â”€â”€ Handlers â”€â”€
  async function handleBackup() {
    setBackupLoading(true);
    setBackupMsg('');
    try {
      const counts = await exportFullBackup(businessId, business?.name || settings?.businessName || '');
      setBackupMsg(`âœ“ ${counts.productos} productos · ${counts.ventas} ventas · ${counts.compras} compras · ${counts.egresos} egresos.`);
      const now = Date.now();
      setLastBackupAt(now);
      try { localStorage.setItem(`${BACKUP_LS_PREFIX}${businessId || 'default'}`, String(now)); } catch { /* ignore */ }
    } catch (err) {
      setBackupMsg(err.code === 'OFFLINE' ? 'âš ï¸ ' + err.message : 'âš ï¸ No se pudo generar el respaldo. Revisá tu conexión.');
    } finally {
      setBackupLoading(false);
    }
  }

  function openResetModal() {
    setResetPassword('');
    setResetError('');
    setShowResetModal(true);
  }

  async function handleConfirmResetOperations(e) {
    e.preventDefault();
    if (resettingOps) return;
    setResetError('');
    setResettingOps(true);
    try {
      const ownerPinConfig = settings?.sector_config?.terminalOwnerPin || settings?.sectorConfig?.terminalOwnerPin;
      const ok = await verifyOwnerAccessPassword(resetPassword, ownerPinConfig);
      if (!ok) {
        setResetError('Contraseña de dueño o clave maestra incorrecta.');
        return;
      }
      const res = await resetBusinessOperations(businessId);
      refreshBusiness?.();
      refreshSettings?.();
      setShowResetModal(false);
      setResetPassword('');
      setResetSuccessMsg(
        `âœ“ Reinicio listo: se borraron compras, ventas, egresos, deudas, arqueos, cajas y cajeros. Inventario conservado. Nuevo código de acceso: ${res?.joinCode || '—'}.`
      );
    } catch (err) {
      setResetError(err?.message || 'No se pudo reiniciar el negocio.');
    } finally {
      setResettingOps(false);
    }
  }

  async function handleImagePick(e, setter, maxSize) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = maxSize === 250 ? await pickLogo(file) : await pickImage(file, maxSize);
      if (data) setter(data);
    } catch (err) {
      console.error('Error al leer la imagen:', err);
      alert('No se pudo leer la imagen. Probá con otra foto (JPG o PNG).');
    } finally {
      e.target.value = '';
    }
  }
  async function handleQRPick(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = await pickQR(file);
      if (data) setQrData(data);
    } catch (err) {
      console.error('Error al leer el QR:', err);
      alert('No se pudo leer la imagen del QR. Probá con otra foto.');
    } finally {
      e.target.value = '';
    }
  }
  function handleDiscard() {
    setSlogan(savedSlogan); setPhone(savedPhone); setLogoData(savedLogo);
    setQrData(savedQr); setBusinessCategory(savedCategory); setLegalName(savedLegalName);
    setNit(savedNit); setCity(savedCity); setAddress(savedAddress);
    setFooterMessage(savedFooter); setShowQrOnTicket(savedShowQr);
    setShowStock(savedShowStock);
    setScannerEnabled(savedScanner);
  }
  async function handleSave() {
    setSaving(true);
    try {
      const currentSectorConfig = settings?.sector_config || settings?.sectorConfig || {};
      const nextSectorConfig = {
        ...currentSectorConfig,
        salesCatalogView,
        salesCatalogLayout,
        salesCatalogSort,
        features: {
          ...(currentSectorConfig.features || {}),
          stock: showStock,
          scanner: scannerEnabled,
        },
      };
      const data = {
        slogan, phone, logo_data: logoData, qr_data: qrData,
        business_category: businessCategory, legal_name: legalName.trim(),
        nit: nit.trim(), city: city.trim(), address: address.trim(),
        footer_message: footerMessage.trim(), show_qr: showQrOnTicket,
        sector_config: nextSectorConfig,
      };
      await saveBusinessSettings(businessId, data);
      // Si el rubro nuevo imprime en hoja A4 por defecto, se aplica de una vez
      // en este dispositivo (una preferencia vieja de ticket no debe impedirlo).
      const nextSector = getBusinessSectorConfig({ ...settings, ...data, businessCategory });
      if (businessCategory !== savedCategory && nextSector?.defaultReceiptFormat === RECEIPT_FORMATS.SHEET) {
        setReceiptFormat(RECEIPT_FORMATS.SHEET, businessCategory, businessId);
        setReceiptFormatState(RECEIPT_FORMATS.SHEET);
      }
      refreshSettings(data);
      setSaved(true);
      setOpenId(null);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      console.error(err);
      alert('Error al guardar. Intentá de nuevo.');
    } finally {
      setSaving(false);
    }
  }
  async function handleSaveName() {
    if (nameDraft.trim().length < 2 || nameSaving) return;
    setNameSaving(true);
    try {
      await renameBusiness(businessId, nameDraft.trim());
      await refreshBusiness();
      setOpenId(null);
    } catch (err) {
      alert(err.message || 'No se pudo guardar el nombre.');
    } finally {
      setNameSaving(false);
    }
  }
  function chooseFormat(id) {
    setReceiptFormat(id, businessCategory, businessId);
    setReceiptFormatState(id);
  }
  async function handleSelectSalesCatalogView(nextView) {
    const normalized = normalizeSalesCatalogView(nextView);
    if (normalized === salesCatalogView || salesViewSaving) return;
    const prev = salesCatalogView;
    setSalesCatalogView(normalized);
    if (!businessId) return;
    setSalesViewSaving(true);
    setSalesViewSaved(false);
    try {
      const nextSector = await updateBusinessSectorConfig(businessId, (sector) => ({
        ...sector,
        salesCatalogView: normalized,
      }));
      refreshSettings({ sector_config: nextSector });
      setSalesViewSaved(true);
      if (salesViewTimerRef.current) clearTimeout(salesViewTimerRef.current);
      salesViewTimerRef.current = setTimeout(() => setSalesViewSaved(false), 2500);
    } catch (err) {
      console.error(err);
      setSalesCatalogView(prev);
      alert('No se pudo guardar el tamaño de productos en Ventas. Intentá de nuevo.');
    } finally {
      setSalesViewSaving(false);
    }
  }
  async function handleSelectSalesCatalogLayout(nextLayout) {
    const normalized = normalizeSalesCatalogLayout(nextLayout);
    if (normalized === salesCatalogLayout || salesLayoutSaving) return;
    const prev = salesCatalogLayout;
    setSalesCatalogLayout(normalized);
    saveSalesCatalogLayoutLocal(normalized, businessId);
    if (!businessId) return;
    setSalesLayoutSaving(true);
    setSalesLayoutSaved(false);
    try {
      const nextSector = await updateBusinessSectorConfig(businessId, (sector) => ({
        ...sector,
        salesCatalogLayout: normalized,
      }));
      refreshSettings({ sector_config: nextSector });
      setSalesLayoutSaved(true);
      if (salesLayoutTimerRef.current) clearTimeout(salesLayoutTimerRef.current);
      salesLayoutTimerRef.current = setTimeout(() => setSalesLayoutSaved(false), 2500);
    } catch (err) {
      console.error(err);
      setSalesCatalogLayout(prev);
      saveSalesCatalogLayoutLocal(prev, businessId);
      alert('No se pudo guardar la vista del catálogo en Nueva Venta. Intentá de nuevo.');
    } finally {
      setSalesLayoutSaving(false);
    }
  }
  async function handleSelectSalesCatalogSort(nextSort) {
    const normalized = normalizeSalesCatalogSort(nextSort);
    if (normalized === salesCatalogSort || salesLayoutSaving) return;
    const prev = salesCatalogSort;
    setSalesCatalogSort(normalized);
    saveSalesCatalogSortLocal(normalized, businessId);
    if (!businessId) return;
    setSalesLayoutSaving(true);
    setSalesLayoutSaved(false);
    try {
      const nextSector = await updateBusinessSectorConfig(businessId, (sector) => ({
        ...sector,
        salesCatalogSort: normalized,
      }));
      refreshSettings({ sector_config: nextSector });
      setSalesLayoutSaved(true);
      if (salesLayoutTimerRef.current) clearTimeout(salesLayoutTimerRef.current);
      salesLayoutTimerRef.current = setTimeout(() => setSalesLayoutSaved(false), 2500);
    } catch (err) {
      console.error(err);
      setSalesCatalogSort(prev);
      saveSalesCatalogSortLocal(prev, businessId);
      alert('No se pudo guardar el orden de productos en Nueva Venta. Intentá de nuevo.');
    } finally {
      setSalesLayoutSaving(false);
    }
  }

  const inputCls = 'mg-input text-sm font-medium !py-2 !rounded-lg';
  const hintCls = 'text-[11px] text-[var(--mg-text-muted)] leading-snug';

  function Row({ id, icon, tint, title, value, right, onOpen, disabled = false, badge }) {
    if (!visible(id)) return null;
    const isOpen = !disabled && openId === id && !onOpen;
    return (
      <div>
        <button
          type="button"
          disabled={disabled}
          aria-disabled={disabled}
          onClick={() => {
            if (disabled) return;
            if (onOpen) onOpen();
            else toggle(id);
          }}
          className={`w-full flex items-center gap-3.5 px-4 sm:px-5 min-h-[72px] py-3 text-left transition-colors ${
            disabled ? 'cursor-default opacity-75' : 'active:bg-[var(--mg-bg-elevated)]'
          }`}
        >
          <IconBox icon={icon} tint={tint} />
          <span className="flex-1 min-w-0">
            <span className="flex items-center gap-2 flex-wrap">
              <span className="block text-sm font-bold text-[var(--mg-text-primary)] leading-tight">{title}</span>
              {badge && (
                <span className="rounded-full border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-[var(--mg-gold-text)]">
                  {badge}
                </span>
              )}
            </span>
            <span className="block text-xs text-[var(--mg-text-muted)] truncate font-medium mt-0.5">{value}</span>
          </span>
          {right || (disabled ? <LockIcon /> : <Chevron />)}
        </button>
        {isOpen && <Editor id={id} />}
      </div>
    );
  }

  function Editor({ id }) {
    switch (id) {
      case 'nombre':
        return (
          <div className="px-3 pb-3 pt-1 border-t border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)]/40">
            <input value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} maxLength={60} placeholder="Ej: Tienda Don Freddy" className={inputCls} autoFocus={!isSearching} />
            <div className="flex gap-2 mt-2">
              <button type="button" onClick={handleSaveName} disabled={nameDraft.trim().length < 2 || nameSaving} className="mg-btn-primary !py-2 text-xs flex-1 disabled:opacity-50">
                {nameSaving ? 'Guardando…' : 'Guardar nombre'}
              </button>
            </div>
          </div>
        );
      case 'rubro':
        return (
          <div className="px-3 pb-3 pt-2 border-t border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)]/40 space-y-2">
            <button type="button" onClick={() => setShowRubroModal(true)} className="w-full flex items-center gap-2 bg-[var(--mg-bg-surface)] border border-[var(--mg-border)] rounded-lg px-3 py-2 text-sm font-semibold active:scale-[0.99]">
              <span className="text-base">{currentCat.emoji}</span>
              <span className="flex-1 text-left truncate">{currentCat.name}</span>
              <span className="text-xs font-bold text-[var(--mg-accent-text)]">Cambiar</span>
            </button>
            <div className="text-[11px] leading-snug text-[var(--mg-text-muted)]">
              <p className="font-semibold text-[var(--mg-text-secondary)]">Configuración base preparada para este rubro:</p>
              <p>Unidades disponibles: {sectorConfig.unitLabels.join(', ')}</p>
              <p>Unidad por defecto: {sectorConfig.defaultUnit}</p>
              {sectorConfig.optionalFields.length > 0 && (
                <p>Campos opcionales futuros: volumen, graduación alcohólica y procedencia.</p>
              )}
              <p className="mt-1 text-[var(--mg-text-faint)]">Las funciones específicas del rubro se habilitarán en próximas fases.</p>
            </div>
          </div>
        );
      case 'logo':
        return (
          <div className="px-3 pb-3 pt-2 border-t border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)]/40 flex items-center gap-3">
            {logoData
              ? <img src={logoData} alt="Logo" className="w-12 h-12 rounded-lg object-contain border border-[var(--mg-border)]" />
              : <span className="w-12 h-12 rounded-lg bg-[var(--mg-bg-section)] border border-dashed border-[var(--mg-border)] flex items-center justify-center"><AppIcon name="tienda" size={18} /></span>}
            <div className="flex-1 flex gap-2">
              <button type="button" onClick={() => logoRef.current?.click()} className="mg-btn-secondary !py-2 text-xs flex-1">{logoData ? 'Cambiar' : 'Subir'}</button>
              {logoData && <button type="button" onClick={() => setLogoData('')} className="px-3 py-2 rounded-lg text-xs font-bold text-[var(--mg-danger)] bg-[var(--mg-danger-bg)]">Quitar</button>}
            </div>
          </div>
        );
      case 'slogan':
        return (
          <div className="px-3 pb-3 pt-2 border-t border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)]/40">
            <input value={slogan} onChange={(e) => setSlogan(e.target.value)} maxLength={80} placeholder='Ej: "La mejor tienda del barrio"' className={inputCls} />
          </div>
        );
      case 'telefono':
        return (
          <div className="px-3 pb-3 pt-2 border-t border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)]/40">
            <input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} inputMode="tel" placeholder="Ej: +591 70000000" className={inputCls} />
          </div>
        );
      case 'qr':
        return (
          <div className="px-3 pb-3 pt-2 border-t border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)]/40 flex items-center gap-3">
            {qrData
              ? <img src={qrData} alt="QR" className="w-12 h-12 rounded-lg object-contain border border-[var(--mg-border)] bg-white p-0.5" />
              : <span className="w-12 h-12 rounded-lg bg-[var(--mg-bg-section)] border border-dashed border-[var(--mg-border)] flex items-center justify-center"><AppIcon name="qr" size={18} /></span>}
            <div className="flex-1 flex gap-2">
              <button type="button" onClick={() => qrRef.current?.click()} className="mg-btn-secondary !py-2 text-xs flex-1">{qrData ? 'Cambiar' : 'Subir'}</button>
              {qrData && <button type="button" onClick={() => setQrData('')} className="px-3 py-2 rounded-lg text-xs font-bold text-[var(--mg-danger)] bg-[var(--mg-danger-bg)]">Quitar</button>}
            </div>
          </div>
        );
      case 'legal':
        return (
          <div className="px-3 pb-3 pt-2 border-t border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)]/40">
            <input value={legalName} onChange={(e) => setLegalName(e.target.value)} maxLength={120} placeholder="Ej: Comercial Alan S.R.L." className={inputCls} />
          </div>
        );
      case 'nit':
        return (
          <div className="px-3 pb-3 pt-2 border-t border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)]/40">
            <input value={nit} onChange={(e) => setNit(e.target.value)} maxLength={30} inputMode="numeric" placeholder="Ej: 1029384019" className={inputCls} />
          </div>
        );
      case 'ciudad':
        return (
          <div className="px-3 pb-3 pt-2 border-t border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)]/40">
            <input value={city} onChange={(e) => setCity(e.target.value)} maxLength={80} placeholder="Ej: Santa Cruz de la Sierra" className={inputCls} />
          </div>
        );
      case 'direccion':
        return (
          <div className="px-3 pb-3 pt-2 border-t border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)]/40">
            <input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={200} placeholder="Ej: Av. San Martín #1420" className={inputCls} />
          </div>
        );
      case 'pie':
        return (
          <div className="px-3 pb-3 pt-2 border-t border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)]/40">
            <input value={footerMessage} onChange={(e) => setFooterMessage(e.target.value)} maxLength={160} placeholder="¡Gracias por su compra!" className={inputCls} />
          </div>
        );
      case 'formato':
        return (
          <div className="border-t border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)]/40">
            {[
              { id: RECEIPT_FORMATS.THERMAL, t: 'Ticket térmico', s: 'Rollo 80mm · impresora de tickets' },
              { id: RECEIPT_FORMATS.SHEET, t: 'Recibo en hoja', s: 'Carta / A4 · ideal para PDF y WhatsApp' },
            ].map((op) => {
              const act = receiptFormat === op.id;
              return (
                <button key={op.id} type="button" onClick={() => chooseFormat(op.id)} className="w-full flex items-center gap-3 px-3 py-2.5 text-left active:bg-white">
                  <span className="flex-1 min-w-0">
                    <span className="block text-[13px] font-semibold">{op.t}</span>
                    <span className="block text-[11px] text-[var(--mg-text-muted)]">{op.s}</span>
                  </span>
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-black shrink-0 ${act ? 'bg-[var(--mg-accent)] text-white' : 'border border-[var(--mg-border)] text-transparent'}`}>âœ“</span>
                </button>
              );
            })}
            <p className={`px-3 pb-2.5 ${hintCls}`}>Se guarda para este negocio.</p>
          </div>
        );
      case 'respaldo':
        return (
          <div className="px-3 pb-3 pt-2 border-t border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)]/40 space-y-2">
            <p className={hintCls}>Archivo .JSON con productos, ventas, compras, egresos y clientes. Hacelo cada semana.</p>
            <button type="button" onClick={handleBackup} disabled={backupLoading} className="mg-btn-primary !py-2.5 text-xs w-full disabled:opacity-50 flex items-center justify-center gap-2">
              {backupLoading ? 'Preparando…' : 'Exportar todos los datos (.JSON)'}
            </button>
            {backupMsg && (
              <p className={`text-[11px] font-bold leading-snug rounded-lg px-2.5 py-2 border ${backupMsg.startsWith('âœ“') ? 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]' : 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]'}`}>
                {backupMsg}
              </p>
            )}
          </div>
        );
      default:
        return null;
    }
  }

  const showNegocio = ['nombre', 'rubro', 'logo', 'slogan', 'telefono', 'qr'].some(visible);
  const showFiscal = ['legal', 'nit', 'ciudad', 'direccion'].some(visible);
  const showTicket = isSearching
    ? ['formato', 'verqr', 'vista', 'pie'].some(visible)
    : true;
  const showDatos = isSearching
    ? ['respaldo', 'reiniciar', 'admin'].some(visible)
    : true;
  const showApariencia = visible('tema') || visible('navidad');
  const showOperacion = visible('vistaCatalogo') || visible('vistaVentas') || visible('scanner') || (isRestaurantMode && visible('stock'));
  const showPrint = visible('impresora');
  const showAccesoPc = desktopAllowed && (role === 'owner' || admin) && visible('accesoPc');
  const showDemo = (role === 'owner' || admin) && visible('demo');

  const backupLabel = formatBackupLabel(lastBackupAt);
  const branchCount = branches.length || 1;
  const branchLabel = branchCount > 1 ? `${branchCount} sucursales` : '1 sucursal';
  const cityLabel = city.trim() || activeBranch?.city || activeBranch?.name || currentCat.name;

  const SECTION_ROWS = {
    negocio: ['nombre', 'rubro', 'logo', 'slogan', 'telefono', 'qr', 'legal', 'nit', 'ciudad', 'direccion', 'sucursales'],
    diseno: ['tema', 'navidad', 'vistaCatalogo', 'vistaVentas', 'scanner', 'stock', 'demo'],
    info: ['respaldo', 'reiniciar', 'admin'],
    usuarios: ['accesoPc'],
    reportes: ['formato', 'verqr', 'vista', 'pie', 'impresora'],
    soporte: ['soporte'],
  };
  const SECTION_INDEX = {
    negocio: 'mi negocio negocio tienda datos sucursales marca logo plan',
    diseno: 'diseno diseño plantillas catalogo catálogo apariencia visual tema colores',
    info: 'informacion información rendimiento copias mantenimiento respaldo backup',
    usuarios: 'usuarios permisos equipo cajeros dueño roles',
    reportes: 'ventas reportes analisis análisis ticket recibos impresion impresión',
    soporte: 'soporte ayuda contactar contacto preguntas',
  };
  function sectionMatches(id) {
    if (!isSearching) return true;
    const words = q.split(/\s+/);
    const hay = `${id} ${SECTION_INDEX[id] || ''}`.toLowerCase();
    if (words.every((w) => hay.includes(w))) return true;
    return (SECTION_ROWS[id] || []).some((rowId) => visible(rowId));
  }
  const anySectionMatch = Object.keys(SECTION_ROWS).some(sectionMatches);
  const hasLogo = !!logoData;

  return (
    <div className="max-w-5xl mx-auto px-4 pt-4 pb-40 lg:pb-24">
      <input ref={logoRef} type="file" accept="image/*" aria-label="Seleccionar logo" className="hidden" onChange={(e) => handleImagePick(e, setLogoData, 250)} />
      <input ref={qrRef} type="file" accept="image/*" aria-label="Seleccionar QR" className="hidden" onChange={handleQRPick} />

      {!section ? (
        <>
          <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3.5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[20px] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)] sm:h-14 sm:w-14">
                <AppIcon name="ajustes" size={25} strokeWidth={1.9} />
              </span>
              <div className="min-w-0">
                <h1 className="text-2xl font-black leading-tight tracking-tight text-[var(--mg-text-primary)] sm:text-3xl">
                  Ajustes
                </h1>
                <p className="mt-1 text-xs font-medium leading-snug text-[var(--mg-text-muted)] sm:text-sm">
                  Configura tu sistema de forma simple y segura
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {hasChanges && (
                <span className="rounded-full border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-[var(--mg-gold-text)]">
                  {changedFields.length} sin guardar
                </span>
              )}
              {saved && (
                <span className="rounded-full border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-[var(--mg-success-text)]">
                  Guardado âœ“
                </span>
              )}
              <span className="inline-flex items-center gap-2 rounded-full border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-3.5 py-2 text-[11px] font-bold text-[var(--mg-success-text)]">
                <AppIcon name="permisos" size={15} />
                Tu información está protegida
              </span>
            </div>
          </header>

          <div className="relative mt-5 max-w-md">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--mg-text-muted)]">
              <AppIcon name="search" size={16} />
            </span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar ajustes… (QR, NIT, recibo…)"
              aria-label="Buscar ajustes"
              className="mg-input !py-2.5 !pl-10 !pr-10 text-sm font-medium !rounded-2xl"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--mg-bg-section)] text-xs font-bold text-[var(--mg-text-muted)]"
              >
                âœ•
              </button>
            )}
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 sm:gap-5">
            {sectionMatches('negocio') && (
              <HubCard
                id="negocio"
                icon="tienda"
                tint="bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]"
                title="Mi Negocio"
                description="Datos de tu negocio y sucursales"
                onOpen={() => openSection('negocio')}
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)]">
                    {hasLogo ? (
                      <img src={logoData} alt="" className="h-full w-full object-contain p-1" />
                    ) : (
                      <AppIcon name="tienda" size={19} className="text-[var(--mg-text-muted)]" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-extrabold leading-tight text-[var(--mg-text-primary)]">
                      {business?.name || 'Mi negocio'}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] font-medium text-[var(--mg-text-muted)]">
                      {cityLabel}
                    </span>
                  </span>
                </div>
                <span className="inline-flex shrink-0 items-center rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 py-1 text-[10px] font-bold text-[var(--mg-text-secondary)]">
                  {branchLabel}
                </span>
              </HubCard>
            )}

            {sectionMatches('diseno') && (
              <HubCard
                id="diseno"
                icon="paleta"
                tint="bg-[var(--mg-accent-bg)] text-[var(--mg-accent-text)]"
                title="Diseño"
                description="Plantillas, catálogo y apariencia visual"
                onOpen={() => openSection('diseno')}
              >
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                  <span className="text-[11px] font-medium text-[var(--mg-text-muted)]">Estado del diseño</span>
                  <HubBadge tone="success">Activo</HubBadge>
                </div>
                <HubAction onClick={() => openSection('diseno')}>Configurar</HubAction>
              </HubCard>
            )}

            {sectionMatches('info') && (
              <HubCard
                id="info"
                icon="info"
                tint="bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]"
                title="Información"
                description="Rendimiento, copias y mantenimiento"
                onOpen={() => openSection('info')}
              >
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium leading-snug text-[var(--mg-text-muted)]">
                    Última copia: {backupLabel}
                  </span>
                  {lastBackupAt && (
                    <span className="text-[var(--mg-success-text)]">
                      <AppIcon name="ok" size={14} />
                    </span>
                  )}
                </div>
                <HubAction onClick={handleBackup} disabled={backupLoading}>
                  {backupLoading ? 'Respaldando…' : 'Respaldar'}
                </HubAction>
              </HubCard>
            )}

            {sectionMatches('usuarios') && (
              <HubCard
                id="usuarios"
                icon="equipo"
                tint="bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]"
                title="Usuarios y Permisos"
                description="Controla quién puede usar el sistema"
                onOpen={() => openSection('usuarios')}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <div className="flex shrink-0 -space-x-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[var(--mg-bg-surface)] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]">
                      <AppIcon name="corona" size={13} />
                    </span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[var(--mg-bg-surface)] bg-[var(--mg-accent-bg)] text-[var(--mg-accent-text)]">
                      <AppIcon name="usuario" size={13} />
                    </span>
                  </div>
                  <span className="truncate text-xs font-bold text-[var(--mg-text-primary)]">Dueño y Cajeros</span>
                </div>
                <HubAction onClick={() => navigate('/equipo')}>Gestionar usuarios</HubAction>
              </HubCard>
            )}

            {sectionMatches('reportes') && (
              <HubCard
                id="reportes"
                icon="reportes"
                tint="bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]"
                title="Ventas y Reportes"
                description="Reportes y análisis de tu negocio"
                onOpen={() => openSection('reportes')}
              >
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                  <span className="text-[11px] font-medium text-[var(--mg-text-muted)]">Reportes disponibles</span>
                  <HubBadge tone="success">Todo listo</HubBadge>
                </div>
                <HubAction onClick={() => navigate('/reportes')}>Ver reportes</HubAction>
              </HubCard>
            )}

            {sectionMatches('soporte') && (
              <HubCard
                id="soporte"
                icon="soporte"
                tint="bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]"
                title="Soporte"
                description="¿Necesitas ayuda?"
                onOpen={() => openSection('soporte')}
              >
                <p className="min-w-0 flex-1 text-[11px] font-medium leading-snug text-[var(--mg-text-muted)]">
                  Escríbenos si tienes alguna duda
                </p>
                <HubAction onClick={openSupportContact}>Contactar</HubAction>
              </HubCard>
            )}
          </div>

          {isSearching && !anySectionMatch && (
            <p className="mt-10 text-center text-sm text-[var(--mg-text-muted)]">Sin resultados para “{query}”.</p>
          )}

          {backupMsg && (
            <p
              role="status"
              className={`mt-4 rounded-2xl border px-3.5 py-2.5 text-[11px] font-bold leading-snug ${
                backupMsg.startsWith('âœ“')
                  ? 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]'
                  : 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]'
              }`}
            >
              {backupMsg}
            </p>
          )}

          <section className="mt-5 rounded-[24px] border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-4 py-3.5 sm:px-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]">
                  <AppIcon name="bombilla" size={18} />
                </span>
                <p className="text-xs font-semibold leading-snug text-[var(--mg-gold-text)]">
                  <span className="font-black">Consejo:</span> Mantén tu sistema actualizado para mayor seguridad y nuevas funciones.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTips((prev) => !prev)}
                className="shrink-0 self-start text-xs font-black text-[var(--mg-gold-text)] underline-offset-2 hover:underline sm:self-auto"
              >
                {showTips ? 'Ver menos' : 'Ver más â†’'}
              </button>
            </div>
            <AnimatePresence initial={false}>
              {showTips && (
                <motion.ul
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mt-3 space-y-1.5 overflow-hidden border-t border-[var(--mg-gold-border)] pt-3"
                >
                  {SUPPORT_TIPS.map((tip, index) => (
                    <li key={index} className="flex items-start gap-2 text-[11px] font-medium leading-snug text-[var(--mg-gold-text)]">
                      <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--mg-gold)]" />
                      <span>{tip}</span>
                    </li>
                  ))}
                </motion.ul>
              )}
            </AnimatePresence>
          </section>
        </>
      ) : section === 'negocio' ? (
        <>
          <DetailHeader
            icon="tienda"
            tint="bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]"
            title="Mi Negocio"
            description="Datos de tu negocio y sucursales"
            onBack={goBackToHub}
          />
          <div className="mt-5 space-y-4 sm:space-y-5">
            {showNegocio && (
              <SectionCard
                icon="tienda"
                title="Mi negocio"
                description="Identidad, contacto y marca que ve tu equipo."
              >
                <Row id="nombre" icon="tienda" tint="bg-[var(--mg-accent-bg)] text-[var(--mg-accent-text)]" title="Nombre" value={business?.name || 'Sin nombre'} />
                <Row id="rubro" icon="etiqueta" tint="bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]" title="Rubro" value={`${currentCat.emoji} ${currentCat.name}`} />
                <Row
                  id="logo" icon="galeria" tint="bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]" title="Logo" value={logoData ? 'Agregado · visible en la app' : 'Sin logo'}
                  right={logoData
                    ? <img src={logoData} alt="" className="w-10 h-10 rounded-xl object-contain border border-[var(--mg-border)]" />
                    : <Chevron />}
                />
                <Row id="slogan" icon="texto" tint="bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]" title="Slogan" value={slogan || 'Añadir frase del recibo…'} />
                <Row id="telefono" icon="llamar" tint="bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]" title="Teléfono / WhatsApp" value={phone || 'Añadir número…'} />
                <Row
                  id="qr" icon="qr" tint="bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]" title="QR de cobro" value={qrData ? 'Agregado' : 'Sin QR · Tigo, BCP, BNB…'}
                  right={qrData
                    ? <img src={qrData} alt="" className="w-10 h-10 rounded-xl object-contain border border-[var(--mg-border)] bg-white" />
                    : <Chevron />}
                />
              </SectionCard>
            )}

            <SectionCard
              icon="sucursales"
              title="Sucursales"
              description="Sedes y almacenes donde opera tu negocio."
            >
              <ShortcutRow
                icon="sucursales"
                tint="bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]"
                title="Administrar sucursales"
                description={`${branchLabel}${activeBranch?.name ? ` · ${activeBranch.name}` : ''}`}
                onClick={() => navigate('/sucursales')}
              />
            </SectionCard>

            {showFiscal && (
              <SectionCard
                icon="carnet"
                title="Facturación y dirección"
                description="Datos fiscales para facturas y reportes."
                badge={(
                  <span className="rounded-full border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-2.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-[var(--mg-gold-text)]">
                    ¡Próximamente!
                  </span>
                )}
              >
                <Row id="legal" icon="carnet" tint="bg-[var(--mg-accent-bg)] text-[var(--mg-accent-text)]" title="Razón social" value="Disponible muy pronto" disabled badge="Próximamente" />
                <Row id="nit" icon="recibo" tint="bg-[var(--mg-accent-bg)] text-[var(--mg-accent-text)]" title="NIT" value="Disponible muy pronto" disabled badge="Próximamente" />
                <Row id="ciudad" icon="sucursales" tint="bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]" title="Ciudad" value="Disponible muy pronto" disabled badge="Próximamente" />
                <Row id="direccion" icon="sucursales" tint="bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]" title="Dirección" value="Disponible muy pronto" disabled badge="Próximamente" />
                <div className="px-4 sm:px-5 py-3 bg-[var(--mg-gold-bg)]/30">
                  <p className="text-[11px] font-medium leading-snug text-[var(--mg-gold-text)]">
                    Estamos preparando la facturación con NIT y dirección fiscal. Muy pronto vas a poder completar estos datos desde aquí.
                  </p>
                </div>
              </SectionCard>
            )}

            <SectionCard
              icon="plan"
              title="Plan actual"
              description="Gestioná tu suscripción y funciones disponibles."
            >
              <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] px-3 py-1 text-[10px] font-black uppercase tracking-wider text-[var(--mg-accent-text)]">
                      <AppIcon name="plan" size={12} /> Plan {plan.name}
                    </span>
                    {!planLoading && planId === 'premium' && <HubBadge tone="success">Premium activo</HubBadge>}
                  </div>
                  <p className="mt-2 text-xs font-medium leading-snug text-[var(--mg-text-muted)]">
                    Mejorá tu plan para desbloquear más sucursales, usuarios y reportes.
                  </p>
                </div>
                {!planLoading && planId !== 'premium' && (
                  <button
                    type="button"
                    onClick={() => setShowPlans(true)}
                    className="mg-btn-primary !py-2.5 !px-4 text-xs !rounded-xl inline-flex items-center justify-center gap-1.5 shrink-0"
                  >
                    <AppIcon name="plan" size={14} />
                    Mejorar plan
                  </button>
                )}
              </div>
            </SectionCard>
          </div>
        </>
      ) : section === 'diseno' ? (
        <>
          <DetailHeader
            icon="paleta"
            tint="bg-[var(--mg-accent-bg)] text-[var(--mg-accent-text)]"
            title="Diseño"
            description="Plantillas, catálogo y apariencia visual"
            onBack={goBackToHub}
          />
          <div className="mt-5 space-y-4 sm:space-y-5">
            {showApariencia && (
              <SectionCard
                icon="galeria"
                title="Apariencia"
                description="Elegí el look de tu app. Se aplica al instante para este negocio."
              >
                {visible('navidad') && (
                  <div className="w-full flex items-center gap-3.5 px-4 sm:px-5 min-h-[76px] py-3.5 bg-[var(--mg-bg-elevated)]/25">
                    <span className="w-11 h-11 rounded-2xl bg-[var(--mg-danger-bg)] border border-[var(--mg-danger-border)] flex items-center justify-center shrink-0">
                      <img src={CHRISTMAS_ASSETS.hollyBellPng} alt="" aria-hidden="true" className="w-7 h-7 object-contain" />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="flex items-center gap-2 flex-wrap">
                        <span className="block text-sm font-bold leading-tight text-[var(--mg-text-primary)]">
                          Modo Navideño
                        </span>
                        {christmasMode && (
                          <span className="rounded-full border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-[var(--mg-success-text)]">
                            Activo ðŸŽ„
                          </span>
                        )}
                      </span>
                      <span className="block text-xs text-[var(--mg-text-muted)] font-medium mt-0.5">
                        Activa luces parpadeantes, gorros navideños, nieve sutil y a Papá Noel en toda la app. Se guarda para este negocio.
                      </span>
                    </span>
                    <Toggle on={christmasMode} onChange={setChristmasMode} ariaLabel="Modo Navideño" />
                  </div>
                )}
                {visible('tema') && (
                  <div className="p-4 sm:p-5">
                    <ThemePicker bare />
                  </div>
                )}
              </SectionCard>
            )}

            {showOperacion && (
              <SectionCard
                icon="scan"
                title="Catálogo y operación"
                description="Elegí qué herramientas y vista querés usar al trabajar."
              >
                {visible('vistaCatalogo') && (
                  <SalesCatalogLayoutPicker
                    layout={salesCatalogLayout}
                    onLayoutChange={handleSelectSalesCatalogLayout}
                    sortMode={salesCatalogSort}
                    onSortChange={handleSelectSalesCatalogSort}
                    disabled={salesLayoutSaving}
                    saved={salesLayoutSaved}
                  />
                )}
                {visible('vistaVentas') && (
                  <SalesCatalogViewPicker
                    value={salesCatalogView}
                    onChange={handleSelectSalesCatalogView}
                    disabled={salesViewSaving}
                    saved={salesViewSaved}
                  />
                )}
                {visible('scanner') && (
                  <div className="w-full flex items-center gap-3.5 px-4 sm:px-5 min-h-[72px] py-3">
                    <IconBox icon="scan" tint="bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]" />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-bold leading-tight text-[var(--mg-text-primary)]">Escáner de códigos</span>
                      <span className="block text-xs text-[var(--mg-text-muted)] font-medium mt-0.5">
                        Si lo desactivás, ocultás los botones de escaneo en Ventas, Inventario y Compras.
                      </span>
                    </span>
                    <Toggle on={scannerEnabled} onChange={setScannerEnabled} />
                  </div>
                )}
                {isRestaurantMode && visible('stock') && (
                  <div className="w-full flex items-center gap-3.5 px-4 sm:px-5 min-h-[72px] py-3">
                    <IconBox icon="paquete" tint="bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]" />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-bold leading-tight text-[var(--mg-text-primary)]">Mostrar stock</span>
                      <span className="block text-xs text-[var(--mg-text-muted)] font-medium mt-0.5">
                        Si lo desactivás, ocultás existencias y alertas. Tus datos no se borran.
                      </span>
                    </span>
                    <Toggle on={showStock} onChange={setShowStock} />
                  </div>
                )}
              </SectionCard>
            )}

            {showDemo && (
              <SectionCard
                icon="cuadricula"
                title="Modo demo"
                description="Vista sencilla para presentar la app a otros restaurantes."
              >
                <div className="w-full flex items-center gap-3.5 px-4 sm:px-5 min-h-[76px] py-3.5">
                  <IconBox icon="cuadricula" tint="bg-[var(--mg-accent-bg)] text-[var(--mg-accent-text)]" />
                  <span className="flex-1 min-w-0">
                    <span className="flex items-center gap-2 flex-wrap">
                      <span className="block text-sm font-bold leading-tight text-[var(--mg-text-primary)]">
                        Modo demo
                      </span>
                      {demoMode && (
                        <span className="rounded-full border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-[var(--mg-success-text)]">
                          Activo
                        </span>
                      )}
                    </span>
                    <span className="block text-xs text-[var(--mg-text-muted)] font-medium mt-0.5">
                      Muestra solo Módulos, Inicio, Ventas, Caja y Menú. El resto queda en “Más módulos”. Se guarda para este negocio.
                    </span>
                  </span>
                  <Toggle on={demoMode} onChange={(next) => setDemoMode(next)} ariaLabel="Modo demo" />
                </div>
                {demoMode && (
                  <div className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center gap-2.5">
                    <p className="flex-1 text-[11px] font-medium leading-snug text-[var(--mg-text-muted)]">
                      La app ya está en vista de demo. El inicio abre la vista de módulos con los 4 accesos principales.
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate('/modulos')}
                      className="mg-btn-primary !py-2.5 !px-4 text-xs !rounded-xl flex items-center justify-center gap-1.5 shrink-0"
                    >
                      <AppIcon name="cuadricula" size={14} />
                      Abrir vista de módulos
                    </button>
                  </div>
                )}
              </SectionCard>
            )}
          </div>
        </>
      ) : section === 'info' ? (
        <>
          <DetailHeader
            icon="info"
            tint="bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]"
            title="Información"
            description="Rendimiento, copias y mantenimiento"
            onBack={goBackToHub}
          />
          <div className="mt-5 space-y-4 sm:space-y-5">
            <SectionCard
              icon="respaldo"
              title="Copia de seguridad"
              description="Descargá un archivo con toda la información de tu negocio."
            >
              <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-[var(--mg-text-primary)]">Última copia</span>
                    {lastBackupAt && (
                      <span className="text-[var(--mg-success-text)]">
                        <AppIcon name="ok" size={15} />
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs font-medium leading-snug text-[var(--mg-text-muted)]">
                    {backupLabel} · Archivo .JSON con productos, ventas, compras, egresos y clientes.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleBackup}
                  disabled={backupLoading}
                  className="mg-btn-primary !py-2.5 !px-4 text-xs !rounded-xl inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
                >
                  <AppIcon name="respaldo" size={14} />
                  {backupLoading ? 'Respaldando…' : 'Respaldar'}
                </button>
              </div>
              {backupMsg && (
                <div className="px-4 pb-4 sm:px-5">
                  <p className={`text-[11px] font-bold leading-snug rounded-lg px-2.5 py-2 border ${backupMsg.startsWith('âœ“') ? 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]' : 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]'}`}>
                    {backupMsg}
                  </p>
                </div>
              )}
            </SectionCard>

            {showDatos && (
              <SectionCard
                icon="respaldo"
                title="Datos y respaldo"
                description="Tu información, siempre bajo tu control."
              >
                <Row id="respaldo" icon="respaldo" tint="bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]" title="Respaldo" value="Exportar .JSON" />
                {(role === 'owner' || admin) && businessId && visible('reiniciar') && (
                  <div>
                    <button
                      type="button"
                      onClick={openResetModal}
                      className="w-full flex items-center gap-3.5 px-4 sm:px-5 min-h-[72px] py-3 text-left active:bg-[var(--mg-bg-elevated)]"
                    >
                      <IconBox icon="eliminar" tint="bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]" />
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-bold leading-tight text-[var(--mg-danger)]">
                          Reiniciar todo (conservar inventario)
                        </span>
                        <span className="block text-xs text-[var(--mg-text-muted)] font-medium mt-0.5">
                          Borra compras, ventas, egresos, deudas, arqueos y cajeros; mantiene productos y stock
                        </span>
                      </span>
                      <Chevron />
                    </button>
                  </div>
                )}
                {resetSuccessMsg && (
                  <div className="px-4 sm:px-5 py-3">
                    <p role="status" className="text-[11px] font-bold leading-snug rounded-lg px-2.5 py-2 border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]">
                      {resetSuccessMsg}
                    </p>
                  </div>
                )}
                {admin && visible('admin') && (
                  <div>
                    <button type="button" onClick={() => navigate('/admin')} className="w-full flex items-center gap-3.5 px-4 sm:px-5 min-h-[72px] py-3 text-left active:bg-[var(--mg-bg-elevated)]">
                      <IconBox icon="plan" tint="bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]" />
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-bold leading-tight">Panel de administración</span>
                        <span className="block text-xs text-[var(--mg-text-muted)] font-medium mt-0.5">Planes, pagos y control</span>
                      </span>
                      <Chevron />
                    </button>
                  </div>
                )}
                <div className="px-4 sm:px-5 py-3">
                  <p className="text-[11px] font-medium text-[var(--mg-text-muted)] truncate">
                    Sesión: {user?.displayName || user?.email || 'Usuario'}
                  </p>
                </div>
              </SectionCard>
            )}
          </div>
        </>
      ) : section === 'usuarios' ? (
        <>
          <DetailHeader
            icon="equipo"
            tint="bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]"
            title="Usuarios y Permisos"
            description="Controla quién puede usar el sistema"
            onBack={goBackToHub}
          />
          <div className="mt-5 space-y-4 sm:space-y-5">
            <SectionCard
              icon="equipo"
              title="Equipo y permisos"
              description="Gestioná quién puede usar el sistema y cómo entra."
            >
              <ShortcutRow
                icon="equipo"
                tint="bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]"
                title="Gestionar usuarios"
                description="Invita personas, asigna roles y permisos"
                onClick={() => navigate('/equipo')}
              />
              <ShortcutRow
                icon="reloj"
                tint="bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]"
                title="Turnos de cajeros"
                description="Horarios y control de asistencia"
                onClick={() => navigate('/equipo/turnos')}
              />
              <ShortcutRow
                icon="monitor"
                tint="bg-[var(--mg-accent-bg)] text-[var(--mg-accent-text)]"
                title="Acceso desde terminal"
                description="Autorizá qué computadora puede abrir caja"
                onClick={() => navigate('/terminal')}
              />
              <ShortcutRow
                icon="caja"
                tint="bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]"
                title="Arqueo de caja"
                description="Aperturas, cierres y diferencias de caja"
                onClick={() => navigate('/equipo/arqueo')}
              />
            </SectionCard>

            {showAccesoPc && (
              <SectionCard
                icon="seguro"
                title="Acceso de Cajeros"
                description="Autorizá esta computadora para que tu equipo pueda entrar desde acá."
              >
                <TerminalAccessPanel />
              </SectionCard>
            )}
          </div>
        </>
      ) : section === 'reportes' ? (
        <>
          <DetailHeader
            icon="reportes"
            tint="bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]"
            title="Ventas y Reportes"
            description="Reportes y análisis de tu negocio"
            onBack={goBackToHub}
          />
          <div className="mt-5 space-y-4 sm:space-y-5">
            <SectionCard
              icon="reportes"
              title="Reportes y análisis"
              description="Entrá directo a cada reporte de tu negocio."
            >
              <ShortcutRow
                icon="reportes"
                tint="bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]"
                title="Reporte de ventas"
                description="Ganancias, egresos y resumen del período"
                onClick={() => navigate('/reportes')}
              />
              <ShortcutRow
                icon="ranking"
                tint="bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]"
                title="Ranking de productos"
                description="Los más vendidos y su rendimiento"
                onClick={() => navigate('/reportes?type=ranking')}
              />
              <ShortcutRow
                icon="gastos"
                tint="bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]"
                title="Egresos y gastos"
                description="Gastos diarios, fijos y por categoría"
                onClick={() => navigate('/reportes?type=expenses')}
              />
              <ShortcutRow
                icon="almacen"
                tint="bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]"
                title="Inventario"
                description="Stock, movimientos y valorización"
                onClick={() => navigate('/reportes?type=inventory')}
              />
              <ShortcutRow
                icon="carrito"
                tint="bg-[var(--mg-accent-bg)] text-[var(--mg-accent-text)]"
                title="Compras"
                description="Historial de compras a proveedores"
                onClick={() => navigate('/compras')}
              />
            </SectionCard>

            {showTicket && (
              <SectionCard
                icon="recibo"
                title="Ticket y recibos"
                description="Formato de impresión y mensaje de despedida."
              >
                <Row id="formato" icon="recibo" tint="bg-[var(--mg-accent-bg)] text-[var(--mg-accent-text)]" title="Formato del recibo" value={receiptFormat === 'sheet' ? 'Hoja A4' : 'Térmico 80mm'} />
                {visible('verqr') && (
                  <div>
                    <div className="w-full flex items-center gap-3.5 px-4 sm:px-5 min-h-[72px] py-3">
                      <IconBox icon="qr" tint="bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]" />
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-bold leading-tight">QR al final del ticket</span>
                        <span className="block text-xs text-[var(--mg-text-muted)] font-medium mt-0.5">{qrData ? 'Se imprime si está activado' : 'Primero subí un QR'}</span>
                      </span>
                      <Toggle on={showQrOnTicket} onChange={setShowQrOnTicket} />
                    </div>
                  </div>
                )}
                {visible('vista') && (
                  <div>
                    <button type="button" onClick={() => setShowPreview(true)} className="w-full flex items-center gap-3.5 px-4 sm:px-5 min-h-[72px] py-3 text-left active:bg-[var(--mg-bg-elevated)]">
                      <IconBox icon="detalle" tint="bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]" />
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-bold leading-tight">Vista previa</span>
                        <span className="block text-xs text-[var(--mg-text-muted)] font-medium mt-0.5">Ver ejemplo e imprimir prueba</span>
                      </span>
                      <Chevron />
                    </button>
                  </div>
                )}
                <Row id="pie" icon="texto" tint="bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]" title="Mensaje final del ticket" value={footerMessage || '¡Gracias por su compra!'} />
                <p className="px-4 sm:px-5 py-3 text-[11px] font-medium text-[var(--mg-text-muted)]">
                  El formato se guarda para este negocio en este dispositivo.
                </p>
              </SectionCard>
            )}

            {showPrint && (
              <SectionCard
                icon="recibo"
                title="Impresión automática"
                description="Dos impresoras térmicas: caja y cocina con el mismo pedido."
              >
                <PrintAgentCard businessName={business?.name || ''} settings={settings} />
              </SectionCard>
            )}
          </div>
        </>
      ) : (
        <>
          <DetailHeader
            icon="soporte"
            tint="bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]"
            title="Soporte"
            description="Escríbenos si tienes alguna duda"
            onBack={goBackToHub}
          />
          <div className="mt-5 space-y-4 sm:space-y-5">
            <SectionCard
              icon="soporte"
              title="¿Necesitás ayuda?"
              description="Escríbenos si tienes alguna duda y te respondemos lo antes posible."
            >
              <ShortcutRow
                icon="ayuda"
                tint="bg-[var(--mg-accent-bg)] text-[var(--mg-accent-text)]"
                title="Contactar soporte"
                description="Abrir ayuda y canales de contacto"
                onClick={openSupportContact}
              />
              <ShortcutRow
                icon="bombilla"
                tint="bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]"
                title="Centro de ayuda"
                description="Preguntas frecuentes y guías de uso"
                onClick={openSupportContact}
              />
            </SectionCard>

            <SectionCard
              icon="bombilla"
              title="Consejos"
              description="Buenas prácticas para tu día a día."
            >
              <ul className="divide-y divide-[var(--mg-separator)]">
                {SUPPORT_TIPS.map((tip, index) => (
                  <li key={index} className="flex items-start gap-2.5 px-4 py-3 text-xs font-medium leading-snug text-[var(--mg-text-secondary)] sm:px-5">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--mg-accent)]" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </SectionCard>
          </div>
        </>
      )}

      {/* â”€â”€ Barra de guardado liviana â”€â”€ */}
      <AnimatePresence>
        {(hasChanges || saved) && (
          <motion.div
            initial={{ y: 60, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 60, opacity: 0 }}
            className="fixed bottom-[74px] lg:bottom-6 left-4 right-4 max-w-xl mx-auto z-40"
          >
            <div className="bg-[var(--mg-bg-surface)]/95 backdrop-blur border border-[var(--mg-border)] rounded-2xl pl-4 pr-2 py-2 shadow-lg flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full shrink-0 ${saved ? 'bg-[var(--mg-success)]' : 'bg-[var(--mg-gold)] animate-pulse'}`} />
              <p className="flex-1 min-w-0 text-xs font-bold truncate">
                {saved ? <span className="text-[var(--mg-success-text)]">Guardado âœ“</span> : <span>{changedFields.length} sin guardar</span>}
              </p>
              {!saved && (
                <button type="button" onClick={handleDiscard} disabled={saving} className="text-xs font-bold text-[var(--mg-text-muted)] px-2 py-2 disabled:opacity-50">
                  Descartar
                </button>
              )}
              {!saved && (
                <button type="button" onClick={handleSave} disabled={saving} className="mg-btn-primary !py-2 !px-4 text-xs !rounded-xl disabled:opacity-50">
                  {saving ? 'Guardando…' : 'Guardar'}
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* â”€â”€ Modal rubro (lista) â”€â”€ */}
      <AnimatePresence>
        {showRubroModal && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 mg-backdrop-in sm:items-center" role="dialog" aria-modal="true" aria-label="Rubro comercial" onClick={() => setShowRubroModal(false)}>
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 24 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-[var(--mg-bg-surface)] w-full max-w-sm rounded-2xl border border-[var(--mg-border)] shadow-xl overflow-hidden"
            >
              <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--mg-separator)]">
                <p className="text-sm font-extrabold">Rubro comercial</p>
                <button type="button" onClick={() => setShowRubroModal(false)} className="w-7 h-7 rounded-full bg-[var(--mg-bg-elevated)] text-xs font-bold">âœ•</button>
              </div>
              <div className="max-h-[55vh] overflow-y-auto divide-y divide-[var(--mg-separator)]">
                {BUSINESS_CATEGORIES.map((cat) => {
                  const act = cat.id === businessCategory;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => { setBusinessCategory(cat.id); setShowRubroModal(false); }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 text-left active:bg-[var(--mg-bg-elevated)]"
                    >
                      <span className="text-lg">{cat.emoji}</span>
                      <span className="flex-1 text-[13px] font-semibold truncate">{cat.name}</span>
                      {act && <span className="text-[var(--mg-accent-text)] text-sm font-black">âœ“</span>}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* â”€â”€ Planes â”€â”€ */}
      {showPlans && (
        <UpgradeModal
          title="Mejorá tu plan"
          feature={null}
          onClose={() => setShowPlans(false)}
        />
      )}

      {showResetModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Reiniciar todo menos inventario"
          onClick={() => !resettingOps && setShowResetModal(false)}
        >
          <form
            onSubmit={handleConfirmResetOperations}
            onClick={(e) => e.stopPropagation()}
            autoComplete="off"
            className="w-full max-w-md rounded-3xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]">
                <AppIcon name="eliminar" size={22} />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-black text-[var(--mg-text-primary)]">
                  Reiniciar todo (conservar inventario)
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[var(--mg-text-muted)]">
                  Se borrarán compras, ventas, pedidos, egresos, deudas, clientes, traslados, arqueos, sesiones de caja, cajeros e invitaciones, y se generará un código nuevo.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-3.5 py-2.5 text-xs font-bold text-[var(--mg-success-text)]">
              Tu inventario actual (productos, precios y stock por sucursal), sucursales y tu cuenta de dueño permanecen intactos.
            </div>

            <PasswordInput
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
              placeholder="Contraseña de dueño o clave maestra"
              {...noRememberPasswordProps('settings-reset-entry')}
              autoFocus
              className="mg-input min-h-[44px] !rounded-xl text-sm font-bold"
              iconSize={17}
            />

            {resetError ? (
              <p role="alert" className="text-xs font-bold text-[var(--mg-danger)]">{resetError}</p>
            ) : null}

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                disabled={resettingOps}
                onClick={() => setShowResetModal(false)}
                className="min-h-[44px] flex-1 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-xs font-black text-[var(--mg-text-secondary)] disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={resettingOps}
                className="min-h-[44px] flex-1 rounded-2xl bg-[var(--mg-danger)] px-4 text-xs font-black text-white disabled:opacity-50"
              >
                {resettingOps ? 'Reiniciando…' : 'Sí, reiniciar datos'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* â”€â”€ Vista previa (sheet) â”€â”€ */}
      <AnimatePresence>
        {showPreview && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 mg-backdrop-in sm:items-center" role="dialog" aria-modal="true" aria-label="Vista previa del ticket" onClick={() => setShowPreview(false)}>
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 24 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-[var(--mg-bg-base)] w-full max-w-sm rounded-2xl border border-[var(--mg-border)] shadow-xl overflow-hidden max-h-[88vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between px-4 py-3 sticky top-0 bg-[var(--mg-bg-base)]/95 backdrop-blur border-b border-[var(--mg-separator)] z-10">
                <p className="text-sm font-extrabold">Vista previa</p>
                <button type="button" onClick={() => setShowPreview(false)} className="w-7 h-7 rounded-full bg-[var(--mg-bg-elevated)] border border-[var(--mg-border)] text-xs font-bold">âœ•</button>
              </div>
              <div className="p-4">
                <TicketPreview
                  businessName={business?.name || ''}
                  slogan={slogan} phone={phone} address={address} city={city}
                  legalName={legalName} nit={nit} footerMessage={footerMessage}
                  showQrOnTicket={showQrOnTicket} logoData={logoData} qrData={qrData}
                  format={receiptFormat}
                  restaurantMode={isRestaurantMode}
                />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}



