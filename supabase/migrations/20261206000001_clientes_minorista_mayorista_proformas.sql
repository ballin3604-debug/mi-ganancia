begin;

alter table public.clientes
  add column if not exists first_name text,
  add column if not exists last_name text,
  add column if not exists address text,
  add column if not exists birthday date,
  add column if not exists notes text,
  add column if not exists credit_limit numeric(12, 2),
  add column if not exists company_name text,
  add column if not exists client_type text not null default 'minorista',
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'clientes_client_type_check'
  ) then
    alter table public.clientes
      add constraint clientes_client_type_check
      check (client_type in ('minorista', 'mayorista'));
  end if;
end $$;

alter table public.sales
  add column if not exists customer_id uuid references public.clientes(id) on delete set null,
  add column if not exists document_type text not null default 'ticket',
  add column if not exists proforma_number text,
  add column if not exists client_phone text,
  add column if not exists client_address text,
  add column if not exists sale_notes text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'sales_document_type_check'
  ) then
    alter table public.sales
      add constraint sales_document_type_check
      check (document_type in ('ticket', 'proforma'));
  end if;
end $$;

create index if not exists clientes_business_type_idx
  on public.clientes (business_id, client_type);

create index if not exists sales_customer_idx
  on public.sales (business_id, customer_id, created_at desc);

create index if not exists sales_document_type_idx
  on public.sales (business_id, document_type, created_at desc);

update public.clientes c
set client_type = 'mayorista'
from public.business_settings bs
where bs.business_id = c.business_id
  and bs.business_category = 'agencia_licoreria'
  and c.client_type = 'minorista';

update public.sales s
set document_type = 'proforma'
from public.business_settings bs
where bs.business_id = s.business_id
  and bs.business_category = 'agencia_licoreria'
  and s.document_type = 'ticket';

update public.sales s
set customer_id = c.id
from public.clientes c
where s.customer_id is null
  and s.business_id = c.business_id
  and length(trim(coalesce(s.client_name, ''))) > 0
  and upper(trim(coalesce(s.client_name, ''))) <> 'S/N'
  and lower(trim(s.client_name)) = lower(trim(c.name));

commit;
