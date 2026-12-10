/**
 * Coretax Bulk Downloader v2.1.0 - Background Service Worker
 * - Klik ikon ekstensi langsung membuka Native Side Panel
 * - Cek versi otomatis dari GitHub MYPo008/coretax-bulk-downloader
 * Create By Miko Yakob Pontoh
 */
const GITHUB_VERSION_URL = 'https://raw.githubusercontent.com/MYPo008/coretax-bulk-downloader/main/version.json';
const GITHUB_FALLBACK_RAW = 'https://raw.githubusercontent.com/MYPo008/coretax-bulk-downloader/main/extension/';
const GITHUB_FALLBACK_ZIP = 'https://github.com/MYPo008/coretax-bulk-downloader/releases/latest/download/coretax-bulk-downloader.zip';

async function enableSidePanelOnActionClick() {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    try {
      await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
    } catch (err) {
      console.error('[Coretax Bulk] Gagal mengatur Side Panel:', err);
    }
  }
}

function compareSemver(remote, local) {
  const r = String(remote || '0.0.0').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  const l = String(local || '0.0.0').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  const len = Math.max(r.length, l.length);
  for (let i = 0; i < len; i++) {
    const rv = r[i] || 0;
    const lv = l[i] || 0;
    if (rv > lv) return 1;
    if (rv < lv) return -1;
  }
  return 0;
}

async function checkForUpdates(force = false) {
  const localVersion = chrome.runtime.getManifest().version;
  try {
    if (!force) {
      const cached = await chrome.storage.local.get(['lastUpdateCheck', 'updateInfo']);
      const now = Date.now();
      if (cached.lastUpdateCheck && (now - cached.lastUpdateCheck) < 1000 * 60 * 30 && cached.updateInfo) {
        updateActionBadge(cached.updateInfo.hasUpdate);
        return cached.updateInfo;
      }
    }

    const res = await fetch(`${GITHUB_VERSION_URL}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const remote = await res.json();

    const remoteVersion = String(remote.version || localVersion);
    const hasUpdate = compareSemver(remoteVersion, localVersion) > 0;

    const info = {
      ok: true,
      hasUpdate,
      localVersion,
      remoteVersion,
      releaseDate: remote.release_date || '',
      changelog: Array.isArray(remote.changelog) ? remote.changelog : [],
      rawBaseUrl: remote.raw_base_url || GITHUB_FALLBACK_RAW,
      zipDownloadUrl: remote.zip_download_url || GITHUB_FALLBACK_ZIP,
      files: Array.isArray(remote.files) && remote.files.length ? remote.files : [
        'manifest.json', 'background.js', 'content.js', 'content.css',
        'sidepanel.html', 'sidepanel.js', 'UPDATE_ADDON.bat',
        'icons/icon16.png', 'icons/icon48.png', 'icons/icon128.png', 'icons/qris-donasi.png'
      ],
      checkedAt: Date.now()
    };

    await chrome.storage.local.set({ lastUpdateCheck: Date.now(), updateInfo: info });
    updateActionBadge(hasUpdate);
    return info;
  } catch (err) {
    return {
      ok: false,
      hasUpdate: false,
      localVersion,
      error: err.message || 'Gagal menghubungi GitHub.'
    };
  }
}

function updateActionBadge(hasUpdate) {
  if (!chrome.action) return;
  if (hasUpdate) {
    chrome.action.setBadgeText({ text: 'NEW' });
    chrome.action.setBadgeBackgroundColor({ color: '#dc2626' });
  } else {
    chrome.action.setBadgeText({ text: '' });
  }
}

function installMainWorldZipHook() {
  if (window.__CORETAX_MAIN_ZIP_HOOK__) return;
  window.__CORETAX_MAIN_ZIP_HOOK__ = true;

  let captureActive = false;
  const blobRegistry = new Map();

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.source !== 'CORETAX_ZIP_CTRL') return;
    captureActive = !!ev.data.active;
    if (!captureActive) blobRegistry.clear();
  });

  const origCreateObjectURL = URL.createObjectURL.bind(URL);
  URL.createObjectURL = function(obj) {
    const url = origCreateObjectURL(obj);
    if (captureActive && obj instanceof Blob) {
      blobRegistry.set(url, obj);
    }
    return url;
  };

  async function forwardCapturedBlob(blob, filename) {
    try {
      const buffer = await blob.arrayBuffer();
      window.postMessage({
        source: 'CORETAX_ZIP_CAPTURED',
        filename: filename || '',
        buffer
      }, '*', [buffer]);
    } catch (e) {}
  }

  const origAnchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function(...args) {
    if (captureActive) {
      const href = this.getAttribute('href') || this.href || '';
      const dlName = this.getAttribute('download') || this.download || '';
      if (href.startsWith('blob:') || dlName) {
        const storedBlob = blobRegistry.get(href);
        if (storedBlob) {
          forwardCapturedBlob(storedBlob, dlName);
          return;
        }
        if (href.startsWith('blob:') || href.startsWith('data:')) {
          fetch(href).then(r => r.blob()).then(b => forwardCapturedBlob(b, dlName)).catch(() => {});
          return;
        }
      }
    }
    return origAnchorClick.apply(this, args);
  };

  const origWindowOpen = window.open;
  window.open = function(url, ...rest) {
    if (captureActive && typeof url === 'string' && url && !url.startsWith('javascript:')) {
      fetch(url, { credentials: 'include' })
        .then(async (resp) => {
          const disp = resp.headers.get('content-disposition') || '';
          const match = disp.match(/filename\*?=(?:UTF-8''|")?([^";\n]+)/i);
          const fname = match ? decodeURIComponent(match[1].replace(/"/g, '').trim()) : '';
          const blob = await resp.blob();
          await forwardCapturedBlob(blob, fname);
        })
        .catch(() => {});
      return null;
    }
    return origWindowOpen.apply(this, [url, ...rest]);
  };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'CHECK_UPDATE') {
    checkForUpdates(!!msg.force).then(sendResponse);
    return true;
  }
  if (msg.type === 'ENABLE_ZIP_HOOK') {
    if (sender && sender.tab && sender.tab.id && chrome.scripting) {
      chrome.scripting.executeScript({
        target: { tabId: sender.tab.id },
        world: 'MAIN',
        func: installMainWorldZipHook
      }).then(() => sendResponse({ ok: true })).catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    }
    sendResponse({ ok: false });
    return true;
  }
  if (msg.type === 'RELOAD_EXTENSION') {
    chrome.storage.local.remove(['lastUpdateCheck', 'updateInfo']).finally(() => {
      chrome.runtime.reload();
    });
    sendResponse({ ok: true });
    return true;
  }
});

chrome.runtime.onInstalled.addListener(() => {
  enableSidePanelOnActionClick();
  checkForUpdates(true);
});

chrome.runtime.onStartup.addListener(() => {
  enableSidePanelOnActionClick();
  checkForUpdates(false);
});

enableSidePanelOnActionClick();
checkForUpdates(false);
