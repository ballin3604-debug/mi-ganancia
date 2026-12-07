begin;

insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do update set public = true;

drop policy if exists "lectura publica de imagenes de productos" on storage.objects;
create policy "lectura publica de imagenes de productos"
  on storage.objects for select
  to public
  using (bucket_id = 'product-images');

drop policy if exists "admin gestiona imagenes de productos" on storage.objects;
create policy "admin gestiona imagenes de productos"
  on storage.objects for all
  to authenticated
  using (
    bucket_id = 'product-images'
    and auth.uid() = public.admin_uid()
  )
  with check (
    bucket_id = 'product-images'
    and auth.uid() = public.admin_uid()
  );

drop policy if exists "negocios suben sus imagenes" on storage.objects;
create policy "negocios suben sus imagenes"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] in ('products', 'business')
    and (storage.foldername(name))[2] in (
      select business_id::text
        from public.profiles
       where id = auth.uid()
         and business_id is not null
         and (status is null or status = 'active')
    )
  );

drop policy if exists "negocios actualizan sus imagenes" on storage.objects;
create policy "negocios actualizan sus imagenes"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] in ('products', 'business')
    and (storage.foldername(name))[2] in (
      select business_id::text
        from public.profiles
       where id = auth.uid()
         and business_id is not null
         and (status is null or status = 'active')
    )
  )
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] in ('products', 'business')
    and (storage.foldername(name))[2] in (
      select business_id::text
        from public.profiles
       where id = auth.uid()
         and business_id is not null
         and (status is null or status = 'active')
    )
  );

drop policy if exists "negocios borran sus imagenes" on storage.objects;
create policy "negocios borran sus imagenes"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] in ('products', 'business')
    and (storage.foldername(name))[2] in (
      select business_id::text
        from public.profiles
       where id = auth.uid()
         and business_id is not null
         and (status is null or status = 'active')
    )
  );

create or replace function public.touch_business_settings_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if NEW.updated_at is not distinct from OLD.updated_at then
    NEW.updated_at := clock_timestamp();
  end if;
  return NEW;
end;
$$;

drop trigger if exists trg_business_settings_updated_at on public.business_settings;
create trigger trg_business_settings_updated_at
  before update on public.business_settings
  for each row execute function public.touch_business_settings_updated_at();

do $$
begin
  if to_regclass('public.cash_sessions') is not null then
    execute 'create index if not exists cash_sessions_business_updated_idx on public.cash_sessions (business_id, updated_at)';
  end if;
  if to_regclass('public.cash_arqueos') is not null then
    execute 'create index if not exists cash_arqueos_business_closed_asc_idx on public.cash_arqueos (business_id, closed_at)';
  end if;
  if to_regclass('public.sale_changes') is not null then
    execute 'create index if not exists sale_changes_business_created_idx on public.sale_changes (business_id, created_at)';
  end if;
end $$;

commit;
