import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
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
});
