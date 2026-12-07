import { db, generateUUID } from './localDb';
import { buildOutboxOp, refreshOutboxState } from './syncEngine';

const customerListeners = new Map();

function cleanText(value) {
  return value !== undefined && value !== null ? String(value).trim() : '';
}

function cleanCreditLimit(value) {
  if (value === undefined || value === null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function cleanClientType(value) {
  return value === 'mayorista' ? 'mayorista' : 'minorista';
}

function buildCustomerFields(customerData = {}) {
  const firstName = cleanText(customerData.first_name ?? customerData.firstName);
  const lastName = cleanText(customerData.last_name ?? customerData.lastName);
  const companyName = cleanText(customerData.company_name ?? customerData.companyName);
  const rawName = cleanText(customerData.name);
  const fullName = [firstName, lastName].filter(Boolean).join(' ').trim();
  const name = fullName || rawName || companyName;

  return {
    name,
    first_name: firstName || null,
    last_name: lastName || null,
    company_name: companyName || null,
    client_type: cleanClientType(customerData.client_type ?? customerData.clientType),
    nit: cleanText(customerData.nit ?? customerData.carnet),
    phone: cleanText(customerData.phone),
    address: cleanText(customerData.address),
    birthday: cleanText(customerData.birthday) || null,
    notes: cleanText(customerData.notes),
    credit_limit: cleanCreditLimit(customerData.credit_limit ?? customerData.creditLimit),
    updated_at: new Date().toISOString(),
  };
}

function notifyCustomers(businessId) {
  if (!businessId) return;
  const set = customerListeners.get(businessId);
  if (!set || set.size === 0) return;
  getCustomers(businessId)
    .then((list) => {
      set.forEach((cb) => cb(list));
    })
    .catch(console.error);
}

export async function getCustomers(businessId) {
  if (!businessId) return [];
  const clis = await db.clientes.where('business_id').equals(businessId).toArray();
  return clis.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es'));
}

export function subscribeToCustomers(businessId, callback) {
  if (!businessId || typeof callback !== 'function') return () => {};
  let set = customerListeners.get(businessId);
  if (!set) {
    set = new Set();
    customerListeners.set(businessId, set);
  }
  set.add(callback);
  getCustomers(businessId).then(callback).catch(console.error);
  return () => {
    const current = customerListeners.get(businessId);
    if (!current) return;
    current.delete(callback);
    if (current.size === 0) customerListeners.delete(businessId);
  };
}

export async function addCustomer(businessId, customerData) {
  const id = generateUUID();
  const localCustomer = {
    id,
    business_id: businessId,
    ...buildCustomerFields(customerData),
    created_at: new Date().toISOString(),
  };

  const outboxOp = buildOutboxOp('ADD_CUSTOMER', localCustomer, businessId);
  await db.transaction('rw', db.clientes, db.pending_operations, async () => {
    await db.clientes.put(localCustomer);
    await db.pending_operations.add(outboxOp);
  });
  notifyCustomers(businessId);
  await refreshOutboxState(businessId);

  return localCustomer;
}

export async function updateCustomer(id, customerData) {
  const existing = await db.clientes.get(id);
  if (!existing) throw new Error('Cliente no encontrado');

  const updateData = buildCustomerFields({
    ...existing,
    ...customerData,
  });

  const outboxOp = buildOutboxOp('UPDATE_CUSTOMER', { id, ...updateData }, existing.business_id);
  await db.transaction('rw', db.clientes, db.pending_operations, async () => {
    await db.clientes.update(id, updateData);
    await db.pending_operations.add(outboxOp);
  });
  notifyCustomers(existing.business_id);
  await refreshOutboxState(existing.business_id);
  return { ...existing, ...updateData };
}

export async function deleteCustomer(id) {
  const existing = await db.clientes.get(id);
  if (!existing) return;

  const outboxOp = buildOutboxOp('DELETE_CUSTOMER', { id }, existing.business_id);
  await db.transaction('rw', db.clientes, db.pending_operations, async () => {
    await db.clientes.delete(id);
    await db.pending_operations.add(outboxOp);
  });
  notifyCustomers(existing.business_id);
  await refreshOutboxState(existing.business_id);
}

if (typeof window !== 'undefined') {
  window.addEventListener('tuganancia-cache-synced', (e) => {
    if (e?.detail?.businessId) {
      notifyCustomers(e.detail.businessId);
    }
  });
}
