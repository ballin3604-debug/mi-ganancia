import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from './localDb';

const mockState = vi.hoisted(() => ({
  handlers: [],
  channels: [],
  serverSales: [],
  serverItems: [],
}));

function makeSelectBuilder(table) {
  let rows = [];
  const builder = {
    eq: vi.fn(() => builder),
    gte: vi.fn(() => builder),
    in: vi.fn(() => builder),
    order: vi.fn(() => builder),
    range: vi.fn(async () => {
      if (table === 'sales') rows = [...mockState.serverSales];
      else if (table === 'sale_items') rows = [...mockState.serverItems];
      else rows = [];
      return { data: rows, error: null };
    }),
  };
  return builder;
}

vi.mock('../config/environment', () => ({
  SUPABASE_URL: 'https://local-test.invalid',
  SUPABASE_ANON_KEY: 'synthetic-key',
}));

vi.mock('./supabaseClient', () => {
  const client = {
    channel: vi.fn((name) => {
      const ch = {
        name,
        on: vi.fn((type, filter, cb) => {
          mockState.handlers.push({ type, filter, cb });
          return ch;
        }),
        subscribe: vi.fn(() => ch),
      };
      mockState.channels.push(ch);
      return ch;
    }),
    removeChannel: vi.fn(),
    from: vi.fn((table) => ({
      select: vi.fn(() => makeSelectBuilder(table)),
    })),
  };
  return {
    supabase: client,
    isSupabaseConfigured: true,
    supabaseConfigError: '',
    assertSupabase: () => client,
  };
});

const { subscribeBusinessRealtime, syncLiveSalesFromServer } = await import('./syncEngine');

describe('syncEngine realtime live sales', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mockState.handlers = [];
    mockState.channels = [];
    mockState.serverSales = [];
    mockState.serverItems = [];
    await db.delete();
    await db.open();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('suscribe tablas de ventas/caja por negocio y sincroniza al instante ante eventos realtime', async () => {
    const businessId = 'biz-rt-1';
    const receivedEvents = [];
    const onSynced = (e) => receivedEvents.push(e.detail?.businessId);
    window.addEventListener('tuganancia-cache-synced', onSynced);

    const unsubscribe = subscribeBusinessRealtime(businessId);
    const subscribedTables = mockState.handlers.map((h) => h.filter.table);
    expect(subscribedTables).toEqual(
      expect.arrayContaining(['sales', 'sale_changes', 'cash_sessions', 'cash_arqueos', 'deleted_sales'])
    );

    const nowIso = new Date().toISOString();
    mockState.serverSales = [
      {
        id: 'sale-cashier-1',
        business_id: businessId,
        client_name: 'Para llevar',
        seller_name: 'Ana Cajera',
        payment_method: 'cash',
        total: 54,
        item_count: 2,
        status: 'completed',
        created_at: nowIso,
      },
    ];
    mockState.serverItems = [
      {
        id: 'item-1',
        sale_id: 'sale-cashier-1',
        product_id: 'prod-1',
        product_name: 'Alitas Crispy',
        quantity: 2,
        price: 27,
        subtotal: 54,
      },
    ];

    const salesHandler = mockState.handlers.find((h) => h.filter.table === 'sales');
    salesHandler.cb({ eventType: 'INSERT', new: mockState.serverSales[0] });

    await vi.waitFor(async () => {
      const cachedSales = await db.sales.where('business_id').equals(businessId).toArray();
      expect(cachedSales).toHaveLength(1);
    }, { timeout: 3000 });

    const cachedSales = await db.sales.where('business_id').equals(businessId).toArray();
    const cachedItems = await db.sale_items.where('business_id').equals(businessId).toArray();
    expect(cachedSales).toHaveLength(1);
    expect(cachedSales[0].client_name).toBe('Para llevar');
    expect(cachedSales[0].seller_name).toBe('Ana Cajera');
    expect(cachedItems).toHaveLength(1);
    expect(cachedItems[0].product_name).toBe('Alitas Crispy');
    // El evento se emite al terminar toda la sincronización (arqueos, sesiones
    // y bitácora incluidos), no apenas se escribe la venta en caché.
    await vi.waitFor(() => {
      expect(receivedEvents).toContain(businessId);
    }, { timeout: 3000 });

    await syncLiveSalesFromServer(businessId);
    expect((await db.sales.where('business_id').equals(businessId).toArray())).toHaveLength(1);

    unsubscribe();
    window.removeEventListener('tuganancia-cache-synced', onSynced);
  });
});
