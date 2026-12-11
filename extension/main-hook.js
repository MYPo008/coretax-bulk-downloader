/**
 * Coretax Bulk Downloader v2.2.1 - MAIN World PDF Interceptor
 * Menangkap PDF via URL.createObjectURL, anchor.click, dispatchEvent, capturing click, dan window.open.
 */
(() => {
  if (window.__CORETAX_MAIN_ZIP_HOOK__) return;
  window.__CORETAX_MAIN_ZIP_HOOK__ = true;

  let captureFlag = false;
  const blobRegistry = new Map();
  const recentCaptures = new Map();

  function isCaptureActive() {
    return captureFlag || (document.documentElement && document.documentElement.dataset.coretaxZipCapture === "1");
  }

  function reportError(reason) {
    if (!isCaptureActive()) return;
    try {
      window.postMessage({ source: "CORETAX_ZIP_ERROR", reason: String(reason || "Gagal menangkap PDF.") }, "*");
    } catch (e) {}
  }

  window.addEventListener("message", (ev) => {
    if (ev.source !== window || !ev.data || ev.data.source !== "CORETAX_ZIP_CTRL") return;
    captureFlag = !!ev.data.active;
    if (!captureFlag) recentCaptures.clear();
  });

  const origCreateObjectURL = URL.createObjectURL.bind(URL);
  URL.createObjectURL = function(obj) {
    const url = origCreateObjectURL(obj);
    if (obj instanceof Blob) {
      blobRegistry.set(url, obj);
      if (blobRegistry.size > 120) {
        const firstKey = blobRegistry.keys().next().value;
        blobRegistry.delete(firstKey);
      }
    }
    return url;
  };

  async function forwardBlob(blob, filename, dedupeKey) {
    if (!isCaptureActive() || !blob) return;
    if (blob.size < 64) { reportError("File PDF kosong/korup (" + blob.size + " byte)."); return; }
    if (blob.type && /^text\/html/i.test(blob.type)) {
      reportError("Server mengembalikan HTML (sesi login Coretax habis atau error server).");
      return;
    }
    const now = Date.now();
    if (dedupeKey) {
      const prev = recentCaptures.get(dedupeKey);
      if (prev && (now - prev) < 600) return;
      recentCaptures.set(dedupeKey, now);
    }
    try {
      const buffer = await blob.arrayBuffer();
      if (!buffer || buffer.byteLength < 64) { reportError("Buffer PDF kosong."); return; }
      window.postMessage({ source: "CORETAX_ZIP_CAPTURED", filename: filename || "", buffer }, "*", [buffer]);
    } catch (e) {
      reportError("Gagal membaca biner PDF: " + (e && e.message ? e.message : "Unknown"));
    }
  }

  function extractAnchor(a) {
    if (!a || !(a instanceof HTMLAnchorElement)) return null;
    if (a.dataset && a.dataset.coretaxZipOutput === "1") return null;
    const href = a.getAttribute("href") || a.href || "";
    const dl = a.getAttribute("download") || a.download || "";
    if (!href || href === "#" || href.startsWith("javascript:")) return null;
    if (/\.zip(\?|#|$)/i.test(dl) || /\.zip(\?|#|$)/i.test(href)) return null;
    const isBlob = href.startsWith("blob:") || href.startsWith("data:");
    const isPdf = /\.pdf(\?|#|$)/i.test(href) || /\.pdf$/i.test(dl);
    const isDoc = a.target === "_blank" && /download|pdf|document|file|print|cetak/i.test(href);
    if (!isBlob && !dl && !isPdf && !isDoc) return null;
    return { href, dl };
  }

  async function interceptAnchor(info) {
    const key = info.href + "|" + info.dl;
    const stored = blobRegistry.get(info.href);
    if (stored) { await forwardBlob(stored, info.dl, key); return; }
    try {
      const resp = await fetch(info.href, { credentials: "include" });
      if (!resp.ok) { reportError("HTTP " + resp.status + " saat unduh PDF."); return; }
      const disp = resp.headers.get("content-disposition") || "";
      const m = disp.match(/filename\*?=(?:UTF-8''|")?([^";\n]+)/i);
      const hName = m ? decodeURIComponent(m[1].replace(/"/g, "").trim()) : "";
      await forwardBlob(await resp.blob(), info.dl || hName, key);
    } catch (e) {
      reportError("Fetch PDF gagal: " + (e && e.message ? e.message : "Network error"));
    }
  }

  const origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function(...args) {
    if (isCaptureActive()) {
      const info = extractAnchor(this);
      if (info) { interceptAnchor(info); return; }
    }
    return origClick.apply(this, args);
  };

  const origDispatch = EventTarget.prototype.dispatchEvent;
  EventTarget.prototype.dispatchEvent = function(ev) {
    if (isCaptureActive() && ev && ev.type === "click" && this instanceof HTMLAnchorElement) {
      const info = extractAnchor(this);
      if (info) { interceptAnchor(info); return false; }
    }
    return origDispatch.apply(this, arguments);
  };

  document.addEventListener("click", (e) => {
    if (!isCaptureActive()) return;
    const a = e.target && e.target.closest ? e.target.closest("a") : null;
    if (!a) return;
    const info = extractAnchor(a);
    if (info) { e.preventDefault(); e.stopImmediatePropagation(); interceptAnchor(info); }
  }, true);

  const origOpen = window.open;
  window.open = function(url, ...rest) {
    if (isCaptureActive()) {
      if (typeof url === "string" && url && url !== "about:blank" && !/\.zip(\?|#|$)/i.test(url)) {
        interceptAnchor({ href: url, dl: "" });
      }
      return { closed: false, location: { set href(v) { interceptAnchor({ href: v, dl: "" }); } }, close() {}, focus() {} };
    }
    return origOpen.apply(this, [url, ...rest]);
  };
})();