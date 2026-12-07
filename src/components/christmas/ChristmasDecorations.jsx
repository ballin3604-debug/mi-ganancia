import { useChristmasMode } from '../../context/ThemeContext';
import santaHatSvg from '../../assets/christmas/02-chulo-navidad.svg';
import santaPeekSvg from '../../assets/christmas/03-santa-asomandose.svg';
import santaEmptyCartSvg from '../../assets/christmas/04-santa-carrito-vacio.svg';
import snowBorderSvg from '../../assets/christmas/05-borde-nieve.svg';
import snowflakeSvg from '../../assets/christmas/06-copo-nieve.svg';
import hollyBellSvg from '../../assets/christmas/07-acebo-campana.svg';

const LIGHT_TONES = [
  { color: '#ff3b3b', glow: 'rgba(255, 59, 59, 0.55)', delay: '0s' },
  { color: '#ffc83d', glow: 'rgba(255, 200, 61, 0.55)', delay: '0.5s' },
  { color: '#22e58b', glow: 'rgba(34, 229, 139, 0.55)', delay: '1s' },
  { color: '#38bdf8', glow: 'rgba(56, 189, 248, 0.55)', delay: '1.5s' },
];

const BULB_COUNT = 28;

const LIGHT_BULBS = Array.from(
  { length: BULB_COUNT },
  (_, index) => LIGHT_TONES[index % LIGHT_TONES.length]
);

const SNOWFLAKES = [
  { left: '4%', size: 12, duration: '15s', delay: '-2s', opacity: 0.36 },
  { left: '11%', size: 17, duration: '19s', delay: '-8s', opacity: 0.48 },
  { left: '18%', size: 11, duration: '13s', delay: '-4s', opacity: 0.34 },
  { left: '25%', size: 15, duration: '21s', delay: '-12s', opacity: 0.44 },
  { left: '33%', size: 19, duration: '17s', delay: '-6s', opacity: 0.5 },
  { left: '41%', size: 12, duration: '14s', delay: '-1s', opacity: 0.36 },
  { left: '49%', size: 16, duration: '20s', delay: '-9s', opacity: 0.42 },
  { left: '57%', size: 11, duration: '16s', delay: '-14s', opacity: 0.35 },
  { left: '64%', size: 18, duration: '22s', delay: '-5s', opacity: 0.48 },
  { left: '72%', size: 13, duration: '15s', delay: '-11s', opacity: 0.38 },
  { left: '79%', size: 16, duration: '18s', delay: '-3s', opacity: 0.44 },
  { left: '86%', size: 11, duration: '13s', delay: '-7s', opacity: 0.35 },
  { left: '92%', size: 19, duration: '20s', delay: '-15s', opacity: 0.46 },
  { left: '97%', size: 12, duration: '16s', delay: '-10s', opacity: 0.36 },
  { left: '53%', size: 14, duration: '23s', delay: '-18s', opacity: 0.4 },
];

export function ChristmasLightsBar({ className = '' }) {
  const { christmasMode } = useChristmasMode();
  if (!christmasMode) return null;

  return (
    <div
      aria-hidden="true"
      data-testid="xmas-lights-bar"
      className={`xmas-lights-bar pointer-events-none select-none ${className}`}
    >
      {LIGHT_BULBS.map((tone, index) => (
        <span
          key={index}
          className="xmas-bulb"
          style={{
            '--xmas-bulb-color': tone.color,
            '--xmas-bulb-glow': tone.glow,
            '--xmas-bulb-delay': tone.delay,
          }}
        />
      ))}
    </div>
  );
}

export function ChristmasSantaHat({ className = '', size = 'md' }) {
  const { christmasMode } = useChristmasMode();
  if (!christmasMode) return null;

  const sizeClass = size === 'sm'
    ? 'w-6 -top-2.5 -right-1.5'
    : size === 'lg'
      ? 'w-9 -top-3.5 -right-2'
      : 'w-7 -top-3 -right-1.5';

  return (
    <img
      src={santaHatSvg}
      alt=""
      aria-hidden="true"
      draggable="false"
      className={`xmas-santa-hat pointer-events-none select-none absolute z-20 drop-shadow-sm ${sizeClass} ${className}`}
    />
  );
}

export function ChristmasSantaPeek({ className = '' }) {
  const { christmasMode } = useChristmasMode();
  if (!christmasMode) return null;

  return (
    <img
      src={santaPeekSvg}
      alt=""
      aria-hidden="true"
      draggable="false"
      className={`xmas-santa-card pointer-events-none select-none absolute -top-7 -right-3 z-20 w-[76px] sm:w-[86px] drop-shadow-md ${className}`}
    />
  );
}

export function ChristmasEmptyCartSanta({ className = '' }) {
  const { christmasMode } = useChristmasMode();
  if (!christmasMode) return null;

  return (
    <img
      src={santaEmptyCartSvg}
      alt=""
      aria-hidden="true"
      draggable="false"
      className={`xmas-empty-santa pointer-events-none select-none mx-auto mb-2 h-28 w-28 drop-shadow-sm ${className}`}
    />
  );
}

export function ChristmasSnowCap({ className = '', variant = 'card' }) {
  const { christmasMode } = useChristmasMode();
  if (!christmasMode) return null;

  const variantClass = variant === 'button'
    ? 'h-3 -top-1.5 left-1 right-1 opacity-95'
    : 'h-4 -top-2 left-2 right-2 opacity-90';

  return (
    <img
      src={snowBorderSvg}
      alt=""
      aria-hidden="true"
      draggable="false"
      className={`xmas-snow-cap pointer-events-none select-none absolute z-20 w-auto object-fill ${variantClass} ${className}`}
    />
  );
}

export function ChristmasHollyBell({ className = '', size = 28 }) {
  const { christmasMode } = useChristmasMode();
  if (!christmasMode) return null;

  return (
    <img
      src={hollyBellSvg}
      alt=""
      aria-hidden="true"
      draggable="false"
      style={{ width: size, height: size }}
      className={`xmas-holly pointer-events-none select-none drop-shadow-xs ${className}`}
    />
  );
}

export function ChristmasSnowfall() {
  const { christmasMode } = useChristmasMode();
  if (!christmasMode) return null;

  return (
    <div
      aria-hidden="true"
      data-testid="xmas-snowfall"
      className="pointer-events-none fixed inset-0 z-30 overflow-hidden select-none"
    >
      {SNOWFLAKES.map((flake, idx) => (
        <img
          key={idx}
          src={snowflakeSvg}
          alt=""
          draggable="false"
          className="xmas-snowflake"
          style={{
            left: flake.left,
            width: `${flake.size}px`,
            height: `${flake.size}px`,
            animationDuration: flake.duration,
            animationDelay: flake.delay,
            '--xmas-flake-opacity': flake.opacity,
          }}
        />
      ))}
    </div>
  );
}

export const CHRISTMAS_ASSETS = {
  santaHatSvg,
  santaPeekSvg,
  santaEmptyCartSvg,
  snowBorderSvg,
  snowflakeSvg,
  hollyBellSvg,
};
