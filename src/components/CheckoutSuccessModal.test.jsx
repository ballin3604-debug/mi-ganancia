import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import CheckoutSuccessModal from './CheckoutSuccessModal';

describe('CheckoutSuccessModal', () => {
  it('muestra el modal de cobro exitoso como la imagen y omite NIT cuando es 0', () => {
    const onPrint = vi.fn();
    const onClose = vi.fn();

    render(
      <CheckoutSuccessModal
        sale={{
          saleId: 's1',
          total: 77,
          clientName: 'S/N',
          clientNit: '0',
          paymentMethod: 'cash',
          itemCount: 2,
          time: '11:30 a. m.',
          montoRecibido: null,
          cambio: null,
        }}
        onPrint={onPrint}
        onClose={onClose}
      />
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('¡Cobro Exitoso!')).toBeInTheDocument();
    expect(screen.getByText('Bs 77.00')).toBeInTheDocument();
    expect(screen.getByText('S/N')).toBeInTheDocument();
    expect(screen.getByText('Efectivo')).toBeInTheDocument();
    expect(screen.getByText('2 unidades')).toBeInTheDocument();
    expect(screen.getByText('11:30 a. m.')).toBeInTheDocument();
    expect(screen.queryByText('NIT/CI:')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Imprimir recibo/i }));
    expect(onPrint).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('muestra NIT/CI cuando existe, soporta Escape y modo fiado', () => {
    const onClose = vi.fn();
    render(
      <CheckoutSuccessModal
        sale={{
          saleId: 's2',
          total: 120,
          clientName: 'Carlos Pérez',
          clientNit: '1234567',
          paymentMethod: 'fiado',
          itemCount: 1,
          time: '12:00 p. m.',
        }}
        onPrint={() => {}}
        onClose={onClose}
      />
    );

    expect(screen.getByText('¡Fiado registrado!')).toBeInTheDocument();
    expect(screen.getByText('1234567')).toBeInTheDocument();
    expect(screen.getByText('1 unidad')).toBeInTheDocument();
    expect(screen.getByText('Saldo pendiente:')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('muestra Consumo cuando la venta es Mesa o Para llevar', () => {
    render(
      <CheckoutSuccessModal
        sale={{
          saleId: 's3',
          total: 37,
          clientName: 'Para llevar',
          clientNit: '0',
          paymentMethod: 'cash',
          itemCount: 1,
          time: '09:10 p. m.',
        }}
        onPrint={() => {}}
        onClose={() => {}}
      />
    );

    expect(screen.getByText('Consumo:')).toBeInTheDocument();
    expect(screen.getByText('Para llevar')).toBeInTheDocument();
    expect(screen.queryByText('Cliente:')).not.toBeInTheDocument();
  });
});
