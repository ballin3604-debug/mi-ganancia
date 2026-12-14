import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./mediaStorage', () => ({
  resolveImageDataUrlForPrint: vi.fn(async (url) => url),
}));

describe('printAgent service', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reintenta /health y usa localhost como respaldo si 127.0.0.1 falla por red', async () => {
    const fetchMock = vi.fn(async (url) => {
      if (String(url).startsWith('http://127.0.0.1:17800')) {
        throw new TypeError('Failed to fetch');
      }
      return {
        ok: true,
        text: async () => JSON.stringify({ ok: true, version: '1.1.0', printers: 2 }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const { checkPrintAgent, getPrintAgentStatus } = await import('./printAgent');
    const result = await checkPrintAgent({ retries: 1, retryDelayMs: 1 });

    expect(result.ok).toBe(true);
    expect(result.version).toBe('1.1.0');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain('127.0.0.1:17800/health');
    expect(String(fetchMock.mock.calls[1][0])).toContain('localhost:17800/health');
    expect(getPrintAgentStatus().status).toBe('ok');
  });

  it('reintenta POST /print si falla por error de conexión pero NO si responde error HTTP', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        throw new TypeError('Connection refused');
      }
      return {
        ok: true,
        text: async () => JSON.stringify({ ok: true, results: [{ ok: true }] }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const { sendPrintJobs } = await import('./printAgent');
    const okRes = await sendPrintJobs([{ printer: 'POS-58', lines: [{ type: 'text', text: 'Hola' }] }]);
    expect(okRes.ok).toBe(true);
    expect(calls).toBe(2);

    const httpErrMock = vi.fn(async () => ({
      ok: false,
      status: 500,
      text: async () => JSON.stringify({ ok: false, error: 'Spooler ocupado' }),
    }));
    vi.stubGlobal('fetch', httpErrMock);

    const errRes = await sendPrintJobs([{ printer: 'POS-58', lines: [{ type: 'text', text: 'Hola' }] }]);
    expect(errRes.ok).toBe(false);
    expect(errRes.error).toContain('Spooler ocupado');
    expect(httpErrMock).toHaveBeenCalledTimes(1);
  });

  it('busca el agente automáticamente al iniciar el monitor en escritorio', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      text: async () => JSON.stringify({ ok: true, version: '1.1.0', printers: 1 }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    const { savePrintAgentConfig, startPrintAgentMonitor, subscribePrintAgentStatus } = await import('./printAgent');
    savePrintAgentConfig({ enabled: true });

    const seen = [];
    const unsub = subscribePrintAgentStatus((state) => seen.push(state.status));
    const stop = startPrintAgentMonitor({ isDesktop: true });

    await vi.waitFor(() => {
      expect(seen).toContain('ok');
    });

    stop();
    unsub();
    expect(fetchMock).toHaveBeenCalled();
  });
});
