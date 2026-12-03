export const ORDER_SERVICE_OPTIONS = [
  { id: 'mesa', label: 'Mesa', icon: 'restaurante' },
  { id: 'para_llevar', label: 'Para llevar', icon: 'paquete' },
];

export const MESA_AREA_OPTIONS = [
  { id: 'sala_comedor', label: 'Sala Comedor' },
  { id: 'patio_bar', label: 'Patio Bar' },
];

export function formatTableAreaLabel(area) {
  if (area === 'sala_comedor') return 'Sala Comedor';
  if (area === 'patio_bar') return 'Patio Bar';
  return '';
}

export function formatOrderServiceLabel(mode, tableArea = '') {
  if (mode === 'para_llevar') return 'Para llevar';
  if (mode === 'mesa') {
    const areaLabel = formatTableAreaLabel(tableArea);
    return areaLabel ? `Mesa · ${areaLabel}` : 'Mesa';
  }
  return '';
}

export function parseOrderService(value) {
  const raw = String(value || '').trim();
  const normalized = raw.toLowerCase();
  if (normalized === 'para llevar') {
    return {
      mode: 'para_llevar',
      area: '',
      areaLabel: '',
      label: 'Para llevar',
      kitchenText: 'PARA LLEVAR',
    };
  }
  if (normalized === 'mesa') {
    return {
      mode: 'mesa',
      area: '',
      areaLabel: '',
      label: 'Mesa',
      kitchenText: 'MESA',
    };
  }
  if (/^mesa\s*[·\-–]\s*sala comedor$/.test(normalized) || normalized === 'sala comedor') {
    return {
      mode: 'mesa',
      area: 'sala_comedor',
      areaLabel: 'Sala Comedor',
      label: 'Mesa · Sala Comedor',
      kitchenText: 'MESA · SALA COMEDOR',
    };
  }
  if (/^mesa\s*[·\-–]\s*patio bar$/.test(normalized) || normalized === 'patio bar') {
    return {
      mode: 'mesa',
      area: 'patio_bar',
      areaLabel: 'Patio Bar',
      label: 'Mesa · Patio Bar',
      kitchenText: 'MESA · PATIO BAR',
    };
  }
  return null;
}

export function isOrderServiceLabel(value) {
  return !!parseOrderService(value);
}
