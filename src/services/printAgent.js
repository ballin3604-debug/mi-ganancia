import { buildSalePrintJobs, buildTestPrintJobs } from '../utils/printTickets';
import { renderCustomerTicketImageLines } from '../utils/customerTicketImage';
import { resolveImageDataUrlForPrint } from './mediaStorage';

const AGENT_HOSTS = ['http://127.0.0.1:17800', 'http://localhost:17800'];
const CONFIG_KEY = 'mg_print_agent_v1';

function resolveConfigBusinessId(businessId) {
  if (businessId) return String(businessId);
  try { return localStorage.getItem('mg_last_business_id') || null; } catch { return null; }
}
function configKey(businessId) {
  const id = resolveConfigBusinessId(businessId);
  return id ? `${CONFIG_KEY}:${id}` : CONFIG_KEY;
}
function readConfigRaw(businessId) {
  const key = configKey(businessId);
  const raw = localStorage.getItem(key);
  if (raw != null) return raw;
  const id = resolveConfigBusinessId(businessId);
  if (!id) return localStorage.getItem(CONFIG_KEY);
  const legacy = localStorage.getItem(CONFIG_KEY);
  if (legacy == null) return null;
  const last = resolveConfigBusinessId(null);
  if (last && last !== String(id)) return null;
  try {
    localStorage.setItem(key, legacy);
    localStorage.removeItem(CONFIG_KEY);
  } catch {}
  return legacy;
}

export const LATEST_PRINT_AGENT_VERSION = '1.1.0';
export const PRINT_AGENT_WAKE_URL = 'miganancia-print://start';

export const PRINT_AGENT_DEFAULTS = {
  enabled: false,
  autoPrint: true,
  customerPrinter: '',
  kitchenPrinter: '',
  printCustomer: true,
  printKitchen: true,
  paperWidth: 58,
  mode: 'raw',
  customerStyle: 'graphic',
  customerMode: 'raw',
  kitchenMode: 'raw',
};

let preferredHost = AGENT_HOSTS[0];

const statusListeners = new Set();
let statusState = {
  status: 'idle',
  version: '',
  printersCount: 0,
  error: '',
  lastCheckedAt: 0,
  waking: false,
};
let inflightRefresh = null;

function emitStatus(patch) {
  statusState = { ...statusState, ...patch };
  statusListeners.forEach((listener) => {
    try {
      listener(statusState);
    } catch {
      // Ignorar errores de suscriptores individuales
    }
  });
  return statusState;
}

export function getPrintAgentStatus() {
  return statusState;
}

export function subscribePrintAgentStatus(listener) {
  if (typeof listener !== 'function') return () => {};
  statusListeners.add(listener);
  return () => statusListeners.delete(listener);
}

function normalizeConfig(value) {
  const raw = value && typeof value === 'object' ? value : {};
  const config = { ...PRINT_AGENT_DEFAULTS, ...raw };
  config.paperWidth = config.paperWidth === 80 ? 80 : 58;
  config.mode = config.mode === 'driver' ? 'driver' : 'raw';
  config.customerStyle = ['graphic', 'raw', 'browser'].includes(config.customerStyle)
    ? config.customerStyle
    : 'graphic';
  config.customerMode = raw.customerMode === 'driver'
    ? 'driver'
    : (raw.customerMode === 'raw' ? 'raw' : config.mode);
  config.kitchenMode = raw.kitchenMode === 'driver'
    ? 'driver'
    : (raw.kitchenMode === 'raw' ? 'raw' : config.mode);
  config.enabled = !!config.enabled;
  config.autoPrint = !!config.autoPrint;
  config.printCustomer = !!config.printCustomer;
  config.printKitchen = !!config.printKitchen;
  config.customerPrinter = String(config.customerPrinter || '');
  config.kitchenPrinter = String(config.kitchenPrinter || '');
  return config;
}

export function getPrintAgentConfig(businessId) {
  try {
    return normalizeConfig(JSON.parse(readConfigRaw(businessId) || '{}'));
  } catch {
    return normalizeConfig({});
  }
}

export function savePrintAgentConfig(patch, businessId) {
  const next = normalizeConfig({ ...getPrintAgentConfig(businessId), ...(patch || {}) });
  try {
    localStorage.setItem(configKey(businessId), JSON.stringify(next));
  } catch {
    // Modo privado o almacenamiento lleno: la configuracion vive solo en memoria.
  }
  try {
    window.dispatchEvent(new CustomEvent('mg-print-agent-changed', { detail: next }));
  } catch {
    // Sin CustomEvent (tests antiguos): no pasa nada.
  }
  return next;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function orderedHosts() {
  const alt = AGENT_HOSTS.filter((host) => host !== preferredHost);
  return [preferredHost, ...alt];
}

async function singleHostFetch(host, path, options = {}, timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${host}${path}`, {
      cache: 'no-store',
      ...options,
      signal: controller.signal,
      targetAddressSpace: 'loopback',
    });
    const text = await response.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }
    if (!response.ok) {
      const httpErr = new Error(data?.error || `El agente respondió ${response.status}.`);
      httpErr.httpStatus = response.status;
      throw httpErr;
    }
    preferredHost = host;
    return data;
  } catch (err) {
    if (err?.name === 'AbortError') {
      const timeoutErr = new Error('El agente no respondió a tiempo.');
      timeoutErr.isTimeout = true;
      throw timeoutErr;
    }
    if (err instanceof TypeError) {
      const netErr = new Error('No se detecta el agente en esta computadora.');
      netErr.isNetworkError = true;
      throw netErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function agentFetch(path, options = {}, {
  timeoutMs = 5000,
  retries = 1,
  retryDelayMs = 450,
  retryOnTimeout = false,
} = {}) {
  const hosts = orderedHosts();
  let lastError = null;
  const maxAttempts = Math.max(1, retries);

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    for (let i = 0; i < hosts.length; i++) {
      try {
        return await singleHostFetch(hosts[i], path, options, timeoutMs);
      } catch (err) {
        lastError = err;
        if (!err?.isNetworkError) {
          break;
        }
      }
    }

    const canRetry = lastError?.isNetworkError || (retryOnTimeout && lastError?.isTimeout);
    if (!canRetry || attempt + 1 >= maxAttempts) {
      throw lastError;
    }
    await delay(retryDelayMs * (attempt + 1));
  }

  throw lastError;
}

export async function checkPrintAgent({ retries = 2, retryDelayMs = 500, timeoutMs = 5000 } = {}) {
  try {
    const data = await agentFetch('/health', {}, {
      timeoutMs,
      retries,
      retryDelayMs,
      retryOnTimeout: true,
    });
    const result = { ok: true, ...data };
    emitStatus({
      status: 'ok',
      version: String(data?.version || ''),
      printersCount: Number(data?.printers || 0),
      error: '',
      lastCheckedAt: Date.now(),
      waking: false,
    });
    return result;
  } catch (err) {
    const errorMessage = err?.message || 'No se detecta el agente.';
    emitStatus({
      status: 'error',
      error: errorMessage,
      lastCheckedAt: Date.now(),
    });
    return { ok: false, error: errorMessage };
  }
}

export function refreshPrintAgentStatus({ retries = 2, retryDelayMs = 600, silent = false } = {}) {
  if (inflightRefresh) return inflightRefresh;
  if (!silent && statusState.status !== 'ok') {
    emitStatus({ status: 'checking', error: '' });
  }
  inflightRefresh = checkPrintAgent({ retries, retryDelayMs })
    .finally(() => {
      inflightRefresh = null;
    });
  return inflightRefresh;
}

export async function wakePrintAgent({ maxWaitMs = 7000 } = {}) {
  emitStatus({ status: 'checking', waking: true, error: '' });

  try {
    if (typeof document !== 'undefined' && document.body) {
      const iframe = document.createElement('iframe');
      iframe.style.display = 'none';
      iframe.src = PRINT_AGENT_WAKE_URL;
      document.body.appendChild(iframe);
      setTimeout(() => {
        try { iframe.remove(); } catch {}
      }, 1500);
    } else if (typeof window !== 'undefined') {
      window.location.href = PRINT_AGENT_WAKE_URL;
    }
  } catch {
    // Algunos navegadores bloquean el iframe; el polling igual detectará si el usuario lo abre.
  }

  const deadline = Date.now() + maxWaitMs;
  let lastResult = { ok: false, error: 'No se detecta el agente en esta computadora.' };

  while (Date.now() < deadline) {
    await delay(900);
    lastResult = await checkPrintAgent({ retries: 1, timeoutMs: 2500 });
    if (lastResult.ok) {
      emitStatus({ waking: false });
      return lastResult;
    }
  }

  emitStatus({ waking: false, status: 'error', error: lastResult.error });
  return lastResult;
}

let monitorConsumers = 0;
let monitorCleanup = null;

export function startPrintAgentMonitor({ isDesktop = true } = {}) {
  if (!isDesktop || typeof window === 'undefined') {
    return () => {};
  }

  monitorConsumers += 1;
  if (monitorConsumers === 1) {
    let pollTimer = null;
    let lastFocusCheckAt = 0;

    const clearPoll = () => {
      if (pollTimer) {
        clearTimeout(pollTimer);
        pollTimer = null;
      }
    };

    const scheduleNext = () => {
      clearPoll();
      const cfg = getPrintAgentConfig();
      if (!cfg.enabled) return;
      const intervalMs = statusState.status === 'ok' ? 120000 : 20000;
      pollTimer = setTimeout(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
          scheduleNext();
          return;
        }
        runCheck({ retries: 1, silent: true });
      }, intervalMs);
    };

    const runCheck = ({ retries = 2, retryDelayMs = 700, silent = false } = {}) => {
      clearPoll();
      refreshPrintAgentStatus({ retries, retryDelayMs, silent })
        .finally(() => {
          scheduleNext();
        });
    };

    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      const cfg = getPrintAgentConfig();
      if (!cfg.enabled) return;
      if (Date.now() - lastFocusCheckAt < 8000 && statusState.status === 'ok') return;
      lastFocusCheckAt = Date.now();
      runCheck({ retries: 2, retryDelayMs: 500, silent: statusState.status === 'ok' });
    };

    const handleFocus = () => {
      const cfg = getPrintAgentConfig();
      if (!cfg.enabled) return;
      if (statusState.status === 'ok' && Date.now() - lastFocusCheckAt < 15000) return;
      lastFocusCheckAt = Date.now();
      runCheck({ retries: 2, retryDelayMs: 500, silent: statusState.status === 'ok' });
    };

    const handleOnline = () => {
      const cfg = getPrintAgentConfig();
      if (!cfg.enabled) return;
      runCheck({ retries: 2, retryDelayMs: 600, silent: true });
    };

    const handleConfigChanged = (event) => {
      const next = event?.detail || getPrintAgentConfig();
      if (next.enabled) {
        runCheck({ retries: 2, retryDelayMs: 500, silent: false });
      } else {
        clearPoll();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);
    window.addEventListener('mg-print-agent-changed', handleConfigChanged);

    const initialConfig = getPrintAgentConfig();
    if (initialConfig.enabled) {
      runCheck({ retries: 3, retryDelayMs: 900, silent: false });
    } else {
      refreshPrintAgentStatus({ retries: 1, retryDelayMs: 400, silent: true });
    }

    monitorCleanup = () => {
      clearPoll();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('mg-print-agent-changed', handleConfigChanged);
    };
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    monitorConsumers = Math.max(0, monitorConsumers - 1);
    if (monitorConsumers === 0 && monitorCleanup) {
      monitorCleanup();
      monitorCleanup = null;
    }
  };
}

export async function listPrintAgentPrinters() {
  const data = await agentFetch('/printers', {}, {
    timeoutMs: 8000,
    retries: 2,
    retryDelayMs: 500,
    retryOnTimeout: true,
  });
  return Array.isArray(data?.printers) ? data.printers : [];
}

async function preparePrintJobs(jobs) {
  const imageCache = new Map();
  return Promise.all(jobs.map(async (job) => {
    if (!Array.isArray(job?.lines)) return job;
    const lines = await Promise.all(job.lines.map(async (line) => {
      if (line?.type !== 'image' || typeof line.data !== 'string' || !/^https?:\/\//i.test(line.data)) {
        return line;
      }
      if (!imageCache.has(line.data)) {
        imageCache.set(line.data, resolveImageDataUrlForPrint(line.data));
      }
      const resolved = await imageCache.get(line.data);
      return { ...line, data: resolved };
    }));
    return { ...job, lines };
  }));
}

export async function sendPrintJobs(jobs, { dryRun = false } = {}) {
  if (!Array.isArray(jobs) || jobs.length === 0) {
    return { ok: false, skipped: true, error: 'No hay impresoras configuradas.' };
  }
  try {
    const preparedJobs = await preparePrintJobs(jobs);
    const data = await agentFetch('/print', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dryRun, jobs: preparedJobs }),
    }, {
      timeoutMs: 25000,
      retries: 2,
      retryDelayMs: 450,
      retryOnTimeout: false,
    });
    const results = Array.isArray(data?.results) ? data.results : [];
    const failed = results.find((item) => !item.ok);
    emitStatus({
      status: 'ok',
      error: '',
      lastCheckedAt: Date.now(),
    });
    return {
      ok: !!data?.ok,
      results,
      error: failed?.error || (data?.ok ? '' : 'No se pudo imprimir.'),
    };
  } catch (err) {
    const errorMessage = err?.message || 'No se pudo conectar con el agente.';
    if (err?.isNetworkError || err?.isTimeout) {
      emitStatus({
        status: 'error',
        error: errorMessage,
        lastCheckedAt: Date.now(),
      });
    }
    return { ok: false, error: errorMessage };
  }
}

export async function printSaleTickets({ business, settings, sale, items, saleNumber }) {
  const config = getPrintAgentConfig();
  if (!config.enabled) {
    return { ok: false, skipped: true, error: 'La impresión automática está desactivada.' };
  }

  let customerLinesOverride = null;
  if (config.customerStyle === 'graphic' && config.printCustomer && config.customerPrinter) {
    try {
      customerLinesOverride = await renderCustomerTicketImageLines({
        business,
        settings,
        sale,
        items,
        saleNumber,
        paperWidth: config.paperWidth,
      });
    } catch {
      customerLinesOverride = null;
    }
  }

  const jobs = buildSalePrintJobs({
    business,
    settings,
    sale,
    items,
    saleNumber,
    config,
    customerLinesOverride,
  });

  if (config.customerStyle === 'browser') {
    if (jobs.length === 0) {
      return { ok: true, jobs: 0, printCustomerInBrowser: true };
    }
    const result = await sendPrintJobs(jobs);
    return { ...result, jobs: jobs.length, printCustomerInBrowser: true };
  }

  if (jobs.length === 0) {
    return { ok: false, skipped: true, error: 'No hay impresoras configuradas.' };
  }
  const result = await sendPrintJobs(jobs);
  return { ...result, jobs: jobs.length };
}

export async function printTestTickets({ businessName, settings }) {
  const config = getPrintAgentConfig();
  let customerLinesOverride = null;
  if (config.customerStyle === 'graphic' && config.customerPrinter) {
    try {
      customerLinesOverride = await renderCustomerTicketImageLines({
        business: { name: businessName || 'Mi Ganancia' },
        settings: settings || {},
        sale: {
          id: 'TEST-0001',
          total: 60,
          date: new Date(),
          clientName: 'Mesa · Sala Comedor — Cliente Prueba',
          clientNit: '0',
          sellerName: 'Caja',
          paymentMethod: 'cash',
          restaurantMode: true,
          isReprint: true,
        },
        items: [
          { quantity: 1, productName: 'PEDIDO DE PRUEBA', presentation: 'Plato', price: 60, subtotal: 60 },
        ],
        saleNumber: 1,
        paperWidth: config.paperWidth,
      });
    } catch {
      customerLinesOverride = null;
    }
  }
  const jobs = buildTestPrintJobs({ businessName, config, customerLinesOverride });
  if (jobs.length === 0) {
    return { ok: false, skipped: true, error: 'Configurá al menos una impresora.' };
  }
  return sendPrintJobs(jobs);
}
