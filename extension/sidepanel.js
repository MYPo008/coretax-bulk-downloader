/**
 * Coretax Bulk Downloader v2.2.0 - Native Side Panel Controller
 */
let rows = [];
const statusBar = document.getElementById("statusBar");
const rowList = document.getElementById("rowList");
const btnScan = document.getElementById("btnScan");
const btnDlIndiv = document.getElementById("btnDlIndiv");
const btnDlZip = document.getElementById("btnDlZip");
const btnDownloadMasa = document.getElementById("btnDownloadMasa");
const btnStop = document.getElementById("btnStop");

async function sendTab(msg) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url || !tab.url.startsWith("https://coretaxdjp.pajak.go.id/")) {
    throw new Error("Wajib membuka https://coretaxdjp.pajak.go.id/");
  }
  return chrome.tabs.sendMessage(tab.id, msg);
}

function render() {
  const sel = rows.filter(r => r.checked).length;
  btnDlIndiv.disabled = sel === 0;
  btnDlZip.disabled = sel === 0;
  rowList.innerHTML = rows.map(r => "<label class=row-item><input type=checkbox class=rcb data-id=" + r.id + (r.checked ? " checked" : "") + " /><div style=flex:1;min-width:0;><b>" + r.nomor + "</b><div style=font-size:10.5px;color:#475569;>" + r.nama + "</div></div><span>" + r.status + "</span></label>").join("");
  rowList.querySelectorAll(".rcb").forEach(cb => cb.addEventListener("change", e => {
    const it = rows.find(x => x.id === parseInt(e.target.dataset.id, 10));
    if (it) it.checked = e.target.checked; render();
  }));
}

btnScan.addEventListener("click", async () => {
  try {
    const res = await sendTab({ type: "SCAN_ROWS" });
    rows = res.rows || [];
    if (res.module) document.getElementById("ctxTitle").textContent = res.module.name;
    statusBar.textContent = "Ditemukan " + rows.length + " dokumen.";
    render();
  } catch (e) { statusBar.textContent = e.message; }
});

btnDlIndiv.addEventListener("click", () => sendTab({ type: "START_DOWNLOAD", selectedIds: rows.filter(r => r.checked).map(r => r.id), asZip: false, delayMs: 1200 }));
btnDlZip.addEventListener("click", () => sendTab({ type: "START_DOWNLOAD", selectedIds: rows.filter(r => r.checked).map(r => r.id), asZip: true, delayMs: 1200 }));
btnDownloadMasa.addEventListener("click", async () => {
  btnStop.style.display = "inline-block";
  await sendTab({
    type: "START_MASA_DOWNLOAD",
    bulan: document.getElementById("masaBulan").value,
    tahun: document.getElementById("masaTahun").value,
    splitLimit: parseInt(document.getElementById("splitLimit").value, 10) || 100,
    delayMs: 1200
  });
});
btnStop.addEventListener("click", () => sendTab({ type: "STOP_DOWNLOAD" }));

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "BPPU_PROGRESS") {
    if (msg.rows) { rows = msg.rows; render(); }
    btnStop.style.display = msg.finished ? "none" : "inline-block";
    statusBar.textContent = msg.finished ? "Selesai (" + (msg.totalDone || msg.done || 0) + " dokumen)." : (msg.cooldownSec ? "Cool-down " + msg.cooldownSec + " dtk..." : "Memproses Hal " + (msg.page || 1) + " • " + (msg.currentNomor || ""));
  }
});