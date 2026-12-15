import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import DataTable from './DataTable';

const columns = [
  { key: 'nombre', label: 'Nombre', sortable: true },
  { key: 'stock', label: 'Stock', align: 'right', sortable: true, sortValue: (row) => row.stock },
];

const rows = [
  { id: 'a', nombre: 'Arroz', stock: 5 },
  { id: 'b', nombre: 'Aceite', stock: 20 },
];

function productNames() {
  return screen.getAllByRole('row')
    .slice(1)
    .map((row) => row.cells[0]?.textContent)
    .filter(Boolean);
}

describe('DataTable', () => {
  it('ordena al hacer clic en el encabezado, como una hoja de cálculo', () => {
    render(<DataTable columns={columns} rows={rows} getRowKey={(row) => row.id} />);

    expect(productNames()).toEqual(['Arroz', 'Aceite']);

    fireEvent.click(screen.getByText('Stock'));
    expect(productNames()).toEqual(['Arroz', 'Aceite']);

    fireEvent.click(screen.getByText('Stock'));
    expect(productNames()).toEqual(['Aceite', 'Arroz']);
  });

  it('permite controlar el orden desde el reporte', () => {
    const onSortChange = vi.fn();
    render(
      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        sort={{ key: 'stock', dir: 'asc' }}
        onSortChange={onSortChange}
      />
    );

    fireEvent.click(screen.getByText('Stock'));

    expect(onSortChange).toHaveBeenCalledWith({ key: 'stock', dir: 'desc' });
  });

  it('ordena de mayor a menor primero cuando la columna usa defaultSortDir desc', () => {
    const dateColumns = [
      { key: 'fecha', label: 'Fecha', sortable: true, defaultSortDir: 'desc', sortValue: (row) => row.ts },
      { key: 'nombre', label: 'Nombre', sortable: true },
    ];
    const datedRows = [
      { id: '1', fecha: '12/12/2026', ts: 100, nombre: 'Antigua' },
      { id: '2', fecha: '14/12/2026', ts: 300, nombre: 'Reciente' },
      { id: '3', fecha: '13/12/2026', ts: 200, nombre: 'Media' },
    ];

    render(<DataTable variant="clean" columns={dateColumns} rows={datedRows} getRowKey={(row) => row.id} />);

    // Indicador de orden visible incluso sin orden activo
    expect(screen.getByText('Fecha').closest('th')?.textContent).toContain('⇅');

    // Primer clic: mayor a menor (más reciente primero)
    fireEvent.click(screen.getByText('Fecha'));
    expect(productNames()).toEqual(['14/12/2026', '13/12/2026', '12/12/2026']);

    // Segundo clic: menor a mayor
    fireEvent.click(screen.getByText('Fecha'));
    expect(productNames()).toEqual(['12/12/2026', '13/12/2026', '14/12/2026']);

    // Tercer clic: sin orden
    fireEvent.click(screen.getByText('Fecha'));
    expect(productNames()).toEqual(['12/12/2026', '14/12/2026', '13/12/2026']);
  });
});
