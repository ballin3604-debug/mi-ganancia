function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function printVetPrescription({
  businessName = 'Clínica Veterinaria',
  businessPhone = '',
  businessAddress = '',
  pet,
  owner,
  prescription,
  vetName = '',
}) {
  if (typeof window === 'undefined') return;
  const win = window.open('', '_blank', 'width=820,height=920');
  if (!win) return;

  const created = prescription?.createdAt?.toDate
    ? prescription.createdAt.toDate()
    : new Date(prescription?.created_at || Date.now());
  const dateLabel = created.toLocaleDateString('es-BO', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const rowsHtml = (prescription?.items || [])
    .map(
      (item, idx) => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-weight:700;color:#0f172a;">${idx + 1}. ${escapeHtml(item.name)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#334155;">${escapeHtml(item.dosage || '—')}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#334155;">${escapeHtml(item.frequency || '—')}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#334155;">${escapeHtml(item.duration || '—')}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#334155;">${escapeHtml(item.route || '—')}</td>
      </tr>
    `,
    )
    .join('');

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Receta Médica — ${escapeHtml(pet?.name || 'Paciente')}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 36px;
      background: #ffffff;
    }
    .sheet {
      max-width: 740px;
      margin: 0 auto;
      border: 1px solid #cbd5e1;
      border-radius: 14px;
      padding: 32px;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #0f766e;
      padding-bottom: 16px;
      margin-bottom: 20px;
    }
    .clinic-name { font-size: 20px; font-weight: 800; letter-spacing: -0.02em; margin: 0; color: #0f766e; }
    .clinic-meta { font-size: 12px; color: #475569; margin-top: 4px; }
    .doc-badge { text-align: right; }
    .doc-title { font-size: 13px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: #0f172a; margin: 0; }
    .doc-date { font-size: 12px; color: #475569; margin-top: 4px; }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 12px 24px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 14px 18px;
      margin-bottom: 22px;
      font-size: 12px;
    }
    .meta-label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; }
    .meta-value { font-size: 13px; font-weight: 700; color: #0f172a; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 20px; }
    thead th {
      text-align: left;
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #475569;
      background: #f1f5f9;
      padding: 9px 12px;
      border-bottom: 1px solid #cbd5e1;
    }
    .notes-box {
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 12px 16px;
      font-size: 12px;
      color: #334155;
      margin-bottom: 42px;
    }
    .signature {
      display: flex;
      justify-content: flex-end;
      margin-top: 48px;
    }
    .sig-line {
      width: 240px;
      border-top: 1px solid #64748b;
      padding-top: 6px;
      text-align: center;
      font-size: 12px;
      font-weight: 700;
      color: #334155;
    }
    @media print {
      body { padding: 0; }
      .sheet { border: none; padding: 12px; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <h1 class="clinic-name">${escapeHtml(businessName)}</h1>
        <div class="clinic-meta">
          ${[businessAddress, businessPhone ? `Tel: ${businessPhone}` : ''].filter(Boolean).map(escapeHtml).join(' · ')}
        </div>
      </div>
      <div class="doc-badge">
        <p class="doc-title">Receta Médica Veterinaria</p>
        <p class="doc-date">${escapeHtml(dateLabel)}</p>
      </div>
    </div>

    <div class="meta-grid">
      <div>
        <div class="meta-label">Paciente</div>
        <div class="meta-value">${escapeHtml(pet?.name || '—')}${pet?.breed ? ` · ${escapeHtml(pet.breed)}` : ''}</div>
      </div>
      <div>
        <div class="meta-label">Propietario</div>
        <div class="meta-value">${escapeHtml(owner?.name || '—')}${owner?.phone ? ` · ${escapeHtml(owner.phone)}` : ''}</div>
      </div>
      <div>
        <div class="meta-label">Especie / Sexo</div>
        <div class="meta-value">${escapeHtml(pet?.species || '—')}${pet?.sex ? ` · ${escapeHtml(pet.sex)}` : ''}</div>
      </div>
      <div>
        <div class="meta-label">Peso registrado</div>
        <div class="meta-value">${pet?.weight != null && pet.weight !== '' ? `${escapeHtml(pet.weight)} kg` : '—'}</div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Medicamento / Antibiótico</th>
          <th>Dosis</th>
          <th>Frecuencia</th>
          <th>Duración</th>
          <th>Vía</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    ${prescription?.notes ? `
      <div class="notes-box">
        <div class="meta-label" style="margin-bottom:4px;">Indicaciones adicionales</div>
        <div>${escapeHtml(prescription.notes)}</div>
      </div>
    ` : ''}

    <div class="signature">
      <div class="sig-line">
        ${escapeHtml(vetName || 'Médico Veterinario')}<br />
        <span style="font-weight:400;font-size:11px;color:#64748b;">Firma y sello</span>
      </div>
    </div>
  </div>
  <script>window.onload = function () { window.print(); };</script>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}
