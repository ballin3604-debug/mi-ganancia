import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { ThemeProvider, useChristmasMode } from '../../context/ThemeContext';
import { CHRISTMAS_STORAGE_KEY } from '../../config/christmasMode';
import { scopedStorageKey } from '../../utils/businessScopedStorage';
import {
  ChristmasEmptyCartSanta,
  ChristmasHollyBell,
  ChristmasLightsBar,
  ChristmasSantaHat,
  ChristmasSantaPeek,
  ChristmasSnowCap,
  ChristmasSnowfall,
} from './ChristmasDecorations';

function ChristmasHarness() {
  const { christmasMode, setChristmasMode } = useChristmasMode();
  return (
    <div>
      <button
        type="button"
        role="switch"
        aria-checked={christmasMode}
        aria-label="Modo Navideño"
        onClick={() => setChristmasMode(!christmasMode)}
      >
        Toggle
      </button>
      <ChristmasLightsBar />
      <ChristmasSnowfall />
      <ChristmasSantaHat />
      <ChristmasSantaPeek />
      <ChristmasEmptyCartSanta />
      <ChristmasSnowCap />
      <ChristmasHollyBell />
    </div>
  );
}

describe('Modo Navideño', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 15, 12, 0, 0));
    window.localStorage.clear();
    document.documentElement.classList.remove('modo-navidad');
    document.body.classList.remove('modo-navidad');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('se activa por defecto, aplica la clase .modo-navidad y permite apagarlo persistiendo en localStorage', () => {
    render(
      <ThemeProvider>
        <ChristmasHarness />
      </ThemeProvider>
    );

    const toggle = screen.getByRole('switch', { name: 'Modo Navideño' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(document.documentElement.classList.contains('modo-navidad')).toBe(true);
    const lightsBar = screen.getByTestId('xmas-lights-bar');
    expect(lightsBar).toBeInTheDocument();
    expect(lightsBar.querySelectorAll('img')).toHaveLength(6);
    const snowfall = screen.getByTestId('xmas-snowfall');
    expect(snowfall).toBeInTheDocument();
    expect(snowfall).toHaveClass('xmas-snow-layer');
    const flakes = snowfall.querySelectorAll('img.xmas-snowflake');
    expect(flakes.length).toBeGreaterThanOrEqual(28);
    expect(flakes.length).toBeLessThanOrEqual(35);

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(window.localStorage.getItem(CHRISTMAS_STORAGE_KEY + ':__nobusiness__')).toBe('0');
    expect(document.documentElement.classList.contains('modo-navidad')).toBe(false);
    expect(screen.queryByTestId('xmas-lights-bar')).not.toBeInTheDocument();
    expect(screen.queryByTestId('xmas-snowfall')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(window.localStorage.getItem(CHRISTMAS_STORAGE_KEY + ':__nobusiness__')).toBe('1');
    expect(screen.getByTestId('xmas-lights-bar')).toBeInTheDocument();
  });
});
