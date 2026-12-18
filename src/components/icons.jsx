// ─────────────────────────────────────────────────────────────
// Mi Ganancia · Set central de iconos (lucide-react)
// Por defecto heredan el color del texto del contenedor, así se
// adaptan a los temas claro/oscuro. Pasá `color` para forzar uno.
// Uso: <AppIcon name="scan" size={18} /> o <AppIcon name="qr" />
// ─────────────────────────────────────────────────────────────
import {
  ScanLine,
  Search,
  Banknote,
  QrCode,
  Split,
  Eye,
  Printer,
  FileSpreadsheet,
  FileText,
  Pencil,
  Trash2,
  Save,
  CircleX,
  PackagePlus,
  Camera,
  ShoppingCart,
  MessageCircle,
  Phone,
  Users,
  Sun,
  Moon,
  CalendarDays,
  Sunrise,
  Sunset,
  ChartColumn,
  Trophy,
  Wallet,
  ReceiptText,
  Image as ImageIcon,
  Plus,
  Check,
  X,
  Folder,
  Store,
  Type,
  Tag,
  Clock,
  Building2,
  Rocket,
  Download,
  Stethoscope,
  Pill,
  Syringe,
  Bell,
  IdCard,
  CircleHelp,
  Package,
  Warehouse,
  History,
  ArrowRightLeft,
  CheckCircle2,
  CreditCard,
  Ban,
  UserCheck,
  ShieldCheck,
  AlertTriangle,
  ArrowLeft,
  EyeOff,
  Lock,
  RefreshCw,
  WifiOff,
  Croissant,
  Wine,
  Wrench,
  Shirt,
  PawPrint,
  UtensilsCrossed,
  Mail,
  Smartphone,
  Zap,
  Dog,
  Truck,
  HandCoins,
  ChevronRight,
  ChevronDown,
  Flame,
  CupSoda,
  CanSoda,
  Martini,
  Drumstick,
  Hamburger,
  GlassWater,
  Beef,
  Popcorn,
  LayoutGrid,
  Home,
  Coffee,
  Beer,
  CakeSlice,
  Pizza,
  Sandwich,
  Salad,
  Soup,
  Fish,
  IceCreamCone,
  Milk,
  Settings,
  Palette,
  Headset,
  Info,
  Lightbulb,
  UserRound,
  Crown,
  Monitor,
} from 'lucide-react';

function PlateUtensilsIcon({ size = 18, color = 'currentColor', strokeWidth = 2, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M3 3v4.5a2 2 0 0 0 4 0V3" />
      <path d="M5 3v18" />
      <circle cx="13" cy="12" r="4" />
      <circle cx="13" cy="12" r="1.8" />
      <path d="M20 3v18" />
      <path d="M20 3a2.2 4.5 0 0 1 1.8 4.5V12H20" />
    </svg>
  );
}

function JuiceIcon({ size = 18, color = 'currentColor', strokeWidth = 2, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="6.5" y="8" width="10.5" height="13" rx="2" />
      <path d="M11.75 8V4.5L15.25 3" />
      <path d="M6.5 13h10.5" />
    </svg>
  );
}

function CutletIcon({ size = 18, color = 'currentColor', strokeWidth = 2, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M5.5 16.5C3.5 14.5 3.5 10.5 6 8c2.2-2.2 6.5-3.2 10.5-1.5 3.2 1.4 4.5 4.8 3 7.5-1.4 2.5-5 4.2-8.5 4.5-2.2.2-4.2-.7-5.5-2Z" />
      <path d="M9 11.5c1.5-1 3.5-1 5 0" />
      <path d="M8.5 14.5c2 .5 4.5 0 6-1" />
    </svg>
  );
}
// Colores semánticos opcionales (variables del tema) para pasar a `color`.
// Por defecto AppIcon usa currentColor y hereda el color del contenedor.
export const BRAND_COLORS = {
  primary: 'var(--mg-brand-text)',
  success: 'var(--mg-success-text)',
  warning: 'var(--mg-warning-text)',
  danger: 'var(--mg-danger)',
  qr: 'var(--mg-accent-text)',
};

const ICONS = {
  scan: { Component: ScanLine },
  search: { Component: Search },
  cash: { Component: Banknote },
  qr: { Component: QrCode },
  mixto: { Component: Split },
  detalle: { Component: Eye },
  recibo: { Component: Printer },
  csv: { Component: FileSpreadsheet },
  pdf: { Component: FileText },
  editar: { Component: Pencil },
  eliminar: { Component: Trash2 },
  guardar: { Component: Save },
  cancelar: { Component: CircleX },
  nuevoProducto: { Component: PackagePlus },
  camara: { Component: Camera },
  carrito: { Component: ShoppingCart },
  whatsapp: { Component: MessageCircle },
  llamar: { Component: Phone },
  equipo: { Component: Users },
  reportes: { Component: ChartColumn },
  ranking: { Component: Trophy },
  caja: { Component: Wallet },
  gastos: { Component: ReceiptText },
  galeria: { Component: ImageIcon },
  agregar: { Component: Plus },
  check: { Component: Check },
  cerrar: { Component: X },
  carpeta: { Component: Folder },
  tienda: { Component: Store },
  panaderia: { Component: Croissant },
  licorera: { Component: Wine },
  agencia_licoreria: { Component: Truck },
  fiado: { Component: HandCoins },
  siguiente: { Component: ChevronRight },
  chevronDown: { Component: ChevronDown },
  restaurante: { Component: UtensilsCrossed },
  ferreteria: { Component: Wrench },
  farmacia: { Component: Pill },
  ropa: { Component: Shirt },
  veterinaria: { Component: PawPrint },
  otro: { Component: Building2 },
  texto: { Component: Type },
  etiqueta: { Component: Tag },
  reloj: { Component: Clock },
  sol: { Component: Sun },
  luna: { Component: Moon },
  calendario: { Component: CalendarDays },
  amanecer: { Component: Sunrise },
  atardecer: { Component: Sunset },
  sucursales: { Component: Building2 },
  plan: { Component: Rocket },
  respaldo: { Component: Download },
  consulta: { Component: Stethoscope },
  receta: { Component: Pill },
  vacuna: { Component: Syringe },
  recordatorio: { Component: Bell },
  carnet: { Component: IdCard },
  ayuda: { Component: CircleHelp },
  paquete: { Component: Package },
  almacen: { Component: Warehouse },
  historial: { Component: History },
  traspaso: { Component: ArrowRightLeft },
  tarjeta: { Component: CreditCard },
  suspender: { Component: Ban },
  reactivar: { Component: UserCheck },
  permisos: { Component: ShieldCheck },
  mas: { Component: Plus },
  ok: { Component: CheckCircle2 },
  alerta: { Component: AlertTriangle },
  volver: { Component: ArrowLeft },
  ver: { Component: Eye },
  ocultar: { Component: EyeOff },
  seguro: { Component: Lock },
  sincronizar: { Component: RefreshCw },
  sinConexion: { Component: WifiOff },
  correo: { Component: Mail },
  celular: { Component: Smartphone },
  rayo: { Component: Zap },
  perro: { Component: Dog },
  platoCubiertos: { Component: PlateUtensilsIcon },
  jugo: { Component: JuiceIcon },
  milanesa: { Component: CutletIcon },
  llama: { Component: Flame },
  vasoBebida: { Component: CupSoda },
  lataSoda: { Component: CanSoda },
  coctel: { Component: Martini },
  pollo: { Component: Drumstick },
  hamburguesa: { Component: Hamburger },
  aguaVaso: { Component: GlassWater },
  carneRes: { Component: Beef },
  pikeos: { Component: Popcorn },
  cuadricula: { Component: LayoutGrid },
  inicio: { Component: Home },
  cafe: { Component: Coffee },
  cerveza: { Component: Beer },
  pastel: { Component: CakeSlice },
  pizza: { Component: Pizza },
  sandwich: { Component: Sandwich },
  ensalada: { Component: Salad },
  sopa: { Component: Soup },
  pescado: { Component: Fish },
  helado: { Component: IceCreamCone },
  lacteos: { Component: Milk },
  ajustes: { Component: Settings },
  paleta: { Component: Palette },
  soporte: { Component: Headset },
  info: { Component: Info },
  bombilla: { Component: Lightbulb },
  usuario: { Component: UserRound },
  corona: { Component: Crown },
  monitor: { Component: Monitor },
};

const CATEGORY_ICON_RULES = [
  [/drink|coctel|cocktail|trago/, 'coctel'],
  [/jugo|zumo|batido|smoothie|refresco/, 'jugo'],
  [/gaseosa|soda|cola/, 'lataSoda'],
  [/bebida/, 'vasoBebida'],
  [/cerveza|chop/, 'cerveza'],
  [/vino|licor/, 'licorera'],
  [/cafe|cafeteria|infusion/, 'cafe'],
  [/pollo|alita|broaster/, 'pollo'],
  [/hamburguesa|burger/, 'hamburguesa'],
  [/sandwich|lomito|tostado|choripan/, 'sandwich'],
  [/pizza/, 'pizza'],
  [/milanesa|empanizado|filete/, 'milanesa'],
  [/lomo|res|carne|parrilla|bife|churrasco|asado/, 'carneRes'],
  [/pikeo|piqueo|snack|papa|nacho|picada|dulce/, 'pikeos'],
  [/ensalada|fruta|verdura|vegetal/, 'ensalada'],
  [/sopa|caldo|crema/, 'sopa'],
  [/pescado|marisco|ceviche|sushi/, 'pescado'],
  [/helado/, 'helado'],
  [/postre|torta|pastel|tarta/, 'pastel'],
  [/pan|empanada|galleta/, 'panaderia'],
  [/lacteo|leche|queso|yogur/, 'lacteos'],
  [/medicamento|vitamina|farmacia|primeros/, 'farmacia'],
  [/herramienta|ferreteria|tornillo|construccion|pintura|plomeria|electric/, 'ferreteria'],
  [/ropa|calzado|dama|caballero|nino/, 'ropa'],
  [/mascota|alimento|vacuna|perro|gato/, 'veterinaria'],
  [/entrada|guarnicion|plato/, 'restaurante'],
];

export function getCategoryIconName(category, { isRestaurantMode = false } = {}) {
  const normalized = String(category || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (normalized === 'todas') return isRestaurantMode ? 'platoCubiertos' : 'cuadricula';
  if (normalized === 'recientes' || normalized === 'mas pedidos') return 'llama';

  const matched = CATEGORY_ICON_RULES.find(([pattern]) => pattern.test(normalized));
  return matched ? matched[1] : 'etiqueta';
}

export function AppIcon({ name, size = 18, color = 'currentColor', strokeWidth = 2, className = '' }) {
  const entry = ICONS[name];
  if (!entry) return null;
  const { Component } = entry;
  return (
    <Component
      size={size}
      color={color}
      strokeWidth={strokeWidth}
      className={`shrink-0 ${className}`}
    />
  );
}

export const ICON_NAMES = Object.keys(ICONS);
