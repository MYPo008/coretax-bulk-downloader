/**
 * Coretax Bulk Downloader v2.2.1 - Background Service Worker
 * Side Panel hanya diaktifkan pada tab https://coretaxdjp.pajak.go.id/*
 */
const CORETAX_ORIGIN_PREFIX = "https://coretaxdjp.pajak.go.id/";
const GITHUB_VERSION_URL = "https://raw.githubusercontent.com/MYPo008/coretax-bulk-downloader/main/version.json";
const GITHUB_FALLBACK_RAW = "https://raw.githubusercontent.com/MYPo008/coretax-bulk-downloader/main/extension/";
const GITHUB_FALLBACK_ZIP = "https://github.com/MYPo008/coretax-bulk-downloader/releases/latest/download/coretax-bulk-downloader.zip";

function isCoretaxUrl(url) {
  return typeof url === "string" && url.startsWith(CORETAX_ORIGIN_PREFIX);
}

async function syncTabSidePanel(tabId, url) {
  if (!chrome.sidePanel || !chrome.sidePanel.setOptions || typeof tabId !== "number") return;
  const allowed = isCoretaxUrl(url);
  try {
    await chrome.sidePanel.setOptions({
      tabId,
      path: "sidepanel.html",
      enabled: allowed
    });
  } catch (e) {}
  if (chrome.action && chrome.action.setTitle) {
    try {
      await chrome.action.setTitle({
        tabId,
        title: allowed
          ? "Buka Side Panel Coretax Bulk Downloader"
          : "Hanya dapat diakses di https://coretaxdjp.pajak.go.id/"
      });
    } catch (e) {}
  }
}

async function enableSidePanel() {
  if (!chrome.sidePanel) return;
  if (chrome.sidePanel.setPanelBehavior) {
    try { await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }); } catch (e) {}
  }
  // Nonaktifkan Side Panel secara global untuk semua situs non-Coretax
  if (chrome.sidePanel.setOptions) {
    try { await chrome.sidePanel.setOptions({ enabled: false }); } catch (e) {}
  }
  // Sinkronkan seluruh tab yang sedang terbuka
  if (chrome.tabs && chrome.tabs.query) {
    try {
      const tabs = await chrome.tabs.query({});
      for (const tab of tabs) {
        if (tab && typeof tab.id === "number") {
          await syncTabSidePanel(tab.id, tab.url || "");
        }
      }
    } catch (e) {}
  }
}

if (chrome.tabs && chrome.tabs.onUpdated) {
  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    const currentUrl = changeInfo.url || (tab && tab.url) || "";
    if (changeInfo.url || changeInfo.status === "loading" || changeInfo.status === "complete") {
      syncTabSidePanel(tabId, currentUrl);
    }
  });
}

if (chrome.tabs && chrome.tabs.onActivated) {
  chrome.tabs.onActivated.addListener(async ({ tabId }) => {
    try {
      const tab = await chrome.tabs.get(tabId);
      await syncTabSidePanel(tabId, (tab && tab.url) || "");
    } catch (e) {}
  });
}

function compareSemver(a, b) {
  const pa = String(a || "0").replace(/^v/i, "").split(".").map(n => parseInt(n, 10) || 0);
  const pb = String(b || "0").replace(/^v/i, "").split(".").map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

async function checkForUpdates(force = false) {
  const localVersion = chrome.runtime.getManifest().version;
  try {
    if (!force) {
      const cached = await chrome.storage.local.get(["lastUpdateCheck", "updateInfo"]);
      if (cached.lastUpdateCheck && (Date.now() - cached.lastUpdateCheck) < 1800000 && cached.updateInfo && cached.updateInfo.localVersion === localVersion) {
        setBadge(cached.updateInfo.hasUpdate);
        return cached.updateInfo;
      }
    }
    const res = await fetch(GITHUB_VERSION_URL + "?t=" + Date.now(), { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const remote = await res.json();
    const remoteVersion = String(remote.version || localVersion);
    const hasUpdate = compareSemver(remoteVersion, localVersion) > 0;
    const info = {
      ok: true, hasUpdate, localVersion, remoteVersion,
      releaseDate: remote.release_date || "",
      changelog: Array.isArray(remote.changelog) ? remote.changelog : [],
      rawBaseUrl: remote.raw_base_url || GITHUB_FALLBACK_RAW,
      zipDownloadUrl: remote.zip_download_url || GITHUB_FALLBACK_ZIP,
      files: (Array.isArray(remote.files) && remote.files.length) ? remote.files : [
        "manifest.json", "main-hook.js", "background.js", "content.js", "content.css",
        "sidepanel.html", "sidepanel.js", "UPDATE_ADDON.bat",
        "icons/icon16.png", "icons/icon48.png", "icons/icon128.png", "icons/qris-donasi.png"
      ]
    };
    await chrome.storage.local.set({ lastUpdateCheck: Date.now(), updateInfo: info });
    setBadge(hasUpdate);
    return info;
  } catch (err) {
    return { ok: false, hasUpdate: false, localVersion, error: err.message };
  }
}

function setBadge(hasUpdate) {
  if (!chrome.action) return;
  chrome.action.setBadgeText({ text: hasUpdate ? "NEW" : "" });
  if (hasUpdate) chrome.action.setBadgeBackgroundColor({ color: "#dc2626" });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "CHECK_UPDATE") {
    checkForUpdates(!!msg.force).then(sendResponse);
    return true;
  }
  if (msg.type === "ENABLE_ZIP_HOOK") {
    if (sender && sender.tab && sender.tab.id && isCoretaxUrl(sender.tab.url) && chrome.scripting) {
      chrome.scripting.executeScript({ target: { tabId: sender.tab.id }, world: "MAIN", files: ["main-hook.js"] })
        .then(() => sendResponse({ ok: true }))
        .catch(e => sendResponse({ ok: false, error: e.message }));
      return true;
    }
    sendResponse({ ok: false });
    return true;
  }
  if (msg.type === "RELOAD_EXTENSION") {
    chrome.storage.local.remove(["lastUpdateCheck", "updateInfo"]).finally(() => {
      chrome.runtime.reload();
    });
    sendResponse({ ok: true });
    return true;
  }
});

chrome.runtime.onInstalled.addListener(() => { enableSidePanel(); checkForUpdates(true); });
chrome.runtime.onStartup.addListener(() => { enableSidePanel(); checkForUpdates(false); });
enableSidePanel();