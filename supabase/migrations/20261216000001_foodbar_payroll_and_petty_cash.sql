-- Abonos en Caja Chica, catálogo de personal para sueldos y campos de sueldos/caja chica en cash_arqueos.
begin;

-- 1. Permitir tipo 'abono' en caja_chica (además de 'varios' y 'proforma').
do $$
declare
  v_con record;
begin
  for v_con in
    select conname
      from pg_constraint
     where conrelid = 'public.caja_chica'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%type%'
  loop
    execute format('alter table public.caja_chica drop constraint if exists %I', v_con.conname);
  end loop;
end $$;

alter table public.caja_chica
  add constraint caja_chica_type_check
  check (type in ('varios', 'proforma', 'abono'));

-- 2. Ampliar cash_arqueos con sueldos pagados y control de caja chica del turno.
alter table public.cash_arqueos
  add column if not exists salary_payments jsonb not null default '[]'::jsonb,
  add column if not exists salary_total numeric not null default 0,
  add column if not exists petty_cash_expenses numeric not null default 0,
  add column if not exists petty_cash_available numeric not null default 0,
  add column if not exists petty_cash_excess numeric not null default 0;

-- 3. Catálogo persistente de personal para pagos de sueldo diarios.
create table if not exists public.payroll_staff (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create unique index if not exists payroll_staff_business_name_uidx
  on public.payroll_staff (business_id, lower(btrim(name)));

create index if not exists payroll_staff_business_active_idx
  on public.payroll_staff (business_id, active, name);

alter table public.payroll_staff enable row level security;

drop policy if exists "miembros ven personal de sueldos" on public.payroll_staff;
create policy "miembros ven personal de sueldos"
  on public.payroll_staff for select
  to authenticated
  using (
    business_id in (select business_id from public.profiles where id = (select auth.uid()))
  );

drop policy if exists "miembros crean personal de sueldos" on public.payroll_staff;
create policy "miembros crean personal de sueldos"
  on public.payroll_staff for insert
  to authenticated
  with check (
    business_id in (select business_id from public.profiles where id = (select auth.uid()))
  );

drop policy if exists "miembros actualizan personal de sueldos" on public.payroll_staff;
create policy "miembros actualizan personal de sueldos"
  on public.payroll_staff for update
  to authenticated
  using (
    business_id in (select business_id from public.profiles where id = (select auth.uid()))
  )
  with check (
    business_id in (select business_id from public.profiles where id = (select auth.uid()))
  );

drop policy if exists "miembros eliminan personal de sueldos" on public.payroll_staff;
create policy "miembros eliminan personal de sueldos"
  on public.payroll_staff for delete
  to authenticated
  using (
    business_id in (select business_id from public.profiles where id = (select auth.uid()))
  );

grant select, insert, update, delete on table public.payroll_staff to authenticated;

commit;
