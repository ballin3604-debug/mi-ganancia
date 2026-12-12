import { describe, expect, it } from 'vitest';
import { formatBsFlexible } from './currency';

describe('formatBsFlexible', () => {
  it('muestra los montos enteros sin decimales', () => {
    expect(formatBsFlexible(35)).toBe('Bs 35');
    expect(formatBsFlexible('1450')).toBe('Bs 1450');
    expect(formatBsFlexible(0)).toBe('Bs 0');
  });

  it('mantiene dos decimales cuando el monto no es entero', () => {
    expect(formatBsFlexible(35.5)).toBe('Bs 35.50');
    expect(formatBsFlexible('12.25')).toBe('Bs 12.25');
  });

  it('tolera valores vacíos o inválidos', () => {
    expect(formatBsFlexible('')).toBe('Bs 0');
    expect(formatBsFlexible(null)).toBe('Bs 0');
    expect(formatBsFlexible('abc')).toBe('Bs 0');
  });
});
