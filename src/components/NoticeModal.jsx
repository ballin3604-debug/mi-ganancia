import { useEffect } from 'react';
import { motion, MotionConfig } from 'motion/react';
import { AppIcon } from './icons';

const TONES = {
  warning: 'border-[var(--mg-warning-border)] bg-[var(--mg-warning-bg)] text-[var(--mg-warning-text)]',
  danger: 'border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]',
  info: 'border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-accent-text)]',
};

export default function NoticeModal({ notice, onClose }) {
  useEffect(() => {
    if (!notice) return;
    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose?.();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [notice, onClose]);

  if (!notice) return null;

  const tone = TONES[notice.tone] || TONES.warning;
  const icon = notice.icon || 'alerta';
  const actionLabel = notice.actionLabel || 'Entendido';

  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.18 }}
        className="fixed inset-0 z-[110] flex cursor-pointer items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
        onClick={onClose}
      >
        <motion.div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="notice-modal-title"
          aria-describedby="notice-modal-message"
          initial={{ opacity: 0, scale: 0.92, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 380, damping: 28 }}
          className="relative w-full max-w-[360px] cursor-default rounded-3xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-6 text-center shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <motion.div
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 420, damping: 20 }}
            className={`mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border ${tone}`}
          >
            <AppIcon name={icon} size={26} />
          </motion.div>

          <h3 id="notice-modal-title" className="text-lg font-black tracking-tight text-[var(--mg-text-primary)]">
            {notice.title}
          </h3>
          {notice.message ? (
            <p id="notice-modal-message" className="mt-2 text-xs font-medium leading-relaxed text-[var(--mg-text-secondary)] sm:text-sm">
              {notice.message}
            </p>
          ) : null}

          <button
            type="button"
            onClick={onClose}
            className="mt-5 w-full rounded-xl bg-[var(--mg-brand)] py-3 text-xs font-bold text-[var(--mg-brand-contrast)] shadow-md transition-all hover:bg-[var(--mg-brand-hover)] active:scale-95 sm:text-sm"
          >
            {actionLabel}
          </button>
        </motion.div>
      </motion.div>
    </MotionConfig>
  );
}
