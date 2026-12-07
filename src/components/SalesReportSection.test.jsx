import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import SalesReportSection from './SalesReportSection';
import DataTable from './DataTable';

function buildProps(overrides = {}) {
  return {
    isCancelledOrderReport: false,
    reportView: 'ticket',
    onReportViewChange: vi.fn(),
    canExport: true,
    onExport: vi.fn(),
    exportDisabled: false,
    search: '',
    onSearchChange: vi.fn(),
    branches: [],
    branch: 'all',
    onBranchChange: vi.fn(),
    payment: 'Todos',
    onPaymentChange: vi.fn(),
    category: 'Todas',
    onCategoryChange: vi.fn(),
    categories: ['Bebidas', 'Comida'],
    isRestaurantMode: true,
    orderFilter: 'all',
    onOrderFilterChange: vi.fn(),
    isOwner: true,
    cashier: 'Todos',
    onCashierChange: vi.fn(),
    sellers: ['Ana', 'Luis'],
    startDate: '2026-11-23',
    endDate: '2026-11-29',
    onStartDateChange: vi.fn(),
    onEndDateChange: vi.fn(),
    canSeeCosts: true,
    netSales: 'Bs 0.00',
    netSalesHint: '0 tickets',
    unitsSold: 0,
    averageTicket: 'Bs 0.00',
    profit: 'Bs 0.00',
    table: (
      <DataTable
        variant="clean"
        columns={[
          { key: 'fecha', label: 'Fecha', sortable: true },
          { key: 'total', label: 'Total venta', align: 'right', sortable: true },
        ]}
        rows={[]}
        getRowKey={(row) => row.id}
        emptyMessage="No se encontraron ventas en el rango seleccionado."
      />
    ),
    ...overrides,
  };
}

describe('SalesReportSection', () => {
  it('muestra encabezado, filtros unificados, 4 métricas y tabla limpia sin barra de columnas', () => {
    render(<SalesReportSection {...buildProps()} />);

    expect(screen.getByText('Reporte de Ventas')).toBeInTheDocument();
    expect(screen.getByText('Historial detallado de ventas por producto o ticket.')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Por producto' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tab', { name: 'Por ticket' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: /Exportar PDF/i })).toBeInTheDocument();

    expect(screen.getByPlaceholderText('Buscar...')).toBeInTheDocument();
    expect(screen.getByLabelText('Filtrar reporte por método de pago')).toBeInTheDocument();
    expect(screen.getByLabelText('Filtrar reporte por categoría')).toBeInTheDocument();
    expect(screen.getByLabelText('Filtrar reporte por tipo de pedido')).toBeInTheDocument();
    expect(screen.getByLabelText('Filtrar reporte por cajero')).toBeInTheDocument();
    expect(screen.getByText('23/11/2026 — 29/11/2026')).toBeInTheDocument();

    expect(screen.getByText('Ventas netas')).toBeInTheDocument();
    expect(screen.getByText('Unidades vendidas')).toBeInTheDocument();
    expect(screen.getByText('Ticket promedio')).toBeInTheDocument();
    expect(screen.getByText('Ganancia')).toBeInTheDocument();

    expect(screen.queryByText('Columnas')).not.toBeInTheDocument();
    expect(screen.getByText('No se encontraron ventas en el rango seleccionado.')).toBeInTheDocument();
  });

  it('cambia vista, aplica filtros y abre el selector de rango de fechas', () => {
    const props = buildProps();
    render(<SalesReportSection {...props} />);

    fireEvent.click(screen.getByRole('tab', { name: 'Por producto' }));
    expect(props.onReportViewChange).toHaveBeenCalledWith('producto');

    fireEvent.change(screen.getByPlaceholderText('Buscar...'), { target: { value: 'salteña' } });
    expect(props.onSearchChange).toHaveBeenCalledWith('salteña');

    fireEvent.change(screen.getByLabelText('Filtrar reporte por método de pago'), { target: { value: 'qr' } });
    expect(props.onPaymentChange).toHaveBeenCalledWith('qr');

    fireEvent.click(screen.getByRole('button', { name: 'Seleccionar rango de fechas' }));
    const fromInput = screen.getByLabelText('Fecha desde');
    fireEvent.change(fromInput, { target: { value: '2026-11-01' } });
    expect(props.onStartDateChange).toHaveBeenCalledWith('2026-11-01');
  });

  it('muestra el filtro de Consumo cuando está en modo restaurante', () => {
    const onServiceFilterChange = vi.fn();
    render(
      <SalesReportSection
        {...buildProps({
          isRestaurantMode: true,
          serviceFilter: 'Todos',
          onServiceFilterChange,
        })}
      />
    );

    const select = screen.getByLabelText('Filtrar reporte por consumo');
    fireEvent.change(select, { target: { value: 'para_llevar' } });
    expect(onServiceFilterChange).toHaveBeenCalledWith('para_llevar');
  });

  it('muestra la pestaña Registro de Cambios en modo restaurante con filtros limpios y métricas de cambios', () => {
    const onReportViewChange = vi.fn();
    render(
      <SalesReportSection
        {...buildProps({
          isRestaurantMode: true,
          reportView: 'cambios',
          onReportViewChange,
          changesCount: 3,
          changesMetrics: {
            edited: 2,
            cancelled: 1,
            totalChanges: 3,
            netImpact: 'Bs -45.00',
          },
        })}
      />
    );

    expect(screen.getByRole('heading', { name: 'Registro de Cambios' })).toBeInTheDocument();
    const tab = screen.getByRole('tab', { name: /Registro de Cambios/i });
    expect(tab).toHaveAttribute('aria-selected', 'true');
    expect(tab).toHaveTextContent('3');

    expect(screen.queryByLabelText('Filtrar reporte por método de pago')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Filtrar reporte por categoría')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Filtrar reporte por tipo de pedido')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Filtrar reporte por cajero')).toBeInTheDocument();

    expect(screen.getByText('Pedidos editados')).toBeInTheDocument();
    expect(screen.getByText('Pedidos cancelados')).toBeInTheDocument();
    expect(screen.getByText('Movimientos')).toBeInTheDocument();
    expect(screen.getByText('Impacto neto')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Por ticket' }));
    expect(onReportViewChange).toHaveBeenCalledWith('ticket');
  });
});
