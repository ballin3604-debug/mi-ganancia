import { useState, useEffect } from 'react';
import { AppIcon } from '../icons';

const EMPTY_CUSTOMER_FORM = {
  first_name: '',
  last_name: '',
  company_name: '',
  client_type: 'minorista',
  phone: '',
  nit: '',
  birthday: '',
  address: '',
  credit_limit: '',
  notes: '',
};

export default function CustomerFormModal({
  open,
  customer = null,
  defaultClientType = 'minorista',
  allowTypeSwitch = false,
  isRestaurantMode = false,
  hasReceivables = false,
  onClose,
  onSave,
}) {
  const [formData, setFormData] = useState(EMPTY_CUSTOMER_FORM);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (customer) {
      const rawName = String(customer.name || '').trim();
      let firstName = customer.first_name || customer.firstName || '';
      let lastName = customer.last_name || customer.lastName || '';
      if (!firstName && !lastName && rawName) {
        const parts = rawName.split(/\s+/);
        firstName = parts.shift() || '';
        lastName = parts.join(' ');
      }
      setFormData({
        first_name: firstName,
        last_name: lastName,
        company_name: customer.company_name || customer.companyName || '',
        client_type: customer.client_type === 'mayorista' ? 'mayorista' : (defaultClientType === 'mayorista' && !customer.client_type ? 'mayorista' : 'minorista'),
        phone: customer.phone || '',
        nit: customer.nit || '',
        birthday: customer.birthday ? String(customer.birthday).slice(0, 10) : '',
        address: customer.address || '',
        credit_limit: customer.credit_limit ?? customer.creditLimit ?? '',
        notes: customer.notes || '',
      });
    } else {
      setFormData({
        ...EMPTY_CUSTOMER_FORM,
        client_type: defaultClientType === 'mayorista' ? 'mayorista' : 'minorista',
      });
    }
  }, [open, customer, defaultClientType]);

  if (!open) return null;

  const isMayorista = !isRestaurantMode && formData.client_type === 'mayorista';
  const showCommercialFields = isMayorista || hasReceivables;

  async function handleSubmit(event) {
    event.preventDefault();
    const firstName = String(formData.first_name || '').trim();
    const lastName = String(formData.last_name || '').trim();
    const companyName = String(formData.company_name || '').trim();
    if ((!firstName && !companyName) || saving) return;

    const fullName = [firstName, lastName].filter(Boolean).join(' ').trim() || companyName;
    const payload = {
      ...formData,
      first_name: firstName,
      last_name: lastName,
      company_name: companyName,
      client_type: isRestaurantMode ? 'minorista' : formData.client_type,
      name: fullName,
    };

    setSaving(true);
    try {
      await onSave(payload);
    } finally {
      setSaving(false);
    }
  }

  const inputCls = 'w-full rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-input)] px-3.5 py-2.5 text-sm font-semibold text-[var(--mg-text-primary)] outline-none transition-all focus:border-[var(--mg-accent)] focus:ring-2 focus:ring-[var(--mg-accent-bg)]';
  const labelCls = 'mb-1 block text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]';

  return (
    <div
      className="fixed inset-0 z-[110] flex items-end justify-center bg-black/55 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={customer ? 'Editar cliente' : 'Nuevo cliente'}
      onClick={() => !saving && onClose?.()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="mg-slide-up flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] shadow-2xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--mg-brand-bg)] text-[var(--mg-brand-text)]">
              <AppIcon name="equipo" size={19} />
            </span>
            <div>
              <h3 className="text-base font-black tracking-tight text-[var(--mg-text-primary)]">
                {customer ? 'Editar cliente' : 'Registrar cliente'}
              </h3>
              <p className="text-[11px] font-medium text-[var(--mg-text-muted)]">
                {isMayorista
                  ? 'Cliente mayorista · recibe proforma por paquetes'
                  : 'Cliente al por menor · recibe ticket / recibo'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Cerrar formulario de cliente"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-sm font-bold text-[var(--mg-text-muted)] transition-all hover:text-[var(--mg-text-primary)] active:scale-95"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 overflow-y-auto p-5">
          {allowTypeSwitch && !isRestaurantMode && (
            <div>
              <span className={labelCls}>Tipo de cliente y comprobante</span>
              <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] p-1">
                {[
                  { id: 'minorista', title: 'Al por menor', sub: 'Recibo / Ticket' },
                  { id: 'mayorista', title: 'Al por mayor', sub: 'Proforma por paquetes' },
                ].map((opt) => {
                  const active = formData.client_type === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFormData((prev) => ({ ...prev, client_type: opt.id }))}
                      className={`rounded-xl px-3 py-2 text-left transition-all ${
                        active
                          ? 'bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] shadow-sm'
                          : 'text-[var(--mg-text-secondary)] hover:bg-[var(--mg-bg-surface)]'
                      }`}
                    >
                      <span className="block text-xs font-extrabold leading-tight">{opt.title}</span>
                      <span className={`block text-[10px] font-medium ${active ? 'opacity-85' : 'text-[var(--mg-text-muted)]'}`}>
                        {opt.sub}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls}>Nombre *</label>
              <input
                type="text"
                required={!formData.company_name}
                value={formData.first_name}
                onChange={(e) => setFormData({ ...formData, first_name: e.target.value })}
                className={inputCls}
                placeholder="Ej. Juan"
              />
            </div>
            <div>
              <label className={labelCls}>Apellido</label>
              <input
                type="text"
                value={formData.last_name}
                onChange={(e) => setFormData({ ...formData, last_name: e.target.value })}
                className={inputCls}
                placeholder="Ej. Pérez"
              />
            </div>
          </div>

          {showCommercialFields && (
            <div>
              <label className={labelCls}>Negocio / Comercio (opcional)</label>
              <input
                type="text"
                value={formData.company_name}
                onChange={(e) => setFormData({ ...formData, company_name: e.target.value })}
                className={inputCls}
                placeholder="Ej. Licorería El Sol / Tienda Doña Rosa"
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls}>Teléfono / WhatsApp</label>
              <input
                type="tel"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className={inputCls}
                placeholder="Ej. 77712345"
              />
            </div>
            <div>
              <label className={labelCls}>{isMayorista ? 'N° de Carnet / NIT' : 'N° de Carnet'}</label>
              <input
                type="text"
                value={formData.nit}
                onChange={(e) => setFormData({ ...formData, nit: e.target.value })}
                className={inputCls}
                placeholder="Ej. 4938201"
              />
            </div>
          </div>

          <div className={showCommercialFields && hasReceivables ? 'grid grid-cols-1 gap-3 sm:grid-cols-2' : ''}>
            <div>
              <label className={labelCls}>Cumpleaños</label>
              <input
                type="date"
                value={formData.birthday}
                onChange={(e) => setFormData({ ...formData, birthday: e.target.value })}
                className={inputCls}
              />
            </div>
            {showCommercialFields && hasReceivables && (
              <div>
                <label className={labelCls}>Límite de crédito (Bs)</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={formData.credit_limit}
                  onChange={(e) => setFormData({ ...formData, credit_limit: e.target.value })}
                  className={inputCls}
                  placeholder="Sin límite"
                />
              </div>
            )}
          </div>

          {showCommercialFields && (
            <div>
              <label className={labelCls}>Dirección / Zona de entrega</label>
              <input
                type="text"
                value={formData.address}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                className={inputCls}
                placeholder="Ej. Av. Banzer 4to anillo, Calle 3"
              />
            </div>
          )}

          <div>
            <label className={labelCls}>Notas (opcional)</label>
            <input
              type="text"
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className={inputCls}
              placeholder={isRestaurantMode ? 'Ej. Cliente frecuente, sin picante…' : 'Ej. Entrega por las mañanas…'}
            />
          </div>

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="flex-1 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] py-3 text-xs font-extrabold text-[var(--mg-text-secondary)] transition-all active:scale-95 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 rounded-xl bg-[var(--mg-accent)] py-3 text-xs font-extrabold text-white shadow-md transition-all hover:bg-[var(--mg-accent-hover)] active:scale-95 disabled:opacity-50"
            >
              {saving ? 'Guardando…' : (customer ? 'Guardar cambios' : 'Registrar cliente')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
