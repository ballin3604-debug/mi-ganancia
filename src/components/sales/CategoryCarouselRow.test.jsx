import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import CategoryCarouselRow from './CategoryCarouselRow';

const sampleItems = Array.from({ length: 8 }, (_, idx) => ({
  id: `p-${idx + 1}`,
  name: `Producto ${idx + 1}`,
}));

describe('CategoryCarouselRow', () => {
  it('muestra título, badge de cantidad y oculta flechas si todos los productos caben en el ancho visible', () => {
    render(
      <CategoryCarouselRow
        title="Hamburguesas"
        items={sampleItems.slice(0, 4)}
        renderItem={(item) => <div>{item.name}</div>}
      />
    );

    expect(screen.getByText('Hamburguesas')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Desplazar Hamburguesas a la izquierda/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Desplazar Hamburguesas a la derecha/i })).not.toBeInTheDocument();
  });

  it('muestra flechas cuando hay overflow, deshabilita la izquierda al inicio y desplaza suavemente con scrollBy', () => {
    const { container } = render(
      <CategoryCarouselRow
        title="Hamburguesas"
        items={sampleItems}
        renderItem={(item) => <div>{item.name}</div>}
      />
    );

    const scroller = container.querySelector('.overflow-x-auto');
    const scrollByMock = vi.fn(({ left }) => {
      scroller.scrollLeft += left;
      fireEvent.scroll(scroller);
    });
    Object.defineProperty(scroller, 'clientWidth', { configurable: true, value: 600 });
    Object.defineProperty(scroller, 'scrollWidth', { configurable: true, value: 1200 });
    Object.defineProperty(scroller, 'scrollLeft', { configurable: true, writable: true, value: 0 });
    scroller.scrollBy = scrollByMock;

    fireEvent(window, new Event('resize'));

    const leftBtn = screen.getByRole('button', { name: /Desplazar Hamburguesas a la izquierda/i });
    const rightBtn = screen.getByRole('button', { name: /Desplazar Hamburguesas a la derecha/i });

    expect(leftBtn).toBeDisabled();
    expect(rightBtn).not.toBeDisabled();

    fireEvent.click(rightBtn);
    expect(scrollByMock).toHaveBeenCalledWith({ left: 480, behavior: 'smooth' });
    expect(leftBtn).not.toBeDisabled();

    scroller.scrollLeft = 600;
    fireEvent.scroll(scroller);
    expect(rightBtn).toBeDisabled();
  });
});
