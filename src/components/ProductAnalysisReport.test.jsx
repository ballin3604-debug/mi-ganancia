import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import ProductAnalysisReport from './reports/ProductAnalysisReport';

function localDate(day) {
  return new Date(2026, 11, day, 15, 30, 0);
}

const sales = [
  { id: 's1', total: 64, paymentMethod: 'cash', createdAt: { toDate: () => localDate(1) } },
  { id: 's2', total: 30, paymentMethod: 'mixto', montoEfectivo: 10, montoQR: 20, createdAt: { toDate: () => localDate(2) } },
];

const saleItems = [
  { saleId: 's1', productId: 'p1', productName: 'BLACK', category: 'Energizantes', quantity: 3, price: 8, subtotal: 24, supplierPrice: 5 },
  { saleId: 's2', productId: 'p1', productName: 'BLACK', category: 'Energizantes', quantity: 3, price: 8, subtotal: 24, supplierPrice: 5 },
  { saleId: 's1', productId: 'p2', productName: 'PACEÑA GORDITA', category: 'Galletas', quantity: 4, price: 10, subtotal: 40, supplierPrice: 7 },
];

const products = [
  { id: 'p1', name: 'BLACK', category: 'Energizantes', price: 8, supplierPrice: 5, stock: 14 },
  { id: 'p2', name: 'PACEÑA GORDITA', category: 'Galletas', price: 10, supplierPrice: 7, stock: 20 },
];

function renderReport(props = {}) {
  return render(
    <ProductAnalysisReport
      sales={sales}
      saleItems={saleItems}
      products={products}
      startDate="2026-12-01"
      endDate="2026-12-31"
      onStartDateChange={vi.fn()}
      onEndDateChange={vi.fn()}
      saleNumberById={{ s1: 68, s2: 72 }}
      businessName="MI NEGOCIO"
      {...props}
    />
  );
}

describe('ProductAnalysisReport', () => {
  it('muestra el producto más vendido con sus precios y el rango del periodo', () => {
    renderReport();

    expect(screen.getByRole('heading', { name: 'Análisis de Productos' })).toBeInTheDocument();
    expect(screen.getAllByText('BLACK').length).toBeGreaterThan(0);
    expect(screen.getByText('Energizantes')).toBeInTheDocument();
    expect(screen.getByText(/P\. Compra: Bs 5\.00/)).toBeInTheDocument();
    expect(screen.getByText(/P\. Venta: Bs 8\.00/)).toBeInTheDocument();
    expect(screen.getByText('01/12/2026 — 31/12/2026')).toBeInTheDocument();
  });

  it('resume unidades, ingresos, ganancia, margen y stock del producto elegido', () => {
    renderReport();

    const breakdown = screen.getByText('Desglose').closest('div');
    expect(within(breakdown).getByText('6 und.')).toBeInTheDocument();
    expect(within(breakdown).getByText('Bs 48.00')).toBeInTheDocument();
    expect(within(breakdown).getByText('Bs 18.00')).toBeInTheDocument();
    expect(within(breakdown).getByText('37.5%')).toBeInTheDocument();
    expect(within(breakdown).getByText('14 und.')).toBeInTheDocument();
    expect(within(breakdown).getByText('Efectivo Bs 32')).toBeInTheDocument();
    expect(within(breakdown).getByText('QR Bs 16')).toBeInTheDocument();
  });

  it('lista los productos del periodo ordenados por unidades', () => {
    renderReport();

    const table = screen.getByRole('table', { name: 'Productos del periodo' });
    const rows = within(table).getAllByRole('row').slice(1);

    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText('BLACK')).toBeInTheDocument();
    expect(within(rows[1]).getByText('PACEÑA GORDITA')).toBeInTheDocument();
    expect(within(rows[0]).getByText('6 und.')).toBeInTheDocument();
    expect(within(rows[0]).getByText('01/12 y 02/12')).toBeInTheDocument();
  });

  it('abre el historial de ventas con fecha, monto, número de venta y forma de pago', () => {
    renderReport();

    fireEvent.click(screen.getByRole('button', { name: 'Ver fechas de venta' }));

    const drawer = screen.getByRole('dialog', { name: 'Historial de salidas' });
    expect(within(drawer).getByText('BLACK')).toBeInTheDocument();
    expect(within(drawer).getByText(/— #0072/)).toBeInTheDocument();
    expect(within(drawer).getByText(/— #0068/)).toBeInTheDocument();
    expect(within(drawer).getAllByText(/3 und\. · Bs 24\.00/)).toHaveLength(2);
    expect(within(drawer).getByText('(Mixto)')).toBeInTheDocument();
    expect(within(drawer).getByText('Mostrando 2 ventas en el periodo seleccionado')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar historial' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('cambia el producto analizado al tocar otra fila', () => {
    renderReport();

    const table = screen.getByRole('table', { name: 'Productos del periodo' });
    fireEvent.click(within(table).getByText('PACEÑA GORDITA'));

    expect(screen.getByText(/P\. Compra: Bs 7\.00/)).toBeInTheDocument();
    expect(screen.getByText(/P\. Venta: Bs 10\.00/)).toBeInTheDocument();
  });

  it('muestra un estado vacío cuando no hay ventas en el periodo', () => {
    renderReport({ startDate: '2027-01-01', endDate: '2027-01-31' });

    expect(screen.getByText('Sin ventas en el periodo')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
