import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import ProductAvailabilityMeta from './ProductAvailabilityMeta';

function renderMeta(props) {
  return render(
    <ProductAvailabilityMeta
      product={{ id: 'p1', stock: 96, minStock: 5 }}
      {...props}
    />
  );
}

describe('ProductAvailabilityMeta', () => {
  it('muestra los paquetes abreviados a la izquierda del stock con stock 96 y factor 12', () => {
    const { container } = renderMeta({ packageOption: { label: 'Paquete', factor: 12 } });

    const meta = container.firstChild;
    expect(meta.className).toContain('gap-2');
    const pack = screen.getByLabelText('8 Paquete de 12 disponibles');
    const stock = screen.getByText('Stock 96');
    expect(pack.textContent).toContain('📦 8');
    expect(meta.firstChild).toBe(pack);
    expect(pack.compareDocumentPosition(stock) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('no muestra paquetes cuando no hay presentación de compra', () => {
    renderMeta({ packageOption: undefined });

    expect(screen.getByText('Stock 96')).toBeTruthy();
    expect(screen.queryByLabelText(/disponibles/)).toBeNull();
  });

  it('oculta stock y paquetes cuando el negocio no muestra existencias', () => {
    const { container } = renderMeta({
      packageOption: { label: 'Paquete', factor: 12 },
      showStock: false,
    });

    expect(container.firstChild).toBeNull();
  });
});
