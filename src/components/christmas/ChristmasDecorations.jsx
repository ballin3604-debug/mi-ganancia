import { useChristmasMode } from '../../context/ThemeContext';
import santaHatSvg from '../../assets/christmas/02-chulo-navidad.svg';
import santaPeekSvg from '../../assets/christmas/03-santa-asomandose.svg';
import santaEmptyCartSvg from '../../assets/christmas/04-santa-carrito-vacio.svg';
import snowBorderSvg from '../../assets/christmas/05-borde-nieve.svg';
import snowflakeSvg from '../../assets/christmas/06-copo-nieve.svg';
import hollyBellSvg from '../../assets/christmas/07-acebo-campana.svg';

const LIGHT_BULBS = [
  { x: 46, y: 26, color: '#EF4444', highlight: '#FCA5A5', glow: 'xmas-glow-red', cls: 'bulb-1' },
  { x: 108, y: 36, color: '#F59E0B', highlight: '#FDE68A', glow: 'xmas-glow-gold', cls: 'bulb-2' },
  { x: 170, y: 36, color: '#10B981', highlight: '#A7F3D0', glow: 'xmas-glow-green', cls: 'bulb-3' },
  { x: 232, y: 26, color: '#3B82F6', highlight: '#BFDBFE', glow: 'xmas-glow-blue', cls: 'bulb-4' },
  { x: 346, y: 26, color: '#EF4444', highlight: '#FCA5A5', glow: 'xmas-glow-red', cls: 'bulb-1' },
  { x: 408, y: 36, color: '#F59E0B', highlight: '#FDE68A', glow: 'xmas-glow-gold', cls: 'bulb-2' },
  { x: 470, y: 36, color: '#10B981', highlight: '#A7F3D0', glow: 'xmas-glow-green', cls: 'bulb-3' },
  { x: 532, y: 26, color: '#3B82F6', highlight: '#BFDBFE', glow: 'xmas-glow-blue', cls: 'bulb-4' },
  { x: 646, y: 26, color: '#EF4444', highlight: '#FCA5A5', glow: 'xmas-glow-red', cls: 'bulb-1' },
  { x: 708, y: 36, color: '#F59E0B', highlight: '#FDE68A', glow: 'xmas-glow-gold', cls: 'bulb-2' },
  { x: 770, y: 36, color: '#10B981', highlight: '#A7F3D0', glow: 'xmas-glow-green', cls: 'bulb-3' },
  { x: 832, y: 26, color: '#3B82F6', highlight: '#BFDBFE', glow: 'xmas-glow-blue', cls: 'bulb-4' },
  { x: 946, y: 26, color: '#EF4444', highlight: '#FCA5A5', glow: 'xmas-glow-red', cls: 'bulb-1' },
  { x: 1008, y: 36, color: '#F59E0B', highlight: '#FDE68A', glow: 'xmas-glow-gold', cls: 'bulb-2' },
  { x: 1070, y: 36, color: '#10B981', highlight: '#A7F3D0', glow: 'xmas-glow-green', cls: 'bulb-3' },
  { x: 1132, y: 26, color: '#3B82F6', highlight: '#BFDBFE', glow: 'xmas-glow-blue', cls: 'bulb-4' },
];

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
      className={`xmas-lights-bar pointer-events-none select-none w-full ${className}`}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 1200 72"
        preserveAspectRatio="xMidYMin slice"
        fill="none"
        className="block h-full w-full"
      >
        <defs>
          <filter id="xmas-glow-red" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="4.5" result="blur" />
            <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <filter id="xmas-glow-gold" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="4.5" result="blur" />
            <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <filter id="xmas-glow-green" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="4.5" result="blur" />
            <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <filter id="xmas-glow-blue" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="4.5" result="blur" />
            <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>
        <path
          d="M0 8 Q150 48 300 10 Q450 48 600 10 Q750 48 900 10 Q1050 48 1200 8"
          stroke="#1B4332"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        {LIGHT_BULBS.map((bulb, idx) => (
          <g key={idx} className={`xmas-bulb ${bulb.cls}`}>
            <rect x={bulb.x - 4.5} y={bulb.y - 2} width="9" height="7" rx="2" fill="#1B4332" />
            <ellipse cx={bulb.x} cy={bulb.y + 14} rx="7.5" ry="12" fill={bulb.color} filter={`url(#${bulb.glow})`} />
            <ellipse cx={bulb.x - 2.2} cy={bulb.y + 10} rx="2.2" ry="4.5" fill={bulb.highlight} opacity="0.85" />
          </g>
        ))}
      </svg>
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
