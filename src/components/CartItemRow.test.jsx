import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import CartItemRow from './CartItemRow';

describe('CartItemRow', () => {
  it('muestra título, presentación de porción, stepper en píldora, precio y botón eliminar', () => {
    const onUpdate = vi.fn();
    render(
      <CartItemRow
        line={{ key: 'p1|p|8pz', quantity: 1, unitPrice: 37, factor: 1, presentationId: '8pz', presLabel: '8 PIEZAS' }}
        product={{ id: 'p1', name: 'ALITAS CRSPY', stock: 10, isDish: true }}
        onUpdate={onUpdate}
      />
    );

    expect(screen.getByText('ALITAS CRSPY')).toBeInTheDocument();
    expect(screen.getByText('8 PIEZAS')).toBeInTheDocument();
    expect(screen.getByText('Bs 37.00')).toBeInTheDocument();
    expect(screen.getByLabelText('Cantidad')).toHaveValue(1);

    fireEvent.click(screen.getByLabelText('Agregar uno'));
    expect(onUpdate).toHaveBeenCalledWith(2);

    fireEvent.click(screen.getByLabelText('Eliminar ALITAS CRSPY'));
    expect(onUpdate).toHaveBeenCalledWith(0);
  });

  it('en proforma muestra el precio entero sin decimales forzados', () => {
    render(
      <CartItemRow
        line={{ key: 'p3|unit|unico', quantity: 1, unitPrice: 35, factor: 1 }}
        product={{ id: 'p3', name: 'PRODUCTO MAYORISTA', stock: 10 }}
        onUpdate={vi.fn()}
        flexiblePrice
      />
    );

    expect(screen.getByText('Bs 35')).toBeInTheDocument();
    expect(screen.queryByText('Bs 35.00')).not.toBeInTheDocument();
  });

  it('omite subtítulo en productos simples y respeta el límite de stock al escribir', () => {
    const onUpdate = vi.fn();
    render(
      <CartItemRow
        line={{ key: 'p2|unit|unico', quantity: 1, unitPrice: 40, factor: 1, presLabel: 'Unidad' }}
        product={{ id: 'p2', name: 'AMERICANA', stock: 3, isDish: true }}
        onUpdate={onUpdate}
      />
    );

    expect(screen.getByText('AMERICANA')).toBeInTheDocument();
    expect(screen.queryByText('Unidad')).not.toBeInTheDocument();
    expect(screen.getByText('Bs 40.00')).toBeInTheDocument();

    const input = screen.getByLabelText('Cantidad');
    fireEvent.change(input, { target: { value: '9' } });
    fireEvent.blur(input);

    expect(onUpdate).toHaveBeenCalledWith(3);
    expect(screen.getByText('Solo hay 3 disponibles')).toBeInTheDocument();
  });
});
