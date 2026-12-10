/**
 * Coretax Bulk Downloader v2.0.0 - All-in-One Content Script (8 Modul)
 * Mendukung: Faktur Masukan, Faktur Keluaran, BPPU, BP21, BP26, BP A1, BP A2, SPT
 * Selektor Presisi: .pi.pi-file-pdf (p-button-icon pi pi-file-pdf & pi pi-file-pdf ng-star-inserted)
 * Create By Miko Yakob Pontoh
 */
(() => {
  if (window.__CORETAX_ALLINONE_LOADED__) return;
  window.__CORETAX_ALLINONE_LOADED__ = true;

  const CORETAX_BASE_URL = 'https://coretaxdjp.pajak.go.id/';

  const MODULES = {
    faktur_masukan:  { id: 'faktur_masukan',  name: 'Faktur Pajak Masukan',  category: 'e-Faktur', catKey: 'efaktur', idLabel: 'NPWP Penjual' },
    faktur_keluaran: { id: 'faktur_keluaran', name: 'Faktur Pajak Keluaran', category: 'e-Faktur', catKey: 'efaktur', idLabel: 'NPWP Pembeli' },
    bppu:            { id: 'bppu',            name: 'BPPU',                  category: 'e-Bupot',  catKey: 'ebupot',  idLabel: 'WP' },
    bp21:            { id: 'bp21',            name: 'BP21',                  category: 'e-Bupot',  catKey: 'ebupot',  idLabel: 'NPWP/NIK' },
    bp26:            { id: 'bp26',            name: 'BP26',                  category: 'e-Bupot',  catKey: 'ebupot',  idLabel: 'TIN/ID' },
    bpa1:            { id: 'bpa1',            name: 'BP A1',                 category: 'e-Bupot',  catKey: 'ebupot',  idLabel: 'NPWP/NIK' },
    bpa2:            { id: 'bpa2',            name: 'BP A2',                 category: 'e-Bupot',  catKey: 'ebupot',  idLabel: 'NPWP/NIK' },
    spt:             { id: 'spt',             name: 'SPT',                   category: 'SPT',      catKey: 'spt',     idLabel: 'BPE/ID' },
    general:         { id: 'general',         name: 'Dokumen Coretax',       category: 'Umum',     catKey: 'general', idLabel: 'ID' }
  };

  let scannedRows = [];
  let isDownloading = false;
  let stopRequested = false;
  let searchKeyword = '';
  let manualModuleId = 'auto';
  let activeModule = MODULES.general;

  function isValidCoretaxPage() {
    return window.location.href.startsWith(CORETAX_BASE_URL);
  }

  /**
   * Auto-Detect jenis halaman Coretax dari URL, Breadcrumb, Heading, dan Kolom Tabel
   */
  function detectActiveModule(tableEl) {
    if (manualModuleId !== 'auto' && MODULES[manualModuleId]) {
      return { ...MODULES[manualModuleId], isManual: true };
    }

    const urlStr = (window.location.href || '').toUpperCase();
    const headingNodes = document.querySelectorAll('h1, h2, h3, .p-breadcrumb, nav[aria-label*="breadcrumb"], [class*="breadcrumb"], [class*="page-title"], [class*="header-title"]');
    const headingText = Array.from(headingNodes).map(n => (n.innerText || '').toUpperCase()).join(' | ');
    const thText = tableEl
      ? Array.from(tableEl.querySelectorAll('thead th')).map(th => (th.innerText || '').toUpperCase()).join(' | ')
      : '';
    const ctx = `${urlStr} || ${headingText} || ${thText}`;

    let detected = MODULES.general;

    // 1. e-Faktur
    if (/PAJAK\s*MASUKAN|INPUT\s*TAX|FAKTUR\s*MASUKAN|TAX-INVOICE\/INPUT|INBOUND/.test(ctx)) {
      detected = MODULES.faktur_masukan;
    } else if (/PAJAK\s*KELUARAN|OUTPUT\s*TAX|FAKTUR\s*KELUARAN|TAX-INVOICE\/OUTPUT|OUTBOUND/.test(ctx)) {
      detected = MODULES.faktur_keluaran;
    }
    // 2. e-Bupot (cek spesifik BP A1 / BP A2 / BP26 / BP21 sebelum BPPU)
    else if (/BP\s*A1|BPA1|1721-?A1/.test(ctx)) {
      detected = MODULES.bpa1;
    } else if (/BP\s*A2|BPA2|1721-?A2/.test(ctx)) {
      detected = MODULES.bpa2;
    } else if (/BP\s*26|BP26|PASAL\s*26|EBUPOT.*26/.test(ctx)) {
      detected = MODULES.bp26;
    } else if (/BP\s*21|BP21|PASAL\s*21|EBUPOT.*21/.test(ctx)) {
      detected = MODULES.bp21;
    } else if (/BPPU|BPU|UNIFIKASI|EBUPOT/.test(ctx)) {
      detected = MODULES.bppu;
    }
    // 3. SPT
    else if (/\bSPT\b|SURAT\s*PEMBERITAHUAN|TAX-RETURN|TAXRETURN|SPT\s*DILAPORKAN/.test(ctx)) {
      detected = MODULES.spt;
    }
    // 4. Fallback via nama kolom khas
    else if (/NOMOR\s*FAKTUR|NSFP/.test(thText)) {
      detected = /PENJUAL/.test(thText) ? MODULES.faktur_masukan : MODULES.faktur_keluaran;
    } else if (/JENIS\s*SPT|TANDA\s*TERIMA|MODEL\s*SPT/.test(thText)) {
      detected = MODULES.spt;
    } else if (/NOMOR\s*PEMOTONGAN/.test(thText)) {
      detected = MODULES.bppu;
    }

    return { ...detected, isManual: false };
  }

  /**
   * Cari tombol PDF secara presisi di dalam baris <tr>
   * Mendukung:
   * - class="p-button-icon pi pi-file-pdf" (Faktur Masukan, Faktur Keluaran, SPT)
   * - class="pi pi-file-pdf ng-star-inserted" (BPPU, BP21, BP26, BP A1, BP A2)
   */
  function findRedPdfButton(tr) {
    if (!tr) return null;

    const pdfIcon = tr.querySelector('.pi.pi-file-pdf, .pi-file-pdf');
    if (pdfIcon) {
      return pdfIcon.closest('button, a, [role="button"]') || pdfIcon;
    }

    const candidates = Array.from(tr.querySelectorAll('button, a, [role="button"]'));
    for (const btn of candidates) {
      const html = (btn.innerHTML || '').toLowerCase();
      const cls = (btn.className || '').toString().toLowerCase();
      if (html.includes('pi-file-pdf') || cls.includes('pi-file-pdf')) {
        return btn;
      }
    }
    return null;
  }

  function mapTableHeaders(table, modId) {
    const map = {};
    const ths = Array.from(table.querySelectorAll('thead tr:first-child th'));

    ths.forEach((th, idx) => {
      const txt = (th.innerText || '').replace(/\s+/g, ' ').trim().toUpperCase();
      if (!txt) return;

      // Primary Number / Title
      if (map.primary === undefined && (
        txt.includes('NOMOR FAKTUR') || txt.includes('NO FAKTUR') || txt.includes('NSFP') ||
        txt.includes('NOMOR PEMOTONGAN') || txt.includes('NOMOR BUKTI POTONG') || txt.includes('NO BUKTI') ||
        txt.includes('JENIS SPT') || txt.includes('JENIS PAJAK SPT')
      )) {
        map.primary = idx;
      }

      // Subject / Name
      if (modId === 'faktur_masukan' && txt.includes('NAMA PENJUAL')) map.nama = idx;
      else if (modId === 'faktur_keluaran' && (txt.includes('NAMA PEMBELI') || txt.includes('NAMA LAWAN'))) map.nama = idx;
      else if (modId === 'spt' && (txt.includes('MODEL') || txt.includes('TIPE SPT') || txt.includes('PEMBETULAN'))) map.nama = idx;
      else if (map.nama === undefined && (
        txt === 'NAMA' || txt.startsWith('NAMA ') ||
        (txt.includes('NAMA') && !txt.includes('ORGANISASI') && !txt.includes('OBJEK') && !txt.includes('UNIT'))
      )) {
        map.nama = idx;
      }

      // Identity Code (NPWP / NIK / Identitas WP / BPE)
      if (modId === 'faktur_masukan' && (txt.includes('NPWP PENJUAL') || txt.includes('TIN PENJUAL'))) map.identitas = idx;
      else if (modId === 'faktur_keluaran' && (txt.includes('NPWP PEMBELI') || txt.includes('NPWP LAWAN'))) map.identitas = idx;
      else if (modId === 'spt' && (txt.includes('TANDA TERIMA') || txt.includes('BPE') || txt.includes('NOMOR SPT') || txt.includes('NO. TANDA'))) map.identitas = idx;
      else if (map.identitas === undefined && (
        txt.includes('IDENTITAS WP') || txt.includes('NPWP') || txt.includes('NIK') || txt.includes('TIN')
      )) {
        map.identitas = idx;
      }

      // Masa / Tahun / Tanggal
      if (txt.includes('BULAN') || txt === 'MASA PAJAK' || txt.includes('MASA PAJAK (BULAN)') || txt.includes('MASA PEROLEHAN')) {
        if (map.bulan === undefined) map.bulan = idx;
      }
      if (txt.includes('TAHUN')) {
        if (map.tahun === undefined) map.tahun = idx;
      }
      if (txt.includes('TANGGAL FAKTUR') || txt.includes('TGL FAKTUR') || txt.includes('TANGGAL LAPOR') || txt.includes('TANGGAL PENYAMPAIAN')) {
        if (map.tanggal === undefined) map.tanggal = idx;
      }

      // Extra Meta: Jenis Pajak, Kode Objek, PPN, Status
      if (txt.includes('JENIS PAJAK') && map.jenis === undefined) map.jenis = idx;
      if (txt.includes('KODE OBJEK') && map.objek === undefined) map.objek = idx;
      if ((txt === 'PPN' || txt.includes('PPN (RP)') || txt.includes('JUMLAH PPN')) && map.ppn === undefined) map.ppn = idx;
      if ((txt === 'STATUS' || txt.includes('STATUS FAKTUR') || txt.includes('STATUS SPT')) && !txt.includes('TANDA TANGAN') && map.statusCol === undefined) {
        map.statusCol = idx;
      }
    });

    return map;
  }

  function scanActivePageRows() {
    clearHighlights();

    if (!isValidCoretaxPage()) {
      scannedRows = [];
      activeModule = detectActiveModule(null);
      renderSidebarList();
      return { rows: [], module: activeModule };
    }

    const tables = Array.from(document.querySelectorAll('table'));
    let bestRows = [];
    let bestTable = null;

    for (const table of tables) {
      const rows = Array.from(table.querySelectorAll('tbody tr'));
      const validRows = rows.filter(tr => {
        const tds = tr.querySelectorAll('td');
        if (tds.length < 3) return false;
        if (tr.querySelector('input[type="text"], input[type="search"]')) return false;
        return !!findRedPdfButton(tr);
      });
      if (validRows.length > bestRows.length) {
        bestRows = validRows;
        bestTable = table;
      }
    }

    activeModule = detectActiveModule(bestTable);
    const headerMap = bestTable ? mapTableHeaders(bestTable, activeModule.id) : {};

    scannedRows = bestRows.map((tr, index) => {
      const tds = Array.from(tr.querySelectorAll('td'));
      const pdfBtn = findRedPdfButton(tr);
      const nativeCheckbox = tr.querySelector('input[type="checkbox"], .p-checkbox-box[aria-checked="true"]');
      const nativeChecked = nativeCheckbox
        ? (nativeCheckbox.checked === true || nativeCheckbox.getAttribute('aria-checked') === 'true')
        : false;

      const getText = (idx) => (idx !== undefined && tds[idx]) ? tds[idx].innerText.replace(/\s+/g, ' ').trim() : '';

      let nomor = getText(headerMap.primary);
      if (!nomor) {
        for (const td of tds) {
          const t = (td.innerText || '').trim();
          if (/^\d{3}\.\d{3}-\d{2}\.\d{8}$/.test(t) || (/^[A-Z0-9\-\.]{7,20}$/.test(t) && /[0-9]/.test(t))) {
            nomor = t;
            break;
          }
        }
      }

      const nama = getText(headerMap.nama);
      const wp = getText(headerMap.identitas);
      const masaParts = [getText(headerMap.bulan), getText(headerMap.tahun)].filter(Boolean);
      const masa = masaParts.length ? masaParts.join(' ') : getText(headerMap.tanggal);
      const jenis = getText(headerMap.jenis);
      const objek = getText(headerMap.objek);
      const ppn = getText(headerMap.ppn);
      const statusCol = getText(headerMap.statusCol);

      // Rangkai baris meta sesuai tipe dokumen
      const metaParts = [];
      if (masa) metaParts.push(masa);
      if (activeModule.catKey === 'efaktur') {
        if (ppn) metaParts.push(`PPN: ${ppn}`);
        if (statusCol) metaParts.push(statusCol);
      } else if (activeModule.catKey === 'spt') {
        if (statusCol) metaParts.push(statusCol);
        if (headerMap.tanggal !== undefined && getText(headerMap.tanggal) && getText(headerMap.tanggal) !== masa) {
          metaParts.push(getText(headerMap.tanggal));
        }
      } else {
        if (jenis) metaParts.push(jenis);
        if (objek) metaParts.push(objek);
        if (!jenis && statusCol) metaParts.push(statusCol);
      }

      return {
        id: index,
        nomor: nomor || `Dokumen #${index + 1}`,
        nama: nama || '-',
        wp: wp || '-',
        idLabel: activeModule.idLabel || 'ID',
        meta: metaParts.join(' • ') || activeModule.name,
        checked: true,
        nativeChecked,
        status: 'pending',
        trEl: tr,
        btnEl: pdfBtn
      };
    });

    updateContextUI();
    renderSidebarList();
    return { rows: serializeRows(), module: activeModule };
  }

  function serializeRows() {
    return scannedRows.map(({ trEl, btnEl, ...rest }) => ({
      ...rest,
      hasButton: !!btnEl
    }));
  }

  function clearHighlights() {
    document.querySelectorAll('.cbppu-highlight-btn').forEach(el => el.classList.remove('cbppu-highlight-btn'));
  }

  function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async function startBulkDownload(selectedIds, delayMs = 1500) {
    if (isDownloading || !isValidCoretaxPage()) return;
    const targets = scannedRows.filter(r => selectedIds.includes(r.id) && r.btnEl);
    if (!targets.length) return;

    isDownloading = true;
    stopRequested = false;
    updateSidebarControls();

    let completed = 0;
    for (const item of targets) {
      if (stopRequested) break;

      item.status = 'downloading';
      if (item.trEl) {
        item.trEl.classList.add('cbppu-downloading-row');
        item.trEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      if (item.btnEl) item.btnEl.classList.add('cbppu-highlight-btn');
      renderSidebarList();
      broadcastProgress(completed, targets.length, item.nomor);

      try {
        item.btnEl.click();
        item.status = 'done';
        completed++;
      } catch (err) {
        console.error('[Coretax Bulk] Gagal klik tombol PDF:', err);
        item.status = 'error';
      }

      if (item.trEl) {
        item.trEl.classList.remove('cbppu-downloading-row');
        item.trEl.classList.add('cbppu-done-row');
      }
      renderSidebarList();
      broadcastProgress(completed, targets.length, item.nomor);

      await sleep(delayMs);
      if (item.btnEl) item.btnEl.classList.remove('cbppu-highlight-btn');
    }

    isDownloading = false;
    stopRequested = false;
    updateSidebarControls();
    broadcastProgress(completed, targets.length, 'Selesai', true);
  }

  function broadcastProgress(done, total, currentNomor, finished = false) {
    try {
      chrome.runtime.sendMessage({
        type: 'BPPU_PROGRESS',
        done,
        total,
        currentNomor,
        finished,
        module: activeModule,
        rows: serializeRows()
      });
    } catch (e) {}
  }

  // =========================================================================
  // ACTIVE PANEL SIDEBAR UI + CONTEXT BAR + CREATOR INFO MODAL
  // =========================================================================
  function updateContextUI() {
    const bar = document.getElementById('cbppu-ctx-bar');
    const modeLbl = document.getElementById('cbppu-ctx-mode');
    const titleLbl = document.getElementById('cbppu-ctx-title');
    const dotEl = document.getElementById('cbppu-ctx-dot');
    if (!bar || !modeLbl || !titleLbl) return;

    bar.className = `cbppu-context-bar cat-${activeModule.catKey || 'general'}`;
    const dotColors = { efaktur: '#2563eb', ebupot: '#4338ca', spt: '#059669', general: '#64748b' };
    if (dotEl) dotEl.style.background = dotColors[activeModule.catKey] || '#64748b';

    modeLbl.style.color = dotColors[activeModule.catKey] || '#475569';
    modeLbl.textContent = `${activeModule.isManual ? 'MODE MANUAL' : 'TERDETEKSI OTOMATIS'} • ${(activeModule.category || 'UMUM').toUpperCase()}`;
    titleLbl.textContent = activeModule.name;

    const menuEl = document.getElementById('cbppu-mod-menu');
    if (menuEl) {
      menuEl.querySelectorAll('.cbppu-mod-opt').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.mod === manualModuleId);
      });
    }
  }

  function injectActiveSidebarUI() {
    if (document.getElementById('cbppu-panel')) return;

    const handle = document.createElement('button');
    handle.id = 'cbppu-sidebar-handle';
    handle.title = 'Buka / Tutup Panel Sidebar Coretax';
    handle.innerHTML = '&#128196; CORETAX SIDEBAR';
    document.body.appendChild(handle);

    const extIconUrl = (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL)
      ? chrome.runtime.getURL('icons/icon48.png') : '';
    const qrisIconUrl = (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL)
      ? chrome.runtime.getURL('icons/qris-donasi.png') : '';

    const moduleMenuHtml = `
      <button class="cbppu-mod-opt active" data-mod="auto"><span>&#10024; Deteksi Otomatis Halaman</span><span style="font-size:10px;opacity:0.7;">Auto</span></button>
      <div style="font-size:10px;font-weight:700;color:#2563eb;padding:5px 8px 2px;text-transform:uppercase;">e-Faktur</div>
      <button class="cbppu-mod-opt" data-mod="faktur_masukan"><span>1. Faktur Pajak Masukan</span></button>
      <button class="cbppu-mod-opt" data-mod="faktur_keluaran"><span>2. Faktur Pajak Keluaran</span></button>
      <div style="font-size:10px;font-weight:700;color:#4338ca;padding:5px 8px 2px;text-transform:uppercase;">e-Bupot</div>
      <button class="cbppu-mod-opt" data-mod="bppu"><span>3. BPPU</span></button>
      <button class="cbppu-mod-opt" data-mod="bp21"><span>4. BP21</span></button>
      <button class="cbppu-mod-opt" data-mod="bp26"><span>5. BP26</span></button>
      <button class="cbppu-mod-opt" data-mod="bpa1"><span>6. BP A1</span></button>
      <button class="cbppu-mod-opt" data-mod="bpa2"><span>7. BP A2</span></button>
      <div style="font-size:10px;font-weight:700;color:#059669;padding:5px 8px 2px;text-transform:uppercase;">SPT</div>
      <button class="cbppu-mod-opt" data-mod="spt"><span>8. SPT</span></button>
    `;

    const panel = document.createElement('aside');
    panel.id = 'cbppu-panel';
    panel.innerHTML = `
      <div class="cbppu-header">
        <div style="display:flex;align-items:center;gap:10px;">
          ${extIconUrl ? `<img src="${extIconUrl}" alt="Icon" style="width:32px;height:32px;border-radius:8px;background:#fff;padding:2px;flex-shrink:0;" />` : ''}
          <div>
            <div style="font-weight:700;font-size:14px;display:flex;align-items:center;gap:6px;">
              <span>Coretax Bulk Downloader</span>
              <span style="width:8px;height:8px;border-radius:50%;background:#34d399;display:inline-block;"></span>
            </div>
            <div style="font-size:10.5px;color:#cbd5e1;">e-Faktur &bull; e-Bupot &bull; SPT</div>
          </div>
        </div>
        <button id="cbppu-close" title="Sembunyikan Sidebar" style="background:rgba(255,255,255,0.12);border:none;color:#fff;width:28px;height:28px;border-radius:8px;font-size:16px;cursor:pointer;">&raquo;</button>
      </div>
      <div class="cbppu-body">
        <div id="cbppu-url-error" class="cbppu-error-box">
          <strong>Halaman Tidak Sesuai!</strong><br/>
          Sidebar ini hanya dapat digunakan saat mengakses <b>https://coretaxdjp.pajak.go.id/</b>.
        </div>

        <div id="cbppu-ctx-bar" class="cbppu-context-bar cat-general">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <div style="min-width:0;">
              <div style="display:flex;align-items:center;gap:5px;">
                <span id="cbppu-ctx-dot" style="width:7px;height:7px;border-radius:50%;background:#64748b;display:inline-block;"></span>
                <span id="cbppu-ctx-mode" style="font-size:10px;font-weight:800;letter-spacing:0.4px;color:#475569;">TERDETEKSI OTOMATIS</span>
              </div>
              <div id="cbppu-ctx-title" style="font-size:12.5px;font-weight:800;color:#0f172a;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Siap Memindai Coretax</div>
            </div>
            <button id="cbppu-mod-toggle" style="background:#fff;border:1px solid #cbd5e1;border-radius:7px;padding:4px 8px;font-size:10.5px;font-weight:700;color:#334155;cursor:pointer;flex-shrink:0;">8 Modul &#9662;</button>
          </div>
          <div id="cbppu-mod-menu" class="cbppu-mod-menu">${moduleMenuHtml}</div>
        </div>

        <button id="cbppu-scan" class="cbppu-btn cbppu-btn-primary" style="width:100%;">Scan Halaman Aktif</button>
        <input id="cbppu-search" class="cbppu-search" type="text" placeholder="Cari Nomor / Nama / NPWP / Masa..." />
        <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px;">
          <label style="display:flex;align-items:center;gap:6px;font-weight:600;cursor:pointer;">
            <input type="checkbox" id="cbppu-all" checked />
            <span>Pilih Semua (<span id="cbppu-cnt">0/0</span>)</span>
          </label>
          <select id="cbppu-delay" style="font-size:11px;padding:4px 6px;border-radius:6px;border:1px solid #cbd5e1;">
            <option value="800">Jeda 0.8 dtk</option>
            <option value="1500" selected>Jeda 1.5 dtk</option>
            <option value="2500">Jeda 2.5 dtk</option>
          </select>
        </div>
        <div id="cbppu-list" class="cbppu-list">
          <div style="padding:22px;text-align:center;color:#64748b;font-size:12px;">
            Buka halaman <b>Faktur Pajak</b>, <b>e-Bupot</b>, atau <b>SPT</b> di Coretax lalu klik <b>Scan Halaman Aktif</b>.
          </div>
        </div>
        <div style="display:flex;gap:8px;">
          <button id="cbppu-go" class="cbppu-btn cbppu-btn-danger" style="flex:1;" disabled>Download Massal</button>
          <button id="cbppu-stop" class="cbppu-btn cbppu-btn-warn" style="display:none;">Stop</button>
        </div>
      </div>
      <div class="cbppu-footer">
        <span style="color:#64748b;">v2.0.0</span>
        <button id="cbppu-credit-btn" class="cbppu-credit-btn">About Us</button>
      </div>
    `;
    document.body.appendChild(panel);

    const modal = document.createElement('div');
    modal.id = 'cbppu-info-modal';
    modal.innerHTML = `
      <div class="cbppu-modal-card">
        <div class="cbppu-header">
          <div>
            <div style="font-weight:700;font-size:14px;">Informasi Aplikasi &amp; Pencipta</div>
            <div style="font-size:11px;opacity:0.85;">Coretax Bulk Downloader (8 Modul)</div>
          </div>
          <button id="cbppu-modal-x" style="background:none;border:none;color:#fff;font-size:20px;cursor:pointer;">&times;</button>
        </div>
        <div style="padding:16px;font-size:12px;line-height:1.6;color:#334155;overflow-y:auto;">
          <div class="cbppu-modal-grid">
            <div style="display:flex;flex-direction:column;gap:10px;">
              <div style="background:#eef2ff;border:1px solid #c7d2fe;border-radius:10px;padding:12px;text-align:center;">
                <div style="font-size:10px;font-weight:700;color:#4f46e5;text-transform:uppercase;letter-spacing:0.6px;">Developer</div>
                <div style="font-size:15px;font-weight:800;color:#0f172a;margin-top:2px;line-height:1.4;">
                  Create By<br/>
                  <a href="https://www.facebook.com/mikoyakobpontoh" target="_blank" rel="noopener noreferrer" style="color:#4338ca;text-decoration:underline;">Miko Yakob Pontoh</a>
                </div>
              </div>
              <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;flex:1;">
                <p style="margin-bottom:8px;"><b>Versi:</b> 2.0.0</p>
                <p style="margin:0;"><b>Deskripsi:</b> Tools Chrome Extension All-in-One untuk memindai baris halaman aktif Coretax (Faktur Pajak Masukan/Keluaran, BPPU, BP21, BP26, BP A1, BP A2, dan SPT), memilih data dengan Checkbox, serta melakukan Download Massal.</p>
              </div>
            </div>
            <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:12px;text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center;">
              <div style="font-size:12px;font-weight:800;color:#78350f;margin-bottom:3px;">&#9749; Dukung &amp; Donasi</div>
              <div style="font-size:10px;color:#92400e;margin-bottom:8px;">Scan QRIS untuk donasi sukarela:</div>
              <div style="display:inline-block;background:#ffffff;border:1px solid #fcd34d;border-radius:10px;padding:6px;">
                ${qrisIconUrl ? `<img src="${qrisIconUrl}" alt="QRIS Donasi Sheenicy Comp" style="width:155px;height:155px;display:block;object-fit:contain;" />` : ''}
              </div>
              <div style="font-size:11px;font-weight:700;color:#0f172a;margin-top:6px;">Sheenicy Comp</div>
              <div style="font-size:10px;color:#64748b;font-family:monospace;">NMID: ID1023266716829</div>
            </div>
          </div>
          <div style="text-align:right;margin-top:14px;padding-top:10px;border-top:1px solid #f1f5f9;">
            <button id="cbppu-modal-close" class="cbppu-btn cbppu-btn-primary">Tutup Informasi</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    if (!isValidCoretaxPage()) {
      panel.querySelector('#cbppu-url-error').classList.add('cbppu-show');
      panel.querySelector('#cbppu-scan').disabled = true;
    }

    const toggleSidebar = (forceOpen) => {
      const isOpen = typeof forceOpen === 'boolean' ? forceOpen : !panel.classList.contains('cbppu-open');
      panel.classList.toggle('cbppu-open', isOpen);
      handle.classList.toggle('cbppu-handle-shifted', isOpen);
      if (isOpen) {
        activeModule = detectActiveModule(document.querySelector('table'));
        updateContextUI();
      }
    };

    handle.addEventListener('click', () => toggleSidebar());
    panel.querySelector('#cbppu-close').addEventListener('click', () => toggleSidebar(false));
    panel.querySelector('#cbppu-scan').addEventListener('click', () => scanActivePageRows());

    const modToggle = panel.querySelector('#cbppu-mod-toggle');
    const modMenu = panel.querySelector('#cbppu-mod-menu');
    modToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      modMenu.classList.toggle('cbppu-show');
    });
    modMenu.querySelectorAll('.cbppu-mod-opt').forEach(btn => {
      btn.addEventListener('click', () => {
        manualModuleId = btn.dataset.mod;
        modMenu.classList.remove('cbppu-show');
        scanActivePageRows();
      });
    });
    document.addEventListener('click', () => modMenu.classList.remove('cbppu-show'));

    panel.querySelector('#cbppu-search').addEventListener('input', (e) => {
      searchKeyword = (e.target.value || '').trim().toLowerCase();
      renderSidebarList();
    });

    panel.querySelector('#cbppu-all').addEventListener('change', (e) => {
      scannedRows.forEach(r => r.checked = e.target.checked);
      renderSidebarList();
    });

    panel.querySelector('#cbppu-go').addEventListener('click', () => {
      const ids = scannedRows.filter(r => r.checked).map(r => r.id);
      const delay = parseInt(panel.querySelector('#cbppu-delay').value, 10) || 1500;
      startBulkDownload(ids, delay);
    });

    panel.querySelector('#cbppu-stop').addEventListener('click', () => { stopRequested = true; });

    const openModal = () => modal.classList.add('cbppu-modal-open');
    const closeModal = () => modal.classList.remove('cbppu-modal-open');
    panel.querySelector('#cbppu-credit-btn').addEventListener('click', openModal);
    modal.querySelector('#cbppu-modal-x').addEventListener('click', closeModal);
    modal.querySelector('#cbppu-modal-close').addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

    activeModule = detectActiveModule(document.querySelector('table'));
    updateContextUI();
  }

  function renderSidebarList() {
    const listEl = document.getElementById('cbppu-list');
    const cntEl = document.getElementById('cbppu-cnt');
    const allEl = document.getElementById('cbppu-all');
    if (!listEl) return;

    const filtered = scannedRows.filter(r =>
      !searchKeyword ||
      r.nomor.toLowerCase().includes(searchKeyword) ||
      (r.nama && r.nama.toLowerCase().includes(searchKeyword)) ||
      (r.wp && r.wp.toLowerCase().includes(searchKeyword)) ||
      (r.meta && r.meta.toLowerCase().includes(searchKeyword))
    );

    if (!scannedRows.length) {
      listEl.innerHTML = '<div style="padding:18px;text-align:center;color:#64748b;font-size:12px;">Belum ada dokumen PDF terdeteksi pada tabel halaman aktif.</div>';
      if (cntEl) cntEl.textContent = '0/0';
      updateSidebarControls();
      return;
    }

    const selected = scannedRows.filter(r => r.checked).length;
    if (cntEl) cntEl.textContent = `${selected}/${scannedRows.length}`;
    if (allEl) allEl.checked = selected === scannedRows.length && scannedRows.length > 0;

    if (!filtered.length) {
      listEl.innerHTML = '<div style="padding:18px;text-align:center;color:#64748b;font-size:12px;">Tidak ada baris yang cocok dengan pencarian.</div>';
      updateSidebarControls();
      return;
    }

    listEl.innerHTML = filtered.map(r => {
      const badgeColor =
        r.status === 'done' ? 'background:#dcfce7;color:#166534;' :
        r.status === 'downloading' ? 'background:#fef3c7;color:#92400e;' :
        r.status === 'error' ? 'background:#fee2e2;color:#991b1b;' :
        'background:#f1f5f9;color:#475569;';
      const badgeLabel =
        r.status === 'done' ? 'Selesai' :
        r.status === 'downloading' ? 'Unduh...' :
        r.status === 'error' ? 'Gagal' : 'Siap';

      return `
        <label class="cbppu-item" style="cursor:pointer;">
          <input type="checkbox" class="cbppu-row-cb" data-id="${r.id}" ${r.checked ? 'checked' : ''} ${isDownloading ? 'disabled' : ''} />
          <div style="flex:1;min-width:0;">
            <div style="font-weight:700;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${r.nomor}</div>
            <div style="font-size:11px;font-weight:600;color:#1e293b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px;" title="${r.nama}">${r.nama}</div>
            <div style="font-size:10px;color:#475569;font-family:monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${r.idLabel}: ${r.wp}</div>
            <div style="font-size:10px;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${r.meta}</div>
          </div>
          <span class="cbppu-badge" style="${badgeColor}">${badgeLabel}</span>
        </label>
      `;
    }).join('');

    listEl.querySelectorAll('.cbppu-row-cb').forEach(cb => {
      cb.addEventListener('change', (e) => {
        const id = parseInt(e.target.dataset.id, 10);
        const row = scannedRows.find(x => x.id === id);
        if (row) row.checked = e.target.checked;
        renderSidebarList();
      });
    });

    updateSidebarControls();
  }

  function updateSidebarControls() {
    const goBtn = document.getElementById('cbppu-go');
    const stopBtn = document.getElementById('cbppu-stop');
    if (!goBtn || !stopBtn) return;

    const selected = scannedRows.filter(r => r.checked).length;
    goBtn.disabled = isDownloading || selected === 0 || !isValidCoretaxPage();
    goBtn.textContent = isDownloading ? 'Sedang Mengunduh...' : `Download Massal (${selected})`;
    stopBtn.style.display = isDownloading ? 'inline-block' : 'none';
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === 'SCAN_ROWS') {
      if (msg.moduleOverride !== undefined) manualModuleId = msg.moduleOverride;
      const result = scanActivePageRows();
      sendResponse({ ok: true, rows: result.rows, module: result.module, isDownloading });
    } else if (msg.type === 'SET_MODULE') {
      manualModuleId = msg.moduleOverride || 'auto';
      const result = scanActivePageRows();
      sendResponse({ ok: true, rows: result.rows, module: result.module, isDownloading });
    } else if (msg.type === 'START_DOWNLOAD') {
      startBulkDownload(msg.selectedIds || [], msg.delayMs || 1500);
      sendResponse({ ok: true });
    } else if (msg.type === 'STOP_DOWNLOAD') {
      stopRequested = true;
      sendResponse({ ok: true });
    } else if (msg.type === 'GET_STATE') {
      activeModule = detectActiveModule(document.querySelector('table'));
      updateContextUI();
      sendResponse({ ok: true, rows: serializeRows(), module: activeModule, isDownloading });
    }
    return true;
  });

  injectActiveSidebarUI();
})();
