let itemCounter = 0;

export function newProformaItemKey() {
  itemCounter += 1;
  return `pf-item-${Date.now()}-${itemCounter}`;
}

export function buildPresentationOptions({ presentations = [], packageSize = null, packLabel = '' } = {}) {
  const options = [{ key: 'unit', name: 'Unidad', factor: 1 }];

  (Array.isArray(presentations) ? presentations : []).forEach((presentation, index) => {
    const factor = Number(presentation?.factor || 0);
    const name = String(presentation?.name || '').trim();
    if (!name || !Number.isFinite(factor) || factor <= 1) return;
    const key = String(presentation.id || `presentation-${index + 1}`);
    if (options.some((option) => option.key === key)) return;
    options.push({ key, name, factor });
  });

  const legacyFactor = Number(packageSize || 0);
  if (legacyFactor > 1 && !options.some((option) => option.factor === legacyFactor)) {
    options.push({
      key: 'legacy',
      name: String(packLabel || '').trim() || 'Paquete',
      factor: legacyFactor,
    });
  }

  options.push({ key: 'custom', name: 'Otra presentación', factor: '' });
  return options;
}

export function chooseDefaultPresentation(options, preferredFactor = 0) {
  const valid = (options || []).filter((option) => option.key !== 'custom');
  if (!valid.length) return { key: 'unit', name: 'Unidad', factor: 1 };
  const preferred = Number(preferredFactor || 0);
  if (preferred > 1) {
    const match = valid.find((option) => option.factor === preferred);
    if (match) return match;
  }
  return valid.find((option) => option.factor === 1) || valid[0];
}

export function presentationOptionLabel(option) {
  if (!option) return '';
  if (option.key === 'custom') return 'Otra presentación';
  const factor = Number(option.factor || 0);
  return factor > 1 ? `${option.name} x${factor}` : option.name;
}

// Opciones de presentación de una línea ya guardada. Incluye la presentación
// actual aunque el producto haya cambiado después, para no perder el dato.
export function buildLinePresentationOptions(product, line = {}) {
  const options = buildPresentationOptions(product || { presentations: [] });
  const factor = Number(line.packageSize ?? line.package_size ?? line.factor ?? 0);
  const name = String(line.presentationName ?? line.presentation_name ?? '').trim();
  if (factor > 1 && name && !options.some((option) => (
    Number(option.factor) === factor
    && String(option.name || '').trim().toLowerCase() === name.toLowerCase()
  ))) {
    const customIndex = options.findIndex((option) => option.key === 'custom');
    const current = { key: `line-${factor}`, name, factor };
    if (customIndex >= 0) {
      options.splice(customIndex, 0, current);
    } else {
      options.push(current);
    }
  }
  return options;
}

export function findPresentationOption(options, { key, factor, name } = {}) {
  const list = options || [];
  if (key) {
    const byKey = list.find((option) => option.key === key);
    if (byKey) return byKey;
  }
  const numericFactor = Number(factor || 0);
  const normalizedName = String(name || '').trim().toLowerCase();
  return list.find((option) => (
    Number(option.factor) === numericFactor
    && String(option.name || '').trim().toLowerCase() === normalizedName
  )) || list.find((option) => Number(option.factor) === numericFactor) || null;
}

export function getProformaPresentationLabel(item) {
  const name = String(item?.presentationName || '').trim();
  if (name) return name;
  const factor = Number(item?.factor || 0);
  return factor > 1 ? `Paquete x${factor}` : 'Unidad';
}

export function resolvePurchasePresentation(product) {
  const options = buildPresentationOptions(product);
  const valid = options.filter((option) => option.key !== 'custom');
  // Primero la última presentación empaquetada que se compró. Si no hay
  // historial, el empaque más chico (chipa antes que caja) para no cargar una
  // caja entera por error; el tamaño configurado queda como última pista.
  const lastPurchased = Number(product?.lastPurchasePackageFactor || 0);
  if (lastPurchased > 1) {
    const match = valid.find((option) => option.factor === lastPurchased);
    if (match) return match;
  }
  const packaged = valid
    .filter((option) => option.factor > 1)
    .sort((a, b) => a.factor - b.factor);
  if (packaged.length > 0) return packaged[0];
  const configured = Number(product?.packageSize || 0);
  if (configured > 1) {
    const match = valid.find((option) => option.factor === configured);
    if (match) return match;
  }
  return valid.find((option) => option.factor === 1) || { key: 'unit', name: 'Unidad', factor: 1 };
}

export function roundPurchasePrice(value) {
  const number = Number(value || 0);
  return Number.isFinite(number) ? Math.round(number) : 0;
}

export function getProductCurrentUnitCost(product) {
  const unitCost = Number(product?.supplierPrice ?? product?.supplier_price ?? 0);
  if (unitCost > 0) return unitCost;
  const lastPrice = Number(product?.lastPurchasePackagePrice ?? product?.last_purchase_package_price ?? 0);
  const lastFactor = Number(product?.lastPurchasePackageFactor ?? product?.last_purchase_package_factor ?? 0);
  if (lastPrice > 0 && lastFactor > 0) return lastPrice / lastFactor;
  return 0;
}

export function getProductCurrentPackagePrice(product, factor = 1) {
  const safeFactor = Number(factor) > 0 ? Number(factor) : 1;
  const unitCost = Number(product?.supplierPrice ?? product?.supplier_price ?? 0);
  if (unitCost > 0) return roundPurchasePrice(unitCost * safeFactor);

  const lastPrice = Number(product?.lastPurchasePackagePrice ?? product?.last_purchase_package_price ?? 0);
  if (lastPrice > 0) {
    const lastFactor = Number(product?.lastPurchasePackageFactor ?? product?.last_purchase_package_factor ?? 0);
    const normalized = lastFactor > 0 && lastFactor !== safeFactor
      ? (lastPrice / lastFactor) * safeFactor
      : lastPrice;
    return roundPurchasePrice(normalized);
  }
  return 0;
}

export function getProformaItemCurrentPackagePrice(item) {
  const factor = Number(item?.packageFactor ?? item?.factor ?? 1) || 1;
  const unitCost = Number(item?.currentUnitCost || 0);
  if (unitCost > 0) return roundPurchasePrice(unitCost * (factor > 1 ? factor : 1));
  const stored = Number(item?.currentPackagePrice || 0);
  return stored > 0 ? roundPurchasePrice(stored) : 0;
}

function purchasePriceForProduct(product, factor) {
  const currentPrice = getProductCurrentPackagePrice(product, factor);
  return currentPrice > 0 ? String(currentPrice) : '';
}

export function createProformaItemFromProduct(product) {
  const option = resolvePurchasePresentation(product);
  const factor = Number(option.factor || 1);
  return {
    key: newProformaItemKey(),
    productId: product.id,
    productName: product.name,
    productBrand: product.brand || '',
    category: product.category || 'Otros',
    barcode: product.barcode || '',
    description: product.description || '',
    isNewProduct: false,
    newProduct: null,
    presentationOptions: buildPresentationOptions(product),
    presentationKey: option.key,
    presentationName: option.name,
    factor,
    packageQty: '1',
    packagePrice: purchasePriceForProduct(product, factor),
    currentUnitCost: getProductCurrentUnitCost(product),
    currentPackagePrice: getProductCurrentPackagePrice(product, factor),
    salePrice: String(product.price || ''),
    lotCode: '',
    expiryDate: '',
    noExpiry: false,
  };
}

export function createProformaItemFromNewProduct(newProduct, preferredFactor = 0) {
  const options = buildPresentationOptions({ presentations: newProduct?.presentations });
  const option = chooseDefaultPresentation(options, preferredFactor);
  const factor = Number(option.factor || 1);
  return {
    key: newProformaItemKey(),
    productId: null,
    productName: newProduct.name,
    productBrand: newProduct.brand || '',
    category: newProduct.category || 'Otros',
    barcode: newProduct.barcode || '',
    description: '',
    isNewProduct: true,
    newProduct,
    presentationOptions: options,
    presentationKey: option.key,
    presentationName: option.name,
    factor,
    packageQty: '1',
    packagePrice: '',
    currentUnitCost: getProductCurrentUnitCost(newProduct),
    currentPackagePrice: getProductCurrentPackagePrice(newProduct, factor),
    salePrice: String(newProduct.price || ''),
    lotCode: '',
    expiryDate: '',
    noExpiry: false,
  };
}

export function resolveSupplyPurchasePresentation(supply) {
  const options = buildPresentationOptions({
    presentations: [],
    packageSize: supply?.packageSize ?? supply?.package_size,
    packLabel: supply?.packageLabel ?? supply?.package_label ?? '',
  });
  const valid = options.filter((option) => option.key !== 'custom');
  const lastPurchased = Number(supply?.lastPurchasePackageFactor ?? supply?.last_purchase_package_factor ?? 0);
  if (lastPurchased > 1) {
    const match = valid.find((option) => option.factor === lastPurchased);
    if (match) return match;
  }
  const configured = Number(supply?.packageSize ?? supply?.package_size ?? 0);
  if (configured > 1) {
    const match = valid.find((option) => option.factor === configured);
    if (match) return match;
  }
  return valid.find((option) => option.factor === 1) || { key: 'unit', name: 'Unidad', factor: 1 };
}

export function getSupplyCurrentUnitCost(supply) {
  const lastPrice = Number(supply?.lastPurchasePackagePrice ?? supply?.last_purchase_package_price ?? 0);
  const lastFactor = Number(supply?.lastPurchasePackageFactor ?? supply?.last_purchase_package_factor ?? 0);
  if (lastPrice > 0 && lastFactor > 0) return lastPrice / lastFactor;
  return 0;
}

export function getSupplyCurrentPackagePrice(supply, factor = 1) {
  const safeFactor = Number(factor) > 0 ? Number(factor) : 1;
  const lastPrice = Number(supply?.lastPurchasePackagePrice ?? supply?.last_purchase_package_price ?? 0);
  if (lastPrice > 0) {
    const lastFactor = Number(supply?.lastPurchasePackageFactor ?? supply?.last_purchase_package_factor ?? 0);
    const normalized = lastFactor > 0 && lastFactor !== safeFactor
      ? (lastPrice / lastFactor) * safeFactor
      : lastPrice;
    return roundPurchasePrice(normalized);
  }
  return 0;
}

export function createProformaItemFromSupply(supply) {
  const option = resolveSupplyPurchasePresentation(supply);
  const factor = Number(option.factor || 1);
  return {
    key: newProformaItemKey(),
    isSupply: true,
    supplyId: supply.id,
    supplyName: supply.name,
    productId: null,
    productName: supply.name,
    productBrand: '',
    category: supply.category || 'Insumos',
    barcode: '',
    description: supply.description || '',
    isNewProduct: false,
    newProduct: null,
    presentationOptions: buildPresentationOptions({
      presentations: [],
      packageSize: supply.packageSize ?? supply.package_size,
      packLabel: supply.packageLabel ?? supply.package_label ?? '',
    }),
    presentationKey: option.key,
    presentationName: option.name,
    factor,
    packageQty: '1',
    packagePrice: (() => {
      const current = getSupplyCurrentPackagePrice(supply, factor);
      return current > 0 ? String(current) : '';
    })(),
    currentUnitCost: getSupplyCurrentUnitCost(supply),
    currentPackagePrice: getSupplyCurrentPackagePrice(supply, factor),
    salePrice: '',
    lotCode: '',
    expiryDate: '',
    noExpiry: true,
  };
}
