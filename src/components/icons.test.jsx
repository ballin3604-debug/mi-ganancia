import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { AppIcon, ICON_NAMES, getCategoryIconName } from './icons';

describe('icons & getCategoryIconName', () => {
  it('renderiza todos los íconos registrados sin errores', () => {
    ICON_NAMES.forEach((name) => {
      const { container } = render(<AppIcon name={name} size={14} />);
      expect(container.querySelector('svg')).not.toBeNull();
    });
  });

  it('asigna íconos profesionales a las categorías de restaurante y generales', () => {
    expect(getCategoryIconName('Todas', { isRestaurantMode: true })).toBe('platoCubiertos');
    expect(getCategoryIconName('Todas', { isRestaurantMode: false })).toBe('cuadricula');
    expect(getCategoryIconName('Recientes', { isRestaurantMode: true })).toBe('llama');
    expect(getCategoryIconName('Bebidas')).toBe('vasoBebida');
    expect(getCategoryIconName('DRINKS')).toBe('coctel');
    expect(getCategoryIconName('Carnes de Pollo')).toBe('pollo');
    expect(getCategoryIconName('Hamburguesas')).toBe('hamburguesa');
    expect(getCategoryIconName('Jugos y Refrescos')).toBe('jugo');
    expect(getCategoryIconName('Lomo de Carne de Res')).toBe('carneRes');
    expect(getCategoryIconName('Milanesas')).toBe('milanesa');
    expect(getCategoryIconName('Pikeos')).toBe('pikeos');
    expect(getCategoryIconName('Categoría Personalizada')).toBe('etiqueta');
  });
});
