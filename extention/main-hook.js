/**
 * Coretax Bulk Downloader v2.1.0 - MAIN World PDF Stream & Blob Interceptor
 * Menangkap file PDF saat mode "Download Massal Jadikan ZIP" aktif agar
 * tidak terunduh satu per satu oleh browser dan dikemas menjadi 1 file .ZIP.
 */
(() => {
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
    if (!captureActiveFlag) {
      recentCaptures.clear();
    }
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
    if (!isCaptureActive() || !blob) return;
    if (blob.size < 64) return;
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

  // 1. Intercept anchor.click()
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

  // 2. Intercept anchor.dispatchEvent(new MouseEvent('click')) (dipakai Angular / FileSaver.js)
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

  // 3. Capturing phase listener untuk mencegah browser mengunduh file individual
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

  // 4. Intercept window.open(url) termasuk pola window.open('') -> win.location.href = url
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
      return {
        closed: false,
        location: fakeLocation,
        close() {},
        focus() {},
        blur() {},
        document: { write() {}, close() {} }
      };
    }
    return origWindowOpen.apply(this, [url, ...rest]);
  };
})();
