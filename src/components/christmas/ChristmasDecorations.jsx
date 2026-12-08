import { useChristmasMode } from '../../context/ThemeContext';
import lightsPng from '../../assets/christmas/01-luces-navidenas.png';
import santaHatPng from '../../assets/christmas/02-chulo-navidad.png';
import santaPeekLeftPng from '../../assets/christmas/03-santa-asomandose.png';
import santaPeekRightPng from '../../assets/christmas/03b-santa-asomandose-derecha.png';
import santaEmptyCartPng from '../../assets/christmas/04-santa-carrito-vacio.png';
import snowBorderPng from '../../assets/christmas/05-borde-nieve.png';
import snowflakePng from '../../assets/christmas/06-copo-nieve.png';
import hollyBellPng from '../../assets/christmas/07-acebo-campana.png';

const LIGHT_TILE_COUNT = 6;

const SNOWFLAKES = [
  { left: '1%', size: 18, duration: '9.5s', delay: '-1.2s', opacity: 0.78, sway: '22px' },
  { left: '4%', size: 24, duration: '11.5s', delay: '-6.4s', opacity: 0.9, sway: '-26px' },
  { left: '7%', size: 15, duration: '8s', delay: '-3.1s', opacity: 0.72, sway: '18px' },
  { left: '10%', size: 22, duration: '12.5s', delay: '-8.7s', opacity: 0.86, sway: '-20px' },
  { left: '13%', size: 16, duration: '9s', delay: '-4.5s', opacity: 0.7, sway: '28px' },
  { left: '16%', size: 27, duration: '13.5s', delay: '-10.2s', opacity: 0.94, sway: '-24px' },
  { left: '19%', size: 14, duration: '7.5s', delay: '-2.3s', opacity: 0.68, sway: '20px' },
  { left: '22%', size: 21, duration: '10.8s', delay: '-7.1s', opacity: 0.85, sway: '30px' },
  { left: '25%', size: 26, duration: '12.8s', delay: '-5.6s', opacity: 0.92, sway: '-28px' },
  { left: '28%', size: 16, duration: '8.5s', delay: '-0.9s', opacity: 0.74, sway: '24px' },
  { left: '31%', size: 20, duration: '11s', delay: '-9.3s', opacity: 0.84, sway: '-18px' },
  { left: '34%', size: 28, duration: '14s', delay: '-4.2s', opacity: 0.95, sway: '26px' },
  { left: '37%', size: 15, duration: '7.8s', delay: '-6.8s', opacity: 0.66, sway: '-22px' },
  { left: '40%', size: 23, duration: '12s', delay: '-2.7s', opacity: 0.88, sway: '32px' },
  { left: '43%', size: 17, duration: '9.2s', delay: '-11.1s', opacity: 0.76, sway: '-25px' },
  { left: '46%', size: 25, duration: '13s', delay: '-3.8s', opacity: 0.91, sway: '20px' },
  { left: '49%', size: 14, duration: '7.2s', delay: '-5.1s', opacity: 0.65, sway: '-30px' },
  { left: '52%', size: 22, duration: '11.2s', delay: '-8.4s', opacity: 0.87, sway: '25px' },
  { left: '55%', size: 18, duration: '9.8s', delay: '-1.6s', opacity: 0.79, sway: '-19px' },
  { left: '58%', size: 27, duration: '13.6s', delay: '-7.5s', opacity: 0.93, sway: '28px' },
  { left: '61%', size: 16, duration: '8.3s', delay: '-10.5s', opacity: 0.73, sway: '-24px' },
  { left: '64%', size: 21, duration: '10.6s', delay: '-3.4s', opacity: 0.85, sway: '22px' },
  { left: '67%', size: 24, duration: '12.2s', delay: '-6.2s', opacity: 0.89, sway: '-27px' },
  { left: '70%', size: 15, duration: '7.6s', delay: '-9.8s', opacity: 0.7, sway: '19px' },
  { left: '73%', size: 26, duration: '13.2s', delay: '-2.1s', opacity: 0.92, sway: '-22px' },
  { left: '76%', size: 19, duration: '10.1s', delay: '-5.9s', opacity: 0.82, sway: '29px' },
  { left: '79%', size: 14, duration: '7.4s', delay: '-8.1s', opacity: 0.67, sway: '-21px' },
  { left: '82%', size: 23, duration: '11.8s', delay: '-4.7s', opacity: 0.88, sway: '24px' },
  { left: '85%', size: 28, duration: '13.8s', delay: '-11.6s', opacity: 0.95, sway: '-29px' },
  { left: '88%', size: 17, duration: '8.8s', delay: '-1.9s', opacity: 0.75, sway: '21px' },
  { left: '92%', size: 22, duration: '11.4s', delay: '-7.3s', opacity: 0.86, sway: '-25px' },
  { left: '96%', size: 19, duration: '9.6s', delay: '-3.6s', opacity: 0.8, sway: '-18px' },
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
      {Array.from({ length: LIGHT_TILE_COUNT }).map((_, index) => (
        <img
          key={index}
          src={lightsPng}
          alt=""
          draggable="false"
        />
      ))}
    </div>
  );
}

export function ChristmasSantaHat({ className = '', size = 'md' }) {
  const { christmasMode } = useChristmasMode();
  if (!christmasMode) return null;

  const sizeClass = size === 'sm'
    ? 'w-[26px] -top-2.5 -right-2'
    : size === 'lg'
      ? 'w-[38px] -top-4 -right-2.5'
      : 'w-[30px] -top-3 -right-2';

  return (
    <img
      src={santaHatPng}
      alt=""
      aria-hidden="true"
      draggable="false"
      className={`xmas-santa-hat pointer-events-none select-none ${sizeClass} ${className}`}
    />
  );
}

export function ChristmasSantaPeek({ className = '', side = 'right' }) {
  const { christmasMode } = useChristmasMode();
  if (!christmasMode) return null;

  const src = side === 'left' ? santaPeekLeftPng : santaPeekRightPng;

  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      draggable="false"
      className={`xmas-santa-card pointer-events-none select-none ${className}`}
    />
  );
}

export function ChristmasEmptyCartSanta({ className = '' }) {
  const { christmasMode } = useChristmasMode();
  if (!christmasMode) return null;

  return (
    <img
      src={santaEmptyCartPng}
      alt=""
      aria-hidden="true"
      draggable="false"
      className={`xmas-santa-cart pointer-events-none select-none ${className}`}
    />
  );
}

export function ChristmasSnowCap({ className = '', variant = 'card' }) {
  const { christmasMode } = useChristmasMode();
  if (!christmasMode) return null;

  const variantClass = variant === 'button' ? 'xmas-snow-cap--button' : '';

  return (
    <img
      src={snowBorderPng}
      alt=""
      aria-hidden="true"
      draggable="false"
      className={`xmas-snow-cap pointer-events-none select-none ${variantClass} ${className}`}
    />
  );
}

export function ChristmasHollyBell({ className = '', size = 34 }) {
  const { christmasMode } = useChristmasMode();
  if (!christmasMode) return null;

  return (
    <img
      src={hollyBellPng}
      alt=""
      aria-hidden="true"
      draggable="false"
      style={{ width: size }}
      className={`xmas-holly-accent pointer-events-none select-none ${className}`}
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
      className="xmas-snow-layer pointer-events-none select-none"
    >
      {SNOWFLAKES.map((flake, idx) => (
        <img
          key={idx}
          src={snowflakePng}
          alt=""
          draggable="false"
          className="xmas-snowflake"
          style={{
            left: flake.left,
            width: `${flake.size}px`,
            height: `${flake.size}px`,
            '--flake-duration': flake.duration,
            '--flake-delay': flake.delay,
            '--flake-opacity': flake.opacity,
            '--flake-sway': flake.sway,
          }}
        />
      ))}
    </div>
  );
}

export const CHRISTMAS_ASSETS = {
  lightsPng,
  santaHatPng,
  santaPeekLeftPng,
  santaPeekRightPng,
  santaEmptyCartPng,
  snowBorderPng,
  snowflakePng,
  hollyBellPng,
  hollyBellSvg: hollyBellPng,
};
