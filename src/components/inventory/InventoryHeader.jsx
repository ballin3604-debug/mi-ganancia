import { motion } from 'motion/react';
import { AppIcon } from '../icons';
import { BranchSelect } from '../BranchSelect';
import PillScroller from '../PillScroller';
import { ChristmasSantaHat } from '../christmas/ChristmasDecorations';

function FunnelIcon() {
  return (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
      <path strokeLinecap="round" d="M4 6h16" />
      <path strokeLinecap="round" d="M7 12h10" />
      <path strokeLinecap="round" d="M10 18h4" />
    </svg>
  );
}

export function InventoryHeader({
  totalProducts,
  search,
  onSearchChange,
  categories,
  selectedCategory,
  onCategoryChange,
  categoryCounts = {},
  filterExpiry,
  onExpiryFilterChange,
  filterRecent,
  onRecentFilterToggle,
  filterLowStock,
  onLowStockFilterToggle,
  lowStockCount = 0,
  onOpenAddProduct,
  onOpenCatManager,
  onOpenScanner,
  expiryCounts = { porVencer: 0, vencidos: 0 },
  showExpiryFilters = true,
  showRecentFilter = true,
  showStock = true,
  searchPlaceholder = 'Buscar nombre, marca o código...',
  allLabel,
  showFilters = true,
  onToggleFilters,
  activeFilterCount = 0,
  onClearFilters,
  branches = [],
  invBranch = 'all',
  onBranchChange,
  isRestaurantMode = false,
}) {
  return (
    <div className="space-y-4">
      {/* Top Header Bar: Title & Primary Actions */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className="logo-container relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] shadow-[var(--mg-shadow-md)]">
            <AppIcon name={isRestaurantMode ? 'restaurante' : 'almacen'} size={21} />
            <ChristmasSantaHat size="sm" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h2 className="text-xl sm:text-2xl font-black text-[var(--mg-text-primary)] tracking-tight">
                {isRestaurantMode ? 'Menú y Productos' : 'Catálogo de Inventario'}
              </h2>
              <span className="hidden sm:inline-block bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)] border border-[var(--mg-brand-border)] text-[11px] font-black px-2.5 py-0.5 rounded-full">
                {totalProducts} {totalProducts === 1 ? (isRestaurantMode ? 'ítem' : 'producto') : (isRestaurantMode ? 'ítems' : 'productos')}
              </span>
            </div>
            <p className="text-xs text-[var(--mg-text-muted)] font-medium mt-0.5">
              {isRestaurantMode
                ? (showStock ? 'Gestiona platos, porciones, existencias y precios' : 'Gestiona platos, porciones, precios y categorías')
                : (showStock ? 'Gestión visual de existencias, precios y categorías' : 'Gestión visual de precios y categorías')}
            </p>
          </div>
        </div>

        {/* Selector de sede: solo cambia la vista del stock (no es filtro) */}
        {showStock && branches.length > 1 && onBranchChange && (
          <div className="min-w-0 lg:flex-1 lg:px-4">
            <BranchSelect
              branches={branches}
              value={invBranch}
              onChange={onBranchChange}
              allLabel="Todo el stock"
            />
          </div>
        )}

        {/* Buttons Row */}
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {/* Gestor de Categorías */}
          {onOpenCatManager && (
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={onOpenCatManager}
            className="bg-[var(--mg-bg-surface)] hover:bg-[var(--mg-bg-elevated)] text-[var(--mg-text-primary)] border border-[var(--mg-border)] rounded-2xl px-3.5 py-2 font-extrabold text-xs active:scale-95 transition-all hidden md:flex items-center gap-1.5 shadow-2xs min-h-[40px]"
            title="Gestionar categorías"
          >
            <AppIcon name="etiqueta" size={14} />
            <span>Categorías</span>
          </motion.button>
          )}

          {/* Nuevo Producto Button (Redesigned & Prominent) */}
          <motion.button
            whileHover={{ scale: 1.03, y: -1 }}
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={onOpenAddProduct}
            className="bg-[var(--mg-brand)] hover:bg-[var(--mg-brand-hover)] text-[var(--mg-brand-contrast)] rounded-2xl px-4 py-2 font-black text-xs shadow-[var(--mg-shadow-md)] hover:shadow-[var(--mg-shadow-lg)] transition-all hidden md:flex items-center gap-2 min-h-[42px]"
          >
            <span className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center leading-none">
              <AppIcon name="nuevoProducto" size={14} />
            </span>
            <span>Nuevo Producto</span>
          </motion.button>
        </div>
      </div>

      {/* Redesigned Search & Filters Toolbar */}
      <div className="bg-[var(--mg-bg-surface)] rounded-[24px] p-3.5 border border-[var(--mg-border)] shadow-xs space-y-3">
        {/* Compact Search Bar & Quick Alerts Row */}
        <div className="flex flex-col items-stretch justify-between gap-2.5">
          {/* Sleek Compact Search Bar + scanner */}
          <div className="flex gap-2 w-full md:max-w-sm">
            <div className="relative flex-1 min-w-0">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--mg-text-muted)] pointer-events-none flex">
                <AppIcon name="search" size={12} />
              </span>
              <input
                type="text"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full bg-[var(--mg-bg-elevated)] border border-[var(--mg-border)] rounded-xl pl-8 pr-8 py-2 text-xs text-[var(--mg-text-primary)] font-bold placeholder:text-[var(--mg-text-muted)] placeholder:font-normal focus:outline-none focus:border-[var(--mg-accent)] focus:ring-2 focus:ring-[var(--mg-accent-bg)] transition-all min-h-[36px]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 bg-[var(--mg-bg-surface)] border border-[var(--mg-border)] rounded-full text-[var(--mg-text-muted)] hover:text-[var(--mg-text-primary)] text-[9px] font-bold flex items-center justify-center transition-all"
                  title="Limpiar búsqueda"
                >
                  ✕
                </button>
              )}
            </div>
            {onOpenScanner && (
              <button
                type="button"
                onClick={onOpenScanner}
                title="Escanear código de barras"
                aria-label="Escanear código de barras"
                className="w-10 h-10 shrink-0 rounded-xl bg-[var(--mg-brand)] hover:bg-[var(--mg-brand-hover)] text-[var(--mg-brand-contrast)] shadow-[var(--mg-shadow-md)] flex items-center justify-center active:scale-90 transition-all"
              >
                <AppIcon name="scan" size={20} />
              </button>
            )}
            {onToggleFilters && (
              <button
                type="button"
                onClick={onToggleFilters}
                title={showFilters ? 'Ocultar filtros' : 'Mostrar filtros'}
                aria-label="Mostrar u ocultar filtros"
                aria-expanded={showFilters}
                className={`md:hidden w-9 h-9 shrink-0 rounded-xl border shadow-2xs flex items-center justify-center active:scale-90 transition-all relative ${
                  showFilters
                    ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] border-[var(--mg-brand)]'
                    : 'bg-[var(--mg-bg-surface)] text-[var(--mg-text-secondary)] border-[var(--mg-border)]'
                }`}
              >
                <FunnelIcon />
                {activeFilterCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--mg-danger)] text-white text-[10px] font-black flex items-center justify-center">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            )}
          </div>

          {/* Controles colapsables: solo se esconden en celular */}
          <div className={`${showFilters ? '' : 'hidden'} md:contents`}>

          {/* Quick Filter Status Badges */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pt-0.5">
            {showStock && (
            <button
              type="button"
              onClick={onLowStockFilterToggle}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border transition-all active:scale-95 shrink-0 flex items-center gap-1 min-h-[32px] ${
                filterLowStock
                  ? 'bg-[var(--mg-danger-bg)] text-[var(--mg-danger)] border-[var(--mg-danger-border)] shadow-2xs'
                  : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)] border-[var(--mg-border)] hover:border-[var(--mg-border-hover)]'
              }`}
            >
              <AppIcon name="reloj" size={12} />
              <span>Por reponer</span>
              {lowStockCount > 0 && (
                <span className="bg-[var(--mg-danger-bg)] text-[var(--mg-danger)] text-[9px] px-1.5 py-0.5 rounded-full font-black ml-0.5">
                  {lowStockCount}
                </span>
              )}
            </button>
            )}
            {showExpiryFilters && (
            <button
              type="button"
              onClick={() => onExpiryFilterChange(filterExpiry === 'porVencer' ? 'todos' : 'porVencer')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border transition-all active:scale-95 shrink-0 flex items-center gap-1 min-h-[32px] ${
                filterExpiry === 'porVencer'
                  ? 'bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)] border-[var(--mg-gold-border)] shadow-2xs'
                  : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)] border-[var(--mg-border)] hover:border-[var(--mg-border-hover)]'
              }`}
            >
              <AppIcon name="reloj" size={12} />
              <span>Por vencer</span>
              {expiryCounts.porVencer > 0 && (
                <span className="bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)] text-[9px] px-1.5 py-0.5 rounded-full font-black ml-0.5">
                  {expiryCounts.porVencer}
                </span>
              )}
            </button>
            )}

            {showExpiryFilters && (
            <button
              type="button"
              onClick={() => onExpiryFilterChange(filterExpiry === 'vencidos' ? 'todos' : 'vencidos')}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border transition-all active:scale-95 shrink-0 flex items-center gap-1 min-h-[32px] ${
                filterExpiry === 'vencidos'
                  ? 'bg-[var(--mg-danger-bg)] text-[var(--mg-danger)] border-[var(--mg-danger-border)] shadow-2xs'
                  : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)] border-[var(--mg-border)] hover:border-[var(--mg-border-hover)]'
              }`}
            >
              <AppIcon name="cerrar" size={12} />
              <span>Vencidos</span>
              {expiryCounts.vencidos > 0 && (
                <span className="bg-[var(--mg-danger-bg)] text-[var(--mg-danger)] text-[9px] px-1.5 py-0.5 rounded-full font-black ml-0.5">
                  {expiryCounts.vencidos}
                </span>
              )}
            </button>
            )}

            {showRecentFilter && (
            <button
              type="button"
              onClick={onRecentFilterToggle}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border transition-all active:scale-95 shrink-0 flex items-center gap-1 min-h-[32px] ${
                filterRecent
                  ? 'bg-[var(--mg-accent-bg)] text-[var(--mg-accent-text)] border-[var(--mg-accent-border)] shadow-2xs'
                  : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)] border-[var(--mg-border)] hover:border-[var(--mg-border-hover)]'
              }`}
            >
              <AppIcon name="agregar" size={12} />
              <span>Recién comprado</span>
            </button>
            )}
          </div>
        </div>

        {/* Redesigned Category Selector (Pills Carousel with Animated Glider & Item Counts) */}
        <div className="pt-1 border-t border-[var(--mg-separator)]">
          <PillScroller activeKey={selectedCategory} className="flex items-center gap-1.5 py-1">
            {categories.map((cat) => {
              const isActive = selectedCategory === cat;
              const count = categoryCounts[cat] ?? 0;

              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => onCategoryChange(cat)}
                  className="relative px-3.5 py-1.5 rounded-2xl text-[11px] font-extrabold transition-all active:scale-95 shrink-0 flex items-center gap-1.5 select-none min-h-[32px]"
                >
                  {/* Gliding animated background indicator */}
                  {isActive && (
                    <motion.div
                      layoutId="activeCategoryPill"
                       className="absolute inset-0 bg-[var(--mg-brand)] rounded-2xl shadow-[var(--mg-shadow-sm)]"
                      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                    />
                  )}

                  <span className={`relative z-10 transition-colors ${isActive ? 'text-[var(--mg-brand-contrast)] font-black' : 'text-[var(--mg-text-secondary)]'}`}>
                    {cat === 'Todas' && allLabel ? allLabel : cat}
                  </span>

                  <span
                    className={`relative z-10 text-[9px] font-black px-1.5 py-0.5 rounded-full transition-colors ${
                      isActive
                        ? 'bg-white/20 text-[var(--mg-brand-contrast)]'
                        : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)] border border-[var(--mg-border)]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </PillScroller>
          {activeFilterCount > 0 && onClearFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="mt-1.5 text-[11px] font-extrabold text-[var(--mg-danger)] hover:underline"
            >
              Limpiar filtros ({activeFilterCount})
            </button>
          )}
        </div>
        </div>
      </div>
    </div>
  );
}
