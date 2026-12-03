-- Clientes: separar nombre y apellido para registro claro.
alter table public.clientes
  add column if not exists first_name text,
  add column if not exists last_name text;
