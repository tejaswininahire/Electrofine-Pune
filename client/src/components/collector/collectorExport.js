// Zero-dependency CSV, valid OOXML Excel (.xlsx), and multi-page PDF 1.4 export utilities

function csvSafeCell(value) {
  const str = value === null || value === undefined ? '' : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportCollectorCsv({ pickups, metrics, collectorName, dateRangeLabel }) {
  const headers = [
    'Pickup ID',
    'Customer Name',
    'Phone',
    'Waste Category',
    'Weight (kg)',
    'Address',
    'Status',
    'Scheduled Date',
    'Completed Date',
  ];

  const metaRows = [
    ['Electrofine Collector Report', collectorName, 'Date Range', dateRangeLabel],
    [
      'Summary',
      `Assigned: ${metrics.totalPickups}`,
      `Completed: ${metrics.completedToday >= 0 ? metrics.tripsCompleted : 0}`,
      `Weight: ${metrics.weightCollectedKg} kg | Success Rate: ${metrics.successRate}%`,
    ],
    [],
  ];

  const lines = [
    ...metaRows.map((row) => row.map(csvSafeCell).join(',')),
    headers.map(csvSafeCell).join(','),
    ...pickups.map((p) =>
      [
        `#${p.request_id}`,
        p.name || '',
        p.phone || '',
        p.waste_type || '',
        Number(p.quantity || 0).toFixed(2),
        p.address || '',
        p.status || '',
        p.scheduled_date || '',
        p.completed_date || '',
      ]
        .map(csvSafeCell)
        .join(',')
    ),
  ];

  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  triggerDownload(blob, `electrofine-collector-report-${new Date().toISOString().slice(0, 10)}.csv`);
}

// =========================================================================
// Minimal Pure-JS OOXML (.xlsx) Builder (Uncompressed ZIP Store + CRC32)
// =========================================================================
function xmlEscape(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(idx) {
  let n = idx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createStoredZip(entries) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes =
      entry.data instanceof Uint8Array ? entry.data : encoder.encode(String(entry.data));
    const crc = crc32(dataBytes);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Method: Store
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);

    centralParts.push(central);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, eocd], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

function buildWorksheetXml(rows) {
  const rowsXml = rows
    .map((cells, rIdx) => {
      const cellsXml = cells
        .map((val, cIdx) => {
          const ref = `${colLetter(cIdx)}${rIdx + 1}`;
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${ref}"><v>${val}</v></c>`;
          }
          const strVal = String(val ?? '');
          const safeStr = /^[=+\-@\t\r]/.test(strVal) ? `'${strVal}` : strVal;
          return `<c r="${ref}" t="inlineStr"><is><t>${xmlEscape(safeStr)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rIdx + 1}">${cellsXml}</row>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rowsXml}</sheetData>
</worksheet>`;
}

export function exportCollectorExcel({ pickups, metrics, collectorName, dateRangeLabel }) {
  const rows = [
    ['Electrofine Recycling Pvt. Ltd. - Collector Report'],
    ['Collector Name', collectorName, 'Date Range', dateRangeLabel],
    ['Generated At', new Date().toLocaleString()],
    [],
    ['KPI Summary'],
    ['Assigned Pickups', metrics.totalPickups, 'Completed Pickups', metrics.tripsCompleted],
    ['Pending Pickups', metrics.pendingPickups, 'Cancelled Pickups', metrics.cancelledPickups],
    ['Weight Collected (kg)', metrics.weightCollectedKg, 'Distance Travelled (km)', metrics.distanceTravelledKm],
    ['Working Hours', metrics.workingHours, 'Avg Pickup Time (mins)', metrics.avgPickupMins],
    ['Success Rate (%)', metrics.successRate],
    [],
    ['Pickup ID', 'Customer', 'Phone', 'Waste Category', 'Weight (kg)', 'Address', 'Status', 'Scheduled Date', 'Completed Date'],
    ...pickups.map((p) => [
      Number(p.request_id),
      p.name || '',
      p.phone || '',
      p.waste_type || '',
      Number(Number(p.quantity || 0).toFixed(2)),
      p.address || '',
      p.status || '',
      p.scheduled_date || '',
      p.completed_date || '',
    ]),
  ];

  const entries = [
    {
      name: '[Content_Types].xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`,
    },
    {
      name: '_rels/.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    },
    {
      name: 'xl/workbook.xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Collector Report" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`,
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      data: buildWorksheetXml(rows),
    },
  ];

  const blob = createStoredZip(entries);
  triggerDownload(blob, `electrofine-collector-report-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

// =========================================================================
// Pure-JS High-DPI PDF 1.4 Generator (with Logo, Summary, Charts & Table)
// =========================================================================
function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function base64ToUint8Array(base64) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function buildPdfFromJpegPages(pages) {
  // PDF points: A4 portrait 595 x 842
  const encoder = new TextEncoder();
  const chunks = [];
  const offsets = [0];
  let byteLen = 0;

  const pushStr = (str) => {
    const b = encoder.encode(str);
    chunks.push(b);
    byteLen += b.length;
  };
  const pushBytes = (bytes) => {
    chunks.push(bytes);
    byteLen += bytes.length;
  };

  pushStr('%PDF-1.4\n');

  const pageObjNums = [];
  const totalPages = pages.length;
  // Object numbering:
  // 1 = Catalog, 2 = Pages, per page: imgObj, contentObj, pageObj
  const nextObjStart = 3;
  pages.forEach((_, idx) => {
    pageObjNums.push(nextObjStart + idx * 3 + 2);
  });

  // Obj 1: Catalog
  offsets[1] = byteLen;
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // Obj 2: Pages
  offsets[2] = byteLen;
  pushStr(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${totalPages} >>\nendobj\n`
  );

  pages.forEach((p, idx) => {
    const imgObj = nextObjStart + idx * 3;
    const contentObj = imgObj + 1;
    const pageObj = imgObj + 2;

    offsets[imgObj] = byteLen;
    pushStr(
      `${imgObj} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`
    );
    pushBytes(p.jpegBytes);
    pushStr('\nendstream\nendobj\n');

    const streamCmd = `q\n595 0 0 842 0 0 cm\n/Im${idx} Do\nQ\n`;
    offsets[contentObj] = byteLen;
    pushStr(
      `${contentObj} 0 obj\n<< /Length ${streamCmd.length} >>\nstream\n${streamCmd}endstream\nendobj\n`
    );

    offsets[pageObj] = byteLen;
    pushStr(
      `${pageObj} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im${idx} ${imgObj} 0 R >> >> /Contents ${contentObj} 0 R >>\nendobj\n`
    );
  });

  const xrefOffset = byteLen;
  const totalObjs = nextObjStart + totalPages * 3;
  pushStr(`xref\n0 ${totalObjs}\n0000000000 65535 f \n`);
  for (let i = 1; i < totalObjs; i += 1) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);

  return new Blob(chunks, { type: 'application/pdf' });
}

export async function exportCollectorPdf({ pickups, metrics, collectorName, dateRangeLabel }) {
  const logo = await loadImage('/assets/lg.png');
  const W = 1190;
  const H = 1684;

  // Page 1: Header + Logo + Summary KPIs + Charts
  const c1 = document.createElement('canvas');
  c1.width = W;
  c1.height = H;
  const ctx = c1.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // Header band
  ctx.fillStyle = '#1e5a42';
  ctx.fillRect(0, 0, W, 170);

  if (logo) {
    const logoH = 104;
    const logoW = Math.round((logo.width / logo.height) * logoH);
    ctx.drawImage(logo, 52, 33, logoW, logoH);
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px system-ui, Segoe UI, Arial, sans-serif';
  ctx.fillText('Electrofine Collector Performance Report', 240, 74);
  ctx.font = '21px system-ui, Segoe UI, Arial, sans-serif';
  ctx.fillStyle = '#dcfce7';
  ctx.fillText(`Collector: ${collectorName}`, 240, 112);
  ctx.fillText(`Period: ${dateRangeLabel}   |   Generated: ${new Date().toLocaleString()}`, 240, 144);

  // Summary KPI Grid
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 26px system-ui, Segoe UI, Arial, sans-serif';
  ctx.fillText('Operational Summary', 52, 230);

  const kpis = [
    ['Assigned Pickups', String(metrics.totalPickups)],
    ['Completed Pickups', String(metrics.tripsCompleted)],
    ['Pending Pickups', String(metrics.pendingPickups)],
    ['Cancelled Pickups', String(metrics.cancelledPickups)],
    ['Weight Collected', `${metrics.weightCollectedKg} kg`],
    ['Distance Travelled', `${metrics.distanceTravelledKm} km`],
    ['Working Hours', `${metrics.workingHours} hrs`],
    ['Success Rate', `${metrics.successRate}%`],
  ];

  kpis.forEach(([label, val], idx) => {
    const col = idx % 4;
    const row = Math.floor(idx / 4);
    const x = 52 + col * 276;
    const y = 254 + row * 124;
    ctx.fillStyle = '#f4f8f5';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.fillRect(x, y, 256, 104);
    ctx.strokeRect(x, y, 256, 104);
    ctx.fillStyle = '#2c7a59';
    ctx.fillRect(x, y, 256, 6);

    ctx.fillStyle = '#475569';
    ctx.font = '600 18px system-ui, Segoe UI, Arial, sans-serif';
    ctx.fillText(label, x + 16, y + 38);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 30px system-ui, Segoe UI, Arial, sans-serif';
    ctx.fillText(val, x + 16, y + 82);
  });

  // Chart 1: Status Bar Chart
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px system-ui, Segoe UI, Arial, sans-serif';
  ctx.fillText('Pickups by Status', 52, 548);
  ctx.strokeStyle = '#e2e8f0';
  ctx.strokeRect(52, 566, 520, 320);

  const statusBars = [
    { label: 'Assigned', val: metrics.statusCounts.assigned, color: '#2563eb' },
    { label: 'Accepted', val: metrics.statusCounts.accepted, color: '#0e7c86' },
    { label: 'Transit', val: metrics.statusCounts.in_transit, color: '#d97706' },
    { label: 'Completed', val: metrics.statusCounts.completed, color: '#2c7a59' },
    { label: 'Cancelled', val: metrics.statusCounts.cancelled, color: '#dc2626' },
  ];
  const maxBar = Math.max(1, ...statusBars.map((b) => b.val));
  statusBars.forEach((b, idx) => {
    const bx = 88 + idx * 94;
    const maxH = 200;
    const bh = Math.round((b.val / maxBar) * maxH);
    const by = 824 - bh;
    ctx.fillStyle = b.color;
    ctx.fillRect(bx, by, 54, Math.max(4, bh));
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 18px system-ui, Segoe UI, Arial, sans-serif';
    ctx.fillText(String(b.val), bx + 18, by - 10);
    ctx.fillStyle = '#475569';
    ctx.font = '16px system-ui, Segoe UI, Arial, sans-serif';
    ctx.fillText(b.label, bx - 4, 858);
  });

  // Chart 2: Waste Category Pie Chart
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px system-ui, Segoe UI, Arial, sans-serif';
  ctx.fillText('Waste Category Distribution', 618, 548);
  ctx.strokeStyle = '#e2e8f0';
  ctx.strokeRect(618, 566, 520, 320);

  const wasteSlice = metrics.wasteBreakdown.slice(0, 5);
  const wasteTotal = wasteSlice.reduce((s, w) => s + w.count, 0) || 1;
  const pieColors = ['#2c7a59', '#0e7c86', '#2563eb', '#d97706', '#7c3aed'];
  let angle = -Math.PI / 2;
  wasteSlice.forEach((w, idx) => {
    const sliceAngle = (w.count / wasteTotal) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(748, 728);
    ctx.arc(748, 728, 96, angle, angle + sliceAngle);
    ctx.closePath();
    ctx.fillStyle = pieColors[idx % pieColors.length];
    ctx.fill();
    angle += sliceAngle;

    ctx.fillStyle = pieColors[idx % pieColors.length];
    ctx.fillRect(880, 626 + idx * 44, 18, 18);
    ctx.fillStyle = '#0f172a';
    ctx.font = '17px system-ui, Segoe UI, Arial, sans-serif';
    ctx.fillText(`${String(w.category).slice(0, 16)} (${w.count})`, 908, 642 + idx * 44);
  });

  // Pickup Statistics Table Preview
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px system-ui, Segoe UI, Arial, sans-serif';
  ctx.fillText('Pickup Statistics & Records', 52, 940);

  const tableCols = [52, 152, 372, 572, 712, 952];
  const tableHeaders = ['ID', 'Customer', 'Waste Type', 'Weight', 'Address', 'Status'];
  ctx.fillStyle = '#1e5a42';
  ctx.fillRect(52, 960, 1086, 44);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px system-ui, Segoe UI, Arial, sans-serif';
  tableHeaders.forEach((h, idx) => ctx.fillText(h, tableCols[idx] + 10, 988));

  const visibleRows = pickups.slice(0, 12);
  visibleRows.forEach((p, idx) => {
    const ry = 1004 + idx * 48;
    ctx.fillStyle = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
    ctx.fillRect(52, ry, 1086, 48);
    ctx.strokeStyle = '#e2e8f0';
    ctx.strokeRect(52, ry, 1086, 48);

    ctx.fillStyle = '#0f172a';
    ctx.font = '16px system-ui, Segoe UI, Arial, sans-serif';
    ctx.fillText(`#${p.request_id}`, tableCols[0] + 10, ry + 30);
    ctx.fillText(String(p.name || '—').slice(0, 18), tableCols[1] + 10, ry + 30);
    ctx.fillText(String(p.waste_type || '—').slice(0, 16), tableCols[2] + 10, ry + 30);
    ctx.fillText(`${Number(p.quantity || 0).toFixed(2)} kg`, tableCols[3] + 10, ry + 30);
    ctx.fillText(String(p.address || '—').slice(0, 22), tableCols[4] + 10, ry + 30);
    ctx.fillText(String(p.status || '—').toUpperCase(), tableCols[5] + 10, ry + 30);
  });

  ctx.fillStyle = '#64748b';
  ctx.font = '16px system-ui, Segoe UI, Arial, sans-serif';
  ctx.fillText(
    `Electrofine Recycling Pvt. Ltd. • Official Collector Operations Report • Showing ${visibleRows.length} of ${pickups.length} records`,
    52,
    1635
  );

  const dataUrl = c1.toDataURL('image/jpeg', 0.9);
  const jpegBase64 = dataUrl.split(',')[1];
  const pdfBlob = buildPdfFromJpegPages([
    { width: W, height: H, jpegBytes: base64ToUint8Array(jpegBase64) },
  ]);

  triggerDownload(pdfBlob, `electrofine-collector-report-${new Date().toISOString().slice(0, 10)}.pdf`);
}
