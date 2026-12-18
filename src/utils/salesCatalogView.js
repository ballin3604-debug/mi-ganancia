export const SALES_CATALOG_VIEWS = {
  LARGE: 'large',
  COMPACT: 'compact',
};

export const SALES_CATALOG_LAYOUTS = {
  GRID: 'grid',
  CAROUSEL: 'carousel',
};

import { readScopedStorage, writeScopedStorage } from './businessScopedStorage';

export const SALES_CATALOG_SORTS = {
  ALPHABETICAL: 'alphabetical',
  BEST_SELLING: 'best_selling',
};

const LAYOUT_STORAGE_KEY = 'mg_sales_catalog_layout_v1';
const SORT_STORAGE_KEY = 'mg_sales_catalog_sort_v1';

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

export function normalizeSalesCatalogLayout(value) {
  return value === SALES_CATALOG_LAYOUTS.CAROUSEL
    ? SALES_CATALOG_LAYOUTS.CAROUSEL
    : SALES_CATALOG_LAYOUTS.GRID;
}

function readLocalValue(key, businessId) {
  if (typeof window === 'undefined') return undefined;
  try {
    const scoped = readScopedStorage(key, businessId);
    return scoped || undefined;
  } catch {
    return undefined;
  }
}

export function saveSalesCatalogLayoutLocal(value, businessId) {
  const normalized = normalizeSalesCatalogLayout(value);
  if (typeof window === 'undefined') return normalized;
  try {
    writeScopedStorage(LAYOUT_STORAGE_KEY, businessId, normalized);
  } catch { /* ignore */ }
  return normalized;
}

export function getSalesCatalogLayoutFromSettings(settings, sectorConfig, businessId) {
  const raw = settings?.sector_config?.salesCatalogLayout
    ?? settings?.sectorConfig?.salesCatalogLayout
    ?? sectorConfig?.salesCatalogLayout
    ?? readLocalValue(LAYOUT_STORAGE_KEY, businessId);
  return normalizeSalesCatalogLayout(raw);
}

export function normalizeSalesCatalogSort(value) {
  return value === SALES_CATALOG_SORTS.BEST_SELLING
    ? SALES_CATALOG_SORTS.BEST_SELLING
    : SALES_CATALOG_SORTS.ALPHABETICAL;
}

export function saveSalesCatalogSortLocal(value, businessId) {
  const normalized = normalizeSalesCatalogSort(value);
  if (typeof window === 'undefined') return normalized;
  try {
    writeScopedStorage(SORT_STORAGE_KEY, businessId, normalized);
  } catch { /* ignore */ }
  return normalized;
}

export function getSalesCatalogSortFromSettings(settings, sectorConfig, businessId) {
  const raw = settings?.sector_config?.salesCatalogSort
    ?? settings?.sectorConfig?.salesCatalogSort
    ?? sectorConfig?.salesCatalogSort
    ?? readLocalValue(SORT_STORAGE_KEY, businessId);
  return normalizeSalesCatalogSort(raw);
}

function compareNames(a, b) {
  return String(a || '').localeCompare(String(b || ''), 'es', { sensitivity: 'base' });
}

export function sortSalesCatalogProducts(products, { sortMode = SALES_CATALOG_SORTS.ALPHABETICAL, salesCountByProductId = {} } = {}) {
  const list = Array.isArray(products) ? [...products] : [];
  const mode = normalizeSalesCatalogSort(sortMode);
  if (mode === SALES_CATALOG_SORTS.BEST_SELLING) {
    return list.sort((a, b) => {
      const diff = Number(salesCountByProductId[b.id] || 0) - Number(salesCountByProductId[a.id] || 0);
      if (diff !== 0) return diff;
      return compareNames(a.name, b.name);
    });
  }
  return list.sort((a, b) => compareNames(a.name, b.name));
}

function resolveProductRowGroup(product) {
  const rawCategory = String(product?.category || '').trim();
  const rawSubcategory = String(product?.subcategory || '').trim();

  if (rawSubcategory) {
    const isGenericDishesCat = rawCategory.toLowerCase() === 'platos';
    const title = !rawCategory || isGenericDishesCat || rawCategory.toLowerCase() === rawSubcategory.toLowerCase()
      ? rawSubcategory
      : `${rawCategory} › ${rawSubcategory}`;
    return {
      key: title.toLowerCase(),
      title,
      isFallback: false,
    };
  }

  if (rawCategory) {
    return {
      key: rawCategory.toLowerCase(),
      title: rawCategory,
      isFallback: rawCategory.toLowerCase() === 'otros',
    };
  }

  return {
    key: '__otros__',
    title: 'Otros',
    isFallback: true,
  };
}

export function groupProductsByCategoryRows(
  products,
  { sortMode = SALES_CATALOG_SORTS.ALPHABETICAL, salesCountByProductId = {} } = {},
) {
  const list = Array.isArray(products) ? products : [];
  if (list.length === 0) return [];

  const groupsMap = new Map();
  list.forEach((product) => {
    const info = resolveProductRowGroup(product);
    const groupKey = info.isFallback ? '__otros__' : info.key;
    if (!groupsMap.has(groupKey)) {
      groupsMap.set(groupKey, {
        key: groupKey,
        title: info.isFallback ? 'Otros' : info.title,
        isFallback: info.isFallback,
        items: [],
        totalSold: 0,
      });
    }
    const group = groupsMap.get(groupKey);
    group.items.push(product);
    group.totalSold += Number(salesCountByProductId[product.id] || 0);
  });

  const mode = normalizeSalesCatalogSort(sortMode);
  const groups = Array.from(groupsMap.values())
    .filter((group) => group.items.length > 0)
    .map((group) => ({
      ...group,
      items: sortSalesCatalogProducts(group.items, { sortMode: mode, salesCountByProductId }),
    }));

  groups.sort((a, b) => {
    if (a.isFallback && !b.isFallback) return 1;
    if (!a.isFallback && b.isFallback) return -1;
    if (mode === SALES_CATALOG_SORTS.BEST_SELLING) {
      const diff = b.totalSold - a.totalSold;
      if (diff !== 0) return diff;
    }
    return compareNames(a.title, b.title);
  });

  return groups;
}
