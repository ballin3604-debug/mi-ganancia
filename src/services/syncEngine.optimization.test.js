import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, generateUUID } from './localDb';

const mockState = vi.hoisted(() => ({
  uploads: [],
  inserts: [],
  upserts: [],
  updates: [],
  queries: [],
  realtimeStatusCb: null,
  storageFail: false,
  settingsRow: null,
}));

vi.mock('../config/environment', () => ({
  SUPABASE_URL: 'https://local-test.invalid',
  SUPABASE_ANON_KEY: 'synthetic-key',
}));

vi.mock('./supabaseClient', () => {
  const client = {
    storage: {
      from: vi.fn((bucket) => ({
        upload: vi.fn(async (path, blob) => {
          if (mockState.storageFail) return { error: new Error('storage unavailable') };
          mockState.uploads.push({ bucket, path, size: blob.size, type: blob.type });
          return { data: { path }, error: null };
        }),
        getPublicUrl: vi.fn((path) => ({
          data: { publicUrl: `https://local-test.invalid/storage/v1/object/public/${bucket}/${path}` },
        })),
      })),
    },
    channel: vi.fn(() => {
      const ch = {
        on: vi.fn(() => ch),
        subscribe: vi.fn((cb) => {
          mockState.realtimeStatusCb = cb;
          return ch;
        }),
      };
      return ch;
    }),
    removeChannel: vi.fn(),
    from: vi.fn((table) => {
      const filters = [];
      let selectedCols = '*';
      const query = {
        select: vi.fn((cols = '*') => {
          selectedCols = cols;
          return query;
        }),
        eq: vi.fn((col, val) => {
          filters.push({ op: 'eq', col, val });
          return query;
        }),
        gt: vi.fn((col, val) => {
          filters.push({ op: 'gt', col, val });
          return query;
        }),
        gte: vi.fn((col, val) => {
          filters.push({ op: 'gte', col, val });
          return query;
        }),
        in: vi.fn(() => query),
        order: vi.fn(() => query),
        limit: vi.fn(async () => {
          mockState.queries.push({ table, selectedCols, filters: [...filters] });
          return { data: [], error: null };
        }),
        range: vi.fn(async () => {
          mockState.queries.push({ table, selectedCols, filters: [...filters] });
          return { data: [], error: null };
        }),
        maybeSingle: vi.fn(async () => {
          mockState.queries.push({ table, selectedCols, filters: [...filters] });
          if (table === 'business_settings') {
            const hasGt = filters.some((f) => f.op === 'gt' && f.col === 'updated_at');
            if (hasGt) return { data: null, error: null };
            return { data: mockState.settingsRow, error: null };
          }
          return { data: null, error: null };
        }),
        insert: vi.fn(async (body) => {
          mockState.inserts.push({ table, body });
          return { error: null };
        }),
        upsert: vi.fn(async (body) => {
          mockState.upserts.push({ table, body });
          return { error: null };
        }),
        update: vi.fn((body) => ({
          eq: vi.fn(async () => {
            mockState.updates.push({ table, body });
            return { error: null };
          }),
        })),
      };
      return query;
    }),
  };

  return {
    supabase: client,
    isSupabaseConfigured: true,
    supabaseConfigError: '',
    assertSupabase: () => client,
  };
});

const { buildOutboxOp, initializeSyncEngine, syncCacheFromServer, triggerSync } = await import('./syncEngine');
const { dataUrlToBlob, uploadDataUrlToStorage } = await import('./mediaStorage');
const { sendPrintJobs } = await import('./printAgent');

const TINY_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('optimizaciones de tráfico, storage y polling', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mockState.uploads = [];
    mockState.inserts = [];
    mockState.upserts = [];
    mockState.updates = [];
    mockState.queries = [];
    mockState.realtimeStatusCb = null;
    mockState.storageFail = false;
    mockState.settingsRow = null;
    await db.delete();
    await db.open();
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200 })));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sube data URLs de productos y ajustes a Storage al sincronizar y actualiza Dexie', async () => {
    const businessId = generateUUID();
    const productId = generateUUID();
    const now = new Date().toISOString();

    await db.products.put({
      id: productId,
      business_id: businessId,
      name: 'Plato Especial',
      price: 35,
      stock: 10,
      image_url: TINY_PNG_DATA_URL,
      updated_at: now,
    });
    await db.business_settings.put({
      business_id: businessId,
      logo_data: TINY_PNG_DATA_URL,
      qr_data: TINY_PNG_DATA_URL,
      updated_at: now,
    });

    await db.pending_operations.bulkAdd([
      buildOutboxOp('ADD_PRODUCT', {
        id: productId,
        business_id: businessId,
        name: 'Plato Especial',
        price: 35,
        stock: 10,
        image_url: TINY_PNG_DATA_URL,
      }, businessId),
      buildOutboxOp('SAVE_BUSINESS_SETTINGS', {
        business_id: businessId,
        slogan: 'Rico',
        logo_data: TINY_PNG_DATA_URL,
        qr_data: TINY_PNG_DATA_URL,
        updated_at: now,
      }, businessId),
    ]);

    await triggerSync(businessId);

    expect(mockState.uploads.length).toBe(3);
    expect(mockState.uploads.map((u) => u.path)).toEqual([
      `products/${businessId}/${productId}.png`,
      `business/${businessId}/logo.png`,
      `business/${businessId}/qr.png`,
    ]);

    const productInsert = mockState.inserts.find((i) => i.table === 'products');
    expect(productInsert.body.image_url).toMatch(/^https:\/\/local-test\.invalid\/storage\/v1\/object\/public\/product-images\/products\//);

    const settingsUpsert = mockState.upserts.find((u) => u.table === 'business_settings');
    expect(settingsUpsert.body.logo_data).toMatch(/^https:\/\/local-test\.invalid\/storage\/v1\/object\/public\/product-images\/business\//);
    expect(settingsUpsert.body.qr_data).toMatch(/^https:\/\/local-test\.invalid\/storage\/v1\/object\/public\/product-images\/business\//);

    const cachedProduct = await db.products.get(productId);
    expect(cachedProduct.image_url).toBe(productInsert.body.image_url);
  });

  it('mantiene el respaldo Base64 sin trabar la cola si Storage falla', async () => {
    mockState.storageFail = true;
    const businessId = generateUUID();
    const productId = generateUUID();

    await db.pending_operations.add(
      buildOutboxOp('ADD_PRODUCT', {
        id: productId,
        business_id: businessId,
        name: 'Producto Offline',
        price: 10,
        stock: 5,
        image_url: TINY_PNG_DATA_URL,
      }, businessId)
    );

    await triggerSync(businessId);

    const productInsert = mockState.inserts.find((i) => i.table === 'products');
    expect(productInsert.body.image_url).toBe(TINY_PNG_DATA_URL);
    expect(await db.pending_operations.count()).toBe(0);
  });

  it('usa filtro incremental gt(updated_at) para business_settings y cajas después de la primera carga', async () => {
    const businessId = generateUUID();
    const ts = '2026-12-07T01:00:00.000Z';
    mockState.settingsRow = {
      business_id: businessId,
      slogan: 'Test',
      logo_data: '',
      qr_data: '',
      sector_config: {},
      updated_at: ts,
    };

    await db.sync_state.put({
      business_id: businessId,
      full_at: new Date().toISOString(),
      cash_arqueos: ts,
      cash_sessions: ts,
      deleted_sales: ts,
      sale_changes: ts,
      transfers: ts,
      local_cashiers: ts,
      business_settings: ts,
    });
    await db.business_settings.put({
      ...mockState.settingsRow,
      _fullySynced: true,
    });

    await syncCacheFromServer(businessId, { skipOnlineCheck: true });

    const settingsQueries = mockState.queries.filter((q) => q.table === 'business_settings');
    expect(settingsQueries.length).toBe(1);
    expect(settingsQueries[0].filters).toEqual(
      expect.arrayContaining([{ op: 'gt', col: 'updated_at', val: ts }])
    );

    const arqueoQueries = mockState.queries.filter((q) => q.table === 'cash_arqueos');
    expect(arqueoQueries[0].filters).toEqual(
      expect.arrayContaining([{ op: 'gt', col: 'closed_at', val: ts }])
    );

    const sessionQueries = mockState.queries.filter((q) => q.table === 'cash_sessions');
    expect(sessionQueries[0].filters).toEqual(
      expect.arrayContaining([{ op: 'gt', col: 'updated_at', val: ts }])
    );
  });

  it('reduce el polling en vivo cuando Realtime está SUBSCRIBED y evita HEAD pings duplicados', async () => {
    vi.useFakeTimers();
    const businessId = generateUUID();
    const fetchSpy = vi.fn(async () => ({ ok: true, status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);

    const cleanup = await initializeSyncEngine(businessId);
    try {
      await vi.advanceTimersByTimeAsync(500);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      mockState.realtimeStatusCb?.('SUBSCRIBED');
      fetchSpy.mockClear();
      mockState.queries = [];

      await vi.advanceTimersByTimeAsync(45000);
      const salesLiveQueries = mockState.queries.filter((q) => q.table === 'sales');
      expect(salesLiveQueries.length).toBe(0);
      expect(fetchSpy).toHaveBeenCalledTimes(0);

      await vi.advanceTimersByTimeAsync(20000);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      cleanup();
    }
  });

  it('convierte blobs y resuelve URLs HTTP a data URL antes de imprimir en printAgent', async () => {
    const blob = dataUrlToBlob(TINY_PNG_DATA_URL);
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('image/png');

    const imgUrl = 'https://local-test.invalid/storage/v1/object/public/product-images/business/b1/logo.png';
    const fetchMock = vi.fn(async (url) => {
      if (url === imgUrl) {
        return {
          ok: true,
          blob: async () => blob,
        };
      }
      return {
        ok: true,
        text: async () => JSON.stringify({ ok: true, results: [{ ok: true }] }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await sendPrintJobs([{
      printer: 'POS-58',
      lines: [{ type: 'image', data: imgUrl, width: 120 }],
    }]);

    expect(res.ok).toBe(true);
    const printCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/print'));
    const sentBody = JSON.parse(printCall[1].body);
    expect(sentBody.jobs[0].lines[0].data).toMatch(/^data:image\/png;base64,/);

    const uploaded = await uploadDataUrlToStorage(TINY_PNG_DATA_URL, 'products/b1/p1');
    expect(uploaded).toMatch(/^https:\/\/local-test\.invalid\/storage\/v1\/object\/public\/product-images\/products\/b1\/p1\.png\?v=/);
  });
});
