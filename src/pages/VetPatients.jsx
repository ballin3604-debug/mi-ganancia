import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Calendar,
  ClipboardList,
  Edit3,
  FileText,
  MessageSquare,
  Pill,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  Stethoscope,
  Syringe,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useBusiness } from '../context/BusinessContext';
import { getProducts } from '../services/products';
import {
  VET_ATTENTION_TYPES,
  VET_SPECIES,
  VET_VACCINE_CATEGORIES,
  getDueStatus,
  getOwners,
  getPets,
  getPrescriptions,
  getRecords,
  getVaccinations,
  ownerWhatsApp,
  petAge,
  prescriptionMessage,
} from '../services/vet';
import {
  ClinicalRecordModal,
  OwnerFormModal,
  PetFormModal,
  PrescriptionModal,
  VaccinationModal,
} from '../components/vet/VetModals';
import { printVetPrescription } from '../components/vet/VetPrescriptionPrint';

function formatShortDate(value) {
  if (!value) return '—';
  const d = value.length === 10 ? new Date(`${value}T00:00:00`) : new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-BO', { day: '2-digit', month: 'short', year: 'numeric' });
}

function speciesLabel(species) {
  return VET_SPECIES.find((s) => s.id === species)?.label || species || 'Paciente';
}

function attentionLabel(type) {
  return VET_ATTENTION_TYPES.find((t) => t.id === type)?.label || 'Consulta';
}

function vaccineCategoryLabel(cat) {
  return VET_VACCINE_CATEGORIES.find((c) => c.id === cat)?.label || 'Vacuna';
}

function DueBadge({ date }) {
  if (!date) return <span className="text-[11px] font-medium text-[var(--mg-text-faint)]">—</span>;
  const status = getDueStatus(date);
  const styles = {
    overdue: 'border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]',
    today: 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]',
    soon: 'border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]',
    scheduled: 'border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]',
    none: 'border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]',
  };
  const statusText = status === 'overdue'
    ? 'Vencida'
    : status === 'today'
      ? 'Hoy'
      : status === 'soon'
        ? 'Próxima'
        : 'Vigente';

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold tabular-nums ${styles[status]}`}>
      <span>{formatShortDate(date)}</span>
      <span className="opacity-80">· {statusText}</span>
    </span>
  );
}

export default function VetPatients() {
  const { businessId, sellerName, user } = useAuth();
  const { business, settings } = useBusiness();
  const { petId: routePetId } = useParams();
  const navigate = useNavigate();

  const [owners, setOwners] = useState([]);
  const [pets, setPets] = useState([]);
  const [pharmacyProducts, setPharmacyProducts] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState('');

  const [search, setSearch] = useState('');
  const [speciesFilter, setSpeciesFilter] = useState('all');
  const [selectedPetId, setSelectedPetId] = useState(routePetId || '');
  const [activeTab, setActiveTab] = useState('records');

  const [records, setRecords] = useState([]);
  const [prescriptions, setPrescriptions] = useState([]);
  const [vaccinations, setVaccinations] = useState([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [petModal, setPetModal] = useState({ open: false, pet: null });
  const [ownerModal, setOwnerModal] = useState({ open: false, owner: null });
  const [recordModalOpen, setRecordModalOpen] = useState(false);
  const [prescriptionModalOpen, setPrescriptionModalOpen] = useState(false);
  const [vaccinationModalOpen, setVaccinationModalOpen] = useState(false);

  const defaultVetName = sellerName || user?.displayName || '';

  const loadDirectory = useCallback(async () => {
    if (!businessId) return;
    setLoadingList(true);
    setListError('');
    try {
      const [ownerRows, petRows, prodRows] = await Promise.all([
        getOwners(businessId),
        getPets(businessId),
        getProducts(businessId).catch(() => []),
      ]);
      setOwners(ownerRows);
      setPets(petRows);
      setPharmacyProducts(prodRows || []);
    } catch (err) {
      setListError(err?.message || 'No se pudo cargar el registro de pacientes.');
    } finally {
      setLoadingList(false);
    }
  }, [businessId]);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  useEffect(() => {
    if (routePetId) setSelectedPetId(routePetId);
  }, [routePetId]);

  const ownersById = useMemo(() => new Map(owners.map((o) => [o.id, o])), [owners]);

  const filteredPets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pets.filter((pet) => {
      if (speciesFilter === 'otros') {
        if (pet.species === 'perro' || pet.species === 'gato') return false;
      } else if (speciesFilter !== 'all' && pet.species !== speciesFilter) {
        return false;
      }
      if (!q) return true;
      const owner = pet.ownerId ? ownersById.get(pet.ownerId) : null;
      return [
        pet.name,
        pet.breed,
        pet.chipCode,
        owner?.name,
        owner?.phone,
      ].some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [pets, ownersById, search, speciesFilter]);

  const selectedPet = useMemo(
    () => pets.find((p) => p.id === selectedPetId) || filteredPets[0] || null,
    [pets, filteredPets, selectedPetId],
  );
  const selectedOwner = selectedPet?.ownerId ? ownersById.get(selectedPet.ownerId) || null : null;

  const loadPatientDossier = useCallback(async (petId) => {
    if (!businessId || !petId) {
      setRecords([]);
      setPrescriptions([]);
      setVaccinations([]);
      return;
    }
    setLoadingDetail(true);
    try {
      const [recRows, rxRows, vacRows] = await Promise.all([
        getRecords(businessId, petId),
        getPrescriptions(businessId, petId),
        getVaccinations(businessId, petId),
      ]);
      setRecords(recRows);
      setPrescriptions(rxRows);
      setVaccinations(vacRows);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingDetail(false);
    }
  }, [businessId]);

  useEffect(() => {
    if (selectedPet?.id) {
      loadPatientDossier(selectedPet.id);
    } else {
      setRecords([]);
      setPrescriptions([]);
      setVaccinations([]);
    }
  }, [selectedPet?.id, loadPatientDossier]);

  const prescriptionsByRecordId = useMemo(() => {
    const map = new Map();
    for (const rx of prescriptions) {
      if (!rx.recordId) continue;
      const list = map.get(rx.recordId) || [];
      list.push(rx);
      map.set(rx.recordId, list);
    }
    return map;
  }, [prescriptions]);

  function handleSelectPet(pet) {
    setSelectedPetId(pet.id);
    if (routePetId && routePetId !== pet.id) {
      navigate(`/veterinaria/pacientes/${pet.id}`, { replace: true });
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-4 pb-28 pt-4 lg:pb-8">
      {/* Cabecera ejecutiva */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]">
            <Stethoscope className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-xl font-black tracking-tight text-[var(--mg-text-primary)]">
                Pacientes e Historial Clínico
              </h1>
              <span className="shrink-0 rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-2.5 py-0.5 text-[10px] font-black text-[var(--mg-text-secondary)]">
                {pets.length}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/veterinaria/recordatorios')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3.5 text-xs font-bold text-[var(--mg-text-secondary)] transition-colors hover:border-[var(--mg-brand-border)] hover:text-[var(--mg-brand-text)]"
          >
            <Calendar className="h-4 w-4" /> Agenda
          </button>
          <button
            type="button"
            onClick={() => setOwnerModal({ open: true, owner: null })}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3.5 text-xs font-bold text-[var(--mg-text-secondary)] transition-colors hover:border-[var(--mg-brand-border)] hover:text-[var(--mg-brand-text)]"
          >
            <UserPlus className="h-4 w-4" /> Propietario
          </button>
          <button
            type="button"
            onClick={() => setPetModal({ open: true, pet: null })}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--mg-brand)] px-4 text-xs font-black text-white shadow-xs transition-all hover:bg-[var(--mg-brand-hover)] active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" /> Nuevo paciente
          </button>
        </div>
      </header>

      {listError ? (
        <div role="alert" className="rounded-2xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-4 py-3 text-xs font-bold text-[var(--mg-danger)]">
          {listError}
        </div>
      ) : null}

      {/* Espacio maestro-detalle */}
      <div className="grid min-h-[600px] overflow-hidden rounded-3xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] shadow-[var(--mg-shadow-sm)] xl:grid-cols-[330px_minmax(0,1fr)]">
        {/* Columna izquierda: Directorio de pacientes */}
        <aside className="flex min-h-0 flex-col border-b border-[var(--mg-separator)] xl:border-b-0 xl:border-r">
          <div className="space-y-2.5 border-b border-[var(--mg-separator)] p-3.5">
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--mg-text-muted)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar mascota, dueño o teléfono…"
                className="mg-input min-h-[38px] w-full !rounded-xl pl-9 text-xs"
              />
            </label>
            <div className="flex gap-1 overflow-x-auto scrollbar-none">
              {[
                { id: 'all', label: 'Todos' },
                { id: 'perro', label: 'Caninos' },
                { id: 'gato', label: 'Felinos' },
                { id: 'otros', label: 'Otros' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSpeciesFilter(tab.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    speciesFilter === tab.id
                      ? 'bg-[var(--mg-brand)] text-white'
                      : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] hover:text-[var(--mg-text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[300px] flex-1 space-y-1 overflow-y-auto p-2.5 xl:max-h-[640px]">
            {loadingList ? (
              <div className="space-y-2 p-1">
                {[0, 1, 2, 3].map((i) => <div key={i} className="mg-skeleton h-16 rounded-xl" />)}
              </div>
            ) : filteredPets.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
                <p className="text-xs font-bold text-[var(--mg-text-secondary)]">Sin pacientes encontrados</p>
                <button
                  type="button"
                  onClick={() => setPetModal({ open: true, pet: null })}
                  className="mt-3 inline-flex items-center gap-1 rounded-xl bg-[var(--mg-brand)] px-3.5 py-2 text-[11px] font-black text-white"
                >
                  <Plus className="h-3.5 w-3.5" /> Registrar paciente
                </button>
              </div>
            ) : (
              filteredPets.map((pet) => {
                const owner = pet.ownerId ? ownersById.get(pet.ownerId) : null;
                const isSelected = selectedPet?.id === pet.id;
                const age = petAge(pet.birthdate);
                const initials = String(pet.name || '?').slice(0, 2).toUpperCase();
                return (
                  <button
                    key={pet.id}
                    type="button"
                    onClick={() => handleSelectPet(pet)}
                    className={`flex w-full items-center gap-3 rounded-2xl border p-2.5 text-left transition-all ${
                      isSelected
                        ? 'border-[var(--mg-brand)] bg-[var(--mg-brand-bg)]'
                        : 'border-transparent bg-[var(--mg-bg-elevated)]/60 hover:border-[var(--mg-border)] hover:bg-[var(--mg-bg-elevated)]'
                    }`}
                  >
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-black tracking-tight ${
                      isSelected
                        ? 'bg-[var(--mg-brand)] text-white'
                        : 'border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-[var(--mg-brand-text)]'
                    }`}>
                      {initials}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-black text-[var(--mg-text-primary)]">{pet.name}</p>
                        {pet.allergies ? (
                          <span title={`Alergia: ${pet.allergies}`} className="h-2 w-2 shrink-0 rounded-full bg-[var(--mg-danger)]" />
                        ) : null}
                      </div>
                      <p className="truncate text-[11px] font-semibold text-[var(--mg-text-secondary)]">
                        {speciesLabel(pet.species)}{pet.breed ? ` · ${pet.breed}` : ''}{age ? ` · ${age}` : ''}
                      </p>
                      <p className="truncate text-[10px] font-medium text-[var(--mg-text-muted)]">
                        {owner ? `${owner.name}${owner.phone ? ` · ${owner.phone}` : ''}` : 'Sin propietario asignado'}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Columna derecha: Expediente Clínico */}
        <section className="flex min-w-0 flex-col">
          {!selectedPet ? (
            <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]">
                <ClipboardList className="h-6 w-6" />
              </span>
              <p className="mt-3 text-sm font-black text-[var(--mg-text-primary)]">Selecciona o registra un paciente</p>
              <button
                type="button"
                onClick={() => setPetModal({ open: true, pet: null })}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[var(--mg-brand)] px-4 py-2.5 text-xs font-black text-white"
              >
                <Plus className="h-4 w-4" /> Nuevo paciente
              </button>
            </div>
          ) : (
            <>
              {/* Cabecera del expediente */}
              <div className="border-b border-[var(--mg-separator)] px-5 py-4 sm:px-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-black tracking-tight text-[var(--mg-text-primary)]">
                        {selectedPet.name}
                      </h2>
                      <span className="rounded-md border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-[var(--mg-brand-text)]">
                        {speciesLabel(selectedPet.species)}
                      </span>
                      {selectedPet.sterilized ? (
                        <span className="rounded-md border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2 py-0.5 text-[10px] font-bold text-[var(--mg-text-secondary)]">
                          Esterilizado
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold text-[var(--mg-text-muted)]">
                      {selectedPet.breed ? <span>{selectedPet.breed}</span> : null}
                      {selectedPet.sex ? <span>· {selectedPet.sex}</span> : null}
                      {petAge(selectedPet.birthdate) ? <span>· {petAge(selectedPet.birthdate)}</span> : null}
                      {selectedPet.weight != null ? <span className="tabular-nums">· {selectedPet.weight} kg</span> : null}
                    </p>
                    {selectedOwner ? (
                      <p className="mt-1 text-xs font-medium text-[var(--mg-text-secondary)]">
                        Propietario: <strong className="font-bold text-[var(--mg-text-primary)]">{selectedOwner.name}</strong>
                        {selectedOwner.phone ? <span className="tabular-nums"> · {selectedOwner.phone}</span> : null}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {selectedOwner?.phone ? (
                      <a
                        href={ownerWhatsApp(selectedOwner.phone, `Estimado/a ${selectedOwner.name}, nos comunicamos respecto a ${selectedPet.name}.`)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-3 text-[11px] font-black text-[var(--mg-success-text)] transition-colors hover:brightness-95"
                      >
                        <MessageSquare className="h-3.5 w-3.5" /> WhatsApp
                      </a>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setPetModal({ open: true, pet: selectedPet })}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-3 text-[11px] font-bold text-[var(--mg-text-secondary)] hover:text-[var(--mg-text-primary)]"
                    >
                      <Edit3 className="h-3.5 w-3.5" /> Editar ficha
                    </button>
                  </div>
                </div>

                {selectedPet.allergies ? (
                  <div className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] px-3 py-2 text-xs font-bold text-[var(--mg-danger)]">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>Alergias / Contraindicaciones: {selectedPet.allergies}</span>
                  </div>
                ) : null}

                {/* Pestañas clínicas */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex gap-1 overflow-x-auto rounded-xl bg-[var(--mg-bg-elevated)] p-1 scrollbar-none">
                    {[
                      { id: 'records', label: 'Historial clínico', count: records.length, Icon: FileText },
                      { id: 'prescriptions', label: 'Medicamentos y Recetas', count: prescriptions.length, Icon: Pill },
                      { id: 'vaccinations', label: 'Vacunas y Desparasitación', count: vaccinations.length, Icon: Syringe },
                      { id: 'profile', label: 'Ficha completa', count: null, Icon: Users },
                    ].map((tab) => {
                      const active = activeTab === tab.id;
                      const TabIcon = tab.Icon;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setActiveTab(tab.id)}
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-black transition-all ${
                            active
                              ? 'bg-[var(--mg-brand)] text-white shadow-xs'
                              : 'text-[var(--mg-text-secondary)] hover:text-[var(--mg-text-primary)]'
                          }`}
                        >
                          <TabIcon className="h-3.5 w-3.5" />
                          <span>{tab.label}</span>
                          {tab.count !== null ? (
                            <span className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${active ? 'bg-white/20' : 'bg-[var(--mg-bg-surface)] text-[var(--mg-text-muted)]'}`}>
                              {tab.count}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>

                  {activeTab === 'records' ? (
                    <button
                      type="button"
                      onClick={() => setRecordModalOpen(true)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[var(--mg-brand)] px-3.5 text-[11px] font-black text-white hover:bg-[var(--mg-brand-hover)]"
                    >
                      <Plus className="h-3.5 w-3.5" /> Nueva atención
                    </button>
                  ) : activeTab === 'prescriptions' ? (
                    <button
                      type="button"
                      onClick={() => setPrescriptionModalOpen(true)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[var(--mg-brand)] px-3.5 text-[11px] font-black text-white hover:bg-[var(--mg-brand-hover)]"
                    >
                      <Plus className="h-3.5 w-3.5" /> Nueva receta
                    </button>
                  ) : activeTab === 'vaccinations' ? (
                    <button
                      type="button"
                      onClick={() => setVaccinationModalOpen(true)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[var(--mg-brand)] px-3.5 text-[11px] font-black text-white hover:bg-[var(--mg-brand-hover)]"
                    >
                      <Plus className="h-3.5 w-3.5" /> Registrar aplicación
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Contenido de la pestaña */}
              <div className="flex-1 overflow-y-auto p-5 sm:p-6">
                {loadingDetail ? (
                  <div className="space-y-3">
                    <div className="mg-skeleton h-28 rounded-2xl" />
                    <div className="mg-skeleton h-28 rounded-2xl" />
                  </div>
                ) : activeTab === 'records' ? (
                  records.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)]/50 py-14 text-center">
                      <p className="text-xs font-bold text-[var(--mg-text-secondary)]">Sin atenciones clínicas registradas</p>
                      <button
                        type="button"
                        onClick={() => setRecordModalOpen(true)}
                        className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[var(--mg-brand)] px-3.5 py-2 text-[11px] font-black text-white"
                      >
                        <Plus className="h-3.5 w-3.5" /> Registrar primera consulta
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {records.map((rec) => {
                        const linkedRx = prescriptionsByRecordId.get(rec.id) || [];
                        return (
                          <article key={rec.id} className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)]/40 p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--mg-separator)] pb-2.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded-md border border-[var(--mg-brand-border)] bg-[var(--mg-brand-bg)] px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-[var(--mg-brand-text)]">
                                  {attentionLabel(rec.attentionType)}
                                </span>
                                <span className="text-xs font-black tabular-nums text-[var(--mg-text-primary)]">
                                  {formatShortDate(rec.visitDate)}
                                </span>
                                {rec.vetName ? (
                                  <span className="text-xs font-medium text-[var(--mg-text-muted)]">· {rec.vetName}</span>
                                ) : null}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold tabular-nums text-[var(--mg-text-secondary)]">
                                {rec.weight != null ? <span className="rounded-md bg-[var(--mg-bg-surface)] px-2 py-0.5 border border-[var(--mg-separator)]">{rec.weight} kg</span> : null}
                                {rec.temperature != null ? <span className="rounded-md bg-[var(--mg-bg-surface)] px-2 py-0.5 border border-[var(--mg-separator)]">{rec.temperature} °C</span> : null}
                                {rec.heartRate != null ? <span className="inline-flex items-center gap-1 rounded-md bg-[var(--mg-bg-surface)] px-2 py-0.5 border border-[var(--mg-separator)]"><Activity className="h-3 w-3" /> {rec.heartRate} lpm</span> : null}
                                {rec.respiratoryRate != null ? <span className="rounded-md bg-[var(--mg-bg-surface)] px-2 py-0.5 border border-[var(--mg-separator)]">{rec.respiratoryRate} rpm</span> : null}
                              </div>
                            </div>

                            <div className="mt-3 grid gap-2.5 text-xs sm:grid-cols-2">
                              {rec.reason ? (
                                <div>
                                  <p className="text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Motivo</p>
                                  <p className="mt-0.5 font-semibold text-[var(--mg-text-primary)]">{rec.reason}</p>
                                </div>
                              ) : null}
                              {rec.diagnosis ? (
                                <div>
                                  <p className="text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Diagnóstico</p>
                                  <p className="mt-0.5 font-semibold text-[var(--mg-text-primary)]">{rec.diagnosis}</p>
                                </div>
                              ) : null}
                              {rec.treatment ? (
                                <div className="sm:col-span-2">
                                  <p className="text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Tratamiento aplicado</p>
                                  <p className="mt-0.5 font-medium text-[var(--mg-text-secondary)]">{rec.treatment}</p>
                                </div>
                              ) : null}
                              {rec.notes ? (
                                <div className="sm:col-span-2">
                                  <p className="text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Observaciones</p>
                                  <p className="mt-0.5 text-[var(--mg-text-secondary)]">{rec.notes}</p>
                                </div>
                              ) : null}
                            </div>

                            {linkedRx.length > 0 ? (
                              <div className="mt-3 border-t border-[var(--mg-separator)] pt-2.5">
                                <p className="mb-1.5 text-[10px] font-black uppercase tracking-wider text-[var(--mg-brand-text)]">
                                  Medicación indicada
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {linkedRx.flatMap((rx) => rx.items).map((item, idx) => (
                                    <span key={idx} className="inline-flex items-center gap-1 rounded-lg border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--mg-text-primary)]">
                                      <Pill className="h-3 w-3 text-[var(--mg-brand-text)]" />
                                      {item.name}
                                      {item.dosage ? <span className="text-[var(--mg-text-muted)]">· {item.dosage}</span> : null}
                                      {item.frequency ? <span className="text-[var(--mg-text-muted)]">· {item.frequency}</span> : null}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            ) : null}
                          </article>
                        );
                      })}
                    </div>
                  )
                ) : activeTab === 'prescriptions' ? (
                  prescriptions.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)]/50 py-14 text-center">
                      <p className="text-xs font-bold text-[var(--mg-text-secondary)]">Sin recetas ni esquemas de antibióticos registrados</p>
                      <button
                        type="button"
                        onClick={() => setPrescriptionModalOpen(true)}
                        className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[var(--mg-brand)] px-3.5 py-2 text-[11px] font-black text-white"
                      >
                        <Plus className="h-3.5 w-3.5" /> Nueva receta
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {prescriptions.map((rx) => {
                        const createdDate = rx.createdAt?.toDate ? rx.createdAt.toDate().toISOString() : rx.created_at;
                        const waText = prescriptionMessage({
                          petName: selectedPet.name,
                          ownerName: selectedOwner?.name || '',
                          items: rx.items,
                          notes: rx.notes,
                          businessName: business?.name || '',
                        });
                        return (
                          <article key={rx.id} className="overflow-hidden rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)]">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)]/60 px-4 py-2.5">
                              <span className="text-xs font-black tabular-nums text-[var(--mg-text-primary)]">
                                Receta · {formatShortDate(createdDate)}
                              </span>
                              <div className="flex items-center gap-1.5">
                                {selectedOwner?.phone ? (
                                  <a
                                    href={ownerWhatsApp(selectedOwner.phone, waText)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-2.5 py-1 text-[10px] font-black text-[var(--mg-success-text)]"
                                  >
                                    <MessageSquare className="h-3 w-3" /> WhatsApp
                                  </a>
                                ) : null}
                                <button
                                  type="button"
                                  onClick={() => printVetPrescription({
                                    businessName: business?.name || 'Clínica Veterinaria',
                                    businessPhone: settings?.phone || '',
                                    businessAddress: settings?.address || '',
                                    pet: selectedPet,
                                    owner: selectedOwner,
                                    prescription: rx,
                                    vetName: defaultVetName,
                                  })}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-2.5 py-1 text-[10px] font-black text-[var(--mg-text-secondary)] hover:text-[var(--mg-text-primary)]"
                                >
                                  <Printer className="h-3 w-3" /> Imprimir
                                </button>
                              </div>
                            </div>
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-xs">
                                <thead>
                                  <tr className="border-b border-[var(--mg-separator)] text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">
                                    <th className="px-4 py-2">Medicamento</th>
                                    <th className="px-3 py-2">Dosis</th>
                                    <th className="px-3 py-2">Frecuencia</th>
                                    <th className="px-3 py-2">Duración</th>
                                    <th className="px-4 py-2">Vía</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--mg-separator)]">
                                  {rx.items.map((item, idx) => (
                                    <tr key={idx}>
                                      <td className="px-4 py-2.5 font-bold text-[var(--mg-text-primary)]">{item.name}</td>
                                      <td className="px-3 py-2.5 text-[var(--mg-text-secondary)]">{item.dosage || '—'}</td>
                                      <td className="px-3 py-2.5 text-[var(--mg-text-secondary)]">{item.frequency || '—'}</td>
                                      <td className="px-3 py-2.5 text-[var(--mg-text-secondary)]">{item.duration || '—'}</td>
                                      <td className="px-4 py-2.5 text-[var(--mg-text-secondary)]">{item.route || '—'}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                            {rx.notes ? (
                              <div className="border-t border-[var(--mg-separator)] px-4 py-2.5 text-xs text-[var(--mg-text-secondary)]">
                                <strong className="font-bold text-[var(--mg-text-primary)]">Indicaciones:</strong> {rx.notes}
                              </div>
                            ) : null}
                          </article>
                        );
                      })}
                    </div>
                  )
                ) : activeTab === 'vaccinations' ? (
                  vaccinations.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)]/50 py-14 text-center">
                      <p className="text-xs font-bold text-[var(--mg-text-secondary)]">Sin vacunas ni desparasitaciones registradas</p>
                      <button
                        type="button"
                        onClick={() => setVaccinationModalOpen(true)}
                        className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[var(--mg-brand)] px-3.5 py-2 text-[11px] font-black text-white"
                      >
                        <Plus className="h-3.5 w-3.5" /> Registrar aplicación
                      </button>
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-2xl border border-[var(--mg-border)]">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">
                            <th className="px-4 py-2.5">Tipo</th>
                            <th className="px-3 py-2.5">Vacuna / Producto</th>
                            <th className="px-3 py-2.5">Dosis / Lote</th>
                            <th className="px-3 py-2.5">Aplicada</th>
                            <th className="px-4 py-2.5 text-right">Próxima dosis</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--mg-separator)]">
                          {vaccinations.map((vac) => (
                            <tr key={vac.id} className="hover:bg-[var(--mg-bg-elevated)]/40">
                              <td className="whitespace-nowrap px-4 py-3">
                                <span className="inline-flex items-center gap-1 rounded-md border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2 py-0.5 text-[10px] font-bold text-[var(--mg-text-secondary)]">
                                  <ShieldCheck className="h-3 w-3 text-[var(--mg-brand-text)]" />
                                  {vaccineCategoryLabel(vac.category)}
                                </span>
                              </td>
                              <td className="px-3 py-3">
                                <p className="font-bold text-[var(--mg-text-primary)]">{vac.vaccineName}</p>
                                {vac.vetName ? <p className="text-[10px] text-[var(--mg-text-muted)]">{vac.vetName}</p> : null}
                              </td>
                              <td className="px-3 py-3 text-[var(--mg-text-secondary)]">
                                {[vac.dose, vac.batchNumber ? `Lote ${vac.batchNumber}` : ''].filter(Boolean).join(' · ') || '—'}
                              </td>
                              <td className="whitespace-nowrap px-3 py-3 font-semibold tabular-nums text-[var(--mg-text-secondary)]">
                                {formatShortDate(vac.dateApplied)}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 text-right">
                                <DueBadge date={vac.nextDue} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)]/40 p-4">
                      <div className="mb-3 flex items-center justify-between">
                        <h3 className="text-xs font-black uppercase tracking-wider text-[var(--mg-text-secondary)]">Datos del paciente</h3>
                        <button type="button" onClick={() => setPetModal({ open: true, pet: selectedPet })} className="text-[11px] font-bold text-[var(--mg-brand-text)] hover:underline">
                          Editar
                        </button>
                      </div>
                      <dl className="space-y-2 text-xs">
                        <div className="flex justify-between gap-2"><dt className="text-[var(--mg-text-muted)]">Especie</dt><dd className="font-bold text-[var(--mg-text-primary)]">{speciesLabel(selectedPet.species)}</dd></div>
                        <div className="flex justify-between gap-2"><dt className="text-[var(--mg-text-muted)]">Raza</dt><dd className="font-bold text-[var(--mg-text-primary)]">{selectedPet.breed || '—'}</dd></div>
                        <div className="flex justify-between gap-2"><dt className="text-[var(--mg-text-muted)]">Sexo</dt><dd className="font-bold text-[var(--mg-text-primary)]">{selectedPet.sex || '—'}</dd></div>
                        <div className="flex justify-between gap-2"><dt className="text-[var(--mg-text-muted)]">Nacimiento</dt><dd className="font-bold tabular-nums text-[var(--mg-text-primary)]">{formatShortDate(selectedPet.birthdate)}</dd></div>
                        <div className="flex justify-between gap-2"><dt className="text-[var(--mg-text-muted)]">Peso actual</dt><dd className="font-bold tabular-nums text-[var(--mg-text-primary)]">{selectedPet.weight != null ? `${selectedPet.weight} kg` : '—'}</dd></div>
                        <div className="flex justify-between gap-2"><dt className="text-[var(--mg-text-muted)]">Color / Señas</dt><dd className="font-bold text-[var(--mg-text-primary)]">{selectedPet.color || '—'}</dd></div>
                        <div className="flex justify-between gap-2"><dt className="text-[var(--mg-text-muted)]">Microchip / ID</dt><dd className="font-mono font-bold text-[var(--mg-text-primary)]">{selectedPet.chipCode || '—'}</dd></div>
                        <div className="flex justify-between gap-2"><dt className="text-[var(--mg-text-muted)]">Esterilizado</dt><dd className="font-bold text-[var(--mg-text-primary)]">{selectedPet.sterilized ? 'Sí' : 'No'}</dd></div>
                      </dl>
                      {selectedPet.notes ? (
                        <div className="mt-3 border-t border-[var(--mg-separator)] pt-2.5 text-xs text-[var(--mg-text-secondary)]">
                          <span className="block text-[10px] font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Antecedentes</span>
                          <p className="mt-1">{selectedPet.notes}</p>
                        </div>
                      ) : null}
                    </div>

                    <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)]/40 p-4">
                      <div className="mb-3 flex items-center justify-between">
                        <h3 className="text-xs font-black uppercase tracking-wider text-[var(--mg-text-secondary)]">Propietario</h3>
                        {selectedOwner ? (
                          <button type="button" onClick={() => setOwnerModal({ open: true, owner: selectedOwner })} className="text-[11px] font-bold text-[var(--mg-brand-text)] hover:underline">
                            Editar
                          </button>
                        ) : null}
                      </div>
                      {selectedOwner ? (
                        <dl className="space-y-2 text-xs">
                          <div className="flex justify-between gap-2"><dt className="text-[var(--mg-text-muted)]">Nombre</dt><dd className="font-bold text-[var(--mg-text-primary)]">{selectedOwner.name}</dd></div>
                          <div className="flex justify-between gap-2"><dt className="text-[var(--mg-text-muted)]">Teléfono</dt><dd className="font-bold tabular-nums text-[var(--mg-text-primary)]">{selectedOwner.phone || '—'}</dd></div>
                          <div className="flex justify-between gap-2"><dt className="text-[var(--mg-text-muted)]">Dirección</dt><dd className="text-right font-bold text-[var(--mg-text-primary)]">{selectedOwner.address || '—'}</dd></div>
                          {selectedOwner.notes ? (
                            <div className="border-t border-[var(--mg-separator)] pt-2 text-[var(--mg-text-secondary)]">{selectedOwner.notes}</div>
                          ) : null}
                        </dl>
                      ) : (
                        <p className="text-xs text-[var(--mg-text-muted)]">Sin propietario asignado.</p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      {/* Modales clínicos */}
      <OwnerFormModal
        open={ownerModal.open}
        onClose={() => setOwnerModal({ open: false, owner: null })}
        businessId={businessId}
        initialOwner={ownerModal.owner}
        onSaved={(savedOwner) => {
          setOwners((prev) => {
            const exists = prev.some((o) => o.id === savedOwner.id);
            const next = exists ? prev.map((o) => (o.id === savedOwner.id ? savedOwner : o)) : [...prev, savedOwner];
            return next.sort((a, b) => a.name.localeCompare(b.name, 'es'));
          });
        }}
      />

      <PetFormModal
        open={petModal.open}
        onClose={() => setPetModal({ open: false, pet: null })}
        businessId={businessId}
        owners={owners}
        initialPet={petModal.pet}
        onSaved={({ pet: savedPet, owner: createdOwner }) => {
          if (createdOwner) {
            setOwners((prev) => [...prev, createdOwner].sort((a, b) => a.name.localeCompare(b.name, 'es')));
          }
          setPets((prev) => {
            const exists = prev.some((p) => p.id === savedPet.id);
            const next = exists ? prev.map((p) => (p.id === savedPet.id ? savedPet : p)) : [...prev, savedPet];
            return next.sort((a, b) => a.name.localeCompare(b.name, 'es'));
          });
          setSelectedPetId(savedPet.id);
        }}
      />

      {selectedPet ? (
        <>
          <ClinicalRecordModal
            open={recordModalOpen}
            onClose={() => setRecordModalOpen(false)}
            businessId={businessId}
            pet={selectedPet}
            defaultVetName={defaultVetName}
            onSaved={(savedRec) => {
              setRecords((prev) => [savedRec, ...prev]);
              if (savedRec.weight != null) {
                setPets((prev) => prev.map((p) => (p.id === selectedPet.id ? { ...p, weight: savedRec.weight } : p)));
              }
            }}
          />

          <PrescriptionModal
            open={prescriptionModalOpen}
            onClose={() => setPrescriptionModalOpen(false)}
            businessId={businessId}
            pet={selectedPet}
            records={records}
            pharmacyProducts={pharmacyProducts}
            onSaved={(savedRx) => {
              setPrescriptions((prev) => [savedRx, ...prev]);
            }}
          />

          <VaccinationModal
            open={vaccinationModalOpen}
            onClose={() => setVaccinationModalOpen(false)}
            businessId={businessId}
            pet={selectedPet}
            defaultVetName={defaultVetName}
            pharmacyProducts={pharmacyProducts}
            onSaved={(savedVac) => {
              setVaccinations((prev) => [savedVac, ...prev]);
            }}
          />
        </>
      ) : null}
    </div>
  );
}
