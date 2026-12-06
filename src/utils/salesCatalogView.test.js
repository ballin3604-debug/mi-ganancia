import { describe, expect, it } from 'vitest';
import {
  SALES_CATALOG_VIEWS,
  getSalesCatalogViewFromSettings,
  normalizeSalesCatalogView,
} from './salesCatalogView';

describe('salesCatalogView', () => {
  it('usa vista grande por defecto cuando no hay preferencia válida', () => {
    expect(normalizeSalesCatalogView(undefined)).toBe(SALES_CATALOG_VIEWS.LARGE);
    expect(normalizeSalesCatalogView('otro')).toBe(SALES_CATALOG_VIEWS.LARGE);
    expect(getSalesCatalogViewFromSettings({})).toBe(SALES_CATALOG_VIEWS.LARGE);
  });

  it('reconoce la vista compacta desde sector_config, sectorConfig o sectorConfig resuelto', () => {
    expect(normalizeSalesCatalogView('compact')).toBe(SALES_CATALOG_VIEWS.COMPACT);
    expect(getSalesCatalogViewFromSettings({ sector_config: { salesCatalogView: 'compact' } }))
      .toBe(SALES_CATALOG_VIEWS.COMPACT);
    expect(getSalesCatalogViewFromSettings({ sectorConfig: { salesCatalogView: 'compact' } }))
      .toBe(SALES_CATALOG_VIEWS.COMPACT);
    expect(getSalesCatalogViewFromSettings({}, { salesCatalogView: 'compact' }))
      .toBe(SALES_CATALOG_VIEWS.COMPACT);
  });
});
