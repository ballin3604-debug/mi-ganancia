import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { AppIcon } from '../icons';
import { toLocalISODate } from '../../utils/dateRanges';

const WEEKDAYS = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];

function parseLocalDate(iso) {
  const parts = String(iso || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
  }
  return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
}

function shiftISODate(iso, deltaDays) {
  const d = parseLocalDate(iso);
  d.setDate(d.getDate() + deltaDays);
  return toLocalISODate(d);
}

function capitalize(str) {
  return str ? str.charAt(0).toUpperCase() + str.slice(1) : '';
}

function formatTriggerLabel(iso, todayISO) {
  const date = parseLocalDate(iso);
  const short = date.toLocaleDateString('es-BO', { day: 'numeric', month: 'short' }).replace('.', '');
  if (iso === todayISO) return `Hoy · ${short}`;
  const todayDate = parseLocalDate(todayISO);
  if (date.getFullYear() !== todayDate.getFullYear()) {
    return `${short} ${date.getFullYear()}`;
  }
  return capitalize(date.toLocaleDateString('es-BO', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, ''));
}

function buildMonthCells(year, monthIndex) {
  const first = new Date(year, monthIndex, 1, 12, 0, 0);
  const leadingEmpty = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells = [];

  for (let i = 0; i < leadingEmpty; i += 1) {
    cells.push({ key: `empty-start-${i}`, day: null, iso: null });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const d = new Date(year, monthIndex, day, 12, 0, 0);
    cells.push({
      key: toLocalISODate(d),
      day,
      iso: toLocalISODate(d),
      label: d.toLocaleDateString('es-BO', { day: 'numeric', month: 'long', year: 'numeric' }),
    });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ key: `empty-end-${cells.length}`, day: null, iso: null });
  }
  return cells;
}

export function DayCalendarPicker({
  value,
  maxDate,
  onChange,
  loading = false,
}) {
  const todayISO = maxDate || toLocalISODate(new Date());
  const selectedISO = value || todayISO;
  const isTodaySelected = selectedISO === todayISO;
  const yesterdayISO = useMemo(() => shiftISODate(todayISO, -1), [todayISO]);

  const [open, setOpen] = useState(false);
  const [viewCursor, setViewCursor] = useState(() => {
    const d = parseLocalDate(selectedISO);
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const d = parseLocalDate(selectedISO);
    setViewCursor({ year: d.getFullYear(), month: d.getMonth() });
  }, [open, selectedISO]);

  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    }
    function onKeyDown(event) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const maxDateObj = useMemo(() => parseLocalDate(todayISO), [todayISO]);
  const canGoNextMonth =
    viewCursor.year < maxDateObj.getFullYear()
    || (viewCursor.year === maxDateObj.getFullYear() && viewCursor.month < maxDateObj.getMonth());

  const monthLabel = useMemo(() => {
    const d = new Date(viewCursor.year, viewCursor.month, 1, 12, 0, 0);
    return capitalize(d.toLocaleDateString('es-BO', { month: 'long', year: 'numeric' }));
  }, [viewCursor]);

  const cells = useMemo(
    () => buildMonthCells(viewCursor.year, viewCursor.month),
    [viewCursor]
  );

  function stepMonth(delta) {
    setViewCursor((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1, 12, 0, 0);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  }

  function selectDay(iso) {
    if (!iso || iso > todayISO) return;
    onChange?.(iso);
    setOpen(false);
  }

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      <div
        className={`inline-flex h-10 items-center overflow-hidden rounded-xl border shadow-[var(--mg-shadow-sm)] transition-colors ${
          isTodaySelected
            ? 'border-[var(--mg-border)] bg-[var(--mg-bg-surface)]'
            : 'border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)]'
        }`}
      >
        <button
          type="button"
          onClick={() => onChange?.(shiftISODate(selectedISO, -1))}
          aria-label="Día anterior"
          title="Día anterior"
          className="flex h-full w-8 items-center justify-center text-[var(--mg-text-muted)] transition-colors hover:bg-[var(--mg-bg-elevated)] hover:text-[var(--mg-text-primary)]"
        >
          <ChevronLeft size={15} />
        </button>

        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label="Abrir calendario"
          className={`inline-flex h-full items-center gap-2 border-x border-[var(--mg-separator)] px-3 text-xs font-bold transition-colors hover:bg-[var(--mg-bg-elevated)] ${
            isTodaySelected ? 'text-[var(--mg-text-primary)]' : 'text-[var(--mg-brand-text)]'
          }`}
        >
          {loading ? (
            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[var(--mg-brand)] border-t-transparent" />
          ) : (
            <AppIcon
              name="calendario"
              size={14}
              className={isTodaySelected ? 'text-[var(--mg-accent-text)]' : 'text-[var(--mg-brand-text)]'}
            />
          )}
          <span className="whitespace-nowrap tabular-nums">{formatTriggerLabel(selectedISO, todayISO)}</span>
        </button>

        <button
          type="button"
          disabled={isTodaySelected}
          onClick={() => {
            const next = shiftISODate(selectedISO, 1);
            if (next <= todayISO) onChange?.(next);
          }}
          aria-label="Día siguiente"
          title="Día siguiente"
          className="flex h-full w-8 items-center justify-center text-[var(--mg-text-muted)] transition-colors hover:bg-[var(--mg-bg-elevated)] hover:text-[var(--mg-text-primary)] disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent"
        >
          <ChevronRight size={15} />
        </button>
      </div>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 sm:contents"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-label="Calendario de resumen"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[320px] rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-[var(--mg-shadow-lg)] sm:absolute sm:right-0 sm:top-full sm:z-40 sm:mt-2 sm:w-[312px]"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => stepMonth(-1)}
                aria-label="Mes anterior"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] transition-colors hover:border-[var(--mg-border-hover)] hover:text-[var(--mg-text-primary)]"
              >
                <ChevronLeft size={15} />
              </button>
              <span className="text-xs font-black tracking-tight text-[var(--mg-text-primary)]">
                {monthLabel}
              </span>
              <button
                type="button"
                disabled={!canGoNextMonth}
                onClick={() => stepMonth(1)}
                aria-label="Mes siguiente"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] transition-colors hover:border-[var(--mg-border-hover)] hover:text-[var(--mg-text-primary)] disabled:cursor-not-allowed disabled:opacity-35"
              >
                <ChevronRight size={15} />
              </button>
            </div>

            <div className="mb-1.5 grid grid-cols-7 gap-1 text-center">
              {WEEKDAYS.map((dayName) => (
                <span
                  key={dayName}
                  className="py-1 text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]"
                >
                  {dayName}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {cells.map((cell) => {
                if (!cell.iso) {
                  return <span key={cell.key} className="h-9" />;
                }
                const isFuture = cell.iso > todayISO;
                const isSelected = cell.iso === selectedISO;
                const isTodayCell = cell.iso === todayISO;
                return (
                  <button
                    key={cell.key}
                    type="button"
                    disabled={isFuture}
                    onClick={() => selectDay(cell.iso)}
                    aria-label={cell.label}
                    aria-pressed={isSelected}
                    className={`flex h-9 items-center justify-center rounded-xl text-xs tabular-nums transition-all ${
                      isSelected
                        ? 'bg-[var(--mg-brand)] font-black text-[var(--mg-brand-contrast,#FFFFFF)] shadow-sm'
                        : isTodayCell
                          ? 'border border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] font-black text-[var(--mg-accent-text)] hover:brightness-110'
                          : isFuture
                            ? 'cursor-not-allowed font-medium text-[var(--mg-text-faint)] opacity-35'
                            : 'font-semibold text-[var(--mg-text-primary)] hover:bg-[var(--mg-bg-elevated)]'
                    }`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--mg-separator)] pt-3">
              <button
                type="button"
                onClick={() => selectDay(yesterdayISO)}
                className={`flex-1 rounded-xl border py-2 text-[11px] font-bold transition-colors ${
                  selectedISO === yesterdayISO
                    ? 'border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]'
                    : 'border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] hover:text-[var(--mg-text-primary)]'
                }`}
              >
                Ayer
              </button>
              <button
                type="button"
                onClick={() => selectDay(todayISO)}
                className={`flex-1 rounded-xl border py-2 text-[11px] font-black transition-colors ${
                  isTodaySelected
                    ? 'border-[var(--mg-brand)] bg-[var(--mg-brand)] text-[var(--mg-brand-contrast,#FFFFFF)]'
                    : 'border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] text-[var(--mg-accent-text)] hover:brightness-110'
                }`}
              >
                Hoy
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
