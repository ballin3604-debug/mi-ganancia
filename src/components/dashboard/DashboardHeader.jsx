import { useEffect, useState } from 'react';
import { useSyncStatus } from '../../hooks/useSyncStatus';
import { BranchSelect } from '../BranchSelect';
import { AppIcon } from '../icons';
import { ExcelExportButton } from './ExcelReportsCard';
import { DayCalendarPicker } from './DayCalendarPicker';
import { ChristmasSantaHat, ChristmasSnowCap } from '../christmas/ChristmasDecorations';

function SyncBadge() {
  const { online, pendingCount, errorCount } = useSyncStatus();

  if (!online) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--mg-gold-text)]">
        <AppIcon name="sinConexion" size={12} />
        Sin conexión{pendingCount > 0 ? ` · ${pendingCount} pend.` : ''}
      </span>
    );
  }

  if (errorCount > 0) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--mg-danger)]">
        <AppIcon name="alerta" size={12} />
        {errorCount} error{errorCount > 1 ? 'es' : ''} sync
      </span>
    );
  }

  if (pendingCount > 0) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--mg-brand-text)]">
        <AppIcon name="sincronizar" size={12} className="animate-spin" />
        Sincronizando ({pendingCount})
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--mg-success-text)]">
      <span className="h-1.5 w-1.5 rounded-full bg-[var(--mg-success)]" />
      Sincronizado
    </span>
  );
}

export function DashboardHeader({
  today,
  businessName,
  businessId,
  settings,
  onShowQr,
  onNavigate,
  branches = [],
  homeBranch = 'all',
  onBranchChange,
  showExcelExport = true,
  selectedDate,
  maxDate,
  onDateChange,
  isToday = true,
  loadingDay = false,
}) {
  const logoSrc = settings?.logoData || settings?.receiptLogo || settings?.logo || '';
  const categoryId = settings?.businessCategory || settings?.business_category || 'otro';
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    setLogoError(false);
  }, [logoSrc]);

  const showLogo = !!logoSrc && !logoError;
  const displayName = businessName || 'Mi negocio';
  const formattedToday = today ? today.charAt(0).toUpperCase() + today.slice(1) : '';
  const branchId = homeBranch === 'all' ? null : homeBranch;

  return (
    <header className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex min-w-0 items-center gap-3.5">
        <div className="xmas-logo-wrap logo-container relative overflow-visible shrink-0">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border shadow-[var(--mg-shadow-sm)] sm:h-12 sm:w-12 ${
              showLogo
                ? 'border-[var(--mg-border)] bg-[var(--mg-bg-surface)]'
                : 'border-[var(--mg-brand-border)] bg-[var(--mg-brand)] text-[var(--mg-brand-contrast,#FFFFFF)]'
            }`}
          >
            {showLogo ? (
              <img
                src={logoSrc}
                alt={`Logo de ${displayName}`}
                onError={() => setLogoError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <AppIcon name={categoryId} size={22} strokeWidth={2.1} />
            )}
          </div>
          <ChristmasSantaHat size="md" />
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="truncate text-xl font-black tracking-tight text-[var(--mg-text-primary)] sm:text-2xl">
              {displayName}
            </h1>
            <SyncBadge />
          </div>
          <p className="mt-0.5 text-xs font-medium text-[var(--mg-text-muted)]">
            {formattedToday
              ? `${formattedToday} · ${isToday ? 'Así va tu negocio hoy' : 'Resumen del día elegido'}`
              : (isToday ? 'Así va tu negocio hoy' : 'Resumen del día elegido')}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 lg:justify-end">
        {typeof onDateChange === 'function' && (
          <DayCalendarPicker
            value={selectedDate}
            maxDate={maxDate}
            onChange={onDateChange}
            loading={loadingDay}
          />
        )}

        {branches.length > 1 && (
          <BranchSelect
            branches={branches}
            value={homeBranch}
            onChange={onBranchChange}
            includeAll
            className="min-w-[155px]"
          />
        )}

        {showExcelExport && (
          <ExcelExportButton
            businessId={businessId}
            businessName={displayName}
            branches={branches}
            branchId={branchId}
          />
        )}

        <button
          type="button"
          onClick={onShowQr}
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3.5 text-xs font-bold text-[var(--mg-text-primary)] shadow-[var(--mg-shadow-sm)] transition-colors hover:border-[var(--mg-border-hover)] hover:bg-[var(--mg-bg-elevated)] active:scale-[0.98]"
        >
          <AppIcon name="qr" size={15} className="text-[var(--mg-text-secondary)]" />
          <span>Cobrar QR</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate && onNavigate('/ventas?tab=venta')}
          className="relative overflow-visible inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--mg-brand)] px-4 text-xs font-black text-[var(--mg-brand-contrast,#FFFFFF)] shadow-[var(--mg-shadow-sm)] transition-colors hover:bg-[var(--mg-brand-hover)] active:scale-[0.98]"
        >
          <ChristmasSnowCap variant="button" />
          <AppIcon name="agregar" size={15} />
          <span>Nueva venta</span>
        </button>
      </div>
    </header>
  );
}
