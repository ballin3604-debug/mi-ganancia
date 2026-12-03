export const ORDER_SERVICE_OPTIONS = [
  { id: 'mesa', label: 'Mesa', icon: 'restaurante' },
  { id: 'para_llevar', label: 'Para llevar', icon: 'paquete' },
];

export function formatOrderServiceLabel(mode) {
  if (mode === 'mesa') return 'Mesa';
  if (mode === 'para_llevar') return 'Para llevar';
  return '';
}

export function isOrderServiceLabel(value) {
  const normalized = String(value || '').trim().toLowerCase();
  return normalized === 'mesa' || normalized === 'para llevar';
}
