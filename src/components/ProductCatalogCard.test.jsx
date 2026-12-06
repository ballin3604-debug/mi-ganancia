import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import ProductCatalogCard, { StockLabel } from './ProductCatalogCard';

describe('ProductCatalogCard & StockLabel', () => {
  it('muestra el stock a la derecha del nombre, sin insignia flotante sobre la imagen', () => {
    const onSelect = vi.fn();
    const onChoose = vi.fn();
    const { container } = render(
      <ProductCatalogCard
        product={{ id: 'p1', name: 'ALITAS BARBACOA', stock: 20, minStock: 5, isDish: true }}
        priceLabel="Bs 37.00 – Bs 80.00"
        titleMeta={<StockLabel stock={20} minStock={5} isDish size="inline" />}
        inlineAction
        size="large"
        onSelect={onSelect}
        actionArea={(
          <button type="button" onClick={onChoose}>
            Elegir
          </button>
        )}
      />
    );

    const nombre = screen.getByText('ALITAS BARBACOA');
    const badge = screen.getByText('Stock 20');
    expect(badge).toBeInTheDocument();
    expect(container.querySelector('.left-2\\.5.top-2\\.5')).toBeNull();
    expect(nombre.parentElement).toBe(badge.closest('.flex.items-center.justify-between'));
    expect(nombre.compareDocumentPosition(badge) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    expect(screen.getByText('Bs 37.00 – Bs 80.00')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Elegir' })).toBeInTheDocument();

    expect(container.querySelector('button button')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Elegir' }));
    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('Bs 37.00 – Bs 80.00'));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('mantiene el diseño estándar cuando no usa inlineAction ni overlay', () => {
    render(
      <ProductCatalogCard
        product={{ id: 'p2', name: 'Gaseosa 2L', brand: 'Coca-Cola', stock: 12, minStock: 5 }}
        priceLabel="Bs 12.00"
        metaLabel={<StockLabel stock={12} minStock={5} />}
        onSelect={() => {}}
        actionArea={<button type="button">+</button>}
      />
    );

    expect(screen.getByText('Gaseosa 2L')).toBeInTheDocument();
    expect(screen.getByText('Coca-Cola')).toBeInTheDocument();
    expect(screen.getByText('Stock 12')).toBeInTheDocument();
  });

  it('renderiza la tarjeta compacta de Ventas (tipo inventario) sin botones anidados', () => {
    const onSelect = vi.fn();
    const onChoose = vi.fn();
    const { container } = render(
      <ProductCatalogCard
        product={{ id: 'p3', name: 'ALITAS CRSPY', stock: 11, minStock: 5, isDish: true }}
        priceLabel="Bs 12.00 – Bs 70.00"
        metaLabel={<StockLabel stock={11} minStock={5} isDish size="compact" />}
        inlineAction
        size="compact"
        onSelect={onSelect}
        actionArea={(
          <button type="button" onClick={onChoose}>
            Elegir
          </button>
        )}
      />
    );

    expect(screen.getByText('ALITAS CRSPY')).toBeInTheDocument();
    expect(screen.getByText('Bs 12.00 – Bs 70.00')).toBeInTheDocument();
    expect(screen.getByText('Stock 11')).toBeInTheDocument();
    expect(container.querySelector('button button')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Elegir' }));
    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('ALITAS CRSPY'));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});
