import { beforeEach, describe, expect, it } from 'vitest';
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
  sortSalesCatalogProducts,
  groupProductsByCategoryRows,
} from './salesCatalogView';

describe('salesCatalogView', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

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

  it('hace fallback seguro a Cuadrícula clásica y orden Alfabético, y lee localStorage como respaldo', () => {
    expect(normalizeSalesCatalogLayout(undefined)).toBe(SALES_CATALOG_LAYOUTS.GRID);
    expect(normalizeSalesCatalogLayout('desconocido')).toBe(SALES_CATALOG_LAYOUTS.GRID);
    expect(getSalesCatalogLayoutFromSettings({})).toBe(SALES_CATALOG_LAYOUTS.GRID);

    expect(normalizeSalesCatalogSort(undefined)).toBe(SALES_CATALOG_SORTS.ALPHABETICAL);
    expect(getSalesCatalogSortFromSettings({})).toBe(SALES_CATALOG_SORTS.ALPHABETICAL);

    saveSalesCatalogLayoutLocal(SALES_CATALOG_LAYOUTS.CAROUSEL);
    saveSalesCatalogSortLocal(SALES_CATALOG_SORTS.BEST_SELLING);

    expect(getSalesCatalogLayoutFromSettings({})).toBe(SALES_CATALOG_LAYOUTS.CAROUSEL);
    expect(getSalesCatalogSortFromSettings({})).toBe(SALES_CATALOG_SORTS.BEST_SELLING);
    expect(getSalesCatalogLayoutFromSettings({ sector_config: { salesCatalogLayout: 'grid' } }))
      .toBe(SALES_CATALOG_LAYOUTS.GRID);
  });

  it('agrupa por categoría/subcategoría, protege productos huérfanos en Otros al final y ordena A–Z o Más vendidos', () => {
    const products = [
      { id: 'p1', name: 'Zumo', category: 'Bebidas', subcategory: 'Jugos' },
      { id: 'p2', name: 'Agua', category: 'Bebidas', subcategory: 'Jugos' },
      { id: 'p3', name: 'Clásica', category: 'Platos', subcategory: 'Hamburguesas' },
      { id: 'p4', name: 'Baicon', category: 'Platos', subcategory: 'Hamburguesas' },
      { id: 'p5', name: 'Producto Sin Cat', category: '' },
      { id: 'p6', name: 'Soda', category: 'Gaseosas' },
    ];

    const alphaGroups = groupProductsByCategoryRows(products, {
      sortMode: SALES_CATALOG_SORTS.ALPHABETICAL,
    });
    expect(alphaGroups.map((g) => g.title)).toEqual([
      'Bebidas › Jugos',
      'Gaseosas',
      'Hamburguesas',
      'Otros',
    ]);
    expect(alphaGroups[0].items.map((p) => p.name)).toEqual(['Agua', 'Zumo']);
    expect(alphaGroups[2].items.map((p) => p.name)).toEqual(['Baicon', 'Clásica']);
    expect(alphaGroups[3].items.map((p) => p.name)).toEqual(['Producto Sin Cat']);

    const bestGroups = groupProductsByCategoryRows(products, {
      sortMode: SALES_CATALOG_SORTS.BEST_SELLING,
      salesCountByProductId: { p1: 50, p3: 20, p4: 5, p5: 99, p6: 10 },
    });
    expect(bestGroups.map((g) => g.title)).toEqual([
      'Bebidas › Jugos',
      'Hamburguesas',
      'Gaseosas',
      'Otros',
    ]);
    expect(bestGroups[0].items.map((p) => p.name)).toEqual(['Zumo', 'Agua']);
    expect(bestGroups[1].items.map((p) => p.name)).toEqual(['Clásica', 'Baicon']);

    const sortedFlat = sortSalesCatalogProducts(products, {
      sortMode: SALES_CATALOG_SORTS.BEST_SELLING,
      salesCountByProductId: { p1: 50, p3: 20, p5: 99 },
    });
    expect(sortedFlat[0].id).toBe('p5');
    expect(sortedFlat[1].id).toBe('p1');
  });

  it('aísla layout y orden por negocio', () => {
    saveSalesCatalogLayoutLocal(SALES_CATALOG_LAYOUTS.CAROUSEL, 'biz-a');
    saveSalesCatalogSortLocal(SALES_CATALOG_SORTS.BEST_SELLING, 'biz-a');
    saveSalesCatalogLayoutLocal(SALES_CATALOG_LAYOUTS.GRID, 'biz-b');

    expect(getSalesCatalogLayoutFromSettings({}, undefined, 'biz-a')).toBe(SALES_CATALOG_LAYOUTS.CAROUSEL);
    expect(getSalesCatalogSortFromSettings({}, undefined, 'biz-a')).toBe(SALES_CATALOG_SORTS.BEST_SELLING);
    expect(getSalesCatalogLayoutFromSettings({}, undefined, 'biz-b')).toBe(SALES_CATALOG_LAYOUTS.GRID);
    expect(getSalesCatalogSortFromSettings({}, undefined, 'biz-b')).toBe(SALES_CATALOG_SORTS.ALPHABETICAL);
    expect(getSalesCatalogLayoutFromSettings({}, undefined, 'biz-c')).toBe(SALES_CATALOG_LAYOUTS.GRID);
  });
});
