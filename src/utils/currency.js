/**
 * Formatea un monto en bolivianos con separador de miles.
 * Ej: 5107021.5 → "Bs 5,107,021.50"
 */
export function formatBs(amount) {
  const value = Number(amount || 0);
  const safe = Number.isFinite(value) ? value : 0;
  return `Bs ${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Versión compacta, sin decimales, para espacios reducidos (ejes, chips, leyendas).
 * Ej: 5107021.5 → "5,107,022"
 */
export function formatBsShort(amount) {
  const value = Number(amount || 0);
  const safe = Number.isFinite(value) ? value : 0;
  return Math.round(safe).toLocaleString('en-US');
}

/**
 * Monto en bolivianos enteros, para precios de compra.
 * Ej: 145.92 → "Bs 146"
 */
export function formatBsInteger(amount) {
  return `Bs ${formatBsShort(amount)}`;
}

/**
 * Monto en bolivianos que respeta enteros y decimales.
 * Ej: 35 → "Bs 35"; 35.5 → "Bs 35.50"
 */
export function formatBsFlexible(amount) {
  const value = Number(amount || 0);
  const safe = Number.isFinite(value) ? value : 0;
  return `Bs ${Number.isInteger(safe) ? safe : safe.toFixed(2)}`;
}
