import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DashboardCharts } from './DashboardCharts';

describe('DashboardCharts', () => {
  it('renderiza la grilla Bento y filtra el Desglose de productos al hacer clic en una subcategoría', async () => {
    render(
      <DashboardCharts
        subcategorySalesChartData={[
          { key: 'Platos::Carnes de Pollo', label: 'Carnes de Pollo', category: 'Platos', value: 2881, color: '#0f766e' },
          { key: 'Platos::Hamburguesas', label: 'Hamburguesas', category: 'Platos', value: 2185, color: '#f59e0b' },
        ]}
        allSoldProducts={[
          { label: 'BAICON', value: 75, revenue: 1875, subcategory: 'Hamburguesas' },
          { label: 'ALITAS CRISPY', value: 65, revenue: 1500, subcategory: 'Carnes de Pollo' },
          { label: 'ALITAS BARBACOA', value: 36, revenue: 1381, subcategory: 'Carnes de Pollo' },
        ]}
        productsBySubcategory={{
          'Platos::Carnes de Pollo': [
            { label: 'ALITAS CRISPY', value: 65, revenue: 1500, subcategory: 'Carnes de Pollo' },
            { label: 'ALITAS BARBACOA', value: 36, revenue: 1381, subcategory: 'Carnes de Pollo' },
          ],
          'Platos::Hamburguesas': [
            { label: 'BAICON', value: 75, revenue: 1875, subcategory: 'Hamburguesas' },
          ],
        }}
        hourlyTrendData={[{ slot: 20, label: '10:00', total: 100 }]}
      />,
    );

    expect(screen.getByText('Desglose de productos')).toBeTruthy();
    expect(screen.getByText('Detalle de ventas por subcategoría')).toBeTruthy();
    expect(screen.getByText('BAICON')).toBeTruthy();
    expect(screen.getByText('ALITAS CRISPY')).toBeTruthy();

    // Al hacer clic en Carnes de Pollo, el bloque derecho filtra solo sus productos con unidades y Bs
    fireEvent.click(screen.getByRole('button', { name: /Carnes de Pollo/i }));

    await waitFor(() => {
      expect(screen.queryByText('BAICON')).toBeNull();
      expect(screen.getByText('ALITAS CRISPY')).toBeTruthy();
      expect(screen.getByText('ALITAS BARBACOA')).toBeTruthy();
      expect(screen.getByText('65 ud.')).toBeTruthy();
      expect(screen.getByText('101 ud.')).toBeTruthy();
    });

    // Botón Todos ✕ restaura la lista completa
    fireEvent.click(screen.getByText('Todos ✕'));
    await waitFor(() => {
      expect(screen.getByText('BAICON')).toBeTruthy();
    });
  });
});
