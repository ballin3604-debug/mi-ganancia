alter table public.local_cashiers
  add column if not exists role_label text;
