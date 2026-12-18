export const APP_THEMES = [
  {
    id: 'clasico',
    name: 'Clásico / Mi Ganancia',
    description: 'Fondo claro, paneles limpios y detalles en verde esmeralda.',
    swatches: ['#0B2D20', '#0F9675', '#F4F6FA'],
    dark: false,
    themeColor: '#0B2D20',
    preview: {
      bg: '#F4F6FA',
      surface: '#FFFFFF',
      line: '#E4EAF1',
      soft: '#D8E0E8',
      accent: '#0F9675',
      brand: '#0B2D20',
    },
  },
  {
    id: 'blackgold',
    name: 'BLACK GOLD / Premium dorado',
    description: 'Fondo carbón, tarjetas oscuras y acentos dorados con brillo.',
    swatches: ['#D4AF37', '#F7DE8B', '#131110'],
    dark: true,
    themeColor: '#0A0908',
    preview: {
      bg: '#0A0908',
      surface: '#131110',
      line: 'rgba(212, 175, 55, 0.26)',
      soft: 'rgba(212, 175, 55, 0.42)',
      accent: '#D4AF37',
      brand: '#D4AF37',
      dot: '#F7DE8B',
    },
  },
  {
    id: 'gourmet',
    name: 'GOURMET / Ámbar nocturno',
    description: 'Fondo carbón, tarjetas oscuras y acentos naranja ámbar.',
    swatches: ['#E65100', '#FF9800', '#161616'],
    dark: true,
    themeColor: '#0E0E0E',
    preview: {
      bg: '#0E0E0E',
      surface: '#161616',
      line: '#2E2E2E',
      soft: '#3A3A3A',
      accent: '#FF9800',
      brand: '#E65100',
    },
  },
  {
    id: 'yuzen',
    name: 'YUZEN / Azul tecnológico',
    description: 'Fondo azul noche, tarjetas grafito y acentos eléctricos.',
    swatches: ['#0055FF', '#00A2FF', '#0F1626'],
    dark: true,
    themeColor: '#070B19',
    preview: {
      bg: '#070B19',
      surface: '#0F1626',
      line: '#1E2A4A',
      soft: '#2B3A61',
      accent: '#00A2FF',
      brand: '#0055FF',
    },
  },
  {
    id: 'pastel',
    name: 'PASTEL / Rosa amigable',
    description: 'Fondo claro, tarjetas blancas y detalles en rosa.',
    swatches: ['#FFC0CB', '#E91E63', '#FFFFFF'],
    dark: false,
    themeColor: '#FAFAFA',
    preview: {
      bg: '#FAFAFA',
      surface: '#FFFFFF',
      line: '#F0E4E9',
      soft: '#FFC0CB',
      accent: '#E91E63',
      brand: '#FFC0CB',
      dot: '#7A3E48',
    },
  },
  {
    id: 'veterinaria',
    name: 'CLÍNICA / Violeta veterinario',
    description: 'Fondo porcelana claro, acentos violeta clínico y detalles verde farmacia.',
    swatches: ['#552D98', '#7B42BC', '#168F6B', '#F6F4FA'],
    dark: false,
    themeColor: '#552D98',
    preview: {
      bg: '#F6F4FA',
      surface: '#FFFFFF',
      line: '#E5DDF2',
      soft: '#D4C5EA',
      accent: '#7B42BC',
      brand: '#552D98',
      dot: '#FFFFFF',
    },
  },
  {
    id: 'navidad',
    name: 'NAVIDAD / Pino, rojo y oro',
    description: 'Noche verde pino, rojo cereza y destellos dorados. Edición de temporada.',
    swatches: ['#C8102E', '#E6B84F', '#12241C'],
    dark: true,
    seasonal: true,
    themeColor: '#0B1A14',
    preview: {
      bg: '#0B1A14',
      surface: '#12241C',
      line: '#24402F',
      soft: '#33573F',
      accent: '#E6B84F',
      brand: '#C8102E',
      dot: '#F7F3EA',
    },
  },
];

import { readScopedStorage, writeScopedStorage } from '../utils/businessScopedStorage';

export const DEFAULT_THEME_ID = 'clasico';
export const THEME_STORAGE_KEY = 'mg-theme';
export const LAST_THEME_BUSINESS_KEY = 'mg_last_business_id';
export const BLACKGOLD_THEME_ID = 'blackgold';
export const VETERINARIA_THEME_ID = 'veterinaria';
export const NAVIDAD_THEME_ID = 'navidad';

export function getThemeMeta(id) {
  return APP_THEMES.find((theme) => theme.id === id) || APP_THEMES[0];
}

export function readStoredThemeId(businessId) {
  if (typeof window === 'undefined') return DEFAULT_THEME_ID;
  try {
    const raw = readScopedStorage(THEME_STORAGE_KEY, businessId);
    return getThemeMeta(raw).id;
  } catch {
    return DEFAULT_THEME_ID;
  }
}

export function applyThemeToDocument(id) {
  if (typeof document === 'undefined') return;
  const meta = getThemeMeta(id);
  document.documentElement.setAttribute('data-theme', meta.id);
  document.documentElement.style.colorScheme = meta.dark ? 'dark' : 'light';
  const metaTag = document.querySelector('meta[name="theme-color"]');
  if (metaTag) metaTag.setAttribute('content', meta.themeColor);
}

export function persistThemeId(id, businessId) {
  const meta = getThemeMeta(id);
  try {
    writeScopedStorage(THEME_STORAGE_KEY, businessId, meta.id);
  } catch {
    // El tema igual se aplica en esta sesión.
  }
  applyThemeToDocument(meta.id);
  return meta.id;
}
