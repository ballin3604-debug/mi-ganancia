import { useState, useEffect, useMemo } from 'react';

const PAGE_SIZE_OPTIONS = [5, 10, 25, 50, 100, 200];

function useIsSmallScreen() {
  const [isSmall, setIsSmall] = useState(() => (
    typeof window !== 'undefined' && window.innerWidth > 0 && window.innerWidth < 640
  ));
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onResize = () => setIsSmall(window.innerWidth > 0 && window.innerWidth < 640);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return isSmall;
}

function loadColumnState(storageKey, columns) {
  const validKeys = columns.map((c) => c.key);
  const validSet = new Set(validKeys);
  const defaults = columns.filter((c) => c.defaultVisible !== false).map((c) => c.key);

  if (!storageKey) return { visible: defaults, known: validKeys };

  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const saved = JSON.parse(raw);
      // Formato nuevo: { v: 1, visible: [...], known: [...] }
      if (saved && !Array.isArray(saved) && Array.isArray(saved.visible)) {
        const known = Array.isArray(saved.known) ? saved.known.filter((k) => validSet.has(k)) : [];
        const knownSet = new Set(known);
        const visible = saved.visible.filter((k) => validSet.has(k));
        const visibleSet = new Set(visible);
        // Columnas nuevas (no conocidas antes): se agregan si son visibles por defecto.
        validKeys.forEach((k) => {
          if (!knownSet.has(k)) {
            known.push(k);
            knownSet.add(k);
            const col = columns.find((c) => c.key === k);
            if (col?.defaultVisible !== false) {
              visible.push(k);
              visibleSet.add(k);
            }
          }
        });
        if (visible.length > 0) return { visible, known };
      }
      // Formato anterior: array de columnas visibles.
      if (Array.isArray(saved)) {
        const visible = saved.filter((k) => validSet.has(k));
        const visibleSet = new Set(visible);
        // Las columnas actuales no presentes en el array antiguo se tratan como nuevas
        // y se agregan si son visibles por defecto; las ocultadas por el usuario se preservan.
        const known = [...validKeys];
        validKeys.forEach((k) => {
          if (!visibleSet.has(k) && !saved.includes(k)) {
            const col = columns.find((c) => c.key === k);
            if (col?.defaultVisible !== false) visible.push(k);
          }
        });
        if (visible.length > 0) return { visible, known };
      }
    }
  } catch { /* localStorage no disponible, usar default */ }

  return { visible: defaults, known: validKeys };
}

export default function DataTable({
  columns,
  rows,
  storageKey,
  emptyMessage = 'Sin datos para mostrar.',
  getRowKey,
  footer,
  sort: controlledSort,
  onSortChange,
  initialSort = null,
  variant = 'default',
  defaultPageSize = 10,
  renderMobileCard,
}) {
  const isClean = variant === 'clean';
  const isSmallScreen = useIsSmallScreen();
  const useMobileCards = isSmallScreen && typeof renderMobileCard === 'function';
  const [columnState, setColumnState] = useState(() => loadColumnState(storageKey, columns));
  const visibleKeys = columnState.visible;
  const [showColumnPicker, setShowColumnPicker] = useState(false);
  const [pageSize, setPageSize] = useState(() => {
    if (storageKey) {
      try {
        const saved = Number(localStorage.getItem(`${storageKey}-pageSize`));
        if (PAGE_SIZE_OPTIONS.includes(saved)) return saved;
      } catch { /* localStorage no disponible */ }
    }
    return PAGE_SIZE_OPTIONS.includes(defaultPageSize) ? defaultPageSize : 10;
  });
  const [page, setPage] = useState(1);
  const [internalSort, setInternalSort] = useState(initialSort);
  const sort = controlledSort === undefined ? internalSort : controlledSort;

  useEffect(() => {
    if (!storageKey) return;
    try {
      localStorage.setItem(`${storageKey}-pageSize`, String(pageSize));
    } catch { /* localStorage no disponible */ }
  }, [storageKey, pageSize]);

  useEffect(() => {
    setPage(1);
  }, [rows.length, pageSize, sort]);

  function toggleSort(col) {
    if (!col.sortable) return;
    const firstDir = col.defaultSortDir === 'desc' ? 'desc' : 'asc';
    const secondDir = firstDir === 'desc' ? 'asc' : 'desc';
    const next = !sort || sort.key !== col.key
      ? { key: col.key, dir: firstDir }
      : sort.dir === firstDir
        ? { key: col.key, dir: secondDir }
        : null;
    if (controlledSort === undefined) setInternalSort(next);
    onSortChange?.(next);
  }

  useEffect(() => {
    if (!storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify({ v: 1, visible: columnState.visible, known: columnState.known }));
    } catch { /* ignore */ }
  }, [storageKey, columnState]);

  const columnKeySig = columns.map((c) => c.key).join('\0');
  useEffect(() => {
    const validKeys = columns.map((c) => c.key);
    setColumnState((prev) => {
      const knownSet = new Set(prev.known);
      let visible = prev.visible;
      let known = prev.known;
      let changed = false;
      validKeys.forEach((k) => {
        if (!knownSet.has(k)) {
          if (!changed) { visible = [...visible]; known = [...known]; changed = true; }
          known.push(k);
          knownSet.add(k);
          const col = columns.find((c) => c.key === k);
          if (col?.defaultVisible !== false) visible.push(k);
        }
      });
      return changed ? { ...prev, visible, known } : prev;
    });
  }, [columnKeySig]);

  function toggleColumn(key) {
    setColumnState((prev) => {
      const visible = prev.visible.includes(key)
        ? (prev.visible.length === 1 ? prev.visible : prev.visible.filter((k) => k !== key))
        : [...prev.visible, key];
      if (visible === prev.visible) return prev;
      return { ...prev, visible };
    });
  }

  const visibleColumns = columns.filter((c) => visibleKeys.includes(c.key));

  const sortedRows = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col) return rows;
    const getValue = col.sortValue || ((row) => row[col.key]);
    const direction = sort.dir === 'desc' ? -1 : 1;
    const withValue = rows.map((row, i) => ({ row, i, value: getValue(row) }));
    withValue.sort((a, b) => {
      if (a.value == null && b.value == null) return a.i - b.i;
      if (a.value == null) return 1;
      if (b.value == null) return -1;
      const cmp = typeof a.value === 'number' && typeof b.value === 'number'
        ? a.value - b.value
        : String(a.value).localeCompare(String(b.value), 'es');
      if (cmp === 0) return a.i - b.i;
      return cmp * direction;
    });
    return withValue.map((w) => w.row);
  }, [rows, sort, columns]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pageRows = sortedRows.slice(startIdx, startIdx + pageSize);

  const showPagination = rows.length > 0 && (!isClean || rows.length > Math.min(pageSize, defaultPageSize) || pageSize !== defaultPageSize);

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      {!isClean && (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowColumnPicker((v) => !v)}
            className="flex items-center gap-1.5 bg-[var(--mg-bg-elevated)] border border-[var(--mg-border)] rounded-xl px-3 py-2 text-xs font-bold text-[var(--mg-text-secondary)] hover:bg-[var(--mg-bg-section)] transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            Columnas
            <span className="text-[10px] text-[var(--mg-text-faint)]">({visibleColumns.length}/{columns.length})</span>
          </button>
          {showColumnPicker && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setShowColumnPicker(false)} />
              <div className="absolute left-0 top-full mt-2 z-20 bg-[var(--mg-bg-surface)] border border-[var(--mg-border)] rounded-2xl shadow-xl p-2 w-60 max-h-80 overflow-y-auto">
                <div className="flex items-center gap-2 px-2.5 pb-2 mb-1 border-b border-[var(--mg-border)]">
                  <button
                    type="button"
                    onClick={() => setColumnState((prev) => ({ ...prev, visible: columns.map((c) => c.key) }))}
                    className="text-[11px] font-bold text-[var(--mg-accent-text)] hover:underline"
                  >
                    Seleccionar todo
                  </button>
                  <span className="text-[var(--mg-text-faint)] text-[11px]">|</span>
                  <button
                    type="button"
                    onClick={() => setColumnState((prev) => ({ ...prev, visible: columns[0] ? [columns[0].key] : prev.visible }))}
                    className="text-[11px] font-bold text-[var(--mg-text-muted)] hover:underline"
                  >
                    Deseleccionar todo
                  </button>
                </div>
                {columns.map((c) => (
                  <label
                    key={c.key}
                    className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-[var(--mg-bg-elevated)] cursor-pointer text-sm text-[var(--mg-text-primary)]"
                  >
                    <input
                      type="checkbox"
                      checked={visibleKeys.includes(c.key)}
                      onChange={() => toggleColumn(c.key)}
                      className="w-4 h-4 rounded accent-[var(--mg-accent)]"
                    />
                    <span className="font-medium">{c.label}</span>
                  </label>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-[var(--mg-text-muted)]">Mostrar</span>
          <select
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
            aria-label="Filas por página"
            className="cursor-pointer rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 py-2 text-xs font-bold text-[var(--mg-text-secondary)] focus:outline-none"
          >
            {PAGE_SIZE_OPTIONS.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </div>
      </div>
      )}

      {/* Vista móvil en tarjetas cuando se provee renderMobileCard */}
      {useMobileCards ? (
        <div className="space-y-2.5">
          {pageRows.length === 0 ? (
            <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-4 py-10 text-center text-xs font-medium text-[var(--mg-text-muted)] shadow-[var(--mg-shadow-sm)]">
              {emptyMessage}
            </div>
          ) : (
            <>
              <div className="space-y-2">
                {pageRows.map((row, i) => (
                  <div key={getRowKey ? getRowKey(row) : i}>
                    {renderMobileCard(row, i)}
                  </div>
                ))}
              </div>
              {footer && footer.length > 0 && (
                <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-3.5 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">
                      {footer.find((f) => f.label)?.label || 'Total del período'}
                    </span>
                    <div className="flex flex-wrap items-center gap-3 font-black tabular-nums text-[var(--mg-text-primary)]">
                      {footer.map((f) => (
                        <span key={f.key}>{f.value}</span>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
      /* Tabla */
      <div className={`overflow-x-auto border border-[var(--mg-border)] ${
        isClean
          ? 'rounded-2xl bg-[var(--mg-bg-surface)] shadow-[var(--mg-shadow-sm)]'
          : 'rounded-[20px] shadow-sm'
      } [&::-webkit-scrollbar]:h-2.5 [&::-webkit-scrollbar-thumb]:bg-[var(--mg-border)] [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-track]:bg-[var(--mg-bg-elevated)]`}>
        <table className="w-full text-sm border-collapse bg-[var(--mg-bg-surface)]">
          <thead>
            <tr className={isClean ? 'border-b border-[var(--mg-border)] bg-[var(--mg-bg-elevated)]/60' : ''}>
              {visibleColumns.map((c) => {
                const isSorted = sort?.key === c.key;
                const alignClass = c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left';
                const thClass = isClean
                  ? `group px-2.5 py-2.5 sm:px-4 sm:py-3.5 text-[11px] sm:text-xs font-bold text-[var(--mg-accent-text)] whitespace-nowrap select-none ${alignClass} ${c.width || ''} ${c.sortable ? 'cursor-pointer hover:text-[var(--mg-brand-text)] transition-colors' : ''}`
                  : `bg-[var(--mg-bg-section)] text-[var(--mg-brand-text)] font-bold px-2.5 py-2.5 sm:p-3.5 text-xs sm:text-sm border border-[var(--mg-border)] whitespace-nowrap select-none ${alignClass} ${c.width || ''} ${c.sortable ? 'cursor-pointer hover:bg-[var(--mg-brand-bg)] transition-colors' : ''}`;
                return (
                <th
                  key={c.key}
                  onClick={() => toggleSort(c)}
                  aria-sort={c.sortable && isSorted ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                  className={thClass}
                >
                  <span className={`inline-flex items-center gap-1 ${c.align === 'right' ? 'flex-row-reverse' : ''}`}>
                    {c.label}
                    {c.sortable && (
                      <span className={`text-[10px] transition-opacity ${
                        isClean
                          ? (isSorted ? 'opacity-100' : 'opacity-40 group-hover:opacity-80')
                          : 'opacity-50'
                      }`}>
                        {isSorted ? (sort.dir === 'asc' ? '▲' : '▼') : '⇅'}
                      </span>
                    )}
                  </span>
                </th>
                );
              })}
            </tr>
          </thead>
          <tbody className={isClean ? 'divide-y divide-[var(--mg-separator)]' : ''}>
            {pageRows.map((row, i) => (
              <tr
                key={getRowKey ? getRowKey(row) : i}
                className={isClean
                  ? 'hover:bg-[var(--mg-accent-bg-soft)] transition-colors'
                  : 'hover:bg-[var(--mg-accent-bg-soft)] transition-colors even:bg-[var(--mg-bg-elevated)]'
                }
              >
                {visibleColumns.map((c) => (
                  <td
                    key={c.key}
                    className={`${isClean ? 'px-2.5 py-2.5 sm:px-4 sm:py-3 text-xs' : 'px-2.5 py-2.5 sm:p-3 border border-[var(--mg-border)]'} text-[var(--mg-text-primary)] align-middle tabular-nums ${
                      c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left'
                    }`}
                  >
                    {c.render ? c.render(row) : row[c.key]}
                  </td>
                ))}
              </tr>
            ))}
            {pageRows.length === 0 && (
              <tr>
                <td
                  colSpan={visibleColumns.length || 1}
                  className={isClean
                    ? 'px-6 py-14 text-center text-xs sm:text-sm font-medium text-[var(--mg-text-muted)]'
                    : 'p-10 text-center text-[var(--mg-text-muted)] font-medium text-base bg-[var(--mg-bg-elevated)]'
                  }
                >
                  {emptyMessage}
                </td>
              </tr>
            )}
          </tbody>
          {footer && footer.length > 0 && rows.length > 0 && (() => {
            const footerMap = new Map(footer.map((f) => [f.key, f.value]));
            const matchedIdxs = visibleColumns
              .map((c, idx) => (footerMap.has(c.key) ? idx : -1))
              .filter((idx) => idx !== -1);
            if (matchedIdxs.length === 0) return null;
            const firstIdx = matchedIdxs[0];
            const label = footer.find((f) => f.label)?.label || 'Total del período';
            const tdBase = isClean ? 'px-4 py-3 text-xs' : 'p-3 border border-[var(--mg-border)]';
            return (
              <tfoot>
                <tr className={isClean ? 'border-t border-[var(--mg-border)] bg-[var(--mg-bg-elevated)]/60' : 'bg-[var(--mg-bg-section)]'}>
                  {firstIdx > 0 && (
                    <td
                      colSpan={firstIdx}
                      className={`${tdBase} text-right text-[10px] font-extrabold uppercase tracking-widest text-[var(--mg-text-muted)]`}
                    >
                      {label}
                    </td>
                  )}
                  {visibleColumns.slice(firstIdx).map((c) => (
                    <td
                      key={c.key}
                      className={`${tdBase} font-black text-[var(--mg-text-primary)] ${
                        c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left'
                      }`}
                    >
                      {footerMap.has(c.key) ? footerMap.get(c.key) : ''}
                    </td>
                  ))}
                </tr>
              </tfoot>
            );
          })()}
        </table>
      </div>
      )}

      {/* Paginación */}
      {showPagination && (
        <div className="flex flex-col gap-2 text-xs sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-medium text-[var(--mg-text-muted)]">
              Mostrando {startIdx + 1}–{Math.min(startIdx + pageSize, rows.length)} de {rows.length}
            </span>
            {isClean && (
              <label className="inline-flex items-center gap-1.5 text-[var(--mg-text-muted)]">
                <span className="font-semibold">Filas</span>
                <select
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  aria-label="Filas por página"
                  className="cursor-pointer rounded-lg border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2 py-1 text-xs font-bold text-[var(--mg-text-secondary)] focus:outline-none"
                >
                  {PAGE_SIZE_OPTIONS.map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="flex items-center gap-1.5 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safePage === 1}
              aria-label="Página anterior"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] font-bold text-[var(--mg-text-secondary)] transition-colors hover:text-[var(--mg-text-primary)] disabled:opacity-40 active:scale-95"
            >
              ‹
            </button>
            <span className="px-2 font-bold tabular-nums text-[var(--mg-text-primary)]">{safePage} / {totalPages}</span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage === totalPages}
              aria-label="Página siguiente"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] font-bold text-[var(--mg-text-secondary)] transition-colors hover:text-[var(--mg-text-primary)] disabled:opacity-40 active:scale-95"
            >
              ›
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
