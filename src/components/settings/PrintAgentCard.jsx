import { useCallback, useContext, useEffect, useState } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { AppIcon } from '../icons';
import {
  LATEST_PRINT_AGENT_VERSION,
  checkPrintAgent,
  getPrintAgentConfig,
  listPrintAgentPrinters,
  printTestTickets,
  savePrintAgentConfig,
  wakePrintAgent,
} from '../../services/printAgent';

const inputCls = 'w-full rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3 py-2.5 text-sm font-semibold text-[var(--mg-text-primary)] outline-none transition-colors focus:border-[var(--mg-brand)]';

const VIRTUAL_PRINTER_RE = /microsoft print to pdf|onenote|xps document|fax|send to onenote|pdfcreator|adobe pdf/i;
const THERMAL_PRINTER_RE = /pos|80|58|xp-|xprinter|thermal|receipt|epson|tm-|bixolon|star|3nstar|citizen|gp-|bematech|ticket/i;

function pickBestPrinter(printers = []) {
  if (!Array.isArray(printers) || printers.length === 0) return null;
  const physical = printers.filter((p) => p?.name && !VIRTUAL_PRINTER_RE.test(p.name));
  const pool = physical.length > 0 ? physical : printers;
  return (
    pool.find((p) => THERMAL_PRINTER_RE.test(p.name))
    || pool.find((p) => p.default)
    || pool[0]
    || null
  );
}

function Toggle({ on, onChange }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={(e) => { e.stopPropagation(); onChange(!on); }}
      className={`h-7 w-[52px] shrink-0 rounded-full p-0.5 transition-colors ${on ? 'bg-[var(--mg-success)]' : 'bg-[var(--mg-border-hover)]'}`}
    >
      <span className={`block h-6 w-6 rounded-full bg-[var(--mg-bg-surface)] shadow transition-transform ${on ? 'translate-x-[24px]' : 'translate-x-0'}`} />
    </button>
  );
}

function StatusBadge({ status, count, version }) {
  if (status === 'checking') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-[var(--mg-gold-text)]">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" /> Verificando
      </span>
    );
  }
  if (status === 'ok') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-[var(--mg-success-text)]">
        <span className="h-1.5 w-1.5 rounded-full bg-current" /> Conectado{count ? ` · ${count}` : ''}{version ? ` · v${version}` : ''}
      </span>
    );
  }
  if (status === 'error') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-[var(--mg-danger)]">
        <span className="h-1.5 w-1.5 rounded-full bg-current" /> Sin conexión
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-[var(--mg-text-muted)]">
      Sin verificar
    </span>
  );
}

export function PrintAgentCard({ businessName, settings }) {
  const [config, setConfig] = useState(() => getPrintAgentConfig(businessId));
  const [status, setStatus] = useState('idle');
  const [agentVersion, setAgentVersion] = useState('');
  const [printers, setPrinters] = useState([]);
  const [error, setError] = useState('');
  const [waking, setWaking] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testState, setTestState] = useState(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [samePrinter, setSamePrinter] = useState(() => {
    const initial = getPrintAgentConfig(businessId);
    return !initial.kitchenPrinter || initial.kitchenPrinter === initial.customerPrinter;
  });

  const applyAutoConfigure = useCallback((printerList) => {
    const best = pickBestPrinter(printerList);
    if (!best?.name) return;
    const width = /80/.test(best.name) ? 80 : (/58/.test(best.name) ? 58 : getPrintAgentConfig(businessId).paperWidth);
    const next = savePrintAgentConfig({
      enabled: true,
      autoPrint: true,
      printCustomer: true,
      printKitchen: true,
      customerPrinter: best.name,
      kitchenPrinter: best.name,
      paperWidth: width,
    }, businessId);
    setConfig(next);
    setSamePrinter(true);
    setTestState({
      tone: 'success',
      text: `Impresora "${best.name}" configurada para los 2 cortes (Caja y Cocina).`,
    });
  }, []);

  const refresh = useCallback(async () => {
    setStatus('checking');
    setError('');
    const health = await checkPrintAgent({ retries: 2, retryDelayMs: 500 });
    if (!health.ok) {
      setStatus('error');
      setAgentVersion('');
      setError(health.error || 'No se detecta el agente.');
      setPrinters([]);
      return;
    }
    setAgentVersion(String(health.version || ''));
    try {
      const list = await listPrintAgentPrinters();
      setPrinters(list);
      setStatus('ok');
      const current = getPrintAgentConfig(businessId);
      if (current.enabled && !current.customerPrinter && list.length > 0) {
        const best = pickBestPrinter(list);
        if (best?.name) {
          const width = /80/.test(best.name) ? 80 : (/58/.test(best.name) ? 58 : current.paperWidth);
          setConfig(savePrintAgentConfig({
            customerPrinter: best.name,
            kitchenPrinter: current.kitchenPrinter || best.name,
            paperWidth: width,
          }, businessId));
        }
      }
    } catch (err) {
      setStatus('error');
      setError(err?.message || 'No se pudieron leer las impresoras.');
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (config.enabled && status === 'error') {
      refresh();
    }
  }, [config.enabled]);

  async function handleWake() {
    setWaking(true);
    setStatus('checking');
    setError('');
    try {
      const health = await wakePrintAgent();
      if (!health.ok) {
        setStatus('error');
        setAgentVersion('');
        setError(health.error || 'No se detecta el agente.');
        setPrinters([]);
        return;
      }
      setAgentVersion(String(health.version || ''));
      const list = await listPrintAgentPrinters();
      setPrinters(list);
      setStatus('ok');
    } catch (err) {
      setStatus('error');
      setError(err?.message || 'No se pudo iniciar el agente.');
    } finally {
      setWaking(false);
    }
  }

  function update(patch) {
    setConfig(savePrintAgentConfig(patch, businessId));
    setTestState(null);
  }

  async function handleTest() {
    setTesting(true);
    setTestState({ tone: 'info', text: 'Enviando ticket de prueba…' });
    try {
      const result = await printTestTickets({ businessName: businessName || 'Mi Ganancia', settings });
      if (result.ok) {
        setTestState({ tone: 'success', text: 'Ticket de prueba enviado. Revisá las impresoras.' });
      } else {
        setTestState({ tone: 'error', text: result.error || 'No se pudo imprimir la prueba.' });
      }
    } finally {
      setTesting(false);
    }
  }

  const downloadUrl = `${import.meta.env.BASE_URL || '/'}downloads/MiGananciaPrintAgent.zip`.replace(/\/{2,}/g, '/');
  const toneCls = {
    success: 'text-[var(--mg-success-text)]',
    error: 'text-[var(--mg-danger)]',
    info: 'text-[var(--mg-text-muted)]',
  };

  const hasOutdatedAgent = status === 'ok' && agentVersion && agentVersion !== LATEST_PRINT_AGENT_VERSION;

  return (
    <>
      <div className="px-4 sm:px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={status} count={printers.length} version={agentVersion} />
          <button
            type="button"
            onClick={refresh}
            disabled={status === 'checking' || waking}
            className="rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3 py-1.5 text-[11px] font-bold text-[var(--mg-text-secondary)] transition-colors active:bg-[var(--mg-bg-elevated)] disabled:opacity-60"
          >
            Verificar agente
          </button>
          {status === 'error' && (
            <button
              type="button"
              onClick={handleWake}
              disabled={waking}
              className="rounded-full bg-[var(--mg-brand)] px-3 py-1.5 text-[11px] font-black text-[var(--mg-brand-contrast)] transition-opacity active:scale-95 disabled:opacity-60"
            >
              {waking ? 'Abriendo…' : 'Abrir agente'}
            </button>
          )}
        </div>
        <p className="mt-2 text-[11px] font-medium leading-relaxed text-[var(--mg-text-muted)]">
          El agente se instala una sola vez en la PC de caja y permite mandar dos tickets
          con corte independiente: uno para el cliente y otro para la cocina.
        </p>
        {hasOutdatedAgent && (
          <div className="mt-3 rounded-xl border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-3 py-2.5">
            <p className="text-[11px] font-bold leading-relaxed text-[var(--mg-gold-text)]">
              Tenés la versión v{agentVersion} del agente. Descargá la versión v{LATEST_PRINT_AGENT_VERSION} y ejecutá <strong>install.cmd</strong> para activar la recuperación automática tras suspensión y evitar cortes fallidos.
            </p>
          </div>
        )}
        {status === 'error' && (
          <div className="mt-3 rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-3 py-2.5">
            <p className="text-[11px] font-semibold leading-relaxed text-[var(--mg-danger)]">
              {error}
            </p>
            <p className="mt-1 text-[11px] font-medium leading-relaxed text-[var(--mg-text-secondary)]">
              Si ya está instalado, tocá <strong>Abrir agente</strong>. Si aún no lo instalaste o querés actualizarlo, descargá el ZIP, descomprimilo y ejecutá <strong>install.cmd</strong> en esta PC.
            </p>
          </div>
        )}
        {status === 'ok' && printers.length === 0 && (
          <p className="mt-3 rounded-xl border border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-3 py-2.5 text-[11px] font-semibold leading-relaxed text-[var(--mg-gold-text)]">
            El agente está conectado, pero Windows no tiene impresoras instaladas.
          </p>
        )}
      </div>

      <div className="flex items-center gap-3 px-4 sm:px-5 py-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]">
          <AppIcon name="recibo" size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold leading-tight text-[var(--mg-text-primary)]">Impresión automática</p>
          <p className="mt-0.5 text-xs font-medium text-[var(--mg-text-muted)]">
            Imprime sin abrir el diálogo de Windows.
          </p>
        </div>
        <Toggle
          on={config.enabled}
          onChange={(value) => {
            if (value && !config.customerPrinter && printers.length > 0) {
              applyAutoConfigure(printers);
            } else {
              update({ enabled: value });
            }
          }}
        />
      </div>

      {status === 'ok' && printers.length > 0 && (!config.enabled || !config.customerPrinter) && (
        <div className="px-4 pb-3 sm:px-5">
          <button
            type="button"
            onClick={() => applyAutoConfigure(printers)}
            className="w-full rounded-xl border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-3.5 py-2.5 text-xs font-black text-[var(--mg-success-text)] transition-opacity hover:opacity-95"
          >
            Configurar impresora automáticamente para 2 cortes (Caja y Cocina)
          </button>
        </div>
      )}

      {config.enabled && (
        <>
          <div className="space-y-4 px-4 sm:px-5 py-4">
            <div>
              <label className="mb-1.5 block text-[11px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">
                Impresora de caja / cliente
              </label>
              {printers.length > 0 ? (
                <select
                  value={config.customerPrinter}
                  onChange={(e) => {
                    const nextPrinter = e.target.value;
                    update(samePrinter
                      ? { customerPrinter: nextPrinter, kitchenPrinter: nextPrinter }
                      : { customerPrinter: nextPrinter });
                  }}
                  className={inputCls}
                >
                  <option value="">Seleccionar impresora…</option>
                  {config.customerPrinter && !printers.some((p) => p.name === config.customerPrinter) && (
                    <option value={config.customerPrinter}>{config.customerPrinter} (guardada)</option>
                  )}
                  {printers.map((printer) => (
                    <option key={printer.name} value={printer.name}>
                      {printer.name}{printer.default ? ' (Predeterminada)' : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  value={config.customerPrinter}
                  onChange={(e) => {
                    const nextPrinter = e.target.value;
                    update(samePrinter
                      ? { customerPrinter: nextPrinter, kitchenPrinter: nextPrinter }
                      : { customerPrinter: nextPrinter });
                  }}
                  placeholder="Ej: POS-80"
                  className={inputCls}
                />
              )}
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)]/40 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-[var(--mg-text-primary)]">Usar la misma impresora para los 2 cortes</p>
                <p className="mt-0.5 text-[11px] font-medium text-[var(--mg-text-muted)]">
                  Imprime y corta primero Caja y luego Cocina en la misma impresora.
                </p>
              </div>
              <Toggle
                on={samePrinter}
                onChange={(checked) => {
                  setSamePrinter(checked);
                  if (checked) {
                    update({ printKitchen: true, kitchenPrinter: config.customerPrinter });
                  }
                }}
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-3">
                <label className="block text-[11px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">
                  {samePrinter ? 'Segundo corte (Cocina)' : 'Impresora de cocina'}
                </label>
                <button
                  type="button"
                  onClick={() => update({
                    printKitchen: !config.printKitchen,
                    ...(samePrinter && !config.printKitchen ? { kitchenPrinter: config.customerPrinter } : {}),
                  })}
                  className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wide ${
                    config.printKitchen
                      ? 'bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]'
                      : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]'
                  }`}
                >
                  {config.printKitchen ? 'Activada (2 cortes)' : 'Desactivada (1 corte)'}
                </button>
              </div>
              {!samePrinter && (
                printers.length > 0 ? (
                  <select
                    value={config.kitchenPrinter}
                    onChange={(e) => update({ kitchenPrinter: e.target.value })}
                    disabled={!config.printKitchen}
                    className={`${inputCls} disabled:opacity-50`}
                  >
                    <option value="">Usar la misma de caja</option>
                    {config.kitchenPrinter && !printers.some((p) => p.name === config.kitchenPrinter) && (
                      <option value={config.kitchenPrinter}>{config.kitchenPrinter} (guardada)</option>
                    )}
                    {printers.map((printer) => (
                      <option key={printer.name} value={printer.name}>
                        {printer.name}{printer.default ? ' (Predeterminada)' : ''}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={config.kitchenPrinter}
                    onChange={(e) => update({ kitchenPrinter: e.target.value })}
                    placeholder="Ej: COCINA-80"
                    disabled={!config.printKitchen}
                    className={`${inputCls} disabled:opacity-50`}
                  />
                )
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">
                Ancho del papel
              </label>
              <div className="grid grid-cols-2 gap-2">
                {[58, 80].map((width) => (
                  <button
                    key={width}
                    type="button"
                    onClick={() => update({ paperWidth: width })}
                    className={`rounded-xl border px-3 py-2.5 text-xs font-black transition-colors ${
                      config.paperWidth === width
                        ? 'border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]'
                        : 'border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-[var(--mg-text-muted)]'
                    }`}
                  >
                    {width} mm
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)]/40 px-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-[var(--mg-text-primary)]">Imprimir al terminar la venta</p>
                <p className="mt-0.5 text-[11px] font-medium leading-snug text-[var(--mg-text-muted)]">
                  Manda los dos tickets apenas se registra el cobro.
                </p>
              </div>
              <Toggle on={config.autoPrint} onChange={(value) => update({ autoPrint: value })} />
            </div>

            <button
              type="button"
              onClick={() => setShowAdvanced((value) => !value)}
              className="text-[11px] font-bold text-[var(--mg-text-muted)] underline underline-offset-2"
            >
              {showAdvanced ? 'Ocultar opciones avanzadas' : 'Opciones avanzadas'}
            </button>

            {showAdvanced && (
              <div className="space-y-3 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)]/40 p-3">
                <div>
                  <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">
                    Formato del ticket de caja / cliente
                  </label>
                  <select
                    value={config.customerStyle}
                    onChange={(e) => update({ customerStyle: e.target.value })}
                    className={inputCls}
                  >
                    <option value="graphic">Diseño gráfico con logo y tabla (recomendado)</option>
                    <option value="raw">Texto RAW ESC/POS clásico</option>
                    <option value="browser">Impresión del navegador solo para caja</option>
                  </select>
                  <p className="mt-1 text-[11px] font-medium leading-snug text-[var(--mg-text-muted)]">
                    Caja imprime con el diseño completo y logo; cocina se mantiene en RAW ESC/POS.
                  </p>
                </div>

                {config.customerStyle !== 'browser' && (
                  <div>
                    <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">
                      Modo impresora de caja
                    </label>
                    <select
                      value={config.customerMode}
                      onChange={(e) => update({ customerMode: e.target.value })}
                      className={inputCls}
                    >
                      <option value="raw">Raw ESC/POS (recomendado)</option>
                      <option value="driver">Driver de Windows</option>
                    </select>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.12em] text-[var(--mg-text-muted)]">
                    Modo impresora de cocina
                  </label>
                  <select
                    value={config.kitchenMode}
                    onChange={(e) => update({ kitchenMode: e.target.value })}
                    className={inputCls}
                  >
                    <option value="raw">Raw ESC/POS (recomendado)</option>
                    <option value="driver">Driver de Windows</option>
                  </select>
                  <p className="mt-1 text-[11px] font-medium leading-snug text-[var(--mg-text-muted)]">
                    Si algún ticket sale en blanco, con basura o no corta, probá el modo Driver solo en esa impresora.
                  </p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleTest}
                disabled={testing}
                className="flex-1 rounded-xl bg-[var(--mg-brand)] px-3 py-2.5 text-xs font-black text-[var(--mg-brand-contrast)] shadow-sm transition-all active:scale-95 disabled:opacity-60"
              >
                {testing ? 'Enviando…' : 'Enviar ticket de prueba'}
              </button>
              <button
                type="button"
                onClick={refresh}
                className="rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3 py-2.5 text-xs font-bold text-[var(--mg-text-secondary)] active:bg-[var(--mg-bg-elevated)]"
              >
                Actualizar
              </button>
            </div>

            {testState && (
              <p className={`text-[11px] font-semibold leading-relaxed ${toneCls[testState.tone] || toneCls.info}`}>
                {testState.text}
              </p>
            )}
          </div>
        </>
      )}

      <div className="px-4 sm:px-5 py-3">
        <a
          href={downloadUrl}
          download
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3 py-2 text-[11px] font-bold text-[var(--mg-text-secondary)] active:bg-[var(--mg-bg-elevated)]"
        >
          <AppIcon name="respaldo" size={14} /> Descargar agente para Windows (.zip)
        </a>
        <p className="mt-2 text-[10px] font-medium leading-relaxed text-[var(--mg-text-faint)]">
          La configuración de impresoras se guarda solo en este dispositivo. Chrome puede pedir
          permiso para acceder a la red local; aceptalo para conectar con el agente.
        </p>
      </div>
    </>
  );
}
