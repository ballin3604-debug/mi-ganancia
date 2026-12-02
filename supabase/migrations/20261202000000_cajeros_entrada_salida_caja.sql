begin;

revoke update on table public.cash_sessions from authenticated;
grant update (status, closed_at, check_out_at, closed_by, closed_by_name, closed_arqueo_id, updated_at)
  on table public.cash_sessions to authenticated;

drop policy if exists "cajeros abren su propia sesion de caja" on public.cash_sessions;
create policy "cajeros abren su propia sesion de caja"
  on public.cash_sessions for insert to authenticated
  with check (
    opened_by = auth.uid()
    and cashier_id = auth.uid()
    and local_cashier_id is null
    and exists (
      select 1
        from public.profiles p
       where p.id = auth.uid()
         and p.business_id = cash_sessions.business_id
         and p.role = 'cashier'
         and (p.status is null or p.status = 'active')
         and (
           p.branch_ids is null
           or jsonb_typeof(p.branch_ids) <> 'array'
           or jsonb_array_length(p.branch_ids) = 0
           or p.branch_ids @> jsonb_build_array(cash_sessions.branch_id::text)
         )
    )
    and exists (
      select 1
        from public.branches b
       where b.id = cash_sessions.branch_id
         and b.business_id = cash_sessions.business_id
    )
  );

commit;
