// Limita el valor mientras se escribe sin romper el tipeo normal: no fuerza el
// mínimo (escribir "1" puede ser el comienzo de "12") y, si se pasa del máximo,
// recorta el último dígito en vez de saltar al máximo (escribir "11111" en un
// campo de 4 dígitos deja "1111", no "9999"). Se usa en inputs numéricos
// controlados porque el atributo HTML `max` no impide que el valor llegue al
// estado ni al servidor, solo lo marca ":invalid" visualmente.
export function clampNumberInput(value, { min = 0, max = Infinity } = {}) {
  if (value === '') return '';
  const raw = String(value);
  if (!/^-?\d*[.,]?\d*$/.test(raw)) return '';
  const n = Number(raw.replace(',', '.'));
  if (Number.isNaN(n)) return '';
  if (n < 0 && min >= 0) return '';
  if (Number.isFinite(max) && n > max) {
    let trimmed = raw;
    while (trimmed.length > 0 && Number(trimmed.replace(',', '.')) > max) {
      trimmed = trimmed.slice(0, -1);
    }
    return trimmed;
  }
  return value;
}

// Precios de compra: solo bolivianos enteros. Si pegan "145.92" se redondea
// a 146; mientras se escribe, el punto/coma queda bloqueado por teclado.
export function clampIntegerInput(value, { min = 0, max = Infinity } = {}) {
  if (value === '') return '';
  const n = Number(String(value).replace(',', '.'));
  if (Number.isNaN(n)) return '';
  const rounded = Math.round(n);
  if (rounded < min) return String(min);
  if (rounded > max) {
    let trimmed = String(rounded);
    while (trimmed.length > 0 && Number(trimmed) > max) {
      trimmed = trimmed.slice(0, -1);
    }
    return trimmed;
  }
  return String(rounded);
}

// Bloquea teclas que un <input type="number"> deja pasar pero que rompen la
// validación numérica normal: 'e'/'E' (notación científica — "1e10" da
// 10 mil millones con una sola tecla), y opcionalmente '-' para campos que
// nunca deberían ser negativos.
export function blockInvalidNumberKeys(e, { allowNegative = false, allowDecimal = true } = {}) {
  const blocked = ['e', 'E'];
  if (!allowNegative) blocked.push('-');
  if (!allowDecimal) blocked.push('.', ',');
  if (blocked.includes(e.key)) e.preventDefault();
}
