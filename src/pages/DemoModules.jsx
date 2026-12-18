import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useBusiness } from '../context/BusinessContext';
import { useDemoMode } from '../context/DemoModeContext';
import { usePlan } from '../hooks/usePlan';
import { AppIcon } from '../components/icons';

function Chevron({ open }) {
  return (
    <svg
      className={`h-4 w-4 shrink-0 text-[var(--mg-text-faint)] transition-transform duration-200 ${open ? 'rotate-90' : ''}`}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2.4}
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
    </svg>
  );
}

export default function DemoModules() {
  const { business, sectorConfig } = useBusiness();
  const { role } = useAuth();
  const { can } = usePlan();
  const { demoMode } = useDemoMode();
  const [showMore, setShowMore] = useState(false);

  const isRestaurantMode = !!sectorConfig?.features?.dishes;
  const isVetMode = !!sectorConfig?.features?.veterinary;
  const hasCustomers = !!sectorConfig?.features?.customers;
  const hasReceivables = !!sectorConfig?.features?.receivables;
  const isOwner = role !== 'cashier';

  const coreCards = [
    {
      key: 'home',
      title: 'Inicio',
      description: 'Resumen del día: ventas, tickets y efectivo.',
      icon: 'inicio',
      to: '/inicio',
      tint: 'bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]',
    },
    {
      key: 'sales',
      title: 'Ventas',
      description: isRestaurantMode
        ? 'Toma pedidos, cobra y envía a cocina.'
        : 'Registra ventas de forma rápida.',
      icon: 'carrito',
      to: '/ventas?tab=venta',
      tint: 'bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]',
      featured: true,
      actions: [
        { label: 'Nueva Venta', to: '/ventas?tab=venta' },
        ...(isRestaurantMode ? [{ label: 'Pedidos', to: '/ventas?tab=pedidos' }] : []),
      ],
    },
    {
      key: 'cash',
      title: 'Caja',
      description: 'Caja chica, gastos del día y cierre de caja.',
      icon: 'caja',
      to: '/egresos?tab=caja-chica',
      tint: 'bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]',
      actions: [
        { label: 'Caja chica', to: '/egresos?tab=caja-chica' },
        ...(isOwner ? [{ label: 'Arqueo / cierre', to: '/equipo/arqueo' }] : []),
      ],
    },
    {
      key: 'menu',
      title: isRestaurantMode ? 'Menú' : 'Inventario',
      description: isRestaurantMode
        ? 'Platos, bebidas y precios.'
        : 'Productos, stock y precios.',
      icon: isRestaurantMode ? 'restaurante' : 'paquete',
      to: '/inventario',
      tint: 'bg-[var(--mg-accent-bg)] text-[var(--mg-accent-text)]',
    },
  ];

  const extraModules = [
    isOwner && {
      label: 'Reportes',
      description: 'Ventas, productos y egresos',
      icon: 'reportes',
      to: '/reportes?type=ranking',
    },
    isOwner && {
      label: 'Compras',
      description: 'Proformas y reposición',
      icon: 'carpeta',
      to: '/compras?tab=proformas',
    },
    isOwner && !isVetMode && {
      label: 'Insumos',
      description: 'Materia prima y recetas',
      icon: 'paquete',
      to: '/insumos',
    },
    isOwner && {
      label: 'Promociones',
      description: 'Descuentos y combos',
      icon: 'etiqueta',
      to: '/promociones',
    },
    isOwner && hasCustomers && {
      label: 'Clientes',
      description: 'Directorio y frecuentes',
      icon: 'carnet',
      to: '/clientes?tab=directorio',
    },
    isOwner && hasReceivables && {
      label: 'Por cobrar',
      description: 'Cuentas pendientes',
      icon: 'fiado',
      to: '/cxc?tab=pending',
    },
    isOwner && {
      label: 'Equipo',
      description: 'Cajeros, accesos y turnos',
      icon: 'equipo',
      to: '/equipo',
    },
    isOwner && can('branches') && !isRestaurantMode && {
      label: 'Sucursales',
      description: 'Sedes y almacenes',
      icon: 'sucursales',
      to: '/sucursales',
    },
    isVetMode && {
      label: 'Clínica',
      description: 'Pacientes y recordatorios',
      icon: 'veterinaria',
      to: '/veterinaria/pacientes',
    },
    isOwner && {
      label: 'Ajustes',
      description: 'Modo demo, negocio y preferencias',
      icon: 'tienda',
      to: '/configuracion',
    },
  ].filter(Boolean);

  const todayLabel = new Intl.DateTimeFormat('es-BO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-5 pb-28 lg:pb-10">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[var(--mg-text-muted)]">
            Vista de módulos
          </p>
          <h1 className="mt-1 text-3xl font-black leading-tight tracking-tight text-[var(--mg-text-primary)]">
            Módulos
          </h1>
          <p className="mt-1 text-xs font-semibold text-[var(--mg-text-muted)]">
            {business?.name ? `${business.name} · ` : ''}{todayLabel}
          </p>
        </div>
        {demoMode && (
          <span className="shrink-0 rounded-full border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-3 py-1 text-[10px] font-black uppercase tracking-wider text-[var(--mg-gold-text)]">
            Modo demo
          </span>
        )}
      </header>

      <p className="mt-5 text-sm font-semibold text-[var(--mg-text-secondary)]">
        Elige un módulo para empezar.
      </p>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {coreCards.map((card) => (
          <article
            key={card.key}
            className={`flex flex-col overflow-hidden rounded-[26px] border bg-[var(--mg-bg-surface)] shadow-[var(--mg-shadow-sm)] ${
              card.featured
                ? 'border-[var(--mg-brand-border)]'
                : 'border-[var(--mg-border)]'
            }`}
          >
            <Link
              to={card.to}
              className="flex flex-1 flex-col p-4 sm:p-5 transition-colors active:bg-[var(--mg-bg-elevated)]"
            >
              <span className={`mb-3 flex h-12 w-12 items-center justify-center rounded-2xl ${card.tint}`}>
                <AppIcon name={card.icon} size={24} />
              </span>
              <span className="text-lg font-black leading-tight text-[var(--mg-text-primary)]">
                {card.title}
              </span>
              <span className="mt-1 text-xs font-medium leading-snug text-[var(--mg-text-muted)]">
                {card.description}
              </span>
            </Link>
            {card.actions?.length > 0 && (
              <div className="flex flex-wrap gap-1.5 px-4 pb-4">
                {card.actions.map((action) => (
                  <Link
                    key={`${card.key}-${action.label}`}
                    to={action.to}
                    className="rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 py-1 text-[10px] font-black text-[var(--mg-text-secondary)] transition active:scale-95"
                  >
                    {action.label}
                  </Link>
                ))}
              </div>
            )}
          </article>
        ))}
      </div>

      <section className="mt-6 overflow-hidden rounded-[26px] border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] shadow-[var(--mg-shadow-sm)]">
        <button
          type="button"
          onClick={() => setShowMore((prev) => !prev)}
          aria-expanded={showMore}
          className="flex w-full items-center gap-3.5 px-4 py-4 text-left transition-colors active:bg-[var(--mg-bg-elevated)] sm:px-5"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]">
            <AppIcon name="cuadricula" size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-black text-[var(--mg-text-primary)]">Más módulos</span>
            <span className="block text-xs font-medium text-[var(--mg-text-muted)]">
              Compras, promociones, clientes, reportes y ajustes
            </span>
          </span>
          <Chevron open={showMore} />
        </button>
        {showMore && (
          <div className="grid grid-cols-1 gap-2 border-t border-[var(--mg-separator)] p-3 sm:grid-cols-2">
            {extraModules.map((mod) => (
              <Link
                key={mod.to}
                to={mod.to}
                className="flex items-center gap-3 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)]/50 px-3 py-3 transition active:scale-[0.99]"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--mg-bg-surface)] text-[var(--mg-text-secondary)]">
                  <AppIcon name={mod.icon} size={17} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-bold text-[var(--mg-text-primary)]">
                    {mod.label}
                  </span>
                  <span className="block truncate text-[11px] font-medium text-[var(--mg-text-muted)]">
                    {mod.description}
                  </span>
                </span>
                <AppIcon name="siguiente" size={15} className="text-[var(--mg-text-faint)]" />
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
