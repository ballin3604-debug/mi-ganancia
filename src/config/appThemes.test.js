import { describe, it, expect, beforeEach } from 'vitest';
import {
  APP_THEMES,
  BLACKGOLD_THEME_ID,
  DEFAULT_THEME_ID,
  NAVIDAD_THEME_ID,
  VETERINARIA_THEME_ID,
  getThemeMeta,
  applyThemeToDocument,
} from './appThemes';
import { isChristmasSeason } from './christmasMode';

// jsdom no carga index.html: replicamos la etiqueta meta del navegador.
function ensureThemeColorMeta() {
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    document.head.appendChild(meta);
  }
  return meta;
}

describe('appThemes', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.style.colorScheme = '';
    ensureThemeColorMeta().setAttribute('content', '#0B2D20');
  });

  it('define el tema Black Gold como tema oscuro dorado', () => {
    const theme = getThemeMeta('blackgold');

    expect(theme.id).toBe('blackgold');
    expect(theme.dark).toBe(true);
    expect(theme.themeColor).toBe('#0A0908');
    expect(theme.preview.accent).toBe('#D4AF37');
    expect(APP_THEMES.some((t) => t.id === 'blackgold')).toBe(true);
    expect(BLACKGOLD_THEME_ID).toBe('blackgold');
  });

  it('aplica el atributo data-theme y el color de barra del sistema', () => {
    applyThemeToDocument('blackgold');

    expect(document.documentElement.getAttribute('data-theme')).toBe('blackgold');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#0A0908');
  });

  it('vuelve al tema clásico si el id guardado no es válido', () => {
    expect(getThemeMeta('no-existe').id).toBe(DEFAULT_THEME_ID);
  });

  it('define el tema Navidad como tema oscuro de temporada', () => {
    const theme = getThemeMeta(NAVIDAD_THEME_ID);

    expect(theme.id).toBe('navidad');
    expect(theme.dark).toBe(true);
    expect(theme.seasonal).toBe(true);
    expect(theme.themeColor).toBe('#0B1A14');

    applyThemeToDocument('navidad');
    expect(document.documentElement.getAttribute('data-theme')).toBe('navidad');
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  it('define el tema Clínica Veterinaria como tema claro violeta clínico', () => {
    const theme = getThemeMeta(VETERINARIA_THEME_ID);

    expect(theme.id).toBe('veterinaria');
    expect(theme.dark).toBe(false);
    expect(theme.themeColor).toBe('#552D98');
    expect(APP_THEMES.some((t) => t.id === 'veterinaria')).toBe(true);

    applyThemeToDocument('veterinaria');
    expect(document.documentElement.getAttribute('data-theme')).toBe('veterinaria');
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#552D98');
  });
});

describe('isChristmasSeason', () => {
  it('solo es temporada entre el 1 de diciembre y el 6 de enero', () => {
    expect(isChristmasSeason(new Date(2026, 11, 1))).toBe(true);
    expect(isChristmasSeason(new Date(2027, 0, 6))).toBe(true);
    expect(isChristmasSeason(new Date(2027, 0, 7))).toBe(false);
    expect(isChristmasSeason(new Date(2026, 10, 30))).toBe(false);
  });
});
