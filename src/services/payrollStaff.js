import { supabase, isSupabaseConfigured } from './supabaseClient';

export const FOOD_BAR_BUSINESS_ID = '8010be5d-fb51-4ff3-8d07-02374421e46c';

export function isFoodBarArqueoEnabled(businessId) {
  return businessId === FOOD_BAR_BUSINESS_ID;
}

const CACHE_PREFIX = 'mg-payroll-staff:';

function cacheKey(businessId) {
  return `${CACHE_PREFIX}${businessId}`;
}

function readCache(businessId) {
  if (!businessId || typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(cacheKey(businessId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeCache(businessId, list) {
  if (!businessId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(cacheKey(businessId), JSON.stringify(list));
  } catch {
    // Ignorar cuota de almacenamiento.
  }
}

function sortStaff(rows) {
  return [...rows].sort((a, b) =>
    String(a?.name || '').localeCompare(String(b?.name || ''), 'es', { sensitivity: 'base' })
  );
}

export function getCachedPayrollStaff(businessId) {
  return sortStaff(readCache(businessId));
}

export async function getPayrollStaff(businessId) {
  if (!businessId) return [];
  if (!isSupabaseConfigured || !supabase || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return getCachedPayrollStaff(businessId);
  }
  const { data, error } = await supabase
    .from('payroll_staff')
    .select('id, business_id, name, active, created_at')
    .eq('business_id', businessId)
    .eq('active', true)
    .order('name', { ascending: true });
  if (error) {
    return getCachedPayrollStaff(businessId);
  }
  const list = sortStaff(data || []);
  writeCache(businessId, list);
  return list;
}

export async function addPayrollStaff(businessId, rawName) {
  const name = String(rawName || '').trim().replace(/\s+/g, ' ');
  if (!businessId) throw new Error('Falta el negocio para agregar personal.');
  if (name.length < 2) throw new Error('Escribe un nombre válido.');

  const cached = readCache(businessId);
  const dup = cached.find((item) => String(item.name || '').trim().toLowerCase() === name.toLowerCase());
  if (dup) return dup;

  if (!isSupabaseConfigured || !supabase) {
    const localItem = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      business_id: businessId,
      name,
      active: true,
      created_at: new Date().toISOString(),
    };
    writeCache(businessId, sortStaff([...cached, localItem]));
    return localItem;
  }

  const { data, error } = await supabase
    .from('payroll_staff')
    .insert({ business_id: businessId, name, active: true })
    .select('id, business_id, name, active, created_at')
    .single();

  if (error) {
    if (error.code === '23505') {
      const { data: existing } = await supabase
        .from('payroll_staff')
        .select('id, business_id, name, active, created_at')
        .eq('business_id', businessId)
        .ilike('name', name)
        .maybeSingle();
      if (existing) {
        if (!existing.active) {
          const { data: reactivated } = await supabase
            .from('payroll_staff')
            .update({ active: true, name })
            .eq('id', existing.id)
            .select('id, business_id, name, active, created_at')
            .single();
          const finalRow = reactivated || { ...existing, active: true };
          writeCache(businessId, sortStaff([...cached.filter((c) => c.id !== finalRow.id), finalRow]));
          return finalRow;
        }
        writeCache(businessId, sortStaff([...cached.filter((c) => c.id !== existing.id), existing]));
        return existing;
      }
    }
    throw new Error(error.message || 'No se pudo guardar el nombre.');
  }

  writeCache(businessId, sortStaff([...cached.filter((c) => c.id !== data.id), data]));
  return data;
}

export async function removePayrollStaff(businessId, id) {
  if (!businessId || !id) return;
  const cached = readCache(businessId).filter((item) => item.id !== id);
  writeCache(businessId, cached);

  if (!isSupabaseConfigured || !supabase || String(id).startsWith('local-')) return;

  const { error } = await supabase
    .from('payroll_staff')
    .delete()
    .eq('id', id)
    .eq('business_id', businessId);
  if (error) throw new Error(error.message || 'No se pudo eliminar el nombre.');
}
