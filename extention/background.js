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
        'manifest.json', 'main-hook.js', 'background.js', 'content.js', 'content.css',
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

  let captureActiveFlag = false;
  const blobRegistry = new Map();
  const recentCaptures = new Map();

  function isCaptureActive() {
    return captureActiveFlag || (document.documentElement && document.documentElement.dataset.coretaxZipCapture === '1');
  }

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.source !== 'CORETAX_ZIP_CTRL') return;
    captureActiveFlag = !!ev.data.active;
    if (!captureActiveFlag) recentCaptures.clear();
  });

  const origCreateObjectURL = URL.createObjectURL.bind(URL);
  URL.createObjectURL = function(obj) {
    const url = origCreateObjectURL(obj);
    if (obj instanceof Blob) {
      blobRegistry.set(url, obj);
      if (blobRegistry.size > 80) {
        const oldestKey = blobRegistry.keys().next().value;
        blobRegistry.delete(oldestKey);
      }
    }
    return url;
  };

  async function forwardCapturedBlob(blob, filename, dedupeKey) {
    if (!isCaptureActive() || !blob || blob.size < 64) return;
    if (blob.type && /^text\/html/i.test(blob.type)) return;
    const now = Date.now();
    if (dedupeKey) {
      const prev = recentCaptures.get(dedupeKey);
      if (prev && (now - prev) < 600) return;
      recentCaptures.set(dedupeKey, now);
    }
    try {
      const buffer = await blob.arrayBuffer();
      if (!buffer || buffer.byteLength < 64) return;
      window.postMessage({
        source: 'CORETAX_ZIP_CAPTURED',
        filename: filename || '',
        buffer
      }, '*', [buffer]);
    } catch (e) {}
  }

  function extractAnchorInfo(anchor) {
    if (!anchor || !(anchor instanceof HTMLAnchorElement)) return null;
    if (anchor.dataset && anchor.dataset.coretaxZipOutput === '1') return null;
    const href = anchor.getAttribute('href') || anchor.href || '';
    const dlName = anchor.getAttribute('download') || anchor.download || '';
    if (!href || href === '#' || href.startsWith('javascript:')) return null;
    if (/\.zip(\?|#|$)/i.test(dlName) || /\.zip(\?|#|$)/i.test(href)) return null;
    const isBlobOrData = href.startsWith('blob:') || href.startsWith('data:');
    const isPdfLink = /\.pdf(\?|#|$)/i.test(href) || /\.pdf$/i.test(dlName);
    const isBlankDoc = anchor.target === '_blank' && /download|pdf|document|file|print|cetak/i.test(href);
    if (!isBlobOrData && !dlName && !isPdfLink && !isBlankDoc) return null;
    return { href, dlName };
  }

  async function handleInterceptedAnchor(info) {
    const { href, dlName } = info;
    const dedupeKey = `${href}|${dlName}`;
    const storedBlob = blobRegistry.get(href);
    if (storedBlob) {
      await forwardCapturedBlob(storedBlob, dlName, dedupeKey);
      return;
    }
    if (href) {
      try {
        const resp = await fetch(href, { credentials: 'include' });
        if (!resp.ok) return;
        const disp = resp.headers.get('content-disposition') || '';
        const match = disp.match(/filename\*?=(?:UTF-8''|")?([^";\n]+)/i);
        const headerName = match ? decodeURIComponent(match[1].replace(/"/g, '').trim()) : '';
        const blob = await resp.blob();
        await forwardCapturedBlob(blob, dlName || headerName, dedupeKey);
      } catch (e) {}
    }
  }

  function captureUrlAsync(url) {
    if (!url || typeof url !== 'string' || url === 'about:blank' || url.startsWith('javascript:')) return;
    if (/\.zip(\?|#|$)/i.test(url)) return;
    const storedBlob = blobRegistry.get(url);
    if (storedBlob) {
      forwardCapturedBlob(storedBlob, '', `open|${url}`);
      return;
    }
    fetch(url, { credentials: 'include' })
      .then(async (resp) => {
        if (!resp.ok) return;
        const disp = resp.headers.get('content-disposition') || '';
        const match = disp.match(/filename\*?=(?:UTF-8''|")?([^";\n]+)/i);
        const fname = match ? decodeURIComponent(match[1].replace(/"/g, '').trim()) : '';
        const blob = await resp.blob();
        await forwardCapturedBlob(blob, fname, `open|${url}`);
      })
      .catch(() => {});
  }

  const origAnchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function(...args) {
    if (isCaptureActive()) {
      const info = extractAnchorInfo(this);
      if (info) {
        handleInterceptedAnchor(info);
        return;
      }
    }
    return origAnchorClick.apply(this, args);
  };

  const origDispatchEvent = EventTarget.prototype.dispatchEvent;
  EventTarget.prototype.dispatchEvent = function(event) {
    if (isCaptureActive() && event && event.type === 'click' && this instanceof HTMLAnchorElement) {
      const info = extractAnchorInfo(this);
      if (info) {
        handleInterceptedAnchor(info);
        return false;
      }
    }
    return origDispatchEvent.apply(this, arguments);
  };

  document.addEventListener('click', (e) => {
    if (!isCaptureActive()) return;
    const anchor = e.target && e.target.closest ? e.target.closest('a') : null;
    if (!anchor) return;
    const info = extractAnchorInfo(anchor);
    if (info) {
      e.preventDefault();
      e.stopImmediatePropagation();
      handleInterceptedAnchor(info);
    }
  }, true);

  const origWindowOpen = window.open;
  window.open = function(url, ...rest) {
    if (isCaptureActive()) {
      if (typeof url === 'string' && url && url !== 'about:blank' && !url.startsWith('javascript:')) {
        captureUrlAsync(url);
      }
      const fakeLocation = {
        set href(val) { captureUrlAsync(val); },
        get href() { return ''; },
        assign(val) { captureUrlAsync(val); },
        replace(val) { captureUrlAsync(val); }
      };
      return { closed: false, location: fakeLocation, close() {}, focus() {}, blur() {}, document: { write() {}, close() {} } };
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
