import { useEffect, useState } from 'react';
import { AppIcon } from './icons';
import { describeShiftStatus, formatShiftDays, formatShiftRange, getShiftStatus } from '../utils/shifts';

export default function MobileCashierBlockedScreen({
  reason,
  businessName,
  memberShift,
  onRefresh,
  refreshing = false,
  onSignOut,
}) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const shiftStatus = memberShift ? getShiftStatus(memberShift, now) : null;
  const isDisabled = reason === 'disabled';
  const isNoShift = reason === 'no_shift';

  const title = isDisabled
    ? 'Acceso móvil pausado'
    : isNoShift
      ? 'Sin turno asignado'
      : 'Fuera de horario de turno';

  const description = isDisabled
    ? `En ${businessName || 'este negocio'} los cajeros solo están operando desde la computadora autorizada.`
    : isNoShift
      ? `El acceso desde celular en ${businessName || 'este negocio'} requiere un turno asignado por el dueño.`
      : `El acceso con cuenta de Google en ${businessName || 'este negocio'} está habilitado únicamente dentro de tu turno.`;

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f3f6f4] px-4 py-8">
      <section className="w-full max-w-[460px] rounded-[28px] border border-[#dfe6e1] bg-white p-6 sm:p-9 shadow-[0_20px_60px_rgba(17,63,50,0.09)] text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]">
          <AppIcon name={isDisabled ? 'seguro' : 'reloj'} size={26} />
        </span>

        <h1 className="mt-4 text-2xl font-black tracking-tight text-[#12261e]">
          {title}
        </h1>
        <p className="mt-2 text-sm font-medium leading-relaxed text-[#5c6d65]">
          {description}
        </p>

        {!isDisabled && memberShift ? (
          <div className="mt-5 rounded-2xl border border-[#e3eae5] bg-[#f6f9f7] p-4 text-left text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-black text-[#12261e]">Turno {memberShift.label}</span>
              <span className="font-bold tabular-nums text-[#17664f]">{formatShiftRange(memberShift)}</span>
            </div>
            <p className="mt-1 font-medium text-[#5c6d65]">{formatShiftDays(memberShift.days)}</p>
            <p className="mt-1.5 font-bold text-[var(--mg-gold-text)]">{describeShiftStatus(shiftStatus, now)}</p>
          </div>
        ) : null}

        <div className="mt-6 space-y-2.5">
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[#113f32] px-5 text-sm font-bold text-white transition hover:bg-[#0c352a] disabled:opacity-60"
          >
            {refreshing ? 'Verificando…' : 'Actualizar estado'}
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="flex min-h-[44px] w-full items-center justify-center rounded-full border border-[#ccd5cf] bg-white px-5 text-sm font-semibold text-[#475950] transition hover:bg-[#f6f9f7]"
          >
            Cerrar sesión
          </button>
        </div>
      </section>
    </main>
  );
}
