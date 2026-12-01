import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import NoticeModal from './NoticeModal';

describe('NoticeModal', () => {
  it('renderiza el aviso oscuro con título, mensaje y botón de cierre', () => {
    const onClose = vi.fn();
    render(
      <NoticeModal
        notice={{
          title: 'Elige un método de pago',
          message: 'Selecciona Efectivo, QR o Mixto antes de continuar con el cobro.',
          tone: 'warning',
          icon: 'tarjeta',
        }}
        onClose={onClose}
      />
    );

    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByText('Elige un método de pago')).toBeInTheDocument();
    expect(screen.getByText('Selecciona Efectivo, QR o Mixto antes de continuar con el cobro.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Entendido' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('cierra con Escape y no renderiza nada si notice es null', () => {
    const onClose = vi.fn();
    const { rerender, container } = render(
      <NoticeModal notice={{ title: 'Aviso' }} onClose={onClose} />
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(<NoticeModal notice={null} onClose={onClose} />);
    expect(container.firstChild).toBeNull();
  });
});
