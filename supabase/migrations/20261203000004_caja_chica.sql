-- Caja chica: gastos menores con concepto y monto.
-- Puede usarse para compras de proforma o gastos varios.
begin;

create table if not exists public.caja_chica (
  id uuid primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  concept text not null,
  amount numeric not null default 0,
  type text not null default 'varios' check (type in ('varios', 'proforma')),
  reference text not null default '',
  notes text not null default '',
  created_by text,
  created_at timestamptz not null default now()
);

create index if not exists caja_chica_business_created_idx
  on public.caja_chica (business_id, created_at desc);

alter table public.caja_chica enable row level security;

drop policy if exists "miembros ven caja chica" on public.caja_chica;
create policy "miembros ven caja chica"
  on public.caja_chica for select
  to authenticated
  using (
    business_id in (select business_id from public.profiles where id = auth.uid())
  );

drop policy if exists "miembros crean caja chica" on public.caja_chica;
create policy "miembros crean caja chica"
  on public.caja_chica for insert
  to authenticated
  with check (
    business_id in (select business_id from public.profiles where id = auth.uid())
  );

drop policy if exists "miembros eliminan caja chica" on public.caja_chica;
create policy "miembros eliminan caja chica"
  on public.caja_chica for delete
  to authenticated
  using (
    business_id in (select business_id from public.profiles where id = auth.uid())
  );

grant select, insert, delete on table public.caja_chica to authenticated;

comment on table public.caja_chica is 'Gastos menores de caja chica: concepto, monto y tipo (proforma o varios).';

create or replace function public.reset_business_operations(
  p_business_id uuid,
  p_new_join_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_biz record;
  v_join_code text;
  v_i integer;
  v_reset_token text := ((extract(epoch from clock_timestamp()) * 1000)::bigint)::text;
  v_has_expires boolean := false;
  v_has_owner_code boolean := false;
begin
  if p_business_id is null then
    raise exception 'Falta el ID del negocio.';
  end if;

  if v_uid is null then
    raise exception 'Sesión requerida para reiniciar el negocio.';
  end if;

  select id, name, owner_id
    into v_biz
    from public.businesses
   where id = p_business_id;

  if not found then
    raise exception 'Negocio no encontrado.';
  end if;

  if not (
    v_uid = public.admin_uid()
    or v_biz.owner_id = v_uid
    or exists (
      select 1
        from public.profiles p
       where p.id = v_uid
         and p.business_id = p_business_id
         and p.role = 'owner'
         and (p.status is null or p.status = 'active')
    )
  ) then
    raise exception 'No autorizado para reiniciar este negocio.';
  end if;

  if to_regclass('public.sale_changes') is not null then
    execute 'delete from public.sale_changes where business_id = $1' using p_business_id;
  end if;

  if to_regclass('public.sale_items') is not null and to_regclass('public.sales') is not null then
    execute 'delete from public.sale_items where sale_id in (select id from public.sales where business_id = $1)' using p_business_id;
  end if;

  if to_regclass('public.debts') is not null then
    execute 'delete from public.debts where business_id = $1' using p_business_id;
  end if;

  if to_regclass('public.stock_alerts') is not null then
    execute 'delete from public.stock_alerts where business_id = $1' using p_business_id;
  end if;

  if to_regclass('public.sales') is not null then
    execute 'delete from public.sales where business_id = $1' using p_business_id;
  end if;

  if to_regclass('public.deleted_sales') is not null then
    execute 'delete from public.deleted_sales where business_id = $1' using p_business_id;
  end if;

  if to_regclass('public.cash_arqueos') is not null then
    execute 'delete from public.cash_arqueos where business_id = $1' using p_business_id;
  end if;

  if to_regclass('public.cash_sessions') is not null then
    execute 'delete from public.cash_sessions where business_id = $1' using p_business_id;
  end if;

  if to_regclass('public.purchase_price_alerts') is not null then
    execute 'delete from public.purchase_price_alerts where business_id = $1' using p_business_id;
  end if;

  if to_regclass('public.supply_replenishments') is not null then
    execute 'delete from public.supply_replenishments where business_id = $1' using p_business_id;
  end if;

  if to_regclass('public.replenishments') is not null then
    execute 'delete from public.replenishments where business_id = $1' using p_business_id;
  end if;

  if to_regclass('public.caja_chica') is not null then
    execute 'delete from public.caja_chica where business_id = $1' using p_business_id;
  end if;

  if to_regclass('public.expenses') is not null then
    execute 'delete from public.expenses where business_id = $1' using p_business_id;
  end if;

  if to_regclass('public.transfers') is not null then
    execute 'delete from public.transfers where business_id = $1' using p_business_id;
  end if;

  if to_regclass('public.clientes') is not null then
    execute 'delete from public.clientes where business_id = $1' using p_business_id;
  end if;

  if to_regclass('public.reminders') is not null then
    execute 'delete from public.reminders where business_id = $1' using p_business_id;
  end if;
  if to_regclass('public.vaccinations') is not null then
    execute 'delete from public.vaccinations where business_id = $1' using p_business_id;
  end if;
  if to_regclass('public.prescriptions') is not null then
    execute 'delete from public.prescriptions where business_id = $1' using p_business_id;
  end if;
  if to_regclass('public.clinical_records') is not null then
    execute 'delete from public.clinical_records where business_id = $1' using p_business_id;
  end if;
  if to_regclass('public.pets') is not null then
    execute 'delete from public.pets where business_id = $1' using p_business_id;
  end if;
  if to_regclass('public.pet_owners') is not null then
    execute 'delete from public.pet_owners where business_id = $1' using p_business_id;
  end if;

  if to_regclass('public.local_cashiers') is not null then
    execute 'delete from public.local_cashiers where business_id = $1' using p_business_id;
  end if;

  if to_regclass('public.business_join_codes') is not null then
    execute 'delete from public.business_join_codes where business_id = $1' using p_business_id;
  end if;

  delete from public.profiles
   where business_id = p_business_id
     and coalesce(role, '') <> 'owner'
     and id is distinct from v_biz.owner_id;

  v_join_code := nullif(upper(btrim(coalesce(p_new_join_code, ''))), '');
  if v_join_code is null
     or length(v_join_code) < 4
     or exists (select 1 from public.business_join_codes c where c.code = v_join_code) then
    loop
      v_join_code := '';
      for v_i in 1..6 loop
        v_join_code := v_join_code || substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1);
      end loop;
      exit when not exists (select 1 from public.business_join_codes c where c.code = v_join_code);
    end loop;
  end if;

  select exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'businesses' and column_name = 'owner_code'
  ) into v_has_owner_code;

  if v_has_owner_code then
    execute 'update public.businesses set join_code = $1, owner_code = null where id = $2' using v_join_code, p_business_id;
  else
    update public.businesses
       set join_code = v_join_code
     where id = p_business_id;
  end if;

  if to_regclass('public.business_join_codes') is not null then
    select exists (
      select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'business_join_codes' and column_name = 'expires_at'
    ) into v_has_expires;

    if v_has_expires then
      execute 'insert into public.business_join_codes (code, business_id, business_name, role, expires_at) values ($1, $2, $3, ''cashier'', now() + interval ''48 hours'')'
        using v_join_code, p_business_id, coalesce(v_biz.name, '');
    else
      execute 'insert into public.business_join_codes (code, business_id, business_name, role) values ($1, $2, $3, ''cashier'')'
        using v_join_code, p_business_id, coalesce(v_biz.name, '');
    end if;
  end if;

  update public.business_settings
     set sector_config = jsonb_set(coalesce(sector_config, '{}'::jsonb), '{operationsResetAt}', to_jsonb(v_reset_token), true)
   where business_id = p_business_id;

  if not found then
    insert into public.business_settings (business_id, sector_config)
    values (p_business_id, jsonb_build_object('operationsResetAt', v_reset_token));
  end if;

  if to_regclass('public.admin_audit_log') is not null and v_uid = public.admin_uid() then
    begin
      insert into public.admin_audit_log (admin_id, action, business_id, business_name, details, result)
      values (
        v_uid,
        'reset_business_operations',
        p_business_id,
        coalesce(v_biz.name, ''),
        jsonb_build_object('joinCode', v_join_code, 'operationsResetAt', v_reset_token),
        'ok'
      );
    exception when others then
      null;
    end;
  end if;

  return jsonb_build_object(
    'ok', true,
    'businessId', p_business_id,
    'joinCode', v_join_code,
    'operationsResetAt', v_reset_token
  );
end;
$$;

revoke all on function public.reset_business_operations(uuid, text) from public, anon;
grant execute on function public.reset_business_operations(uuid, text) to authenticated;

commit;
