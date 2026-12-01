import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { AuditSalesList } from './AuditSalesList';

describe('AuditSalesList', () => {
  it('oculta el botón Cambiar cuando canChangePayment devuelve false', () => {
    const onChangePayment = vi.fn();
    const recent = {
      id: 's-new',
      number: '#0001',
      seller: 'Cajero',
      dateLabel: '1 dic 2026 · 17:20',
      total: 50,
      paymentMethod: 'cash',
      raw: { id: 's-new', createdAt: new Date().toISOString() },
    };
    const old = {
      id: 's-old',
      number: '#0002',
      seller: 'Cajero',
      dateLabel: '1 dic 2026 · 16:00',
      total: 80,
      paymentMethod: 'qr',
      raw: { id: 's-old', createdAt: new Date(Date.now() - 60 * 60000).toISOString() },
    };

    render(
      <AuditSalesList
        sales={[recent, old]}
        onChangePayment={onChangePayment}
        canChangePayment={(t) => t.id === 's-new'}
        onReprint={() => {}}
      />
    );

    const changeButtons = screen.getAllByTitle('Cambiar método de pago');
    expect(changeButtons).toHaveLength(1);
    fireEvent.click(changeButtons[0]);
    expect(onChangePayment).toHaveBeenCalledWith(recent);
    expect(screen.getAllByTitle('Reimprimir ticket')).toHaveLength(2);
  });
});
