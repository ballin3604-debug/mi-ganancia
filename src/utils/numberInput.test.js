import { describe, expect, it } from 'vitest';
import { clampIntegerInput, clampNumberInput } from './numberInput';

describe('clampNumberInput', () => {
  it('deja escribir números que empiezan por debajo del mínimo', () => {
    expect(clampNumberInput('1', { min: 2, max: 9999 })).toBe('1');
    expect(clampNumberInput('11', { min: 2, max: 9999 })).toBe('11');
    expect(clampNumberInput('111', { min: 2, max: 9999 })).toBe('111');
  });

  it('recorta el último dígito al pasarse del máximo, sin saltar al máximo', () => {
    expect(clampNumberInput('11111', { min: 2, max: 9999 })).toBe('1111');
    expect(clampNumberInput('10000', { min: 2, max: 9999 })).toBe('1000');
  });

  it('mantiene vacío, decimales y rechaza negativos cuando el mínimo es cero', () => {
    expect(clampNumberInput('', { min: 0, max: 9999 })).toBe('');
    expect(clampNumberInput('12,5', { min: 0, max: 9999 })).toBe('12,5');
    expect(clampNumberInput('-5', { min: 0, max: 9999 })).toBe('');
  });
});

describe('clampIntegerInput', () => {
  it('redondea valores con decimales a bolivianos enteros', () => {
    expect(clampIntegerInput('145.92')).toBe('146');
    expect(clampIntegerInput('145,4')).toBe('145');
    expect(clampIntegerInput('6.08')).toBe('6');
  });

  it('respeta los límites y los campos vacíos', () => {
    expect(clampIntegerInput('')).toBe('');
    expect(clampIntegerInput('9999999', { max: 999999 })).toBe('999999');
    expect(clampIntegerInput('11111', { max: 9999 })).toBe('1111');
    expect(clampIntegerInput('-5', { min: 0 })).toBe('0');
  });
});
