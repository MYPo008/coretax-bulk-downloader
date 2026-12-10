/**
 * Coretax Bulk Downloader v2.1.0 - Native Side Panel Controller
 * - 8 Modul Auto-Detect
 * - Auto-Update via GitHub MYPo008/coretax-bulk-downloader (Direct Folder Updater + Auto Reload)
 * Create By Miko Yakob Pontoh
 */
const CORETAX_BASE_URL = 'https://coretaxdjp.pajak.go.id/';

let rows = [];
let isDownloading = false;
let isCoretaxValid = false;
let manualModuleId = 'auto';
let searchKeyword = '';
let latestUpdateInfo = null;

const updateBanner = document.getElementById('updateBanner');
const updateTitle = document.getElementById('updateTitle');
const updateSub = document.getElementById('updateSub');
const updateChangelog = document.getElementById('updateChangelog');
const updateProgress = document.getElementById('updateProgress');
const updateProgressText = document.getElementById('updateProgressText');
const updateBarFill = document.getElementById('updateBarFill');
const btnDirectUpdate = document.getElementById('btnDirectUpdate');
const btnZipUpdate = document.getElementById('btnZipUpdate');
const btnDismissUpdate = document.getElementById('btnDismissUpdate');
const btnCheckUpdate = document.getElementById('btnCheckUpdate');

const urlErrorBanner = document.getElementById('urlErrorBanner');
const btnOpenCoretax = document.getElementById('btnOpenCoretax');
const contextBar = document.getElementById('contextBar');
const contextDot = document.getElementById('contextDot');
const contextMode = document.getElementById('contextMode');
const contextTitle = document.getElementById('contextTitle');
const btnModToggle = document.getElementById('btnModToggle');
const modMenu = document.getElementById('modMenu');
const btnScan = document.getElementById('btnScan');
const searchInput = document.getElementById('searchInput');
const btnDownload = document.getElementById('btnDownload');
const btnDownloadZip = document.getElementById('btnDownloadZip');
const btnStop = document.getElementById('btnStop');
const checkAll = document.getElementById('checkAll');
const countLabel = document.getElementById('countLabel');
const rowList = document.getElementById('rowList');
const statusBar = document.getElementById('statusBar');
const delaySelect = document.getElementById('delaySelect');
const btnCreditInfo = document.getElementById('btnCreditInfo');
const infoModal = document.getElementById('infoModal');
const btnCloseModal = document.getElementById('btnCloseModal');
const btnCloseModalX = document.getElementById('btnCloseModalX');

// ============================================================================
// AUTO-UPDATE ENGINE (GITHUB MYPo008/coretax-bulk-downloader)
// ============================================================================
function showUpdateBanner(info) {
  latestUpdateInfo = info;
  updateTitle.innerHTML = `&#128640; Update Tersedia: v${info.remoteVersion}`;
  updateSub.textContent = info.releaseDate
    ? `Rilis ${info.releaseDate} • Versi Anda: v${info.localVersion}`
    : `Versi terpasang: v${info.localVersion}`;

  if (info.changelog && info.changelog.length) {
    updateChangelog.innerHTML = info.changelog.map(item => `<li>${item}</li>`).join('');
    updateChangelog.style.display = 'block';
  } else {
    updateChangelog.style.display = 'none';
  }
  updateBanner.classList.add('show');
}

function checkUpdateFromGitHub(force = false) {
  if (force) {
    btnCheckUpdate.textContent = 'Mengecek...';
    btnCheckUpdate.disabled = true;
  }
  chrome.runtime.sendMessage({ type: 'CHECK_UPDATE', force }, (info) => {
    btnCheckUpdate.textContent = '↻ Cek Update';
    btnCheckUpdate.disabled = false;
    if (chrome.runtime.lastError || !info) {
      if (force) statusBar.textContent = 'Gagal memeriksa pembaruan.';
      return;
    }
    if (!info.ok) {
      if (force) statusBar.textContent = `Gagal cek GitHub: ${info.error || 'Offline'}`;
      return;
    }
    if (info.hasUpdate) {
      showUpdateBanner(info);
      if (force) statusBar.textContent = `Update baru ditemukan: v${info.remoteVersion}!`;
    } else if (force) {
      statusBar.textContent = `Sudah versi terbaru (v${info.localVersion}).`;
    }
  });
}

async function writeBlobToFolder(rootHandle, relativePath, blob) {
  const parts = relativePath.split('/').filter(Boolean);
  let dirHandle = rootHandle;
  for (let i = 0; i < parts.length - 1; i++) {
    dirHandle = await dirHandle.getDirectoryHandle(parts[i], { create: true });
  }
  const fileHandle = await dirHandle.getFileHandle(parts[parts.length - 1], { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(blob);
  await writable.close();
}

btnDirectUpdate.addEventListener('click', async () => {
  if (!latestUpdateInfo) return;
  if (!window.showDirectoryPicker) {
    statusBar.textContent = 'Browser tidak mendukung pilih folder langsung. Gunakan Download ZIP.';
    return;
  }

  try {
    const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });

    // Verifikasi apakah folder yang dipilih adalah folder ekstensi (memiliki manifest.json)
    let hasManifest = false;
    try {
      await dirHandle.getFileHandle('manifest.json');
      hasManifest = true;
    } catch (e) {}

    if (!hasManifest) {
      const proceed = confirm(
        'Folder yang dipilih belum berisi file "manifest.json".\n' +
        'Pastikan Anda memilih folder Source Path tempat ekstensi Coretax Bulk Downloader dipasang.\n\n' +
        'Tetap lanjutkan menulis file update ke folder ini?'
      );
      if (!proceed) return;
    }

    btnDirectUpdate.disabled = true;
    btnZipUpdate.disabled = true;
    updateProgress.classList.add('show');

    const files = latestUpdateInfo.files || [];
    const baseUrl = latestUpdateInfo.rawBaseUrl.endsWith('/')
      ? latestUpdateInfo.rawBaseUrl
      : latestUpdateInfo.rawBaseUrl + '/';

    for (let i = 0; i < files.length; i++) {
      const filePath = files[i];
      const pct = Math.round(((i + 1) / files.length) * 100);
      updateProgressText.textContent = `Memperbarui (${i + 1}/${files.length}): ${filePath}`;
      updateBarFill.style.width = `${pct}%`;

      const resp = await fetch(`${baseUrl}${filePath}?t=${Date.now()}`, { cache: 'no-store' });
      if (!resp.ok) throw new Error(`Gagal mengunduh ${filePath} (HTTP ${resp.status})`);
      const blob = await resp.blob();
      await writeBlobToFolder(dirHandle, filePath, blob);
    }

    updateProgressText.textContent = `Selesai! v${latestUpdateInfo.remoteVersion} terpasang. Me-reload ekstensi...`;
    updateBarFill.style.width = '100%';
    setTimeout(() => {
      chrome.runtime.sendMessage({ type: 'RELOAD_EXTENSION' });
    }, 900);
  } catch (err) {
    btnDirectUpdate.disabled = false;
    btnZipUpdate.disabled = false;
    if (err && err.name === 'AbortError') {
      updateProgress.classList.remove('show');
      return;
    }
    updateProgressText.textContent = `Error: ${err.message || 'Gagal menulis folder.'}`;
    statusBar.textContent = 'Gagal update langsung. Coba gunakan Download ZIP atau UPDATE_ADDON.bat.';
  }
});

btnZipUpdate.addEventListener('click', () => {
  const url = (latestUpdateInfo && latestUpdateInfo.zipDownloadUrl) || 'https://github.com/MYPo008/coretax-bulk-downloader/releases/latest/download/coretax-bulk-downloader.zip';
  chrome.tabs.create({ url });
});

btnDismissUpdate.addEventListener('click', () => updateBanner.classList.remove('show'));
btnCheckUpdate.addEventListener('click', () => checkUpdateFromGitHub(true));

// ============================================================================
// CORE SIDE PANEL CONTROLS (8 MODUL)
// ============================================================================
if (btnCreditInfo && infoModal) {
  btnCreditInfo.addEventListener('click', () => infoModal.classList.add('open'));
  btnCloseModal.addEventListener('click', () => infoModal.classList.remove('open'));
  btnCloseModalX.addEventListener('click', () => infoModal.classList.remove('open'));
  infoModal.addEventListener('click', (e) => {
    if (e.target === infoModal) infoModal.classList.remove('open');
  });
}

if (btnOpenCoretax) {
  btnOpenCoretax.addEventListener('click', () => {
    chrome.tabs.create({ url: CORETAX_BASE_URL });
  });
}

btnModToggle.addEventListener('click', (e) => {
  e.stopPropagation();
  modMenu.classList.toggle('open');
});
document.addEventListener('click', () => modMenu.classList.remove('open'));

modMenu.querySelectorAll('.mod-opt').forEach(btn => {
  btn.addEventListener('click', async () => {
    manualModuleId = btn.dataset.mod;
    modMenu.classList.remove('open');
    modMenu.querySelectorAll('.mod-opt').forEach(b => b.classList.toggle('active', b.dataset.mod === manualModuleId));
    if (!isCoretaxValid) return;
    try {
      const res = await sendToTab({ type: 'SET_MODULE', moduleOverride: manualModuleId });
      rows = res.rows || [];
      if (res.module) renderContextBar(res.module);
      statusBar.textContent = `Ditemukan ${rows.length} dokumen (${res.module ? res.module.name : 'Coretax'}).`;
      renderList();
    } catch (err) {
      statusBar.textContent = err.message;
    }
  });
});

function renderContextBar(mod) {
  if (!mod) return;
  const catKey = mod.catKey || 'general';
  contextBar.className = `context-bar cat-${catKey}`;
  const dotColors = { efaktur: '#2563eb', ebupot: '#4338ca', spt: '#059669', general: '#64748b' };
  const c = dotColors[catKey] || '#64748b';
  contextDot.style.background = c;
  contextMode.style.color = c;
  contextMode.textContent = `${mod.isManual ? 'MODE MANUAL' : 'TERDETEKSI OTOMATIS'} • ${(mod.category || 'UMUM').toUpperCase()}`;
  contextTitle.textContent = mod.name || 'Dokumen Coretax';
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function validateActiveTabUrl() {
  try {
    const tab = await getActiveTab();
    const currentUrl = (tab && tab.url) ? tab.url : '';
    isCoretaxValid = currentUrl.startsWith(CORETAX_BASE_URL);

    if (!isCoretaxValid) {
      urlErrorBanner.classList.add('show');
      contextBar.style.display = 'none';
      btnScan.disabled = true;
      btnDownload.disabled = true;
      btnDownloadZip.disabled = true;
      checkAll.disabled = true;
      searchInput.disabled = true;
      rows = [];
      rowList.innerHTML = '<div style="padding:20px;text-align:center;color:#991b1b;font-size:12px;">Akses diblokir. Silakan buka <b>https://coretaxdjp.pajak.go.id/</b> terlebih dahulu.</div>';
      countLabel.textContent = '0/0';
      statusBar.textContent = 'Error: Tidak berada di halaman Coretax DJP.';
      return false;
    }

    urlErrorBanner.classList.remove('show');
    contextBar.style.display = 'block';
    btnScan.disabled = false;
    checkAll.disabled = false;
    searchInput.disabled = false;
    statusBar.textContent = 'Terhubung dengan Coretax DJP. Siap memindai.';
    return true;
  } catch (err) {
    statusBar.textContent = 'Gagal memeriksa URL tab aktif.';
    return false;
  }
}

async function sendToTab(payload) {
  const valid = await validateActiveTabUrl();
  if (!valid) throw new Error('Halaman tidak sesuai! Wajib membuka https://coretaxdjp.pajak.go.id/');
  const tab = await getActiveTab();
  if (!tab || !tab.id) throw new Error('Tab aktif tidak ditemukan.');
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tab.id, payload, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error('Muat ulang (F5) halaman Coretax agar script ekstensi v2.1 aktif.'));
      } else {
        resolve(response);
      }
    });
  });
}

function renderList() {
  if (!isCoretaxValid) return;

  const filtered = rows.filter(r =>
    !searchKeyword ||
    (r.nomor && r.nomor.toLowerCase().includes(searchKeyword)) ||
    (r.nama && r.nama.toLowerCase().includes(searchKeyword)) ||
    (r.wp && r.wp.toLowerCase().includes(searchKeyword)) ||
    (r.meta && r.meta.toLowerCase().includes(searchKeyword))
  );

  if (!rows.length) {
    rowList.innerHTML = '<div style="padding:20px;text-align:center;color:#64748b;font-size:12px;">Buka halaman <b>Faktur Pajak</b>, <b>e-Bupot</b>, atau <b>SPT</b> di Coretax lalu klik <b>Scan Halaman Aktif</b>.</div>';
    countLabel.textContent = '0/0';
    checkAll.checked = false;
    btnDownload.disabled = true;
    btnDownloadZip.disabled = true;
    return;
  }

  const selectedCount = rows.filter(r => r.checked).length;
  countLabel.textContent = `${selectedCount}/${rows.length}`;
  checkAll.checked = selectedCount === rows.length;
  btnDownload.disabled = isDownloading || selectedCount === 0;
  btnDownloadZip.disabled = isDownloading || selectedCount === 0;
  btnDownload.textContent = isDownloading ? 'Memproses...' : `Download Massal Terpilih (${selectedCount})`;
  btnDownloadZip.textContent = isDownloading ? 'Memproses...' : `Download Massal Jadikan ZIP (${selectedCount})`;
  btnStop.style.display = isDownloading ? 'inline-block' : 'none';

  if (!filtered.length) {
    rowList.innerHTML = '<div style="padding:20px;text-align:center;color:#64748b;font-size:12px;">Tidak ada data yang cocok dengan pencarian.</div>';
    return;
  }

  rowList.innerHTML = filtered.map(r => {
    const pillClass = r.status === 'done' ? 'done' : r.status === 'downloading' ? 'downloading' : '';
    const pillText = r.status === 'done' ? 'Selesai' : r.status === 'downloading' ? 'Unduh...' : 'Siap';
    return `
      <label class="row-item">
        <input type="checkbox" class="row-cb" data-id="${r.id}" ${r.checked ? 'checked' : ''} ${isDownloading ? 'disabled' : ''} />
        <div class="meta">
          <div class="nomor">${r.nomor}</div>
          <div class="nama-wp" title="${r.nama || '-'}">${r.nama || '-'}</div>
          <div class="id-wp">${r.idLabel || 'ID'}: ${r.wp || '-'}</div>
          <div class="sub">${r.meta || '-'}</div>
        </div>
        <span class="pill ${pillClass}">${pillText}</span>
      </label>
    `;
  }).join('');

  rowList.querySelectorAll('.row-cb').forEach(cb => {
    cb.addEventListener('change', (e) => {
      const id = parseInt(e.target.dataset.id, 10);
      const item = rows.find(x => x.id === id);
      if (item) item.checked = e.target.checked;
      renderList();
    });
  });
}

searchInput.addEventListener('input', (e) => {
  searchKeyword = (e.target.value || '').trim().toLowerCase();
  renderList();
});

btnScan.addEventListener('click', async () => {
  try {
    statusBar.textContent = 'Memindai halaman aktif Coretax...';
    const res = await sendToTab({ type: 'SCAN_ROWS', moduleOverride: manualModuleId });
    rows = res.rows || [];
    isDownloading = !!res.isDownloading;
    if (res.module) renderContextBar(res.module);
    statusBar.textContent = `Ditemukan ${rows.length} dokumen (${res.module ? res.module.name : 'Coretax'}).`;
    renderList();
  } catch (err) {
    statusBar.textContent = err.message;
  }
});

checkAll.addEventListener('change', () => {
  rows.forEach(r => r.checked = checkAll.checked);
  renderList();
});

async function triggerBulkAction(asZip) {
  const selectedIds = rows.filter(r => r.checked).map(r => r.id);
  if (!selectedIds.length) return;
  const delayMs = parseInt(delaySelect.value, 10) || 1500;
  try {
    isDownloading = true;
    renderList();
    statusBar.textContent = asZip
      ? `Mengunduh & mengemas ${selectedIds.length} dokumen ke ZIP...`
      : `Memulai download massal ${selectedIds.length} dokumen...`;
    await sendToTab({ type: 'START_DOWNLOAD', selectedIds, delayMs, asZip });
  } catch (err) {
    isDownloading = false;
    statusBar.textContent = err.message;
    renderList();
  }
}

btnDownload.addEventListener('click', () => triggerBulkAction(false));
btnDownloadZip.addEventListener('click', () => triggerBulkAction(true));

btnStop.addEventListener('click', async () => {
  try {
    await sendToTab({ type: 'STOP_DOWNLOAD' });
    statusBar.textContent = 'Menghentikan antrean download...';
  } catch (err) {
    statusBar.textContent = err.message;
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'BPPU_PROGRESS') {
    rows = msg.rows || rows;
    isDownloading = !msg.finished;
    if (msg.module) renderContextBar(msg.module);
    if (msg.finished) {
      statusBar.textContent = msg.asZip
        ? (msg.done > 0
            ? `Selesai! ${msg.done} dokumen berhasil dikemas menjadi 1 file .ZIP.`
            : 'Tidak ada file PDF yang tertangkap ke ZIP. Coba gunakan Download Massal Terpilih.')
        : `Selesai! ${msg.done} dari ${msg.total} dokumen berhasil dipicu.`;
    } else {
      statusBar.textContent = msg.asZip
        ? `Mengemas ZIP (${msg.done}/${msg.total}): ${msg.currentNomor}`
        : `Mengunduh (${msg.done}/${msg.total}): ${msg.currentNomor}`;
    }
    renderList();
  }
});

btnStop.addEventListener('click', async () => {
  try {
    await sendToTab({ type: 'STOP_DOWNLOAD' });
    statusBar.textContent = 'Menghentikan antrean download...';
  } catch (err) {
    statusBar.textContent = err.message;
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'BPPU_PROGRESS') {
    rows = msg.rows || rows;
    isDownloading = !msg.finished;
    if (msg.module) renderContextBar(msg.module);
    statusBar.textContent = msg.finished
      ? `Selesai! ${msg.done} dari ${msg.total} dokumen berhasil dipicu.`
      : `Mengunduh (${msg.done}/${msg.total}): ${msg.currentNomor}`;
    renderList();
  }
});

if (chrome.tabs && chrome.tabs.onActivated) {
  chrome.tabs.onActivated.addListener(() => initSidebar());
}
if (chrome.tabs && chrome.tabs.onUpdated) {
  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.url || changeInfo.status === 'complete') initSidebar();
  });
}

async function initSidebar() {
  checkUpdateFromGitHub(false);
  const valid = await validateActiveTabUrl();
  if (!valid) return;
  sendToTab({ type: 'GET_STATE' }).then(res => {
    if (res && res.module) renderContextBar(res.module);
    if (res && res.rows && res.rows.length) {
      rows = res.rows;
      isDownloading = !!res.isDownloading;
      renderList();
    }
  }).catch(() => {});
}

initSidebar();
