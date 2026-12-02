// En restaurantes el reporte de ventas es información del dueño: el cajero
// solo registra pedidos y cobra. En los demás rubros el cajero mantiene su
// reporte limitado a sus propias ventas.
export function canAccessSalesReport({ isRestaurantMode, isOwner }) {
  return !isRestaurantMode || !!isOwner;
}
