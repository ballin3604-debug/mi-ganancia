-- Cambio de consumo de un pedido (Para llevar / Mesa · Sala Comedor / Patio Bar).
--
-- El consumo se guarda en sales.client_name para que el ticket y la cocina lo
-- impriman. Se registra además un evento service_changed en la bitácora.

begin;

alter table public.sale_changes drop constraint if exists sale_changes_event_type_check;
alter table public.sale_changes
  add constraint sale_changes_event_type_check check (event_type in (
    'sale_cancelled', 'item_added', 'item_removed',
    'qty_increased', 'qty_decreased', 'sale_edited', 'service_changed'
  ));

create or replace function public.actualizar_consumo_venta(
  p_sale_id uuid,
  p_business_id uuid,
  p_client_name text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_profile public.profiles%rowtype;
  v_sale public.sales%rowtype;
  v_name text;
begin
  if auth.uid() is null then
    raise exception 'Sesión requerida.' using errcode = '42501';
  end if;
  if p_sale_id is null or p_business_id is null then
    raise exception 'El pedido necesita id y negocio.' using errcode = '22023';
  end if;

  v_name := nullif(trim(coalesce(p_client_name, '')), '');
  if v_name is null then
    raise exception 'El consumo del pedido no puede estar vacío.' using errcode = '22023';
  end if;
  if length(v_name) > 200 then
    v_name := left(v_name, 200);
  end if;

  select * into v_profile
    from public.profiles
   where id = auth.uid()
   for share;
  if not found or v_profile.business_id is distinct from p_business_id then
    raise exception 'El usuario no pertenece a este negocio.' using errcode = '42501';
  end if;
  if v_profile.status is not null and v_profile.status <> 'active' then
    raise exception 'El usuario no está activo.' using errcode = '42501';
  end if;
  if v_profile.role = 'cashier'
     and jsonb_typeof(v_profile.custom_permissions) = 'array'
     and not (v_profile.custom_permissions @> '["cobrar"]'::jsonb) then
    raise exception 'El usuario no tiene permiso para editar pedidos.' using errcode = '42501';
  end if;

  select * into v_sale
    from public.sales
   where id = p_sale_id and business_id = p_business_id
   for update;
  if not found then
    raise exception 'El pedido no existe en este negocio.' using errcode = '42501';
  end if;
  if v_sale.status = 'cancelled' then
    raise exception 'El pedido ya está cancelado.' using errcode = 'P0001';
  end if;
  if v_sale.branch_id is not null
     and v_profile.role = 'cashier'
     and jsonb_typeof(v_profile.branch_ids) = 'array'
     and jsonb_array_length(v_profile.branch_ids) > 0
     and not (v_profile.branch_ids @> jsonb_build_array(v_sale.branch_id::text)) then
    raise exception 'El usuario no tiene acceso a la sucursal del pedido.' using errcode = '42501';
  end if;
  perform public.assert_sale_edit_window(
    v_profile.role,
    v_sale.created_at,
    'Pasaron más de 30 minutos desde el pedido; solo el dueño puede modificarlo.'
  );

  update public.sales
     set client_name = v_name,
         updated_at = now()
   where id = p_sale_id and business_id = p_business_id;
end;
$$;

revoke all on function public.actualizar_consumo_venta(uuid, uuid, text) from public, anon;
grant execute on function public.actualizar_consumo_venta(uuid, uuid, text) to authenticated;

commit;
