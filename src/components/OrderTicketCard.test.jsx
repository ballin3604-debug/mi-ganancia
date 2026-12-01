import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import OrderTicketCard from './OrderTicketCard';

describe('OrderTicketCard', () => {
  it('muestra número arriba, cliente, método de pago, productos, estado En curso y total', () => {
    const onSelect = vi.fn();
    render(
      <OrderTicketCard
        sale={{
          id: 's5',
          clientName: 'S/N',
          paymentMethod: 'cash',
          seller_name: 'Alan Rodríguez',
          total: 4,
          item_count: 1,
          createdAt: new Date(Date.now() - 13 * 60000).toISOString(),
        }}
        number={5}
        items={[{ id: 'i1', quantity: 1, productName: 'COCA COLA MINI', price: 4 }]}
        paymentMeta={{ label: 'Efectivo', icon: 'cash' }}
        onSelect={onSelect}
        onCancel={() => {}}
        onModify={() => {}}
        onReceipt={() => {}}
      />
    );

    expect(screen.getByText('#0005')).toBeInTheDocument();
    expect(screen.getByText('Hace 13 min')).toBeInTheDocument();
    expect(screen.getByText('S/N')).toBeInTheDocument();
    expect(screen.getByText('Efectivo · Alan Rodríguez')).toBeInTheDocument();
    expect(screen.getByText('COCA COLA MINI')).toBeInTheDocument();
    expect(screen.getByText('En curso')).toBeInTheDocument();
    expect(screen.getByText('1 unidad')).toBeInTheDocument();
    expect(screen.getByText('Bs 4.00')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button'));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('muestra detalle expandido y acciones al estar seleccionado', () => {
    const onCancel = vi.fn();
    const onModify = vi.fn();
    const onReceipt = vi.fn();

    render(
      <OrderTicketCard
        sale={{
          id: 's3',
          clientName: 'S/N',
          paymentMethod: 'cash',
          seller_name: 'Alan Rodríguez',
          total: 124,
          item_count: 3,
          createdAt: new Date().toISOString(),
        }}
        number={3}
        selected
        items={[
          { id: 'i1', quantity: 1, productName: 'AMERICANA', price: 40, subtotal: 40 },
          { id: 'i2', quantity: 1, productName: 'ALITAS BARBACOA', price: 80, subtotal: 80 },
          { id: 'i3', quantity: 1, productName: 'COCA COLA MINI', price: 4, subtotal: 4 },
          { id: 'i4', quantity: 1, productName: 'EXTRA', price: 0, subtotal: 0 },
        ]}
        paymentMeta={{ label: 'Efectivo', icon: 'cash' }}
        onSelect={() => {}}
        onCancel={onCancel}
        onModify={onModify}
        onReceipt={onReceipt}
      />
    );

    expect(screen.getByText('+1 productos más')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Cancelar pedido/i }));
    fireEvent.click(screen.getByRole('button', { name: /Modificar \/ quitar/i }));
    fireEvent.click(screen.getByRole('button', { name: /Ver recibo/i }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onModify).toHaveBeenCalledTimes(1);
    expect(onReceipt).toHaveBeenCalledTimes(1);
  });

  it('oculta cancelar y modificar cuando modificationLocked es true pero conserva Ver recibo', () => {
    const onReceipt = vi.fn();

    render(
      <OrderTicketCard
        sale={{
          id: 's4',
          clientName: 'S/N',
          paymentMethod: 'cash',
          seller_name: 'Alan Rodríguez',
          total: 124,
          item_count: 3,
          createdAt: new Date(Date.now() - 60 * 60000).toISOString(),
        }}
        number={2}
        selected
        modificationLocked
        items={[
          { id: 'i1', quantity: 1, productName: 'AMERICANA', price: 40, subtotal: 40 },
        ]}
        paymentMeta={{ label: 'Efectivo', icon: 'cash' }}
        onSelect={() => {}}
        onCancel={() => {}}
        onModify={() => {}}
        onReceipt={onReceipt}
      />
    );

    expect(screen.queryByRole('button', { name: /Cancelar pedido/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Modificar \/ quitar/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Plazo de 30 min vencido/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Ver recibo/i }));
    expect(onReceipt).toHaveBeenCalledTimes(1);
  });
});
