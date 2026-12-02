const PAY_SHORT = {
  qr: 'QR',
  mixto: 'Mixto',
  fiado: 'Fiado',
  cash: 'Efectivo',
};

function money(value) {
  return Number(value || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function isRestaurantSettings(settings) {
  const sector = settings?.sector_config || settings?.sectorConfig || {};
  return !!sector?.features?.dishes;
}

export function shortPaymentLabel(method) {
  return PAY_SHORT[method] || PAY_SHORT.cash;
}

// Total y forma de pago en una sola línea. En mixto se detallan ambos montos.
export function restaurantPaymentSummary({
  total,
  paymentMethod,
  montoEfectivo,
  montoQR,
}) {
  if (paymentMethod === 'mixto') {
    return `Bs ${money(total)} · Efectivo: Bs ${money(montoEfectivo)} · QR: Bs ${money(montoQR)}`;
  }
  return `Bs ${money(total)} · ${shortPaymentLabel(paymentMethod)}`;
}

export function restaurantTotalLine(params) {
  return `Total: ${restaurantPaymentSummary(params)}`;
}
