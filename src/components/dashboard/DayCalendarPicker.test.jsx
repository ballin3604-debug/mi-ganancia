import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { DayCalendarPicker } from './DayCalendarPicker';

describe('DayCalendarPicker', () => {
  it('permite elegir un día pasado en el calendario y bloquea días futuros', () => {
    const onChange = vi.fn();

    render(
      <DayCalendarPicker
        value="2026-12-01"
        maxDate="2026-12-01"
        onChange={onChange}
      />
    );

    expect(screen.getByText(/Hoy · 1 dic/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Día siguiente/i })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Día anterior/i }));
    expect(onChange).toHaveBeenCalledWith('2026-11-30');

    fireEvent.click(screen.getByRole('button', { name: /Abrir calendario/i }));
    expect(screen.getByRole('dialog', { name: /Calendario de resumen/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^2 de diciembre de 2026$/i })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Mes anterior/i }));
    fireEvent.click(screen.getByRole('button', { name: /^25 de noviembre de 2026$/i }));
    expect(onChange).toHaveBeenCalledWith('2026-11-25');
    expect(screen.queryByRole('dialog', { name: /Calendario de resumen/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Abrir calendario/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Ayer$/i }));
    expect(onChange).toHaveBeenCalledWith('2026-11-30');
  });
});
