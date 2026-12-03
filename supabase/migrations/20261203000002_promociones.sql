-- Módulo de Promociones, Descuentos y Combos
--  · promotions: reglas configurables por negocio (descuento %, monto fijo,
--    lleva N paga M y combos de productos).
--  · sales.discount_total / sales.promotion_details: ahorro aplicado en la
--    venta y detalle de las promociones usadas (para reportes y tickets).
begin;

create table if not exists public.promotions (
  id uuid primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  description text not null default '',
  type text not null check (type in ('percent', 'amount', 'combo', 'bxgy')),
  scope text not null default 'product' check (scope in ('product', 'category', 'sale', 'combo')),
  target_ids jsonb not null default '[]'::jsonb,
  value numeric not null default 0,
  min_qty integer not null default 0,
  min_subtotal numeric not null default 0,
  buy_qty integer not null default 0,
  pay_qty integer not null default 0,
  components jsonb not null default '[]'::jsonb,
  combo_price numeric,
  starts_at timestamptz,
  ends_at timestamptz,
  days_of_week integer[] not null default '{}',
  start_time time,
  end_time time,
  active boolean not null default true,
  priority integer not null default 0,
  stackable boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists promotions_business_idx
  on public.promotions (business_id, active, updated_at desc);

alter table public.sales
  add column if not exists discount_total numeric not null default 0,
  add column if not exists promotion_details jsonb not null default '[]'::jsonb;

alter table public.promotions enable row level security;

drop policy if exists "miembros ven promociones" on public.promotions;
create policy "miembros ven promociones"
  on public.promotions for select
  to authenticated
  using (
    business_id in (select business_id from public.profiles where id = auth.uid())
  );

drop policy if exists "miembros crean promociones" on public.promotions;
create policy "miembros crean promociones"
  on public.promotions for insert
  to authenticated
  with check (
    business_id in (select business_id from public.profiles where id = auth.uid())
  );

drop policy if exists "miembros actualizan promociones" on public.promotions;
create policy "miembros actualizan promociones"
  on public.promotions for update
  to authenticated
  using (
    business_id in (select business_id from public.profiles where id = auth.uid())
  )
  with check (
    business_id in (select business_id from public.profiles where id = auth.uid())
  );

drop policy if exists "miembros eliminan promociones" on public.promotions;
create policy "miembros eliminan promociones"
  on public.promotions for delete
  to authenticated
  using (
    business_id in (select business_id from public.profiles where id = auth.uid())
  );

grant select, insert, update, delete on table public.promotions to authenticated;

comment on table public.promotions is 'Promociones, descuentos y combos configurables por negocio.';
comment on column public.promotions.target_ids is 'IDs de productos o nombres de categoría según el alcance.';
comment on column public.promotions.components is 'Combo: [{ productId, qty }].';
comment on column public.sales.discount_total is 'Ahorro total aplicado por promociones en la venta (Bs).';
comment on column public.sales.promotion_details is 'Detalle de promociones aplicadas: [{ id, name, type, amount }].';

commit;
