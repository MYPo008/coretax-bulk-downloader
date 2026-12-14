/**
 * Coretax Bulk Downloader v3.0.0 - Native Side Panel Controller
 * Side Panel tetap terbuka di halaman mana pun; saat di luar https://coretaxdjp.pajak.go.id/,
 * area kerja dikunci dengan Modal Error Overlay (inert + disabled) sementara Footer & Banner Auto-Update tetap aktif.
 */
const CORETAX_ORIGIN_PREFIX = "https://coretaxdjp.pajak.go.id/";
const ZOOM_STORAGE_KEY = "panelZoomPrefs";
const SOUND_STORAGE_KEY = "panelSoundMuted";
const ZOOM_MIN = 0.75;
const ZOOM_MAX = 1.30;
const ZOOM_STEP = 0.10;
let rows = [];
let errorLogs = [];
let errLogExpanded = true;
let searchKeyword = "";
let isDownloading = false;
let downloadMode = null;
let isCoretaxAllowed = false;
let workspaceLocked = null;
let latestUpdateInfo = null;
let pendingDirHandle = null;
let updateFeedbackTimer = null;
let dlNotifyTimer = null;
let soundMuted = false;
let soundPrefsLoaded = false;
let zoomPrefs = { mode: "auto", manualZoom: 1 };
let currentPanelZoom = 1;
let zoomPrefsLoaded = false;

const btnZoomOut = document.getElementById("btnZoomOut");
const btnZoomMode = document.getElementById("btnZoomMode");
const btnZoomIn = document.getElementById("btnZoomIn");
const btnToggleSound = document.getElementById("btnToggleSound");
const dlNotifyBox = document.getElementById("dlNotifyBox");
const dlNotifyTitle = document.getElementById("dlNotifyTitle");
const dlNotifySub = document.getElementById("dlNotifySub");
const btnDismissDlNotify = document.getElementById("btnDismissDlNotify");
const updateBanner = document.getElementById("updateBanner");
const updateTitle = document.getElementById("updateTitle");
const updateSub = document.getElementById("updateSub");
const updateChangelog = document.getElementById("updateChangelog");
const updateProgress = document.getElementById("updateProgress");
const updateProgressText = document.getElementById("updateProgressText");
const updateBarFill = document.getElementById("updateBarFill");
const updateDirWarn = document.getElementById("updateDirWarn");
const updateFeedback = document.getElementById("updateFeedback");
const updateFeedbackText = document.getElementById("updateFeedbackText");
const btnDismissFeedback = document.getElementById("btnDismissFeedback");
const btnConfirmDirWrite = document.getElementById("btnConfirmDirWrite");
const btnCancelDirWrite = document.getElementById("btnCancelDirWrite");
const btnDirectUpdate = document.getElementById("btnDirectUpdate");
const btnZipUpdate = document.getElementById("btnZipUpdate");
const btnDismissUpdate = document.getElementById("btnDismissUpdate");
const urlGuardModal = document.getElementById("urlGuardModal");
const mainWorkspace = document.getElementById("mainWorkspace");
const btnOpenCoretax = document.getElementById("btnOpenCoretax");
const statusBar = document.getElementById("statusBar");
const dlProgressCard = document.getElementById("dlProgressCard");
const dlProgDot = document.getElementById("dlProgDot");
const dlProgLabel = document.getElementById("dlProgLabel");
const dlProgCounter = document.getElementById("dlProgCounter");
const dlProgPct = document.getElementById("dlProgPct");
const dlProgBarFill = document.getElementById("dlProgBarFill");
const dlProgDoc = document.getElementById("dlProgDoc");
const dlProgOk = document.getElementById("dlProgOk");
const dlProgFail = document.getElementById("dlProgFail");
const dlProgEta = document.getElementById("dlProgEta");
const rowList = document.getElementById("rowList");
const btnScan = document.getElementById("btnScan");
const searchInput = document.getElementById("searchInput");
const delaySelect = document.getElementById("delaySelect");
const checkAll = document.getElementById("checkAll");
const countLabel = document.getElementById("countLabel");
const btnDlIndiv = document.getElementById("btnDlIndiv");
const btnDlZip = document.getElementById("btnDlZip");
const btnDownloadMasa = document.getElementById("btnDownloadMasa");
const btnStop = document.getElementById("btnStop");
const masaBulan = document.getElementById("masaBulan");
const masaTahun = document.getElementById("masaTahun");
const splitLimit = document.getElementById("splitLimit");
const errLogBox = document.getElementById("errLogBox");
const errLogCount = document.getElementById("errLogCount");
const errLogArrow = document.getElementById("errLogArrow");
const errLogList = document.getElementById("errLogList");
const btnToggleErrLog = document.getElementById("btnToggleErrLog");
const btnCopyErrLog = document.getElementById("btnCopyErrLog");
const btnExportErrLog = document.getElementById("btnExportErrLog");
const btnClearErrLog = document.getElementById("btnClearErrLog");

function escHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showIdleStatus(text) {
  if (dlProgressCard) dlProgressCard.classList.remove("show");
  if (statusBar) {
    statusBar.classList.remove("status-hidden");
    if (typeof text === "string") statusBar.textContent = text;
  }
}

function formatEtaText(remItems, delayMs, startedAt, processed) {
  if (remItems <= 0) return "";
  let secPerItem = Math.max(1.2, ((delayMs || 1500) + 600) / 1000);
  if (startedAt && processed >= 2) {
    const elapsedSec = (Date.now() - startedAt) / 1000;
    if (elapsedSec > 0) secPerItem = elapsedSec / processed;
  }
  const totalSec = Math.max(1, Math.round(remItems * secPerItem));
  if (totalSec < 60) return "~" + totalSec + "d";
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return "~" + m + "m " + String(s).padStart(2, "0") + "d";
}

function renderDownloadProgress(msg) {
  if (!dlProgressCard || !msg) return;
  dlProgressCard.classList.add("show");
  if (statusBar) statusBar.classList.add("status-hidden");

  const mode = msg.downloadMode || (msg.asZip ? "zip" : "individual");
  const isFinished = !!msg.finished;
  const isStopped = !!msg.stopped;
  const isCooldown = !isFinished && mode === "masa" && !!msg.cooldownSec;

  let current = 0, total = 0, pct = 0;
  let label = "Mengunduh";
  let barColor = "#059669";
  let badgeBg = "#ecfdf5";
  let badgeColor = "#047857";
  let docText = msg.currentNomor
    ? (msg.currentNomor + (msg.currentNama ? (" • " + msg.currentNama) : ""))
    : "Menyiapkan dokumen...";
  let okNum = 0, failNum = msg.failed || 0, etaText = "";

  if (mode === "masa") {
    barColor = "#0d9488"; badgeBg = "#f0fdfa"; badgeColor = "#0f766e";
    okNum = msg.totalDone || 0;
    const pStr = String(msg.partNumber || 1).padStart(2, "0");
    if (isFinished) {
      current = okNum;
      total = Math.max(1, okNum);
      pct = isStopped ? Math.min(99, Math.round(((msg.partCount || 0) / Math.max(1, msg.splitLimit || 100)) * 100)) : 100;
      label = isStopped ? "Download Dihentikan" : "Download 1 Masa Selesai!";
      barColor = isStopped ? "#d97706" : "#059669";
      badgeBg = isStopped ? "#fffbeb" : "#ecfdf5";
      badgeColor = isStopped ? "#b45309" : "#047857";
      docText = isStopped ? ("Dihentikan (" + okNum + " dokumen selesai)") : ("Total " + okNum + " dokumen selesai dikemas ke ZIP.");
    } else if (isCooldown) {
      const cdTotal = msg.cooldownTotal || 6;
      const cdRem = msg.cooldownSec || 0;
      current = Math.max(0, cdTotal - cdRem);
      total = cdTotal;
      pct = Math.round((current / cdTotal) * 100);
      label = "Cool-down Anti Rate-Limit";
      barColor = "#d97706"; badgeBg = "#fffbeb"; badgeColor = "#b45309";
      docText = "Menunggu " + cdRem + " dtk sebelum lanjut Part " + pStr + "...";
    } else {
      current = msg.partCount || 0;
      total = msg.splitLimit || 100;
      pct = Math.min(100, Math.round((current / Math.max(1, total)) * 100));
      label = "1 Masa • Part " + pStr + " (Hal " + (msg.page || 1) + ")";
      if (msg.masaStatus) docText = msg.masaStatus;
      etaText = formatEtaText(Math.max(0, total - current), msg.delayMs, msg.startedAt, okNum);
    }
  } else {
    const isZip = mode === "zip" || !!msg.asZip;
    barColor = isZip ? "#059669" : "#c94a4a";
    badgeBg = isZip ? "#ecfdf5" : "#fef2f2";
    badgeColor = isZip ? "#047857" : "#b91c1c";
    total = Math.max(1, msg.total || 0);
    okNum = msg.done || 0;
    const processed = typeof msg.processed === "number" ? msg.processed : (okNum + failNum);
    current = Math.min(total, processed);
    pct = Math.min(100, Math.round((current / total) * 100));
    if (isFinished) {
      if (isStopped) {
        label = "Download Dihentikan";
        barColor = "#d97706"; badgeBg = "#fffbeb"; badgeColor = "#b45309";
        docText = "Dihentikan di " + current + "/" + total + " dokumen.";
      } else if (okNum > 0) {
        label = isZip ? "Download Massal ZIP Sukses!" : "Download Massal PDF Sukses!";
        barColor = "#059669"; badgeBg = "#ecfdf5"; badgeColor = "#047857";
        pct = 100;
        docText = okNum + " dari " + total + " dokumen berhasil" + (failNum ? (" • " + failNum + " gagal") : ".");
      } else {
        label = "Selesai (0 Berhasil)";
        barColor = "#dc2626"; badgeBg = "#fef2f2"; badgeColor = "#b91c1c";
        docText = "Tidak ada dokumen yang berhasil diunduh.";
      }
    } else {
      label = isZip ? "Mengemas ZIP" : "Mengunduh PDF";
      etaText = formatEtaText(Math.max(0, total - current), msg.delayMs, msg.startedAt, current);
    }
  }

  if (dlProgLabel) dlProgLabel.textContent = label;
  if (dlProgCounter) {
    dlProgCounter.textContent = isCooldown ? ((msg.cooldownSec || 0) + " dtk") : (current + " / " + total);
    dlProgCounter.style.backgroundColor = badgeBg;
    dlProgCounter.style.color = badgeColor;
  }
  if (dlProgPct) {
    dlProgPct.textContent = pct + "%";
    dlProgPct.style.color = badgeColor;
  }
  if (dlProgDot) {
    dlProgDot.style.backgroundColor = barColor;
    dlProgDot.classList.toggle("live", !isFinished);
  }
  if (dlProgBarFill) {
    dlProgBarFill.style.width = pct + "%";
    dlProgBarFill.style.backgroundColor = barColor;
    dlProgBarFill.classList.toggle("anim", !isFinished);
  }
  if (dlProgDoc) dlProgDoc.textContent = docText;
  if (dlProgOk) dlProgOk.textContent = "\u2713 " + okNum;
  if (dlProgFail) {
    dlProgFail.textContent = "\u2715 " + failNum;
    dlProgFail.classList.toggle("show", failNum > 0);
  }
  if (dlProgEta) dlProgEta.textContent = etaText;
}

function renderErrorLogs() {
  if (!errLogBox) return;
  errLogCount.textContent = String(errorLogs.length);
  errLogBox.classList.toggle("show", errorLogs.length > 0);
  errLogList.style.display = errLogExpanded ? "flex" : "none";
  errLogArrow.textContent = errLogExpanded ? "▾" : "▸";
  errLogList.innerHTML = errorLogs.map(e => "<div class=errlog-item><div><b>[" + escHtml(e.time) + "] " + escHtml(e.nomor) + "</b> (" + escHtml(e.nama) + ")</div><div style=color:#991b1b;>&rarr; " + escHtml(e.reason) + "</div></div>").join("");
}

function buildErrorLogTxt() {
  const head = ["=== CATATAN ERROR CORETAX BULK DOWNLOADER v3.0.0 ===", "Tanggal: " + new Date().toLocaleString("id-ID"), "Total: " + errorLogs.length, ""];
  return head.concat(errorLogs.map((e, i) => "[" + (i + 1) + "] " + e.time + " | " + e.modul + " (" + e.mode + ") | " + e.nomor + " - " + e.nama + " -> " + e.reason)).join("\n");
}

if (btnToggleErrLog) btnToggleErrLog.addEventListener("click", () => { errLogExpanded = !errLogExpanded; renderErrorLogs(); });
if (btnCopyErrLog) btnCopyErrLog.addEventListener("click", () => {
  if (!errorLogs.length) return;
  const ta = document.createElement("textarea"); ta.value = buildErrorLogTxt();
  document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); } catch (e) {} ta.remove();
  statusBar.textContent = "Catatan error berhasil disalin.";
});
if (btnExportErrLog) btnExportErrLog.addEventListener("click", () => {
  if (!errorLogs.length) return;
  const url = URL.createObjectURL(new Blob([buildErrorLogTxt()], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = "Coretax_ErrorLog_v3.0.0.txt";
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
});
if (btnClearErrLog) btnClearErrLog.addEventListener("click", async () => {
  errorLogs = []; renderErrorLogs();
  try { if (isCoretaxAllowed) await sendTab({ type: "CLEAR_ERROR_LOGS" }); } catch (e) {}
  statusBar.textContent = "Catatan error dibersihkan.";
});

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function clampZoom(z) {
  const num = Number(z);
  if (!Number.isFinite(num) || num <= 0) return 1;
  return Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, num)) * 100) / 100;
}

function saveZoomPrefs() {
  if (!chrome.storage || !chrome.storage.local) return;
  try {
    chrome.storage.local.set({ [ZOOM_STORAGE_KEY]: zoomPrefs });
  } catch (e) {}
}

async function loadZoomPrefs() {
  if (zoomPrefsLoaded) return;
  zoomPrefsLoaded = true;
  if (!chrome.storage || !chrome.storage.local) return;
  try {
    const data = await chrome.storage.local.get([ZOOM_STORAGE_KEY]);
    const saved = data && data[ZOOM_STORAGE_KEY];
    if (saved && (saved.mode === "auto" || saved.mode === "manual")) {
      zoomPrefs = {
        mode: saved.mode,
        manualZoom: clampZoom(saved.manualZoom || 1)
      };
    }
  } catch (e) {}
}

function applyPanelZoom(rawZoom) {
  const z = clampZoom(rawZoom);
  currentPanelZoom = z;
  document.documentElement.style.setProperty("--panel-zoom", String(z));
  const pct = Math.round(z * 100) + "%";
  if (btnZoomMode) {
    const isAuto = zoomPrefs.mode === "auto";
    btnZoomMode.classList.toggle("is-auto", isAuto);
    btnZoomMode.textContent = (isAuto ? "Auto " : "Fix ") + pct;
    btnZoomMode.title = isAuto
      ? ("Mode Auto: mengikuti zoom tab browser (" + pct + "). Klik untuk kunci manual di 100%.")
      : ("Mode Manual (" + pct + "). Klik untuk kembali ke Auto (ikuti zoom tab browser).");
  }
  if (btnZoomOut) btnZoomOut.disabled = z <= ZOOM_MIN;
  if (btnZoomIn) btnZoomIn.disabled = z >= ZOOM_MAX;
}

async function syncZoomFromActiveTab() {
  await loadZoomPrefs();
  if (zoomPrefs.mode !== "auto") {
    applyPanelZoom(zoomPrefs.manualZoom);
    return;
  }
  try {
    const tab = await getActiveTab();
    if (tab && typeof tab.id === "number" && chrome.tabs && chrome.tabs.getZoom) {
      const tabZoom = await chrome.tabs.getZoom(tab.id);
      applyPanelZoom(tabZoom);
      return;
    }
  } catch (e) {}
  applyPanelZoom(1);
}

function setManualZoomStep(delta) {
  const next = clampZoom(currentPanelZoom + delta);
  zoomPrefs = { mode: "manual", manualZoom: next };
  saveZoomPrefs();
  applyPanelZoom(next);
}

function resetZoomToAuto() {
  zoomPrefs = { mode: "auto", manualZoom: zoomPrefs.manualZoom || 1 };
  saveZoomPrefs();
  syncZoomFromActiveTab();
}

if (btnZoomOut) btnZoomOut.addEventListener("click", () => setManualZoomStep(-ZOOM_STEP));
if (btnZoomIn) btnZoomIn.addEventListener("click", () => setManualZoomStep(ZOOM_STEP));
if (btnZoomMode) {
  btnZoomMode.addEventListener("click", () => {
    if (zoomPrefs.mode === "auto") {
      zoomPrefs = { mode: "manual", manualZoom: 1 };
      saveZoomPrefs();
      applyPanelZoom(1);
    } else {
      resetZoomToAuto();
    }
  });
}

window.addEventListener("wheel", (e) => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  setManualZoomStep(e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP);
}, { passive: false });

window.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey)) return;
  if (e.key === "+" || e.key === "=") {
    e.preventDefault();
    setManualZoomStep(ZOOM_STEP);
  } else if (e.key === "-" || e.key === "_") {
    e.preventDefault();
    setManualZoomStep(-ZOOM_STEP);
  } else if (e.key === "0") {
    e.preventDefault();
    resetZoomToAuto();
  }
});

if (chrome.tabs && chrome.tabs.onZoomChange) {
  chrome.tabs.onZoomChange.addListener(async (zoomChangeInfo) => {
    if (zoomPrefs.mode !== "auto") return;
    try {
      const activeTab = await getActiveTab();
      if (activeTab && activeTab.id === zoomChangeInfo.tabId) {
        applyPanelZoom(zoomChangeInfo.newZoomFactor);
      }
    } catch (e) {}
  });
}

function setWorkspaceLocked(locked) {
  workspaceLocked = locked;
  if (urlGuardModal) {
    urlGuardModal.classList.toggle("show", locked);
    urlGuardModal.setAttribute("aria-hidden", locked ? "false" : "true");
  }
  if (mainWorkspace) {
    mainWorkspace.classList.toggle("locked", locked);
    mainWorkspace.inert = locked;
    if (locked) {
      mainWorkspace.setAttribute("inert", "");
      mainWorkspace.setAttribute("aria-hidden", "true");
    } else {
      mainWorkspace.removeAttribute("inert");
      mainWorkspace.removeAttribute("aria-hidden");
    }
    const controls = mainWorkspace.querySelectorAll("button, input, select, textarea");
    controls.forEach((el) => {
      el.disabled = locked;
    });
  }
}

async function validateCoretaxTab() {
  try {
    const tab = await getActiveTab();
    const url = (tab && tab.url) ? tab.url : "";
    isCoretaxAllowed = url.startsWith(CORETAX_ORIGIN_PREFIX);
    if (!isCoretaxAllowed) {
      rows = [];
      isDownloading = false;
      downloadMode = null;
      if (countLabel) countLabel.textContent = "0/0";
      if (btnStop) btnStop.style.display = "none";
      showIdleStatus("Buka halaman https://coretaxdjp.pajak.go.id/");
      render();
      setWorkspaceLocked(true);
      return false;
    }
    if (workspaceLocked !== false) {
      setWorkspaceLocked(false);
      render();
    }
    return true;
  } catch (e) {
    isCoretaxAllowed = false;
    rows = [];
    isDownloading = false;
    downloadMode = null;
    if (btnStop) btnStop.style.display = "none";
    setWorkspaceLocked(true);
    return false;
  }
}

async function sendTab(msg) {
  const allowed = await validateCoretaxTab();
  if (!allowed) throw new Error("Akses dibatasi! Wajib membuka https://coretaxdjp.pajak.go.id/");
  const tab = await getActiveTab();
  if (!tab || !tab.id) throw new Error("Tab Coretax aktif tidak ditemukan.");
  return chrome.tabs.sendMessage(tab.id, msg);
}

function render() {
  const sel = rows.filter(r => r.checked).length;
  if (countLabel) countLabel.textContent = sel + "/" + rows.length;
  if (checkAll) {
    checkAll.checked = rows.length > 0 && sel === rows.length;
    checkAll.disabled = !isCoretaxAllowed || isDownloading || !rows.length;
  }
  if (masaBulan) masaBulan.disabled = !isCoretaxAllowed || isDownloading;
  if (masaTahun) masaTahun.disabled = !isCoretaxAllowed || isDownloading;
  if (splitLimit) splitLimit.disabled = !isCoretaxAllowed || isDownloading;
  if (delaySelect) delaySelect.disabled = !isCoretaxAllowed || isDownloading;
  if (searchInput) searchInput.disabled = !isCoretaxAllowed;
  btnScan.disabled = !isCoretaxAllowed || isDownloading;
  btnDownloadMasa.disabled = !isCoretaxAllowed || isDownloading;
  btnDlIndiv.disabled = !isCoretaxAllowed || isDownloading || sel === 0;
  btnDlZip.disabled = !isCoretaxAllowed || isDownloading || sel === 0;
  if (btnStop) btnStop.disabled = !isCoretaxAllowed;
  btnDlIndiv.textContent = (isDownloading && downloadMode === "individual") ? "Mengunduh..." : ("Download Massal Terpilih (" + sel + ")");
  btnDlZip.textContent = (isDownloading && downloadMode === "zip") ? "Mengemas ZIP..." : ("Download Massal Jadikan ZIP (" + sel + ")");
  btnStop.style.display = (isCoretaxAllowed && isDownloading) ? "inline-block" : "none";
  if (!rows.length) {
    rowList.innerHTML = "<div style=padding:18px;text-align:center;color:#64748b;font-size:11.5px;>Buka halaman <b>Faktur Pajak</b>, <b>e-Bupot</b>, atau <b>SPT</b> di Coretax lalu klik <b>Scan Halaman Aktif</b>.</div>";
    return;
  }
  const q = searchKeyword;
  const filtered = rows.filter(r => !q ||
    (r.nomor && r.nomor.toLowerCase().includes(q)) ||
    (r.nama && r.nama.toLowerCase().includes(q)) ||
    (r.wp && r.wp.toLowerCase().includes(q)) ||
    (r.meta && r.meta.toLowerCase().includes(q))
  );
  if (!filtered.length) {
    rowList.innerHTML = "<div style=padding:18px;text-align:center;color:#64748b;font-size:11.5px;>Tidak ada dokumen yang cocok dengan pencarian <b>" + escHtml(q) + "</b>.</div>";
    return;
  }
  rowList.innerHTML = filtered.map(r => {
    const pillCls = r.status === "done" ? "done" : r.status === "downloading" ? "downloading" : r.status === "error" ? "error" : "";
    const pillTxt = r.status === "done" ? "Selesai" : r.status === "downloading" ? "Unduh..." : r.status === "error" ? "Gagal" : "Siap";
    const idLbl = escHtml(r.idLabel || "WP");
    const errHtml = r.errorReason ? ("<div class=row-err>&#9888; " + escHtml(r.errorReason) + "</div>") : "";
    return "<label class=row-item>" +
      "<input type=checkbox class=rcb data-id=" + r.id + (r.checked ? " checked" : "") + (!isCoretaxAllowed || isDownloading ? " disabled" : "") + " />" +
      "<div class=row-meta>" +
        "<div class=row-nomor title=\"" + escHtml(r.nomor) + "\">" + escHtml(r.nomor) + "</div>" +
        "<div class=row-nama title=\"" + escHtml(r.nama || "-") + "\">" + escHtml(r.nama || "-") + "</div>" +
        "<div class=row-wp title=\"" + idLbl + ": " + escHtml(r.wp || "-") + "\">" + idLbl + ": " + escHtml(r.wp || "-") + "</div>" +
        "<div class=row-sub title=\"" + escHtml(r.meta || "-") + "\">" + escHtml(r.meta || "-") + "</div>" +
        errHtml +
      "</div>" +
      "<span class=\"pill " + pillCls + "\">" + pillTxt + "</span>" +
    "</label>";
  }).join("");
  rowList.querySelectorAll(".rcb").forEach(cb => cb.addEventListener("change", e => {
    const it = rows.find(x => x.id === parseInt(e.target.dataset.id, 10));
    if (it) it.checked = e.target.checked; render();
  }));
  if (isDownloading) {
    const activePill = rowList.querySelector(".pill.downloading");
    if (activePill && activePill.parentElement) {
      activePill.parentElement.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }
}

if (searchInput) {
  searchInput.addEventListener("input", (e) => {
    searchKeyword = (e.target.value || "").trim().toLowerCase();
    render();
  });
}

if (checkAll) {
  checkAll.addEventListener("change", () => {
    rows.forEach(r => r.checked = checkAll.checked);
    render();
  });
}

if (btnOpenCoretax) {
  btnOpenCoretax.addEventListener("click", () => {
    chrome.tabs.create({ url: CORETAX_ORIGIN_PREFIX });
  });
}

btnScan.addEventListener("click", async () => {
  try {
    showIdleStatus("Memindai halaman aktif Coretax...");
    const res = await sendTab({ type: "SCAN_ROWS" });
    rows = (res && res.rows) || [];
    if (res && Array.isArray(res.errorLogs)) { errorLogs = res.errorLogs; renderErrorLogs(); }
    isDownloading = !!(res && res.isDownloading);
    downloadMode = (res && res.downloadMode) || null;
    if (res && res.module) document.getElementById("ctxTitle").textContent = res.module.name;
    showIdleStatus("Ditemukan " + rows.length + " dokumen.");
    render();
  } catch (e) { showIdleStatus(e.message); }
});

async function runPageBulk(asZip) {
  const selectedIds = rows.filter(r => r.checked).map(r => r.id);
  if (!selectedIds.length) return;
  const delayMs = delaySelect ? (parseInt(delaySelect.value, 10) || 1500) : 1500;
  try {
    isDownloading = true; downloadMode = asZip ? "zip" : "individual";
    render();
    renderDownloadProgress({
      finished: false, asZip, downloadMode,
      processed: 0, done: 0, failed: 0, total: selectedIds.length,
      currentNomor: "Memulai antrean...", delayMs, startedAt: Date.now()
    });
    await sendTab({ type: "START_DOWNLOAD", selectedIds, asZip, delayMs });
  } catch (e) {
    isDownloading = false; downloadMode = null; render();
    showIdleStatus(e.message);
  }
}

btnDlIndiv.addEventListener("click", () => runPageBulk(false));
btnDlZip.addEventListener("click", () => runPageBulk(true));

btnDownloadMasa.addEventListener("click", async () => {
  const bulan = masaBulan ? masaBulan.value : "Oktober";
  const tahun = masaTahun ? masaTahun.value : "2026";
  const limit = splitLimit ? (parseInt(splitLimit.value, 10) || 100) : 100;
  const delayMs = delaySelect ? (parseInt(delaySelect.value, 10) || 1500) : 1500;
  try {
    isDownloading = true; downloadMode = "masa";
    render();
    renderDownloadProgress({
      finished: false, downloadMode: "masa",
      page: 1, partNumber: 1, partCount: 0, splitLimit: limit, totalDone: 0, failed: 0,
      masaStatus: "Memulai Download Per Masa " + bulan + " " + tahun + " (" + limit + "/ZIP)...",
      delayMs, startedAt: Date.now()
    });
    await sendTab({ type: "START_MASA_DOWNLOAD", bulan, tahun, splitLimit: limit, delayMs, resume: false });
  } catch (e) {
    isDownloading = false; downloadMode = null; render();
    showIdleStatus(e.message);
  }
});

btnStop.addEventListener("click", async () => {
  try {
    await sendTab({ type: "STOP_DOWNLOAD" });
    if (dlProgLabel && dlProgressCard && dlProgressCard.classList.contains("show")) {
      dlProgLabel.textContent = "Menghentikan antrean...";
    } else {
      showIdleStatus("Menghentikan antrean download...");
    }
  } catch (e) { showIdleStatus(e.message); }
});

function updateSoundButtonUI() {
  if (!btnToggleSound) return;
  btnToggleSound.classList.toggle("muted", soundMuted);
  btnToggleSound.innerHTML = soundMuted ? "&#128263;" : "&#128266;";
  btnToggleSound.title = soundMuted
    ? "Suara Notifikasi Mati (klik untuk aktifkan)"
    : "Suara Notifikasi Aktif (klik untuk bisukan)";
  btnToggleSound.setAttribute("aria-pressed", soundMuted ? "true" : "false");
}

async function loadSoundPrefs() {
  if (soundPrefsLoaded) return;
  soundPrefsLoaded = true;
  try { if ("speechSynthesis" in window && window.speechSynthesis.getVoices) window.speechSynthesis.getVoices(); } catch (e) {}
  if (chrome.storage && chrome.storage.local) {
    try {
      const data = await chrome.storage.local.get([SOUND_STORAGE_KEY]);
      if (typeof data[SOUND_STORAGE_KEY] === "boolean") {
        soundMuted = data[SOUND_STORAGE_KEY];
      }
    } catch (e) {}
  }
  updateSoundButtonUI();
}

function playSuccessChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99]; // C5 - E5 - G5
    const now = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + idx * 0.1);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.1);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.1 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.1 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.1);
      osc.stop(now + idx * 0.1 + 0.3);
    });
    setTimeout(() => { try { ctx.close(); } catch (e) {} }, 900);
  } catch (e) {}
}

function speakIndonesian(text) {
  try {
    if (!("speechSynthesis" in window) || !text) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "id-ID";
    utter.rate = 1.0;
    utter.pitch = 1.0;
    const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
    const idVoice = voices.find(v => v.lang && v.lang.toLowerCase().startsWith("id"));
    if (idVoice) utter.voice = idVoice;
    window.speechSynthesis.speak(utter);
  } catch (e) {}
}

function hideDlNotify() {
  if (dlNotifyTimer) { clearTimeout(dlNotifyTimer); dlNotifyTimer = null; }
  if (dlNotifyBox) dlNotifyBox.classList.remove("show");
}

function showDlNotify(title, sub) {
  if (!dlNotifyBox || !dlNotifyTitle) return;
  hideDlNotify();
  dlNotifyTitle.textContent = title;
  if (dlNotifySub) dlNotifySub.textContent = sub || "";
  dlNotifyBox.classList.add("show");
  dlNotifyTimer = setTimeout(hideDlNotify, 9000);
}

function handleDownloadFinishedNotification(msg) {
  if (!msg || !msg.finished || msg.stopped) return;
  const isZipMode = msg.downloadMode === "masa" || msg.downloadMode === "zip" || !!msg.asZip;
  const countDone = msg.downloadMode === "masa" ? (msg.totalDone || 0) : (msg.done || 0);
  if (countDone <= 0) return;
  const title = isZipMode ? "Download Massal ZIP Sukses!" : "Download Massal PDF Sukses!";
  const sub = msg.downloadMode === "masa"
    ? ("Total " + countDone + " dokumen selesai dikemas ke ZIP.")
    : (isZipMode
      ? (countDone + " dari " + (msg.total || countDone) + " dokumen berhasil dikemas ke ZIP.")
      : (countDone + " dari " + (msg.total || countDone) + " dokumen PDF berhasil diunduh."));
  showDlNotify(title, sub);
  if (!soundMuted) {
    playSuccessChime();
    setTimeout(() => speakIndonesian(title), 360);
  }
}

if (btnDismissDlNotify) btnDismissDlNotify.addEventListener("click", hideDlNotify);
if (btnToggleSound) {
  btnToggleSound.addEventListener("click", () => {
    soundMuted = !soundMuted;
    updateSoundButtonUI();
    if (chrome.storage && chrome.storage.local) {
      try { chrome.storage.local.set({ [SOUND_STORAGE_KEY]: soundMuted }); } catch (e) {}
    }
    if (!soundMuted) playSuccessChime();
  });
}

chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || msg.type !== "BPPU_PROGRESS") return;
  if (msg.finished) handleDownloadFinishedNotification(msg);
  if (!isCoretaxAllowed) return;
  rows = msg.rows || rows;
  if (Array.isArray(msg.errorLogs)) { errorLogs = msg.errorLogs; renderErrorLogs(); }
  isDownloading = !msg.finished;
  downloadMode = msg.finished ? null : (msg.downloadMode || (msg.asZip ? "zip" : "individual"));
  if (msg.module) document.getElementById("ctxTitle").textContent = msg.module.name;
  renderDownloadProgress(msg);
  render();
});

const btnCheckUpdate = document.getElementById("btnCheckUpdate");
function hideUpdateFeedback() {
  if (updateFeedbackTimer) { clearTimeout(updateFeedbackTimer); updateFeedbackTimer = null; }
  if (updateFeedback) updateFeedback.classList.remove("show", "info", "error");
}
function showUpdateFeedback(message, variant = "info", autoHideMs = 4500) {
  if (!updateFeedback || !updateFeedbackText) return;
  hideUpdateFeedback();
  updateFeedbackText.textContent = message;
  updateFeedback.classList.add("show", variant === "error" ? "error" : "info");
  if (autoHideMs > 0) {
    updateFeedbackTimer = setTimeout(hideUpdateFeedback, autoHideMs);
  }
}
if (btnDismissFeedback) btnDismissFeedback.addEventListener("click", hideUpdateFeedback);

function showUpdateBanner(info) {
  if (!updateBanner || !info) return;
  hideUpdateFeedback();
  latestUpdateInfo = info;
  updateTitle.innerHTML = "&#128640; Update Tersedia: v" + escHtml(info.remoteVersion);
  updateSub.textContent = info.releaseDate
    ? ("Rilis " + info.releaseDate + " • Versi Anda: v" + info.localVersion)
    : ("Versi Anda: v" + info.localVersion);
  if (Array.isArray(info.changelog) && info.changelog.length) {
    updateChangelog.innerHTML = info.changelog.map(c => "<li>" + escHtml(c) + "</li>").join("");
    updateChangelog.style.display = "block";
  } else {
    updateChangelog.style.display = "none";
  }
  if (updateDirWarn) updateDirWarn.classList.remove("show");
  updateBanner.classList.add("show");
}

function checkUpdateFromGitHub(force) {
  if (force && btnCheckUpdate) {
    btnCheckUpdate.disabled = true;
    btnCheckUpdate.textContent = "Mengecek...";
  }
  chrome.runtime.sendMessage({ type: "CHECK_UPDATE", force: !!force }, (info) => {
    if (btnCheckUpdate) {
      btnCheckUpdate.disabled = false;
      btnCheckUpdate.innerHTML = "&#8635; Cek Update";
    }
    if (chrome.runtime.lastError || !info) {
      if (force) {
        statusBar.textContent = "Gagal memeriksa pembaruan.";
        showUpdateFeedback("Gagal memeriksa pembaruan.", "error");
      }
      return;
    }
    if (!info.ok) {
      if (force) {
        const msg = "Gagal cek GitHub: " + (info.error || "Offline");
        statusBar.textContent = msg;
        showUpdateFeedback(msg, "error");
      }
      return;
    }
    if (info.hasUpdate) {
      showUpdateBanner(info);
      if (force) statusBar.textContent = "Update baru ditemukan: v" + info.remoteVersion + "!";
    } else if (force) {
      const msg = "Sudah versi terbaru (v" + info.localVersion + ").";
      statusBar.textContent = msg;
      showUpdateFeedback(msg, "info");
    }
  });
}

async function writeBlobToFolder(rootHandle, relativePath, blob) {
  const parts = relativePath.split("/").filter(Boolean);
  let dirHandle = rootHandle;
  for (let i = 0; i < parts.length - 1; i++) {
    dirHandle = await dirHandle.getDirectoryHandle(parts[i], { create: true });
  }
  const fileHandle = await dirHandle.getFileHandle(parts[parts.length - 1], { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(blob);
  await writable.close();
}

async function executeFolderOverwrite(dirHandle) {
  if (!latestUpdateInfo || !dirHandle) return;
  if (updateDirWarn) updateDirWarn.classList.remove("show");
  btnDirectUpdate.disabled = true;
  btnZipUpdate.disabled = true;
  updateProgress.classList.add("show");
  try {
    const files = latestUpdateInfo.files || [];
    const baseUrl = latestUpdateInfo.rawBaseUrl.endsWith("/") ? latestUpdateInfo.rawBaseUrl : (latestUpdateInfo.rawBaseUrl + "/");
    for (let i = 0; i < files.length; i++) {
      const filePath = files[i];
      const pct = Math.round(((i + 1) / files.length) * 100);
      updateProgressText.textContent = "Memperbarui (" + (i + 1) + "/" + files.length + "): " + filePath;
      updateBarFill.style.width = pct + "%";
      const resp = await fetch(baseUrl + filePath + "?t=" + Date.now(), { cache: "no-store" });
      if (!resp.ok) throw new Error("Gagal mengunduh " + filePath + " (HTTP " + resp.status + ")");
      await writeBlobToFolder(dirHandle, filePath, await resp.blob());
    }
    updateProgressText.textContent = "Selesai! v" + latestUpdateInfo.remoteVersion + " terpasang. Me-reload ekstensi...";
    updateBarFill.style.width = "100%";
    setTimeout(() => chrome.runtime.sendMessage({ type: "RELOAD_EXTENSION" }), 900);
  } catch (err) {
    btnDirectUpdate.disabled = false;
    btnZipUpdate.disabled = false;
    updateProgressText.textContent = "Error: " + (err && err.message ? err.message : "Gagal menulis folder.");
    statusBar.textContent = "Gagal update ke folder. Coba gunakan Download ZIP.";
    showUpdateFeedback("Gagal update ke folder. Coba gunakan Download ZIP.", "error", 6000);
  }
}

if (btnDirectUpdate) {
  btnDirectUpdate.addEventListener("click", async () => {
    if (!latestUpdateInfo) return;
    if (!window.showDirectoryPicker) {
      const msg = "Browser tidak mendukung pilih folder langsung. Gunakan Download ZIP.";
      statusBar.textContent = msg;
      showUpdateFeedback(msg, "error", 6000);
      return;
    }
    try {
      const dirHandle = await window.showDirectoryPicker({ mode: "readwrite" });
      let hasManifest = false;
      try { await dirHandle.getFileHandle("manifest.json"); hasManifest = true; } catch (e) {}
      if (!hasManifest) {
        pendingDirHandle = dirHandle;
        if (updateDirWarn) updateDirWarn.classList.add("show");
        return;
      }
      await executeFolderOverwrite(dirHandle);
    } catch (err) {
      if (err && err.name === "AbortError") return;
      const msg = "Gagal membuka folder: " + (err && err.message ? err.message : "Error");
      statusBar.textContent = msg;
      showUpdateFeedback(msg, "error", 6000);
    }
  });
}
if (btnConfirmDirWrite) btnConfirmDirWrite.addEventListener("click", () => { const h = pendingDirHandle; pendingDirHandle = null; executeFolderOverwrite(h); });
if (btnCancelDirWrite) btnCancelDirWrite.addEventListener("click", () => { pendingDirHandle = null; if (updateDirWarn) updateDirWarn.classList.remove("show"); });
if (btnZipUpdate) btnZipUpdate.addEventListener("click", () => {
  const url = (latestUpdateInfo && latestUpdateInfo.zipDownloadUrl) || "https://github.com/MYPo008/coretax-bulk-downloader/releases/latest/download/coretax-bulk-downloader.zip";
  chrome.tabs.create({ url });
});
if (btnDismissUpdate) btnDismissUpdate.addEventListener("click", () => updateBanner.classList.remove("show"));
if (btnCheckUpdate) btnCheckUpdate.addEventListener("click", () => checkUpdateFromGitHub(true));

const aboutModal = document.getElementById("aboutModal");
const btnAboutUs = document.getElementById("btnAboutUs");
const btnCloseAbout = document.getElementById("btnCloseAbout");
const btnCloseAboutX = document.getElementById("btnCloseAboutX");
if (aboutModal && btnAboutUs) {
  const openAbout = () => aboutModal.classList.add("open");
  const closeAbout = () => aboutModal.classList.remove("open");
  btnAboutUs.addEventListener("click", openAbout);
  if (btnCloseAbout) btnCloseAbout.addEventListener("click", closeAbout);
  if (btnCloseAboutX) btnCloseAboutX.addEventListener("click", closeAbout);
  aboutModal.addEventListener("click", (e) => { if (e.target === aboutModal) closeAbout(); });
}

async function initSidePanel() {
  loadSoundPrefs();
  syncZoomFromActiveTab();
  checkUpdateFromGitHub(false);
  const allowed = await validateCoretaxTab();
  if (!allowed) return;
  showIdleStatus("Terhubung dengan Coretax DJP. Siap memindai.");
  sendTab({ type: "GET_STATE" }).then(res => {
    if (res && res.module) document.getElementById("ctxTitle").textContent = res.module.name;
    if (res && Array.isArray(res.errorLogs)) { errorLogs = res.errorLogs; renderErrorLogs(); }
    if (res && res.rows) {
      rows = res.rows;
      isDownloading = !!res.isDownloading;
      downloadMode = res.downloadMode || null;
      if (isDownloading && res.lastProgress) {
        renderDownloadProgress(res.lastProgress);
      }
      render();
    }
  }).catch(() => {});
}

if (chrome.tabs && chrome.tabs.onActivated) {
  chrome.tabs.onActivated.addListener(() => initSidePanel());
}
if (chrome.tabs && chrome.tabs.onUpdated) {
  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (tab && !tab.active) return;
    if (changeInfo.url || changeInfo.status === "complete") initSidePanel();
  });
}

initSidePanel();