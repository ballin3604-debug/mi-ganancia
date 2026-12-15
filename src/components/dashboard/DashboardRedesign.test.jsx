import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { DashboardHeader } from './DashboardHeader';
import { MagicMetricCards } from './MagicMetricCards';
import OrderChangesCard from '../OrderChangesCard';
import { DashboardCharts } from './DashboardCharts';

const exportMock = vi.fn();

vi.mock('../../hooks/useSyncStatus', () => ({
  useSyncStatus: () => ({ online: true, pendingCount: 0, errorCount: 0 }),
}));

vi.mock('../../services/excelReports', () => ({
  exportRestaurantExcelReport: (...args) => exportMock(...args),
}));

describe('Rediseño del Inicio', () => {
  beforeEach(() => {
    exportMock.mockReset();
    exportMock.mockResolvedValue(undefined);
  });

  it('renderiza la cabecera con logo real, sincronización, menú Excel, Cobrar QR y + Nueva venta', async () => {
    const onShowQr = vi.fn();
    const onNavigate = vi.fn();

    render(
      <DashboardHeader
        today="martes, 1 de diciembre"
        businessName="FOO BAR"
        businessId="biz-1"
        settings={{ logoData: 'https://cdn.example.com/foobar-logo.png' }}
        onShowQr={onShowQr}
        onNavigate={onNavigate}
        branches={[{ id: 'b1', name: 'Central' }]}
        homeBranch="all"
      />
    );

    const logo = screen.getByAltText('Logo de FOO BAR');
    expect(logo).toBeInTheDocument();
    expect(logo).toHaveAttribute('src', 'https://cdn.example.com/foobar-logo.png');
    expect(screen.queryByText('FO')).not.toBeInTheDocument();

    expect(screen.getByText('FOO BAR')).toBeInTheDocument();
    expect(screen.getByText('Sincronizado')).toBeInTheDocument();
    expect(screen.getByText('Martes, 1 de diciembre · Así va tu negocio hoy')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Cobrar QR/i }));
    expect(onShowQr).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Nueva venta/i }));
    expect(onNavigate).toHaveBeenCalledWith('/ventas?tab=venta');

    fireEvent.click(screen.getByRole('button', { name: /Exportar Excel/i }));
    expect(screen.getByRole('dialog', { name: /Exportar reportes en Excel/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Últimos 7 días/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Ventas$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Descargar Ventas/i }));

    await waitFor(() => {
      expect(exportMock).toHaveBeenCalledWith({
        businessId: 'biz-1',
        businessName: 'FOO BAR',
        branchId: null,
        branchName: 'Todas las sucursales',
        range: 'week',
        book: 'sales',
      });
    });
  });

  it('muestra error inline en el menú Excel si falla la exportación', async () => {
    exportMock.mockRejectedValueOnce(new Error('fallo'));
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <DashboardHeader
        today="martes, 1 de diciembre"
        businessName="FOO BAR"
        businessId="biz-1"
        onShowQr={() => {}}
        onNavigate={() => {}}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Exportar Excel/i }));
    fireEvent.click(screen.getByRole('button', { name: /Descargar Libro completo/i }));

    await waitFor(() => {
      expect(screen.getByText(/No se pudo generar el Excel/i)).toBeInTheDocument();
    });

    consoleSpy.mockRestore();
  });

  it('renderiza las 4 métricas principales y permite navegar', () => {
    const onNavigate = vi.fn();

    render(
      <MagicMetricCards
        totalHoy={333}
        paidSalesCount={5}
        totalCash={329}
        totalQr={4}
        comprasTotal={0}
        comprasCount={0}
        egresosTotal={0}
        gananciaNeta={333}
        margen={100}
        showCompras
        showEgresos
        onNavigate={onNavigate}
      />
    );

    expect(screen.getByText('Ventas de hoy')).toBeInTheDocument();
    expect(screen.getAllByText('Bs 333.00')).toHaveLength(2);
    expect(screen.getByText('5 ventas')).toBeInTheDocument();
    expect(screen.getByText('Margen 100.0%')).toBeInTheDocument();
    expect(screen.getByText('· Ventas - costo - gastos')).toBeInTheDocument();
    expect(screen.getByText('Compras de hoy')).toBeInTheDocument();
    expect(screen.getByText('Egresos de hoy')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Egresos de hoy').closest('[role="button"]'));
    expect(onNavigate).toHaveBeenCalledWith('/egresos');

    fireEvent.click(screen.getByText('Compras de hoy').closest('[role="button"]'));
    expect(onNavigate).toHaveBeenCalledWith('/compras?tab=historial');
  });

  it('renderiza la barra de Pedidos de hoy sin punto decorativo y dispara los filtros', () => {
    const onFilter = vi.fn();
    const onOpen = vi.fn();

    render(
      <OrderChangesCard
        orders={[
          { id: '1', status: 'paid' },
          { id: '2', status: 'paid', editCount: 1 },
          { id: '3', status: 'cancelled' },
        ]}
        changes={[{ saleId: '2', changeType: 'edited' }]}
        onFilter={onFilter}
        onOpen={onOpen}
      />
    );

    expect(screen.getByText('Pedidos de hoy')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /regulares/i }));
    expect(onFilter).toHaveBeenCalledWith('regular');

    fireEvent.click(screen.getByRole('button', { name: /editados/i }));
    expect(onFilter).toHaveBeenCalledWith('edited');

    fireEvent.click(screen.getByRole('button', { name: /cancelados/i }));
    expect(onFilter).toHaveBeenCalledWith('cancelled');

    fireEvent.click(screen.getByRole('button', { name: /totales/i }));
    expect(onFilter).toHaveBeenCalledWith('all');

    fireEvent.click(screen.getByRole('button', { name: /Ver registro de cambios/i }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('integra el desglose de productos sin duplicar unidades y muestra el resumen de pico', () => {
    const slots = Array.from({ length: 48 }, (_, i) => ({
      slot: i,
      label: `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 === 0 ? '00' : '30'}`,
      total: i === 23 ? 77 : i === 24 ? 256 : 0,
    }));

    render(
      <DashboardCharts
        categorySalesChartData={[
          { label: 'Platos', value: 317, color: '#0F9675' },
          { label: 'Bebidas', value: 18, color: '#1E523C' },
        ]}
        allSoldProducts={[
          { label: 'COCA COLA MINI', value: 4, revenue: 16 },
          { label: 'AMERICANA', value: 3, revenue: 120 },
        ]}
        hourlyTrendData={slots}
      />
    );

    expect(screen.getByText('Desglose de productos')).toBeInTheDocument();
    expect(screen.queryByText('Top 5')).not.toBeInTheDocument();
    expect(screen.getByText('COCA COLA MINI')).toBeInTheDocument();
    expect(screen.getByText('4 ud.')).toBeInTheDocument();
    expect(screen.getByText('Bs 16.00')).toBeInTheDocument();
    expect(screen.queryByText(/4 ud\.\s*·/)).not.toBeInTheDocument();

    expect(screen.getAllByText('Ventas por subcategoría')).toHaveLength(2);
    expect(screen.getByText('Bs 335')).toBeInTheDocument();
    expect(screen.queryByText('100% Total')).not.toBeInTheDocument();
    expect(screen.getByText('Platos')).toBeInTheDocument();
    expect(screen.getByText('Bebidas')).toBeInTheDocument();
    expect(screen.getByText('94.6%')).toBeInTheDocument();

    expect(screen.getByText('Tendencia de ingresos por media hora')).toBeInTheDocument();
    expect(screen.getAllByText('Bs 256')).toHaveLength(2);
    expect(screen.queryByText('Bs 77')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '12:00' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '11:30' })).not.toBeInTheDocument();
    expect(screen.getByText(/Pico del día:/)).toBeInTheDocument();
    expect(screen.getByText('12:00')).toBeInTheDocument();
    expect(screen.getByText('08:30–14:30')).toBeInTheDocument();
  });

  it('adapta cabecera, tarjetas y gráficos cuando se consulta un día anterior en el calendario', () => {
    const onDateChange = vi.fn();
    const onNavigate = vi.fn();

    render(
      <>
        <DashboardHeader
          today="martes, 25 de noviembre"
          businessName="FOO BAR"
          businessId="biz-1"
          selectedDate="2026-11-25"
          maxDate="2026-12-01"
          isToday={false}
          onDateChange={onDateChange}
          onShowQr={() => {}}
          onNavigate={onNavigate}
        />
        <MagicMetricCards
          totalHoy={150}
          paidSalesCount={2}
          totalCash={100}
          totalQr={50}
          comprasTotal={40}
          comprasCount={1}
          egresosTotal={20}
          gananciaNeta={90}
          margen={60}
          showCompras
          showEgresos
          isToday={false}
          selectedDate="2026-11-25"
          onNavigate={onNavigate}
        />
        <DashboardCharts categorySalesChartData={[]} hourlyTrendData={[]} isToday={false} />
      </>
    );

    expect(screen.getByText('Martes, 25 de noviembre · Resumen del día elegido')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Abrir calendario/i })).toBeInTheDocument();
    expect(screen.getByText('Ventas del día')).toBeInTheDocument();
    expect(screen.getByText('Ganancia del día')).toBeInTheDocument();
    expect(screen.getByText('Compras del día')).toBeInTheDocument();
    expect(screen.getByText('Egresos del día')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Ventas del día').closest('[role="button"]'));
    expect(onNavigate).toHaveBeenCalledWith(expect.stringContaining('start=2026-11-25&end=2026-11-25'));

    expect(screen.getByText('No hay productos vendidos en esta fecha.')).toBeInTheDocument();
    expect(screen.getByText('Sin datos de subcategorías en esta fecha.')).toBeInTheDocument();
    expect(screen.getByText('No hay ventas en esta fecha para mostrar la curva.')).toBeInTheDocument();
  });

  it('muestra las subcategorías con sus porcentajes y filtra los productos al elegir una', async () => {
    render(
      <DashboardCharts
        categorySalesChartData={[
          {
            label: 'Platos',
            value: 900,
            color: '#0F9675',
            subcategories: [
              { label: 'Hamburguesas', value: 600, category: 'Platos', color: '#0F9675' },
              { label: 'Alitas', value: 300, category: 'Platos', color: '#1E523C' },
            ],
          },
          {
            label: 'Bebidas',
            value: 100,
            color: '#F59E0B',
            subcategories: [],
          },
        ]}
        allSoldProducts={[
          { label: 'Hamburguesa clásica', value: 2, revenue: 600 },
          { label: 'Alitas BBQ', value: 1, revenue: 300 },
          { label: 'Coca Cola', value: 1, revenue: 100 },
        ]}
        productsBySubcategory={{
          'Platos::Hamburguesas': [
            { label: 'Hamburguesa clásica', value: 2, revenue: 600 },
          ],
          'Platos::Alitas': [
            { label: 'Alitas BBQ', value: 1, revenue: 300 },
          ],
        }}
        hourlyTrendData={[]}
      />
    );

    expect(screen.getAllByText('Ventas por subcategoría')).toHaveLength(2);
    expect(screen.getByText('Bs 1,000')).toBeInTheDocument();
    expect(screen.getByText('Hamburguesas')).toBeInTheDocument();
    expect(screen.getByText('60.0%')).toBeInTheDocument();
    expect(screen.getAllByText('Bs 600.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Alitas')).toBeInTheDocument();
    expect(screen.getByText('30.0%')).toBeInTheDocument();
    expect(screen.getAllByText('Bs 300.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Bebidas')).toBeInTheDocument();
    expect(screen.getByText('Coca Cola')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Hamburguesas/i }));
    expect(screen.getByText('Hamburguesa clásica')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Alitas BBQ')).not.toBeInTheDocument());
    expect(screen.queryByText('Coca Cola')).not.toBeInTheDocument();
  });
});
