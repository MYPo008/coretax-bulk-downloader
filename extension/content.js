/**
 * Coretax Bulk Downloader v3.0.0 - Content Script
 * Fitur: 8 Modul Auto-Detect, Download Per Masa (Smart Filter Adapter, RPP Max .p-paginator,
 * Auto-Next .p-paginator-icon.pi.pi-angle-right, Auto-Split 100/ZIP + 6s Cool-down, Checkpoint Resume),
 * Error Logger, dan Floating Sidebar.
 */
(() => {
  if (!window.location.href.startsWith("https://coretaxdjp.pajak.go.id/")) return;
  if (window.__CORETAX_V22_LOADED__) return;
  window.__CORETAX_V22_LOADED__ = true;

  const MODULES = {
    faktur_masukan:  { id: "faktur_masukan",  name: "Faktur Pajak Masukan",  category: "e-Faktur", catKey: "efaktur", idLabel: "NPWP Penjual" },
    faktur_keluaran: { id: "faktur_keluaran", name: "Faktur Pajak Keluaran", category: "e-Faktur", catKey: "efaktur", idLabel: "NPWP Pembeli" },
    bppu:            { id: "bppu",            name: "BPPU",                  category: "e-Bupot",  catKey: "ebupot",  idLabel: "WP" },
    bp21:            { id: "bp21",            name: "BP21",                  category: "e-Bupot",  catKey: "ebupot",  idLabel: "NPWP/NIK" },
    bp26:            { id: "bp26",            name: "BP26",                  category: "e-Bupot",  catKey: "ebupot",  idLabel: "TIN/ID" },
    bpa1:            { id: "bpa1",            name: "BP A1",                 category: "e-Bupot",  catKey: "ebupot",  idLabel: "NPWP/NIK" },
    bpa2:            { id: "bpa2",            name: "BP A2",                 category: "e-Bupot",  catKey: "ebupot",  idLabel: "NPWP/NIK" },
    spt:             { id: "spt",             name: "SPT",                   category: "SPT",      catKey: "spt",     idLabel: "BPE/ID" },
    general:         { id: "general",         name: "Dokumen Coretax",       category: "Umum",     catKey: "general", idLabel: "ID" }
  };

  const BULAN_LIST = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];

  let scannedRows = [];
  let errorLogs = [];
  let isDownloading = false;
  let downloadMode = null; // "individual" | "zip" | "masa" | null
  let stopRequested = false;
  let manualModuleId = "auto";
  let activeModule = MODULES.general;

  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const sanitize = (s) => String(s || "Dokumen").replace(/[\\/:*?"<>|]+/g, "_").replace(/\s+/g, "_").replace(/_+/g, "_").replace(/^[_\.]+|[_\.]+$/g, "").slice(0, 90) || "Dokumen";
  const timeNow = () => { const d = new Date(); return [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, "0")).join(":"); };
  const dateTimeStamp = () => {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "_" + pad(d.getHours()) + "-" + pad(d.getMinutes()) + "-" + pad(d.getSeconds());
  };

  function buildPrefixedPdfFilename(item, origFilename) {
    const rawOrig = String(origFilename || "").split(/[\\/]/).pop().replace(/\.pdf$/i, "").trim();
    const cleanOrig = sanitize(rawOrig || (item && item.nomor) || "Dokumen");
    const rawNama = (item && item.nama && String(item.nama).trim() !== "-") ? String(item.nama).trim() : "";
    const cleanNama = rawNama ? sanitize(rawNama).slice(0, 60) : "";
    let base = cleanOrig;
    if (cleanNama) {
      const lowOrig = cleanOrig.toLowerCase();
      const lowNama = cleanNama.toLowerCase();
      if (!lowOrig.startsWith(lowNama + "_") && lowOrig !== lowNama) {
        base = cleanNama + "_" + cleanOrig;
      }
    }
    return base.slice(0, 160) + ".pdf";
  }

  // --- CRC32 & ZIP Builder ---
  const crcT = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[i] = c >>> 0; } return t; })();
  function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function createZip(entries) {
    const enc = new TextEncoder(); const local = []; const central = []; let off = 0;
    for (const e of entries) {
      const nb = enc.encode(e.filename); const db = e.bytes; const crc = crc32(db); const sz = db.length;
      const lh = new ArrayBuffer(30 + nb.length); const lv = new DataView(lh);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
      lv.setUint32(14, crc, true); lv.setUint32(18, sz, true); lv.setUint32(22, sz, true); lv.setUint16(26, nb.length, true);
      new Uint8Array(lh, 30).set(nb); local.push(new Uint8Array(lh), db);
      const ch = new ArrayBuffer(46 + nb.length); const cv = new DataView(ch);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
      cv.setUint32(16, crc, true); cv.setUint32(20, sz, true); cv.setUint32(24, sz, true); cv.setUint16(28, nb.length, true); cv.setUint32(42, off, true);
      new Uint8Array(ch, 46).set(nb); central.push(new Uint8Array(ch));
      off += 30 + nb.length + sz;
    }
    let csz = 0; central.forEach(p => csz += p.length);
    const eo = new ArrayBuffer(22); const ev = new DataView(eo);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true); ev.setUint32(12, csz, true); ev.setUint32(16, off, true);
    return new Blob([...local, ...central, new Uint8Array(eo)], { type: "application/zip" });
  }

  function triggerFileDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename; a.dataset.coretaxZipOutput = "1"; a.style.display = "none";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 12000);
  }
  const triggerZipDownload = triggerFileDownload;

  function formatErrorsTxt(logs) {
    const head = ["=== CATATAN ERROR CORETAX BULK DOWNLOADER v3.0.0 ===", "Tanggal: " + new Date().toLocaleString("id-ID"), "Total: " + logs.length, ""];
    return head.concat(logs.map((e, i) => "[" + (i + 1) + "] " + e.time + " | " + e.modul + " (" + e.mode + ") | " + e.nomor + " - " + e.nama + " -> " + e.reason)).join("\n");
  }

  function recordError(item, mode, reason) {
    const entry = { id: Date.now() + Math.random(), time: timeNow(), modul: activeModule.name, mode, nomor: (item && item.nomor) || "-", nama: (item && item.nama) || "-", reason: String(reason || "Error tidak diketahui") };
    errorLogs.unshift(entry);
    if (errorLogs.length > 300) errorLogs.length = 300;
    return entry;
  }

  function detectActiveModule(tableEl) {
    if (manualModuleId !== "auto" && MODULES[manualModuleId]) return { ...MODULES[manualModuleId], isManual: true };
    const url = (location.href || "").toUpperCase();
    const hdr = Array.from(document.querySelectorAll("h1,h2,h3,.p-breadcrumb,[class*=breadcrumb]")).map(n => (n.innerText || "").toUpperCase()).join(" | ");
    const th = tableEl ? Array.from(tableEl.querySelectorAll("thead th")).map(n => (n.innerText || "").toUpperCase()).join(" | ") : "";
    const ctx = url + " || " + hdr + " || " + th;
    let mod = MODULES.general;
    if (/PAJAK\s*MASUKAN|INPUT\s*TAX|INBOUND/.test(ctx)) mod = MODULES.faktur_masukan;
    else if (/PAJAK\s*KELUARAN|OUTPUT\s*TAX|OUTBOUND/.test(ctx)) mod = MODULES.faktur_keluaran;
    else if (/BP\s*A1|BPA1|1721-?A1/.test(ctx)) mod = MODULES.bpa1;
    else if (/BP\s*A2|BPA2|1721-?A2/.test(ctx)) mod = MODULES.bpa2;
    else if (/BP\s*26|BP26|PASAL\s*26/.test(ctx)) mod = MODULES.bp26;
    else if (/BP\s*21|BP21|PASAL\s*21/.test(ctx)) mod = MODULES.bp21;
    else if (/BPPU|BPU|UNIFIKASI|EBUPOT/.test(ctx)) mod = MODULES.bppu;
    else if (/\bSPT\b|SURAT\s*PEMBERITAHUAN/.test(ctx)) mod = MODULES.spt;
    return { ...mod, isManual: false };
  }

  function findPdfButton(tr) {
    if (!tr) return null;
    const ic = tr.querySelector(".pi.pi-file-pdf, .pi-file-pdf");
    if (ic) return ic.closest("button, a, [role=button]") || ic;
    return null;
  }

  function getPrimaryTable() {
    const tables = Array.from(document.querySelectorAll("table"));
    let best = null, bestScore = -1;
    for (const t of tables) {
      const rows = Array.from(t.querySelectorAll("tbody tr")).filter(tr => !!findPdfButton(tr));
      if (rows.length > bestScore) { bestScore = rows.length; best = t; }
    }
    return best || tables[0] || null;
  }

  function getTableSignature(table) {
    if (!table) return "";
    return Array.from(table.querySelectorAll("tbody tr")).slice(0, 5).map(r => (r.innerText || "").trim().slice(0, 60)).join("|");
  }

  async function waitTableReload(table, prevSig, timeoutMs = 15000) {
    const start = Date.now();
    await sleep(350);
    while (Date.now() - start < timeoutMs) {
      const loading = document.querySelector(".p-datatable-loading-overlay, .p-progress-spinner");
      const isVisible = loading && loading.offsetParent !== null;
      const curSig = getTableSignature(table || getPrimaryTable());
      if (!isVisible && curSig && curSig !== prevSig) { await sleep(350); return true; }
      await sleep(300);
    }
    return false;
  }

  // ==================== 1. SMART FILTER ADAPTER (BULAN & TAHUN) ====================
  async function applyNativeInputValue(inputEl, val) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    inputEl.focus();
    setter.call(inputEl, String(val));
    inputEl.dispatchEvent(new Event("input", { bubbles: true }));
    inputEl.dispatchEvent(new Event("change", { bubbles: true }));
    inputEl.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true }));
    inputEl.blur();
  }

  async function selectPrimeDropdownOption(dropdownEl, candidates) {
    const clearIcon = dropdownEl.querySelector(".p-dropdown-clear-icon, .pi-times");
    if (clearIcon) { clearIcon.click(); await sleep(250); }
    const trigger = dropdownEl.querySelector(".p-dropdown-trigger, .p-dropdown-label") || dropdownEl;
    trigger.click();
    await sleep(350);
    const items = Array.from(document.querySelectorAll(".p-dropdown-panel .p-dropdown-item, .p-dropdown-panel li[role=option]"));
    const normCands = candidates.map(c => String(c).trim().toLowerCase());
    const found = items.find(it => {
      const t = (it.innerText || "").trim().toLowerCase();
      return normCands.some(c => t === c || t.startsWith(c + " ") || t.includes(c));
    });
    if (found) { found.click(); await sleep(350); return true; }
    document.body.click();
    return false;
  }

  async function applyMasaFilter(bulanName, tahunStr) {
    const table = getPrimaryTable();
    if (!table) return false;
    const headerRows = table.querySelectorAll("thead tr");
    if (headerRows.length < 2) return false;
    const ths = Array.from(headerRows[0].querySelectorAll("th"));
    const filterCells = Array.from(headerRows[1].querySelectorAll("th, td"));
    let idxBulan = -1, idxTahun = -1;
    ths.forEach((th, i) => {
      const t = (th.innerText || "").toUpperCase();
      if (idxBulan === -1 && (t.includes("BULAN") || (t.includes("MASA PAJAK") && !t.includes("TAHUN")))) idxBulan = i;
      if (idxTahun === -1 && t.includes("TAHUN")) idxTahun = i;
    });
    const prevSig = getTableSignature(table);
    let changed = false;
    if (idxTahun !== -1 && filterCells[idxTahun]) {
      const cell = filterCells[idxTahun];
      const dd = cell.querySelector(".p-dropdown");
      const inp = cell.querySelector("input");
      if (dd) { changed = (await selectPrimeDropdownOption(dd, [tahunStr])) || changed; }
      else if (inp) { await applyNativeInputValue(inp, tahunStr); changed = true; }
    }
    if (idxBulan !== -1 && filterCells[idxBulan]) {
      const cell = filterCells[idxBulan];
      const dd = cell.querySelector(".p-dropdown");
      const inp = cell.querySelector("input");
      const mNum = BULAN_LIST.indexOf(bulanName) + 1;
      const cands = [bulanName, String(mNum), String(mNum).padStart(2, "0")];
      if (dd) { changed = (await selectPrimeDropdownOption(dd, cands)) || changed; }
      else if (inp) { await applyNativeInputValue(inp, bulanName); changed = true; }
    }
    if (changed) await waitTableReload(table, prevSig, 12000);
    return changed;
  }

  // ==================== 2. MAKSIMALKAN RPP DROPDOWN DI DALAM .p-paginator ====================
  async function maximizeRowsPerPage() {
    const paginator = document.querySelector(".p-paginator");
    if (!paginator) return false;
    const labels = Array.from(paginator.querySelectorAll(".p-element.p-dropdown-label.p-inputtext.ng-star-inserted, .p-dropdown-label, .p-paginator-rpp-options .p-dropdown-label"));
    const rppLabel = labels.find(el => /^\d+$/.test((el.innerText || "").trim()));
    if (!rppLabel) return false;
    const dd = rppLabel.closest(".p-dropdown");
    if (!dd) return false;
    const prevSig = getTableSignature(getPrimaryTable());
    dd.click();
    await sleep(350);
    const opts = Array.from(document.querySelectorAll(".p-dropdown-panel .p-dropdown-item, .p-dropdown-panel li[role=option]"))
      .map(el => ({ el, num: parseInt((el.innerText || "").trim(), 10) }))
      .filter(o => !isNaN(o.num));
    if (!opts.length) { document.body.click(); return false; }
    opts.sort((a, b) => b.num - a.num);
    const currentNum = parseInt((rppLabel.innerText || "").trim(), 10);
    if (opts[0].num > currentNum) {
      opts[0].el.click();
      await waitTableReload(getPrimaryTable(), prevSig, 15000);
      return true;
    }
    document.body.click();
    return false;
  }

  // ==================== 3. AUTO-NEXT PAGE PRESISI ====================
  function getNextPageButton() {
    const icon = document.querySelector(".p-paginator-icon.pi.pi-angle-right");
    if (icon) return icon.closest("button");
    return document.querySelector("button.p-paginator-next");
  }

  function isLastPage(btn) {
    if (!btn) return true;
    return !!btn.disabled || btn.classList.contains("p-disabled") || btn.getAttribute("aria-disabled") === "true";
  }

  // ==================== SCAN HALAMAN AKTIF ====================
  function mapTableHeaders(table, modId) {
    const map = {};
    const ths = Array.from(table.querySelectorAll("thead tr:first-child th"));
    ths.forEach((th, idx) => {
      const txt = (th.innerText || "").replace(/\s+/g, " ").trim().toUpperCase();
      if (!txt) return;
      if (map.primary === undefined && (
        txt.includes("NOMOR FAKTUR") || txt.includes("NO FAKTUR") || txt.includes("NSFP") ||
        txt.includes("NOMOR PEMOTONGAN") || txt.includes("NOMOR BUKTI POTONG") || txt.includes("NO BUKTI") ||
        txt.includes("JENIS SPT") || txt.includes("JENIS PAJAK SPT")
      )) map.primary = idx;
      if (modId === "faktur_masukan" && txt.includes("NAMA PENJUAL")) map.nama = idx;
      else if (modId === "faktur_keluaran" && (txt.includes("NAMA PEMBELI") || txt.includes("NAMA LAWAN"))) map.nama = idx;
      else if (modId === "spt" && (txt.includes("MODEL") || txt.includes("TIPE SPT") || txt.includes("PEMBETULAN"))) map.nama = idx;
      else if (map.nama === undefined && (
        txt === "NAMA" || txt.startsWith("NAMA ") ||
        (txt.includes("NAMA") && !txt.includes("ORGANISASI") && !txt.includes("OBJEK") && !txt.includes("UNIT"))
      )) map.nama = idx;
      if (modId === "faktur_masukan" && (txt.includes("NPWP PENJUAL") || txt.includes("TIN PENJUAL"))) map.identitas = idx;
      else if (modId === "faktur_keluaran" && (txt.includes("NPWP PEMBELI") || txt.includes("NPWP LAWAN"))) map.identitas = idx;
      else if (modId === "spt" && (txt.includes("TANDA TERIMA") || txt.includes("BPE") || txt.includes("NOMOR SPT") || txt.includes("NO. TANDA"))) map.identitas = idx;
      else if (map.identitas === undefined && !txt.includes("NITKU") && !txt.includes("SUB UNIT") && !txt.includes("ORGANISASI") && (
        txt.includes("IDENTITAS WP") || txt.includes("NOMOR IDENTITAS") || txt.includes("NPWP") || txt.includes("NIK") || txt.includes("TIN")
      )) map.identitas = idx;
      if (map.bulan === undefined && (txt.includes("BULAN") || txt === "MASA PAJAK" || txt.includes("MASA PAJAK (BULAN)") || txt.includes("MASA PEROLEHAN"))) map.bulan = idx;
      if (map.tahun === undefined && txt.includes("TAHUN")) map.tahun = idx;
      if (map.tanggal === undefined && (txt.includes("TANGGAL FAKTUR") || txt.includes("TGL FAKTUR") || txt.includes("TANGGAL LAPOR") || txt.includes("TANGGAL PENYAMPAIAN"))) map.tanggal = idx;
      if (map.jenis === undefined && txt.includes("JENIS PAJAK")) map.jenis = idx;
      if (map.objek === undefined && txt.includes("KODE OBJEK")) map.objek = idx;
      if (map.ppn === undefined && (txt === "PPN" || txt.includes("PPN (RP)") || txt.includes("JUMLAH PPN"))) map.ppn = idx;
      if (map.statusCol === undefined && (txt === "STATUS" || txt.includes("STATUS FAKTUR") || txt.includes("STATUS SPT")) && !txt.includes("TANDA TANGAN")) map.statusCol = idx;
    });
    return map;
  }

  function scanActivePage() {
    const table = getPrimaryTable();
    activeModule = detectActiveModule(table);
    if (!table) { scannedRows = []; return { rows: [], module: activeModule, errorLogs }; }
    const hMap = mapTableHeaders(table, activeModule.id);
    const rows = Array.from(table.querySelectorAll("tbody tr")).filter(tr => {
      const tds = tr.querySelectorAll("td");
      if (tds.length < 3) return false;
      if (tr.querySelector("input[type=text], input[type=search]")) return false;
      return !!findPdfButton(tr);
    });
    scannedRows = rows.map((tr, idx) => {
      const tds = Array.from(tr.querySelectorAll("td"));
      const txt = (i) => (i !== undefined && i >= 0 && tds[i]) ? tds[i].innerText.replace(/\s+/g, " ").trim() : "";
      let nomor = txt(hMap.primary);
      if (!nomor) {
        for (const td of tds) {
          const v = (td.innerText || "").trim();
          if (/^\d{3}\.\d{3}-\d{2}\.\d{8}$/.test(v) || (/^[A-Z0-9\-\.]{7,20}$/.test(v) && /[0-9]/.test(v))) { nomor = v; break; }
        }
      }
      const nama = txt(hMap.nama);
      const wp = txt(hMap.identitas);
      const masaParts = [txt(hMap.bulan), txt(hMap.tahun)].filter(Boolean);
      const masa = masaParts.length ? masaParts.join(" ") : txt(hMap.tanggal);
      const jenis = txt(hMap.jenis);
      const ppn = txt(hMap.ppn);
      const statusCol = txt(hMap.statusCol);
      const metaParts = [];
      if (masa) metaParts.push(masa);
      if (activeModule.catKey === "efaktur") {
        if (ppn) metaParts.push("PPN: " + ppn);
        if (statusCol) metaParts.push(statusCol);
      } else if (activeModule.catKey === "spt") {
        if (statusCol) metaParts.push(statusCol);
        const tgl = txt(hMap.tanggal);
        if (tgl && tgl !== masa) metaParts.push(tgl);
      } else {
        if (jenis) metaParts.push(jenis);
        else if (statusCol) metaParts.push(statusCol);
      }
      return {
        id: idx, nomor: nomor || ("Dokumen #" + (idx + 1)), nama: nama || "-",
        wp: wp || "-", idLabel: activeModule.idLabel || "WP", meta: metaParts.join(" • ") || activeModule.name,
        checked: true, status: "pending", errorReason: "", trEl: tr, btnEl: findPdfButton(tr)
      };
    });
    return { rows: serializeRows(), module: activeModule, errorLogs };
  }

  function serializeRows() { return scannedRows.map(({ trEl, btnEl, ...rest }) => rest); }

  function resolveLiveButton(item) {
    if (item.btnEl && document.contains(item.btnEl)) return item.btnEl;
    const trs = Array.from(document.querySelectorAll("table tbody tr"));
    const match = trs.find(tr => (tr.innerText || "").includes(item.nomor));
    if (match) { item.trEl = match; item.btnEl = findPdfButton(match); return item.btnEl; }
    return item.btnEl;
  }

  async function ensureMainHook() {
    return new Promise(res => {
      try { chrome.runtime.sendMessage({ type: "ENABLE_ZIP_HOOK" }, r => res(!!(r && r.ok))); } catch (e) { res(false); }
    });
  }

  // ==================== FLOATING PROGRESS OVERLAY (LAYAR UTAMA CORETAX) ====================
  let lastProgress = null;
  let floatEls = null;
  let floatMinimized = false;
  let floatDismissed = false;
  let floatHideTimer = null;

  function ensureFloatingOverlay() {
    if (floatEls && document.contains(floatEls.wrap)) return floatEls;
    const wrap = document.createElement("div");
    wrap.id = "cbd-float-wrap";
    wrap.innerHTML =
      '<div class="cbd-float-card" id="cbdFloatCard">' +
        '<div class="cbd-float-top">' +
          '<div class="cbd-float-title-group">' +
            '<span class="cbd-float-dot cbd-live" id="cbdFloatDot"></span>' +
            '<span class="cbd-float-title" id="cbdFloatTitle">Memproses...</span>' +
            '<span class="cbd-float-counter" id="cbdFloatCounter">0/0</span>' +
          '</div>' +
          '<div class="cbd-float-actions">' +
            '<button type="button" class="cbd-float-stop" id="cbdFloatStop" title="Hentikan antrean download">Stop</button>' +
            '<button type="button" class="cbd-float-icon-btn" id="cbdFloatMin" title="Perkecil jadi pil mini">&minus;</button>' +
            '<button type="button" class="cbd-float-icon-btn" id="cbdFloatClose" title="Sembunyikan">&times;</button>' +
          '</div>' +
        '</div>' +
        '<div class="cbd-float-track"><div class="cbd-float-fill cbd-anim" id="cbdFloatFill"></div></div>' +
        '<div class="cbd-float-bottom">' +
          '<span class="cbd-float-doc" id="cbdFloatDoc">Menyiapkan dokumen...</span>' +
          '<span class="cbd-float-meta">' +
            '<span class="cbd-float-ok" id="cbdFloatOk">&#10003; 0</span>' +
            '<span class="cbd-float-fail cbd-hidden" id="cbdFloatFail">&#10005; 0</span>' +
            '<span class="cbd-float-pct" id="cbdFloatPct">0%</span>' +
          '</span>' +
        '</div>' +
      '</div>' +
      '<button type="button" class="cbd-float-mini cbd-hidden" id="cbdFloatMini" title="Klik untuk perbesar progress bar">' +
        '<span class="cbd-float-dot cbd-live" id="cbdMiniDot"></span>' +
        '<span id="cbdMiniText">0/0 (0%)</span>' +
        '<span style="opacity:0.75;">+</span>' +
      '</button>';
    (document.body || document.documentElement).appendChild(wrap);
    floatEls = {
      wrap,
      card: wrap.querySelector("#cbdFloatCard"),
      mini: wrap.querySelector("#cbdFloatMini"),
      dot: wrap.querySelector("#cbdFloatDot"),
      miniDot: wrap.querySelector("#cbdMiniDot"),
      miniText: wrap.querySelector("#cbdMiniText"),
      title: wrap.querySelector("#cbdFloatTitle"),
      counter: wrap.querySelector("#cbdFloatCounter"),
      stopBtn: wrap.querySelector("#cbdFloatStop"),
      minBtn: wrap.querySelector("#cbdFloatMin"),
      closeBtn: wrap.querySelector("#cbdFloatClose"),
      fill: wrap.querySelector("#cbdFloatFill"),
      doc: wrap.querySelector("#cbdFloatDoc"),
      ok: wrap.querySelector("#cbdFloatOk"),
      fail: wrap.querySelector("#cbdFloatFail"),
      pct: wrap.querySelector("#cbdFloatPct")
    };
    floatEls.minBtn.addEventListener("click", () => {
      floatMinimized = true;
      floatEls.card.classList.add("cbd-hidden");
      floatEls.mini.classList.remove("cbd-hidden");
    });
    floatEls.mini.addEventListener("click", () => {
      floatMinimized = false;
      floatEls.mini.classList.add("cbd-hidden");
      floatEls.card.classList.remove("cbd-hidden");
    });
    floatEls.closeBtn.addEventListener("click", () => {
      floatDismissed = true;
      floatEls.wrap.classList.remove("cbd-show");
    });
    floatEls.stopBtn.addEventListener("click", () => {
      stopRequested = true;
      floatEls.stopBtn.disabled = true;
      floatEls.title.textContent = "Menghentikan...";
    });
    return floatEls;
  }

  function resetFloatingOverlayForNewRun() {
    if (floatHideTimer) { clearTimeout(floatHideTimer); floatHideTimer = null; }
    floatDismissed = false;
    floatMinimized = false;
    const els = ensureFloatingOverlay();
    els.stopBtn.disabled = false;
    els.stopBtn.classList.remove("cbd-hidden");
    els.mini.classList.add("cbd-hidden");
    els.card.classList.remove("cbd-hidden");
    els.wrap.classList.add("cbd-show");
  }

  function updateFloatingProgress(payload) {
    if (!payload) return;
    if (floatDismissed && !payload.finished) return;
    const els = ensureFloatingOverlay();
    if (floatHideTimer) { clearTimeout(floatHideTimer); floatHideTimer = null; }
    if (!floatDismissed) els.wrap.classList.add("cbd-show");
    els.card.classList.toggle("cbd-hidden", floatMinimized);
    els.mini.classList.toggle("cbd-hidden", !floatMinimized);

    const mode = payload.downloadMode || (payload.asZip ? "zip" : "individual");
    const isFinished = !!payload.finished;
    const isStopped = !!payload.stopped;
    const isCooldown = !isFinished && mode === "masa" && !!payload.cooldownSec;

    let current = 0, total = 0, pct = 0;
    let title = "Mengunduh";
    let shortTag = "DL";
    let barColor = "#34d399";
    let docText = payload.currentNomor
      ? (payload.currentNomor + (payload.currentNama ? (" • " + payload.currentNama) : ""))
      : "Menyiapkan dokumen...";
    let okNum = 0, failNum = payload.failed || 0;

    if (mode === "masa") {
      shortTag = "MASA";
      barColor = "#2dd4bf";
      okNum = payload.totalDone || 0;
      const pStr = String(payload.partNumber || 1).padStart(2, "0");
      if (isFinished) {
        current = okNum;
        total = Math.max(1, okNum);
        pct = isStopped ? Math.min(99, Math.round(((payload.partCount || 0) / Math.max(1, payload.splitLimit || 100)) * 100)) : 100;
        title = isStopped ? "Dihentikan" : "Download 1 Masa Selesai!";
        barColor = isStopped ? "#fbbf24" : "#34d399";
        docText = isStopped ? ("Berhenti di Hal " + (payload.page || 1) + " • " + okNum + " selesai") : ("Total " + okNum + " dokumen selesai dikemas ke ZIP");
      } else if (isCooldown) {
        const cdTotal = payload.cooldownTotal || 6;
        const cdRem = payload.cooldownSec || 0;
        current = Math.max(0, cdTotal - cdRem);
        total = cdTotal;
        pct = Math.round((current / cdTotal) * 100);
        title = "Cool-down Anti Rate-Limit";
        barColor = "#fbbf24";
        docText = "Jeda aman " + cdRem + " dtk sebelum lanjut Part " + pStr + "...";
      } else {
        current = payload.partCount || 0;
        total = payload.splitLimit || 100;
        pct = Math.min(100, Math.round((current / Math.max(1, total)) * 100));
        title = "1 Masa • Part " + pStr + " (Hal " + (payload.page || 1) + ")";
        if (payload.masaStatus) docText = payload.masaStatus;
      }
    } else {
      const isZip = mode === "zip" || !!payload.asZip;
      shortTag = isZip ? "ZIP" : "PDF";
      barColor = isZip ? "#34d399" : "#f87171";
      total = Math.max(1, payload.total || 0);
      okNum = payload.done || 0;
      const processed = typeof payload.processed === "number" ? payload.processed : (okNum + failNum);
      current = Math.min(total, processed);
      pct = Math.min(100, Math.round((current / total) * 100));
      if (isFinished) {
        title = isStopped
          ? "Download Dihentikan"
          : (okNum > 0 ? (isZip ? "ZIP Selesai Dikemas!" : "Unduh PDF Selesai!") : "Selesai (0 Berhasil)");
        barColor = isStopped ? "#fbbf24" : (okNum > 0 ? "#34d399" : "#f87171");
        if (!isStopped && okNum > 0) pct = 100;
        docText = isStopped
          ? ("Berhenti di " + current + "/" + total + " dokumen")
          : (okNum + " dari " + total + " dokumen berhasil" + (failNum ? (" • " + failNum + " gagal") : ""));
      } else {
        title = isZip ? "Mengemas ZIP" : "Mengunduh PDF";
      }
    }

    els.title.textContent = title;
    els.counter.textContent = isCooldown ? ((payload.cooldownSec || 0) + " dtk") : (current + "/" + total);
    els.fill.style.width = pct + "%";
    els.fill.style.backgroundColor = barColor;
    els.fill.classList.toggle("cbd-anim", !isFinished);
    els.dot.style.backgroundColor = barColor;
    els.miniDot.style.backgroundColor = barColor;
    els.dot.classList.toggle("cbd-live", !isFinished);
    els.miniDot.classList.toggle("cbd-live", !isFinished);
    els.doc.textContent = docText;
    els.ok.textContent = "\u2713 " + okNum;
    els.fail.textContent = "\u2715 " + failNum;
    els.fail.classList.toggle("cbd-hidden", failNum <= 0);
    els.pct.textContent = pct + "%";
    els.stopBtn.classList.toggle("cbd-hidden", isFinished);
    if (!isFinished) els.stopBtn.disabled = !!stopRequested;
    els.miniText.textContent = isCooldown
      ? ("JEDA " + (payload.cooldownSec || 0) + "d")
      : (shortTag + " " + current + "/" + total + " (" + pct + "%)");

    if (isFinished) {
      floatHideTimer = setTimeout(() => {
        if (!isDownloading && floatEls && floatEls.wrap) {
          floatEls.wrap.classList.remove("cbd-show");
        }
      }, 6500);
    }
  }

  function sendProgress(payload) {
    lastProgress = { ...payload };
    try { updateFloatingProgress(lastProgress); } catch (e) {}
    try { chrome.runtime.sendMessage({ type: "BPPU_PROGRESS", module: activeModule, rows: serializeRows(), errorLogs, ...payload }); } catch (e) {}
  }

  // ==================== DOWNLOAD PER MASA (AUTO-SPLIT 100/ZIP + CHECKPOINT) ====================
  async function startMasaDownload(opts) {
    if (isDownloading) return;
    const { bulan, tahun, splitLimit = 100, delayMs = 1200, resume = false } = opts;
    isDownloading = true; downloadMode = "masa"; stopRequested = false;
    resetFloatingOverlayForNewRun();
    const masaStartedAt = Date.now();
    let masaFailed = 0;
    await ensureMainHook();

    const initialScan = scanActivePage();
    const ckptKey = "ct_ckpt_" + activeModule.id + "_" + bulan + "_" + tahun;
    let completedSet = new Set();
    let partNumber = 1;
    if (resume) {
      const saved = await chrome.storage.local.get([ckptKey]);
      if (saved[ckptKey]) {
        completedSet = new Set(saved[ckptKey].completedNumbers || []);
        partNumber = saved[ckptKey].partNumber || 1;
      }
    }

    sendProgress({ finished: false, downloadMode: "masa", masaStatus: "Menerapkan filter " + bulan + " " + tahun + "...", page: 1, partNumber, partCount: 0, splitLimit, totalDone: completedSet.size });
    await applyMasaFilter(bulan, tahun);
    await maximizeRowsPerPage();

    let capturedEntries = [];
    let batchErrors = [];
    const usedNames = new Set();
    let pendingResolver = null;
    let lastHookErr = "";

    const onMsg = (ev) => {
      if (ev.source !== window || !ev.data) return;
      if (ev.data.source === "CORETAX_ZIP_ERROR") { lastHookErr = ev.data.reason; return; }
      if (ev.data.source === "CORETAX_ZIP_CAPTURED" && pendingResolver) {
        const r = pendingResolver; pendingResolver = null; r(ev.data);
      }
    };

    document.documentElement.dataset.coretaxZipCapture = "1";
    window.addEventListener("message", onMsg);
    window.postMessage({ source: "CORETAX_ZIP_CTRL", active: true }, "*");

    async function flushPartZip(isFinal) {
      if (!capturedEntries.length) return;
      document.documentElement.dataset.coretaxZipCapture = "0";
      window.postMessage({ source: "CORETAX_ZIP_CTRL", active: false }, "*");
      await sleep(80);
      if (batchErrors.length) {
        capturedEntries.push({ filename: "_CATATAN_ERROR.txt", bytes: new TextEncoder().encode(formatErrorsTxt(batchErrors)) });
      }
      const pStr = String(partNumber).padStart(2, "0");
      const zipName = "Coretax_" + sanitize(activeModule.name) + "_" + bulan + "_" + tahun + "_Part" + pStr + "_" + dateTimeStamp() + ".zip";
      triggerZipDownload(createZip(capturedEntries), zipName);
      capturedEntries = [];
      batchErrors = [];
      partNumber++;
      await chrome.storage.local.set({ [ckptKey]: { completedNumbers: Array.from(completedSet), lastPage: currentPage, partNumber, updatedAt: Date.now() } });
      if (!isFinal && !stopRequested) {
        for (let s = 6; s >= 1; s--) {
          if (stopRequested) break;
          sendProgress({ finished: false, downloadMode: "masa", cooldownSec: s, cooldownTotal: 6, page: currentPage, partNumber, partCount: 0, splitLimit, totalDone: completedSet.size, failed: masaFailed, delayMs, startedAt: masaStartedAt });
          await sleep(1000);
        }
        document.documentElement.dataset.coretaxZipCapture = "1";
        window.postMessage({ source: "CORETAX_ZIP_CTRL", active: true }, "*");
      }
    }

    let currentPage = 1;
    while (!stopRequested) {
      scanActivePage();
      for (const item of scannedRows) {
        if (stopRequested) break;
        if (completedSet.has(item.nomor)) { item.status = "done"; continue; }
        item.status = "downloading";
        sendProgress({ finished: false, downloadMode: "masa", page: currentPage, partNumber, partCount: capturedEntries.length, splitLimit, totalDone: completedSet.size, failed: masaFailed, currentNomor: item.nomor, currentNama: item.nama || "", delayMs, startedAt: masaStartedAt });
        let captured = null;
        for (let attempt = 1; attempt <= 2; attempt++) {
          if (stopRequested) break;
          lastHookErr = "";
          const btn = resolveLiveButton(item);
          if (!btn) { lastHookErr = "Tombol PDF tidak ditemukan"; break; }
          const p = new Promise(res => {
            pendingResolver = res;
            setTimeout(() => { if (pendingResolver === res) { pendingResolver = null; res(null); } }, 20000);
          });
          btn.click();
          captured = await p;
          if (captured && captured.buffer) break;
          if (attempt < 2) await sleep(1500);
        }
        if (captured && captured.buffer) {
          const fn = buildPrefixedPdfFilename(item, captured.filename);
          let uName = fn, c = 2;
          while (usedNames.has(uName.toLowerCase())) { uName = fn.replace(/\.pdf$/i, "_" + c + ".pdf"); c++; }
          usedNames.add(uName.toLowerCase());
          capturedEntries.push({ filename: uName, bytes: new Uint8Array(captured.buffer) });
          completedSet.add(item.nomor);
          item.status = "done";
          await chrome.storage.local.set({ [ckptKey]: { completedNumbers: Array.from(completedSet), lastPage: currentPage, partNumber, updatedAt: Date.now() } });
        } else {
          item.status = "error";
          item.errorReason = lastHookErr || "Timeout 20 dtk (2x percobaan)";
          masaFailed++;
          batchErrors.push(recordError(item, "Per Masa", item.errorReason));
        }
        sendProgress({ finished: false, downloadMode: "masa", page: currentPage, partNumber, partCount: capturedEntries.length, splitLimit, totalDone: completedSet.size, failed: masaFailed, currentNomor: item.nomor, currentNama: item.nama || "", delayMs, startedAt: masaStartedAt });
        if (capturedEntries.length >= splitLimit) { await flushPartZip(false); }
        await sleep(delayMs);
      }
      if (stopRequested) break;
      const nextBtn = getNextPageButton();
      if (isLastPage(nextBtn)) break;
      const prevSig = getTableSignature(getPrimaryTable());
      nextBtn.click();
      currentPage++;
      await waitTableReload(getPrimaryTable(), prevSig, 15000);
    }

    await flushPartZip(true);
    document.documentElement.dataset.coretaxZipCapture = "0";
    window.postMessage({ source: "CORETAX_ZIP_CTRL", active: false }, "*");
    window.removeEventListener("message", onMsg);
    if (!stopRequested) await chrome.storage.local.remove([ckptKey]);
    isDownloading = false; downloadMode = null;
    sendProgress({ finished: true, stopped: stopRequested, downloadMode: "masa", page: currentPage, partNumber, partCount: capturedEntries.length, splitLimit, totalDone: completedSet.size, failed: masaFailed, startedAt: masaStartedAt });
  }

  // ==================== DOWNLOAD HALAMAN AKTIF (INDIVIDU / ZIP) ====================
  async function startPageDownload(selectedIds, delayMs, asZip) {
    if (isDownloading) return;
    const targets = scannedRows.filter(r => selectedIds.includes(r.id));
    if (!targets.length) return;
    isDownloading = true; downloadMode = asZip ? "zip" : "individual"; stopRequested = false;
    resetFloatingOverlayForNewRun();
    const startedAt = Date.now();
    const capturedEntries = []; const batchErrors = []; const usedNames = new Set();
    let pendingResolver = null; let lastHookErr = "";
    const onMsg = (ev) => {
      if (ev.source !== window || !ev.data) return;
      if (ev.data.source === "CORETAX_ZIP_ERROR") { lastHookErr = ev.data.reason; return; }
      if (ev.data.source === "CORETAX_ZIP_CAPTURED" && pendingResolver) { const r = pendingResolver; pendingResolver = null; r(ev.data); }
    };
    const hookReady = await ensureMainHook();
    const useInterceptor = asZip || hookReady;
    if (useInterceptor) {
      document.documentElement.dataset.coretaxZipCapture = "1";
      window.addEventListener("message", onMsg);
      window.postMessage({ source: "CORETAX_ZIP_CTRL", active: true }, "*");
      await sleep(120);
    }
    let done = 0;
    let failed = 0;
    let processed = 0;
    sendProgress({ finished: false, asZip, downloadMode, processed: 0, done: 0, failed: 0, total: targets.length, currentNomor: targets[0].nomor || "", currentNama: targets[0].nama || "", delayMs, startedAt });
    for (const item of targets) {
      if (stopRequested) break;
      item.status = "downloading";
      sendProgress({ finished: false, asZip, downloadMode, processed, done, failed, total: targets.length, currentNomor: item.nomor, currentNama: item.nama || "", delayMs, startedAt });
      const btn = resolveLiveButton(item);
      if (!btn) {
        item.status = "error"; item.errorReason = "Tombol PDF hilang"; failed++; processed++;
        batchErrors.push(recordError(item, asZip ? "ZIP" : "Individu", item.errorReason));
        sendProgress({ finished: false, asZip, downloadMode, processed, done, failed, total: targets.length, currentNomor: item.nomor, currentNama: item.nama || "", delayMs, startedAt });
        continue;
      }
      if (useInterceptor) {
        lastHookErr = "";
        const p = new Promise(res => { pendingResolver = res; setTimeout(() => { if (pendingResolver === res) { pendingResolver = null; res(null); } }, 20000); });
        btn.click();
        const cap = await p;
        if (cap && cap.buffer) {
          const fn = buildPrefixedPdfFilename(item, cap.filename);
          let uName = fn, c = 2;
          while (usedNames.has(uName.toLowerCase())) { uName = fn.replace(/\.pdf$/i, "_" + c + ".pdf"); c++; }
          usedNames.add(uName.toLowerCase());
          if (asZip) {
            capturedEntries.push({ filename: uName, bytes: new Uint8Array(cap.buffer) });
          } else {
            triggerFileDownload(new Blob([cap.buffer], { type: "application/pdf" }), uName);
          }
          item.status = "done"; done++;
        } else {
          item.status = "error"; item.errorReason = lastHookErr || "Timeout 20 dtk"; failed++;
          batchErrors.push(recordError(item, asZip ? "ZIP" : "Individu", item.errorReason));
        }
      } else {
        btn.click(); item.status = "done"; done++;
      }
      processed++;
      sendProgress({ finished: false, asZip, downloadMode, processed, done, failed, total: targets.length, currentNomor: item.nomor, currentNama: item.nama || "", delayMs, startedAt });
      await sleep(delayMs);
    }
    if (useInterceptor) {
      document.documentElement.dataset.coretaxZipCapture = "0";
      window.postMessage({ source: "CORETAX_ZIP_CTRL", active: false }, "*");
      window.removeEventListener("message", onMsg);
      await sleep(80);
    }
    if (asZip && capturedEntries.length) {
      if (batchErrors.length) capturedEntries.push({ filename: "_CATATAN_ERROR.txt", bytes: new TextEncoder().encode(formatErrorsTxt(batchErrors)) });
      triggerZipDownload(createZip(capturedEntries), "Coretax_" + sanitize(activeModule.name) + "_" + dateTimeStamp() + ".zip");
    }
    isDownloading = false; const finMode = downloadMode; downloadMode = null;
    sendProgress({ finished: true, stopped: stopRequested, asZip, downloadMode: finMode, processed, done, failed, total: targets.length, startedAt });
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === "SCAN_ROWS") {
      if (msg.moduleOverride) manualModuleId = msg.moduleOverride;
      sendResponse({ ok: true, ...scanActivePage(), isDownloading, downloadMode });
    } else if (msg.type === "START_DOWNLOAD") {
      startPageDownload(msg.selectedIds || [], msg.delayMs || 1200, !!msg.asZip);
      sendResponse({ ok: true });
    } else if (msg.type === "START_MASA_DOWNLOAD") {
      startMasaDownload(msg);
      sendResponse({ ok: true });
    } else if (msg.type === "STOP_DOWNLOAD") {
      stopRequested = true; sendResponse({ ok: true });
    } else if (msg.type === "CLEAR_ERROR_LOGS") {
      errorLogs = []; sendResponse({ ok: true, errorLogs });
    } else if (msg.type === "GET_STATE") {
      activeModule = detectActiveModule(getPrimaryTable());
      sendResponse({ ok: true, rows: serializeRows(), module: activeModule, isDownloading, downloadMode, errorLogs, lastProgress });
    }
    return true;
  });
})();