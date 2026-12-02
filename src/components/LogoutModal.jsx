import { motion, AnimatePresence } from 'motion/react';
import { signOut } from '../services/auth';

function formatCheckIn(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' });
}

export function LogoutModal({ isOpen, onClose, user, business, openSession = null, onGoCloseCash = null }) {
  if (!isOpen) return null;

  const handleConfirmLogout = async () => {
    try {
      await signOut();
      onClose();
    } catch (err) {
      console.error('Error al cerrar sesión:', err);
      alert('No se pudo cerrar la sesión. Intenta de nuevo.');
    }
  };

  const checkInTime = formatCheckIn(openSession?.check_in_at || openSession?.opened_at);

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9, y: 20 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="bg-[var(--mg-bg-surface)] rounded-[28px] border border-[var(--mg-border)] p-6 shadow-2xl max-w-sm w-full text-center relative overflow-hidden"
        >
          <div className="absolute -top-12 -right-12 w-32 h-32 bg-[var(--mg-danger-bg)] rounded-full blur-2xl pointer-events-none" />
          <div className="absolute -bottom-12 -left-12 w-32 h-32 bg-[var(--mg-brand-bg)] rounded-full blur-2xl pointer-events-none" />

          <div className="mx-auto w-16 h-16 rounded-full bg-gradient-to-tr from-[var(--mg-brand)] to-[var(--mg-accent)] text-white flex items-center justify-center text-2xl font-black shadow-lg border-4 border-[var(--mg-bg-surface)] mb-4">
            {user?.displayName ? user.displayName.charAt(0).toUpperCase() : '👤'}
          </div>

          <h3 className="text-lg font-black text-[var(--mg-text-primary)] tracking-tight">
            ¿Deseas cerrar sesión?
          </h3>

          <p className="text-xs text-[var(--mg-text-muted)] font-medium mt-1.5 leading-relaxed">
            Se pausará la sesión activa de <strong className="text-[var(--mg-text-primary)]">{user?.displayName || 'Usuario'}</strong> en <strong className="text-[var(--mg-accent-text)]">{business?.name || 'Mi Ganancia'}</strong>. Todos tus datos locales están guardados.
          </p>

          {openSession ? (
            <div className="mt-4 rounded-2xl border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] p-3.5 text-left space-y-2.5">
              <p className="text-[11px] font-black text-[var(--mg-gold-text)]">
                Tienes una caja abierta{checkInTime ? ` desde las ${checkInTime}` : ''}
              </p>
              <p className="text-[11px] font-medium leading-snug text-[var(--mg-text-secondary)]">
                Para registrar tu salida, realiza el arqueo y cierre de caja antes de salir.
              </p>
              {onGoCloseCash ? (
                <button
                  type="button"
                  onClick={onGoCloseCash}
                  className="w-full min-h-[38px] rounded-xl bg-[var(--mg-gold)] px-3 text-xs font-black text-white transition hover:brightness-95"
                >
                  Ir a cerrar caja / Arqueo
                </button>
              ) : null}
            </div>
          ) : (
            <div className="my-5 p-3 rounded-2xl bg-[var(--mg-bg-elevated)] border border-[var(--mg-border)] flex items-center justify-between text-xs text-[var(--mg-text-secondary)] font-bold">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--mg-success)] animate-pulse" />
                Estado del sistema
              </span>
              <span className="text-[var(--mg-success-text)] font-extrabold bg-[var(--mg-success-bg)] px-2.5 py-0.5 rounded-full border border-[var(--mg-success-border)]">
                Seguro
              </span>
            </div>
          )}

          <div className={`grid grid-cols-2 gap-3 ${openSession ? 'mt-4' : ''}`}>
            <button
              onClick={onClose}
              type="button"
              className="w-full bg-[var(--mg-bg-elevated)] hover:bg-[var(--mg-bg-section)] text-[var(--mg-text-secondary)] font-bold py-3 px-4 rounded-xl text-xs active:scale-95 transition-all border border-[var(--mg-border)] min-h-[44px]"
            >
              Cancelar
            </button>

            <button
              onClick={handleConfirmLogout}
              type="button"
              className="w-full bg-[var(--mg-danger)] hover:brightness-110 text-white font-extrabold py-3 px-4 rounded-xl text-xs active:scale-95 transition-all shadow-md flex items-center justify-center gap-1.5 min-h-[44px]"
            >
              <svg className="w-4 h-4 fill-none stroke-current" strokeWidth={2.5} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
              </svg>
              <span>Cerrar Sesión</span>
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
