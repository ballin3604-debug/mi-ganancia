import { assertSupabase } from './supabaseClient';

export const VET_SPECIES = [
  { id: 'perro', label: 'Canino' },
  { id: 'gato', label: 'Felino' },
  { id: 'ave', label: 'Ave' },
  { id: 'roedor', label: 'Pequeño mamífero' },
  { id: 'otro', label: 'Otra especie' },
];

export const VET_ATTENTION_TYPES = [
  { id: 'consulta', label: 'Consulta' },
  { id: 'tratamiento', label: 'Tratamiento' },
  { id: 'cirugia', label: 'Cirugía' },
  { id: 'laboratorio', label: 'Laboratorio' },
  { id: 'control', label: 'Control' },
  { id: 'peluqueria', label: 'Baño y peluquería' },
];

export const VET_VACCINE_CATEGORIES = [
  { id: 'vacuna', label: 'Vacuna' },
  { id: 'desparasitacion', label: 'Desparasitación' },
  { id: 'antipulgas', label: 'Antipulgas / Garrapatas' },
];

export const VET_REMINDER_TYPES = [
  { id: 'vacuna', label: 'Vacuna' },
  { id: 'desparasitacion', label: 'Desparasitación' },
  { id: 'control', label: 'Control clínico' },
  { id: 'tratamiento', label: 'Tratamiento' },
  { id: 'cirugia', label: 'Post-cirugía' },
  { id: 'peluqueria', label: 'Baño y peluquería' },
];

function mapOwner(o) {
  if (!o) return o;
  return {
    ...o,
    businessId: o.business_id,
    createdAt: o.created_at ? { toDate: () => new Date(o.created_at) } : null,
  };
}

function mapPet(p) {
  if (!p) return p;
  return {
    ...p,
    businessId: p.business_id,
    ownerId: p.owner_id,
    birthdate: p.birthdate || '',
    chipCode: p.chip_code || '',
    photoUrl: p.photo_url || '',
    allergies: p.allergies || '',
    sterilized: !!p.sterilized,
    createdAt: p.created_at ? { toDate: () => new Date(p.created_at) } : null,
  };
}

function mapRecord(r) {
  if (!r) return r;
  return {
    ...r,
    businessId: r.business_id,
    petId: r.pet_id,
    vetName: r.vet_name || '',
    visitDate: r.visit_date || '',
    attentionType: r.attention_type || 'consulta',
    heartRate: r.heart_rate ?? null,
    respiratoryRate: r.respiratory_rate ?? null,
    nextVisitDate: r.next_visit_date || '',
    createdAt: r.created_at ? { toDate: () => new Date(r.created_at) } : null,
  };
}

function mapPrescription(p) {
  if (!p) return p;
  return {
    ...p,
    businessId: p.business_id,
    petId: p.pet_id,
    recordId: p.record_id,
    items: Array.isArray(p.items) ? p.items : [],
    createdAt: p.created_at ? { toDate: () => new Date(p.created_at) } : null,
  };
}

function mapVaccination(v) {
  if (!v) return v;
  return {
    ...v,
    businessId: v.business_id,
    petId: v.pet_id,
    productId: v.product_id,
    category: v.category || 'vacuna',
    vaccineName: v.vaccine_name || '',
    batchNumber: v.batch_number || '',
    dose: v.dose || '',
    dateApplied: v.date_applied || '',
    nextDue: v.next_due || '',
    vetName: v.vet_name || '',
    createdAt: v.created_at ? { toDate: () => new Date(v.created_at) } : null,
  };
}

function mapReminder(r) {
  if (!r) return r;
  return {
    ...r,
    businessId: r.business_id,
    petId: r.pet_id,
    dueDate: r.due_date || '',
    sentAt: r.sent_at || null,
    createdAt: r.created_at ? { toDate: () => new Date(r.created_at) } : null,
  };
}

function mustOnline() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Sin conexión. Conéctate para gestionar el historial clínico.');
  }
}

export async function getOwners(businessId) {
  mustOnline();
  const { data, error } = await assertSupabase()
    .from('pet_owners')
    .select('*')
    .eq('business_id', businessId)
    .order('name');
  if (error) throw error;
  return (data || []).map(mapOwner);
}

export async function saveOwner(businessId, owner) {
  mustOnline();
  const body = {
    business_id: businessId,
    name: String(owner.name || '').trim(),
    phone: String(owner.phone || '').trim(),
    address: String(owner.address || '').trim(),
    notes: String(owner.notes || '').trim(),
  };
  if (!body.name) throw new Error('Ingresa el nombre del propietario.');
  if (owner.id) {
    const { data, error } = await assertSupabase()
      .from('pet_owners')
      .update(body)
      .eq('id', owner.id)
      .select()
      .single();
    if (error) throw error;
    return mapOwner(data);
  }
  const { data, error } = await assertSupabase()
    .from('pet_owners')
    .insert(body)
    .select()
    .single();
  if (error) throw error;
  return mapOwner(data);
}

export async function deleteOwner(id) {
  mustOnline();
  const { error } = await assertSupabase().from('pet_owners').delete().eq('id', id);
  if (error) throw error;
}

export async function getPets(businessId) {
  mustOnline();
  const { data, error } = await assertSupabase()
    .from('pets')
    .select('*')
    .eq('business_id', businessId)
    .order('name');
  if (error) throw error;
  return (data || []).map(mapPet);
}

export async function savePet(businessId, pet) {
  mustOnline();
  const body = {
    business_id: businessId,
    owner_id: pet.ownerId || null,
    name: String(pet.name || '').trim(),
    species: pet.species || 'perro',
    breed: String(pet.breed || '').trim(),
    sex: pet.sex || '',
    birthdate: pet.birthdate || null,
    weight: pet.weight !== '' && pet.weight != null ? Number(pet.weight) : null,
    color: String(pet.color || '').trim(),
    chip_code: String(pet.chipCode || '').trim(),
    photo_url: pet.photoUrl || '',
    allergies: String(pet.allergies || '').trim(),
    sterilized: !!pet.sterilized,
    notes: String(pet.notes || '').trim(),
  };
  if (!body.name) throw new Error('Ingresa el nombre del paciente.');
  if (pet.id) {
    const { data, error } = await assertSupabase()
      .from('pets')
      .update(body)
      .eq('id', pet.id)
      .select()
      .single();
    if (error) throw error;
    return mapPet(data);
  }
  const { data, error } = await assertSupabase()
    .from('pets')
    .insert(body)
    .select()
    .single();
  if (error) throw error;
  return mapPet(data);
}

export async function deletePet(id) {
  mustOnline();
  const { error } = await assertSupabase().from('pets').delete().eq('id', id);
  if (error) throw error;
}

export async function getRecords(businessId, petId) {
  mustOnline();
  const { data, error } = await assertSupabase()
    .from('clinical_records')
    .select('*')
    .eq('business_id', businessId)
    .eq('pet_id', petId)
    .order('visit_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map(mapRecord);
}

export async function saveRecord(businessId, petId, rec) {
  mustOnline();
  const body = {
    business_id: businessId,
    pet_id: petId,
    attention_type: rec.attentionType || 'consulta',
    vet_name: String(rec.vetName || '').trim(),
    visit_date: rec.visitDate || new Date().toISOString().slice(0, 10),
    reason: String(rec.reason || '').trim(),
    diagnosis: String(rec.diagnosis || '').trim(),
    treatment: String(rec.treatment || '').trim(),
    weight: rec.weight !== '' && rec.weight != null ? Number(rec.weight) : null,
    temperature: rec.temperature !== '' && rec.temperature != null ? Number(rec.temperature) : null,
    heart_rate: rec.heartRate !== '' && rec.heartRate != null ? Math.round(Number(rec.heartRate)) : null,
    respiratory_rate: rec.respiratoryRate !== '' && rec.respiratoryRate != null ? Math.round(Number(rec.respiratoryRate)) : null,
    next_visit_date: rec.nextVisitDate || null,
    notes: String(rec.notes || '').trim(),
  };

  let saved;
  if (rec.id) {
    const { data, error } = await assertSupabase()
      .from('clinical_records')
      .update(body)
      .eq('id', rec.id)
      .select()
      .single();
    if (error) throw error;
    saved = mapRecord(data);
  } else {
    const { data, error } = await assertSupabase()
      .from('clinical_records')
      .insert(body)
      .select()
      .single();
    if (error) throw error;
    saved = mapRecord(data);
  }

  if (body.weight != null && Number.isFinite(body.weight)) {
    assertSupabase().from('pets').update({ weight: body.weight }).eq('id', petId).then(() => {}).catch(() => {});
  }

  if (!rec.id && body.next_visit_date) {
    try {
      const typeLabel = VET_ATTENTION_TYPES.find((t) => t.id === body.attention_type)?.label || 'Control';
      await saveReminder(businessId, petId, {
        type: body.attention_type === 'cirugia' ? 'cirugia' : 'control',
        title: `Control de ${typeLabel.toLowerCase()}`,
        dueDate: body.next_visit_date,
        notes: body.diagnosis || body.reason || '',
      });
    } catch {
      // No bloquear guardado de consulta si falla el recordatorio auxiliar.
    }
  }

  return saved;
}

export async function getPrescriptions(businessId, petId) {
  mustOnline();
  const { data, error } = await assertSupabase()
    .from('prescriptions')
    .select('*')
    .eq('business_id', businessId)
    .eq('pet_id', petId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map(mapPrescription);
}

export async function savePrescription(businessId, petId, { recordId = null, items = [], notes = '' }) {
  mustOnline();
  const clean = (items || [])
    .map((i) => ({
      name: String(i.name || '').trim(),
      product_id: i.productId || i.product_id || null,
      dosage: String(i.dosage || '').trim(),
      frequency: String(i.frequency || '').trim(),
      duration: String(i.duration || '').trim(),
      route: String(i.route || '').trim(),
    }))
    .filter((i) => i.name);
  if (clean.length === 0) throw new Error('Agrega al menos un medicamento o antibiótico.');
  const { data, error } = await assertSupabase()
    .from('prescriptions')
    .insert({
      business_id: businessId,
      pet_id: petId,
      record_id: recordId,
      items: clean,
      notes: String(notes || '').trim(),
    })
    .select()
    .single();
  if (error) throw error;
  return mapPrescription(data);
}

export async function getVaccinations(businessId, petId) {
  mustOnline();
  const { data, error } = await assertSupabase()
    .from('vaccinations')
    .select('*')
    .eq('business_id', businessId)
    .eq('pet_id', petId)
    .order('date_applied', { ascending: false });
  if (error) throw error;
  return (data || []).map(mapVaccination);
}

export async function saveVaccination(businessId, petId, vac) {
  mustOnline();
  if (!String(vac.vaccineName || '').trim()) throw new Error('Ingresa el nombre de la vacuna o antiparasitario.');
  const category = vac.category || 'vacuna';
  const body = {
    business_id: businessId,
    pet_id: petId,
    product_id: vac.productId || null,
    category,
    vaccine_name: String(vac.vaccineName).trim(),
    batch_number: String(vac.batchNumber || '').trim(),
    dose: String(vac.dose || '').trim(),
    date_applied: vac.dateApplied || new Date().toISOString().slice(0, 10),
    next_due: vac.nextDue || null,
    vet_name: String(vac.vetName || '').trim(),
    notes: String(vac.notes || '').trim(),
  };
  const { data, error } = await assertSupabase()
    .from('vaccinations')
    .insert(body)
    .select()
    .single();
  if (error) throw error;

  if (body.next_due) {
    try {
      const prefix = category === 'desparasitacion'
        ? 'Desparasitación'
        : category === 'antipulgas'
          ? 'Antipulgas'
          : 'Vacuna';
      await saveReminder(businessId, petId, {
        type: category === 'desparasitacion' ? 'desparasitacion' : 'vacuna',
        title: `${prefix}: ${body.vaccine_name}`,
        dueDate: body.next_due,
        notes: body.dose ? `Dosis previa: ${body.dose}` : '',
      });
    } catch {
      // No interrumpir registro de vacuna si falla recordatorio.
    }
  }
  return mapVaccination(data);
}

export async function deleteVaccination(id) {
  mustOnline();
  const { error } = await assertSupabase().from('vaccinations').delete().eq('id', id);
  if (error) throw error;
}

export async function getReminders(businessId) {
  mustOnline();
  const { data, error } = await assertSupabase()
    .from('reminders')
    .select('*')
    .eq('business_id', businessId)
    .order('due_date', { ascending: true })
    .limit(300);
  if (error) throw error;
  return (data || []).map(mapReminder);
}

export async function saveReminder(businessId, petId, rem) {
  mustOnline();
  if (!String(rem.title || '').trim() || !rem.dueDate) {
    throw new Error('Concepto y fecha programada son obligatorios.');
  }
  const { data, error } = await assertSupabase()
    .from('reminders')
    .insert({
      business_id: businessId,
      pet_id: petId,
      type: rem.type || 'control',
      title: String(rem.title).trim(),
      due_date: rem.dueDate,
      status: 'pending',
      notes: String(rem.notes || '').trim(),
    })
    .select()
    .single();
  if (error) throw error;
  return mapReminder(data);
}

export async function setReminderStatus(id, status) {
  mustOnline();
  const body = { status };
  if (status === 'sent') body.sent_at = new Date().toISOString();
  const { error } = await assertSupabase().from('reminders').update(body).eq('id', id);
  if (error) throw error;
}

export async function deleteReminder(id) {
  mustOnline();
  const { error } = await assertSupabase().from('reminders').delete().eq('id', id);
  if (error) throw error;
}

export function ownerWhatsApp(phone, message) {
  let digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 8) digits = `591${digits}`;
  if (digits.startsWith('591591')) digits = digits.slice(3);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function reminderMessage(petName, title, dueDate, businessName = '') {
  const formatted = dueDate
    ? new Date(`${dueDate}T00:00:00`).toLocaleDateString('es-BO', { day: 'numeric', month: 'long', year: 'numeric' })
    : '';
  const clinic = businessName ? ` - ${businessName}` : '';
  return `Estimado/a, le recordamos que ${petName} tiene programado: ${title}${formatted ? ` para el ${formatted}` : ''}. Quedamos atentos para confirmar su horario${clinic}.`;
}

export function prescriptionMessage({ petName, ownerName, items = [], notes = '', businessName = '' }) {
  const header = businessName ? `${businessName.toUpperCase()} — INDICACIONES MÉDICAS` : 'INDICACIONES MÉDICAS';
  const lines = [
    header,
    `Paciente: ${petName}${ownerName ? ` | Propietario: ${ownerName}` : ''}`,
    '',
    'Tratamiento indicado:',
    ...items.map((item, idx) => {
      const parts = [
        `${idx + 1}. ${item.name}`,
        item.dosage ? `Dosis: ${item.dosage}` : '',
        item.frequency ? `Frecuencia: ${item.frequency}` : '',
        item.duration ? `Duración: ${item.duration}` : '',
        item.route ? `Vía: ${item.route}` : '',
      ].filter(Boolean);
      return parts.join(' · ');
    }),
  ];
  if (notes) {
    lines.push('', `Observaciones: ${notes}`);
  }
  return lines.join('\n');
}

export function petAge(birthdate) {
  if (!birthdate) return '';
  const b = new Date(`${birthdate}T00:00:00`);
  if (Number.isNaN(b.getTime())) return '';
  const now = new Date();
  let years = now.getFullYear() - b.getFullYear();
  let months = now.getMonth() - b.getMonth();
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  if (years < 0) return '';
  if (years === 0) return `${Math.max(0, months)} ${months === 1 ? 'mes' : 'meses'}`;
  return `${years} ${years === 1 ? 'año' : 'años'}${months > 0 ? ` ${months}m` : ''}`;
}

export function getDueStatus(dueDate) {
  if (!dueDate) return 'none';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(`${dueDate}T00:00:00`);
  if (Number.isNaN(due.getTime())) return 'none';
  const diffDays = Math.round((due.getTime() - today.getTime()) / 86400000);
  if (diffDays < 0) return 'overdue';
  if (diffDays === 0) return 'today';
  if (diffDays <= 7) return 'soon';
  return 'scheduled';
}
