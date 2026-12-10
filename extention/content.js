/**
 * Coretax Bulk Downloader v2.1.0 - All-in-One Content Script (8 Modul + Notif Update)
 * Mendukung: Faktur Masukan, Faktur Keluaran, BPPU, BP21, BP26, BP A1, BP A2, SPT
 * Repo Auto-Update: https://github.com/MYPo008/coretax-bulk-downloader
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
  let downloadMode = null; // 'individual' | 'zip' | null
  let stopRequested = false;
  let searchKeyword = '';
  let manualModuleId = 'auto';
  let activeModule = MODULES.general;

  function isValidCoretaxPage() {
    return window.location.href.startsWith(CORETAX_BASE_URL);
  }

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

    if (/PAJAK\s*MASUKAN|INPUT\s*TAX|FAKTUR\s*MASUKAN|TAX-INVOICE\/INPUT|INBOUND/.test(ctx)) {
      detected = MODULES.faktur_masukan;
    } else if (/PAJAK\s*KELUARAN|OUTPUT\s*TAX|FAKTUR\s*KELUARAN|TAX-INVOICE\/OUTPUT|OUTBOUND/.test(ctx)) {
      detected = MODULES.faktur_keluaran;
    } else if (/BP\s*A1|BPA1|1721-?A1/.test(ctx)) {
      detected = MODULES.bpa1;
    } else if (/BP\s*A2|BPA2|1721-?A2/.test(ctx)) {
      detected = MODULES.bpa2;
    } else if (/BP\s*26|BP26|PASAL\s*26|EBUPOT.*26/.test(ctx)) {
      detected = MODULES.bp26;
    } else if (/BP\s*21|BP21|PASAL\s*21|EBUPOT.*21/.test(ctx)) {
      detected = MODULES.bp21;
    } else if (/BPPU|BPU|UNIFIKASI|EBUPOT/.test(ctx)) {
      detected = MODULES.bppu;
    } else if (/\bSPT\b|SURAT\s*PEMBERITAHUAN|TAX-RETURN|TAXRETURN|SPT\s*DILAPORKAN/.test(ctx)) {
      detected = MODULES.spt;
    } else if (/NOMOR\s*FAKTUR|NSFP/.test(thText)) {
      detected = /PENJUAL/.test(thText) ? MODULES.faktur_masukan : MODULES.faktur_keluaran;
    } else if (/JENIS\s*SPT|TANDA\s*TERIMA|MODEL\s*SPT/.test(thText)) {
      detected = MODULES.spt;
    } else if (/NOMOR\s*PEMOTONGAN/.test(thText)) {
      detected = MODULES.bppu;
    }

    return { ...detected, isManual: false };
  }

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

      if (map.primary === undefined && (
        txt.includes('NOMOR FAKTUR') || txt.includes('NO FAKTUR') || txt.includes('NSFP') ||
        txt.includes('NOMOR PEMOTONGAN') || txt.includes('NOMOR BUKTI POTONG') || txt.includes('NO BUKTI') ||
        txt.includes('JENIS SPT') || txt.includes('JENIS PAJAK SPT')
      )) {
        map.primary = idx;
      }

      if (modId === 'faktur_masukan' && txt.includes('NAMA PENJUAL')) map.nama = idx;
      else if (modId === 'faktur_keluaran' && (txt.includes('NAMA PEMBELI') || txt.includes('NAMA LAWAN'))) map.nama = idx;
      else if (modId === 'spt' && (txt.includes('MODEL') || txt.includes('TIPE SPT') || txt.includes('PEMBETULAN'))) map.nama = idx;
      else if (map.nama === undefined && (
        txt === 'NAMA' || txt.startsWith('NAMA ') ||
        (txt.includes('NAMA') && !txt.includes('ORGANISASI') && !txt.includes('OBJEK') && !txt.includes('UNIT'))
      )) {
        map.nama = idx;
      }

      if (modId === 'faktur_masukan' && (txt.includes('NPWP PENJUAL') || txt.includes('TIN PENJUAL'))) map.identitas = idx;
      else if (modId === 'faktur_keluaran' && (txt.includes('NPWP PEMBELI') || txt.includes('NPWP LAWAN'))) map.identitas = idx;
      else if (modId === 'spt' && (txt.includes('TANDA TERIMA') || txt.includes('BPE') || txt.includes('NOMOR SPT') || txt.includes('NO. TANDA'))) map.identitas = idx;
      else if (map.identitas === undefined && (
        txt.includes('IDENTITAS WP') || txt.includes('NPWP') || txt.includes('NIK') || txt.includes('TIN')
      )) {
        map.identitas = idx;
      }

      if (txt.includes('BULAN') || txt === 'MASA PAJAK' || txt.includes('MASA PAJAK (BULAN)') || txt.includes('MASA PEROLEHAN')) {
        if (map.bulan === undefined) map.bulan = idx;
      }
      if (txt.includes('TAHUN')) {
        if (map.tahun === undefined) map.tahun = idx;
      }
      if (txt.includes('TANGGAL FAKTUR') || txt.includes('TGL FAKTUR') || txt.includes('TANGGAL LAPOR') || txt.includes('TANGGAL PENYAMPAIAN')) {
        if (map.tanggal === undefined) map.tanggal = idx;
      }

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

  // Pure-JS ZIP Builder untuk menggabungkan PDF hasil download massal menjadi 1 file .ZIP
  const zipCrcTable = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();

  function computeCrc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) crc = zipCrcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function createZipArchive(entries) {
    const enc = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = enc.encode(entry.filename);
      const dataBytes = entry.bytes;
      const checksum = computeCrc32(dataBytes);
      const size = dataBytes.length;

      const lh = new ArrayBuffer(30 + nameBytes.length);
      const lv = new DataView(lh);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint32(14, checksum, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      new Uint8Array(lh, 30).set(nameBytes);
      localParts.push(new Uint8Array(lh), dataBytes);

      const ch = new ArrayBuffer(46 + nameBytes.length);
      const cv = new DataView(ch);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint32(16, checksum, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      new Uint8Array(ch, 46).set(nameBytes);
      centralParts.push(new Uint8Array(ch));

      offset += 30 + nameBytes.length + size;
    }

    let centralSize = 0;
    centralParts.forEach(p => centralSize += p.length);

    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);

    return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], { type: 'application/zip' });
  }

  function sanitizeFilename(raw) {
    return String(raw || 'Dokumen')
      .replace(/[\\/:*?"<>|]+/g, '_')
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 90);
  }

  async function ensureMainWorldZipHook() {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type: 'ENABLE_ZIP_HOOK' }, (res) => {
          if (chrome.runtime.lastError) return resolve(false);
          resolve(!!(res && res.ok));
        });
      } catch (e) {
        resolve(false);
      }
    });
  }

  function setSidebarStatus(text, isError = false) {
    const el = document.getElementById('cbppu-status');
    if (!el) return;
    el.textContent = text;
    el.style.color = isError ? '#991b1b' : '#334155';
    el.style.background = isError ? '#fef2f2' : '#f8fafc';
    el.style.borderColor = isError ? '#fca5a5' : '#e2e8f0';
  }

  function resolveLiveButton(item) {
    if (item.btnEl && document.contains(item.btnEl)) return item.btnEl;
    if (item.trEl && document.contains(item.trEl)) {
      const fresh = findRedPdfButton(item.trEl);
      if (fresh) {
        item.btnEl = fresh;
        return fresh;
      }
    }
    if (item.nomor) {
      const allRows = Array.from(document.querySelectorAll('table tbody tr'));
      const matchedTr = allRows.find(tr => (tr.innerText || '').includes(item.nomor));
      if (matchedTr) {
        item.trEl = matchedTr;
        const fresh = findRedPdfButton(matchedTr);
        if (fresh) {
          item.btnEl = fresh;
          return fresh;
        }
      }
    }
    return item.btnEl;
  }

  async function waitButtonReady(btn, maxWaitMs = 5000) {
    const start = Date.now();
    while (Date.now() - start < maxWaitMs) {
      if (!btn) return false;
      const isDisabled = btn.disabled ||
        btn.getAttribute('aria-disabled') === 'true' ||
        btn.classList.contains('p-disabled') ||
        !!btn.querySelector('.pi-spin');
      if (!isDisabled) return true;
      await sleep(250);
    }
    return true;
  }

  async function startBulkDownload(selectedIds, delayMs = 1500, asZip = false) {
    if (isDownloading || !isValidCoretaxPage()) return;
    const targets = scannedRows.filter(r => selectedIds.includes(r.id) && (r.btnEl || r.trEl));
    if (!targets.length) return;

    isDownloading = true;
    downloadMode = asZip ? 'zip' : 'individual';
    stopRequested = false;
    updateSidebarControls();

    const capturedEntries = [];
    const usedNames = new Set();
    let pendingCaptureResolver = null;

    const onCapturedMessage = (ev) => {
      if (ev.source !== window || !ev.data || ev.data.source !== 'CORETAX_ZIP_CAPTURED') return;
      if (pendingCaptureResolver) {
        const resolve = pendingCaptureResolver;
        pendingCaptureResolver = null;
        resolve(ev.data);
      }
    };

    if (asZip) {
      setSidebarStatus(`Menyiapkan penangkap ZIP untuk ${targets.length} dokumen...`);
      await ensureMainWorldZipHook();
      document.documentElement.dataset.coretaxZipCapture = '1';
      window.addEventListener('message', onCapturedMessage);
      window.postMessage({ source: 'CORETAX_ZIP_CTRL', active: true }, '*');
      await sleep(150);
    }

    let completed = 0;
    let failedCount = 0;

    for (let idx = 0; idx < targets.length; idx++) {
      const item = targets[idx];
      if (stopRequested) break;

      item.status = 'downloading';
      const liveBtn = resolveLiveButton(item);
      if (item.trEl && document.contains(item.trEl)) {
        item.trEl.classList.add('cbppu-downloading-row');
        item.trEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      if (liveBtn) liveBtn.classList.add('cbppu-highlight-btn');
      renderSidebarList();
      setSidebarStatus(
        asZip
          ? `Mengemas ZIP (${completed}/${targets.length}): ${item.nomor}`
          : `Mengunduh (${completed}/${targets.length}): ${item.nomor}`
      );
      broadcastProgress(completed, targets.length, item.nomor, false, asZip, downloadMode);

      try {
        if (!liveBtn) throw new Error('Tombol PDF tidak ditemukan di DOM.');

        if (asZip) {
          let captured = null;
          const maxAttempts = 2;

          for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            if (stopRequested) break;
            const btnToClick = resolveLiveButton(item);
            if (!btnToClick) break;
            await waitButtonReady(btnToClick, 5000);

            if (attempt > 1) {
              setSidebarStatus(`Mencoba ulang (${attempt}/${maxAttempts}): ${item.nomor}...`);
            }

            const capturePromise = new Promise((resolve) => {
              pendingCaptureResolver = resolve;
              setTimeout(() => {
                if (pendingCaptureResolver === resolve) {
                  pendingCaptureResolver = null;
                  resolve(null);
                }
              }, Math.max(20000, delayMs + 15000));
            });

            btnToClick.click();
            captured = await capturePromise;
            if (captured && captured.buffer) break;

            if (attempt < maxAttempts && !stopRequested) {
              await sleep(1500);
            }
          }

          if (captured && captured.buffer) {
            const fallbackBase = sanitizeFilename(`${item.nomor}_${item.nama}`) + '.pdf';
            let fname = captured.filename ? sanitizeFilename(captured.filename) : fallbackBase;
            if (!fname.toLowerCase().endsWith('.pdf')) fname += '.pdf';

            let uniqueName = fname;
            let counter = 2;
            while (usedNames.has(uniqueName.toLowerCase())) {
              uniqueName = fname.replace(/\.pdf$/i, `_${counter}.pdf`);
              counter++;
            }
            usedNames.add(uniqueName.toLowerCase());

            capturedEntries.push({
              filename: uniqueName,
              bytes: new Uint8Array(captured.buffer)
            });
            item.status = 'done';
            completed++;
          } else {
            item.status = 'error';
            failedCount++;
          }
        } else {
          await waitButtonReady(liveBtn, 4000);
          liveBtn.click();
          item.status = 'done';
          completed++;
        }
      } catch (err) {
        console.error('[Coretax Bulk] Gagal memproses tombol PDF:', err);
        item.status = 'error';
        failedCount++;
      }

      if (item.trEl && document.contains(item.trEl)) {
        item.trEl.classList.remove('cbppu-downloading-row');
        if (item.status === 'done') item.trEl.classList.add('cbppu-done-row');
      }
      renderSidebarList();
      broadcastProgress(completed, targets.length, item.nomor, false, asZip, downloadMode);

      if (idx < targets.length - 1 && !stopRequested) {
        await sleep(delayMs);
      }
      if (item.btnEl) item.btnEl.classList.remove('cbppu-highlight-btn');
    }

    if (asZip) {
      // Matikan flag penangkap secara SINKRON sebelum mengunduh file .ZIP hasil akhir
      document.documentElement.dataset.coretaxZipCapture = '0';
      window.postMessage({ source: 'CORETAX_ZIP_CTRL', active: false }, '*');
      window.removeEventListener('message', onCapturedMessage);
      await sleep(80);

      if (capturedEntries.length > 0) {
        setSidebarStatus(`Menyusun arsip ZIP (${capturedEntries.length} file)...`);
        const zipBlob = createZipArchive(capturedEntries);
        const now = new Date();
        const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
        const modSlug = sanitizeFilename(activeModule.name || 'Coretax');
        const zipFilename = `Coretax_${modSlug}_${stamp}.zip`;
        const zipUrl = URL.createObjectURL(zipBlob);
        const a = document.createElement('a');
        a.href = zipUrl;
        a.download = zipFilename;
        a.dataset.coretaxZipOutput = '1';
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(zipUrl), 15000);
        setSidebarStatus(
          failedCount > 0
            ? `ZIP dibuat (${capturedEntries.length}/${targets.length} file, ${failedCount} gagal).`
            : `Selesai! ${capturedEntries.length} file dikemas ke ${zipFilename}`
        );
      } else {
        setSidebarStatus('Gagal: Tidak ada PDF tertangkap ke ZIP. Refresh (F5) halaman lalu coba lagi.', true);
      }
    } else {
      setSidebarStatus(`Selesai! ${completed} dari ${targets.length} dokumen berhasil dipicu.`);
    }

    isDownloading = false;
    const finishedMode = downloadMode;
    downloadMode = null;
    stopRequested = false;
    updateSidebarControls();
    broadcastProgress(completed, targets.length, 'Selesai', true, asZip, finishedMode);
  }

  function broadcastProgress(done, total, currentNomor, finished = false, asZip = false, mode = null) {
    try {
      chrome.runtime.sendMessage({
        type: 'BPPU_PROGRESS',
        done,
        total,
        currentNomor,
        finished,
        asZip,
        downloadMode: mode,
        module: activeModule,
        rows: serializeRows()
      });
    } catch (e) {}
  }

  function checkSidebarUpdateNotice() {
    try {
      chrome.runtime.sendMessage({ type: 'CHECK_UPDATE', force: false }, (info) => {
        if (chrome.runtime.lastError || !info || !info.hasUpdate) return;
        const box = document.getElementById('cbppu-update-box');
        if (!box) return;
        box.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <b>&#128640; Update v${info.remoteVersion} Tersedia!</b>
            <a href="${info.zipDownloadUrl}" target="_blank" rel="noopener noreferrer" style="background:#059669;color:#fff;padding:3px 8px;border-radius:6px;text-decoration:none;font-weight:700;font-size:10.5px;">Download ZIP</a>
          </div>
          <div style="margin-top:4px;font-size:10.5px;color:#92400e;">Buka <b>Side Panel Chrome</b> (ikon toolbar) untuk <b>1-Klik Update langsung ke Folder</b>.</div>
        `;
        box.classList.add('cbppu-show');
      });
    } catch (e) {}
  }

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
        <div id="cbppu-update-box" class="cbppu-update-box"></div>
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
        <div id="cbppu-status" class="cbppu-status">Siap memindai halaman aktif Coretax.</div>
        <div style="display:flex;gap:6px;align-items:stretch;">
          <div class="cbppu-action-grid">
            <button id="cbppu-go" class="cbppu-btn cbppu-btn-danger" disabled>Download Massal Terpilih</button>
            <button id="cbppu-zip" class="cbppu-btn cbppu-btn-success" disabled>Download Massal Jadikan ZIP</button>
          </div>
          <button id="cbppu-stop" class="cbppu-btn cbppu-btn-warn" style="display:none;">Stop</button>
        </div>
      </div>
      <div class="cbppu-footer">
        <span style="color:#64748b;">v2.1.0</span>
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
                <p style="margin-bottom:8px;"><b>Versi:</b> 2.1.0</p>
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
        checkSidebarUpdateNotice();
      }
    };

    handle.addEventListener('click', () => toggleSidebar());
    panel.querySelector('#cbppu-close').addEventListener('click', () => toggleSidebar(false));
    panel.querySelector('#cbppu-scan').addEventListener('click', () => scanActivePageRows());

    const modToggle = panel.querySelector('#cbppu-mod-toggle');
    const modMenu = panel.querySelector('#cbppu-mod-menu');
    panel.querySelector('#cbppu-scan').addEventListener('click', () => {
      const res = scanActivePageRows();
      setSidebarStatus(`Ditemukan ${res.rows.length} dokumen (${res.module ? res.module.name : 'Coretax'}).`);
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
      startBulkDownload(ids, delay, false);
    });

    panel.querySelector('#cbppu-zip').addEventListener('click', () => {
      const ids = scannedRows.filter(r => r.checked).map(r => r.id);
      const delay = parseInt(panel.querySelector('#cbppu-delay').value, 10) || 1500;
      startBulkDownload(ids, delay, true);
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
    checkSidebarUpdateNotice();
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
    const zipBtn = document.getElementById('cbppu-zip');
    const stopBtn = document.getElementById('cbppu-stop');
    if (!goBtn || !zipBtn || !stopBtn) return;

    const selected = scannedRows.filter(r => r.checked).length;
    const disabled = isDownloading || selected === 0 || !isValidCoretaxPage();
    goBtn.disabled = disabled;
    zipBtn.disabled = disabled;
    goBtn.textContent = (isDownloading && downloadMode === 'individual') ? 'Mengunduh...' : `Download Massal Terpilih (${selected})`;
    zipBtn.textContent = (isDownloading && downloadMode === 'zip') ? 'Mengemas ZIP...' : `Download Massal Jadikan ZIP (${selected})`;
    stopBtn.style.display = isDownloading ? 'inline-block' : 'none';
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === 'SCAN_ROWS') {
      if (msg.moduleOverride !== undefined) manualModuleId = msg.moduleOverride;
      const result = scanActivePageRows();
      sendResponse({ ok: true, rows: result.rows, module: result.module, isDownloading, downloadMode });
    } else if (msg.type === 'SET_MODULE') {
      manualModuleId = msg.moduleOverride || 'auto';
      const result = scanActivePageRows();
      sendResponse({ ok: true, rows: result.rows, module: result.module, isDownloading, downloadMode });
    } else if (msg.type === 'START_DOWNLOAD') {
      startBulkDownload(msg.selectedIds || [], msg.delayMs || 1500, !!msg.asZip);
      sendResponse({ ok: true });
    } else if (msg.type === 'STOP_DOWNLOAD') {
      stopRequested = true;
      sendResponse({ ok: true });
    } else if (msg.type === 'GET_STATE') {
      activeModule = detectActiveModule(document.querySelector('table'));
      updateContextUI();
      sendResponse({ ok: true, rows: serializeRows(), module: activeModule, isDownloading, downloadMode });
    }
    return true;
  });

  injectActiveSidebarUI();
})();
