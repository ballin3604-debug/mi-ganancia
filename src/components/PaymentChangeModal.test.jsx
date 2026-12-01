import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import PaymentChangeModal from './PaymentChangeModal';

describe('PaymentChangeModal', () => {
  it('permite cambiar entre Efectivo, QR y Mixto con validación', () => {
    const onConfirm = vi.fn();
    render(
      <PaymentChangeModal
        sale={{ id: 's1', total: 100, paymentMethod: 'cash', montoEfectivo: 100, montoQR: 0 }}
        onClose={() => {}}
        onConfirm={onConfirm}
      />
    );

    expect(screen.getByText('Cambiar método de pago')).toBeInTheDocument();
    expect(screen.getByText('Bs 100.00')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: /QR Simple/i }));
    fireEvent.click(screen.getByRole('button', { name: /Guardar cambio/i }));
    expect(onConfirm).toHaveBeenCalledWith('qr', {});

    fireEvent.click(screen.getByRole('radio', { name: /Mixto/i }));
    const inputs = screen.getAllByRole('spinbutton');
    fireEvent.change(inputs[0], { target: { value: '60' } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar cambio/i }));
    expect(onConfirm).toHaveBeenCalledWith('mixto', { montoEfectivo: 60, montoQR: 40 });
  });
});
