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

function cleanOptionalCustomerName(value) {
  const cleaned = String(value || '').replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.toUpperCase() === 'S/N') return '';
  return cleaned;
}

export function formatOrderServiceLabel(mode, tableArea = '', customerName = '') {
  let base = '';
  if (mode === 'para_llevar') base = 'Para llevar';
  else if (mode === 'mesa') {
    const areaLabel = formatTableAreaLabel(tableArea);
    base = areaLabel ? `Mesa · ${areaLabel}` : 'Mesa';
  }
  if (!base) return '';
  const customer = cleanOptionalCustomerName(customerName);
  return customer ? `${base} — ${customer}` : base;
}

export function parseOrderService(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  const separatorMatch = raw.match(/^(.*?)\s*[—|]\s*(.+)$/);
  const basePart = separatorMatch ? separatorMatch[1].trim() : raw;
  const trailingName = separatorMatch ? cleanOptionalCustomerName(separatorMatch[2]) : '';
  const normalized = basePart.toLowerCase();

  if (normalized === 'para llevar') {
    return {
      mode: 'para_llevar',
      area: '',
      areaLabel: '',
      serviceLabel: 'Para llevar',
      customerName: trailingName,
      label: trailingName ? `Para llevar — ${trailingName}` : 'Para llevar',
      kitchenText: 'PARA LLEVAR',
      kitchenLines: ['PARA LLEVAR'],
    };
  }
  if (normalized === 'mesa') {
    return {
      mode: 'mesa',
      area: '',
      areaLabel: '',
      serviceLabel: 'Mesa',
      customerName: trailingName,
      label: trailingName ? `Mesa — ${trailingName}` : 'Mesa',
      kitchenText: 'MESA',
      kitchenLines: ['MESA'],
    };
  }
  if (/^mesa\s*[·\-–]\s*sala comedor$/.test(normalized) || normalized === 'sala comedor') {
    return {
      mode: 'mesa',
      area: 'sala_comedor',
      areaLabel: 'Sala Comedor',
      serviceLabel: 'Mesa · Sala Comedor',
      customerName: trailingName,
      label: trailingName ? `Mesa · Sala Comedor — ${trailingName}` : 'Mesa · Sala Comedor',
      kitchenText: 'MESA · SALA COMEDOR',
      kitchenLines: ['MESA', 'SALA COMEDOR'],
    };
  }
  if (/^mesa\s*[·\-–]\s*patio bar$/.test(normalized) || normalized === 'patio bar') {
    return {
      mode: 'mesa',
      area: 'patio_bar',
      areaLabel: 'Patio Bar',
      serviceLabel: 'Mesa · Patio Bar',
      customerName: trailingName,
      label: trailingName ? `Mesa · Patio Bar — ${trailingName}` : 'Mesa · Patio Bar',
      kitchenText: 'MESA · PATIO BAR',
      kitchenLines: ['MESA', 'PATIO BAR'],
    };
  }
  return null;
}

export function isOrderServiceLabel(value) {
  return !!parseOrderService(value);
}
