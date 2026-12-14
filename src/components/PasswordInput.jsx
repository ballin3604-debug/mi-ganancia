import { useState } from 'react';
import { AppIcon } from './icons';

export default function PasswordInput({
  visible,
  onVisibleChange,
  className = '',
  buttonClassName = '',
  iconSize = 18,
  iconColor,
  wrapperClassName = '',
  ...inputProps
}) {
  const [internalVisible, setInternalVisible] = useState(false);
  const isControlled = typeof visible === 'boolean';
  const shown = isControlled ? visible : internalVisible;

  function toggleVisible() {
    const next = !shown;
    if (isControlled) {
      onVisibleChange?.(next);
    } else {
      setInternalVisible(next);
      onVisibleChange?.(next);
    }
  }

  return (
    <div className={`relative ${wrapperClassName}`}>
      <input
        {...inputProps}
        type={shown ? 'text' : 'password'}
        className={`${className} pr-11`}
      />
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={toggleVisible}
        aria-label={shown ? 'Ocultar contraseña' : 'Mostrar contraseña'}
        aria-pressed={shown}
        title={shown ? 'Ocultar contraseña' : 'Mostrar contraseña'}
        className={
          buttonClassName
          || 'absolute right-2 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg border-0 bg-transparent text-[var(--mg-text-muted)] transition hover:bg-[var(--mg-bg-elevated)] hover:text-[var(--mg-text-primary)]'
        }
      >
        <AppIcon name={shown ? 'ocultar' : 'ver'} size={iconSize} color={iconColor} />
      </button>
    </div>
  );
}
