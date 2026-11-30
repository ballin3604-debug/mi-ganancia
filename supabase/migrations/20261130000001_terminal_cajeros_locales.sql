-- Terminal de caja local: cajeros con usuario/contraseña para PC.
-- El dueño inicia sesión normal en la PC y activa Modo Terminal; los cajeros
-- ingresan con credenciales locales. La sesión de Supabase sigue siendo la del
-- dueño/dispositivo, por eso los datos se sincronizan y el dueño puede verlos
-- desde celular/tablet/PC.
begin;

create table if not exists public.local_cashiers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  username text not null,
  username_normalized text not null,
  display_name text not null,
  password_hash text not null,
  password_salt text not null,
  active boolean not null default true,
  branch_ids jsonb,
  created_by uuid references public.profiles(id),
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint local_cashiers_username_not_blank check (length(btrim(username)) >= 3),
  constraint local_cashiers_display_name_not_blank check (length(btrim(display_name)) >= 2),
  constraint local_cashiers_branch_ids_check check (
    branch_ids is null
    or (
      jsonb_typeof(branch_ids) = 'array'
      and jsonb_array_length(branch_ids) <= 50
    )
  )
);

create unique index if not exists local_cashiers_business_username_uidx
  on public.local_cashiers (business_id, username_normalized);

create index if not exists local_cashiers_business_active_idx
  on public.local_cashiers (business_id, active, display_name);

alter table public.cash_sessions
  add column if not exists local_cashier_id uuid references public.local_cashiers(id),
  add column if not exists check_in_at timestamptz,
  add column if not exists check_out_at timestamptz;

alter table public.cash_arqueos
  add column if not exists local_cashier_id uuid references public.local_cashiers(id);

-- Permitir sesiones abiertas por cajero local (sin perfil Supabase Auth).
alter table public.cash_sessions alter column cashier_id drop not null;

do $$
begin
  if exists (
    select 1 from pg_constraint
    where conname = 'cash_sessions_cashier_id_fkey'
      and conrelid = 'public.cash_sessions'::regclass
  ) then
    -- mantener FK existente; permite null por drop not null
    null;
  end if;
end $$;

alter table public.cash_sessions drop constraint if exists cash_sessions_cashier_identity_check;
alter table public.cash_sessions add constraint cash_sessions_cashier_identity_check check (
  cashier_id is not null or local_cashier_id is not null
);

alter table public.cash_arqueos drop constraint if exists cash_arqueos_cashier_identity_check;
alter table public.cash_arqueos add constraint cash_arqueos_cashier_identity_check check (
  cashier_id is not null or local_cashier_id is not null or length(btrim(coalesce(cashier_name, ''))) > 0
);

alter table public.local_cashiers enable row level security;
revoke all on table public.local_cashiers from anon, authenticated, public;
grant select, insert, update, delete on table public.local_cashiers to authenticated;

drop policy if exists "miembros ven cajeros locales" on public.local_cashiers;
create policy "miembros ven cajeros locales"
  on public.local_cashiers for select to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.business_id = local_cashiers.business_id
        and (p.status is null or p.status = 'active')
    )
  );

drop policy if exists "dueños gestionan cajeros locales" on public.local_cashiers;
create policy "dueños gestionan cajeros locales"
  on public.local_cashiers for all to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.business_id = local_cashiers.business_id
        and (p.status is null or p.status = 'active')
        and (p.role = 'owner' or auth.uid() = public.admin_uid())
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.business_id = local_cashiers.business_id
        and (p.status is null or p.status = 'active')
        and (p.role = 'owner' or auth.uid() = public.admin_uid())
    )
  );

-- Actualizar políticas de cash_sessions para cajeros locales.
drop policy if exists "dueños abren sesiones de caja" on public.cash_sessions;
create policy "dueños abren sesiones de caja"
  on public.cash_sessions for insert to authenticated
  with check (
    opened_by = auth.uid()
    and exists (
      select 1
        from public.profiles p
       where p.id = auth.uid()
         and p.business_id = cash_sessions.business_id
         and (p.status is null or p.status = 'active')
         and (p.role = 'owner' or auth.uid() = public.admin_uid())
    )
    and exists (
      select 1
        from public.branches b
       where b.id = cash_sessions.branch_id
         and b.business_id = cash_sessions.business_id
    )
    and (
      (
        cash_sessions.local_cashier_id is not null
        and exists (
          select 1
            from public.local_cashiers lc
           where lc.id = cash_sessions.local_cashier_id
             and lc.business_id = cash_sessions.business_id
             and lc.active = true
        )
      )
      or (
        cash_sessions.cashier_id is not null
        and exists (
          select 1
            from public.profiles cashier
           where cashier.id = cash_sessions.cashier_id
             and cashier.business_id = cash_sessions.business_id
             and cashier.role = 'cashier'
             and (cashier.status is null or cashier.status = 'active')
             and (
               cashier.branch_ids is null
               or jsonb_typeof(cashier.branch_ids) <> 'array'
               or jsonb_array_length(cashier.branch_ids) = 0
               or cashier.branch_ids @> jsonb_build_array(cash_sessions.branch_id::text)
             )
        )
      )
    )
  );

drop policy if exists "dueños cierran sesiones de caja" on public.cash_sessions;
create policy "dueños cierran sesiones de caja"
  on public.cash_sessions for update to authenticated
  using (
    exists (
      select 1
        from public.profiles p
       where p.id = auth.uid()
         and p.business_id = cash_sessions.business_id
         and (p.status is null or p.status = 'active')
         and (p.role = 'owner' or auth.uid() = public.admin_uid())
    )
  )
  with check (
    exists (
      select 1
        from public.profiles p
       where p.id = auth.uid()
         and p.business_id = cash_sessions.business_id
         and (p.status is null or p.status = 'active')
         and (p.role = 'owner' or auth.uid() = public.admin_uid())
    )
  );

drop policy if exists "dueños registran arqueos" on public.cash_arqueos;
create policy "dueños registran arqueos"
  on public.cash_arqueos for insert to authenticated
  with check (
    closed_by = auth.uid()
    and exists (
      select 1
        from public.profiles p
       where p.id = auth.uid()
         and p.business_id = cash_arqueos.business_id
         and (p.status is null or p.status = 'active')
         and (p.role = 'owner' or auth.uid() = public.admin_uid())
    )
    and (
      cash_arqueos.local_cashier_id is not null
      or cash_arqueos.cashier_id is null
      or exists (
        select 1
          from public.profiles cashier
         where cashier.id = cash_arqueos.cashier_id
           and cashier.business_id = cash_arqueos.business_id
           and cashier.role = 'cashier'
      )
    )
  );

-- La caja local también puede sincronizar actualizaciones de último login
-- por medio del dueño del dispositivo; se restringe por política de dueños.

commit;
