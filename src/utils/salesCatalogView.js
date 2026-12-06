export const SALES_CATALOG_VIEWS = {
  LARGE: 'large',
  COMPACT: 'compact',
};

export function normalizeSalesCatalogView(value) {
  return value === SALES_CATALOG_VIEWS.COMPACT
    ? SALES_CATALOG_VIEWS.COMPACT
    : SALES_CATALOG_VIEWS.LARGE;
}

export function getSalesCatalogViewFromSettings(settings, sectorConfig) {
  const raw = settings?.sector_config?.salesCatalogView
    ?? settings?.sectorConfig?.salesCatalogView
    ?? sectorConfig?.salesCatalogView;
  return normalizeSalesCatalogView(raw);
}
