import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getAllRequests, getAllBusinesses,
  approveRequest, rejectRequest,
  suspendBusiness, reactivateBusiness, deleteBusiness,
  resetBusinessOperations,
  getBusinessPlans, setBusinessPlan, findDuplicateBusinessIds,
} from '../services/admin';
import { MASTER_OWNER_PASSWORD } from '../services/terminalSession';
import { signOut } from '../services/auth';
import {
  getMasterProducts, addMasterProduct, deleteMasterProduct,
  importCatalogToBusiness, masterImagePath,
} from '../services/masterProducts';
import { generateUUID } from '../services/localDb';
import { useImageUpload } from '../hooks/useImageUpload';
import { DEFAULT_CATEGORIES } from '../services/categories';
import ProductCatalogCard from '../components/ProductCatalogCard';
import PaymentsTab from '../components/admin/PaymentsTab';
import HealthTab from '../components/admin/HealthTab';
import { clampNumberInput, clampIntegerInput, blockInvalidNumberKeys } from '../utils/numberInput';
import { AppIcon } from '../components/icons';

const EMPTY_CATALOG_FORM = {
  name: '', brand: '', category: 'Otros', unit: 'Unidad',
  suggestedPrice: '', suggestedCost: '', imageData: '',
};

function formatDate(ts) {
  if (!ts?.toDate) return '—';
  return ts.toDate().toLocaleDateString('es-BO', { day: 'numeric', month: 'short', year: 'numeric' });
}

function Badge({ status }) {
  const map = {
    pending:   'bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)]',
    approved:  'bg-[var(--mg-info-bg)] text-[var(--mg-accent-text)]',
    rejected:  'bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]',
    active:    'bg-[var(--mg-info-bg)] text-[var(--mg-accent-text)]',
    suspended: 'bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]',
  };
  const labels = {
    pending: 'Pendiente', approved: 'Aprobado', rejected: 'Rechazado',
    active: 'Activo', suspended: 'Suspendido',
  };
  return (
    <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${map[status] || 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]'}`}>
      {labels[status] || status}
    </span>
  );
}

function ConfirmModal({ message, onConfirm, onCancel, placeholder }) {
  const [note, setNote] = useState('');
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6" role="dialog" aria-modal="true" aria-label="Confirmar acción">
      <div className="w-full max-w-sm space-y-4 rounded-3xl bg-[var(--mg-bg-surface)] p-6 shadow-[var(--mg-shadow-lg)]">
        <p className="text-base font-bold text-[var(--mg-text-primary)]">{message}</p>
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={placeholder || 'Nota (opcional)'}
          className="w-full border-2 border-[var(--mg-border)] rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[var(--mg-accent-border)]"
        />
        <div className="flex gap-3">
          <button onClick={onCancel}
            className="flex-1 bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] font-bold py-3 rounded-2xl text-sm active:scale-95">
            Cancelar
          </button>
          <button onClick={() => onConfirm(note)}
            className="flex-1 bg-[var(--mg-accent)] text-white font-bold py-3 rounded-2xl text-sm active:scale-95">
            Confirmar
          </button>
        </div>
      </div>
    </div>
  );
}

function ProductThumb({ imageData, name }) {
  if (!imageData) {
    return (
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--mg-bg-elevated)]">
        <AppIcon name="paquete" size={20} />
      </div>
    );
  }
  return <img src={imageData} alt={name} className="w-12 h-12 rounded-xl object-cover shrink-0 border border-[var(--mg-border)]" />;
}

function ItemDetailSheet({ product, initial, onSave, onRemove, onClose }) {
  const [stock, setStock] = useState(initial?.stock ?? '');
  const [salePrice, setSalePrice] = useState(initial?.salePrice ?? (product.suggestedPrice ? String(product.suggestedPrice) : ''));
  const [supplierPrice, setSupplierPrice] = useState(() => {
    const initialCost = initial?.supplierPrice ?? (product.suggestedCost || '');
    return initialCost === '' ? '' : String(Math.round(Number(initialCost) || 0));
  });
  const [expiryDate, setExpiryDate] = useState(initial?.expiryDate ?? '');

  function handleSubmit(e) {
    e.preventDefault();
    if (!stock || !salePrice) return;
    onSave({ stock, salePrice, supplierPrice, expiryDate });
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 sm:items-center" role="dialog" aria-modal="true" aria-label={`Editar ${product.name}`} onClick={onClose}>
      <div
        className="bg-[var(--mg-bg-surface)] rounded-t-3xl sm:rounded-3xl w-full max-w-sm shadow-[var(--mg-shadow-lg)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5 space-y-4">
          <div className="w-10 h-1 bg-[var(--mg-border-hover)] rounded-full mx-auto sm:hidden" />
          <div className="flex items-center gap-3">
            <ProductThumb imageData={product.imageData} name={product.name} />
            <div className="min-w-0 flex-1">
              <p className="font-black text-[var(--mg-text-primary)] truncate">{product.name}</p>
              {product.brand && <p className="text-xs text-[var(--mg-text-faint)] truncate">{product.brand}</p>}
            </div>
            <button type="button" onClick={onClose} className="w-8 h-8 bg-[var(--mg-bg-elevated)] rounded-full flex items-center justify-center text-[var(--mg-text-muted)] font-bold text-lg shrink-0">×</button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="text-xs font-bold text-[var(--mg-text-muted)] block mb-1">Stock inicial *</label>
              <input
                type="number" min="0" max="999999" step="1"
                value={stock}
                onChange={(e) => setStock(clampNumberInput(e.target.value, { max: 999999 }))}
                onKeyDown={blockInvalidNumberKeys}
                placeholder="Ej: 20"
                autoFocus
                required
                className="w-full border-2 border-[var(--mg-border)] rounded-xl px-3 py-2.5 text-sm font-bold text-[var(--mg-text-primary)] focus:outline-none focus:border-[var(--mg-accent-border)]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-[var(--mg-text-muted)] block mb-1">Precio venta (Bs) *</label>
                <input
                  type="number" min="0" max="999999" step="0.01"
                  value={salePrice}
                  onChange={(e) => setSalePrice(clampNumberInput(e.target.value, { max: 999999 }))}
                  onKeyDown={blockInvalidNumberKeys}
                  required
                  className="w-full border-2 border-[var(--mg-border)] rounded-xl px-3 py-2.5 text-sm font-bold text-[var(--mg-text-primary)] focus:outline-none focus:border-[var(--mg-accent-border)]"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-[var(--mg-text-muted)] block mb-1">Precio compra (Bs)</label>
                <input
                  type="number" min="0" max="999999" step="1"
                  value={supplierPrice}
                  onChange={(e) => setSupplierPrice(clampIntegerInput(e.target.value, { max: 999999 }))}
                  onKeyDown={(e) => blockInvalidNumberKeys(e, { allowDecimal: false })}
                  className="w-full border-2 border-[var(--mg-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--mg-text-secondary)] focus:outline-none focus:border-[var(--mg-accent-border)]"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-bold text-[var(--mg-text-muted)] block mb-1">Fecha de vencimiento (opcional)</label>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full border-2 border-[var(--mg-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--mg-text-secondary)] focus:outline-none focus:border-[var(--mg-accent-border)]"
              />
            </div>
            <div className="flex gap-2 pt-1">
              {onRemove && (
                <button
                  type="button"
                  onClick={onRemove}
                  className="bg-[var(--mg-danger-bg)] text-[var(--mg-danger)] font-bold py-3 px-4 rounded-2xl text-sm active:scale-95 shrink-0"
                >
                  Quitar
                </button>
              )}
              <button
                type="submit"
                disabled={!stock || !salePrice}
                className="flex-1 bg-[var(--mg-accent)] text-white font-bold py-3 rounded-2xl text-sm active:scale-95 disabled:opacity-50"
              >
                {onRemove ? 'Guardar cambios' : 'Agregar'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

function ImportCatalogModal({ business, masterProducts, onClose, onImported }) {
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('Todas');
  const [selected, setSelected] = useState({}); // { [masterProductId]: { stock, salePrice, supplierPrice, expiryDate } }
  const [editingProduct, setEditingProduct] = useState(null); // master product object currently in the mini-ficha
  const [importing, setImporting] = useState(false);

  const categories = ['Todas', ...Array.from(new Set(masterProducts.map((p) => p.category).filter(Boolean)))];

  const filtered = masterProducts
    .filter((p) =>
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.brand || '').toLowerCase().includes(search.toLowerCase())
    )
    .filter((p) => filterCategory === 'Todas' || p.category === filterCategory);

  const selectedIds = Object.keys(selected);

  function handleSaveItem(data) {
    setSelected((prev) => ({ ...prev, [editingProduct.id]: data }));
    setEditingProduct(null);
  }

  function handleRemoveItem(id) {
    setSelected((prev) => {
      const { [id]: _, ...rest } = prev;
      return rest;
    });
    setEditingProduct(null);
  }

  async function handleImport() {
    if (selectedIds.length === 0) return;
    setImporting(true);
    try {
      const items = selectedIds.map((id) => ({ id, ...selected[id] }));
      await importCatalogToBusiness(business.id, items);
      alert(`${items.length} producto(s) importado(s) a "${business.name}".`);
      onImported();
    } catch (err) {
      console.error(err);
      alert(`No se pudo importar el catálogo.\n\n${err?.message || err}`);
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Importar catálogo" onClick={onClose}>
      <div
        className="bg-[var(--mg-bg-surface)] rounded-3xl w-full max-w-3xl shadow-[var(--mg-shadow-lg)] flex flex-col"
        style={{ maxHeight: '90vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5 border-b border-[var(--mg-separator)] flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-lg font-black text-[var(--mg-text-primary)]">Importar catálogo</h3>
            <p className="text-xs text-[var(--mg-text-faint)]">Destino: {business.name}</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 bg-[var(--mg-bg-elevated)] rounded-full flex items-center justify-center text-[var(--mg-text-muted)] font-bold text-lg">×</button>
        </div>

        <div className="p-4 space-y-3 shrink-0">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar producto o marca..."
            className="w-full border-2 border-[var(--mg-border)] rounded-2xl px-4 py-2.5 focus:outline-none focus:border-[var(--mg-accent-border)] text-sm"
          />
          <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
            {categories.map((cat) => (
              <button key={cat} type="button" onClick={() => setFilterCategory(cat)}
                className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold transition-all ${
                  filterCategory === cat ? 'bg-[var(--mg-accent)] text-white shadow-sm' : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]'
                }`}>
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 pb-4">
          {filtered.length === 0 ? (
            <div className="text-center py-12 text-[var(--mg-text-faint)]">
              <AppIcon name="paquete" size={36} className="mx-auto mb-3" />
              <p className="font-semibold">{masterProducts.length === 0 ? 'El catálogo maestro está vacío' : 'No encontrado'}</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {filtered.map((product) => {
                const isSelected = selected[product.id] !== undefined;
                return (
                  <ProductCatalogCard
                    key={product.id}
                    product={product}
                    priceLabel={`Bs ${Number(product.suggestedPrice || 0).toFixed(2)}`}
                    metaLabel={isSelected ? (
                      <p className="mt-1 text-[11px] font-bold text-[var(--mg-success-text)]">Stock: {selected[product.id].stock}</p>
                    ) : null}
                    selected={isSelected}
                    onSelect={() => setEditingProduct(product)}
                    actionArea={
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setEditingProduct(product); }}
                        className={`w-8 h-8 rounded-full text-white shadow-lg flex items-center justify-center active:scale-90 font-black text-base leading-none ${
                          isSelected ? 'bg-[var(--mg-success)]' : 'bg-[var(--mg-accent)]'
                        }`}
                        title={isSelected ? 'Editar datos' : 'Agregar'}
                      >
                        {isSelected ? <AppIcon name="check" size={16} color="#fff" /> : '+'}
                      </button>
                    }
                  />
                );
              })}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-[var(--mg-separator)] flex items-center gap-3 shrink-0">
          <p className="flex-1 text-sm font-bold text-[var(--mg-text-secondary)]">
            {selectedIds.length} seleccionado(s)
          </p>
          <button
            type="button"
            disabled={selectedIds.length === 0 || importing}
            onClick={handleImport}
            className="bg-[var(--mg-accent)] text-white font-bold py-3 px-6 rounded-2xl text-sm active:scale-95 disabled:opacity-50"
          >
            {importing ? 'Importando...' : `Importar ${selectedIds.length || ''}`}
          </button>
        </div>
      </div>

      {editingProduct && (
        <ItemDetailSheet
          product={editingProduct}
          initial={selected[editingProduct.id]}
          onSave={handleSaveItem}
          onRemove={selected[editingProduct.id] ? () => handleRemoveItem(editingProduct.id) : null}
          onClose={() => setEditingProduct(null)}
        />
      )}
    </div>
  );
}

export default function AdminPanel() {
  const navigate = useNavigate();
  const { uploadProductImage } = useImageUpload();
  const [tab, setTab] = useState('requests');
  const [requests, setRequests] = useState([]);
  const [businesses, setBusinesses] = useState([]);
  const [masterProducts, setMasterProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [confirm, setConfirm] = useState(null); // { type, data }
  const [processing, setProcessing] = useState('');

  const [catalogForm, setCatalogForm] = useState(EMPTY_CATALOG_FORM);
  const [catalogFormId, setCatalogFormId] = useState(() => generateUUID());
  const [savingCatalog, setSavingCatalog] = useState(false);
  const [uploadingCatalogImage, setUploadingCatalogImage] = useState(false);
  const catalogNameRef = useRef(null);
  const [importBusiness, setImportBusiness] = useState(null);

  // ── Negocios: buscador, filtro y eliminación ──
  const [bizSearch, setBizSearch] = useState('');
  const [bizStatusFilter, setBizStatusFilter] = useState('all'); // all | active | suspended
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingBiz, setDeletingBiz] = useState(false);
  const [resetTarget, setResetTarget] = useState(null);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resettingBiz, setResettingBiz] = useState(false);
  const [bizPlans, setBizPlans] = useState({});
  const [planBusy, setPlanBusy] = useState('');

  const fetchAll = useCallback(async () => {
    setLoading(true);
    const [reqs, biz, cat] = await Promise.all([getAllRequests(), getAllBusinesses(), getMasterProducts()]);
    setRequests(reqs);
    setBusinesses(biz);
    setMasterProducts(cat);
    try {
      setBizPlans(await getBusinessPlans());
    } catch { setBizPlans({}); }
    setLoading(false);
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  function setCatalogField(key, value) {
    setCatalogForm((f) => ({ ...f, [key]: value }));
  }

  async function handleCatalogImagePick(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCatalogImage(true);
    try {
      const url = await uploadProductImage(file, masterImagePath(catalogFormId));
      if (url) setCatalogField('imageData', url);
    } catch (err) {
      console.error(err);
      alert('No se pudo subir la imagen. Verifica tu conexión.');
    } finally {
      setUploadingCatalogImage(false);
      e.target.value = '';
    }
  }

  async function handleSaveCatalogProduct(e) {
    e.preventDefault();
    if (!catalogForm.name.trim()) return;
    setSavingCatalog(true);
    try {
      await addMasterProduct({ ...catalogForm, id: catalogFormId });
      const updated = await getMasterProducts();
      setMasterProducts(updated);
      setCatalogForm(EMPTY_CATALOG_FORM);
      setCatalogFormId(generateUUID());
      catalogNameRef.current?.focus();
    } catch (err) {
      console.error(err);
      alert(`No se pudo guardar el producto.\n\n${err?.message || err}`);
    } finally {
      setSavingCatalog(false);
    }
  }

  async function handleDeleteCatalogProduct(product) {
    if (!window.confirm(`¿Eliminar "${product.name}" del catálogo maestro?`)) return;
    try {
      await deleteMasterProduct(product.id);
      setMasterProducts((prev) => prev.filter((p) => p.id !== product.id));
    } catch (err) {
      console.error(err);
      alert('No se pudo eliminar.');
    }
  }

  async function handleApprove(req, note) {
    if (processing) return;
    setProcessing(req.id);
    try {
      await approveRequest(req, note);
      await fetchAll();
      setConfirm(null);
    } catch (err) {
      console.error(err);
      alert(`No se pudo aprobar la solicitud.\n\n${err?.message || err}`);
    } finally {
      setProcessing('');
    }
  }

  async function handleReject(req, note) {
    setProcessing(req.id);
    try {
      await rejectRequest(req.id, req.userId, note);
      await fetchAll();
    } finally { setProcessing(''); setConfirm(null); }
  }

  async function handleSuspend(biz, note) {
    setProcessing(biz.id);
    try {
      await suspendBusiness(biz.id, biz.owner_id || biz.ownerId);
      await fetchAll();
    } finally { setProcessing(''); setConfirm(null); }
  }

  async function handleReactivate(biz) {
    setProcessing(biz.id);
    try {
      await reactivateBusiness(biz.id, biz.owner_id || biz.ownerId);
      await fetchAll();
    } finally { setProcessing(''); }
  }

  async function handleSetPlan(biz, planId) {
    setPlanBusy(biz.id);
    try {
      await setBusinessPlan(biz.id, planId);
      setBizPlans((prev) => ({ ...prev, [biz.id]: planId }));
    } catch (err) {
      alert(err.message || 'No se pudo cambiar el plan.');
    } finally { setPlanBusy(''); }
  }

  function openDelete(biz) {
    setDeleteTarget(biz);
    setDeleteConfirmText('');
  }

  async function handleDeleteConfirmed() {
    if (!deleteTarget) return;
    if (deleteConfirmText.trim() !== (deleteTarget.name || '').trim()) return;
    setDeletingBiz(true);
    try {
      const targetName = deleteTarget.name;
      const res = await deleteBusiness(deleteTarget.id);
      setDeleteTarget(null);
      setDeleteConfirmText('');
      await fetchAll();
      alert(
        `Negocio "${targetName}" eliminado.` +
        (res?.warnings?.length ? `\nAdvertencias: ${res.warnings.join(' · ')}` : '')
      );
    } catch (err) {
      console.error(err);
      alert(`No se pudo eliminar.\n\n${err?.message || err}`);
    } finally {
      setDeletingBiz(false);
    }
  }

  function openReset(biz) {
    setResetTarget(biz);
    setResetConfirmText('');
  }

  async function handleResetConfirmed() {
    if (!resetTarget) return;
    const typed = resetConfirmText.trim();
    if (typed !== (resetTarget.name || '').trim() && typed !== MASTER_OWNER_PASSWORD) return;
    setResettingBiz(true);
    try {
      const targetName = resetTarget.name;
      const res = await resetBusinessOperations(resetTarget.id);
      setResetTarget(null);
      setResetConfirmText('');
      await fetchAll();
      alert(`Negocio "${targetName}" reiniciado sin tocar el inventario. Nuevo código: ${res?.joinCode || '—'}.`);
    } catch (err) {
      console.error(err);
      alert(`No se pudo reiniciar.\n\n${err?.message || err}`);
    } finally {
      setResettingBiz(false);
    }
  }

  const pending  = requests.filter((r) => r.status === 'pending');
  const reviewed = requests.filter((r) => r.status !== 'pending');

  const activeCount = businesses.filter((b) => (b.status || 'active') === 'active').length;
  const suspendedCount = businesses.filter((b) => b.status === 'suspended').length;

  // Negocios repetidos: mismo dueño/correo y mismo nombre. Se conserva el que
  // está en uso por el perfil del dueño (o el más antiguo) y se marcan los
  // demás para que el admin sepa cuáles puede eliminar sin romper la cuenta.
  const duplicateIds = findDuplicateBusinessIds(businesses);

  const filteredBusinesses = businesses
    .filter((b) => bizStatusFilter === 'all' || (b.status || 'active') === bizStatusFilter)
    .filter((b) => {
      const q = bizSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        (b.name || '').toLowerCase().includes(q) ||
        (b.ownerEmail || '').toLowerCase().includes(q) ||
        (b.ownerName || '').toLowerCase().includes(q) ||
        (b.id || '').toLowerCase().includes(q) ||
        String(b.owner_id || b.ownerId || '').toLowerCase().includes(q)
      );
    });
  return (
    <div className="min-h-screen bg-[var(--mg-bg-elevated)]">
      {/* Header */}
      <div className="bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] px-4 py-4 sticky top-0 z-30">
        <div className="max-w-2xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-xl font-black">Panel Admin</h1>
            <p className="text-[var(--mg-brand-contrast)] opacity-80 text-xs">Mi Ganancia — Control SaaS</p>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={() => navigate('/')}
              className="text-[var(--mg-brand-contrast)] opacity-80 text-sm font-semibold">
              ← Mi app
            </button>
            <button onClick={signOut} className="text-[var(--mg-brand-contrast)] opacity-80 text-sm font-semibold">
              Salir
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto p-4 space-y-4">

        {/* Stats rápidas */}
        <div className="grid grid-cols-3 gap-3">
          <div className="border-2 border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] rounded-2xl p-3 text-center">
            <p className="text-2xl font-black text-[var(--mg-gold-text)]">{pending.length}</p>
            <p className="text-xs font-semibold text-[var(--mg-gold-text)]">Pendientes</p>
          </div>
          <div className="border-2 border-[var(--mg-accent-hover)] bg-[var(--mg-accent)] rounded-2xl p-3 text-center shadow-sm">
            <p className="text-2xl font-black text-white">
              {activeCount}
            </p>
            <p className="text-xs font-semibold text-white/80">Activos{suspendedCount > 0 ? ` · ${suspendedCount} susp.` : ''}</p>
          </div>
          <div className="bg-[var(--mg-bg-surface)] border-2 border-[var(--mg-border)] rounded-2xl p-3 text-center">
            <p className="text-2xl font-black text-[var(--mg-text-primary)]">{businesses.length}</p>
            <p className="text-xs text-[var(--mg-text-muted)] font-semibold">Total negocios</p>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex bg-[var(--mg-bg-section)] rounded-2xl p-1 gap-1 overflow-x-auto">
          {[
            { key: 'requests', label: `Solicitudes (${pending.length})` },
            { key: 'businesses', label: `Negocios (${businesses.length})` },
            { key: 'health', label: 'Vigía' },
            { key: 'payments', label: 'Pagos' },
            { key: 'catalog', label: `Catálogo (${masterProducts.length})` },
            { key: 'history', label: 'Historial' },
          ].map(({ key, label }) => (
            <button key={key} onClick={() => setTab(key)}
              className={`flex-1 py-2.5 px-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap border-2 ${
                tab === key
                  ? 'bg-[var(--mg-bg-surface)] text-[var(--mg-text-primary)] shadow-sm border-[var(--mg-text-primary)]'
                  : 'text-[var(--mg-text-muted)] border-transparent'
              }`}>
              {label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <div className="w-8 h-8 border-4 border-[var(--mg-accent)] border-t-transparent rounded-full animate-spin" />
          </div>
        ) : (
          <>
            {/* ── SOLICITUDES PENDIENTES ── */}
            {tab === 'requests' && (
              <div className="space-y-3">
                {pending.length === 0 ? (
                  <div className="text-center py-12 text-[var(--mg-text-faint)]">
                    <AppIcon name="ok" size={36} className="mx-auto mb-3" />
                    <p className="font-semibold">Sin solicitudes pendientes</p>
                  </div>
                ) : pending.map((req) => (
                  <div key={req.id} className="bg-[var(--mg-bg-surface)] rounded-2xl p-4 border-2 border-[var(--mg-gold-border)] shadow-sm">
                    <div className="flex items-start gap-3 mb-3">
                      <img src={req.photoURL || ''} alt=""
                        onError={(e) => { e.target.style.display='none'; }}
                        className="w-11 h-11 rounded-xl object-cover border border-[var(--mg-border)] shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-[var(--mg-text-primary)] truncate">{req.displayName}</p>
                        <p className="text-[var(--mg-text-faint)] text-xs truncate">{req.email}</p>
                        <p className="text-xs text-[var(--mg-text-faint)] mt-0.5">{formatDate(req.createdAt)}</p>
                      </div>
                      <Badge status={req.status} />
                    </div>

                    <div className="mb-3 rounded-xl border border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] px-3 py-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--mg-accent-text)]">Negocio solicitado</p>
                      <p className="text-base font-bold text-[var(--mg-accent-text)]">{req.businessName}</p>
                    </div>

                    <div className="flex gap-2">
                      <button
                        disabled={processing === req.id}
                        onClick={() => setConfirm({ type: 'reject', data: req })}
                        className="flex-1 bg-[var(--mg-danger-bg)] border-2 border-[var(--mg-danger)] text-[var(--mg-danger)] font-bold py-2.5 rounded-xl text-sm active:scale-95 disabled:opacity-50"
                      >
                        Rechazar
                      </button>
                      <button
                        disabled={processing === req.id}
                        onClick={() => setConfirm({ type: 'approve', data: req })}
                        className="flex-2 bg-[var(--mg-accent)] text-white font-bold py-2.5 px-5 rounded-xl text-sm active:scale-95 disabled:opacity-50 flex-[2]"
                      >
                        {processing === req.id ? '...' : 'Aprobar acceso'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* ── NEGOCIOS ── */}
            {tab === 'businesses' && (
              <div className="space-y-3">
                {/* Buscador + filtro */}
                <div className="bg-[var(--mg-bg-surface)] rounded-2xl p-3 border border-[var(--mg-border)] space-y-2">
                  <input
                    type="text"
                    value={bizSearch}
                    onChange={(e) => setBizSearch(e.target.value)}
                    placeholder="Buscar por nombre, correo o ID..."
                    className="w-full border-2 border-[var(--mg-border)] rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-[var(--mg-accent-border)]"
                  />
                  <div className="flex gap-2">
                    {[
                      { key: 'all', label: `Todos (${businesses.length})` },
                      { key: 'active', label: `Activos (${activeCount})` },
                      { key: 'suspended', label: `Suspendidos (${suspendedCount})` },
                    ].map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setBizStatusFilter(f.key)}
                        className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                          bizStatusFilter === f.key
                            ? 'bg-[var(--mg-text-primary)] text-white'
                            : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {duplicateIds.size > 0 && (
                  <div
                    className="rounded-2xl border-2 p-3"
                    style={{
                      background: 'var(--mg-warning-bg)',
                      borderColor: 'var(--mg-warning-border)',
                      color: 'var(--mg-warning-text)',
                    }}
                  >
                    <p className="text-sm font-black">
                      {duplicateIds.size === 1 ? 'Hay 1 negocio duplicado' : `Hay ${duplicateIds.size} negocios duplicados`}
                    </p>
                    <p className="text-xs mt-1">
                      Son registros reales con el mismo dueño y nombre. Conservá el marcado “En uso” y eliminá los marcados “Duplicado” con el botón rojo.
                    </p>
                  </div>
                )}

                {businesses.length === 0 ? (
                  <div className="text-center py-12 text-[var(--mg-text-faint)]">
                    <AppIcon name="sucursales" size={36} className="mx-auto mb-3" />
                    <p className="font-semibold">Sin negocios aún</p>
                  </div>
                ) : filteredBusinesses.length === 0 ? (
                  <div className="text-center py-12 text-[var(--mg-text-faint)]">
                    <AppIcon name="search" size={36} className="mx-auto mb-3" />
                    <p className="font-semibold">Sin resultados</p>
                    <p className="text-xs mt-1">Prueba con otro nombre o limpia el filtro.</p>
                  </div>
                ) : filteredBusinesses.map((biz) => (
                  <div key={biz.id}
                    className={`bg-[var(--mg-bg-surface)] rounded-2xl p-4 border-2 shadow-sm ${
                      biz.status === 'suspended' ? 'border-[var(--mg-danger)]' : 'border-[var(--mg-border)]'
                    }`}>
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-[var(--mg-text-primary)] text-base truncate">{biz.name}</p>
                        <p className="text-[13px] text-[var(--mg-text-secondary)] truncate mt-0.5">
                          {biz.ownerEmail || 'Sin correo'}
                          {biz.ownerName ? ` · ${biz.ownerName}` : ''}
                        </p>
                        <p className="text-[var(--mg-text-faint)] text-xs mt-0.5 font-mono">ID: {biz.id.slice(0, 13)}...</p>
                        <p className="text-[var(--mg-text-faint)] text-xs">Creado: {formatDate(biz.createdAt)}</p>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        {biz.isOwnerBusiness && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide"
                            style={{ background: 'var(--mg-success-bg)', color: 'var(--mg-success-text)' }}>
                            En uso
                          </span>
                        )}
                        {duplicateIds.has(biz.id) && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide"
                            style={{ background: 'var(--mg-warning-bg)', color: 'var(--mg-warning-text)' }}>
                            Duplicado
                          </span>
                        )}
                        <Badge status={biz.status || 'active'} />
                      </div>
                    </div>

                    {/* Plan del negocio: 2 botones */}
                    <div className="flex items-center gap-2 mb-3">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">Plan:</span>
                      {[
                        { id: 'pro', label: 'Pro' },
                        { id: 'premium', label: 'Premium' },
                      ].map((p) => {
                        const active = (bizPlans[biz.id] || 'pro') === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            disabled={planBusy === biz.id}
                            onClick={() => handleSetPlan(biz, p.id)}
                            className={`flex-1 py-1.5 rounded-lg text-[11px] font-black transition-all disabled:opacity-50 ${
                              active
                                ? 'bg-[var(--mg-accent)] text-white shadow-sm'
                                : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)] border border-[var(--mg-border)]'
                            }`}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>

                    {biz.status === 'suspended' ? (
                      <button
                        disabled={processing === biz.id}
                        onClick={() => handleReactivate(biz)}
                        className="w-full bg-[var(--mg-accent)] text-white font-bold py-2.5 rounded-xl text-sm active:scale-95 disabled:opacity-50"
                      >
                        {processing === biz.id ? '...' : 'Reactivar negocio'}
                      </button>
                    ) : (
                      <button
                        disabled={processing === biz.id}
                        onClick={() => setConfirm({ type: 'suspend', data: biz })}
                        className="w-full bg-[var(--mg-danger-bg)] border-2 border-[var(--mg-danger)] text-[var(--mg-danger)] font-bold py-2.5 rounded-xl text-sm active:scale-95 disabled:opacity-50"
                      >
                        {processing === biz.id ? '...' : 'Suspender acceso'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setImportBusiness(biz)}
                      className="w-full mt-2 bg-[var(--mg-info-bg)] border-2 border-[var(--mg-accent-border)] text-[var(--mg-accent-text)] font-bold py-2.5 rounded-xl text-sm active:scale-95"
                    >
                      Importar catálogo
                    </button>
                    <button
                      type="button"
                      onClick={() => openReset(biz)}
                      className="w-full mt-2 bg-[var(--mg-gold-bg)] border-2 border-[var(--mg-gold-border)] text-[var(--mg-gold-text)] font-bold py-2.5 rounded-xl text-sm active:scale-95"
                    >
                      Reiniciar todo (menos inventario)
                    </button>
                    <button
                      type="button"
                      onClick={() => openDelete(biz)}
                      className="w-full mt-2 text-[var(--mg-danger)] font-semibold py-2 rounded-xl text-xs active:scale-95 hover:bg-[var(--mg-danger-bg)] transition-all"
                    >
                      <AppIcon name="eliminar" size={14} /> Eliminar negocio permanentemente
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* ── CATÁLOGO MAESTRO ── */}
            {tab === 'catalog' && (
              <div className="space-y-4">
                <form onSubmit={handleSaveCatalogProduct} className="bg-[var(--mg-bg-surface)] rounded-2xl p-4 border-2 border-[var(--mg-border)] space-y-3">
                  <div className="flex items-center gap-3">
                    {catalogForm.imageData ? (
                      <img src={catalogForm.imageData} alt="Preview"
                        className="w-16 h-16 rounded-xl object-cover border-2 border-[var(--mg-accent-border)] shrink-0" />
                    ) : (
                      <div className="w-16 h-16 rounded-xl bg-[var(--mg-bg-elevated)] flex items-center justify-center shrink-0 border-2 border-dashed border-[var(--mg-border-hover)]">
                        <AppIcon name="camara" size={24} />
                      </div>
                    )}
                    <label className="relative flex-1 bg-[var(--mg-info-bg)] border-2 border-[var(--mg-accent-border)] text-[var(--mg-accent-text)] font-bold py-2.5 rounded-xl text-sm text-center active:scale-95 cursor-pointer select-none overflow-hidden">
                      {uploadingCatalogImage ? 'Subiendo...' : (catalogForm.imageData ? 'Cambiar foto' : 'Subir foto')}
                      <input type="file" accept="image/*" onChange={handleCatalogImagePick} disabled={uploadingCatalogImage}
                        className="absolute inset-0 opacity-0 cursor-pointer w-full h-full" />
                    </label>
                  </div>

                  <input ref={catalogNameRef} type="text" value={catalogForm.name}
                    onChange={(e) => setCatalogField('name', e.target.value)}
                    placeholder="Nombre del producto *" required autoFocus maxLength={80}
                    className="w-full border-2 border-[var(--mg-border)] rounded-xl px-4 py-2.5 focus:outline-none focus:border-[var(--mg-accent-border)] text-sm" />

                  <input type="text" value={catalogForm.brand}
                    onChange={(e) => setCatalogField('brand', e.target.value)}
                    placeholder="Marca" maxLength={60}
                    className="w-full border-2 border-[var(--mg-border)] rounded-xl px-4 py-2.5 focus:outline-none focus:border-[var(--mg-accent-border)] text-sm" />

                  <div className="grid grid-cols-2 gap-2">
                    <select value={catalogForm.category} onChange={(e) => setCatalogField('category', e.target.value)}
                      className="w-full border-2 border-[var(--mg-border)] rounded-xl px-3 py-2.5 focus:outline-none focus:border-[var(--mg-accent-border)] text-sm bg-[var(--mg-bg-surface)]">
                      {DEFAULT_CATEGORIES.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
                    </select>
                    <select value={catalogForm.unit} onChange={(e) => setCatalogField('unit', e.target.value)}
                      className="w-full border-2 border-[var(--mg-border)] rounded-xl px-3 py-2.5 focus:outline-none focus:border-[var(--mg-accent-border)] text-sm bg-[var(--mg-bg-surface)]">
                      <option value="Unidad">Unidad</option>
                      <option value="Caja">Caja</option>
                      <option value="Paquete">Paquete</option>
                      <option value="Litros">Litros</option>
                      <option value="Mililitros">Mililitros</option>
                      <option value="Gramos">Gramos</option>
                      <option value="Kilogramos">Kilogramos</option>
                      <option value="Otros">Otros</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <input type="number" min="0" max="999999" step="0.01" value={catalogForm.suggestedPrice}
                      onChange={(e) => setCatalogField('suggestedPrice', clampNumberInput(e.target.value, { max: 999999 }))}
                      onKeyDown={blockInvalidNumberKeys}
                      placeholder="Precio sugerido (Bs)"
                      className="w-full border-2 border-[var(--mg-border)] rounded-xl px-3 py-2.5 focus:outline-none focus:border-[var(--mg-accent-border)] text-sm font-bold text-[var(--mg-text-primary)]" />
                    <input type="number" min="0" max="999999" step="0.01" value={catalogForm.suggestedCost}
                      onChange={(e) => setCatalogField('suggestedCost', clampNumberInput(e.target.value, { max: 999999 }))}
                      onKeyDown={blockInvalidNumberKeys}
                      placeholder="Costo sugerido (Bs)"
                      className="w-full border-2 border-[var(--mg-border)] rounded-xl px-3 py-2.5 focus:outline-none focus:border-[var(--mg-accent-border)] text-sm" />
                  </div>

                  <button type="submit" disabled={savingCatalog || uploadingCatalogImage}
                    className="w-full bg-[var(--mg-accent)] text-white font-bold py-3 rounded-2xl text-sm active:scale-95 disabled:opacity-50">
                    {savingCatalog ? 'Guardando...' : '+ Agregar al catálogo'}
                  </button>
                </form>

                <div className="space-y-2">
                  {masterProducts.length === 0 ? (
                    <div className="text-center py-8 text-[var(--mg-text-faint)]">
                      <AppIcon name="carpeta" size={36} className="mx-auto mb-3" />
                      <p className="font-semibold">Catálogo maestro vacío</p>
                    </div>
                  ) : masterProducts.map((product) => (
                    <div key={product.id} className="bg-[var(--mg-bg-surface)] rounded-2xl p-3 border border-[var(--mg-border)] flex items-center gap-3">
                      {product.imageData ? (
                        <img src={product.imageData} alt={product.name}
                          className="w-11 h-11 rounded-xl object-cover shrink-0 border border-[var(--mg-border)]" />
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-[var(--mg-bg-elevated)] flex items-center justify-center shrink-0"><AppIcon name="paquete" size={20} /></div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-[var(--mg-text-primary)] text-sm truncate">{product.name}</p>
                        <p className="text-xs text-[var(--mg-text-faint)] truncate">{product.brand || '—'} · {product.category}</p>
                      </div>
                      <p className="text-sm font-black text-[var(--mg-accent-text)] shrink-0">Bs {Number(product.suggestedPrice || 0).toFixed(2)}</p>
                      <button onClick={() => handleDeleteCatalogProduct(product)}
                        className="w-8 h-8 flex items-center justify-center rounded-xl text-[var(--mg-text-muted)] hover:bg-[var(--mg-danger-bg)] hover:text-[var(--mg-danger)] active:scale-95 transition-all shrink-0">
                        <AppIcon name="eliminar" size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── VIGÍA ── */}
            {tab === 'health' && <HealthTab />}

            {/* ── PAGOS ── */}
            {tab === 'payments' && <PaymentsTab />}

            {/* ── HISTORIAL ── */}
            {tab === 'history' && (
              <div className="space-y-2">
                {reviewed.length === 0 ? (
                  <div className="text-center py-12 text-[var(--mg-text-faint)]">
                    <AppIcon name="historial" size={36} className="mx-auto mb-3" />
                    <p className="font-semibold">Sin historial aún</p>
                  </div>
                ) : reviewed.map((req) => (
                  <div key={req.id} className="bg-[var(--mg-bg-surface)] rounded-2xl p-4 border border-[var(--mg-border)] flex items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-[var(--mg-text-primary)] text-sm truncate">{req.businessName}</p>
                      <p className="text-[var(--mg-text-faint)] text-xs truncate">{req.email}</p>
                      {req.adminNote && (
                        <p className="text-[var(--mg-text-faint)] text-xs italic mt-0.5">"{req.adminNote}"</p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <Badge status={req.status} />
                      <p className="mt-1 text-xs text-[var(--mg-text-faint)]">{formatDate(req.reviewedAt)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* Refresh */}
        <button onClick={fetchAll}
          className="w-full bg-[var(--mg-bg-elevated)] text-[var(--mg-text-muted)] font-semibold py-3 rounded-2xl text-sm active:scale-95">
          Actualizar
        </button>
      </div>

      {/* Confirm Modal */}
      {confirm?.type === 'approve' && (
        <ConfirmModal
          message={`¿Aprobar acceso a "${confirm.data.businessName}"?`}
          placeholder="Nota de bienvenida (opcional)"
          onConfirm={(note) => handleApprove(confirm.data, note)}
          onCancel={() => setConfirm(null)}
        />
      )}
      {confirm?.type === 'reject' && (
        <ConfirmModal
          message={`¿Rechazar solicitud de "${confirm.data.businessName}"?`}
          placeholder="Motivo del rechazo (opcional)"
          onConfirm={(note) => handleReject(confirm.data, note)}
          onCancel={() => setConfirm(null)}
        />
      )}
      {confirm?.type === 'suspend' && (
        <ConfirmModal
          message={`¿Suspender acceso a "${confirm.data.name}"? Se bloqueará al dueño y sus cajeros.`}
          placeholder="Motivo de suspensión (opcional)"
          onConfirm={(note) => handleSuspend(confirm.data, note)}
          onCancel={() => setConfirm(null)}
        />
      )}

      {/* Eliminar negocio — confirmación escribiendo el nombre */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6" role="dialog" aria-modal="true" aria-label="Eliminar negocio">
          <div className="w-full max-w-sm space-y-4 rounded-3xl bg-[var(--mg-bg-surface)] p-6 shadow-[var(--mg-shadow-lg)]">
            <div className="w-12 h-12 rounded-2xl bg-[var(--mg-danger-bg)] text-[var(--mg-danger)] flex items-center justify-center">
              <AppIcon name="eliminar" size={24} />
            </div>
            <div>
              <p className="font-black text-[var(--mg-text-primary)] text-base">
                ¿Eliminar "{deleteTarget.name}"?
              </p>
              <p className="text-[13px] text-[var(--mg-text-secondary)] mt-1.5 leading-relaxed">
                Se borrarán ventas, productos, gastos, compras y usuarios.
              </p>
            </div>
            <div>
              <label className="text-xs font-bold text-[var(--mg-text-secondary)] block mb-1.5">
                Escribe <span className="font-mono bg-[var(--mg-bg-elevated)] px-1.5 py-0.5 rounded">"{deleteTarget.name}"</span> para confirmar
              </label>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder={deleteTarget.name}
                autoFocus
                className="w-full border-2 border-[var(--mg-danger)] rounded-xl px-3.5 py-2.5 text-sm focus:outline-none"
              />
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => { setDeleteTarget(null); setDeleteConfirmText(''); }}
                disabled={deletingBiz}
                className="flex-1 bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] font-bold py-3 rounded-2xl text-sm active:scale-95 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                onClick={handleDeleteConfirmed}
                disabled={deletingBiz || deleteConfirmText.trim() !== (deleteTarget.name || '').trim()}
                className="flex-1 bg-[var(--mg-danger)] text-white font-bold py-3 rounded-2xl text-sm active:scale-95 disabled:opacity-40"
              >
                {deletingBiz ? 'Eliminando...' : 'Sí, eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6" role="dialog" aria-modal="true" aria-label="Reiniciar negocio sin borrar inventario">
          <div className="w-full max-w-sm space-y-4 rounded-3xl bg-[var(--mg-bg-surface)] p-6 shadow-[var(--mg-shadow-lg)]">
            <div className="w-12 h-12 rounded-2xl bg-[var(--mg-gold-bg)] text-[var(--mg-gold-text)] flex items-center justify-center">
              <AppIcon name="eliminar" size={24} />
            </div>
            <div>
              <p className="font-black text-[var(--mg-text-primary)] text-base">
                ¿Reiniciar "{resetTarget.name}"?
              </p>
              <p className="text-[13px] text-[var(--mg-text-secondary)] mt-1.5 leading-relaxed">
                Se borrarán compras, ventas, pedidos, egresos, deudas, clientes, traslados, arqueos, cajas y cajeros (se genera código nuevo). Productos, stock y dueño quedan intactos.
              </p>
            </div>
            <div>
              <label className="text-xs font-bold text-[var(--mg-text-secondary)] block mb-1.5">
                Escribe <span className="font-mono bg-[var(--mg-bg-elevated)] px-1.5 py-0.5 rounded">"{resetTarget.name}"</span> o tu clave maestra para confirmar
              </label>
              <input
                type="text"
                value={resetConfirmText}
                onChange={(e) => setResetConfirmText(e.target.value)}
                placeholder={resetTarget.name}
                autoFocus
                className="w-full border-2 border-[var(--mg-gold-border)] rounded-xl px-3.5 py-2.5 text-sm focus:outline-none"
              />
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => { setResetTarget(null); setResetConfirmText(''); }}
                disabled={resettingBiz}
                className="flex-1 bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] font-bold py-3 rounded-2xl text-sm active:scale-95 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                onClick={handleResetConfirmed}
                disabled={resettingBiz || (resetConfirmText.trim() !== (resetTarget.name || '').trim() && resetConfirmText.trim() !== MASTER_OWNER_PASSWORD)}
                className="flex-1 bg-[var(--mg-gold)] text-white font-bold py-3 rounded-2xl text-sm active:scale-95 disabled:opacity-40"
              >
                {resettingBiz ? 'Reiniciando...' : 'Sí, reiniciar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {importBusiness && (
        <ImportCatalogModal
          business={importBusiness}
          masterProducts={masterProducts}
          onClose={() => setImportBusiness(null)}
          onImported={() => setImportBusiness(null)}
        />
      )}
    </div>
  );
}
