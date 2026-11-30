-- Subcategoría de producto (tipo de plato/bebida en restaurantes).
alter table public.products
  add column if not exists subcategory text not null default '';
