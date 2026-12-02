const PENDING_JOIN_KEY = 'mg_pending_join_code';

export const MOBILE_ACCESS_MODES = [
  {
    id: 'always',
    title: 'Permitido siempre',
    description: 'Cajeros activos vinculados con Google pueden entrar desde su celular en cualquier momento.',
  },
  {
    id: 'shift_only',
    title: 'Solo en su turno',
    description: 'Solo entran desde su celular dentro del horario y días de su turno asignado.',
  },
  {
    id: 'disabled',
    title: 'Pausado (solo PC)',
    description: 'Bloquea el acceso desde celulares con Google; los cajeros solo operan en la PC del negocio.',
  },
];

export function normalizeMobileAccessMode(value) {
  if (value === 'shift_only' || value === 'disabled') return value;
  return 'always';
}

export function evaluateMobileCashierAccess({
  role,
  isLocalCashier = false,
  admin = false,
  mobileAccessMode = 'always',
  memberShift = null,
  isShiftActive = true,
  hasOpenSession = false,
} = {}) {
  if (admin || isLocalCashier || role !== 'cashier') {
    return { allowed: true, reason: null };
  }
  const mode = normalizeMobileAccessMode(mobileAccessMode);
  if (mode === 'disabled') {
    return { allowed: false, reason: 'disabled' };
  }
  if (mode === 'shift_only') {
    if (hasOpenSession) {
      if (!memberShift || !isShiftActive) {
        return { allowed: true, reason: null, pendingClose: true };
      }
      return { allowed: true, reason: null };
    }
    if (!memberShift) {
      return { allowed: false, reason: 'no_shift' };
    }
    if (!isShiftActive) {
      return { allowed: false, reason: 'outside_shift' };
    }
  }
  return { allowed: true, reason: null };
}

export function cleanJoinCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export function capturePendingJoinCode() {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = cleanJoinCode(params.get('join'));
    if (raw.length >= 6) {
      sessionStorage.setItem(PENDING_JOIN_KEY, raw);
      params.delete('join');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash || ''}`;
      window.history.replaceState({}, '', nextUrl);
      return raw;
    }
    return getPendingJoinCode();
  } catch {
    return null;
  }
}

export function getPendingJoinCode() {
  if (typeof window === 'undefined') return '';
  try {
    return cleanJoinCode(sessionStorage.getItem(PENDING_JOIN_KEY));
  } catch {
    return '';
  }
}

export function clearPendingJoinCode() {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(PENDING_JOIN_KEY);
  } catch {
  }
}

export function buildJoinLink(code) {
  const clean = cleanJoinCode(code);
  if (!clean) return '';
  const origin = typeof window !== 'undefined' && window.location?.origin
    ? window.location.origin
    : 'https://tugananciaa.web.app';
  return `${origin}/?join=${encodeURIComponent(clean)}`;
}

export function buildWhatsAppJoinUrl({ businessName, code, role = 'cashier' }) {
  const link = buildJoinLink(code);
  const roleLabel = role === 'owner' ? 'Dueño / Socio' : 'Cajero';
  const biz = (businessName || 'nuestro negocio').trim();
  const message = [
    `Hola, te invito a unirte a *${biz}* en Mi Ganancia como *${roleLabel}*.`,
    link ? `Abre este enlace desde tu celular e inicia sesión con tu cuenta de Google:\n${link}` : '',
    code ? `Código de acceso: *${cleanJoinCode(code)}*` : '',
  ].filter(Boolean).join('\n\n');
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
