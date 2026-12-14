alter table public.local_cashiers
  add column if not exists is_owner boolean not null default false;
