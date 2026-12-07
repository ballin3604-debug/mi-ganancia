import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { PromotionForm } from './Promotions';

const products = [
  { id: 'p1', name: 'COCA COLA MINI', price: 4, stock: 10 },
  { id: 'p2', name: 'BAICON', price: 50, stock: 10 },
];

function renderComboForm() {
  return render(
    <PromotionForm
      kind="combo"
      products={products}
      categories={[]}
      onClose={() => {}}
      onSave={vi.fn()}
      saving={false}
    />
  );
}

describe('PromotionForm combos', () => {
  it('permite borrar la cantidad y escribir otra sin que se peguen los números', () => {
    renderComboForm();
    fireEvent.click(screen.getByRole('button', { name: /COCA COLA MINI/ }));

    const input = screen.getByLabelText('Cantidad de COCA COLA MINI');
    expect(input.value).toBe('1');

    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('');

    fireEvent.change(input, { target: { value: '2' } });
    expect(input.value).toBe('2');
  });

  it('vuelve a 1 al salir del campo si quedó vacío o en cero', () => {
    renderComboForm();
    fireEvent.click(screen.getByRole('button', { name: /COCA COLA MINI/ }));

    const input = screen.getByLabelText('Cantidad de COCA COLA MINI');
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(input.value).toBe('1');

    fireEvent.change(input, { target: { value: '0' } });
    fireEvent.blur(input);
    expect(input.value).toBe('1');
  });
});
