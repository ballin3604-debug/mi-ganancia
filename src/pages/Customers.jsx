import { useState, useEffect, useMemo } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useBusiness } from '../context/BusinessContext';
import { getCustomers, addCustomer, updateCustomer, deleteCustomer } from '../services/customers';
import { getDebts } from '../services/debts';
import { getSales } from '../services/sales';
import { formatBs } from '../utils/currency';
import SwipeableCard from '../components/SwipeableCard';
import LoadingSpinner from '../components/LoadingSpinner';
import { AppIcon } from '../components/icons';

const EMPTY_FORM = {
    first_name: '',
    last_name: '',
    nit: '',
    phone: '',
    address: '',
    birthday: '',
    notes: '',
    credit_limit: '',
};

function normalizeName(value) {
    return String(value || '').trim().toLowerCase();
}

export default function Customers() {
    const { businessId } = useAuth();
    const { sectorConfig } = useBusiness();
    const hasCustomers = !!sectorConfig?.features?.customers;
    const hasReceivables = !!sectorConfig?.features?.receivables;

    const [customers, setCustomers] = useState([]);
    const [debts, setDebts] = useState([]);
    const [sales, setSales] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingCustomer, setEditingCustomer] = useState(null);
    const [detailCustomer, setDetailCustomer] = useState(null);
    const [rankingPeriod, setRankingPeriod] = useState('month');
    const [formData, setFormData] = useState(EMPTY_FORM);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (businessId) loadData();
    }, [businessId]);

    async function loadData() {
        setLoading(true);
        try {
            const [customerList, debtList, salesList] = await Promise.all([
                getCustomers(businessId),
                hasReceivables ? getDebts(businessId) : Promise.resolve([]),
                getSales(businessId).catch(() => []),
            ]);
            setCustomers(customerList);
            setDebts(debtList);
            setSales(Array.isArray(salesList) ? salesList : []);
        } catch (error) {
            console.error('Error al cargar clientes:', error);
        } finally {
            setLoading(false);
        }
    }

    // Saldo pendiente por cliente (fiados activos). Se compara por nombre
    // porque la tabla de deudas guarda el nombre y no el id del cliente.
    const pendingByName = useMemo(() => {
        const map = new Map();
        debts
            .filter((d) => d.status === 'pending')
            .forEach((d) => {
                const key = normalizeName(d.clientName);
                if (!key) return;
                map.set(key, (map.get(key) || 0) + (Number(d.amount) || 0));
            });
        return map;
    }, [debts]);

    const totalPending = useMemo(
        () => Array.from(pendingByName.values()).reduce((sum, value) => sum + value, 0),
        [pendingByName]
    );

    const ordersByCustomerName = useMemo(() => {
        const map = new Map();
        sales.forEach((sale) => {
            const rawName = String(sale.clientName || sale.client_name || '').trim();
            if (!rawName || rawName === 'S/N') return;
            const key = normalizeName(rawName);
            if (!key) return;
            const list = map.get(key) || [];
            list.push(sale);
            map.set(key, list);
        });
        for (const list of map.values()) {
            list.sort((a, b) => new Date(b.created_at || b.createdAt || 0) - new Date(a.created_at || a.createdAt || 0));
        }
        return map;
    }, [sales]);

    function getCustomerOrders(customer) {
        const keys = [
            normalizeName(customer.name),
            normalizeName([customer.first_name, customer.last_name].filter(Boolean).join(' ')),
        ].filter(Boolean);
        for (const key of keys) {
            const list = ordersByCustomerName.get(key);
            if (list?.length) return list;
        }
        return [];
    }

    const customerRanking = useMemo(() => {
        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const startOfWeek = new Date(startOfToday);
        const day = startOfWeek.getDay();
        const diffToMonday = (day + 6) % 7;
        startOfWeek.setDate(startOfWeek.getDate() - diffToMonday);
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

        const inPeriod = (sale) => {
            if (sale.status === 'cancelled') return false;
            const d = new Date(sale.created_at || sale.createdAt || 0);
            if (Number.isNaN(d.getTime())) return false;
            if (rankingPeriod === 'day') return d >= startOfToday;
            if (rankingPeriod === 'week') return d >= startOfWeek;
            if (rankingPeriod === 'month') return d >= startOfMonth;
            return true;
        };

        return customers
            .map((c) => {
                const orders = getCustomerOrders(c).filter(inPeriod);
                const total = orders.reduce((sum, s) => sum + (Number(s.total) || 0), 0);
                return { customer: c, ordersCount: orders.length, total };
            })
            .filter((r) => r.ordersCount > 0)
            .sort((a, b) => b.ordersCount - a.ordersCount || b.total - a.total || (a.customer.name || '').localeCompare(b.customer.name || ''));
    }, [customers, ordersByCustomerName, rankingPeriod]);

    const filteredCustomers = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return customers;
        return customers.filter((c) => (
            (c.name || '').toLowerCase().includes(q)
            || (c.first_name || '').toLowerCase().includes(q)
            || (c.last_name || '').toLowerCase().includes(q)
            || (c.nit || '').toLowerCase().includes(q)
            || (c.phone || '').toLowerCase().includes(q)
            || (c.address || '').toLowerCase().includes(q)
        ));
    }, [customers, search]);

    function openModal(customer = null) {
        if (customer) {
            const rawName = String(customer.name || '').trim();
            const firstName = customer.first_name || customer.firstName || '';
            const lastName = customer.last_name || customer.lastName || '';
            let resolvedFirst = firstName;
            let resolvedLast = lastName;
            if (!resolvedFirst && !resolvedLast && rawName) {
                const parts = rawName.split(/\s+/);
                resolvedFirst = parts.shift() || '';
                resolvedLast = parts.join(' ');
            }
            setEditingCustomer(customer);
            setFormData({
                first_name: resolvedFirst,
                last_name: resolvedLast,
                nit: customer.nit || '',
                phone: customer.phone || '',
                address: customer.address || '',
                birthday: customer.birthday || '',
                notes: customer.notes || '',
                credit_limit: customer.credit_limit ?? customer.creditLimit ?? '',
            });
        } else {
            setEditingCustomer(null);
            setFormData(EMPTY_FORM);
        }
        setIsModalOpen(true);
    }

    async function handleSubmit(e) {
        e.preventDefault();
        const firstName = String(formData.first_name || '').trim();
        const lastName = String(formData.last_name || '').trim();
        if (!firstName || saving) return;

        const payload = {
            ...formData,
            first_name: firstName,
            last_name: lastName,
            name: [firstName, lastName].filter(Boolean).join(' ').trim(),
        };

        setSaving(true);
        try {
            if (editingCustomer) {
                await updateCustomer(editingCustomer.id, payload);
            } else {
                await addCustomer(businessId, payload);
            }
            setIsModalOpen(false);
            await loadData();
        } catch (error) {
            console.error('Error al guardar cliente:', error);
            alert(`Error al guardar: ${error.message}`);
        } finally {
            setSaving(false);
        }
    }

    async function handleDelete(id) {
        if (!confirm('¿Seguro que deseas eliminar este cliente?')) return;
        try {
            await deleteCustomer(id);
            await loadData();
        } catch (error) {
            console.error('Error al eliminar cliente:', error);
        }
    }

    if (!hasCustomers) return <Navigate to="/" replace />;
    if (loading) return <LoadingSpinner />;

    return (
        <div className="mx-auto w-full max-w-3xl space-y-3.5 p-3.5 pb-24 mg-fade-in sm:p-5 lg:p-6">
            <div className="flex items-center justify-between gap-3">
                <div>
                    <h2 className="text-xl font-black tracking-tight text-[var(--mg-text-primary)] sm:text-2xl">
                        Directorio de clientes
                    </h2>
                    <p className="mt-0.5 text-xs font-semibold text-[var(--mg-text-muted)]">
                        Registra y consulta los datos de tus clientes
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => openModal()}
                    className="flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-2xl bg-[var(--mg-accent)] px-4 py-2.5 text-xs font-extrabold text-white shadow-md transition-all hover:bg-[var(--mg-accent-hover)] active:scale-95"
                >
                    <AppIcon name="agregar" size={15} color="#fff" />
                    Nuevo
                </button>
            </div>

            {hasReceivables && (
                <Link
                    to="/cxc"
                    className="flex items-center justify-between gap-3 rounded-[22px] border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-xs transition-all hover:shadow-md"
                >
                    <div className="flex items-center gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]">
                            <AppIcon name="fiado" size={20} />
                        </span>
                        <div>
                            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">
                                Total por cobrar
                            </p>
                            <p className="text-xl font-black tracking-tight text-[var(--mg-danger)]">
                                {formatBs(totalPending)}
                            </p>
                        </div>
                    </div>
                    <span className="flex items-center gap-1 text-xs font-extrabold text-[var(--mg-accent)]">
                        Ver CxC
                        <AppIcon name="siguiente" size={14} />
                    </span>
                </Link>
            )}

            <div className="rounded-[22px] border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-3.5 shadow-xs">
                <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--mg-text-muted)]">
                        <AppIcon name="search" size={16} />
                    </span>
                    <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Buscar por nombre, apellido, carnet o teléfono…"
                        className="min-h-[40px] w-full rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] py-2 pl-10 pr-10 text-xs font-semibold text-[var(--mg-text-primary)] placeholder:text-[var(--mg-text-muted)] transition-all focus:border-[var(--mg-accent)] focus:outline-none"
                    />
                    {search && (
                        <button
                            type="button"
                            onClick={() => setSearch('')}
                            className="absolute right-2.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-[10px] font-bold text-[var(--mg-text-muted)] transition-all hover:text-[var(--mg-text-primary)]"
                            title="Limpiar búsqueda"
                        >
                            ✕
                        </button>
                    )}
                </div>
            </div>

            <div className="rounded-[22px] border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-3.5 shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">Ranking de clientes</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                    {[
                        { id: 'day', label: 'Hoy' },
                        { id: 'week', label: 'Semana' },
                        { id: 'month', label: 'Mes' },
                        { id: 'all', label: 'Todo' },
                    ].map((opt) => (
                        <button
                            key={opt.id}
                            type="button"
                            onClick={() => setRankingPeriod(opt.id)}
                            className={`rounded-full px-3 py-1.5 text-[11px] font-bold transition-all ${
                                rankingPeriod === opt.id
                                    ? 'bg-[var(--mg-accent)] text-white'
                                    : 'bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] hover:bg-[var(--mg-border)]'
                            }`}
                        >
                            {opt.label}
                        </button>
                    ))}
                </div>
                {customerRanking.length === 0 ? (
                    <p className="text-xs text-[var(--mg-text-muted)] py-2">Sin pedidos en este período.</p>
                ) : (
                    <div className="space-y-2">
                        {customerRanking.slice(0, 5).map((r, idx) => (
                            <button
                                key={r.customer.id}
                                type="button"
                                onClick={() => setDetailCustomer(r.customer)}
                                className="w-full flex items-center justify-between gap-3 rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-3 py-2.5 text-left hover:shadow-sm transition-all"
                            >
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--mg-accent-bg)] text-[11px] font-black text-[var(--mg-accent)]">
                                        {idx + 1}
                                    </span>
                                    <span className="truncate text-sm font-semibold text-[var(--mg-text-primary)]">{r.customer.name}</span>
                                </div>
                                <div className="shrink-0 text-right">
                                    <p className="text-xs font-bold text-[var(--mg-text-primary)]">{r.ordersCount} pedidos</p>
                                    <p className="text-[10px] font-semibold text-[var(--mg-text-muted)]">{formatBs(r.total)}</p>
                                </div>
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {customers.length > 0 && (
                <p className="text-center text-xs text-[var(--mg-text-faint)]">
                    ← Desliza un cliente para editar o borrar
                </p>
            )}

            <div className="space-y-2.5">
                {filteredCustomers.length === 0 ? (
                    <div className="rounded-[22px] border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-6 text-center shadow-xs">
                        <p className="text-4xl">{customers.length === 0 ? '👥' : '🔍'}</p>
                        <p className="mt-2 text-sm font-extrabold text-[var(--mg-text-primary)]">
                            {customers.length === 0 ? 'Aún no tienes clientes guardados' : 'Sin resultados'}
                        </p>
                        <p className="mt-1 text-xs text-[var(--mg-text-muted)]">
                            {customers.length === 0
                                ? 'Agrega tu primer cliente para venderle al fiado con recibo.'
                                : 'Prueba con otro nombre, NIT o teléfono.'}
                        </p>
                    </div>
                ) : (
                    filteredCustomers.map((c) => {
                        const pending = pendingByName.get(normalizeName(c.name)) || 0;
                        const creditLimit = Number(c.credit_limit ?? c.creditLimit ?? 0);
                        const overLimit = creditLimit > 0 && pending > creditLimit;
                        const orders = getCustomerOrders(c);
                        const orderCount = orders.length;
                        return (
                            <SwipeableCard key={c.id} onEdit={() => openModal(c)} onDelete={() => handleDelete(c.id)}>
                                <div className="group flex items-start justify-between gap-3 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 shadow-sm">
                                    <div className="flex min-w-0 flex-1 items-start gap-3">
                                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] text-sm font-black text-[var(--mg-accent)]">
                                            {(c.name || '?').charAt(0).toUpperCase()}
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="truncate text-base font-bold text-[var(--mg-text-primary)]">{c.name}</span>
                                                {orderCount > 0 && (
                                                    <span className="rounded-full border border-[var(--mg-success-border)] bg-[var(--mg-success-bg)] px-2 py-0.5 text-[10px] font-black text-[var(--mg-success-text)]">
                                                        {orderCount} {orderCount === 1 ? 'pedido' : 'pedidos'}
                                                    </span>
                                                )}
                                                {pending > 0 && (
                                                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-black ${
                                                        overLimit
                                                            ? 'border-red-200 bg-[var(--mg-danger-bg)] text-[var(--mg-danger)]'
                                                            : 'border-amber-200 bg-amber-50 text-amber-700'
                                                    }`}>
                                                        Debe {formatBs(pending)}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium text-[var(--mg-text-muted)]">
                                                {c.nit && <span>Carnet: {c.nit}</span>}
                                                {c.phone && <span>📞 {c.phone}</span>}
                                                {c.address && <span>📍 {c.address}</span>}
                                                {c.birthday && <span>🎂 {c.birthday}</span>}
                                                {creditLimit > 0 && (
                                                    <span className={overLimit ? 'font-bold text-[var(--mg-danger)]' : ''}>
                                                        Límite: {formatBs(creditLimit)}
                                                    </span>
                                                )}
                                            </div>
                                            {c.notes && (
                                                <p className="mt-1.5 rounded-lg border border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--mg-text-secondary)]">
                                                    {c.notes}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-1 transition-opacity duration-200 lg:opacity-0 lg:group-hover:opacity-100">
                                        <button
                                            type="button"
                                            onClick={(e) => { e.stopPropagation(); setDetailCustomer(c); }}
                                            className="flex h-9 w-9 items-center justify-center rounded-xl text-gray-500 transition-all hover:bg-[var(--mg-accent-bg)] hover:text-[var(--mg-accent-text)] active:scale-95"
                                            title="Ver pedidos"
                                        >
                                            <AppIcon name="recibo" size={16} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={(e) => { e.stopPropagation(); openModal(c); }}
                                            className="flex h-9 w-9 items-center justify-center rounded-xl text-gray-500 transition-all hover:bg-[var(--mg-accent-bg)] hover:text-[var(--mg-accent-text)] active:scale-95"
                                            title="Editar cliente"
                                        >
                                            <AppIcon name="editar" size={16} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={(e) => { e.stopPropagation(); handleDelete(c.id); }}
                                            className="flex h-9 w-9 items-center justify-center rounded-xl text-gray-400 transition-all hover:bg-red-50 hover:text-[var(--mg-danger)] active:scale-95"
                                            title="Eliminar cliente"
                                        >
                                            <AppIcon name="eliminar" size={16} />
                                        </button>
                                    </div>
                                </div>
                            </SwipeableCard>
                        );
                    })
                )}
            </div>

            {isModalOpen && (
                <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4">
                    <div className="mg-slide-up flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-[var(--mg-bg-base)] shadow-2xl sm:rounded-3xl">
                        <div className="flex items-center justify-between border-b border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] p-5">
                            <h3 className="text-lg font-black tracking-tight text-[var(--mg-text-primary)]">
                                {editingCustomer ? 'Editar cliente' : 'Nuevo cliente'}
                            </h3>
                            <button
                                type="button"
                                onClick={() => setIsModalOpen(false)}
                                className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-lg font-bold text-[var(--mg-text-muted)] transition-all active:scale-95"
                            >
                                ✕
                            </button>
                        </div>
                        <form onSubmit={handleSubmit} className="space-y-3.5 overflow-y-auto p-5">
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div>
                                    <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">Nombre *</label>
                                    <input type="text" required value={formData.first_name} onChange={e => setFormData({ ...formData, first_name: e.target.value })} className="w-full rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-input)] px-4 py-3 text-sm font-semibold text-[var(--mg-text-primary)] outline-none transition-all focus:ring-2 focus:ring-[var(--mg-accent)]" placeholder="Ej. Juan" />
                                </div>
                                <div>
                                    <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">Apellido</label>
                                    <input type="text" value={formData.last_name} onChange={e => setFormData({ ...formData, last_name: e.target.value })} className="w-full rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-input)] px-4 py-3 text-sm font-semibold text-[var(--mg-text-primary)] outline-none transition-all focus:ring-2 focus:ring-[var(--mg-accent)]" placeholder="Ej. Pérez" />
                                </div>
                            </div>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div>
                                    <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">N° de Carnet</label>
                                    <input type="text" value={formData.nit} onChange={e => setFormData({ ...formData, nit: e.target.value })} className="w-full rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-input)] px-4 py-3 text-sm font-semibold text-[var(--mg-text-primary)] outline-none transition-all focus:ring-2 focus:ring-[var(--mg-accent)]" placeholder="Ej. 4938201" />
                                </div>
                                <div>
                                    <label className="mb-1.5 block text-[11px] font-extrabold uppercase tracking-wider text-[var(--mg-text-muted)]">Teléfono</label>
                                    <input type="tel" value={formData.phone} onChange={e => setFormData({ ...formData, phone: e.target.value })} className="w-full rounded-xl border border-[var(--mg-border)] bg-[var(--mg-bg-input)] px-4 py-3 text-sm font-semibold text-[var(--mg-text-primary)] outline-none transition-all focus:ring-2 focus:ring-[var(--mg-accent)]" placeholder="Ej. 77712345" />
                                </div>
                            </div>
                            <div className="flex gap-3 pt-2">
                                <button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 rounded-xl bg-[var(--mg-bg-elevated)] py-3.5 font-semibold text-[var(--mg-text-secondary)] transition-all active:scale-95">
                                    Cancelar
                                </button>
                                <button type="submit" disabled={saving} className="flex-1 rounded-xl bg-[var(--mg-accent)] py-3.5 font-semibold text-white shadow-md transition-all active:scale-95 disabled:opacity-50">
                                    {saving ? 'Guardando…' : 'Guardar'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {detailCustomer && (() => {
                const orders = getCustomerOrders(detailCustomer);
                const totalComprado = orders.reduce((sum, s) => sum + (Number(s.total) || 0), 0);
                return (
                    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4">
                        <div className="mg-slide-up flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl bg-[var(--mg-bg-base)] shadow-2xl sm:rounded-3xl">
                            <div className="flex items-center justify-between border-b border-[var(--mg-separator)] bg-[var(--mg-bg-elevated)] p-5">
                                <div>
                                    <h3 className="text-lg font-black tracking-tight text-[var(--mg-text-primary)]">
                                        {detailCustomer.name}
                                    </h3>
                                    <p className="text-xs font-semibold text-[var(--mg-text-muted)]">
                                        {orders.length} {orders.length === 1 ? 'pedido' : 'pedidos'} · {formatBs(totalComprado)}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setDetailCustomer(null)}
                                    className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] text-lg font-bold text-[var(--mg-text-muted)] transition-all active:scale-95"
                                >
                                    ✕
                                </button>
                            </div>
                            <div className="overflow-y-auto p-4">
                                {orders.length === 0 ? (
                                    <div className="rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-6 text-center">
                                        <p className="text-sm font-bold text-[var(--mg-text-primary)]">Sin pedidos registrados</p>
                                        <p className="mt-1 text-xs text-[var(--mg-text-muted)]">Cuando este cliente compre, sus pedidos aparecerán aquí.</p>
                                    </div>
                                ) : (
                                    <div className="overflow-x-auto rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)]">
                                        <table className="w-full min-w-[520px] text-left text-xs">
                                            <thead className="bg-[var(--mg-bg-elevated)] text-[10px] uppercase tracking-wider text-[var(--mg-text-muted)]">
                                                <tr>
                                                    <th className="px-3 py-2.5 font-extrabold">Fecha</th>
                                                    <th className="px-3 py-2.5 font-extrabold">Total</th>
                                                    <th className="px-3 py-2.5 font-extrabold">Pago</th>
                                                    <th className="px-3 py-2.5 font-extrabold">Estado</th>
                                                    <th className="px-3 py-2.5 font-extrabold">Vendedor</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-[var(--mg-separator)]">
                                                {orders.map((sale) => {
                                                    const date = new Date(sale.created_at || sale.createdAt || 0);
                                                    const dateLabel = Number.isNaN(date.getTime())
                                                        ? 'Sin fecha'
                                                        : date.toLocaleString('es-BO', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
                                                    const status = sale.status === 'cancelled' ? 'Cancelado' : 'Completado';
                                                    const payment = sale.paymentMethod || sale.payment_method || '—';
                                                    return (
                                                        <tr key={sale.id} className="text-[var(--mg-text-primary)]">
                                                            <td className="px-3 py-2.5 whitespace-nowrap text-[var(--mg-text-secondary)]">{dateLabel}</td>
                                                            <td className="px-3 py-2.5 whitespace-nowrap font-bold">{formatBs(sale.total)}</td>
                                                            <td className="px-3 py-2.5 whitespace-nowrap text-[var(--mg-text-secondary)]">{payment}</td>
                                                            <td className="px-3 py-2.5 whitespace-nowrap">
                                                                <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                                                    sale.status === 'cancelled'
                                                                        ? 'bg-red-50 text-[var(--mg-danger)]'
                                                                        : 'bg-[var(--mg-success-bg)] text-[var(--mg-success-text)]'
                                                                }`}>
                                                                    {status}
                                                                </span>
                                                            </td>
                                                            <td className="px-3 py-2.5 whitespace-nowrap text-[var(--mg-text-secondary)]">{sale.seller_name || '—'}</td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                );
            })()}
        </div>
    );
}
