import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import OrderEditModal from './OrderEditModal';

describe('OrderEditModal', () => {
  it('bloquea edición y cancelación cuando modificationLocked es true', () => {
    render(
      <OrderEditModal
        sale={{
          id: 's1',
          total: 40,
          sellerName: 'Cajero',
          createdAt: new Date(Date.now() - 40 * 60000).toISOString(),
        }}
        saleNumber={2}
        items={[{ id: 'i1', productId: 'p1', productName: 'Americana', quantity: 1, price: 40 }]}
        products={[{ id: 'p1', name: 'Americana', price: 40, stock: 10 }]}
        modificationLocked
        onClose={() => {}}
        onSave={vi.fn()}
        onCancelOrder={vi.fn()}
      />
    );

    expect(screen.getByText(/Pasaron más de 30 minutos desde el pedido/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Guardar cambios/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Cancelar pedido/i })).toBeDisabled();
  });

  it('permite cambiar el consumo del pedido y lo envía al guardar', () => {
    const onSave = vi.fn();
    render(
      <OrderEditModal
        sale={{
          id: 's1',
          total: 40,
          sellerName: 'Cajero',
          clientName: 'Mesa · Sala Comedor — Ana',
          createdAt: new Date().toISOString(),
        }}
        saleNumber={2}
        items={[{ id: 'i1', productId: 'p1', productName: 'Americana', quantity: 1, price: 40 }]}
        products={[{ id: 'p1', name: 'Americana', price: 40, stock: 10 }]}
        restaurantMode
        onClose={() => {}}
        onSave={onSave}
        onCancelOrder={vi.fn()}
      />
    );

    expect(screen.getByRole('radio', { name: 'Mesa' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Sala Comedor' })).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(screen.getByRole('radio', { name: 'Patio Bar' }));
    expect(screen.getByRole('radio', { name: 'Patio Bar' })).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(screen.getByRole('button', { name: /Guardar cambios/i }));

    expect(onSave).toHaveBeenCalledWith(
      expect.any(Array),
      '',
      { mode: 'mesa', area: 'patio_bar' }
    );
  });
});
