import { describe, expect, it } from 'vitest';
import {
  getDueStatus,
  ownerWhatsApp,
  petAge,
  prescriptionMessage,
  reminderMessage,
} from './vet';

const EMOJI_RE = /\p{Extended_Pictographic}/u;

describe('vet service helpers', () => {
  it('generates Bolivia WhatsApp URLs cleanly', () => {
    const url = ownerWhatsApp('67840273', 'Hola');
    expect(url).toBe('https://wa.me/59167840273?text=Hola');

    const alreadyPrefixed = ownerWhatsApp('+591 6784-0273', 'Control');
    expect(alreadyPrefixed).toBe('https://wa.me/59167840273?text=Control');
  });

  it('builds professional reminder messages without emojis', () => {
    const msg = reminderMessage('Max', 'Vacuna séxtuple', '2026-12-20', 'Clínica Veterinaria NEYO');
    expect(msg).toContain('Max');
    expect(msg).toContain('Vacuna séxtuple');
    expect(msg).toContain('Clínica Veterinaria NEYO');
    expect(EMOJI_RE.test(msg)).toBe(false);
  });

  it('builds structured prescription messages without emojis', () => {
    const msg = prescriptionMessage({
      petName: 'Luna',
      ownerName: 'Carlos Pérez',
      businessName: 'Clínica Veterinaria NEYO',
      items: [
        { name: 'Amoxicilina 500mg', dosage: '1/2 tableta', frequency: 'Cada 12h', duration: '7 días', route: 'Oral' },
      ],
      notes: 'Administrar después de las comidas.',
    });
    expect(msg).toContain('CLÍNICA VETERINARIA NEYO');
    expect(msg).toContain('Paciente: Luna');
    expect(msg).toContain('Amoxicilina 500mg');
    expect(msg).toContain('Cada 12h');
    expect(msg).toContain('Administrar después de las comidas.');
    expect(EMOJI_RE.test(msg)).toBe(false);
  });

  it('computes due status relative to today', () => {
    const fmt = (offsetDays) => {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() + offsetDays);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    expect(getDueStatus(fmt(-2))).toBe('overdue');
    expect(getDueStatus(fmt(0))).toBe('today');
    expect(getDueStatus(fmt(3))).toBe('soon');
    expect(getDueStatus(fmt(20))).toBe('scheduled');
    expect(getDueStatus('')).toBe('none');
  });

  it('calculates pet age safely', () => {
    const twoYearsAgo = new Date();
    twoYearsAgo.setFullYear(twoYearsAgo.getFullYear() - 2);
    const iso = `${twoYearsAgo.getFullYear()}-${String(twoYearsAgo.getMonth() + 1).padStart(2, '0')}-01`;
    expect(petAge(iso)).toContain('2 años');
    expect(petAge('')).toBe('');
  });
});
