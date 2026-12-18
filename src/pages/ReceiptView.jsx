import { useState, useEffect } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useBusiness } from '../context/BusinessContext';
import { getSaleById, getSaleItems, getSaleNumber, isSaleCancelled, updateSalePaymentMethod } from '../services/sales';
import { formatBs } from '../utils/currency';
import { printReceipt } from '../components/Receipt';
import { printSaleProforma } from '../components/SaleProformaPrint';
import { isSaleProforma } from '../utils/customerSales';
import { getPrintAgentConfig, printSaleTickets } from '../services/printAgent';
import { AppIcon } from '../components/icons';
import { canModifySaleByRole } from '../utils/saleWindow';
import { restaurantTotalLine } from '../utils/receiptTotals';
import { parseOrderService } from '../utils/orderService';
import { resolveReceiptHeaderBrand } from '../utils/receiptBranding';

function getPaymentMethodShort(method) {
  if (method === 'qr') return 'QR';
  if (method === 'mixto') return 'Mixto';
  if (method === 'fiado') return 'Fiado';
  return 'Efectivo';
}

// Recibo en pantalla propia (layout completo, sin ventana emergente).
// Logo y datos del negocio salen de Ajustes.
export default function ReceiptView() {
  const { saleId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { businessId, user, role } = useAuth();
  const { business, settings, sectorConfig, tipoNegocio } = useBusiness();
  const [sale, setSale] = useState(null);
  const [items, setItems] = useState([]);
  const [saleNumber, setSaleNumber] = useState(null);
  const [loading, setLoading] = useState(true);
  const [updatingPayment, setUpdatingPayment] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!businessId || !saleId) { setLoading(false); return; }
    let alive = true;
    (async () => {
      try {
        const [s, it] = await Promise.all([
          getSaleById(businessId, saleId).catch(() => null),
          getSaleItems(businessId, saleId).catch(() => []),
        ]);
        if (!alive) return;
        setSale(s);
        setItems(Array.isArray(it) ? it : []);
        if (s) {
          const number = await getSaleNumber(businessId, saleId).catch(() => null);
          if (alive) setSaleNumber(number);
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [businessId, saleId]);

  if (loading) {
    return (
      <div className="p-4 max-w-2xl mx-auto space-y-3">
        <div className="h-10 rounded-2xl bg-[var(--mg-bg-elevated)] animate-pulse" />
        <div className="h-96 rounded-[20px] bg-[var(--mg-bg-elevated)] animate-pulse" />
      </div>
    );
  }

  if (!sale) {
    return (
      <div className="p-4 max-w-2xl mx-auto">
        <div className="rounded-[20px] border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-8 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)]">
            <AppIcon name="recibo" size={26} />
          </div>
          <p className="text-sm font-black text-[var(--mg-text-primary)]">Recibo no encontrado</p>
          <p className="mx-auto mt-1 max-w-xs text-xs font-medium leading-relaxed text-[var(--mg-text-muted)]">
            El recibo pudo eliminarse o el enlace ya no estÃ¡ disponible.
          </p>
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="mt-4 min-h-[44px] rounded-2xl bg-[var(--mg-accent)] px-5 py-2.5 text-xs font-extrabold text-white"
          >
            Volver
          </button>
        </div>
      </div>
    );
  }

  const date = sale.createdAt?.toDate ? sale.createdAt.toDate() : new Date();
  const total = Number(sale.total || 0);
  const logo = settings?.logoData || settings?.logo_data || '';
  const bizName = business?.name || settings?.businessName || 'Mi Negocio';
  const slogan = settings?.slogan || '';
  const phone = settings?.phone || '';
  const address = [settings?.address, settings?.city].filter(Boolean).join(' Â· ');
  const legalName = settings?.legal_name || settings?.legalName || '';
  const bizNit = settings?.nit || '';
  const footerMsg = (settings?.footer_message || settings?.footerMessage || '').trim()
    || 'Â¡Gracias por su compra!';
  const passedNumber = location.state?.saleNumber;
  const resolvedNumber = passedNumber || saleNumber;
  const ticketLabel = resolvedNumber
    ? `#${String(resolvedNumber).padStart(4, '0')}`
    : `#${String(sale.id || '').replace(/-/g, '').slice(-6).toUpperCase()}`;
  const fullDate = `${date.toLocaleDateString('es-BO', { day: 'numeric', month: 'long', year: 'numeric' })} ${date.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}`;
  const isRestaurantReceipt = !!sectorConfig?.features?.dishes;
  const isWholesaleSector = !!sectorConfig?.features?.wholesale;
  const isProformaSale = isSaleProforma(sale, { isWholesaleSector });
  const parsedService = isRestaurantReceipt ? parseOrderService(sale.clientName || sale.client_name) : null;

  async function handlePrint() {
    if (isProformaSale) {
      printSaleProforma({
        business: { name: bizName },
        settings,
        proformaNumber: sale.proformaNumber,
        saleNumber: resolvedNumber,
        date,
        clientName: sale.clientName || 'Cliente Mayorista',
        clientNit: sale.clientNit || '',
        clientPhone: sale.clientPhone || '',
        clientAddress: sale.clientAddress || '',
        sellerName: sale.sellerName || '',
        paymentMethod: sale.paymentMethod || 'cash',
        notes: sale.saleNotes || '',
        items,
        total,
        discount: Number(sale.discountTotal ?? sale.discount_total ?? 0),
        montoEfectivo: sale.montoEfectivo,
        montoQR: sale.montoQR,
      });
      return;
    }
    const printItems = items.map((it) => ({
      productName: it.productName || 'Producto',
      productBrand: it.productBrand || '',
      presentation: it.presentation || '',
      quantity: Number(it.quantity || 0),
      price: Number(it.price || 0),
      subtotal: Number(it.subtotal || 0),
    }));
    const receiptItems = printItems.map((it) => ({
      ...it,
      productName: it.presentation ? `${it.productName} Â· ${it.presentation}` : it.productName,
    }));
    const agentConfig = getPrintAgentConfig(businessId);
    let skipKitchenInBrowser = false;
    if (agentConfig.enabled) {
      const result = await printSaleTickets({
        business,
        settings,
        sale: {
          id: sale.id,
          total,
          discountTotal: Number(sale.discountTotal ?? sale.discount_total ?? 0),
          date,
          clientName: sale.clientName || 'Consumidor Final',
          clientNit: sale.clientNit || '0',
          sellerName: sale.sellerName || '',
          paymentMethod: sale.paymentMethod || 'cash',
          montoRecibido: sale.montoRecibido,
          cambio: sale.cambio,
          montoEfectivo: sale.montoEfectivo,
          montoQR: sale.montoQR,
          saleNotes: sale.saleNotes || sale.sale_notes || '',
          restaurantMode: isRestaurantReceipt,
          isReprint: true,
        },
        items: printItems,
        saleNumber: resolvedNumber,
      });
      if (result.ok && !result.printCustomerInBrowser) return;
      if (result.printCustomerInBrowser) skipKitchenInBrowser = true;
    }
    printReceipt({
      business: { name: bizName },
      settings: {
        slogan,
        phone,
        address,
        logoData: logo,
        qrData: settings?.qrData,
        show_qr: settings?.show_qr,
        showQrOnTicket: settings?.showQrOnTicket,
        showQr: settings?.showQr,
      },
      type: 'sale',
      saleId: sale.id,
      saleNumber: resolvedNumber,
      items: receiptItems,
      total,
      discount: Number(sale.discountTotal ?? sale.discount_total ?? 0),
      date,
      clientName: sale.clientName || 'Consumidor Final',
      clientNit: sale.clientNit || '0',
      sellerName: sale.sellerName || '',
      paymentMethod: sale.paymentMethod || 'cash',
      montoRecibido: sale.montoRecibido,
      cambio: sale.cambio,
      montoEfectivo: sale.montoEfectivo,
      montoQR: sale.montoQR,
      saleNotes: sale.saleNotes || sale.sale_notes || '',
      restaurantMode: isRestaurantReceipt,
      isReprint: true,
      includeKitchen: !skipKitchenInBrowser,
      defaultFormat: sectorConfig?.defaultReceiptFormat,
      formatCategory: tipoNegocio,
    });
  }

  async function handleChangePayment(nextMethod) {
    if (!businessId || !sale?.id || updatingPayment) return;
    if (!canModifySaleByRole(sale, role)) {
      alert('Pasaron mÃ¡s de 30 minutos desde la venta; solo el dueÃ±o puede cambiar el mÃ©todo de pago.');
      return;
    }
    if (sale.paymentMethod === nextMethod) return;
    let amounts = {};
    if (nextMethod === 'mixto') {
      const efectivoInput = window.prompt('Monto en efectivo (Bs):', String(sale.montoEfectivo ?? Math.max(0, total - Number(sale.montoQR || 0))));
      if (efectivoInput === null) return;
      const qrInput = window.prompt('Monto en QR (Bs):', String(sale.montoQR ?? Math.max(0, total - Number(efectivoInput || 0))));
      if (qrInput === null) return;
      amounts = { montoEfectivo: Number(efectivoInput || 0), montoQR: Number(qrInput || 0) };
    }
    setUpdatingPayment(true);
    try {
      await updateSalePaymentMethod(businessId, user?.uid, sale.id, nextMethod, amounts, { userRole: role });
      const refreshed = await getSaleById(businessId, sale.id);
      if (refreshed) setSale(refreshed);
    } catch (err) {
      alert(err?.message || 'No se pudo cambiar el mÃ©todo de pago.');
    } finally {
      setUpdatingPayment(false);
    }
  }

  const showQr = (settings?.show_qr ?? settings?.showQrOnTicket ?? true) && !!settings?.qrData;
  const totalQty = items.reduce((sum, it) => sum + Number(it.quantity || 0), 0);
  const canChangePayment = canModifySaleByRole(sale, role, nowTick);
  const cashChange = sale.paymentMethod === 'cash' ? Number(sale.cambio || 0) : 0;

  return (
    <div className="mx-auto pb-28 space-y-3 sm:p-6 sm:max-w-[380px]">
      <div className="flex items-center justify-between gap-2 px-4 pt-4 sm:px-0 sm:pt-0">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-3.5 py-2.5 text-xs font-extrabold text-[var(--mg-text-secondary)] active:scale-95"
        >
          <AppIcon name="volver" size={14} color="var(--mg-text-secondary)" /> Volver
        </button>
        <button
          type="button"
          onClick={handlePrint}
          className="flex min-h-[44px] items-center gap-1.5 rounded-2xl bg-[var(--mg-accent)] px-4 py-2.5 text-xs font-extrabold text-white shadow-sm active:scale-95"
        >
          <AppIcon name="recibo" size={14} color="#fff" /> Imprimir
        </button>
      </div>

      {isSaleCancelled(sale) ? (
        <div className="mx-4 rounded-2xl border border-[var(--mg-danger-border)] bg-[var(--mg-danger-bg)] p-4 sm:mx-0">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--mg-danger-border)] bg-[var(--mg-bg-surface)] text-[var(--mg-danger)]">
              <AppIcon name="cancelar" size={19} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-black text-[var(--mg-danger)]">Pedido cancelado</p>
              <p className="mt-1 text-xs font-semibold leading-relaxed text-[var(--mg-text-secondary)]">
                Este pedido fue anulado y no cuenta como venta. {sale.stockReturned === false
                  ? 'Los productos no volvieron al inventario.'
                  : 'Los productos volvieron al inventario.'}
              </p>
              {sale.cancellationReason ? (
                <p className="mt-1.5 text-[11px] font-bold text-[var(--mg-danger)]">Motivo: {sale.cancellationReason}</p>
              ) : null}
              {sale.cancelledAt ? (
                <p className="mt-1 text-[10px] font-semibold text-[var(--mg-text-muted)]">
                  Cancelado el {new Date(sale.cancelledAt).toLocaleDateString('es-BO')} a las {new Date(sale.cancelledAt).toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' })}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* Ticket tÃ©rmico 80mm: pantalla completa en celular */}
      {(() => {
        const brand = resolveReceiptHeaderBrand({ businessName: bizName, logoData: logo });
        return (
      <div className="border-y border-[var(--mg-border)] bg-[var(--mg-bg-surface)] px-5 py-5 font-mono text-[13px] leading-snug text-[var(--mg-text-primary)] shadow-xs sm:rounded-lg sm:border">
        {brand.bannerData ? (
          <div className="text-center">
            <img src={brand.bannerData} alt={bizName} className="mx-auto max-h-11 max-w-[140px] rounded-lg object-contain" />
            <p className="mt-1.5 text-[14px] font-black tracking-tight">RECIBO {ticketLabel}</p>
          </div>
        ) : (
        <div className="flex items-start justify-between gap-2">
          {brand.logoData ? (
            <img src={brand.logoData} alt="Logo" className="w-16 h-16 rounded-lg object-contain shrink-0" />
          ) : (
            <div className="w-16 h-16 rounded-lg bg-[var(--mg-brand)] text-[var(--mg-brand-contrast)] flex items-center justify-center font-black text-2xl shrink-0 font-sans">
              {(bizName || 'M').charAt(0).toUpperCase()}
            </div>
          )}
          <p className="pt-1 text-right text-[15px] font-black tracking-tight">RECIBO {ticketLabel}</p>
        </div>
        )}

        <div className="mt-2">
          {brand.hideBusinessName ? null : <p className="font-black text-[13px]">{bizName}</p>}
          {legalName ? <p className="text-[var(--mg-text-muted)]">{legalName}</p> : null}
          {bizNit ? <p className="text-[var(--mg-text-muted)]">NIT: {bizNit}</p> : null}
          {address ? <p className="text-[var(--mg-text-muted)]">{address}</p> : null}
          {(phone || slogan) && (
            <p className="text-[var(--mg-text-muted)]">{[phone ? `Tel: ${phone}` : '', slogan].filter(Boolean).join(' Â· ')}</p>
          )}
        </div>

        <div className="border-t border-dashed border-[var(--mg-border-hover)] my-2.5" />

        <div className="flex items-center justify-between gap-2 font-bold">
          <span>{items.length} {items.length === 1 ? 'Ã­tem' : 'Ã­tems'}</span>
          <span className="text-[var(--mg-text-secondary)]">Ctd.: {totalQty}</span>
        </div>

        <div className="border-t border-dashed border-[var(--mg-border-hover)] my-2.5" />

        {parsedService ? (
          <div className="mb-2 space-y-1">
            <div className="flex items-start justify-between gap-2 font-bold">
              <span>Consumo:</span>
              <span className="text-right">{parsedService.serviceLabel}</span>
            </div>
            {parsedService.customerName ? (
              <div className="flex items-start justify-between gap-2">
                <span>Cliente:</span>
                <span className="text-right">{parsedService.customerName}</span>
              </div>
            ) : null}
          </div>
        ) : null}

        {items.length === 0 ? (
          <p className="text-center text-[var(--mg-text-faint)] py-3">Sin detalle registrado</p>
        ) : (
          <div className="space-y-2">
            {items.map((item) => (
              <div key={item.id} className="flex items-baseline justify-between gap-2">
                <p className="min-w-0">
                  <span className="font-bold">{item.quantity}x</span>{' '}
                  <span className="break-words">{item.productName}</span>
                </p>
                <p className="font-bold tabular-nums whitespace-nowrap">{formatBs(item.subtotal)}</p>
              </div>
            ))}
          </div>
        )}

        {isRestaurantReceipt && String(sale.saleNotes || sale.sale_notes || '').trim() ? (
          <div className="mt-2.5 rounded-lg border border-dashed border-[var(--mg-gold-border)] bg-[var(--mg-gold-bg)] px-2.5 py-2 text-[11px] font-bold text-[var(--mg-gold-text)]">
            Nota cocina: {String(sale.saleNotes || sale.sale_notes).trim()}
          </div>
        ) : null}

        <div className="mt-2 space-y-0.5 text-right">
          {isRestaurantReceipt ? (
            <>
              <p className="font-black text-[15px] leading-snug">
                {restaurantTotalLine({
                  total,
                  paymentMethod: sale.paymentMethod,
                  montoEfectivo: sale.montoEfectivo,
                  montoQR: sale.montoQR,
                })}
              </p>
              {cashChange > 0 && (
                <p className="text-[11px] text-[var(--mg-text-muted)] tabular-nums">
                  Recibido: {formatBs(sale.montoRecibido)} Â· Cambio: {formatBs(sale.cambio)}
                </p>
              )}
            </>
          ) : (
            <>
              <p className="text-[var(--mg-text-secondary)]">Subtotal: <span className="tabular-nums">{formatBs(total)}</span></p>
              <p className="font-black text-[15px]">Total: <span className="tabular-nums">{formatBs(total)}</span></p>
              <p className="text-[var(--mg-text-secondary)]">{getPaymentMethodShort(sale.paymentMethod)}: <span className="tabular-nums">{formatBs(total)}</span></p>
              {sale.paymentMethod === 'mixto' && (
                <p className="text-[11px] text-[var(--mg-text-muted)] tabular-nums">
                  Efectivo: {formatBs(sale.montoEfectivo)} Â· QR: {formatBs(sale.montoQR)}
                </p>
              )}
              {sale.paymentMethod === 'cash' && sale.montoRecibido !== undefined && sale.montoRecibido !== null && (
                <p className="text-[11px] text-[var(--mg-text-muted)] tabular-nums">
                  Recibido: {formatBs(sale.montoRecibido)} Â· Cambio: {formatBs(sale.cambio)}
                </p>
              )}
            </>
          )}
        </div>

        {showQr && (
          <div className="text-center mt-3">
            <img src={settings.qrData} alt="QR" className="w-28 h-28 object-contain mx-auto border border-[var(--mg-border)] rounded-lg p-1" />
            <p className="text-[10px] font-bold tracking-widest text-[var(--mg-text-muted)] mt-1">ESCANEA PARA PAGAR</p>
          </div>
        )}

        <div className="border-t border-dashed border-[var(--mg-border-hover)] my-2.5" />

        <div className="text-center">
          <p className="font-bold text-[13px]">{footerMsg}</p>
          <p className="mt-1 text-[var(--mg-text-muted)]">{fullDate}</p>
          {sale.sellerName ? <p className="text-[var(--mg-text-muted)]">Atendido por: {sale.sellerName}</p> : null}
        </div>
      </div>
        );
      })()}

      {!isSaleCancelled(sale) && (
        <div className="mx-4 rounded-2xl border border-[var(--mg-border)] bg-[var(--mg-bg-surface)] p-4 sm:mx-0">
          <p className="text-xs font-black uppercase tracking-wider text-[var(--mg-text-muted)]">Cambiar mÃ©todo de pago</p>
          {canChangePayment ? (
            <>
              <p className="mt-1 text-[11px] font-semibold text-[var(--mg-text-secondary)]">
                Si el cajero se equivocÃ³, corrige el mÃ©todo aquÃ­.
              </p>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {[
                  { id: 'cash', label: 'Efectivo' },
                  { id: 'qr', label: 'QR' },
                  { id: 'mixto', label: 'Mixto' },
                ].map((option) => {
                  const active = sale.paymentMethod === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      disabled={updatingPayment}
                      onClick={() => handleChangePayment(option.id)}
                      className={`min-h-[42px] rounded-xl border px-2 py-2 text-xs font-extrabold transition-all ${
                        active
                          ? 'border-[var(--mg-accent-border)] bg-[var(--mg-accent-bg)] text-[var(--mg-accent-text)]'
                          : 'border-[var(--mg-border)] bg-[var(--mg-bg-elevated)] text-[var(--mg-text-secondary)] hover:border-[var(--mg-border-hover)]'
                      } ${updatingPayment ? 'opacity-60' : ''}`}
                    >
                      {updatingPayment && active ? '...' : option.label}
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--mg-text-muted)]">
              <AppIcon name="reloj" size={13} />
              Pasaron mÃ¡s de 30 minutos desde la venta. Solo el dueÃ±o puede cambiar el mÃ©todo de pago.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

