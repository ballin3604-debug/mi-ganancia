import { buildSalePrintJobs, buildTestPrintJobs } from '../utils/printTickets';
import { renderCustomerTicketImageLines } from '../utils/customerTicketImage';
import { resolveImageDataUrlForPrint } from './mediaStorage';

const AGENT_URL = 'http://127.0.0.1:17800';
const CONFIG_KEY = 'mg_print_agent_v1';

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

export function getPrintAgentConfig() {
  try {
    return normalizeConfig(JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}'));
  } catch {
    return normalizeConfig({});
  }
}

export function savePrintAgentConfig(patch) {
  const next = normalizeConfig({ ...getPrintAgentConfig(), ...(patch || {}) });
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(next));
  } catch {
    // Modo privado o almacenamiento lleno: la configuración vive solo en memoria.
  }
  try {
    window.dispatchEvent(new CustomEvent('mg-print-agent-changed', { detail: next }));
  } catch {
    // Sin CustomEvent (tests antiguos): no pasa nada.
  }
  return next;
}

async function agentFetch(path, options = {}, timeoutMs = 3000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${AGENT_URL}${path}`, {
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
      throw new Error(data?.error || `El agente respondió ${response.status}.`);
    }
    return data;
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('El agente no respondió a tiempo.');
    }
    if (err instanceof TypeError) {
      throw new Error('No se detecta el agente en esta computadora.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkPrintAgent() {
  try {
    const data = await agentFetch('/health');
    return { ok: true, ...data };
  } catch (err) {
    return { ok: false, error: err?.message || 'No se detecta el agente.' };
  }
}

export async function listPrintAgentPrinters() {
  const data = await agentFetch('/printers');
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
    }, 15000);
    const results = Array.isArray(data?.results) ? data.results : [];
    const failed = results.find((item) => !item.ok);
    return {
      ok: !!data?.ok,
      results,
      error: failed?.error || (data?.ok ? '' : 'No se pudo imprimir.'),
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'No se pudo conectar con el agente.' };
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
