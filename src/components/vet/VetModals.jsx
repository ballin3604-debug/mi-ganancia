import { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import {
  VET_ATTENTION_TYPES,
  VET_REMINDER_TYPES,
  VET_SPECIES,
  VET_VACCINE_CATEGORIES,
  saveOwner,
  savePet,
  savePrescription,
  saveRecord,
  saveReminder,
  saveVaccination,
} from '../../services/vet';

const ROUTES = ['Oral', 'Subcutánea', 'Intramuscular', 'Intravenosa', 'Tópica', 'Oftálmica', 'Ótica'];

function ModalShell({ open, onClose, title, subtitle, widthClass = 'max-w-2xl', children }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label={title}
        className={`flex max-h-[92dvh] w-full ${widthClass} flex-col overflow-hidden rounded-t-3xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] shadow-2xl sm:rounded-3xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--mg-separator)] px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-black tracking-tight text-[var(--mg-text-primary)]">{title}</h2>
            {subtitle ? <p className="mt-0.5 truncate text-xs font-medium text-[var(--mg-text-muted)]">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--mg-text-muted)] transition-colors hover:bg-[var(--mg-bg-elevated)] hover:text-[var(--mg-text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function FieldLabel({ children, required = false }) {
  return (
    <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[var(--mg-text-secondary)]">
      {children}{required ? <span className="ml-0.5 text-[var(--mg-danger)]">*</span> : null}
    </span>
  );
}

export function OwnerFormModal({ open, onClose, businessId, initialOwner = null, onSaved }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(initialOwner?.name || '');
    setPhone(initialOwner?.phone || '');
    setAddress(initialOwner?.address || '');
    setNotes(initialOwner?.notes || '');
    setError('');
    setSaving(false);
  }, [open, initialOwner]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      const saved = await saveOwner(businessId, {
        id: initialOwner?.id,
        name,
        phone,
        address,
        notes,
      });
      onSaved?.(saved);
      onClose?.();
    } catch (err) {
      setError(err?.message || 'No se pudo guardar el propietario.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={initialOwner ? 'Editar propietario' : 'Nuevo propietario'}
      widthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <div className="space-y-3.5 overflow-y-auto p-5">
          <label className="block">
            <FieldLabel required>Nombre completo</FieldLabel>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Carlos Mendoza"
              className="mg-input w-full text-sm"
              required
            />
          </label>
          <label className="block">
            <FieldLabel>Teléfono WhatsApp</FieldLabel>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Ej. 67840273"
              className="mg-input w-full text-sm tabular-nums"
            />
          </label>
          <label className="block">
            <FieldLabel>Dirección</FieldLabel>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Zona, calle o referencia"
              className="mg-input w-full text-sm"
            />
          </label>
          <label className="block">
            <FieldLabel>Notas</FieldLabel>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              className="mg-input w-full resize-none text-sm"
            />
          </label>
          {error ? <p role="alert" className="rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-3 py-2 text-xs font-bold text-[var(--mg-danger)]">{error}</p> : null}
        </div>
        <div className="flex justify-end gap-2 border-t border-[var(--mg-separator)] px-5 py-3.5">
          <button type="button" onClick={onClose} className="min-h-[40px] rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-4 text-xs font-bold text-[var(--mg-text-secondary)]">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="min-h-[40px] rounded-xl bg-[var(--mg-brand)] px-5 text-xs font-black text-white disabled:opacity-50">
            {saving ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function PetFormModal({ open, onClose, businessId, owners = [], initialPet = null, onSaved }) {
  const [ownerMode, setOwnerMode] = useState('existing');
  const [ownerId, setOwnerId] = useState('');
  const [newOwnerName, setNewOwnerName] = useState('');
  const [newOwnerPhone, setNewOwnerPhone] = useState('');
  const [name, setName] = useState('');
  const [species, setSpecies] = useState('perro');
  const [breed, setBreed] = useState('');
  const [sex, setSex] = useState('');
  const [sterilized, setSterilized] = useState(false);
  const [birthdate, setBirthdate] = useState('');
  const [weight, setWeight] = useState('');
  const [color, setColor] = useState('');
  const [chipCode, setChipCode] = useState('');
  const [allergies, setAllergies] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setOwnerMode(initialPet?.ownerId || owners.length > 0 ? 'existing' : 'new');
    setOwnerId(initialPet?.ownerId || '');
    setNewOwnerName('');
    setNewOwnerPhone('');
    setName(initialPet?.name || '');
    setSpecies(initialPet?.species || 'perro');
    setBreed(initialPet?.breed || '');
    setSex(initialPet?.sex || '');
    setSterilized(!!initialPet?.sterilized);
    setBirthdate(initialPet?.birthdate || '');
    setWeight(initialPet?.weight != null ? String(initialPet.weight) : '');
    setColor(initialPet?.color || '');
    setChipCode(initialPet?.chipCode || '');
    setAllergies(initialPet?.allergies || '');
    setNotes(initialPet?.notes || '');
    setError('');
    setSaving(false);
  }, [open, initialPet, owners.length]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      let resolvedOwnerId = ownerId || null;
      let createdOwner = null;
      if (ownerMode === 'new' && newOwnerName.trim()) {
        createdOwner = await saveOwner(businessId, {
          name: newOwnerName,
          phone: newOwnerPhone,
        });
        resolvedOwnerId = createdOwner.id;
      }
      const savedPet = await savePet(businessId, {
        id: initialPet?.id,
        ownerId: resolvedOwnerId,
        name,
        species,
        breed,
        sex,
        sterilized,
        birthdate,
        weight,
        color,
        chipCode,
        allergies,
        notes,
      });
      onSaved?.({ pet: savedPet, owner: createdOwner });
      onClose?.();
    } catch (err) {
      setError(err?.message || 'No se pudo guardar el paciente.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={initialPet ? `Editar paciente · ${initialPet.name}` : 'Registrar paciente'}
      widthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <div className="space-y-4 overflow-y-auto p-5">
          {/* Propietario */}
          <div className="rounded-2xl border border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] p-3.5">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-[var(--mg-text-secondary)]">Propietario</span>
              <div className="inline-flex rounded-lg border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setOwnerMode('existing')}
                  className={`rounded-md px-2.5 py-1 transition-colors ${ownerMode === 'existing' ? 'bg-[var(--mg-brand)] text-white' : 'text-[var(--mg-text-muted)]'}`}
                >
                  Existente
                </button>
                <button
                  type="button"
                  onClick={() => setOwnerMode('new')}
                  className={`rounded-md px-2.5 py-1 transition-colors ${ownerMode === 'new' ? 'bg-[var(--mg-brand)] text-white' : 'text-[var(--mg-text-muted)]'}`}
                >
                  Nuevo
                </button>
              </div>
            </div>
            {ownerMode === 'existing' ? (
              <select
                value={ownerId}
                onChange={(e) => setOwnerId(e.target.value)}
                className="mg-input w-full text-sm"
              >
                <option value="">Sin asignar</option>
                {owners.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}{o.phone ? ` · ${o.phone}` : ''}
                  </option>
                ))}
              </select>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  value={newOwnerName}
                  onChange={(e) => setNewOwnerName(e.target.value)}
                  placeholder="Nombre del propietario"
                  className="mg-input w-full text-sm"
                />
                <input
                  type="tel"
                  value={newOwnerPhone}
                  onChange={(e) => setNewOwnerPhone(e.target.value)}
                  placeholder="Teléfono WhatsApp"
                  className="mg-input w-full text-sm tabular-nums"
                />
              </div>
            )}
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <label className="block">
              <FieldLabel required>Nombre del paciente</FieldLabel>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Rocky"
                className="mg-input w-full text-sm"
                required
              />
            </label>
            <label className="block">
              <FieldLabel>Especie</FieldLabel>
              <select value={species} onChange={(e) => setSpecies(e.target.value)} className="mg-input w-full text-sm">
                {VET_SPECIES.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <FieldLabel>Raza</FieldLabel>
              <input
                type="text"
                value={breed}
                onChange={(e) => setBreed(e.target.value)}
                placeholder="Ej. Golden Retriever, Mestizo"
                className="mg-input w-full text-sm"
              />
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <FieldLabel>Sexo</FieldLabel>
                <select value={sex} onChange={(e) => setSex(e.target.value)} className="mg-input w-full text-sm">
                  <option value="">—</option>
                  <option value="Macho">Macho</option>
                  <option value="Hembra">Hembra</option>
                </select>
              </label>
              <label className="block">
                <FieldLabel>Peso (kg)</FieldLabel>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  placeholder="0.0"
                  className="mg-input w-full text-sm tabular-nums"
                />
              </label>
            </div>
            <label className="block">
              <FieldLabel>Fecha de nacimiento</FieldLabel>
              <input
                type="date"
                value={birthdate}
                onChange={(e) => setBirthdate(e.target.value)}
                className="mg-input w-full text-sm"
              />
            </label>
            <label className="block">
              <FieldLabel>Color / Señas particulares</FieldLabel>
              <input
                type="text"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="Ej. Dorado, mancha blanca"
                className="mg-input w-full text-sm"
              />
            </label>
            <label className="block">
              <FieldLabel>Código / Microchip</FieldLabel>
              <input
                type="text"
                value={chipCode}
                onChange={(e) => setChipCode(e.target.value)}
                placeholder="Opcional"
                className="mg-input w-full font-mono text-sm"
              />
            </label>
            <label className="flex items-center gap-2.5 self-end pb-2 text-xs font-bold text-[var(--mg-text-primary)]">
              <input
                type="checkbox"
                checked={sterilized}
                onChange={(e) => setSterilized(e.target.checked)}
                className="h-4 w-4 rounded accent-[var(--mg-brand)]"
              />
              Esterilizado / Castrado
            </label>
          </div>

          <label className="block">
            <FieldLabel>Alergias o contraindicaciones médicas</FieldLabel>
            <input
              type="text"
              value={allergies}
              onChange={(e) => setAllergies(e.target.value)}
              placeholder="Ej. Alérgico a penicilina, sensible a anestésicos…"
              className="mg-input w-full text-sm"
            />
          </label>

          <label className="block">
            <FieldLabel>Antecedentes / Observaciones generales</FieldLabel>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              className="mg-input w-full resize-none text-sm"
            />
          </label>

          {error ? <p role="alert" className="rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-3 py-2 text-xs font-bold text-[var(--mg-danger)]">{error}</p> : null}
        </div>
        <div className="flex justify-end gap-2 border-t border-[var(--mg-separator)] px-5 py-3.5">
          <button type="button" onClick={onClose} className="min-h-[40px] rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-4 text-xs font-bold text-[var(--mg-text-secondary)]">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="min-h-[40px] rounded-xl bg-[var(--mg-brand)] px-5 text-xs font-black text-white disabled:opacity-50">
            {saving ? 'Guardando…' : initialPet ? 'Guardar cambios' : 'Registrar paciente'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function ClinicalRecordModal({ open, onClose, businessId, pet, defaultVetName = '', onSaved }) {
  const [attentionType, setAttentionType] = useState('consulta');
  const [visitDate, setVisitDate] = useState('');
  const [vetName, setVetName] = useState('');
  const [weight, setWeight] = useState('');
  const [temperature, setTemperature] = useState('');
  const [heartRate, setHeartRate] = useState('');
  const [respiratoryRate, setRespiratoryRate] = useState('');
  const [reason, setReason] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [treatment, setTreatment] = useState('');
  const [nextVisitDate, setNextVisitDate] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setAttentionType('consulta');
    setVisitDate(new Date().toISOString().slice(0, 10));
    setVetName(defaultVetName || '');
    setWeight(pet?.weight != null ? String(pet.weight) : '');
    setTemperature('');
    setHeartRate('');
    setRespiratoryRate('');
    setReason('');
    setDiagnosis('');
    setTreatment('');
    setNextVisitDate('');
    setNotes('');
    setError('');
    setSaving(false);
  }, [open, pet, defaultVetName]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (saving) return;
    if (!reason.trim() && !diagnosis.trim() && !treatment.trim()) {
      setError('Registra al menos el motivo, diagnóstico o tratamiento aplicado.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const saved = await saveRecord(businessId, pet.id, {
        attentionType,
        visitDate,
        vetName,
        weight,
        temperature,
        heartRate,
        respiratoryRate,
        reason,
        diagnosis,
        treatment,
        nextVisitDate,
        notes,
      });
      onSaved?.(saved);
      onClose?.();
    } catch (err) {
      setError(err?.message || 'No se pudo registrar la atención clínica.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Nueva atención clínica"
      subtitle={pet ? `Paciente: ${pet.name}` : ''}
      widthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <div className="space-y-4 overflow-y-auto p-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block">
              <FieldLabel>Tipo de atención</FieldLabel>
              <select value={attentionType} onChange={(e) => setAttentionType(e.target.value)} className="mg-input w-full text-sm">
                {VET_ATTENTION_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <FieldLabel>Fecha</FieldLabel>
              <input type="date" value={visitDate} onChange={(e) => setVisitDate(e.target.value)} className="mg-input w-full text-sm" required />
            </label>
            <label className="block">
              <FieldLabel>Profesional</FieldLabel>
              <input type="text" value={vetName} onChange={(e) => setVetName(e.target.value)} placeholder="Médico veterinario" className="mg-input w-full text-sm" />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] p-3 sm:grid-cols-4">
            <label className="block">
              <FieldLabel>Peso (kg)</FieldLabel>
              <input type="number" step="0.1" min="0" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="—" className="mg-input w-full text-sm tabular-nums" />
            </label>
            <label className="block">
              <FieldLabel>Temp (°C)</FieldLabel>
              <input type="number" step="0.1" min="30" max="45" value={temperature} onChange={(e) => setTemperature(e.target.value)} placeholder="38.5" className="mg-input w-full text-sm tabular-nums" />
            </label>
            <label className="block">
              <FieldLabel>FC (lpm)</FieldLabel>
              <input type="number" min="0" value={heartRate} onChange={(e) => setHeartRate(e.target.value)} placeholder="—" className="mg-input w-full text-sm tabular-nums" />
            </label>
            <label className="block">
              <FieldLabel>FR (rpm)</FieldLabel>
              <input type="number" min="0" value={respiratoryRate} onChange={(e) => setRespiratoryRate(e.target.value)} placeholder="—" className="mg-input w-full text-sm tabular-nums" />
            </label>
          </div>

          <label className="block">
            <FieldLabel>Motivo / Síntomas</FieldLabel>
            <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej. Decaimiento, fiebre, control post-operatorio" className="mg-input w-full text-sm" />
          </label>

          <label className="block">
            <FieldLabel>Diagnóstico</FieldLabel>
            <textarea value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} rows={2} placeholder="Hallazgos clínicos y diagnóstico presuntivo o definitivo" className="mg-input w-full resize-none text-sm" />
          </label>

          <label className="block">
            <FieldLabel>Tratamiento y procedimiento aplicado</FieldLabel>
            <textarea value={treatment} onChange={(e) => setTreatment(e.target.value)} rows={2} placeholder="Antibióticos aplicados en consulta, sueroterapia, curación, cirugía…" className="mg-input w-full resize-none text-sm" />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <FieldLabel>Próximo control (crea recordatorio)</FieldLabel>
              <input type="date" value={nextVisitDate} onChange={(e) => setNextVisitDate(e.target.value)} className="mg-input w-full text-sm" />
            </label>
            <label className="block">
              <FieldLabel>Observaciones adicionales</FieldLabel>
              <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Dieta, reposo o notas de laboratorio" className="mg-input w-full text-sm" />
            </label>
          </div>

          {error ? <p role="alert" className="rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-3 py-2 text-xs font-bold text-[var(--mg-danger)]">{error}</p> : null}
        </div>
        <div className="flex justify-end gap-2 border-t border-[var(--mg-separator)] px-5 py-3.5">
          <button type="button" onClick={onClose} className="min-h-[40px] rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-4 text-xs font-bold text-[var(--mg-text-secondary)]">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="min-h-[40px] rounded-xl bg-[var(--mg-brand)] px-5 text-xs font-black text-white disabled:opacity-50">
            {saving ? 'Guardando…' : 'Guardar atención'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function PrescriptionModal({ open, onClose, businessId, pet, records = [], pharmacyProducts = [], onSaved }) {
  const [recordId, setRecordId] = useState('');
  const [items, setItems] = useState([{ name: '', productId: null, dosage: '', frequency: '', duration: '', route: 'Oral' }]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setRecordId(records[0]?.id || '');
    setItems([{ name: '', productId: null, dosage: '', frequency: '', duration: '', route: 'Oral' }]);
    setNotes('');
    setError('');
    setSaving(false);
  }, [open, records]);

  function updateItem(idx, patch) {
    setItems((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  }

  function addItemRow() {
    setItems((prev) => [...prev, { name: '', productId: null, dosage: '', frequency: '', duration: '', route: 'Oral' }]);
  }

  function removeItemRow(idx) {
    setItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      const saved = await savePrescription(businessId, pet.id, {
        recordId: recordId || null,
        items,
        notes,
      });
      onSaved?.(saved);
      onClose?.();
    } catch (err) {
      setError(err?.message || 'No se pudo guardar la receta.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Nueva receta / medicación"
      subtitle={pet ? `Paciente: ${pet.name}` : ''}
      widthClass="max-w-3xl"
    >
      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <div className="space-y-4 overflow-y-auto p-5">
          {records.length > 0 ? (
            <label className="block">
              <FieldLabel>Vincular a consulta (opcional)</FieldLabel>
              <select value={recordId} onChange={(e) => setRecordId(e.target.value)} className="mg-input w-full text-sm">
                <option value="">Sin consulta vinculada</option>
                {records.slice(0, 12).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.visitDate} · {r.diagnosis || r.reason || r.attentionType}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <datalist id="vet-pharmacy-meds">
            {pharmacyProducts.map((p) => (
              <option key={p.id} value={p.name} />
            ))}
          </datalist>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <FieldLabel required>Medicamentos / Antibióticos</FieldLabel>
              <button
                type="button"
                onClick={addItemRow}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] px-2.5 py-1 text-[11px] font-black text-[var(--mg-brand-text)]"
              >
                <Plus className="h-3.5 w-3.5" /> Añadir ítem
              </button>
            </div>

            {items.map((item, idx) => (
              <div key={idx} className="rounded-2xl border border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] p-3">
                <div className="grid gap-2.5 sm:grid-cols-12">
                  <div className="sm:col-span-5">
                    <FieldLabel>Medicamento</FieldLabel>
                    <input
                      type="text"
                      list="vet-pharmacy-meds"
                      value={item.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        const match = pharmacyProducts.find((p) => p.name.toLowerCase() === val.trim().toLowerCase());
                        updateItem(idx, { name: val, productId: match?.id || null });
                      }}
                      placeholder="Ej. Amoxicilina + Ác. Clavulánico"
                      className="mg-input w-full text-xs"
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <FieldLabel>Dosis</FieldLabel>
                    <input
                      type="text"
                      value={item.dosage}
                      onChange={(e) => updateItem(idx, { dosage: e.target.value })}
                      placeholder="1 comp / 2 ml"
                      className="mg-input w-full text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <FieldLabel>Frecuencia</FieldLabel>
                    <input
                      type="text"
                      value={item.frequency}
                      onChange={(e) => updateItem(idx, { frequency: e.target.value })}
                      placeholder="Cada 12 h"
                      className="mg-input w-full text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <FieldLabel>Duración</FieldLabel>
                    <input
                      type="text"
                      value={item.duration}
                      onChange={(e) => updateItem(idx, { duration: e.target.value })}
                      placeholder="7 días"
                      className="mg-input w-full text-xs"
                    />
                  </div>
                  <div className="flex items-end justify-end sm:col-span-1">
                    {items.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => removeItemRow(idx)}
                        aria-label="Quitar medicamento"
                        className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--mg-danger)] hover:bg-[var(--mg-danger-bg)]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--mg-text-muted)]">Vía:</span>
                  {ROUTES.map((route) => (
                    <button
                      key={route}
                      type="button"
                      onClick={() => updateItem(idx, { route })}
                      className={`rounded-md border px-2 py-0.5 text-[10px] font-bold transition-colors ${
                        item.route === route
                          ? 'border-[var(--mg-brand)] bg-[var(--mg-brand)] text-white'
                          : 'border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-[var(--mg-text-secondary)]'
                      }`}
                    >
                      {route}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <label className="block">
            <FieldLabel>Indicaciones generales</FieldLabel>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Administrar junto con alimento, completar esquema antibiótico…"
              className="mg-input w-full resize-none text-sm"
            />
          </label>

          {error ? <p role="alert" className="rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-3 py-2 text-xs font-bold text-[var(--mg-danger)]">{error}</p> : null}
        </div>
        <div className="flex justify-end gap-2 border-t border-[var(--mg-separator)] px-5 py-3.5">
          <button type="button" onClick={onClose} className="min-h-[40px] rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-4 text-xs font-bold text-[var(--mg-text-secondary)]">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="min-h-[40px] rounded-xl bg-[var(--mg-brand)] px-5 text-xs font-black text-white disabled:opacity-50">
            {saving ? 'Guardando…' : 'Guardar receta'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function VaccinationModal({ open, onClose, businessId, pet, defaultVetName = '', pharmacyProducts = [], onSaved }) {
  const [category, setCategory] = useState('vacuna');
  const [vaccineName, setVaccineName] = useState('');
  const [productId, setProductId] = useState(null);
  const [dose, setDose] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [dateApplied, setDateApplied] = useState('');
  const [nextDue, setNextDue] = useState('');
  const [vetName, setVetName] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setCategory('vacuna');
    setVaccineName('');
    setProductId(null);
    setDose('');
    setBatchNumber('');
    setDateApplied(new Date().toISOString().slice(0, 10));
    setNextDue('');
    setVetName(defaultVetName || '');
    setNotes('');
    setError('');
    setSaving(false);
  }, [open, defaultVetName]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      const saved = await saveVaccination(businessId, pet.id, {
        category,
        vaccineName,
        productId,
        dose,
        batchNumber,
        dateApplied,
        nextDue,
        vetName,
        notes,
      });
      onSaved?.(saved);
      onClose?.();
    } catch (err) {
      setError(err?.message || 'No se pudo registrar la aplicación.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Registrar vacuna o desparasitación"
      subtitle={pet ? `Paciente: ${pet.name}` : ''}
      widthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <div className="space-y-3.5 overflow-y-auto p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <FieldLabel>Categoría</FieldLabel>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="mg-input w-full text-sm">
                {VET_VACCINE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <FieldLabel>Profesional</FieldLabel>
              <input type="text" value={vetName} onChange={(e) => setVetName(e.target.value)} className="mg-input w-full text-sm" />
            </label>
          </div>

          <datalist id="vet-vaccine-products">
            {pharmacyProducts.map((p) => (
              <option key={p.id} value={p.name} />
            ))}
          </datalist>

          <label className="block">
            <FieldLabel required>Nombre de vacuna o producto</FieldLabel>
            <input
              type="text"
              list="vet-vaccine-products"
              value={vaccineName}
              onChange={(e) => {
                const val = e.target.value;
                const match = pharmacyProducts.find((p) => p.name.toLowerCase() === val.trim().toLowerCase());
                setVaccineName(val);
                setProductId(match?.id || null);
              }}
              placeholder="Ej. Séxtuple Canina, Antirrábica, Drontal Plus"
              className="mg-input w-full text-sm"
              required
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <FieldLabel>Dosis</FieldLabel>
              <input type="text" value={dose} onChange={(e) => setDose(e.target.value)} placeholder="Ej. 1 ml, 1 tableta" className="mg-input w-full text-sm" />
            </label>
            <label className="block">
              <FieldLabel>Lote / Serie</FieldLabel>
              <input type="text" value={batchNumber} onChange={(e) => setBatchNumber(e.target.value)} placeholder="Opcional" className="mg-input w-full font-mono text-sm" />
            </label>
            <label className="block">
              <FieldLabel required>Fecha aplicada</FieldLabel>
              <input type="date" value={dateApplied} onChange={(e) => setDateApplied(e.target.value)} className="mg-input w-full text-sm" required />
            </label>
            <label className="block">
              <FieldLabel>Próxima dosis (agenda automática)</FieldLabel>
              <input type="date" value={nextDue} onChange={(e) => setNextDue(e.target.value)} className="mg-input w-full text-sm" />
            </label>
          </div>

          <label className="block">
            <FieldLabel>Observaciones</FieldLabel>
            <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Sin reacciones adversas" className="mg-input w-full text-sm" />
          </label>

          {error ? <p role="alert" className="rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-3 py-2 text-xs font-bold text-[var(--mg-danger)]">{error}</p> : null}
        </div>
        <div className="flex justify-end gap-2 border-t border-[var(--mg-separator)] px-5 py-3.5">
          <button type="button" onClick={onClose} className="min-h-[40px] rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-4 text-xs font-bold text-[var(--mg-text-secondary)]">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="min-h-[40px] rounded-xl bg-[var(--mg-brand)] px-5 text-xs font-black text-white disabled:opacity-50">
            {saving ? 'Guardando…' : 'Registrar'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function ReminderFormModal({ open, onClose, businessId, pets = [], ownersById = new Map(), initialPetId = '', onSaved }) {
  const [petId, setPetId] = useState('');
  const [type, setType] = useState('control');
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setPetId(initialPetId || pets[0]?.id || '');
    setType('control');
    setTitle('');
    setDueDate(new Date().toISOString().slice(0, 10));
    setNotes('');
    setError('');
    setSaving(false);
  }, [open, initialPetId, pets]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (saving) return;
    if (!petId) {
      setError('Selecciona un paciente.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const saved = await saveReminder(businessId, petId, { type, title, dueDate, notes });
      onSaved?.(saved);
      onClose?.();
    } catch (err) {
      setError(err?.message || 'No se pudo guardar el recordatorio.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell open={open} onClose={onClose} title="Nuevo recordatorio clínico" widthClass="max-w-lg">
      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <div className="space-y-3.5 overflow-y-auto p-5">
          <label className="block">
            <FieldLabel required>Paciente</FieldLabel>
            <select value={petId} onChange={(e) => setPetId(e.target.value)} className="mg-input w-full text-sm" required>
              <option value="">Seleccionar paciente…</option>
              {pets.map((p) => {
                const owner = p.ownerId ? ownersById.get(p.ownerId) : null;
                return (
                  <option key={p.id} value={p.id}>
                    {p.name}{owner?.name ? ` · ${owner.name}` : ''}
                  </option>
                );
              })}
            </select>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <FieldLabel>Tipo</FieldLabel>
              <select value={type} onChange={(e) => setType(e.target.value)} className="mg-input w-full text-sm">
                {VET_REMINDER_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <FieldLabel required>Fecha programada</FieldLabel>
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="mg-input w-full text-sm" required />
            </label>
          </div>
          <label className="block">
            <FieldLabel required>Concepto</FieldLabel>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ej. Refuerzo vacuna séxtuple, Retiro de puntos, Baño medicado" className="mg-input w-full text-sm" required />
          </label>
          <label className="block">
            <FieldLabel>Observaciones</FieldLabel>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="mg-input w-full resize-none text-sm" />
          </label>
          {error ? <p role="alert" className="rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-3 py-2 text-xs font-bold text-[var(--mg-danger)]">{error}</p> : null}
        </div>
        <div className="flex justify-end gap-2 border-t border-[var(--mg-separator)] px-5 py-3.5">
          <button type="button" onClick={onClose} className="min-h-[40px] rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-4 text-xs font-bold text-[var(--mg-text-secondary)]">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="min-h-[40px] rounded-xl bg-[var(--mg-brand)] px-5 text-xs font-black text-white disabled:opacity-50">
            {saving ? 'Guardando…' : 'Programar'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
