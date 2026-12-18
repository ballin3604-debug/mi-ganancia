import { useContext, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { useBusiness } from '../../context/BusinessContext';
import { AuthContext } from '../../context/AuthContext';
import { getReceiptFormat, setReceiptFormat, RECEIPT_FORMATS } from '../../utils/receiptFormat';
import { AppIcon } from '../icons';

const OPCIONES = [
  {
    id: RECEIPT_FORMATS.THERMAL,
    icon: '🧾',
    title: 'Ticket térmico',
    detail: 'Rollo de 80mm',
    hint: 'Para impresoras de tickets. Angosto, en blanco y negro.',
  },
  {
    id: RECEIPT_FORMATS.SHEET,
    icon: '📄',
    title: 'Recibo en hoja',
    detail: 'Carta / A4',
    hint: 'Con monto en letras, firmas y tu logo. Ideal para PDF o WhatsApp.',
  },
];

export function ReceiptFormatCard() {
  const { sectorConfig, tipoNegocio } = useBusiness();
  const auth = useContext(AuthContext);
  const businessId = auth?.businessId || null;
  const defaultFormat = sectorConfig?.defaultReceiptFormat || RECEIPT_FORMATS.THERMAL;
  const [format, setFormat] = useState(() => getReceiptFormat(defaultFormat, tipoNegocio, businessId));

  useEffect(() => {
    setFormat(getReceiptFormat(defaultFormat, tipoNegocio, businessId));
  }, [defaultFormat, tipoNegocio, businessId]);

  function choose(id) {
    setReceiptFormat(id, tipoNegocio, businessId);
    setFormat(id);
  }

  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28 }}>
      <div className="mx-4 mb-2 mt-2 flex items-center gap-2 px-1">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--mg-accent-bg)] text-[var(--mg-accent-text)]">
          <AppIcon name="recibo" size={15} />
        </div>
        <div>
          <p className="text-[13px] font-bold text-[var(--mg-text-primary)]">Formato de recibo</p>
          <p className="text-[11px] text-[var(--mg-text-muted)]">
            Se guarda para este negocio en este dispositivo
          </p>
        </div>
      </div>
      <div className="mx-4 overflow-hidden rounded-[20px] border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] shadow-[var(--mg-shadow-sm)]">
        {OPCIONES.map((op, i) => {
          const active = format === op.id;
          return (
            <button
              key={op.id}
              type="button"
              onClick={() => choose(op.id)}
              className={`flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors duration-150 hover:bg-[var(--mg-bg-elevated)] ${i > 0 ? 'border-t border-[var(--mg-separator)]' : ''}`}
            >
              <span className="w-7 text-center text-[20px] leading-none" aria-hidden="true">{op.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold text-[var(--mg-text-primary)]">
                  {op.title}
                  <span className="ml-1.5 text-[12px] font-medium text-[var(--mg-text-muted)]">· {op.detail}</span>
                </span>
                <span className="block text-[11px] text-[var(--mg-text-muted)]">{op.hint}</span>
              </span>
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-150 ${
                  active ? 'border-[var(--mg-accent)] bg-[var(--mg-accent)]' : 'border-[var(--mg-border-hover)] bg-transparent'
                }`}
                aria-hidden="true"
              >
                {active && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
              </span>
            </button>
          );
        })}
      </div>
    </motion.div>
  );
}
