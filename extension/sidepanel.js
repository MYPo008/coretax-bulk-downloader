/**
 * Coretax Bulk Downloader v2.2.1 - Native Side Panel Controller
 * Akses Side Panel dibatasi ketat hanya untuk https://coretaxdjp.pajak.go.id/
 */
const CORETAX_ORIGIN_PREFIX = "https://coretaxdjp.pajak.go.id/";
let rows = [];
let errorLogs = [];
let errLogExpanded = true;
let searchKeyword = "";
let isDownloading = false;
let downloadMode = null;
let isCoretaxAllowed = false;

const urlGuardBox = document.getElementById("urlGuardBox");
const mainWorkspace = document.getElementById("mainWorkspace");
const btnOpenCoretax = document.getElementById("btnOpenCoretax");
const statusBar = document.getElementById("statusBar");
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

function renderErrorLogs() {
  if (!errLogBox) return;
  errLogCount.textContent = String(errorLogs.length);
  errLogBox.classList.toggle("show", errorLogs.length > 0);
  errLogList.style.display = errLogExpanded ? "flex" : "none";
  errLogArrow.textContent = errLogExpanded ? "▾" : "▸";
  errLogList.innerHTML = errorLogs.map(e => "<div class=errlog-item><div><b>[" + escHtml(e.time) + "] " + escHtml(e.nomor) + "</b> (" + escHtml(e.nama) + ")</div><div style=color:#991b1b;>&rarr; " + escHtml(e.reason) + "</div></div>").join("");
}

function buildErrorLogTxt() {
  const head = ["=== CATATAN ERROR CORETAX BULK DOWNLOADER v2.2.1 ===", "Tanggal: " + new Date().toLocaleString("id-ID"), "Total: " + errorLogs.length, ""];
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
  const a = document.createElement("a"); a.href = url; a.download = "Coretax_ErrorLog_v2.2.1.txt";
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

async function validateCoretaxTab() {
  try {
    const tab = await getActiveTab();
    const url = (tab && tab.url) ? tab.url : "";
    isCoretaxAllowed = url.startsWith(CORETAX_ORIGIN_PREFIX);
    urlGuardBox.classList.toggle("show", !isCoretaxAllowed);
    mainWorkspace.classList.toggle("locked", !isCoretaxAllowed);
    btnScan.disabled = !isCoretaxAllowed || isDownloading;
    btnDownloadMasa.disabled = !isCoretaxAllowed || isDownloading;
    if (searchInput) searchInput.disabled = !isCoretaxAllowed;
    if (checkAll) checkAll.disabled = !isCoretaxAllowed || isDownloading;
    if (!isCoretaxAllowed) {
      rows = [];
      if (countLabel) countLabel.textContent = "0/0";
      btnDlIndiv.disabled = true;
      btnDlZip.disabled = true;
      btnStop.style.display = "none";
      return false;
    }
    return true;
  } catch (e) {
    isCoretaxAllowed = false;
    urlGuardBox.classList.add("show");
    mainWorkspace.classList.add("locked");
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
  btnScan.disabled = !isCoretaxAllowed || isDownloading;
  btnDownloadMasa.disabled = !isCoretaxAllowed || isDownloading;
  btnDlIndiv.disabled = !isCoretaxAllowed || isDownloading || sel === 0;
  btnDlZip.disabled = !isCoretaxAllowed || isDownloading || sel === 0;
  btnDlIndiv.textContent = (isDownloading && downloadMode === "individual") ? "Mengunduh..." : ("Download Massal Terpilih (" + sel + ")");
  btnDlZip.textContent = (isDownloading && downloadMode === "zip") ? "Mengemas ZIP..." : ("Download Massal Jadikan ZIP (" + sel + ")");
  btnStop.style.display = isDownloading ? "inline-block" : "none";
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
      "<input type=checkbox class=rcb data-id=" + r.id + (r.checked ? " checked" : "") + (isDownloading ? " disabled" : "") + " />" +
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
    statusBar.textContent = "Memindai halaman aktif Coretax...";
    const res = await sendTab({ type: "SCAN_ROWS" });
    rows = (res && res.rows) || [];
    if (res && Array.isArray(res.errorLogs)) { errorLogs = res.errorLogs; renderErrorLogs(); }
    isDownloading = !!(res && res.isDownloading);
    downloadMode = (res && res.downloadMode) || null;
    if (res && res.module) document.getElementById("ctxTitle").textContent = res.module.name;
    statusBar.textContent = "Ditemukan " + rows.length + " dokumen.";
    render();
  } catch (e) { statusBar.textContent = e.message; }
});

async function runPageBulk(asZip) {
  const selectedIds = rows.filter(r => r.checked).map(r => r.id);
  if (!selectedIds.length) return;
  const delayMs = delaySelect ? (parseInt(delaySelect.value, 10) || 1500) : 1500;
  try {
    isDownloading = true; downloadMode = asZip ? "zip" : "individual";
    render();
    statusBar.textContent = asZip ? ("Mengemas " + selectedIds.length + " dokumen ke ZIP...") : ("Mengunduh " + selectedIds.length + " dokumen...");
    await sendTab({ type: "START_DOWNLOAD", selectedIds, asZip, delayMs });
  } catch (e) {
    isDownloading = false; downloadMode = null; render();
    statusBar.textContent = e.message;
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
    statusBar.textContent = "Memulai Download Per Masa " + bulan + " " + tahun + " (" + limit + "/ZIP)...";
    await sendTab({ type: "START_MASA_DOWNLOAD", bulan, tahun, splitLimit: limit, delayMs, resume: false });
  } catch (e) {
    isDownloading = false; downloadMode = null; render();
    statusBar.textContent = e.message;
  }
});

btnStop.addEventListener("click", async () => {
  try {
    await sendTab({ type: "STOP_DOWNLOAD" });
    statusBar.textContent = "Menghentikan antrean download...";
  } catch (e) { statusBar.textContent = e.message; }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || msg.type !== "BPPU_PROGRESS") return;
  rows = msg.rows || rows;
  if (Array.isArray(msg.errorLogs)) { errorLogs = msg.errorLogs; renderErrorLogs(); }
  isDownloading = !msg.finished;
  downloadMode = msg.finished ? null : (msg.downloadMode || (msg.asZip ? "zip" : "individual"));
  if (msg.module) document.getElementById("ctxTitle").textContent = msg.module.name;
  if (msg.downloadMode === "masa") {
    if (msg.finished) {
      statusBar.textContent = msg.stopped ? ("Dihentikan (" + (msg.totalDone || 0) + " selesai).") : ("Selesai Download Per Masa! Total " + (msg.totalDone || 0) + " dokumen.");
    } else if (msg.cooldownSec) {
      statusBar.textContent = "Cool-down anti rate-limit: " + msg.cooldownSec + " dtk...";
    } else {
      statusBar.textContent = msg.masaStatus || ("Hal " + (msg.page || 1) + " • Part " + String(msg.partNumber || 1).padStart(2, "0") + ": " + (msg.partCount || 0) + "/" + (msg.splitLimit || 100));
    }
  } else if (msg.finished) {
    statusBar.textContent = msg.asZip ? ("Selesai! " + (msg.done || 0) + " dokumen dikemas ke ZIP.") : ("Selesai! " + (msg.done || 0) + "/" + (msg.total || 0) + " dokumen dipicu.");
  } else {
    statusBar.textContent = (msg.asZip ? "Mengemas ZIP" : "Mengunduh") + " (" + (msg.done || 0) + "/" + (msg.total || 0) + "): " + (msg.currentNomor || "");
  }
  render();
});

const btnCheckUpdate = document.getElementById("btnCheckUpdate");
if (btnCheckUpdate) {
  btnCheckUpdate.addEventListener("click", () => {
    btnCheckUpdate.disabled = true;
    btnCheckUpdate.textContent = "Mengecek...";
    chrome.runtime.sendMessage({ type: "CHECK_UPDATE", force: true }, (info) => {
      btnCheckUpdate.disabled = false;
      btnCheckUpdate.innerHTML = "&#8635; Cek Update";
      if (chrome.runtime.lastError || !info) { statusBar.textContent = "Gagal memeriksa pembaruan."; return; }
      if (!info.ok) { statusBar.textContent = "Gagal cek GitHub: " + (info.error || "Offline"); return; }
      if (info.hasUpdate) {
        statusBar.innerHTML = "Update v" + info.remoteVersion + " tersedia! <a href='" + info.zipDownloadUrl + "' target='_blank' rel='noopener noreferrer' style='color:#0369a1;font-weight:700;text-decoration:underline;'>Download ZIP</a>";
      } else {
        statusBar.textContent = "Sudah versi terbaru (v" + info.localVersion + ").";
      }
    });
  });
}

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
  const allowed = await validateCoretaxTab();
  if (!allowed) return;
  statusBar.textContent = "Terhubung dengan Coretax DJP. Siap memindai.";
  sendTab({ type: "GET_STATE" }).then(res => {
    if (res && res.module) document.getElementById("ctxTitle").textContent = res.module.name;
    if (res && Array.isArray(res.errorLogs)) { errorLogs = res.errorLogs; renderErrorLogs(); }
    if (res && res.rows) {
      rows = res.rows;
      isDownloading = !!res.isDownloading;
      downloadMode = res.downloadMode || null;
      render();
    }
  }).catch(() => {});
}

if (chrome.tabs && chrome.tabs.onActivated) {
  chrome.tabs.onActivated.addListener(() => initSidePanel());
}
if (chrome.tabs && chrome.tabs.onUpdated) {
  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.url || changeInfo.status === "complete") initSidePanel();
  });
}

initSidePanel();