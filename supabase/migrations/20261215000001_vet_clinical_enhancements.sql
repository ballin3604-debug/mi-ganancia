-- ─────────────────────────────────────────────────────────────
-- Mi Ganancia · Extensión clínica profesional del módulo Veterinaria.
-- Añade campos clínicos (alergias, esterilización, tipo de atención,
-- constantes vitales, categoría/lote/dosis de vacunas y desparasitación),
-- índices compuestos y políticas RLS optimizadas con (select auth.uid()).
-- ─────────────────────────────────────────────────────────────

begin;

alter table public.pets
  add column if not exists allergies text not null default '',
  add column if not exists sterilized boolean not null default false;

alter table public.clinical_records
  add column if not exists attention_type text not null default 'consulta',
  add column if not exists heart_rate integer,
  add column if not exists respiratory_rate integer,
  add column if not exists next_visit_date date;

alter table public.vaccinations
  add column if not exists category text not null default 'vacuna',
  add column if not exists batch_number text not null default '',
  add column if not exists dose text not null default '';

create index if not exists clinical_records_business_pet_idx
  on public.clinical_records (business_id, pet_id, visit_date desc);

create index if not exists prescriptions_business_pet_idx
  on public.prescriptions (business_id, pet_id, created_at desc);

create index if not exists vaccinations_business_pet_idx
  on public.vaccinations (business_id, pet_id, date_applied desc);

do $$
declare
  t text;
begin
  foreach t in array array['pet_owners', 'pets', 'clinical_records', 'prescriptions', 'vaccinations', 'reminders']
  loop
    execute format('drop policy if exists "miembros gestionan %s" on public.%I', t, t);
    execute format(
      'create policy "miembros gestionan %s" on public.%I for all to authenticated '
      'using (business_id in (select p.business_id from public.profiles p where p.id = (select auth.uid()))) '
      'with check (business_id in (select p.business_id from public.profiles p where p.id = (select auth.uid())))',
      t, t
    );
  end loop;
end $$;

commit;
